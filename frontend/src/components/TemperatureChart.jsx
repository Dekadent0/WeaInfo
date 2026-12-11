import { Droplets, Gauge, LineChart as LineChartIcon, Thermometer } from 'lucide-react';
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

const CHART_MODES = [
  { id: 'temperature', label: 'Temperature', icon: Thermometer, available: true },
  { id: 'humidity', label: 'Humidity', icon: Droplets, available: false },
  { id: 'pressure', label: 'Pressure', icon: Gauge, available: false },
];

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
  const mode = 'temperature';
  const plotted = series
    .map((entry) => ({
      ...entry,
      points: toPoints(entry.measurements ?? [], entry.name),
    }))
    .filter((entry) => entry.points.length > 0);

  const times = plotted.flatMap((entry) => entry.points.map((point) => point.time));
  const earliest = times.length ? Math.min(...times) : 0;
  const latest = times.length ? Math.max(...times) : 0;
  const span = latest - earliest;
  const pad = span === 0 ? 60 * 1000 : span * 0.02;

  return (
    <section className="surface-card chart-card" aria-labelledby="temperature-chart-title">
      <div className="chart-heading">
        <div>
          <h2 id="temperature-chart-title">
            <LineChartIcon size={18} aria-hidden="true" />
            Recent Temperature
          </h2>
          <p>Temperature readings from each monitoring node.</p>
        </div>
        <div className="chart-tabs" role="tablist" aria-label="Chart measurement">
          {CHART_MODES.map((entry) => {
            const Icon = entry.icon;
            return (
              <button
                key={entry.id}
                type="button"
                role="tab"
                aria-selected={mode === entry.id}
                disabled={!entry.available}
                title={entry.available ? entry.label : `${entry.label} is not available yet`}
              >
                <Icon size={15} aria-hidden="true" />
                {entry.label}
                {entry.available ? null : <span className="sr-only">, not available</span>}
              </button>
            );
          })}
        </div>
      </div>
      {plotted.length === 0 ? <p className="empty">No data</p> : (
        <div className="chart-wrap">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart margin={{ top: 12, right: 12, bottom: 4, left: 8 }}>
              <CartesianGrid stroke="#E7EDF3" vertical={false} />
              <XAxis
                dataKey="time"
                type="number"
                domain={[earliest - pad, latest + pad]}
                scale="time"
                tickFormatter={(value) => formatAxisTime(value)}
                minTickGap={32}
                tick={{ fill: '#667085', fontSize: 12 }}
                tickLine={false}
                axisLine={{ stroke: '#DFE5EC' }}
              />
              <YAxis
                domain={['auto', 'auto']}
                width={78}
                tickFormatter={(value) => `${formatNumber(value)} °C`}
                tick={{ fill: '#667085', fontSize: 12 }}
                tickLine={false}
                axisLine={false}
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
                  dot={false}
                  activeDot={{ r: 4 }}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
