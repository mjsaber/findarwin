import { useEffect, useState, useCallback, useMemo } from 'react';
import axios from 'axios';
import ReactMarkdown from 'react-markdown';
import { X, Sparkles, CheckSquare, Square, Loader2 } from 'lucide-react';
import { API_URL } from '../config';

interface PropertyTransaction {
  id: string;
  date: string;
  type: string;
  party: string;
  property: string;
  description: string;
  amount: number;
}

interface Summary {
  totalCashIn: number;
  totalCashOut: number;
  net: number;
}

interface Filters {
  properties: string[];
  parties: string[];
}

export default function Property() {
  const [transactions, setTransactions] = useState<PropertyTransaction[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const limit = 50;

  // Filters
  const [filters, setFilters] = useState<Filters>({ properties: [], parties: [] });
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().split('T')[0];
  });
  const [endDate, setEndDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [selectedProperty, setSelectedProperty] = useState('');
  const [partySearch, setPartySearch] = useState('');
  const [debouncedParty, setDebouncedParty] = useState('');

  // Selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Analysis modal state
  const [showAnalysisModal, setShowAnalysisModal] = useState(false);
  const [analysisPrompt, setAnalysisPrompt] = useState('');
  const [analysisResult, setAnalysisResult] = useState<string | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [promptLoading, setPromptLoading] = useState(false);

  // Derived selection state
  const allVisibleSelected = useMemo(
    () => transactions.length > 0 && transactions.every((t) => selectedIds.has(t.id)),
    [transactions, selectedIds]
  );

  const selectedCount = selectedIds.size;

  const selectedTransactions = useMemo(
    () => transactions.filter((t) => selectedIds.has(t.id)),
    [transactions, selectedIds]
  );

  // Selection handlers
  const toggleSelection = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(transactions.map((t) => t.id)));
    }
  };

  // Analysis handlers
  const openAnalysisModal = async () => {
    setShowAnalysisModal(true);
    setAnalysisResult(null);
    setPromptLoading(true);
    try {
      const res = await axios.get(`${API_URL}/property-transactions/analyze/prompt`);
      setAnalysisPrompt(res.data.prompt);
    } catch (err) {
      console.error('Failed to fetch prompt template', err);
      setAnalysisPrompt('Analyze these property transactions:\n\n{{TRANSACTIONS}}');
    } finally {
      setPromptLoading(false);
    }
  };

  const runAnalysis = async () => {
    setAnalysisLoading(true);
    setAnalysisResult(null);
    try {
      const res = await axios.post(`${API_URL}/property-transactions/analyze`, {
        transactions: selectedTransactions.map((t) => ({
          date: t.date,
          type: t.type,
          party: t.party,
          property: t.property,
          description: t.description,
          amount: t.amount,
        })),
        prompt: analysisPrompt,
      });
      setAnalysisResult(res.data.analysis);
    } catch (err: any) {
      const message = err.response?.data?.error || 'Analysis failed';
      setAnalysisResult(`**Error:** ${message}`);
    } finally {
      setAnalysisLoading(false);
    }
  };

  const closeAnalysisModal = () => {
    setShowAnalysisModal(false);
    setAnalysisResult(null);
  };

  // Debounce party search
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedParty(partySearch), 300);
    return () => clearTimeout(timer);
  }, [partySearch]);

  // Fetch filter options
  useEffect(() => {
    axios
      .get(`${API_URL}/property-transactions/filters`)
      .then((res) => setFilters(res.data))
      .catch((err) => console.error('Failed to fetch filters', err));
  }, []);

  // Fetch transactions when filters change
  useEffect(() => {
    setSelectedIds(new Set());
    fetchTransactions(0);
  }, [startDate, endDate, selectedProperty, debouncedParty]);

  const fetchTransactions = useCallback(
    async (newOffset: number) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (startDate) params.append('startDate', new Date(startDate).toISOString());
        if (endDate) {
          const end = new Date(endDate);
          end.setHours(23, 59, 59, 999);
          params.append('endDate', end.toISOString());
        }
        if (selectedProperty) params.append('property', selectedProperty);
        if (debouncedParty) params.append('party', debouncedParty);
        params.append('limit', limit.toString());
        params.append('offset', newOffset.toString());

        const res = await axios.get(`${API_URL}/property-transactions?${params}`);

        if (newOffset === 0) {
          setTransactions(res.data.transactions);
        } else {
          setTransactions((prev) => [...prev, ...res.data.transactions]);
        }
        setSummary(res.data.summary);
        setTotal(res.data.pagination.total);
        setOffset(newOffset);
      } catch (err) {
        console.error('Failed to fetch property transactions', err);
      } finally {
        setLoading(false);
      }
    },
    [startDate, endDate, selectedProperty, debouncedParty]
  );

  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);

  const formatDate = (dateStr: string) =>
    new Date(dateStr).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });

  return (
    <div className="p-4 space-y-6">
      <h2 className="text-2xl font-bold">Property Transactions</h2>

      {/* Filters */}
      <div className="bg-white p-4 rounded-lg shadow space-y-4">
        <div className="flex flex-wrap gap-4 items-end">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Start Date</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="border rounded px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">End Date</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="border rounded px-3 py-1.5 text-sm"
            />
          </div>
          <div className="min-w-[180px]">
            <label className="block text-sm font-medium text-gray-700 mb-1">Property</label>
            <select
              value={selectedProperty}
              onChange={(e) => setSelectedProperty(e.target.value)}
              className="border rounded px-3 py-1.5 text-sm w-full"
            >
              <option value="">All Properties</option>
              {filters.properties.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-[180px]">
            <label className="block text-sm font-medium text-gray-700 mb-1">Party</label>
            <input
              type="text"
              value={partySearch}
              onChange={(e) => setPartySearch(e.target.value)}
              placeholder="Search party..."
              className="border rounded px-3 py-1.5 text-sm w-full"
            />
          </div>
        </div>
      </div>

      {/* Summary Cards */}
      {summary && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="text-gray-500 text-sm font-medium">Cash In</h3>
            <p className="text-3xl font-bold mt-2 text-blue-600">
              {formatCurrency(summary.totalCashIn)}
            </p>
          </div>
          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="text-gray-500 text-sm font-medium">Cash Out</h3>
            <p className="text-3xl font-bold mt-2 text-amber-600">
              {formatCurrency(Math.abs(summary.totalCashOut))}
            </p>
          </div>
          <div className="bg-white p-6 rounded-lg shadow">
            <h3 className="text-gray-500 text-sm font-medium">Net</h3>
            <p
              className={`text-3xl font-bold mt-2 ${
                summary.net >= 0 ? 'text-blue-600' : 'text-amber-600'
              }`}
            >
              {formatCurrency(summary.net)}
            </p>
          </div>
        </div>
      )}

      {/* Transaction Table */}
      <div className="bg-white shadow rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-200">
          <h3 className="text-lg font-medium">Transactions ({total})</h3>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-3 py-3 text-center w-10">
                  <button
                    onClick={toggleSelectAll}
                    className="text-gray-400 hover:text-gray-600"
                  >
                    {allVisibleSelected && transactions.length > 0 ? (
                      <CheckSquare className="w-4 h-4" />
                    ) : (
                      <Square className="w-4 h-4" />
                    )}
                  </button>
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Date
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Type
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Party
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Property
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Description
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {transactions.map((txn) => (
                <tr
                  key={txn.id}
                  className={selectedIds.has(txn.id) ? 'bg-indigo-50' : ''}
                >
                  <td className="px-3 py-4 text-center">
                    <button
                      onClick={() => toggleSelection(txn.id)}
                      className="text-gray-400 hover:text-indigo-600"
                    >
                      {selectedIds.has(txn.id) ? (
                        <CheckSquare className="w-4 h-4 text-indigo-600" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {formatDate(txn.date)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {txn.type}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {txn.party}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {txn.property}
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-900">{txn.description}</td>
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
        {transactions.length < total && (
          <div className="px-6 py-4 border-t border-gray-200">
            <button
              onClick={() => fetchTransactions(offset + limit)}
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
            No property transactions found. Adjust your filters or sync transactions.
          </div>
        )}
      </div>

      {/* Floating Action Bar */}
      {selectedCount > 0 && (
        <div className="fixed bottom-6 left-1/2 transform -translate-x-1/2 bg-gray-900 text-white px-6 py-3 rounded-full shadow-lg flex items-center gap-4 z-50">
          <span className="text-sm font-medium">
            {selectedCount} transaction{selectedCount !== 1 ? 's' : ''} selected
          </span>
          <button
            onClick={openAnalysisModal}
            className="flex items-center gap-2 bg-indigo-500 hover:bg-indigo-600 px-4 py-1.5 rounded-full text-sm font-medium transition-colors"
          >
            <Sparkles className="w-4 h-4" />
            Analyze
          </button>
          <button
            onClick={() => setSelectedIds(new Set())}
            className="text-gray-400 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Analysis Modal */}
      {showAnalysisModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
              <h3 className="text-lg font-semibold flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-indigo-600" />
                AI Transaction Analysis
                <span className="text-sm font-normal text-gray-500">
                  ({selectedCount} transaction{selectedCount !== 1 ? 's' : ''})
                </span>
              </h3>
              <button
                onClick={closeAnalysisModal}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
              {/* Prompt Section */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Prompt
                  <span className="text-gray-400 font-normal ml-1">(editable)</span>
                </label>
                {promptLoading ? (
                  <div className="h-48 flex items-center justify-center bg-gray-50 rounded-lg border">
                    <Loader2 className="w-5 h-5 animate-spin text-gray-400" />
                  </div>
                ) : (
                  <textarea
                    value={analysisPrompt}
                    onChange={(e) => setAnalysisPrompt(e.target.value)}
                    rows={10}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm font-mono focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 resize-y"
                    placeholder="Enter your analysis prompt..."
                  />
                )}
                <p className="text-xs text-gray-400 mt-1">
                  Use {'{{TRANSACTIONS}}'} as a placeholder for the selected transactions data.
                </p>
              </div>

              {/* Run Button */}
              <div className="flex justify-end">
                <button
                  onClick={runAnalysis}
                  disabled={analysisLoading || promptLoading}
                  className="flex items-center gap-2 px-6 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 transition-colors"
                >
                  {analysisLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Analyzing...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      Run Analysis
                    </>
                  )}
                </button>
              </div>

              {/* Results Section */}
              {analysisResult && (
                <div>
                  <h4 className="text-sm font-medium text-gray-700 mb-2">Results</h4>
                  <div className="prose prose-sm max-w-none bg-gray-50 rounded-lg p-6 border border-gray-200">
                    <ReactMarkdown>{analysisResult}</ReactMarkdown>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
