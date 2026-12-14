import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext.jsx';
import RequireSession from './auth/RequireSession.jsx';
import AppLayout from './components/layout/AppLayout.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import HistoryPage from './pages/HistoryPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import NodeDetailPage from './pages/NodeDetailPage.jsx';
import NodesPage from './pages/NodesPage.jsx';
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
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<RequireSession />}>
            <Route element={<AppLayout />}>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/nodes" element={<NodesPage />} />
              <Route path="/nodes/:nodeId" element={<NodeDetailPage />} />
              <Route path="/settings" element={<PlaceholderPage title="Settings" />} />
              <Route path="/about" element={<PlaceholderPage title="About" />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
