import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Starts one in-memory MongoDB replica set for the whole run (tests never touch Atlas).
    globalSetup: ['./tests/support/globalSetup.js'],
    testTimeout: 20_000,
    hookTimeout: 120_000,
  },
});
