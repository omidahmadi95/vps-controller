# Idea: upstream update check

Status: idea, not on the roadmap. Source: an earlier standalone inventory script (Python, archived privately).

Drift (`/api/drift`) answers *"does the host match the intended state?"*. It does not answer
*"is a newer version of what we run available?"*. This note keeps the approach for when that question matters.

## Approach (read-only, no updates performed)

- **Container images:** query the registry's v2 API for the manifest digest of the running tag
  (`HEAD /v2/<name>/manifests/<tag>`, anonymous bearer-token flow, accept OCI index + Docker manifest list types)
  and compare it with the local image's repo digest. Same tag, different digest = upstream moved.
- **Git checkouts:** `git ls-remote --tags <origin>` (latest tag preferred), else `HEAD`; compare with the local
  commit.
- **Result per entry:** `name, type, current, latest, drift_detected, source_url, checked_at, error`.
  Anything that could not be determined is `unknown` — never guessed and never shown as "up to date".
- Timeouts per source (~20 s), one failure does not abort the run.

## Fit with the controller

A scheduled job next to the checks; results as a read-only list with deep links to the release page.
No auto-update and no write path: updating stays a deliberate, approved operator action.
