import { syncAccounts } from './services/simplefin.service';
import prisma from './prisma';

const MIN_SYNC_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes minimum between syncs
const MAX_RECENT_FAILURES = 3; // Skip sync if 3+ failures in last hour

async function shouldSkipSync(): Promise<{ skip: boolean; reason?: string }> {
  // Check last sync time - prevent rapid syncs
  const lastSync = await prisma.syncLog.findFirst({
    orderBy: { createdAt: 'desc' },
  });

  if (lastSync) {
    const timeSinceLastSync = Date.now() - lastSync.createdAt.getTime();
    if (timeSinceLastSync < MIN_SYNC_INTERVAL_MS) {
      const minutesAgo = Math.round(timeSinceLastSync / 60000);
      return {
        skip: true,
        reason: `Last sync was ${minutesAgo} minutes ago, minimum interval is 5 minutes`,
      };
    }
  }

  // Check recent failure count - circuit breaker
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const recentFailures = await prisma.syncLog.count({
    where: {
      success: false,
      createdAt: { gte: oneHourAgo },
    },
  });

  if (recentFailures >= MAX_RECENT_FAILURES) {
    return {
      skip: true,
      reason: `${recentFailures} failures in the last hour, circuit breaker active`,
    };
  }

  return { skip: false };
}

export async function initScheduler(): Promise<void> {
  console.log('[Scheduler] Checking if startup sync should run...');

  const { skip, reason } = await shouldSkipSync();

  if (skip) {
    console.log(`[Scheduler] Skipping startup sync: ${reason}`);
    return;
  }

  console.log('[Scheduler] Running startup sync...');
  try {
    const result = await syncAccounts();

    await prisma.syncLog.create({
      data: {
        success: result.success,
        accountsUpdated: result.count,
        historyRecordsCreated: result.historyRecordsCreated,
        transactionsCreated: result.transactionsCreated,
        error: result.error,
        trigger: 'startup',
      },
    });

    if (result.success) {
      console.log(
        `[Scheduler] Startup sync complete: ${result.count} accounts, ${result.historyRecordsCreated} history records created`
      );
    } else {
      console.error('[Scheduler] Startup sync failed:', result.error);
    }
  } catch (err) {
    console.error('[Scheduler] Startup sync error:', err);
    await prisma.syncLog.create({
      data: {
        success: false,
        error: err instanceof Error ? err.message : 'Unknown error',
        trigger: 'startup',
      },
    });
  }
}

// Export for use in sync route
export { shouldSkipSync };
