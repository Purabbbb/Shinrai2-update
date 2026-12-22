import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';

const BASE = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:5173';
const FORBIDDEN_TEXT_RE =
  /Architectural placeholder|swap with|CAMPUS_[A-Z_]+|Groq|\bRAG\b|SHINRAI|TODO|lorem|Pending University/i;

test.describe('MRU Public Landing Page', () => {
  test('meets all visual, layout, accessibility, copy and interactive quality gates', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const txt = msg.text();
        if (!txt.includes('401 (Unauthorized)') && !txt.includes('ERR_NAME_NOT_RESOLVED')) errors.push(txt);
      }
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });

    await expect(page.getByRole('heading', { level: 1 })).toContainText('Report it once.');
    await expect(page.getByRole('button', { name: 'Log in' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Report an issue' }).first()).toBeVisible();

    // 1. Rendered text must not contain forbidden internal/placeholder strings
    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toMatch(FORBIDDEN_TEXT_RE);

    // 2. No stat tile shows "0" on first paint
    const statValues = await page.locator('.lp-stat-value').allInnerTexts();
    for (const val of statValues) {
      expect(val.trim()).not.toBe('0');
    }

    // 3. All sections share the same left edge within 1px
    const leftEdges = await page.locator('.landing .lp-container').evaluateAll((els) =>
      els.map((el) => Math.round(el.getBoundingClientRect().left))
    );
    const firstLeft = leftEdges[0];
    for (const left of leftEdges) {
      expect(Math.abs(left - firstLeft)).toBeLessThanOrEqual(1);
    }

    // 4. Automated accessibility audit (no serious or critical violations)
    const axe = await new AxeBuilder({ page }).analyze();
    const severe = axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(severe, JSON.stringify(severe, null, 2)).toEqual([]);

    // Capture full-page desktop screenshot at 1440 without scrolling
    await page.screenshot({
      path: 'C:/Users/bhati/.gemini/antigravity/brain/9aad2b8b-449c-4d28-9e0b-c1ffac1ae289/scratch/landing_1440.png',
      fullPage: true,
    });

    // 5. No horizontal overflow at 1440, 1024, 768, 390
    for (const width of [1440, 1024, 768, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.waitForTimeout(150);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(overflow, `Horizontal overflow at width ${width}`).toBe(false);
    }

    // Capture full-page mobile screenshot at 390
    await page.screenshot({
      path: 'C:/Users/bhati/.gemini/antigravity/brain/9aad2b8b-449c-4d28-9e0b-c1ffac1ae289/scratch/landing_390.png',
      fullPage: true,
    });

    // Mobile navbar drawer works at 390px
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    await expect(page.getByRole('dialog', { name: 'Navigation menu' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Navigation menu' })).toBeHidden();

    // Back to desktop for interactive checks
    await page.setViewportSize({ width: 1440, height: 900 });

    // Triage demo: Hinglish sample -> IT & Academic Systems
    const demoInput = page.locator('#lp-demo-input');
    await demoInput.fill('K Block me wifi nahi chal raha');
    await expect(page.locator('.lp-demo-result')).toContainText('IT & Academic Systems');

    // Triage demo: crisis phrase -> emergency contacts
    await demoInput.fill('I feel suicidal and need help');
    await expect(page.locator('.lp-demo-result')).toContainText('If this is an emergency, call now');

    // Role tabs keyboard navigation
    const studentTab = page.getByRole('tab', { name: 'Student' });
    await studentTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'Faculty' })).toHaveAttribute('aria-selected', 'true');

    // Hero interactive ticket preview stages
    await page.getByRole('button', { name: 'Fixed', exact: true }).click();
    await expect(page.locator('.lp-ticket-glass')).toContainText('Confirmed working by student');

    // Gallery lightbox open & close via ESC
    await page.getByRole('button', { name: /View Admin and Academic Wing/i }).click();
    await expect(page.getByRole('dialog', { name: /Admin and Academic Wing/i })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: /Admin and Academic Wing/i })).toBeHidden();

    // Hero inline form: emergency text shows contacts, does not navigate
    const heroInput = page.locator('#lp-hero-issue-input');
    await heroInput.fill('Someone fainted near K block');
    await page.locator('.lp-hero-form button[type="submit"]').click();
    await expect(page.locator('.lp-hero-copy')).toContainText('If this is an emergency, call now');
    await expect(page).toHaveURL(`${BASE}/`);

    // Hero inline form: normal text navigates to login?next=/student/report
    await heroInput.fill('Projector not working in K 204');
    await page.locator('.lp-hero-form button[type="submit"]').click();
    await expect(page).toHaveURL(/\/login\?next=%2Fstudent%2Freport|\/login\?next=\/student\/report/);

    // Return home and test Command palette (Ctrl+K)
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
    await page.keyboard.press('Control+k');
    const palette = page.getByRole('dialog', { name: 'Quick command palette' });
    await expect(palette).toBeVisible();
    await palette.getByRole('button', { name: /Login/i }).click();
    await expect(page).toHaveURL(/\/login$/);

    expect(errors).toEqual([]);
  });

  test('authenticated user sees Go to dashboard and reduced-motion disables animations', async ({ page }) => {
    const envText = readFileSync('.env', 'utf8');
    const demoPass = (envText.match(/^DEMO_PASSWORD=(.+)$/m)?.[1] || 'Shinrai@123').trim();

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`${BASE}/login?next=/student/report`, { waitUntil: 'networkidle' });
    await page.fill('input[type="email"]', 'purab@manavrachna.demo');
    await page.fill('input[type="password"]', demoPass);
    await page.click('button[type="submit"]');
    await page.waitForURL(`${BASE}/student/report`, { timeout: 15000 });

    await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
    await expect(page.getByRole('button', { name: 'Go to dashboard' }).first()).toBeVisible({ timeout: 10000 });

    const floatAnim = await page.locator('.lp-glass-card').first().evaluate((el) => getComputedStyle(el).animationName);
    expect(floatAnim).toBe('none');
  });
});
