/**
 * Platform Amazon SES SMTP configuration.
 *
 * One central SES account, keyed by us, serves every tenant. The credential
 * lives only in server environment variables (box `.env`, mode 600) — never
 * in tenant-scoped database rows — and each tenant's sending is isolated by
 * SES Tenants via the `X-SES-TENANT` / `X-SES-CONFIGURATION-SET` headers.
 *
 * The platform path is OFF until SES_SMTP_HOST, SES_SMTP_USER and
 * SES_SMTP_PASS are all set. Aliases that carry their own encrypted
 * SmtpCredential never touch this module, so existing sends are unchanged.
 */

export const SES_ENV_NAMES = Object.freeze([
  "SES_SMTP_HOST",
  "SES_SMTP_PORT",
  "SES_SMTP_SECURE",
  "SES_SMTP_USER",
  "SES_SMTP_PASS",
]);

function clean(value) {
  return String(value ?? "").trim();
}

/**
 * Read the platform SES SMTP config from the environment.
 * Returns null when host/user/pass are incomplete or the port is invalid —
 * callers must treat null as "platform SES not provisioned".
 */
export function getPlatformSesConfig(env = process.env) {
  const host = clean(env.SES_SMTP_HOST);
  const user = clean(env.SES_SMTP_USER);
  const pass = clean(env.SES_SMTP_PASS);
  if (!host || !user || !pass) return null;

  const portRaw = clean(env.SES_SMTP_PORT);
  const port = portRaw ? Number(portRaw) : 587;
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;

  const secureRaw = clean(env.SES_SMTP_SECURE).toLowerCase();
  const secure = secureRaw === "true" ? true : secureRaw === "false" ? false : port === 465;

  return { host, port, secure, user, pass };
}

export function isPlatformSesConfigured(env = process.env) {
  return getPlatformSesConfig(env) !== null;
}

/** Keep only characters SES accepts in tenant/config-set names; strip CRLF injection. */
export function sanitizeSesName(value, fallback = "default") {
  const cleaned = String(value ?? "")
    .replace(/[^A-Za-z0-9._-]/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "");
  return (cleaned || fallback).slice(0, 100);
}

export function sesTenantNameFor(tenantId) {
  return sanitizeSesName(tenantId);
}

export function sesConfigSetNameFor(tenantId) {
  return sanitizeSesName(`linear-mail-${sesTenantNameFor(tenantId)}`);
}

export function sesHeadersForTenant(tenantId) {
  return {
    "X-SES-TENANT": sesTenantNameFor(tenantId),
    "X-SES-CONFIGURATION-SET": sesConfigSetNameFor(tenantId),
  };
}

/**
 * True for Google-hosted addresses, which SES can never send as: we cannot
 * publish DKIM/MAIL FROM records at gmail.com, so DMARC alignment is
 * impossible. Those identities must stay on the Gmail API path.
 */
export function isGoogleHostedAddress(address) {
  const domain = String(address ?? "").split("@").pop().trim().toLowerCase();
  return (
    domain === "gmail.com" ||
    domain === "googlemail.com" ||
    domain.endsWith(".gmail.com") ||
    domain.endsWith(".googlemail.com")
  );
}

/**
 * Insert headers into the header block of a base64url raw MIME message.
 * SES reads X-SES-* from the message headers on SMTP sends; nodemailer
 * ignores its own `headers` option when `raw` is set, so the headers must
 * be part of the raw message itself.
 */
export function injectHeadersIntoRaw(rawBase64Url, headers) {
  const lines = Object.entries(headers).map(([name, value]) => {
    if (!/^[A-Za-z0-9-]+$/.test(name)) throw new Error("Invalid SES header name");
    const text = String(value ?? "");
    if (/[\r\n]/.test(text)) throw new Error("Invalid SES header value");
    return `${name}: ${text}`;
  });

  const text = Buffer.from(rawBase64Url, "base64url").toString("utf8");
  const split = text.indexOf("\r\n\r\n");
  if (split === -1) throw new Error("Malformed MIME message");

  const injected = `${text.slice(0, split)}\r\n${lines.join("\r\n")}${text.slice(split)}`;
  return Buffer.from(injected, "utf8").toString("base64url");
}
