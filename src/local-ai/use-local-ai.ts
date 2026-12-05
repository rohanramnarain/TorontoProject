/// <reference types="@webgpu/types" />

import { useEffect, useRef, useState } from 'react';
import type { DatasetManifest } from '../core/manifest';
import type { QueryResponse } from '../core/query-schema';
import { callWorker, LocalAiError } from './worker-client';

type Session = { worker: Worker; controller: AbortController; busy: boolean; requests: number };
// A fresh worker releases accumulated WebLLM runtime state while keeping the downloaded model in Cache Storage.
const requestsPerWorker = 6;
type ModelState =
  | { phase: 'off'; notice?: string }
  | { phase: 'unavailable' | 'error'; message: string }
  | { phase: 'loading'; progress: number; stage: 'download' | 'prepare' }
  | { phase: 'ready'; asking: boolean }
  | { phase: 'clearing' };

function initialState(): ModelState {
  if (!window.isSecureContext) return { phase: 'unavailable', message: 'Local AI needs an HTTPS or localhost connection.' };
  if (!navigator.gpu) return { phase: 'unavailable', message: 'This browser does not offer WebGPU for local AI.' };
  return { phase: 'off' };
}

function release(session: Session) {
  session.controller.abort();
  session.worker.terminate();
}

export function useLocalAi() {
  const [state, setState] = useState<ModelState>(initialState);
  const session = useRef<Session | null>(null);

  useEffect(() => () => {
    if (session.current) release(session.current);
    session.current = null;
  }, []);

  function createSession() {
    const active = {
      worker: new Worker(new URL('./llm.worker.ts', import.meta.url), { type: 'module', name: 'opendata-local-ai' }),
      controller: new AbortController(),
      busy: false,
      requests: 0,
    };
    session.current = active;
    return active;
  }

  function stop(notice?: string) {
    if (session.current) release(session.current);
    session.current = null;
    setState({ phase: 'off', notice });
  }

  async function enable() {
    if (session.current || state.phase === 'unavailable') return;
    setState({ phase: 'loading', progress: 0, stage: 'download' });
    let active: Session | undefined;
    try {
      active = createSession();
      const result = await callWorker(active.worker, { type: 'load' }, active.controller.signal, ({ fraction, stage }) => {
        if (session.current === active) setState({ phase: 'loading', progress: fraction, stage });
      });
      if (session.current !== active) return;
      if (result.type !== 'ready') throw new LocalAiError('load');
      setState({ phase: 'ready', asking: false });
    } catch (error) {
      if (active && session.current !== active) return;
      stop();
      const code = error instanceof LocalAiError ? error.code : 'load';
      if (code === 'no-adapter' || code === 'features') {
        setState({ phase: 'unavailable', message: code === 'features'
          ? 'The available GPU does not support the features this model needs.'
          : 'This browser could not get a WebGPU adapter.' });
      } else {
        setState({ phase: 'error', message: code === 'timeout'
          ? 'The model download or setup stalled. Try again to reuse any cached files.'
          : 'The local model could not load. Check your connection or try a WebGPU-capable browser.' });
      }
    }
  }

  async function ask(manifest: DatasetManifest, question: string): Promise<QueryResponse> {
    let active = session.current;
    if (!active || active.busy || state.phase !== 'ready') throw new LocalAiError('inference');
    active.busy = true;
    setState({ phase: 'ready', asking: true });
    try {
      if (active.requests >= requestsPerWorker) {
        const previous = active;
        active = createSession();
        active.busy = true;
        release(previous);
        const loaded = await callWorker(active.worker, { type: 'load' }, active.controller.signal);
        if (loaded.type !== 'ready') throw new LocalAiError('load');
      }
      active.requests += 1;
      const result = await callWorker(active.worker, { type: 'ask', manifest, question }, active.controller.signal);
      active.controller.signal.throwIfAborted();
      if (result.type !== 'answer') throw new LocalAiError('inference');
      return result.response;
    } catch (error) {
      if (session.current === active && !(error instanceof LocalAiError && error.code === 'invalid-plan')) {
        stop();
        setState({ phase: 'error', message: 'Local AI stopped while preparing the query. Enable it again to retry.' });
      }
      throw error;
    } finally {
      active.busy = false;
      if (session.current === active) setState({ phase: 'ready', asking: false });
    }
  }

  async function clearCache() {
    if (state.phase !== 'off' && state.phase !== 'ready' && state.phase !== 'error') return;
    if (session.current?.busy) return;
    stop();
    setState({ phase: 'clearing' });
    let active: Session | undefined;
    try {
      active = createSession();
      const result = await callWorker(active.worker, { type: 'clear-cache' }, active.controller.signal);
      if (session.current !== active) return;
      if (result.type !== 'cleared') throw new LocalAiError('cache');
      stop('The cached model files were removed.');
    } catch {
      if (active && session.current !== active) return;
      stop();
      setState({ phase: 'error', message: 'The cached files could not be cleared. You can clear this site’s data in your browser settings.' });
    }
  }

  return { state, enable, ask, stop, clearCache };
}

export type LocalAi = ReturnType<typeof useLocalAi>;
