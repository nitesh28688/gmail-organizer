import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

/**
 * Row-action in-flow layout + responsive panes + compose pins
 * (owner reports 2026-12-05, second round):
 *  1. Hover cluster floated over the title band even with reserved padding —
 *     owner: "stuck on top of title". Now an in-flow mini-row BELOW the
 *     snippet; no absolute positioning over text in any reveal state.
 *  2. List pane fixed at 450px squeezed the reader at 1280-1440px widths.
 *  3. Mobile list pane kept flex-basis 450px (measured 450px in 390px).
 *  4. Mobile overlay stacked OVER the drawer and intercepted drawer taps.
 *  5. Compose: From/To/Cc/Bcc/Subject full rows + stored px drag geometry
 *     trapped the window (geometry beat the expanded state) — Cc/Bcc are
 *     collapsed by default, maximize insets to the viewport.
 * Source-level pins; geometry was verified in real Chrome (see REVIEW §4N).
 */

const css = read("app/globals.css");
const inbox = read("app/inbox/InboxClient.js");
const tokens = read("app/tokens.css");

test("row actions are in-flow below the snippet (never an overlay)", () => {
  const block = css.match(/\.lm-row-actions \{([\s\S]*?)\n\}/)?.[1] || "";
  assert.doesNotMatch(block, /position:\s*absolute/, "actions must not be absolutely positioned over text");
  assert.doesNotMatch(block, /position:\s*fixed/);
  assert.match(block, /justify-content: flex-end/);
  // The old reserved-padding hack is gone: text always gets full width.
  assert.doesNotMatch(css, /\.lm-row-middle \{[^}]*padding-right: 116px/);
  assert.doesNotMatch(css, /padding-right: 116px/);
  assert.doesNotMatch(css, /padding-right: 106px/);
  // Reveal states still show the cluster (opacity-only, in-flow).
  for (const trigger of [
    ".email-row:hover .lm-row-actions",
    ".email-row:focus-within .lm-row-actions",
    '.email-row[data-actions-open="true"] .lm-row-actions',
  ]) {
    assert.ok(css.includes(trigger), `missing reveal rule for ${trigger}`);
  }
});

test("row markup places actions AFTER the snippet line, inside the middle column", () => {
  const actionsAt = inbox.indexOf('className="lm-row-actions"');
  const snippetAt = inbox.indexOf('className="lm-row-snippet-line"');
  assert.ok(actionsAt > 0 && snippetAt > 0, "row markup hooks present");
  assert.ok(actionsAt > snippetAt, "actions render below the snippet line");
  // Actions are no longer a child of the participant/date line.
  const senderLine = inbox.match(/alignItems: "baseline", justifyContent: "space-between", gap: "8px"([\s\S]*?)\n                      <\/div>/)?.[1] || "";
  assert.doesNotMatch(senderLine, /lm-row-actions/);
  // Participant must still truncate inside the line flex; date keeps its slot.
  assert.match(inbox, /flex: "1 1 auto", minWidth: 0/);
  assert.match(inbox, /className="lm-row-middle"/);
  assert.match(inbox, /data-actions-open=\{\(touchRevealed \|\| isSelected\) \? "true" : undefined\}/);
});

test("fixed row height is one consistent value across JS, token and CSS", () => {
  const js = inbox.match(/const ROW_HEIGHT = (\d+);/)?.[1];
  const token = tokens.match(/--lm-row-height: (\d+)px;/)?.[1];
  assert.ok(js && token, "ROW_HEIGHT and --lm-row-height both declared");
  assert.equal(js, token, "JS ROW_HEIGHT must match the CSS token (virtual-list math)");
  assert.match(css, /\.email-row \{\s*\n\s*height: var\(--lm-row-height\)/);
  assert.match(css, /\.lm-skeleton-row \{[^}]*height: var\(--lm-row-height\)/);
});

test("touch/mobile actions are visible in-flow; duplicate star dropped", () => {
  assert.match(css, /\.lm-row-actions \.lm-row-action-star \{ display: none; \}/);
  const touch = css.match(/@media \(hover: none\), \(max-width: 768px\) \{([\s\S]*?)\n\}/)?.[1] || "";
  assert.match(touch, /\.lm-row-actions \{[^}]*opacity: 1/);
  assert.doesNotMatch(touch, /position:/);
  // The always-visible left-edge star button stays.
  assert.match(inbox, /aria-label=\{email\.isStarred \? "Remove star" : "Star message"\}/);
});

test("list pane width steps down at intermediate widths (reader not squeezed)", () => {
  assert.match(tokens, /--list-pane-width: 400px;/);
  assert.match(css, /@media \(max-width: 1500px\) \{ :root \{ --list-pane-width: 360px; \} \}/);
  assert.match(css, /@media \(max-width: 1280px\) \{ :root \{ --list-pane-width: 330px; \} \}/);
  assert.match(css, /@media \(max-width: 1024px\) \{ :root \{ --list-pane-width: 310px; \} \}/);
  // Reader toolbar wraps instead of spilling at narrow reader widths.
  assert.match(css, /@media \(max-width: 1100px\) \{ \.lm-reader-toolbar \{ flex-wrap: wrap; \} \}/);
});

test("mobile list pane overrides flex-basis, not just width", () => {
  const block = css.match(/\.mobile-list-pane \{([^}]*)\}/)?.[1] || "";
  assert.match(block, /flex: 1 1 100% !important/);
  assert.match(block, /width: 100% !important/);
  // Structural mobile rules remain: reader is a fixed full pane, hidden panes collapse.
  assert.match(css, /\.mobile-full-pane \{[^}]*position: fixed !important/);
  assert.match(css, /\.mobile-hidden \{ display: none !important; \}/);
  assert.match(css, /\.mobile-drawer\.open \{ transform: translateX\(0\); \}/);
});

test("mobile overlay stacks UNDER the drawer", () => {
  const block = css.match(/\.mobile-overlay \{([^}]*)\}/)?.[1] || "";
  assert.match(block, /z-index: calc\(var\(--z-drawer\) - 1\)/);
});

test("mobile drawer and reader fill the (dynamic) viewport height", () => {
  assert.match(css, /\.mobile-full-pane \{[^}]*height: 100dvh !important/);
  assert.match(css, /\.mobile-drawer \{[^}]*height: 100dvh/);
  assert.doesNotMatch(css, /\.mobile-full-pane \{[^}]*100vh !important/);
});

test("embed-scoped rules pin drawer/reader to the panel height", () => {
  assert.match(css, /\[data-embed="1"\] \.mobile-full-pane \{ height: 100dvh; width: 100%; \}/);
  assert.match(css, /\[data-embed="1"\] \.mobile-drawer \{ height: 100dvh; \}/);
  const embed = read("app/embed/EmbedClient.js");
  assert.match(embed, /data-embed="1"/);
  assert.match(embed, /height: "100dvh"/);
});

test("compose is a full-screen dvh sheet on phones; standalone shell is dvh", () => {
  const compose = read("app/inbox/ComposeModal.js");
  assert.match(compose, /lm-compose-modal/);
  assert.match(compose, /lm-compose-inline/);
  const sheet = css.match(/\.lm-compose-modal \{([^}]*)\}/)?.[1] || "";
  assert.match(sheet, /height: 100dvh !important/);
  assert.match(sheet, /width: 100% !important/);
  // Keyboard makes the layout viewport shrink so dvh footers stay reachable.
  assert.match(read("app/layout.js"), /interactiveWidget: "resizes-content"/);
  assert.match(read("app/inbox/layout.js"), /height: '100dvh'/);
});

test("compose Cc/Bcc collapse by default behind text toggles; pre-filled auto-expands", () => {
  const compose = read("app/inbox/ComposeModal.js");
  assert.match(compose, /useState\(!\!initialCc\)/);
  assert.match(compose, /useState\(!\!initialBcc\)/);
  // Cc/Bcc rows render only when expanded (RecipientField, module-level).
  assert.match(compose, /showCc && \(\s*\n\s*<RecipientField/);
  assert.match(compose, /showBcc && \(\s*\n\s*<RecipientField/);
  // Compact text toggles on the To row (Gmail pattern), accessible state.
  assert.match(compose, /aria-controls="compose-cc"/);
  assert.match(compose, /aria-controls="compose-bcc"/);
  assert.match(compose, /onClick=\{\(\) => setShowCc\(true\)\}/);
  assert.match(compose, /onClick=\{\(\) => setShowBcc\(true\)\}/);
});

test("compose maximize insets to the viewport and beats stored geometry", () => {
  const compose = read("app/inbox/ComposeModal.js");
  // Expanded branch: inset positioning with a 12px margin (true iframe max).
  assert.match(compose, /position: "fixed", top: "12px", left: "12px", right: "12px", bottom: "12px"/);
  // Expanded is checked BEFORE geometry in modalStyle (the trap fix).
  const styleAt = compose.indexOf("const modalStyle = expanded");
  const geometryAt = compose.indexOf(": geometry", styleAt);
  assert.ok(styleAt > 0 && geometryAt > styleAt, "expanded branch precedes geometry branch");
  // Compact window is viewport-capped Gmail size, bottom-right anchored.
  assert.match(compose, /width: "min\(720px, calc\(100vw - 32px\)\)", height: "min\(640px, calc\(100dvh - 40px\)\)"/);
  // Stored geometry is clamped into the current viewport on load.
  assert.match(compose, /clamp\(parsed\.w, 420/);
  assert.match(compose, /clamp\(parsed\.x, 0/);
  // Drag/resize are inert while maximized.
  assert.match(compose, /const beginDrag = \(e\) => \{\s*\n\s*if \(isInline \|\| expanded/);
  assert.match(compose, /const beginResize = \(e\) => \{\s*\n\s*if \(isInline \|\| expanded/);
});

test("compose editor flex-grows; sidebar account label is the bare address", () => {
  const compose = read("app/inbox/ComposeModal.js");
  assert.match(compose, /className="lm-compose-editor"/);
  assert.match(css, /\.lm-compose-editor \.lm-editor \{ flex: 1 1 auto; min-height: 0; \}/);
  const sidebar = read("app/inbox/SidebarClient.js");
  // No "(signed in)"/"(linked mailbox)" suffix pushing the address into
  // truncation; the select carries the full address as its title.
  assert.doesNotMatch(sidebar, /" \(linked mailbox\)"/);
  assert.doesNotMatch(sidebar, /" \(signed in\)"/);
  assert.match(sidebar, /title=\{accounts\.find\(\(a\) => a\.id === activeAccountId\)\?\.email/);
});

test("list header keeps the keyboard toggle reachable inside the filters panel", () => {
  // The header row dropped its fifth control (crowding at stepped widths);
  // the shortcuts toggle lives in the filters panel instead.
  const headerRow = inbox.match(/alignItems: "center" \}\}>([\s\S]*?)<\/form>/)?.[1] || "";
  assert.doesNotMatch(headerRow, /aria-label="Keyboard shortcuts"[\s\S]*?lm-icon-btn/);
  assert.match(inbox, /<Keyboard size=\{14\} \/> Keyboard shortcuts/);
});
