"use client";

import { useId, useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  Mail,
  MailOpen,
  PencilSquare,
  Inbox,
  Settings,
  User,
  AlertTriangle,
} from "../../components/Icons.js";

const DEBOUNCE_MS = 250;
const MIN_SEARCH_INTERVAL_MS = 250;
const MAX_EMAIL_RESULTS = 8;
const MIN_QUERY_LENGTH = 2;

export default function CmdKPalette({ activeAccountId, onSelectAccount, onOpenEmail }) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [accounts, setAccounts] = useState([]);
  const [emails, setEmails] = useState([]);
  const [searchStatus, setSearchStatus] = useState("idle"); // idle | searching | done | error
  const inputRef = useRef(null);
  const listId = useId();
  const router = useRouter();
  const returnFocusRef = useRef(null);
  const isOpenRef = useRef(false);
  const abortRef = useRef(null);
  const lastSearchAtRef = useRef(0);

  useEffect(() => { isOpenRef.current = isOpen; }, [isOpen]);
  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    fetch("/api/gmail/accounts")
      .then(res => res.json())
      .then(data => {
        if (data.accounts) setAccounts(data.accounts);
      })
      .catch(console.error);
  }, []);

  const openPalette = useCallback(() => {
    returnFocusRef.current = typeof document !== "undefined" ? document.activeElement : null;
    setIsOpen(true);
  }, []);

  const closePalette = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsOpen(false);
    setQuery("");
    setEmails([]);
    setSearchStatus("idle");
    const previous = returnFocusRef.current;
    if (previous && typeof previous.focus === "function") {
      // Focus after the dialog has been removed from the DOM.
      requestAnimationFrame(() => previous.focus());
    }
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (isOpenRef.current) closePalette();
        else openPalette();
      } else if (e.key === "Escape" && isOpenRef.current) {
        e.preventDefault();
        closePalette();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closePalette, openPalette]);

  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
      setQuery("");
      setSelectedIndex(0);
    }
  }, [isOpen]);

  // Debounced lightweight search via /api/search (bounded metadata fetches, at
  // most 8 results). Abort any in-flight request when the query changes and
  // never issue more than one request per 250ms — using /api/gmail/messages
  // here would burn the 50-message inbox quota on every keystroke.
  useEffect(() => {
    if (!isOpen) return undefined;
    const trimmed = query.trim();
    abortRef.current?.abort();
    abortRef.current = null;

    if (trimmed.length < MIN_QUERY_LENGTH) {
      // State is cleared by the input's onChange handler, not here — effects
      // should not call setState synchronously.
      return undefined;
    }

    const sinceLast = Date.now() - lastSearchAtRef.current;
    const wait = Math.max(DEBOUNCE_MS, MIN_SEARCH_INTERVAL_MS - sinceLast);
    const timer = setTimeout(() => {
      const controller = new AbortController();
      abortRef.current = controller;
      lastSearchAtRef.current = Date.now();
      fetch(`/api/search?q=${encodeURIComponent(trimmed)}&accountId=${encodeURIComponent(activeAccountId || "")}`, { signal: controller.signal })
        .then(res => {
          if (!res.ok) throw new Error(`Search failed (${res.status})`);
          return res.json();
        })
        .then(data => {
          if (controller.signal.aborted) return;
          const found = Array.isArray(data?.emails) ? data.emails : [];
          setEmails(found.slice(0, MAX_EMAIL_RESULTS).map(email => ({
            id: email.id,
            threadId: email.threadId || email.id,
            subject: email.subject || "(No subject)",
            from: email.from || "",
            snippet: email.snippet || email.text || email.preview || "",
            accountId: email.accountId || activeAccountId,
          })));
          setSearchStatus("done");
        })
        .catch(err => {
          if (err?.name === "AbortError" || controller.signal.aborted) return;
          setEmails([]);
          setSearchStatus("error");
        });
    }, wait);
    return () => clearTimeout(timer);
  }, [query, isOpen, activeAccountId]);

  const actions = [
    { id: "compose", label: "Compose Email", Icon: PencilSquare, action: () => window.dispatchEvent(new Event("openCompose")) },
    { id: "unified", label: "Unified Inbox", Icon: Inbox, action: () => onSelectAccount("unified") },
    { id: "settings", label: "Settings", Icon: Settings, action: () => router.push(`/settings?account=${activeAccountId}`) },
    ...accounts.map(acc => ({
      id: acc.id,
      label: `Switch to ${acc.email}`,
      Icon: User,
      action: () => onSelectAccount(acc.id)
    }))
  ].filter(a => a.label.toLowerCase().includes(query.trim().toLowerCase()));

  const commandOptions = actions.map(action => ({
    key: `command-${action.id}`,
    kind: "command",
    label: action.label,
    Icon: action.Icon,
    run: action.action,
  }));
  const emailOptions = emails.map(email => ({
    key: `email-${email.id}`,
    kind: "email",
    email,
    Icon: Mail,
  }));
  const options = [...commandOptions, ...emailOptions];
  const safeIndex = options.length ? Math.min(selectedIndex, options.length - 1) : -1;
  const hasQuery = query.trim().length >= MIN_QUERY_LENGTH;
  const isSearching = hasQuery && (searchStatus === "searching" || searchStatus === "idle");

  const activate = (option) => {
    if (!option) return;
    if (option.kind === "email") {
      if (typeof onOpenEmail === "function") onOpenEmail(option.email);
      else router.push(`/inbox?account=${activeAccountId}&thread=${option.email.threadId || option.email.id}`);
    } else {
      option.run();
    }
    closePalette();
  };

  const handleKeyDown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closePalette();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (options.length) setSelectedIndex(prev => (prev + 1) % options.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (options.length) setSelectedIndex(prev => (prev - 1 + options.length) % options.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      activate(options[safeIndex]);
    }
  };

  if (!isOpen) return null;

  const optionStyle = (idx) => ({
    padding: '10px 16px',
    borderRadius: 'var(--radius-md)',
    cursor: 'pointer',
    background: idx === safeIndex ? 'var(--accent)' : 'transparent',
    color: idx === safeIndex ? 'var(--on-accent)' : 'var(--text-primary)',
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    minWidth: 0,
  });
  const sectionHeaderStyle = {
    padding: '6px 16px',
    fontSize: '0.7rem',
    fontWeight: 700,
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
    color: 'var(--text-muted)',
  };
  const statusStyle = {
    padding: '10px 16px',
    color: 'var(--text-secondary)',
    fontSize: '0.85rem',
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  };

  const renderOption = (option, idx) => (
    <div
      key={option.key}
      id={`${listId}-option-${idx}`}
      role="option"
      aria-selected={idx === safeIndex}
      onClick={() => activate(option)}
      onMouseEnter={() => setSelectedIndex(idx)}
      style={optionStyle(idx)}
    >
      <option.Icon size={15} />
      {option.kind === "email" ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0, overflow: 'hidden' }}>
          <span style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {option.email.subject}
          </span>
          <span style={{ fontSize: '0.78rem', opacity: 0.85, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {option.email.from}
          </span>
          {option.email.snippet && (
            <span style={{ fontSize: '0.76rem', opacity: 0.7, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {option.email.snippet}
            </span>
          )}
        </div>
      ) : (
        <span>{option.label}</span>
      )}
    </div>
  );

  return (
    <div
      role="presentation"
      onClick={closePalette}
      style={{
        position: 'fixed', inset: 0,
        background: 'var(--glass-bg)', backdropFilter: 'blur(4px)',
        display: 'flex', justifyContent: 'center', paddingTop: '15vh',
        zIndex: 'var(--z-palette)'
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        style={{
          width: 'min(500px, calc(100vw - 32px))',
          background: 'var(--bg-surface)',
          border: '1px solid var(--glass-border)',
          borderRadius: 'var(--radius-xl)',
          overflow: 'hidden',
          boxShadow: 'var(--shadow-lg)',
          display: 'flex', flexDirection: 'column', maxHeight: '60vh'
        }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ padding: '16px', borderBottom: '1px solid var(--glass-border)', display: 'flex', alignItems: 'center' }}>
          <Search size={18} aria-hidden="true" style={{ marginRight: '12px', opacity: 0.5, flexShrink: 0 }} />
          <input
            ref={inputRef}
            value={query}
            onChange={e => {
              const next = e.target.value;
              setQuery(next);
              setSelectedIndex(0);
              if (next.trim().length < MIN_QUERY_LENGTH) {
                setEmails([]);
                setSearchStatus("idle");
              } else {
                setSearchStatus("searching");
              }
            }}
            onKeyDown={handleKeyDown}
            placeholder="Type a command or search mail..."
            aria-label="Search commands and mail"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={safeIndex >= 0 ? `${listId}-option-${safeIndex}` : undefined}
            autoComplete="off"
            spellCheck={false}
            style={{
              width: '100%', background: 'transparent', border: 'none', color: 'var(--text-primary)',
              fontSize: '1.2rem', outline: 'none'
            }}
          />
        </div>
        <div id={listId} role="listbox" aria-label="Commands and emails" style={{ overflowY: 'auto', padding: '8px' }}>
          {commandOptions.length > 0 && (
            <div role="group" aria-label="Commands">
              <div role="presentation" style={sectionHeaderStyle}>Commands</div>
              {commandOptions.map((option, idx) => renderOption(option, idx))}
            </div>
          )}
          {hasQuery && (
            <div role="group" aria-label="Emails">
              <div role="presentation" style={sectionHeaderStyle}>Emails</div>
              {emailOptions.map((option, idx) => renderOption(option, commandOptions.length + idx))}
              {isSearching && <div role="status" style={statusStyle}><Search size={14} /> Searching…</div>}
              {searchStatus === "error" && <div role="alert" style={statusStyle}><AlertTriangle size={14} /> Email search failed. Commands are still available.</div>}
              {searchStatus === "done" && emailOptions.length === 0 && <div role="status" style={statusStyle}><MailOpen size={14} /> No emails found</div>}
            </div>
          )}
          {!hasQuery && commandOptions.length === 0 && (
            <div role="status" style={{ padding: '16px', color: 'var(--text-secondary)', textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}><Search size={14} /> No commands found</div>
          )}
        </div>
      </div>
    </div>
  );
}
