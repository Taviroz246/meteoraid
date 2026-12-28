#!/usr/bin/env bash
# Starts Meteoraid. Everything stays inside this folder: no sudo, no system changes.
#   ./start.sh          game server on this machine only
#   ./start.sh --link   also opens a temporary public link (Cloudflare Quick Tunnel)
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
PORT="${PORT:-8080}"
mkdir -p .run
case "$(uname -m)" in aarch64|arm64) N=arm64; C=arm64;; x86_64) N=x64; C=amd64;; *) echo "Unsupported CPU: $(uname -m)"; exit 1;; esac
[ -x .run/node/bin/node ] && export PATH="$PWD/.run/node/bin:$PATH"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 18 ]; then
  echo "Downloading Node.js (only the first time)..."
  B=https://nodejs.org/dist/latest-v22.x
  L=$(curl -fsSL $B/SHASUMS256.txt | grep "linux-$N.tar.gz\$"); F=${L##* }
  curl -fL --progress-bar -o ".run/$F" "$B/$F"
  (cd .run && echo "$L" | sha256sum -c --quiet -)
  rm -rf .run/node; mkdir .run/node; tar xzf ".run/$F" -C .run/node --strip-components=1; rm ".run/$F"
  export PATH="$PWD/.run/node/bin:$PATH"
fi
[ -d node_modules/ws ] || npm install --omit=dev --no-audit --no-fund
./stop.sh >/dev/null 2>&1 || true
PORT=$PORT setsid nohup ./run.sh >.run/server.log 2>&1 </dev/null & echo $! >.run/server.pid
for _ in $(seq 20); do curl -fs "http://localhost:$PORT/health" >/dev/null && break; sleep .5; done
curl -fs "http://localhost:$PORT/health" >/dev/null || { echo "The game server did not start:"; tail -20 .run/server.log; exit 1; }
echo "Meteoraid runs on http://localhost:$PORT"
[ "${1:-}" = --link ] || { echo "Point your own domain or tunnel at it, or run ./start.sh --link"; exit 0; }
if [ ! -x .run/cloudflared ]; then
  echo "Downloading cloudflared (only the first time)..."
  curl -fL --progress-bar -o .run/cf.tmp "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-$C"
  chmod +x .run/cf.tmp; mv .run/cf.tmp .run/cloudflared
fi
setsid nohup .run/cloudflared tunnel --no-autoupdate --url "http://localhost:$PORT" >.run/tunnel.log 2>&1 </dev/null & echo $! >.run/tunnel.pid
U=
for _ in $(seq 60); do U=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' .run/tunnel.log | grep -v '//api\.' | head -1 || true); [ -n "$U" ] && break; sleep 1; done
[ -n "$U" ] || { echo "The game runs, but the public link failed:"; tail -15 .run/tunnel.log; exit 1; }
echo; echo "Share this link:"; echo; echo "   $U"; echo
echo "It changes each time this runs. Stop everything with ./stop.sh"
