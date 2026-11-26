import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=', 'base64');
test('admin assigns a real report, officer records work and citizen sees verification pending', async ({ page, playwright }) => {
  test.setTimeout(120000);
  await page.route('https://tile.openstreetmap.org/**', route => route.fulfill({ contentType: 'image/png', body: png }));
  const citizen = await playwright.request.newContext({ baseURL: 'http://localhost:5173' });
  try {
    const registration = await citizen.post('/api/auth/register', { data: { name: 'Field Workflow Citizen', email: `field-${randomUUID()}@example.com`, password: 'FieldWorkflow42' } });
    expect(registration.status()).toBe(201);
    const response = await citizen.post('/api/complaints', { data: { clientRequestId: randomUUID(), title: 'Deep pothole beside the community garden',
      description: 'A deep pothole on the road beside the community garden causes bicycles and vehicles to swerve dangerously.',
      location: { label: 'Community garden entrance, demonstration site', latitude: 23 + Math.random(), longitude: 78 + Math.random(), source: 'MANUAL' } } });
    expect(response.status()).toBe(201); const { complaint } = await response.json(); const id = complaint.complaintId;
    await expect.poll(async () => (await (await citizen.get(`/api/complaints/${id}`)).json()).complaint.analysisState, { timeout: 20000 }).toBe('COMPLETE');
    expect((await page.request.post('/api/auth/login', { data: { email: 'admin@shinrai.demo', password: 'Shinrai@123' } })).status()).toBe(200);
    await page.goto('/admin/assignments');
    await page.getByRole('textbox', { name: 'Search assignments' }).fill(id); await page.getByRole('button', { name: 'Search', exact: true }).click();
    const assignment = page.locator('.assignment-card').filter({ hasText: id }); await expect(assignment).toBeVisible();
    const officerId = await assignment.locator('option').filter({ hasText: 'Vikram Singh' }).getAttribute('value');
    await assignment.getByLabel('Responsible officer').selectOption(officerId!);
    await page.screenshot({ path: '.tools/screenshots/phase5-assignment-desk.png', fullPage: true });
    await assignment.getByRole('button', { name: 'Assign officer', exact: true }).click(); await expect(assignment).toHaveCount(0);

    expect((await page.request.post('/api/auth/login', { data: { email: 'officer@shinrai.demo', password: 'Shinrai@123' } })).status()).toBe(200);
    await page.goto('/officer/tasks');
    const beforeStats = (await (await page.request.get('/api/officer/summary')).json()).stats;
    await page.getByRole('textbox', { name: 'Search tasks' }).fill(id); await page.getByRole('button', { name: 'Search', exact: true }).click();
    const task = page.locator('.task-card').filter({ hasText: id }); await expect(task).toBeVisible();
    await task.getByRole('link', { name: 'Open task' }).click();
    await page.getByRole('button', { name: 'Accept assignment' }).click(); await expect(page.getByRole('button', { name: 'Start work' })).toBeDisabled();
    await page.getByLabel('Before photo', { exact: true }).setInputFiles({ name: 'before-work.png', mimeType: 'image/png', buffer: png });
    // Retain the selected file if the first upload request fails.
    await page.route(`**/api/complaints/${id}/work-evidence`, route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'Evidence upload is temporarily unavailable.' }) }), { times: 1 });
    await page.getByRole('button', { name: 'Save before photo' }).click();
    await expect(page.getByRole('alert')).toContainText('Evidence upload is temporarily unavailable.');
    expect(await page.getByLabel('Before photo', { exact: true }).evaluate((input: HTMLInputElement) => input.files?.length)).toBe(1);
    await page.getByRole('button', { name: 'Save before photo' }).click(); await expect(page.getByRole('button', { name: 'Start work' })).toBeEnabled();
    await page.getByRole('button', { name: 'Start work' }).click();
    await page.getByLabel('Add work notes').fill('Work area secured. Damaged material removed and the surface prepared.');
    await page.getByRole('button', { name: 'Save work note' }).click(); await expect(page.locator('.saved-work-notes')).toContainText('surface prepared');
    await page.getByLabel('After photo', { exact: true }).setInputFiles({ name: 'after-work.png', mimeType: 'image/png', buffer: png });
    await page.getByRole('button', { name: 'Save after photo' }).click();
    await expect(page.getByRole('img', { name: 'After work evidence', exact: true })).toBeVisible();
    const resolution = 'The pothole was filled and compacted, the road surface levelled, and the area cleared for safe passage.';
    await page.getByLabel('Resolution notes', { exact: true }).fill(resolution);
    // Save on the server but lose its response. Retrying must return the same receipt.
    await page.route(`**/api/complaints/${id}/work`, async route => { const saved = await route.fetch(); expect(saved.status()).toBe(200); await route.abort('failed'); }, { times: 1 });
    await page.getByRole('button', { name: 'Submit resolution', exact: true }).click(); await expect(page.getByRole('alert')).toContainText('Cannot reach SHINRAI');
    await expect(page.getByLabel('Resolution notes', { exact: true })).toHaveValue(resolution);
    await page.getByRole('button', { name: 'Submit resolution', exact: true }).click();
    await expect(page.locator('.complaint-detail-title .complaint-status')).toContainText('Verification Pending');
    await expect(page.getByRole('button', { name: 'Submit resolution', exact: true })).toHaveCount(0);
    await page.reload(); await expect(page.locator('.resolution-receipt')).toContainText(resolution);
    await page.locator('.work-record').screenshot({ path: '.tools/screenshots/phase5-work-record.png' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.sidebar').evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
    await expect.poll(() => page.locator('.sidebar').evaluate(element => element.getBoundingClientRect().right)).toBeLessThanOrEqual(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: '.tools/screenshots/phase5-officer-mobile.png', fullPage: true });
    const afterStats = (await (await page.request.get('/api/officer/summary')).json()).stats;
    expect(afterStats.awaitingVerification).toBe(beforeStats.awaitingVerification + 1); expect(afterStats.completed).toBe(beforeStats.completed);
    const result = (await (await citizen.get(`/api/complaints/${id}`)).json()).complaint;
    expect(result.status).toBe('VERIFICATION_PENDING'); expect(result.resolvedAt).toBeNull(); expect(result.resolution.notes).toBe(resolution);
    expect(result.events.filter((event: { type: string }) => event.type === 'RESOLUTION_SUBMITTED')).toHaveLength(1);
    for (const evidence of result.workEvidence) expect((await citizen.get(evidence.url)).status()).toBe(200);

    // The connected admin review screen is now available in Phase 6.
    await page.request.post('/api/auth/login', { data: { email: 'admin@shinrai.demo', password: 'Shinrai@123' } });
    await page.goto(`/admin/assignments/${id}`); await expect(page.locator('.resolution-receipt')).toContainText('Awaiting administrator verification');
    await expect(page.getByRole('button', { name: 'Verify resolution', exact: true })).toBeDisabled();
  } finally { await citizen.dispose(); }
});
