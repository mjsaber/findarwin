import { Router } from 'express';
import prisma from '../prisma';

const router = Router();

/**
 * Per-account baseline balance as of a given date: for each account that has
 * history before `beforeDate`, its most recent entry. Returns an empty map if
 * no account has prior history. Returned as a map (not a bare total) so callers
 * can compute like-for-like deltas that exclude accounts lacking a baseline.
 */
async function getAggregatedBalanceMapAsOf(
  beforeDate: Date
): Promise<Map<string, number>> {
  const history = await prisma.balanceHistory.findMany({
    where: { timestamp: { lt: beforeDate } },
    orderBy: { timestamp: 'desc' },
    select: { accountId: true, balance: true },
  });

  // First row per account is the most recent (rows are timestamp-desc).
  const map = new Map<string, number>();
  for (const row of history) {
    if (!map.has(row.accountId)) {
      map.set(row.accountId, row.balance);
    }
  }
  return map;
}

/**
 * Compute the change between now and a baseline, comparing ONLY accounts that
 * have a baseline entry. This prevents a newly-linked account (live balance but
 * no history) from inflating the delta by its entire balance.
 */
function computeChange(
  currentById: Map<string, number>,
  baselineById: Map<string, number>
): { previousBalance: number; changeAmount: number; changePercent: number } | null {
  if (baselineById.size === 0) return null;

  let previousBalance = 0;
  let currentComparable = 0;
  for (const [accountId, baseline] of baselineById) {
    previousBalance += baseline;
    currentComparable += currentById.get(accountId) ?? 0;
  }

  const changeAmount = currentComparable - previousBalance;
  const changePercent =
    previousBalance !== 0 ? (changeAmount / Math.abs(previousBalance)) * 100 : 0;

  return { previousBalance, changeAmount, changePercent };
}

// GET /api/dashboard/summary
router.get('/summary', async (req, res) => {
  try {
    const accounts = await prisma.account.findMany({
      select: { id: true, balance: true },
    });
    const totalBalance = accounts.reduce((sum, acc) => sum + (acc.balance || 0), 0);
    const currentById = new Map<string, number>(
      accounts.map((acc) => [acc.id, acc.balance || 0])
    );

    // Day boundary in UTC (consistent convention across the app).
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];
    const todayStart = new Date(todayStr + 'T00:00:00.000Z');
    const weekAgoStart = new Date(todayStart.getTime() - 7 * 24 * 60 * 60 * 1000);

    const yesterdayById = await getAggregatedBalanceMapAsOf(todayStart);
    const weekAgoById = await getAggregatedBalanceMapAsOf(weekAgoStart);

    const dayOverDay = computeChange(currentById, yesterdayById);
    const weekOverWeek = computeChange(currentById, weekAgoById);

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
