import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

process.env.SMTP_CREDENTIAL_KEY = randomBytes(32).toString("base64");

const { buildMime } = await import("../lib/gmail.js");
const { encryptSecret, decryptSecret } = await import("../lib/smtp-crypto.js");

const base = {
  fromAddress: "hello@nanoliss.com",
  fromName: "Nitesh",
  to: "owner@example.com",
  subject: "Invoice",
  body: "<p>Hello</p>",
};

test("MIME uses CRLF line endings and base64 body", () => {
  const mime = buildMime(base);
  const raw = Buffer.from(mime.raw, "base64url").toString("utf8");
  assert.match(raw, /\r\n/);
  assert.doesNotMatch(raw, /(^|[^\r])\n/);
  assert.match(raw, /Content-Transfer-Encoding: base64\r\n/);
  assert.ok(raw.includes("From: Nitesh <hello@nanoliss.com>"));
});

test("non-ASCII subject is RFC 2047 encoded", () => {
  const mime = buildMime({ ...base, subject: "रchnā — quarter 1" });
  const raw = Buffer.from(mime.raw, "base64url").toString("utf8");
  assert.match(raw, /Subject: =\?UTF-8\?B\?/);
});

test("caller-supplied CRLF cannot inject headers", () => {
  assert.throws(
    () => buildMime({ ...base, subject: "ok\r\nBcc: attacker@example.com" }),
    /Invalid characters in Subject/,
  );
  assert.throws(
    () => buildMime({ ...base, to: "a@example.com, evil@example.com\r\nBcc: x@y.com" }),
    /Invalid characters in To/,
  );
  assert.throws(() => buildMime({ ...base, fromAddress: "bad@example.com\r\nBcc: x@y.com" }), /Invalid/);
});

test("attachment filenames cannot break Content-Disposition", () => {
  const mime = buildMime({
    ...base,
    attachments: [{ filename: 'quote"and\\slash.txt', mimeType: "text/plain", data: Buffer.from("hi").toString("base64") }],
  });
  const raw = Buffer.from(mime.raw, "base64url").toString("utf8");
  assert.match(raw, /filename="quote_and_slash.txt"/);
  assert.doesNotMatch(raw, /quote"and/);
});

test("recipients include To, Cc and Bcc for the SMTP envelope", () => {
  const mime = buildMime({ ...base, cc: "cc@example.com", bcc: "bcc@example.com" });
  assert.deepEqual(mime.recipients, ["owner@example.com", "cc@example.com", "bcc@example.com"]);
});

test("SMTP secrets round-trip and tampering fails", () => {
  const bundle = encryptSecret("app-password");
  assert.equal(decryptSecret(bundle), "app-password");
  const parts = bundle.split(":");
  parts[2] = Buffer.from("tampered").toString("base64");
  assert.throws(() => decryptSecret(parts.join(":")));
});

test("no plaintext secret appears in the stored bundle", () => {
  const bundle = encryptSecret("super-secret-value");
  assert.equal(bundle.includes("super-secret-value"), false);
});

test("drafts may omit recipients; sends may not", () => {
  const draft = buildMime({ ...base, to: "", requireRecipients: false });
  const raw = Buffer.from(draft.raw, "base64url").toString("utf8");
  assert.doesNotMatch(raw, /^To:/m);
  assert.throws(() => buildMime({ ...base, to: "" }), /At least one recipient/);
});

test("Bcc is present in the raw message and in the SMTP envelope", () => {
  const mime = buildMime({ ...base, bcc: "bcc@example.com" });
  const raw = Buffer.from(mime.raw, "base64url").toString("utf8");
  assert.match(raw, /^Bcc: bcc@example.com\r?$/m);
  assert.deepEqual(mime.recipients, ["owner@example.com", "bcc@example.com"]);
});

test("a caller-supplied From field cannot override the resolved identity", () => {
  const mime = buildMime({ ...base, from: "attacker@example.com" });
  const raw = Buffer.from(mime.raw, "base64url").toString("utf8");
  assert.match(raw, /From: Nitesh <hello@nanoliss.com>/);
  assert.doesNotMatch(raw, /attacker@example.com/);
});
