import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { parse } from 'csv-parse/sync';
import { manifestSchema } from '../../src/core/manifest';

const manifestUrl = new URL('../../public/data/manifest.json', import.meta.url);
const manifest = manifestSchema.parse(JSON.parse(readFileSync(manifestUrl, 'utf8')));
const snapshot = new URL(manifest.snapshot.assetPath.split('/').at(-1)!, manifestUrl);
const records: { asset_name: string; facility_type: string; amenities: string; former_municipality: string }[] = parse(readFileSync(snapshot), { columns: true });
const counts = new Map<string, number>();
for (const { facility_type } of records) counts.set(facility_type, (counts.get(facility_type) ?? 0) + 1);
const parks = records.filter((row) => row.facility_type === 'Park');
const offLeashNames = parks.filter((row) => row.amenities.split(', ').includes('Dog Off-Leash Area')).map(({ asset_name }) => asset_name).sort();
const playgroundNames = parks.filter((row) => row.amenities.split(', ').includes('Playground')).map(({ asset_name }) => asset_name).sort().reverse();
const count = (value: number) => value.toLocaleString('en-CA');

test('calculates the inventory, grouping and off-leash examples locally from the published snapshot', async ({ page, baseURL }) => {
  const origins = new Set<string>();
  page.context().on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol === 'http:' || url.protocol === 'https:') origins.add(url.origin);
  });
  const wasm = page.waitForResponse((response) => response.url().endsWith('.wasm'));
  await page.goto('/');
  const grouping = page.getByRole('table', { name: 'Query results' });
  await expect(grouping).toBeVisible();
  await expect(page.getByText(`${count(records.length)} facility records in ${counts.size} groups.`, { exact: true }).first()).toBeVisible();
  for (const [type, total] of counts) {
    await expect(grouping.getByRole('row').filter({ has: page.getByRole('rowheader', { name: type, exact: true }) })).toContainText(count(total));
  }
  await expect(page.getByRole('link', { name: 'View dataset source' })).toHaveAttribute('href', manifest.source.portalUrl);
  await page.getByText('Coverage and limitations', { exact: true }).click();
  await expect(page.getByRole('link', { name: 'Original CSV' })).toHaveAttribute('href', manifest.source.resourceUrl);

  await page.getByRole('button', { name: manifest.examples[1].question }).click();
  const results = page.getByRole('region', { name: 'Results' });
  await expect(results.locator('.count-result')).toContainText(count(parks.length));
  await expect(results.getByRole('list', { name: 'Applied filters' })).toHaveText('Facility type equals Park');

  await page.getByRole('button', { name: manifest.examples[2].question }).click();
  const listed = page.getByRole('table', { name: 'Query results' });
  await expect(listed.locator('tbody tr td:first-child')).toHaveText(offLeashNames.slice(0, 20));
  await expect(results.locator('.result-summary')).toHaveText(`Showing ${Math.min(20, offLeashNames.length)} of ${count(offLeashNames.length)} facility records.`);

  const wasmResponse = await wasm;
  expect(wasmResponse.ok()).toBe(true);
  expect(wasmResponse.headers()['content-type']).toContain('application/wasm');
  expect([...origins]).toEqual([baseURL]);
});

test('edits the either-court example and restricts its union to Scarborough at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');
  const results = page.getByRole('region', { name: 'Results' });
  const countResult = results.locator('.count-result strong');
  const localParks = parks.filter((record) => record.former_municipality === 'Scarborough');
  const withCourt = (record: typeof parks[number]) => record.amenities.split(', ').some((item) => ['Tennis Court', 'Pickleball Court'].includes(item));
  await page.getByRole('button', { name: 'How many parks are in Scarborough?' }).click();
  await expect(countResult).toHaveText(count(localParks.length));
  await results.getByText('How this was calculated', { exact: true }).click();
  await expect(results.getByRole('link', { name: 'City of Toronto former municipality boundaries' })).toHaveAttribute('href', manifest.geo!.formerMunicipalities!.portalUrl);
  await page.getByRole('button', { name: 'How many parks list a tennis court or a pickleball court?' }).click();
  await expect(countResult).toHaveText(count(parks.filter(withCourt).length));
  await results.getByRole('button', { name: 'Edit query' }).click();
  const choices = page.getByRole('group', { name: 'Match any listed item' });
  await expect(choices.getByLabel('Tennis Court', { exact: true })).toBeChecked();
  await expect(choices.getByLabel('Pickleball Court')).toBeChecked();
  await page.getByRole('button', { name: 'Add filter' }).click();
  const third = page.getByRole('group', { name: 'Filter 3', exact: true });
  await third.getByRole('combobox', { name: 'Field', exact: true }).selectOption('former_municipality');
  await third.getByRole('combobox', { name: 'Value', exact: true }).selectOption('Scarborough');
  await page.getByRole('button', { name: 'Run query' }).click();
  await expect(countResult).toHaveText(count(localParks.filter(withCourt).length));
  await choices.getByLabel('Tennis Court', { exact: true }).uncheck();
  await page.getByRole('button', { name: 'Run query' }).click();
  await expect(countResult).toHaveText(count(localParks.filter((row) => row.amenities.split(', ').includes('Pickleball Court')).length));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('recovers when the snapshot request fails', async ({ page }) => {
  await page.route(`**${manifest.snapshot.assetPath}`, (route) => route.fulfill({ status: 404, body: 'Missing snapshot' }), { times: 1 });
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('The local query could not run');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('table', { name: 'Query results' })).toBeVisible();
});

test('cancels a pending snapshot load and starts a fresh query on retry', async ({ page }) => {
  let intercept!: () => void;
  let release!: () => void;
  const intercepted = new Promise<void>((resolve) => { intercept = resolve; });
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route(`**${manifest.snapshot.assetPath}`, async (route) => {
    intercept();
    await gate;
    await route.abort().catch(() => {});
  }, { times: 1 });
  await page.goto('/');
  await intercepted;
  try {
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByText('Query cancelled.')).toBeVisible();
  } finally {
    release();
  }
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('table', { name: 'Query results' })).toBeVisible();
});

test('runs a sorted manual query and shows its calculation, map and CSV without WebGPU', async ({ page, baseURL }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  const origins = new Set<string>();
  page.context().on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol === 'http:' || url.protocol === 'https:') origins.add(url.origin);
  });
  await page.goto('/');
  await expect(page.getByRole('table', { name: 'Query results' })).toBeVisible();
  const dataset = page.getByRole('complementary', { name: 'Datasets' });
  await expect(dataset.getByRole('searchbox')).toHaveCount(0);
  await expect(dataset.getByRole('heading', { name: manifest.title })).toBeVisible();
  await expect(dataset.getByRole('link', { name: 'View dataset source' })).toHaveAttribute('href', manifest.source.portalUrl);
  await dataset.getByText('Coverage and limitations', { exact: true }).click();
  await expect(dataset.getByRole('link', { name: 'Original CSV' })).toHaveAttribute('href', manifest.source.resourceUrl);

  await page.getByText('Build a query', { exact: true }).click();
  await page.getByRole('combobox', { name: 'Show', exact: true }).selectOption('records');
  await page.getByRole('button', { name: 'Add filter' }).click();
  const facilityType = page.getByRole('group', { name: 'Filter 1', exact: true });
  await facilityType.getByRole('combobox', { name: 'Field' }).selectOption('facility_type');
  await facilityType.getByRole('combobox', { name: 'Value' }).selectOption('Park');
  await page.getByRole('button', { name: 'Add filter' }).click();
  const amenity = page.getByRole('group', { name: 'Filter 2', exact: true });
  await amenity.getByRole('combobox', { name: 'Field' }).selectOption('amenities');
  await amenity.getByRole('combobox', { name: 'Value' }).selectOption('Playground');
  await page.getByRole('combobox', { name: 'Sort by' }).selectOption('asset_name');
  await page.getByRole('combobox', { name: 'Direction' }).selectOption('desc');
  await page.getByLabel('Maximum rows').fill('8');
  await page.getByRole('button', { name: 'Run query' }).click();

  const results = page.getByRole('region', { name: 'Results' });
  await expect(results.getByText('Manual query')).toBeVisible();
  await expect(results.locator('.result-summary')).toHaveText(`Showing 8 of ${count(playgroundNames.length)} facility records.`);
  await expect(results.locator('tbody tr td:first-child')).toHaveText(playgroundNames.slice(0, 8));
  await results.getByText('How this was calculated', { exact: true }).click();
  await expect(results.locator('pre').nth(0)).toContainText('ORDER BY "asset_name" DESC');
  await expect(results.locator('pre').nth(0)).not.toContainText('Playground');
  await expect(results.locator('pre').nth(1)).toContainText('["Park","Playground",8]');
  await expect(results.getByRole('link', { name: manifest.title })).toHaveAttribute('href', manifest.source.portalUrl);

  const download = page.waitForEvent('download');
  await results.getByRole('button', { name: 'Download CSV' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('toronto-parks-results.csv');
  const csv: string[][] = parse(readFileSync((await file.path())!));
  expect(csv[0]).toEqual(['Facility name', 'Facility type', 'Address']);
  expect(csv.slice(1).map(([name]) => name)).toEqual(playgroundNames.slice(0, 8));

  const boundary = manifest.geo!.boundary!;
  const geography = page.waitForResponse((response) => response.url().endsWith(boundary.assetPath));
  await results.getByRole('button', { name: 'Map', exact: true }).click();
  expect((await geography).ok()).toBe(true);
  const map = results.getByRole('region', { name: 'Map of query results' });
  await expect(map.locator('path.leaflet-interactive')).toHaveCount(8);
  await expect(map.locator('path:not(.leaflet-interactive)')).toHaveCount(boundary.featureCount);
  await expect(results.getByText('8 of 8 returned records have map coordinates.')).toBeVisible();
  expect([...origins]).toEqual([baseURL]);
});

test('switches between chart and table and edits an example into a manual summary', async ({ page }) => {
  await page.goto('/');
  const results = page.getByRole('region', { name: 'Results' });
  await expect(results.getByRole('table')).toBeVisible();
  await results.getByRole('button', { name: 'Chart' }).click();
  await expect(results.getByRole('figure')).toContainText(count(parks.length));
  await results.getByRole('button', { name: 'Table' }).click();
  await expect(results.getByRole('table')).toBeVisible();
  await page.getByRole('button', { name: manifest.examples[1].question }).click();
  await expect(results.locator('.count-result')).toContainText(count(parks.length));
  await results.getByRole('button', { name: 'Edit query' }).click();
  const filter = page.getByRole('group', { name: 'Filter 1' });
  await expect(filter.getByLabel('Value')).toHaveValue('Park');
  await filter.getByLabel('Value').selectOption('Community Centre');
  await page.getByRole('button', { name: 'Run query' }).click();
  await expect(results.locator('.count-result')).toContainText(count(counts.get('Community Centre')!));
  await expect(results.getByText('Manual query')).toBeVisible();
});

test('preserves the points, table and download when boundaries are unavailable', async ({ page }) => {
  await page.route(`**${manifest.geo!.boundary!.assetPath}`, (route) => route.fulfill({ status: 404 }));
  await page.goto('/');
  await page.getByRole('button', { name: manifest.examples[2].question }).click();
  const results = page.getByRole('region', { name: 'Results' });
  await results.getByRole('button', { name: 'Map', exact: true }).click();
  await expect(results.getByText('Neighbourhood boundaries are unavailable. Record locations are still shown.')).toBeVisible();
  await expect(results.getByRole('region', { name: 'Map of query results' }).locator('path.leaflet-interactive')).toHaveCount(20);
  await expect(results.getByRole('button', { name: 'Download CSV' })).toBeEnabled();
  await results.getByRole('button', { name: 'Table' }).click();
  await expect(results.getByRole('table').locator('tbody tr')).toHaveCount(20);
});

test('keeps the examples keyboard accessible at a narrow viewport', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  const second = page.getByRole('button', { name: manifest.examples[1].question });
  await expect(second).toBeVisible();
  await expect(page.getByRole('link', { name: 'Dataset details' })).toHaveAttribute('href', '#dataset-heading');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to queries' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Dataset details' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('combobox', { name: 'Suggested questions' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('textbox', { name: 'Ask Toronto' })).toBeFocused();
  for (let step = 0; step < 6 && !await second.evaluate((button) => document.activeElement === button); step++) {
    await page.keyboard.press('Tab');
  }
  await expect(second).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.count-result')).toContainText(count(parks.length));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});
