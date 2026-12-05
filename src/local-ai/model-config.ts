import { prebuiltAppConfig, type AppConfig } from '@mlc-ai/web-llm';
import { localModel } from './model.ts';

const entry = prebuiltAppConfig.model_list.find(({ model_id }) => model_id === localModel.id);
const libraryPrefix = 'https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/';
if (entry?.model !== localModel.repository || !entry.model_lib.startsWith(`${libraryPrefix}main/`)) {
  throw new Error('The pinned local model no longer matches the installed WebLLM registry.');
}

export const appConfig: AppConfig = {
  cacheBackend: 'cache',
  model_list: [{
    ...entry,
    model: `${localModel.repository}/resolve/${localModel.revision}/`,
    model_lib: entry.model_lib.replace(`${libraryPrefix}main/`, `${libraryPrefix}${localModel.libraryRevision}/`),
    integrity: { model_lib: localModel.librarySha256 },
    required_features: ['shader-f16'],
  }],
};
