#!/usr/bin/env bash
# Restarts only the game server after new files arrive. The public link keeps running, so it stays the same.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
PORT="${PORT:-8080}"
mkdir -p .run
[ -x .run/node/bin/node ] && export PATH="$PWD/.run/node/bin:$PATH"
if [ -f .run/server.pid ]; then
  p=$(cat .run/server.pid); c=$(tr '\0' ' ' <"/proc/$p/cmdline" 2>/dev/null || true)
  case "$c" in *server.js*|*run.sh*) kill "$p"; for _ in $(seq 20); do curl -fs "http://localhost:$PORT/health" >/dev/null || break; sleep .3; done;; esac
fi
PORT=$PORT setsid nohup ./run.sh >.run/server.log 2>&1 </dev/null & echo $! >.run/server.pid
for _ in $(seq 20); do curl -fs "http://localhost:$PORT/rooms" >/dev/null && break; sleep .5; done
curl -fs "http://localhost:$PORT/rooms" >/dev/null || { echo "The game server did not start:"; tail -20 .run/server.log; exit 1; }
echo "Meteoraid is updated and running."
if [ -f .run/tunnel.pid ] && kill -0 "$(cat .run/tunnel.pid)" 2>/dev/null; then
  echo "The link is still the same: $(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' .run/tunnel.log | grep -v '//api\.' | head -1)"
else
  echo "No public link is running. Make one with ./start.sh --link"
fi
