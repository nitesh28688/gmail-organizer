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
