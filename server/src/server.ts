import app from './app';
import dotenv from 'dotenv';
import { initScheduler } from './scheduler';

dotenv.config();

const PORT = process.env.PORT || 3001;

const dbUrl = process.env.DATABASE_URL || '';
const mode = dbUrl.includes('test.db') ? 'test' : 'prod';

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT} [${mode} mode] (${dbUrl})`);
  if (mode === 'prod') {
    initScheduler();
  } else {
    console.log('[Scheduler] Skipping startup sync in test mode');
  }
});