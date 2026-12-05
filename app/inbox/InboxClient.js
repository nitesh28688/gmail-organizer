"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState, useRef } from "react";
import ComposeModal from "./ComposeModal";
import AIAssistant from "./AIAssistant";
import CmdKPalette from "./CmdKPalette";
import OnboardingModal from "./OnboardingModal";
import {
  Archive, Trash2, MailOpen, Star, Refresh, SlidersHorizontal, Keyboard, Menu,
  Inbox, Check, CheckCheck, ChevronLeft, Maximize2, Minimize2, Paperclip,
  Reply, Forward, AlertTriangle, ShieldAlert, Important, Clock, Folder,
  ClipboardList, Image as ImageIcon, FileText, Tag, Mail, Eye, EyeOff, X,
} from "../../components/Icons.js";

/* ---------------------------------------------------------------- constants */

const CACHE_TTL_MS = 60_000;
const CACHE_MAX_ENTRIES = 24;
const MAX_AUTO_RETRIES = 3;
const MAX_RETRY_DELAY_MS = 15_000;
const LABEL_CHIP_LIMIT = 2;
// Fixed row height — must match --lm-row-height in app/tokens.css + the
// .email-row height in globals.css exactly (virtual-list spacer math).
// 124px = row padding (12) + participant line + TWO-line subject (~37) +
// snippet line + the in-flow label/action mini-row below the snippet
// (owner 2026-12-05 round 2: subjects may wrap to 2 lines instead of
// truncating; density trade-off ~4.2 rows per 520px viewport vs ~5.0).
const ROW_HEIGHT = 124;
const OVERSCAN = 6;

// key -> { at, emails }. Bounded and expiring: a stale list must never survive
// a mutation that happened in another tab or via Pub/Sub.
const emailCache = new Map();
const spacesCache = new Map();
const SYSTEM_LABELS = new Set([
  "INBOX", "UNREAD", "STARRED", "IMPORTANT", "SENT", "DRAFT", "SPAM", "TRASH",
  "CHAT", "CATEGORY_PERSONAL", "CATEGORY_SOCIAL", "CATEGORY_PROMOTIONS",
  "CATEGORY_UPDATES", "CATEGORY_FORUMS",
]);

function cacheGet(key) {
  const hit = emailCache.get(key);
  if (!hit || Date.now() - hit.at > CACHE_TTL_MS) {
    emailCache.delete(key);
    return null;
  }
  return hit.emails;
}

function cacheSet(key, emails) {
  emailCache.delete(key);
  emailCache.set(key, { at: Date.now(), emails });
  while (emailCache.size > CACHE_MAX_ENTRIES) {
    emailCache.delete(emailCache.keys().next().value);
  }
}

function relativeDate(value) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay = (a, b) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (sameDay(d, now)) return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, yesterday)) return "Yesterday";
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

// Spaces are the authoritative query source. Look through top-level spaces and
// their subSpaces so domain children (accounts@nanoliss.in, Organizer/* labels)
// use their own query instead of the Organizer/* fallback.
/** True when a search string carries Gmail operators (from:, has:, ...).
 *  Operator queries go to Gmail RAW (unquoted) and skip the client-side
 *  fuzzy re-filter, whose token-AND over subject/from/preview would literal-
 *  match "from:a@b" and drop every server result. */
const SEARCH_OPERATOR_RE = /(^|\s)(from|to|subject|has|is|in|label|before|after|newer|older|filename|larger|smaller):/i;
function queryHasOperators(query) {
  return SEARCH_OPERATOR_RE.test(String(query || ""));
}

function findSpaceQuery(spaces, name) {
  if (!Array.isArray(spaces) || !name) return null;
  for (const s of spaces) {
    if (s?.name === name && s.query) return s.query;
    const nested = findSpaceQuery(s?.subSpaces, name);
    if (nested) return nested;
  }
  return null;
}

/* -------------------------------------------------------------- html message */

// Email HTML is rendered in a same-origin-but-scriptless sandbox. The iframe
// starts at a small minimum height and is measured both ways (shrink and grow)
// with a ResizeObserver, so a mail with empty leading markup never leaves a
// large blank block above the body.
const MESSAGE_FRAME_MIN_HEIGHT = 120;

const TRANSPARENT_PIXEL = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const SAFE_INLINE_MIME = /^image\/(png|jpeg|gif|webp|bmp)$/i;

function inlineDataUrl(attachment) {
  if (!attachment?.data || !SAFE_INLINE_MIME.test(attachment.mimeType || "")) return TRANSPARENT_PIXEL;
  const base64 = String(attachment.data).replace(/-/g, "+").replace(/_/g, "/");
  return `data:${attachment.mimeType};base64,${base64}`;
}

function HtmlMessage({ html, messageId, readable = true, attachments = [] }) {
  const frameRef = useRef(null);
  // Gmail inline images use cid: URLs that cannot resolve inside srcDoc.
  // Replace them with the attachment's inline data URL when available.
  const byCid = new Map();
  for (const att of attachments) {
    if (att.contentId) byCid.set(String(att.contentId).toLowerCase(), att);
    if (att.filename) byCid.set(String(att.filename).toLowerCase(), att);
  }
  const safeHtml = String(html || "").replace(/cid:([^"'\s)>]+)/gi, (match, cid) => {
    const att = byCid.get(String(cid).toLowerCase());
    return att ? inlineDataUrl(att) : TRANSPARENT_PIXEL;
  });

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return undefined;
    // Read tokens at call time from body: light-mode overrides live on
    // body.light-mode, and the class can change after hydration.
    const token = (name) => getComputedStyle(document.body).getPropertyValue(name).trim();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(fit) : null;
    const observed = new Set();

    // The iframe is its own document, so parent CSS variables do not inherit.
    // Push the theme tokens in explicitly, and re-apply on every (re)load.
    function applyTheme() {
      try {
        const doc = frame.contentDocument;
        if (!doc?.head) return;
        let style = doc.getElementById("lm-message-theme");
        if (!style) {
          style = doc.createElement("style");
          style.id = "lm-message-theme";
          doc.head.appendChild(style);
        }
        const readableCss = readable
          ? `body, div, table, thead, tbody, tfoot, tr, td, th, caption, p, span, section, font, center, small, strong, b, i, em, li, h1, h2, h3, h4, blockquote { background: transparent !important; background-color: transparent !important; color: ${token("--text-primary")} !important; opacity: 1 !important; } ` +
            `a, a span { color: ${token("--accent")} !important; }`
          : "";
        style.textContent =
          `:root { color-scheme: ${document.body.classList.contains("light-mode") ? "light" : "dark"}; } ` +
          `body { background: ${token("--bg-surface")}; color: ${token("--text-primary")}; } ` +
          `a { color: ${token("--accent")}; } ${readableCss}`;
      } catch {
        // The same-origin sandbox normally permits this; keep defaults otherwise.
      }
    }

    function fit() {
      try {
        const doc = frame.contentDocument;
        const measured = Math.max(
          doc?.documentElement?.scrollHeight || 0,
          doc?.body?.scrollHeight || 0
        );
        const next = `${Math.max(MESSAGE_FRAME_MIN_HEIGHT, measured + 16)}px`;
        if (frame.style.height !== next) frame.style.height = next;
        if (observer && doc) {
          for (const target of [doc.body, doc.documentElement]) {
            if (target && !observed.has(target)) {
              observed.add(target);
              observer.observe(target);
            }
          }
        }
      } catch {
        // Cross-origin content: keep the minimum height.
      }
    }

    const onLoad = () => { applyTheme(); fit(); };
    applyTheme();
    fit();
    frame.addEventListener("load", onLoad);

    // Re-apply the theme whenever the app switches light/dark, including the
    // brief flip that happens while hydrated state catches up with the inline
    // theme script. Without this, the iframe keeps stale dark colours on light.
    const themeObserver = typeof MutationObserver !== "undefined"
      ? new MutationObserver(() => { applyTheme(); fit(); })
      : null;
    themeObserver?.observe(document.body, { attributes: true, attributeFilter: ["class"] });

    return () => {
      frame.removeEventListener("load", onLoad);
      themeObserver?.disconnect();
      observer?.disconnect();
    };
  }, [safeHtml, readable]);

  return (
    <iframe
      ref={frameRef}
      title={`Message ${messageId || "body"}`}
      sandbox="allow-same-origin"
      referrerPolicy="strict-origin-when-cross-origin"
      srcDoc={`<!DOCTYPE html><html><head><meta name="referrer" content="strict-origin-when-cross-origin"><style>body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; line-height: 1.6; padding: 16px 20px; margin: 0; word-wrap: break-word; } a { text-decoration: none; } a:hover { text-decoration: underline; } img { max-width: 100%; height: auto; border-radius: 4px; } table, div, td { color: inherit; }</style></head><body>${safeHtml}</body></html>`}
      style={{ width: "100%", height: `${MESSAGE_FRAME_MIN_HEIGHT}px`, minHeight: `${MESSAGE_FRAME_MIN_HEIGHT}px`, border: "none", background: "transparent", display: "block" }}
    />
  );
}

/* ------------------------------------------------------------------ component */

export default function InboxPage({ openConnectPopup } = {}) {
  const searchParams = useSearchParams();
  const space = searchParams.get("space") || "Inbox";
  const activeAccountId = searchParams.get("account") || "";
  const activeLabelId = searchParams.get("labelId") || "";
  // A future sidebar link can pass ?q=<gmail query>; spaces data is the other
  // authoritative source. Both are preferred over the hardcoded fallback.
  const urlSpaceQuery = searchParams.get("q") || "";

  const [emails, setEmails] = useState([]);
  const [loadError, setLoadError] = useState(null); // null | { quota, message }
  const [loading, setLoading] = useState(true);
  const [activeEmail, setActiveEmail] = useState(null);
  const [readerMode, setReaderMode] = useState("pane"); // 'pane' | 'full'
  const [readableMail, setReadableMail] = useState(true); // neutralise sender CSS for legibility

  const activeEmailRef = useRef(null);
  const readerModeRef = useRef("pane");
  const emailsRef = useRef([]);
  const originIndexRef = useRef(-1);
  const fullReaderRef = useRef(null);

  // Undo Send State
  const pendingSendRef = useRef(null);
  const [undoToast, setUndoToast] = useState("");
  const [snoozeMenuOpen, setSnoozeMenuOpen] = useState(false);
  const [moveMenuOpen, setMoveMenuOpen] = useState(false);
  const [bulkMoveMenuOpen, setBulkMoveMenuOpen] = useState(false);
  // Touch-only devices reveal a row's quick actions on the first tap instead of
  // showing four buttons on every row. Mouse/keyboard use CSS hover/focus.
  const [touchRevealedId, setTouchRevealedId] = useState(null);
  const [userLabels, setUserLabels] = useState([]);
  const [newLabelName, setNewLabelName] = useState("");
  const [creatingLabel, setCreatingLabel] = useState(false);
  const [apiContacts, setApiContacts] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const accountsRef = useRef([]);
  // accountsLoaded is set ONLY by a successful /api/gmail/accounts fetch, so
  // "loaded and empty" (connect panel) stays distinct from "not loaded yet"
  // and from "fetch failed" (neither may show the connect panel).
  const [accountsLoaded, setAccountsLoaded] = useState(false);
  const accountsLoadedRef = useRef(false);
  const [connectStarting, setConnectStarting] = useState(false);
  const [connectError, setConnectError] = useState("");
  const [labelColors, setLabelColors] = useState({}); // id -> { name, backgroundColor, textColor }
  const labelsLoadedForRef = useRef(null);
  const spacesRef = useRef([]);

  // Compose State
  const [composeOpen, setComposeOpen] = useState(false);
  const composeOpenRef = useRef(false);
  const [composeTo, setComposeTo] = useState("");
  const [composeSubject, setComposeSubject] = useState("");
  const [composeBody, setComposeBody] = useState("");
  const [composeAttachments, setComposeAttachments] = useState([]);
  const [composeDraftId, setComposeDraftId] = useState(null);
  const [composeAccountId, setComposeAccountId] = useState("");

  // Search & Filters State
  const [searchQuery, setSearchQuery] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [filterTo, setFilterTo] = useState("");
  const [filterFrom, setFilterFrom] = useState("");
  const [filterSubject, setFilterSubject] = useState("");
  const [filterAttachment, setFilterAttachment] = useState(false);
  const [filterUnread, setFilterUnread] = useState(false);
  const filterEffectGuardRef = useRef("init"); // 'init' | 'reset' | 'ready'

  // Multi-Select State
  const [selectedEmails, setSelectedEmails] = useState([]);
  const [isDeleting, setIsDeleting] = useState(false);
  const [nextPageToken, setNextPageToken] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);
  const [showSubscriptions, setShowSubscriptions] = useState(false);
  const [subscriptions, setSubscriptions] = useState(null);
  const [loadingSubscriptions, setLoadingSubscriptions] = useState(false);
  const [threadSearch, setThreadSearch] = useState("");
  const [showShortcuts, setShowShortcuts] = useState(false);
  const showShortcutsRef = useRef(false);
  // Scheduled space: pending SEND_LATER / SNOOZE tasks (GET /api/gmail/schedule).
  const [scheduledTasks, setScheduledTasks] = useState([]);
  const touchStartX = useRef(null);
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const focusedIndexRef = useRef(-1);

  // Toast State
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const retryTimerRef = useRef(null);
  const retryAttemptRef = useRef(0);
  const scrollRafRef = useRef(null);
  const lastPushAtRef = useRef(null);

  // Virtual list: the list pane is the scroll container. Only rows near the
  // viewport (plus overscan) are mounted; spacers preserve scrollbar height.
  const [listViewport, setListViewport] = useState({ scrollTop: 0, height: 600 });
  const listScrollRef = useRef(null);
  const listWindowRef = useRef(null);

  const fetchInboxRef = useRef(null);
  const afterMailMutationRef = useRef(null);
  const handleEmailClickRef = useRef(null);
  const openThreadParamRef = useRef(null);

  /* -------------------------------------------------------------- small helpers */

  const showToast = (message) => {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3000);
  };

  const handleListScroll = (e) => {
    const el = e.currentTarget;
    const scrollTop = el.scrollTop;
    const height = el.clientHeight || 600;
    if (scrollRafRef.current) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      setListViewport((prev) =>
        prev.scrollTop === scrollTop && prev.height === height ? prev : { scrollTop, height }
      );
    });
  };

  const closeReader = () => {
    const index = originIndexRef.current;
    setActiveEmail(null);
    setReaderMode("pane");
    if (index >= 0) {
      requestAnimationFrame(() => {
        listScrollRef.current?.querySelector(`[data-row-index="${index}"]`)?.focus();
      });
    }
  };

  function invalidateCache() {
    // Invalidate everything for this account so mutations never leave stale
    // folders behind; the next visit revalidates (stale-while-revalidate).
    for (const key of [...emailCache.keys()]) {
      if (key.endsWith(`_${activeAccountId}`)) emailCache.delete(key);
    }
    // SMTP Sent is keyed by account too, but be safe and clear all SMTP Sent.
    for (const key of [...emailCache.keys()]) {
      if (key.startsWith("SMTP Sent_")) emailCache.delete(key);
    }
    // Invalidate the spaces cache too so newly created labels/rules show up.
    spacesCache.delete(activeAccountId);
  }

  // THE single post-mutation hook: invalidate, refresh sidebar counts, and
  // optionally refetch the list. Every mutation path uses this helper.
  function afterMailMutation({ refreshList = false, preserveActive = false } = {}) {
    invalidateCache();
    window.dispatchEvent(new Event("refreshCounts"));
    if (refreshList) fetchInboxRef.current?.({ preserveActive });
  }

  const clearRetryTimer = () => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  };

  const scheduleRetry = () => {
    clearRetryTimer();
    if (retryAttemptRef.current >= MAX_AUTO_RETRIES) return;
    const delay = Math.min(MAX_RETRY_DELAY_MS, 1000 * 2 ** retryAttemptRef.current);
    retryAttemptRef.current += 1;
    retryTimerRef.current = setTimeout(() => {
      retryTimerRef.current = null;
      fetchInboxRef.current?.({ preserveActive: true });
    }, delay);
  };

  /* ------------------------------------------------------------- data fetching */

  async function loadLabelColors(accountId) {
    if (!accountId || labelsLoadedForRef.current === accountId) return;
    labelsLoadedForRef.current = accountId;
    try {
      // One request per account — never per row. The same payload fills the
      // Move-To label menu and the id -> chip colour map.
      const res = await fetch(`/api/gmail/labels?accountId=${encodeURIComponent(accountId)}`);
      if (!res.ok) throw new Error(`Labels request failed (${res.status})`);
      const data = await res.json();
      const labels = Array.isArray(data.labels) ? data.labels : [];
      const map = {};
      for (const label of labels) {
        if (!label?.id) continue;
        map[label.id] = {
          name: label.name || label.id,
          backgroundColor: label.color?.backgroundColor || "var(--accent-soft)",
          textColor: label.color?.textColor || "var(--text-primary)",
        };
      }
      setLabelColors(map);
      setUserLabels(labels);
    } catch {
      labelsLoadedForRef.current = null;
    }
  }

  const buildQuery = () => {
    let baseQuery = "";
    if (urlSpaceQuery) {
      baseQuery = urlSpaceQuery;
    } else if (space === "Inbox") {
      baseQuery = "in:inbox";
    } else if (space === "All Mail") {
      baseQuery = "-in:trash";
    } else if (space === "Starred") {
      baseQuery = "is:starred";
    } else if (space === "Drafts") {
      baseQuery = "in:draft";
    } else if (space === "Sent") {
      baseQuery = "in:sent";
    } else if (space === "Spam") {
      baseQuery = "in:spam";
    } else if (space === "Trash") {
      baseQuery = "in:trash";
    } else {
      const fromSpaces = findSpaceQuery(spacesRef.current, space);
      if (fromSpaces) {
        baseQuery = fromSpaces;
      } else if (space.includes("@")) {
        // Subspace by email address (child of Nanoliss / Linear Ventures).
        baseQuery = `(to:${space} OR from:${space}) -in:trash -in:draft`;
      } else if (space === "Services") {
        baseQuery = "(receipt OR invoice OR order OR service) -in:trash -in:draft";
      } else if (space === "Finance") {
        baseQuery = "(bank OR statement OR payment OR finance) -in:trash -in:draft";
      } else {
        baseQuery = `label:"Organizer/${space}" -in:trash`;
      }
    }
    let q = baseQuery;
    if (searchQuery) {
      // Append RAW: Gmail ANDs bare terms (matching the client fuzzy filter)
      // and interprets operators (from:, has:, ...) — the old quoting of any
      // multi-word query turned operator searches into a literal phrase.
      q += ` ${searchQuery.trim()}`;
    }
    if (filterTo) q += ` to:${filterTo}`;
    if (filterFrom) q += ` from:${filterFrom}`;
    if (filterSubject) q += ` subject:${filterSubject}`;
    if (filterAttachment) q += " has:attachment";
    if (filterUnread) q += " is:unread";
    return q.trim();
  };

  async function fetchInbox({ preserveActive = false, force = false, silent = false } = {}) {
    // Don't disrupt UI state while composing or during the undo-send countdown.
    if (composeOpenRef.current || pendingSendRef.current) return;
    clearRetryTimer();

    // Zero linked Google accounts (accounts fetch already SUCCEEDED with []):
    // the messages endpoint can only fail here ("User has no Google account
    // linked"), which would surface the misleading "couldn't refresh" banner
    // and retry forever. The Connect-your-Gmail panel replaces the list
    // instead; after connecting, the embed frame reloads with accounts present.
    if (accountsLoadedRef.current && (accountsRef.current || []).length === 0) {
      setLoadError(null);
      setLoading(false);
      return;
    }

    // Scheduled space: pending send-later + snoozed tasks, not Gmail rows.
    // (Checked before the cache path — this space is never Gmail-cached.)
    if (space === "Scheduled") {
      if (!silent) setLoading(true);
      setEmails([]);
      setSelectedEmails([]);
      setNextPageToken(null);
      try {
        const res = await fetch(`/api/gmail/schedule?accountId=${encodeURIComponent(activeAccountId)}`);
        if (!res.ok) throw new Error(`Scheduled request failed (${res.status})`);
        const data = await res.json();
        setScheduledTasks(Array.isArray(data.tasks) ? data.tasks : []);
        setLoadError(null);
      } catch {
        setScheduledTasks([]);
        setLoadError({ quota: false, message: "Couldn't load scheduled messages. Your other folders are unaffected." });
      } finally {
        setLoading(false);
      }
      return;
    }

    const isSmtpSent = space === "SMTP Sent";
    const isBasicQuery = !searchQuery && !filterTo && !filterFrom && !filterSubject && !filterAttachment && !filterUnread;
    const cacheKey = `${space}_${activeAccountId}`;

    if (!force && isBasicQuery) {
      const cached = cacheGet(cacheKey);
      if (cached) {
        setEmails(cached);
        setLoadError(null);
        setLoading(false);
        if (!preserveActive) {
          setSelectedEmails([]);
          setTouchRevealedId(null);
          setNextPageToken(null);
          setShowSubscriptions(false);
          setSubscriptions(null);
          setFocusedIndex(-1);
          if (listScrollRef.current) listScrollRef.current.scrollTop = 0;
          setListViewport((prev) => ({ ...prev, scrollTop: 0 }));
        }
        // Show cached instantly; rely on explicit refresh (mutations) and
        // visibility-change revalidation instead of a background fetch on every
        // navigation, which caused extra lag and re-renders.
        return;
      }
    }

    if (!silent) setLoading(true);
    setSelectedEmails([]);
    setTouchRevealedId(null);
    setNextPageToken(null);
    setShowSubscriptions(false);
    setSubscriptions(null);
    if (!preserveActive) {
      // A normal refresh resets the reading pane; ping/count refreshes do not.
      setActiveEmail(null);
      setFocusedIndex(-1);
      if (listScrollRef.current) listScrollRef.current.scrollTop = 0;
      setListViewport((prev) => ({ ...prev, scrollTop: 0 }));
    }

    try {
      let url;
      if (isSmtpSent) {
        let sentAccountId = activeAccountId;
        if (!sentAccountId || sentAccountId === "unified") {
          const known = (accountsRef.current || []).filter((a) => a?.id && a.id !== "unified");
          sentAccountId = known[0]?.id || "";
          if (!sentAccountId) {
            const accountsRes = await fetch("/api/gmail/accounts");
            if (!accountsRes.ok) throw new Error("Accounts request failed");
            const accountData = await accountsRes.json();
            const first = (accountData.accounts || []).find((a) => a?.id && a.id !== "unified");
            if (first) {
              sentAccountId = first.id;
              accountsRef.current = accountData.accounts;
              setAccounts(accountData.accounts);
            }
            if (Array.isArray(accountData.accounts)) {
              accountsLoadedRef.current = true;
              setAccountsLoaded(true);
            }
          }
        }
        url = `/api/sent?accountId=${encodeURIComponent(sentAccountId)}`;
      } else {
        url = `/api/gmail/messages?q=${encodeURIComponent(buildQuery())}&accountId=${encodeURIComponent(activeAccountId)}`;
      }
      const res = await fetch(url);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const quota = res.status === 429 || res.status === 503 || /quota/i.test(data?.error || "");
        const error = new Error(
          quota ? "Gmail quota exceeded" : `Inbox request failed (${res.status})`
        );
        error.quota = quota;
        throw error;
      }
      let results = data.emails || [];
      if (searchQuery && !isSmtpSent && !queryHasOperators(searchQuery)) results = filterByFuzzySearch(results, searchQuery);
      setEmails(results);
      setNextPageToken(isSmtpSent ? null : data.nextPageToken || null);
      if (isBasicQuery) cacheSet(cacheKey, data.emails || []);
      retryAttemptRef.current = 0;
      setLoadError(null);
    } catch (e) {
      // Same zero-accounts case as the guard above (a fetch that raced ahead
      // of the accounts result): never the generic refresh banner or a retry
      // loop — there is no mailbox to refresh until one is connected.
      if (accountsLoadedRef.current && (accountsRef.current || []).length === 0) {
        setLoadError(null);
        return;
      }
      console.error("Failed to load emails:", e?.message || "unknown error");
      // Keep the previous list visible; a banner reports the failure.
      setLoadError({
        quota: !!e.quota,
        message: e.quota
          ? "Gmail's quota is exhausted. We'll retry with backoff — your existing messages are still shown."
          : "We couldn't refresh this inbox. Your existing messages are still shown.",
      });
      scheduleRetry();
    } finally {
      setLoading(false);
    }
  }

  fetchInboxRef.current = fetchInbox;
  afterMailMutationRef.current = afterMailMutation;

  // "Connect your Gmail" (zero-accounts panel). The popup is opened
  // SYNCHRONOUSLY first — via EmbedClient's openConnectPopup prop in the
  // embed, directly here standalone — so it still counts as a click gesture
  // after the async start POST; the blank popup is then navigated to the
  // Google URL. A blocked popup (null) falls back to navigating this frame.
  // On success the callback page postMessages the opener and EmbedClient
  // reloads the frame, refetching accounts with the new mailbox present.
  const handleConnectGmail = async () => {
    if (connectStarting) return;
    setConnectError("");
    setConnectStarting(true);
    let popup = null;
    try {
      popup = openConnectPopup ? openConnectPopup() : window.open("", "lm-connect-gmail", "popup,width=560,height=640");
    } catch {
      popup = null;
    }
    try {
      const res = await fetch("/api/embed/connect/start", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.url) {
        throw new Error(typeof data?.error === "string" && data.error ? data.error : "connect start failed");
      }
      if (popup && !popup.closed) {
        popup.location.href = data.url;
      } else {
        window.location.href = data.url;
      }
    } catch (e) {
      try { popup?.close(); } catch { /* already gone */ }
      setConnectError(e?.message && e.message !== "connect start failed" ? e.message : "Couldn't start connecting Gmail. Please try again.");
      setConnectStarting(false);
    }
  };

  const fetchMore = async () => {
    if (!nextPageToken || loadingMore || space === "SMTP Sent") return;
    setLoadingMore(true);
    try {
      const res = await fetch(
        `/api/gmail/messages?q=${encodeURIComponent(buildQuery())}&accountId=${encodeURIComponent(activeAccountId)}&pageToken=${encodeURIComponent(nextPageToken)}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(`Load more failed (${res.status})`);
      setEmails((prev) => {
        let newEmails = data.emails || [];
        if (searchQuery && !queryHasOperators(searchQuery)) newEmails = filterByFuzzySearch(newEmails, searchQuery);
        const combined = [...prev, ...newEmails];
        combined.sort((a, b) => b.internalDate - a.internalDate);
        return combined;
      });
      setNextPageToken(data.nextPageToken || null);
    } catch (e) {
      console.error("Failed to load more emails", e);
      showToast("Couldn't load more messages");
    } finally {
      setLoadingMore(false);
    }
  };

  /* -------------------------------------------------------------- open a thread */

  async function handleEmailClick(email, index = -1) {
    setThreadSearch("");
    const rowIndex = index >= 0 ? index : emailsRef.current.findIndex((e) => e.id === email.id);
    originIndexRef.current = rowIndex;
    if (rowIndex >= 0) setFocusedIndex(rowIndex);

    // Locally stored SMTP sends are not Gmail threads; render the stored body.
    if (email.isLocalSent) {
      setActiveEmail({
        ...email,
        isLoading: false,
        threadMessages: [{
          id: email.id, from: email.from, to: email.to, subject: email.subject,
          text: email.snippet || "", date: email.date, accountId: email.accountId,
        }],
      });
      return;
    }

    setActiveEmail({ ...email, isLoading: true, threadMessages: [] });
    try {
      const res = await fetch(`/api/gmail/thread?threadId=${encodeURIComponent(email.threadId)}&accountId=${encodeURIComponent(email.accountId)}`);
      const data = await res.json();
      if (!res.ok || data.error) throw new Error(data.error || `Thread request failed (${res.status})`);
      const threadMessages = data.messages || [];
      setActiveEmail({ ...email, threadMessages, isLoading: false });

      if (email.isUnread) {
        setEmails((prev) => prev.map((m) => (m.id === email.id ? { ...m, isUnread: false } : m)));
        try {
          const readRes = await fetch("/api/gmail/markRead", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ messages: [{ id: email.id, accountId: email.accountId }] }),
          });
          if (!readRes.ok) throw new Error("Mark read failed");
          afterMailMutation();
        } catch (e) {
          console.error("markRead failed", e);
        }
      }
    } catch (e) {
      console.error(e);
      showToast("Error loading thread");
      closeReader();
    }
  }

  handleEmailClickRef.current = handleEmailClick;

  async function openThreadParam(threadId) {
    const found = emailsRef.current.find((e) => e.threadId === threadId || e.id === threadId);
    if (found) {
      handleEmailClickRef.current?.(found);
      return;
    }
    // CmdK can find a thread outside the current basic query. Build a minimal
    // reader state directly from the thread endpoint in that case.
    try {
      const res = await fetch(`/api/gmail/thread?threadId=${encodeURIComponent(threadId)}&accountId=${encodeURIComponent(activeAccountId)}`);
      const data = await res.json();
      if (!res.ok || data.error) return;
      const first = data.messages?.[0];
      if (!first) return;
      originIndexRef.current = -1;
      setActiveEmail({
        id: first.id,
        threadId,
        accountId: activeAccountId,
        subject: first.subject || "(No subject)",
        from: first.from || "",
        to: first.to || "",
        date: first.date,
        labelIds: [],
        isUnread: false,
        isLoading: false,
        threadMessages: data.messages || [],
      });
    } catch {
      // A stale ?thread= link should not break the inbox.
    }
  }

  openThreadParamRef.current = openThreadParam;

  /* ------------------------------------------------------------------ effects */

  useEffect(() => { activeEmailRef.current = activeEmail; }, [activeEmail]);
  useEffect(() => { readerModeRef.current = readerMode; }, [readerMode]);
  useEffect(() => { emailsRef.current = emails; }, [emails]);
  useEffect(() => { accountsRef.current = accounts; }, [accounts]);
  useEffect(() => { composeOpenRef.current = composeOpen; }, [composeOpen]);
  useEffect(() => { focusedIndexRef.current = focusedIndex; }, [focusedIndex]);
  useEffect(() => { showShortcutsRef.current = showShortcuts; }, [showShortcuts]);

  useEffect(() => {
    const el = listScrollRef.current;
    if (!el) return undefined;
    const measure = () => setListViewport((prev) => ({ ...prev, height: el.clientHeight || 600 }));
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Keep a keyboard-focused row visible even though most rows are not mounted.
  useEffect(() => {
    if (focusedIndex < 0 || focusedIndex >= emails.length) return;
    const scroller = listScrollRef.current;
    const windowEl = listWindowRef.current;
    if (!scroller || !windowEl) return;
    const listTop = windowEl.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    const rowTop = listTop + focusedIndex * ROW_HEIGHT;
    const viewTop = scroller.scrollTop;
    const viewBottom = viewTop + scroller.clientHeight;
    if (rowTop < viewTop) scroller.scrollTop = Math.max(0, rowTop - 8);
    else if (rowTop + ROW_HEIGHT > viewBottom) scroller.scrollTop = rowTop + ROW_HEIGHT - scroller.clientHeight + 8;
  }, [focusedIndex, emails.length]);

  useEffect(() => {
    if (focusedIndexRef.current >= emails.length) {
      const next = Math.max(-1, emails.length - 1);
      focusedIndexRef.current = next;
      setFocusedIndex(next);
    }
  }, [emails.length]);

  useEffect(() => {
    if (readerMode === "full") fullReaderRef.current?.focus();
  }, [readerMode]);

  // ONE mount / account-change fetch. The unread-filter effect below skips the
  // initial render and the reset caused here, so there is no second fetch.
  useEffect(() => {
    let cancelled = false;
    // Only the authoritative spaces lookup is time-boxed; contacts/accounts
    // must not be cancelled if spaces is slow.
    const spacesController = new AbortController();
    const timeout = setTimeout(() => spacesController.abort(), 1500);

    // Resetting the unread filter on a space/account change must not fire a
    // second fetch: the filter effect consumes the 'reset' guard set here.
    if (filterUnread) filterEffectGuardRef.current = "reset";
    queueMicrotask(() => {
      setSearchQuery("");
      setFilterTo("");
      setFilterFrom("");
      setFilterSubject("");
      setFilterAttachment(false);
      setFilterUnread(false);
    });
    retryAttemptRef.current = 0;

    const getJson = async (url) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      return res.json();
    };

    // Start auxiliary requests now so they overlap the (time-boxed) spaces
    // lookup instead of adding latency to it.
    const auxiliary = Promise.allSettled([
      getJson(`/api/gmail/contacts?accountId=${encodeURIComponent(activeAccountId)}`),
      getJson("/api/gmail/accounts"),
      Promise.resolve().then(() => loadLabelColors(activeAccountId)),
    ]);

    (async () => {
      const cached = spacesCache.get(activeAccountId);
      if (cached && Date.now() - cached.at < 5 * 60_000) {
        spacesRef.current = cached.spaces;
      } else {
        try {
          const res = await fetch(`/api/gmail/spaces?accountId=${encodeURIComponent(activeAccountId)}`, { signal: spacesController.signal });
          if (!res.ok) throw new Error(`Spaces request failed (${res.status})`);
          const data = await res.json();
          if (Array.isArray(data.spaces)) {
            spacesRef.current = data.spaces;
            spacesCache.set(activeAccountId, { at: Date.now(), spaces: data.spaces });
          }
        } catch {
          // Fall back to the built-in queries; subspaces still work by pattern.
        }
      }

      const [contactsResult, accountsResult] = await auxiliary;
      if (cancelled) return;

      if (contactsResult.status === "fulfilled" && contactsResult.value?.contacts) {
        setApiContacts(contactsResult.value.contacts);
      }
      if (accountsResult.status === "fulfilled" && Array.isArray(accountsResult.value?.accounts)) {
        const list = accountsResult.value.accounts;
        accountsRef.current = list;
        setAccounts(list);
        // Successful fetch — including an empty list. Only now may the
        // zero-accounts connect panel show (and fetchInbox stand down).
        accountsLoadedRef.current = true;
        setAccountsLoaded(true);
        // Register once per account per browser session; doing this for every
        // account on every fetch exhausts Gmail's per-user API quota.
        if (process.env.NEXT_PUBLIC_PUBSUB_ENABLED !== "false" && activeAccountId && activeAccountId !== "unified") {
          let watched = [];
          try { watched = JSON.parse(sessionStorage.getItem("lmWatchedAccounts") || "[]"); } catch { /* ignore */ }
          if (!watched.includes(activeAccountId)) {
            watched.push(activeAccountId);
            try { sessionStorage.setItem("lmWatchedAccounts", JSON.stringify(watched)); } catch { /* ignore */ }
            fetch("/api/gmail/watch", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ accountId: activeAccountId }),
            })
              .then((res) => { if (!res.ok) console.error("Watch registration failed:", res.status); })
              .catch(() => {});
          }
        }
      }

      // Exactly one inbox fetch per space/account transition.
      await fetchInboxRef.current?.();
      if (!cancelled) {
        const threadParam = searchParams.get("thread");
        if (threadParam) await openThreadParamRef.current?.(threadParam);
      }
    })();

    return () => {
      cancelled = true;
      clearTimeout(timeout);
      spacesController.abort();
    };
    // searchParams is intentionally read inside: only space/account transitions
    // should trigger a fetch; ?thread= is an initial-open hint, not a filter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [space, activeAccountId]);

  // Revalidate when the tab regains focus/visibility so data never stays
  // stale without a hard refresh.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (composeOpenRef.current || pendingSendRef.current) return;
      fetchInboxRef.current?.({ preserveActive: true, force: true, silent: true });
      window.dispatchEvent(new Event("refreshCounts"));
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, []);

  // Real unread-filter transitions refetch; the first render is skipped so this
  // effect never doubles the single mount/account fetch above.
  useEffect(() => {
    const guard = filterEffectGuardRef.current;
    if (guard !== "ready") {
      filterEffectGuardRef.current = "ready";
      return;
    }
    setNextPageToken(null);
    fetchInboxRef.current?.();
  }, [filterUnread]);

  // Ping for new mail via Pub/Sub state (20s to conserve Gmail quota). Refs keep
  // the interval free of stale closures.
  useEffect(() => {
    const pingId = setInterval(async () => {
      if (composeOpenRef.current || pendingSendRef.current) return;
      try {
        const res = await fetch("/api/gmail/ping");
        if (!res.ok) return;
        const data = await res.json();
        if (!data.lastPushAt) return;
        if (lastPushAtRef.current && data.lastPushAt !== lastPushAtRef.current) {
          lastPushAtRef.current = data.lastPushAt;
          afterMailMutationRef.current?.({ refreshList: true, preserveActive: true });
        } else {
          lastPushAtRef.current = data.lastPushAt;
        }
      } catch {
        // Ignore network errors quietly.
      }
    }, 20000);
    return () => clearInterval(pingId);
  }, []);

  // Clear every timer we own on unmount.
  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    if (scrollRafRef.current) cancelAnimationFrame(scrollRafRef.current);
    if (pendingSendRef.current) {
      clearTimeout(pendingSendRef.current.timerId);
      clearInterval(pendingSendRef.current.countdownTimerId);
    }
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (composeOpenRef.current) return;

      // Escape first, even from a field: shortcuts overlay, then full screen,
      // then the open message.
      if (e.key === "Escape" && (showShortcutsRef.current || readerModeRef.current === "full" || activeEmailRef.current)) {
        e.preventDefault();
        if (showShortcutsRef.current) setShowShortcuts(false);
        else if (readerModeRef.current === "full") setReaderMode("pane");
        else closeReader();
        return;
      }
      if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT") return;
      if (e.target.isContentEditable) return;
      if (e.key === "f" && activeEmailRef.current) {
        e.preventDefault();
        setReaderMode((m) => (m === "full" ? "pane" : "full"));
        return;
      }
      if (readerModeRef.current === "full") return;

      const fi = focusedIndexRef.current;
      const listTarget = activeEmailRef.current || (fi >= 0 ? emails[fi] : null);
      if (e.key === "?") {
        e.preventDefault();
        setShowShortcuts((v) => !v);
      } else if (e.key === "/") {
        e.preventDefault();
        const searchEl = document.getElementById("lm-search-input");
        if (searchEl) { searchEl.focus(); searchEl.select?.(); }
      } else if (e.key === "j" || e.key === "k") {
        e.preventDefault();
        const delta = e.key === "j" ? 1 : -1;
        if (activeEmailRef.current && emails.length) {
          // In the reader, j/k move to the next/previous message (Gmail).
          const base = originIndexRef.current >= 0 ? originIndexRef.current : fi;
          const next = Math.min(Math.max(base + delta, 0), emails.length - 1);
          if (emails[next]) handleEmailClick(emails[next], next);
        } else {
          setFocusedIndex((i) => Math.min(Math.max(i + delta, 0), Math.max(emails.length - 1, 0)));
        }
      } else if ((e.key === "Enter" || e.key === "o") && !activeEmailRef.current && fi >= 0 && emails[fi]) {
        e.preventDefault();
        handleEmailClick(emails[fi], fi);
      } else if (e.key === "x" && listTarget) {
        e.preventDefault();
        const id = listTarget.id;
        setSelectedEmails((prev) => (prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]));
      } else if (e.key === "e" && listTarget) {
        handleArchiveEmail(listTarget);
      } else if (e.key === "#" && listTarget) {
        handleQuickTrash(listTarget);
      } else if (e.key === "s" && listTarget) {
        handleToggleStar(listTarget);
      } else if (e.key === "u" && listTarget) {
        handleMarkUnreadSingle(listTarget);
      } else if (e.key === "r" && activeEmailRef.current) {
        openReply(activeEmailRef.current);
      } else if (e.key === "c") {
        openCompose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeEmail, emails]);

  useEffect(() => {
    window.addEventListener("openCompose", openCompose);
    return () => window.removeEventListener("openCompose", openCompose);
  }, []);

  /* -------------------------------------------------------------- compose flow */

  function openCompose() {
    setComposeTo("");
    setComposeSubject("");
    setComposeBody("");
    setComposeAttachments([]);
    setComposeDraftId(null);
    setComposeAccountId(activeAccountId);
    setComposeOpen(true);
  }

  // Recipient stays the incoming sender; the From identity comes from the
  // account owning the active mailbox, never from the sender's address.
  function openReply(email, body = "") {
    const lastMsg = email.threadMessages?.[email.threadMessages.length - 1] || email;
    const to = lastMsg.from?.match(/<(.*?)>/)?.[1] || lastMsg.from || "";
    setComposeTo(to);
    setComposeSubject(email.subject?.startsWith("Re:") ? email.subject : `Re: ${email.subject || ""}`);
    setComposeBody(body);
    setComposeAttachments([]);
    setComposeDraftId(null);
    setComposeAccountId(email.accountId || activeAccountId);
    setComposeOpen(true);
  }

  const handleComposeClose = async (result) => {
    setComposeOpen(false);
    setComposeDraftId(null);
    if (!result) {
      // Discard or close — counts and the drafts cache must both update.
      afterMailMutation({ refreshList: space === "Drafts", preserveActive: true });
      return;
    }

    if (result.type === "SCHEDULE") {
      try {
        const scheduleRes = await fetch("/api/gmail/schedule", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ executeAt: result.executeAt, ...result.payload }),
        });
        if (!scheduleRes.ok) throw new Error("Schedule request failed");
        if (result.draftId) {
          const draftRes = await fetch("/api/gmail/draft", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ draftId: result.draftId, accountId: result.payload.accountId }),
          });
          if (!draftRes.ok) throw new Error("Draft cleanup failed");
        }
        showToast("Email scheduled");
        afterMailMutation({ refreshList: true, preserveActive: true });
      } catch (e) {
        showToast("Error scheduling email");
      }
    } else if (result.type === "SEND_NOW") {
      if (space === "Drafts") closeReader();
      afterMailMutation({ refreshList: space === "Drafts" || space === "Sent", preserveActive: true });

      let seconds = 20;
      setUndoToast(`Sending in ${seconds}s...`);

      const countdownTimerId = setInterval(() => {
        seconds -= 1;
        setUndoToast(seconds > 0 ? `Sending in ${seconds}s...` : "");
      }, 1000);

      const timerId = setTimeout(async () => {
        clearInterval(countdownTimerId);
        setUndoToast("");
        try {
          const sendRes = await fetch("/api/gmail/send", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(result.payload),
          });
          if (!sendRes.ok) throw new Error("Send request failed");
          // Delete the draft only AFTER a successful send. Await it so the
          // Drafts count refresh below reflects the deletion instead of racing
          // ahead of it (which left stale draft counts).
          if (result.draftId) {
            try {
              const draftRes = await fetch("/api/gmail/draft", {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ draftId: result.draftId, accountId: result.payload.accountId }),
              });
              const draftBody = await draftRes.text();
              if (!draftRes.ok) console.error("Draft cleanup failed:", draftRes.status, draftBody, "draftId=", result.draftId);
            } catch (e) {
              console.error("Draft cleanup failed:", e, "draftId=", result.draftId);
            }
          } else {
            console.warn("Send completed without a draftId; no draft to clean up");
          }
          showToast("Email sent");
          afterMailMutation({ refreshList: true, preserveActive: true });
        } catch (e) {
          showToast("Failed to send email");
        }
        pendingSendRef.current = null;
      }, 20000);

      pendingSendRef.current = { payload: result.payload, draftId: result.draftId, timerId, countdownTimerId };
    }
  };

  const handleUndo = () => {
    const pending = pendingSendRef.current;
    if (!pending) return;
    clearTimeout(pending.timerId);
    clearInterval(pending.countdownTimerId);
    setComposeTo(pending.payload.to);
    setComposeSubject(pending.payload.subject);
    setComposeBody(pending.payload.body);
    setComposeAttachments(pending.payload.attachments || []);
    setComposeDraftId(pending.draftId);
    setComposeAccountId(pending.payload.accountId || activeAccountId);
    setComposeOpen(true);
    pendingSendRef.current = null;
    setUndoToast("");
    showToast("Send undone.");
  };

  /* --------------------------------------------------------------- mutations */

  async function handleSnooze(email, time) {
    let executeAt = new Date();
    if (time === "LATER_TODAY") {
      executeAt.setHours(18, 0, 0, 0);
      if (executeAt < new Date()) executeAt.setDate(executeAt.getDate() + 1);
    } else if (time === "TOMORROW") {
      executeAt.setDate(executeAt.getDate() + 1);
      executeAt.setHours(8, 0, 0, 0);
    } else if (time === "NEXT_WEEK") {
      executeAt.setDate(executeAt.getDate() + 7);
      executeAt.setHours(8, 0, 0, 0);
    }
    try {
      const scheduleRes = await fetch("/api/gmail/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "SNOOZE", executeAt: executeAt.toISOString(), accountId: email.accountId, messageId: email.id }),
      });
      if (!scheduleRes.ok) throw new Error("Snooze schedule failed");
      const archiveRes = await fetch("/api/gmail/archive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ id: email.id, accountId: email.accountId }] }),
      });
      if (!archiveRes.ok) throw new Error("Snooze archive failed");
      showToast("Email snoozed");
      setSnoozeMenuOpen(false);
      // From the reader toolbar the message leaves view; from a row action
      // an unrelated open reader must stay put.
      if (activeEmailRef.current?.id === email.id) closeReader();
      afterMailMutation({ refreshList: true });
    } catch (e) {
      showToast("Error snoozing email");
    }
  }

  const cancelScheduledTask = async (task) => {
    try {
      const res = await fetch("/api/gmail/schedule", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: task.id }),
      });
      if (!res.ok) throw new Error("Cancel failed");
      showToast(task.type === "SNOOZE" ? "Snooze cancelled" : "Scheduled send cancelled");
      setScheduledTasks((prev) => prev.filter((t) => t.id !== task.id));
      afterMailMutation();
    } catch {
      showToast("Couldn't cancel — it may have just sent. Refresh to check.");
    }
  };

  async function handleMove(labelId) {
    try {
      const res = await fetch("/api/gmail/move", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ id: activeEmail.id, accountId: activeEmail.accountId }], labelId }),
      });
      if (!res.ok) throw new Error("Move failed");
      showToast("Email moved");
      setMoveMenuOpen(false);
      closeReader();
      afterMailMutation({ refreshList: true });
    } catch (e) {
      showToast("Error moving email");
    }
  }

  const handleCreateLabel = async (e) => {
    e.preventDefault();
    if (!newLabelName) return;
    setCreatingLabel(true);
    try {
      const res = await fetch("/api/gmail/labels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: activeAccountId, name: newLabelName }),
      });
      const data = await res.json();
      if (!res.ok || !data.label) throw new Error("Create label failed");
      setUserLabels((prev) => [...prev, data.label]);
      await handleMove(data.label.id);
    } catch (e) {
      showToast("Error creating label");
    } finally {
      setCreatingLabel(false);
      setNewLabelName("");
    }
  };

  async function handleArchiveEmail(email) {
    try {
      const res = await fetch("/api/gmail/archive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ id: email.id, accountId: email.accountId }] }),
      });
      if (!res.ok) throw new Error("Archive failed");
      showToast("Archived");
      const prev = emailsRef.current;
      const idx = prev.findIndex((m) => m.id === email.id);
      const filtered = prev.filter((m) => m.id !== email.id);
      setEmails(filtered);
      if (activeEmailRef.current?.id === email.id) {
        if (filtered.length > 0) {
          const nextIdx = Math.min(idx, filtered.length - 1);
          handleEmailClick(filtered[nextIdx], nextIdx);
        } else {
          closeReader();
        }
      }
      afterMailMutation();
    } catch {
      showToast("Error archiving");
    }
  }

  async function handleSpamEmail(email) {
    try {
      const res = await fetch("/api/gmail/spam", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ id: email.id, accountId: email.accountId }] }),
      });
      if (!res.ok) throw new Error("Spam failed");
      showToast("Marked as spam");
      setEmails((prev) => prev.filter((m) => m.id !== email.id));
      if (activeEmailRef.current?.id === email.id) closeReader();
      afterMailMutation({ refreshList: true });
    } catch {
      showToast("Error marking spam");
    }
  }

  async function handleToggleImportant(email) {
    const action = email.isImportant ? "UNMARK" : "MARK";
    setEmails((prev) => prev.map((m) => (m.id === email.id ? { ...m, isImportant: !m.isImportant } : m)));
    if (activeEmailRef.current?.id === email.id) {
      setActiveEmail((prev) => (prev ? { ...prev, isImportant: !prev.isImportant } : prev));
    }
    try {
      const res = await fetch("/api/gmail/important", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, messages: [{ id: email.id, accountId: email.accountId }] }),
      });
      if (!res.ok) throw new Error("Important failed");
      afterMailMutation();
    } catch {
      setEmails((prev) => prev.map((m) => (m.id === email.id ? { ...m, isImportant: email.isImportant } : m)));
      showToast("Error toggling importance");
    }
  }

  async function handleToggleStar(email) {
    const action = email.isStarred ? "UNSTAR" : "STAR";
    setEmails((prev) => prev.map((m) => (m.id === email.id ? { ...m, isStarred: !m.isStarred } : m)));
    if (activeEmailRef.current?.id === email.id) {
      setActiveEmail((prev) => (prev ? { ...prev, isStarred: !prev.isStarred } : prev));
    }
    try {
      const res = await fetch("/api/gmail/star", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, messages: [{ id: email.id, accountId: email.accountId }] }),
      });
      if (!res.ok) throw new Error("Star failed");
      afterMailMutation();
    } catch {
      setEmails((prev) => prev.map((m) => (m.id === email.id ? { ...m, isStarred: email.isStarred } : m)));
      if (activeEmailRef.current?.id === email.id) {
        setActiveEmail((prev) => (prev ? { ...prev, isStarred: email.isStarred } : prev));
      }
      showToast("Error starring email");
    }
  }

  async function handleMarkUnreadSingle(email) {
    try {
      const res = await fetch("/api/gmail/markUnread", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ id: email.id, accountId: email.accountId }] }),
      });
      if (!res.ok) throw new Error("Mark unread failed");
      setEmails((prev) => prev.map((m) => (m.id === email.id ? { ...m, isUnread: true } : m)));
      if (activeEmailRef.current?.id === email.id) closeReader();
      showToast("Marked as unread");
      afterMailMutation();
    } catch {
      showToast("Error marking as unread");
    }
  }

  async function handleQuickTrash(email) {
    try {
      const res = await fetch("/api/gmail/trash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ id: email.id, accountId: email.accountId }] }),
      });
      if (!res.ok) throw new Error("Trash failed");
      setEmails((prev) => prev.filter((m) => m.id !== email.id));
      if (activeEmailRef.current?.id === email.id) closeReader();
      showToast("Moved to Trash");
      afterMailMutation({ refreshList: true, preserveActive: !!activeEmailRef.current });
    } catch {
      showToast("Error moving to Trash");
    }
  }

  async function handleDeleteEmail(email) {
    try {
      const res = await fetch("/api/gmail/trash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ id: email.id, accountId: email.accountId }] }),
      });
      if (!res.ok) throw new Error("Delete failed");
      showToast("Moved to Trash");
      closeReader();
      afterMailMutation({ refreshList: true });
    } catch {
      showToast("Error moving to Trash");
    }
  }

  const messagesFor = (list, ids) =>
    list.filter((e) => ids.includes(e.id)).map((e) => ({ id: e.id, accountId: e.accountId }));

  const handleMarkReadSelected = async () => {
    if (!selectedEmails.length) return;
    setIsDeleting(true);
    try {
      const res = await fetch("/api/gmail/markRead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: messagesFor(emails, selectedEmails) }),
      });
      if (!res.ok) throw new Error("Mark read failed");
      showToast(`${selectedEmails.length} messages marked as read`);
      setEmails((prev) => prev.map((e) => (selectedEmails.includes(e.id) ? { ...e, isUnread: false } : e)));
      setSelectedEmails([]);
      afterMailMutation();
    } catch {
      showToast("Error marking messages as read");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleMarkUnreadSelected = async () => {
    if (!selectedEmails.length) return;
    setIsDeleting(true);
    try {
      const res = await fetch("/api/gmail/markUnread", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: messagesFor(emails, selectedEmails) }),
      });
      if (!res.ok) throw new Error("Mark unread failed");
      showToast(`${selectedEmails.length} messages marked as unread`);
      setEmails((prev) => prev.map((e) => (selectedEmails.includes(e.id) ? { ...e, isUnread: true } : e)));
      setSelectedEmails([]);
      afterMailMutation();
    } catch {
      showToast("Error marking messages as unread");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleDeleteSelected = async (event) => {
    event?.stopPropagation?.();
    const selectedIds = [...selectedEmails];
    if (!selectedIds.length) return;
    const messages = messagesFor(emails, selectedIds);
    if (!messages.length) {
      showToast("Selected messages could not be found. Refresh and reselect.");
      return;
    }
    setIsDeleting(true);
    try {
      const res = await fetch("/api/gmail/trash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages }),
      });
      if (!res.ok) throw new Error("Trash failed");
      showToast(`${messages.length} ${messages.length === 1 ? "message" : "messages"} moved to Trash`);
      if (selectedIds.includes(activeEmail?.id)) closeReader();
      setSelectedEmails([]);
      afterMailMutation({ refreshList: true, preserveActive: !!activeEmailRef.current });
    } catch {
      showToast("Error moving selected messages to Trash");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleRestoreSelected = async (targets = selectedEmails) => {
    const list = Array.isArray(targets) ? targets : [];
    if (!list.length) return;
    setIsDeleting(true);
    try {
      const res = await fetch("/api/gmail/untrash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: messagesFor(emails, list) }),
      });
      if (!res.ok) throw new Error("Restore failed");
      showToast(`${list.length} ${list.length === 1 ? "message" : "messages"} restored`);
      setSelectedEmails([]);
      afterMailMutation({ refreshList: true, preserveActive: !!activeEmailRef.current });
    } catch {
      showToast("Error restoring messages");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleArchiveSelected = async () => {
    if (!selectedEmails.length) return;
    setIsDeleting(true);
    try {
      const res = await fetch("/api/gmail/archive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: messagesFor(emails, selectedEmails) }),
      });
      if (!res.ok) throw new Error("Archive failed");
      showToast(`${selectedEmails.length} messages archived`);
      setSelectedEmails([]);
      afterMailMutation({ refreshList: true, preserveActive: !!activeEmailRef.current });
    } catch {
      showToast("Error archiving messages");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSpamSelected = async () => {
    if (!selectedEmails.length) return;
    setIsDeleting(true);
    try {
      const res = await fetch("/api/gmail/spam", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: messagesFor(emails, selectedEmails) }),
      });
      if (!res.ok) throw new Error("Spam failed");
      showToast(`${selectedEmails.length} messages marked as spam`);
      if (selectedEmails.includes(activeEmail?.id)) closeReader();
      setSelectedEmails([]);
      afterMailMutation({ refreshList: true, preserveActive: !!activeEmailRef.current });
    } catch {
      showToast("Error marking messages as spam");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleMoveSelected = async (labelId) => {
    if (!selectedEmails.length || !labelId) return;
    setIsDeleting(true);
    try {
      const res = await fetch("/api/gmail/move", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: messagesFor(emails, selectedEmails), labelId }),
      });
      if (!res.ok) throw new Error("Move failed");
      showToast(`${selectedEmails.length} messages moved`);
      if (selectedEmails.includes(activeEmail?.id)) closeReader();
      setSelectedEmails([]);
      setBulkMoveMenuOpen(false);
      afterMailMutation({ refreshList: true, preserveActive: !!activeEmailRef.current });
    } catch {
      showToast("Error moving messages");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleDeleteAll = async () => {
    if (!activeLabelId) return;
    if (!window.confirm(`Move ALL emails in "${space}" to Trash? You can recover them from Trash within 30 days.`)) return;
    setDeletingAll(true);
    try {
      const res = await fetch("/api/gmail/deleteByLabel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ labelId: activeLabelId, accountId: activeAccountId }),
      });
      if (!res.ok) throw new Error("Delete by label failed");
      showToast(`All emails in ${space} moved to Trash`);
      afterMailMutation({ refreshList: true });
    } catch {
      showToast("Error deleting emails");
    } finally {
      setDeletingAll(false);
    }
  };

  const loadSubscriptions = async () => {
    setShowSubscriptions(true);
    if (subscriptions !== null) return;
    setLoadingSubscriptions(true);
    try {
      const res = await fetch(`/api/gmail/subscriptions?accountId=${encodeURIComponent(activeAccountId)}`);
      if (!res.ok) throw new Error("Subscriptions failed");
      const data = await res.json();
      setSubscriptions(data.subscriptions || []);
    } catch {
      setSubscriptions([]);
    } finally {
      setLoadingSubscriptions(false);
    }
  };

  /* ------------------------------------------------------- search / selection */

  const fuzzyScore = (text, query) => {
    if (!text || !query) return text ? 0 : -1;
    text = text.toLowerCase();
    query = query.toLowerCase();
    if (text.includes(query)) return 100;
    let score = 0;
    let queryIdx = 0;
    for (let i = 0; i < text.length && queryIdx < query.length; i++) {
      if (text[i] === query[queryIdx]) {
        score += 10;
        queryIdx++;
      }
    }
    return queryIdx === query.length ? score : -1;
  };

  const filterByFuzzySearch = (list, query) => {
    if (!query.trim()) return list;
    const tokens = query.toLowerCase().split(/\s+/);
    return list
      .filter((email) => {
        const text = `${email.subject} ${email.from} ${email.to} ${email.preview}`.toLowerCase();
        return tokens.every((token) => text.includes(token));
      })
      .sort((a, b) => {
        const scoreA = tokens.reduce((sum, token) => sum + fuzzyScore(`${a.subject} ${a.from}`, token), 0);
        const scoreB = tokens.reduce((sum, token) => sum + fuzzyScore(`${b.subject} ${b.from}`, token), 0);
        return scoreB - scoreA;
      });
  };

  const handleSearch = (e) => {
    e.preventDefault();
    setNextPageToken(null);
    fetchInbox();
  };

  const toggleSelect = (e, id) => {
    e.stopPropagation();
    setSelectedEmails((prev) =>
      prev.includes(id) ? prev.filter((emailId) => emailId !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = (e) => {
    e.stopPropagation();
    setSelectedEmails(allSelected ? [] : emails.map((email) => email.id));
  };

  /* -------------------------------------------------------------- render state */

  const isScheduledSpace = space === "Scheduled";
  const isSentSpace = space === "Sent";
  const isDraftSpace = space === "Drafts";
  const isSmtpSentSpace = space === "SMTP Sent";
  const isTrashSpace = space === "Trash";
  const allSelected = emails.length > 0 && selectedEmails.length === emails.length;

  const startIndex = Math.max(0, Math.floor(listViewport.scrollTop / ROW_HEIGHT) - OVERSCAN);
  const endIndex = Math.min(
    emails.length,
    startIndex + Math.ceil(listViewport.height / ROW_HEIGHT) + OVERSCAN * 2
  );
  const visibleEmails = emails.slice(startIndex, endIndex);

  const localContacts = Array.from(new Set(emails.map((e) => e.from).concat(emails.map((e) => e.to))))
    .filter(Boolean)
    .map((c) => c.match(/(.*?) <(.*?)>/)?.[2] || c);
  const contacts = Array.from(new Set([...apiContacts, ...localContacts]));

  const composerUserEmail =
    accounts.find((a) => a.id === (composeAccountId || activeAccountId))?.email ||
    accounts.find((a) => a.id === activeAccountId)?.email ||
    "me";

  const labelChipsFor = (email) =>
    (email.labelIds || [])
      .filter((id) => !SYSTEM_LABELS.has(id) && labelColors[id])
      .slice(0, LABEL_CHIP_LIMIT);

  const renderChip = (id, extraClass = "") => {
    const meta = labelColors[id];
    return (
      <span
        key={id}
        title={meta.name}
        className={`lm-chip${extraClass ? ` ${extraClass}` : ""}`}
        style={{ backgroundColor: meta.backgroundColor, color: meta.textColor }}
      >
        {meta.name}
      </span>
    );
  };

  const hasFilters = searchQuery || filterFrom || filterTo || filterSubject || filterUnread || filterAttachment;

  // True only after a successful accounts fetch returned no Google accounts.
  // Drives the Connect-your-Gmail panel and suppresses the refresh-error
  // banner, which would otherwise misreport this state as a failed fetch.
  const noConnectedAccount = accountsLoaded && accounts.length === 0;

  /* -------------------------------------------------------------- reading pane */

  const activeLabelChips = activeEmail ? labelChipsFor(activeEmail) : [];
  const activeExtraChips = activeEmail
    ? (activeEmail.labelIds || []).filter((id) => !SYSTEM_LABELS.has(id) && labelColors[id]).length - activeLabelChips.length
    : 0;

  const readerContent = activeEmail?.isLoading ? (
    <div className="flex-center" style={{ minHeight: "240px", color: "var(--text-secondary)" }}>
      <div className="spinner" style={{ width: "24px", height: "24px", marginRight: "8px" }} />
      Loading...
    </div>
  ) : activeEmail && space === "Drafts" ? (
    <ComposeModal
      userEmail={composerUserEmail}
      initialDraftId={activeEmail.id}
      initialTo={activeEmail.to}
      initialSubject={activeEmail.subject}
      initialBody={
        activeEmail.threadMessages?.[activeEmail.threadMessages.length - 1]?.html ||
        activeEmail.threadMessages?.[activeEmail.threadMessages.length - 1]?.text ||
        ""
      }
      initialAttachments={activeEmail.attachments || []}
      initialAccountId={activeEmail.accountId || activeAccountId}
      contacts={contacts}
      isInline={true}
      onClose={(result) => {
        if (result) {
          handleComposeClose(result);
          closeReader();
        } else {
          closeReader();
          showToast("Draft saved");
        }
      }}
    />
  ) : activeEmail ? (
    <div className="lm-reader-stack">
      <div className="lm-reader-breadcrumb">
        <span>{space}</span>
        <span aria-hidden="true">/</span>
        <span className="lm-reader-breadcrumb-current">Message</span>
        <button
          type="button"
          className="lm-icon-btn"
          aria-label={readerMode === "full" ? "Exit full screen" : "Enter full screen"}
          title={readerMode === "full" ? "Exit full screen (F)" : "Full screen (F)"}
          onClick={() => setReaderMode((m) => (m === "full" ? "pane" : "full"))}
          style={{ marginLeft: "auto", width: "28px", height: "28px" }}
        >
          {readerMode === "full" ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
        </button>
      </div>

      <button
        type="button"
        onClick={closeReader}
        className={readerMode === "full" ? "" : "mobile-only"}
        aria-label="Back to message list"
        title="Back to message list (Esc)"
        style={{
          alignSelf: "flex-start",
          display: "flex", alignItems: "center", gap: "8px",
          background: "var(--glass-bg)", border: "1px solid var(--glass-border)",
          borderRadius: "var(--radius-md)", padding: "8px 12px",
          color: "var(--text-primary)", cursor: "pointer", fontSize: "0.85rem",
        }}
      >
        <ChevronLeft size={15} /> Back to {space}
      </button>

      <div className="lm-reader-title-row">
        <button
          type="button"
          className="lm-icon-btn"
          aria-label={activeEmail.isStarred ? "Remove star" : "Star message"}
          title={activeEmail.isStarred ? "Remove star" : "Star message"}
          aria-pressed={!!activeEmail.isStarred}
          onClick={() => handleToggleStar(activeEmail)}
          style={{ border: "none", width: "28px", height: "28px", color: activeEmail.isStarred ? "var(--warning)" : "var(--text-secondary)" }}
        >
          <Star size={16} filled={!!activeEmail.isStarred} />
        </button>
        <div className="lm-reader-header">
          <h2 className="lm-reader-subject" title={activeEmail.subject}>{activeEmail.subject}</h2>
          <div className="lm-reader-meta">
            <span
              className="lm-reader-participants"
              title={`${activeEmail.from} → ${activeEmail.to || "(No recipient)"} · ${relativeDate(activeEmail.date)}`}
            >
              {activeEmail.from} → {activeEmail.to || "(No recipient)"} · {relativeDate(activeEmail.date)}
            </span>
            {activeLabelChips.map((id) => renderChip(id, "lm-reader-chip"))}
            {activeExtraChips > 0 && (
              <span className="lm-chip lm-reader-chip" title={`${activeExtraChips} more labels`}>+{activeExtraChips}</span>
            )}
          </div>
        </div>
      </div>

      {/* One non-wrapping row of small icon buttons; delete stays quiet at the right */}
      <div className="lm-reader-toolbar">
        <div style={{ position: "relative" }}>
          <button
            type="button"
            className="lm-icon-btn"
            aria-label="Snooze message"
            title="Snooze"
            aria-expanded={snoozeMenuOpen}
            onClick={() => setSnoozeMenuOpen((v) => !v)}
          >
            <Clock size={15} />
          </button>
          {snoozeMenuOpen && (
            <div className="pop-in lm-menu" role="menu">
              <button type="button" role="menuitem" onClick={() => handleSnooze(activeEmail, "LATER_TODAY")}>Later today (6 PM)</button>
              <button type="button" role="menuitem" onClick={() => handleSnooze(activeEmail, "TOMORROW")}>Tomorrow (8 AM)</button>
              <button type="button" role="menuitem" onClick={() => handleSnooze(activeEmail, "NEXT_WEEK")}>Next week (Mon 8 AM)</button>
            </div>
          )}
        </div>
        <div style={{ position: "relative" }}>
          <button
            type="button"
            className="lm-icon-btn"
            aria-label="Move to label"
            title="Move to"
            aria-expanded={moveMenuOpen}
            onClick={() => {
              if (!moveMenuOpen) loadLabelColors(activeEmail.accountId || activeAccountId);
              setMoveMenuOpen((v) => !v);
            }}
          >
            <Folder size={15} />
          </button>
          {moveMenuOpen && (
            <div className="pop-in lm-menu" role="menu">
              {userLabels.map((label) => (
                <button key={label.id} type="button" role="menuitem" onClick={() => handleMove(label.id)}>{label.name}</button>
              ))}
              <form onSubmit={handleCreateLabel} style={{ display: "flex", gap: "4px", padding: "8px", borderTop: "1px solid var(--glass-border)" }}>
                <input
                  type="text"
                  aria-label="New label name"
                  value={newLabelName}
                  onChange={(e) => setNewLabelName(e.target.value)}
                  placeholder="New label..."
                  style={{ flex: 1, minWidth: 0, padding: "4px 8px", borderRadius: "var(--radius-sm)", border: "1px solid var(--glass-border)", background: "var(--glass-bg)", color: "var(--text-primary)" }}
                />
                <button type="submit" className="lm-icon-btn" aria-label="Create label" title="Create label" disabled={creatingLabel}>
                  <Check size={15} />
                </button>
              </form>
            </div>
          )}
        </div>
        <span className="lm-toolbar-divider" aria-hidden="true" />
        <button
          type="button"
          className="lm-icon-btn"
          aria-label={activeEmail.isImportant ? "Remove importance" : "Mark important"}
          title="Important"
          aria-pressed={!!activeEmail.isImportant}
          onClick={() => handleToggleImportant(activeEmail)}
          style={{ color: activeEmail.isImportant ? "var(--warning)" : undefined }}
        >
          <Important size={15} filled={!!activeEmail.isImportant} />
        </button>
        <button type="button" className="lm-icon-btn" aria-label="Mark as spam" title="Spam" onClick={() => handleSpamEmail(activeEmail)}>
          <ShieldAlert size={15} />
        </button>
        {isTrashSpace ? (
          <button
            type="button"
            className="lm-icon-btn"
            aria-label="Restore message from Trash"
            title="Restore"
            onClick={() => handleRestoreSelected([activeEmail])}
            disabled={isDeleting}
          >
            <Inbox size={15} />
          </button>
        ) : (
          <button type="button" className="lm-icon-btn" aria-label="Archive message" title="Archive (E)" onClick={() => handleArchiveEmail(activeEmail)}>
            <Archive size={15} />
          </button>
        )}
        <button
          type="button"
          className="lm-icon-btn"
          aria-label={readableMail ? "Show original message styling" : "Use readable message styling"}
          title={readableMail ? "Show original styling" : "Readable styling"}
          aria-pressed={readableMail}
          onClick={() => setReadableMail((v) => !v)}
        >
          {readableMail ? <Eye size={15} /> : <EyeOff size={15} />}
        </button>
        <span className="lm-toolbar-divider" aria-hidden="true" />
        <button
          type="button"
          className="lm-reader-delete"
          aria-label="Move message to Trash"
          title="Trash"
          onClick={() => handleDeleteEmail(activeEmail)}
        >
          <Trash2 size={14} /> Trash
        </button>
      </div>

      {activeEmail.threadMessages?.some((m) => m.unsubscribeUrl) && (
        <div style={{ padding: "10px 16px", background: "var(--accent-soft)", border: "1px solid var(--accent-border)", borderRadius: "var(--radius-md)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
          <span style={{ fontSize: "0.88rem", color: "var(--text-secondary)" }}>This is a mailing list email.</span>
          <a
            href={activeEmail.threadMessages.find((m) => m.unsubscribeUrl)?.unsubscribeUrl}
            target="_blank"
            rel="noreferrer"
            style={{ fontSize: "0.85rem", color: "var(--accent)", fontWeight: 600, textDecoration: "none" }}
          >
            Unsubscribe →
          </a>
        </div>
      )}

      {activeEmail.threadMessages && activeEmail.threadMessages.length > 1 && (
        <input
          type="search"
          aria-label="Search in thread"
          placeholder="Search in thread..."
          value={threadSearch}
          onChange={(e) => setThreadSearch(e.target.value)}
          style={{ width: "100%", padding: "8px 16px", borderRadius: "var(--radius-full)", border: "1px solid var(--glass-border)", background: "var(--glass-bg)", color: "var(--text-primary)" }}
        />
      )}

      {activeEmail.threadMessages?.filter((msg) => {
        if (!threadSearch) return true;
        const q = threadSearch.toLowerCase();
        const body = (msg.text || msg.html?.replace(/<[^>]+>/g, "") || "").toLowerCase();
        return (msg.from || "").toLowerCase().includes(q) || body.includes(q) || (msg.subject || "").toLowerCase().includes(q);
      }).map((msg) => (
        <article
          key={msg.id}
          style={{ background: "var(--bg-surface)", border: "1px solid var(--glass-border)", borderRadius: "var(--radius-lg)", overflow: "hidden" }}
        >
          <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--glass-border)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600, color: "var(--text-primary)", fontSize: "0.95rem" }}>{msg.from}</div>
              <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>To: {msg.to}</div>
            </div>
            <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)", display: "flex", alignItems: "center", gap: "8px" }}>
              {msg.isOpened && <span title={`Read at ${new Date(msg.openedAt).toLocaleString()}`} style={{ color: "var(--info)", display: "inline-flex" }}><CheckCheck size={14} /></span>}
              {msg.isTracked && !msg.isOpened && <span title="Sent & Tracked" style={{ display: "inline-flex" }}><Check size={14} /></span>}
              <span>{relativeDate(msg.date)}</span>
            </div>
          </div>
          <div className="lm-message-body">
            {msg.html ? (
              <HtmlMessage html={msg.html} messageId={msg.id} readable={readableMail} attachments={msg.attachments || []} />
            ) : (
              <pre className="lm-plain-body">{msg.text}</pre>
            )}
          </div>
          {msg.attachments?.length > 0 && (
            <div style={{ padding: "16px", borderTop: "1px solid var(--glass-border)" }}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
                {msg.attachments.map((att, i) => {
                  const url = att.attachmentId
                    ? `/api/gmail/attachment?messageId=${msg.id}&accountId=${msg.accountId}&id=${att.attachmentId}&filename=${encodeURIComponent(att.filename)}&mimeType=${encodeURIComponent(att.mimeType)}`
                    : null;
                  const isImage = att.mimeType?.startsWith("image/");
                  const isPdf = att.mimeType === "application/pdf";
                  const inlineSrc = att.data && SAFE_INLINE_MIME.test(att.mimeType || "") ? inlineDataUrl(att) : null;
                  const previewSrc = inlineSrc || (isImage ? url : null);
                  const pillStyle = { display: "flex", alignItems: "center", gap: "8px", padding: "8px 14px", background: "var(--glass-bg)", border: "1px solid var(--glass-border)", borderRadius: "var(--radius-md)", textDecoration: "none", color: "var(--text-primary)", fontSize: "0.88rem" };
                  const pill = (
                    <>
                      {isImage ? <ImageIcon size={15} /> : isPdf ? <FileText size={15} /> : <Paperclip size={15} />}
                      <span style={{ maxWidth: "180px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{att.filename}</span>
                    </>
                  );
                  return (
                    <div key={i} style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                      {previewSrc && (
                        <a href={url || inlineSrc} target="_blank" rel="noreferrer">
                          <img src={previewSrc} alt={att.filename} style={{ maxWidth: "220px", maxHeight: "160px", objectFit: "cover", borderRadius: "8px", border: "1px solid var(--glass-border)", display: "block" }} />
                        </a>
                      )}
                      {url ? (
                        <a href={url} target="_blank" rel="noreferrer" style={pillStyle}>{pill}</a>
                      ) : (
                        <span style={pillStyle}>{pill}</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </article>
      ))}

      {activeEmail.threadMessages?.length > 0 && (
        <div className="lm-ai-compact">
          <AIAssistant
            key={activeEmail.id}
            emailContent={activeEmail.threadMessages.map((m) => m.text || m.html?.replace(/<[^>]+>/g, "")).join("\n")}
            onAction={(action, result) => {
              if (action === "reply") openReply(activeEmail, result);
            }}
          />
        </div>
      )}

      <div className="lm-reader-action-row">
        <button type="button" className="lm-reader-chip-btn lm-reader-chip-btn--primary" onClick={() => openReply(activeEmail)}>
          <Reply size={14} /> Reply
        </button>
        <button
          type="button"
          className="lm-reader-chip-btn"
          onClick={() => {
            const lastMsg = activeEmail.threadMessages?.[activeEmail.threadMessages.length - 1] || activeEmail;
            setComposeTo("");
            setComposeSubject(activeEmail.subject?.startsWith("Fwd:") ? activeEmail.subject : `Fwd: ${activeEmail.subject || ""}`);
            setComposeBody(`\n\n---------- Forwarded message ---------\nFrom: ${lastMsg.from}\nDate: ${lastMsg.date}\nSubject: ${lastMsg.subject}\nTo: ${lastMsg.to}\n\n${lastMsg.text || ""}`);
            setComposeAttachments([]);
            setComposeDraftId(null);
            setComposeAccountId(activeEmail.accountId || activeAccountId);
            setComposeOpen(true);
          }}
        >
          <Forward size={14} /> Forward
        </button>
      </div>
    </div>
  ) : (
    <div className="flex-center" style={{ height: "100%", color: "var(--text-secondary)", flexDirection: "column", gap: "12px" }}>
      <Mail size={40} style={{ opacity: 0.35 }} />
      <p style={{ fontSize: "0.95rem" }}>Select a message to read</p>
    </div>
  );

  /* ------------------------------------------------------------------ markup */

  return (
    <div style={{ display: "flex", height: "100%", width: "100%" }}>
      {/* 1st panel — message list */}
      <div
        className={`mobile-list-pane ${activeEmail ? "mobile-hidden" : ""}`}
        ref={listScrollRef}
        onScroll={handleListScroll}
        style={{
          width: "var(--list-pane-width)",
          flex: "0 0 var(--list-pane-width)",
          height: "100%",
          overflowY: "auto",
          // Touch scroll stays inside this pane (no chaining to the embed
          // parent page); vertical pan is the browser's, horizontal touch
          // still reaches the reader's swipe-close handlers.
          overscrollBehavior: "contain",
          touchAction: "pan-y pinch-zoom",
          borderRight: "1px solid var(--glass-border)",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div style={{ padding: "10px 12px", borderBottom: "1px solid var(--glass-border)", background: "var(--glass-bg)", position: "sticky", top: 0, zIndex: 10 }}>
          <form onSubmit={handleSearch} style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
              <button
                type="button"
                className="mobile-only lm-icon-btn"
                aria-label="Open sidebar"
                title="Open sidebar"
                onClick={() => window.dispatchEvent(new Event("toggleSidebar"))}
              >
                <Menu size={16} />
              </button>
              <button
                type="button"
                className="lm-icon-btn"
                aria-label="Refresh inbox"
                title="Refresh inbox"
                onClick={() => { retryAttemptRef.current = 0; fetchInbox(); }}
              >
                <Refresh size={16} />
              </button>
              <input
                type="search"
                id="lm-search-input"
                aria-label={`Search in ${space}`}
                placeholder={`Search in ${space}...`}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{ flex: 1, padding: "8px 12px", borderRadius: "var(--radius-full)", border: "1px solid var(--glass-border)", background: "var(--bg-surface)", color: "var(--text-primary)", minWidth: "80px", fontSize: "0.85rem" }}
              />
              <button
                type="button"
                onClick={() => setFilterUnread((v) => !v)}
                aria-pressed={filterUnread}
                aria-label="Show unread messages only"
                title="Unread only"
                style={{
                  background: filterUnread ? "var(--accent-soft)" : "var(--glass-bg)",
                  color: filterUnread ? "var(--accent)" : "var(--text-primary)",
                  border: "1px solid " + (filterUnread ? "var(--accent-border)" : "var(--glass-border)"),
                  borderRadius: "var(--radius-full)", padding: "6px 9px", cursor: "pointer", fontSize: "0.78rem", flexShrink: 0,
                }}
              >
                Unread
              </button>
              <button
                type="button"
                className="lm-icon-btn"
                aria-label="More filters"
                title="More filters"
                aria-expanded={showFilters}
                onClick={() => setShowFilters((v) => !v)}
              >
                <SlidersHorizontal size={16} />
              </button>
            </div>
            {/* Shortcuts overlay (? key or the button in Filters) renders at
                the root below — a centred dialog, not this inline panel. */}
            {showFilters && (
              <div className="pop-in" style={{ display: "flex", flexDirection: "column", gap: "8px", padding: "12px", background: "var(--bg-surface)", borderRadius: "var(--radius-lg)", border: "1px solid var(--glass-border)" }}>
                {[
                  ["From", filterFrom, setFilterFrom],
                  ["To", filterTo, setFilterTo],
                  ["Subject", filterSubject, setFilterSubject],
                ].map(([label, value, setValue]) => (
                  <label key={label} style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.8rem", color: "var(--text-secondary)" }}>
                    <span style={{ width: "56px", flexShrink: 0 }}>{label}</span>
                    <input type="text" aria-label={`Filter by ${label.toLowerCase()}`} value={value} onChange={(e) => setValue(e.target.value)} style={{ flex: 1, minWidth: 0, padding: "4px 8px", background: "transparent", border: "1px solid var(--glass-border)", color: "var(--text-primary)", borderRadius: "var(--radius-sm)" }} />
                  </label>
                ))}
                <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.8rem", color: "var(--text-secondary)" }}>
                  <input type="checkbox" checked={filterAttachment} onChange={(e) => setFilterAttachment(e.target.checked)} /> Has attachment
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.8rem", color: "var(--text-secondary)" }}>
                  <input type="checkbox" checked={filterUnread} onChange={(e) => setFilterUnread(e.target.checked)} /> Unread only
                </label>
                <button type="submit" className="btn-primary" style={{ padding: "6px", fontSize: "0.9rem" }}>Apply filters</button>
                {/* Gmail search operators: tap one to insert it into the
                    search box (operator queries pass through raw — see
                    queryHasOperators). */}
                <div style={{ borderTop: "1px solid var(--glass-border)", paddingTop: "8px" }}>
                  <div style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--text-secondary)", marginBottom: "6px" }}>Search operators</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "4px" }}>
                    {["from:", "to:", "subject:", "has:attachment", "is:unread", "is:starred", "in:inbox", "in:sent", "before:2026/01/01", "after:2026/01/01"].map((op) => (
                      <button
                        key={op}
                        type="button"
                        title={`Insert "${op}" into the search box`}
                        onClick={() => setSearchQuery((prev) => (prev.trim() ? `${prev.trim()} ${op}` : op))}
                        style={{ background: "var(--glass-bg)", border: "1px solid var(--glass-border)", color: "var(--text-primary)", borderRadius: "var(--radius-full)", padding: "2px 9px", cursor: "pointer", fontSize: "0.75rem", fontFamily: "monospace" }}
                      >
                        {op}
                      </button>
                    ))}
                  </div>
                </div>
                {/* Keyboard shortcuts live here (owner 2026-12-05: the header
                    row was crowded at stepped list widths) — the button and
                    the ? key open the same centred overlay. */}
                <button
                  type="button"
                  aria-expanded={showShortcuts}
                  onClick={() => setShowShortcuts(true)}
                  style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-secondary)", fontSize: "0.8rem", display: "inline-flex", alignItems: "center", gap: "6px", padding: "4px 0", alignSelf: "flex-start" }}
                >
                  <Keyboard size={14} /> Keyboard shortcuts
                </button>
              </div>
            )}
          </form>
        </div>

        {loadError && !noConnectedAccount && (
          <div role="alert" style={{ margin: "8px 12px 0", padding: "10px 12px", background: loadError.quota ? "var(--warning-soft)" : "var(--danger-soft)", border: "1px solid " + (loadError.quota ? "var(--accent-border)" : "var(--glass-border)"), borderRadius: "var(--radius-md)", display: "flex", alignItems: "center", gap: "10px", fontSize: "0.82rem", color: "var(--text-secondary)" }}>
            {loadError.quota ? <ShieldAlert size={16} /> : <AlertTriangle size={16} />}
            <span style={{ flex: 1 }}>{loadError.message}</span>
            <button
              type="button"
              onClick={() => { clearRetryTimer(); retryAttemptRef.current = 0; fetchInbox(); }}
              style={{ background: "transparent", border: "1px solid var(--glass-border)", color: "var(--text-primary)", borderRadius: "var(--radius-sm)", padding: "4px 10px", cursor: "pointer", flexShrink: 0 }}
            >
              Retry
            </button>
          </div>
        )}

        {activeLabelId && !loading && (
          <div style={{ padding: "8px 16px", display: "flex", alignItems: "center", gap: "10px", borderBottom: "1px solid var(--glass-border)", background: "var(--bg-surface)", flexWrap: "wrap" }}>
            {space === "Newsletters" && (
              <button type="button" onClick={loadSubscriptions} className="lm-toolbar-btn">
                <ClipboardList size={14} /> Manage subscriptions
              </button>
            )}
            <button type="button" onClick={handleDeleteAll} disabled={deletingAll} className="lm-toolbar-btn" style={{ marginLeft: "auto", color: "var(--danger)" }}>
              <Trash2 size={14} /> {deletingAll ? "Moving to Trash..." : `Trash all in ${space}`}
            </button>
          </div>
        )}

        {showSubscriptions && (
          <div className="pop-in" style={{ borderBottom: "1px solid var(--glass-border)", background: "var(--bg-surface)" }}>
            <div style={{ padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid var(--glass-border)" }}>
              <span style={{ fontWeight: 600, fontSize: "0.9rem", display: "flex", alignItems: "center", gap: "8px" }}>
                <ClipboardList size={15} /> Subscriptions detected in your Newsletters folder
              </span>
              <button type="button" className="lm-icon-btn" aria-label="Close subscriptions" title="Close" onClick={() => setShowSubscriptions(false)}><Check size={15} /></button>
            </div>
            {loadingSubscriptions ? (
              <div style={{ padding: "20px 16px", color: "var(--text-secondary)", fontSize: "0.9rem" }}>Scanning newsletters...</div>
            ) : !subscriptions?.length ? (
              <div style={{ padding: "20px 16px", color: "var(--text-secondary)", fontSize: "0.9rem" }}>No unsubscribe links found in recent newsletters.</div>
            ) : (
              <div style={{ maxHeight: "280px", overflowY: "auto" }}>
                {subscriptions.map((s, i) => (
                  <div key={i} style={{ display: "flex", alignItems: "center", gap: "10px", padding: "10px 16px", borderBottom: "1px solid var(--glass-border)" }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: "0.88rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.name}</div>
                      <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.email}</div>
                    </div>
                    <span style={{ fontSize: "0.75rem", color: "var(--text-secondary)", flexShrink: 0 }}>{s.count} email{s.count !== 1 ? "s" : ""}</span>
                    <a href={s.unsubscribeUrl} target="_blank" rel="noreferrer" style={{ fontSize: "0.78rem", color: "var(--danger)", textDecoration: "none", flexShrink: 0 }}>Unsubscribe</a>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {!loading && emails.length > 0 && (
          <div className="lm-bulk-bar">
            <input
              type="checkbox"
              aria-label="Select all messages"
              checked={allSelected}
              onChange={toggleSelectAll}
              style={{ width: "16px", height: "16px", cursor: "pointer", flexShrink: 0 }}
            />
            <span className="lm-bulk-count">
              {selectedEmails.length > 0 ? `${selectedEmails.length} selected` : "Select all"}
            </span>
            {selectedEmails.length > 0 && (
              <div className="lm-bulk-actions">
                {isTrashSpace ? (
                  <>
                    <button type="button" className="lm-bulk-btn" aria-label="Restore selected messages" title="Restore" onClick={() => handleRestoreSelected()} disabled={isDeleting}>
                      <Inbox size={15} />
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" className="lm-bulk-btn" aria-label="Mark selected as read" title="Read" onClick={handleMarkReadSelected} disabled={isDeleting}>
                      <MailOpen size={15} />
                    </button>
                    <button type="button" className="lm-bulk-btn" aria-label="Mark selected as unread" title="Unread" onClick={handleMarkUnreadSelected} disabled={isDeleting}>
                      <Mail size={15} />
                    </button>
                    <button type="button" className="lm-bulk-btn" aria-label="Archive selected messages" title="Archive" onClick={handleArchiveSelected} disabled={isDeleting}>
                      <Archive size={15} />
                    </button>
                    <button type="button" className="lm-bulk-btn" aria-label="Mark selected as spam" title="Spam" onClick={handleSpamSelected} disabled={isDeleting}>
                      <ShieldAlert size={15} />
                    </button>
                    <div style={{ position: "relative", flexShrink: 0 }}>
                      <button
                        type="button"
                        className="lm-bulk-btn"
                        aria-label="Move selected messages"
                        title="Move"
                        aria-expanded={bulkMoveMenuOpen}
                        onClick={() => {
                          if (!bulkMoveMenuOpen) loadLabelColors(activeAccountId);
                          setBulkMoveMenuOpen((v) => !v);
                        }}
                        disabled={isDeleting}
                      >
                        <Folder size={15} />
                      </button>
                      {bulkMoveMenuOpen && (
                        <div className="pop-in lm-menu" role="menu">
                          {userLabels.length === 0 && (
                            <button type="button" role="menuitem" disabled>No labels yet</button>
                          )}
                          {userLabels.map((label) => (
                            <button key={label.id} type="button" role="menuitem" onClick={() => handleMoveSelected(label.id)}>{label.name}</button>
                          ))}
                        </div>
                      )}
                    </div>
                    <button type="button" className="lm-bulk-btn lm-bulk-btn--danger" aria-label="Move selected messages to Trash" title="Trash" onClick={handleDeleteSelected} disabled={isDeleting}>
                      <Trash2 size={14} /><span>Trash</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {loading ? (
          <div style={{ padding: "0 16px" }}>
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="lm-skeleton-row">
                <span className="skeleton-box" style={{ width: "16px", height: "16px", borderRadius: "4px", flexShrink: 0 }} />
                <span className="skeleton-box" style={{ width: "16px", height: "16px", borderRadius: "50%", flexShrink: 0 }} />
                <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "6px", minWidth: 0 }}>
                  <span className="skeleton-box" style={{ width: "45%", height: "12px" }} />
                  <span className="skeleton-box" style={{ width: "85%", height: "12px" }} />
                  <span className="skeleton-box" style={{ width: "60%", height: "10px", opacity: 0.6 }} />
                </div>
              </div>
            ))}
          </div>
        ) : noConnectedAccount ? (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "48px 24px", color: "var(--text-secondary)", gap: "12px", textAlign: "center" }}>
            <Mail size={36} style={{ opacity: 0.4 }} />
            <p style={{ margin: 0, fontWeight: 600, color: "var(--text-primary)", fontSize: "0.95rem" }}>
              Connect your Gmail
            </p>
            <p style={{ margin: 0, fontSize: "0.85rem", maxWidth: "420px" }}>
              No Google account is connected to this mailbox profile yet. Connect a Gmail account to see its messages here.
            </p>
            <button
              type="button"
              className="btn-primary"
              onClick={handleConnectGmail}
              disabled={connectStarting}
              style={{ marginTop: "4px" }}
            >
              {connectStarting ? "Opening Google…" : "Connect your Gmail"}
            </button>
            {connectError && (
              <p role="alert" style={{ margin: 0, fontSize: "0.82rem", color: "var(--danger)" }}>{connectError}</p>
            )}
          </div>
        ) : isScheduledSpace ? (
          <div style={{ flex: 1, overflowY: "auto", padding: "8px 12px" }}>
            {scheduledTasks.length === 0 && !loadError ? (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "10px", padding: "48px 16px", color: "var(--text-secondary)", textAlign: "center" }}>
                <Clock size={34} style={{ opacity: 0.4 }} />
                <p style={{ margin: 0, fontWeight: 600, color: "var(--text-primary)", fontSize: "0.95rem" }}>Nothing scheduled</p>
                <p style={{ margin: 0, fontSize: "0.85rem" }}>Send-later messages and snoozed mail will appear here until they fire.</p>
              </div>
            ) : (
              scheduledTasks.map((task) => (
                <div key={task.id} style={{ display: "flex", alignItems: "center", gap: "10px", padding: "10px 8px", borderBottom: "1px solid var(--glass-border)", minWidth: 0 }}>
                  <Clock size={16} style={{ color: "var(--accent)", flexShrink: 0 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {task.type === "SNOOZE" ? "Snoozed message" : (task.subject || "(No subject)")}
                    </div>
                    <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {task.type === "SNOOZE"
                        ? `Returns ${new Date(task.executeAt).toLocaleString()}`
                        : `${task.to ? `To: ${task.to} · ` : ""}Sends ${new Date(task.executeAt).toLocaleString()}`}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="lm-icon-btn"
                    aria-label={task.type === "SNOOZE" ? "Cancel snooze" : "Cancel scheduled send"}
                    title={task.type === "SNOOZE" ? "Cancel snooze" : "Cancel scheduled send"}
                    onClick={() => cancelScheduledTask(task)}
                    style={{ flexShrink: 0 }}
                  >
                    <X size={15} />
                  </button>
                </div>
              ))
            )}
          </div>
        ) : emails.length === 0 && !loadError ? (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "48px 24px", color: "var(--text-secondary)", gap: "12px" }}>
            {hasFilters ? <Tag size={36} style={{ opacity: 0.4 }} /> : <Inbox size={36} style={{ opacity: 0.4 }} />}
            <p style={{ margin: 0, fontWeight: 600, color: "var(--text-primary)", fontSize: "0.95rem" }}>
              {hasFilters ? "No results found" : `${space} is empty`}
            </p>
            <p style={{ margin: 0, fontSize: "0.85rem", textAlign: "center" }}>
              {hasFilters ? "Try adjusting your search or filters." : "Nothing here yet."}
            </p>
          </div>
        ) : emails.length > 0 ? (
          <>
            <div ref={listWindowRef} className="email-list-window" role="grid" aria-label={`${space} messages`} aria-rowcount={emails.length}>
              {startIndex > 0 && <div className="email-list-spacer" style={{ height: startIndex * ROW_HEIGHT }} aria-hidden="true" />}
              {visibleEmails.map((email, visibleIdx) => {
                const index = startIndex + visibleIdx;
                const displayParticipant = isSentSpace || isDraftSpace || isSmtpSentSpace
                  ? `To: ${email.to || "(No recipient)"}`
                  : email.from || "(Unknown sender)";
                const isSelected = selectedEmails.includes(email.id);
                const isActive = activeEmail?.id === email.id;
                const isFocused = focusedIndex === index;
                const chips = labelChipsFor(email);
                // One pill + a "+N" count in the action row (measured: two
                // pills beside five 30px buttons collapsed the second pill
                // to a sliver at the stepped 360px pane — one full pill and
                // the count beats two unreadable ones).
                const rowChip = chips[0] || null;
                const allLabelCount = (email.labelIds || []).filter((id) => !SYSTEM_LABELS.has(id) && labelColors[id]).length;
                const rowExtraChips = Math.max(0, allLabelCount - (rowChip ? 1 : 0));
                const accountDomain = activeAccountId === "unified"
                  ? (accounts.find((a) => a.id === email.accountId)?.email?.split("@")[1]?.split(".")[0] || "")
                  : "";
                const touchRevealed = touchRevealedId === email.id;

                return (
                  <div
                    key={email.id}
                    className="email-row"
                    role="row"
                    tabIndex={0}
                    aria-rowindex={index + 1}
                    aria-selected={isSelected}
                    aria-label={`${email.isUnread ? "Unread, " : ""}${displayParticipant}, ${email.subject}`}
                    data-row-index={index}
                    data-actions-open={(touchRevealed || isSelected) ? "true" : undefined}
                    onClick={() => {
                      // Quick actions don't rely on hover; on touch they stay
                      // visible or are revealed for selected rows.
                      setTouchRevealedId(null);
                      handleEmailClick(email, index);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        e.stopPropagation();
                        handleEmailClick(email, index);
                      }
                    }}
                    style={{
                      padding: "6px 14px",
                      borderBottom: "1px solid var(--glass-border)",
                      cursor: "pointer",
                      background: isSelected ? "var(--surface-selected)" : isActive ? "var(--accent-soft)" : "transparent",
                      borderLeft: `2px solid ${isFocused || isSelected ? "var(--accent)" : email.isUnread ? "var(--accent-border)" : "transparent"}`,
                      display: "flex",
                      alignItems: "center",
                      gap: "10px",
                      position: "relative",
                    }}
                  >
                    <input
                      type="checkbox"
                      aria-label={`Select message from ${displayParticipant}`}
                      checked={isSelected}
                      onChange={(e) => toggleSelect(e, email.id)}
                      onClick={(e) => e.stopPropagation()}
                      style={{ width: "16px", height: "16px", cursor: "pointer", flexShrink: 0 }}
                    />
                    <button
                      type="button"
                      className="lm-icon-btn"
                      aria-label={email.isStarred ? "Remove star" : "Star message"}
                      title={email.isStarred ? "Remove star" : "Star message"}
                      aria-pressed={!!email.isStarred}
                      onClick={(e) => { e.stopPropagation(); handleToggleStar(email); }}
                      style={{ border: "none", width: "24px", height: "24px", flexShrink: 0, color: email.isStarred ? "var(--warning)" : "var(--text-muted)" }}
                    >
                      <Star size={15} filled={!!email.isStarred} />
                    </button>

                    <div className="lm-row-middle" style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "2px" }}>
                      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "8px" }}>
                        <span style={{
                          flex: "1 1 auto", minWidth: 0,
                          fontSize: "0.87rem", lineHeight: 1.35,
                          fontWeight: email.isUnread || isActive ? 700 : 500,
                          color: "var(--text-primary)",
                          whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
                        }}>
                          {displayParticipant.split("<")[0].trim()}
                        </span>
                        <span className="lm-row-date" style={{ fontSize: "0.72rem", color: "var(--text-secondary)", flexShrink: 0 }}>
                          {relativeDate(email.date)}
                        </span>
                      </div>
                      <div
                        className="lm-row-subject"
                        title={email.subject}
                        style={{
                          fontWeight: email.isUnread ? 600 : 500,
                          color: email.isUnread ? "var(--text-primary)" : "var(--text-secondary)",
                          fontSize: "0.85rem", lineHeight: 1.35,
                        }}
                      >
                        {email.subject}
                      </div>
                      <div className="lm-row-snippet-line">
                        {isSentSpace && email.isOpened && (
                          <span title={`Read at ${new Date(email.openedAt).toLocaleString()}`} style={{ color: "var(--info)", display: "inline-flex", flexShrink: 0 }}><CheckCheck size={13} /></span>
                        )}
                        {isSentSpace && email.isTracked && !email.isOpened && (
                          <span title="Sent & Tracked" style={{ color: "var(--text-secondary)", display: "inline-flex", flexShrink: 0 }}><Check size={13} /></span>
                        )}
                        {email.isImportant && (
                          <span title="Important" style={{ color: "var(--warning)", display: "inline-flex", flexShrink: 0 }}><Important size={13} filled /></span>
                        )}
                        {accountDomain && <span className="lm-row-domain">{accountDomain}</span>}
                        <span className="lm-row-snippet" title={(email.preview || email.snippet || "").replace(/&quot;/g, '"')}>
                          {(email.preview || email.snippet || "").replace(/&quot;/g, '"')}
                        </span>
                      </div>
                      {/* Label pills + quick actions share ONE in-flow mini-row
                          BELOW the snippet (owner 2026-12-05 round 2): pills
                          left (always visible), buttons right (opacity-only
                          reveal) — never over participant/subject/snippet
                          text in hover, focus-within, touch or selected
                          states. The snippet line above is now chip-free, so
                          prose gets the full column width. */}
                      <div className="lm-row-actions" onClick={(e) => e.stopPropagation()}>
                        <div className="lm-row-action-labels">
                          {rowChip && renderChip(rowChip, "lm-row-chip")}
                          {rowExtraChips > 0 && <span className="lm-chip lm-row-chip" title={`${rowExtraChips} more labels`}>+{rowExtraChips}</span>}
                        </div>
                        <div className="lm-row-actions-buttons">
                          {isTrashSpace ? (
                            <>
                              <button type="button" aria-label="Restore from Trash" title="Restore" onClick={() => handleRestoreSelected([email])}><Inbox size={14} /></button>
                            </>
                          ) : (
                            <>
                              <button type="button" aria-label="Archive" title="Archive (E)" onClick={() => handleArchiveEmail(email)}><Archive size={14} /></button>
                              <button type="button" aria-label="Snooze until tomorrow 8 AM" title="Snooze until tomorrow 8 AM" onClick={() => handleSnooze(email, "TOMORROW")}><Clock size={14} /></button>
                              <button type="button" aria-label="Move to Trash" title="Trash (#)" onClick={() => handleQuickTrash(email)}><Trash2 size={14} /></button>
                            </>
                          )}
                          <button type="button" aria-label="Mark as unread" title="Mark unread (U)" onClick={() => handleMarkUnreadSingle(email)}><MailOpen size={14} /></button>
                          <button type="button" className="lm-row-action-star" aria-label={email.isStarred ? "Remove star" : "Star"} title="Star (S)" onClick={() => handleToggleStar(email)}><Star size={14} filled={!!email.isStarred} /></button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
              {endIndex < emails.length && <div className="email-list-spacer" style={{ height: (emails.length - endIndex) * ROW_HEIGHT }} aria-hidden="true" />}
            </div>
            {nextPageToken && (
              <div style={{ padding: "16px", display: "flex", justifyContent: "center" }}>
                <button
                  type="button"
                  onClick={fetchMore}
                  disabled={loadingMore}
                  style={{ background: "var(--glass-bg)", border: "1px solid var(--glass-border)", color: "var(--text-primary)", padding: "10px 24px", borderRadius: "var(--radius-full)", cursor: loadingMore ? "default" : "pointer", fontSize: "0.9rem" }}
                >
                  {loadingMore ? "Loading..." : "Load more"}
                </button>
              </div>
            )}
          </>
        ) : null}
      </div>

      {/* 2nd panel — reading pane; full mode lifts it above everything */}
      {readerMode === "full" && activeEmail && !activeEmail.isLoading && space !== "Drafts" ? (
        <div
          ref={fullReaderRef}
          role="dialog"
          aria-modal="true"
          aria-label="Full screen message"
          tabIndex={-1}
          className="lm-full-reader"
          style={{ position: "fixed", inset: 0, zIndex: "var(--z-toast)", background: "var(--bg-color)", overflowY: "auto", overscrollBehavior: "contain", touchAction: "pan-y pinch-zoom", display: "flex", justifyContent: "center" }}
          onTouchStart={(e) => { touchStartX.current = e.touches[0].clientX; }}
          onTouchEnd={(e) => {
            if (touchStartX.current === null) return;
            const dx = e.changedTouches[0].clientX - touchStartX.current;
            if (dx > 60) closeReader();
            touchStartX.current = null;
          }}
        >
          <div style={{ width: "min(780px, 100%)", padding: "24px 20px 64px" }}>{readerContent}</div>
        </div>
      ) : (
        <div
          className={`mobile-full-pane ${!activeEmail ? "mobile-hidden" : ""}`}
          style={{ flex: 1, height: "100%", overflowY: "auto", overscrollBehavior: "contain", touchAction: "pan-y pinch-zoom", background: "var(--glass-bg)", position: "relative", maxWidth: "100%" }}
          onTouchStart={(e) => { touchStartX.current = e.touches[0].clientX; }}
          onTouchEnd={(e) => {
            if (touchStartX.current === null) return;
            const dx = e.changedTouches[0].clientX - touchStartX.current;
            if (dx > 60) closeReader();
            touchStartX.current = null;
          }}
        >
          <div style={{ maxWidth: "780px", margin: "0 auto", padding: "20px 24px" }}>{readerContent}</div>
        </div>
      )}

      {/* Toasts */}
      {toast && (
        <div className="pop-in" role="status" style={{ position: "fixed", bottom: "24px", left: "50%", transform: "translateX(-50%)", background: "var(--text-primary)", color: "var(--bg-color)", padding: "12px 24px", borderRadius: "var(--radius-full)", boxShadow: "var(--shadow-lg)", fontWeight: 600, zIndex: "var(--z-toast)" }}>
          {toast}
        </div>
      )}
      {undoToast && (
        <div className="pop-in" role="status" style={{ position: "fixed", bottom: "80px", left: "50%", transform: "translateX(-50%)", background: "var(--text-primary)", color: "var(--bg-color)", padding: "12px 24px", borderRadius: "var(--radius-full)", boxShadow: "var(--shadow-lg)", fontWeight: 600, zIndex: "var(--z-toast)", display: "flex", alignItems: "center", gap: "16px" }}>
          <span>{undoToast}</span>
          <button type="button" onClick={handleUndo} style={{ background: "var(--bg-color)", color: "var(--text-primary)", border: "none", padding: "4px 12px", borderRadius: "var(--radius-full)", fontWeight: 600, cursor: "pointer" }}>Undo</button>
        </div>
      )}

      {showShortcuts && (
        <div className="lm-shortcuts-backdrop" role="presentation" onClick={() => setShowShortcuts(false)}>
          <div className="pop-in lm-shortcuts-dialog" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "10px" }}>
              <span style={{ fontWeight: 600, color: "var(--text-primary)", fontSize: "0.95rem" }}>Keyboard shortcuts</span>
              <button type="button" className="lm-icon-btn" aria-label="Close keyboard shortcuts" title="Close (Esc)" onClick={() => setShowShortcuts(false)} style={{ width: "28px", height: "28px" }}><X size={15} /></button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px 24px", fontSize: "0.82rem" }}>
              {[
                ["c", "Compose"], ["r", "Reply"], ["e", "Archive"], ["#", "Move to Trash"],
                ["s", "Star / unstar"], ["u", "Mark unread"], ["x", "Select message"],
                ["j / k", "Next / previous"], ["Enter / o", "Open message"],
                ["/", "Jump to search"], ["f", "Full-screen message"], ["Esc", "Close / exit full"],
                ["⌘/Ctrl+K", "Command palette"], ["?", "This shortcuts list"],
              ].map(([key, label]) => (
                <div key={key} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "16px" }}>
                  <kbd style={{ background: "var(--surface-raised)", border: "1px solid var(--glass-border)", borderRadius: "4px", padding: "2px 7px", fontFamily: "monospace", color: "var(--text-primary)", flexShrink: 0 }}>{key}</kbd>
                  <span style={{ color: "var(--text-secondary)", textAlign: "right" }}>{label}</span>
                </div>
              ))}
            </div>
            <p style={{ margin: "12px 0 0", fontSize: "0.78rem", color: "var(--text-muted)" }}>Shortcuts pause while you type or while compose is open.</p>
          </div>
        </div>
      )}

      <OnboardingModal />
      <CmdKPalette
        activeAccountId={activeAccountId}
        onOpenEmail={(email) => handleEmailClick(email)}
        onSelectAccount={(id) => { window.location.href = `/inbox?account=${id}`; }}
      />

      {composeOpen && (
        <ComposeModal
          userEmail={composerUserEmail}
          initialAccountId={composeAccountId || activeAccountId}
          initialDraftId={composeDraftId}
          initialTo={composeTo}
          initialSubject={composeSubject}
          initialBody={composeBody}
          initialAttachments={composeAttachments}
          contacts={contacts}
          onClose={handleComposeClose}
        />
      )}
    </div>
  );
}
