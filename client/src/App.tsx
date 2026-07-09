import { BrowserRouter, Routes, Route, Link, useLocation } from 'react-router-dom';
import { LayoutDashboard, Settings as SettingsIcon, Link as LinkIcon, Tags, Receipt, BarChart3, TrendingUp, Building2, Scale } from 'lucide-react';
import Integration from './pages/Integration';
import Dashboard from './pages/Dashboard';
import BalanceSheet from './pages/BalanceSheet';
import SettingsPage from './pages/Settings';
import Labels from './pages/Labels';
import Transactions from './pages/Transactions';
import Analysis from './pages/Analysis';
import Earnings from './pages/Earnings';
import Property from './pages/Property';

function Layout({ children }: { children: React.ReactNode }) {
  const location = useLocation();

  const getLinkClass = (path: string) => {
    const isActive = location.pathname === path;
    const baseClass = "inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium";
    return isActive
      ? `${baseClass} border-indigo-500 text-gray-900`
      : `${baseClass} border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700`;
  };

  return (
    <div className="min-h-screen bg-gray-100">
      <nav className="bg-white shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16">
            <div className="flex">
              <div className="flex-shrink-0 flex items-center">
                <img className="h-8 w-8 mr-2" src="/logo.png" alt="Findarwin Logo" />
                <span className="text-xl font-bold text-gray-800">Findarwin</span>
              </div>
              <div className="hidden sm:ml-6 sm:flex sm:space-x-8">
                <Link to="/" className={getLinkClass('/')}>
                  <LayoutDashboard className="w-4 h-4 mr-2" />
                  Dashboard
                </Link>
                <Link to="/balance-sheet" className={getLinkClass('/balance-sheet')}>
                  <Scale className="w-4 h-4 mr-2" />
                  Balance Sheet
                </Link>
                <Link to="/earnings" className={getLinkClass('/earnings')}>
                  <TrendingUp className="w-4 h-4 mr-2" />
                  Earnings
                </Link>
                <Link to="/transactions" className={getLinkClass('/transactions')}>
                  <Receipt className="w-4 h-4 mr-2" />
                  Transactions
                </Link>
                <Link to="/analysis" className={getLinkClass('/analysis')}>
                  <BarChart3 className="w-4 h-4 mr-2" />
                  Analysis
                </Link>
                <Link to="/property" className={getLinkClass('/property')}>
                  <Building2 className="w-4 h-4 mr-2" />
                  Property
                </Link>
                <Link to="/labels" className={getLinkClass('/labels')}>
                  <Tags className="w-4 h-4 mr-2" />
                  Labels
                </Link>
                <Link to="/integration" className={getLinkClass('/integration')}>
                  <LinkIcon className="w-4 h-4 mr-2" />
                  Integration
                </Link>
                <Link to="/settings" className={getLinkClass('/settings')}>
                  <SettingsIcon className="w-4 h-4 mr-2" />
                  Settings
                </Link>
              </div>
            </div>
          </div>
        </div>
      </nav>
      <main className="max-w-7xl mx-auto py-6 sm:px-6 lg:px-8">
        {children}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Layout>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/balance-sheet" element={<BalanceSheet />} />
          <Route path="/earnings" element={<Earnings />} />
          <Route path="/transactions" element={<Transactions />} />
          <Route path="/analysis" element={<Analysis />} />
          <Route path="/property" element={<Property />} />
          <Route path="/labels" element={<Labels />} />
          <Route path="/integration" element={<Integration />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </Layout>
    </BrowserRouter>
  );
}