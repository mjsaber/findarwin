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
