import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: 'http://localhost:5173', browserName: 'chromium', channel: 'chrome', trace: 'retain-on-failure',
    // Avoid a separate GPU helper process in restricted Windows environments.
    launchOptions: { args: process.platform === 'win32' ? ['--in-process-gpu'] : [] },
  },
  // Start npm run dev in another terminal. Tests intentionally use the actual API and MongoDB.
  reporter: 'list',
});
