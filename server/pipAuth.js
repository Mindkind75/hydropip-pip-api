import crypto from "node:crypto";

const SESSION_ISSUER = "hydropip-wix";
const SESSION_AUDIENCE = "hydropip-pip-api";
const DEFAULT_SESSION_TTL_SECONDS = 60 * 60;
const ADMIN_SESSION_ISSUER = "hydropip-admin";
const ADMIN_SESSION_AUDIENCE = "hydropip-control-center";
const DEFAULT_ADMIN_SESSION_TTL_SECONDS = 8 * 60 * 60;
const GROWTH_REPORT_ISSUER = "hydropip-admin";
const GROWTH_REPORT_AUDIENCE = "hydropip-growth-report";
const DEFAULT_GROWTH_REPORT_TTL_SECONDS = 365 * 24 * 60 * 60;
export const ADMIN_SESSION_COOKIE = "hydropip_admin_session";

export function issuePipSession({ member, subscription } = {}) {
  const secret = sessionSecret();
  const memberId = String(member?.id || member?._id || "").trim();
  if (!secret || !memberId) return null;

  const now = Math.floor(Date.now() / 1000);
  const ttlSeconds = sessionTtlSeconds();
  const payload = {
    sub: memberId,
    email: cleanOptional(member?.email),
    name: cleanOptional(member?.name),
    plan: subscription?.active ? "pip_pro" : "free_member",
    planName: cleanOptional(subscription?.planName),
    pro: Boolean(subscription?.active),
    beta: Boolean(subscription?.active && subscription?.beta),
    iat: now,
    exp: now + ttlSeconds,
    iss: SESSION_ISSUER,
    aud: SESSION_AUDIENCE,
    jti: crypto.randomUUID()
  };
  const encoded = encodeJson(payload);
  return `${encoded}.${sign(encoded, secret)}`;
}

export function verifyPipSession(token) {
  const secret = sessionSecret();
  const [encoded, signature, extra] = String(token || "").split(".");
  if (!secret || !encoded || !signature || extra) return null;

  const expected = sign(encoded, secret);
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (actualBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(actualBuffer, expectedBuffer)) return null;

  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    if (
      payload.iss !== SESSION_ISSUER
      || payload.aud !== SESSION_AUDIENCE
      || !payload.jti
      || !payload.sub
      || !payload.iat
      || !payload.exp
      || payload.exp <= now
      || payload.iat > now + 60
      || payload.exp - payload.iat > sessionTtlSeconds() + 60
    ) return null;
    return payload;
  } catch {
    return null;
  }
}

export function sessionFromRequest(req) {
  const authorization = String(req.headers.authorization || "");
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  return verifyPipSession(token);
}

export function bridgeRequestAllowed(req) {
  const secret = sessionSecret();
  const supplied = String(req.headers["x-pip-bridge-secret"] || "");
  if (!secret || !supplied) return false;
  const actualBuffer = Buffer.from(supplied);
  const expectedBuffer = Buffer.from(secret);
  return actualBuffer.length === expectedBuffer.length && crypto.timingSafeEqual(actualBuffer, expectedBuffer);
}

export function adminRequestAllowed(req) {
  return adminKeyRequestAllowed(req) || Boolean(adminSessionFromRequest(req));
}

export function growthReportRequestAllowed(req) {
  const authorization = String(req.headers.authorization || "");
  const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  return Boolean(verifyGrowthReportToken(supplied));
}

export function issueGrowthReportToken() {
  const secret = growthReportSecret();
  if (!secret) return null;
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    scope: "monthly_growth:read",
    version: growthReportTokenVersion(),
    iat: now,
    exp: now + DEFAULT_GROWTH_REPORT_TTL_SECONDS,
    iss: GROWTH_REPORT_ISSUER,
    aud: GROWTH_REPORT_AUDIENCE,
    jti: crypto.randomUUID()
  };
  const encoded = encodeJson(payload);
  return `${encoded}.${sign(encoded, secret)}`;
}

export function verifyGrowthReportToken(token) {
  const secret = growthReportSecret();
  const [encoded, signature, extra] = String(token || "").split(".");
  if (!secret || !encoded || !signature || extra) return null;
  const expected = sign(encoded, secret);
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (actualBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(actualBuffer, expectedBuffer)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    if (
      payload.scope !== "monthly_growth:read"
      || payload.version !== growthReportTokenVersion()
      || payload.iss !== GROWTH_REPORT_ISSUER
      || payload.aud !== GROWTH_REPORT_AUDIENCE
      || !payload.jti
      || !payload.iat
      || !payload.exp
      || payload.exp <= now
      || payload.iat > now + 60
      || payload.exp - payload.iat > DEFAULT_GROWTH_REPORT_TTL_SECONDS + 60
    ) return null;
    return payload;
  } catch {
    return null;
  }
}

export function adminKeyRequestAllowed(req) {
  const secret = String(process.env.PIP_ADMIN_KEY || "").trim();
  const authorization = String(req.headers.authorization || "");
  const supplied = authorization.startsWith("Bearer ")
    ? authorization.slice(7).trim()
    : String(req.headers["x-pip-admin-key"] || "").trim();
  if (!secret || !supplied) return false;
  const actualBuffer = Buffer.from(supplied);
  const expectedBuffer = Buffer.from(secret);
  return actualBuffer.length === expectedBuffer.length && crypto.timingSafeEqual(actualBuffer, expectedBuffer);
}

// Same lifetime as this single-instance service's passkey challenges.
// A restart signs the owner out. A logged-out cookie cannot resume a session.
const activeAdmins = new Map();
export function revokeAdminSession(req) {
  const session = adminSessionFromRequest(req);
  if (session) activeAdmins.delete(session.jti);
}

export function issueAdminSession() {
  const secret = adminSessionSecret();
  if (!secret) return null;
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    scope: "pip_admin",
    iat: now,
    exp: now + adminSessionTtlSeconds(),
    iss: ADMIN_SESSION_ISSUER,
    aud: ADMIN_SESSION_AUDIENCE,
    jti: crypto.randomUUID()
  };
  for (const [id, expiry] of activeAdmins) if (expiry <= now) activeAdmins.delete(id);
  if (activeAdmins.size >= 100) activeAdmins.delete(activeAdmins.keys().next().value);
  activeAdmins.set(payload.jti, payload.exp);
  const encoded = encodeJson(payload);
  return `${encoded}.${sign(encoded, secret)}`;
}

export function adminSessionFromRequest(req) {
  const token = cookieValue(req, ADMIN_SESSION_COOKIE);
  const secret = adminSessionSecret();
  const [encoded, signature, extra] = String(token || "").split(".");
  if (!secret || !encoded || !signature || extra) return null;
  const expected = sign(encoded, secret);
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (actualBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(actualBuffer, expectedBuffer)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    if (
      payload.scope !== "pip_admin"
      || payload.iss !== ADMIN_SESSION_ISSUER
      || payload.aud !== ADMIN_SESSION_AUDIENCE
      || activeAdmins.get(payload.jti) !== payload.exp
      || !payload.jti
      || !payload.iat
      || !payload.exp
      || payload.exp <= now
      || payload.iat > now + 60
      || payload.exp - payload.iat > adminSessionTtlSeconds() + 60
    ) return null;
    return payload;
  } catch {
    return null;
  }
}

export function signedSessionsRequired() {
  return String(process.env.PIP_REQUIRE_SIGNED_SESSIONS || "false").toLowerCase() === "true";
}

export function signedSessionsConfigured() {
  return Boolean(sessionSecret());
}

function sessionSecret() {
  return String(process.env.PIP_BRIDGE_SECRET || "").trim();
}

function sessionTtlSeconds() {
  const configured = Number(process.env.PIP_SESSION_TTL_SECONDS);
  if (!Number.isFinite(configured)) return DEFAULT_SESSION_TTL_SECONDS;
  return Math.max(300, Math.min(6 * 60 * 60, Math.floor(configured)));
}

function adminSessionSecret() {
  const adminKey = String(process.env.PIP_ADMIN_KEY || "").trim();
  if (!adminKey) return "";
  return crypto.createHmac("sha256", adminKey).update("hydropip-admin-session-v1").digest("base64url");
}

function growthReportSecret() {
  const adminKey = String(process.env.PIP_ADMIN_KEY || "").trim();
  if (!adminKey) return "";
  return crypto.createHmac("sha256", adminKey).update("hydropip-growth-report-v1").digest("base64url");
}

function growthReportTokenVersion() {
  return String(process.env.PIP_GROWTH_REPORT_TOKEN_VERSION || "1").trim().slice(0, 32) || "1";
}

export function adminSessionTtlSeconds() {
  const configured = Number(process.env.PIP_ADMIN_SESSION_TTL_SECONDS);
  if (!Number.isFinite(configured)) return DEFAULT_ADMIN_SESSION_TTL_SECONDS;
  return Math.max(300, Math.min(DEFAULT_ADMIN_SESSION_TTL_SECONDS, Math.floor(configured)));
}

function cookieValue(req, name) {
  const cookies = String(req.headers?.cookie || "").split(";");
  for (const cookie of cookies) {
    const separator = cookie.indexOf("=");
    if (separator < 0) continue;
    if (cookie.slice(0, separator).trim() !== name) continue;
    try {
      return decodeURIComponent(cookie.slice(separator + 1).trim());
    } catch {
      return "";
    }
  }
  return "";
}

function sign(encoded, secret) {
  return crypto.createHmac("sha256", secret).update(encoded).digest("base64url");
}

function encodeJson(value) {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function cleanOptional(value) {
  const cleaned = String(value || "").trim();
  return cleaned ? cleaned.slice(0, 240) : null;
}
