import * as duckdb from '@duckdb/duckdb-wasm';
import wasmUrl from '@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url';
import workerUrl from '@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url';
import { compileQuery, quoteIdentifier, resultFields, sqlType, tableName } from './compile-query';
import { fetchAsset } from './fetch-asset';
import type { DatasetManifest } from './manifest';
import type { Cell, MapPoint, QueryResult } from './query-result';

type Session = {
  manifest: DatasetManifest;
  database?: duckdb.AsyncDuckDB;
  connection?: duckdb.AsyncDuckDBConnection;
  busy: boolean;
};

let session: Session | undefined;

function dispose(active: Session) {
  if (session === active) session = undefined;
  if (active.database) void active.database.terminate().catch(() => {});
}

async function loadSnapshot(active: Session, signal: AbortSignal) {
  const bytes = await fetchAsset(active.manifest.snapshot, signal);
  signal.throwIfAborted();
  const db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), new Worker(workerUrl));
  active.database = db;
  await db.instantiate(wasmUrl);
  signal.throwIfAborted();
  await db.open({ maximumThreads: 1, query: { castBigIntToDouble: false } });
  await db.registerFileBuffer('snapshot.csv', new Uint8Array(bytes));

  const connection = await db.connect();
  const columns = active.manifest.columns.map(({ name, type }) => `'${name.replaceAll("'", "''")}': '${sqlType[type]}'`);
  await connection.query(`
    CREATE TABLE ${quoteIdentifier(tableName)} AS
    SELECT * FROM read_csv(
      'snapshot.csv', header = true, auto_detect = false,
      delim = ',', quote = '"', escape = '"', columns = {${columns.join(', ')}}
    )
  `);
  await db.dropFile('snapshot.csv');
  await connection.query('SET enable_external_access = false');
  signal.throwIfAborted();
  active.connection = connection;
  return connection;
}

function cellValue(value: unknown): Cell {
  if (value == null) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' || typeof value === 'bigint' || typeof value === 'boolean') return value;
  throw new Error('The query returned an unsupported cell type.');
}

export async function executeQuery(manifest: DatasetManifest, input: unknown, cancellation?: AbortSignal): Promise<QueryResult> {
  const { plan, sql, values, columns, hasMap } = compileQuery(manifest, input);
  cancellation?.throwIfAborted();
  if (session?.busy) throw new Error('A local query is already running.');
  if (session && session.manifest !== manifest) dispose(session);
  const active = session ??= { manifest, busy: false };
  active.busy = true;

  const timeout = AbortSignal.timeout(active.connection ? 8_000 : 60_000);
  const signal = cancellation ? AbortSignal.any([timeout, cancellation]) : timeout;
  const startedAt = performance.now();
  let onAbort: (() => void) | undefined;
  const interrupted = new Promise<never>((_, reject) => {
    onAbort = () => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
  });

  async function run(): Promise<QueryResult> {
    const connection = active.connection ?? await loadSnapshot(active, signal);
    const statement = await connection.prepare(sql);
    try {
      const raw = (await statement.query(...values)).toArray();
      const rows = raw.map((row) => columns.map(({ name }) => cellValue(row[name])));
      const points: MapPoint[] = [];
      if (hasMap) {
        for (const row of raw) {
          const latitude = row[resultFields.latitude];
          const longitude = row[resultFields.longitude];
          if (typeof latitude === 'number' && latitude >= -90 && latitude <= 90 &&
              typeof longitude === 'number' && longitude >= -180 && longitude <= 180) {
            points.push({ latitude, longitude, label: String(row[resultFields.location] ?? 'Unnamed record') });
          }
        }
      }
      const totalRows: bigint = raw[0]?.[resultFields.total] ?? 0n;
      const matchedRecords: bigint = raw[0]?.[resultFields.matched] ?? totalRows;
      return {
        columns, rows, totalRows, matchedRecords, points, plan, sql, values,
        elapsedMs: performance.now() - startedAt,
        snapshot: manifest.snapshot, source: manifest.source,
      };
    } finally {
      await statement.close();
    }
  }

  try {
    return await Promise.race([interrupted, run()]);
  } catch (error) {
    dispose(active);
    throw error;
  } finally {
    active.busy = false;
    if (onAbort) signal.removeEventListener('abort', onAbort);
  }
}
