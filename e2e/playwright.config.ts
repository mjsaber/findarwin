import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';

// Absolute path avoids the schema's relative-path resolution quirk.
const E2E_DB = path.resolve(__dirname, '../server/prisma/e2e.db');
const DB_URL = `file:${E2E_DB}`;
const SERVER_DIR = path.resolve(__dirname, '../server');
const CLIENT_DIR = path.resolve(__dirname, '../client');

// The server command migrates + seeds the e2e DB and THEN starts, so the server
// only ever connects to a fully-prepared database (Playwright does not
// guarantee globalSetup finishes before webServers boot). Deterministic +
// offline: fake AI, empty ACCESS_URL so no real SimpleFIN network sync runs.
const serverCmd = [
  `cd "${SERVER_DIR}"`,
  `DATABASE_URL="${DB_URL}" npx prisma migrate deploy`,
  `DATABASE_URL="${DB_URL}" npx ts-node scripts/seed-e2e.ts`,
  `DATABASE_URL="${DB_URL}" E2E_FAKE_AI=1 ACCESS_URL= DISABLE_SCHEDULER=1 PORT=3001 npm start`,
].join(' && ');

const clientCmd = `cd "${CLIENT_DIR}" && npm run build && npm run preview -- --port 5180 --strictPort`;

export default defineConfig({
  testDir: './tests',
  testIgnore: ['**/_*.spec.ts'],
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  // 0 retries: the stack is offline/deterministic, and one test mutates the
  // seeded DB (label assignment), so a retry would run against mutated state.
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5180',
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: serverCmd,
      url: 'http://localhost:3001/health',
      reuseExistingServer: false,
      timeout: 90_000,
    },
    {
      command: clientCmd,
      url: 'http://localhost:5180',
      reuseExistingServer: false,
      timeout: 90_000,
    },
  ],
});
