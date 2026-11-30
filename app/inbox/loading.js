export default function Loading() {
  return (
    <div role="status" aria-live="polite" style={{ display: 'flex', height: '100%', width: '100%' }}>
      <span className="sr-only">Loading inbox…</span>

      {/* Skeleton list pane — 450px wide, 72px rows to match InboxClient */}
      <div aria-hidden="true" className="mobile-list-pane" style={{
        width: 'var(--list-pane-width)',
        height: '100%',
        borderRight: '1px solid var(--glass-border)',
        display: 'flex',
        flexDirection: 'column',
        padding: '16px 0',
        background: 'var(--glass-bg)',
      }}>
        <div className="skeleton-box" style={{ height: '36px', width: '70%', margin: '0 16px 12px' }} />
        {[...Array(6)].map((_, i) => (
          <div key={i} className="lm-skeleton-row" style={{ padding: '0 16px' }}>
            <div className="skeleton-box" style={{ width: '16px', height: '16px', borderRadius: '4px', flexShrink: 0 }} />
            <div className="skeleton-box" style={{ width: '16px', height: '16px', borderRadius: '50%', flexShrink: 0 }} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: 1, minWidth: 0 }}>
              <div className="skeleton-box" style={{ height: '12px', width: '45%' }} />
              <div className="skeleton-box" style={{ height: '12px', width: '85%' }} />
              <div className="skeleton-box" style={{ height: '10px', width: '60%', opacity: 0.6 }} />
            </div>
          </div>
        ))}
      </div>

      {/* Skeleton reading pane */}
      <div aria-hidden="true" style={{ flex: 1, height: '100%', padding: '24px 32px', background: 'var(--glass-bg)' }}>
        <div className="skeleton-box" style={{ height: '16px', width: '25%', marginBottom: '24px' }} />
        <div className="skeleton-box" style={{ height: '26px', width: '60%', marginBottom: '12px' }} />
        <div className="skeleton-box" style={{ height: '14px', width: '40%', marginBottom: '24px' }} />
        <div style={{ maxWidth: '780px' }}>
          <div className="skeleton-box" style={{ height: '400px', width: '100%', background: 'var(--bg-surface)' }} />
        </div>
      </div>
    </div>
  );
}
