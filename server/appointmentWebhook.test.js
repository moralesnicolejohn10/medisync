import assert from "node:assert/strict";
import test from "node:test";
import { createAppointmentWebhookHandler } from "./appointmentWebhook.js";

const appointmentPayload = {
  type: "INSERT",
  schema: "public",
  table: "appointments",
  record: { id: "3e285e4d-c956-4abb-bc31-3a3385a71246" },
};

function invoke(handler, { secret = "test-webhook-secret-with-sufficient-length", body = appointmentPayload } = {}) {
  const response = {
    headers: {},
    statusCode: 200,
    body: null,
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(value) {
      this.body = value;
      return this;
    },
  };

  handler({
    body,
    get(name) {
      return name.toLowerCase() === "x-medisync-webhook-secret" ? secret : undefined;
    },
  }, response);
  return response;
}

test("accepts a secret-authenticated appointment insert without returning patient data", () => {
  const logged = [];
  const handler = createAppointmentWebhookHandler({
    secret: "test-webhook-secret-with-sufficient-length",
    logger: { info: (...args) => logged.push(args) },
  });
  const response = invoke(handler);

  assert.equal(response.statusCode, 202);
  assert.deepEqual(response.body, { received: true, event: "appointment.created" });
  assert.equal(response.headers["Cache-Control"], "no-store");
  assert.equal(JSON.stringify(response.body).includes(appointmentPayload.record.id), false);
  assert.equal(logged.length, 1);
  assert.equal(logged[0][1].appointmentId, appointmentPayload.record.id);
});

test("rejects requests with an invalid webhook secret", () => {
  const handler = createAppointmentWebhookHandler({
    secret: "test-webhook-secret-with-sufficient-length",
    logger: { info() {} },
  });
  const response = invoke(handler, { secret: "wrong-secret" });

  assert.equal(response.statusCode, 401);
});

test("rejects unrelated or malformed webhook events", () => {
  const handler = createAppointmentWebhookHandler({
    secret: "test-webhook-secret-with-sufficient-length",
    logger: { info() {} },
  });
  const response = invoke(handler, {
    body: { ...appointmentPayload, type: "UPDATE" },
  });

  assert.equal(response.statusCode, 400);
});

test("does not accept webhook requests until a secret is configured", () => {
  const handler = createAppointmentWebhookHandler({
    secret: "",
    logger: { info() {} },
  });
  const response = invoke(handler);

  assert.equal(response.statusCode, 503);
});
