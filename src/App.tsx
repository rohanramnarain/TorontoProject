import { ArrowRight, ArrowUpRight, ChartNoAxesColumn, ChevronDown, Database, Hash, ListFilter, LockKeyhole, SlidersHorizontal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { HowAndWhy } from './HowAndWhy';
import { LocalAiPanel } from './LocalAiPanel';
import { QueryBuilder } from './QueryBuilder';
import { QueryResults, formatCount, formatDate, type QueryOrigin, type QueryState } from './QueryResults';
import { attribution, licenceUrl, manifestSchema, type DatasetManifest } from './core/manifest';
import { recordFollowUp } from './core/record-follow-up';
import type { QueryPlan, QueryResponse } from './core/query-schema';
import brandMark from './favicon.png';
import { useLocalAi, type LocalAi } from './local-ai/use-local-ai';

type ManifestState = { status: 'loading' | 'error' } | { status: 'ready'; manifest: DatasetManifest };

function DatasetPanel({ manifest }: { manifest: DatasetManifest }) {
  const { source, snapshot } = manifest;
  return (
    <aside className="dataset-panel" aria-labelledby="dataset-heading">
      <div className="panel-heading">
        <Database size={16} aria-hidden="true" />
        <h2 id="dataset-heading" tabIndex={-1}>Datasets</h2>
      </div>
      <div className="dataset-content">
        <h3>{manifest.title}</h3>
        <p>{manifest.description}</p>
        <dl className="dataset-meta">
          <div><dt>Snapshot rows</dt><dd>{formatCount(snapshot.rowCount)}</dd></div>
          <div><dt>Source updated</dt><dd><time dateTime={snapshot.sourceUpdatedAt}>{formatDate(snapshot.sourceUpdatedAt)}</time></dd></div>
          <div><dt>Snapshot collected</dt><dd><time dateTime={snapshot.fetchedAt}>{formatDate(snapshot.fetchedAt)}</time></dd></div>
        </dl>
        <a className="source-link" href={source.portalUrl}>View dataset source <ArrowUpRight size={15} aria-hidden="true" /></a>
        <details className="coverage">
          <summary>Coverage and limitations <ChevronDown size={15} aria-hidden="true" /></summary>
          <ul>{manifest.limitations.map((limitation) => <li key={limitation}>{limitation}</li>)}</ul>
          <a className="source-link" href={source.resourceUrl}>Original CSV <ArrowUpRight size={15} aria-hidden="true" /></a>
          {manifest.geo?.formerMunicipalities && <a className="source-link" href={manifest.geo.formerMunicipalities.portalUrl}>Former municipality boundaries <ArrowUpRight size={15} aria-hidden="true" /></a>}
          <a className="licence" href={source.licenceUrl}>{source.attribution}</a>
        </details>
      </div>
    </aside>
  );
}

type Request = {
  plan: QueryPlan; exampleId?: string; question?: string; followsQuestion?: string;
  origin?: QueryOrigin; matchedFrom?: string; cancelled?: boolean;
};
type Turn = { id: number; question: string; stage: 'planning' | 'result' | 'message'; title?: string; message?: string };

function DatasetWorkspace({ manifest, ai }: { manifest: DatasetManifest; ai: LocalAi }) {
  const first = manifest.examples[0];
  const firstComparison = manifest.examples.find(({ plan }) => plan.compareValues);
  const [request, setRequest] = useState<Request>({ plan: first.plan, exampleId: first.id });
  const [outcome, setOutcome] = useState<{ request: Request; state: QueryState }>();
  const [editor, setEditor] = useState({ plan: first.plan, revision: 0 });
  const [draft, setDraft] = useState('');
  const [turn, setTurn] = useState<Turn>();
  const builder = useRef<HTMLDetailsElement>(null);
  const action = useRef(0);
  const query: QueryState = request.cancelled ? { status: 'cancelled' }
    : outcome?.request === request ? outcome.state : { status: 'loading' };
  const answered = turn?.stage === 'result' && query.status === 'ready' ? query.result : undefined;
  const resultQuestion = request.question ?? manifest.examples.find(({ id }) => id === request.exampleId)?.question;
  const listQuestion = 'Which ones?';
  const listMatches = answered && answered.matchedRecords > 0n && answered.plan.metrics.length === 1 && answered.plan.groupBy.length === 0
    ? recordFollowUp(manifest, listQuestion, answered.plan) : undefined;

  useEffect(() => {
    if (request.cancelled) return;
    const controller = new AbortController();
    async function run() {
      try {
        const { executeQuery } = await import('./core/execute-query');
        if (controller.signal.aborted) return;
        const result = await executeQuery(manifest, request.plan, controller.signal);
        if (!controller.signal.aborted) setOutcome({ request, state: { status: 'ready', result } });
      } catch (error) {
        if (controller.signal.aborted) return;
        if (import.meta.env.DEV && !request.question) console.error(error);
        setOutcome({ request, state: { status: 'error' } });
      }
    }
    void run();
    return () => controller.abort();
  }, [manifest, request]);

  function runQuery(next: Request) {
    const question = next.question ?? manifest.examples.find(({ id }) => id === next.exampleId)?.question ?? 'Manual query';
    setTurn({ id: ++action.current, question, stage: 'result' });
    setDraft(question === 'Manual query' ? '' : question);
    setRequest(next);
  }

  function runExample({ id, plan }: DatasetManifest['examples'][number], matchedFrom?: string) {
    runQuery({ exampleId: id, plan, matchedFrom, origin: matchedFrom ? 'Matched question' : 'Example query' });
    setEditor(({ revision }) => ({ plan, revision: revision + 1 }));
  }

  async function ask(question: string, direct?: QueryResponse, followsPrevious = false) {
    const revision = ++action.current;
    setTurn({ id: revision, question, stage: 'planning' });
    try {
      if (!direct) {
        const exampleId = await ai.classify(manifest, question);
        if (revision !== action.current) return;
        const example = manifest.examples.find(({ id }) => id === exampleId);
        if (example) runExample(example, question);
        else setTurn({
          id: revision, question, stage: 'message', title: 'No matching saved question.',
          message: 'Try different wording, choose a suggested question, or use the query builder.',
        });
      } else if (direct.kind === 'query') {
        const followsQuestion = followsPrevious ? request.followsQuestion ?? resultQuestion ?? 'Manual query' : undefined;
        const origin = followsQuestion ? 'Follow-up query' : direct.compareValues ? 'Area comparison' : 'Record count';
        setRequest({ plan: direct, question, origin, followsQuestion });
        setTurn({ id: revision, question, stage: 'result' });
      } else {
        setTurn({ id: revision, question, stage: 'message', title: direct.kind === 'clarification' ? 'Clarify your question.' : 'Outside this dataset.',
          message: direct.kind === 'clarification' ? direct.message : direct.reason });
      }
    } catch {
      if (revision !== action.current) return;
      setTurn({ id: revision, question, stage: 'message', title: 'Question interrupted',
        message: 'Try asking again or choose a suggested question.' });
    }
  }

  function newQuestion() {
    ++action.current;
    setTurn(undefined);
    setDraft('');
    setRequest({ plan: first.plan, exampleId: first.id });
    setEditor(({ revision }) => ({ plan: first.plan, revision: revision + 1 }));
  }

  function edit(plan: QueryPlan) {
    setEditor(({ revision }) => ({ plan, revision: revision + 1 }));
    if (builder.current) {
      builder.current.open = true;
      builder.current.querySelector('summary')?.focus();
    }
  }

  const results = <QueryResults state={query} manifest={manifest} inConversation={Boolean(turn)}
    origin={request.origin ?? (request.exampleId ? 'Example query' : 'Manual query')}
    question={resultQuestion} followsQuestion={request.followsQuestion} matchedFrom={request.matchedFrom}
    onListMatches={listMatches?.kind === 'query' ? () => {
      setDraft(listQuestion);
      void ask(listQuestion, listMatches, true);
    } : undefined}
    onCancel={() => setRequest({ ...request, cancelled: true })}
    onRetry={() => setRequest({ ...request, cancelled: false })} onEdit={() => edit(request.plan)} />;

  return (
    <>
      <section className={turn ? 'intro chat-open' : 'intro'} aria-labelledby="intro-title">
        <div className="intro-copy">
          <div className="privacy-note"><LockKeyhole size={15} aria-hidden="true" /> AI without datacenters</div>
          <h1 id="intro-title">Ask AI about <span>Toronto’s open data.</span></h1>
          <p>Explore Toronto’s parks and recreation data. Your device runs the model and keeps your questions local.</p>
          <a className="mobile-datasets" href="#dataset-heading">Dataset details <ArrowRight size={15} aria-hidden="true" /></a>
        </div>
        <LocalAiPanel ai={ai} manifest={manifest} question={draft} previousPlan={answered?.plan} followUpReady={Boolean(answered && request.followsQuestion)}
          onChange={setDraft} onAsk={ask} onExample={runExample} turnId={turn?.id} onNew={newQuestion}>
          {turn?.stage === 'result' ? results : turn?.stage === 'message' ? (
            <div className="chat-message" role="status"><p className="turn-question">{turn.question}</p><strong>{turn.title}</strong><p>{turn.message}</p></div>
          ) : turn && <div className="chat-message" role="status"><p className="turn-question">{turn.question}</p><p>Matching your question on your device…</p></div>}
        </LocalAiPanel>
      </section>
      <div className="main-column">
        <HowAndWhy />
        <section className="examples" aria-labelledby="examples-heading">
          <h2 id="examples-heading">Try an example</h2>
          <div className="example-grid">
            {manifest.examples.filter((example, index) => index < 5 || example === firstComparison).map((example) => {
              const { id, question, plan } = example;
              const Icon = plan.groupBy.length ? ChartNoAxesColumn : plan.metrics.length ? Hash : ListFilter;
              return (
                <button key={id} type="button" className="example" aria-pressed={request.exampleId === id} onClick={() => runExample(example)}>
                  <span className="example-icon"><Icon size={19} aria-hidden="true" /></span>
                  <span>{question}</span>
                  <ArrowRight size={16} className="example-arrow" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        </section>
        <details className="query-builder" ref={builder}>
          <summary>
            <SlidersHorizontal size={18} aria-hidden="true" />
            <span>Build a query</span>
            <ChevronDown size={17} aria-hidden="true" className="summary-arrow" />
          </summary>
          <QueryBuilder key={editor.revision} manifest={manifest} initial={editor.plan} onRun={(plan) => runQuery({ plan })} />
        </details>
        {!turn && results}
      </div>
    </>
  );
}

function Workspace({ manifest, ai }: { manifest: DatasetManifest; ai: LocalAi }) {
  return (
    <main id="main-content" className="workspace shell" tabIndex={-1}>
      <DatasetWorkspace key={manifest.id} manifest={manifest} ai={ai} />
      <DatasetPanel manifest={manifest} />
    </main>
  );
}

export function App() {
  const ai = useLocalAi();
  const [state, setState] = useState<ManifestState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    let current = true;
    const timeout = window.setTimeout(() => abort.abort(), 15_000);
    async function load() {
      try {
        const response = await fetch('/data/manifest.json', { signal: abort.signal, redirect: 'error' });
        if (!response.ok) throw new Error('The dataset manifest is unavailable.');
        const manifest = manifestSchema.parse(await response.json());
        if (current) setState({ status: 'ready', manifest });
      } catch (error) {
        if (!current) return;
        if (import.meta.env.DEV) console.error(error);
        setState({ status: 'error' });
      } finally {
        window.clearTimeout(timeout);
      }
    }
    void load();
    return () => { current = false; abort.abort(); window.clearTimeout(timeout); };
  }, [attempt]);

  return (
    <>
      <a className="skip-link" href="#main-content">Skip to queries</a>
      <header className="site-header">
        <div className="header-content shell">
          <a className="brand" href="/" aria-label="OpenData Local home">
            <img className="brand-icon" src={brandMark} alt="" width={38} height={38} />
            <span>OpenData Local</span>
          </a>
          <div className="header-actions">
            <a className="header-source" href="https://open.toronto.ca/">Toronto Open Data <ArrowUpRight size={15} aria-hidden="true" /></a>
            <span className="ai-status" role="status">
              {({
                off: 'Local AI off', loading: 'Local AI loading', ready: 'Local AI ready',
                unavailable: 'Local AI unavailable', error: 'Local AI paused', clearing: 'Clearing model',
              })[ai.state.phase]}
            </span>
          </div>
        </div>
      </header>

      {state.status === 'ready' ? <Workspace manifest={state.manifest} ai={ai} /> : (
        <main className="shell startup" id="main-content" tabIndex={-1}>
          <h1>Ask AI about Toronto’s open data.</h1>
          {state.status === 'loading' ? <p role="status">Loading the Toronto dataset…</p> : (
            <>
              <p role="alert">The dataset information could not be loaded.</p>
              <button className="retry" onClick={() => { setState({ status: 'loading' }); setAttempt((value) => value + 1); }}>Try again</button>
            </>
          )}
        </main>
      )}

      <footer className="site-footer shell">
        <a href={licenceUrl}>{attribution}</a>
        <a href="https://github.com/rohanramnarain/TorontoProject">Source code on GitHub</a>
      </footer>
    </>
  );
}
