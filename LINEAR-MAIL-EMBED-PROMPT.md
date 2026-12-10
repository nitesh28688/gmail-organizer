# Prompt for a new session in `C:\Users\mulch\Downloads\Projects\gmail-organizer-web`

Copy this whole file as the first message of the new Linear Mail session. It is self-contained: it states what already exists, what to build, the owner gates, and how to prove it. It assumes no memory of earlier sessions.

> **Snapshot notice (2026-12-10):** the "verified current state" below was measured on 2026-12-01 and is kept as the design record for the Console embed. For current operational state use `README.md` (Deployment) and `REVIEW.md` §4G/§4I. Do not read the snapshot numbers as today's.

---

## ✅ VERIFIED CURRENT STATE — measured on the box 2026-12-01 (read-only; nothing assumed)

**Linear Mail has MOVED OFF VERCEL.** The sections below describing "currently on Vercel" / "Stop Vercel" are the *cutover instructions*; **the cutover is done.** Owner (2026-12-01): Vercel is "done and dusted"; **new Pub/Sub is set on the box**; **no data migration was done** (old Vercel/Neon Prisma held only test mail, nothing important; the box DB is fresh); **mail sending will use Resend, retry first**; if it fails, **nanoliss + linearventures** move to **OCI Email Delivery**, **tenants can make their own choice**; staying consistent with tenants. What I verified live, just now, against `ubuntu@129.80.106.58` (Ashburn `immich-arm`), no secrets read:

- **Checkout:** `/home/ubuntu/linear-mail` (git checkout). HEAD `67346c8`. Remote `origin` = `https://github.com/nitesh28688/gmail-organizer.git`. Local dev repo remote = `git@github-nanoliss:nitesh28688/gmail-organizer.git`. Same repo (`nitesh28688/gmail-organizer`), different transport. (Corrects my earlier `git@github-nanoliss`-only statement; also `https://github.com/nitesh28688/gmail-organizer.git`, not `gmail-organizer-web`, is the GitHub name.)
- **Container:** `docker ps` → `linear-mail | linear-mail:latest | Up … (healthy)`. Compose project `name: linear-mail`. **Compose SERVICE is `app`, container_name is `linear-mail`.** (Corrects my earlier "service + container both `linear-mail`.")
- **Compose:** `app:` `build: .`, `image: linear-mail:latest`, `container_name: linear-mail`, `restart: unless-stopped`, `env_file: .env`, network `immich_default` (external), healthcheck `GET /api/health`. `CMD node server.js`. 
- **Env:** `/home/ubuntu/linear-mail/.env` mode **600** (`-rw-------`). Contents NOT read.
- **Caddy:** `mail.linearventures.in {` vhost at `/home/ubuntu/caddy/Caddyfile:270`. 
- **DNS + HTTP:** `mail.linearventures.in` → **129.80.106.58**; `GET /` → **200**, `Via: 1.1 Caddy`, `X-Powered-By: Next.js` (no Vercel headers); `GET /api/health` → `{"status":"ok","db":"connected","latencyMs":1}`. 
- **Not Vercel:** production is served by Caddy on Ashburn; no Vercel in front. Owner says Vercel is done; **I can't read the Vercel dashboard to re-verify Git-disconnect/protection-off.**
- **Build:** `build` = `npx prisma generate && npx prisma db push && next build` (local/dev convenience); `build:docker` = `npx prisma generate && next build`. **Dockerfile runs `npm run build:docker` — NOT `prisma db push`.** Dockerfile comment: *"Build must not mutate a live database… Prisma migrations are applied at deploy time with `prisma migrate deploy`."* Next `output: standalone`, `node:22`, `USER nextjs`. 
- **Migrations:** committed `prisma/migrations/` on the box: `20261201000000_init`, `20261201020000_tenant_rls`. **Committed migrations exist; `prisma db push` is not used in the Docker image build.** HOWEVER, I grepped `linear-cloud/deployer/service-deploy.sh` and found **no `prisma migrate deploy` invocation** in it; the compose has no migrate step; and the container `CMD` is `node server.js`. So *whether `prisma migrate deploy` actually runs at deploy time* is documented in the Dockerfile comment but **not re-verified in the shared deploy script.** Confirm the actual migrate step before relying on it. (Local `npm run build` still contains `prisma db push`.)
- **Linear Cloud registration (confirmed on the box):** `linear-cloud/src/routes/github.js` `SERVICE_DEPLOYABLE` includes `linear-mail`; `deployer/services.conf` line `linear-mail|app|linear-mail|/home/ubuntu/linear-mail` (receipt-service=linear-mail, compose-service=**app**, container=linear-mail). **The two-set equality my §4B asks for holds.** Cloud DB project-row registration was not separately re-queried. 
- **DB:** `pg-mirror` database `linear_mail` **reachable**; **15 public tables**; `_prisma_migrations`=3 (`20261201000000_init`,`20261201020000_tenant_rls`,`20261201030000_user_tenant_rls_indexes`). **No data migration** — owner says old Vercel/Neon held only test mail; box DB is fresh. Per-user tenants (`tenant_u_<id>`), user+tenant RLS (`app.current_tenant_id` + `app.current_user_id`), `User(tenantId, email)` uniqueness, explicit `lm_system` role (`NOBYPASSRLS`), concurrency-safe `AsyncLocalStorage` (`runWithTenant`, no `globalThis` request context), and `/home/ubuntu/pg/linear_mail_backup.sh` (R2 + Mumbai + restore-tested) are now in place; see `REVIEW.md` §4I.

- **Console embed contract ready (Console NOT modified):** `EMBED_TOKEN_SECRET` configured on box (must match Console `.env` exactly); `POST /api/embed/handshake` (`Origin` allowlist `EMBED_PARENT_ORIGINS`, single-use nonce, `Cache-Control: no-store`); `x-lm-embed-session`; `/embed` & `?embed=1`; read-only impersonation enforced across DB, Gmail API (`readOnlyGmail`), and SMTP (`assertWritableRequest`). Three owner decisions remain: pilot tenant, impersonation policy, panel location.

**Pub/Sub / cron / Vercel (measured on box; Google-side not read):** env `PUBSUB_TOPIC_NAME`, `PUBSUB_WEBHOOK_SECRET`, `APP_URL`, `NEXTAUTH_URL`, `CRON_SECRET`, `SMTP_CREDENTIAL_KEY` all **set**; no Pub/Sub log lines in 48h; `Account.gmailWatchExpiry`=1; `POST /api/gmail/push` secret-verified in code. **Box cron** `0 0 * * *` hitting `/api/cron` with `Authorization: Bearer $CRON_SECRET` — **cron-literal sha256 == `.env` CRON_SECRET sha256 (MATCH)**. `vercel.json` and local `.vercel/` removed 2026-12-07 (Vercel fully retired). **Owner says new Pub/Sub is set on the box + Vercel done.** I can't read the Google Cloud Pub/Sub dashboard to re-verify the topic + push subscription URL (`https://mail.linearventures.in/api/gmail/push`) without your session. **⚠️ NOTE: a CRON_SECRET literal was printed in shell output during my check — I will NOT repeat it; recommend scrubbing the transcript, NOT pasting it anywhere, and considering rotation + sourcing cron secret from `.env`.**

**Mail sending:** **Amazon SES** (owner decision 2026-12-04, **recorded — not executed**) is now the default outbound relay for Linear Mail and Linear Console, superseding the 2026-12-01 Resend-first / OCI-fallback decision **as the default**. Authority: `GMAIL-SEND-AS-2027-MIGRATION-PLAN.md` §6A; decision record `REVIEW.md` §4J. The rest of this paragraph records the 2026-12-01 Resend state plus the code facts that still hold. **Linear Mail implements Resend as an SMTP provider** in Settings → From identities & SMTP (`app/settings/SettingsButtons.js`: `host smtp.resend.com`, `port 465`, `secure`, **username `resend`, password = Resend API key**, verify domains + publish SPF/DKIM). `RESEND_API_KEY` env is **not** used; a `SmtpCredential` is stored **encrypted** via `SMTP_CREDENTIAL_KEY`. **`SmtpCredential` count = 0 right now — no Resend credential stored yet.** No separate Resend API path in code. `SMTP` vs `GMAIL_HOSTED` routing unchanged. **If it doesn't work: nanoliss + linearventures move to OCI Email Delivery; tenants can make their own choice; staying consistent with tenants.** ⚠️ This **conflicts** with linear-console recorded policy ("Resend/Brevo retired; no paid; consumer-Gmail send-as; no paid ESP") AND with this repo's own `README`/`AGENTS` "Resend retired / no paid" line. **Owner has given a fresh explicit decision.** Reconciled this repo's `AGENTS.md` line 15 (was "Resend retired"; now reinstated + no-paid-without-fresh-decision; Brevo retired; OCI fallback; nothing executed). `README` + `REVIEW.md §4E/4F/4G` already say Resend-first; `REVIEW.md` line 35 (older) still says "Resend retired" then §4G supersedes it — verify. **Separate repo `linear-console`** still records "Resend/Brevo retired; no paid; consumer-Gmail; no paid ESP" — **NOT edited; confirm scope** (Linear Mail only vs estate-wide) before touching it. **Superseded as the default 2026-12-04 by Amazon SES; retained as the 2026-12-01 record.**

**Still pending / NOT verified (your "rough edges"):** embedding in Console; the signed embed token; `frame-ancestors`; `?embed=1`; tenant isolation (`clientId` scoping); impersonation policy; **whether `prisma migrate deploy` runs at deploy time**; **backup addition to the Console backup script + Mumbai**; Google Pub/Sub topic/subscription URL; Vercel disconnection re-check; GitHub App coverage; **AWS SES signup + à la carte/tenant provisioning + a controlled owner-only test send**. **None of those are confirmed done.**

---

## 0. Read these first (do not guess)

1. `REVIEW.md` in this repo — the authoritative point-in-time review (2026-11-30) and the implementation-status log. It is evidence for this work, **not** a second source of mail policy.
2. `DESIGN.md` — the design-system contract (tokens, primitives, dark-mode, accessibility, responsive, icons, fonts).
3. `AGENTS.md` / `CLAUDE.md` in this repo — note the "This is NOT the Next.js you know" block: read the relevant guide in `node_modules/next/dist/docs/` before writing framework code.
4. `README.md` — secrets/configuration and From-identity/SMTP sections.
5. `prisma/schema.prisma`, `lib/gmail.js`, `lib/smtp-crypto.js`, `app/api/gmail/send/route.js`, `app/api/gmail/alias/route.js`, `app/api/settings/smtp/route.js`, `app/api/cron/route.js`, `app/api/auth/[...nextauth]/route.js`.
6. `C:\Users\mulch\Downloads\Projects\GMAIL-SEND-AS-2027-MIGRATION-PLAN.md` — the owner's mail decision document. **The implementation below must not contradict it.**
7. For any Console mail/UI work: `C:\Users\mulch\Downloads\Projects\linear-console\AGENTS.md` — "Estate mail + domain posture" — "Console SES implementation contract". Console's nodemailer sends custom `From:` addresses (e.g. `hello@nanoliss.com`) over Gmail SMTP; that is the pattern Google ends in January 2027. nodemailer/third-party clients are **not** banned. Custom-domain sends move to SES; Google-hosted `@gmail.com` stays on the Gmail path.

**Never print, echo, or write to chat any secret, token, app password, or encryption key.** Refer to secrets by location/role only. The owner's secrets reference is `C:\Users\mulch\Downloads\Projects\VaultWarden\PROJECT_SECRETS_REFERENCE.md` (location only — do not open it in a response).

---

## 1. What exists today (measured / code-verified)

### Repo and stack
- Path: `C:\Users\mulch\Downloads\Projects\gmail-organizer-web`; package name `linear-mail`, version `0.1.0`.
- Next 16.2.9 (Turbopack), React 19.2.4, next-auth 4.24.14, Prisma 6.19.3, `googleapis`, `nodemailer`, `@google/generative-ai`, TipTap, Playwright. Local Node v24.15.0.
- **Check `git log --oneline -1` and `git status --short` at session start and use the actual values as the baseline — do not assume a SHA from this document.** When this prompt was finalised (2026-12-01) HEAD was `3f2e71c` and the working tree was clean. The earlier `99c0d7a` / "one uncommitted InboxClient change" note was stale and has been removed.
- `prisma/dev.db` is no longer tracked; `.gitignore` covers `*.db` and `*.db-journal`. Git-history rewrite for the old token-shaped data remains an **owner decision — do not do it**.
- Scripts: `dev`, `build` = `npx prisma generate && npx prisma db push && next build` (local), `build:docker` = `npx prisma generate && next build`, `start`, `lint` = `eslint`, `test` = `node --test tests/*.test.mjs`, `test:e2e` = `playwright test`. Production schema via committed `npx prisma migrate deploy`, not `db push`.
- Measured gates when this prompt was finalised: `npm test` 7/7, `npm run lint` 0 errors / **6 warnings**, `npx next build` passes (**53 pages**). Re-measure at session start; every change must keep them green.

### Mail path — working, freeze it
- **CORRECTION 2026-12-01 (read this before touching the send path):** "Send As works now, tested" was true at the time, but Google retires third-party Send-as in January 2027 and custom `From:` via `smtp.gmail.com` works today only while that verification exists (see `REVIEW.md` §4E and migration plan `:45`, `:190`). **Fresh owner decision 2026-12-04: Amazon SES (one central account, à la carte, SES Tenants) is the default outbound relay**, superseding the 2026-12-01 Resend-default / OCI-fallback decision as the default; authority `GMAIL-SEND-AS-2027-MIGRATION-PLAN.md` §6A, record `REVIEW.md` §4J. This overrides the earlier Resend retirement for our mail; Brevo stays retired. Keep `resolveIdentity` / `type: "SMTP"` / `sendViaSmtp` behaviourally unchanged — the send path is relay-ready and needs no code change; what changes is the **stored credential** and the alias re-link control. Nothing has been signed up, no DNS touched, no credential swapped, no send made: still owner-gated. Add regression tests around the existing path meanwhile. **2026-12-05 update: SES code is complete flag-off in Linear Mail** (`lib/ses-smtp.js`; credential-less `SMTP` aliases use the platform env credential only when `SES_SMTP_*` is fully set, with both SES headers injected; credential-backed aliases unchanged; `PATCH /api/gmail/alias` re-link + Settings UI shipped; tests green). Provisioning and the flip remain owner-gated exactly as above. **2026-12-06 update: provisioned + flipped (owner-directed)** — SES on eu-north-1, production granted; routing is by From domain (`SES_SMTP_DOMAIN_TENANTS`: nanoliss.com, theclosetstory.com, linearventures.in live; Gobble deliberately unmapped — Workspace already aligned), so manual replies from any alias on those domains are SES-sent and DMARC-aligned (header-verified). Alias creation is address + display name with AUTO routing (`type:"AUTO"`; Outlook/Yahoo/Zoho connect via inline SMTP app password, host prefilled — sending identities only, Linear Mail still reads Gmail inboxes). Inbound stays Cloudflare Email Routing; catch-all enabled on nanoliss.com + linearventures.in so new @domain aliases receive with zero per-alias rules (theclosetstory.com pending an Email-Routing token). Contract: README "SES platform path" + AGENTS.md.
- `Alias` is the source of truth. `type` is `GMAIL_HOSTED` or `SMTP`; `SmtpCredential` stores `secretCiphertext` encrypted AES-256-GCM via `lib/smtp-crypto.js` with a base64 32-byte `SMTP_CREDENTIAL_KEY`.
- `lib/gmail.js:660 resolveIdentity()` resolves From **server-side** from `(userId, accountId, aliasId, active)` — no caller-supplied From. `type === "SMTP"` routes to `sendViaSmtp()` (nodemailer, bounded timeouts, BCC-self for a real Sent copy, `SentMessage` row). Everything else uses Gmail API `users.messages.send`.
- `app/api/gmail/send/route.js` rejects any payload containing `from`, rate-limits 20/min, appends a tracking pixel.
- SMTP credentials are managed at `app/api/settings/smtp/route.js` (**GET/POST/PATCH/DELETE**, owner-checked); `PATCH` edits a credential (blank secret keeps the existing one). Secrets are never returned (`publicCredential()`). Settings UI lists saved credentials with Edit/Revoke and has provider presets (Resend, OCI Email Delivery (Ashburn), Gmail, Outlook, Yahoo, Zoho, Custom).
- `app/api/gmail/alias/route.js` carries `aliasId`, imports Gmail send-as aliases once, and supports `type: "SMTP"` + `smtpCredentialId`.
- Local `SMTP Sent` space reads `GET /api/sent`; Console's own back-in-stock mail is a **different path** (`linear-console/src/lib/mailer.ts`) and does not appear there — that is by design. Console has its own custom-`From:` exposure (`mailer.ts:161,164`) and its own `client_integrations` credentials + platform fallback env; see `REVIEW.md` §4F and the migration plan §8. It is a separate repo and needs separate owner approval — do not change it as part of Linear Mail work.
- DB-backed rate limiting (`lib/rateLimit.js`, `RateLimitCounter`), guarded AI prompts (`app/api/ai/_shared.js`), virtualized list and ⌘K palette are already shipped.
- **UI/reliability state:** Settings is a tabbed side menu (Smart Categories, Custom Rules, Labels & tags, Run Audit, Signature, From identities & SMTP, Preferences); the BCC-self toggle lives in Preferences and is on by default. Compose autosave creates a real Gmail draft; the 20s undo-send window keeps it and draft deletion is awaited before the count refreshes. Inbox uses cached instant display + explicit revalidation on mutation/visibility (no background fetch on every folder switch — that caused lag). A thin top progress bar gives navigation feedback; no "Loading settings" fallback.
- **Alias re-link (resolved 2026-12-05):** `PATCH /api/gmail/alias` + Settings "Send via…" control now switch an existing alias between Google-hosted, an owned SMTP credential, and SES platform (SMTP with no credential). Live re-linking of the 7 aliases still waits for SES provisioning/flip approval.

### Deployment / external state
- **Currently self-hosted on Ashburn, not Vercel.** Container `linear-mail`, `DATABASE_URL`→`pg-mirror` `linear_mail`, Caddy vhost; `https://mail.linearventures.in`; **Vercel Git integration disconnected and DNS moved off Vercel** (Vercel project inert). **Deploys go through Linear Cloud's service path** (`linear-mail` registered; see §4B). The previous Vercel deployment protection (`vercel_authentication`) is gone. **Postgres RLS is fail-closed; app uses `systemPrisma`/`tenantPrisma`.** (Historical note: previously Vercel-hosted with `vercel_authentication`.)
- Box `/home/ubuntu/linear-mail/.env` (mode 600) holds `CRON_SECRET`, `PUBSUB_WEBHOOK_SECRET`, `SMTP_CREDENTIAL_KEY`, `APP_URL`, `NEXTAUTH_URL`, `GMAIL_SENDAS_SCOPES=false`, `DATABASE_URL`/`POSTGRES_URL`/`PRISMA_DATABASE_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXTAUTH_SECRET`, `GEMINI_API_KEY`, optional `PUBSUB_TOPIC_NAME` (set via stdin/secure copy, never printed; names only in this document). (Historical note: previously Vercel env.)
- Cron runs on the box (`GET /api/cron` daily with `Bearer $CRON_SECRET`); the old `vercel.json` cron was removed 2026-12-07 with the rest of the Vercel leftovers. The route is fail-closed (SHA-256 + `timingSafeEqual` against `Bearer $CRON_SECRET`), uses an atomic `PENDING -> IN_PROGRESS` claim so retries cannot double-send, and renews Gmail watches when `PUBSUB_TOPIC_NAME` is set.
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
- **Linear Mail:** checkout `/home/ubuntu/linear-mail`; env `/home/ubuntu/linear-mail/.env` (mode 600); compose `/home/ubuntu/linear-mail/docker-compose.yml`; compose project `linear-mail`, **service `app`, container `linear-mail`**; image `linear-mail:latest`; network `immich_default`.
- **Caddy:** `/home/ubuntu/caddy/Caddyfile` — back up first, `caddy validate`, `caddy reload`, then probe HTTPS 200 from an external host.
- **Console checkout (reference only):** `/home/ubuntu/linear-console`. Its `.env` holds Console/operator secrets — do not reuse it for Linear Mail.
- **Cloud deployer:** `/home/ubuntu/linear-cloud/deployer/service-deploy.sh` (executor), `.../deployer/box-scripts/run-agent.sh` (agent), deploy log `/tmp/agent-deploy-linear-mail.log`.
- **Postgres:** `pg-mirror` container, `127.0.0.1:15432` on the box; the Mail container reaches it over the Docker network (`pg-mirror:5432`, self-signed cert — `sslmode=no-verify`, the Console pattern). From the dev PC use an SSH tunnel: `ssh -L 15432:127.0.0.1:15432 ...`. Console's DB is `neondb`; create a **separate** database/user for `linear-mail`.

### Secrets (location and key names only — never values)
- SSH key: `C:\Users\mulch\Downloads\Projects\VaultWarden\ssh-key-2026-06-14.key` (the only valid location; the old `Projects\_Secrets\` path is dead).
- Secrets reference: `C:\Users\mulch\Downloads\Projects\VaultWarden\PROJECT_SECRETS_REFERENCE.md` — refer to entries by name, do not open or echo values in a response.
- Env keys to move from Vercel into the box `.env`: `DATABASE_URL`, `POSTGRES_URL`, `PRISMA_DATABASE_URL` (if still used), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL` / `APP_URL`, `GEMINI_API_KEY`, `PUBSUB_TOPIC_NAME`, `CRON_SECRET`, `PUBSUB_WEBHOOK_SECRET`, `SMTP_CREDENTIAL_KEY`, `GMAIL_SENDAS_SCOPES=false`, plus `ALLOWED_EMAILS` / `ALLOWED_EMAIL_DOMAINS` if sign-in is restricted.
- Transfer values via stdin or a secure copy — never paste them into chat, a commit, a log, or a test fixture. The Cloudflare token in the secrets file is **not needed** for this work; do not read it.

---

## 2. Goal and non-goals

**Goal:** Linear Mail runs on Ashburn as a normal self-hosted service, keeps working standalone at `https://mail.linearventures.in`, and can additionally be embedded inside Linear Console so each tenant can read mail and send with **their own domain `From:` via their own SMTP relay** from the Console UI. Gmail Send-as is retiring in January 2027, so "working Send As" means relay-based custom `From:`, not Gmail's feature.

**Non-goals / hard constraints:**
- **Current status is research/approval only.** No signup, purchase, DNS change, credential swap, hosting move, or external send until a fresh explicit owner "go". A new session must not infer permission from this document's plans.
- No paid service or Workspace purchase without a fresh decision. **Resend is the owner-selected default relay for our two domains** (2026-12-01, overriding the earlier retirement); **OCI Email Delivery is our fallback**. Brevo stays retired. Tenants bring their own Resend (or chosen) account — none join ours.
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
2. **Database**: create a dedicated database + user in `pg-mirror` on the box (loopback `127.0.0.1:15432`; the container reaches it over the Docker network). Migrate the existing Vercel Postgres data: `User`, `Account`, `Session`, `Label`, `Filter`, `Alias`, `SmtpCredential`, `EmailTracking`, `AuditRule`, `SentMessage`, `RateLimitCounter`, `ScheduledTask`. `smtpCredential.secretCiphertext` is encrypted with `SMTP_CREDENTIAL_KEY` — migrate the ciphertext unchanged and use the **same key** on the box or the credentials become undecryptable. Verify by decrypting one row server-side without printing it.
3. **Env**: put every required value into `/home/ubuntu/linear-mail/.env` (mode 600). Key names from §1A; values come from the owner's existing secret store / Vercel env, transferred via stdin or secure copy — never printed. **The container reads `env_file` at create time**, so recreate it after setting env vars.
4. **Caddy**: add a `mail.linearventures.in` vhost to `/home/ubuntu/caddy/Caddyfile` on Ashburn with automatic TLS. **Backup-first**: copy the Caddyfile, `caddy validate`, `caddy reload`, then probe HTTPS 200 from an **external** host. (A stale/truncated Caddyfile once took every vhost down — no exceptions.)
5. **DNS**: present the owner with the exact A record change (Vercel → Ashburn IP). Do not execute it yourself. **The hostname does not change**, so Google's OAuth `redirect_uri` (`https://mail.linearventures.in/api/auth/callback/google`) needs no change — verify against Google Console rather than assuming.
6. **Cron** (**done**: box cron runs `/api/cron`; `vercel.json` removed 2026-12-07): replace `vercel.json` cron with a box-level systemd timer or cron-job.org entry hitting `GET /api/cron` with the `Authorization: Bearer $CRON_SECRET` header. Recommend one and state the trade-off (a box-local timer dies with the box; Console deliberately uses an external scheduler). Keep the route's fail-closed auth and atomic claim.
7. **Pub/Sub**: decide how `POST /api/gmail/push` stays reachable after Vercel is removed. Options: point the topic's push subscription at the new public box URL, or replace push polling with the existing `getNewMessages` history path (already added to `/api/gmail/ping`). Verify the webhook secret check still holds. New-mail detection must not silently stop.
8. **Verification before cutover**: standalone sign-in, inbox, alias list (8 identities), SMTP send to owner-controlled address with `From:` header check, `SMTP Sent` row, cron auth 401 without secret, `/api/health` 200.

### 4B. Linear Cloud owns the deploy — not Vercel, not the Console adapter

**No local git-remote change.** Keep `origin = git@github-nanoliss:nitesh28688/gmail-organizer.git`, branch `main`, and keep pushing there. What changes is who reacts to that push.

Linear Cloud has two deliberately separate paths:
- **Console adapter** (`/api/deploy-worker`, `src/routes/deploy-worker.js`, `src/lib/deployment-worker.js`) is hard-allowlisted to `linear-console` — it throws if any project other than `linear-console` is named. **Do not try to register Linear Mail here.**
- **Service path** (correct for Linear Mail): push → GitHub webhook records a request with `source='auto:deploy'` → box agent `box-scripts/run-agent.sh` (cron every 3 min, flock-serialized) **claims** it atomically → `deployer/service-deploy.sh` builds/deploys → a `box-agent` receipt is reported. A request that cannot be claimed is skipped by design.

Required changes in the `linear-cloud` repo:
1. `src/routes/github.js`: add `linear-mail` to `SERVICE_DEPLOYABLE`.
2. `deployer/services.conf`: `linear-mail|app|linear-mail|/home/ubuntu/linear-mail` (receipt-service | compose-service | container | source-root; compose-service is `app`, container `linear-mail`; MEASURED present). **These two sets must match exactly** — `tests/auto-deploy-agent.test.mjs` pins the equality, and a slug in one but not the other means requests spin unfulfilled forever (this already happened to `linear-cloud` itself).
3. Register the project in Cloud's DB: a `projects` row with slug `linear-mail` (kind `service`), a GitHub `project_sources` row and a `github_repositories` row for `nitesh28688/gmail-organizer`. The existing `derive-linear-console-manifest.mjs` / `backfill-linear-console-metadata.mjs` are Console-only — do not run them unchanged on this repo.
4. **Owner action:** ensure the GitHub App installation on the account actually includes `nitesh28688/gmail-organizer`, so push events reach Cloud's `/api/github/webhook` (signature checked with `GITHUB_WEBHOOK_SECRET`). Do not create a second webhook or share the secret.
5. Box prerequisites (MEASURED, already satisfied): a clean git checkout at `/home/ubuntu/linear-mail` whose origin is `nitesh28688/gmail-organizer` (https on the box), plus a `docker-compose.yml` **service named `app`, container named `linear-mail`** (matches `services.conf` `linear-mail|app|linear-mail|...`; NOT both named `linear-mail`). `service-deploy.sh` fetches and fast-forwards (`--ff-only`) when the requested commit is not in the tree, and aborts loudly on a dirty or diverged checkout.
6. **Stop Vercel** (**done**: Git disconnected, DNS moved, repo leftovers removed 2026-12-07): disconnect or pause the `gmail-organizer` Vercel project from Git so Vercel and Cloud do not both deploy the same push. Vercel deployment protection is removed by the cutover. The `vercel.json` cron dies with Vercel — replace it per §4.6.
7. Optional Cloud UI consistency: `src/build-history.js` (`MANAGED`) and `src/build-receipts.js` service lists may need `linear-mail` added so its history renders. Never edit a test to make a guard pass.

Gotchas that are already documented and must be respected:
- A change to `service-deploy.sh` takes effect **one deploy late** — bash holds the inode it opened when the script self-updates. Verify the new step's marker in `/tmp/agent-deploy-linear-mail.log`; a green receipt alone does not prove the new code ran.
- A failed post-build deploy is rolled back to the previous verified image and reported as `rolled_back` only after that image is confirmed running.

Verify the deploy path end-to-end: push a harmless commit → confirm the `auto:deploy` row appears in Cloud → agent claims it → running container image ID equals the image just built → receipt `running`. No secrets in logs or chat.

---

## 5. Work stream C — embed bridge and tenant isolation

This is a **separate, additive mode**. No credentials or tokens in URLs.

1. **Signed embed token (Console side, separate repo):** mint a short-lived HMAC token with `clientId`, admin `userId`, `email`, `exp`, `nonce`, `impersonating`. Use a dedicated secret in the Console box `.env` (mode 600). The token is delivered to the iframe with `postMessage`, **not** in the URL (avoids logs/referrers).
2. **Handshake**: iframe loads `?embed=1`; parent posts the token to a fixed origin; child validates `event.origin` against an explicit allowlist, verifies signature + expiry, finds/creates the Linear Mail `User` for that email, and starts a scoped session. Normal Google OAuth sign-in stays untouched for standalone.
3. **Tenant isolation in Linear Mail (hard dependency — do this before any tenant credential is onboarded)**: add a tenant identifier to `User`/`Account`/`Alias`/`SmtpCredential`/`SentMessage`/`EmailTracking`/`ScheduledTask`/`Label`/`Filter`/`AuditRule` (or a single tenant owner row) and scope **every** query by it. A Console admin for tenant A must never see tenant B's linked accounts, aliases, credentials, or mail. Test the negative case explicitly. Linear Mail today has only one user's identity set; giving a tenant access to `SmtpCredential` before this exists is unsafe.
   - **Tenant-owned relay onboarding:** after isolation, each tenant verifies their own domain in their own Resend (or chosen) account and supplies a credential stored encrypted in their tenant-scoped `SmtpCredential`. That same credential serves Console's `client_integrations` for nodemailer. Our Resend credential remains separate and may serve the Console platform fallback (`PLATFORM_SMTP_*`) — see `REVIEW.md` §4F and migration plan §8. Inbound stays Cloudflare Email Routing → the tenant's Gmail; Linear Mail reads via the tenant's connected Google account.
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
- [ ] Verified in the owner's real Edge profile **from inside Console**, not just curl. Zero console errors.
- [ ] Docs updated in the same session: this repo's `REVIEW.md` / `README.md` / `DESIGN.md` as affected, the migration plan if decisions change, and `linear-console/AGENTS.md` + `APP_STRUCTURE.md` for the embed row.
- [ ] No secret values appeared in any response, log, commit message, or file.

---

## 8. Owner actions and decisions — present, do not pre-empt

1. **Relay go-ahead (new, highest priority):** approve Resend signup + verification of `nanoliss.com` and `linearventures.in`, and the Cloudflare SPF/DKIM records (present exact values, never execute). OCI is the fallback only if the controlled test fails. No credential, alias re-link, or send until this is approved.
2. DNS A-record repoint for `mail.linearventures.in` (Vercel → Ashburn).
3. GitHub App must include `nitesh28688/gmail-organizer` in its installation so push webhooks reach Linear Cloud; Vercel's Git integration for that project must be disconnected/paused.
4. Caddy vhost addition (backup-first) and DB creation in `pg-mirror`.
5. Transfer of env values from Vercel to the box `.env`, and ownership/rotation of `SMTP_CREDENTIAL_KEY` and the new embed-signing secret.
6. Cron choice: systemd timer vs cron-job.org.
7. Pub/Sub wiring choice after Vercel removal.
8. **Which tenant pilots the embed** — *open owner decision*. Recommendation: start with the owner-controlled `nanoliss.com` tenant and prove isolation before exposing it to any customer tenant.
9. **Impersonation policy in embedded mail** — *open owner decision*. Recommendation: read-only (send blocked) in a Console support session; enforce server-side from the token's `impersonating` flag.
10. **Where the mail panel lives inside Console** — *open owner decision*. Recommendation: a new top-level "Mail" nav item rather than nesting it under Inbox, so the iframe gets a stable panel width.
11. Git-history rewrite for the old `prisma/dev.db` token data (separate destructive approval).

Do not buy anything, change MX, email a customer, or rewrite history without a fresh explicit "yes".

---

## 9. Report back format

When done or blocked, report: what changed (files/commits), test/lint/build results, live verification evidence (URLs, status codes, `From:` header, zero console errors), which owner actions remain, and any open question. State clearly which claims are **measured** versus inferred. If something could not be verified, say so rather than assuming success.