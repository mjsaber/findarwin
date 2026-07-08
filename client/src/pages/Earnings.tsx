import { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import axios from 'axios';
import { TrendingUp, Plus, Settings, RefreshCw, Trash2, Check, X } from 'lucide-react';
import { API_URL } from '../config';

interface Label {
  id: string;
  name: string;
}

interface RecurringIncome {
  id: string;
  name: string;
  expectedAmount: number;
  scheduleType: 'monthly' | 'semi-monthly' | 'bi-weekly' | 'weekly';
  payDay1: number;
  payDay2: number | null;
  referenceDate: string | null;
  sourceAccountId: string;
  lastPaidDate: string | null;
  lastPaidAmount: number | null;
  isActive: boolean;
  sourceAccount: {
    id: string;
    accountName: string;
    institutionName: string;
  };
}

interface IncomeBreakdown {
  id: string;
  name: string;
  expectedAmount: number;
  scheduleType: string;
  dailyRate: number;
  daysSinceLastPay: number;
  accrued: number;
  lastPaidDate: string | null;
  sourceAccountName: string;
}

interface BalanceData {
  realBalance: number;
  accruedEarnings: number;
  totalBalance: number;
  incomeBreakdown: IncomeBreakdown[];
}

interface DetectedCandidate {
  name: string;
  expectedAmount: number;
  scheduleType: string;
  payDay1: number;
  payDay2: number | null;
  referenceDate: string | null;
  sourceAccountId: string;
  occurrences: number;
  confidence: number;
}

export default function Earnings() {
  const [labels, setLabels] = useState<Label[]>([]);
  const [selectedLabelIds, setSelectedLabelIds] = useState<string[]>([]);
  const [balanceData, setBalanceData] = useState<BalanceData | null>(null);
  const [recurringIncomes, setRecurringIncomes] = useState<RecurringIncome[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [showAddIncome, setShowAddIncome] = useState(false);
  const [detectedCandidates, setDetectedCandidates] = useState<DetectedCandidate[]>([]);
  const [isDetecting, setIsDetecting] = useState(false);

  // Ticking animation - use refs to avoid re-renders on every tick
  const [displayBalance, setDisplayBalance] = useState(0);
  const balanceRef = useRef<HTMLDivElement>(null);
  const tickingRef = useRef<{
    baseBalance: number;
    perSecondRate: number;
    startTime: number;
  } | null>(null);

  // Fetch initial data
  useEffect(() => {
    const fetchData = async () => {
      try {
        const [labelsRes, settingsRes, incomesRes] = await Promise.all([
          axios.get(`${API_URL}/labels`),
          axios.get(`${API_URL}/earnings/settings`),
          axios.get(`${API_URL}/earnings/recurring-income`),
        ]);

        setLabels(labelsRes.data);
        setRecurringIncomes(incomesRes.data);

        // Set selected labels from settings or defaults
        const savedLabelIds = settingsRes.data.selectedLabelIds;
        if (savedLabelIds && savedLabelIds.length > 0) {
          setSelectedLabelIds(savedLabelIds);
        } else {
          // Default: Banking, Investment, Credit
          const defaults = labelsRes.data
            .filter((l: Label) =>
              ['banking', 'investment', 'credit'].includes(l.name.toLowerCase())
            )
            .map((l: Label) => l.id);
          setSelectedLabelIds(defaults);
        }

        setIsLoading(false);
      } catch (err) {
        console.error('Failed to fetch data', err);
        setIsLoading(false);
      }
    };

    fetchData();
  }, []);

  // Fetch balance when labels change
  useEffect(() => {
    if (selectedLabelIds.length === 0) {
      setBalanceData(null);
      return;
    }

    const fetchBalance = async () => {
      try {
        const res = await axios.get(`${API_URL}/earnings/balance`, {
          params: { labelIds: selectedLabelIds.join(',') },
        });
        setBalanceData(res.data);
      } catch (err) {
        console.error('Failed to fetch balance', err);
      }
    };

    fetchBalance();
    // Periodically re-sync with the server's authoritative (capped, whole-day)
    // balance so the smooth client ticker can't drift away from reality.
    const refetch = setInterval(fetchBalance, 60_000);
    return () => clearInterval(refetch);
  }, [selectedLabelIds, recurringIncomes]);

  // Calculate total daily rate for ticking
  const totalDailyRate = useMemo(() => {
    if (!balanceData?.incomeBreakdown) return 0;
    return balanceData.incomeBreakdown.reduce((sum, inc) => sum + inc.dailyRate, 0);
  }, [balanceData]);

  // Format currency helper
  const formatCurrencyValue = useCallback((amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  }, []);

  // Ticking animation - use refs to update DOM directly without re-renders
  useEffect(() => {
    if (!balanceData) return;

    // Calculate per-second rate
    const perSecondRate = totalDailyRate / (24 * 60 * 60);

    // Store ticking state in ref
    tickingRef.current = {
      baseBalance: balanceData.totalBalance,
      perSecondRate,
      startTime: Date.now(),
    };

    // Initialize display balance
    setDisplayBalance(balanceData.totalBalance);

    // If no daily rate, no need to tick
    if (perSecondRate === 0) return;

    const tick = () => {
      if (!tickingRef.current || !balanceRef.current) return;

      const { baseBalance, perSecondRate, startTime } = tickingRef.current;
      const secondsElapsed = (Date.now() - startTime) / 1000;
      // Cap the smooth interpolation at one day's accrual. The server value is
      // already accrued to the last whole day and re-synced every 60s, so the
      // ticker should never add more than ~1 day before it corrects — this
      // prevents an open tab from ticking unbounded past the server truth.
      const added = Math.min(perSecondRate * secondsElapsed, totalDailyRate);
      const currentBalance = baseBalance + added;

      // Update DOM directly to avoid re-render
      balanceRef.current.textContent = formatCurrencyValue(currentBalance);
    };

    // Run immediately then every second
    tick();
    const interval = setInterval(tick, 1000);

    return () => clearInterval(interval);
  }, [balanceData, totalDailyRate, formatCurrencyValue]);

  // Save settings when labels change
  const saveSettings = useCallback(async (labelIds: string[]) => {
    try {
      await axios.put(`${API_URL}/earnings/settings`, {
        selectedLabelIds: labelIds,
      });
    } catch (err) {
      console.error('Failed to save settings', err);
    }
  }, []);

  const handleLabelToggle = (labelId: string) => {
    const newSelection = selectedLabelIds.includes(labelId)
      ? selectedLabelIds.filter((id) => id !== labelId)
      : [...selectedLabelIds, labelId];
    setSelectedLabelIds(newSelection);
    saveSettings(newSelection);
  };

  // Detect recurring income
  const handleDetectIncome = async () => {
    setIsDetecting(true);
    try {
      // Find banking label
      const bankingLabel = labels.find(l => l.name.toLowerCase() === 'banking');
      if (!bankingLabel) {
        alert('No "Banking" label found. Please create one first.');
        setIsDetecting(false);
        return;
      }

      const res = await axios.post(`${API_URL}/earnings/detect-income`, {
        labelIds: [bankingLabel.id],
      });
      setDetectedCandidates(res.data.candidates);
      setShowAddIncome(true);
    } catch (err) {
      console.error('Failed to detect income', err);
    }
    setIsDetecting(false);
  };

  // Confirm detected income
  const handleConfirmIncome = async (candidate: DetectedCandidate) => {
    try {
      await axios.post(`${API_URL}/earnings/recurring-income`, {
        name: candidate.name,
        expectedAmount: candidate.expectedAmount,
        scheduleType: candidate.scheduleType,
        payDay1: candidate.payDay1,
        payDay2: candidate.payDay2,
        // Carry the anchor date so weekly/bi-weekly reset detection works.
        referenceDate: candidate.referenceDate,
        sourceAccountId: candidate.sourceAccountId,
      });

      // Refresh incomes
      const res = await axios.get(`${API_URL}/earnings/recurring-income`);
      setRecurringIncomes(res.data);

      // Remove from candidates
      setDetectedCandidates((prev) => prev.filter((c) => c.name !== candidate.name));
    } catch (err) {
      console.error('Failed to add income', err);
    }
  };

  // Delete recurring income
  const handleDeleteIncome = async (id: string) => {
    if (!confirm('Are you sure you want to delete this recurring income?')) return;

    try {
      await axios.delete(`${API_URL}/earnings/recurring-income/${id}`);
      setRecurringIncomes((prev) => prev.filter((inc) => inc.id !== id));
    } catch (err) {
      console.error('Failed to delete income', err);
    }
  };

  // Toggle income active status
  const handleToggleActive = async (income: RecurringIncome) => {
    try {
      await axios.patch(`${API_URL}/earnings/recurring-income/${income.id}`, {
        isActive: !income.isActive,
      });
      setRecurringIncomes((prev) =>
        prev.map((inc) =>
          inc.id === income.id ? { ...inc, isActive: !inc.isActive } : inc
        )
      );
    } catch (err) {
      console.error('Failed to toggle income', err);
    }
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  };

  const formatSchedule = (income: RecurringIncome) => {
    switch (income.scheduleType) {
      case 'monthly':
        return `Monthly on day ${income.payDay1}`;
      case 'semi-monthly':
        return `Semi-monthly on days ${income.payDay1} & ${income.payDay2}`;
      case 'bi-weekly':
        return 'Every 2 weeks';
      case 'weekly':
        return 'Weekly';
      default:
        return income.scheduleType;
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" />
      </div>
    );
  }

  return (
    <div className="p-4 space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold">Earnings</h2>
        <div className="flex gap-2">
          <button
            onClick={() => setShowSettings(!showSettings)}
            className="p-2 text-gray-600 hover:text-gray-900 hover:bg-gray-100 rounded-lg"
            title="Settings"
          >
            <Settings className="w-5 h-5" />
          </button>
          <button
            onClick={handleDetectIncome}
            disabled={isDetecting}
            className="inline-flex items-center px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50"
          >
            {isDetecting ? (
              <RefreshCw className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Plus className="w-4 h-4 mr-2" />
            )}
            Detect Income
          </button>
        </div>
      </div>

      {/* Settings Panel */}
      {showSettings && (
        <div className="bg-white p-4 rounded-lg shadow">
          <h3 className="text-sm font-medium text-gray-700 mb-3">Select Labels to Include</h3>
          <div className="flex flex-wrap gap-2">
            {labels.map((label) => (
              <button
                key={label.id}
                onClick={() => handleLabelToggle(label.id)}
                className={`px-3 py-1 rounded-full text-sm font-medium transition-colors ${
                  selectedLabelIds.includes(label.id)
                    ? 'bg-indigo-600 text-white'
                    : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                }`}
              >
                {label.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Main Balance Display */}
      <div className="bg-gradient-to-br from-indigo-600 to-purple-700 p-8 rounded-2xl shadow-lg text-white">
        <div className="text-center">
          <p className="text-indigo-200 text-sm font-medium mb-2">Your Earnings Balance</p>
          <div
            ref={balanceRef}
            className="text-5xl md:text-6xl font-bold tracking-tight mb-4 font-mono"
          >
            {formatCurrency(displayBalance)}
          </div>
          <div className="flex items-center justify-center gap-2 text-indigo-200">
            <TrendingUp className="w-4 h-4" />
            <span className="text-sm">
              +{formatCurrency(totalDailyRate)}/day
              {totalDailyRate > 0 && (
                <span className="ml-2 text-xs opacity-75">
                  (+{formatCurrency(totalDailyRate / 86400)}/sec)
                </span>
              )}
            </span>
          </div>
        </div>

        {/* Balance Breakdown */}
        {balanceData && (
          <div className="mt-8 grid grid-cols-2 gap-4 max-w-md mx-auto">
            <div className="bg-white/10 rounded-lg p-4">
              <p className="text-indigo-200 text-xs">Real Balance</p>
              <p className="text-xl font-semibold">{formatCurrency(balanceData.realBalance)}</p>
            </div>
            <div className="bg-white/10 rounded-lg p-4">
              <p className="text-indigo-200 text-xs">Accrued Earnings</p>
              <p className="text-xl font-semibold text-green-300">
                +{formatCurrency(balanceData.accruedEarnings)}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Detected Candidates */}
      {showAddIncome && detectedCandidates.length > 0 && (
        <div className="bg-white p-4 rounded-lg shadow">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-medium">Detected Recurring Income</h3>
            <button
              onClick={() => setShowAddIncome(false)}
              className="text-gray-400 hover:text-gray-600"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <p className="text-sm text-gray-500 mb-4">
            We detected these potential recurring income sources. Click to confirm.
          </p>
          <div className="space-y-3">
            {detectedCandidates.map((candidate, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between p-4 bg-green-50 border border-green-200 rounded-lg"
              >
                <div>
                  <p className="font-medium text-gray-900">{candidate.name}</p>
                  <p className="text-sm text-gray-500">
                    {formatCurrency(candidate.expectedAmount)} · {candidate.scheduleType} ·{' '}
                    {candidate.occurrences} occurrences
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => handleConfirmIncome(candidate)}
                    className="p-2 text-green-600 hover:bg-green-100 rounded-lg"
                    title="Confirm"
                  >
                    <Check className="w-5 h-5" />
                  </button>
                  <button
                    onClick={() =>
                      setDetectedCandidates((prev) =>
                        prev.filter((c) => c.name !== candidate.name)
                      )
                    }
                    className="p-2 text-red-600 hover:bg-red-100 rounded-lg"
                    title="Dismiss"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Income Breakdown */}
      {balanceData && balanceData.incomeBreakdown.length > 0 && (
        <div className="bg-white p-4 rounded-lg shadow">
          <h3 className="text-lg font-medium mb-4">Active Income Sources</h3>
          <div className="space-y-3">
            {balanceData.incomeBreakdown.map((income) => {
              const fullIncome = recurringIncomes.find((r) => r.id === income.id);
              return (
                <div
                  key={income.id}
                  className="flex items-center justify-between p-4 bg-gray-50 rounded-lg"
                >
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <p className="font-medium text-gray-900">{income.name}</p>
                      {fullIncome && (
                        <span className="text-xs px-2 py-0.5 bg-indigo-100 text-indigo-700 rounded">
                          {formatSchedule(fullIncome)}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-gray-500">
                      {formatCurrency(income.expectedAmount)} expected ·{' '}
                      {formatCurrency(income.dailyRate)}/day
                    </p>
                    <div className="mt-2 flex items-center gap-4 text-xs text-gray-400">
                      <span>
                        {income.daysSinceLastPay} days since last pay
                      </span>
                      <span className="text-green-600 font-medium">
                        +{formatCurrency(income.accrued)} accrued
                      </span>
                    </div>
                  </div>
                  <div className="flex gap-1">
                    {fullIncome && (
                      <>
                        <button
                          onClick={() => handleToggleActive(fullIncome)}
                          className={`p-2 rounded-lg ${
                            fullIncome.isActive
                              ? 'text-green-600 hover:bg-green-100'
                              : 'text-gray-400 hover:bg-gray-100'
                          }`}
                          title={fullIncome.isActive ? 'Disable' : 'Enable'}
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDeleteIncome(income.id)}
                          className="p-2 text-red-600 hover:bg-red-100 rounded-lg"
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Managed Recurring Incomes */}
      <div className="bg-white p-4 rounded-lg shadow">
        <h3 className="text-lg font-medium mb-4">All Recurring Income</h3>
        {recurringIncomes.length === 0 ? (
          <div className="text-center py-8 text-gray-400">
            <p>No recurring income configured yet.</p>
            <p className="text-sm mt-1">Click "Detect Income" to find patterns in your transactions.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                    Name
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                    Amount
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                    Schedule
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                    Account
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                    Status
                  </th>
                  <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {recurringIncomes.map((income) => (
                  <tr key={income.id} className={!income.isActive ? 'opacity-50' : ''}>
                    <td className="px-4 py-3 whitespace-nowrap text-sm font-medium text-gray-900">
                      {income.name}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 font-mono">
                      {formatCurrency(income.expectedAmount)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-500">
                      {formatSchedule(income)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-500">
                      {income.sourceAccount.accountName}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`px-2 py-1 text-xs rounded-full ${
                          income.isActive
                            ? 'bg-green-100 text-green-700'
                            : 'bg-gray-100 text-gray-500'
                        }`}
                      >
                        {income.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-right">
                      <button
                        onClick={() => handleToggleActive(income)}
                        className="p-1 text-gray-400 hover:text-gray-600"
                        title={income.isActive ? 'Disable' : 'Enable'}
                      >
                        {income.isActive ? (
                          <X className="w-4 h-4" />
                        ) : (
                          <Check className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        onClick={() => handleDeleteIncome(income.id)}
                        className="p-1 text-red-400 hover:text-red-600 ml-2"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
