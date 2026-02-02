import { Router } from 'express';
import prisma from '../prisma';
import { appendFileSync } from 'fs';

const router = Router();
const logPath = '/Users/jun/code/findarwin/.cursor/debug.log';

// GET /labels - List all labels with attached accounts
router.get('/', async (req, res) => {
  // #region agent log
  try { appendFileSync(logPath, JSON.stringify({location:'label.route.ts:7',message:'GET /labels called',data:{},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'B'}) + '\n'); } catch {}
  // #endregion
  try {
    const labels = await prisma.label.findMany({
      include: {
        accounts: true,
      },
      orderBy: { name: 'asc' },
    });
    // #region agent log
    try { appendFileSync(logPath, JSON.stringify({location:'label.route.ts:15',message:'GET /labels success',data:{labelCount:labels.length,labels:labels.map(l => ({id:l.id,name:l.name,accountCount:l.accounts.length,accountIds:l.accounts.map(a => a.id)}))},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'B'}) + '\n'); } catch {}
    // #endregion
    res.json(labels);
  } catch (error: any) {
    // #region agent log
    try { appendFileSync(logPath, JSON.stringify({location:'label.route.ts:18',message:'GET /labels error',data:{errorMessage:error.message,errorStack:error.stack},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'B'}) + '\n'); } catch {}
    // #endregion
    console.error('Failed to fetch labels:', error);
    res.status(500).json({ error: 'Failed to fetch labels' });
  }
});

// POST /labels - Create a new label
router.post('/', async (req, res) => {
  // #region agent log
  try { appendFileSync(logPath, JSON.stringify({location:'label.route.ts:23',message:'POST /labels received',data:{body:req.body,name:req.body?.name},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'A'}) + '\n'); } catch {}
  // #endregion
  
  const { name } = req.body;

  if (!name || typeof name !== 'string' || name.trim() === '') {
    // #region agent log
    try { appendFileSync(logPath, JSON.stringify({location:'label.route.ts:27',message:'POST /labels validation failed',data:{name},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'A'}) + '\n'); } catch {}
    // #endregion
    return res.status(400).json({ error: 'Label name is required' });
  }

  try {
    // #region agent log
    try { appendFileSync(logPath, JSON.stringify({location:'label.route.ts:31',message:'POST /labels creating label',data:{name:name.trim()},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'A'}) + '\n'); } catch {}
    // #endregion
    const label = await prisma.label.create({
      data: { name: name.trim() },
      include: { accounts: true },
    });
    // #region agent log
    try { appendFileSync(logPath, JSON.stringify({location:'label.route.ts:35',message:'POST /labels created successfully',data:{labelId:label.id,labelName:label.name,accountCount:label.accounts.length},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'A'}) + '\n'); } catch {}
    // #endregion
    res.status(201).json(label);
  } catch (error: any) {
    // #region agent log
    try { appendFileSync(logPath, JSON.stringify({location:'label.route.ts:40',message:'POST /labels error',data:{errorCode:error.code,errorMessage:error.message,errorStack:error.stack},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'A'}) + '\n'); } catch {}
    // #endregion
    if (error.code === 'P2002') {
      return res.status(409).json({ error: 'Label with this name already exists' });
    }
    console.error('Failed to create label:', error);
    res.status(500).json({ error: 'Failed to create label' });
  }
});

// GET /labels/history - Get aggregated balance history for all labels
// NOTE: This must be defined BEFORE /:id routes to avoid matching "history" as an id
router.get('/history', async (req, res) => {
  try {
    const { startDate, endDate } = req.query;

    // Build date filter
    const dateFilter: { gte?: Date; lte?: Date } = {};
    if (startDate && typeof startDate === 'string') {
      dateFilter.gte = new Date(startDate);
    }
    if (endDate && typeof endDate === 'string') {
      dateFilter.lte = new Date(endDate);
    }

    // Get all labels with their accounts and balance history
    const labels = await prisma.label.findMany({
      include: {
        accounts: {
          include: {
            history: {
              where: Object.keys(dateFilter).length > 0 ? { timestamp: dateFilter } : undefined,
              orderBy: { timestamp: 'asc' },
            },
          },
        },
      },
      orderBy: { name: 'asc' },
    });

    // Aggregate balance history per label
    const result = labels.map((label) => {
      // Collect all unique timestamps across all accounts in this label
      const timestampMap = new Map<string, number>();

      for (const account of label.accounts) {
        for (const historyEntry of account.history) {
          // Aggregate by date (day level) instead of exact timestamp
          const key = historyEntry.timestamp.toISOString().split('T')[0];
          const currentTotal = timestampMap.get(key) || 0;
          timestampMap.set(key, currentTotal + historyEntry.balance);
        }
      }

      // Convert to sorted array
      const history = Array.from(timestampMap.entries())
        .map(([timestamp, totalBalance]) => ({
          timestamp,
          totalBalance,
        }))
        .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

      return {
        labelId: label.id,
        labelName: label.name,
        history,
      };
    });

    res.json({ labels: result });
  } catch (error: any) {
    console.error('Failed to fetch label history:', error);
    res.status(500).json({ error: 'Failed to fetch label history' });
  }
});

// PATCH /labels/:id - Update a label
router.patch('/:id', async (req, res) => {
  const { id } = req.params;
  const { name } = req.body;

  if (!name || typeof name !== 'string' || name.trim() === '') {
    return res.status(400).json({ error: 'Label name is required' });
  }

  try {
    const label = await prisma.label.update({
      where: { id },
      data: { name: name.trim() },
      include: { accounts: true },
    });
    res.json(label);
  } catch (error: any) {
    if (error.code === 'P2025') {
      return res.status(404).json({ error: 'Label not found' });
    }
    if (error.code === 'P2002') {
      return res.status(409).json({ error: 'Label with this name already exists' });
    }
    console.error('Failed to update label:', error);
    res.status(500).json({ error: 'Failed to update label' });
  }
});

// DELETE /labels/:id - Delete a label (unassigns accounts)
router.delete('/:id', async (req, res) => {
  const { id } = req.params;

  try {
    // First unassign all accounts from this label
    await prisma.account.updateMany({
      where: { labelId: id },
      data: { labelId: null },
    });

    // Then delete the label
    await prisma.label.delete({
      where: { id },
    });

    res.json({ success: true });
  } catch (error: any) {
    if (error.code === 'P2025') {
      return res.status(404).json({ error: 'Label not found' });
    }
    console.error('Failed to delete label:', error);
    res.status(500).json({ error: 'Failed to delete label' });
  }
});

// POST /labels/history/grouped - Get aggregated balance history for multiple labels
router.post('/history/grouped', async (req, res) => {
  const { labelIds } = req.body;

  if (!Array.isArray(labelIds)) {
    return res.status(400).json({ error: 'labelIds must be an array' });
  }

  try {
    const { startDate, endDate } = req.query;

    // Build date filter
    const dateFilter: { gte?: Date; lte?: Date } = {};
    if (startDate && typeof startDate === 'string') {
      dateFilter.gte = new Date(startDate);
    }
    if (endDate && typeof endDate === 'string') {
      dateFilter.lte = new Date(endDate);
    }

    // Get all accounts for the selected labels with their balance history
    const accounts = await prisma.account.findMany({
      where: {
        labelId: { in: labelIds },
      },
      include: {
        history: {
          where: Object.keys(dateFilter).length > 0 ? { timestamp: dateFilter } : undefined,
          orderBy: { timestamp: 'asc' },
        },
      },
    });

    // Aggregate balance history - sum balances at each date
    const timestampMap = new Map<string, number>();

    for (const account of accounts) {
      for (const historyEntry of account.history) {
        // Aggregate by date (day level)
        const key = historyEntry.timestamp.toISOString().split('T')[0];
        const currentTotal = timestampMap.get(key) || 0;
        timestampMap.set(key, currentTotal + historyEntry.balance);
      }
    }

    // Convert to sorted array
    const history = Array.from(timestampMap.entries())
      .map(([timestamp, totalBalance]) => ({
        timestamp,
        totalBalance,
      }))
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

    res.json({ history });
  } catch (error: any) {
    console.error('Failed to fetch grouped label history:', error);
    res.status(500).json({ error: 'Failed to fetch grouped label history' });
  }
});

// GET /labels/:id/history - Get aggregated balance history for a specific label
router.get('/:id/history', async (req, res) => {
  const { id } = req.params;
  const { startDate, endDate } = req.query;

  try {
    // Build date filter
    const dateFilter: { gte?: Date; lte?: Date } = {};
    if (startDate && typeof startDate === 'string') {
      dateFilter.gte = new Date(startDate);
    }
    if (endDate && typeof endDate === 'string') {
      dateFilter.lte = new Date(endDate);
    }

    const label = await prisma.label.findUnique({
      where: { id },
      include: {
        accounts: {
          include: {
            history: {
              where: Object.keys(dateFilter).length > 0 ? { timestamp: dateFilter } : undefined,
              orderBy: { timestamp: 'asc' },
            },
          },
        },
      },
    });

    if (!label) {
      return res.status(404).json({ error: 'Label not found' });
    }

    // Aggregate balance history - sum balances at each timestamp
    const timestampMap = new Map<string, number>();

    for (const account of label.accounts) {
      for (const historyEntry of account.history) {
        // Aggregate by date (day level) instead of exact timestamp
        const key = historyEntry.timestamp.toISOString().split('T')[0];
        const currentTotal = timestampMap.get(key) || 0;
        timestampMap.set(key, currentTotal + historyEntry.balance);
      }
    }

    // Convert to sorted array
    const history = Array.from(timestampMap.entries())
      .map(([timestamp, totalBalance]) => ({
        timestamp,
        totalBalance,
      }))
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

    res.json({
      labelId: label.id,
      labelName: label.name,
      history,
    });
  } catch (error: any) {
    console.error('Failed to fetch label history:', error);
    res.status(500).json({ error: 'Failed to fetch label history' });
  }
});

export default router;
