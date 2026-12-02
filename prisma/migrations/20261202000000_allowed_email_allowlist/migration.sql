-- Owner-managed global sign-in allowlist. This is bootstrap/auth metadata, not
-- tenant data: it is readable/writable only through lm_system (systemPrisma).
-- Env ALLOWED_EMAILS/ALLOWED_EMAIL_DOMAINS remain the bootstrap fallback.

CREATE TABLE IF NOT EXISTS "AllowedEmail" (
  "id" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdBy" TEXT,
  CONSTRAINT "AllowedEmail_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AllowedEmail_email_key" ON "AllowedEmail"("email");
CREATE INDEX IF NOT EXISTS "AllowedEmail_active_idx" ON "AllowedEmail"("active");

ALTER TABLE "AllowedEmail" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AllowedEmail" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "system_bootstrap" ON "AllowedEmail";
CREATE POLICY "system_bootstrap" ON "AllowedEmail" FOR ALL TO lm_system
  USING (true)
  WITH CHECK (true);

REVOKE ALL ON "AllowedEmail" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'linear_mail_app') THEN
    EXECUTE 'REVOKE ALL ON TABLE "AllowedEmail" FROM linear_mail_app';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'lm_app') THEN
    EXECUTE 'REVOKE ALL ON TABLE "AllowedEmail" FROM lm_app';
  END IF;
END
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON "AllowedEmail" TO lm_system;
