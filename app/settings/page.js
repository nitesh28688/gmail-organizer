import { getServerSession } from "next-auth";
import { authOptions } from "../api/auth/[...nextauth]/route";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import SettingsButtons from "./SettingsButtons";

export default async function SettingsPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) redirect("/");

  return (
    <div style={{ padding: '24px' }}>
      <Suspense fallback={<div role="status" style={{ color: 'var(--text-secondary)' }}>Loading settings…</div>}>
        <SettingsButtons />
      </Suspense>
    </div>
  );
}