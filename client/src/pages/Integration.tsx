import { useCallback, useEffect, useState } from 'react';
import { usePlaidLink } from 'react-plaid-link';
import axios from 'axios';

const API_URL = 'http://localhost:3001';

export default function Integration() {
  const [token, setToken] = useState<string | null>(null);
  const [userId, setUserId] = useState<string>('');
  const [users, setUsers] = useState<any[]>([]);
  const [families, setFamilies] = useState<any[]>([]);
  const [selectedFamilyId, setSelectedFamilyId] = useState<string>('');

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
        setToken(null);
      }
    });
  }, [selectedFamilyId]);

  const onSuccess = useCallback(async (public_token: string) => {
    try {
      await axios.post(`${API_URL}/plaid/exchange-token`, {
        public_token,
        userId,
      });
      alert('Account linked successfully!');
    } catch (e) {
      console.error(e);
      alert('Failed to link account');
    }
  }, [userId]);

  const { open, ready } = usePlaidLink({
    token,
    onSuccess,
  });

  useEffect(() => {
    const createLinkToken = async () => {
      if (!userId) return;
      try {
        const res = await axios.post(`${API_URL}/plaid/link-token`, { userId });
        setToken(res.data.link_token);
      } catch (e) {
        console.error(e);
      }
    };
    if (userId) createLinkToken();
  }, [userId]);

  return (
    <div className="p-4">
      <h2 className="text-2xl font-bold mb-4">Link Bank Account</h2>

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

      {token ? (
        <button
          onClick={() => open()}
          disabled={!ready}
          className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 disabled:opacity-50"
        >
          Connect a Bank Account
        </button>
      ) : (
        <p>{userId ? "Loading Link Token..." : "Please select a user"}</p>
      )}
    </div>
  );
}