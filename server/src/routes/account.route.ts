import { Router } from 'express';
import prisma from '../prisma';

const router = Router();

// Update account configuration (PATCH)
router.patch('/:id', async (req, res) => {
  const { id } = req.params;
  const { includeInCharts, isLiability } = req.body;

  try {
    const updatedAccount = await prisma.account.update({
      where: { id },
      data: {
        // Only update fields if they are provided in the request body
        ...(includeInCharts !== undefined && { includeInCharts }),
        ...(isLiability !== undefined && { isLiability }),
      },
    });
    res.json(updatedAccount);
  } catch (error) {
    console.error('Failed to update account:', error);
    res.status(500).json({ error: 'Failed to update account settings' });
  }
});

export default router;
