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
  Smile,
  ListOrdered,
  Quote,
  FileText,
} from "../../components/Icons.js";
import {
  parseRecipientTokens,
  serializeRecipients,
  isValidRecipient,
  validateRecipientField,
  splitPastedRecipients,
} from "../../lib/recipients.js";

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

// Recipient token field (owner 2026-12-05 round 2): committed addresses are
// chips (invalid ones flagged danger), the trailing input takes the next
// address — Enter/,/;/paste/blur commit, Backspace on an empty input removes
// the last chip. The parent keeps ONE serialised string value ("a@b.com,
// Name <c@d.com>") so draft/send payloads are unchanged; `flushRef` exposes a
// synchronous commit (returning the serialised value) so Send can flush a
// still-typed address instead of losing it. A module-level component (not a
// render-time helper) per the 2026-12-05 refs rule.
function RecipientField({ id, label, val, onChange, contacts = [], controls, flushRef, onValidityChange }) {
  const [draft, setDraft] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const tokens = parseRecipientTokens(val);
  const draftRef = useRef("");
  const tokensRef = useRef(tokens);
  useEffect(() => { draftRef.current = draft; }, [draft]);
  useEffect(() => { tokensRef.current = tokens; }, [tokens]);

  const commit = useCallback((text) => {
    const incoming = splitPastedRecipients(text);
    if (!incoming.length) return serializeRecipients(tokensRef.current);
    const seen = new Set(tokensRef.current.map((t) => t.toLowerCase()));
    const next = [...tokensRef.current];
    for (const token of incoming) {
      if (!seen.has(token.toLowerCase())) { next.push(token); seen.add(token.toLowerCase()); }
    }
    const serialized = serializeRecipients(next);
    onChange(serialized);
    setDraft("");
    return serialized;
  }, [onChange]);

  // Synchronous flush for the parent's Send path: commit whatever is typed
  // and hand back the final serialised value for payload + validation.
  useEffect(() => {
    if (flushRef) flushRef.current = () => commit(draftRef.current);
  }, [flushRef, commit]);

  const valid = tokens.every(isValidRecipient);
  useEffect(() => { onValidityChange?.(valid); }, [valid, onValidityChange]);

  const removeAt = (index) => {
    onChange(serializeRecipients(tokens.filter((_, i) => i !== index)));
  };

  const suggestions = contacts
    .filter((c) => draft && c.toLowerCase().includes(draft.toLowerCase()) && !tokens.some((t) => t.toLowerCase() === c.toLowerCase()))
    .slice(0, 10);

  return (
    <div style={{ position: "relative", display: "flex", borderBottom: "1px solid var(--glass-border)", padding: "4px 12px", alignItems: "center" }}>
      <label htmlFor={`compose-${id}`} style={{ width: "46px", color: "var(--text-secondary)", fontSize: "0.85rem", flexShrink: 0 }}>{label}</label>
      <div className="lm-recipient-box">
        {tokens.map((token, i) => {
          const invalid = !isValidRecipient(token);
          return (
            <span key={`${token}-${i}`} className={`lm-recipient-chip${invalid ? " lm-recipient-chip--invalid" : ""}`} title={invalid ? `${token} — doesn't look like an email address` : token}>
              <span className="lm-recipient-chip-text">{token}</span>
              <button
                type="button"
                className="lm-recipient-chip-remove"
                aria-label={`Remove recipient ${token}`}
                title="Remove recipient"
                onMouseDown={(e) => { e.preventDefault(); removeAt(i); }}
              >
                <X size={11} />
              </button>
            </span>
          );
        })}
        <input
          id={`compose-${id}`}
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={() => setDropdownOpen(true)}
          onBlur={() => { setDropdownOpen(false); commit(draftRef.current); }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === "," || e.key === ";") {
              e.preventDefault();
              commit(draftRef.current);
            } else if (e.key === "Backspace" && !draftRef.current && tokensRef.current.length) {
              e.preventDefault();
              const next = tokensRef.current.slice(0, -1);
              onChange(serializeRecipients(next));
            }
          }}
          onPaste={(e) => {
            const text = e.clipboardData?.getData("text") || "";
            if (/[,;\n]/.test(text)) {
              e.preventDefault();
              commit(`${draftRef.current} ${text}`);
            }
          }}
          placeholder={tokens.length ? "" : id === "to" ? "Recipients" : ""}
          aria-label={`${label} recipients`}
          aria-invalid={!valid || undefined}
          className="lm-recipient-input"
        />
      </div>
      {controls}
      {dropdownOpen && suggestions.length > 0 && (
        <div role="listbox" aria-label="Contact suggestions" style={{ position: "absolute", top: "100%", left: "58px", right: "12px", background: "var(--bg-surface)", border: "1px solid var(--glass-border)", borderRadius: "var(--radius-md)", zIndex: 10, maxHeight: "200px", overflowY: "auto", boxShadow: "var(--shadow-md)" }}>
          {suggestions.map((c, i) => (
            <button
              type="button"
              key={i}
              role="option"
              aria-selected="false"
              onMouseDown={(e) => { e.preventDefault(); commit(c); }}
              style={{ display: 'block', width: '100%', textAlign: 'left', padding: "8px 16px", cursor: "pointer", color: "var(--text-primary)", background: 'transparent', border: 'none', borderBottom: '1px solid var(--glass-border)' }}
              onMouseOver={e => e.currentTarget.style.background = "var(--surface-hover)"}
              onMouseOut={e => e.currentTarget.style.background = "transparent"}
            >
              {c}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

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
  // Cc/Bcc are collapsed by default behind compact "Cc"/"Bcc" text buttons
  // on the To row (Gmail pattern; owner 2026-12-05: the five full-width
  // field rows ate the compose window). A pre-filled Cc/Bcc (reply-all /
  // draft) auto-expands so no recipient is ever hidden; values are kept.
  const [showCc, setShowCc] = useState(!!initialCc);
  const [showBcc, setShowBcc] = useState(!!initialBcc);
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
  // Recipient-token validation (committed chips): Send/Schedule flush each
  // field synchronously, then validate the flushed strings.
  const [recipientValidity, setRecipientValidity] = useState({ to: true, cc: true, bcc: true });
  const [recipientError, setRecipientError] = useState("");
  const toFlushRef = useRef(null);
  const ccFlushRef = useRef(null);
  const bccFlushRef = useRef(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const dragCounterRef = useRef(0);
  // Latest-value refs for the debounced autosave: onChange handlers call
  // triggerAutoSave() right after setState, so closures captured the PREVIOUS
  // value and every autosave lagged one edit behind (fixed 2026-12-05).
  const toRef = useRef(to);
  const ccRef = useRef(cc);
  const bccRef = useRef(bcc);
  const subjectRef = useRef(subject);
  const aliasIdRef = useRef(aliasId);
  const attachmentsRef = useRef(attachments);
  useEffect(() => { toRef.current = to; }, [to]);
  useEffect(() => { ccRef.current = cc; }, [cc]);
  useEffect(() => { bccRef.current = bcc; }, [bcc]);
  useEffect(() => { subjectRef.current = subject; }, [subject]);
  useEffect(() => { aliasIdRef.current = aliasId; }, [aliasId]);
  useEffect(() => { attachmentsRef.current = attachments; }, [attachments]);
  // Deterministic on the server; the stored preference is applied after hydration.
  const [expanded, setExpanded] = useState(true);

  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);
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

  const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));

  useEffect(() => {
    const stored = localStorage.getItem("composeGeometry");
    if (!stored) return;
    try {
      const parsed = JSON.parse(stored);
      if (!Number.isFinite(parsed.x) || !Number.isFinite(parsed.w)) return;
      // Clamp the stored px geometry into the CURRENT viewport: geometry
      // saved in a tall standalone window otherwise traps the window small
      // (or off-screen) inside the shorter embed iframe (owner 2026-12-05).
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const w = clamp(parsed.w, 420, Math.max(420, vw - 16));
      const h = clamp(parsed.h, 360, Math.max(360, vh - 16));
      const x = clamp(parsed.x, 0, Math.max(0, vw - w));
      const y = clamp(parsed.y, 0, Math.max(0, vh - h));
      queueMicrotask(() => setGeometry({ x, y, w, h }));
    } catch {}
  }, []);

  const beginDrag = (e) => {
    if (isInline || expanded || e.button !== 0 || !dialogRef.current) return;
    const rect = dialogRef.current.getBoundingClientRect();
    interactionRef.current = {
      kind: "drag", px: e.clientX, py: e.clientY,
      x: rect.left, y: rect.top, w: rect.width, h: rect.height,
    };
    e.preventDefault();
  };

  const beginResize = (e) => {
    if (isInline || expanded || e.button !== 0 || !dialogRef.current) return;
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
  // Expanded ALWAYS wins over stored drag geometry (owner 2026-12-05:
  // "can't expand out of iframe — stored px geometry traps it"): the
  // maximized window insets to the iframe viewport with a 12px margin, so
  // the expand button truly maximizes inside the embed. Stored geometry
  // only ever applies to the compact window, and is clamped on load above.
  // The compact window is Gmail-sized (720x640 caps, viewport-relative so
  // it also fits the embed panel) anchored bottom-right.
  const modalStyle = expanded
    ? { ...modalShell, position: "fixed", top: "12px", left: "12px", right: "12px", bottom: "12px" }
    : geometry
      ? { ...modalShell, position: "fixed", left: geometry.x, top: geometry.y, width: geometry.w, height: geometry.h }
      : { ...modalShell, position: "fixed", bottom: "16px", right: "16px", width: "min(720px, calc(100vw - 32px))", height: "min(640px, calc(100dvh - 40px))" };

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
      const current = {
        to: toRef.current, cc: ccRef.current, bcc: bccRef.current,
        subject: subjectRef.current, aliasId: aliasIdRef.current, attachments: attachmentsRef.current,
      };
      if (!current.to && !current.cc && !current.bcc && !current.subject && html === "<p></p>" && current.attachments.length === 0) return;
      setSaveStatus("Saving…");
      try {
        const res = await fetch("/api/gmail/draft", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ draftId: draftIdRef.current, ...current, body: html, accountId: initialAccountId })
        });
        const data = await res.json();
        if (data.draftId) {
          setDraftId(data.draftId);
          draftIdRef.current = data.draftId;
          // Persistent status with the save time (owner round 2: the transient
          // "Saved" that vanished after 2.5s read as no autosave at all).
          setSaveStatus(`Draft saved ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`);
        }
      } catch { setSaveStatus("Save failed — will retry as you type"); }
    }, 2000);
  }, [getBodyHTML, initialAccountId]);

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
    // Flush any still-typed recipient drafts synchronously, then validate the
    // flushed strings — an invalid chip must never reach the send payload.
    const finalTo = toFlushRef.current?.() ?? to;
    const finalCc = ccFlushRef.current?.() ?? cc;
    const finalBcc = bccFlushRef.current?.() ?? bcc;
    const checks = [finalTo, finalCc, finalBcc].map(validateRecipientField);
    if (checks.some((c) => !c.valid)) {
      setRecipientError("Check the highlighted recipient addresses — they don't look like valid email addresses.");
      return;
    }
    setRecipientError("");
    const payload = { accountId: initialAccountId, to: finalTo, cc: finalCc, bcc: finalBcc, aliasId, subject, body: getBodyHTML(), attachments };
    if (scheduledDate) {
      onClose({ type: "SCHEDULE", payload, draftId: draftIdRef.current, executeAt: scheduledDate });
    } else {
      onClose({ type: "SEND_NOW", payload, draftId: draftIdRef.current });
    }
  };

  const recipientsValid = recipientValidity.to && recipientValidity.cc && recipientValidity.bcc;
  const hasCommittedRecipient = parseRecipientTokens(to).length > 0;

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

  // One attach path for the picker, drag-and-drop and clipboard paste.
  const addAttachmentFiles = useCallback((fileList) => {
    Array.from(fileList || []).forEach(file => {
      const reader = new FileReader();
      reader.onload = (ev) => setAttachments(prev => {
        if (prev.some((a) => a.filename === file.name && a.size === file.size)) return prev;
        return [...prev, {
          filename: file.name,
          mimeType: file.type || "application/octet-stream",
          size: file.size,
          data: String(ev.target.result || "").split(",")[1] || "",
        }];
      });
      reader.readAsDataURL(file);
    });
  }, []);

  const handleFileChange = (e) => {
    addAttachmentFiles(e.target.files);
    e.target.value = ""; // allow re-adding the same file after removal
  };

  const onDragEnter = (e) => {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
    dragCounterRef.current += 1;
    setDragActive(true);
  };
  const onDragLeave = (e) => {
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) setDragActive(false);
  };
  const onDragOver = (e) => { if (e.dataTransfer?.types?.includes("Files")) e.preventDefault(); };
  const onDrop = (e) => {
    if (!e.dataTransfer?.files?.length) return;
    e.preventDefault();
    dragCounterRef.current = 0;
    setDragActive(false);
    addAttachmentFiles(e.dataTransfer.files);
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
      // Reply-context awareness: subject/recipients + the surrounding draft
      // text ride along as guarded context (fenced, never output) so the
      // rewrite keeps names, tone and topic instead of working in a vacuum.
      const docText = editor.state.doc.textBetween(0, editor.state.doc.content.size, "\n").trim();
      const context = [
        toRef.current ? `To: ${toRef.current}` : "",
        ccRef.current ? `Cc: ${ccRef.current}` : "",
        subjectRef.current ? `Subject: ${subjectRef.current}` : "",
        docText ? `Draft so far:\n${docText.slice(0, 3500)}` : "",
      ].filter(Boolean).join("\n");
      const res = await fetch("/api/ai/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: selectedText, command, context }),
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

  // Inline link popover (replaces window.prompt, which embeds unreliably):
  // prefilled with the current link, scheme-less hosts get https://.
  const openLinkPopover = () => {
    setLinkUrl(editor?.getAttributes("link").href || "");
    setEmojiOpen(false);
    setLinkOpen((v) => !v);
  };
  const applyLink = () => {
    let url = linkUrl.trim();
    if (!url) { editor?.chain().focus().extendMarkRange("link").unsetLink().run(); setLinkOpen(false); return; }
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith("#")) url = `https://${url}`;
    editor?.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
    setLinkOpen(false);
  };
  const removeLink = () => {
    editor?.chain().focus().extendMarkRange("link").unsetLink().run();
    setLinkOpen(false);
  };

  const EMOJIS = ["😊", "👍", "🙏", "🎉", "✅", "📦", "🚚", "💬", "📞", "✉️", "🌟", "❤️", "👏", "🔔", "📅", "💡", "🤝", "🙌", "😀", "😅", "🤔", "👋", "🏆", "💯"];
  const insertEmoji = (emoji) => {
    editor?.chain().focus().insertContent(emoji).run();
    setEmojiOpen(false);
  };

  const formatBytes = (bytes) => {
    if (!Number.isFinite(bytes) || bytes <= 0) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };
  const attachmentPreviewSrc = (att) => {
    if (!att?.data || !/^image\//i.test(att.mimeType || "")) return null;
    return String(att.data).startsWith("data:") ? att.data : `data:${att.mimeType};base64,${att.data}`;
  };

  // Compact "Cc"/"Bcc" text button on the To row (Gmail pattern).
  const ccBccToggleStyle = { background: "none", border: "none", color: "var(--text-secondary)", cursor: "pointer", fontSize: "0.78rem", padding: "4px 6px", flexShrink: 0 };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="compose-title"
      aria-describedby="compose-desc"
      aria-dropeffect="move"
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDragOver={onDragOver}
      onDrop={onDrop}
      className={isInline ? "lm-compose lm-compose-inline pop-in" : "lm-compose lm-compose-modal pop-in"}
      style={isInline ? {
        width: "100%", height: "100%", display: "flex", flexDirection: "column", position: "relative",
        background: "transparent", padding: "32px"
      } : modalStyle}
    >
      <p id="compose-desc" className="sr-only">Compose a message. Press Escape or use the Close button to exit. You can drop files anywhere in this window to attach them.</p>
      {dragActive && <div className="lm-compose-drop-overlay" role="status">Drop files to attach</div>}
      <header
        onMouseDown={(e) => { if (!e.target.closest("button")) beginDrag(e); }}
        title={isInline ? undefined : "Drag to move the compose window"}
        style={{ padding: "9px 12px", borderBottom: "1px solid var(--glass-border)", display: "flex", justifyContent: "space-between", alignItems: "center", background: "var(--glass-bg)", cursor: isInline ? "default" : "move", userSelect: "none" }}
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

        {/* From — compact row (owner 2026-12-05): slim padding/label so the
            five field rows no longer eat the editor. */}
        <div style={{ display: "flex", borderBottom: "1px solid var(--glass-border)", padding: "4px 12px", alignItems: "center" }}>
          <label htmlFor="compose-from" style={{ width: "46px", color: "var(--text-secondary)", lineHeight: "28px", fontSize: "0.85rem" }}>From:</label>
          <select id="compose-from" value={aliasId} onChange={e => { setAliasId(e.target.value); triggerAutoSave(); }} style={{ flex: 1, minWidth: 0, background: "var(--glass-bg)", border: "1px solid var(--glass-border)", color: "var(--text-primary)", padding: "3px 8px", borderRadius: "var(--radius-sm)", outline: "none", fontSize: "0.85rem", height: "30px" }}>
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

        {/* To / Cc / Bcc — Cc and Bcc collapsed by default behind compact
            text buttons on the To row; pre-filled values auto-expand. */}
        <RecipientField
          id="to" label="To:" val={to}
          onChange={(v) => { setTo(v); triggerAutoSave(); }}
          flushRef={toFlushRef}
          onValidityChange={(valid) => setRecipientValidity((prev) => (prev.to === valid ? prev : { ...prev, to: valid }))}
          contacts={contacts}
          controls={(
            <>
              {!showCc && (
                <button type="button" aria-expanded={false} aria-controls="compose-cc" onClick={() => setShowCc(true)} style={ccBccToggleStyle}>Cc</button>
              )}
              {!showBcc && (
                <button type="button" aria-expanded={false} aria-controls="compose-bcc" onClick={() => setShowBcc(true)} style={ccBccToggleStyle}>Bcc</button>
              )}
            </>
          )}
        />
        {showCc && (
          <RecipientField
            id="cc" label="Cc:" val={cc}
            onChange={(v) => { setCc(v); triggerAutoSave(); }}
            flushRef={ccFlushRef}
            onValidityChange={(valid) => setRecipientValidity((prev) => (prev.cc === valid ? prev : { ...prev, cc: valid }))}
            contacts={contacts}
          />
        )}
        {showBcc && (
          <RecipientField
            id="bcc" label="Bcc:" val={bcc}
            onChange={(v) => { setBcc(v); triggerAutoSave(); }}
            flushRef={bccFlushRef}
            onValidityChange={(valid) => setRecipientValidity((prev) => (prev.bcc === valid ? prev : { ...prev, bcc: valid }))}
            contacts={contacts}
          />
        )}
        {recipientError && (
          <div role="alert" style={{ padding: "6px 12px", fontSize: "0.8rem", color: "var(--danger)", borderBottom: "1px solid var(--glass-border)" }}>
            {recipientError}
          </div>
        )}

        {/* Subject */}
        <div style={{ display: "flex", borderBottom: "1px solid var(--glass-border)", padding: "4px 12px", alignItems: "center" }}>
          <label htmlFor="compose-subject" style={{ width: "46px", color: "var(--text-secondary)", fontSize: "0.85rem", flexShrink: 0 }}>Subject:</label>
          <input id="compose-subject" type="text" value={subject} onChange={e => { setSubject(e.target.value); triggerAutoSave(); }}
            style={{ flex: 1, minWidth: 0, background: "var(--glass-bg)", border: "1px solid var(--glass-border)", color: "var(--text-primary)", padding: "3px 8px", borderRadius: "var(--radius-sm)", outline: "none", fontSize: "0.85rem", height: "30px" }} />
        </div>

        {/* Toolbar (round 2: fuller formatting + inline link/emoji popovers;
            clear formatting is now labelled — the old bare × read as a
            close button). Text colour/highlight deferred: needs the Tiptap
            colour extension, not installed (see REVIEW §4O). */}
        <div style={{ position: "relative", display: "flex", gap: "4px", padding: "6px 12px", borderBottom: "1px solid var(--glass-border)", background: "var(--glass-bg)", flexWrap: "wrap", alignItems: "center" }}>
          <ToolbarBtn onClick={() => editor?.chain().focus().toggleBold().run()} active={editor?.isActive("bold")} title="Bold"><b>B</b></ToolbarBtn>
          <ToolbarBtn onClick={() => editor?.chain().focus().toggleItalic().run()} active={editor?.isActive("italic")} title="Italic"><i>I</i></ToolbarBtn>
          <ToolbarBtn onClick={() => editor?.chain().focus().toggleUnderline().run()} active={editor?.isActive("underline")} title="Underline"><u>U</u></ToolbarBtn>
          <ToolbarBtn onClick={() => editor?.chain().focus().toggleStrike().run()} active={editor?.isActive("strike")} title="Strikethrough"><span style={{ textDecoration: "line-through" }}>S</span></ToolbarBtn>
          <ToolbarBtn onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()} active={editor?.isActive("heading", { level: 2 })} title="Heading">H2</ToolbarBtn>
          <ToolbarBtn onClick={openLinkPopover} active={editor?.isActive("link")} title="Insert link"><Link2 size={14} /></ToolbarBtn>
          <ToolbarBtn onClick={() => editor?.chain().focus().toggleBulletList().run()} active={editor?.isActive("bulletList")} title="Bullet list"><ClipboardList size={14} /> List</ToolbarBtn>
          <ToolbarBtn onClick={() => editor?.chain().focus().toggleOrderedList().run()} active={editor?.isActive("orderedList")} title="Numbered list"><ListOrdered size={14} /></ToolbarBtn>
          <ToolbarBtn onClick={() => editor?.chain().focus().toggleBlockquote().run()} active={editor?.isActive("blockquote")} title="Quote"><Quote size={14} /></ToolbarBtn>
          <ToolbarBtn onClick={() => editor?.chain().focus().toggleCode().run()} active={editor?.isActive("code")} title="Inline code"><span style={{ fontFamily: "monospace", fontSize: "0.8rem" }}>{"</>"}</span></ToolbarBtn>
          <ToolbarBtn onClick={() => { setEmojiOpen((v) => !v); setLinkOpen(false); }} active={emojiOpen} title="Insert emoji"><Smile size={14} /></ToolbarBtn>
          <ToolbarBtn onClick={() => editor?.chain().focus().clearNodes().unsetAllMarks().run()} active={false} title="Clear formatting">Clear</ToolbarBtn>
          {linkOpen && (
            <div role="dialog" aria-label="Insert link" style={{ position: "absolute", top: "calc(100% + 4px)", left: "12px", zIndex: 1002, display: "flex", alignItems: "center", gap: "6px", padding: "10px", background: "var(--bg-surface)", border: "1px solid var(--glass-border)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-md)" }}>
              <label htmlFor="compose-link-url" style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>URL</label>
              <input
                id="compose-link-url"
                type="text"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyLink(); } }}
                placeholder="https://example.com"
                autoFocus
                style={{ width: "220px", padding: "6px 8px", borderRadius: "var(--radius-sm)", border: "1px solid var(--glass-border)", background: "var(--glass-bg)", color: "var(--text-primary)" }}
              />
              <button type="button" className="btn-primary" onClick={applyLink} style={{ padding: "6px 12px" }}>Apply</button>
              {editor?.isActive("link") && (
                <button type="button" onClick={removeLink} style={{ background: "none", border: "none", color: "var(--danger)", cursor: "pointer", fontSize: "0.82rem", padding: "6px 4px" }}>Remove</button>
              )}
              <button type="button" onClick={() => setLinkOpen(false)} aria-label="Close link editor" style={{ background: "none", border: "none", color: "var(--text-secondary)", cursor: "pointer", display: "inline-flex", padding: "4px" }}><X size={14} /></button>
            </div>
          )}
          {emojiOpen && (
            <div role="dialog" aria-label="Insert emoji" style={{ position: "absolute", top: "calc(100% + 4px)", left: "12px", zIndex: 1002, display: "grid", gridTemplateColumns: "repeat(8, 32px)", gap: "2px", padding: "8px", background: "var(--bg-surface)", border: "1px solid var(--glass-border)", borderRadius: "var(--radius-md)", boxShadow: "var(--shadow-md)" }}>
              {EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  aria-label={`Insert emoji ${emoji}`}
                  onMouseDown={(e) => { e.preventDefault(); insertEmoji(emoji); }}
                  style={{ width: "32px", height: "32px", fontSize: "1.05rem", background: "transparent", border: "none", borderRadius: "var(--radius-sm)", cursor: "pointer", padding: 0 }}
                  onMouseOver={e => e.currentTarget.style.background = "var(--surface-hover)"}
                  onMouseOut={e => e.currentTarget.style.background = "transparent"}
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Tiptap Editor — flex-grows to fill the window (see .lm-compose-editor).
            Pasting files/images attaches them (same path as drop/picker). */}
        <div
          className="lm-compose-editor"
          style={{ position: "relative", flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column" }}
          onPaste={(e) => {
            const files = e.clipboardData?.files;
            if (files?.length) { e.preventDefault(); addAttachmentFiles(files); }
          }}
        >
          <EditorContent editor={editor} />
          {aiLoading && (
            <div role="status" aria-live="polite" style={{ position: "absolute", inset: 0, background: "var(--glass-bg)", backdropFilter: 'blur(2px)', display: "flex", alignItems: "center", justifyContent: "center", gap: '8px', color: "var(--text-primary)", fontWeight: 600 }}>
              <Sparkles size={18} /> AI is drafting…
            </div>
          )}
        </div>

        {/* Attachments — honest previews: image thumbnails where we hold the
            bytes, type icon + size otherwise; every chip removable. */}
        {attachments.length > 0 && (
          <div style={{ padding: "8px 16px", borderTop: "1px solid var(--glass-border)", display: "flex", flexWrap: "wrap", gap: "8px" }}>
            {attachments.map((att, i) => {
              const previewSrc = attachmentPreviewSrc(att);
              return (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: "6px", background: "var(--surface-hover)", padding: "4px 6px 4px 4px", borderRadius: "var(--radius-sm)", fontSize: "0.8rem", border: "1px solid var(--glass-border)" }}>
                  {previewSrc ? (
                    // eslint-disable-next-line @next/next/no-img-element -- local attachment bytes, next/image can't size data URLs
                    <img src={previewSrc} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }} style={{ width: "28px", height: "28px", objectFit: "cover", borderRadius: "4px", flexShrink: 0 }} />
                  ) : (
                    <span style={{ display: "inline-flex", width: "28px", height: "28px", alignItems: "center", justifyContent: "center", color: "var(--text-secondary)", flexShrink: 0 }}>
                      {att.mimeType?.startsWith("application/pdf") ? <FileText size={15} /> : <Paperclip size={15} />}
                    </span>
                  )}
                  <span style={{ maxWidth: "180px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{att.filename}</span>
                  {formatBytes(att.size) && <span style={{ color: "var(--text-muted)", fontSize: "0.72rem" }}>{formatBytes(att.size)}</span>}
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
              );
            })}
          </div>
        )}

        {/* Footer */}
        <div style={{ padding: "9px 12px", borderTop: "1px solid var(--glass-border)", display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div>
              <input type="file" id="file-upload" multiple onChange={handleFileChange} style={{ display: "none" }} />
              <label htmlFor="file-upload" title="Attach files — or drop/paste them anywhere in this window" style={{ cursor: "pointer", color: "var(--text-secondary)", display: "flex", alignItems: "center", gap: "6px", fontSize: '0.85rem' }}>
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
            <span role="status" aria-live="polite" title="Drafts autosave as you type" style={{ fontSize: "0.8rem", color: saveStatus.startsWith("Save failed") ? 'var(--danger)' : 'var(--text-secondary)', opacity: saveStatus ? 1 : 0, transition: "opacity 0.3s", display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              {saveStatus.startsWith("Draft saved") && <CheckCircle2 size={13} />}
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
                  <button type="button" className="btn-primary" onClick={() => handleSend(null, scheduleTime)} disabled={!scheduleTime || !hasCommittedRecipient || !recipientsValid}>Schedule Send</button>
                </div>
              )}
            </div>
            <button type="submit" disabled={sending || aiLoading || !hasCommittedRecipient || !recipientsValid} title={!recipientsValid ? "Fix the highlighted recipient addresses first" : undefined} className="btn-primary" style={{ padding: "8px 20px", borderRadius: "0 var(--radius-md) var(--radius-md) 0", opacity: (sending || aiLoading || !hasCommittedRecipient || !recipientsValid) ? 0.7 : 1, gap: '6px' }}>
              <Send size={15} />
              {sending ? "Sending…" : "Send"}
            </button>
          </div>
        </div>
      </form>
      {!isInline && !expanded && (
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
