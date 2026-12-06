import { z } from 'zod';

export const identifier = z.string().max(48).regex(/^[a-z][a-z0-9_]*$/);
export const slug = z.string().max(64).regex(/^[a-z][a-z0-9-]*$/);
export const maxFilters = 4;
export const maxRows = 200;
export const maxListValues = 20;
export const maxFilterLength = 160;

const literal = z.union([z.string().min(1).max(maxFilterLength), z.number(), z.boolean()]);
const field = { field: identifier };
const filter = z.union([
  z.strictObject({ ...field, op: z.enum(['is_null', 'is_not_null']) }),
  z.strictObject({ ...field, op: z.literal('in'), value: z.array(literal).min(1).max(maxListValues) }),
  z.strictObject({ ...field, op: z.literal('has_any'), value: z.array(z.string().min(1).max(maxFilterLength)).min(1).max(maxListValues) }),
  z.strictObject({
    ...field, op: z.enum(['eq', 'neq', 'contains', 'has_item', 'gte', 'lte']), value: literal,
  }),
]);

export const queryPlanSchema = z.strictObject({
  kind: z.literal('query'),
  datasetId: slug,
  select: z.array(identifier).max(12),
  filters: z.array(filter).max(maxFilters),
  groupBy: z.array(identifier).max(2),
  compareValues: z.tuple([z.string().min(1).max(maxFilterLength), z.string().min(1).max(maxFilterLength)]).optional(),
  metrics: z.array(z.strictObject({ measureId: identifier, alias: identifier })).max(3),
  sort: z.array(z.strictObject({ field: identifier, direction: z.enum(['asc', 'desc']) })).max(3),
  limit: z.int().min(1).max(maxRows),
  visualization: z.enum(['table', 'bar', 'map']),
});

export const queryResponseSchema = z.discriminatedUnion('kind', [
  queryPlanSchema,
  z.strictObject({ kind: z.literal('clarification'), message: z.string().trim().min(1).max(240) }),
  z.strictObject({ kind: z.literal('unsupported'), reason: z.string().trim().min(1).max(240) }),
]);

export type QueryPlan = z.infer<typeof queryPlanSchema>;
export type QueryFilter = z.infer<typeof filter>;
export type FilterOperator = QueryFilter['op'];
export type QueryLiteral = z.infer<typeof literal>;
export type QueryResponse = z.infer<typeof queryResponseSchema>;
