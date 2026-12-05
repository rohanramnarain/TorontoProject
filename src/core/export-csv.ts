import type { Cell, QueryResult } from './query-result';

function csvCell(value: Cell): string {
  if (value == null) return '';
  if (typeof value !== 'string') return String(value);
  const formulaStart = /^[\s\u0000-\u001f\u200b\ufeff]*[=+\-@＝＋－＠]|^[\t\r\n]/u;
  const text = formulaStart.test(value) ? `'${value}` : value;
  return `"${text.replaceAll('"', '""')}"`;
}

export function resultCsv(result: Pick<QueryResult, 'columns' | 'rows'>) {
  const headings = result.columns.map(({ label, units }) => units ? `${label} (${units})` : label);
  return [headings, ...result.rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
