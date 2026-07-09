import request from 'supertest';
import app from '../app';
import prisma from '../prisma';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { resetDb } from '../../test/resetDb';
import { makeAccount, makeBalanceHistory } from '../../test/factories';

describe('Dashboard Summary Endpoint', () => {
  let accountId1: string;
  let accountId2: string;

  beforeAll(async () => {
    await prisma.balanceHistory.deleteMany();
    await prisma.account.deleteMany();
    await prisma.label.deleteMany();

    const account1 = await prisma.account.create({
      data: { accountName: 'Checking', balance: 5000 },
    });
    accountId1 = account1.id;

    const account2 = await prisma.account.create({
      data: { accountName: 'Savings', balance: 10000 },
    });
    accountId2 = account2.id;

    // Create history entries relative to today
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];

    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const yesterdayStr = yesterday.toISOString().split('T')[0];

    const weekAgo = new Date(now.getTime() - 8 * 24 * 60 * 60 * 1000);
    const weekAgoStr = weekAgo.toISOString().split('T')[0];

    await prisma.balanceHistory.createMany({
      data: [
        { accountId: accountId1, balance: 4800, timestamp: new Date(yesterdayStr + 'T12:00:00Z') },
        { accountId: accountId2, balance: 9900, timestamp: new Date(yesterdayStr + 'T12:00:00Z') },
        { accountId: accountId1, balance: 4500, timestamp: new Date(weekAgoStr + 'T12:00:00Z') },
        { accountId: accountId2, balance: 9500, timestamp: new Date(weekAgoStr + 'T12:00:00Z') },
      ],
    });
  });

  afterAll(async () => {
    await prisma.balanceHistory.deleteMany();
    await prisma.account.deleteMany();
    await prisma.label.deleteMany();
  });

  describe('GET /api/dashboard/summary', () => {
    it('should return total balance and change percentages', async () => {
      const res = await request(app).get('/api/dashboard/summary');

      expect(res.status).toBe(200);
      expect(res.body.totalBalance).toBe(15000);
      expect(res.body.timestamp).toBeDefined();

      // Day-over-day: previous = 4800 + 9900 = 14700
      expect(res.body.dayOverDay).not.toBeNull();
      expect(res.body.dayOverDay.previousBalance).toBe(14700);
      expect(res.body.dayOverDay.changeAmount).toBeCloseTo(300);
      expect(res.body.dayOverDay.changePercent).toBeCloseTo((300 / 14700) * 100);

      // Week-over-week: previous = 4500 + 9500 = 14000
      expect(res.body.weekOverWeek).not.toBeNull();
      expect(res.body.weekOverWeek.previousBalance).toBe(14000);
      expect(res.body.weekOverWeek.changeAmount).toBeCloseTo(1000);
      expect(res.body.weekOverWeek.changePercent).toBeCloseTo((1000 / 14000) * 100);
    });

    it('should return null changes when no history exists', async () => {
      await prisma.balanceHistory.deleteMany();

      const res = await request(app).get('/api/dashboard/summary');

      expect(res.status).toBe(200);
      expect(res.body.totalBalance).toBe(15000);
      expect(res.body.dayOverDay).toBeNull();
      expect(res.body.weekOverWeek).toBeNull();
    });

    it('should handle zero total balance without division error', async () => {
      await prisma.account.updateMany({ data: { balance: 0 } });

      const res = await request(app).get('/api/dashboard/summary');

      expect(res.status).toBe(200);
      expect(res.body.totalBalance).toBe(0);

      // Restore balances
      await prisma.account.update({
        where: { id: accountId1 },
        data: { balance: 5000 },
      });
      await prisma.account.update({
        where: { id: accountId2 },
        data: { balance: 10000 },
      });
    });
  });
});

describe('Dashboard Summary — like-for-like deltas', () => {
  beforeEach(async () => {
    await resetDb();
  });
  afterAll(async () => {
    await resetDb();
  });

  it('net worth = synced accounts + manual assets − manual liabilities', async () => {
    const acc = await makeAccount({ accountName: 'Checking', balance: 10000 });
    await makeBalanceHistory(acc.id, { balance: 10000, timestamp: new Date(Date.now() - 24 * 60 * 60 * 1000) });
    await request(app).post('/holdings').send({ kind: 'asset', subtype: 'house', name: 'Home', amount: 500000, asOf: '2026-01-01' });
    await request(app).post('/holdings').send({ kind: 'liability', subtype: 'mortgage', name: 'Mortgage', amount: 300000, asOf: '2026-06-01' });

    const res = await request(app).get('/api/dashboard/summary');
    expect(res.status).toBe(200);
    expect(res.body.syncedBalance).toBe(10000);
    expect(res.body.manualAssets).toBe(500000);
    expect(res.body.manualLiabilities).toBe(300000);
    expect(res.body.netWorth).toBe(210000); // 10000 + 500000 - 300000
    expect(res.body.holdingsCount).toBe(2);
    expect(res.body.oldestValuationAsOf).toContain('2026-01-01');
  });

  it('does not inflate day-over-day when a new account has no prior history', async () => {
    // Regression: a freshly linked account contributes to the live total but
    // has no baseline history. The delta must compare like-for-like accounts,
    // not credit the whole new balance as "today's change".
    const tracked = await makeAccount({ accountName: 'Checking', balance: 5000 });
    await makeBalanceHistory(tracked.id, {
      balance: 4800,
      timestamp: new Date(Date.now() - 24 * 60 * 60 * 1000),
    });
    // New account: live balance, but no BalanceHistory at all.
    await makeAccount({ accountName: 'Just linked', balance: 50000 });

    const res = await request(app).get('/api/dashboard/summary');

    expect(res.status).toBe(200);
    expect(res.body.totalBalance).toBe(55000);
    expect(res.body.dayOverDay).not.toBeNull();
    // Baseline is only the tracked account.
    expect(res.body.dayOverDay.previousBalance).toBe(4800);
    // Change is 5000 - 4800 = 200, NOT 200 + 50000.
    expect(res.body.dayOverDay.changeAmount).toBeCloseTo(200);
  });
});
