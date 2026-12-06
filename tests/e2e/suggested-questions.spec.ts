import { readFileSync } from 'node:fs';
import { parse } from 'csv-parse/sync';
import { expect, test, type Page } from '@playwright/test';
import { manifestSchema } from '../../src/core/manifest';

const manifestUrl = new URL('../../public/data/manifest.json', import.meta.url);
const manifest = manifestSchema.parse(JSON.parse(readFileSync(manifestUrl, 'utf8')));
type Facility = {
  asset_id: string; asset_name: string; address: string;
  facility_type: string; former_municipality: string; amenities: string;
};
const records: Facility[] = parse(readFileSync(new URL(manifest.snapshot.assetPath.split('/').at(-1)!, manifestUrl)), { columns: true });
const parks = records.filter((r) => r.facility_type === 'Park');
const has = (r: Facility, amenity: string) => r.amenities.split(', ').includes(amenity);
const inArea = (name: string) => parks.filter((r) => r.former_municipality === name);
const eitherCourt = (r: Facility) => has(r, 'Tennis Court') || has(r, 'Pickleball Court');
const format = (count: number) => count.toLocaleString('en-CA');

function groups(rows: Facility[], field: 'facility_type' | 'former_municipality') {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(row[field], (totals.get(row[field]) ?? 0) + 1);
  return { rows: [...totals].sort((a, b) => b[1] - a[1] || Buffer.from(a[0]).compare(Buffer.from(b[0])))
    .map(([key, total]) => [key || 'Blank', format(total)]), matched: rows.length };
}

function list(rows: Facility[], limit: number) {
  const sorted = [...rows].sort((a, b) => Buffer.from(a.asset_name).compare(Buffer.from(b.asset_name)) ||
    Buffer.from(a.asset_id).compare(Buffer.from(b.asset_id)));
  return { rows: sorted.slice(0, limit).map((r) => [r.asset_name, r.address || '—']), matched: rows.length };
}

function comparison(areas: string[], predicate: (row: Facility) => boolean) {
  const counts = areas.map((area) => ({ area, n: inArea(area).filter(predicate).length }));
  counts.sort((a, b) => b.n - a.n || a.area.localeCompare(b.area, 'en'));
  return { rows: counts.map(({ area, n }) => [area, format(n)]), matched: counts[0].n + counts[1].n };
}

// Defined by the wording shown to the user, independently of the application’s query plans.
const answers: Record<string, number | { rows: string[][]; matched: number }> = {
  'How many facilities are listed by type?': groups(records, 'facility_type'),
  'How many parks are listed?': parks.length,
  'Which parks list a dog off-leash area?': list(parks.filter((r) => has(r, 'Dog Off-Leash Area')), 20),
  'How many parks are in Scarborough?': inArea('Scarborough').length,
  'How many parks list a tennis court or a pickleball court?': parks.filter(eitherCourt).length,
  'How many parks list both tennis and pickleball courts?': parks.filter((r) => has(r, 'Tennis Court') && has(r, 'Pickleball Court')).length,
  'How many Scarborough parks list tennis or pickleball courts?': inArea('Scarborough').filter(eitherCourt).length,
  'How many North York parks list a playground?': inArea('North York').filter((r) => has(r, 'Playground')).length,
  'List the first five Etobicoke parks with a dog off-leash area alphabetically.': list(inArea('Etobicoke').filter((r) => has(r, 'Dog Off-Leash Area')), 5),
  'How many East York parks list a washroom?': inArea('East York').filter((r) => has(r, 'Washroom')).length,
  'How many parks in York list a basketball court?': inArea('York').filter((r) => has(r, 'Basketball Court')).length,
  'List the first five Old Toronto parks with outdoor ping pong alphabetically.': list(inArea('Old Toronto').filter((r) => has(r, 'Outdoor Ping Pong/Table Tennis')), 5),
  'How many community centres list a washroom?': records.filter((r) => r.facility_type === 'Community Centre' && has(r, 'Washroom')).length,
  'How many parks are listed by former municipality?': groups(parks, 'former_municipality'),
  'How many parks list both a playground and a washroom?': parks.filter((r) => has(r, 'Playground') && has(r, 'Washroom')).length,
  'How many facilities have a blank amenity list?': records.filter((r) => r.amenities === '').length,
  'Which has more parks with playgrounds, Scarborough or North York?': comparison(['Scarborough', 'North York'], (r) => has(r, 'Playground')),
  'Compare parks with tennis or pickleball courts in East York and York.': comparison(['East York', 'York'], eitherCourt),
  'Compare parks with beaches in Old Toronto and North York.': comparison(['Old Toronto', 'North York'], (r) => has(r, 'Beach')),
};

async function chooseSuggestion(page: Page, question: string) {
  await page.getByRole('combobox', { name: 'Ask Toronto' }).fill(question.slice(0, -3));
  await page.getByRole('listbox', { name: 'Suggested questions' }).getByRole('option', { name: question, exact: true }).click();
}

test('clicking the original autocomplete questions immediately returns their independent CSV answers', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  const requests: string[] = [];
  page.context().on('request', (request) => requests.push(request.url()));
  await page.goto('/');
  const box = page.getByRole('combobox', { name: 'Ask Toronto' });
  const suggestions = page.getByRole('listbox', { name: 'Suggested questions' });
  const ask = page.getByRole('button', { name: 'Ask', exact: true });
  const results = page.getByRole('region', { name: 'Results' });
  const replyTitle = page.getByRole('heading', { name: 'Your answer' });
  await expect(results.getByRole('table')).toBeVisible();
  const questions = Object.keys(answers);
  expect(manifest.examples.map(({ question }) => question)).toEqual(expect.arrayContaining(questions));
  for (const question of questions) {
    await test.step(question, async () => {
      await chooseSuggestion(page, question);
      await expect(box).toHaveValue(question);
      await expect(results.locator('.result-question')).toHaveText(question);
      await expect(replyTitle).toBeFocused();
      await expect(suggestions).toBeHidden();
      await expect(results.getByText('Example query', { exact: true })).toBeVisible();
      const expected = answers[question];
      if (typeof expected === 'number') {
        await expect(results.locator('.count-result strong')).toHaveText(format(expected));
      } else {
        const rows = results.getByRole('table').locator('tbody tr');
        await expect(rows).toHaveCount(expected.rows.length);
        for (const [index, cells] of expected.rows.entries()) {
          await expect(rows.nth(index).locator('td, th')).toHaveText(cells);
        }
        await expect(results.locator('.result-summary')).toContainText(format(expected.matched) + ' facility records');
      }
    });
  }
  await chooseSuggestion(page, 'How many East York parks list a washroom?');
  await expect(results.locator('.count-result strong')).toHaveText(format(inArea('East York').filter((r) => has(r, 'Washroom')).length));
  await box.fill('Count East York parks with a playground.');
  await ask.click();
  await expect(results.locator('.result-question')).toHaveText('Count East York parks with a playground.');
  await expect(results.locator('.count-result strong')).toHaveText(format(inArea('East York').filter((r) => has(r, 'Playground')).length));
  await box.fill('  how MANY   parks are listed  ');
  await expect(ask).toBeEnabled();
  await ask.click();
  await expect(results.locator('.count-result strong')).toHaveText(format(parks.length));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(requests.filter((url) => new URL(url).origin !== baseURL || url.includes('/llm.worker-'))).toEqual([]);
});

test('filters autocomplete as you type and lets you dismiss or choose it from the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  const box = page.getByRole('combobox', { name: 'Ask Toronto' });
  const suggestions = page.getByRole('listbox', { name: 'Suggested questions' });
  const reply = page.getByRole('region', { name: 'Your answer' });
  await box.focus();
  await expect(suggestions).toBeVisible();
  await expect(box).toHaveAttribute('aria-expanded', 'true');

  const draft = 'list the first five old toronto parks with outdoor ping';
  await box.pressSequentially(draft);
  const question = 'List the first five Old Toronto parks with outdoor ping pong alphabetically.';
  const match = suggestions.getByRole('option', { name: question, exact: true });
  await expect(match).toBeVisible();
  await expect(suggestions.getByRole('option', { name: 'How many parks are listed?', exact: true })).toHaveCount(0);
  await expect(reply).toHaveCount(0);
  await box.press('ArrowDown');
  await expect(match).toHaveAttribute('aria-selected', 'true');
  await expect(box).toHaveAttribute('aria-activedescendant', (await match.getAttribute('id'))!);
  await expect(box).toBeFocused();
  await box.press('Escape');
  await expect(box).toHaveAttribute('aria-expanded', 'false');
  await expect(box).toHaveValue(draft);
  await expect(box).toBeFocused();

  await box.fill(`${draft} pong`);
  await expect(match).toBeVisible();
  await page.getByRole('heading', { name: 'Ask Toronto', exact: true }).click();
  await expect(suggestions).toBeHidden();
  await box.fill(`${draft} po`);
  await box.press('ArrowDown');
  await expect(match).toHaveAttribute('aria-selected', 'true');
  await box.press('Enter');
  await expect(reply.locator('.result-question')).toHaveText(question);
  await expect(reply.getByRole('table').locator('tbody tr')).toHaveCount(5);
  await expect(suggestions).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});

test('scrolls the full catalogue and matching questions in the narrow autocomplete', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const box = page.getByRole('combobox', { name: 'Ask Toronto' });
  const suggestions = page.getByRole('listbox', { name: 'Suggested questions' });
  const options = suggestions.getByRole('option');
  await box.focus();
  await expect(page.getByText(`${manifest.examples.length} saved questions`, { exact: true })).toBeVisible();
  await expect(options).toHaveCount(manifest.examples.length);
  await expect(options.last()).toHaveText(manifest.examples.at(-1)!.question);
  await suggestions.hover();
  await page.mouse.wheel(0, 260);
  await expect.poll(() => suggestions.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);

  await box.fill('parks');
  const parkQuestions = manifest.examples.filter(({ question }) => /\bpark/i.test(question)).length;
  await expect(page.getByText(`${parkQuestions} matches`, { exact: true })).toBeVisible();
  await expect(options).toHaveCount(parkQuestions);
  const first = options.first();
  await expect(first).toBeInViewport();
  await box.press('ArrowUp');
  const last = options.last();
  await expect(last).toHaveAttribute('aria-selected', 'true');
  await expect(last).toBeInViewport();
  await expect(box).toHaveAttribute('aria-activedescendant', (await last.getAttribute('id'))!);
  await expect.poll(() => suggestions.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await box.press('Escape');
  await expect(suggestions).toBeHidden();
  await expect(box).toHaveValue('parks');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('runs expanded amenity questions from partial text across former municipalities', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  await page.goto('/');
  const box = page.getByRole('combobox', { name: 'Ask Toronto' });
  const suggestions = page.getByRole('listbox', { name: 'Suggested questions' });
  const reply = page.getByRole('region', { name: 'Your answer' });
  await box.fill('etobicoke tennis');
  const count = 'How many parks in Etobicoke list a tennis court?';
  await suggestions.getByRole('option', { name: count, exact: true }).click();
  await expect(reply.locator('.result-question')).toHaveText(count);
  await expect(reply.locator('.count-result strong')).toHaveText(format(inArea('Etobicoke').filter((row) => has(row, 'Tennis Court')).length));

  await box.fill('scarborough tennis or pickleball');
  const listQuestion = 'List parks in Scarborough with either a tennis court or a pickleball court alphabetically.';
  await suggestions.getByRole('option', { name: listQuestion, exact: true }).click();
  await expect(reply.locator('.result-question')).toHaveText(listQuestion);
  const expected = list(inArea('Scarborough').filter(eitherCourt), 200);
  const rows = reply.getByRole('table').locator('tbody tr');
  await expect(rows).toHaveCount(expected.matched);
  for (const [index, cells] of expected.rows.entries()) {
    await expect(rows.nth(index).locator('td')).toHaveText(cells);
  }
});

test('resolves a typed follow-up to the exact Scarborough park names and addresses on a phone', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  const requests: string[] = [];
  page.context().on('request', (request) => requests.push(request.url()));
  await page.goto('/');
  const field = page.getByRole('combobox', { name: 'Ask Toronto' });
  const reply = page.getByRole('region', { name: 'Your answer' });
  const question = 'Count parks in Scarborough with either tennis or pickleball courts.';
  const expected = list(inArea('Scarborough').filter(eitherCourt), 200);

  await field.fill(question);
  await field.press('Enter');
  await expect(reply.locator('.count-result strong')).toHaveText(format(expected.matched));
  await expect(reply.getByRole('button', { name: 'Show names and addresses' })).toBeVisible();
  await field.fill('which ones?');
  await field.press('Enter');
  await expect(reply.locator('.result-question')).toHaveText('which ones?');
  await expect(reply.locator('.result-context')).toHaveText(`Based on “${question}”`);
  const table = reply.getByRole('table');
  await expect(table.getByRole('columnheader')).toHaveText(['Facility name', 'Address']);
  const rows = table.locator('tbody tr');
  await expect(rows).toHaveCount(expected.matched);
  await expect(rows.first()).toBeInViewport({ ratio: 1 });
  for (const [index, cells] of expected.rows.entries()) {
    await expect(rows.nth(index).locator('td')).toHaveText(cells);
  }

  await field.fill('What are their addresses?');
  await field.press('Enter');
  await expect(reply.locator('.result-question')).toHaveText('What are their addresses?');
  await expect(reply.locator('.result-context')).toHaveText(`Based on “${question}”`);
  await expect(rows).toHaveCount(expected.matched);

  await reply.getByRole('button', { name: 'New question' }).click();
  await field.fill('What are their addresses?');
  await field.press('Enter');
  await expect(reply.getByText('Ask for a count or a list first, then ask which records it found.')).toBeVisible();
  await expect(reply.getByRole('table')).toHaveCount(0);
  expect(requests.filter((url) => new URL(url).origin !== baseURL || url.includes('/llm.worker-'))).toEqual([]);
});

test('uses the latest answer for the names shortcut and asks for a group after a comparison', async ({ page }) => {
  await page.goto('/');
  const reply = page.getByRole('region', { name: 'Your answer' });
  const ask = page.getByRole('button', { name: 'Ask', exact: true });
  await chooseSuggestion(page, 'How many Scarborough parks list tennis or pickleball courts?');
  await expect(reply.locator('.count-result strong')).toHaveText(format(inArea('Scarborough').filter(eitherCourt).length));
  await chooseSuggestion(page, 'How many parks in York list a basketball court?');
  const expected = list(inArea('York').filter((row) => has(row, 'Basketball Court')), 200);
  await expect(reply.locator('.count-result strong')).toHaveText(format(expected.matched));
  await reply.getByRole('button', { name: 'Show names and addresses' }).click();
  await expect(reply.locator('.result-context')).toHaveText('Based on “How many parks in York list a basketball court?”');
  const rows = reply.getByRole('table').locator('tbody tr');
  await expect(rows).toHaveCount(expected.matched);
  for (const [index, cells] of expected.rows.entries()) {
    await expect(rows.nth(index).locator('td')).toHaveText(cells);
  }

  await chooseSuggestion(page, 'Compare parks with tennis or pickleball courts in East York and York.');
  await expect(reply.locator('.comparison-answer')).toBeVisible();
  const field = page.getByRole('combobox', { name: 'Ask Toronto' });
  await field.fill('Which ones?');
  await ask.click();
  await expect(reply.getByText('Which group should I list?', { exact: false })).toBeVisible();
  await expect(reply.getByRole('table')).toHaveCount(0);
});

test('retains both areas when editing a comparison with zero matches on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  await page.goto('/');
  const results = page.getByRole('region', { name: 'Results' });
  await chooseSuggestion(page, 'Compare parks with beaches in Old Toronto and North York.');
  const beach = (r: Facility) => has(r, 'Beach');
  const oldToronto = inArea('Old Toronto').filter(beach).length;
  await expect(results.locator('.comparison-answer')).toHaveText(`Old Toronto has ${oldToronto} more matching records than North York.`);
  await results.getByRole('button', { name: 'Edit query' }).click();
  const first = page.getByRole('combobox', { name: 'First former municipality' });
  const second = page.getByRole('combobox', { name: 'Second former municipality' });
  await expect(first).toHaveValue('Old Toronto');
  await expect(second).toHaveValue('North York');
  await first.selectOption('York');
  await page.getByRole('button', { name: 'Run query' }).click();
  await expect(results.locator('.comparison-answer')).toHaveText('North York and York are tied at 0 matching records each.');
  await expect(results.getByRole('table').locator('tbody tr td')).toHaveText(['0', '0']);
  await expect(results.locator('.result-summary')).toHaveText('0 facility records in 2 groups.');
  await results.getByRole('button', { name: 'Chart' }).click();
  await expect(results.locator('figcaption')).toBeVisible();
  await expect(results.getByRole('button', { name: 'Download CSV' })).toBeEnabled();
  const box = page.getByRole('combobox', { name: 'Ask Toronto' });
  const ask = page.getByRole('button', { name: 'Ask', exact: true });
  await box.fill('Which has fewer parks with a beach, York or Old Toronto?');
  await ask.click();
  await expect(results.getByText('Area comparison', { exact: true })).toBeVisible();
  await expect(results.locator('.comparison-answer')).toHaveText(`York has ${oldToronto} fewer matching records than Old Toronto.`);
  await box.fill('Compare parks in York and Ottawa.');
  await ask.click();
  await expect(page.getByText('Clarify your question.', { exact: true })).toBeVisible();
  await expect(page.locator('.turn-question')).toHaveText('Compare parks in York and Ottawa.');
  await expect(results).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const width of [360, 1280]) {
  test(`keeps the submitted question and its answer together at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 360 ? 690 : 820 });
    await page.goto('/');
    await page.getByRole('button', { name: 'How many parks are listed?' }).click();
    const reply = page.getByRole('region', { name: 'Your answer' });
    const value = reply.locator('.count-result strong');
    await expect(value).toHaveText(format(parks.length));
    await expect(value).toBeInViewport({ ratio: 1 });
    await expect(reply.getByRole('heading', { name: 'Your answer' })).toBeFocused();
    const box = page.getByRole('combobox', { name: 'Ask Toronto' });
    await expect(box).toHaveValue('How many parks are listed?');
    await box.fill('Count North York parks with washrooms.');
    await box.press('Enter');
    await expect(value).toHaveText(format(inArea('North York').filter((r) => has(r, 'Washroom')).length));
    await expect(value).toBeInViewport({ ratio: 1 });
    await expect(reply.locator('.result-question')).toHaveText('Count North York parks with washrooms.');
    await reply.getByText('How this was calculated', { exact: true }).click();
    await expect(reply.getByRole('heading', { name: 'Executed SQL' })).toBeVisible();
    await reply.getByRole('button', { name: 'New question' }).click();
    await expect(box).toHaveValue('');
    await expect(box).toBeFocused();
    await expect(reply).toHaveCount(0);
  });
}
