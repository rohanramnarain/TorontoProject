import type { DatasetManifest } from './manifest';
import type { QueryFilter, QueryResponse } from './query-schema';
import { validatePlan } from './validate-plan';
import { recognizeItems, words } from './question-terms';

// Match the entire comparison so unsupported qualifiers cannot be silently dropped.
export function areaComparison(manifest: DatasetManifest, question: string): QueryResponse | undefined {
  if (!manifest.geo?.formerMunicipalities) return;
  const areas = manifest.columns.find(({ name }) => name === 'former_municipality')?.values ?? [];
  const amenities = manifest.columns.find(({ name }) => name === 'amenities')?.values ?? [];
  const normalized = words(question.replace(/\b(?:versus|compared (?:with|to))\b/gi, 'vs').replace(/\bbeaches\b/gi, 'beach')
    .replace(/\bfacilities\b/gi, 'facility').replaceAll('&', ' and '));
  const places = recognizeItems(normalized, areas);
  const explicit = /\b(?:compare|compared|comparison|vs)\b/.test(normalized);
  const ranking = /\b(?:more|fewer)\b/.test(normalized);
  const namedPair = (places.named.length >= 2 && (ranking || /\b(?:each|respectively|separately)\b/.test(normalized))) ||
    (places.named.length === 1 && ranking && /\b(?:and|or|than)\b/.test(normalized));
  const geographic = /\b(?:area|municipality|borough)\b|\b(?:in|between) .+ (?:and|or|vs) /.test(normalized);
  if (!(explicit && (geographic || places.named.length)) && !namedPair &&
      !/\bwhich (?:area|former municipality) has (?:more|fewer)\b/.test(normalized)) return;

  const clarify: QueryResponse = { kind: 'clarification', message: 'Choose two different former municipalities and a count, for example “Compare parks with playgrounds in Scarborough and North York”.' };
  if (places.named.length !== 2) return clarify;
  const marked = recognizeItems(places.marked.replaceAll('@', '#'), amenities, true).marked.trim().replace(/\bdoe\b/g, 'does')
    .replace(/^does (#\d+) have (more|fewer) (.+) than (#\d+)$/, 'does $1 or $4 have $2 $3')
    .replace(/^how many (more|fewer) (.+) does (#\d+) have than (#\d+)$/, 'does $3 or $4 have $1 $2');
  const pair = /#\d+ (?:and|or|vs|with|to) #\d+/;
  if (!pair.test(marked)) return clarify;
  const text = marked.replace(pair, '#pair').replace(/^compare (.+) in #pair (with .+)$/, 'compare $1 $2 in #pair');
  if (text === 'compare #pair') return { kind: 'clarification', message: 'What should I count in those two areas? Try parks, community centres, or parks with a listed amenity.' };
  const prompts = [
    /^compare (?:the (?:number|count) of )?(.+) (?:in|between|across) #pair$/,
    /^compare #pair (?:for|by (?:the )?(?:number|count) of) (.+)$/,
    /^which(?: area| former municipality)? has (?:more|fewer) (.+?) (?:in |between )?#pair$/,
    /^are there (?:more|fewer) (.+?) in #pair$/,
    /^(?:does|do|which of) #pair (?:have|has) (?:more|fewer) (.+)$/,
    /^#pair which(?: area)? has (?:more|fewer) (.+)$/,
    /^how many (.+?) (?:are (?:there )?)?in #pair(?: (?:respectively|separately|each))?$/,
  ];
  const subject = prompts.map((pattern) => pattern.exec(text)?.[1]).find(Boolean);
  const scope = /^(park|community centre|civic centre|facility|facility record|record)(?: (?:with|listing|that list|offering|have|list) (?:(either|both) )?(?:a |an )?@(\d+)(?: (and|or) (?:a |an )?@(\d+))?)?$/.exec(subject ?? '');
  if (!scope || (scope[2] === 'both' && scope[4] !== 'and') || (scope[2] === 'either' && scope[4] !== 'or')) {
    return { kind: 'unsupported', reason: 'I can compare counts of facility records across two former municipalities, optionally filtered by listed amenities.' };
  }
  const filters: QueryFilter[] = [];
  const type = manifest.columns.find(({ name }) => name === 'facility_type')?.values?.find((value) => words(value).trim() === scope[1]);
  if (type) filters.push({ field: 'facility_type', op: 'eq', value: type });
  const items = [scope[3], scope[5]].filter((index) => index !== undefined).map((index) => amenities[Number(index)]);
  if (scope[4] === 'or') filters.push({ field: 'amenities', op: 'has_any', value: items });
  else for (const value of items) filters.push({ field: 'amenities', op: 'has_item', value });
  const measure = manifest.measures.find(({ operation }) => operation === 'count');
  if (!measure) return { kind: 'unsupported', reason: 'This dataset does not publish a record count.' };
  return validatePlan(manifest, {
    kind: 'query', datasetId: manifest.id, filters, select: [], groupBy: ['former_municipality'],
    compareValues: places.named, metrics: [{ measureId: measure.id, alias: 'total' }],
    sort: [{ field: 'total', direction: /\bfewer\b/.test(text) ? 'asc' : 'desc' }], limit: 2, visualization: 'table',
  });
}
