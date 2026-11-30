import { formatBatteryVolts, formatNumber } from '../services/format.js';

export default function MeasurementCards({ measurement }) {
  const cards = [
    {
      label: 'Temperature',
      value: measurement ? `${formatNumber(measurement.temperature)} °C` : 'No data',
    },
    {
      label: 'Humidity',
      value: measurement ? `${formatNumber(measurement.humidity)} %RH` : 'No data',
    },
    {
      label: 'Pressure',
      value: measurement ? `${formatNumber(measurement.pressure)} hPa` : 'No data',
    },
    {
      label: 'Battery',
      value: measurement ? `${formatBatteryVolts(measurement.batteryMv)} V` : 'No data',
    },
  ];

  return (
    <div className="cards">
      {cards.map((card) => (
        <article className="card" key={card.label}>
          <p className="card-label">{card.label}</p>
          <p className="card-value">{card.value}</p>
        </article>
      ))}
    </div>
  );
}
