import { listChartMeasurements, listChartNodes } from '../repositories/chartRepository.js';
import { CHART_METRICS, CHART_RANGES, parseChartQuery } from './chartQuery.js';
import { buildNodeChart } from './chartSeries.js';

function presentPoint(point) {
  return {
    id: point.id,
    receivedAt: point.receivedAt,
    value: point.value,
  };
}

export async function getMeasurementChart(pool, query, now = new Date()) {
  const parsed = parseChartQuery(query);
  if (!parsed.ok) return { ok: false, status: 400, error: parsed.error };

  const registered = await listChartNodes(pool, parsed.nodeIds);
  const known = new Map(registered.map((node) => [node.id, node]));
  const unknown = parsed.nodeIds.find((id) => !known.has(id));
  if (unknown) {
    return { ok: false, status: 400, error: `Unknown node identifier "${unknown}".` };
  }

  const to = new Date(now);
  const from = new Date(to.getTime() - CHART_RANGES[parsed.range]);
  const rows = await listChartMeasurements(pool, {
    nodeIds: parsed.nodeIds,
    column: CHART_METRICS[parsed.metric].column,
    from,
    to,
  });

  const byNode = new Map(parsed.nodeIds.map((id) => [id, []]));
  for (const row of rows) {
    const bucket = byNode.get(row.nodeId);
    if (bucket) bucket.push(row);
  }

  let downsampled = false;
  const nodes = parsed.nodeIds.map((id) => {
    const node = known.get(id);
    const chart = buildNodeChart(byNode.get(id), node.appliedIntervalSec, {
      samplingMode: node.appliedSamplingMode,
    });
    if (chart.downsampled) downsampled = true;
    return {
      id: node.id,
      name: node.name,
      appliedIntervalSec: node.appliedIntervalSec,
      appliedSamplingMode: node.appliedSamplingMode,
      downsampled: chart.downsampled,
      segments: chart.segments.map((segment) => ({
        points: segment.map(presentPoint),
      })),
    };
  });

  return {
    ok: true,
    chart: {
      metric: parsed.metric,
      unit: CHART_METRICS[parsed.metric].unit,
      range: parsed.range,
      from: from.toISOString(),
      to: to.toISOString(),
      downsampled,
      nodes,
    },
  };
}
