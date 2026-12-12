#!/usr/bin/env bash
# Release the pushed, CI-green HEAD: build locally for linux/amd64, ship the image over SSH, swap with
# acceptance and automatic rollback (deploy/swap.sh). The VPS never builds. Values: deploy/release.env.
set -euo pipefail
cd "$(dirname "$0")/.."
# shellcheck disable=SC1091
source deploy/release.env
: "${SSH_HOST:?}" "${APP_DIR:?}" "${APP_PORT:?}"

[ -z "$(git status --porcelain)" ] || { echo "Arbeitsbaum nicht sauber"; exit 1; }
SHA="$(git rev-parse HEAD)"; TAG="${SHA:0:12}"
git fetch -q origin main
[ "$(git rev-parse origin/main)" = "$SHA" ] || { echo "HEAD ist nicht origin/main"; exit 1; }

# The run for exactly this commit, not "the latest run": a newer push must not vouch for this one.
for _ in $(seq 1 40); do
  RUN="$(gh run list --commit "$SHA" --json databaseId --jq '.[0].databaseId // empty')"
  [ -n "$RUN" ] && break; sleep 15
done
[ -n "${RUN:-}" ] || { echo "kein CI-Lauf für $TAG"; exit 1; }
gh run watch "$RUN" --exit-status --interval 15 >/dev/null || { echo "CI $RUN für $TAG nicht grün"; exit 1; }
echo "CI $RUN grün für $TAG"

docker build --platform linux/amd64 -f backend/Dockerfile \
  --build-arg VITE_PORTAINER_URL="${VITE_PORTAINER_URL:-}" --build-arg VITE_HOSTINGER_URL="${VITE_HOSTINGER_URL:-}" \
  -t "vps-controller:$TAG" .
docker save "vps-controller:$TAG" | gzip -1 | ssh "$SSH_HOST" 'gunzip | docker load'
# shellcheck disable=SC2029  # expanded locally on purpose: the host gets plain values
ssh "$SSH_HOST" "sudo -n env NEW_TAG=$TAG APP_DIR=$APP_DIR APP_PORT=$APP_PORT bash -s" < deploy/swap.sh