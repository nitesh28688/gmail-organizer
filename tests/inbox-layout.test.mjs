import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

/**
 * Row-action reserved space + mobile pane/drawer/compose layout pins
 * (owner report 2026-12-05: hover icons painted over title/snippet;
 * mobile untested). Measured root causes these pins guard:
 *  1. .lm-row-actions was absolute over the sender line with only the date
 *     hidden — subject/snippet text ran 108px underneath the cluster.
 *  2. .mobile-list-pane kept flex-basis 450px (inline flex shorthand beat
 *     width:100vw) — measured 450px wide in a 390px viewport, clipped.
 *  3. .mobile-overlay (--z-overlay 300) stacked OVER .mobile-drawer
 *     (--z-drawer 200) and intercepted every drawer tap.
 *  4. Compose was a desktop fixed window (92vh / stored px geometry) on
 *     phones — footer stranded under the keyboard.
 * Source-level pins; geometry was verified in a real Chrome (see REVIEW §4M).
 */

const css = read("app/globals.css");
const inbox = read("app/inbox/InboxClient.js");

test("row actions reserve their width in the text column (hover/focus/selected)", () => {
  // The reserve applies in exactly the states that reveal the cluster.
  for (const trigger of [
    ".email-row:hover .lm-row-middle",
    ".email-row:focus-within .lm-row-middle",
    '.email-row[data-actions-open="true"] .lm-row-middle',
  ]) {
    assert.ok(css.includes(trigger), `missing reserve rule for ${trigger}`);
  }
  assert.match(css, /\[data-actions-open="true"\] \.lm-row-middle \{ padding-right: 116px; \}/);
  // Mobile/touch: reserve is permanent (cluster always visible).
  assert.match(css, /\.email-row \.lm-row-middle \{ padding-right: 106px; \}/);
});

test("row-action cluster anchors to the row, not over the sender line", () => {
  const block = css.match(/\.lm-row-actions \{([\s\S]*?)\n\}/)?.[1] || "";
  assert.match(block, /position: absolute/);
  assert.match(block, /right: 8px/);
  assert.match(block, /top: 50%/);
  // The old overlay trick (hide the date to fake space) is gone: the date
  // keeps its slot left of the reserved area.
  assert.doesNotMatch(css, /\.lm-row-date[^}]*visibility: hidden/);
  assert.doesNotMatch(css, /\.lm-row-date \{[^}]*visibility: hidden/);
});

test("row markup carries the reserve hooks and a truncating participant", () => {
  assert.match(inbox, /className="lm-row-middle"/);
  assert.match(inbox, /className="lm-row-action-star"/);
  // Participant must be able to truncate inside the line flex.
  assert.match(inbox, /flex: "1 1 auto", minWidth: 0/);
  // The sender line no longer anchors the absolute cluster:
  // position:relative there would re-anchor top:50% to the line, not the row.
  const line1 = inbox.match(/alignItems: "baseline", justifyContent: "space-between", gap: "8px"([^}]*)\}/)?.[1] || "";
  assert.doesNotMatch(line1, /position: "relative"/);
  // Selected rows still force the cluster (and therefore the reserve) open.
  assert.match(inbox, /data-actions-open=\{\(touchRevealed \|\| isSelected\) \? "true" : undefined\}/);
});

test("touch/mobile cluster drops the duplicate star (row already has one at left)", () => {
  assert.match(css, /\.lm-row-actions \.lm-row-action-star \{ display: none; \}/);
  // The always-visible left-edge star button stays.
  assert.match(inbox, /aria-label=\{email\.isStarred \? "Remove star" : "Star message"\}/);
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
