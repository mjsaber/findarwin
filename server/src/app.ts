import express from 'express';
import cors from 'cors';
import simpleFinRoutes from './routes/simplefin.route';
import accountRoutes from './routes/account.route';
import labelRoutes from './routes/label.route';
import transactionRoutes from './routes/transaction.route';
import syncRoutes from './routes/sync.route';
import analysisRoutes from './routes/analysis.route';
import earningsRoutes from './routes/earnings.route';
import propertyTransactionRoutes from './routes/property-transaction.route';
import dashboardRoutes from './routes/dashboard.route';
import holdingRoutes from './routes/holding.route';
import { optionalBearerAuth } from './middleware/auth';

const app = express();

app.use(cors());
app.use(express.json());
// No-op unless FINDARWIN_TOKEN is set (opt-in; needed once the CLI/MCP widen
// the surface beyond the local web client).
app.use(optionalBearerAuth);

app.use('/simplefin', simpleFinRoutes);
app.use('/accounts', accountRoutes);
app.use('/labels', labelRoutes);
app.use('/transactions', transactionRoutes);
app.use('/api/sync', syncRoutes);
app.use('/api/analysis', analysisRoutes);
app.use('/earnings', earningsRoutes);
app.use('/property-transactions', propertyTransactionRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/holdings', holdingRoutes);

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

export default app;