import { test, expect, type APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=', 'base64');
test.beforeEach(async ({ page }) => { await page.route('https://tile.openstreetmap.org/**', route => route.fulfill({ contentType: 'image/png', body: png })); });
async function register(api: APIRequestContext) {
  const response = await api.post('/api/auth/register', { data: { name: 'Intelligence Test Citizen', email: `intelligence-${randomUUID()}@example.com`, password: 'AnalysisPass42' } });
  expect(response.status()).toBe(201);
}
async function create(api: APIRequestContext, title: string, description: string, latitude: number, longitude: number) {
  const response = await api.post('/api/complaints', { data: { clientRequestId: randomUUID(), title, description, location: { label: 'Isolated automated test location', latitude, longitude, source: 'MANUAL' } } });
  expect(response.status()).toBe(201); return (await response.json()).complaint;
}
async function ready(api: APIRequestContext, id: string) {
  await expect.poll(async () => (await (await api.get(`/api/complaints/${id}`)).json()).complaint.analysisState, { timeout: 20000 }).toBe('COMPLETE');
  return (await (await api.get(`/api/complaints/${id}`)).json()).complaint;
}

test('citizen reviews a limited cross-account match and associates their report', async ({ page, playwright }) => {
  test.setTimeout(60000);
  const rootApi = await playwright.request.newContext({ baseURL: 'http://localhost:5173' });
  try {
    await register(rootApi); await register(page.request);
    const latitude = 31 + Math.random(); const longitude = 74 + Math.random();
    const title = 'Deep pothole beside the park entrance';
    const text = 'A large pothole on the road beside the park entrance is dangerous for bicycles and passing vehicles.';
    const parent = await create(rootApi, title, `${text} Private owner note: silver notebook.`, latitude, longitude);
    await ready(rootApi, parent.complaintId);
    const child = await create(page.request, title, text, latitude + 0.0004, longitude);
    await page.goto(`/citizen/complaints/${child.complaintId}/analysis`);
    await expect(page.getByRole('heading', { name: 'AI analysis result', exact: true })).toBeVisible();
    await expect(page.getByText('Roads & Infrastructure', { exact: true })).toBeVisible();
    const card = page.locator('.similar-card').filter({ hasText: `#${parent.complaintId}` });
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: 'View existing complaint' }).click();
    const preview = page.getByRole('dialog', { name: 'Existing complaint summary' });
    await expect(preview).toBeVisible();
    await expect(preview).not.toContainText('silver notebook');
    await expect(preview).toContainText('Internal work evidence and review notes remain protected');
    await page.keyboard.press('Escape'); await expect(preview).toHaveCount(0);
    await expect(card.getByRole('button', { name: 'View existing complaint' })).toBeFocused();
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await card.getByRole('button', { name: 'Add my report' }).click();
    await expect(page.getByRole('heading', { name: `Associated with #${parent.complaintId}` })).toBeVisible();
    await expect(page.locator('.associated-report')).toContainText('2 reports from 2 citizens');
    await page.reload();
    await expect(page.locator('.associated-report')).toContainText('2 reports from 2 citizens');
    expect((await page.request.get(`/api/complaints/${parent.complaintId}`)).status()).toBe(404);
    const root = (await (await rootApi.get(`/api/complaints/${parent.complaintId}`)).json()).complaint;
    expect(root.duplicateCount).toBe(1);
    await page.getByRole('link', { name: 'View saved complaint' }).click();
    await expect(page.getByText(/You associated this report with/)).toBeVisible();
  } finally { await rootApi.dispose(); }
});

test('different descriptions produce different scores, departments and explanations', async ({ page }) => {
  test.setTimeout(60000);
  await register(page.request);
  const first = await create(page.request, 'Garbage bags beside a quiet lane', 'A few garbage bags have been left beside a quiet lane and need collection.', 20 + Math.random(), 70 + Math.random());
  const low = await ready(page.request, first.complaintId);
  const second = await create(page.request, 'Major collision at a school junction', 'A bus crash has left people injured and trapped at a crowded school junction. Urgent help is needed.', 20 + Math.random(), 70 + Math.random());
  const high = await ready(page.request, second.complaintId);
  expect(high.urgencyScore).toBeGreaterThan(low.urgencyScore);
  expect(low.departmentName).toBe('Sanitation'); expect(high.departmentName).toBe('Emergency / Traffic');
  await page.goto(`/citizen/complaints/${second.complaintId}/analysis`);
  await expect(page.locator('.urgency-pill.high')).toHaveText('HIGH');
  await page.getByText('How this result was calculated', { exact: true }).click();
  await expect(page.getByText('Accident indicators', { exact: true })).toBeVisible();
  await expect(page.getByText(/not validated model accuracy/)).toBeVisible();
  await expect(page.getByText(/Not measured population density/)).toBeVisible();
  await page.goto(`/citizen/complaints/${first.complaintId}/analysis`);
  await expect(page.locator('.urgency-pill.low')).toHaveText('LOW');
  await expect(page.getByText(/No eligible similar reports found/)).toBeVisible();
});

test('match lookup and association failures remain visible and can be retried', async ({ page }) => {
  test.setTimeout(60000);
  await register(page.request);
  const latitude = 29 + Math.random(); const longitude = 72 + Math.random();
  const title = 'Pothole at the garden entrance';
  const description = 'A deep pothole on the road at the garden entrance makes passing difficult for bicycles and vehicles.';
  const parent = await create(page.request, title, description, latitude, longitude);
  await ready(page.request, parent.complaintId);
  const child = await create(page.request, title, description, latitude + 0.0004, longitude);
  await ready(page.request, child.complaintId);
  await page.route(`**/api/complaints/${child.complaintId}/similar`, route => route.fulfill({
    status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'Match lookup is temporarily unavailable.' }),
  }), { times: 1 });
  await page.goto(`/citizen/complaints/${child.complaintId}/analysis`);
  await expect(page.getByRole('alert')).toContainText('Match lookup is temporarily unavailable.');
  await expect(page.getByText(/No eligible similar reports found/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Refresh matches' }).click();
  const card = page.locator('.similar-card').filter({ hasText: `#${parent.complaintId}` });
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'View existing complaint' }).click();
  await page.route(`**/api/complaints/${child.complaintId}/upvote`, route => route.fulfill({
    status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'Association is temporarily unavailable.' }),
  }), { times: 1 });
  await page.getByRole('dialog').getByRole('button', { name: 'Add my report' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('alert')).toContainText('Association is temporarily unavailable.');
  await expect(card.getByRole('button', { name: 'View existing complaint' })).toBeFocused();
  await card.getByRole('button', { name: 'Add my report' }).click();
  await expect(page.locator('.associated-report')).toContainText('2 reports from 1 citizen');
  await page.goto(`/citizen/complaints/${parent.complaintId}`);
  await expect(page.locator('.associated-report')).toContainText('2 reports from 1 citizen');
  await expect(page.locator('.similar-panel')).toHaveCount(0);
});
