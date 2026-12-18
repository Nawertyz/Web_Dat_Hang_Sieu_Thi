#!/usr/bin/env bash
# Run the browser suite on an isolated D1 database with demo data.
set -euo pipefail
cd "$(dirname "$0")/../.."
state="$(mktemp -d)"
port="${PORT:-8787}"
url="http://127.0.0.1:$port"
cleanup() {
  if [[ -n "${worker_pid:-}" ]]; then
    kill "$worker_pid" 2>/dev/null || true
    wait "$worker_pid" 2>/dev/null || true
  fi
  rm -rf "$state"
}
trap cleanup EXIT
if curl -s -o /dev/null --max-time 2 "$url"; then
  echo "Port $port already in use" >&2
  exit 1
fi
wrangler=node_modules/.bin/wrangler
"$wrangler" d1 migrations apply lynmart --local --persist-to "$state"
"$wrangler" d1 execute lynmart --local --persist-to "$state" --file=seeds/demo_seed.sql
printf 'JWT_SECRET=%s\n' "$(openssl rand -hex 32)" > "$state/demo.vars"
"$wrangler" dev --local --persist-to "$state" --env-file "$state/demo.vars" --ip 127.0.0.1 --port "$port" &
worker_pid=$!
for attempt in {1..60}; do
  kill -0 "$worker_pid"
  if curl -fs --max-time 2 "$url/login.html" >/dev/null; then
    node tests/e2e/run-e2e.mjs "$url"
    exit 0
  fi
  sleep 1
done
echo "Worker startup timed out" >&2
exit 1
