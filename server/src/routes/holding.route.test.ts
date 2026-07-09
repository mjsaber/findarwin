import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import app from '../app';
import { resetDb } from '../../test/resetDb';

describe('Holdings (balance-sheet items)', () => {
  beforeEach(async () => {
    await resetDb();
  });
  afterAll(async () => {
    await resetDb();
  });

  it('creates an asset with an initial valuation', async () => {
    const res = await request(app)
      .post('/holdings')
      .send({ kind: 'asset', subtype: 'house', name: 'Home', amount: 500000, asOf: '2026-06-01' });
    expect(res.status).toBe(201);
    expect(res.body.kind).toBe('asset');
    expect(res.body.latest.amount).toBe(500000);
    expect(String(res.body.latest.asOf)).toContain('2026-06-01');
  });

  it('rejects an invalid kind / negative amount', async () => {
    expect((await request(app).post('/holdings').send({ kind: 'x', subtype: 'a', name: 'n', amount: 1 })).status).toBe(400);
    expect((await request(app).post('/holdings').send({ kind: 'asset', subtype: 'cash', name: 'n', amount: -5 })).status).toBe(400);
    expect((await request(app).post('/holdings').send({ kind: 'asset', subtype: 'cash', name: 'n', amount: 1, asOf: '2026-99-99' })).status).toBe(400);
  });

  it('lists holdings with their latest valuation, excludes inactive by default', async () => {
    await request(app).post('/holdings').send({ kind: 'asset', subtype: 'cash', name: 'Savings', amount: 1000 });
    const liab = await request(app).post('/holdings').send({ kind: 'liability', subtype: 'mortgage', name: 'Mortgage', amount: 300000 });
    await request(app).patch(`/holdings/${liab.body.id}`).send({ active: false });

    const active = await request(app).get('/holdings');
    expect(active.body).toHaveLength(1);
    expect(active.body[0].name).toBe('Savings');

    const all = await request(app).get('/holdings?includeInactive=true');
    expect(all.body).toHaveLength(2);
  });

  it('adds a newer valuation and reflects it as latest', async () => {
    const h = await request(app).post('/holdings').send({ kind: 'asset', subtype: 'house', name: 'Home', amount: 500000, asOf: '2026-01-01' });
    await request(app).post(`/holdings/${h.body.id}/valuations`).send({ amount: 540000, asOf: '2026-06-01' });

    const list = await request(app).get('/holdings');
    expect(list.body[0].latest.amount).toBe(540000);

    const hist = await request(app).get(`/holdings/${h.body.id}/valuations`);
    expect(hist.body).toHaveLength(2);
    expect(hist.body[0].amount).toBe(540000); // newest first
  });

  it('deletes a holding (cascades valuations)', async () => {
    const h = await request(app).post('/holdings').send({ kind: 'asset', subtype: 'car', name: 'Car', amount: 20000 });
    expect((await request(app).delete(`/holdings/${h.body.id}`)).status).toBe(200);
    expect((await request(app).get('/holdings')).body).toHaveLength(0);
    expect((await request(app).delete(`/holdings/${h.body.id}`)).status).toBe(404);
  });
});
