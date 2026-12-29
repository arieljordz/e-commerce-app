import { defineConfig, devices } from '@playwright/test';
import { BASE_URL } from './tests/e2e/support/constants.js';

const isCI = Boolean(process.env.CI);

/**
 * Browser tests of the built store (docs/TEST_STRATEGY.md). globalSetup builds the client and
 * starts the API with an in-memory MongoDB: server/.env is never read, so these tests cannot
 * reach the production database, PayMongo, Cloudinary or a mail server.
 */
export default defineConfig({
  testDir: './tests/e2e',
  globalSetup: './tests/e2e/support/globalSetup.js',
  outputDir: './test-results',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  // Every test uses its own products and customers, so they can run side by side.
  workers: 2,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [[isCI ? 'github' : 'list'], ['html', { open: 'never' }]],
  use: {
    baseURL: BASE_URL,
    locale: 'en-PH',
    timezoneId: 'Asia/Manila',
    // The offline page has its own unit tests; here it could only serve stale files.
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    // The phone layout has its own buy and checkout bars; only tests tagged @mobile run here.
    { name: 'mobile', use: { ...devices['Pixel 7'] }, grep: /@mobile/ },
  ],
});
