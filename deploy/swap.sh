#!/bin/bash
# Tag swap with acceptance and automatic rollback. Run as root on the host, fed by deploy/release.sh.
# Compose MUST run from the real directory with project name vps-controller, otherwise it derives a
# different project and starts with 0 checks.
set -euo pipefail
trap 'echo "FEHLER bei: $BASH_COMMAND"' ERR
: "${NEW_TAG:?}" "${APP_DIR:?}" "${APP_PORT:?}"
BASE="http://127.0.0.1:$APP_PORT"

cd "$APP_DIR"
OLD_IMAGE="$(grep -E '^APP_IMAGE=' .env | cut -d= -f2-)"
NEW_IMAGE="vps-controller:$NEW_TAG"
echo "alt=$OLD_IMAGE neu=$NEW_IMAGE"
[ "$OLD_IMAGE" = "$NEW_IMAGE" ] && { echo "schon aktiv, nichts zu tun"; exit 0; }
docker image inspect "$NEW_IMAGE" >/dev/null

cp .env ".env.bak-$(date +%Y%m%d-%H%M%S)"
sed -i "s|^APP_IMAGE=.*|APP_IMAGE=$NEW_IMAGE|" .env

rollback() {
  echo "ROLLBACK auf $OLD_IMAGE"
  sed -i "s|^APP_IMAGE=.*|APP_IMAGE=$OLD_IMAGE|" .env
  docker compose -p vps-controller -f compose.yml up -d app
  exit 1
}

docker compose -p vps-controller -f compose.yml up -d app || rollback

# Acceptance: healthy container, the UI served, the API answering, checks actually loaded.
for _ in $(seq 1 24); do
  STATUS="$(docker inspect -f '{{.State.Health.Status}}' vps-controller-app-1 2>/dev/null || echo none)"
  [ "$STATUS" = "healthy" ] && break
  sleep 5
done
[ "${STATUS:-none}" = "healthy" ] || { echo "nicht healthy: ${STATUS:-none}"; docker logs --tail 40 vps-controller-app-1; rollback; }
curl -fsS "$BASE/api/health" | grep -q '"ok":true' || rollback
curl -fsS "$BASE/" | grep -q '<div id="root"' || rollback
curl -fsS "$BASE/api/overview" | grep -qE '"status":"(PROBLEM|UNCERTAIN|CALM)"' || rollback
# 0 active checks means compose bound the wrong directory and would reset every since-timestamp.
CHECKS="$(docker logs vps-controller-app-1 2>&1 | grep -oE 'Checks synchronisiert: [0-9]+ aktiv' | tail -1)"
echo "$CHECKS"
echo "$CHECKS" | grep -qE 'Checks synchronisiert: [1-9][0-9]* aktiv' || rollback
curl -fsS "$BASE/api/system?range=1h" | python3 -c 'import json,sys;d=json.load(sys.stdin);assert len(d["series"])==6 and d["host"]["cpuCores"] and len(d["series"]["cpuPercent"])>1' || rollback
curl -fsS "$BASE/api/filesystems" | python3 -c 'import json,sys;assert json.load(sys.stdin)["filesystems"]' || rollback
curl -fsS -m 40 "$BASE/api/docker-disk" | python3 -c 'import json,sys;d=json.load(sys.stdin);assert d["kinds"];print("Docker-Belegung:",len(d["images"]),"Images,",len(d["volumes"]),"Volumes")' || rollback
# With an inventory configured, the drift answer must hold rows; without one it is a 503 by design.
if grep -qE '^\s*VPS_INVENTORY_FILE: /' compose.yml; then
  curl -fsS "$BASE/api/drift" | python3 -c 'import json,sys;d=json.load(sys.stdin);assert d["items"];print("Drift:",len(d["items"]),"Container, Regel",d["ruleSource"])' || rollback
fi
echo "ABNAHME OK: tag=$NEW_TAG image=$(docker inspect -f '{{.Config.Image}}' vps-controller-app-1)"
echo "Rollback: cd $APP_DIR && sed -i 's|^APP_IMAGE=.*|APP_IMAGE=$OLD_IMAGE|' .env && docker compose -p vps-controller -f compose.yml up -d app"