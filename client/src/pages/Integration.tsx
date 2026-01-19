import { useEffect, useState } from 'react';
import axios from 'axios';
import { Pencil, Check, X } from 'lucide-react';

const API_URL = 'http://localhost:3001';

interface Account {
  id: string;
  accountName: string;
  institutionName: string;
  type: string;
  balance: number;
  currency: string;
  lastUpdated: string;
  simpleFinId: string;
}

export default function Integration() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [syncStatus, setSyncStatus] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');

  const fetchAccounts = async () => {
    try {
      const res = await axios.get(`${API_URL}/accounts`);
      setAccounts(res.data);
    } catch (e) {
      console.error('Failed to fetch accounts', e);
    }
  };

  useEffect(() => {
    fetchAccounts();
  }, []);

  const handleSync = async () => {
    setLoading(true);
    setSyncStatus('Syncing...');

    try {
      const res = await axios.post(`${API_URL}/simplefin/sync`);
      setSyncStatus(`Successfully synced ${res.data.count} accounts!`);
      fetchAccounts(); // Refresh list after sync
    } catch (e) {
      console.error(e);
      setSyncStatus('Failed to sync accounts. Check server logs.');
    } finally {
      setLoading(false);
    }
  };

  const startEditing = (acc: Account) => {
    setEditingId(acc.id);
    setEditName(acc.accountName || '');
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditName('');
  };

  const saveName = async (id: string) => {
    try {
      await axios.patch(`${API_URL}/accounts/${id}`, { accountName: editName });
      setEditingId(null);
      fetchAccounts();
    } catch (e) {
      console.error('Failed to update account name', e);
      alert('Failed to update account name');
    }
  };

  const formatCurrency = (amount: number, currency: string) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency || 'USD',
    }).format(amount);
  };

  const formatDate = (dateString: string) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleString();
  };

  return (
    <div className="p-4 space-y-6">
      <h2 className="text-2xl font-bold mb-4">Link Bank Account (SimpleFIN)</h2>

      <div className="mb-4 bg-blue-50 p-4 rounded-md border border-blue-200">
        <p className="text-sm text-blue-800">
          <strong>Note:</strong> This integration uses SimpleFIN Bridge.
          Ensure your server is configured with a valid <code>ACCESS_URL</code>.
        </p>
      </div>

      <div className="flex items-center gap-4">
        <button
          onClick={handleSync}
          disabled={loading}
          className="bg-green-600 text-white px-6 py-3 rounded-md hover:bg-green-700 disabled:opacity-50 font-medium"
        >
          {loading ? 'Syncing...' : 'Sync Accounts from SimpleFIN'}
        </button>
        {syncStatus && (
          <span className={`px-3 py-1 rounded ${syncStatus.includes('Failed') ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800'}`}>
            {syncStatus}
          </span>
        )}
      </div>

      <div className="bg-white shadow rounded-lg overflow-hidden mt-6">
        <div className="px-6 py-4 border-b border-gray-200 bg-gray-50">
          <h3 className="text-lg font-medium text-gray-900">Linked Accounts</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Account Name</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Institution</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Type</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Balance</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">SimpleFin ID</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Last Synced</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {accounts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-4 text-center text-sm text-gray-500">
                    No accounts linked yet. Click "Sync" to get started.
                  </td>
                </tr>
              ) : (
                accounts.map((acc) => (
                  <tr key={acc.id}>
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                      {editingId === acc.id ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="border rounded px-2 py-1 w-40"
                            autoFocus
                          />
                          <button onClick={() => saveName(acc.id)} className="text-green-600 hover:text-green-800">
                            <Check size={16} />
                          </button>
                          <button onClick={cancelEditing} className="text-red-600 hover:text-red-800">
                            <X size={16} />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 group">
                          <span>{acc.accountName}</span>
                          <button
                            onClick={() => startEditing(acc)}
                            className="text-gray-400 hover:text-blue-600 opacity-0 group-hover:opacity-100 transition-opacity"
                            title="Rename Account"
                          >
                            <Pencil size={14} />
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{acc.institutionName}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500 capitalize">{acc.type}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 font-mono">
                      {formatCurrency(acc.balance, acc.currency)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500 font-mono text-xs" title={acc.simpleFinId}>
                      {acc.simpleFinId ? acc.simpleFinId.slice(-8) : 'N/A'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{formatDate(acc.lastUpdated)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
