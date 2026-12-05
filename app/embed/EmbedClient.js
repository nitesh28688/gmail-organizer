"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import InboxClient from "../inbox/InboxClient";
import SidebarClient from "../inbox/SidebarClient";
import { EMBED_PARENT_ORIGINS, isAllowedParentOrigin } from "../../lib/embed-origins.mjs";

export default function EmbedClient() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const sessionTokenRef = useRef(null);
  const parentOriginRef = useRef(null);

  // Gmail-connect popup opener, handed to InboxClient. Called synchronously
  // from the connect button's click (before the async start POST) so popup
  // blockers see a direct user gesture: a blank popup is opened here and
  // InboxClient navigates it to the Google URL once the link state is minted.
  // Returns null when the popup was blocked; InboxClient then falls back to
  // navigating this frame to the connect URL.
  const openConnectPopup = () => window.open("", "lm-connect-gmail", "popup,width=560,height=640");

  useEffect(() => {
    if (typeof window === "undefined") return;

    const selfOrigin = window.location.origin;
    const parentWindow = window.parent !== window ? window.parent : null;
    const originalFetch = window.fetch.bind(window);

    // Patch same-origin API calls to carry the scoped embed session header.
    window.fetch = (input, init = {}) => {
      try {
        const url = typeof input === "string" ? input : input.url;
        const target = new URL(url, selfOrigin);
        if (target.origin === selfOrigin && sessionTokenRef.current) {
          const headers = new Headers(init.headers || (typeof input !== "string" && input.headers) || {});
          headers.set("x-lm-embed-session", sessionTokenRef.current);
          init = { ...init, headers };
        }
      } catch {}
      return originalFetch(input, init);
    };

    const post = (msg) => {
      const target = parentOriginRef.current;
      if (parentWindow && target) parentWindow.postMessage({ source: "linear-mail", ...msg }, target);
    };

    const sendHeight = () => {
      const h = document.documentElement.scrollHeight || document.body.scrollHeight || 0;
      post({ type: "height", height: h });
    };

    const onMessage = async (event) => {
      // Validate origin against an explicit allowlist; never trust event.data blindly.
      if (!isAllowedParentOrigin(event.origin)) return;
      const data = event.data || {};
      if (data.target && data.target !== "linear-mail") return;

      if (data.type === "theme") {
        document.body.classList.toggle("light-mode", data.theme === "light");
        return;
      }
      if (data.type === "close") { post({ type: "navigation", action: "close" }); return; }

      if (data.type === "token") {
        const token = typeof data.token === "string" ? data.token : null;
        if (!token) { setError("Missing embed token"); return; }
        try {
          parentOriginRef.current = event.origin;
          const res = await originalFetch(`${selfOrigin}/api/embed/handshake`, {
            method: "POST",
            // `Origin` is a forbidden header — browsers ignore any attempt to
            // set it and send this frame's own origin instead, which the
            // route's allowlist then rejects. The parent origin travels in a
            // custom header the route validates (lib/embed-origins.mjs).
            headers: { "Content-Type": "application/json", "x-lm-embed-parent-origin": event.origin },
            body: JSON.stringify({ token }),
          });
          if (!res.ok) throw new Error(`handshake ${res.status}`);
          const out = await res.json();
          sessionTokenRef.current = out.sessionToken;
          setError("");
          setReady(true);
          post({ type: "ready" });
          sendHeight();
        } catch (e) {
          setError("Embed handshake failed");
          post({ type: "error", message: "Embed handshake failed" });
        }
      }
    };

    // Gmail-connect popup completion: the callback page (this origin) posts
    // { source: "linear-mail", type: "connected" } to its opener — this frame.
    // Distinct from the parent contract above: the sender origin is SELF, not
    // an allowlisted Console parent, and event.source must be our own opener
    // popup. On a valid message, reload the frame: the handshake re-runs and
    // /api/gmail/accounts now returns the freshly linked Google account.
    const onConnected = (event) => {
      if (event.origin !== selfOrigin) return;
      if (window.opener && event.source !== window.opener) return;
      const data = event.data || {};
      if (data.source !== "linear-mail" || data.type !== "connected") return;
      window.location.reload();
    };

    window.addEventListener("message", onMessage);
    window.addEventListener("message", onConnected);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(sendHeight) : null;
    ro?.observe(document.documentElement);

    // Tell the parent we're ready to receive a token (origin-validated parent only).
    if (parentWindow) {
      for (const origin of EMBED_PARENT_ORIGINS) parentWindow.postMessage({ source: "linear-mail", type: "ready" }, origin);
    }

    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("message", onConnected);
      ro?.disconnect();
      window.fetch = originalFetch;
    };
  }, []);

  if (error) return <div role="alert" style={{ padding: "16px", color: "var(--danger)" }}>{error}</div>;
  if (!ready) return <div style={{ padding: "16px", color: "var(--text-secondary)" }}>Loading mail…</div>;
  return (
    // dvh (not vh) so mobile browser chrome collapsing doesn't strand the
    // bottom of the app; overscroll containment keeps a swipe at a pane
    // boundary from chaining into the embedding Console page.
    // Same composition as the standalone inbox layout (app/inbox/layout.js):
    // SidebarClient + main, so spaces/accounts/drawer navigation exists inside
    // the iframe. Both clients mount only after the handshake (ready), so the
    // sidebar's fetches carry the embed session header from the first request.
    // Navigation stays on this /embed path: SidebarClient builds its
    // space/account URLs from the current pathname, and InboxClient reads
    // ?space=/?account= from useSearchParams exactly as standalone.
    <div data-embed="1" style={{ height: "100dvh", width: "100%", overflow: "hidden", overscrollBehavior: "contain", display: "flex" }}>
      <Suspense fallback={
        <div role="status" aria-live="polite" className="mobile-drawer" style={{ height: "100%", background: "var(--bg-surface)", padding: "24px 16px" }}>
          <span className="sr-only">Loading navigation…</span>
          <div aria-hidden="true" style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
            <div className="skeleton-box" style={{ height: "24px", width: "60%", marginBottom: "8px" }} />
            <div className="skeleton-box" style={{ height: "36px", width: "100%" }} />
            {[...Array(6)].map((_, i) => (
              <div key={i} className="skeleton-box" style={{ height: "16px", width: `${70 - i * 6}%` }} />
            ))}
          </div>
        </div>
      }>
        <SidebarClient embedMode />
      </Suspense>
      <main style={{ flex: 1, minWidth: 0, overflow: "hidden", position: "relative" }}>
        <InboxClient openConnectPopup={openConnectPopup} />
      </main>
    </div>
  );
}
