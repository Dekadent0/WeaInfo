import { useEffect, useState } from 'react';
import MeasurementCards from '../components/MeasurementCards.jsx';
import NodeSelector from '../components/NodeSelector.jsx';
import PageHeader from '../components/PageHeader.jsx';
import TemperatureChart from '../components/TemperatureChart.jsx';
import { useDashboardData } from '../hooks/useDashboardData.js';
import { useNodes } from '../hooks/useNodes.js';
import { formatReceivedAt, isNodeOnline } from '../services/format.js';

export default function DashboardPage() {
  const { nodes, loading: nodesLoading, error: nodesError } = useNodes();
  const [selectedId, setSelectedId] = useState('');
  const activeId = selectedId && nodes.some((node) => node.id === selectedId)
    ? selectedId
    : (nodes[0]?.id ?? '');
  const selected = nodes.find((node) => node.id === activeId) ?? null;
  const dashboard = useDashboardData(activeId);

  useEffect(() => {
    document.title = 'Weather IoT';
  }, []);

  let content;
  if (nodesLoading) {
    content = <p>Loading nodes…</p>;
  } else if (nodesError) {
    content = <p className="banner banner-error">{nodesError}</p>;
  } else if (!selected) {
    content = <p>No sensor nodes are registered.</p>;
  } else {
    const online = isNodeOnline(dashboard.measurement?.receivedAt, dashboard.now);
    content = (
      <>
        <NodeSelector nodes={nodes} value={activeId} onChange={setSelectedId} />
        <section className="node-summary">
          <h2>{selected.name}</h2>
          <p>{selected.deviceType}</p>
          {dashboard.loading ? <p>Loading measurements…</p> : null}
          {dashboard.error ? <p className="banner banner-error">{dashboard.error}</p> : null}
          {!dashboard.loading && !dashboard.error ? (
            <>
              <p>
                Status:{' '}
                <span className={online ? 'status-online' : 'status-offline'}>
                  {online ? 'Online' : 'Offline'}
                </span>
                {dashboard.stale ? <span className="stale-label">Stale</span> : null}
              </p>
              <p>
                Latest reading:{' '}
                {dashboard.measurement
                  ? formatReceivedAt(dashboard.measurement.receivedAt)
                  : 'No data'}
              </p>
              {dashboard.stale ? (
                <p className="banner" role="status">
                  The latest refresh failed. These readings may be out of date.
                  {dashboard.refreshError ? ` ${dashboard.refreshError}` : ''}
                </p>
              ) : null}
              <MeasurementCards measurement={dashboard.measurement} />
              <div className="chart-section">
                <h2>Recent temperature</h2>
                <TemperatureChart measurements={dashboard.series} />
              </div>
            </>
          ) : null}
        </section>
      </>
    );
  }

  return (
    <div className="page">
      <PageHeader
        title="Weather IoT"
        action={{ to: '/history', label: 'Reading history' }}
      />
      <main>{content}</main>
    </div>
  );
}
