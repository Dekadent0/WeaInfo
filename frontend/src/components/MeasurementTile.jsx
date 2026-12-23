export default function MeasurementTile({ icon: Icon, label, value, title }) {
  return (
    <article className="measure-tile" title={title}>
      <p className="measure-label">
        <Icon size={15} aria-hidden="true" />
        {label}
      </p>
      <p className="measure-value">{value}</p>
    </article>
  );
}
