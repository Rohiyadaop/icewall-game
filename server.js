// ICE WALL 4D - multiplayer server (server hi asli game chalata hai, taaki cheating mushkil ho)
const path = require('path');
const os = require('os');
const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http);

app.use(express.static(path.join(__dirname, 'public')));

const M = require('./world');
const { C, WALLS } = M;
const PR = 16, ICE_HP = 60, ICE_REGROW = 20;
const GUNS = {
  rifle: { dmg: 12, delay: 0.14, speed: 1400, pellets: 1, spread: 0.035, ammo: 30, reload: 1.4 },
  shotgun: { dmg: 11, delay: 0.75, speed: 1150, pellets: 6, spread: 0.2, ammo: 8, reload: 1.8 },
};
const WIN_SCORE = 15, RELIC_POINTS = 3, MAX_PLAYERS = 8;
const COLORS = ['#ff5d5d', '#ffd23f', '#4ade80', '#c084fc', '#fb923c', '#f472b6', '#38bdf8', '#f8fafc'];

const rooms = new Map();

const newIce = () => WALLS.map(w => Array.from({ length: w.n }, () => ({ hp: ICE_HP, t: 0 })));
const segAt = (w, x, y) => Math.floor(((Math.atan2(y - C, x - C) / (Math.PI * 2) + 1) % 1) * w.n) % w.n;
// kya is gole ko koi ice block chhoo raha hai? mile to [wall, block] lautao
function iceAt(room, x, y, r) {
  const dist = Math.hypot(x - C, y - C);
  for (let i = 0; i < WALLS.length; i++) {
    const w = WALLS[i];
    if (Math.abs(dist - w.r) >= w.t / 2 + r) continue;
    const a = Math.atan2(y - C, x - C), da = r / dist;
    for (const o of [-da, 0, da]) {
      const j = segAt(w, C + Math.cos(a + o), C + Math.sin(a + o));
      if (room.ice[i][j].hp > 0) return [i, j];
    }
  }
  return null;
}
const rockAt = (d, x, y, r) => (d === 0 ? M.rocks : M.crystals).some(k => Math.hypot(x - k.x, y - k.y) < k.r + r);
function blocked(room, d, x, y) {
  if (Math.hypot(x - C, y - C) > M.EDGE - PR) return true;
  if (rockAt(d, x, y, PR)) return true;
  return d === 0 && !!iceAt(room, x, y, PR);
}
function onLand(x, y) {
  return M.lands.some(l => {
    let inside = false;
    for (let i = 0, j = l.pts.length - 1; i < l.pts.length; j = i++) {
      const [xi, yi] = l.pts[i], [xj, yj] = l.pts[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  });
}
function spawn(room, p) {
  // dushmano se sabse door wala spawn
  let best = M.spawns[0], bestDist = -1;
  for (const s of M.spawns) {
    let near = 1e9;
    for (const o of room.players.values())
      if (o !== p && o.alive) near = Math.min(near, Math.hypot(o.x - s[0], o.y - s[1]));
    const score = near + Math.random() * 200;
    if (score > bestDist) { bestDist = score; best = s; }
  }
  Object.assign(p, { x: best[0], y: best[1], d: 0, hp: 100, fuel: 100, energy: 100,
    gun: 'rifle', ammo: GUNS.rifle.ammo, reload: 0, cool: 0, shiftCool: 0, alive: true, respawn: 0, shield: 1.5 });
  unstick(room, p);
}
// 3D me wapas aate waqt agar wall/chattan ke andar ho to paas ki khaali jagah dhoondo
function unstick(room, p) {
  if (!blocked(room, p.d, p.x, p.y)) return;
  for (let r = 8; r <= 600; r += 8)
    for (let a = 0; a < 6.28; a += 0.4) {
      const x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r;
      if (!blocked(room, p.d, x, y)) { p.x = x; p.y = y; return; }
    }
}
function shift(room, p) {
  if (p.shiftCool > 0) return;
  const to = 1 - p.d;
  if (to === 1 && p.energy < 20) return;
  if (blocked(room, to, p.x, p.y)) return; // solid cheez ke andar shift nahi
  p.d = to;
  p.shiftCool = 0.6;
}
function shoot(room, p) {
  const g = GUNS[p.gun];
  p.cool = g.delay;
  p.ammo--;
  p.shield = 0;
  for (let i = 0; i < g.pellets; i++) {
    const a = p.input.aim + (Math.random() - 0.5) * g.spread * 2;
    room.bullets.push({ x: p.x, y: p.y, vx: Math.cos(a) * g.speed, vy: Math.sin(a) * g.speed,
      d: p.d, owner: p.id, dmg: g.dmg, life: p.gun === 'shotgun' ? 0.3 : 0.7 });
  }
}
function addScore(room, p, n) {
  p.score += n;
  if (p.score >= WIN_SCORE && !room.winner) { room.winner = p.name; room.winTimer = 6; }
}
function damage(room, victim, amount, killerId) {
  if (victim.shield > 0) return;
  victim.hp -= amount;
  if (victim.hp > 0) return;
  victim.alive = false;
  victim.respawn = 3;
  victim.deaths++;
  const killer = room.players.get(killerId);
  if (!killer) return;
  killer.kills++;
  io.to(room.code).emit('feed', `${killer.name} ▸ ${victim.name}`);
  addScore(room, killer, 1);
}
function step(room, dt) {
  if (room.winner) {
    room.winTimer -= dt;
    if (room.winTimer <= 0) {
      room.winner = null;
      room.ice = newIce();
      room.bullets = [];
      for (const p of room.players.values()) { p.kills = 0; p.deaths = 0; p.score = 0; spawn(room, p); }
    }
    return;
  }
  room.ice.forEach((ring, wi) => ring.forEach((b, j) => {
    if (b.hp > 0) return;
    b.t -= dt;
    if (b.t > 0) return;
    const w = WALLS[wi];
    const inside = [...room.players.values()].some(p => p.alive && p.d === 0 &&
      Math.abs(Math.hypot(p.x - C, p.y - C) - w.r) < w.t / 2 + PR + 4 && Math.abs(segAt(w, p.x, p.y) - j) <= 1);
    if (!inside) b.hp = ICE_HP;
  }));
  for (const p of room.players.values()) {
    if (!p.alive) { p.respawn -= dt; if (p.respawn <= 0) spawn(room, p); continue; }
    const i = p.input;
    p.cool -= dt; p.shiftCool -= dt; p.shield -= dt;
    if (p.d === 1) {
      p.energy -= 14 * dt;
      if (p.energy <= 0) { p.energy = 0; p.d = 0; unstick(room, p); }
    } else p.energy = Math.min(100, p.energy + 10 * dt);

    let mx = (i.right ? 1 : 0) - (i.left ? 1 : 0), my = (i.down ? 1 : 0) - (i.up ? 1 : 0);
    const len = Math.hypot(mx, my);
    const jet = i.jet && p.fuel > 0 && len > 0;
    if (jet) p.fuel = Math.max(0, p.fuel - 30 * dt); else p.fuel = Math.min(100, p.fuel + 18 * dt);
    if (len) {
      // paani me dheere (tairna), jetpack se tez
      const speed = jet ? 620 : (p.d === 1 || onLand(p.x, p.y)) ? 330 : 230;
      mx *= speed * dt / len; my *= speed * dt / len;
      if (!blocked(room, p.d, p.x + mx, p.y)) p.x += mx;
      if (!blocked(room, p.d, p.x, p.y + my)) p.y += my;
    }

    if (p.reload > 0) {
      p.reload -= dt;
      if (p.reload <= 0) p.ammo = GUNS[p.gun].ammo;
    } else if (p.ammo <= 0 || (i.reload && p.ammo < GUNS[p.gun].ammo)) p.reload = GUNS[p.gun].reload;
    else if (i.fire && p.cool <= 0) shoot(room, p);

    for (const k of room.pickups) {
      if (k.wait > 0 || k.d !== p.d || Math.hypot(p.x - k.x, p.y - k.y) > PR + 20) continue;
      if (k.type === 'health') { if (p.hp >= 100) continue; p.hp = Math.min(100, p.hp + 45); k.wait = 12; }
      else if (k.type === 'shotgun') { p.gun = 'shotgun'; p.ammo = GUNS.shotgun.ammo; p.reload = 0; k.wait = 12; }
      else { k.wait = 30; io.to(room.code).emit('feed', `${p.name} ne khazana paaya +${RELIC_POINTS}`); addScore(room, p, RELIC_POINTS); }
    }
  }
  for (const k of room.pickups) k.wait = Math.max(0, k.wait - dt);

  room.bullets = room.bullets.filter(b => {
    b.life -= dt;
    if (b.life <= 0) return false;
    const n = 6; // chhote steps, taaki goli wall ke aar-paar na nikle
    for (let s = 0; s < n; s++) {
      b.x += b.vx * dt / n; b.y += b.vy * dt / n;
      if (Math.hypot(b.x - C, b.y - C) > M.EDGE) return false;
      if (b.d === 0) {
        const c = iceAt(room, b.x, b.y, 3);
        if (c) { const ice = room.ice[c[0]][c[1]]; ice.hp -= b.dmg; if (ice.hp <= 0) ice.t = ICE_REGROW; return false; }
      }
      if (rockAt(b.d, b.x, b.y, 2)) return false;
      for (const p of room.players.values()) {
        if (p.id === b.owner || !p.alive || p.d !== b.d || Math.hypot(b.x - p.x, b.y - p.y) > PR + 3) continue;
        damage(room, p, b.dmg, b.owner);
        return false;
      }
    }
    return true;
  });
}
function snapshot(room) {
  const n = v => Math.round(v);
  return {
    players: [...room.players.values()].map(p => ({ id: p.id, name: p.name, color: p.color, x: n(p.x), y: n(p.y), d: p.d,
      hp: n(p.hp), fuel: n(p.fuel), energy: n(p.energy), aim: p.input.aim, gun: p.gun, ammo: p.ammo,
      reloading: p.reload > 0, alive: p.alive, respawn: p.respawn, shield: p.shield > 0, kills: p.kills, deaths: p.deaths, score: p.score })),
    bullets: room.bullets.map(b => [n(b.x), n(b.y), n(b.vx), n(b.vy), b.d]),
    ice: room.ice.map(r => r.map(b => Math.max(0, n(b.hp)))),
    pickups: room.pickups.map(k => k.wait <= 0),
    winner: room.winner,
  };
}

// ---------- Rooms ----------
const blankInput = () => ({ left: false, right: false, up: false, down: false, jet: false, fire: false, reload: false, aim: 0 });
function makeCode() {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let c;
  do c = Array.from({ length: 4 }, () => chars[Math.random() * chars.length | 0]).join(''); while (rooms.has(c));
  return c;
}

io.on('connection', socket => {
  let room = null;
  function join(r, name, reply) {
    const used = new Set([...r.players.values()].map(p => p.color));
    const p = { id: socket.id, name: String(name || '').trim().slice(0, 12) || 'Player', color: COLORS.find(c => !used.has(c)),
      kills: 0, deaths: 0, score: 0, input: blankInput() };
    room = r;
    r.players.set(socket.id, p);
    spawn(r, p);
    socket.join(r.code);
    reply({ ok: true, code: r.code, id: socket.id,
      map: { ...M, winScore: WIN_SCORE, iceHp: ICE_HP } });
  }
  socket.on('create', (data, reply) => {
    if (room || typeof reply !== 'function') return;
    const r = { code: makeCode(), players: new Map(), bullets: [], ice: newIce(),
      pickups: M.pickups.map(k => ({ ...k, wait: 0 })), winner: null, winTimer: 0 };
    rooms.set(r.code, r);
    join(r, data && data.name, reply);
  });
  socket.on('join', (data, reply) => {
    if (room || typeof reply !== 'function') return;
    const r = rooms.get(String((data && data.code) || '').trim().toUpperCase());
    if (!r) return reply({ ok: false, error: 'Room nahi mila. Code check karo.' });
    if (r.players.size >= MAX_PLAYERS) return reply({ ok: false, error: 'Room full hai (8 players).' });
    join(r, data.name, reply);
  });
  socket.on('input', i => {
    const p = room && room.players.get(socket.id);
    if (!p || !i) return;
    p.input = { left: !!i.left, right: !!i.right, up: !!i.up, down: !!i.down, jet: !!i.jet, fire: !!i.fire, reload: !!i.reload,
      aim: Number.isFinite(i.aim) ? i.aim : 0 };
  });
  socket.on('shift', () => {
    const p = room && room.players.get(socket.id);
    if (p && p.alive) shift(room, p);
  });
  socket.on('disconnect', () => {
    if (!room) return;
    room.players.delete(socket.id);
    if (room.players.size === 0) rooms.delete(room.code);
  });
});

let last = Date.now(), tick = 0;
setInterval(() => {
  const now = Date.now(), dt = Math.min(0.05, (now - last) / 1000);
  last = now; tick++;
  for (const r of rooms.values()) {
    step(r, dt);
    if (tick % 2 === 0) io.to(r.code).volatile.emit('state', snapshot(r));
  }
}, 1000 / 60);

const PORT = process.env.PORT || 3000;
http.listen(PORT, () => {
  console.log(`\nICE WALL 4D chal raha hai:  http://localhost:${PORT}`);
  for (const list of Object.values(os.networkInterfaces()))
    for (const n of list) if (n.family === 'IPv4' && !n.internal) console.log(`Same Wi-Fi wale dost:        http://${n.address}:${PORT}`);
});
