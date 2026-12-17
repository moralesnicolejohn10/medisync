import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiRequest } from "../lib/api";
import "./staffDashboard.css";

const APPOINTMENTS_PER_PAGE = 10;

const weekDays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function formatClockTime(value) {
  const [hours, minutes] = value.slice(0, 5).split(":").map(Number);
  const period = hours < 12 ? "AM" : "PM";
  const standardHour = hours % 12 || 12;
  return `${standardHour}:${String(minutes).padStart(2, "0")} ${period}`;
}

function StaffDashboard() {
  const navigate = useNavigate();
  const [staffName, setStaffName] = useState("");
  const [doctor, setDoctor] = useState(null);
  const [schedules, setSchedules] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [appointmentPage, setAppointmentPage] = useState(1);
  const [activeSection, setActiveSection] = useState("appointments");
  const [loading, setLoading] = useState(true);
  const [refreshingAppointments, setRefreshingAppointments] = useState(false);
  const [saving, setSaving] = useState(false);
  const [processingId, setProcessingId] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [message, setMessage] = useState("");
  const [scheduleForm, setScheduleForm] = useState({
    day: "1",
    start: "09:00",
    end: "09:30",
  });
  const [leaveForm, setLeaveForm] = useState({ date: "", reason: "" });
  const [doctorDetailsForm, setDoctorDetailsForm] = useState({
    contactNumber: "",
    roomLocation: "",
  });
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

  const loadDashboard = useCallback(async () => {
    setErrorMessage("");
    try {
      const { user, access } = await apiRequest("/auth/session");
      if (!user) {
        navigate("/login", { replace: true });
        return;
      }

      if (access.role === "admin") {
        navigate("/admin-dashboard", { replace: true });
        return;
      }
      if (access.role !== "staff") {
        navigate("/profile", { replace: true });
        return;
      }
      if (!access.login_allowed) {
        await apiRequest("/auth/logout", { method: "POST" });
        navigate("/login", { replace: true });
        return;
      }

      const dashboard = await apiRequest("/staff/dashboard");
      setStaffName(dashboard.staffName);
      setDoctor(dashboard.doctor);
      setDoctorDetailsForm({
        contactNumber: dashboard.doctor.contact_number || "",
        roomLocation: dashboard.doctor.room_location || "",
      });
      setSchedules(dashboard.schedules || []);
      setLeaves(dashboard.leaves || []);
      setAppointments(dashboard.appointments || []);
    } catch (error) {
      if (error.status === 401) {
        navigate("/login", { replace: true });
      } else {
        setErrorMessage(error instanceof Error ? error.message : "Could not load staff dashboard data.");
      }
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const doctorId = doctor?.id;

  const refreshAppointments = useCallback(async (showFeedback = true) => {
    if (!doctorId) return;

    if (showFeedback) {
      setRefreshingAppointments(true);
      setErrorMessage("");
      setMessage("");
    }

    try {
      const data = await apiRequest("/staff/appointments");
      setAppointments(data || []);
      if (showFeedback) setMessage("Appointments refreshed.");
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? `Appointments could not be refreshed: ${error.message}`
          : "Appointments could not be refreshed. Please try again."
      );
    } finally {
      if (showFeedback) setRefreshingAppointments(false);
    }
  }, [doctorId]);

  useEffect(() => {
    if (!doctorId) return undefined;
    const interval = window.setInterval(() => refreshAppointments(false), 30_000);
    return () => window.clearInterval(interval);
  }, [doctorId, refreshAppointments]);

  async function handleLogout() {
    try {
      await apiRequest("/auth/logout", { method: "POST" });
      navigate("/login", { replace: true });
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Could not log out. Please try again.");
      return;
    }
  }

  async function saveSchedule(event) {
    event.preventDefault();
    if (!doctor) return;

    setErrorMessage("");
    setMessage("");
    const [startHour, startMinute] = scheduleForm.start.split(":").map(Number);
    const [endHour, endMinute] = scheduleForm.end.split(":").map(Number);
    const startMinutes = startHour * 60 + startMinute;
    const endMinutes = endHour * 60 + endMinute;
    const slotDurationMinutes = endMinutes - startMinutes;

    if (slotDurationMinutes < 10 || slotDurationMinutes > 180) {
      setErrorMessage("Each availability must be between 10 minutes and 3 hours.");
      return;
    }

    const hasOverlap = schedules.some((schedule) => {
      if (schedule.day_of_week !== Number(scheduleForm.day)) return false;
      const existingStart = Number(schedule.start_time.slice(0, 2)) * 60 +
        Number(schedule.start_time.slice(3, 5));
      const existingEnd = Number(schedule.end_time.slice(0, 2)) * 60 +
        Number(schedule.end_time.slice(3, 5));
      return startMinutes < existingEnd && endMinutes > existingStart;
    });

    if (hasOverlap) {
      setErrorMessage("This time overlaps an availability already saved for that day.");
      return;
    }

    setSaving(true);
    try {
      await apiRequest("/staff/schedules", {
        method: "POST",
        body: {
          day_of_week: Number(scheduleForm.day),
          start_time: scheduleForm.start,
          end_time: scheduleForm.end,
          slot_duration_minutes: slotDurationMinutes,
        },
      });
      setMessage(
        `${weekDays[Number(scheduleForm.day)]} ${formatClockTime(scheduleForm.start)}–${formatClockTime(scheduleForm.end)} availability saved.`
      );
      await loadDashboard();
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Availability could not be saved. Check the time range and try again."
      );
    } finally {
      setSaving(false);
    }
  }

  async function removeSchedule(scheduleId, day) {
    if (!doctor) return;
    try {
      await apiRequest(`/staff/schedules/${scheduleId}`, { method: "DELETE" });
      setMessage(`${weekDays[day]} availability removed.`);
      await loadDashboard();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Availability could not be removed.");
    }
  }

  async function saveDoctorDetails(event) {
    event.preventDefault();
    if (!doctor) return;

    setSaving(true);
    setErrorMessage("");
    setMessage("");
    try {
      await apiRequest("/staff/doctor-details", {
        method: "PATCH",
        body: {
          contact_number: doctorDetailsForm.contactNumber.trim(),
          room_location: doctorDetailsForm.roomLocation.trim(),
        },
      });
      setMessage("Doctor contact and room details saved.");
      await loadDashboard();
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Doctor details could not be saved. Please try again."
      );
    } finally {
      setSaving(false);
    }
  }

  async function addLeave(event) {
    event.preventDefault();
    if (!doctor || !leaveForm.date) return;

    setSaving(true);
    setErrorMessage("");
    try {
      await apiRequest("/staff/leaves", {
        method: "POST",
        body: {
          leave_date: leaveForm.date,
          reason: leaveForm.reason.trim(),
        },
      });
      setMessage("Doctor leave added; patients will no longer see times for that date.");
      setLeaveForm({ date: "", reason: "" });
      await loadDashboard();
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Leave could not be added. Check whether a leave already exists for that date."
      );
    } finally {
      setSaving(false);
    }
  }

  async function removeLeave(leaveId) {
    try {
      await apiRequest(`/staff/leaves/${leaveId}`, { method: "DELETE" });
      setMessage("Doctor leave removed.");
      await loadDashboard();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Doctor leave could not be removed.");
    }
  }

  async function updateAppointmentStatus(appointmentId, status) {
    setProcessingId(appointmentId);
    setErrorMessage("");
    setMessage("");

    try {
      const result = await apiRequest(`/staff/appointments/${appointmentId}/status`, {
        method: "POST",
        body: { status },
      });

      await loadDashboard();
      setMessage(`Appointment marked ${status.toLowerCase()}.`);
      if (result.calendarError) {
        setErrorMessage(`Status updated, but Google Calendar sync failed: ${result.calendarError}`);
      }
    } catch (error) {
      const details =
        error && typeof error === "object" && "message" in error
          ? error.message
          : "Unknown database error.";
      setErrorMessage(`Appointment status could not be updated: ${details}`);
    } finally {
      setProcessingId("");
    }
  }

  if (loading) {
    return <main className="staff-loading" aria-live="polite"><p>Loading staff dashboard...</p></main>;
  }

  return (
    <main className="staff-dashboard">
      <aside className="staff-sidebar" aria-label="Staff dashboard navigation">
        <div className="staff-brand">
          <img className="staff-brand-logo" src="/medisync-mark.jpg" alt="" />
          <div><strong>MediSync</strong></div>
        </div>
        <nav className="staff-nav">
          {[
            ["appointments", "Appointments"],
            ["schedule", "Schedule & leave"],
            ["doctor-details", "Doctor details"],
          ].map(([section, label]) => (
            <button
              type="button"
              key={section}
              className={activeSection === section ? "active" : ""}
              aria-current={activeSection === section ? "page" : undefined}
              onClick={() => setActiveSection(section)}
            >
              {label}
            </button>
          ))}
        </nav>
        <button type="button" className="staff-logout" onClick={handleLogout}>Log out</button>
      </aside>

      <section className="staff-main">
        <header className="staff-header">
          <div>
            <p className="staff-date">Assigned doctor</p>
            <h1>{doctor ? `${doctor.full_name} — ${doctor.specialization}` : "Staff dashboard"}</h1>
          </div>
          <div className="staff-profile">
            <span aria-hidden="true">{staffName.charAt(0).toUpperCase()}</span>
            <div><strong>{staffName}</strong><small>Doctor&apos;s secretary</small></div>
          </div>
        </header>

        {errorMessage && <p className="staff-feedback error" role="alert">{errorMessage}</p>}
        {message && <p className="staff-status" role="status">{message}</p>}

        {!doctor ? (
          <section className="appointments-panel">
            <p>No doctor assignment is available for this account yet.</p>
          </section>
        ) : activeSection === "appointments" ? (
          <section className="appointments-panel" aria-labelledby="staff-appointments-title">
            <div className="panel-heading">
              <div>
                <p className="panel-eyebrow">Assigned doctor only</p>
                <h2 id="staff-appointments-title">Patient appointments</h2>
              </div>
              <button
                type="button"
                onClick={refreshAppointments}
                disabled={refreshingAppointments}
                aria-live="polite"
              >
                {refreshingAppointments ? "Refreshing..." : "Refresh"}
              </button>
            </div>

            {appointments.length === 0 ? (
              <p className="no-appointments" role="status">No appointments have been requested for this doctor.</p>
            ) : (
              <div className="appointment-table-wrap">
                <table className="appointment-table">
                  <thead>
                    <tr><th>Patient</th><th>Date</th><th>Time</th><th>Status</th><th>Action</th></tr>
                  </thead>
                  <tbody>
                    {visibleAppointments.map((appointment) => {
                      const nextStatus =
                        appointment.status === "Pending" ? "Confirmed" :
                        appointment.status === "Confirmed" ? "Completed" : null;
                      return (
                        <tr key={appointment.id}>
                          <td>{appointment.patient_name}</td>
                          <td>{appointment.appointment_date}</td>
                          <td>{formatClockTime(appointment.appointment_time)}</td>
                          <td><span className={`status-pill ${appointment.status.toLowerCase()}`}>{appointment.status}</span></td>
                          <td>
                            <div className="appointment-row-actions">
                              {nextStatus && (
                                <button
                                  type="button"
                                  className="table-action"
                                  disabled={processingId === appointment.id}
                                  onClick={() => updateAppointmentStatus(appointment.id, nextStatus)}
                                >
                                  {nextStatus === "Confirmed" ? "Confirm" : "Complete"}
                                </button>
                              )}
                              {appointment.status !== "Cancelled" && appointment.status !== "Completed" && (
                                <button
                                  type="button"
                                  className="table-action cancel"
                                  disabled={processingId === appointment.id}
                                  onClick={() => updateAppointmentStatus(appointment.id, "Cancelled")}
                                >
                                  Cancel
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {appointmentPageCount > 1 && (
                  <nav className="appointment-pagination" aria-label="Appointment pages">
                    <span>
                      Showing {(currentAppointmentPage - 1) * APPOINTMENTS_PER_PAGE + 1}–
                      {Math.min(currentAppointmentPage * APPOINTMENTS_PER_PAGE, appointments.length)} of{" "}
                      {appointments.length} appointments
                    </span>
                    <div className="appointment-pagination-controls">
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
              </div>
            )}
          </section>
        ) : activeSection === "schedule" ? (
          <div className="staff-schedule-layout">
            <section className="appointments-panel">
              <h2>Weekly availability</h2>
              <p className="staff-help">
                Add each appointment time separately. Use separate entries for breaks and different hours on each day.
              </p>
              <form className="staff-schedule-form" onSubmit={saveSchedule}>
                <label htmlFor="schedule-day">Day</label>
                <select id="schedule-day" value={scheduleForm.day} onChange={(event) => setScheduleForm({ ...scheduleForm, day: event.target.value })}>
                  {weekDays.map((day, index) => <option value={index} key={day}>{day}</option>)}
                </select>
                <label htmlFor="schedule-start">Start time</label>
                <input id="schedule-start" type="time" lang="en-US" value={scheduleForm.start} onChange={(event) => setScheduleForm({ ...scheduleForm, start: event.target.value })} required />
                <label htmlFor="schedule-end">End time</label>
                <input id="schedule-end" type="time" lang="en-US" value={scheduleForm.end} onChange={(event) => setScheduleForm({ ...scheduleForm, end: event.target.value })} required />
                <button type="submit" disabled={saving}>{saving ? "Saving..." : "Add availability"}</button>
              </form>

              <h3 className="staff-weekly-heading">Weekly schedule at a glance</h3>
              <div className="staff-weekly-grid-wrap">
                <div className="staff-weekly-grid">
                  {weekDays.map((day, dayIndex) => {
                    const daySchedules = schedules.filter((schedule) => schedule.day_of_week === dayIndex);
                    return (
                      <section className="staff-weekday-column" key={day} aria-label={`${day} availability`}>
                        <h4>{day}</h4>
                        {daySchedules.length === 0 ? (
                          <p className="staff-weekday-empty">No times set</p>
                        ) : (
                          <ul>
                            {daySchedules.map((schedule) => (
                              <li key={schedule.id}>
                                <span>
                                  {formatClockTime(schedule.start_time)}–{formatClockTime(schedule.end_time)}
                                </span>
                                <button
                                  type="button"
                                  aria-label={`Remove ${day} ${formatClockTime(schedule.start_time)} availability`}
                                  onClick={() => removeSchedule(schedule.id, schedule.day_of_week)}
                                >
                                  Remove
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </section>
                    );
                  })}
                </div>
              </div>
            </section>

            <section className="appointments-panel">
              <h2>Doctor leave / absence</h2>
              <p className="staff-help">Adding a leave blocks all appointment times on that date.</p>
              <form className="staff-schedule-form" onSubmit={addLeave}>
                <label htmlFor="leave-date">Date</label>
                <input id="leave-date" type="date" min={new Date().toISOString().slice(0, 10)} value={leaveForm.date} onChange={(event) => setLeaveForm({ ...leaveForm, date: event.target.value })} required />
                <label htmlFor="leave-reason">Reason (optional)</label>
                <input id="leave-reason" value={leaveForm.reason} onChange={(event) => setLeaveForm({ ...leaveForm, reason: event.target.value })} maxLength={200} />
                <button type="submit" disabled={saving}>{saving ? "Saving..." : "Add leave"}</button>
              </form>
              <ul className="staff-schedule-list">
                {leaves.map((leave) => (
                  <li key={leave.id}>
                    <span><strong>{leave.leave_date}</strong>{leave.reason ? ` — ${leave.reason}` : ""}</span>
                    <button type="button" onClick={() => removeLeave(leave.id)}>Remove</button>
                  </li>
                ))}
                {leaves.length === 0 && <li>No upcoming leave recorded.</li>}
              </ul>
            </section>
          </div>
        ) : (
          <section className="appointments-panel staff-doctor-details-panel" aria-labelledby="staff-doctor-details-title">
            <div className="panel-heading">
              <div>
                <p className="panel-eyebrow">Patient-facing information</p>
                <h2 id="staff-doctor-details-title">Doctor contact & room</h2>
              </div>
            </div>
            <p className="staff-help">
              These details appear on the public doctor directory so patients know how to contact the assigned staff and where to find the doctor.
            </p>
            <form className="staff-doctor-details-form" onSubmit={saveDoctorDetails}>
              <label htmlFor="staff-doctor-contact">Staff contact number</label>
              <input
                id="staff-doctor-contact"
                type="tel"
                value={doctorDetailsForm.contactNumber}
                onChange={(event) => setDoctorDetailsForm({
                  ...doctorDetailsForm,
                  contactNumber: event.target.value,
                })}
                maxLength={40}
                placeholder="Example: 0912-345-6789"
                autoComplete="tel"
              />
              <label htmlFor="staff-doctor-room">Doctor room location</label>
              <input
                id="staff-doctor-room"
                value={doctorDetailsForm.roomLocation}
                onChange={(event) => setDoctorDetailsForm({
                  ...doctorDetailsForm,
                  roomLocation: event.target.value,
                })}
                maxLength={120}
                placeholder="Example: Building A - Room 204"
              />
              <button type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save doctor details"}
              </button>
            </form>
          </section>
        )}
      </section>
    </main>
  );
}

export default StaffDashboard;
