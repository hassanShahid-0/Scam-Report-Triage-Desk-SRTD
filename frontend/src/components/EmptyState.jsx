/** Empty state: tells the user what to do next. */
export default function EmptyState({ icon = 'inbox', title, children, action }) {
  return (
    <div className="empty-state">
      <i className={`bi bi-${icon}`} aria-hidden="true" />
      <p className="empty-title">{title}</p>
      {children && <p className="mb-3">{children}</p>}
      {action}
    </div>
  );
}
