import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { apiRequest } from "../lib/api";
import { syncHospitalCalendar } from "../lib/googleCalendar";
import "./myAppointments.css";

const APPOINTMENTS_PER_PAGE = 10;

function displayAppointmentTime(value) {
  const [hours, minutes] = value.slice(0, 5).split(":").map(Number);
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${hours < 12 ? "AM" : "PM"}`;
}

function displayAppointmentDate(value) {
  return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function MyAppointments() {
  const navigate = useNavigate();
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingAppointments, setLoadingAppointments] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [message, setMessage] = useState("");
  const [cancellingId, setCancellingId] = useState("");
  const [appointmentPage, setAppointmentPage] = useState(1);
  const appointmentPageCount = Math.ceil(appointments.length / APPOINTMENTS_PER_PAGE);
  const currentAppointmentPage = Math.min(
    appointmentPage,
    Math.max(appointmentPageCount, 1)
  );
  const visibleAppointments = appointments.slice(
    (currentAppointmentPage - 1) * APPOINTMENTS_PER_PAGE,
    currentAppointmentPage * APPOINTMENTS_PER_PAGE
  );

  useEffect(() => {
    setAppointmentPage((page) => Math.min(page, Math.max(appointmentPageCount, 1)));
  }, [appointmentPageCount]);

  const loadAppointments = useCallback(async () => {
    setLoadingAppointments(true);
    setErrorMessage("");

    try {
      const data = await apiRequest("/patient/appointments");
      setAppointments(data || []);
    } catch (error) {
      if (error.status === 401) {
        navigate("/login", { replace: true });
        return;
      }
      setErrorMessage(
        `Could not load your appointments: ${
          error instanceof Error ? error.message : "Unknown connection error."
        }`
      );
      setAppointments([]);
    } finally {
      setLoadingAppointments(false);
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    async function verifyPatient() {
      let access;
      try {
        const session = await apiRequest("/auth/session");
        if (!session.user) {
          navigate("/login", { replace: true });
          return;
        }
        access = session.access;
      } catch (error) {
        if (error.status === 401) {
          navigate("/login", { replace: true });
          return;
        }
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Could not verify your account. Please log in again."
        );
        setLoading(false);
        return;
      }
      if (access.role === "staff") {
        navigate("/staff-dashboard", { replace: true });
        return;
      }
      if (access.role === "admin") {
        navigate("/admin-dashboard", { replace: true });
        return;
      }

      await loadAppointments();
    }

    verifyPatient();
  }, [loadAppointments, navigate]);

  async function cancelAppointment(appointmentId) {
    if (!window.confirm("Cancel this appointment? This will release the time for another patient.")) {
      return;
    }

    setCancellingId(appointmentId);
    setMessage("");
    setErrorMessage("");

    try {
      await apiRequest(`/patient/appointments/${appointmentId}/cancel`, {
        method: "POST",
      });

      const calendarError = await syncHospitalCalendar(appointmentId);
      await loadAppointments();
      setMessage(
        calendarError
          ? "Appointment cancelled, but the hospital Google Calendar could not be updated."
          : "Appointment cancelled."
      );
      if (calendarError) {
        setErrorMessage(`Google Calendar sync failed: ${calendarError}`);
      }
    } catch (error) {
      if (error.status === 401) {
        navigate("/login", { replace: true });
        return;
      }
      setErrorMessage(
        `Appointment could not be cancelled: ${
          error instanceof Error ? error.message : "Unknown connection error."
        }`
      );
    } finally {
      setCancellingId("");
    }
  }

  if (loading) {
    return <main className="my-appointments-page"><p role="status">Loading your appointments...</p></main>;
  }

  return (
    <main className="my-appointments-page">
      <header className="my-appointments-header">
        <div>
          <p className="my-appointments-eyebrow">Patient dashboard</p>
          <h1>My Appointment</h1>
          <p>Review your bookings and their current status.</p>
        </div>
        <button type="button" onClick={loadAppointments} disabled={loadingAppointments}>
          {loadingAppointments ? "Refreshing..." : "Refresh"}
        </button>
      </header>

      {errorMessage && <p className="my-appointments-feedback error" role="alert">{errorMessage}</p>}
      {message && <p className="my-appointments-feedback success" role="status">{message}</p>}

      {loadingAppointments ? (
        <p className="my-appointments-empty" role="status">Refreshing appointments...</p>
      ) : appointments.length === 0 ? (
        <section className="my-appointments-empty">
          <p>You do not have any appointments yet.</p>
          <Link to="/appointment">Book an appointment</Link>
        </section>
      ) : (
        <ul className="my-appointments-list">
          {visibleAppointments.map((appointment) => (
            <li className="my-appointment-card" key={appointment.id}>
              <div className="my-appointment-details">
                <strong>{appointment.doctor_name}</strong>
                <span>{appointment.specialization}</span>
                <span>
                  {displayAppointmentDate(appointment.appointment_date)} at{" "}
                  {displayAppointmentTime(appointment.appointment_time)}
                </span>
              </div>
              <div className="my-appointment-actions">
                <span className={`my-appointment-status ${appointment.status.toLowerCase()}`}>
                  {appointment.status}
                </span>
                {["Pending", "Confirmed"].includes(appointment.status) && (
                  <button
                    type="button"
                    className="my-appointment-cancel"
                    disabled={cancellingId === appointment.id}
                    onClick={() => cancelAppointment(appointment.id)}
                  >
                    {cancellingId === appointment.id ? "Cancelling..." : "Cancel appointment"}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {!loadingAppointments && appointmentPageCount > 1 && (
        <nav className="my-appointments-pagination" aria-label="Appointment pages">
          <span>
            Showing {(currentAppointmentPage - 1) * APPOINTMENTS_PER_PAGE + 1}–
            {Math.min(currentAppointmentPage * APPOINTMENTS_PER_PAGE, appointments.length)} of{" "}
            {appointments.length} appointments
          </span>
          <div className="my-appointments-pagination-controls">
            <button
              type="button"
              onClick={() => setAppointmentPage(currentAppointmentPage - 1)}
              disabled={currentAppointmentPage === 1}
            >
              Previous
            </button>
            <span aria-live="polite">
              Page {currentAppointmentPage} of {appointmentPageCount}
            </span>
            <button
              type="button"
              onClick={() => setAppointmentPage(currentAppointmentPage + 1)}
              disabled={currentAppointmentPage === appointmentPageCount}
            >
              Next
            </button>
          </div>
        </nav>
      )}
    </main>
  );
}

export default MyAppointments;
