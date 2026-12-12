# Agent Working Agreement

## Start here

Before changing the project:

1. Read `docs/VISION.md`, `docs/ROADMAP.md` and this file.
2. Load the `vps-controller-development` skill.
3. Inspect the current repository, callers, tests, deployment and relevant live state.
4. Work only on the active roadmap phase.
5. Present scope, risks and measurable acceptance criteria before implementation; wait for approval when it has not already been given.

## Scope discipline

- Prefer the smallest complete change and existing project patterns.
- Do not introduce speculative abstractions or unrelated refactors.
- Portainer and Grafana remain separate tools.
- Docker remains read-only; never add lifecycle or arbitrary command operations.
- Keep real hostnames, IP addresses, container names, agent names and credentials out of the public repository.
- Never expose production data in screenshots or demos.

## Backend

- Keep operational decisions in tested Java domain logic.
- Preserve explicit unknown, stale and unreachable states.
- Give every external HTTP call connect and read timeouts.
- Notification and heartbeat failures must not block monitoring.
- Use PostgreSQL only for real state, history and incident requirements; manage schema changes with Flyway.

## Frontend

- UI copy is German with Swiss spelling (`ss`, not `ß`); code and repository documentation are English.
- Design for mobile, keyboard access, WCAG AA, reduced motion and reduced transparency.
- Provide loading, empty, error, stale and populated states where applicable.
- Use `lucide-react` for icons, TanStack Query only for server state, and Recharts only for real time series.
- Search Magic MCP/21st.dev, Watermelon UI or React Bits only for a concrete need. Compare at most three candidates, reuse source selectively and avoid a component-sampler result.
- Do not add a dependency when existing React/CSS or a platform feature is smaller and equally correct.

## Verification

- Develop test-first for non-trivial logic.
- Run relevant backend and frontend tests, lint and production builds.
- Use Playwright for affected user flows in Chromium and WebKit at mobile and desktop sizes.
- Build production images locally, never on the VPS.
- Verify CI and read back live state after deployment before claiming success.
- Document rollback for production changes.
- Do not commit or push unless explicitly asked.

## Production safety

- Keep the application bound to `127.0.0.1` on the server until the private-access phase.
- Store secrets only in the protected server environment.
- Preserve docker-socket-proxy and its least-privilege network policy.
- Treat Docker-daemon and VPS restarts as maintenance actions requiring separate approval.
- Keep Uptime Kuma running throughout Phase 0 until the observation evidence is accepted.
