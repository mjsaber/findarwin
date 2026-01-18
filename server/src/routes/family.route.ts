import { Router } from 'express';
import prisma from '../prisma';

const router = Router();

router.post('/', async (req, res) => {
  const { name } = req.body;
  try {
    const family = await prisma.family.create({
      data: { name },
    });
    res.status(201).json(family);
  } catch (error) {
    res.status(500).json({ error: 'Failed to create family' });
  }
});

router.get('/', async (req, res) => {
  try {
    const families = await prisma.family.findMany({
      include: {
        users: {
          include: {
            accounts: true
          }
        }
      }
    });
    res.json(families);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch families' });
  }
});

router.post('/:id/users', async (req, res) => {
  const { id } = req.params;
  const { name } = req.body;
  try {
    const user = await prisma.user.create({
      data: {
        name,
        familyId: id,
      },
    });
    res.status(201).json(user);
  } catch (error) {
    res.status(500).json({ error: 'Failed to create user' });
  }
});

router.get('/:id/users', async (req, res) => {
  const { id } = req.params;
  try {
    const users = await prisma.user.findMany({
      where: { familyId: id },
    });
    res.json(users);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

export default router;