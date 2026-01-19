import { useEffect, useState } from 'react';
import axios from 'axios';

const API_URL = 'http://localhost:3001';

interface Account {
  id: string;
  accountName: string;
  institutionName: string;
  balance: number;
  currency: string;
  labelId: string | null;
}

interface Label {
  id: string;
  name: string;
  accounts: Account[];
}

export default function Labels() {
  const [labels, setLabels] = useState<Label[]>([]);
  const [allAccounts, setAllAccounts] = useState<Account[]>([]);
  const [newLabelName, setNewLabelName] = useState('');
  const [editingLabel, setEditingLabel] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchLabels = async () => {
    try {
      const res = await axios.get(`${API_URL}/labels`);
      setLabels(res.data);
    } catch (e) {
      console.error('Failed to fetch labels', e);
    }
  };

  const fetchAccounts = async () => {
    try {
      const res = await axios.get(`${API_URL}/accounts`);
      setAllAccounts(res.data);
    } catch (e) {
      console.error('Failed to fetch accounts', e);
    }
  };

  useEffect(() => {
    fetchLabels();
    fetchAccounts();
  }, []);

  const createLabel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLabelName.trim()) return;

    try {
      setError(null);
      await axios.post(`${API_URL}/labels`, { name: newLabelName.trim() });
      setNewLabelName('');
      fetchLabels();
    } catch (e: any) {
      if (e.response?.status === 409) {
        setError('A label with this name already exists');
      } else {
        setError('Failed to create label');
      }
    }
  };

  const updateLabel = async (id: string, name: string) => {
    try {
      setError(null);
      await axios.patch(`${API_URL}/labels/${id}`, { name });
      setEditingLabel(null);
      fetchLabels();
    } catch (e: any) {
      if (e.response?.status === 409) {
        setError('A label with this name already exists');
      } else {
        setError('Failed to update label');
      }
    }
  };

  const deleteLabel = async (id: string) => {
    if (!confirm('Delete this label? Accounts will be unassigned but not deleted.')) return;

    try {
      setError(null);
      await axios.delete(`${API_URL}/labels/${id}`);
      fetchLabels();
      fetchAccounts(); // Update accounts to reflect unassignment if needed, though labels refresh handles relations
    } catch (e) {
      setError('Failed to delete label');
    }
  };

  const assignLabel = async (accountId: string, labelId: string | null) => {
    try {
      await axios.patch(`${API_URL}/accounts/${accountId}`, { labelId });
      fetchLabels();
      fetchAccounts();
    } catch (e) {
      console.error('Failed to assign label', e);
    }
  };

  const formatCurrency = (amount: number, currency: string) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency || 'USD',
    }).format(amount);
  };

  // We need to match accounts to labels manually if the backend labels endpoint returns accounts, 
  // OR we can just use the labels data if it includes accounts.
  // The backend `GET /labels` usually includes `accounts`.
  // The `allAccounts` state is mainly for finding "Unlabeled" accounts.
  
  const unlabeledAccounts = allAccounts.filter(acc => !acc.labelId);

  return (
    <div className="p-4 space-y-6">
      <h2 className="text-2xl font-bold mb-4">Labels</h2>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">
          {error}
        </div>
      )}

      {/* Create Label Form */}
      <div className="bg-white shadow rounded-lg p-6">
        <h3 className="text-lg font-semibold mb-4">Create New Label</h3>
        <form onSubmit={createLabel} className="flex gap-4">
          <input
            type="text"
            value={newLabelName}
            onChange={e => setNewLabelName(e.target.value)}
            placeholder="Label name (e.g., Retirement)"
            className="flex-1 px-4 py-2 border border-gray-300 rounded-md focus:ring-indigo-500 focus:border-indigo-500"
          />
          <button
            type="submit"
            className="px-6 py-2 bg-indigo-600 text-white rounded-md hover:bg-indigo-700"
          >
            Create
          </button>
        </form>
      </div>

      {/* Labels List */}
      <div className="space-y-4">
        {labels.map(label => (
          <div key={label.id} className="bg-white shadow rounded-lg overflow-hidden">
            <div className="bg-gray-50 px-6 py-4 border-b border-gray-200 flex justify-between items-center">
              {editingLabel?.id === label.id ? (
                <form
                  onSubmit={e => {
                    e.preventDefault();
                    updateLabel(label.id, editingLabel.name);
                  }}
                  className="flex gap-2 flex-1 mr-4"
                >
                  <input
                    type="text"
                    value={editingLabel.name}
                    onChange={e => setEditingLabel({ ...editingLabel, name: e.target.value })}
                    className="flex-1 px-3 py-1 border border-gray-300 rounded-md"
                    autoFocus
                  />
                  <button type="submit" className="text-sm px-3 py-1 bg-green-600 text-white rounded">
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingLabel(null)}
                    className="text-sm px-3 py-1 bg-gray-300 text-gray-700 rounded"
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <>
                  <h3 className="text-xl font-semibold text-gray-800">{label.name}</h3>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setEditingLabel({ id: label.id, name: label.name })}
                      className="text-sm px-3 py-1 bg-blue-50 text-blue-600 border border-blue-200 rounded hover:bg-blue-100"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => deleteLabel(label.id)}
                      className="text-sm px-3 py-1 bg-red-50 text-red-600 border border-red-200 rounded hover:bg-red-100"
                    >
                      Delete
                    </button>
                  </div>
                </>
              )}
            </div>

            <div className="p-6">
              {label.accounts.length === 0 ? (
                <p className="text-gray-500 italic">No accounts assigned to this label.</p>
              ) : (
                <ul className="space-y-2">
                  {label.accounts.map(acc => (
                    <li key={acc.id} className="flex justify-between items-center py-2 border-b last:border-0">
                      <div>
                        <span className="font-medium">{acc.accountName}</span>
                        <span className="text-gray-500 text-sm ml-2">({acc.institutionName})</span>
                      </div>
                      <div className="flex items-center gap-4">
                        <span className={`font-mono ${(acc.balance || 0) >= 0 ? 'text-gray-900' : 'text-red-600'}`}>
                          {formatCurrency(acc.balance || 0, acc.currency)}
                        </span>
                        <button
                          onClick={() => assignLabel(acc.id, null)}
                          className="text-xs px-2 py-1 text-gray-500 hover:text-red-600"
                        >
                          Remove
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {/* Total for this label */}
              {label.accounts.length > 0 && (
                <div className="mt-4 pt-4 border-t flex justify-between items-center">
                  <span className="font-semibold text-gray-700">Total</span>
                  <span className="font-bold text-lg">
                    {formatCurrency(
                      label.accounts.reduce((sum, acc) => sum + (acc.balance || 0), 0),
                      'USD'
                    )}
                  </span>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Unlabeled Accounts */}
      {unlabeledAccounts.length > 0 && (
        <div className="bg-white shadow rounded-lg overflow-hidden">
          <div className="bg-gray-100 px-6 py-4 border-b border-gray-200">
            <h3 className="text-xl font-semibold text-gray-600">Unlabeled Accounts</h3>
          </div>

          <div className="p-6">
            <ul className="space-y-3">
              {unlabeledAccounts.map(acc => (
                <li key={acc.id} className="flex justify-between items-center py-2 border-b last:border-0">
                  <div>
                    <span className="font-medium">{acc.accountName}</span>
                    <span className="text-gray-500 text-sm ml-2">({acc.institutionName})</span>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className={`font-mono ${(acc.balance || 0) >= 0 ? 'text-gray-900' : 'text-red-600'}`}>
                      {formatCurrency(acc.balance || 0, acc.currency)}
                    </span>
                    <select
                      value=""
                      onChange={e => {
                        if (e.target.value) assignLabel(acc.id, e.target.value);
                      }}
                      className="text-sm px-2 py-1 border border-gray-300 rounded-md"
                    >
                      <option value="">Assign label...</option>
                      {labels.map(label => (
                        <option key={label.id} value={label.id}>
                          {label.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {labels.length === 0 && unlabeledAccounts.length === 0 && (
        <div className="text-center py-8 text-gray-500">
          <p>No labels created yet. Create your first label above!</p>
        </div>
      )}
    </div>
  );
}
