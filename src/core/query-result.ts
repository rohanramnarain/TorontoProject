import type { ResultColumn } from './compile-query';
import type { DatasetManifest } from './manifest';
import type { QueryLiteral, QueryPlan } from './query-schema';

export type Cell = string | number | bigint | boolean | null;
export type MapPoint = { latitude: number; longitude: number; label: string };

export type QueryResult = {
  columns: ResultColumn[];
  rows: Cell[][];
  totalRows: bigint;
  matchedRecords: bigint;
  elapsedMs: number;
  points: MapPoint[];
  plan: QueryPlan;
  sql: string;
  values: QueryLiteral[];
  snapshot: DatasetManifest['snapshot'];
  source: DatasetManifest['source'];
};
