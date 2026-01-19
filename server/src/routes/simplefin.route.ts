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
  const accessUrl = process.env.ACCESS_URL;

  if (!accessUrl) {
    return res.status(500).json({ error: 'Server not configured with SimpleFIN ACCESS_URL' });
  }

  try {
    // Access URL should be ready to use directly (e.g., https://user:pass@bridge.simplefin.org/simplefin/accounts)
    // Append /accounts if not present
    let fetchUrl = accessUrl;
    if (!fetchUrl.endsWith('/accounts')) {
      if (fetchUrl.endsWith('/')) {
        fetchUrl = fetchUrl.slice(0, -1);
      }
      fetchUrl += '/accounts';
    }

    console.log('Fetching accounts from:', fetchUrl.replace(/:[^:]*@/, ':***@')); // Log masked URL

    const response = await axios.get(fetchUrl);
    const data = response.data;

    const accounts = data.accounts;
    const syncedAccounts = [];

    // DEBUG: Log the first account to see available fields
    if (accounts.length > 0) {
      console.log('DEBUG: First Account Keys:', Object.keys(accounts[0]));
      console.log('DEBUG: First Account Data:', JSON.stringify(accounts[0], null, 2));
    }

    for (const acc of accounts) {
      const balance = parseFloat(acc.balance); // SimpleFIN returns string
      const balanceDate = new Date(acc['balance-date'] * 1000);

      // Check if account already exists
      const existing = await prisma.account.findFirst({
        where: { simpleFinId: acc.id }
      });

      let accountId = '';

      if (existing) {
        // Update existing account with latest data
        // NOTE: We do NOT update accountName/institutionName here to preserve user customizations
        await prisma.account.update({
          where: { id: existing.id },
          data: {
            balance: balance,
            lastUpdated: balanceDate,
          }
        });
        accountId = existing.id;
        syncedAccounts.push(existing);
      } else {
        const newAcc = await prisma.account.create({
          data: {
            simpleFinId: acc.id,
            accountName: acc.name,
            institutionName: acc.org.name,
            type: 'depository', // You might want to map this dynamically if possible
            balance: balance,
            currency: acc.currency,
            lastUpdated: balanceDate,
          }
        });
        accountId = newAcc.id;
        syncedAccounts.push(newAcc);
      }

      // Record History
      await prisma.balanceHistory.create({
        data: {
          accountId: accountId,
          balance: balance,
          timestamp: new Date()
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
