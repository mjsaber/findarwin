import { Router } from 'express';
import prisma from '../prisma';
import { isAIEnabled, batchCategorizeTransactions, batchDetectRecurring } from '../services/ai.service';

const router = Router();

/**
 * Number of times a given frequency occurs per month, used to convert any
 * recurring cadence to a monthly-equivalent amount for projections.
 */
export function monthlyEquivalentFactor(frequency: string): number {
  switch (frequency) {
    case 'weekly':
      return 52 / 12;
    case 'biweekly':
      return 26 / 12;
    case 'quarterly':
      return 1 / 3;
    case 'yearly':
      return 1 / 12;
    case 'monthly':
    default:
      return 1;
  }
}

// Fixed category list for v1
const CATEGORIES = [
  'Groceries',
  'Dining',
  'Transportation',
  'Utilities',
  'Entertainment',
  'Shopping',
  'Healthcare',
  'Travel',
  'Income',
  'Transfer',
  'Investment',
  'Other',
] as const;

type Category = (typeof CATEGORIES)[number];

interface CategorizeRequest {
  accountIds?: string[];
  labelIds?: string[];
  startDate?: string;
  endDate?: string;
}

interface RecurringRequest {
  accountIds?: string[];
  labelIds?: string[];
  minOccurrences?: number;
  startDate?: string;
  endDate?: string;
}

interface SuspiciousRequest {
  accountIds?: string[];
  labelIds?: string[];
  startDate?: string;
  endDate?: string;
}

/**
 * Helper to get account IDs for given label IDs
 */
async function getAccountIdsForLabels(labelIds: string[]): Promise<string[]> {
  if (!labelIds || labelIds.length === 0) {
    return [];
  }

  const accounts = await prisma.account.findMany({
    where: { labelId: { in: labelIds } },
    select: { id: true },
  });

  return accounts.map((a) => a.id);
}

interface SuspiciousReason {
  type: string;
  severity: 'high' | 'medium' | 'low';
  description: string;
}

interface SuspiciousResult {
  transaction: {
    id: string;
    description: string;
    amount: number;
    postedAt: Date;
    accountName: string;
  };
  reasons: SuspiciousReason[];
  confidence: number;
}

/**
 * POST /api/analysis/categorize
 * Analyze and categorize transactions
 */
router.post('/categorize', async (req, res) => {
  const { accountIds, labelIds, startDate, endDate } = req.body as CategorizeRequest;

  try {
    // Build query filters
    const where: any = {};

    // Handle label-based filtering
    let effectiveAccountIds = accountIds || [];
    if (labelIds && labelIds.length > 0) {
      const labelAccountIds = await getAccountIdsForLabels(labelIds);
      effectiveAccountIds = effectiveAccountIds.length > 0
        ? effectiveAccountIds.filter((id) => labelAccountIds.includes(id))
        : labelAccountIds;
    }

    if (effectiveAccountIds.length > 0) {
      where.accountId = { in: effectiveAccountIds };
    }

    if (startDate || endDate) {
      where.postedAt = {};
      if (startDate) where.postedAt.gte = new Date(startDate);
      if (endDate) where.postedAt.lte = new Date(endDate);
    }

    // Fetch transactions
    const transactions = await prisma.transaction.findMany({
      where,
      include: {
        account: {
          select: { accountName: true, institutionName: true },
        },
      },
      orderBy: { postedAt: 'desc' },
      take: 500, // Limit for performance
    });

    // Separate transactions with cached AI categories from those needing categorization
    const needsCategorization = transactions.filter((t) => !t.category);
    const alreadyCategorized = transactions.filter((t) => t.category);

    // Try AI categorization for uncategorized transactions
    let aiResults = new Map<string, { category: string; confidence: number }>();
    let usedAI = false;

    if (isAIEnabled() && needsCategorization.length > 0) {
      console.log(`[Analysis] Using AI to categorize ${needsCategorization.length} transactions`);
      aiResults = await batchCategorizeTransactions(
        needsCategorization.map((t) => ({
          id: t.id,
          description: t.description,
          amount: t.amount,
        }))
      );
      usedAI = aiResults.size > 0;

      // Cache AI results in database (fire and forget)
      if (usedAI) {
        const updates = Array.from(aiResults.entries()).map(([id, result]) =>
          prisma.transaction.update({
            where: { id },
            data: {
              category: result.category,
              categoryConf: result.confidence,
              categorizedAt: new Date(),
            },
          })
        );
        Promise.all(updates).catch((err) =>
          console.error('[Analysis] Failed to cache AI categories:', err)
        );
      }
    }

    // Build categorized transactions list
    const categorizedTransactions = transactions.map((txn) => {
      // Priority: 1) Cached AI category, 2) New AI result, 3) Heuristic fallback
      let category: Category;
      let confidence: number;
      let source: 'ai' | 'heuristic';

      if (txn.category) {
        // Use cached AI category
        category = txn.category as Category;
        confidence = txn.categoryConf ?? 0.9;
        source = 'ai';
      } else if (aiResults.has(txn.id)) {
        // Use new AI result
        const result = aiResults.get(txn.id)!;
        category = result.category as Category;
        confidence = result.confidence;
        source = 'ai';
      } else {
        // Fall back to heuristics
        category = mockCategorize(txn.description, txn.amount) as Category;
        confidence = 0.7;
        source = 'heuristic';
      }

      return {
        id: txn.id,
        description: txn.description,
        amount: txn.amount,
        postedAt: txn.postedAt,
        accountName: txn.account.accountName,
        category,
        confidence,
        source,
      };
    });

    // Calculate summary by category
    const byCategory = CATEGORIES.map((category) => {
      const matching = categorizedTransactions.filter((t) => t.category === category);
      return {
        category,
        count: matching.length,
        total: matching.reduce((sum, t) => sum + t.amount, 0),
      };
    }).filter((c) => c.count > 0);

    const uncategorized = categorizedTransactions.filter(
      (t) => t.category === 'Other'
    ).length;

    // Count by source
    const aiCount = categorizedTransactions.filter((t) => t.source === 'ai').length;
    const heuristicCount = categorizedTransactions.filter((t) => t.source === 'heuristic').length;

    res.json({
      transactions: categorizedTransactions,
      summary: {
        byCategory,
        uncategorized,
      },
      meta: {
        aiEnabled: isAIEnabled(),
        aiCategorized: aiCount,
        heuristicCategorized: heuristicCount,
      },
    });
  } catch (error) {
    console.error('[Analysis] Categorize error:', error);
    res.status(500).json({ error: 'Failed to categorize transactions' });
  }
});

/**
 * POST /api/analysis/detect-recurring
 * Detect recurring payment patterns
 */
router.post('/detect-recurring', async (req, res) => {
  const { accountIds, labelIds, minOccurrences = 2, startDate, endDate } = req.body as RecurringRequest;

  try {
    // Build query filters
    const where: any = {};

    // Handle label-based filtering
    let effectiveAccountIds = accountIds || [];
    if (labelIds && labelIds.length > 0) {
      const labelAccountIds = await getAccountIdsForLabels(labelIds);
      effectiveAccountIds = effectiveAccountIds.length > 0
        ? effectiveAccountIds.filter((id) => labelAccountIds.includes(id))
        : labelAccountIds;
    }

    if (effectiveAccountIds.length > 0) {
      where.accountId = { in: effectiveAccountIds };
    }

    // Date filtering
    if (startDate || endDate) {
      where.postedAt = {};
      if (startDate) where.postedAt.gte = new Date(startDate);
      if (endDate) where.postedAt.lte = new Date(endDate);
    }

    // Fetch all transactions for pattern analysis
    const transactions = await prisma.transaction.findMany({
      where,
      include: {
        account: {
          select: { accountName: true },
        },
      },
      orderBy: { postedAt: 'desc' },
    });

    // Rule-based detection (finds patterns with multiple occurrences)
    const ruleBasedRecurring = detectRecurringPatterns(transactions, minOccurrences);
    const ruleBasedIds = new Set(ruleBasedRecurring.flatMap((r) => r.transactions.map((t: any) => t.id)));

    // AI-based detection (can detect single-occurrence subscriptions)
    let aiRecurring: any[] = [];
    let usedAI = false;

    if (isAIEnabled()) {
      // Only send transactions not already detected by rules
      const uncheckedTransactions = transactions.filter((t) => !ruleBasedIds.has(t.id));

      if (uncheckedTransactions.length > 0) {
        console.log(`[Analysis] Using AI to detect recurring in ${uncheckedTransactions.length} transactions`);
        const aiResults = await batchDetectRecurring(
          uncheckedTransactions.map((t) => ({
            id: t.id,
            description: t.description,
            amount: t.amount,
          }))
        );

        usedAI = aiResults.size > 0;

        // Group AI results by merchant pattern
        const merchantGroups = new Map<string, any[]>();
        for (const [txnId, result] of aiResults) {
          const txn = transactions.find((t) => t.id === txnId);
          if (!txn) continue;

          const key = result.merchantPattern;
          if (!merchantGroups.has(key)) {
            merchantGroups.set(key, []);
          }
          merchantGroups.get(key)!.push({
            txn,
            ...result,
          });
        }

        // Convert to recurring format
        for (const [merchantPattern, items] of merchantGroups) {
          // Preserve sign: recurring income stays positive, expenses negative.
          // (The old code took Math.abs then negated, flipping income to a
          // phantom expense and corrupting the totals.)
          const amounts = items.map((i) => i.txn.amount);
          const avgAmount = amounts.reduce((a, b) => a + b, 0) / amounts.length;
          const dates = items.map((i) => new Date(i.txn.postedAt).getTime()).sort();
          const lastDate = new Date(Math.max(...dates));

          // Estimate next date based on frequency
          const frequencyDays: Record<string, number> = {
            weekly: 7,
            biweekly: 14,
            monthly: 30,
            quarterly: 90,
            yearly: 365,
          };
          const avgGap = frequencyDays[items[0].frequency] || 30;
          const nextExpected = new Date(lastDate.getTime() + avgGap * 24 * 60 * 60 * 1000);

          aiRecurring.push({
            id: `ai-recurring-${merchantPattern.replace(/\s+/g, '-').toLowerCase()}`,
            merchantPattern,
            frequency: items[0].frequency,
            averageAmount: avgAmount,
            lastDate: lastDate.toISOString().split('T')[0],
            nextExpected: nextExpected.toISOString().split('T')[0],
            occurrences: items.length,
            transactions: items.slice(0, 5).map((i) => ({
              id: i.txn.id,
              description: i.txn.description,
              amount: i.txn.amount,
              postedAt: i.txn.postedAt,
              accountName: i.txn.account?.accountName,
            })),
            confidence: items[0].confidence,
            source: 'ai',
          });
        }
      }
    }

    // Mark rule-based results
    const ruleBasedWithSource = ruleBasedRecurring.map((r) => ({ ...r, source: 'rules' }));

    // Combine and sort by amount
    const recurring = [...ruleBasedWithSource, ...aiRecurring].sort(
      (a, b) => Math.abs(b.averageAmount) - Math.abs(a.averageAmount)
    );

    // Calculate summary. This is a recurring-COST figure, so count only
    // expense items (negative), but convert EVERY frequency to a monthly
    // equivalent so weekly/quarterly/yearly subscriptions are projected too
    // (the old code only counted 'monthly', projecting everything else as $0).
    const monthlyTotal = recurring
      .filter((r) => r.averageAmount < 0)
      .reduce((sum, r) => sum + r.averageAmount * monthlyEquivalentFactor(r.frequency), 0);

    res.json({
      recurring,
      summary: {
        totalRecurring: recurring.length,
        monthlyTotal,
        yearlyProjected: monthlyTotal * 12,
      },
      meta: {
        aiEnabled: isAIEnabled(),
        aiDetected: aiRecurring.length,
        rulesDetected: ruleBasedRecurring.length,
      },
    });
  } catch (error) {
    console.error('[Analysis] Recurring detection error:', error);
    res.status(500).json({ error: 'Failed to detect recurring payments' });
  }
});

/**
 * POST /api/analysis/detect-suspicious
 * Flag potentially suspicious transactions
 */
router.post('/detect-suspicious', async (req, res) => {
  const { accountIds, labelIds, startDate, endDate } = req.body as SuspiciousRequest;

  try {
    // Build query filters
    const where: any = {};

    // Handle label-based filtering
    let effectiveAccountIds = accountIds || [];
    if (labelIds && labelIds.length > 0) {
      const labelAccountIds = await getAccountIdsForLabels(labelIds);
      effectiveAccountIds = effectiveAccountIds.length > 0
        ? effectiveAccountIds.filter((id) => labelAccountIds.includes(id))
        : labelAccountIds;
    }

    if (effectiveAccountIds.length > 0) {
      where.accountId = { in: effectiveAccountIds };
    }

    if (startDate || endDate) {
      where.postedAt = {};
      if (startDate) where.postedAt.gte = new Date(startDate);
      if (endDate) where.postedAt.lte = new Date(endDate);
    }

    // Fetch transactions
    const transactions = await prisma.transaction.findMany({
      where,
      include: {
        account: {
          select: { accountName: true },
        },
      },
      orderBy: { postedAt: 'desc' },
      take: 500,
    });

    // TODO: Replace with actual suspicious detection logic
    // For now, return stub with mock suspicious flags
    const suspicious = detectSuspiciousTransactions(transactions);

    // Calculate summary
    const highSeverity = suspicious.filter((s: SuspiciousResult) =>
      s.reasons.some((r: SuspiciousReason) => r.severity === 'high')
    ).length;
    const mediumSeverity = suspicious.filter(
      (s: SuspiciousResult) =>
        !s.reasons.some((r: SuspiciousReason) => r.severity === 'high') &&
        s.reasons.some((r: SuspiciousReason) => r.severity === 'medium')
    ).length;
    const lowSeverity = suspicious.filter((s: SuspiciousResult) =>
      s.reasons.every((r: SuspiciousReason) => r.severity === 'low')
    ).length;

    res.json({
      suspicious,
      summary: {
        highSeverity,
        mediumSeverity,
        lowSeverity,
      },
    });
  } catch (error) {
    console.error('[Analysis] Suspicious detection error:', error);
    res.status(500).json({ error: 'Failed to detect suspicious transactions' });
  }
});

// ============ Stub Helper Functions ============

/**
 * Mock categorization based on description keywords
 * TODO: Replace with Claude API
 */
function mockCategorize(description: string, amount: number): Category {
  const desc = description.toUpperCase();

  // Income detection
  if (amount > 0) {
    if (desc.includes('PAYROLL') || desc.includes('SALARY') || desc.includes('DIRECT DEP')) {
      return 'Income';
    }
    if (desc.includes('TRANSFER') || desc.includes('SWEEP')) {
      return 'Transfer';
    }
    if (desc.includes('DIVIDEND') || desc.includes('INTEREST')) {
      return 'Investment';
    }
    return 'Income';
  }

  // Expense categorization
  if (desc.includes('WHOLE FOODS') || desc.includes('TRADER JOE') || desc.includes('SAFEWAY') || desc.includes('KROGER')) {
    return 'Groceries';
  }
  if (desc.includes('UBER EATS') || desc.includes('DOORDASH') || desc.includes('GRUBHUB') || desc.includes('RESTAURANT')) {
    return 'Dining';
  }
  if (desc.includes('UBER') || desc.includes('LYFT') || desc.includes('GAS') || desc.includes('CHEVRON') || desc.includes('SHELL')) {
    return 'Transportation';
  }
  if (desc.includes('ELECTRIC') || desc.includes('GAS COMPANY') || desc.includes('WATER') || desc.includes('PG&E') || desc.includes('SOCAL')) {
    return 'Utilities';
  }
  if (desc.includes('NETFLIX') || desc.includes('SPOTIFY') || desc.includes('HULU') || desc.includes('DISNEY')) {
    return 'Entertainment';
  }
  if (desc.includes('AMAZON') || desc.includes('TARGET') || desc.includes('WALMART') || desc.includes('COSTCO')) {
    return 'Shopping';
  }
  if (desc.includes('CVS') || desc.includes('WALGREENS') || desc.includes('PHARMACY') || desc.includes('MEDICAL')) {
    return 'Healthcare';
  }
  if (desc.includes('AIRLINE') || desc.includes('HOTEL') || desc.includes('AIRBNB') || desc.includes('UNITED') || desc.includes('DELTA')) {
    return 'Travel';
  }
  if (desc.includes('TRANSFER') || desc.includes('ZELLE') || desc.includes('VENMO')) {
    return 'Transfer';
  }
  if (desc.includes('FIDELITY') || desc.includes('VANGUARD') || desc.includes('SCHWAB') || desc.includes('INVESTMENT')) {
    return 'Investment';
  }

  return 'Other';
}

/**
 * Mock recurring pattern detection
 * TODO: Replace with proper pattern analysis
 */
function detectRecurringPatterns(
  transactions: any[],
  minOccurrences: number
): any[] {
  // Group by normalized merchant name
  const merchantGroups = new Map<string, any[]>();

  for (const txn of transactions) {
    const normalized = normalizeMerchant(txn.description);
    if (!merchantGroups.has(normalized)) {
      merchantGroups.set(normalized, []);
    }
    merchantGroups.get(normalized)!.push(txn);
  }

  const recurring: any[] = [];

  for (const [merchant, txns] of merchantGroups) {
    if (txns.length < minOccurrences) continue;

    // Only consider expenses for recurring
    const expenses = txns.filter((t) => t.amount < 0);
    if (expenses.length < minOccurrences) continue;

    // Check if amounts are similar (within 10%)
    const amounts = expenses.map((t) => Math.abs(t.amount));
    const avgAmount = amounts.reduce((a, b) => a + b, 0) / amounts.length;
    const allSimilar = amounts.every(
      (a) => Math.abs(a - avgAmount) / avgAmount < 0.1
    );

    if (!allSimilar) continue;

    // Detect frequency (simplified)
    const dates = expenses.map((t) => new Date(t.postedAt).getTime()).sort();
    const gaps = [];
    for (let i = 1; i < dates.length; i++) {
      gaps.push((dates[i] - dates[i - 1]) / (1000 * 60 * 60 * 24)); // days
    }
    const avgGap = gaps.length > 0 ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 0;

    let frequency: string;
    if (avgGap < 10) frequency = 'weekly';
    else if (avgGap < 20) frequency = 'biweekly';
    else if (avgGap < 45) frequency = 'monthly';
    else if (avgGap < 100) frequency = 'quarterly';
    else frequency = 'yearly';

    // Predict next date
    const lastDate = new Date(Math.max(...dates));
    const nextExpected = new Date(lastDate.getTime() + avgGap * 24 * 60 * 60 * 1000);

    recurring.push({
      id: `recurring-${merchant.replace(/\s+/g, '-').toLowerCase()}`,
      merchantPattern: merchant,
      frequency,
      averageAmount: -avgAmount,
      lastDate: lastDate.toISOString().split('T')[0],
      nextExpected: nextExpected.toISOString().split('T')[0],
      occurrences: expenses.length,
      transactions: expenses.slice(0, 5).map((t) => ({
        id: t.id,
        description: t.description,
        amount: t.amount,
        postedAt: t.postedAt,
        accountName: t.account?.accountName,
      })),
      confidence: Math.min(0.95, 0.7 + expenses.length * 0.05),
    });
  }

  return recurring.sort((a, b) => Math.abs(b.averageAmount) - Math.abs(a.averageAmount));
}

/**
 * Normalize merchant name for grouping
 */
function normalizeMerchant(description: string): string {
  // Remove common suffixes, numbers, locations
  let normalized = description.toUpperCase();

  // Remove numbers and special chars at the end
  normalized = normalized.replace(/[\d#\-*]+$/, '').trim();

  // Remove common suffixes
  normalized = normalized.replace(/\s+(LLC|INC|CORP|CO|LTD)\.?$/i, '');

  // Take first meaningful part (before location info)
  const parts = normalized.split(/\s{2,}|\s+DES:|\s+ID:|\s+INDN:/);
  normalized = parts[0].trim();

  // Truncate long names
  if (normalized.length > 30) {
    normalized = normalized.substring(0, 30);
  }

  return normalized || description.substring(0, 20);
}

/**
 * Mock suspicious transaction detection
 * TODO: Replace with proper anomaly detection
 */
function detectSuspiciousTransactions(transactions: any[]): any[] {
  const suspicious: any[] = [];

  // Build merchant statistics
  const merchantStats = new Map<string, { amounts: number[]; count: number }>();

  for (const txn of transactions) {
    if (txn.amount >= 0) continue; // Only expenses

    const merchant = normalizeMerchant(txn.description);
    if (!merchantStats.has(merchant)) {
      merchantStats.set(merchant, { amounts: [], count: 0 });
    }
    const stats = merchantStats.get(merchant)!;
    stats.amounts.push(Math.abs(txn.amount));
    stats.count++;
  }

  // Check each transaction for suspicious patterns
  for (const txn of transactions) {
    if (txn.amount >= 0) continue;

    const reasons: any[] = [];
    const merchant = normalizeMerchant(txn.description);
    const stats = merchantStats.get(merchant);

    // Check for unusual amount
    if (stats && stats.count > 2) {
      const amounts = stats.amounts;
      const avg = amounts.reduce((a, b) => a + b, 0) / amounts.length;
      const stdDev = Math.sqrt(
        amounts.reduce((sum, a) => sum + Math.pow(a - avg, 2), 0) / amounts.length
      );
      const txnAmount = Math.abs(txn.amount);

      if (txnAmount > avg + 2 * stdDev && txnAmount > avg * 2) {
        reasons.push({
          type: 'unusual_amount',
          severity: txnAmount > avg * 5 ? 'high' : 'medium',
          description: `Amount is ${(txnAmount / avg).toFixed(1)}x higher than typical for ${merchant} ($${avg.toFixed(0)} avg)`,
        });
      }
    }

    // Check for new merchant (first occurrence)
    if (stats && stats.count === 1) {
      reasons.push({
        type: 'new_merchant',
        severity: 'low',
        description: 'First time seeing this merchant',
      });
    }

    // Check for potential duplicates (same amount, same day)
    const sameDay = transactions.filter(
      (t) =>
        t.id !== txn.id &&
        t.amount === txn.amount &&
        new Date(t.postedAt).toDateString() === new Date(txn.postedAt).toDateString()
    );
    if (sameDay.length > 0) {
      reasons.push({
        type: 'duplicate',
        severity: 'medium',
        description: `Possible duplicate charge (same amount on same day)`,
      });
    }

    if (reasons.length > 0) {
      suspicious.push({
        transaction: {
          id: txn.id,
          description: txn.description,
          amount: txn.amount,
          postedAt: txn.postedAt,
          accountName: txn.account.accountName,
        },
        reasons,
        confidence: Math.max(...reasons.map((r) =>
          r.severity === 'high' ? 0.9 : r.severity === 'medium' ? 0.7 : 0.5
        )),
      });
    }
  }

  // Sort by confidence (highest first)
  return suspicious.sort((a, b) => b.confidence - a.confidence);
}

export default router;
