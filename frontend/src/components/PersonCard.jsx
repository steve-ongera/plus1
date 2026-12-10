import { useState } from "react";
import { Link } from "react-router-dom";

import { getErrorMessage, INTENTS, isStatus, linkupsApi, VIBES } from "../services/api";
import { timeAgo, vibrate } from "../utils/format";
import Avatar, { ringFor } from "./Avatar";
import SafetyMenu from "./SafetyMenu";
import Sheet from "./Sheet";

const MAX_MESSAGE = 200;

/**
 * A person checked in at the same venue, with a Link Up button.
 * <PersonCard person={person} venueSlug={slug} onRemoved={(slug) => ...} />
 * `person` comes from GET /venues/<slug>/people/.
 */
export default function PersonCard({ person, venueSlug, onRemoved }) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [state, setState] = useState("idle"); // idle | sending | sent
  const [error, setError] = useState("");

  const name = person.display_name;
  const intentLabel = INTENTS.find((i) => i.value === person.intent)?.label;
  const vibeLabel = person.vibe !== "ANY" ? VIBES.find((v) => v.value === person.vibe)?.label : null;

  async function send(event) {
    event.preventDefault();
    setState("sending");
    setError("");
    try {
      await linkupsApi.send({ receiver: person.slug, venue: venueSlug, message: message.trim() });
      setState("sent");
      setSheetOpen(false);
      vibrate([15, 30, 15]);
    } catch (err) {
      if (isStatus(err, 409)) {
        // Already an open link up between you two.
        setState("sent");
        setSheetOpen(false);
        return;
      }
      setError(getErrorMessage(err));
      setState("idle");
    }
  }

  return (
    <article className="person-card">
      <Link to={`/u/${person.slug}`} aria-label={`View ${name}’s profile`}>
        <Avatar src={person.avatar} name={name} size="lg" ring={ringFor(person.intent)} />
      </Link>

      <div className="person-card__body">
        <div className="person-card__top">
          <Link to={`/u/${person.slug}`} className="person-card__name truncate">
            {name}
          </Link>
          <SafetyMenu user={person} onBlocked={() => onRemoved?.(person.slug)} />
        </div>

        <div className="person-card__tags">
          <span className={`pill pill--${person.intent.toLowerCase()}`}>
            <span className="dot" aria-hidden="true" />
            {intentLabel}
          </span>
          {vibeLabel && <span className="pill">{vibeLabel}</span>}
          <span className="text-xs muted">{timeAgo(person.updated_at)}</span>
        </div>

        {person.note ? (
          <p className="person-card__note">“{person.note}”</p>
        ) : (
          person.bio && <p className="person-card__note muted truncate">{person.bio}</p>
        )}
      </div>

      <button
        type="button"
        className={`btn person-card__cta ${state === "sent" ? "btn-secondary" : "btn-linkup"}`}
        disabled={state !== "idle"}
        onClick={() => setSheetOpen(true)}
      >
        {state === "sent" ? (
          <>
            <i className="bi bi-check2" aria-hidden="true" /> Requested
          </>
        ) : (
          <>
            <i className="bi bi-person-plus-fill" aria-hidden="true" /> Link up
          </>
        )}
      </button>

      <Sheet open={sheetOpen} onClose={() => setSheetOpen(false)} title={`Link up with ${name}`}>
        <form className="sheet__body stack" onSubmit={send}>
          <p className="text-sm muted" style={{ margin: 0 }}>
            {name} can accept or decline. Chat opens only if they accept.
          </p>
          <div>
            <label className="sr-only" htmlFor={`linkup-msg-${person.slug}`}>
              Message (optional)
            </label>
            <textarea
              id={`linkup-msg-${person.slug}`}
              className="textarea"
              rows={3}
              maxLength={MAX_MESSAGE}
              value={message}
              placeholder="Say hi (optional), e.g. I’m at the corner table if you want company"
              onChange={(event) => setMessage(event.target.value)}
            />
            <div className="text-xs muted text-right">
              {message.length}/{MAX_MESSAGE}
            </div>
          </div>

          {error && (
            <div className="alert alert--error" role="alert" style={{ margin: 0 }}>
              <i className="bi bi-exclamation-circle" aria-hidden="true" />
              {error}
            </div>
          )}

          <button type="submit" className="btn btn-linkup btn-lg btn-block" disabled={state === "sending"}>
            {state === "sending" ? <span className="btn-spinner" aria-label="Sending" /> : "Send link up"}
          </button>
          <button type="button" className="btn btn-ghost btn-block" onClick={() => setSheetOpen(false)}>
            Cancel
          </button>
        </form>
      </Sheet>
    </article>
  );
}
