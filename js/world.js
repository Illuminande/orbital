import { ITEMS, BODY, MOD, LVL_MUL, POD_SPEED, BASE_RANGE, STORE, SEGMENTS, segmentNeed, SEG_BONUS, STARS, NAMES, STAR_NAMES, laneCost, haulerCost, modUpCost } from './data.js';

export function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ============================ generation ============================
export function makeSystem(seed, starType, meta) {
  const R = rng(seed), ST = STARS[starType];
  const names = [...NAMES].sort(() => R() - 0.5);
  const bodies = [{ id: 0, name: 'Sun', type: 'sun', r: 0, w: 0, phase: 0, mods: [], store: {} }];
  const n = 5 + (R() < 0.5 ? 1 : 0);
  let rad = 82 * (ST.tight || 1);
  const types = [];
  for (let i = 0; i < n; i++) {
    let t = i === 0 ? 'rock' : i === 1 ? (R() < 0.55 ? 'ice' : 'rock') : R() < 0.45 ? 'gas' : R() < 0.5 ? 'rock' : 'ice';
    types.push(t);
  }
  if (!types.includes('gas')) types[3] = 'gas';
  if (!types.slice(1).includes('ice')) types[2] = 'ice';
  let id = 1;
  for (let i = 0; i < n; i++) {
    const t = types[i];
    if (i > 0) rad += (52 + R() * 22) * (ST.wide || 1) * (ST.tight || 1) + (t === 'gas' ? 10 : 0);
    const p = { id: id++, name: names.pop(), type: t, r: rad, w: 76.7 * rad ** -1.5 * ST.orbit * (R() < 0.15 ? -1 : 1), phase: R() * Math.PI * 2, mods: [], store: {} };
    bodies.push(p);
    const moons = t === 'gas' ? 1 + (R() < 0.6 ? 1 : 0) : R() < 0.45 ? 1 : 0;
    for (let m = 0; m < moons; m++) {
      const mt = t === 'gas' ? (R() < 0.7 ? 'moonIce' : 'moonRock') : t === 'rock' ? 'moonIce' : 'moonRock';
      bodies.push({ id: id++, name: p.name + ' ' + 'IVX'[m] , type: mt, parent: p.id, r: (t === 'gas' ? 30 : 22) + m * 11, w: (Math.PI * 2) / (14 + R() * 10) * (m % 2 ? -1 : 1) * Math.sqrt(ST.orbit), phase: R() * Math.PI * 2, mods: [], store: {} });
    }
  }
  const home = bodies.find(b => b.type === 'rock');
  home.mods.push({ id: 'drill', lvl: 1, prog: 0, busy: false, st: 'run' });
  const run = { seed, star: starType, starName: STAR_NAMES[Math.floor(R() * STAR_NAMES.length)], t: 0, credits: 30 + 150 * (meta.capital || 0), earned: 0, rate: 0,
    seg: 0, segHave: 0, bodies, lanes: [], nextLane: 1, built: { drill: 1 }, home: home.id, events: [] };
  addLane(run, home.id, 0, meta, true);
  return run;
}

// ============================ geometry ============================
export function pos(run, b, t = run.t) {
  if (b.type === 'sun') return [0, 0];
  if (b.parent != null) { const p = run.bodies[b.parent], [px, py] = pos(run, p, t), a = b.phase + b.w * t; return [px + Math.cos(a) * b.r, py + Math.sin(a) * b.r * 0.92]; }
  const a = b.phase + b.w * t; return [Math.cos(a) * b.r, Math.sin(a) * b.r];
}
export const dist = (run, a, b) => { const [x1, y1] = pos(run, run.bodies[a]), [x2, y2] = pos(run, run.bodies[b]); return Math.hypot(x2 - x1, y2 - y1); };
export const range = meta => BASE_RANGE * (1 + 0.2 * (meta.tether || 0));
export const beamAngle = run => (run.t * (Math.PI * 2 / 40)) % (Math.PI * 2);
export function laneState(run, L, meta) {
  const d = dist(run, L.a, L.b);
  if (d > range(meta)) return { d, ok: false, why: 'range' };
  if (STARS[run.star].beam) {
    const [x1, y1] = pos(run, run.bodies[L.a]), [x2, y2] = pos(run, run.bodies[L.b]);
    const th = beamAngle(run), norm = a => ((a % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
    const a1 = Math.atan2(y1, x1), a2 = L.b === 0 ? a1 : Math.atan2(y2, x2);
    const span = norm(a2 - a1), rel = norm(th - a1);
    const hit = L.b === 0 ? Math.abs(norm(th - a1)) < 0.09 : (span >= 0 ? rel >= -0.05 && rel <= span + 0.05 : rel <= 0.05 && rel >= span - 0.05);
    if (hit) return { d, ok: false, why: 'beam' };
  }
  return { d, ok: true };
}

// ============================ economy helpers ============================
export const storeCap = (b, meta) => STORE * (1 + 2 * b.mods.filter(m => m.id === 'depot').length) * (1 + 0.5 * (meta.storage || 0));
export const podCap = meta => 2 + (meta.pods || 0);
export const buildCost = (run, id) => Math.round(MOD[id].cost * MOD[id].grow ** (run.built[id] || 0));
export const nextLaneCost = (run, a, b) => laneCost(dist(run, a, b), run.lanes.length);
export const unlocked = (run, id, meta) => {
  const M = MOD[id]; if (M.schematic && !meta[M.schematic]) return false;
  if (id === 'fab' && meta.prefab) return true;
  return !M.unlock || run.seg >= M.unlock;
};
export function canBuildOn(b, id) {
  if (b.type === 'sun') return false;
  if (b.mods.length >= BODY[b.type].slots) return false;
  return true;
}
export function build(run, bid, id, meta, free) {
  const b = run.bodies[bid], c = buildCost(run, id);
  if (!free && (run.credits < c || !canBuildOn(b, id) || !unlocked(run, id, meta))) return false;
  if (!free) run.credits -= c;
  run.built[id] = (run.built[id] || 0) + 1;
  b.mods.push({ id, lvl: 1, prog: 0, busy: false, st: 'idle' }); return true;
}
export function upgrade(run, bid, i) { const m = run.bodies[bid].mods[i], c = modUpCost(m.id, m.lvl); if (run.credits < c) return false; run.credits -= c; m.lvl++; return true; }
export function scrap(run, bid, i) { const b = run.bodies[bid], m = b.mods[i]; b.mods.splice(i, 1); run.credits += Math.round(MOD[m.id].cost * 0.4); }
export function addLane(run, a, b, meta, free) {
  if (a === b || b == null || run.lanes.some(L => L.a === a && L.b === b)) return false;
  const c = nextLaneCost(run, a, b);
  if (!free) { if (run.credits < c) return false; run.credits -= c; }
  run.lanes.push({ id: run.nextLane++, a, b, haul: 1, credit: 0, pods: [], rr: 0, moved: 0, flow: 0 }); return true;
}
export function addHauler(run, lid) { const L = run.lanes.find(l => l.id === lid), c = haulerCost(L.haul); if (run.credits < c) return false; run.credits -= c; L.haul++; return true; }
export function removeLane(run, lid) { const L = run.lanes.find(l => l.id === lid); for (const p of L.pods) deliver(run, L.b, p.item, p.n); run.lanes = run.lanes.filter(l => l !== L); }

// ============================ simulation ============================
function wantsMap(run) {
  const memo = new Map();
  const outs = new Map(); for (const L of run.lanes) { if (!outs.has(L.a)) outs.set(L.a, []); outs.get(L.a).push(L.b); }
  const f = (id, depth, seen) => {
    if (id === 0) return new Set(Object.keys(ITEMS));
    if (memo.has(id) && depth === 0) return memo.get(id);
    const s = new Set(), b = run.bodies[id];
    for (const m of b.mods) for (const k in MOD[m.id].in) s.add(k);
    if (depth < 5) for (const nb of outs.get(id) || []) if (!seen.has(nb)) for (const k of f(nb, depth + 1, new Set([...seen, nb]))) s.add(k);
    if (depth === 0) memo.set(id, s); return s;
  };
  for (const b of run.bodies) f(b.id, 0, new Set([b.id]));
  return memo;
}
const consumesLocally = (b, item) => b.mods.some(m => MOD[m.id].in[item]);
export function deliver(run, bid, item, n) {
  if (bid !== 0) { const b = run.bodies[bid]; b.store[item] = (b.store[item] || 0) + n; return; }
  // the sun: feed the ring first, sell the rest
  while (n > 0 && run.seg < SEGMENTS) {
    const need = segmentNeed(run.seg); if (need.item !== item) break;
    const take = Math.min(n, need.n - run.segHave); run.segHave += take; n -= take;
    if (run.segHave >= need.n) { const bonus = Math.round(need.n * ITEMS[item].value * 1.5); run.credits += bonus; run.earned += bonus; run.seg++; run.segHave = 0; run.events.push({ k: 'seg', seg: run.seg, bonus }); }
  }
  if (n > 0) { const v = n * ITEMS[item].value; run.credits += v; run.earned += v; run.sold = (run.sold || 0) + v; }
}
export function step(run, dt, meta, visual = true) {
  run.t += dt;
  const ST = STARS[run.star], speed = 1 + SEG_BONUS * run.seg, wants = wantsMap(run), earned0 = run.earned;
  // stations
  for (const b of run.bodies) {
    if (b.type === 'sun') continue;
    const cap = storeCap(b, meta);
    for (const m of b.mods) {
      const M = MOD[m.id]; if (!M.time) { m.st = 'run'; continue; }
      const rate = LVL_MUL ** (m.lvl - 1) * speed * (m.id === 'drill' ? ST.rich * (1 + 0.25 * (meta.drills || 0)) : 1) / M.time;
      if (m.id === 'driver') {
        m.prog += dt * rate; if (m.prog < 1) continue; m.prog = 0;
        let shots = 3 * m.lvl;
        for (const k of Object.keys(b.store)) { if (shots <= 0) break; if (consumesLocally(b, k) && b.store[k] < cap * 0.75) continue; const n = Math.min(shots, Math.floor(b.store[k])); if (n > 0) { b.store[k] -= n; shots -= n; deliver(run, 0, k, n); if (visual) (run.shots ||= []).push({ from: b.id, item: k, age: 0 }); } }
        m.st = shots < 3 * m.lvl ? 'run' : 'starved'; continue;
      }
      const out = M.out || BODY[b.type].res;
      if (!m.busy) {
        if ((b.store[out] || 0) >= cap) { m.st = 'blocked'; continue; }
        if (Object.entries(M.in).some(([k, n]) => (b.store[k] || 0) < n)) { m.st = 'starved'; continue; }
        for (const [k, n] of Object.entries(M.in)) b.store[k] -= n;
        m.busy = true; m.prog = 0;
      }
      m.prog += dt * rate; m.st = 'run';
      if (m.prog >= 1) { if ((b.store[out] || 0) >= cap) { m.prog = 1; m.st = 'blocked'; } else { b.store[out] = (b.store[out] || 0) + 1; m.busy = false; m.prog = 0; } }
    }
  }
  // lanes
  const pc = podCap(meta);
  // lanes feeding production go first (in a rotating order); the Sun takes what's left
  const rot = (run.lrot = ((run.lrot || 0) + 1) % 997), order = [...run.lanes].sort((p, q) => (p.b === 0) - (q.b === 0) || ((p.id * 31 + rot) % 7) - ((q.id * 31 + rot) % 7));
  for (const L of order) {
    const S = laneState(run, L, meta); L.d = S.d; L.ok = S.ok; L.why = S.why;
    for (const p of L.pods) p.age += dt;
    for (const p of L.pods) if (p.age >= p.dur) { deliver(run, L.b, p.item, p.n); p.done = true; }
    if (L.pods.some(p => p.done)) L.pods = L.pods.filter(p => !p.done);
    L.flow *= Math.exp(-dt / 6);
    if (!S.ok) { L.credit = 0; continue; }
    L.credit = Math.min(L.credit + dt * L.haul * POD_SPEED / (2 * Math.max(20, S.d)), 3);
    const A = run.bodies[L.a], W = wants.get(L.b) || new Set(Object.keys(ITEMS)), dcap = L.b === 0 ? Infinity : storeCap(run.bodies[L.b], meta), capA = storeCap(A, meta);
    while (L.credit >= 1) {
      const cand = Object.keys(A.store).filter(k => A.store[k] >= 1 && W.has(k) && !(consumesLocally(A, k) && A.store[k] < capA * 0.75));
      if (!cand.length) { L.credit = Math.min(L.credit, 1); L.idle = true; break; }
      L.idle = false;
      const direct = L.b === 0 ? cand : cand.filter(k => consumesLocally(run.bodies[L.b], k)), pool = direct.length ? direct : cand;
      const item = pool[L.rr++ % pool.length];
      const transit = L.pods.reduce((s, p) => s + (p.item === item ? p.n : 0), 0);
      const room = dcap - ((L.b ? run.bodies[L.b].store[item] : 0) || 0) - transit;
      const n = Math.min(pc, Math.floor(A.store[item]), Math.floor(room));
      if (n <= 0) { L.credit = Math.min(L.credit, 1); L.full = true; break; }
      L.full = false; A.store[item] -= n; L.credit -= 1; L.flow += n; L.moved += n;
      L.pods.push({ item, n, age: 0, dur: S.d / POD_SPEED });
    }
  }
  // body status for the map
  for (const b of run.bodies) b.st = b.mods.some(m => m.st === 'blocked') ? 'blocked' : b.mods.some(m => m.st === 'starved' && m.id !== 'driver') ? 'starved' : b.mods.length ? 'run' : '';
  const k = Math.min(1, dt / 8); run.rate = run.rate * (1 - k) + (run.earned - earned0) / dt * k;
}
export function fastForward(run, seconds, meta) { let left = seconds; while (left > 0) { const d = Math.min(1, left); step(run, d, meta, false); left -= d; } run.shots = []; }
