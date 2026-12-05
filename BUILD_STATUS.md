# OpenData Local build status

## Phase C · Opt-in local AI

December 5, 2026. Phase C passed. **Enable local AI** starts the pinned Qwen3 1.7B model in a dedicated WebLLM worker. It shows setup progress, supports cancellation and retry, and offers model unload and cache removal. Examples and manual queries work before consent and when WebGPU is unavailable.

### Model and execution

- WebLLM `0.2.89` loads `Qwen3-1.7B-q4f16_1-MLC` from a pinned Hugging Face revision and checks the integrity of the pinned WebGPU library. This model needs WebGPU with `shader-f16` and has an estimated GPU memory requirement of about 2 GB. The model is Apache 2.0 licensed. [Model files](https://huggingface.co/mlc-ai/Qwen3-1.7B-q4f16_1-MLC/tree/80b3abcec6c3b3f5355dc0cc99cc4fb578f192bc) · [Base model licence](https://huggingface.co/Qwen/Qwen3-1.7B/blob/main/LICENSE)
- The browser translates supported questions to bounded JSON and validates the plan against the active manifest. One repair is allowed. Only a validated plan can reach DuckDB-Wasm, which calculates the answer and exposes the exact SQL, bindings and source. A scope check handles clear missing referents and requests for unavailable hours or statistics.
- Earlier model and grammar revisions generated incorrect plans or stalled in repeat use. The shipped version restricts filters to grounded values and refreshes the worker from browser cache after six submissions. The final run completed the repeated-question sequence.

### Real WebGPU benchmark

Chrome `158.0.8127.108` on an Apple M4 with 16 GB of unified memory passed **12 of 12 cases**. All eight model-generated queries matched independently calculated Toronto CSV results. The model declined one unrelated request, and the scope check handled three other cases. Those four cases ran no SQL. The new pickleball question returned **104 park records**, which matched both the original CSV calculation and the same query reopened in the manual builder.

The cold model setup transferred 986,618,902 bytes and took 51.3 seconds. The final cached setup took 2.45 seconds and transferred zero model bytes. Supported queries took 3.9 to 6.4 seconds end to end on that device. During the final run, the browser made one same-origin GET with an empty query string and body, and no requests to the model providers. The benchmark also verified unloading and removal of cached model files. [Evaluation cases and reproduction](docs/demo.md)

### Build and browser checks

| Check | Observed result |
| --- | --- |
| `npm ci --no-fund` | Clean install from the updated lockfile. npm audit reported zero vulnerabilities. |
| `npm run build` | Passed snapshot verification, pinned model registry verification, TypeScript and the static production build. Existing nonfatal Zod comment warnings remain. |
| `npm test` | 32 tests passed, including plan validation, grounded filters, bounded repair and the manual query engine. |
| `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` | 10 ordinary browser checks passed. The opt-in GPU run was executed separately. |
| `PLAYWRIGHT_CHANNEL=chrome npm run test:ai` | Passed the 12-case real GPU evaluation, manual cross-check, privacy checks, worker refresh and cache removal. |
| Firebase Hosting emulator | A local demo project served the model worker as JavaScript with immutable caching, returned a 404 for a missing worker, and rendered desktop and mobile views before any worker download. |

Hardware and timing observations cover the tested Chrome and Apple M4 configuration. Deployment and public-site verification remain owner-authorized release work.

## Phase B · Manual query workspace

December 5, 2026. Phase B passed. The workspace now offers dataset search, a manual query builder, inspectable calculations, CSV exports, a chart for grouped results and a local map for individual results with valid coordinates. The examples and query builder use the same schema, validator and DuckDB-Wasm execution path.

### Data and numerical checks

- `npm run data:inspect`, `npm run data:refresh` and `npm run data:verify` passed for the Toronto CKAN sources. The facility snapshot remains 1,805 rows and 218,013 bytes, with its Phase A SHA-256 unchanged.
- The map uses 158 official neighbourhood features from resource `0719053b-28b7-48ea-b863-068823a93aaa`, updated November 24, 2026. The bundled layer drops feature properties and rounds WGS 84 coordinates to five decimal places. It is 982,301 bytes with SHA-256 `442e942c83dc7b09c3a070385c6e6fc26b5a5e083fe1add8e50d304c8ab390c8`. It provides geographic context for asset points. [Toronto Neighbourhoods](https://open.toronto.ca/dataset/neighbourhoods/)
- An independent calculation from the original City CSV found 842 park records listing a playground and 85 listing a dog off-leash area. Browser tests confirmed those totals and the ordering and limits of the returned previews.

### Build and browser checks

| Check | Observed result |
| --- | --- |
| `npm ci --no-fund` | Clean installation from the updated lockfile. npm audit reported zero vulnerabilities. |
| `npm run data:verify` and `npm run build` | Passed, including the TypeScript check. The build reported the same nonfatal Zod comment warnings as Phase A. |
| `npm test` | 25 checks passed, including schema rejection, bound literal text, dates, nulls, ordering, limits, CSV escaping and exact counts and sums on test-only data. |
| `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` | 7 checks passed, covering the three examples, manual filter and sort, SQL and bindings, CSV content, chart and map views, recovery, cancellation and narrow-screen keyboard navigation. The manual and map test passed with WebGPU disabled and recorded only same-origin requests. |
| Firebase Hosting emulator | Passed in a local demo project. Confirmed `application/geo+json` and `application/wasm`, expected cache headers, 404s for missing assets, and desktop and mobile rendering. |

One final emulator run timed out waiting for the first result. A fresh emulator run of the same build passed, with successful responses for the app, worker, Wasm and both data assets. Cold-load performance on the live Firebase CDN remains unverified.

The current Toronto resource supports exact facility record counts and grouping by facility type. The broader query engine supports declared numeric measures, and test-only data verifies that a pre-aggregated request total uses a sum over bucket records. Results show the full match count and return up to 200 rows. CSV, charts and maps use the returned rows. The neighbourhood layer loads when the map is opened.

Firebase Hosting was verified locally. Project selection and live deployment await the owner’s authorization.

## Phase A · Toronto data and browser queries

December 5, 2026. Phase A passed. This milestone delivers a one-dataset workspace with three working examples. The first result opens automatically. All three use bound parameters where needed and run against the same local DuckDB-Wasm worker. The interface shows provenance, snapshot dates and coverage limitations.

### Data verification

- `npm run data:inspect` identified the City’s WGS 84 CSV, resource `61691590-4c3f-42d3-94c5-443ad3856f64`, last modified December 1, 2026. Its size and record count matched CKAN metadata. [City dataset](https://open.toronto.ca/dataset/parks-and-recreation-facilities/)
- `npm run data:refresh` retained all 1,805 facility asset records. It published `public/data/toronto-parks-27ff9c428873.csv` at 218,013 bytes, along with `public/data/manifest.json`. Every source row has a unique `ASSET_ID` and a valid WGS 84 point. The CSV uses one row per asset, with 643 blank amenity lists carried through as null.
- `npm run data:verify` passed with SHA-256 `27ff9c4288730c4638d94a6f9afe2dcfac82da995d8601b1927f12e4269ea6b5`.
- An independent Python calculation on the original City CSV found 1,519 Park, 280 Community Centre and 6 Civic Centre records. It found 85 park records with the exact `Dog Off-Leash Area` amenity. The browser results matched, including the first 20 off-leash results by facility name.

### Build and browser checks

| Check | Observed result |
| --- | --- |
| `npm ci --no-fund` | Clean installation with Node 22.20.0 and npm 10.9.3. npm audit reported zero vulnerabilities. |
| `npm run typecheck` | Passed. |
| `npm test` | 3 Vitest tests passed for bound values, manifest field checks and preview limits. |
| `npm run build` | Passed. The generated `dist/` includes the snapshot, app, DuckDB worker and Wasm. Rollup reported nonfatal comment warnings in Zod. |
| `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` | 3 Playwright tests passed in headless Chrome. Covered all examples, the source link, same-origin requests, recovery after a missing snapshot and keyboard activation at 375 px. |

The first browser run found a quoted facility name that DuckDB’s default escape handling rejected. The CSV loader now explicitly reads doubled quotes. The single-threaded exception-handling Wasm bundle reports errors from DuckDB directly. Its module is 34.2 MB before compression and 7.7 MB in Vite’s gzip estimate. Hosted transfer size and cold-load performance remain to be measured on Firebase.

### Firebase Hosting

- `firebase.json` targets `dist/` and `public/404.html` provides the missing-page response. The root and manifest revalidate, and versioned assets use immutable caching.
- `firebase emulators:exec --only hosting --project demo-opendata-local` passed a local smoke script. It confirmed MIME and cache headers for the app, manifest, CSV, worker and Wasm, returned 404s for missing binary and data assets, and rendered the default result in desktop and mobile Chrome.
- The README contains the owner’s deployment command. A project ID, live-site verification and deployment await the owner’s authorization.

## Remaining phases

The project’s code licence is MIT. The Toronto datasets and the model use their respective licences. [Project licence](LICENSE)

| Phase | Next deliverable |
| --- | --- |
| D | Assess a second Toronto dataset, improve accessibility coverage and document adding another city. |
| E | Complete release verification and documentation, and prepare the owner’s demo and submission materials. |
