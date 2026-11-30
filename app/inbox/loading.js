export default function Loading() {
  return (
    <div role="status" aria-live="polite" style={{ display: 'flex', height: '100%', width: '100%' }}>
      <span className="sr-only">Loading inbox…</span>

      {/* Skeleton email list pane — same 450px width as InboxClient */}
      <div aria-hidden="true" className="mobile-list-pane" style={{
        width: 'var(--list-pane-width)',
        height: '100%',
        borderRight: '1px solid var(--glass-border)',
        display: 'flex',
        flexDirection: 'column',
        padding: '24px'
      }}>
        <div className="skeleton-box" style={{ height: '30px', width: '50%', marginBottom: '24px' }} />
        {[...Array(6)].map((_, i) => (
          <div key={i} style={{ display: 'flex', gap: '12px', marginBottom: '24px' }}>
            <div className="skeleton-box" style={{ width: '16px', height: '16px', borderRadius: '4px', flexShrink: 0 }} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', flex: 1 }}>
              <div className="skeleton-box" style={{ height: '16px', width: '40%' }} />
              <div className="skeleton-box" style={{ height: '14px', width: '80%' }} />
              <div className="skeleton-box" style={{ height: '12px', width: '60%', opacity: 0.6 }} />
            </div>
          </div>
        ))}
      </div>

      {/* Skeleton reading pane */}
      <div aria-hidden="true" style={{ flex: 1, height: '100%', padding: '40px', background: 'var(--glass-bg)' }}>
        <div className="skeleton-box" style={{ height: '40px', width: '60%', marginBottom: '32px' }} />
        <div className="skeleton-box" style={{ height: '20px', width: '30%', marginBottom: '16px' }} />
        <div className="skeleton-box" style={{ height: '20px', width: '20%', marginBottom: '40px' }} />
        <div className="skeleton-box" style={{ height: '400px', width: '100%' }} />
      </div>
    </div>
  );
}
