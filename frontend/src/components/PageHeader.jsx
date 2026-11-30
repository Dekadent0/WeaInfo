import { Link } from 'react-router-dom';

export default function PageHeader({ title, action }) {
  return (
    <header className="page-header">
      <h1>{title}</h1>
      {action ? (
        <Link className="button-link" to={action.to}>
          {action.label}
        </Link>
      ) : null}
    </header>
  );
}
