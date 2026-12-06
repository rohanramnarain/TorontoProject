import type { DatasetManifest } from './manifest';
import { maxRows, type QueryPlan, type QueryResponse } from './query-schema';
import { validatePlan } from './validate-plan';

const listingRequests = [
  /^(?:show me )?which ones(?: are (?:they|those))?$/,
  /^(?:which of them|which are those|where are they)$/,
  /^(?:what are|give me|list|show(?: me)?) (?:their|the) (?:names|addresses|names and addresses|addresses and names)$/,
  /^(?:list|show)(?: me)? (?:them|(?:those|these|the matching) (?:facilities|records))(?: with (?:their )?addresses)?$/,
  /^name them$/,
];

export function recordFollowUp(manifest: DatasetManifest, question: string, previous?: QueryPlan): QueryResponse | undefined {
  if (manifest.id !== 'toronto-parks') return;
  const text = question.trim().toLowerCase().replace(/\s+/g, ' ').replace(/[.!?]+$/, '')
    .replace(/^(?:(?:can|could|would) you )?(?:please,? )?/, '').replace(/,? please$/, '');
  if (!listingRequests.some((pattern) => pattern.test(text))) {
    // A qualifier on a follow-up needs explicit scope. Never list records after dropping it.
    if (/^(?:(?:show me )?which (?:ones|of them|of those|of these)|where are they|(?:what are|give me) their|(?:list|show)(?: me)? (?:them|their|those|these)|name them)\b/.test(text)) {
      return { kind: 'clarification', message: 'Please ask for the list in one question and include the area and any filters you want to use.' };
    }
    return;
  }
  if (!previous || previous.datasetId !== manifest.id) {
    return { kind: 'clarification', message: 'Ask for a count or a list first, then ask which records it found.' };
  }
  if (previous.groupBy.length) {
    return { kind: 'clarification', message: 'Which group should I list? Include the group and any amenity filters in your question.' };
  }
  const isList = previous.metrics.length === 0;
  const sort: QueryPlan['sort'] = isList ? previous.sort : [{ field: 'asset_name', direction: 'asc' }];
  return validatePlan(manifest, {
    kind: 'query', datasetId: manifest.id,
    select: [...new Set(['asset_name', 'address', ...sort.map(({ field }) => field)])],
    filters: previous.filters, sort, groupBy: [], metrics: [],
    limit: isList ? previous.limit : maxRows, visualization: 'table',
  });
}
