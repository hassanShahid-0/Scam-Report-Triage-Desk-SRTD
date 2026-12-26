/** Error state with a retry button. */
export default function ErrorState({ error, onRetry }) {
  return (
    <div className="empty-state" role="alert">
      <i className="bi bi-exclamation-triangle text-danger" aria-hidden="true" />
      <p className="empty-title">This could not be loaded</p>
      <p className="mb-3">{error?.message ?? 'Something went wrong.'}</p>
      {onRetry && (
        <button type="button" className="btn btn-outline-primary btn-sm" onClick={onRetry}>
          <i className="bi bi-arrow-clockwise" aria-hidden="true" />
          Try again
        </button>
      )}
    </div>
  );
}
