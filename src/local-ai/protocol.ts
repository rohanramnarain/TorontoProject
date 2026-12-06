import type { DatasetManifest } from '../core/manifest';

export type WorkerRequest =
  | { type: 'load' }
  | { type: 'classify'; question: string; manifest: DatasetManifest }
  | { type: 'clear-cache' };

export type ErrorCode = 'no-adapter' | 'features' | 'load' | 'inference' | 'cache';

export type WorkerReply =
  | { type: 'ready' }
  | { type: 'classification'; exampleId: string | null }
  | { type: 'cleared' }
  | { type: 'progress'; fraction: number; stage: 'download' | 'prepare' }
  | { type: 'error'; code: ErrorCode };
