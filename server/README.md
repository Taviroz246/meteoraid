# Meteoraid

A game from DN Labs. Pixel-art space miners for 2 to 5 players: grab ore, guard your base, break your friends' Cores. Plays in the browser on phones and PCs.

## Run it on a Linux server

```bash
tar xzf meteoraid-server.tar.gz
cd meteoraid
./start.sh --link
```

It prints a public link to share. Everything is kept in this folder: no sudo, no system packages, no open ports. The link is a Cloudflare Quick Tunnel, which is meant for testing and changes on every start. To use your own domain or tunnel instead, run `./start.sh` and point it at port 8080 (WebSocket path `/ws`).

Stop it with `./stop.sh`. To remove it, stop it and delete the folder.

## Run it on Render (free plan)

New > Web Service > this repository, region Singapore, plan Free. `render.yaml` holds the settings. A free service sleeps when nobody uses it, so the first visit can take about a minute.

## How it works

- `public/index.html` is the whole game: drawing, sound, controls and rules. It also works alone against bots.
- `sim.js` loads the rules from that same file, without a screen.
- `server.js` serves the page and runs the matches. Players only send their controls. A bot takes over while someone is disconnected.
