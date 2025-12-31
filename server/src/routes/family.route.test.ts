import request from 'supertest';
import app from '../app';
import prisma from '../prisma';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

describe('Family API', () => {
  beforeAll(async () => {
    // Clean up
    await prisma.account.deleteMany();
    await prisma.user.deleteMany();
    await prisma.family.deleteMany();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('should create a family', async () => {
    const res = await request(app)
      .post('/families')
      .send({ name: 'Smith Family' });
    
    expect(res.status).toBe(201);
    expect(res.body.name).toBe('Smith Family');
    expect(res.body.id).toBeDefined();
  });

  it('should list families', async () => {
    const res = await request(app).get('/families');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);
  });

  it('should create a user in a family', async () => {
    // First create family
    const familyRes = await request(app).post('/families').send({ name: 'Jones Family' });
    const familyId = familyRes.body.id;

    // Create user
    const res = await request(app)
      .post(`/families/${familyId}/users`)
      .send({ name: 'Alice' });

    expect(res.status).toBe(201);
    expect(res.body.name).toBe('Alice');
    expect(res.body.familyId).toBe(familyId);
  });
});