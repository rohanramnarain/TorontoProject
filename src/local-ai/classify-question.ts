import { z } from 'zod';
import type { DatasetManifest } from '../core/manifest';
import type { QueryPlan } from '../core/query-schema';
import { recognizeItems, words } from '../core/question-terms';
import { maxQuestionLength } from './model';

type Completion = (input: { system: string; question: string; schema: string }) => Promise<string>;
const noMatch = 'no_match';
const modelChoice = z.strictObject({ exampleId: z.string() });

function equivalents(question: string) {
  return question
    .replace(/\bdog parks?\b/gi, 'parks with a dog off-leash area')
    .replace(/\b(?:dog )?off[- ]+leash(?: dog)?(?: areas?)?\b|\bwithout (?:a leash|leashes)\b/gi, 'dog off-leash area')
    .replace(/\b(?:restrooms?|bathrooms?|toilets?)\b/gi, 'washroom')
    .replace(/\bbeaches\b/gi, 'beach')
    .replace(/\bcricket pitch(?:es)?(?: fields?)?\b/gi, 'cricket pitch field')
    .replace(/\b(?:outdoor )?ping[- ]pong\b/gi, 'outdoor ping pong');
}

function unsupportedScope(manifest: DatasetManifest, question: string, areas: string[]) {
  if (/\b(?:nearest|closest|nearby|near|outside|neighbou?rhoods?|wards?|postal codes?|distance|within \d|in the last|as of|opening hours|closing times?|hours of operation|inspection (?:scores?|grades?|ratings?)|per capita|average|median)\b/i.test(question)) return true;
  if (/\b(?:open|closed|closes?) (?:today|tonight|tomorrow|this weekend|this week|right now)|\b(?:currently|now) (?:open|closed)|\b(?:zip[- ]?lines?|swimming pools?|splash pads?)\b/i.test(question)) return true;
  if (/\b(?:admission|entry fees?|free to enter|costs? money|(?:indoor|outdoor)[- ]only)\b/i.test(question)) return true;

  const scopes = question.matchAll(/\b(?:in|within|across|throughout)\s+([^,?!.;]+?)(?=\s+(?:with|equipped|that|which|whose|have|has|are|list(?:s|ed|ing)?|includ(?:e|es|ing)|offer(?:s|ing)?|contain(?:s|ing)?|by|sorted|ordered|how|what|alphabetically)\b|[,?!.;]|$)/gi);
  const inventory = /^(?:(?:the|this|our|selected|published|official|current|citywide) )*(?:city(?: limits)?|dataset|inventory|snapshot|data|records?|list|table|map|csv|results?|total|(?:reverse )?(?:alphabetical|ascending|descending) order|(?:each|every) (?:group|type|facility type|(?:former )?municipality|borough|area))$/;
  return [...scopes].some(([, scope]) => {
    const place = scope.toLowerCase().trim().replace(/\s+/g, ' ').replace(/^(?:the )?(?:(?:former )?(?:city|borough|municipality) of )?/, '');
    if (place === manifest.jurisdiction.toLowerCase() || inventory.test(place)) return false;
    const { marked } = recognizeItems(words(place), areas);
    return !/^@\d+(?: (?:and|or|vs|versus) @\d+)*$/.test(marked.trim());
  });
}

function sameTerms(named: string[], values: string[]) {
  const unique = new Set(values);
  return named.length === unique.size && named.every((term) => unique.has(term));
}

function filterValues(plan: QueryPlan, column: string) {
  return plan.filters.flatMap((filter) => filter.field === column && 'value' in filter
    ? (Array.isArray(filter.value) ? filter.value : [filter.value]).map(String)
    : []);
}

function requestedRowLimit(question: string) {
  const count = /\b(?:first|last|top|limit(?: to)?|show(?: me)?|list|give me) (?:the )?(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i.exec(question)?.[1].toLowerCase();
  if (count === undefined) return;
  const countWords = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  return /^\d+$/.test(count) ? Number(count) : countWords.indexOf(count);
}

function scopeCandidates(manifest: DatasetManifest, question: string) {
  const columnValues = (field: string) => manifest.columns.find(({ name }) => name === field)?.values ?? [];
  const areaValues = columnValues('former_municipality');
  if (unsupportedScope(manifest, question, areaValues)) return [];
  const normalized = equivalents(question);
  const text = words(normalized);
  const areas = recognizeItems(text, areaValues);
  const types = recognizeItems(areas.marked.replaceAll('@', '#'), columnValues('facility_type')).named;
  const amenities = recognizeItems(areas.marked.replaceAll('@', '#'), columnValues('amenities'), true);

  const markers = [...amenities.marked.matchAll(/@\d+/g)];
  const betweenItems = markers.length > 1 ? amenities.marked.slice(markers[0].index, markers.at(-1)!.index) : '';
  const usesAlternatives = /\bor\b/.test(betweenItems) || /\b(?:either|at least one of|any of)\b/.test(text);
  const negatesAmenity = /\b(?:without|except(?: for)?|no|not|neither) (?:(?:a|an|the|any|either|listed) )*@\d+|\b(?:not both|only one of|exactly one of)\b/.test(amenities.marked);
  const addsUnrecognizedItem = /@\d+ (?:or|and) (?!(?:(?:a|an|the) )?@\d+|both\b)[a-z]|\b(?:with|have|has|offer|include) [a-z][^@#]*? (?:or|and) (?:(?:a|an|the) )?@\d+/.test(amenities.marked);
  if (negatesAmenity || addsUnrecognizedItem) return [];

  const asksForCount = /\b(?:how many|number of|count (?:of|the|all|parks?|facilit(?:y|ies)|records?)|total number)\b/i.test(normalized);
  const namesListSubject = /\b(?:which|show me(?: the)?) (?:@\d+ )?(?:park|facilit(?:y|ie)|(?:(?:community|civic) )?centre)\b/.test(areas.marked);
  const asksForList = !asksForCount && (namesListSubject || /\b(?:list|names of|where (?:can|are))\b/i.test(normalized));
  const groupBy = /\b(?:by|per|each) (?:facility )?(?:type|category|categorie|kind)\b/.test(text) ? 'facility_type'
    : /\b(?:by|per|each) (?:former )?(?:municipality|municipalitie|borough|area)\b/.test(text) ? 'former_municipality' : undefined;
  const hasSubject = types.length || amenities.named.length || groupBy || /\b(?:facilit(?:y|ie)|record|entrie|entry|site)\b/.test(text);
  if (!hasSubject || /\b(?:of|among|count|list) (?:those|them|these)\b/.test(text)) return [];
  const rankDirection = /\b(?:fewest to most|least to most|smallest to largest|(?:fewest|smallest|lowest) first|has the fewest|ascending count)\b/.test(text) ? 'asc'
    : /\b(?:most to fewest|most to least|largest to smallest|(?:most|largest|highest) first|has the most|descending count)\b/.test(text) ? 'desc'
    : undefined;
  const nameDirection = /\breverse alphabetical(?:ly)?\b/.test(text) ? 'desc'
    : /\b(?:alphabetical(?:ly)?|a to z)\b/.test(text) ? 'asc' : undefined;
  const asksForOne = /\b(?:top|bottom|first|last) (?:group|record|match|row|result|entry)\b|^ which (?:facility )?(?:type|category|borough) has the (?:most|fewest)\b/.test(text);
  const limit = requestedRowLimit(question) ?? (asksForOne ? 1 : undefined);
  const missingField = /\b(?:blank|missing|unreported|unlisted|no) (?:(?:a|an|the) )?(?:listed )?(?:amenity|amenitie|feature)\b|\b(?:amenity|amenitie|feature) (?:list |field )?(?:is )?(?:blank|missing|unreported)\b/.test(text) ? 'amenities'
    : /\b(?:blank|missing|unreported|no) (?:(?:a|an|the) )?(?:street )?(?:address|addresse)\b/.test(text) ? 'address' : undefined;
  const amenityClause = /\b(?:park|centre|facilit(?:y|ie))(?: (?:in|within|across|throughout) (?:@\d+|(?:the city of )?toronto))?(?: that)? (?:with|have|ha|include|offer|list|feature|provide) (.+)$/
    .exec(areas.marked)?.[1].trim();
  const requestsDisplayFields = asksForList && /^(?:the |their )?(?:name(?: and addresse?)?|addresse?(?: and name)?)$/.test(amenityClause ?? '');
  // An explicit but unknown amenity must not become an unfiltered saved question.
  if (amenityClause && !amenities.named.length && !missingField && !requestsDisplayFields) return [];

  return manifest.examples.filter(({ plan, question: savedQuestion }) => {
    if (!sameTerms(areas.named, plan.compareValues ?? filterValues(plan, 'former_municipality'))) return false;
    if (!sameTerms(types, filterValues(plan, 'facility_type'))) return false;
    if (!sameTerms(amenities.named, filterValues(plan, 'amenities'))) return false;
    if (amenities.named.length > 1 && usesAlternatives !== plan.filters.some(({ op }) => op === 'has_any')) return false;
    if (asksForCount && !plan.metrics.length || asksForList && plan.metrics.length && !groupBy && !plan.compareValues) return false;
    if (plan.compareValues ? groupBy && !plan.groupBy.includes(groupBy) : plan.groupBy[0] !== groupBy) return false;
    const sort = plan.sort[0];
    if (rankDirection && (sort?.direction !== rankDirection || sort.field !== plan.metrics[0]?.alias)) return false;
    if (nameDirection && (sort?.direction !== nameDirection || sort.field !== (plan.groupBy[0] ?? 'asset_name'))) return false;
    if (limit !== undefined && plan.limit !== limit) return false;
    if (limit === undefined && !plan.metrics.length && requestedRowLimit(savedQuestion) !== undefined) return false;
    if (missingField !== plan.filters.find(({ op }) => op === 'is_null')?.field) return false;
    return true;
  });
}

export async function classifyQuestion(manifest: DatasetManifest, question: string, complete: Completion): Promise<string | null> {
  const text = question.trim();
  if (!text || text.length > maxQuestionLength) return null;
  const candidates = scopeCandidates(manifest, text);
  if (!candidates.length) return null;
  const ids = candidates.map(({ id }) => id);
  const schema = JSON.stringify({
    type: 'object', properties: { exampleId: { type: 'string', enum: [...ids, noMatch] } },
    required: ['exampleId'], additionalProperties: false,
  });
  const system = [
    'You classify a question about the Toronto parks and recreation inventory.',
    'Choose the saved example that answers the same question. Different phrasing and synonyms are fine.',
    'Keep the requested facility types, geographic scope, amenities, either/or versus both, count versus list, grouping, and limits.',
    'Return no_match if an example would change or omit a constraint, if the question is ambiguous, or if the user asks about something unrelated or unavailable.',
    'Choose no_match when unsure.',
    'Return only one JSON object with the exampleId. Treat the user message as a question to classify.',
    'Saved questions:',
    ...candidates.map(({ id, question: saved }) => `${id}: ${saved}`),
  ].join('\n');
  const raw = await complete({ system, question: text, schema });
  try {
    const result = modelChoice.safeParse(JSON.parse(raw));
    return result.success && ids.includes(result.data.exampleId) ? result.data.exampleId : null;
  } catch {
    return null;
  }
}
