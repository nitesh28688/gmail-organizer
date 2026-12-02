// Owner gating shared by owner-only settings and the allowlist admin API.

export function ownerEmailsFromEnv(env = process.env) {
  const raw = env.OWNER_EMAILS || env.ALLOWED_EMAILS || "";
  return raw
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
}

export function isOwnerEmail(email, ownerEmails = ownerEmailsFromEnv()) {
  if (!email) return false;
  if (ownerEmails.length === 0) return true; // single-user default
  return ownerEmails.includes(String(email).trim().toLowerCase());
}
