import { Link } from 'react-router-dom';
import { APP_VERSION } from '../../services/appInfo.js';

export default function AppFooter() {
  return (
    <footer className="app-footer">
      <p>WeaInfo <span className="footer-version">v{APP_VERSION}</span></p>
      <p className="footer-links">
        <span title="Not available">Documentation</span>
        <span title="Not available">Support</span>
        <Link to="/about">About</Link>
      </p>
    </footer>
  );
}
