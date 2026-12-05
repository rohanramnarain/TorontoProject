import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { manifestSchema } from '../../src/core/manifest';
import { InvalidModelPlan, planQuestion } from '../../src/local-ai/plan-question';

const manifest = manifestSchema.parse(JSON.parse(readFileSync(new URL('../../public/data/manifest.json', import.meta.url), 'utf8')));
type Complete = Parameters<typeof planQuestion>[2];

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
