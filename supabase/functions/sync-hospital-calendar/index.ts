import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function requiredEnv(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing Edge Function secret: ${name}`);
  return value;
}

function encodeBase64Url(value: Uint8Array | string) {
  const binary =
    typeof value === "string"
      ? value
      : Array.from(value, (byte) => String.fromCharCode(byte)).join("");
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

async function createGoogleAccessToken() {
  const email = requiredEnv("GOOGLE_SERVICE_ACCOUNT_EMAIL");
  const privateKey = requiredEnv("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY")
    .replace(/\\n/g, "\n")
    .replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const keyBytes = Uint8Array.from(atob(privateKey), (character) => character.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    "pkcs8",
    keyBytes,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const now = Math.floor(Date.now() / 1000);
  const unsignedToken = [
    encodeBase64Url(JSON.stringify({ alg: "RS256", typ: "JWT" })),
    encodeBase64Url(
      JSON.stringify({
        iss: email,
        scope: "https://www.googleapis.com/auth/calendar.events",
        aud: "https://oauth2.googleapis.com/token",
        iat: now,
        exp: now + 3600,
      }),
    ),
  ].join(".");
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(unsignedToken),
  );
  const assertion = `${unsignedToken}.${encodeBase64Url(new Uint8Array(signature))}`;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });

  if (!response.ok) throw new Error(`Google authorization failed (${response.status})`);
  const result = await response.json();
  if (typeof result.access_token !== "string") {
    throw new Error("Google authorization did not return an access token");
  }
  return result.access_token as string;
}

async function calendarRequest(
  url: string,
  accessToken: string,
  method = "GET",
  body?: Record<string, unknown>,
) {
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  if (!response.ok) {
    throw new Error(`Google Calendar request failed (${response.status})`);
  }
  return response.status === 204 ? null : response.json();
}

function addMinutes(date: string, time: string, minutes: number) {
  const [year, month, day] = date.split("-").map(Number);
  const [hours, mins] = time.slice(0, 5).split(":").map(Number);
  const end = new Date(Date.UTC(year, month - 1, day, hours, mins + minutes));
  const endDate = `${end.getUTCFullYear()}-${String(end.getUTCMonth() + 1).padStart(2, "0")}-${String(end.getUTCDate()).padStart(2, "0")}`;
  const endTime = `${String(end.getUTCHours()).padStart(2, "0")}:${String(end.getUTCMinutes()).padStart(2, "0")}:00`;
  return `${endDate}T${endTime}+08:00`;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405, headers: corsHeaders });
  }

  try {
    const authorization = request.headers.get("Authorization");
    const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) {
      return Response.json({ error: "Sign in to sync this appointment." }, { status: 401, headers: corsHeaders });
    }

    const { appointment_id: appointmentId } = await request.json();
    if (typeof appointmentId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(appointmentId)) {
      return Response.json({ error: "A valid appointment ID is required." }, { status: 400, headers: corsHeaders });
    }

    const supabase = createClient(
      requiredEnv("SUPABASE_URL"),
      requiredEnv("SUPABASE_SERVICE_ROLE_KEY"),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const { data: authData, error: authError } = await supabase.auth.getUser(token);
    if (authError || !authData.user) {
      return Response.json({ error: "Your session is invalid. Please sign in again." }, { status: 401, headers: corsHeaders });
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("id, role, staff_approval_status")
      .eq("id", authData.user.id)
      .maybeSingle();
    if (profileError || !profile) throw new Error("Could not verify the account role");

    const { data: appointment, error: appointmentError } = await supabase
      .from("appointments")
      .select("id, patient_id, doctor_id, appointment_date, appointment_time, status")
      .eq("id", appointmentId)
      .maybeSingle();
    if (appointmentError || !appointment) {
      return Response.json({ error: "Appointment not found." }, { status: 404, headers: corsHeaders });
    }

    let authorized = profile.role === "patient" && appointment.patient_id === authData.user.id;
    if (profile.role === "staff" && profile.staff_approval_status === "approved") {
      const { data: assignment, error: assignmentError } = await supabase
        .from("staff_doctor_assignments")
        .select("doctor_id")
        .eq("staff_profile_id", authData.user.id)
        .maybeSingle();
      if (assignmentError) throw new Error("Could not verify the staff assignment");
      authorized = assignment?.doctor_id === appointment.doctor_id;
    }
    if (!authorized) {
      return Response.json({ error: "You are not allowed to sync this appointment." }, { status: 403, headers: corsHeaders });
    }

    const calendarId = requiredEnv("GOOGLE_CALENDAR_ID");
    const accessToken = await createGoogleAccessToken();
    const calendarUrl = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`;
    const lookupUrl = new URL(calendarUrl);
    lookupUrl.searchParams.set("privateExtendedProperty", `medisyncAppointmentId=${appointment.id}`);
    lookupUrl.searchParams.set("showDeleted", "true");
    lookupUrl.searchParams.set("maxResults", "10");
    const { items = [] } = await calendarRequest(lookupUrl.toString(), accessToken);
    const existingEvents = items.filter((event: { status?: string }) => event.status !== "cancelled");

    if (appointment.status === "Cancelled") {
      await Promise.all(
        existingEvents.map((event: { id: string }) =>
          calendarRequest(`${calendarUrl}/${encodeURIComponent(event.id)}`, accessToken, "DELETE"),
        ),
      );
      return Response.json({ synced: true, action: "deleted" }, { headers: corsHeaders });
    }

    const [doctorResult, patientResult, scheduleResult] = await Promise.all([
      supabase.from("doctors").select("full_name").eq("id", appointment.doctor_id).single(),
      supabase.from("profiles").select("full_name").eq("id", appointment.patient_id).single(),
      supabase
        .from("doctor_schedules")
        .select("slot_duration_minutes")
        .eq("doctor_id", appointment.doctor_id)
        .eq("day_of_week", new Date(`${appointment.appointment_date}T00:00:00Z`).getUTCDay())
        .lte("start_time", appointment.appointment_time)
        .gt("end_time", appointment.appointment_time)
        .limit(1)
        .maybeSingle(),
    ]);
    if (doctorResult.error || patientResult.error || scheduleResult.error || !scheduleResult.data) {
      throw new Error("Could not load appointment details for Calendar");
    }

    const startTime = `${appointment.appointment_date}T${appointment.appointment_time.slice(0, 8)}+08:00`;
    const event = {
      summary: `${appointment.status}: Appointment with ${doctorResult.data.full_name}`,
      description: `Patient: ${patientResult.data.full_name}\nDoctor: ${doctorResult.data.full_name}\nStatus: ${appointment.status}`,
      start: { dateTime: startTime, timeZone: "Asia/Manila" },
      end: {
        dateTime: addMinutes(
          appointment.appointment_date,
          appointment.appointment_time,
          scheduleResult.data.slot_duration_minutes,
        ),
        timeZone: "Asia/Manila",
      },
      extendedProperties: { private: { medisyncAppointmentId: appointment.id } },
    };

    if (existingEvents.length) {
      const [primaryEvent, ...duplicateEvents] = existingEvents;
      await Promise.all([
        calendarRequest(`${calendarUrl}/${encodeURIComponent(primaryEvent.id)}`, accessToken, "PATCH", event),
        ...duplicateEvents.map((duplicate: { id: string }) =>
          calendarRequest(`${calendarUrl}/${encodeURIComponent(duplicate.id)}`, accessToken, "DELETE"),
        ),
      ]);
      return Response.json({ synced: true, action: "updated" }, { headers: corsHeaders });
    }

    await calendarRequest(`${calendarUrl}?sendUpdates=none`, accessToken, "POST", event);
    return Response.json({ synced: true, action: "created" }, { headers: corsHeaders });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected integration error";
    console.error("Hospital calendar sync failed:", message);
    return Response.json(
      { error: `Hospital Calendar sync failed: ${message}` },
      { status: 500, headers: corsHeaders },
    );
  }
});
