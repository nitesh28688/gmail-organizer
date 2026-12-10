export const metadata = {
  title: "Terms of Service — Linear Mail",
};

export default function TermsPage() {
  return (
    <div style={{ maxWidth: '720px', margin: '0 auto', padding: '64px 32px', fontFamily: 'var(--font-sans)', lineHeight: '1.7', color: 'var(--text-primary)' }}>
      <h1 style={{ fontSize: '2rem', fontWeight: 700, marginBottom: '8px' }}>Terms of Service</h1>
      <p style={{ color: 'var(--text-secondary)', marginBottom: '40px' }}>Last updated: December 2026</p>

      <section style={{ marginBottom: '32px' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '12px' }}>1. Acceptance of Terms</h2>
        <p>By accessing or using Linear Mail (<code>https://mail.linearventures.in</code>), operated by Linear Ventures, you agree to these Terms of Service and our Privacy Policy.</p>
      </section>

      <section style={{ marginBottom: '32px' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '12px' }}>2. Permitted Use</h2>
        <p>Linear Mail is provided for authorised users and Linear Ventures tenants to manage Gmail mailboxes, organise threads with rules, schedule messages, and send via verified Gmail or user-configured SMTP identities. You are responsible for all messages sent from your accounts and for complying with applicable anti-spam and email regulations.</p>
      </section>

      <section style={{ marginBottom: '32px' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '12px' }}>3. Google Account Integration</h2>
        <p>Linear Mail connects to Google APIs using OAuth 2.0 scopes you explicitly grant (<code>openid</code>, <code>userinfo.email</code>, <code>userinfo.profile</code>, and <code>gmail.modify</code>). You may revoke access at any time in your Google Account settings or inside Linear Mail Settings.</p>
      </section>

      <section style={{ marginBottom: '32px' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '12px' }}>4. Service Availability</h2>
        <p>Linear Mail is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis without warranties of uninterrupted availability. We may modify or discontinue features as third-party APIs (including Google Gmail API policies) evolve.</p>
      </section>

      <section style={{ marginBottom: '32px' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 600, marginBottom: '12px' }}>5. Contact</h2>
        <p>Questions about these terms? Email <a href="mailto:support@linearventures.in" style={{ color: 'var(--accent)' }}>support@linearventures.in</a>.</p>
      </section>

      <p style={{ marginTop: '48px', fontSize: '0.85rem', color: 'var(--text-muted)' }}>Linear Mail is operated by Linear Ventures, India.</p>
    </div>
  );
}
