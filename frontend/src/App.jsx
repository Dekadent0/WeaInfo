import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import DashboardPage from './pages/DashboardPage.jsx';
import HistoryPage from './pages/HistoryPage.jsx';

function NotFoundPage() {
  return (
    <div className="page">
      <main>
        <h1>Page not found</h1>
        <p>This address is not part of the weather monitor.</p>
        <Link className="button-link" to="/">Back to dashboard</Link>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/history" element={<HistoryPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  );
}
