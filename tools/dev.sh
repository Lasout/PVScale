#!/usr/bin/env bash
# Run PVScale locally without the `mistral` CLI: the API and the web dev server, side by side, in
# this terminal, until Ctrl-C.
#
#   bash tools/dev.sh                 # API on :3000, web on :3001
#   bun run dev                       # the same, through the root manifest's script
#   bash tools/dev.sh --api-port 4000 --web-port 4001
#   bash tools/dev.sh --migrate       # run the database pre-start step first
#
# `mistral dev` remains the fuller runner: it also starts the `agent` and `worker` modules and gives
# the API a port no other process holds. Those two modules serve the deployed app; nothing the
# browser calls needs them, which is why this script leaves them out. What it does start is exactly
# what PVScale answers on: `apps/api` (`python -m api.dev`, reloading on change) and `apps/web`
# (`vp dev`, proxying `/api` to the API's port).
#
# The database pre-start step is opt-in here. `mistral dev` runs it before every start, because a
# deployment's schema must exist before its instances answer; a local checkout that clicks through
# the sizing form never touches Postgres, so requiring one would block a first run for nothing.
# Pass `--migrate` when the change you are testing reads the database.
set -euo pipefail

cd "${0%/*}/.."
. tools/lib.sh

API_PORT="${API_PORT:-3000}"
WEB_PORT="${WEB_PORT:-3001}"
MIGRATE=0

usage() {
  cat <<'USAGE'
usage: bash tools/dev.sh [--api-port N] [--web-port N] [--migrate]

  --api-port N   loopback port for the API (default 3000, or $API_PORT)
  --web-port N   port for the web dev server (default 3001, or $WEB_PORT)
  --migrate      run `python -m cli pre-start` (database migrations) before starting
  -h, --help     print this
USAGE
}

while [ $# -gt 0 ]; do
  case "$1" in
    --api-port)
      API_PORT="${2:-}"
      shift 2
      ;;
    --api-port=*)
      API_PORT="${1#*=}"
      shift
      ;;
    --web-port)
      WEB_PORT="${2:-}"
      shift 2
      ;;
    --web-port=*)
      WEB_PORT="${1#*=}"
      shift
      ;;
    --migrate)
      MIGRATE=1
      shift
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      echo "unknown argument: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

for port in "$API_PORT" "$WEB_PORT"; do
  case "$port" in
    '' | *[!0-9]*)
      echo "the ports take a number, not '$port'" >&2
      exit 2
      ;;
  esac
done

if [ "$API_PORT" = "$WEB_PORT" ]; then
  echo "the API and the web server cannot share port $API_PORT" >&2
  exit 2
fi

# Both halves installed? The API needs the uv environment, the web its node_modules; a bare
# `bun install` gives neither in full, which is what `install-all` exists for.
if [ ! -d .venv ] || [ ! -d apps/web/node_modules ]; then
  echo "the workspace is not installed: run 'bun run install-all' first" >&2
  exit 1
fi

# A port already held means a stale server or a second copy; fail before starting anything rather
# than have the API drift to a port the web server is not proxying to.
port_taken() {
  (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null
}

for port in "$API_PORT" "$WEB_PORT"; do
  if port_taken "$port"; then
    echo "port $port is already in use: stop what holds it, or pass another port" >&2
    exit 1
  fi
done

PIDS=()

# `setsid` gives each child its own process group, so the group goes down with its leader, and the
# API reloader's workers with it. It is absent on macOS: there the child is a plain job, and Ctrl-C
# already reaches it with this script, so a direct kill covers the rest.
spawn() {
  if command -v setsid >/dev/null 2>&1; then
    setsid "$@" &
  else
    "$@" &
  fi
  PIDS+=("$!")
}

stop_all() {
  local pid
  for pid in ${PIDS[@]+"${PIDS[@]}"}; do
    kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
  done
  for pid in ${PIDS[@]+"${PIDS[@]}"}; do
    wait "$pid" 2>/dev/null || true
  done
}

on_signal() {
  trap - EXIT INT TERM
  stop_all
  echo
  echo "[dev] stopped"
  exit 130
}

trap on_signal INT TERM
trap stop_all EXIT

# The API first: the web server proxies `/api` to it, so a page loaded before it listens would show
# a failed first request.
echo "[dev] api  -> http://127.0.0.1:$API_PORT  (bash tools/uv.sh run --no-sync python -m api.dev)"
spawn env PORT="$API_PORT" HOST=127.0.0.1 bash tools/uv.sh run --no-sync python -m api.dev
api_pid="${PIDS[0]}"

# `/api/health/live` is the probe path: answered without a credential, and outside tracing.
api_ready() {
  if command -v curl >/dev/null 2>&1; then
    curl -fsS --max-time 2 "http://127.0.0.1:$API_PORT/api/health/live" >/dev/null 2>&1
  else
    port_taken "$API_PORT"
  fi
}

waited=0
while ! api_ready; do
  if ! kill -0 "$api_pid" 2>/dev/null; then
    echo "[dev] the API stopped before answering; its output is above" >&2
    exit 1
  fi
  if [ "$waited" -ge 120 ]; then
    echo "[dev] the API did not answer on port $API_PORT after ${waited}s" >&2
    exit 1
  fi
  sleep 1
  waited=$((waited + 1))
done
echo "[dev] api ready after ${waited}s"

if [ "$MIGRATE" = 1 ]; then
  echo "[dev] database pre-start (python -m cli pre-start)"
  bash tools/uv.sh run --no-sync python -m cli pre-start
else
  echo "[dev] database pre-start skipped (no --migrate); the sizing form never reads the database"
fi

echo "[dev] web  -> http://127.0.0.1:$WEB_PORT  (cd apps/web && bun run dev)"
# `BACKEND_PORT` is what the web side's own Vite plugin reads to find the API: the same variable
# `mistral dev` sets, so the proxy follows the port given above instead of assuming 3000.
spawn bash -c "cd apps/web && BACKEND_PORT='$API_PORT' exec bun run dev --port '$WEB_PORT'"

echo "[dev] both up: open http://127.0.0.1:$WEB_PORT — Ctrl-C stops them"

# Wait for whichever server exits first: a stopped one means the pair is broken, so the other one
# must not outlive it. `wait -n` needs bash 4.3; macOS ships 3.2, where a poll stands in for it.
wait_first() {
  if [ "${BASH_VERSINFO[0]}" -gt 4 ] ||
    { [ "${BASH_VERSINFO[0]}" -eq 4 ] && [ "${BASH_VERSINFO[1]}" -ge 3 ]; }; then
    wait -n || true
    return
  fi
  local pid
  while :; do
    for pid in ${PIDS[@]+"${PIDS[@]}"}; do
      kill -0 "$pid" 2>/dev/null || return 0
    done
    sleep 2
  done
}

wait_first
echo "[dev] a server stopped; shutting the other one down" >&2
exit 1
