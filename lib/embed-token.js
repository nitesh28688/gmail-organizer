// Short-lived HMAC tokens for the Linear Console → Linear Mail embed bridge.
// Token values are never logged, echoed, or placed in a URL. The signing key
// is referenced by environment variable name only (EMBED_TOKEN_SECRET).
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

const SECRET_ENV = "EMBED_TOKEN_SECRET";
const PARENT_TOKEN_TTL_MS = 5 * 60 * 1000;
const SESSION_TTL_MS = 15 * 60 * 1000;
const CONNECT_STATE_TTL_MS = 10 * 60 * 1000;
const CONNECT_KIND = "lm-embed-connect";
const seenNonces = new Map();

export function embedSecretConfigured() {
  return typeof process.env[SECRET_ENV] === "string" && process.env[SECRET_ENV].length >= 32;
}

function secretKey() {
  const raw = process.env[SECRET_ENV];
  if (!raw || raw.length < 32) {
    throw new Error(`${SECRET_ENV} is not configured (value never read into logs)`);
  }
  return raw;
}

function encodePart(value) {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function decodePart(part) {
  return JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
}

function signature(body) {
  return createHmac("sha256", secretKey()).update(body).digest("base64url");
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function splitToken(token) {
  if (typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  return { body: parts[0], mac: parts[1] };
}

function verifiedPayload(token) {
  const parsed = splitToken(token);
  if (!parsed) return null;
  if (!safeEqual(parsed.mac, signature(parsed.body))) return null;
  try {
    return decodePart(parsed.body);
  } catch {
    return null;
  }
}

function isExpiryValid(exp, now) {
  const nowSec = Math.floor(now / 1000);
  const maxSec = nowSec + Math.ceil(PARENT_TOKEN_TTL_MS / 1000);
  return Number.isSafeInteger(exp) && exp > nowSec && exp <= maxSec;
}

/** Minted by Linear Console (separate repo). Never exposed in a URL. */
export function signEmbedToken({ clientId, userId, email, impersonating = false, ttlMs = PARENT_TOKEN_TTL_MS }, now = Date.now()) {
  if (!clientId || !userId || !email) throw new Error("Embed token requires clientId, userId and email");
  const payload = {
    clientId: String(clientId).slice(0, 200),
    userId: String(userId).slice(0, 200),
    email: String(email).toLowerCase().slice(0, 320),
    exp: Math.floor((now + Math.min(ttlMs, PARENT_TOKEN_TTL_MS)) / 1000),
    nonce: randomUUID(),
    impersonating: impersonating === true,
  };
  const body = encodePart(payload);
  return `${body}.${signature(body)}`;
}

/**
 * Verifies the parent token: signature, required fields, bounded expiry and
 * boolean impersonation flag. Returns null on any failure (never throws a
 * value-bearing error). Replay is checked separately with consumeNonce().
 */
export function verifyEmbedToken(token, now = Date.now()) {
  const payload = verifiedPayload(token);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  if (!isExpiryValid(payload.exp, now)) return null;
  if (typeof payload.clientId !== "string" || !payload.clientId) return null;
  if (typeof payload.userId !== "string" || !payload.userId) return null;
  if (typeof payload.email !== "string" || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(payload.email)) return null;
  if (typeof payload.nonce !== "string" || !/^[\w-]{16,64}$/.test(payload.nonce)) return null;
  if (typeof payload.impersonating !== "boolean") return null;
  return payload;
}

/** Single-use nonce guard for the parent token (in-process; see README). */
export function consumeNonce(nonce, expiresAtMs, now = Date.now()) {
  for (const [key, expiry] of seenNonces) {
    if (expiry <= now) seenNonces.delete(key);
  }
  if (typeof nonce !== "string" || !nonce || seenNonces.has(nonce)) return false;
  seenNonces.set(nonce, expiresAtMs);
  return true;
}

export function resetNoncesForTests() {
  seenNonces.clear();
}

/** Derived, reusable session token sent by the iframe on every API request. */
export function signEmbedSession({ tenantId, userId, email, impersonating = false, exp }, now = Date.now()) {
  if (!tenantId || !userId || !email) throw new Error("Embed session requires tenantId, userId and email");
  const nowSec = Math.floor(now / 1000);
  const maxSec = nowSec + Math.ceil(SESSION_TTL_MS / 1000);
  const requested = Number.isSafeInteger(exp) ? exp : maxSec;
  const payload = {
    kind: "lm-embed-session",
    tenantId: String(tenantId).slice(0, 200),
    userId: String(userId).slice(0, 200),
    email: String(email).toLowerCase().slice(0, 320),
    impersonating: impersonating === true,
    exp: Math.min(requested, maxSec),
  };
  const body = encodePart(payload);
  return `${body}.${signature(body)}`;
}

/**
 * Short-lived, kind-tagged OAuth `state` for the embed Gmail-connect flow.
 * Carries the derived embed tenant/user the resulting Google Account row must
 * belong to; the popup returns to this app's origin with no embed-session
 * header, so the signed state IS the authentication at callback time.
 * Single-use is enforced by the caller via consumeNonce() (same in-process
 * Map as the handshake — adequate for the single-instance pilot; a second
 * instance would need a shared nonce store, see the callback route).
 */
export function signEmbedConnectState({ tenantId, userId, email }, now = Date.now()) {
  if (!tenantId || !userId || !email) throw new Error("Embed connect state requires tenantId, userId and email");
  const payload = {
    kind: CONNECT_KIND,
    tenantId: String(tenantId).slice(0, 200),
    userId: String(userId).slice(0, 200),
    email: String(email).toLowerCase().slice(0, 320),
    exp: Math.floor((now + CONNECT_STATE_TTL_MS) / 1000),
    nonce: randomUUID(),
  };
  const body = encodePart(payload);
  return `${body}.${signature(body)}`;
}

export function verifyEmbedConnectState(token, now = Date.now()) {
  const payload = verifiedPayload(token);
  if (!payload || payload.kind !== CONNECT_KIND) return null;
  const nowSec = Math.floor(now / 1000);
  const maxSec = nowSec + Math.ceil(CONNECT_STATE_TTL_MS / 1000);
  if (!Number.isSafeInteger(payload.exp) || payload.exp <= nowSec || payload.exp > maxSec) return null;
  if (typeof payload.tenantId !== "string" || !payload.tenantId) return null;
  if (typeof payload.userId !== "string" || !payload.userId) return null;
  if (typeof payload.email !== "string" || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(payload.email)) return null;
  if (typeof payload.nonce !== "string" || !/^[\w-]{16,64}$/.test(payload.nonce)) return null;
  return payload;
}

export function verifyEmbedSession(token, now = Date.now()) {
  const payload = verifiedPayload(token);
  if (!payload || payload.kind !== "lm-embed-session") return null;
  const nowSec = Math.floor(now / 1000);
  const maxSec = nowSec + Math.ceil(SESSION_TTL_MS / 1000);
  if (!Number.isSafeInteger(payload.exp) || payload.exp <= nowSec || payload.exp > maxSec) return null;
  if (typeof payload.tenantId !== "string" || !payload.tenantId) return null;
  if (typeof payload.userId !== "string" || !payload.userId) return null;
  if (typeof payload.email !== "string" || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(payload.email)) return null;
  if (typeof payload.impersonating !== "boolean") return null;
  return payload;
}
