import { useEffect, useRef, useState } from 'react';
import HistoryFilters from '../components/HistoryFilters.jsx';
import NodeHistoryCard from '../components/NodeHistoryCard.jsx';
import { useNodes } from '../hooks/useNodes.js';
import { downloadMeasurementCsv } from '../services/api.js';
import { orderNodesForDashboard } from '../services/nodeLayout.js';
import { validateHistoryFilter } from '../services/timeRange.js';

function sameSelection(left, right) {
  if (left.length !== right.length) return false;
  const rightIds = new Set(right);
  return left.every((id) => rightIds.has(id));
}

export default function HistoryPage() {
  const { nodes, loading, error } = useNodes();
  const orderedNodes = orderNodesForDashboard(nodes);
  const [chosenIds, setChosenIds] = useState(null);
  const [draftFrom, setDraftFrom] = useState('');
  const [draftTo, setDraftTo] = useState('');
  const [applied, setApplied] = useState(null);
  const [notice, setNotice] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const exportingRef = useRef(false);

  useEffect(() => {
    document.title = 'Reading history · WeaInfo';
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(timer);
  }, []);

  const selectedIds = chosenIds ?? orderedNodes.map((node) => node.id);
  const visibleNodes = applied
    ? orderedNodes.filter((node) => applied.nodeIds.includes(node.id))
    : orderedNodes;
  const draft = validateHistoryFilter({
    from: draftFrom,
    to: draftTo,
    nodeIds: selectedIds,
  });
  const appliedNodeIds = applied ? applied.nodeIds : orderedNodes.map((node) => node.id);
  const controlsDiffer = draft.ok && (
    draft.from !== (applied?.from ?? null)
    || draft.to !== (applied?.to ?? null)
    || !sameSelection(draft.nodeIds, appliedNodeIds)
  );

  function toggleNode(nodeId) {
    setNotice(null);
    setChosenIds((current) => {
      const base = current ?? orderedNodes.map((node) => node.id);
      return base.includes(nodeId)
        ? base.filter((id) => id !== nodeId)
        : [...base, nodeId];
    });
  }

  function changeFrom(value) {
    setDraftFrom(value);
    setNotice(null);
  }

  function changeTo(value) {
    setDraftTo(value);
    setNotice(null);
  }

  function handleApply(event) {
    event.preventDefault();
    const validation = validateHistoryFilter({
      from: draftFrom,
      to: draftTo,
      nodeIds: selectedIds,
    });
    if (!validation.ok) {
      setNotice({ type: 'error', text: validation.error });
      return;
    }
    setApplied({
      nodeIds: validation.nodeIds,
      from: validation.from,
      to: validation.to,
    });
    setNotice(null);
  }

  function handleReset() {
    setChosenIds(null);
    setDraftFrom('');
    setDraftTo('');
    setApplied(null);
    setNotice(null);
  }

  async function handleExport() {
    if (exportingRef.current) return;
    const validation = validateHistoryFilter({
      from: draftFrom,
      to: draftTo,
      nodeIds: selectedIds,
    });
    if (!validation.ok) {
      setNotice({ type: 'error', text: validation.error });
      return;
    }

    exportingRef.current = true;
    setExporting(true);
    setNotice(null);
    try {
      await downloadMeasurementCsv({
        nodeIds: validation.nodeIds,
        from: validation.from,
        to: validation.to,
      });
      setNotice({ type: 'info', text: 'Download started.' });
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      exportingRef.current = false;
      setExporting(false);
    }
  }

  return (
    <>
      <header className="page-heading">
        <h1>Reading history</h1>
        <p>View historical readings and export the current filtered range to CSV.</p>
      </header>
      {loading ? <p>Loading nodes…</p> : null}
      {error ? <p className="banner banner-error">{error}</p> : null}
      {!loading && !error && orderedNodes.length === 0 ? <p>No sensor nodes are registered.</p> : null}
      {!loading && !error && orderedNodes.length > 0 ? (
        <>
          <HistoryFilters
            nodes={orderedNodes}
            from={draftFrom}
            to={draftTo}
            selectedIds={selectedIds}
            onFromChange={changeFrom}
            onToChange={changeTo}
            onToggleNode={toggleNode}
            onApply={handleApply}
            onReset={handleReset}
            onExport={handleExport}
            exporting={exporting}
            notice={notice}
            controlsDiffer={controlsDiffer}
          />
          <div className="history-grid">
            {visibleNodes.map((node) => (
              <NodeHistoryCard
                key={`${node.id}|${applied?.from ?? ''}|${applied?.to ?? ''}`}
                node={node}
                from={applied?.from ?? null}
                to={applied?.to ?? null}
                now={now}
              />
            ))}
          </div>
        </>
      ) : null}
    </>
  );
}
