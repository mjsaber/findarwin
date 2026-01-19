import { useEffect, useState } from 'react';
import axios from 'axios';
import { Chart as ChartJS, ArcElement, Tooltip, Legend, CategoryScale, LinearScale, PointElement, LineElement, Title } from 'chart.js';
import { Pie, Line } from 'react-chartjs-2';

ChartJS.register(ArcElement, Tooltip, Legend, CategoryScale, LinearScale, PointElement, LineElement, Title);

const API_URL = 'http://localhost:3001';

interface Account {
  id: string;
  accountName: string;
  institutionName: string;
  balance: number;
  currency: string;
  type: string;
  label?: {
    name: string;
    color?: string;
  };
}

export default function Dashboard() {
  const [accounts, setAccounts] = useState<Account[]>([]);

  useEffect(() => {
    // Fetch accounts directly
    axios.get(`${API_URL}/accounts`).then(res => {
      setAccounts(res.data);
    }).catch(err => {
      console.error("Failed to fetch accounts", err);
    });
  }, []);

  const totalBalance = accounts.reduce((sum, acc) => sum + (acc.balance || 0), 0);

  // Group by Label
  const accountsByLabel = accounts.reduce((acc, account) => {
    const labelName = account.label?.name || 'Unlabeled';
    if (!acc[labelName]) {
      acc[labelName] = 0;
    }
    acc[labelName] += account.balance || 0;
    return acc;
  }, {} as Record<string, number>);

  const pieData = {
    labels: Object.keys(accountsByLabel),
    datasets: [
      {
        data: Object.values(accountsByLabel),
        backgroundColor: [
          '#FF6384',
          '#36A2EB',
          '#FFCE56',
          '#4BC0C0',
          '#9966FF',
          '#FF9F40',
          '#C9CBCF',
        ],
      },
    ],
  };

  return (
    <div className="p-4 space-y-6">
      <h2 className="text-2xl font-bold mb-4">Dashboard</h2>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white p-6 rounded-lg shadow">
          <h3 className="text-gray-500 text-sm font-medium">Total Net Worth</h3>
          <p className={`text-3xl font-bold mt-2 ${totalBalance >= 0 ? 'text-gray-900' : 'text-red-600'}`}>
            {new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(totalBalance)}
          </p>
        </div>
        <div className="bg-white p-6 rounded-lg shadow">
          <h3 className="text-gray-500 text-sm font-medium">Total Accounts</h3>
          <p className="text-3xl font-bold mt-2 text-gray-900">{accounts.length}</p>
        </div>
        <div className="bg-white p-6 rounded-lg shadow">
          <h3 className="text-gray-500 text-sm font-medium">Unlabeled Accounts</h3>
          <p className="text-3xl font-bold mt-2 text-yellow-600">
            {accounts.filter(a => !a.label).length}
          </p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-lg shadow">
          <h3 className="text-lg font-medium mb-4">Allocation by Label</h3>
          <div className="h-64 flex justify-center">
            {accounts.length > 0 ? <Pie data={pieData} /> : <p className="text-gray-400 self-center">No data</p>}
          </div>
        </div>

        {/* Placeholder for History Chart */}
        <div className="bg-white p-6 rounded-lg shadow">
          <h3 className="text-lg font-medium mb-4">Balance History (Coming Soon)</h3>
          <div className="h-64 flex items-center justify-center bg-gray-50 rounded">
            <p className="text-gray-400">History chart will appear here after data accumulation</p>
          </div>
        </div>
      </div>

      {/* Recent Accounts List */}
      <div className="bg-white shadow rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-200">
          <h3 className="text-lg font-medium">Accounts</h3>
        </div>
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
              {accounts.map(acc => (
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
                    {new Intl.NumberFormat('en-US', { style: 'currency', currency: acc.currency || 'USD' }).format(acc.balance)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
