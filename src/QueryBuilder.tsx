import { useRef, useState, type FormEvent } from 'react';
import { ChevronDown, Plus, Search, X } from 'lucide-react';
import type { Column, DatasetManifest } from './core/manifest';
import { maxFilterLength, maxFilters, maxListValues, maxRows, type FilterOperator, type QueryFilter, type QueryPlan } from './core/query-schema';
import { filterOperators, operatorLabels, validatePlan } from './core/validate-plan';

type DraftFilter = { id: number; field: string; op: FilterOperator; text: string };

function filterValue(column: Column, text: string) {
  if (column.type === 'number' || column.type === 'integer') return text ? Number(text) : Number.NaN;
  if (column.type === 'boolean' && (text === 'true' || text === 'false')) return text === 'true';
  return text;
}

function makeFilter({ field, op, text }: DraftFilter, column: Column): QueryFilter {
  if (op === 'is_null' || op === 'is_not_null') return { field, op };
  if (op === 'in') {
    return { field, op, value: text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => filterValue(column, line)) };
  }
  if (op === 'has_any') return { field, op, value: text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean) };
  return { field, op, value: filterValue(column, text.trim()) };
}

function FilterValue({ draft, column, onInput }: { draft: DraftFilter; column: Column; onInput: (text: string) => void }) {
  if (draft.op === 'is_null' || draft.op === 'is_not_null') return null;
  if (draft.op === 'has_any' && column.values) {
    const selected = draft.text.split('\n').filter(Boolean);
    return (
      <fieldset className="amenity-options">
        <legend>Match any listed item</legend>
        {column.values.map((value) => <label key={value}>
          <input type="checkbox" checked={selected.includes(value)}
            disabled={selected.length >= maxListValues && !selected.includes(value)}
            onChange={(event) => onInput((event.target.checked ? [...selected, value] : selected.filter((item) => item !== value)).join('\n'))} />
          {value}
        </label>)}
      </fieldset>
    );
  }
  if (draft.op === 'in' || draft.op === 'has_any') return (
    <label className="query-field">
      <span>Values, one per line</span>
      <textarea rows={2} value={draft.text} maxLength={maxListValues * (maxFilterLength + 1)} required onChange={(event) => onInput(event.target.value)} />
    </label>
  );
  const options = column.values ?? (column.type === 'boolean' ? ['true', 'false'] : undefined);
  if (options && draft.op !== 'contains') {
    return (
      <label className="query-field">
        <span>Value</span>
        <select value={draft.text} required onChange={(event) => onInput(event.target.value)}>
          <option value="">Choose a value</option>
          {draft.text && !options.includes(draft.text) && <option value={draft.text}>{draft.text}</option>}
          {options.map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>
    );
  }
  const numeric = column.type === 'integer' || column.type === 'number';
  return (
    <label className="query-field">
      <span>Value</span>
      <input type={numeric ? 'number' : column.type === 'date' ? 'date' : 'text'}
        step={column.type === 'integer' ? 1 : 'any'} maxLength={maxFilterLength} value={draft.text}
        required onChange={(event) => onInput(event.target.value)} />
    </label>
  );
}

export function QueryBuilder({ manifest, initial, onRun }: {
  manifest: DatasetManifest; initial: QueryPlan; onRun: (plan: QueryPlan) => void;
}) {
  const [mode, setMode] = useState(initial.metrics.length ? 'summary' : 'records');
  const [group, setGroup] = useState(initial.groupBy[0] ?? '');
  const [pair, setPair] = useState(initial.compareValues);
  const [measure, setMeasure] = useState(initial.metrics[0]?.measureId ?? manifest.measures[0].id);
  const [display, setDisplay] = useState(initial.select.length ? initial.select : manifest.defaultColumns);
  const [sort, setSort] = useState(initial.sort[0]?.field ?? '');
  const [direction, setDirection] = useState(initial.sort[0]?.direction ?? 'asc');
  const [limit, setLimit] = useState(String(initial.limit));
  const [filters, setFilters] = useState(() => initial.filters.map((filter, id) => ({
    id, field: filter.field, op: filter.op, text: 'value' in filter
      ? Array.isArray(filter.value) ? filter.value.join('\n') : String(filter.value)
      : '',
  })));
  const [error, setError] = useState('');
  const nextId = useRef(filters.length);
  const columns = new Map(manifest.columns.map((column) => [column.name, column]));
  const measureAlias = initial.metrics[0]?.alias ?? ['', ...manifest.columns.map((_, index) => `_${index + 1}`)]
    .map((suffix) => `result_value${suffix}`).find((alias) => !columns.has(alias))!;
  const groupFields = manifest.columns.filter(({ groupable }) => groupable);
  const defaultFilter = groupFields[0] ?? manifest.columns[0];
  const summary = mode === 'summary';
  const categories = summary && manifest.measures.find(({ id }) => id === measure)?.operation === 'count' && !columns.get(group)?.isList
    ? columns.get(group)?.values : undefined;
  const sortOptions = summary
    ? [...(group ? [{ name: group, label: columns.get(group)!.label }] : []),
      { name: measureAlias, label: manifest.measures.find(({ id }) => id === measure)!.label }]
    : display.map((name) => ({ name, label: columns.get(name)!.label }));
  const sortField = sortOptions.some(({ name }) => name === sort) ? sort : '';

  function updateFilter(id: number, changes: Partial<DraftFilter>) {
    setFilters((current) => current.map((filter) => filter.id === id ? { ...filter, ...changes } : filter));
  }

  function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const plan = validatePlan(manifest, {
        kind: 'query', datasetId: manifest.id,
        select: summary ? [] : display,
        filters: filters.map((draft) => makeFilter(draft, columns.get(draft.field)!)),
        groupBy: summary && group ? [group] : [],
        ...(categories && pair ? { compareValues: pair } : {}),
        metrics: summary ? [{ measureId: measure, alias: measureAlias }] : [],
        sort: sortField ? [{ field: sortField, direction }] : [],
        limit: Number(limit), visualization: 'table',
      });
      setError('');
      onRun(plan);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Review the query fields and try again.');
    }
  }

  return (
    <form className="query-form" onSubmit={run}>
      <div className="query-grid">
        <label className="query-field">
          <span>Show</span>
          <select value={mode} onChange={(event) => setMode(event.target.value)}>
            <option value="records">Individual records</option><option value="summary">Summary</option>
          </select>
        </label>
        {summary && (
          <>
            <label className="query-field">
              <span>Measure</span>
              <select value={measure} onChange={(event) => setMeasure(event.target.value)}>
                {manifest.measures.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
            <label className="query-field">
              <span>Group by</span>
              <select value={group} onChange={(event) => { setGroup(event.target.value); setPair(undefined); }}>
                <option value="">All matching records</option>
                {groupFields.map(({ name, label }) => <option value={name} key={name}>{label}</option>)}
              </select>
            </label>
          </>
        )}
      </div>

      {categories && categories.length >= 2 && (
        <fieldset className="filters">
          <legend>Comparison</legend>
          <label><input type="checkbox" checked={Boolean(pair)} onChange={(event) => {
            setPair(event.target.checked ? [categories[0], categories[1]] : undefined);
            if (event.target.checked && Number(limit) < 2) setLimit('2');
          }} /> Compare two values</label>
          {pair && <div className="query-grid">
            {pair.map((value, i) => <label className="query-field" key={i}>
              <span>{i === 0 ? 'First' : 'Second'} {columns.get(group)!.label.toLowerCase()}</span>
              <select value={value} onChange={(event) => setPair(i === 0 ? [event.target.value, pair[1]] : [pair[0], event.target.value])}>
                {categories.map((option) => <option key={option} disabled={option === pair[1 - i]}>{option}</option>)}
              </select>
            </label>)}
          </div>}
        </fieldset>
      )}

      {!summary && (
        <details className="display-fields">
          <summary>Displayed columns <ChevronDown size={15} aria-hidden="true" /></summary>
          <div className="column-options">
            {manifest.columns.map(({ name, label }) => (
              <label key={name}>
                <input type="checkbox" checked={display.includes(name)} onChange={(event) => {
                  const checked = event.target.checked;
                  setDisplay((current) => checked ? [...current, name] : current.filter((field) => field !== name));
                }} />
                {label}
              </label>
            ))}
          </div>
        </details>
      )}

      <fieldset className="filters">
        <legend>Filters</legend>
        {filters.map((draft, index) => {
          const column = columns.get(draft.field)!;
          return (
            <div className="filter-row" key={draft.id} role="group" aria-label={`Filter ${index + 1}`}>
              <label className="query-field">
                <span>Field</span>
                <select value={draft.field} onChange={(event) => {
                  const field = event.target.value;
                  updateFilter(draft.id, { field, op: filterOperators(columns.get(field)!)[0], text: '' });
                }}>
                  {manifest.columns.map(({ name, label }) => <option key={name} value={name}>{label}</option>)}
                </select>
              </label>
              <label className="query-field">
                <span>Condition</span>
                <select value={draft.op} onChange={(event) => updateFilter(draft.id, {
                  op: event.target.value as FilterOperator, text: '',
                })}>
                  {filterOperators(column).map((op) => <option key={op} value={op}>{operatorLabels[op]}</option>)}
                </select>
              </label>
              <FilterValue draft={draft} column={column} onInput={(text) => updateFilter(draft.id, { text })} />
              <button type="button" className="icon-button remove-filter" aria-label={`Remove filter ${index + 1}`}
                onClick={() => setFilters((current) => current.filter(({ id }) => id !== draft.id))}>
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          );
        })}
        <button type="button" className="outline-button" disabled={filters.length >= maxFilters} onClick={() => {
          const newFilter = { id: nextId.current++, field: defaultFilter.name, op: filterOperators(defaultFilter)[0], text: '' };
          setFilters((current) => [...current, newFilter]);
        }}>
          <Plus size={16} aria-hidden="true" /> Add filter
        </button>
      </fieldset>

      <div className="query-grid sort-controls">
        <label className="query-field">
          <span>Sort by</span>
          <select value={sortField} onChange={(event) => setSort(event.target.value)}>
            <option value="">Default order</option>
            {sortOptions.map(({ name, label }) => <option key={name} value={name}>{label}</option>)}
          </select>
        </label>
        <label className="query-field">
          <span>Direction</span>
          <select value={direction} disabled={!sortField} onChange={(event) => setDirection(event.target.value as 'asc' | 'desc')}>
            <option value="asc">Ascending</option><option value="desc">Descending</option>
          </select>
        </label>
        <label className="query-field">
          <span>Maximum rows</span>
          <input type="number" min={categories && pair ? 2 : 1} max={maxRows} step={1} required value={limit} onChange={(event) => setLimit(event.target.value)} />
        </label>
      </div>
      {error && <p className="query-error" role="alert">{error}</p>}
      <button className="primary-button" type="submit"><Search size={16} aria-hidden="true" /> Run query</button>
    </form>
  );
}
