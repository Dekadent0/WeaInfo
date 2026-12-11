import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, X } from 'lucide-react';
import { useAnchoredPosition } from './useAnchoredPosition.js';

export default function NodeMultiSelect({ nodes, selectedIds, onToggleNode }) {
  const labelId = useId();
  const anchorRef = useRef(null);
  const menuRef = useRef(null);
  const [open, setOpen] = useState(false);
  const position = useAnchoredPosition(open, anchorRef, 240);

  useEffect(() => {
    if (!open) return undefined;

    function onPointerDown(event) {
      const target = event.target;
      if (anchorRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    }

    function onKeyDown(event) {
      if (event.key === 'Escape') setOpen(false);
    }

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const menu = open && position ? (
    <div
      className="picker-popover node-menu"
      ref={menuRef}
      role="group"
      aria-labelledby={labelId}
      style={{ top: position.top, left: position.left, width: Math.max(position.width, 240) }}
    >
      {nodes.map((node) => (
        <label key={node.id}>
          <input
            type="checkbox"
            checked={selectedIds.includes(node.id)}
            onChange={() => onToggleNode(node.id)}
          />
          {node.name}
        </label>
      ))}
    </div>
  ) : null;

  return (
    <div className="field node-select" ref={anchorRef}>
      <span id={labelId}>Nodes</span>
      <div className="node-select-control">
        {selectedIds.length === 0 ? <span className="node-placeholder">Select nodes</span> : null}
        {nodes.filter((node) => selectedIds.includes(node.id)).map((node) => (
          <span className="node-chip" key={node.id}>
            {node.name}
            <button
              type="button"
              aria-label={`Remove ${node.name}`}
              onClick={() => onToggleNode(node.id)}
            >
              <X size={12} />
            </button>
          </span>
        ))}
        <button
          type="button"
          className="node-select-toggle"
          aria-labelledby={labelId}
          aria-expanded={open}
          onClick={() => setOpen((current) => !current)}
        >
          <ChevronDown size={16} />
        </button>
      </div>
      {menu ? createPortal(menu, document.body) : null}
    </div>
  );
}
