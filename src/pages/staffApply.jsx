import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../lib/api";
import {
  getPasswordRequirementStatus,
  isPasswordValid,
} from "../lib/passwordRequirements";
import "./signup.css";

function StaffApply() {
  const [doctors, setDoctors] = useState([]);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [doctorId, setDoctorId] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("error");
  const [loadingDoctors, setLoadingDoctors] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    async function loadDoctors() {
      try {
        const data = await apiRequest("/staff/available-doctors");
        setDoctors(data || []);
      } catch {
        setMessage("We could not load available doctors. Please try again later.");
      } finally {
        setLoadingDoctors(false);
      }
    }

    loadDoctors();
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    setMessage("");

    if (!fullName.trim() || !email.trim() || !employeeId.trim() || !doctorId) {
      setMessage("Complete every field before submitting your application.");
      return;
    }

    if (!isPasswordValid(password)) {
      setMessage("Meet all password requirements before submitting your application.");
      return;
    }

    setSubmitting(true);

    try {
      await apiRequest("/auth/signup/staff", {
        method: "POST",
        body: {
          full_name: fullName.trim(),
          email: email.trim(),
          password,
          employee_id: employeeId.trim(),
          doctor_id: doctorId,
        },
      });

      setMessageType("success");
      setMessage(
        "Application submitted. An administrator will verify your employee ID and doctor assignment. You cannot log in until approved; try again later. If email confirmation is enabled, confirm your email first."
      );
    } catch (error) {
      setMessage(
        error instanceof Error &&
          error.message.includes("Database error saving new user")
          ? "That employee ID or doctor may already have a pending application. Refresh the page and choose an available doctor."
          : error instanceof Error
            ? error.message
            : "We could not submit your application. Check your connection and try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="signup-page">
      <section className="signup-box" aria-labelledby="staff-apply-title">
        <h1 id="staff-apply-title">Staff application</h1>
        <p className="signup-subtitle">
          Apply as a doctor&apos;s secretary. Admin approval is required before login.
        </p>

        <form onSubmit={handleSubmit} noValidate>
          <div className="signup-field">
            <label className="signup-label" htmlFor="staff-name">Full name</label>
            <input id="staff-name" value={fullName} onChange={(event) => setFullName(event.target.value)} autoComplete="name" required />
          </div>

          <div className="signup-field">
            <label className="signup-label" htmlFor="staff-email">Email address</label>
            <input id="staff-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required />
          </div>

          <div className="signup-field">
            <label className="signup-label" htmlFor="staff-employee-id">Employee ID</label>
            <input id="staff-employee-id" value={employeeId} onChange={(event) => setEmployeeId(event.target.value)} required />
            <p className="field-help">The administrator will manually verify this ID.</p>
          </div>

          <div className="signup-field">
            <label className="signup-label" htmlFor="staff-doctor">Doctor to support</label>
            <select
              id="staff-doctor"
              value={doctorId}
              onChange={(event) => setDoctorId(event.target.value)}
              required
              disabled={loadingDoctors || doctors.length === 0}
            >
              <option value="">
                {loadingDoctors ? "Loading available doctors..." : "Select an available doctor"}
              </option>
              {doctors.map((doctor) => (
                <option key={doctor.id} value={doctor.id}>
                  {doctor.full_name} — {doctor.specialization}
                </option>
              ))}
            </select>
            {!loadingDoctors && doctors.length === 0 && (
              <p className="field-help">There are no unassigned doctors available right now.</p>
            )}
          </div>

          <div className="signup-field">
            <label className="signup-label" htmlFor="staff-password">Password</label>
            <input
              id="staff-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              minLength={8}
              aria-describedby="staff-password-help staff-password-checklist"
              required
            />
            <p id="staff-password-help" className="field-help">
              Choose a strong password that meets every requirement:
            </p>
            <ul id="staff-password-checklist" className="password-checklist">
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
          </div>

          {message && (
            <p className={`signup-message ${messageType}`} role={messageType === "error" ? "alert" : "status"}>
              {message}
            </p>
          )}

          <button className="signup-submit" type="submit" disabled={submitting || loadingDoctors || doctors.length === 0}>
            {submitting ? "Submitting application..." : "Submit application"}
          </button>
        </form>

        <p className="signup-login-text">
          Already approved? <Link to="/login">Go to shared login</Link>
        </p>
      </section>
    </main>
  );
}

export default StaffApply;
