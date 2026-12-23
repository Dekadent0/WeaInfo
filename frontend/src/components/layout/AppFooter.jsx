import { Link } from 'react-router-dom';
import { APP_VERSION } from '../../services/appInfo.js';

export default function AppFooter() {
  return (
    <footer className="app-footer">
      <p>WeaInfo <span className="footer-version">v{APP_VERSION}</span></p>
      <p className="footer-links">
        <Link to="/about">About</Link>
      </p>
    </footer>
  );
}
