import axios from 'axios';
import prisma from '../prisma';

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

export interface SyncResult {
  success: boolean;
  count: number;
  historyRecordsCreated: number;
  historyRecordsSkipped: number;
  error?: string;
}

export async function syncAccounts(): Promise<SyncResult> {
  const accessUrl = process.env.ACCESS_URL;

  if (!accessUrl) {
    return {
      success: false,
      count: 0,
      historyRecordsCreated: 0,
      historyRecordsSkipped: 0,
      error: 'Server not configured with SimpleFIN ACCESS_URL',
    };
  }

  try {
    // Build fetch URL
    let fetchUrl = accessUrl;
    if (!fetchUrl.endsWith('/accounts')) {
      if (fetchUrl.endsWith('/')) {
        fetchUrl = fetchUrl.slice(0, -1);
      }
      fetchUrl += '/accounts';
    }

    console.log('[SimpleFIN] Fetching accounts from:', fetchUrl.replace(/:[^:]*@/, ':***@'));

    const response = await axios.get(fetchUrl);
    const data = response.data;
    const accounts = data.accounts;

    let historyRecordsCreated = 0;
    let historyRecordsSkipped = 0;
    const syncedAccounts = [];

    for (const acc of accounts) {
      const balance = parseFloat(acc.balance);
      const balanceDate = new Date(acc['balance-date'] * 1000);

      // Check if account already exists
      const existing = await prisma.account.findFirst({
        where: { simpleFinId: acc.id },
      });

      let accountId = '';

      if (existing) {
        // Update existing account with latest balance
        await prisma.account.update({
          where: { id: existing.id },
          data: {
            balance: balance,
            lastUpdated: balanceDate,
          },
        });
        accountId = existing.id;
        syncedAccounts.push(existing);
      } else {
        const newAcc = await prisma.account.create({
          data: {
            simpleFinId: acc.id,
            accountName: acc.name,
            institutionName: acc.org.name,
            type: 'depository',
            balance: balance,
            currency: acc.currency,
            lastUpdated: balanceDate,
          },
        });
        accountId = newAcc.id;
        syncedAccounts.push(newAcc);
      }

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
    }

    console.log(
      `[SimpleFIN] Sync complete: ${syncedAccounts.length} accounts, ${historyRecordsCreated} history records created, ${historyRecordsSkipped} skipped (within 24h)`
    );

    return {
      success: true,
      count: syncedAccounts.length,
      historyRecordsCreated,
      historyRecordsSkipped,
    };
  } catch (error) {
    console.error('[SimpleFIN] Sync Error:', error);
    return {
      success: false,
      count: 0,
      historyRecordsCreated: 0,
      historyRecordsSkipped: 0,
      error: 'Failed to sync with SimpleFIN',
    };
  }
}

async function shouldRecordHistory(accountId: string): Promise<boolean> {
  const lastHistory = await prisma.balanceHistory.findFirst({
    where: { accountId },
    orderBy: { timestamp: 'desc' },
  });

  if (!lastHistory) {
    return true;
  }

  const twentyFourHoursAgo = new Date(Date.now() - TWENTY_FOUR_HOURS_MS);
  return lastHistory.timestamp < twentyFourHoursAgo;
}
