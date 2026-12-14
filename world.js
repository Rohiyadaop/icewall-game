// Duniya ka naksha: beech me Dharti, uske bahar Ice Wall ke 3 ghere aur nayi duniyayein
const C = 3200, SIZE = 6400, EDGE = 3150;
const WALLS = [ // r = radius, n = blocks
  { r: 800, t: 70, n: 44 },
  { r: 1700, t: 80, n: 92 },
  { r: 2600, t: 90, n: 140 },
];
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const lands = [], rocks = [];
const at = (r, deg) => [C + r * Math.cos(deg * Math.PI / 180), C + r * Math.sin(deg * Math.PI / 180)];

function land(x, y, rx, ry, rot, color, name) {
  const pts = [];
  for (let i = 0; i < 28; i++) {
    const a = i / 28 * Math.PI * 2, k = 0.72 + rnd() * 0.45;
    const px = Math.cos(a) * rx * k, py = Math.sin(a) * ry * k;
    pts.push([Math.round(x + px * Math.cos(rot) - py * Math.sin(rot)), Math.round(y + px * Math.sin(rot) + py * Math.cos(rot))]);
  }
  lands.push({ x: Math.round(x), y: Math.round(y), pts, color, name });
}

// Dharti
land(C - 190, C - 110, 260, 190, 0.4, '#5da861', 'DHARTI');
land(C + 230, C - 80, 200, 260, -0.3, '#8fbf6a', '');
land(C + 40, C + 260, 240, 150, 0.1, '#d9c77e', '');
// Pehli Ice Wall ke paar
[['NILVAN', '#3f9d6b'], ['TAMRA DWEEP', '#c98a54'], ['MEGHALOK', '#a7c7d9'], ['KESAR DESH', '#d9a441'], ['PANNA DWEEP', '#4fae8a'], ['MOTI TAT', '#cfc39a']]
  .forEach(([n, c], i) => land(...at(1250, i * 60 + 15), 300, 190, i * 60 * Math.PI / 180 + 1.6, c, n));
// Doosri Wall ke paar
[['SURYALOK', '#e0b65c'], ['VAJRA GIRI', '#8d93a8'], ['NAGVAN', '#2f8f5b'], ['CHANDRA DESH', '#b9b4e0'], ['LOH NAGARI', '#a9745b'], ['SWAPN DWEEP', '#c97fb0'], ['DEV SHILA', '#9bbf7a'], ['PRALAY TAT', '#c7665a']]
  .forEach(([n, c], i) => land(...at(2150, i * 45), 340, 230, i * 45 * Math.PI / 180 + 1.6, c, n));
// Teesri Wall ke paar - aakhri ilaake
[['BARF MAIDAN', '#dbeafe'], ['JWALA BHOOMI', '#7c2d12'], ['SONA REGISTAN', '#e9d18b'], ['DOOBA JUNGLE', '#1f5c46'], ['RAAKH MAIDAN', '#6b6b73'], ['TITAN VAN', '#2e6b33']]
  .forEach(([n, c], i) => land(...at(2900, i * 60 - 60), 560, 170, i * 60 * Math.PI / 180 - 60 * Math.PI / 180 + 1.571, c, n));

for (const l of lands.slice(3)) // chattanein = cover
  for (let i = 0; i < 4; i++)
    rocks.push({ x: Math.round(l.x + (rnd() - 0.5) * 240), y: Math.round(l.y + (rnd() - 0.5) * 140), r: Math.round(22 + rnd() * 26) });
for (const [dx, dy] of [[-260, -100], [-90, -200], [250, -170], [280, 60], [60, 280], [-200, 120]]) rocks.push({ x: C + dx, y: C + dy, r: 32 });
// 4D duniya ke crystal
const crystals = [];
for (let ring = 1; ring <= 3; ring++)
  for (let i = 0; i < ring * 7; i++) {
    const [x, y] = at(ring * 900 - 350 + rnd() * 120, i * 360 / (ring * 7) + ring * 11);
    crystals.push({ x: Math.round(x), y: Math.round(y), r: Math.round(30 + rnd() * 40) });
  }

const pickups = [];
const pk = (r, a, d, type) => { const [x, y] = at(r, a); pickups.push({ x: Math.round(x), y: Math.round(y), d, type }); };
for (let i = 0; i < 4; i++) { pk(560, i * 90 + 45, 0, i % 2 ? 'shotgun' : 'health'); pk(1450, i * 90, 0, i % 2 ? 'health' : 'shotgun'); pk(1250, i * 90 + 45, 1, 'health'); }
for (let i = 0; i < 4; i++) pk(2150, i * 90 + 22, 0, 'health');
for (const a of [-60, 60, 180]) pk(2900, a, 0, 'relic'); // teesri wall ke paar khazana
const spawns = [0, 1, 2, 3, 4, 5, 6, 7].map(i => at(420, i * 45 + 10));

module.exports = { C, SIZE, EDGE, WALLS, lands, rocks, crystals, pickups, spawns };
