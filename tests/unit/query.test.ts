import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parse } from 'csv-parse/sync';
import * as duckdb from '@duckdb/duckdb-wasm/blocking';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compileQuery, resultFields, tableName } from '../../src/core/compile-query';
import { resultCsv } from '../../src/core/export-csv';
import { manifestSchema } from '../../src/core/manifest';
import { maxRows, queryResponseSchema, type QueryPlan } from '../../src/core/query-schema';
import { validatePlan } from '../../src/core/validate-plan';
import { areaComparison } from '../../src/core/area-comparison';
import { recordCountQuestion } from '../../src/core/record-count';
import { recordFollowUp } from '../../src/core/record-follow-up';

const real = manifestSchema.parse(JSON.parse(readFileSync(new URL('../../public/data/manifest.json', import.meta.url), 'utf8')));
const base: QueryPlan = {
  kind: 'query', datasetId: 'test-requests', select: ['bucket'], filters: [], groupBy: [], metrics: [],
  sort: [], limit: 20, visualization: 'table',
};
// These records represent pre-aggregated buckets. Each can cover more than one request.
const fixture = manifestSchema.parse({
  ...real, id: base.datasetId, recordLabel: 'bucket records',
  primaryKey: 'bucket', defaultColumns: ['bucket'],
  columns: [
    { name: 'bucket', label: 'Bucket', type: 'string', description: 'Fixture key' },
    { name: 'category', label: 'Category', type: 'string', nullable: true, groupable: true, description: 'Fixture group' },
    { name: 'day', label: 'Day', type: 'date', description: 'Fixture date' },
    { name: 'requests', label: 'Request count', type: 'integer', nullable: true, description: 'Requests in each bucket' },
    { name: 'score', label: 'Score', type: 'number', nullable: true, units: 'points', description: 'Fixture score' },
    { name: 'active', label: 'Active', type: 'boolean', description: 'Fixture flag' },
    { name: 'detail', label: 'Detail', type: 'string', description: 'Fixture text' },
  ],
  measures: [
    { id: 'bucket_count', label: 'Bucket records', description: 'Count buckets', operation: 'count' },
    { id: 'request_count', label: 'Requests', description: 'Sum over buckets', operation: 'sum', field: 'requests' },
    { id: 'mean_score', label: 'Mean score', description: 'Mean of scores', operation: 'avg', field: 'score' },
    { id: 'min_score', label: 'Minimum score', description: 'Minimum of scores', operation: 'min', field: 'score' },
    { id: 'max_score', label: 'Maximum score', description: 'Maximum of scores', operation: 'max', field: 'score' },
  ],
  geo: undefined,
  examples: [{ id: 'fixtures', question: 'List fixture buckets', plan: base }],
});

let connection: duckdb.DuckDBConnection;
let toronto: duckdb.DuckDBConnection;
const csv = readFileSync(new URL('../../public' + real.snapshot.assetPath, import.meta.url));
beforeAll(async () => {
  const resolve = createRequire(import.meta.url).resolve;
  const eh = {
    mainModule: resolve('@duckdb/duckdb-wasm/dist/duckdb-eh.wasm'),
    mainWorker: resolve('@duckdb/duckdb-wasm/dist/duckdb-node-eh.worker.cjs'),
  };
  const db = await duckdb.createDuckDB({ mvp: eh, eh }, new duckdb.VoidLogger(), duckdb.NODE_RUNTIME);
  await db.instantiate();
  db.open({ maximumThreads: 1, query: { castBigIntToDouble: false } });
  connection = db.connect();
  db.registerFileBuffer('toronto.csv', csv);
  toronto = db.connect();
  toronto.query(`CREATE TEMP TABLE ${tableName} AS SELECT * FROM read_csv('toronto.csv', header = true, all_varchar = true)`);
  connection.query(`
    CREATE TABLE ${tableName} (bucket VARCHAR, category VARCHAR, day DATE, requests BIGINT, score DOUBLE, active BOOLEAN, detail VARCHAR);
    INSERT INTO ${tableName} VALUES
      ('a', 'Waste', '2025-01-01', 25, 2.5, true,  'A 100% label (it''s literal)'),
      ('b', 'Roads', '2025-01-02',  8, NULL, false, 'A different label'),
      ('c', 'Roads', '2025-01-10', NULL, 7.5, true, 'No request count'),
      ('d', NULL,    '2025-02-01',  3, -3.5, true,  'No category'),
      ('e', 'Precision', '2025-02-02', 9007199254740993, 0, false, 'An exact integer');
  `);
});
afterAll(() => { connection?.close(); toronto?.close(); });

function run(override: Partial<QueryPlan>) {
  const compiled = compileQuery(fixture, { ...base, ...override });
  const statement = connection.prepare(compiled.sql);
  try {
    return statement.query(...compiled.values).toArray().map((row) => row.toJSON());
  } finally {
    statement.close();
  }
}

describe('bounded local plans', () => {
  it.each([
    ['a different dataset', { datasetId: 'other-city' }],
    ['an unknown field', { select: ['unpublished_field'] }],
    ['an internal field', { select: ['__latitude'] }],
    ['an unsupported operator', { filters: [{ field: 'bucket', op: 'pattern', value: 'a' }] }],
    ['a filter with extra fields', { filters: [{ field: 'bucket', op: 'eq', value: 'a', extra: true }] }],
    ['a null filter with a value', { filters: [{ field: 'category', op: 'is_null', value: 'a' }] }],
    ['a list beyond the supported limit', { filters: [{ field: 'bucket', op: 'in', value: Array(21).fill('a') }] }],
    ['a mismatched type', { filters: [{ field: 'requests', op: 'eq', value: '25' }] }],
    ['an invalid date', { filters: [{ field: 'day', op: 'gte', value: '2025-02-30' }] }],
    ['list membership on a scalar', { filters: [{ field: 'category', op: 'has_any', value: ['Roads'] }] }],
    ['an unknown measure', { select: [], metrics: [{ alias: 'result', measureId: 'median' }] }],
    ['a measure alias that shadows a column', { select: [], metrics: [{ alias: 'bucket', measureId: 'bucket_count' }] }],
    ['grouping in a record list', { groupBy: ['category'] }],
    ['a sort field absent from the result', { sort: [{ field: 'category', direction: 'asc' }] }],
    ['a map for a non-geographic dataset', { visualization: 'map' }],
    ['an excessive limit', { limit: 201 }],
    ['raw SQL as an extra field', { sql: 'SELECT 1' }],
  ])('rejects %s', (_, override) => {
    expect(() => validatePlan(fixture, { ...base, ...override })).toThrow();
  });

  it('validates the curated plans and handles non-query responses without SQL', () => {
    for (const { plan } of real.examples) expect(validatePlan(real, plan)).toEqual(plan);
    expect(queryResponseSchema.parse({ kind: 'clarification', message: 'Which facility type?' }).kind).toBe('clarification');
    expect(queryResponseSchema.parse({ kind: 'unsupported', reason: 'The snapshot has no operational hours.' }).kind).toBe('unsupported');
    expect(() => compileQuery(real, { kind: 'unsupported', reason: 'Unknown fields' })).toThrow();
  });
});

it('requires a bounded list of text values for an inclusive amenity filter', () => {
  const plan = real.examples.find(({ id }) => id === 'either-court')!.plan;
  for (const value of [[], [false], 'Tennis Court', Array(21).fill('Washroom')]) {
    expect(() => validatePlan(real, { ...plan, filters: [{ field: 'amenities', op: 'has_any', value }] })).toThrow();
  }
  const query = compileQuery(real, plan);
  expect(query.values).toEqual(['Park', 'Tennis Court', 'Pickleball Court', plan.limit]);
  expect(query.sql).not.toContain('Tennis Court');
});

it('matches every saved question family across Toronto and its former municipalities to the CSV', () => {
  type Facility = { facility_type: string; former_municipality: string; amenities: string; asset_name: string; address: string; asset_id: string };
  const facilities: Facility[] = parse(csv, { columns: true });
  const places = real.columns.find(({ name }) => name === 'former_municipality')!.values!;
  const amenities = real.columns.find(({ name }) => name === 'amenities')!.values!;
  const byId = new Map(real.examples.map((example) => [example.id, example]));
  const verified = new Set<string>();
  const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const compareText = (a: string, b: string) => Buffer.from(a).compare(Buffer.from(b));
  const legacyIds: Record<string, string> = {
    'count-parks-toronto': 'park-count',
    'count-parks-scarborough': 'scarborough-parks',
    'count-parks-north-york-playground': 'north-york-playgrounds',
    'count-parks-east-york-washroom': 'east-york-washrooms',
    'count-parks-york-basketball-court': 'york-basketball',
    'list-parks-toronto-dog-off-leash-area': 'off-leash-parks',
    'count-parks-toronto-either-court': 'either-court',
    'count-parks-scarborough-either-court': 'scarborough-courts',
    'count-parks-toronto-both-courts': 'both-courts',
    'count-parks-toronto-playground-and-washroom': 'playgrounds-washrooms',
    'count-community-centres-toronto-washroom': 'centre-washrooms',
    'compare-parks-north-york-scarborough-playgrounds': 'compare-playgrounds',
  };

  function check(id: string, fields: string[], expectedRows: (string | bigint | null)[][], total: number, matched = total) {
    const actualId = legacyIds[id] ?? id;
    const example = byId.get(actualId);
    if (!example) throw new Error(`Missing saved question ${actualId}`);
    const { sql, values, columns } = compileQuery(real, example.plan);
    expect(columns.map(({ name }) => name), example.question).toEqual(fields);
    const statement = toronto.prepare(sql);
    try {
      const rows = statement.query(...values).toArray().map((row) => row.toJSON());
      expect(rows.map((row) => fields.map((field) => row[field])), example.question).toEqual(expectedRows);
      expect(rows[0]?.[resultFields.total] ?? 0n, example.question).toBe(BigInt(total));
      expect(rows[0]?.[resultFields.matched] ?? rows[0]?.[resultFields.total] ?? 0n, example.question).toBe(BigInt(matched));
    } finally {
      statement.close();
    }
    verified.add(actualId);
  }

  const has = (record: Facility, amenity: string) => record.amenities.split(', ').includes(amenity);
  const parkRecords = facilities.filter(({ facility_type }) => facility_type === 'Park');
  const centreRecords = facilities.filter(({ facility_type }) => facility_type === 'Community Centre');
  function countAndList(id: string, matches: Facility[]) {
    check(`count-${id}`, ['total'], [[BigInt(matches.length)]], 1, matches.length);
    const limit = legacyIds[`list-${id}`] === 'off-leash-parks' ? 20 : maxRows;
    const sorted = [...matches].sort((a, b) => compareText(a.asset_name, b.asset_name) || compareText(a.asset_id, b.asset_id));
    check(`list-${id}`, ['asset_name', 'address'], sorted.slice(0, limit).map(({ asset_name, address }) => [asset_name, address || null]), matches.length);
  }

  for (const place of ['Toronto', ...places]) {
    const scope = slug(place);
    const scoped = (records: Facility[]) => records.filter((row) => place === 'Toronto' || row.former_municipality === place);
    const parks = scoped(parkRecords);
    const centres = scoped(centreRecords);
    countAndList(`parks-${scope}`, parks);
    countAndList(`facilities-${scope}`, scoped(facilities));
    countAndList(`community-centres-${scope}`, centres);
    countAndList(`civic-centres-${scope}`, scoped(facilities.filter(({ facility_type }) => facility_type === 'Civic Centre')));
    for (const amenity of amenities) {
      countAndList(`parks-${scope}-${slug(amenity)}`, parks.filter((row) => has(row, amenity)));
    }
    const tennis = (row: Facility) => has(row, 'Tennis Court');
    const pickleball = (row: Facility) => has(row, 'Pickleball Court');
    countAndList(`parks-${scope}-either-court`, parks.filter((row) => tennis(row) || pickleball(row)));
    countAndList(`parks-${scope}-both-courts`, parks.filter((row) => tennis(row) && pickleball(row)));
    countAndList(`parks-${scope}-playground-and-washroom`, parks.filter((row) => has(row, 'Playground') && has(row, 'Washroom')));
    countAndList(`community-centres-${scope}-washroom`, centres.filter((row) => has(row, 'Washroom')));
  }

  for (const [index, first] of places.entries()) {
    for (const second of places.slice(index + 1)) {
      const id = `compare-parks-${slug(first)}-${slug(second)}`;
      for (const playground of [false, true]) {
        const totals = [first, second].map((place) => ({
          place,
          count: parkRecords.filter((row) => row.former_municipality === place && (!playground || has(row, 'Playground'))).length,
        }));
        totals.sort((a, b) => b.count - a.count || compareText(a.place, b.place));
        check(playground ? `${id}-playgrounds` : id, ['former_municipality', 'total'],
          totals.map(({ place, count }) => [place, BigInt(count)]), 2, totals[0].count + totals[1].count);
      }
    }
  }

  const otherCuratedQuestions = [
    'by-type', 'etobicoke-dogs', 'old-toronto-ping-pong', 'parks-by-area',
    'blank-amenities', 'compare-courts', 'compare-beaches',
  ];
  expect([...byId.keys()].sort()).toEqual([...verified, ...otherCuratedQuestions].sort());
  expect(new Set(real.examples.map(({ question }) => question.toLowerCase())).size).toBe(byId.size);
}, 30_000);

it('compares every area pair for every published amenity against the real CSV, including zeros and ties', () => {
  const places = real.columns.find(({ name }) => name === 'former_municipality')!.values!;
  const amenities = real.columns.find(({ name }) => name === 'amenities')!.values!;
  const records: { former_municipality: string; amenities: string; facility_type: string }[] = parse(csv, { columns: true });
  for (const amenity of amenities) {
    const matches = records.filter((r) => r.facility_type === 'Park' && r.amenities.split(', ').includes(amenity));
    for (const [index, first] of places.entries()) {
      for (const second of places.slice(index + 1)) {
        const question = `Compare parks with ${amenity} in ${first} and ${second}.`;
        const plan = areaComparison(real, question);
        const query = compileQuery(real, plan);
        const statement = toronto.prepare(query.sql);
        try {
          const rows = statement.query(...query.values).toArray().map((row) => row.toJSON());
          const counts = [first, second].map((area) => ({ area, n: matches.filter((r) => r.former_municipality === area).length }));
          counts.sort((a, b) => b.n - a.n || a.area.localeCompare(b.area, 'en'));
          expect(rows, question).toEqual(counts.map(({ area, n }) => ({
            former_municipality: area, total: BigInt(n), [resultFields.total]: 2n,
            [resultFields.matched]: BigInt(counts[0].n + counts[1].n),
          })));
        } finally {
          statement.close();
        }
      }
    }
  }
}, 30_000);

it('limits comparisons to two distinct published values and one grouped count', () => {
  const plan = real.examples.find(({ plan }) => plan.compareValues)!.plan;
  for (const change of [
    { compareValues: ['York', 'York'] }, { compareValues: ['York', 'Ottawa'] }, { compareValues: ['York'] },
    { groupBy: [] }, { metrics: [] }, { limit: 1 }, { filters: [{ field: 'former_municipality', op: 'eq', value: 'York' }] },
  ]) expect(() => validatePlan(real, { ...plan, ...change })).toThrow();
});

it('verifies supported record counts for every municipality, citywide, every amenity and every facility type against the Toronto CSV', () => {
  const records: { facility_type: string; former_municipality: string; amenities: string }[] = parse(csv, { columns: true });
  const options = (field: string) => real.columns.find(({ name }) => name === field)!.values!;
  for (const place of ['Toronto', ...options('former_municipality')]) {
    for (const amenity of options('amenities')) {
      for (const type of ['facilities', ...options('facility_type')]) {
        const subject = type === 'facilities' ? type : type + 's';
        const question = `How many ${subject} in ${place} list ${amenity}?`;
        const plan = recordCountQuestion(real, question);
        expect(plan, question).toBeDefined();
        const query = compileQuery(real, plan);
        const statement = toronto.prepare(query.sql);
        try {
          const expected = records.filter((r) => (type === 'facilities' || r.facility_type === type) &&
            (place === 'Toronto' || r.former_municipality === place) && r.amenities.split(', ').includes(amenity)).length;
          expect(statement.query(...query.values).toArray()[0].toJSON().total, question).toBe(BigInt(expected));
        } finally {
          statement.close();
        }
      }
    }
  }
}, 30_000);

it('counts every pair of published amenities in Toronto parks using both inclusive OR and AND', () => {
  const amenities = real.columns.find(({ name }) => name === 'amenities')!.values!;
  const records: { facility_type: string; amenities: string }[] = parse(csv, { columns: true });
  const parkLists = records.filter((record) => record.facility_type === 'Park')
    .map((record) => new Set(record.amenities.split(', ')));
  for (const [index, first] of amenities.entries()) {
    for (const second of amenities.slice(index + 1)) {
      for (const either of [true, false]) {
        const condition = either ? `either ${first} or ${second}` : `both ${first} and ${second}`;
        const question = `How many parks list ${condition}?`;
        const query = compileQuery(real, recordCountQuestion(real, question));
        const expected = parkLists.filter((list) => either ? list.has(first) || list.has(second) : list.has(first) && list.has(second)).length;
        const statement = toronto.prepare(query.sql);
        try {
          expect(statement.query(...query.values).toArray()[0].toJSON().total, question).toBe(BigInt(expected));
        } finally {
          statement.close();
        }
      }
    }
  }
}, 30_000);

it.each([
  ['Count parks with either tennis or pickleball courts in Scarborough.', 'has_any', ['Tennis Court', 'Pickleball Court']],
  ['How many parks in Scarborough list both a playground and a washroom?', 'has_item', 'Washroom'],
])('keeps both requested amenity conditions for %s', (question, op, value) => {
  const plan = recordCountQuestion(real, question);
  expect(plan?.kind === 'query' && plan.filters.at(-1)).toMatchObject({ op, value });
});

it.each([
  'Count parks near North York with playgrounds.', 'Count parks in York with playgrounds open tonight.',
  'How many North York parks have no washrooms?',
  'How many beach parks in Old Toronto are accessible?', 'Count parks per capita in Scarborough.',
])('does not translate a partial count question for %s', (question) => {
  expect(recordCountQuestion(real, question)).toBeUndefined();
});

it.each(['Count parks with a tennis court or a zipline.', 'Count parks with both tennis or pickleball courts.'])(
  'clarifies an incomplete or contradictory amenity count for %s', (question) => {
    expect(recordCountQuestion(real, question)?.kind).toBe('clarification');
  });

describe('record follow-ups', () => {
  const count = real.examples.find(({ id }) => id === 'scarborough-courts')!.plan;

  it.each(['Which ones?', 'Could you show me which ones?', 'List them with their addresses.', 'What are their addresses?'])(
    'keeps the count filters and lists names and addresses for %s', (question) => {
      expect(recordFollowUp(real, question, count)).toMatchObject({
        kind: 'query', filters: count.filters, select: ['asset_name', 'address'],
        metrics: [], groupBy: [], sort: [{ field: 'asset_name', direction: 'asc' }], limit: maxRows,
      });
    },
  );

  it('preserves the original row order and limit when adding names and addresses to a list', () => {
    const sort = [{ field: 'asset_id', direction: 'desc' }] as const;
    const previous = validatePlan(real, { ...count, select: ['asset_id'], metrics: [], sort, limit: 5 });
    expect(recordFollowUp(real, 'What are their names and addresses?', previous)).toMatchObject({
      kind: 'query', select: ['asset_name', 'address', 'asset_id'], filters: previous.filters, sort, limit: 5,
    });
  });

  it('asks for clarification for missing context, multiple groups, or an added qualifier', () => {
    const grouped = real.examples.find(({ id }) => id === 'compare-courts')!.plan;
    expect(recordFollowUp(real, 'Which ones?')?.kind).toBe('clarification');
    expect(recordFollowUp(real, 'Which ones?', grouped)?.kind).toBe('clarification');
    expect(recordFollowUp(real, 'Which ones in North York?', count)?.kind).toBe('clarification');
    expect(recordFollowUp(real, 'How many North York parks have washrooms?', count)).toBeUndefined();
  });
});

describe('compiled SQL on DuckDB-Wasm', () => {
  it('treats punctuation and apostrophes as literal text and never embeds it into the SQL', () => {
    const text = "100% label (it's literal)";
    const filters: QueryPlan['filters'] = [{ field: 'detail', op: 'contains', value: text }];
    const compiled = compileQuery(fixture, { ...base, filters });
    expect(compiled.values).toEqual([text, 20]);
    expect(compiled.sql).not.toContain(text);
    expect(run({ filters })).toMatchObject([{ bucket: 'a' }]);
  });

  it('applies AND, list, range, dates, booleans and a stable preview limit', () => {
    const rows = run({
      select: ['bucket', 'day', 'active'],
      filters: [
        { field: 'day', op: 'gte', value: '2025-01-02' },
        { field: 'day', op: 'lte', value: '2025-02-01' },
        { field: 'bucket', op: 'in', value: ['b', 'c', 'd'] },
        { field: 'active', op: 'eq', value: true },
      ],
      sort: [{ field: 'day', direction: 'desc' }], limit: 1,
    });
    expect(rows).toEqual([{ bucket: 'd', day: '2025-02-01', active: true, [resultFields.total]: 2n }]);
  });

  it('keeps null out of comparisons and supports explicit null filters', () => {
    expect(run({ filters: [{ field: 'category', op: 'neq', value: 'Roads' }] }).map(({ bucket }) => bucket)).toEqual(['a', 'e']);
    expect(run({ filters: [{ field: 'category', op: 'is_null' }] }).map(({ bucket }) => bucket)).toEqual(['d']);
    expect(run({ filters: [{ field: 'requests', op: 'is_not_null' }, { field: 'requests', op: 'gte', value: 20 }] })
      .map(({ bucket }) => bucket)).toEqual(['a', 'e']);
  });

  it('separates counts of aggregate rows from totals, including groups omitted by the limit', () => {
    const rows = run({
      select: [], groupBy: ['category'],
      metrics: [{ alias: 'buckets', measureId: 'bucket_count' }, { alias: 'total', measureId: 'request_count' }],
      filters: [{ field: 'day', op: 'lte', value: '2025-02-01' }],
      sort: [{ field: 'total', direction: 'desc' }], limit: 2,
    });
    expect(rows).toEqual([
      { category: 'Waste', buckets: 1n, total: 25n, [resultFields.total]: 3n, [resultFields.matched]: 4n },
      { category: 'Roads', buckets: 2n, total: 8n, [resultFields.total]: 3n, [resultFields.matched]: 4n },
    ]);
  });

  it('keeps integers exact beyond safe JavaScript numbers and returns null for empty numeric measures', () => {
    const metrics = [{ alias: 'total', measureId: 'request_count' }, { alias: 'buckets', measureId: 'bucket_count' }];
    expect(run({ select: [], metrics, filters: [{ field: 'bucket', op: 'eq', value: 'e' }] }))
      .toMatchObject([{ total: 9007199254740993n, buckets: 1n }]);
    expect(run({ select: [], metrics, filters: [{ field: 'bucket', op: 'eq', value: 'absent' }] }))
      .toMatchObject([{ total: null, buckets: 0n, [resultFields.matched]: 0n }]);
  });

  it('skips null scores for mean, minimum and maximum', () => {
    const metrics = [
      { alias: 'mean', measureId: 'mean_score' }, { alias: 'minimum', measureId: 'min_score' },
      { alias: 'maximum', measureId: 'max_score' },
    ];
    expect(run({ select: [], metrics, filters: [{ field: 'day', op: 'lte', value: '2025-02-01' }] }))
      .toMatchObject([{ mean: (2.5 + 7.5 - 3.5) / 3, minimum: -3.5, maximum: 7.5 }]);
  });
});

it('quotes exported text and neutralizes spreadsheet formula prefixes while preserving true numbers', () => {
  const csv = resultCsv({
    columns: [{ name: 'label', label: 'Name', type: 'string' }, { name: 'amount', label: 'Amount', type: 'integer' }],
    rows: [['A "quote", and a comma', -3], ['  =A1', 9007199254740993n], ['\tText', null], ['-10', -10]],
  });
  expect(csv).toBe(`"Name","Amount"\r\n"A ""quote"", and a comma",-3\r\n"'  =A1",9007199254740993\r\n"'\tText",\r\n"'-10",-10\r\n`);
});
