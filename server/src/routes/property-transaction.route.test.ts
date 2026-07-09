import request from 'supertest';
import app from '../app';
import prisma from '../prisma';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { __setAiProviderForTests } from '../services/ai.provider';
import { propertyTransactionHash } from './property-transaction.route';

describe('Property Transaction Endpoints', () => {
  beforeAll(async () => {
    await prisma.propertyTransaction.deleteMany();
  });

  afterAll(async () => {
    await prisma.propertyTransaction.deleteMany();
  });

  const sampleTransactions = [
    {
      date: '2026-01-15T00:00:00.000Z',
      type: 'Cash In',
      party: 'John Doe',
      property: '123 Main St',
      description: 'Rent January',
      amount: 2000,
    },
    {
      date: '2026-01-15T00:00:00.000Z',
      type: 'Cash Out',
      party: 'Plumber Co',
      property: '123 Main St',
      description: 'Plumbing repair',
      amount: -350,
    },
    {
      date: '2026-02-01T00:00:00.000Z',
      type: 'Cash In',
      party: 'Jane Smith',
      property: '456 Oak Ave',
      description: 'Rent February',
      amount: 1800,
    },
  ];

  describe('POST /property-transactions/sync', () => {
    it('should insert transactions in bulk', async () => {
      const res = await request(app)
        .post('/property-transactions/sync')
        .send({ transactions: sampleTransactions });

      expect(res.status).toBe(200);
      expect(res.body.inserted).toBe(3);
      expect(res.body.skipped).toBe(0);
      expect(res.body.results).toHaveLength(3);
      expect(res.body.results[0]).toMatchObject({ index: 0, status: 'inserted' });
      expect(res.body.results[0].id).toBeDefined();
      expect(res.body.results[1]).toMatchObject({ index: 1, status: 'inserted' });
      expect(res.body.results[2]).toMatchObject({ index: 2, status: 'inserted' });
    });

    it('should skip duplicates on re-sync', async () => {
      const res = await request(app)
        .post('/property-transactions/sync')
        .send({ transactions: sampleTransactions });

      expect(res.status).toBe(200);
      expect(res.body.inserted).toBe(0);
      expect(res.body.skipped).toBe(3);
      expect(res.body.results).toHaveLength(3);
      expect(res.body.results.every((r: any) => r.status === 'skipped')).toBe(true);
    });

    it('should insert new and skip existing in mixed batch', async () => {
      const res = await request(app)
        .post('/property-transactions/sync')
        .send({
          transactions: [
            sampleTransactions[0], // existing
            {
              date: '2026-03-01T00:00:00.000Z',
              type: 'Cash In',
              party: 'John Doe',
              property: '123 Main St',
              description: 'Rent March',
              amount: 2000,
            },
          ],
        });

      expect(res.status).toBe(200);
      expect(res.body.inserted).toBe(1);
      expect(res.body.skipped).toBe(1);
      expect(res.body.results[0]).toMatchObject({ index: 0, status: 'skipped' });
      expect(res.body.results[1]).toMatchObject({ index: 1, status: 'inserted' });
    });

    it('should reject empty array', async () => {
      const res = await request(app)
        .post('/property-transactions/sync')
        .send({ transactions: [] });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('non-empty array');
    });

    it('should reject missing required fields', async () => {
      const res = await request(app)
        .post('/property-transactions/sync')
        .send({
          transactions: [{ date: '2026-01-01', type: 'Cash In' }],
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('party is required');
    });

    it('should reject an invalid date string (no 500)', async () => {
      const res = await request(app)
        .post('/property-transactions/sync')
        .send({
          transactions: [
            { date: '2026-02-30', type: 'Cash In', party: 'T', property: 'P', description: 'D', amount: 1 },
          ],
        });
      expect(res.status).toBe(400);
      expect(res.body.error).toContain('date');
    });

    it('should reject invalid amount type', async () => {
      const res = await request(app)
        .post('/property-transactions/sync')
        .send({
          transactions: [
            {
              date: '2026-01-01',
              type: 'Cash In',
              party: 'Test',
              property: 'Test Prop',
              description: 'Test',
              amount: 'not-a-number',
            },
          ],
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('amount must be a number');
    });

    it('should treat different amounts as different records', async () => {
      const res = await request(app)
        .post('/property-transactions/sync')
        .send({
          transactions: [
            {
              date: '2026-01-15T00:00:00.000Z',
              type: 'Cash In',
              party: 'John Doe',
              property: '123 Main St',
              description: 'Rent January',
              amount: 2200, // different amount = different hash
            },
          ],
        });

      expect(res.status).toBe(200);
      expect(res.body.inserted).toBe(1);
      expect(res.body.skipped).toBe(0);
    });
  });

  describe('GET /property-transactions', () => {
    it('should return all transactions with summary', async () => {
      const res = await request(app).get('/property-transactions');

      expect(res.status).toBe(200);
      // 3 original + 1 March + 1 different-amount = 5
      expect(res.body.transactions).toHaveLength(5);
      expect(res.body.summary).toBeDefined();
      expect(res.body.pagination.total).toBe(5);
    });

    it('should filter by date range', async () => {
      const res = await request(app).get(
        '/property-transactions?startDate=2026-02-01T00:00:00.000Z&endDate=2026-02-28T23:59:59.999Z'
      );

      expect(res.body.transactions).toHaveLength(1);
      expect(res.body.transactions[0].description).toBe('Rent February');
    });

    it('should filter by property', async () => {
      const res = await request(app).get(
        '/property-transactions?property=456 Oak Ave'
      );

      expect(res.body.transactions).toHaveLength(1);
      expect(res.body.transactions[0].property).toBe('456 Oak Ave');
    });

    it('should filter by party (LIKE search)', async () => {
      const res = await request(app).get(
        '/property-transactions?party=Plumber'
      );

      expect(res.body.transactions).toHaveLength(1);
      expect(res.body.transactions[0].party).toBe('Plumber Co');
    });

    it('should paginate results', async () => {
      const res = await request(app).get(
        '/property-transactions?limit=2&offset=0'
      );

      expect(res.body.transactions).toHaveLength(2);
      expect(res.body.pagination.total).toBe(5);
      expect(res.body.pagination.limit).toBe(2);
      expect(res.body.pagination.offset).toBe(0);

      const page2 = await request(app).get(
        '/property-transactions?limit=2&offset=2'
      );
      expect(page2.body.transactions).toHaveLength(2);
    });

    it('should calculate correct summary', async () => {
      // Filter to just the 3 original transactions
      const res = await request(app).get(
        '/property-transactions?startDate=2026-01-01T00:00:00.000Z&endDate=2026-02-28T23:59:59.999Z&property=456 Oak Ave'
      );

      expect(res.body.summary.totalCashIn).toBe(1800);
      expect(res.body.summary.totalCashOut).toBe(0);
      expect(res.body.summary.net).toBe(1800);
    });
  });

  describe('GET /property-transactions/filters', () => {
    it('should return distinct properties and parties', async () => {
      const res = await request(app).get('/property-transactions/filters');

      expect(res.status).toBe(200);
      expect(res.body.properties).toContain('123 Main St');
      expect(res.body.properties).toContain('456 Oak Ave');
      expect(res.body.parties).toContain('John Doe');
      expect(res.body.parties).toContain('Plumber Co');
      expect(res.body.parties).toContain('Jane Smith');
    });
  });

  describe('GET /property-transactions/analyze/prompt', () => {
    it('should return prompt template and aiEnabled flag', async () => {
      const res = await request(app).get('/property-transactions/analyze/prompt');

      expect(res.status).toBe(200);
      expect(res.body.prompt).toBeDefined();
      expect(typeof res.body.prompt).toBe('string');
      expect(res.body.prompt).toContain('{{TRANSACTIONS}}');
      expect(typeof res.body.aiEnabled).toBe('boolean');
    });
  });

  describe('POST /property-transactions/analyze', () => {
    // Inject a fake AI provider so the AI path is deterministic (no network),
    // and so validation (which runs after the isAIEnabled gate) is reachable.
    beforeAll(() => {
      __setAiProviderForTests({
        generateText: async () => '## Analysis\n\nNo red flags found.',
      });
    });
    afterAll(() => {
      // Restore the global test default (AI off).
      __setAiProviderForTests(null);
    });

    it('should reject empty transactions array', async () => {
      const res = await request(app)
        .post('/property-transactions/analyze')
        .send({ transactions: [] });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('non-empty array');
    });

    it('should reject transactions with missing fields', async () => {
      const res = await request(app)
        .post('/property-transactions/analyze')
        .send({
          transactions: [{ date: '2026-01-01', type: 'Cash In' }],
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('missing required fields');
    });

    it('should handle valid transactions request', async () => {
      const res = await request(app)
        .post('/property-transactions/analyze')
        .send({
          transactions: [
            {
              date: '2026-01-15',
              type: 'Cash Out',
              party: 'Plumber Co',
              property: '123 Main St',
              description: 'Plumbing repair',
              amount: -350,
            },
          ],
        });

      // Fake provider is injected, so AI is "enabled" and returns canned text.
      expect(res.status).toBe(200);
      expect(typeof res.body.analysis).toBe('string');
      expect(res.body.analysis).toContain('Analysis');
    }, 30000);
  });

  describe('propertyTransactionHash (dedup id)', () => {
    const SIGNED_64_MAX = (1n << 63n) - 1n;

    it('always produces an id within SQLite signed-64 range', () => {
      for (let i = 0; i < 1000; i++) {
        const id = propertyTransactionHash({
          date: `2026-01-${(i % 28) + 1}`,
          type: 'Cash In',
          party: `Party ${i}`,
          property: 'X',
          description: `desc ${i}`,
          amount: i * 1.07,
        });
        expect(id).toBeGreaterThanOrEqual(0n);
        expect(id).toBeLessThanOrEqual(SIGNED_64_MAX);
      }
    });

    it('is reproducible whether date is a string or a Date', () => {
      const base = {
        type: 'Cash In',
        party: 'Tenant',
        property: '1 Main',
        description: 'Rent',
        amount: 1000,
      };
      expect(propertyTransactionHash({ ...base, date: '2026-01-15' })).toBe(
        propertyTransactionHash({ ...base, date: new Date('2026-01-15') })
      );
    });

    it('changes when any field changes', () => {
      const base = {
        date: '2026-01-15',
        type: 'Cash In',
        party: 'Tenant',
        property: '1 Main',
        description: 'Rent',
        amount: 1000,
      };
      expect(propertyTransactionHash(base)).not.toBe(
        propertyTransactionHash({ ...base, amount: 1001 })
      );
    });
  });

  describe('DELETE endpoints (security + behavior)', () => {
    beforeEach(async () => {
      await prisma.propertyTransaction.deleteMany();
      await prisma.propertyTransaction.create({
        data: {
          id: 111n,
          date: new Date('2026-01-10'),
          type: 'Cash In',
          party: 'Tenant A',
          property: '1 Main St',
          description: 'Rent',
          amount: 1000,
        },
      });
      await prisma.propertyTransaction.create({
        data: {
          id: 222n,
          date: new Date('2026-01-11'),
          type: 'Cash Out',
          party: 'Vendor B',
          property: '1 Main St',
          description: 'Repair',
          amount: -200,
        },
      });
    });

    it('deletes a single transaction by valid id', async () => {
      const res = await request(app).delete('/property-transactions/111');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(await prisma.propertyTransaction.count()).toBe(1);
    });

    it('returns 404 for a non-existent numeric id', async () => {
      const res = await request(app).delete('/property-transactions/999999');
      expect(res.status).toBe(404);
      expect(await prisma.propertyTransaction.count()).toBe(2);
    });

    it('rejects SQL injection in DELETE /:id without deleting anything', async () => {
      const res = await request(app).delete(
        `/property-transactions/${encodeURIComponent('111 OR 1=1')}`
      );
      expect(res.status).toBe(400);
      // Both rows must survive — injection must not mass-delete.
      expect(await prisma.propertyTransaction.count()).toBe(2);
    });

    it('batch-deletes by valid ids', async () => {
      const res = await request(app)
        .post('/property-transactions/delete-batch')
        .send({ ids: ['111', '222'] });
      expect(res.status).toBe(200);
      expect(res.body.deleted).toBe(2);
      expect(await prisma.propertyTransaction.count()).toBe(0);
    });

    it('rejects SQL injection in delete-batch without deleting anything', async () => {
      const res = await request(app)
        .post('/property-transactions/delete-batch')
        .send({ ids: ['1) OR (1=1'] });
      expect(res.status).toBe(400);
      expect(await prisma.propertyTransaction.count()).toBe(2);
    });

    it('rejects a non-array ids body', async () => {
      const res = await request(app)
        .post('/property-transactions/delete-batch')
        .send({ ids: 'not-an-array' });
      expect(res.status).toBe(400);
      expect(await prisma.propertyTransaction.count()).toBe(2);
    });
  });
});
