/**
 * Deterministic seed for end-to-end (Playwright) tests. Populates a known set
 * of labels, accounts, balance history, transactions, property rows, and a
 * recurring income so every page has stable data to assert against.
 *
 * Run against the e2e DB: DATABASE_URL=file:./prisma/e2e.db ts-node scripts/seed-e2e.ts
 */
import prisma from '../src/prisma';
import { propertyTransactionHash } from '../src/routes/property-transaction.route';

const DAY = 24 * 60 * 60 * 1000;

async function main() {
  // This script wipes every table. Refuse to run against anything but an
  // explicitly e2e-named database (e.g. file:./prisma/e2e.db).
  if (!process.env.DATABASE_URL?.includes('e2e')) {
    throw new Error(
      `Refusing to seed: DATABASE_URL must point at an e2e database, got "${process.env.DATABASE_URL}"`
    );
  }

  // Clean slate.
  await prisma.holdingValuation.deleteMany();
  await prisma.holding.deleteMany();
  await prisma.propertyTransaction.deleteMany();
  await prisma.recurringIncome.deleteMany();
  await prisma.earningsSettings.deleteMany();
  await prisma.transaction.deleteMany();
  await prisma.balanceHistory.deleteMany();
  await prisma.syncLog.deleteMany();
  await prisma.account.deleteMany();
  await prisma.label.deleteMany();

  const banking = await prisma.label.create({ data: { name: 'Banking' } });
  const retirement = await prisma.label.create({ data: { name: 'Retirement' } });

  const checking = await prisma.account.create({
    data: {
      simpleFinId: 'e2e-checking',
      accountName: 'Everyday Checking',
      institutionName: 'Test Bank',
      type: 'depository',
      balance: 12000,
      currency: 'USD',
      labelId: banking.id,
    },
  });

  const brokerage = await prisma.account.create({
    data: {
      simpleFinId: 'e2e-brokerage',
      accountName: 'Brokerage 401k',
      institutionName: 'Test Broker',
      type: 'investment',
      balance: 88000,
      currency: 'USD',
      labelId: retirement.id,
    },
  });

  // Unlabeled account so the Labels page has something to assign.
  await prisma.account.create({
    data: {
      simpleFinId: 'e2e-unlabeled',
      accountName: 'New Savings',
      institutionName: 'Test Bank',
      type: 'depository',
      balance: 5000,
      currency: 'USD',
    },
  });

  const now = Date.now();
  // Balance history so the dashboard has a baseline (yesterday) for deltas.
  await prisma.balanceHistory.createMany({
    data: [
      { accountId: checking.id, balance: 11800, timestamp: new Date(now - 2 * DAY) },
      { accountId: brokerage.id, balance: 87000, timestamp: new Date(now - 2 * DAY) },
    ],
  });

  await prisma.transaction.createMany({
    data: [
      {
        accountId: checking.id,
        simpleFinId: 'e2e-tx-grocery',
        amount: -84.5,
        description: 'WHOLE FOODS MARKET',
        postedAt: new Date(now - 1 * DAY),
        category: 'Groceries',
      },
      {
        accountId: checking.id,
        simpleFinId: 'e2e-tx-grocery2',
        amount: -40.25,
        description: 'TRADER JOES',
        postedAt: new Date(now - 4 * DAY),
        category: 'Groceries',
      },
      {
        accountId: checking.id,
        simpleFinId: 'e2e-tx-salary',
        amount: 3200,
        description: 'ACME CORP PAYROLL',
        postedAt: new Date(now - 3 * DAY),
        category: 'Income',
      },
      {
        accountId: checking.id,
        simpleFinId: 'e2e-tx-netflix',
        amount: -15.99,
        description: 'NETFLIX SUBSCRIPTION',
        postedAt: new Date(now - 5 * DAY),
        category: 'Entertainment',
      },
    ],
  });

  // Recent dates so they fall inside the Property page's default (~last month)
  // date window regardless of when the suite runs.
  const isoDay = (offsetDays: number) =>
    new Date(now - offsetDays * DAY).toISOString().split('T')[0];
  const propRows = [
    {
      date: isoDay(3),
      type: 'Cash In',
      party: 'Tenant Smith',
      property: '123 Main St',
      description: 'Monthly Rent',
      amount: 2400,
    },
    {
      date: isoDay(2),
      type: 'Cash Out',
      party: 'Ace Plumbing',
      property: '123 Main St',
      description: 'Leak repair',
      amount: -350,
    },
  ];
  for (const r of propRows) {
    await prisma.propertyTransaction.create({
      data: { ...r, id: propertyTransactionHash(r), date: new Date(r.date) },
    });
  }

  await prisma.recurringIncome.create({
    data: {
      name: 'ACME CORP PAYROLL',
      expectedAmount: 3200,
      scheduleType: 'monthly',
      payDay1: 1,
      sourceAccountId: checking.id,
      lastPaidDate: new Date(now - 10 * DAY),
      lastPaidAmount: 3200,
    },
  });

  await prisma.earningsSettings.create({
    data: { selectedLabelIds: JSON.stringify([banking.id]) },
  });

  // Manual balance-sheet holdings.
  await prisma.holding.create({
    data: {
      kind: 'asset',
      subtype: 'house',
      name: 'Family Home',
      valuations: { create: { amount: 650000, asOf: new Date('2026-05-01'), source: 'manual' } },
    },
  });
  await prisma.holding.create({
    data: {
      kind: 'liability',
      subtype: 'mortgage',
      name: 'Home Mortgage',
      valuations: { create: { amount: 420000, asOf: new Date('2026-07-01'), source: 'manual' } },
    },
  });

  console.log('[seed-e2e] Seeded e2e database.');
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (err) => {
    console.error('[seed-e2e] Failed:', err);
    await prisma.$disconnect();
    process.exit(1);
  });
