import { PrismaClient } from '@prisma/client';

// Lazy initialization to allow test setup to override DATABASE_URL
let prisma: PrismaClient;

function getPrismaClient(): PrismaClient {
  if (!prisma) {
    const dbUrl = process.env.DATABASE_URL;
    // Must explicitly pass datasource URL - generated client has hardcoded default
    prisma = new PrismaClient({
      datasources: {
        db: {
          url: dbUrl,
        },
      },
    });
  }
  return prisma;
}

export default new Proxy({} as PrismaClient, {
  get(_, prop) {
    return (getPrismaClient() as any)[prop];
  },
});