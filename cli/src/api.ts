/**
 * Thin typed HTTP client for the Findarwin API. The CLI never touches the DB
 * directly — the server owns Prisma, validation, and (optional) auth.
 */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface Fetcher {
  (url: string, init?: { headers?: Record<string, string> }): Promise<{
    ok: boolean;
    status: number;
    statusText: string;
    json: () => Promise<unknown>;
  }>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class ApiClient {
  constructor(
    private baseUrl: string,
    private token?: string,
    // Injectable for tests; defaults to global fetch.
    private fetcher: Fetcher = globalThis.fetch as unknown as Fetcher,
    // Backoff schedule; one attempt per entry + the initial try. [] = no retry.
    private retryDelaysMs: number[] = [200, 500]
  ) {}

  async get<T>(
    path: string,
    query: Record<string, string | number | undefined> = {}
  ): Promise<T> {
    const url = new URL(this.baseUrl.replace(/\/$/, '') + path);
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;

    // Retry transient failures (network errors and 5xx) with backoff; never
    // retry 4xx (client errors are not transient).
    const maxAttempts = this.retryDelaysMs.length + 1;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      let res;
      try {
        res = await this.fetcher(url.toString(), { headers });
      } catch (e) {
        if (attempt === maxAttempts) {
          throw new ApiError(0, `Cannot reach Findarwin API at ${this.baseUrl} (${(e as Error).message})`);
        }
        await sleep(this.retryDelaysMs[attempt - 1]);
        continue;
      }
      if (!res.ok) {
        if (res.status >= 500 && attempt < maxAttempts) {
          await sleep(this.retryDelaysMs[attempt - 1]);
          continue;
        }
        throw new ApiError(res.status, `API ${res.status} ${res.statusText} for ${path}`);
      }
      return (await res.json()) as T;
    }
    // Unreachable, but satisfies TS.
    throw new ApiError(0, 'retry loop exited unexpectedly');
  }
}
