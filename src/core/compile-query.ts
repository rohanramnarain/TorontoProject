import type { Column, DatasetManifest, Measure } from './manifest';
import type { QueryLiteral } from './query-schema';
import { validatePlan } from './validate-plan';

export const tableName = 'snapshot_records';
export const sqlType: Record<Column['type'], string> = {
  string: 'VARCHAR', number: 'DOUBLE', integer: 'BIGINT', boolean: 'BOOLEAN', date: 'DATE',
};

export const resultFields = {
  total: '__total_rows', matched: '__matched_records', latitude: '__latitude',
  longitude: '__longitude', location: '__location',
} as const;

export type ResultColumn = Pick<Column, 'name' | 'label' | 'type' | 'units'>;

export function quoteIdentifier(name: string) {
  return `"${name.replaceAll('"', '""')}"`;
}

function measureProjection(measure: Measure, source: Column | undefined, recordCount: string) {
  if (measure.operation === 'count') return { sql: recordCount, type: 'integer' } as const;
  const field = quoteIdentifier(source!.name);
  const expression = `${measure.operation}(${field})`;
  if (measure.operation === 'avg' || source!.type === 'number') return { sql: expression, type: 'number' } as const;
  // DuckDB sums BIGINT into HUGEINT. An explicit checked cast preserves exact Arrow BIGINT results.
  return { sql: measure.operation === 'sum' ? `CAST(${expression} AS BIGINT)` : expression, type: 'integer' } as const;
}

export function compileQuery(manifest: DatasetManifest, input: unknown) {
  const plan = validatePlan(manifest, input);
  const fields = new Map(manifest.columns.map((column) => [column.name, column]));
  const field = (name: string) => fields.get(name)!;
  const measures = new Map(manifest.measures.map((measure) => [measure.id, measure]));
  const columns: ResultColumn[] = [...plan.select, ...plan.groupBy].map((name) => field(name));
  const projection = columns.map(({ name, type }) => {
    const identifier = quoteIdentifier(name);
    return type === 'date' ? `CAST(${identifier} AS VARCHAR) AS ${identifier}` : identifier;
  });
  const values: QueryLiteral[] = [...(plan.compareValues ?? [])];
  // An unmatched category produces one left-join row with a null record key.
  const recordCount = plan.compareValues ? `count(matched.${quoteIdentifier(manifest.primaryKey)})` : 'count(*)';
  const where = plan.filters.map((filter) => {
    const column = field(filter.field);
    const identifier = quoteIdentifier(column.name);
    const parameter = `CAST(? AS ${sqlType[column.type]})`;
    if (!('value' in filter)) return `${identifier} IS ${filter.op === 'is_not_null' ? 'NOT ' : ''}NULL`;
    if (filter.op === 'in') {
      values.push(...filter.value);
      return `${identifier} IN (${filter.value.map(() => parameter).join(', ')})`;
    }
    if (filter.op === 'has_any') {
      values.push(...filter.value);
      return `list_has_any(string_split(lower(${identifier}), ', '), [${filter.value.map(() => `lower(${parameter})`).join(', ')}])`;
    }
    values.push(filter.value);
    switch (filter.op) {
      case 'eq': return `${identifier} = ${parameter}`;
      case 'neq': return `${identifier} <> ${parameter}`;
      case 'gte': return `${identifier} >= ${parameter}`;
      case 'lte': return `${identifier} <= ${parameter}`;
      case 'contains': return `contains(lower(${identifier}), lower(${parameter}))`;
      case 'has_item': return `list_contains(string_split(lower(${identifier}), ', '), lower(${parameter}))`;
    }
  });

  for (const { measureId, alias } of plan.metrics) {
    const measure = measures.get(measureId)!;
    const source = measure.operation === 'count' ? undefined : field(measure.field);
    const { sql, type } = measureProjection(measure, source, recordCount);
    projection.push(`${sql} AS ${quoteIdentifier(alias)}`);
    columns.push({ name: alias, label: measure.label, type, units: source?.units });
  }

  const geo = plan.metrics.length === 0 ? manifest.geo : undefined;
  if (geo) {
    projection.push(
      `${quoteIdentifier(field(geo.latColumn).name)} AS ${resultFields.latitude}`,
      `${quoteIdentifier(field(geo.lonColumn).name)} AS ${resultFields.longitude}`,
      `${quoteIdentifier(field(geo.labelColumn).name)} AS ${resultFields.location}`,
    );
  }
  projection.push(`count(*) OVER () AS ${resultFields.total}`);
  if (plan.metrics.length) {
    const matched = plan.groupBy.length ? `CAST(sum(${recordCount}) OVER () AS BIGINT)` : recordCount;
    projection.push(`${matched} AS ${resultFields.matched}`);
  }

  const ties = plan.metrics.length ? plan.groupBy : [manifest.primaryKey];
  const sort = [
    ...plan.sort,
    ...ties.filter((name) => !plan.sort.some(({ field }) => field === name)).map((name) => ({ field: name, direction: 'asc' })),
  ];
  const whereClause = where.length ? `\nWHERE ${where.join('\n  AND ')}` : '';
  let from = `FROM ${tableName}${whereClause}`;
  if (plan.compareValues) {
    const key = quoteIdentifier(plan.groupBy[0]);
    from = `FROM (VALUES (CAST(? AS VARCHAR)), (CAST(? AS VARCHAR))) AS requested(${key})\n` +
      `LEFT JOIN (SELECT * FROM ${tableName}${whereClause}) AS matched USING (${key})`;
  }
  const clauses = [`SELECT ${projection.join(',\n       ')}`, from];
  if (plan.groupBy.length) clauses.push(`GROUP BY ${plan.groupBy.map(quoteIdentifier).join(', ')}`);
  if (sort.length) clauses.push(`ORDER BY ${sort.map(({ field, direction }) => `${quoteIdentifier(field)} ${direction.toUpperCase()} NULLS LAST`).join(', ')}`);
  clauses.push('LIMIT ?');
  values.push(plan.limit);
  return { sql: clauses.join('\n'), plan, values, columns, hasMap: Boolean(geo) };
}
