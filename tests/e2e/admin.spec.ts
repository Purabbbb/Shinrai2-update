import { test, expect, type APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';
const photo = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=', 'base64');

test('connected admin review returns work, preserves evidence, verifies closure and updates citizen counts', async ({ page, browser }) => {
  test.setTimeout(180000);
  const citizenContext = await browser.newContext({ baseURL: 'http://localhost:5173' }); const officerContext = await browser.newContext({ baseURL: 'http://localhost:5173' });
  const citizenPage = await citizenContext.newPage(); const officerPage = await officerContext.newPage();
  for (const context of [page.context(), citizenContext, officerContext]) await context.route('https://tile.openstreetmap.org/**', route => route.fulfill({ contentType: 'image/png', body: photo }));
  const citizen = citizenContext.request, officer = officerContext.request, admin = page.request;
  try {
    expect((await citizen.post('/api/auth/register', { data: { name: 'Phase Six Citizen', email: `review-${randomUUID()}@example.com`, password: 'ReviewWorkflow42' } })).status()).toBe(201);
    expect((await officer.post('/api/auth/login', { data: { email: 'officer@shinrai.demo', password: 'Shinrai@123' } })).status()).toBe(200);
    expect((await admin.post('/api/auth/login', { data: { email: 'admin@shinrai.demo', password: 'Shinrai@123' } })).status()).toBe(200);
    const input = { title: 'Pothole outside phase six demonstration ground', description: 'A large pothole on the road creates an unsafe surface for vehicles approaching the demonstration ground.', location: { label: 'Phase six demonstration ground', latitude: 22 + Math.random(), longitude: 76 + Math.random(), source: 'MANUAL' } };
    async function create() {
      const response = await citizen.post('/api/complaints', { data: { ...input, clientRequestId: randomUUID() } }); expect(response.status()).toBe(201);
      const item = (await response.json()).complaint;
      await expect.poll(async () => (await (await citizen.get(`/api/complaints/${item.complaintId}`)).json()).complaint.analysisState, { timeout: 25000 }).toBe('COMPLETE'); return item.complaintId as string;
    }
    const id = await create(); const linkedId = await create();
    expect((await citizen.post(`/api/complaints/${linkedId}/upvote`, { data: { parentComplaintId: id } })).status()).toBe(200);
    await page.goto(`/admin/complaints/${id}`);
    const config = await (await admin.get('/api/admin/config')).json(); const assigned = config.officers.find((item: any) => item.name === 'Vikram Singh');
    await page.getByLabel('Responsible officer').selectOption(assigned.id); await page.getByRole('button', { name: 'Assign officer', exact: true }).click();
    await expect(page.locator('.complaint-detail-title .complaint-status')).toContainText('Assigned');
    async function saved() { return (await (await officer.get(`/api/complaints/${id}`)).json()).complaint; }
    async function command(context: APIRequestContext, action: string, notes?: string) {
      const record = await saved(); const response = await context.post(`/api/complaints/${id}/work`, { data: { requestId: randomUUID(), expectedVersion: record.workVersion, action, ...(notes ? { notes } : {}) } }); expect(response.status()).toBe(200);
    }
    async function upload(stage: string) {
      const record = await saved(); const response = await officer.post(`/api/complaints/${id}/work-evidence`, { multipart: { requestId: randomUUID(), expectedVersion: String(record.workVersion), stage, image: { name: `${stage}.png`, mimeType: 'image/png', buffer: photo } } }); expect(response.status()).toBe(200);
    }
    await command(officer, 'ACCEPT'); await upload('BEFORE'); await command(officer, 'START'); await upload('AFTER'); await command(officer, 'SUBMIT_RESOLUTION', 'Initial test repair completed and photographs submitted for quality review.');
    // No page reload: polling or window focus refresh picks up the officer's submission.
    await page.bringToFront(); await expect(page.getByRole('heading', { name: 'Review this resolution' })).toBeVisible({ timeout: 22000 });
    const rejectedPhoto = (await saved()).workEvidence.find((item: any) => item.stage === 'AFTER').url;
    const rejection = 'The repaired edge remains uneven. Please level the surface and upload a fresh after photo.';
    await page.getByLabel('Review notes / reason').fill(rejection);
    await page.getByRole('button', { name: 'Return for rework' }).click(); await expect(page.locator('.complaint-detail-title .complaint-status')).toContainText('In Progress');
    await officerPage.goto(`/officer/complaints/${id}`); await expect(officerPage.locator('.rework-banner')).toContainText(rejection);
    await expect(officerPage.getByRole('button', { name: 'Submit resolution', exact: true })).toBeDisabled();
    await expect(officerPage.getByLabel('Before photo', { exact: true })).toBeVisible();
    await officerPage.getByLabel('After photo', { exact: true }).setInputFiles({ name: 'corrected.png', mimeType: 'image/png', buffer: photo });
    await officerPage.getByRole('button', { name: 'Save after photo' }).click();
    await officerPage.getByLabel('Resolution notes', { exact: true }).fill('The uneven edge has been levelled and compacted. Fresh evidence is attached for the second review.');
    await officerPage.getByRole('button', { name: 'Submit resolution', exact: true }).click(); await expect(officerPage.locator('.complaint-detail-title .complaint-status')).toContainText('Verification Pending');
    expect((await citizen.get(rejectedPhoto)).status()).toBe(200);
    const denied = await officer.post(`/api/complaints/${id}/review`, { data: { requestId: randomUUID(), expectedVersion: (await saved()).workVersion, decision: 'VERIFY', notes: 'Officer cannot verify their own work.' } }); expect(denied.status()).toBe(403);
    await citizenPage.goto('/citizen/dashboard'); await expect(citizenPage.locator('.stat-card').filter({ hasText: 'Open complaints' }).locator('strong')).toHaveText('2');
    await page.bringToFront(); await expect(page.getByRole('heading', { name: 'Review this resolution' })).toBeVisible({ timeout: 22000 });
    const verification = 'Corrected surface and both submitted photographs reviewed. The reported issue is resolved.';
    await page.getByLabel('Review notes / reason').fill(verification);
    await page.screenshot({ path: '.tools/screenshots/phase6-verification.png', fullPage: true });
    const beforeMetrics = (await (await admin.get('/api/analytics/overview')).json()).stats;
    // The server commits, but the browser loses the response. Polling must not erase the retry form.
    await page.route(`**/api/complaints/${id}/review`, async route => { const response = await route.fetch(); expect(response.status()).toBe(200); await route.abort('failed'); }, { times: 1 });
    await page.getByRole('button', { name: 'Verify resolution', exact: true }).click(); await expect(page.getByRole('alert')).toContainText('Cannot reach SHINRAI');
    const pollResponse = page.waitForResponse(response => response.url().includes(`/api/admin/complaints/${id}`) && response.request().method() === 'GET', { timeout: 22000 }); await pollResponse;
    await expect(page.getByLabel('Review notes / reason')).toHaveValue(verification);
    await page.getByRole('button', { name: 'Verify resolution', exact: true }).click(); await expect(page.getByText('Verified and closed', { exact: true })).toBeVisible();
    const final = await saved(); expect(final.status).toBe('RESOLVED'); expect(final.resolutionReviews.map((review: any) => review.decision)).toEqual(['REJECTED', 'VERIFIED']);
    expect(final.events.filter((event: any) => event.type === 'RESOLUTION_VERIFIED')).toHaveLength(1);
    await citizenPage.bringToFront(); await expect(citizenPage.locator('.stat-card').filter({ hasText: 'Resolved complaints' }).locator('strong')).toHaveText('2', { timeout: 22000 });
    await expect(citizenPage.locator('.stat-card').filter({ hasText: 'Open complaints' }).locator('strong')).toHaveText('0');
    await citizenPage.goto(`/citizen/complaints/${linkedId}`); await expect(citizenPage.locator('.complaint-detail-title .complaint-status')).toHaveText('Resolved');
    await citizenPage.goto(`/citizen/complaints/${id}`); await expect(citizenPage.locator('.review-history')).toContainText(verification);
    await page.goto('/admin/dashboard'); const afterMetrics = (await (await admin.get('/api/analytics/overview')).json()).stats;
    expect(afterMetrics.resolved).toBe(beforeMetrics.resolved + 1); expect(afterMetrics.open).toBe(beforeMetrics.open - 1); expect(afterMetrics.total).toBe(beforeMetrics.total);
    await expect(page.locator('.stat-card').filter({ hasText: 'Resolved issues' }).locator('strong')).toHaveText(String(afterMetrics.resolved));
    await page.getByLabel('Trend period').selectOption('7'); await expect(page.locator('.trend-chart svg [role="button"]')).toHaveCount(7);
    await page.locator('.trend-chart svg [role="button"]').last().focus(); await expect(page.locator('.chart-readout')).toContainText('submitted');
    await page.screenshot({ path: '.tools/screenshots/phase6-dashboard.png', fullPage: true });
    await page.goto(`/admin/complaints?search=${id}&status=RESOLVED`); await expect(page.locator('.admin-table tbody tr')).toHaveCount(1);
    await page.getByLabel('Category', { exact: true }).selectOption('Garbage'); await expect(page.getByRole('heading', { name: 'No reports match these filters.' })).toBeVisible();
    await page.getByRole('button', { name: 'Clear filters' }).click(); await page.getByLabel('Search complaints').fill(id); await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.locator('.admin-table tbody tr')).toHaveCount(1);
    await page.setViewportSize({ width: 390, height: 844 }); await page.locator('.sidebar').evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: '.tools/screenshots/phase6-queue-mobile.png', fullPage: true });
    await page.goto('/admin/analytics'); await expect(page.locator('.trend-chart svg')).toBeVisible(); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: '.tools/screenshots/phase6-analytics-mobile.png', fullPage: true });
  } finally { await citizenContext.close(); await officerContext.close(); }
});

test('SLA rule editor saves and reloads a versioned target; dashboard recovers from an API outage', async ({ page }) => {
  test.setTimeout(60000);
  expect((await page.request.post('/api/auth/login', { data: { email: 'admin@shinrai.demo', password: 'Shinrai@123' } })).status()).toBe(200);
  const original = (await (await page.request.get('/api/admin/config')).json()).slaRules.find((rule: any) => rule.priority === 'LOW');
  try {
    await page.goto('/admin/sla'); const form = page.locator('.sla-editor').filter({ hasText: 'LOW' });
    await form.getByLabel('LOW target hours').fill(String(original.hours === 720 ? 719 : original.hours + 1)); await form.getByRole('button', { name: 'Save rule' }).click();
    await expect(form.getByRole('button', { name: 'Save rule' })).toBeDisabled(); await page.reload();
    await expect(page.getByLabel('LOW target hours')).toHaveValue(String(original.hours === 720 ? 719 : original.hours + 1));
    await page.screenshot({ path: '.tools/screenshots/phase6-sla.png', fullPage: true });
  } finally {
    const current = (await (await page.request.get('/api/admin/config')).json()).slaRules.find((rule: any) => rule.priority === 'LOW');
    if (current.hours !== original.hours) expect((await page.request.post('/api/admin/sla-rules', { data: { priority: 'LOW', hours: original.hours, expectedVersion: current.version } })).status()).toBe(200);
  }
  await page.route('**/api/analytics/overview*', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'Analytics temporarily unavailable.' }) }));
  await page.goto('/admin/dashboard'); await expect(page.getByText('Analytics temporarily unavailable.', { exact: true })).toBeVisible();
  await page.unroute('**/api/analytics/overview*'); await page.getByRole('button', { name: 'Refresh', exact: true }).click(); await expect(page.locator('.admin-metrics .stat-card')).toHaveCount(6);
});
