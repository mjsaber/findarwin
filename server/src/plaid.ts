import { Configuration, PlaidApi, PlaidEnvironments } from 'plaid';
import dotenv from 'dotenv';

dotenv.config();

const configuration = new Configuration({
  basePath: PlaidEnvironments.sandbox,
  baseOptions: {
    headers: {
      'PLAID-CLIENT-ID': process.env.PLAID_CLIENT_ID || 'test_id',
      'PLAID-SECRET': process.env.PLAID_SECRET || 'test_secret',
    },
  },
});

export const plaidClient = new PlaidApi(configuration);