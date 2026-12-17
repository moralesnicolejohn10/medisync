import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { apiRequest } from "../lib/api";
import { syncHospitalCalendar } from "../lib/googleCalendar";
import "./appointment.css";

function localDateValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function toMinutes(value) {
  const [hours, minutes] = value.slice(0, 5).split(":").map(Number);
  return hours * 60 + minutes;
}

function displayTime(value) {
  const [hours, minutes] = value.split(":").map(Number);
  return new Date(2000, 0, 1, hours, minutes).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function Appointment() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [doctors, setDoctors] = useState([]);
  const [doctorId, setDoctorId] = useState(searchParams.get("doctor") || "");
  const [appointmentDate, setAppointmentDate] = useState(localDateValue(new Date()));
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), 1);
  });
  const [currentTime, setCurrentTime] = useState(() => new Date());
  const [schedule, setSchedule] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [calendarAvailability, setCalendarAvailability] = useState({});
  const [bookedTimes, setBookedTimes] = useState([]);
  const [loadingDoctors, setLoadingDoctors] = useState(true);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [calendarError, setCalendarError] = useState("");
  const [message, setMessage] = useState("");
  const [selectedTime, setSelectedTime] = useState("");
  const [booking, setBooking] = useState(false);
  const selectedTimeRef = useRef(selectedTime);
  const currentTimeRef = useRef(currentTime);
  selectedTimeRef.current = selectedTime;
  currentTimeRef.current = currentTime;

  useEffect(() => {
    const timer = window.setInterval(() => setCurrentTime(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    async function loadDoctors() {
      try {
        const data = await apiRequest("/doctors");
        setDoctors(data || []);
        if (!doctorId && data?.length) setDoctorId(data[0].id);
      } catch {
        setErrorMessage("Could not load doctors. Please try again later.");
      } finally {
        setLoadingDoctors(false);
      }
    }

    loadDoctors();
  }, []);

  const calendarCells = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cellCount = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;

    return Array.from({ length: cellCount }, (_, index) => {
      const day = index - firstWeekday + 1;
      return day > 0 && day <= daysInMonth ? new Date(year, month, day) : null;
    });
  }, [calendarMonth]);

  const loadCalendarAvailability = useCallback(async () => {
    if (!doctorId) {
      setCalendarAvailability({});
      return;
    }

    setCalendarError("");
    const monthStart = localDateValue(calendarMonth);
    const monthEnd = localDateValue(
      new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 0)
    );
    try {
      const data = await apiRequest(
        `/availability/calendar?doctor_id=${encodeURIComponent(doctorId)}&start_date=${monthStart}&end_date=${monthEnd}`
      );
      setCalendarAvailability(
        Object.fromEntries((data || []).map((day) => [day.availability_date, day.available_slots]))
      );
    } catch (error) {
      setCalendarAvailability({});
      setCalendarError(
        error instanceof Error
          ? `Could not load calendar availability: ${error.message}`
          : "Could not load calendar availability."
      );
    }
  }, [calendarMonth, doctorId]);

  useEffect(() => {
    loadCalendarAvailability();
  }, [loadCalendarAvailability]);

  const loadSlots = useCallback(async ({ clearSelection = true, showLoading = true } = {}) => {
    if (!doctorId || !appointmentDate) return;

    if (showLoading) setLoadingSlots(true);
    setErrorMessage("");
    if (clearSelection) setSelectedTime("");

    try {
      const data = await apiRequest(
        `/availability/slots?doctor_id=${encodeURIComponent(doctorId)}&date=${appointmentDate}`
      );
      const nextSchedule = data.schedule || [];
      const nextLeaves = data.leaves || [];
      const nextBookedTimes = (data.bookedTimes || []).map((time) => time.slice(0, 5));
      setSchedule(nextSchedule);
      setLeaves(nextLeaves);
      setBookedTimes(nextBookedTimes);
      const currentSelection = selectedTimeRef.current;
      const now = currentTimeRef.current;
      if (!clearSelection && currentSelection) {
        const selectedStart = toMinutes(currentSelection);
        const stillAvailable = nextSchedule.some(
          (slot) => slot.start_time.slice(0, 5) === currentSelection
        ) &&
          !nextBookedTimes.includes(currentSelection) &&
          !nextLeaves.some((leave) => {
            const leaveStart = leave.start_time ? toMinutes(leave.start_time) : 0;
            const leaveEnd = leave.end_time ? toMinutes(leave.end_time) : 24 * 60;
            const selectedEnd = nextSchedule.find(
              (slot) => slot.start_time.slice(0, 5) === currentSelection
            );
            return selectedEnd &&
              selectedStart < leaveEnd &&
              toMinutes(selectedEnd.end_time) > leaveStart;
          }) &&
          (appointmentDate !== localDateValue(now) ||
            selectedStart > now.getHours() * 60 + now.getMinutes());
        if (!stillAvailable) setSelectedTime("");
      }
    } catch {
      setErrorMessage("Could not check availability. Please refresh and try again.");
      setSchedule([]);
      setLeaves([]);
      setBookedTimes([]);
    } finally {
      if (showLoading) setLoadingSlots(false);
    }
  }, [appointmentDate, doctorId]);

  useEffect(() => {
    loadSlots();
  }, [loadSlots]);

  useEffect(() => {
    if (!doctorId) return undefined;

    const interval = window.setInterval(() => {
      loadSlots({ clearSelection: false, showLoading: false });
      loadCalendarAvailability();
    }, 30_000);

    return () => {
      window.clearInterval(interval);
    };
  }, [doctorId, loadCalendarAvailability, loadSlots]);

  const availableSlots = useMemo(() => {
    if (schedule.length === 0) return [];
    const blockedTimes = new Set(bookedTimes);
    const todayValue = localDateValue(currentTime);
    const currentMinutes = currentTime.getHours() * 60 + currentTime.getMinutes();
    const leaveRanges = leaves.map((leave) => ({
      start: leave.start_time ? toMinutes(leave.start_time) : 0,
      end: leave.end_time ? toMinutes(leave.end_time) : 24 * 60,
    }));

    return schedule
      .filter((slot) => {
        const start = toMinutes(slot.start_time);
        const end = toMinutes(slot.end_time);
        const alreadyPassed =
          appointmentDate < todayValue ||
          (appointmentDate === todayValue && start <= currentMinutes);
        return !alreadyPassed &&
          !blockedTimes.has(slot.start_time.slice(0, 5)) &&
          !leaveRanges.some((leave) => start < leave.end && end > leave.start);
      })
      .map((slot) => ({
        start: slot.start_time.slice(0, 5),
        end: slot.end_time.slice(0, 5),
      }));
  }, [appointmentDate, bookedTimes, currentTime, leaves, schedule]);

  async function handleBooking(event) {
    event.preventDefault();
    setMessage("");
    setErrorMessage("");

    if (!doctorId || !appointmentDate || !selectedTime) {
      setErrorMessage("Choose a doctor, date, and available time.");
      return;
    }

    const bookingTime = new Date();
    const selectedMinutes = toMinutes(selectedTime);
    const bookingToday = localDateValue(bookingTime);
    const bookingMinutes = bookingTime.getHours() * 60 + bookingTime.getMinutes();
    if (
      appointmentDate < bookingToday ||
      (appointmentDate === bookingToday && selectedMinutes <= bookingMinutes)
    ) {
      setErrorMessage("That appointment time has already passed. Choose a future time.");
      setSelectedTime("");
      setCurrentTime(bookingTime);
      return;
    }

    setBooking(true);
    try {
      const { user } = await apiRequest("/auth/session");
      if (!user) {
        navigate("/login", { state: { message: "Log in with your patient account to book an appointment." } });
        return;
      }

      const { appointment_id: appointmentId } = await apiRequest("/appointments", {
        method: "POST",
        body: {
          doctor_id: doctorId,
          appointment_date: appointmentDate,
          appointment_time: selectedTime,
        },
      });

      setMessage("Appointment request submitted. The doctor's secretary will confirm it.");
      setSelectedTime("");
      await loadSlots();
      await loadCalendarAvailability();
      const calendarError = await syncHospitalCalendar(appointmentId);
      if (calendarError) {
        setErrorMessage(`Appointment booked, but Google Calendar sync failed: ${calendarError}`);
      }
    } catch (error) {
      const errorText = error instanceof Error ? error.message.toLowerCase() : "";
      setErrorMessage(
        errorText.includes("already passed")
          ? "That appointment time has already passed. Choose a future time."
          : errorText.includes("just booked")
            ? "That time was just booked by another patient. Please choose another time."
            : error instanceof Error
              ? error.message
              : "Appointment could not be booked. Please try again."
      );
      if (error?.status === 401) {
        navigate("/login", { state: { message: "Log in with your patient account to book an appointment." } });
      }
    } finally {
      setBooking(false);
    }
  }

  const selectedDoctor = doctors.find((doctor) => doctor.id === doctorId);
  const morningSlots = availableSlots.filter((slot) => Number(slot.start.slice(0, 2)) < 12);
  const afternoonSlots = availableSlots.filter((slot) => Number(slot.start.slice(0, 2)) >= 12);
  const todayValue = localDateValue(new Date());
  const currentMonth = new Date();
  const isCurrentMonth =
    calendarMonth.getFullYear() === currentMonth.getFullYear() &&
    calendarMonth.getMonth() === currentMonth.getMonth();

  return (
    <main className="appointment-page">
      <header className="appointment-header">
        <h1>Book an Appointment</h1>
        <p>Choose an available time. Your request will be sent to the doctor&apos;s secretary.</p>
      </header>

      <form className="appointment-booking-card" onSubmit={handleBooking}>
        <div className="appointment-field">
          <label htmlFor="appointment-doctor">Doctor</label>
          <select
            id="appointment-doctor"
            value={doctorId}
            onChange={(event) => setDoctorId(event.target.value)}
            disabled={loadingDoctors || doctors.length === 0}
            required
          >
            <option value="">Select a doctor</option>
            {doctors.map((doctor) => (
              <option key={doctor.id} value={doctor.id}>
                {doctor.full_name} — {doctor.specialization}
              </option>
            ))}
          </select>
        </div>

        <div className="appointment-field">
          <span className="appointment-date-label">Appointment date</span>
          <div className="appointment-calendar">
            <div className="appointment-calendar-header">
              <button
                type="button"
                aria-label="Previous month"
                disabled={isCurrentMonth}
                onClick={() => setCalendarMonth((month) =>
                  new Date(month.getFullYear(), month.getMonth() - 1, 1)
                )}
              >
                &lt;
              </button>
              <h2>
                {calendarMonth.toLocaleDateString(undefined, {
                  month: "long",
                  year: "numeric",
                })}
              </h2>
              <button
                type="button"
                aria-label="Next month"
                onClick={() => setCalendarMonth((month) =>
                  new Date(month.getFullYear(), month.getMonth() + 1, 1)
                )}
              >
                &gt;
              </button>
            </div>
            <div className="appointment-calendar-grid appointment-calendar-weekdays" aria-hidden="true">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
                <span key={day}>{day}</span>
              ))}
            </div>
            <div className="appointment-calendar-grid appointment-calendar-days" role="group" aria-label="Choose appointment date">
              {calendarCells.map((date, index) => {
                if (!date) return <span className="appointment-calendar-empty" key={`empty-${index}`} />;
                const dateValue = localDateValue(date);
                const availableSlotsForDate = calendarAvailability[dateValue];
                const isAvailabilityLoaded = availableSlotsForDate !== undefined;
                const isAvailable = isAvailabilityLoaded && availableSlotsForDate > 0;
                const isPast = dateValue < todayValue;
                const isSelected = dateValue === appointmentDate;
                const isUnavailable = isAvailabilityLoaded && !isAvailable && !isPast;
                return (
                  <button
                    type="button"
                    key={dateValue}
                    className={[
                      "appointment-calendar-day",
                      isAvailable ? "available" : "",
                      isUnavailable ? "unavailable" : "",
                      isSelected ? "selected" : "",
                    ].filter(Boolean).join(" ")}
                    disabled={isPast || isUnavailable || !isAvailabilityLoaded}
                    aria-label={`${date.toLocaleDateString()}${
                      isAvailabilityLoaded
                        ? isAvailable
                          ? `, ${availableSlotsForDate} available times`
                          : ", no availability"
                        : ", checking availability"
                    }`}
                    aria-pressed={isSelected}
                    onClick={() => setAppointmentDate(dateValue)}
                  >
                    {date.getDate()}
                  </button>
                );
              })}
            </div>
            <div className="appointment-calendar-legend">
              <span><i className="availability-indicator available" aria-hidden="true" /> Available</span>
              <span><i className="availability-indicator unavailable" aria-hidden="true" /> No available times</span>
              <span>Selected date: {new Date(`${appointmentDate}T00:00:00`).toLocaleDateString()}</span>
            </div>
            {calendarError && <p className="appointment-feedback error" role="alert">{calendarError}</p>}
          </div>
        </div>

        {selectedDoctor && (
          <h2 className="appointment-slot-heading">
            Available times for {selectedDoctor.full_name}
          </h2>
        )}

        {loadingSlots ? (
          <p role="status">Checking available times...</p>
        ) : schedule.length === 0 ? (
          <p className="appointment-empty" role="status">
            This doctor has no published hours for the selected day.
          </p>
        ) : availableSlots.length === 0 ? (
          <p className="appointment-empty" role="status">
            No appointment times are available. Choose another date.
          </p>
        ) : (
          <section className="appointment-times-section" aria-labelledby="appointment-times-title">
            <h2 id="appointment-times-title">Choose an available time</h2>
            <div className="appointment-time-columns">
              {[
                ["Morning", morningSlots],
                ["Afternoon", afternoonSlots],
              ].map(([period, slots]) => (
                <fieldset className="appointment-time-options" key={period}>
                  <legend>{period}</legend>
                  {slots.length === 0 ? (
                    <p className="appointment-period-empty">No {period.toLowerCase()} times available.</p>
                  ) : (
                    slots.map((slot) => (
                      <label className={selectedTime === slot.start ? "time-option selected" : "time-option"} key={slot.start}>
                        <input
                          type="radio"
                          name="appointment-time"
                          value={slot.start}
                          checked={selectedTime === slot.start}
                          onChange={() => setSelectedTime(slot.start)}
                        />
                        {displayTime(slot.start)}–{displayTime(slot.end)}
                      </label>
                    ))
                  )}
                </fieldset>
              ))}
            </div>
          </section>
        )}

        {errorMessage && <p className="appointment-feedback error" role="alert">{errorMessage}</p>}
        {message && <p className="appointment-feedback success" role="status">{message}</p>}
        {message && (
          <Link className="appointment-view-bookings" to="/my-appointments">
            View my appointments
          </Link>
        )}

        <button className="appointment-submit" type="submit" disabled={booking || loadingSlots || availableSlots.length === 0}>
          {booking ? "Submitting..." : "Request appointment"}
        </button>
      </form>

      <p className="appointment-footer">
        Looking for another doctor? <Link to="/doctors">Browse doctors</Link>
      </p>
    </main>
  );
}

export default Appointment;
