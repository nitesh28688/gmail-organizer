"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

// Thin top progress bar that gives immediate feedback on any in-app navigation,
// so clicks on links/buttons don't feel stuck (prevents double-clicks).
export default function NavigationProgress() {
  const pathname = usePathname();
  const [active, setActive] = useState(false);

  useEffect(() => {
    const onClick = (e) => {
      const a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
      if (!a) return;
      const href = a.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("http")) return;
      if (a.target === "_blank") return;
      setActive(true);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  useEffect(() => {
    // Clear once the route has changed (deferred to avoid synchronous setState in effect).
    const t = setTimeout(() => setActive(false), 0);
    return () => clearTimeout(t);
  }, [pathname]);

  // Safety: never stay stuck longer than 4s.
  useEffect(() => {
    if (!active) return;
    const t = setTimeout(() => setActive(false), 4000);
    return () => clearTimeout(t);
  }, [active]);

  if (!active) return null;
  return (
    <div
      aria-hidden="true"
      style={{
        position: "fixed", top: 0, left: 0, right: 0, height: "3px",
        zIndex: 9999, pointerEvents: "none",
        background: "linear-gradient(90deg, var(--accent), var(--accent-glow))",
        animation: "lm-nav-progress 1.2s ease-in-out infinite",
      }}
    />
  );
}