/**
 * Plus1 WebSocket client (notifications + live events).
 *
 * Built for phones first:
 * - One shared connection for the whole app (singleton).
 * - Reconnects with exponential backoff + jitter (1s up to 30s).
 * - Does NOT keep retrying while the app is in the background or the phone is
 *   offline (saves battery and data). Reconnects straight away when the app
 *   comes back to the foreground or the network returns.
 * - Gets a fresh JWT before every connect, and refreshes once if the server
 *   closes the socket because the token was rejected.
 *
 * Usage:
 *   import socket from "../services/socket";
 *   socket.connect();
 *   const off = socket.subscribe("notification", (n) => ...);  // every notification
 *   const offChat = socket.subscribe("message.new", (n) => ...); // by notification kind
 *   const offStatus = socket.onStatus((status) => ...);
 *   off(); socket.disconnect();
 *
 * Messages accepted from the server:
 *   { "type": "notification", "payload": { id, kind, title, body, data, ... } }  (recommended)
 *   { "type": "notification.message", "payload": {...} }
 *   a bare notification object { id, kind, title, ... }
 */
import {
  forceLogout,
  getValidAccessToken,
  notificationsSocketUrl,
  refreshAccessToken,
  tokenStore,
} from "./api";

export const SOCKET_STATUS = Object.freeze({
  IDLE: "idle",
  CONNECTING: "connecting",
  OPEN: "open",
  RECONNECTING: "reconnecting",
  PAUSED: "paused", // app in background, will resume on return
  OFFLINE: "offline", // no network, will resume when back online
  CLOSED: "closed", // signed out or gave up after an auth failure
});

const MIN_DELAY_MS = 1000;
const MAX_DELAY_MS = 30000;
const NORMAL_CLOSE = 1000;
// Close codes the consumer should use when the token is missing or invalid.
const AUTH_CLOSE_CODES = new Set([4001, 4003, 4401, 4403]);

class Plus1Socket {
  constructor() {
    this.ws = null;
    this.status = SOCKET_STATUS.IDLE;
    this.wanted = false; // true between connect() and disconnect()
    this.opening = false; // waiting for a token
    this.attempt = 0;
    this.timer = null;
    this.hasOpened = false;
    this.authRetried = false;
    this.listeners = new Map();
    this.statusListeners = new Set();

    if (typeof window !== "undefined") {
      window.addEventListener("online", () => this._wake());
      window.addEventListener("offline", () => {
        if (this.wanted && !this._isLive()) this._setStatus(SOCKET_STATUS.OFFLINE);
      });
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") this._wake();
      });
      // iOS Safari restores pages from the back/forward cache with dead sockets.
      window.addEventListener("pageshow", (event) => {
        if (event.persisted) this._wake();
      });
    }
  }

  // ---------------------------------------------------------------- public
  connect() {
    this.wanted = true;
    this._ensureOpen();
  }

  disconnect() {
    this.wanted = false;
    this._clearTimer();
    this.attempt = 0;
    this.hasOpened = false;
    this.authRetried = false;
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null;
      try {
        ws.close(NORMAL_CLOSE, "bye");
      } catch {
        /* already closed */
      }
    }
    this._setStatus(SOCKET_STATUS.CLOSED);
  }

  /** Send JSON to the server. Returns false if the socket isn't open. */
  send(data) {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(typeof data === "string" ? data : JSON.stringify(data));
    return true;
  }

  /**
   * Listen for an event type: "notification", a notification kind such as
   * "linkup.received" or "message.new", "socket.open", "socket.close", or "*".
   * Returns an unsubscribe function.
   */
  subscribe(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(handler);
    return () => this.listeners.get(type)?.delete(handler);
  }

  /** Called immediately with the current status, then on every change. */
  onStatus(handler) {
    this.statusListeners.add(handler);
    handler(this.status);
    return () => this.statusListeners.delete(handler);
  }

  get isOpen() {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  // --------------------------------------------------------------- private
  _isLive() {
    return (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    );
  }

  _wake() {
    if (!this.wanted) return;
    this.attempt = 0;
    this._ensureOpen();
  }

  _ensureOpen() {
    if (!this.wanted || this.opening || this._isLive()) return;
    this._clearTimer();
    this._open();
  }

  async _open() {
    if (!navigator.onLine) {
      this._setStatus(SOCKET_STATUS.OFFLINE);
      return;
    }
    this.opening = true;
    this._setStatus(
      this.hasOpened || this.attempt ? SOCKET_STATUS.RECONNECTING : SOCKET_STATUS.CONNECTING
    );

    let token = null;
    try {
      token = await getValidAccessToken();
    } finally {
      this.opening = false;
    }
    if (!this.wanted) return;
    if (!token) {
      this._setStatus(SOCKET_STATUS.CLOSED); // signed out
      return;
    }

    let ws;
    try {
      ws = new WebSocket(notificationsSocketUrl(token));
    } catch {
      this._scheduleReconnect();
      return;
    }
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      const reconnected = this.hasOpened;
      this.hasOpened = true;
      this.attempt = 0;
      this.authRetried = false;
      this._setStatus(SOCKET_STATUS.OPEN);
      this._emit("socket.open", { reconnected });
    };

    ws.onmessage = (event) => this._handleMessage(event.data);

    ws.onerror = () => {
      /* a close event always follows; handled there */
    };

    ws.onclose = (event) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this._emit("socket.close", { code: event.code });
      if (!this.wanted) {
        this._setStatus(SOCKET_STATUS.CLOSED);
        return;
      }
      if (AUTH_CLOSE_CODES.has(event.code)) {
        this._handleAuthClose();
        return;
      }
      this._scheduleReconnect();
    };
  }

  _handleAuthClose() {
    if (this.authRetried || !tokenStore.refresh) {
      this._setStatus(SOCKET_STATUS.CLOSED);
      return;
    }
    this.authRetried = true;
    refreshAccessToken()
      .then(() => this._ensureOpen())
      .catch(() => {
        this._setStatus(SOCKET_STATUS.CLOSED);
        forceLogout();
      });
  }

  _scheduleReconnect() {
    if (!this.wanted) return;
    if (!navigator.onLine) {
      this._setStatus(SOCKET_STATUS.OFFLINE);
      return;
    }
    if (document.visibilityState === "hidden") {
      this._setStatus(SOCKET_STATUS.PAUSED);
      return;
    }
    const ceiling = Math.min(MAX_DELAY_MS, MIN_DELAY_MS * 2 ** this.attempt);
    const delay = ceiling / 2 + Math.random() * (ceiling / 2);
    this.attempt += 1;
    this._setStatus(SOCKET_STATUS.RECONNECTING);
    this._clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      this._ensureOpen();
    }, delay);
  }

  _clearTimer() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  _setStatus(status) {
    if (this.status === status) return;
    this.status = status;
    this.statusListeners.forEach((fn) => {
      try {
        fn(status);
      } catch (err) {
        console.error("[socket] status listener failed", err);
      }
    });
  }

  _handleMessage(raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object") return;

    let type = msg.type;
    const payload = msg.payload !== undefined ? msg.payload : msg;
    if (!type && msg.kind) type = "notification";
    if (type === "notification.message") type = "notification";
    if (!type || type === "pong") return;

    this._emit(type, payload);
    if (type === "notification" && payload?.kind) this._emit(payload.kind, payload);
    this._emit("*", { type, payload });
  }

  _emit(type, payload) {
    const handlers = this.listeners.get(type);
    if (!handlers) return;
    [...handlers].forEach((fn) => {
      try {
        fn(payload);
      } catch (err) {
        console.error(`[socket] "${type}" handler failed`, err);
      }
    });
  }
}

const socket = new Plus1Socket();
export default socket;