import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";

import BottomNav from "./BottomNav";
import Navbar from "./Navbar";

function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);
  return online;
}

/**
 * The signed-in frame.
 * Phones: top navbar + content + bottom tab bar. Chat hides the tab bar so the
 * keyboard and message box get the whole screen.
 * Desktop (960px+): CSS turns the bottom nav into a left rail.
 */
export default function AppLayout() {
  const { pathname } = useLocation();
  const online = useOnline();
  const immersive = pathname.startsWith("/chat/");

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className={`app-shell${immersive ? " app-shell--immersive" : ""}`}>
      <a href="#main" className="skip-link">
        Skip to content
      </a>

      <Navbar />

      {!online && (
        <div className="offline-bar" role="status">
          <i className="bi bi-wifi-off" aria-hidden="true" />
          You’re offline. Plus1 will reconnect when you’re back.
        </div>
      )}

      <main id="main" className="app-main" tabIndex={-1}>
        <Outlet />
      </main>

      <BottomNav />
    </div>
  );
}