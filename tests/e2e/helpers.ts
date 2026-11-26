import { type Page } from '@playwright/test';

// Exercise the real credential form; public role shortcuts have been removed.
export async function signInForm(page: Page, role: 'citizen' | 'officer' | 'admin') {
  await page.getByLabel('Email address').fill(`${role}@shinrai.demo`);
  await page.getByLabel('Password', { exact: true }).fill('Shinrai@123');
  await page.getByRole('button', { name: 'Sign in to your workspace' }).click();
}
