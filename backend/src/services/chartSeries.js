export const DEFAULT_INTERVAL_MS = 60 * 1000;
export const UNKNOWN_CONFIG_INTERVAL_MS = 300 * 1000;
export const ADAPTIVE_MAX_INTERVAL_MS = 300 * 1000;
export const GAP_FACTOR = 3;
export const CADENCE_NEIGHBORS = 8;
export const CHART_TARGET_POINTS = 1500;

function lowerMedian(values) {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

function comparePoints(left, right) {
  if (left.time !== right.time) return left.time - right.time;
  if (left.id === right.id) return 0;
  if (/^\d+$/.test(left.id) && /^\d+$/.test(right.id)) {
    const leftId = BigInt(left.id);
    const rightId = BigInt(right.id);
    if (leftId === rightId) return 0;
    return leftId < rightId ? -1 : 1;
  }
  return left.id < right.id ? -1 : 1;
}

export function fallbackIntervalMs(appliedIntervalSec, samplingMode = null) {
  if (samplingMode === 'adaptive_energy' || samplingMode === 'adaptive_precision') {
    return ADAPTIVE_MAX_INTERVAL_MS;
  }
  if (Number.isInteger(appliedIntervalSec) && appliedIntervalSec >= 5 && appliedIntervalSec <= 3600) {
    return appliedIntervalSec * 1000;
  }
  // Without an applied configuration the chart uses a conservative 300 second
  // cadence. That avoids false gaps for adaptive or slow nodes, but it can hide
  // short outages on nodes that were sampling faster than 300 seconds.
  return UNKNOWN_CONFIG_INTERVAL_MS;
}

function sideSamples(deltas, index, direction) {
  const samples = [];
  for (let step = 1; step <= CADENCE_NEIGHBORS; step += 1) {
    const cursor = index + direction * step;
    if (cursor < 0 || cursor >= deltas.length) break;
    if (deltas[cursor] > 0) samples.push(deltas[cursor]);
  }
  return samples;
}

function clusterCadence(samples, fallbackMs) {
  const positive = samples.filter((value) => value > 0);
  if (positive.length < 2) return fallbackMs;
  let kept = positive;
  for (let pass = 0; pass < 4; pass += 1) {
    const mid = lowerMedian(kept);
    const next = kept.filter((value) => value <= GAP_FACTOR * mid);
    if (next.length < 2 || next.length === kept.length) break;
    kept = next;
  }
  if (kept.length < 2) return fallbackMs;
  return lowerMedian(kept);
}

function isGap(deltas, index, fallbackMs) {
  const delta = deltas[index];
  if (!(delta > 0)) return false;
  const left = clusterCadence(sideSamples(deltas, index, -1), fallbackMs);
  const right = clusterCadence(sideSamples(deltas, index, 1), fallbackMs);
  return delta > GAP_FACTOR * Math.max(left, right);
}

export function splitByGaps(points, fallbackMs) {
  if (points.length === 0) return [];
  const ordered = [...points].sort(comparePoints);
  const deltas = [];
  for (let index = 1; index < ordered.length; index += 1) {
    deltas.push(ordered[index].time - ordered[index - 1].time);
  }
  const segments = [[ordered[0]]];
  for (let index = 0; index < deltas.length; index += 1) {
    if (isGap(deltas, index, fallbackMs)) segments.push([ordered[index + 1]]);
    else segments[segments.length - 1].push(ordered[index + 1]);
  }
  return segments;
}

function extremum(points) {
  const mean = points.reduce((sum, point) => sum + point.value, 0) / points.length;
  let chosen = points[0];
  let best = Math.abs(points[0].value - mean);
  for (const point of points) {
    const score = Math.abs(point.value - mean);
    if (score > best) {
      best = score;
      chosen = point;
    }
  }
  return chosen;
}

function spreadIndexes(count, target) {
  const chosen = [];
  const seen = new Set();
  for (let slot = 0; slot < target; slot += 1) {
    const index = Math.min(count - 1, Math.floor((slot * count) / target));
    if (!seen.has(index)) {
      seen.add(index);
      chosen.push(index);
    }
  }
  if (chosen.length < target) {
    for (let index = 0; index < count && chosen.length < target; index += 1) {
      if (!seen.has(index)) {
        seen.add(index);
        chosen.push(index);
      }
    }
    chosen.sort((left, right) => left - right);
  }
  return chosen;
}

function budgetsFor(lengths, target) {
  const total = lengths.reduce((sum, length) => sum + length, 0);
  const budgets = lengths.map((length) => Math.min(length, Math.max(1, Math.floor((target * length) / total))));
  let used = budgets.reduce((sum, budget) => sum + budget, 0);

  const room = lengths.map((length, index) => ({ index, left: length - budgets[index] }))
    .filter((entry) => entry.left > 0)
    .sort((left, right) => right.left - left.left);
  let cursor = 0;
  while (used < target && room.length > 0) {
    const entry = room[cursor % room.length];
    if (entry.left <= 0) {
      room.splice(cursor % room.length, 1);
      continue;
    }
    budgets[entry.index] += 1;
    entry.left -= 1;
    used += 1;
    cursor += 1;
  }

  while (used > target) {
    let index = -1;
    for (let cursorIndex = 0; cursorIndex < budgets.length; cursorIndex += 1) {
      if (budgets[cursorIndex] > 1 && (index < 0 || budgets[cursorIndex] > budgets[index])) {
        index = cursorIndex;
      }
    }
    if (index < 0) break;
    budgets[index] -= 1;
    used -= 1;
  }
  return budgets;
}

function addPoint(selected, point, budget) {
  if (!point || selected.has(point.id) || selected.size >= budget) return;
  selected.set(point.id, point);
}

function downsampleSegment(points, budget) {
  if (budget >= points.length) return points.slice();
  if (budget <= 1) return [extremum(points)];

  const selected = new Map();
  const minimum = points.reduce((best, point) => (point.value < best.value ? point : best));
  const maximum = points.reduce((best, point) => (point.value > best.value ? point : best));
  addPoint(selected, minimum, budget);
  addPoint(selected, maximum, budget);
  addPoint(selected, points[0], budget);
  addPoint(selected, points[points.length - 1], budget);

  const start = points[0].time;
  const end = points[points.length - 1].time;
  const span = Math.max(1, end - start);
  const bucketCount = Math.max(1, budget);
  for (let bucket = 0; bucket < bucketCount && selected.size < budget; bucket += 1) {
    const low = start + (span * bucket) / bucketCount;
    const high = start + (span * (bucket + 1)) / bucketCount;
    const group = points.filter((point, index) => {
      if (index === 0 || index === points.length - 1) return false;
      const starts = point.time >= low;
      const ends = bucket === bucketCount - 1 ? point.time <= high : point.time < high;
      return starts && ends;
    });
    if (group.length === 0) continue;
    const groupMin = group.reduce((best, point) => (point.value < best.value ? point : best));
    const groupMax = group.reduce((best, point) => (point.value > best.value ? point : best));
    addPoint(selected, groupMin, budget);
    addPoint(selected, groupMax, budget);
  }

  return [...selected.values()].sort(comparePoints);
}

export function reduceSegments(segments, target = CHART_TARGET_POINTS) {
  const total = segments.reduce((sum, segment) => sum + segment.length, 0);
  if (total <= target) return { segments, downsampled: false };

  if (segments.length >= target) {
    return {
      downsampled: true,
      segments: spreadIndexes(segments.length, target).map((index) => [extremum(segments[index])]),
    };
  }

  const budgets = budgetsFor(segments.map((segment) => segment.length), target);
  return {
    downsampled: true,
    segments: segments.map((segment, index) => downsampleSegment(segment, budgets[index])),
  };
}

export function buildNodeChart(points, appliedIntervalSec, options = {}) {
  const finite = points.filter((point) => Number.isFinite(point.time) && Number.isFinite(point.value));
  const segments = splitByGaps(finite, fallbackIntervalMs(appliedIntervalSec, options.samplingMode));
  const reduced = reduceSegments(segments, options.target ?? CHART_TARGET_POINTS);
  return {
    downsampled: reduced.downsampled,
    segments: reduced.segments,
  };
}
