const socket = io();
const cv = document.getElementById('c'), g = cv.getContext('2d');
const $ = id => document.getElementById(id);

let map = null, state = null, myId = null, code = '';
const shown = new Map(); // smooth movement ke liye
const feed = [];
const keys = {}, mouse = { x: 0, y: 0, down: false };
const touch = { moveX: 0, moveY: 0, aim: 0, jet: false, fire: false, reload: false };
let cam = { x: 0, y: 0, s: 1 }, bigMap = false, mini = null;

// ---------- Lobby ----------
function entered(res) {
  if (!res.ok) { $('err').textContent = res.error; return; }
  map = res.map; myId = res.id; code = res.code; mini = drawMini();
  document.body.classList.add('in-game');
  $('lobby').style.display = 'none';
  history.replaceState(null, '', '?room=' + code);
  goFull();
}
const myName = () => { const n = $('name').value; try { localStorage.setItem('iw-name', n); } catch {} return n; };
$('create').onclick = () => socket.emit('create', { name: myName() }, entered);
$('join').onclick = () => socket.emit('join', { name: myName(), code: $('code').value }, entered);
$('code').value = new URLSearchParams(location.search).get('room') || '';
try { $('name').value = localStorage.getItem('iw-name') || ''; } catch {}

function goFull() { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); }

socket.on('state', s => { state = s; });
socket.on('feed', t => { feed.push({ t, at: performance.now() }); if (feed.length > 5) feed.shift(); });
socket.on('disconnect', () => { if (map) { alert('Server se connection toot gaya.'); location.reload(); } });

// ---------- Input ----------
addEventListener('keydown', e => {
  if (!map) return;
  if (!e.repeat && e.code === 'KeyM') bigMap = !bigMap;
  if (['Space', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.code)) e.preventDefault();
  keys[e.code] = true;
  if (!e.repeat && (e.code === 'KeyQ' || e.code.startsWith('Shift'))) socket.emit('shift');
  if (!e.repeat && e.code === 'KeyF') goFull();
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse.down = false; });
addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });
addEventListener('mousedown', e => { if (e.button === 0) mouse.down = true; });
addEventListener('mouseup', () => { mouse.down = false; });
addEventListener('contextmenu', e => { if (map) { e.preventDefault(); socket.emit('shift'); } });

function bindStick(id, onMove) {
  const el = $(id), knob = el.querySelector('.stick-knob');
  let pointer = null;
  const move = e => {
    if (pointer !== e.pointerId) return;
    const r = el.getBoundingClientRect(), max = r.width * 0.34;
    let x = e.clientX - (r.left + r.width / 2), y = e.clientY - (r.top + r.height / 2);
    const len = Math.hypot(x, y);
    if (len > max) { x *= max / len; y *= max / len; }
    knob.style.transform = `translate(${x}px,${y}px)`;
    onMove(x / max, y / max);
  };
  const end = e => {
    if (pointer !== e.pointerId) return;
    pointer = null; knob.style.transform = 'translate(0,0)'; onMove(0, 0);
  };
  el.addEventListener('pointerdown', e => {
    e.preventDefault(); pointer = e.pointerId; el.setPointerCapture(pointer); move(e);
  });
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}
bindStick('moveStick', (x, y) => { touch.moveX = x; touch.moveY = y; });
bindStick('aimStick', (x, y) => { if (Math.hypot(x, y) > 0.2) touch.aim = Math.atan2(y, x); });
document.querySelectorAll('.touch-btn').forEach(btn => {
  const action = btn.dataset.action;
  btn.addEventListener('pointerdown', e => {
    e.preventDefault(); btn.setPointerCapture(e.pointerId); btn.classList.add('active');
    if (action === 'shift') socket.emit('shift');
    else if (action === 'map') bigMap = !bigMap;
    else if (action === 'jet') touch.jet = true;
    else if (action === 'fire') touch.fire = true;
    else if (action === 'reload') touch.reload = true;
  });
  const release = () => {
    btn.classList.remove('active');
    if (action === 'jet') touch.jet = false;
    else if (action === 'fire') touch.fire = false;
    else if (action === 'reload') touch.reload = false;
  };
  btn.addEventListener('pointerup', release);
  btn.addEventListener('pointercancel', release);
});

setInterval(() => {
  if (!map || !state) return;
  const me = shown.get(myId);
  const mobile = matchMedia('(pointer: coarse)').matches;
  const aim = mobile ? touch.aim : me ? Math.atan2(mouse.y / cam.s + cam.y - me.y, mouse.x / cam.s + cam.x - me.x) : 0;
  socket.emit('input', { left: keys.KeyA || keys.ArrowLeft || (mobile && touch.moveX < -0.25),
    right: keys.KeyD || keys.ArrowRight || (mobile && touch.moveX > 0.25),
    up: keys.KeyW || keys.ArrowUp || (mobile && touch.moveY < -0.25),
    down: keys.KeyS || keys.ArrowDown || (mobile && touch.moveY > 0.25),
    jet: keys.Space || (mobile && touch.jet), fire: mouse.down || (mobile && touch.fire),
    reload: keys.KeyR || (mobile && touch.reload), aim });
}, 1000 / 40);

// ---------- Drawing ----------
function resize() {
  const r = devicePixelRatio || 1;
  cv.width = innerWidth * r; cv.height = innerHeight * r;
  g.setTransform(r, 0, 0, r, 0, 0);
}
addEventListener('resize', resize); resize();

const TAU = Math.PI * 2;
function circle(c, x, y, r, fill) { c.fillStyle = fill; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
function shape(c, pts) { c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); }

function world(c, d, t, small) {
  const C = map.C;
  circle(c, C, C, map.EDGE, d ? '#2a0b4d' : '#1b5f9e');
  if (!d) circle(c, C, C, 800, '#2274b8');
  c.strokeStyle = d ? '#e879f933' : '#ffffff18'; c.lineWidth = small ? 12 : 3;
  for (let r = 400; r < map.EDGE; r += 450) { c.beginPath(); c.arc(C, C, r, 0, TAU); c.stroke(); }
  for (const l of map.lands) {
    shape(c, l.pts);
    if (d) { c.strokeStyle = '#c084fc55'; c.stroke(); continue; } // 4D me Earth sirf parchhai
    c.strokeStyle = '#7dd3c0'; c.lineWidth = small ? 30 : 22; c.lineJoin = 'round'; c.stroke();
    c.fillStyle = l.color; c.fill();
  }
  for (const k of d ? map.crystals : map.rocks) {
    if (d) {
      c.fillStyle = '#a21caf'; c.strokeStyle = '#f5d0fe'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(k.x, k.y - k.r); c.lineTo(k.x + k.r, k.y); c.lineTo(k.x, k.y + k.r); c.lineTo(k.x - k.r, k.y); c.closePath(); c.fill(); c.stroke();
    } else { circle(c, k.x, k.y, k.r, '#4b5563'); circle(c, k.x - k.r * 0.25, k.y - k.r * 0.25, k.r * 0.55, '#9ca3af'); }
  }
  // Ice Wall ke ghere
  map.WALLS.forEach((w, i) => {
    const step = TAU / w.n;
    for (let j = 0; j < w.n; j++) {
      const hp = state ? state.ice[i][j] : map.iceHp;
      c.beginPath(); c.arc(C, C, w.r, j * step, (j + 1) * step - (small ? 0 : 0.003));
      c.lineWidth = d || hp <= 0 ? 4 : w.t * (small ? 1.6 : 1);
      c.strokeStyle = d ? '#7dd3fc30' : hp <= 0 ? '#bae6fd55' : `rgb(${150 + hp}, ${200 + hp / 2}, 255)`;
      c.stroke();
      if (!small && !d && hp > 0 && hp < map.iceHp) { // darar
        const a = (j + 0.5) * step;
        c.beginPath(); c.moveTo(C + Math.cos(a) * (w.r - w.t / 2), C + Math.sin(a) * (w.r - w.t / 2));
        c.lineTo(C + Math.cos(a + step / 4) * w.r, C + Math.sin(a + step / 4) * w.r);
        c.lineTo(C + Math.cos(a) * (w.r + w.t / 2), C + Math.sin(a) * (w.r + w.t / 2));
        c.strokeStyle = '#0c4a6e'; c.lineWidth = 3; c.stroke();
      }
    }
  });
  c.textAlign = 'center'; c.fillStyle = d ? '#f5d0fe66' : '#ffffffdd';
  c.font = `bold ${small ? 125 : 40}px system-ui`;
  c.strokeStyle = '#06233d'; c.lineWidth = small ? 30 : 6;
  for (const l of map.lands) if (l.name) { if (!d) c.strokeText(l.name, l.x, l.y); c.fillText(l.name, l.x, l.y); }
}
function drawMini() { // map overlay ke liye ek baar bana lo
  const m = document.createElement('canvas'); m.width = m.height = 1000;
  const c = m.getContext('2d'), k = 1000 / ((map.EDGE + 300) * 2);
  c.scale(k, k); c.translate(map.EDGE + 300 - map.C, map.EDGE + 300 - map.C);
  world(c, 0, 0, true);
  return m;
}
function minimap(me) {
  const size = bigMap ? Math.min(innerWidth, innerHeight) * 0.9 : 210;
  const x = bigMap ? (innerWidth - size) / 2 : innerWidth - size - 14;
  const y = bigMap ? (innerHeight - size) / 2 : innerHeight - size - 60;
  circle(g, x + size / 2, y + size / 2, size / 2, '#020617dd');
  g.globalAlpha = 0.95; g.drawImage(mini, x, y, size, size); g.globalAlpha = 1;
  const k = size / ((map.EDGE + 300) * 2), px = v => (v - map.C) * k + size / 2;
  map.pickups.forEach((p, i) => { if (p.type === 'relic' && state.pickups[i]) circle(g, x + px(p.x), y + px(p.y), bigMap ? 9 : 4, '#fde047'); });
  for (const p of state.players) if (p.alive && p.d === me.d) {
    circle(g, x + px(p.x), y + px(p.y), p.id === myId ? 6 : 4, '#000'); circle(g, x + px(p.x), y + px(p.y), p.id === myId ? 4 : 3, p.color);
  }
}
function pickups(d, t) {
  map.pickups.forEach((k, i) => {
    if (k.d !== d || !state.pickups[i]) return;
    const r = 18 + Math.sin(t / 250 + i) * 3;
    circle(g, k.x, k.y, r, k.type === 'health' ? '#16a34a' : k.type === 'shotgun' ? '#ea580c' : '#eab308');
    g.fillStyle = '#fff';
    if (k.type === 'health') { g.fillRect(k.x - 3, k.y - 10, 6, 20); g.fillRect(k.x - 10, k.y - 3, 20, 6); }
    else if (k.type === 'shotgun') { g.fillRect(k.x - 11, k.y - 4, 22, 5); g.fillRect(k.x - 11, k.y, 6, 8); }
    else { g.textAlign = 'center'; g.font = 'bold 22px system-ui'; g.fillText('★', k.x, k.y + 8); }
  });
}
function player(p, pos, myDim) {
  const { x, y } = pos, same = p.d === myDim;
  g.globalAlpha = same ? 1 : 0.18; // doosri dimension wale sirf parchhai jaise dikhte hain
  g.save(); g.translate(x, y); g.rotate(p.aim);
  g.fillStyle = '#334155'; g.fillRect(-23, -11, 10, 22); // jetpack
  g.fillStyle = '#0f172a'; g.fillRect(8, 4, p.gun === 'shotgun' ? 22 : 28, p.gun === 'shotgun' ? 9 : 6);
  circle(g, 0, 0, 16, p.color); circle(g, 6, 0, 7, '#082f49');
  g.restore();
  if (p.shield) { g.strokeStyle = '#e0f2fe'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 26, 0, TAU); g.stroke(); }
  if (same) {
    g.textAlign = 'center'; g.font = 'bold 14px system-ui'; g.fillStyle = '#fff'; g.fillText(p.name, x, y - 32);
    g.fillStyle = '#0008'; g.fillRect(x - 20, y - 28, 40, 5);
    g.fillStyle = '#4ade80'; g.fillRect(x - 20, y - 28, 40 * p.hp / 100, 5);
  }
  g.globalAlpha = 1;
}
function zone(p) {
  const r = Math.hypot(p.x - map.C, p.y - map.C), n = map.WALLS.filter(w => r > w.r).length;
  return ['DHARTI', 'PEHLI WALL KE PAAR', 'DOOSRI WALL KE PAAR', 'AAKHRI ILAAKA'][n];
}
function bar(x, y, label, v, col) {
  g.fillStyle = '#0009'; g.fillRect(x, y, 220, 16);
  g.fillStyle = col; g.fillRect(x, y, 2.2 * v, 16);
  g.fillStyle = '#fff'; g.font = 'bold 12px system-ui'; g.textAlign = 'left'; g.fillText(label, x + 6, y + 12);
}
function hud(me) {
  const w = innerWidth, h = innerHeight;
  minimap(me);
  bar(16, h - 82, 'HEALTH ' + me.hp, me.hp, '#16a34a');
  bar(16, h - 58, 'JETPACK', me.fuel, '#ea580c');
  bar(16, h - 34, '4D ENERGY', me.energy, '#a21caf');
  g.textAlign = 'right'; g.fillStyle = '#fff'; g.font = 'bold 26px system-ui';
  g.fillText(me.reloading ? 'RELOAD...' : `${me.gun.toUpperCase()}  ${me.ammo}`, w - 20, h - 24);

  g.textAlign = 'left'; g.font = 'bold 16px system-ui';
  g.fillText(`ROOM ${code}   ·   ${me.d ? '4D' : '3D'}   ·   ${zone(me)}`, 16, 28);
  g.font = '13px system-ui'; g.fillText('Dost ko ye link bhejo: ' + location.href, 16, 48);
  g.fillText(`Pehle ${map.winScore} points: kill = 1, ★ khazana = 3   ·   M = poora map`, 16, 68);

  g.textAlign = 'right'; g.font = 'bold 15px system-ui';
  [...state.players].sort((a, b) => b.score - a.score).forEach((p, i) => {
    g.fillStyle = p.color; g.fillText(`${p.name}${p.id === myId ? ' (tum)' : ''}   ${p.score} pts`, w - 16, 28 + i * 20);
  });
  g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = '14px system-ui';
  const now = performance.now();
  feed.filter(f => now - f.at < 4000).forEach((f, i) => g.fillText(f.t, w / 2, 28 + i * 18));
  g.font = 'bold 34px system-ui';
  if (state.winner) g.fillText(`🏆 ${state.winner} jeet gaya! Naya match shuru ho raha hai...`, w / 2, h / 3);
  else if (!me.alive) g.fillText(`Out! ${Math.max(1, Math.ceil(me.respawn))} second me wapas`, w / 2, h / 3);
}

let prev = performance.now();
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (t - prev) / 1000); prev = t;
  if (!map || !state) return;
  const me = state.players.find(p => p.id === myId);
  if (!me) return;
  const k = 1 - Math.exp(-dt * 25);
  for (const p of state.players) {
    let s = shown.get(p.id);
    if (!s || Math.hypot(s.x - p.x, s.y - p.y) > 150) shown.set(p.id, s = { x: p.x, y: p.y });
    s.x += (p.x - s.x) * k; s.y += (p.y - s.y) * k;
  }
  const my = shown.get(myId);
  cam.s = innerHeight / 900;
  const vw = innerWidth / cam.s, vh = innerHeight / cam.s;
  cam.x = my.x - vw / 2; cam.y = my.y - vh / 2;

  g.fillStyle = '#020617'; g.fillRect(0, 0, innerWidth, innerHeight); // duniya ke bahar andhera
  g.save(); g.scale(cam.s, cam.s); g.translate(-cam.x, -cam.y);
  world(g, me.d, t, false); pickups(me.d, t);
  for (const p of state.players) if (p.alive) player(p, shown.get(p.id), me.d);
  g.lineWidth = 4;
  for (const [x, y, vx, vy, d] of state.bullets) {
    if (d !== me.d) continue;
    g.strokeStyle = d ? '#f0abfc' : '#fde047';
    g.beginPath(); g.moveTo(x, y); g.lineTo(x - vx * 0.014, y - vy * 0.014); g.stroke();
  }
  g.restore();
  hud(me);
}
requestAnimationFrame(frame);
