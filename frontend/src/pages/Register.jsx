import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { ErrorAlert } from "../components/Feedback";
import { useAuth } from "../context/AuthContext";
import { getErrorMessage, getFieldErrors } from "../services/api";

const MIN_AGE = 18; // matches settings.MIN_AGE

function isoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function ageFrom(value) {
  const [y, m, d] = value.split("-").map(Number);
  const today = new Date();
  return today.getFullYear() - y - (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d) ? 1 : 0);
}

const latestBirthDate = (() => {
  const d = new Date();
  d.setFullYear(d.getFullYear() - MIN_AGE);
  return isoDate(d);
})();

const FIELDS = ["username", "email", "display_name", "birth_date", "password"];

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [values, setValues] = useState({
    username: "",
    email: "",
    display_name: "",
    birth_date: "",
    password: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const set = (name) => (event) => {
    setValues((v) => ({ ...v, [name]: event.target.value }));
    if (fieldErrors[name]) setFieldErrors((f) => ({ ...f, [name]: undefined }));
  };

  function validate() {
    const errs = {};
    if (!/^[\w.@+-]{3,150}$/.test(values.username)) {
      errs.username = "Use 3 or more letters, numbers or . @ + - _ (no spaces).";
    }
    if (!/^\S+@\S+\.\S+$/.test(values.email)) errs.email = "Enter a valid email address.";
    if (!values.birth_date) errs.birth_date = "Enter your date of birth.";
    else if (ageFrom(values.birth_date) < MIN_AGE) errs.birth_date = `You must be at least ${MIN_AGE} to use Plus1.`;
    if (values.password.length < 8) errs.password = "Use at least 8 characters.";
    return errs;
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    const errs = validate();
    setFieldErrors(errs);
    if (Object.keys(errs).length) return;

    setBusy(true);
    try {
      await register({
        ...values,
        username: values.username.trim(),
        email: values.email.trim(),
        display_name: values.display_name.trim(),
      });
      navigate("/", { replace: true });
    } catch (err) {
      const fields = getFieldErrors(err);
      const known = Object.fromEntries(Object.entries(fields).filter(([k]) => FIELDS.includes(k)));
      setFieldErrors(known);
      if (!Object.keys(known).length) setError(getErrorMessage(err));
      setBusy(false);
    }
  }

  const fieldProps = (name) => ({
    id: `reg-${name}`,
    className: "input",
    value: values[name],
    onChange: set(name),
    "aria-invalid": Boolean(fieldErrors[name]),
    "aria-describedby": fieldErrors[name] ? `reg-${name}-error` : undefined,
  });

  const FieldError = ({ name }) =>
    fieldErrors[name] ? (
      <span className="field__error" id={`reg-${name}-error`}>
        <i className="bi bi-exclamation-circle" aria-hidden="true" />
        {fieldErrors[name]}
      </span>
    ) : null;

  return (
    <div className="auth-page">
      <div className="auth-wrap">
        <div className="auth-card">
          <div className="brand">
            <span className="brand__mark" aria-hidden="true">+1</span>
            Plus1
          </div>
          <p className="auth-card__tagline">
            Find people heading to the same café, bar or lounge, and link up only when you both agree.
          </p>

          <form onSubmit={submit} noValidate>
            <ErrorAlert>{error}</ErrorAlert>

            <div className="field">
              <label className="field__label" htmlFor="reg-email">Email</label>
              <input
                {...fieldProps("email")}
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                enterKeyHint="next"
              />
              <FieldError name="email" />
            </div>

            <div className="field">
              <label className="field__label" htmlFor="reg-username">Username</label>
              <input
                {...fieldProps("username")}
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="next"
              />
              <FieldError name="username" />
            </div>

            <div className="field">
              <label className="field__label" htmlFor="reg-display_name">Name people see</label>
              <input
                {...fieldProps("display_name")}
                maxLength={60}
                autoComplete="nickname"
                placeholder="Optional, e.g. Amina"
                enterKeyHint="next"
              />
              <FieldError name="display_name" />
            </div>

            <div className="field">
              <label className="field__label" htmlFor="reg-birth_date">Date of birth</label>
              <input {...fieldProps("birth_date")} type="date" max={latestBirthDate} autoComplete="bday" />
              <span className="field__hint">You must be {MIN_AGE} or older. Others never see your birthday.</span>
              <FieldError name="birth_date" />
            </div>

            <div className="field">
              <label className="field__label" htmlFor="reg-password">Password</label>
              <div className="input-group">
                <input
                  {...fieldProps("password")}
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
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
              <FieldError name="password" />
            </div>

            <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
              {busy ? <span className="btn-spinner" aria-label="Creating account" /> : "Create account"}
            </button>
          </form>
        </div>

        <div className="auth-switch">
          Already have an account? <Link to="/login">Log in</Link>
        </div>
      </div>
    </div>
  );
}
