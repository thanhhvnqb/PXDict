#!/usr/bin/env bash
# Pause the first real launcher at its port probe to exercise pre-bind contention.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
bash -c '
  set -T
  trap '\''if [[ $BASH_COMMAND == "probe 4173"* ]]; then kill -STOP "$BASHPID"; fi'\'' DEBUG
  source scripts/app-test.sh
' &
owner=$!
cleanup() {
  kill -TERM "$owner" 2>/dev/null || true
  kill -CONT "$owner" 2>/dev/null || true
  wait "$owner" 2>/dev/null || true
}
trap cleanup EXIT
for ((i=0; i<100; i++)); do
  state="$(ps -o stat= -p "$owner")"
  [[ "$state" == *T* ]] && break
  sleep 0.05
done
[[ "$state" == *T* ]]
if output="$(WUDICT_BIN=/missing bash scripts/app-test.sh 2>&1)"; then exit 1; fi
[[ "$output" == *"another app:test launcher owns this checkout"* ]]
cleanup
trap - EXIT
flock -n . true
