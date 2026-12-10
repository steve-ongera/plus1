import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { getErrorMessage, statusApi, VIBES } from "../services/api";
import { timeLeft, vibrate } from "../utils/format";

const OPTIONS = [
  { value: "OUT", label: "Out now", icon: "lightning-charge-fill" },
  { value: "SOON", label: "Going soon", icon: "clock-fill" },
  { value: "IN", label: "Staying in", icon: "house-fill" },
];

/**
 * Out now / Going out soon / Staying in + vibe + note.
 * <StatusToggle status={status} onChange={setStatus} />
 * `status` is the object from GET /status/. Changes are optimistic: the UI
 * updates on tap and rolls back if the request fails.
 */
export default function StatusToggle({ status, onChange }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState(status?.note || "");
  const noteRef = useRef(null);

  const intent = status?.intent || "IN";
  const vibe = status?.vibe || "ANY";

  useEffect(() => {
    setNote(status?.note || "");
  }, [status?.note]);

  async function save(patch) {
    const previous = status;
    const next = { intent, vibe, note: status?.note || "", ...patch };
    onChange?.({ ...status, ...next });
    setSaving(true);
    setError("");
    try {
      const updated = await statusApi.set(next);
      onChange?.(updated);
      vibrate(10);
    } catch (err) {
      onChange?.(previous);
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  function saveNoteIfChanged() {
    const trimmed = note.trim();
    if (trimmed !== (status?.note || "")) save({ note: trimmed });
  }

  return (
    <section className="card stack" aria-label="Your status">
      <div className="segmented" role="group" aria-label="What are you up to?">
        {OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            className="segmented__option"
            data-intent={option.value}
            aria-pressed={intent === option.value}
            disabled={saving}
            onClick={() => intent !== option.value && save({ intent: option.value })}
          >
            <i className={`bi bi-${option.icon}`} aria-hidden="true" />
            {option.label}
          </button>
        ))}
      </div>

      {intent === "IN" ? (
        <p className="muted text-sm" style={{ margin: 0 }}>
          Nobody can see you at venues while you’re staying in. Switch to Out now or Going soon
          when you head out.
        </p>
      ) : (
        <>
          <div className="chips" role="group" aria-label="Your vibe">
            {VIBES.map((option) => (
              <button
                key={option.value}
                type="button"
                className="chip"
                aria-pressed={vibe === option.value}
                disabled={saving}
                onClick={() => vibe !== option.value && save({ vibe: option.value })}
              >
                {option.label}
              </button>
            ))}
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              noteRef.current?.blur(); // blur saves; also closes the phone keyboard
            }}
          >
            <label className="sr-only" htmlFor="status-note">
              Note for people at the venue
            </label>
            <input
              id="status-note"
              ref={noteRef}
              className="input"
              value={note}
              maxLength={140}
              placeholder="Add a note, e.g. at the bar by the window"
              enterKeyHint="done"
              autoComplete="off"
              onChange={(event) => setNote(event.target.value)}
              onBlur={saveNoteIfChanged}
            />
          </form>

          <div className="status-meta">
            {status?.venue_name ? (
              <span>
                <i className="bi bi-geo-alt-fill accent" aria-hidden="true" /> At {status.venue_name}
              </span>
            ) : (
              <Link to="/venues">Check in at a venue</Link>
            )}
            {status?.expires_at && <span>{timeLeft(status.expires_at)}</span>}
          </div>
        </>
      )}

      {error && (
        <div className="alert alert--error" role="alert" style={{ margin: 0 }}>
          <i className="bi bi-exclamation-circle" aria-hidden="true" />
          {error}
        </div>
      )}
    </section>
  );
}
