// The cluster: many star systems sharing one wallet, joined by jump links.
import { ITEMS, STARS, STAR_NAMES, SEGMENTS, chartCost, jumpCost, freighterCost, FREIGHT, JUMP_TIME, HEART_STAGES, heartNeed } from './data.js';
import { makeSystem, attach, step, gateBody, hasGate, rng, storeCap } from './world.js';

// ---------------- layout ----------------
// Stars are scattered unevenly; routes join natural neighbours (a Gabriel graph), so every cluster has its own shape.
export const N_STARS = 11;
function scatter(R) {
  for (let tries = 0; tries < 200; tries++) {
    const ang = R() * Math.PI, sx = 1.15 + R() * 0.35, sy = 0.8 + R() * 0.25, pts = [];
    for (let k = 0; k < 4000 && pts.length < N_STARS + 1; k++) {
      // a lumpy blob: radius wobbles with angle
      const t = R() * Math.PI * 2, rr = Math.sqrt(R()) * (1 + 0.28 * Math.sin(3 * t + ang * 2) + 0.15 * Math.sin(5 * t + 1)) * 2.4;
      let x = Math.cos(t) * rr * sx, y = Math.sin(t) * rr * sy; const c = Math.cos(ang), sn = Math.sin(ang); [x, y] = [x * c - y * sn, x * sn + y * c];
      if (pts.every(p => Math.hypot(p.x - x, p.y - y) > 0.78 + R() * 0.25)) pts.push({ x, y });
    }
    if (pts.length === N_STARS + 1) return pts;
  }
  throw new Error('scatter failed');
}
function gabriel(pts) {
  const E = [];
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
    const a = pts[i], b = pts[j], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, r2 = ((a.x - b.x) ** 2 + (a.y - b.y) ** 2) / 4;
    if (r2 > 1.7 ** 2 / 4) continue;
    if (pts.every((c, k) => k === i || k === j || (c.x - mx) ** 2 + (c.y - my) ** 2 > r2)) E.push([i, j]);
  }
  return E;
}
export function makeCluster(seed = Math.floor(Math.random() * 1e9)) {
  const R = rng(seed), names = [...STAR_NAMES].sort(() => R() - 0.5);
  const C = {
    v: 2, layout: 2, seed, credits: 30, earned: 0, rate: 0, schem: 0, lv: {}, lit: 0, bestSeg: 0, segTotal: 0, found: {}, charted: 1,
    stars: [], links: [], nextLink: 1, heart: { stage: 0, have: 0 }, cur: 0, view: 'sys', speed: 1, last: Date.now(), goal: 0, seenIntro: false, events: [], opt: {},
  };
  let pts, E;
  for (;;) {
    pts = scatter(R); E = gabriel(pts);
    // connected?
    const seen = new Set([0]), st = [0];
    while (st.length) { const i = st.pop(); for (const [a, b] of E) { const o = a === i ? b : b === i ? a : -1; if (o >= 0 && !seen.has(o)) { seen.add(o); st.push(o); } } }
    if (seen.size !== pts.length) continue;
    // fewer dead ends: give lonely stars a second route to their nearest non-neighbour
    const deg = i => E.filter(e => e.includes(i)).length, d = (i, j) => Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y);
    for (let i = 0; i < pts.length; i++) if (deg(i) < 2) {
      const j = pts.map((p, k) => k).filter(k => k !== i && !E.some(e => e.includes(i) && e.includes(k))).sort((a, b) => d(i, a) - d(i, b))[0];
      if (j != null && d(i, j) < 2.3) E.push([i, j]);
    }
    break;
  }
  // the Heart: the point nearest the middle; home: the point farthest from it
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length, cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  const hi = pts.map((p, i) => [Math.hypot(p.x - cx, p.y - cy), i]).sort((a, b) => a[0] - b[0])[0][1];
  const far = pts.map((p, i) => [Math.hypot(p.x - pts[hi].x, p.y - pts[hi].y), i]).sort((a, b) => b[0] - a[0])[0][1];
  // order: home first, heart last, the rest by distance from home
  const order = pts.map((p, i) => i).filter(i => i !== hi && i !== far).sort((a, b) => Math.hypot(pts[a].x - pts[far].x, pts[a].y - pts[far].y) - Math.hypot(pts[b].x - pts[far].x, pts[b].y - pts[far].y));
  // the Heart gets at least three routes in
  const dh = k => Math.hypot(pts[k].x - pts[hi].x, pts[k].y - pts[hi].y);
  for (const k of order.slice().sort((a, b) => dh(a) - dh(b))) { if (E.filter(e => e.includes(hi)).length >= 3) break; if (!E.some(e => e.includes(hi) && e.includes(k))) E.push([hi, k]); }
  const idx = [far, ...order, hi], newId = new Map(idx.map((o, n) => [o, n]));
  idx.forEach((o, n) => C.stars.push({ id: n, name: n === idx.length - 1 ? 'The Heart' : names.pop(), type: n === idx.length - 1 ? 'heart' : 'yellow', x: pts[o].x - pts[hi].x, y: pts[o].y - pts[hi].y, nb: [], sys: null, lit: false }));
  for (const [a, b] of E) { const A = newId.get(a), B = newId.get(b); C.stars[A].nb.push(B); C.stars[B].nb.push(A); }
  C.heartId = C.stars.length - 1;
  // star types: home is yellow; its neighbours always include crystal and plasma; the rest are a mix
  const home = C.stars[0], near = [...home.nb];
  const want = ['white', 'blue'].sort(() => R() - 0.5);
  near.forEach((n, i) => { if (n !== C.heartId) C.stars[n].type = want[i] || ['red', 'pulsar', 'yellow'][Math.floor(R() * 3)]; });
  if (near.length < 2) { const two = C.stars.filter(s => s.id && s.id !== C.heartId && !near.includes(s.id)).slice(0, 2 - near.length); two.forEach((s, i) => s.type = want[near.length + i]); }
  const mix = ['red', 'blue', 'white', 'pulsar', 'pulsar', 'yellow', 'red', 'blue', 'white'];
  for (const s of C.stars) if (s.id && s.id !== C.heartId && !near.includes(s.id) && s.type === 'yellow') s.type = mix[Math.floor(R() * mix.length)];
  C.stars[0].sys = makeSystem(Math.floor(R() * 1e9), 'yellow', C.lv, 0, C);
  C.stars[0].sys.starName = C.stars[0].name;
  return C;
}
export const heartOf = C => C.heartId ?? C.stars.findIndex(s => s.type === 'heart');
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
export const canLink = (C, a, b) => a !== b && gated(C.stars[a]) && C.stars[a].nb.includes(b) && (b === heartOf(C) || gated(C.stars[b]));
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
  if (L.b === heartOf(C)) { feedHeart(C, p.item, p.n); return true; }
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
    if (!g || (L.b !== heartOf(C) && !gated(C.stars[L.b]))) { L.st = 'nogate'; continue; }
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
export function attachAll(C) {
  if (C.heartId == null) C.heartId = heartOf(C);
  C.opt = C.opt || {};
  // old symmetric cluster with only the home star charted: swap in a fresh uneven layout
  if (!C.layout && C.charted <= 1 && !C.links.length) {
    const N = makeCluster(), home = C.stars[0];
    N.stars[0].sys = home.sys; N.stars[0].name = home.name; N.stars[0].lit = home.lit;
    C.stars = N.stars; C.heartId = N.heartId; C.seed = N.seed;
  }
  C.layout = 2;
  for (const s of C.stars) if (s.sys) attach(s.sys, C);
}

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
