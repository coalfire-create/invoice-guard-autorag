#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TESTS_DIR="${TESTS_DIR:-$SCRIPT_DIR/biz/tests}"
INBOX_DIR="${INBOX_DIR:-/Users/leejeonghan/autorag-hackathon/app/inbox}"
SLEEP_SEC="${SLEEP_SEC:-8}"

if [[ "${1:-}" == "--clean" ]]; then
  mkdir -p "$INBOX_DIR"
  find "$INBOX_DIR" -mindepth 1 ! -name '.gitkeep' -exec rm -rf {} +
  touch "$INBOX_DIR/.gitkeep"
  echo "Cleaned inbox (kept .gitkeep): $INBOX_DIR"
  exit 0
fi

if [[ $# -gt 0 ]]; then
  echo "Usage: $0 [--clean]" >&2
  exit 1
fi

mkdir -p "$INBOX_DIR"

drop_doc() {
  local id="$1"
  local pdf_src="$TESTS_DIR/${id}.pdf"
  local eml_src="$TESTS_DIR/${id}.eml"

  if [[ -f "$pdf_src" ]]; then
    cp "$pdf_src" "$INBOX_DIR/${id}.pdf"
    echo "[$(date +%H:%M:%S)] dropped ${id}.pdf"
  fi
  cp "$eml_src" "$INBOX_DIR/${id}.eml"
  echo "[$(date +%H:%M:%S)] dropped ${id}.eml"
}

drop_doc "T16"
sleep "$SLEEP_SEC"
drop_doc "T04"
sleep "$SLEEP_SEC"
drop_doc "T22"
echo "Done: dropped T16, T04, T22 into $INBOX_DIR"
