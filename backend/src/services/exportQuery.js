const NODE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

function invalid(error) {
  return { ok: false, error };
}

function parseTimestamp(value, name) {
  if (typeof value !== 'string' || value.trim() === '') {
    return invalid(`Invalid ${name} timestamp.`);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return invalid(`Invalid ${name} timestamp.`);
  }
  return { ok: true, value: date };
}

function readNodeIds(value) {
  if (value === undefined || value === null || value === '') {
    return invalid('Select at least one node.');
  }
  if (!Array.isArray(value) && typeof value !== 'string') {
    return invalid('Invalid node identifier.');
  }

  const parts = Array.isArray(value) ? value : [value];
  const nodeIds = [];
  const seen = new Set();

  for (const part of parts) {
    if (typeof part !== 'string') return invalid('Invalid node identifier.');
    for (const piece of part.split(',')) {
      const id = piece.trim();
      if (!id) continue;
      if (!NODE_ID_PATTERN.test(id)) {
        return invalid(`Invalid node identifier "${id}".`);
      }
      if (!seen.has(id)) {
        seen.add(id);
        nodeIds.push(id);
      }
    }
  }

  if (nodeIds.length === 0) return invalid('Select at least one node.');
  if (nodeIds.length > 100) return invalid('Too many node identifiers.');
  return { ok: true, value: nodeIds };
}

export function parseExportQuery(query) {
  const nodes = readNodeIds(query.nodes);
  if (!nodes.ok) return nodes;

  let from = null;
  if (query.from !== undefined) {
    if (Array.isArray(query.from)) return invalid('Invalid from timestamp.');
    const parsed = parseTimestamp(query.from, 'from');
    if (!parsed.ok) return parsed;
    from = parsed.value;
  }

  let to = null;
  if (query.to !== undefined) {
    if (Array.isArray(query.to)) return invalid('Invalid to timestamp.');
    const parsed = parseTimestamp(query.to, 'to');
    if (!parsed.ok) return parsed;
    to = parsed.value;
  }

  if (from && to && from.getTime() > to.getTime()) {
    return invalid('from must be earlier than or equal to to.');
  }

  return {
    ok: true,
    nodeIds: nodes.value,
    from,
    to,
  };
}
