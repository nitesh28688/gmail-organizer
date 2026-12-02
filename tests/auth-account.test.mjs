import test from "node:test";
import assert from "node:assert/strict";
import { googleAccountUpdateData, disconnectedAccountData } from "../lib/auth-account.js";

test("googleAccountUpdateData persists the fresh scope and token set", () => {
  const data = googleAccountUpdateData(
    {
      provider: "google",
      providerAccountId: "google-id-1",
      type: "oauth",
      scope: "openid email profile https://www.googleapis.com/auth/gmail.modify",
      access_token: "test-access",
      refresh_token: "test-refresh",
      token_type: "Bearer",
      expires_at: 1799999999,
      id_token: "test-id",
      session_state: "test-state",
      refresh_token_expires_in: 3600,
    },
    { email: "User@Example.com" },
  );

  assert.equal(data.gmailAddress, "user@example.com");
  assert.match(data.scope, /gmail\.modify/);
  assert.equal(data.access_token, "test-access");
  assert.equal(data.refresh_token, "test-refresh");
  assert.equal(data.expires_at, 1799999999);
  assert.equal(data.refresh_token_expires_in, 3600);
  assert.equal(data.id_token, "test-id");
  assert.equal(data.session_state, "test-state");
});

test("googleAccountUpdateData does not wipe a token omitted on re-consent", () => {
  const data = googleAccountUpdateData(
    { provider: "google", type: "oauth", scope: "openid gmail.modify", expires_at: 1 },
    {},
    { email: "user@example.com" },
  );
  assert.equal(Object.hasOwn(data, "refresh_token"), false);
  assert.equal(Object.hasOwn(data, "access_token"), false);
  assert.equal(data.expires_at, 1);
});

test("googleAccountUpdateData derives expires_at from expires_in", () => {
  const before = Math.floor(Date.now() / 1000);
  const data = googleAccountUpdateData(
    { provider: "google", type: "oauth", expires_in: 3600 },
    { email: "user@example.com" },
  );
  assert.ok(data.expires_at >= before + 3599);
  assert.ok(data.expires_at <= before + 3601);
});

test("googleAccountUpdateData rejects non-google accounts and missing email", () => {
  assert.equal(googleAccountUpdateData({ provider: "github" }, { email: "u@example.com" }), null);
  assert.equal(googleAccountUpdateData({ provider: "google" }, {}, {}), null);
});

test("disconnectedAccountData clears tokens without deleting the Account row", () => {
  const data = disconnectedAccountData();
  assert.equal(Object.values(data).every((value) => value === null), true);
  assert.equal(Object.hasOwn(data, "id"), false);
  assert.equal(Object.hasOwn(data, "userId"), false);
});
