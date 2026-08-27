# HMS Design System

The visual and interaction baseline for the Hospital Management System. Every screen in this
repository follows it, no matter who or what wrote the code.

The one rule: **colour, spacing, type and motion come from tokens, never from a value typed
into a component.** If a token does not exist for what you are building, add it to
`frontend/app/app.css` and document it here in the same pull request. Do not work around it.

| Where things live       |                                                                |
| ----------------------- | -------------------------------------------------------------- |
| Token definitions       | `frontend/app/app.css`                                          |
| Theme switching         | `frontend/app/lib/theme.ts`, `frontend/app/components/theme-toggle.tsx` |
| Font loading            | `frontend/app/root.tsx`                                         |
| This specification      | `DESIGN.md` (you are here)                                      |

---

## 1. Working with this file

**If you are an agent** (Claude Code, Codex, Copilot, Cursor, anything else), read sections 3,
9 and 13 before writing a single line of UI, and check your output against section 13 before
you finish. The team uses different agents on the same codebase, so this file is the only
thing keeping the screens looking like one product.

Hard rules that hold everywhere:

1. Tailwind's stock palette is **switched off** in `app.css`. `bg-blue-500`, `text-gray-700`
   and friends emit no CSS at all. Use the tokens in section 3.
2. Never write a `dark:` variant. Semantic tokens already carry both themes. A component that
   uses `bg-surface` is correct in light and dark with no extra work.
3. No hex, `rgb()` or `oklch()` values in a component. Not in `className`, not in `style`.
4. No new UI dependency without the team agreeing first. No component library, no icon
   package, no CSS-in-JS. Icons are inline SVG (section 4.4).
5. Never remove a focus outline. It is defined once, globally, in `app.css`.
6. Never use colour as the only carrier of meaning. A red badge also says "Critical".

---

## 2. Principles

**Calm by default, loud only when it matters.** This is software people use for eight hours
at a stretch. Surfaces are quiet, type is the main structure, and saturated colour is rationed
so that when something turns red it is actually read as urgent.

**Data first.** A hospital screen is mostly tables, records and forms. Density and legibility
beat decoration. Numbers are tabular, identifiers are monospaced, columns line up.

**One way to do a thing.** A button looks the same on the billing screen and the admission
screen. If you find yourself inventing a variant, either you missed one in section 9 or the
system needs extending. Both are fixable, silent divergence is not.

**Errors are the design, not an afterthought.** Wrong dosage, wrong patient, wrong bill. Empty
states, validation copy and confirmation dialogs get the same care as the happy path.

**Accessible or it does not ship.** Keyboard reachable, 4.5:1 on text, meaning never carried
by colour alone. Section 11 is not optional.

---

## 3. Colour

### 3.1 Ramps

Six ramps, defined in OKLCH so the steps are perceptually even. Hex values below are for
reference in mockups and slides. The ramps are raw material: prefer the semantic tokens in
section 3.2 and use a ramp step directly only when nothing semantic fits.

**Ink** (`bg-ink-500`, `text-ink-500`, ...) neutrals with a faint blue cast so they sit with
the brand ramp instead of fighting it.

| Step | Hex       | Step | Hex       | Step | Hex       |
| ---- | --------- | ---- | --------- | ---- | --------- |
| 50   | `#f9fafb` | 400  | `#9aa1a9` | 800  | `#222932` |
| 100  | `#f2f5f7` | 500  | `#6c747d` | 900  | `#0f171e` |
| 200  | `#e5e8eb` | 600  | `#4d555d` | 950  | `#050b11` |
| 300  | `#d0d4da` | 700  | `#39414a` |      |           |

**Brand** (`bg-brand-600`, ...) the primary action colour. A clinical blue: trustworthy
without being the flat corporate navy every hospital site already uses.

| Step | Hex       | Step | Hex       | Step | Hex       |
| ---- | --------- | ---- | --------- | ---- | --------- |
| 50   | `#edf7ff` | 400  | `#61a9fe` | 800  | `#01498e` |
| 100  | `#d9edff` | 500  | `#318ef5` | 900  | `#053b6c` |
| 200  | `#b8ddff` | 600  | `#006dda` | 950  | `#032648` |
| 300  | `#8dc6ff` | 700  | `#005bb7` |      |           |

**Accent** (`bg-accent-600`, ...) teal. Charts, selected rows, secondary emphasis, the
occasional illustration. Never a primary action, that is what brand is for.

| Step | Hex       | Step | Hex       | Step | Hex       |
| ---- | --------- | ---- | --------- | ---- | --------- |
| 50   | `#ecfafa` | 400  | `#4fc6c7` | 800  | `#00595f` |
| 100  | `#d5f4f3` | 500  | `#13b1b4` | 900  | `#01454b` |
| 200  | `#aee9e9` | 600  | `#008e93` | 950  | `#012b30` |
| 300  | `#7bdad9` | 700  | `#007177` |      |           |

**Success / Warning / Danger** carry state, never decoration. A green heading is a bug.

| Step | Success   | Warning   | Danger    |
| ---- | --------- | --------- | --------- |
| 50   | `#eefbf2` | `#fff8ea` | `#fff1f1` |
| 100  | `#d9f5e1` | `#ffeecc` | `#ffe1e0` |
| 200  | `#b5ecc7` | `#ffdc9c` | `#ffc7c6` |
| 300  | `#8fdca4` | `#ffc767` | `#ffa4a1` |
| 400  | `#6ac781` | `#faae34` | `#fc7a73` |
| 500  | `#45b164` | `#ed990e` | `#ef4841` |
| 600  | `#298b49` | `#cc7200` | `#d22828` |
| 700  | `#1c6f3a` | `#a55506` | `#aa1f1f` |
| 800  | `#14572e` | `#83410e` | `#881a19` |
| 900  | `#124426` | `#683311` | `#6c1a19` |
| 950  | `#072a17` | `#431f08` | `#450d0e` |

### 3.2 Semantic tokens

These are what you write. Each one resolves to a different ramp step per theme, so the same
class is correct in both.

**Surfaces and text**

| Utility             | Means                                        | Light         | Dark          |
| ------------------- | -------------------------------------------- | ------------- | ------------- |
| `bg-canvas`         | The page itself                              | `ink-50`      | `ink-950`     |
| `bg-surface`        | Cards, panels, table bodies                  | `white`       | `ink-900`     |
| `bg-surface-raised` | Things floating above: modals, menus, popovers | `white`     | `ink-800`     |
| `bg-surface-sunken` | Table headers, code blocks, inset wells      | `ink-100`     | `ink-950`     |
| `bg-surface-hover`  | Row and item hover                           | translucent   | translucent   |
| `text-fg`           | Body and headings                            | `ink-900`     | `ink-100`     |
| `text-fg-muted`     | Labels, secondary lines, help text           | `ink-600`     | `ink-300`     |
| `text-fg-subtle`    | Timestamps, placeholders, column headers     | `ink-500`     | `ink-400`     |
| `text-fg-inverse`   | Text on a solid ink block                    | `white`       | `ink-950`     |
| `border-line`       | Dividers, card and table borders             | `ink-200`     | `ink-800`     |
| `border-line-strong`| Input and control outlines                   | `ink-500`     | `ink-500`     |

**Intent sets.** Five of them: `primary`, `accent`, `success`, `warning`, `danger`. Each
exposes the same six utilities, so the pattern transfers.

| Utility                  | Use for                                                  |
| ------------------------ | -------------------------------------------------------- |
| `bg-primary`             | Solid fill: the button, the filled bar, the active dot   |
| `bg-primary-hover`       | Its hover fill                                           |
| `bg-primary-active`      | Its pressed fill                                         |
| `text-primary-fg`        | Text sitting on the solid fill                           |
| `bg-primary-soft`        | Tinted background: badges, alerts, selected nav          |
| `text-primary-soft-fg`   | Text and icons on the tint, and text links               |
| `border-primary-line`    | The border that goes with the tint                       |

Swap `primary` for `success`, `warning`, `danger` or `accent` and it all still holds.

Two more: `ring-focus` / `border-focus` for the focus colour, and `bg-overlay` for the scrim
behind a modal.

### 3.3 Clinical status colours

The app shows state constantly: triage level, appointment progress, payment, lab orders, bed
occupancy. Map every one of them onto this table rather than inventing a colour per module.

| Meaning                                                | Intent set | Examples                                                    |
| ------------------------------------------------------ | ---------- | ----------------------------------------------------------- |
| Critical, emergency, failed, overdue, blocked           | `danger`   | Critical triage, payment failed, allergy alert, bed unavailable |
| Needs attention soon, pending, expiring, partial        | `warning`  | Awaiting verification, part paid, stock low, sample pending |
| Stable, done, paid, confirmed, in stock                 | `success`  | Consultation complete, invoice settled, discharge cleared   |
| Scheduled, in progress, informational                   | `primary`  | Appointment booked, admitted, prescription active           |
| Under observation, sample at lab, awaiting result       | `accent`   | Lab order processing, vitals being monitored                |
| Cancelled, archived, discharged, inactive               | neutral    | Use `bg-surface-sunken text-fg-subtle border-line`          |

Two states must never share a colour inside one screen. If you need a sixth, argue for it in
the pull request rather than reaching for a ramp at random.

### 3.4 Role accents

The app is role based, so a small colour cue per role helps people confirm at a glance whose
view they are in. **Avatars, role chips and profile headers only.** Never buttons, never
status, never anything a colour-blind user would have to rely on.

| Role         | Chip                                                |
| ------------ | ---------------------------------------------------- |
| Admin        | `bg-ink-800 text-ink-100` (light: `bg-ink-200 text-ink-700`) |
| Doctor       | `bg-primary-soft text-primary-soft-fg`               |
| Nurse        | `bg-accent-soft text-accent-soft-fg`                 |
| Receptionist | `bg-warning-soft text-warning-soft-fg`               |
| Lab          | `bg-success-soft text-success-soft-fg`               |
| Pharmacy     | `bg-accent-soft text-accent-soft-fg`                 |
| Patient      | `bg-surface-sunken text-fg-muted`                    |

Always pair the chip with the role name in text.

---

## 4. Typography

### 4.1 Families

**Inter** for everything, **JetBrains Mono** for identifiers. Both load in `root.tsx`. Do not
add a third family.

Monospace (`font-mono`) is not a style choice, it is a signal: this string is an exact value a
human may need to read out or type. Use it for patient IDs and MRNs, invoice and order
numbers, dosages, batch numbers, API responses in dev tooling. Never for prose.

### 4.2 Scale

Base size is **14px** (`text-sm`), set on `body`. Dense screens are the norm here, and 16px
body text costs a table row of visible data. Use 16px (`text-base`) for long-form reading only.

| Role                        | Class                                            |
| --------------------------- | ------------------------------------------------ |
| Page title                  | `text-2xl font-semibold tracking-tight`          |
| Section heading             | `text-lg font-semibold`                          |
| Card title                  | `text-sm font-semibold`                          |
| Body                        | `text-sm` (inherited, usually write nothing)     |
| Secondary line, help text   | `text-sm text-fg-muted`                          |
| Field label                 | `text-sm font-medium text-fg`                    |
| Table column header         | `text-xs font-medium uppercase tracking-wide text-fg-subtle` |
| Metadata, timestamps        | `text-xs text-fg-subtle`                         |
| Numbers in a table          | `tabular-nums` (already on for `table` elements) |

Weights: 400 normal, 500 medium, 600 semibold. Nothing heavier, no 300, and never `italic` for
emphasis in clinical data.

Headings that state a person's name, a drug or a diagnosis are never truncated without a
`title` attribute carrying the full string.

### 4.3 Line length and alignment

Prose caps at `max-w-prose`. Numeric and currency columns align right, everything else left.
Never centre a column of data.

### 4.4 Icons

Inline SVG, 24-unit viewBox, `stroke="currentColor"`, `stroke-width="1.75"`, rendered at
`size-[18px]` next to `text-sm` and `size-5` for standalone actions. Every decorative icon
gets `aria-hidden="true"`. An icon-only button gets an `aria-label`. Copy the pattern in
`components/theme-toggle.tsx`.

---

## 5. Space, size and radius

Spacing is Tailwind's 4px scale. Stick to `1 2 3 4 6 8 12 16` and you will match everything
already built. Odd values like `p-[13px]` are a smell.

| Situation                     | Value                    |
| ----------------------------- | ------------------------ |
| Inside a badge or chip        | `px-2.5 py-0.5`          |
| Inside a control              | `px-3` (`px-4` on buttons) |
| Inside a card                 | `p-5`                    |
| Inside a modal                | `p-6`                    |
| Between fields in a form      | `space-y-4`              |
| Between sections on a page    | `space-y-6`              |
| Table cell                    | `px-4 py-3`              |

Control heights: `h-8` small, `h-9` default, `h-10` large. Everything on one row shares a
height. Touch targets are at least 44px in any mobile layout, pad the hit area rather than
growing the visual.

Radius: `rounded-md` (6px) chips and inline code, `rounded-lg` (8px) buttons, inputs, nav
items, `rounded-xl` (12px) cards, tables, modals, `rounded-full` badges and avatars. Nothing
larger than `rounded-xl` on a container.

---

## 6. Elevation and borders

Depth comes from a border first and a shadow second. In dark mode the shadows are nearly
invisible by design, the surface step does the work, which is why `bg-surface-raised` exists.

| Class        | Where                                              |
| ------------ | -------------------------------------------------- |
| `shadow-xs`  | Cards, inputs, resting buttons                      |
| `shadow-sm`  | Hovered card, sticky header once the page scrolls   |
| `shadow-md`  | Dropdowns, popovers, date pickers                   |
| `shadow-lg`  | Modals, drawers                                     |
| `shadow-xl`  | Rare. Full-screen takeovers only                    |
| `shadow-glow-success` | Token-backed success glow for live status indicators |

`border-line` for anything structural, `border-line-strong` for the outline of a control the
user can type into or click. Do not put a shadow on a flat list row.

---

## 7. Motion

Motion confirms what happened. It never announces itself.

| Intent                              | Duration | Easing                          |
| ----------------------------------- | -------- | ------------------------------- |
| Hover, focus, colour change         | 150ms    | `ease-standard`                 |
| Dropdown, tooltip, popover in       | 180ms    | `ease-entrance`                 |
| Modal, drawer in                    | 240ms    | `ease-entrance`                 |
| Anything out                        | 150ms    | `ease-exit`                     |
| Theme reveal                        | 650ms    | `ease-standard` (section 8)     |

Animate `opacity` and `transform` only. Never animate `height`, `width` or `top` on anything
in a list. No spinner that runs for under 400ms, show the result instead. Skeletons for a
first load, an inline spinner for an action the user just triggered.

`prefers-reduced-motion: reduce` cuts every transition to nothing, handled globally in
`app.css`. Do not add JavaScript animations that ignore it.

---

## 8. How theming works

**Light is what everyone gets by default.** Dark is opt-in, through the toggle, and remembered
in `localStorage` under `hms-theme`.

Underneath, the dark values sit on `:root` and light is an override under `html.light-theme`.
A blocking script in `<head>`, built in `lib/theme.ts`, puts that class on the document before
the first paint, so there is no flash of the wrong theme on load or reload. It leaves the
class off only for a visitor whose stored choice is dark. The operating system setting is
deliberately ignored: everyone starts on light, which is the theme the screens are designed
and reviewed in.

Switching runs through the View Transitions API as a circular reveal sweeping out from the
click. Where the API is missing or motion is reduced, the class simply flips.

What this means for you: nothing, if you use semantic tokens. Both themes come free. The two
ways to break it are hardcoding a colour and writing a `dark:` variant, so do neither.

Test both themes before opening a pull request. Toggle sits at the top right until there is a
real header to hold it.

---

## 9. Components

Copy these class strings. They are the component library until we have a real one.

**Buttons.** Shared base:

```
inline-flex h-9 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium
transition-colors disabled:pointer-events-none disabled:opacity-50
```

| Variant   | Add                                                                      |
| --------- | ------------------------------------------------------------------------ |
| Primary   | `bg-primary text-primary-fg shadow-xs hover:bg-primary-hover active:bg-primary-active` |
| Secondary | `border border-line-strong bg-surface text-fg shadow-xs hover:bg-surface-hover` |
| Ghost     | `text-fg-muted hover:bg-surface-hover hover:text-fg`                     |
| Danger    | `bg-danger text-danger-fg shadow-xs hover:bg-danger-hover`               |

One primary button per view. Destructive actions are `Danger` and always take a confirmation
step. Sizes: `h-8 px-3 text-xs` small, `h-10 px-5` large, `size-9 px-0` icon only.

**Text input, select, textarea**

```
h-9 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg
placeholder:text-fg-subtle disabled:opacity-50
```

Invalid adds `border-danger` plus a message in `text-xs text-danger-soft-fg` directly beneath,
wired with `aria-describedby` and `aria-invalid`. Never signal an error by colour alone, and
never hide the label. Placeholder is an example, not a label.

Field block:

```html
<div class="space-y-1.5">
    <label class="text-sm font-medium text-fg">Label</label>
    <input class="..." />
    <p class="text-xs text-fg-subtle">Help text</p>
</div>
```

**Card**

```
rounded-xl border border-line bg-surface p-5 shadow-xs
```

Card header is `text-sm font-semibold text-fg` with an optional `text-xs text-fg-subtle`
beneath. Actions go top right.

**Table**

```html
<div class="overflow-x-auto rounded-xl border border-line bg-surface">
    <table class="w-full text-sm">
        <thead class="bg-surface-sunken text-xs font-medium uppercase tracking-wide text-fg-subtle">
            <tr><th class="px-4 py-2.5 text-left">Column</th></tr>
        </thead>
        <tbody>
            <tr class="border-t border-line hover:bg-surface-hover">
                <td class="px-4 py-3">Value</td>
            </tr>
        </tbody>
    </table>
</div>
```

Sticky header on long tables. Numeric columns right aligned. Row actions in the last column,
right aligned, ghost buttons. Every table needs an empty state and a loading state.

**Badge**

```
inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium
```

Plus a tone from section 3.3, for example
`bg-success-soft text-success-soft-fg ring-1 ring-inset ring-success-line`. Text always says
the status, the colour only reinforces it.

**Alert / inline message**

```
flex gap-3 rounded-xl border border-warning-line bg-warning-soft p-4 text-sm text-warning-soft-fg
```

Icon on the left, bold first line, detail beneath, action on the right if there is one.

**Modal**

```
scrim:  fixed inset-0 z-40 bg-overlay backdrop-blur-[2px]
panel:  fixed z-50 w-full max-w-lg rounded-xl border border-line bg-surface-raised p-6 shadow-lg
```

`role="dialog"`, `aria-modal="true"`, labelled by its title, focus trapped, Escape closes.
Primary action bottom right, cancel to its left. A destructive dialog names the thing being
destroyed in its title.

**Navigation**

Sidebar `w-64 border-r border-line bg-surface`. Item
`flex h-9 items-center gap-3 rounded-lg px-3 text-sm text-fg-muted hover:bg-surface-hover hover:text-fg`,
active `bg-primary-soft font-medium text-primary-soft-fg`. Top bar
`h-14 border-b border-line bg-surface px-4`, sticky, gains `shadow-sm` once scrolled.

**Toast**

`rounded-xl border border-line bg-surface-raised p-4 shadow-lg`, bottom right, stacked, auto
dismiss after 5s except for errors, which wait for the user.

**Empty state**

Centred in the container: an 18px muted icon, `text-sm font-medium text-fg` line saying what
is missing, `text-sm text-fg-muted` line saying what to do, then the primary action. Say "No
appointments today", not "No data".

**Skeleton**

`animate-pulse rounded-md bg-line` blocks matching the real content's shape. Never a bare
spinner for a first page load.

**Avatar**

`size-9 rounded-full` with initials in `text-xs font-medium`, background from section 3.4.

---

## 10. Layout

| Layer                            | z-index |
| -------------------------------- | ------- |
| Page content                     | 0 to 10 |
| Sticky header, sticky table head  | 20      |
| Dropdown, popover, tooltip        | 30      |
| Modal scrim                       | 40      |
| Modal, drawer                     | 50      |
| Toast                             | 60      |

Nothing goes above 60. Breakpoints are Tailwind's defaults, and the sidebar collapses to a
drawer below `lg`. Page content sits in `mx-auto w-full max-w-7xl px-4 py-6`, forms cap at
`max-w-2xl`. Design the narrow layout as you go rather than retrofitting it.

---

## 11. Accessibility

Non-negotiable, and it is also part of the marking.

- **Contrast.** Every pair below was measured, not eyeballed. Text needs 4.5:1, UI outlines
  need 3:1. Stay on the tokens and you inherit these.

  | Pair                                     | Ratio  |
  | ---------------------------------------- | ------ |
  | `text-fg` on `bg-surface`, light          | 18.1:1 |
  | `text-fg` on `bg-surface`, dark           | 16.5:1 |
  | `text-fg-muted` on `bg-canvas`, light     | 7.3:1  |
  | `text-fg-muted` on `bg-canvas`, dark      | 13.3:1 |
  | `text-fg-subtle` on `bg-canvas`, light    | 4.5:1  |
  | `text-fg-subtle` on `bg-canvas`, dark     | 7.6:1  |
  | `text-primary-fg` on `bg-primary`         | 5.0:1  |
  | `text-danger-fg` on `bg-danger`           | 5.2:1  |
  | `text-warning-fg` on `bg-warning`         | 8.6:1  |
  | `text-primary-soft-fg` on `bg-primary-soft`, light | 6.1:1 |
  | `border-line-strong` on any surface       | 3.1:1 or better |
  | `ring-focus` on `bg-canvas`               | 4.8:1 or better |

- **Keyboard.** Every action reachable by Tab in a sensible order. Escape closes layers.
  Enter submits. Focus moves into a dialog on open and back to the trigger on close.
- **Focus is visible, always.** Global 2px outline at 2px offset. Removing it fails the audit.
- **Semantics.** Real `<button>`, `<a>`, `<table>`, `<label>`. A `div` with an `onClick` is a
  bug. Inputs are tied to labels by `id`, errors by `aria-describedby`.
- **Colour is never alone.** Status shows text. Charts vary shape or label, not just hue.
- **Images and icons.** Meaningful ones get alt text, decorative ones get `aria-hidden`.
- **Motion.** Respect `prefers-reduced-motion`, already wired globally.

---

## 12. Content and formatting

Consistency in what the screen says matters as much as how it looks.

| Thing              | Format                          | Note                                          |
| ------------------ | ------------------------------- | --------------------------------------------- |
| Date               | `13 Aug 2026`                   | Never `13/08/26`, ambiguous across locales     |
| Date and time      | `13 Aug 2026, 14:30`            | 24 hour, no am/pm                              |
| Relative time      | `2 hours ago`                   | Under 24h only, with the exact value in `title` |
| Currency           | `₹1,240.00`                     | Indian grouping, two decimals, `tabular-nums`  |
| Patient ID, MRN    | `font-mono` and uppercase       | Never wrapped or truncated                     |
| Vitals and dosage  | Value and unit, `120/80 mmHg`   | Unit never dropped                             |
| Missing value      | `Not recorded`                  | Distinguish from a real zero                   |
| Not applicable     | `N/A`                           | Only when it genuinely cannot apply            |

Buttons say what happens: `Admit patient`, not `Submit`. Errors say what to do next, not what
the server thinks: `Enter a valid 10-digit mobile number`, not `Validation failed`. Sentence
case for everything except the column headers in section 4.2. Never show a raw stack trace or
a database error to a user.

Patient names, diagnoses and notes are real content in the demo even though the data is
synthetic. Do not put placeholder jokes in seeded data.

---

## 13. Before you open a pull request

- [ ] No hex, `rgb()` or `oklch()` anywhere in a component
- [ ] No stock Tailwind colour classes (`bg-blue-500`, `text-gray-700`, ...)
- [ ] No `dark:` variants
- [ ] Checked in both themes, with the toggle
- [ ] Checked at 1440px, 1024px and 375px
- [ ] Tab through it: everything reachable, focus always visible, Escape closes layers
- [ ] Every status shows text, not just colour
- [ ] Loading, empty and error states all exist
- [ ] Spacing on the standard scale, control heights consistent within a row
- [ ] Dates, currency and IDs follow section 12
- [ ] `bun run check` and `bun run typecheck` are clean

---

## 14. Changing the system

Extending it is expected, drifting from it is not. To add a token or a component pattern:
change `frontend/app/app.css`, document it in the matching section here, and put both in the
same pull request with a short note on why the existing tokens did not cover it. A reviewer
who sees a new colour with no `DESIGN.md` change should ask for it.

Anything that changes the look of screens already built, a new brand hue for instance, needs
the team to agree first, since it touches everyone's work at once.
