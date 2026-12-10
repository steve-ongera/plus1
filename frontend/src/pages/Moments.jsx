import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { EmptyState, ErrorAlert } from "../components/Feedback";
import MediaUploader from "../components/MediaUploader";
import MomentCard from "../components/MomentCard";
import PageLoader from "../components/PageLoader";
import Sheet from "../components/Sheet";
import { getErrorMessage, listOf, momentsApi, statusApi } from "../services/api";
import { vibrate } from "../utils/format";

const MAX_CAPTION = 200;

/** Feed of 24-hour moments + posting one at the venue you're checked in at. */
export default function Moments() {
  const [params, setParams] = useSearchParams();
  const venueFilter = params.get("venue");
  const composeRequested = params.get("compose") === "1";

  const [status, setStatus] = useState(null);
  const [moments, setMoments] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

  const [composerOpen, setComposerOpen] = useState(false);
  const [file, setFile] = useState(null);
  const [caption, setCaption] = useState("");
  const [progress, setProgress] = useState(null);
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState("");

  useEffect(() => {
    statusApi.get().then(setStatus).catch(() => {});
  }, []);

  useEffect(() => {
    if (composeRequested) setComposerOpen(true);
  }, [composeRequested]);

  const fetchPage = useCallback(
    async (pageNumber) => {
      try {
        setError("");
        const data = await momentsApi.list({ venue: venueFilter || undefined, page: pageNumber });
        const list = listOf(data);
        setMoments((prev) => (pageNumber === 1 ? list : [...prev, ...list]));
        setHasMore(Boolean(data?.next));
        setPage(pageNumber);
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [venueFilter]
  );

  useEffect(() => {
    setLoading(true);
    fetchPage(1);
  }, [fetchPage]);

  const myVenue = status?.is_active && status.venue ? { slug: status.venue, name: status.venue_name } : null;

  function setFilter(slug) {
    const next = new URLSearchParams(params);
    if (slug) next.set("venue", slug);
    else next.delete("venue");
    next.delete("compose");
    setParams(next, { replace: true });
  }

  function closeComposer(force = false) {
    if (posting && force !== true) return; // don't lose an upload in progress
    setComposerOpen(false);
    setPostError("");
    if (composeRequested) {
      const next = new URLSearchParams(params);
      next.delete("compose");
      setParams(next, { replace: true });
    }
  }

  async function post(event) {
    event.preventDefault();
    if (!file || !myVenue) return;
    setPosting(true);
    setPostError("");
    setProgress(0);
    try {
      const created = await momentsApi.create(
        { venue: myVenue.slug, file, caption: caption.trim() },
        {
          onUploadProgress: (e) => {
            if (e.total) setProgress(Math.min(99, (e.loaded / e.total) * 100));
          },
        }
      );
      if (!venueFilter || venueFilter === myVenue.slug) setMoments((list) => [created, ...list]);
      setFile(null);
      setCaption("");
      setPosting(false);
      setProgress(null);
      vibrate(15);
      closeComposer(true);
    } catch (err) {
      setPostError(getErrorMessage(err));
      setPosting(false);
      setProgress(null);
    }
  }

  const removeMoment = (slug) => setMoments((list) => list.filter((m) => m.slug !== slug));
  const hideAuthor = (authorSlug) => setMoments((list) => list.filter((m) => m.author?.slug !== authorSlug));

  return (
    <>
      <div className="page-head">
        <h1>Moments</h1>
        <button type="button" className="btn btn-primary" onClick={() => setComposerOpen(true)}>
          <i className="bi bi-plus-lg" aria-hidden="true" /> Post
        </button>
      </div>

      <div className="chips" role="group" aria-label="Show moments from" style={{ marginBottom: "var(--space-4)" }}>
        <button type="button" className="chip" aria-pressed={!venueFilter} onClick={() => setFilter(null)}>
          Everywhere
        </button>
        {myVenue && (
          <button
            type="button"
            className="chip"
            aria-pressed={venueFilter === myVenue.slug}
            onClick={() => setFilter(myVenue.slug)}
          >
            <i className="bi bi-geo-alt-fill" aria-hidden="true" /> {myVenue.name}
          </button>
        )}
        {venueFilter && venueFilter !== myVenue?.slug && (
          <button type="button" className="chip" aria-pressed="true" onClick={() => setFilter(null)}>
            This venue <i className="bi bi-x" aria-hidden="true" />
          </button>
        )}
      </div>

      <ErrorAlert onRetry={() => fetchPage(1)}>{error}</ErrorAlert>

      {loading ? (
        <PageLoader />
      ) : moments.length ? (
        <>
          {moments.map((m) => (
            <MomentCard key={m.slug} moment={m} onDeleted={removeMoment} onAuthorBlocked={hideAuthor} />
          ))}
          {hasMore && (
            <div className="load-more">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={loadingMore}
                onClick={() => {
                  setLoadingMore(true);
                  fetchPage(page + 1);
                }}
              >
                {loadingMore ? <span className="btn-spinner" aria-label="Loading" /> : "Load more"}
              </button>
            </div>
          )}
        </>
      ) : (
        <EmptyState
          icon="camera"
          title="No moments right now"
          text="Photos and videos from venues show up here and disappear after 24 hours."
          action={
            <button type="button" className="btn btn-outline" onClick={() => setComposerOpen(true)}>
              Post the first one
            </button>
          }
        />
      )}

      <Sheet open={composerOpen} onClose={closeComposer} title="New moment">
        {myVenue ? (
          <form className="sheet__body stack" onSubmit={post}>
            <div className="row text-sm">
              <i className="bi bi-geo-alt-fill accent" aria-hidden="true" />
              <span className="grow truncate">Posting at <strong>{myVenue.name}</strong></span>
            </div>

            <MediaUploader value={file} onChange={setFile} disabled={posting} progress={progress} />

            <div>
              <label className="sr-only" htmlFor="moment-caption">Caption</label>
              <input
                id="moment-caption"
                className="input"
                value={caption}
                maxLength={MAX_CAPTION}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Write a caption (optional)"
                disabled={posting}
                enterKeyHint="done"
              />
            </div>

            <ErrorAlert>{postError}</ErrorAlert>

            <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={!file || posting}>
              {posting ? <span className="btn-spinner" aria-label="Posting" /> : "Share moment"}
            </button>
            <p className="text-xs muted text-center" style={{ margin: 0 }}>
              Visible for 24 hours, then deleted for good.
            </p>
          </form>
        ) : (
          <div className="sheet__body">
            <EmptyState
              icon="geo-alt"
              title="Check in to post"
              text="Moments are shared from the venue you’re at, so check in there first."
              action={<Link to="/venues" className="btn btn-primary" onClick={() => closeComposer(true)}>Find a venue</Link>}
            />
          </div>
        )}
      </Sheet>
    </>
  );
}