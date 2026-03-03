import { Router } from 'express';
import prisma from '../prisma';

const router = Router();

/**
 * Get the total balance across all accounts as of a given date.
 * For each account that has history before `beforeDate`, takes the most recent entry.
 * Returns null if no history exists before the given date.
 */
async function getAggregatedBalanceAsOf(beforeDate: Date): Promise<number | null> {
  const accounts = await prisma.balanceHistory.findMany({
    where: { timestamp: { lt: beforeDate } },
    select: { accountId: true },
    distinct: ['accountId'],
  });

  if (accounts.length === 0) {
    return null;
  }

  let total = 0;
  for (const { accountId } of accounts) {
    const latest = await prisma.balanceHistory.findFirst({
      where: {
        accountId,
        timestamp: { lt: beforeDate },
      },
      orderBy: { timestamp: 'desc' },
      select: { balance: true },
    });
    if (latest) {
      total += latest.balance;
    }
  }

  return total;
}

// GET /api/dashboard/summary
router.get('/summary', async (req, res) => {
  try {
    const accounts = await prisma.account.findMany({
      select: { balance: true },
    });
    const totalBalance = accounts.reduce((sum, acc) => sum + (acc.balance || 0), 0);

    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];
    const todayStart = new Date(todayStr + 'T00:00:00.000Z');
    const weekAgoStart = new Date(todayStart.getTime() - 7 * 24 * 60 * 60 * 1000);

    const yesterdayBalance = await getAggregatedBalanceAsOf(todayStart);
    const weekAgoBalance = await getAggregatedBalanceAsOf(weekAgoStart);

    const dayOverDay = yesterdayBalance !== null
      ? {
          previousBalance: yesterdayBalance,
          changePercent: yesterdayBalance !== 0
            ? ((totalBalance - yesterdayBalance) / Math.abs(yesterdayBalance)) * 100
            : 0,
          changeAmount: totalBalance - yesterdayBalance,
        }
      : null;

    const weekOverWeek = weekAgoBalance !== null
      ? {
          previousBalance: weekAgoBalance,
          changePercent: weekAgoBalance !== 0
            ? ((totalBalance - weekAgoBalance) / Math.abs(weekAgoBalance)) * 100
            : 0,
          changeAmount: totalBalance - weekAgoBalance,
        }
      : null;

    res.json({
      totalBalance,
      dayOverDay,
      weekOverWeek,
      timestamp: now.toISOString(),
    });
  } catch (error: any) {
    console.error('[Dashboard] Failed to fetch summary:', error);
    res.status(500).json({ error: 'Failed to fetch dashboard summary' });
  }
});

export default router;
