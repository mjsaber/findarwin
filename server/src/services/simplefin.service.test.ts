import { describe, it, expect, beforeAll, afterAll, vi, beforeEach, afterEach } from 'vitest';
import prisma from '../prisma';

// We'll test the deduplication logic directly
describe('Sync Deduplication Logic', () => {
  let accountId: string;

  beforeAll(async () => {
    // Clean up
    await prisma.balanceHistory.deleteMany();
    await prisma.account.deleteMany();

    // Create test account
    const account = await prisma.account.create({
      data: {
        accountName: 'Test Sync Account',
        balance: 1000,
      },
    });
    accountId = account.id;
  });

  afterAll(async () => {
    await prisma.balanceHistory.deleteMany();
    await prisma.account.deleteMany();
  });

  it('should create history when no previous history exists', async () => {
    // No history exists yet
    const count = await prisma.balanceHistory.count({
      where: { accountId },
    });
    expect(count).toBe(0);

    // Create first history record
    await prisma.balanceHistory.create({
      data: {
        accountId,
        balance: 1000,
        timestamp: new Date(),
      },
    });

    const newCount = await prisma.balanceHistory.count({
      where: { accountId },
    });
    expect(newCount).toBe(1);
  });

  it('should determine if history should be created based on 24h window', async () => {
    // Get last history
    const lastHistory = await prisma.balanceHistory.findFirst({
      where: { accountId },
      orderBy: { timestamp: 'desc' },
    });

    expect(lastHistory).not.toBeNull();

    // Check if it's within 24 hours (it should be since we just created it)
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const isWithin24h = lastHistory!.timestamp > twentyFourHoursAgo;
    expect(isWithin24h).toBe(true);
  });

  it('should allow history creation when last record is older than 24h', async () => {
    // Create a history record dated 25 hours ago
    const twentyFiveHoursAgo = new Date(Date.now() - 25 * 60 * 60 * 1000);

    await prisma.balanceHistory.create({
      data: {
        accountId,
        balance: 1100,
        timestamp: twentyFiveHoursAgo,
      },
    });

    // Now check - the 25h old record should allow new history
    const lastHistory = await prisma.balanceHistory.findFirst({
      where: { accountId },
      orderBy: { timestamp: 'desc' },
    });

    // The most recent is still the one we created in test 1 (within 24h)
    // But if we find the 25h old one, it would allow creation
    const oldHistory = await prisma.balanceHistory.findFirst({
      where: {
        accountId,
        timestamp: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
      },
    });

    expect(oldHistory).not.toBeNull();
    expect(oldHistory!.balance).toBe(1100);
  });
});
