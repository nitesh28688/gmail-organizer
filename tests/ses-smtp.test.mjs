import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

process.env.SMTP_CREDENTIAL_KEY = randomBytes(32).toString("base64");

const {
  autoAliasRoute,
  getPlatformSesConfig,
  isGoogleHostedAddress,
  parseSesDomainTenants,
  sanitizeSesName,
  sesHeadersForRouting,
  sesRoutableDomains,
  sesRoutingForAddress,
  smtpPresetForAddress,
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

test("sanitisation strips header injection", () => {
  assert.equal(sanitizeSesName("evil\r\nX-Injected: yes"), "evil--X-Injected--yes");
  assert.equal(sanitizeSesName(""), "default");
  assert.equal(sanitizeSesName(null), "default");
});

const routedEnv = {
  ...complete,
  SES_SMTP_DOMAIN_TENANTS: "nanoliss.com=nanoliss, theclosetstory.com=the-closet-story, linearventures.in=linear-console-platform",
};

test("SES routing is by From domain, aligned with Console naming (2026-12-06)", () => {
  assert.deepEqual(sesRoutableDomains(routedEnv), ["nanoliss.com", "theclosetstory.com", "linearventures.in"]);
  assert.deepEqual(sesRoutingForAddress("hello@nanoliss.com", routedEnv), {
    tenantName: "nanoliss",
    configSetName: "linear-console-nanoliss",
    domain: "nanoliss.com",
  });
  // Any address on the domain routes the same — no per-alias setup.
  assert.equal(sesRoutingForAddress("priya@nanoliss.com", routedEnv).tenantName, "nanoliss");
  assert.deepEqual(sesRoutingForAddress("support@linearventures.in", routedEnv), {
    tenantName: "linear-console-platform",
    configSetName: "linear-console-platform",
    domain: "linearventures.in",
  });
  assert.equal(sesRoutingForAddress("hello@theclosetstory.com", routedEnv).configSetName, "linear-console-the-closet-story");
  // Unmapped domains and Google-hosted addresses never route to SES.
  assert.equal(sesRoutingForAddress("you@outlook.com", routedEnv), null);
  assert.equal(sesRoutingForAddress("nanoliss.in@gmail.com", routedEnv), null);
  assert.equal(parseSesDomainTenants({ SES_SMTP_DOMAIN_TENANTS: "broken,=x,nodot=y,ok.com=ok-tenant" }).get("ok.com"), "ok-tenant");
  assert.deepEqual(sesHeadersForRouting(sesRoutingForAddress("hello@nanoliss.com", routedEnv)), {
    "X-SES-TENANT": "nanoliss",
    "X-SES-CONFIGURATION-SET": "linear-console-nanoliss",
  });
});

test("AUTO alias routing: Gmail → Google-hosted, verified domain → SES, else credential needed", () => {
  assert.deepEqual(autoAliasRoute("nanoliss.in@gmail.com", routedEnv), { type: "GMAIL_HOSTED", smtpCredentialId: null });
  assert.deepEqual(autoAliasRoute("orders@nanoliss.com", routedEnv), { type: "SMTP", smtpCredentialId: null });
  assert.equal(autoAliasRoute("you@outlook.com", routedEnv), null);
  assert.equal(autoAliasRoute("you@yahoo.com", routedEnv), null);
});

test("SMTP presets prefill free-mailbox hosts", () => {
  assert.equal(smtpPresetForAddress("you@outlook.com").host, "smtp-mail.outlook.com");
  assert.equal(smtpPresetForAddress("you@hotmail.com").port, 587);
  assert.equal(smtpPresetForAddress("you@yahoo.com").host, "smtp.mail.yahoo.com");
  assert.equal(smtpPresetForAddress("you@gmail.com").host, "smtp.gmail.com");
  assert.equal(smtpPresetForAddress("hello@nanoliss.com"), null);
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
    injectHeadersIntoRaw(mime.raw, sesHeadersForRouting(sesRoutingForAddress("hello@nanoliss.com", routedEnv))),
    "base64url",
  ).toString("utf8");

  assert.match(injected, /^X-SES-TENANT: nanoliss\r$/m);
  assert.match(injected, /^X-SES-CONFIGURATION-SET: linear-console-nanoliss\r$/m);
  assert.ok(injected.includes("From: Nanoliss <hello@nanoliss.com>"));
  // Body and structure after the header block are byte-identical.
  assert.equal(injected.split("\r\n\r\n")[1], before.split("\r\n\r\n")[1]);
  // No header injection through values.
  assert.throws(
    () => injectHeadersIntoRaw(mime.raw, { "X-SES-TENANT": "a\r\nBcc: x@y.com" }),
    /Invalid SES header value/,
  );
});
