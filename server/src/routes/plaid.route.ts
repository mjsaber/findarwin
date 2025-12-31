import { Router } from 'express';
import { plaidClient } from '../plaid';
import prisma from '../prisma';
import { CountryCode, Products } from 'plaid';

const router = Router();

router.post('/link-token', async (req, res) => {
  const { userId } = req.body;
  try {
    const response = await plaidClient.linkTokenCreate({
      user: { client_user_id: userId },
      client_name: 'Findarwin',
      products: [Products.Auth, Products.Transactions],
      country_codes: [CountryCode.Us],
      language: 'en',
    });
    res.json(response.data);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to create link token' });
  }
});

router.post('/exchange-token', async (req, res) => {
  const { public_token, userId } = req.body;
  try {
    const exchangeResponse = await plaidClient.itemPublicTokenExchange({
      public_token,
    });
    const accessToken = exchangeResponse.data.access_token;
    const itemId = exchangeResponse.data.item_id;

    // Get Balance immediately to populate DB
    const balanceResponse = await plaidClient.accountsBalanceGet({
      access_token: accessToken,
    });

    const accounts = balanceResponse.data.accounts;

    // Save accounts to DB
    for (const acc of accounts) {
      await prisma.account.create({
        data: {
          userId,
          plaidAccessToken: accessToken,
          plaidItemId: itemId,
          accountName: acc.name,
          institutionName: acc.official_name || 'Unknown',
          mask: acc.mask,
          type: acc.type,
          balance: acc.balances.current || 0,
          lastUpdated: new Date(),
        },
      });
    }

    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to exchange token' });
  }
});

export default router;