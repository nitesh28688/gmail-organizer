import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

/**
 * Embed sidebar restoration (owner report 2026-12-05: "the whole sidebar is
 * gone, can't select sent, trash, filtered inboxes etc"). Root cause: the
 * standalone sidebar lives in app/inbox/layout.js around <InboxClient/>,
 * while app/embed/EmbedClient.js rendered <InboxClient/> bare — and
 * SidebarClient additionally self-hid + skipped its fetches under ?embed=1.
 * The fix reuses SidebarClient via an `embedMode` prop: same component, same
 * URL-param navigation (?space=/?account= read by InboxClient), pathname-
 * relative links so the frame stays on /embed under its embed session, and
 * standalone-only chrome (sign-out/disconnect/settings/theme) hidden.
 * Source-level pins (repo convention for embed behavior) — click-through
 * behaviour needs a live Console iframe + mailbox to exercise end-to-end.
 */

test("embed renders the standalone composition: SidebarClient + main > InboxClient", () => {
  const src = read("app/embed/EmbedClient.js");
  assert.match(src, /import SidebarClient from "\.\.\/inbox\/SidebarClient"/);
  assert.match(src, /<SidebarClient embedMode \/>/);
  // InboxClient still receives the connect popup opener (just-shipped flow).
  assert.match(src, /<InboxClient openConnectPopup=\{openConnectPopup\} \/>/);
  // Flex row mirroring app/inbox/layout.js, with the dvh lock preserved.
  assert.match(src, /height: "100dvh"/);
  assert.match(src, /overscrollBehavior: "contain"/);
  assert.match(src, /display: "flex"/);
  assert.match(src, /<main style=\{\{ flex: 1, minWidth: 0, overflow: "hidden", position: "relative" \}\}>/);
  // Sidebar mounts inside the ready branch (after handshake), so its
  // fetches carry x-lm-embed-session from the first request: the ready
  // return is the only place SidebarClient is rendered.
  const renders = src.match(/<SidebarClient/g) || [];
  assert.equal(renders.length, 1, "SidebarClient must render exactly once, in the post-handshake branch");
  assert.ok(src.indexOf("<SidebarClient embedMode />") > src.indexOf("if (!ready) return"), "sidebar only after handshake ready");
});

test("SidebarClient does not self-hide or skip fetches in the embed frame", () => {
  const src = read("app/inbox/SidebarClient.js");
  assert.match(src, /embedMode = false/);
  assert.match(src, /const inEmbedFrame = embedMode === true/);
  // Legacy standalone ?embed=1 still hides (unchanged), embed frame does not.
  assert.match(src, /const hideSidebar = !inEmbedFrame && searchParams\.get\("embed"\) === "1"/);
  assert.match(src, /if \(hideSidebar\) return null/);
  // Accounts + spaces/contacts fetches run in the embed frame (patched fetch
  // carries the embed session); only the hidden case skips them.
  assert.match(src, /if \(hideSidebar\) return;\n    const fetchAccounts/);
  assert.match(src, /if \(hideSidebar \|\| !activeAccountId\) return/);
  assert.match(src, /fetch\(`\/api\/gmail\/spaces\?accountId=/);
  assert.match(src, /fetch\("\/api\/gmail\/accounts"\)/);
});

test("space/account selection drives InboxClient via pathname-relative URL params", () => {
  const src = read("app/inbox/SidebarClient.js");
  assert.match(src, /usePathname/);
  assert.match(src, /const basePath = pathname \|\| "\/inbox"/);
  // Space links keep labelId and close the mobile drawer on navigate.
  assert.match(src, /href=\{`\$\{basePath\}\?space=\$\{encodeURIComponent\(space\.name\)\}&account=\$\{activeAccountId\}/);
  assert.match(src, /onClick=\{\(\) => setMobileOpen\(false\)\}/);
  // Account switch + first-account auto-select stay on the current path.
  assert.match(src, /router\.push\(`\$\{basePath\}\?account=\$\{e\.target\.value\}`\)/);
  assert.match(src, /router\.replace\(`\$\{basePath\}\?account=\$\{data\.accounts\[0\]\.id\}`\)/);
  // No hardcoded /inbox navigation left: that would leave /embed and lose
  // the embed session (standalone /inbox requires a NextAuth session).
  assert.doesNotMatch(src, /href=\{`\/inbox\?space=/);
  // InboxClient reads the same params that drive its fetch effect.
  const inbox = read("app/inbox/InboxClient.js");
  assert.match(inbox, /searchParams\.get\("space"\)/);
  assert.match(inbox, /searchParams\.get\("account"\)/);
});

test("mobile drawer works inside the iframe (toggleSidebar event + drawer classes)", () => {
  const sidebar = read("app/inbox/SidebarClient.js");
  assert.match(sidebar, /window\.addEventListener\("toggleSidebar"/);
  assert.match(sidebar, /mobile-drawer/);
  assert.match(sidebar, /mobile-overlay/);
  // The button that fires the event lives in InboxClient (mobile-only).
  const inbox = read("app/inbox/InboxClient.js");
  assert.match(inbox, /window\.dispatchEvent\(new Event\("toggleSidebar"\)\)/);
  assert.match(inbox, /aria-label="Open sidebar"/);
});

test("connect empty state stays primary when accounts=[] (no Compose into a void)", () => {
  const sidebar = read("app/inbox/SidebarClient.js");
  // Embed frame hides Compose until an account exists; standalone unchanged.
  assert.match(sidebar, /\{\(!inEmbedFrame \|\| accounts\.length > 0\) && \(/);
  // The connect panel itself still lives in InboxClient and is untouched.
  const inbox = read("app/inbox/InboxClient.js");
  assert.match(inbox, /const noConnectedAccount = accountsLoaded && accounts\.length === 0/);
  assert.match(inbox, /Connect your Gmail/);
});

test("standalone-only actions are hidden in the embed; impersonation still blocks writes server-side", () => {
  const src = read("app/inbox/SidebarClient.js");
  // Header (brand/theme), add-account confirm, and footer rail
  // (add-account/disconnect/sign-out/settings) all gate on !inEmbedFrame.
  const guards = src.match(/\{!inEmbedFrame &&/g) || [];
  assert.ok(guards.length >= 3, `expected >=3 embed guards (header, confirm, footer), got ${guards.length}`);
  assert.match(src, /\{!inEmbedFrame && showAddAccountConfirm && \(/);
  // Parent owns the theme in embed: localStorage theme effects stand down.
  assert.match(src, /if \(inEmbedFrame\) return;\n    const stored = localStorage\.getItem\("theme"\)/);
  // Server backstop is unchanged: disconnect is a write and the route maps
  // the read-only (impersonating) error to 403.
  const disconnect = read("app/api/gmail/disconnect/route.js");
  assert.match(disconnect, /isReadOnlyError/);
  assert.match(disconnect, /status: 403/);
});

test("sidebar data endpoints accept embed sessions (no standalone-only auth)", () => {
  for (const rel of [
    "app/api/gmail/accounts/route.js",
    "app/api/gmail/spaces/route.js",
    "app/api/gmail/contacts/route.js",
    "app/api/gmail/counts/route.js",
  ]) {
    const src = read(rel);
    assert.match(src, /withTenantSession/, `${rel} must resolve via withTenantSession (embed header or NextAuth)`);
    assert.doesNotMatch(src, /getServerSession/, `${rel} must not require a standalone NextAuth session`);
  }
});

test("standalone layout composition is unchanged (no embedMode passed)", () => {
  const layout = read("app/inbox/layout.js");
  assert.match(layout, /<SidebarClient userEmail=\{session\.user\.email\} \/>/);
  assert.doesNotMatch(layout, /embedMode/);
});
