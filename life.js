// Animals. Nobody places them: they arrive where the land suits them and leave when it stops.
// All state is plain data in `s`, so it travels with every snapshot. No DOM; runs in Node.
export const TICK = 25; // steps between updates
export const GOAL = { plain: 30, down: 30, up: 26 }; // salmon through in one autumn that open a new valley
const YEAR = 12000, DAMS = 3;
const KIN = { fish: 'Fish are holding in the river.', heron: 'A heron has come to fish the shallows.', beaver: 'Beavers have moved in.', deer: 'Deer have come down to graze.', wolf: 'Wolves have followed the deer.', geese: 'Geese are wintering on the delta.' };
const blank = seed => ({ v: 1, r: seed | 0, fish: 0, lim: '', run: 0, ran: -1, heron: 0, bv: [], old: [], wait: 60, deer: null, many: 0, wolf: null, geese: 0, seen: {}, log: [], tr: [], stump: [] });

// Centre line of a dam. Dams saved before they could grow are straight.
export function spine(d) { if (d.l) return d.l; const l = []; for (let t = -d.a; t <= d.b; t += 0.7) l.push([d.x + d.px * t, d.y + d.py * t]); return l; }

export class Life {
  constructor(sim) { this.sim = sim; this.s = blank(sim.seed ^ 0x3c6ef372); this.reach = new Uint8Array(sim.N); this.queue = new Int32Array(sim.N); this.pond = new Uint8Array(sim.N); this.ponds = 0; this.news = []; this.delta = 1; this.wet = 0.1; this.cap = 0; this.forage = 0.5; this.land = sim.scene !== 'rocks'; }
  rand() { const s = this.s; s.r = (s.r + 0x6d2b79f5) | 0; let t = Math.imul(s.r ^ (s.r >>> 15), 1 | s.r); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  tell(t) { const { s, sim } = this; s.log.push({ s: sim.step_, t }); if (s.log.length > 24) s.log.shift(); this.news.push(t); if (this.news.length > 12) this.news.shift(); }
  first(k) { if (!this.s.seen[k]) { this.s.seen[k] = this.sim.step_ + 1; this.tell(KIN[k]); return true; } return false; }
  pack() { return JSON.parse(JSON.stringify(this.s)); }
  restore(p) { this.s = p ? JSON.parse(JSON.stringify(p)) : blank(this.sim.seed ^ 0x3c6ef372); this.news = []; for (const d of this.dams()) this.line(d); this.survey(); }

  tick() {
    const n = this.sim.step_ / TICK | 0, w = this.sim.now;
    if (n % 4 === 0) { this.survey(); this.water(w); }
    if (!this.land) return;
    this.beavers(w); this.herd(w); this.pack_(w); this.flock(w);
    const { s } = this; while (s.tr.length && (s.tr.length > 150 || this.sim.step_ - s.tr[0][3] > 5000)) s.tr.shift();
  }

  // What the river offers fish: deep enough, shaded, clear, and joined to the sea.
  survey() {
    const { sim, reach, queue } = this, { W, H, N, h, tree, reed, mud, veg } = sim, D = this.land ? 1 : 2.2;
    this.measure(); const own = new Set(this.dams().flatMap(d => d.c)), pass = i => h[i] > 0.05 || h[i] > 0.004 && own.has(i); // fish leap a dam that water runs over
    reach.fill(0); let a = 0, b = 0;
    for (let x = 1; x < W - 1; x++) { const i = (H - 3) * W + x; if (h[i] > 0.05) { reach[i] = 1; queue[b++] = i; } }
    while (a < b) { const i = queue[a++], x = i % W; for (const j of [i - 1, i + 1, i - W, i + W]) if (!reach[j] && j >= W && j < N - W && x > 0 && x < W - 1 && pass(j)) { reach[j] = 1; queue[b++] = j; } }
    let deep = 0, cover = 0, dirt = 0, wet = 0, food = 0, top = 0, shore = 0;
    for (let y = 3; y < H - 3; y++) for (let x = 3, i = y * W + 3; x < W - 3; x++, i++) {
      food += veg[i] + reed[i]; if (h[i] <= 0.05) continue; wet++;
      if (!reach[i]) continue; if (y < 12) top = 1; if (h[i] < 0.14 * D) shore++;
      if (h[i] > 0.2 * D) { deep++; dirt += mud[i]; const c = Math.max(reed[i], tree[i - 3], tree[i + 3], tree[i - 2 * W], tree[i + 2 * W], reed[i - 2], reed[i + 2]); if (this.pond[i]) { deep += 0.6; cover += 1.6; } else cover += Math.min(1, c * 1.5); } // ponds are nurseries
    }
    this.top = top; this.wet = wet / N; this.forage = food / N; this.shore = shore; this.deep = deep;
    this.shade = deep ? cover / deep : 0; this.dirt = deep ? dirt / deep : 0;
    this.cap = Math.min(60, deep * (this.land ? 0.02 : 0.009) * (0.35 + 2.2 * this.shade) * (1 - Math.min(0.6, this.dirt * (this.land ? 40 : 8))) * (top ? 1 : 0.4));
  }
  // Salmon need an open way through this valley and every valley between here and the sea.
  way() { return !!this.top && (!this.lower || this.lower.way()); }
  strength() { return this.way() && this.s.fish > 6 ? Math.round(6 + this.s.fish * 0.5) : 0; }
  water(w) {
    const { s, cap } = this;
    s.fish += (cap - s.fish) * (cap > s.fish ? 0.012 + 0.03 * Math.min(1, w.grow) : 0.05); if (s.fish < 0.5 && cap < 1) s.fish = 0;
    s.lim = !this.way() ? 'way' : this.deep < 250 ? 'deep' : this.dirt > (this.land ? 0.014 : 0.05) ? 'mud' : this.shade < 0.25 ? 'shade' : '';
    if (s.fish > 4) this.first('fish');
    // autumn run, from the sea to the mountains
    if (this.land && w.p > 0.54 && w.p < 0.72) {
      if (s.ran !== w.year) { s.ran = w.year; s.open = 0; s.tried = 0; s.sum = 0; }
      s.tried++; if (this.way()) s.open++;
      s.run = this.strength(); s.sum += s.run;
      if (s.run && s.open === 4) { if (!s.seen.run) { s.seen.run = 1; this.tell('Salmon are running up from the sea.'); } }
    } else {
      if (s.tried) { s.got = Math.round(s.sum / s.tried); if (s.got >= GOAL[this.sim.scene] && !s.strong) { s.strong = w.year + 1; this.tell(`${s.got} salmon made it through. They have opened the way to a new valley.`); }
        if (s.open > s.tried * 0.4) s.fish = Math.min(60, s.fish * 1.25); else if (s.seen.run) this.tell('The autumn salmon could not get through.'); s.tried = 0; }
      s.run = 0;
    }
    const want = w.winter > 0.3 || this.shore < 40 ? 0 : Math.min(3, s.fish / 9 | 0);
    if (want !== s.heron && this.rand() < 0.12) { s.heron += Math.sign(want - s.heron); if (s.heron) this.first('heron'); }
  }

  // ---- beavers ----
  trees(x, y, r = 13) { const { W, H, tree } = this.sim; let n = 0; for (let j = Math.max(2, y - r | 0); j < Math.min(H - 2, y + r); j++) for (let i = Math.max(2, x - r | 0); i < Math.min(W - 2, x + r); i++) { const t = tree[j * W + i]; if (t > 0.2) n += t; } return n; }
  // Look for a narrow, wooded reach. The dam line runs bank to bank across the current.
  site(quiet) { // quiet: side channels only
    const { sim, s } = this, { W, H, h, z, u, v, rock } = sim; let best = null;
    for (let k = 0; k < 420; k++) {
      const x = 8 + this.rand() * (W - 16) | 0, y = 34 + this.rand() * (H - 74) | 0, i = y * W + x, sp = Math.hypot(u[i], v[i]);
      if (h[i] < 0.06 || sp < 0.1 || rock[i] > z[i]) continue;
      if ([...s.bv.map(c => c.dam), ...s.old].some(d => d && Math.abs(d.y - y) < 36)) continue;
      const px = -v[i] / sp, py = u[i] / sp, lv = z[i] + h[i]; let bank = 1e9, ends = [];
      for (const dir of [-1, 1]) {
        let t = 0; for (; t < 10; t += 0.5) { const q = sim.at(x + px * t * dir, y + py * t * dir); if (h[q] < 0.02) break; }
        if (t >= 10) break; let hi = 0; for (let e = 0; e < 4; e++) hi = Math.max(hi, z[sim.at(x + px * (t + e) * dir, y + py * (t + e) * dir)]);
        ends.push(t + 1.5); bank = Math.min(bank, hi);
      }
      if (ends.length < 2) continue; const wide = ends[0] + ends[1]; if (wide > 17) continue; const share = h[i] * sp * wide * 0.7 / sim.p.Q, side = share > 0.02 && share < 0.4; if (!side && (quiet || wide < 5 || h[i] < 0.12)) continue;
      if (bank - 0.03 < lv - 0.04) continue; // banks too low to hold a pond
      const wood = this.trees(x, y); if (wood < (side ? 14 : 22)) continue;
      const score = Math.min(60, wood) + (side ? 60 + share * 60 : 0) - wide + // side channels first: the main river is hard to hold
        Math.min(0.4, bank - lv) * 30;
      if (!best || score > best.score) best = { score, x, y, px, py, ends, crest: Math.min(lv + 0.12, bank - 0.03), dx: u[i] / sp, dy: v[i] / sp };
    }
    return best;
  }
  build(q) {
    const { sim } = this, set = new Set();
    for (let t = -q.ends[0]; t <= q.ends[1]; t += 0.4) for (const a of [0, 0.8]) set.add(sim.at(q.x + q.px * t + q.dx * a, q.y + q.py * t + q.dy * a));
    const c = [...set]; return { x: q.x, y: q.y, px: q.px, py: q.py, a: q.ends[0], b: q.ends[1], c, z: c.map(i => sim.z[i]), crest: q.crest, p: 0.02, dry: 0, l: spine({ ...q, a: q.ends[0], b: q.ends[1] }), low: q.crest, area: 0, poor: 0 };
  }
  line(d) { if (!d.l) { d.l = spine(d); d.low = d.crest; d.area = 0; d.poor = 0; } }
  // Beavers follow the sound of running water. Where the river slips round an end, the dam grows that way along
  // the highest ground; once both ends are tied in, it goes up. They stop when the pond suits the family.
  extend(d, room) {
    const { sim } = this, { W, H, z, h } = sim; let grew = false;
    for (const end of [0, 1]) {
      if (d.l.length > 64) break;
      const n = d.l.length, [x, y] = end ? d.l[n - 1] : d.l[0], [x2, y2] = end ? d.l[Math.max(0, n - 5)] : d.l[Math.min(n - 1, 4)], a0 = Math.atan2(y - y2, x - x2);
      if (z[sim.at(x, y)] >= d.crest + 0.02 && !d.c.includes(sim.at(x, y))) continue;
      let damp = false; for (let j = -2; j <= 2 && !damp; j++) for (let k = -2; k <= 2; k++) if (h[sim.at(x + k, y + j)] > 0.03) { damp = true; break; }
      if (!damp) continue; // nothing leaking here
      let best = null; for (const t of [0, -0.45, 0.45]) { const X = x + Math.cos(a0 + t) * 0.7, Y = y + Math.sin(a0 + t) * 0.7; if (X < 2 || Y < 6 || X > W - 3 || Y > H - 7) continue; const X3 = x + Math.cos(a0 + t) * 3, Y3 = y + Math.sin(a0 + t) * 3, s = z[sim.at(X3, Y3)] - Math.abs(t) * 0.05; if (!best || s > best.s) best = { s, X, Y }; }
      if (!best) continue; const i = sim.at(best.X, best.Y); if (z[i] >= d.crest + 0.02) continue;
      if (end) d.l.push([best.X, best.Y]); else d.l.unshift([best.X, best.Y]);
      if (!d.c.includes(i)) { d.c.push(i); d.z.push(z[i]); } grew = true;
    }
    if (!grew && room && d.crest < d.low + 0.42) { d.crest += 0.012; grew = true; }
    return grew;
  }
  // Still water held up behind each dam.
  measure() {
    const { sim, pond, queue } = this, { W, N, z, h, u, v } = sim; pond.fill(0); this.ponds = 0;
    for (const d of this.dams()) {
      let a = 0, b = 0; const lv = d.crest + 0.15, floor = d.crest - 0.05, own = new Set(d.c);
      const add = i => { if (i < W * 4 || i >= N - W * 4 || pond[i] || own.has(i) || h[i] < 0.08 || z[i] + h[i] < floor || z[i] + h[i] > lv || u[i] * u[i] + v[i] * v[i] > 0.16) return; pond[i] = 1; queue[b++] = i; };
      for (const i of d.c) for (const j of [i - 1, i + 1, i - W, i + W]) add(j);
      while (a < b && b < 2500) { const i = queue[a++]; add(i - 1); add(i + 1); add(i - W); add(i + W); }
      d.area = b; this.ponds += b;
    }
  }
  // A drained pond leaves deep, rich silt: it greens over at once.
  drain(d) {
    const { sim, pond } = this, { W, N, veg } = sim; let n = 0; this.measure(); if (d.area < 60) return;
    for (let i = W; i < N - W; i++) if (pond[i] && Math.hypot(i % W - d.x, (i / W | 0) - d.y) < 45) { veg[i] = Math.max(veg[i], 0.75); n++; }
    if (n > 60) this.tell('A beaver pond is draining. Meadow will follow.');
  }
  dams() { return [...this.s.bv.map(c => c.dam).filter(Boolean), ...this.s.old]; }
  top_(d, k) { return d.z[k] + Math.max(0, d.crest - d.z[k]) * Math.min(1, d.p); }
  stamp(rock) { for (const d of this.dams()) for (let k = 0; k < d.c.length; k++) { const t = this.top_(d, k); if (t > rock[d.c[k]]) rock[d.c[k]] = t; } }
  hit(x, y, r) { // digging through a dam
    for (const c of this.s.bv) if (c.dam && this.near(c.dam, x, y, r)) { c.dam.p -= 0.03; if (c.dam.p < 0.3) { c.dam = null; c.rest = 45; } }
    this.s.old = this.s.old.filter(d => !this.near(d, x, y, r) || (d.p -= 0.03) > 0.3);
  }
  near(d, x, y, r) { const W = this.sim.W; return d.c.some(i => Math.hypot(i % W - x, (i / W | 0) - y) < r); }
  fell(c) {
    const { sim, s } = this, { W, H, tree } = sim; let bi = -1, bd = 1e9;
    for (let k = 0; k < 60; k++) { const x = c.x + (this.rand() - 0.5) * 28 | 0, y = c.y + (this.rand() - 0.5) * 28 | 0; if (x < 3 || y < 3 || x > W - 4 || y > H - 5) continue; const i = y * W + x; if (tree[i] < 0.3) continue; const d = Math.hypot(x - c.x, y - c.y) - tree[i] * 3; if (d < bd) { bd = d; bi = i; } }
    if (bi < 0) return false;
    const x = bi % W, y = bi / W | 0; sim.brush(x, y, 2.4, (i, w) => { tree[i] *= 1 - Math.min(1, w * 1.4); });
    s.stump.push([x, y, sim.step_]); if (s.stump.length > 50) s.stump.shift(); c.tx = x; c.ty = y; return true;
  }
  beavers(w) {
    const { s, sim } = this, q = sim.discharge() / sim.p.Q; let change = false;
    const cold = w.winter > 0.3;
    if (--s.wait <= 0 && !cold) {
      s.wait = 40 + this.rand() * 40;
      if (s.bv.length < DAMS && this.wet < 0.27 && sim.step_ > YEAR * 0.3 && this.rand() < 0.5) { const t = this.site(); if (t) { s.bv.push({ x: t.x - t.dx * 5, y: t.y - t.dy * 5, fam: 2, hunger: 0, wood: 0, rest: 0, dam: this.build(t) }); this.first('beaver'); s.wait = 260; } }
    }
    for (const c of s.bv) {
      const d = c.dam;
      if (!d) { if (--c.rest <= 0 && !cold) { const t = this.wet < 0.29 ? this.site() : null; if (t) { c.dam = this.build(t); c.x = t.x - t.dx * 5; c.y = t.y - t.dy * 5; c.wood = 0; } else if (++c.hunger > 12) c.gone = 'Beavers left. Too few trees by the water.'; c.rest = 20; } continue; }
      const small = d.area < 130 * c.fam, room = small && this.wet < 0.32, need = d.p < 0.98 || !!d.busy, every = need ? 10 : 26;
      if (!cold && (sim.step_ / TICK | 0) % every === 0) { if (this.fell(c)) { c.wood = Math.min(3, c.wood + 1); c.hunger = 0; } else if (++c.hunger > 10) c.gone = 'Beavers moved on. They had cut the trees within reach.'; }
      if (need && c.wood > 0 && !cold) { d.p = Math.min(1, d.p + 0.014); c.wood -= 0.05; change = true; if (d.p > 0.8 && !d.told) { d.told = 1; s.log.push({ s: sim.step_, t: 'Beavers finished a dam.' }); this.news.push('Beavers finished a dam.'); } }
      if (d.p > 0.6 && !cold && (sim.step_ / TICK | 0) % 3 === 0) { d.busy = c.wood > 0 && this.extend(d, room); if (d.busy) { change = true; c.wood -= 0.06; } }
      // No pond to show for it: look for a quieter channel nearby.
      if (d.told && d.area < 70 && !cold && ++d.poor > 100) { d.poor = 60; const t = this.site(true); if (t) { s.old.push(d); c.dam = this.build(t); c.x = t.x - t.dx * 5; c.y = t.y - t.dy * 5; c.wood = 1; this.tell('Beavers moved to a quieter channel.'); change = true; continue; } } else if (d.area >= 70) d.poor = 0;
      if (d.area > 250 && !d.big) { d.big = 1; this.tell('A beaver pond has spread behind a dam.'); }
      if (d.p > 0.9 && w.p > 0.2 && w.p < 0.25 && c.kits !== w.year) { c.kits = w.year; c.fam = Math.min(5, c.fam + 1); }
      // If the river has gone round, the dam is no use to anyone.
      let run = 0; for (const i of d.c) run = Math.max(run, sim.h[i]); d.dry = d.p > 0.5 && run < 0.03 ? d.dry + 1 : 0;
      if (d.dry > 90) { this.drain(d); s.old.push(d); c.dam = null; c.rest = 10; s.log.push({ s: sim.step_, t: 'The river went around a beaver dam.' }); }
    }
    for (const c of s.bv) if (c.gone) { this.tell(c.gone); if (c.dam) { this.drain(c.dam); s.old.push(c.dam); } s.wait = 200; }
    s.bv = s.bv.filter(c => !c.gone);
    for (const d of s.old) { d.p -= 0.0016; change = true; }
    // storms
    if (q > 1.9) for (const d of this.dams()) { let f = 0; for (const i of d.c) f += sim.h[i] * Math.hypot(sim.u[i], sim.v[i]); d.p = Math.max(0.02, d.p - (q - 1.9) * 0.07 * Math.min(1, 0.15 + f / d.c.length * 4)); change = true; }
    for (const c of s.bv) if (c.dam && c.dam.p < 0.3 && c.dam.told) { this.drain(c.dam); c.dam = null; c.rest = 40; this.tell('High water broke a beaver dam.'); change = true; }
    const m = s.old.length; s.old = s.old.filter(d => d.p > 0.3); if (change || m !== s.old.length) sim.stampRocks();
  }

  // ---- deer and wolves ----
  track(x, y, kind, a) { this.s.tr.push([+x.toFixed(1), +y.toFixed(1), kind, this.sim.step_, +a.toFixed(2)]); }
  herd(w) {
    const { s, sim } = this, { W, H, veg, reed, tree, h, moist } = sim; let d = s.deer;
    if (!d) { if (this.forage > 0.28 && w.winter < 0.2 && sim.step_ > YEAR * 0.12 && this.rand() < 0.006) { const e = this.rand() < 0.5; s.deer = { n: 3 + this.rand() * 3 | 0, x: e ? 4 : W - 5, y: 40 + this.rand() * 130, gx: 60, gy: 100, stay: 0, fat: 0.6, scare: 0 }; this.first('deer'); } return; }
    const wolf = s.wolf;
    if (d.stay <= 0) {
      let bs = -1e9; for (let k = 0; k < 34; k++) {
        const x = 5 + this.rand() * (W - 10) | 0, y = 8 + this.rand() * (H - 18) | 0, i = y * W + x; if (h[i] > 0.12) continue;
        if (tree[i] > 0.5) continue; const young = tree[i] > 0.05 && tree[i] < 0.5 ? 0.6 : 0; let c = veg[i] * 0.7 + young - Math.hypot(x - d.x, y - d.y) / (wolf ? 80 : 22);
        c += wolf ? -0.7 * moist[i] - (Math.hypot(x - wolf.x, y - wolf.y) < 35 ? 1 : 0) : moist[i] * 1.1 + reed[i]; // thickets by the water are where wolves wait
        if (c > bs) { bs = c; d.gx = x; d.gy = y; }
      }
      d.stay = wolf ? 14 + this.rand() * 14 : 45 + this.rand() * 45;
    }
    const dx = d.gx - d.x, dy = d.gy - d.y, L = Math.hypot(dx, dy), sp = d.scare > 0 ? 1.3 : 0.45; if (d.scare > 0) d.scare--;
    if (L > 1.5) { d.x += dx / L * Math.min(sp, L); d.y += dy / L * Math.min(sp, L); if ((d.walk = (d.walk || 0) + 1) % 4 === 0) this.track(d.x, d.y, 0, Math.atan2(dy, dx)); } else d.stay--;
    // grazing: seedlings and reeds go first; hooves wear down banks
    let ate = 0; const g = d.n * (L > 1.5 ? 0.002 : 0.006) * (w.winter > 0.3 ? 0.6 : 1);
    sim.brush(d.x, d.y, 6, (i, k) => { const a = g * k * 1.6; ate += Math.min(veg[i], a) + Math.min(reed[i], a); veg[i] = Math.max(0, veg[i] - a); reed[i] = Math.max(0, reed[i] - a * 1.5); if (tree[i] < 0.45) { const t = tree[i] - a * 1.5; tree[i] = t > 0.01 ? t : 0; } });
    if (L <= 1.5 && ate < g * 14) d.stay = 0; // eaten out: walk on
    d.fat += (Math.min(1, ate / (g * 40 + 1e-6)) - d.fat) * 0.02;
    if (w.p > 0.15 && w.p < 0.25 && d.born !== w.year) { d.born = w.year; d.n = Math.min(18, d.n + Math.round(d.n * 0.45 * Math.min(1, d.fat * 1.4) * Math.min(1, this.forage * 2.2))); }
    if (w.winter > 0.4 && d.cold !== w.year) { d.cold = w.year; const k = Math.max(0, d.n - this.forage * 36) * 0.5 + (d.fat < 0.4 ? 2 : 0); d.n -= Math.round(k); }
    if (d.n < 2) { s.deer = null; this.tell('The last deer have gone.'); return; }
    s.many = d.n >= 9 ? s.many + 1 : Math.max(0, s.many - 1);
  }
  pack_(w) {
    const { s } = this, d = s.deer; let f = s.wolf;
    if (!f) { if (d && s.many > 170 && this.rand() < 0.008) { s.wolf = f = { n: 3, x: this.rand() < 0.5 ? 4 : this.sim.W - 5, y: d.y > 100 ? 12 : 190, ate: 0, hunt: 0 }; this.first('wolf'); } return; }
    f.ate++; if (!d || d.n < 4 || f.ate > 520) { s.wolf = null; s.many = 0; this.tell('The wolves have moved on.'); return; }
    if (!f.hunt && this.rand() < 0.012) f.hunt = 90;
    const dx = d.x - f.x, dy = d.y - f.y, L = Math.hypot(dx, dy) || 1;
    let v = 0; if (f.hunt) { f.hunt--; v = 1; } else if (L > 32) v = 0.5;
    if (v) { f.x += dx / L * v; f.y += dy / L * v; if ((f.walk = (f.walk || 0) + 1) % 4 === 0) this.track(f.x, f.y, 1, Math.atan2(dy, dx)); }
    if (f.hunt && L < 12) d.scare = 14, d.stay = Math.min(d.stay, 0);
    if (f.hunt && L < 3.5) { f.hunt = 0; if (this.rand() < 0.45) { d.n--; f.ate = 0; } }
    if (w.p > 0.2 && w.p < 0.25 && f.pups !== w.year) { f.pups = w.year; f.n = Math.min(6, f.n + 1); }
  }
  // Geese winter on the delta: more land, more geese.
  flock(w) {
    const { s } = this, here = w.p > 0.62 || w.p < 0.08;
    if (here && s.goose !== w.year && w.p > 0.62) { s.goose = w.year; const n = Math.round(Math.max(6, Math.min(160, 24 * this.delta ** 6))), was = s.geeseWas; s.geese = n; if (!this.first('geese') && was && n > was * 1.3) this.tell(`More geese this winter: ${n}.`); s.geeseWas = n; }
    if (!here) s.geese = 0;
  }
}

// Who is here and what they say about the land.
export function report(s, plain) {
  if (!s) return [];
  const f = Math.round(s.fish), way = 'The way through is blocked.', list = [['Fish', f ? `${f}` : 'None', s.lim === 'way' ? way : s.lim === 'deep' ? 'Water is too shallow.' : s.lim === 'mud' ? 'Water is muddy. Banks are washing away.' : s.lim === 'shade' ? 'Want shade: trees or reeds at the edge.' : 'Deep, shaded, clear water.'],
    ['Herons', s.heron ? `${s.heron}` : 'None', s.heron ? 'Good fishing in the shallows.' : 'Come for plenty of fish. Gone in winter.']];
  if (!plain) return list;
  const dams = s.bv.filter(c => c.dam && c.dam.p > 0.7).length, d = s.deer, w = s.wolf;
  list.push(['Beavers', s.bv.length ? `${s.bv.reduce((n, c) => n + c.fam, 0)}` : 'None', s.bv.length ? dams ? `${dams} dam${dams > 1 ? 's' : ''} standing, ${pondWord(s)}.` : 'Building.' : 'Want woods beside a narrow channel.'],
    ['Deer', d ? `${d.n}` : 'None', !d ? 'Want plenty of grass.' : w ? 'Wary. Keeping off the banks.' : d.n > 11 ? 'Many. Banks are thinning.' : 'Grazing by the water.'],
    ['Wolves', w ? `${w.n}` : 'None', w ? 'Keeping the deer on the move.' : 'Come when deer are many.'],
    ['Geese', s.geese ? `${s.geese}` : 'None', s.geese ? 'Wintering on the delta.' : s.geeseWas ? `Back in autumn. Last flock: ${s.geeseWas}.` : 'Come in autumn. Bigger delta, bigger flock.']);
  return list;
}
function pondWord(s) { const a = s.bv.reduce((n, c) => n + (c.dam?.area || 0), 0); return a > 400 ? 'holding a wide pond' : a > 120 ? 'holding a pond' : a > 25 ? 'holding a small pool' : 'no pond yet'; }
