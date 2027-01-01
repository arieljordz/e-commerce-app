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
  // Tests can run side by side (each has its own products and customers), but one at a time
  // keeps a developer machine responsive and takes about as long.
  workers: isCI ? 2 : 1,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [[isCI ? 'github' : 'list'], ['html', { open: 'never' }]],
  use: {
    baseURL: BASE_URL,
    locale: 'en-PH',
    timezoneId: 'Asia/Manila',
    // Only wakeUp.spec.js needs the service worker; elsewhere it could serve stale files.
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, testIgnore: /backup\.spec/ },
    // The phone layout has its own buy and checkout bars; only tests tagged @mobile run here.
    { name: 'mobile', use: { ...devices['Pixel 7'] }, grep: /@mobile/ },
    // Replaces all data, so it waits until the other tests are done.
    {
      name: 'backup',
      use: { ...devices['Desktop Chrome'] },
      testMatch: /backup\.spec/,
      dependencies: ['desktop', 'mobile'],
    },
  ],
});
