# OpenData Local · Toronto

Explore Toronto’s parks and recreation inventory with preset questions, a manual query builder, or opt-in local AI. DuckDB-Wasm runs the queries in a browser worker against the published snapshot. The workspace opens without a model download, account or API key.

## Run locally

Use Node.js 22.18 or later. This milestone was tested with Node.js 22.20.0 and npm 10.9.3. The `.nvmrc` pins that Node version.

```sh
nvm use
npm ci
npm run dev
```

Open the URL printed by Vite. The default result groups facility asset records by type. The **Datasets** panel shows the Toronto source, snapshot dates and coverage. Open **Build a query** to filter and sort individual records or count them by facility type or former municipality. For an inclusive amenity search, select **Listed amenities**, choose **Includes any of** and check the items. A facility listing several selected items counts once. **Edit query** opens the current result in the builder.

Type in **Ask Toronto** to filter the 499 saved questions. Scroll through all matches, or use the arrow keys and Enter to run one. Try `etobicoke pickleball` for counts and park lists. The library covers the whole city and all six former municipalities, with questions for every published park amenity and comparisons between areas. Press **Ask** or Enter to submit your own wording. Supported counts and comparisons run without a model download.

After a count, ask “Which ones?” or select **Show names and addresses**. The follow-up lists matching records using the previous answer’s filters. After a list, “What are their addresses?” keeps its order and limit. Follow-ups run without a model download.

Use **Edit query** to change an area or amenity filter. **New question** clears the reply and its context, then returns focus to the question field. Enable local AI to match other wording to a saved question.

The calculation panel shows the executed SQL, its bound values, the query plan and the snapshot used. A result can return up to 200 rows. The summary gives the total before the limit, and the CSV contains the returned rows. CSV exports prefix spreadsheet formula-like text with an apostrophe and preserve numeric cells.

Charts are available for suitable grouped results. Record lists can be mapped using their source coordinates over Toronto’s neighbourhood boundaries. The map loads from bundled assets when selected and shows only the returned rows with valid coordinates. The boundaries provide geographic context. [Toronto Neighbourhoods dataset](https://open.toronto.ca/dataset/neighbourhoods/)

## Opt-in local AI

Select **Enable local AI** to load Qwen3 1.7B, then use **Ask Toronto**. The first use downloads about 1 GB of model assets. WebLLM estimates 2 GB of GPU memory. The app needs HTTPS or localhost and a WebGPU adapter with `shader-f16` to run this model. Examples and the manual query builder run independently of WebGPU. [WebLLM model catalogue](https://webllm.mlc.ai/models/)

The model runs in its own browser worker. It returns a saved question ID or indicates that none fits. When it finds a match, the app shows the question it chose alongside your wording and runs the saved query in DuckDB. For example, “Show me the parks where dogs can run off leash” can open the saved off-leash park list. The calculation panel shows the query plan, SQL and bound values.

Questions, filter values and CSV generation stay in the browser. The app serves its scripts, workers, datasets and map assets from the site origin. After consent, the browser downloads the pinned model files from Hugging Face and the compiled model library from GitHub. **Model and storage** offers controls to unload the model or delete its cached files. Cancelling setup or unloading can retain reusable downloads in the browser. [Model licence](https://huggingface.co/Qwen/Qwen3-1.7B/blob/main/LICENSE)

## Verify or refresh the data

The snapshot preserves all 1,805 rows in the City’s WGS 84 CSV from December 1, 2026. Each row represents a facility asset with a unique `ASSET_ID`. Several assets can share an address or site. Amenity filters match individual items from the City’s selected list. Blank lists indicate missing information. [City of Toronto dataset](https://open.toronto.ca/dataset/parks-and-recreation-facilities/)

```sh
npm run data:verify
npm run data:inspect
npm run data:refresh
```

`data:verify` checks the facility CSV and map geometry against the manifest, including schema, record counts, coordinate envelope, file sizes and SHA-256. `data:refresh` retrieves and validates the official CKAN facility CSV, neighbourhood map and former-municipality polygons before switching the manifest. Builds use the local snapshots.

Run `node scripts/toronto-data.mjs questions` after editing the question templates to regenerate the library from the local snapshot manifest.

During refresh, each facility’s published point is tested against the full-resolution boundaries of Toronto’s six former municipalities. A unique interior match supplies the municipality. One point in this snapshot, Thackeray Park, has no match and remains in citywide totals. **Old Toronto** selects the pre-amalgamation municipality. **Toronto** on its own covers the whole city. [City of Toronto former municipality boundaries](https://open.toronto.ca/dataset/former-municipality-boundaries/)

Normalization keeps asset IDs, names, types, addresses and amenities and extracts WGS 84 latitude and longitude from the City’s single-point geometries. It trims text fields and stores absent amenity lists and blank addresses as null. The map layer retains all 158 neighbourhood geometries, removes feature properties and rounds coordinates to five decimal places. The manifest records the sources, checksums, retrieval dates and facility transformations.

Contains information licensed under the Open Government Licence – Toronto. [Licence](https://open.toronto.ca/open-data-licence/)

## Test the production build

```sh
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The browser suite serves `dist/` locally, compares example and manual results to direct CSV calculations, and checks query editing, map and chart views, CSV export, retry and keyboard navigation. To use an installed copy of Chrome, run `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`. Run `npm run preview` to inspect the production build interactively.

The separate GPU suite opts into the real model download and compares generated queries with the Toronto CSV. Run it on a compatible browser. [Model evaluation](docs/demo.md)

```sh
npm run build
PLAYWRIGHT_CHANNEL=chrome npm run test:ai
```

## Firebase Hosting

`firebase.json` serves `dist/` using Firebase Hosting. Versioned assets use immutable caching, the manifest revalidates and missing asset URLs return a 404. The first example downloads the DuckDB worker and Wasm from the same host as the page.

Run the deployment command when the release is ready and the owner has approved it. Use the owner’s project ID for this app. [Firebase Hosting quickstart](https://firebase.google.com/docs/hosting/quickstart)

```sh
npm run build
npx firebase-tools deploy --only hosting --project YOUR_PROJECT_ID
```

[BUILD_STATUS.md](BUILD_STATUS.md) tracks the current milestone, verification results and remaining work.

## Licensing

The MIT License applies to OpenData Local’s original code and documentation. Toronto datasets, model assets and third-party libraries retain their respective licences. [MIT License](LICENSE)
