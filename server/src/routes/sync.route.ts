import { Router } from 'express';
import { syncAccounts } from '../services/simplefin.service';
import { shouldSkipSync } from '../scheduler';
import prisma from '../prisma';

const router = Router();

router.post('/', async (req, res) => {
  const trigger = (req.query.trigger as string) || 'manual';
  const force = req.query.force === 'true';

  console.log(`[Sync] Triggered by: ${trigger}, force: ${force}`);

  // Check rate limiting unless force=true
  if (!force) {
    const { skip, reason } = await shouldSkipSync();
    if (skip) {
      console.log(`[Sync] Skipped: ${reason}`);
      res.status(429).json({
        success: false,
        error: reason,
        skipped: true,
        timestamp: new Date().toISOString(),
      });
      return;
    }
  }

  try {
    const result = await syncAccounts();

    // Log to SyncLog
    await prisma.syncLog.create({
      data: {
        success: result.success,
        accountsUpdated: result.count,
        historyRecordsCreated: result.historyRecordsCreated,
        transactionsCreated: result.transactionsCreated,
        error: result.error,
        trigger,
      },
    });

    if (result.success) {
      res.json({
        success: true,
        accountsUpdated: result.count,
        historyRecordsCreated: result.historyRecordsCreated,
        transactionsCreated: result.transactionsCreated,
        timestamp: new Date().toISOString(),
      });
    } else {
      res.status(500).json({
        success: false,
        error: result.error,
        timestamp: new Date().toISOString(),
      });
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';

    // Log failure
    await prisma.syncLog.create({
      data: {
        success: false,
        error: errorMessage,
        trigger,
      },
    });

    res.status(500).json({
      success: false,
      error: errorMessage,
      timestamp: new Date().toISOString(),
    });
  }
});

// GET endpoint to view sync history
router.get('/history', async (req, res) => {
  const limit = parseInt(req.query.limit as string) || 20;

  const logs = await prisma.syncLog.findMany({
    orderBy: { createdAt: 'desc' },
    take: limit,
  });

  res.json(logs);
});

// GET endpoint to check rate limit status
router.get('/status', async (req, res) => {
  const { skip, reason } = await shouldSkipSync();

  const lastSync = await prisma.syncLog.findFirst({
    orderBy: { createdAt: 'desc' },
  });

  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const recentFailures = await prisma.syncLog.count({
    where: {
      success: false,
      createdAt: { gte: oneHourAgo },
    },
  });

  res.json({
    canSync: !skip,
    reason: skip ? reason : 'Ready to sync',
    lastSync: lastSync?.createdAt,
    lastSyncSuccess: lastSync?.success,
    recentFailuresInLastHour: recentFailures,
  });
});

export default router;
