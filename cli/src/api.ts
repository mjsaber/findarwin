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

export class ApiClient {
  constructor(
    private baseUrl: string,
    private token?: string,
    // Injectable for tests; defaults to global fetch.
    private fetcher: Fetcher = globalThis.fetch as unknown as Fetcher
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

    let res;
    try {
      res = await this.fetcher(url.toString(), { headers });
    } catch (e) {
      throw new ApiError(0, `Cannot reach Findarwin API at ${this.baseUrl} (${(e as Error).message})`);
    }
    if (!res.ok) {
      throw new ApiError(res.status, `API ${res.status} ${res.statusText} for ${path}`);
    }
    return (await res.json()) as T;
  }
}
