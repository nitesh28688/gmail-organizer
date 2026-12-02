"use client";

import { useEffect, useState } from "react";
import { Plus, X, ShieldAlert, CheckCircle2 } from "../../components/Icons.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function AllowedEmailsPanel() {
  const [entries, setEntries] = useState([]);
  const [email, setEmail] = useState("");
  const [notice, setNotice] = useState({ text: "Loading…", kind: "info" });
  const [busy, setBusy] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [adminEmail, setAdminEmail] = useState("");

  const load = async () => {
    try {
      const res = await fetch("/api/admin/allowed-emails", { cache: "no-store" });
      if (res.status === 401) {
        setForbidden(true);
        setNotice({ text: "Owner access only.", kind: "error" });
        return;
      }
      if (!res.ok) throw new Error("Request failed");
      const data = await res.json();
      setEntries(data.allowedEmails || []);
      setForbidden(false);
      setNotice({ text: "", kind: "info" });
    } catch {
      setNotice({ text: "Could not load the allowlist.", kind: "error" });
    }
  };

  useEffect(() => {
    queueMicrotask(() => {
      load();
      fetch("/api/auth/session", { cache: "no-store" })
        .then((r) => r.json())
        .then((d) => setAdminEmail(String(d?.user?.email || "")))
        .catch(() => {});
    });
  }, []);

  const valid = EMAIL_RE.test(email.trim()) && email.trim().length <= 254;

  const add = async (event) => {
    event.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setNotice({ text: "Saving…", kind: "info" });
    try {
      const res = await fetch("/api/admin/allowed-emails", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ text: data.error || "Could not add email.", kind: "error" });
        return;
      }
      setEmail("");
      setNotice({ text: `${data.email} can sign in now.`, kind: "success" });
      await load();
    } finally {
      setBusy(false);
    }
  };

  const remove = async (value) => {
    if (busy) return;
    setBusy(true);
    setNotice({ text: "Removing…", kind: "info" });
    try {
      const res = await fetch("/api/admin/allowed-emails", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({ text: data.error || "Could not remove email.", kind: "error" });
        return;
      }
      setNotice({ text: `${data.email} can no longer sign in.`, kind: "success" });
      await load();
    } finally {
      setBusy(false);
    }
  };

  const noticeColor = notice.kind === "error" ? "var(--danger)"
    : notice.kind === "success" ? "var(--success)" : "var(--text-secondary)";

  if (forbidden) {
    return (
      <section className="glass-panel" style={{ padding: "32px" }}>
        <h3 style={{ fontSize: "1.4rem", marginBottom: "8px" }}>Sign-in access</h3>
        <p style={{ color: "var(--danger)" }}>{notice.text || "Owner access only."}</p>
      </section>
    );
  }

  return (
    <section className="glass-panel" style={{ padding: "32px" }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: "12px", marginBottom: "8px" }}>
        <CheckCircle2 size={22} color="var(--accent)" />
        <div>
          <h3 style={{ fontSize: "1.4rem", lineHeight: 1.2 }}>Sign-in access</h3>
          <p style={{ color: "var(--text-secondary)", marginTop: "6px", fontSize: "0.95rem" }}>
            Owner-managed allowlist. New entries take effect on the next sign-in — no environment edit or restart.
          </p>
        </div>
      </div>

      {adminEmail ? (
        <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem", marginBottom: "20px" }}>
          You are signed in as <strong style={{ color: "var(--text-primary)" }}>{adminEmail}</strong> · owner
        </p>
      ) : null}

      <form onSubmit={add} style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginBottom: "12px" }}>
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="person@example.com"
          aria-label="Email to allow"
          disabled={busy}
          style={{ flex: "1 1 280px", minWidth: 0, padding: "11px 14px", borderRadius: "10px", border: "1px solid var(--glass-border)", background: "var(--bg-surface)", color: "var(--text-primary)", fontSize: "0.95rem" }}
        />
        <button
          type="submit"
          disabled={!valid || busy}
          style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", padding: "11px 18px", borderRadius: "10px", border: "1px solid var(--accent-border)", background: "var(--accent)", color: "var(--on-accent)", fontWeight: 700, cursor: valid && !busy ? "pointer" : "not-allowed", opacity: valid && !busy ? 1 : 0.55, fontSize: "0.95rem" }}
        >
          <Plus size={16} /> {busy ? "Saving…" : "Allow"}
        </button>
      </form>

      {notice.text ? <p role="status" style={{ marginBottom: "16px", color: noticeColor, fontSize: "0.9rem" }}>{notice.text}</p> : null}

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", marginBottom: "10px" }}>
        <h4 style={{ fontSize: "1rem", fontWeight: 700 }}>Allowed emails</h4>
        <span style={{ color: "var(--text-muted)", fontSize: "0.85rem" }}>{entries.length} total</span>
      </div>

      <ul style={{ display: "flex", flexDirection: "column", gap: "8px", listStyle: "none", padding: 0, margin: 0 }}>
        {entries.map((entry) => (
          <li key={entry.email} style={{ display: "flex", alignItems: "center", gap: "12px", padding: "12px 14px", borderRadius: "10px", border: "1px solid var(--glass-border)", background: "var(--surface-raised)" }}>
            <ShieldAlert size={16} color={entry.source === "env" ? "var(--warning)" : "var(--success)"} />
            <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>{entry.email}</span>
            <span style={{ fontSize: "0.78rem", textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--text-muted)", border: "1px solid var(--glass-border)", borderRadius: "999px", padding: "3px 8px" }}>
              {entry.source}
            </span>
            {entry.source === "database" ? (
              <button
                type="button"
                onClick={() => remove(entry.email)}
                disabled={busy}
                aria-label={`Remove ${entry.email}`}
                title={`Remove ${entry.email}`}
                style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "30px", height: "30px", borderRadius: "8px", border: "1px solid var(--glass-border)", background: "var(--danger-soft)", color: "var(--danger)", cursor: busy ? "not-allowed" : "pointer" }}
              >
                <X size={16} />
              </button>
            ) : null}
          </li>
        ))}
      </ul>

      <p style={{ color: "var(--text-muted)", fontSize: "0.85rem", marginTop: "16px" }}>
        Entries marked <strong>env</strong> are bootstrap owners in <code>ALLOWED_EMAILS</code> on the box. Remove them there, not here. Entries marked <strong>database</strong> can be removed above.
      </p>
    </section>
  );
}
