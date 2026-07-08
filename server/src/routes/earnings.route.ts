import { Router } from 'express';
import prisma from '../prisma';

const router = Router();

const VALID_SCHEDULE_TYPES = ['monthly', 'semi-monthly', 'bi-weekly', 'weekly'];

// ============ Recurring Income CRUD ============

/**
 * GET /earnings/recurring-income
 * List all recurring income records
 */
router.get('/recurring-income', async (req, res) => {
  try {
    const incomes = await prisma.recurringIncome.findMany({
      include: {
        sourceAccount: {
          select: {
            id: true,
            accountName: true,
            institutionName: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(incomes);
  } catch (error: any) {
    console.error('[Earnings] Failed to fetch recurring income:', error);
    res.status(500).json({ error: 'Failed to fetch recurring income' });
  }
});

/**
 * POST /earnings/recurring-income
 * Create a new recurring income
 */
router.post('/recurring-income', async (req, res) => {
  const { name, expectedAmount, scheduleType, payDay1, payDay2, referenceDate, sourceAccountId } =
    req.body;

  // Validation
  if (!name || typeof name !== 'string' || name.trim() === '') {
    return res.status(400).json({ error: 'Name is required' });
  }
  if (typeof expectedAmount !== 'number' || expectedAmount <= 0) {
    return res.status(400).json({ error: 'Expected amount must be a positive number' });
  }
  if (!VALID_SCHEDULE_TYPES.includes(scheduleType)) {
    return res.status(400).json({ error: 'Invalid schedule type' });
  }
  if (typeof payDay1 !== 'number' || payDay1 < 1 || payDay1 > 31) {
    return res.status(400).json({ error: 'payDay1 must be between 1 and 31' });
  }
  if (scheduleType === 'semi-monthly' && (typeof payDay2 !== 'number' || payDay2 < 1 || payDay2 > 31)) {
    return res.status(400).json({ error: 'payDay2 is required for semi-monthly schedule' });
  }
  if (!sourceAccountId) {
    return res.status(400).json({ error: 'Source account is required' });
  }

  try {
    // Verify account exists
    const account = await prisma.account.findUnique({ where: { id: sourceAccountId } });
    if (!account) {
      return res.status(400).json({ error: 'Source account not found' });
    }

    const income = await prisma.recurringIncome.create({
      data: {
        name: name.trim(),
        expectedAmount,
        scheduleType,
        payDay1,
        payDay2: scheduleType === 'semi-monthly' ? payDay2 : null,
        referenceDate: referenceDate ? new Date(referenceDate) : null,
        sourceAccountId,
      },
      include: {
        sourceAccount: {
          select: {
            id: true,
            accountName: true,
            institutionName: true,
          },
        },
      },
    });
    res.status(201).json(income);
  } catch (error: any) {
    console.error('[Earnings] Failed to create recurring income:', error);
    res.status(500).json({ error: 'Failed to create recurring income' });
  }
});

/**
 * PATCH /earnings/recurring-income/:id
 * Update a recurring income
 */
router.patch('/recurring-income/:id', async (req, res) => {
  const { id } = req.params;
  const { name, expectedAmount, scheduleType, payDay1, payDay2, referenceDate, isActive } = req.body;

  try {
    // Build update data
    const updateData: any = {};
    if (name !== undefined) updateData.name = name.trim();
    if (expectedAmount !== undefined) updateData.expectedAmount = expectedAmount;
    if (scheduleType !== undefined) {
      if (!VALID_SCHEDULE_TYPES.includes(scheduleType)) {
        return res.status(400).json({ error: 'Invalid schedule type' });
      }
      updateData.scheduleType = scheduleType;
    }
    if (payDay1 !== undefined) updateData.payDay1 = payDay1;
    if (payDay2 !== undefined) updateData.payDay2 = payDay2;
    if (referenceDate !== undefined) updateData.referenceDate = new Date(referenceDate);
    if (isActive !== undefined) updateData.isActive = isActive;

    const income = await prisma.recurringIncome.update({
      where: { id },
      data: updateData,
      include: {
        sourceAccount: {
          select: {
            id: true,
            accountName: true,
            institutionName: true,
          },
        },
      },
    });
    res.json(income);
  } catch (error: any) {
    if (error.code === 'P2025') {
      return res.status(404).json({ error: 'Recurring income not found' });
    }
    console.error('[Earnings] Failed to update recurring income:', error);
    res.status(500).json({ error: 'Failed to update recurring income' });
  }
});

/**
 * DELETE /earnings/recurring-income/:id
 * Delete a recurring income
 */
router.delete('/recurring-income/:id', async (req, res) => {
  const { id } = req.params;

  try {
    await prisma.recurringIncome.delete({ where: { id } });
    res.json({ success: true });
  } catch (error: any) {
    if (error.code === 'P2025') {
      return res.status(404).json({ error: 'Recurring income not found' });
    }
    console.error('[Earnings] Failed to delete recurring income:', error);
    res.status(500).json({ error: 'Failed to delete recurring income' });
  }
});

// ============ Settings ============

/**
 * GET /earnings/settings
 * Get earnings settings
 */
router.get('/settings', async (req, res) => {
  try {
    const settings = await prisma.earningsSettings.findFirst();
    if (!settings) {
      return res.json({ selectedLabelIds: [] });
    }
    res.json({
      selectedLabelIds: JSON.parse(settings.selectedLabelIds),
    });
  } catch (error: any) {
    console.error('[Earnings] Failed to fetch settings:', error);
    res.status(500).json({ error: 'Failed to fetch settings' });
  }
});

/**
 * PUT /earnings/settings
 * Update earnings settings
 */
router.put('/settings', async (req, res) => {
  const { selectedLabelIds } = req.body;

  if (!Array.isArray(selectedLabelIds)) {
    return res.status(400).json({ error: 'selectedLabelIds must be an array' });
  }

  try {
    // Upsert settings atomically so a concurrent read never sees zero rows.
    const [, settings] = await prisma.$transaction([
      prisma.earningsSettings.deleteMany(),
      prisma.earningsSettings.create({
        data: {
          selectedLabelIds: JSON.stringify(selectedLabelIds),
        },
      }),
    ]);
    res.json({
      selectedLabelIds: JSON.parse(settings.selectedLabelIds),
    });
  } catch (error: any) {
    console.error('[Earnings] Failed to update settings:', error);
    res.status(500).json({ error: 'Failed to update settings' });
  }
});

// ============ Balance Calculation ============

/**
 * Calculate daily rate based on schedule type
 */
function getDailyRate(expectedAmount: number, scheduleType: string): number {
  switch (scheduleType) {
    case 'weekly':
      return expectedAmount / 7;
    case 'bi-weekly':
      return expectedAmount / 14;
    case 'semi-monthly':
      return expectedAmount / 15;
    case 'monthly':
    default:
      return expectedAmount / 30;
  }
}

/**
 * Calculate days since last payment
 * For cold start (no lastPaidDate), estimate based on schedule
 */
function getDaysSinceLastPay(lastPaidDate: Date | null, scheduleType: string, payDay1: number, payDay2: number | null): number {
  if (lastPaidDate) {
    const now = new Date();
    const diffMs = now.getTime() - lastPaidDate.getTime();
    return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
  }

  // Cold start: estimate days since last expected payday
  const now = new Date();
  const currentDay = now.getDate();

  if (scheduleType === 'monthly') {
    // Days since payDay1 this month, or from last month
    if (currentDay >= payDay1) {
      return currentDay - payDay1;
    } else {
      // Last month's payday
      const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, payDay1);
      return Math.floor((now.getTime() - lastMonth.getTime()) / (1000 * 60 * 60 * 24));
    }
  } else if (scheduleType === 'semi-monthly' && payDay2) {
    // Find most recent payday (payDay1 or payDay2)
    const days = [payDay1, payDay2].sort((a, b) => a - b);
    if (currentDay >= days[1]) {
      return currentDay - days[1];
    } else if (currentDay >= days[0]) {
      return currentDay - days[0];
    } else {
      // Last month's second payday
      const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, days[1]);
      return Math.floor((now.getTime() - lastMonth.getTime()) / (1000 * 60 * 60 * 24));
    }
  }

  // For bi-weekly/weekly without reference, assume mid-period
  const maxDays = getMaxDaysForSchedule(scheduleType);
  return Math.floor(maxDays / 2);
}

/**
 * Calculate max days for a schedule (cap period)
 */
function getMaxDaysForSchedule(scheduleType: string): number {
  switch (scheduleType) {
    case 'weekly':
      return 7;
    case 'bi-weekly':
      return 14;
    case 'semi-monthly':
      return 15;
    case 'monthly':
    default:
      return 30;
  }
}

/**
 * GET /earnings/balance
 * Calculate real + accrued balance
 */
router.get('/balance', async (req, res) => {
  try {
    // Get label IDs from query or settings
    let labelIds: string[] = [];
    if (req.query.labelIds) {
      labelIds = (req.query.labelIds as string).split(',').filter(Boolean);
    } else {
      const settings = await prisma.earningsSettings.findFirst();
      if (settings) {
        labelIds = JSON.parse(settings.selectedLabelIds);
      }
    }

    // Calculate real balance from selected labels
    let realBalance = 0;
    if (labelIds.length > 0) {
      const accounts = await prisma.account.findMany({
        where: { labelId: { in: labelIds } },
        select: { balance: true },
      });
      realBalance = accounts.reduce((sum, acc) => sum + (acc.balance || 0), 0);
    }

    // Get active recurring income, scoped to the SELECTED labels' accounts so
    // accrued earnings match the same account set as realBalance. (Previously
    // this summed accrual from every active income regardless of selection.)
    const recurringIncomes = await prisma.recurringIncome.findMany({
      where: {
        isActive: true,
        sourceAccount: { labelId: { in: labelIds } },
      },
      include: {
        sourceAccount: {
          select: { accountName: true },
        },
      },
    });

    // Calculate accrued earnings for each income source
    let totalAccrued = 0;
    const incomeBreakdown = recurringIncomes.map((income) => {
      const dailyRate = getDailyRate(income.expectedAmount, income.scheduleType);
      const daysSinceLastPay = getDaysSinceLastPay(
        income.lastPaidDate,
        income.scheduleType,
        income.payDay1,
        income.payDay2
      );
      const maxDays = getMaxDaysForSchedule(income.scheduleType);

      // Cap at expectedAmount (don't accrue more than one period)
      const cappedDays = Math.min(daysSinceLastPay, maxDays);
      const accrued = dailyRate * cappedDays;

      totalAccrued += accrued;

      return {
        id: income.id,
        name: income.name,
        expectedAmount: income.expectedAmount,
        scheduleType: income.scheduleType,
        dailyRate,
        daysSinceLastPay,
        accrued,
        lastPaidDate: income.lastPaidDate,
        sourceAccountName: income.sourceAccount.accountName,
      };
    });

    res.json({
      realBalance,
      accruedEarnings: totalAccrued,
      totalBalance: realBalance + totalAccrued,
      incomeBreakdown,
    });
  } catch (error: any) {
    console.error('[Earnings] Failed to calculate balance:', error);
    res.status(500).json({ error: 'Failed to calculate balance' });
  }
});

// ============ Reset Detection ============

/**
 * Get expected pay dates for a recurring income
 */
function getExpectedPayDates(income: any): Date[] {
  const now = new Date();
  const dates: Date[] = [];

  if (income.scheduleType === 'monthly') {
    // Current and previous month
    const current = new Date(now.getFullYear(), now.getMonth(), income.payDay1);
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, income.payDay1);
    dates.push(current, prev);
  } else if (income.scheduleType === 'semi-monthly') {
    // Current month both days, previous month both days
    const current1 = new Date(now.getFullYear(), now.getMonth(), income.payDay1);
    const current2 = new Date(now.getFullYear(), now.getMonth(), income.payDay2);
    const prev1 = new Date(now.getFullYear(), now.getMonth() - 1, income.payDay1);
    const prev2 = new Date(now.getFullYear(), now.getMonth() - 1, income.payDay2);
    dates.push(current1, current2, prev1, prev2);
  } else if (income.scheduleType === 'bi-weekly' && income.referenceDate) {
    // Calculate expected dates based on reference
    const ref = new Date(income.referenceDate);
    const msPerDay = 24 * 60 * 60 * 1000;
    const daysDiff = Math.floor((now.getTime() - ref.getTime()) / msPerDay);
    const periodsSinceRef = Math.floor(daysDiff / 14);

    // Get last few expected dates
    for (let i = -1; i <= 2; i++) {
      const periodNum = periodsSinceRef - i;
      const expectedDate = new Date(ref.getTime() + periodNum * 14 * msPerDay);
      dates.push(expectedDate);
    }
  } else if (income.scheduleType === 'weekly' && income.referenceDate) {
    const ref = new Date(income.referenceDate);
    const msPerDay = 24 * 60 * 60 * 1000;
    const daysDiff = Math.floor((now.getTime() - ref.getTime()) / msPerDay);
    const periodsSinceRef = Math.floor(daysDiff / 7);

    for (let i = -1; i <= 2; i++) {
      const periodNum = periodsSinceRef - i;
      const expectedDate = new Date(ref.getTime() + periodNum * 7 * msPerDay);
      dates.push(expectedDate);
    }
  }

  return dates;
}

/**
 * Check if a date is within ±3 days of any expected date
 */
function isWithinDateWindow(txnDate: Date, expectedDates: Date[]): boolean {
  const msPerDay = 24 * 60 * 60 * 1000;
  const windowDays = 3;

  return expectedDates.some((expected) => {
    const diff = Math.abs(txnDate.getTime() - expected.getTime());
    return diff <= windowDays * msPerDay;
  });
}

/**
 * Check if amount is within tolerance (30%)
 */
function isWithinAmountTolerance(actual: number, expected: number): boolean {
  const tolerance = 0.3;
  const lower = expected * (1 - tolerance);
  const upper = expected * (1 + tolerance);
  return actual >= lower && actual <= upper;
}

/**
 * POST /earnings/check-resets
 * Check for salary transactions and reset accrued amounts
 */
router.post('/check-resets', async (req, res) => {
  try {
    const recurringIncomes = await prisma.recurringIncome.findMany({
      where: { isActive: true },
    });

    const resetResults: { incomeId: string; transactionId: string; amount: number }[] = [];
    const flaggedForReview: { incomeId: string; incomeName: string; reason: string; transaction: any }[] = [];

    for (const income of recurringIncomes) {
      // Get expected pay dates
      const expectedDates = getExpectedPayDates(income);

      // Find transactions from source account after last paid date
      const whereClause: any = {
        accountId: income.sourceAccountId,
        amount: { gt: 0 }, // Income transactions are positive
      };
      if (income.lastPaidDate) {
        whereClause.postedAt = { gt: income.lastPaidDate };
      }

      const transactions = await prisma.transaction.findMany({
        where: whereClause,
        orderBy: { postedAt: 'desc' },
      });

      for (const txn of transactions) {
        const txnDate = new Date(txn.postedAt);
        const withinDateWindow = isWithinDateWindow(txnDate, expectedDates);
        const withinAmountTolerance = isWithinAmountTolerance(txn.amount, income.expectedAmount);

        if (withinDateWindow && withinAmountTolerance) {
          // Match found - reset
          await prisma.recurringIncome.update({
            where: { id: income.id },
            data: {
              lastPaidDate: txnDate,
              lastPaidAmount: txn.amount,
            },
          });

          resetResults.push({
            incomeId: income.id,
            transactionId: txn.id,
            amount: txn.amount,
          });
          break; // Only match one transaction per income
        } else if (withinDateWindow && !withinAmountTolerance) {
          // Date matches but amount is off - flag for review
          flaggedForReview.push({
            incomeId: income.id,
            incomeName: income.name,
            reason: `Amount ${txn.amount} is outside 30% tolerance of expected ${income.expectedAmount}`,
            transaction: {
              id: txn.id,
              amount: txn.amount,
              description: txn.description,
              postedAt: txn.postedAt,
            },
          });
        }
      }
    }

    res.json({
      resetCount: resetResults.length,
      resets: resetResults,
      flaggedForReview,
    });
  } catch (error: any) {
    console.error('[Earnings] Failed to check resets:', error);
    res.status(500).json({ error: 'Failed to check resets' });
  }
});

// ============ AI Income Detection ============

/**
 * POST /earnings/detect-income
 * Detect recurring income patterns from transactions
 */
router.post('/detect-income', async (req, res) => {
  const { labelIds } = req.body;

  try {
    // Get banking accounts only (check for "Banking" label case-insensitively)
    const bankingLabel = await prisma.label.findFirst({
      where: {
        name: {
          in: ['Banking', 'banking', 'BANKING'],
        },
      },
    });

    if (!bankingLabel) {
      return res.json({ candidates: [] });
    }

    const bankingAccounts = await prisma.account.findMany({
      where: {
        labelId: bankingLabel.id,
      },
      select: { id: true },
    });

    if (bankingAccounts.length === 0) {
      return res.json({ candidates: [] });
    }

    const accountIds = bankingAccounts.map((a) => a.id);

    // Get income transactions (positive amounts) from last 6 months
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

    const transactions = await prisma.transaction.findMany({
      where: {
        accountId: { in: accountIds },
        amount: { gt: 0 },
        postedAt: { gte: sixMonthsAgo },
      },
      orderBy: { postedAt: 'desc' },
    });

    // Group by normalized description
    const groups = new Map<string, any[]>();
    for (const txn of transactions) {
      const normalized = normalizeDescription(txn.description);
      if (!groups.has(normalized)) {
        groups.set(normalized, []);
      }
      groups.get(normalized)!.push(txn);
    }

    // Detect patterns
    const candidates: any[] = [];
    for (const [description, txns] of groups) {
      if (txns.length < 2) continue;

      // Check if amounts are consistent (within 30%)
      const amounts = txns.map((t) => t.amount);
      const avgAmount = amounts.reduce((a, b) => a + b, 0) / amounts.length;
      const allConsistent = amounts.every((a) => Math.abs(a - avgAmount) / avgAmount < 0.3);

      if (!allConsistent) continue;

      // Detect frequency
      const dates = txns.map((t) => new Date(t.postedAt).getTime()).sort((a, b) => a - b);
      const gaps: number[] = [];
      for (let i = 1; i < dates.length; i++) {
        gaps.push((dates[i] - dates[i - 1]) / (1000 * 60 * 60 * 24));
      }
      const avgGap = gaps.length > 0 ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 30;

      let scheduleType: string;
      let payDay1: number;
      let payDay2: number | null = null;
      // For weekly/bi-weekly the schedule is driven by referenceDate, not a
      // day-of-month. Anchor it to the most recent transaction.
      let referenceDate: Date | null = null;
      const lastDate = new Date(dates[dates.length - 1]);

      if (avgGap < 10) {
        scheduleType = 'weekly';
        // payDay1 must be a valid 1–31 (schema/validation); the real cadence
        // comes from referenceDate. Use the day-of-month of the last pay.
        payDay1 = lastDate.getUTCDate();
        referenceDate = lastDate;
      } else if (avgGap < 20) {
        // Could be semi-monthly or bi-weekly
        // Check if days of month are consistent
        const daysOfMonth = txns.map((t) => new Date(t.postedAt).getUTCDate());
        const uniqueDays = [...new Set(daysOfMonth)].sort((a, b) => a - b);

        if (uniqueDays.length <= 2) {
          scheduleType = 'semi-monthly';
          payDay1 = uniqueDays[0];
          payDay2 = uniqueDays[1] || null;
        } else {
          scheduleType = 'bi-weekly';
          payDay1 = lastDate.getUTCDate();
          referenceDate = lastDate;
        }
      } else if (avgGap < 45) {
        scheduleType = 'monthly';
        const daysOfMonth = txns.map((t) => new Date(t.postedAt).getUTCDate());
        payDay1 = Math.round(daysOfMonth.reduce((a, b) => a + b, 0) / daysOfMonth.length);
      } else {
        continue; // Skip quarterly/yearly patterns
      }

      candidates.push({
        name: description,
        expectedAmount: Math.round(avgAmount * 100) / 100,
        scheduleType,
        payDay1,
        payDay2,
        referenceDate,
        sourceAccountId: txns[0].accountId,
        occurrences: txns.length,
        confidence: Math.min(0.95, 0.6 + txns.length * 0.1),
        recentTransactions: txns.slice(0, 5).map((t) => ({
          id: t.id,
          amount: t.amount,
          description: t.description,
          postedAt: t.postedAt,
        })),
      });
    }

    // Sort by amount (highest first)
    candidates.sort((a, b) => b.expectedAmount - a.expectedAmount);

    res.json({ candidates });
  } catch (error: any) {
    console.error('[Earnings] Failed to detect income:', error);
    res.status(500).json({ error: 'Failed to detect income' });
  }
});

/**
 * Normalize transaction description for grouping
 */
function normalizeDescription(description: string): string {
  let normalized = description.toUpperCase();
  // Remove numbers, special chars
  normalized = normalized.replace(/[\d#\-*]+/g, ' ').trim();
  // Remove common suffixes
  normalized = normalized.replace(/\s+(LLC|INC|CORP|CO|LTD)\.?$/i, '');
  // Collapse whitespace
  normalized = normalized.replace(/\s+/g, ' ').trim();
  // Truncate
  if (normalized.length > 40) {
    normalized = normalized.substring(0, 40);
  }
  return normalized || description.substring(0, 20);
}

export default router;
