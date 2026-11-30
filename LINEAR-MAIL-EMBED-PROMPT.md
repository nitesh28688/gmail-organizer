# Prompt for a new session in `C:\Users\mulch\Downloads\Projects\gmail-organizer-web`

Copy this whole file as the first message of the new Linear Mail session. It is self-contained: it states what already exists, what to build, the owner gates, and how to prove it. It assumes no memory of earlier sessions.

---

## 0. Read these first (do not guess)

1. `REVIEW.md` in this repo — the authoritative point-in-time review (2026-11-30) and the implementation-status log. It is evidence for this work, **not** a second source of mail policy.
2. `DESIGN.md` — the design-system contract (tokens, primitives, dark-mode, accessibility, responsive, icons, fonts).
3. `AGENTS.md` / `CLAUDE.md` in this repo — note the "This is NOT the Next.js you know" block: read the relevant guide in `node_modules/next/dist/docs/` before writing framework code.
4. `README.md` — secrets/configuration and From-identity/SMTP sections.
5. `prisma/schema.prisma`, `lib/gmail.js`, `lib/smtp-crypto.js`, `app/api/gmail/send/route.js`, `app/api/gmail/alias/route.js`, `app/api/settings/smtp/route.js`, `app/api/cron/route.js`, `app/api/auth/[...nextauth]/route.js`.
6. `C:\Users\mulch\Downloads\Projects\GMAIL-SEND-AS-2027-MIGRATION-PLAN.md` — the owner's mail decision document. **The implementation below must not contradict it.**

**Never print, echo, or write to chat any secret, token, app password, or encryption key.** Refer to secrets by location/role only. The owner's secrets reference is `C:\Users\mulch\Downloads\Projects\VaultWarden\PROJECT_SECRETS_REFERENCE.md` (location only — do not open it in a response).

---

## 1. What exists today (measured / code-verified)

### Repo and stack
- Path: `C:\Users\mulch\Downloads\Projects\gmail-organizer-web`; package name `linear-mail`, version `0.1.0`.
- Next 16.2.9 (Turbopack), React 19.2.4, next-auth 4.24.14, Prisma 6.19.3, `googleapis`, `nodemailer`, `@google/generative-ai`, TipTap, Playwright. Local Node v24.15.0.
- Git HEAD at inspection: `99c0d7a` (`Record readable-mail verification and production fix`). **One uncommitted change** in `app/inbox/InboxClient.js` (readable-mail CSS selector list). Do not overwrite it — commit it or preserve it deliberately.
- `prisma/dev.db` is no longer tracked; `.gitignore` covers `*.db` and `*.db-journal`. Git-history rewrite for the old token-shaped data remains an **owner decision — do not do it**.
- Scripts: `dev`, `build` = `npx prisma generate && npx prisma db push && next build`, `start`, `lint` = `eslint`, `test` = `node --test tests/*.test.mjs`, `test:e2e` = `playwright test`.
- Measured gates before this work: `npm test` 7/7, `npm run lint` 0 errors / 9 warnings, `npx next build` passes (~49 pages). Every change must keep these green.

### Mail path — working, freeze it
- **Owner confirmed: Send As works now, tested.** Do not redesign it. Add regression tests instead.
- `Alias` is the source of truth. `type` is `GMAIL_HOSTED` or `SMTP`; `SmtpCredential` stores `secretCiphertext` encrypted AES-256-GCM via `lib/smtp-crypto.js` with a base64 32-byte `SMTP_CREDENTIAL_KEY`.
- `lib/gmail.js:660 resolveIdentity()` resolves From **server-side** from `(userId, accountId, aliasId, active)` — no caller-supplied From. `type === "SMTP"` routes to `sendViaSmtp()` (nodemailer, bounded timeouts, BCC-self for a real Sent copy, `SentMessage` row). Everything else uses Gmail API `users.messages.send`.
- `app/api/gmail/send/route.js` rejects any payload containing `from`, rate-limits 20/min, appends a tracking pixel.
- `app/api/settings/smtp/route.js` manages credentials (GET/POST/DELETE, owner-checked); secrets are never returned (`publicCredential()`).
- `app/api/gmail/alias/route.js` carries `aliasId`, imports Gmail send-as aliases once, and supports `type: "SMTP"` + `smtpCredentialId`.
- Local `SMTP Sent` space reads `GET /api/sent`; Console's own back-in-stock mail is a **different path** (`linear-console/src/lib/mailer.ts`) and does not appear there — that is by design.
- DB-backed rate limiting (`lib/rateLimit.js`, `RateLimitCounter`), guarded AI prompts (`app/api/ai/_shared.js`), virtualized list and ⌘K palette are already shipped.

### Deployment / external state
- Currently deployed on **Vercel**, project `gmail-organizer`, public URL `https://mail.linearventures.in`. Vercel deployment protection (`vercel_authentication`) is on — this is the blocker for embedding.
- Vercel env already contains: `CRON_SECRET`, `PUBSUB_WEBHOOK_SECRET`, `SMTP_CREDENTIAL_KEY`, `APP_URL`, `GMAIL_SENDAS_SCOPES=false` (set via stdin, never printed). Git env files contain key **names** only in this document: `DATABASE_URL`, `POSTGRES_URL`, `PRISMA_DATABASE_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL`, `GEMINI_API_KEY`, `PUBSUB_TOPIC_NAME`, plus Vercel-injected vars.
- `vercel.json` defines one cron: `0 0 * * *` → `GET /api/cron`. The route is fail-closed (SHA-256 + `timingSafeEqual` against `Bearer $CRON_SECRET`), uses an atomic `PENDING → IN_PROGRESS` claim so retries cannot double-send, and renews Gmail watches when `PUBSUB_TOPIC_NAME` is set.
- Google Pub/Sub push hits `POST /api/gmail/push` (secret-verified) for new-mail detection. **Self-hosting must preserve or rewire this path or new-mail detection breaks.**
- Google OAuth app (project `quantum-talent-498109-q8`) verification was submitted 2026-11-30 and is under review (4–6 weeks); the "unverified app" warning persists until approval. `GMAIL_SENDAS_SCOPES=false` keeps new sign-ins to `gmail.modify` only. Do not re-add settings scopes unless a real need is proven.
- Live connected accounts in the owner's profile: `nanoliss.in@gmail.com` (signed in) and `shool007@gmail.com` (linked mailbox). Eight identities were imported from Send-as (primary + 7 domain aliases). Do not assume the four `cli/auth*.js` scripts are the complete population.

### Host decision — already made
- **Self-host on Ashburn (`immich-arm`).** Measured: `aarch64`, 2 CPUs, 11 Gi RAM with **6.5 Gi available**, 20+ containers including `linear-console`, `pg-mirror`, `caddy`, `linear-cloud`; Caddy already serves `console.linearventures.in` and every `admin.<tenant>` domain.
- **Mumbai rejected**: `x86_64`, **956 Mi total / 357 Mi available RAM**, only 3 Caddy hosts (`vault`, `tv`, `tv-in`), role is secrets/VPN/archives/standby. Do not put the primary app there.
- SSH (key-only, user always `ubuntu`): `ssh -i "C:\Users\mulch\Downloads\Projects\VaultWarden\ssh-key-2026-06-14.key" ubuntu@129.80.106.58`. Keep sessions short and read-only unless the task says otherwise.

---

## 1A. Access and paths reference (exact — copy/paste, never guess)

### Local repositories
- **Linear Mail:** `C:\Users\mulch\Downloads\Projects\gmail-organizer-web` — origin `git@github-nanoliss:nitesh28688/gmail-organizer.git`, branch `main`.
- **Linear Console:** `C:\Users\mulch\Downloads\Projects\linear-console` (embed-side changes only).
- **Linear Cloud:** `C:\Users\mulch\Downloads\Projects\linear-cloud` — this is where `src/routes/github.js`, `deployer/services.conf`, `deployer/service-deploy.sh`, `deployer/box-scripts/run-agent.sh`, and `tests/auto-deploy-agent.test.mjs` live. Do not look for them in the Mail repo.
- `linear-ventures` (BOS) and `linearventure.in` are also in the Projects tree but are **not** part of this work unless a BOS bridge is needed.

### SSH (key-only; user is always `ubuntu`)
- **Ashburn primary:** `ssh -i "C:\Users\mulch\Downloads\Projects\VaultWarden\ssh-key-2026-06-14.key" ubuntu@129.80.106.58`
- **Ashburn via Mumbai jump** (use if direct SSH times out): `ssh -i "C:\Users\mulch\Downloads\Projects\VaultWarden\ssh-key-2026-06-14.key" -J ubuntu@161.118.191.91 ubuntu@129.80.106.58`
- **Mumbai:** `ssh -i "C:\Users\mulch\Downloads\Projects\VaultWarden\ssh-key-2026-06-14.key" ubuntu@161.118.191.91` — rejected as primary host (956 Mi RAM). Read-only checks only.
- Never guess a username (`root`/`opc`/`admin` fail; three failures ban the source IP for an hour). Keep sessions short and read-only unless the task says otherwise.
- **Run deploys as `ubuntu`, never root** — a root-owned deploy lock once killed push deploys silently.

### Box paths (Ashburn)
- **Linear Mail planned:** checkout `/home/ubuntu/linear-mail`; env `/home/ubuntu/linear-mail/.env` (mode 600); compose `/home/ubuntu/linear-mail/docker-compose.yml`; service + container both `linear-mail`.
- **Caddy:** `/home/ubuntu/caddy/Caddyfile` — back up first, `caddy validate`, `caddy reload`, then probe HTTPS 200 from an external host.
- **Console checkout (reference only):** `/home/ubuntu/linear-console`. Its `.env` holds Console/operator secrets — do not reuse it for Linear Mail.
- **Cloud deployer:** `/home/ubuntu/linear-cloud/deployer/service-deploy.sh` (executor), `.../deployer/box-scripts/run-agent.sh` (agent), deploy log `/tmp/agent-deploy-linear-mail.log`.
- **Postgres:** `pg-mirror` container, `127.0.0.1:15432` on the box; the Mail container reaches it over the Docker network (`pg-mirror:5432`, self-signed cert — `sslmode=no-verify`, the Console pattern). From the dev PC use an SSH tunnel: `ssh -L 15432:127.0.0.1:15432 ...`. Console's DB is `neondb`; create a **separate** database for `linear-mail`.

### Secrets (location and key names only — never values)
- SSH key: `C:\Users\mulch\Downloads\Projects\VaultWarden\ssh-key-2026-06-14.key` (the only valid location; the old `Projects\_Secrets\` path is dead).
- Secrets reference: `C:\Users\mulch\Downloads\Projects\VaultWarden\PROJECT_SECRETS_REFERENCE.md` — refer to entries by name, do not open or echo values in a response.
- Env keys to move from Vercel into the box `.env`: `DATABASE_URL`, `POSTGRES_URL`, `PRISMA_DATABASE_URL` (if still used), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL` / `APP_URL`, `GEMINI_API_KEY`, `PUBSUB_TOPIC_NAME`, `CRON_SECRET`, `PUBSUB_WEBHOOK_SECRET`, `SMTP_CREDENTIAL_KEY`, `GMAIL_SENDAS_SCOPES=false`, plus `ALLOWED_EMAILS` / `ALLOWED_EMAIL_DOMAINS` if sign-in is restricted.
- Transfer values via stdin or a secure copy — never paste them into chat, a commit, a log, or a test fixture. The Cloudflare token in the secrets file is **not needed** for this work; do not read it.

---

## 2. Goal and non-goals

**Goal:** Linear Mail runs on Ashburn as a normal self-hosted service, keeps working standalone at `https://mail.linearventures.in`, and can additionally be embedded inside Linear Console so each tenant can read and send their own mail from the Console UI — including working Send As.

**Non-goals / hard constraints:**
- No paid service, no Workspace purchase, no Resend/Brevo revisit.
- Standalone behaviour must not regress after the embed work.
- No external/customer mail during testing — only owner-controlled addresses.
- No secrets in chat, logs, code, or commit messages.
- No MX/DNS change without explicit owner approval. (Repointing the `mail.linearventures.in` A record to the box **is** required and must be presented as an owner action.)
- Do not rewrite git history (C1) without owner approval.

---

## 3. Work stream A — freeze the send path

1. Keep `resolveIdentity` / `type: "SMTP"` / `sendViaSmtp` exactly as-is behaviourally.
2. Add unit tests (extend `tests/mail.test.mjs`): alias ownership, no caller-supplied From, SMTP-vs-Gmail routing, MIME CRLF/RFC 2047 encoding, cron claim idempotency, IST schedule timezone, and that a `GMAIL_HOSTED` alias cannot silently be used for a third-party address.
3. Record the current `npm test` / `lint` / `build` output as the baseline.

---

## 4. Work stream B — self-host on Ashburn

1. **Build**: Next standalone `Dockerfile` + `docker-compose.yml` on Ashburn, following the Console repo's pattern. Change the build script: `prisma db push` is a data-loss risk on a live DB — use committed Prisma **migrations** instead (`prisma migrate deploy`). The build must not mutate production data.
2. **Database — independent, out of Vercel Postgres (Neon)**: Linear Mail currently runs on Vercel Postgres (Neon, serverless). It must get its own database on the box's `pg-mirror` (Postgres 16) — it must **not** share Console's `neondb`, and it must not stay on Vercel after cutover.
   - Create a dedicated database + role, e.g. `linear_mail` / `linear_mail_app`, in `pg-mirror`. Create the role and DB as the `postgres` superuser via `docker exec pg-mirror psql -U postgres`. Run schema creation **as the app role** (or GRANT ALL) so the app role owns its tables — the Console lesson (migration `0073`) is that migration-created tables land `postgres`-owned and the app role then needs explicit grants; doing it as the app role avoids that.
   - **Schema first, data second.** There is **no `prisma/migrations` directory** in this repo today — `npm run build` runs `prisma db push`. On an empty new DB, one-time `npx prisma db push` is safe (nothing to lose) and creates the schema. After that, **remove `db push` from the build script** and baseline an initial migration (`prisma migrate dev --name init` against the new DB, commit `prisma/migrations/`) so future deploys use `prisma migrate deploy` like Console. Do not run `db push` against a DB that already holds data.
   - **Data migration mechanics (Postgres → Postgres, both sides are Postgres):**
     1. From the dev PC, dump the Vercel DB using the **direct/unpooled** URL (`POSTGRES_URL` — `directUrl` in the schema; the pooled `DATABASE_URL` can break `pg_dump`). Use `pg_dump --no-owner --no-acl --format=custom -f linear-mail.dump "$POSTGRES_URL"`.
     2. Do not migrate `prisma/dev.db` — that is the untracked SQLite file from local dev, not production data.
     3. Open an SSH tunnel to the box: `ssh -i "C:\Users\mulch\Downloads\Projects\VaultWarden\ssh-key-2026-06-14.key" -L 15432:127.0.0.1:15432 ubuntu@129.80.106.58`.
     4. Restore with `pg_restore --no-owner --no-acl -h 127.0.0.1 -p 15432 -d linear_mail linear-mail.dump`. (`pg_restore` re-creates FKs; verify no errors in its output.)
     5. Take a final Vercel snapshot before cutover and keep the Vercel DB read-only for a rollback window — do not delete it immediately.
   - **Verify after restore (measured, not assumed):** per-table row counts compared between Vercel and box (a small census script, Console's `assertPopulationComplete` pattern); FK integrity; and that `SmtpCredential.secretCiphertext` still decrypts with the **same** `SMTP_CREDENTIAL_KEY` on the box — decrypt one row server-side and confirm it is a valid app-password shape, **without printing it**. If the key differs, every stored credential is dead and must be re-entered by the owner.
   - **SMTP Sent carries over:** the `SentMessage` rows (and `EmailTracking`, `ScheduledTask`) are part of the dump, so the SMTP Sent space and scheduled sends survive the move. New sends write locally.
   - After cutover, point `DATABASE_URL`/`POSTGRES_URL` in `/home/ubuntu/linear-mail/.env` at the box DB. The app must never fall back to Vercel Postgres.
3. **Env**: put every required value into `/home/ubuntu/linear-mail/.env` (mode 600). Key names from §1A; values come from the owner's existing secret store / Vercel env, transferred via stdin or secure copy — never printed. **The container reads `env_file` at create time**, so recreate it after setting env vars.
4. **Caddy**: add a `mail.linearventures.in` vhost to `/home/ubuntu/caddy/Caddyfile` on Ashburn with automatic TLS. **Backup-first**: copy the Caddyfile, `caddy validate`, `caddy reload`, then probe HTTPS 200 from an **external** host. (A stale/truncated Caddyfile once took every vhost down — no exceptions.)
5. **DNS**: present the owner with the exact A record change (Vercel → Ashburn). Do not execute it yourself. **The hostname does not change**, so Google's OAuth `redirect_uri` (`https://mail.linearventures.in/api/auth/callback/google`) needs no change — verify against Google Console rather than assuming.
6. **Cron**: replace `vercel.json` cron with a box-level systemd timer or cron-job.org entry hitting `GET /api/cron` with the `Authorization: Bearer $CRON_SECRET` header. Recommend one and state the trade-off (a box-local timer dies with the box; Console deliberately uses an external scheduler).
7. **Pub/Sub**: decide how `POST /api/gmail/push` stays reachable after Vercel is removed. Options: point the topic's push subscription at the new public box URL, or replace push polling with the existing `getNewMessages` history path (already added to `/api/gmail/ping`). Verify the webhook secret check still holds. New-mail detection must not silently stop.
8. **Verification before cutover**: standalone sign-in, inbox, alias list (8 identities), SMTP send to owner-controlled address with `From:` header check, `SMTP Sent` row, cron auth 401 without secret, `/api/health` 200.

### 4C. Backups — tiny, and mostly redundant with Gmail (keep it simple)

**The Linear Mail DB is small and needs almost nothing.** Two facts make this easy:
- **No attachments are stored anywhere.** `SentMessage.body` is plain text; attachments are sent in the MIME at send time and never persisted. The whole DB is metadata + the bodies of SMTP-sent mail.
- **Gmail already keeps the sent copy.** Gmail-hosted identities have a real Sent folder; SMTP identities get BCC'd to the sending identity (`sendViaSmtp` BCCs `identity.address`) plus a local `SentMessage` row. So even a total loss of this DB loses, at worst, the local Sent index and scheduled-task state — the mail itself survives in Gmail's mailbox.

Therefore do **not** build a Console-grade backup for this. Keep it to the cheapest thing that works:
1. **One line in the existing Console backup script.** Extend `/home/ubuntu/pg/console_backup.sh` with an extra `pg_dump` of the `linear_mail` DB into the same `backups/` directory (e.g. `linear-mail-<timestamp>.dump`), so `offsite_copy.sh` mirrors it to Mumbai automatically and R2 gets it under `lv-db-backups/LinearMail/`. No new script, no new cron, no new Telegram plumbing — it rides the existing 15-min cadence and existing alerts.
2. **No media backup.** There is no R2 media namespace for Linear Mail (no product images, no uploads beyond Gmail attachments that Gmail stores). Nothing else to back up.
3. **Skip the restore drill and dead-man probes** unless the owner explicitly wants them — the data is small, recoverable from Gmail, and the Console drill already covers the box's Postgres health. If the owner wants parity, add it; it's a one-target addition.
4. **Mumbai receives the dump only.** Mumbai does not run the app (the app runs on Ashburn, 11 Gi / 6.5 Gi free); its ~357 Mi free RAM is irrelevant, and the dump is small, so disk is not a concern. Just confirm the first sync lands.
5. Owner action: confirm the 15-min cadence is acceptable (recommended — cost is negligible and it reuses existing infra) or ask for daily. Do not change the existing Console/BOS backup scripts' behaviour; only add the new DB to them.

This is still a work-stream item, but a one-line one — an unbacked DB is still an outage, just a small one.

### 4B. Linear Cloud owns the deploy — not Vercel, not the Console adapter

**No local git-remote change.** Keep `origin = git@github-nanoliss:nitesh28688/gmail-organizer.git`, branch `main`, and keep pushing there. What changes is who reacts to that push.

Linear Cloud has two deliberately separate paths:
- **Console adapter** (`/api/deploy-worker`, `src/routes/deploy-worker.js`, `src/lib/deployment-worker.js`) is hard-allowlisted to `linear-console` — it throws if any project other than `linear-console` is named. **Do not try to register Linear Mail here.**
- **Service path** (correct for Linear Mail): push → GitHub webhook records a request with `source='auto:deploy'` → box agent `box-scripts/run-agent.sh` (cron every 3 min, flock-serialized) **claims** it atomically → `deployer/service-deploy.sh` builds/deploys → a `box-agent` receipt is reported. A request that cannot be claimed is skipped by design.

Required changes in the `linear-cloud` repo:
1. `src/routes/github.js`: add `linear-mail` to `SERVICE_DEPLOYABLE`.
2. `deployer/services.conf`: add `linear-mail|linear-mail|linear-mail|/home/ubuntu/linear-mail` (receipt-service | compose-service | container | source-root). **These two sets must match exactly** — `tests/auto-deploy-agent.test.mjs` pins the equality, and a slug in one but not the other means requests spin unfulfilled forever (this already happened to `linear-cloud` itself).
3. Register the project in Cloud's DB: a `projects` row with slug `linear-mail` (kind `service`), a GitHub `project_sources` row and a `github_repositories` row for `nitesh28688/gmail-organizer`. The existing `derive-linear-console-manifest.mjs` / `backfill-linear-console-metadata.mjs` are Console-only — do not run them unchanged on this repo.
4. **Owner action:** ensure the GitHub App installation on the account actually includes `nitesh28688/gmail-organizer`, so push events reach Cloud's `/api/github/webhook` (signature checked with `GITHUB_WEBHOOK_SECRET`). Do not create a second webhook or share the secret.
5. Box prerequisites: a clean git checkout at `/home/ubuntu/linear-mail` whose origin is the remote above, plus a `docker-compose.yml` service and container both named `linear-mail`. `service-deploy.sh` fetches and fast-forwards (`--ff-only`) when the requested commit is not in the tree, and aborts loudly on a dirty or diverged checkout.
6. **Stop Vercel:** disconnect or pause the `gmail-organizer` Vercel project from Git so Vercel and Cloud do not both deploy the same push. Vercel deployment protection is removed by the cutover. The `vercel.json` cron dies with Vercel — replace it per §4.6.
7. Optional Cloud UI consistency: `src/build-history.js` (`MANAGED`) and `src/build-receipts.js` service lists may need `linear-mail` added so its history renders. Never edit a test to make a guard pass.

Gotchas that are already documented and must be respected:
- A change to `service-deploy.sh` takes effect **one deploy late** — bash holds the inode it opened when the script self-updates. Verify the new step's marker in `/tmp/agent-deploy-linear-mail.log`; a green receipt alone does not prove the new code ran.
- A failed post-build deploy is rolled back to the previous verified image and reported as `rolled_back` only after that image is confirmed running.

Verify the deploy path end-to-end: push a harmless commit → confirm the `auto:deploy` row appears in Cloud → agent claims it → running container image ID matches the image just built → receipt `running`. No secrets in logs or chat.

---

## 5. Work stream C — embed bridge and tenant isolation

This is a **separate, additive mode**. No credentials or tokens in URLs.

1. **Signed embed token (Console side, separate repo):** mint a short-lived HMAC token with `clientId`, admin `userId`, `email`, `exp`, `nonce`, `impersonating`. Use a dedicated secret in the Console box `.env` (mode 600). The token is delivered to the iframe with `postMessage`, **not** in the URL (avoids logs/referrers).
2. **Handshake**: iframe loads `?embed=1`; parent posts the token to a fixed origin; child validates `event.origin` against an explicit allowlist, verifies signature + expiry, finds/creates the Linear Mail `User` for that email, and starts a scoped session. Normal Google OAuth sign-in stays untouched for standalone.
3. **Tenant isolation in Linear Mail**: add a tenant identifier to `User`/`Account`/`Alias`/`SmtpCredential`/`SentMessage`/`EmailTracking`/`ScheduledTask`/`Label`/`Filter`/`AuditRule` (or a single tenant owner row) and scope **every** query by it. A Console admin for tenant A must never see tenant B's linked accounts, aliases, credentials, or mail. Test the negative case explicitly.
4. **Account linking**: keep `allowDangerousEmailAccountLinking` only with its existing justification (Google verifies email ownership) and `ALLOWED_EMAILS`/`ALLOWED_EMAIL_DOMAINS`; do not widen it. Re-check REVIEW C2/C4 fixes remain in place.
5. **Impersonation**: recommend embedded mail is read-only or blocked in a Console support session. Carry the `impersonating` flag in the token and enforce it server-side, not just in UI.
6. **Framing**: set `Content-Security-Policy: frame-ancestors` for the real origins — `https://console.linearventures.in` and the real admin hosts (`admin.nanoliss.com`, `admin.theclosetstory.com`, `admin.gobblebypixie.com`, `admin.sohinirohra.com`, `admin.manecharacter.shop`, `admin.sluinternational.com`, `metareview.linearventures.in`). No fake wildcards. Verify Vercel protection is gone after the self-host cutover.
7. **`?embed=1` layout**: hide outer chrome/sidebar/header, fit the Console panel, no nested page scroll; keep compose dialog and full-screen reader working; accept a theme signal from the parent (iframe cannot inherit Console CSS).
8. **`postMessage` contract**: parent → child `token`, `theme`, `tenant`, `close`; child → parent `ready`, height changes (ResizeObserver), navigation requests, send result, error. Validate `event.origin` both ways; no mail bodies in messages beyond what the panel renders.

---

## 6. Work stream D — Console side

The Console is a **separate repo**: `C:\Users\mulch\Downloads\Projects\linear-console`. Read its `AGENTS.md`, `APP_STRUCTURE.md` and `CLAUDE.md` before editing. Key facts: Next 16 uses `src/proxy.ts` (never rename to `middleware.ts`); tenant resolution via `getCurrentTenant()`; auth via `requireAdminSession()`; shared furniture in `src/components/page-header.tsx`; no `@/components/ui` barrel; `npm run build` includes the hover guard and does not run ESLint.

1. Server component mints the token and renders the iframe. Token never reaches client JS logs.
2. Page is gated by `requireAdminSession()` plus the session↔tenant cross-check; impersonation handled per decision in §5.5.
3. Add `PageHeader` / `PageFooter`, follow the page-width tiers, and keep the mobile-overflow and tap-target rules.
4. Decide with the owner where the panel lives (new nav item vs inside Inbox) before building the page.

---

## 7. Verification gates (all required before calling it done)

- [ ] `npm test`, `npm run lint`, `npx next build` green in **both** repos; exact output recorded.
- [ ] E2E covers standalone sign-in, embedded sign-in, cross-tenant isolation attempt (must fail), token expiry/replay, iframe origin validation, and no-caller-From rejection.
- [ ] Controlled SMTP send to an **owner-controlled** address: `From:` header exactly the intended alias; BCC copy and `SentMessage` row present.
- [ ] Standalone `mail.linearventures.in` still works after every deploy.
- [ ] Caddy: `validate` green, `reload` succeeded, HTTPS 200 from an external host on `mail.linearventures.in`.
- [ ] Cron 401 without secret; 200 with it; atomic claim verified (no double-send on retry).
- [ ] New-mail detection still fires through the chosen Pub/Sub path.
- [ ] Push deploy works through Linear Cloud's **service path**: `auto:deploy` recorded, agent claim accepted, running image ID matches the built image, receipt `running`; rollback path proven on a deliberately failing build.
- [ ] Vercel no longer deploys `gmail-organizer`; deployment protection is gone.
- [ ] Backup verified: a `linear-mail-*.dump` exists in `backups/` on Ashburn, is mirrored to Mumbai `/home/ubuntu/backups/console-db/` (or the chosen path), and is present in R2 `lv-db-backups/LinearMail/`; a test restore into a throwaway DB succeeds and row counts match.
- [ ] Verified in the owner's real Edge profile **from inside Console**, not just curl. Zero console errors.
- [ ] Docs updated in the same session: this repo's `REVIEW.md` / `README.md` / `DESIGN.md` as affected, the migration plan if decisions change, and `linear-console/AGENTS.md` + `APP_STRUCTURE.md` for the embed row.
- [ ] No secret values appeared in any response, log, commit message, or file.

---

## 8. Owner actions and decisions — present, do not pre-empt

1. DNS A-record repoint for `mail.linearventures.in` (Vercel → Ashburn).
2. GitHub App must include `nitesh28688/gmail-organizer` in its installation so push events reach Linear Cloud; Vercel's Git integration for that project must be disconnected/paused.
3. Caddy vhost addition (backup-first) and DB creation in `pg-mirror`.
4. Transfer of env values from Vercel to the box `.env`, and ownership/rotation of `SMTP_CREDENTIAL_KEY` and the new embed-signing secret.
5. Cron choice: systemd timer vs cron-job.org.
6. Pub/Sub wiring choice after Vercel removal.
7. Tenant isolation model and which tenant pilots the embed.
8. Impersonation policy in embedded mail (read-only vs blocked).
9. Where the mail panel lives inside Console.
10. Git-history rewrite for the old `prisma/dev.db` token data (separate destructive approval).
11. Backup policy for the new `linear_mail` DB: confirm the one-line extension of the existing Console backup script (15-min cadence recommended) is acceptable. No restore drill or dead-man probe needed unless the owner wants parity — the data is small and recoverable from Gmail. Do not change the existing Console/BOS backup scripts' behaviour; only add the new DB to them.

Do not buy anything, change MX, email a customer, or rewrite history without a fresh explicit "yes".

---

## 9. Report back format

When done or blocked, report: what changed (files/commits), test/lint/build results, live verification evidence (URLs, status codes, `From:` header, zero console errors), which owner actions remain, and any open question. State clearly which claims are **measured** versus inferred. If something could not be verified, say so rather than assuming success.