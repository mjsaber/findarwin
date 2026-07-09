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
  dayOverDay: { previousBalance: number; changeAmount: number; changePercent: number } | null;
  weekOverWeek: { previousBalance: number; changeAmount: number; changePercent: number } | null;
  timestamp: string;
}

export const getNetWorth: Tool<Record<string, never>, DashboardSummary> = {
  name: 'get_networth',
  description: 'Current total net worth across all accounts, with day-over-day and week-over-week change.',
  input: NetWorthInput,
  resultKind: 'scalar',
  readOnly: true,
  run: (api) => api.get<DashboardSummary>('/api/dashboard/summary'),
};

// ---- search_transactions -----------------------------------------------------

const TxInput = z
  .object({
    from: isoDate.optional().describe('inclusive start date YYYY-MM-DD (UTC)'),
    to: isoDate.optional().describe('inclusive end date YYYY-MM-DD (UTC)'),
    accountId: z.string().optional(),
    category: z.string().optional().describe('AI-assigned category, e.g. Groceries'),
    query: z.string().optional().describe('case-insensitive substring of description'),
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
  truncated: boolean;
}

const TX_PAGE = 500;
const TX_MAX_ROWS = 20000; // safety cap for pathological ranges
const TX_DISPLAY_ROWS = 100;

export const searchTransactions: Tool<TxInputT, TxResult> = {
  name: 'search_transactions',
  description:
    'Search transactions by date range, account, category, and/or description substring. Returns matching rows and income/expense totals computed over the FULL matching set.',
  input: TxInput,
  resultKind: 'rows',
  readOnly: true,
  run: async (api, input) => {
    // Page through the FULL date/account-filtered set so category/description
    // filtering and the totals below are computed over everything, not just the
    // first page (a silent-undercount bug otherwise).
    const all: TxRow[] = [];
    let offset = 0;
    let total = Infinity;
    let truncated = false;
    while (all.length < total) {
      const res = await api.get<TxApiResponse>('/transactions', {
        startDate: input.from,
        endDate: input.to,
        accountId: input.accountId,
        limit: TX_PAGE,
        offset,
      });
      total = res.pagination?.total ?? res.transactions.length;
      if (res.transactions.length === 0) break;
      all.push(...res.transactions);
      offset += res.transactions.length;
      if (all.length >= TX_MAX_ROWS) {
        truncated = all.length < total; // only truncated if more remain
        break;
      }
    }

    let rows = all;
    if (input.category) {
      const c = input.category.toLowerCase();
      rows = rows.filter((t) => (t.category ?? '').toLowerCase() === c);
    }
    if (input.query) {
      const q = input.query.toLowerCase();
      rows = rows.filter((t) => t.description.toLowerCase().includes(q));
    }

    // Totals over the full filtered set; row list is capped for display/LLM.
    const totalExpenses = rows.filter((t) => t.amount < 0).reduce((s, t) => s + t.amount, 0);
    const totalIncome = rows.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
    const displayLimit = input.limit ?? TX_DISPLAY_ROWS;
    return {
      transactions: rows.slice(0, displayLimit),
      count: rows.length,
      totalExpenses,
      totalIncome,
      net: totalIncome + totalExpenses,
      filters: input,
      truncated,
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
  listLabels,
  propertySummary,
  recurringIncomeSummary,
]);

export function getTool(name: string): Tool<any, any> | undefined {
  return TOOLS.find((t) => t.name === name);
}
