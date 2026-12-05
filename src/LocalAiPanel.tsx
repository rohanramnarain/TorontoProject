import { useState, type FormEvent } from 'react';
import { ArrowRight, ChevronDown, Cpu, Sparkles } from 'lucide-react';
import type { QueryResponse } from './core/query-schema';
import { localModel, maxQuestionLength } from './local-ai/model';
import type { LocalAi } from './local-ai/use-local-ai';
import { LocalAiError } from './local-ai/worker-client';

type Feedback = { type: 'clarification' | 'unsupported' | 'invalid'; text: string };

export function LocalAiPanel({ ai, onAsk }: {
  ai: LocalAi; onAsk: (question: string) => Promise<QueryResponse | undefined>;
}) {
  const [question, setQuestion] = useState('');
  const [feedback, setFeedback] = useState<Feedback>();
  const { state } = ai;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = question.trim();
    if (!value || state.phase !== 'ready' || state.asking) return;
    setFeedback(undefined);
    try {
      const response = await onAsk(value);
      if (response?.kind === 'clarification') setFeedback({ type: 'clarification', text: response.message });
      if (response?.kind === 'unsupported') setFeedback({ type: 'unsupported', text: response.reason });
    } catch (error) {
      if (error instanceof LocalAiError && error.code === 'invalid-plan') {
        setFeedback({ type: 'invalid', text: 'The local model could not turn that question into a valid query. Try rephrasing or use the query builder.' });
      }
    }
  }

  return (
    <section className="local-ai" aria-label="Local AI">
      <div className="ai-panel-heading">
        <span className="ai-panel-icon"><Sparkles size={20} aria-hidden="true" /></span>
        <h2>Local AI</h2>
      </div>
      {(state.phase === 'off' || state.phase === 'error') && (
        <>
          {state.phase === 'error' && <p className="ai-feedback" role="alert">{state.message}</p>}
          {state.phase === 'off' && state.notice && <p className="ai-feedback" role="status">{state.notice}</p>}
          <div className="ai-enable">
            <button type="button" className="primary-button" aria-describedby="ai-download-note" onClick={() => void ai.enable()}>
              <Cpu size={17} aria-hidden="true" /> {state.phase === 'error' ? 'Retry local AI' : 'Enable local AI'}
            </button>
            <span id="ai-download-note">First use downloads {localModel.downloadSize}.</span>
          </div>
        </>
      )}
      {state.phase === 'unavailable' && <p className="ai-feedback" role="status">{state.message} Examples and the query builder are available below.</p>}
      {state.phase === 'loading' && (
        <div className="ai-loading">
          <p role="status">{state.stage === 'prepare' || state.progress >= 1 ? 'Preparing the model on your GPU…' : 'Downloading the model…'}</p>
          <progress aria-label="Local model download progress" max={1} value={state.progress > 0 ? state.progress : undefined} />
          <button type="button" className="outline-button" onClick={() => ai.stop('Model setup cancelled. Saved files can be reused.')}>Cancel setup</button>
        </div>
      )}
      {state.phase === 'clearing' && <p className="ai-feedback" role="status">Removing saved model files…</p>}
      {state.phase === 'ready' && (
        <>
          <form className="ai-question" onSubmit={(event) => void submit(event)}>
            <label htmlFor="local-ai-question">Ask Toronto</label>
            <div>
              <textarea id="local-ai-question" rows={2} maxLength={maxQuestionLength} required value={question}
                onChange={(event) => setQuestion(event.target.value)} placeholder="Ask about the selected dataset" />
              <button className="primary-button" type="submit" disabled={state.asking || !question.trim()}>Ask <ArrowRight size={17} aria-hidden="true" /></button>
            </div>
          </form>
          {state.asking ? (
            <div className="ai-working">
              <span role="status">Preparing a query on your device…</span>
              <button type="button" className="outline-button" onClick={() => ai.stop('Question cancelled. Enable local AI to use the cached model.')}>
                Cancel question
              </button>
            </div>
          ) : (
            feedback && <div className="ai-feedback" role={feedback.type === 'invalid' ? 'alert' : 'status'}>
              {feedback.type === 'clarification' && <strong>Clarify your question. </strong>}
              {feedback.type === 'unsupported' && <strong>Outside this dataset. </strong>}
              {feedback.text}
            </div>
          )}
        </>
      )}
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
