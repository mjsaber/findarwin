import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function main() {
  // Create Family
  const family = await prisma.family.create({
    data: { name: 'Smith Family' }
  });
  console.log('Created Family:', family);

  // Create User
  const user = await prisma.user.create({
    data: {
      name: 'Alice',
      familyId: family.id
    }
  });
  console.log('Created User:', user);

  // Create Label
  const label = await prisma.label.create({
    data: { name: 'Retirement' }
  });
  console.log('Created Label:', label);

  // Create Account
  const account = await prisma.account.create({
    data: {
      userId: user.id,
      accountName: '401k',
      institutionName: 'Fidelity',
      balance: 150000.0,
      currency: 'USD',
      type: 'investment',
      lastUpdated: new Date(),
      simpleFinId: 'sf-1',
      labelId: label.id // Pre-assign label
    }
  });
  console.log('Created Account:', account);

  // Create Unlabeled Account
  const account2 = await prisma.account.create({
    data: {
      userId: user.id,
      accountName: 'Checking',
      institutionName: 'Chase',
      balance: 5000.0,
      currency: 'USD',
      type: 'depository',
      lastUpdated: new Date(),
      simpleFinId: 'sf-2'
    }
  });
  console.log('Created Unlabeled Account:', account2);
}

main()
  .catch(e => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
