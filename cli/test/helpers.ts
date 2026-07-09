import { Fetcher } from '../src/api';

/** A fake fetcher that routes by URL pathname to canned JSON responses. */
export function fakeFetcher(routes: Record<string, unknown>): Fetcher {
  return async (url: string) => {
    const path = new URL(url).pathname;
    const body = routes[path];
    if (body === undefined) {
      return { ok: false, status: 404, statusText: 'Not Found', json: async () => ({}) };
    }
    return { ok: true, status: 200, statusText: 'OK', json: async () => body };
  };
}

/** A fetcher that records request URLs and always returns the given body. */
export function recordingFetcher(body: unknown): { fetcher: Fetcher; calls: string[] } {
  const calls: string[] = [];
  const fetcher: Fetcher = async (url: string) => {
    calls.push(url);
    return { ok: true, status: 200, statusText: 'OK', json: async () => body };
  };
  return { fetcher, calls };
}
