import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function main() {
  // Create Label
  const label = await prisma.label.create({
    data: { name: 'Retirement' }
  });
  console.log('Created Label:', label);

  // Create Account with label
  const account = await prisma.account.create({
    data: {
      accountName: '401k',
      institutionName: 'Fidelity',
      balance: 150000.0,
      currency: 'USD',
      type: 'investment',
      lastUpdated: new Date(),
      simpleFinId: 'sf-seed-1',
      labelId: label.id
    }
  });
  console.log('Created Account:', account);

  // Create Unlabeled Account
  const account2 = await prisma.account.create({
    data: {
      accountName: 'Checking',
      institutionName: 'Chase',
      balance: 5000.0,
      currency: 'USD',
      type: 'depository',
      lastUpdated: new Date(),
      simpleFinId: 'sf-seed-2'
    }
  });
  console.log('Created Unlabeled Account:', account2);

  // Create sample transactions for testing
  const now = new Date();
  const transactions = [
    { description: 'AMAZON.COM', amount: -45.99, daysAgo: 1 },
    { description: 'WHOLE FOODS', amount: -87.32, daysAgo: 2 },
    { description: 'PAYROLL DEPOSIT', amount: 2500.00, daysAgo: 3 },
    { description: 'NETFLIX', amount: -15.99, daysAgo: 5 },
    { description: 'GAS STATION', amount: -52.00, daysAgo: 7 },
  ];

  for (const txn of transactions) {
    const postedAt = new Date(now.getTime() - txn.daysAgo * 24 * 60 * 60 * 1000);
    await prisma.transaction.create({
      data: {
        accountId: account2.id,
        simpleFinId: `sf-txn-seed-${txn.daysAgo}`,
        amount: txn.amount,
        description: txn.description,
        postedAt,
      }
    });
  }
  console.log('Created sample transactions');
}

main()
  .catch(e => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
