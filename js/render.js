import { ITEMS, BODY, MOD, STARS, SEGMENTS, segmentNeed, HEART_STAGES, heartNeed } from './data.js';
import { pos, range, beamAngle, rng } from './world.js';

let bg = null, bgKey = '';
function starfield(w, h, seed) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), R = rng(seed);
  g.fillStyle = '#04060b'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 3; i++) { const x = R() * w, y = R() * h, r = (0.3 + R() * 0.5) * Math.max(w, h), gr = g.createRadialGradient(x, y, 0, x, y, r); const col = ['40,60,120', '70,40,110', '20,80,100'][i]; gr.addColorStop(0, `rgba(${col},.16)`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
  for (let i = 0; i < w * h / 900; i++) { const b = 90 + R() * 140, s = R() < 0.06 ? 2 : 1; g.fillStyle = `rgba(${b},${b},${b + 30},${0.4 + R() * 0.5})`; g.fillRect(R() * w, R() * h, s, s); }
  return c;
}
export const bodyRadius = b => b.type === 'sun' ? 22 : BODY[b.type].r;

export function draw(cv, run, meta, cam, ui, now) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height, dpr = cam.dpr;
  const key = W + 'x' + H + run.seed; if (bgKey !== key) { bg = starfield(W, H, run.seed); bgKey = key; }
  g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(bg, 0, 0);
  const z = cam.z * dpr, ox = W / 2 - cam.x * z, oy = H / 2 - cam.y * z;
  const S = (x, y) => [ox + x * z, oy + y * z];
  const ST = STARS[run.star];
  // orbits
  g.lineWidth = 1;
  for (const b of run.bodies) {
    if (b.type === 'sun') continue;
    g.strokeStyle = b.parent != null ? 'rgba(160,190,255,.06)' : 'rgba(160,190,255,.09)';
    g.beginPath();
    if (b.parent != null) { const [px, py] = pos(run, run.bodies[b.parent]), [sx, sy] = S(px, py); g.ellipse(sx, sy, b.r * z, b.r * 0.92 * z, 0, 0, 7); }
    else g.arc(ox, oy, b.r * z, 0, 7);
    g.stroke();
  }
  // pulsar beam
  if (ST.beam) {
    const th = beamAngle(run), L = 2000 * z;
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const s of [1, -1]) { const a = th + (s < 0 ? Math.PI : 0); const gr = g.createLinearGradient(ox, oy, ox + Math.cos(a) * L * 0.3, oy + Math.sin(a) * L * 0.3); gr.addColorStop(0, 'rgba(200,220,255,.5)'); gr.addColorStop(1, 'rgba(200,220,255,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(ox, oy); g.lineTo(ox + Math.cos(a - 0.06) * L, oy + Math.sin(a - 0.06) * L); g.lineTo(ox + Math.cos(a + 0.06) * L, oy + Math.sin(a + 0.06) * L); g.closePath(); g.fill(); }
    g.restore();
  }
  // link mode range
  if (ui.linkFrom != null) {
    const [x, y] = pos(run, run.bodies[ui.linkFrom]), [sx, sy] = S(x, y);
    g.setLineDash([4 * dpr, 6 * dpr]); g.strokeStyle = 'rgba(111,214,255,.5)'; g.lineWidth = 1.2 * dpr; g.beginPath(); g.arc(sx, sy, range(meta) * z, 0, 7); g.stroke(); g.setLineDash([]);
    g.fillStyle = 'rgba(111,214,255,.04)'; g.fill();
  }
  // lanes
  for (const L of run.lanes) {
    const [x1, y1] = pos(run, run.bodies[L.a]), [x2, y2] = pos(run, run.bodies[L.b]);
    const [a1, b1] = S(x1, y1), [a2, b2] = S(x2, y2);
    const sel = ui.sel === L.a || ui.sel === L.b;
    if (!L.ok) { g.setLineDash([3 * dpr, 5 * dpr]); g.strokeStyle = L.why === 'beam' ? 'rgba(220,230,255,.55)' : 'rgba(255,90,90,.35)'; g.lineWidth = 1 * dpr; }
    else { const busy = Math.min(1, L.flow / 20); g.strokeStyle = `rgba(111,214,255,${0.16 + busy * 0.3 + (sel ? 0.25 : 0)})`; g.lineWidth = (0.8 + Math.min(4, L.haul) * 0.45) * dpr; }
    g.beginPath(); g.moveTo(a1, b1); g.lineTo(a2, b2); g.stroke(); g.setLineDash([]);
    // direction chevron at midpoint
    const mx = (a1 + a2) / 2, my = (b1 + b2) / 2, an = Math.atan2(b2 - b1, a2 - a1), cs = 4 * dpr;
    g.fillStyle = L.ok ? 'rgba(111,214,255,.6)' : 'rgba(255,120,120,.4)';
    g.beginPath(); g.moveTo(mx + Math.cos(an) * cs, my + Math.sin(an) * cs); g.lineTo(mx + Math.cos(an + 2.5) * cs, my + Math.sin(an + 2.5) * cs); g.lineTo(mx + Math.cos(an - 2.5) * cs, my + Math.sin(an - 2.5) * cs); g.fill();
  }
  // pods
  g.save(); g.globalCompositeOperation = 'lighter';
  for (const L of run.lanes) {
    const [x1, y1] = pos(run, run.bodies[L.a]), [x2, y2] = pos(run, run.bodies[L.b]);
    for (const p of L.pods) {
      const k = Math.min(1, p.age / p.dur), [sx, sy] = S(x1 + (x2 - x1) * k, y1 + (y2 - y1) * k), col = ITEMS[p.item].col, r = (1.6 + Math.min(3, p.n) * 0.4) * dpr;
      g.fillStyle = col + '40'; g.beginPath(); g.arc(sx, sy, r * 2.6, 0, 7); g.fill();
      g.fillStyle = col; g.beginPath(); g.arc(sx, sy, r, 0, 7); g.fill();
    }
  }
  for (const s of run.shots || []) {
    const [x1, y1] = pos(run, run.bodies[s.from]), k = Math.min(1, s.age / 0.6), [sx, sy] = S(x1 * (1 - k), y1 * (1 - k));
    g.strokeStyle = ITEMS[s.item].col; g.lineWidth = 2 * dpr; g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx + x1 * z * 0.06, sy + y1 * z * 0.06); g.stroke();
  }
  g.restore();
  // the sun
  const pulse = 1 + Math.sin(now / 600) * 0.04, sr = 22 * z * pulse;
  g.save(); g.globalCompositeOperation = 'lighter';
  let gr = g.createRadialGradient(ox, oy, 0, ox, oy, sr * 4.5); gr.addColorStop(0, `rgba(${ST.glow},.55)`); gr.addColorStop(0.3, `rgba(${ST.glow},.18)`); gr.addColorStop(1, `rgba(${ST.glow},0)`);
  g.fillStyle = gr; g.beginPath(); g.arc(ox, oy, sr * 4.5, 0, 7); g.fill(); g.restore();
  gr = g.createRadialGradient(ox - sr * 0.3, oy - sr * 0.3, 0, ox, oy, sr); gr.addColorStop(0, '#fffbea'); gr.addColorStop(0.5, ST.col); gr.addColorStop(1, ST.col + '00');
  g.fillStyle = gr; g.beginPath(); g.arc(ox, oy, sr, 0, 7); g.fill();
  // the ring around the sun
  const rr = 38 * z, seg = (Math.PI * 2) / SEGMENTS, rot = now / 20000;
  for (let i = 0; i < SEGMENTS; i++) {
    const a0 = rot + i * seg + 0.035, a1 = rot + (i + 1) * seg - 0.035;
    g.lineWidth = Math.max(3, 5 * z * 0.7) * dpr * 0.8;
    g.strokeStyle = 'rgba(255,210,120,.08)'; g.beginPath(); g.arc(ox, oy, rr, a0, a1); g.stroke();
    if (i < run.seg) { g.strokeStyle = '#ffd27a'; g.shadowColor = '#ffb347'; g.shadowBlur = 8 * dpr; g.beginPath(); g.arc(ox, oy, rr, a0, a1); g.stroke(); g.shadowBlur = 0; }
    else if (i === run.seg) { const need = segmentNeed(run, i), f = run.segHave / need.n; g.strokeStyle = ITEMS[need.item].col; g.beginPath(); g.arc(ox, oy, rr, a0, a0 + (a1 - a0) * f); g.stroke(); g.strokeStyle = ITEMS[need.item].col + '55'; g.lineWidth = 1 * dpr; g.beginPath(); g.arc(ox, oy, rr, a0, a1); g.stroke(); }
  }
  // bodies
  for (const b of run.bodies) {
    if (b.type === 'sun') continue;
    const [x, y] = pos(run, b), [sx, sy] = S(x, y), B = BODY[b.type], r = Math.max(3 * dpr, B.r * z);
    if (b.st === 'blocked' || b.st === 'starved') {
      const col = b.st === 'blocked' ? '255,80,80' : '255,190,80', a = 0.35 + Math.sin(now / 220) * 0.2;
      g.strokeStyle = `rgba(${col},${a})`; g.lineWidth = 2 * dpr; g.beginPath(); g.arc(sx, sy, r + 7 * dpr, 0, 7); g.stroke();
    }
    // light comes from the sun
    const la = Math.atan2(-y, -x), lx = sx + Math.cos(la) * r * 0.45, ly = sy + Math.sin(la) * r * 0.45;
    const pg = g.createRadialGradient(lx, ly, r * 0.1, sx, sy, r); pg.addColorStop(0, B.col); pg.addColorStop(1, B.col2);
    g.fillStyle = pg; g.beginPath(); g.arc(sx, sy, r, 0, 7); g.fill();
    if (b.type === 'gas') { g.save(); g.beginPath(); g.arc(sx, sy, r, 0, 7); g.clip(); g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = r * 0.18; for (const k of [-0.45, 0, 0.4]) { g.beginPath(); g.moveTo(sx - r, sy + k * r); g.lineTo(sx + r, sy + k * r + r * 0.12); g.stroke(); } g.restore(); }
    // night side
    g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.arc(sx, sy, r, la + Math.PI / 2, la + Math.PI * 1.5); g.fill();
    // station pips
    b.mods.forEach((m, i) => {
      const a = -Math.PI / 2 + (i - (b.mods.length - 1) / 2) * 0.55, d = r + 6 * dpr, px = sx + Math.cos(a) * d, py = sy + Math.sin(a) * d, s = 3.2 * dpr;
      g.fillStyle = '#0a0f18'; g.fillRect(px - s - dpr, py - s - dpr, s * 2 + 2 * dpr, s * 2 + 2 * dpr);
      g.fillStyle = MOD[m.id].col; g.fillRect(px - s, py - s, s * 2, s * 2);
      if (m.st === 'blocked') { g.fillStyle = '#ff5050'; g.fillRect(px - s, py + s - dpr, s * 2, dpr * 1.5); }
    });
    // selection / link targets
    if (ui.sel === b.id) { g.strokeStyle = '#fff'; g.lineWidth = 1.5 * dpr; g.setLineDash([3 * dpr, 3 * dpr]); g.beginPath(); g.arc(sx, sy, r + 12 * dpr, now / 900, now / 900 + 7); g.stroke(); g.setLineDash([]); }
    const showName = ui.allNames || cam.z > 0.95 || ui.sel === b.id || (ui.linkFrom != null && b.parent == null);
    if (showName) { g.font = `600 ${10 * dpr}px "Chakra Petch", sans-serif`; g.textAlign = 'center'; g.fillStyle = ui.sel === b.id ? '#fff' : 'rgba(200,215,240,.7)'; g.fillText(b.name.toUpperCase(), sx, sy + r + 16 * dpr); }
  }
  if (ui.linkFrom != null) {
    const [x0, y0] = pos(run, run.bodies[ui.linkFrom]);
    for (const b of run.bodies) { if (b.id === ui.linkFrom) continue; const [x, y] = pos(run, b), d = Math.hypot(x - x0, y - y0), [sx, sy] = S(x, y), ok = d <= range(meta);
      g.font = `700 ${10 * dpr}px "Chakra Petch", sans-serif`; g.textAlign = 'center'; g.fillStyle = ok ? '#6fd6ff' : 'rgba(255,110,110,.8)'; g.fillText(Math.round(d) + '', sx, sy - bodyRadius(b) * z - 8 * dpr); }
  }
}
export function hit(run, cam, px, py) {
  // px,py in CSS pixels relative to canvas
  const z = cam.z, ox = cam.w / 2 - cam.x * z, oy = cam.h / 2 - cam.y * z;
  let best = null, bd = 1e9;
  for (const b of run.bodies) {
    const [x, y] = pos(run, b), sx = ox + x * z, sy = oy + y * z, d = Math.hypot(sx - px, sy - py), lim = bodyRadius(b) * z + 18;
    if (d < lim && d < bd) { bd = d; best = b.id; }
  }
  return best;
}

// ============================ the cluster map ============================
export function clusterXY(cam, s, C) {
  // portrait screen: if the cluster is wider than tall, turn it on its side
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const t of C.stars) { x0 = Math.min(x0, t.x); x1 = Math.max(x1, t.x); y0 = Math.min(y0, t.y); y1 = Math.max(y1, t.y); }
  const turn = x1 - x0 > (y1 - y0) * 1.1, X = t => turn ? t.y : t.x, Y = t => turn ? -t.x : t.y;
  const bx0 = turn ? y0 : x0, bx1 = turn ? y1 : x1, by0 = turn ? -x1 : y0, by1 = turn ? -x0 : y1;
  const top = 185, bot = cam.mapBot || cam.h * 0.5 - 40, padX = 64, k = Math.min((cam.w - padX * 2) / Math.max(0.5, bx1 - bx0), (bot - top) / Math.max(0.5, by1 - by0));
  return [cam.w / 2 + (X(s) - (bx0 + bx1) / 2) * k, (top + bot) / 2 + (Y(s) - (by0 + by1) / 2) * k];
}
export function drawCluster(cv, C, cam, ui, now) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height, dpr = cam.dpr;
  const key = W + 'x' + H + 'cl'; if (bgKey !== key) { bg = starfield(W, H, C.seed || 7); bgKey = key; }
  g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(bg, 0, 0);
  const P = s => clusterXY(cam, s, C).map(v => v * dpr);
  const font = (w, px) => `${w} ${px * dpr}px "Chakra Petch", sans-serif`;
  // routes between neighbours
  g.lineWidth = 1 * dpr;
  for (const s of C.stars) for (const n of s.nb) if (n > s.id) {
    const [x1, y1] = P(s), [x2, y2] = P(C.stars[n]);
    const known = s.sys || C.stars[n].sys;
    g.strokeStyle = known ? 'rgba(160,190,255,.28)' : 'rgba(160,190,255,.13)'; g.setLineDash([2 * dpr, 5 * dpr]);
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.setLineDash([]);
  }
  // jump links (offset so a↔b pairs don't overlap)
  const linkGeom = L => { const [x1, y1] = P(C.stars[L.a]), [x2, y2] = P(C.stars[L.b]), an = Math.atan2(y2 - y1, x2 - x1), o = 5 * dpr, nx = -Math.sin(an) * o, ny = Math.cos(an) * o; return [x1 + nx, y1 + ny, x2 + nx, y2 + ny]; };
  const pairs = {};
  for (const L of C.links) {
    const k = L.a + '-' + L.b, idx = pairs[k] = (pairs[k] || 0) + 1;
    let [x1, y1, x2, y2] = linkGeom(L); const an = Math.atan2(y2 - y1, x2 - x1), sh = (idx - 1) * 4 * dpr; x1 -= Math.sin(an) * sh; y1 += Math.cos(an) * sh; x2 -= Math.sin(an) * sh; y2 += Math.cos(an) * sh;
    const col = ITEMS[L.item].col, sel = ui.mapSel === L.a || ui.mapSel === L.b;
    g.strokeStyle = col + (L.st === 'run' ? 'aa' : '44'); g.lineWidth = (1.2 + Math.min(4, L.haul) * 0.5 + (sel ? 0.8 : 0)) * dpr;
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const p of L.pods) { const k2 = Math.min(1, p.age / p.dur), px = x1 + (x2 - x1) * k2, py = y1 + (y2 - y1) * k2; g.fillStyle = col + '44'; g.beginPath(); g.arc(px, py, 6 * dpr, 0, 7); g.fill(); g.fillStyle = col; g.beginPath(); g.arc(px, py, 2.6 * dpr, 0, 7); g.fill(); }
    g.restore();
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, cs = 5 * dpr; g.fillStyle = col;
    g.beginPath(); g.moveTo(mx + Math.cos(an) * cs, my + Math.sin(an) * cs); g.lineTo(mx + Math.cos(an + 2.5) * cs, my + Math.sin(an + 2.5) * cs); g.lineTo(mx + Math.cos(an - 2.5) * cs, my + Math.sin(an - 2.5) * cs); g.fill();
  }
  // stars
  for (const s of C.stars) {
    const [x, y] = P(s), sel = ui.mapSel === s.id, pulse = 1 + Math.sin(now / 700 + s.id) * 0.05;
    const target = ui.jumpFrom != null && ui.jumpFrom !== s.id && C.stars[ui.jumpFrom].nb.includes(s.id) && (s.type === 'heart' || (s.sys && s.sys.bodies.some(b => b.mods.some(m => m.id === 'gate'))));
    if (s.type === 'heart') {
      const r = 20 * dpr * pulse, st = C.heart.stage;
      g.save(); g.globalCompositeOperation = 'lighter';
      let gr = g.createRadialGradient(x, y, 0, x, y, r * 4); gr.addColorStop(0, 'rgba(200,160,255,.45)'); gr.addColorStop(1, 'rgba(200,160,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r * 4, 0, 7); g.fill(); g.restore();
      gr = g.createRadialGradient(x - r * .3, y - r * .3, 0, x, y, r); gr.addColorStop(0, '#fff'); gr.addColorStop(0.5, '#c79bff'); gr.addColorStop(1, '#3a1a6a'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      const seg = Math.PI * 2 / HEART_STAGES;
      for (let i = 0; i < HEART_STAGES; i++) { g.strokeStyle = i < st ? '#f4f0ff' : i === st ? ITEMS[heartNeed(i).item].col + '88' : 'rgba(255,255,255,.1)'; g.lineWidth = 3 * dpr; g.beginPath(); g.arc(x, y, r + 9 * dpr, -Math.PI / 2 + i * seg + 0.06, -Math.PI / 2 + (i + 1) * seg - 0.06); g.stroke(); }
    } else {
      const ST = STARS[s.type], known = !!s.sys, r = (known ? 11 : 7) * dpr * pulse;
      g.save(); g.globalCompositeOperation = 'lighter';
      const gr = g.createRadialGradient(x, y, 0, x, y, r * (known ? 4 : 2.5)); gr.addColorStop(0, `rgba(${ST.glow},${known ? .5 : .18})`); gr.addColorStop(1, `rgba(${ST.glow},0)`);
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r * 4, 0, 7); g.fill(); g.restore();
      g.fillStyle = known ? ST.col : `rgba(${ST.glow},.45)`; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      if (known) {
        const f = s.sys.seg / SEGMENTS;
        g.strokeStyle = 'rgba(255,210,120,.15)'; g.lineWidth = 3 * dpr; g.beginPath(); g.arc(x, y, r + 7 * dpr, 0, 7); g.stroke();
        g.strokeStyle = s.lit ? '#ffd27a' : '#e8b85a'; if (s.lit) { g.shadowColor = '#ffb347'; g.shadowBlur = 10 * dpr; }
        g.beginPath(); g.arc(x, y, r + 7 * dpr, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); g.stroke(); g.shadowBlur = 0;
        if (s.sys.bodies.some(b => b.mods.some(m => m.id === 'gate'))) { g.strokeStyle = '#c79bff'; g.lineWidth = 1.5 * dpr; g.beginPath(); g.arc(x, y, r + 13 * dpr, 0, 7); g.stroke(); }
      }
      if (C.cur === s.id && known) { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x, y - r - 24 * dpr); g.lineTo(x - 5 * dpr, y - r - 32 * dpr); g.lineTo(x + 5 * dpr, y - r - 32 * dpr); g.fill(); }
    }
    if (sel || target) { g.strokeStyle = target ? '#6fd6ff' : '#fff'; g.lineWidth = 1.5 * dpr; g.setLineDash([3 * dpr, 3 * dpr]); g.beginPath(); g.arc(x, y, 24 * dpr, now / 900, now / 900 + 7); g.stroke(); g.setLineDash([]); }
    g.textAlign = 'center';
    const known = s.sys || s.type === 'heart';
    g.font = font(700, known ? 11 : 9); g.fillStyle = known ? '#e6eefc' : 'rgba(200,215,240,.45)';
    g.fillText(known ? s.name.toUpperCase() : STARS[s.type].name.toUpperCase() + ' ?', x, y + (known ? 32 : 22) * dpr);
    if (known) { g.font = font(500, 9); g.fillStyle = 'rgba(160,180,215,.75)'; g.fillText(s.type === 'heart' ? `STAGE ${C.heart.stage}/${HEART_STAGES}` : s.lit ? 'LIT' : `RING ${s.sys.seg}/${SEGMENTS}`, x, y + 43 * dpr); }
  }
}
export function hitCluster(C, cam, px, py) {
  let best = null, bd = 34;
  for (const s of C.stars) { const [x, y] = clusterXY(cam, s, C), d = Math.hypot(x - px, y - py); if (d < bd) { bd = d; best = s.id; } }
  return best;
}
