import request from 'supertest';
import app from '../app';
import prisma from '../prisma';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

describe('Label History Endpoints', () => {
  let labelId: string;
  let accountId1: string;
  let accountId2: string;

  beforeAll(async () => {
    // Clean up test data
    await prisma.balanceHistory.deleteMany();
    await prisma.account.deleteMany();
    await prisma.label.deleteMany();

    // Create a test label
    const label = await prisma.label.create({
      data: { name: 'Test Label' },
    });
    labelId = label.id;

    // Create test accounts with history
    const account1 = await prisma.account.create({
      data: {
        accountName: 'Test Account 1',
        balance: 1000,
        labelId: label.id,
      },
    });
    accountId1 = account1.id;

    const account2 = await prisma.account.create({
      data: {
        accountName: 'Test Account 2',
        balance: 2000,
        labelId: label.id,
      },
    });
    accountId2 = account2.id;

    // Create balance history entries with same timestamps
    const timestamp1 = new Date('2024-01-15T02:00:00Z');
    const timestamp2 = new Date('2024-01-16T02:00:00Z');

    await prisma.balanceHistory.createMany({
      data: [
        { accountId: account1.id, balance: 1000, timestamp: timestamp1 },
        { accountId: account1.id, balance: 1100, timestamp: timestamp2 },
        { accountId: account2.id, balance: 2000, timestamp: timestamp1 },
        { accountId: account2.id, balance: 2200, timestamp: timestamp2 },
      ],
    });

    // Create an unlabeled account (should not appear in label history)
    await prisma.account.create({
      data: {
        accountName: 'Unlabeled Account',
        balance: 5000,
      },
    });
  });

  afterAll(async () => {
    await prisma.balanceHistory.deleteMany();
    await prisma.account.deleteMany();
    await prisma.label.deleteMany();
  });

  describe('GET /labels/history', () => {
    it('should return aggregated balance history for all labels', async () => {
      const res = await request(app).get('/labels/history');

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('labels');
      expect(Array.isArray(res.body.labels)).toBe(true);

      const testLabel = res.body.labels.find((l: any) => l.labelId === labelId);
      expect(testLabel).toBeDefined();
      expect(testLabel.labelName).toBe('Test Label');
      expect(testLabel.history).toHaveLength(2);

      // Check aggregated balances (account1 + account2)
      expect(testLabel.history[0].totalBalance).toBe(3000); // 1000 + 2000
      expect(testLabel.history[1].totalBalance).toBe(3300); // 1100 + 2200
    });

    it('should return empty array when no labels exist', async () => {
      // Temporarily delete all data
      await prisma.balanceHistory.deleteMany();
      await prisma.account.deleteMany();
      await prisma.label.deleteMany();

      const res = await request(app).get('/labels/history');

      expect(res.status).toBe(200);
      expect(res.body.labels).toEqual([]);

      // Restore test data for other tests
      const label = await prisma.label.create({
        data: { name: 'Test Label' },
      });
      // Update module-level variable by reassigning (for subsequent tests)
      const account1 = await prisma.account.create({
        data: { accountName: 'Test Account 1', balance: 1000, labelId: label.id },
      });
      const account2 = await prisma.account.create({
        data: { accountName: 'Test Account 2', balance: 2000, labelId: label.id },
      });
      const timestamp1 = new Date('2024-01-15T02:00:00Z');
      const timestamp2 = new Date('2024-01-16T02:00:00Z');
      await prisma.balanceHistory.createMany({
        data: [
          { accountId: account1.id, balance: 1000, timestamp: timestamp1 },
          { accountId: account1.id, balance: 1100, timestamp: timestamp2 },
          { accountId: account2.id, balance: 2000, timestamp: timestamp1 },
          { accountId: account2.id, balance: 2200, timestamp: timestamp2 },
        ],
      });
    });

    it('should filter by date range', async () => {
      const res = await request(app)
        .get('/labels/history')
        .query({ startDate: '2024-01-16', endDate: '2024-01-17' });

      expect(res.status).toBe(200);

      const testLabel = res.body.labels.find((l: any) => l.labelName === 'Test Label');
      if (testLabel && testLabel.history.length > 0) {
        // Should only have data from Jan 16
        expect(testLabel.history.length).toBeLessThanOrEqual(1);
      }
    });

    it('should handle labels with no accounts', async () => {
      const emptyLabel = await prisma.label.create({
        data: { name: 'Empty Label' },
      });

      const res = await request(app).get('/labels/history');

      expect(res.status).toBe(200);

      const foundLabel = res.body.labels.find((l: any) => l.labelId === emptyLabel.id);
      expect(foundLabel).toBeDefined();
      expect(foundLabel.history).toEqual([]);

      await prisma.label.delete({ where: { id: emptyLabel.id } });
    });
  });

  describe('GET /labels/:id/history', () => {
    it('should return history for a specific label', async () => {
      // First get a valid label ID
      const labels = await prisma.label.findMany();
      const label = labels[0];

      const res = await request(app).get(`/labels/${label.id}/history`);

      expect(res.status).toBe(200);
      expect(res.body.labelId).toBe(label.id);
      expect(res.body.labelName).toBe(label.name);
      expect(Array.isArray(res.body.history)).toBe(true);
    });

    it('should return 404 for non-existent label', async () => {
      const res = await request(app).get('/labels/non-existent-id/history');

      expect(res.status).toBe(404);
      expect(res.body.error).toBe('Label not found');
    });

    it('should aggregate multiple account balances correctly', async () => {
      // Get the test label
      const label = await prisma.label.findFirst({
        where: { name: 'Test Label' },
      });

      if (label) {
        const res = await request(app).get(`/labels/${label.id}/history`);

        expect(res.status).toBe(200);
        expect(res.body.history.length).toBeGreaterThan(0);

        // Each history entry should be sum of both accounts
        const firstEntry = res.body.history[0];
        expect(firstEntry.totalBalance).toBe(3000); // 1000 + 2000
      }
    });
  });
});
