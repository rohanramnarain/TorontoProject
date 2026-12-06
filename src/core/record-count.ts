import type { DatasetManifest } from './manifest';
import type { QueryFilter, QueryResponse } from './query-schema';
import { recognizeItems, words } from './question-terms';
import { validatePlan } from './validate-plan';

// Translate only complete requests for record counts. Each modifier must match a published value.
export function recordCountQuestion(manifest: DatasetManifest, question: string): QueryResponse | undefined {
  if (manifest.id !== 'toronto-parks') return;
  const text = words(question.replace(/\bfacilities\b/gi, 'facility').replace(/\bbeaches\b/gi, 'beach')).trim();
  const opening = /^(?:how many|count(?: the)?|(?:give me |what is )the (?:number|count) of) (.+)$/.exec(text);
  if (!opening) return;
  const columnValues = (field: string) => manifest.columns.find(({ name }) => name === field)?.values ?? [];
  const areas = columnValues('former_municipality');
  const amenities = columnValues('amenities');
  const places = recognizeItems(` ${opening[1]} `, areas);
  const marked = recognizeItems(places.marked.replaceAll('@', '#'), amenities, true).marked.trim();

  const location = '(?:#\\d+|(?:the city of )?toronto)';
  const subject = new RegExp(`^(?:${location} )?(park|community centre|civic centre|facility|record)(?: record| entrie)?\\b`).exec(marked);
  if (!subject) return;
  let rest = marked.slice(subject[0].length).trim();
  // Accept a trailing or intervening "in <area>", but never discard an unrecognized place or other text.
  rest = rest.replace(new RegExp(`(?:^| )(?:in|across) ${location}(?= |$)`, 'g'), ' ').replace(/\s+/g, ' ').trim();
  rest = rest.replace(/^(?:(?:are|is) (?:there|listed)|are|listed)(?: |$)/, '').trim();
  if (places.named.length > 1 || (places.named.length && /\btoronto\b/.test(places.marked))) return;

  const filters: QueryFilter[] = [];
  const type = columnValues('facility_type').find((name) => words(name).trim() === subject[1]);
  if (type) filters.push({ field: 'facility_type', op: 'eq', value: type });
  if (places.named.length) filters.push({ field: 'former_municipality', op: 'eq', value: places.named[0] });
  if (rest) {
    const items = /^(?:with|have|ha|list|include|offer|that (?:have|list|include|offer)|come with|listing) (?:(both|either) )?(?:(?:a|an) )?@(\d+)(?: (and|or) (?:(?:a|an) )?@(\d+))?$/.exec(rest);
    if (!items) {
      // If a named amenity is only half of a requested condition, never pass a partial filter on to the model.
      if (/^(?:with|have|list|include|offer)\b/.test(rest) && /@\d+/.test(rest) && /\b(?:and|or)\b/.test(rest) && !/\b(?:by|per)\b/.test(rest)) {
        return { kind: 'clarification', message: 'Which listed amenities should I count? Name up to two and say whether a facility needs either one or both.' };
      }
      return;
    }
    if ((items[1] === 'both' && items[3] !== 'and') || (items[1] === 'either' && items[3] !== 'or')) {
      return { kind: 'clarification', message: 'Should a facility list either of those amenities, or both of them?' };
    }
    const values = [items[2], items[4]].filter((index) => index !== undefined).map((index) => amenities[Number(index)]);
    if (items[3] === 'or') filters.push({ field: 'amenities', op: 'has_any', value: values });
    else for (const value of values) filters.push({ field: 'amenities', op: 'has_item', value });
  }
  const measure = manifest.measures.find(({ operation }) => operation === 'count');
  if (!measure) return;
  return validatePlan(manifest, { kind: 'query', datasetId: manifest.id, select: [], filters, groupBy: [],
    metrics: [{ measureId: measure.id, alias: 'total' }], sort: [], limit: 1, visualization: 'table' });
}
