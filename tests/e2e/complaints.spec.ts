import { signInForm } from './helpers';
import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=', 'base64');
test.beforeEach(async ({ page }) => {
  // No third-party network dependency in automated form tests.
  await page.route('https://tile.openstreetmap.org/**', route => route.fulfill({ contentType: 'image/png', body: png }));
});

test('citizen submits evidence, revisits saved details, searches and sees real dashboard counts', async ({ page, playwright }) => {
  const registered = await page.request.post('/api/auth/register', { data: { name: 'Phase Two Citizen', email: `phase2-${randomUUID()}@example.com`, password: 'ReportPass42' } });
  expect(registered.status()).toBe(201);
  await page.goto('/citizen/dashboard');
  await expect(page.getByText('Your first report starts a conversation.')).toBeVisible();
  await page.getByRole('link', { name: 'Report new issue', exact: true }).click();
  await page.getByRole('button', { name: 'Submit issue', exact: true }).click();
  await expect(page.getByText('Add a title of at least 5 characters.')).toBeVisible();
  await expect(page.getByLabel('Title Required')).toBeFocused();
  const title = `Blocked drain near Sector 21 ${Date.now()}`;
  await page.getByLabel('Title Required').fill(title);
  await page.getByLabel('Description Required').fill('Rainwater has been collecting around the blocked drain beside the market entrance for three days.');
  await page.getByLabel('Category Optional').selectOption('Drainage');
  await page.getByLabel('Upload images').setInputFiles({ name: 'evidence.png', mimeType: 'image/png', buffer: png });
  await expect(page.getByRole('img', { name: 'Preview of evidence.png' })).toBeVisible();
  await page.getByLabel('Location / landmark Required').fill('Sector 21 market entrance, Faridabad');
  await page.getByLabel('Latitude', { exact: true }).fill('28.4089');
  await page.getByLabel('Longitude', { exact: true }).fill('77.3178');
  await page.getByRole('button', { name: 'Submit issue', exact: true }).click();
  await expect(page).toHaveURL(/\/citizen\/complaints\/SHN-\d+\/analysis$/);
  await expect(page.getByRole('heading', { name: 'AI analysis result', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'View saved complaint', exact: true }).click();
  await expect(page).toHaveURL(/\/citizen\/complaints\/SHN-\d+$/);
  await expect(page.getByText('Your report has been received.')).toBeVisible();
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  const id = page.url().split('/').pop()!;
  const api = await page.request.get(`/api/complaints/${id}`);
  const { complaint } = await api.json();
  expect(complaint.status).toBe('AI_ANALYZED');
  expect(complaint.aiAnalysis.category).toBe('Drainage');
  expect(complaint.departmentName).toBe('Public Works');
  expect(complaint.location.source).toBe('MANUAL');
  await expect(page.getByRole('img', { name: 'evidence.png', exact: true })).toBeVisible();
  await expect.poll(() => page.getByRole('img', { name: 'evidence.png', exact: true }).evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: 'evidence.png', exact: true })).toBeVisible();
  const stranger = await playwright.request.newContext();
  try {
    expect((await stranger.get(`http://localhost:5173${complaint.media[0].url}`)).status()).toBe(401);
    await stranger.post('http://localhost:5173/api/auth/register', { data: { name: 'Another Citizen', email: `stranger-${randomUUID()}@example.com`, password: 'ReportPass42' } });
    expect((await stranger.get(`http://localhost:5173/api/complaints/${id}`)).status()).toBe(404);
    expect((await stranger.get(`http://localhost:5173${complaint.media[0].url}`)).status()).toBe(404);
  } finally { await stranger.dispose(); }
  await page.getByRole('link', { name: 'Back to my complaints', exact: true }).click();
  await page.getByRole('textbox', { name: 'Search complaints' }).fill(id);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  await page.getByLabel('Filter by status').selectOption('RESOLVED');
  await expect(page.getByText('No reports match these filters.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.getByRole('link', { name: 'Overview', exact: true }).click();
  await expect(page.locator('.citizen-stats .stat-card').nth(0).locator('strong')).toHaveText('1');
  await expect(page.locator('.citizen-stats .stat-card').nth(1).locator('strong')).toHaveText('1');
  await expect(page.locator('.citizen-stats .stat-card').nth(2).locator('strong')).toHaveText('0');
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
});

test('GPS permission success and denial, map selection, and mobile layout', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 28.4595, longitude: 77.0266, accuracy: 15 });
  await page.goto('/citizen/report');
  await expect(page).toHaveURL(/\/login$/);
  await signInForm(page, 'citizen');
  await expect(page).toHaveURL(/\/citizen\/report$/);
  await expect(page.getByLabel('Latitude', { exact: true })).toHaveValue('');
  await page.getByRole('button', { name: 'Use my current location' }).click();
  await expect(page.getByLabel('Latitude', { exact: true })).toHaveValue('28.459500');
  await expect(page.getByLabel('Longitude', { exact: true })).toHaveValue('77.026600');
  await expect(page.getByText(/accuracy approximately 15 m/)).toBeVisible();
  // Exercise permission-denied response without waiting for a browser dialog.
  await page.evaluate(() => {
    Object.defineProperty(navigator.geolocation, 'getCurrentPosition', { configurable: true, value: (_success: unknown, error: (value: unknown) => void) => error({ code: 1 }) });
  });
  await page.getByRole('button', { name: 'Use my current location' }).click();
  await expect(page.getByText(/Location permission unavailable/)).toBeVisible();
  const map = page.getByRole('application', { name: 'Choose issue location on map' });
  await map.focus(); await map.press('ArrowRight'); await map.press('Enter');
  await expect(page.getByText('Location selected on the map', { exact: true })).toBeVisible();
  expect(Number(await page.getByLabel('Longitude', { exact: true }).inputValue())).toBeGreaterThan(77.0266);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('button', { name: 'Submit issue', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Open workspace navigation' }).click();
  await page.getByRole('link', { name: 'My complaints', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My complaints.' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('upload validation and API failure preserve editable form and selected evidence', async ({ page }) => {
  await page.goto('/login');
  await signInForm(page, 'citizen');
  await page.getByRole('link', { name: 'Report new issue', exact: true }).click();
  await page.getByLabel('Title Required').fill('Garbage outside the community park');
  await page.getByLabel('Description Required').fill('Garbage bags have been left next to the park entrance and are obstructing the walkway.');
  await page.getByLabel('Upload images').setInputFiles({ name: 'too-large.png', mimeType: 'image/png', buffer: Buffer.alloc(5 * 1024 * 1024 + 1) });
  await expect(page.getByText('Each image must be nonempty and 5 MB or smaller.')).toBeVisible();
  await page.getByLabel('Upload images').setInputFiles({ name: 'kept.png', mimeType: 'image/png', buffer: png });
  await page.getByLabel('Location / landmark Required').fill('Sector 21 park, Faridabad');
  await page.getByRole('button', { name: 'Use map center' }).click();
  await page.route('**/api/complaints', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'Test outage. Please retry.' }) }));
  await page.getByRole('button', { name: 'Submit issue', exact: true }).click();
  await expect(page.getByText('Test outage. Please retry.')).toBeVisible();
  await expect(page.getByLabel('Title Required')).toHaveValue('Garbage outside the community park');
  await expect(page.getByRole('img', { name: 'Preview of kept.png' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Submit issue', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Remove kept.png', exact: true }).click();
  await expect(page.getByRole('img', { name: 'Preview of kept.png' })).toHaveCount(0);
});
