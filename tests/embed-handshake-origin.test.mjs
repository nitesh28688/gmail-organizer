import test from "node:test";
import assert from "node:assert/strict";

const { resolveEmbedParentOrigin, isAllowedParentOrigin } = await import(
  "../lib/embed-origins.mjs"
);

function headers(map) {
  return { get: (name) => map[name.toLowerCase()] ?? null };
}

test("browser reality: own-origin Origin + custom parent header resolves the parent", () => {
  // Measured 2026-12-05: page JS cannot set the forbidden Origin header, so
  // the handshake fetch arrives with Origin=<mail origin>. The parent
  // origin must come from x-lm-embed-parent-origin instead.
  const h = headers({
    origin: "https://mail.linearventures.in",
    "x-lm-embed-parent-origin": "https://admin.nanoliss.com",
  });
  assert.equal(resolveEmbedParentOrigin(h), "https://admin.nanoliss.com");
});

test("non-browser callers keep working via the Origin fallback", () => {
  const h = headers({ origin: "https://console.linearventures.in" });
  assert.equal(resolveEmbedParentOrigin(h), "https://console.linearventures.in");
});

test("unallowlisted custom header does not fall through to trust", () => {
  const h = headers({
    origin: "https://mail.linearventures.in",
    "x-lm-embed-parent-origin": "https://evil.example",
  });
  assert.equal(resolveEmbedParentOrigin(h), null);
});

test("own origin alone (no parent claim) is rejected, as before", () => {
  assert.equal(
    resolveEmbedParentOrigin(headers({ origin: "https://mail.linearventures.in" })),
    null,
  );
  assert.equal(resolveEmbedParentOrigin(headers({})), null);
  assert.equal(isAllowedParentOrigin("https://admin.nanoliss.com"), true);
  assert.equal(isAllowedParentOrigin("https://admin.nanoliss.com.evil.example"), false);
});
