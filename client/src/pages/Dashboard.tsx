import { useEffect, useState } from 'react';
import axios from 'axios';

const API_URL = 'http://localhost:3001';

interface Account {
  id: string;
  accountName: string;
  institutionName: string;
  balance: number;
  currency: string;
  type: string;
  lastUpdated: string;
  includeInCharts: boolean;
  isLiability: boolean;
}

interface User {
  id: string;
  name: string;
  accounts: Account[];
}

interface Family {
  id: string;
  name: string;
  users: User[];
}

export default function Dashboard() {
  const [families, setFamilies] = useState<Family[]>([]);

  const fetchFamilies = () => {
    axios.get(`${API_URL}/families`).then(res => {
      const sortedFamilies = [...res.data].sort((a: any, b: any) => {
        if (a.name === 'Test Family') return 1;
        if (b.name === 'Test Family') return -1;
        return 0;
      });
      setFamilies(sortedFamilies);
    });
  };

  useEffect(() => {
    fetchFamilies();
  }, []);

  const toggleAccountSetting = async (accountId: string, setting: 'includeInCharts' | 'isLiability', currentValue: boolean) => {
    try {
      await axios.patch(`${API_URL}/accounts/${accountId}`, {
        [setting]: !currentValue
      });
      // Optimistic update or refetch
      fetchFamilies();
    } catch (e) {
      console.error('Failed to update account setting', e);
    }
  };

  const formatCurrency = (amount: number, currency: string) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency || 'USD',
    }).format(amount);
  };

  return (
    <div className="p-4 space-y-8">
      <h2 className="text-2xl font-bold mb-4">Dashboard</h2>

      {families.length === 0 && <p>No families found. Go to Settings to create one.</p>}

      {families.map(f => {
        const users = f.users || [];
        const familyTotal = users.reduce((total, user) => {
          const accounts = user.accounts || [];
          return total + accounts.reduce((accTotal, acc) => {
            if (!acc.includeInCharts) return accTotal;
            const balance = acc.isLiability ? -(acc.balance || 0) : (acc.balance || 0);
            return accTotal + balance;
          }, 0);
        }, 0);

        return (
          <div key={f.id} className="bg-white shadow rounded-lg overflow-hidden mb-6">
            <div className="bg-gray-50 px-6 py-4 border-b border-gray-200 flex justify-between items-center">
              <h3 className="text-xl font-semibold text-gray-800">{f.name}</h3>
              <span className={`text-lg font-bold ${familyTotal >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                Total: {formatCurrency(familyTotal, 'USD')}
              </span>
            </div>

            <div className="p-6">
              {users.length === 0 ? (
                <p className="text-gray-500 italic">No users in this family.</p>
              ) : (
                <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {users.map(user => {
                    const accounts = user.accounts || [];
                    const userTotal = accounts.reduce((t, acc) => {
                      if (!acc.includeInCharts) return t;
                      const balance = acc.isLiability ? -(acc.balance || 0) : (acc.balance || 0);
                      return t + balance;
                    }, 0);

                    return (
                      <div key={user.id} className="border rounded-md p-4 bg-gray-50">
                        <div className="flex justify-between items-center mb-3 border-b pb-2">
                          <h4 className="font-medium text-lg">{user.name}</h4>
                          <span className={`font-bold ${userTotal >= 0 ? 'text-gray-700' : 'text-red-600'}`}>
                            {formatCurrency(userTotal, 'USD')}
                          </span>
                        </div>

                        {accounts.length === 0 ? (
                          <p className="text-sm text-gray-500">No accounts linked.</p>
                        ) : (
                          <ul className="space-y-4">
                            {accounts.map(acc => (
                              <li key={acc.id} className="flex flex-col text-sm border-b pb-2 last:border-0">
                                <div className="flex justify-between items-start mb-1">
                                  <div className="flex flex-col">
                                    <span className={`font-medium ${!acc.includeInCharts ? 'text-gray-400 line-through' : 'text-gray-700'}`}>
                                      {acc.accountName}
                                    </span>
                                    <span className="text-xs text-gray-500">{acc.institutionName}</span>
                                  </div>
                                  <span className={`${acc.balance >= 0 ? 'text-gray-900' : 'text-red-600'} font-mono`}>
                                    {formatCurrency(acc.balance, acc.currency)}
                                  </span>
                                </div>

                                <div className="flex space-x-2 mt-1 justify-end">
                                  <button
                                    onClick={() => toggleAccountSetting(acc.id, 'includeInCharts', acc.includeInCharts)}
                                    className={`text-xs px-2 py-0.5 rounded border ${acc.includeInCharts ? 'bg-blue-50 text-blue-600 border-blue-200' : 'bg-gray-100 text-gray-400 border-gray-200'}`}
                                    title="Toggle visibility in charts"
                                  >
                                    {acc.includeInCharts ? 'Visible' : 'Hidden'}
                                  </button>
                                  <button
                                    onClick={() => toggleAccountSetting(acc.id, 'isLiability', acc.isLiability)}
                                    className={`text-xs px-2 py-0.5 rounded border ${acc.isLiability ? 'bg-red-50 text-red-600 border-red-200' : 'bg-green-50 text-green-600 border-green-200'}`}
                                    title="Toggle Asset/Liability"
                                  >
                                    {acc.isLiability ? 'Liability' : 'Asset'}
                                  </button>
                                </div>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
