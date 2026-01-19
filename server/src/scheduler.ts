import cron from 'node-cron';
import { syncAccounts } from './services/simplefin.service';

export function initScheduler(): void {
  // Run sync on server startup
  console.log('[Scheduler] Running startup sync...');
  syncAccounts()
    .then((result) => {
      if (result.success) {
        console.log(
          `[Scheduler] Startup sync complete: ${result.count} accounts, ${result.historyRecordsCreated} history records created`
        );
      } else {
        console.error('[Scheduler] Startup sync failed:', result.error);
      }
    })
    .catch((err) => {
      console.error('[Scheduler] Startup sync error:', err);
    });

  // Schedule daily sync at 2:00 AM
  cron.schedule('0 2 * * *', async () => {
    console.log('[Scheduler] Running scheduled daily sync...');
    try {
      const result = await syncAccounts();
      if (result.success) {
        console.log(
          `[Scheduler] Daily sync complete: ${result.count} accounts, ${result.historyRecordsCreated} history records created`
        );
      } else {
        console.error('[Scheduler] Daily sync failed:', result.error);
      }
    } catch (err) {
      console.error('[Scheduler] Daily sync error:', err);
    }
  });

  console.log('[Scheduler] Scheduled daily sync at 2:00 AM');
}
