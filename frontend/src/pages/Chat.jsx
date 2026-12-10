import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import Avatar from "../components/Avatar";
import { EmptyState, ErrorAlert } from "../components/Feedback";
import PageLoader from "../components/PageLoader";
import SafetyMenu from "../components/SafetyMenu";
import { useAuth } from "../context/AuthContext";
import { useNotifications, useSocketEvent } from "../context/NotificationContext";
import { getErrorMessage, isStatus, linkupsApi } from "../services/api";

const MAX_LENGTH = 1000;
const POLL_MS = 10000; // only used when the WebSocket is down

const isCoarse = () => window.matchMedia("(pointer: coarse)").matches;

const timeOf = (iso) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

function dayLabel(iso) {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
}

const uniqueById = (list) => {
  const seen = new Set();
  return list.filter((m) => (seen.has(m.id) ? false : seen.add(m.id)));
};

export default function Chat() {
  const { linkupId } = useParams();
  const { user } = useAuth();
  const { watchChat, isLive } = useNotifications();
  const navigate = useNavigate();

  const [linkup, setLinkup] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [sendError, setSendError] = useState("");

  const listRef = useRef(null);
  const inputRef = useRef(null);
  const lastIdRef = useRef(0);
  const stickToBottom = useRef(true);

  useEffect(() => watchChat(linkupId), [linkupId, watchChat]);

  const trackLastId = (list) => {
    list.forEach((m) => {
      if (typeof m.id === "number" && m.id > lastIdRef.current) lastIdRef.current = m.id;
    });
  };

  const load = useCallback(async () => {
    try {
      setError("");
      const [l, history] = await Promise.all([linkupsApi.get(linkupId), linkupsApi.messages(linkupId)]);
      setLinkup(l);
      lastIdRef.current = 0;
      trackLastId(history);
      setMessages(history);
    } catch (err) {
      if (isStatus(err, 404)) setNotFound(true);
      else setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [linkupId]);

  useEffect(() => {
    setLoading(true);
    setNotFound(false);
    stickToBottom.current = true;
    load();
  }, [load]);

  const fetchNew = useCallback(async () => {
    try {
      const fresh = await linkupsApi.messages(linkupId, { after: lastIdRef.current || undefined });
      if (!fresh.length) return;
      trackLastId(fresh);
      setMessages((list) => uniqueById([...list, ...fresh]));
    } catch {
      /* next event or poll will catch up */
    }
  }, [linkupId]);

  useSocketEvent("message.new", (n) => {
    const id = n?.data?.linkup_id ?? n?.data?.linkup;
    if (id === undefined || id === null || String(id) === String(linkupId)) fetchNew();
  });

  // Fallback polling when the socket is down, and a catch-up when the app returns.
  useEffect(() => {
    const onVisible = () => document.visibilityState === "visible" && fetchNew();
    document.addEventListener("visibilitychange", onVisible);
    const timer = isLive
      ? null
      : setInterval(() => document.visibilityState === "visible" && fetchNew(), POLL_MS);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      if (timer) clearInterval(timer);
    };
  }, [isLive, fetchNew]);

  // Keep the newest message in view unless the user scrolled up to read.
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages, loading]);

  function onScroll() {
    const el = listRef.current;
    if (el) stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  }

  function autoGrow(el) {
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }

  async function deliver(body, tempId) {
    try {
      const saved = await linkupsApi.sendMessage(linkupId, body);
      trackLastId([saved]);
      setMessages((list) => uniqueById(list.map((m) => (m.id === tempId ? saved : m))));
    } catch (err) {
      setMessages((list) => list.map((m) => (m.id === tempId ? { ...m, pending: false, failed: true } : m)));
      setSendError(getErrorMessage(err));
      if (isStatus(err, 403)) load(); // chat may have closed
    }
  }

  function send() {
    const body = text.trim();
    if (!body) return;
    const tempId = `tmp-${Date.now()}`;
    setMessages((list) => [
      ...list,
      { id: tempId, body, sender_slug: user.slug, created_at: new Date().toISOString(), pending: true },
    ]);
    setText("");
    setSendError("");
    stickToBottom.current = true;
    if (inputRef.current) inputRef.current.style.height = "auto";
    deliver(body, tempId);
  }

  function retry(message) {
    setSendError("");
    setMessages((list) => list.map((m) => (m.id === message.id ? { ...m, failed: false, pending: true } : m)));
    deliver(message.body, message.id);
  }

  function onKeyDown(event) {
    // Desktop: Enter sends, Shift+Enter is a new line. Phones: Enter is a new line.
    if (event.key === "Enter" && !event.shiftKey && !isCoarse()) {
      event.preventDefault();
      send();
    }
  }

  if (loading) return <PageLoader />;
  if (notFound) {
    return (
      <EmptyState
        icon="chat-square-dots"
        title="Chat not found"
        text="It may have been closed, or it isn’t yours."
        action={<Link to="/linkups?box=accepted" className="btn btn-primary">Back to chats</Link>}
      />
    );
  }
  if (!linkup) return <ErrorAlert onRetry={load}>{error || "Couldn’t open this chat."}</ErrorAlert>;

  const other = linkup.sender?.slug === user?.slug ? linkup.receiver : linkup.sender;
  const name = other?.display_name || "Someone";
  const iSent = linkup.sender?.slug === user?.slug;
  const open = linkup.status === "ACCEPTED";

  let lockedText = null;
  if (linkup.status === "PENDING") {
    lockedText = iSent
      ? `Chat opens when ${name} accepts your link up.`
      : "Accept this link up to start chatting.";
  } else if (!open) {
    lockedText = "This chat is closed.";
  }

  let lastDay = null;

  return (
    <div className="chat">
      <header className="chat__head">
        <button
          type="button"
          className="btn-icon"
          aria-label="Back to chats"
          onClick={() => navigate("/linkups?box=accepted")}
        >
          <i className="bi bi-chevron-left" aria-hidden="true" />
        </button>
        <Link to={`/u/${other?.slug}`} className="row grow" style={{ color: "var(--text)", gap: "var(--space-2)" }}>
          <Avatar src={other?.avatar} name={name} size="sm" />
          <span className="grow" style={{ minWidth: 0 }}>
            <span className="fw-bold text-sm truncate" style={{ display: "block" }}>{name}</span>
            <span className="text-xs muted truncate" style={{ display: "block" }}>at {linkup.venue_name}</span>
          </span>
        </Link>
        <SafetyMenu user={other} onBlocked={() => navigate("/linkups", { replace: true })} />
      </header>

      <div
        ref={listRef}
        className="chat__messages"
        onScroll={onScroll}
        role="log"
        aria-live="polite"
        aria-label={`Messages with ${name}`}
      >
        {!messages.length && open && (
          <p className="text-sm muted text-center" style={{ margin: "auto 0" }}>
            You both said yes. Say hi and agree where to meet inside {linkup.venue_name}.
          </p>
        )}

        {messages.map((m) => {
          const mine = m.sender_slug === user?.slug;
          const day = dayLabel(m.created_at);
          const showDay = day !== lastDay;
          lastDay = day;
          const cls = [
            "bubble",
            mine && "bubble--mine",
            m.pending && "bubble--pending",
            m.failed && "bubble--failed",
          ].filter(Boolean).join(" ");

          return (
            <div key={m.id} style={{ display: "contents" }}>
              {showDay && <div className="chat__day">{day}</div>}
              {m.failed ? (
                <button type="button" className={cls} onClick={() => retry(m)}>
                  {m.body}
                  <span className="bubble__time">
                    <i className="bi bi-arrow-clockwise" aria-hidden="true" /> Not sent. Tap to retry
                  </span>
                </button>
              ) : (
                <div className={cls}>
                  {m.body}
                  <span className="bubble__time">{m.pending ? "Sending…" : timeOf(m.created_at)}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="chat__footer">
        {sendError && <ErrorAlert>{sendError}</ErrorAlert>}
        {lockedText ? (
          <div className="chat-locked">
            <i className="bi bi-lock-fill" aria-hidden="true" />
            <span className="grow">{lockedText}</span>
            {linkup.status === "PENDING" && !iSent && (
              <Link to="/linkups?box=incoming" className="btn btn-primary btn-sm">Review</Link>
            )}
          </div>
        ) : (
          <form
            className="chat__composer"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <label className="sr-only" htmlFor="chat-input">Message</label>
            <textarea
              id="chat-input"
              ref={inputRef}
              rows={1}
              value={text}
              maxLength={MAX_LENGTH}
              placeholder="Message…"
              enterKeyHint="send"
              onChange={(e) => {
                setText(e.target.value);
                autoGrow(e.target);
              }}
              onKeyDown={onKeyDown}
            />
            <button
              type="submit"
              className="btn-icon chat__send"
              disabled={!text.trim()}
              aria-label="Send"
              // Keep the keyboard open on phones after tapping send.
              onMouseDown={(e) => e.preventDefault()}
            >
              <i className="bi bi-send-fill" aria-hidden="true" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
}