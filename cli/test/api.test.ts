import { describe, it, expect } from 'vitest';
import { ApiClient, ApiError, Fetcher } from '../src/api';

function seq(responses: Array<{ ok: boolean; status: number } | 'throw'>): { fetcher: Fetcher; count: () => number } {
  let i = 0;
  const fetcher: Fetcher = async () => {
    const r = responses[Math.min(i, responses.length - 1)];
    i++;
    if (r === 'throw') throw new Error('ECONNRESET');
    return { ok: r.ok, status: r.status, statusText: 'x', json: async () => ({ ok: true }) };
  };
  return { fetcher, count: () => i };
}

describe('ApiClient retries', () => {
  it('retries transient 5xx then succeeds', async () => {
    const { fetcher, count } = seq([{ ok: false, status: 503 }, { ok: true, status: 200 }]);
    const api = new ApiClient('http://t', undefined, fetcher, [0, 0]);
    await api.get('/x');
    expect(count()).toBe(2);
  });

  it('retries network errors then succeeds', async () => {
    const { fetcher, count } = seq(['throw', { ok: true, status: 200 }]);
    const api = new ApiClient('http://t', undefined, fetcher, [0, 0]);
    await api.get('/x');
    expect(count()).toBe(2);
  });

  it('does NOT retry 4xx', async () => {
    const { fetcher, count } = seq([{ ok: false, status: 400 }]);
    const api = new ApiClient('http://t', undefined, fetcher, [0, 0]);
    await expect(api.get('/x')).rejects.toBeInstanceOf(ApiError);
    expect(count()).toBe(1);
  });

  it('gives up after exhausting retries', async () => {
    const { fetcher, count } = seq([{ ok: false, status: 500 }]);
    const api = new ApiClient('http://t', undefined, fetcher, [0]);
    await expect(api.get('/x')).rejects.toBeInstanceOf(ApiError);
    expect(count()).toBe(2); // initial + 1 retry
  });
});
