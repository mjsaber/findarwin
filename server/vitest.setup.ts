// Use a separate test database to avoid destroying development data
process.env.DATABASE_URL = 'file:./prisma/test.db';
