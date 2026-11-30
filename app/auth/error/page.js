"use client";

import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Suspense } from "react";

function ErrorContent() {
  const searchParams = useSearchParams();
  const error = searchParams.get("error");

  let errorMessage = "An unknown error occurred.";
  if (error === "AccessDenied") {
    errorMessage = "You do not have permission to sign in to this application. This workspace is restricted to authorized personnel.";
  } else if (error === "Verification") {
    errorMessage = "The verification link has expired or has already been used.";
  } else if (error === "Configuration") {
    errorMessage = "There is a problem with the server configuration. Please ensure you have triggered a Redeploy in Vercel so the Google Client ID and Secret are loaded.";
  }

  return (
    <div style={{
      width: '100vw',
      minHeight: '100vh',
      backgroundColor: 'var(--bg-color)',
      overflow: 'hidden',
      position: 'relative',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontFamily: 'var(--font-sans)',
      padding: '24px'
    }}>
      {/* Ambient background — danger intent, both themes */}
      <div aria-hidden="true" style={{ position: 'absolute', inset: 0, overflow: 'hidden', zIndex: 0, opacity: 0.8 }}>
        <div className="lm-error-glow-a" style={{ position: 'absolute', top: '-10%', left: '-10%', width: '50vw', height: '50vw', minWidth: '400px', minHeight: '400px', background: 'var(--danger-soft)', filter: 'blur(120px)', borderRadius: '50%' }} />
        <div className="lm-error-glow-b" style={{ position: 'absolute', bottom: '-10%', right: '-10%', width: '40vw', height: '40vw', minWidth: '300px', minHeight: '300px', background: 'var(--danger-soft)', filter: 'blur(100px)', borderRadius: '50%' }} />
      </div>

      {/* Central glass portal */}
      <main role="alert" aria-labelledby="lm-error-title" style={{
        position: 'relative',
        zIndex: 1,
        width: '90%',
        maxWidth: '440px',
        background: 'var(--glass-bg)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        border: '1px solid var(--danger)',
        borderTop: '4px solid var(--danger)',
        borderRadius: 'var(--radius-2xl)',
        padding: '3rem 2.5rem',
        boxShadow: 'var(--shadow-lg)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center'
      }}>

        {/* Logo container */}
        <div style={{
          width: '80px',
          height: '80px',
          background: 'var(--surface-raised)',
          borderRadius: 'var(--radius-xl)',
          border: '1px solid var(--glass-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: '2rem',
          boxShadow: 'var(--shadow-sm)'
        }}>
          <img
            src="/logo-lv.png"
            alt="Linear Ventures"
            style={{ width: '50px', height: '50px', objectFit: 'contain' }}
            onError={(e) => e.target.style.display='none'}
          />
        </div>

        <h1 id="lm-error-title" style={{
          fontSize: '2.2rem',
          fontWeight: '800',
          letterSpacing: '-0.03em',
          marginBottom: '0.75rem',
          color: 'var(--danger)',
          fontFamily: 'var(--font-display)'
        }}>
          Access Denied
        </h1>

        <p style={{
          color: 'var(--text-secondary)',
          fontSize: '1rem',
          lineHeight: '1.6',
          marginBottom: '2.5rem',
          maxWidth: '320px'
        }}>
          {errorMessage}
        </p>

        <Link href="/" style={{
          width: '100%',
          padding: '16px',
          fontSize: '1.05rem',
          borderRadius: 'var(--radius-xl)',
          background: 'var(--text-primary)',
          color: 'var(--on-accent)',
          fontWeight: '600',
          border: '1px solid var(--glass-border)',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          gap: '12px',
          textDecoration: 'none',
          cursor: 'pointer',
          transition: 'all var(--motion-slow) var(--ease-standard)',
        }}
          onMouseOver={(e) => {
            e.currentTarget.style.transform = 'translateY(-2px)';
            e.currentTarget.style.background = 'var(--accent)';
            e.currentTarget.style.color = 'var(--on-accent)';
          }}
          onMouseOut={(e) => {
            e.currentTarget.style.transform = 'translateY(0)';
            e.currentTarget.style.background = 'var(--text-primary)';
            e.currentTarget.style.color = 'var(--on-accent)';
          }}
        >
          ← Return to Login
        </Link>
      </main>
    </div>
  );
}

export default function AuthError() {
  return (
    <Suspense fallback={
      <div role="status" style={{ width: '100vw', height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-color)', color: 'var(--text-secondary)' }}>
        Loading…
      </div>
    }>
      <ErrorContent />
    </Suspense>
  );
}
