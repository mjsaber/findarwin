import { execSync } from 'node:child_process';
import { readdirSync, rmSync } from 'node:fs';
import path from 'node:path';

/**
 * Vitest globalSetup: build a migrated "template" SQLite DB once per test run.
 * Per-worker DBs are copied from this template (see vitest.setup.ts), so the
 * schema always matches prisma/migrations — a fresh clone can run `npm test`
 * with no manual `prisma db push`. Uses an absolute DATABASE_URL to avoid the
 * schema's relative-path resolution quirk (which nests prisma/prisma/*.db).
 */
export default function globalSetup() {
  const prismaDir = path.resolve(process.cwd(), 'prisma');
  const template = path.join(prismaDir, 'test-template.db');

  // Start from a clean template so migrations apply deterministically.
  for (const suffix of ['', '-journal', '-wal', '-shm']) {
    rmSync(template + suffix, { force: true });
  }

  // Purge stale per-worker DBs from previous runs so each run starts from the
  // freshly migrated template (avoids stale schema/data on repeated/watch runs).
  // Safe here: globalSetup completes before any worker opens a connection.
  for (const file of readdirSync(prismaDir)) {
    if (file.startsWith('test-worker-')) {
      rmSync(path.join(prismaDir, file), { force: true });
    }
  }

  execSync('npx prisma migrate deploy', {
    env: { ...process.env, DATABASE_URL: `file:${template}` },
    stdio: 'inherit',
  });
}
