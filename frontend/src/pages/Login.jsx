import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { ErrorAlert } from "../components/Feedback";
import { useAuth } from "../context/AuthContext";
import { getErrorMessage, isStatus } from "../services/api";

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    if (!identifier.trim() || !password) {
      setError("Enter your username or email, and your password.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await login(identifier, password);
      navigate(location.state?.from?.pathname || "/", { replace: true });
    } catch (err) {
      setError(
        isStatus(err, 401)
          ? "That username, email or password doesn’t match an account."
          : getErrorMessage(err)
      );
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-wrap">
        <div className="auth-card">
          <div className="brand">
            <span className="brand__mark" aria-hidden="true">+1</span>
            Plus1
          </div>
          <p className="auth-card__tagline">Never go out alone.</p>

          <form onSubmit={submit} noValidate>
            <ErrorAlert>{error}</ErrorAlert>

            <div className="field">
              <label className="field__label" htmlFor="login-identifier">
                Username or email
              </label>
              <input
                id="login-identifier"
                className="input"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="next"
                autoFocus
              />
            </div>

            <div className="field">
              <label className="field__label" htmlFor="login-password">
                Password
              </label>
              <div className="input-group">
                <input
                  id="login-password"
                  className="input"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  enterKeyHint="go"
                />
                <button
                  type="button"
                  className="btn-icon input-group__btn"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  <i className={`bi ${showPassword ? "bi-eye-slash" : "bi-eye"}`} aria-hidden="true" />
                </button>
              </div>
            </div>

            <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
              {busy ? <span className="btn-spinner" aria-label="Logging in" /> : "Log in"}
            </button>
          </form>
        </div>

        <div className="auth-switch">
          New to Plus1? <Link to="/register">Create an account</Link>
        </div>
      </div>
    </div>
  );
}
