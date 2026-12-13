# VPS Controller

A small dashboard that answers two questions about my server: **which containers are not fine right now?**
(V1) and **which of my HTTP endpoints is not answering?** (V2).

Spring Boot reads the container list from the Docker Engine API, turns Docker's raw state and free-text
status into one unambiguous state; separately it probes configured HTTP endpoints on a schedule, keeps their
state and history in PostgreSQL and alerts on a state change. A React page lists the problems first.

## System: host metrics

Set `PROMETHEUS_URL` to a private Prometheus endpoint reachable **from the backend**, not the browser. The System tab tracks free root disk space, available RAM, CPU utilisation, load, swap and CPU steal. `GET /api/system?range=24h` accepts `1h`, `6h`, `24h` (default) and `7d`, sampled every 15, 30, 60 and 300 seconds respectively. The host snapshot adds capacity, uptime, throughput, I/O wait, inode usage and longer load averages; missing figures are unknown, not zero. Hover or tap to read a sample. Missing samples leave gaps; readings older than ten minutes are not presented as current. If Prometheus is unavailable or unconfigured, `GET /api/system` returns 503 without disabling checks or the overview. No additional metrics database or public Prometheus port is required.

The same endpoint also feeds the log: alerts Prometheus is **firing** become incidents of kind `ALERT`, with
`severity: PROBLEM` for `severity="critical"` labels and `UNCERTAIN` for every other. Pending alerts are left
out — their condition has not held for the rule's duration, so the server has not raised them either. The
`alerts` source reports `OK`, `UNREACHABLE` (plus one UNCERTAIN incident, never silence) or `NOT_CONFIGURED`.

## Container states (V1)

| State | Meaning |
|---|---|
| **Läuft** | running, and either healthy or without a health check |
| **Gestört** | unhealthy, restart loop, crashed (exit ≠ 0) or dead |
| **Gestoppt** | exited cleanly (exit 0), paused or never started |
| **Unbekannt** | health check still starting, unknown Docker state, missing exit code |
| **Nicht erreichbar** | the Docker source did not answer usably — the API returns 503, never an empty list |

Rule: only a container that is *proven* to run is shown as «Läuft». Anything uncertain is something else.

## Availability checks (V2)

V2 exists to replace Uptime Kuma: the same job (is my endpoint up, how has it behaved lately, tell me when it
changes) done with fewer moving parts — one Spring Boot app instead of a separate Node service, checks defined
in a file in this repo, history in PostgreSQL, and the same read-only Docker state V1 already shows.

**State machine** (pure class `CheckStateMachine`, table-tested):

| State | Label | Goes to |
|---|---|---|
| `PENDING` | Wird geprüft | `UP` on the first success, `DOWN` after `failureThreshold` consecutive failures |
| `UP` | Erreichbar | `DOWN` after `failureThreshold` consecutive failures; a single blip does not count |
| `DOWN` | Ausgefallen | `UP` after `recoveryThreshold` consecutive successes |
| `PAUSED` | Pausiert | a check that is no longer in the checks file; its history is kept, not deleted |

**How it works**

- Checks come from a YAML file (`vps.checks.file`, default `./checks.yml`). On startup they are upserted by
  name into `http_check`; a check removed from the file is marked disabled and shown as `PAUSED`.
- One scheduler tick every 5 s runs every due check concurrently on **virtual threads**, at most once in flight.
- The probe is the JDK `HttpClient` (normal redirects, connect + request timeout). A response outside the
  configured `accept` range is a failure; timeouts, DNS/connection errors and TLS errors each get a short
  German message (`HTTP 525 (erwartet 200-399)`, `Zeitüberschreitung nach 10 s`, `Keine Verbindung: …`, `TLS-Fehler: …`).
- Every result goes into `check_result`; state and counters live in `check_state`. Uptime (24 h / 30 d) and
  the 30-minute history buckets are computed in SQL. A daily job deletes results older than 30 days.
- Alerts: `TelegramNotifier` when `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` are set, otherwise `LogNotifier`.
  A send failure is logged, retried once and never breaks checking; the token is never logged.
- Dead-man switch: if `vps.heartbeat.url` is set it is pinged after each successful cycle, at most once per 60 s.

## Architecture

```
React (Vite, TS) ──/api──▶ Spring Boot 4 (Java 25) ──HTTP GET──▶ docker-socket-proxy ──▶ Docker     (V1)
   localhost:5173            127.0.0.1:8080               HTTP GET──▶ https://…  (checks, V2)
                                                          JDBC ─────▶ PostgreSQL (state + history)
                                                          HTTPS ────▶ api.telegram.org (alerts, optional)
```

- `ContainerStatusMapper` / `DockerClient` / `ContainerService` / `ContainerController` – V1, unchanged.
- `CheckStateMachine` – the state rules above, no I/O.
- `HttpProbe` – one GET with the configured timeout; classifies the outcome.
- `CheckScheduler` – the 5 s tick; `CheckRunner` runs one check end-to-end (probe → state machine → persist → notify).
- `CheckRepository` – all SQL for definitions, state, results, uptime and buckets.
- `CheckController` – `GET /api/checks` and `GET /api/checks/{id}/history`.

## API

`GET /api/containers` — see the V1 contract below.

```json
{ "checkedAt": "2026-11-22T20:00:00Z",
  "containers": [ { "name": "api", "image": "app:1", "state": "DEGRADED", "label": "Gestört",
                    "detail": "Health-Check schlägt fehl", "stack": "billing" } ] }
```

`stack` is the Compose project read from the container's `com.docker.compose.project` label, or `null` for a
container started by hand. The UI groups by it; the name is never parsed into a project.

Source unreachable → `503 application/problem+json`:
`{ "title": "Nicht erreichbar", "status": 503, "detail": "…", "state": "UNREACHABLE", "checkedAt": "…" }`

`GET /api/checks` — sorted by urgency (`DOWN`, `PENDING`, `UP`, `PAUSED`), then name:

```json
{ "checkedAt": "2026-11-23T10:00:00Z",
  "checks": [ { "id": 3, "name": "Shop", "url": "https://shop.example.org/health", "state": "DOWN",
                "label": "Ausgefallen", "since": "2026-11-23T09:41:00Z",
                "lastCheckedAt": "2026-11-23T09:59:30Z", "lastStatusCode": 525, "lastLatencyMs": null,
                "lastError": "HTTP 525 (erwartet 200-399)", "uptime24h": 0.0, "uptime30d": 61.3 } ] }
```

`GET /api/checks/{id}/history?hours=24` (`hours` 1..720, default 24) — fixed 30-minute windows, oldest first;
empty windows have `total: 0` and `avgLatencyMs: null`. Unknown id → `404` ProblemDetail, bad `hours` → `400`.

```json
{ "checkId": 3, "from": "2026-11-22T10:00:00Z", "to": "2026-11-23T10:00:00Z",
  "buckets": [ { "start": "2026-11-22T10:00:00Z", "total": 30, "failed": 0, "avgLatencyMs": 81 } ] }
```

`GET /api/health` → `{ "ok": true }` (used by the container healthcheck).

## Configuration (environment variables)

| Variable | Default | Purpose |
|---|---|---|
| `DB_URL` | `jdbc:postgresql://localhost:5432/vpscontroller` | PostgreSQL for state and history |
| `DB_USER` / `DB_PASSWORD` | `vpscontroller` / *(empty)* | database credentials |
| `VPS_DOCKER_URL` | `http://127.0.0.1:2375` | Docker source for V1 (docker-socket-proxy) |
| `VPS_CHECKS_FILE` | `./checks.yml` | checks YAML; a missing file means zero checks, not a failure |
| `HEARTBEAT_URL` | *(empty)* | dead-man switch, pinged after each successful cycle |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` | *(empty)* | Telegram alerts; without them alerts only go to the log |

The app starts and serves `/api/containers` even when the checks file is missing (a warning is logged, zero
checks are active).

### Frontend build arguments

The UI is compiled into the image, so these are **build-time** values (`--build-arg`), not runtime environment:

| Variable | Default | Purpose |
|---|---|---|
| `VITE_PORTAINER_URL` | *(empty)* | Portainer base including the environment, e.g. `https://portainer.example.org/#!/1/docker`. Container incidents then offer a deep link to that container's logs. Unset means no link is rendered at all — a dead link is worse than none. |
| `VITE_HOSTINGER_URL` | *(empty)* | hosting panel of the VPS; the system view links to it. |

`deploy/release.sh` does the whole release for the pushed, CI-green HEAD with these values from the
git-ignored `deploy/release.env` (see `deploy/release.env.example`): local `linux/amd64` build, image over SSH,
`deploy/swap.sh` on the host with acceptance and automatic rollback.

```bash
docker build --platform linux/amd64 -f backend/Dockerfile \
  --build-arg VITE_PORTAINER_URL=https://portainer.example.org \
  -t vps-controller:<commit> .
```

## Expected versus actual (`GET /api/drift`)

Three sources per agent container, compared in `drift/DriftRules` (pure Java, table-tested):

- **Inventory** (intent): a YAML file mounted read-only (`VPS_INVENTORY_FILE`). Only `metadata.generated` and
  `agents.<key>.{name, enabled, container}` are read; nothing else in the file is touched.
- **Alert rule** (optional): two Prometheus series whose `name` label lists the containers the rule expects
  active or paused (`VPS_DRIFT_RULE_ACTIVE`, `VPS_DRIFT_RULE_PAUSED`). Unreadable means "unknown", never a finding.
- **Docker**: the read-only container list. Unreachable fails the whole answer with 503, because without it every
  expected container would read as missing.

| Finding | Meaning |
|---|---|
| Soll laufen, läuft nicht | enabled in the inventory, stopped or absent |
| Pausiert, läuft aber | disabled in the inventory, running |
| Alarmregel weicht ab | rule and inventory disagree — an outage would stay silent, or a pause would alarm |
| Alarmregel veraltet | the rule expects a container that exists nowhere |
| Nicht im Inventar | the rule knows a container the inventory does not |

## Directory sizes (`GET /api/directories?path=`)

The controller cannot and must not read the host's directories: they hold every project's secrets. Instead
`deploy/dir-sizes/` installs a systemd timer (every 30 min, idle I/O priority) that writes only `du` sizes below
`/srv` (four levels, directories of at least 10 MB) to node-exporter's textfile collector as
`vps_controller_dir_bytes{path=…}`. The API returns one level at a time with the rest that no listed child
explains; a scan older than 90 minutes is marked stale, none at all is a 503.

## Deploy artefacts (in the repo, not deployed by it)

- `backend/Dockerfile` – multi-stage, builds the React UI and Spring API together for `linux/amd64`, runs as a
  non-root user on `eclipse-temurin:25-jre-alpine` with `-Xmx256m -XX:+UseSerialGC`, and exposes the bundled UI
  at `/` plus the API under `/api`. Build from the repository root:
  `docker build --platform linux/amd64 -f backend/Dockerfile -t vps-controller:latest .`.
- `deploy/vps-controller.compose.yml` – `app` + `db` (`postgres:17.11-alpine`, 128 MB, named volume). The app
  is published only on `127.0.0.1:18090`, has `mem_limit 384m` and `no-new-privileges`, and joins the external
  network of docker-socket-proxy to reach it by name. Copy `deploy/.env.example` to `deploy/.env`, put
  `checks.yml` next to the compose file, then `docker compose -f deploy/vps-controller.compose.yml up -d`.
- `deploy/docker-socket-proxy.compose.yml` – the read-only proxy, on a fixed network named `docker-socket-proxy`.
- `deploy/checks.example.yml` – example checks.

## Security assumptions

- The controller never touches the Docker socket. It talks to
  [docker-socket-proxy](https://github.com/Tecnativa/docker-socket-proxy) with only `CONTAINERS=1`; every
  `POST`/`DELETE` and every other API section is refused by the proxy.
- The proxy listens on the server's loopback only (`deploy/docker-socket-proxy.compose.yml`); the laptop reaches it through an SSH tunnel.
- The backend binds to `127.0.0.1`; in the container it binds all interfaces but the published port stays
  loopback-only. It runs as a non-root user. No credentials live in this repo — the Telegram token, database
  password and heartbeat URL come from the environment only.
- V1 has no login because nothing is reachable from outside; authentication comes with the first deployment.

## Run locally

```bash
ssh -N -L 2375:127.0.0.1:23750 <server>          # tunnel to the proxy
docker run -d --name vpsc-db -e POSTGRES_DB=vpscontroller -e POSTGRES_USER=vpscontroller \
  -e POSTGRES_PASSWORD=dev -p 5432:5432 postgres:17.11-alpine
cd backend && ./mvnw spring-boot:run              # Java 25; DB_URL/VPS_DOCKER_URL/VPS_CHECKS_FILE override the defaults
cd frontend && npm ci && npm run dev              # http://localhost:5173
```

## Tests

- `backend`: `./mvnw verify` – 90 tests. V1: state table (20 cases), client error paths with
  `MockRestServiceServer`, `@WebMvcTest` for the 200 and the 503 contract, sorting. V2: state-machine table
  (`@CsvSource`), `accept`-range parsing, probe against a local `HttpServer` (200, 500, accepted 401, timeout,
  closed port), `CheckRunner` end-to-end against a local server + real Postgres with a fake clock, repository/
  uptime/bucket SQL with Testcontainers Postgres, `@WebMvcTest` for both new endpoints (200, 404, 400),
  Telegram notifier against a local `HttpServer` (message text, retry, no token in the log).
- `frontend`: `npm test` (Vitest) – the page never shows an empty "all fine" list when the API fails.
- CI: GitHub Actions runs both on every push (Testcontainers works on `ubuntu-latest`).

## Not (yet) in scope

Container control, own metrics storage, charts, Raspberry Pi, Hermes details, Prometheus.