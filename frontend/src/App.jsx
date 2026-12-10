/**
 * Plus1 app shell.
 *
 * - Every page is lazy() loaded.
 * - <Suspense> shows PageLoader: full-screen for public pages, inline inside the
 *   layout so the navbar and bottom nav stay visible while a page downloads.
 * - Guarded = ProtectedRoute (signed in? allowed role?) -> Suspense -> page.
 * - AuthProvider is outermost; NotificationProvider lives inside the shell
 *   because it needs the signed-in user to open the WebSocket.
 *
 * Contracts the components below are expected to follow:
 *   useAuth()        -> { user, loading, login, logout, register, refreshUser }
 *   <ProtectedRoute roles?={[...]}>children</ProtectedRoute>
 *                    -> loading: <PageLoader fullScreen />
 *                       no user: <Navigate to="/login" state={{ from: location }} />
 *                       wrong role: <Navigate to="/" />
 *   <PageLoader fullScreen? />
 *   <AppLayout />    -> Navbar + <Outlet /> + BottomNav
 */
import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";

import AppLayout from "./components/AppLayout";
import PageLoader from "./components/PageLoader";
import ProtectedRoute from "./components/ProtectedRoute";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { NotificationProvider } from "./context/NotificationContext";

// ---------------------------------------------------------------------------
// Lazy pages
// --------------------
// -------------------------------------------------------
const Login = lazy(() => import("./pages/Login"));
const Register = lazy(() => import("./pages/Register"));
const Home = lazy(() => import("./pages/Home"));
const Venues = lazy(() => import("./pages/Venues"));
const VenueDetail = lazy(() => import("./pages/VenueDetail"));
const Moments = lazy(() => import("./pages/Moments"));
const LinkUps = lazy(() => import("./pages/LinkUps"));
const Chat = lazy(() => import("./pages/Chat"));
const Notifications = lazy(() => import("./pages/Notifications"));
const Profile = lazy(() => import("./pages/Profile"));
const PublicProfile = lazy(() => import("./pages/PublicProfile"));
const Safety = lazy(() => import("./pages/Safety"));
const NotFound = lazy(() => import("./pages/NotFound"));

// Mirrors User.Role in api/models.py
export const ROLES = Object.freeze({
  USER: "USER",
  VENUE_OWNER: "VENUE_OWNER",
  ADMIN: "ADMIN",
});

// ---------------------------------------------------------------------------
// Route wrappers
// ---------------------------------------------------------------------------

/** Signed-in (and optionally role-checked) page with an inline loader. */
function Guarded({ roles, children }) {
  return (
    <ProtectedRoute roles={roles}>
      <Suspense fallback={<PageLoader />}>{children}</Suspense>
    </ProtectedRoute>
  );
}

/** Login / Register: signed-in users go back where they came from. */
function PublicOnly({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <PageLoader fullScreen />;
  if (user) {
    const from = location.state?.from?.pathname || "/";
    return <Navigate to={from} replace />;
  }
  return <Suspense fallback={<PageLoader fullScreen />}>{children}</Suspense>;
}

/** The signed-in app frame: live notifications + navbar + bottom nav. */
function Shell() {
  return (
    <ProtectedRoute>
      <NotificationProvider>
        <AppLayout />
      </NotificationProvider>
    </ProtectedRoute>
  );
}

/** Unknown paths: inside the shell when signed in, full-screen otherwise. */
function FallbackFrame() {
  const { user, loading } = useAuth();
  if (loading) return <PageLoader fullScreen />;
  if (user) {
    return (
      <NotificationProvider>
        <AppLayout />
      </NotificationProvider>
    );
  }
  return <Outlet />;
}

function NotFoundPage() {
  const { user } = useAuth();
  return (
    <Suspense fallback={<PageLoader fullScreen={!user} />}>
      <NotFound />
    </Suspense>
  );
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------
function AppRoutes() {
  return (
    <Routes>
      {/* Public */}
      <Route path="/login" element={<PublicOnly><Login /></PublicOnly>} />
      <Route path="/register" element={<PublicOnly><Register /></PublicOnly>} />

      {/* Signed-in app */}
      <Route element={<Shell />}>
        <Route index element={<Guarded><Home /></Guarded>} />
        <Route path="venues" element={<Guarded><Venues /></Guarded>} />
        <Route path="venues/:slug" element={<Guarded><VenueDetail /></Guarded>} />
        <Route path="moments" element={<Guarded><Moments /></Guarded>} />
        <Route path="linkups" element={<Guarded><LinkUps /></Guarded>} />
        <Route path="chat/:linkupId" element={<Guarded><Chat /></Guarded>} />
        <Route path="notifications" element={<Guarded><Notifications /></Guarded>} />
        <Route path="profile" element={<Guarded><Profile /></Guarded>} />
        {/* /api/users/<slug>/ requires auth, so profiles live inside the shell */}
        <Route path="u/:slug" element={<Guarded><PublicProfile /></Guarded>} />
        <Route path="safety" element={<Guarded><Safety /></Guarded>} />

        {/* Later: venue owner dashboard
        <Route
          path="owner"
          element={<Guarded roles={[ROLES.VENUE_OWNER, ROLES.ADMIN]}><OwnerDashboard /></Guarded>}
        /> */}

        {/* Old links */}
        <Route path="home" element={<Navigate to="/" replace />} />
        <Route path="me" element={<Navigate to="/profile" replace />} />
      </Route>

      {/* 404 */}
      <Route element={<FallbackFrame />}>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}