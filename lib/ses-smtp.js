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
 *
 * Routing is by FROM DOMAIN (owner decision 2026-12-06, aligned with
 * Linear Console's SES naming): SES_SMTP_DOMAIN_TENANTS maps a verified
 * domain to its SES tenant name — `nanoliss.com=nanoliss` → tenant
 * `nanoliss`, config set `linear-console-nanoliss` (the transactional
 * stream manual replies belong to); the platform domain maps to the
 * shared `linear-console-platform` tenant/config-set pair. A domain is
 * only routable once its identity is DKIM-verified in SES (the operator
 * adds it to the map at that point). Because an SES *domain* identity
 * covers every address on the domain, any alias — hello@, orders@, a
 * staff name — works with zero per-alias setup.
 */

export const SES_ENV_NAMES = Object.freeze([
  "SES_SMTP_HOST",
  "SES_SMTP_PORT",
  "SES_SMTP_SECURE",
  "SES_SMTP_USER",
  "SES_SMTP_PASS",
  "SES_SMTP_DOMAIN_TENANTS",
]);

/** SES tenant/config-set used for the platform's own domain. */
export const PLATFORM_SES_TENANT_NAME = "linear-console-platform";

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

/**
 * Parse SES_SMTP_DOMAIN_TENANTS ("nanoliss.com=nanoliss,linearventures.in=
 * linear-console-platform") into a Map of lowercased domain → SES tenant
 * name. Malformed pairs are skipped; tenant names are sanitised.
 */
export function parseSesDomainTenants(env = process.env) {
  const map = new Map();
  for (const pair of clean(env.SES_SMTP_DOMAIN_TENANTS).split(",")) {
    const [domain, tenant] = pair.split("=").map((s) => (s || "").trim());
    if (!domain || !tenant || !domain.includes(".")) continue;
    map.set(domain.toLowerCase().replace(/\.$/, "").replace(/^www\./, ""), sanitizeSesName(tenant));
  }
  return map;
}

/** Domains with a live SES route (for UI hints + alias auto-detection). */
export function sesRoutableDomains(env = process.env) {
  return [...parseSesDomainTenants(env).keys()];
}

/**
 * SES routing for a From address, or null when the domain has no verified
 * SES route (or the address is Google-hosted, which SES can never send
 * as). Config set mirrors Linear Console: `linear-console-<tenant>`,
 * except the platform pair where tenant and config set share the name
 * `linear-console-platform`.
 */
export function sesRoutingForAddress(address, env = process.env) {
  if (isGoogleHostedAddress(address)) return null;
  const domain = String(address ?? "").split("@").pop().trim().toLowerCase();
  const tenantName = parseSesDomainTenants(env).get(domain);
  if (!tenantName) return null;
  return {
    tenantName,
    configSetName:
      tenantName === PLATFORM_SES_TENANT_NAME
        ? PLATFORM_SES_TENANT_NAME
        : sanitizeSesName(`linear-console-${tenantName}`),
    domain,
  };
}

export function sesHeadersForRouting(routing) {
  return {
    "X-SES-TENANT": routing.tenantName,
    "X-SES-CONFIGURATION-SET": routing.configSetName,
  };
}

/**
 * Automatic send-path decision for a new alias (the simple flow: address
 * + display name, nothing else to pick):
 * - @gmail.com / @googlemail.com → Google-hosted (Gmail API path)
 * - a domain with a verified SES route → platform SES (SMTP type, no
 *   credential — the domain identity covers every address on it)
 * - anything else → null (the caller needs an SMTP credential: pick one
 *   they already saved, or supply an app password inline)
 */
export function autoAliasRoute(address, env = process.env) {
  if (isGoogleHostedAddress(address)) return { type: "GMAIL_HOSTED", smtpCredentialId: null };
  if (sesRoutingForAddress(address, env)) return { type: "SMTP", smtpCredentialId: null };
  return null;
}

/**
 * Well-known SMTP presets by mailbox domain, so an Outlook/Yahoo/Gmail
 * alias connects with just an app password (host/port prefilled).
 * Returns null for unknown/custom domains (the form then asks for the
 * host directly). Consumer Outlook uses smtp-mail.outlook.com:587
 * STARTTLS; Microsoft 365 work accounts use smtp.office365.com (chosen
 * explicitly in the provider list, not auto-detected).
 */
const SMTP_PRESETS = [
  { domains: ["gmail.com", "googlemail.com"], label: "Gmail", host: "smtp.gmail.com", port: 465, secure: true, note: "Use an App Password (Google Account → Security → App passwords)." },
  { domains: ["outlook.com", "hotmail.com", "live.com", "msn.com"], label: "Outlook.com", host: "smtp-mail.outlook.com", port: 587, secure: false, note: "Use an Outlook app password (Microsoft account → Security → App passwords), STARTTLS on 587." },
  { domains: ["yahoo.com", "yahoo.co.uk", "yahoo.ca", "yahoo.com.au", "ymail.com", "rocketmail.com"], label: "Yahoo", host: "smtp.mail.yahoo.com", port: 465, secure: true, note: "Use a Yahoo App Password (Account Security → App passwords)." },
  { domains: ["zoho.com", "zoho.in", "zoho.eu"], label: "Zoho", host: "smtp.zoho.com", port: 465, secure: true, note: "Use an App Password from Zoho Mail settings." },
];

export function smtpPresetForAddress(address) {
  const domain = String(address ?? "").split("@").pop().trim().toLowerCase();
  return SMTP_PRESETS.find((p) => p.domains.includes(domain)) || null;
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
