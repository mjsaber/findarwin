import { useEffect, useState, useMemo } from 'react';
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

const API_URL = 'http://localhost:3001';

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

  const handleAccountToggle = (accountId: string) => {
    setSelectedAccountIds((prev) =>
      prev.includes(accountId)
        ? prev.filter((id) => id !== accountId)
        : [...prev, accountId]
    );
    setOffset(0);
  };

  const handleSelectAll = () => {
    if (selectedAccountIds.length === accounts.length) {
      setSelectedAccountIds([]);
    } else {
      setSelectedAccountIds(accounts.map((a) => a.id));
    }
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
      return new Date(t.period).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
      });
    }),
    datasets: [
      {
        label: 'Income',
        data: trends.map((t) => t.income),
        borderColor: '#10B981',
        backgroundColor: 'rgba(16, 185, 129, 0.1)',
        fill: true,
        tension: 0.3,
      },
      {
        label: 'Expenses',
        data: trends.map((t) => Math.abs(t.expenses)),
        borderColor: '#EF4444',
        backgroundColor: 'rgba(239, 68, 68, 0.1)',
        fill: true,
        tension: 0.3,
      },
    ],
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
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
            <p className="text-3xl font-bold mt-2 text-red-600">
              {formatCurrency(Math.abs(summary.totalExpenses))}
            </p>
          </div>
          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="text-gray-500 text-sm font-medium">Income</h3>
            <p className="text-3xl font-bold mt-2 text-green-600">
              {formatCurrency(summary.totalIncome)}
            </p>
          </div>
          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="text-gray-500 text-sm font-medium">Net</h3>
            <p
              className={`text-3xl font-bold mt-2 ${
                summary.totalIncome + summary.totalExpenses >= 0
                  ? 'text-green-600'
                  : 'text-red-600'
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
      <div className="bg-white shadow rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center">
          <h3 className="text-lg font-medium">
            Transactions ({summary?.transactionCount || 0})
          </h3>
        </div>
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
              {transactions.map((txn) => (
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
                      txn.amount >= 0 ? 'text-green-600' : 'text-red-600'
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
        {transactions.length < total && (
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
        {!loading && transactions.length === 0 && (
          <div className="px-6 py-12 text-center text-gray-500">
            No transactions found. Try adjusting your filters or sync your accounts.
          </div>
        )}
      </div>
    </div>
  );
}
