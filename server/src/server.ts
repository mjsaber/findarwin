import app from './app';
import dotenv from 'dotenv';
import { initScheduler } from './scheduler';

dotenv.config();

const PORT = process.env.PORT || 3001;

const dbUrl = process.env.DATABASE_URL || '';
const mode = dbUrl.includes('test.db') ? 'test' : 'prod';
// Let E2E (and any harness) run the real server without the startup sync.
const schedulerDisabled = process.env.DISABLE_SCHEDULER === '1';

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT} [${mode} mode] (${dbUrl})`);
  if (mode === 'prod' && !schedulerDisabled) {
    initScheduler();
  } else {
    console.log('[Scheduler] Skipping startup sync');
  }
});