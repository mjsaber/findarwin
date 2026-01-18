import { useEffect, useState } from 'react';
import axios from 'axios';

const API_URL = 'http://localhost:3001';

export default function Integration() {
  const [userId, setUserId] = useState<string>('');
  const [users, setUsers] = useState<any[]>([]);
  const [families, setFamilies] = useState<any[]>([]);
  const [selectedFamilyId, setSelectedFamilyId] = useState<string>('');
  const [syncStatus, setSyncStatus] = useState<string>('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // Fetch families
    axios.get(`${API_URL}/families`).then(res => {
      const sortedFamilies = [...res.data].sort((a: any, b: any) => {
        if (a.name === 'Test Family') return 1;
        if (b.name === 'Test Family') return -1;
        return 0;
      });
      setFamilies(sortedFamilies);
      if (sortedFamilies.length > 0) {
        setSelectedFamilyId(sortedFamilies[0].id);
      }
    });
  }, []);

  useEffect(() => {
    if (!selectedFamilyId) return;

    axios.get(`${API_URL}/families/${selectedFamilyId}/users`).then(uRes => {
      setUsers(uRes.data);
      if (uRes.data.length > 0) {
        setUserId(uRes.data[0].id);
      } else {
        setUserId('');
      }
    });
  }, [selectedFamilyId]);

  const handleSync = async () => {
    if (!userId) return;

    setLoading(true);
    setSyncStatus('Syncing...');

    try {
      const res = await axios.post(`${API_URL}/simplefin/sync`, { userId });
      setSyncStatus(`Successfully synced ${res.data.count} accounts!`);
    } catch (e) {
      console.error(e);
      setSyncStatus('Failed to sync accounts. Check server logs.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-4">
      <h2 className="text-2xl font-bold mb-4">Link Bank Account (SimpleFIN)</h2>

      <div className="mb-4 bg-blue-50 p-4 rounded-md border border-blue-200">
        <p className="text-sm text-blue-800">
          <strong>Note:</strong> This integration uses SimpleFIN Bridge.
          Ensure your server is configured with a valid <code>ACCESS_URL</code>.
        </p>
      </div>

      <div className="mb-4">
        <label className="block text-sm font-medium text-gray-700">Select Family</label>
        <select
          value={selectedFamilyId}
          onChange={(e) => setSelectedFamilyId(e.target.value)}
          className="mt-1 block w-full pl-3 pr-10 py-2 text-base border-gray-300 focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 sm:text-sm rounded-md"
        >
          {families.map((f) => (
            <option key={f.id} value={f.id}>{f.name}</option>
          ))}
        </select>
      </div>

      <div className="mb-4">
        <label className="block text-sm font-medium text-gray-700">Select User</label>
        <select
          value={userId}
          onChange={(e) => setUserId(e.target.value)}
          className="mt-1 block w-full pl-3 pr-10 py-2 text-base border-gray-300 focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 sm:text-sm rounded-md"
        >
          {users.map((u) => (
            <option key={u.id} value={u.id}>{u.name}</option>
          ))}
        </select>
      </div>

      <div className="mt-6">
        <button
          onClick={handleSync}
          disabled={loading || !userId}
          className="bg-green-600 text-white px-6 py-3 rounded-md hover:bg-green-700 disabled:opacity-50 font-medium"
        >
          {loading ? 'Syncing...' : 'Sync Accounts from SimpleFIN'}
        </button>
      </div>

      {syncStatus && (
        <div className={`mt-4 p-3 rounded ${syncStatus.includes('Failed') ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800'}`}>
          {syncStatus}
        </div>
      )}
    </div>
  );
}
