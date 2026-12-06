// The whole game state and its simulation. No DOM here, so the balance bot can run it in Node.
import {
  ITEMS, ITEM_ORDER, RAW, BODY, EXTRACT, EX_MUL, UPLINK, UP_MUL, REF_DIST, BUFFER, claimCost, exCost, upCost, bufCost,
  RECIPES, FAC_MUL, facCost, facUpCost, START_BAYS, bayCost, storeCap, storeCost, portRate, portCost,
  RESEARCH, resCost, STARS, QUIRKS, FLARE_EVERY, FLARE_LEN, chartCost, beaconNeed, BEACON_BONUS,
  ORDER_SLOTS, ORDER_GAP, ORDER_TIME, NAMES, STAR_NAMES, CLIENTS,
} from './data.js';

export function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];

// ============================ creation ============================
export function newGame() {
  const G = { v: 3, t: 0, credits: 60, rp: 0, earned: 0, systems: [], cur: 0,
    stock: {}, storeLv: 1, portLv: 1, bays: START_BAYS, rule: {}, fac: [], nextFac: 1,
    orders: [], orderT: 20, rulesV: 2, ordersDone: 0, res: {}, beacon: { stage: 0, have: 0 },
    made: {}, sold: {}, rate: 0, goal: 0, opt: {}, last: Date.now(), chartOffer: null, seenIntro: false, ev: [] };
  const sys = makeSystem(G, 0, 'yellow', 'none', 1234567);
  const home = sys.bodies.find(b => b.type === 'rock' && b.parent == null);
  home.ex = 1; home.up = 1; home.bl = 1; sys.home = home.id;
  G.systems.push(sys);
  return G;
}
export function makeSystem(G, si, star, quirk, seed) {
  const R = rng(seed), ST = STARS[star], Q = QUIRKS[quirk], pool = ST.pool;
  const names = [...NAMES].sort(() => R() - 0.5);
  const n = 5 + (R() < 0.5 ? 1 : 0) + (Q.extra || 0), types = [];
  for (let i = 0; i < n; i++) types.push(i === 0 ? pool[0] : pool[Math.floor(R() * pool.length)]);
  [...new Set(pool)].forEach((t, j) => { if (!types.includes(t)) types[Math.min(n - 1, 1 + j * 2)] = t; });
  if (star === 'yellow' && si === 0) { types[0] = 'rock'; types[1] = 'ice'; if (!types.includes('gas')) types[3] = 'gas'; }
  const spin = (Q.spin || 1) * ST.orbit, d = (Q.dist || 1) * (ST.tight || 1);
  const bodies = [];
  let rad = 95 * d, id = 0;
  for (let i = 0; i < n; i++) {
    const t = types[i];
    if (i > 0) rad += (50 + R() * 24) * (ST.wide || 1) * d + (t === 'gas' ? 10 : 0);
    const p = { id: id++, name: names.pop(), type: t, r: rad, w: 76.7 * rad ** -1.5 * spin * (R() < 0.15 ? -1 : 1), phase: R() * Math.PI * 2, ex: 0, up: 0, bl: 0, buf: 0 };
    bodies.push(p);
    const moons = (t === 'gas' ? 1 + (R() < 0.6 ? 1 : 0) : R() < 0.45 ? 1 : 0) + (Q.moons && R() < 0.8 ? Q.moons : 0);
    for (let m = 0; m < moons; m++) {
      const mt = t === 'gas' ? (R() < 0.7 ? 'moonIce' : 'moonRock') : t === 'rock' || t === 'molten' ? 'moonIce' : 'moonRock';
      bodies.push({ id: id++, name: p.name + ' ' + ['I', 'II', 'III', 'IV'][m], type: mt, parent: p.id, r: (t === 'gas' ? 30 : 22) + m * 11, w: (Math.PI * 2) / (14 + R() * 10) * (m % 2 ? -1 : 1) * Math.sqrt(spin), phase: R() * Math.PI * 2, ex: 0, up: 0, bl: 0, buf: 0 });
    }
  }
  // the Hub rides its own orbit close to the star, so every distance breathes
  const hr = 52 * d;
  return { id: si, seed, star, quirk, name: STAR_NAMES[Math.floor(R() * STAR_NAMES.length)], hub: { r: hr, w: 76.7 * hr ** -1.5 * spin * 0.8, phase: R() * 6.28 }, bodies, home: 0 };
}

// ============================ geometry ============================
export function pos(sys, b, t) {
  if (b.parent != null) { const p = sys.bodies[b.parent], [px, py] = pos(sys, p, t), a = b.phase + b.w * t; return [px + Math.cos(a) * b.r, py + Math.sin(a) * b.r * 0.92]; }
  const a = b.phase + b.w * t; return [Math.cos(a) * b.r, Math.sin(a) * b.r];
}
export const hubPos = (sys, t) => { const a = sys.hub.phase + sys.hub.w * t; return [Math.cos(a) * sys.hub.r, Math.sin(a) * sys.hub.r]; };
export const hubDist = (sys, b, t) => { const [x, y] = pos(sys, b, t), [hx, hy] = hubPos(sys, t); return Math.hypot(x - hx, y - hy); };
export const beamAngle = t => (t * (Math.PI * 2 / 40)) % (Math.PI * 2);
const norm = a => ((a % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI;

// ============================ derived numbers ============================
export const has = (G, r) => !!G.res[r];
export const speedMul = G => 1 + BEACON_BONUS * G.beacon.stage;
export const refDist = G => has(G, 'relay2') ? 230 : has(G, 'relay') ? 170 : REF_DIST;
export const cap = G => storeCap(G.storeLv);
export const bufCap = b => BUFFER * 2 ** (b.bl - 1);
export const crate = G => has(G, 'bulk') ? 2 : 1;
export const baysTotal = G => G.bays + (has(G, 'bays') ? 2 : 0) + (has(G, 'bays2') ? 3 : 0);
export function exRate(G, sys, b) {
  if (!b.ex) return 0;
  const drills = 1 + 0.25 * ['drills1', 'drills2', 'drills3'].filter(r => has(G, r)).length;
  return EXTRACT * EX_MUL ** (b.ex - 1) * drills * (QUIRKS[sys.quirk].ex || 1) * speedMul(G);
}
// why an uplink is cut right now, if it is
export function linkCut(G, sys, b, t) {
  const sh = has(G, 'shield') ? 0.5 : 1;
  if (QUIRKS[sys.quirk].flare) { const ph = (t + sys.seed % 97) % FLARE_EVERY; if (ph < FLARE_LEN * sh) return 'flare'; }
  if (STARS[sys.star].beam) {
    const [x, y] = pos(sys, b, t), [hx, hy] = hubPos(sys, t), th = beamAngle(t), w = 0.09 * sh;
    for (const a of [Math.atan2(y, x), Math.atan2(hy, hx)]) for (const s of [0, Math.PI]) if (Math.abs(norm(th + s - a)) < w) return 'beam';
  }
  return null;
}
export function upRate(G, sys, b, t) {
  if (!b.up) return 0;
  const d = hubDist(sys, b, t), ref = refDist(G);
  return UPLINK * UP_MUL ** (b.up - 1) * (1 + 0.15 * resLvl(G, 'tune')) * Math.min(2.5, ref / Math.max(ref * 0.4, d));
}
export const facRate = (G, f) => FAC_MUL ** (f.lvl - 1) * speedMul(G) * (1 + 0.15 * resLvl(G, 'overclock')) / RECIPES[f.id].time; // cycles per second
export const recipeOpen = (G, id) => !RECIPES[id].res || has(G, RECIPES[id].res);
export const facCount = (G, id) => G.fac.filter(f => f.id === id).length;
// raw goods you can actually mine somewhere
export const minable = G => new Set(G.systems.flatMap(s => s.bodies.map(b => BODY[b.type].res)));
// does anything you own want this item? then the port keeps a reserve of it
export function wanted(G, item) {
  if (G.fac.some(f => RECIPES[f.id].in[item])) return true;
  if (G.autoFeed && beaconNeed(G.beacon.stage).item === item) return true;
  return G.orders.some(o => o.item === item);
}
export function keepOf(G, item) {
  const r = G.rule[item] || 'auto';
  if (r === 'sell') return 0;
  if (r === 'keep') return Infinity;
  return cap(G) * STOCKPILE; // auto: stockpile, ship only the overflow
}
export const STOCKPILE = 0.9;
export const sellMul = G => 1 + 0.1 * resLvl(G, 'trade');
// sell straight from the Hub, right now
export function sellNow(G, item, n) {
  n = Math.min(Math.floor(n), Math.floor(G.stock[item] || 0)); if (n < 1) return 0;
  const v = n * ITEMS[item].value * sellMul(G);
  G.stock[item] -= n; G.credits += v; G.earned += v; G.sold[item] = (G.sold[item] || 0) + n; G.manual = (G.manual || 0) + v;
  return v;
}

// ============================ actions ============================
const pay = (G, c) => { if (G.credits < c) return false; G.credits -= c; return true; };
export const claimedIn = sys => sys.bodies.filter(b => b.ex).length;
export function claim(G, si, bid) { const sys = G.systems[si], b = sys.bodies[bid]; if (b.ex || !pay(G, claimCost(si, claimedIn(sys)))) return false; b.ex = 1; b.up = 1; b.bl = 1; b.buf = 0; G.ev.push({ k: 'claim' }); return true; }
export function upEx(G, si, bid) { const b = G.systems[si].bodies[bid]; if (!b.ex || !pay(G, exCost(si, b.ex))) return false; b.ex++; return true; }
export function upUp(G, si, bid) { const b = G.systems[si].bodies[bid]; if (!b.up || !pay(G, upCost(si, b.up))) return false; b.up++; return true; }
export function upBuf(G, si, bid) { const b = G.systems[si].bodies[bid]; if (!b.bl || !pay(G, bufCost(si, b.bl))) return false; b.bl++; return true; }
export function buildFac(G, id) { if (G.fac.length >= baysTotal(G) || !recipeOpen(G, id) || !pay(G, facCost(id, facCount(G, id)))) return false; G.fac.push({ uid: G.nextFac++, id, lvl: 1, prog: 0, busy: false, st: 'idle', on: true }); return true; }
export function upFac(G, uid) { const f = G.fac.find(x => x.uid === uid); if (!f || !pay(G, facUpCost(f.id, f.lvl))) return false; f.lvl++; return true; }
export function scrapFac(G, uid) { const f = G.fac.find(x => x.uid === uid); if (!f) return; G.credits += Math.round(facCost(f.id, Math.max(0, facCount(G, f.id) - 1)) * 0.4); G.fac = G.fac.filter(x => x !== f); }
export function toggleFac(G, uid) { const f = G.fac.find(x => x.uid === uid); if (f) f.on = !f.on; }
export function buyBay(G) { return pay(G, bayCost(G.bays)) && (G.bays++, true); }
export function upStore(G) { return pay(G, storeCost(G.storeLv)) && (G.storeLv++, true); }
export function upPort(G) { return pay(G, portCost(G.portLv)) && (G.portLv++, true); }
export const resLvl = (G, id) => +G.res[id] || 0;
export const studyCost = (G, id) => resCost(id, resLvl(G, id));
export const canStudy = (G, id) => (RESEARCH[id].rep || !G.res[id]) && !(RESEARCH[id].req || []).some(r => !G.res[r]);
export function study(G, id) {
  if (!canStudy(G, id) || G.rp < studyCost(G, id)) return false;
  G.rp -= studyCost(G, id); G.res[id] = RESEARCH[id].rep ? resLvl(G, id) + 1 : true; return true;
}

// ---------- charting: three offers, pick one ----------
export function chartOffers(G) {
  if (G.chartOffer) return G.chartOffer;
  const owned = minable(G), types = Object.keys(STARS), quirks = Object.keys(QUIRKS).filter(q => q !== 'none'), out = [];
  // at least one offer brings a resource you don't have yet
  const fresh = types.filter(t => STARS[t].pool.some(p => !owned.has(BODY[p].res)));
  for (let i = 0; i < 3; i++) {
    let star = i === 0 && fresh.length ? pick(fresh) : pick(types);
    if (out.some(o => o.star === star) && Math.random() < 0.7) star = pick(types);
    out.push({ star, quirk: Math.random() < 0.15 ? 'none' : pick(quirks), seed: Math.floor(Math.random() * 1e9) });
  }
  G.chartOffer = out; return out;
}
export function chart(G, i) {
  if (!has(G, 'charts')) return false;
  const o = (G.chartOffer || [])[i]; if (!o || !pay(G, chartCost(G.systems.length))) return false;
  const si = G.systems.length, sys = makeSystem(G, si, o.star, o.quirk, o.seed);
  // the first world of a new system comes claimed
  const first = sys.bodies.find(b => b.parent == null); first.ex = 1; first.up = 1; first.bl = 1; sys.home = first.id;
  G.systems.push(sys); G.chartOffer = null; G.ev.push({ k: 'chart', si });
  return true;
}

// ---------- orders ----------
function newOrder(G) {
  const mk = ITEM_ORDER.filter(k => (G.made[k] || 0) > 0.02);
  if (!mk.length) mk.push('ore');
  // lean towards the most valuable goods you are making
  mk.sort((a, b) => ITEMS[b].value - ITEMS[a].value);
  const item = Math.random() < 0.6 ? mk[Math.floor(Math.random() * Math.min(2, mk.length))] : pick(mk);
  const rate = Math.max(0.15, G.made[item] || 0.15), time = Math.round(rnd(...ORDER_TIME) / 30) * 30;
  const n = Math.max(10, Math.round(rate * time * rnd(0.35, 0.7) / 5) * 5);
  const pay = Math.round(n * ITEMS[item].value * rnd(2.6, 3.6) * (has(G, 'brokers') ? 1.25 : 1));
  const rp = 1 + Math.floor(Math.log10(n * ITEMS[item].value + 1) * 1.6);
  return { id: Math.floor(Math.random() * 1e9), who: pick(CLIENTS), item, n, have: 0, pay, rp, end: G.t + time, time };
}
export function deliverOrder(G, oid) {
  const o = G.orders.find(x => x.id === oid); if (!o) return false;
  const give = Math.min(o.n - o.have, Math.floor(G.stock[o.item] || 0)); if (give <= 0) return false;
  G.stock[o.item] -= give; o.have += give;
  if (o.have >= o.n) { G.credits += o.pay; G.earned += o.pay; G.rp += o.rp; G.ordersDone++; G.orders = G.orders.filter(x => x !== o); G.orderT = G.t + rnd(...ORDER_GAP) * 0.5; G.ev.push({ k: 'order', o }); }
  return true;
}
export function dropOrder(G, oid) { G.orders = G.orders.filter(x => x.id !== oid); G.orderT = G.t + rnd(...ORDER_GAP); }
export const orderSlots = G => ORDER_SLOTS + (has(G, 'brokers') ? 1 : 0);

// ---------- the Beacon ----------
export function feedBeacon(G) {
  const need = beaconNeed(G.beacon.stage), give = Math.min(need.n - G.beacon.have, Math.floor(G.stock[need.item] || 0));
  if (give <= 0) return false;
  G.stock[need.item] -= give; G.beacon.have += give;
  if (G.beacon.have >= need.n) { G.beacon.stage++; G.beacon.have = 0; G.rp += 4 + 2 * G.beacon.stage; G.ev.push({ k: 'beacon', stage: G.beacon.stage }); }
  return true;
}

// ============================ the clock ============================
export function step(G, dt) {
  G.t += dt;
  const C = cap(G), madeNow = {};
  const add = (k, n) => { G.stock[k] = (G.stock[k] || 0) + n; madeNow[k] = (madeNow[k] || 0) + n; };
  // worlds: extract into the buffer, uplink the buffer to the Hub
  for (const sys of G.systems) for (const b of sys.bodies) {
    if (!b.ex) continue;
    const item = BODY[b.type].res, bc = bufCap(b);
    b.buf = Math.min(bc, b.buf + exRate(G, sys, b) * dt);
    const cut = linkCut(G, sys, b, G.t); b.cut = cut;
    const room = Math.max(0, C - (G.stock[item] || 0)), send = cut ? 0 : Math.min(b.buf, upRate(G, sys, b, G.t) * dt, room);
    b.buf -= send; add(item, send);
    b.flow = (b.flow || 0) * Math.exp(-dt / 3) + send * (1 - Math.exp(-dt / 3)) / dt;
    b.st = cut ? 'cut' : b.buf >= bc * 0.9 ? (room <= 0 ? 'hubfull' : 'full') : 'run';
  }
  // factories: pull from the shared stock, push back into it
  for (const f of G.fac) {
    if (!f.on) { f.st = 'off'; continue; }
    const R = RECIPES[f.id]; let budget = dt * facRate(G, f);
    for (let guard = 0; guard < 100; guard++) {
      if (!f.busy) {
        if ((G.stock[R.out] || 0) >= C) { f.st = 'blocked'; break; }
        if (Object.entries(R.in).some(([k, n]) => (G.stock[k] || 0) < n)) { f.st = 'starved'; break; }
        for (const [k, n] of Object.entries(R.in)) G.stock[k] -= n;
        f.busy = true; f.prog = 0;
      }
      f.st = 'run';
      const need = 1 - f.prog;
      if (budget < need) { f.prog += budget; break; }
      budget -= need; f.prog = 1;
      if ((G.stock[R.out] || 0) >= C) { f.st = 'blocked'; break; }
      add(R.out, 1); f.busy = false; f.prog = 0;
    }
  }
  // the port: ships surplus, most valuable first
  let crates = (G.portCarry || 0) + portRate(G.portLv) * dt, income = 0;
  const per = crate(G);
  for (const k of [...ITEM_ORDER].sort((a, b) => ITEMS[b].value - ITEMS[a].value)) {
    if (crates < 1) break;
    const surplus = Math.floor((G.stock[k] || 0) - keepOf(G, k)); if (surplus < 1) continue;
    const c = Math.min(Math.floor(crates), Math.ceil(surplus / per)), n = Math.min(surplus, c * per);
    G.stock[k] -= n; crates -= c; income += n * ITEMS[k].value; G.sold[k] = (G.sold[k] || 0) + n;
  }
  income *= sellMul(G);
  G.portCarry = Math.min(crates, 2);
  G.portIdle = crates >= 1;
  G.credits += income; G.earned += income;
  const k = Math.min(1, dt / 10); G.rate = G.rate * (1 - k) + income / dt * k;
  for (const it of ITEM_ORDER) G.made[it] = (G.made[it] || 0) * (1 - dt / 120) + (madeNow[it] || 0) / dt * (dt / 120);
  // orders come and go
  G.orders = G.orders.filter(o => { if (G.t < o.end) return true; G.ev.push({ k: 'expire', o }); return false; });
  if (G.orders.length < orderSlots(G) && G.t >= G.orderT) { G.orders.push(newOrder(G)); G.orderT = G.t + rnd(...ORDER_GAP); G.ev.push({ k: 'newOrder' }); }
}
export function fastForward(G, seconds) {
  let left = seconds; const d = seconds > 1200 ? 2 : 1;
  while (left > 0) { const s = Math.min(d, left); step(G, s); left -= s; }
}
export function upgradeSave(G) {
  G.ev = []; G.opt ||= {}; G.rule ||= {};
  // the first Hub build cycled rules on a single tap; put everything back on Auto once
  if (!G.rulesV) { G.rule = {}; G.rulesV = 2; }
  return G;
}
