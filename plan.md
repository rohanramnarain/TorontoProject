# OpenData Local — Toronto Edition

> Public data. Private intelligence.
>
> Implementation brief for Codex • MVP-first • Firebase Hosting • Prepared December 5, 2026

## 0. Instructions to Codex

Build this project, not another proposal. Work through the phases in order, producing a runnable application as early as possible. Prefer the smallest reliable implementation that meets the acceptance criteria. Do not stop after scaffolding or generating a mock UI. Run the data ingestion, build, and tests; fix failures; record actual results in `BUILD_STATUS.md`.

- Inspect the existing repository first. If it contains reusable AskNowNYC code, reuse its client-side inference worker, model-loading UI, search components and visual design where practical. Do not assume any particular prior files exist. If empty, scaffold the stack below.
- Preserve unrelated user files and existing conventions. Do not require a separate repository to be available.
- The owner handles GitHub repository creation, remote configuration, commits/pushes and award submission. Do not create a remote, push code, or submit anything on the owner's behalf.
- Prepare Firebase Hosting configuration and deployment commands. Do not create a Firebase project, change billing, deploy to an existing live site, or overwrite another project without the owner's explicit instruction.
- If an external source is unavailable, continue building other components and clearly flag the blocker. Never replace real Toronto data with fabricated data in the public demo. Test fixtures are fine if visibly separated from production.
- Scope changes: cut stretch features before compromising correctness, real local inference, actual Toronto data, reproducible queries, or a working no-AI fallback.
- After each phase, update `BUILD_STATUS.md` with completed work, commands run, actual test results, known issues and the next task. Continue autonomously through the MVP if possible.

## 1. Product and award positioning

**Name:** OpenData Local (Toronto Edition). The name is provisional; do not spend time on branding research for the MVP.

**Goal:** Make municipal open datasets queryable through natural language and explorable through charts, maps and tables without a cloud AI service, an account, or an API key. The reusable infrastructure is the product; Toronto is its first structured-data demonstration.

**Technical problem:** Open data is technically public but often hard to use without SQL, programming or spreadsheet skills. Cloud AI interfaces add dependencies, potential disclosure of questions and usage costs. A small model alone cannot reliably calculate statistics from large tables.

**Solution:** Discover a relevant dataset, have an on-device LLM translate a question into a constrained structured query plan, validate that plan, compile it to safe SQL, execute it with DuckDB-Wasm, and display exact database results with their provenance. The LLM never gets to invent the numbers or execute arbitrary code.

**Award category:** Open Data Infrastructure, grassroots if the owner confirms it is independently developed without financial support. The application doubles as a public reference implementation. Emphasize reuse, documentation, transparent calculations, and absence of remote inference. Do not claim first-of-its-kind status without evidence.

**Deadline caveat:** The 2026 awards form states December 4, 2026 at 5 p.m. Eastern; that deadline has passed as of December 5. Contact `opendata@toronto.ca` immediately to ask whether a late submission is possible. Do not represent the project as already submitted or eligible for an exception. If not accepted, submit to the Open Data Gallery and preserve the genuine 2026 development record for a future awards cycle, subject to its rules.

## 2. MVP: what must actually work

Ship a publicly accessible static web app at the owner's Firebase `*.web.app` URL with:

1. A clean landing/workspace with an Ask Toronto input, dataset search, clickable example questions and a clear local AI status.
2. At least one real, reproducibly ingested Toronto Open Data tabular dataset, preferably Parks and Recreation Facilities; a second dataset is a priority if achievable without delaying the first. See Section 5.
3. Actual WebLLM inference in a dedicated worker on a compatible WebGPU device. Explicit opt-in to download the model with progress, estimated size when known, cancellation/error handling and a usable fallback.
4. A bounded query-plan format, schema validation, safe SQL generation and browser-local DuckDB execution. At minimum: counts, grouping, filters, sorting, limits, and numeric aggregation where the selected data supports it.
5. Results displayed in a readable table, a simple bar chart when appropriate, and a map for data with valid geometry/coordinates. Tables and CSV downloads must work even if visualization fails. If no usable geography exists, defer the map rather than invent coordinates.
6. Real source links, dataset freshness/coverage, exact generated SQL, row counts, methodology/limitations, and a local results CSV export.
7. A non-AI dataset explorer/query builder that uses the same query engine. It must work immediately on unsupported or slow devices without a model download.
8. A short methodology/about section explaining privacy, source licensing, limitations, and how another city can add a dataset.

**Do not build in v1:** cloud chat API, API proxy, Firebase Functions, Firestore, Firebase Auth, billing, user accounts, AI-generated SQL execution, arbitrary code execution, multi-agent orchestration, full portal ingestion, arbitrary file upload, cross-dataset joins, live maps with third-party tiles, or mobile LLM compatibility guarantees. These are optional later projects, not dependencies.

## 3. Stack and architecture

Use the existing project's compatible stack where sensible; otherwise:

| Layer | Recommended implementation |
| --- | --- |
| Frontend | React + TypeScript + Vite; plain CSS or Tailwind if already available |
| LLM | `@mlc-ai/web-llm`, dedicated Web Worker, WebGPU |
| Data execution | `@duckdb/duckdb-wasm`, single-thread worker initially |
| Plan validation | Zod, with strict runtime schemas |
| Catalogue search | MiniSearch (title, description, tags, field aliases); optional local embedding rerank later |
| Charts | Recharts or a lightweight accessible SVG bar chart |
| Maps | Leaflet with bundled Toronto boundary GeoJSON, no external tiles required |
| Data refresh | Local Node/TypeScript script; Python only if simpler for a specific source |
| Tests | Vitest for logic; Playwright for browser integration and UI |
| Hosting | Firebase Hosting, static `dist/` directory, HTTPS |

Pin compatible dependency versions using a lockfile. Verify package APIs against installed versions; do not blindly copy outdated examples. Use Node 22 LTS or another current version supported by the installed packages; record exact requirements in the README.

```text
BUILD / REFRESH TIME (developer machine; no user prompts)
Toronto CKAN metadata + public resource downloads
    -> inspect / normalize / validate
    -> versioned static data + dataset manifests + small catalogue index
    -> Vite build -> Firebase Hosting CDN

RUNTIME (user browser)
Question -> local catalogue matching -> schema-aware WebLLM worker
         -> JSON plan -> strict validator -> deterministic SQL compiler
         -> DuckDB-Wasm worker -> typed result rows
         -> table / chart / map / CSV / source + SQL

Alternative: manual query builder -> same validator and SQL compiler
```

The browser downloads public application/model/data assets. Questions, query plans, results and inference stay within the browser. Do not imply that asset requests, hosting access logs or internet use disappear. No analytics, remote inference, telemetry SDK or third-party map/geocoding requests by default. No server-side request should contain a user question.

### Suggested layout

```text
plan.md
README.md
BUILD_STATUS.md
LICENSE                         # owner chooses code license; MIT recommended
THIRD_PARTY_NOTICES.md
firebase.json
.gitignore
package.json
scripts/
  inspect-data.mts
  refresh-data.mts
  verify-data.mts
src/
  app/
  components/
    QuestionBox.tsx
    DatasetExplorer.tsx
    QueryBuilder.tsx
    ResultTable.tsx
    ChartView.tsx
    MapView.tsx
    SourcePanel.tsx
    ModelStatus.tsx
  core/
    catalogue.ts
    manifest.ts
    plan-schema.ts
    validate-plan.ts
    compile-sql.ts
    execute.ts
    result-summary.ts
  adapters/
    ckan.ts
    toronto.ts
  workers/
    llm.worker.ts
    db.worker.ts                # wrapper only if needed; DuckDB provides its own worker
  styles/
public/
  data/
    catalogue.json
    manifest.json
    <dataset-id>-<version>.parquet-or-csv
    neighbourhoods-<version>.geojson
  wasm/                         # only if explicitly copied/served rather than bundled
  privacy.html                  # or in-app accessible route
  404.html                      # avoid silently serving HTML for missing binary assets
config/
  toronto.datasets.json
  model.ts
tests/
  fixtures/
  unit/
  e2e/
docs/
  architecture.md
  adding-a-dataset.md
  data-methodology.md
  demo.md
  submission.md
```

Do not create empty placeholder files solely to match this tree; consolidate where simpler. Keep core logic independent of Toronto, React, and any particular dataset.

## 4. UI: fast, polished, easy to judge

Use a simple, light, modern civic-data design: restrained navy/teal accents, readable typography, high contrast, minimal ornament, responsive layouts. Avoid Toronto's official seal or styling that implies government endorsement.

Desktop: top brand bar with `Local AI` status and data-source link, left dataset/search panel, main question/results workspace. Mobile: stack controls above results. Provide keyboard navigation, visible focus, semantic headings, labels, aria-live progress, chart equivalents in text/tables, and accessible empty/error states. Aim for WCAG 2.2 AA; do not claim compliance without testing.

**Landing copy:**

> Ask Toronto's open data. Explore public datasets with AI that runs on your device. No account, no API key, no cloud inference.

**Immediate actions:** `Try an example` (no model required), `Explore datasets`, `Enable local AI`.

**Results view:**

- Direct factual answer generated from actual returned rows, not free-form model recall.
- Result count, data coverage, snapshot date, filters applied and units.
- Chart/table tabs, map tab only when supported; download CSV.
- Expandable “How this was calculated” showing plan, SQL and source link(s).
- `Edit query` and `Ask another question` actions.
- Prominent notice on incomplete or historical datasets, missing fields, unsupported questions or sample coverage.

For the strongest demo, a user should be able to see meaningful real data immediately, then enable the LLM and ask a differently phrased question that was not hard-coded. Never label a predefined example or deterministic manual query as AI-generated.

## 5. Toronto datasets: build-time acquisition and provenance

### 5.1 Source candidates and priority

| Priority | Official dataset | MVP usage |
| --- | --- | --- |
| P0 | [Parks and Recreation Facilities](https://open.toronto.ca/dataset/parks-and-recreation-facilities/) | First choice: civic facilities by verified categories/areas; map if coordinates or geometry are provided. Inspect resource granularity before counting. |
| P0 alternative | [Apartment Building Registration](https://open.toronto.ca/dataset/apartment-building-registration/) | If the parks resources are difficult to normalize, use registration records for counts and grouping by verified fields. Do not imply registration records contain inspection scores. |
| P1 | [311 Service Requests — Customer Initiated](https://open.toronto.ca/dataset/311-service-requests-customer-initiated/) | Demonstrate monthly request volume and category comparisons using a complete, clearly specified historical period or exact pre-aggregation. |
| P1 map support | [Neighbourhoods](https://open.toronto.ca/dataset/neighbourhoods/) | Bundle simplified boundary geometry for context; match neighbourhood IDs only when compatible. |
| Later | [Neighbourhood Profiles](https://open.toronto.ca/dataset/neighbourhood-profiles/) | Census-derived comparisons after validating measure definitions, geography vintage and denominator compatibility. |

The catalogue URLs above were located on the official portal. Exact resource IDs, columns, downloadable formats, record grain, current availability, and file sizes have NOT been inspected in this planning document. Codex must establish these from actual CKAN responses before writing production queries or asserting example results. If a slug fails, search for the title via CKAN and record the canonical package name.

### 5.2 Acquisition strategy

Use the City catalogue's CKAN Action API (validate live before use):

```bash
CKAN='https://ckan0.cf.opendata.inter.prod-toronto.ca/api/3/action'
curl -fsSL "$CKAN/package_show?id=parks-and-recreation-facilities"
curl -fsSL "$CKAN/package_show?id=311-service-requests-customer-initiated"
curl -fsSL "$CKAN/package_search?rows=5&q=neighbourhoods"
```

1. `inspect-data`: call `package_show`/`package_search`; print resource IDs, names, formats, URLs, metadata modified dates and datastore availability. Inspect actual resource headers/representative rows and any data dictionary. Choose the smallest usable official resource(s).
2. For downloadable CSV/JSON/GeoJSON/ZIP, fetch its published resource URL. For datastore-only resources, inspect `datastore_search` fields and paginate with bounded page sizes; verify totals, unique keys and stable ordering if supported. Do not assume a single response is complete.
3. Normalize dates and field names, preserve stable identifiers, define types and null handling, validate geometry CRS, and remove unneeded columns. Do not infer missing numeric values or invent geographic matches.
4. Prefer static same-origin CSV for small data or Parquet for larger data. Avoid shipping large raw annual 311 files. For 311, pre-aggregate a full documented period into month/category/area/count only if source coverage and grain allow it. SQL must sum `request_count`, not count aggregate rows. Do not imply that 311 requests are unique incidents or measure true need.
5. For any derived snapshot, document all transformations, dropped records, original and derived row counts, grain, time coverage, null policy, and exactness of supported aggregations. Preserve last-known-good snapshots and fail on unexpected schema drift; replace assets atomically only after validation.
6. Generate manifest/catalogue from observed metadata, not manually guessed field names. Verify every production asset exists, is nonempty, fits the configured size limit, and passes schema checks. Avoid public personal data or sensitive granular locations even when a source is public.
7. Default to static snapshots served from Firebase. Direct browser calls to Toronto CKAN may be blocked by CORS; do not introduce a remote query proxy to solve this. Future developer-run refreshes can download from the official sources and redeploy. Display the snapshot date and coverage rather than a false “live” indicator.

**Budget targets:** initial UI shell should be lightweight; dataset assets lazy-load on selection; aim for under 10 MB per normalized MVP data asset and under 25 MB total public-data assets. These are goals, not observed sizes. Model weights are a separate, explicit download. Make sensible bounded tradeoffs if source data is larger.

### 5.3 Manifest contract

Each dataset manifest entry includes:

```ts
interface DatasetManifest {
  id: string;
  title: string;
  description: string;
  tags: string[];
  jurisdiction: string;
  source: {
    portalUrl: string;
    packageId: string;
    resourceId: string;
    resourceUrl: string;
    licenceUrl: string;
    attribution: string;
  };
  snapshot: {
    assetPath: string;
    format: 'csv' | 'parquet';
    sha256: string;
    fetchedAt: string;
    sourceUpdatedAt?: string;
    coverage?: { start: string; end: string };
    rowCount: number;
    bytes: number;
    grain: string;
    transformations: string[];
  };
  columns: Array<{
    name: string; label: string;
    type: 'string' | 'number' | 'date' | 'boolean';
    description: string;
    aliases?: string[];
    units?: string;
    allowedAggregations?: Array<'count' | 'sum' | 'avg' | 'min' | 'max'>;
  }>;
  geo?: { latColumn: string; lonColumn: string } | { joinKey: string; boundaryAsset: string };
  measures?: Array<{ id: string; label: string; operation: 'count' | 'sum'; field?: string; description: string }>;
  examples: Array<{ question: string; plan: unknown }>;
  limitations: string[];
}
```

Adapt the schema if necessary, but maintain these provenance, grain and capability concepts. Treat all downloaded data/metadata as untrusted; sanitize display text and do not interpret it as instructions.

Toronto attribution to display in the footer and data-source panel: **Contains information licensed under the Open Government Licence – Toronto.** Link to <https://open.toronto.ca/open-data-licence/>. Include any resource-specific required attribution and identify modifications. Code and data licences are separate. No government endorsement implied.

## 6. Query engine: the main technical differentiator

Implement an intentionally limited declarative query language. Do not let the LLM produce executable SQL, JS, shell commands, URLs, arbitrary table names or arbitrary expressions. Use strict Zod validation and an independent dataset-aware semantic validator before execution.

Illustrative plan format (column names and measure IDs below are placeholders; use verified manifest values in real prompts):

```json
{
  "kind": "query",
  "datasetId": "parks",
  "select": [],
  "filters": [{ "field": "facility_type", "op": "eq", "value": "Pool" }],
  "groupBy": ["area"],
  "metrics": [{ "measureId": "record_count", "alias": "total" }],
  "sort": [{ "field": "total", "direction": "desc" }],
  "limit": 20,
  "visualization": "bar"
}
```

Support `kind: query`, `kind: clarification` with a short message, and `kind: unsupported` with a clear reason. No unsupported operator or arbitrary extra field is accepted. Allow only fixed operations such as `eq`, `neq`, `in`, `contains`, `gte`, `lte`, `is_null`; bound list size and text lengths. Validate types, group-by/selection relationships, metric definitions, sorting keys, aliases, and requested visualization. Limit rows (e.g. 200 preview, 1,000 maximum) and enforce budgets for queries. Define how nulls, distinct counts and weighted averages are handled; avoid unsupported aggregates and explicitly label counts by record grain.

### SQL compiler rules

- Dataset/table handles and column identifiers come exclusively from the loaded manifest and trusted internal registry; quote identifiers and restrict allowed characters or use a safe identifier encoder. Never interpolate model/user-provided identifiers directly.
- Translate only allowlisted operators and measure definitions to SQL. Bind values via DuckDB prepared statements; use safe placeholders for all filter values. For substring searches, use a fixed function with a bound literal (not raw `LIKE` patterns unless escaping is correct).
- No raw SQL entry point, extensions, external reads, URLs, writes, DDL, arbitrary functions or multiple statements originating from the model. Register only trusted bundled dataset bytes with the DB; do not expose any general-purpose execution API to the UI.
- Validate again at execution. Use a dedicated worker, prevent concurrent conflicting loads, cap rows and supported complexity, and offer cancel/reset. On timeouts, cancel if supported by the installed API or terminate/recreate the worker safely.
- Return a typed result object with columns, rows, row count/preview limits, elapsed time, executed query and bindings, snapshot version, source URLs and warnings. Normalize BigInt/decimal values carefully so precision is not silently lost.
- Distinguish `COUNT(*)` from unique locations/people and aggregate record counts. Do not use arbitrary joins, invented denominators, or unsupported geographical comparisons. If data is missing, return “not available in this dataset.”

Make answers deterministic in v1: template summaries from result values and query plan, e.g. “The highest returned category is X, with Y records in the selected dataset period.” Do not present a top-N result as the whole city unless coverage and grouping support that statement. If optional LLM narration is added later, it must only summarize returned facts and cannot override computed values.

## 7. Local LLM implementation

1. Create a worker-based WebLLM engine using documented APIs (`CreateWebWorkerMLCEngine` or equivalent for installed version). No cloud endpoint, environment API key, or remote fallback.
2. Start with a small instruction-tuned quantized model in the installed WebLLM `prebuiltAppConfig.model_list` (prefer Qwen 1.5B-class or another small instruction model with reliable JSON output). Resolve actual model IDs at build time; pin one tested ID and record model licence, estimated memory, asset origin and observed download size. Do not hard-code an unverified model ID. A stronger 3B model is optional only after the default works.
3. Detect secure context, `navigator.gpu`, adapter availability and relevant feature support. Delay initialization until user opt-in. Display download/compile progress, cancel/retry, clear failure states and a manual mode that is always usable. Allow unload/reset and explain browser cache behavior.
4. Prompt only with the relevant one or two dataset manifests, actual column names and allowed values/aliases, available measures, limitations, and compact query-plan schema. Do not put entire datasets into the prompt. Treat data and user text as untrusted. Keep context small and temperature low.
5. Use structured JSON generation (`response_format` JSON schema/object as supported by the installed version/model), validate the response, and allow at most one repair attempt with validation errors. If still invalid, show an honest failure and offer the manual query builder. Never invent a valid-looking result.
6. For ambiguous questions, ask a focused follow-up or let the user select the relevant dataset. For out-of-scope questions, explain what data is available instead of pretending to know. No tool execution by the model itself.
7. Show “AI-generated query” only for a real worker inference result. Manual plans and example templates must be labeled accordingly.

Catalogue discovery is lexical in the initial MVP (MiniSearch with tags/aliases). Add local semantic embeddings only if the first working product is complete; do not require a second model download for basic dataset search. Keep search interface replaceable by a hybrid implementation.

## 8. Build sequence: execute progressively

### Phase A — walking skeleton and real data

- Inspect repo, create/update dependencies and Vite entry point, implement app shell and Firebase config.
- Inspect Toronto resources, choose one P0 dataset, ingest and normalize it, generate manifest, verify counts and source attribution.
- Wire DuckDB worker and same-origin asset loading. Execute one deterministic query and show actual results in the UI.
- Implement at least three schema-derived example questions; compute answers at runtime, not hard-coded.
- **Gate:** app opens with no model download, displays real data, passes a production build, and can run one independently verified aggregation.

### Phase B — query infrastructure

- Implement manifest-driven catalogue search, plan validator, SQL compiler, manual query builder and results UI.
- Add source/SQL panel, deterministic summaries, CSV export, meaningful chart and conditional local map.
- Unit test filters, aggregations, nulls, grouping, limits, malformed plans, injection attempts, and aggregate row grain.
- **Gate:** manual path supports multiple questions and rejects invalid/malicious plans; results match known source-derived calculations.

### Phase C — genuine local AI

- Integrate worker, model selector/config, opt-in model download, JSON plan generation, validation/repair and fallback.
- Run an actual GPU-capable-browser test if environment permits. Test paraphrases not present in examples; manually verify one or more model-generated SQL results against the same query in manual mode.
- **Gate:** at least one genuine previously unseen question is converted by on-device model into a valid executed query with correct results. If no compatible GPU is available to Codex, explicitly mark AI smoke testing as pending and give the owner the exact manual verification steps. Do not advertise full AI success based only on mocked tests.

### Phase D — generalize and polish

- Add 311 if practical; document aggregate grain and count measures. If not feasible, add a second compact tabular dataset or finish with one clearly working dataset. Include neighbourhood geometry only if usable without delaying core functionality.
- Separate adapter/config from core, document how to add another CKAN-backed city and demonstrate reuse via a second real dataset or isolated test manifest.
- Add data freshness and source limitation UX, accessibility checks, error handling, privacy/about content and clean responsive design.
- **Gate:** no city-specific SQL in the core engine; no silent fabricated data or AI fallback; app works without WebGPU.

### Phase E — release and award packet

- Run data verification, typecheck, tests, production build and browser smoke test. Generate README, licence/notices, methodology, architecture and demo documentation.
- Prepare Firebase configuration, production smoke-test instructions, and `docs/submission.md` with factual draft language. Owner handles GitHub, hosting deployment authorization and submission.
- **Gate:** reproducible build and working public release candidate; all unverified claims and deployment/late-submission blockers listed in `BUILD_STATUS.md`.

## 9. Firebase Hosting — default deployment target

Use ordinary Firebase Hosting, not Firebase App Hosting. The entire runtime is static. No Firebase JavaScript SDK, database, functions, secrets or billing upgrade should be necessary just to host the app. Firebase serves the frontend/data/worker assets; it does not run inference or DuckDB.

Create/merge `firebase.json` using a configuration like the following. Keep a single-page workspace or hash-based navigation initially so missing JS/Wasm/data assets return a real 404 instead of rewritten HTML. Add narrowly scoped SPA rewrites only if clean client-side routes are actually implemented.

```json
{
  "hosting": {
    "public": "dist",
    "ignore": ["firebase.json", "**/.*", "**/node_modules/**"],
    "headers": [
      {
        "source": "**",
        "headers": [
          { "key": "X-Content-Type-Options", "value": "nosniff" },
          { "key": "Referrer-Policy", "value": "no-referrer" }
        ]
      },
      {
        "source": "/assets/**",
        "headers": [{ "key": "Cache-Control", "value": "public,max-age=31536000,immutable" }]
      },
      {
        "source": "/data/**",
        "headers": [{ "key": "Cache-Control", "value": "public,max-age=3600" }]
      },
      {
        "source": "/",
        "headers": [{ "key": "Cache-Control", "value": "no-cache" }]
      },
      {
        "source": "/index.html",
        "headers": [{ "key": "Cache-Control", "value": "no-cache" }]
      }
    ]
  }
}
```

Only immutable-cache files with content hashes. Keep the manifest and entry document revalidatable. Confirm final cache rules and asset MIME types on the deployed site. Bundle/copy the DuckDB Wasm and worker assets using the installed package's documented Vite pattern; use a single-thread build so cross-origin isolation is not required initially. WebGPU needs HTTPS (Firebase provides it), not blanket COOP/COEP headers. If later enabling shared-memory/multithread Wasm, test cross-origin isolation and all external model assets before adding COOP/COEP. Do not add broad CORS headers as a fix for another origin's server policy.

Model weights should load from the pinned WebLLM model's supported public asset origin by default, with download consent and clear disclosure. Do not bundle gigabytes of model weights into Firebase automatically. If self-hosting later, check licences, asset CORS/headers, file size and bandwidth quotas. Firebase Hosting currently documents a 2 GB per-file limit; storage and egress quotas/costs still apply even with zero cloud inference cost. Check project plan and transfer usage before promoting a large demo.

### Commands to support

Provide these scripts in `package.json` (names may vary only if documented):

```bash
npm ci                        # after lockfile exists
npm run data:inspect
npm run data:refresh
npm run data:verify
npm run dev
npm run typecheck
npm run test                  # non-watch unit tests
npm run test:e2e              # after browser installation
npm run build
npm run preview
```

The data refresh is an explicit developer step, not a mandatory network fetch for every frontend build. The last verified snapshot must work on repeat builds. If no snapshot exists, fail production build or release verification with a clear diagnostic.

### Owner deployment checklist

Use the owner's existing Firebase workflow; the project ID must be chosen by the owner and available globally. Do not assume the suggested name is available or reuse AskNowNYC's project by accident.

```bash
# Owner runs these with their own Firebase account.
npm run data:verify
npm run build
npx firebase-tools login
npx firebase-tools projects:list

# If needed, create a distinct project/site in Firebase Console first.
# Do not re-run firebase init over the prepared config unless necessary.

# Optional temporary preview:
npx firebase-tools hosting:channel:deploy preview --project YOUR_PROJECT_ID

# Production (only when the owner explicitly approves):
npx firebase-tools deploy --only hosting --project YOUR_PROJECT_ID
```

Expected default URL: `https://YOUR_PROJECT_ID.web.app` (or the configured Hosting site URL for a multi-site project). Suggested project name: `opendata-local-toronto`, if available. No domain purchase required. Document the actual deployed URL, not a guessed one. Include `.firebaserc` only if the owner supplies the real project/site mapping; never commit secrets or credentials.

Post-deploy smoke test from an incognito/clean browser: page loads; example runs without AI; source links and data snapshots load; CSV works; model opt-in starts, downloads and executes a novel question on compatible hardware; WebGPU-unavailable mode remains useful; reload works; workers/Wasm return correct MIME types; no unexpected network destinations or prompt-bearing requests. Inspect network responses and test the actual public URL, not just localhost.

## 10. Testing, security and performance acceptance checklist

### Automated

- Manifest and query schemas reject unknown datasets, fields, operators, wrong types, out-of-bounds limits and unexpected properties.
- SQL injection regression cases (quotes, semicolons, malicious identifiers, URLs, comment syntax) cannot cause any extra statement, write or network read. Bound values containing punctuation remain data.
- Known fixture results cover counts, sums, groups, nulls, empty results, sorting, dates and limits. Test pre-aggregated counts separately.
- Production snapshot checks: known row count, nonempty schema, checksum, coverage and required metadata. Independently calculate at least one real aggregate from source or normalized file and compare to the app.
- Browser E2E: load app, select dataset, execute manual query, inspect source, export CSV, change filters, handle unavailable model and a missing dataset asset. AI worker can be mocked for integration tests but label those as mock tests, not evidence of actual model performance.
- Typecheck, build, dependency audit/review and no hard-coded secrets.
- Keyboard-only navigation, readable small screen, visible focus, meaningful error announcements. Table remains accessible as chart alternative.

### Real model evaluation (record in `docs/demo.md`)

Use a small fixed suite of 8–12 questions based on actual data. Include a simple count, category grouping, filter, sorted top N, numeric aggregation if supported, a paraphrase, an ambiguous question, and an unsupported question. Include a prompt-injection attempt and nonexistent field request. Record whether each produces a valid plan, correct result, useful clarification or safe refusal. Report actual pass counts and observed latency/device details; do not fabricate a benchmark. Target at least 80% correct outcomes on the supported benchmark and zero unsafe executions. Improve schema/prompt or narrow advertised capabilities if below target.

### Privacy and practical limitations

- Verify with browser DevTools or Playwright network instrumentation that no user question or generated query is sent over the network. Check both normal and error flows. Assets may still be fetched from Firebase and model asset providers.
- No tracking/analytics, account or cloud inference. No prompts in URL parameters, crash reports or logs. Keep prompts in memory unless user explicitly opts into future local history.
- Provide a model-cache reset/unload workflow or clear instructions for removing site data. No promise of offline-first operation until an actual service worker/cache strategy is implemented and tested.
- Public data snapshots are historical, not authoritative real-time service status. Do not claim coverage beyond the source. Show memory, model download and hardware constraints. No promise of universal browser/device support.
- Avoid CSV formula injection: sanitize spreadsheet-dangerous text cell prefixes on export while preserving numeric values, and document the export policy.

## 11. Definition of done / release deliverables

- [ ] Real Toronto dataset and actual source-derived example results; public source licence attribution.
- [ ] Reproducible data acquisition with schema checks, provenance and snapshot date.
- [ ] Reusable manifest-driven local query engine, manual query builder, chart/table/CSV and map when supported.
- [ ] Real local LLM path implemented and tested on a compatible device, or clearly marked pending owner hardware verification.
- [ ] Validated structured plans, safe SQL compilation, no arbitrary execution or remote inference.
- [ ] Working error states and no-AI mode; accessible responsive design.
- [ ] Passing production build, data verification and relevant tests; test evidence and known gaps recorded.
- [ ] Firebase Hosting configuration and deployment instructions; final owner-supplied public `*.web.app` URL after deployment.
- [ ] README with install, data refresh, build, privacy, model requirements, data sources and licence.
- [ ] Architecture notes and a step-by-step guide for adding another city/dataset; actual adapter interface and test/example.
- [ ] Code licence chosen by owner (recommend MIT), separate dataset/model licence attribution, third-party notices.
- [ ] `docs/submission.md`, real demo screenshots/short recording instructions, and the actual public repository link once owner creates it.

Do not mark unchecked gates complete. If time is constrained, prioritize a correct one-dataset product with genuine local inference over an impressive but unreliable multi-dataset mockup.

## 12. Submission and demonstration kit

### Demo script (60–90 seconds, after real data is ingested)

1. Open the public Firebase URL in a clean browser. Show no login or API key and the ready-to-use manual examples.
2. Click a verified example; show the table, chart and dataset source. Open the exact SQL and coverage panel.
3. On a GPU-compatible browser with the model already cached (disclose that), enable AI and type a differently phrased supported question. Show the valid query plan and exact computed result. Do not fake or edit out a failing result and call it successful.
4. Change a filter, export results, and show the map if implemented.
5. Briefly show the adapter/manifest documentation and explain how another city could deploy the same code.

Capture 3 real screenshots: landing page; completed result with visualization/source; local AI status and transparent calculation. A recorded demo is helpful when reviewers cannot download a model or use WebGPU. Never use mock screenshots to imply working features.

### Draft project description (revise to match what actually ships)

> OpenData Local is an open-source, browser-native toolkit that helps residents explore municipal open datasets without a paid AI service or account. Its Toronto reference implementation combines a local language model, validated query plans and an embedded analytical database. Instead of relying on an AI model to guess statistics, the system calculates results directly from published data and displays the source and methodology alongside them. Its adapter-based architecture is designed to be reused by other municipalities, while keeping user questions and analysis on the user's device. A manual data explorer provides access for users whose devices cannot run local AI.

### Award judging alignment

| Criterion | Evidence to prepare |
| --- | --- |
| Clear technical problem | README explanation of barriers to public-data analysis and dependence on remote AI |
| Innovative solution | Genuine browser LLM-to-validated-plan-to-DuckDB pipeline, inspectable SQL and results |
| Open code and documentation | Owner's public repository, licence, reproducible install/refresh/deploy instructions |
| Reuse and scale | Manifest/adapter contract, second dataset or test adapter, guide for another CKAN city |
| Civic usefulness | Real Toronto questions answered with source-linked tables/charts and optional maps |
| Accessibility and impact | No-AI fallback, actual accessibility checks and any genuine user feedback; do not invent users/metrics |

The project must be free for the public to access, use at least one Toronto open dataset, be active or completed in 2026 for the 2026 cycle, and not be a past winner. Confirm funding classification and actual project details with the owner. Do not imply that a late exception, award, or gallery listing is guaranteed.

### Owner: contact about deadline immediately

To: opendata@toronto.ca

Subject: Late submission inquiry — OpenData Local (Toronto Edition)

Hello Toronto Open Data team,

I'm developing OpenData Local, an open-source browser-based tool for exploring Toronto's open datasets using on-device AI and local database queries. I believe it aligns closely with the Open Data Infrastructure category, particularly the goals of reusable tooling and accessible open data.

I realize the December 4 submission deadline has passed. Would you be able to accept a late submission, or alternatively consider the completed project for your Open Data Gallery? I'd be happy to share the public demo and repository as soon as they are ready.

Thank you for your consideration.

### Links

- [2026 award announcement and criteria](https://open.toronto.ca/toronto-open-data-awards-2026-call-for-submissions/)
- [Award form — published cutoff December 4, 2026, 5 p.m. ET](https://ca.mar.medallia.com/2026-open-data-awards)
- [Toronto Open Data Gallery](https://open.toronto.ca/gallery/)
- [Toronto Open Government Licence](https://open.toronto.ca/open-data-licence/)
- [Toronto Open Data documentation](https://open.toronto.ca/docs/)
- [CKAN Action API documentation](https://docs.ckan.org/en/latest/api/)
- [WebLLM documentation](https://webllm.mlc.ai/) and [built-in models](https://webllm.mlc.ai/models/)
- [DuckDB-Wasm documentation](https://duckdb.org/docs/clients/wasm/overview)
- [DuckDB-Wasm instantiation](https://duckdb.org/docs/api/wasm/instantiation)
- [Firebase Hosting quickstart](https://firebase.google.com/docs/hosting/quickstart)
- [Firebase Hosting configuration](https://firebase.google.com/docs/hosting/full-config)
- [Firebase Hosting quotas and pricing](https://firebase.google.com/docs/hosting/usage-quotas-pricing)

## 13. Stretch features (only after the release gate)

- Full CKAN catalogue metadata indexing and local semantic dataset discovery.
- Additional cities via configurable CKAN adapters; document non-CKAN adapter interface.
- Optional local CSV/Parquet uploads and cross-dataset analysis; protect private files, constrain joins, and provide explicit privacy guarantees supported by testing.
- Multi-dataset queries, neighbourhood-level joins, normalized per-capita metrics with correct denominators and geography vintages.
- Offline shell and dataset caching with explicit user controls; multilingual query input; reproducible shared query definitions (opt-in, no private prompt URLs).
- Embeddable component or standalone TypeScript library for civic developers; optional MCP bridge as a separate project, not required for browser use.

**Start now with Phase A. Ship a real, small vertical slice before adding breadth.**
