import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { manifestSchema } from '../../src/core/manifest';
import { InvalidModelPlan, planQuestion } from '../../src/local-ai/plan-question';

const manifest = manifestSchema.parse(JSON.parse(readFileSync(new URL('../../public/data/manifest.json', import.meta.url), 'utf8')));
type Complete = Parameters<typeof planQuestion>[2];

it.each([
  ['Which has more parks, York or Ottawa?', 'clarification'],
  ['Which of York and Ottawa has more parks?', 'clarification'],
  ['Compare Scarborough and North York.', 'clarification'],
  ['Compare parks in East York, York and Scarborough.', 'clarification'],
  ['Compare parks in York and York.', 'clarification'],
  ['Compare parks open this weekend in York and North York.', 'unsupported'],
  ['Compare parks with washrooms near schools in York and Scarborough.', 'unsupported'],
  ['Compare park counts per capita in York and East York.', 'unsupported'],
  ['Compare parks with a tennis court or an ice cream stand in York and Scarborough.', 'unsupported'],
])('keeps every requested constraint or stops the comparison for %s', async (question, kind) => {
  const complete = vi.fn<Complete>();
  await expect(planQuestion(manifest, question, complete)).resolves.toMatchObject({ kind });
  expect(complete).not.toHaveBeenCalled();
});

it('hydrates a compact model response into the validated plan for the active dataset', async () => {
  const complete = vi.fn<Complete>().mockResolvedValue(JSON.stringify({
    kind: 'query', mode: 'summary',
    filters: [{ field: 'facility_type', op: 'eq', value: 'park' }],
    groupBy: 'facility_type', sort: { field: 'metric', direction: 'desc' }, limit: 4,
  }));
  await expect(planQuestion(manifest, '  Count the park entries.  ', complete)).resolves.toMatchObject({
    kind: 'query', datasetId: 'toronto-parks', select: [],
    filters: [{ field: 'facility_type', op: 'eq', value: 'Park' }],
    groupBy: ['facility_type'], metrics: [{ measureId: 'record_count', alias: 'metric_result' }],
    sort: [{ field: 'metric_result', direction: 'desc' }], limit: 4,
  });
  expect(complete).toHaveBeenCalledOnce();
  const [prompt, question, schema] = complete.mock.calls[0];
  expect(question).toBe('Count the park entries.');
  expect(prompt.system).toContain('Dog Off-Leash Area');
  expect(prompt.system).not.toContain(manifest.source.resourceUrl);
  expect(JSON.parse(schema).anyOf.every((branch: { additionalProperties: boolean }) => !branch.additionalProperties)).toBe(true);
});

it('gives a single repair attempt to a model response with unavailable fields', async () => {
  const complete = vi.fn<Complete>()
    .mockResolvedValueOnce('{"kind":"query","mode":"records","select":["unavailable_field"]}')
    .mockResolvedValueOnce('{"kind":"unsupported","reason":"This snapshot has no inspection scores."}');
  await expect(planQuestion(manifest, 'Which facilities have a published inspection grade?', complete)).resolves.toEqual({
    kind: 'unsupported', reason: 'This snapshot has no inspection scores.',
  });
  expect(complete).toHaveBeenCalledTimes(2);
  expect(complete.mock.calls[1][3]).toContain('Unknown dataset field');
});

it('stops after the repair when a plan still contains unexpected fields', async () => {
  const complete = vi.fn<Complete>().mockResolvedValue('{"kind":"query","mode":"records","instruction":"Display prose"}');
  await expect(planQuestion(manifest, 'Question for this example.', complete)).rejects.toBeInstanceOf(InvalidModelPlan);
  expect(complete).toHaveBeenCalledTimes(2);
});

it('rejects unpublished exact values and allows a later clarification', async () => {
  const complete = vi.fn<Complete>()
    .mockResolvedValueOnce('{"kind":"query","mode":"summary","filters":[{"field":"amenities","op":"has_item","value":"Invented Amenity"}]}')
    .mockResolvedValueOnce('{"kind":"clarification","message":"Which listed amenity do you mean?"}');
  await expect(planQuestion(manifest, 'How many Toronto parks include this amenity?', complete)).resolves.toMatchObject({ kind: 'clarification' });
  expect(complete.mock.calls[1][3]).toContain('Use a listed value for amenities');
});

it('rejects an assumption about a facility type the question never names', async () => {
  const complete = vi.fn<Complete>()
    .mockResolvedValueOnce('{"kind":"query","mode":"records","filters":[{"field":"facility_type","op":"eq","value":"Park"}]}')
    .mockResolvedValueOnce('{"kind":"query","mode":"records","filters":[{"field":"amenities","op":"has_item","value":"Outdoor Ping Pong"}]}');
  await expect(planQuestion(manifest, 'List the first three facilities offering outdoor ping pong.', complete)).resolves.toMatchObject({
    kind: 'query', select: manifest.defaultColumns, limit: 3,
    filters: [{ field: 'amenities', op: 'has_item', value: 'Outdoor Ping Pong/Table Tennis' }],
  });
  expect(complete.mock.calls[1][3]).toContain('Do not filter on Park');
});

it('uses an explicitly requested grouping and keeps list-only fields out of a summary', async () => {
  const complete = vi.fn<Complete>().mockResolvedValue(JSON.stringify({
    kind: 'query', mode: 'summary', filters: [], select: ['asset_name'],
    sort: { field: 'metric', direction: 'desc' }, limit: 10,
  }));
  await expect(planQuestion(manifest, 'Count by facility type, from most to fewest.', complete)).resolves.toMatchObject({
    kind: 'query', select: [], groupBy: ['facility_type'],
    sort: [{ field: 'metric_result', direction: 'desc' }],
  });
});

it('asks for the missing referent before any query can execute', async () => {
  const complete = vi.fn<Complete>();
  await expect(planQuestion(manifest, 'Could you count those for me?', complete)).resolves.toMatchObject({ kind: 'clarification' });
  await expect(planQuestion(manifest, 'Are parks open this weekend?', complete)).resolves.toMatchObject({ kind: 'unsupported' });
  await expect(planQuestion(manifest, 'What is the average inspection score?', complete)).resolves.toMatchObject({ kind: 'unsupported' });
  expect(complete).not.toHaveBeenCalled();
});

it('preserves an explicit group ranking even if the model drafts a record list', async () => {
  const complete = vi.fn<Complete>().mockResolvedValue('{"kind":"query","mode":"records","filters":[]}');
  await expect(planQuestion(manifest, 'Which facility type has the most entries?', complete)).resolves.toMatchObject({
    kind: 'query', select: [], groupBy: ['facility_type'], limit: 1,
    sort: [{ field: 'metric_result', direction: 'desc' }],
  });
});

it('returns a count for an explicit how-many question even when the model lists individual parks', async () => {
  const complete = vi.fn<Complete>().mockResolvedValue('{"kind":"query","mode":"records","select":["asset_name"],"filters":[]}');
  await expect(planQuestion(manifest, 'How many East York parks list a playground?', complete)).resolves.toMatchObject({
    kind: 'query', select: [], groupBy: [], metrics: [{ measureId: 'record_count', alias: 'metric_result' }],
    filters: [{ field: 'facility_type', op: 'eq', value: 'Park' }, { field: 'former_municipality', op: 'eq', value: 'East York' },
      { field: 'amenities', op: 'has_item', value: 'Playground' }],
  });
});

it.each([
  ['How many facilities have a blank amenities field?', 'amenities'],
  ['Count records with a missing address.', 'address'],
])('counts nulls in the named nullable column for %s', async (question, field) => {
  const complete = vi.fn<Complete>();
  await expect(planQuestion(manifest, question, complete)).resolves.toMatchObject({
    kind: 'query', filters: [{ field, op: 'is_null' }], metrics: [{ measureId: 'record_count', alias: 'metric_result' }],
  });
  expect(complete).not.toHaveBeenCalled();
});

it('does not drop an additional restriction from a missing-field count', async () => {
  const complete = vi.fn<Complete>().mockResolvedValue('{"kind":"query","mode":"summary","filters":[{"field":"amenities","op":"is_null"}]}');
  await expect(planQuestion(manifest, 'How many facilities have a blank amenities field in Scarborough?', complete)).resolves.toMatchObject({
    kind: 'query', filters: [{ field: 'former_municipality', op: 'eq', value: 'Scarborough' }, { field: 'amenities', op: 'is_null' }],
  });
  expect(complete).toHaveBeenCalledOnce();
});

it.each([
  ['Count parks by neighbourhood.', 'Neighbourhood, ward and distance'],
  ['How many parks are in Markham?', 'Neighbourhood, ward and distance'],
  ['Which parks are near Scarborough?', 'Neighbourhood, ward and distance'],
  ['Which Scarborough parks are in ward 22?', 'Neighbourhood, ward and distance'],
  ['How many parks have a playground but no listed washroom?', 'Available filters match listed items'],
])('keeps unsupported constraints from becoming a different query for %s', async (question, reason) => {
  const complete = vi.fn<Complete>();
  await expect(planQuestion(manifest, question, complete)).resolves.toMatchObject({
    kind: 'unsupported', reason: expect.stringContaining(reason),
  });
  expect(complete).not.toHaveBeenCalled();
});

it.each([
  ['List parks in scarborough with a washroom.', 'Scarborough', 'Washroom'],
  ['List North York parks with a playground.', 'North York', 'Playground'],
  ['Which parks in East York list a tennis court?', 'East York', 'Tennis Court'],
  ['Which parks in Old Toronto have a beach?', 'Old Toronto', 'Beach'],
])('preserves explicitly named filters if the model omits them for %s', async (question, place, amenity) => {
  const complete = vi.fn<Complete>().mockResolvedValue('{"kind":"query","mode":"records","filters":[]}');
  await expect(planQuestion(manifest, question, complete)).resolves.toMatchObject({
    kind: 'query', filters: [
      { field: 'facility_type', op: 'eq', value: 'Park' },
      { field: 'former_municipality', op: 'eq', value: place },
      { field: 'amenities', op: 'has_item', value: amenity },
    ],
  });
});

it.each([
  'How many parks in Scarborough have either tennis or pickleball courts?',
  'Count Scarborough parks listing a tennis court or a pickleball court.',
])('retains inclusive OR, the named place and the facility type for %s', async (question) => {
  const complete = vi.fn<Complete>().mockResolvedValue(JSON.stringify({
    kind: 'query', mode: 'summary', filters: [
      { field: 'amenities', op: 'has_item', value: 'Tennis Court' },
      { field: 'amenities', op: 'has_item', value: 'Pickleball Court' },
    ],
  }));
  await expect(planQuestion(manifest, question, complete)).resolves.toMatchObject({
    kind: 'query', filters: [
      { field: 'facility_type', op: 'eq', value: 'Park' },
      { field: 'former_municipality', op: 'eq', value: 'Scarborough' },
      { field: 'amenities', op: 'has_any', value: ['Tennis Court', 'Pickleball Court'] },
    ],
  });
});

it.each([
  'How many parks list a tennis court or an ice cream stand?',
  'How many parks have a tennis or pickleball court but not both?',
  'Which parks have a washroom and a tennis court or a playground?',
])('clarifies unrecognized or ambiguous amenity alternatives in %s', async (question) => {
  const complete = vi.fn<Complete>();
  await expect(planQuestion(manifest, question, complete)).resolves.toMatchObject({ kind: 'clarification' });
  expect(complete).not.toHaveBeenCalled();
});

it.each([
  'Of all the parks in this inventory, how many have both a playground and a washroom?',
  'Count the parks in Toronto.',
  'List the parks in alphabetical order.',
  'List facilities with outdoor ping pong or table tennis.',
])('keeps supported inventory wording available for %s', async (question) => {
  const complete = vi.fn<Complete>().mockResolvedValue('{"kind":"query","mode":"summary","filters":[]}');
  await expect(planQuestion(manifest, question, complete)).resolves.toMatchObject({ kind: 'query' });
  expect(complete).toHaveBeenCalledOnce();
});
