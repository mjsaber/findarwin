import { describe, it, expect } from 'vitest';
import { ApiClient } from '../src/api';
import { searchTransactions, getNetWorth } from '../src/tools/registry';
import { fakeFetcher, recordingFetcher } from './helpers';

function apiWith(routes: Record<string, unknown>) {
  return new ApiClient('http://test', undefined, fakeFetcher(routes));
}

describe('search_transactions tool', () => {
  it('passes all filters to the server as query params', async () => {
    const { fetcher, calls } = recordingFetcher({
      transactions: [],
      summary: { totalIncome: 0, totalExpenses: 0, transactionCount: 0 },
      pagination: { total: 0, limit: 100, offset: 0 },
    });
    const api = new ApiClient('http://test', undefined, fetcher);
    await searchTransactions.run(api, {
      from: '2026-06-01',
      to: '2026-06-30',
      category: 'Groceries',
      query: 'whole',
    });
    expect(calls[0]).toContain('startDate=2026-06-01');
    expect(calls[0]).toContain('endDate=2026-06-30');
    expect(calls[0]).toContain('category=Groceries');
    expect(calls[0]).toContain('query=whole');
  });

  it('returns the server-computed summary and full count', async () => {
    // Server has already filtered to the 2 matching rows and aggregated totals.
    const api = apiWith({
      '/transactions': {
        transactions: [
          { id: '1', accountName: 'Checking', amount: -84.5, description: 'WHOLE FOODS', postedAt: '2026-06-10T12:00:00Z', category: 'Groceries' },
          { id: '2', accountName: 'Checking', amount: -40.25, description: 'TRADER JOES', postedAt: '2026-06-20T12:00:00Z', category: 'Groceries' },
        ],
        summary: { totalIncome: 0, totalExpenses: -124.75, transactionCount: 2 },
        pagination: { total: 2, limit: 100, offset: 0 },
      },
    });
    const res = await searchTransactions.run(api, { category: 'Groceries' });
    expect(res.count).toBe(2);
    expect(res.totalExpenses).toBeCloseTo(-124.75);
    expect(res.totalIncome).toBeCloseTo(0);
    expect(res.net).toBeCloseTo(-124.75);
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
