import { randomBytes } from "node:crypto";
import { createServerClient } from "@supabase/ssr";

const SESSION_COOKIE_NAME = "medisync_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const serverSessions = new Map();

function parseCookies(cookieHeader = "") {
  return cookieHeader
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const separator = part.indexOf("=");
      const name = separator === -1 ? part : part.slice(0, separator);
      const value = separator === -1 ? "" : part.slice(separator + 1);

      try {
        return { name, value: decodeURIComponent(value) };
      } catch {
        return { name, value };
      }
    });
}

function getSessionId(req) {
  const value = parseCookies(req.headers.cookie)
    .find(({ name }) => name === SESSION_COOKIE_NAME)?.value;
  return value && SESSION_ID_PATTERN.test(value) ? value : null;
}

function getSessionCookieOptions(secure) {
  return {
    httpOnly: true,
    maxAge: SESSION_TTL_MS,
    path: "/",
    sameSite: "lax",
    secure,
  };
}

function clearSessionCookie(res, secure) {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    path: "/",
    sameSite: "lax",
    secure,
  });
}

function clearLegacyAuthCookies(req, res, secure) {
  parseCookies(req.headers.cookie).forEach(({ name }) => {
    if (/^sb-.+-auth-token(?:[.-].*)?$/.test(name)) {
      res.clearCookie(name, {
        httpOnly: true,
        path: "/",
        sameSite: "lax",
        secure,
      });
    }
  });
}

function isDeletedCookie({ value, options = {} }) {
  const expiresAt = options.expires ? new Date(options.expires).getTime() : NaN;
  return value === "" ||
    (typeof options.maxAge === "number" && options.maxAge <= 0) ||
    (Number.isFinite(expiresAt) && expiresAt <= Date.now());
}

const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [sessionId, session] of serverSessions) {
    if (session.expiresAt <= now) serverSessions.delete(sessionId);
  }
}, 5 * 60 * 1000);
cleanupTimer.unref();

export function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL;
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;

  if (!url || !publishableKey) {
    throw new Error(
      "Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in the root server .env file."
    );
  }

  return { url, publishableKey };
}

export function createServerSessionCookieAdapter(req, res) {
  const secure = process.env.NODE_ENV === "production";
  let sessionId = getSessionId(req);
  let sessionCookies = new Map();
  let sessionLoaded = false;
  let legacyCookiesCleared = false;

  function loadSession() {
    if (sessionLoaded) return;
    sessionLoaded = true;

    if (!sessionId) return;
    const session = serverSessions.get(sessionId);
    if (!session || session.expiresAt <= Date.now()) {
      serverSessions.delete(sessionId);
      clearSessionCookie(res, secure);
      sessionId = null;
      return;
    }

    sessionCookies = new Map(session.cookies);
  }

  function clearLegacyCookies() {
    if (legacyCookiesCleared) return;
    clearLegacyAuthCookies(req, res, secure);
    legacyCookiesCleared = true;
  }

  clearLegacyCookies();

  return {
    getAll() {
      clearLegacyCookies();
      loadSession();
      return Array.from(sessionCookies, ([name, value]) => ({ name, value }));
    },
    setAll(cookiesToSet, headers = {}) {
      clearLegacyCookies();
      loadSession();

      Object.entries(headers).forEach(([name, value]) => {
        if (name.toLowerCase() !== "set-cookie") res.setHeader(name, value);
      });

      cookiesToSet.forEach((cookie) => {
        if (isDeletedCookie(cookie)) {
          sessionCookies.delete(cookie.name);
        } else {
          sessionCookies.set(cookie.name, cookie.value);
        }
      });

      if (sessionCookies.size === 0) {
        if (sessionId) {
          serverSessions.delete(sessionId);
          clearSessionCookie(res, secure);
        }
        sessionId = null;
        return;
      }

      if (!sessionId) sessionId = randomBytes(32).toString("base64url");
      serverSessions.set(sessionId, {
        cookies: new Map(sessionCookies),
        expiresAt: Date.now() + SESSION_TTL_MS,
      });
      res.cookie(SESSION_COOKIE_NAME, sessionId, getSessionCookieOptions(secure));
    },
  };
}

export function createRequestSupabase(req, res) {
  const { url, publishableKey } = getSupabaseConfig();

  return createServerClient(url, publishableKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: true,
    },
    cookies: createServerSessionCookieAdapter(req, res),
  });
}
