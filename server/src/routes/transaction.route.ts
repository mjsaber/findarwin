import { Router } from 'express';
import prisma from '../prisma';
import { endOfDayUtc, periodKeyUtc, isValidDateInput } from '../utils/date';

const router = Router();

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 1000;

// GET /transactions - List transactions with filtering
router.get('/', async (req, res) => {
  try {
    const { accountId, startDate, endDate, limit, offset } = req.query;

    if (typeof startDate === 'string' && startDate && !isValidDateInput(startDate)) {
      return res.status(400).json({ error: 'startDate must be a valid YYYY-MM-DD date' });
    }
    if (typeof endDate === 'string' && endDate && !isValidDateInput(endDate)) {
      return res.status(400).json({ error: 'endDate must be a valid YYYY-MM-DD date' });
    }

    // Parse pagination
    const parsedLimit = Math.min(
      parseInt(limit as string) || DEFAULT_LIMIT,
      MAX_LIMIT
    );
    const parsedOffset = parseInt(offset as string) || 0;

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

    // Fetch transactions with account info
    const [transactions, total] = await Promise.all([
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
    ]);

    // Calculate summary
    const allTransactions = await prisma.transaction.findMany({
      where,
      select: { amount: true },
    });

    const summary = allTransactions.reduce(
      (acc, txn) => {
        if (txn.amount < 0) {
          acc.totalExpenses += txn.amount;
        } else {
          acc.totalIncome += txn.amount;
        }
        return acc;
      },
      { totalExpenses: 0, totalIncome: 0 }
    );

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
