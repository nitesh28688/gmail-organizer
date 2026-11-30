import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;

function encryptionKey() {
  const raw = process.env.SMTP_CREDENTIAL_KEY;
  if (!raw) {
    throw new Error("SMTP_CREDENTIAL_KEY is not configured (key location only, never print it)");
  }
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw new Error("SMTP_CREDENTIAL_KEY must be a base64-encoded 32-byte key");
  }
  return key;
}

export function hasSmtpCredentialKey() {
  try {
    encryptionKey();
    return true;
  } catch {
    return false;
  }
}

/** Returns an iv:tag:data bundle, all base64. Never returns or logs plaintext. */
export function encryptSecret(plaintext) {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, encryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(String(plaintext), "utf8"),
    cipher.final(),
  ]);
  return [
    iv.toString("base64"),
    cipher.getAuthTag().toString("base64"),
    encrypted.toString("base64"),
  ].join(":");
}

export function decryptSecret(bundle) {
  const parts = String(bundle).split(":");
  if (parts.length !== 3) throw new Error("Malformed SMTP credential bundle");
  const [iv, tag, data] = parts.map((part) => Buffer.from(part, "base64"));
  const decipher = createDecipheriv(ALGORITHM, encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}
