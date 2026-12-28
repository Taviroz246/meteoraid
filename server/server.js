// Meteoraid match server: serves the page and runs every match.
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const { WebSocketServer } = require('ws');
const SIM = require('./sim');
const PORT = +process.env.PORT || 8080, STEP = 1 / 60, MAX_ROOMS = 12, SEATS = 5;

const page = zlib.gzipSync(fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8')
  .replace('<body>', '<body><script>window.ONLINE=1</script>')
  .replace('<meta name="viewport"', '<link rel="manifest" href="/app.webmanifest"><link rel="apple-touch-icon" href="/icon.png"><link rel="icon" href="/icon.png">'
    + '<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Meteoraid"><meta name="theme-color" content="#0a2029"><meta name="viewport"'));
const icon = fs.readFileSync(path.join(__dirname, 'public', 'icon.png'));
const manifest = JSON.stringify({ name: 'Meteoraid', short_name: 'Meteoraid', start_url: '/', scope: '/', display: 'fullscreen', background_color: '#0a2029', theme_color: '#0a2029', icons: [{ src: '/icon.png', sizes: '512x512', type: 'image/png' }] });
const web = http.createServer((q, s) => {
  const u = q.url.split('?')[0];
  if (u === '/health') { s.setHeader('content-type', 'application/json'); return s.end(JSON.stringify({ ok: true, rooms: rooms.size })); }
  if (u === '/rooms') { // open rooms, shown to everyone on the online page
    s.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    return s.end(JSON.stringify([...rooms.values()].filter(r => r.U.some(v => v.ws)).map(r => {
      const U = r.U.filter(v => !v.gone), h = r.U[r.host] || U[0];
      return { code: r.code, host: h.n, skin: h.skin, n: U.length, live: !!(r.G || r.prep), names: U.map(v => v.n) };
    })));
  }
  if (u === '/icon.png') { s.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'max-age=86400' }); return s.end(icon); }
  if (u === '/app.webmanifest') { s.writeHead(200, { 'content-type': 'application/manifest+json' }); return s.end(manifest); }
  if (u !== '/') { s.statusCode = 404; return s.end('Not found'); }
  s.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-encoding': 'gzip', 'cache-control': 'no-cache' });
  s.end(page);
});
const wss = new WebSocketServer({ server: web, path: '/ws', maxPayload: 2048, perMessageDeflate: { threshold: 512, zlibDeflateOptions: { level: 3 } } });

const rooms = new Map(), KS = ['core', 'hero', 'soldier', 'elite', 'mech', 'turret', 'mine', 'ship', 'siege'], TT = ['turret', 'tesla', 'mortar'];
const r0 = Math.round, r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100, now = () => performance.now() / 1000;
const num = (v, a, b) => { v = +v; return v >= a && v <= b ? v : 0; };
const clean = n => String(n || '').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 12) || 'Player';
const send = (ws, m) => { if (ws && ws.readyState === 1) ws.send(typeof m === 'string' ? m : JSON.stringify(m)); };

function newCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  for (;;) { let c = ''; for (let i = 0; i < 4; i++) c += A[Math.floor(Math.random() * A.length)]; if (!rooms.has(c)) return c; }
}
function tell(room) { // lobby state to everyone
  room.U.forEach((u, i) => send(u.ws, ['room', { code: room.code, host: room.host, you: i, bots: room.bots, len: room.len, live: !!room.G, prep: room.prep ? Math.max(.1, r1(room.prep - now())) : 0,
    P: room.U.map(v => ({ n: v.n, skin: v.skin, off: !v.ws, rdy: !!v.rdy, lock: v.lock ?? -1 })) }]));
}
// Everyone in the room taps Ready, then sees the tutorial and picks a character, then the match starts.
const PREP = 120, here = room => room.U.filter(u => u.ws);
function check(room) {
  if (room.G) return;
  const H = here(room), n = room.U.length + room.bots;
  if (room.prep) {
    if (!H.length || n < 2) { room.prep = 0; room.U.forEach(u => { u.rdy = false; u.lock = -1; }); return tell(room); }
    if (H.every(u => u.lock >= 0) || now() > room.prep) start(room);
  } else if (H.length && n >= 2 && H.every(u => u.rdy)) { room.prep = now() + PREP; room.U.forEach(u => { u.lock = -1; }); tell(room); }
}
function start(room) {
  const n = room.U.length + room.bots;
  if (room.G || n < 2 || n > SEATS) return;
  const free = () => { const t = room.U.filter(u => u.lock >= 0).map(u => u.lock), f = [...Array(SIM.SKN).keys()].filter(i => !t.includes(i)); return f[Math.floor(Math.random() * f.length)]; };
  for (const u of room.U) { if (!(u.lock >= 0)) u.lock = free(); u.skin = u.lock; }
  room.prep = 0;
  const seats = Array.from({ length: n }, (_, i) => room.U[i] ? { n: room.U[i].n, skin: room.U[i].skin } : null);
  const G = room.G = SIM.make(n, room.len, 1, seats);
  room.U.forEach((u, i) => { u.p = G.P[i]; u.in = true; u.ack = 0; u.ackAt = now(); if (!u.ws) u.p.bot = true; });
  room.last = now(); room.acc = 0; room.tick = 0; room.ended = 0; room.ev = []; SIM.take(); room.cid = 0;
  room.U.forEach(u => init(room, u)); tell(room);
  console.log(new Date().toISOString(), 'match', room.code, n, 'seats,', room.U.length, 'players');
}
function init(room, u) {
  const G = room.G, ix = new Map(G.rocks.map((a, i) => [a, i]));
  send(u.ws, ['init', { n: G.n, t: G.t, len: room.len, me: u.p.id, rocks: G.rocks.map(a => [a.x, a.y, a.r, a.p, a.k, a.base, a.ore ?? null, a.own ?? null]), lanes: G.lanes.map(([a, b]) => [ix.get(a), ix.get(b)]),
    P: G.P.map(p => ({ n: p.n, skin: p.skn })), ids: G.P.map(p => [p.core.id, p.hero.id]) }]);
}
function snap(room) {
  const G = room.G, tw = e => {
    const a = [e.id, KS.indexOf(e.k), e.team, r1(e.x), r1(e.y), Math.ceil(e.hp), r0(e.max), e.fl > 0 ? 1 : 0, e.a == null ? null : r2(e.a)];
    if (e.k === 'mine') a.push(e.o, e.pi); else if (e.k === 'turret') a.push(TT.indexOf(e.tt || 'turret')); else if (e.k === 'ship') a.push(e.dx);
    else if (e.k === 'hero') a.push(e.rs > 0 ? r1(Math.min(e.rs, 99)) : 0, e.g ? 1 : 0, e.car ?? -1, e.wpn || '', e.stun > 0 ? r2(e.stun) : 0, e.dt > 0 ? r2(e.dt) : 0, e.c2 ?? -1);
    return a;
  };
  const c = { t: r2(G.t), ph: G.ph, drop: G.drop ? [r0(G.drop.x), r0(G.drop.y), r2(G.drop.t), G.drop.o] : null, cap: [G.cap.own, G.cap.by, r2(G.cap.pr), r1(G.cap.cd), G.cap.hot ? 1 : 0],
    P: G.P.map(p => [p.alive ? 1 : 0, p.shield ? r0(p.shield.hp) : -1, r2(p.flash), r1(p.hot || -9), p.stance, p.tg]),
    E: G.E.filter(e => !e.dead).map(tw), sh: G.shots.map(s => [r1(s.x), r1(s.y), r0(s.vx), r0(s.vy), s.team, s.sp, s.s, s.u === false ? 1 : 0, r2(s.ag || 0)]),
    ch: G.chunks.map(c => [c.nid || (c.nid = ++room.cid), r0(c.x), r0(c.y), r0(c.z), c.o, c.lock > 0 ? 1 : 0]), dr: G.drops.map(d => [d.w, r0(d.x), r0(d.y), r1(d.l)]),
    met: G.met.map(m => [r0(m.x), r0(m.y), r2(m.t)]), bm: G.beams.map(b => [r0(b.x), r0(b.y), r2(b.t), b.team]) };
  const head = JSON.stringify(c).slice(0, -1), T = now();
  for (const u of room.U) {
    if (!u.in || !u.ws || u.ws.bufferedAmount > 60000) continue; // slow phone: skip, the next one is complete anyway
    const p = u.p, h = p.hero, me = { w: p.w.map(Math.floor), rate: p.rate, fix: p.fix, up: p.up, st: p.stance, tg: p.tg, tr: G.traps.filter(t => t.team === p.id).map(t => [r0(t.x), r0(t.y), t.arm > 0 ? 1 : 0]), ack: u.ack + Math.min(.12, T - u.ackAt),
      h: { x: r1(h.x), y: r1(h.y), hp: Math.ceil(h.hp), rs: h.rs > 0 ? r1(Math.min(h.rs, 99)) : 0, wpn: h.wpn, car: h.car, c2: h.c2 ?? null, stun: h.stun > 0 ? r2(h.stun) : 0, dcd: r2(Math.max(0, h.dcd)), fl: h.fl > 0 ? 1 : 0 } };
    const ev = room.ev.filter(e => e[0] === 'b' || e[0] === 'p' || e[0] === 'y' ? e[1] === p.id : e[0] === 'n' ? e[5] < 0 || e[5] === p.id : true);
    send(u.ws, '["s",' + head + ',"me":' + JSON.stringify(me) + '},' + JSON.stringify(ev) + ']');
  }
  room.ev = [];
}
function run(room) {
  const t = now(), G = room.G;
  if (!G) return;
  SIM.use(G);
  room.acc = Math.min(.25, room.acc + t - room.last); room.last = t;
  while (room.acc >= STEP) {
    room.acc -= STEP;
    if (!G.shown) { SIM.step(STEP); room.ev.push(...SIM.take()); }
    if (G.over && !room.ended) {
      room.ended = t;
      const e = ['end', { t: r2(G.t), win: G.win.id, P: G.P.map(p => ({ st: p.st, pl: p.place, out: p.outT || 0 })) }];
      room.U.forEach(u => u.in && send(u.ws, e));
    }
    if (++room.tick % 3 === 0) { if (room.ev.length > 400) room.ev = room.ev.filter(e => e[0] === 'b' || e[0] === 'p' || e[0] === 'y').concat(room.ev.slice(-250)); snap(room); }
  }
  if (room.ended && t - room.ended > 3.4) { room.G = null; room.U.forEach(u => { u.in = false; u.p = null; u.rdy = false; u.lock = -1; }); room.U = room.U.filter(u => !u.gone); fixHost(room); tell(room); }
}
const fixHost = room => { if (!room.U[room.host] || !room.U[room.host].ws) { const i = room.U.findIndex(u => u.ws); room.host = i < 0 ? 0 : i; } };
setInterval(() => { for (const room of rooms.values()) { try { run(room); } catch (e) { console.error(room.code, e); room.G = null; room.U.forEach(u => { u.in = false; send(u.ws, ['err', 'The match crashed. Create a new room.']); }); rooms.delete(room.code); } } }, 1000 / 60);
setInterval(() => { for (const r of rooms.values()) if (r.prep) check(r); }, 500);
setInterval(() => { // cleanup and phones that went silent
  const t = now();
  for (const room of rooms.values()) {
    if (room.U.some(u => u.ws)) room.empty = 0; else if (!room.empty) room.empty = t; else if (t - room.empty > 90) { rooms.delete(room.code); continue; }
    if (!room.G) { const n = room.U.length, hostU = room.U[room.host]; room.U = room.U.filter(u => u.ws || t - u.off < 45); if (room.U.length !== n) { room.host = Math.max(0, room.U.indexOf(hostU)); fixHost(room); tell(room); } }
  }
  for (const ws of wss.clients) { if (ws.dead) ws.terminate(); else { ws.dead = true; ws.ping(); } }
}, 10000);

wss.on('connection', ws => {
  let room = null, u = null, quota = 200, qt = now();
  ws.on('pong', () => { ws.dead = false; }); ws.on('error', () => {});
  const enter = (r, name, skin, tok) => {
    tok = String(tok || '').slice(0, 40);
    const old = tok && r.U.find(v => v.tok === tok && !v.gone);
    if (old) { if (old.ws && old.ws !== ws) { const w = old.ws; old.ws = null; w.close(); } u = old; }
    else {
      if (r.U.filter(v => !v.gone).length >= SEATS) return send(ws, ['err', 'This room is full.']);
      u = { tok, in: false, rdy: false, lock: -1 }; r.U.push(u); while (r.U.length + r.bots > SEATS && r.bots) r.bots--;
    }
    skin = num(skin, 0, SIM.SKN - 1) | 0; u.ws = ws; if (!u.in) { u.n = clean(name); u.skin = skin; }
    room = r; fixHost(r); if (r.G && u.in) { u.p.bot = false; init(r, u); } tell(r); check(r);
  };
  ws.on('message', d => {
    const t = now(); quota = Math.min(200, quota + (t - qt) * 90); qt = t; if (--quota < 0) return ws.close();
    let m; try { m = JSON.parse(d); } catch { return; }
    if (!Array.isArray(m)) return;
    const k = m[0];
    if (!room) {
      if (k === 'create') { if (rooms.size >= MAX_ROOMS) return send(ws, ['err', 'The server is full. Try again later.']); const r = { code: newCode(), U: [], host: 0, bots: 0, len: 0, G: null }; rooms.set(r.code, r); enter(r, m[1], m[2], m[3]); }
      else if (k === 'join') { const r = rooms.get(String(m[1]).toUpperCase()); if (!r) return send(ws, ['err', 'Room not found. Check the code.']); enter(r, m[2], m[3], m[4]); }
      return;
    }
    const G = room.G, p = u.in && G ? u.p : null, host = room.U[room.host] === u;
    if (p && k === 'i') { const i = p.inp; i.x = num(m[2], -1, 1); i.y = num(m[3], -1, 1); i.a = num(m[4], -7, 7); i.f = !!m[5]; u.ack = num(m[1], 0, 1e9); u.ackAt = t; return; }
    if (p && !G.over && p.alive) {
      SIM.use(G);
      if (k === 'c' && m[1] === 'act') return SIM.act(p);
      if (k === 'c' && m[1] === 'dash') return SIM.dash(p);
      if (k === 'c' && m[1] === 'buy') { const s = SIM.SHOP.find(s => s.id === m[2]); if (s) { if (m[3] == null) SIM.buy(p, s); else SIM.buy(p, s, num(m[3], -1500, 1500), num(m[4], -1500, 1500)); } return; }
      if (k === 'o') { const q = G.P[m[2]]; p.stance = m[1] === 2 ? 2 : m[1] ? 1 : 0; p.rnd = !!m[3]; if (q && q !== p && q.alive) p.tg = q.id; return; }
    }
    if (k === 'leave') return bye(true);
    if (k === 'ready' && !G && !room.prep) { u.rdy = !u.rdy; tell(room); return check(room); }
    if (k === 'pick' && room.prep && !(u.lock >= 0)) { const i = num(m[1], 0, SIM.SKN - 1) | 0; if (!room.U.some(v => v !== u && v.lock === i)) u.lock = i; tell(room); return check(room); }
    if (k === 'back') { u.in = false; if (p) p.on = false, p.bot = true; return tell(room); }
    if (host && !G && !room.prep) {
      if (k === 'len') room.len = m[1] ? 1 : 0;
      else if (k === 'bots') room.bots = Math.max(0, Math.min(SEATS - room.U.length, room.bots + (m[1] > 0 ? 1 : -1)));
      else return;
      tell(room); check(room);
    }
  });
  const bye = left => {
    if (!room || !u || u.ws !== ws) return;
    const r = room, v = u; room = u = null; v.ws = null; v.off = now();
    if (r.G && v.in) { v.p.bot = true; v.p.inp.f = false; if (left) { v.p.on = false; v.gone = true; v.tok = null; v.in = false; } } // a bot plays on until they return
    else if (left) { const h = r.U[r.host]; r.U.splice(r.U.indexOf(v), 1); r.host = Math.max(0, r.U.indexOf(h)); }
    if (!r.prep) v.rdy = false;
    fixHost(r); tell(r); check(r);
  };
  ws.on('close', () => bye(false));
});
web.listen(PORT, () => console.log('Meteoraid on port ' + PORT));
