import { defineConfig, devices } from '@playwright/test';
const navbarPort = process.env.CB_NAV_TEST === '1';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  // Browser failures were repeated twice per engine, turning a real layout
  // regression into 8+ minutes of retries. Keep one diagnostic retry and run
  // independent tests in parallel; the tests use isolated pages/contexts.
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: 'list',
  use: {
    baseURL: navbarPort ? 'http://localhost:5188' : 'http://localhost:5180',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    // Only the dedicated published-home smoke test needs the built Vite assets.
    // Legacy responsive tests run against the dev server exactly as before.
    command: navbarPort ? 'npm run dev -- --port 5188 --bypass-lock' : process.env.CB_HOME_PREVIEW
      ? 'npm run preview -- --host 127.0.0.1 --port 5180'
      : 'npm run dev',
    url: navbarPort ? 'http://localhost:5188' : 'http://localhost:5180',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
