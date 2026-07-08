import prisma from '../prisma';
import { syncAccounts, SyncResult } from './simplefin.service';

/**
 * Single entry point for running a SimpleFIN sync and recording it in SyncLog.
 * Both sync endpoints (/simplefin/sync and /api/sync) go through this so every
 * run is observable and there is one place that owns the log write. Concurrency
 * is guarded inside syncAccounts (in-process lock).
 */
export async function runSyncAndLog(trigger: string): Promise<SyncResult> {
  const result = await syncAccounts();

  // Record non-fatal partial errors even on success so /status surfaces them.
  const loggedError =
    result.error ??
    (result.partialErrors && result.partialErrors.length > 0
      ? result.partialErrors.join('; ')
      : null);

  await prisma.syncLog.create({
    data: {
      success: result.success,
      accountsUpdated: result.count,
      historyRecordsCreated: result.historyRecordsCreated,
      transactionsCreated: result.transactionsCreated,
      error: loggedError,
      trigger,
    },
  });

  return result;
}
