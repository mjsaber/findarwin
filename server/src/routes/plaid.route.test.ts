import request from 'supertest';
import app from '../app';
import prisma from '../prisma';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

// Mock Plaid Client
vi.mock('../plaid', () => ({
  plaidClient: {
    linkTokenCreate: vi.fn().mockResolvedValue({
      data: { link_token: 'mock_link_token' },
    }),
    itemPublicTokenExchange: vi.fn().mockResolvedValue({
      data: { access_token: 'mock_access_token', item_id: 'mock_item_id' },
    }),
    accountsBalanceGet: vi.fn().mockResolvedValue({
      data: {
        accounts: [
          {
            mask: '0000',
            name: 'Checking',
            official_name: 'Plaid Checking',
            type: 'depository',
            subtype: 'checking',
            balances: {
              current: 100.0,
              available: 110.0,
            },
          },
        ],
      },
    }),
  },
}));

describe('Plaid API', () => {
  let userId: string;

  beforeAll(async () => {
    await prisma.account.deleteMany();
    await prisma.user.deleteMany();
    await prisma.family.deleteMany();

    const family = await prisma.family.create({ data: { name: 'Test Family' } });
    const user = await prisma.user.create({
      data: { name: 'Test User', familyId: family.id },
    });
    userId = user.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('should create link token', async () => {
    const res = await request(app)
      .post('/plaid/link-token')
      .send({ userId });
    
    expect(res.status).toBe(200);
    expect(res.body.link_token).toBe('mock_link_token');
  });

  it('should exchange public token and create account', async () => {
    const res = await request(app)
      .post('/plaid/exchange-token')
      .send({
        public_token: 'mock_public_token',
        userId,
      });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    // Verify account created
    const accounts = await prisma.account.findMany({ where: { userId } });
    expect(accounts.length).toBeGreaterThan(0);
    expect(accounts[0].plaidAccessToken).toBe('mock_access_token');
  });
});