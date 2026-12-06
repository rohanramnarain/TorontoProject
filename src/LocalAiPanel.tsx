import { useLayoutEffect, useRef, type FormEvent, type ReactNode } from 'react';
import { ArrowUp, ChevronDown, Cpu, Plus, Sparkles } from 'lucide-react';
import type { QueryPlan, QueryResponse } from './core/query-schema';
import type { DatasetManifest } from './core/manifest';
import { areaComparison } from './core/area-comparison';
import { localModel, maxQuestionLength } from './local-ai/model';
import type { LocalAi } from './local-ai/use-local-ai';
import { recordCountQuestion } from './core/record-count';
import { recordFollowUp } from './core/record-follow-up';

function questionKey(text: string) {
  return text.trim().toLowerCase().replace(/[?.!]$/, '').trimEnd().replace(/\s+/g, ' ');
}

export function LocalAiPanel({ ai, manifest, question, previousPlan, followUpReady, onChange, onAsk, onExample, onNew, turnId, children }: {
  ai: LocalAi; manifest: DatasetManifest; question: string; onChange: (question: string) => void;
  previousPlan?: QueryPlan; followUpReady: boolean;
  onAsk: (question: string, direct?: QueryResponse, followsPrevious?: boolean) => Promise<void>;
  onExample: (example: DatasetManifest['examples'][number]) => void; onNew: () => void;
  turnId?: number; children: ReactNode;
}) {
  const { state } = ai;
  const box = useRef<HTMLTextAreaElement>(null);
  const replyTitle = useRef<HTMLHeadingElement>(null);
  const { examples } = manifest;
  const preset = examples.find((example) => questionKey(example.question) === questionKey(question));
  const followUp = preset ? undefined : recordFollowUp(manifest, question, previousPlan);
  const direct = preset ? undefined : followUp ?? areaComparison(manifest, question) ?? recordCountQuestion(manifest, question);
  const asking = state.phase === 'ready' && state.asking;
  const canAsk = Boolean(question.trim()) && !asking && (Boolean(preset || direct) || state.phase === 'ready');

  useLayoutEffect(() => {
    if (turnId !== undefined) replyTitle.current?.focus({ preventScroll: true });
  }, [turnId]);

  useLayoutEffect(() => {
    const title = replyTitle.current;
    if (turnId === undefined || !title || document.activeElement !== title) return;
    const rect = title.getBoundingClientRect();
    const height = window.visualViewport?.height ?? window.innerHeight;
    const firstRow = followUpReady ? title.closest('section')?.querySelector('tbody tr') : undefined;
    const answerBottom = firstRow?.getBoundingClientRect().bottom ?? rect.bottom + 180;
    const form = box.current?.form;
    const fitsTogether = form && answerBottom - form.getBoundingClientRect().top + 30 < height;
    if (rect.top < 12 || answerBottom > height) {
      (fitsTogether ? form : title).scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  }, [turnId, followUpReady]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canAsk) return;
    if (preset) onExample(preset);
    else void onAsk(question.trim(), direct, Boolean(followUp));
  }

  return (
    <section className="local-ai" aria-label="Local AI">
      <div className="ai-panel-heading">
        <span className="ai-panel-icon"><Sparkles size={20} aria-hidden="true" /></span>
        <h2>Ask Toronto</h2>
      </div>
      <form className="ai-question" onSubmit={(event) => void submit(event)}>
        <label htmlFor="suggested-question">Suggested questions</label>
        <select id="suggested-question" value={preset?.id ?? ''} disabled={asking} aria-describedby="suggested-question-note"
          onChange={(event) => {
            const example = examples.find(({ id }) => id === event.target.value);
            if (example) onExample(example);
            else {
              onChange('');
              box.current?.focus();
            }
          }}>
          <option value="">Choose a question…</option>
          {examples.map(({ id, question }) => <option key={id} value={id}>{question}</option>)}
        </select>
        <span id="suggested-question-note" className="sr-only">Selecting a question runs it immediately.</span>
        <label className="sr-only" htmlFor="local-ai-question">Ask Toronto</label>
        <div>
          <textarea id="local-ai-question" ref={box} rows={2} maxLength={maxQuestionLength} required value={question}
            disabled={asking} onChange={(event) => onChange(event.target.value)} onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }} placeholder="How many parks in Scarborough list a playground?" />
          <button className="primary-button" type="submit" disabled={!canAsk}>Ask <ArrowUp size={17} aria-hidden="true" /></button>
        </div>
      </form>
      {turnId !== undefined && (
        <section className="chat-reply" aria-labelledby="reply-title">
          <div className="chat-reply-head">
            <span className="chat-avatar" aria-hidden="true"><Sparkles size={17} /></span>
            <h2 id="reply-title" tabIndex={-1} ref={replyTitle}>Your answer</h2>
            <button className="new-question" type="button" disabled={asking} onClick={() => {
              onNew();
              requestAnimationFrame(() => box.current?.focus());
            }}><Plus size={15} aria-hidden="true" /> New question</button>
          </div>
          {children}
        </section>
      )}
      {(state.phase === 'off' || state.phase === 'error') && (
        <>
          {state.phase === 'error' && <p className="ai-feedback" role="alert">{state.message}</p>}
          {state.phase === 'off' && state.notice && <p className="ai-feedback" role="status">{state.notice}</p>}
          <div className="ai-enable">
            <button type="button" className="primary-button" aria-describedby="ai-download-note" onClick={() => void ai.enable()}>
              <Cpu size={17} aria-hidden="true" /> {state.phase === 'error' ? 'Retry local AI' : 'Enable local AI'}
            </button>
            <span id="ai-download-note">Counts, comparisons and suggestions run on your device. Enable local AI for other questions. First use downloads {localModel.downloadSize}.</span>
          </div>
        </>
      )}
      {state.phase === 'unavailable' && <p className="ai-feedback" role="status">{state.message} Suggested questions, area comparisons and the query builder are available.</p>}
      {state.phase === 'loading' && (
        <div className="ai-loading">
          <p role="status">{state.stage === 'prepare' || state.progress >= 1 ? 'Preparing the model on your GPU…' : 'Downloading the model…'}</p>
          <progress aria-label="Local model download progress" max={1} value={state.progress > 0 ? state.progress : undefined} />
          <button type="button" className="outline-button" onClick={() => ai.stop('Model setup cancelled. Saved files can be reused.')}>Cancel setup</button>
        </div>
      )}
      {state.phase === 'clearing' && <p className="ai-feedback" role="status">Removing saved model files…</p>}
      {asking && <button type="button" className="outline-button" onClick={() => ai.stop('Question cancelled. Enable local AI to use the cached model.')}>
        Cancel question
      </button>}
      {state.phase !== 'loading' && state.phase !== 'clearing' && state.phase !== 'unavailable' && (
        <details className="ai-details">
          <summary>Model and storage <ChevronDown size={15} aria-hidden="true" /></summary>
          <p>{localModel.label} runs inference without datacenters. WebLLM estimates {localModel.memory} of GPU memory. Your browser can reuse model files downloaded from Hugging Face and GitHub.</p>
          <div className="ai-cache-actions">
            <a className="source-link" href={localModel.licence}>Model licence</a>
            {state.phase === 'ready' && (
              <button className="outline-button" type="button" disabled={state.asking} onClick={() => ai.stop('Model unloaded. Its files are still cached.')}>
                Unload model
              </button>
            )}
            <button className="outline-button" type="button" disabled={state.phase === 'ready' && state.asking}
              onClick={() => void ai.clearCache()}>Clear cached model</button>
          </div>
        </details>
      )}
    </section>
  );
}
