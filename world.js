// The painted land around the valleys: mountains above, river mouth and sea below.
import { rng } from './sim.js?v=10';
export const X0 = -220, Y0 = -364, GW = 280, GH = 497, CELL = 2, SEA = -1;
export const SLOT = { up: -216, home: 0, down: 216 }, PH = 216, PW = 120; // valleys, top to bottom
const DY = 480, D0 = (DY - Y0) / CELL, DH = GH - D0; // delta rows
const GRAIN = 0.35, RIM = 34; // RIM: how far a valley's own edge carries on into the painted land
const sm = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// Mountains squeeze into what lies above the upper valley; the lowland stretches to fit the lower one.
const old = y => y < -216 ? (y + 216) * 364 / 148 : y < 0 ? 0 : y < 216 ? y : y < DY ? 216 + (y - 216) * 150 / 264 : y - 114;
// Where the painted river crosses into the upper valley.
export function headwater(seed, cx) { const ph = phase(seed); return Math.max(32, Math.min(88, cx + 18 * Math.sin(-216 / 61 + ph) + 9 * Math.sin(-216 / 23 + ph * 2))); }
const phase = seed => { const r = rng(seed ^ 0x5bd1e995); for (let k = 0; k < 4096; k++) r(); return r() * 6.28; };

// valleys: { home, up?, down? } of live Sims
export class World {
  constructor(valleys) {
    this.valleys = valleys; this.here = 'home'; const sim = this.home = valleys.home;
    const N = GW * GH * 4; this.tex = new Float32Array(N); this.art = new Float32Array(N); this.rand = rng(sim.seed ^ 0x5bd1e995);
    const r = this.rand, lat = Float32Array.from({ length: 4096 }, () => r());
    const n2 = (x, y) => { const ix = Math.floor(x), iy = Math.floor(y), u = sm(0, 1, x - ix), v = sm(0, 1, y - iy), g = (a, b) => lat[(a & 63) + (b & 63) * 64]; return (g(ix, iy) * (1 - u) + g(ix + 1, iy) * u) * (1 - v) + (g(ix, iy + 1) * (1 - u) + g(ix + 1, iy + 1) * u) * v; };
    const ridge = (x, y) => { let s = 0, a = 0.55, f = 1; for (let k = 0; k < 4; k++) { s += a * (1 - Math.abs(2 * n2(x * f + k * 9.1, y * f + k * 5.3) - 1)); a *= 0.48; f *= 2.05; } return s; };
    const ph = r() * 6.28, cx = sim.cx;
    const up = y => Math.max(32, Math.min(88, cx + (18 * Math.sin(y / 61 + ph) + 9 * Math.sin(y / 23 + ph * 2)) * Math.min(1, -y / 90)));
    const dn = this.dn = y => 60 + 24 * Math.sin((y - 300) / 38 + ph) * sm(300, 370, y) * (1 - sm(430, 474, y));
    const pathUp = []; for (let y = 6; y >= -362; y -= 6) pathUp.push([up(Math.min(0, y)), y, y > -4 ? 4.5 : 4.5 + Math.min(0, y + 200) / 160 * 2.6]);
    const paths = [pathUp];
    for (const [y0, side] of [[-238, 1], [-258, -1], [-288, 1], [-312, -1]]) {
      const p = [[up(y0), y0, 1.6]]; let x = up(y0), y = y0, a = side * (0.75 + r() * 0.35);
      for (let k = 1; k < 20; k++) { a += (r() - 0.5) * 0.5; a = side * Math.max(0.35, Math.min(1.25, side * a)); x += Math.sin(a) * 8; y -= Math.cos(a) * 8; p.push([x, y, 1.6 - k * 0.06]); }
      paths.push(p);
    }
    const main = []; for (let y = 320; y <= DY + 14; y += 4) main.push([dn(y), y, y > DY ? 5 - (y - DY) * 0.24 : 5]); paths.push(main);
    this.base = new Float32Array(GW * GH);
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
      const x = X0 + (i + 0.5) * CELL, y = Y0 + (j + 0.5) * CELL, yo = old(y), k = (j * GW + i) * 4;
      let rd = 60;
      if (Math.abs(x - 60) < 210) for (const p of paths) { if (p === pathUp ? y > 40 : p === main ? y < 280 : y > p[0][1] + 40) continue; rd = Math.min(rd, this.dist(p, x, y)); }
      const mid = y < -216 ? 60 + (up(y) - 60) * Math.min(1, (-216 - y) / 40) : 60;
      const half = yo < 0 ? 60 - Math.min(48, -yo * 0.42) : yo < 216 ? 60 : 60 + (yo - 216) * 0.8;
      const d = Math.abs(x - mid) - half * 0.8, wall = Math.min(1, Math.max(0, d / 12)) ** 2 * 0.7;
      const rise = sm(-216, 60, y), amp = yo < 0 ? 9 + 38 * Math.pow(-yo / 364, 1.05) : 9 - 4 * rise - 5 * sm(120, 360, yo);
      const hill = amp * Math.pow(ridge(x / 58, y / 58), 1.6) * sm(4, 62 + 28 * sm(-70, 10, yo), d) * (1 - (1 - sm(0, 26, rd + 4)) * sm(0, 40, -yo));
      const shore = yo - (402 + 26 * (n2(x / 45, 7.7) - 0.5) + Math.abs(x - 60) * 0.05);
      let z = wall * (1 - sm(-70, -10, shore)) + hill + 0.32 * (n2(x / 14, y / 14) - 0.5) + 0.14 * (n2(x / 5, y / 5) - 0.5);
      z = z - 0.75 * sm(-50, 0, shore) - Math.max(0, shore) * 0.045 - (shore > 0 ? 0.25 : 0);
      this.base[k / 4] = z;
      const alt = z > 15 ? 0 : 1, wood = n2(x / 19 + 40, y / 19) + 0.25 * n2(x / 7, y / 7 + 30) - 0.05;
      this.art[k] = z - (y > DY ? 0 : 0.45 * Math.exp(-Math.max(0, rd) / 3)); this.art[k + 1] = rd;
      this.art[k + 2] = shore > -3 ? 0 : Math.min(1, 0.75 + n2(x / 9, y / 9) * 0.5) * (rd < 1 ? 0.2 : 1) * (z > 19 ? 0.15 : 1);
      this.art[k + 3] = rd > 2.5 && shore < -14 ? alt * sm(0.58, 0.8, wood + (z > 1.2 && z < 13 ? 0.2 : 0) + (rd < 14 ? 0.08 : 0)) : 0;
    }
    this.rest = this.art.slice(); // before the valleys and the delta change it
    this.dz = new Float32Array(GW * DH); this.use = new Float32Array(GW * DH); this.age = new Float32Array(GW * DH);
    for (let i = 0; i < GW * DH; i++) this.dz[i] = this.base[D0 * GW + i];
    this.bank = 0; this.walks = 0; this.exits = '';
    for (let k = 0; k < 2600; k++) this.walk(GRAIN); // the river had a mouth before you arrived
    this.land0 = this.landArea(); this.settle(); this.refresh();
  }
  get last() { return this.valleys.down || this.home; }
  settle() { this.seen = this.last.exported; this.exits = ''; } // call when the set of valleys changes
  dist(p, x, y) {
    let best = 1e9;
    for (let k = 1; k < p.length; k++) {
      const [ax, ay, aw] = p[k - 1], [bx, by, bw] = p[k], dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy + 1e-9)));
      const d = Math.hypot(x - ax - dx * t, y - ay - dy * t) - (aw + (bw - aw) * t); if (d < best) best = d;
    }
    return best;
  }
  landArea() { let n = 0; for (const z of this.dz) if (z > SEA + 0.018) n++; return n; }

  // A handful of active channels fan out from the river mouth. Each parcel of sediment rides one to open
  // water and settles, so channels lengthen. Long ones lose out: the river abandons them and breaks a new way.
  branch(th) { return { th, w: this.rand() * 6.28, reach: 20 }; }
  walk(amount) {
    const { dz, use, rand } = this; this.arms ??= [-0.95, -0.5, 0.05, 0.5, 1].map(t => this.branch(t + (rand() - 0.5) * 0.25));
    const arms = this.arms; let sum = 0; for (const a of arms) sum += 1 / a.reach ** 2;
    let r = rand() * sum, arm = arms[0]; for (const a of arms) { r -= 1 / a.reach ** 2; if (r <= 0) { arm = a; break; } }
    let x = (this.dn(DY) - X0) / CELL, y = 0, last = -1;
    for (let d = 0; d < 130; d++) {
      const q = Math.round(y) * GW + Math.round(x), X = q % GW; if (X < 5 || X > GW - 6 || y > DH - 5) break;
      if (q !== last) {
        last = q; use[q] = Math.min(1, use[q] + 0.12); if (d < 9) use[q + 1] = Math.min(1, use[q + 1] + 0.08);
        if (dz[q] > SEA && dz[q] < SEA + 0.3) for (const n of [q - 1, q + 1]) if (dz[n] > SEA && dz[n] < SEA + 0.35) dz[n] += 0.002; // low banks beside the channel
      }
      if (dz[q] < SEA - 0.03 && y > 8) { // open water: a soft lobe around the tip
        arm.reach = arm.reach * 0.9 + d * 0.1;
        const cx = Math.round(x + (rand() - 0.5) * 5), cy = Math.round(y + (rand() - 0.6) * 4);
        for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) {
          const n = (cy + b) * GW + cx + a, f = Math.exp(-(a * a + b * b) / 3.5) * 0.11; if (n < 0 || n >= dz.length) continue;
          dz[n] = Math.max(dz[n], Math.min(SEA + 0.07, dz[n] + amount * f));
        }
        break;
      }
      const a = arm.th * Math.min(1, d / 14) + 0.42 * Math.sin(d * 0.21 + arm.w) + 0.2 * Math.sin(d * 0.53 + arm.w * 3);
      x += Math.sin(a) * 0.8; y += Math.max(0.12, Math.cos(a)) * 0.8;
    }
    if (rand() < 0.0012) { // break out somewhere new, into the widest gap between channels
      const old = arms.reduce((m, a, k) => a.reach > arms[m].reach ? k : m, 0); arms.splice(old, 1);
      const t = [-1.25, ...arms.map(a => a.th).sort((a, b) => a - b), 1.25]; let g = 0; for (let k = 1; k < t.length; k++) if (t[k] - t[k - 1] > t[g + 1] - t[g]) g = k - 1;
      arms.push(this.branch((t[g] + t[g + 1]) / 2 + (rand() - 0.5) * 0.15));
    }
    if (++this.walks % 8 === 0) for (let i = 0; i < use.length; i++) { use[i] *= 0.985; this.age[i] = dz[i] > SEA + 0.02 && use[i] < 0.25 ? Math.min(1, this.age[i] + 0.002) : this.age[i] * 0.97; }
  }
  // Called as the valley runs. Sand comes from whatever the valley loses; fine mud rides high water all the
  // way from the mountains, except what reeds in the valley catch.
  tick() {
    const sim = this.last, out = sim.exported - this.seen; this.seen = sim.exported;
    let reeds = 0; for (let i = 0; i < sim.N; i += 7) reeds += sim.reed[i];
    const mud = 5 * Math.max(0, sim.discharge() / sim.p.Q - 1) * (1 - Math.min(0.7, reeds * 7 / sim.N * 3));
    this.bank += Math.max(0, out) * 3 + mud; // exaggerated so a year of change can be seen
    for (let k = 0; k < 30 && this.bank > GRAIN; k++) { this.bank -= GRAIN; this.walk(GRAIN); this.moved = true; }
  }
  pack() {
    const n = GW * DH, z = new Uint8Array(n), u = new Uint8Array(n), a = new Uint8Array(n);
    for (let i = 0; i < n; i++) { z[i] = Math.max(0, Math.min(255, Math.round((this.dz[i] + 7) * 28))); u[i] = this.use[i] * 255; a[i] = this.age[i] * 255; }
    return { z, u, a, exits: this.exits, arms: this.arms.map(q => ({ ...q })) };
  }
  restore(p) {
    if (!p) return;
    for (let i = 0; i < p.z.length; i++) { if (Math.abs(p.z[i] / 28 - 7 - this.dz[i]) > 0.02) this.dz[i] = p.z[i] / 28 - 7; this.use[i] = p.u[i] / 255; this.age[i] = p.a[i] / 255; }
    if (p.arms) this.arms = p.arms.map(q => ({ ...q })); this.seen = this.last.exported; this.refresh();
  }
  paint(p) {
    const { art, rest } = this;
    for (let i = 0; i < p.z.length; i++) {
      const k = (D0 * GW + i) * 4, z = p.z[i] / 28 - 7, u = p.u[i] / 255, fresh = z > SEA && this.base[D0 * GW + i] < SEA + 0.1;
      art[k] = z - (z > SEA ? 0.1 * Math.min(1, u * 3) : 0); art[k + 1] = Math.min(rest[k + 1], 1.3 - 3.6 * u);
      art[k + 2] = fresh ? p.a[i] / 255 : rest[k + 2]; art[k + 3] = fresh ? Math.max(0, p.a[i] / 255 - 0.75) * 2 : rest[k + 3];
    }
  }
  refresh(over) { this.paint(this.pack()); this.moved = false; this.compose(over); }
  // Lead every channel leaving the lowest valley into the river below.
  lead(f) {
    const { W, H } = this.last, end = (this.valleys.down ? SLOT.down : 0) + PH, y = H - 5, list = []; let a = -1;
    for (let x = 3; x < W - 3; x++) { const wet = f.h[y * W + x] > 0.05; if (wet && a < 0) a = x; if ((!wet || x === W - 4) && a >= 0) { if (x - a > 1) list.push([(a + x - 1) / 2, (x - a) / 2]); a = -1; } }
    const key = list.map(q => Math.round(q[0]) + ',' + Math.round(q[1])).join(';'); if (!list.length || key === this.exits) return; this.exits = key;
    const from = end - 8, to = this.valleys.down ? 478 : 324, J0 = (from - Y0) / CELL | 0, J1 = (to - Y0) / CELL | 0;
    const paths = list.slice(0, 9).map(([x, w]) => { const p = [[x, from, w], [x, end, w]]; for (let k = 1; k <= 10; k++) { const t = k / 10; p.push([x + (this.dn(to) - x) * sm(0, 1, t) + 3 * Math.sin(t * 9 + x) * Math.sin(Math.PI * t), end + (to - end) * t, w + (5 - w) * sm(0.3, 1, t)]); } return p; });
    for (let j = J0; j < J1; j++) for (let i = 0; i < GW; i++) {
      const X = X0 + (i + 0.5) * CELL, Y = Y0 + (j + 0.5) * CELL, k = (j * GW + i) * 4; if (X < -40 || X > 160) continue;
      let rd = 60; for (const p of paths) rd = Math.min(rd, this.dist(p, X, Y));
      this.art[k] = this.base[k / 4] - 0.45 * Math.exp(-Math.max(0, rd) / 3); this.art[k + 1] = rd;
      this.art[k + 2] = this.rest[k + 2] * (rd < 1 ? 0.2 : 1); this.art[k + 3] = rd > 2 ? this.rest[k + 3] : 0;
    }
  }
  // Lay the live valleys over the painting and let their edges run on a little way, so no border shows.
  // over: { name, f } shows one valley from other fields (the past).
  compose(over) {
    const { tex, art, valleys } = this, open = Object.keys(SLOT).filter(k => valleys[k]), F = k => over?.name === k ? over.f : valleys[k];
    this.lead(F(valleys.down ? 'down' : 'home')); tex.set(art);
    const top = SLOT[open[0]], end = SLOT[open[open.length - 1]] + PH, i0 = (-RIM - X0) / CELL | 0, i1 = (PW + RIM - X0) / CELL | 0;
    for (let j = (top - RIM - Y0) / CELL | 0; j < (end + RIM - Y0) / CELL; j++) {
      const Y = Y0 + (j + 0.5) * CELL, cy = Math.max(top + 4, Math.min(end - 5, Y)), name = cy < 0 ? 'up' : cy < PH ? 'home' : 'down', s = valleys[name], f = F(name);
      const ly = Math.max(4, Math.min(s.H - 5, cy - SLOT[name])), y0 = Math.min(s.H - 6, ly | 0), fy = ly - y0;
      for (let i = i0; i < i1; i++) {
        const X = X0 + (i + 0.5) * CELL, lx = Math.max(3, Math.min(s.W - 4, X)), x0 = Math.min(s.W - 5, lx | 0), fx = lx - x0;
        const d = Math.hypot(X - lx, Y - cy), k = 1 - sm(0, RIM, d + 5 * Math.sin(X * 0.9 + Y * 0.7) * sm(3, 14, d)); if (k <= 0) continue;
        const q = y0 * s.W + x0, a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, e = fx * fy, g = v => v[q] * a + v[q + 1] * b + v[q + s.W] * c + v[q + s.W + 1] * e;
        const n = (j * GW + i) * 4, h = g(f.h), rd = 4 - 4.2 * Math.min(1, h / 0.07) - h * 5, z = g(f.z) - 5 - (s.H - ly) * s.p.slope;
        // Below and above, the painted river takes over from the live one at once; beside, water thins out quickly.
        const beyond = Y > end - 5 || Y < top + 4, w = beyond ? 1 - sm(0, 9, d) : d > 0 ? k * k : 1;
        tex[n] += (z - tex[n]) * k; tex[n + 1] += (rd - tex[n + 1]) * w;
        const dry = tex[n + 1] > 1; tex[n + 2] += (Math.min(1, g(f.veg)) - tex[n + 2]) * k; tex[n + 3] += (g(f.tree) - tex[n + 3]) * (d === 0 ? 1 : dry ? 1 - sm(2, 11 + 5 * Math.sin(X * 1.1 + Y), d) : 0);
      }
    }
    // Where two valleys touch, the one you are not in leans toward the one you are.
    const at = this.here, s = valleys[at], f = F(at), R = 22;
    for (const [side, other] of [[-1, at === 'home' ? 'up' : 'home'], [1, at === 'home' ? 'down' : 'home']]) {
      if (at === 'up' && side < 0 || at === 'down' && side > 0 || !valleys[other]) continue;
      const row = side < 0 ? 4 : s.H - 5, edge = SLOT[at] + row;
      for (let j = 0; j <= (R + 5) / CELL; j++) { const J = Math.round((edge - Y0) / CELL - 0.5) + side * j; for (let i = (4 - X0) / CELL | 0; i < (PW - 4 - X0) / CELL; i++) {
        const X = X0 + (i + 0.5) * CELL, x0 = X | 0, q = row * s.W + x0, n = (J * GW + i) * 4, d = j * CELL + 4 * Math.sin(X * 0.7 + j), k = 1 - sm(2, R, d), h = f.h[q];
        tex[n] += (f.z[q] - 5 - (s.H - row) * s.p.slope - tex[n]) * k; tex[n + 1] += (4 - 4.2 * Math.min(1, h / 0.07) - h * 5 - tex[n + 1]) * k; tex[n + 2] += (Math.min(1, f.veg[q]) - tex[n + 2]) * k; tex[n + 3] += (f.tree[q] - tex[n + 3]) * (1 - sm(2, 9 + 5 * Math.sin(X * 1.1), d));
      } }
    }
    this.dirty = true;
  }
}
