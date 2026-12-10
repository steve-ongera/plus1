import { Link, NavLink } from "react-router-dom";

import { useAuth } from "../context/AuthContext";
import { useNotifications } from "../context/NotificationContext";
import { formatCount } from "../utils/format";
import Avatar from "./Avatar";

// `rail: true` items only show on desktop; phones reach them from the navbar.
const TABS = [
  { to: "/", label: "Home", icon: "house", end: true },
  { to: "/venues", label: "Venues", icon: "geo-alt" },
  { to: "/moments", label: "Moments", icon: "camera" },
  { to: "/linkups", label: "Link ups", icon: "people" },
  { to: "/notifications", label: "Notifications", icon: "bell", rail: true, badge: true },
  { to: "/safety", label: "Safety", icon: "shield-check", activeIcon: "shield-fill-check", rail: true },
];

/** Phone tab bar; becomes the left rail on desktop (see main.css). */
export default function BottomNav() {
  const { user } = useAuth();
  const { unreadCount } = useNotifications();

  return (
    <nav className="bottom-nav" aria-label="Main">
      <Link to="/" className="bottom-nav__brand brand" aria-label="Plus1 home">
        <span className="brand__mark" aria-hidden="true">+1</span>
        Plus1
      </Link>

      {TABS.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end={tab.end}
          className={`bottom-nav__link${tab.rail ? " bottom-nav__link--rail" : ""}`}
        >
          {({ isActive }) => (
            <>
              <i
                className={`bi bi-${isActive ? tab.activeIcon || `${tab.icon}-fill` : tab.icon}`}
                aria-hidden="true"
              />
              <span>{tab.label}</span>
              {tab.badge && unreadCount > 0 && (
                <span className="badge" aria-label={`${unreadCount} unread`}>
                  {formatCount(unreadCount)}
                </span>
              )}
            </>
          )}
        </NavLink>
      ))}

      <NavLink to="/profile" className="bottom-nav__link">
        <Avatar src={user?.avatar} name={user?.display_name} size="sm" />
        <span>Profile</span>
      </NavLink>
    </nav>
  );
}