import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { EmptyState, ErrorAlert } from "../components/Feedback";
import MomentCard from "../components/MomentCard";
import PageLoader from "../components/PageLoader";
import PersonCard from "../components/PersonCard";
import Sheet from "../components/Sheet";
import { getErrorMessage, isStatus, listOf, momentsApi, statusApi, venuesApi } from "../services/api";
import { mediaUrl } from "../utils/format";

const PEOPLE_REFRESH_MS = 45000;

/** People checked in here. Only visible to people checked in here too. */
function PeoplePanel({ venue, here }) {
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setError("");
      setPeople(listOf(await venuesApi.people(venue.slug)));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [venue.slug]);

  useEffect(() => {
    if (!here) return undefined;
    setLoading(true);
    load();
    // Refresh while the app is open and visible; pause in the background.
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, PEOPLE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [here, load]);

  if (!here) {
    return (
      <EmptyState
        icon="lock"
        title="Check in to see who’s here"
        text={`Only people checked in at ${venue.name} can see each other. Nobody sees your exact location.`}
      />
    );
  }
  if (loading) return <PageLoader />;

  return (
    <>
      <ErrorAlert onRetry={load}>{error}</ErrorAlert>
      {people.length ? (
        people.map((person) => (
          <PersonCard
            key={person.slug}
            person={person}
            venueSlug={venue.slug}
            onRemoved={(slug) => setPeople((list) => list.filter((p) => p.slug !== slug))}
          />
        ))
      ) : (
        <EmptyState
          icon="person"
          title="You’re the first one here"
          text="When other people check in, they’ll show up here and you can link up."
        />
      )}
    </>
  );
}

function MomentsPanel({ venue, here }) {
  const [moments, setMoments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setError("");
      setMoments(listOf(await momentsApi.list({ venue: venue.slug })));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [venue.slug]);

  useEffect(() => {
    load();
  }, [load]);

  const remove = (slug) => setMoments((list) => list.filter((m) => m.slug !== slug));
  const hideAuthor = (authorSlug) =>
    setMoments((list) => list.filter((m) => m.author?.slug !== authorSlug));

  if (loading) return <PageLoader />;

  return (
    <>
      {here && (
        <Link to={`/moments?venue=${venue.slug}&compose=1`} className="btn btn-outline btn-block" style={{ marginBottom: "var(--space-4)" }}>
          <i className="bi bi-plus-square" aria-hidden="true" /> Post a moment here
        </Link>
      )}
      <ErrorAlert onRetry={load}>{error}</ErrorAlert>
      {moments.length ? (
        moments.map((m) => (
          <MomentCard key={m.slug} moment={m} showVenue={false} onDeleted={remove} onAuthorBlocked={hideAuthor} />
        ))
      ) : (
        <EmptyState
          icon="camera"
          title="No moments yet"
          text={here ? "Share what it’s like here. Moments disappear after 24 hours." : "Photos and videos from today show up here."}
        />
      )}
    </>
  );
}

function GalleryPanel({ venue }) {
  const [open, setOpen] = useState(null);
  const media = venue.media || [];

  if (!media.length) {
    return <EmptyState icon="images" title="No photos yet" text="The venue hasn’t added photos." />;
  }

  return (
    <>
      <div className="media-grid">
        {media.map((item) => (
          <button
            key={item.id}
            type="button"
            className="media-grid__item"
            onClick={() => setOpen(item)}
            aria-label={item.caption || (item.kind === "VIDEO" ? "Play video" : "View photo")}
          >
            {item.kind === "VIDEO" ? (
              <>
                <video src={`${mediaUrl(item.file)}#t=0.1`} muted playsInline preload="metadata" />
                <i className="bi bi-play-fill media-grid__type" aria-hidden="true" />
              </>
            ) : (
              <img src={mediaUrl(item.file)} alt="" loading="lazy" decoding="async" />
            )}
          </button>
        ))}
      </div>

      <Sheet open={Boolean(open)} onClose={() => setOpen(null)} title={open?.caption || venue.name}>
        {open && (
          <div className="gallery-viewer">
            {open.kind === "VIDEO" ? (
              <video src={mediaUrl(open.file)} controls playsInline autoPlay />
            ) : (
              <img src={mediaUrl(open.file)} alt={open.caption || venue.name} />
            )}
          </div>
        )}
      </Sheet>
    </>
  );
}

const TABS = [
  { key: "people", label: "People", icon: "people" },
  { key: "moments", label: "Moments", icon: "camera" },
  { key: "gallery", label: "Photos", icon: "images" },
];

export default function VenueDetail() {
  const { slug } = useParams();
  const [venue, setVenue] = useState(null);
  const [status, setStatus] = useState(null);
  const [tab, setTab] = useState("people");
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  const load = useCallback(async () => {
    try {
      setError("");
      const [v, s] = await Promise.all([venuesApi.get(slug), statusApi.get()]);
      setVenue(v);
      setStatus(s);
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

  const here = Boolean(status?.is_active && status?.venue === slug);

  async function checkIn() {
    setBusy(true);
    setActionError("");
    try {
      setStatus(await venuesApi.checkIn(slug));
      setVenue(await venuesApi.get(slug)); // fresh headcount
      setTab("people");
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function checkOut() {
    setBusy(true);
    setActionError("");
    try {
      setStatus(await venuesApi.checkOut(slug));
      setVenue(await venuesApi.get(slug));
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <PageLoader />;
  if (notFound) {
    return (
      <EmptyState
        icon="geo-alt"
        title="Venue not found"
        text="It may have closed or been removed."
        action={<Link to="/venues" className="btn btn-primary">Browse venues</Link>}
      />
    );
  }
  if (!venue) return <ErrorAlert onRetry={load}>{error || "Couldn’t load this venue."}</ErrorAlert>;

  const place = [venue.address, venue.city].filter(Boolean).join(", ");
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${venue.latitude},${venue.longitude}`;

  return (
    <>
      <div className="venue-hero">
        {venue.cover_image ? (
          <img src={mediaUrl(venue.cover_image)} alt="" />
        ) : (
          <div className="venue-hero__placeholder" aria-hidden="true">
            <i className="bi bi-cup-straw" />
          </div>
        )}
      </div>

      <div className="page-head" style={{ marginBottom: "var(--space-2)" }}>
        <h1>{venue.name}</h1>
        {venue.is_sponsored && <span className="pill pill--sponsored">Sponsored</span>}
      </div>

      <div className="info-row">
        {place && (
          <span>
            <i className="bi bi-geo-alt" aria-hidden="true" /> {place}
          </span>
        )}
        <span className={venue.headcount ? "headcount" : ""}>
          <i className="bi bi-people-fill" aria-hidden="true" />{" "}
          {venue.headcount ? `${venue.headcount} here now` : "Nobody here yet"}
        </span>
      </div>

      {venue.description && <p className="text-sm">{venue.description}</p>}

      <ErrorAlert>{actionError}</ErrorAlert>

      <div className="action-row">
        {here ? (
          <button type="button" className="btn btn-secondary" onClick={checkOut} disabled={busy}>
            {busy ? <span className="btn-spinner" aria-label="Checking out" /> : <><i className="bi bi-box-arrow-right" aria-hidden="true" /> Check out</>}
          </button>
        ) : (
          <button type="button" className="btn btn-linkup" onClick={checkIn} disabled={busy}>
            {busy ? <span className="btn-spinner" aria-label="Checking in" /> : <><i className="bi bi-geo-alt-fill" aria-hidden="true" /> I’m here</>}
          </button>
        )}
        <a href={directions} className="btn btn-outline" target="_blank" rel="noreferrer">
          <i className="bi bi-sign-turn-right" aria-hidden="true" /> Directions
        </a>
      </div>

      {here && (
        <p className="text-xs muted" style={{ marginTop: "calc(var(--space-2) * -1)" }}>
          You’re checked in here. Your check-in ends on its own after a few hours.
        </p>
      )}

      <div className="tabs" role="tablist" aria-label="Venue sections">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            className="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
          >
            <i className={`bi bi-${t.icon}`} aria-hidden="true" /> {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel">
        {tab === "people" && <PeoplePanel venue={venue} here={here} />}
        {tab === "moments" && <MomentsPanel venue={venue} here={here} />}
        {tab === "gallery" && <GalleryPanel venue={venue} />}
      </div>
    </>
  );
}