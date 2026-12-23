export const MODE_LABELS = {
  fixed: 'Fixed interval',
  adaptive_energy: 'Adaptive',
  adaptive_precision: 'Adaptive (precision)',
};

export function parseSamplingInterval(value, { min = 5, max = 3600 } = {}) {
  const text = String(value ?? '').trim();
  if (!/^\d+$/.test(text)) {
    return { ok: false, error: `Enter a whole number of seconds from ${min} to ${max}.` };
  }
  const intervalSec = Number(text);
  if (intervalSec < min || intervalSec > max) {
    return { ok: false, error: `Enter a whole number of seconds from ${min} to ${max}.` };
  }
  return { ok: true, intervalSec };
}

export function samplingEstimate(intervalSec) {
  return {
    perHour: 3600 / intervalSec,
    perDay: 86400 / intervalSec,
  };
}

export function formatSampleCount(value) {
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(1);
}

export function selectableModes(config) {
  return config?.capabilities?.modes ?? ['fixed'];
}

export function showsModeSelector(config) {
  return selectableModes(config).includes('adaptive_energy');
}

export function preservedFixedInterval(config, fallback = '') {
  if (Number.isInteger(config?.desiredIntervalSec)) return String(config.desiredIntervalSec);
  if (Number.isInteger(config?.appliedIntervalSec)) return String(config.appliedIntervalSec);
  return fallback;
}

export function appliedSummary(config) {
  if (!config || (config.appliedSamplingMode == null && config.appliedIntervalSec == null)) {
    return 'Unknown';
  }
  if (config.appliedSamplingMode === 'adaptive_energy') {
    return 'Adaptive, adjusting between 15 and 300 seconds';
  }
  if (config.appliedSamplingMode === 'adaptive_precision') {
    return 'Adaptive (precision)';
  }
  return config.appliedIntervalSec == null ? 'Unknown' : `${config.appliedIntervalSec} s`;
}

export function requestedSummary(config) {
  if (!config) return null;
  if (config.desiredSamplingMode === 'adaptive_energy') return 'Adaptive';
  if (config.desiredSamplingMode === 'adaptive_precision') return 'Adaptive (precision)';
  if (config.desiredIntervalSec == null) return null;
  return `${config.desiredIntervalSec} s`;
}

export function samplingControls(config) {
  const modes = selectableModes(config);
  return {
    showModeSelector: modes.includes('adaptive_energy'),
    modes,
    minIntervalSec: config?.capabilities?.minIntervalSec ?? 5,
    maxIntervalSec: config?.capabilities?.maxIntervalSec ?? 3600,
  };
}
