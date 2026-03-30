import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import Transactions from './Transactions';

// Mock chart.js — component registers chart types on import
vi.mock('chart.js', () => ({
  Chart: { register: vi.fn() },
  CategoryScale: vi.fn(),
  LinearScale: vi.fn(),
  PointElement: vi.fn(),
  LineElement: vi.fn(),
  Title: vi.fn(),
  Tooltip: vi.fn(),
  Legend: vi.fn(),
  Filler: vi.fn(),
}));

vi.mock('react-chartjs-2', () => ({
  Line: () => <div data-testid="mock-chart">Chart</div>,
}));

// Mock axios
vi.mock('axios', () => {
  const mockTransactions = [
    {
      id: '1',
      accountId: 'acc1',
      accountName: 'Chase Checking',
      institutionName: 'Chase',
      amount: -45.99,
      description: 'Costco Wholesale',
      postedAt: '2026-03-15T00:00:00.000Z',
    },
    {
      id: '2',
      accountId: 'acc1',
      accountName: 'Chase Checking',
      institutionName: 'Chase',
      amount: 3500.0,
      description: 'Payroll Direct Deposit',
      postedAt: '2026-03-14T00:00:00.000Z',
    },
    {
      id: '3',
      accountId: 'acc2',
      accountName: 'Fidelity 401k',
      institutionName: 'Fidelity',
      amount: -12.5,
      description: 'Netflix Subscription',
      postedAt: '2026-03-13T00:00:00.000Z',
    },
  ];

  return {
    default: {
      get: vi.fn((url: string) => {
        if (url.includes('/accounts')) {
          return Promise.resolve({
            data: [
              { id: 'acc1', accountName: 'Chase Checking', institutionName: 'Chase' },
              { id: 'acc2', accountName: 'Fidelity 401k', institutionName: 'Fidelity' },
            ],
          });
        }
        if (url.includes('/transactions/trends')) {
          return Promise.resolve({ data: { trends: [] } });
        }
        if (url.includes('/transactions')) {
          return Promise.resolve({
            data: {
              transactions: mockTransactions,
              summary: { totalExpenses: -58.49, totalIncome: 3500.0, transactionCount: 3 },
              pagination: { total: 3, limit: 50, offset: 0 },
            },
          });
        }
        return Promise.resolve({ data: {} });
      }),
    },
  };
});

function renderTransactions() {
  return render(
    <MemoryRouter>
      <Transactions />
    </MemoryRouter>
  );
}

async function waitForTransactionsToLoad() {
  // Wait for the transaction descriptions to appear
  await screen.findByText('Costco Wholesale');
}

describe('Transaction Search', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders a search input with correct placeholder', async () => {
    renderTransactions();
    await waitForTransactionsToLoad();

    const searchInput = screen.getByPlaceholderText('Search description, account, amount...');
    expect(searchInput).toBeInTheDocument();
  });

  it('filters transactions by description', async () => {
    const user = userEvent.setup();
    renderTransactions();
    await waitForTransactionsToLoad();

    const searchInput = screen.getByPlaceholderText('Search description, account, amount...');
    await user.type(searchInput, 'Costco');

    expect(screen.getByText('Costco Wholesale')).toBeInTheDocument();
    expect(screen.queryByText('Payroll Direct Deposit')).not.toBeInTheDocument();
    expect(screen.queryByText('Netflix Subscription')).not.toBeInTheDocument();
  });

  it('filters transactions by account name', async () => {
    const user = userEvent.setup();
    renderTransactions();
    await waitForTransactionsToLoad();

    const searchInput = screen.getByPlaceholderText('Search description, account, amount...');
    await user.type(searchInput, 'Fidelity');

    expect(screen.getByText('Netflix Subscription')).toBeInTheDocument();
    expect(screen.queryByText('Costco Wholesale')).not.toBeInTheDocument();
    expect(screen.queryByText('Payroll Direct Deposit')).not.toBeInTheDocument();
  });

  it('filters transactions by amount', async () => {
    const user = userEvent.setup();
    renderTransactions();
    await waitForTransactionsToLoad();

    const searchInput = screen.getByPlaceholderText('Search description, account, amount...');
    await user.type(searchInput, '3,500');

    expect(screen.getByText('Payroll Direct Deposit')).toBeInTheDocument();
    expect(screen.queryByText('Costco Wholesale')).not.toBeInTheDocument();
  });

  it('is case-insensitive', async () => {
    const user = userEvent.setup();
    renderTransactions();
    await waitForTransactionsToLoad();

    const searchInput = screen.getByPlaceholderText('Search description, account, amount...');
    await user.type(searchInput, 'costco');

    expect(screen.getByText('Costco Wholesale')).toBeInTheDocument();
  });

  it('shows clear button when search has text and clears on click', async () => {
    const user = userEvent.setup();
    renderTransactions();
    await waitForTransactionsToLoad();

    // No clear button initially
    expect(screen.queryByLabelText('Clear search')).not.toBeInTheDocument();

    const searchInput = screen.getByPlaceholderText('Search description, account, amount...');
    await user.type(searchInput, 'Costco');

    // Clear button appears
    const clearButton = screen.getByLabelText('Clear search');
    expect(clearButton).toBeInTheDocument();

    // Click clear — all transactions visible again
    await user.click(clearButton);
    expect(screen.getByText('Costco Wholesale')).toBeInTheDocument();
    expect(screen.getByText('Payroll Direct Deposit')).toBeInTheDocument();
    expect(screen.getByText('Netflix Subscription')).toBeInTheDocument();
    expect((searchInput as HTMLInputElement).value).toBe('');
  });

  it('shows "X of Y" count when search is active', async () => {
    const user = userEvent.setup();
    renderTransactions();
    await waitForTransactionsToLoad();

    const searchInput = screen.getByPlaceholderText('Search description, account, amount...');
    await user.type(searchInput, 'Costco');

    // Should show filtered count
    expect(screen.getByText(/1 of 3/)).toBeInTheDocument();
  });

  it('shows search-specific empty state when no results match', async () => {
    const user = userEvent.setup();
    renderTransactions();
    await waitForTransactionsToLoad();

    const searchInput = screen.getByPlaceholderText('Search description, account, amount...');
    await user.type(searchInput, 'xyznonexistent');

    expect(screen.getByText(/No transactions matching "xyznonexistent"/)).toBeInTheDocument();
  });
});
