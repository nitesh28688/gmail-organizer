import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

process.env.EMBED_TOKEN_SECRET = process.env.EMBED_TOKEN_SECRET || randomBytes(32).toString("hex");

const {
  signEmbedConnectState,
  verifyEmbedConnectState,
  signEmbedSession,
  verifyEmbedSession,
  consumeNonce,
  resetNoncesForTests,
} = await import("../lib/embed-token.js");
const {
  googleConnectScopes,
  buildGoogleConnectUrl,
  connectSuccessHtml,
  connectFailureHtml,
} = await import("../lib/embed-connect.js");

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

const CTX = { tenantId: "tenant_demo", userId: "u_demo", email: "Owner@Example.com" };

test("connect link state round-trips tenant/user/email with a <=10min expiry", () => {
  const now = Date.now();
  const token = signEmbedConnectState(CTX, now);
  const payload = verifyEmbedConnectState(token, now);
  assert.equal(payload.kind, "lm-embed-connect");
  assert.equal(payload.tenantId, "tenant_demo");
  assert.equal(payload.userId, "u_demo");
  assert.equal(payload.email, "owner@example.com");
  assert.ok(payload.exp > Math.floor(now / 1000));
  assert.ok(payload.exp <= Math.floor(now / 1000) + 600, "exp must be bounded to 10 minutes");
  assert.match(payload.nonce, /^[\w-]{16,64}$/);
});

test("connect link state rejects tampering, expiry, and over-long expiry", () => {
  const now = Date.now();
  const token = signEmbedConnectState(CTX, now);
  const [body, sig] = token.split(".");
  assert.equal(verifyEmbedConnectState(`${body}.tampered${sig.slice(8)}`, now), null);
  assert.equal(verifyEmbedConnectState(`${body}x.${sig}`, now), null);
  assert.equal(verifyEmbedConnectState("not-a-token", now), null);
  assert.equal(verifyEmbedConnectState(null, now), null);

  const expired = signEmbedConnectState(CTX, now - 11 * 60 * 1000);
  assert.equal(verifyEmbedConnectState(expired, now), null);

  // Correctly signed but with an expiry beyond the 10-minute bound must fail.
  const forgedBody = Buffer.from(JSON.stringify({
    kind: "lm-embed-connect",
    tenantId: "tenant_demo",
    userId: "u_demo",
    email: "owner@example.com",
    exp: Math.floor(now / 1000) + 3600,
    nonce: "nonce-forged-00000001",
  }), "utf8").toString("base64url");
  const forgedSig = createHmac("sha256", process.env.EMBED_TOKEN_SECRET).update(forgedBody).digest("base64url");
  assert.equal(verifyEmbedConnectState(`${forgedBody}.${forgedSig}`, now), null);
});

test("connect link state is kind-tagged: sessions and connect states never cross-verify", () => {
  const now = Date.now();
  const connectToken = signEmbedConnectState(CTX, now);
  const sessionToken = signEmbedSession({ ...CTX, impersonating: false }, now);
  assert.equal(verifyEmbedConnectState(sessionToken, now), null);
  assert.equal(verifyEmbedSession(connectToken, now), null);
  assert.ok(verifyEmbedConnectState(connectToken, now));
  assert.ok(verifyEmbedSession(sessionToken, now));
});

test("connect link state nonce is single-use via consumeNonce", () => {
  resetNoncesForTests();
  const payload = verifyEmbedConnectState(signEmbedConnectState(CTX));
  assert.equal(consumeNonce(payload.nonce, payload.exp * 1000), true);
  assert.equal(consumeNonce(payload.nonce, payload.exp * 1000), false);
  resetNoncesForTests();
});

test("Google connect scopes mirror the standalone provider (gmail.modify baseline, send-as flag)", () => {
  const withSendAs = googleConnectScopes(undefined);
  assert.deepEqual(withSendAs.slice(0, 4), [
    "openid",
    "email",
    "profile",
    "https://www.googleapis.com/auth/gmail.modify",
  ]);
  assert.ok(withSendAs.includes("https://www.googleapis.com/auth/gmail.settings.basic"));
  assert.ok(withSendAs.includes("https://www.googleapis.com/auth/gmail.settings.sharing"));

  const modifiedOnly = googleConnectScopes("false");
  assert.deepEqual(modifiedOnly, [
    "openid",
    "email",
    "profile",
    "https://www.googleapis.com/auth/gmail.modify",
  ]);
});

test("Google connect URL carries offline+consent, callback redirect, and state", () => {
  const url = new URL(buildGoogleConnectUrl({
    clientId: "client-123",
    redirectUri: "https://mail.linearventures.in/api/embed/connect/callback",
    state: "state-value",
    scopes: googleConnectScopes("false"),
  }));
  assert.equal(url.origin + url.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.equal(url.searchParams.get("client_id"), "client-123");
  assert.equal(url.searchParams.get("redirect_uri"), "https://mail.linearventures.in/api/embed/connect/callback");
  assert.equal(url.searchParams.get("response_type"), "code");
  assert.equal(url.searchParams.get("access_type"), "offline");
  assert.equal(url.searchParams.get("prompt"), "consent");
  assert.equal(url.searchParams.get("state"), "state-value");
  assert.ok(url.searchParams.get("scope").includes("https://www.googleapis.com/auth/gmail.modify"));
});

test("callback interstitials: success postMessages connected to the opener; conflict page is explicit", () => {
  const success = connectSuccessHtml();
  assert.match(success, /window\.opener\.postMessage\(/);
  assert.match(success, /source:\s*"linear-mail"/);
  assert.match(success, /type:\s*"connected"/);
  assert.match(success, /window\.location\.origin/);
  assert.match(success, /window\.close\(\)/);

  const conflict = connectFailureHtml("This Gmail is connected to another Linear Mail account");
  assert.match(conflict, /This Gmail is connected to another Linear Mail account/);
  assert.doesNotMatch(conflict, /postMessage/);
});

test("InboxClient pins: successful empty accounts show Connect panel, banner suppressed, popup flow", () => {
  const src = read("app/inbox/InboxClient.js");
  // Accounts-loaded tracking distinct from merely-empty initial state.
  assert.match(src, /accountsLoadedRef/);
  assert.match(src, /setAccountsLoaded\(true\)/);
  assert.match(src, /const noConnectedAccount = accountsLoaded && accounts\.length === 0/);
  // Panel + connect initiation.
  assert.match(src, /Connect your Gmail/);
  assert.match(src, /\/api\/embed\/connect\/start/);
  assert.match(src, /method:\s*"POST"/);
  // Popup pre-opened synchronously (gesture), blocked popup falls back to frame nav.
  assert.match(src, /openConnectPopup \? openConnectPopup\(\) : window\.open\(/);
  assert.match(src, /window\.location\.href = data\.url/);
  // Generic refresh banner and retry loop suppressed for the zero-accounts case.
  assert.match(src, /loadError && !noConnectedAccount/);
  assert.match(src, /accountsLoadedRef\.current && \(accountsRef\.current \|\| \[\]\)\.length === 0/);
});

test("EmbedClient pins: connected message (self-origin + opener source) reloads; popup opener handed down", () => {
  const src = read("app/embed/EmbedClient.js");
  assert.match(src, /window\.open\("", "lm-connect-gmail"/);
  assert.match(src, /openConnectPopup=\{openConnectPopup\}/);
  assert.match(src, /event\.origin !== selfOrigin/);
  assert.match(src, /event\.source !== window\.opener/);
  assert.match(src, /data\.type !== "connected"/);
  assert.match(src, /window\.location\.reload\(\)/);
});

test("connect/start pins: embed-session-only + non-impersonating, link state minted, no secret logged/needed", () => {
  const src = read("app/api/embed/connect/start/route.js");
  assert.match(src, /withTenantSession/);
  assert.match(src, /session\.user\.source !== "embed"/);
  assert.match(src, /assertWritableRequest\(\)/);
  assert.match(src, /isReadOnlyError/);
  assert.match(src, /signEmbedConnectState/);
  assert.match(src, /buildGoogleConnectUrl/);
  assert.match(src, /connectRedirectUri/);
  assert.match(src, /GOOGLE_CLIENT_ID/);
  // The start route never needs (and must never touch) the client secret.
  assert.doesNotMatch(src, /GOOGLE_CLIENT_SECRET/);
  assert.doesNotMatch(src, /console\.log/);
});

test("connect/callback pins: state verified + nonce consumed, googleapis exchange, per-tenant link coexists, no token logging", () => {
  const src = read("app/api/embed/connect/callback/route.js");
  assert.match(src, /verifyEmbedConnectState\(state\)/);
  assert.match(src, /consumeNonce\(payload\.nonce, payload\.exp \* 1000\)/);
  assert.match(src, /google\.auth\.OAuth2/);
  assert.match(src, /getToken\(code\)/);
  assert.match(src, /userinfo\.get\(\)/);
  // Google v2 userinfo ids the account as `id`, not OIDC `sub` — the
  // callback must accept both, with id_token claims as fallback
  // (measured live: stage=profile threw on every connect).
  assert.match(src, /profile\.id/);
  assert.match(src, /idTokenClaims\.sub/);
  assert.match(src, /providerAccountId/);
  // Multiple sessions (owner policy 2026-12-05): a Gmail linked under
  // another profile is NOT a conflict — the lookup is scoped to THIS
  // derived tenant+user (refresh own row) and a fresh per-tenant row is
  // created otherwise. The other profile's row is never moved/stolen.
  assert.match(src, /tenantId: payload\.tenantId, userId: payload\.userId/);
  assert.doesNotMatch(src, /connected to another Linear Mail account/);
  assert.match(read("prisma/schema.prisma"), /@@unique\(\[tenantId, provider, providerAccountId\]\)/);
  assert.match(src, /provider: "google"/);
  // Errors are logged as a fixed label only — never the error object/message,
  // which could carry a code or token echo from an upstream provider.
  assert.match(src, /console\.error\(`Embed connect callback failed stage=/);
  assert.doesNotMatch(src, /console\.(log|error|warn)\([^)]*(tokens|code|state|error\?\.message)/);
});
