import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import Avatar from "../components/Avatar";
import { EmptyState, ErrorAlert } from "../components/Feedback";
import PageLoader from "../components/PageLoader";
import SafetyMenu from "../components/SafetyMenu";
import { useAuth } from "../context/AuthContext";
import { authApi, getErrorMessage, isStatus } from "../services/api";

export default function PublicProfile() {
  const { slug } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setError("");
      setProfile(await authApi.publicProfile(slug));
    } catch (err) {
      if (isStatus(err, 404)) setNotFound(true);
      else setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    setLoading(true);
    setNotFound(false);
    load();
  }, [load]);

  if (loading) return <PageLoader />;
  // Blocked users and Ghost Mode both return 404 on purpose: same message for both.
  if (notFound) {
    return (
      <EmptyState
        icon="person-x"
        title="This profile isn’t available"
        text="The account may be hidden or no longer exists."
        action={<button type="button" className="btn btn-primary" onClick={() => navigate(-1)}>Go back</button>}
      />
    );
  }
  if (!profile) return <ErrorAlert onRetry={load}>{error || "Couldn’t load this profile."}</ErrorAlert>;

  const isMe = profile.slug === user?.slug;

  return (
    <>
      <div className="page-head" style={{ justifyContent: "flex-start" }}>
        <button type="button" className="btn-icon" aria-label="Go back" onClick={() => navigate(-1)}>
          <i className="bi bi-chevron-left" aria-hidden="true" />
        </button>
        <h1 className="grow truncate" style={{ fontSize: "var(--fs-lg)" }}>{profile.display_name}</h1>
        {!isMe && <SafetyMenu user={profile} onBlocked={() => navigate("/", { replace: true })} />}
      </div>

      <div className="public-profile">
        <Avatar src={profile.avatar} name={profile.display_name} size="xl" />
        <h2 className="profile-head__name">{profile.display_name}</h2>
        {profile.bio ? (
          <p className="profile-head__bio">{profile.bio}</p>
        ) : (
          <p className="text-sm muted">No bio yet.</p>
        )}

        {isMe ? (
          <>
            <p className="text-xs muted">This is how other people see your profile.</p>
            <Link to="/profile" className="btn btn-outline">Edit profile</Link>
          </>
        ) : (
          <p className="text-sm muted" style={{ maxWidth: "34ch" }}>
            To link up with {profile.display_name}, check in at the same venue and tap Link up on
            their card.
          </p>
        )}
      </div>
    </>
  );
}