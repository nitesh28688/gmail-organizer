"use client";

import { useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import {
  Landmark,
  Receipt,
  Plug,
  Mail,
  Tag,
  Target,
  Globe,
  Package,
  Cpu,
  ShieldAlert,
  CalendarClock,
  Briefcase,
  Plane,
  CheckCircle2,
  XCircle,
  X,
  Play,
  Plus,
  ChevronLeft,
  ArrowRight,
  Refresh,
  Sun,
  Moon,
  SlidersHorizontal,
  UserPlus,
  Building2,
} from "../../components/Icons.js";
import AllowedEmailsPanel from "./AllowedEmailsPanel";

const PRESETS = [
  {
    Icon: Landmark, name: "Bank Statements",
    labelName: "Organizer/Bank-Statements",
    query: "(subject:\"statement\" OR \"account statement\" OR \"e-statement\" OR \"monthly statement\") (bank OR card OR HDFC OR ICICI OR SBI OR AXIS OR \"credit card\" OR HSBC OR \"American Express\") -in:trash -in:draft",
    archive: false, markRead: false,
    desc: "Official monthly bank statements and credit card billing summaries"
  },
  {
    Icon: Receipt, name: "Invoices & Receipts",
    labelName: "Organizer/Invoices",
    query: "(invoice OR receipt OR bill OR transaction OR \"payment receipt\" OR \"tax invoice\" OR \"payment confirmation\" OR \"bill payment\" OR \"subscription invoice\") -subject:statement -in:trash -in:draft",
    archive: false, markRead: false,
    desc: "Payment receipts, customer invoices, purchase confirmations, and transaction alerts"
  },
  {
    Icon: Landmark, name: "GST & Tax",
    labelName: "Organizer/Tax",
    query: "(GST OR TDS OR ITR OR \"income tax\" OR \"e-way bill\" OR GSTIN OR \"tax return\" OR \"advance tax\" OR \"tax filing\" OR \"tax notice\") -in:trash -in:draft",
    archive: false, markRead: false,
    desc: "GST returns, tax filings, TDS certificates, and government tax updates"
  },
  {
    Icon: Plug, name: "Utility Bills & Recharges",
    labelName: "Organizer/Utility-Bills",
    query: "(\"utility bill\" OR \"internet bill\" OR \"mobile bill\" OR \"postpaid\" OR recharge OR electricity OR water OR piped OR broadband OR \"due date\" OR actcorp OR telecom OR Airtel OR Jio) -invoice -receipt -in:trash -in:draft",
    archive: false, markRead: false,
    desc: "Electricity, water, gas, broadband, and postpaid mobile bills"
  },
  {
    Icon: Mail, name: "Newsletters",
    labelName: "Organizer/Newsletters",
    query: "(newsletter OR digest OR \"weekly update\" OR \"mailing list\" OR \"view in browser\" OR \"email preferences\") -subject:invoice -subject:receipt -subject:order -subject:payment -subject:bill -subject:statement -subject:security -subject:OTP -in:trash -in:draft",
    archive: true, markRead: true,
    desc: "Subscribed newsletters, email digests, blog updates — auto-archived & marked read"
  },
  {
    Icon: Target, name: "Promotions & Offers",
    labelName: "Organizer/Promotions",
    query: "category:promotions (\"% off\" OR discount OR coupon OR promo OR \"flash sale\" OR deal OR \"limited time\" OR \"exclusive offer\" OR \"special offer\") -in:trash -in:draft",
    archive: true, markRead: true,
    desc: "Sales, discount codes, coupons, and promotional marketing — auto-archived & marked read"
  },
  {
    Icon: Globe, name: "Social Media",
    labelName: "Organizer/Social",
    query: "category:social OR (linkedin OR twitter OR facebook OR instagram OR youtube OR medium OR substack OR threads) -in:trash -in:draft",
    archive: true, markRead: true,
    desc: "Platform updates, follower alerts, and network activities — auto-archived & marked read"
  },
  {
    Icon: Package, name: "Orders & Shipping",
    labelName: "Organizer/Orders",
    query: "(\"your order\" OR \"order confirmation\" OR \"order #\" OR shipping OR \"tracking number\" OR delivery OR dispatched OR \"out for delivery\" OR \"has been shipped\" OR \"delivered\") -in:trash -in:draft",
    archive: false, markRead: false,
    desc: "E-commerce order confirmations, shipping alerts, and delivery notices"
  },
  {
    Icon: Cpu, name: "SaaS & Tool Alerts",
    labelName: "Organizer/SaaS",
    query: "(github OR slack OR jira OR trello OR linear OR asana OR figma OR vercel OR netlify OR postman) (assigned OR commented OR \"pull request\" OR mention OR notification OR reply OR activity OR alert) -in:trash -in:draft",
    archive: false, markRead: false,
    desc: "Notifications, issue assignments, and task updates from product & dev tools"
  },
  {
    Icon: ShieldAlert, name: "Security & Logins",
    labelName: "Organizer/Security",
    query: "(OTP OR \"verification code\" OR \"password reset\" OR \"confirm email\" OR \"login attempt\" OR \"security alert\" OR 2FA OR \"verification link\" OR \"temporary password\" OR \"secure code\") -in:trash -in:draft",
    archive: false, markRead: false,
    desc: "One-time passwords, login codes, password resets, and security alarms"
  },
  {
    Icon: Briefcase, name: "Meetings & Invites",
    labelName: "Organizer/Meetings",
    query: "(\"calendar invite\" OR \"meeting request\" OR agenda OR \"you've been invited\" OR conference OR webinar OR \"Google Meet\" OR zoom OR \"join the meeting\" OR \"Microsoft Teams\") -in:trash -in:draft",
    archive: false, markRead: false,
    desc: "Calendar invites, Google Meet or Zoom links, and conference agendas"
  },
  {
    Icon: Plane, name: "Travel & Stays",
    labelName: "Organizer/Travel",
    query: "(booking OR reservation OR flight OR hotel OR itinerary OR \"check-in\" OR airbnb OR \"boarding pass\" OR \"your trip\" OR \"e-ticket\" OR makemytrip OR cleartrip OR goibibo OR \"bus ticket\") -in:trash -in:draft",
    archive: false, markRead: false,
    desc: "Flight e-tickets, hotel bookings, stay confirmations, and trip itineraries"
  },
];

const SMTP_PROVIDERS = [
  { id: "resend", label: "Resend", host: "smtp.resend.com", port: "465", secure: true, note: "Username is literally 'resend'; password is a Resend API key (re_...). Verify your domains in Resend and publish SPF/DKIM before sending." },
  { id: "gmail", label: "Gmail", host: "smtp.gmail.com", port: "465", secure: true, note: "Use an App Password (Google Account → Security → App passwords)." },
  { id: "outlook-consumer", label: "Outlook.com / Hotmail", host: "smtp-mail.outlook.com", port: "587", secure: false, note: "Use an Outlook app password (Microsoft account → Security → App passwords), STARTTLS on 587." },
  { id: "outlook", label: "Outlook / Microsoft 365", host: "smtp.office365.com", port: "587", secure: false, note: "Use your account password or an app password." },
  { id: "yahoo", label: "Yahoo", host: "smtp.mail.yahoo.com", port: "465", secure: true, note: "Use an App Password." },
  { id: "zoho", label: "Zoho", host: "smtp.zoho.com", port: "465", secure: true, note: "Use an App Password." },
  { id: "oci", label: "OCI Email Delivery (Ashburn)", host: "smtp.us-ashburn-1.oraclecloud.com", port: "587", secure: false, note: "STARTTLS on 587 (leave TLS unchecked). Use the OCI-generated SMTP credential; each From address must be an approved sender in the region." },
  { id: "custom", label: "Custom / other", host: "", port: "465", secure: true, note: "Enter host and port from your provider." },
];

// Auto-detected from the alias address: prefill host/port for the simple
// "connect any free inbox" flow (Gmail / Outlook / Yahoo / Zoho).
const SMTP_PRESET_BY_DOMAIN = {
  "gmail.com": "gmail", "googlemail.com": "gmail",
  "outlook.com": "outlook-consumer", "hotmail.com": "outlook-consumer", "live.com": "outlook-consumer", "msn.com": "outlook-consumer",
  "yahoo.com": "yahoo", "yahoo.co.uk": "yahoo", "yahoo.ca": "yahoo", "yahoo.com.au": "yahoo", "ymail.com": "yahoo", "rocketmail.com": "yahoo",
  "zoho.com": "zoho", "zoho.in": "zoho", "zoho.eu": "zoho",
};

const StatusIcon = ({ status }) => {
  if (typeof status !== "string") return null;
  if (status.startsWith("Saved")) return <CheckCircle2 size={15} />;
  if (status.startsWith("Error")) return <XCircle size={15} />;
  return null;
};

const Toggle = ({ on, onChange, label }) => (
  <button
    type="button"
    onClick={onChange}
    role="switch"
    aria-checked={!!on}
    aria-label={label}
    style={{
      width: '44px', height: '24px', borderRadius: 'var(--radius-full)', border: 'none', cursor: 'pointer',
      background: on ? 'var(--accent)' : 'var(--glass-border)',
      position: 'relative', transition: `background var(--motion-fast) var(--ease-standard)`, flexShrink: 0
    }}
  >
    <span aria-hidden="true" style={{
      position: 'absolute', top: '3px', width: '18px', height: '18px',
      borderRadius: 'var(--radius-full)', background: 'var(--text-primary)',
      left: on ? '23px' : '3px', transition: `left var(--motion-fast) var(--ease-standard)`
    }} />
  </button>
);

export default function SettingsButtons() {
  const searchParams = useSearchParams();
  const activeAccountId = searchParams.get("account") || "";

  // Same deterministic theme contract as the inbox sidebar: dark on the server,
  // stored preference applied after hydration.
  const [isDarkMode, setIsDarkMode] = useState(true);
  const [activeTab, setActiveTab] = useState("categories");
  useEffect(() => {
    const stored = localStorage.getItem("theme");
    if (stored === "light" || stored === "dark") {
      queueMicrotask(() => setIsDarkMode(stored !== "light"));
    }
  }, []);
  useEffect(() => {
    if (!isDarkMode) {
      document.body.classList.add('light-mode');
      localStorage.setItem("theme", "light");
    } else {
      document.body.classList.remove('light-mode');
      localStorage.setItem("theme", "dark");
    }
  }, [isDarkMode]);

  const [rules, setRules] = useState([]);
  const [loadingRules, setLoadingRules] = useState(true);

  // Audit progress
  const [auditRunning, setAuditRunning] = useState(false);
  const [auditProgress, setAuditProgress] = useState(null);
  const [auditDone, setAuditDone] = useState(false);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditError, setAuditError] = useState(null);

  // Custom rule form
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customName, setCustomName] = useState("");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [customSubject, setCustomSubject] = useState("");
  const [customKeywords, setCustomKeywords] = useState("");
  const [customHasAttachment, setCustomHasAttachment] = useState(false);
  const [customLabel, setCustomLabel] = useState("");
  const [customArchive, setCustomArchive] = useState(false);
  const [customMarkRead, setCustomMarkRead] = useState(false);
  const [showAdvancedQuery, setShowAdvancedQuery] = useState(false);
  const [customRawQuery, setCustomRawQuery] = useState("");
  const [savingCustom, setSavingCustom] = useState(false);

  const buildCustomQuery = () => {
    if (showAdvancedQuery && customRawQuery) return customRawQuery;
    const parts = [];
    if (customFrom) parts.push(`from:${customFrom}`);
    if (customTo) parts.push(`to:${customTo}`);
    if (customSubject) parts.push(`subject:"${customSubject}"`);
    if (customKeywords) parts.push(customKeywords);
    if (customHasAttachment) parts.push("has:attachment");
    parts.push("-in:trash -in:draft");
    return parts.join(" ");
  };

  // Signature
  const [signatureStatus, setSignatureStatus] = useState("Save");
  const signatureEditor = useEditor({
    extensions: [StarterKit, Underline],
    editorProps: { attributes: { class: 'lm-editor', style: 'min-height:100px;' } },
  });
  useEffect(() => {
    fetch("/api/user/signature").then(r => r.json()).then(d => {
      if (d.signature && signatureEditor) {
        const isHTML = /<[a-z][\s\S]*>/i.test(d.signature);
        signatureEditor.commands.setContent(isHTML ? d.signature : d.signature.replace(/\n/g, '<br>'), false);
      }
    }).catch(console.error);
  }, [signatureEditor]);

  // Alias + SMTP credentials
  const [aliasName, setAliasName] = useState("");
  const [aliasEmail, setAliasEmail] = useState("");
  const [aliasStatus, setAliasStatus] = useState("Add Alias");
  const [accounts, setAccounts] = useState([]);
  const [aliasAccountId, setAliasAccountId] = useState("");
  const [aliasType, setAliasType] = useState("AUTO");
  const [sesDomains, setSesDomains] = useState([]);
  const [aliasSmtp, setAliasSmtp] = useState({ host: "", port: "465", secure: true, authUser: "", secret: "" });
  const [aliasCredentialId, setAliasCredentialId] = useState("");
  const [credentials, setCredentials] = useState([]);
  const [smtpForm, setSmtpForm] = useState({ label: "", host: "", port: "465", secure: true, authUser: "", secret: "" });
  const [smtpProvider, setSmtpProvider] = useState("custom");
  const [editingCredentialId, setEditingCredentialId] = useState(null);
  const [bccSelf, setBccSelf] = useState(true);
  const [smtpStatus, setSmtpStatus] = useState("Save SMTP credential");
  const [aliases, setAliases] = useState([]);
  const [aliasError, setAliasError] = useState("");
  const [sesPlatformConfigured, setSesPlatformConfigured] = useState(false);
  const [editingAliasId, setEditingAliasId] = useState("");
  const [relinkMode, setRelinkMode] = useState("SES"); // GMAIL_HOSTED | SMTP | SES
  const [relinkCredentialId, setRelinkCredentialId] = useState("");
  const [relinkStatus, setRelinkStatus] = useState("");

  // Labels & tags — these are Gmail labels, not Linear Mail metadata.
  const [labels, setLabels] = useState([]);
  const [loadingLabels, setLoadingLabels] = useState(false);
  const [labelsError, setLabelsError] = useState("");
  const [newLabelName, setNewLabelName] = useState("");
  const [creatingLabel, setCreatingLabel] = useState(false);
  const [labelNotice, setLabelNotice] = useState(null);

  const loadAliases = async (accountId) => {
    if (!accountId) return;
    try {
      const res = await fetch(`/api/gmail/alias?accountId=${accountId}`);
      const data = await res.json();
      setAliases(data.aliases || []);
      setAliasError(data.importError || "");
      setSesPlatformConfigured(Boolean(data.sesPlatformConfigured));
      setSesDomains(data.sesDomains || []);
    } catch {
      setAliasError("Could not load aliases");
    }
  };

  useEffect(() => {
    fetch("/api/gmail/accounts").then(r => r.json()).then(d => {
      const list = d.accounts || [];
      setAccounts(list);
      setAliasAccountId(current => current || list[0]?.id || "");
    }).catch(console.error);
    fetch("/api/settings/smtp").then(r => r.json()).then(d => {
      setCredentials(d.credentials || []);
      setAliasCredentialId(current => current || d.credentials?.[0]?.id || "");
    }).catch(() => {});
  }, []);

  useEffect(() => {
    fetch("/api/user/preferences").then(r => r.json()).then(d => setBccSelf(!!d.smtpBccSelf)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!aliasAccountId) return;
    let live = true;
    fetch(`/api/gmail/alias?accountId=${aliasAccountId}`)
      .then(r => r.json())
      .then(d => {
        if (!live) return;
        setAliases(d.aliases || []);
        setAliasError(d.importError || "");
        setSesPlatformConfigured(Boolean(d.sesPlatformConfigured));
        setSesDomains(d.sesDomains || []);
      })
      .catch(() => { if (live) setAliasError("Could not load aliases"); });
    return () => { live = false; };
  }, [aliasAccountId]);

  // Simple alias flow: as the address is typed, detect its mailbox type
  // and prefill the SMTP fields for non-SES, non-Gmail domains.
  const aliasDomain = aliasEmail.split("@").pop().trim().toLowerCase();
  const isGoogleAliasDomain = aliasDomain === "gmail.com" || aliasDomain === "googlemail.com" || aliasDomain.endsWith(".gmail.com");
  const isSesAliasDomain = sesDomains.includes(aliasDomain);
  const needsInlineSmtp = aliasType === "AUTO" && aliasEmail.includes("@") && !isGoogleAliasDomain && !isSesAliasDomain;
  const aliasPreset = SMTP_PROVIDERS.find(p => p.id === SMTP_PRESET_BY_DOMAIN[aliasDomain]) || null;
  const handleAliasEmailChange = (value) => {
    setAliasEmail(value);
    const domain = value.split("@").pop().trim().toLowerCase();
    const preset = SMTP_PROVIDERS.find(p => p.id === SMTP_PRESET_BY_DOMAIN[domain]);
    if (preset) {
      setAliasSmtp(prev => ({ host: preset.host, port: preset.port, secure: preset.secure, authUser: value, secret: prev.secret }));
    }
  };

  // GET /api/gmail/labels returns user-created labels only, each with Gmail's
  // own colour. `isCurrent` guards against a slow response from an account the
  // owner has since switched away from.
  const loadLabels = async (accountId, isCurrent = () => true) => {
    if (!accountId) return;
    setLoadingLabels(true);
    try {
      const res = await fetch(`/api/gmail/labels?accountId=${encodeURIComponent(accountId)}`);
      if (!res.ok) throw new Error(`Labels request failed (${res.status})`);
      const data = await res.json();
      if (!isCurrent()) return;
      setLabels(Array.isArray(data.labels) ? data.labels : []);
      setLabelsError("");
    } catch {
      if (!isCurrent()) return;
      setLabels([]);
      setLabelsError("Could not load labels for this account.");
    } finally {
      if (isCurrent()) setLoadingLabels(false);
    }
  };

  useEffect(() => {
    if (!aliasAccountId) return;
    let live = true;
    // Defer every state write into the async callback (queueMicrotask), so the
    // effect body itself never calls setState — no react-hooks/set-state-in-effect.
    queueMicrotask(() => { loadLabels(aliasAccountId, () => live); });
    return () => { live = false; };
  }, [aliasAccountId]);

  const handleCreateLabel = async (e) => {
    e.preventDefault();
    const name = newLabelName.trim();
    if (!name || !aliasAccountId) return;
    setCreatingLabel(true);
    setLabelNotice(null);
    try {
      const res = await fetch("/api/gmail/labels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: aliasAccountId, name }),
      });
      const data = await res.json();
      if (!res.ok || !data.label) throw new Error(data.error || "Could not create label");
      setNewLabelName("");
      setLabelNotice({ kind: "success", text: `Created "${data.label.name || name}".` });
      await loadLabels(aliasAccountId);
    } catch (err) {
      setLabelNotice({ kind: "error", text: err?.message || "Could not create label." });
    } finally {
      setCreatingLabel(false);
    }
  };

  async function fetchRules() {
    setLoadingRules(true);
    try {
      const res = await fetch("/api/gmail/rules");
      const data = await res.json();
      const fetchedRules = data.rules || [];

      // Auto-sync existing preset rules with codebase definitions (e.g., new exclusions)
      const updatedRules = await Promise.all(
        fetchedRules.map(async (rule) => {
          const preset = PRESETS.find((p) => p.labelName === rule.labelName);
          if (
            preset &&
            (rule.query !== preset.query ||
              rule.archive !== preset.archive ||
              rule.markRead !== preset.markRead)
          ) {
            try {
              const syncRes = await fetch("/api/gmail/rules", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  id: rule.id,
                  query: preset.query,
                  archive: preset.archive,
                  markRead: preset.markRead,
                }),
              });
              if (syncRes.ok) {
                const syncData = await syncRes.json();
                return syncData.rule;
              }
            } catch (syncErr) {
              console.error(`Failed to sync preset rule ${rule.labelName}:`, syncErr);
            }
          }
          return rule;
        })
      );

      setRules(updatedRules);
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingRules(false);
    }
  }

  useEffect(() => {
    const timerId = setTimeout(() => { fetchRules(); }, 0);
    return () => clearTimeout(timerId);
  }, []);

  const isPresetActive = (preset) =>
    rules.some(r => r.labelName === preset.labelName && r.enabled);

  const togglePreset = async (preset) => {
    const existing = rules.find(r => r.labelName === preset.labelName);
    if (existing) {
      const res = await fetch("/api/gmail/rules", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: existing.id,
          enabled: !existing.enabled,
          query: preset.query,
          archive: preset.archive,
          markRead: preset.markRead
        })
      });
      const data = await res.json();
      setRules(prev => prev.map(r => r.id === existing.id ? data.rule : r));
    } else {
      const res = await fetch("/api/gmail/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: preset.name,
          query: preset.query,
          labelName: preset.labelName,
          archive: preset.archive,
          markRead: preset.markRead
        })
      });
      const data = await res.json();
      setRules(prev => [...prev, data.rule]);
    }
  };

  const deleteRule = async (id) => {
    await fetch("/api/gmail/rules", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id })
    });
    setRules(prev => prev.filter(r => r.id !== id));
  };

  const addCustomRule = async (e) => {
    e.preventDefault();
    const query = buildCustomQuery();
    if (!query.replace("-in:trash -in:draft", "").trim()) {
      alert("Add at least one condition (From, To, Subject, or Keywords).");
      return;
    }
    setSavingCustom(true);
    try {
      const res = await fetch("/api/gmail/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: customName, query, labelName: customLabel, archive: customArchive, markRead: customMarkRead })
      });
      const data = await res.json();
      setRules(prev => [...prev, data.rule]);
      setCustomName(""); setCustomFrom(""); setCustomTo(""); setCustomSubject("");
      setCustomKeywords(""); setCustomHasAttachment(false); setCustomLabel("");
      setCustomArchive(false); setCustomMarkRead(false); setCustomRawQuery("");
      setShowCustomForm(false);
    } catch (e) { console.error(e); }
    finally { setSavingCustom(false); }
  };

  const runAudit = async () => {
    const enabled = rules.filter(r => r.enabled);
    if (enabled.length === 0) {
      alert("Turn on at least one rule first.");
      return;
    }
    setAuditRunning(true);
    setAuditDone(false);
    setAuditError(null);
    setAuditTotal(0);
    let cursor = null;
    let total = 0;
    try {
      while (true) {
        const res = await fetch("/api/gmail/audit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accountId: activeAccountId, cursor })
        });
        if (!res.ok) throw new Error("Chunk failed");
        const data = await res.json();
        total += data.processed || 0;
        setAuditTotal(total);
        if (data.done) break;
        setAuditProgress({
          ruleName: data.ruleName,
          current: data.currentRuleIndex,
          total: data.totalRules
        });
        cursor = data.cursor;
      }
      setAuditDone(true);
    } catch (e) {
      console.error(e);
      setAuditError("Something went wrong. Try again.");
    } finally {
      setAuditRunning(false);
      setAuditProgress(null);
    }
  };

  const handleSaveSignature = async (e) => {
    e.preventDefault();
    setSignatureStatus("Saving…");
    try {
      const signature = signatureEditor?.getHTML() || '';
      await fetch("/api/user/signature", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signature })
      });
      setSignatureStatus("Saved");
      setTimeout(() => setSignatureStatus("Save"), 3000);
    } catch {
      setSignatureStatus("Error");
      setTimeout(() => setSignatureStatus("Save"), 3000);
    }
  };

  const handleAddAlias = async (e) => {
    e.preventDefault();
    setAliasStatus("Adding…");
    try {
      const res = await fetch("/api/gmail/alias", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: aliasAccountId, email: aliasEmail, displayName: aliasName,
          type: aliasType === "SES" ? "SMTP" : aliasType,
          smtpCredentialId: aliasType === "SMTP" ? aliasCredentialId : null,
          ...(needsInlineSmtp ? { smtp: { host: aliasSmtp.host, port: Number(aliasSmtp.port), secure: aliasSmtp.secure, authUser: aliasSmtp.authUser || aliasEmail, secret: aliasSmtp.secret } } : {}),
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      setAliasStatus("Saved — select it from the composer's From list");
      setAliasName(""); setAliasEmail("");
      setAliasSmtp({ host: "", port: "465", secure: true, authUser: "", secret: "" });
      loadAliases(aliasAccountId);
      setTimeout(() => setAliasStatus("Add Alias"), 5000);
    } catch (e) {
      setAliasStatus(`Error: ${e.message}`);
      setTimeout(() => setAliasStatus("Add Alias"), 4000);
    }
  };

  const handleRelinkAlias = async (alias) => {
    setRelinkStatus("Saving…");
    try {
      const res = await fetch("/api/gmail/alias", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          aliasId: alias.id,
          type: relinkMode === "SES" ? "SMTP" : relinkMode,
          smtpCredentialId: relinkMode === "SMTP" ? relinkCredentialId || null : null,
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      setRelinkStatus("Saved — send path updated");
      setEditingAliasId("");
      loadAliases(aliasAccountId);
      setTimeout(() => setRelinkStatus(""), 4000);
    } catch (e) {
      setRelinkStatus(`Error: ${e.message}`);
    }
  };

  const handleSaveSmtp = async (e) => {
    e.preventDefault();
    setSmtpStatus("Saving…");
    try {
      const res = await fetch("/api/settings/smtp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...smtpForm, port: Number(smtpForm.port), accountId: aliasAccountId || null }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      setCredentials(prev => [data.credential, ...prev]);
      setAliasCredentialId(data.credential.id);
      setSmtpForm({ label: "", host: "", port: "465", secure: true, authUser: "", secret: "" });
      setSmtpStatus("Saved — secret encrypted");
      setTimeout(() => setSmtpStatus("Save SMTP credential"), 5000);
    } catch (e) {
      setSmtpStatus(`Error: ${e.message}`);
      setTimeout(() => setSmtpStatus("Save SMTP credential"), 5000);
    }
  };

  const enabledCount = rules.filter(r => r.enabled).length;
  const customRules = rules.filter(r => !PRESETS.some(p => p.labelName === r.labelName));

  const TABS = [
    { id: "categories", label: "Smart Categories", icon: Target },
    { id: "rules", label: "Custom Rules", icon: SlidersHorizontal },
    { id: "labels", label: "Labels & tags", icon: Tag },
    { id: "audit", label: "Run Audit", icon: Play },
    { id: "signature", label: "Signature", icon: Mail },
    { id: "identities", label: "Identities & SMTP", icon: UserPlus },
    { id: "access", label: "Sign-in access", icon: ShieldAlert },
    { id: "preferences", label: "Preferences", icon: SlidersHorizontal },
  ];

  // activeTab state (declared here so it's available in render; initialized once)
  // (moved below hooks is not possible; use lazy init via useState at top — see note)

  return (
    <div className="settings-layout" style={{ display: 'flex', gap: '24px', alignItems: 'flex-start', flexWrap: 'wrap' }}>
      {/* Side menu */}
      <nav aria-label="Settings sections" className="glass-panel" style={{ flex: '0 0 220px', padding: '12px', display: 'flex', flexDirection: 'column', gap: '4px', position: 'sticky', top: '16px' }}>
        <h2 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '8px', padding: '4px 8px' }}>Settings</h2>
        {TABS.map(t => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              aria-current={active ? "page" : undefined}
              style={{
                display: 'flex', alignItems: 'center', gap: '10px',
                padding: '10px 12px', borderRadius: '8px', border: 'none', cursor: 'pointer', textAlign: 'left', width: '100%',
                background: active ? 'var(--accent-soft)' : 'transparent',
                color: active ? 'var(--accent)' : 'var(--text-secondary)',
                fontWeight: active ? 600 : 400, fontSize: '0.9rem',
              }}
            >
              <Icon size={16} /> {t.label}
            </button>
          );
        })}
        <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px solid var(--glass-border)' }}>
          <button
            type="button"
            onClick={() => setIsDarkMode(v => !v)}
            aria-label={isDarkMode ? "Switch to light theme" : "Switch to dark theme"}
            title={isDarkMode ? "Switch to light theme" : "Switch to dark theme"}
            style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px', borderRadius: '8px', border: 'none', cursor: 'pointer', width: '100%', background: 'transparent', color: 'var(--text-secondary)', fontSize: '0.9rem' }}
          >
            {isDarkMode ? <Sun size={16} /> : <Moon size={16} />} {isDarkMode ? "Light mode" : "Dark mode"}
          </button>
          <Link href="/inbox" style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px', borderRadius: '8px', color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '0.9rem' }}>
            <ChevronLeft size={16} /> Back to Inbox
          </Link>
        </div>
      </nav>

      {/* Content area */}
      <div style={{ flex: '1 1 480px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: '24px' }}>

      {/* Theme toggle removed from here (moved to sidebar) */}

      {/* ── Section 1: Preset Categories ── */}
      {activeTab === "categories" && (
      <section id="organize-categories" className="glass-panel" style={{ padding: '32px' }}>
        <h3 style={{ fontSize: '1.4rem', marginBottom: '6px' }}>Smart Categories</h3>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '24px', fontSize: '0.95rem' }}>
          Toggle categories on. When you run the audit, Linear Mail labels every matching email in your inbox history and can auto-archive the noisy ones.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '12px' }}>
          {PRESETS.map(preset => {
            const active = isPresetActive(preset);
            return (
              <div key={preset.labelName} style={{
                display: 'flex', alignItems: 'flex-start', gap: '14px',
                padding: '16px', borderRadius: '12px',
                background: active ? 'var(--accent-soft)' : 'var(--glass-bg)',
                border: `1px solid ${active ? 'var(--accent-border)' : 'var(--glass-border)'}`,
                transition: 'all 0.2s'
              }}>
                <span aria-hidden="true" style={{ width: '36px', height: '36px', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 'var(--radius-md)', background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                  <preset.Icon size={18} />
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: '0.95rem', marginBottom: '4px' }}>{preset.name}</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '10px', lineHeight: '1.4' }}>{preset.desc}</div>
                  {active && (
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '8px' }}>
                      {preset.archive && <span style={{ fontSize: '0.72rem', background: 'var(--accent-soft)', color: 'var(--accent)', borderRadius: 'var(--radius-sm)', padding: '2px 7px' }}>Auto-archive</span>}
                      {preset.markRead && <span style={{ fontSize: '0.72rem', background: 'var(--accent-soft)', color: 'var(--accent)', borderRadius: 'var(--radius-sm)', padding: '2px 7px' }}>Mark read</span>}
                    </div>
                  )}
                </div>
                <Toggle on={active} onChange={() => togglePreset(preset)} label={`${active ? 'Disable' : 'Enable'} ${preset.name}`} />
              </div>
            );
          })}
        </div>
      </section>
      )}

      {/* ── Section 2: Custom Rules ── */}
      {activeTab === "rules" && (
      <section className="glass-panel" style={{ padding: '32px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <div>
            <h3 style={{ fontSize: '1.4rem', marginBottom: '4px' }}>Custom Rules</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Any Gmail search query — apply a label, archive, or mark read.</p>
          </div>
          <button
            onClick={() => setShowCustomForm(v => !v)}
            className="btn-primary"
            style={{ padding: '8px 20px', fontSize: '0.9rem', whiteSpace: 'nowrap' }}
          >
            <Plus size={15} /> Add Rule
          </button>
        </div>

        {showCustomForm && (
          <form onSubmit={addCustomRule} style={{ background: 'var(--glass-bg)', border: '1px solid var(--glass-border)', borderRadius: '12px', padding: '20px', marginBottom: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>Rule name *</label>
                <input value={customName} onChange={e => setCustomName(e.target.value)} required placeholder="e.g. Client Emails" style={inputStyle} />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>Label to apply *</label>
                <input value={customLabel} onChange={e => setCustomLabel(e.target.value)} required placeholder="e.g. Clients/Important" style={inputStyle} />
              </div>
            </div>

            {!showAdvancedQuery ? (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>From contains</label>
                    <input value={customFrom} onChange={e => setCustomFrom(e.target.value)} placeholder="e.g. newsletter@company.com" style={inputStyle} />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>To contains</label>
                    <input value={customTo} onChange={e => setCustomTo(e.target.value)} placeholder="e.g. me@mycompany.com" style={inputStyle} />
                  </div>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>Subject contains</label>
                  <input value={customSubject} onChange={e => setCustomSubject(e.target.value)} placeholder="e.g. invoice" style={inputStyle} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>Keywords (any of these words appear anywhere)</label>
                  <input value={customKeywords} onChange={e => setCustomKeywords(e.target.value)} placeholder="e.g. refund OR cancellation OR dispute" style={inputStyle} />
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.9rem', cursor: 'pointer' }}>
                  <input type="checkbox" checked={customHasAttachment} onChange={e => setCustomHasAttachment(e.target.checked)} />
                  Has attachment
                </label>
                {(customFrom || customTo || customSubject || customKeywords || customHasAttachment) && (
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', background: 'var(--surface-hover)', borderRadius: 'var(--radius-sm)', padding: '8px 12px', fontFamily: 'monospace', wordBreak: 'break-all' }}>
                    Query: {buildCustomQuery()}
                  </div>
                )}
              </>
            ) : (
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                  Raw Gmail query — <a href="https://support.google.com/mail/answer/7190" target="_blank" rel="noreferrer" style={{ color: 'var(--accent)', display: 'inline-flex', alignItems: 'center', gap: '2px' }}>syntax guide <ArrowRight size={12} /></a>
                </label>
                <input value={customRawQuery} onChange={e => setCustomRawQuery(e.target.value)} placeholder='from:client@company.com OR subject:"project update"' style={inputStyle} />
              </div>
            )}

            <button type="button" onClick={() => setShowAdvancedQuery(v => !v)} style={{ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: '4px', background: 'none', border: 'none', color: 'var(--accent)', fontSize: '0.82rem', cursor: 'pointer', padding: 0 }}>
              {showAdvancedQuery ? <><ChevronLeft size={13} /> Use condition builder</> : <>Advanced: write raw query <ArrowRight size={13} /></>}
            </button>

            <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.9rem', cursor: 'pointer' }}>
                <Toggle on={customArchive} onChange={() => setCustomArchive(v => !v)} label="Archive matching mail" />
                Archive (remove from inbox)
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.9rem', cursor: 'pointer' }}>
                <Toggle on={customMarkRead} onChange={() => setCustomMarkRead(v => !v)} label="Mark matching mail as read" />
                Mark as read
              </label>
            </div>
            <div style={{ display: 'flex', gap: '10px' }}>
              <button type="submit" disabled={savingCustom} className="btn-primary" style={{ padding: '8px 20px', fontSize: '0.9rem' }}>
                {savingCustom ? "Saving…" : "Save Rule"}
              </button>
              <button type="button" onClick={() => setShowCustomForm(false)} style={{ padding: '8px 20px', fontSize: '0.9rem', background: 'transparent', border: '1px solid var(--glass-border)', borderRadius: '8px', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                Cancel
              </button>
            </div>
          </form>
        )}

        {loadingRules ? (
          <div style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Loading…</div>
        ) : customRules.length === 0 ? (
          <div style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', padding: '16px 0' }}>No custom rules yet. Add one above.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {customRules.map(rule => (
              <div key={rule.id} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px 16px', borderRadius: 'var(--radius-md)', background: rule.enabled ? 'var(--accent-soft)' : 'var(--glass-bg)', border: `1px solid ${rule.enabled ? 'var(--accent-border)' : 'var(--glass-border)'}` }}>
                <Toggle on={rule.enabled} label={`${rule.enabled ? 'Disable' : 'Enable'} ${rule.name}`} onChange={async () => {
                  const res = await fetch("/api/gmail/rules", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: rule.id, enabled: !rule.enabled }) });
                  const data = await res.json();
                  setRules(prev => prev.map(r => r.id === rule.id ? data.rule : r));
                }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{rule.name}</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{rule.query}</div>
                </div>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', background: 'var(--glass-border)', borderRadius: '4px', padding: '2px 8px', whiteSpace: 'nowrap' }}>{rule.labelName}</span>
                {rule.archive && <span style={{ fontSize: '0.72rem', color: 'var(--accent)' }}>archive</span>}
                {rule.markRead && <span style={{ fontSize: '0.72rem', color: 'var(--accent)' }}>mark read</span>}
                <button onClick={() => deleteRule(rule.id)} aria-label={`Delete rule ${rule.name}`} style={{ background: 'none', border: 'none', color: 'var(--danger)', cursor: 'pointer', padding: '4px', flexShrink: 0, display: 'inline-flex' }} title="Delete rule"><X size={16} /></button>
              </div>
            ))}
          </div>
        )}
      </section>
      )}

      {/* ── Section 3: Labels & tags ── */}
      {activeTab === "labels" && (
      <section id="labels-and-tags" className="glass-panel" style={{ padding: '32px' }}>
        <h3 style={{ fontSize: '1.4rem', marginBottom: '6px', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
          <Tag size={20} /> Labels &amp; tags
        </h3>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', marginBottom: '24px', lineHeight: 1.6, maxWidth: '680px' }}>
          Tags on messages are <strong style={{ color: 'var(--text-primary)' }}>Gmail labels</strong>, including the <code>Organizer/*</code> labels. The coloured chips on each email in the inbox are these labels, shown in Gmail&apos;s own colours. The Smart Categories and Custom Rules sections above assign them through the Gmail API; running the audit applies enabled rules to past mail.
        </p>

        <div style={{ display: 'flex', alignItems: 'flex-end', gap: '12px', flexWrap: 'wrap', marginBottom: '16px' }}>
          <div style={{ flex: '1 1 260px', minWidth: 0 }}>
            <label htmlFor="labels-account" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>Connected account</label>
            <select id="labels-account" value={aliasAccountId} onChange={e => setAliasAccountId(e.target.value)} style={inputStyle} disabled={accounts.length === 0}>
              {accounts.length === 0 && <option value="">No connected accounts</option>}
              {accounts.map(a => <option key={a.id} value={a.id}>{a.email}</option>)}
            </select>
          </div>
          <button
            type="button"
            onClick={() => loadLabels(aliasAccountId)}
            disabled={!aliasAccountId || loadingLabels}
            aria-label="Reload labels"
            title="Reload labels"
            style={{ width: '40px', height: '40px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, background: 'var(--glass-bg)', border: '1px solid var(--glass-border)', borderRadius: '8px', color: 'var(--text-secondary)', cursor: 'pointer', padding: 0 }}
          >
            <Refresh size={16} />
          </button>
        </div>

        {labelNotice && (
          <div
            role={labelNotice.kind === "error" ? "alert" : "status"}
            style={{
              marginBottom: '16px', padding: '10px 14px', borderRadius: 'var(--radius-md)', fontSize: '0.9rem',
              display: 'flex', alignItems: 'center', gap: '8px',
              background: labelNotice.kind === "error" ? 'var(--danger-soft)' : 'var(--success-soft)',
              border: `1px solid ${labelNotice.kind === "error" ? 'var(--danger)' : 'var(--success)'}`,
              color: labelNotice.kind === "error" ? 'var(--danger)' : 'var(--success)',
            }}
          >
            {labelNotice.kind === "error" ? <XCircle size={16} /> : <CheckCircle2 size={16} />}
            {labelNotice.text}
          </div>
        )}

        <form onSubmit={handleCreateLabel} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '24px' }}>
          <label htmlFor="new-label-name" className="sr-only">New label name</label>
          <input
            id="new-label-name"
            value={newLabelName}
            onChange={e => setNewLabelName(e.target.value)}
            placeholder="e.g. Clients/Important or Renewals"
            disabled={!aliasAccountId || creatingLabel}
            style={{ ...inputStyle, flex: '1 1 260px' }}
          />
          <button type="submit" className="btn-primary" disabled={creatingLabel || !aliasAccountId || !newLabelName.trim()} style={{ padding: '8px 20px', fontSize: '0.9rem' }}>
            <Plus size={15} /> {creatingLabel ? "Creating…" : "Create label"}
          </button>
        </form>

        {loadingLabels ? (
          <div role="status" style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Loading labels…</div>
        ) : labelsError ? (
          <div role="alert" style={{ padding: '14px 18px', borderRadius: 'var(--radius-md)', background: 'var(--danger-soft)', border: '1px solid var(--danger)', color: 'var(--danger)', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <XCircle size={16} /> {labelsError}
          </div>
        ) : labels.length === 0 ? (
          <div style={{ padding: '16px', borderRadius: 'var(--radius-md)', background: 'var(--glass-bg)', border: '1px solid var(--glass-border)', color: 'var(--text-secondary)', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Tag size={18} /> No user labels on this account yet. Create one above, or enable a rule and run the audit — rules create their <code>Organizer/*</code> labels automatically.
          </div>
        ) : (
          <>
            <h4 style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginBottom: '10px' }}>Labels on this account ({labels.length})</h4>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '320px', overflowY: 'auto' }}>
              {labels.map(label => (
                <li key={label.id} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '8px 12px', border: '1px solid var(--glass-border)', borderRadius: '8px', background: 'var(--glass-bg)', minWidth: 0 }}>
                  <span className="lm-chip" title={label.name} style={labelChipStyle(label)}>{label.name}</span>
                  {label.name?.startsWith('Organizer/') && (
                    <span style={{ marginLeft: 'auto', fontSize: '0.75rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', flexShrink: 0 }}>Rule</span>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}

        <p style={{ marginTop: '20px', fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
          To assign a label to mail, use the <a href="#organize-categories" style={{ color: 'var(--accent)', display: 'inline-flex', alignItems: 'center', gap: '2px' }}>Smart Categories / Custom Rules above <ArrowRight size={12} /></a>, then run the audit. Labels can be created here; renaming and deleting them is done in Gmail.
        </p>
      </section>
      )}

      {/* ── Section 4: Run Audit ── */}
      {activeTab === "audit" && (
      <section className="glass-panel" style={{ padding: '32px' }}>
        <h3 style={{ fontSize: '1.4rem', marginBottom: '6px' }}>Run Retroactive Audit</h3>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', marginBottom: '24px' }}>
          Scans your <strong>entire inbox history</strong> and applies all enabled rules. Processes 200 emails per batch — safe on any inbox size, no timeouts.
          Currently <strong style={{ color: 'var(--text-primary)' }}>{enabledCount} rule{enabledCount !== 1 ? 's' : ''}</strong> enabled.
        </p>

        {auditRunning && auditProgress && (
          <div style={{ marginBottom: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '0.9rem' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Applying <strong style={{ color: 'var(--text-primary)' }}>{auditProgress.ruleName}</strong>…</span>
              <span style={{ color: 'var(--text-secondary)' }}>Rule {auditProgress.current} / {auditProgress.total}</span>
            </div>
            <div style={{ height: '6px', borderRadius: '3px', background: 'var(--glass-border)', overflow: 'hidden' }}>
              <div style={{ height: '100%', borderRadius: '3px', background: 'var(--accent)', width: `${Math.round((auditProgress.current / auditProgress.total) * 100)}%`, transition: 'width 0.4s' }} />
            </div>
            <div style={{ marginTop: '8px', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{auditTotal.toLocaleString()} emails processed so far…</div>
          </div>
        )}

        {auditDone && (
          <div role="status" style={{ marginBottom: '20px', padding: '14px 18px', borderRadius: 'var(--radius-md)', background: 'var(--success-soft)', border: '1px solid var(--success)', color: 'var(--success)', fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <CheckCircle2 size={16} /> Audit complete — <strong>{auditTotal.toLocaleString()}</strong> email{auditTotal !== 1 ? 's' : ''} organised across {enabledCount} rule{enabledCount !== 1 ? 's' : ''}.
          </div>
        )}

        {auditError && (
          <div role="alert" style={{ marginBottom: '20px', padding: '14px 18px', borderRadius: 'var(--radius-md)', background: 'var(--danger-soft)', border: '1px solid var(--danger)', fontSize: '0.9rem', color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <XCircle size={16} /> {auditError}
          </div>
        )}

        <button
          onClick={runAudit}
          disabled={auditRunning || enabledCount === 0}
          className="btn-primary"
          style={{ background: 'var(--success)', color: 'var(--on-accent)', opacity: (auditRunning || enabledCount === 0) ? 0.6 : 1 }}
        >
          <Play size={15} />
          {auditRunning ? `Processing… (${auditTotal.toLocaleString()} done)` : 'Run Audit Now'}
        </button>
        {enabledCount === 0 && <p style={{ marginTop: '10px', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Enable at least one category or custom rule first.</p>}
      </section>
      )}

      {/* ── Section 5: Signature ── */}
      {activeTab === "signature" && (
      <section className="glass-panel" style={{ padding: '32px' }}>
        <h3 style={{ fontSize: '1.4rem', marginBottom: '6px' }}>Email Signature</h3>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '20px', fontSize: '0.95rem' }}>Appended to every email sent from Linear Mail.</p>
        <form onSubmit={handleSaveSignature} style={{ display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: '480px' }}>
          <div style={{ border: '1px solid var(--glass-border)', borderRadius: '8px', overflow: 'hidden', background: 'var(--bg-surface)' }}>
            <div style={{ display: 'flex', gap: '4px', padding: '6px 10px', borderBottom: '1px solid var(--glass-border)', background: 'var(--glass-bg)' }}>
              {[['bold','B'],['italic','I'],['underline','U']].map(([cmd, label]) => (
                <button key={cmd} type="button"
                  onMouseDown={e => { e.preventDefault(); signatureEditor?.chain().focus()[`toggle${cmd.charAt(0).toUpperCase()+cmd.slice(1)}`]().run(); }}
                  aria-label={label}
                  aria-pressed={!!signatureEditor?.isActive(cmd)}
                  style={{ background: signatureEditor?.isActive(cmd) ? 'var(--accent)' : 'transparent', color: signatureEditor?.isActive(cmd) ? 'var(--on-accent)' : 'var(--text-primary)', border: '1px solid var(--glass-border)', borderRadius: 'var(--radius-sm)', padding: '2px 9px', cursor: 'pointer', fontWeight: 700, fontSize: '0.85rem' }}>
                  {label}
                </button>
              ))}
            </div>
            <EditorContent editor={signatureEditor} />
          </div>
          <button type="submit" className="btn-primary" style={{ alignSelf: 'flex-start', padding: '8px 24px' }}>
            <StatusIcon status={signatureStatus} />
            {signatureStatus}
          </button>
        </form>
      </section>
      )}

      {/* ── Section 6: Send-As Alias ── */}
      {activeTab === "identities" && (
      <section className="glass-panel" style={{ padding: '32px' }}>
        <h3 style={{ fontSize: '1.4rem', marginBottom: '6px' }}>From identities & SMTP</h3>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '20px', fontSize: '0.95rem' }}>
          Aliases are stored by Linear Mail, not in Gmail Send-as (which Google retires in January 2027). Gmail-hosted aliases send through the Gmail API; domain aliases use an SMTP credential or the Amazon SES platform path. From identities are sender addresses only — they do not create Gmail labels; manage those in <a href="#labels-and-tags" style={{ color: 'var(--accent)' }}>Labels &amp; tags</a>.
        </p>
        <form onSubmit={handleAddAlias} style={{ display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: '480px' }}>
          <div>
            <label htmlFor="alias-account" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>Connected account</label>
            <select id="alias-account" value={aliasAccountId} onChange={e => setAliasAccountId(e.target.value)} required style={inputStyle}>
              {accounts.map(a => <option key={a.id} value={a.id}>{a.email}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="alias-name" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>Display name</label>
            <input id="alias-name" value={aliasName} onChange={e => setAliasName(e.target.value)} required placeholder="e.g. Nitesh — Nanoliss" style={inputStyle} />
          </div>
          <div>
            <label htmlFor="alias-email" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>Email address</label>
            <input id="alias-email" type="email" value={aliasEmail} onChange={e => handleAliasEmailChange(e.target.value)} required placeholder="e.g. hello@nanoliss.com, priya@nanoliss.com, you@outlook.com" style={inputStyle} />
            {aliasEmail.includes("@") && (
              <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                {isGoogleAliasDomain
                  ? "Gmail address — sends through Google (Gmail API)."
                  : isSesAliasDomain
                    ? `Your domain — sends via Amazon SES${sesPlatformConfigured ? "" : " (not provisioned on the server yet)"}. No setup needed for any address on this domain.`
                    : aliasPreset
                      ? `${aliasPreset.label} mailbox — add its app password below to connect it.`
                      : "Other domain — add its SMTP app password below, or pick a saved credential under “Send through”."}
              </p>
            )}
          </div>
          {needsInlineSmtp && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: '12px', border: '1px solid var(--glass-border)', borderRadius: '8px' }}>
              <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>Connect {aliasPreset ? `${aliasPreset.label} mailbox` : "this mailbox"} — app password</div>
              {aliasPreset?.note && <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', margin: 0 }}>{aliasPreset.note}</p>}
              <div style={{ display: 'flex', gap: '12px' }}>
                <div style={{ flex: 2 }}>
                  <label htmlFor="alias-smtp-host" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>SMTP host</label>
                  <input id="alias-smtp-host" value={aliasSmtp.host} onChange={e => setAliasSmtp(s => ({ ...s, host: e.target.value }))} required style={inputStyle} placeholder="smtp-mail.outlook.com" />
                </div>
                <div style={{ flex: 1 }}>
                  <label htmlFor="alias-smtp-port" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>Port</label>
                  <input id="alias-smtp-port" type="number" value={aliasSmtp.port} onChange={e => setAliasSmtp(s => ({ ...s, port: e.target.value }))} required style={inputStyle} />
                </div>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.9rem', cursor: 'pointer' }}>
                <input type="checkbox" checked={aliasSmtp.secure} onChange={e => setAliasSmtp(s => ({ ...s, secure: e.target.checked }))} />
                Use TLS (secure)
              </label>
              <div>
                <label htmlFor="alias-smtp-user" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>Mailbox username (usually the email itself)</label>
                <input id="alias-smtp-user" value={aliasSmtp.authUser} onChange={e => setAliasSmtp(s => ({ ...s, authUser: e.target.value }))} required style={inputStyle} />
              </div>
              <div>
                <label htmlFor="alias-smtp-secret" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>App password</label>
                <input id="alias-smtp-secret" type="password" autoComplete="off" value={aliasSmtp.secret} onChange={e => setAliasSmtp(s => ({ ...s, secret: e.target.value }))} required style={inputStyle} />
                <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '4px' }}>Stored encrypted, never displayed again. A copy of every send is kept and BCC&apos;d to the sending identity.</p>
              </div>
            </div>
          )}
          <div>
            <label htmlFor="alias-type" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>Send through</label>
            <select id="alias-type" value={aliasType} onChange={e => setAliasType(e.target.value)} style={inputStyle}>
              <option value="AUTO">Automatic — recommended</option>
              <option value="GMAIL_HOSTED">Google-hosted Gmail identity</option>
              <option value="SMTP" disabled={credentials.length === 0}>Third-party domain (saved SMTP credential)</option>
              <option value="SES">Amazon SES platform (custom domains)</option>
            </select>
            {aliasType === "SES" && (
              <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                Uses the server-held SES credential — custom-domain addresses only, never a Gmail address. Sends work only after the server is provisioned for SES{sesPlatformConfigured ? " (provisioned)" : " (not provisioned yet)"}.
              </p>
            )}
          </div>
          {aliasType === "SMTP" && (
            <div>
              <label htmlFor="alias-credential" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>SMTP credential</label>
              <select id="alias-credential" value={aliasCredentialId} onChange={e => setAliasCredentialId(e.target.value)} required style={inputStyle}>
                {credentials.map(c => <option key={c.id} value={c.id}>{c.label} — {c.host}:{c.port}</option>)}
              </select>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                Add credentials through <code>POST /api/settings/smtp</code> (owner only). Secrets are encrypted at rest and never displayed.
              </p>
            </div>
          )}
          <button type="submit" className="btn-primary" style={{ alignSelf: 'flex-start', padding: '8px 24px' }} disabled={aliasStatus === "Adding…" || accounts.length === 0}>
            <StatusIcon status={aliasStatus} />
            {aliasStatus}
          </button>
        </form>
        <details style={{ marginTop: '20px' }} open>
          <summary style={{ cursor: 'pointer', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>{editingCredentialId ? "Edit SMTP credential" : "Add an SMTP credential (for domain From addresses)"}</summary>
          <div style={{ marginTop: '12px', marginBottom: '8px' }}>
            <label htmlFor="smtp-provider" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>Provider (prefills host &amp; port)</label>
            <select id="smtp-provider" value={smtpProvider} onChange={e => {
              const p = SMTP_PROVIDERS.find(x => x.id === e.target.value);
              setSmtpProvider(e.target.value);
              if (p && p.id !== "custom") {
                setSmtpForm(f => ({ ...f, host: p.host, port: p.port, secure: p.secure }));
              }
            }} style={inputStyle}>
              {SMTP_PROVIDERS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
            <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
              {SMTP_PROVIDERS.find(p => p.id === smtpProvider)?.note}
            </p>
          </div>
          <form onSubmit={handleSaveSmtp} style={{ display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: '480px', marginTop: '8px' }}>
            <div>
              <label htmlFor="smtp-label" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>Title (label)</label>
              <input id="smtp-label" value={smtpForm.label} onChange={e => setSmtpForm({ ...smtpForm, label: e.target.value })} required placeholder="e.g. Gmail — nanoliss.in" style={inputStyle} />
              <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '4px' }}>A friendly name for this credential so you can recognise it later.</p>
            </div>
            <div style={{ display: 'flex', gap: '12px' }}>
              <div style={{ flex: 2 }}>
                <label htmlFor="smtp-host" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>SMTP host</label>
                <input id="smtp-host" value={smtpForm.host} onChange={e => setSmtpForm({ ...smtpForm, host: e.target.value })} required placeholder="smtp.gmail.com" style={inputStyle} />
              </div>
              <div style={{ flex: 1 }}>
                <label htmlFor="smtp-port" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>Port</label>
                <input id="smtp-port" type="number" value={smtpForm.port} onChange={e => setSmtpForm({ ...smtpForm, port: e.target.value })} required style={inputStyle} />
              </div>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.9rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={smtpForm.secure} onChange={e => setSmtpForm({ ...smtpForm, secure: e.target.checked })} />
              Use TLS (secure)
            </label>
            <div>
              <label htmlFor="smtp-user" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>SMTP username (email)</label>
              <input id="smtp-user" value={smtpForm.authUser} onChange={e => setSmtpForm({ ...smtpForm, authUser: e.target.value })} required placeholder="you@gmail.com" style={inputStyle} />
            </div>
            <div>
              <label htmlFor="smtp-secret" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>App password / secret {editingCredentialId && "(leave blank to keep existing)"}</label>
              <input id="smtp-secret" type="password" autoComplete="off" value={smtpForm.secret} onChange={e => setSmtpForm({ ...smtpForm, secret: e.target.value })} required={!editingCredentialId} style={inputStyle} />
              <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                Encrypted with SMTP_CREDENTIAL_KEY, never displayed again. A copy of every SMTP send is kept in SMTP Sent and BCC&apos;d to the sending identity.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '10px' }}>
              <button type="submit" className="btn-primary" style={{ padding: '8px 24px' }} disabled={smtpStatus === "Saving…"}>
                <StatusIcon status={smtpStatus} />
                {editingCredentialId ? "Update credential" : smtpStatus}
              </button>
              {editingCredentialId && (
                <button type="button" onClick={() => { setEditingCredentialId(null); setSmtpForm({ label: "", host: "", port: "465", secure: true, authUser: "", secret: "" }); setSmtpProvider("custom"); setSmtpStatus("Save SMTP credential"); }} style={{ padding: '8px 20px', fontSize: '0.9rem', background: 'transparent', border: '1px solid var(--glass-border)', borderRadius: '8px', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                  Cancel
                </button>
              )}
            </div>
          </form>
        </details>

        {/* Saved credentials list */}
        {credentials.length > 0 && (
          <div style={{ marginTop: '24px' }}>
            <h4 style={{ fontSize: '0.9rem', marginBottom: '8px', color: 'var(--text-secondary)' }}>Saved SMTP credentials</h4>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {credentials.map(c => (
                <li key={c.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', border: '1px solid var(--glass-border)', borderRadius: '8px', fontSize: '0.9rem', gap: '12px', flexWrap: 'wrap' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>{c.label}</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{c.authUser} · {c.host}:{c.port} {c.secure ? "(TLS)" : ""}</div>
                  </div>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button type="button" onClick={() => {
                      setEditingCredentialId(c.id);
                      setSmtpForm({ label: c.label, host: c.host, port: String(c.port), secure: c.secure, authUser: c.authUser, secret: "" });
                      setSmtpProvider("custom");
                      setSmtpStatus("Update credential");
                    }} style={{ padding: '6px 12px', fontSize: '0.8rem', background: 'transparent', border: '1px solid var(--glass-border)', borderRadius: '6px', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                      Edit
                    </button>
                    <button type="button" onClick={async () => {
                      if (!confirm(`Revoke credential "${c.label}"? Aliases using it will be disabled.`)) return;
                      await fetch("/api/settings/smtp", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ credentialId: c.id }) });
                      setCredentials(prev => prev.filter(x => x.id !== c.id));
                    }} style={{ padding: '6px 12px', fontSize: '0.8rem', background: 'transparent', border: '1px solid var(--danger)', borderRadius: '6px', color: 'var(--danger)', cursor: 'pointer' }}>
                      Revoke
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
        {aliasError && (
          <p role="status" style={{ marginTop: '16px', color: 'var(--warning)', fontSize: '0.9rem' }}>
            {aliasError}. Reconnect the account with alias access, or add the address manually above.
          </p>
        )}
        {aliases.length > 0 && (
          <div style={{ marginTop: '20px' }}>
            <h4 style={{ fontSize: '0.9rem', marginBottom: '8px', color: 'var(--text-secondary)' }}>Current From identities</h4>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {aliases.map(a => (
                <li key={a.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', padding: '8px 12px', border: '1px solid var(--glass-border)', borderRadius: '8px', fontSize: '0.9rem' }}>
                  <span>{a.displayName ? `${a.displayName} — ` : ''}{a.email}</span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ color: 'var(--text-secondary)', fontSize: '0.78rem' }}>{a.via === 'SES_PLATFORM' ? 'SES' : a.via === 'SMTP' ? 'SMTP' : 'Google'}</span>
                    <button type="button" onClick={() => {
                      setEditingAliasId(a.id);
                      setRelinkMode(a.type === 'GMAIL_HOSTED' ? 'GMAIL_HOSTED' : a.smtpCredentialId ? 'SMTP' : 'SES');
                      setRelinkCredentialId(a.smtpCredentialId || "");
                      setRelinkStatus("");
                    }} style={{ fontSize: '0.78rem', padding: '4px 10px', borderRadius: '6px', border: '1px solid var(--glass-border)', background: 'transparent', color: 'var(--text-secondary)', cursor: 'pointer' }}>Send via…</button>
                  </span>
                </li>
              ))}
            </ul>
            {editingAliasId && (() => {
              const alias = aliases.find(a => a.id === editingAliasId);
              if (!alias) return null;
              return (
                <div style={{ marginTop: '12px', padding: '12px', border: '1px solid var(--glass-border)', borderRadius: '8px', display: 'flex', flexDirection: 'column', gap: '8px', maxWidth: '480px' }}>
                  <div style={{ fontSize: '0.9rem' }}>Send <strong>{alias.email}</strong> through</div>
                  <select id="relink-mode" value={relinkMode} onChange={e => setRelinkMode(e.target.value)} style={inputStyle} aria-label="Send through">
                    <option value="AUTO">Automatic — recommended</option>
                    <option value="GMAIL_HOSTED">Google-hosted Gmail identity</option>
                    <option value="SMTP" disabled={credentials.length === 0}>Third-party domain (saved SMTP credential)</option>
                    <option value="SES">Amazon SES platform (custom domains)</option>
                  </select>
                  {relinkMode === "SMTP" && (
                    <select id="relink-credential" value={relinkCredentialId} onChange={e => setRelinkCredentialId(e.target.value)} style={inputStyle} aria-label="SMTP credential">
                      {credentials.map(c => <option key={c.id} value={c.id}>{c.label} — {c.host}:{c.port}</option>)}
                    </select>
                  )}
                  {relinkMode === "SES" && (
                    <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', margin: 0 }}>
                      Uses the server-held SES credential{sesPlatformConfigured ? " (provisioned)" : " — not provisioned on the server yet, sends will fail until it is"}. Custom-domain addresses only.
                    </p>
                  )}
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <button type="button" className="btn-primary" onClick={() => handleRelinkAlias(alias)} disabled={relinkStatus === "Saving…" || (relinkMode === "SMTP" && !relinkCredentialId)} style={{ padding: '8px 16px' }}>Save</button>
                    <button type="button" onClick={() => { setEditingAliasId(""); setRelinkStatus(""); }} style={{ fontSize: '0.85rem', padding: '8px 12px', borderRadius: '6px', border: '1px solid var(--glass-border)', background: 'transparent', color: 'var(--text-secondary)', cursor: 'pointer' }}>Cancel</button>
                    {relinkStatus && <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{relinkStatus}</span>}
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </section>
      )}

      {/* ── Sign-in access (owner only) ── */}
      {activeTab === "access" && <AllowedEmailsPanel />}

      {/* ── Preferences ── */}
      {activeTab === "preferences" && (
      <section className="glass-panel" style={{ padding: '32px' }}>
        <h3 style={{ fontSize: '1.4rem', marginBottom: '6px' }}>Preferences</h3>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '20px', fontSize: '0.95rem' }}>Account-wide preferences for Linear Mail.</p>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px' }}>
          <Toggle on={bccSelf} onChange={async () => {
            const next = !bccSelf;
            setBccSelf(next);
            try {
              const res = await fetch("/api/user/preferences", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ smtpBccSelf: next }),
              });
              if (!res.ok) throw new Error("save failed");
              setSmtpStatus("Saved");
              setTimeout(() => setSmtpStatus("Save SMTP credential"), 2000);
            } catch {
              setBccSelf(!next);
              setSmtpStatus("Error");
            }
          }} label="BCC myself on SMTP sends" />
          <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
            BCC myself on SMTP sends (so a copy lands in my mailbox).
          </label>
        </div>
        <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
          Why BCC is on by default: Gmail keeps no Sent copy for third-party SMTP identities, so Linear Mail records one locally (see SMTP Sent) and BCCs you so a real copy also lands in your mailbox.
        </p>
      </section>
      )}

      </div>
    </div>
  );
}

const inputStyle = {
  width: '100%',
  padding: '10px 14px',
  background: 'var(--bg-surface)',
  border: '1px solid var(--glass-border)',
  borderRadius: '8px',
  color: 'var(--text-primary)',
  outline: 'none',
  fontSize: '0.9rem',
  fontFamily: 'inherit',
};

// Gmail supplies each label's own colours; token fallbacks keep chips legible
// in both themes when Gmail returns a transparent/default colour.
const labelChipStyle = (label) => ({
  backgroundColor: label?.color?.backgroundColor || 'var(--accent-soft)',
  color: label?.color?.textColor || 'var(--text-primary)',
  maxWidth: '100%',
  whiteSpace: 'normal',
  overflow: 'visible',
  textOverflow: 'clip',
  fontSize: '0.78rem',
  padding: '3px 9px',
});
