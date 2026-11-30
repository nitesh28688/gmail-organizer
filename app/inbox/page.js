import { Suspense } from "react";
import InboxClient from "./InboxClient";

export default function InboxPage() {
  return (
    <Suspense fallback={
      <div role="status" aria-live="polite" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', maxWidth: 'var(--list-pane-width)', color: 'var(--text-secondary)' }}>
        Loading inbox…
      </div>
    }>
      <InboxClient />
    </Suspense>
  );
}
