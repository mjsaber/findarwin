import { useEffect, useState } from 'react';
import axios from 'axios';

const API_URL = 'http://localhost:3001';

export default function Dashboard() {
  const [families, setFamilies] = useState<any[]>([]);

  useEffect(() => {
    axios.get(`${API_URL}/families`).then(res => setFamilies(res.data));
  }, []);

  return (
    <div className="p-4">
      <h2 className="text-2xl font-bold mb-4">Dashboard</h2>
      {families.length === 0 && <p>No families found. Go to Settings to create one.</p>}
      {families.map(f => (
        <div key={f.id} className="bg-white shadow rounded-lg p-6 mb-4">
          <h3 className="text-xl font-semibold mb-2">{f.name}</h3>
          <p className="text-gray-500">Go to Integration page to link accounts.</p>
        </div>
      ))}
    </div>
  );
}