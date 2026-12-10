import { Link } from "react-router-dom";

import { EmptyState } from "../components/Feedback";
import { useAuth } from "../context/AuthContext";

export default function NotFound() {
  const { user } = useAuth();

  const content = (
    <EmptyState
      icon="signpost-split"
      title="This page doesn’t exist"
      text="The link may be broken, or the page may have been removed."
      action={
        <Link to={user ? "/" : "/login"} className="btn btn-primary">
          {user ? "Go to home" : "Go to log in"}
        </Link>
      }
    />
  );

  return user ? content : <div className="auth-page">{content}</div>;
}
