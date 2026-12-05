-- Allow the same Google account to be linked in more than one tenant
-- profile (standalone Linear Mail + Console embed derived user).
-- Uniqueness was global on (provider, providerAccountId); scope it per
-- tenant. Owner policy 2026-12-05: multiple sessions allowed — linking
-- in one place must not sign out or block the other.
-- Idempotent: safe to re-run if applied by hand before prisma migrate.
DROP INDEX IF EXISTS "Account_provider_providerAccountId_key";
CREATE UNIQUE INDEX IF NOT EXISTS "Account_tenantId_provider_providerAccountId_key"
  ON "Account"("tenantId", "provider", "providerAccountId");
