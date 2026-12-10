import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { EmptyState, ErrorAlert } from "../components/Feedback";
import PageLoader from "../components/PageLoader";
import { notificationIcon, notificationLink, useNotifications } from "../context/NotificationContext";
import { timeAgo } from "../utils/format";

export default function Notifications() {
  const { items, unreadCount, loading, error, hasMore, refresh, loadMore, markRead, markAllRead } =
    useNotifications();
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    refresh();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function more() {
    setLoadingMore(true);
    await loadMore();
    setLoadingMore(false);
  }

  return (
    <>
      <div className="page-head">
        <h1>Notifications</h1>
        {unreadCount > 0 && (
          <button type="button" className="btn btn-ghost" onClick={markAllRead}>
            Mark all read
          </button>
        )}
      </div>

      <ErrorAlert onRetry={refresh}>{error}</ErrorAlert>

      {loading && !items.length ? (
        <PageLoader />
      ) : !items.length ? (
        <EmptyState
          icon="bell"
          title="You’re all caught up"
          text="Link up requests, accepted link ups and new messages show up here."
        />
      ) : (
        <ul className="list">
          {items.map((n) => (
            <li key={n.id}>
              <Link
                to={notificationLink(n)}
                className={`notification${n.is_read ? "" : " notification--unread"}`}
                onClick={() => !n.is_read && markRead([n.id])}
              >
                <span className="notification__icon" aria-hidden="true">
                  <i className={`bi bi-${notificationIcon(n.kind)}`} />
                </span>
                <span className="grow" style={{ minWidth: 0 }}>
                  <span className="text-sm fw-bold" style={{ display: "block" }}>
                    {n.title}
                    {!n.is_read && <span className="sr-only"> (unread)</span>}
                  </span>
                  {n.body && <span className="text-sm" style={{ display: "block" }}>{n.body}</span>}
                  <span className="text-xs muted">{timeAgo(n.created_at)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {hasMore && (
        <div className="load-more">
          <button type="button" className="btn btn-secondary" onClick={more} disabled={loadingMore}>
            {loadingMore ? <span className="btn-spinner" aria-label="Loading" /> : "Load older"}
          </button>
        </div>
      )}
    </>
  );
}