// Recipient token parsing/validation for the compose window (pure, unit-tested).
// The compose fields keep ONE string value ("a@b.com, Name <c@d.com>") so the
// draft/send payloads are unchanged; the token UI derives chips from this
// string and re-serialises on every commit.

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/** Extract the bare address from a token like `Name <a@b.com>` (else the token). */
export function recipientAddress(token) {
  const t = String(token || "").trim();
  const match = t.match(/<([^<>]+)>/);
  return (match ? match[1] : t).trim();
}

/** A token is valid when its address part looks like an email address. */
export function isValidRecipient(token) {
  return EMAIL_RE.test(recipientAddress(token));
}

/**
 * Split a recipient string into tokens on commas/semicolons that sit OUTSIDE
 * `<...>` and `"..."` (so `Doe, John <a@b.com>` stays one token). Empty
 * segments are dropped; each token is trimmed.
 */
export function parseRecipientTokens(value) {
  const text = String(value || "");
  const tokens = [];
  let current = "";
  let inAngle = false;
  let inQuote = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"' && text[i - 1] !== "\\") inQuote = !inQuote;
    else if (!inQuote && ch === "<") inAngle = true;
    else if (!inQuote && ch === ">") inAngle = false;
    if (!inQuote && !inAngle && (ch === "," || ch === ";")) {
      const token = current.trim();
      if (token) tokens.push(token);
      current = "";
    } else {
      current += ch;
    }
  }
  const last = current.trim();
  if (last) tokens.push(last);
  return tokens;
}

/** Serialise committed tokens back to the single field string. */
export function serializeRecipients(tokens) {
  return (tokens || []).map((t) => String(t).trim()).filter(Boolean).join(", ");
}

/**
 * Validate a whole field value: every committed token must be a valid
 * recipient. An empty field is valid (the caller separately requires a To).
 */
export function validateRecipientField(value) {
  const tokens = parseRecipientTokens(value);
  const invalid = tokens.filter((t) => !isValidRecipient(t));
  return { valid: invalid.length === 0, tokens, invalid };
}

/** Split pasted/typed text that may carry several addresses at once. */
export function splitPastedRecipients(text) {
  return parseRecipientTokens(String(text || "").replace(/\s*\n\s*/g, ", "));
}
