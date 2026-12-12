---
name: VPS Controller
description: Private night-shift logbook for one server — what is wrong now, since when, and why
colors:
  ink-bg: "#0f1419"
  ink-side: "#0a0f14"
  ink-surface: "#151b21"
  ink-raised: "#232b33"
  ink-sunk: "#1b2229"
  ink-text: "#dee3ea"
  ink-text-2: "#b5c1be"
  ink-text-3: "#9ba9a6"
  paper-bg: "#f7f9ff"
  paper-side: "#f0f4fb"
  paper-surface: "#ffffff"
  paper-text: "#171c21"
  paper-text-2: "#3c4947"
  paper-text-3: "#566461"
  now-dark: "#4fdbc8"
  now-light: "#006b5f"
  bad-dark: "#ffb4ab"
  bad-dot-dark: "#ffb4ab"
  bad-light: "#ba1a1a"
  badge-bad: "#dc2626"
  warn-dark: "#ffb95f"
  warn-light: "#855300"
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

The overview is a **Schichtbuch** (shift log), not a dashboard. Time is the spine: a hairline rail with mono times;
the head of the rail is *Jetzt* (verdict + freshness stamp), open incidents stand expanded right under it, past events
hang off the rail, and quiet hours fold into one line that proves they were watched
(`bis 12:16 ruhig · 2'412 Prüfungen`). A *Lage* column (desktop) or counter strip (phone) carries only what is not fine
plus host pressure. Other views (Dienste, Stacks, Soll/Ist, System) are calm tables in the same vocabulary.

Use scene: one owner, phone in a dark room after a Telegram alert; desktop when acting. That is why dark ("Nacht") is
the default and the font is chosen for glance-legibility.

## Colors

Restrained: an ink-tinted near-black ramp (paper ramp in light mode), three text roles, and colour only with meaning.

- **The wordmark mark is the one place petrol is decoration.** Brand identity, not state; every state stays
  text + shape.
- **Petrol = now and selection, nothing else.** The Jetzt diamond, the live stamp value, the selected tab. Charts and
  historical traces are neutral grey; links are neutral with an underline.
- **Red = open incident** (border tint, chip, rail node). **Amber = deviation / pressure** (drift, swap, certificate).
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
- Log entry grid: `time 56px · rail 24px · content`, column gap 12 (phone 40 · 20 · gap 8). The rail sits at
  `time + gap + rail/2` so it passes through every node.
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
- Don't use petrol for history or decoration.
- Don't add actions that act on the server; the controller links out.