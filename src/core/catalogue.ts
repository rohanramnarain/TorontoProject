import MiniSearch from 'minisearch';
import type { DatasetManifest } from './manifest';

export function createCatalogue(manifests: DatasetManifest[]) {
  const byId = new Map(manifests.map((manifest) => [manifest.id, manifest]));
  const search = new MiniSearch({
    fields: ['title', 'description', 'tags', 'fields', 'values'],
    searchOptions: { boost: { title: 3, tags: 2 }, prefix: true, combineWith: 'AND' },
  });
  search.addAll(manifests.map(({ id, title, description, tags, columns }) => ({
    id, title, description, tags: tags.join(' '),
    fields: columns.flatMap(({ label, name, aliases }) => [label, name, ...(aliases ?? [])]).join(' '),
    values: columns.flatMap(({ values }) => values ?? []).join(' '),
  })));
  return {
    search(text: string) {
      const terms = text.trim();
      return terms ? search.search(terms).map(({ id }) => byId.get(id)!) : manifests;
    },
  };
}
