"use client";

import { useEffect, useState } from "react";
import { Plus, X, ShieldAlert } from "../../components/Icons.js";

export default function AllowedEmailsPanel() {
  const [entries, setEntries] = useState([]);
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState("Loading…");
  const [busy, setBusy] = useState(false);
  const [forbidden, setForbidden] = useState(false);

  const load = async () => {
    try {
      const res = await fetch("/api/admin/allowed-emails", { cache: "no-store" });
      if (res.status === 401) {
        setForbidden(true);
        setStatus("Owner access only.");
        return;
      }
      if (!res.ok) throw new Error("Request failed");
      const data = await res.json();
      setEntries(data.allowedEmails || []);
      setForbidden(false);
      setStatus("");
    } catch {
      setStatus("Could not load the allowlist.");
    }
  };

  useEffect(() => { queueMicrotask(() => { load(); }); }, []);

  const add = async (event) => {
    event.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    setStatus("Saving…");
    try {
      const res = await fetch("/api/admin/allowed-emails", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatus(data.error || "Could not add email.");
        return;
      }
      setEmail("");
      setStatus("Added. They can sign in now.");
      await load();
    } finally {
      setBusy(false);
    }
  };

  const remove = async (value) => {
    setBusy(true);
    setStatus("Removing…");
    try {
      const res = await fetch("/api/admin/allowed-emails", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatus(data.error || "Could not remove email.");
        return;
      }
      setStatus("Removed.");
      await load();
    } finally {
      setBusy(false);
    }
  };

  if (forbidden) {
    return (
      <section className="glass-panel" style={{ padding: "32px" }}>
        <h3 style={{ fontSize: "1.4rem", marginBottom: "8px" }}>Sign-in access</h3>
        <p style={{ color: "var(--text-secondary)" }}>{status || "Owner access only."}</p>
      </section>
    );
  }

  return (
    <section className="glass-panel" style={{ padding: "32px" }}>
      <h3 style={{ fontSize: "1.4rem", marginBottom: "6px" }}>Sign-in access</h3>
      <p style={{ color: "var(--text-secondary)", marginBottom: "20px", fontSize: "0.95rem" }}>
        Owner-managed allowlist. Entries added here take effect on the next sign-in — no environment edit or restart. Env entries are bootstrap owners and must be removed on the box.
      </p>

      <form onSubmit={add} style={{ display: "flex", gap: "10px", flexWrap: "wrap", marginBottom: "18px" }}>
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="person@example.com"
          aria-label="Email to allow"
          style={{ flex: "1 1 260px", padding: "10px 12px", borderRadius: "8px", border: "1px solid var(--glass-border)", background: "transparent", color: "var(--text-primary)" }}
        />
        <button type="submit" disabled={busy} className="lm-button" style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <Plus size={16} /> Allow
        </button>
      </form>

      {status && <p role="status" style={{ marginBottom: "12px", color: "var(--text-secondary)" }}>{status}</p>}

      <ul style={{ display: "flex", flexDirection: "column", gap: "8px", listStyle: "none", padding: 0, margin: 0 }}>
        {entries.map((entry) => (
          <li key={entry.email} style={{ display: "flex", alignItems: "center", gap: "10px", padding: "10px 12px", borderRadius: "10px", border: "1px solid var(--glass-border)" }}>
            <ShieldAlert size={16} />
            <span style={{ flex: 1 }}>{entry.email}</span>
            <span style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>{entry.source}</span>
            {entry.source === "database" ? (
              <button type="button" onClick={() => remove(entry.email)} disabled={busy} aria-label={`Remove ${entry.email}`} title={`Remove ${entry.email}`} style={{ background: "transparent", border: "none", color: "var(--text-secondary)", cursor: "pointer" }}>
                <X size={16} />
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
