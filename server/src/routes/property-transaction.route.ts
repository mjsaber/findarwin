import { Router } from 'express';
import { createHash } from 'crypto';
import prisma from '../prisma';
import { isValidDateInput } from '../utils/date';
import { isAIEnabled, analyzePropertyTransactionsAI, getPropertyAnalyzePromptTemplate } from '../services/ai.service';

const router = Router();

/**
 * Parse an untrusted id into a bigint, or null if it isn't a plain integer.
 * Guards the delete endpoints against SQL injection: only strict decimal
 * integer STRINGS (optionally signed) are accepted. Numbers are rejected — the
 * API contract sends ids as strings, and JSON numbers above MAX_SAFE_INTEGER
 * would already be rounded (these ids are 63-bit), so a number could target the
 * wrong row.
 */
function parseTransactionId(raw: unknown): bigint | null {
  if (typeof raw !== 'string') return null;
  const str = raw.trim();
  if (!/^-?\d+$/.test(str)) return null;
  try {
    return BigInt(str);
  } catch {
    return null;
  }
}

// Keep 63 bits so the id always fits SQLite's signed-64 INTEGER. The old code
// used a full 64-bit hash, which overflowed and was silently coerced to a
// lossy REAL for ~half of all rows (see repair-property-ids script).
const SIGNED_64_MASK = (1n << 63n) - 1n;

/**
 * Canonical string form of a transaction's fields for content-based dedup.
 * Exported so the repair script recomputes ids identically from stored rows.
 * Normalizes date to ISO and trims/normalizes text + amount so the hash is
 * reproducible whether the input date is a string or a Date.
 */
export function propertyTransactionHash(t: {
  date: string | Date;
  type: string;
  party: string;
  property: string;
  description: string;
  amount: number;
}): bigint {
  const iso = (t.date instanceof Date ? t.date : new Date(t.date)).toISOString();
  const key = [
    iso,
    t.type.trim(),
    t.party.trim(),
    t.property.trim(),
    t.description.trim(),
    t.amount.toFixed(2),
  ].join('|');
  const hex = createHash('sha256').update(key).digest('hex').slice(0, 16);
  return BigInt('0x' + hex) & SIGNED_64_MASK;
}

/**
 * POST /property-transactions/sync
 * Bulk insert property transactions, skipping duplicates by hash ID
 */
router.post('/sync', async (req, res) => {
  const { transactions } = req.body;

  if (!Array.isArray(transactions) || transactions.length === 0) {
    return res.status(400).json({ error: 'transactions must be a non-empty array' });
  }

  for (let i = 0; i < transactions.length; i++) {
    const t = transactions[i];
    if (!t.date || typeof t.date !== 'string' || !isValidDateInput(t.date)) {
      return res.status(400).json({ error: `Transaction ${i}: date must be a valid date string` });
    }
    if (!t.type || typeof t.type !== 'string') {
      return res.status(400).json({ error: `Transaction ${i}: type is required` });
    }
    if (!t.party || typeof t.party !== 'string') {
      return res.status(400).json({ error: `Transaction ${i}: party is required` });
    }
    if (!t.property || typeof t.property !== 'string') {
      return res.status(400).json({ error: `Transaction ${i}: property is required` });
    }
    if (!t.description || typeof t.description !== 'string') {
      return res.status(400).json({ error: `Transaction ${i}: description is required` });
    }
    if (typeof t.amount !== 'number') {
      return res.status(400).json({ error: `Transaction ${i}: amount must be a number` });
    }
  }

  try {
    let inserted = 0;
    const results: { index: number; status: 'inserted' | 'skipped'; id: string }[] = [];

    for (let i = 0; i < transactions.length; i++) {
      const t = transactions[i];
      const id = propertyTransactionHash(t);
      // Parameterized insert-or-ignore via Prisma: create, and treat a unique
      // (P2002) conflict as a skipped duplicate. No SQL string interpolation.
      let wasInserted: boolean;
      try {
        await prisma.propertyTransaction.create({
          data: {
            id,
            date: new Date(t.date),
            type: t.type,
            party: t.party,
            property: t.property,
            description: t.description,
            amount: t.amount,
          },
        });
        wasInserted = true;
        inserted++;
      } catch (e: any) {
        if (e?.code === 'P2002') {
          wasInserted = false;
        } else {
          throw e;
        }
      }
      results.push({ index: i, status: wasInserted ? 'inserted' : 'skipped', id: id.toString() });
    }

    res.json({ inserted, skipped: transactions.length - inserted, results });
  } catch (error: any) {
    console.error('[PropertyTransaction] Sync failed:', error);
    res.status(500).json({ error: 'Failed to sync transactions' });
  }
});

/**
 * GET /property-transactions/filters
 * Returns distinct properties and parties for filter dropdowns
 */
router.get('/filters', async (_req, res) => {
  try {
    const [propertiesRaw, partiesRaw] = await Promise.all([
      prisma.$queryRawUnsafe<{ property: string }[]>(
        `SELECT DISTINCT property FROM PropertyTransaction ORDER BY property`
      ),
      prisma.$queryRawUnsafe<{ party: string }[]>(
        `SELECT DISTINCT party FROM PropertyTransaction ORDER BY party`
      ),
    ]);

    res.json({
      properties: propertiesRaw.map((r) => r.property),
      parties: partiesRaw.map((r) => r.party),
    });
  } catch (error: any) {
    console.error('[PropertyTransaction] Failed to fetch filters:', error);
    res.status(500).json({ error: 'Failed to fetch filters' });
  }
});

/**
 * GET /property-transactions/analyze/prompt
 * Returns the default prompt template for property analysis
 */
router.get('/analyze/prompt', (_req, res) => {
  res.json({
    prompt: getPropertyAnalyzePromptTemplate(),
    aiEnabled: isAIEnabled(),
  });
});

/**
 * POST /property-transactions/analyze
 * Analyze selected property transactions using AI
 * Body: { transactions: [...], prompt?: string }
 */
router.post('/analyze', async (req, res) => {
  const { transactions, prompt } = req.body;

  if (!isAIEnabled()) {
    return res.status(503).json({ error: 'AI service not available. GEMINI_API_KEY not configured.' });
  }

  if (!Array.isArray(transactions) || transactions.length === 0) {
    return res.status(400).json({ error: 'transactions must be a non-empty array' });
  }

  for (let i = 0; i < transactions.length; i++) {
    const t = transactions[i];
    if (!t.date || !t.type || !t.party || !t.property || !t.description || typeof t.amount !== 'number') {
      return res.status(400).json({ error: `Transaction ${i}: missing required fields` });
    }
  }

  try {
    const analysis = await analyzePropertyTransactionsAI(transactions, prompt || undefined);

    if (analysis === null) {
      return res.status(500).json({ error: 'AI analysis failed' });
    }

    res.json({ analysis });
  } catch (error: any) {
    console.error('[PropertyTransaction] Analysis failed:', error);
    res.status(500).json({ error: 'Failed to analyze transactions' });
  }
});

/**
 * GET /property-transactions
 * List property transactions with filters and summary
 * Query params: startDate, endDate, property, party, limit, offset
 */
router.get('/', async (req, res) => {
  const { startDate, endDate, property, party } = req.query;
  const limit = Math.min(parseInt(req.query.limit as string) || 50, 200);
  const offset = parseInt(req.query.offset as string) || 0;

  if (typeof startDate === 'string' && startDate && !isValidDateInput(startDate)) {
    return res.status(400).json({ error: 'startDate must be a valid YYYY-MM-DD date' });
  }
  if (typeof endDate === 'string' && endDate && !isValidDateInput(endDate)) {
    return res.status(400).json({ error: 'endDate must be a valid YYYY-MM-DD date' });
  }

  try {
    const whereClauses: string[] = [];
    const params: any[] = [];

    if (startDate) {
      whereClauses.push(`date >= ?`);
      params.push(new Date(startDate as string));
    }
    if (endDate) {
      whereClauses.push(`date <= ?`);
      params.push(new Date(endDate as string));
    }
    if (property) {
      whereClauses.push(`property = ?`);
      params.push(property as string);
    }
    if (party) {
      whereClauses.push(`party LIKE ?`);
      params.push(`%${party}%`);
    }

    const whereSQL = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const countResult = await prisma.$queryRawUnsafe<{ count: number }[]>(
      `SELECT COUNT(*) as count FROM PropertyTransaction ${whereSQL}`,
      ...params
    );
    const total = Number(countResult[0].count);

    const transactions = await prisma.$queryRawUnsafe<any[]>(
      // id is the unique final tiebreaker so pagination is stable across pages
      // (date+createdAt alone collide for same-second bulk inserts → dup/skip).
      `SELECT * FROM PropertyTransaction ${whereSQL} ORDER BY date DESC, createdAt DESC, id DESC LIMIT ? OFFSET ?`,
      ...params,
      limit,
      offset
    );

    const summaryResult = await prisma.$queryRawUnsafe<any[]>(
      `SELECT
        COALESCE(SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END), 0) as totalCashIn,
        COALESCE(SUM(CASE WHEN amount < 0 THEN amount ELSE 0 END), 0) as totalCashOut
      FROM PropertyTransaction ${whereSQL}`,
      ...params
    );

    const totalCashIn = Number(summaryResult[0].totalCashIn);
    const totalCashOut = Number(summaryResult[0].totalCashOut);

    res.json({
      transactions: transactions.map((t) => ({
        ...t,
        id: String(t.id),
        amount: Number(t.amount),
      })),
      summary: {
        totalCashIn,
        totalCashOut,
        net: totalCashIn + totalCashOut,
      },
      pagination: {
        total,
        limit,
        offset,
      },
    });
  } catch (error: any) {
    console.error('[PropertyTransaction] Failed to fetch transactions:', error);
    res.status(500).json({ error: 'Failed to fetch transactions' });
  }
});

/**
 * DELETE /property-transactions/:id
 * Delete a single property transaction by ID
 */
router.delete('/:id', async (req, res) => {
  const { id } = req.params;

  const parsedId = parseTransactionId(id);
  if (parsedId === null) {
    return res.status(400).json({ error: 'id must be a valid integer' });
  }

  try {
    // Parameterized delete via Prisma — no string interpolation into SQL.
    const result = await prisma.propertyTransaction.deleteMany({
      where: { id: parsedId },
    });

    if (result.count === 0) {
      return res.status(404).json({ error: 'Transaction not found' });
    }

    res.json({ success: true, deletedId: id });
  } catch (error: any) {
    console.error('[PropertyTransaction] Delete failed:', error);
    res.status(500).json({ error: 'Failed to delete transaction' });
  }
});

/**
 * POST /property-transactions/delete-batch
 * Delete multiple property transactions by IDs
 * Body: { ids: string[] }
 */
router.post('/delete-batch', async (req, res) => {
  const { ids } = req.body;

  if (!Array.isArray(ids) || ids.length === 0) {
    return res.status(400).json({ error: 'ids must be a non-empty array of strings' });
  }

  // Validate every id up front; reject the whole batch if any is malformed so
  // no untrusted value ever reaches the query.
  const parsedIds: bigint[] = [];
  for (const id of ids) {
    const parsed = parseTransactionId(id);
    if (parsed === null) {
      return res.status(400).json({ error: 'ids must all be valid integers' });
    }
    parsedIds.push(parsed);
  }

  try {
    // Parameterized delete via Prisma — no string interpolation into SQL.
    const result = await prisma.propertyTransaction.deleteMany({
      where: { id: { in: parsedIds } },
    });

    res.json({ deleted: result.count, ids });
  } catch (error: any) {
    console.error('[PropertyTransaction] Batch delete failed:', error);
    res.status(500).json({ error: 'Failed to delete transactions' });
  }
});

export default router;
