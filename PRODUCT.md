# Product

<!-- impeccable:product-schema 1 -->

> Inferred from `docs/VISION.md`, `docs/ROADMAP.md`, `AGENTS.md` and the live app on 2026-12-12. The owner delegated
> the interview ("ich lasse es dir"); facts marked *(inferred)* await his confirmation.

## Platform

web

## Users

One owner-operator who runs a single VPS with ~70 containers (agents, client sites, automation, monitoring). He checks
it on a phone over a private tailnet several times a day and on a desktop when something is wrong. A second, occasional
audience is a recruiter or client watching him demo it *(inferred from the project's portfolio purpose)*.

## Product Purpose

Answer one question first: what is wrong on the server right now, and where do I need to act. Success is a phone glance
that is either calm and trustworthy, or names the incident, its cause, its duration and whether an alert already went out.

## Positioning

A layer above Uptime Kuma, Portainer and Grafana: it correlates HTTP checks, read-only Docker state, Prometheus metrics,
the expected inventory and alert delivery into one verdict. None of those tools says "4 services failed together behind
one proxy, alert sent 14:21, the container is up but answers 502".

## Operating Context

- Morning 10-second check on the phone; Telegram alert at night leads to the incident on the phone; a desktop deep look
  when acting; a weekly look at what failed repeatedly.
- Actions happen elsewhere: logs and restarts in Portainer, metric exploration in Grafana. The controller links out.
- Reached only inside a private tailnet under its own hostname with real TLS. No login of its own.

## Capabilities and Constraints

- Live: HTTP checks with debounce, PostgreSQL history, Telegram alerts, external dead-man heartbeat, read-only Docker
  state via docker-socket-proxy, 24 h Prometheus host metrics, overview verdict with source freshness.
- Planned: expected-vs-actual drift against the server inventory (Phase 3), correlated incidents with alert log
  (Phase 4).
- Read-only by design: no start/stop/restart/kill/exec, ever.
- Unknown or stale data is never shown as healthy. Every displayed number comes from a real source.
- UI copy German with Swiss spelling (`ss`). Java 25 / Spring Boot 4 backend, React + TypeScript frontend bundled into
  the jar. Icons `lucide-react`; charts Recharts only for real time series.

## Brand Commitments

- Name: "VPS Controller". No logo.
- Existing direction in code (`frontend/src/index.css`): "exact, watchful, quiet; night-shift control desk"; one cool
  ink-grey neutral ramp, one accent, state = colour + shape icon + text, light and dark first-class.

## Evidence on Hand

- Real but private: live server data. It must never appear in the public repo, screenshots or demos; mockups use
  synthetic data (`example.org`, invented names).
- Real counts usable as design input (not to publish verbatim): ~71 containers, 15 intentionally stopped, 9 HTTP checks,
  one 7-service simultaneous outage in the last week.

## Product Principles

1. Problems first; an all-clear stays quiet but proves it was checked.
2. One truth per question: detect and explain here, act in the source tool.
3. Nothing uncertain is green.
4. Explain, don't just list: cause, duration, what happened around it.
5. Phone first, keyboard complete.

## Accessibility & Inclusion

WCAG AA; state readable without colour (shape + text); keyboard operable; reduced motion and reduced transparency
respected; usable at 390 px.
