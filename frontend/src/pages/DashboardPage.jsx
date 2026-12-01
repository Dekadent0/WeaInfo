import { useEffect } from 'react';
import NodeSection from '../components/NodeSection.jsx';
import PageHeader from '../components/PageHeader.jsx';
import TemperatureChart from '../components/TemperatureChart.jsx';
import { useStationDashboard } from '../hooks/useDashboardData.js';
import { useNodes } from '../hooks/useNodes.js';
import { nodeLineColor, orderNodesForDashboard } from '../services/nodeLayout.js';

export default function DashboardPage() {
  const { nodes, loading, error } = useNodes();
  const orderedNodes = orderNodesForDashboard(nodes);
  const { readings, now } = useStationDashboard(orderedNodes);

  useEffect(() => {
    document.title = 'WeaInfo';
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
    <div className="page">
      <PageHeader
        title="WeaInfo"
        action={{ to: '/history', label: 'Reading history' }}
      />
      <main>
        {loading ? <p>Loading nodes…</p> : null}
        {error ? <p className="banner banner-error">{error}</p> : null}
        {!loading && !error && orderedNodes.length === 0 ? (
          <p>No sensor nodes are registered.</p>
        ) : null}
        {orderedNodes.length > 0 ? (
          <>
            <div className="node-sections">
              {orderedNodes.map((node) => (
                <NodeSection
                  key={node.id}
                  node={node}
                  reading={readings[node.id]}
                  now={now}
                />
              ))}
            </div>
            <section className="chart-section">
              <h2>Recent temperature</h2>
              {chartPending && !chartHasPoints ? (
                <p>Loading measurements…</p>
              ) : (
                <TemperatureChart series={chartSeries} />
              )}
            </section>
          </>
        ) : null}
      </main>
    </div>
  );
}
