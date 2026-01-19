import { Line } from 'react-chartjs-2';

interface HistoryEntry {
  timestamp: string;
  totalBalance: number;
}

interface LabelTrendChartProps {
  labelName: string;
  history: HistoryEntry[];
}

const CHART_COLORS = [
  '#3B82F6', // blue-500
  '#10B981', // emerald-500
  '#F59E0B', // amber-500
  '#EF4444', // red-500
  '#8B5CF6', // violet-500
  '#EC4899', // pink-500
  '#06B6D4', // cyan-500
];

export default function LabelTrendChart({ labelName, history }: LabelTrendChartProps) {
  // Need at least 2 data points to show a trend
  if (history.length < 2) {
    return (
      <div className="bg-white p-6 rounded-lg shadow">
        <h3 className="text-lg font-medium mb-4">{labelName}</h3>
        <div className="h-48 flex items-center justify-center bg-gray-50 rounded">
          <p className="text-gray-400 text-sm text-center">
            {history.length === 0
              ? 'No accounts assigned to this label'
              : 'Collecting data... trend will appear after more syncs'}
          </p>
        </div>
      </div>
    );
  }

  const chartData = {
    labels: history.map((h) =>
      new Date(h.timestamp).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
      })
    ),
    datasets: [
      {
        label: labelName,
        data: history.map((h) => h.totalBalance),
        borderColor: CHART_COLORS[0],
        backgroundColor: `${CHART_COLORS[0]}20`,
        fill: true,
        tension: 0.3,
        pointRadius: 4,
        pointHoverRadius: 6,
      },
    ],
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: false,
      },
      tooltip: {
        callbacks: {
          label: (context: any) => {
            const value = context.raw as number;
            return new Intl.NumberFormat('en-US', {
              style: 'currency',
              currency: 'USD',
            }).format(value);
          },
        },
      },
    },
    scales: {
      y: {
        beginAtZero: false,
        ticks: {
          callback: (value: any) =>
            new Intl.NumberFormat('en-US', {
              style: 'currency',
              currency: 'USD',
              notation: 'compact',
            }).format(value),
        },
      },
    },
  };

  // Calculate change
  const firstBalance = history[0].totalBalance;
  const lastBalance = history[history.length - 1].totalBalance;
  const change = lastBalance - firstBalance;
  const changePercent = firstBalance !== 0 ? (change / firstBalance) * 100 : 0;

  return (
    <div className="bg-white p-6 rounded-lg shadow">
      <div className="flex justify-between items-start mb-4">
        <h3 className="text-lg font-medium">{labelName}</h3>
        <div className="text-right">
          <p className="text-sm text-gray-500">Current</p>
          <p className="text-lg font-semibold">
            {new Intl.NumberFormat('en-US', {
              style: 'currency',
              currency: 'USD',
            }).format(lastBalance)}
          </p>
          <p
            className={`text-sm ${
              change >= 0 ? 'text-green-600' : 'text-red-600'
            }`}
          >
            {change >= 0 ? '+' : ''}
            {new Intl.NumberFormat('en-US', {
              style: 'currency',
              currency: 'USD',
            }).format(change)}{' '}
            ({changePercent >= 0 ? '+' : ''}
            {changePercent.toFixed(1)}%)
          </p>
        </div>
      </div>
      <div className="h-48">
        <Line data={chartData} options={options} />
      </div>
    </div>
  );
}
