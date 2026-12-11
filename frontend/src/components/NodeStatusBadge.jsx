import { Wifi, WifiOff } from 'lucide-react';

export default function NodeStatusBadge({ online }) {
  return (
    <span className={online ? 'status-badge online' : 'status-badge offline'}>
      {online ? <Wifi size={14} aria-hidden="true" /> : <WifiOff size={14} aria-hidden="true" />}
      {online ? 'Online' : 'Offline'}
    </span>
  );
}
