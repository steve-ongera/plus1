/** Small formatting helpers shared across components. */
import { API_BASE_URL } from "../services/api";

const API_ORIGIN = (() => {
  try {
    return new URL(API_BASE_URL).origin;
  } catch {
    return window.location.origin;
  }
})();

/** DRF usually returns absolute media URLs; this also fixes "/media/..." paths. */
export function mediaUrl(path) {
  if (!path) return null;
  if (/^(https?:|blob:|data:)/.test(path)) return path;
  return `${API_ORIGIN}${path.startsWith("/") ? "" : "/"}${path}`;
}

/** "now", "5m", "3h", "2d", then a short date. */
export function timeAgo(iso) {
  if (!iso) return "";
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** "45m left", "3h left", "Expired". */
export function timeLeft(iso) {
  if (!iso) return "";
  const minutes = (new Date(iso).getTime() - Date.now()) / 60000;
  if (minutes <= 0) return "Expired";
  if (minutes < 60) return `${Math.ceil(minutes)}m left`;
  return `${Math.floor(minutes / 60)}h left`;
}

/** 0.35 → "350 m", 2.4 → "2.4 km". */
export function formatDistance(km) {
  if (km === null || km === undefined) return null;
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
}

export function formatCount(n) {
  return n > 99 ? "99+" : String(n);
}

export function initials(name = "") {
  const letters = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("");
  return letters.toUpperCase() || "?";
}

/** Short haptic tap on phones that support it (Android). Silent elsewhere. */
export function vibrate(pattern = 12) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* not supported */
  }
}