import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=', 'base64');

test('all three dashboards follow assignment and direct resolution without manual reload, even after a lost response', async ({ browser }) => {
  test.setTimeout(180000);
  const admin = await browser.newContext(); const citizen = await browser.newContext(); const officer = await browser.newContext();
  const errors: string[] = [];
  try {
    for (const context of [admin, citizen, officer]) {
      await context.route('https://tile.openstreetmap.org/**', route => route.fulfill({ contentType: 'image/png', body: png }));
      context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
    }
    const origin = 'http://localhost:5173';
    expect((await admin.request.post(`${origin}/api/auth/login`, { data: { email: 'admin@shinrai.demo', password: 'Shinrai@123' } })).status()).toBe(200);
    expect((await officer.request.post(`${origin}/api/auth/login`, { data: { email: 'officer@shinrai.demo', password: 'Shinrai@123' } })).status()).toBe(200);
    expect((await citizen.request.post(`${origin}/api/auth/register`, { data: { name: 'Live Resolution Citizen', email: `live-resolution-${randomUUID()}@example.com`, password: 'LiveResolutionPass42' } })).status()).toBe(201);
    const adminPage = await admin.newPage(); const citizenPage = await citizen.newPage(); const officerPage = await officer.newPage();
    await adminPage.goto(`${origin}/admin/dashboard`); await expect(adminPage.locator('.workflow-board')).toBeVisible();
    await citizenPage.goto(`${origin}/citizen/dashboard`); await expect(citizenPage.getByRole('heading', { name: 'Recent complaints' })).toBeVisible();
    await officerPage.goto(`${origin}/officer/dashboard`); await expect(officerPage.getByRole('heading', { name: 'My assignments' })).toBeVisible();
    const submitted = await citizen.request.post(`${origin}/api/complaints`, { data: { clientRequestId: randomUUID(), title: 'Live dashboard pothole at the garden entrance',
      description: 'A deep pothole at the road crossing requires repair. Vehicles and bicycles swerve around the damaged road surface.',
      location: { label: 'Synthetic browser demonstration garden', latitude: 23 + Math.random(), longitude: 77 + Math.random(), source: 'MANUAL' } } });
    expect(submitted.status()).toBe(201); const id = (await submitted.json()).complaint.complaintId;
    await officerPage.getByRole('textbox', { name: 'Search tasks' }).fill(id); await officerPage.getByRole('button', { name: 'Search', exact: true }).click();
    const task = officerPage.locator('.task-card').filter({ hasText: id }); await expect(task).toHaveCount(0);
    // A real routed report reaches this officer's already-open dashboard before assignment.
    await officerPage.bringToFront();
    const departmentNotice = officerPage.locator('[data-notification-type="DEPARTMENT_COMPLAINT"]').filter({ hasText: id });
    await expect(departmentNotice).toBeVisible({ timeout: 30000 });
    await expect(departmentNotice).toContainText('Reported by: Live Resolution Citizen');
    await expect(departmentNotice).toContainText('Synthetic browser demonstration garden');
    const departmentNoticeId = await departmentNotice.getAttribute('data-notification-id');
    expect((await officer.request.get(`${origin}/api/complaints/${id}`)).status()).toBe(404);
    await departmentNotice.getByRole('link', { name: 'View complaint' }).click();
    await expect(officerPage).toHaveURL(`${origin}/community/reports/${id}`);
    await expect(officerPage.getByRole('heading', { name: 'Live dashboard pothole at the garden entrance' })).toBeVisible();
    const received = (await (await officer.request.get(`${origin}/api/notifications`)).json()).notifications;
    expect(received.find((notice: any) => notice.id === departmentNoticeId).readAt).toBeTruthy();
    await officerPage.goto(`${origin}/officer/dashboard?search=${id}`);
    const adminNotices = (await (await admin.request.get(`${origin}/api/notifications`)).json()).notifications;
    expect(adminNotices.filter((item: any) => item.type === 'SUBMITTED' && item.title.includes(id))).toHaveLength(1);
    await adminPage.bringToFront(); const board = adminPage.locator('.workflow-board'); const assignment = board.locator('.assignment-card').filter({ hasText: id });
    await expect(assignment).toBeVisible({ timeout: 20000 });
    // Search only after witnessing the new report arrive on the already-open overview.
    await board.getByRole('textbox', { name: 'Search workflow complaints' }).fill(id); await board.getByRole('button', { name: 'Find complaint' }).click();
    await expect(assignment.getByLabel('Responsible officer')).toBeVisible({ timeout: 30000 });
    const selected = await assignment.locator('option').filter({ hasText: 'Vikram Singh' }).getAttribute('value');
    await assignment.getByLabel('Responsible officer').selectOption(selected!); await assignment.getByRole('button', { name: 'Assign officer', exact: true }).click();
    await expect(assignment).toHaveCount(0); await board.getByRole('button', { name: /Assigned \/ In progress/ }).click();
    await expect(assignment).toContainText('Assigned to Vikram Singh'); await board.screenshot({ path: '.tools/screenshots/assignment-notification-board.png' });
    await citizenPage.bringToFront(); const report = citizenPage.locator('.complaint-card').filter({ hasText: id });
    await expect(report).toContainText('Assigned to Vikram Singh', { timeout: 15000 }); await expect(report.locator('.complaint-status')).toHaveText('Assigned');
    await officerPage.bringToFront(); await expect(task).toBeVisible({ timeout: 15000 });
    const workPage = await officer.newPage(); await workPage.goto(`${origin}/officer/complaints/${id}`);
    const notes = 'Demonstration repair completed and the crossing inspected for safe passage.';
    await workPage.getByLabel('Resolution notes (optional)', { exact: true }).fill(notes);
    await workPage.getByLabel('Proof image (optional)').setInputFiles({ name: 'invalid.txt', mimeType: 'text/plain', buffer: Buffer.from('not an image') });
    await expect(workPage.getByRole('button', { name: 'Mark as resolved', exact: true })).toBeDisabled();
    await workPage.getByLabel('Proof image (optional)').setInputFiles({ name: 'resolution-proof.png', mimeType: 'image/png', buffer: png });
    // The server saves the first attempt, but the browser never receives the response.
    await workPage.route(`**/api/complaints/${id}/resolve`, async route => { const saved = await route.fetch(); expect(saved.status()).toBe(200); await route.abort('failed'); }, { times: 1 });
    await workPage.getByRole('button', { name: 'Mark as resolved', exact: true }).click(); await expect(workPage.getByRole('alert')).toContainText('Cannot reach SHINRAI');
    await expect(workPage.getByLabel('Resolution notes (optional)', { exact: true })).toHaveValue(notes);
    expect(await workPage.getByLabel('Proof image (optional)').evaluate((input: HTMLInputElement) => input.files?.length)).toBe(1);
    await workPage.getByRole('button', { name: 'Mark as resolved', exact: true }).click();
    await expect(workPage.locator('.complaint-detail-title .complaint-status')).toHaveText('Resolved');
    await expect(workPage.locator('.resolution-receipt')).toContainText(notes);
    await workPage.setViewportSize({ width: 390, height: 844 });
    await workPage.locator('.sidebar').evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
    expect(await workPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await workPage.screenshot({ path: '.tools/screenshots/direct-resolution-mobile.png', fullPage: true });
    await citizenPage.bringToFront(); await expect(report.locator('.complaint-status')).toHaveText('Resolved', { timeout: 15000 });
    await expect(citizenPage.locator('.stat-card').filter({ hasText: 'Resolved complaints' }).locator('strong')).toHaveText('1');
    const closureNotice = citizenPage.locator('[data-notification-type="RESOLVED"]').filter({ hasText: id });
    await expect(closureNotice).toContainText('Resolved by: Vikram Singh');
    await expect(closureNotice).toContainText(notes);
    const closureId = await closureNotice.getAttribute('data-notification-id');
    const beforeRead = (await (await citizen.request.get(`${origin}/api/notifications`)).json()).notifications;
    // A read failure is visible and does not navigate away or mark the whole inbox read.
    await citizenPage.route(`**/api/notifications/${closureId}/read`, route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'Read state could not be saved. Please retry.' }) }), { times: 1 });
    await closureNotice.getByRole('link', { name: 'View complaint' }).click();
    await expect(citizenPage.getByRole('alert')).toContainText('Read state could not be saved');
    await expect(citizenPage).toHaveURL(`${origin}/citizen/dashboard`);
    await closureNotice.getByRole('link', { name: 'View complaint' }).click();
    await expect(citizenPage).toHaveURL(`${origin}/citizen/complaints/${id}`);
    await expect(citizenPage.locator('.resolution-facts')).toContainText('Vikram Singh');
    await expect(citizenPage.locator('.resolution-facts')).toContainText('Roads & Infrastructure');
    await expect(citizenPage.locator('.resolution-receipt')).toContainText(notes);
    await expect(citizenPage.getByRole('heading', { name: 'Complaint history' })).toBeVisible();
    const afterRead = (await (await citizen.request.get(`${origin}/api/notifications`)).json()).notifications;
    expect(afterRead.find((notice: any) => notice.id === closureId).readAt).toBeTruthy();
    for (const notice of beforeRead.filter((notice: any) => notice.id !== closureId)) expect(afterRead.find((item: any) => item.id === notice.id).readAt).toBe(notice.readAt);
    await citizenPage.setViewportSize({ width: 390, height: 844 });
    await citizenPage.locator('.sidebar').evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
    expect(await citizenPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await citizenPage.screenshot({ path: '.tools/screenshots/citizen-resolution-record.png', fullPage: true });
    await officerPage.bringToFront(); await expect(task).toHaveCount(0, { timeout: 15000 }); await officerPage.getByRole('button', { name: 'Resolved / Closed', exact: true }).click(); await expect(task.locator('.complaint-status')).toHaveText('Resolved');
    await adminPage.bringToFront(); await expect(assignment).toHaveCount(0, { timeout: 15000 }); await board.getByRole('button', { name: /Resolved \/ Closed/ }).click(); await expect(assignment.locator('.complaint-status')).toHaveText('Resolved'); await expect(assignment.locator('.sla-status')).toHaveText('Resolved');
    for (const context of [citizen, admin, officer]) {
      const notices = (await (await context.request.get(`${origin}/api/notifications`)).json()).notifications;
      for (const type of ['ASSIGNED', 'RESOLVED']) expect(notices.filter((item: any) => item.type === type && item.title.includes(id))).toHaveLength(1);
    }
    const saved = (await (await citizen.request.get(`${origin}/api/complaints/${id}`)).json()).complaint;
    expect(saved.resolutionMethod).toBe('DIRECT_OFFICER'); expect(saved.events.filter((event: any) => event.type === 'RESOLVED')).toHaveLength(1);
    expect((await citizen.request.get(origin + saved.workEvidence[0].url)).status()).toBe(200);
    expect(errors).toEqual([]);
  } finally { await admin.close(); await citizen.close(); await officer.close(); }
});
