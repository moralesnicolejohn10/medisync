import "dotenv/config";
import express from "express";
import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequestSupabase, getSupabaseConfig } from "./supabase.js";
import { createAppointmentWebhookHandler } from "./appointmentWebhook.js";

const app = express();
const port = Number(process.env.PORT) || 3000;
const rootDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(rootDirectory, "..");

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function asyncRoute(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

function requireBodyString(body, name, maxLength = 500) {
  const value = body?.[name];
  if (typeof value !== "string" || value.trim().length === 0 || value.length > maxLength) {
    throw new ApiError(400, `A valid ${name.replaceAll("_", " ")} is required.`);
  }
  return value.trim();
}

function requirePassword(body) {
  const value = body?.password;
  if (typeof value !== "string" || value.length === 0 || value.length > 1024) {
    throw new ApiError(400, "A valid password is required.");
  }
  return value;
}

function isUuid(value) {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function isDate(value) {
  return typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

function isTime(value) {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function supabaseFailure(error, status = 400) {
  return new ApiError(status, error?.message || "The request could not be completed.");
}

async function getAccount(supabase, userId) {
  const { data, error } = await supabase
    .from("profiles")
    .select("role, staff_approval_status")
    .eq("id", userId)
    .maybeSingle();

  if (error) throw supabaseFailure(error, 500);
  if (!data || !["patient", "staff", "admin"].includes(data.role)) {
    throw new ApiError(403, "This account does not have a supported application role.");
  }
  return {
    role: data.role,
    staff_approval_status: data.staff_approval_status,
    login_allowed: data.role !== "staff" || data.staff_approval_status === "approved",
  };
}

function requireUser(req, res, next) {
  req.supabase = createRequestSupabase(req, res);
  Promise.resolve(req.supabase.auth.getUser())
    .then(({ data, error }) => {
      if (error || !data.user) {
        throw new ApiError(401, "Please log in to continue.");
      }
      req.user = data.user;
      return getAccount(req.supabase, data.user.id);
    })
    .then((account) => {
      req.account = account;
      next();
    })
    .catch(next);
}

function requireRoles(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.account.role)) {
      next(new ApiError(403, "You are not allowed to perform this action."));
      return;
    }
    if (req.account.role === "staff" && !req.account.login_allowed) {
      next(new ApiError(403, "Your staff account is not approved."));
      return;
    }
    next();
  };
}

function getPublicSupabase(req, res) {
  return createRequestSupabase(req, res);
}

function appointmentIdFrom(req) {
  if (!isUuid(req.params.id)) throw new ApiError(400, "A valid appointment ID is required.");
  return req.params.id;
}

async function getStaffAssignment(supabase, userId) {
  const { data, error } = await supabase
    .from("staff_doctor_assignments")
    .select("doctor_id")
    .eq("staff_profile_id", userId)
    .maybeSingle();

  if (error) throw supabaseFailure(error, 500);
  if (!data) throw new ApiError(403, "No doctor is assigned to this staff account.");
  return data.doctor_id;
}

async function syncCalendar(supabase, appointmentId) {
  const { data, error } = await supabase.functions.invoke("sync-hospital-calendar", {
    body: { appointment_id: appointmentId },
  });
  if (error) throw supabaseFailure(error, 502);
  if (data?.error) throw new ApiError(502, data.error);
  return data;
}

app.disable("x-powered-by");
app.use(express.json({ limit: "32kb" }));

app.post(
  "/webhooks/supabase/appointment-created",
  createAppointmentWebhookHandler({ secret: process.env.APPOINTMENT_WEBHOOK_SECRET })
);

app.use("/api", (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method) &&
      req.get("x-requested-with") !== "MediSync") {
    next(new ApiError(403, "This request could not be verified."));
    return;
  }
  next();
});

app.get("/api/health", (req, res) => {
  res.json({ status: "ok" });
});

app.get("/api/auth/session", asyncRoute(async (req, res) => {
  const supabase = getPublicSupabase(req, res);
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    res.json({ user: null, access: null });
    return;
  }

  const access = await getAccount(supabase, data.user.id);
  res.json({
    user: { id: data.user.id, email: data.user.email || "" },
    access,
  });
}));

app.post("/api/auth/login", asyncRoute(async (req, res) => {
  const email = requireBodyString(req.body, "email", 320).toLowerCase();
  const password = requirePassword(req.body);
  const selectedRole = req.body?.selectedRole;
  const adminOnly = req.body?.adminOnly === true;
  const supabase = getPublicSupabase(req, res);
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error || !data.user) {
    throw new ApiError(401, "Email or password is incorrect.");
  }

  let access;
  try {
    access = await getAccount(supabase, data.user.id);
  } catch (error) {
    await supabase.auth.signOut();
    throw error;
  }
  let denialMessage = "";
  if (adminOnly && access.role !== "admin") {
    denialMessage = "This sign-in page is for Admin accounts only.";
  } else if (!adminOnly && access.role === "admin") {
    denialMessage = "Please use the Admin sign-in page at /admin-login.";
  } else if (access.role === "staff" && !access.login_allowed) {
    denialMessage = access.staff_approval_status === "rejected"
      ? "Your staff application was not approved. Contact the hospital administrator."
      : "Your staff application is pending review. You can log in after the administrator approves it.";
  } else if (
    !adminOnly &&
    ["patient", "staff"].includes(access.role) &&
    selectedRole !== access.role
  ) {
    denialMessage = access.role === "staff"
      ? "This is a staff account. Select Staff and try again."
      : "This is a patient account. Select Patient and try again.";
  }

  if (denialMessage) {
    await supabase.auth.signOut();
    throw new ApiError(403, denialMessage);
  }

  res.json({
    user: { id: data.user.id, email: data.user.email || "" },
    access,
  });
}));

app.post("/api/auth/signup/patient", asyncRoute(async (req, res) => {
  const fullName = requireBodyString(req.body, "full_name", 120);
  const email = requireBodyString(req.body, "email", 320).toLowerCase();
  const password = requirePassword(req.body);
  const supabase = getPublicSupabase(req, res);
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName, requested_account_type: "patient" } },
  });
  if (error) throw supabaseFailure(error);

  res.status(201).json({ hasSession: Boolean(data.session) });
}));

app.get("/api/staff/available-doctors", asyncRoute(async (req, res) => {
  const supabase = getPublicSupabase(req, res);
  const { data, error } = await supabase
    .from("available_doctors")
    .select("id, full_name, specialization")
    .order("full_name");
  if (error) throw supabaseFailure(error, 500);
  res.json(data || []);
}));

app.post("/api/auth/signup/staff", asyncRoute(async (req, res) => {
  const fullName = requireBodyString(req.body, "full_name", 120);
  const email = requireBodyString(req.body, "email", 320).toLowerCase();
  const employeeId = requireBodyString(req.body, "employee_id", 120);
  const doctorId = requireBodyString(req.body, "doctor_id", 64);
  const password = requirePassword(req.body);
  if (!isUuid(doctorId)) throw new ApiError(400, "Choose an available doctor.");

  const supabase = getPublicSupabase(req, res);
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: fullName,
        requested_account_type: "staff",
        employee_id: employeeId,
        requested_doctor_id: doctorId,
      },
    },
  });
  if (error) throw supabaseFailure(error);

  if (data.session) {
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) throw supabaseFailure(signOutError, 500);
  }
  res.status(201).json({ submitted: true });
}));

app.post("/api/auth/logout", asyncRoute(async (req, res) => {
  const supabase = getPublicSupabase(req, res);
  const { error } = await supabase.auth.signOut();
  if (error) throw supabaseFailure(error, 500);
  res.status(204).end();
}));

app.get("/api/doctors", asyncRoute(async (req, res) => {
  const supabase = getPublicSupabase(req, res);
  const { data, error } = await supabase
    .from("doctor_directory")
    .select("id, full_name, specialization, contact_number, room_location")
    .order("full_name");
  if (error) throw supabaseFailure(error, 500);
  res.json(data || []);
}));

app.get("/api/availability/calendar", asyncRoute(async (req, res) => {
  const doctorId = req.query.doctor_id;
  const startDate = req.query.start_date;
  const endDate = req.query.end_date;
  if (!isUuid(doctorId) || !isDate(startDate) || !isDate(endDate)) {
    throw new ApiError(400, "Choose a valid doctor and date range.");
  }

  const supabase = getPublicSupabase(req, res);
  const { data, error } = await supabase.rpc("get_doctor_calendar_availability", {
    p_doctor_id: doctorId,
    p_start_date: startDate,
    p_end_date: endDate,
  });
  if (error) throw supabaseFailure(error);
  res.json(data || []);
}));

app.get("/api/availability/slots", asyncRoute(async (req, res) => {
  const doctorId = req.query.doctor_id;
  const appointmentDate = req.query.date;
  if (!isUuid(doctorId) || !isDate(appointmentDate)) {
    throw new ApiError(400, "Choose a valid doctor and appointment date.");
  }

  const weekday = new Date(`${appointmentDate}T00:00:00Z`).getUTCDay();
  const supabase = getPublicSupabase(req, res);
  const [scheduleResult, leaveResult, bookedResult] = await Promise.all([
    supabase
      .from("doctor_schedules")
      .select("start_time, end_time, slot_duration_minutes")
      .eq("doctor_id", doctorId)
      .eq("day_of_week", weekday)
      .order("start_time"),
    supabase
      .from("doctor_leave_times")
      .select("start_time, end_time")
      .eq("doctor_id", doctorId)
      .eq("leave_date", appointmentDate),
    supabase.rpc("get_booked_appointment_times", {
      p_doctor_id: doctorId,
      p_appointment_date: appointmentDate,
    }),
  ]);
  const failedResult = [scheduleResult, leaveResult, bookedResult].find((result) => result.error);
  if (failedResult) throw supabaseFailure(failedResult.error, 500);

  res.json({
    schedule: scheduleResult.data || [],
    leaves: leaveResult.data || [],
    bookedTimes: (bookedResult.data || []).map((slot) => slot.appointment_time),
  });
}));

app.post("/api/appointments", requireUser, requireRoles("patient"), asyncRoute(async (req, res) => {
  const doctorId = requireBodyString(req.body, "doctor_id", 64);
  const appointmentDate = req.body?.appointment_date;
  const appointmentTime = req.body?.appointment_time;
  if (!isUuid(doctorId) || !isDate(appointmentDate) || !isTime(appointmentTime)) {
    throw new ApiError(400, "Choose a valid doctor, date, and appointment time.");
  }

  const { data, error } = await req.supabase.rpc("book_appointment", {
    p_doctor_id: doctorId,
    p_appointment_date: appointmentDate,
    p_appointment_time: appointmentTime,
  });
  if (error) throw supabaseFailure(error);
  res.status(201).json({ appointment_id: data });
}));

app.get("/api/profile", requireUser, requireRoles("patient"), asyncRoute(async (req, res) => {
  const { data, error } = await req.supabase
    .from("profiles")
    .select("full_name, phone, birth_date, address")
    .eq("id", req.user.id)
    .single();
  if (error) throw supabaseFailure(error, 500);
  res.json({ profile: data, email: req.user.email || "", role: req.account.role });
}));

app.patch("/api/profile", requireUser, requireRoles("patient"), asyncRoute(async (req, res) => {
  const fullName = requireBodyString(req.body, "full_name", 120);
  const phone = typeof req.body?.phone === "string" ? req.body.phone.trim() : "";
  const birthDate = req.body?.birth_date || null;
  const address = typeof req.body?.address === "string" ? req.body.address.trim() : "";
  if (birthDate !== null && !isDate(birthDate)) {
    throw new ApiError(400, "Enter a valid birth date.");
  }

  const { data, error } = await req.supabase
    .from("profiles")
    .update({
      full_name: fullName,
      phone: phone || null,
      birth_date: birthDate,
      address: address || null,
    })
    .eq("id", req.user.id)
    .select("full_name, phone, birth_date, address")
    .single();
  if (error) throw supabaseFailure(error);
  res.json(data);
}));

app.get("/api/patient/appointments", requireUser, requireRoles("patient"), asyncRoute(async (req, res) => {
  const { data, error } = await req.supabase.rpc("get_patient_appointments");
  if (error) throw supabaseFailure(error, 500);
  res.json(data || []);
}));

app.post("/api/patient/appointments/:id/cancel", requireUser, requireRoles("patient"), asyncRoute(async (req, res) => {
  const appointmentId = appointmentIdFrom(req);
  const { error } = await req.supabase.rpc("cancel_patient_appointment", {
    p_appointment_id: appointmentId,
  });
  if (error) throw supabaseFailure(error);
  res.json({ cancelled: true });
}));

app.post("/api/calendar/sync", requireUser, asyncRoute(async (req, res) => {
  const appointmentId = req.body?.appointment_id;
  if (!isUuid(appointmentId)) throw new ApiError(400, "A valid appointment ID is required.");
  res.json(await syncCalendar(req.supabase, appointmentId));
}));

app.get("/api/staff/dashboard", requireUser, requireRoles("staff"), asyncRoute(async (req, res) => {
  const doctorId = await getStaffAssignment(req.supabase, req.user.id);
  const [profileResult, doctorResult, scheduleResult, leaveResult, appointmentResult] = await Promise.all([
    req.supabase.from("profiles").select("full_name").eq("id", req.user.id).single(),
    req.supabase
      .from("doctor_directory")
      .select("id, full_name, specialization, contact_number, room_location")
      .eq("id", doctorId)
      .single(),
    req.supabase
      .from("doctor_schedules")
      .select("id, day_of_week, start_time, end_time, slot_duration_minutes")
      .eq("doctor_id", doctorId)
      .order("day_of_week")
      .order("start_time"),
    req.supabase
      .from("doctor_leaves")
      .select("id, leave_date, start_time, end_time, reason")
      .eq("doctor_id", doctorId)
      .gte("leave_date", new Date().toISOString().slice(0, 10))
      .order("leave_date"),
    req.supabase
      .from("staff_appointment_directory")
      .select("id, patient_name, appointment_date, appointment_time, status")
      .eq("doctor_id", doctorId)
      .order("appointment_date")
      .order("appointment_time"),
  ]);
  const failedResult = [profileResult, doctorResult, scheduleResult, leaveResult, appointmentResult]
    .find((result) => result.error);
  if (failedResult) throw supabaseFailure(failedResult.error, 500);

  res.json({
    staffName: profileResult.data.full_name || req.user.email || "Staff",
    doctor: doctorResult.data,
    schedules: scheduleResult.data || [],
    leaves: leaveResult.data || [],
    appointments: appointmentResult.data || [],
  });
}));

app.get("/api/staff/appointments", requireUser, requireRoles("staff"), asyncRoute(async (req, res) => {
  const doctorId = await getStaffAssignment(req.supabase, req.user.id);
  const { data, error } = await req.supabase
    .from("staff_appointment_directory")
    .select("id, patient_name, appointment_date, appointment_time, status")
    .eq("doctor_id", doctorId)
    .order("appointment_date")
    .order("appointment_time");
  if (error) throw supabaseFailure(error, 500);
  res.json(data || []);
}));

app.patch("/api/staff/doctor-details", requireUser, requireRoles("staff"), asyncRoute(async (req, res) => {
  const doctorId = await getStaffAssignment(req.supabase, req.user.id);
  const contactNumber = typeof req.body?.contact_number === "string"
    ? req.body.contact_number.trim()
    : "";
  const roomLocation = typeof req.body?.room_location === "string"
    ? req.body.room_location.trim()
    : "";
  if (contactNumber.length > 40 || roomLocation.length > 120) {
    throw new ApiError(400, "Contact number must be 40 characters or fewer and room location 120 characters or fewer.");
  }

  const { data, error } = await req.supabase
    .from("doctors")
    .update({
      contact_number: contactNumber || null,
      room_location: roomLocation || null,
    })
    .eq("id", doctorId)
    .select("id")
    .maybeSingle();
  if (error) throw supabaseFailure(error);
  if (!data) throw new ApiError(404, "The assigned doctor record could not be updated.");
  res.json({ updated: true });
}));

app.post("/api/staff/schedules", requireUser, requireRoles("staff"), asyncRoute(async (req, res) => {
  const doctorId = await getStaffAssignment(req.supabase, req.user.id);
  const day = Number(req.body?.day_of_week);
  const start = req.body?.start_time;
  const end = req.body?.end_time;
  const duration = Number(req.body?.slot_duration_minutes);
  if (!Number.isInteger(day) || day < 0 || day > 6 ||
      !isTime(start) || !isTime(end) ||
      !Number.isInteger(duration) || duration < 10 || duration > 180) {
    throw new ApiError(400, "Enter a valid day and time range.");
  }

  const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  if (minutes(end) - minutes(start) !== duration) {
    throw new ApiError(400, "The end time must match the selected appointment duration.");
  }

  const { data, error } = await req.supabase.from("doctor_schedules").insert({
    doctor_id: doctorId,
    day_of_week: day,
    start_time: start,
    end_time: end,
    slot_duration_minutes: duration,
  }).select("id").single();
  if (error) throw supabaseFailure(error);
  res.status(201).json(data);
}));

app.delete("/api/staff/schedules/:id", requireUser, requireRoles("staff"), asyncRoute(async (req, res) => {
  const doctorId = await getStaffAssignment(req.supabase, req.user.id);
  if (!isUuid(req.params.id)) throw new ApiError(400, "A valid schedule ID is required.");
  const { error } = await req.supabase
    .from("doctor_schedules")
    .delete()
    .eq("doctor_id", doctorId)
    .eq("id", req.params.id);
  if (error) throw supabaseFailure(error);
  res.status(204).end();
}));

app.post("/api/staff/leaves", requireUser, requireRoles("staff"), asyncRoute(async (req, res) => {
  const doctorId = await getStaffAssignment(req.supabase, req.user.id);
  const leaveDate = req.body?.leave_date;
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
  if (!isDate(leaveDate) || reason.length > 500) {
    throw new ApiError(400, "Enter a valid leave date and a reason under 500 characters.");
  }
  const { data, error } = await req.supabase.from("doctor_leaves").insert({
    doctor_id: doctorId,
    leave_date: leaveDate,
    reason,
  }).select("id").single();
  if (error) throw supabaseFailure(error);
  res.status(201).json(data);
}));

app.delete("/api/staff/leaves/:id", requireUser, requireRoles("staff"), asyncRoute(async (req, res) => {
  const doctorId = await getStaffAssignment(req.supabase, req.user.id);
  if (!isUuid(req.params.id)) throw new ApiError(400, "A valid leave ID is required.");
  const { error } = await req.supabase
    .from("doctor_leaves")
    .delete()
    .eq("doctor_id", doctorId)
    .eq("id", req.params.id);
  if (error) throw supabaseFailure(error);
  res.status(204).end();
}));

app.post("/api/staff/appointments/:id/status", requireUser, requireRoles("staff"), asyncRoute(async (req, res) => {
  const appointmentId = appointmentIdFrom(req);
  const status = req.body?.status;
  if (!["Confirmed", "Completed", "Cancelled"].includes(status)) {
    throw new ApiError(400, "Choose a valid appointment status.");
  }

  const { error } = await req.supabase.rpc("update_staff_appointment_status", {
    p_appointment_id: appointmentId,
    p_new_status: status,
  });
  if (error) throw supabaseFailure(error);

  let calendarError = null;
  try {
    await syncCalendar(req.supabase, appointmentId);
  } catch (error) {
    calendarError = error instanceof Error ? error.message : "Calendar sync failed.";
  }
  res.json({ updated: true, calendarError });
}));

app.get("/api/admin/applications", requireUser, requireRoles("admin"), asyncRoute(async (req, res) => {
  const [applicationsResult, doctorsResult] = await Promise.all([
    req.supabase
      .from("staff_applications")
      .select("profile_id, full_name, email, employee_id, requested_doctor_id, submitted_at")
      .eq("status", "pending")
      .order("submitted_at", { ascending: true }),
    req.supabase.from("doctor_directory").select("id, full_name, specialization"),
  ]);
  if (applicationsResult.error || doctorsResult.error) {
    throw supabaseFailure(applicationsResult.error || doctorsResult.error, 500);
  }
  res.json({
    applications: applicationsResult.data || [],
    doctors: doctorsResult.data || [],
  });
}));

app.post("/api/admin/applications/:id/review", requireUser, requireRoles("admin"), asyncRoute(async (req, res) => {
  const applicationId = req.params.id;
  const decision = req.body?.decision;
  if (!isUuid(applicationId) || !["approved", "rejected"].includes(decision)) {
    throw new ApiError(400, "Choose a valid application and review decision.");
  }
  const { error } = await req.supabase.rpc("review_staff_application", {
    p_application_id: applicationId,
    p_decision: decision,
  });
  if (error) throw supabaseFailure(error);
  res.json({ reviewed: true });
}));

app.get("/api/admin/doctors", requireUser, requireRoles("admin"), asyncRoute(async (req, res) => {
  const { data, error } = await req.supabase
    .from("doctor_directory")
    .select("id, full_name, specialization")
    .order("full_name");
  if (error) throw supabaseFailure(error, 500);
  res.json(data || []);
}));

app.post("/api/admin/doctors", requireUser, requireRoles("admin"), asyncRoute(async (req, res) => {
  const fullName = requireBodyString(req.body, "full_name", 120);
  const specialization = requireBodyString(req.body, "specialization", 120);
  const { error } = await req.supabase.from("doctors").insert({
    full_name: fullName,
    specialization,
  });
  if (error) throw supabaseFailure(error);
  res.status(201).json({ saved: true });
}));

app.patch("/api/admin/doctors/:id", requireUser, requireRoles("admin"), asyncRoute(async (req, res) => {
  if (!isUuid(req.params.id)) throw new ApiError(400, "A valid doctor ID is required.");
  const fullName = requireBodyString(req.body, "full_name", 120);
  const specialization = requireBodyString(req.body, "specialization", 120);
  const { data, error } = await req.supabase
    .from("doctors")
    .update({
      full_name: fullName,
      specialization,
    })
    .eq("id", req.params.id)
    .select("id")
    .maybeSingle();
  if (error) throw supabaseFailure(error);
  if (!data) throw new ApiError(404, "No doctor record was updated.");
  res.json({ updated: true });
}));

app.delete("/api/admin/doctors/:id", requireUser, requireRoles("admin"), asyncRoute(async (req, res) => {
  if (!isUuid(req.params.id)) throw new ApiError(400, "A valid doctor ID is required.");
  const { error } = await req.supabase.rpc("delete_admin_doctor", {
    p_doctor_id: req.params.id,
  });
  if (error) throw supabaseFailure(error);
  res.status(204).end();
}));

app.use("/api", (req, res, next) => {
  next(new ApiError(404, "API route not found."));
});

app.use((error, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const status = Number.isInteger(error.status) ? error.status : 500;
  if (status >= 500) {
    console.error("API request failed:", error.message);
  }
  res.status(status).json({
    error: status >= 500 && !(error instanceof ApiError)
      ? "The request could not be completed. Please try again."
      : error.message,
  });
});

const distributionDirectory = path.join(projectDirectory, "dist");
if (process.env.NODE_ENV === "production" || existsSync(distributionDirectory)) {
  app.use(express.static(distributionDirectory));
  app.get(/^(?!\/api\/).*/, (req, res) => {
    res.sendFile(path.join(distributionDirectory, "index.html"));
  });
}

getSupabaseConfig();
app.listen(port, () => {
  console.log(`MediSync API listening on http://localhost:${port}`);
});
