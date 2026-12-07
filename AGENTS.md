<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Linear Mail (gmail-organizer-web)

Multi-account Gmail organizer for the Linear Ventures mailboxes. Next.js 16.2.9, React 19.2.4, next-auth v4, Prisma 6.19, Google APIs. Web app at the repo root; the original Node CLI toolkit lives in `cli/` (its own `package.json` and `README.md`).

## Authority and decisions

- **Mail is governed by one authoritative doc:** `C:\Users\mulch\Downloads\Projects\GMAIL-SEND-AS-2027-MIGRATION-PLAN.md`. Point at it; do not copy its tables or decisions into other docs.
- **Owner decision 2026-11-30:** "Everything — fully modern and upgraded", with "Full migration now" selected. This lifts Phase 0 **for code work only** (mail-send-path and SMTP adaptation may be implemented). Still owner-gated: any paid signup/Workspace purchase, any DNS/MX change, and any external send (owner-controlled addresses only, with approval). Do not treat the gate lift as permission for those. See `REVIEW.md` §4 for the phased plan.
- Owner decisions, including ones he declines, are recorded in memory MCP and the authoritative doc. Do not re-litigate settled decisions. **No paid service without a fresh decision.** Brevo is retired. **Fresh owner decision 2026-12-04: Amazon SES — one central account on à la carte pricing with SES Tenants — is the default outbound relay for Linear Mail and Linear Console**, superseding the 2026-12-01 Resend-default / OCI-fallback decision as the default (kept on record). Inbound/storage stays Cloudflare Email Routing → tenant Gmail via `gmail.modify`. Authority: `GMAIL-SEND-AS-2027-MIGRATION-PLAN.md` §6A; decision record `REVIEW.md` §4J (history in §4E/§4F/§4G) + `LINEAR-MAIL-EMBED-PROMPT.md`. **SES PROVISIONED on eu-north-1 + flipped 2026-12-06 (production granted; $1/mo budget guard):** account Linear Ventures `053598201267`; credential in this app's box `.env` (`SES_SMTP_*` names only in docs; values also in the owner's secrets reference §"Amazon SES"). Routing is **by From domain** (`SES_SMTP_DOMAIN_TENANTS`: `nanoliss.com=nanoliss`, `theclosetstory.com=the-closet-story`, `linearventures.in=linear-console-platform` — Console-aligned tenant/config-set naming; `lib/ses-smtp.js` `sesRoutingForAddress`): any credential-less identity on a mapped domain — including rows still typed `GMAIL_HOSTED` — sends via SES SMTP; header-verified live (`dkim=pass`/`dmarc=pass` @nanoliss.com + @theclosetstory.com). Gobble is deliberately unmapped (Workspace already DKIM-aligned); Sohini/Mane/SLU unmapped until joined + DNS-verified. **Alias creation is address + display name** (`type:"AUTO"` server-resolved; other free mailboxes — Outlook/Yahoo/Zoho/custom — connect with an inline SMTP app password, host prefilled). Inbound stays Cloudflare Email Routing → tenant Gmail: catch-all enabled on `nanoliss.com` + `linearventures.in` + `theclosetstory.com` (2026-12-06, so any new @domain alias receives with zero per-alias rules; TCS via dashboard — its email token lacks routing-rules permission, measured). Reading Outlook/Yahoo inboxes in Linear Mail remains out of scope (Gmail accounts only) — sending-as them works via their SMTP.

## Hard rules

- **Secrets:** never print or echo passwords, tokens, API keys or key material into chat, logs, command arguments or screenshots. Reference by location/role only. `.env*`, `cli/credentials.json` and `cli/token*.json` are git-ignored and stay that way. Before any commit, re-read each edited file and scan for leaked values.
- **Repo cleanliness is a standing value:** keep `git status` tidy; do not leave scratch files in the repo. Use `C:\Users\mulch\AppData\Local\Temp\opencode` for temporary output.
- **Assets:** never delete unused image/video assets. Unused means "not currently wired up"; propose repurposing, not culling.
- **Docs stay up to code:** code/infra changes land with README, AGENTS.md, API docs and stale-comment updates in the same session — never deferred to later. One authoritative doc per domain; other docs point at it.
- **External sends:** owner-controlled addresses only, never real customers, and only with explicit approval for anything that sends mail.
- **Browser verification:** always use the Browse MCP (owner's real Edge profile). Never use the in-app browser tool as a fallback. If Browse is asleep, ask the owner to bring Edge to the front, then retry.

## Working rules

- This is Next.js 16 — read `node_modules/next/dist/docs/` before writing code; heed deprecation notices.
- `npm test` runs `node --test tests/*.test.mjs` (MIME safety and SMTP secret encryption). Keep it green with `npm run lint` and `npx next build`.
- `npm run build` runs `npx prisma generate && npx prisma db push && next build` (local convenience; `prisma db push` is a data-loss risk on live data). **Self-host Docker uses `build:docker` = `prisma generate && next build`, and production schema is applied with committed migrations `npx prisma migrate deploy`, not `db push`.** The local `.env.local` DATABASE_URL is reported unusable by Prisma locally; verify before relying on it, and prefer `npx next build` for local checks.
- **Production is self-hosted on Ashburn**, not Vercel. Live `https://mail.linearventures.in`; `DATABASE_URL` points at `pg-mirror` database `linear_mail`; Caddy vhost; **deploys go through Linear Cloud's service path** (`linear-mail` registered). No Vercel deploys (Vercel fully retired; `vercel.json` and local `.vercel/` removed 2026-12-07); cron runs on the box. **Postgres RLS is fail-closed** — routes use `withTenantSession`/`runWithTenant` (`AsyncLocalStorage`, no `globalThis` request identity) so `tenantPrisma` sets both `app.current_tenant_id` and `app.current_user_id`; `systemPrisma` uses explicit `lm_system` role (`NOBYPASSRLS`) for audited bootstrap/system operations only; never use base `prisma` on tenant-scoped tables.
- Google OAuth `Account.scope`/tokens are refreshed on **every** sign-in (`lib/auth-account.js` + `events.signIn`); next-auth v4 only creates `Account` on first link, so re-consent would otherwise leave the old scope. `DELETE /api/gmail/disconnect` clears tokens but keeps the `Account` row (no `OAuthAccountNotLinked` lockout, no alias/SMTP cascade); tokenless accounts are excluded from account lists and cron watch renewal.
- Sign-in allowlist is owner-managed in Settings → Sign-in access; see `docs/sign-in-allowlist.md`. Global `AllowedEmail` table is system-only via `lm_system`, `callbacks.signIn` checks env bootstrap first then active DB entries; DB additions need no env edit/restart. Never auto-allow arbitrary first-time sign-ins. Trash rows/toolbars offer Restore; `gmail.modify` cannot permanently delete, so no `Delete forever`/`batchDelete` is offered. Single `Delete` is `Trash`; multi-select `/api/gmail/trash` `batchModify`, clears selection after success, and works on `hover:none`/mobile (`.lm-row-actions` visible + bulk bar). Gmail `cid:` inline images render from embedded attachment data by `Content-ID`, not broken `<img>` placeholders.
- Backup/restore for `linear_mail`: `/home/ubuntu/pg/linear_mail_backup.sh` (Ashburn cron `15 4,16 * * *`) → R2 `lv-db-backups/linear-mail/` + Mumbai `/home/ubuntu/backups/linear-mail-db/`; see `C:\Users\mulch\Downloads\Projects\Backups\BACKUPS.md`.
- State measurements, not conclusions: report exact file:line evidence and command output; separate what was measured from what was inferred. Never report a doc/summary field as the underlying truth.

## Project agents (`.opencode/agents/`)

Use these via the `subagent` tool:

| Agent | Use for |
|---|---|
| `mail-architect` | Gmail API/send path, aliases, SMTP adaptation design (read-only) |
| `security-auditor` | Auth, authorization, token handling, API route security (read-only) |
| `ui-designer` | Layout, components, design system and revamp proposals (read-only) |
| `nextjs-16-guide` | Local Next 16 docs, deprecations, build/lint compatibility (read-only) |
| `ux-auditor` | Full UI/UX and interaction audit against the classier-design goal (read-only) |
| `revamp-builder` | Implementing approved changes with lint/build and doc gates |

Keep this file, `CLAUDE.md`, `README.md`, and the `cli/` docs accurate as the project changes.
