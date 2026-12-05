# Linear Mail — full project review (2026-11-30)

> **SUPERSEDED IN PART — 2026-12-01.** Current operational truth: `REVIEW.md` §4G/§4E/§4F and `README.md` "Deployment": **Linear Mail is self-hosted on Ashburn, not Vercel; Vercel Git disconnected; DNS moved; `DATABASE_URL` -> `pg-mirror` `linear_mail`; deploys via Linear Cloud service path; fail-closed Postgres RLS; no old data migrated.** Statements below about Vercel hosting, `prisma db push`, a Prisma-Postgres production DB, or Vercel deployment protection are point-in-time history, not current state.

Point-in-time review of `gmail-organizer-web` at commit `3356e78` plus the uncommitted agent/docs setup. Method: four parallel read-only agents (mail path, security, UI/design, Next.js 16/build), plus direct measurement of the local environment. No secrets were read or printed. Findings are grouped by severity; "measured" means a command was run or a file was read at the cited line.

The authoritative mail decision document is `C:\Users\mulch\Downloads\Projects\GMAIL-SEND-AS-2027-MIGRATION-PLAN.md`. This review is evidence for the revamp, not a second source of mail policy.

### Implementation status (updated in the same sessions as the code)

- **Phase A (security/correctness) — implemented:** dangerous account linking removed and optional sign-in allowlist added; `prisma/dev.db` untracked and `*.db` ignored; Prisma query logging removed; cron auth fail-closed with constant-time compare and client poll removed; Pub/Sub webhook secret verified; unsubscribe SSRF blocked; raw error messages sanitised; alias API arity/ownership fixed; `res.ok` checks, unread cache key, AI component key and scheduled-timezone fixes applied.
- **Phase B (mail path) — implemented:** `Alias` is now the source of truth with `GMAIL_HOSTED`/`SMTP` types and an encrypted `SmtpCredential` model; shared RFC-compliant MIME builder; server-side `resolveIdentity()` — no caller-supplied From; `sendViaSmtp()` with nodemailer and bounded retries; cron atomic claim; alias/schedule/draft/send routes carry `aliasId`; composer and settings updated; 7 unit tests added (`npm test`).
- **Phase C (design system/UI) — in progress** by the `revamp-builder` agent; see `DESIGN.md` when present.
- **Phase D (deploy/live verification) — deployed.** Host verified from `.vercel/project.json` as **Vercel**, project `gmail-organizer` (production URL `https://mail.linearventures.in`); the Cloudflare token in the secrets file was **not** needed or read. Two commits pushed (`b348a64`, `991fe3c`). First deploy failed because `prisma db push` rejected a new unique constraint on `Alias` (data-loss warning); removed the constraint, used explicit find-then-write, and redeployed successfully. Vercel env now has `CRON_SECRET`, `PUBSUB_WEBHOOK_SECRET`, `SMTP_CREDENTIAL_KEY`, `APP_URL`, and `GMAIL_SENDAS_SCOPES=false` (all set via stdin, never printed).
- **Live checks (measured 2026-11-30):** `/`, `/privacy`, `/auth/error`, `/api/auth/providers` → 200; `/api/gmail/ping` and `/api/cron` → 401 unauthenticated (fail-closed); `/api/health` → `{"status":"ok","db":"connected"}`. In the owner's real Edge profile, the inbox at `?account=cmqqdtti20002l404wgxn75rj` rendered real mail with **zero console errors**; connected accounts shown live: `nanoliss.in@gmail.com` and `shool007@gmail.com` (useful evidence for the plan's "verification gap" — local DB could not be read).
- **Google "security warning" root cause (measured in Cloud Console, project `quantum-talent-498109-q8`, authuser=2):** Google Auth Platform shows publishing status **In production / External**, with status warning "Your app requires verification… submit your app for review"; all three Gmail scopes (`gmail.modify`, `gmail.settings.basic`, `gmail.settings.sharing`) are **"This scope is not yet verified"**. Restricted scopes + unverified app is the warning. The web app now requests only `gmail.modify` (`GMAIL_SENDAS_SCOPES=false`), which reduces scope surface but **cannot remove the warning** — `gmail.modify` is itself restricted.
- **Verification submitted 2026-11-30 (owner said "do it"):** the Verification Center form was prepared (branding verified; app logo present; homepage/privacy/terms links; 3 restricted scopes with justifications and demo video `https://youtu.be/17AIpf-y7io`) but **had not been submitted** — that was the missed step. Questionnaire answered: not personal use, not internal, not dev/test-only, not a WordPress SMTP plugin; both acknowledgements accepted; "Submit for verification" clicked. Console now reads **"Your app's data access is under review"** and "The Trust and Safety team has received your form… review can take up to 4-6 weeks, first email within 3-5 days… Your last approved consent screen is still in use." Homepage requirements are also under review; CASA and annual recertification apply to restricted scopes. The warning remains until approval.
- Sign-in verified after the scope change: in the real Edge profile, `/api/auth/signin/google` redirected through auth to `/inbox` with HTTP 200 (an unauthenticated `vercel curl` probe returned `?error=google`, which did not reproduce in the browser session).

### Live sign-in flow audit — second pass (2026-11-30, owner asked "one by one")

Measured in the real Edge profile, signed out first, then each Google identity chosen individually from Google's 13-account chooser:

- **Why accounts looked merged:** next-auth v4 `node_modules/next-auth/core/lib/callback-handler.js:135-145` links any Google account presented during an active session to the currently signed-in `User`; `getConnectedAccounts(userId)` then lists every linked `Account` row. Fresh sign-in with `shool007@gmail.com` showed only that account, confirming the merge came from the app's **"+ Add Account"** flow, not from signing in. UI now labels accounts `… (signed in)` vs `… (linked mailbox)` using `sessionEmail` from `/api/gmail/accounts`, and `+ Add Account` requires a confirmation explaining the linking.
- **OAuth regression found and fixed:** signing in as `nanoliss.in@gmail.com` after the shool007 session returned `?error=OAuthAccountNotLinked` because a legacy `User`/`Account` row mismatch exists in production. `allowDangerousEmailAccountLinking` is **`false`** (do not link a second Google account into a signed-in user); `ALLOWED_EMAILS` restricts who can sign in. After redeploy, nanoliss.in signed in cleanly and **only** that account appeared. `getTenantSession` always re-resolves the real NextAuth session and never returns a cached/context identity (cross-user leak fix).
- **Scope/token persistence fix (2026-12-02):** next-auth v4 only calls `linkAccount` on first link, so re-consent never updated `Account.scope`. `events.signIn` now persists scope + token fields on **every** sign-in via `lib/auth-account.js` (`googleAccountUpdateData`), and `expires_at` is derived from `expires_in` when needed. `DELETE /api/gmail/disconnect` now clears tokens/metadata instead of deleting `Account`, avoiding `OAuthAccountNotLinked` and cascading deletion of aliases/SMTP credentials; tokenless accounts are filtered from account lists and cron watch renewal.
- **Owner-managed allowlist (2026-12-02):** `AllowedEmail` is a global system-only table (`lm_system`, `FORCE RLS`, no app-role grants) managed via Settings → Sign-in access and `app/api/admin/allowed-emails/route.js`. Authoritative doc `docs/sign-in-allowlist.md`. `callbacks.signIn` checks env allowlist first, then active DB entries; DB additions take effect immediately, env remains bootstrap. No auto-allow of arbitrary sign-ins. UI shows the signed-in owner, `env` vs `database` badges, a disabled Allow button until a valid email is entered, and a red remove action for DB entries; `Identities & SMTP` tab label shortened to avoid wrapping.
- **Trash restore + inline images (2026-12-02):** Trash reader toolbar and row actions now offer Restore (`/api/gmail/untrash`); non-trash uses Archive/Trash. `gmail.modify` cannot immediately/permanently delete bypassing trash, so no Delete forever/`batchDelete` is offered; legacy `/api/gmail/delete` safely moves to Trash. Single `Delete` is renamed `Trash`; multi-select uses `/api/gmail/trash` `batchModify` with `TRASH`/`INBOX`, clears only after success, reports selected count, and shows `Error moving selected messages to Trash` otherwise. On `hover:none`/mobile, `.lm-row-actions` are visible + reachable and selected rows reveal actions; bulk bar works on phone. Gmail inline `cid:` attachments are mapped by `Content-ID` to data URLs from the payload, and inline image attachments with embedded `data` render from that data instead of the attachment API (which requires an `attachmentId`). Attachments without `data`/`attachmentId` show a pill, not a broken image. `next.config.mjs` `img-src` allows HTTPS email images (`'self' blob: data: https:`) while remaining scriptless `srcDoc` + `strict-origin-when-cross-origin`.
- **"Unknown Account" root cause:** production logs showed `Quota exceeded for quota metric 'Total Query Cost' … per user` on `/api/gmail/accounts`; every fetch called Gmail `getProfile`. Fixed by caching `gmailAddress` at sign-in (`events.signIn`), a 10-minute in-process cache, and `id` ordering (a deployed `orderBy: createdAt` on `Account` threw `Unknown argument createdAt` and was corrected). Live now: `{"accounts":[{"email":"shool007@gmail.com",...}],"sessionEmail":"shool007@gmail.com"}`.
- **Send-as aliases now appear:** after decoupling the one-time Gmail→DB import from `GMAIL_SENDAS_SCOPES`, `GET /api/gmail/alias` imported all **8** identities from `nanoliss.in@gmail.com` (primary + the 7 third-party domain aliases: accounts@, hello@, nitesh@ ×2, orders@, suite@, support@). Composer From dropdown shows all seven domain identities. Previously the scope flag suppressed the import entirely.
- **Login button contrast regression:** `var(--bg)` was undefined, so light text rendered on a light button (blank pill in the owner's screenshot). Replaced with `var(--on-accent)` in `LoginPortal.js` and `auth/error/page.js`; live computed colors are now dark text `rgb(10,8,5)` on `rgb(245,242,234)`.
- **Empty-inbox flash:** `fetchInbox()` had no `res.ok` check, so a failed request rendered "Inbox is empty"; also `isBasicQuery` omitted `filterUnread`, poisoning the cache key. Both fixed with an explicit error state + Retry button.
- **Google warning reproduced verbatim:** "Google hasn't verified this app… Until the developer (nanoliss.in@gmail.com) verifies this app with Google, you shouldn't use it." This remains until the submitted verification is approved; each new sign-in requires Advanced → "Go to Linear Mail (unsafe)" → Continue.
- **`GMAIL_SENDAS_SCOPES=false` kept** for new sign-ins (only `gmail.modify` requested); legacy accounts that already granted the settings scopes still import aliases.
- **Hardening pass (Send-as replacement, 2026-11-30, owner said "go for all"):**
  - **SMTP sent copies:** `sendViaSmtp()` now BCCs the sending identity so a real mailbox copy exists, and writes a `SentMessage` row (`prisma/schema.prisma`) surfaced at `GET /api/sent`; the UI gets an **SMTP Sent** space. This closes the biggest Send-as gap (third-party aliases previously vanished from Sent).
  - **SMTP credential UI:** Settings → From identities & SMTP now has a host/port/user/secret form; secrets are AES-256-GCM encrypted via `SMTP_CREDENTIAL_KEY` and never returned or displayed.
  - **OPEN RISK — custom `From:` after Gmail Send-as retirement (corrected 2026-12-01):** the 7 domain aliases now route via SMTP, but the single saved credential still authenticates as `nanoliss.in@gmail.com` at `smtp.gmail.com:465`. Controlled sends with an exact domain `From:` succeed **today** only because those addresses are still verified Send-as entries. The migration plan already flags custom `From:` after January as an open question needing a controlled test (`GMAIL-SEND-AS-2027-MIGRATION-PLAN.md:45,190`); Google's search assistant independently predicts Gmail will reject or rewrite custom `From:` once Send-as is removed. Do **not** claim Linear Mail is "fully migrated" — the SMTP plumbing is done, but the credential is still Gmail and must be swapped to a verified domain mailbox SMTP relay (Phase 2) or Workspace (Phase 3). Brevo stays retired; Resend was reinstated 2026-12-01 and superseded as the default by Amazon SES 2026-12-04 (§4J). Any paid relay or DNS/SPF/DKIM change needs a fresh owner decision. Gmail-hosted `nanoliss.in@gmail.com` stays on the Gmail API and is unaffected.
  - **Rate limiting:** `lib/rateLimit.js` is now database-backed (`RateLimitCounter`), fails closed, and is applied to send/schedule (20/min), AI draft (20/min), reply/summarize/unsubscribe/watch (10/min), audit (6/min), rules (60/min), track (120/min). No Redis dependency needed.
  - **AI prompt hardening:** `app/api/ai/_shared.js` adds nonce-fenced, data-only prompts, control-character/bidi stripping, a 12k-char cap, an allowlist for draft commands, and output scanning that drops injection markers with a generic 422. Model discovery/fallback deduplicated.
  - **UI performance/palette:** list windowing (92px rows, 6-row overscan, `content-visibility`) and a real ⌘K palette with 250ms debounced Gmail search (aborts stale requests), merged keyboard navigation over commands + up to 8 email results, and `onOpenEmail` wired into the reading pane. An **SMTP Sent** space uses `GET /api/sent` for local SMTP copies. See `DESIGN.md`.
  - **E2E suite:** `playwright.config.js` + `e2e/smoke.spec.js` (`npm run test:e2e`) cover the login portal, privacy legibility and unauthenticated API lockdown; requires a running server and `npx playwright install chromium`. Authenticated flows remain covered by the manual Browse-MCP verification recorded above; no real mail is sent from CI.
  - **Live verification of the hardening pass:** in the real Edge profile after deploy, the sidebar shows `nanoliss.in@gmail.com (signed in)` + `shool007@gmail.com (linked mailbox)` and an **SMTP SENT** space; the list rendered 21 rows with a virtual window/spacer; ⌘K returned real Gmail results for "nanoliss" (5+ messages) with keyboard-navigable options. Hydration error #418 (localStorage-derived theme/onboarding state) and `/api/gmail/watch` 500s (every account re-registered on every fetch, exhausting Gmail quota) were both found live, fixed (deterministic SSR state; watch once per account per session, cron handles renewal), and re-verified: **zero console errors** and **zero watch requests/errors** after redeploy.
- Measured gates after Phase A+B: `npm test` 7/7 pass; `npm run lint` 0 errors / 9 warnings; `npx next build` passes (49 pages, 47 dynamic routes).

---

## 0. Build / runtime baseline (measured)

- `npx next build` → **passed**: Next 16.2.9 (Turbopack), compiled in 61s, 48 static pages, 45 dynamic routes, zero errors/warnings.
- `npm run lint` → **exit 0**, 9 warnings (5 × `no-img-element`, 4 × `react-hooks/exhaustive-deps`), 0 errors.
- `npx next start` with no env → HTTP 500 on `/`, `/inbox`, `/api/auth/*`; `/api/health` 503. Cause: missing `NEXTAUTH_SECRET` (`MissingSecretError`) and unusable local `DATABASE_URL` — **not** a Next 16 incompatibility.
- With throwaway dummy `NEXTAUTH_SECRET`/`NEXTAUTH_URL`/Google placeholders: `/` 200, `/inbox` 307, `/auth/error` 200, `/api/auth/providers` 200, `/api/gmail/ping` 401, `/privacy` 200, no server errors.
- `DATABASE_URL` is present in `.env` but its scheme is **not** `postgresql://`; `npm run build` therefore fails at `prisma db push` before Next runs.
- Installed: next 16.2.9, react/react-dom 19.2.4, next-auth 4.24.14 (declares `next ^16`, `react ^19` peer support), prisma 6.19.3, node v24.15.0.
- Local Next 16 docs: no applicable breakage (no sync request APIs, no middleware, no `next/image`, no PPR/cache flags). `themeColor` correctly lives in `viewport`. Remote font `@import` is a non-blocking deviation from `next/font`.

**Conclusion:** the framework stack is healthy; the failures are configuration and application-level.

---

## 1. Critical findings

### C1 — Live-looking Google OAuth tokens are committed in `prisma/dev.db`
`prisma/dev.db` is tracked (`git ls-files --error-unmatch` succeeded), 114,688 bytes, PostgreSQL-incompatible with the configured datasource. ASCII scan found exactly one `ya29.` access-token-shaped run (length 254), one `1//0...` refresh-token-shaped run, and the strings `access_token`/`refresh_token`. `.gitignore` has no `*.db` rule. Values were **not** read, decoded, or printed. Treat as compromised. Owner rule on record: credentials in git must be removed from history with `git filter-repo` (rotation is the owner's call).

### C2 — Dangerous Google account linking
`app/api/auth/[...nextauth]/route.js:28` sets `allowDangerousEmailAccountLinking: true`. Installed next-auth (`core/lib/callback-handler.js:152-159`) links a new Google account to an existing `User` solely on matching `email`; `providers/google.js:20-26` does not map `email_verified`. An attacker able to authenticate with a matching email is attached to the victim's `userId` and gains all their linked accounts/data.

### C3 — Caller-supplied `From` flows raw into MIME
`app/api/gmail/send/route.js:14,26` forwards the request body; `lib/gmail.js:460,475,499` writes `from` verbatim into raw MIME. `to`/`cc`/`bcc`/`subject`/`from` are concatenated with `\n` and never escape CR/LF → header injection. The duplicate builder at `app/api/gmail/draft/route.js:6-45` has the same flaw. Today Gmail's send-as verification is the only guard; an SMTP path removes even that.

### C4 — Alias model the migration plan relies on is unused and broken
`prisma/schema.prisma:91-98` defines `Alias`, but repo-wide grep found **zero** `prisma.alias` calls — the composer's From list actually comes from live Gmail `sendAs.list` (`lib/gmail.js:541-545`, `app/api/gmail/alias/route.js:24-36`, `ComposeModal.js:113-119,230-237`). `app/api/gmail/alias/route.js:16` calls `addSendAsAlias(session.user.id, name, email)` against a four-arg function (`lib/gmail.js:523`), so `accountId=name`, `name=email`, `sendAsEmail=undefined` — every add-alias request is broken and unverified aliases are offered in the composer. The plan's claim (`GMAIL-SEND-AS-2027-MIGRATION-PLAN.md:97`) that the dropdown comes from the `Alias` model is false in code and has been corrected in that document.

### C5 — Scheduled sends bypass validation and can double-send
`app/api/cron/route.js:32` calls `sendEmail` directly, bypassing the send route's validation and tracking pixel. Status is written unconditionally (`cron:38-48`): a send that succeeds but whose status write fails is re-sent the next day (daily cron, `vercel.json:2-6`, `take:20`). `datetime-local` input (`ComposeModal.js:344`) has no timezone; `new Date()` at `schedule/route.js:26` interprets it in UTC → 5h30m late for IST users.

---

## 2. High findings

### H1 — `/api/cron` is fail-open, and unused by the client
`cron/route.js:9` allows any request when `NODE_ENV !== 'development'`, and compares against the literal `Bearer undefined` when `CRON_SECRET` is unset (measured absent from both env files). Anyone can trigger global sends and watch renewals. `InboxClient.js:79-84` polls `/api/cron` every 60s **without** auth — guaranteed 401 in production, global cron on every page view in development.

### H2 — `/api/gmail/push` webhook is unauthenticated
`push/route.js:4-35` decodes attacker-supplied base64 JSON and runs `prisma.account.updateMany` over all accounts by `gmailAddress` (`:24-30`), with no JWT/OIDC/shared-secret check; errors return 200 (`:38-39`).

### H3 — SSRF in unsubscribe
`gmail/unsubscribe/route.js:11,23-31` server-fetches an arbitrary client `url` (POST then GET), with no host/IP allowlist, redirect control, or timeout. `fetch` does not throw on 4xx/5xx, so the GET fallback rarely runs.

### H4 — Secrets can reach logs; raw errors reach clients
`lib/prisma.js:8` enables `log: ["query"]` in all environments — bound parameters (including tokens) can be logged. Full error objects (which retain `config` with `Authorization: Bearer …`) are logged at `send/route.js:45`, `watch/route.js:36`, `alias/route.js:19`, `draft/route.js:73`, `lib/gmail.js:33`, and `error.message` is returned verbatim at `send:46`, `alias:20`, `counts:100`, `draft:74`, `ai/draft:83`.

### H5 — Client shows "sent" and deletes draft on HTTP failure
`InboxClient.js:127-135,163-171`: `await fetch()` resolves on 500; no `res.ok` check before draft deletion and success toast → silent data loss.

### H6 — Incomplete/inconsistent theming and broken contrast
`app/privacy/page.js:7` hardcodes `#111827` text on `#080808` background → **1.13:1** (AA needs 4.5:1). `.btn-primary` gradient ends at `#818cf8` → white text **2.98:1** (`globals.css:60,75`). `.lm-editor a` **3.00:1** (`globals.css:134`). Run Audit green **3.11:1**, red chips **3.76:1**, accent **4.48:1**. No `color-scheme`, no OS preference, toggle only in the inbox sidebar. Hardcoded dark/white surfaces at `InboxClient.js:786,1266-1281`, `AIAssistant.js:95-100`.

### H7 — Accessibility is absent
Measured **0 `aria-*` and 0 explicit `role=` attributes** across all frontend JS. No dialog semantics/focus trap/Escape for compose and onboarding; icon-only buttons without names; labels without `htmlFor`; quick actions at `opacity:0` until hover (invisible on touch, unreachable by keyboard); no `:focus-visible` rule; no `prefers-reduced-motion`.

### H8 — Cache/fetch bugs show stale or empty mail
`InboxClient.js:332` omits `filterUnread` from `isBasicQuery` while `:423-425` refetches on it, poisoning the cache key. `invalidateCache()` is missing from quick trash, mark read/unread, restore/delete, move, snooze and important paths. `fetchInbox()` never checks `res.ok` (`:346-360`) → a failed request renders "Inbox is empty". AI output leaks between emails (`AIAssistant.js:6-9`, no `key` at `InboxClient.js:1317-1327`).

### H9 — Broken PWA icons and responsive holes
`public/icon-192x192.png` and `icon-512x512.png` are **0 bytes** but are the only icons in `manifest.json:9-19` (linked from `app/layout.js:11`). Settings page has a fixed 280px sidebar and 48px padding with no media query (`settings/page.js:13-25`) → ~32px content at 360px viewport. `CmdKPalette.js:83` hardcodes 500px. Desktop sidebar width is content-driven because `.mobile-drawer` is only sized inside the mobile media query (`SidebarClient.js:211-221`, `globals.css:170-182`).

### H10 — Token handling is fragile
`lib/gmail.js:13-15` throws on null `access_token` even with a refresh token; refresh persistence via the `tokens` event (`:22-35`) has no locking and swallows DB failures (`:32-34`); no proactive expiry or no-refresh-token handling.

---

## 3. Medium / low (condensed)

- MIME uses LF, `7bit` with UTF-8, unencoded subjects, unescaped attachment filenames (`lib/gmail.js:466-502`); `Math.random()` boundaries and tracking IDs.
- No retry/backoff/quota handling on any Gmail or SMTP call (`lib/gmail.js:510,526,543,559-765`, `cron:43-48`).
- Sidebar spaces derive from `sendAs.list` (`lib/gmail.js:115-148`) → domain spaces silently vanish in January 2027; not in the plan's work table.
- Draft encoder omits signature and tracking pixel, so drafts differ from sent mail.
- Provider scopes request both `gmail.settings.basic` and `gmail.settings.sharing` (`auth route:34`); web app can drop both once send-as is gone, CLI still needs `basic`.
- No sign-in allowlist (`auth route:43-50`) although the UI claims restricted access.
- `NEXTAUTH_URL` is mutated at import time (`auth route:5-20`) and the tracking pixel falls back to localhost (`send/route.js:20`).
- Attachment route reflects unsanitized `mimeType`/`filename` into response headers (`attachment/route.js:14-15,34-37`).
- AI prompts interpolate raw email/command text (`ai/reply:54`, `ai/draft:34`); in-memory rate limit map (`lib/rateLimit.js`) is per-instance.
- Unbounded base64 attachments stored in `ScheduledTask.payload` (`ComposeModal.js:142-151`, `schedule:21-28`).
- CLI writes token files with default permissions (`cli/auth*.js`), uses deprecated OOB redirect in `cli/auth.js:36`; `cli/README.md` references three non-existent scripts.
- Reply default From is the **incoming sender's** address (`InboxClient.js:1127`) — wrong identity, especially dangerous for SMTP routing.
- Multiple `PrismaClient` instances (`schedule/route.js:6`, `track/route.js:4`, `test_aliases.js:3`).
- Raw error messages returned to clients; duplicate `spin`/`.space-link:hover` CSS injected from `SidebarClient.js:354-365`; `app/page.module.css` dead; duplicate favicons and zero-reference Next SVGs; manifest metadata drift ("Gmail Organizer" vs "Linear Mail").
- `seed.js:7` calls a non-existent `Rule` model.

---

## 4. Revamp plan (owner-approved "full migration now")

Gates that still apply: no paid signup/Workspace purchase without a fresh decision; external mail only to owner-controlled addresses; I will not read, echo or print the Cloudflare token or any credential. DNS/MX is a live routing change and will be presented separately before execution.

### Phase A — Security and correctness (no external side effects)
1. Remove `prisma/dev.db` from tracking, add `*.db` to `.gitignore`; present the history-rewrite/force-push step to the owner separately (destructive).
2. Remove `allowDangerousEmailAccountLinking`; add opt-in email/domain sign-in allowlist; fail fast on missing `NEXTAUTH_SECRET`/`NEXTAUTH_URL`.
3. Fail-closed cron auth with constant-time compare; delete the client cron poll; authenticate the Pub/Sub webhook; block SSRF in unsubscribe; sanitize response and client error messages; remove Prisma query logging.
4. Fix alias API arity/ownership, header validation, `res.ok` checks, cache invalidation, unread cache key, AI `key`, scheduled timezone/idempotency, reply default From.
5. Consolidate Prisma client to the singleton; fix dead scripts/docs.

### Phase B — Data model + SMTP send path (migration plan Phase 2)
6. Make `Alias` the source of truth (`accountId`, `type`, `active`, `verifiedAt`, uniqueness); add encrypted `SmtpCredential` with key reference only. Disable query logging first (Phase A).
7. Shared MIME builder (CRLF, RFC 2047, safe attachments), `resolveIdentity(userId, accountId, aliasId)` — no client string reaches a header; route `GMAIL_HOSTED` via API, third-party via SMTP; bounded retries; synthetic message IDs for tracking.
8. Rewrite alias route/UI to carry `aliasId`; sidebar spaces from DB; remove `sendAs.create` from CLI; drop web OAuth send-as scopes.
9. Add a real test framework; unit-test alias ownership, raw-`from` rejection, routing, MIME encoding, cron claim, timezone; integration only to owner-controlled addresses.

### Phase C — Design system + UI
10. `app/tokens.css` semantic tokens (surfaces, text, intent, spacing, radius, shadow, z-index, motion), `:focus-visible`, `color-scheme`, reduced-motion; accessible primitives (Button, IconButton, Toggle, Chip, Dialog, Toast, Skeleton, EmptyState).
11. Fix privacy contrast; generate real PWA icons; align manifest metadata; explicit desktop sidebar width; responsive settings; capped command palette; unified loading states; theme-aware message body.
12. Replace blocking Google Fonts `@import` with `next/font`; consolidate repeated inline styles into primitives; fix AI state leakage and cache bugs from Phase A.

### Phase D — Verify and deploy
13. `npm run lint` and `npx next build` (exact output recorded); tests; controlled send to owner address with `From:` header check; then deploy through the owner's configured provider using credentials from their existing environment location, never printed. Verify via live URL and report status codes, no secret values.

---

## 4B. Classier UI + inbox correctness pass (2026-11-30, owner reported explicit defects)

Owner complaints: "Couldn't load inbox" on Unread/Linear Ventures; stale unread counts after deleting 3 emails; slow message loading; oversized sidebar footer; ugly emoji icons; no full-screen message view.

Implemented:
- **Quota root cause:** `lib/gmail.js` now masks `messages.list` fields and fetches metadata with concurrency 4 + bounded retry (quota 403 now treated as transient) instead of 50 parallel `messages.get` calls. `/api/gmail/contacts` caches 10 min and uses 30 messages; `/api/gmail/counts` caches 30s, caps concurrency at 5, uses field masks and returns `null` (not `0`) on failure. New lightweight `/api/search` (≤8 metadata gets) backs the ⌘K palette.
- **Unread/space bug:** one inbox fetch per transition; the stale-closure unread effect was guarded; subspace queries resolved from `/api/gmail/spaces` instead of the bogus `Organizer/<alias>` fallback; failures keep the previous list and show a retry banner with backoff.
- **Stale counts:** one `afterMailMutation()` helper (invalidate cache + `refreshCounts` + optional refetch) installed on 22 mutation paths, including the exact row-trash case; ping path invalidates and refreshes too.
- **Design:** `components/Icons.js` (~50 inline SVGs, currentColor) replaces all emoji/glyphs; sidebar chrome compacted to a 32px icon rail with in-app Add Account confirmation; 72px rows with relative dates, coloured label chips and hover/focus SVG actions; reading pane uses tokens with a sandboxed iframe and ResizeObserver; full-screen reader with Maximize/Minimize, `f` shortcut, Escape precedence and focus return; ComposeModal is a proper dialog with focus trap.
- **Live verification:** zero console errors; 23 virtual rows; label chip `Nanoliss/nitesh` rendered; Unread + Linear Ventures produced **no error state**; full-screen overlay measured 1347×754 with Exit button, Escape returned to pane; no quota errors in the post-deploy log window.

## 4C. Live send test and bounce finding (2026-11-30)

- Controlled sends from the two connected accounts to the owner's other address (`shool007@gmail.com`) succeeded on the **Gmail API path**: default send produced `From: nanoliss.in@gmail.com`; alias send produced `From: Nanoliss <hello@nanoliss.com>` and appeared first in Sent. Revalidation fired and no console errors were logged.
- **Critical finding:** the alias send generated a Gmail bounce — *"Message not delivered: You're sending this from a different address or alias using the 'Send mail as' feature"* — and the message never arrived in the recipient's mailbox. Google is already enforcing the retirement. Therefore `GMAIL_HOSTED` aliases with third-party addresses can no longer be trusted; third-party aliases must be routed through SMTP (Phase 2) before January. This is measured, not inferred.
- **Point-in-time 2026-11-30, superseded:** at the time, `SMTP_CREDENTIAL_KEY` was configured but no credential was stored and no live send verified. A credential has since been stored (encrypted) and controlled SMTP sends from domain aliases were verified live; see §4E and the commit history. Do not read this line as current state.
- Linear Console's back-in-stock email is a **different path**: `linear-console/src/lib/mailer.ts:116-171` uses nodemailer with the per-tenant `fromEmail` (`hello@nanoliss.com`) and appears in Gmail Sent. It is not a Linear Mail SMTP alias and does not populate Linear Mail's `SMTP Sent` space — that space is empty by design until a Linear Mail SMTP alias sends.
- Additional fixes in this pass: row quick actions hidden until hover/focus, one capped label chip + `+N`, single-line bulk toolbar, compact reader, sidebar group chevrons aligned left, a **readable/original** styling toggle for HTML mail (sender CSS forced transparent in readable mode), and new-mail detection added to `/api/gmail/ping` via Gmail history polling so the inbox updates without a manual refresh.
- Full-page capture: the full-screen reader is `position: fixed` (viewport-sized by design), so a browser "full page" screenshot cannot exceed the viewport; use the screenshot tool's `fullPage` option on the normal pane or scroll the reader.

## 4D. Branding, motion, compose geometry and the readable-mail fix (2026-11-30)

- **Branding:** package name is now `linear-mail`; metadata/manifest no longer say "organizer"; new `public/linear-mail.svg` + `app/icon.svg` (envelope + LV gold monogram), used by the PWA manifest, sidebar wordmark and login portal. Settings copy says "Smart Categories"; the underlying Gmail labels keep the `Organizer/*` prefix because changing it would orphan existing rules and filters — this is storage naming, not product branding. Renaming the project folder is a separate filesystem action (the running session's cwd cannot be renamed safely).
- **Motion:** restrained rise/reader/toast entrances, button hover lift and sheen, space-link hover slide, with `prefers-reduced-motion` opt-out in `globals.css`.
- **Compose:** header drag and bottom-right resize handle, persisted in `localStorage.composeGeometry`; the two preset sizes remain via the expand toggle, which clears custom geometry.
- **Readable mail — two measured root causes, both fixed:** (1) the iframe effect captured theme tokens once at mount during a brief hydration window when `body.light-mode` was stripped, then never re-applied them; fixed by reading tokens at call time and observing `body` class changes with `MutationObserver`, and by not stripping the SSR-applied class on the first effect run. (2) In dark mode the bounce email's lower section still showed a white block with near-invisible text: inspecting the iframe DOM found a `<tr style="background: rgb(255,255,255)">` — the readable CSS covered `table`/`td`/`th` but not `tr`; the selector now includes `thead, tbody, tr` and both `background` and `background-color` with `!important`. Edge also reports `(hover: none)`, so the first row click only revealed quick actions — a single click now always opens the mail. **Verified after redeploy:** the dark-mode bounce lower section renders white text (`rgb(245,242,234)`) on a transparent/dark card, and light mode renders `rgb(26,24,20)`. A missing `useRef` import briefly caused `/inbox` 500 (`ReferenceError: useRef is not defined`), caught in production logs, fixed and redeployed.
- **SMTP path verified end-to-end:** with the existing app password from the secrets file (never printed), a direct nodemailer probe authenticated and sent from `hello@nanoliss.com` to `shool007@gmail.com`; the message arrived, confirmed via `/api/gmail/messages`. **Superseded tail:** a credential has since been stored in Settings → From identities & SMTP and app-originated SMTP sends were verified; the custom `From:` still relies on Send-as being active today (see §4E).
- **Vercel vs Oracle:** hosting on the Oracle box is viable and would remove Vercel's deployment-protection gate (the main blocker for embedding in Console) and give permanent process/log access, but needs real work: Docker/standalone Next build, Caddy vhost + TLS, systemd timer replacing `vercel.json` cron, and env-file secret management. Vercel remains fine for a public standalone app; for Console embedding, self-hosting is the better fit. Requires an explicit owner go-ahead before any infra change.

## 4A. Linear Console integration readiness (assessed 2026-11-30)

The owner wants Linear Mail usable from inside `C:\Users\mulch\Downloads\Projects\linear-console`. **Not ready yet.** Measured facts:

- Linear Console is a **separate Next.js application** with its own `next-auth@4.24.15` dependency (`linear-console/package.json:28`) and its own session/user tables. Linear Mail has its own Google OAuth session (`app/api/auth/[...nextauth]/route.js`) and its own `User`/`Account` Prisma models. There is currently **no shared identity or signed embed token**.
- Vercel reports `deploymentProtection: ["vercel_authentication"]` on every Linear Mail deployment. An iframe from the Console origin would hit Vercel's access gate unless a documented bypass/allowlist is configured.
- Linear Mail's Next config has no `frame-ancestors` policy and its OAuth `redirect_uri` is bound to `https://mail.linearventures.in/api/auth/callback/google`; an embedded origin needs an explicit, verified flow.
- The UI is a full-page three-panel app with its own sidebar/header. Embedding needs an **embedded mode** (hide outer chrome, fit the Console panel, avoid nested scroll) — the current compact-sidebar/full-reader work is a prerequisite, not the integration itself.

Required before embedding: (1) finish the UX/correctness work below, (2) choose an auth bridge (signed short-lived embed token or shared OAuth client + allowlisted email), (3) configure Vercel deployment protection / `frame-ancestors` for the Console origin, (4) add `?embed=1` layout mode and postMessage height/navigation contract, (5) verify in the real Edge profile from inside the Console. Do not start the integration until these are done.

## 4E. SMTP relay decision proposal (2026-12-01) — owner input requested

**Why now.** The 7 domain aliases send via SMTP, but the credential still authenticates as `nanoliss.in@gmail.com` at `smtp.gmail.com:465`. Custom `From:` works today because those addresses are still verified Send-as entries. Google retires third-party Send-as in January 2027 and will likely reject/rewrite the custom `From:`. The migration plan flags this as an open question (`:45`, `:190`); a Google search assistant independently predicts the same failure. This proposal is for the **code-ready swap**, not a change to the authoritative doc.

**What a relay actually gives us.** Relays have no "Send as" setting — that is a Gmail concept. You verify domain ownership, authenticate, and set `From:` in the message. Linear Mail already does exactly that via nodemailer in `sendViaSmtp()`. **Use the provider's SMTP relay mode, not its REST API**, so no send-path code changes. Inbound mail is unaffected: Cloudflare Email Routing still forwards it into Gmail; Gmail storage is not going away. Outbound copies remain local `SentMessage` + BCC-self.

**Current public free tiers (measured by web search 2026-12-01; verify again at signup):**

| | OCI Email Delivery | Resend | SMTP2GO |
|---|---|---|---|
| Free quota | **3,000/mo** Always Free (Oracle docs), 100/day typical; free-trial accounts 200 per rolling 24h and ≤10/min. Public sources conflict on the exact daily cap — verify at setup | ~3,000/mo, 100/day | ~1,000/mo, 200/day (25/hr until domain verified) |
| SMTP relay | Yes — STARTTLS on `587`, region host `smtp.us-ashburn-1.oraclecloud.com` | Yes | Yes |
| Cost | $0 (Always Free) | $0 | $0 |
| Domain/sender setup | **Per-address approved sender** + SPF TXT + DKIM CNAME; approvals are region-specific. Oracle's own blog: free tier up to **2,000 approved senders**, enterprise 10,000 — the "10" is a **per-minute rate limit**, not an address cap | 3 verified domains | up to 5 sender domains |
| Caveat | More setup (IAM, approved senders, OCI-generated SMTP credential, region host); free-tier limits in public sources conflict | **Retired by owner decision** (plan `:156`, spam placement at this volume) — choosing it again is a fresh decision | Lower quota; 25/hr until verification |

**Recommendation (SUPERSEDED 2026-12-01 by fresh owner decision below): Resend first, OCI fallback.** The owner has now chosen **Resend as the default for our two domains**, with OCI Email Delivery as the fallback if Resend does not work — explicitly overriding the earlier retirement decision (plan `:156`). Rationale: OCI is extra setup for both Linear Mail and Console; the earlier Resend problem may have been a settings/authentication issue, so retry with proper domain verification + SPF/DKIM before treating it as a deliverability failure. **Brevo stays retired.** Resend SMTP (measured from Resend's own docs): `smtp.resend.com:465`, implicit TLS, username literally `resend`, password = API key (`re_...`); free tier 3 verified domains (we need 2) and ~3,000/mo. Port 465 is reachable from the estate (25 is blocked). OCI remains the documented fallback: `smtp.us-ashburn-1.oraclecloud.com:587` STARTTLS, exact host to be confirmed in OCI Console → Configuration. Workspace Base (₹99/user/mo) remains the paid fallback in plan Phase 3. **No signup, DNS or MX change by the assistant.** The Settings provider dropdown now has both **Resend** and **OCI Email Delivery (Ashburn)** presets.

**Owner's fresh decision (2026-12-01, recorded, not executed):** use **Resend by default even for us**; keep **OCI as our fallback**; tenants bring their own Resend (or chosen) account. Do not re-litigate this — the earlier retirement is overridden for Resend only. **Superseded as the default 2026-12-04 by §4J and authoritative plan §6A (Amazon SES); retained as the 2026-12-01 decision record.**

**Exact steps once the owner chooses a provider:**
1. **Resend path (default):** owner signs up, verifies `nanoliss.com` and `linearventures.in`, creates an API key, and obtains Resend's SPF/DKIM DNS records. Publish them in Cloudflare — **owner-controlled DNS change**, present exact records, do not execute. No MX change. If Resend fails the controlled test, use the **OCI fallback**: configure Email Delivery in `us-ashburn-1`, approve the 7 sender addresses, obtain SPF TXT (`v=spf1 include:rp.oracleemaildelivery.com ~all`) and DKIM CNAME, publish those instead. SMTP2GO is a last-resort fallback (1,000/mo).
2. Add a new SMTP credential in Settings → From identities & SMTP: pick the **Resend** preset (`smtp.resend.com:465`, TLS on), username `resend`, password = Resend API key. Secret is AES-256-GCM encrypted, never displayed. For OCI, pick **OCI Email Delivery (Ashburn)** (`smtp.us-ashburn-1.oraclecloud.com:587`, TLS unchecked → STARTTLS).
3. **Code gap:** there is currently no alias-edit control — only Add. Either (a) delete and re-add each of the 7 aliases against the new credential, or (b) build an edit/re-link control first (preferred; small change to `app/api/gmail/alias/route.js` + Settings UI). Leave `nanoliss.in@gmail.com` as `GMAIL_HOSTED` on the Gmail API.
4. Controlled send from `support@linearventures.in` to an owner-controlled address; assert the `From:` header is exactly `Linear Ventures Support <support@linearventures.in>`, that a `SentMessage` row appears in SMTP Sent, and that the BCC copy lands in Gmail.
5. Update `REVIEW.md`, `AGENTS.md` and the authoritative plan with the new truth; revoke the old Gmail SMTP credential once the new path is proven.

**Tenant direction (2026-12-01, research only — not an approval):** **Resend is the recommended default for tenants** (their own account, their own verified domain), with OCI/other relays allowed but not mandated. Our Resend account is separate from tenant accounts — the free quota is per account and DNS ownership/blast radius stay with the tenant. Resend verifies a domain once and permits any address on it, so a tenant's 3-5 aliases on one domain need only one verified domain. Note the earlier "OCI only allows 10 addresses" concern was a misreading — Oracle documents 2,000 approved senders on free and 10 **emails/min** as a rate limit; OCI is now our fallback only.

**Embed plan interaction:** the Console-embed work in `LINEAR-MAIL-EMBED-PROMPT.md` is still worth doing — auth bridge, `?embed=1` layout, tenant isolation and `frame-ancestors` are independent of which SMTP server sends mail. What changes is the note at `:31` ("Send As works now, tested — do not redesign it"): that referred to the *current* Gmail-backed behaviour. The embed capability survives as relay-based custom `From:`. **Hard dependency:** Linear Mail currently has one user's `Account`/`Alias`/`SmtpCredential` set — no tenant scoping. Before any tenant can bring their own relay credential, `LINEAR-MAIL-EMBED-PROMPT.md` §5 tenant isolation must be built (scope every model by tenant, test the negative case). Until then, read-only embed + owner-controlled sends is the only safe phase. Inbound stays Cloudflare Email Routing → the tenant's Gmail; Linear Mail reads via the tenant's connected Google account.

---

## 4F. Linear Console SMTP exposure (2026-12-01, read-only audit)

**Question answered:** does the Console also need an SMTP change? **Yes, on the same custom-`From:` risk, but on a separate code path and not necessarily the same timing.** No Console code or config was changed.

**Measured facts:**
- `linear-console/src/lib/mailer.ts:149-171` is nodemailer with `from: ${fromName} <${fromEmail}>` at `:164`. The per-send override `params.from?.email` (`:161`) means a tenant can send as `hello@<tenant-domain>` even when the SMTP auth identity is a Gmail address — the exact custom-`From:` pattern Google is removing for Send-as. The file's own comment at `:36-38` already notes Gmail-style providers may require a registered "send as" alias.
- `getSmtpSettings()` (`:42-77`) reads a per-tenant encrypted bundle from `client_integrations` (`host`, `port`, `secure`, `accountIdentifier` as user, `pass`, default `fromEmail`). `getPlatformSmtp()` (`:89-102`) uses env `PLATFORM_SMTP_HOST/PORT/SECURE/USER/PASS/FROM`, default port 587.
- Authoritative plan §2 (`:29-37`) measured 4 `client_integrations` SMTP rows: `gobblebypixie.com` (Workspace mailbox — unaffected), `nanoliss.com` (`nanoliss.in@gmail.com`), `theclosetstory.com` (`theclosetstory.in@gmail.com`), `sohinirohra.com` (`sohinirohra1@gmail.com`). Three tenants have no row and use the platform fallback (`smtp.gmail.com`, port 587).
- Third-party SMTP client access is **not** being removed; the open question is whether Gmail honours a custom `From:` after January. Plan `:45` already flags this for Console, and §8 (`:187-195`) defines Phase 4: only if Phase 1 shows a problem, back up the affected row (never print the secret), point tenants and the platform fallback at the chosen provider, then controlled test + header check. No `mailer.ts` code change is required — the credentials are data in `client_integrations` and env.

**Plan after the 2026-12-01 decision:** **Resend is now the default for our two domains**, with OCI as our fallback. OCI's extra setup (IAM, approved senders, region host) is no longer on the critical path for us; if Resend is switched to, our Resend credential would also serve the Console platform fallback (`PLATFORM_SMTP_*`) — kept separate from tenant rows. Tenants bring **their own** Resend (or chosen) account, verified domain, and credential; that credential is stored encrypted in Console's `client_integrations` for nodemailer and in Linear Mail's `SmtpCredential` for embedded custom `From:`. The three consumer-Gmail tenant rows move to tenant-supplied credentials; `gobblebypixie.com` stays on Workspace. This is **Phase 4 work in a separate repo**, requiring its own owner approval and its docs (`linear-console/AGENTS.md`, `CLAUDE.md`, `RUNBOOK.md`, `APP_STRUCTURE.md`) updated in the same session. `PLATFORM_SMTP_PASS` was rotated 2026-09-27 and is owner-managed; never print it. Outbound 25 is blocked on all estate boxes, so port 587 submission is the relevant path; direct-to-MX is not. **Blocking dependency:** Linear Mail has no tenant isolation yet (embed plan §5) — tenant-owned credentials cannot be onboarded until every model is scoped by tenant and the negative case is tested. **Superseded as the default 2026-12-04 by §4J / plan §6A (Amazon SES); this paragraph records the 2026-12-01 Resend/OCI decision.**

**Not done:** no Console file, env, DNS, credential, or send was touched. No provider chosen; no approvals.

---

## 4G. Self-host cutover executed 2026-12-01 (owner authorised while asleep)

**Measured / done:**
- Ashburn `linear-mail` container built from commit `1a5da34`+ (standalone Next build, no `db push` in Docker build), running healthy on `immich_default`, `/api/health` 200 from the box.
- Dedicated DB `linear_mail` / role `linear_mail_app` created in `pg-mirror`; both migrations applied (`init`, then fail-closed RLS with FORCE + policy for all non-superusers). Default tenant row inserted.
- Caddy vhost `mail.linearventures.in` added (backup-first, `caddy validate` + `reload`), without `sec-headers` so the app's CSP `frame-ancestors` allowlist is not overwritten. ACME cert issued after the DNS cutover; external HTTPS works (verified in the owner's Edge profile: `/api/health` returns JSON 200).
- Cloudflare A record `mail.linearventures.in` repointed from the Vercel CNAME to `129.80.106.58` (non-proxied). Old CNAME content saved locally for rollback (not printed).
- `linear-cloud` registered `linear-mail` on the service deploy path (`SERVICE_DEPLOYABLE` + `services.conf`); 284 tests pass; pushed as `5c50ee1`.
- Box crontab entry added for the daily `/api/cron` call with the box-only `CRON_SECRET` (value never printed).

**Resolved since (measured 2026-12-01):** Google OAuth sign-in now works — correct **web** OAuth client in `quantum-talent-498109-q8`, redirect `https://mail.linearventures.in/api/auth/callback/google`, **new client secret added**; verified signed in, inbox + send + no console errors. **Vercel Git integration disconnected**; DNS moved off Vercel. **Off Vercel for hosting + deploy + DNS; Vercel project still exists but is inert.**
**Blockers / not done (measured):**
1. **Embed UI built; Console side not implemented.** Tenant-isolation backend, RLS, embed token, origin allowlist, `POST /api/embed/handshake`, **`/embed` route + `?embed=1` layout (hide sidebar, no nested scroll), postMessage contract (`token`/`theme`/`tenant`/`close` ↔ `ready`/height/`navigation`/`send result`/`error`, origin-validated both ways, `x-lm-embed-session` fetch patch), impersonation read-only, `frame-ancestors`. `/embed` verified `200`. Console iframe page + token minting in the separate repo are NOT built. Three open owner decisions (pilot tenant, impersonation policy, panel location) gate it.
2. **Linear Cloud service path VERIFIED 2026-12-01.** `linear-mail` registered (services.conf `linear-mail|app|linear-mail|/home/ubuntu/linear-mail`, SERVICE_DEPLOYABLE, Cloud DB project/source/repo); `nitesh28688/gmail-organizer` added to the GitHub App; `project_sources.installation_id`/`github_repositories.installation_id` = `164696335`. Push→webhook→`auto:deploy`→agent claim→`service-deploy.sh`→receipt `live`, `/api/health` 200 after. **Initial wiring blockers found+fixed:** empty `installation_id`, wrong compose-service name (`app`, not `linear-mail`). Cloud itself must be unlocked with password + Microsoft Authenticator to edit via UI (we wrote Cloud DB rows directly).
3. **Pub/Sub partially wired 2026-12-01.** `PUBSUB_TOPIC_NAME=projects/quantum-talent-498109-q8/topics/gmail-push` set on box; `gmail-push` topic existed; created push subscription `projects/quantum-talent-498109-q8/subscriptions/gmail-linear-mail` → `https://mail.linearventures.in/api/gmail/push`. **Not fully working:** `POST /api/gmail/ping` verifies `x-pubsub-secret` header == box `PUBSUB_WEBHOOK_SECRET` (fail-closed, `401` tested); this GCP UI offers no custom-header field and we will not print the secret. Need `PushConfig.attributes['x-pubsub-secret']` = box `PUBSUB_WEBHOOK_SECRET` (set via `gcloud pubsub subscriptions update` / API by a human). Gmail `watch` renewal depends on Gmail quota; **`/api/gmail/ping` history remains the active new-mail fallback.**
4. **Fresh self-host DB empty; no old data migrated** (owner said not needed; SMTP Sent had only test messages). Box `SMTP_CREDENTIAL_KEY` is newly generated; any future `SmtpCredential` migration needs the original key. Old Google client secret still enabled; app verification/CASA pending.
5. Hygiene: rotate any secrets that ever appeared in tool output earlier; disconnect/delete Vercel project if desired. No value is reproduced here.

---

## 4H. Linear Cloud deploy conflict incident 2026-12-01 (resolved)

A manual `docker compose up --force-recreate` while a Linear Cloud service deploy was in flight caused `Conflict: container name ... already in use`; Linear Cloud reported **Deploy failed** and its automatic rollback could not retag the previous image (`No such image`). **Resolved:** removed conflicting containers, one `linear-mail` container `Up (healthy)`, `linear-mail:latest`, `/api/health` + `/embed` 200; Linear Cloud next run **reported live**. **Lesson (measured):** don't manually `docker compose up/build` a service while Linear Cloud is auto-deploying it; let Cloud own it. Not a code regression.

---

## 4I. Multi-tenant user-scoped RLS, concurrency & readiness pass (2026-12-01)

- **Concurrency-safe tenant/user scoping (`lib/tenant.js`):** removed `setGlobalCtx`, `globalThis[Symbol.for("linear-mail.tenant-context")]` fallback, and `enterTenant`/`storage.enterWith` (which lost context across `await` boundaries). `getTenantSession()` always re-resolves NextAuth or `x-lm-embed-session` fresh; every authenticated API route runs inside `withTenantSession`/`runWithTenant` (`AsyncLocalStorage.run`), sharing only the `AsyncLocalStorage` mechanism across server chunks. Fixed `scopeQueryArgs` case mismatch (`prop` on `PrismaClient` is camelCase), enforced `AND` intersection with `(tenantId, userId)` (`id` on `User`), blocked `Tenant`/`VerificationToken` and `$`-methods on `tenantPrisma`, and split `systemPrisma` onto an explicit `lm_system` role (`SET LOCAL ROLE lm_system`, `NOBYPASSRLS`, `WITH INHERIT FALSE`).
- **Impersonation read-only boundary (`lib/gmail.js`, routes):** wired `readOnlyGmail` in `getGmailClient()` and `assertWritableRequest()` in `sendEmail()` and all Gmail mutation routes, returning `403` (`isReadOnlyError`) on writes while impersonating.
- **Per-user tenant + user-scoped RLS + indexes (`20261201030000_user_tenant_rls_indexes`):** created `lm_system` (`NOLOGIN`, `NOBYPASSRLS`), replaced global `User.email @unique` with `@@unique([tenantId, email])` + `User_email_idx` (and scoped standalone `getUserByEmail` in NextAuth adapter), migrated existing standalone owners into per-user `Tenant` rows (`tenant_u_<id>`), updated RLS policies to check both `app.current_tenant_id` and `app.current_user_id` (`FORCE ROW LEVEL SECURITY`) plus `VerificationToken` (`lm_system`-only), and added composite RLS/query indexes verified with `EXPLAIN (ANALYZE, BUFFERS)`.
- **Embed CSP & verification readiness:** `next.config.mjs` and `app/embed/EmbedClient.js` now share `EMBED_PARENT_ORIGINS` from `lib/embed-origins.mjs`; removed `-Content-Security-Policy` from Caddy's `mail.linearventures.in` block so `Content-Security-Policy` (`frame-ancestors`) is emitted live; updated `/privacy` to match `openid email profile gmail.modify` (removing stale `gmail.settings.*`) and added `/terms`.
- **Backups:** added `/home/ubuntu/pg/linear_mail_backup.sh` (`15 4,16 * * *` cron → R2 `lv-db-backups/linear-mail/` + Mumbai `/home/ubuntu/backups/linear-mail-db/`) and verified restore drill into a throwaway PG database (`BACKUPS.md` Row 17).
- **Still open / owner-gated:** `linearventures.in@gmail.com` still lacks `gmail.modify` (needs OAuth re-grant); Google OAuth app verification + demo video + CASA pending; GCP Pub/Sub `PushConfig.attributes['x-pubsub-secret']` must be set by owner via `gcloud`/API; secret rotation/history cleanup owner-gated; Console embed integration (3 decisions: pilot tenant, impersonation policy, panel location) not started; Resend signup/DNS/controlled send owner-gated.

---

## 4J. Amazon SES outbound relay decision (2026-12-04 — recorded, not executed)

**Decision (fresh owner decision, supersedes the 2026-12-01 Resend-default / OCI-fallback decision as the default):** one central **AWS SES account on à la carte pricing**, owned and keyed by us, is the outbound relay for 1:1 "Send As" replies in Linear Mail and newsletters/transactional mail in Linear Console. Inbound/storage stays Cloudflare Email Routing → tenant Gmail (`gmail.modify`, 15 GB shared free storage). **Full architecture, pricing evidence, provisioning order and gates live in the authoritative plan §6A — this section is the decision record and evidence trail, not a second source of mail policy.**

**Measured evidence (AWS docs/pricing fetched 2026-12-04):**
- À la carte **$0.10/1,000** outbound vs Essentials (new-account default since 2026-07-21) **$0.16/1,000** — 37.5% saving; plan is per account × region. SES Tenants **$0.005/mo/tenant + $0.005/1,000 tenant emails**. No standing free tier on the current pricing page.
- AWS tenant docs confirm SMTP sends identify the tenant with `X-SES-TENANT`; the config set is selected with `X-SES-CONFIGURATION-SET` (AWS event-publishing doc). Tenants isolate reputation metrics/findings and can be paused individually.
- Tenant-level suppression is **opt-in**: default scope is `ACCOUNT`; set `SuppressionScope=TENANT` with `SuppressedReasons=["BOUNCE","COMPLAINT"]`. Sends fail unless the tenant has both a verified identity and a config set associated. Basic per-tenant CloudWatch `Sends`/`Bounces`/`Complaints` are included; VDM is an à-la-carte add-on. Account-level reputation still aggregates — AWS warns combined sending can put the whole account at risk.
- SES recipient cap 50/message and per-recipient billing; Custom MAIL FROM is 2 records (MX + SPF TXT) and is for SPF alignment (DKIM alignment already covers DMARC `p=reject`).

**Researcher's corrections folded into §6A:** suppression scope is not default; a header alone fails without resource associations; shared account reputation remains; meter via CloudWatch/SNS rather than VDM; plan selection and tenants are region-scoped.

**Onboarding order:** config set with SNS destinations → SES tenant with `SuppressionScope=TENANT` → verify domain and associate identity + config set → inject both headers on every SMTP send. Tenant's only DNS work is 3 Easy DKIM CNAMEs in Cloudflare (plus optional 2 Custom MAIL FROM records); we hold one platform-level SMTP credential in box `.env`, outside tenant RLS tables; no tenant AWS account and no cross-account authorization.

**Code impact (not implemented):** small platform-credential branch + dual-header injection in `sendViaSmtp`; alias edit/re-link control still required; Gmail-hosted primary stays on the Gmail API. Console (separate repo) needs `PLATFORM_SMTP_*` + SNS webhook and its own approval/docs.

**Status:** decision recorded 2026-12-04; **code-complete flag-off 2026-12-05** — `lib/ses-smtp.js` (env-gated platform config, name sanitisation, Gmail-address guard, MIME header injection), `sendViaSmtp()` platform branch (credential-backed aliases byte-for-byte on the old path; credential-less SMTP aliases use SES only when `SES_SMTP_HOST/USER/PASS` are set, injecting `X-SES-TENANT` + `X-SES-CONFIGURATION-SET`), `PATCH /api/gmail/alias` re-link + Settings UI (add-form SES option, per-alias "Send via…" control, `via: SES_PLATFORM` + `sesPlatformConfigured` in the alias API), and `tests/ses-smtp.test.mjs`. Measured 2026-12-05: `npm test` 30/30, `npm run lint` 0 errors / 6 warnings, `npx next build` passes (with `NEXTAUTH_URL` set locally). **Console side (separate repo) implemented flag-off the same day:** linear-console `PLATFORM_SES_*` platform lane + `PLATFORM_SES_CLIENT_IDS` tenant switch, SES headers/From gate in its mailer, SNS webhook `POST /api/webhooks/ses` (notification_log, migration 0150), and embed token mint `POST /api/admin/mail-embed/token`; the live embed itself is recorded in §4K (connect flow) and §4L (sidebar). **Still not done / gated:** no AWS signup, à la carte switch, DNS/CNAME edit, credential provisioning, alias re-link on live data, controlled send, or Console change. Google `gmail.modify` verification remains pending independently.

---

## 4K. Embed "Connect your Gmail" flow (2026-12-05 — code-complete, one owner step pending)

**Measured problem:** the Console embed handshake derived a tenant/user with **zero** linked Google `Account` rows, so the panel showed an empty inbox plus the generic "We couldn't refresh this inbox" banner with no way to connect a mailbox (`getGmailClient` throws "User has no Google account linked"). A standalone Linear Mail sign-in cannot fix it: embed fetches carry `x-lm-embed-session` and `getTenantSession` resolves the embed context first.

**Built (this repo only):**
- **Empty state (`app/inbox/InboxClient.js`):** `accountsLoaded` is set only by a *successful* `/api/gmail/accounts` fetch. Loaded-and-empty renders a "Connect your Gmail" panel instead of the list; `fetchInbox` stands down in that state, so the misleading refresh banner and its retry loop never fire for it. Failed/absent accounts fetches never show the panel.
- **Start (`POST /api/embed/connect/start`):** valid embed session only (`source === "embed"` enforced) and non-impersonating (`assertWritableRequest`); mints a kind-tagged HMAC link state (`lm-embed-connect`, ≤10 min, single-use nonce, `lib/embed-token.js`) carrying tenantId/userId/email and returns the Google authorization URL built by `lib/embed-connect.js` — same client env and scopes as the standalone provider (`gmail.modify` baseline; send-as scopes unless `GMAIL_SENDAS_SCOPES=false`), `access_type=offline` + `prompt=consent` so a refresh token is issued.
- **Callback (`GET /api/embed/connect/callback`):** verifies signature/expiry, consumes the nonce before exchanging the code (googleapis `OAuth2.getToken` + `oauth2.userinfo`), then upserts the `Account` row (`provider_account_id` = Google `sub`) for the derived user via the existing `googleAccountUpdateData` persistence shape. A Gmail already linked to a *different* user is not stolen — the popup shows "This Gmail is connected to another Linear Mail account". Success postMessages the opener `{source:"linear-mail", type:"connected"}` (same-origin) and closes; `EmbedClient` validates origin + opener source and reloads the frame so accounts refetch. Codes/tokens are never logged (fixed error label only).
- **Popup:** opened synchronously from the button click (blank popup via EmbedClient's `openConnectPopup`, navigated to the Google URL after the start POST); if blocked, the frame itself navigates to the connect URL as fallback.

**Limits / owner step still required:**
1. **Google Cloud Console:** register `https://mail.linearventures.in/api/embed/connect/callback` as an authorized redirect URI on the existing OAuth web client. Until then Google rejects the connect with `redirect_uri_mismatch`. (Config step for the owner — not done by code.)
2. Link-state nonces use the in-process Map in `lib/embed-token.js` (same as the handshake): fine for the single-instance pilot, needs a shared store before scaling out.
3. **Not live-verified end-to-end:** a real Google sign-in requires the owner's Google credentials and was deliberately not attempted. Verified instead by unit/source-pin tests (`tests/embed-connect.test.mjs`, 11 tests) plus local gates measured 2026-12-05: `npm test` **48/48 pass**, `npm run lint` **0 errors / 6 warnings** (unchanged baseline), `NEXTAUTH_URL=https://mail.linearventures.in npx next build` **passes** with `/api/embed/connect/start` + `/api/embed/connect/callback` as dynamic routes.

---

## 4L. Embed folder/sidebar navigation restored (2026-12-05)

**Measured problem (owner screenshot, live):** the embedded mail panel had no sidebar at all — only the message list + reader showed, so Sent / Trash / Spam / Starred / SMTP Sent and the filtered inboxes (Categories `Organizer/*`, domain subspaces) were unreachable inside the iframe. Root cause is composition, not styling: the standalone sidebar is rendered by `app/inbox/layout.js` around `<InboxClient/>`, while `app/embed/EmbedClient.js` rendered `<InboxClient/>` bare; `SidebarClient` additionally returned `null` and skipped all its fetches when `?embed=1`, and its space links were hardcoded to `/inbox?...` (which would navigate the frame out of the embed session — standalone `/inbox` requires a NextAuth session and redirects).

**Fix (minimal reuse, no forked navigation):**
- `app/embed/EmbedClient.js`: after the handshake (`ready`), renders the standalone composition — `<SidebarClient embedMode/>` + `<main><InboxClient openConnectPopup/></main>` in a flex row under the existing `100dvh` + overscroll-containment shell. Mounting only post-handshake means the sidebar's first fetches already carry `x-lm-embed-session` via the patched fetch. Handshake/two-ready flow, connect-popup reload, height messages and scroll containment are unchanged.
- `app/inbox/SidebarClient.js`: new optional `embedMode` prop. In the embed frame it fetches accounts/spaces/contacts/counts normally (all four routes resolve through `withTenantSession`, which accepts the embed header — **no server endpoint changed**), builds space/account URLs from `usePathname()` (`/embed?space=…&account=…`, `labelId` preserved) so selecting a space drives `InboxClient`'s existing `useSearchParams` state exactly as standalone, closes the mobile drawer on navigate (`toggleSidebar` + `.mobile-drawer` unchanged), and hides standalone-only chrome that needs a NextAuth session (brand/theme header — the parent owns embed theme via postMessage — add-account, disconnect, sign-out, settings) plus Compose in the zero-accounts embed state so the §4K connect panel stays primary. The legacy standalone `?embed=1` hide behavior and the standalone layout (no `embedMode` passed) are unchanged.
- Impersonation read-only is preserved server-side (`tenantPrisma` write block, `readOnlyGmail`, disconnect route 403) and now also by construction in the embed (no write actions in the sidebar rail).

**Verification (measured 2026-12-05):** `node --test tests/*.test.mjs` **56/56 pass** (8 new pins in `tests/embed-sidebar.test.mjs`: embed composition + post-handshake mount, no self-hide/fetch-skip in embed frame, pathname-relative space/account wiring, mobile drawer event, connect empty-state guard, standalone-only actions hidden + disconnect 403 pin, all four sidebar endpoints embed-session compatible, standalone layout unchanged); `npm run lint` **0 errors / 6 warnings** (unchanged baseline); `NEXTAUTH_URL=https://mail.linearventures.in npx next build` **passes** (`/embed` dynamic route present).

**Limits:** not click-verified end-to-end — that needs a live Console iframe with a real embed token + mailbox (token minting lives in the Console repo), which this session did not have credentials to exercise. Verified by source/behavior pins + build; the deploy bundle was curled post-push for sidebar markers (see session report). Selecting a space/account in the embed is a Next soft navigation on `/embed`, so `EmbedClient` state (handshake session, patched fetch) is preserved by construction; a hard frame reload re-runs the parent handshake as before.

---

## 5. Decisions still needed from the owner

1. ~~SMTP provider for third-party aliases~~ **Decided 2026-12-04: Amazon SES (§4J / authoritative plan §6A); §4E/§4F are history.** Remaining: which account+alias pairs move to it, and the execution go in item 6.
2. Live account/alias inventory in the deployed instance — cannot be derived locally (local DB URL is unusable); the four CLI scripts are not a proven complete population.
3. Where the SMTP encryption key lives and who owns rotation (location only, never in chat).
4. Sent-folder behaviour for SMTP aliases (no Gmail Sent copy vs BCC-self vs IMAP APPEND) and draft storage for those identities.
5. Confirmation before rewriting git history for C1 and before any MX/DNS change.
6. **SES execution go (§4J / plan §6A):** AWS signup + à la carte plan selection, platform credential location, per-tenant config set/DKIM CNAME rollout, live alias re-link, and Console `PLATFORM_SMTP_*`/SNS webhook. Code is complete flag-off in Linear Mail (2026-12-05); provisioning and the flip remain gated — nothing above has been executed.
