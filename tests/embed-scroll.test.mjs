import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

/**
 * Embed scroll containment (owner report 2026-12-05: "can't swipe within
 * the panel"). The embed is a viewport-locked app: every scroll surface
 * must contain overscroll and accept vertical touch panning, and the
 * onboarding overlay must itself scroll when the dialog outgrows the
 * frame. Source-level pins — the behaviour needs a touch browser to
 * exercise end-to-end.
 */

test("embed shell is dvh-locked with overscroll containment", () => {
  const embed = read("app/embed/EmbedClient.js");
  assert.match(embed, /height: "100dvh"/);
  assert.match(embed, /overscrollBehavior: "contain"/);
});

test("onboarding overlay scrolls (dialog margin auto + overflowY auto)", () => {
  const modal = read("app/inbox/OnboardingModal.js");
  assert.match(modal, /overflowY: "auto"/);
  assert.match(modal, /overscrollBehavior: "contain"/);
  assert.match(modal, /margin: "auto"/);
});

test("inbox scroll panes contain overscroll and accept pan-y touch", () => {
  const inbox = read("app/inbox/InboxClient.js");
  const pans = inbox.match(/touchAction: "pan-y pinch-zoom"/g) || [];
  assert.ok(pans.length >= 3, `expected >=3 pan-y panes (list, full reader, mobile reader), got ${pans.length}`);
  assert.ok((inbox.match(/overscrollBehavior: "contain"/g) || []).length >= 3);
  const sidebar = read("app/inbox/SidebarClient.js");
  assert.match(sidebar, /touchAction: 'pan-y pinch-zoom'/);
});
