# Linear Mail sign-in allowlist (authoritative)

## Current owner

Owner access is **`OWNER_EMAILS`** on `/home/ubuntu/linear-mail/.env` on Ashburn. Current owners:

- `nanoliss.in@gmail.com`
- `linearventures.in@gmail.com`
- `shool007@gmail.com`

An owner opens **Settings → Sign-in access** (`app/settings/AllowedEmailsPanel.js`) and sees their signed-in email, `env` vs `database` entries, and an owner-only admin panel. `OWNER_EMAILS` falls back to `ALLOWED_EMAILS`; if both are empty, single-user mode is `isOwnerEmail() === true`, but production is restricted.

## Allowed sign-ins

`callbacks.signIn` in `app/api/auth/[...nextauth]/route.js` checks, in order:

1. `ALLOWED_EMAILS` (env bootstrap, case-insensitive).
2. `ALLOWED_EMAIL_DOMAINS` (env bootstrap; `@domain` matching, no wildcards in the domain itself).
3. Active `AllowedEmail` rows in Postgres (`email`, `active`), read with `systemPrisma`.

If no env allowlist and no DB row exists, backwards-compatible mode allows anyone; **do not use that in production**. `allowDangerousEmailAccountLinking=false`; a second Google account is not silently merged.

Owner API (`app/api/admin/allowed-emails/route.js`, `lib/owner.js`):

- `GET /api/admin/allowed-emails`
- `POST /api/admin/allowed-emails` `{ "email": "..." }` — normalize lowercase, validate, `upsert`, `active=true`, `createdBy`.
- `DELETE /api/admin/allowed-emails` `{ "email": "..." }` — `active=false`; env entries are removed on the box, not here.

DB additions take effect on next sign-in with no `.env` edit/restart. Env entries remain `env`; database entries remain `database`. No auto-allow of arbitrary first-time sign-ins.

## `AllowedEmail` storage + RLS

Prisma model `AllowedEmail` (`prisma/schema.prisma`): `id`, `email @unique`, `active`, `createdAt`, `createdBy`. Global auth/bootstrap table, not tenant data. Migration `prisma/migrations/20261202000000_allowed_email_allowlist/migration.sql`. `FORCE ROW LEVEL SECURITY`; only `system_bootstrap TO lm_system`; no `linear_mail_app`/`lm_app` grants; `tenantPrisma` blocks `allowedEmail`. `systemPrisma` uses `SET LOCAL ROLE lm_system`, `NOBYPASSRLS`.

## Sign-in token/scope persistence

next-auth v4 calls `linkAccount` only on first link. `events.signIn` always persists fresh Google data with `lib/auth-account.js`: `gmailAddress`, `scope`, `access_token`, `refresh_token`, `expires_at`/`expires_in`, `token_type`, `id_token`, `session_state`, `refresh_token_expires_in`. Optional omitted tokens do not wipe stored tokens. `DELETE /api/gmail/disconnect` clears tokens/metadata but keeps `Account`, no `OAuthAccountNotLinked`, no alias/SMTP cascade. Tokenless accounts are excluded.

## Google `gmail.modify`, permanent delete, scaling

**Restricted allowlist is separate from Google `gmail.modify`.** Production requests only `openid email profile https://www.googleapis.com/auth/gmail.modify`, `GMAIL_SENDAS_SCOPES=false`, no `gmail.settings.*`. `gmail.modify`: read/compose/send/label/archive/trash/drafts; **not immediate permanent deletion bypassing trash**. Permanent delete would require `https://mail.google.com/` (also restricted; least privilege says don't request). Therefore **no `Delete forever` / `gmail.users.messages.batchDelete`**; `app/api/gmail/delete` safely moves to trash; Trash uses `/api/gmail/untrash` to restore. `app/api/gmail/trash` + `/api/gmail/untrash` cover trash/untrash. Single `Delete` is `Trash`. Multi-select `/api/gmail/trash` uses `batchModify`, `TRASH`, `INBOX`, clears selection after success, toasts selected count; on `hover:none`/mobile `.lm-row-actions` are visible + selected rows reveal actions + bulk bar.

**Scaling:** not an `ALLOWED_EMAILS` limit. `gmail.modify` is restricted/sensitive; users must grant it, and the app needs Google verification + CASA/`Additional requirements` (and keep `gmail.modify` scope matching). Once verified, unlimited users can sign in if allowlist/domain allows. Owners can keep `ALLOWED_EMAILS` + `AllowedEmail`, use `ALLOWED_EMAIL_DOMAINS`, or use invite-style DB entries; no auto-allow. Open allowlist + verified `gmail.modify` is possible but not recommended for a sensitive mail app. `OWNER_EMAILS` still restricts SMTP writes.

**Not organizing mail without `gmail.modify`:** read/write/label/archive/trash/send require it; no `gmail.settings.*`, `gmail.settings.basic`, `gmail.settings.sharing`. Console embed origins `EMBED_PARENT_ORIGINS` are separate; they don't grant OAuth scopes. Google `6/100` unapproved restricted user cap is separate from Linear Mail allowlist.

## Related docs

- `README.md`, `AGENTS.md`, `REVIEW.md`, `CLAUDE.md` point here for allowlist.
- `app/privacy/page.js`, `app/terms/page.js`, `LINEAR-MAIL-EMBED-PROMPT.md`, `GMAIL-SEND-AS-2027-MIGRATION-PLAN.md`, `C:\Users\mulch\Downloads\Projects\GMAIL-SEND-AS-2027-MIGRATION-PLAN.md`.
