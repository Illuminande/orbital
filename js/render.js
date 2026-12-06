import { ITEMS, BODY, STARS, QUIRKS } from './data.js';
import { pos, hubPos, beamAngle, rng, upRate } from './sim.js';

let bg = null, bgKey = '';
function starfield(w, h, seed) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), R = rng(seed);
  g.fillStyle = '#04060b'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 3; i++) { const x = R() * w, y = R() * h, r = (0.3 + R() * 0.5) * Math.max(w, h), gr = g.createRadialGradient(x, y, 0, x, y, r); const col = ['40,60,120', '70,40,110', '20,80,100'][i]; gr.addColorStop(0, `rgba(${col},.16)`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
  for (let i = 0; i < w * h / 900; i++) { const b = 90 + R() * 140, s = R() < 0.06 ? 2 : 1; g.fillStyle = `rgba(${b},${b},${b + 30},${0.4 + R() * 0.5})`; g.fillRect(R() * w, R() * h, s, s); }
  return c;
}
export const bodyRadius = b => BODY[b.type].r;

// packets travelling along each uplink: purely visual, driven by the live flow
const packets = new WeakMap();

export function draw(cv, G, sys, cam, ui, now, dtv) {
  const g = cv.getContext('2d'), W = cv.width, H = cv.height, dpr = cam.dpr, t = G.t + (ui.frac || 0);
  const key = W + 'x' + H + sys.seed; if (bgKey !== key) { bg = starfield(W, H, sys.seed); bgKey = key; }
  g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(bg, 0, 0);
  const z = cam.z * dpr, ox = W / 2 - cam.x * z, oy = H / 2 - cam.y * z;
  const S = (x, y) => [ox + x * z, oy + y * z];
  const ST = STARS[sys.star], Q = QUIRKS[sys.quirk];
  // orbits
  g.lineWidth = 1;
  for (const b of sys.bodies) {
    g.strokeStyle = b.parent != null ? 'rgba(160,190,255,.06)' : 'rgba(160,190,255,.09)';
    g.beginPath();
    if (b.parent != null) { const [px, py] = pos(sys, sys.bodies[b.parent], t), [sx, sy] = S(px, py); g.ellipse(sx, sy, b.r * z, b.r * 0.92 * z, 0, 0, 7); }
    else g.arc(ox, oy, b.r * z, 0, 7);
    g.stroke();
  }
  g.setLineDash([2 * dpr, 6 * dpr]); g.strokeStyle = 'rgba(111,214,255,.22)'; g.beginPath(); g.arc(ox, oy, sys.hub.r * z, 0, 7); g.stroke(); g.setLineDash([]);
  // pulsar beam
  if (ST.beam) {
    const th = beamAngle(t), L = 2000 * z;
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const s of [0, Math.PI]) { const a = th + s; const gr = g.createLinearGradient(ox, oy, ox + Math.cos(a) * L * 0.3, oy + Math.sin(a) * L * 0.3); gr.addColorStop(0, 'rgba(200,220,255,.5)'); gr.addColorStop(1, 'rgba(200,220,255,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(ox, oy); g.lineTo(ox + Math.cos(a - 0.06) * L, oy + Math.sin(a - 0.06) * L); g.lineTo(ox + Math.cos(a + 0.06) * L, oy + Math.sin(a + 0.06) * L); g.closePath(); g.fill(); }
    g.restore();
  }
  // uplinks
  const [hx, hy] = hubPos(sys, t), [hsx, hsy] = S(hx, hy);
  for (const b of sys.bodies) {
    if (!b.up) continue;
    const [x, y] = pos(sys, b, t), [sx, sy] = S(x, y), col = ITEMS[BODY[b.type].res].col, sel = ui.sel === b.id;
    const cap = upRate(G, sys, b, t), f = Math.min(1, (b.flow || 0) / Math.max(0.01, cap));
    if (b.cut) { g.setLineDash([3 * dpr, 5 * dpr]); g.strokeStyle = 'rgba(255,110,110,.45)'; g.lineWidth = 1 * dpr; }
    else { g.strokeStyle = col + (sel ? 'cc' : Math.round(40 + 120 * Math.min(1, cap / 6)).toString(16).padStart(2, '0')); g.lineWidth = (0.7 + Math.min(5, Math.log2(1 + cap)) * 0.55) * dpr; }
    g.beginPath(); g.moveTo(sx, sy); g.lineTo(hsx, hsy); g.stroke(); g.setLineDash([]);
    // packets: spawn at a rate tied to the real flow (log-scaled so huge flows stay readable)
    let P = packets.get(b); if (!P) { P = { list: [], acc: 0 }; packets.set(b, P); }
    if (!b.cut && dtv) { P.acc += dtv * Math.min(8, 0.6 + Math.log2(1 + (b.flow || 0))) * (b.flow > 0.01 ? 1 : 0); while (P.acc >= 1 && P.list.length < 40) { P.acc -= 1; P.list.push(0); } }
    const len = Math.hypot(hsx - sx, hsy - sy) / dpr, sp = dtv ? dtv * 90 / Math.max(30, len) : 0;
    g.save(); g.globalCompositeOperation = 'lighter';
    P.list = P.list.filter(k => k < 1);
    for (let i = 0; i < P.list.length; i++) {
      P.list[i] += sp; const k = P.list[i], px = sx + (hsx - sx) * k, py = sy + (hsy - sy) * k, r = (1.4 + f) * dpr;
      g.fillStyle = col + '40'; g.beginPath(); g.arc(px, py, r * 2.6, 0, 7); g.fill();
      g.fillStyle = col; g.beginPath(); g.arc(px, py, r, 0, 7); g.fill();
    }
    g.restore();
  }
  // the star
  const pulse = 1 + Math.sin(now / 600) * 0.04, sr = 22 * z * pulse;
  const flare = Q.flare && sys.bodies.some(b => b.cut === 'flare');
  g.save(); g.globalCompositeOperation = 'lighter';
  let gr = g.createRadialGradient(ox, oy, 0, ox, oy, sr * (flare ? 9 : 4.5)); gr.addColorStop(0, `rgba(${ST.glow},${flare ? .9 : .55})`); gr.addColorStop(0.3, `rgba(${ST.glow},${flare ? .35 : .18})`); gr.addColorStop(1, `rgba(${ST.glow},0)`);
  g.fillStyle = gr; g.beginPath(); g.arc(ox, oy, sr * (flare ? 9 : 4.5), 0, 7); g.fill(); g.restore();
  gr = g.createRadialGradient(ox - sr * 0.3, oy - sr * 0.3, 0, ox, oy, sr); gr.addColorStop(0, '#fffbea'); gr.addColorStop(0.5, ST.col); gr.addColorStop(1, ST.col + '00');
  g.fillStyle = gr; g.beginPath(); g.arc(ox, oy, sr, 0, 7); g.fill();
  // worlds
  for (const b of sys.bodies) {
    const [x, y] = pos(sys, b, t), [sx, sy] = S(x, y), B = BODY[b.type], r = Math.max((B.moon ? 2.6 : 5) * dpr, B.r * z);
    const la = Math.atan2(-y, -x), lx = sx + Math.cos(la) * r * 0.45, ly = sy + Math.sin(la) * r * 0.45;
    const pg = g.createRadialGradient(lx, ly, r * 0.1, sx, sy, r); pg.addColorStop(0, B.col); pg.addColorStop(1, B.col2);
    g.globalAlpha = b.ex ? 1 : 0.55;
    g.fillStyle = pg; g.beginPath(); g.arc(sx, sy, r, 0, 7); g.fill();
    if (b.type === 'gas') { g.save(); g.beginPath(); g.arc(sx, sy, r, 0, 7); g.clip(); g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = r * 0.18; for (const k of [-0.45, 0, 0.4]) { g.beginPath(); g.moveTo(sx - r, sy + k * r); g.lineTo(sx + r, sy + k * r + r * 0.12); g.stroke(); } g.restore(); }
    g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.arc(sx, sy, r, la + Math.PI / 2, la + Math.PI * 1.5); g.fill();
    g.globalAlpha = 1;
    if (b.ex) {
      // buffer gauge: how full this world's store is
      const fill = b.buf / (40 * 2 ** (b.bl - 1)), rr = r + 5 * dpr;
      g.lineWidth = 2.2 * dpr; g.strokeStyle = 'rgba(255,255,255,.1)'; g.beginPath(); g.arc(sx, sy, rr, 0, 7); g.stroke();
      g.strokeStyle = fill > 0.9 ? '#ff6b6b' : fill > 0.6 ? '#ffbe55' : ITEMS[B.res].col;
      g.beginPath(); g.arc(sx, sy, rr, -Math.PI / 2, -Math.PI / 2 + Math.max(0.05, fill) * Math.PI * 2); g.stroke();
    } else if (ui.showClaim) {
      g.setLineDash([2 * dpr, 3 * dpr]); g.strokeStyle = 'rgba(111,214,255,.5)'; g.lineWidth = 1 * dpr; g.beginPath(); g.arc(sx, sy, r + 5 * dpr, 0, 7); g.stroke(); g.setLineDash([]);
    }
    if (ui.sel === b.id) { g.strokeStyle = '#fff'; g.lineWidth = 1.5 * dpr; g.setLineDash([3 * dpr, 3 * dpr]); g.beginPath(); g.arc(sx, sy, r + 12 * dpr, now / 900, now / 900 + 7); g.stroke(); g.setLineDash([]); }
    const showName = ui.allNames || cam.z > 0.95 || ui.sel === b.id;
    if (showName && (b.parent == null || cam.z > 1.3 || ui.sel === b.id)) { g.font = `600 ${10 * dpr}px "Chakra Petch", sans-serif`; g.textAlign = 'center'; g.fillStyle = ui.sel === b.id ? '#fff' : b.ex ? 'rgba(200,215,240,.75)' : 'rgba(200,215,240,.4)'; g.fillText(b.name.toUpperCase(), sx, sy + r + 17 * dpr); }
  }
  // the Hub: a rotating ring station
  const hr = 9 * Math.max(0.8, z / dpr) * dpr, rot = now / 2500;
  g.save(); g.globalCompositeOperation = 'lighter';
  gr = g.createRadialGradient(hsx, hsy, 0, hsx, hsy, hr * 3); gr.addColorStop(0, 'rgba(111,214,255,.35)'); gr.addColorStop(1, 'rgba(111,214,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(hsx, hsy, hr * 3, 0, 7); g.fill(); g.restore();
  g.strokeStyle = ui.sel === 'hub' ? '#fff' : '#6fd6ff'; g.lineWidth = 2 * dpr;
  g.beginPath(); for (let i = 0; i <= 6; i++) { const a = rot + i * Math.PI / 3; g[i ? 'lineTo' : 'moveTo'](hsx + Math.cos(a) * hr, hsy + Math.sin(a) * hr); } g.stroke();
  g.fillStyle = '#0a1622'; g.beginPath(); g.arc(hsx, hsy, hr * 0.5, 0, 7); g.fill(); g.strokeStyle = '#6fd6ff'; g.lineWidth = 1.2 * dpr; g.stroke();
  g.fillStyle = '#6fd6ff'; for (let i = 0; i < 3; i++) { const a = -rot * 2 + i * 2.094; g.beginPath(); g.arc(hsx + Math.cos(a) * hr * 0.5, hsy + Math.sin(a) * hr * 0.5, 1.4 * dpr, 0, 7); g.fill(); }
  g.font = `700 ${9 * dpr}px "Chakra Petch", sans-serif`; g.textAlign = 'center'; g.fillStyle = 'rgba(111,214,255,.85)'; g.fillText('HUB', hsx, hsy - hr - 6 * dpr);
}
export function hit(G, sys, cam, px, py) {
  const z = cam.z, ox = cam.w / 2 - cam.x * z, oy = cam.h / 2 - cam.y * z, t = G.t;
  const [hx, hy] = hubPos(sys, t);
  let best = Math.hypot(ox + hx * z - px, oy + hy * z - py) < 26 ? 'hub' : null, bd = best ? 12 : 1e9;
  for (const b of sys.bodies) {
    const [x, y] = pos(sys, b, t), sx = ox + x * z, sy = oy + y * z, d = Math.hypot(sx - px, sy - py), lim = bodyRadius(b) * z + 18;
    if (d < lim && d < bd) { bd = d; best = b.id; }
  }
  return best;
}
