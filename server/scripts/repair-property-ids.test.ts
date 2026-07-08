import { describe, it, expect, beforeEach } from 'vitest';
import prisma from '../src/prisma';
import { propertyTransactionHash } from '../src/routes/property-transaction.route';
import { repairPropertyIds } from './repair-property-ids';

const CONTENT_A = {
  date: '2026-02-01',
  type: 'Cash In',
  party: 'Tenant',
  property: '1 Main St',
  description: 'Rent',
  amount: 1500,
};
const CONTENT_B = {
  date: '2026-02-02',
  type: 'Cash Out',
  party: 'Vendor',
  property: '1 Main St',
  description: 'Repair',
  amount: -300,
};

async function rawInsert(id: string, content: typeof CONTENT_A, createdAt: string) {
  // id inlined so we can seed a lossy REAL literal that Prisma's BigInt binding
  // would otherwise reject; content is parameterized.
  await prisma.$executeRawUnsafe(
    `INSERT INTO PropertyTransaction (id, date, type, party, property, description, amount, createdAt)
     VALUES (${id}, ?, ?, ?, ?, ?, ?, ?)`,
    new Date(content.date),
    content.type,
    content.party,
    content.property,
    content.description,
    content.amount,
    new Date(createdAt)
  );
}

describe('repairPropertyIds', () => {
  beforeEach(async () => {
    await prisma.propertyTransaction.deleteMany();
    // Row A1 (arbitrary integer id, earliest) and A2 (duplicate content, later).
    await rawInsert('999', CONTENT_A, '2026-02-01T00:00:00.000Z');
    await rawInsert('888', CONTENT_A, '2026-02-05T00:00:00.000Z');
    // Row B with a lossy REAL id (overflowed 64-bit hash, as seen in prod).
    await rawInsert('1.62717407313929e+19', CONTENT_B, '2026-02-02T00:00:00.000Z');
  });

  it('dry-run reports the problems without changing data', async () => {
    const report = await repairPropertyIds({ apply: false });
    expect(report.applied).toBe(false);
    expect(report.totalRowsBefore).toBe(3);
    expect(report.realTypedIdsBefore).toBe(1); // the REAL id row
    expect(report.duplicatesRemoved).toBe(1); // A1/A2 collapse
    expect(report.idsRemapped).toBe(2); // A keeper + B both differ from stored
    expect(report.rowsAfter).toBe(2);
    // Nothing changed on disk yet.
    expect(await prisma.propertyTransaction.count()).toBe(3);
  });

  it('apply fixes ids to proper integers, dedupes, and preserves content', async () => {
    const report = await repairPropertyIds({ apply: true });
    expect(report.applied).toBe(true);
    expect(report.rowsAfter).toBe(2);
    expect(report.keeperAmountSum).toBeCloseTo(CONTENT_A.amount + CONTENT_B.amount);

    // Exactly two rows remain (content A deduped).
    expect(await prisma.propertyTransaction.count()).toBe(2);

    // Every id is now a real integer (not REAL) and matches the content hash.
    const typeRows = await prisma.$queryRawUnsafe<{ t: string }[]>(
      `SELECT typeof(id) as t FROM PropertyTransaction`
    );
    expect(typeRows.every((r) => r.t === 'integer')).toBe(true);

    const rows = await prisma.propertyTransaction.findMany({ orderBy: { date: 'asc' } });
    expect(rows[0].id).toBe(propertyTransactionHash(CONTENT_A));
    expect(rows[1].id).toBe(propertyTransactionHash(CONTENT_B));

    // The earliest-createdAt row survived the dedup.
    expect(rows[0].createdAt.toISOString()).toBe('2026-02-01T00:00:00.000Z');
  });

  it('is idempotent — a second run remaps nothing', async () => {
    await repairPropertyIds({ apply: true });
    const second = await repairPropertyIds({ apply: true });
    expect(second.idsRemapped).toBe(0);
    expect(second.duplicatesRemoved).toBe(0);
    expect(second.realTypedIdsBefore).toBe(0);
  });
});
