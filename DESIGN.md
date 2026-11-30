# Linear Mail design system

> 2026-11-30 second update: the list is now 72px rows (`.email-row`), the
> sidebar uses a compact 32px icon rail, all icons come from `components/Icons.js`
> (no emoji), label chips use Gmail label colours from `/api/gmail/labels`, and
> the reading pane has a full-screen mode (`.lm-full-reader`, `f` shortcut,
> Escape exits full before closing the message). The inbox fetch is single on
> mount and quota-safe; counts refresh via one `afterMailMutation()` helper.
>
> 2026-11-30 first update: the message list is windowed at a fixed 92px row height with
> 6-row overscan (`.email-list-window` / `.email-list-spacer` in `globals.css`);
> keyboard j/k uses absolute row indices and scrolls the focused row into view.
> The ⌘/Ctrl+K palette now combines commands with debounced Gmail search results
> (up to 8) in one listbox, aborts stale requests, and opens a result in the
> reading pane via `onOpenEmail`. Local SMTP copies render in the **SMTP Sent**
> space from `GET /api/sent`; those rows use their stored snippet instead of a
> Gmail thread fetch. Row quick actions on synthetic local-sent ids still call
> Gmail endpoints and may fail — a local-action contract is a follow-up.


The visual language is **Haze/glass + Linear Ventures dark gold**. Gold `#C5A85C`
is the accent in dark mode; light mode uses a darker gold `#7A5C1E` so text and
filled controls keep their contrast. One authoritative token file:
`app/tokens.css`. All UI must consume tokens — do not reintroduce ad-hoc hex
literals in components.

## Tokens

`app/tokens.css` defines, in this order:

| Group | Tokens |
|---|---|
| Surfaces | `--bg-color`, `--bg-surface`, `--surface-raised`, `--surface-hover`, `--surface-selected`, `--glass-bg`, `--glass-border` |
| Text | `--text-primary`, `--text-secondary`, `--text-muted`, `--on-accent` |
| Accent | `--accent`, `--accent-hover`, `--accent-soft`, `--accent-border`, `--accent-glow`, `--focus-ring` |
| Intent | `--danger`, `--warning`, `--success`, `--info` and matching `*-soft` backgrounds |
| Elevation | `--shadow-sm`, `--shadow-md`, `--shadow-lg` |
| Spacing | `--space-1` … `--space-16` (4/8/12/16/20/24/32/40/48/64px) |
| Radius | `--radius-sm` … `--radius-full` (6/8/12/16/20/999px) |
| Z-index | `--z-base`, `--z-sticky`, `--z-drawer`, `--z-overlay`, `--z-dropdown`, `--z-modal`, `--z-palette`, `--z-toast` |
| Motion | `--motion-fast`, `--motion-base`, `--motion-slow`, `--ease-standard`, `--ease-out` |
| Type | `--font-sans` (`--font-inter`), `--font-display` (`--font-outfit`) |
| Layout | `--sidebar-width` (280px), `--list-pane-width` (450px) |

Legacy names (`--bg-color`, `--bg-surface`, `--accent`, `--accent-hover`,
`--glass-bg`, `--glass-border`) are intentionally kept: components outside this
design system still read them.

Contrast floor is **4.5:1 for normal text** (WCAG AA). Measured with the WCAG
relative-luminance formula (temp script `contrast.js`): gold `#C5A85C` on
`#080808` = 8.71:1; dark `--on-accent` on gold = 8.70:1; dark `--text-primary`
= 17.90:1, `--text-secondary` = 7.92:1, `--text-muted` = 5.46:1, `--danger` =
7.24:1 on `#080808`. Light: `--text-primary` = 16.39:1, `--text-secondary` =
7.38:1, `--text-muted` = 5.09:1, `--accent` = 5.75:1 on `#F7F6F2`, and white
`--on-accent` on `#7A5C1E` = 6.22:1. The replaced pairs measured 1.13:1
(privacy), 2.98:1 (old gradient endpoint) and 3.00:1 (old editor link). Both
themes now clear AA for body copy, muted copy, links and solid accent buttons.

## Primitives

Defined in `app/globals.css`:

- `.glass-panel` — frosted surface, themed border and elevation.
- `.btn-primary` — gold gradient with `--on-accent` text (never white-on-light-gold).
- `.spinner`, `.skeleton-box`, `.pop-in` — loading and entrance states.
- `.space-link` — animated sidebar link (hover rule lives globally, not in a component).
- `.sr-only` — visually hidden label text.
- `:focus-visible` — 2px `--focus-ring` outline on every interactive element.
- `.mobile-drawer`, `.mobile-overlay`, `.mobile-list-pane`, `.thread-action-btn` — responsive inbox primitives.
- `.settings-shell`, `.settings-sidebar`, `.settings-main` — settings layout; stacks at ≤768px.
- `.lm-error-glow-a/b` — ambient error-page glow.

Dialogs, toasts and empty states are still component-local in
`app/inbox/InboxClient.js` and `app/inbox/ComposeModal.js` (owned by another
workstream); do not edit them from a design-only change.

## Dark-mode contract

- Dark is the default (`:root`); light is opt-in via `body.light-mode`.
- `app/layout.js` boots the theme from `localStorage.theme` before hydration;
  `SidebarClient` toggles it and persists `dark`/`light`.
- Only colour tokens change between themes; spacing, radius, motion and z-index
  are theme-invariant. New rules that need both themes must use `var(--…)`.
- `color-scheme` is `dark` in `:root` and `light` in `body.light-mode`, so native
  controls follow the same theme.

## Accessibility rules

1. Every icon-only control has `aria-label` (and `title` where it aids discovery).
2. Toggles carry `aria-pressed`; expanders carry `aria-expanded`.
3. Form controls have a `<label htmlFor>`/`id` pair (or an explicit `aria-label`).
4. Dialogs use `role="dialog" aria-modal="true"`, a labelled title, Escape to
   close, and focus return. The command palette uses the combobox pattern
   (`role="combobox"` + `aria-controls`/`aria-activedescendant` + `role="listbox"`/`role="option"`).
5. Quick actions are visible on `:focus-within` and on touch devices
   (`@media (hover: none)`), not only on hover.
6. `prefers-reduced-motion: reduce` collapses all animation/transition durations.
7. Errors use `role="alert"`; generated content uses `role="status"` and is never
   styled as an error.

## Responsive contract

- Inbox list pane: 450px (`--list-pane-width`), matching the live `InboxClient` skeleton.
- Inbox sidebar: 280px (`--sidebar-width`) at all widths; off-canvas below 769px.
- Settings: 280px sidebar + 48px content padding on desktop; stacked sidebar and
  24px/16px content padding at ≤768px.
- Command palette: `min(500px, calc(100vw - 32px))`.

## Icon generation

`public/icon-192x192.png` and `public/icon-512x512.png` are generated PNGs: a
solid LV-gold `#C5A85C` field with a dark `#0A0805` "LM" bitmap monogram. The
generator used zlib-backed PNG chunk encoding (IHDR/IDAT/IEND with CRC32) and
lived in `C:\Users\mulch\AppData\Local\Temp\opencode\gen-lm-icons.js` — temporary
scripts never enter the repo. Decoded dimensions were verified with
`System.Drawing.Image`: 192x192 and 512x512. `public/manifest.json` and
`app/layout.js` metadata/theme colour are aligned to "Linear Mail" and `#080808`.

## Fonts

`app/layout.js` loads Inter and Outfit via `next/font/google` (no blocking
`@import`), exposing `--font-inter` / `--font-outfit` on `<html>`. `tokens.css`
maps them to `--font-sans` / `--font-display` with system fallbacks.
