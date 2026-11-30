import { getServerSession } from "next-auth";
import { authOptions } from "../api/auth/[...nextauth]/route";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Suspense } from "react";
import SettingsButtons from "./SettingsButtons";
import { ChevronLeft, Tag } from "../../components/Icons.js";

export default async function SettingsPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/");

  return (
    <div className="settings-shell">
      {/* Sidebar — stacks above content at ≤768px (see globals.css) */}
      <aside aria-label="Settings navigation" className="settings-sidebar glass-panel">
        <h2 style={{ fontSize: '1.2rem', fontWeight: '700', marginBottom: '24px', padding: '0 12px' }}>Settings</h2>
        <nav aria-label="Settings" style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <Link href="/inbox" style={{ padding: '10px 12px', color: 'var(--text-secondary)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <ChevronLeft size={15} /> Back to Inbox
          </Link>
          <a href="#labels-and-tags" style={{ padding: '10px 12px', color: 'var(--text-secondary)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <Tag size={15} /> Labels &amp; tags
          </a>
        </nav>
      </aside>

      {/* Main Content */}
      <main className="settings-main">
        <h1 style={{ fontSize: '2.5rem', marginBottom: '32px', fontFamily: 'var(--font-display)' }}>Rules, labels &amp; audit</h1>
        <Suspense fallback={<div role="status" style={{ color: 'var(--text-secondary)' }}>Loading settings…</div>}>
          <SettingsButtons />
        </Suspense>
      </main>
    </div>
  );
}
