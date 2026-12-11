import { Download, Filter } from 'lucide-react';
import DateTimePicker from './DateTimePicker.jsx';
import NodeMultiSelect from './NodeMultiSelect.jsx';

export default function HistoryFilters({
  nodes,
  from,
  to,
  selectedIds,
  onFromChange,
  onToChange,
  onToggleNode,
  onApply,
  onReset,
  onExport,
  exporting,
  notice,
  controlsDiffer,
}) {
  return (
    <form className="surface-card history-filters" onSubmit={onApply}>
      <h2>
        <Filter size={16} aria-hidden="true" />
        Filter readings
      </h2>
      <div className="history-filter-fields">
        <DateTimePicker id="filter-from" label="From" value={from} onChange={onFromChange} />
        <DateTimePicker id="filter-to" label="To" value={to} onChange={onToChange} />
        <NodeMultiSelect nodes={nodes} selectedIds={selectedIds} onToggleNode={onToggleNode} />
        <div className="history-filter-actions">
          <button
            type="button"
            className="button-primary"
            onClick={onExport}
            disabled={exporting}
            aria-busy={exporting}
          >
            <Download size={16} aria-hidden="true" />
            {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
          <button type="submit">Apply filters</button>
          <button type="button" onClick={onReset}>Reset</button>
        </div>
      </div>
      <p className="filter-note">
        Export CSV downloads every stored reading for the selected nodes and times,
        including readings that are not on screen. From and To are your local time.
        The file records each server reception time in UTC.
      </p>
      {controlsDiffer ? (
        <p className="filter-note" role="status">
          These controls differ from the tables below. Apply filters to show the same selection,
          or export now to use the controls as they are.
        </p>
      ) : null}
      {exporting ? <p role="status">Preparing the CSV file…</p> : null}
      {notice ? (
        <p className={notice.type === 'error' ? 'banner banner-error' : 'banner'} role="status">
          {notice.text}
        </p>
      ) : null}
    </form>
  );
}
