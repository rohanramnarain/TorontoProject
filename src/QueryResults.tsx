import { useState } from 'react';
import { ArrowUpRight, ChartNoAxesColumn, ChevronDown, Download, List, Map, Pencil, Table2 } from 'lucide-react';
import { ResultMap } from './ResultMap';
import { resultCsv } from './core/export-csv';
import type { DatasetManifest } from './core/manifest';
import type { Cell, QueryResult } from './core/query-result';
import { operatorLabels } from './core/validate-plan';

const countFormatter = new Intl.NumberFormat('en-CA');
const dateFormatter = new Intl.DateTimeFormat('en-CA', { dateStyle: 'medium', timeZone: 'UTC' });
export const formatCount = (value: bigint | number) => countFormatter.format(value);
export const formatDate = (value: string) => dateFormatter.format(new Date(value));

export type QueryState =
  | { status: 'loading' | 'error' | 'cancelled' }
  | { status: 'ready'; result: QueryResult };
export type QueryOrigin = 'Example query' | 'Manual query' | 'Matched question' | 'Area comparison' | 'Record count' | 'Follow-up query';

function formatCell(cell: Cell) {
  if (cell === null) return '—';
  if (typeof cell === 'bigint') return formatCount(cell);
  if (typeof cell === 'number') return String(cell);
  if (typeof cell === 'boolean') return cell ? 'Yes' : 'No';
  return cell;
}

function rowSummary(result: QueryResult, manifest: DatasetManifest) {
  const records = `${formatCount(result.matchedRecords)} ${manifest.recordLabel}`;
  if (result.totalRows === 0n) return 'No records match these filters.';
  const shown = result.rows.length;
  const total = formatCount(result.totalRows);
  const limited = BigInt(shown) < result.totalRows;
  if (result.plan.groupBy.length) {
    return limited ? `Showing ${shown} of ${total} groups from ${records}.` : `${records} in ${total} ${result.totalRows === 1n ? 'group' : 'groups'}.`;
  }
  if (result.plan.metrics.length) return `Summary of ${records}.`;
  return limited ? `Showing ${shown} of ${records}.` : `${records}.`;
}

function ResultTable({ result }: { result: QueryResult }) {
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Scrollable result table">
      <table aria-label="Query results">
        <thead><tr>{result.columns.map(({ name, label, units, type }) => (
          <th key={name} scope="col" className={type === 'number' || type === 'integer' ? 'number' : undefined}>
            {label}{units ? ` (${units})` : ''}
          </th>
        ))}</tr></thead>
        <tbody>{result.rows.map((row, index) => (
          <tr key={index}>{row.map((value, column) => {
            const definition = result.columns[column];
            if (column === 0 && result.plan.groupBy.length) {
              return <th key={definition.name} scope="row">{value === null ? 'Blank' : formatCell(value)}</th>;
            }
            return (
              <td key={definition.name} className={definition.type === 'number' || definition.type === 'integer' ? 'number' : undefined}>
                {value === null ? <span aria-label="Blank">—</span> : formatCell(value)}
              </td>
            );
          })}</tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function comparisonSummary(result: QueryResult) {
  if (!result.plan.compareValues || result.rows.length !== 2) return;
  const [[first, a], [second, b]] = result.rows;
  if (typeof a !== 'bigint' || typeof b !== 'bigint') return;
  if (a === b) return `${first} and ${second} are tied at ${formatCount(a)} matching ${a === 1n ? 'record' : 'records'} each.`;
  const difference = a > b ? a - b : b - a;
  const fewer = result.plan.sort[0]?.field === result.plan.metrics[0].alias && result.plan.sort[0]?.direction === 'asc';
  const lead = fewer ? a < b : a > b;
  return `${lead ? first : second} has ${formatCount(difference)} ${fewer ? 'fewer' : 'more'} matching ${difference === 1n ? 'record' : 'records'} than ${lead ? second : first}.`;
}

function ResultChart({ result }: { result: QueryResult }) {
  const groups = result.rows.slice(0, 30);
  const values = groups.map(([, value]) => value === null ? 0 : Number(value));
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const span = max - min || 1;
  return (
    <figure className="result-visual">
      <figcaption>{result.columns[1].label} by {result.columns[0].label.toLocaleLowerCase('en-CA')}
        {groups.length < result.rows.length && ` · First ${groups.length} groups`}
      </figcaption>
      <ul className="chart-list">
        {groups.map(([label, value], index) => {
          const left = (Math.min(0, values[index]) - min) / span * 100;
          const width = Math.abs(values[index]) / span * 100;
          return (
            <li key={index}>
              <span>{label === null ? 'Blank' : formatCell(label)}</span>
              <span className="chart-track" aria-hidden="true">
                <span className="chart-zero" style={{ left: `${-min / span * 100}%` }} />
                <span className="chart-bar" style={{ left: `${left}%`, width: `${width}%` }} />
              </span>
              <strong>{formatCell(value)}</strong>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}

function download(result: QueryResult) {
  const url = URL.createObjectURL(new Blob([resultCsv(result)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${result.plan.datasetId}-results.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

function Calculation({ result, manifest }: { result: QueryResult; manifest: DatasetManifest }) {
  return (
    <details className="calculation">
      <summary>How this was calculated <ChevronDown size={15} aria-hidden="true" /></summary>
      <div className="calculation-body">
        <p>{result.snapshot.grain} Source updated {formatDate(result.snapshot.sourceUpdatedAt)}.</p>
        <a className="source-link" href={result.source.portalUrl}>{manifest.title} <ArrowUpRight size={14} aria-hidden="true" /></a>
        {manifest.geo?.formerMunicipalities && [...result.plan.filters.map(({ field }) => field), ...result.plan.groupBy, ...result.plan.select].includes('former_municipality') &&
          <p>Each facility is assigned by its published coordinates. <a className="source-link" href={manifest.geo.formerMunicipalities.portalUrl}>City of Toronto former municipality boundaries</a></p>}
        <p>Snapshot collected {formatDate(result.snapshot.fetchedAt)} · SHA-256 <code>{result.snapshot.sha256.slice(0, 12)}</code> · {formatCount(Math.round(result.elapsedMs))} ms elapsed</p>
        <h3>Executed SQL</h3>
        <pre tabIndex={0}><code>{result.sql}</code></pre>
        <h3>Bound values in order</h3>
        <pre tabIndex={0}><code>{JSON.stringify(result.values)}</code></pre>
        <h3>Query plan</h3>
        <pre tabIndex={0}><code>{JSON.stringify(result.plan, null, 2)}</code></pre>
      </div>
    </details>
  );
}

function CompletedQuery({ result, manifest, onEdit, onListMatches }: {
  result: QueryResult; manifest: DatasetManifest; onEdit: () => void; onListMatches?: () => void;
}) {
  const chart = result.plan.groupBy.length === 1 && result.plan.metrics.length === 1 && result.rows.some((row) => row[1] !== null);
  const map = Boolean(manifest.geo && result.points.length);
  const preferred = result.plan.visualization;
  const [view, setView] = useState(preferred === 'bar' && !chart || preferred === 'map' && !map ? 'table' : preferred);
  const scalar = result.plan.metrics.length === 1 && result.plan.groupBy.length === 0;
  const scalarMeasure = scalar ? manifest.measures.find(({ id }) => id === result.plan.metrics[0].measureId) : undefined;
  const comparison = comparisonSummary(result);

  return (
    <>
      {comparison && <p className="comparison-answer">{comparison}</p>}
      {scalar ? (
        <div className="count-result">
          <strong>{formatCell(result.rows[0]?.[0] ?? null)}</strong>
          <p>{result.columns[0].label}{result.columns[0].units ? ` (${result.columns[0].units})` : ''}</p>
          {scalarMeasure?.operation !== 'count' && <p>{rowSummary(result, manifest)}</p>}
        </div>
      ) : <p className="result-summary">{rowSummary(result, manifest)}</p>}
      {result.plan.filters.length > 0 && (
        <ul className="applied-filters" aria-label="Applied filters">
          {result.plan.filters.map((filter, index) => <li key={index}>
            {manifest.columns.find(({ name }) => name === filter.field)!.label} {filter.op === 'has_item' ? 'include' : operatorLabels[filter.op].toLowerCase()}
            {'value' in filter && ` ${Array.isArray(filter.value) ? filter.value.join(', ') : String(filter.value)}`}
          </li>)}
        </ul>
      )}
      {(chart || map) && (
        <div className="result-views" role="group" aria-label="Result view">
          <button type="button" aria-pressed={view === 'table'} onClick={() => setView('table')}><Table2 size={15} aria-hidden="true" /> Table</button>
          {chart && <button type="button" aria-pressed={view === 'bar'} onClick={() => setView('bar')}><ChartNoAxesColumn size={15} aria-hidden="true" /> Chart</button>}
          {map && <button type="button" aria-pressed={view === 'map'} onClick={() => setView('map')}><Map size={15} aria-hidden="true" /> Map</button>}
        </div>
      )}
      {view === 'table' && !scalar && result.rows.length > 0 && <ResultTable result={result} />}
      {view === 'bar' && chart && <ResultChart result={result} />}
      {view === 'map' && map && <ResultMap points={result.points} boundary={manifest.geo?.boundary} resultCount={result.rows.length} />}
      <div className="result-actions">
        {onListMatches && <button className="outline-button" type="button" onClick={onListMatches}><List size={16} aria-hidden="true" /> Show names and addresses</button>}
        <button className="outline-button" type="button" onClick={onEdit}><Pencil size={15} aria-hidden="true" /> Edit query</button>
        <button className="outline-button" type="button" onClick={() => download(result)}><Download size={16} aria-hidden="true" /> Download CSV</button>
      </div>
      <Calculation result={result} manifest={manifest} />
    </>
  );
}

export function QueryResults({ state, manifest, origin, question, followsQuestion, matchedFrom, onRetry, onCancel, onEdit, onListMatches, inConversation }: {
  state: QueryState; manifest: DatasetManifest; origin: QueryOrigin;
  question?: string; followsQuestion?: string; matchedFrom?: string; inConversation: boolean;
  onRetry: () => void; onCancel: () => void; onEdit: () => void; onListMatches?: () => void;
}) {
  return (
    <section className="results" aria-labelledby="results-heading">
      <div className="results-heading">
        <div>
          <h2 className={inConversation ? 'sr-only' : undefined} id="results-heading" tabIndex={-1}>Results</h2>
          {question && <p className="result-question">{question}</p>}
          {matchedFrom && <p className="result-context">You asked “{matchedFrom}”</p>}
          {followsQuestion && <p className="result-context">Based on “{followsQuestion}”</p>}
        </div>
        <span className="result-origin">{origin}</span>
      </div>
      {state.status === 'loading' && <div className="result-feedback">
        <p role="status">Running the query locally…</p>
        <button className="outline-button" type="button" onClick={onCancel}>Cancel</button>
      </div>}
      {(state.status === 'error' || state.status === 'cancelled') && (
        <div className="result-feedback">
          {state.status === 'error'
            ? <p role="alert">The local query could not run. Try again to restart the query engine.</p>
            : <p role="status">Query cancelled.</p>}
          <button type="button" className="outline-button" onClick={onRetry}>Try again</button>
        </div>
      )}
      {state.status === 'ready' && <CompletedQuery result={state.result} manifest={manifest} onEdit={onEdit} onListMatches={onListMatches} />}
      <div className="sr-only" role="status">{state.status === 'ready' ? rowSummary(state.result, manifest) : ''}</div>
    </section>
  );
}
