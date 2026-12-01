-- Per-user tenant isolation, user-scoped Postgres RLS (app.current_tenant_id +
-- app.current_user_id), explicit system bootstrap role (lm_system, NOBYPASSRLS),
-- tenant-scoped User.email uniqueness, and RLS/hot-query indexes.

-- 1. Explicit, audited NOLOGIN role for systemPrisma (NextAuth adapter, cron
-- scan, Pub/Sub webhook, tracking pixel, bootstrap tenant/user lookup).
-- NEVER granted BYPASSRLS; linear_mail_app receives it WITH INHERIT FALSE so
-- normal app queries never inherit system access without SET LOCAL ROLE lm_system.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lm_system') THEN
    CREATE ROLE lm_system NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO lm_system;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO lm_system;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO lm_system;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'linear_mail_app')
     AND NOT EXISTS (
       SELECT 1
       FROM pg_auth_members m
       JOIN pg_roles r ON r.oid = m.roleid
       JOIN pg_roles u ON u.oid = m.member
       WHERE r.rolname = 'lm_system' AND u.rolname = 'linear_mail_app'
     ) THEN
    EXECUTE 'GRANT lm_system TO linear_mail_app WITH INHERIT FALSE, SET TRUE';
  END IF;
END
$$;

-- 2. Resolve User.email global @unique collision across tenants: keep uniqueness
-- scoped to (tenantId, email) and index email for fast standalone lookup.
DROP INDEX IF EXISTS "User_email_key";
CREATE UNIQUE INDEX IF NOT EXISTS "User_tenantId_email_key" ON "User"("tenantId", "email");
CREATE INDEX IF NOT EXISTS "User_email_idx" ON "User"("email");

-- 3. Additive indexes for RLS predicates and hot app filters.
CREATE INDEX IF NOT EXISTS "Account_tenantId_userId_idx" ON "Account"("tenantId", "userId");
CREATE INDEX IF NOT EXISTS "Account_userId_provider_idx" ON "Account"("userId", "provider");
CREATE INDEX IF NOT EXISTS "Account_provider_gmailAddress_idx" ON "Account"("provider", "gmailAddress");
CREATE INDEX IF NOT EXISTS "Session_userId_idx" ON "Session"("userId");
CREATE INDEX IF NOT EXISTS "Session_tenantId_userId_idx" ON "Session"("tenantId", "userId");
CREATE INDEX IF NOT EXISTS "Label_userId_idx" ON "Label"("userId");
CREATE INDEX IF NOT EXISTS "Label_tenantId_userId_idx" ON "Label"("tenantId", "userId");
CREATE INDEX IF NOT EXISTS "Filter_userId_idx" ON "Filter"("userId");
CREATE INDEX IF NOT EXISTS "Filter_tenantId_userId_idx" ON "Filter"("tenantId", "userId");
CREATE INDEX IF NOT EXISTS "Alias_tenantId_userId_idx" ON "Alias"("tenantId", "userId");
CREATE INDEX IF NOT EXISTS "Alias_userId_accountId_active_idx" ON "Alias"("userId", "accountId", "active");
CREATE INDEX IF NOT EXISTS "SmtpCredential_tenantId_userId_idx" ON "SmtpCredential"("tenantId", "userId");
CREATE INDEX IF NOT EXISTS "EmailTracking_userId_idx" ON "EmailTracking"("userId");
CREATE INDEX IF NOT EXISTS "EmailTracking_tenantId_userId_idx" ON "EmailTracking"("tenantId", "userId");
CREATE INDEX IF NOT EXISTS "AuditRule_userId_idx" ON "AuditRule"("userId");
CREATE INDEX IF NOT EXISTS "AuditRule_tenantId_userId_idx" ON "AuditRule"("tenantId", "userId");
CREATE INDEX IF NOT EXISTS "SentMessage_tenantId_userId_idx" ON "SentMessage"("tenantId", "userId");
CREATE INDEX IF NOT EXISTS "RateLimitCounter_tenantId_key_idx" ON "RateLimitCounter"("tenantId", "key");
CREATE INDEX IF NOT EXISTS "ScheduledTask_userId_idx" ON "ScheduledTask"("userId");
CREATE INDEX IF NOT EXISTS "ScheduledTask_tenantId_userId_idx" ON "ScheduledTask"("tenantId", "userId");
CREATE INDEX IF NOT EXISTS "ScheduledTask_tenantId_userId_status_executeAt_idx" ON "ScheduledTask"("tenantId", "userId", "status", "executeAt");

-- 4. Atomic per-user tenant backfill inside this migration transaction.
ALTER TABLE "Account" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "Session" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "User" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "Label" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "Filter" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "Alias" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "SmtpCredential" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "EmailTracking" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "AuditRule" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "SentMessage" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "RateLimitCounter" DISABLE ROW LEVEL SECURITY;
ALTER TABLE "ScheduledTask" DISABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  u RECORD;
  new_tid TEXT;
BEGIN
  FOR u IN SELECT "id", "email" FROM "User" WHERE "tenantId" = 'tenant_default'
  LOOP
    new_tid := 'tenant_u_' || u."id";
    INSERT INTO "Tenant" ("id", "clientId", "name")
    VALUES (new_tid, 'standalone:' || u."id", COALESCE(u."email", 'Standalone User'))
    ON CONFLICT ("id") DO NOTHING;

    UPDATE "User" SET "tenantId" = new_tid WHERE "id" = u."id";
    UPDATE "Account" SET "tenantId" = new_tid WHERE "userId" = u."id" AND "tenantId" = 'tenant_default';
    UPDATE "Session" SET "tenantId" = new_tid WHERE "userId" = u."id" AND "tenantId" = 'tenant_default';
    UPDATE "Label" SET "tenantId" = new_tid WHERE "userId" = u."id" AND "tenantId" = 'tenant_default';
    UPDATE "Filter" SET "tenantId" = new_tid WHERE "userId" = u."id" AND "tenantId" = 'tenant_default';
    UPDATE "Alias" SET "tenantId" = new_tid WHERE "userId" = u."id" AND "tenantId" = 'tenant_default';
    UPDATE "SmtpCredential" SET "tenantId" = new_tid WHERE "userId" = u."id" AND "tenantId" = 'tenant_default';
    UPDATE "EmailTracking" SET "tenantId" = new_tid WHERE "userId" = u."id" AND "tenantId" = 'tenant_default';
    UPDATE "AuditRule" SET "tenantId" = new_tid WHERE "userId" = u."id" AND "tenantId" = 'tenant_default';
    UPDATE "SentMessage" SET "tenantId" = new_tid WHERE "userId" = u."id" AND "tenantId" = 'tenant_default';
    UPDATE "ScheduledTask" SET "tenantId" = new_tid WHERE "userId" = u."id" AND "tenantId" = 'tenant_default';
  END LOOP;
END
$$;

-- 5. Fail-closed user + tenant RLS policies + explicit lm_system bootstrap policy.
DROP POLICY IF EXISTS tenant_isolation ON "User";
DROP POLICY IF EXISTS user_tenant_isolation ON "User";
DROP POLICY IF EXISTS system_bootstrap ON "User";
ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "User" FORCE ROW LEVEL SECURITY;
CREATE POLICY user_tenant_isolation ON "User" FOR ALL
  USING (
    "tenantId" = current_setting('app.current_tenant_id', true)
    AND "id" = current_setting('app.current_user_id', true)
  )
  WITH CHECK (
    "tenantId" = current_setting('app.current_tenant_id', true)
    AND "id" = current_setting('app.current_user_id', true)
  );
CREATE POLICY system_bootstrap ON "User" FOR ALL TO lm_system
  USING (true)
  WITH CHECK (true);

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'Account', 'Session', 'Label', 'Filter', 'Alias',
    'SmtpCredential', 'EmailTracking', 'AuditRule', 'SentMessage',
    'ScheduledTask'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format('DROP POLICY IF EXISTS user_tenant_isolation ON %I', t);
    EXECUTE format('DROP POLICY IF EXISTS system_bootstrap ON %I', t);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY user_tenant_isolation ON %I FOR ALL ' ||
      'USING ("tenantId" = current_setting(''app.current_tenant_id'', true) AND "userId" = current_setting(''app.current_user_id'', true)) ' ||
      'WITH CHECK ("tenantId" = current_setting(''app.current_tenant_id'', true) AND "userId" = current_setting(''app.current_user_id'', true))',
      t
    );
    EXECUTE format(
      'CREATE POLICY system_bootstrap ON %I FOR ALL TO lm_system USING (true) WITH CHECK (true)',
      t
    );
  END LOOP;
END
$$;

-- RateLimitCounter has no userId column; keep tenant-scoped + system bootstrap.
DROP POLICY IF EXISTS tenant_isolation ON "RateLimitCounter";
DROP POLICY IF EXISTS system_bootstrap ON "RateLimitCounter";
ALTER TABLE "RateLimitCounter" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RateLimitCounter" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "RateLimitCounter" FOR ALL
  USING ("tenantId" = current_setting('app.current_tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.current_tenant_id', true));
CREATE POLICY system_bootstrap ON "RateLimitCounter" FOR ALL TO lm_system
  USING (true)
  WITH CHECK (true);

-- VerificationToken is system-only (NextAuth adapter via lm_system).
DROP POLICY IF EXISTS system_bootstrap ON "VerificationToken";
ALTER TABLE "VerificationToken" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "VerificationToken" FORCE ROW LEVEL SECURITY;
CREATE POLICY system_bootstrap ON "VerificationToken" FOR ALL TO lm_system
  USING (true)
  WITH CHECK (true);
