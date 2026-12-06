import { google } from "googleapis";
import { randomUUID } from "node:crypto";
import { tenantPrisma as prisma, assertWritableRequest, currentTenant } from "./tenant.js";
import { decryptSecret } from "./smtp-crypto.js";
import { getPlatformSesConfig, injectHeadersIntoRaw, isGoogleHostedAddress, sesHeadersForRouting, sesRoutingForAddress } from "./ses-smtp.js";

// An impersonating Console support session is read-only. This blocks Gmail
// side effects at the client boundary, not just in the UI.
const GMAIL_MUTATIONS = new Set([
  "send", "batchModify", "batchDelete", "create", "update", "delete",
  "watch", "stop", "modify", "trash", "untrash", "import", "insert",
]);

function readOnlyGmail(value, receiver, path = "") {
  if (typeof value === "function") {
    if (GMAIL_MUTATIONS.has(path.split(".").pop())) {
      return () => {
        const err = new Error("Read-only session: Gmail changes are blocked while impersonating");
        err.code = "READ_ONLY_SESSION";
        throw err;
      };
    }
    return value.bind(receiver);
  }
  if (value && typeof value === "object") {
    return new Proxy(value, {
      get(target, prop) {
        if (typeof prop !== "string") return Reflect.get(target, prop);
        return readOnlyGmail(Reflect.get(target, prop), target, path ? `${path}.${prop}` : prop);
      },
    });
  }
  return value;
}

// Token refreshes for one account are serialized: concurrent requests must
// not interleave a rotate + write cycle.
const refreshInFlight = new Map();

/** Bound parallel API work so a single page load cannot exhaust Gmail quota. */
export async function mapWithConcurrency(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (cursor < items.length) {
        const index = cursor++;
        results[index] = await worker(items[index], index);
      }
    })
  );
  return results;
}

/**
 * Gets an authenticated Gmail client for a specific account.
 */
export async function getGmailClient(userId, accountId = null) {
  const where = { userId, provider: "google" };
  if (accountId) where.id = accountId;

  const account = await prisma.account.findFirst({ where });
  if (!account) throw new Error("User has no Google account linked");
  if (!account.access_token && !account.refresh_token) {
    throw new Error("Linked Google account has no usable token; reconnect the account");
  }

  const auth = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET
  );

  const persist = async (tokens) => {
    if (currentTenant()?.impersonating) return;
    try {
      await prisma.account.update({
        where: { id: account.id },
        data: {
          access_token: tokens.access_token,
          expires_at: tokens.expiry_date ? Math.floor(tokens.expiry_date / 1000) : undefined,
          ...(tokens.refresh_token && { refresh_token: tokens.refresh_token }),
        },
      });
    } catch (e) {
      console.error("Failed to persist refreshed token:", e?.message || "unknown error");
    }
  };

  auth.on("tokens", persist);
  auth.setCredentials({
    access_token: account.access_token,
    refresh_token: account.refresh_token,
    expiry_date: account.expires_at ? account.expires_at * 1000 : undefined,
  });

  const expiresInMs = account.expires_at ? account.expires_at * 1000 - Date.now() : Infinity;
  if ((!account.access_token || expiresInMs < 60_000) && account.refresh_token) {
    let pending = refreshInFlight.get(account.id);
    if (!pending) {
      pending = auth
        .refreshAccessToken()
        .then((tokens) => persist(tokens.credentials))
        .catch((e) => {
          throw new Error(`Google token refresh failed: ${e?.message || "unknown error"}`);
        })
        .finally(() => refreshInFlight.delete(account.id));
      refreshInFlight.set(account.id, pending);
    }
    await pending;
  }

  const gmail = google.gmail({ version: "v1", auth });
  return currentTenant()?.impersonating ? readOnlyGmail(gmail) : gmail;
}

/**
 * Retrieves all connected Google accounts for a user and their email addresses
 */
const profileCache = new Map();
const PROFILE_TTL_MS = 10 * 60 * 1000;

export async function getConnectedAccounts(userId) {
  const accounts = await prisma.account.findMany({
    where: {
      userId,
      provider: "google",
      OR: [{ access_token: { not: null } }, { refresh_token: { not: null } }],
    },
    orderBy: { id: "asc" },
  });

  // Gmail getProfile is quota-expensive (per-user-per-minute). Prefer the
  // address cached at sign-in, then a short-lived in-process cache.
  const profiles = [];
  for (const acc of accounts) {
    let email = acc.gmailAddress;
    const cached = profileCache.get(acc.id);
    if (!email && cached && Date.now() - cached.at < PROFILE_TTL_MS) email = cached.email;
    if (!email) {
      try {
        const gmail = await getGmailClient(userId, acc.id);
        const profile = await gmail.users.getProfile({ userId: "me" });
        email = profile.data.emailAddress;
        if (!currentTenant()?.impersonating) {
          await prisma.account.update({
            where: { id: acc.id },
            data: { gmailAddress: email },
          });
        }
        profileCache.set(acc.id, { email, at: Date.now() });
      } catch (error) {
        console.error(`Failed to fetch profile for account ${acc.id}:`, error?.message || "unknown error");
        email = "Unknown Account";
      }
    }
    profiles.push({ id: acc.id, email });
  }
  return profiles;
}

/**
 * Returns an array of clients (for legacy compatibility if needed)
 */
export async function getAllGmailClients(userId) {
  const accounts = await prisma.account.findMany({
    where: {
      userId,
      provider: "google",
      OR: [{ access_token: { not: null } }, { refresh_token: { not: null } }],
    }
  });
  if (accounts.length === 0) throw new Error("No connected google accounts found");

  const clients = [];
  for (const acc of accounts) {
    try {
      const g = await getGmailClient(userId, acc.id);
      clients.push({ accountId: acc.id, gmail: g });
    } catch(e) {
      console.error(`Failed to init gmail for acc ${acc.id}`, e);
    }
  }
  return clients;
}

/**
 * Fetches the sidebar layout data (spaces) for the specified account.
 */
export async function getSidebarSpaces(userId, accountId = null) {
  if (accountId === "unified") {
    return [
      { name: "Inbox", query: "in:inbox" },
      { name: "All Mail", query: "-in:trash" },
      { name: "Starred", query: "is:starred" },
      { name: "Drafts", query: "in:draft" },
      { name: "Sent", query: "in:sent" },
      { name: "Scheduled", query: "scheduled" },
      { name: "SMTP Sent", query: "smtp-sent" },
      { name: "Services", query: "(receipt OR invoice OR order OR service) -bank -statement -payment -finance -in:trash -in:draft -in:spam" },
      { name: "Finance", query: "(bank OR statement OR payment OR finance) -in:trash -in:draft -in:spam" },
      { name: "Spam", query: "in:spam" },
      { name: "Trash", query: "in:trash" }
    ];
  }

  const spaces = [
    { name: "Inbox", query: "in:inbox" },
    { name: "All Mail", query: "-in:trash" },
    { name: "Starred", query: "is:starred" },
    { name: "Drafts", query: "in:draft" },
    { name: "Sent", query: "in:sent" },
  ];

  // Domain spaces come from our Alias table, not Gmail's retired send-as API.
  // Fall back to sendAs.list only while the DB has not been seeded yet.
  try {
    let sendAsEmails = [];
    const dbAliases = await prisma.alias.findMany({
      where: { userId, ...(accountId ? { accountId } : {}), active: true },
      select: { sendAsEmail: true },
    });
    sendAsEmails = dbAliases.map((alias) => alias.sendAsEmail.toLowerCase());

    if (sendAsEmails.length === 0) {
      const gmail = await getGmailClient(userId, accountId);
      const sendAsRes = await gmail.users.settings.sendAs.list({ userId: "me" });
      sendAsEmails = (sendAsRes.data.sendAs || []).map((s) => s.sendAsEmail.toLowerCase());
    }

    const nanolissAliases = sendAsEmails.filter(e => e.endsWith("@nanoliss.com") || e.endsWith("@nanoliss.in"));
    const linearAliases = sendAsEmails.filter(e => e.endsWith("@linearventures.in"));

    if (nanolissAliases.length > 0) {
      spaces.push({
        name: "Nanoliss",
        query: "(to:nanoliss.com OR from:nanoliss.com OR to:nanoliss.in OR from:nanoliss.in) -in:trash -in:draft",
        subSpaces: nanolissAliases.map(email => ({
          name: email,
          query: `(to:${email} OR from:${email}) -in:trash -in:draft`
        }))
      });
    }

    if (linearAliases.length > 0) {
      spaces.push({
        name: "Linear Ventures",
        query: "(to:linearventures.in OR from:linearventures.in) -in:trash -in:draft",
        subSpaces: linearAliases.map(email => ({
          name: email,
          query: `(to:${email} OR from:${email}) -in:trash -in:draft`
        }))
      });
    }
  } catch (e) {
    console.error("Failed to load send-as aliases for spaces:", e);
  }

  // Group Organizer/* labels under a collapsible "Categories" section
  try {
    const gmail = await getGmailClient(userId, accountId);
    const labelsRes = await gmail.users.labels.list({ userId: "me" });
    const organizerLabels = (labelsRes.data.labels || [])
      .filter(l => l.type === "user" && l.name.startsWith("Organizer/"))
      .sort((a, b) => a.name.localeCompare(b.name));

    if (organizerLabels.length > 0) {
      spaces.push({
        name: "Categories",
        query: null,
        subSpaces: organizerLabels.map(label => ({
          name: label.name.replace("Organizer/", ""),
          query: `label:"${label.name}" -in:trash`,
          labelId: label.id,
        }))
      });
    }
  } catch (e) {
    console.error("Failed to load Organizer labels for spaces:", e);
  }

  // Pending send-later + snoozed tasks (local ScheduledTask rows, not Gmail).
  spaces.push({ name: "Scheduled", query: "scheduled" });
  // Local copies of third-party SMTP sends (Gmail has no Sent copy for them).
  spaces.push({ name: "SMTP Sent", query: "smtp-sent" });
  spaces.push({ name: "Spam", query: "in:spam" });
  spaces.push({ name: "Trash", query: "in:trash" });

  return spaces;
}

/**
 * Fetches emails from the specified account.
 * Returns { emails, nextPageToken } for single-account fetches.
 * Returns { emails } (no token) for unified inbox.
 */
export async function fetchEmails(userId, accountId = null, query = "", pageToken = null) {
  try {
    if (accountId === "unified") {
      const accounts = await prisma.account.findMany({ where: { userId, provider: "google" } });
      const allEmailsPromises = accounts.map(async (acc) => {
        try {
          const result = await fetchEmailsForAccount(userId, acc.id, query);
          return result.emails;
        } catch(e) {
          console.error(`Failed to fetch for account ${acc.id}`, e);
          return [];
        }
      });
      const allEmailsArrays = await Promise.all(allEmailsPromises);
      const unifiedEmails = allEmailsArrays.flat();
      unifiedEmails.sort((a, b) => b.internalDate - a.internalDate);
      return { emails: unifiedEmails, nextPageToken: null };
    }

    return await fetchEmailsForAccount(userId, accountId, query, pageToken);
  } catch (error) {
    console.error("Error fetching emails:", error);
    throw error;
  }
}

async function fetchEmailsForAccount(userId, accountId, query, pageToken = null) {
  const gmail = await getGmailClient(userId, accountId);
  const activeAccountId = accountId || (await prisma.account.findFirst({ where: { userId, provider: "google" } })).id;

    // Field mask avoids downloading full message objects just to read ids.
    const res = await gmail.users.messages.list({
      userId: "me",
      q: query,
      maxResults: 50,
      fields: "messages(id,threadId),nextPageToken",
      ...(pageToken && { pageToken })
    });

    const messages = res.data.messages || [];
    const nextPageToken = res.data.nextPageToken || null;
    if (messages.length === 0) return { emails: [], nextPageToken: null };

    // googleapis no longer exposes a batch API. Cap concurrency instead of
    // firing 50 metadata gets at once: the burst tripped Gmail's per-user
    // "Units per minute per user" quota and produced the inbox error state.
    const detailed = await mapWithConcurrency(messages, 4, async (m) => {
      try {
        const msg = await withRetry(() => gmail.users.messages.get({
          userId: "me",
          id: m.id,
          format: "metadata",
          metadataHeaders: ["From", "To", "Subject", "Date"],
        }));
        const data = msg?.data || {};
        const headers = data.payload?.headers || [];
        const getHeader = (name) => headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || "";

        const fromHeader = getHeader("From");
        const toHeader = getHeader("To");
        const match = fromHeader.match(/(.*?) <(.*?)>/);
        const senderName = match ? match[1].replace(/"/g, "").trim() : fromHeader;
        const internalDate = parseInt(data.internalDate);

        return {
          id: data.id,
          accountId: activeAccountId,
          threadId: data.threadId,
          subject: getHeader("Subject") || "(No Subject)",
          sender: senderName,
          from: fromHeader,
          to: toHeader,
          preview: data.snippet || "",
          date: new Date(internalDate).toISOString(),
          internalDate,
          labelIds: data.labelIds || [],
          isUnread: data.labelIds ? data.labelIds.includes("UNREAD") : false,
          isStarred: data.labelIds ? data.labelIds.includes("STARRED") : false,
          isImportant: data.labelIds ? data.labelIds.includes("IMPORTANT") : false,
        };
      } catch (err) {
        console.error(`Failed to fetch message metadata:`, err?.message || "unknown error");
        return null;
      }
    });

    const finalEmails = detailed.filter(e => e !== null);
    finalEmails.sort((a, b) => b.internalDate - a.internalDate);
    
    const messageIds = finalEmails.map(e => e.id);
    const trackings = await prisma.emailTracking.findMany({
      where: { messageId: { in: messageIds }, userId }
    });
    const trackingMap = {};
    trackings.forEach(t => trackingMap[t.messageId] = t);

    const emailsWithTracking = finalEmails.map(e => ({
      ...e,
      isTracked: !!trackingMap[e.id],
      isOpened: trackingMap[e.id]?.opened || false,
      openedAt: trackingMap[e.id]?.openedAt || null
    }));

    return { emails: emailsWithTracking, nextPageToken };
}

/**
 * Fetches the full body of a specific email.
 */
export async function getEmailBody(userId, accountId, messageId) {
  const gmail = await getGmailClient(userId, accountId);
  
  const msg = await gmail.users.messages.get({
    userId: "me",
    id: messageId,
    format: "full",
  });

  const headers = msg.data.payload?.headers || [];
  const getHeader = (name) => headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || "";

  let bodyData = "";
  let isHtml = false;
  const attachments = [];

  const extractParts = (part) => {
    if (part.filename && part.filename.length > 0) {
      attachments.push({
        filename: part.filename,
        mimeType: part.mimeType,
        attachmentId: part.body?.attachmentId || null,
        data: part.body?.data || null,
        size: part.body?.size || 0,
      });
    }

    if (part.mimeType === "text/html" && part.body?.data) {
      bodyData = Buffer.from(part.body.data, 'base64').toString('utf8');
      isHtml = true;
    }
    if (part.mimeType === "text/plain" && part.body?.data && !isHtml) {
      bodyData = Buffer.from(part.body.data, 'base64').toString('utf8');
    }
    if (part.parts) {
      for (const subPart of part.parts) {
        extractParts(subPart);
      }
    }
  };

  if (msg.data.payload) {
    extractParts(msg.data.payload);
  }
  
  if (!bodyData && msg.data.payload?.body?.data) {
    bodyData = Buffer.from(msg.data.payload.body.data, 'base64').toString('utf8');
    isHtml = msg.data.payload.mimeType === "text/html";
  }

  const listUnsubscribe = getHeader("List-Unsubscribe");
  let unsubscribeUrl = null;
  if (listUnsubscribe) {
    const match = listUnsubscribe.match(/<(https?:\/\/[^>]+)>/) || listUnsubscribe.match(/<(mailto:[^>]+)>/);
    if (match) {
      unsubscribeUrl = match[1];
    }
  }

  return {
    id: msg.data.id,
    accountId,
    subject: getHeader("Subject"),
    from: getHeader("From"),
    to: getHeader("To"),
    date: getHeader("Date"),
    html: isHtml ? bodyData : null,
    text: !isHtml ? bodyData : null,
    attachments,
    unsubscribeUrl
  };
}

/**
 * Fetches all messages in a thread
 */
export async function getThread(userId, accountId, threadId) {
  const gmail = await getGmailClient(userId, accountId);
  const res = await gmail.users.threads.get({
    userId: "me",
    id: threadId,
    format: "full"
  });

  if (!res.data.messages) return [];

  const parsedEmails = res.data.messages.map(msg => {
    const headers = msg.payload?.headers || [];
    const getHeader = (name) => headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || "";

    let bodyData = "";
    let isHtml = false;
    const attachments = [];

    const extractParts = (part) => {
      if (part.filename && part.filename.length > 0) {
        const contentId = (part.headers || [])
          .find((h) => h.name?.toLowerCase() === "content-id")
          ?.value?.replace(/^<|>$/g, "") || null;
        attachments.push({
          filename: part.filename,
          mimeType: part.mimeType,
          attachmentId: part.body?.attachmentId || null,
          data: part.body?.data || null,
          contentId,
          size: part.body?.size || 0,
        });
      }

      if (part.mimeType === "text/html" && part.body?.data) {
        bodyData = Buffer.from(part.body.data, 'base64').toString('utf8');
        isHtml = true;
      }
      if (part.mimeType === "text/plain" && part.body?.data && !isHtml) {
        bodyData = Buffer.from(part.body.data, 'base64').toString('utf8');
      }
      if (part.parts) {
        for (const subPart of part.parts) {
          extractParts(subPart);
        }
      }
    };

    if (msg.payload) {
      extractParts(msg.payload);
    }
    
    if (!bodyData && msg.payload?.body?.data) {
      bodyData = Buffer.from(msg.payload.body.data, 'base64').toString('utf8');
      isHtml = msg.payload.mimeType === "text/html";
    }

    const listUnsubscribe = getHeader("List-Unsubscribe");
    let unsubscribeUrl = null;
    if (listUnsubscribe) {
      const match = listUnsubscribe.match(/<(https?:\/\/[^>]+)>/) || listUnsubscribe.match(/<(mailto:[^>]+)>/);
      if (match) unsubscribeUrl = match[1];
    }

    return {
      id: msg.id,
      accountId,
      threadId: msg.threadId,
      subject: getHeader("Subject"),
      from: getHeader("From"),
      to: getHeader("To"),
      date: getHeader("Date"),
      html: isHtml ? bodyData : null,
      text: !isHtml ? bodyData : null,
      attachments,
      unsubscribeUrl,
      isStarred: msg.labelIds ? msg.labelIds.includes("STARRED") : false,
      isUnread: msg.labelIds ? msg.labelIds.includes("UNREAD") : false,
    };
  });

  const messageIds = parsedEmails.map(m => m.id);
  const trackings = await prisma.emailTracking.findMany({
    where: { messageId: { in: messageIds }, userId }
  });
  const trackingMap = {};
  trackings.forEach(t => trackingMap[t.messageId] = t);

  return parsedEmails.map(e => ({
    ...e,
    isTracked: !!trackingMap[e.id],
    isOpened: trackingMap[e.id]?.opened || false,
    openedAt: trackingMap[e.id]?.openedAt || null
  }));
}

const EMAIL_RE = /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/;
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

/** Reject CR/LF and other control characters before any value reaches a header. */
function safeHeader(value, label) {
  if (value == null) return "";
  const text = String(value);
  if (/[\r\n\u0000-\u001f\u007f]/.test(text)) {
    throw new Error(`Invalid characters in ${label}`);
  }
  return text;
}

function encodeHeaderText(value) {
  const text = safeHeader(value, "header");
  return /^[\x20-\x7e]*$/.test(text)
    ? text
    : `=?UTF-8?B?${Buffer.from(text, "utf8").toString("base64")}?=`;
}

function splitAddresses(value, label) {
  const text = safeHeader(value, label);
  if (!text) return [];
  const parts = text.split(",").map((part) => part.trim());
  for (const part of parts) {
    const address = part.includes("<") ? part.match(/<([^>]+)>/)?.[1] : part;
    if (!address || !EMAIL_RE.test(address)) {
      throw new Error(`Invalid recipient in ${label}`);
    }
  }
  return parts;
}

function formatAddress(address, displayName) {
  const email = safeHeader(address, "From address");
  if (!EMAIL_RE.test(email)) throw new Error("Invalid From address");
  return displayName ? `${encodeHeaderText(displayName)} <${email}>` : email;
}

function safeFilename(value) {
  return safeHeader(value || "attachment", "filename")
    .replace(/[\\/\"]/g, "_")
    .slice(0, 180);
}

function foldBase64(input) {
  return String(input).replace(/(.{76})/g, "$1\r\n").trimEnd();
}

/**
 * One RFC-compliant MIME builder for immediate send, scheduled send and drafts.
 * CRLF line endings, RFC 2047 headers and base64 bodies keep non-ASCII content
 * intact across both the Gmail API and SMTP transports.
 */
export function buildMime({ fromAddress, fromName, replyTo, to, cc, bcc, subject, body, attachments = [], requireRecipients = true }) {
  const recipients = splitAddresses(to, "To");
  if (requireRecipients && recipients.length === 0) throw new Error("At least one recipient is required");
  const ccList = splitAddresses(cc, "Cc");
  const bccList = splitAddresses(bcc, "Bcc");
  const safeSubject = safeHeader(subject || "(No Subject)", "Subject");
  if (safeSubject.length > 998) throw new Error("Subject is too long");

  const messageId = `<${randomUUID()}@${fromAddress.split("@")[1]}>`;
  const boundary = `----=_Part_${randomUUID()}`;
  const htmlBody = foldBase64(Buffer.from(String(body || ""), "utf8").toString("base64"));
  const lines = [
    `From: ${formatAddress(fromAddress, fromName)}`,
  ];
  if (recipients.length) lines.push(`To: ${recipients.join(", ")}`);
  if (ccList.length) lines.push(`Cc: ${ccList.join(", ")}`);
  if (bccList.length) lines.push(`Bcc: ${bccList.join(", ")}`);
  if (replyTo) lines.push(`Reply-To: ${formatAddress(replyTo)}`);
  lines.push(
    `Subject: ${encodeHeaderText(safeSubject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: ${messageId}`,
    "MIME-Version: 1.0",
  );

  if (attachments.length === 0) {
    lines.push("Content-Type: text/html; charset=UTF-8", "Content-Transfer-Encoding: base64", "", htmlBody);
  } else {
    lines.push(`Content-Type: multipart/mixed; boundary="${boundary}"`, "", `--${boundary}`,
      "Content-Type: text/html; charset=UTF-8", "Content-Transfer-Encoding: base64", "", htmlBody, "");
    for (const att of attachments) {
      const data = String(att.data || "").replace(/\s/g, "");
      if (!data || !/^[A-Za-z0-9+/=]+$/.test(data)) throw new Error("Invalid attachment data");
      if (Buffer.from(data, "base64").byteLength > MAX_ATTACHMENT_BYTES) {
        throw new Error("Attachment exceeds the 10 MB limit");
      }
      const filename = safeFilename(att.filename);
      const mimeType = safeHeader(att.mimeType || "application/octet-stream", "attachment type").slice(0, 120);
      lines.push(
        `--${boundary}`,
        `Content-Type: ${mimeType}; name="${filename}"`,
        `Content-Disposition: attachment; filename="${filename}"`,
        "Content-Transfer-Encoding: base64",
        "",
        foldBase64(data),
        "",
      );
    }
    lines.push(`--${boundary}--`, "");
  }

  return {
    raw: Buffer.from(lines.join("\r\n"), "utf8").toString("base64url"),
    messageId,
    recipients: [...recipients, ...ccList, ...bccList].map((entry) =>
      entry.includes("<") ? entry.match(/<([^>]+)>/)?.[1] : entry,
    ).filter(Boolean),
  };
}

function isTransient(error) {
  const status = error?.response?.status ?? error?.status;
  const quota = status === 403 && /quota|rate limit|units per minute/i.test(error?.message || "");
  return quota || status === 429 || (status >= 500 && status < 600) ||
    ["ECONNRESET", "ETIMEDOUT", "ESOCKET", "EAI_AGAIN"].includes(error?.code);
}

async function withRetry(operation) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (attempt === 2 || !isTransient(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
    }
  }
}

/** Resolve a From identity server-side. No caller-supplied address is trusted. */
export async function resolveIdentity(userId, accountId, aliasId) {
  const account = await prisma.account.findFirst({
    where: { id: accountId, userId, provider: "google" },
  });
  if (!account) throw new Error("Account not found for this user");

  const alias = await prisma.alias.findFirst({
    where: { userId, accountId, active: true, ...(aliasId ? { id: aliasId } : {}) },
    include: { smtpCredential: true },
    orderBy: { createdAt: "asc" },
  });

  if (alias) {
    return {
      address: alias.sendAsEmail,
      displayName: alias.displayName,
      replyToAddress: alias.replyToAddress,
      type: alias.type,
      credential: alias.smtpCredential,
      tenantId: alias.tenantId || account.tenantId,
      aliasId: alias.id,
    };
  }

  if (aliasId) throw new Error("From alias not found for this account");
  // Fallback until the Alias table is seeded: the account's own Gmail address.
  if (!account.gmailAddress) throw new Error("No verified From identity for this account; add an alias in Settings");
  return {
    address: account.gmailAddress,
    displayName: null,
    replyToAddress: null,
    type: "GMAIL_HOSTED",
    credential: null,
    tenantId: account.tenantId,
    aliasId: null,
  };
}

async function sendViaSmtp(identity, mime, meta) {
  const credential = identity.credential;
  if (credential?.revokedAt) {
    throw new Error("SMTP credential is missing or revoked for this alias");
  }

  // Two unrelated credential sources, chosen by the alias itself:
  // - an owned SmtpCredential row keeps today's behaviour exactly;
  // - no credential on the alias means platform SES (server env only),
  //   routed by the From DOMAIN (identity.address) — an SES domain
  //   identity covers every address on the domain, so manual replies as
  //   hello@, orders@ or a staff alias need no per-alias setup. The
  //   platform path stays OFF until SES_SMTP_HOST/USER/PASS are set, and
  //   it never sends Google-hosted addresses (no DMARC alignment possible).
  let transportConfig;
  let rawBase64Url = mime.raw;
  let credentialId = null;
  if (credential) {
    transportConfig = {
      host: credential.host,
      port: credential.port,
      secure: credential.secure,
      auth: { user: credential.authUser, pass: decryptSecret(credential.secretCiphertext) },
    };
    credentialId = credential.id;
  } else {
    const ses = getPlatformSesConfig();
    const routing = ses ? sesRoutingForAddress(identity.address) : null;
    if (!ses || !routing) {
      if (isGoogleHostedAddress(identity.address)) {
        throw new Error("Google-hosted Gmail addresses must use the Gmail API path, not SES SMTP");
      }
      throw new Error("SMTP credential is missing or revoked for this alias");
    }
    transportConfig = {
      host: ses.host,
      port: ses.port,
      secure: ses.secure,
      auth: { user: ses.user, pass: ses.pass },
    };
    rawBase64Url = injectHeadersIntoRaw(mime.raw, sesHeadersForRouting(routing));
  }

  const { default: nodemailer } = await import("nodemailer");
  const transport = nodemailer.createTransport({
    ...transportConfig,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
  });
  try {
    // BCC the sending identity so a real copy lands in a mailbox. Gmail has
    // no Sent copy for third-party SMTP identities; the local SentMessage
    // below gives the app its own reliable Sent record. The owner can disable
    // this in Settings if they do not want the extra copy.
    const bccSelf = meta?.bccSelf !== false;
    const envelopeTo = [...new Set(
      bccSelf ? [...mime.recipients, identity.address] : mime.recipients,
    )];
    const info = await transport.sendMail({
      envelope: { from: identity.address, to: envelopeTo },
      raw: Buffer.from(rawBase64Url, "base64url"),
    });
    const messageId = info.messageId || mime.messageId;
    if (credentialId) {
      await prisma.smtpCredential.update({
        where: { id: credentialId },
        data: { lastUsedAt: new Date() },
      });
    }
    return messageId;
  } finally {
    transport.close();
  }
}

/** Send through the identity's provider; a caller-supplied From is never used. */
export async function sendEmail(userId, accountId, {
  to, cc, bcc, subject, body, attachments = [], aliasId = null, trackingPixelHtml = "",
}) {
  assertWritableRequest();
  const identity = await resolveIdentity(userId, accountId, aliasId);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  const formattedBody = String(body || "").replace(/\r?\n/g, "<br>");
  const finalBody = user?.signature
    ? `${formattedBody}<br><br>-- <br>${String(user.signature).replace(/\r?\n/g, "<br>")}`
    : formattedBody;

  const mime = buildMime({
    fromAddress: identity.address,
    fromName: identity.displayName,
    replyTo: identity.replyToAddress,
    to, cc, bcc, subject,
    body: finalBody + trackingPixelHtml,
    attachments,
  });

  // Send-path decision (owner decision 2026-12-06): an alias on an
  // SES-verified domain sends via platform SES even when the alias row
  // still says GMAIL_HOSTED — the domain identity covers every address
  // on it, so manual replies from hello@/orders@/staff aliases are
  // DMARC-aligned without touching each alias row. The account's own
  // @gmail.com address is never SES-routed (google-hosted guard) and
  // stays on the Gmail API. With SES unprovisioned this is exactly the
  // old behaviour.
  const sesRoute =
    !identity.credential && getPlatformSesConfig() ? sesRoutingForAddress(identity.address) : null;
  if (identity.type === "SMTP" || sesRoute) {
    const id = await withRetry(() => sendViaSmtp(identity, mime, {
      userId,
      accountId,
      aliasId,
      to,
      cc,
      bcc,
      subject,
      body: finalBody + trackingPixelHtml,
      bccSelf: user?.smtpBccSelf !== false,
    }));
    // Store the Sent copy outside the retryable transport call, so a transient
    // DB failure cannot cause a duplicate email on retry.
    try {
      await prisma.sentMessage.create({
        data: {
          userId,
          accountId,
          aliasId,
          fromAddress: identity.address,
          to: to || "",
          cc: cc || null,
          subject: subject || "(No Subject)",
          body: finalBody + trackingPixelHtml,
          messageId: id,
        },
      });
    } catch (error) {
      console.error("Failed to store SMTP Sent copy:", error?.message || "unknown error");
    }
    return { id, provider: "smtp" };
  }

  const gmail = await getGmailClient(userId, accountId);
  const res = await withRetry(() =>
    gmail.users.messages.send({ userId: "me", requestBody: { raw: mime.raw } })
  );
  return { ...res.data, provider: "gmail" };
}

/** Seed the Alias table from Gmail send-as while the API is still available. */
export async function syncSendAsAliases(userId, accountId) {
  assertWritableRequest();
  const gmail = await getGmailClient(userId, accountId);
  const res = await gmail.users.settings.sendAs.list({ userId: "me" });
  return Promise.all((res.data.sendAs || []).map(async (alias) => {
    const data = {
      displayName: alias.displayName || null,
      replyToAddress: alias.replyToAddress || null,
      verificationStatus: alias.verificationStatus || null,
    };
    const existing = await prisma.alias.findFirst({
      where: { accountId, sendAsEmail: alias.sendAsEmail },
      select: { id: true },
    });
    if (existing) {
      return prisma.alias.update({ where: { id: existing.id }, data });
    }
    return prisma.alias.create({
      data: {
        userId,
        accountId,
        sendAsEmail: alias.sendAsEmail,
        ...data,
        type: "GMAIL_HOSTED",
        verifiedAt: alias.verificationStatus === "accepted" ? new Date() : null,
      },
    });
  }));
}

/** Deprecated: Gmail send-as creation is blocked for consumer accounts. */
export async function addSendAsAlias(userId, accountId, name, email) {
  assertWritableRequest();
  const gmail = await getGmailClient(userId, accountId);
  const res = await gmail.users.settings.sendAs.create({
    userId: "me",
    requestBody: { sendAsEmail: email, displayName: name, treatAsAlias: true },
  });
  return res.data;
}

/** Raw Gmail send-as list — retained only for CLI compatibility. */
export async function getSendAsAliases(userId, accountId) {
  const gmail = await getGmailClient(userId, accountId);
  const res = await gmail.users.settings.sendAs.list({ userId: "me" });
  return res.data.sendAs || [];
}

/**
 * Marks messages as read
 */
export async function markAsRead(userId, messages) {
  assertWritableRequest();
  const byAccount = {};
  for(const msg of messages) {
    if(!byAccount[msg.accountId]) byAccount[msg.accountId] = [];
    byAccount[msg.accountId].push(msg.id);
  }

  for(const [accountId, ids] of Object.entries(byAccount)) {
    const gmail = await getGmailClient(userId, accountId);
    await gmail.users.messages.batchModify({
      userId: 'me',
      requestBody: {
        ids,
        removeLabelIds: ['UNREAD']
      }
    });
  }
}

/**
 * Marks messages as unread
 */
export async function markAsUnread(userId, messages) {
  assertWritableRequest();
  const byAccount = {};
  for(const msg of messages) {
    if(!byAccount[msg.accountId]) byAccount[msg.accountId] = [];
    byAccount[msg.accountId].push(msg.id);
  }

  for(const [accountId, ids] of Object.entries(byAccount)) {
    const gmail = await getGmailClient(userId, accountId);
    await gmail.users.messages.batchModify({
      userId: 'me',
      requestBody: {
        ids,
        addLabelIds: ['UNREAD']
      }
    });
  }
}

/**
 * Trashes messages
 */
export async function trashMessages(userId, messages) {
  assertWritableRequest();
  const byAccount = {};
  for(const msg of messages) {
    if(!byAccount[msg.accountId]) byAccount[msg.accountId] = [];
    byAccount[msg.accountId].push(msg.id);
  }

  for(const [accountId, ids] of Object.entries(byAccount)) {
    const gmail = await getGmailClient(userId, accountId);
    await gmail.users.messages.batchModify({
      userId: 'me',
      requestBody: {
        ids,
        addLabelIds: ['TRASH'],
        removeLabelIds: ['INBOX']
      }
    });
  }
}

/**
 * Moves messages to a specific label (removes from INBOX, adds labelId)
 */
export async function moveMessages(userId, messages, labelId) {
  assertWritableRequest();
  const byAccount = {};
  for(const msg of messages) {
    if(!byAccount[msg.accountId]) byAccount[msg.accountId] = [];
    byAccount[msg.accountId].push(msg.id);
  }

  for(const [accountId, ids] of Object.entries(byAccount)) {
    const gmail = await getGmailClient(userId, accountId);
    await gmail.users.messages.batchModify({
      userId: 'me',
      requestBody: {
        ids,
        addLabelIds: [labelId],
        removeLabelIds: ['INBOX']
      }
    });
  }
}

/**
 * Archives messages (removes from INBOX)
 */
export async function archiveMessages(userId, messages) {
  assertWritableRequest();
  const byAccount = {};
  for(const msg of messages) {
    if(!byAccount[msg.accountId]) byAccount[msg.accountId] = [];
    byAccount[msg.accountId].push(msg.id);
  }

  for(const [accountId, ids] of Object.entries(byAccount)) {
    const gmail = await getGmailClient(userId, accountId);
    await gmail.users.messages.batchModify({
      userId: 'me',
      requestBody: {
        ids,
        removeLabelIds: ['INBOX']
      }
    });
  }
}

/**
 * Unsnoozes messages (adds to INBOX, marks UNREAD)
 */
export async function unsnoozeMessages(userId, messages) {
  assertWritableRequest();
  const byAccount = {};
  for(const msg of messages) {
    if(!byAccount[msg.accountId]) byAccount[msg.accountId] = [];
    byAccount[msg.accountId].push(msg.id);
  }

  for(const [accountId, ids] of Object.entries(byAccount)) {
    const gmail = await getGmailClient(userId, accountId);
    await gmail.users.messages.batchModify({
      userId: 'me',
      requestBody: {
        ids,
        addLabelIds: ['INBOX', 'UNREAD']
      }
    });
  }
}

/**
 * Stars messages
 */
export async function starMessages(userId, messages) {
  assertWritableRequest();
  const byAccount = {};
  for(const msg of messages) {
    if(!byAccount[msg.accountId]) byAccount[msg.accountId] = [];
    byAccount[msg.accountId].push(msg.id);
  }

  for(const [accountId, ids] of Object.entries(byAccount)) {
    const gmail = await getGmailClient(userId, accountId);
    await gmail.users.messages.batchModify({
      userId: 'me',
      requestBody: {
        ids,
        addLabelIds: ['STARRED']
      }
    });
  }
}

/**
 * Unstars messages
 */
export async function unstarMessages(userId, messages) {
  assertWritableRequest();
  const byAccount = {};
  for(const msg of messages) {
    if(!byAccount[msg.accountId]) byAccount[msg.accountId] = [];
    byAccount[msg.accountId].push(msg.id);
  }

  for(const [accountId, ids] of Object.entries(byAccount)) {
    const gmail = await getGmailClient(userId, accountId);
    await gmail.users.messages.batchModify({
      userId: 'me',
      requestBody: {
        ids,
        removeLabelIds: ['STARRED']
      }
    });
  }
}

/**
 * Untrashes messages
 */
export async function untrashMessages(userId, messages) {
  assertWritableRequest();
  const byAccount = {};
  for(const msg of messages) {
    if(!byAccount[msg.accountId]) byAccount[msg.accountId] = [];
    byAccount[msg.accountId].push(msg.id);
  }

  for(const [accountId, ids] of Object.entries(byAccount)) {
    const gmail = await getGmailClient(userId, accountId);
    await gmail.users.messages.batchModify({
      userId: 'me',
      requestBody: {
        ids,
        removeLabelIds: ['TRASH']
      }
    });
  }
}

/**
 * Helper to ensure a label exists and return its ID
 */
async function ensureLabel(gmail, labelName) {
  try {
    const res = await gmail.users.labels.list({ userId: "me" });
    const existing = res.data.labels.find(l => l.name === labelName);
    if (existing) return existing.id;
    
    const createRes = await gmail.users.labels.create({
      userId: "me",
      requestBody: {
        name: labelName,
        labelListVisibility: "labelShow",
        messageListVisibility: "show"
      }
    });
    return createRes.data.id;
  } catch (e) {
    console.error("Error ensuring label", e);
    return null;
  }
}

/**
 * Processes one chunk (one page of one rule) of a retroactive audit.
 * Cursor: { ruleIndex: number, pageToken: string|null }
 * Returns: { done, cursor, processed, ruleName, totalRules, currentRuleIndex }
 */
export async function performAuditChunk(userId, accountId, cursor = null) {
  assertWritableRequest();
  const rules = await prisma.auditRule.findMany({
    where: { userId, enabled: true },
    orderBy: { createdAt: 'asc' }
  });

  if (rules.length === 0) return { done: true, processed: 0, message: "No rules configured" };

  const ruleIndex = cursor?.ruleIndex ?? 0;
  const pageToken = cursor?.pageToken ?? null;

  if (ruleIndex >= rules.length) return { done: true, processed: 0 };

  const rule = rules[ruleIndex];

  let accounts = await prisma.account.findMany({ where: { userId, provider: "google" } });
  if (accountId && accountId !== "unified") {
    accounts = accounts.filter(a => a.id === accountId);
  }

  let processed = 0;
  let nextPageTokenFromAPI = null;

  for (const account of accounts) {
    try {
      const gmail = await getGmailClient(userId, account.id);
      const labelId = await ensureLabel(gmail, rule.labelName);
      if (!labelId) continue;

      const effectiveQuery = `${rule.query} -label:"${rule.labelName}"`;
      const listRes = await gmail.users.messages.list({
        userId: "me",
        q: effectiveQuery,
        maxResults: 200,
        ...(pageToken && { pageToken })
      });

      const messages = listRes.data.messages || [];
      nextPageTokenFromAPI = listRes.data.nextPageToken || null;

      if (messages.length > 0) {
        const removeLabelIds = [];
        if (rule.archive) removeLabelIds.push("INBOX");
        if (rule.markRead) removeLabelIds.push("UNREAD");

        await gmail.users.messages.batchModify({
          userId: "me",
          requestBody: {
            ids: messages.map(m => m.id),
            addLabelIds: [labelId],
            ...(removeLabelIds.length > 0 && { removeLabelIds })
          }
        });
        processed += messages.length;
      }
    } catch (e) {
      console.error(`Audit chunk failed for account ${account.id}, rule "${rule.name}":`, e);
    }
  }

  if (nextPageTokenFromAPI) {
    return { done: false, cursor: { ruleIndex, pageToken: nextPageTokenFromAPI }, processed, ruleName: rule.name, totalRules: rules.length, currentRuleIndex: ruleIndex + 1 };
  } else if (ruleIndex + 1 < rules.length) {
    return { done: false, cursor: { ruleIndex: ruleIndex + 1, pageToken: null }, processed, ruleName: rule.name, totalRules: rules.length, currentRuleIndex: ruleIndex + 1 };
  } else {
    return { done: true, processed, ruleName: rule.name, totalRules: rules.length };
  }
}

/**
 * Performs the retroactive audit for all connected accounts
 */
export async function performAudit(userId, accountId) {
  assertWritableRequest();
  let accounts = await prisma.account.findMany({ where: { userId, provider: "google" } });
  
  // If an accountId is provided, filter to only that account
  if (accountId) {
    accounts = accounts.filter(acc => acc.id === accountId);
  }
  
  const rules = [
    { name: "Organizer/Finance", query: "(bank OR statement OR payment OR finance OR invoice OR receipt) -in:trash -in:draft" },
    { name: "Organizer/Services", query: "(unsubscribe OR notification OR alert OR account) -in:trash -in:draft" },
    { name: "Organizer/Newsletters", query: "(newsletter OR digest OR \"weekly update\") -subject:invoice -subject:receipt -subject:order -subject:payment -subject:bill -subject:statement -subject:security -subject:OTP -in:trash -in:draft" }
  ];

  for (const account of accounts) {
    try {
      const gmail = await getGmailClient(userId, account.id);
      
      for (const rule of rules) {
        const labelId = await ensureLabel(gmail, rule.name);
        if (!labelId) continue;
        
        let pageToken = undefined;
        do {
          const res = await gmail.users.messages.list({
            userId: "me",
            q: rule.query,
            maxResults: 200, // Process in batches
            pageToken
          });
          
          const messages = res.data.messages || [];
          if (messages.length > 0) {
            const ids = messages.map(m => m.id);
            await gmail.users.messages.batchModify({
              userId: "me",
              requestBody: {
                ids,
                addLabelIds: [labelId]
              }
            });
          }
          pageToken = res.data.nextPageToken;
        } while (pageToken);
      }
    } catch (e) {
      console.error(`Audit failed for account ${account.id}:`, e);
    }
  }
}


