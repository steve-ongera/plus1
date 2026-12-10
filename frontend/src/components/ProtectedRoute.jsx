import { Navigate, Outlet, useLocation } from "react-router-dom";

import { useAuth } from "../context/AuthContext";
import PageLoader from "./PageLoader";

/**
 * <ProtectedRoute>               signed-in users only
 * <ProtectedRoute roles={[...]}> signed-in users with one of these roles
 * Works with children or as a layout route (renders <Outlet/>).
 */
export default function ProtectedRoute({ roles, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <PageLoader fullScreen />;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (roles?.length && !roles.includes(user.role)) return <Navigate to="/" replace />;

  return children ?? <Outlet />;
}