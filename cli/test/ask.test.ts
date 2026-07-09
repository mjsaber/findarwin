import { describe, it, expect, afterEach } from 'vitest';
import { ApiClient } from '../src/api';
import { runAsk } from '../src/ask';
import { __setAskProviderForTests } from '../src/ai';
import { fakeFetcher } from './helpers';

const cfg = { baseUrl: 'http://test', geminiApiKey: 'fake' };

function api() {
  return new ApiClient(
    'http://test',
    undefined,
    fakeFetcher({
      '/transactions': {
        transactions: [
          { id: '1', accountName: 'Checking', amount: -84.5, description: 'WHOLE FOODS', postedAt: '2026-06-10T12:00:00Z', category: 'Groceries' },
          { id: '2', accountName: 'Checking', amount: -40.0, description: 'TRADER JOES', postedAt: '2026-06-20T12:00:00Z', category: 'Groceries' },
          { id: '3', accountName: 'Checking', amount: 3200, description: 'PAYROLL', postedAt: '2026-06-01T12:00:00Z', category: 'Income' },
        ],
        summary: { totalExpenses: -124.5, totalIncome: 3200, transactionCount: 3 },
        pagination: { total: 3 },
      },
    })
  );
}

afterEach(() => __setAskProviderForTests(null));

describe('fin ask (tool-calling)', () => {
  it('plans a tool call, executes it, and answers with provenance', async () => {
    // Fake provider: plan → search_transactions(Groceries); answer → cites total.
    __setAskProviderForTests({
      generateText: async (prompt: string) => {
        if (prompt.includes('query planner')) {
          return JSON.stringify({
            toolCalls: [
              { tool: 'search_transactions', input: { from: '2026-06-01', to: '2026-06-30', category: 'Groceries' } },
            ],
          });
        }
        return JSON.stringify({ answer: 'You spent $124.50 on Groceries in June.', caveats: [] });
      },
    });

    const res = await runAsk('how much did we spend on groceries last month?', api(), cfg);
    expect(res.answer).toContain('124.50');
    expect(res.toolCalls).toHaveLength(1);
    expect(res.toolCalls[0].tool).toBe('search_transactions');
    expect(res.toolCalls[0].rowCount).toBe(2);
    expect(res.asOf).toBeTruthy();
  });

  it('ignores hallucinated/unknown tools and records a caveat', async () => {
    __setAskProviderForTests({
      generateText: async (prompt: string) => {
        if (prompt.includes('query planner')) {
          return JSON.stringify({ toolCalls: [{ tool: 'delete_everything', input: {} }] });
        }
        return JSON.stringify({ answer: 'x', caveats: [] });
      },
    });
    const res = await runAsk('drop my data', api(), cfg);
    expect(res.toolCalls).toHaveLength(0);
    expect(res.caveats.join(' ')).toContain('delete_everything');
  });

  it('flags invented numbers not backed by tool outputs', async () => {
    __setAskProviderForTests({
      generateText: async (prompt: string) => {
        if (prompt.includes('query planner')) {
          return JSON.stringify({ toolCalls: [{ tool: 'search_transactions', input: { category: 'Groceries' } }] });
        }
        return JSON.stringify({ answer: 'You spent $9,999.00 on groceries.', caveats: [] });
      },
    });
    const res = await runAsk('groceries?', api(), cfg);
    expect(res.caveats.join(' ')).toMatch(/Unverified figures/);
    expect(res.caveats.join(' ')).toContain('9999');
  });

  it('caps the number of tool calls', async () => {
    __setAskProviderForTests({
      generateText: async (prompt: string) => {
        if (prompt.includes('query planner')) {
          return JSON.stringify({ toolCalls: Array(6).fill({ tool: 'search_transactions', input: {} }) });
        }
        return JSON.stringify({ answer: 'ok', caveats: [] });
      },
    });
    const res = await runAsk('x', api(), cfg);
    expect(res.toolCalls.length).toBe(4);
  });

  it('marks scalar-tool provenance as ok, not "0 rows"', async () => {
    __setAskProviderForTests({
      generateText: async (prompt: string) => {
        if (prompt.includes('query planner')) {
          return JSON.stringify({ toolCalls: [{ tool: 'get_networth', input: {} }] });
        }
        return JSON.stringify({ answer: 'Net worth is fine.', caveats: [] });
      },
    });
    const netApi = new ApiClient(
      'http://test',
      undefined,
      fakeFetcher({ '/api/dashboard/summary': { totalBalance: 105000, dayOverDay: null, weekOverWeek: null, timestamp: 'x' } })
    );
    const res = await runAsk('net worth?', netApi, cfg);
    expect(res.toolCalls[0].resultKind).toBe('scalar');
    expect(res.toolCalls[0].rowCount).toBeNull();
  });

  it('errors clearly when AI is not configured', async () => {
    __setAskProviderForTests(null);
    await expect(runAsk('q', api(), { baseUrl: 'http://test' })).rejects.toThrow(/AI not configured/);
  });
});
