import { Router } from 'express';
import prisma from '../prisma';
import { endOfDayUtc, periodKeyUtc, isValidDateInput } from '../utils/date';

const router = Router();

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 1000;

// GET /transactions - List transactions with filtering
router.get('/', async (req, res) => {
  try {
    const { accountId, startDate, endDate, limit, offset, category, query } = req.query;

    // Reject repeated params (Express yields arrays), which would otherwise
    // silently bypass the string-typed validation/filtering below.
    for (const [k, v] of Object.entries({ accountId, startDate, endDate, limit, offset, category, query })) {
      if (Array.isArray(v)) {
        return res.status(400).json({ error: `${k} must be a single value` });
      }
    }

    if (typeof startDate === 'string' && startDate && !isValidDateInput(startDate)) {
      return res.status(400).json({ error: 'startDate must be a valid YYYY-MM-DD date' });
    }
    if (typeof endDate === 'string' && endDate && !isValidDateInput(endDate)) {
      return res.status(400).json({ error: 'endDate must be a valid YYYY-MM-DD date' });
    }

    // Parse pagination (clamp to sane bounds; note `|| DEFAULT` would wrongly
    // turn limit=0 into DEFAULT, so distinguish NaN explicitly).
    const rawLimit = parseInt(limit as string, 10);
    const parsedLimit = Math.max(1, Math.min(Number.isNaN(rawLimit) ? DEFAULT_LIMIT : rawLimit, MAX_LIMIT));
    const rawOffset = parseInt(offset as string, 10);
    const parsedOffset = Math.max(0, Number.isNaN(rawOffset) ? 0 : rawOffset);

    // Build where clause
    const where: {
      accountId?: { in: string[] };
      postedAt?: { gte?: Date; lte?: Date };
      category?: string;
      description?: { contains: string };
      amount?: { gt?: number; lt?: number };
    } = {};

    // Multi-account filter
    if (accountId && typeof accountId === 'string') {
      const accountIds = accountId.split(',').map((id) => id.trim());
      where.accountId = { in: accountIds };
    }

    // Date filters
    if (startDate || endDate) {
      where.postedAt = {};
      if (startDate && typeof startDate === 'string') {
        where.postedAt.gte = new Date(startDate);
      }
      if (endDate && typeof endDate === 'string') {
        where.postedAt.lte = endOfDayUtc(endDate);
      }
    }

    // Category + description filters (server-side, so summary/count are correct
    // over the full matching set without paging every row to the client).
    // NOTE: `query` is a Prisma `contains` (LIKE) match; on SQLite `%`/`_` act
    // as wildcards (Prisma emits no ESCAPE). Acceptable for a personal tool;
    // making them literal would require a raw-SQL LIKE ... ESCAPE rewrite.
    if (typeof category === 'string' && category) where.category = category;
    if (typeof query === 'string' && query) where.description = { contains: query };

    // Fetch a page of rows, the total count, and income/expense sums — the sums
    // via DB aggregates over the FULL filtered set (no unbounded fetch). Wrapped
    // in one transaction so page/count/summary are a coherent snapshot.
    const [transactions, total, incomeAgg, expenseAgg] = await prisma.$transaction([
      prisma.transaction.findMany({
        where,
        include: {
          account: {
            select: {
              accountName: true,
              institutionName: true,
            },
          },
        },
        orderBy: { postedAt: 'desc' },
        take: parsedLimit,
        skip: parsedOffset,
      }),
      prisma.transaction.count({ where }),
      prisma.transaction.aggregate({ _sum: { amount: true }, where: { ...where, amount: { gt: 0 } } }),
      prisma.transaction.aggregate({ _sum: { amount: true }, where: { ...where, amount: { lt: 0 } } }),
    ]);

    const summary = {
      totalIncome: incomeAgg._sum.amount ?? 0,
      totalExpenses: expenseAgg._sum.amount ?? 0,
    };

    res.json({
      transactions: transactions.map((txn) => ({
        id: txn.id,
        accountId: txn.accountId,
        accountName: txn.account.accountName,
        institutionName: txn.account.institutionName,
        amount: txn.amount,
        description: txn.description,
        postedAt: txn.postedAt,
        category: txn.category,
      })),
      summary: {
        totalExpenses: summary.totalExpenses,
        totalIncome: summary.totalIncome,
        transactionCount: total,
      },
      pagination: {
        total,
        limit: parsedLimit,
        offset: parsedOffset,
      },
    });
  } catch (error: any) {
    console.error('Failed to fetch transactions:', error);
    res.status(500).json({ error: 'Failed to fetch transactions' });
  }
});

// GET /transactions/trends - Time-series spending data
router.get('/trends', async (req, res) => {
  try {
    const { accountId, startDate, endDate, groupBy } = req.query;

    if (typeof startDate === 'string' && startDate && !isValidDateInput(startDate)) {
      return res.status(400).json({ error: 'startDate must be a valid YYYY-MM-DD date' });
    }
    if (typeof endDate === 'string' && endDate && !isValidDateInput(endDate)) {
      return res.status(400).json({ error: 'endDate must be a valid YYYY-MM-DD date' });
    }

    // Build where clause
    const where: {
      accountId?: { in: string[] };
      postedAt?: { gte?: Date; lte?: Date };
    } = {};

    // Multi-account filter
    if (accountId && typeof accountId === 'string') {
      const accountIds = accountId.split(',').map((id) => id.trim());
      where.accountId = { in: accountIds };
    }

    // Date filters
    if (startDate || endDate) {
      where.postedAt = {};
      if (startDate && typeof startDate === 'string') {
        where.postedAt.gte = new Date(startDate);
      }
      if (endDate && typeof endDate === 'string') {
        where.postedAt.lte = endOfDayUtc(endDate);
      }
    }

    // Fetch all transactions for the period
    const transactions = await prisma.transaction.findMany({
      where,
      orderBy: { postedAt: 'asc' },
    });

    // Group by period
    const groupByValue = (groupBy as string) || 'day';
    const periodMap = new Map<
      string,
      { expenses: number; income: number; count: number }
    >();

    for (const txn of transactions) {
      const periodKey = periodKeyUtc(txn.postedAt, groupByValue);

      if (!periodMap.has(periodKey)) {
        periodMap.set(periodKey, { expenses: 0, income: 0, count: 0 });
      }

      const period = periodMap.get(periodKey)!;
      if (txn.amount < 0) {
        period.expenses += txn.amount;
      } else {
        period.income += txn.amount;
      }
      period.count++;
    }

    // Convert to sorted array
    const trends = Array.from(periodMap.entries())
      .map(([period, data]) => ({
        period,
        expenses: data.expenses,
        income: data.income,
        net: data.income + data.expenses,
        transactionCount: data.count,
      }))
      .sort((a, b) => a.period.localeCompare(b.period));

    // Calculate overall summary
    const summary = trends.reduce(
      (acc, t) => {
        acc.totalExpenses += t.expenses;
        acc.totalIncome += t.income;
        return acc;
      },
      { totalExpenses: 0, totalIncome: 0 }
    );

    res.json({
      trends,
      summary: {
        totalExpenses: summary.totalExpenses,
        totalIncome: summary.totalIncome,
        netAmount: summary.totalIncome + summary.totalExpenses,
      },
    });
  } catch (error: any) {
    console.error('Failed to fetch transaction trends:', error);
    res.status(500).json({ error: 'Failed to fetch transaction trends' });
  }
});

export default router;
