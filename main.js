import { Sim, SCENES } from './sim.js?v=6';
import { Renderer } from './render.js?v=6';
const $ = q => document.querySelector(q), canvas = $('#c');
const NIGHT = 8000, KEEP = 160, EVERY = 250, PER_HOUR = 800, MAX_AWAY = 14000;
let R, sim, scene, tool = 'dig', speed = 1, hist = [], view = null, viewArr, away = null, before = null, noticeT = 0;
const cam = { x: 0, y: 0, s: 1 };
const say = (t, ms = 4000) => { $('#note').textContent = t; $('#note').classList.toggle('on', !!t); clearTimeout(noticeT); if (t && ms) noticeT = setTimeout(() => say(''), ms); };

// ---------- storage ----------
const db = new Promise(res => { try { const r = indexedDB.open('crick-lab', 1); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); } catch { res(null); } });
const put = async (k, v) => { const d = await db; if (d) try { d.transaction('s', 'readwrite').objectStore('s').put(v, k); } catch { /* storage full or blocked */ } };
const get = async k => { const d = await db; if (!d) return null; return new Promise(r => { const q = d.transaction('s').objectStore('s').get(k); q.onsuccess = () => r(q.result); q.onerror = () => r(null); }); };
let lastHist = 0, leftAt = 0;
function save(full) {
  if (!sim || away) return;
  put('now-' + scene, { t: Date.now(), seed: sim.seed, cx: sim.cx, mean: sim.mean, flow: sim.flow, snap: sim.snapshot() });
  if (full || Date.now() - lastHist > 60000) { lastHist = Date.now(); put('hist-' + scene, hist); }
}

// ---------- world ----------
async function open(name, fresh) {
  const mine = opening = {};
  scene = name; sim = null; view = null; away = null; before = null; hist = []; held = null;
  history.replaceState(null, '', '#' + name);
  document.body.dataset.scene = name;
  for (const b of document.querySelectorAll('[data-scene-btn]')) b.setAttribute('aria-pressed', b.dataset.sceneBtn === name);
  const s = fresh ? null : await get('now-' + name), hs = s ? await get('hist-' + name) : null;
  if (opening !== mine) return;
  const n = new Sim(name, s ? s.seed : (Math.random() * 1e9) | 0);
  if (s) { n.cx = s.cx; n.mean = s.mean; n.restore(s.snap); if (!s.snap.ends) { n.level(); for (let k = 0; k < 900; k++) n.step(); } n.flow = s.flow; hist = (hs || []).filter(k => k.step <= n.step_); }
  if (!s) for (let k = 0; k < 1100; k++) n.step();
  sim = n; if (!hist.length) hist.push(sim.snapshot());
  $('#flow').value = sim.flow; fit(); seedParticles(); setTool(name === 'rocks' ? 'rock' : 'dig'); setSpeed(1); timeline();
  if (s) returned(s.t);
  else say(name === 'rocks' ? 'Drag a rock. Tap the creek to drop a new one.' : 'Drag to cut a channel and see if the river takes it.', 7000);
}
let opening = null;
function returned(t) {
  const hrs = (Date.now() - t) / 3.6e6;
  if (hrs > 1 / 6) leave(Math.min(MAX_AWAY, Math.max(800, hrs * PER_HOUR)), hrs < 1 ? `${Math.round(hrs * 60)} minutes` : hrs < 48 ? `${Math.round(hrs)} hours` : `${Math.round(hrs / 24)} days`);
}
function leave(steps, label) {
  if (!sim || away) return;
  drop(); showNow(); before = sim.snapshot(); record(before);
  away = { from: sim.step_, to: sim.step_ + Math.round(steps), label };
  document.body.classList.add('away'); say(`Away ${label}. The water kept working.`, 0);
}
function record(s) {
  if (hist.length && hist[hist.length - 1].step >= s.step) hist.pop();
  hist.push(s);
  if (hist.length > KEEP) hist = hist.filter((_, i) => i === 0 || i > KEEP - 40 || i % 2 === 0);
  timeline();
}
function advance() {
  sim.step();
  if (sim.step_ % 6500 === 4000) sim.startFlood();
  if (sim.step_ % EVERY === 0) record(sim.snapshot());
}

// ---------- timeline ----------
const range = $('#time');
function timeline() { range.max = Math.max(1, hist.length); if (!view) range.value = range.max; }
function show(s) {
  const N = sim.N; view = s;
  viewArr ??= {}; if (!viewArr.z || viewArr.z.length !== N) for (const k of ['z', 'h', 'veg', 'reed', 'tree', 'mud', 'u', 'v']) viewArr[k] = new Float32Array(N);
  for (let i = 0; i < N; i++) { viewArr.z[i] = s.z[i] / 5000; viewArr.h[i] = s.h[i] / 100; viewArr.veg[i] = Math.min(1, s.veg[i] / (s.vq || 255)); viewArr.reed[i] = s.reed ? s.reed[i] / 255 : 0; viewArr.tree[i] = s.tree ? s.tree[i] / 255 : 0; }
  document.body.classList.add('past');
}
function showNow() { view = null; document.body.classList.remove('past'); timeline(); }
range.addEventListener('input', () => { if (!sim) return; const i = +range.value; if (i >= hist.length) showNow(); else show(hist[i]); });
$('#now').onclick = showNow;
$('#fork').onclick = () => { const s = view; if (!s) return; hist = hist.filter(k => k.step <= s.step); sim.restore(s); before = null; document.body.classList.remove('compare'); showNow(); say('Time restarts from here.'); save(true); };
const cmp = $('#compare');
cmp.addEventListener('pointerdown', e => { e.preventDefault(); try { cmp.setPointerCapture(e.pointerId); } catch { /* synthetic event */ } if (before) show(before); });
for (const k of ['pointerup', 'pointercancel']) cmp.addEventListener(k, showNow);

// ---------- camera ----------
function fit(keep) {
  const zoom = keep === true && cam.min ? cam.s / cam.min : 1, at = { x: cam.x, y: cam.y };
  const d = Math.min(2, devicePixelRatio || 1); canvas.width = innerWidth * d; canvas.height = innerHeight * d;
  if (!sim) return;
  const a = canvas.width / (sim.W - 3), b = canvas.height / (sim.H - 5); cam.min = Math.min(a, b);
  cam.s = cam.min * zoom; cam.x = zoom > 1 ? at.x : sim.W / 2; cam.y = zoom > 1 ? at.y : sim.H / 2; clampCam();
}
function clampCam() {
  cam.s = Math.max(cam.min, Math.min(cam.min * 7, cam.s));
  const hx = canvas.width / cam.s / 2, hy = canvas.height / cam.s / 2, c = (v, h, L) => h * 2 >= L ? L / 2 : Math.max(h + 1.2, Math.min(L - h - 2.2, v));
  cam.x = c(cam.x, hx, sim.W); cam.y = c(cam.y, hy, sim.H);
}
const world = (px, py) => { const d = canvas.width / innerWidth; return { x: (px * d - canvas.width / 2) / cam.s + cam.x, y: (py * d - canvas.height / 2) / cam.s + cam.y }; };
addEventListener('resize', () => fit(true)); // a sliding browser toolbar must not reset the zoom
function zoomBy(f) { if (!sim) return; cam.s *= f; clampCam(); }
$('#zin').onclick = () => zoomBy(1.6); $('#zout').onclick = () => zoomBy(1 / 1.6);
$('#full').onclick = () => { cam.s = cam.min; clampCam(); };
// The map appears only while zoomed in: whole land, with a box around the visible part.
const map = $('#map'), mc = map.getContext('2d'); let mapT = 0, mapOn = false;
function drawMap(f) {
  const on = cam.s > cam.min * 1.02;
  if (on !== mapOn) { mapOn = on; document.body.classList.toggle('zoomed', on); }
  $('#zout').disabled = !on; $('#zin').disabled = cam.s >= cam.min * 6.99;
  if (!on) return;
  const { W, H } = sim, now = performance.now();
  if (map.width !== W || map.height !== H || !map.img) { map.width = W; map.height = H; map.img = mc.createImageData(W, H); mapT = 0; }
  if (now - mapT > 250) {
    mapT = now; const d = map.img.data;
    for (let i = 0; i < W * H; i++) { const v = f.veg[i] + f.tree[i] * 0.6, w = f.h[i] > 0.04; d[i * 4] = w ? 38 : 190 - 105 * v; d[i * 4 + 1] = w ? 104 : 172 - 52 * v; d[i * 4 + 2] = w ? 128 : 140 - 85 * v; d[i * 4 + 3] = 255; }
  }
  mc.putImageData(map.img, 0, 0);
  const w = Math.min(W, canvas.width / cam.s), h = Math.min(H, canvas.height / cam.s);
  mc.strokeStyle = '#fff'; mc.lineWidth = 4; mc.strokeRect(Math.max(2, cam.x - w / 2), Math.max(2, cam.y - h / 2), Math.min(w, W - 4), Math.min(h, H - 4));
}
function mapMove(e) { if (!e.buttons || !sim) return; const b = map.getBoundingClientRect(); cam.x = (e.clientX - b.x) / b.width * sim.W; cam.y = (e.clientY - b.y) / b.height * sim.H; clampCam(); }
map.addEventListener('pointerdown', e => { try { map.setPointerCapture(e.pointerId); } catch { /* synthetic event */ } mapMove(e); });
map.addEventListener('pointermove', mapMove);

// ---------- touch ----------
const pts = new Map(); let pinch = null, held = null, last = null, brush = null, stroke = null;
const radius = () => scene === 'rocks' ? 5 : tool === 'plant' ? 6 : 3.4;
function drop() { if (held) { held.held = false; held.lift = 0; held.base = sim.bedAt(held.x, held.y); held = null; sim.stampRocks(); } }
function work(a, b, still) {
  const r = radius(), d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(1, Math.ceil(d));
  const depth = scene === 'rocks' ? 0.13 : 0.12;
  for (let k = 1; k <= n; k++) {
    const x = a.x + (b.x - a.x) * k / n, y = a.y + (b.y - a.y) * k / n, w = still ? 0.12 : d / n;
    if (tool === 'dig') sim.cut(stroke.cut, x, y, r, depth * w); else if (tool === 'raise') sim.sculpt(x, y, r, depth * w); else if (tool === 'plant') sim.plant(x, y, r);
  }
}
canvas.addEventListener('pointerdown', e => {
  if (!sim || away) return;
  try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic event */ }
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pts.size === 2) { stroke = brush = last = null; drop(); const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; return; }
  if (pts.size > 2) return;
  if (view) { say('You are looking at the past. Tap Now to change things.'); return; }
  // Work starts a beat late so a pinch never leaves a scar.
  stroke = { t: performance.now(), a: world(e.clientX, e.clientY), live: false };
});
function begin() {
  stroke.live = true; const w = stroke.a; stroke.cut = sim.beginCut(w.x, w.y);
  if (tool === 'rock') {
    held = sim.rockAt(w.x, w.y, 2.5);
    if (!held) { if (sim.rocks.length >= 24) { say('That is all the rocks there are. Move one.'); return; } held = sim.addRock(w.x, w.y, SCENES[scene].rockR * (0.65 + Math.random() * 0.6)); }
    held.held = true; held.lift = 1; held.tx = w.x; held.ty = w.y; sim.stampRocks();
  } else { last = w; brush = { ...w, r: radius() }; work(w, w, true); }
}
canvas.addEventListener('pointermove', e => {
  if (!pts.has(e.pointerId)) return;
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pts.size === 2 && pinch) {
    const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
    const w = world(pinch.x, pinch.y); cam.s = Math.max(cam.min, Math.min(cam.min * 7, cam.s * d / Math.max(1, pinch.d)));
    const q = world(x, y); cam.x += w.x - q.x; cam.y += w.y - q.y; clampCam(); pinch = { d, x, y }; return;
  }
  if (!stroke) return;
  const w = world(e.clientX, e.clientY);
  if (!stroke.live) { if (performance.now() - stroke.t < 60) return; begin(); }
  if (held) { held.tx = w.x; held.ty = w.y; } else if (last) { work(last, w); last = w; brush = { ...w, r: radius() }; }
});
function up(e) {
  if (!pts.delete(e.pointerId)) return;
  if (stroke && !stroke.live && e.type === 'pointerup' && sim && !away) begin();
  if (pts.size < 2) pinch = null;
  if (held) { held.x = clampR(held.tx, sim.W); held.y = clampR(held.ty, sim.H); }
  stroke = last = brush = null; drop();
}
const clampR = (v, L) => Math.max(4, Math.min(L - 5, v));
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
canvas.addEventListener('wheel', e => { e.preventDefault(); if (!sim) return; const a = world(e.clientX, e.clientY); cam.s *= Math.exp(-e.deltaY * 0.002); clampCam(); const b = world(e.clientX, e.clientY); cam.x += a.x - b.x; cam.y += a.y - b.y; clampCam(); }, { passive: false });
for (const k of ['gesturestart', 'gesturechange']) document.addEventListener(k, e => e.preventDefault(), { passive: false });
document.addEventListener('touchmove', e => { if (e.target === canvas || e.touches.length > 1) e.preventDefault(); }, { passive: false });

// ---------- controls ----------
function setTool(t) { tool = t; if (t === 'plant') say('Reeds in the shallows, trees and grass on land.'); for (const b of document.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', b.dataset.tool === t); }
function setSpeed(s) { speed = s; $('#speed').textContent = ['Paused', '1x', 'Fast'][s]; }
for (const b of document.querySelectorAll('[data-tool]')) b.onclick = () => setTool(b.dataset.tool);
$('#speed').onclick = () => setSpeed((speed + 1) % 3);
$('#flood').onclick = () => { if (sim && !away) { showNow(); sim.startFlood(); if (!speed) setSpeed(1); say('Water is rising.'); } };
$('#sleep').onclick = () => leave(NIGHT, 'overnight');
$('#more').onclick = () => { const m = $('#menu'); m.hidden = !m.hidden; $('#more').setAttribute('aria-expanded', !m.hidden); };
const closeMenu = () => { $('#menu').hidden = true; $('#more').setAttribute('aria-expanded', false); };
canvas.addEventListener('pointerdown', closeMenu);
$('#flow').oninput = e => { if (sim) sim.flow = +e.target.value; };
for (const b of document.querySelectorAll('[data-scene-btn]')) b.onclick = () => { closeMenu(); save(true); document.body.classList.remove('away', 'past', 'compare'); open(b.dataset.sceneBtn); };
let armed = 0;
$('#fresh').onclick = e => {
  if (Date.now() - armed > 3000) { armed = Date.now(); e.target.textContent = 'Tap again to replace this land'; setTimeout(() => { e.target.textContent = 'New land'; }, 3000); return; }
  armed = 0; e.target.textContent = 'New land'; closeMenu(); document.body.classList.remove('away', 'past', 'compare'); open(scene, true);
};

// ---------- floating specks that reveal the current ----------
const NP = 900, TR = 7, px = new Float32Array(NP * TR * 2), life = new Float32Array(NP), seg = new Float32Array(NP * (TR - 1) * 6);
function spawn(k) {
  for (let t = 0; t < 12; t++) {
    const x = 1 + Math.random() * (sim.W - 3), y = 1 + Math.random() * (sim.H - 4), i = (y | 0) * sim.W + (x | 0);
    if (sim.h[i] > 0.06) { for (let j = 0; j < TR; j++) { px[(k * TR + j) * 2] = x; px[(k * TR + j) * 2 + 1] = y; } life[k] = 40 + Math.random() * 120; return; }
  }
  life[k] = 0;
}
function seedParticles() { life.fill(0); }
function particles(move) {
  const { W, H, u, v, h } = sim; let n = 0;
  for (let k = 0; k < NP; k++) {
    if (life[k] <= 0) { if (Math.random() < 0.1) spawn(k); continue; }
    const o = k * TR * 2; let x = px[o], y = px[o + 1];
    if (move) {
      const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * W + x0;
      const U = (u[i] * (1 - fx) + u[i + 1] * fx) * (1 - fy) + (u[i + W] * (1 - fx) + u[i + W + 1] * fx) * fy;
      const V = (v[i] * (1 - fx) + v[i + 1] * fx) * (1 - fy) + (v[i + W] * (1 - fx) + v[i + W + 1] * fx) * fy;
      x += U * 0.3; y += V * 0.3; life[k]--;
      if (x < 1 || y < 1 || x > W - 3 || y > H - 4 || h[(y | 0) * W + (x | 0)] < 0.03) { life[k] = 0; continue; }
      px.copyWithin(o + 2, o, o + (TR - 1) * 2); px[o] = x; px[o + 1] = y;
    }
    const a = Math.min(1, life[k] / 25) * 0.5;
    for (let j = 0; j < TR - 1; j++) {
      const q = o + j * 2; seg[n++] = px[q] + .0; seg[n++] = px[q + 1]; seg[n++] = a * (1 - j / (TR - 1));
      seg[n++] = px[q + 2]; seg[n++] = px[q + 3]; seg[n++] = a * (1 - (j + 1) / (TR - 1));
    }
  }
  return n / 3;
}

// ---------- frame ----------
let wake = Date.now();
function frame() {
  requestAnimationFrame(frame);
  if (!sim) return;
  const t0 = performance.now();
  if (stroke && !stroke.live && t0 - stroke.t > 90) begin();
  if (stroke && last && brush && !view) work(last, last, true);
  if (held) { // heavy: the rock lags the finger
    held.x += (clampR(held.tx, sim.W) - held.x) * 0.22; held.y += (clampR(held.ty, sim.H) - held.y) * 0.22;
  }
  const running = away || (!view && speed > 0);
  if (away) {
    while (sim.step_ < away.to && performance.now() - t0 < 22) advance();
    const f = (sim.step_ - away.from) / (away.to - away.from); $('#bar').style.transform = `scaleX(${Math.min(1, f)})`;
    if (sim.step_ >= away.to) { away = null; document.body.classList.remove('away'); document.body.classList.add('compare'); record(sim.snapshot()); save(true); say('Hold "Before" to see how you left it. Slide time to see how it happened.', 9000); }
  } else if (running) {
    const lim = speed === 1 ? 3 : 60, ms = speed === 1 ? 9 : 11;
    for (let k = 0; k < lim && performance.now() - t0 < ms; k++) advance();
  }
  const f = view ? viewArr : sim, rocks = (view ? view.rocks : sim.rocks).filter(k => k.held || (f.z[(k.y | 0) * sim.W + (k.x | 0)] < k.base + 0.35 + k.r * 0.32));
  const n = view ? 0 : particles(running);
  R.draw({ z: f.z, h: f.h, veg: f.veg, mud: f.mud, reed: f.reed, tree: f.tree, crown: scene === 'rocks' ? 7 : 3, u: f.u, v: f.v, W: sim.W, H: sim.H, slope: sim.p.slope }, cam, performance.now() / 1000, rocks, brush, seg, n);
  drawMap(f);
}
setInterval(() => save(false), 10000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { leftAt = Date.now(); save(true); } else if (leftAt && sim && !away) returned(leftAt);
});
addEventListener('pagehide', () => save(true));

try { R = new Renderer(canvas); open(location.hash === '#rocks' ? 'rocks' : 'plain'); frame(); }
catch (e) { say(e.message, 0); }
window.__crick = { get sim() { return sim; }, get hist() { return hist; }, get away() { return away; }, get view() { return view; }, cam, world, leave };
