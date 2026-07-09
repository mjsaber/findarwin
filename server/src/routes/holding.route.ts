import { Router } from 'express';
import prisma from '../prisma';
import { isValidDateInput } from '../utils/date';

const router = Router();

const KINDS = ['asset', 'liability'];

/** Latest valuation for a holding = highest asOf, tie-broken by createdAt. */
function latestOf(valuations: { amount: number; asOf: Date; source: string; note: string | null; createdAt: Date }[]) {
  if (valuations.length === 0) return null;
  const sorted = [...valuations].sort((a, b) => {
    const d = new Date(b.asOf).getTime() - new Date(a.asOf).getTime();
    return d !== 0 ? d : new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
  const v = sorted[0];
  return { amount: v.amount, asOf: v.asOf, source: v.source, note: v.note };
}

// POST /holdings — create a holding with its initial valuation
router.post('/', async (req, res) => {
  const { kind, subtype, name, currency, amount, asOf, note } = req.body;

  if (!KINDS.includes(kind)) {
    return res.status(400).json({ error: 'kind must be "asset" or "liability"' });
  }
  if (typeof subtype !== 'string' || !subtype.trim()) {
    return res.status(400).json({ error: 'subtype is required' });
  }
  if (typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'name is required' });
  }
  if (typeof amount !== 'number' || !isFinite(amount) || amount < 0) {
    return res.status(400).json({ error: 'amount must be a non-negative number' });
  }
  if (asOf !== undefined && !(typeof asOf === 'string' && isValidDateInput(asOf))) {
    return res.status(400).json({ error: 'asOf must be a valid date' });
  }

  try {
    const holding = await prisma.holding.create({
      data: {
        kind,
        subtype: subtype.trim(),
        name: name.trim(),
        currency: typeof currency === 'string' && currency ? currency : 'USD',
        valuations: {
          create: {
            amount,
            asOf: asOf ? new Date(asOf) : new Date(),
            source: 'manual',
            note: typeof note === 'string' ? note : null,
          },
        },
      },
      include: { valuations: true },
    });
    res.status(201).json({ ...holding, latest: latestOf(holding.valuations), valuations: undefined });
  } catch (error: any) {
    console.error('[Holding] create failed:', error);
    res.status(500).json({ error: 'Failed to create holding' });
  }
});

// GET /holdings — list holdings with their latest valuation
router.get('/', async (req, res) => {
  const includeInactive = req.query.includeInactive === 'true';
  try {
    const holdings = await prisma.holding.findMany({
      where: includeInactive ? {} : { active: true },
      include: { valuations: true },
      orderBy: { createdAt: 'asc' },
    });
    res.json(
      holdings.map((h) => ({
        id: h.id,
        kind: h.kind,
        subtype: h.subtype,
        name: h.name,
        currency: h.currency,
        active: h.active,
        latest: latestOf(h.valuations),
        createdAt: h.createdAt,
        updatedAt: h.updatedAt,
      }))
    );
  } catch (error: any) {
    console.error('[Holding] list failed:', error);
    res.status(500).json({ error: 'Failed to list holdings' });
  }
});

// PATCH /holdings/:id — update name/subtype/currency/active
router.patch('/:id', async (req, res) => {
  const { id } = req.params;
  const { name, subtype, currency, active, kind } = req.body;
  const data: Record<string, unknown> = {};
  if (name !== undefined) {
    if (typeof name !== 'string' || !name.trim()) return res.status(400).json({ error: 'invalid name' });
    data.name = name.trim();
  }
  if (subtype !== undefined) {
    if (typeof subtype !== 'string' || !subtype.trim()) return res.status(400).json({ error: 'invalid subtype' });
    data.subtype = subtype.trim();
  }
  if (kind !== undefined) {
    if (!KINDS.includes(kind)) return res.status(400).json({ error: 'invalid kind' });
    data.kind = kind;
  }
  if (currency !== undefined) data.currency = String(currency);
  if (active !== undefined) data.active = Boolean(active);

  try {
    const h = await prisma.holding.update({ where: { id }, data, include: { valuations: true } });
    res.json({
      id: h.id, kind: h.kind, subtype: h.subtype, name: h.name, currency: h.currency,
      active: h.active, latest: latestOf(h.valuations), createdAt: h.createdAt, updatedAt: h.updatedAt,
    });
  } catch (error: any) {
    if (error.code === 'P2025') return res.status(404).json({ error: 'Holding not found' });
    console.error('[Holding] update failed:', error);
    res.status(500).json({ error: 'Failed to update holding' });
  }
});

// POST /holdings/:id/valuations — add a new valuation (net-worth history)
router.post('/:id/valuations', async (req, res) => {
  const { id } = req.params;
  const { amount, asOf, source, note } = req.body;
  if (typeof amount !== 'number' || !isFinite(amount) || amount < 0) {
    return res.status(400).json({ error: 'amount must be a non-negative number' });
  }
  if (asOf !== undefined && !(typeof asOf === 'string' && isValidDateInput(asOf))) {
    return res.status(400).json({ error: 'asOf must be a valid date' });
  }
  try {
    const holding = await prisma.holding.findUnique({ where: { id } });
    if (!holding) return res.status(404).json({ error: 'Holding not found' });
    const v = await prisma.holdingValuation.create({
      data: {
        holdingId: id,
        amount,
        asOf: asOf ? new Date(asOf) : new Date(),
        source: source === 'estimated' ? 'estimated' : 'manual',
        note: typeof note === 'string' ? note : null,
      },
    });
    res.status(201).json(v);
  } catch (error: any) {
    console.error('[Holding] add valuation failed:', error);
    res.status(500).json({ error: 'Failed to add valuation' });
  }
});

// GET /holdings/:id/valuations — valuation history (newest first)
router.get('/:id/valuations', async (req, res) => {
  const { id } = req.params;
  try {
    const valuations = await prisma.holdingValuation.findMany({
      where: { holdingId: id },
      orderBy: { asOf: 'desc' },
    });
    res.json(valuations);
  } catch (error: any) {
    console.error('[Holding] valuations failed:', error);
    res.status(500).json({ error: 'Failed to fetch valuations' });
  }
});

// DELETE /holdings/:id — hard delete (cascades valuations)
router.delete('/:id', async (req, res) => {
  const { id } = req.params;
  try {
    await prisma.holding.delete({ where: { id } });
    res.json({ success: true });
  } catch (error: any) {
    if (error.code === 'P2025') return res.status(404).json({ error: 'Holding not found' });
    console.error('[Holding] delete failed:', error);
    res.status(500).json({ error: 'Failed to delete holding' });
  }
});

export default router;
