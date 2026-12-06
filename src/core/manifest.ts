import { z } from 'zod';
import { identifier, queryPlanSchema, slug } from './query-schema.ts';

const hash = z.string().regex(/^[a-f0-9]{64}$/);
const httpsUrl = z.url({ protocol: /^https$/ });

const column = z.strictObject({
  name: identifier,
  label: z.string().min(1),
  type: z.enum(['string', 'number', 'integer', 'boolean', 'date']),
  description: z.string().min(1),
  nullable: z.boolean().optional(),
  isList: z.literal(true).optional(),
  groupable: z.literal(true).optional(),
  aliases: z.array(z.string().min(1)).optional(),
  values: z.array(z.string().min(1).max(160)).max(250).optional(),
  units: z.string().min(1).optional(),
});

const measureFields = { id: identifier, label: z.string().min(1), description: z.string().min(1) };
const measure = z.union([
  z.strictObject({ ...measureFields, operation: z.literal('count') }),
  z.strictObject({ ...measureFields, operation: z.enum(['sum', 'avg', 'min', 'max']), field: identifier }),
]);

export const boundarySchema = z.strictObject({
  assetPath: z.string().regex(/^\/data\/[a-z0-9-]+-[a-f0-9]{12}\.geojson$/),
  sha256: hash,
  bytes: z.int().min(1).max(5_000_000),
  featureCount: z.int().positive(),
  portalUrl: httpsUrl,
  resourceUrl: httpsUrl,
  resourceId: z.uuid(),
  sourceUpdatedAt: z.iso.date(),
  fetchedAt: z.iso.datetime(),
  label: z.string().min(1),
});

export const attribution = 'Contains information licensed under the Open Government Licence – Toronto.';
export const licenceUrl = 'https://open.toronto.ca/open-data-licence/';

export const manifestSchema = z.strictObject({
  id: slug,
  title: z.string().min(1),
  description: z.string().min(1),
  jurisdiction: z.string().min(1),
  tags: z.array(z.string().min(1)),
  recordLabel: z.string().min(1),
  source: z.strictObject({
    portalUrl: httpsUrl,
    packageId: z.uuid(),
    resourceId: z.uuid(),
    resourceUrl: httpsUrl,
    licenceUrl: httpsUrl,
    attribution: z.string().min(1),
  }),
  snapshot: z.strictObject({
    assetPath: z.string().regex(/^\/data\/[a-z0-9-]+-[a-f0-9]{12}\.csv$/),
    format: z.literal('csv'),
    sha256: hash,
    sourceSha256: hash,
    sourceBytes: z.int().positive(),
    fetchedAt: z.iso.datetime(),
    sourceUpdatedAt: z.iso.date(),
    sourceRowCount: z.int().positive(),
    rowCount: z.int().positive(),
    bytes: z.int().min(1).max(10_000_000),
    grain: z.string().min(1),
    transformations: z.array(z.string().min(1)).min(1),
  }),
  primaryKey: identifier,
  columns: z.array(column).min(1).max(50),
  defaultColumns: z.array(identifier).min(1).max(12),
  measures: z.array(measure).min(1).max(20),
  geo: z.strictObject({
    latColumn: identifier, lonColumn: identifier, labelColumn: identifier, boundary: boundarySchema.optional(),
    formerMunicipalities: z.strictObject({
      portalUrl: httpsUrl, resourceUrl: httpsUrl, resourceId: z.uuid(), sha256: hash,
      sourceUpdatedAt: z.iso.date(), unmatchedCount: z.int().nonnegative(),
    }).optional(),
  }).optional(),
  examples: z.array(z.strictObject({
    id: slug,
    question: z.string().min(1),
    plan: queryPlanSchema,
  })).min(1).max(1024),
  limitations: z.array(z.string().min(1)).min(1),
}).superRefine((manifest, ctx) => {
  const columns = new Map(manifest.columns.map((field) => [field.name, field]));
  const issue = (path: string[], message: string) => ctx.addIssue({ code: 'custom', path, message });

  if (columns.size !== manifest.columns.length) issue(['columns'], 'Column names must be unique.');
  if (!columns.has(manifest.primaryKey) || columns.get(manifest.primaryKey)?.nullable) {
    issue(['primaryKey'], 'The primary key must be a non-nullable column.');
  }
  if (new Set(manifest.defaultColumns).size !== manifest.defaultColumns.length ||
      manifest.defaultColumns.some((name) => !columns.has(name))) {
    issue(['defaultColumns'], 'Default columns must be present and unique.');
  }
  if (manifest.columns.some((field) => (field.isList || field.values) && field.type !== 'string')) {
    issue(['columns'], 'List and categorical values require string columns.');
  }
  if (manifest.geo) {
    const { latColumn, lonColumn, labelColumn } = manifest.geo;
    if (latColumn === lonColumn || [latColumn, lonColumn].some((name) => columns.get(name)?.type !== 'number') ||
        columns.get(labelColumn)?.type !== 'string') {
      issue(['geo'], 'Map coordinates require two different numeric columns and a string label column.');
    }
  }
  if (new Set(manifest.measures.map(({ id }) => id)).size !== manifest.measures.length ||
      manifest.measures.some((metric) => metric.operation !== 'count' &&
        !['number', 'integer'].some((type) => type === columns.get(metric.field)?.type))) {
    issue(['measures'], 'Measure IDs must be unique and numeric measures require a numeric column.');
  }
  if (new Set(manifest.examples.map(({ id }) => id)).size !== manifest.examples.length) {
    issue(['examples'], 'Example identifiers must be unique.');
  }
});

export type DatasetManifest = z.infer<typeof manifestSchema>;
export type Column = z.infer<typeof column>;
export type Measure = z.infer<typeof measure>;
export type MapBoundary = z.infer<typeof boundarySchema>;
