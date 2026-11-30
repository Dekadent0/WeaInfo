import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatAxisTime, formatNumber, formatReceivedAt } from '../services/format.js';

function compareAscending(a, b) {
  const timeDelta = new Date(a.receivedAt).getTime() - new Date(b.receivedAt).getTime();
  if (timeDelta !== 0) return timeDelta;
  if (a.id.length !== b.id.length) return a.id.length - b.id.length;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

export default function TemperatureChart({ measurements }) {
  const points = [...measurements].sort(compareAscending);

  if (points.length === 0) {
    return <p className="empty">No data</p>;
  }

  return (
    <div className="chart-wrap">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 12, right: 16, bottom: 8, left: 0 }}>
          <CartesianGrid stroke="#eceae6" vertical={false} />
          <XAxis
            dataKey="receivedAt"
            tickFormatter={formatAxisTime}
            minTickGap={28}
            tick={{ fill: '#5c6770', fontSize: 12 }}
            tickLine={false}
            axisLine={{ stroke: '#ddd9d2' }}
          />
          <YAxis
            domain={['auto', 'auto']}
            width={56}
            tickFormatter={(value) => formatNumber(value)}
            tick={{ fill: '#5c6770', fontSize: 12 }}
            tickLine={false}
            axisLine={false}
            unit="°"
          />
          <Tooltip
            formatter={(value) => [`${formatNumber(value)} °C`, 'Temperature']}
            labelFormatter={(label) => formatReceivedAt(label)}
          />
          <Line
            type="monotone"
            dataKey="temperature"
            stroke="#24574a"
            strokeWidth={2}
            dot={points.length < 12}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
