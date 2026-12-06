import type { ErrorCode, WorkerReply, WorkerRequest } from './protocol';

type Progress = Extract<WorkerReply, { type: 'progress' }>;
type Result = Exclude<WorkerReply, { type: 'progress' | 'error' }>;

export class LocalAiError extends Error {
  constructor(readonly code: ErrorCode | 'timeout') {
    super(code);
  }
}

export function callWorker(
  worker: Worker, request: WorkerRequest, signal: AbortSignal, onProgress?: (progress: Progress) => void,
): Promise<Result> {
  const stage = request.type === 'load' ? 'load' : request.type === 'classify' ? 'inference' : 'cache';
  // A download can take several minutes. Time out an idle operation and let the user retry.
  const idleMs = request.type === 'load' ? 150_000 : 60_000;
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const { port1, port2 } = new MessageChannel();
    let timer: ReturnType<typeof setTimeout>;
    function close() {
      clearTimeout(timer);
      port1.close();
      signal.removeEventListener('abort', abort);
      worker.removeEventListener('error', failed);
    }
    function abort() { close(); reject(signal.reason); }
    function failed() { close(); reject(new LocalAiError(stage)); }
    function timeout() { close(); reject(new LocalAiError('timeout')); }
    timer = setTimeout(timeout, idleMs);
    signal.addEventListener('abort', abort, { once: true });
    worker.addEventListener('error', failed, { once: true });
    port1.onmessageerror = failed;
    port1.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if (data.type === 'progress') {
        clearTimeout(timer);
        timer = setTimeout(timeout, idleMs);
        onProgress?.(data);
        return;
      }
      close();
      if (data.type === 'error') reject(new LocalAiError(data.code));
      else resolve(data);
    };
    try {
      worker.postMessage(request, [port2]);
    } catch {
      port2.close();
      failed();
    }
  });
}
