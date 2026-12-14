import { CircleOff, Radio, Wifi, WifiOff } from 'lucide-react';

const STATUS = {
  online: { label: 'Online', icon: Wifi, className: 'online' },
  offline: { label: 'Offline', icon: WifiOff, className: 'offline' },
  disabled: { label: 'Disabled', icon: CircleOff, className: 'disabled' },
  nodata: { label: 'No data', icon: Radio, className: 'nodata' },
};

export default function NodeStatusBadge({ presence = 'offline' }) {
  const status = STATUS[presence] ?? STATUS.offline;
  const Icon = status.icon;
  return (
    <span className={`status-badge ${status.className}`}>
      <Icon size={14} aria-hidden="true" />
      {status.label}
    </span>
  );
}
