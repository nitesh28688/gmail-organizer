// Pure helpers for the embed "Connect your Gmail" OAuth popup flow.
//
// Flow: the embed frame (mail origin) shows a connect panel when the derived
// embed user has no linked Google Account. POST /api/embed/connect/start
// mints a signed link state (lib/embed-token.js) and returns a Google
// authorization URL built here; GET /api/embed/connect/callback verifies the
// state, exchanges the code, and upserts the Account row for the derived
// user. The callback must be registered as an authorized redirect URI on the
// Google OAuth client: <app origin>/api/embed/connect/callback.

export function googleConnectScopes(sendAsScopesFlag) {
  // Same scope set as the standalone NextAuth Google provider
  // (app/api/auth/[...nextauth]/route.js): gmail.modify is the baseline;
  // the send-as settings scopes ride along unless GMAIL_SENDAS_SCOPES=false.
  const scopes = [
    "openid",
    "email",
    "profile",
    "https://www.googleapis.com/auth/gmail.modify",
  ];
  if (sendAsScopesFlag !== "false") {
    scopes.push(
      "https://www.googleapis.com/auth/gmail.settings.basic",
      "https://www.googleapis.com/auth/gmail.settings.sharing",
    );
  }
  return scopes;
}

export function buildGoogleConnectUrl({ clientId, redirectUri, state, scopes }) {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", scopes.join(" "));
  // offline + consent: a fresh refresh_token is issued on every connect, so
  // getGmailClient() can refresh access tokens without the user re-consenting.
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("state", state);
  return url.toString();
}

function originFromCandidate(candidate) {
  const raw = String(candidate || "").trim();
  if (!raw) return null;
  try {
    if (/^https?:\/\//i.test(raw)) return new URL(raw).origin;
    const scheme = raw.includes("localhost") || raw.startsWith("127.0.0.1") ? "http" : "https";
    return new URL(`${scheme}://${raw.replace(/^\/+/, "")}`).origin;
  } catch {
    return null;
  }
}

/**
 * Canonical app origin for the OAuth redirect_uri. Prefers the configured
 * public URL (APP_URL, then NEXTAUTH_URL — the same pair the NextAuth route
 * uses) so the redirect_uri is stable regardless of the Host the popup
 * happens to arrive on; falls back to the request's own origin.
 */
export function appOrigin(request) {
  const configured = originFromCandidate(process.env.APP_URL) || originFromCandidate(process.env.NEXTAUTH_URL);
  if (configured) return configured;
  try {
    const fromNextUrl = request?.nextUrl?.origin;
    if (fromNextUrl) return new URL(fromNextUrl).origin;
  } catch {}
  try {
    return new URL(request.url).origin;
  } catch {
    return "http://localhost:3000";
  }
}

export function connectRedirectUri(request) {
  return `${appOrigin(request)}/api/embed/connect/callback`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const PAGE_STYLE = "body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;background:#0b0b0f;color:#f5f2ea;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center}main{max-width:380px}p{color:#b8b2a4;line-height:1.5}";

/**
 * Success interstitial (popup on this app's origin, opened by the embed
 * frame): notify the opener — the embed frame, same origin — then close.
 * The opener reloads, which re-runs the handshake and refetches accounts.
 */
export function connectSuccessHtml() {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Gmail connected</title><style>${PAGE_STYLE}</style></head><body><main><h1>Gmail connected</h1><p>You can close this window and return to Linear Mail.</p></main><script>(function(){try{if(window.opener){window.opener.postMessage({source:"linear-mail",type:"connected"},window.location.origin);}}catch(e){}try{window.close();}catch(e){}})();</script></body></html>`;
}

/** Failure page. Messages passed in are fixed internal strings, never echoing codes/tokens. */
export function connectFailureHtml(message) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Gmail connect failed</title><style>${PAGE_STYLE}</style></head><body><main><h1>Couldn't connect Gmail</h1><p>${escapeHtml(message)}</p><p>Close this window and try again from Linear Mail.</p></main></body></html>`;
}
