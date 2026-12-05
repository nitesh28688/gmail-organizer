// Authoritative allowlist for the Linear Console embed bridge.
// Source: LINEAR-MAIL-EMBED-PROMPT.md §5.6. No wildcards, no localhost shortcuts.
// Shared by next.config.js (CSP frame-ancestors), the postMessage contract and
// the handshake route's Origin check.
export const EMBED_PARENT_ORIGINS = Object.freeze([
  "https://console.linearventures.in",
  "https://admin.nanoliss.com",
  "https://admin.theclosetstory.com",
  "https://admin.gobblebypixie.com",
  "https://admin.sohinirohra.com",
  "https://admin.manecharacter.shop",
  "https://admin.sluinternational.com",
  "https://metareview.linearventures.in",
]);

export function isAllowedParentOrigin(value) {
  return typeof value === "string" && EMBED_PARENT_ORIGINS.includes(value);
}

/**
 * Resolve the EMBED PARENT origin for a handshake request.
 *
 * Browsers will not let page JS set the `Origin` header (it is a forbidden
 * header): EmbedClient's fetch always arrives with
 * `Origin: https://mail.linearventures.in` (its own origin), whatever the
 * script intends. So the accepted parent origin travels in the custom
 * `x-lm-embed-parent-origin` header instead, which page JS CAN set. The
 * `Origin` fallback keeps non-browser callers (curl/tests) working exactly
 * as before. Either way the value must be on the allowlist; the HMAC token
 * remains the actual authentication — this check is defense-in-depth that
 * the request was initiated from an embedding Console origin.
 *
 * Measured 2026-12-05: handshake with Origin=parent → 200; with
 * Origin=mail (the browser reality) → 403 "Origin not allowed", which is
 * why the first live Console embed failed its handshake.
 */
export function resolveEmbedParentOrigin(headers) {
  const custom = typeof headers?.get === "function" ? headers.get("x-lm-embed-parent-origin") : null;
  if (isAllowedParentOrigin(custom)) return custom;
  const origin = typeof headers?.get === "function" ? headers.get("origin") : null;
  return isAllowedParentOrigin(origin) ? origin : null;
}
