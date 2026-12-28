#!/usr/bin/env bash
# Keeps the game server alive: starts it again if it ever stops by itself.
cd "$(dirname "$(readlink -f "$0")")"
trap 'kill "$P" 2>/dev/null; exit 0' TERM INT
while :; do
  node server.js & P=$!
  wait "$P"
  echo "server.js stopped, starting again"
  sleep 1
done
