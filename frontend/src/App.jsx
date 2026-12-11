import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import AppLayout from './components/layout/AppLayout.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import HistoryPage from './pages/HistoryPage.jsx';
import PlaceholderPage from './pages/PlaceholderPage.jsx';

function NotFoundPage() {
  return (
    <>
      <header className="page-heading">
        <h1>Page not found</h1>
        <p>This address is not part of WeaInfo.</p>
      </header>
      <Link className="button-link" to="/">Back to dashboard</Link>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/nodes" element={<PlaceholderPage title="Nodes" />} />
          <Route path="/settings" element={<PlaceholderPage title="Settings" />} />
          <Route path="/about" element={<PlaceholderPage title="About" />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
