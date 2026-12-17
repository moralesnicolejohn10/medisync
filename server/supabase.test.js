import assert from "node:assert/strict";
import test from "node:test";
import { createServerSessionCookieAdapter } from "./supabase.js";

function createResponse() {
  return {
    cookies: [],
    clearedCookies: [],
    headers: new Map(),
    cookie(name, value, options) {
      this.cookies.push({ name, value, options });
    },
    clearCookie(name, options) {
      this.clearedCookies.push({ name, options });
    },
    setHeader(name, value) {
      this.headers.set(name, value);
    },
  };
}

test("stores Supabase tokens server-side and sends only an opaque session cookie", () => {
  const req = { headers: { cookie: "" } };
  const res = createResponse();
  const adapter = createServerSessionCookieAdapter(req, res);
  const supabaseCookie = {
    name: "sb-project-auth-token",
    value: JSON.stringify({ access_token: "access-secret", refresh_token: "refresh-secret" }),
    options: { maxAge: 3600 },
  };

  adapter.setAll([supabaseCookie], { "Cache-Control": "no-store", "Set-Cookie": "leak=token" });

  assert.equal(res.cookies.length, 1);
  assert.equal(res.cookies[0].name, "medisync_session");
  assert.match(res.cookies[0].value, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(res.cookies[0].options.httpOnly, true);
  assert.equal(res.cookies[0].options.sameSite, "lax");
  assert.equal(res.headers.has("Set-Cookie"), false);
  assert.equal(JSON.stringify(res.cookies).includes("access-secret"), false);
  assert.equal(JSON.stringify(res.cookies).includes("refresh-secret"), false);
  assert.equal(res.headers.get("Cache-Control"), "no-store");

  const nextReq = {
    headers: { cookie: `medisync_session=${res.cookies[0].value}` },
  };
  const nextAdapter = createServerSessionCookieAdapter(nextReq, createResponse());
  assert.deepEqual(nextAdapter.getAll(), [{
    name: supabaseCookie.name,
    value: supabaseCookie.value,
  }]);
});

test("clears the server-side session and opaque cookie when Supabase signs out", () => {
  const initialResponse = createResponse();
  createServerSessionCookieAdapter({ headers: { cookie: "" } }, initialResponse)
    .setAll([{ name: "sb-project-auth-token", value: "private-token", options: {} }]);
  const sessionId = initialResponse.cookies[0].value;
  const logoutResponse = createResponse();
  const logoutAdapter = createServerSessionCookieAdapter(
    { headers: { cookie: `medisync_session=${sessionId}` } },
    logoutResponse
  );

  logoutAdapter.setAll([{
    name: "sb-project-auth-token",
    value: "",
    options: { maxAge: 0, expires: new Date(0) },
  }]);

  assert.deepEqual(logoutResponse.clearedCookies.map(({ name }) => name), ["medisync_session"]);
  assert.equal("maxAge" in logoutResponse.clearedCookies[0].options, false);
  const nextResponse = createResponse();
  const nextAdapter = createServerSessionCookieAdapter(
    { headers: { cookie: `medisync_session=${sessionId}` } },
    nextResponse
  );
  assert.deepEqual(nextAdapter.getAll(), []);
  assert.deepEqual(nextResponse.clearedCookies.map(({ name }) => name), ["medisync_session"]);
});

test("expires legacy Supabase auth cookies presented by existing browsers", () => {
  const res = createResponse();
  const adapter = createServerSessionCookieAdapter(
    { headers: { cookie: "sb-project-auth-token=old-token; theme=dark" } },
    res
  );

  assert.deepEqual(adapter.getAll(), []);
  assert.deepEqual(res.clearedCookies.map(({ name }) => name), ["sb-project-auth-token"]);
});
