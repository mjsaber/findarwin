import express from 'express';
import cors from 'cors';
import simpleFinRoutes from './routes/simplefin.route';
import accountRoutes from './routes/account.route';
import labelRoutes from './routes/label.route';

const app = express();

app.use(cors());
app.use(express.json());

app.use('/simplefin', simpleFinRoutes);
app.use('/accounts', accountRoutes);
app.use('/labels', labelRoutes);

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

export default app;