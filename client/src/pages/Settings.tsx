import { useState } from 'react';
import axios from 'axios';

const API_URL = 'http://localhost:3001';

export default function Settings() {
  const [familyName, setFamilyName] = useState('');
  const [userName, setUserName] = useState('');
  const [familyId, setFamilyId] = useState('');

  const createFamily = async () => {
    try {
      const res = await axios.post(`${API_URL}/families`, { name: familyName });
      alert('Family Created: ' + res.data.id);
      setFamilyId(res.data.id);
    } catch (e) {
      alert('Error creating family');
    }
  };

  const createUser = async () => {
    if (!familyId) {
        alert('Enter Family ID');
        return;
    }
    try {
      await axios.post(`${API_URL}/families/${familyId}/users`, { name: userName });
      alert('User Created');
    } catch (e) {
      alert('Error creating user');
    }
  };

  return (
    <div className="p-4 space-y-6">
      <div className="bg-white shadow rounded-lg p-6">
        <h3 className="text-lg font-medium mb-4">Create Family</h3>
        <div className="flex gap-4">
            <input 
                className="border p-2 rounded"
                placeholder="Family Name" 
                value={familyName} 
                onChange={e => setFamilyName(e.target.value)} 
            />
            <button onClick={createFamily} className="bg-indigo-600 text-white px-4 py-2 rounded">Create</button>
        </div>
      </div>

      <div className="bg-white shadow rounded-lg p-6">
        <h3 className="text-lg font-medium mb-4">Create User</h3>
        <div className="flex gap-4">
            <input 
                className="border p-2 rounded"
                placeholder="User Name" 
                value={userName} 
                onChange={e => setUserName(e.target.value)} 
            />
             <input 
                className="border p-2 rounded"
                placeholder="Family ID" 
                value={familyId} 
                onChange={e => setFamilyId(e.target.value)} 
            />
            <button onClick={createUser} className="bg-indigo-600 text-white px-4 py-2 rounded">Create</button>
        </div>
      </div>
    </div>
  );
}