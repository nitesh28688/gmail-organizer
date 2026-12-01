-- Work Stream C: fail-closed Postgres Row Level Security for tenant isolation.
-- The 20261201000000_init migration already creates the schema (including the
-- Tenant table, tenantId columns, FKs and indexes). This migration only adds
-- RLS enforcement; it must stay additive and idempotent.

-- A dedicated non-login role for least-privilege reporting. The application
-- connects as its own LOGIN role (linear_mail_app), which is NOT a superuser
-- and has NO BYPASSRLS, so FORCE ROW LEVEL SECURITY below applies to it too.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lm_app') THEN
    CREATE ROLE lm_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

-- One policy per tenant-scoped table. current_setting(..., true) returns NULL
-- when app.current_tenant_id is unset, so a query without a tenant context
-- matches no rows and no writes pass WITH CHECK. No TO clause means the policy
-- applies to every non-superuser role, including the table owner (FORCE RLS).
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
      'CREATE POLICY tenant_isolation ON %I FOR ALL ' ||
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
