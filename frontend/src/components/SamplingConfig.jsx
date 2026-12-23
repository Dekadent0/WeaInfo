import { useEffect, useState } from 'react';
import { updateNodeConfig } from '../services/api.js';
import {
  appliedSummary,
  formatSampleCount,
  MODE_LABELS,
  parseSamplingInterval,
  preservedFixedInterval,
  requestedSummary,
  samplingControls,
  samplingEstimate,
  showsModeSelector,
} from '../services/sampling.js';

const STATUS_TEXT = {
  unknown: 'Unknown configuration. Settings can be applied after the device reports its current configuration.',
  synchronized: 'Synchronized',
  pending: 'Awaiting device confirmation',
  publish_failed: 'The command was not published. The requested configuration is saved and can be sent again.',
  conflict: 'The device reported a conflicting configuration for the same revision.',
  unsupported: 'Remote configuration is not supported for this node.',
};

export default function SamplingConfig({ nodeId, disabled, config, loading, error, onChange }) {
  const [text, setText] = useState('');
  const [mode, setMode] = useState('fixed');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    setText('');
    setMode('fixed');
    setTouched(false);
    setSubmitError('');
  }, [nodeId]);

  useEffect(() => {
    if (touched || !config || config.appliedIntervalSec == null) return;
    setText(preservedFixedInterval(config));
    const appliedMode = config.desiredRevision != null && config.desiredRevision > (config.appliedRevision ?? -1)
      ? (config.desiredSamplingMode ?? 'fixed')
      : (config.appliedSamplingMode ?? 'fixed');
    setMode(appliedMode === 'adaptive_precision' ? 'adaptive_precision' : appliedMode);
  }, [config, touched]);

  if (loading) return <section className="surface-card config-card"><p>Loading configuration…</p></section>;
  if (!config && error) {
    return <section className="surface-card config-card"><p className="banner banner-error">{error}</p></section>;
  }
  if (!config) return null;
  if (!config.supported) {
    return (
      <section className="surface-card config-card">
        <h2>Sampling configuration</h2>
        <p>{STATUS_TEXT.unsupported}</p>
      </section>
    );
  }

  const controls = samplingControls(config);
  const adaptiveSelected = mode === 'adaptive_energy' || mode === 'adaptive_precision';
  const parsed = parseSamplingInterval(adaptiveSelected ? preservedFixedInterval(config, text) : text, {
    min: controls.minIntervalSec,
    max: controls.maxIntervalSec,
  });
  const estimate = !adaptiveSelected && parsed.ok ? samplingEstimate(parsed.intervalSec) : null;
  const requestedMode = mode === 'adaptive_precision' ? null : mode;
  const unchanged = parsed.ok
    && requestedMode
    && config.status === 'synchronized'
    && requestedMode === (config.appliedSamplingMode ?? 'fixed')
    && parsed.intervalSec === config.appliedIntervalSec;
  const applyDisabled = busy
    || disabled
    || config.status === 'unknown'
    || !parsed.ok
    || !requestedMode
    || unchanged;
  const pending = config.status === 'pending' || config.status === 'publish_failed';
  const requested = pending ? requestedSummary(config) : null;
  const appliedDiffers = pending && (
    (config.desiredSamplingMode ?? 'fixed') !== (config.appliedSamplingMode ?? 'fixed')
    || config.desiredIntervalSec !== config.appliedIntervalSec
  );

  async function apply(event) {
    event.preventDefault();
    setTouched(true);
    if (!parsed.ok || !requestedMode) return;
    setBusy(true);
    setSubmitError('');
    try {
      const next = await updateNodeConfig(nodeId, {
        samplingIntervalSec: parsed.intervalSec,
        samplingMode: requestedMode,
      });
      onChange(next);
    } catch (err) {
      setSubmitError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="surface-card config-card">
      <h2>Sampling configuration</h2>
      <p>Applied configuration: {appliedSummary(config)}</p>
      <p className="node-meta">Status: {STATUS_TEXT[config.status] ?? config.status}</p>
      {appliedDiffers && requested ? <p>Requested configuration: {requested}</p> : null}
      {config.status === 'pending' ? (
        <p className="filter-note">
          Remote sensor settings are applied during the next successful communication session.
          This can take several minutes, or longer if the node is sleeping or disconnected.
        </p>
      ) : null}
      {disabled ? <p className="banner">This node is disabled, so its sampling configuration cannot be changed.</p> : null}
      {submitError ? <p className="banner banner-error">{submitError}</p> : null}
      <form className="dialog-form config-form" onSubmit={apply}>
        <div className="config-form-fields">
          {showsModeSelector(config) ? (
            <label className="form-field">
              Sampling mode
              <select
                value={mode === 'adaptive_precision' ? '' : mode}
                disabled={disabled || config.status === 'unknown'}
                onChange={(event) => {
                  setTouched(true);
                  setMode(event.target.value);
                }}
              >
                {mode === 'adaptive_precision' ? (
                  <option value="" disabled>Adaptive (precision)</option>
                ) : null}
                <option value="fixed">{MODE_LABELS.fixed}</option>
                <option value="adaptive_energy">{MODE_LABELS.adaptive_energy}</option>
              </select>
            </label>
          ) : null}
          {mode === 'adaptive_precision' ? (
            <p className="filter-note">The device is currently using adaptive precision mode.</p>
          ) : adaptiveSelected ? (
            <p className="filter-note">The sampling interval adjusts automatically between 15 and 300 seconds.</p>
          ) : (
            <>
              <label className="form-field sampling-interval-field">
                Sampling interval (seconds)
                <input
                  inputMode="numeric"
                  value={text}
                  disabled={disabled || config.status === 'unknown'}
                  onChange={(event) => {
                    setTouched(true);
                    setText(event.target.value);
                  }}
                />
              </label>
              {touched && !parsed.ok ? <p className="banner banner-error">{parsed.error}</p> : null}
              {estimate ? (
                <p className="filter-note">
                  {`${formatSampleCount(estimate.perHour)} measurements per hour, ${formatSampleCount(estimate.perDay)} per day.`}
                </p>
              ) : null}
            </>
          )}
        </div>
        <button type="submit" className="button-primary" disabled={applyDisabled}>
          {busy ? 'Applying…' : 'Apply settings'}
        </button>
      </form>
    </section>
  );
}
