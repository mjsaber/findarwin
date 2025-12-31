import express from 'express';
import cors from 'cors';
import familyRoutes from './routes/family.route';
import plaidRoutes from './routes/plaid.route';

const app = express();

app.use(cors());
app.use(express.json());

app.use('/families', familyRoutes);
app.use('/plaid', plaidRoutes);

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

export default app;