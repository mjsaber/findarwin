import { useEffect, useState, useCallback } from 'react';
import axios from 'axios';
import { API_URL } from '../config';

interface Valuation {
  amount: number;
  asOf: string;
  source: string;
  note: string | null;
}
interface Holding {
  id: string;
  kind: 'asset' | 'liability';
  subtype: string;
  name: string;
  currency: string;
  active: boolean;
  latest: Valuation | null;
}
interface Summary {
  netWorth: number;
  syncedBalance: number;
  manualAssets: number;
  manualLiabilities: number;
  oldestValuationAsOf: string | null;
}

const money = (n: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);

const SUBTYPES: Record<string, string[]> = {
  asset: ['house', 'car', 'cash', 'crypto', '529', 'investment', 'other'],
  liability: ['mortgage', 'loan', 'credit', 'other'],
};

function daysSince(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
}

export default function BalanceSheet() {
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [form, setForm] = useState({ kind: 'asset', subtype: 'house', name: '', amount: '', asOf: '' });

  const load = useCallback(async () => {
    try {
      const [h, s] = await Promise.all([
        axios.get(`${API_URL}/holdings${showArchived ? '?includeInactive=true' : ''}`),
        axios.get(`${API_URL}/api/dashboard/summary`),
      ]);
      setHoldings(h.data);
      setSummary(s.data);
      setError(null);
    } catch {
      setError('Failed to load balance sheet.');
    }
  }, [showArchived]);

  useEffect(() => {
    load();
  }, [load]);

  const addHolding = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseFloat(form.amount);
    if (!form.name.trim() || !isFinite(amount) || amount < 0) {
      setError('Enter a name and a non-negative amount.');
      return;
    }
    try {
      await axios.post(`${API_URL}/holdings`, {
        kind: form.kind,
        subtype: form.subtype,
        name: form.name.trim(),
        amount,
        asOf: form.asOf || undefined,
      });
      setForm({ kind: 'asset', subtype: 'house', name: '', amount: '', asOf: '' });
      load();
    } catch {
      setError('Failed to add holding.');
    }
  };

  const updateValue = async (h: Holding) => {
    const input = window.prompt(`New value for "${h.name}" (as of today):`, h.latest ? String(h.latest.amount) : '');
    if (input === null) return;
    const amount = parseFloat(input);
    if (!isFinite(amount) || amount < 0) return;
    try {
      await axios.post(`${API_URL}/holdings/${h.id}/valuations`, { amount });
      load();
    } catch {
      setError('Failed to update value.');
    }
  };

  const setActive = async (h: Holding, active: boolean) => {
    try {
      await axios.patch(`${API_URL}/holdings/${h.id}`, { active });
      load();
    } catch {
      setError('Failed to update holding.');
    }
  };

  const remove = async (h: Holding) => {
    if (!window.confirm(`Delete "${h.name}"? This removes its value history.`)) return;
    try {
      await axios.delete(`${API_URL}/holdings/${h.id}`);
      load();
    } catch {
      setError('Failed to delete holding.');
    }
  };

  const assets = holdings.filter((h) => h.kind === 'asset');
  const liabilities = holdings.filter((h) => h.kind === 'liability');

  const section = (title: string, items: Holding[]) => (
    <div className="bg-white shadow rounded-lg overflow-hidden">
      <div className="px-6 py-4 border-b border-gray-200">
        <h3 className="text-lg font-medium">{title}</h3>
      </div>
      {items.length === 0 ? (
        <div className="px-6 py-8 text-center text-gray-400">None yet.</div>
      ) : (
        <ul className="divide-y divide-gray-200">
          {items.map((h) => {
            const stale = h.latest && daysSince(h.latest.asOf) > 90;
            return (
              <li key={h.id} className={`px-6 py-4 flex items-center justify-between ${h.active ? '' : 'opacity-50'}`}>
                <div>
                  <div className="font-medium text-gray-900">
                    {h.name} <span className="text-xs text-gray-400">({h.subtype})</span>
                    {!h.active && <span className="ml-2 text-xs text-gray-400">· archived (excluded)</span>}
                  </div>
                  <div className="text-xs text-gray-500 mt-1 flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">manual</span>
                    {h.latest && (
                      <span
                        className={`px-2 py-0.5 rounded-full ${stale ? 'bg-amber-100 text-amber-800' : 'bg-green-100 text-green-800'}`}
                      >
                        as of {h.latest.asOf.slice(0, 10)}
                        {stale ? ` · ${daysSince(h.latest.asOf)}d old` : ''}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <span className="font-mono text-gray-900">{h.latest ? money(h.latest.amount) : '—'}</span>
                  <button onClick={() => updateValue(h)} className="text-xs text-indigo-600 hover:underline">
                    Update
                  </button>
                  {h.active ? (
                    <button onClick={() => setActive(h, false)} className="text-xs text-gray-500 hover:underline">
                      Archive
                    </button>
                  ) : (
                    <button onClick={() => setActive(h, true)} className="text-xs text-green-600 hover:underline">
                      Restore
                    </button>
                  )}
                  <button onClick={() => remove(h)} className="text-xs text-red-600 hover:underline">
                    Delete
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-gray-900">Balance Sheet</h2>
        <label className="text-sm text-gray-600 flex items-center gap-2">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
          Show archived
        </label>
      </div>

      {error && <div className="bg-red-50 text-red-700 px-4 py-2 rounded">{error}</div>}

      {summary && (
        <div className="bg-white shadow rounded-lg p-6">
          <h3 className="text-gray-500 text-sm font-medium">Net Worth</h3>
          <p className={`text-3xl font-bold mt-1 ${summary.netWorth >= 0 ? 'text-gray-900' : 'text-red-600'}`}>
            {money(summary.netWorth)}
          </p>
          <div className="mt-3 grid grid-cols-3 gap-4 text-sm">
            <div>
              <div className="text-gray-500">Synced accounts</div>
              <div className="font-mono">{money(summary.syncedBalance)}</div>
            </div>
            <div>
              <div className="text-gray-500">Manual assets</div>
              <div className="font-mono">{money(summary.manualAssets)}</div>
            </div>
            <div>
              <div className="text-gray-500">Manual debts</div>
              <div className="font-mono">-{money(summary.manualLiabilities)}</div>
            </div>
          </div>
        </div>
      )}

      {section('Assets', assets)}
      {section('Liabilities', liabilities)}

      <div className="bg-white shadow rounded-lg p-6">
        <h3 className="text-lg font-medium mb-3">Add a holding</h3>
        <form onSubmit={addHolding} className="flex flex-wrap gap-3 items-end">
          <select
            value={form.kind}
            onChange={(e) => setForm({ ...form, kind: e.target.value, subtype: SUBTYPES[e.target.value][0] })}
            className="border rounded px-2 py-1"
          >
            <option value="asset">Asset</option>
            <option value="liability">Liability</option>
          </select>
          <select
            value={form.subtype}
            onChange={(e) => setForm({ ...form, subtype: e.target.value })}
            className="border rounded px-2 py-1"
          >
            {SUBTYPES[form.kind].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <input
            placeholder="Name (e.g. Home)"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="border rounded px-2 py-1"
          />
          <input
            placeholder="Value"
            type="number"
            value={form.amount}
            onChange={(e) => setForm({ ...form, amount: e.target.value })}
            className="border rounded px-2 py-1 w-32"
          />
          <input
            type="date"
            value={form.asOf}
            onChange={(e) => setForm({ ...form, asOf: e.target.value })}
            className="border rounded px-2 py-1"
          />
          <button type="submit" className="bg-indigo-600 text-white px-4 py-1 rounded hover:bg-indigo-700">
            Add
          </button>
        </form>
      </div>
    </div>
  );
}
