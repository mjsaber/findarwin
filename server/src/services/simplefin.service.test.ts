import { describe, it, expect, beforeAll, afterAll, vi, beforeEach, afterEach } from 'vitest';
import axios, { AxiosError, AxiosHeaders } from 'axios';
import prisma from '../prisma';
import { syncAccounts } from './simplefin.service';
import { runSyncAndLog } from './sync-runner';

// Only mock axios.get — keep AxiosError/AxiosHeaders real so instanceof checks work
vi.mock('axios', async (importOriginal) => {
  const actual = await importOriginal<typeof import('axios')>();
  return {
    ...actual,
    default: {
      ...actual.default,
      get: vi.fn(),
    },
  };
});

// Mock sleep to resolve immediately so retry tests don't wait
vi.mock('./sleep', () => ({
  sleep: vi.fn().mockResolvedValue(undefined),
}));

const mockedGet = vi.mocked(axios.get);

function makeAxiosError(opts: {
  status?: number;
  statusText?: string;
  code?: string;
  data?: string;
}): AxiosError {
  const error = new AxiosError(
    opts.code ? `Request failed: ${opts.code}` : `Request failed with status ${opts.status}`,
    opts.code,
  );
  if (opts.status) {
    error.response = {
      status: opts.status,
      statusText: opts.statusText || '',
      data: opts.data || '',
      headers: {},
      config: { headers: new AxiosHeaders() },
    };
  }
  return error;
}

describe('syncAccounts error handling and retry', () => {
  const originalEnv = process.env.ACCESS_URL;

  beforeEach(() => {
    process.env.ACCESS_URL = 'https://user:pass@beta-bridge.simplefin.org/simplefin';
    mockedGet.mockReset();
  });

  afterEach(() => {
    if (originalEnv) {
      process.env.ACCESS_URL = originalEnv;
    } else {
      delete process.env.ACCESS_URL;
    }
  });

  it('should return descriptive error for HTTP 401', async () => {
    mockedGet.mockRejectedValueOnce(
      makeAxiosError({ status: 401, statusText: 'Unauthorized' })
    );

    const result = await syncAccounts();
    expect(result.success).toBe(false);
    expect(result.error).toContain('HTTP 401');
    expect(result.error).toContain('Unauthorized');
    expect(mockedGet).toHaveBeenCalledTimes(1);
  });

  it('should return descriptive error for timeout', async () => {
    mockedGet.mockRejectedValue(
      makeAxiosError({ code: 'ECONNABORTED' })
    );

    const result = await syncAccounts();
    expect(result.success).toBe(false);
    expect(result.error).toContain('timed out');
    expect(result.error).toContain('300s');
    expect(mockedGet).toHaveBeenCalledTimes(3);
  });

  it('should retry on 5xx errors up to 3 times', async () => {
    mockedGet.mockRejectedValue(
      makeAxiosError({ status: 503, statusText: 'Service Unavailable' })
    );

    const result = await syncAccounts();
    expect(result.success).toBe(false);
    expect(result.error).toContain('HTTP 503');
    expect(mockedGet).toHaveBeenCalledTimes(3);
  });

  it('should succeed on retry after transient failure', async () => {
    mockedGet
      .mockRejectedValueOnce(makeAxiosError({ status: 502, statusText: 'Bad Gateway' }))
      .mockResolvedValueOnce({
        data: { accounts: [] },
        status: 200,
        statusText: 'OK',
        headers: {},
        config: { headers: new AxiosHeaders() },
      });

    const result = await syncAccounts();
    expect(result.success).toBe(true);
    expect(mockedGet).toHaveBeenCalledTimes(2);
  });

  it('should not retry on 4xx errors', async () => {
    mockedGet.mockRejectedValueOnce(
      makeAxiosError({ status: 403, statusText: 'Forbidden' })
    );

    const result = await syncAccounts();
    expect(result.success).toBe(false);
    expect(mockedGet).toHaveBeenCalledTimes(1);
  });

  it('should include response body snippet in error for HTTP errors', async () => {
    mockedGet.mockRejectedValueOnce(
      makeAxiosError({ status: 400, statusText: 'Bad Request', data: 'Invalid date parameter' })
    );

    const result = await syncAccounts();
    expect(result.error).toContain('Invalid date parameter');
  });

  it('should set timeout on axios request', async () => {
    mockedGet.mockResolvedValueOnce({
      data: { accounts: [] },
      status: 200,
      statusText: 'OK',
      headers: {},
      config: { headers: new AxiosHeaders() },
    });

    await syncAccounts();
    expect(mockedGet).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ timeout: 300_000 })
    );
  });

  it('should return descriptive error for network errors', async () => {
    mockedGet.mockRejectedValue(
      makeAxiosError({ code: 'ECONNRESET' })
    );

    const result = await syncAccounts();
    expect(result.success).toBe(false);
    expect(result.error).toContain('ECONNRESET');
    expect(mockedGet).toHaveBeenCalledTimes(3);
  });
});

describe('syncAccounts account dedup + partial errors', () => {
  const originalEnv = process.env.ACCESS_URL;
  const nowSec = Math.floor(Date.now() / 1000);

  function okResponse(body: any) {
    return {
      data: body,
      status: 200,
      statusText: 'OK',
      headers: {},
      config: { headers: new AxiosHeaders() },
    };
  }

  const oneAccount = {
    accounts: [
      {
        id: 'acc-unique-1',
        name: 'Checking',
        balance: '100.00',
        'balance-date': nowSec,
        currency: 'USD',
        org: { name: 'Test Bank' },
        transactions: [],
      },
    ],
  };

  beforeEach(async () => {
    process.env.ACCESS_URL = 'https://user:pass@beta-bridge.simplefin.org/simplefin';
    mockedGet.mockReset();
    await prisma.syncLog.deleteMany();
    await prisma.transaction.deleteMany();
    await prisma.balanceHistory.deleteMany();
    await prisma.account.deleteMany();
  });

  afterEach(() => {
    if (originalEnv) process.env.ACCESS_URL = originalEnv;
    else delete process.env.ACCESS_URL;
  });

  it('does not create duplicate accounts when synced twice with the same simpleFinId', async () => {
    mockedGet.mockResolvedValue(okResponse(oneAccount));

    const first = await syncAccounts();
    expect(first.success).toBe(true);
    expect(first.count).toBe(1);

    const second = await syncAccounts();
    expect(second.success).toBe(true);

    const accounts = await prisma.account.findMany({ where: { simpleFinId: 'acc-unique-1' } });
    expect(accounts).toHaveLength(1);
    expect(accounts[0].balance).toBe(100);
  });

  it('surfaces SimpleFIN top-level errors[] as partialErrors', async () => {
    mockedGet.mockResolvedValue(
      okResponse({ accounts: [], errors: ['Connection to Test Bank may need attention'] })
    );

    const result = await syncAccounts();
    expect(result.success).toBe(true);
    expect(result.partialErrors).toBeDefined();
    expect(result.partialErrors).toContain('Connection to Test Bank may need attention');
  });

  it('runSyncAndLog writes a SyncLog row (shared path for both endpoints)', async () => {
    mockedGet.mockResolvedValue(okResponse(oneAccount));

    const result = await runSyncAndLog('manual');
    expect(result.success).toBe(true);

    const logs = await prisma.syncLog.findMany();
    expect(logs).toHaveLength(1);
    expect(logs[0].success).toBe(true);
    expect(logs[0].trigger).toBe('manual');
    expect(logs[0].accountsUpdated).toBe(1);
  });
});

describe('syncAccounts duplicate-tolerance (same account via multiple connections / reconnects)', () => {
  const originalEnv = process.env.ACCESS_URL;
  const nowSec = Math.floor(Date.now() / 1000);

  function okResponse(body: any) {
    return {
      data: body,
      status: 200,
      statusText: 'OK',
      headers: {},
      config: { headers: new AxiosHeaders() },
    };
  }

  function feedAccount(overrides: Partial<Record<string, any>> = {}) {
    return {
      id: 'conn1-acct',
      name: 'CPC CHECKING (0150)',
      balance: '500.00',
      'balance-date': nowSec,
      currency: 'USD',
      org: { name: 'Chase Bank' },
      transactions: [],
      ...overrides,
    };
  }

  beforeEach(async () => {
    process.env.ACCESS_URL = 'https://user:pass@beta-bridge.simplefin.org/simplefin';
    mockedGet.mockReset();
    await prisma.syncLog.deleteMany();
    await prisma.transaction.deleteMany();
    await prisma.balanceHistory.deleteMany();
    await prisma.account.deleteMany();
  });

  afterEach(() => {
    if (originalEnv) process.env.ACCESS_URL = originalEnv;
    else delete process.env.ACCESS_URL;
  });

  it('collapses the same account exposed by two connections, preferring the existing row', async () => {
    const existing = await prisma.account.create({
      data: {
        simpleFinId: 'conn1-acct',
        accountName: 'CPC CHECKING (0150)',
        institutionName: 'Chase Bank',
        balance: 400,
      },
    });

    mockedGet.mockResolvedValue(
      okResponse({
        accounts: [
          feedAccount({
            id: 'conn2-acct',
            transactions: [
              { id: 'conn2-tx1', posted: nowSec, amount: '-10.00', description: 'Coffee' },
            ],
          }),
          feedAccount({
            id: 'conn1-acct',
            transactions: [
              { id: 'conn1-tx1', posted: nowSec, amount: '-10.00', description: 'Coffee' },
            ],
          }),
        ],
      })
    );

    const result = await syncAccounts();
    expect(result.success).toBe(true);
    expect(result.count).toBe(1);
    expect(result.duplicatesSkipped).toBe(1);

    const accounts = await prisma.account.findMany();
    expect(accounts).toHaveLength(1);
    expect(accounts[0].id).toBe(existing.id);
    expect(accounts[0].simpleFinId).toBe('conn1-acct');
    expect(accounts[0].balance).toBe(500);

    // The skipped connection's copy of the transactions must not be ingested
    const txs = await prisma.transaction.findMany();
    expect(txs).toHaveLength(1);
    expect(txs[0].simpleFinId).toBe('conn1-tx1');
  });

  it('collapses in-feed duplicates even when neither id is known yet', async () => {
    mockedGet.mockResolvedValue(
      okResponse({
        accounts: [feedAccount({ id: 'conn1-acct' }), feedAccount({ id: 'conn2-acct' })],
      })
    );

    const result = await syncAccounts();
    expect(result.success).toBe(true);
    expect(result.count).toBe(1);
    expect(result.duplicatesSkipped).toBe(1);
    expect(await prisma.account.count()).toBe(1);
  });

  it('re-links an existing account when a reconnect changes its SimpleFIN id', async () => {
    const label = await prisma.label.create({ data: { name: 'Banking-relink-test' } });
    const existing = await prisma.account.create({
      data: {
        simpleFinId: 'old-connection-id',
        accountName: 'CPC CHECKING (0150)',
        institutionName: 'Chase Bank',
        balance: 400,
        labelId: label.id,
      },
    });
    await prisma.balanceHistory.create({
      data: { accountId: existing.id, balance: 400, timestamp: new Date(Date.now() - 48 * 3600 * 1000) },
    });

    // Feed no longer contains old-connection-id; same org+name arrives under a new id
    mockedGet.mockResolvedValue(okResponse({ accounts: [feedAccount({ id: 'new-connection-id' })] }));

    const result = await syncAccounts();
    expect(result.success).toBe(true);
    expect(result.accountsRelinked).toBe(1);

    const accounts = await prisma.account.findMany();
    expect(accounts).toHaveLength(1);
    expect(accounts[0].id).toBe(existing.id);
    expect(accounts[0].simpleFinId).toBe('new-connection-id');
    expect(accounts[0].labelId).toBe(label.id);
    // Prior history is preserved on the same row
    expect(await prisma.balanceHistory.count({ where: { accountId: existing.id } })).toBeGreaterThanOrEqual(1);

    await prisma.label.delete({ where: { id: label.id } });
  });

  it('does not merge distinct accounts that share an institution', async () => {
    mockedGet.mockResolvedValue(
      okResponse({
        accounts: [
          feedAccount({ id: 'a1', name: 'CPC CHECKING (8892)' }),
          feedAccount({ id: 'a2', name: 'CPC CHECKING (0150)' }),
        ],
      })
    );

    const result = await syncAccounts();
    expect(result.success).toBe(true);
    expect(result.count).toBe(2);
    expect(result.duplicatesSkipped ?? 0).toBe(0);
    expect(await prisma.account.count()).toBe(2);
  });

  it('refreshes a stale account name from the feed on upsert', async () => {
    await prisma.account.create({
      data: {
        simpleFinId: 'conn1-acct',
        accountName: 'CPC CHECKING',
        institutionName: 'Chase Bank',
        balance: 400,
      },
    });

    mockedGet.mockResolvedValue(okResponse({ accounts: [feedAccount()] }));

    const result = await syncAccounts();
    expect(result.success).toBe(true);

    const account = await prisma.account.findUnique({ where: { simpleFinId: 'conn1-acct' } });
    expect(account?.accountName).toBe('CPC CHECKING (0150)');
  });
});

// We'll test the deduplication logic directly
describe('Sync Deduplication Logic', () => {
  let accountId: string;

  beforeAll(async () => {
    // Clean up
    await prisma.balanceHistory.deleteMany();
    await prisma.account.deleteMany();

    // Create test account
    const account = await prisma.account.create({
      data: {
        accountName: 'Test Sync Account',
        balance: 1000,
      },
    });
    accountId = account.id;
  });

  afterAll(async () => {
    await prisma.balanceHistory.deleteMany();
    await prisma.account.deleteMany();
  });

  it('should create history when no previous history exists', async () => {
    // No history exists yet
    const count = await prisma.balanceHistory.count({
      where: { accountId },
    });
    expect(count).toBe(0);

    // Create first history record
    await prisma.balanceHistory.create({
      data: {
        accountId,
        balance: 1000,
        timestamp: new Date(),
      },
    });

    const newCount = await prisma.balanceHistory.count({
      where: { accountId },
    });
    expect(newCount).toBe(1);
  });

  it('should determine if history should be created based on 24h window', async () => {
    // Get last history
    const lastHistory = await prisma.balanceHistory.findFirst({
      where: { accountId },
      orderBy: { timestamp: 'desc' },
    });

    expect(lastHistory).not.toBeNull();

    // Check if it's within 24 hours (it should be since we just created it)
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const isWithin24h = lastHistory!.timestamp > twentyFourHoursAgo;
    expect(isWithin24h).toBe(true);
  });

  it('should allow history creation when last record is older than 24h', async () => {
    // Create a history record dated 25 hours ago
    const twentyFiveHoursAgo = new Date(Date.now() - 25 * 60 * 60 * 1000);

    await prisma.balanceHistory.create({
      data: {
        accountId,
        balance: 1100,
        timestamp: twentyFiveHoursAgo,
      },
    });

    // Now check - the 25h old record should allow new history
    const lastHistory = await prisma.balanceHistory.findFirst({
      where: { accountId },
      orderBy: { timestamp: 'desc' },
    });

    // The most recent is still the one we created in test 1 (within 24h)
    // But if we find the 25h old one, it would allow creation
    const oldHistory = await prisma.balanceHistory.findFirst({
      where: {
        accountId,
        timestamp: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      },
    });

    expect(oldHistory).not.toBeNull();
    expect(oldHistory!.balance).toBe(1100);
  });
});
