import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";

import Avatar from "../components/Avatar";
import { ErrorAlert } from "../components/Feedback";
import PageLoader from "../components/PageLoader";
import { getErrorMessage, listOf, safetyApi } from "../services/api";

export default function Safety() {
  const [blocks, setBlocks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      setError("");
      setBlocks(listOf(await safetyApi.blocks()));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function unblock(block) {
    setBusyId(block.id);
    try {
      await safetyApi.unblock(block.id);
      setBlocks((list) => list.filter((b) => b.id !== block.id));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <div className="page-head">
        <h1>Safety</h1>
      </div>

      <section className="section card emergency">
        <div className="row">
          <i className="bi bi-telephone-fill" style={{ fontSize: "1.5rem" }} aria-hidden="true" />
          <div className="grow">
            <div className="fw-bold">In danger right now?</div>
            <div className="text-sm">Call the police on 999 or 112 (Kenya).</div>
          </div>
        </div>
        <div className="action-row" style={{ margin: "var(--space-3) 0 0" }}>
          <a href="tel:999" className="btn btn-danger-solid">Call 999</a>
          <a href="tel:112" className="btn btn-outline">Call 112</a>
        </div>
      </section>

      <section className="section card">
        <h2>Meeting someone new</h2>
        <ul className="tips">
          <li>Meet inside the venue you both checked in at, where other people are around.</li>
          <li>Tell a friend where you are and who you’re meeting.</li>
          <li>Keep an eye on your drink, and order your own.</li>
          <li>You can leave at any time. You don’t owe anyone an explanation.</li>
          <li>Never send money to someone you met here.</li>
        </ul>
      </section>

      <section className="section card">
        <h2>How reporting works</h2>
        <p className="text-sm">
          Tap the <i className="bi bi-three-dots" aria-label="more options" /> button on someone’s
          card, profile, moment or chat, then choose Report. Our team reviews every report, and
          the person isn’t told who reported them.
        </p>
        <p className="text-sm" style={{ margin: 0 }}>
          Blocking is instant: they can’t see you, link up with you or message you, and any open
          chat between you closes.
        </p>
      </section>

      <section className="section card">
        <h2>Ghost Mode</h2>
        <p className="text-sm">
          Want a break? Ghost Mode hides you from venues, headcounts, moments and profiles.
        </p>
        <Link to="/profile" className="btn btn-outline btn-block">
          <i className="bi bi-incognito" aria-hidden="true" /> Ghost Mode settings
        </Link>
      </section>

      <section className="section">
        <div className="section__head">
          <h2>Blocked people</h2>
        </div>
        <ErrorAlert onRetry={load}>{error}</ErrorAlert>
        {loading ? (
          <PageLoader />
        ) : blocks.length ? (
          <ul className="list">
            {blocks.map((block) => (
              <li key={block.id} className="list-item">
                <Avatar src={block.blocked?.avatar} name={block.blocked?.display_name} />
                <div className="list-item__body">
                  <div className="list-item__title">{block.blocked?.display_name}</div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={busyId === block.id}
                  onClick={() => unblock(block)}
                >
                  Unblock
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm muted">You haven’t blocked anyone.</p>
        )}
      </section>
    </>
  );
}