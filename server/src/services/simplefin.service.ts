import axios, { AxiosError, AxiosResponse } from 'axios';
import prisma from '../prisma';
import { sleep } from './sleep';

// Use 23 hours to ensure daily syncs always create history even with slight timing variations
const TWENTY_THREE_HOURS_MS = 23 * 60 * 60 * 1000;
const COLD_START_DAYS = 60;
const INCREMENTAL_DAYS = 7;
const REQUEST_TIMEOUT_MS = 300_000;
const MAX_RETRIES = 3;
const RETRY_DELAYS_MS = [5_000, 15_000, 45_000];

export interface SyncResult {
  success: boolean;
  count: number;
  historyRecordsCreated: number;
  historyRecordsSkipped: number;
  transactionsCreated: number;
  transactionsUpdated: number;
  error?: string;
  /** Non-fatal per-institution errors reported by SimpleFIN (errors[]). */
  partialErrors?: string[];
}

interface SimpleFINTransaction {
  id: string;
  posted: number;
  amount: string;
  description: string;
}

interface SimpleFINAccount {
  id: string;
  name: string;
  balance: string;
  'balance-date': number;
  currency: string;
  org: { name: string };
  transactions?: SimpleFINTransaction[];
}

// In-process lock: serialize concurrent syncs so two overlapping calls (e.g.
// the two sync endpoints, or a startup + manual sync) can never race to create
// duplicate accounts. Concurrent callers share the single in-flight run.
let syncInProgress: Promise<SyncResult> | null = null;

export function syncAccounts(): Promise<SyncResult> {
  if (syncInProgress) {
    return syncInProgress;
  }
  syncInProgress = doSyncAccounts().finally(() => {
    syncInProgress = null;
  });
  return syncInProgress;
}

async function doSyncAccounts(): Promise<SyncResult> {
  const accessUrl = process.env.ACCESS_URL;

  if (!accessUrl) {
    return {
      success: false,
      count: 0,
      historyRecordsCreated: 0,
      historyRecordsSkipped: 0,
      transactionsCreated: 0,
      transactionsUpdated: 0,
      error: 'Server not configured with SimpleFIN ACCESS_URL',
    };
  }

  try {
    // Determine date range for transactions
    const { startDate, endDate } = await calculateDateRange();

    // Parse the access URL to extract credentials and build clean URL
    const urlObj = new URL(accessUrl);
    const username = urlObj.username;
    const password = urlObj.password;

    // Build clean URL without credentials (to avoid redirect stripping)
    urlObj.username = '';
    urlObj.password = '';
    let fetchUrl = urlObj.toString();

    if (!fetchUrl.endsWith('/accounts')) {
      if (fetchUrl.endsWith('/')) {
        fetchUrl = fetchUrl.slice(0, -1);
      }
      fetchUrl += '/accounts';
    }

    // Add date range params for transactions
    const startTimestamp = Math.floor(startDate.getTime() / 1000);
    const endTimestamp = Math.floor(endDate.getTime() / 1000);
    fetchUrl += `?start-date=${startTimestamp}&end-date=${endTimestamp}`;

    console.log('[SimpleFIN] Fetching accounts from:', fetchUrl);
    console.log(`[SimpleFIN] Date range: ${startDate.toISOString()} to ${endDate.toISOString()}`);

    // Use explicit Authorization header to survive redirects
    const auth = Buffer.from(`${username}:${password}`).toString('base64');
    const response = await fetchWithRetry(fetchUrl, {
      headers: { Authorization: `Basic ${auth}` },
      timeout: REQUEST_TIMEOUT_MS,
    });
    const data = response.data;
    const accounts: SimpleFINAccount[] = data.accounts;

    // SimpleFIN returns HTTP 200 with a top-level errors[] when an institution
    // needs attention (its balance may be stale/absent). Surface these instead
    // of reporting a clean success.
    const partialErrors: string[] = Array.isArray(data.errors)
      ? data.errors.map((e: unknown) => String(e))
      : [];
    if (partialErrors.length > 0) {
      console.warn('[SimpleFIN] Partial errors from bridge:', partialErrors);
    }

    let historyRecordsCreated = 0;
    let historyRecordsSkipped = 0;
    let transactionsCreated = 0;
    let transactionsUpdated = 0;
    const syncedAccounts = [];

    for (const acc of accounts) {
      const balance = parseFloat(acc.balance);
      const balanceDate = new Date(acc['balance-date'] * 1000);

      // Race-safe dedup: upsert on the unique simpleFinId. Even if two syncs
      // overlap, the unique constraint guarantees one account row per id.
      const account = await prisma.account.upsert({
        where: { simpleFinId: acc.id },
        create: {
          simpleFinId: acc.id,
          accountName: acc.name,
          institutionName: acc.org.name,
          type: 'depository',
          balance: balance,
          currency: acc.currency,
          lastUpdated: balanceDate,
        },
        update: {
          balance: balance,
          lastUpdated: balanceDate,
        },
      });
      const accountId = account.id;
      syncedAccounts.push(account);

      // Check if we should create history (24h deduplication)
      const shouldCreateHistory = await shouldRecordHistory(accountId);

      if (shouldCreateHistory) {
        await prisma.balanceHistory.create({
          data: {
            accountId: accountId,
            balance: balance,
            timestamp: new Date(),
          },
        });
        historyRecordsCreated++;
      } else {
        historyRecordsSkipped++;
      }

      // Sync transactions
      if (acc.transactions && acc.transactions.length > 0) {
        const txnResult = await syncTransactions(accountId, acc.transactions);
        transactionsCreated += txnResult.created;
        transactionsUpdated += txnResult.updated;
      }
    }

    console.log(
      `[SimpleFIN] Sync complete: ${syncedAccounts.length} accounts, ` +
        `${historyRecordsCreated} history created, ${historyRecordsSkipped} history skipped, ` +
        `${transactionsCreated} transactions created, ${transactionsUpdated} transactions updated`
    );

    return {
      success: true,
      count: syncedAccounts.length,
      historyRecordsCreated,
      historyRecordsSkipped,
      transactionsCreated,
      transactionsUpdated,
      ...(partialErrors.length > 0 ? { partialErrors } : {}),
    };
  } catch (error) {
    const errorMessage = formatSyncError(error);
    console.error('[SimpleFIN] Sync Error:', errorMessage);
    return {
      success: false,
      count: 0,
      historyRecordsCreated: 0,
      historyRecordsSkipped: 0,
      transactionsCreated: 0,
      transactionsUpdated: 0,
      error: errorMessage,
    };
  }
}

function isRetryable(error: unknown): boolean {
  if (!(error instanceof AxiosError)) return false;
  if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT' || error.code === 'ECONNRESET') {
    return true;
  }
  const status = error.response?.status;
  return status !== undefined && status >= 500;
}

async function fetchWithRetry(
  url: string,
  config: Parameters<typeof axios.get>[1]
): Promise<AxiosResponse> {
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      return await axios.get(url, config);
    } catch (error) {
      const isLastAttempt = attempt === MAX_RETRIES - 1;
      if (isLastAttempt || !isRetryable(error)) {
        throw error;
      }
      const delay = RETRY_DELAYS_MS[attempt];
      console.log(`[SimpleFIN] Request failed (attempt ${attempt + 1}/${MAX_RETRIES}), retrying in ${delay / 1000}s...`);
      await sleep(delay);
    }
  }
  // Unreachable, but satisfies TypeScript
  throw new Error('Retry loop exited unexpectedly');
}

function formatSyncError(error: unknown): string {
  if (error instanceof AxiosError) {
    const status = error.response?.status;
    const statusText = error.response?.statusText;
    if (status) {
      const body = typeof error.response?.data === 'string'
        ? error.response.data.slice(0, 200)
        : '';
      return `SimpleFIN returned HTTP ${status} ${statusText || ''}${body ? `: ${body}` : ''}`;
    }
    if (error.code === 'ECONNABORTED') {
      return `SimpleFIN request timed out after ${REQUEST_TIMEOUT_MS / 1000}s`;
    }
    if (error.code) {
      return `SimpleFIN network error: ${error.code} — ${error.message}`;
    }
    return `SimpleFIN request failed: ${error.message}`;
  }
  if (error instanceof Error) {
    return `SimpleFIN sync error: ${error.message}`;
  }
  return 'SimpleFIN sync failed with an unknown error';
}

async function calculateDateRange(): Promise<{ startDate: Date; endDate: Date }> {
  const endDate = new Date();

  // Check if we have any transactions (cold start vs incremental)
  const transactionCount = await prisma.transaction.count();

  let daysBack: number;
  if (transactionCount === 0) {
    // Cold start - fetch maximum history
    daysBack = COLD_START_DAYS;
    console.log('[SimpleFIN] Cold start detected, fetching last 60 days');
  } else {
    // Incremental - fetch with overlap window
    daysBack = INCREMENTAL_DAYS;
    console.log('[SimpleFIN] Incremental sync, fetching last 7 days');
  }

  const startDate = new Date(endDate.getTime() - daysBack * 24 * 60 * 60 * 1000);

  return { startDate, endDate };
}

async function syncTransactions(
  accountId: string,
  transactions: SimpleFINTransaction[]
): Promise<{ created: number; updated: number }> {
  let created = 0;
  let updated = 0;

  for (const txn of transactions) {
    const amount = parseFloat(txn.amount);
    const postedAt = new Date(txn.posted * 1000);

    // Use upsert for deduplication
    const result = await prisma.transaction.upsert({
      where: { simpleFinId: txn.id },
      create: {
        simpleFinId: txn.id,
        accountId: accountId,
        amount: amount,
        description: txn.description,
        postedAt: postedAt,
      },
      update: {
        // Update in case description or amount changed
        amount: amount,
        description: txn.description,
      },
    });

    // Check if this was a create or update by comparing timestamps
    const isNew =
      result.createdAt.getTime() === result.updatedAt.getTime() ||
      result.updatedAt.getTime() - result.createdAt.getTime() < 1000;

    if (isNew) {
      created++;
    } else {
      updated++;
    }
  }

  return { created, updated };
}

async function shouldRecordHistory(accountId: string): Promise<boolean> {
  const lastHistory = await prisma.balanceHistory.findFirst({
    where: { accountId },
    orderBy: { timestamp: 'desc' },
  });

  if (!lastHistory) {
    return true;
  }

  // Use 23 hours instead of 24 to handle timing jitter in daily cron jobs
  // This ensures a sync at 10:00 AM today will always record history
  // even if yesterday's sync was at 10:00:30 AM
  const thresholdTime = new Date(Date.now() - TWENTY_THREE_HOURS_MS);
  return lastHistory.timestamp < thresholdTime;
}
