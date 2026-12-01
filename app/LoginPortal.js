"use client";

import { signIn } from "next-auth/react";
import { useState } from "react";
import Link from "next/link";
import {
  ClipboardList,
  Sparkles,
  CheckCheck,
  CalendarClock,
  Smartphone,
  Lock,
  ArrowRight,
  BrandMark,
} from "../components/Icons.js";

const FEATURES = [
  {
    Icon: ClipboardList,
    title: "Auto-organise your inbox",
    desc: "Choose from 10 preset categories — Finance, Newsletters, Orders, Social and more. Linear Mail labels and archives them across your entire email history in minutes."
  },
  {
    Icon: Sparkles,
    title: "AI that actually reads your email",
    desc: "Summarise any thread in one click. Get smart reply suggestions. Rewrite your drafts with an inline AI toolbar. Powered by Google Gemini."
  },
  {
    Icon: CheckCheck,
    title: "Know when your email is read",
    desc: "Every email you send gets a silent read receipt. See double-ticks and exact open timestamps right in your Sent folder — no extensions required."
  },
  {
    Icon: CalendarClock,
    title: "Send later & snooze anything",
    desc: "Schedule emails to send at the right moment. Snooze threads to reappear tomorrow morning, later today, or next week — then forget about them."
  },
  {
    Icon: Smartphone,
    title: "Works on every device",
    desc: "A fully responsive interface built for desktop and mobile. Swipe to go back, tap-friendly action buttons, and a collapsible sidebar that stays out of your way."
  },
  {
    Icon: Lock,
    title: "Your email stays yours",
    desc: "Linear Mail never stores your email content. Everything is fetched from Gmail in real time and displayed directly to you — nothing sits on our servers."
  },
];

export default function LoginPortal() {
  const [loading, setLoading] = useState(false);

  const handleLogin = () => {
    setLoading(true);
    signIn("google");
  };

  return (
    <div style={{
      minHeight: '100vh',
      background: 'var(--bg-color)',
      color: 'var(--text-primary)',
      fontFamily: 'var(--font-sans)',
      overflowX: 'hidden',
    }}>
      {/* Ambient background */}
      <div aria-hidden="true" style={{ position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 0 }}>
        <div style={{ position: 'absolute', top: '-20%', left: '-10%', width: '50vw', height: '50vw', background: 'var(--accent-glow)', filter: 'blur(120px)', borderRadius: '50%' }} />
        <div style={{ position: 'absolute', bottom: '-10%', right: '-10%', width: '40vw', height: '40vw', background: 'var(--success-soft)', filter: 'blur(100px)', borderRadius: '50%' }} />
      </div>

      {/* Nav */}
      <nav aria-label="Main" style={{
        position: 'sticky', top: 0, zIndex: 'var(--z-sticky)',
        borderBottom: '1px solid var(--glass-border)',
        background: 'var(--glass-bg)', backdropFilter: 'blur(16px)',
        padding: '0 48px', height: '64px',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <BrandMark size={28} />
          <span style={{ fontWeight: 700, fontSize: '1.1rem', letterSpacing: '-0.02em', fontFamily: 'var(--font-display)' }}>Linear Mail</span>
        </div>
        <button
          type="button"
          onClick={handleLogin}
          disabled={loading}
          aria-busy={loading}
          style={{
            padding: '8px 20px', borderRadius: 'var(--radius-lg)',
            background: 'var(--text-primary)',
            border: '1px solid var(--glass-border)',
            color: 'var(--on-accent)', fontWeight: 600, fontSize: '0.9rem',
            cursor: 'pointer', transition: `all var(--motion-base) var(--ease-standard)`
          }}
          onMouseOver={e => { if (!loading) { e.currentTarget.style.background = 'var(--accent)'; e.currentTarget.style.color = 'var(--on-accent)'; } }}
          onMouseOut={e => { e.currentTarget.style.background = 'var(--text-primary)'; e.currentTarget.style.color = 'var(--on-accent)'; }}
        >
          {loading ? 'Signing in…' : 'Sign in'}
        </button>
      </nav>

      {/* Hero */}
      <section style={{
        position: 'relative', zIndex: 1,
        maxWidth: '760px', margin: '0 auto',
        padding: '100px 32px 80px',
        textAlign: 'center',
      }}>
        <div style={{
          display: 'inline-block', marginBottom: '24px',
          padding: '5px 14px', borderRadius: 'var(--radius-full)',
          background: 'var(--accent-soft)',
          border: '1px solid var(--accent-border)',
          fontSize: '0.82rem', fontWeight: 600,
          color: 'var(--accent)', letterSpacing: '0.04em',
          textTransform: 'uppercase'
        }}>
          By Linear Ventures
        </div>

        <h1 style={{
          fontSize: 'clamp(2.4rem, 6vw, 4rem)',
          fontWeight: 800, letterSpacing: '-0.04em',
          lineHeight: 1.1, marginBottom: '24px',
          background: 'linear-gradient(135deg, var(--text-primary) 60%, var(--accent))',
          WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
        }}>
          Linear Mail
        </h1>

        <p style={{
          fontSize: 'clamp(1rem, 2.5vw, 1.25rem)',
          color: 'var(--text-secondary)', lineHeight: 1.7,
          marginBottom: '48px', maxWidth: '540px', margin: '0 auto 48px',
        }}>
          A smarter Gmail client. Organise your inbox with AI-powered rules, track email opens, schedule sends, and actually get to inbox zero.
        </p>

        <button
          type="button"
          onClick={handleLogin}
          disabled={loading}
          aria-busy={loading}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: '12px',
            padding: '16px 36px', borderRadius: 'var(--radius-xl)',
            background: 'var(--text-primary)',
            color: 'var(--on-accent)', fontWeight: 700, fontSize: '1.05rem',
            border: 'none', cursor: loading ? 'default' : 'pointer',
            transition: `all var(--motion-base) var(--ease-standard)`,
            boxShadow: 'var(--shadow-md)',
            opacity: loading ? 0.7 : 1,
          }}
          onMouseOver={e => { if (!loading) e.currentTarget.style.transform = 'translateY(-2px)' }}
          onMouseOut={e => e.currentTarget.style.transform = 'translateY(0)'}
        >
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none">
            <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
            <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
            <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
            <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
          </svg>
          {loading ? 'Signing in…' : 'Continue with Google'}
        </button>

        <p style={{ marginTop: '16px', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
          Free to use · No credit card required
        </p>
      </section>

      {/* Features */}
      <section style={{
        position: 'relative', zIndex: 1,
        maxWidth: '1100px', margin: '0 auto',
        padding: '40px 32px 100px',
      }}>
        <h2 style={{
          textAlign: 'center', fontSize: '1.6rem', fontWeight: 700,
          letterSpacing: '-0.02em', marginBottom: '48px', color: 'var(--text-primary)',
        }}>
          Everything your inbox is missing
        </h2>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
          gap: '20px',
        }}>
          {FEATURES.map(({ Icon, title, desc }) => (
            <div key={title} style={{
              padding: '28px',
              background: 'var(--glass-bg)',
              border: '1px solid var(--glass-border)',
              borderRadius: 'var(--radius-xl)',
              transition: `border-color var(--motion-base) var(--ease-standard)`,
            }}
              onMouseOver={e => e.currentTarget.style.borderColor = 'var(--accent-border)'}
              onMouseOut={e => e.currentTarget.style.borderColor = 'var(--glass-border)'}
            >
              <div aria-hidden="true" style={{ width: '44px', height: '44px', marginBottom: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 'var(--radius-lg)', background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                <Icon size={22} />
              </div>
              <h3 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: '10px', color: 'var(--text-primary)' }}>
                {title}
              </h3>
              <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.6, margin: 0 }}>
                {desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Bottom CTA */}
      <section style={{
        position: 'relative', zIndex: 1,
        textAlign: 'center', padding: '0 32px 100px',
      }}>
        <div style={{
          display: 'inline-block', padding: '48px 64px',
          background: 'var(--accent-soft)',
          border: '1px solid var(--accent-border)',
          borderRadius: 'var(--radius-2xl)',
        }}>
          <h2 style={{ fontSize: '1.8rem', fontWeight: 700, marginBottom: '12px', letterSpacing: '-0.02em' }}>
            Ready to take back your inbox?
          </h2>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '32px', fontSize: '1rem' }}>
            Sign in with Google in seconds. Works with any Gmail account.
          </p>
          <button
            type="button"
            onClick={handleLogin}
            disabled={loading}
            aria-busy={loading}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: '12px',
              padding: '14px 32px', borderRadius: 'var(--radius-lg)',
              background: 'var(--accent)', color: 'var(--on-accent)',
              fontWeight: 700, fontSize: '1rem',
              border: 'none', cursor: 'pointer', transition: 'all var(--motion-base) var(--ease-standard)',
            }}
            onMouseOver={e => e.currentTarget.style.background = 'var(--accent-hover)'}
            onMouseOut={e => e.currentTarget.style.background = 'var(--accent)'}
          >
            Get started free <ArrowRight size={16} />
          </button>
        </div>
      </section>

      {/* Footer */}
      <footer style={{
        position: 'relative', zIndex: 1,
        borderTop: '1px solid var(--glass-border)',
        padding: '24px 48px',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        flexWrap: 'wrap', gap: '12px',
        fontSize: '0.85rem', color: 'var(--text-muted)',
      }}>
        <span>© 2026 Linear Ventures. All rights reserved.</span>
        <div style={{ display: 'flex', gap: '24px' }}>
          <Link href="/privacy" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}
            onMouseOver={e => e.currentTarget.style.color = 'var(--text-primary)'}
            onMouseOut={e => e.currentTarget.style.color = 'var(--text-muted)'}
          >
            Privacy Policy
          </Link>
          <Link href="/terms" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}
            onMouseOver={e => e.currentTarget.style.color = 'var(--text-primary)'}
            onMouseOut={e => e.currentTarget.style.color = 'var(--text-muted)'}
          >
            Terms of Service
          </Link>
        </div>
      </footer>
    </div>
  );
}
