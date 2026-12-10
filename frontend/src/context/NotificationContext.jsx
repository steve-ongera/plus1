/**
 * Live notifications + unread count.
 *
 * - Loads GET /notifications/ when the shell mounts, then opens the WebSocket.
 * - New notifications arrive over the socket: prepended to the list, unread
 *   count goes up, a toast shows above the bottom nav and phones get a short
 *   vibration for link ups.
 * - After a reconnect (phone woke up, network came back) the list is reloaded
 *   so nothing missed while offline is lost.
 * - The Chat page calls `watchChat(linkupId)` so messages for the open chat
 *   don't pop a toast and are marked read straight away.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNavigate } from "react-router-dom";

import { getErrorMessage, listOf, notificationsApi } from "../services/api";
import socket, { SOCKET_STATUS } from "../services/socket";
import { vibrate } from "../utils/format";
import { useAuth } from "./AuthContext";

const NotificationContext = createContext(null);

const TOAST_MS = 4000;
const BASE_TITLE = document.title || "Plus1";

const ICONS = {
  "linkup.received": "person-plus-fill",
  "linkup.accepted": "people-fill",
  "message.new": "chat-fill",
  system: "bell-fill",
};

export const notificationIcon = (kind) => ICONS[kind] || "bell-fill";

const linkupIdOf = (n) => n?.data?.linkup_id ?? n?.data?.linkup ?? null;

/** Where tapping a notification should take the user. */
export function notificationLink(n) {
  const linkupId = linkupIdOf(n);
  switch (n?.kind) {
    case "linkup.received":
      return "/linkups?box=incoming";
    case "linkup.accepted":
    case "message.new":
      return linkupId ? `/chat/${linkupId}` : "/linkups?box=accepted";
    default:
      return "/notifications";
  }
}

const dedupe = (list) => {
  const seen = new Set();
  return list.filter((n) => (seen.has(n.id) ? false : seen.add(n.id)));
};

export function NotificationProvider({ children }) {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(1);
  const [socketStatus, setSocketStatus] = useState(socket.status);
  const [toast, setToast] = useState(null);

  const itemsRef = useRef(items);
  const toastTimer = useRef(null);
  const activeChatRef = useRef(null);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const load = useCallback(async (pageNumber = 1) => {
    try {
      setError("");
      const data = await notificationsApi.list({ page: pageNumber });
      const list = listOf(data);
      setItems((prev) => (pageNumber === 1 ? list : dedupe([...prev, ...list])));
      setUnreadCount(data?.unread_count ?? list.filter((n) => !n.is_read).length);
      setHasMore(Boolean(data?.next));
      setPage(pageNumber);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMore = useCallback(() => (hasMore ? load(page + 1) : null), [hasMore, load, page]);

  const showToast = useCallback((n) => {
    setToast(n);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), TOAST_MS);
  }, []);

  const dismissToast = useCallback(() => {
    clearTimeout(toastTimer.current);
    setToast(null);
  }, []);

  const markRead = useCallback(
    async (ids) => {
      const idSet = Array.isArray(ids) && ids.length ? new Set(ids) : null;
      const changed = itemsRef.current.filter(
        (n) => !n.is_read && (!idSet || idSet.has(n.id))
      ).length;

      setItems((prev) =>
        prev.map((n) => (!n.is_read && (!idSet || idSet.has(n.id)) ? { ...n, is_read: true } : n))
      );
      setUnreadCount((count) => (idSet ? Math.max(0, count - changed) : 0));

      try {
        await notificationsApi.markRead(idSet ? [...idSet] : undefined);
      } catch {
        load(1); // put the real state back
      }
    },
    [load]
  );

  const markAllRead = useCallback(() => markRead(), [markRead]);

  /** Chat page: `useEffect(() => watchChat(id), [id])`. */
  const watchChat = useCallback((linkupId) => {
    activeChatRef.current = linkupId ? String(linkupId) : null;
    return () => {
      if (activeChatRef.current === String(linkupId)) activeChatRef.current = null;
    };
  }, []);

  // Socket + initial load, tied to the signed-in user.
  useEffect(() => {
    if (!user) return undefined;

    setLoading(true);
    load(1);
    socket.connect();

    const offStatus = socket.onStatus(setSocketStatus);

    const offNotification = socket.subscribe("notification", (n) => {
      if (!n || n.id === undefined || n.id === null) return;
      const forOpenChat =
        n.kind === "message.new" &&
        activeChatRef.current &&
        String(linkupIdOf(n)) === activeChatRef.current;

      const isNew = !itemsRef.current.some((x) => x.id === n.id);
      if (!isNew) return;

      setItems((prev) => [forOpenChat ? { ...n, is_read: true } : n, ...prev]);

      if (forOpenChat) {
        notificationsApi.markRead([n.id]).catch(() => {});
        return;
      }
      if (!n.is_read) setUnreadCount((count) => count + 1);
      showToast(n);
      if (n.kind === "linkup.received" || n.kind === "linkup.accepted") vibrate([20, 40, 20]);
    });

    const offOpen = socket.subscribe("socket.open", ({ reconnected }) => {
      if (reconnected) load(1);
    });

    return () => {
      offStatus();
      offNotification();
      offOpen();
      socket.disconnect();
      clearTimeout(toastTimer.current);
    };
  }, [user?.id, load, showToast]); // eslint-disable-line react-hooks/exhaustive-deps

  // Unread count in the browser tab / installed app title.
  useEffect(() => {
    document.title = unreadCount ? `(${unreadCount > 99 ? "99+" : unreadCount}) ${BASE_TITLE}` : BASE_TITLE;
  }, [unreadCount]);

  const openToast = () => {
    if (!toast) return;
    const target = notificationLink(toast);
    markRead([toast.id]);
    dismissToast();
    navigate(target);
  };

  const value = useMemo(
    () => ({
      items,
      unreadCount,
      loading,
      error,
      hasMore,
      socketStatus,
      isLive: socketStatus === SOCKET_STATUS.OPEN,
      refresh: () => load(1),
      loadMore,
      markRead,
      markAllRead,
      watchChat,
    }),
    [items, unreadCount, loading, error, hasMore, socketStatus, load, loadMore, markRead, markAllRead, watchChat]
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}

      {toast && (
        <button type="button" className="toast" onClick={openToast}>
          <i className={`bi bi-${notificationIcon(toast.kind)} toast__icon`} aria-hidden="true" />
          <span className="toast__text">
            <strong>{toast.title}</strong>
            {toast.body && <span className="toast__body">{toast.body}</span>}
          </span>
        </button>
      )}
      <div className="sr-only" aria-live="polite">
        {toast ? `${toast.title}. ${toast.body || ""}` : ""}
      </div>
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error("useNotifications must be used inside <NotificationProvider>.");
  return ctx;
}

/**
 * Subscribe to a socket event for the lifetime of a component.
 *   useSocketEvent("message.new", (n) => { ... });
 */
export function useSocketEvent(type, handler) {
  const handlerRef = useRef(handler);
  useEffect(() => {
    handlerRef.current = handler;
  });
  useEffect(() => socket.subscribe(type, (payload) => handlerRef.current?.(payload)), [type]);
}