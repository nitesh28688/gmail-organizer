"use client";

// Dependency-free inline SVG icon set. Every icon inherits `currentColor`, so
// it follows the design tokens in both themes. Prefer these over emoji glyphs.
const Svg = ({ children, size = 16, label, filled = false, ...rest }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill={filled ? "currentColor" : "none"}
    stroke="currentColor"
    strokeWidth={1.75}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden={label ? undefined : true}
    role={label ? "img" : undefined}
    aria-label={label}
    focusable="false"
    {...rest}
  >
    {children}
  </svg>
);

export const BrandMark = ({ size = 28, ...rest }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" focusable="false" {...rest}>
    <defs>
      <linearGradient id="lm-brand-gold" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#e8cf8e" />
        <stop offset="0.55" stopColor="#c5a85c" />
        <stop offset="1" stopColor="#8f6f2e" />
      </linearGradient>
    </defs>
    <rect x="2" y="2" width="60" height="60" rx="15" fill="var(--bg-surface)" stroke="url(#lm-brand-gold)" strokeWidth="2" />
    <path d="M12 20h40a3 3 0 0 1 3 3v20a3 3 0 0 1-3 3H12a3 3 0 0 1-3-3V23a3 3 0 0 1 3-3Z" stroke="url(#lm-brand-gold)" strokeWidth="2.5" />
    <path d="m10 23 22 15 22-15" stroke="url(#lm-brand-gold)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    <text x="32" y="39" fontFamily="Outfit, Inter, sans-serif" fontSize="14" fontWeight="700" fill="url(#lm-brand-gold)" textAnchor="middle">LV</text>
  </svg>
);

export const Sun = (p) => <Svg {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></Svg>;
export const Moon = (p) => <Svg {...p}><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" /></Svg>;
export const ChevronDown = (p) => <Svg {...p}><path d="m6 9 6 6 6-6" /></Svg>;
export const ChevronRight = (p) => <Svg {...p}><path d="m9 6 6 6-6 6" /></Svg>;
export const ChevronLeft = (p) => <Svg {...p}><path d="m15 6-6 6 6 6" /></Svg>;
export const Plus = (p) => <Svg {...p}><path d="M12 5v14M5 12h14" /></Svg>;
export const X = (p) => <Svg {...p}><path d="M18 6 6 18M6 6l12 12" /></Svg>;
export const Check = (p) => <Svg {...p}><path d="m20 6-11 11-5-5" /></Svg>;
export const CheckCheck = (p) => <Svg {...p}><path d="m18 6-9 9-3-3M22 10l-7 7-2-2" /></Svg>;
export const Menu = (p) => <Svg {...p}><path d="M4 6h16M4 12h16M4 18h16" /></Svg>;
export const MoreHorizontal = (p) => <Svg {...p}><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></Svg>;
export const MoreVertical = (p) => <Svg {...p}><circle cx="12" cy="5" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="12" cy="19" r="1" /></Svg>;

export const Mail = (p) => <Svg {...p}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></Svg>;
export const MailOpen = (p) => <Svg {...p}><path d="M3 9.5 12 4l9 5.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" /><path d="m3 9.5 9 6 9-6" /></Svg>;
export const Inbox = (p) => <Svg {...p}><path d="M4 4h16l2 10v5a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-5Z" /><path d="M2 14h5l2 3h6l2-3h5" /></Svg>;
export const Send = (p) => <Svg {...p}><path d="m22 2-7 20-4-9-9-4Z" /><path d="M22 2 11 13" /></Svg>;
export const PencilSquare = (p) => <Svg {...p}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" /></Svg>;
export const Paperclip = (p) => <Svg {...p}><path d="M21 11.5 12.5 20a5 5 0 0 1-7-7l8.5-8.5a3.5 3.5 0 0 1 5 5L10.5 18a2 2 0 0 1-3-3l7.5-7.5" /></Svg>;

export const Archive = (p) => <Svg {...p}><rect x="3" y="4" width="18" height="4" rx="1" /><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4" /></Svg>;
export const Trash2 = (p) => <Svg {...p}><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v5M14 11v5" /></Svg>;
export const RotateCcw = (p) => <Svg {...p}><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></Svg>;
export const Refresh = RotateCcw;
export const Flame = (p) => <Svg {...p}><path d="M12 22c4 0 7-3 7-7 0-5-5-6-4-11-3 1-5 4-5 7-1-1-2-3-2-5-2 2-3 5-3 9 0 4 3 7 7 7Z" /></Svg>;
export const Star = ({ filled, ...p }) => <Svg {...p} filled={filled}><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.2 6.4 20.2l1.1-6.2L3 9.6l6.2-.9Z" /></Svg>;
export const ShieldAlert = (p) => <Svg {...p}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" /><path d="M12 8v5M12 17h.01" /></Svg>;
export const AlertTriangle = (p) => <Svg {...p}><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /><path d="M12 9v4M12 17h.01" /></Svg>;
export const Important = ({ filled, ...p }) => <Svg {...p} filled={filled}><path d="m12 3 9 9-9 9-9-9Z" /></Svg>;
export const Clock = (p) => <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Svg>;
export const CalendarClock = (p) => <Svg {...p}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18M12 14v3l2 1" /></Svg>;
export const Folder = (p) => <Svg {...p}><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" /></Svg>;
export const Tag = (p) => <Svg {...p}><path d="M20.6 13.6 12 22l-9-9V3h10l7.6 7.6a2 2 0 0 1 0 3Z" /><circle cx="7.5" cy="7.5" r="1" /></Svg>;
export const Reply = (p) => <Svg {...p}><path d="M9 17 4 12l5-5" /><path d="M4 12h10a6 6 0 0 1 6 6v2" /></Svg>;
export const Forward = (p) => <Svg {...p}><path d="m15 17 5-5-5-5" /><path d="M20 12H10a6 6 0 0 0-6 6v2" /></Svg>;
export const MarkUnread = MailOpen;

export const Search = (p) => <Svg {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></Svg>;
export const SlidersHorizontal = (p) => <Svg {...p}><path d="M4 6h10M18 6h2M4 12h2M10 12h10M4 18h8M16 18h4" /><circle cx="16" cy="6" r="2" /><circle cx="8" cy="12" r="2" /><circle cx="14" cy="18" r="2" /></Svg>;
export const Keyboard = (p) => <Svg {...p}><rect x="2" y="6" width="20" height="12" rx="2" /><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M6 14h.01M18 14h.01M9 14h6" /></Svg>;
export const ClipboardList = (p) => <Svg {...p}><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4V2h6v2M9 9h6M9 13h6M9 17h4" /></Svg>;
export const Gear = (p) => <Svg {...p}><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" /><circle cx="12" cy="12" r="3" /></Svg>;
export const Settings = Gear;
export const Help = (p) => <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M9.5 9a2.5 2.5 0 1 1 4 2c-1 .8-1.5 1.3-1.5 2.5M12 17h.01" /></Svg>;
export const UserPlus = (p) => <Svg {...p}><circle cx="9" cy="8" r="4" /><path d="M2 21v-2a6 6 0 0 1 12 0v2M19 8v6M16 11h6" /></Svg>;
export const User = (p) => <Svg {...p}><circle cx="12" cy="8" r="4" /><path d="M4 21v-2a7 7 0 0 1 14 0v2" /></Svg>;
export const Unplug = (p) => <Svg {...p}><path d="M9 3v5M15 3v5M7 8h10v4a5 5 0 0 1-10 0Z" /><path d="M12 17v4M3 3l18 18" /></Svg>;
export const LogOut = (p) => <Svg {...p}><path d="M10 17l5-5-5-5M15 12H3" /><path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7" /></Svg>;
export const Minimize2 = (p) => <Svg {...p}><path d="M9 3v6H3M15 3v6h6M9 21v-6H3M15 21v-6h6" /></Svg>;
export const Maximize2 = (p) => <Svg {...p}><path d="M3 9V3h6M21 9V3h-6M3 15v6h6M21 15v6h-6" /></Svg>;
export const Link2 = (p) => <Svg {...p}><path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1 1" /><path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1-1" /></Svg>;
export const Sparkles = (p) => <Svg {...p}><path d="m12 3 1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6Z" /><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8Z" /></Svg>;
export const MessageSquare = (p) => <Svg {...p}><path d="M21 15a3 3 0 0 1-3 3H8l-5 3V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3Z" /></Svg>;
export const FileText = (p) => <Svg {...p}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6M8 13h8M8 17h8" /></Svg>;
export const File = (p) => <Svg {...p}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6" /></Svg>;
export const Image = (p) => <Svg {...p}><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8.5" cy="9.5" r="1.5" /><path d="m21 16-5-5L5 20" /></Svg>;
export const Package = (p) => <Svg {...p}><path d="m12 2 9 5-9 5-9-5Z" /><path d="M3 7v10l9 5 9-5V7M12 12v10" /></Svg>;
export const Building2 = (p) => <Svg {...p}><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M9 21v-5h6v5M8 7h.01M12 7h.01M16 7h.01M8 11h.01M12 11h.01M16 11h.01" /></Svg>;
export const Landmark = (p) => <Svg {...p}><path d="m3 10 9-6 9 6M4 10h16M6 10v9M10 10v9M14 10v9M18 10v9M3 21h18" /></Svg>;
export const Receipt = (p) => <Svg {...p}><path d="M5 3h14v18l-3-2-4 2-4-2-3 2Z" /><path d="M9 8h6M9 12h6" /></Svg>;
export const Plug = (p) => <Svg {...p}><path d="M9 3v5M15 3v5M7 8h10v4a5 5 0 0 1-10 0Z" /><path d="M12 17v4" /></Svg>;
export const Target = (p) => <Svg {...p}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></Svg>;
export const Globe = (p) => <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" /></Svg>;
export const Cpu = (p) => <Svg {...p}><rect x="6" y="6" width="12" height="12" rx="2" /><rect x="9" y="9" width="6" height="6" /><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" /></Svg>;
export const Briefcase = (p) => <Svg {...p}><rect x="3" y="7" width="18" height="14" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18" /></Svg>;
export const Plane = (p) => <Svg {...p}><path d="M22 2 2 11l7 3 3 7Z" /><path d="m9 14 5-5" /></Svg>;
export const CheckCircle2 = (p) => <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></Svg>;
export const XCircle = (p) => <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="m15 9-6 6M9 9l6 6" /></Svg>;
export const Play = (p) => <Svg {...p}><path d="m8 5 11 7-11 7Z" /></Svg>;
export const Smartphone = (p) => <Svg {...p}><rect x="6" y="2" width="12" height="20" rx="2" /><path d="M11 18h2" /></Svg>;
export const Lock = (p) => <Svg {...p}><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></Svg>;
export const ArrowRight = (p) => <Svg {...p}><path d="M5 12h14M13 6l6 6-6 6" /></Svg>;
export const Eye = (p) => <Svg {...p}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></Svg>;
export const EyeOff = (p) => <Svg {...p}><path d="M3 3l18 18M10.6 10.7A3 3 0 0 0 14 14M9.9 5.2A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4M6.2 6.3C3.7 8 2 12 2 12s3.5 7 10 7a10.7 10.7 0 0 0 4.5-1" /></Svg>;
export const Smile = (p) => <Svg {...p}><circle cx="12" cy="12" r="9" /><path d="M8.5 14.5c.8 1.2 2 1.8 3.5 1.8s2.7-.6 3.5-1.8M9 9.5h.01M15 9.5h.01" /></Svg>;
export const ListOrdered = (p) => <Svg {...p}><path d="M9 6h11M9 12h11M9 18h11M4 4.5 5.5 6 4 7.5M4 10.5h2M4 14l1.5 1.5L4 17v1M4 20h2" /></Svg>;
export const Quote = (p) => <Svg {...p}><path d="M4 5h16v11H9l-5 4Z" /><path d="M8.5 9v3M12 9v3" /></Svg>;
export const Spam = ShieldAlert;
export const ImportantMarker = Important;
