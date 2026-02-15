import request from 'supertest';
import app from '../app';
import prisma from '../prisma';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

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

      // 503 if no API key, 200 if AI is configured
      expect([200, 503]).toContain(res.status);
      if (res.status === 200) {
        expect(typeof res.body.analysis).toBe('string');
      }
    }, 30000);
  });
});
