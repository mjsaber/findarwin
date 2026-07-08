/**
 * Data-repair: recompute PropertyTransaction ids from row content.
 *
 * Why: the old hash used a full 64-bit value that overflowed SQLite's signed-64
 * INTEGER, so many rows were silently stored with a lossy REAL id. This rebuilds
 * every row with the corrected 63-bit content hash (propertyTransactionHash),
 * preserving all financial content and createdAt, and dropping content-duplicates.
 *
 * Usage (from server/):
 *   ts-node scripts/repair-property-ids.ts            # dry-run (default)
 *   ts-node scripts/repair-property-ids.ts --apply    # apply changes
 *
 * ALWAYS back up the DB first. Intended to run against prod only after the full
 * test suite is green and the change is reviewed.
 */
import prisma from '../src/prisma';
import { propertyTransactionHash } from '../src/routes/property-transaction.route';

export interface RepairReport {
  applied: boolean;
  totalRowsBefore: number;
  realTypedIdsBefore: number;
  idsRemapped: number;
  duplicatesRemoved: number;
  rowsAfter: number;
  /** Sum of amounts over the deduplicated keeper rows (the corrected total). */
  keeperAmountSum: number;
  /** Raw sum before repair (over-counts content-duplicates). */
  rawAmountSumBefore: number;
}

interface RawRow {
  idText: string;
  idType: string;
  date: Date;
  type: string;
  party: string;
  property: string;
  description: string;
  amount: number;
  createdAt: Date;
}

type PrismaLike = Pick<typeof prisma, 'propertyTransaction'> & {
  $queryRawUnsafe: typeof prisma.$queryRawUnsafe;
};

async function readRows(client: PrismaLike): Promise<RawRow[]> {
  return client.$queryRawUnsafe<RawRow[]>(
    `SELECT CAST(id AS TEXT) as idText, typeof(id) as idType,
            date, type, party, property, description, amount, createdAt
     FROM PropertyTransaction`
  );
}

interface RepairPlan {
  realTypedIdsBefore: number;
  rawAmountSumBefore: number;
  keepers: { row: RawRow; desiredId: bigint }[];
  duplicatesRemoved: number;
  idsRemapped: number;
  keeperAmountSum: number;
  totalRowsBefore: number;
}

function computePlan(rows: RawRow[]): RepairPlan {
  const realTypedIdsBefore = rows.filter((r) => r.idType === 'real').length;
  const rawAmountSumBefore = rows.reduce((s, r) => s + Number(r.amount), 0);

  // Desired id per row, recomputed from content.
  const desired = rows.map((r) => ({
    row: r,
    desiredId: propertyTransactionHash({
      date: new Date(r.date),
      type: r.type,
      party: r.party,
      property: r.property,
      description: r.description,
      amount: Number(r.amount),
    }),
  }));

  // Group by desired id; keep the earliest createdAt, drop the rest as dupes.
  const byId = new Map<string, typeof desired>();
  for (const d of desired) {
    const k = d.desiredId.toString();
    const group = byId.get(k);
    if (group) group.push(d);
    else byId.set(k, [d]);
  }

  const keepers: typeof desired = [];
  let duplicatesRemoved = 0;
  for (const group of byId.values()) {
    group.sort(
      (a, b) => new Date(a.row.createdAt).getTime() - new Date(b.row.createdAt).getTime()
    );
    keepers.push(group[0]);
    duplicatesRemoved += group.length - 1;
  }

  return {
    realTypedIdsBefore,
    rawAmountSumBefore,
    keepers,
    duplicatesRemoved,
    idsRemapped: keepers.filter((k) => k.row.idText !== k.desiredId.toString()).length,
    keeperAmountSum: keepers.reduce((s, k) => s + Number(k.row.amount), 0),
    totalRowsBefore: rows.length,
  };
}

async function applyPlan(client: PrismaLike, keepers: RepairPlan['keepers']): Promise<void> {
  // Rebuild the table: delete all, re-insert keepers with corrected ids and
  // preserved createdAt. Sidesteps primary-key-update collision issues.
  await client.propertyTransaction.deleteMany();
  for (const k of keepers) {
    await client.propertyTransaction.create({
      data: {
        id: k.desiredId,
        date: new Date(k.row.date),
        type: k.row.type,
        party: k.row.party,
        property: k.row.property,
        description: k.row.description,
        amount: Number(k.row.amount),
        createdAt: new Date(k.row.createdAt),
      },
    });
  }
}

export async function repairPropertyIds(opts: { apply: boolean }): Promise<RepairReport> {
  let plan: RepairPlan;

  if (opts.apply) {
    // Read AND write inside one interactive transaction so rows inserted
    // concurrently between read and delete are not lost.
    plan = await prisma.$transaction(async (tx) => {
      const rows = await readRows(tx as unknown as PrismaLike);
      const p = computePlan(rows);
      await applyPlan(tx as unknown as PrismaLike, p.keepers);
      return p;
    });
  } else {
    plan = computePlan(await readRows(prisma));
  }

  return {
    applied: opts.apply,
    totalRowsBefore: plan.totalRowsBefore,
    realTypedIdsBefore: plan.realTypedIdsBefore,
    idsRemapped: plan.idsRemapped,
    duplicatesRemoved: plan.duplicatesRemoved,
    rowsAfter: plan.keepers.length,
    keeperAmountSum: plan.keeperAmountSum,
    rawAmountSumBefore: plan.rawAmountSumBefore,
  };
}

// CLI entry point.
if (require.main === module) {
  const apply = process.argv.includes('--apply');
  repairPropertyIds({ apply })
    .then((report) => {
      console.log(`[repair-property-ids] ${apply ? 'APPLIED' : 'DRY-RUN'}`);
      console.table(report);
      if (!apply && (report.idsRemapped > 0 || report.duplicatesRemoved > 0)) {
        console.log('Re-run with --apply to persist these changes (back up first).');
      }
      return prisma.$disconnect();
    })
    .catch(async (err) => {
      console.error('[repair-property-ids] Failed:', err);
      await prisma.$disconnect();
      process.exit(1);
    });
}
