import prisma from '../src/prisma';

/**
 * Truncate all tables in FK-safe order. Central replacement for the ad-hoc
 * deleteMany() chains copy-pasted across suites. Call in a beforeEach for
 * tests that want a clean slate per test.
 */
export async function resetDb(): Promise<void> {
  // Order matters: children before parents (Account/Label are parents).
  await prisma.holdingValuation.deleteMany();
  await prisma.holding.deleteMany();
  await prisma.propertyTransaction.deleteMany();
  await prisma.recurringIncome.deleteMany();
  await prisma.earningsSettings.deleteMany();
  await prisma.transaction.deleteMany();
  await prisma.balanceHistory.deleteMany();
  await prisma.syncLog.deleteMany();
  await prisma.account.deleteMany();
  await prisma.label.deleteMany();
}
