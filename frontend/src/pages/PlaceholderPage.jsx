import { useEffect } from 'react';

export default function PlaceholderPage({ title, message }) {
  useEffect(() => {
    document.title = `${title} · WeaInfo`;
  }, [title]);

  return (
    <>
      <header className="page-heading">
        <h1>{title}</h1>
        <p>{message || 'This section is not available yet.'}</p>
      </header>
    </>
  );
}
