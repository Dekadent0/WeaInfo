import { useEffect } from 'react';

export default function AboutPage() {
  useEffect(() => {
    document.title = 'About · WeaInfo';
  }, []);

  return (
    <>
      <header className="page-heading">
        <h1>About</h1>
        <p>WeaInfo stores and displays environmental measurements from a local sensor network.</p>
      </header>
      <section className="surface-card info-card">
        <h2>Hardware</h2>
        <ul>
          <li>ESP32-C3 central gateway</li>
          <li>nRF52840 weather sensor nodes with SHT40 and BME280 sensors</li>
          <li>nRF52840 air quality sensor nodes with SHT40, SCD40 and SGP40 sensors</li>
        </ul>
      </section>
      <section className="surface-card info-card">
        <h2>Communication and sampling</h2>
        <ul>
          <li>Remote nodes send measurements to the gateway over BLE.</li>
          <li>The gateway publishes telemetry and configuration over MQTT.</li>
          <li>Nodes can use fixed-interval sampling. Compatible weather nodes can also use adaptive sampling.</li>
        </ul>
      </section>
      <section className="surface-card info-card">
        <h2>Application</h2>
        <p>
          The dashboard, reading history and node pages show stored measurements, node status and
          sampling configuration. This installation is a local monitoring application.
        </p>
      </section>
    </>
  );
}
