
import React, { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { apiRequest } from "../lib/api";
import "./login.css";

function Login({ adminOnly = false }) {
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState(location.state?.message || "");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [selectedRole, setSelectedRole] = useState("patient");

  const navigate = useNavigate();

  async function handleLogin(event) {
    event.preventDefault();
    setMessage("");
    setFieldErrors({});

    const errors = {};
    const cleanEmail = email.trim();

    if (!cleanEmail) {
      errors.email = "Enter your email address.";
    }
    if (!password) {
      errors.password = "Enter your password.";
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setMessage("Please review the highlighted fields.");
      return;
    }

    setLoading(true);

    try {
      const { access } = await apiRequest("/auth/login", {
        method: "POST",
        body: {
          email: cleanEmail,
          password,
          selectedRole,
          adminOnly,
        },
      });

      if (access.role === "staff") {
        navigate("/staff-dashboard");
      } else if (access.role === "admin") {
        navigate("/admin-dashboard");
      } else if (access.role === "patient") {
        navigate("/home");
      } else {
        await signOutWithMessage("This account does not have a supported application role.");
      }
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "We could not complete your login. Check your connection and try again."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-box">
        <h1>{adminOnly ? "Admin Sign In" : "Welcome Back"}</h1>
        <p className="login-subtitle">
          {adminOnly
            ? "Sign in with your private Admin account"
            : "Log in to your hospital appointment account"}
        </p>

        <form onSubmit={handleLogin} noValidate>
          {!adminOnly && (
            <fieldset className="login-role-selector">
              <legend>Choose account type</legend>
              <label className={selectedRole === "patient" ? "selected" : ""}>
                <input
                  type="radio"
                  name="account-type"
                  value="patient"
                  checked={selectedRole === "patient"}
                  onChange={() => setSelectedRole("patient")}
                />
                Patient
              </label>
              <label className={selectedRole === "staff" ? "selected" : ""}>
                <input
                  type="radio"
                  name="account-type"
                  value="staff"
                  checked={selectedRole === "staff"}
                  onChange={() => setSelectedRole("staff")}
                />
                Staff
              </label>
            </fieldset>
          )}

          <div className="login-field">
            <label className="login-label" htmlFor="login-email">Email address</label>
            <input
              id="login-email"
              type="email"
              placeholder="name@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? "login-email-error" : undefined}
              required
            />
            {fieldErrors.email && (
              <p id="login-email-error" className="field-error">{fieldErrors.email}</p>
            )}
          </div>

          <div className="login-field">
            <label className="login-label" htmlFor="login-password">Password</label>
            <div className="password-control">
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                placeholder="Enter your password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? "login-password-error" : undefined}
                required
              />
              <button
                type="button"
                className="password-toggle"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
            {fieldErrors.password && (
              <p id="login-password-error" className="field-error">{fieldErrors.password}</p>
            )}
          </div>

          {message && (
            <p className="login-message" role="alert" aria-live="assertive">
              {message}
            </p>
          )}

          <button
            type="submit"
            className="login-submit"
            disabled={loading}
          >
            {loading ? "Logging In..." : "Log In"}
          </button>
        </form>

        {adminOnly ? (
          <p className="signup-text">
            <Link to="/login">Patient or Staff login</Link>
          </p>
        ) : (
          <>
            <p className="signup-text">
              Patient?{" "}
              <Link to="/signup">Create an account</Link>
            </p>
            <p className="signup-text">
              Doctor&apos;s secretary?{" "}
              <Link to="/staff/apply">Apply for staff access</Link>
            </p>
          </>
        )}

      </div>
    </div>
  );
}

export default Login;
