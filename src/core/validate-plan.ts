import { z } from 'zod';
import type { Column, DatasetManifest } from './manifest';
import { queryPlanSchema, type FilterOperator, type QueryLiteral, type QueryPlan } from './query-schema.ts';

export const operatorLabels: Record<FilterOperator, string> = {
  eq: 'Equals', neq: 'Does not equal', in: 'Is one of', contains: 'Contains text',
  has_item: 'Includes item', has_any: 'Includes any of', gte: 'At least', lte: 'At most',
  is_null: 'Is blank', is_not_null: 'Is filled',
};

export function filterOperators(column: Column): FilterOperator[] {
  if (column.isList) return ['has_item', 'has_any', 'is_null', 'is_not_null'];
  const operators: FilterOperator[] = ['eq', 'neq', 'in'];
  if (column.type === 'string') operators.push('contains');
  if (column.type === 'number' || column.type === 'integer' || column.type === 'date') operators.push('gte', 'lte');
  if (column.nullable) operators.push('is_null', 'is_not_null');
  return operators;
}

const dateLiteral = z.iso.date();

function acceptsValue(column: Column, value: QueryLiteral) {
  switch (column.type) {
    case 'date': return dateLiteral.safeParse(value).success;
    case 'integer': return typeof value === 'number' && Number.isSafeInteger(value);
    default: return typeof value === column.type;
  }
}

function assertUnique(fields: string[], label: string) {
  if (new Set(fields).size !== fields.length) throw new Error(`${label} must be unique.`);
}

export function validatePlan(manifest: DatasetManifest, input: unknown): QueryPlan {
  const parsed = queryPlanSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue.path.join('.');
    throw new Error(field ? `Invalid query field ${field}. ${issue.message}` : 'Invalid query plan.');
  }
  const plan = parsed.data;
  if (plan.datasetId !== manifest.id) throw new Error('The query refers to a different dataset.');

  const columns = new Map(manifest.columns.map((column) => [column.name, column]));
  const measures = new Map(manifest.measures.map((measure) => [measure.id, measure]));
  const getColumn = (name: string) => {
    const column = columns.get(name);
    if (!column) throw new Error(`Unknown dataset field ${name}.`);
    return column;
  };

  assertUnique(plan.select, 'Selected fields');
  assertUnique(plan.groupBy, 'Grouping fields');
  assertUnique(plan.sort.map(({ field }) => field), 'Sort fields');
  assertUnique(plan.metrics.map(({ alias }) => alias), 'Measure aliases');

  for (const field of plan.select) getColumn(field);
  for (const field of plan.groupBy) {
    const column = getColumn(field);
    if (!column.groupable) throw new Error(`Grouping is unavailable for ${column.label}.`);
  }
  for (const filter of plan.filters) {
    const column = getColumn(filter.field);
    if (!filterOperators(column).includes(filter.op)) throw new Error(`${operatorLabels[filter.op]} is unavailable for ${column.label}.`);
    if ('value' in filter && (Array.isArray(filter.value) ? filter.value : [filter.value]).some((value) => !acceptsValue(column, value))) {
      throw new Error(`Use ${column.type === 'date' ? 'a date in YYYY-MM-DD format' : `a value of type ${column.type}`} for ${column.label}.`);
    }
  }
  for (const { measureId, alias } of plan.metrics) {
    if (!measures.has(measureId)) throw new Error(`Unknown dataset measure ${measureId}.`);
    if (columns.has(alias)) throw new Error(`The measure alias ${alias} is already a dataset field.`);
  }
  if (plan.compareValues) {
    const group = columns.get(plan.groupBy[0]);
    if (plan.groupBy.length !== 1 || plan.metrics.length !== 1 || measures.get(plan.metrics[0].measureId)?.operation !== 'count') {
      throw new Error('A comparison needs one grouping field and a record count.');
    }
    assertUnique(plan.compareValues, 'The two comparison values');
    if (!plan.compareValues.every((value) => group?.values?.includes(value)) || group?.isList) {
      throw new Error('Choose two published categories from the grouping field.');
    }
    if (plan.limit < 2) throw new Error('Allow at least two rows to show both comparison values.');
    if (plan.filters.some(({ field }) => field === group?.name)) {
      throw new Error('Select the two comparison values in the comparison controls and remove filters on the same field.');
    }
  }
  if (plan.metrics.length === 0 ? plan.select.length === 0 || plan.groupBy.length > 0 : plan.select.length > 0) {
    throw new Error('Choose fields for a record list or measures for a summary.');
  }
  const outputs = new Set([...plan.select, ...plan.groupBy, ...plan.metrics.map(({ alias }) => alias)]);
  if (plan.sort.some(({ field }) => !outputs.has(field))) throw new Error('Sort fields must appear in the result.');
  if (plan.visualization === 'bar' && (plan.groupBy.length !== 1 || plan.metrics.length !== 1)) {
    throw new Error('A bar chart needs one grouping field and one measure.');
  }
  if (plan.visualization === 'map' && (!manifest.geo || plan.metrics.length > 0)) {
    throw new Error('A map needs individual records from a dataset with coordinates.');
  }
  return plan;
}
