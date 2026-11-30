-- Work Stream C: multi-tenancy + fail-closed Postgres Row Level Security.
-- Additive only: the 20261201000000_init migration is never edited.

-- The app role is deliberately non-superuser and without BYPASSRLS. The owner
-- provisions a LOGIN role in pg-mirror and grants it this role; DATABASE_URL
-- must use that login role. A misconfigured owner/superuser connection sees no
-- rows because FORCE ROW LEVEL SECURITY is set below (fail closed).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lm_app') THEN
    CREATE ROLE lm_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

CREATE TABLE "Tenant" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "name" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Tenant_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Tenant_clientId_key" ON "Tenant"("clientId");

INSERT INTO "Tenant" ("id", "clientId", "name")
VALUES ('tenant_default', 'standalone', 'Standalone')
ON CONFLICT ("clientId") DO NOTHING;

-- Existing single-user rows belong to the deterministic default tenant.
ALTER TABLE "Account" ADD COLUMN "tenantId" TEXT NOT NULL DEFAULT 'tenant_default';
ALTER TABLE "Session" ADD COLUMN "tenantId" TEXT NOT NULL DEFAULT 'tenant_default';
ALTER TABLE "User" ADD COLUMN "tenantId" TEXT NOT NULL DEFAULT 'tenant_default';
ALTER TABLE "Label" ADD COLUMN "tenantId" TEXT NOT NULL DEFAULT 'tenant_default';
ALTER TABLE "Filter" ADD COLUMN "tenantId" TEXT NOT NULL DEFAULT 'tenant_default';
ALTER TABLE "Alias" ADD COLUMN "tenantId" TEXT NOT NULL DEFAULT 'tenant_default';
ALTER TABLE "SmtpCredential" ADD COLUMN "tenantId" TEXT NOT NULL DEFAULT 'tenant_default';
ALTER TABLE "EmailTracking" ADD COLUMN "tenantId" TEXT NOT NULL DEFAULT 'tenant_default';
ALTER TABLE "AuditRule" ADD COLUMN "tenantId" TEXT NOT NULL DEFAULT 'tenant_default';
ALTER TABLE "SentMessage" ADD COLUMN "tenantId" TEXT NOT NULL DEFAULT 'tenant_default';
ALTER TABLE "RateLimitCounter" ADD COLUMN "tenantId" TEXT NOT NULL DEFAULT 'tenant_default';
ALTER TABLE "ScheduledTask" ADD COLUMN "tenantId" TEXT NOT NULL DEFAULT 'tenant_default';

ALTER TABLE "Account" ADD CONSTRAINT "Account_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Session" ADD CONSTRAINT "Session_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "User" ADD CONSTRAINT "User_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Label" ADD CONSTRAINT "Label_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Filter" ADD CONSTRAINT "Filter_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Alias" ADD CONSTRAINT "Alias_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SmtpCredential" ADD CONSTRAINT "SmtpCredential_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EmailTracking" ADD CONSTRAINT "EmailTracking_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AuditRule" ADD CONSTRAINT "AuditRule_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SentMessage" ADD CONSTRAINT "SentMessage_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RateLimitCounter" ADD CONSTRAINT "RateLimitCounter_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ScheduledTask" ADD CONSTRAINT "ScheduledTask_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "Account_tenantId_idx" ON "Account"("tenantId");
CREATE INDEX "Session_tenantId_idx" ON "Session"("tenantId");
CREATE INDEX "User_tenantId_idx" ON "User"("tenantId");
CREATE INDEX "Label_tenantId_idx" ON "Label"("tenantId");
CREATE INDEX "Filter_tenantId_idx" ON "Filter"("tenantId");
CREATE INDEX "Alias_tenantId_idx" ON "Alias"("tenantId");
CREATE INDEX "SmtpCredential_tenantId_idx" ON "SmtpCredential"("tenantId");
CREATE INDEX "EmailTracking_tenantId_idx" ON "EmailTracking"("tenantId");
CREATE INDEX "AuditRule_tenantId_idx" ON "AuditRule"("tenantId");
CREATE INDEX "SentMessage_tenantId_idx" ON "SentMessage"("tenantId");
CREATE INDEX "RateLimitCounter_tenantId_idx" ON "RateLimitCounter"("tenantId");
CREATE INDEX "ScheduledTask_tenantId_idx" ON "ScheduledTask"("tenantId");

-- One policy per tenant-scoped table. current_setting(..., true) returns NULL
-- when app.current_tenant_id is unset, so a query without a tenant context
-- matches no rows and no writes pass WITH CHECK. FORCE applies RLS to the
-- table owner too; nothing depends on superuser/BYPASSRLS behaviour.
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'Account', 'Session', 'User', 'Label', 'Filter', 'Alias',
    'SmtpCredential', 'EmailTracking', 'AuditRule', 'SentMessage',
    'RateLimitCounter', 'ScheduledTask'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I FOR ALL TO lm_app ' ||
      'USING ("tenantId" = current_setting(''app.current_tenant_id'', true)) ' ||
      'WITH CHECK ("tenantId" = current_setting(''app.current_tenant_id'', true))',
      t
    );
  END LOOP;
END
$$;

GRANT USAGE ON SCHEMA public TO lm_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO lm_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO lm_app;
