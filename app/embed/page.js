import { Suspense } from "react";
import EmbedClient from "./EmbedClient";

// Embedded mode for Linear Console. No standalone session requirement here;
// auth is the short-lived embed token delivered via postMessage -> handshake.
export const metadata = { title: "Linear Mail" };
export const dynamic = "force-dynamic";

export default function EmbedPage() {
  return (
    <Suspense fallback={<div style={{ padding: "16px", color: "var(--text-secondary)" }}>Loading mail…</div>}>
      <EmbedClient />
    </Suspense>
  );
}
