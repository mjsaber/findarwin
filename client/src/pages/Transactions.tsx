import { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import axios from 'axios';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import { API_URL } from '../config';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

interface Account {
  id: string;
  accountName: string;
  institutionName: string;
}

interface Transaction {
  id: string;
  accountId: string;
  accountName: string;
  institutionName: string;
  amount: number;
  description: string;
  postedAt: string;
}

interface TransactionSummary {
  totalExpenses: number;
  totalIncome: number;
  transactionCount: number;
}

interface TrendDataPoint {
  period: string;
  expenses: number;
  income: number;
  net: number;
  transactionCount: number;
}

type DatePreset = '7d' | '30d' | '90d' | 'all';
type GroupBy = 'day' | 'week' | 'month';

export default function Transactions() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [datePreset, setDatePreset] = useState<DatePreset>('30d');
  const [groupBy, setGroupBy] = useState<GroupBy>('day');

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [summary, setSummary] = useState<TransactionSummary | null>(null);
  const [trends, setTrends] = useState<TrendDataPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const [selectedPeriod, setSelectedPeriod] = useState<string | null>(null);
  const [periodTransactions, setPeriodTransactions] = useState<Transaction[] | null>(null);
  const [txTypeFilter, setTxTypeFilter] = useState<'all' | 'income' | 'spend'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const tableRef = useRef<HTMLDivElement>(null);
  const limit = 50;

  // Calculate date range from preset
  const dateRange = useMemo(() => {
    const endDate = new Date();
    let startDate: Date | null = null;

    switch (datePreset) {
      case '7d':
        startDate = new Date(endDate.getTime() - 7 * 24 * 60 * 60 * 1000);
        break;
      case '30d':
        startDate = new Date(endDate.getTime() - 30 * 24 * 60 * 60 * 1000);
        break;
      case '90d':
        startDate = new Date(endDate.getTime() - 90 * 24 * 60 * 60 * 1000);
        break;
      case 'all':
        startDate = null;
        break;
    }

    return { startDate, endDate };
  }, [datePreset]);

  // Fetch accounts
  useEffect(() => {
    axios
      .get(`${API_URL}/accounts`)
      .then((res) => {
        setAccounts(res.data);
      })
      .catch((err) => console.error('Failed to fetch accounts', err));
  }, []);

  // Fetch transactions when filters change
  useEffect(() => {
    fetchTransactions();
    fetchTrends();
  }, [selectedAccountIds, dateRange, groupBy]);

  const fetchTransactions = async (newOffset = 0) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedAccountIds.length > 0) {
        params.append('accountId', selectedAccountIds.join(','));
      }
      if (dateRange.startDate) {
        params.append('startDate', dateRange.startDate.toISOString());
      }
      params.append('endDate', dateRange.endDate.toISOString());
      params.append('limit', limit.toString());
      params.append('offset', newOffset.toString());

      const res = await axios.get(`${API_URL}/transactions?${params}`);

      if (newOffset === 0) {
        setTransactions(res.data.transactions);
      } else {
        setTransactions((prev) => [...prev, ...res.data.transactions]);
      }
      setSummary(res.data.summary);
      setTotal(res.data.pagination.total);
      setOffset(newOffset);
    } catch (err) {
      console.error('Failed to fetch transactions', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchTrends = async () => {
    try {
      const params = new URLSearchParams();
      if (selectedAccountIds.length > 0) {
        params.append('accountId', selectedAccountIds.join(','));
      }
      if (dateRange.startDate) {
        params.append('startDate', dateRange.startDate.toISOString());
      }
      params.append('endDate', dateRange.endDate.toISOString());
      params.append('groupBy', groupBy);

      const res = await axios.get(`${API_URL}/transactions/trends?${params}`);
      setTrends(res.data.trends);
    } catch (err) {
      console.error('Failed to fetch trends', err);
    }
  };

  // Fetch all transactions for the selected period from the API
  useEffect(() => {
    if (!selectedPeriod) {
      setPeriodTransactions(null);
      return;
    }

    const fetchPeriodTransactions = async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (selectedAccountIds.length > 0) {
          params.append('accountId', selectedAccountIds.join(','));
        }

        // Compute date range for the period using local time (matching server's getPeriodKey)
        const parts = selectedPeriod.split('-').map(Number);
        let periodStart: Date;
        let periodEnd: Date;

        if (groupBy === 'month') {
          periodStart = new Date(parts[0], parts[1] - 1, 1);
          periodEnd = new Date(parts[0], parts[1], 1); // first of next month
        } else if (groupBy === 'week') {
          periodStart = new Date(parts[0], parts[1] - 1, parts[2]);
          periodEnd = new Date(parts[0], parts[1] - 1, parts[2] + 7);
        } else {
          periodStart = new Date(parts[0], parts[1] - 1, parts[2]);
          periodEnd = new Date(parts[0], parts[1] - 1, parts[2] + 1);
        }

        params.append('startDate', periodStart.toISOString());
        params.append('endDate', periodEnd.toISOString());
        params.append('limit', '1000');
        params.append('offset', '0');

        const res = await axios.get(`${API_URL}/transactions?${params}`);
        setPeriodTransactions(res.data.transactions);
      } catch (err) {
        console.error('Failed to fetch period transactions', err);
      } finally {
        setLoading(false);
      }
    };

    fetchPeriodTransactions();
  }, [selectedPeriod, selectedAccountIds, groupBy]);

  const handleAccountToggle = (accountId: string) => {
    setSelectedAccountIds((prev) =>
      prev.includes(accountId)
        ? prev.filter((id) => id !== accountId)
        : [...prev, accountId]
    );
    setSearchQuery('');
    setOffset(0);
  };

  const handleSelectAll = () => {
    if (selectedAccountIds.length === accounts.length) {
      setSelectedAccountIds([]);
    } else {
      setSelectedAccountIds(accounts.map((a) => a.id));
    }
    setSearchQuery('');
    setOffset(0);
  };

  const loadMore = () => {
    fetchTransactions(offset + limit);
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(amount);
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  // Chart data
  const chartData = {
    labels: trends.map((t) => {
      if (groupBy === 'month') {
        const [year, month] = t.period.split('-');
        return new Date(parseInt(year), parseInt(month) - 1).toLocaleDateString(
          'en-US',
          { month: 'short', year: '2-digit' }
        );
      }
      const [y, m, d] = t.period.split('-').map(Number);
      return new Date(y, m - 1, d).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
      });
    }),
    datasets: [
      {
        label: 'Income',
        data: trends.map((t) => t.income),
        borderColor: '#2563EB',
        backgroundColor: 'rgba(37, 99, 235, 0.1)',
        fill: true,
        tension: 0.3,
      },
      {
        label: 'Expenses',
        data: trends.map((t) => Math.abs(t.expenses)),
        borderColor: '#F59E0B',
        backgroundColor: 'rgba(245, 158, 11, 0.1)',
        fill: true,
        tension: 0.3,
        borderDash: [5, 5],
      },
    ],
  };

  const handleChartClick = useCallback(
    (_event: any, elements: any[]) => {
      if (elements.length === 0) return;
      const index = elements[0].index;
      const datasetIndex = elements[0].datasetIndex;
      const period = trends[index]?.period;
      if (!period) return;

      setSearchQuery('');
      if (selectedPeriod === period) {
        setSelectedPeriod(null);
        setTxTypeFilter('all');
      } else {
        setSelectedPeriod(period);
        // datasetIndex 0 = Income, 1 = Expenses
        setTxTypeFilter(datasetIndex === 0 ? 'income' : 'spend');
        setTimeout(() => {
          tableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 0);
      }
    },
    [trends, selectedPeriod]
  );

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    onClick: handleChartClick,
    interaction: {
      mode: 'index' as const,
      intersect: false,
    },
    plugins: {
      legend: {
        position: 'top' as const,
      },
      tooltip: {
        callbacks: {
          label: (context: any) => {
            const value = context.raw as number;
            return `${context.dataset.label}: ${formatCurrency(value)}`;
          },
        },
      },
    },
    scales: {
      y: {
        beginAtZero: true,
        ticks: {
          callback: (value: any) =>
            new Intl.NumberFormat('en-US', {
              style: 'currency',
              currency: 'USD',
              notation: 'compact',
            }).format(value),
        },
      },
    },
  };

  const filteredTransactions = useMemo(() => {
    // Use period-fetched transactions when a period is selected, otherwise paginated list
    let filtered = selectedPeriod && periodTransactions ? periodTransactions : transactions;

    if (txTypeFilter === 'income') {
      filtered = filtered.filter((txn) => txn.amount >= 0);
    } else if (txTypeFilter === 'spend') {
      filtered = filtered.filter((txn) => txn.amount < 0);
    }

    if (txTypeFilter !== 'all') {
      filtered = [...filtered].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
    }

    if (searchQuery.trim()) {
      const query = searchQuery.trim().toLowerCase();
      filtered = filtered.filter((txn) =>
        txn.description.toLowerCase().includes(query) ||
        txn.accountName.toLowerCase().includes(query) ||
        formatCurrency(txn.amount).toLowerCase().includes(query)
      );
    }

    return filtered;
  }, [transactions, periodTransactions, selectedPeriod, txTypeFilter, searchQuery]);

  const baseTransactions = selectedPeriod && periodTransactions ? periodTransactions : transactions;
  const incomeCount = useMemo(
    () => baseTransactions.filter((t) => t.amount >= 0).length,
    [baseTransactions]
  );
  const spendCount = useMemo(
    () => baseTransactions.filter((t) => t.amount < 0).length,
    [baseTransactions]
  );

  return (
    <div className="p-4 space-y-6">
      <h2 className="text-2xl font-bold">Transactions</h2>

      {/* Filters */}
      <div className="bg-white p-4 rounded-lg shadow space-y-4">
        <div className="flex flex-wrap gap-4 items-center">
          {/* Account Filter */}
          <div className="flex-1 min-w-[200px]">
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Accounts
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={handleSelectAll}
                className={`px-3 py-1 rounded-full text-sm ${
                  selectedAccountIds.length === accounts.length ||
                  selectedAccountIds.length === 0
                    ? 'bg-indigo-600 text-white'
                    : 'bg-gray-200 text-gray-700'
                }`}
              >
                All
              </button>
              {accounts.map((acc) => (
                <button
                  key={acc.id}
                  onClick={() => handleAccountToggle(acc.id)}
                  className={`px-3 py-1 rounded-full text-sm ${
                    selectedAccountIds.includes(acc.id)
                      ? 'bg-indigo-600 text-white'
                      : 'bg-gray-200 text-gray-700'
                  }`}
                >
                  {acc.accountName}
                </button>
              ))}
            </div>
          </div>

          {/* Date Preset */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Date Range
            </label>
            <select
              value={datePreset}
              onChange={(e) => {
                setDatePreset(e.target.value as DatePreset);
                setSearchQuery('');
                setOffset(0);
              }}
              className="border rounded px-3 py-1.5 text-sm"
            >
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="90d">Last 90 days</option>
              <option value="all">All time</option>
            </select>
          </div>
        </div>
      </div>

      {/* Summary Cards */}
      {summary && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="text-gray-500 text-sm font-medium">Expenses</h3>
            <p className="text-3xl font-bold mt-2 text-amber-600">
              {formatCurrency(Math.abs(summary.totalExpenses))}
            </p>
          </div>
          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="text-gray-500 text-sm font-medium">Income</h3>
            <p className="text-3xl font-bold mt-2 text-blue-600">
              {formatCurrency(summary.totalIncome)}
            </p>
          </div>
          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="text-gray-500 text-sm font-medium">Net</h3>
            <p
              className={`text-3xl font-bold mt-2 ${
                summary.totalIncome + summary.totalExpenses >= 0
                  ? 'text-blue-600'
                  : 'text-amber-600'
              }`}
            >
              {formatCurrency(summary.totalIncome + summary.totalExpenses)}
            </p>
          </div>
        </div>
      )}

      {/* Trend Chart */}
      {trends.length > 0 && (
        <div className="bg-white p-6 rounded-lg shadow">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-lg font-medium">Spending Trend</h3>
            <div className="flex gap-2">
              {(['day', 'week', 'month'] as GroupBy[]).map((g) => (
                <button
                  key={g}
                  onClick={() => setGroupBy(g)}
                  className={`px-3 py-1 rounded text-sm ${
                    groupBy === g
                      ? 'bg-indigo-600 text-white'
                      : 'bg-gray-200 text-gray-700'
                  }`}
                >
                  {g.charAt(0).toUpperCase() + g.slice(1)}
                </button>
              ))}
            </div>
          </div>
          <div className="h-64">
            <Line data={chartData} options={chartOptions} />
          </div>
        </div>
      )}

      {/* Transaction List */}
      <div ref={tableRef} className="bg-white shadow rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-200">
          <div className="flex justify-between items-center gap-4">
            <h3 className="text-lg font-medium whitespace-nowrap">
              Transactions{' '}
              ({searchQuery.trim()
                ? `${filteredTransactions.length} of ${summary?.transactionCount || 0}`
                : summary?.transactionCount || 0})
            </h3>
            <div className="relative w-64">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search description, account, amount..."
                className="w-full border rounded px-3 py-1.5 text-sm pr-8"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 text-sm"
                  aria-label="Clear search"
                >
                  &times;
                </button>
              )}
            </div>
            <div className="flex gap-1">
              {([
                { key: 'all' as const, label: 'All', count: baseTransactions.length },
                { key: 'income' as const, label: 'Income', count: incomeCount },
                { key: 'spend' as const, label: 'Spend', count: spendCount },
              ]).map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setTxTypeFilter(tab.key)}
                  className={`px-3 py-1 rounded text-sm ${
                    txTypeFilter === tab.key
                      ? 'bg-indigo-600 text-white'
                      : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                  }`}
                >
                  {tab.label} ({tab.count})
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Period Filter Banner */}
        {selectedPeriod && (
          <div className="px-6 py-3 bg-indigo-50 border-b border-indigo-100 flex items-center justify-between">
            <span className="text-sm text-indigo-800">
              Showing transactions for:{' '}
              <strong>
                {groupBy === 'month'
                  ? (() => { const [y, m] = selectedPeriod.split('-').map(Number); return new Date(y, m - 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }); })()
                  : groupBy === 'week'
                  ? (() => { const [y, m, d] = selectedPeriod.split('-').map(Number); const start = new Date(y, m - 1, d); const end = new Date(y, m - 1, d + 6); return `${start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`; })()
                  : (() => { const [y, m, d] = selectedPeriod.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); })()}
              </strong>
            </span>
            <button
              onClick={() => setSelectedPeriod(null)}
              className="text-sm text-indigo-600 hover:text-indigo-800 font-medium"
            >
              Clear
            </button>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Date
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Description
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Account
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {filteredTransactions.map((txn) => (
                <tr key={txn.id}>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {formatDate(txn.postedAt)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                    {txn.description}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {txn.accountName}
                  </td>
                  <td
                    className={`px-6 py-4 whitespace-nowrap text-sm text-right font-mono ${
                      txn.amount >= 0 ? 'text-blue-600' : 'text-amber-600'
                    }`}
                  >
                    {formatCurrency(txn.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Load More */}
        {!selectedPeriod && transactions.length < total && (
          <div className="px-6 py-4 border-t border-gray-200">
            <button
              onClick={loadMore}
              disabled={loading}
              className="w-full py-2 px-4 bg-gray-100 text-gray-700 rounded hover:bg-gray-200 disabled:opacity-50"
            >
              {loading ? 'Loading...' : `Load More (${total - transactions.length} remaining)`}
            </button>
          </div>
        )}

        {/* Empty State */}
        {!loading && filteredTransactions.length === 0 && (
          <div className="px-6 py-12 text-center text-gray-500">
            {searchQuery.trim()
              ? `No transactions matching "${searchQuery.trim()}".`
              : selectedPeriod || txTypeFilter !== 'all'
              ? 'No transactions match the current filters.'
              : 'No transactions found. Try adjusting your filters or sync your accounts.'}
          </div>
        )}
      </div>
    </div>
  );
}
