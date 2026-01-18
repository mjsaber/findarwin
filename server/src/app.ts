import express from 'express';
import cors from 'cors';
import familyRoutes from './routes/family.route';
import simpleFinRoutes from './routes/simplefin.route';
import accountRoutes from './routes/account.route';

const app = express();

app.use(cors());
app.use(express.json());

app.use('/families', familyRoutes);
app.use('/simplefin', simpleFinRoutes);
app.use('/accounts', accountRoutes);

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

export default app;