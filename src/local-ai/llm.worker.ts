/// <reference lib="webworker" />
/// <reference types="@webgpu/types" />

import { CreateMLCEngine, type MLCEngine } from '@mlc-ai/web-llm';
import { localModel } from './model';
import { appConfig } from './model-config';
import { classifyQuestion } from './classify-question';
import type { ErrorCode, WorkerReply, WorkerRequest } from './protocol';

let engine: MLCEngine | undefined;

async function clearModelCache() {
  const { model, model_lib } = appConfig.model_list[0];
  const names = (await caches.keys()).filter((name) => name.startsWith('webllm/'));
  for (const name of names) {
    const cache = await caches.open(name);
    const requests = (await cache.keys()).filter(({ url }) => url.startsWith(model) || url === model_lib);
    await Promise.all(requests.map((request) => cache.delete(request)));
  }
}

async function handle(request: WorkerRequest, port: MessagePort) {
  const reply = (message: WorkerReply) => port.postMessage(message);
  let failure: ErrorCode = 'load';
  try {
    if (request.type === 'clear-cache') {
      failure = 'cache';
      await clearModelCache();
      reply({ type: 'cleared' });
      return;
    }
    if (request.type === 'load') {
      const adapter = self.isSecureContext ? await navigator.gpu?.requestAdapter() : undefined;
      if (!adapter) return reply({ type: 'error', code: 'no-adapter' });
      if (!adapter.features.has('shader-f16') || (appConfig.model_list[0].buffer_size_required_bytes ?? 0) >
          adapter.limits.maxStorageBufferBindingSize) {
        return reply({ type: 'error', code: 'features' });
      }
      engine = await CreateMLCEngine(localModel.id, {
        appConfig,
        logLevel: 'SILENT',
        initProgressCallback: ({ progress, text }) => reply({
          type: 'progress',
          fraction: Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0,
          stage: /GPU|shader|compil|initializ/i.test(text) && !/fetch/i.test(text) ? 'prepare' : 'download',
        }),
      });
      reply({ type: 'ready' });
      return;
    }

    failure = 'inference';
    if (!engine) throw new Error('The local model is not loaded.');
    const loaded = engine;
    const exampleId = await classifyQuestion(request.manifest, request.question, async ({ system, question, schema }) => {
      await loaded.resetChat();
      const completion = await loaded.chat.completions.create({
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: JSON.stringify(question) },
        ],
        temperature: 0, seed: 42, max_tokens: 48,
        extra_body: { enable_thinking: false },
        response_format: { type: 'json_object', schema },
      });
      return (completion.choices[0]?.message.content ?? '').replace(/^\s*<think>\s*<\/think>\s*/, '');
    });
    reply({ type: 'classification', exampleId });
  } catch (error) {
    if (import.meta.env.DEV && request.type === 'load') console.error('Local AI initialization failed.', error);
    reply({ type: 'error', code: failure });
  } finally {
    port.close();
  }
}

self.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  const port = event.ports[0];
  if (port) void handle(event.data, port);
});
