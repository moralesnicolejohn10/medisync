import { timingSafeEqual } from "node:crypto";

function isUuid(value) {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function secretsMatch(provided, expected) {
  if (typeof provided !== "string" || !expected) return false;
  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);
  return providedBuffer.length === expectedBuffer.length &&
    timingSafeEqual(providedBuffer, expectedBuffer);
}

export function createAppointmentWebhookHandler({ secret, logger = console }) {
  return (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!secret) {
      res.status(503).json({ error: "Appointment webhook is not configured." });
      return;
    }

    if (!secretsMatch(req.get("x-medisync-webhook-secret"), secret)) {
      res.status(401).json({ error: "Webhook authentication failed." });
      return;
    }

    const { type, schema, table, record } = req.body || {};
    if (type !== "INSERT" || schema !== "public" || table !== "appointments" ||
        !isUuid(record?.id)) {
      res.status(400).json({ error: "Invalid appointment-created webhook payload." });
      return;
    }

    logger.info("Appointment-created webhook received.", {
      event: "appointment.created",
      appointmentId: record.id,
    });
    res.status(202).json({ received: true, event: "appointment.created" });
  };
}
