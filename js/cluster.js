// The cluster: many star systems sharing one wallet, joined by jump links.
import { ITEMS, STARS, STAR_NAMES, SEGMENTS, chartCost, jumpCost, freighterCost, FREIGHT, JUMP_TIME, HEART_STAGES, heartNeed } from './data.js';
import { makeSystem, attach, step, gateBody, hasGate, rng, storeCap } from './world.js';

// ---------------- layout ----------------
// Outer ring O0..O3 (radius 2), inner ring I0..I3 (radius 1), the Heart at the centre.
export function makeCluster(seed = Math.floor(Math.random() * 1e9)) {
  const R = rng(seed), names = [...STAR_NAMES].sort(() => R() - 0.5);
  const C = {
    v: 2, seed, credits: 30, earned: 0, rate: 0, schem: 0, lv: {}, lit: 0, bestSeg: 0, segTotal: 0, found: {}, charted: 1,
    stars: [], links: [], nextLink: 1, heart: { stage: 0, have: 0 }, cur: 0, view: 'sys', speed: 1, last: Date.now(), goal: 0, seenIntro: false, events: [],
  };
  const rest = ['red', 'blue', 'white', 'pulsar', 'yellow'].sort(() => R() - 0.5);
  // O0 home yellow; its neighbours I0, I1, O1, O3 cover crystal, plasma and a rock-rich star
  const plan = { O0: 'yellow', I0: 'white', I1: 'blue', O1: 'red', O3: 'pulsar', I2: rest[0], I3: rest[1], O2: rest[2] };
  const keys = ['O0', 'O1', 'O2', 'O3', 'I0', 'I1', 'I2', 'I3'];
  keys.forEach((k, id) => {
    const inner = k[0] === 'I', i = +k[1], a = (inner ? 45 : 90) * Math.PI / 180 + i * Math.PI / 2, r = (inner ? 1 : 2) * (0.92 + R() * 0.16);
    C.stars.push({ id, key: k, name: names.pop(), type: plan[k], x: Math.cos(a) * r, y: Math.sin(a) * r, nb: [], sys: null, lit: false });
  });
  C.stars.push({ id: 8, key: 'H', name: 'The Heart', type: 'heart', x: 0, y: 0, nb: [], sys: null, lit: false });
  const S = k => C.stars.find(s => s.key === k), join = (a, b) => { S(a).nb.push(S(b).id); S(b).nb.push(S(a).id); };
  for (let i = 0; i < 4; i++) { join('O' + i, 'O' + ((i + 1) % 4)); join('I' + i, 'I' + ((i + 1) % 4)); join('O' + i, 'I' + i); join('O' + i, 'I' + ((i + 1) % 4)); join('I' + i, 'H'); }
  C.stars[0].sys = makeSystem(Math.floor(R() * 1e9), 'yellow', C.lv, 0, C);
  C.stars[0].sys.starName = C.stars[0].name;
  return C;
}
export const HEART = 8;
export const starDist = (C, a, b) => Math.hypot(C.stars[a].x - C.stars[b].x, C.stars[a].y - C.stars[b].y);
export const gated = s => !!(s.sys && hasGate(s.sys));

// ---------------- charting ----------------
export const canChart = (C, id) => { const s = C.stars[id]; return s.type !== 'heart' && !s.sys && s.nb.some(n => gated(C.stars[n])); };
export function chart(C, id) {
  const s = C.stars[id], c = chartCost(C.charted);
  if (!canChart(C, id) || C.credits < c) return false;
  C.credits -= c;
  s.sys = makeSystem(Math.floor(Math.random() * 1e9), s.type, C.lv, C.charted, C);
  s.sys.starName = s.name;
  C.charted++;
  const pool = STARS[s.type].pool;
  if (pool.includes('crystal')) C.found.crystal = true;
  if (pool.includes('molten')) C.found.plasma = true;
  C.events.push({ k: 'chart', star: id });
  return true;
}

// ---------------- jump links ----------------
export const canLink = (C, a, b) => a !== b && gated(C.stars[a]) && C.stars[a].nb.includes(b) && (b === HEART || gated(C.stars[b]));
export function addLink(C, a, b, item) {
  const c = jumpCost(C.links.length);
  if (!canLink(C, a, b) || C.credits < c || C.links.some(L => L.a === a && L.b === b && L.item === item)) return false;
  C.credits -= c;
  C.links.push({ id: C.nextLink++, a, b, item, haul: 1, credit: 0, pods: [], moved: 0, flow: 0, st: 'idle' });
  return true;
}
export function addFreighter(C, id) { const L = C.links.find(l => l.id === id), c = freighterCost(L.haul); if (C.credits < c) return false; C.credits -= c; L.haul++; return true; }
export function removeLink(C, id) { const L = C.links.find(l => l.id === id); for (const p of L.pods) land(C, L, p, true); C.links = C.links.filter(l => l !== L); }
export const jumpDur = (C, L) => JUMP_TIME * starDist(C, L.a, L.b) * (1 - 0.25 * (C.lv.gates || 0));
export const cargo = C => Math.round(FREIGHT * (1 + 0.5 * (C.lv.freight || 0)));
export const linkRate = (C, L) => L.haul * cargo(C) / (2 * jumpDur(C, L));

function land(C, L, p, force) {
  if (L.b === HEART) { feedHeart(C, p.item, p.n); return true; }
  const sys = C.stars[L.b].sys, g = sys && gateBody(sys);
  if (!g) return true; // gate scrapped: cargo lost
  const room = storeCap(g, C.lv) - (g.store[p.item] || 0);
  if (!force && room < p.n) { if (room >= 1) { const k = Math.floor(room); g.store[p.item] = (g.store[p.item] || 0) + k; p.n -= k; } return false; }
  g.store[p.item] = (g.store[p.item] || 0) + p.n; return true;
}
export function feedHeart(C, item, n) {
  const H = C.heart;
  while (n > 0 && H.stage < HEART_STAGES) {
    const need = heartNeed(H.stage); if (need.item !== item) break;
    const take = Math.min(n, need.n - H.have); H.have += take; n -= take;
    if (H.have >= need.n) { H.stage++; H.have = 0; C.schem += 3; C.events.push({ k: 'heart', stage: H.stage }); }
  }
  if (n > 0) { const v = n * ITEMS[item].value; C.credits += v; C.earned += v; }
}

// which goods each gate holds back for export
function markExports(C) {
  for (const s of C.stars) {
    if (!s.sys) continue;
    const g = gateBody(s.sys);
    for (const b of s.sys.bodies) if (b !== g && b.exp) delete b.exp;
    if (g) g.exp = [...new Set(C.links.filter(L => L.a === s.id).map(L => L.item))];
  }
}
export function tickLinks(C, dt) {
  markExports(C);
  const cg = cargo(C);
  for (const L of C.links) {
    const dur = jumpDur(C, L);
    for (const p of L.pods) { p.age += dt; if (p.age >= p.dur && land(C, L, p)) p.done = true; }
    if (L.pods.some(p => p.done)) L.pods = L.pods.filter(p => !p.done);
    L.flow *= Math.exp(-dt / 20);
    const A = C.stars[L.a].sys, g = A && gateBody(A);
    if (!g || (L.b !== HEART && !gated(C.stars[L.b]))) { L.st = 'nogate'; continue; }
    const inc = dt * L.haul / (2 * dur); L.credit = Math.min(L.credit + inc, 1 + inc);
    if (L.pods.some(p => p.age >= p.dur)) { L.st = 'full'; continue; }
    while (L.credit >= 1) {
      const n = Math.min(cg, Math.floor(g.store[L.item] || 0));
      if (n < 1) { L.credit = Math.min(L.credit, 1); L.st = 'idle'; break; }
      g.store[L.item] -= n; L.credit -= 1; L.moved += n; L.flow += n; L.st = 'run';
      L.pods.push({ item: L.item, n, age: 0, dur });
    }
  }
}

// ---------------- stepping ----------------
function absorb(C, s) {
  const r = s.sys;
  while (r.events.length) {
    const ev = r.events.shift();
    if (ev.k === 'seg') {
      C.segTotal++; if (C.segTotal % 6 === 0) { C.schem++; C.events.push({ k: 'schem' }); }
      C.bestSeg = Math.max(C.bestSeg, r.seg);
      C.events.push({ k: 'seg', star: s.id, seg: ev.seg, bonus: ev.bonus });
      if (r.seg >= SEGMENTS && !s.lit) { s.lit = true; C.lit++; C.schem += 6; C.events.push({ k: 'lit', star: s.id }); }
    }
  }
}
export function stepSystem(C, s, dt, visual) { step(s.sys, dt, C.lv, visual); absorb(C, s); }
export function fastForwardCluster(C, seconds) {
  let left = seconds; const d = seconds > 3600 ? 4 : 2;
  while (left > 0) {
    const k = Math.min(d, left);
    for (const s of C.stars) if (s.sys) stepSystem(C, s, k, false);
    tickLinks(C, k); left -= k;
  }
  for (const s of C.stars) if (s.sys) s.sys.shots = [];
}
export function attachAll(C) { for (const s of C.stars) if (s.sys) attach(s.sys, C); }

// ---------------- old single-system save ----------------
export function migrateV1(d) {
  const C = makeCluster();
  const run = d.run; run.tier = 0;
  C.stars[0].sys = run; attach(run, C);
  C.credits = run.credits || 0; delete run.credits;
  C.schem = (d.meta && d.meta.schem) || 0;
  const old = (d.meta && d.meta.lv) || {};
  for (const k of ['pods', 'tether', 'drills', 'storage', 'driver']) if (old[k]) C.lv[k] = old[k];
  C.goal = d.goal || 0; C.seenIntro = true; C.bestSeg = run.seg; C.segTotal = run.seg;
  if (run.seg >= SEGMENTS) { C.stars[0].lit = true; C.lit = 1; }
  if (run.star !== 'yellow') C.stars[0].type = run.star;
  C.stars[0].name = run.starName;
  return C;
}
