import { NavLink } from 'react-router-dom';
import { Cpu, History, Info, LayoutDashboard, Settings } from 'lucide-react';

const ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/history', label: 'Reading history', icon: History },
  { to: '/nodes', label: 'Nodes', icon: Cpu },
  { to: '/settings', label: 'Settings', icon: Settings },
  { to: '/about', label: 'About', icon: Info },
];

export default function AppSidebar({ open, onNavigate }) {
  return (
    <nav className={open ? 'sidebar is-open' : 'sidebar'} aria-label="Application">
      <ul>
        {ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.end}
                className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}
                onClick={onNavigate}
              >
                <Icon size={18} aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
