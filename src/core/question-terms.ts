export function words(value: string) {
  const normalized = value.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '').match(/[a-z0-9]+/g) ?? [];
  return ` ${normalized.map((word) => {
    const singular = word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word;
    return singular === 'center' ? 'centre' : singular;
  }).join(' ')} `;
}

// Replace full names before short aliases so "North York" and "table tennis" each match once.
export function recognizeItems(questionWords: string, values: string[], shortCourts = false) {
  const aliases = values.flatMap((value, index) => {
    const phrases = value.includes('/') ? [value, ...value.split('/')] : [value];
    if (shortCourts && /^\w+ Court$/.test(value)) phrases.push(value.split(' ')[0]);
    return phrases.map((phrase) => ({ term: words(phrase), index }));
  }).sort((a, b) => b.term.length - a.term.length);
  let marked = questionWords;
  for (const { term, index } of aliases) marked = marked.replaceAll(term, ` @${index} `);
  const named = [...new Set([...marked.matchAll(/@(\d+)/g)].map((match) => values[Number(match[1])]))];
  return { marked, named };
}
