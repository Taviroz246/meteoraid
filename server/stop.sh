#!/usr/bin/env bash
# Stops only the two programs that start.sh started.
cd "$(dirname "$(readlink -f "$0")")"
for n in tunnel server; do
  f=.run/$n.pid; [ -f "$f" ] || continue
  p=$(cat "$f"); c=$(tr '\0' ' ' <"/proc/$p/cmdline" 2>/dev/null || true)
  case "$c" in *cloudflared*|*server.js*|*run.sh*) kill "$p";; esac
  rm -f "$f"
done
echo "Stopped."
