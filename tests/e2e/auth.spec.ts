import { signInForm } from './helpers';
import { test, expect } from '@playwright/test';

test('credential role workflow, refresh persistence, server denial, and sign-out', async ({ page }) => {
  await page.goto('/admin/dashboard');
  await expect(page).toHaveURL(/\/admin\/login$/);
  await page.getByRole('link', { name: 'Citizen / officer sign-in' }).click();
  await signInForm(page, 'citizen');
  await expect(page).toHaveURL(/\/citizen\/dashboard$/);
  await expect(page.getByRole('heading', { name: /Welcome, Aarav/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: /Welcome, Aarav/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Report new issue' })).toHaveAttribute('href', '/citizen/report');
  const denied = await page.request.get('/api/admin/summary');
  expect(denied.status()).toBe(403);
  await page.goto('/admin/dashboard');
  await expect(page.getByRole('heading', { name: 'This workspace has a different role.' })).toBeVisible();
  await page.getByRole('link', { name: 'Go to my workspace' }).click();
  await page.getByRole('button', { name: 'Switch account' }).click();
  await signInForm(page, 'officer');
  await expect(page).toHaveURL(/\/officer\/dashboard$/);
  await expect(page.getByText('Roads & Infrastructure', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Switch account' }).click();
  await signInForm(page, 'admin');
  await expect(page).toHaveURL(/\/admin\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'Every issue. A clear next step.' })).toBeVisible();
  await page.getByRole('link', { name: 'Directory', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Workspace directory' })).toBeVisible();
  await page.getByRole('tab', { name: 'Departments' }).click();
  await expect(page.getByRole('tabpanel', { name: 'Departments' }).getByText('Water Department', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect((await page.request.get('/api/auth/me')).status()).toBe(401);
});

test('citizen can register, view their account, and sign back in', async ({ page }) => {
  const email = `browser-${Date.now()}@example.com`;
  await page.goto('/register');
  await page.getByLabel('Full name').fill('Browser Citizen');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('BrowserPass42');
  await page.getByRole('button', { name: 'Create citizen account' }).click();
  await expect(page).toHaveURL(/\/citizen\/dashboard$/);
  await page.getByRole('link', { name: 'My account', exact: true }).click();
  await expect(page.getByText(email, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('BrowserPass42');
  await page.getByRole('button', { name: 'Sign in to your workspace' }).click();
  await expect(page).toHaveURL(/\/citizen\/dashboard$/);
});

test('mobile landing and demo workspace have no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/about');
  await expect(page.getByRole('heading', { name: /From concern to completion/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await signInForm(page, 'citizen');
  await expect(page).toHaveURL(/\/citizen\/dashboard$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Open workspace navigation' }).click();
  await page.getByRole('link', { name: 'My account', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My account.' })).toBeVisible();
});
