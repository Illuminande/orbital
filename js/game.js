import { ITEMS, ITEM_ORDER, BODY, RECIPES, RECIPE_ORDER, RESEARCH, RESEARCH_ORDER, STARS, QUIRKS, claimCost, exCost, upCost, bufCost, facCost, facUpCost, bayCost, storeCost, portRate, portCost, chartCost, beaconNeed, BEACON_BONUS, EX_MUL, UP_MUL, FAC_MUL } from './data.js';
import * as S from './sim.js';
import { draw, hit } from './render.js';

const VERSION = '2026-12-06 · v8';
const KEY = 'orbital-v3', OLD = ['orbital-v2', 'orbital-v1'];
const $ = s => document.querySelector(s);
let G, wiping = false;
const ui = { sel: null, panel: null, follow: false, frac: 0, allNames: false };
const cam = { x: 0, y: 0, z: 1, w: 0, h: 0, dpr: 1 };
const fmt = n => { n = +n || 0; const neg = n < 0; n = Math.abs(n); let s; if (n < 1000) s = n < 10 && n % 1 ? n.toFixed(1) : Math.floor(n).toString(); else { const u = ['K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx']; let i = -1; while (n >= 1000 && i < 6) { n /= 1000; i++; } s = (n < 10 ? n.toFixed(2) : n < 100 ? n.toFixed(1) : Math.floor(n)) + u[i]; } return (neg ? '-' : '') + s; };
const dur = s => { s = Math.max(0, Math.round(s)); return s < 60 ? s + 's' : s < 3600 ? Math.floor(s / 60) + 'm ' + String(s % 60).padStart(2, '0') + 's' : Math.floor(s / 3600) + 'h ' + Math.floor(s % 3600 / 60) + 'm'; };
const dot = k => `<i class="dt" style="background:${ITEMS[k].col}"></i>`;
const SYS = () => G.systems[G.cur];

// ============================ save ============================
// wipe the offline copy and fetch the newest version; the save lives in localStorage and is kept
async function forceUpdate() {
  save();
  try { const rs = navigator.serviceWorker ? await navigator.serviceWorker.getRegistrations() : []; for (const r of rs) await r.unregister(); } catch (e) {}
  try { for (const k of await caches.keys()) await caches.delete(k); } catch (e) {}
  location.replace(location.pathname + '?v=' + Date.now());
}

function load() {
  try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d && d.v === 3) G = S.upgradeSave(d); } catch (e) {}
  if (!G) { G = S.newGame(); G.wasOld = OLD.some(k => localStorage.getItem(k)); }
}
function save() { if (wiping) return; G.last = Date.now(); const ev = G.ev; G.ev = []; try { localStorage.setItem(KEY, JSON.stringify(G)); } catch (e) {} G.ev = ev; }

// ============================ feedback ============================
function toast(m, cls = '') { const box = $('#toasts'); while (box.children.length >= 3) box.firstChild.remove(); const t = document.createElement('div'); t.className = 'toast ' + cls; t.innerHTML = m; box.appendChild(t); setTimeout(() => t.remove(), 2700); }
const buzz = p => { if (G.opt.vibrate === false) return; try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
function modal(html) { const m = $('#modal'); m.innerHTML = `<div class="back" data-a="close"></div><div class="card">${html}</div>`; m.hidden = false; }
function close() { $('#modal').hidden = true; $('#modal').innerHTML = ''; }

// ============================ goals ============================
const claimed = () => G.systems.reduce((n, s) => n + S.claimedIn(s), 0);
const GOALS = [
  { t: 'Tap <b>{home}</b> and upgrade its <b>Extractor</b>.', ok: () => SYS0().bodies[SYS0().home].ex >= 2 },
  { t: 'Your ore piles up in the <b>Hub</b>. Open it, tap Ore and <b>sell</b> some.', ok: () => (G.manual || 0) > 0 || G.earned > 200 },
  { t: 'Tap a dim world and <b>claim</b> it. Everything you mine uplinks to the <b>Hub</b>.', ok: () => claimed() >= 2 },
  { t: 'Open the <b>Hub</b> and build a <b>Smelter</b>: 2 ore → 1 alloy, worth 2.5× as much.', ok: () => G.fac.some(f => f.id === 'smelter') },
  { t: 'Clients post <b>Orders</b>. Fill one for credits and research ◆.', ok: () => G.ordersDone >= 1 },
  { t: 'Spend ◆ in <b>Research</b>: unlock the Refinery.', ok: () => S.has(G, 'refinery') },
  { t: 'Feed the <b>Beacon</b> (top right). Every stage speeds up everything forever.', ok: () => G.beacon.stage >= 1 },
  { t: 'Uplinks are weaker far from the Hub. Find a world whose buffer is <b>red</b> and upgrade its <b>Uplink</b>.', ok: () => G.systems.some(s => s.bodies.some(b => b.up >= 2)) },
  { t: 'Research <b>Star Charts</b> and chart a second star from the <b>Stars</b> tab.', ok: () => G.systems.length >= 2 },
  { t: 'Research the Assembler and make <b>cores</b>.', ok: () => (G.made.core || 0) > 0.01 },
  { t: 'Reach <b>Beacon stage 5</b>.', ok: () => G.beacon.stage >= 5 },
];
const SYS0 = () => G.systems[0];
function goalText() {
  if (G.goal < GOALS.length) return GOALS[G.goal].t.replaceAll('{home}', SYS0().bodies[SYS0().home].name);
  const n = beaconNeed(G.beacon.stage); return `Beacon stage ${G.beacon.stage + 1}: needs <b>${fmt(n.n - G.beacon.have)} ${ITEMS[n.item].name.toLowerCase()}</b>.`;
}
function checkGoal() { let moved = false; while (G.goal < GOALS.length && GOALS[G.goal].ok()) { G.goal++; moved = true; } if (moved) { const el = $('#goal'); el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); buzz(15); } }

// ============================ HUD ============================
function renderHud() {
  const n = beaconNeed(G.beacon.stage);
  $('#hud').innerHTML = `<div class="cr"><small>Credits</small><b>${fmt(G.credits)}</b><em>+${fmt(G.rate)}/s</em></div>
    <div class="rp"><small>Research</small><b>◆ ${fmt(G.rp)}</b></div>
    <button class="ring" data-a="panel" data-v="beacon"><small>Beacon · stage ${G.beacon.stage}</small><b>+${Math.round(BEACON_BONUS * 100 * G.beacon.stage)}% <span>speed</span></b><div class="bar"><i style="width:${G.beacon.have / n.n * 100}%;background:${ITEMS[n.item].col}"></i></div></button>`;
  $('#goal').innerHTML = `<small>${G.goal < GOALS.length ? 'NEXT' : 'BEACON'}</small><span>${goalText()}</span>`;
}

// ============================ panels ============================
const TABS = [['hub', 'Hub'], ['orders', 'Orders'], ['research', 'Research'], ['stars', 'Stars']];
function tabsHTML() {
  const ready = G.orders.filter(o => (G.stock[o.item] || 0) >= 1).length, studyable = RESEARCH_ORDER.filter(r => S.canStudy(G, r) && G.rp >= S.studyCost(G, r)).length;
  const badge = { orders: ready, research: studyable };
  return `<nav class="tabs">${TABS.map(([k, n]) => `<button class="${ui.panel === k ? 'on' : ''}" data-a="panel" data-v="${k}">${n}${badge[k] ? `<i>${badge[k]}</i>` : ''}</button>`).join('')}<button data-a="options" aria-label="Options">⚙</button></nav>`;
}
function panelHTML() {
  if (ui.sel != null && ui.sel !== 'hub') return worldHTML();
  switch (ui.panel) {
    case 'hub': return hubHTML();
    case 'orders': return ordersHTML();
    case 'research': return researchHTML();
    case 'stars': return starsHTML();
    case 'beacon': return beaconHTML();
  }
  return `<p class="hint">Tap a world to claim or upgrade it. Tap the <b>Hub</b> to build factories. Drag to pan, pinch to zoom.</p>`;
}
const head = (title, sub, dotStyle) => `<div class="sh-h">${dotStyle ? `<div class="dot" style="${dotStyle}"></div>` : ''}<div><h2>${title}</h2><p>${sub}</p></div><button class="x" data-a="desel">✕</button></div>`;
const stTag = st => ({ run: '<span class="st run">RUNNING</span>', full: '<span class="st blocked">BUFFER FULL</span>', hubfull: '<span class="st blocked">HUB FULL</span>', cut: '<span class="st off">UPLINK CUT</span>', blocked: '<span class="st blocked">OUTPUT FULL</span>', starved: '<span class="st starved">NEEDS INPUT</span>', off: '<span class="st off">PAUSED</span>' })[st] || '';

function worldHTML() {
  const sys = SYS(), si = G.cur, b = sys.bodies[ui.sel], B = BODY[b.type], item = B.res, d = Math.round(S.hubDist(sys, b, G.t));
  const sub = `${B.name} · ${dot(item)} ${ITEMS[item].name} · ${d} from the Hub`;
  let h = head(b.name, sub, `background:radial-gradient(circle at 35% 35%,${B.col},${B.col2})`);
  if (!b.ex) {
    const c = claimCost(si, S.claimedIn(sys));
    return h + `<p class="hint">Unclaimed. Claim it to mine ${ITEMS[item].name.toLowerCase()} and uplink it to the Hub.</p>
      <div class="kv"><span>Uplink here right now</span><b>${fmt(S.upRate(G, sys, { ...b, up: 1 }, G.t))}/s at level 1</b></div>
      <button class="btn solid wide" data-a="claim" ${G.credits >= c ? '' : 'disabled'}>Claim ${b.name} · ${fmt(c)}</button>`;
  }
  const ex = S.exRate(G, sys, b), up = S.upRate(G, sys, b, G.t), bc = S.bufCap(b);
  h += `<div class="flow"><div><small>Mining</small><b>${fmt(ex)}/s</b></div><div class="arr ${up < ex ? 'bad' : ''}">${b.cut ? '✕' : '→'}</div><div><small>Uplink now</small><b class="${b.cut ? 'red' : up < ex ? 'amber' : ''}">${b.cut ? (b.cut === 'flare' ? 'FLARE' : 'BEAM') : fmt(up) + '/s'}</b></div><div class="arr">→</div><div><small>Hub</small><b>${fmt(G.stock[item] || 0)}</b></div></div>
    <div class="pbar"><i style="width:${b.buf / bc * 100}%;background:${b.buf / bc > 0.9 ? 'var(--red)' : ITEMS[item].col}"></i></div>
    <p class="hint small">${stTag(b.st)} Buffer ${fmt(b.buf)}/${fmt(bc)}. ${b.st === 'full' ? 'The uplink can\'t keep up: upgrade it, or wait for the orbit to bring this world closer.' : b.st === 'hubfull' ? 'The Hub has no room for more: upgrade Hub storage or the port.' : b.cut ? 'The uplink is cut for a moment. The buffer holds what is mined meanwhile.' : 'Distance to the Hub changes as both orbit, and so does the uplink.'}</p>`;
  const row = (name, lvl, now, next, cost, a, note) => `<div class="row"><div><h3>${name}<small>LV ${lvl}</small></h3><p>${now} → <b>${next}</b>${note ? ' · ' + note : ''}</p></div><button class="btn go" data-a="${a}" ${G.credits >= cost ? '' : 'disabled'}>▲ ${fmt(cost)}</button></div>`;
  h += `<div class="lbl">Upgrades</div>`;
  h += row('Extractor', b.ex, fmt(ex) + '/s', fmt(ex * EX_MUL) + '/s', exCost(si, b.ex), 'upEx');
  h += row('Uplink', b.up, fmt(up) + '/s now', fmt(up * UP_MUL) + '/s', upCost(si, b.up), 'upUp', (([lo, hi]) => `ranges ${fmt(lo)}–${fmt(hi)}/s over the orbit`)(upRange(sys, b)));
  h += row('Buffer', b.bl, fmt(bc), fmt(bc * 2), bufCost(si, b.bl), 'upBuf', 'rides out far orbits and flares');
  return h;
}
// sample a full orbit to show the uplink's range
function upRange(sys, b) { let lo = Infinity, hi = 0; for (let k = 0; k < 48; k++) { const v = S.upRate(G, sys, b, G.t + k * 2 * Math.PI / Math.abs(sys.hub.w) / 48); lo = Math.min(lo, v); hi = Math.max(hi, v); } return [lo, hi]; }

function hubHTML() {
  const C = S.cap(G);
  let h = head('The Hub', `Every world uplinks here. Every factory draws from here. The port sells what's left.`, 'background:radial-gradient(circle,#0a1622 40%,#6fd6ff 45%,#0a1622 60%)');
  const items = ITEM_ORDER.filter(k => (G.stock[k] || 0) >= 1 || G.made[k] > 0.01);
  h += `<div class="lbl">Stock · ${fmt(C)} each</div>`;
  h += items.length ? `<div class="stock">${items.map(k => { const v = G.stock[k] || 0, r = G.rule[k] || 'auto'; return `<button class="si" data-a="item" data-v="${k}"><span>${dot(k)}${ITEMS[k].name}<em class="ru ${r}">${r === 'auto' ? 'AUTO' : r === 'sell' ? 'SELL' : 'KEEP'}</em></span><b>${fmt(v)}</b><div class="pbar thin"><i style="width:${Math.min(100, v / C * 100)}%;background:${v >= C - 1 ? 'var(--red)' : ITEMS[k].col}"></i></div></button>`; }).join('')}</div>
    <p class="hint small">The Hub stockpiles everything. On <b>Auto</b> the port only ships what goes over ${Math.round(S.STOCKPILE * 100)}% of storage. Tap an item to sell it now or change its rule.</p>${Object.values(G.rule).some(r => r !== 'auto') ? `<button class="add" data-a="allAuto">SET EVERY ITEM BACK TO AUTO</button>` : ''}` : '<p class="hint">Empty. Claim and upgrade worlds to fill it.</p>';
  h += `<div class="lbl">Hub</div>
    <div class="row"><div><h3>Storage<small>LV ${G.storeLv}</small></h3><p>${fmt(C)} of each item → <b>${fmt(S.cap({ ...G, storeLv: G.storeLv + 1 }))}</b></p></div><button class="btn go" data-a="upStore" ${G.credits >= storeCost(G.storeLv) ? '' : 'disabled'}>▲ ${fmt(storeCost(G.storeLv))}</button></div>
    <div class="row"><div><h3>Port<small>LV ${G.portLv}</small></h3><p>${fmt(portRate(G.portLv))} crates/s → <b>${fmt(portRate(G.portLv + 1))}</b>${S.crate(G) > 1 ? ` · ${S.crate(G)} items a crate` : ''} · ${G.portIdle ? 'has spare room' : '<span class="amber">running flat out</span>'}</p></div><button class="btn go" data-a="upPort" ${G.credits >= portCost(G.portLv) ? '' : 'disabled'}>▲ ${fmt(portCost(G.portLv))}</button></div>`;
  h += `<div class="lbl">Factories · ${G.fac.length}/${S.baysTotal(G)} bays</div>`;
  for (const f of G.fac) {
    const R = RECIPES[f.id], c = facUpCost(f.id, f.lvl), rate = S.facRate(G, f);
    h += `<div class="row fac"><div class="ic" style="background:${ITEMS[R.out].col}">${R.short}</div><div><h3>${R.name}<small>LV ${f.lvl}</small>${stTag(f.st)}</h3><p>${Object.entries(R.in).map(([k, n]) => `${n} ${dot(k)}`).join(' + ')} → ${dot(R.out)} · ${fmt(rate)}/s</p></div>
      <div class="acts"><button class="btn go" data-a="upFac" data-v="${f.uid}" ${G.credits >= c ? '' : 'disabled'}>▲ ${fmt(c)}</button><button class="btn x" data-a="facMenu" data-v="${f.uid}">⋯</button></div></div>`;
  }
  if (G.fac.length < S.baysTotal(G)) {
    if (!ui.buildOpen) h += `<button class="add" data-a="buildOpen">+ BUILD A FACTORY</button>`;
    else for (const id of RECIPE_ORDER) {
      const R = RECIPES[id], open = S.recipeOpen(G, id), c = facCost(id, S.facCount(G, id));
      h += `<div class="row fac ${open ? '' : 'lk'}"><div class="ic" style="background:${ITEMS[R.out].col}">${R.short}</div><div><h3>${R.name}</h3><p>${Object.entries(R.in).map(([k, n]) => `${n} ${dot(k)}${ITEMS[k].name.toLowerCase()}`).join(' + ')} → ${dot(R.out)}${ITEMS[R.out].name.toLowerCase()}</p>${open ? '' : `<div class="lock">Research ${RESEARCH[R.res].name}</div>`}</div>
        <button class="btn solid" data-a="buildFac" data-v="${id}" ${open && G.credits >= c ? '' : 'disabled'}>${fmt(c)}</button></div>`;
    }
  } else h += `<button class="add" data-a="buyBay" ${G.credits >= bayCost(G.bays) ? '' : 'disabled'}>+ NEW FACTORY BAY · ${fmt(bayCost(G.bays))}</button>`;
  return h;
}
const RULES = [['auto', 'Auto', `Stockpile. The port ships only what goes over ${Math.round(S.STOCKPILE * 100)}% of storage.`], ['sell', 'Always sell', 'The port ships it as fast as it can.'], ['keep', 'Never sell', 'Keep everything. When storage is full, worlds and factories making it stop.']];
function itemModal(k) {
  const have = Math.floor(G.stock[k] || 0), val = ITEMS[k].value * S.sellMul(G), r = G.rule[k] || 'auto';
  const users = G.fac.filter(f => RECIPES[f.id].in[k]).length, ord = G.orders.filter(o => o.item === k).length, bc = beaconNeed(G.beacon.stage).item === k;
  modal(`<h2>${dot(k)} ${ITEMS[k].name.toUpperCase()}</h2>
    <div class="kv"><span>In the Hub</span><b>${fmt(have)} / ${fmt(S.cap(G))}</b></div><div class="kv"><span>Price each</span><b>${fmt(val)}</b></div><div class="kv"><span>Worth now</span><b style="color:var(--gold)">${fmt(have * val)}</b></div>
    ${users || ord || bc ? `<p class="hint small" style="margin-top:8px">Wanted by ${[users ? `${users} factor${users > 1 ? 'ies' : 'y'}` : '', ord ? `${ord} order${ord > 1 ? 's' : ''}` : '', bc ? 'the Beacon' : ''].filter(Boolean).join(', ')}. Selling it all may starve them.</p>` : ''}
    <div class="lbl">Sell now</div><div class="optbtns three"><button class="btn gold" data-a="sell" data-v="${k}:0.25" ${have >= 4 ? '' : 'disabled'}>¼ · ${fmt(Math.floor(have * 0.25) * val)}</button><button class="btn gold" data-a="sell" data-v="${k}:0.5" ${have >= 2 ? '' : 'disabled'}>½ · ${fmt(Math.floor(have * 0.5) * val)}</button><button class="btn gold solid" data-a="sell" data-v="${k}:all" ${have >= 1 ? '' : 'disabled'}>All · ${fmt(have * val)}</button></div>
    <div class="lbl">Port rule</div>${RULES.map(([id, n, d]) => `<button class="rulebtn ${r === id ? 'on' : ''}" data-a="rule" data-v="${k}:${id}"><b>${n}</b><small>${d}</small></button>`).join('')}
    <button class="btn wide" data-a="close" style="margin-top:10px">Done</button>`);
}
function ordersHTML() {
  let h = head('Orders', `Clients pay about 3× the port price, plus research ◆. Deliver from Hub stock, a bit at a time if you like.`);
  if (!G.orders.length) h += `<p class="hint">No orders right now. A new one arrives in ${dur(G.orderT - G.t)}.</p>`;
  for (const o of G.orders) {
    const have = Math.floor(G.stock[o.item] || 0), left = o.end - G.t;
    h += `<div class="order"><div class="oh"><b>${o.who}</b><span class="${left < 60 ? 'red' : ''}">${dur(left)}</span></div>
      <div class="ob">${dot(o.item)}<span><b>${fmt(o.n)} ${ITEMS[o.item].name.toLowerCase()}</b><small>${fmt(o.have)}/${fmt(o.n)} delivered · Hub has ${fmt(have)}</small></span><em>+${fmt(o.pay)}<br>+${o.rp} ◆</em></div>
      <div class="pbar"><i style="width:${o.have / o.n * 100}%;background:${ITEMS[o.item].col}"></i></div>
      <div class="acts"><button class="btn solid" data-a="deliver" data-v="${o.id}" ${have >= 1 ? '' : 'disabled'}>Deliver ${fmt(Math.min(have, o.n - o.have))}</button><button class="btn x" data-a="dropOrder" data-v="${o.id}">Decline</button></div></div>`;
  }
  if (G.orders.length && G.orders.length < S.orderSlots(G)) h += `<p class="hint small">Next order in ${dur(G.orderT - G.t)}.</p>`;
  return h;
}
function researchHTML() {
  let h = head(`Research · ◆ ${fmt(G.rp)}`, 'Earn ◆ from orders and Beacon stages.');
  const open = RESEARCH_ORDER.filter(r => S.canStudy(G, r)), locked = RESEARCH_ORDER.filter(r => !S.canStudy(G, r) && !G.res[r]), done = RESEARCH_ORDER.filter(r => G.res[r] && !RESEARCH[r].rep);
  for (const r of open) { const R = RESEARCH[r], c = S.studyCost(G, r), l = S.resLvl(G, r);
    h += `<div class="row"><div><h3>${R.name}${R.rep ? `<small>LV ${l}</small>` : ''}</h3><p>${R.text}</p></div><button class="btn gold" data-a="study" data-v="${r}" ${G.rp >= c ? '' : 'disabled'}>◆ ${fmt(c)}</button></div>`; }
  if (locked.length) h += `<div class="lbl">Later</div>` + locked.map(r => `<div class="row lk"><div><h3>${RESEARCH[r].name}</h3><p>${RESEARCH[r].text}</p><div class="lock">Needs ${RESEARCH[r].req.filter(q => !G.res[q]).map(q => RESEARCH[q].name).join(' + ')}</div></div><span class="lock">◆ ${RESEARCH[r].cost}</span></div>`).join('');
  if (done.length) h += `<div class="lbl">Done</div><p class="hint small">${done.map(r => RESEARCH[r].name).join(' · ')}</p>`;
  return h;
}
function starsHTML() {
  let h = head('Stars', 'Every system uplinks to the same Hub stock. Tap one to view it.');
  h += G.systems.map((s, i) => { const ST = STARS[s.star]; return `<button class="sysrow ${i === G.cur ? 'on' : ''}" data-a="view" data-v="${i}"><i style="--c:${ST.col}"></i><span><b>${s.name}</b><small>${ST.name} · ${QUIRKS[s.quirk].name} · ${S.claimedIn(s)}/${s.bodies.length} worlds</small></span><em>${[...new Set(s.bodies.map(b => BODY[b.type].res))].map(dot).join('')}</em></button>`; }).join('');
  h += `<div class="lbl">Chart a new star</div>`;
  if (!S.has(G, 'charts')) return h + `<p class="hint">Research <b>Star Charts</b> first.</p>`;
  const c = chartCost(G.systems.length), owned = S.minable(G);
  h += `<p class="hint small">Pick one of three. Costs ${fmt(c)}. You arrive with one world claimed. A new set of three appears after each chart.</p>`;
  h += S.chartOffers(G).map((o, i) => { const ST = STARS[o.star], Q = QUIRKS[o.quirk], res = [...new Set(ST.pool.map(p => BODY[p].res))];
    return `<div class="offer"><i style="--c:${ST.col}"></i><div><b>${ST.name}</b><small>${ST.text}</small><p><span class="qk">${Q.name}</span> ${Q.text}</p><p>${res.map(r => `${dot(r)}${ITEMS[r].name}${owned.has(r) ? '' : ' <span class="new">NEW</span>'}`).join(' ')}</p></div><button class="btn solid" data-a="chart" data-v="${i}" ${G.credits >= c ? '' : 'disabled'}>${fmt(c)}</button></div>`; }).join('');
  return h;
}
function beaconHTML() {
  const n = beaconNeed(G.beacon.stage), have = Math.floor(G.stock[n.item] || 0);
  return head(`The Beacon · stage ${G.beacon.stage}`, `A signal fire for the whole region. Every stage: +${BEACON_BONUS * 100}% to every extractor and factory, and ◆. It never ends.`) +
    `<div class="need"><span>Stage ${G.beacon.stage + 1} needs ${dot(n.item)} ${ITEMS[n.item].name}</span><b>${fmt(G.beacon.have)}/${fmt(n.n)}</b></div>
    <div class="pbar"><i style="width:${G.beacon.have / n.n * 100}%;background:${ITEMS[n.item].col}"></i></div>
    <div class="kv"><span>Hub has</span><b>${fmt(have)}</b></div><div class="kv"><span>Current bonus</span><b>+${Math.round(BEACON_BONUS * 100 * G.beacon.stage)}%</b></div>
    <div class="kv"><span>Auto-feed from the Hub</span><b><button class="tog ${G.autoFeed ? 'on' : ''}" data-a="autoFeed"><i></i></button></b></div>
    <button class="btn solid wide" data-a="feed" ${have >= 1 ? '' : 'disabled'} style="margin-top:10px">Feed ${fmt(Math.min(have, n.n - G.beacon.have))} ${ITEMS[n.item].name.toLowerCase()}</button>`;
}
function renderSheet(force) {
  const el = $('#sheet'), h = `<div class="pane">${panelHTML()}</div>` + tabsHTML();
  if (!force && el._h === h) return; el._h = h;
  const pane = el.querySelector('.pane'), st = pane ? pane.scrollTop : 0;
  el.innerHTML = h; el.classList.toggle('mini', ui.sel == null && !ui.panel);
  const np = el.querySelector('.pane'); if (np) np.scrollTop = st;
}

// ============================ actions ============================
const did = (ok, msg) => { if (ok) { buzz(10); if (msg) toast(msg); } renderSheet(true); renderHud(); save(); };
const A = {
  close: () => close(),
  panel: v => { ui.panel = ui.panel === v && ui.sel == null ? null : v; ui.sel = v === 'hub' ? 'hub' : null; ui.buildOpen = false; ui.follow = v === 'hub'; renderSheet(true); },
  desel: () => { ui.sel = null; ui.panel = null; ui.follow = false; renderSheet(true); },
  claim: () => did(S.claim(G, G.cur, ui.sel), 'WORLD CLAIMED'),
  upEx: () => did(S.upEx(G, G.cur, ui.sel)),
  upUp: () => did(S.upUp(G, G.cur, ui.sel)),
  upBuf: () => did(S.upBuf(G, G.cur, ui.sel)),
  upStore: () => did(S.upStore(G)),
  upPort: () => did(S.upPort(G)),
  buildOpen: () => { ui.buildOpen = true; renderSheet(true); },
  buildFac: id => { ui.buildOpen = false; did(S.buildFac(G, id), `${RECIPES[id].name.toUpperCase()} ONLINE`); },
  upFac: uid => did(S.upFac(G, +uid)),
  buyBay: () => did(S.buyBay(G), 'NEW BAY'),
  facMenu: uid => { const f = G.fac.find(x => x.uid === +uid); if (!f) return; modal(`<h2>${RECIPES[f.id].name.toUpperCase()} · LV ${f.lvl}</h2><p>Pause it to stop it eating inputs, or scrap it to free the bay (40% of the build cost back).</p>
      <button class="btn wide" data-a="toggleFac" data-v="${uid}" style="margin-bottom:8px">${f.on ? 'Pause' : 'Resume'}</button><button class="btn danger wide" data-a="scrapFac" data-v="${uid}" style="margin-bottom:8px">Scrap</button><button class="btn wide" data-a="close">Cancel</button>`); },
  toggleFac: uid => { S.toggleFac(G, +uid); close(); did(true); },
  scrapFac: uid => { S.scrapFac(G, +uid); close(); did(true); },
  rule: v => { const [k, r] = v.split(':'); G.rule[k] = r; save(); itemModal(k); renderSheet(true); },
  item: k => itemModal(k),
  forceUpdate: () => { toast('UPDATING…'); forceUpdate(); },
  allAuto: () => { G.rule = {}; save(); toast('EVERY ITEM ON AUTO'); renderSheet(true); },
  sell: v => { const [k, f] = v.split(':'), have = Math.floor(G.stock[k] || 0), n = f === 'all' ? have : Math.floor(have * +f); const got = S.sellNow(G, k, n); if (got) { buzz(12); toast(`SOLD ${fmt(n)} ${ITEMS[k].name.toUpperCase()} · +${fmt(got)}`, 'gold'); } save(); renderHud(); renderSheet(true); itemModal(k); },
  deliver: id => did(S.deliverOrder(G, +id)),
  dropOrder: id => did((S.dropOrder(G, +id), true)),
  study: r => did(S.study(G, r), `${RESEARCH[r].name.toUpperCase()} RESEARCHED`),
  view: i => { G.cur = +i; ui.sel = null; ui.follow = false; fitCam(); renderSheet(true); },
  chart: i => { if (S.chart(G, +i)) { G.cur = G.systems.length - 1; ui.panel = null; ui.sel = null; fitCam(); buzz([20, 40, 20]); toast(`CHARTED ${SYS().name.toUpperCase()}`, 'gold'); } did(true); },
  feed: () => did(S.feedBeacon(G)),
  autoFeed: () => { G.autoFeed = !G.autoFeed; renderSheet(true); },
  options: () => optionsModal(),
  opt: k => { G.opt[k] = !optOn(k); ui.allNames = optOn('names'); save(); optionsModal(); },
  exportSave: () => { save(); const code = btoa(unescape(encodeURIComponent(localStorage.getItem(KEY) || ''))); modal(`<h2>EXPORT SAVE</h2><p>Copy this code somewhere safe. Import it on any device to continue.</p><textarea class="code" readonly>${code}</textarea><button class="btn solid wide" data-a="copySave">Copy</button><button class="btn wide" data-a="options" style="margin-top:8px">Back</button>`); },
  copySave: () => { const t = $('.code'); t.select(); (navigator.clipboard ? navigator.clipboard.writeText(t.value) : Promise.reject()).then(() => toast('SAVE COPIED'), () => { document.execCommand('copy'); toast('SAVE COPIED'); }); },
  importSave: () => modal(`<h2>IMPORT SAVE</h2><p>Paste a save code. This replaces your current game.</p><textarea class="code" id="imp" placeholder="Paste code here"></textarea><button class="btn solid wide" data-a="doImport">Load it</button><button class="btn wide" data-a="options" style="margin-top:8px">Back</button>`),
  doImport: () => { try { const txt = decodeURIComponent(escape(atob($('#imp').value.trim()))), d = JSON.parse(txt); if (d.v !== 3 || !d.systems) throw 0; wiping = true; localStorage.setItem(KEY, txt); location.reload(); } catch (e) { toast('That code is not a valid save'); } },
  reset: () => modal(`<h2>RESET ALL PROGRESS?</h2><p>Every star, factory, credit and research is deleted. <b style="color:#ff8080">This cannot be undone.</b></p><button class="btn danger wide" data-a="resetYes" style="margin-bottom:8px">Yes, delete everything</button><button class="btn wide" data-a="options">Keep my empire</button>`),
  resetYes: () => { wiping = true; localStorage.removeItem(KEY); location.reload(); },
};
const OPTS = [['vibrate', 'Vibration', 'Buzz on builds and orders.', true], ['names', 'Always show world names', 'Label every world, even zoomed out.', false]];
const optOn = k => G.opt[k] ?? OPTS.find(x => x[0] === k)[3];
function optionsModal() {
  modal(`<h2>OPTIONS</h2>${OPTS.map(([k, n, d]) => `<div class="opt" data-a="opt" data-v="${k}"><div><h3>${n}</h3><p>${d}</p></div><span class="tog ${optOn(k) ? 'on' : ''}"><i></i></span></div>`).join('')}
    <div class="lbl">Save</div><div class="kv"><span>Played</span><b>${dur(G.t)}</b></div><div class="kv"><span>Earned in total</span><b>${fmt(G.earned)}</b></div>
    <div class="optbtns"><button class="btn" data-a="exportSave">Export save</button><button class="btn" data-a="importSave">Import save</button></div>
    <div class="lbl">Updates</div><div class="kv"><span>Version</span><b>${VERSION}</b></div><button class="btn go wide" data-a="forceUpdate" style="margin-top:8px">Force update</button><p class="hint small">Downloads the newest version. Your progress is kept.</p>
    <div class="lbl">Danger</div><button class="btn danger wide" data-a="reset">Reset all progress</button><button class="btn solid wide" data-a="close" style="margin-top:10px">Done</button>`);
}
function tapWorld(id) {
  if (id === 'hub') { A.panel('hub'); return; }
  ui.sel = id; ui.panel = null; ui.buildOpen = false; ui.follow = id != null; renderSheet(true);
}
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; A[b.dataset.a] && A[b.dataset.a](b.dataset.v); });

// ============================ camera & touch ============================
const cv = $('#map');
function resize() { cam.dpr = Math.min(2, devicePixelRatio || 1); cam.w = innerWidth; cam.h = innerHeight; cv.width = cam.w * cam.dpr; cv.height = cam.h * cam.dpr; }
function fitCam() {
  const sys = SYS(), R = Math.max(...sys.bodies.filter(b => b.parent == null).map(b => b.r)) + 30, top = 110, bot = cam.h * 0.6;
  cam.z = Math.min(cam.w / 2 / R, (bot - top) / 2 / R) * 1.05; cam.x = 0; cam.y = (cam.h / 2 - (top + bot) / 2) / cam.z;
}
const ptrs = new Map(); let drag = null, pinch = null;
cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (ptrs.size === 1) drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, moved: 0 }; else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: cam.z }; drag = null; } });
cv.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && ptrs.size === 2) { const [a, b] = [...ptrs.values()]; cam.z = Math.max(0.2, Math.min(4, pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d)); return; }
  if (drag) { const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved = Math.max(drag.moved, Math.hypot(dx, dy)); if (drag.moved > 8) { ui.follow = false; cam.x = drag.cx - dx / cam.z; cam.y = drag.cy - dy / cam.z; } }
});
cv.addEventListener('pointerup', e => { if (drag && drag.moved < 8 && ptrs.size === 1) tapWorld(hit(G, SYS(), cam, e.clientX, e.clientY)); ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; if (!ptrs.size) drag = null; });
cv.addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); drag = null; pinch = null; });
cv.addEventListener('wheel', e => { cam.z = Math.max(0.2, Math.min(4, cam.z * (e.deltaY < 0 ? 1.12 : 0.89))); e.preventDefault(); }, { passive: false });

// ============================ events ============================
function drain() {
  while (G.ev.length) {
    const e = G.ev.shift();
    if (e.k === 'order') { toast(`ORDER FILLED · +${fmt(e.o.pay)} · +${e.o.rp} ◆`, 'gold'); buzz([20, 30, 20]); }
    else if (e.k === 'newOrder') toast('NEW ORDER');
    else if (e.k === 'expire') toast(`ORDER EXPIRED · ${e.o.who}`);
    else if (e.k === 'beacon') { toast(`BEACON STAGE ${e.stage} · +${BEACON_BONUS * 100}% SPEED`, 'gold'); buzz([30, 50, 30]); }
  }
}

// ============================ loop ============================
const STEP = 0.2;
let last = performance.now(), acc = 0, uiT = 0, saveT = 0;
function frame(now) {
  const raw = Math.min(1, (now - last) / 1000), dt = Math.min(0.25, raw); last = now;
  acc += raw; let n = 0;
  while (acc >= STEP && n++ < 20) { S.step(G, STEP); acc -= STEP; if (G.autoFeed) S.feedBeacon(G); }
  ui.frac = acc;
  drain();
  const sys = SYS();
  if (ui.follow && ui.sel != null && !drag) {
    const [bx, by] = ui.sel === 'hub' ? S.hubPos(sys, G.t + acc) : S.pos(sys, sys.bodies[ui.sel], G.t + acc), ty = by + 0.22 * cam.h / cam.z, k = 1 - Math.exp(-dt * 5);
    cam.x += (bx - cam.x) * k; cam.y += (ty - cam.y) * k;
  }
  draw(cv, G, sys, cam, ui, now, dt);
  uiT += dt; saveT += dt;
  if (uiT > 0.3) { uiT = 0; checkGoal(); renderHud(); if ($('#modal').hidden) renderSheet(); }
  if (saveT > 5) { saveT = 0; save(); }
  requestAnimationFrame(frame);
}

// ============================ boot ============================
function offline() {
  const away = (Date.now() - G.last) / 1000; if (away < 60) return;
  const t = Math.min(away, 8 * 3600), c0 = G.credits, o0 = G.ordersDone, b0 = G.beacon.stage;
  S.fastForward(G, t); G.last = Date.now();
  if (G.autoFeed) while (S.feedBeacon(G)) {}
  G.ev = [];
  const h = Math.floor(away / 3600), m = Math.floor(away % 3600 / 60);
  modal(`<h2>WELCOME BACK</h2><p>Your worlds kept mining for ${h ? h + 'h ' : ''}${m}m${away > t ? ' (8h max)' : ''}.</p>
    <div class="kv"><span>Credits</span><b>+${fmt(G.credits - c0)}</b></div>${G.beacon.stage > b0 ? `<div class="kv"><span>Beacon stages</span><b>+${G.beacon.stage - b0}</b></div>` : ''}
    <div class="kv"><span>Orders waiting</span><b>${G.orders.length}</b></div>
    <button class="btn solid wide" data-a="close" style="margin-top:12px">Resume</button>`);
}
const INTRO = () => `<h2>ORBITAL</h2>${G.wasOld ? `<p style="color:var(--gold)">ORBITAL has been rebuilt around a central Hub, so this is a fresh start.</p>` : ''}
  <p>Claim worlds. Everything they mine is beamed to <b style="color:var(--cyan)">the Hub</b>, one shared stockpile for every star you own. Factories at the Hub turn it into better goods, and the port sells the rest.</p>
  <p>The Hub orbits too. A world close to it uplinks fast; far away, slowly. Watch the buffers: a <b style="color:var(--red)">red</b> ring means the uplink can't keep up.</p>
  <p>Fill <b>orders</b> for research, chart new stars, and feed the endless <b style="color:var(--gold)">Beacon</b>. Nothing ever resets, and it keeps running while you're away.</p>
  <button class="btn solid wide" data-a="close">Begin</button>`;
resize(); load(); ui.allNames = optOn('names'); fitCam();
addEventListener('resize', () => { resize(); fitCam(); });
renderHud(); renderSheet(true); offline();
if (!G.seenIntro) { G.seenIntro = true; save(); modal(INTRO()); }
requestAnimationFrame(frame);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); else { offline(); last = performance.now(); } });
if ('serviceWorker' in navigator && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) navigator.serviceWorker.register('./sw.js').then(r => r.update()).catch(() => {});
if (location.search.includes('v=')) history.replaceState(null, '', location.pathname);
window.__OR = { get G() { return G; }, A, S, ui, cam, tapWorld, renderSheet, save };
