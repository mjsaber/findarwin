import { useState, useEffect } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
} from 'chart.js';
import { Pie, Bar } from 'react-chartjs-2';
import axios from 'axios';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  Title,
  Tooltip,
  Legend
);

const API_URL = 'http://localhost:3001';

type Tab = 'categories' | 'recurring' | 'suspicious';
type DatePreset = '1d' | '7d' | '30d' | '90d' | '1y' | 'all';

interface Label {
  id: string;
  name: string;
}

// ============ Type Definitions ============

interface CategorySummary {
  category: string;
  count: number;
  total: number;
}

interface CategorizedTransaction {
  id: string;
  description: string;
  amount: number;
  postedAt: string;
  accountName: string;
  category: string;
  confidence: number;
}

interface CategorizeResponse {
  transactions: CategorizedTransaction[];
  summary: {
    byCategory: CategorySummary[];
    uncategorized: number;
  };
}

interface RecurringPattern {
  id: string;
  merchantPattern: string;
  frequency: string;
  averageAmount: number;
  lastDate: string;
  nextExpected: string;
  occurrences: number;
  transactions: {
    id: string;
    description: string;
    amount: number;
    postedAt: string;
    accountName?: string;
  }[];
  confidence: number;
  source?: 'ai' | 'rules';
}

interface RecurringResponse {
  recurring: RecurringPattern[];
  summary: {
    totalRecurring: number;
    monthlyTotal: number;
    yearlyProjected: number;
  };
}

interface SuspiciousReason {
  type: string;
  severity: 'high' | 'medium' | 'low';
  description: string;
}

interface SuspiciousTransaction {
  transaction: {
    id: string;
    description: string;
    amount: number;
    postedAt: string;
    accountName: string;
  };
  reasons: SuspiciousReason[];
  confidence: number;
}

interface SuspiciousResponse {
  suspicious: SuspiciousTransaction[];
  summary: {
    highSeverity: number;
    mediumSeverity: number;
    lowSeverity: number;
  };
}

// ============ Helper Functions ============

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

// Category colors for charts
const CATEGORY_COLORS: Record<string, string> = {
  Groceries: '#10B981',
  Dining: '#F59E0B',
  Transportation: '#3B82F6',
  Utilities: '#6366F1',
  Entertainment: '#EC4899',
  Shopping: '#8B5CF6',
  Healthcare: '#EF4444',
  Travel: '#14B8A6',
  Income: '#22C55E',
  Transfer: '#94A3B8',
  Investment: '#0EA5E9',
  Other: '#6B7280',
};

// ============ Main Component ============

// Date preset configurations
const DATE_PRESETS: { key: DatePreset; label: string; days: number | null }[] = [
  { key: '1d', label: '1D', days: 1 },
  { key: '7d', label: '7D', days: 7 },
  { key: '30d', label: '30D', days: 30 },
  { key: '90d', label: '90D', days: 90 },
  { key: '1y', label: '1Y', days: 365 },
  { key: 'all', label: 'All', days: null },
];

function getDateRange(preset: DatePreset): { startDate: string | null; endDate: string } {
  const endDate = new Date().toISOString();
  const presetConfig = DATE_PRESETS.find((p) => p.key === preset);

  if (!presetConfig?.days) {
    return { startDate: null, endDate };
  }

  const startDate = new Date();
  startDate.setDate(startDate.getDate() - presetConfig.days);
  return { startDate: startDate.toISOString(), endDate };
}

export default function Analysis() {
  const [activeTab, setActiveTab] = useState<Tab>('categories');

  // Filter state
  const [labels, setLabels] = useState<Label[]>([]);
  const [selectedLabelIds, setSelectedLabelIds] = useState<string[]>([]);
  const [datePreset, setDatePreset] = useState<DatePreset>('30d');

  // Categories state
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const [categoriesData, setCategoriesData] = useState<CategorizeResponse | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  // Recurring state
  const [recurringLoading, setRecurringLoading] = useState(false);
  const [recurringData, setRecurringData] = useState<RecurringResponse | null>(null);
  const [expandedRecurring, setExpandedRecurring] = useState<string | null>(null);

  // Suspicious state
  const [suspiciousLoading, setSuspiciousLoading] = useState(false);
  const [suspiciousData, setSuspiciousData] = useState<SuspiciousResponse | null>(null);

  // Fetch labels on mount
  useEffect(() => {
    const fetchLabels = async () => {
      try {
        const res = await axios.get(`${API_URL}/labels`);
        const fetchedLabels = res.data;
        setLabels(fetchedLabels);

        // Initialize selection: only "credit" label by default (case-insensitive)
        const initialSelection = fetchedLabels
          .filter((l: Label) => l.name.toLowerCase() === 'credit')
          .map((l: Label) => l.id);
        setSelectedLabelIds(initialSelection);
      } catch (err) {
        console.error('Failed to fetch labels', err);
      }
    };

    fetchLabels();
  }, []);

  // Label toggle handlers
  const handleLabelToggle = (labelId: string) => {
    setSelectedLabelIds((prev) =>
      prev.includes(labelId)
        ? prev.filter((id) => id !== labelId)
        : [...prev, labelId]
    );
  };

  const handleSelectAll = () => {
    setSelectedLabelIds(labels.map((l) => l.id));
  };

  const handleClearAll = () => {
    setSelectedLabelIds([]);
  };

  // Build filter payload for API calls
  const getFilterPayload = () => {
    const { startDate, endDate } = getDateRange(datePreset);
    return {
      labelIds: selectedLabelIds.length > 0 ? selectedLabelIds : undefined,
      startDate: startDate || undefined,
      endDate,
    };
  };

  // ============ API Calls ============

  const analyzeCategories = async () => {
    setCategoriesLoading(true);
    try {
      const res = await axios.post(`${API_URL}/api/analysis/categorize`, getFilterPayload());
      setCategoriesData(res.data);
      setSelectedCategory(null);
    } catch (err) {
      console.error('Failed to analyze categories', err);
    } finally {
      setCategoriesLoading(false);
    }
  };

  const detectRecurring = async () => {
    setRecurringLoading(true);
    try {
      const res = await axios.post(`${API_URL}/api/analysis/detect-recurring`, getFilterPayload());
      setRecurringData(res.data);
    } catch (err) {
      console.error('Failed to detect recurring', err);
    } finally {
      setRecurringLoading(false);
    }
  };

  const detectSuspicious = async () => {
    setSuspiciousLoading(true);
    try {
      const res = await axios.post(`${API_URL}/api/analysis/detect-suspicious`, getFilterPayload());
      setSuspiciousData(res.data);
    } catch (err) {
      console.error('Failed to detect suspicious', err);
    } finally {
      setSuspiciousLoading(false);
    }
  };

  // ============ Chart Data ============

  const pieChartData = categoriesData
    ? {
        labels: categoriesData.summary.byCategory.map((c) => c.category),
        datasets: [
          {
            data: categoriesData.summary.byCategory.map((c) => Math.abs(c.total)),
            backgroundColor: categoriesData.summary.byCategory.map(
              (c) => CATEGORY_COLORS[c.category] || '#6B7280'
            ),
            borderWidth: 1,
          },
        ],
      }
    : null;

  const barChartData = categoriesData
    ? {
        labels: categoriesData.summary.byCategory.map((c) => c.category),
        datasets: [
          {
            label: 'Amount',
            data: categoriesData.summary.byCategory.map((c) => Math.abs(c.total)),
            backgroundColor: categoriesData.summary.byCategory.map(
              (c) => CATEGORY_COLORS[c.category] || '#6B7280'
            ),
          },
        ],
      }
    : null;

  // ============ Tab Content ============

  const renderCategoriesTab = () => (
    <div className="space-y-6">
      {/* Analyze Button */}
      <div className="flex justify-between items-center">
        <p className="text-gray-600">
          Analyze your transactions to see spending by category.
        </p>
        <button
          onClick={analyzeCategories}
          disabled={categoriesLoading}
          className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50"
        >
          {categoriesLoading ? 'Analyzing...' : 'Analyze Transactions'}
        </button>
      </div>

      {categoriesData && (
        <>
          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white p-6 rounded-lg shadow">
              <h3 className="text-lg font-medium mb-4">Spending Distribution</h3>
              <div className="h-64">
                {pieChartData && <Pie data={pieChartData} options={{ maintainAspectRatio: false }} />}
              </div>
            </div>
            <div className="bg-white p-6 rounded-lg shadow">
              <h3 className="text-lg font-medium mb-4">By Category</h3>
              <div className="h-64">
                {barChartData && (
                  <Bar
                    data={barChartData}
                    options={{
                      maintainAspectRatio: false,
                      plugins: { legend: { display: false } },
                      scales: {
                        y: {
                          ticks: {
                            callback: (value) => formatCurrency(value as number),
                          },
                        },
                      },
                    }}
                  />
                )}
              </div>
            </div>
          </div>

          {/* Category Table */}
          <div className="bg-white shadow rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-200">
              <h3 className="text-lg font-medium">Category Breakdown</h3>
            </div>
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                    Category
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                    Count
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                    Total
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                    % of Spending
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {categoriesData.summary.byCategory.map((cat) => {
                  const totalSpending = categoriesData.summary.byCategory
                    .filter((c) => c.total < 0)
                    .reduce((sum, c) => sum + Math.abs(c.total), 0);
                  const percentage =
                    cat.total < 0 ? ((Math.abs(cat.total) / totalSpending) * 100).toFixed(1) : '-';

                  return (
                    <tr
                      key={cat.category}
                      className={`cursor-pointer hover:bg-gray-50 ${
                        selectedCategory === cat.category ? 'bg-indigo-50' : ''
                      }`}
                      onClick={() =>
                        setSelectedCategory(selectedCategory === cat.category ? null : cat.category)
                      }
                    >
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center">
                          <div
                            className="w-3 h-3 rounded-full mr-3"
                            style={{ backgroundColor: CATEGORY_COLORS[cat.category] || '#6B7280' }}
                          />
                          <span className="font-medium">{cat.category}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right text-gray-500">
                        {cat.count}
                      </td>
                      <td
                        className={`px-6 py-4 whitespace-nowrap text-right font-mono ${
                          cat.total >= 0 ? 'text-green-600' : 'text-red-600'
                        }`}
                      >
                        {formatCurrency(cat.total)}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right text-gray-500">
                        {percentage}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Transactions for selected category */}
          {selectedCategory && (
            <div className="bg-white shadow rounded-lg overflow-hidden">
              <div className="px-6 py-4 border-b border-gray-200">
                <h3 className="text-lg font-medium">{selectedCategory} Transactions</h3>
              </div>
              <div className="max-h-96 overflow-y-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50 sticky top-0">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                        Date
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                        Description
                      </th>
                      <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                        Amount
                      </th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {categoriesData.transactions
                      .filter((t) => t.category === selectedCategory)
                      .map((txn) => (
                        <tr key={txn.id}>
                          <td className="px-6 py-3 whitespace-nowrap text-sm text-gray-500">
                            {formatDate(txn.postedAt)}
                          </td>
                          <td className="px-6 py-3 text-sm text-gray-900 truncate max-w-xs">
                            {txn.description}
                          </td>
                          <td
                            className={`px-6 py-3 whitespace-nowrap text-sm text-right font-mono ${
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
            </div>
          )}
        </>
      )}
    </div>
  );

  const renderRecurringTab = () => (
    <div className="space-y-6">
      {/* Detect Button */}
      <div className="flex justify-between items-center">
        <p className="text-gray-600">
          Detect recurring payments like subscriptions and bills.
        </p>
        <button
          onClick={detectRecurring}
          disabled={recurringLoading}
          className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50"
        >
          {recurringLoading ? 'Detecting...' : 'Detect Recurring'}
        </button>
      </div>

      {recurringData && (
        <>
          {/* Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white p-6 rounded-lg shadow">
              <h3 className="text-gray-500 text-sm font-medium">Subscriptions</h3>
              <p className="text-3xl font-bold mt-2">{recurringData.summary.totalRecurring}</p>
            </div>
            <div className="bg-white p-6 rounded-lg shadow">
              <h3 className="text-gray-500 text-sm font-medium">Monthly Cost</h3>
              <p className="text-3xl font-bold mt-2 text-red-600">
                {formatCurrency(Math.abs(recurringData.summary.monthlyTotal))}
              </p>
            </div>
            <div className="bg-white p-6 rounded-lg shadow">
              <h3 className="text-gray-500 text-sm font-medium">Yearly Projected</h3>
              <p className="text-3xl font-bold mt-2 text-red-600">
                {formatCurrency(Math.abs(recurringData.summary.yearlyProjected))}
              </p>
            </div>
          </div>

          {/* Recurring List */}
          <div className="bg-white shadow rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-200">
              <h3 className="text-lg font-medium">Detected Subscriptions</h3>
            </div>
            <div className="divide-y divide-gray-200">
              {recurringData.recurring.map((item) => (
                <div key={item.id} className="px-6 py-4">
                  <div
                    className="flex justify-between items-center cursor-pointer"
                    onClick={() =>
                      setExpandedRecurring(expandedRecurring === item.id ? null : item.id)
                    }
                  >
                    <div className="flex items-center">
                      <span className="text-2xl mr-3">🔄</span>
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="font-medium">{item.merchantPattern}</p>
                          <span
                            className={`text-xs px-1.5 py-0.5 rounded ${
                              item.source === 'ai'
                                ? 'bg-purple-100 text-purple-700'
                                : 'bg-gray-100 text-gray-600'
                            }`}
                          >
                            {item.source === 'ai' ? 'AI' : 'Rules'}
                          </span>
                        </div>
                        <p className="text-sm text-gray-500">
                          {item.frequency.charAt(0).toUpperCase() + item.frequency.slice(1)} •{' '}
                          {item.occurrences} occurrence{item.occurrences !== 1 ? 's' : ''}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-mono font-medium text-red-600">
                        {formatCurrency(item.averageAmount)}
                      </p>
                      <p className="text-sm text-gray-500">Next: {formatDate(item.nextExpected)}</p>
                    </div>
                  </div>

                  {/* Expanded transaction history */}
                  {expandedRecurring === item.id && (
                    <div className="mt-4 pl-11">
                      <p className="text-sm font-medium text-gray-700 mb-2">Transaction Details:</p>
                      <div className="space-y-3">
                        {item.transactions.map((txn) => (
                          <div key={txn.id} className="bg-gray-50 p-3 rounded-lg text-sm">
                            <div className="flex justify-between items-start mb-1">
                              <span className="text-gray-500">{formatDate(txn.postedAt)}</span>
                              <span className="font-mono font-medium text-red-600">
                                {formatCurrency(txn.amount)}
                              </span>
                            </div>
                            <p className="text-gray-900 break-words">{txn.description}</p>
                            {txn.accountName && (
                              <p className="text-xs text-gray-500 mt-1">{txn.accountName}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {recurringData.recurring.length === 0 && (
                <div className="px-6 py-12 text-center text-gray-500">
                  No recurring payments detected.
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );

  const renderSuspiciousTab = () => (
    <div className="space-y-6">
      {/* Scan Button */}
      <div className="flex justify-between items-center">
        <p className="text-gray-600">
          Scan for unusual or potentially suspicious transactions.
        </p>
        <button
          onClick={detectSuspicious}
          disabled={suspiciousLoading}
          className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50"
        >
          {suspiciousLoading ? 'Scanning...' : 'Scan for Suspicious'}
        </button>
      </div>

      {suspiciousData && (
        <>
          {/* Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white p-6 rounded-lg shadow border-l-4 border-red-500">
              <h3 className="text-gray-500 text-sm font-medium">High Severity</h3>
              <p className="text-3xl font-bold mt-2 text-red-600">
                {suspiciousData.summary.highSeverity}
              </p>
            </div>
            <div className="bg-white p-6 rounded-lg shadow border-l-4 border-yellow-500">
              <h3 className="text-gray-500 text-sm font-medium">Medium Severity</h3>
              <p className="text-3xl font-bold mt-2 text-yellow-600">
                {suspiciousData.summary.mediumSeverity}
              </p>
            </div>
            <div className="bg-white p-6 rounded-lg shadow border-l-4 border-green-500">
              <h3 className="text-gray-500 text-sm font-medium">Low Severity</h3>
              <p className="text-3xl font-bold mt-2 text-green-600">
                {suspiciousData.summary.lowSeverity}
              </p>
            </div>
          </div>

          {/* Suspicious List */}
          <div className="bg-white shadow rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-200">
              <h3 className="text-lg font-medium">Flagged Transactions</h3>
            </div>
            <div className="divide-y divide-gray-200">
              {suspiciousData.suspicious.map((item) => {
                const highestSeverity = item.reasons.some((r) => r.severity === 'high')
                  ? 'high'
                  : item.reasons.some((r) => r.severity === 'medium')
                  ? 'medium'
                  : 'low';

                const severityConfig = {
                  high: { color: 'text-red-600', bg: 'bg-red-100', label: '🔴 HIGH' },
                  medium: { color: 'text-yellow-600', bg: 'bg-yellow-100', label: '🟡 MED' },
                  low: { color: 'text-green-600', bg: 'bg-green-100', label: '🟢 LOW' },
                };

                const config = severityConfig[highestSeverity];

                return (
                  <div key={item.transaction.id} className="px-6 py-4">
                    <div className="flex justify-between items-start">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <span
                            className={`text-xs font-bold px-2 py-1 rounded ${config.bg} ${config.color}`}
                          >
                            {config.label}
                          </span>
                          <span className="text-sm text-gray-500">
                            {formatDate(item.transaction.postedAt)}
                          </span>
                        </div>
                        <p className="font-medium truncate max-w-md">
                          {item.transaction.description}
                        </p>
                        <p className="text-sm text-gray-500">{item.transaction.accountName}</p>

                        {/* Reasons */}
                        <div className="mt-2 space-y-1">
                          {item.reasons.map((reason, idx) => (
                            <div key={idx} className="flex items-start text-sm">
                              <span className="text-yellow-500 mr-2">⚠️</span>
                              <span className="text-gray-600">{reason.description}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="text-right ml-4">
                        <p className="font-mono font-medium text-red-600">
                          {formatCurrency(item.transaction.amount)}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}

              {suspiciousData.suspicious.length === 0 && (
                <div className="px-6 py-12 text-center text-gray-500">
                  No suspicious transactions detected. 🎉
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );

  // ============ Main Render ============

  return (
    <div className="p-4 space-y-6">
      <h2 className="text-2xl font-bold">Analysis</h2>

      {/* Filters Section */}
      <div className="bg-white p-4 rounded-lg shadow space-y-4">
        {/* Label Selector */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium text-gray-700">Labels</span>
            <div className="flex gap-2">
              <button
                onClick={handleSelectAll}
                className="text-xs text-indigo-600 hover:text-indigo-800"
              >
                Select All
              </button>
              <span className="text-gray-300">|</span>
              <button
                onClick={handleClearAll}
                className="text-xs text-indigo-600 hover:text-indigo-800"
              >
                Clear
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {labels.map((label) => (
              <button
                key={label.id}
                onClick={() => handleLabelToggle(label.id)}
                className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
                  selectedLabelIds.includes(label.id)
                    ? 'bg-indigo-600 text-white'
                    : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                }`}
              >
                {label.name}
              </button>
            ))}
            {labels.length === 0 && (
              <span className="text-sm text-gray-500">No labels found</span>
            )}
          </div>
        </div>

        {/* Date Range Selector */}
        <div>
          <span className="text-sm font-medium text-gray-700 block mb-2">Date Range</span>
          <div className="flex gap-2">
            {DATE_PRESETS.map((preset) => (
              <button
                key={preset.key}
                onClick={() => setDatePreset(preset.key)}
                className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                  datePreset === preset.key
                    ? 'bg-indigo-600 text-white'
                    : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Filter Summary */}
        <div className="text-xs text-gray-500">
          {selectedLabelIds.length === 0
            ? 'All accounts'
            : `${selectedLabelIds.length} label${selectedLabelIds.length !== 1 ? 's' : ''} selected`}
          {' • '}
          {datePreset === 'all' ? 'All time' : `Last ${DATE_PRESETS.find((p) => p.key === datePreset)?.label}`}
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-gray-200">
        <nav className="-mb-px flex space-x-8">
          {[
            { id: 'categories' as Tab, label: 'Categories' },
            { id: 'recurring' as Tab, label: 'Recurring' },
            { id: 'suspicious' as Tab, label: 'Suspicious' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`py-4 px-1 border-b-2 font-medium text-sm ${
                activeTab === tab.id
                  ? 'border-indigo-500 text-indigo-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab Content */}
      <div>
        {activeTab === 'categories' && renderCategoriesTab()}
        {activeTab === 'recurring' && renderRecurringTab()}
        {activeTab === 'suspicious' && renderSuspiciousTab()}
      </div>
    </div>
  );
}
