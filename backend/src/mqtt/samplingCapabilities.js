export const SAMPLING_MODES = new Set(['fixed', 'adaptive_energy', 'adaptive_precision']);
export const REQUESTABLE_MODES = new Set(['fixed', 'adaptive_energy']);
export const ADAPTIVE_MIN_INTERVAL_SEC = 15;
export const ADAPTIVE_MAX_INTERVAL_SEC = 300;
export const DEFAULT_MIN_INTERVAL_SEC = 5;
export const DEFAULT_MAX_INTERVAL_SEC = 3600;

const CAPABILITIES = {
  'central-01': {
    modes: ['fixed'],
    minIntervalSec: 5,
    maxIntervalSec: 3600,
  },
  'sensor-01': {
    modes: ['fixed', 'adaptive_energy'],
    minIntervalSec: 5,
    maxIntervalSec: 3600,
  },
  'sensor-02': {
    modes: ['fixed'],
    minIntervalSec: 30,
    maxIntervalSec: 3600,
  },
};

export function normalizeSamplingMode(value) {
  if (value == null || value === '') return { ok: true, value: 'fixed' };
  if (typeof value !== 'string' || !SAMPLING_MODES.has(value)) {
    return { ok: false, reason: 'Sampling mode must be fixed, adaptive_energy, or adaptive_precision.' };
  }
  return { ok: true, value };
}

export function capabilitiesForNode(nodeId) {
  return CAPABILITIES[nodeId] ?? null;
}

export function isConfigurableNode(nodeId) {
  return capabilitiesForNode(nodeId) != null;
}

export function isAdaptiveMode(mode) {
  return mode === 'adaptive_energy' || mode === 'adaptive_precision';
}

export function expectedMaxIntervalSec(appliedIntervalSec, samplingMode) {
  if (isAdaptiveMode(samplingMode)) return ADAPTIVE_MAX_INTERVAL_SEC;
  if (Number.isInteger(appliedIntervalSec) && appliedIntervalSec >= DEFAULT_MIN_INTERVAL_SEC) {
    return appliedIntervalSec;
  }
  return null;
}

export function validateReportedConfig(nodeId, { intervalSec, samplingMode, revision }) {
  const capabilities = capabilitiesForNode(nodeId);
  if (!capabilities) {
    return { ok: false, reason: `Configuration is not supported for "${nodeId}"` };
  }
  if (revision === 0 && (intervalSec !== 60 || samplingMode !== 'fixed')) {
    return { ok: false, reason: 'Revision 0 is valid only for a 60 second fixed interval' };
  }
  if (intervalSec < capabilities.minIntervalSec || intervalSec > capabilities.maxIntervalSec) {
    return {
      ok: false,
      reason: `Sampling interval must be an integer from ${capabilities.minIntervalSec} to ${capabilities.maxIntervalSec} seconds`,
    };
  }
  if (samplingMode === 'adaptive_precision') {
    if (nodeId !== 'sensor-01') {
      return { ok: false, reason: `Node "${nodeId}" does not support adaptive sampling` };
    }
  } else if (!capabilities.modes.includes(samplingMode)) {
    return { ok: false, reason: `Node "${nodeId}" does not support ${samplingMode} sampling` };
  }
  return { ok: true };
}

export function validateRequestedConfig(nodeId, { intervalSec, samplingMode }) {
  if (samplingMode === 'adaptive_precision') {
    return { ok: false, error: 'adaptive_precision cannot be requested.' };
  }
  if (!REQUESTABLE_MODES.has(samplingMode)) {
    return { ok: false, error: 'Select a supported sampling mode.' };
  }
  const capabilities = capabilitiesForNode(nodeId);
  if (!capabilities) {
    return { ok: false, error: 'Remote configuration is not supported for this node.' };
  }
  if (!capabilities.modes.includes(samplingMode)) {
    return { ok: false, error: 'This node does not support the selected sampling mode.' };
  }
  if (!Number.isInteger(intervalSec)
    || intervalSec < capabilities.minIntervalSec
    || intervalSec > capabilities.maxIntervalSec) {
    return {
      ok: false,
      error: `Sampling interval must be an integer from ${capabilities.minIntervalSec} to ${capabilities.maxIntervalSec} seconds.`,
    };
  }
  return { ok: true };
}

export function presentCapabilities(nodeId) {
  const capabilities = capabilitiesForNode(nodeId);
  if (!capabilities) return null;
  return {
    modes: [...capabilities.modes],
    minIntervalSec: capabilities.minIntervalSec,
    maxIntervalSec: capabilities.maxIntervalSec,
    adaptiveMinIntervalSec: capabilities.modes.includes('adaptive_energy')
      ? ADAPTIVE_MIN_INTERVAL_SEC
      : null,
    adaptiveMaxIntervalSec: capabilities.modes.includes('adaptive_energy')
      ? ADAPTIVE_MAX_INTERVAL_SEC
      : null,
  };
}
