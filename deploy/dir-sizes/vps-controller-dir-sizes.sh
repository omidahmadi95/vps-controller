#!/bin/bash
# Directory sizes below one root for node-exporter's textfile collector: sizes only, never names of files or
# their contents, so the controller can show where the space goes without reading the tree it describes.
# Runs as root from a systemd timer (low CPU and I/O priority); the controller only reads the resulting metric.
set -eu
ROOT=${ROOT:-/srv}
DEPTH=${DEPTH:-4}
MIN_BYTES=${MIN_BYTES:-10485760}
OUT=${OUT:-/var/lib/node_exporter/textfile/vps_controller_dirs.prom}
TMP=$(mktemp "$OUT.tmp.XXXXXX")
trap 'rm -f "$TMP"' EXIT
{
  echo "# HELP vps_controller_dir_bytes Disk usage per directory (du -x), at most DEPTH levels below ROOT."
  echo "# TYPE vps_controller_dir_bytes gauge"
  # Small directories are dropped (their parent still counts them); ROOT and its first level are always kept.
  # shortcut: a directory name containing a newline is skipped, du prints one path per line.
  { du -x --max-depth="$DEPTH" -B1 "$ROOT" 2>/dev/null || true; } | awk -F'\t' -v root="$ROOT" -v min="$MIN_BYTES" '
    NF == 2 && ($1 >= min || $2 == root || index(substr($2, length(root) + 2), "/") == 0) {
      p = $2; gsub(/\\/, "\\\\", p); gsub(/"/, "\\\"", p)
      printf "vps_controller_dir_bytes{path=\"%s\"} %s\n", p, $1
    }'
  echo "# HELP vps_controller_dir_scan_timestamp_seconds When the last directory scan finished."
  echo "# TYPE vps_controller_dir_scan_timestamp_seconds gauge"
  echo "vps_controller_dir_scan_timestamp_seconds $(date +%s)"
} > "$TMP"
chmod 0644 "$TMP"
mv "$TMP" "$OUT"
trap - EXIT
