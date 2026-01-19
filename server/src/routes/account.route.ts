import { Router } from 'express';
import prisma from '../prisma';
import { appendFileSync } from 'fs';

const router = Router();
const logPath = '/Users/jun/code/findarwin/.cursor/debug.log';

// Get all accounts
router.get('/', async (req, res) => {
  try {
    const accounts = await prisma.account.findMany({
      orderBy: { createdAt: 'desc' },
      include: { label: true }
    });
    res.json(accounts);
  } catch (error) {
    console.error('Failed to fetch accounts:', error);
    res.status(500).json({ error: 'Failed to fetch accounts' });
  }
});

// Update account configuration (PATCH)
router.patch('/:id', async (req, res) => {
  // #region agent log
  try { appendFileSync(logPath, JSON.stringify({location:'account.route.ts:7',message:'PATCH /accounts/:id received',data:{accountId:req.params.id,body:req.body,labelId:req.body?.labelId},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'C'}) + '\n'); } catch {}
  // #endregion
  
  const { id } = req.params;
  const { labelId, accountName } = req.body;

  try {
    // #region agent log
    try { appendFileSync(logPath, JSON.stringify({location:'account.route.ts:13',message:'PATCH /accounts/:id updating',data:{accountId:id,labelId,accountName,updateData:{...(labelId !== undefined && { labelId }),...(accountName !== undefined && { accountName })}},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'C'}) + '\n'); } catch {}
    // #endregion
    const updatedAccount = await prisma.account.update({
      where: { id },
      data: {
        // labelId can be a string (assign label) or null (unassign label)
        ...(labelId !== undefined && { labelId }),
        ...(accountName !== undefined && { accountName }),
      },
      include: {
        label: true,
      },
    });
    // #region agent log
    try { appendFileSync(logPath, JSON.stringify({location:'account.route.ts:23',message:'PATCH /accounts/:id success',data:{accountId:updatedAccount.id,labelId:updatedAccount.labelId,labelName:updatedAccount.label?.name},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'C'}) + '\n'); } catch {}
    // #endregion
    res.json(updatedAccount);
  } catch (error: any) {
    // #region agent log
    try { appendFileSync(logPath, JSON.stringify({location:'account.route.ts:26',message:'PATCH /accounts/:id error',data:{errorCode:error.code,errorMessage:error.message,errorStack:error.stack},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'C'}) + '\n'); } catch {}
    // #endregion
    console.error('Failed to update account:', error);
    res.status(500).json({ error: 'Failed to update account settings' });
  }
});

export default router;
