"use client";

import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useState, useEffect, useCallback } from "react";
import { signOut, signIn } from "next-auth/react";

export default function SidebarClient({ userEmail }) {
  const searchParams = useSearchParams();
  const router = useRouter();
  
  const currentSpace = searchParams.get("space") || "All Mail";
  const activeAccountId = searchParams.get("account") || "";

  const [accounts, setAccounts] = useState([]);
  const [sessionEmail, setSessionEmail] = useState("");
  const [spaces, setSpaces] = useState([]);
  const [contacts, setContacts] = useState([]);

  const [expanded, setExpanded] = useState({ "Linear Ventures": false, "Nanoliss": false, "Categories": true });
  const [counts, setCounts] = useState({});
  const [isLoadingCounts, setIsLoadingCounts] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);

  // Always start dark on both server and client; read the stored preference
  // after hydration to avoid a React hydration mismatch (error #418).
  const [isDarkMode, setIsDarkMode] = useState(true);

  useEffect(() => {
    const stored = localStorage.getItem("theme");
    if (stored === "light" || stored === "dark") {
      queueMicrotask(() => setIsDarkMode(stored !== "light"));
    }
  }, []);

  useEffect(() => {
    const handleToggle = () => setMobileOpen(o => !o);
    window.addEventListener("toggleSidebar", handleToggle);
    
    return () => window.removeEventListener("toggleSidebar", handleToggle);
  }, []);

  useEffect(() => {
    if (!isDarkMode) {
      document.body.classList.add('light-mode');
      localStorage.setItem("theme", "light");
    } else {
      document.body.classList.remove('light-mode');
      localStorage.setItem("theme", "dark");
    }
  }, [isDarkMode]);

  // Fetch accounts on mount
  useEffect(() => {
    const fetchAccounts = async () => {
      const res = await fetch("/api/gmail/accounts");
      const data = await res.json();
      setSessionEmail(data.sessionEmail || "");
      if (data.accounts && data.accounts.length > 0) {
        setAccounts(data.accounts);
        if (!activeAccountId) {
          router.replace(`?account=${data.accounts[0].id}`);
        }
      }
    };
    fetchAccounts();
  }, [activeAccountId, router]);

  // Fetch spaces and contacts when account changes
  useEffect(() => {
    if (!activeAccountId) return;
    const fetchSpaces = async () => {
      const res = await fetch(`/api/gmail/spaces?accountId=${activeAccountId}`);
      const data = await res.json();
      if (data.spaces) setSpaces(data.spaces);
    };
    const fetchContacts = async () => {
      const res = await fetch(`/api/gmail/contacts?accountId=${activeAccountId}`);
      const data = await res.json();
      if (data.contacts) setContacts(data.contacts);
    };
    fetchSpaces();
    fetchContacts();
  }, [activeAccountId]);

  const fetchCounts = useCallback(async () => {
    if (!activeAccountId || spaces.length === 0) return;
    setIsLoadingCounts(true);
    try {
      const res = await fetch("/api/gmail/counts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ spaces, accountId: activeAccountId }),
      });
      const data = await res.json();
      if (data.counts) {
        setCounts(data.counts);
      }
    } catch (e) {
      console.error("Failed to fetch counts", e);
    } finally {
      setIsLoadingCounts(false);
    }
  }, [activeAccountId, spaces]);

  useEffect(() => {
    const timerId = setTimeout(() => { fetchCounts(); }, 0);
    const handleRefresh = () => fetchCounts();
    window.addEventListener("refreshCounts", handleRefresh);
    return () => {
      clearTimeout(timerId);
      window.removeEventListener("refreshCounts", handleRefresh);
    };
  }, [fetchCounts]);

  const handleAccountChange = (e) => {
    router.push(`?account=${e.target.value}`);
  };

  const toggle = (e, name) => {
    e.preventDefault();
    e.stopPropagation();
    setExpanded(prev => ({ ...prev, [name]: !prev[name] }));
  };

  const renderSpace = (space, isSub = false) => {
    const isActive = currentSpace === space.name;
    const hasSub = space.subSpaces && space.subSpaces.length > 0;
    const isExpanded = expanded[space.name];
    const unread = counts[space.name] || 0;
    const isGroupHeader = space.query === null; // Categories parent — not clickable

    if (isGroupHeader) {
      return (
        <div key={space.name}>
          <button
            type="button"
            onClick={() => setExpanded(prev => ({ ...prev, [space.name]: !prev[space.name] }))}
            aria-expanded={!!isExpanded}
            style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 12px', width: '100%', background: 'none', border: 'none', textAlign: 'left', cursor: 'pointer', color: 'var(--text-secondary)', fontSize: '0.78rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', userSelect: 'none' }}
          >
            <span aria-hidden="true" style={{ fontSize: '0.7rem' }}>{isExpanded ? '▼' : '▶'}</span>
            {space.name}
          </button>
          {isExpanded && space.subSpaces && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
              {space.subSpaces.map(sub => renderSpace(sub, true))}
            </div>
          )}
        </div>
      );
    }

    return (
      <div key={space.name}>
        <Link
          href={`/inbox?space=${encodeURIComponent(space.name)}&account=${activeAccountId}${space.labelId ? `&labelId=${space.labelId}` : ''}`}
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: isSub ? '8px 12px 8px 36px' : '10px 12px',
            borderRadius: '8px',
            textDecoration: 'none',
            color: isActive ? 'var(--text-primary)' : (isSub ? 'var(--text-secondary)' : 'var(--text-primary)'),
            background: isActive ? 'var(--surface-selected)' : 'transparent',
            fontWeight: isActive ? '600' : '500',
            transition: 'background 0.2s',
            fontSize: isSub ? '0.85rem' : '1rem'
          }}
          className="space-link"
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {hasSub && (
              <span
                role="button"
                tabIndex={0}
                aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${space.name}`}
                aria-expanded={!!isExpanded}
                onClick={(e) => toggle(e, space.name)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') toggle(e, space.name);
                }}
                style={{ cursor: 'pointer', display: 'inline-block', width: '16px', fontSize: '0.8rem', opacity: 0.7 }}
              >
                <span aria-hidden="true">{isExpanded ? '▼' : '▶'}</span>
              </span>
            )}
            {!isSub && space.name === "Linear Ventures" && (
              <img src="/logo-lv.png" alt="LV" width={16} height={16} style={{ objectFit: 'contain' }} onError={(e) => e.target.style.display='none'} />
            )}
            {!isSub && space.name === "Nanoliss" && (
              <img className="logo-invert" src="/logo-nanoliss.png" alt="Nanoliss" width={16} height={16} style={{ objectFit: 'contain' }} onError={(e) => e.target.style.display='none'} />
            )}
            <span>{space.name}</span>
          </div>
          {isLoadingCounts ? (
            <div className="spinner" style={{ width: '12px', height: '12px', opacity: 0.5 }}></div>
          ) : unread !== 0 ? (
            <span role="img" aria-label={`${unread} unread in ${space.name}`} style={{
              background: isActive ? 'var(--text-primary)' : 'var(--accent)',
              color: isActive ? 'var(--bg-color)' : 'var(--on-accent)',
              fontSize: '0.75rem',
              fontWeight: '700',
              padding: '2px 8px',
              borderRadius: '12px'
            }}>
              {unread}
            </span>
          ) : null}
        </Link>
        {hasSub && isExpanded && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', marginTop: '2px' }}>
            {space.subSpaces.map(sub => renderSpace(sub, true))}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <div
        className={`mobile-overlay ${mobileOpen ? 'open' : ''} mobile-only`}
        role="presentation"
        aria-hidden="true"
        onClick={() => setMobileOpen(false)}
      />
      <aside aria-label="Mail navigation" className={`glass-panel mobile-drawer ${mobileOpen ? 'open' : ''}`} style={{ 
        height: '100%', 
        borderLeft: 'none', 
        borderTop: 'none', 
        borderBottom: 'none', 
        borderRadius: 0,
        padding: '24px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: '24px'
      }}>
        <div style={{ padding: '0 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h2 style={{ fontSize: '1.2rem', fontWeight: '700', marginBottom: '8px' }}>Linear Mail</h2>
          </div>
          <button
            type="button"
            onClick={() => setIsDarkMode(!isDarkMode)}
            aria-label={isDarkMode ? "Switch to light theme" : "Switch to dark theme"}
            aria-pressed={!isDarkMode}
            style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '1.2rem', padding: 'var(--space-1)' }}
            title={isDarkMode ? "Switch to light theme" : "Switch to dark theme"}
          >
            <span aria-hidden="true">{isDarkMode ? '☀️' : '🌙'}</span>
          </button>
        </div>

        {accounts.length > 0 && (
          <div style={{ padding: '0 12px', position: 'relative' }}>
            <label htmlFor="account-select" className="sr-only">Account</label>
            <select
              id="account-select"
              value={activeAccountId}
              onChange={handleAccountChange}
              style={{
                width: '100%',
                padding: '10px 40px 10px 14px',
                borderRadius: '12px',
                background: 'var(--glass-bg)',
                border: '1px solid var(--glass-border)',
                color: 'var(--text-primary)',
                outline: 'none',
                fontSize: '0.95rem',
                fontWeight: '600',
                appearance: 'none',
                cursor: 'pointer',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                boxShadow: 'var(--shadow-sm)',
                transition: `all var(--motion-base) var(--ease-standard)`,
              }}
              onMouseOver={(e) => { e.target.style.borderColor = 'var(--accent)'; e.target.style.background = 'var(--surface-hover)' }}
              onMouseOut={(e) => { e.target.style.borderColor = 'var(--glass-border)'; e.target.style.background = 'var(--glass-bg)' }}
            >
              {accounts.map(acc => {
                const isSession = sessionEmail && acc.email.toLowerCase() === sessionEmail.toLowerCase();
                const label = acc.email === "Unknown Account"
                  ? "Address unavailable — reconnect account"
                  : `${acc.email}${isSession ? " (signed in)" : " (linked mailbox)"}`;
                return (
                  <option key={acc.id} value={acc.id} style={{ background: 'var(--bg-color)', color: 'var(--text-primary)' }}>{label}</option>
                );
              })}
              <option value="unified" style={{ background: 'var(--bg-color)', color: 'var(--text-primary)' }}>All Accounts (Unified)</option>
            </select>
            <div style={{ position: 'absolute', right: '24px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', opacity: 0.7 }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="6 9 12 15 18 9"></polyline>
              </svg>
            </div>
          </div>
        )}

        <button 
          className="btn-primary" 
          onClick={() => window.dispatchEvent(new Event("openCompose"))}
          style={{ width: '100%', padding: '12px', fontSize: '1rem' }}
        >
          + Compose
        </button>

      <div style={{ flex: 1, overflowY: 'auto' }}>
        <nav style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          {spaces.map((space) => renderSpace(space))}
        </nav>
      </div>
      
      <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <button
          onClick={() => {
            const ok = window.confirm(
              "Adding a Google account links it to this Linear Mail profile, so all linked mailboxes appear together. It does not sign you into a different profile. Continue?"
            );
            if (ok) signIn("google");
          }}
          style={{
            display: 'flex',
            alignItems: 'center',
            padding: '10px 12px',
            borderRadius: '8px',
            background: 'var(--glass-bg)',
            border: '1px solid var(--glass-border)',
            color: 'var(--text-primary)',
            cursor: 'pointer',
            fontSize: '0.9rem',
            transition: 'background 0.2s',
          }}
          onMouseOver={(e) => e.currentTarget.style.background = 'var(--glass-border)'}
          onMouseOut={(e) => e.currentTarget.style.background = 'var(--glass-bg)'}
        >
          ➕ Add Account
        </button>
        <button
          onClick={async () => {
            if (!activeAccountId) { signOut(); return; }
            const res = await fetch("/api/gmail/disconnect", {
              method: "DELETE",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ accountId: activeAccountId }),
            });
            const data = await res.json();
            if (data.remaining === 0) {
              signOut();
            } else {
              const next = accounts.find(a => a.id !== activeAccountId);
              router.replace(next ? `?account=${next.id}` : "?");
              router.refresh();
            }
          }}
          style={{
            display: 'flex',
            alignItems: 'center',
            padding: '10px 12px',
            borderRadius: '8px',
            background: 'var(--glass-bg)',
            border: '1px solid var(--glass-border)',
            color: 'var(--danger)',
            cursor: 'pointer',
            fontSize: '0.9rem',
            transition: 'background 0.2s',
          }}
          onMouseOver={(e) => e.currentTarget.style.background = 'var(--glass-border)'}
          onMouseOut={(e) => e.currentTarget.style.background = 'var(--glass-bg)'}
        >
          🔌 Disconnect this account
        </button>
        <button
          onClick={() => signOut()}
          aria-label="Sign out of Linear Mail"
          style={{
            display: 'flex',
            alignItems: 'center',
            padding: '10px 12px',
            borderRadius: '8px',
            background: 'transparent',
            border: '1px solid var(--glass-border)',
            color: 'var(--text-secondary)',
            cursor: 'pointer',
            fontSize: '0.9rem',
          }}
        >
          🚪 Sign out of Linear Mail
        </button>
        <Link href={`/settings?account=${activeAccountId}`} style={{
          display: 'flex',
          alignItems: 'center',
          padding: '10px 12px',
          borderRadius: '8px',
          textDecoration: 'none',
          color: 'var(--text-secondary)',
        }}>
           ⚙️ Settings & Rules
        </Link>
      </div>

      </aside>
    </>
  );
}
