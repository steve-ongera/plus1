import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import Avatar from "../components/Avatar";
import { ErrorAlert } from "../components/Feedback";
import MediaUploader from "../components/MediaUploader";
import Sheet from "../components/Sheet";
import { useAuth } from "../context/AuthContext";
import { getErrorMessage, getFieldErrors } from "../services/api";

const THEME_KEY = "plus1.theme";
const THEMES = [
  { value: "system", label: "Match phone" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

function applyTheme(value) {
  try {
    localStorage.setItem(THEME_KEY, value);
  } catch {
    /* ignore */
  }
  if (value === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = value;
}

export default function Profile() {
  const { user, updateProfile, logout, deleteAccount } = useAuth();

  const [displayName, setDisplayName] = useState(user.display_name || "");
  const [bio, setBio] = useState(user.bio || "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");

  const [ghostBusy, setGhostBusy] = useState(false);
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY) || "system");

  const [photoOpen, setPhotoOpen] = useState(false);
  const [photo, setPhoto] = useState(null);
  const [photoProgress, setPhotoProgress] = useState(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState("");

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  useEffect(() => {
    setDisplayName(user.display_name || "");
    setBio(user.bio || "");
  }, [user.display_name, user.bio]);

  const dirty = displayName.trim() !== (user.display_name || "") || bio.trim() !== (user.bio || "");

  async function saveProfile(event) {
    event.preventDefault();
    if (!displayName.trim()) {
      setFieldErrors({ display_name: "Add a name people will see." });
      return;
    }
    setSaving(true);
    setError("");
    setFieldErrors({});
    try {
      await updateProfile({ display_name: displayName.trim(), bio: bio.trim() });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      const fields = getFieldErrors(err);
      setFieldErrors(fields);
      if (!fields.display_name && !fields.bio) setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function toggleGhost(event) {
    setGhostBusy(true);
    setError("");
    try {
      await updateProfile({ is_ghost: event.target.checked });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setGhostBusy(false);
    }
  }

  async function savePhoto(remove = false) {
    setPhotoBusy(true);
    setPhotoError("");
    setPhotoProgress(remove ? null : 0);
    try {
      await updateProfile(remove ? { avatar: null } : { avatar: photo }, {
        onUploadProgress: (e) => e.total && setPhotoProgress(Math.min(99, (e.loaded / e.total) * 100)),
      });
      setPhoto(null);
      setPhotoOpen(false);
    } catch (err) {
      setPhotoError(getErrorMessage(err));
    } finally {
      setPhotoBusy(false);
      setPhotoProgress(null);
    }
  }

  async function confirmDelete() {
    setDeleting(true);
    setDeleteError("");
    try {
      await deleteAccount(); // AuthContext signs out; the router sends you to /login
    } catch (err) {
      setDeleteError(getErrorMessage(err));
      setDeleting(false);
    }
  }

  return (
    <>
      <div className="profile-head">
        <button
          type="button"
          className="profile-head__photo"
          onClick={() => setPhotoOpen(true)}
          aria-label="Change profile photo"
        >
          <Avatar src={user.avatar} name={user.display_name} size="lg" />
          <span className="profile-head__camera" aria-hidden="true">
            <i className="bi bi-camera-fill" />
          </span>
        </button>
        <div className="grow" style={{ minWidth: 0 }}>
          <p className="profile-head__name truncate">{user.display_name}</p>
          <p className="text-sm muted truncate" style={{ margin: 0 }}>@{user.username}</p>
          <Link to={`/u/${user.slug}`} className="text-sm">See how others see you</Link>
        </div>
      </div>

      <ErrorAlert>{error}</ErrorAlert>

      <section className="section card">
        <form onSubmit={saveProfile}>
          <div className="field">
            <label className="field__label" htmlFor="profile-name">Name people see</label>
            <input
              id="profile-name"
              className="input"
              value={displayName}
              maxLength={60}
              onChange={(e) => setDisplayName(e.target.value)}
              aria-invalid={Boolean(fieldErrors.display_name)}
            />
            {fieldErrors.display_name && <span className="field__error">{fieldErrors.display_name}</span>}
          </div>
          <div className="field">
            <label className="field__label" htmlFor="profile-bio">Bio</label>
            <textarea
              id="profile-bio"
              className="textarea"
              rows={3}
              value={bio}
              maxLength={280}
              onChange={(e) => setBio(e.target.value)}
              placeholder="A line about you, e.g. into live music and mocktails"
              aria-invalid={Boolean(fieldErrors.bio)}
            />
            <span className="field__hint text-right">{bio.length}/280</span>
            {fieldErrors.bio && <span className="field__error">{fieldErrors.bio}</span>}
          </div>
          <button type="submit" className="btn btn-primary btn-block" disabled={!dirty || saving}>
            {saving ? <span className="btn-spinner" aria-label="Saving" /> : saved ? "Saved" : "Save changes"}
          </button>
        </form>
      </section>

      <section className="section card">
        <label className="switch">
          <span>
            <span className="fw-bold" style={{ display: "block" }}>
              <i className="bi bi-incognito" aria-hidden="true" /> Ghost Mode
            </span>
            <span className="text-sm muted">
              Hide from venues, headcounts, moments and profiles. You can’t check in or send link
              ups while it’s on.
            </span>
          </span>
          <input type="checkbox" checked={Boolean(user.is_ghost)} onChange={toggleGhost} disabled={ghostBusy} />
        </label>
      </section>

      <section className="section card">
        <div className="field" style={{ margin: 0 }}>
          <span className="field__label" id="theme-label">Appearance</span>
          <div className="segmented" role="group" aria-labelledby="theme-label">
            {THEMES.map((t) => (
              <button
                key={t.value}
                type="button"
                className="segmented__option"
                aria-pressed={theme === t.value}
                onClick={() => {
                  setTheme(t.value);
                  applyTheme(t.value);
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="section card" style={{ padding: "0 var(--space-4)" }}>
        <Link to="/safety" className="settings-row">
          <span><i className="bi bi-shield-check" aria-hidden="true" /> Safety and blocked people</span>
          <i className="bi bi-chevron-right muted" aria-hidden="true" />
        </Link>
        <div className="settings-row">
          <span className="text-sm muted">Email</span>
          <span className="text-sm truncate">{user.email}</span>
        </div>
        <button type="button" className="settings-row" onClick={logout}>
          <span><i className="bi bi-box-arrow-right" aria-hidden="true" /> Log out</span>
        </button>
        <button type="button" className="settings-row danger" onClick={() => setDeleteOpen(true)}>
          <span><i className="bi bi-trash3" aria-hidden="true" /> Delete account</span>
        </button>
      </section>

      <Sheet open={photoOpen} onClose={() => !photoBusy && setPhotoOpen(false)} title="Profile photo">
        <div className="sheet__body stack">
          <MediaUploader
            kinds={["image"]}
            value={photo}
            onChange={setPhoto}
            disabled={photoBusy}
            progress={photoProgress}
          />
          <ErrorAlert>{photoError}</ErrorAlert>
          <button
            type="button"
            className="btn btn-primary btn-lg btn-block"
            disabled={!photo || photoBusy}
            onClick={() => savePhoto(false)}
          >
            {photoBusy ? <span className="btn-spinner" aria-label="Saving" /> : "Save photo"}
          </button>
          {user.avatar && !photo && (
            <button type="button" className="btn btn-danger btn-block" disabled={photoBusy} onClick={() => savePhoto(true)}>
              Remove current photo
            </button>
          )}
        </div>
      </Sheet>

      <Sheet open={deleteOpen} onClose={() => !deleting && setDeleteOpen(false)} title="Delete your account?">
        <div className="sheet__body stack">
          <p className="text-sm" style={{ margin: 0 }}>
            This permanently deletes your profile, moments, link ups and chats. It can’t be undone.
          </p>
          <label className="field" style={{ margin: 0 }}>
            <span className="field__label">Type DELETE to confirm</span>
            <input
              className="input"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              autoCapitalize="characters"
              autoComplete="off"
            />
          </label>
          <ErrorAlert>{deleteError}</ErrorAlert>
          <button
            type="button"
            className="btn btn-danger-solid btn-lg btn-block"
            disabled={confirmText.trim().toUpperCase() !== "DELETE" || deleting}
            onClick={confirmDelete}
          >
            {deleting ? <span className="btn-spinner" aria-label="Deleting" /> : "Delete my account"}
          </button>
          <button type="button" className="btn btn-ghost btn-block" onClick={() => setDeleteOpen(false)} disabled={deleting}>
            Cancel
          </button>
        </div>
      </Sheet>
    </>
  );
}