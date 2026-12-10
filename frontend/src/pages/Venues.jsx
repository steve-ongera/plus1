import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { EmptyState, ErrorAlert } from "../components/Feedback";
import PageLoader from "../components/PageLoader";
import VenueCard from "../components/VenueCard";
import { getErrorMessage, listOf, venuesApi } from "../services/api";

const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN;
const COORDS_KEY = "plus1.coords";
const RADII = [2, 5, 10, 25];
const DEFAULT_CENTER = { lat: -1.2921, lng: 36.8219 }; // Nairobi, until we know better

function readCoords() {
  try {
    const c = JSON.parse(sessionStorage.getItem(COORDS_KEY));
    return c && Number.isFinite(c.lat) && Number.isFinite(c.lng) ? c : null;
  } catch {
    return null;
  }
}

function useDebounced(value, ms = 350) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

function isDarkTheme() {
  const forced = document.documentElement.dataset.theme;
  if (forced) return forced === "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/** Mapbox map with one marker per venue showing its headcount (never people). */
function VenueMap({ venues, me }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const libRef = useRef(null);
  const markersRef = useRef([]);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (!MAPBOX_TOKEN) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const [{ default: mapboxgl }] = await Promise.all([
          import("mapbox-gl"),
          import("mapbox-gl/dist/mapbox-gl.css"),
        ]);
        if (cancelled || !containerRef.current) return;
        mapboxgl.accessToken = MAPBOX_TOKEN;
        const start = me || (venues[0] && { lat: venues[0].latitude, lng: venues[0].longitude }) || DEFAULT_CENTER;
        const map = new mapboxgl.Map({
          container: containerRef.current,
          style: isDarkTheme() ? "mapbox://styles/mapbox/dark-v11" : "mapbox://styles/mapbox/light-v11",
          center: [start.lng, start.lat],
          zoom: 13,
          cooperativeGestures: true, // one finger scrolls the page, two fingers move the map
          attributionControl: false,
        });
        map.addControl(new mapboxgl.AttributionControl({ compact: true }));
        map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), "top-right");
        libRef.current = mapboxgl;
        mapRef.current = map;
        map.on("load", () => !cancelled && setReady(true));
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const map = mapRef.current;
    const mapboxgl = libRef.current;
    if (!ready || !map || !mapboxgl) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const bounds = new mapboxgl.LngLatBounds();

    if (me) {
      const dot = document.createElement("div");
      dot.className = "map-me";
      dot.setAttribute("aria-label", "Your approximate location");
      markersRef.current.push(new mapboxgl.Marker({ element: dot }).setLngLat([me.lng, me.lat]).addTo(map));
      bounds.extend([me.lng, me.lat]);
    }

    venues.forEach((venue) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = `map-marker${venue.headcount ? "" : " map-marker--empty"}`;
      el.innerHTML = venue.headcount ? String(venue.headcount) : '<i class="bi bi-cup-straw"></i>';
      el.setAttribute("aria-label", `${venue.name}, ${venue.headcount} here now`);
      el.addEventListener("click", () => navigate(`/venues/${venue.slug}`));
      markersRef.current.push(
        new mapboxgl.Marker({ element: el }).setLngLat([venue.longitude, venue.latitude]).addTo(map)
      );
      bounds.extend([venue.longitude, venue.latitude]);
    });

    if (!bounds.isEmpty()) map.fitBounds(bounds, { padding: 48, maxZoom: 15, duration: 0 });
  }, [ready, venues, me, navigate]);

  if (!MAPBOX_TOKEN) {
    return (
      <EmptyState
        icon="map"
        title="Map isn’t set up yet"
        text="Add VITE_MAPBOX_TOKEN to frontend/.env to show venues on a map. The list works without it."
      />
    );
  }
  if (failed) {
    return <ErrorAlert>The map couldn’t load. Check your connection, or use the list.</ErrorAlert>;
  }
  return <div ref={containerRef} className="map map--tall" aria-label="Map of venues" />;
}

export default function Venues() {
  const [query, setQuery] = useState("");
  const q = useDebounced(query.trim());
  const [coords, setCoords] = useState(readCoords);
  const [radius, setRadius] = useState(5);
  const [view, setView] = useState("list");

  const [venues, setVenues] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");
  const requestId = useRef(0);

  const locate = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setLocationError("This device can’t share its location. Search by name instead.");
      return;
    }
    setLocating(true);
    setLocationError("");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        // Rounded to ~100 m: enough to sort venues, never stored on the server.
        const next = {
          lat: Math.round(pos.coords.latitude * 1000) / 1000,
          lng: Math.round(pos.coords.longitude * 1000) / 1000,
        };
        sessionStorage.setItem(COORDS_KEY, JSON.stringify(next));
        setCoords(next);
        setLocating(false);
      },
      (err) => {
        setLocationError(
          err.code === 1
            ? "Location is blocked. Allow it in your browser settings, or search by name."
            : "Couldn’t get your location. Try again, or search by name."
        );
        setLocating(false);
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 5 * 60 * 1000 }
    );
  }, []);

  // If location was already allowed before, use it without asking again.
  useEffect(() => {
    if (coords || !navigator.permissions?.query) return;
    navigator.permissions
      .query({ name: "geolocation" })
      .then((result) => result.state === "granted" && locate())
      .catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchPage = useCallback(
    async (pageNumber) => {
      const id = ++requestId.current;
      const params = { q: q || undefined, page: pageNumber };
      if (coords) Object.assign(params, { lat: coords.lat, lng: coords.lng, radius });
      try {
        setError("");
        const data = await venuesApi.list(params);
        if (id !== requestId.current) return;
        const list = listOf(data);
        setVenues((prev) => (pageNumber === 1 ? list : [...prev, ...list]));
        setHasMore(Boolean(data?.next));
        setPage(pageNumber);
      } catch (err) {
        if (id === requestId.current) setError(getErrorMessage(err));
      } finally {
        if (id === requestId.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [q, coords, radius]
  );

  useEffect(() => {
    setLoading(true);
    fetchPage(1);
  }, [fetchPage]);

  function loadMore() {
    setLoadingMore(true);
    fetchPage(page + 1);
  }

  return (
    <>
      <div className="page-head">
        <h1>Venues</h1>
        <div className="tabs tabs--inline" role="tablist" aria-label="View">
          {["list", "map"].map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              className="tab"
              aria-selected={view === v}
              onClick={() => setView(v)}
            >
              <i className={`bi bi-${v === "list" ? "list-ul" : "map"}`} aria-hidden="true" />
              <span className="sr-only">{v === "list" ? "List" : "Map"}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="toolbar">
        <form className="search" role="search" onSubmit={(e) => { e.preventDefault(); e.currentTarget.querySelector("input")?.blur(); }}>
          <i className="bi bi-search" aria-hidden="true" />
          <label className="sr-only" htmlFor="venue-search">Search venues</label>
          <input
            id="venue-search"
            className="input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, area or city"
            enterKeyHint="search"
            autoComplete="off"
          />
        </form>

        {coords ? (
          <div className="chips" role="group" aria-label="Distance">
            {RADII.map((r) => (
              <button
                key={r}
                type="button"
                className="chip"
                aria-pressed={radius === r}
                onClick={() => setRadius(r)}
              >
                Within {r} km
              </button>
            ))}
            <button
              type="button"
              className="chip"
              onClick={() => {
                sessionStorage.removeItem(COORDS_KEY);
                setCoords(null);
              }}
            >
              <i className="bi bi-x" aria-hidden="true" /> Anywhere
            </button>
          </div>
        ) : (
          <button type="button" className="btn btn-outline btn-block" onClick={locate} disabled={locating}>
            {locating ? (
              <span className="btn-spinner" aria-label="Finding your location" />
            ) : (
              <>
                <i className="bi bi-crosshair" aria-hidden="true" /> Show venues near me
              </>
            )}
          </button>
        )}
        {locationError && <p className="field__hint" style={{ margin: 0 }}>{locationError}</p>}
      </div>

      <ErrorAlert onRetry={() => fetchPage(1)}>{error}</ErrorAlert>

      {loading ? (
        <PageLoader />
      ) : view === "map" ? (
        <VenueMap venues={venues} me={coords} />
      ) : venues.length ? (
        <>
          {venues.map((venue) => <VenueCard key={venue.slug} venue={venue} />)}
          {hasMore && (
            <div className="load-more">
              <button type="button" className="btn btn-secondary" onClick={loadMore} disabled={loadingMore}>
                {loadingMore ? <span className="btn-spinner" aria-label="Loading" /> : "Load more"}
              </button>
            </div>
          )}
        </>
      ) : (
        <EmptyState
          icon="geo-alt"
          title="No venues found"
          text={
            coords
              ? `Nothing within ${radius} km${q ? ` matching “${q}”` : ""}. Try a wider distance.`
              : q
              ? `Nothing matches “${q}”. Try another name or area.`
              : "There are no venues yet."
          }
        />
      )}
    </>
  );
}