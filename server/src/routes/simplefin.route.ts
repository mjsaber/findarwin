import { Router } from 'express';
import axios from 'axios';
import prisma from '../prisma';

const router = Router();

// Decode the SimpleFIN Setup Token
router.post('/setup-url', async (req, res) => {
  const { setupToken } = req.body;

  if (!setupToken) {
    return res.status(400).json({ error: 'Setup token is required' });
  }

  try {
    // Decode the base64 setup token
    // The format is usually: simplefin: //claim/SETUP_TOKEN
    // But the user usually gets a full URL or a token string.
    // Let's assume the user provides the full claim URL or just the token.
    // However, the standard SimpleFIN flow for developers is:
    // 1. You (the developer) have a bridge token (SIMPLEFIN_TOKEN in .env)
    // 2. You use that to create a setup URL for your user
    // 3. BUT for a personal app (SimpleFIN Bridge), the flow is often simpler:
    //    The user (you) gets a "Connection URL" from SimpleFIN to connect banks.
    //    Once connected, SimpleFIN gives an "Access URL" to fetch data.

    // Let's implement the "Access URL" flow which is standard for SimpleFIN Bridge.
    // We will ask the user to input their SimpleFIN Access URL (or we store it in env if it's single user, 
    // but here we support multiple users/families, so we might need to store it per user).

    // Actually, for SimpleFIN Bridge (personal use), you usually get ONE Access URL for your whole account.
    // If you want to segment by user, you filter the accounts returned.

    // Let's try to sync data using the ACCESS_URL from env (assuming it's the Access URL)
    // OR allow user to provide it.

    // For this implementation, let's assume we use the ACCESS_URL from .env 
    // to fetch ALL accounts, and then map them to the selected Findarwin User.

    const accessUrl = process.env.ACCESS_URL;
    if (!accessUrl) {
      return res.status(500).json({ error: 'Server not configured with SimpleFIN ACCESS_URL' });
    }

    res.json({ success: true, message: 'Ready to sync' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to process setup token' });
  }
});

// Sync data from SimpleFIN
router.post('/sync', async (req, res) => {
  const { userId } = req.body;
  const accessUrl = process.env.ACCESS_URL;

  if (!accessUrl) {
    return res.status(500).json({ error: 'Server not configured with SimpleFIN ACCESS_URL' });
  }

  try {
    // Access URL should be ready to use directly (e.g., https://user:pass@bridge.simplefin.org/simplefin/accounts)

    // Append /accounts if not present (SimpleFIN Access URL usually ends with /simplefin, but sometimes user might paste just base URL)
    // Actually, usually Access URL is like .../simplefin. We need to append /accounts to get data.

    let fetchUrl = accessUrl;
    if (!fetchUrl.endsWith('/accounts')) {
      // If it ends with slash, remove it
      if (fetchUrl.endsWith('/')) {
        fetchUrl = fetchUrl.slice(0, -1);
      }
      fetchUrl += '/accounts';
    }

    console.log('Fetching accounts from:', fetchUrl.replace(/:[^:]*@/, ':***@')); // Log masked URL

    const response = await axios.get(fetchUrl);
    const data = response.data;

    // Data structure:
    // {
    //   "accounts": [
    //     {
    //       "id": "...",
    //       "name": "...",
    //       "currency": "USD",
    //       "balance": "123.45",
    //       "available-balance": "100.00",
    //       "balance-date": 1234567890,
    //       "org": { "domain": "...", "name": "..." }
    //     }
    //   ]
    // }

    const accounts = data.accounts;
    const syncedAccounts = [];

    for (const acc of accounts) {
      // In a real multi-user app, you might want to filter which accounts belong to which user.
      // For now, we link ALL fetched accounts to the specified userId.
      // To avoid duplicates, we check if account already exists.

      const balance = parseFloat(acc.balance); // SimpleFIN returns string
      const balanceDate = new Date(acc['balance-date'] * 1000);

      // Since we can't easily upsert without unique, let's do manual check-and-update
      const existing = await prisma.account.findFirst({
        where: { simpleFinId: acc.id }
      });

      let accountId = '';

      if (existing) {
        // Keep existing config (includeInCharts, isLiability)
        await prisma.account.update({
          where: { id: existing.id },
          data: {
            balance: balance,
            lastUpdated: balanceDate,
            accountName: acc.name,
            institutionName: acc.org.name,
          }
        });
        accountId = existing.id;
        syncedAccounts.push(existing);
      } else {
        const newAcc = await prisma.account.create({
          data: {
            userId,
            simpleFinId: acc.id,
            accountName: acc.name,
            institutionName: acc.org.name,
            type: 'depository',
            balance: balance,
            currency: acc.currency,
            lastUpdated: balanceDate,
            // Default config will be used (includeInCharts=true, isLiability=false)
          }
        });
        accountId = newAcc.id;
        syncedAccounts.push(newAcc);
      }

      // Record History
      // Check if we already have a record for this account on this day (to avoid duplicates if synced multiple times a day)
      // Or just insert every time? User said "daily sync". 
      // Let's insert a new record every sync for now, or check if the balance changed?
      // Simple strategy: Insert if the last history record's balance is different OR if it's been > 24h?
      // User request: "maintain a time-series balance result".
      // Let's just insert. We can filter/aggregate later.

      await prisma.balanceHistory.create({
        data: {
          accountId: accountId,
          balance: balance,
          timestamp: new Date() // Record the sync time, or balanceDate? Usually sync time is better for "when we saw this".
        }
      });
    }

    res.json({ success: true, count: syncedAccounts.length });
  } catch (error) {
    console.error('SimpleFIN Sync Error:', error);
    res.status(500).json({ error: 'Failed to sync with SimpleFIN' });
  }
});

export default router;
