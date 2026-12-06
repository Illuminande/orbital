// Balance bot: buys the cheapest useful thing every few seconds. node tools/bot.mjs [hours]
import { ITEMS, BODY, RECIPES, RECIPE_ORDER, RESEARCH_ORDER, RESEARCH, claimCost, exCost, upCost, bufCost, facCost, facUpCost, bayCost, storeCost, portCost, chartCost, beaconNeed } from '../js/data.js';
import * as S from '../js/sim.js';
const HOURS = +process.argv[2] || 4;
const G = S.newGame(); G.autoFeed = true;
const marks = [5, 10, 20, 30, 60, 90, 120, 180, 240, 360, 480, 720, 1440].filter(m => m <= HOURS * 60);
const log = []; let mi = 0;
const once = (k, m) => { if (!log.includes(k)) { log.push(k); console.log(`  ${(G.t / 60).toFixed(1)}m ${m || k}`); } };
for (let t = 0; t < HOURS * 3600; t++) {
  S.step(G, 1);
  for (const e of G.ev) { if (e.k === 'beacon') once('beacon' + e.stage, `beacon stage ${e.stage}`); if (e.k === 'chart') once('chart' + e.si, `charted system ${e.si + 1} (${G.systems[e.si].star}/${G.systems[e.si].quirk})`); }
  G.ev = [];
  if (t % 3) continue;
  for (const o of [...G.orders]) S.deliverOrder(G, o.id);
  if (t % 30 === 0) for (const k in G.stock) if (!G.fac.some(f => RECIPES[f.id].in[k]) && !G.orders.some(o => o.item === k)) S.sellNow(G, k, G.stock[k] - S.cap(G) * 0.3);
  if ((G.stock[beaconNeed(G.beacon.stage).item] || 0) >= 1) S.feedBeacon(G);
  for (const r of RESEARCH_ORDER) if (S.canStudy(G, r) && G.rp >= S.studyCost(G, r)) { S.study(G, r); once(r, 'research ' + r); }
  if (S.has(G, 'charts') && G.credits >= chartCost(G.systems.length)) { const off = S.chartOffers(G); const i = off.findIndex(o => o.star !== 'yellow'); S.chart(G, Math.max(0, i)); }
  // candidate purchases
  for (let tries = 0; tries < 6; tries++) {
    const c = [];
    G.systems.forEach((sys, si) => sys.bodies.forEach(b => {
      if (!b.ex) c.push([claimCost(si, S.claimedIn(sys)) * (G.stock[BODY[b.type].res] > S.cap(G) * 0.9 ? 4 : 1), () => S.claim(G, si, b.id)]);
      else if (b.st === 'full' || b.st === 'hubfull') { if (b.st === 'full') c.push([upCost(si, b.up), () => S.upUp(G, si, b.id)]); if (b.bl < 4 && b.st === 'full') c.push([bufCost(si, b.bl) * 1.5, () => S.upBuf(G, si, b.id)]); }
      else c.push([exCost(si, b.ex), () => S.upEx(G, si, b.id)]);
    }));
    for (const id of RECIPE_ORDER) {
      if (!S.recipeOpen(G, id)) continue;
      const R = RECIPES[id], inputsOk = Object.keys(R.in).every(k => (G.made[k] || 0) > 0.3 * Object.keys(R.in).length) && G.fac.filter(f => f.id === id).every(f => f.st === 'run');
      const fs = G.fac.filter(f => f.id === id);
      if (inputsOk && G.fac.length < S.baysTotal(G)) c.push([facCost(id, fs.length) * (fs.length ? 1 : 0.2), () => S.buildFac(G, id)]);
      if (inputsOk && !fs.length && G.fac.length >= S.baysTotal(G)) c.push([bayCost(G.bays) * 0.3, () => S.buyBay(G)]);
      for (const f of fs) if (f.st === 'run') c.push([facUpCost(id, f.lvl) * 1.2, () => S.upFac(G, f.uid)]);
    }
    if (G.fac.length >= S.baysTotal(G)) c.push([bayCost(G.bays), () => S.buyBay(G)]);
    if (!G.portIdle) c.push([portCost(G.portLv) * 0.7, () => S.upPort(G)]);
    if (Object.values(G.stock).some(v => v >= S.cap(G) - 1)) c.push([storeCost(G.storeLv), () => S.upStore(G)]);
    c.sort((a, b) => a[0] - b[0]);
    const best = c.find(x => x[0] <= G.credits);
    if (!best || !best[1]()) break;
  }
  if (mi < marks.length && G.t >= marks[mi] * 60) {
    console.log(`${marks[mi]}m: credits ${Math.round(G.credits)} rate ${G.rate.toFixed(1)}/s earned ${Math.round(G.earned)} rp ${G.rp} sys ${G.systems.length} fac ${G.fac.map(f => f.id[0] + f.lvl).join('')} beacon ${G.beacon.stage} orders ${G.ordersDone} store ${G.storeLv} port ${G.portLv}`);
    mi++;
  }
}
console.log('fac', G.fac.map(f => f.id + f.lvl + ':' + f.st).join(' ')); console.log('made', Object.entries(G.made).map(([k, v]) => k + ':' + v.toFixed(1)).join(' ')); console.log('stock', Object.entries(G.stock).map(([k, v]) => k + ':' + Math.floor(v)).join(' '));
console.log('worlds', G.systems.map(s => s.bodies.filter(b => b.ex).map(b => BODY[b.type].res[0] + b.ex + '/' + b.up).join(',')).join(' | '));
