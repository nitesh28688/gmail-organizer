"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import Link from "@tiptap/extension-link";
import {
  X,
  Minimize2,
  Maximize2,
  Link2,
  Paperclip,
  Sparkles,
  Trash2,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Send,
} from "../../components/Icons.js";

const ToolbarBtn = ({ onClick, active, title, children }) => (
  <button
    type="button"
    title={title}
    aria-label={title}
    aria-pressed={!!active}
    onMouseDown={(e) => { e.preventDefault(); onClick(); }}
    style={{
      background: active ? "var(--accent)" : "transparent",
      color: active ? "var(--on-accent)" : "var(--text-primary)",
      border: "1px solid var(--glass-border)",
      borderRadius: "var(--radius-sm)", padding: "2px 10px",
      cursor: "pointer", fontSize: "0.9rem", fontWeight: 600,
      display: "inline-flex", alignItems: "center", gap: "4px",
    }}
  >
    {children}
  </button>
);

export default function ComposeModal({
  onClose,
  userEmail,
  initialDraftId = null,
  initialTo = "",
  initialCc = "",
  initialBcc = "",
  initialSubject = "",
  initialBody = "",
  initialAttachments = [],
  initialAccountId = null,
  contacts = [],
  isInline = false
}) {
  const [to, setTo] = useState(initialTo);
  const [cc, setCc] = useState(initialCc);
  const [bcc, setBcc] = useState(initialBcc);
  const [subject, setSubject] = useState(initialSubject);
  // Alias id, never a free-form address: the server resolves From itself.
  const [aliasId, setAliasId] = useState("");
  const [sending, setSending] = useState(false);
  const [attachments, setAttachments] = useState(initialAttachments);
  const [draftId, setDraftId] = useState(initialDraftId);
  const draftIdRef = useRef(initialDraftId);
  const [saveStatus, setSaveStatus] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiMenuOpen, setAiMenuOpen] = useState(false);
  const [showSchedule, setShowSchedule] = useState(false);
  const [scheduleTime, setScheduleTime] = useState("");
  const [aliases, setAliases] = useState([]);
  const [aliasError, setAliasError] = useState("");
  // Deterministic on the server; the stored preference is applied after hydration.
  const [expanded, setExpanded] = useState(true);

  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const toDropdownRef = useRef(null);
  const ccDropdownRef = useRef(null);
  const bccDropdownRef = useRef(null);
  const autoSaveTimer = useRef(null);

  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  useEffect(() => {
    const stored = localStorage.getItem("composeExpanded");
    if (stored === "compact" || stored === "expanded") {
      queueMicrotask(() => setExpanded(stored === "expanded"));
    }
  }, []);

  const [geometry, setGeometry] = useState(null); // { x, y, w, h } once moved/resized
  const interactionRef = useRef(null);

  useEffect(() => {
    const stored = localStorage.getItem("composeGeometry");
    if (!stored) return;
    try {
      const parsed = JSON.parse(stored);
      if (Number.isFinite(parsed.x) && Number.isFinite(parsed.w)) {
        queueMicrotask(() => setGeometry(parsed));
      }
    } catch {}
  }, []);

  const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));

  const beginDrag = (e) => {
    if (isInline || e.button !== 0 || !dialogRef.current) return;
    const rect = dialogRef.current.getBoundingClientRect();
    interactionRef.current = {
      kind: "drag", px: e.clientX, py: e.clientY,
      x: rect.left, y: rect.top, w: rect.width, h: rect.height,
    };
    e.preventDefault();
  };

  const beginResize = (e) => {
    if (isInline || e.button !== 0 || !dialogRef.current) return;
    const rect = dialogRef.current.getBoundingClientRect();
    interactionRef.current = {
      kind: "resize", px: e.clientX, py: e.clientY,
      x: rect.left, y: rect.top, w: rect.width, h: rect.height,
    };
    e.preventDefault();
  };

  useEffect(() => {
    const move = (ev) => {
      const s = interactionRef.current;
      if (!s) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let next;
      if (s.kind === "drag") {
        next = {
          x: clamp(s.x + ev.clientX - s.px, 0, vw - s.w),
          y: clamp(s.y + ev.clientY - s.py, 0, vh - 48),
          w: s.w, h: s.h,
        };
      } else {
        const w = clamp(s.w + ev.clientX - s.px, 420, vw - s.x - 8);
        const h = clamp(s.h + ev.clientY - s.py, 360, vh - s.y - 8);
        next = { x: s.x, y: s.y, w, h };
      }
      setGeometry(next);
    };
    const up = () => {
      const s = interactionRef.current;
      interactionRef.current = null;
      if (s) {
        setGeometry((current) => {
          if (current) localStorage.setItem("composeGeometry", JSON.stringify(current));
          return current;
        });
      }
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  }, []);

  const toggleExpanded = () => {
    // Preset sizes reset any custom drag/resize so the toggle stays meaningful.
    setGeometry(null);
    localStorage.removeItem("composeGeometry");
    setExpanded(prev => {
      const next = !prev;
      localStorage.setItem("composeExpanded", next ? "expanded" : "compact");
      return next;
    });
  };

  const modalShell = {
    background: "var(--bg-surface)",
    border: "1px solid var(--glass-border)",
    borderRadius: "var(--radius-xl)",
    boxShadow: "var(--shadow-lg)",
    display: "flex",
    flexDirection: "column",
    zIndex: "var(--z-modal)",
    overflow: "hidden",
  };
  const modalStyle = geometry
    ? { ...modalShell, position: "fixed", left: geometry.x, top: geometry.y, width: geometry.w, height: geometry.h }
    : expanded
      ? { ...modalShell, position: "fixed", top: "4vh", left: 0, right: 0, margin: "0 auto", width: "min(860px, calc(100vw - 48px))", height: "92vh" }
      : { ...modalShell, position: "fixed", bottom: "24px", right: "24px", width: "min(540px, calc(100vw - 48px))", minHeight: "480px" };

  // Dialog semantics: focus on open, Tab cycles inside, Escape closes and the
  // previously focused control is restored on unmount.
  useEffect(() => {
    const previouslyFocused = typeof document !== "undefined" ? document.activeElement : null;
    const focusable = () => {
      if (!dialogRef.current) return [];
      return Array.from(dialogRef.current.querySelectorAll(
        'a[href], button:not([disabled]), input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]'
      )).filter(el => typeof el.getClientRects !== "function" || el.getClientRects().length > 0);
    };
    focusable()[0]?.focus();

    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current(false);
        return;
      }
      if (e.key !== "Tab") return;
      const items = focusable();
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
    };
  }, []);

  // Tiptap editor
  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      Link.configure({ openOnClick: false, autolink: true }),
    ],
    editorProps: {
      attributes: {
        "data-placeholder": "Type your message… Select text and use AI Draft to rewrite.",
        class: "lm-editor",
      },
    },
    onUpdate: () => triggerAutoSave(),
  });

  // Set initial body content once editor is ready
  useEffect(() => {
    if (!editor || !initialBody) return;
    const isHTML = /<[a-z][\s\S]*>/i.test(initialBody);
    editor.commands.setContent(isHTML ? initialBody : initialBody.replace(/\n/g, "<br>"), false);
  }, [editor, initialBody]);

  const getBodyHTML = useCallback(() => editor?.getHTML() ?? "", [editor]);

  const triggerAutoSave = useCallback(() => {
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = setTimeout(async () => {
      const html = getBodyHTML();
      if (!to && !cc && !bcc && !subject && html === "<p></p>" && attachments.length === 0) return;
      setSaveStatus("Saving…");
      try {
        const res = await fetch("/api/gmail/draft", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ draftId, to, cc, bcc, subject, body: html, aliasId, attachments, accountId: initialAccountId })
        });
        const data = await res.json();
        if (data.draftId) {
          setDraftId(data.draftId);
          draftIdRef.current = data.draftId;
          setSaveStatus("Saved");
          setTimeout(() => setSaveStatus(""), 2500);
        }
      } catch { setSaveStatus("Save failed"); }
    }, 2000);
  }, [attachments, aliasId, bcc, cc, draftId, getBodyHTML, initialAccountId, subject, to]);

  // Clean up auto-save timer on unmount
  useEffect(() => {
    return () => { if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current); };
  }, []);

  useEffect(() => {
    if (!initialAccountId) return;
    fetch(`/api/gmail/alias?accountId=${initialAccountId}`)
      .then(r => r.json())
      .then(d => { if (d.aliases) setAliases(d.aliases); setAliasError(d.importError || ""); })
      .catch(console.error);
  }, [initialAccountId]);

  const handleSend = (e, scheduledDate = null) => {
    if (e) e.preventDefault();
    const payload = { accountId: initialAccountId, to, cc, bcc, aliasId, subject, body: getBodyHTML(), attachments };
    if (scheduledDate) {
      onClose({ type: "SCHEDULE", payload, draftId: draftIdRef.current, executeAt: scheduledDate });
    } else {
      onClose({ type: "SEND_NOW", payload, draftId: draftIdRef.current });
    }
  };

  const handleDiscard = async () => {
    const id = draftIdRef.current || draftId;
    if (id) {
      await fetch("/api/gmail/draft", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draftId: id, accountId: initialAccountId })
      });
      draftIdRef.current = null;
    }
    onClose(false);
  };

  const handleFileChange = (e) => {
    Array.from(e.target.files).forEach(file => {
      const reader = new FileReader();
      reader.onload = (ev) => setAttachments(prev => [...prev, {
        filename: file.name,
        mimeType: file.type || "application/octet-stream",
        size: file.size,
        data: ev.target.result.split(",")[1],
      }]);
      reader.readAsDataURL(file);
    });
  };

  const handleAIDraft = async (command) => {
    if (!editor) return;
    const { from: selFrom, to: selTo } = editor.state.selection;
    const selectedText = editor.state.doc.textBetween(selFrom, selTo, " ").trim();

    if (!selectedText) {
      alert("Highlight some text in the body first, then click AI Draft.");
      setAiMenuOpen(false);
      return;
    }

    setAiMenuOpen(false);
    setAiLoading(true);
    try {
      const res = await fetch("/api/ai/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: selectedText, command }),
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      editor.chain().focus().deleteRange({ from: selFrom, to: selTo }).insertContentAt(selFrom, data.result).run();
    } catch (err) {
      alert("AI Drafting Error: " + err.message);
    } finally {
      setAiLoading(false);
    }
  };

  const setLink = () => {
    const prev = editor?.getAttributes("link").href || "";
    const url = window.prompt("Link URL:", prev);
    if (url === null) return;
    if (url === "") { editor?.chain().focus().extendMarkRange("link").unsetLink().run(); return; }
    editor?.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="compose-title"
      aria-describedby="compose-desc"
      className={isInline ? "lm-compose lm-compose-inline pop-in" : "lm-compose lm-compose-modal pop-in"}
      style={isInline ? {
        width: "100%", height: "100%", display: "flex", flexDirection: "column",
        background: "transparent", padding: "32px"
      } : modalStyle}
    >
      <p id="compose-desc" className="sr-only">Compose a message. Press Escape or use the Close button to exit.</p>
      <header
        onMouseDown={(e) => { if (!e.target.closest("button")) beginDrag(e); }}
        title={isInline ? undefined : "Drag to move the compose window"}
        style={{ padding: "12px 16px", borderBottom: "1px solid var(--glass-border)", display: "flex", justifyContent: "space-between", alignItems: "center", background: "var(--glass-bg)", cursor: isInline ? "default" : "move", userSelect: "none" }}
      >
        <h3 id="compose-title" style={{ margin: 0, fontSize: "0.95rem", fontWeight: 600 }}>{draftId ? "Resume Draft" : "New Message"}</h3>
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <button
            type="button"
            onClick={toggleExpanded}
            aria-label={expanded ? "Collapse compose window" : "Expand compose window"}
            aria-pressed={expanded}
            title={expanded ? "Collapse" : "Expand"}
            style={{ width: '28px', height: '28px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: "none", border: "none", color: "var(--text-secondary)", cursor: "pointer", padding: 0, borderRadius: "var(--radius-sm)" }}
          >
            {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
          <button
            type="button"
            onClick={() => onClose(false)}
            aria-label="Close compose window"
            title="Close"
            style={{ width: '28px', height: '28px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: "none", border: "none", color: "var(--text-secondary)", cursor: "pointer", padding: 0, borderRadius: "var(--radius-sm)" }}
          >
            <X size={18} />
          </button>
        </div>
      </header>

      <form onSubmit={handleSend} style={{ display: "flex", flexDirection: "column", flex: 1, overflow: "hidden" }}>

        {/* From */}
        <div style={{ display: "flex", borderBottom: "1px solid var(--glass-border)", padding: "6px 16px" }}>
          <label htmlFor="compose-from" style={{ width: "60px", color: "var(--text-secondary)", lineHeight: "28px" }}>From:</label>
          <select id="compose-from" value={aliasId} onChange={e => { setAliasId(e.target.value); triggerAutoSave(); }} style={{ flex: 1, background: "var(--glass-bg)", border: "1px solid var(--glass-border)", color: "var(--text-primary)", padding: "4px 8px", borderRadius: "var(--radius-sm)", outline: "none" }}>
            <option value="">Default ({userEmail})</option>
            {aliases.filter(a => a.email.toLowerCase() !== userEmail.toLowerCase()).map(a => (
              <option key={a.id} value={a.id}>
                {a.displayName ? `${a.displayName} (${a.email})` : a.email}{a.type === "SMTP" ? " · SMTP" : ""}
              </option>
            ))}
          </select>
        </div>
        {aliasError && aliases.length === 0 && (
          <div style={{ padding: '6px 16px', fontSize: '0.78rem', color: 'var(--warning)' }} role="status">
            {aliasError} — add the address in Settings, under From identities &amp; SMTP.
          </div>
        )}

        {/* To / CC / BCC */}
        {[
          { label: "To:", val: to, set: setTo, ref: toDropdownRef, id: "to" },
          { label: "Cc:", val: cc, set: setCc, ref: ccDropdownRef, id: "cc" },
          { label: "Bcc:", val: bcc, set: setBcc, ref: bccDropdownRef, id: "bcc" },
        ].map(({ label, val, set, ref, id }) => (
          <div key={id} style={{ position: "relative", display: "flex", borderBottom: "1px solid var(--glass-border)", padding: "6px 16px", alignItems: "center" }}>
            <label htmlFor={`compose-${id}`} style={{ width: "60px", color: "var(--text-secondary)" }}>{label}</label>
            <input
              id={`compose-${id}`}
              type="text" value={val} onChange={e => { set(e.target.value); triggerAutoSave(); }}
              onFocus={() => { if (ref.current) ref.current.style.display = "block"; }}
              onBlur={() => setTimeout(() => { if (ref.current) ref.current.style.display = "none"; }, 200)}
              style={{ flex: 1, background: "var(--glass-bg)", border: "1px solid var(--glass-border)", color: "var(--text-primary)", padding: "4px 8px", borderRadius: "var(--radius-sm)", outline: "none" }}
            />
            <div ref={ref} style={{ display: "none", position: "absolute", top: "100%", left: "76px", right: "16px", background: "var(--bg-surface)", border: "1px solid var(--glass-border)", borderRadius: "var(--radius-md)", zIndex: 10, maxHeight: "200px", overflowY: "auto", boxShadow: "var(--shadow-md)" }}>
              {contacts.filter(c => c.toLowerCase().includes(val.toLowerCase()) && c !== val).slice(0, 10).map((c, i) => (
                <button
                  type="button"
                  key={i}
                  onClick={() => { set(c); if (ref.current) ref.current.style.display = "none"; }}
                  style={{ display: 'block', width: '100%', textAlign: 'left', padding: "8px 16px", cursor: "pointer", color: "var(--text-primary)", background: 'transparent', border: 'none', borderBottom: '1px solid var(--glass-border)' }}
                  onMouseOver={e => e.currentTarget.style.background = "var(--surface-hover)"}
                  onMouseOut={e => e.currentTarget.style.background = "transparent"}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
        ))}

        {/* Subject */}
        <div style={{ display: "flex", borderBottom: "1px solid var(--glass-border)", padding: "6px 16px", alignItems: "center" }}>
          <label htmlFor="compose-subject" style={{ width: "60px", color: "var(--text-secondary)" }}>Subject:</label>
          <input id="compose-subject" type="text" value={subject} onChange={e => { setSubject(e.target.value); triggerAutoSave(); }}
            style={{ flex: 1, background: "var(--glass-bg)", border: "1px solid var(--glass-border)", color: "var(--text-primary)", padding: "4px 8px", borderRadius: "var(--radius-sm)", outline: "none" }} />
        </div>

        {/* Toolbar */}
        <div style={{ display: "flex", gap: "4px", padding: "6px 12px", borderBottom: "1px solid var(--glass-border)", background: "var(--glass-bg)", flexWrap: "wrap" }}>
          <ToolbarBtn onClick={() => editor?.chain().focus().toggleBold().run()} active={editor?.isActive("bold")} title="Bold"><b>B</b></ToolbarBtn>
          <ToolbarBtn onClick={() => editor?.chain().focus().toggleItalic().run()} active={editor?.isActive("italic")} title="Italic"><i>I</i></ToolbarBtn>
          <ToolbarBtn onClick={() => editor?.chain().focus().toggleUnderline().run()} active={editor?.isActive("underline")} title="Underline"><u>U</u></ToolbarBtn>
          <ToolbarBtn onClick={setLink} active={editor?.isActive("link")} title="Link"><Link2 size={14} /></ToolbarBtn>
          <ToolbarBtn onClick={() => editor?.chain().focus().toggleBulletList().run()} active={editor?.isActive("bulletList")} title="Bullet list"><ClipboardList size={14} /> List</ToolbarBtn>
          <ToolbarBtn onClick={() => editor?.chain().focus().clearNodes().unsetAllMarks().run()} active={false} title="Clear formatting"><X size={14} /></ToolbarBtn>
        </div>

        {/* Tiptap Editor */}
        <div style={{ position: "relative", flex: 1, overflowY: "auto" }}>
          <EditorContent editor={editor} />
          {aiLoading && (
            <div role="status" aria-live="polite" style={{ position: "absolute", inset: 0, background: "var(--glass-bg)", backdropFilter: 'blur(2px)', display: "flex", alignItems: "center", justifyContent: "center", gap: '8px', color: "var(--text-primary)", fontWeight: 600 }}>
              <Sparkles size={18} /> AI is drafting…
            </div>
          )}
        </div>

        {/* Attachments */}
        {attachments.length > 0 && (
          <div style={{ padding: "8px 16px", borderTop: "1px solid var(--glass-border)", display: "flex", flexWrap: "wrap", gap: "8px" }}>
            {attachments.map((att, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: "4px", background: "var(--surface-hover)", padding: "4px 8px", borderRadius: "var(--radius-sm)", fontSize: "0.8rem" }}>
                <Paperclip size={13} />
                <span style={{ maxWidth: "100px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{att.filename}</span>
                <button
                  type="button"
                  onClick={() => setAttachments(p => p.filter((_, j) => j !== i))}
                  aria-label={`Remove attachment ${att.filename}`}
                  title="Remove attachment"
                  style={{ background: "none", border: "none", color: "var(--text-secondary)", cursor: "pointer", padding: 0, display: 'inline-flex' }}
                >
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Footer */}
        <div style={{ padding: "12px 16px", borderTop: "1px solid var(--glass-border)", display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div>
              <input type="file" id="file-upload" multiple onChange={handleFileChange} style={{ display: "none" }} />
              <label htmlFor="file-upload" style={{ cursor: "pointer", color: "var(--text-secondary)", display: "flex", alignItems: "center", gap: "6px", fontSize: '0.85rem' }}>
                <Paperclip size={16} /> Attach
              </label>
            </div>
            <div style={{ position: "relative" }}>
              <button
                type="button"
                onClick={() => setAiMenuOpen(!aiMenuOpen)}
                aria-expanded={aiMenuOpen}
                aria-haspopup="menu"
                style={{ background: "none", border: "none", cursor: "pointer", color: "var(--text-secondary)", display: "flex", alignItems: "center", gap: "6px", fontSize: '0.85rem' }}
              >
                <Sparkles size={16} /> AI Draft
              </button>
              {aiMenuOpen && (
                <div role="menu" aria-label="AI Draft commands" style={{ position: "absolute", bottom: "100%", left: 0, marginBottom: "8px", background: "var(--bg-surface)", border: "1px solid var(--glass-border)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-md)", padding: "8px 0", zIndex: 1001, minWidth: "200px" }}>
                  <div style={{ padding: "4px 16px", fontSize: "0.75rem", color: "var(--text-secondary)", textTransform: "uppercase", fontWeight: 700, marginBottom: "4px", display: 'flex', alignItems: 'center', gap: '6px' }}><Sparkles size={13} /> AI Assistant</div>
                  {["Formalize", "Fix Spelling & Grammar", "Make Professional", "Make Concise"].map(cmd => (
                    <button
                      type="button"
                      role="menuitem"
                      key={cmd}
                      onClick={() => handleAIDraft(cmd)}
                      style={{ display: 'block', width: '100%', textAlign: 'left', padding: "8px 16px", cursor: "pointer", fontSize: "0.9rem", color: "var(--text-primary)", background: 'transparent', border: 'none' }}
                      onMouseOver={e => e.currentTarget.style.background = "var(--surface-hover)"}
                      onMouseOut={e => e.currentTarget.style.background = "transparent"}
                    >
                      {cmd}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <span role="status" aria-live="polite" style={{ fontSize: "0.8rem", color: saveStatus === "Save failed" ? 'var(--danger)' : 'var(--text-secondary)', opacity: saveStatus ? 1 : 0, transition: "opacity 0.3s", display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              {saveStatus === "Saved" && <CheckCircle2 size={13} />}
              {saveStatus}
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <button type="button" onClick={handleDiscard} aria-label="Discard message" style={{ background: "transparent", border: "1px solid var(--glass-border)", color: "var(--text-secondary)", padding: "8px 12px", borderRadius: "var(--radius-md)", cursor: "pointer", fontSize: '0.85rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Trash2 size={15} /> Discard
            </button>
            <div style={{ position: "relative" }}>
              <button
                type="button"
                onClick={() => setShowSchedule(!showSchedule)}
                aria-label="Schedule send"
                aria-expanded={showSchedule}
                style={{ width: '38px', height: '36px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: "var(--glass-bg)", border: "1px solid var(--glass-border)", color: "var(--text-primary)", borderRadius: "var(--radius-md) 0 0 var(--radius-md)", cursor: "pointer", padding: 0 }}
              >
                <CalendarClock size={16} />
              </button>
              {showSchedule && (
                <div style={{ position: "absolute", bottom: "100%", right: 0, marginBottom: "8px", padding: "16px", background: "var(--bg-surface)", border: "1px solid var(--glass-border)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-md)", zIndex: 1002, display: "flex", flexDirection: "column", gap: "8px", width: "250px" }}>
                  <label htmlFor="compose-schedule-time" style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>Schedule send:</label>
                  <input id="compose-schedule-time" type="datetime-local" value={scheduleTime} onChange={e => setScheduleTime(e.target.value)} style={{ padding: "8px", borderRadius: "var(--radius-sm)", border: "1px solid var(--glass-border)", background: "var(--glass-bg)", color: "var(--text-primary)" }} />
                  <button type="button" className="btn-primary" onClick={() => handleSend(null, scheduleTime)} disabled={!scheduleTime || !to}>Schedule Send</button>
                </div>
              )}
            </div>
            <button type="submit" disabled={sending || aiLoading || !to} className="btn-primary" style={{ padding: "8px 20px", borderRadius: "0 var(--radius-md) var(--radius-md) 0", opacity: (sending || aiLoading || !to) ? 0.7 : 1, gap: '6px' }}>
              <Send size={15} />
              {sending ? "Sending…" : "Send"}
            </button>
          </div>
        </div>
      </form>
      {!isInline && (
        <button
          type="button"
          aria-label="Resize compose window"
          title="Drag to resize"
          onMouseDown={beginResize}
          style={{
            position: "absolute", right: 0, bottom: 0, width: 20, height: 20,
            border: "none", background: "transparent", cursor: "nwse-resize",
            color: "var(--text-secondary)", padding: 0, display: "flex",
            alignItems: "flex-end", justifyContent: "flex-end",
          }}
        >
          <Maximize2 size={12} />
        </button>
      )}
    </div>
  );
}
