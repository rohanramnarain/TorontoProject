import { expect, test } from '@playwright/test';

const workerPath = /\/assets\/llm\.worker-[\w-]+\.js$/;

test('loads the model worker only after consent and lets users cancel during setup', async ({ page, baseURL }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: {} }));
  const requests: string[] = [];
  page.context().on('request', (request) => requests.push(request.url()));
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route(workerPath, async (route) => {
    await gate;
    await route.abort().catch(() => {});
  });
  await page.goto('/');
  await expect(page.getByRole('table', { name: 'Query results' })).toBeVisible();
  expect(requests.some((url) => workerPath.test(url) || new URL(url).origin !== baseURL)).toBe(false);

  const ai = page.getByRole('region', { name: 'Local AI', exact: true });
  const started = page.waitForRequest(workerPath);
  try {
    await ai.getByRole('button', { name: 'Enable local AI' }).click();
    await started;
    await expect(ai.getByRole('progressbar')).toBeVisible();
    await page.getByRole('button', { name: 'How many parks are listed?' }).click();
    await expect(page.locator('.count-result')).toContainText('1,519');
    await ai.getByRole('button', { name: 'Cancel setup' }).click();
  } finally {
    release();
  }
  await expect(ai.getByText('Model setup cancelled. Saved files can be reused.')).toBeVisible();
  await expect(ai.getByRole('button', { name: 'Enable local AI' })).toBeEnabled();
});

test('shows a retry state when the model worker fails to load', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: {} }));
  await page.route(workerPath, (route) => route.fulfill({ status: 503 }));
  await page.goto('/');
  const ai = page.getByRole('region', { name: 'Local AI', exact: true });
  await ai.getByRole('button', { name: 'Enable local AI' }).click();
  await expect(ai.getByRole('alert')).toContainText('The local model could not load.');
  const retry = page.waitForRequest(workerPath);
  await ai.getByRole('button', { name: 'Retry local AI' }).click();
  await retry;
  await expect(ai.getByRole('alert')).toContainText('The local model could not load.');
  await expect(page.getByRole('table', { name: 'Query results' })).toBeVisible();
});

test('keeps AI off when WebGPU is unavailable and leaves the manual path open', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  const requests: string[] = [];
  page.context().on('request', (request) => requests.push(request.url()));
  await page.goto('/');
  await expect(page.getByText('Local AI unavailable', { exact: true })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Query results' })).toBeVisible();
  await page.getByText('Build a query', { exact: true }).click();
  await expect(page.getByRole('button', { name: 'Run query' })).toBeVisible();
  expect(requests.some((url) => workerPath.test(url))).toBe(false);
});
