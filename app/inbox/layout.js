import { getServerSession } from "next-auth";
import { authOptions } from "../api/auth/[...nextauth]/route";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import SidebarClient from "./SidebarClient";

export const metadata = {
  title: "Linear Mail",
};

function SidebarFallback() {
  return (
    <div role="status" aria-live="polite" className="mobile-drawer" style={{ height: '100%', background: 'var(--bg-surface)', padding: '24px 16px' }}>
      <span className="sr-only">Loading navigation…</span>
      <div aria-hidden="true" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div className="skeleton-box" style={{ height: '24px', width: '60%', marginBottom: '8px' }} />
        <div className="skeleton-box" style={{ height: '36px', width: '100%' }} />
        {[...Array(6)].map((_, i) => (
          <div key={i} className="skeleton-box" style={{ height: '16px', width: `${70 - i * 6}%` }} />
        ))}
      </div>
    </div>
  );
}

function InboxFallback() {
  return (
    <div role="status" aria-live="polite" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', maxWidth: 'var(--list-pane-width)', color: 'var(--text-secondary)' }}>
      Loading inbox…
    </div>
  );
}

export default async function InboxLayout({ children, searchParams }) {
  const session = await getServerSession(authOptions);
  const embed = searchParams?.embed === "1";

  // Embedded mode (`?embed=1`) can use the /api/embed handshake instead of a
  // standalone session; standalone still requires Google OAuth.
  if (!session?.user && !embed) {
    redirect("/");
  }

  return (
    <div className="h-screen flex" style={{ display: 'flex', width: '100vw', height: '100vh', overflow: 'hidden' }}>
      {!embed && (
        <Suspense fallback={<SidebarFallback />}>
          <SidebarClient userEmail={session.user.email} />
        </Suspense>
      )}

      {/* Main Content Area */}
      <main style={{ flex: 1, overflow: 'hidden', position: 'relative' }}>
        <Suspense fallback={<InboxFallback />}>
          {children}
        </Suspense>
      </main>
    </div>
  );
}
