import { describe, it, expect, afterEach } from 'vitest';
import request from 'supertest';
import app from '../app';

describe('optional bearer-token auth', () => {
  afterEach(() => {
    delete process.env.FINDARWIN_TOKEN;
  });

  it('is a no-op when FINDARWIN_TOKEN is unset (backward compatible)', async () => {
    const res = await request(app).get('/labels');
    expect(res.status).toBe(200);
  });

  it('rejects requests without a valid token when set', async () => {
    process.env.FINDARWIN_TOKEN = 'secret-token';
    const res = await request(app).get('/labels');
    expect(res.status).toBe(401);
  });

  it('accepts requests with the correct bearer token', async () => {
    process.env.FINDARWIN_TOKEN = 'secret-token';
    const res = await request(app).get('/labels').set('Authorization', 'Bearer secret-token');
    expect(res.status).toBe(200);
  });

  it('always allows /health (for probes) even when a token is set', async () => {
    process.env.FINDARWIN_TOKEN = 'secret-token';
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
  });
});
