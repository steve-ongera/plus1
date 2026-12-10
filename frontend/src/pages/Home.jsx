import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { EmptyState, ErrorAlert } from "../components/Feedback";
import PageLoader from "../components/PageLoader";
import StatusToggle from "../components/StatusToggle";
import VenueCard from "../components/VenueCard";
import { useAuth } from "../context/AuthContext";
import { useSocketEvent } from "../context/NotificationContext";
import { getErrorMessage, linkupsApi, listOf, statusApi, venuesApi } from "../services/api";

/** Set status, see where you're checked in, busy venues, pending requests. */
export default function Home() {
  const { user } = useAuth();
  const [status, setStatus] = useState(null);
  const [busyVenues, setBusyVenues] = useState([]);
  const [incoming, setIncoming] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [checkingOut, setCheckingOut] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const [s, venues, requests] = await Promise.all([
        statusApi.get(),
        venuesApi.list().catch(() => null),
        linkupsApi.list("incoming").catch(() => null),
      ]);
      setStatus(s);
      setBusyVenues(
        listOf(venues)
          .filter((v) => v.headcount > 0)
          .sort((a, b) => b.headcount - a.headcount)
          .slice(0, 5)
      );
      setIncoming(requests ? requests.count ?? listOf(requests).length : 0);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useSocketEvent("linkup.received", () => setIncoming((n) => n + 1));

  async function checkOut() {
    setCheckingOut(true);
    try {
      setStatus(await venuesApi.checkOut(status.venue));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setCheckingOut(false);
    }
  }

  if (loading) return <PageLoader />;

  const out = status && status.intent !== "IN";

  return (
    <>
      <div className="page-head">
        <h1>Hi, {user?.display_name}</h1>
      </div>

      <ErrorAlert onRetry={load}>{error}</ErrorAlert>

      {user?.is_ghost && (
        <Link to="/profile" className="banner-link">
          <i className="bi bi-incognito" aria-hidden="true" />
          <span className="grow">Ghost Mode is on. Nobody can see you, and you can’t check in.</span>
          <i className="bi bi-chevron-right" aria-hidden="true" />
        </Link>
      )}

      {incoming > 0 && (
        <Link to="/linkups?box=incoming" className="banner-link">
          <i className="bi bi-person-plus-fill accent" aria-hidden="true" />
          <span className="grow">
            {incoming === 1 ? "1 person wants to link up" : `${incoming} people want to link up`}
          </span>
          <i className="bi bi-chevron-right" aria-hidden="true" />
        </Link>
      )}

      <section className="section">
        <StatusToggle status={status} onChange={setStatus} />
      </section>

      {out && status.venue && (
        <section className="section card stack">
          <div className="row">
            <i className="bi bi-geo-alt-fill accent" style={{ fontSize: "1.5rem" }} aria-hidden="true" />
            <div className="grow">
              <div className="text-xs muted">Checked in at</div>
              <div className="fw-bold truncate">{status.venue_name}</div>
            </div>
          </div>
          <div className="action-row" style={{ margin: 0 }}>
            <Link to={`/venues/${status.venue}`} className="btn btn-primary">
              See who’s here
            </Link>
            <button type="button" className="btn btn-secondary" onClick={checkOut} disabled={checkingOut}>
              {checkingOut ? <span className="btn-spinner" aria-label="Checking out" /> : "Check out"}
            </button>
          </div>
        </section>
      )}

      {out && !status.venue && !user?.is_ghost && (
        <section className="section">
          <Link to="/venues" className="btn btn-linkup btn-lg btn-block">
            <i className="bi bi-geo-alt-fill" aria-hidden="true" /> Check in at a venue
          </Link>
        </section>
      )}

      <section className="section">
        <div className="section__head">
          <h2>Busy right now</h2>
          <Link to="/venues" className="text-sm">See all</Link>
        </div>
        {busyVenues.length ? (
          busyVenues.map((venue) => <VenueCard key={venue.slug} venue={venue} />)
        ) : (
          <EmptyState
            icon="cup-straw"
            title="Nobody’s checked in yet"
            text="Be the first. When people check in, the busiest venues show up here."
            action={<Link to="/venues" className="btn btn-outline">Browse venues</Link>}
          />
        )}
      </section>
    </>
  );
}