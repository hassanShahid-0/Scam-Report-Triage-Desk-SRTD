import { Link } from 'react-router-dom';
import ErrorState from './ErrorState';

/**
 * Instead of a details page: "not found" and "no access" lead back to the list, other errors can be tried
 * again. 400 means that the id in the address is not an id at all.
 */
export default function PageError({ error, onRetry, what, back }) {
  if (![400, 403, 404].includes(error.status)) return <div className="panel"><ErrorState error={error} onRetry={onRetry} /></div>;
  return (
    <div className="panel">
      <div className="panel-body text-center py-5">
        <h1 className="h4">{error.status === 403 ? `You cannot open this ${what}` : `This ${what} was not found`}</h1>
        <p className="text-muted-strong">{error.status === 400 ? 'Check the address of this page.' : error.message}</p>
        <Link to={back.to} className="btn btn-primary">Back to {back.label.toLowerCase()}</Link>
      </div>
    </div>
  );
}
