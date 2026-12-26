import DashboardCard from './DashboardCard';

/**
 * A row of dashboard cards. items: the properties of each DashboardCard.
 * columns: cards per row on wide screens, normally all of them.
 */
export default function StatStrip({ items, label, columns = items.length, className = 'mb-4' }) {
  return (
    <div className={`stat-grid ${className}`} style={{ '--columns': columns }} role="group" aria-label={label}>
      {items.map((item) => <DashboardCard key={item.label} {...item} />)}
    </div>
  );
}
