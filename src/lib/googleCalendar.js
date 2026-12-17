import { apiRequest } from "./api";

export async function syncHospitalCalendar(appointmentId) {
  try {
    await apiRequest("/calendar/sync", {
      method: "POST",
      body: { appointment_id: appointmentId },
    });
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : "Unknown connection error.";
  }
}
