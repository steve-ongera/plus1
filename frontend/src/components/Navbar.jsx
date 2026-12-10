import { Link, NavLink } from "react-router-dom";

import { useNotifications } from "../context/NotificationContext";
import { formatCount } from "../utils/format";

/** Phone top bar (hidden on desktop, where the left rail takes over). */
export default function Navbar() {
  const { unreadCount } = useNotifications();

  return (
    <header className="navbar">
      <Link to="/" className="brand" aria-label="Plus1 home">
        <span className="brand__mark" aria-hidden="true">+1</span>
        Plus1
      </Link>

      <nav className="navbar__actions" aria-label="Quick links">
        <NavLink to="/safety" className="btn-icon" aria-label="Safety">
          {({ isActive }) => (
            <i className={`bi ${isActive ? "bi-shield-fill-check" : "bi-shield-check"}`} aria-hidden="true" />
          )}
        </NavLink>

        <NavLink
          to="/notifications"
          className="btn-icon"
          aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications"}
        >
          {({ isActive }) => (
            <>
              <i className={`bi ${isActive ? "bi-bell-fill" : "bi-bell"}`} aria-hidden="true" />
              {unreadCount > 0 && <span className="badge">{formatCount(unreadCount)}</span>}
            </>
          )}
        </NavLink>
      </nav>
    </header>
  );
}