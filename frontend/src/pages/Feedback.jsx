/** Shared error and empty states so every page explains what happened and what to do. */
export function ErrorAlert({ children, onRetry }) {
  if (!children) return null;
  return (
    <div className="alert alert--error" role="alert">
      <i className="bi bi-exclamation-circle" aria-hidden="true" />
      <span className="grow">{children}</span>
      {onRetry && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({ icon = "inbox", title, text, action }) {
  return (
    <div className="empty">
      <div className="empty__icon" aria-hidden="true">
        <i className={`bi bi-${icon}`} />
      </div>
      {title && <p className="empty__title">{title}</p>}
      {text && <p className="empty__text">{text}</p>}
      {action}
    </div>
  );
}
