export const metadata = {
  title: "Privacy Policy — Linear Mail",
};

export default function PrivacyPage() {
  return (
    <div style={{ maxWidth: '720px', margin: '0 auto', padding: '64px 32px', fontFamily: 'var(--font-sans)', lineHeight: '1.7', color: 'var(--text-primary)' }}>
      <h1 style={{ fontSize: '2rem', fontWeight: 700, marginBottom: '8px' }}>Privacy Policy</h1>
      <p style={{ color: 'var(--text-secondary)', marginBottom: '40px' }}>Last updated: December 2026</p>

      <section style={{ marginBottom: '32px' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '12px' }}>What is Linear Mail?</h2>
        <p>Linear Mail is an email client operated by Linear Ventures that connects to your Google Gmail account. It lets you read, send, organise, and search your email, and optionally uses Google Gemini AI to summarise emails and suggest replies.</p>
      </section>

      <section style={{ marginBottom: '32px' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '12px' }}>What data we access</h2>
        <p>When you sign in with Google, Linear Mail requests only these OAuth scopes:</p>
        <ul style={{ paddingLeft: '24px', marginTop: '8px' }}>
          <li><code>openid</code>, <code>userinfo.email</code>, and <code>userinfo.profile</code> — to identify your account (name, email address, profile picture)</li>
          <li><code>https://www.googleapis.com/auth/gmail.modify</code> — to read, compose, send, label, archive, and trash messages in your Gmail inbox at your explicit request</li>
        </ul>
      </section>

      <section style={{ marginBottom: '32px' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '12px' }}>How we use your data</h2>
        <ul style={{ paddingLeft: '24px' }}>
          <li>Your OAuth tokens are stored in our tenant-isolated PostgreSQL database solely to authenticate API requests to Gmail on your behalf.</li>
          <li>Gmail message content is fetched in real time and displayed to you — we do not store your Gmail inbox messages on our servers.</li>
          <li>We store minimal metadata (subject, recipient, sent timestamp) only for optional read-receipt tracking and for local SMTP Sent records when you send via a configured SMTP credential.</li>
          <li>Your email signature, organisation rules, and optional third-party SMTP credentials (encrypted with AES-256-GCM) are stored to apply your preferences across sessions.</li>
          <li>If you explicitly click AI Summarise, Smart Reply, or AI Rewrite, the selected text is sent to the Google Gemini API. No email content is retained for AI training.</li>
        </ul>
      </section>

      <section style={{ marginBottom: '32px' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '12px' }}>Data sharing</h2>
        <p>We do not sell, rent, or share your personal data or email content with any third party, except:</p>
        <ul style={{ paddingLeft: '24px', marginTop: '8px' }}>
          <li><strong>Google Gmail API</strong> — to read, organise, and send your email</li>
          <li><strong>Google Gemini API</strong> — only when you explicitly invoke an AI feature</li>
          <li><strong>Your configured SMTP relay</strong> — only when you explicitly configure and send through a custom SMTP credential</li>
        </ul>
      </section>

      <section style={{ marginBottom: '32px' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '12px' }}>Data retention and deletion</h2>
        <p>You can disconnect your account at any time inside Settings or by revoking Linear Mail&apos;s access from your <a href="https://myaccount.google.com/permissions" style={{ color: 'var(--accent)' }}>Google account permissions page</a>. Removing an account deletes its stored OAuth tokens. Any metadata associated with your account is deleted on request — email us to request deletion.</p>
      </section>

      <section style={{ marginBottom: '32px' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '12px' }}>Security</h2>
        <p>Data in our PostgreSQL database is protected by fail-closed, per-user and per-tenant Row Level Security (RLS). Third-party SMTP secrets are encrypted at rest with AES-256-GCM. All traffic uses HTTPS/TLS, and we never see or store your Google password.</p>
      </section>

      <section style={{ marginBottom: '32px' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '12px' }}>Google API Limited Use disclosure</h2>
        <p>Linear Mail&apos;s use and transfer of information received from Google APIs to any other app adheres to the <a href="https://developers.google.com/terms/api-services-user-data-policy" style={{ color: 'var(--accent)' }}>Google API Services User Data Policy</a>, including the Limited Use requirements.</p>
      </section>

      <section style={{ marginBottom: '32px' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '12px' }}>Contact</h2>
        <p>Questions about this policy? Email <a href="mailto:support@linearventures.in" style={{ color: 'var(--accent)' }}>support@linearventures.in</a>.</p>
      </section>

      <p style={{ marginTop: '48px', fontSize: '0.85rem', color: 'var(--text-muted)' }}>Linear Mail is operated by Linear Ventures, India.</p>
    </div>
  );
}
