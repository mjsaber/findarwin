import { randomUUID } from 'node:crypto';
import prisma from '../src/prisma';

/**
 * Deterministic-by-default test data factories. Every factory takes an
 * overrides object so tests express only what they care about.
 */

export function makeLabel(overrides: Record<string, unknown> = {}) {
  return prisma.label.create({
    data: { name: `Label-${randomUUID().slice(0, 8)}`, ...overrides },
  });
}

export function makeAccount(overrides: Record<string, unknown> = {}) {
  return prisma.account.create({
    data: {
      accountName: 'Test Account',
      institutionName: 'Test Bank',
      simpleFinId: `sf-${randomUUID()}`,
      balance: 1000,
      currency: 'USD',
      type: 'checking',
      ...overrides,
    },
  });
}

export function makeTransaction(
  accountId: string,
  overrides: Record<string, unknown> = {}
) {
  return prisma.transaction.create({
    data: {
      accountId,
      simpleFinId: `tx-${randomUUID()}`,
      amount: -10,
      description: 'Test transaction',
      postedAt: new Date('2026-01-15T12:00:00.000Z'),
      ...overrides,
    },
  });
}

export function makeBalanceHistory(
  accountId: string,
  overrides: Record<string, unknown> = {}
) {
  return prisma.balanceHistory.create({
    data: {
      accountId,
      balance: 1000,
      timestamp: new Date('2026-01-15T12:00:00.000Z'),
      ...overrides,
    },
  });
}
