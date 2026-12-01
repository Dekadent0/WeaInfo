/**
 * Current station order. Nodes that are not listed keep the API order and
 * appear after these stations, so a later indoor or outdoor layout can change
 * this list without touching the cards or the API client.
 */
const DASHBOARD_NODE_ORDER = ['central-01', 'sensor-01'];

const LINE_COLORS = ['#24574a', '#3d5a80', '#8a5a3a', '#6b4c7a', '#3f6f8a'];

export function orderNodesForDashboard(nodes) {
  const rank = new Map(DASHBOARD_NODE_ORDER.map((id, index) => [id, index]));
  return nodes
    .map((node, index) => ({ node, index }))
    .sort((left, right) => {
      const leftRank = rank.has(left.node.id)
        ? rank.get(left.node.id)
        : DASHBOARD_NODE_ORDER.length + left.index;
      const rightRank = rank.has(right.node.id)
        ? rank.get(right.node.id)
        : DASHBOARD_NODE_ORDER.length + right.index;
      return leftRank - rightRank;
    })
    .map((entry) => entry.node);
}

export function nodeLineColor(index) {
  return LINE_COLORS[index % LINE_COLORS.length];
}
