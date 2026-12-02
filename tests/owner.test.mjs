import test from "node:test";
import assert from "node:assert/strict";
import { isOwnerEmail, ownerEmailsFromEnv } from "../lib/owner.js";

test("ownerEmailsFromEnv lowercases and filters the owner list", () => {
  assert.deepEqual(
    ownerEmailsFromEnv({ OWNER_EMAILS: " Owner@Example.com , , second@example.com " }),
    ["owner@example.com", "second@example.com"],
  );
  assert.deepEqual(
    ownerEmailsFromEnv({ ALLOWED_EMAILS: "fallback@example.com" }),
    ["fallback@example.com"],
  );
});

test("isOwnerEmail is case-insensitive and fails closed when a list exists", () => {
  assert.equal(isOwnerEmail("OWNER@example.com", ["owner@example.com"]), true);
  assert.equal(isOwnerEmail("other@example.com", ["owner@example.com"]), false);
  assert.equal(isOwnerEmail("", ["owner@example.com"]), false);
  assert.equal(isOwnerEmail("anyone@example.com", []), true);
});
