import { useEffect } from 'react';
import HistoryColumn from '../components/HistoryColumn.jsx';
import PageHeader from '../components/PageHeader.jsx';
import { useNodes } from '../hooks/useNodes.js';

export default function HistoryPage() {
  const { nodes, loading, error } = useNodes();

  useEffect(() => {
    document.title = 'Reading history · Weather IoT';
  }, []);

  return (
    <div className="page">
      <PageHeader
        title="Reading history"
        action={{ to: '/', label: 'Back to dashboard' }}
      />
      <main>
        {loading ? <p>Loading nodes…</p> : null}
        {error ? <p className="banner banner-error">{error}</p> : null}
        {!loading && !error && nodes.length === 0 ? <p>No sensor nodes are registered.</p> : null}
        {!loading && !error && nodes.length > 0 ? (
          <div className="history-columns">
            {nodes.map((node) => (
              <HistoryColumn key={node.id} node={node} />
            ))}
          </div>
        ) : null}
      </main>
    </div>
  );
}
