---
name: VPS Controller
description: Private night-shift logbook for one server — what is wrong now, since when, and why
colors:
  ink-bg: "#0d1220"
  ink-side: "#090d18"
  ink-surface: "#131a2b"
  ink-raised: "#1e2840"
  ink-sunk: "#182036"
  ink-text: "#e3e8f4"
  ink-text-2: "#aeb8cf"
  ink-text-3: "#8893ad"
  paper-bg: "#f5f7fc"
  paper-side: "#eceff8"
  paper-surface: "#ffffff"
  paper-text: "#141a2c"
  paper-text-2: "#3d4663"
  paper-text-3: "#5d6684"
  now-dark: "#7aa2ff"
  now-light: "#2f5bd3"
  bad-dark: "#ff8f8f"
  bad-dot-dark: "#ff8f8f"
  bad-light: "#b42318"
  badge-bad: "#dc2626"
  warn-dark: "#e8b86a"
  warn-light: "#8a5800"
  ok-dark: "#34d399"
  ok-light: "#047857"
typography:
  verdict:
    fontFamily: "Atkinson Hyperlegible Next, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 500
    lineHeight: "36px"
    letterSpacing: "-0.02em"
  incident-title:
    fontFamily: "Atkinson Hyperlegible Next, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 500
    lineHeight: 1.4
  body:
    fontFamily: "Atkinson Hyperlegible Next, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Atkinson Hyperlegible Next, system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 500
  figure:
    fontFamily: "Atkinson Hyperlegible Mono, ui-monospace, monospace"
    fontSize: "22px"
    fontWeight: 500
    lineHeight: "28px"
  time:
    fontFamily: "Atkinson Hyperlegible Mono, ui-monospace, monospace"
    fontSize: "12px"
    fontWeight: 400
rounded:
  chip: "4px"
  control: "4px"
  card: "6px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  page: "32px"
components:
  incident-open:
    backgroundColor: "{colors.ink-surface}"
    rounded: "{rounded.card}"
    padding: "14px 16px"
  chip-bad:
    textColor: "{colors.bad-dark}"
    rounded: "{rounded.chip}"
    height: "24px"
  button-secondary:
    backgroundColor: "{colors.ink-surface}"
    textColor: "{colors.ink-text}"
    rounded: "{rounded.control}"
    height: "32px"
  nav-row:
    rounded: "{rounded.control}"
    height: "34px"
  tabbar-badge:
    backgroundColor: "{colors.badge-bad}"
    textColor: "#ffffff"
---

## Overview

The overview is a **Schichtbuch** in the form of a shift plan, not a dashboard. One verdict line (state dot, sentence,
freshness stamp; counts inline on the phone), then **Offen**: one row per open incident with its date and time, cause,
open duration and the one action that leads to the fix. Stale expectations are a muted note line, never a card. Then
**Sieben Tage**: one 0–24 h band per local day, red ticks for outages over the alarm threshold, an outlined amber span
for what is still open, a blue line for now — so *when* it broke reads as fast as *how often*. The outage list under
the bands is the same data as text, each with its cause on demand. A *Lage* column (desktop) carries only what is not
fine plus the sources. Other views (Dienste, Stacks, Soll/Ist, System) are calm tables in the same vocabulary.

Use scene: one owner, phone in a dark room after a Telegram alert; desktop when acting. That is why dark ("Nacht") is
the default and the font is chosen for glance-legibility.

## Colors

Restrained: an ink-tinted near-black ramp (paper ramp in light mode), three text roles, and colour only with meaning.

- **Palette Nachtblau:** a cool blue-black ramp (blue-white paper in light mode). The wordmark mark is the one place the
  blue accent is decoration; every state stays text + shape.
- **Blue = now and selection, nothing else.** The now line in the day bands, the live stamp value, the selected tab. Charts and
  historical traces are neutral grey; links are neutral with an underline.
- **Red = open incident** (row tint with a red edge, chip, band tick). The verdict sentence stays in text colour
  unless an outage is confirmed; its state is the dot in front. **Amber = deviation / pressure** (drift, swap, certificate).
  **Green = recovered** past events and fresh sources.
- In calm, host bars go neutral; nothing amber or red appears unless a value is actually out of bounds.
- Small white-on-red text (tab badge) uses `#dc2626` for ≥4.5:1.

## Typography

Atkinson Hyperlegible Next for the interface, Atkinson Hyperlegible Mono strictly for times, counts, sizes and hosts
(0/O and 1/l/I never confusable at a glance). Two weights: 400 and 500. Hierarchy: verdict 28 px (22 on phone),
section headings 15 px, incident title 16 px, body 14, labels 12.5, mono times 12. Swiss thousands separator `’`,
German decimal comma, sentence case, no uppercase tracked labels.

## Layout

- Desktop: 232 px sidebar (views with mono counts, data sources with age at its foot) + content; Schichtbuch content
  is log `1fr` + Lage `420px`, gap 32.
- Open row grid: `date+time 104px · content · duration`, actions under the content; on the phone date and duration
  share the first line. Day bands: `day 76px · band · count 112px` (phone: no count column).
- Phone ≤900 px: no sidebar; sticky translucent header, counter strip directly under the verdict, translucent bottom
  tab bar with count badges; Lage panel after the log.
- Spacing on a 4 px grid; more space above a heading than below.

## Elevation & Depth

Dark: surface steps plus hairlines (`text at 8–15%`), no shadows. Light: hairlines, one soft float shadow only for
floating chrome. Translucency (`backdrop-filter`) only on phone header and tab bar, with a solid fallback under
`prefers-reduced-transparency`.

## Shapes

Chips 6, controls 8, cards 14. The Jetzt marker is a 12 px square rotated 45° (the diamond) — the product's signature,
used once per time-based view (log head, right end of the CPU chart). Open-incident nodes are the lucide alert
triangle; past nodes are small dots (green recovered, hollow quiet).

## Components

- **Incident (open):** whole-card red-tint border; header button (title, duration in mono, chips: state, alert sent,
  shared path) toggles a body. Body order: affected hosts as mono tags → cause text → actions (Portainer/Grafana) →
  one divider → chart + Ablauf timeline. No boxes inside the card. Closed bodies are `inert`.
- **Event / quiet line:** one line plus muted meta row; quiet lines in text-3 with mono counts.
- **Chip:** icon + text + tint; state never by colour alone.
- **Tables:** 10×16 cell padding, red/amber row tint only in a problem state.
- **Stack:** `<details>` card per compose project; one row per agent (gateway + TLS); memory as label/value + 6 px bar;
  intentionally stopped containers fold into one line.

## Do's and Don'ts

- Do derive every count, row and sentence from one fixture; the overview and drill-downs must never disagree.
- Do say what is confirmed vs. inferred ("Bestätigt ist nur der gemeinsame Weg").
- Do keep motion to state: chevron rotate, body expand 260 ms, press scale .98; nothing loops except the live stamp text.
- Don't add stat-card grids, sparklines, gradients, glass on content, or a side bar on rounded boxes.
- Don't use the blue accent for history or decoration.
- Don't add actions that act on the server; the controller links out.