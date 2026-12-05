import { ITEMS, BODY, MOD, MOD_ORDER, modUpCost, haulerCost, SEGMENTS, segmentNeed, SEG_BONUS, LIT_BONUS, STARS, SCHEMATICS, POD_SPEED, RING_PLANS, chartCost, jumpCost, freighterCost, HEART_STAGES, heartNeed } from './data.js';
import { attach, gateBody, hasGate, step, fastForward, pos, dist, range, storeCap, podCap, buildCost, nextLaneCost, unlocked, canBuildOn, build, upgrade, scrap, addLane, addHauler, removeLane, laneState } from './world.js';
import { draw, hit, drawCluster, hitCluster } from './render.js';
import * as K from './cluster.js';

const KEY = 'orbital-v2', OLD = 'orbital-v1';
const $ = s => document.querySelector(s);
let G; // the cluster (see cluster.js)
const ui = { sel: null, linkFrom: null, buildOpen: false, mapSel: null, jumpFrom: null, jumpTo: null };
const cam = { x: 0, y: 0, z: 1, w: 0, h: 0, dpr: 1 };
const fmt = n => { n = +n || 0; if (n < 1000) return n < 10 && n % 1 ? n.toFixed(1) : Math.floor(n).toString(); const u = ['K', 'M', 'B', 'T', 'Qa', 'Qi']; let i = -1; while (n >= 1000 && i < 5) { n /= 1000; i++; } return (n < 10 ? n.toFixed(2) : n < 100 ? n.toFixed(1) : Math.floor(n)) + u[i]; };
const lv = () => G.lv;
const STAR = () => G.stars[G.cur];

// ============================ save / load ============================
function load() {
  try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d && d.v === 2) G = d; } catch (e) {}
  if (!G) { try { const d = JSON.parse(localStorage.getItem(OLD) || 'null'); if (d && d.v === 1 && d.run) G = K.migrateV1(d); } catch (e) {} }
  if (!G) G = K.makeCluster();
  G.events = G.events || [];
  K.attachAll(G);
}
let wiping = false;
function save() {
  if (wiping) return;
  G.last = Date.now(); const keep = G.stars.map(s => s.sys && s.sys.shots); G.stars.forEach(s => { if (s.sys) s.sys.shots = []; });
  try { localStorage.setItem(KEY, JSON.stringify(G)); } catch (e) {}
  G.stars.forEach((s, i) => { if (s.sys) s.sys.shots = keep[i] || []; });
}

// ============================ helpers ============================
function toast(m, cls = '') { const box = $('#toasts'); while (box.children.length >= 3) box.firstChild.remove(); const t = document.createElement('div'); t.className = 'toast ' + cls; t.innerHTML = m; $('#toasts').appendChild(t); setTimeout(() => t.remove(), 2700); }
const buzz = p => { if (G && G.opt && G.opt.vibrate === false) return; try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
function modal(html, lock) { const m = $('#modal'); m.innerHTML = `<div class="back" ${lock ? '' : 'data-a="close"'}></div><div class="card">${html}</div>`; m.hidden = false; }
function close() { $('#modal').hidden = true; $('#modal').innerHTML = ''; }
const R = () => STAR().sys;
const body = id => R().bodies[id];
const itemDot = k => `<i style="background:${ITEMS[k].col}"></i>`;
const laneRate = L => L.haul * POD_SPEED / (2 * Math.max(20, L.d || dist(R(), L.a, L.b))) * podCap(lv());

// ============================ goals ============================
const nMods = id => G.stars[0].sys.bodies.reduce((s, b) => s + b.mods.filter(m => m.id === id).length, 0);
const GOALS = [
  { t: 'Tap <b>{home}</b>, then build a second <b>Extractor</b>.', ok: () => nMods('drill') >= 2 },
  { t: 'Ore is piling up. Add a <b>hauler</b> to the lane from {home} to the Sun.', ok: () => R().lanes.some(L => L.haul >= 2) },
  { t: 'Build a <b>Smelter</b>. 2 ore become 1 alloy, worth 5×.', ok: () => nMods('smelter') >= 1 },
  { t: 'Send alloy to the Sun to forge <b>ring segment 1</b>.', ok: () => R().seg >= 1 },
  { t: 'Claim another world: build on it, then <b>Link</b> it to a lane.', ok: () => R().lanes.length >= 2 },
  { t: 'Forge <b>4 segments</b> to unlock the Fabricator.', ok: () => R().seg >= 4 },
  { t: 'Build a <b>Fabricator</b>. It needs alloy + ice brought to it.', ok: () => nMods('fab') >= 1 },
  { t: 'Parts forge the middle of the ring. Reach <b>segment 10</b>.', ok: () => R().seg >= 10 },
  { t: 'Build a <b>Refinery</b> on gas to make fuel.', ok: () => nMods('refinery') >= 1 },
  { t: 'Reach segment 13, then build an <b>Assembler</b>: parts + fuel → cores.', ok: () => nMods('assembler') >= 1 },
  { t: 'Build a <b>Jump Gate</b> (unlocked at segment 8). It reaches other stars.', ok: () => G.stars.some(K.gated) },
  { t: 'Open the <b>Cluster</b> map (top right) and chart a neighbouring star.', ok: () => G.charted >= 2 },
  { t: 'On the map, open a <b>jump link</b> from one gated star to another.', ok: () => G.links.length >= 1 },
  { t: 'Close a ring to <b>light a star</b>. Every lit star speeds up the whole cluster.', ok: () => G.lit >= 1 },
  { t: 'Light <b>2 stars</b> to unlock the Lattice Loom.', ok: () => G.lit >= 2 },
  { t: 'Link a star next to <b>the Heart</b> and feed it drives.', ok: () => G.heart.stage >= 1 },
];
function goalText() {
  const r = R();
  if (G.goal < GOALS.length) return GOALS[G.goal].t.replaceAll('{home}', G.stars[0].sys.bodies[G.stars[0].sys.home].name);
  if (G.view === 'map') return G.heart.stage >= HEART_STAGES ? 'The Heart is whole. The cluster is yours.' : `The Heart, stage ${G.heart.stage + 1}: needs <b>${heartNeed(G.heart.stage).n - G.heart.have} ${ITEMS[heartNeed(G.heart.stage).item].name.toLowerCase()}</b>.`;
  if (r.seg >= SEGMENTS) return `${r.starName} is lit. Ship its goods to other stars.`;
  const n = segmentNeed(r, r.seg); return `Segment ${r.seg + 1}: deliver <b>${n.n - r.segHave} ${ITEMS[n.item].name.toLowerCase()}</b> to the Sun.`;
}
function checkGoal() {
  let moved = false; while (G.goal < GOALS.length && GOALS[G.goal].ok()) { G.goal++; moved = true; }
  if (moved) { const el = $('#goal'); el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); buzz(15); }
}

// ============================ render: HUD & sheet ============================
function renderHud() {
  const map = G.view === 'map';
  let mid;
  if (map) mid = `<div class="ring" data-a="heart"><small>Cluster · ${G.charted}/${G.stars.length - 1} stars · ${G.lit} lit</small><b>Heart ${G.heart.stage}<span>/${HEART_STAGES}</span></b><div class="bar"><i style="width:${(G.heart.stage + (G.heart.stage < HEART_STAGES ? G.heart.have / heartNeed(G.heart.stage).n : 0)) / HEART_STAGES * 100}%"></i></div></div>`;
  else { const r = R(); mid = `<div class="ring" data-a="sun"><small>${r.starName} · ${STARS[r.star].name}</small><b>Ring ${r.seg}<span>/${SEGMENTS}</span></b><div class="bar"><i style="width:${(r.seg + (r.seg < SEGMENTS ? r.segHave / segmentNeed(r, r.seg).n : 0)) / SEGMENTS * 100}%"></i></div></div>`; }
  $('#hud').innerHTML = `<div class="cr"><small>Credits</small><b>${fmt(G.credits)}</b><em>+${fmt(G.rate)}/s</em></div>${mid}
    <button class="hbtn" data-a="speed">${G.speed}×</button><button class="hbtn map ${map ? 'on' : ''}" data-a="${map ? 'tosys' : 'tomap'}">${map ? 'SYSTEM' : 'CLUSTER'}</button>`;
  $('#goal').innerHTML = `<small>${G.goal < GOALS.length ? 'NEXT' : map ? 'HEART' : 'RING'}</small><span>${goalText()}</span>`;
}
function statusTag(st) { return st === 'run' ? '<span class="st run">RUNNING</span>' : st === 'blocked' ? '<span class="st blocked">FULL</span>' : st === 'starved' ? '<span class="st starved">NEEDS INPUT</span>' : ''; }
function sheetHTML() {
  const r = R();
  if (ui.sel == null) return `<div class="miniinfo"><p>Tap a world to build on it. Drag to pan, pinch to zoom.</p>
      <button class="btn" data-a="center">Center</button><button class="btn gold" data-a="sun">Ring</button><button class="btn" data-a="schem">Schematics ${G.schem ? '◆' + G.schem : ''}</button><button class="btn" data-a="options" aria-label="Options">⚙</button></div>`;
  if (ui.sel === 0) {
    const n = r.seg < SEGMENTS ? segmentNeed(r, r.seg) : null, plan = RING_PLANS[Math.min(3, r.tier || 0)];
    return `<div class="sh-h"><div class="dot" style="background:radial-gradient(circle at 35% 35%,#fff,${STARS[r.star].col})"></div><div><h2>${r.starName}</h2><p>${STARS[r.star].name}. ${STARS[r.star].text}</p></div><button class="x" data-a="desel">✕</button></div>
      <div class="segs">${Array.from({ length: SEGMENTS }, (_, i) => `<i class="${i < r.seg ? 'done' : i === r.seg ? 'cur' : ''}" style="--c:${ITEMS[segmentNeed(r, i).item].col}"></i>`).join('')}</div>
      ${n ? `<div class="need"><span>Segment ${r.seg + 1} needs ${itemDot(n.item)} ${ITEMS[n.item].name}</span><b>${r.segHave}/${n.n}</b></div><div class="pbar"><i style="width:${r.segHave / n.n * 100}%;background:${ITEMS[n.item].col}"></i></div>` : '<p>The ring is closed. This star is lit: +${LIT_BONUS * 100}% station speed across the cluster.</p>'}
      <div class="kv"><span>Each segment speeds every station up</span><b>+${SEG_BONUS * 100}%  (now +${Math.round(r.seg * SEG_BONUS * 100)}%)</b></div>
      <div class="kv"><span>Finishing a segment pays</span><b>1.5× its value</b></div>
      <div class="kv"><span>Everything else delivered is sold</span><b>${Object.keys(ITEMS).map(k => `${ITEMS[k].name} ${ITEMS[k].value}`).join(' · ')}</b></div>
      <div class="kv"><span>Segments 1–6 · 7–14 · 15–24</span><b>${plan.map(k => ITEMS[k].name).join(' · ')}</b></div>
      <div class="kv"><span>Lighting this star (closing its ring)</span><b>+${LIT_BONUS * 100}% speed everywhere, +6 ◆</b></div>`;
  }
  const b = body(ui.sel), B = BODY[b.type], cap = storeCap(b, lv());
  const [x, y] = pos(r, b), dSun = Math.round(Math.hypot(x, y));
  let h = `<div class="sh-h"><div class="dot" style="background:radial-gradient(circle at 35% 35%,${B.col},${B.col2})"></div><div><h2>${b.name}</h2><p>${B.name} · makes ${itemDot(B.res)} ${ITEMS[B.res].name} · ${dSun} from the Sun · ${b.mods.length}/${B.slots} slots</p></div><button class="x" data-a="desel">✕</button></div>`;
  const items = Object.keys(b.store).filter(k => b.store[k] >= 1);
  h += `<div class="lbl">Storage · ${Math.round(cap)} each</div><div class="store">${items.length ? items.map(k => `<span class="${b.store[k] >= cap ? 'full' : ''}">${itemDot(k)}${ITEMS[k].name} ${Math.floor(b.store[k])}</span>`).join('') : '<span style="color:var(--dim)">Empty</span>'}</div>`;
  h += `<div class="lbl">Stations</div>`;
  b.mods.forEach((m, i) => {
    const M = MOD[m.id], c = modUpCost(m.id, m.lvl), out = m.id === 'drill' ? `Makes ${ITEMS[B.res].name.toLowerCase()}.` : M.text;
    h += `<div class="row"><div class="ic" style="background:${M.col}">${M.short}</div><div><h3>${M.name}<small>LV ${m.lvl}</small>${statusTag(m.st)}</h3><p>${out}${m.st === 'blocked' ? ' Storage is full: ship it out.' : m.st === 'starved' && M.time ? ' Waiting for inputs.' : ''}</p></div>
      <div class="acts">${M.time ? `<button class="btn go" data-a="up" data-v="${i}" ${r.credits >= c ? '' : 'disabled'}>▲ ${fmt(c)}</button>` : ''}<button class="btn x" data-a="scrap" data-v="${i}">✕</button></div></div>`;
  });
  if (b.mods.length < B.slots) {
    if (!ui.buildOpen) h += `<button class="add" data-a="buildopen">+ BUILD A STATION</button>`;
    else for (const id of MOD_ORDER) {
      const M = MOD[id]; if (M.schematic && !lv()[M.schematic]) continue;
      if (id === 'gate' && hasGate(r) && !b.mods.some(m => m.id === 'gate')) continue;
      const ok = unlocked(r, id, lv()) && canBuildOn(b, id, r), c = buildCost(r, id);
      const sub = id === 'drill' ? `Mines ${ITEMS[B.res].name.toLowerCase()} here.` : M.text;
      h += `<div class="row"><div class="ic" style="background:${M.col}">${M.short}</div><div><h3>${M.name}</h3><p>${sub}</p>${ok ? '' : `<div class="lock">${lockText(id, b)}</div>`}</div>
        <button class="btn solid" data-a="build" data-v="${id}" ${ok && r.credits >= c ? '' : 'disabled'}>${fmt(c)}</button></div>`;
    }
  }
  if (b.mods.some(m => m.id === 'gate')) {
    const out = G.links.filter(L => L.a === G.cur), inn = G.links.filter(L => L.b === G.cur);
    h += `<div class="lbl">Jump Gate</div><p style="font-size:12px;color:var(--mute)">${out.length ? 'Exports: ' + out.map(L => `${itemDot(L.item)}${ITEMS[L.item].name} → ${G.stars[L.b].name}`).join(' · ') + '. Bring those here with lanes.' : 'No jump links out yet.'}${inn.length ? '<br>Imports: ' + inn.map(L => `${itemDot(L.item)}${ITEMS[L.item].name} from ${G.stars[L.a].name}`).join(' · ') + '. Lanes from here carry them on.' : ''}</p><button class="add" data-a="tomap">OPEN THE CLUSTER MAP</button>`;
  }
  const outs = r.lanes.filter(L => L.a === b.id), ins = r.lanes.filter(L => L.b === b.id);
  h += `<div class="lbl">Lanes out</div>`;
  for (const L of outs) {
    const c = haulerCost(L.haul), st = L.ok ? (L.idle ? '<span class="st starved">NOTHING TO SEND</span>' : L.full ? '<span class="st blocked">DEST FULL</span>' : '<span class="st run">FLOWING</span>') : `<span class="st off">${L.why === 'beam' ? 'BEAM' : 'OUT OF RANGE'}</span>`;
    h += `<div class="row"><div class="ic" style="background:var(--cyan)">→</div><div><h3>${body(L.b).name}${st}</h3><p>${Math.round(L.d || 0)} away · ${L.haul} hauler${L.haul > 1 ? 's' : ''} · up to ${fmt(laneRate(L))}/s now</p></div>
      <div class="acts"><button class="btn go" data-a="haul" data-v="${L.id}" ${r.credits >= c ? '' : 'disabled'}>+HAUL ${fmt(c)}</button><button class="btn x" data-a="unlane" data-v="${L.id}">✕</button></div></div>`;
  }
  h += `<button class="add" data-a="link">+ NEW LANE FROM ${b.name.toUpperCase()}</button>`;
  if (ins.length) h += `<div class="lbl">Lanes in</div><p style="font-size:12px;color:var(--mute)">${ins.map(L => `${body(L.a).name}${L.ok ? '' : ' (offline)'}`).join(' · ')}</p>`;
  return h;
}
function lockText(id) {
  const M = MOD[id];
  if (M.need === 'crystal') return 'Chart a star with crystal worlds';
  if (M.need === 'plasma') return 'Chart a star with molten worlds';
  if (M.need === 'lit2') return `Light 2 stars (${G.lit}/2)`;
  if (id === 'gate' && hasGate(R())) return 'One per system';
  return `Unlocks at ring segment ${M.unlock} (any star)`;
}
function renderSheet(force) {
  const el = $('#sheet'), h = G.view === 'map' ? mapSheetHTML() : sheetHTML();
  if (!force && el._h === h) return; el._h = h; const st = el.scrollTop; el.innerHTML = h; el.scrollTop = st;
  el.classList.toggle('mini', G.view === 'map' ? ui.mapSel == null : ui.sel == null); el.hidden = ui.linkFrom != null || ui.jumpFrom != null;
}
function renderLink() {
  const el = $('#linkbar');
  if (ui.jumpFrom != null) { el.hidden = false; el.innerHTML = `<div>Tap a neighbouring star with a gate (or the Heart) to ship goods from <b>${G.stars[ui.jumpFrom].name}</b>.</div><button class="btn" data-a="canceljump">Cancel</button>`; return; }
  if (ui.linkFrom == null) { el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = `<div>Tap a world (or the Sun) to send <b>${body(ui.linkFrom).name}</b>'s goods to it. Lanes only work within range, and worlds keep moving.</div><button class="btn" data-a="cancellink">Cancel</button>`;
}

// ============================ cluster sheet ============================
const linkSt = L => L.st === 'run' ? '<span class="st run">FLOWING</span>' : L.st === 'full' ? '<span class="st blocked">DEST FULL</span>' : L.st === 'nogate' ? '<span class="st off">NO GATE</span>' : '<span class="st starved">NOTHING AT GATE</span>';
function mapSheetHTML() {
  if (ui.mapSel == null) return `<div class="miniinfo"><p>Tap a star. Gated stars can chart neighbours and ship goods along jump links.</p><button class="btn gold" data-a="heart">Heart</button><button class="btn" data-a="schem">Schematics ${G.schem ? '◆' + G.schem : ''}</button><button class="btn" data-a="options" aria-label="Options">⚙</button></div>`;
  const s = G.stars[ui.mapSel];
  if (s.type === 'heart') {
    const n = G.heart.stage < HEART_STAGES ? heartNeed(G.heart.stage) : null, inn = G.links.filter(L => L.b === K.heartOf(G));
    return `<div class="sh-h"><div class="dot" style="background:radial-gradient(circle at 35% 35%,#fff,#c79bff 50%,#3a1a6a)"></div><div><h2>The Heart</h2><p>The core of the cluster. Feed it over jump links from the stars next to it. Each stage pays 3 ◆.</p></div><button class="x" data-a="mapdesel">✕</button></div>
      <div class="segs">${Array.from({ length: HEART_STAGES }, (_, i) => `<i class="${i < G.heart.stage ? 'done' : i === G.heart.stage ? 'cur' : ''}" style="--c:${ITEMS[heartNeed(i).item].col}"></i>`).join('')}</div>
      ${n ? `<div class="need"><span>Stage ${G.heart.stage + 1} needs ${itemDot(n.item)} ${ITEMS[n.item].name}</span><b>${G.heart.have}/${n.n}</b></div><div class="pbar"><i style="width:${G.heart.have / n.n * 100}%;background:${ITEMS[n.item].col}"></i></div>` : '<p>The Heart is whole. You built the cluster.</p>'}
      <div class="lbl">Links in</div><p style="font-size:12px;color:var(--mute)">${inn.length ? inn.map(L => `${itemDot(L.item)}${ITEMS[L.item].name} from ${G.stars[L.a].name}`).join(' · ') : `None yet. Neighbours: ${G.stars[K.heartOf(G)].nb.map(n => G.stars[n].sys ? G.stars[n].name : STARS[G.stars[n].type].name).join(', ')}.`}</p>`;
  }
  const ST = STARS[s.type];
  let h = `<div class="sh-h"><div class="dot" style="background:radial-gradient(circle at 35% 35%,#fff,${ST.col})"></div><div><h2>${s.sys ? s.name : 'Uncharted star'}</h2><p>${ST.name}. ${ST.text}</p></div><button class="x" data-a="mapdesel">✕</button></div>`;
  if (!s.sys) {
    const c = chartCost(G.charted), can = K.canChart(G, s.id);
    h += `<div class="kv"><span>Worlds here</span><b>${[...new Set(ST.pool)].map(t => BODY[t].name).join(' · ')}</b></div>
      <div class="kv"><span>Its ring will ask for</span><b>${RING_PLANS[Math.min(3, G.charted)].map(k => ITEMS[k].name).join(' · ')}</b></div>
      ${can ? `<button class="btn solid wide" data-a="chart" data-v="${s.id}" ${G.credits >= c ? '' : 'disabled'}>Chart it · ${fmt(c)}</button><p style="font-size:12px;color:var(--mute);margin-top:6px">You arrive with an Extractor and a free Jump Gate.</p>` : `<div class="lock">Build a Jump Gate in a neighbouring star to reach it.</div>`}`;
    return h;
  }
  const r = s.sys, g = gateBody(r);
  h += `<div class="kv"><span>Ring</span><b>${s.lit ? 'LIT' : r.seg + '/' + SEGMENTS}</b></div><div class="kv"><span>Earning</span><b>${fmt(r.rate)}/s</b></div>
    <div class="kv"><span>Jump Gate</span><b>${g ? 'on ' + g.name : 'none'}</b></div>
    <button class="btn solid wide" data-a="enter" data-v="${s.id}">Enter ${s.name}</button>`;
  const outs = G.links.filter(L => L.a === s.id), ins = G.links.filter(L => L.b === s.id);
  if (g) {
    h += `<div class="lbl">Jump links out</div>`;
    for (const L of outs) {
      const c = freighterCost(L.haul);
      h += `<div class="row"><div class="ic" style="background:${ITEMS[L.item].col}">→</div><div><h3>${ITEMS[L.item].name} → ${G.stars[L.b].name}${linkSt(L)}</h3><p>${L.haul} freighter${L.haul > 1 ? 's' : ''} · up to ${fmt(K.linkRate(G, L))}/s · ${Math.round(K.jumpDur(G, L))}s jump · moved ${fmt(L.moved)}</p></div>
        <div class="acts"><button class="btn go" data-a="freighter" data-v="${L.id}" ${G.credits >= c ? '' : 'disabled'}>+SHIP ${fmt(c)}</button><button class="btn x" data-a="unlink" data-v="${L.id}">✕</button></div></div>`;
    }
    h += `<button class="add" data-a="jump" ${G.credits >= jumpCost(G.links.length) ? '' : 'disabled'}>+ NEW JUMP LINK · ${fmt(jumpCost(G.links.length))}</button>`;
    const nb = s.nb.filter(n => K.canChart(G, n));
    if (nb.length) h += `<div class="lbl">Charting</div><p style="font-size:12px;color:var(--mute)">Reachable: ${nb.map(n => STARS[G.stars[n].type].name).join(', ')}. Tap one on the map.</p>`;
  } else h += `<div class="lock" style="margin-top:8px">Build a Jump Gate here (ring segment 8) to chart neighbours and ship goods.</div>`;
  if (ins.length) h += `<div class="lbl">Arriving</div><p style="font-size:12px;color:var(--mute)">${ins.map(L => `${itemDot(L.item)}${ITEMS[L.item].name} from ${G.stars[L.a].name}`).join(' · ')}</p>`;
  return h;
}
function cargoModal() {
  const a = G.stars[ui.jumpFrom], b = G.stars[ui.jumpTo], g = gateBody(a.sys);
  const order = ['ore', 'ice', 'gas', 'crystal', 'plasma', 'alloy', 'fuel', 'parts', 'core', 'chip', 'drive', 'lattice'];
  modal(`<h2>CARGO · ${a.name} → ${b.name}</h2><p>One good per link. The gate on ${g.name} holds it for export: bring it there with lanes.${b.type === 'heart' ? ` The Heart needs ${ITEMS[heartNeed(Math.min(G.heart.stage, HEART_STAGES - 1)).item].name.toLowerCase()} now.` : ''}</p>
    <div class="cargo">${order.map(k => `<button data-a="cargo" data-v="${k}"><i style="background:${ITEMS[k].col}"></i>${ITEMS[k].name}<small>${Math.floor(g.store[k] || 0) ? 'at gate ' + Math.floor(g.store[k]) : ''}</small></button>`).join('')}</div>
    <button class="btn wide" data-a="canceljump" style="margin-top:10px">Cancel</button>`);
}

// ============================ modals ============================
const INTRO = `<h2>ORBITAL</h2><p>You've arrived at a new star with one mining rig. Build supply lanes between moving worlds, refine what they make, and feed it to the Sun to close a <b style="color:var(--gold)">ring</b> around it.</p>
  <p>Nothing resets. Later, Jump Gates take you to the other stars of the cluster, and every system you build keeps running, even while you're away.</p>
  <p>Worlds orbit. A lane is fast when two worlds are close and slow when they drift apart. Out of range, it goes dark.</p>
  <p style="color:var(--mute);font-size:13px">Red rings mean a station is full. Amber means it's waiting for inputs. That's where your next fix is.</p>
  <button class="btn solid wide" data-a="close">Begin</button>`;
function litModal(id) {
  const st = G.stars[id];
  modal(`<h2>${st.name.toUpperCase()} IS LIT</h2><p>The ring is closed. Every station in the cluster now runs <b style="color:var(--gold)">+${LIT_BONUS * 100 * G.lit}%</b> faster (${G.lit} lit), and you earned <b style="color:var(--cyan)">6 schematics</b>.</p>
    <p>The system keeps running. Ship its goods to other stars, or chart a new one.</p>
    <button class="btn wide" data-a="schem" style="margin-bottom:8px">Spend schematics (${G.schem})</button><button class="btn solid wide" data-a="tomap">Open the cluster</button>`);
}
function schemModal() {
  modal(`<h2>SCHEMATICS · ${G.schem}</h2><p>Permanent upgrades for the whole cluster. Earn them by forging segments (1 per 6), lighting stars (6) and feeding the Heart (3).</p>
    ${Object.entries(SCHEMATICS).map(([k, s]) => { const l = lv()[k] || 0, max = l >= s.max, c = s.cost(l); return `<div class="schem"><div><h3>${s.name}<span class="pips">${Array.from({ length: s.max }, (_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('')}</span></h3><p>${s.text}</p></div>
      ${max ? '<span class="lock">MAX</span>' : `<button class="btn go" data-a="buyschem" data-v="${k}" ${G.schem >= c ? '' : 'disabled'}>${c} ◆</button>`}</div>`; }).join('')}
    <button class="btn wide" data-a="close" style="margin-top:12px">Done</button>`);
}

// ============================ options ============================
const OPTS = [
  ['vibrate', 'Vibration', 'Buzz on builds, segments and links.', true],
  ['names', 'Always show world names', 'Label every world, even zoomed out.', false],
  ['confirmScrap', 'Confirm before scrapping', 'Ask before tearing down a station.', true],
];
const optOn = k => { const o = OPTS.find(x => x[0] === k); return G.opt[k] ?? o[3]; };
function optionsModal() {
  const played = Math.floor(G.stars.reduce((t, s) => Math.max(t, s.sys ? s.sys.t : 0), 0) / 60);
  modal(`<h2>OPTIONS</h2>
    ${OPTS.map(([k, n, d]) => `<div class="opt" data-a="opt" data-v="${k}"><div><h3>${n}</h3><p>${d}</p></div><span class="tog ${optOn(k) ? 'on' : ''}"><i></i></span></div>`).join('')}
    <div class="lbl">Save</div>
    <div class="kv"><span>Stars charted · lit</span><b>${G.charted} · ${G.lit}</b></div>
    <div class="kv"><span>Longest-running system</span><b>${played} min</b></div>
    <div class="optbtns"><button class="btn" data-a="exportSave">Export save</button><button class="btn" data-a="importSave">Import save</button></div>
    <div class="lbl">Danger</div>
    <button class="btn danger wide" data-a="reset">Reset all progress</button>
    <button class="btn solid wide" data-a="close" style="margin-top:10px">Done</button>`);
}
function startOver() { wiping = true; localStorage.removeItem(KEY); localStorage.removeItem(OLD); location.reload(); }

// ============================ actions ============================
const A = {
  close: () => close(),
  options: () => optionsModal(),
  opt: k => { G.opt[k] = !optOn(k); ui.allNames = optOn('names'); save(); optionsModal(); },
  exportSave: () => {
    save(); const code = btoa(unescape(encodeURIComponent(localStorage.getItem(KEY) || '')));
    modal(`<h2>EXPORT SAVE</h2><p>Copy this code somewhere safe. Import it on any device to continue.</p><textarea class="code" readonly>${code}</textarea>
      <button class="btn solid wide" data-a="copySave">Copy</button><button class="btn wide" data-a="options" style="margin-top:8px">Back</button>`);
  },
  copySave: () => { const t = $('.code'); t.select(); (navigator.clipboard ? navigator.clipboard.writeText(t.value) : Promise.reject()).then(() => toast('SAVE COPIED'), () => { document.execCommand('copy'); toast('SAVE COPIED'); }); },
  importSave: () => modal(`<h2>IMPORT SAVE</h2><p>Paste a save code. This replaces your current cluster.</p><textarea class="code" id="imp" placeholder="Paste code here"></textarea>
      <button class="btn solid wide" data-a="doImport">Load it</button><button class="btn wide" data-a="options" style="margin-top:8px">Back</button>`),
  doImport: () => {
    try { const txt = decodeURIComponent(escape(atob($('#imp').value.trim()))), d = JSON.parse(txt); if (d.v !== 2 || !d.stars) throw 0; wiping = true; localStorage.setItem(KEY, txt); location.reload(); }
    catch (e) { toast('That code is not a valid save'); }
  },
  reset: () => modal(`<h2>RESET ALL PROGRESS?</h2><p>Every star, link, credit and schematic is deleted, and you start over with a new cluster. <b style="color:#ff8080">This cannot be undone.</b></p>
      <button class="btn danger wide" data-a="resetYes" style="margin-bottom:8px">Yes, delete everything</button><button class="btn wide" data-a="options">Keep my cluster</button>`),
  resetYes: () => startOver(),
  speed: () => { G.speed = G.speed === 1 ? 2 : G.speed === 2 ? 4 : 1; renderHud(); },
  sun: () => { ui.sel = 0; ui.follow = true; ui.buildOpen = false; renderSheet(true); },
  desel: () => { ui.sel = null; renderSheet(true); },
  center: () => { ui.follow = false; fitCam(); },
  buildopen: () => { ui.buildOpen = true; renderSheet(true); },
  build: id => { if (build(R(), ui.sel, id, lv())) { buzz(12); ui.buildOpen = false; toast(`${MOD[id].name.toUpperCase()} ONLINE`); } renderSheet(true); },
  up: i => { if (upgrade(R(), ui.sel, +i)) buzz(8); renderSheet(true); },
  scrap: i => { if (!optOn('confirmScrap')) { A.scrapyes(i); return; } const b = body(ui.sel), m = b.mods[+i]; modal(`<h2>SCRAP ${MOD[m.id].name.toUpperCase()}?</h2><p>You get back ${fmt(MOD[m.id].cost * 0.4)} credits. Its stored goods stay.</p><button class="btn solid wide" data-a="scrapyes" data-v="${i}" style="margin-bottom:8px">Scrap it</button><button class="btn wide" data-a="close">Keep</button>`); },
  scrapyes: i => { scrap(R(), ui.sel, +i); close(); renderSheet(true); },
  haul: id => { if (addHauler(R(), +id)) buzz(8); renderSheet(true); },
  unlane: id => { removeLane(R(), +id); renderSheet(true); },
  link: () => { ui.linkFrom = ui.sel; renderLink(); renderSheet(true); },
  cancellink: () => { ui.linkFrom = null; renderLink(); renderSheet(true); },
  schem: () => schemModal(),
  buyschem: k => { const s = SCHEMATICS[k], l = lv()[k] || 0; if (l >= s.max || G.schem < s.cost(l)) return; G.schem -= s.cost(l); lv()[k] = l + 1; save(); schemModal(); },
  tomap: () => { close(); G.view = 'map'; ui.mapSel = ui.mapSel ?? G.cur; ui.linkFrom = null; renderAll(); },
  tosys: () => { G.view = 'sys'; ui.jumpFrom = null; renderAll(); },
  enter: id => { G.cur = +id; G.view = 'sys'; ui.sel = null; ui.linkFrom = null; fitCam(); renderAll(); },
  heart: () => { if (G.view !== 'map') A.tomap(); ui.mapSel = K.heartOf(G); renderSheet(true); },
  mapdesel: () => { ui.mapSel = null; renderSheet(true); },
  chart: id => { if (K.chart(G, +id)) { buzz([20, 40, 20]); toast(`CHARTED ${G.stars[+id].name.toUpperCase()}`, 'gold'); } renderAll(); },
  jump: () => { ui.jumpFrom = ui.mapSel; renderAll(); },
  canceljump: () => { ui.jumpFrom = null; ui.jumpTo = null; close(); renderAll(); },
  cargo: k => { if (K.addLink(G, ui.jumpFrom, ui.jumpTo, k)) { buzz(15); toast(`JUMP LINK OPEN · ${ITEMS[k].name.toUpperCase()}`); } else toast('Could not open that link'); ui.mapSel = ui.jumpFrom; ui.jumpFrom = null; ui.jumpTo = null; close(); renderAll(); },
  freighter: id => { if (K.addFreighter(G, +id)) buzz(8); renderSheet(true); },
  unlink: id => { K.removeLink(G, +id); renderSheet(true); },
};
function tapStar(id) {
  if (ui.jumpFrom != null) {
    if (id == null) return;
    if (id === ui.jumpFrom) { A.canceljump(); return; }
    if (!K.canLink(G, ui.jumpFrom, id)) { toast(G.stars[ui.jumpFrom].nb.includes(id) ? 'That star needs a Jump Gate first' : 'Jump links only reach neighbouring stars'); return; }
    ui.jumpTo = id; cargoModal(); return;
  }
  ui.mapSel = id; renderSheet(true);
}
function tapWorld(id) {
  const r = R();
  if (ui.linkFrom != null) {
    if (id == null) return;
    if (id === ui.linkFrom) { A.cancellink(); return; }
    const d = dist(r, ui.linkFrom, id), c = nextLaneCost(r, ui.linkFrom, id);
    if (r.lanes.some(L => L.a === ui.linkFrom && L.b === id)) { toast('That lane already exists'); return; }
    if (d > range(lv())) toast('Out of range right now. It will only run when they\'re closer.');
    if (r.credits < c) { toast(`Need ${fmt(c)} credits`); return; }
    addLane(r, ui.linkFrom, id, lv()); buzz(15); toast(`LANE OPEN · ${body(ui.linkFrom).name} → ${body(id).name}`);
    ui.sel = ui.linkFrom; ui.linkFrom = null; renderLink(); renderSheet(true); return;
  }
  ui.sel = id; ui.buildOpen = false; ui.follow = id != null; renderSheet(true);
}
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; A[b.dataset.a] && A[b.dataset.a](b.dataset.v); save(); });

// ============================ camera & touch ============================
const cv = $('#map');
function resize() { cam.dpr = Math.min(2, devicePixelRatio || 1); cam.w = innerWidth; cam.h = innerHeight; cv.width = cam.w * cam.dpr; cv.height = cam.h * cam.dpr; }
function fitCam() { cam.x = 0; cam.y = 30; cam.z = Math.min(innerWidth, innerHeight * 0.75) / 2 / 215; }
const ptrs = new Map(); let drag = null, pinch = null;
cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (ptrs.size === 1) drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, moved: 0 }; else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: cam.z }; drag = null; } });
cv.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (G.view === 'map') return;
  if (pinch && ptrs.size === 2) { const [a, b] = [...ptrs.values()]; cam.z = Math.max(0.35, Math.min(4, pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d)); return; }
  if (drag) { if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8) ui.follow = false; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved = Math.max(drag.moved, Math.hypot(dx, dy)); cam.x = drag.cx - dx / cam.z; cam.y = drag.cy - dy / cam.z; }
});
const up = e => { if (drag && drag.moved < 8 && ptrs.size === 1) { if (G.view === 'map') tapStar(hitCluster(G, cam, e.clientX, e.clientY)); else tapWorld(hit(R(), cam, e.clientX, e.clientY)); } ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; if (!ptrs.size) drag = null; };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); drag = null; pinch = null; });
cv.addEventListener('wheel', e => { cam.z = Math.max(0.35, Math.min(4, cam.z * (e.deltaY < 0 ? 1.12 : 0.89))); e.preventDefault(); }, { passive: false });

// ============================ loop ============================
let last = performance.now(), acc = 0, uiT = 0, saveT = 0;
function renderAll() { renderHud(); renderSheet(true); renderLink(); }
let bgAcc = 0;
function frame(now) {
  const dt = Math.min(0.25, (now - last) / 1000); last = now;
  const cur = STAR(), r = cur.sys, STEP = 1 / 30, gdt = dt * G.speed;
  const e0 = G.earned;
  acc += gdt; let n = 0;
  while (acc >= STEP && n++ < 40) { K.stepSystem(G, cur, STEP, G.view === 'sys'); acc -= STEP; }
  bgAcc += gdt;
  if (bgAcc >= 0.5) { for (const s of G.stars) if (s.sys && s !== cur) K.stepSystem(G, s, bgAcc, false); bgAcc = 0; }
  K.tickLinks(G, gdt);
  const k = Math.min(1, dt / 8); if (dt > 0) G.rate = G.rate * (1 - k) + (G.earned - e0) / Math.max(1e-3, dt) * k;
  for (const s of r.shots || []) s.age += dt; if (r.shots) r.shots = r.shots.filter(s => s.age < 0.6);
  while (G.events.length) {
    const ev = G.events.shift(), nm = ev.star != null ? G.stars[ev.star].name : '';
    if (ev.k === 'seg') { toast(`${ev.star !== G.cur ? nm.toUpperCase() + ' · ' : ''}SEGMENT ${ev.seg} FORGED · +${fmt(ev.bonus)}`, 'gold'); if (ev.star === G.cur) buzz([20, 40, 20]); for (const id of MOD_ORDER) if (MOD[id].unlock === ev.seg && ev.seg === G.bestSeg) setTimeout(() => toast(`${MOD[id].name.toUpperCase()} UNLOCKED`), 900); }
    else if (ev.k === 'lit') setTimeout(() => litModal(ev.star), 1000);
    else if (ev.k === 'schem') toast('+1 SCHEMATIC ◆');
    else if (ev.k === 'heart') { toast(`THE HEART · STAGE ${ev.stage}`, 'gold'); buzz([30, 50, 30]); }
  }
  if (G.view === 'map') { const tgt = ui.mapSel == null && ui.jumpFrom == null ? cam.h - 150 : ui.jumpFrom != null ? cam.h - 130 : cam.h * 0.5 - 40; cam.mapBot = cam.mapBot ? cam.mapBot + (tgt - cam.mapBot) * Math.min(1, dt * 8) : tgt; drawCluster(cv, G, cam, ui, now); }
  else {
    if (ui.follow && ui.sel != null && !drag) { const [bx, by] = pos(r, body(ui.sel)), ty = by + (ui.sel === 0 ? 0.2 : 0.24) * cam.h / cam.z, kk = 1 - Math.exp(-dt * 6); cam.x += (bx - cam.x) * kk; cam.y += (ty - cam.y) * kk; }
    draw(cv, r, lv(), cam, ui, now);
  }
  uiT += dt; saveT += dt;
  if (uiT > 0.25) { uiT = 0; checkGoal(); renderHud(); if ($('#modal').hidden) renderSheet(); }
  if (saveT > 5) { saveT = 0; save(); }
  requestAnimationFrame(frame);
}

// ============================ boot ============================
function offline() {
  const away = (Date.now() - G.last) / 1000; if (away < 60) return;
  const t = Math.min(away, 8 * 3600), c0 = G.credits, s0 = G.segTotal, h0 = G.heart.stage;
  K.fastForwardCluster(G, t); G.last = Date.now();
  const lits = G.events.filter(e => e.k === 'lit'); G.events = [];
  const h = Math.floor(away / 3600), m = Math.floor(away % 3600 / 60);
  modal(`<h2>WELCOME BACK</h2><p>Your cluster ran for ${h ? h + 'h ' : ''}${m}m${away > t ? ' (8h max)' : ''} while you were gone.</p>
    <div class="kv"><span>Credits</span><b>+${fmt(G.credits - c0)}</b></div>${G.segTotal > s0 ? `<div class="kv"><span>Ring segments forged</span><b>+${G.segTotal - s0}</b></div>` : ''}
    ${lits.map(e => `<div class="kv"><span>Star lit</span><b>${G.stars[e.star].name}</b></div>`).join('')}${G.heart.stage > h0 ? `<div class="kv"><span>Heart stages</span><b>+${G.heart.stage - h0}</b></div>` : ''}
    <button class="btn solid wide" data-a="close" style="margin-top:12px">Resume</button>`);
}
resize(); load(); ui.allNames = optOn('names'); if (!cam.z || cam.z === 1) fitCam();
addEventListener('resize', resize);
renderAll(); offline();
if (!G.seenIntro) { G.seenIntro = true; save(); modal(INTRO); }
requestAnimationFrame(frame);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); else { offline(); last = performance.now(); } });
if ('serviceWorker' in navigator && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) navigator.serviceWorker.register('./sw.js').catch(() => {});
window.__OR = { get G() { return G; }, A, K, ui, cam, tapWorld, tapStar, ff: s => K.fastForwardCluster(G, s), renderAll, save };
