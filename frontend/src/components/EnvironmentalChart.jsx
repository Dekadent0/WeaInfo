import { useRef, useState } from 'react';
import { Droplets, Gauge, LineChart as LineChartIcon, Thermometer, Waves, Wind } from 'lucide-react';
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
import { useChartData } from '../hooks/useChartData.js';
import { formatReceivedAt, UNAVAILABLE } from '../services/format.js';
import { formatQuantity, nodesForChartMetric, chartMetricsForProfile } from '../services/measurements.js';
import { nodeLineColor } from '../services/nodeLayout.js';
import {
  CHART_METRICS,
  CHART_RANGES,
  chartLegendEntries,
  chartWindow,
  chartYScale,
  formatChartAxis,
  metricDescription,
  chartHoverSnapMs,
  nearestTooltipRows,
  toLinePoints,
  toggleNodeSelection,
} from '../services/chartView.js';

const ICONS = {
  temperature: Thermometer,
  humidity: Droplets,
  pressure: Gauge,
  co2: Wind,
  vocIndex: Waves,
};

function formatChartValue(value, metric) {
  const integer = metric === 'co2' || metric === 'vocIndex';
  return formatQuantity(value, { integer });
}

function formatChartTick(value, metric) {
  if (!Number.isFinite(value)) return '';
  if (metric === 'co2' || metric === 'vocIndex' || Number.isInteger(value)) {
    return String(Math.round(value));
  }
  return formatQuantity(value) ?? '';
}

function hoverTimeFromChart(event, from, to) {
  const svg = event?.currentTarget;
  const plot = svg?.querySelector?.('.recharts-cartesian-grid')
    ?? svg?.querySelector?.('.recharts-xAxis');
  if (!plot || !Number.isFinite(event?.clientX) || !Number.isFinite(from) || !Number.isFinite(to) || to <= from) {
    return null;
  }
  const rect = plot.getBoundingClientRect();
  if (!(rect.width > 0)) return null;
  const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
  return from + ratio * (to - from);
}

function ReadingTooltip({ active, series, hoverTime, snapMs, unit, metric }) {
  if (!active) return null;
  const rows = nearestTooltipRows(series, hoverTime, { snapMs });
  if (rows.length === 0) return null;
  const stamps = new Set(rows.map((row) => row.receivedAt));
  const sharedStamp = stamps.size === 1 ? rows[0].receivedAt : null;

  return (
    <div className="chart-tooltip">
      {sharedStamp ? <p className="chart-tooltip-time">{formatReceivedAt(sharedStamp)}</p> : null}
      {rows.map((row) => {
        const formatted = formatChartValue(row.value, metric);
        const value = formatted == null ? UNAVAILABLE : (unit ? `${formatted} ${unit}` : formatted);
        return (
          <p key={row.id} className={sharedStamp ? 'chart-tooltip-row' : 'chart-tooltip-row has-time'}>
            <span className="chart-swatch" style={{ background: row.color }} aria-hidden="true" />
            <span className="chart-tooltip-name">{row.name}</span>
            {sharedStamp ? null : (
              <span className="chart-tooltip-time">{formatReceivedAt(row.receivedAt)}</span>
            )}
            <span className="chart-tooltip-value">{value}</span>
          </p>
        );
      })}
    </div>
  );
}

function selectionKey(ids) {
  return ids.join(',');
}

function ChartNodeLegend({ nodes, selectedIds, onToggle, onSelectAll }) {
  const entries = chartLegendEntries(nodes, selectedIds);
  return (
    <div className="chart-legend" role="group" aria-label="Nodes">
      <button type="button" className="chart-legend-all" onClick={onSelectAll}>
        Select all
      </button>
      {entries.map((entry) => (
        <button
          key={entry.id}
          type="button"
          className={entry.selected ? 'chart-legend-item' : 'chart-legend-item is-off'}
          aria-pressed={entry.selected}
          onClick={() => onToggle(entry.id)}
        >
          <span className="chart-swatch" style={{ background: entry.color }} aria-hidden="true" />
          <span className="chart-legend-name">{entry.name}</span>
        </button>
      ))}
    </div>
  );
}

export default function EnvironmentalChart({ nodes, singleNode = false }) {
  const [metric, setMetric] = useState('temperature');
  const [range, setRange] = useState('24h');
  const [touched, setTouched] = useState(false);
  const [picked, setPicked] = useState([]);
  const [hoverTime, setHoverTime] = useState(null);
  const shownRef = useRef(null);

  const availableMetrics = singleNode
    ? chartMetricsForProfile(CHART_METRICS, nodes[0]?.profile)
    : CHART_METRICS;
  const activeMetric = availableMetrics.some((entry) => entry.id === metric)
    ? metric
    : (availableMetrics[0]?.id ?? 'temperature');
  const compatibleNodes = nodesForChartMetric(nodes, activeMetric);
  const enabledIds = compatibleNodes.filter((node) => node.enabled !== false).map((node) => node.id);
  const knownIds = new Set(compatibleNodes.map((node) => node.id));
  const pickedIds = touched ? picked.filter((id) => knownIds.has(id)) : enabledIds;
  const selectedIds = compatibleNodes
    .map((node) => node.id)
    .filter((id) => (singleNode ? true : pickedIds.includes(id)));

  const chart = useChartData({
    nodeIds: selectedIds,
    metric: activeMetric,
    range,
    enabled: selectedIds.length > 0,
  });

  const matches = chart.data
    && chart.data.metric === activeMetric
    && chart.data.range === range
    && selectionKey(chart.data.nodes.map((node) => node.id)) === selectionKey(selectedIds);
  if (matches) shownRef.current = chart.data;
  const shown = matches ? chart.data : shownRef.current;

  const metricInfo = availableMetrics.find((entry) => entry.id === activeMetric) ?? CHART_METRICS[0];
  const window = shown && shown.range === range
    ? { from: new Date(shown.from).getTime(), to: new Date(shown.to).getTime() }
    : chartWindow(range);
  const byId = new Map((shown?.nodes ?? []).map((node) => [node.id, node]));
  const plotted = selectedIds.map((id) => {
    const node = nodes.find((entry) => entry.id === id);
    const series = byId.get(id);
    const index = nodes.findIndex((entry) => entry.id === id);
    return {
      id,
      name: node?.name ?? series?.name ?? id,
      color: node?.color ?? nodeLineColor(Math.max(index, 0)),
      points: toLinePoints(series?.segments).map((point) => ({ ...point, name: node?.name ?? series?.name ?? id })),
    };
  });
  const values = plotted.flatMap((entry) => entry.points
    .filter((point) => point.time >= window.from && point.time <= window.to)
    .map((point) => point.value));
  const hasPoints = values.some((value) => Number.isFinite(value));
  const waitingForThisView = Boolean(shown && !matches);
  const unit = metricInfo.unit;
  const yScale = chartYScale(values, activeMetric);
  const snapMs = chartHoverSnapMs(window.from, window.to);

  function toggleNode(id) {
    setPicked(toggleNodeSelection(selectedIds, id));
    setTouched(true);
  }

  function selectAll() {
    setPicked(compatibleNodes.map((node) => node.id));
    setTouched(true);
  }

  function selectMetric(next) {
    setMetric(next);
    setTouched(false);
    setPicked([]);
  }

  return (
    <section className="surface-card chart-card" aria-labelledby="environment-chart-title">
      <div className="chart-heading">
        <div>
          <h2 id="environment-chart-title">
            <LineChartIcon size={18} aria-hidden="true" />
            {metricInfo.label}
          </h2>
          <p>{metricDescription(activeMetric, singleNode)}</p>
        </div>
        <div className="chart-tabs" role="tablist" aria-label="Chart measurement">
          {availableMetrics.map((entry) => {
            const Icon = ICONS[entry.id];
            return (
              <button
                key={entry.id}
                type="button"
                role="tab"
                aria-selected={activeMetric === entry.id}
                onClick={() => selectMetric(entry.id)}
              >
                <Icon size={15} aria-hidden="true" />
                {entry.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="chart-toolbar">
        <div className="chart-ranges" role="group" aria-label="Time period">
          {CHART_RANGES.map((entry) => (
            <button
              key={entry.id}
              type="button"
              aria-pressed={range === entry.id}
              onClick={() => setRange(entry.id)}
            >
              {entry.label}
            </button>
          ))}
        </div>
      </div>

      {selectedIds.length === 0 ? <p className="empty">Select a node to show its measurements.</p> : null}
      {selectedIds.length > 0 && !shown && chart.loading ? <p>Loading measurements…</p> : null}
      {selectedIds.length > 0 && chart.error ? <p className="banner banner-error">{chart.error}</p> : null}
      {selectedIds.length > 0 && shown ? (
        <>
          {hasPoints || waitingForThisView ? null : <p className="empty">No measurements in this period.</p>}
          {hasPoints || waitingForThisView ? (
          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                margin={{ top: 12, right: 12, bottom: 4, left: 8 }}
                onMouseMove={(_state, event) => setHoverTime(hoverTimeFromChart(event, window.from, window.to))}
                onMouseLeave={() => setHoverTime(null)}
              >
                <CartesianGrid stroke="#E7EDF3" vertical={false} />
                <XAxis
                  dataKey="time"
                  type="number"
                  domain={[window.from, window.to]}
                  scale="time"
                  allowDataOverflow
                  tickFormatter={(value) => formatChartAxis(value, range)}
                  minTickGap={range === '1h' || range === '24h' ? 28 : 40}
                  tick={{ fill: '#667085', fontSize: 12 }}
                  tickLine={false}
                  axisLine={{ stroke: '#DFE5EC' }}
                />
                <YAxis
                  domain={yScale.domain}
                  ticks={yScale.ticks}
                  width={92}
                  allowDataOverflow
                  tickFormatter={(value) => {
                    const formatted = formatChartTick(value, activeMetric);
                    return unit && formatted ? `${formatted} ${unit}` : formatted;
                  }}
                  tick={{ fill: '#667085', fontSize: 12 }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  content={(
                    <ReadingTooltip
                      series={plotted}
                      hoverTime={hoverTime}
                      snapMs={snapMs}
                      unit={unit}
                      metric={activeMetric}
                    />
                  )}
                  allowEscapeViewBox={{ x: false, y: false }}
                  wrapperStyle={{ zIndex: 5, outline: 'none', pointerEvents: 'none' }}
                />
                {singleNode ? <Legend wrapperStyle={{ fontSize: 14, paddingTop: 8 }} /> : null}
                {plotted.map((entry) => (
                  <Line
                    key={entry.id}
                    data={entry.points}
                    dataKey="value"
                    name={entry.name}
                    stroke={entry.color}
                    strokeWidth={1.75}
                    type="linear"
                    dot={(props) => {
                      const { cx, cy, payload } = props;
                      if (!payload?.isolated || !Number.isFinite(payload.value) || !Number.isFinite(cx) || !Number.isFinite(cy)) {
                        return <g />;
                      }
                      return (
                        <circle cx={cx} cy={cy} r={3.5} fill={entry.color} stroke="#ffffff" strokeWidth={1} />
                      );
                    }}
                    activeDot={{ r: 4 }}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
          ) : null}
        </>
      ) : null}
      {singleNode ? null : (
        <ChartNodeLegend
          nodes={compatibleNodes}
          selectedIds={selectedIds}
          onToggle={toggleNode}
          onSelectAll={selectAll}
        />
      )}
      {selectedIds.length > 0 && shown?.downsampled ? (
        <p className="chart-note">
          This graph uses a reduced set of measurements so the period stays readable. High and low values are kept. Stored measurements are unchanged.
        </p>
      ) : null}
    </section>
  );
}
