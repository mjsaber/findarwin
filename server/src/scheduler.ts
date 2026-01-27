import { syncAccounts } from './services/simplefin.service';
import prisma from './prisma';

export function initScheduler(): void {
  // Run sync on server startup
  console.log('[Scheduler] Running startup sync...');
  syncAccounts()
    .then(async (result) => {
      // Log to SyncLog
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
    })
    .catch(async (err) => {
      console.error('[Scheduler] Startup sync error:', err);
      await prisma.syncLog.create({
        data: {
          success: false,
          error: err instanceof Error ? err.message : 'Unknown error',
          trigger: 'startup',
        },
      });
    });
}
