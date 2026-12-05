"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ClipboardList,
  Sparkles,
  CheckCheck,
  CalendarClock,
  MailOpen,
  ArrowRight,
} from "../../components/Icons.js";

const FEATURES = [
  {
    Icon: ClipboardList,
    title: "Auto-organise your inbox",
    desc: "Choose categories like Finance, Newsletters, or Orders — Linear Mail labels and archives them across your entire history."
  },
  {
    Icon: Sparkles,
    title: "AI that actually helps",
    desc: "Summarise any email in one click, get smart reply suggestions, or rewrite your drafts with the AI toolbar."
  },
  {
    Icon: CheckCheck,
    title: "Know when your email is read",
    desc: "Every email you send gets a read receipt. See double-ticks and exact open times right in your Sent folder."
  },
  {
    Icon: CalendarClock,
    title: "Send later & snooze",
    desc: "Schedule emails for the right moment, or snooze anything to reappear tomorrow morning or next week."
  },
];

export default function OnboardingModal() {
  // Deterministic on the server; apply the stored flag after hydration so the
  // first client render matches the server HTML (React error #418).
  const [show, setShow] = useState(false);
  useEffect(() => {
    queueMicrotask(() => setShow(!localStorage.getItem("lm_onboarded")));
  }, []);
  const router = useRouter();
  const searchParams = useSearchParams();
  const dialogRef = useRef(null);

  const dismiss = useCallback(() => {
    localStorage.setItem("lm_onboarded", "1");
    setShow(false);
  }, []);

  const goToSettings = useCallback(() => {
    localStorage.setItem("lm_onboarded", "1");
    setShow(false);
    const accountId = searchParams.get("account") || "";
    router.push(`/settings?account=${accountId}`);
  }, [router, searchParams]);

  useEffect(() => {
    if (!show) return;
    const previouslyFocused = document.activeElement;
    const focusable = () => dialogRef.current
      ? Array.from(dialogRef.current.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'))
      : [];
    focusable()[0]?.focus();

    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        dismiss();
      } else if (e.key === "Tab") {
        const items = focusable();
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
    };
  }, [show, dismiss]);

  if (!show) return null;

  return (
    <div role="presentation" style={{
      position: "fixed", inset: 0, zIndex: 'var(--z-modal)',
      background: "var(--glass-bg)", backdropFilter: "blur(6px)",
      display: "flex", alignItems: "center", justifyContent: "center",
      padding: "24px",
      // The dialog is taller than short viewports (and than the embed frame):
      // the overlay itself must scroll, or touch/wheel users strand on the
      // cut-off actions with no way to reach them (owner report 2026-12-05).
      overflowY: "auto", overscrollBehavior: "contain"
    }}>
      <div
        ref={dialogRef}
        className="pop-in"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lm-onboarding-title"
        aria-describedby="lm-onboarding-desc"
        style={{
          background: "var(--bg-surface)",
          border: "1px solid var(--glass-border)",
          borderRadius: "var(--radius-2xl)",
          boxShadow: "var(--shadow-lg)",
          maxWidth: "520px", width: "100%",
          // margin auto centers when space allows and lets the overlay
          // scroll the dialog into view when it doesn't.
          margin: "auto",
          padding: "40px",
          display: "flex", flexDirection: "column", gap: "28px"
        }}
      >
        {/* Header */}
        <div style={{ textAlign: "center" }}>
          <div aria-hidden="true" style={{ width: "56px", height: "56px", margin: "0 auto 12px", display: "flex", alignItems: "center", justifyContent: "center", borderRadius: "var(--radius-full)", background: "var(--accent-soft)", color: "var(--accent)" }}>
            <MailOpen size={30} />
          </div>
          <h2 id="lm-onboarding-title" style={{ fontSize: "1.6rem", fontWeight: 700, margin: 0, marginBottom: "8px" }}>
            Welcome to Linear Mail
          </h2>
          <p id="lm-onboarding-desc" style={{ color: "var(--text-secondary)", margin: 0, fontSize: "0.95rem" }}>
            A smarter Gmail client for people who get too many emails.
            Here&apos;s what makes it different:
          </p>
        </div>

        {/* Features */}
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          {FEATURES.map(({ Icon, title, desc }) => (
            <div key={title} style={{ display: "flex", gap: "16px", alignItems: "flex-start" }}>
              <span aria-hidden="true" style={{
                lineHeight: 1,
                width: "40px", height: "40px", flexShrink: 0,
                display: "flex", alignItems: "center", justifyContent: "center",
                background: "var(--accent-soft)", color: "var(--accent)", borderRadius: "var(--radius-lg)"
              }}>
                <Icon size={20} />
              </span>
              <div>
                <div style={{ fontWeight: 600, fontSize: "0.95rem", marginBottom: "3px" }}>{title}</div>
                <div style={{ fontSize: "0.85rem", color: "var(--text-secondary)", lineHeight: "1.5" }}>{desc}</div>
              </div>
            </div>
          ))}
        </div>

        {/* Actions */}
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          <button
            type="button"
            onClick={goToSettings}
            className="btn-primary"
            style={{ width: "100%", padding: "14px", fontSize: "1rem" }}
          >
            Set up my categories <ArrowRight size={16} />
          </button>
          <button
            type="button"
            onClick={dismiss}
            style={{
              width: "100%", padding: "12px",
              background: "transparent", border: "1px solid var(--glass-border)",
              borderRadius: "var(--radius-lg)", color: "var(--text-secondary)",
              cursor: "pointer", fontSize: "0.9rem"
            }}
          >
            I&apos;ll explore on my own
          </button>
        </div>

        <p style={{ textAlign: "center", margin: 0, fontSize: "0.78rem", color: "var(--text-muted)" }}>
          By using Linear Mail you agree to our{" "}
          <a href="/privacy" target="_blank" rel="noopener noreferrer" style={{ color: "var(--accent)" }}>Privacy Policy</a>.
        </p>
      </div>
    </div>
  );
}
