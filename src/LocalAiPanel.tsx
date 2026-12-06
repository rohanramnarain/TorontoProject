import { useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { ArrowUp, ChevronDown, Cpu, Plus, Search, Sparkles } from 'lucide-react';
import type { QueryPlan, QueryResponse } from './core/query-schema';
import type { DatasetManifest } from './core/manifest';
import { areaComparison } from './core/area-comparison';
import { suggestQuestions } from './core/question-suggestions';
import { localModel, maxQuestionLength } from './local-ai/model';
import type { LocalAi } from './local-ai/use-local-ai';
import { recordCountQuestion } from './core/record-count';
import { recordFollowUp } from './core/record-follow-up';

function questionKey(text: string) {
  return text.trim().toLowerCase().replace(/[?.!]$/, '').trimEnd().replace(/\s+/g, ' ');
}

const optionId = (id: string) => `question-option-${id}`;

export function LocalAiPanel({ ai, manifest, question, previousPlan, followUpReady, onChange, onAsk, onExample, onNew, turnId, children }: {
  ai: LocalAi; manifest: DatasetManifest; question: string; onChange: (question: string) => void;
  previousPlan?: QueryPlan; followUpReady: boolean;
  onAsk: (question: string, direct?: QueryResponse, followsPrevious?: boolean) => Promise<void>;
  onExample: (example: DatasetManifest['examples'][number]) => void; onNew: () => void;
  turnId?: number; children: ReactNode;
}) {
  const { state } = ai;
  const box = useRef<HTMLInputElement>(null);
  const optionList = useRef<HTMLUListElement>(null);
  const replyTitle = useRef<HTMLHeadingElement>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [activeId, setActiveId] = useState<string>();
  const { examples } = manifest;
  const preset = examples.find((example) => questionKey(example.question) === questionKey(question));
  const followUp = preset ? undefined : recordFollowUp(manifest, question, previousPlan);
  const direct = preset ? undefined : followUp ?? areaComparison(manifest, question) ?? recordCountQuestion(manifest, question);
  const asking = state.phase === 'ready' && state.asking;
  const canAsk = Boolean(question.trim()) && !asking && (Boolean(preset || direct) || state.phase === 'ready');
  const suggestions = useMemo(() => suggestQuestions(examples, question), [examples, question]);
  const suggestionCount = suggestions.length;
  const suggestionLabel = question.trim()
    ? (suggestionCount === 1 ? 'match' : 'matches')
    : (suggestionCount === 1 ? 'saved question' : 'saved questions');
  const showSuggestions = suggesting && !asking;
  const expanded = showSuggestions && suggestionCount > 0;
  const activeIndex = expanded ? suggestions.findIndex(({ id }) => id === activeId) : -1;
  const active = suggestions[activeIndex];

  useLayoutEffect(() => {
    if (optionList.current) optionList.current.scrollTop = 0;
  }, [question]);

  useLayoutEffect(() => {
    const list = optionList.current;
    const option = list?.children[activeIndex];
    if (!list || !option) return;
    const { top: optionTop, bottom: optionBottom } = option.getBoundingClientRect();
    const listTop = list.getBoundingClientRect().top + list.clientTop;
    const listBottom = listTop + list.clientHeight;
    if (optionTop < listTop) list.scrollTop += optionTop - listTop;
    else if (optionBottom > listBottom) list.scrollTop += optionBottom - listBottom;
  }, [activeIndex]);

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

  function closeSuggestions() {
    setSuggesting(false);
    setActiveId(undefined);
  }

  function selectQuestion(example: DatasetManifest['examples'][number]) {
    closeSuggestions();
    onExample(example);
  }

  function onQuestionKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && suggestions.length) {
      event.preventDefault();
      setSuggesting(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const index = activeIndex === -1 ? (step === 1 ? 0 : suggestions.length - 1)
        : (activeIndex + step + suggestions.length) % suggestions.length;
      setActiveId(suggestions[index].id);
    } else if (event.key === 'Escape' && expanded) {
      event.preventDefault();
      closeSuggestions();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (active) selectQuestion(active);
      else event.currentTarget.form?.requestSubmit();
    } else if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      setActiveId(undefined);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canAsk) return;
    if (preset) selectQuestion(preset);
    else {
      closeSuggestions();
      void onAsk(question.trim(), direct, Boolean(followUp));
    }
  }

  return (
    <section className="local-ai" aria-label="Local AI">
      <div className="ai-panel-heading">
        <span className="ai-panel-icon"><Sparkles size={20} aria-hidden="true" /></span>
        <h2>Ask Toronto</h2>
      </div>
      <form className="ai-question" onSubmit={submit}>
        <label className="sr-only" htmlFor="local-ai-question">Ask Toronto</label>
        <div className="ai-question-row">
          <Search className="ai-question-icon" size={18} aria-hidden="true" />
          <input id="local-ai-question" ref={box} role="combobox" aria-autocomplete="list"
            aria-expanded={expanded} aria-controls={expanded ? 'question-options' : undefined}
            aria-activedescendant={active ? optionId(active.id) : undefined}
            type="text" autoComplete="off" enterKeyHint="search" maxLength={maxQuestionLength} required value={question}
            disabled={asking} placeholder="Ask about Toronto’s parks"
            onFocus={() => setSuggesting(true)} onClick={() => setSuggesting(true)} onBlur={closeSuggestions}
            onChange={(event) => {
              setSuggesting(true);
              setActiveId(undefined);
              onChange(event.target.value);
            }} onKeyDown={onQuestionKeyDown} />
          <button className="primary-button" type="submit" disabled={!canAsk}>Ask <ArrowUp size={17} aria-hidden="true" /></button>
        </div>
        {showSuggestions && <p className="ai-suggestion-count" role="status">
          {suggestionCount ? `${suggestionCount} ${suggestionLabel}` : 'No saved questions match'}
        </p>}
        {expanded && (
          <ul id="question-options" ref={optionList} className="ai-suggestions" role="listbox" aria-label="Suggested questions"
            onMouseDown={(event) => event.preventDefault()}>
            {suggestions.map((example) => (
              <li key={example.id} id={optionId(example.id)} role="option" aria-selected={example.id === active?.id}
                onClick={() => selectQuestion(example)}>
                <Search size={16} aria-hidden="true" />
                {example.question}
              </li>
            ))}
          </ul>
        )}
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
            <span id="ai-download-note">Enable local AI to match your wording to a saved question. First use downloads {localModel.downloadSize}.</span>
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
