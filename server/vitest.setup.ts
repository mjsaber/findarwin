import { copyFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { __setAiProviderForTests } from './src/services/ai.provider';

/**
 * Per-worker test database isolation.
 *
 * Each Vitest worker gets its own copy of the migrated template DB (built in
 * test/globalSetup.ts), so workers can run in parallel without clobbering each
 * other. The copy happens once per worker; suites clean the tables they touch
 * (existing pattern) or call resetDb() from test/resetDb.ts.
 *
 * DATABASE_URL is set here — BEFORE src/prisma.ts is imported — because the
 * Prisma client reads the URL lazily on first access. Absolute path avoids the
 * schema's relative-path resolution quirk.
 */
const workerId = process.env.VITEST_WORKER_ID ?? '1';
const template = path.resolve(process.cwd(), 'prisma/test-template.db');
const workerDb = path.resolve(process.cwd(), `prisma/test-worker-${workerId}.db`);

if (!existsSync(workerDb)) {
  copyFileSync(template, workerDb);
}

process.env.DATABASE_URL = `file:${workerDb}`;

// Tests must never spawn the real Claude CLI. Force AI-off by default via the
// provider seam; AI-path tests opt in explicitly with a fake provider.
__setAiProviderForTests(null);
