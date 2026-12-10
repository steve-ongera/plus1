/**
 * Plus1 API client.
 *
 * - One axios instance pointed at VITE_API_BASE_URL (e.g. http://localhost:8000/api)
 * - Request interceptor attaches the JWT access token
 * - Response interceptor refreshes the token once on 401 (single-flight, so ten
 *   parallel requests trigger ONE refresh) and retries the original request
 * - If refresh fails, tokens are cleared and a `plus1:logout` event is fired;
 *   AuthContext listens for it and sends the user to /login
 * - Grouped endpoint helpers mirror backend/api/urls.py exactly
 */
import axios from "axios";

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
const stripSlash = (url) => (url || "").replace(/\/+$/, "");

export const API_BASE_URL = stripSlash(
  import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api"
);
export const WS_BASE_URL = stripSlash(import.meta.env.VITE_WS_URL || "ws://localhost:8000/ws");

export const AUTH_LOGOUT_EVENT = "plus1:logout";

// ---------------------------------------------------------------------------
// Token + cached user storage
// ---------------------------------------------------------------------------
const ACCESS_KEY = "plus1.access";
const REFRESH_KEY = "plus1.refresh";
const USER_KEY = "plus1.user";

function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    if (value === null || value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* private mode / storage full: the app still works for this session */
  }
}

export const tokenStore = {
  get access() {
    return readStorage(ACCESS_KEY);
  },
  get refresh() {
    return readStorage(REFRESH_KEY);
  },
  /** Accepts the shapes returned by login, register and refresh. */
  set({ access, refresh } = {}) {
    if (access) writeStorage(ACCESS_KEY, access);
    if (refresh) writeStorage(REFRESH_KEY, refresh); // ROTATE_REFRESH_TOKENS=True
  },
  clear() {
    writeStorage(ACCESS_KEY, null);
    writeStorage(REFRESH_KEY, null);
    writeStorage(USER_KEY, null);
  },
  hasSession() {
    return Boolean(readStorage(REFRESH_KEY));
  },
};

/** Last known profile, so the shell can render instantly on reload. */
export const userStore = {
  get() {
    try {
      return JSON.parse(readStorage(USER_KEY) || "null");
    } catch {
      return null;
    }
  },
  set(user) {
    writeStorage(USER_KEY, user ? JSON.stringify(user) : null);
  },
};

// ---------------------------------------------------------------------------
// JWT helpers
// ---------------------------------------------------------------------------
function decodeJwt(token) {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload));
  } catch {
    return null;
  }
}

function expiresSoon(token, skewSeconds = 30) {
  const payload = token && decodeJwt(token);
  if (!payload?.exp) return true;
  return payload.exp * 1000 - Date.now() < skewSeconds * 1000;
}

// ---------------------------------------------------------------------------
// Axios instances
// ---------------------------------------------------------------------------
const api = axios.create({ baseURL: API_BASE_URL, timeout: 20000 });

// Bare client for the refresh call, so it never goes through the 401 interceptor.
const refreshClient = axios.create({ baseURL: API_BASE_URL, timeout: 20000 });

let refreshPromise = null;

/** Get a new access token. Concurrent callers share one request. */
export function refreshAccessToken() {
  if (!refreshPromise) {
    const refresh = tokenStore.refresh;
    refreshPromise = (
      refresh
        ? refreshClient.post("/auth/refresh/", { refresh })
        : Promise.reject(new Error("No refresh token"))
    )
      .then(({ data }) => {
        tokenStore.set(data);
        return data.access;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

export function forceLogout() {
  tokenStore.clear();
  window.dispatchEvent(new Event(AUTH_LOGOUT_EVENT));
}

/**
 * A valid access token for places axios doesn't cover (the WebSocket).
 * Refreshes first if the current one is about to expire. Returns null if signed out.
 */
export async function getValidAccessToken() {
  const access = tokenStore.access;
  if (access && !expiresSoon(access)) return access;
  if (!tokenStore.refresh) return null;
  try {
    return await refreshAccessToken();
  } catch {
    forceLogout();
    return null;
  }
}

export const notificationsSocketUrl = (token) =>
  `${WS_BASE_URL}/notifications/?token=${encodeURIComponent(token)}`;

api.interceptors.request.use((config) => {
  const access = tokenStore.access;
  if (access && !config.skipAuth) {
    config.headers.Authorization = `Bearer ${access}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    const status = error.response?.status;

    // skipAuth: login/register. A wrong password is a 401 too and must not
    // trigger a refresh loop.
    if (status !== 401 || !original || original._retry || original.skipAuth) {
      return Promise.reject(error);
    }
    if (!tokenStore.refresh) {
      forceLogout();
      return Promise.reject(error);
    }

    original._retry = true;
    try {
      const access = await refreshAccessToken();
      original.headers.Authorization = `Bearer ${access}`;
      return api(original);
    } catch {
      forceLogout();
      return Promise.reject(error);
    }
  }
);

// ---------------------------------------------------------------------------
// Small utilities
// ---------------------------------------------------------------------------
const data = (promise) => promise.then((res) => res.data);

/** Drop empty query params so the backend never sees `?lat=&lng=`. */
function cleanParams(params = {}) {
  return Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "")
  );
}

function toFormData(values) {
  const fd = new FormData();
  Object.entries(values).forEach(([key, value]) => {
    if (value === undefined || value === null) return;
    fd.append(key, value instanceof Blob ? value : String(value));
  });
  return fd;
}

const hasFile = (values) => Object.values(values).some((v) => v instanceof Blob);

/** Works for paginated ({count, next, results}) and plain array responses. */
export const listOf = (payload) =>
  Array.isArray(payload) ? payload : payload?.results ?? [];

/** Turn a DRF error into one readable sentence for toasts and banners. */
export function getErrorMessage(error, fallback = "Something went wrong. Please try again.") {
  if (!error) return fallback;
  if (!error.response) {
    return error.code === "ECONNABORTED"
      ? "The request took too long. Try again."
      : "Can't reach Plus1. Check your connection.";
  }
  const body = error.response.data;
  if (!body || typeof body === "string") return fallback; // HTML error page, empty body
  if (body.detail) return String(body.detail);
  if (Array.isArray(body)) return String(body[0] ?? fallback);
  if (body.non_field_errors) return String(body.non_field_errors[0]);

  const [field, messages] = Object.entries(body)[0] || [];
  if (!field) return fallback;
  const message = Array.isArray(messages) ? messages[0] : messages;
  return typeof message === "string" ? message : fallback;
}

/** { field: "first message" } for inline form errors. */
export function getFieldErrors(error) {
  const body = error?.response?.data;
  if (!body || typeof body !== "object" || Array.isArray(body)) return {};
  return Object.fromEntries(
    Object.entries(body)
      .filter(([key]) => key !== "detail")
      .map(([key, value]) => [key, Array.isArray(value) ? String(value[0]) : String(value)])
  );
}

export const isStatus = (error, code) => error?.response?.status === code;

// ---------------------------------------------------------------------------
// Constants mirrored from api/models.py
// ---------------------------------------------------------------------------
export const INTENTS = [
  { value: "OUT", label: "Out now" },
  { value: "SOON", label: "Going out soon" },
  { value: "IN", label: "Staying in" },
];

export const VIBES = [
  { value: "ANY", label: "Anything" },
  { value: "SODA", label: "Just soda" },
  { value: "COFFEE", label: "Coffee" },
  { value: "WINE", label: "Wine" },
  { value: "COCKTAILS", label: "Cocktails" },
];

export const REPORT_REASONS = [
  { value: "HARASSMENT", label: "Harassment" },
  { value: "UNSAFE", label: "Makes me feel unsafe" },
  { value: "FAKE", label: "Fake profile" },
  { value: "SPAM", label: "Spam" },
  { value: "MEDIA", label: "Inappropriate photo/video" },
  { value: "OTHER", label: "Other" },
];

export const LINKUP_BOXES = ["incoming", "outgoing", "accepted"];

// ---------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------
export const healthApi = {
  check: () => data(api.get("/health/", { skipAuth: true })),
};

export const authApi = {
  /** { username, email, password, display_name, birth_date: "YYYY-MM-DD" } */
  async register(values) {
    const res = await data(api.post("/auth/register/", values, { skipAuth: true }));
    tokenStore.set(res);
    userStore.set(res.user);
    return res; // { user, access, refresh }
  },

  /** `identifier` can be a username or an email. */
  async login({ identifier, password }) {
    const res = await data(
      api.post("/auth/login/", { username: identifier.trim(), password }, { skipAuth: true })
    );
    tokenStore.set(res);
    userStore.set(res.user);
    return res; // { user, access, refresh }
  },

  /** No blacklist endpoint on the backend yet, so logout is client-side. */
  logout() {
    tokenStore.clear();
  },

  async me() {
    const user = await data(api.get("/me/"));
    userStore.set(user);
    return user;
  },

  /**
   * PATCH own profile: { display_name, bio, is_ghost, avatar }.
   * Sends multipart when a File is included; pass `avatar: null` (no file) to remove it.
   */
  async updateMe(values, { onUploadProgress } = {}) {
    const body = hasFile(values) ? toFormData(values) : values;
    const user = await data(api.patch("/me/", body, { onUploadProgress }));
    userStore.set(user);
    return user;
  },

  setGhostMode: (isGhost) => authApi.updateMe({ is_ghost: Boolean(isGhost) }),

  /** Permanently deletes the account and all its data. */
  async deleteAccount() {
    await api.delete("/me/");
    tokenStore.clear();
  },

  publicProfile: (slug) => data(api.get(`/users/${encodeURIComponent(slug)}/`)),
};

export const venuesApi = {
  /** { lat, lng, radius (km), q, page } — send lat AND lng, or neither. */
  list: (params = {}) => data(api.get("/venues/", { params: cleanParams(params) })),
  get: (slug) => data(api.get(`/venues/${slug}/`)),
  /** 403 unless the viewer is checked in at this venue. */
  people: (slug) => data(api.get(`/venues/${slug}/people/`)),
  checkIn: (slug) => data(api.post(`/venues/${slug}/check-in/`)),
  checkOut: (slug) => data(api.post(`/venues/${slug}/check-out/`)),
};

export const statusApi = {
  get: () => data(api.get("/status/")),
  /** { intent: "OUT"|"SOON"|"IN", vibe?, note? } */
  set: ({ intent, vibe, note }) =>
    data(api.put("/status/", cleanParams({ intent, vibe, note }))),
  clear: () => api.delete("/status/"),
};

export const momentsApi = {
  /** { venue: slug, page } */
  list: (params = {}) => data(api.get("/moments/", { params: cleanParams(params) })),
  get: (slug) => data(api.get(`/moments/${slug}/`)),
  /** Must be checked in at `venue`. `file` is a File (image or video). */
  create: ({ venue, file, caption = "" }, { onUploadProgress } = {}) =>
    data(api.post("/moments/", toFormData({ venue, file, caption }), { onUploadProgress })),
  remove: (slug) => api.delete(`/moments/${slug}/`),
};

export const linkupsApi = {
  /** box: "incoming" | "outgoing" | "accepted" | undefined (all) */
  list: (box, params = {}) =>
    data(api.get("/linkups/", { params: cleanParams({ box, ...params }) })),
  get: (id) => data(api.get(`/linkups/${id}/`)),
  /** receiver and venue are slugs. */
  send: ({ receiver, venue, message = "" }) =>
    data(api.post("/linkups/", { receiver, venue, message })),
  accept: (id) => data(api.post(`/linkups/${id}/accept/`)),
  decline: (id) => data(api.post(`/linkups/${id}/decline/`)),

  /** Last 100 messages, or everything after message id `after` (for polling). */
  messages: (id, { after } = {}) =>
    data(api.get(`/linkups/${id}/messages/`, { params: cleanParams({ after }) })),
  sendMessage: (id, body) => data(api.post(`/linkups/${id}/messages/`, { body })),
};

export const notificationsApi = {
  /** Paginated, plus `unread_count`. */
  list: (params = {}) => data(api.get("/notifications/", { params: cleanParams(params) })),
  /** Mark the given ids as read, or everything when ids is omitted. */
  markRead: (ids) =>
    data(api.post("/notifications/read/", Array.isArray(ids) && ids.length ? { ids } : {})),
};

export const safetyApi = {
  blocks: (params = {}) => data(api.get("/blocks/", { params: cleanParams(params) })),
  /** userSlug of the person to block. Closes any open link up between you. */
  block: (userSlug) => data(api.post("/blocks/", { user: userSlug })),
  unblock: (blockId) => api.delete(`/blocks/${blockId}/`),
  report: ({ reportedUser, reason, details = "" }) =>
    data(api.post("/reports/", { reported_user: reportedUser, reason, details })),
};

export default api;