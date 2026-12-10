import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import Avatar from "../components/Avatar";
import { EmptyState, ErrorAlert } from "../components/Feedback";
import PageLoader from "../components/PageLoader";
import { useAuth } from "../context/AuthContext";
import { useSocketEvent } from "../context/NotificationContext";
import { getErrorMessage, linkupsApi, listOf } from "../services/api";
import { timeAgo, vibrate } from "../utils/format";

const BOXES = [
  { key: "incoming", label: "Requests" },
  { key: "outgoing", label: "Sent" },
  { key: "accepted", label: "Chats" },
];

const EMPTY = {
  incoming: {
    icon: "person-plus",
    title: "No requests right now",
    text: "When someone at your venue wants to link up, you’ll see it here.",
  },
  outgoing: {
    icon: "send",
    title: "No pending requests",
    text: "Check in at a venue and tap Link up on someone to send one.",
  },
  accepted: {
    icon: "chat-heart",
    title: "No chats yet",
    text: "Chats open once a link up is accepted on both sides.",
  },
};

export default function LinkUps() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const box = BOXES.some((b) => b.key === params.get("box")) ? params.get("box") : "incoming";

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      setError("");
      setItems(listOf(await linkupsApi.list(box)));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [box]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  useSocketEvent("linkup.received", () => box === "incoming" && load());
  useSocketEvent("linkup.accepted", () => box !== "incoming" && load());

  async function respond(linkup, accept) {
    setBusyId(linkup.id);
    setError("");
    try {
      if (accept) {
        await linkupsApi.accept(linkup.id);
        vibrate([15, 30, 15]);
        navigate(`/chat/${linkup.id}`);
      } else {
        await linkupsApi.decline(linkup.id);
        setItems((list) => list.filter((l) => l.id !== linkup.id));
      }
    } catch (err) {
      setError(getErrorMessage(err));
      load(); // it may have expired
    } finally {
      setBusyId(null);
    }
  }

  const otherOf = (l) => (l.sender?.slug === user?.slug ? l.receiver : l.sender);

  return (
    <>
      <div className="page-head">
        <h1>Link ups</h1>
      </div>

      <div className="tabs" role="tablist" aria-label="Link ups">
        {BOXES.map((b) => (
          <button
            key={b.key}
            type="button"
            role="tab"
            className="tab"
            aria-selected={box === b.key}
            onClick={() => setParams({ box: b.key }, { replace: true })}
          >
            {b.label}
          </button>
        ))}
      </div>

      <ErrorAlert onRetry={load}>{error}</ErrorAlert>

      {loading ? (
        <PageLoader />
      ) : !items.length ? (
        <EmptyState {...EMPTY[box]} />
      ) : (
        <ul className="list" role="tabpanel">
          {items.map((linkup) => {
            const other = otherOf(linkup);
            const name = other?.display_name || "Someone";

            if (box === "accepted") {
              return (
                <li key={linkup.id}>
                  <Link to={`/chat/${linkup.id}`} className="list-item list-item--link">
                    <Avatar src={other?.avatar} name={name} />
                    <div className="list-item__body">
                      <div className="list-item__title">{name}</div>
                      <div className="list-item__meta truncate">Met at {linkup.venue_name}</div>
                    </div>
                    <i className="bi bi-chevron-right muted" aria-hidden="true" />
                  </Link>
                </li>
              );
            }

            return (
              <li key={linkup.id} className="linkup-item">
                <div className="list-item" style={{ padding: 0 }}>
                  <Link to={`/u/${other?.slug}`} aria-label={`View ${name}’s profile`}>
                    <Avatar src={other?.avatar} name={name} />
                  </Link>
                  <div className="list-item__body">
                    <div className="list-item__title">{name}</div>
                    <div className="list-item__meta truncate">
                      At {linkup.venue_name}, {timeAgo(linkup.created_at)}
                    </div>
                  </div>
                  {box === "outgoing" && <span className="pill pill--soon">Waiting</span>}
                </div>

                {linkup.message && <p className="linkup-item__message">“{linkup.message}”</p>}

                {box === "incoming" && (
                  <div className="linkup-item__actions">
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busyId === linkup.id}
                      onClick={() => respond(linkup, true)}
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={busyId === linkup.id}
                      onClick={() => respond(linkup, false)}
                    >
                      Decline
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {box === "incoming" && items.length > 0 && (
        <p className="text-xs muted text-center">
          Declining is private. They’re only told the request wasn’t accepted.
        </p>
      )}
    </>
  );
}