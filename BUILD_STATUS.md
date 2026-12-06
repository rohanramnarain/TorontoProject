# OpenData Local build status

## Full 46-case suite on production

December 6, 2026. The full Qwen WebGPU suite passed all 46 cases on the live site after the cricket-pitch release. The suite’s Etobicoke water-fountain question returned no match. A separate Chrome check asked “Which parks in North York have drinking fountains?” after a successful park count. The app displayed “No matching saved question.” and cleared the previous result. [Live OpenData Local](https://opendata-local-toronto.web.app/)

## Cricket-pitch fix on production

December 6, 2026. Firebase Hosting promoted the verified cricket-pitch fix to production. Qwen selected the saved Scarborough cricket-pitch list for “Which Scarborough parks have cricket pitches?” All nine names and addresses matched the verified Toronto CSV, starting with Ashtonbee Reservoir Park at 21 Ashtonbee Rd. All six plural-amenity checks passed on production. [Live OpenData Local](https://opendata-local-toronto.web.app/)

## Production Qwen suite

December 6, 2026. The full WebGPU browser suite passed all 44 cases on production. Ten cases verified Qwen’s saved-question match and the result against an independent calculation from Toronto’s CSV. The rest covered direct queries and expected clarifications or no-match responses. While answering, Chrome made three same-origin GETs, each without a body or query string. [Live OpenData Local](https://opendata-local-toronto.web.app/)

Five of six additional plural-amenity questions matched the saved title, area and amenity filters on production. Scarborough returned one park with a beach, North York returned 60 with either court, York returned five with both a playground and a washroom, and Etobicoke returned one with a firepit and six with a picnic site. Every name and address in the lists matched the verified CSV.

Before the cricket-pitch fix, “Which Scarborough parks have cricket pitches?” picked the general Scarborough list on production. The preview maps the plural to the City’s `Cricket Pitch Field` label and declines explicit amenity requests when it cannot find a matching filter. All six supplemental questions passed on that preview, including the nine Scarborough cricket parks. The expanded WebGPU suite passed all 46 cases, and the build and 105 unit tests passed. [Firebase preview](https://opendata-local-toronto--follow-up-questions-6i9s7e9v.web.app)

## Beach fix on production

December 6, 2026. Firebase Hosting promoted the verified beach fix to production. The live homepage and entry assets matched the corrected preview. With Qwen enabled, submitting “Show me which Old Toronto parks have beaches” with Enter selected the saved beach list. All 13 names and addresses matched the verified Toronto CSV, starting with Balmy Beach Park at 1 Beech Ave. All six live paraphrase checks passed. [Live OpenData Local](https://opendata-local-toronto.web.app/)

## Live Qwen paraphrase checks

December 6, 2026. A fresh Chrome profile enabled Qwen on production and submitted six original phrasings with Enter. Five selected the correct saved question and matched the verified Toronto CSV, including two East York parks with both court types, six East York outdoor ping pong names and addresses, and nine Etobicoke off-leash park names and addresses. Chrome made no network requests while answering. [Live OpenData Local](https://opendata-local-toronto.web.app/)

Before the fix, the live question “Show me which Old Toronto parks have beaches” matched the unfiltered Old Toronto list of 478 park records. The correct list contains 13 records. The preview fix preserves the plural amenity and the list intent when the place precedes the facility type. All six paraphrases passed on the corrected preview, and the complete WebGPU check passed 44 of 44 cases. The build and 101 unit tests passed. [Firebase preview](https://opendata-local-toronto--follow-up-questions-6i9s7e9v.web.app)

## Production release of expanded autocomplete

December 6, 2026. Firebase Hosting promoted the verified `follow-up-questions` preview to production on `opendata-local-toronto`. The live homepage and manifest matched the preview, and the live facility CSV matched the verified snapshot checksum. [Live OpenData Local](https://opendata-local-toronto.web.app/)

Chrome at phone width verified that the autocomplete scrolls through 441 matches for `parks` and reaches the last match by keyboard. Two suggestions selected from partial text matched the CSV. Etobicoke returned 45 park records listing tennis or pickleball courts, and the North York pickleball list returned all 30 names and addresses.

## Scrollable suggestions and expanded question library

December 6, 2026. **Ask Toronto** scrolls through all matching questions and displays the match count. The saved library grew from 19 to 499 questions. It covers counts and name-and-address lists for all 25 published park amenities across Toronto and its six former municipalities, plus combined amenities, facility types and area comparisons. [Firebase preview](https://opendata-local-toronto--follow-up-questions-6i9s7e9v.web.app)

All 499 saved answers matched independent calculations from the Toronto CSV. The build and 100 unit tests passed. The 20 standard browser tests passed, including scrolling through 441 matches for `parks` and selecting a match by keyboard on a phone-sized screen. The final hosted check passed all 43 typed cases, including nine Qwen matches. The model matched an Etobicoke paraphrase to the either-court count of 45 and a North York paraphrase to the list of 30 parks with pickleball courts.

## Question autocomplete and local classification

December 5, 2026. **Ask Toronto** suggests up to five matches from the 19 saved questions as the user types. Clicking, tapping or selecting a suggestion with the keyboard runs its saved query. Supported counts, comparisons and follow-ups still run directly. With local AI enabled, Qwen selects a saved question for other wording or returns no match. The reply shows the matched question and the user’s wording. [Firebase preview](https://opendata-local-toronto--follow-up-questions-6i9s7e9v.web.app)

The build and 94 unit tests passed. The hosted browser suite verified all 19 suggestions against Toronto’s CSV and passed all 40 typed checks with real WebGPU available, including six Qwen matches, direct answers, and requests that needed clarification or had no match. The Scarborough court paraphrase matched the saved question and returned 25 park records. Its follow-up returned the same 25 names. Chrome observed no off-site requests while answering.

## Simplified Datasets panel

December 5, 2026. The Datasets panel displays the Toronto snapshot, source and coverage directly. The dataset search and its client-side index were removed. The build, 84 unit tests and 17 standard browser tests passed. Two hosted checks confirmed the source links and mobile navigation. [Firebase preview](https://opendata-local-toronto--follow-up-questions-6i9s7e9v.web.app)

## Suggested questions run on selection

December 5, 2026. Selecting a suggested question runs it immediately and moves focus to the reply. The question stays in the composer for edits or follow-ups. All 19 suggestions ran on selection and matched independent Toronto CSV calculations in the hosted mobile browser. The build, 85 unit tests, 17 standard browser tests and six hosted browser tests passed. [Firebase preview](https://opendata-local-toronto--follow-up-questions-6i9s7e9v.web.app)

## Follow-up questions

December 5, 2026. After a count, “Which ones?” and **Show names and addresses** open a list using the previous answer’s validated filters. A follow-up to a list keeps its order and row limit. **New question** clears the context. A request after a grouped answer asks the user to specify the group. The follow-up runs in DuckDB-Wasm without a model download. [Firebase preview](https://opendata-local-toronto--follow-up-questions-6i9s7e9v.web.app)

All 25 names and addresses from the Scarborough tennis-or-pickleball example matched independent calculations from the verified Toronto CSV. The hosted phone test opened the list with its first row in view and logged only same-origin requests with WebGPU disabled. The build, 85 unit tests, 17 standard browser tests and six hosted browser tests passed. The preview expires December 12.

## Production release of expanded questions

December 5, 2026. Firebase Hosting promoted the verified `parks-by-area` preview to the live channel on `opendata-local-toronto`. Chrome confirmed that the production homepage matched the preview and that the production facility CSV matched the verified snapshot checksum. [Live OpenData Local](https://opendata-local-toronto.web.app)

Both typed questions on production matched independent counts from the CSV. At phone width, Scarborough returned **25 park records** listing either tennis or pickleball courts. At desktop width, the playground comparison returned **237 in North York and 185 in Scarborough**, a difference of **52**.

## Expanded questions and inline replies

December 5, 2026. Typed questions can count parks, community centres, civic centres or all facility records across Toronto or in one of its six former municipalities. A count can require one listed amenity, both of two amenities, or either of them. Comparisons show the two area counts and the difference. These questions work on-device before opting into the model. A mixed request such as “Count parks in York with either a playground or a zipline” asks for clarification. [Firebase preview](https://opendata-local-toronto--parks-by-area-abzcn4ef.web.app)

All **1,675** data checks matched independent calculations from the Toronto snapshot. The suite executes 700 combinations of geographic scope, facility type and amenity, 375 park comparisons across every pair of former municipalities, and 600 citywide park counts covering every pair of listed amenities under both AND and inclusive OR. The build verified the snapshot checksum and all 1,805 facility records. All 79 unit tests and 15 standard browser tests passed.

The submitted question, answer and supporting table appear together in **Ask Toronto**. Browser tests at 360 and 1,280 pixels verified that the numeric answer is fully in view on submission, the reply receives keyboard focus, and **New question** returns focus to an empty composer.

On the hosted preview, all 19 suggested questions matched their CSV reference with WebGPU disabled. With the cached local model enabled, 36 of 36 typed questions returned their expected outcome. Of these, 28 returned data and eight clarified the request or explained a dataset limitation. Chrome recorded two same-origin GETs during the questions, both without a query string or body. This measures accuracy for the tested wording and the December 1 snapshot. The release is on the preview channel through December 12. [Try the verified preview](https://opendata-local-toronto--parks-by-area-abzcn4ef.web.app)

## Side-by-side area comparisons

December 5, 2026. The preview can compare facility counts in two named former municipalities using the same Toronto inventory. Typed area comparisons and all 19 suggested questions run without a model download. Results display each count, the difference or a tie, the source and the bound SQL. The manual query builder can change either area and apply amenity filters. [Firebase preview](https://opendata-local-toronto--parks-by-area-abzcn4ef.web.app)

An exhaustive check translated and executed a typed park comparison for each of the 15 area pairs and all 25 published amenities in DuckDB-Wasm. All **375** comparisons returned the same two rows, order, counts and matching-record total as independent CSV calculations. This included 49 comparisons with one zero, 53 with two zeros and 19 nonzero ties. North York had 237 park records listing a playground and Scarborough had 185, a difference of 52. [Toronto facility inventory](https://open.toronto.ca/dataset/parks-and-recreation-facilities/)

The production build, 66 unit tests and 13 standard browser tests passed. The phone-sized browser test edited both a preset and a typed comparison, checked the zero-result chart, and confirmed that an unknown municipality prompted clarification.

## Suggested questions

December 5, 2026. **Suggested questions** fills the editable **Ask Toronto** field with one of 16 questions. Selecting a suggestion waits for **Ask**. Each preset runs a validated DuckDB query on the local snapshot, including on devices without WebGPU. Editing the question to custom wording uses the opt-in local AI. The picker covers all six former municipalities, facility types, individual and combined amenities, blank lists, and alphabetical records with addresses. [Firebase preview](https://opendata-local-toronto--parks-by-area-abzcn4ef.web.app)

All 16 preset answers passed in the hosted browser at a 360-pixel width with WebGPU disabled. Reference calculations use the question wording and read the snapshot CSV independently of each application query. Checks cover counts, all displayed names and addresses, grouped counts and matching-record totals. The question picker and preset queries made no off-site requests. The build also verifies that the published question library matches the data refresh script.

All 24 typed-question checks passed on the final preview with local AI enabled. Nineteen returned data matching the Toronto CSV and five clarified or declined a question. An earlier pass exposed a list returned for an explicit count and a refusal to count blank amenity fields. After correction, editing the East York washroom preset to ask about playgrounds returned 25 park records, and asking for blank amenity fields returned 643 facility records. All 57 unit tests, 12 standard browser tests and the production build passed. This release is on the preview channel.

## Former municipalities and either/or amenities

December 5, 2026. The Firebase preview supports questions, example buttons and manual filters for Toronto’s six former municipalities. **Includes any of** counts each facility once when it lists one or more selected amenities. Users can combine this with a former municipality or use separate amenity filters to require both courts. The preview expires December 12. Production currently serves the earlier accuracy release. [Try the preview](https://opendata-local-toronto--parks-by-area-abzcn4ef.web.app)

| Question | Verified park asset records |
| --- | ---: |
| How many parks are in Scarborough? | 291 |
| How many Toronto parks list tennis or pickleball courts? | 186 |
| How many Toronto parks list both courts? | 84 |
| How many Scarborough parks list either court? | 25 |

The refresh preserves each original field in all 1,805 facility records. It adds a former municipality from the published point and the City’s full-resolution historical polygons. An independent GEOS point-in-polygon calculation agreed on all 1,805 assignments. Thackeray Park’s point falls outside the six polygons and remains in citywide totals. The neighbourhood map layer is unchanged. [City facility inventory](https://open.toronto.ca/dataset/parks-and-recreation-facilities/) · [Former municipality boundaries](https://open.toronto.ca/dataset/former-municipality-boundaries/)

The production build, 53 unit tests and 11 standard browser tests passed. On the hosted preview at a 360-pixel width, Chrome opened the either-court example, retained both selected items in the manual builder, added Scarborough, and recalculated after removing one court.

On the hosted preview, Chrome downloaded the model after opt-in and passed **all 20 real WebGPU question checks**. The alphabetical Scarborough list began with Adams Park, Adanac Park and Agincourt Park. North York returned 392 park records and the whole city returned 1,519. A distance question received an explanation. The three requests recorded while answering were same-origin GETs with no query string or body.

## Responsive redesign preview

December 5, 2026. The redesign introduces the **Ask AI about Toronto’s open data** headline, the requested five-stop turquoise-to-deep-blue palette, and a phone layout that stacks the AI panel and query controls. Firebase preview version `db25962abd7d0b5d` puts **AI without datacenters** in the hero and explains device-local inference in **How and Why**, **Model and storage**, and the page description. The preview includes the shared header icon and favicon. It expires December 12 at 4:39 p.m. ET. [Redesign preview](https://opendata-local-toronto--opendata-ui-9slsa4-n6z3zkzf.web.app)

- The build, 32 unit tests and 10 standard Playwright tests passed. Hosted Chrome checks passed at 320, 390, 580, 768, 821, 1,024 and 1,440 pixels without page-level horizontal overflow.
- Chrome verified that **How and Why** opens and closes by keyboard, renders the architecture in order at phone and desktop widths, and starts no model download. The header and favicon load the same new PNG from Firebase.
- At 320 and 390 pixels, the manual builder found 147 park records listing both a playground and a washroom. The result and CSV matched direct calculations from the Toronto snapshot. The example map and the jump to the dataset panel also worked.
- With real WebGPU in desktop Chrome at a 390-pixel viewport, the preview loaded the model after opt-in. The question “How many parks have both a playground and a washroom?” returned the same 147 records with three matching filters. No prompt-bearing or off-site requests occurred while answering.
- A feasibility check using the existing facility coordinates and 158 City boundary polygons placed 1,804 of the 1,805 records in a single neighbourhood polygon. One record fell outside the polygons. Named neighbourhood filters would need the boundary names retained during ingestion.

## Firebase Hosting production

December 5, 2026. Accuracy fix `71e17580c5657d26` was verified on Firebase preview and promoted to production at 4:56 p.m. ET with owner approval. Real WebGPU in Chrome passed all 20 checks on both the preview and production. Twelve data answers matched direct calculations from the verified Toronto CSV. Eight ambiguous or unsupported questions received a clarification or an explanation. Network instrumentation found no question-bearing or off-site requests during inference. The build, 41 unit tests and 10 standard browser tests passed. [Live OpenData Local](https://opendata-local-toronto.web.app)

The earlier live release returned all 1,519 park records for a question restricted to Scarborough. It also returned the 84 records listing both tennis and pickleball courts when asked for either, which matched 186 records in the CSV. The updated planner checks for unavailable geographic filters and unsupported alternatives or exclusions in amenity filters before running SQL.

The previous redesign release `db25962abd7d0b5d` brought the **AI without datacenters** copy, expandable **How and Why** diagram, and new shared header icon and favicon to production. The layout passed checks from 320 to 1,440 pixels. At 320 and 390 pixels the live manual builder returned 147 Toronto park records listing both a playground and a washroom. The CSV matched, and the example map worked.

Production version `9183eb582ccaa68b` added **Source code on GitHub** to the footer. Chrome verified the live link at desktop and mobile widths and opened the public repository. The build, 32 unit tests and 10 standard browser tests passed. [GitHub repository](https://github.com/rohanramnarain/TorontoProject)

That release also passed the 12-case WebGPU accuracy suite. All eight data questions matched direct calculations from the verified Toronto CSV. The app asked for clarification on one ambiguous question and declined three unsupported requests. It made one same-origin GET with no body or query string while answering.

The initial production release promoted verified preview version `3a2bc78e69e5ee61` in `opendata-local-toronto`.

- **Manual query.** Chrome returned 104 park records listing a pickleball court. The CSV export contained the same count. The executed SQL, bound values and City data source were available without enabling AI.
- **First-time AI model download.** A fresh on-disk Chrome 158 profile on the Apple M4 downloaded 986,621,708 bytes after opt-in and was ready in 47.0 seconds. The model returned the same 104 park records in 8.5 seconds with no network requests while answering. Temporary Chrome sessions hit a browser storage quota while caching model weights.
- **Without WebGPU.** With WebGPU disabled, the live app displayed the default example after load and reload and opened the manual builder. All requests stayed on the live site.
- **Hosted assets.** The production CSV matched the verified snapshot checksum. The homepage, manifest, both data files, both workers and DuckDB Wasm returned the expected MIME and cache headers. A missing asset returned HTTP 404.

## Firebase Hosting preview

December 5, 2026. Firebase Hosting deployed the static build to preview channel `opendata-check-2vk03c` in project `opendata-local-toronto`. The preview expires December 12 at 2:25 p.m. ET. [OpenData Local preview](https://opendata-local-toronto--opendata-check-2vk03c-ksm4pp0h.web.app)

- **Manual query.** Chrome returned 104 park records listing a pickleball court on the preview, matching an independent calculation from the Toronto CSV. The result exposed the executed SQL, bound values and City data source. The browser made no external requests before opting in to AI.
- **First-time AI model download.** A fresh Chrome 158 profile on the Apple M4 started with an empty model cache. After selecting **Enable local AI**, the progress indicator appeared and the model was ready in 47.5 seconds after transferring 986,621,730 bytes. The downloaded files were cached in the browser. The question “Give me the number of city park entries with a pickleball court” returned 104 in 9.0 seconds. Chrome made no network requests while answering.
- **Hosted assets.** The hosted CSV matched the verified snapshot checksum. The manifest and homepage revalidate, the CSV, map, workers and Wasm have the expected MIME and immutable cache headers, and a missing asset returned HTTP 404.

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

Hardware and timing observations cover the tested Chrome and Apple M4 configuration.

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
- The README contains the owner’s production deployment command.

## Remaining phases

The project’s code licence is MIT. The Toronto datasets and the model use their respective licences. [Project licence](LICENSE)

| Phase | Status | Remaining deliverables |
| --- | --- | --- |
| A–C | Complete | The Toronto snapshot, manual query engine and real local inference passed their gates. |
| D | Partial | Separate reusable CKAN configuration from Toronto’s ingestion logic and document how to add another city. The plan permits a single working tabular dataset. |
| E | Partial | Consolidate release documentation and third-party notices, prepare `docs/submission.md`, and package real demo captures. The public MVP deployment and smoke tests have passed. |

The City published December 4, 2026 as the regular award deadline. Acceptance of a late submission remains unverified. [City of Toronto award announcement](https://open.toronto.ca/toronto-open-data-awards-2026-call-for-submissions/)
