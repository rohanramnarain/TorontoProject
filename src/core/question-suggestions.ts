import type { DatasetManifest } from './manifest';
import { words } from './question-terms';

const filler = new Set([
  'a', 'an', 'are', 'can', 'could', 'do', 'does', 'for', 'have', 'how', 'in', 'is', 'list', 'many',
  'me', 'of', 'please', 'show', 'tell', 'the', 'there', 'what', 'which', 'with', 'you',
]);
const maxSuggestions = 5;

function suggestionText(value: string) {
  return words(value
    .replace(/\bfacilities\b/gi, 'facility')
    .replace(/\bmunicipalities\b/gi, 'municipality')
    .replace(/\bbeaches\b/gi, 'beach')
    .replace(/\b(?:restrooms?|bathrooms?)\b/gi, 'washroom')).trim();
}

export function suggestQuestions(examples: DatasetManifest['examples'], draft: string) {
  const text = suggestionText(draft);
  if (!text) return examples.slice(0, maxSuggestions);
  const tokens = text.split(' ');
  const content = tokens.filter((token) => !filler.has(token));
  const terms = [...new Set(content.length ? content : tokens)];
  const last = tokens.at(-1);

  return examples.flatMap((example) => {
    const phrase = suggestionText(example.question);
    const phraseWords = phrase.split(' ');
    const matches = terms.every((term) => phraseWords.some((word) => word === term ||
      (term === last && word.startsWith(term))));
    if (!matches) return [];
    const rank = phrase === text ? 0 : phrase.startsWith(text) ? 1 : phrase.includes(text) ? 2 : 3;
    return [{ example, rank, length: phraseWords.length }];
  }).sort((first, second) => first.rank - second.rank || first.length - second.length)
    .slice(0, maxSuggestions).map(({ example }) => example);
}
