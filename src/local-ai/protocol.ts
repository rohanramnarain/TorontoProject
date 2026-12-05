import type { DatasetManifest } from '../core/manifest';
import type { QueryResponse } from '../core/query-schema';

export type WorkerRequest =
  | { type: 'load' }
  | { type: 'ask'; question: string; manifest: DatasetManifest }
  | { type: 'clear-cache' };

export type ErrorCode = 'no-adapter' | 'features' | 'load' | 'inference' | 'invalid-plan' | 'cache';

export type WorkerReply =
  | { type: 'ready' }
  | { type: 'answer'; response: QueryResponse }
  | { type: 'cleared' }
  | { type: 'progress'; fraction: number; stage: 'download' | 'prepare' }
  | { type: 'error'; code: ErrorCode };
