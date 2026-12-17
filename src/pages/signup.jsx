
import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiRequest } from "../lib/api";
import {
  getPasswordRequirementStatus,
  isPasswordValid,
} from "../lib/passwordRequirements";
import "./signup.css";

function SignUp() {
  const navigate = useNavigate();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("error");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});

  async function handleSignUp(event) {
    event.preventDefault();
    setMessage("");
    setFieldErrors({});

    const errors = {};
    const cleanName = fullName.trim();
    const cleanEmail = email.trim();

    if (!cleanName) {
      errors.fullName = "Enter your full name.";
    }
    if (!cleanEmail) {
      errors.email = "Enter your email address.";
    }
    if (!isPasswordValid(password)) {
      errors.password = "Meet all password requirements.";
    }
    if (!confirmPassword) {
      errors.confirmPassword = "Confirm your password.";
    } else if (password !== confirmPassword) {
      errors.confirmPassword = "Passwords do not match.";
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setMessageType("error");
      setMessage("Please review the highlighted fields.");
      return;
    }

    setLoading(true);

    try {
      const result = await apiRequest("/auth/signup/patient", {
        method: "POST",
        body: {
          full_name: cleanName,
          email: cleanEmail,
          password,
        },
      });

      setMessageType("success");
      if (result.hasSession) {
        navigate("/home");
      } else {
        setMessage("Account created! Please check your email to confirm your account.");
      }
    } catch (error) {
      setMessageType("error");
      setMessage(
        error instanceof Error
          ? error.message
          : "We could not create your account. Check your connection and try again."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="signup-page">
      <div className="signup-box">
        <h1>Create Account</h1>

        <p className="signup-subtitle">
          Create a patient account to book a visit with a doctor
        </p>

        <form onSubmit={handleSignUp} noValidate>
          <div className="signup-field">
            <label className="signup-label" htmlFor="signup-name">Full name</label>
            <input
              id="signup-name"
              type="text"
              placeholder="Enter your full name"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              autoComplete="name"
              aria-invalid={Boolean(fieldErrors.fullName)}
              aria-describedby={fieldErrors.fullName ? "signup-name-error" : undefined}
              required
            />
            {fieldErrors.fullName && (
              <p id="signup-name-error" className="field-error">{fieldErrors.fullName}</p>
            )}
          </div>

          <div className="signup-field">
            <label className="signup-label" htmlFor="signup-email">Email address</label>
            <input
              id="signup-email"
              type="email"
              placeholder="name@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? "signup-email-error" : undefined}
              required
            />
            {fieldErrors.email && (
              <p id="signup-email-error" className="field-error">{fieldErrors.email}</p>
            )}
          </div>

          <div className="signup-field">
            <label className="signup-label" htmlFor="signup-password">Password</label>
            <div className="password-control">
              <input
                id="signup-password"
                type={showPassword ? "text" : "password"}
                placeholder="Create a password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="new-password"
                minLength={8}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={
                  fieldErrors.password
                    ? "signup-password-help signup-password-checklist signup-password-error"
                    : "signup-password-help signup-password-checklist"
                }
                required
              />
              <button
                type="button"
                className="password-toggle"
                aria-label={showPassword ? "Hide passwords" : "Show passwords"}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
            <p id="signup-password-help" className="field-help">
              Choose a strong password that meets every requirement:
            </p>
            <ul id="signup-password-checklist" className="password-checklist">
              {getPasswordRequirementStatus(password).map(({ id, label, met }) => (
                <li key={id} className={met ? "met" : ""}>
                  <span
                    className={`password-requirement-status ${met ? "met" : "unmet"}`}
                    role="img"
                    aria-label={met ? "Requirement met" : "Requirement not met"}
                  >
                    {met ? "✓" : "×"}
                  </span>
                  <span>{label}</span>
                </li>
              ))}
            </ul>
            {fieldErrors.password && (
              <p id="signup-password-error" className="field-error">{fieldErrors.password}</p>
            )}
          </div>

          <div className="signup-field">
            <label className="signup-label" htmlFor="signup-confirm-password">Confirm password</label>
            <input
              id="signup-confirm-password"
              type={showPassword ? "text" : "password"}
              placeholder="Re-enter your password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
              aria-invalid={Boolean(fieldErrors.confirmPassword)}
              aria-describedby={fieldErrors.confirmPassword ? "signup-confirm-error" : undefined}
              required
            />
            {fieldErrors.confirmPassword && (
              <p id="signup-confirm-error" className="field-error">{fieldErrors.confirmPassword}</p>
            )}
          </div>

          {message && (
            <p
              className={`signup-message ${messageType}`}
              role={messageType === "error" ? "alert" : "status"}
              aria-live={messageType === "error" ? "assertive" : "polite"}
            >
              {message}
            </p>
          )}

          <button
            type="submit"
            className="signup-submit"
            disabled={loading}
          >
            {loading ? "Creating Account..." : "Sign Up"}
          </button>
        </form>

        <p className="signup-login-text">
          Already have an account?{" "}
          <Link to="/login">Log In</Link>
        </p>
        <p className="signup-login-text">
          Are you a doctor&apos;s secretary?{" "}
          <Link to="/staff/apply">Apply for staff access</Link>
        </p>

      </div>
    </div>
  );
}

export default SignUp;
