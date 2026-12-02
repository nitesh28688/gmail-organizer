// Build the Account row update from a successful Google sign-in.
//
// next-auth v4 only calls `linkAccount` when an OAuth account is first linked.
// On later sign-ins the existing Account row is not updated with the fresh
// grant, so an initial consent without gmail.modify would stay stale forever.
// `events.signIn` must therefore persist the current scope and tokens on every
// sign-in. This helper is pure and unit-testable; it never logs token values.

function trimmedString(value) {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function integer(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isSafeInteger(n) ? n : null;
}

function assignIfPresent(target, key, value) {
  if (value !== null && value !== undefined) target[key] = value;
}

/**
 * Return a Prisma `data` object for Account, or null when there is nothing to
 * update. Only non-empty values are included so a refresh that omits an
 * optional token never wipes a stored token.
 */
export function googleAccountUpdateData(account, profile, user) {
  if (!account || account.provider !== "google") return null;

  const email = trimmedString(profile?.email) || trimmedString(user?.email);
  if (!email) return null;

  const data = { gmailAddress: email.toLowerCase() };

  assignIfPresent(data, "type", trimmedString(account.type));
  assignIfPresent(data, "scope", trimmedString(account.scope));
  assignIfPresent(data, "access_token", trimmedString(account.access_token));
  assignIfPresent(data, "refresh_token", trimmedString(account.refresh_token));
  assignIfPresent(data, "token_type", trimmedString(account.token_type));
  assignIfPresent(data, "id_token", trimmedString(account.id_token));
  assignIfPresent(data, "session_state", trimmedString(account.session_state));

  let expiresAt = integer(account.expires_at);
  if (expiresAt === null) {
    const expiresIn = integer(account.expires_in);
    if (expiresIn !== null && expiresIn > 0) {
      expiresAt = Math.floor(Date.now() / 1000) + expiresIn;
    }
  }
  assignIfPresent(data, "expires_at", expiresAt);
  assignIfPresent(data, "refresh_token_expires_in", integer(account.refresh_token_expires_in));

  return data;
}

/** Fields to clear when a user disconnects a Gmail account. */
export function disconnectedAccountData() {
  return {
    access_token: null,
    refresh_token: null,
    expires_at: null,
    token_type: null,
    id_token: null,
    session_state: null,
    refresh_token_expires_in: null,
  };
}
