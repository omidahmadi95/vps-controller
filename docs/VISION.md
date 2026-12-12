# VPS Controller Vision

## Purpose

VPS Controller is a private, mobile-first operations view for one VPS. It answers one question first:

> What is wrong right now, and where do I need to act?

It combines service availability, read-only Docker state, selected host metrics, expected-versus-actual drift and incident history. The project also demonstrates production-oriented Java, Spring Boot, React, PostgreSQL, testing and least-privilege infrastructure work.

## Product principles

- Problems first; an all-clear state stays quiet.
- Unknown or stale data is never presented as healthy.
- Every displayed metric comes from a real source.
- The interface remains useful on a phone and accessible by keyboard.
- Operational logic belongs in tested backend domain code, not presentation code.
- Real infrastructure identifiers and secrets never enter this public repository.

## Boundaries

- Uptime Kuma may be retired only after a proven parallel run and a tested rollback.
- Portainer remains the tool for logs and manual container operations.
- Grafana remains the tool for detailed metric analysis.
- VPS Controller may link to those tools but does not embed or reimplement them.
- Docker access remains read-only through docker-socket-proxy.
- No start, stop, restart, kill, delete or arbitrary command actions.
- The production UI remains private and loopback-bound until private-network access is introduced.
- A public portfolio demo, if built, uses synthetic data only.

## Target views

1. **Overview** — active incidents, degraded containers, critical host signals, drift and data freshness.
2. **Services** — current status, latency, response code, availability and history.
3. **System** — a small set of real Prometheus time series with links to Grafana.
4. **Containers** — read-only state, urgency and links to Portainer.
5. **Drift** — expected services compared with observed Docker state.
6. **Incidents** — transitions, duration, cause and relevant surrounding signals.

## Architecture direction

- Java 25 and Spring Boot 4 provide API and domain logic.
- React and TypeScript provide the interface.
- PostgreSQL and Flyway store state, history and incidents.
- Prometheus is queried through its HTTP API for selected metrics.
- Testcontainers verifies PostgreSQL behaviour.
- The frontend is bundled into the Spring Boot image.
- Images are built locally and transferred to the VPS; the VPS is not a build machine.

## Interface direction

The UI is a calm, precise control surface rather than a generic admin template. State is communicated with text and shape as well as colour. Dark mode, light mode, reduced motion, reduced transparency and mobile layouts are first-class requirements.

Component catalogues such as Magic MCP/21st.dev, Watermelon UI and React Bits are research sources, not design systems to install wholesale. Existing code is preferred. A borrowed component must solve a concrete problem, fit existing tokens, remain accessible and justify any dependency.
