import { z } from 'zod';
import { ApiClient } from '../api';

/** Strict YYYY-MM-DD (UTC) that also rejects impossible calendar dates. */
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD')
  .refine((s) => {
    const d = new Date(s + 'T00:00:00.000Z');
    return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, 'not a valid calendar date');

/**
 * A finance tool is a typed, read-only query over the Findarwin API. The same
 * registry backs both the CLI commands and `fin ask` (LLM tool-calling), and
 * will back an MCP adapter later — one query layer, three surfaces.
 */
export interface Tool<I = unknown, O = unknown> {
  name: string;
  description: string;
  input: z.ZodType<I>;
  /** Shape of the result, for honest provenance display ("N rows" vs scalar). */
  resultKind: 'rows' | 'scalar';
  /** Read-only tools are safe to auto-expose over MCP. Mutating tools (future)
   * must set this false and are not exposed without an explicit allowlist. */
  readOnly: boolean;
  run: (api: ApiClient, input: I) => Promise<O>;
}

// ---- get_networth ------------------------------------------------------------

const NetWorthInput = z.object({}).strict();

interface DashboardSummary {
  totalBalance: number;
  netWorth: number;
  syncedBalance: number;
  manualAssets: number;
  manualLiabilities: number;
  holdingsCount: number;
  oldestValuationAsOf: string | null;
  changeBasis: string;
  dayOverDay: { previousBalance: number; changeAmount: number; changePercent: number } | null;
  weekOverWeek: { previousBalance: number; changeAmount: number; changePercent: number } | null;
  timestamp: string;
}

export const getNetWorth: Tool<Record<string, never>, DashboardSummary> = {
  name: 'get_networth',
  description:
    'Net worth = synced account balances + manual assets − manual liabilities, plus the synced balance, manual asset/liability totals, and day/week change.',
  input: NetWorthInput,
  resultKind: 'scalar',
  readOnly: true,
  run: (api) => api.get<DashboardSummary>('/api/dashboard/summary'),
};

// ---- list_holdings -----------------------------------------------------------

export const listHoldings: Tool<Record<string, never>, unknown> = {
  name: 'list_holdings',
  description:
    "List manual balance-sheet holdings (assets and liabilities: house, car, cash, crypto, 529, mortgage, loans, ...) with each one's latest value and as-of date.",
  input: z.object({}).strict(),
  resultKind: 'rows',
  readOnly: true,
  run: (api) => api.get('/holdings'),
};

// ---- search_transactions -----------------------------------------------------

const TxInput = z
  .object({
    from: isoDate.optional().describe('inclusive start date YYYY-MM-DD (UTC)'),
    to: isoDate.optional().describe('inclusive end date YYYY-MM-DD (UTC)'),
    accountId: z.string().optional(),
    category: z.string().optional().describe('AI-assigned category, e.g. Groceries'),
    query: z.string().optional().describe('description LIKE search (case-insensitive; % and _ are wildcards)'),
    limit: z.number().int().positive().max(1000).optional(),
  })
  .strict();
type TxInputT = z.infer<typeof TxInput>;

interface TxRow {
  id: string;
  accountName: string | null;
  amount: number;
  description: string;
  postedAt: string;
  category?: string | null;
}
interface TxApiResponse {
  transactions: TxRow[];
  summary: { totalExpenses: number; totalIncome: number; transactionCount: number };
  pagination: { total: number; limit: number; offset: number };
}
interface TxResult {
  transactions: TxRow[];
  count: number;
  totalExpenses: number;
  totalIncome: number;
  net: number;
  filters: TxInputT;
}

const TX_DISPLAY_ROWS = 100;

export const searchTransactions: Tool<TxInputT, TxResult> = {
  name: 'search_transactions',
  description:
    'Search transactions by date range, account, category, and/or description (LIKE; % and _ are wildcards). Returns matching rows and income/expense totals computed over the FULL matching set.',
  input: TxInput,
  resultKind: 'rows',
  readOnly: true,
  run: async (api, input) => {
    // The server filters (incl. category/description) and aggregates the totals
    // over the full matching set, so we take one page of rows for display plus
    // the authoritative summary/count — no client-side paging or re-summing.
    const res = await api.get<TxApiResponse>('/transactions', {
      startDate: input.from,
      endDate: input.to,
      accountId: input.accountId,
      category: input.category,
      query: input.query,
      limit: input.limit ?? TX_DISPLAY_ROWS,
    });
    const totalIncome = res.summary.totalIncome;
    const totalExpenses = res.summary.totalExpenses;
    return {
      transactions: res.transactions,
      count: res.pagination.total,
      totalIncome,
      totalExpenses,
      net: totalIncome + totalExpenses,
      filters: input,
    };
  },
};

// ---- list_labels -------------------------------------------------------------

export const listLabels: Tool<Record<string, never>, unknown> = {
  name: 'list_labels',
  description: 'List account labels (groupings) and the accounts assigned to each.',
  input: z.object({}).strict(),
  resultKind: 'rows',
  readOnly: true,
  run: (api) => api.get('/labels'),
};

// ---- property_summary --------------------------------------------------------

const PropInput = z
  .object({
    from: isoDate.optional(),
    to: isoDate.optional(),
    property: z.string().optional(),
    party: z.string().optional(),
  })
  .strict();
type PropInputT = z.infer<typeof PropInput>;

interface PropApiResponse {
  transactions: unknown[];
  summary: { totalCashIn: number; totalCashOut: number; net: number };
  pagination: { total: number };
}

export const propertySummary: Tool<PropInputT, unknown> = {
  name: 'property_summary',
  description: 'Property (real-estate) cash-in/cash-out summary and rows for a date range, optionally by property or party.',
  input: PropInput,
  resultKind: 'rows',
  readOnly: true,
  run: async (api, input) => {
    const res = await api.get<PropApiResponse>('/property-transactions', {
      startDate: input.from,
      endDate: input.to,
      property: input.property,
      party: input.party,
      limit: 200,
    });
    return { summary: res.summary, count: res.pagination.total, rows: res.transactions, filters: input };
  },
};

// ---- recurring_income_summary ------------------------------------------------

export const recurringIncomeSummary: Tool<Record<string, never>, unknown> = {
  name: 'recurring_income_summary',
  description: 'List configured recurring income sources (salary etc.) with expected amounts and schedules.',
  input: z.object({}).strict(),
  resultKind: 'rows',
  readOnly: true,
  run: (api) => api.get('/earnings/recurring-income'),
};

// ---- registry ----------------------------------------------------------------

export const TOOLS: ReadonlyArray<Tool<any, any>> = Object.freeze([
  getNetWorth,
  searchTransactions,
  listHoldings,
  listLabels,
  propertySummary,
  recurringIncomeSummary,
]);

export function getTool(name: string): Tool<any, any> | undefined {
  return TOOLS.find((t) => t.name === name);
}
