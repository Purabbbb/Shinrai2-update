import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=', 'base64');

test('demo map, density, notifications and field account administration are connected', async ({ page, playwright }) => {
  test.setTimeout(150000); await page.route('https://tile.openstreetmap.org/**', route => route.fulfill({ contentType: 'image/png', body: png }));
  expect((await page.request.post('/api/auth/login', { data: { email: 'admin@shinrai.demo', password: 'Shinrai@123' } })).status()).toBe(200);
  const seed = await page.request.post('/api/admin/demo', { data: {}, timeout: 100000 }); expect(seed.status()).toBe(200); expect((await seed.json()).total).toBe(30);
  await page.goto('/admin/map?demo=true'); await expect(page.locator('.map-toolbar')).toContainText('27'); await expect(page.locator('.map-issue-list>button')).toHaveCount(27);
  await page.getByRole('button', { name: 'Issue density', exact: true }).click(); await expect(page.locator('.density-marker').first()).toBeVisible();
  await page.getByLabel('Map category').selectOption('Pothole'); await expect(page.locator('.map-issue-list>button').first()).toContainText('Pothole');
  await page.locator('.map-issue-list>button').first().click(); await expect(page.locator('.map-selection')).toContainText('Pothole'); await expect(page.getByRole('link', { name: 'Open complaint', exact: true })).toBeVisible();
  await page.screenshot({ path: '.tools/screenshots/phase9-map.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 }); await page.locator('.sidebar').evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); await page.screenshot({ path: '.tools/screenshots/phase9-map-mobile.png', fullPage: true });
  const citizen = await playwright.request.newContext({ baseURL: 'http://localhost:5173' });
  try {
    expect((await citizen.post('/api/auth/register', { data: { name: 'Notification Browser', email: `notice-${randomUUID()}@example.com`, password: 'NoticeBrowser42' } })).status()).toBe(201);
    const submitted = await citizen.post('/api/complaints', { data: { clientRequestId: randomUUID(), title: 'Notification test pothole near the crossing', description: 'A pothole near this test crossing needs road inspection and maintenance.', location: { label: 'Private browser notification test location', latitude: 28.40237, longitude: 77.31329, source: 'MANUAL' } } }); expect(submitted.status()).toBe(201); const id = (await submitted.json()).complaint.complaintId;
    await page.goto('/admin/notifications'); await expect(page.locator('.notification-list')).toContainText(id, { timeout: 18000 });
    const notice = page.locator('.notification-list article').filter({ hasText: id }).filter({ hasText: 'Report received' }).first(); await notice.getByRole('button', { name: 'Mark read', exact: true }).click(); await expect(notice).toHaveClass('read');
    await page.reload(); await expect(page.locator('.notification-list article').filter({ hasText: id }).filter({ hasText: 'Report received' }).first()).toHaveClass('read');
    await page.screenshot({ path: '.tools/screenshots/phase9-notifications-mobile.png', fullPage: true });
    const ownNotices = await citizen.get('/api/notifications'); expect((await ownNotices.json()).notifications.some((item: any) => item.title.includes(id))).toBe(true);
  } finally { await citizen.dispose(); }
  await page.setViewportSize({ width: 1440, height: 1000 }); await page.goto('/admin/directory');
  await page.getByLabel('New officer name').fill('Browser Demo Officer'); await page.getByLabel('New officer email').fill(`team-${randomUUID()}@example.com`); await page.getByLabel('New officer password').fill('OfficerBrowserPass42');
  const department = await page.getByLabel('New officer department').locator('option').filter({ hasText: 'Emergency / Traffic' }).getAttribute('value'); await page.getByLabel('New officer department').selectOption(department!); await page.getByRole('button', { name: 'Create officer', exact: true }).click();
  const row = page.locator('.team-management tbody tr').filter({ hasText: 'Browser Demo Officer' }).last(); await expect(row).toBeVisible(); await row.getByRole('button', { name: 'Deactivate', exact: true }).click(); await expect(row.getByRole('button', { name: 'Activate', exact: true })).toBeVisible();
});

test('a real synthetic video is sampled, screened, reviewed and alerted without invented accident confidence', async ({ page }) => {
  test.setTimeout(150000); const browserErrors: string[] = []; page.on('pageerror', error => browserErrors.push(error.message));
  await page.route('https://tile.openstreetmap.org/**', route => route.fulfill({ contentType: 'image/png', body: png }));
  expect((await page.request.post('/api/auth/login', { data: { email: 'admin@shinrai.demo', password: 'Shinrai@123' } })).status()).toBe(200);
  await page.goto('/admin/cctv'); await page.getByRole('button', { name: 'Use synthetic traffic demo' }).click(); await expect(page.getByText('Selected: shinrai-synthetic-traffic.webm', { exact: true })).toBeVisible({ timeout: 15000 });
  await page.screenshot({ path: '.tools/screenshots/phase9-cctv-upload.png', fullPage: true });
  await page.getByRole('button', { name: 'Analyze video', exact: true }).click(); await expect(page).toHaveURL(/\/admin\/cctv\/[a-f0-9]{24}$/, { timeout: 60000 });
  await expect(page.getByRole('heading', { name: 'Motion candidates', exact: true })).toBeVisible({ timeout: 25000 });
  await expect(page.locator('.motion-candidates button').first()).toBeVisible(); await expect(page.locator('.detector-limits')).toContainText('not accident probability');
  await page.locator('.motion-candidates button').first().click(); expect(await page.locator('video').evaluate((video: HTMLVideoElement) => video.currentTime)).toBeGreaterThan(0);
  const id = page.url().split('/').pop()!; const details = (await (await page.request.get(`/api/cctv/incidents/${id}`)).json()).incident;
  expect(details.result.framesAnalyzed).toBeGreaterThan(5); expect(details.result.trainedModel).toBe(false); expect((await page.request.get(details.video.url)).status()).toBe(200);
  await page.getByLabel('Review notes', { exact: true }).fill('Synthetic demonstration: the reviewer confirms the generated motion event for testing.'); await page.getByRole('button', { name: 'Confirm incident', exact: true }).click(); await expect(page.getByText('Incident confirmed by reviewer', { exact: true })).toBeVisible();
  await page.getByLabel('Alert notes', { exact: true }).fill('Send this synthetic incident to the in-app demonstration alert queue.');
  await page.route(`**/api/cctv/incidents/${id}/action`, async route => { const result = await route.fetch(); expect(result.status()).toBe(200); await route.abort('failed'); }, { times: 1 });
  await page.getByRole('button', { name: 'Send in-app alert' }).click(); await expect(page.getByRole('alert')).toContainText('Cannot reach SHINRAI'); await page.getByRole('button', { name: 'Send in-app alert' }).click(); await expect(page.getByRole('heading', { name: 'In-app alert queued' })).toBeVisible();
  await page.reload(); await expect(page.getByRole('heading', { name: 'In-app alert queued' })).toBeVisible();
  await page.screenshot({ path: '.tools/screenshots/phase9-cctv-review.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 }); await page.locator('.sidebar').evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished))); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); await page.screenshot({ path: '.tools/screenshots/phase9-cctv-mobile.png', fullPage: true });
  await expect.poll(async () => (await (await page.request.get('/api/notifications')).json()).notifications.filter((item: any) => item.type === 'CCTV_ALERT' && item.path.endsWith(id)).length, { timeout: 10000 }).toBe(1);
  expect(browserErrors).toEqual([]);
});
