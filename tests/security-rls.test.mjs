import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

process.env.SMTP_CREDENTIAL_KEY = process.env.SMTP_CREDENTIAL_KEY || randomBytes(32).toString("base64");
process.env.EMBED_TOKEN_SECRET = process.env.EMBED_TOKEN_SECRET || randomBytes(32).toString("hex");
process.env.CRON_SECRET = process.env.CRON_SECRET || "test-cron-secret-value-not-prod";
process.env.PUBSUB_WEBHOOK_SECRET = process.env.PUBSUB_WEBHOOK_SECRET || "test-pubsub-secret-value-not-prod";

const tenantMod = await import("../lib/tenant.js");
const gmailMod = await import("../lib/gmail.js");
const embedTokenMod = await import("../lib/embed-token.js");
const embedOriginsMod = await import("../lib/embed-origins.mjs");
const webhookAuthMod = await import("../lib/webhook-auth.js");

test("lib/tenant.js has no globalThis request identity fallback or enterWith", () => {
  const src = fs.readFileSync(path.resolve("lib/tenant.js"), "utf8");
  assert.doesNotMatch(src, /setGlobalCtx/);
  assert.doesNotMatch(src, /linear-mail\.tenant-context/);
  assert.doesNotMatch(src, /enterWith/);
  assert.equal(globalThis[Symbol.for("linear-mail.tenant-context")], undefined);
});

test("tenantPrisma and assertWritableRequest fail closed with no tenant/user context", async () => {
  assert.equal(tenantMod.currentTenant(), null);
  await assert.rejects(
    () => tenantMod.tenantPrisma.account.findMany(),
    /Tenant context required for database access/,
  );
  await assert.rejects(
    () => tenantMod.tenantPrisma.user.findUnique({ where: { id: "u1" } }),
    /Tenant context required for database access/,
  );
  assert.throws(
    () => tenantMod.assertWritableRequest(),
    /Tenant context required for write action/,
  );
  assert.throws(
    () => tenantMod.runWithTenant({ tenantId: "t1" }, () => {}),
    /Tenant and user context required/,
  );
  assert.throws(
    () => tenantMod.runWithTenant({ userId: "u1" }, () => {}),
    /Tenant and user context required/,
  );
});

test("tenantPrisma blocks system-only models and raw dollar methods", async () => {
  assert.throws(
    () => tenantMod.tenantPrisma.tenant.findMany(),
    /System-only model access denied/,
  );
  assert.throws(
    () => tenantMod.tenantPrisma.verificationToken.findFirst(),
    /System-only model access denied/,
  );
  assert.throws(
    () => tenantMod.tenantPrisma.allowedEmail.findMany(),
    /System-only model access denied/,
  );
  assert.throws(
    () => tenantMod.tenantPrisma.$queryRaw`SELECT 1`,
    /Direct \$queryRaw calls are not allowed/,
  );
  assert.throws(
    () => tenantMod.tenantPrisma.$transaction(async () => {}),
    /Direct \$transaction calls are not allowed/,
  );
});

test("concurrent interleaved runWithTenant contexts never leak across users/tenants", async () => {
  const results = await Promise.all(
    Array.from({ length: 24 }, (_, idx) => {
      const isA = idx % 2 === 0;
      const ctx = isA
        ? { tenantId: "tenant_a", userId: "user_a", email: "a@example.com", impersonating: false }
        : { tenantId: "tenant_b", userId: "user_b", email: "b@example.com", impersonating: true };

      return tenantMod.runWithTenant(ctx, async () => {
        await new Promise((r) => setTimeout(r, (24 - idx) % 7));
        const first = tenantMod.currentTenant();
        await Promise.resolve();
        const nested = await Promise.all([
          Promise.resolve().then(() => tenantMod.currentTenant()),
          new Promise((r) => setTimeout(() => r(tenantMod.currentTenant()), 3)),
        ]);
        return { expected: ctx, first, nested };
      });
    }),
  );

  for (const r of results) {
    assert.equal(r.first.tenantId, r.expected.tenantId);
    assert.equal(r.first.userId, r.expected.userId);
    assert.equal(r.first.impersonating, r.expected.impersonating);
    for (const n of r.nested) {
      assert.equal(n.tenantId, r.expected.tenantId);
      assert.equal(n.userId, r.expected.userId);
    }
  }
  assert.equal(tenantMod.currentTenant(), null);
});

test("scopeQueryArgs injects tenantId and userId case-insensitively and blocks cross-user/tenant tampering", () => {
  for (const model of ["account", "Account", "smtpCredential", "SmtpCredential"]) {
    const q = tenantMod.scopeQueryArgs(model, "findMany", { where: { userId: "victim", provider: "google" } }, "t1", "u1");
    assert.deepEqual(q.where, {
      AND: [
        { userId: "victim", provider: "google" },
        { tenantId: "t1", userId: "u1" },
      ],
    });
  }

  const uq = tenantMod.scopeQueryArgs("user", "findFirst", { where: { id: "victim" } }, "t1", "u1");
  assert.deepEqual(uq.where, {
    AND: [
      { id: "victim" },
      { tenantId: "t1", id: "u1" },
    ],
  });

  const rq = tenantMod.scopeQueryArgs("rateLimitCounter", "findMany", {}, "t1", "u1");
  assert.deepEqual(rq.where, { tenantId: "t1" });

  const created = tenantMod.scopeQueryArgs("alias", "create", { data: { sendAsEmail: "a@b.com" } }, "t1", "u1");
  assert.equal(created.data.tenantId, "t1");
  assert.equal(created.data.userId, "u1");

  assert.throws(
    () => tenantMod.scopeQueryArgs("alias", "create", { data: { tenantId: "t2", userId: "u1" } }, "t1", "u1"),
    /Cross-tenant access denied/,
  );
  assert.throws(
    () => tenantMod.scopeQueryArgs("alias", "create", { data: { tenantId: "t1", userId: "u2" } }, "t1", "u1"),
    /Cross-user access denied/,
  );
  assert.throws(
    () => tenantMod.scopeQueryArgs("account", "update", { where: { id: "a1" }, data: { userId: "u2" } }, "t1", "u1"),
    /Cross-user access denied/,
  );

  assert.throws(
    () => tenantMod.assertTenantOwned({ tenantId: "t1", userId: "u1" }, { tenantId: "t2", userId: "u1" }),
    /Cross-tenant access denied/,
  );
  assert.throws(
    () => tenantMod.assertTenantOwned({ tenantId: "t1", userId: "u1" }, { tenantId: "t1", userId: "u2" }),
    /Cross-user access denied/,
  );
  assert.throws(
    () => tenantMod.assertTenantOwned({ tenantId: "t1", userId: "u1" }, { tenantId: "t1", id: "u2" }),
    /Cross-user access denied/,
  );
});

test("impersonating session blocks DB writes, assertWritableRequest, and sendEmail", async () => {
  await tenantMod.runWithTenant(
    { tenantId: "t1", userId: "u1", email: "u1@example.com", impersonating: true, source: "embed" },
    async () => {
      assert.throws(() => tenantMod.assertWritableRequest(), /Read-only session/);
      await assert.rejects(
        () => tenantMod.tenantPrisma.alias.create({ data: { sendAsEmail: "x@example.com" } }),
        (err) => tenantMod.isReadOnlyError(err),
      );
      await assert.rejects(
        () => tenantMod.tenantPrisma.user.update({ where: { id: "u1" }, data: { signature: "x" } }),
        (err) => tenantMod.isReadOnlyError(err),
      );
      await assert.rejects(
        () => gmailMod.sendEmail("u1", "acc1", { to: "a@b.com", subject: "hi", body: "test" }),
        (err) => tenantMod.isReadOnlyError(err),
      );
    },
  );
});

test("embed token, replay protection, session round-trip, and origin allowlist fail closed", () => {
  embedTokenMod.resetNoncesForTests();

  assert.equal(embedOriginsMod.isAllowedParentOrigin("https://console.linearventures.in"), true);
  assert.equal(embedOriginsMod.isAllowedParentOrigin("https://evil.example.com"), false);
  assert.equal(embedOriginsMod.isAllowedParentOrigin("http://console.linearventures.in"), false);
  assert.equal(embedOriginsMod.isAllowedParentOrigin("*"), false);

  const token = embedTokenMod.signEmbedToken({
    clientId: "nanoliss",
    userId: "admin_1",
    email: "nanoliss.in@gmail.com",
    impersonating: true,
  });
  const verified = embedTokenMod.verifyEmbedToken(token);
  assert.equal(verified.clientId, "nanoliss");
  assert.equal(verified.impersonating, true);

  const [body, sig] = token.split(".");
  assert.equal(embedTokenMod.verifyEmbedToken(`${body}.tampered${sig.slice(8)}`), null);

  const expired = embedTokenMod.signEmbedToken(
    { clientId: "nanoliss", userId: "admin_1", email: "nanoliss.in@gmail.com" },
    Date.now() - 10 * 60 * 1000,
  );
  assert.equal(embedTokenMod.verifyEmbedToken(expired), null);

  assert.equal(embedTokenMod.consumeNonce(verified.nonce, verified.exp * 1000), true);
  assert.equal(embedTokenMod.consumeNonce(verified.nonce, verified.exp * 1000), false);

  const sessionToken = embedTokenMod.signEmbedSession({
    tenantId: "tenant_abc",
    userId: "u_abc",
    email: "nanoliss.in@gmail.com",
    impersonating: true,
  });
  const sessionPayload = embedTokenMod.verifyEmbedSession(sessionToken);
  assert.equal(sessionPayload.tenantId, "tenant_abc");
  assert.equal(sessionPayload.userId, "u_abc");
  assert.equal(sessionPayload.impersonating, true);
  assert.equal(embedTokenMod.verifyEmbedSession(`${sessionToken}x`), null);

  const savedSecret = process.env.EMBED_TOKEN_SECRET;
  try {
    process.env.EMBED_TOKEN_SECRET = "";
    assert.equal(embedTokenMod.embedSecretConfigured(), false);
  } finally {
    process.env.EMBED_TOKEN_SECRET = savedSecret;
  }
});

test("cron and pubsub webhook auth helpers fail closed", () => {
  assert.equal(webhookAuthMod.verifyCronAuthorization("", "secret-value"), false);
  assert.equal(webhookAuthMod.verifyCronAuthorization("Bearer wrong", "secret-value"), false);
  assert.equal(webhookAuthMod.verifyCronAuthorization("Bearer secret-value", ""), false);
  assert.equal(webhookAuthMod.verifyCronAuthorization("Bearer secret-value", "secret-value"), true);

  assert.equal(webhookAuthMod.verifyPubsubAuthorization("", "pubsub-secret"), false);
  assert.equal(webhookAuthMod.verifyPubsubAuthorization("wrong", "pubsub-secret"), false);
  assert.equal(webhookAuthMod.verifyPubsubAuthorization("pubsub-secret", ""), false);
  assert.equal(webhookAuthMod.verifyPubsubAuthorization("pubsub-secret", "pubsub-secret"), true);
});
