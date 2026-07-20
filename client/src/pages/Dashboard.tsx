import { useEffect, useState, useMemo } from 'react';
import axios from 'axios';
import { Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, Title, Tooltip, Legend, Filler } from 'chart.js';
import LabelTrendChart from '../components/LabelTrendChart';
import { API_URL } from '../config';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Title, Tooltip, Legend, Filler);

interface Label {
  id: string;
  name: string;
}

interface Account {
  id: string;
  accountName: string;
  institutionName: string;
  balance: number;
  currency: string;
  type: string;
  labelId: string | null;
  label?: {
    id: string;
    name: string;
  };
}

interface HistoryEntry {
  timestamp: string;
  totalBalance: number;
}

interface NetWorthSummary {
  netWorth: number;
  syncedBalance: number;
  manualAssets: number;
  manualLiabilities: number;
}

export default function Dashboard() {
  const [labels, setLabels] = useState<Label[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selectedLabelIds, setSelectedLabelIds] = useState<string[]>([]);
  const [groupedHistory, setGroupedHistory] = useState<HistoryEntry[]>([]);
  const [isInitialized, setIsInitialized] = useState(false);
  const [summary, setSummary] = useState<NetWorthSummary | null>(null);

  // Fetch labels and accounts on mount
  useEffect(() => {
    const fetchData = async () => {
      try {
        const [labelsRes, accountsRes] = await Promise.all([
          axios.get(`${API_URL}/labels`),
          axios.get(`${API_URL}/accounts`),
        ]);

        const fetchedLabels = labelsRes.data;
        setLabels(fetchedLabels);
        setAccounts(accountsRes.data);

        // Net-worth summary is a display enhancement — if the endpoint is
        // unavailable, the card is hidden but the dashboard still loads.
        axios
          .get(`${API_URL}/api/dashboard/summary`)
          .then((res) => setSummary(res.data))
          .catch((err) => console.error('Failed to fetch net worth summary', err));

        // Initialize selection: all labels except "mortgage" (case-insensitive)
        const initialSelection = fetchedLabels
          .filter((l: Label) => l.name.toLowerCase() !== 'mortgage')
          .map((l: Label) => l.id);
        setSelectedLabelIds(initialSelection);
        setIsInitialized(true);
      } catch (err) {
        console.error('Failed to fetch data', err);
      }
    };

    fetchData();
  }, []);

  // Fetch grouped history when selection changes
  useEffect(() => {
    if (!isInitialized || selectedLabelIds.length === 0) {
      setGroupedHistory([]);
      return;
    }

    const fetchGroupedHistory = async () => {
      try {
        const res = await axios.post(`${API_URL}/labels/history/grouped`, {
          labelIds: selectedLabelIds,
        });
        setGroupedHistory(res.data.history);
      } catch (err) {
        console.error('Failed to fetch grouped history', err);
      }
    };

    fetchGroupedHistory();
  }, [selectedLabelIds, isInitialized]);

  // Filter accounts based on selected labels
  const filteredAccounts = useMemo(() => {
    return accounts.filter((acc) => acc.labelId && selectedLabelIds.includes(acc.labelId));
  }, [accounts, selectedLabelIds]);

  // Calculate totals for filtered accounts
  const totalBalance = useMemo(() => {
    return filteredAccounts.reduce((sum, acc) => sum + (acc.balance || 0), 0);
  }, [filteredAccounts]);

  // Toggle label selection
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

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(amount);
  };

  return (
    <div className="p-4 space-y-6">
      <h2 className="text-2xl font-bold mb-4">Dashboard</h2>

      {/* Label Selector */}
      <div className="bg-white p-4 rounded-lg shadow">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-medium text-gray-700">Filter by Labels</h3>
          <div className="flex gap-2">
            <button
              onClick={handleSelectAll}
              className="px-3 py-1 text-xs font-medium text-indigo-600 hover:text-indigo-800"
            >
              Select All
            </button>
            <button
              onClick={handleClearAll}
              className="px-3 py-1 text-xs font-medium text-gray-600 hover:text-gray-800"
            >
              Clear
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {labels.length === 0 ? (
            <p className="text-gray-400 text-sm">No labels created yet</p>
          ) : (
            labels.map((label) => (
              <button
                key={label.id}
                onClick={() => handleLabelToggle(label.id)}
                className={`px-3 py-1 rounded-full text-sm font-medium transition-colors ${
                  selectedLabelIds.includes(label.id)
                    ? 'bg-indigo-600 text-white'
                    : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                }`}
              >
                {label.name}
              </button>
            ))
          )}
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white p-6 rounded-lg shadow">
          <h3 className="text-gray-500 text-sm font-medium">Net Worth</h3>
          <p
            className={`text-3xl font-bold mt-2 ${(summary?.netWorth ?? totalBalance) >= 0 ? 'text-gray-900' : 'text-red-600'}`}
          >
            {formatCurrency(summary?.netWorth ?? totalBalance)}
          </p>
          <p className="text-xs text-gray-400 mt-1">
            Selected accounts: {formatCurrency(totalBalance)}
            {summary && (summary.manualAssets > 0 || summary.manualLiabilities > 0)
              ? ` · incl. manual ${formatCurrency(summary.manualAssets - summary.manualLiabilities)}`
              : ''}
          </p>
        </div>
        <div className="bg-white p-6 rounded-lg shadow">
          <h3 className="text-gray-500 text-sm font-medium">Accounts</h3>
          <p className="text-3xl font-bold mt-2 text-gray-900">{filteredAccounts.length}</p>
        </div>
        <div className="bg-white p-6 rounded-lg shadow">
          <h3 className="text-gray-500 text-sm font-medium">Labels Selected</h3>
          <p className="text-3xl font-bold mt-2 text-indigo-600">
            {selectedLabelIds.length} / {labels.length}
          </p>
        </div>
      </div>

      {/* Grouped Balance Trend Chart */}
      {selectedLabelIds.length > 0 ? (
        <LabelTrendChart
          labelName="Selected Labels"
          history={groupedHistory}
        />
      ) : (
        <div className="bg-white p-6 rounded-lg shadow">
          <h3 className="text-lg font-medium mb-4">Balance Trend</h3>
          <div className="h-48 flex items-center justify-center bg-gray-50 rounded">
            <p className="text-gray-400 text-sm">Select at least one label to view trend</p>
          </div>
        </div>
      )}

      {/* Accounts Table */}
      <div className="bg-white shadow rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-200">
          <h3 className="text-lg font-medium">Accounts</h3>
        </div>
        {filteredAccounts.length === 0 ? (
          <div className="px-6 py-12 text-center text-gray-400">
            {selectedLabelIds.length === 0
              ? 'Select at least one label to view accounts'
              : 'No accounts found for selected labels'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Name</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Institution</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Label</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Balance</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {filteredAccounts.map((acc) => (
                  <tr key={acc.id}>
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">{acc.accountName}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{acc.institutionName}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {acc.label ? (
                        <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-blue-100 text-blue-800">
                          {acc.label.name}
                        </span>
                      ) : (
                        <span className="text-gray-400 italic">None</span>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 font-mono">
                      {formatCurrency(acc.balance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
