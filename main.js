import { Sim, SCENES } from './sim.js?v=10';
import { Renderer } from './render.js?v=10';
import { World, headwater, SLOT, X0, Y0, GW, GH, CELL } from './world.js?v=10';
import { climate, YEAR } from './climate.js?v=10';
import { Fauna } from './fauna.js?v=10';
import { report, GOAL } from './life.js?v=10';
import { ground } from './inspect.js?v=10';
const $ = q => document.querySelector(q), canvas = $('#c');
const KEEP = 160, EVERY = 250, PER_HOUR = 800, MAX_AWAY = 14000;
let world = null, fly = null, quality = 1, fauna, sel = null, seek = null, undo = [], pan = null, glide = null;
// Valleys share one world and one calendar. `sim` and `hist` are those of the valley you are in.
let valleys = {}, here = 'home', asked = 0;
const KIND = { up: 'up', home: 'plain', down: 'down' }, KEY = { up: 'up', home: 'plain', down: 'down' }, TITLE = { up: 'Upper valley', home: 'Home valley', down: 'Lower valley' };
const off = () => SLOT[here], opened = () => Object.keys(SLOT).filter(k => valleys[k]);
let R, sim, scene, tool = 'dig', speed = 1, hist = [], view = null, viewArr, away = null, before = null, noticeT = 0;
const cam = { x: 0, y: 0, s: 1 };
const say = (t, ms = 4000) => { if (t) $('#note').textContent = t; $('#note').classList.toggle('on', !!t); clearTimeout(noticeT); if (t && ms) noticeT = setTimeout(() => say(''), ms); };

const told = new Set(), once = (k, t) => { if (!told.has(k)) { told.add(k); say(t); } }; // each hint once per visit

// ---------- storage ----------
const db = new Promise(res => { try { const r = indexedDB.open('crick-lab', 1); r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); } catch { res(null); } });
const put = async (k, v) => { const d = await db; if (d) try { d.transaction('s', 'readwrite').objectStore('s').put(v, k); } catch { /* storage full or blocked */ } };
const get = async k => { const d = await db; if (!d) return null; return new Promise(r => { const q = d.transaction('s').objectStore('s').get(k); q.onsuccess = () => r(q.result); q.onerror = () => r(null); }); };
let lastHist = 0, leftAt = 0;
const snap = () => { const s = sim.snapshot(); if (world) s.w = world.pack(); return s; };
const record1 = (s, sn) => ({ t: Date.now(), seed: s.seed, cx: s.cx, site: s.site, mean: s.mean, flow: s.flow, snap: sn });
function save(full) {
  if (!sim || away) return;
  const old = full || Date.now() - lastHist > 60000; if (old) lastHist = Date.now();
  if (scene === 'rocks') { put('now-rocks', record1(sim, snap())); if (old) put('hist-rocks', hist); return; }
  valleys[here].hist = hist;
  for (const k of opened()) { const v = valleys[k]; put('now-' + KEY[k], { ...record1(v.sim, k === here ? snap() : v.sim.snapshot()), here, asked }); if (old) put('hist-' + KEY[k], v.hist); }
}

// ---------- world ----------
async function open(name, fresh) {
  const mine = opening = {};
  scene = name; $('#pick').hidden = true; sim = null; world = null; fly = null; view = null; away = null; before = null; hist = []; held = null; fauna.clear(); choose(null); undo = []; pan = glide = seek = null;
  history.replaceState(null, '', '#' + name);
  document.body.dataset.scene = name;
  for (const b of document.querySelectorAll('[data-scene-btn]')) b.setAttribute('aria-pressed', b.dataset.sceneBtn === name);
  const s = fresh ? null : await get('now-' + name), hs = s ? await get('hist-' + name) : null;
  if (opening !== mine) return;
  const n = new Sim(name, s ? s.seed : (Math.random() * 1e9) | 0);
  if (s) { n.cx = s.cx; n.mean = s.mean; n.restore(s.snap); if (!s.snap.ends) { n.level(); for (let k = 0; k < 900; k++) n.step(); } n.flow = s.flow; hist = (hs || []).filter(k => k.step <= n.step_); }
  if (!s) for (let k = 0; k < 1100; k++) n.step();
  sim = n; here = 'home'; valleys = {}; asked = s?.asked || 0;
  if (name === 'plain') {
    valleys.home = { sim: n, hist };
    for (const k of ['up', 'down']) {
      if (fresh || !s) { put('now-' + k, null); put('hist-' + k, null); continue; }
      const r = await get('now-' + k); if (!r) continue; const hk = await get('hist-' + k); if (opening !== mine) return;
      const m = new Sim(KIND[k], r.seed, r.site); m.mean = r.mean; m.restore(r.snap); m.flow = n.flow; valleys[k] = { sim: m, hist: (hk || []).filter(q => q.step <= m.step_) };
    }
    tie(); world = new World(sims());
    const w = valleys[s?.here] ? s.here : 'home', from = w === 'home' ? s : await get('now-' + w); if (opening !== mine) return;
    if (from?.snap.w) world.restore(from.snap.w);
    here = world.here = w; sim = valleys[w].sim; hist = valleys[w].hist; world.compose();
  } n.life.news = [];
  if (!hist.length) hist.push(snap());
  $('#flow').value = sim.flow; fit(); seedParticles(); setTool(s ? 'look' : name === 'rocks' ? 'rock' : 'dig'); setSpeed(1); timeline();
  if (s) returned(s.t);
  else say(name === 'rocks' ? 'Drag a rock. Tap the creek to drop a new one.' : 'Drag to cut a channel and see if the river takes it.', 7000);
}
let opening = null;
const sims = () => Object.fromEntries(opened().map(k => [k, valleys[k].sim]));
// Salmon in one valley need the valleys below it to be passable.
function tie() { for (const [a, b] of [['up', 'home'], ['home', 'down']]) if (valleys[a]) valleys[a].sim.life.lower = valleys[b]?.sim.life || null; }

// ---------- opening valleys ----------
const strong = () => opened().filter(k => valleys[k].sim.life.s.strong).length, keys = () => world ? strong() - (opened().length - 1) : 0;
const canOpen = () => keys() > 0 && opened().length < 3;
function offer() { if (!canOpen()) return; $('#pickup').hidden = !!valleys.up; $('#pickdown').hidden = !!valleys.down; $('#pick').hidden = false; }
function openValley(k) {
  if (!canOpen() || valleys[k] || away || view) return; $('#pick').hidden = true; valleys[here].hist = hist; const h = valleys.home.sim;
  let exit = h.out.indexOf(Math.max(...h.out)); if (exit < 12 || exit > h.W - 13) exit = h.W >> 1;
  const site = k === 'up' ? { cx: Math.round(headwater(h.seed, h.cx)), end: h.cx } : { cx: exit }, n = new Sim(KIND[k], (h.seed ^ (k === 'up' ? 0x51ed27 : 0x2f6b31)) >>> 0, site);
  n.meet(h, k === 'up' ? 'bottom' : 'top'); const now = sim.step_; n.step_ = Math.max(0, now - 1500); n.flow = h.flow; valleys[k] = { sim: n, hist: [] };
  const pack = world.pack(); tie(); world = new World(sims()); world.restore(pack); world.settle(); world.here = here;
  enter(k); before = null; away = { from: n.step_, to: now, label: 'new' }; document.body.classList.add('away'); say(`The ${TITLE[k].toLowerCase()} wakes.`, 0);
}
// Step into another open valley. The land keeps still under the camera; only the live part changes.
function enter(k) {
  if (!valleys[k] || k === here) return; valleys[here].hist = hist; const dy = SLOT[here] - SLOT[k]; here = k; sim = valleys[k].sim; hist = valleys[k].hist;
  cam.y += dy; if (fly) { fly.y += dy; fly.a.y += dy; } glide = null; choose(null); undo = []; before = null; document.body.classList.remove('compare'); fauna.clear(); seedParticles(); sim.life.news = []; if (!hist.length) hist.push(snap()); timeline(); bookKey = '';
  world.here = k; world.compose();
  const lag = Math.max(...opened().map(q => valleys[q].sim.step_)) - sim.step_;
  if (lag > 900) { before = snap(); away = { from: sim.step_, to: sim.step_ + Math.min(MAX_AWAY, lag), jump: lag > MAX_AWAY ? lag - MAX_AWAY : 0, label: 'lag' }; document.body.classList.add('away'); say(`${TITLE[k]}: catching up.`, 0); }
  else say(TITLE[k], 1800);
}
// The other valleys keep pace whenever there is time to spare.
function others(t0, ms) {
  if (!world) return;
  for (const k of opened()) { if (k === here) continue; const v = valleys[k], s = v.sim;
    while (s.step_ < sim.step_ && performance.now() - t0 < ms) {
      s.step(); if (s.step_ % 25 === 0 && s === world.last) world.tick(); if (s.step_ % 500 === 0) link(k);
      if (s.step_ % EVERY === 0) { v.hist.push(s.snapshot()); if (v.hist.length > KEEP / 2) v.hist = v.hist.filter((_, i) => i === 0 || i > KEEP / 2 - 30 || i % 2 === 0); }
      s.life.news.length = 0;
    } }
}
function link(k) { const up = k === 'home' ? 'up' : k === 'down' ? 'home' : null; if (up && valleys[up]) valleys[k].sim.join(valleys[up].sim); }
$('#pickup').onclick = () => openValley('up'); $('#pickdown').onclick = () => openValley('down'); $('#picklater').onclick = () => { $('#pick').hidden = true; };
function returned(t) {
  const hrs = (Date.now() - t) / 3.6e6;
  if (hrs > 1 / 6) leave(Math.min(MAX_AWAY, Math.max(800, hrs * PER_HOUR)), hrs < 1 ? `${Math.round(hrs * 60)} minutes` : hrs < 48 ? `${Math.round(hrs)} hours` : `${Math.round(hrs / 24)} days`);
}
function leave(steps, label) {
  if (!sim || away) return;
  drop(); showNow(); choose(null); undo = []; sim.life.news = []; before = snap(); record(before);
  away = { from: sim.step_, to: sim.step_ + Math.round(steps), label };
  document.body.classList.add('away'); say(label === 'a year' ? 'A year goes by.' : `Away ${label}. The water kept working.`, 0);
}
// What happened while nobody was looking: the last few things worth telling.
function home() {
  const n = [...new Set(sim.life.news)].slice(-3); sim.life.news = [];
  say((n.length ? n.join(' ') : 'A quiet time.') + ' Hold "Before" to see how you left it.', 11000);
}
function record(s) {
  if (hist.length && hist[hist.length - 1].step >= s.step) hist.pop();
  hist.push(s);
  const most = opened().length > 1 ? KEEP / 2 : KEEP; // several valleys share the memory
  if (hist.length > most) hist = hist.filter((_, i) => i === 0 || i > most - 40 || i % 2 === 0);
  timeline();
}
function advance() {
  sim.step();
  if (world && sim.step_ % 25 === 0) { if (sim === world.last) world.tick(); if (sim.step_ % 500 === 0) { sim.life.delta = world.landArea() / world.land0; link(here); } }
  if (sim.step_ % EVERY === 0) record(snap());
}

// ---------- timeline ----------
const range = $('#time');
function timeline() { range.max = Math.max(1, hist.length); if (!view) range.value = range.max; }
function show(s) {
  const N = sim.N; view = s; restT = 0; bookT = 0;
  viewArr ??= {}; if (!viewArr.z || viewArr.z.length !== N) for (const k of ['z', 'h', 'veg', 'reed', 'tree', 'mud', 'u', 'v']) viewArr[k] = new Float32Array(N);
  for (let i = 0; i < N; i++) { viewArr.z[i] = s.z[i] / 5000; viewArr.h[i] = s.h[i] / 100; viewArr.veg[i] = Math.min(1, s.veg[i] / (s.vq || 255)); viewArr.reed[i] = s.reed ? s.reed[i] / 255 : 0; viewArr.tree[i] = s.tree ? s.tree[i] / 255 : 0; }
  if (world) { if (s.w) { world.paint(s.w); } world.compose({ name: here, f: viewArr }); }
  document.body.classList.add('past');
}
// Play the past forward like a time-lapse.
let reel = 0;
function roll(on) {
  clearInterval(reel); reel = 0; $('#play').textContent = on ? 'Stop' : 'Play';
  if (on) reel = setInterval(() => { const i = +range.value + 1; if (i >= hist.length) showNow(); else { range.value = i; show(hist[i]); } }, 150);
}
$('#play').onclick = () => { if (reel) return roll(false); if (+range.value >= hist.length - 1 && hist.length) { range.value = 0; show(hist[0]); } roll(true); };
function showNow() { roll(false); restT = 0; if (view && world) { view = null; world.refresh(); } view = null; document.body.classList.remove('past'); timeline(); }
range.addEventListener('input', () => { if (!sim) return; roll(false); const i = +range.value; if (i >= hist.length) showNow(); else show(hist[i]); });
$('#now').onclick = showNow;
$('#stop').onclick = () => { if (away) away.to = sim.step_; };
$('#fork').onclick = () => { const s = view; if (!s) return; roll(false); undo = []; hist = hist.filter(k => k.step <= s.step); sim.restore(s); if (world) world.restore(s.w); rewind(s.step); before = null; document.body.classList.remove('compare'); showNow(); say('Time restarts from here.'); save(true); };
// Going back takes every valley back to the same moment.
function rewind(step) { for (const k of opened()) { if (k === here) continue; const v = valleys[k]; let b = null; for (const q of v.hist) if (q.step <= step) b = q; b ??= v.hist[0]; if (v.sim.step_ > step && b) { v.sim.restore(b); v.hist = v.hist.filter(q => q.step <= b.step); } } if (world) { world.settle(); world.compose(); } }
const cmp = $('#compare');
cmp.addEventListener('pointerdown', e => { e.preventDefault(); try { cmp.setPointerCapture(e.pointerId); } catch { /* synthetic event */ } if (before) show(before); });
for (const k of ['pointerup', 'pointercancel']) cmp.addEventListener(k, showNow);

// ---------- camera ----------
// Three scales on one camera: close in, the whole valley (home), and the world around it (min).
function fit(keep) {
  const rel = keep === true && cam.home ? cam.s / cam.home : 1, far = keep === true && cam.home && cam.s <= cam.min * 1.01, at = { x: cam.x, y: cam.y };
  const d = Math.min(2, devicePixelRatio || 1) * quality; canvas.width = innerWidth * d; canvas.height = innerHeight * d;
  if (!sim) return;
  cam.home = Math.min(canvas.width / (sim.W - 3), canvas.height / (sim.H - 5));
  const tall = (canvas.height - 165 * d) / (GH * CELL - 4); cam.min = world ? Math.min(cam.home, Math.max(tall, Math.min(canvas.width / (GW * CELL - 4), tall * 1.4))) : cam.home; // may run a little past the screen: drag to see it all
  cam.s = far ? cam.min : cam.home * rel; cam.x = keep === true ? at.x : sim.W / 2; cam.y = keep === true ? at.y : sim.H / 2; clampCam();
}
function clampCam() {
  cam.s = Math.max(cam.min, Math.min(cam.home * 7, cam.s));
  const hx = canvas.width / cam.s / 2, hy = canvas.height / cam.s / 2, c = (v, h, a, b) => h * 2 >= b - a ? (a + b) / 2 : Math.max(a + h, Math.min(b - h, v));
  // Any edge of the patch can be brought to the middle of the screen, clear of the buttons.
  const sx = world ? Math.max(0, Math.min(sim.W, cam.x)) : c(cam.x, hx, -hx * 0.6, sim.W + hx * 0.6), sy = world ? Math.max(SLOT[opened()[0]] - off(), Math.min(SLOT[opened().at(-1)] - off() + sim.H, cam.y)) : c(cam.y, hy, -hy * 0.6, sim.H + hy * 0.6);
  if (!world || cam.s >= cam.home) { cam.x = sx; cam.y = sy; return; }
  const Y = Y0 - off(), dock = 165 * canvas.width / innerWidth / cam.s, wx = c(cam.x, hx, X0 + 2, X0 + GW * CELL - 2), wy = c(cam.y, hy, Y + 2, Math.max(Y + GH * CELL - 2 + dock, Y + 2 + 2 * hy)); // open sea runs on under the controls
  const t = Math.max(0, Math.log(cam.s / cam.min) / Math.log(cam.home / cam.min)) ** 4; cam.x = wx + (sx - wx) * t; cam.y = wy + (sy - wy) * t;
}
function halt() { glide = null; if (sel) sel.follow = false; }
function flyTo(s, x = sim.W / 2, y = sim.H / 2) { fly = { t: performance.now(), a: { ...cam }, s, x, y }; }
function flying() {
  if (!fly) return; let k = Math.min(1, (performance.now() - fly.t) / 700); const e = k * k * (3 - 2 * k), { a } = fly;
  cam.s = a.s * (fly.s / a.s) ** e;
  const f = Math.abs(fly.s - a.s) < 1e-6 ? e : (1 / cam.s - 1 / a.s) / (1 / fly.s - 1 / a.s); // keeps the target steady on screen
  cam.x = a.x + (fly.x - a.x) * f; cam.y = a.y + (fly.y - a.y) * f; if (k >= 1) { fly = null; clampCam(); }
}
const goHome = () => flyTo(cam.home), goWorld = () => flyTo(cam.min, X0 + GW * CELL / 2, Math.max(Y0 - off() + 2 + canvas.height / cam.min / 2, Y0 - off() + GH * CELL - 2 - (canvas.height / 2 - 165 * canvas.width / innerWidth) / cam.min));
const shifted = () => Math.abs(cam.x - sim.W / 2) > 4 || Math.abs(cam.y - sim.H / 2) > 4;
const outside = () => world && cam.s < cam.home * 0.8;
const toLand = (px, py) => { const d = canvas.width / innerWidth; return { x: (px * d - canvas.width / 2) / cam.s + cam.x, y: (py * d - canvas.height / 2) / cam.s + cam.y }; };
addEventListener('resize', () => fit(true)); // a sliding browser toolbar must not reset the zoom
function zoomBy(f) {
  if (!sim || fly) return;
  if (world && f < 1 && cam.s <= cam.home * 1.05) return goWorld();
  if (outside() && f > 1) return goHome();
  if (!world && f < 1 && cam.s <= cam.home * 1.05) return goHome();
  cam.s = f < 1 ? Math.max(cam.home, cam.s * f) : cam.s * f; clampCam();
}
$('#worldbtn').onclick = () => { if (sim && world && !away) outside() ? goHome() : goWorld(); };
$('#zin').onclick = () => zoomBy(1.6); $('#zout').onclick = () => zoomBy(1 / 1.6);
$('#full').onclick = () => goHome();
// The map appears only while zoomed in: whole land, with a box around the visible part.
const map = $('#map'), mc = map.getContext('2d'); let mapT = 0, mapOn = false;
function drawMap(f) {
  const far = !!outside(), on = !far && (cam.s > cam.home * 1.02 || shifted());
  if (far !== document.body.classList.contains('world')) document.body.classList.toggle('world', far);
  if (on !== mapOn) { mapOn = on; document.body.classList.toggle('zoomed', on); }
  $('#zout').disabled = !on && (!world || far); $('#zin').disabled = cam.s >= cam.home * 6.99;
  if (!on) return;
  const { W, H } = sim, now = performance.now();
  if (map.width !== W || map.height !== H || !map.img) { map.width = W; map.height = H; map.img = mc.createImageData(W, H); mapT = 0; }
  if (now - mapT > 250) {
    mapT = now; const d = map.img.data;
    for (let i = 0; i < W * H; i++) { const v = f.veg[i] + f.tree[i] * 0.6, w = f.h[i] > 0.04; d[i * 4] = w ? 38 : 190 - 105 * v; d[i * 4 + 1] = w ? 104 : 172 - 52 * v; d[i * 4 + 2] = w ? 128 : 140 - 85 * v; d[i * 4 + 3] = 255; }
  }
  mc.putImageData(map.img, 0, 0);
  const w = Math.min(W, canvas.width / cam.s), h = Math.min(H, canvas.height / cam.s);
  mc.strokeStyle = '#fff'; mc.lineWidth = 4; mc.strokeRect(cam.x - w / 2 + 2, cam.y - h / 2 + 2, w - 4, h - 4);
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
  if (pts.size === 2) { fly = null; stroke = brush = last = null; drop(); const [a, b] = [...pts.values()]; pan = null; halt(); pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; return; }
  if (pts.size > 2) return;
  if (fly) return;
  if (outside()) { pan = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), vx: 0, vy: 0, at: toLand(e.clientX, e.clientY), far: true, moved: false }; return; }
  glide = null;
  // Work starts a beat late so a pinch never leaves a scar.
  const at = toLand(e.clientX, e.clientY); const beyond = at.x < 1 || at.y < 1 || at.x > sim.W - 2 || at.y > sim.H - 3;
  if (tool === 'look' || view || beyond) { pan = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), vx: 0, vy: 0, at, beyond, moved: false }; return; }
  stroke = { t: performance.now(), a: at, live: false };
});
function begin() {
  stroke.live = true; const w = stroke.a; undo.push({ s: snap(), flood: sim.flood, t: performance.now() }); if (undo.length > 8) undo.shift(); stroke.cut = sim.beginCut(w.x, w.y);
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
    const w = toLand(pinch.x, pinch.y); cam.s = Math.max(cam.min, Math.min(cam.home * 7, cam.s * d / Math.max(1, pinch.d)));
    const q = toLand(x, y); cam.x += w.x - q.x; cam.y += w.y - q.y; clampCam(); pinch = { d, x, y }; return;
  }
  if (pan) {
    if (!pan.moved && Math.hypot(e.clientX - pan.x0, e.clientY - pan.y0) < 8) return;
    if (!pan.moved) { pan.moved = true; halt(); }
    const k = canvas.width / innerWidth / cam.s, dx = (e.clientX - pan.x) * k, dy = (e.clientY - pan.y) * k, t = performance.now(), dt = Math.max(8, t - pan.t);
    cam.x -= dx; cam.y -= dy; clampCam(); pan.vx = pan.vx * 0.6 - dx / dt * 0.4; pan.vy = pan.vy * 0.6 - dy / dt * 0.4; pan.t = t; pan.x = e.clientX; pan.y = e.clientY; return;
  }
  if (!stroke) return;
  const w = toLand(e.clientX, e.clientY);
  if (!stroke.live) { if (performance.now() - stroke.t < 60) return; begin(); }
  if (held) { held.tx = w.x; held.ty = w.y; } else if (last) { work(last, w); last = w; brush = { ...w, r: radius() }; }
});
function up(e) {
  if (!pts.delete(e.pointerId)) return;
  if (stroke && !stroke.live && e.type === 'pointerup' && sim && !away) begin();
  if (pts.size < 2) { if (pinch && world && cam.s < cam.home) cam.s < cam.home * 0.8 ? goWorld() : flyTo(cam.home, cam.x, cam.y);
    if (pinch && !fly && pts.size === 1) { const [p] = pts.values(); pan = { x: p.x, y: p.y, x0: p.x, y0: p.y, t: performance.now(), vx: 0, vy: 0, moved: true }; pinch = null; return; } // lift one finger, keep moving
    pinch = null; }
  if (pan) {
    if (pan.moved) { if (performance.now() - pan.t < 60) glide = { x: pan.vx, y: pan.vy }; }
    else if (e.type === 'pointerup' && sim && !away) {
      if (pan.far) tapWorld(pan.at);
      else if (pan.beyond) say(tool === 'look' ? 'Outside your patch. The land carries on, but only the patch can be changed.' : 'Outside your patch. Drag here to move the view.');
      else if (tool === 'look') tapAt(pan.at); else say('You are looking at the past. Tap Now to change things.');
    }
    pan = null; return;
  }
  if (held) { held.x = clampR(held.tx, sim.W); held.y = clampR(held.ty, sim.H); }
  stroke = last = brush = null; drop();
}
const clampR = (v, L) => Math.max(4, Math.min(L - 5, v));
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
canvas.addEventListener('wheel', e => { e.preventDefault(); if (!sim) return; const a = toLand(e.clientX, e.clientY); cam.s *= Math.exp(-e.deltaY * 0.002); clampCam(); const b = toLand(e.clientX, e.clientY); cam.x += a.x - b.x; cam.y += a.y - b.y; clampCam(); }, { passive: false });
// Browsers turn a tap beside a button into a press of that button. A touch on the land is only ever a touch on the land.
for (const k of ['touchstart', 'touchend']) canvas.addEventListener(k, e => e.preventDefault(), { passive: false });
for (const k of ['gesturestart', 'gesturechange']) document.addEventListener(k, e => e.preventDefault(), { passive: false });
document.addEventListener('touchmove', e => { if (e.target === canvas || e.touches.length > 1) e.preventDefault(); }, { passive: false });

// ---------- looking ----------
const NAMES = { fish: 'Fish', heron: 'Heron', beaver: 'Beaver', deer: 'Deer', wolf: 'Wolf' }, ROWS = { Fish: 'fish', Herons: 'heron', Beavers: 'beaver', Deer: 'deer', Wolves: 'wolf' };
// On the big map: tap an open valley to go in, a dashed one to open it.
function tapWorld(p) {
  const y = p.y + off(), k = p.x > -10 && p.x < sim.W + 10 ? Object.keys(SLOT).find(q => y >= SLOT[q] && y < SLOT[q] + sim.H) : null;
  if (!k) return say('Tap a valley to go in. Drag to look around.');
  if (valleys[k]) { if (k !== here) { if (view) return say('You are looking at the past. Tap Now first.'); enter(k); } return goHome(); }
  if (canOpen()) return openValley(k);
  say(`Still wild. A strong autumn salmon run opens it: ${goal().now} would make it through today, ${goal().need} needed.`, 6000);
}
// The valley whose run counts next: this one, unless it has already had its strong run.
function goal() { const k = valleys[here]?.sim.life.s.strong ? opened().find(q => !valleys[q].sim.life.s.strong) || here : here, l = valleys[k].sim.life; return { k, l, need: GOAL[l.sim.scene], now: l.strength() }; }
let cardT = 0, cardKey = '';
function choose(s) { sel = s; cardT = 0; cardKey = ''; $('#card').hidden = !s; $('#follow').hidden = !s?.q; }
function tapAt(p) {
  const hit = fauna.find(p.x, p.y, Math.max(1.8, 20 / (cam.s * innerWidth / canvas.width)));
  if (hit) return choose({ ...hit, follow: false });
  if (sel && !sel.q && Math.hypot(sel.x - p.x, sel.y - p.y) < 3) return choose(null); // same spot again: put it away
  choose({ x: p.x, y: p.y });
}
$('#cardx').onclick = () => choose(null);
$('#follow').onclick = () => { if (!sel?.q) return; sel.follow = !sel.follow; if (sel.follow && cam.s < cam.home * 2.2) flyTo(cam.home * 3, sel.q.x, sel.q.y); cardT = 0; };
function card(f, life) {
  if (!sel) return;
  if (sel.q && !fauna.has(sel.q)) { choose(null); return; }
  if (sel.follow && !fly) { cam.x += (sel.q.x - cam.x) * 0.07; cam.y += (sel.q.y - cam.y) * 0.07; clampCam(); }
  const t = performance.now(); if (t - cardT < 400) return; cardT = t;
  let r;
  if (sel.q) { const row = report(life, scene === 'plain').find(k => ROWS[k[0]] === sel.kind); r = { t: fauna.run.includes(sel.q) ? 'Salmon' : NAMES[sel.kind], w: `${row[1] === 'None' ? 'Last' : row[1]} in the valley. ${row[2]}` }; }
  else {
    const i = Math.round(sel.y) * sim.W + Math.round(sel.x), step = view ? view.step : sim.step_, rock = (view ? view.rocks : sim.rocks).find(k => Math.hypot(k.x - sel.x, k.y - sel.y) < k.r);
    let old = null; for (const s of hist) { if (s.step > step - 1000) break; if (!old || s.step <= step - YEAR) old = s; }
    const c = old && climate(sim.seed, old.step), den = life?.bv.find(b => b.dam && b.dam.p > 0.5 && Math.hypot(b.x - sel.x, b.y - sel.y) < 2.6);
    r = rock ? { t: 'Rock', w: 'Water speeds up around it and digs beside it.' } : den ? { t: 'Beaver lodge', w: `Home to ${den.fam}.` }
      : ground(sim, f, i, !view, old, c && `${SEASONS[c.season].toLowerCase()}, year ${c.year + 1}`, life ? [...life.bv.map(b => b.dam).filter(Boolean), ...life.old] : []);
  }
  const key = r.t + r.w + sel.follow; if (key === cardKey) return; cardKey = key;
  $('#cardt').textContent = r.t; $('#cardw').textContent = r.w; $('#follow').textContent = sel.follow ? 'Following' : 'Follow'; $('#follow').setAttribute('aria-pressed', !!sel.follow);
}
// From the wildlife list straight to the animal.
function visit(kind) {
  const s = view ? view.life : sim.life.s, at = kind === 'beaver' ? s.bv[0] : kind === 'deer' ? s.deer : kind === 'wolf' ? s.wolf : fauna.groups()[kind][0];
  if (at) { flyTo(cam.home * 3, at.x, at.y); seek = { kind, at }; } else { goHome(); seek = { kind }; }
}
function arrive() {
  if (!seek || fly) return; const k = seek; seek = null; const hit = fauna.find(cam.x, cam.y, k.at ? 40 : 400, k.kind);
  if (hit) choose({ ...hit, follow: true }); else if (k.at) choose({ x: k.at.x, y: k.at.y });
}
// A slip of the finger can be taken back for a little while.
$('#undo').onclick = () => {
  const u = undo.pop(); if (!u || !sim || away || view) return; stroke = null; drop();
  hist = hist.filter(k => k.step <= u.s.step); sim.restore(u.s); sim.flood = u.flood; if (world) world.restore(u.s.w); for (const k of undo) k.t = performance.now(); timeline(); say('Undone.', 1500);
};
function undoable() { if (undo.length && !stroke && performance.now() - undo[undo.length - 1].t > 15000) undo = []; const on = undo.length > 0 && !view && !outside(); if ($('#undobox').hidden === on) $('#undobox').hidden = !on; }

// ---------- controls ----------
function setTool(t) { tool = t; if (t !== 'look') choose(null); if (t === 'look' && sim) once('look', 'Drag to move around. Tap anything to see what it is.'); if (t === 'plant') once('plant', 'Reeds in the shallows, trees and grass on land.'); for (const b of document.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', b.dataset.tool === t); }
function setSpeed(s) { speed = s; $('#speed').textContent = ['Paused', '1x', 'Fast'][s]; }
for (const b of document.querySelectorAll('[data-tool]')) b.onclick = () => setTool(b.dataset.tool);
$('#speed').onclick = () => setSpeed((speed + 1) % 3);
$('#flood').onclick = () => { if (sim && !away) { showNow(); for (const v of world ? Object.values(valleys) : [{ sim }]) v.sim.startFlood(); if (!speed) setSpeed(1); say(world ? 'A storm breaks over the mountains.' : 'Water is rising.'); } };
$('#sleep').onclick = () => leave(YEAR, 'a year');
$('#more').onclick = () => { const m = $('#menu'); m.hidden = !m.hidden; $('#more').setAttribute('aria-expanded', !m.hidden); };
const closeMenu = () => { $('#menu').hidden = true; $('#more').setAttribute('aria-expanded', false); };
canvas.addEventListener('pointerdown', closeMenu);
$('#flow').oninput = e => { if (sim) for (const v of world ? Object.values(valleys) : [{ sim }]) v.sim.flow = +e.target.value; };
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
    const a = Math.min(1, life[k] / 25) * 0.5 * Math.min(1, Math.max(0, Math.min(x - 2, y - 2, W - 4 - x, H - 5 - y) / 9)); // fade out toward the border
    for (let j = 0; j < TR - 1; j++) {
      const q = o + j * 2; seg[n++] = px[q] + .0; seg[n++] = px[q + 1]; seg[n++] = a * (1 - j / (TR - 1));
      seg[n++] = px[q + 2]; seg[n++] = px[q + 3]; seg[n++] = a * (1 - (j + 1) / (TR - 1));
    }
  }
  return n / 3;
}

// ---------- wildlife ----------
let bookT = 0, bookKey = ''; const book = $('#book');
$('#lifebtn').onclick = () => { closeMenu(); choose(null); book.hidden = !book.hidden; bookT = 0; bookKey = ''; $('#lifebtn').setAttribute('aria-pressed', !book.hidden); document.body.classList.toggle('book', !book.hidden); };
$('#goalgo').onclick = () => { $('#lifebtn').click(); offer(); };
$('#bookx').onclick = () => $('#lifebtn').click();
const el = (tag, text) => { const e = document.createElement(tag); e.textContent = text; return e; };
function wildlife(s) {
  const t = performance.now();
  if (!away && !view && sim.life.news.length && !$('#note').classList.contains('on')) say(sim.life.news.shift(), 4500);
  if (book.hidden || t - bookT < 600) return; bookT = t;
  const key = JSON.stringify([report(s, scene === 'plain'), s?.log, world && !view && [goal().now, goal().k, canOpen(), here]]); if (key === bookKey) return; bookKey = key; // rebuilding under a finger would eat the tap
  $('#kinds').replaceChildren(...report(s, scene === 'plain').map(([k, n, why]) => { const d = el('button', ''); d.append(el('b', k), el('i', n), el('span', why)); if (n === 'None') { d.className = 'none'; d.disabled = true; } d.onclick = () => { $('#lifebtn').click(); k === 'Geese' ? goWorld() : visit(ROWS[k]); }; return d; }));
  const gb = $('#goal'); gb.hidden = !world || !!view;
  if (!gb.hidden) {
    const g = goal(), done = opened().length === 3, ready = canOpen(), where = g.k === here ? '' : ` (${TITLE[g.k].toLowerCase()})`;
    $('#goalt').textContent = ready ? 'A new valley is open to you' : done ? 'All three valleys are yours' : 'Salmon run' + where; $('#goaln').textContent = ready || done ? '' : `${g.now} of ${g.need}`;
    $('#goalbar').hidden = ready || done; $('#goalbar i').style.width = Math.min(100, g.now / g.need * 100) + '%';
    $('#goalw').textContent = ready ? 'Salmon opened the way.' : done ? 'The river is tended from the mountains to the sea.' : `How many would get through today. ${g.need} in one autumn opens a new valley.${g.l.s.got === undefined ? '' : ` Last autumn: ${g.l.s.got}.`} ${report(g.l.s, true)[0][2]}`;
    $('#goalgo').hidden = !ready;
  }
  const log = (s?.log || []).slice(-6).reverse();
  $('#log').replaceChildren(...(log.length ? log.map(e => { const c = climate(sim.seed, e.s), d = el('div', ''); d.append(el('span', `${SEASONS[c.season]}, year ${c.year + 1}`), el('p', e.t)); return d; }) : [el('p', 'Nothing has arrived yet.')]));
}
// Dry delta ground where geese can settle.
let restT = 0, rest = [], restOff = 0;
function restSpots() {
  const t = performance.now(); if (rest.length && t - restT < 3000 && restOff === off()) return rest; restOff = off(); restT = t; rest = [];
  const { base } = world, z = view?.w ? view.w.z : null, y0 = Math.round((480 - Y0) / CELL);
  for (let k = 0; k < world.dz.length; k += 7) { const v = z ? z[k] / 28 - 7 : world.dz[k]; if (v > -0.98 && base[y0 * GW + k] < -1) rest.push([X0 + (k % GW + 0.5) * CELL, 480 - off() + ((k / GW | 0) + 0.5) * CELL]); }
  return rest;
}

// ---------- season, readouts ----------
// How muddy the river is near the way out, so the painted river below matches.
let murk = 0.004, composeT = 0;
function mudAt(f) { let a = 0, n = 0; for (let i = sim.W * (sim.H - 30); i < sim.W * (sim.H - 4); i++) if (f.h[i] > 0.12) { a += f.mud[i]; n++; } return n ? a / n : 0.003; }
const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter']; let labelT = 0, joinT = 0, qOut = 1;
function readouts(sky, q) {
  const t = performance.now(); if (t - labelT < 200) return; labelT = t;
  $('#when').textContent = `${SEASONS[sky.season]}, year ${sky.year + 1}`;
  if (!outside()) return;
  $('#snow').textContent = sky.snow > 0.6 ? 'Deep' : sky.snow > 0.25 ? 'Some' : sky.snow > 0.02 ? 'Thin' : 'None';
  $('#river').textContent = q > 2.2 ? 'Flood' : q > 1.3 ? 'High' : q > 0.75 ? 'Normal' : 'Low';
  const n = view?.w ? view.w.z.reduce((c, z) => c + (z > 168), 0) : world.landArea(), g = Math.round((n - world.land0) / world.land0 * 1000) / 10;
  $('#delta').textContent = (g > 0 ? '+' : '') + g + '%';
}
// If a phone cannot keep up, draw fewer pixels rather than fewer frames.
let prev = 0, slow = 0;
function pace(t) { const d = t - prev; prev = t; if (away || d > 200) return; slow = slow * 0.97 + (d > 25 ? 0.03 : 0); if (slow > 0.6 && quality > 0.55) { quality *= 0.8; slow = 0; fit(true); } }

function plots() { return Object.keys(SLOT).map(k => ({ y: SLOT[k] - off(), here: k === here, state: valleys[k] ? 'open' : canOpen() ? 'ready' : 'shut', text: valleys[k] ? (opened().length > 1 ? TITLE[k] : '') : canOpen() ? `${TITLE[k]}\nTap to open` : `${TITLE[k]}\nWild` })); }

// ---------- frame ----------
let last0 = 0;
function frame() {
  requestAnimationFrame(frame);
  if (!sim) return;
  const t0 = performance.now(); flying(); pace(t0);
  if (glide && !fly) { const d = Math.min(40, t0 - last0), k = Math.exp(-d / 260); cam.x += glide.x * d; cam.y += glide.y * d; glide.x *= k; glide.y *= k; clampCam(); if (Math.hypot(glide.x, glide.y) * cam.s < 0.02) glide = null; }
  if (stroke && !stroke.live && t0 - stroke.t > 90) begin();
  if (stroke && last && brush && !view) work(last, last, true);
  if (held) { // heavy: the rock lags the finger
    held.x += (clampR(held.tx, sim.W) - held.x) * 0.22; held.y += (clampR(held.ty, sim.H) - held.y) * 0.22;
  }
  const running = away || (!view && speed > 0);
  // Wander over a border and you are in the next valley.
  if (world && !fly && !stroke && !away && !view && !pinch && !outside() && !sel?.follow) { const k = cam.y < -6 ? 'up' : cam.y > sim.H + 6 ? 'down' : null, n = k === 'up' ? (here === 'down' ? 'home' : 'up') : k && (here === 'up' ? 'home' : 'down'); if (n && valleys[n]) { enter(n); if (away) fly = null; } }
  if (away) {
    while (sim.step_ < away.to && performance.now() - t0 < 22) advance();
    const f = (sim.step_ - away.from) / (away.to - away.from); $('#bar').style.transform = `scaleX(${Math.min(1, f)})`;
    if (sim.step_ >= away.to) {
      const { label, jump } = away; away = null; document.body.classList.remove('away'); if (jump) { sim.step_ += jump; } record(snap()); save(true);
      if (label === 'new') { goHome(); hist = [snap()]; timeline(); save(true); say(here === 'up' ? 'Upper valley: steep, stony, quick. What you do here flows down to your home valley.' : 'Lower valley: flat, wet, slow. It takes whatever your home valley sends.', 9000); }
      else { document.body.classList.toggle('compare', !!before); home(); }
    }
  } else if (running) {
    const lim = speed === 1 ? 3 : 60, ms = speed === 1 ? 9 : 11;
    for (let k = 0; k < lim && performance.now() - t0 < ms; k++) advance();
    others(t0, ms + 2);
  }
  const f = view ? viewArr : sim, rocks = (view ? view.rocks : sim.rocks).filter(k => k.held || (f.z[(k.y | 0) * sim.W + (k.x | 0)] < k.base + 0.35 + k.r * 0.32));
  const n = view ? 0 : particles(running);
  const sky = view ? climate(sim.seed, view.step) : sim.now, q = view ? sky.flow * sim.flow : sim.discharge() / sim.p.Q; qOut += (q - qOut) * (away ? 0.2 : 0.015);
  if (world) {
    if (!view && t0 - joinT > (away ? 250 : 900)) { joinT = t0; if (world.moved) world.refresh(); else if (!outside() || t0 - composeT > 2500) { world.compose(); composeT = t0; } murk += (mudAt(f) - murk) * 0.3;
      if (canOpen() && asked < strong() && !away && !stroke && book.hidden) { asked = strong(); say(''); offer(); } }
    if (world.dirty) R.world(world);
  }
  const called = !view && sim.flood > 0 ? Math.min(1, sim.flood / 400) : 0;
  R.draw({ z: f.z, h: f.h, veg: f.veg, mud: f.mud, reed: f.reed, tree: f.tree, crown: scene === 'rocks' ? 7 : 3, u: f.u, v: f.v, W: sim.W, H: sim.H, slope: sim.p.slope,
    world: !!world, oy: world ? off() : 0, murk, sky, rain: Math.max(sky.rain, called), q: [q, q, qOut] }, cam, performance.now() / 1000, rocks, brush, seg, outside() ? 0 : n);
  const wild = view ? view.life : sim.life.s, far = !!outside();
  if (away) fauna.draw({ s: null }, 0, 0);
  else fauna.draw({ s: wild, f, W: sim.W, H: sim.H, cam, k: cam.s * innerWidth / canvas.width, sky, step: view ? view.step : sim.step_, touch: brush, world: far, oy: world ? off() : 0, plots: far && world ? plots() : null, moving: !!view || speed > 0, big: scene === 'rocks', rest: far ? restSpots() : null, sel: sel && !far ? sel.q ? { x: sel.q.x, y: sel.q.y, r: 2.2 } : { x: sel.x, y: sel.y, r: 1 } : null }, t0 / 1000, (t0 - last0) / 1000);
  last0 = t0; if (!away) { arrive(); card(f, wild); undoable(); } wildlife(wild); readouts(sky, q);
  drawMap(f);
}
new ResizeObserver(() => document.body.style.setProperty('--dock', $('#dock').offsetHeight + 'px')).observe($('#dock'));
setInterval(() => save(false), 10000);
// Watching needs no touching, so hold the screen on for five minutes after the last touch.
let awake = null, touched = 0;
const lamp = async () => { const want = !document.hidden && performance.now() - touched < 300000; try { if (want && !awake) { awake = await navigator.wakeLock?.request('screen') || null; awake?.addEventListener('release', () => { awake = null; }); } else if (!want && awake) await awake.release(); } catch { /* not allowed here */ } };
addEventListener('pointerdown', () => { touched = performance.now(); lamp(); }, true); setInterval(lamp, 15000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { leftAt = Date.now(); save(true); } else if (leftAt && sim && !away) returned(leftAt);
});
addEventListener('pagehide', () => save(true));

try { R = new Renderer(canvas); fauna = new Fauna($('#fauna')); open(location.hash === '#rocks' ? 'rocks' : 'plain'); frame(); }
catch (e) { say(e.message, 0); }
window.__crick = { get sim() { return sim; }, get hist() { return hist; }, get away() { return away; }, get view() { return view; }, get wide() { return world; }, cam, world: toLand, leave, get fauna() { return fauna; }, get sel() { return sel; }, get valleys() { return valleys; }, get here() { return here; }, enter, openValley, get keys() { return keys(); } };
