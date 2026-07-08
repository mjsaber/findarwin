import { Router } from 'express';
import { runSyncAndLog } from '../services/sync-runner';

const router = Router();

// Decode the SimpleFIN Setup Token
router.post('/setup-url', async (req, res) => {
  const { setupToken } = req.body;

  if (!setupToken) {
    return res.status(400).json({ error: 'Setup token is required' });
  }

  try {
    const accessUrl = process.env.ACCESS_URL;
    if (!accessUrl) {
      return res.status(500).json({ error: 'Server not configured with SimpleFIN ACCESS_URL' });
    }

    res.json({ success: true, message: 'Ready to sync' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to process setup token' });
  }
});

// Sync data from SimpleFIN
router.post('/sync', async (req, res) => {
  const result = await runSyncAndLog('manual');

  if (!result.success) {
    return res.status(500).json({ error: result.error });
  }

  res.json({
    success: true,
    count: result.count,
    historyRecordsCreated: result.historyRecordsCreated,
    historyRecordsSkipped: result.historyRecordsSkipped,
    transactionsCreated: result.transactionsCreated,
    transactionsUpdated: result.transactionsUpdated,
    ...(result.partialErrors ? { partialErrors: result.partialErrors } : {}),
  });
});

export default router;
