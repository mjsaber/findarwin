import { Router } from 'express';
import { syncAccounts } from '../services/simplefin.service';
import prisma from '../prisma';

const router = Router();

router.post('/', async (req, res) => {
  const trigger = (req.query.trigger as string) || 'manual';

  console.log(`[Sync] Triggered by: ${trigger}`);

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

export default router;
