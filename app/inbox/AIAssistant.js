"use client";

import { useState } from "react";
import { Sparkles, MessageSquare, X } from "../../components/Icons.js";

export default function AIAssistant({ emailContent, onAction }) {
  const [summary, setSummary] = useState(null);
  const [summaryError, setSummaryError] = useState(null);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [replies, setReplies] = useState(null);
  const [repliesError, setRepliesError] = useState(null);
  const [isReplying, setIsReplying] = useState(false);

  const handleSummarize = async () => {
    setSummaryError(null);
    setIsSummarizing(true);
    try {
      const res = await fetch("/api/ai/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emailContent })
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setSummaryError("Could not generate a summary. Please try again.");
      } else {
        setSummary(data.summary || "");
      }
    } catch (e) {
      setSummaryError("Could not generate a summary. Please try again.");
    } finally {
      setIsSummarizing(false);
    }
  };

  const handleSmartReply = async () => {
    setRepliesError(null);
    setIsReplying(true);
    try {
      const res = await fetch("/api/ai/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emailContent })
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setRepliesError("Could not generate replies. Please try again.");
      } else {
        setReplies(data.replies || []);
      }
    } catch (e) {
      setRepliesError("Could not generate replies. Please try again.");
    } finally {
      setIsReplying(false);
    }
  };

  const clearSummary = () => { setSummary(null); setSummaryError(null); };
  const clearReplies = () => { setReplies(null); setRepliesError(null); };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginBottom: '24px' }}>
      {/* AI Controls */}
      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={handleSummarize}
          disabled={isSummarizing}
          aria-busy={isSummarizing}
          style={{
            background: 'var(--glass-bg)',
            border: '1px solid var(--glass-border)',
            padding: '8px 16px',
            borderRadius: 'var(--radius-md)',
            color: 'var(--text-primary)',
            cursor: isSummarizing ? 'default' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            transition: `all var(--motion-base) var(--ease-standard)`,
            opacity: isSummarizing ? 0.7 : 1
          }}
          onMouseOver={(e) => { if (!isSummarizing) { e.currentTarget.style.background = 'var(--accent)'; e.currentTarget.style.color = 'var(--on-accent)'; } }}
          onMouseOut={(e) => { if (!isSummarizing) { e.currentTarget.style.background = 'var(--glass-bg)'; e.currentTarget.style.color = 'var(--text-primary)'; } }}
        >
          <Sparkles size={15} /> {isSummarizing ? 'Summarizing…' : summary ? 'Regenerate summary' : 'Summarize'}
        </button>
        {summary && (
          <button type="button" onClick={clearSummary} aria-label="Clear summary" style={{ background: 'transparent', border: '1px solid var(--glass-border)', padding: '8px 12px', borderRadius: 'var(--radius-md)', color: 'var(--text-secondary)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <X size={14} /> Clear summary
          </button>
        )}

        <button
          type="button"
          onClick={handleSmartReply}
          disabled={isReplying}
          aria-busy={isReplying}
          style={{
            background: 'var(--glass-bg)',
            border: '1px solid var(--glass-border)',
            padding: '8px 16px',
            borderRadius: 'var(--radius-md)',
            color: 'var(--text-primary)',
            cursor: isReplying ? 'default' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            transition: `all var(--motion-base) var(--ease-standard)`,
            opacity: isReplying ? 0.7 : 1
          }}
          onMouseOver={(e) => { if (!isReplying) { e.currentTarget.style.background = 'var(--accent)'; e.currentTarget.style.color = 'var(--on-accent)'; } }}
          onMouseOut={(e) => { if (!isReplying) { e.currentTarget.style.background = 'var(--glass-bg)'; e.currentTarget.style.color = 'var(--text-primary)'; } }}
        >
          <MessageSquare size={15} /> {isReplying ? 'Generating…' : replies ? 'Regenerate replies' : 'Smart Reply'}
        </button>
        {replies && (
          <button type="button" onClick={clearReplies} aria-label="Clear replies" style={{ background: 'transparent', border: '1px solid var(--glass-border)', padding: '8px 12px', borderRadius: 'var(--radius-md)', color: 'var(--text-secondary)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <X size={14} /> Clear replies
          </button>
        )}
      </div>

      {/* Errors are announced as alerts, never shown as AI output */}
      {summaryError && (
        <div role="alert" style={{ background: 'var(--danger-soft)', border: '1px solid var(--danger)', padding: '12px 16px', borderRadius: 'var(--radius-md)', color: 'var(--danger)', fontSize: '0.9rem' }}>
          {summaryError}
        </div>
      )}
      {repliesError && (
        <div role="alert" style={{ background: 'var(--danger-soft)', border: '1px solid var(--danger)', padding: '12px 16px', borderRadius: 'var(--radius-md)', color: 'var(--danger)', fontSize: '0.9rem' }}>
          {repliesError}
        </div>
      )}

      {/* AI Output */}
      {summary && (
        <div role="status" aria-live="polite" style={{
          background: 'var(--glass-bg)',
          border: '1px solid var(--glass-border)',
          padding: '16px',
          borderRadius: 'var(--radius-lg)',
          color: 'var(--text-primary)',
          fontSize: '0.95rem'
        }}>
          <div style={{ fontWeight: '600', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Sparkles size={15} /> AI Summary
          </div>
          <div style={{ whiteSpace: 'pre-wrap', color: 'var(--text-secondary)' }}>{summary}</div>
        </div>
      )}

      {replies && (
        <div role="status" aria-live="polite" style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
          {replies.map((reply, i) => (
            <button
              type="button"
              key={i}
              onClick={() => onAction('reply', reply)}
              style={{
                background: 'var(--accent)',
                border: 'none',
                padding: '8px 16px',
                borderRadius: 'var(--radius-full)',
                color: 'var(--on-accent)',
                cursor: 'pointer',
                fontSize: '0.9rem',
                boxShadow: 'var(--shadow-sm)',
                transition: 'transform var(--motion-fast) var(--ease-standard)'
              }}
              onMouseOver={(e) => e.currentTarget.style.transform = 'translateY(-2px)'}
              onMouseOut={(e) => e.currentTarget.style.transform = 'translateY(0)'}
            >
              {reply}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
