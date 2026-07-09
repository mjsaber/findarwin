import { describe, it, expect } from 'vitest';
import { ApiClient } from '../src/api';
import { listToolsResult, callToolResult } from '../src/mcp';
import { TOOLS } from '../src/tools/registry';
import { fakeFetcher } from './helpers';

describe('MCP adapter', () => {
  it('lists every registry tool with a JSON input schema', () => {
    const { tools } = listToolsResult();
    expect(tools).toHaveLength(TOOLS.length);
    for (const t of tools) {
      expect(t.name).toBeTruthy();
      expect(t.description).toBeTruthy();
      expect(t.inputSchema).toBeTruthy();
      expect((t.inputSchema as any).type).toBe('object');
    }
  });

  it('executes a tool call and returns JSON content', async () => {
    const api = new ApiClient(
      'http://test',
      undefined,
      fakeFetcher({
        '/transactions': {
          transactions: [
            { id: '1', accountName: 'Checking', amount: -84.5, description: 'WHOLE FOODS', postedAt: '2026-06-10T12:00:00Z', category: 'Groceries' },
          ],
          summary: { totalExpenses: -84.5, totalIncome: 0, transactionCount: 1 },
          pagination: { total: 1 },
        },
      })
    );
    const res = await callToolResult(api, 'search_transactions', { category: 'Groceries' });
    expect(res.isError).toBeUndefined();
    const data = JSON.parse(res.content[0].text);
    expect(data.count).toBe(1);
  });

  it('returns an error result for an unknown tool', async () => {
    const api = new ApiClient('http://test', undefined, fakeFetcher({}));
    const res = await callToolResult(api, 'delete_everything', {});
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain('Unknown tool');
  });

  it('returns an error result for invalid arguments', async () => {
    const api = new ApiClient('http://test', undefined, fakeFetcher({}));
    const res = await callToolResult(api, 'search_transactions', { from: 'not-a-date' });
    expect(res.isError).toBe(true);
    expect(res.content[0].text).toContain('Invalid arguments');
  });
});
