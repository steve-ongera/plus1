import { useRef, useState } from "react";

import { getErrorMessage, REPORT_REASONS, safetyApi } from "../services/api";
import Sheet from "./Sheet";

/**
 * "..." button that opens Report / Block for another user.
 * <SafetyMenu user={{ slug, display_name }} onBlocked={() => ...} />
 * `extraActions`: [{ label, onClick, danger }] shown above Report (e.g. "Hide").
 */
export default function SafetyMenu({ user, onBlocked, extraActions = [] }) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState("menu"); // menu | report | block | done
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [doneText, setDoneText] = useState("");
  const blockedRef = useRef(false);

  const name = user?.display_name || "this person";

  function openMenu() {
    setView("menu");
    setReason("");
    setDetails("");
    setError("");
    blockedRef.current = false;
    setOpen(true);
  }

  function close() {
    setOpen(false);
    // Tell the parent only after the sheet is gone, so removing the card
    // doesn't unmount the sheet mid-animation.
    if (blockedRef.current) onBlocked?.();
  }

  async function submitReport(event) {
    event.preventDefault();
    if (!reason) {
      setError("Choose a reason.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await safetyApi.report({ reportedUser: user.slug, reason, details: details.trim() });
      setDoneText(
        "Thanks for telling us. Our team will review it, and they won’t know who reported them. You can also block them so they can’t see you."
      );
      setView("done");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function confirmBlock() {
    setBusy(true);
    setError("");
    try {
      await safetyApi.block(user.slug);
      blockedRef.current = true;
      setDoneText(`${name} is blocked. They can’t see you at venues or send you link ups.`);
      setView("done");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const titles = {
    menu: null,
    report: `Report ${name}`,
    block: `Block ${name}?`,
    done: blockedRef.current ? "Blocked" : "Report sent",
  };

  return (
    <>
      <button
        type="button"
        className="btn-icon"
        aria-label={`More options for ${name}`}
        aria-haspopup="dialog"
        onClick={openMenu}
      >
        <i className="bi bi-three-dots" aria-hidden="true" />
      </button>

      <Sheet open={open} onClose={close} title={titles[view] || `Options for ${name}`}>
        {view === "menu" && (
          <div>
            {extraActions.map((action) => (
              <button
                key={action.label}
                type="button"
                className={`sheet__action${action.danger ? " sheet__action--danger" : ""}`}
                onClick={() => {
                  setOpen(false);
                  action.onClick?.();
                }}
              >
                {action.label}
              </button>
            ))}
            <button type="button" className="sheet__action sheet__action--danger" onClick={() => setView("report")}>
              Report
            </button>
            <button type="button" className="sheet__action sheet__action--danger" onClick={() => setView("block")}>
              Block
            </button>
            <button type="button" className="sheet__action" onClick={close}>
              Cancel
            </button>
          </div>
        )}

        {view === "report" && (
          <form className="sheet__body stack" onSubmit={submitReport}>
            <fieldset className="choice-list">
              <legend className="text-sm fw-bold" style={{ marginBottom: "var(--space-2)" }}>
                What’s happening?
              </legend>
              {REPORT_REASONS.map((option) => (
                <label key={option.value} className="choice">
                  <input
                    type="radio"
                    name="report-reason"
                    value={option.value}
                    checked={reason === option.value}
                    onChange={() => setReason(option.value)}
                  />
                  {option.label}
                </label>
              ))}
            </fieldset>

            <div>
              <label className="field__label" htmlFor="report-details">
                Details (optional)
              </label>
              <textarea
                id="report-details"
                className="textarea"
                rows={3}
                maxLength={1000}
                value={details}
                placeholder="Anything that helps our team understand what happened"
                onChange={(event) => setDetails(event.target.value)}
              />
            </div>

            {error && (
              <div className="alert alert--error" role="alert" style={{ margin: 0 }}>
                <i className="bi bi-exclamation-circle" aria-hidden="true" />
                {error}
              </div>
            )}

            <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
              {busy ? <span className="btn-spinner" aria-label="Sending" /> : "Send report"}
            </button>
            <button type="button" className="btn btn-ghost btn-block" onClick={() => setView("menu")}>
              Back
            </button>
          </form>
        )}

        {view === "block" && (
          <div className="sheet__body stack">
            <p className="text-sm" style={{ margin: 0 }}>
              They won’t see you at venues, in moments or on your profile, and any open link up
              or chat between you closes. They aren’t told you blocked them.
            </p>
            {error && (
              <div className="alert alert--error" role="alert" style={{ margin: 0 }}>
                <i className="bi bi-exclamation-circle" aria-hidden="true" />
                {error}
              </div>
            )}
            <button type="button" className="btn btn-lg btn-block btn-danger-solid" disabled={busy} onClick={confirmBlock}>
              {busy ? <span className="btn-spinner" aria-label="Blocking" /> : "Block"}
            </button>
            <button type="button" className="btn btn-ghost btn-block" onClick={() => setView("menu")}>
              Back
            </button>
          </div>
        )}

        {view === "done" && (
          <div className="sheet__body stack text-center">
            <i className="bi bi-shield-fill-check accent" style={{ fontSize: "2.25rem" }} aria-hidden="true" />
            <p className="text-sm" style={{ margin: 0 }}>{doneText}</p>
            {!blockedRef.current && (
              <button type="button" className="btn btn-outline btn-block" onClick={() => setView("block")}>
                Block {name}
              </button>
            )}
            <button type="button" className="btn btn-primary btn-lg btn-block" onClick={close}>
              Done
            </button>
          </div>
        )}
      </Sheet>
    </>
  );
}
