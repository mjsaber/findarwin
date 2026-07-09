import { describe, it, expect } from 'vitest';
import { ApiClient } from '../src/api';
import { searchTransactions, getNetWorth } from '../src/tools/registry';
import { fakeFetcher } from './helpers';

const TX_ROUTE = {
  '/transactions': {
    transactions: [
      { id: '1', accountName: 'Checking', amount: -84.5, description: 'WHOLE FOODS', postedAt: '2026-06-10T12:00:00Z', category: 'Groceries' },
      { id: '2', accountName: 'Checking', amount: -15.99, description: 'NETFLIX', postedAt: '2026-06-05T12:00:00Z', category: 'Entertainment' },
      { id: '3', accountName: 'Checking', amount: 3200, description: 'PAYROLL', postedAt: '2026-06-01T12:00:00Z', category: 'Income' },
    ],
    summary: { totalExpenses: -100.49, totalIncome: 3200, transactionCount: 3 },
    pagination: { total: 3 },
  },
};

function apiWith(routes: Record<string, unknown>) {
  return new ApiClient('http://test', undefined, fakeFetcher(routes));
}

describe('search_transactions tool', () => {
  it('filters by category client-side', async () => {
    const res = await searchTransactions.run(apiWith(TX_ROUTE), { category: 'Groceries' });
    expect(res.count).toBe(1);
    expect(res.transactions[0].description).toBe('WHOLE FOODS');
    expect(res.totalExpenses).toBeCloseTo(-84.5);
  });

  it('filters by description substring, case-insensitive', async () => {
    const res = await searchTransactions.run(apiWith(TX_ROUTE), { query: 'netflix' });
    expect(res.count).toBe(1);
    expect(res.transactions[0].category).toBe('Entertainment');
  });

  it('computes income/expense/net over the filtered set', async () => {
    const res = await searchTransactions.run(apiWith(TX_ROUTE), {});
    expect(res.totalIncome).toBeCloseTo(3200);
    expect(res.totalExpenses).toBeCloseTo(-100.49);
    expect(res.net).toBeCloseTo(3099.51);
  });

  it('rejects unknown input keys (strict schema)', () => {
    expect(searchTransactions.input.safeParse({ bogus: 1 }).success).toBe(false);
  });

  it('rejects out-of-bounds/invalid limit', () => {
    expect(searchTransactions.input.safeParse({ limit: -1 }).success).toBe(false);
    expect(searchTransactions.input.safeParse({ limit: 5000 }).success).toBe(false);
    expect(searchTransactions.input.safeParse({ limit: NaN }).success).toBe(false);
    expect(searchTransactions.input.safeParse({ limit: 50 }).success).toBe(true);
  });

  it('rejects malformed and impossible dates', () => {
    expect(searchTransactions.input.safeParse({ from: 'not-a-date' }).success).toBe(false);
    expect(searchTransactions.input.safeParse({ to: '2026-99-99' }).success).toBe(false);
    expect(searchTransactions.input.safeParse({ from: '2026-02-30' }).success).toBe(false);
    expect(searchTransactions.input.safeParse({ from: '2026-06-01', to: '2026-06-30' }).success).toBe(true);
  });
});

describe('get_networth tool', () => {
  it('returns the dashboard summary', async () => {
    const api = apiWith({
      '/api/dashboard/summary': { totalBalance: 105000, dayOverDay: null, weekOverWeek: null, timestamp: 'x' },
    });
    const res = await getNetWorth.run(api, {});
    expect(res.totalBalance).toBe(105000);
  });
});
