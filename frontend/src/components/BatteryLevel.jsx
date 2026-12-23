const LABELS = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

const SEGMENTS = {
  high: 3,
  medium: 2,
  low: 1,
};

export default function BatteryLevel({ level }) {
  if (!level || !LABELS[level]) return null;
  const filled = SEGMENTS[level];
  return (
    <span className={`battery-level battery-level-${level}`} title={`Approximate battery level: ${LABELS[level]}`}>
      <svg width="32" height="16" viewBox="0 0 32 16" aria-hidden="true">
        <rect x="1" y="2" width="27" height="12" rx="2.4" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <rect x="28.4" y="5.4" width="2.4" height="5.2" rx="0.8" fill="currentColor" />
        {[0, 1, 2].map((index) => (
          <rect
            key={index}
            x={3.3 + index * 7.7}
            y="4.3"
            width="6.5"
            height="7.4"
            rx="1"
            fill={index < filled ? 'currentColor' : 'none'}
            stroke={index < filled ? 'none' : 'currentColor'}
            strokeWidth={index < filled ? 0 : 1}
            opacity={index < filled ? 1 : 0.35}
          />
        ))}
      </svg>
      <span className="sr-only">{LABELS[level]} battery level</span>
    </span>
  );
}
