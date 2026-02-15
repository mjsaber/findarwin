import { useEffect, useState, useCallback } from 'react';
import axios from 'axios';

const API_URL = 'http://localhost:3001';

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
                <tr key={txn.id}>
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
    </div>
  );
}
