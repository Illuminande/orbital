import { ITEMS, BODY, MOD, MOD_ORDER, modUpCost, haulerCost, SEGMENTS, segmentNeed, SEG_BONUS, STARS, SCHEMATICS, POD_SPEED } from './data.js';
import { makeSystem, step, fastForward, pos, dist, range, storeCap, podCap, buildCost, nextLaneCost, unlocked, canBuildOn, build, upgrade, scrap, addLane, addHauler, removeLane, laneState } from './world.js';
import { draw, hit } from './render.js';

const KEY = 'orbital-v1';
const $ = s => document.querySelector(s);
let G; // { v, run, meta:{schem, lv:{}, systems}, goal, last, speed }
const ui = { sel: null, linkFrom: null, buildOpen: false };
const cam = { x: 0, y: 0, z: 1, w: 0, h: 0, dpr: 1 };
const fmt = n => { n = +n || 0; if (n < 1000) return n < 10 && n % 1 ? n.toFixed(1) : Math.floor(n).toString(); const u = ['K', 'M', 'B', 'T']; let i = -1; while (n >= 1000 && i < 3) { n /= 1000; i++; } return (n < 10 ? n.toFixed(2) : n < 100 ? n.toFixed(1) : Math.floor(n)) + u[i]; };
const lv = () => G.meta.lv;

// ============================ save / load ============================
function newRun(star = 'yellow') { G.run = makeSystem(Math.floor(Math.random() * 1e9), star, lv()); G.goal = G.meta.systems > 1 ? 99 : 0; ui.sel = null; ui.linkFrom = null; fitCam(); }
function load() {
  try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d && d.v === 1) G = d; } catch (e) {}
  if (!G) { G = { v: 1, meta: { schem: 0, lv: {}, systems: 1, rings: 0 }, speed: 1, last: Date.now(), seenIntro: false }; newRun('yellow'); }
}
function save() { G.last = Date.now(); const r = G.run, shots = r.shots; r.shots = []; try { localStorage.setItem(KEY, JSON.stringify(G)); } catch (e) {} r.shots = shots; }

// ============================ helpers ============================
function toast(m, cls = '') { const box = $('#toasts'); while (box.children.length >= 3) box.firstChild.remove(); const t = document.createElement('div'); t.className = 'toast ' + cls; t.innerHTML = m; $('#toasts').appendChild(t); setTimeout(() => t.remove(), 2700); }
const buzz = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
function modal(html, lock) { const m = $('#modal'); m.innerHTML = `<div class="back" ${lock ? '' : 'data-a="close"'}></div><div class="card">${html}</div>`; m.hidden = false; }
function close() { $('#modal').hidden = true; $('#modal').innerHTML = ''; }
const R = () => G.run;
const body = id => R().bodies[id];
const itemDot = k => `<i style="background:${ITEMS[k].col}"></i>`;
const laneRate = L => L.haul * POD_SPEED / (2 * Math.max(20, L.d || dist(R(), L.a, L.b))) * podCap(lv());

// ============================ goals ============================
const nMods = id => R().bodies.reduce((s, b) => s + b.mods.filter(m => m.id === id).length, 0);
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
];
function goalText() {
  const r = R();
  if (G.goal < GOALS.length) return GOALS[G.goal].t.replaceAll('{home}', body(r.home).name);
  if (r.seg >= SEGMENTS) return 'The ring is closed.';
  const n = segmentNeed(r.seg); return `Segment ${r.seg + 1}: deliver <b>${n.n - r.segHave} ${ITEMS[n.item].name.toLowerCase()}</b> to the Sun.`;
}
function checkGoal() {
  let moved = false; while (G.goal < GOALS.length && GOALS[G.goal].ok()) { G.goal++; moved = true; }
  if (moved) { const el = $('#goal'); el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); buzz(15); }
}

// ============================ render: HUD & sheet ============================
function renderHud() {
  const r = R();
  $('#hud').innerHTML = `<div class="cr"><small>Credits</small><b>${fmt(r.credits)}</b><em>+${fmt(r.rate)}/s</em></div>
    <div class="ring" data-a="sun"><small>${r.starName} · ${STARS[r.star].name}</small><b>Ring ${r.seg}<span>/${SEGMENTS}</span></b><div class="bar"><i style="width:${(r.seg + (r.seg < SEGMENTS ? r.segHave / segmentNeed(r.seg).n : 0)) / SEGMENTS * 100}%"></i></div></div>
    <button class="hbtn" data-a="speed">${G.speed}×</button>`;
  $('#goal').innerHTML = `<small>${G.goal < GOALS.length ? 'NEXT' : 'RING'}</small><span>${goalText()}</span>`;
}
function statusTag(st) { return st === 'run' ? '<span class="st run">RUNNING</span>' : st === 'blocked' ? '<span class="st blocked">FULL</span>' : st === 'starved' ? '<span class="st starved">NEEDS INPUT</span>' : ''; }
function sheetHTML() {
  const r = R();
  if (ui.sel == null) return `<div class="miniinfo"><p>Tap a world to build on it. Drag to pan, pinch to zoom.</p>
      <button class="btn" data-a="center">Center</button><button class="btn gold" data-a="sun">Ring</button>${G.meta.systems > 1 || G.meta.schem ? '<button class="btn" data-a="schem">Schematics</button>' : ''}</div>`;
  if (ui.sel === 0) {
    const n = r.seg < SEGMENTS ? segmentNeed(r.seg) : null;
    return `<div class="sh-h"><div class="dot" style="background:radial-gradient(circle at 35% 35%,#fff,${STARS[r.star].col})"></div><div><h2>${r.starName}</h2><p>${STARS[r.star].name}. ${STARS[r.star].text}</p></div><button class="x" data-a="desel">✕</button></div>
      <div class="segs">${Array.from({ length: SEGMENTS }, (_, i) => `<i class="${i < r.seg ? 'done' : i === r.seg ? 'cur' : ''}" style="--c:${ITEMS[segmentNeed(i).item].col}"></i>`).join('')}</div>
      ${n ? `<div class="need"><span>Segment ${r.seg + 1} needs ${itemDot(n.item)} ${ITEMS[n.item].name}</span><b>${r.segHave}/${n.n}</b></div><div class="pbar"><i style="width:${r.segHave / n.n * 100}%;background:${ITEMS[n.item].col}"></i></div>` : '<p>The ring is closed.</p>'}
      <div class="kv"><span>Each segment speeds every station up</span><b>+${SEG_BONUS * 100}%  (now +${Math.round(r.seg * SEG_BONUS * 100)}%)</b></div>
      <div class="kv"><span>Finishing a segment pays</span><b>1.5× its value</b></div>
      <div class="kv"><span>Everything else delivered is sold</span><b>${Object.keys(ITEMS).map(k => `${ITEMS[k].name} ${ITEMS[k].value}`).join(' · ')}</b></div>
      <div class="kv"><span>Segments 1–6 · 7–14 · 15–24</span><b>Alloy · Parts · Cores</b></div>`;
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
      const ok = unlocked(r, id, lv()), c = buildCost(r, id);
      const sub = id === 'drill' ? `Mines ${ITEMS[B.res].name.toLowerCase()} here.` : M.text;
      h += `<div class="row"><div class="ic" style="background:${M.col}">${M.short}</div><div><h3>${M.name}</h3><p>${sub}</p>${ok ? '' : `<div class="lock">Unlocks at ring segment ${M.unlock}</div>`}</div>
        <button class="btn solid" data-a="build" data-v="${id}" ${ok && r.credits >= c ? '' : 'disabled'}>${fmt(c)}</button></div>`;
    }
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
function renderSheet(force) {
  const el = $('#sheet'), h = sheetHTML();
  if (!force && el._h === h) return; el._h = h; const st = el.scrollTop; el.innerHTML = h; el.scrollTop = st;
  el.classList.toggle('mini', ui.sel == null); el.hidden = ui.linkFrom != null;
}
function renderLink() {
  const el = $('#linkbar');
  if (ui.linkFrom == null) { el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = `<div>Tap a world (or the Sun) to send <b>${body(ui.linkFrom).name}</b>'s goods to it. Lanes only work within range, and worlds keep moving.</div><button class="btn" data-a="cancellink">Cancel</button>`;
}

// ============================ modals ============================
const INTRO = `<h2>ORBITAL</h2><p>You've arrived at a new star with one mining rig. Your job: build supply lanes between moving worlds, refine what they make, and feed it to the Sun to close a <b style="color:var(--gold)">ring</b> around it.</p>
  <p>Worlds orbit. A lane is fast when two worlds are close and slow when they drift apart. Out of range, it goes dark.</p>
  <p style="color:var(--mute);font-size:13px">Red rings mean a station is full. Amber means it's waiting for inputs. That's where your next fix is.</p>
  <button class="btn solid wide" data-a="close">Begin</button>`;
function ringClosed() {
  const r = R(), earn = 6 + Math.floor(Math.log10(Math.max(10, r.earned)) - 3);
  if (!r.paid) { r.paid = true; G.meta.schem += earn; G.meta.rings++; save(); }
  const opts = Object.keys(STARS).filter(k => k !== r.star).sort(() => Math.random() - 0.5).slice(0, 2);
  r.nextOpts = r.nextOpts || opts;
  modal(`<h2>RING CLOSED</h2><p>The ring around ${r.starName} hums to life. You earned <b style="color:var(--cyan)">${earn} schematics</b>, permanent upgrades for every system after this one.</p>
    <button class="btn wide" data-a="schem" style="margin-bottom:10px">Spend schematics (${G.meta.schem})</button>
    <div class="lbl">Jump to the next star</div><div class="stars">${r.nextOpts.map(k => `<button data-a="jump" data-v="${k}" style="--c:${STARS[k].col}"><i></i><div><b>${STARS[k].name}</b><span>${STARS[k].text}</span></div></button>`).join('')}</div>`, true);
}
function schemModal() {
  const back = R().seg >= SEGMENTS ? 'ringclosed' : 'close';
  modal(`<h2>SCHEMATICS · ${G.meta.schem}</h2><p>Permanent. They apply to every system from now on${R().seg >= SEGMENTS ? '' : ' (some from your next system)'}.</p>
    ${Object.entries(SCHEMATICS).map(([k, s]) => { const l = lv()[k] || 0, max = l >= s.max, c = s.cost(l); return `<div class="schem"><div><h3>${s.name}<span class="pips">${Array.from({ length: s.max }, (_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('')}</span></h3><p>${s.text}</p></div>
      ${max ? '<span class="lock">MAX</span>' : `<button class="btn go" data-a="buyschem" data-v="${k}" ${G.meta.schem >= c ? '' : 'disabled'}>${c} ◆</button>`}</div>`; }).join('')}
    <button class="btn wide" data-a="${back}" style="margin-top:12px">Done</button>`, back === 'ringclosed');
}

// ============================ actions ============================
const A = {
  close: () => close(),
  speed: () => { G.speed = G.speed === 1 ? 2 : G.speed === 2 ? 4 : 1; renderHud(); },
  sun: () => { ui.sel = 0; ui.follow = true; ui.buildOpen = false; renderSheet(true); },
  desel: () => { ui.sel = null; renderSheet(true); },
  center: () => { ui.follow = false; fitCam(); },
  buildopen: () => { ui.buildOpen = true; renderSheet(true); },
  build: id => { if (build(R(), ui.sel, id, lv())) { buzz(12); ui.buildOpen = false; toast(`${MOD[id].name.toUpperCase()} ONLINE`); } renderSheet(true); },
  up: i => { if (upgrade(R(), ui.sel, +i)) buzz(8); renderSheet(true); },
  scrap: i => { const b = body(ui.sel), m = b.mods[+i]; modal(`<h2>SCRAP ${MOD[m.id].name.toUpperCase()}?</h2><p>You get back ${fmt(MOD[m.id].cost * 0.4)} credits. Its stored goods stay.</p><button class="btn solid wide" data-a="scrapyes" data-v="${i}" style="margin-bottom:8px">Scrap it</button><button class="btn wide" data-a="close">Keep</button>`); },
  scrapyes: i => { scrap(R(), ui.sel, +i); close(); renderSheet(true); },
  haul: id => { if (addHauler(R(), +id)) buzz(8); renderSheet(true); },
  unlane: id => { removeLane(R(), +id); renderSheet(true); },
  link: () => { ui.linkFrom = ui.sel; renderLink(); renderSheet(true); },
  cancellink: () => { ui.linkFrom = null; renderLink(); renderSheet(true); },
  schem: () => schemModal(),
  ringclosed: () => ringClosed(),
  buyschem: k => { const s = SCHEMATICS[k], l = lv()[k] || 0; if (l >= s.max || G.meta.schem < s.cost(l)) return; G.meta.schem -= s.cost(l); lv()[k] = l + 1; save(); schemModal(); },
  jump: k => { G.meta.systems++; newRun(k); close(); save(); renderAll(); toast(`ARRIVED AT ${R().starName.toUpperCase()}`, 'gold'); },
};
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
  if (pinch && ptrs.size === 2) { const [a, b] = [...ptrs.values()]; cam.z = Math.max(0.35, Math.min(4, pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d)); return; }
  if (drag) { if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8) ui.follow = false; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved = Math.max(drag.moved, Math.hypot(dx, dy)); cam.x = drag.cx - dx / cam.z; cam.y = drag.cy - dy / cam.z; }
});
const up = e => { if (drag && drag.moved < 8 && ptrs.size === 1) tapWorld(hit(R(), cam, e.clientX, e.clientY)); ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; if (!ptrs.size) drag = null; };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); drag = null; pinch = null; });
cv.addEventListener('wheel', e => { cam.z = Math.max(0.35, Math.min(4, cam.z * (e.deltaY < 0 ? 1.12 : 0.89))); e.preventDefault(); }, { passive: false });

// ============================ loop ============================
let last = performance.now(), acc = 0, uiT = 0, saveT = 0;
function renderAll() { renderHud(); renderSheet(true); renderLink(); }
function frame(now) {
  const dt = Math.min(0.25, (now - last) / 1000); last = now;
  const r = R(), STEP = 1 / 30;
  acc += dt * G.speed; let n = 0;
  while (acc >= STEP && n++ < 40) { step(r, STEP, lv()); acc -= STEP; }
  for (const s of r.shots || []) s.age += dt; if (r.shots) r.shots = r.shots.filter(s => s.age < 0.6);
  while (r.events.length) { const ev = r.events.shift(); if (ev.k === 'seg') { toast(`SEGMENT ${ev.seg} FORGED · +${fmt(ev.bonus)}`, 'gold'); buzz([20, 40, 20]); for (const id of MOD_ORDER) if (MOD[id].unlock === ev.seg && !(id === 'fab' && lv().prefab)) setTimeout(() => toast(`${MOD[id].name.toUpperCase()} UNLOCKED`), 900); if (ev.seg >= SEGMENTS) setTimeout(ringClosed, 1200); } }
  if (ui.follow && ui.sel != null && !drag) { const [bx, by] = pos(r, body(ui.sel)), ty = by + (ui.sel === 0 ? 0.2 : 0.24) * cam.h / cam.z, k = 1 - Math.exp(-dt * 6); cam.x += (bx - cam.x) * k; cam.y += (ty - cam.y) * k; }
  draw(cv, r, lv(), cam, ui, now);
  uiT += dt; saveT += dt;
  if (uiT > 0.25) { uiT = 0; checkGoal(); renderHud(); if ($('#modal').hidden) renderSheet(); }
  if (saveT > 5) { saveT = 0; save(); }
  requestAnimationFrame(frame);
}

// ============================ boot ============================
function offline() {
  const away = (Date.now() - G.last) / 1000; if (away < 60 || R().seg >= SEGMENTS) return;
  const t = Math.min(away, 4 * 3600), c0 = R().credits, s0 = R().seg;
  fastForward(R(), t, lv()); R().events = [];
  const h = Math.floor(away / 3600), m = Math.floor(away % 3600 / 60);
  modal(`<h2>WELCOME BACK</h2><p>Your network ran for ${h ? h + 'h ' : ''}${m}m${away > t ? ' (4h max)' : ''} while you were gone.</p>
    <div class="kv"><span>Credits</span><b>+${fmt(R().credits - c0)}</b></div>${R().seg > s0 ? `<div class="kv"><span>Ring segments forged</span><b>+${R().seg - s0}</b></div>` : ''}
    <button class="btn solid wide" data-a="close" style="margin-top:12px">Resume</button>`);
}
resize(); load(); if (!cam.z || cam.z === 1) fitCam();
addEventListener('resize', resize);
renderAll(); offline();
if (!G.seenIntro) { G.seenIntro = true; save(); modal(INTRO); }
else if (R().seg >= SEGMENTS) ringClosed();
requestAnimationFrame(frame);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); else { offline(); last = performance.now(); } });
if ('serviceWorker' in navigator && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) navigator.serviceWorker.register('./sw.js').catch(() => {});
window.__OR = { get G() { return G; }, A, ui, cam, tapWorld, step: (s) => fastForward(R(), s, lv()), renderAll, save, newRun };
