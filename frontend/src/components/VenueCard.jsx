import { Link } from "react-router-dom";

import { formatDistance, mediaUrl } from "../utils/format";

/** One venue row: cover, name, place, live headcount, distance. */
export default function VenueCard({ venue }) {
  const place = [venue.address, venue.city].filter(Boolean).join(", ");
  const distance = formatDistance(venue.distance_km);
  const cover = mediaUrl(venue.cover_image);

  return (
    <Link to={`/venues/${venue.slug}`} className="venue-card">
      {cover ? (
        <img className="venue-card__cover" src={cover} alt="" loading="lazy" decoding="async" />
      ) : (
        <span className="venue-card__cover venue-card__placeholder" aria-hidden="true">
          <i className="bi bi-cup-straw" />
        </span>
      )}

      <div className="venue-card__body">
        <div className="venue-card__name truncate">{venue.name}</div>
        {place && <div className="text-xs muted truncate">{place}</div>}

        <div className="venue-card__meta">
          {venue.headcount > 0 ? (
            <span className="headcount">
              <i className="bi bi-people-fill" aria-hidden="true" />
              {venue.headcount} here now
            </span>
          ) : (
            <span>Nobody here yet</span>
          )}
          {distance && (
            <span>
              <i className="bi bi-signpost-2" aria-hidden="true" /> {distance}
            </span>
          )}
          {venue.is_sponsored && <span className="pill pill--sponsored">Sponsored</span>}
        </div>
      </div>

      <i className="bi bi-chevron-right muted venue-card__chev" aria-hidden="true" />
    </Link>
  );
}
