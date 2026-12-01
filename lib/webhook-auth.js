import { createHash, timingSafeEqual } from "node:crypto";

function sha256Equal(a, b) {
  const left = createHash("sha256").update(String(a)).digest();
  const right = createHash("sha256").update(String(b)).digest();
  return timingSafeEqual(left, right);
}

/** Fail-closed bearer check for GET /api/cron. */
export function verifyCronAuthorization(authorizationHeader, secret = process.env.CRON_SECRET) {
  if (!secret || typeof secret !== "string") return false;
  return sha256Equal(`Bearer ${secret}`, authorizationHeader || "");
}

/** Fail-closed shared-secret header check for POST /api/gmail/push. */
export function verifyPubsubAuthorization(pubsubSecretHeader, secret = process.env.PUBSUB_WEBHOOK_SECRET) {
  if (!secret || typeof secret !== "string") return false;
  return sha256Equal(secret, pubsubSecretHeader || "");
}
