import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

process.env.SMTP_CREDENTIAL_KEY = randomBytes(32).toString("base64");

const {
  getPlatformSesConfig,
  isGoogleHostedAddress,
  sanitizeSesName,
  sesConfigSetNameFor,
  sesHeadersForTenant,
  sesTenantNameFor,
  injectHeadersIntoRaw,
} = await import("../lib/ses-smtp.js");
const { buildMime } = await import("../lib/gmail.js");

const complete = {
  SES_SMTP_HOST: "email-smtp.us-east-1.amazonaws.com",
  SES_SMTP_USER: "ses-smtp-user-example",
  SES_SMTP_PASS: "secret-value",
};

test("platform SES is off until host, user and pass are all set", () => {
  assert.equal(getPlatformSesConfig({}), null);
  assert.equal(getPlatformSesConfig({ SES_SMTP_HOST: "h" }), null);
  assert.equal(getPlatformSesConfig({ SES_SMTP_HOST: "h", SES_SMTP_USER: "u" }), null);
  assert.equal(getPlatformSesConfig({ SES_SMTP_HOST: "h", SES_SMTP_PASS: "p" }), null);
  assert.equal(getPlatformSesConfig({ ...complete, SES_SMTP_PASS: "  " }), null);
});

test("platform SES config parses port and secure defaults", () => {
  const on587 = getPlatformSesConfig(complete);
  assert.equal(on587.port, 587);
  assert.equal(on587.secure, false);
  assert.equal(getPlatformSesConfig({ ...complete, SES_SMTP_PORT: "465" }).secure, true);
  assert.equal(getPlatformSesConfig({ ...complete, SES_SMTP_PORT: "465", SES_SMTP_SECURE: "false" }).secure, false);
  assert.equal(getPlatformSesConfig({ ...complete, SES_SMTP_PORT: "587", SES_SMTP_SECURE: "true" }).secure, true);
  assert.equal(getPlatformSesConfig({ ...complete, SES_SMTP_PORT: "not-a-port" }), null);
  assert.equal(getPlatformSesConfig({ ...complete, SES_SMTP_PORT: "70000" }), null);
});

test("tenant and config-set names are deterministic and injection-safe", () => {
  assert.equal(sesTenantNameFor("tenant_u_abc123"), "tenant_u_abc123");
  assert.equal(sesConfigSetNameFor("tenant_u_abc123"), "linear-mail-tenant_u_abc123");
  assert.equal(sesTenantNameFor("evil\r\nX-Injected: yes"), "evil--X-Injected--yes");
  assert.equal(sanitizeSesName(""), "default");
  assert.equal(sanitizeSesName(null), "default");
  assert.deepEqual(sesHeadersForTenant("tenant_u_abc123"), {
    "X-SES-TENANT": "tenant_u_abc123",
    "X-SES-CONFIGURATION-SET": "linear-mail-tenant_u_abc123",
  });
});

test("Google-hosted addresses are identified for the SES guard", () => {
  assert.equal(isGoogleHostedAddress("nanoliss.in@gmail.com"), true);
  assert.equal(isGoogleHostedAddress("User@GoogleMail.com"), true);
  assert.equal(isGoogleHostedAddress("user@mail.gmail.com"), true);
  assert.equal(isGoogleHostedAddress("hello@nanoliss.com"), false);
  assert.equal(isGoogleHostedAddress("user@gmail.com.evil.example"), false);
});

test("SES headers are injected into the MIME header block, body untouched", () => {
  const mime = buildMime({
    fromAddress: "hello@nanoliss.com",
    fromName: "Nanoliss",
    to: "owner@example.com",
    subject: "Invoice",
    body: "<p>Hello</p>",
  });
  const before = Buffer.from(mime.raw, "base64url").toString("utf8");
  const injected = Buffer.from(
    injectHeadersIntoRaw(mime.raw, sesHeadersForTenant("tenant_u_abc123")),
    "base64url",
  ).toString("utf8");

  assert.match(injected, /^X-SES-TENANT: tenant_u_abc123\r$/m);
  assert.match(injected, /^X-SES-CONFIGURATION-SET: linear-mail-tenant_u_abc123\r$/m);
  assert.ok(injected.includes("From: Nanoliss <hello@nanoliss.com>"));
  // Body and structure after the header block are byte-identical.
  assert.equal(injected.split("\r\n\r\n")[1], before.split("\r\n\r\n")[1]);
  // No header injection through values.
  assert.throws(
    () => injectHeadersIntoRaw(mime.raw, { "X-SES-TENANT": "a\r\nBcc: x@y.com" }),
    /Invalid SES header value/,
  );
});
