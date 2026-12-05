import { ArrowRight, ArrowUpRight, ChartNoAxesColumn, ChevronDown, Database, Hash, ListFilter, LockKeyhole, Search, SlidersHorizontal } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { HowAndWhy } from './HowAndWhy';
import { LocalAiPanel } from './LocalAiPanel';
import { QueryBuilder } from './QueryBuilder';
import { QueryResults, formatCount, formatDate, type QueryState } from './QueryResults';
import { createCatalogue } from './core/catalogue';
import { attribution, licenceUrl, manifestSchema, type DatasetManifest } from './core/manifest';
import type { QueryPlan } from './core/query-schema';
import brandMark from './favicon.png';
import { useLocalAi, type LocalAi } from './local-ai/use-local-ai';

type ManifestState = { status: 'loading' | 'error' } | { status: 'ready'; manifests: DatasetManifest[] };

function DatasetDetails({ manifest }: { manifest: DatasetManifest }) {
  const { source, snapshot } = manifest;
  return (
    <div className="dataset-content">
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
  );
}

function DatasetPanel({ manifests, activeId, onSelect }: {
  manifests: DatasetManifest[]; activeId: string; onSelect: (id: string) => void;
}) {
  const [term, setTerm] = useState('');
  const catalogue = useMemo(() => createCatalogue(manifests), [manifests]);
  const matches = catalogue.search(term);
  return (
    <aside className="dataset-panel" aria-labelledby="dataset-heading">
      <div className="panel-heading">
        <Database size={16} aria-hidden="true" />
        <h2 id="dataset-heading" tabIndex={-1}>Datasets</h2>
      </div>
      <label className="dataset-search">
        <span className="sr-only">Search datasets</span>
        <Search size={16} aria-hidden="true" />
        <input type="search" value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Search datasets" maxLength={120} />
      </label>
      <div className="sr-only" role="status">{matches.length > 0 && term.trim()
        ? `${matches.length} matching ${matches.length === 1 ? 'dataset' : 'datasets'}` : ''}</div>
      {matches.length ? (
        <ul className="dataset-list">
          {matches.map((manifest) => (
            <li key={manifest.id}>
              <button className="dataset-choice" type="button" aria-pressed={manifest.id === activeId} onClick={() => onSelect(manifest.id)}>
                <span className="dataset-icon"><Database size={17} aria-hidden="true" /></span>
                {manifest.title}
              </button>
              {manifest.id === activeId && <DatasetDetails manifest={manifest} />}
            </li>
          ))}
        </ul>
      ) : <p className="dataset-empty" role="status">No datasets match this search.</p>}
    </aside>
  );
}

type Request = { plan: QueryPlan; exampleId?: string; aiQuestion?: string; cancelled?: boolean };

function DatasetWorkspace({ manifest, ai }: { manifest: DatasetManifest; ai: LocalAi }) {
  const first = manifest.examples[0];
  const [request, setRequest] = useState<Request>({ plan: first.plan, exampleId: first.id });
  const [outcome, setOutcome] = useState<{ request: Request; state: QueryState }>();
  const [editor, setEditor] = useState({ plan: first.plan, revision: 0 });
  const builder = useRef<HTMLDetailsElement>(null);
  const action = useRef(0);
  const query: QueryState = request.cancelled ? { status: 'cancelled' }
    : outcome?.request === request ? outcome.state : { status: 'loading' };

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
        if (import.meta.env.DEV && !request.aiQuestion) console.error(error);
        setOutcome({ request, state: { status: 'error' } });
      }
    }
    void run();
    return () => controller.abort();
  }, [manifest, request]);

  function runQuery(next: Request) {
    action.current += 1;
    setRequest(next);
  }

  async function ask(question: string) {
    const revision = ++action.current;
    const response = await ai.ask(manifest, question);
    if (revision !== action.current) return;
    if (response.kind === 'query') setRequest({ plan: response, aiQuestion: question });
    return response;
  }

  function edit(plan: QueryPlan) {
    setEditor(({ revision }) => ({ plan, revision: revision + 1 }));
    if (builder.current) {
      builder.current.open = true;
      builder.current.querySelector('summary')?.focus();
    }
  }

  return (
    <>
      <section className="intro" aria-labelledby="intro-title">
        <div className="intro-copy">
          <div className="privacy-note"><LockKeyhole size={15} aria-hidden="true" /> AI without datacenters</div>
          <h1 id="intro-title">Ask AI about <span>Toronto’s open data.</span></h1>
          <p>Explore Toronto’s parks and recreation data. Your device runs the model and keeps your questions local.</p>
          <a className="mobile-datasets" href="#dataset-heading">Find datasets <ArrowRight size={15} aria-hidden="true" /></a>
        </div>
        <LocalAiPanel ai={ai} onAsk={ask} />
      </section>
      <div className="main-column">
        <HowAndWhy />
        <section className="examples" aria-labelledby="examples-heading">
          <h2 id="examples-heading">Try an example</h2>
          <div className="example-grid">
            {manifest.examples.map(({ id, question, plan }) => {
              const Icon = plan.groupBy.length ? ChartNoAxesColumn : plan.metrics.length ? Hash : ListFilter;
              return (
                <button key={id} type="button" className="example" aria-pressed={request.exampleId === id} onClick={() => {
                  runQuery({ exampleId: id, plan });
                  setEditor(({ revision }) => ({ plan, revision: revision + 1 }));
                }}>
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
        <QueryResults state={query} manifest={manifest}
          origin={request.aiQuestion ? 'AI-generated query' : request.exampleId ? 'Example query' : 'Manual query'}
          question={request.aiQuestion ?? manifest.examples.find(({ id }) => id === request.exampleId)?.question}
          onCancel={() => runQuery({ ...request, cancelled: true })}
          onRetry={() => runQuery({ ...request, cancelled: false })} onEdit={() => edit(request.plan)} />
      </div>
    </>
  );
}

function Workspace({ manifests, ai }: { manifests: DatasetManifest[]; ai: LocalAi }) {
  const [activeId, setActiveId] = useState(manifests[0].id);
  const manifest = manifests.find(({ id }) => id === activeId)!;
  return (
    <main id="main-content" className="workspace shell" tabIndex={-1}>
      <DatasetWorkspace key={manifest.id} manifest={manifest} ai={ai} />
      <DatasetPanel manifests={manifests} activeId={activeId} onSelect={setActiveId} />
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
        if (current) setState({ status: 'ready', manifests: [manifest] });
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

      {state.status === 'ready' ? <Workspace manifests={state.manifests} ai={ai} /> : (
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
