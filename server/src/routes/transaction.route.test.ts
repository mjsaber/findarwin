import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app';
import prisma from '../prisma';
import { resetDb } from '../../test/resetDb';
import { makeAccount, makeTransaction } from '../../test/factories';

describe('Transaction Routes', () => {
  let accountId1: string;
  let accountId2: string;
  const testPrefix = `txn-test-${Date.now()}`;

  beforeAll(async () => {
    // Create test accounts with unique identifiers
    const account1 = await prisma.account.create({
      data: {
        accountName: `${testPrefix}-Checking`,
        institutionName: 'Chase',
        balance: 5000,
        currency: 'USD',
        type: 'depository',
        simpleFinId: `${testPrefix}-acc-1`,
      },
    });
    accountId1 = account1.id;

    const account2 = await prisma.account.create({
      data: {
        accountName: `${testPrefix}-Savings`,
        institutionName: 'Chase',
        balance: 10000,
        currency: 'USD',
        type: 'depository',
        simpleFinId: `${testPrefix}-acc-2`,
      },
    });
    accountId2 = account2.id;

    // Create test transactions
    const now = new Date();
    const transactions = [
      // Account 1 transactions
      {
        accountId: accountId1,
        simpleFinId: `${testPrefix}-txn-1`,
        amount: -50.0,
        description: 'GROCERY STORE',
        postedAt: new Date(now.getTime() - 1 * 24 * 60 * 60 * 1000),
      },
      {
        accountId: accountId1,
        simpleFinId: `${testPrefix}-txn-2`,
        amount: -25.0,
        description: 'GAS STATION',
        postedAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000),
      },
      {
        accountId: accountId1,
        simpleFinId: `${testPrefix}-txn-3`,
        amount: 2000.0,
        description: 'PAYROLL',
        postedAt: new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000),
      },
      // Account 2 transactions
      {
        accountId: accountId2,
        simpleFinId: `${testPrefix}-txn-4`,
        amount: -100.0,
        description: 'TRANSFER OUT',
        postedAt: new Date(now.getTime() - 1 * 24 * 60 * 60 * 1000),
      },
      {
        accountId: accountId2,
        simpleFinId: `${testPrefix}-txn-5`,
        amount: 500.0,
        description: 'TRANSFER IN',
        postedAt: new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000),
      },
    ];

    for (const txn of transactions) {
      await prisma.transaction.create({ data: txn });
    }
  });

  afterAll(async () => {
    // Clean up only our test data
    await prisma.transaction.deleteMany({
      where: { simpleFinId: { startsWith: testPrefix } },
    });
    await prisma.account.deleteMany({
      where: { simpleFinId: { startsWith: testPrefix } },
    });
  });

  describe('GET /transactions', () => {
    it('should return transactions for specific accounts', async () => {
      const res = await request(app).get(
        `/transactions?accountId=${accountId1},${accountId2}`
      );

      expect(res.status).toBe(200);
      expect(res.body.transactions).toHaveLength(5);
      expect(res.body.summary.transactionCount).toBe(5);
    });

    it('should filter by single account', async () => {
      const res = await request(app).get(
        `/transactions?accountId=${accountId1}`
      );

      expect(res.status).toBe(200);
      expect(res.body.transactions).toHaveLength(3);
      expect(
        res.body.transactions.every(
          (t: { accountId: string }) => t.accountId === accountId1
        )
      ).toBe(true);
    });

    it('should filter by date range', async () => {
      const now = new Date();
      const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);

      const res = await request(app).get(
        `/transactions?accountId=${accountId1},${accountId2}&startDate=${twoDaysAgo.toISOString()}`
      );

      expect(res.status).toBe(200);
      expect(res.body.transactions.length).toBeGreaterThan(0);
      expect(res.body.transactions.length).toBeLessThan(5);
    });

    it('should paginate results', async () => {
      const res = await request(app).get(
        `/transactions?accountId=${accountId1},${accountId2}&limit=2&offset=0`
      );

      expect(res.status).toBe(200);
      expect(res.body.transactions).toHaveLength(2);
      expect(res.body.pagination.total).toBe(5);
      expect(res.body.pagination.limit).toBe(2);
      expect(res.body.pagination.offset).toBe(0);
    });

    it('should calculate summary correctly', async () => {
      const res = await request(app).get(
        `/transactions?accountId=${accountId1}`
      );

      expect(res.status).toBe(200);
      expect(res.body.summary.totalExpenses).toBe(-75); // -50 + -25
      expect(res.body.summary.totalIncome).toBe(2000);
    });
  });

  describe('GET /transactions/trends', () => {
    it('should return trends grouped by day', async () => {
      const res = await request(app).get(
        `/transactions/trends?accountId=${accountId1},${accountId2}&groupBy=day`
      );

      expect(res.status).toBe(200);
      expect(res.body.trends).toBeDefined();
      expect(Array.isArray(res.body.trends)).toBe(true);
      expect(res.body.summary).toBeDefined();
    });

    it('should filter trends by account', async () => {
      const res = await request(app).get(
        `/transactions/trends?accountId=${accountId1}&groupBy=day`
      );

      expect(res.status).toBe(200);
      expect(res.body.summary.totalExpenses).toBe(-75);
      expect(res.body.summary.totalIncome).toBe(2000);
    });

    it('should filter trends by multiple accounts', async () => {
      const res = await request(app).get(
        `/transactions/trends?accountId=${accountId1},${accountId2}&groupBy=day`
      );

      expect(res.status).toBe(200);
      // Total: -50 + -25 + -100 = -175 expenses, 2000 + 500 = 2500 income
      expect(res.body.summary.totalExpenses).toBe(-175);
      expect(res.body.summary.totalIncome).toBe(2500);
    });

    it('should group by week', async () => {
      const res = await request(app).get(
        `/transactions/trends?accountId=${accountId1},${accountId2}&groupBy=week`
      );

      expect(res.status).toBe(200);
      expect(res.body.trends).toBeDefined();
    });

    it('should group by month', async () => {
      const res = await request(app).get(
        `/transactions/trends?accountId=${accountId1},${accountId2}&groupBy=month`
      );

      expect(res.status).toBe(200);
      expect(res.body.trends).toBeDefined();
      // All transactions in same month should be grouped
      expect(res.body.trends.length).toBeLessThanOrEqual(2);
    });

    it('should calculate net correctly', async () => {
      const res = await request(app).get(
        `/transactions/trends?accountId=${accountId1},${accountId2}&groupBy=month`
      );

      expect(res.status).toBe(200);
      expect(res.body.summary.netAmount).toBe(
        res.body.summary.totalIncome + res.body.summary.totalExpenses
      );
    });
  });
});

describe('Transaction date-window correctness', () => {
  let accountId: string;

  beforeEach(async () => {
    await resetDb();
    const account = await makeAccount({ accountName: 'Checking', balance: 0 });
    accountId = account.id;
    // A transaction late on the last day of the range (UTC).
    await makeTransaction(accountId, {
      simpleFinId: 'endday-late',
      amount: -100,
      description: 'Last-day purchase',
      postedAt: new Date('2026-03-31T23:30:00.000Z'),
    });
    // A transaction in the middle of the range.
    await makeTransaction(accountId, {
      simpleFinId: 'midrange',
      amount: -50,
      description: 'Mid purchase',
      postedAt: new Date('2026-03-15T12:00:00.000Z'),
    });
  });

  afterAll(async () => {
    await resetDb();
  });

  it('rejects malformed/impossible date params with 400', async () => {
    for (const bad of ['not-a-date', '2026-99-99', '2026-02-30', '2026-02-30T00:00:00Z']) {
      const res = await request(app).get(`/transactions?accountId=${accountId}&startDate=${bad}`);
      expect(res.status).toBe(400);
    }
    const ok = await request(app).get(`/transactions?accountId=${accountId}&startDate=2026-03-01`);
    expect(ok.status).toBe(200);
  });

  it('rejects malformed date params on /trends too', async () => {
    const res = await request(app).get(`/transactions/trends?accountId=${accountId}&endDate=2026-02-30`);
    expect(res.status).toBe(400);
    const ok = await request(app).get(`/transactions/trends?accountId=${accountId}&endDate=2026-03-31`);
    expect(ok.status).toBe(200);
  });

  it('includes transactions on the endDate day (inclusive, date-only end)', async () => {
    const res = await request(app).get(
      `/transactions?accountId=${accountId}&startDate=2026-03-01&endDate=2026-03-31`
    );
    expect(res.status).toBe(200);
    // Both the mid-range and the 23:30 last-day txn must be included.
    expect(res.body.transactions).toHaveLength(2);
    expect(res.body.summary.totalExpenses).toBeCloseTo(-150);
  });

  it('filters by category server-side and aggregates the summary over the full set', async () => {
    await makeTransaction(accountId, { simpleFinId: 'g1', amount: -30, description: 'STORE A', category: 'Groceries', postedAt: new Date('2026-03-10T12:00:00Z') });
    await makeTransaction(accountId, { simpleFinId: 'g2', amount: -20, description: 'STORE B', category: 'Groceries', postedAt: new Date('2026-03-11T12:00:00Z') });

    const res = await request(app).get(`/transactions?accountId=${accountId}&category=Groceries`);
    expect(res.status).toBe(200);
    expect(res.body.pagination.total).toBe(2);
    expect(res.body.summary.totalExpenses).toBeCloseTo(-50);
    expect(res.body.summary.totalIncome).toBeCloseTo(0);
  });

  it('filters by description substring server-side (case-insensitive)', async () => {
    await makeTransaction(accountId, { simpleFinId: 'q1', amount: -12, description: 'COFFEE SHOP', postedAt: new Date('2026-03-12T12:00:00Z') });

    const res = await request(app).get(`/transactions?accountId=${accountId}&query=coffee`);
    expect(res.status).toBe(200);
    expect(res.body.pagination.total).toBe(1);
    expect(res.body.transactions[0].description).toBe('COFFEE SHOP');
  });

  it('rejects repeated (array) query params with 400', async () => {
    const res = await request(app).get(`/transactions?category=A&category=B`);
    expect(res.status).toBe(400);
  });

  it('clamps limit=0 to 1 (not DEFAULT_LIMIT)', async () => {
    const res = await request(app).get(`/transactions?accountId=${accountId}&limit=0`);
    expect(res.status).toBe(200);
    expect(res.body.pagination.limit).toBe(1);
  });
});
