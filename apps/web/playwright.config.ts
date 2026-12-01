import { defineConfig, devices } from '@playwright/test';

/** Expects api + ws + web to be running (npm run dev). WEB_URL defaults to the dev server. */
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  retries: 0,
  use: {
    baseURL: process.env.WEB_URL ?? 'http://localhost:3000',
    trace: 'retain-on-failure',
    // Use an installed Chrome if present; otherwise run `npx playwright install chromium`.
    channel: process.env.PW_CHANNEL ?? 'chrome',
  },
  projects: [{ name: 'desktop', use: { ...devices['Desktop Chrome'], channel: process.env.PW_CHANNEL ?? 'chrome' } }],
});
