# VPS Controller Roadmap

Only one phase is active at a time. A phase is complete only when its acceptance criteria are verified against the repository and, where applicable, the live system.

## Phase 0 — Prove monitoring reliability (complete, 2026-11-28)

### Result of the parallel run (2026-11-23 → 2026-11-28)

The owner accepted the evidence after 5.5 days instead of the planned two weeks: the previous monitor had no
notification channel at all, so switching it off removed no alerting.

- Nine real checks, 60 s interval: 7,906 of 7,914 expected results each (99.9 %); the remainder is explained by
  ~60 ms scheduling drift per run. No gap longer than three intervals, no controller or database restart.
- Real outages were detected and debounced as designed: a client health endpoint failed twice in a row
  (threshold 2) and produced one down and one recovery notification; isolated single failures (a resolver hiccup
  hitting three checks in the same second, single timeouts) produced none. No failed Telegram delivery and no
  failed heartbeat in the logs.
- The previous monitor agreed on every service both watched (no downs), had **no notification channel**, and
  reported 8 of its 13 monitors at 0 % for the whole window without anyone being told — retired or unreachable
  services, plus one site behind Basic Auth that the controller correctly accepts as `401`.
- Cut-over: the previous monitor was stopped, its data volume archived and checksum-verified (SQLite
  `quick_check` ok), and a restore by restart was tested once (reachable again after 9 s), then stopped again.
  Volume and archive are retained; removal needs a separate approval.

### Evidence collected before the parallel run

- HTTP checks, PostgreSQL history and Telegram notifications are deployed.
- The external dead-man check is configured with a two-minute period and three-minute grace time.
- A controlled controller stop produced an external `UP → DOWN → UP` transition; heartbeat delivery and recovery are verified.
- A synthetic HTTP check produced `UP → DOWN → UP` through the probe, state machine, PostgreSQL, API and Telegram; the retained test check is now `PAUSED`.
- Controlled application, PostgreSQL and full Compose stop/start tests retained the database volume and all 777 existing probe results. The full stack recovered in 22 seconds, monitoring resumed with new results, both APIs recovered and all nine real checks returned `UP`.
- The two-week parallel observation window started on 2026-11-23; Uptime Kuma remains active until it completes.

### Work

1. Configure an external dead-man check without committing its secret URL.
2. Verify heartbeat arrival and a missed-heartbeat notification.
3. Run a synthetic outage and recovery through probe, state machine, PostgreSQL, API, UI and Telegram.
4. Verify controller, database and Compose restart recovery.
5. Observe the controller beside Uptime Kuma for about two weeks.
6. Back up and stop Uptime Kuma only after the evidence is accepted; retain a rollback path.

### Acceptance

- The external service receives regular heartbeats and alerts when they stop beyond its grace period.
- One controlled check produces exactly one down alert after its configured threshold and one recovery alert after recovery.
- API, UI, stored history and Telegram agree on the transition and duration.
- Restart tests retain configuration and history.
- All real checks return to their expected state after testing.
- The parallel-run record has no unexplained missed checks, restarts or alert discrepancies.
- Uptime Kuma is not removed before explicit approval after the observation period.

## Phase 1 — Problem-first overview (complete, 2026-11-28)

Create a mobile-first overview of active service incidents, degraded containers and data freshness. Do not add synthetic metrics or decorative charts.

### Result

- `GET /api/overview` and the default "Übersicht" tab: verdict (needs attention / unclear / calm), incident cards
  with cause and duration, source freshness, and outages of the last seven days at the alerting threshold.
- An unreachable Docker source makes the verdict "unclear", never calm; verified live by cutting the connection.
- The seven-day query reads only failures plus the first success after each run (70 instead of ~72,000 rows).
- Tests: backend 117, frontend 41, Playwright e2e 16 (Chromium and WebKit, desktop and phone) in CI.
- Live: the first real deploy surfaced two containers killed at a host shutdown; once they were removed the
  overview showed "calm" against real data. The owner opened it on a phone over the private network.
- Known limit: the application has no login of its own; private-network reachability is its only protection
  until Phase 5.

## Phase 2 — Selected Prometheus metrics (complete, 2026-12-01)

Add CPU, memory, disk and system-load time series through the Prometheus HTTP API. Keep Grafana for deeper analysis.

### Result

- `GET /api/system` and the "System" tab: free root disk, available memory, CPU busy and one-minute load over
  24 hours in five-minute steps; one switchable chart, readings older than ten minutes shown as unknown.
- Fixed server-side queries only; samples count only while the exporter is up, so a dead exporter is a gap, not
  a frozen value. An unreachable Prometheus returns 503 and never affects the overview or the checks.
- The application reaches Prometheus over a dedicated private network; Prometheus stays unpublished.
- Tests: backend 132, frontend 55, Playwright e2e 28. Verified live on a phone-sized screen with real data.

## Phase 2.5 — Schichtbuch interface (complete, 2026-12-12)

Rebuild the interface around the question "what happened, and since when?" instead of a dashboard of equal cards.
No new API endpoint: the same `/api/overview`, `/api/checks`, `/api/containers` and `/api/system` answers are read.

### Result

- The overview is a log with time as its spine: a verdict sentence, open incidents expanded at the head, past
  outages of the last seven days hanging off a hairline rail. One cobalt accent marks "now" and selection only;
  red and amber carry state alone.
- New "Stacks" view: containers grouped by their Compose project, derived from the container name. A group is as
  bad as its worst member and opens itself when it is not fine; intentionally stopped containers stay quiet.
- Severity is shape-coded on the rail (alert triangle for a problem, ring for unclear, dot for recovered), so the
  log reads without colour.
- Interface font Atkinson Hyperlegible Next, with its mono companion strictly for times, counts and measurements
  (0/O and 1/l/I never confusable at a glance). Self-hosted woff2, 51 kB, no new npm dependency.
- Container incidents deep-link to Portainer only when `VITE_PORTAINER_URL` is set at image build time; unset
  renders no link, because a dead link is worse than none.
- Contrast measured in the browser for every text node against its real ground, in both colour schemes and all
  four views: all above 4.5:1. No horizontal overflow and no console error at 1440 px or 390 px.
- Tests: backend 132, frontend 60, Playwright e2e 36 (Chromium and WebKit, desktop and phone).
- Known limit: an incident shows its cause and duration but not yet its own response-time chart; the history is
  stored but not part of the overview answer. That is Phase 4 work.

## Phase 2.6 — Sharp Instrument and host context (complete, 2026-12-13)

### Result

- Petrol accent, 4/6 px radii, one page header with the only reload control, tinted incident cards.
- System: one time window (1 h / 6 h / 24 h / 7 d) across all series, capacity rows with used-of-total, host
  snapshot (uptime, network, disk I/O, load 5/15, I/O wait, inodes), link to the hosting panel.
- A fifth destination, **Laufwerke**, added on the operator's request: every volume with used-of-total, inodes
  and a fill forecast that is shown only when the 7-day slope explains the movement of free space — the real
  root volume moves in steps, so it reads "kein stetiger Trend" instead of an invented date.
- Dienste: state counts and mean latency; Stacks: state tabs with counts; grouping by kind only from the explicit
  `vps-controller.category` label. Rail times carry their day when they are not today.
- `deploy/release.sh`: release only the pushed, CI-green HEAD with all build arguments, swap with acceptance and
  rollback.

### Original scope

Keep the four destinations. Distinguish firing alerts from unavailable sources, provide local search and status filters without leaking identifiers into URLs, and keep causes visible on phones. Use one time window across host metrics with explicit sample age, capacity references and an optional I/O snapshot. Verify light and dark palettes, keyboard and touch, empty results, missing metrics, and the supported time windows against the actual exporter. No new monitoring agent or server write controls.

## Phase 3 — Expected-versus-actual drift (complete, 2026-12-13)

Read the server inventory without write access and compare expected services with observed Docker state in tested Java domain logic.

### Result

- `GET /api/drift`: inventory intent (`agents.<key>.enabled`), the alert rule's expectation series and Docker,
  compared in `DriftRules` (17-row table test). The inventory turned out to be generated from live state, so its
  container list is a copy of reality, not intent; only the agent section carries intent.
- First live run: 13 agent containers, 10 agree; the alert rule still expects one retired container and knows two
  containers the inventory does not. Before, that showed only as one phantom critical alert.
- Mounted read-only as a single file; no source failing silently (503 for inventory or Docker, "unbekannt" for the
  rule).
- Not covered: containers that are neither in the inventory's agent section nor in the rule are invisible to this
  comparison — deriving "this is an agent" from a name is the guess the project forbids.

## Phase 4 — Incident timeline (active)

Persist and explain state transitions, outage duration and relevant technical context without building a ticketing system.

### First slice (2026-12-12)

- Every past outage in the Schichtbuch opens its cause on demand: `GET /api/checks/{id}/outage?from&to` groups the
  stored failed probes of that window by message (count, first, last) in one indexed query.
- `FailureHint` names where in the chain a failure points, only where the evidence proves it: 502/504 = the proxy
  answered and the service behind it did not, 52x = Cloudflare could not reach the server, a timeout, an
  unresolvable name. Unknown codes get no hint instead of a guess.
- Outages that share a proven part of their path are one row (`SharedCause`): name resolution failing for at least
  three services on at least two domains within two-minute steps points at the probing server's resolver or a common
  DNS provider, not at the services. Simultaneity alone never groups; the real 9-service drop on 2026-12-09 was
  exactly this case.
- Every open incident can be copied as a plain-text handoff for the operator.
- The cause also says whether the service was already slowing down: the median response time of the successful
  probes in the hour before the outage against the 24 hours before that. "Slower" needs twice the usual, at least
  100 ms more and three probes, so jitter on a fast service is not called a slowdown.
- Not in this phase: container transitions. Docker keeps no history the controller could read; that needs its own
  recorder and is a decision of its own.

## Phase 5 — Private device access (planned)

Provide authenticated private-network access for trusted devices while keeping the application off the public internet.

## Phase 6 — Portfolio evidence (planned)

Publish an architecture explanation, verified engineering decisions and synthetic screenshots or a synthetic static demo. Never connect a public demo to the real VPS.