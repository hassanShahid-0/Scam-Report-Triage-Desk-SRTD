import DataTable from './DataTable';
import ErrorState from './ErrorState';
import Pagination from './Pagination';
import { TableSkeleton } from './Skeleton';

/** The part of a list page below the filters: loading, error, nothing found, or the table with its pages. */
export default function ListResult({ list: { data, error, loading, refetch }, pager, loadingLabel, empty, ...table }) {
  if (error) return <div className="panel"><ErrorState error={error} onRetry={refetch} /></div>;
  if (!data) return <TableSkeleton label={loadingLabel} />;
  if (data.data.length === 0) return <div className="panel">{empty}</div>;
  return (
    <div aria-busy={loading} className={loading ? 'is-busy' : ''}>
      <DataTable rows={data.data} sort={pager.sort} onSort={(sort) => pager.update({ sort })} {...table} />
      <Pagination meta={data.meta} onPageChange={pager.setPage} onLimitChange={(limit) => pager.update({ limit })} />
    </div>
  );
}
