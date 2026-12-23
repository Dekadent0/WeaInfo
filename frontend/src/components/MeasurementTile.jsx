import BatteryLevel from './BatteryLevel.jsx';

export default function MeasurementTile({ icon: Icon, label, value, title, level }) {
  const battery = level !== undefined;
  return (
    <article className="measure-tile" title={title}>
      <p className="measure-label">
        {battery ? null : <Icon size={15} aria-hidden="true" />}
        {label}
      </p>
      <p className="measure-value">
        {battery ? <BatteryLevel level={level} /> : null}
        {value}
      </p>
    </article>
  );
}
