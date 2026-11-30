"use client";

import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useState, useEffect, useCallback, useRef } from "react";
import { signOut, signIn } from "next-auth/react";
import {
  ChevronDown,
  ChevronRight,
  Plus,
  Sun,
  Moon,
  PencilSquare,
  UserPlus,
  Unplug,
  LogOut,
  Settings,
  BrandMark,
} from "../../components/Icons.js";

const railButtonStyle = {
  width: "32px",
  height: "32px",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  background: "transparent",
  border: "none",
  borderRadius: "var(--radius-sm)",
  color: "var(--text-secondary)",
  cursor: "pointer",
  textDecoration: "none",
  transition: `background var(--motion-fast) var(--ease-standard), color var(--motion-fast) var(--ease-standard)`,
};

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
  const [showAddAccountConfirm, setShowAddAccountConfirm] = useState(false);

  // Always start dark on both server and client; read the stored preference
  // after hydration to avoid a React hydration mismatch (error #418).
  const [isDarkMode, setIsDarkMode] = useState(true);
  const themeAppliedRef = useRef(false);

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
    // The inline script in layout.js already applied the stored theme during
    // SSR. With the SSR default of "dark", this effect must not strip
    // light-mode before the state is reconciled in the microtask below.
    if (themeAppliedRef.current) {
      if (!isDarkMode) {
        document.body.classList.add('light-mode');
        localStorage.setItem("theme", "light");
      } else {
        document.body.classList.remove('light-mode');
        localStorage.setItem("theme", "dark");
      }
    } else {
      themeAppliedRef.current = true;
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

  const fetchCounts = useCallback(async (fresh = false) => {
    if (!activeAccountId || spaces.length === 0) return;
    setIsLoadingCounts(true);
    try {
      const res = await fetch(fresh ? "/api/gmail/counts?fresh=1" : "/api/gmail/counts", {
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
    const timerId = setTimeout(() => { fetchCounts(false); }, 0);
    const handleRefresh = () => fetchCounts(true);
    window.addEventListener("refreshCounts", handleRefresh);
    return () => {
      clearTimeout(timerId);
      window.removeEventListener("refreshCounts", handleRefresh);
    };
  }, [fetchCounts]);

  const handleAccountChange = (e) => {
    setShowAddAccountConfirm(false);
    router.push(`?account=${e.target.value}`);
  };

  const toggle = (e, name) => {
    e.preventDefault();
    e.stopPropagation();
    setExpanded(prev => ({ ...prev, [name]: !prev[name] }));
  };

  const handleDisconnect = async () => {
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
            style={{ display: 'flex', alignItems: 'center', gap: '6px', width: '100%', minHeight: '28px', padding: '4px 10px', background: 'none', border: 'none', textAlign: 'left', cursor: 'pointer', color: 'var(--text-secondary)', fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', userSelect: 'none' }}
          >
            {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            <span>{space.name}</span>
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
        <div style={{ display: 'flex', alignItems: 'center', minWidth: 0 }}>
          {hasSub && (
            <button
              type="button"
              onClick={(e) => toggle(e, space.name)}
              aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${space.name}`}
              aria-expanded={!!isExpanded}
              style={{ width: '20px', minWidth: '20px', height: '32px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', opacity: 0.8, padding: 0 }}
            >
              {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
          )}
          <Link
            href={`/inbox?space=${encodeURIComponent(space.name)}&account=${activeAccountId}${space.labelId ? `&labelId=${space.labelId}` : ''}`}
            style={{
              flex: 1,
              minWidth: 0,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '6px',
              minHeight: '32px',
              padding: isSub ? '6px 10px 6px 4px' : '6px 10px',
              borderRadius: 'var(--radius-sm)',
              textDecoration: 'none',
              color: isActive ? 'var(--text-primary)' : (isSub ? 'var(--text-secondary)' : 'var(--text-primary)'),
              background: isActive ? 'var(--surface-selected)' : 'transparent',
              fontWeight: isActive ? '600' : '500',
              transition: `background var(--motion-fast) var(--ease-standard)`,
              fontSize: isSub ? '0.8rem' : '0.85rem'
            }}
            className="space-link"
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, overflow: 'hidden' }}>
              {!isSub && space.name === "Linear Ventures" && (
                <img src="/logo-lv.png" alt="LV" width={16} height={16} style={{ objectFit: 'contain', flexShrink: 0 }} onError={(e) => e.target.style.display='none'} />
              )}
              {!isSub && space.name === "Nanoliss" && (
                <img className="logo-invert" src="/logo-nanoliss.png" alt="Nanoliss" width={16} height={16} style={{ objectFit: 'contain', flexShrink: 0 }} onError={(e) => e.target.style.display='none'} />
              )}
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{space.name}</span>
            </span>
            {unread !== 0 && (
              <span
                role="img"
                aria-label={`${unread} unread in ${space.name}`}
                aria-live="polite"
                style={{
                  flexShrink: 0,
                  background: isActive ? 'var(--text-primary)' : 'var(--accent)',
                  color: isActive ? 'var(--bg-color)' : 'var(--on-accent)',
                  fontSize: '0.7rem',
                  fontWeight: '700',
                  padding: '1px 6px',
                  borderRadius: 'var(--radius-full)',
                  // Counts stay mounted during a refetch and simply dim.
                  opacity: isLoadingCounts ? 0.45 : 1,
                  transition: `opacity var(--motion-base) var(--ease-standard)`,
                }}
              >
                {unread}
              </span>
            )}
          </Link>
        </div>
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
        padding: '12px 8px',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px'
      }}>
        <div style={{ padding: '0 8px', height: '28px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <BrandMark size={26} />
            <h2 style={{ fontSize: '0.95rem', fontWeight: '700', letterSpacing: '-0.01em', margin: 0 }}>Linear Mail</h2>
          </div>
          <button
            type="button"
            onClick={() => setIsDarkMode(!isDarkMode)}
            aria-label={isDarkMode ? "Switch to light theme" : "Switch to dark theme"}
            aria-pressed={!isDarkMode}
            title={isDarkMode ? "Switch to light theme" : "Switch to dark theme"}
            style={{ width: '28px', height: '28px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: 0, borderRadius: 'var(--radius-sm)' }}
          >
            {isDarkMode ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>

        {accounts.length > 0 && (
          <div style={{ padding: '0 8px', position: 'relative', flexShrink: 0 }}>
            <label htmlFor="account-select" className="sr-only">Account</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
                <select
                  id="account-select"
                  value={activeAccountId}
                  onChange={handleAccountChange}
                  style={{
                    width: '100%',
                    height: '36px',
                    padding: '0 26px 0 10px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--glass-bg)',
                    border: '1px solid var(--glass-border)',
                    color: 'var(--text-primary)',
                    outline: 'none',
                    fontSize: '0.8rem',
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
                <span aria-hidden="true" style={{ position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', opacity: 0.7, display: 'inline-flex', color: 'var(--text-secondary)' }}>
                  <ChevronDown size={14} />
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowAddAccountConfirm(v => !v)}
                aria-label="Add account"
                aria-expanded={showAddAccountConfirm}
                title="Add account"
                style={{ width: '36px', height: '36px', flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'var(--glass-bg)', border: '1px solid var(--glass-border)', borderRadius: 'var(--radius-sm)', color: 'var(--text-secondary)', cursor: 'pointer' }}
              >
                <Plus size={16} />
              </button>
            </div>
            {showAddAccountConfirm && (
              <div role="region" aria-label="Add account confirmation" style={{ marginTop: '6px', padding: '10px', borderRadius: 'var(--radius-sm)', background: 'var(--surface-raised)', border: '1px solid var(--glass-border)', boxShadow: 'var(--shadow-sm)' }}>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', lineHeight: 1.45, marginBottom: '8px' }}>
                  Adding a Google account links it to this Linear Mail profile, so all linked mailboxes appear together. It does not sign you into a different profile.
                </p>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    type="button"
                    onClick={() => setShowAddAccountConfirm(false)}
                    style={{ flex: 1, fontSize: '0.72rem', padding: '5px 4px', background: 'transparent', border: '1px solid var(--glass-border)', borderRadius: 'var(--radius-sm)', color: 'var(--text-secondary)', cursor: 'pointer' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => { setShowAddAccountConfirm(false); signIn("google"); }}
                    className="btn-primary"
                    style={{ flex: 1, fontSize: '0.72rem', padding: '5px 4px' }}
                  >
                    Continue
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <button
          className="btn-primary"
          onClick={() => window.dispatchEvent(new Event("openCompose"))}
          style={{ width: '100%', height: '40px', padding: '0 12px', fontSize: '0.85rem', flexShrink: 0 }}
        >
          <PencilSquare size={15} />
          Compose
        </button>

        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', borderTop: '1px solid var(--glass-border)', paddingTop: '8px' }}>
          <nav style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
            {spaces.map((space) => renderSpace(space))}
          </nav>
        </div>

        <div style={{ marginTop: 'auto', flexShrink: 0, borderTop: '1px solid var(--glass-border)', padding: '8px 4px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '2px' }}>
          <button
            type="button"
            onClick={() => setShowAddAccountConfirm(v => !v)}
            aria-label="Add account"
            aria-expanded={showAddAccountConfirm}
            title="Add account"
            style={railButtonStyle}
          >
            <UserPlus size={16} />
          </button>
          <span aria-hidden="true" style={{ width: '1px', height: '18px', background: 'var(--glass-border)' }} />
          <button
            type="button"
            onClick={handleDisconnect}
            aria-label="Disconnect selected account"
            title="Disconnect selected account"
            style={railButtonStyle}
            onMouseOver={(e) => e.currentTarget.style.color = 'var(--danger)'}
            onMouseOut={(e) => e.currentTarget.style.color = 'var(--text-secondary)'}
          >
            <Unplug size={16} />
          </button>
          <span aria-hidden="true" style={{ width: '1px', height: '18px', background: 'var(--glass-border)' }} />
          <button
            type="button"
            onClick={() => signOut()}
            aria-label="Sign out of Linear Mail"
            title="Sign out of Linear Mail"
            style={railButtonStyle}
            onMouseOver={(e) => e.currentTarget.style.color = 'var(--text-primary)'}
            onMouseOut={(e) => e.currentTarget.style.color = 'var(--text-secondary)'}
          >
            <LogOut size={16} />
          </button>
          <span aria-hidden="true" style={{ width: '1px', height: '18px', background: 'var(--glass-border)' }} />
          <Link
            href={`/settings?account=${activeAccountId}`}
            aria-label="Settings and rules"
            title="Settings and rules"
            style={railButtonStyle}
          >
            <Settings size={16} />
          </Link>
        </div>
      </aside>
    </>
  );
}
