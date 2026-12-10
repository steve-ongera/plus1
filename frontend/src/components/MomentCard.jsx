import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { useAuth } from "../context/AuthContext";
import { getErrorMessage, momentsApi } from "../services/api";
import { mediaUrl, timeAgo, timeLeft } from "../utils/format";
import Avatar from "./Avatar";
import SafetyMenu from "./SafetyMenu";
import Sheet from "./Sheet";

/**
 * A 24-hour photo or video posted at a venue.
 * <MomentCard moment={m} onDeleted={(slug) => ...} onAuthorBlocked={(authorSlug) => ...} />
 * Videos: tap to play/pause, start muted, pause when scrolled off screen
 * (saves phone data and battery), `playsInline` so iOS doesn't go full screen.
 */
export default function MomentCard({ moment, onDeleted, onAuthorBlocked, showVenue = true }) {
  const { user } = useAuth();
  const isMine = user?.slug === moment.author?.slug;
  const isVideo = moment.kind === "VIDEO";
  const src = mediaUrl(moment.file);

  const videoRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = muted;
  }, [muted]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !("IntersectionObserver" in window)) return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting && !video.paused) video.pause();
      },
      { threshold: 0.25 }
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, [src]);

  function togglePlay() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  }

  async function remove() {
    setDeleting(true);
    setError("");
    try {
      await momentsApi.remove(moment.slug);
      setConfirmOpen(false);
      onDeleted?.(moment.slug);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  }

  const authorName = moment.author?.display_name || "Someone";
  const alt = moment.caption || `Moment by ${authorName} at ${moment.venue_name}`;

  return (
    <article className="moment">
      <header className="moment__head">
        <Link to={`/u/${moment.author?.slug}`} aria-label={`View ${authorName}’s profile`}>
          <Avatar src={moment.author?.avatar} name={authorName} size="sm" />
        </Link>
        <div className="grow">
          <Link to={`/u/${moment.author?.slug}`} className="text-sm fw-bold" style={{ color: "var(--text)" }}>
            {authorName}
          </Link>
          {showVenue && (
            <div className="moment__venue truncate">
              <Link to={`/venues/${moment.venue}`} style={{ color: "inherit" }}>
                {moment.venue_name}
              </Link>
            </div>
          )}
        </div>

        {isMine ? (
          <button
            type="button"
            className="btn-icon"
            aria-label="Delete moment"
            onClick={() => setConfirmOpen(true)}
          >
            <i className="bi bi-trash3" aria-hidden="true" />
          </button>
        ) : (
          <SafetyMenu
            user={moment.author}
            onBlocked={() => onAuthorBlocked?.(moment.author?.slug)}
          />
        )}
      </header>

      {isVideo ? (
        <div className="moment__video">
          <video
            ref={videoRef}
            className="moment__media"
            src={`${src}#t=0.1`}
            playsInline
            muted
            loop
            preload="metadata"
            onClick={togglePlay}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            aria-label={alt}
          />
          {!playing && (
            <button type="button" className="moment__play" onClick={togglePlay} aria-label="Play video">
              <i className="bi bi-play-circle-fill" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            className="moment__mute"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? "Turn sound on" : "Mute"}
          >
            <i className={`bi ${muted ? "bi-volume-mute-fill" : "bi-volume-up-fill"}`} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <img className="moment__media" src={src} alt={alt} loading="lazy" decoding="async" />
      )}

      {moment.caption && (
        <p className="moment__caption">
          <strong>{authorName}</strong> {moment.caption}
        </p>
      )}
      <div className="moment__meta">
        <span>{timeAgo(moment.created_at)}</span>
        <span>{timeLeft(moment.expires_at)}</span>
      </div>

      <Sheet open={confirmOpen} onClose={() => setConfirmOpen(false)} title="Delete this moment?">
        <div className="sheet__body stack">
          <p className="text-sm muted" style={{ margin: 0 }}>
            It disappears for everyone straight away. This can’t be undone.
          </p>
          {error && (
            <div className="alert alert--error" role="alert" style={{ margin: 0 }}>
              <i className="bi bi-exclamation-circle" aria-hidden="true" />
              {error}
            </div>
          )}
          <button type="button" className="btn btn-lg btn-block btn-danger-solid" disabled={deleting} onClick={remove}>
            {deleting ? <span className="btn-spinner" aria-label="Deleting" /> : "Delete"}
          </button>
          <button type="button" className="btn btn-ghost btn-block" onClick={() => setConfirmOpen(false)}>
            Cancel
          </button>
        </div>
      </Sheet>
    </article>
  );
}
