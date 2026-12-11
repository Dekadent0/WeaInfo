import { useEffect } from 'react';
import NodeCard from '../components/NodeCard.jsx';
import TemperatureChart from '../components/TemperatureChart.jsx';
import { useStationDashboard } from '../hooks/useDashboardData.js';
import { useNodes } from '../hooks/useNodes.js';
import { nodeLineColor, orderNodesForDashboard } from '../services/nodeLayout.js';

export default function DashboardPage() {
  const { nodes, loading, error } = useNodes();
  const orderedNodes = orderNodesForDashboard(nodes);
  const { readings, now } = useStationDashboard(orderedNodes);

  useEffect(() => {
    document.title = 'Environmental Monitoring · WeaInfo';
  }, []);

  const chartSeries = orderedNodes.map((node, index) => ({
    id: node.id,
    name: node.name,
    color: nodeLineColor(index),
    measurements: readings[node.id]?.series ?? [],
  }));
  const chartHasPoints = chartSeries.some((entry) => entry.measurements.length > 0);
  const chartPending = orderedNodes.some((node) => {
    const reading = readings[node.id];
    return !reading || reading.loading;
  });

  return (
    <>
      <header className="page-heading">
        <h1>Environmental Monitoring</h1>
        <p>Real-time environmental readings from your monitoring nodes.</p>
      </header>
      {loading ? <p>Loading nodes…</p> : null}
      {error ? <p className="banner banner-error">{error}</p> : null}
      {!loading && !error && orderedNodes.length === 0 ? (
        <p>No sensor nodes are registered.</p>
      ) : null}
      {orderedNodes.length > 0 ? (
        <>
          <div className="node-grid">
            {orderedNodes.map((node) => (
              <NodeCard
                key={node.id}
                node={node}
                reading={readings[node.id]}
                now={now}
              />
            ))}
          </div>
          {chartPending && !chartHasPoints ? (
            <p>Loading measurements…</p>
          ) : (
            <TemperatureChart series={chartSeries} />
          )}
        </>
      ) : null}
    </>
  );
}
