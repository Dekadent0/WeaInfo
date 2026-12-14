import { useEffect, useState } from 'react';
import { updateNodeConfig } from '../services/api.js';
import {
  formatSampleCount,
  parseSamplingInterval,
  SAMPLING_PRESETS,
  samplingEstimate,
} from '../services/sampling.js';

const STATUS_TEXT = {
  unknown: 'Unknown configuration. Settings can be applied after the device reports its current interval.',
  synchronized: 'Synchronized',
  pending: 'Awaiting device confirmation',
  publish_failed: 'The command was not published. The requested interval is saved and can be sent again.',
  conflict: 'The device reported conflicting intervals for the same revision.',
  unsupported: 'Remote configuration is not supported for this node.',
};

export default function SamplingConfig({ nodeId, disabled, config, loading, error, onChange }) {
  const [text, setText] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState('');

  useEffect(() => {
    setText('');
    setTouched(false);
    setSubmitError('');
  }, [nodeId]);

  useEffect(() => {
    if (touched || !config || config.appliedIntervalSec == null) return;
    setText(String(config.appliedIntervalSec));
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

  const parsed = parseSamplingInterval(text);
  const estimate = parsed.ok ? samplingEstimate(parsed.intervalSec) : null;
  const unchanged = parsed.ok
    && config.status === 'synchronized'
    && parsed.intervalSec === config.appliedIntervalSec;
  const applyDisabled = busy
    || disabled
    || config.status === 'unknown'
    || !parsed.ok
    || unchanged;
  const requested = config.desiredIntervalSec != null
    && config.desiredIntervalSec !== config.appliedIntervalSec
    && (config.status === 'pending' || config.status === 'publish_failed');

  async function apply(event) {
    event.preventDefault();
    setTouched(true);
    if (!parsed.ok) return;
    setBusy(true);
    setSubmitError('');
    try {
      const next = await updateNodeConfig(nodeId, parsed.intervalSec);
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
      <p>
        Applied interval: {config.appliedIntervalSec == null ? 'Unknown' : `${config.appliedIntervalSec} s`}
      </p>
      <p className="node-meta">Status: {STATUS_TEXT[config.status] ?? config.status}</p>
      {requested ? <p>Requested interval: {config.desiredIntervalSec} s</p> : null}
      {config.status === 'pending' ? (
        <p className="filter-note">A disconnected device can apply the retained command after it reconnects.</p>
      ) : null}
      {disabled ? <p className="banner">This node is disabled, so its sampling interval cannot be changed.</p> : null}
      {submitError ? <p className="banner banner-error">{submitError}</p> : null}
      <form className="dialog-form" onSubmit={apply}>
        <div className="preset-row">
          {SAMPLING_PRESETS.map((seconds) => (
            <button
              key={seconds}
              type="button"
              aria-pressed={text === String(seconds)}
              disabled={disabled || config.status === 'unknown'}
              onClick={() => {
                setTouched(true);
                setText(String(seconds));
              }}
            >
              {seconds} s
            </button>
          ))}
        </div>
        <label className="form-field">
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
        <button type="submit" className="button-primary" disabled={applyDisabled}>
          {busy ? 'Applying…' : 'Apply settings'}
        </button>
      </form>
    </section>
  );
}
