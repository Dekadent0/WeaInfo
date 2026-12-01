import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatAxisTime, formatNumber, formatReceivedAt } from '../services/format.js';

function compareAscending(a, b) {
  if (a.time !== b.time) return a.time - b.time;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function toPoints(measurements, nodeName) {
  return measurements
    .filter((measurement) => Number.isFinite(Number(measurement.temperature)))
    .map((measurement) => ({
      id: measurement.id,
      time: new Date(measurement.receivedAt).getTime(),
      receivedAt: measurement.receivedAt,
      temperature: measurement.temperature,
      name: nodeName,
    }))
    .filter((point) => Number.isFinite(point.time))
    .sort(compareAscending);
}

function ReadingTooltip({ active, payload }) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="chart-tooltip">
      {payload.map((item) => {
        const point = item.payload;
        if (!point || !Number.isFinite(point.temperature)) return null;
        return (
          <div key={`${point.name}-${point.id}`}>
            <p className="chart-tooltip-name" style={{ color: item.color }}>{point.name}</p>
            <p>{formatReceivedAt(point.receivedAt)}</p>
            <p>{formatNumber(point.temperature)} °C</p>
          </div>
        );
      })}
    </div>
  );
}

export default function TemperatureChart({ series }) {
  const plotted = series
    .map((entry) => ({
      ...entry,
      points: toPoints(entry.measurements ?? [], entry.name),
    }))
    .filter((entry) => entry.points.length > 0);

  if (plotted.length === 0) {
    return <p className="empty">No data</p>;
  }

  const times = plotted.flatMap((entry) => entry.points.map((point) => point.time));
  const earliest = Math.min(...times);
  const latest = Math.max(...times);
  const span = latest - earliest;
  const pad = span === 0 ? 60 * 1000 : span * 0.02;

  return (
    <div className="chart-wrap">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart margin={{ top: 12, right: 16, bottom: 4, left: 0 }}>
          <CartesianGrid stroke="#eceae6" vertical={false} />
          <XAxis
            dataKey="time"
            type="number"
            domain={[earliest - pad, latest + pad]}
            scale="time"
            tickFormatter={(value) => formatAxisTime(value)}
            minTickGap={28}
            tick={{ fill: '#5c6770', fontSize: 12 }}
            tickLine={false}
            axisLine={{ stroke: '#ddd9d2' }}
          />
          <YAxis
            domain={['auto', 'auto']}
            width={72}
            tickFormatter={(value) => formatNumber(value)}
            tick={{ fill: '#5c6770', fontSize: 12 }}
            tickLine={false}
            axisLine={false}
            unit="°C"
          />
          <Tooltip content={<ReadingTooltip />} />
          <Legend wrapperStyle={{ fontSize: 14, paddingTop: 8 }} />
          {plotted.map((entry) => (
            <Line
              key={entry.id}
              data={entry.points}
              dataKey="temperature"
              name={entry.name}
              stroke={entry.color}
              strokeWidth={2}
              type="linear"
              dot={entry.points.length < 12}
              activeDot={{ r: 4 }}
              connectNulls={false}
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
