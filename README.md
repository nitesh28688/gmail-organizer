# Linear Mail (gmail-organizer-web)

Multi-account Gmail organizer for the Linear Ventures mailboxes (nanoliss,
TCS, sohini, manish). Two halves:

- **The web app** (this repo root): Next.js 16 + Prisma + next-auth. Sign in
  with a Google account, audit the inbox against preset rules, apply
  labels/filters, renew Gmail `watch` subscriptions per account (cron), and
  browse mail with sent-folder auto-refresh.
- **`cli/`** — the original Node CLI toolkit (moved in from the sibling
  `gmail-organizer` folder on 2026-11-13): per-account OAuth bootstrap
  (`auth*.js`), `setup.js` (labels/filters/send-as aliases), audit and
  bulk-organize scripts. Run from inside `cli/`: `npm install`, then
  `node auth.js`, `node setup.js`, `node audit.js --dry-run`. Its README
  documents the full flow.

## Secrets and configuration

Never committed, all git-ignored: `.env`/`.env.local` (root, app), `*.db`, and
in `cli/`: `credentials.json` + `token*.json` (per-account OAuth tokens).
`prisma/dev.db` contained token-shaped data in history and has been untracked;
purging it from git history is a separate owner-approved action.

Required in production: `DATABASE_URL` (`postgresql://…`), `POSTGRES_URL`,
`NEXTAUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, a canonical
`APP_URL` or `NEXTAUTH_URL`, `CRON_SECRET` (cron bearer; box cron now), and
`PUBSUB_WEBHOOK_SECRET` (Pub/Sub push header) if webhooks are enabled.
Optional hardening: `ALLOWED_EMAILS` / `ALLOWED_EMAIL_DOMAINS` (sign-in
allowlist), `OWNER_EMAILS` (SMTP credential writes; owner list), `GMAIL_SENDAS_SCOPES=false`
to drop send-as OAuth scopes, and `SMTP_CREDENTIAL_KEY` (base64 32-byte AES key)
to enable third-party SMTP aliases. Secrets are referenced by location only —
never printed or committed. Re-consenting updates the stored Google scope and
tokens on every sign-in; disconnect clears tokens without deleting the `Account`
row (no `OAuthAccountNotLinked` lockout or alias/SMTP cascade).

Owners can manage sign-in access in Settings → Sign-in access (`/api/admin/allowed-emails`).
The global `AllowedEmail` table is system-only (`lm_system`); `ALLOWED_EMAILS` /
`ALLOWED_EMAIL_DOMAINS` remain env bootstrap fallbacks and require a container
restart to change. DB entries take effect on the next sign-in with no restart.
**Authoritative allowlist doc:** `docs/sign-in-allowlist.md`. `gmail.modify`
cannot permanently delete; no `Delete forever` is offered.

## From identities and SMTP

The composer's From list comes from the `Alias` table, not Gmail Send-as.
`GET /api/gmail/alias` seeds that table from Gmail's send-as API once per
account, then it becomes the source of truth. `GMAIL_HOSTED` aliases send via
the Gmail API; `SMTP` aliases send via an encrypted `SmtpCredential` created
through owner-only `POST /api/settings/smtp`. No client-supplied From is
trusted. Scheduled sends resolve the identity at execution time.

The credential still authenticates at `smtp.gmail.com`, so custom `From:` works
today only while Gmail Send-as verification exists. **Not fully migrated** —
owner decision 2026-12-04 makes **Amazon SES** (one central account, à la carte,
SES Tenants) the default outbound relay for Linear Mail and Linear Console,
superseding the 2026-12-01 Resend-first / OCI-fallback decision as the default.
Authority: `GMAIL-SEND-AS-2027-MIGRATION-PLAN.md` §6A; decision record
`REVIEW.md` §4J (§4E/§4F remain the history; §4F covers the separate Console
exposure). Provisioned + flipped 2026-12-06 — see the SES platform path below.

**SES platform path (PROVISIONED eu-north-1, production granted — flipped 2026-12-06):**
manual replies and composed mail from any alias on a verified storefront domain now
send via the platform Amazon SES credential (server env `SES_SMTP_HOST/PORT/SECURE/
USER/PASS`, values in the box `.env` + the owner's secrets reference — never in-repo).
Routing is **by From domain** (`SES_SMTP_DOMAIN_TENANTS`, e.g.
`nanoliss.com=nanoliss,theclosetstory.com=the-closet-story,linearventures.in=
linear-console-platform`): `sendEmail()` routes any credential-less identity on a
mapped domain through SES — including rows still typed `GMAIL_HOSTED`, no data
migration — injecting `X-SES-TENANT` + `X-SES-CONFIGURATION-SET`
(`linear-console-<tenant>`, Console-aligned naming) into the raw MIME. An SES domain
identity covers **every** address on the domain, so staff aliases (hello@, orders@,
a person's name) need zero per-alias setup. Aliases with their own encrypted
credential are unchanged, and Google-hosted `@gmail.com` identities stay on the
Gmail API path (SES can never send as gmail.com). Header-verified live 2026-12-06:
`dkim=pass` + `dmarc=pass` for both `@nanoliss.com` and `@theclosetstory.com` manual
sends.

**Creating an alias is address + display name (owner decision 2026-12-06 —
Settings → Identities & SMTP, "Automatic" routing):** `@gmail.com` → Google-hosted;
a verified storefront domain → SES (no credential asked); any other free mailbox
(Outlook.com/Hotmail → `smtp-mail.outlook.com:587`, Yahoo → `smtp.mail.yahoo.com:465`,
Zoho, custom) → inline app-password fields with host/port prefilled, saved encrypted
and linked in the same call (`POST /api/gmail/alias` with `type:"AUTO"` + optional
`smtp:{host,port,secure,authUser,secret}`). Receiving for domain aliases needs no
per-alias work where the domain has a Cloudflare Email Routing **catch-all** to the
connected Gmail (enabled 2026-12-06 on `nanoliss.com`, `linearventures.in` and
`theclosetstory.com` — TCS via dashboard since its email token lacks routing-rules
permission; delivery-proven to fresh addresses on all three). Other-domain mailboxes receive at the mailbox itself —
Linear Mail sends as them but does not read those inboxes (Gmail accounts only).
Re-link any existing alias without delete/re-add via `PATCH /api/gmail/alias`
(`type:"AUTO"` resolves from the address) + Settings → Identities & SMTP.
*Staff example:* a team member with his own non-Gmail mailbox (e.g.
`dmvi47@mail.instinct.com`) gets `dmvi47@<tenant-domain>` created here in
seconds — he sends as it via SES from the Console mail embed (no Gmail
needed). Inbound defaults to the tenant Gmail via the domain catch-all;
one literal Cloudflare routing rule delivers straight to his own mailbox
instead (specific rule beats catch-all; one verification click).

## Dev

```bash
npm install        # runs prisma generate
npm run dev        # next dev
npm run build      # local: prisma generate && prisma db push && next build
# production self-host (Ashburn, Docker): npm run build:docker && npx prisma migrate deploy
npm test           # node --test tests/*.test.mjs (MIME, SMTP crypto, concurrency, RLS, embed, webhook auth)
npm run test:e2e   # playwright smoke suite (needs a server + browser install)
```

The local `.env.local` DATABASE_URL is not accepted by Prisma on this machine;
for local build checks prefer `npx next build` (with `NEXTAUTH_URL` set if blank) and report the exact output.

## Deployment

**Self-hosted on Ashburn, not Vercel.** Production is `https://mail.linearventures.in`, container `linear-mail` on `immich_default`, `DATABASE_URL` → `pg-mirror` database `linear_mail`, Caddy vhost. No Vercel deploys; Vercel Git integration disconnected and its leftovers (`vercel.json`, local `.vercel/`) removed 2026-12-07; cron runs on the box. **Deploys go through Linear Cloud's service path** (`linear-mail` registered in `linear-cloud`; push to `origin/main`). Schema is applied with committed migrations `npx prisma migrate deploy`, never `prisma db push` on live data. **Postgres RLS is fail-closed** — routes use `withTenantSession`/`runWithTenant` (`AsyncLocalStorage`, no `globalThis` request identity) so `tenantPrisma` sets `app.current_tenant_id` and `app.current_user_id`; `systemPrisma` runs via the explicit `lm_system` role (`NOBYPASSRLS`) for bootstrap/system paths only; never use base `prisma` on tenant-scoped tables. Impersonated embed sessions enforce read-only across `tenantPrisma` writes, Gmail API mutations (`readOnlyGmail`), and SMTP sends (`assertWritableRequest`). Public legal pages live at `/privacy` and `/terms`; both name `support@linearventures.in` as the contact (2026-12-10, previously a personal Gmail address). Scheduled backups run via `/home/ubuntu/pg/linear_mail_backup.sh` (`15 4,16 * * *`) to R2 (`lv-db-backups/linear-mail/`) and Mumbai (`/home/ubuntu/backups/linear-mail-db/`). See `REVIEW.md` §4G and §4I. (Historical note: this app was previously hosted on Vercel; old messages were not migrated.)

## Review

`REVIEW.md` is the point-in-time full review (2026-11-30): measured build/runtime baseline, severity-ranked findings across security, mail path, UI, and the SMTP migration, plus the phased revamp plan. Mail policy stays authoritative in the migration plan linked from `AGENTS.md`.

See [DESIGN.md](DESIGN.md) for the Linear Mail design system: tokens, primitives, dark-mode contract, accessibility and responsive rules, and icon generation.

## Agents

Project agents live in `.opencode/agents/` and are declared in `AGENTS.md`.
Use the `subagent` tool with: `mail-architect` (Gmail/SMTP send path),
`security-auditor` (auth and API routes), `ui-designer` (layout and design
system), `nextjs-16-guide` (local Next 16 docs and build rules). `revamp-builder`
implements approved changes with lint/build and same-session doc gates. The four
review agents are read-only.
