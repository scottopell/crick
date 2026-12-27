// Miniature river: local-inertial shallow water + erodible bed + plants.
// Units are arbitrary "cells". Runs in browsers and in Node (no DOM use).
import { climate } from './climate.js?v=11';
import { Life, TICK } from './life.js?v=11';
const G = 9.8, DRY = 0.004;

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function noise(W, H, scale, rand) {
  const gw = Math.ceil(W / scale) + 2, gh = Math.ceil(H / scale) + 2;
  const g = Float32Array.from({ length: gw * gh }, () => rand() * 2 - 1);
  const s = t => t * t * (3 - 2 * t), out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const fx = x / scale, fy = y / scale, ix = fx | 0, iy = fy | 0;
    const u = s(fx - ix), v = s(fy - iy), k = iy * gw + ix;
    out[y * W + x] = (g[k] * (1 - u) + g[k + 1] * u) * (1 - v) + (g[k + gw] * (1 - u) + g[k + gw + 1] * u) * v;
  }
  return out;
}

export const SCENES = {
  plain: {
    W: 120, H: 216, slope: 0.013, dt: 0.2, cf: 0.025, Q: 3.9, inlet: 9, chan: 7, chanDepth: 0.42,
    ks: 0.016, uc2: 0.22, kd: 3, repose: 0.55, advect: false, vegGrow: 1 / 9000, rocks: 0, rockR: 2.2, relief: 0.16, wander: 13, floodQ: 3.2, seep: 0.0006, silt: 0.00004, trap: 0.00006, spill: 0.12, drown: 0.09, pulse: 0.7, helix: 5, hold: 5, damp: 0.05,
  },
  rocks: {
    W: 112, H: 200, slope: 0.011, dt: 0.13, cf: 0.02, Q: 36, inlet: 34, chan: 38, chanDepth: 1.0,
    ks: 0.006, uc2: 0.55, kd: 1.5, repose: 0.6, advect: true, vegGrow: 1 / 14000, rocks: 6, rockR: 6, relief: 0.14, wander: 7, floodQ: 2.2, seep: 0.0006, silt: 0.00004, trap: 0.00006, spill: 0.12, drown: 0.09, pulse: 0, helix: 0, hold: 9, damp: 0.03,
  },
};

// Neighbouring valleys: the same rules on steeper, stonier ground above and flatter ground below.
SCENES.up = { ...SCENES.plain, slope: 0.015, wander: 9, relief: 0.2, rocks: 4, rockR: 2 };
SCENES.down = { ...SCENES.plain, slope: 0.0115, wander: 16, relief: 0.13 };

const act0 = (qs, i, j) => qs[i] > 0 && qs[j] > 0;

export class Sim {
  // site: { cx, end } fixes where the river enters and leaves, so valleys line up
  constructor(scene, seed = 1, site = {}) {
    this.site = site;
    this.scene = scene; this.p = SCENES[scene]; this.seed = seed;
    const { W, H } = this.p, N = W * H;
    this.W = W; this.H = H; this.N = N;
    for (const k of ['z', 'h', 'qx', 'qy', 'u', 'v', 'qs', 'veg', 'rock', 'near', 'dz', 'lim', 'nqx', 'nqy', 'mud', 'b', 'e', 'reed', 'tree', 'moist', 'cv'])
      this[k] = new Float32Array(N);
    this.rocks = []; this.step_ = 0; this.flow = 1; this.flood = 0; this.exported = 0; this.soak = 1; this.gravel = 0.3; this.now = climate(seed, 0);
    this.load = 1; this.out = new Float32Array(W); this.rand = rng(seed); this.life = new Life(this); this.generate();
  }

  generate() {
    const { W, H, p, site } = this, r = this.rand;
    const a = noise(W, H, 22, r), b = noise(W, H, 7, r), c = noise(W, H, 2, r);
    const ph = r() * 6.28, ph2 = r() * 6.28;
    this.cx = W * (0.42 + r() * 0.16) | 0; if (site.cx) this.cx = site.cx;
    let sum = 0;
    for (let y = 0; y < H; y++) {
      const ramp = Math.min(1, y / 40);
      let mid = this.cx + ramp * p.wander * (Math.sin(y / 27 + ph) - Math.sin(ph) * (1 - ramp) + 0.4 * Math.sin(y / 11 + ph2));
      if (site.end) { const t = Math.max(0, Math.min(1, (y - H * 0.45) / (H * 0.45))); mid += (site.end - mid) * t * t * (3 - 2 * t); }
      for (let x = 0; x < W; x++) {
        const i = y * W + x, d = Math.abs(x - mid) / (p.chan / 2);
        const edge = Math.max(0, Math.abs(x - W / 2) / (W / 2) - 0.8) * 5;
        this.z[i] = 5 + (H - y) * p.slope + p.relief * (a[i] + 0.35 * b[i] + 0.2 * c[i]) + edge * edge * 0.7
          - p.chanDepth * Math.exp(-(d ** 4) * 0.5);
        this.veg[i] = d > 1.5 ? Math.min(1, Math.max(0, 0.55 + a[i] * 0.7 + b[i] * 0.4)) : 0;
        if (d > 1.7 && b[i] > 0.25 && a[i] > -0.2) this.tree[i] = Math.min(1, (b[i] - 0.25) * 2.5);
        sum += this.z[i];
      }
    }
    this.mean = sum / this.N;
    this.start = this.z.slice();
    this.lip = [0, 1, 2, 3].map(r => this.z[r * W + this.cx]); this.feed = new Float32Array(W); for (let k = 0; k < p.inlet; k++) this.feed[this.cx - (p.inlet >> 1) + k] = 1 / p.inlet;
    this.z0 = this.z.slice(0, W * 4); // the river enters over a bed of fixed height
    for (let k = 0; k < p.rocks; k++)
      this.addRock(this.cx + (r() - 0.5) * p.chan * 1.2, H * (0.2 + 0.65 * (k + r() * 0.6) / p.rocks), p.rockR * (0.6 + r() * 0.6));
  }

  // Water enters where the valley above lets it out, and carries as much gravel as that valley sheds.
  join(above) {
    const { W, feed } = this, o = above.out; let sum = 0; const q = new Float32Array(W);
    for (let x = 4; x < W - 4; x++) { q[x] = Math.max(0, 0.25 * o[x - 1] + 0.5 * o[x] + 0.25 * o[x + 1]); sum += q[x]; }
    if (sum < 0.2) return;
    let s2 = 0; for (let x = 0; x < W; x++) { if (q[x] < sum * 0.012) q[x] = 0; s2 += q[x]; }
    if (s2 > 0) for (let x = 0; x < W; x++) { feed[x] += (q[x] / s2 - feed[x]) * 0.12; if (feed[x] < 1e-4) feed[x] = 0; }
    this.load = Math.max(0.4, Math.min(1.7, (above.shed ?? 0.04) / 0.04));
  }
  // A newly opened valley starts out matching the one beside it. side: 'top' or 'bottom' edge of this valley.
  meet(o, side) {
    const { W, H } = this, R = 40, from = side === 'top' ? H - 5 : 4, rel = (s, i, y) => s.z[i] - (H - y) * s.p.slope;
    for (let r = 0; r < R; r++) {
      const y = side === 'top' ? r : H - 1 - r, t = Math.max(0, 1 - Math.max(0, r - 4) / (R - 4)), k0 = t * t * (3 - 2 * t);
      for (let x = 0; x < W; x++) {
        const i = y * W + x, j = from * W + x, k = Math.max(0, Math.min(1, k0 * (1 + 0.5 * Math.sin(x * 0.5 + r * 0.3) * (1 - k0))));
        this.z[i] += (rel(o, j, from) + (H - y) * this.p.slope - this.z[i]) * k;
        this.veg[i] += (o.veg[j] - this.veg[i]) * k; if (r < 6 + 5 * Math.sin(x * 0.9)) this.tree[i] += (o.tree[j] - this.tree[i]) * k; this.reed[i] += (o.reed[j] - this.reed[i]) * k;
      }
    }
  }
  at(x, y) { return Math.max(1, Math.min(this.H - 2, Math.round(y))) * this.W + Math.max(1, Math.min(this.W - 2, Math.round(x))); }
  bedAt(x, y) {
    const { W, H } = this;
    x = Math.max(0, Math.min(W - 1, x | 0)); y = Math.max(0, Math.min(H - 1, y | 0));
    return this.z[y * W + x];
  }
  addRock(x, y, r) {
    const k = { x, y, r, base: this.bedAt(x, y), seed: this.rand() };
    this.rocks.push(k); this.stampRocks(); return k;
  }
  rockAt(x, y, pad = 2) {
    let best = null, bd = 1e9;
    for (const k of this.rocks) { const d = Math.hypot(k.x - x, k.y - y) - k.r; if (d < pad && d < bd) { bd = d; best = k; } }
    return best;
  }
  // rock[] = absolute top of any rock in the cell (0 = none); near[] = scour boost beside rocks
  stampRocks() {
    const { W, H, rock, near } = this;
    rock.fill(0); near.fill(0);
    for (const k of this.rocks) {
      if (k.held) continue;
      const R = Math.ceil(k.r + 3), cx = Math.round(k.x), cy = Math.round(k.y);
      for (let y = Math.max(1, cy - R); y <= Math.min(H - 2, cy + R); y++)
        for (let x = Math.max(1, cx - R); x <= Math.min(W - 2, cx + R); x++) {
          const d = Math.hypot(x - k.x, y - k.y), i = y * W + x;
          if (d <= k.r) rock[i] = Math.max(rock[i], k.base + 0.35 + k.r * 0.32 * Math.sqrt(1 - (d / k.r) ** 2));
          else if (d < k.r + 2.5) near[i] = Math.max(near[i], 1 - (d - k.r) / 2.5);
        }
    }
    this.life.stamp(rock); // beaver dams block water just as rocks do
  }
  // A rock sinks as the bed around it is scoured away.
  settleRocks() {
    let moved = false;
    for (const k of this.rocks) {
      if (k.held) continue;
      let s = 0; const n = 12;
      for (let j = 0; j < n; j++) { const t = j / n * 6.283; s += this.bedAt(k.x + Math.cos(t) * (k.r + 1.5), k.y + Math.sin(t) * (k.r + 1.5)); }
      const t = s / n;
      if (t < k.base - 0.02) { k.base += (t - k.base) * 0.05; moved = true; }
    }
    if (moved) this.stampRocks();
  }

  // amt > 0 raises ground, < 0 digs. Brush is smooth.
  sculpt(x, y, r, amt) {
    if (amt < 0) this.life.hit(x, y, r);
    this.brush(x, y, r, (i, w) => { this.z[i] = Math.max(0.5, Math.min(12, this.z[i] + amt * w)); if (amt < 0) this.veg[i] *= 1 - w * 0.8; else this.veg[i] *= 1 - w * 0.5; this.tree[i] *= 1 - w * 0.6; this.reed[i] *= 1 - w * 0.8; });
  }
  // A cut that starts under water keeps that bed level: it never climbs over a bank on its way out.
  beginCut(x, y) {
    const i = Math.max(1, Math.min(this.H - 2, y | 0)) * this.W + Math.max(1, Math.min(this.W - 2, x | 0));
    return { floor: this.h[i] > 0.04 ? this.z[i] - 0.12 : null };
  }
  cut(c, x, y, r, amt) {
    this.sculpt(x, y, r, -amt);
    if (c.floor === null) return;
    c.floor = Math.max(0.5, c.floor - amt * 0.03); // slight fall keeps water moving; holding still digs deeper
    this.brush(x, y, r, (i, w) => {
      const t = c.floor + (1 - w) * 0.7;
      if (this.z[i] > t) { this.z[i] = t; this.veg[i] *= 0.2; this.tree[i] *= 0.2; }
    });
  }
  // Lands saved before both river ends had fixed levels are tilted, with trenches along both edges.
  // Take out the tilt row by row and refill the edges; channels and hills keep their shape.
  level() {
    const { W, H, z, p } = this, off = new Float32Array(H), T0 = 10, T1 = H - 24;
    for (let y = 0; y < H; y++) { let s = 0; for (let x = 0; x < W; x++) s += z[y * W + x] - this.start[y * W + x]; off[y] = s / W; }
    for (let y = T0; y <= T1; y++) {
      let s = 0, n = 0; for (let k = Math.max(T0, y - 10); k <= Math.min(T1, y + 10); k++) { s += off[k]; n++; }
      for (let x = 0; x < W; x++) z[y * W + x] -= s / n;
    }
    for (let y = 0; y < T0; y++) for (let x = 0; x < W; x++) z[y * W + x] = z[T0 * W + x] + (T0 - y) * p.slope;
    for (let y = T1 + 1; y < H; y++) for (let x = 0; x < W; x++) z[y * W + x] = z[T1 * W + x] - (y - T1) * p.slope;
    for (const k of this.rocks) k.base = this.bedAt(k.x, k.y);
    this.stampRocks();
  }
  // Plants what suits the spot: reeds in shallows, grass and young trees on land.
  plant(x, y, r) { this.brush(x, y, r, (i, w) => {
      if (this.h[i] > 0.35 || this.rock[i] > this.z[i]) return;
      if (this.h[i] > 0.03) this.reed[i] = Math.min(1, this.reed[i] + w * 0.25);
      else { this.veg[i] = Math.min(1, this.veg[i] + w * 0.3); this.tree[i] = Math.max(this.tree[i], Math.min(0.5, this.tree[i] + w * 0.12)); }
    }); }
  brush(x, y, r, f) {
    const { W, H } = this, R = Math.ceil(r);
    for (let j = Math.max(1, (y | 0) - R); j <= Math.min(H - 2, (y | 0) + R); j++)
      for (let i = Math.max(1, (x | 0) - R); i <= Math.min(W - 2, (x | 0) + R); i++) {
        const d = Math.hypot(i - x, j - y) / r; if (d < 1) f(j * W + i, (1 - d * d) ** 2);
      }
  }

  discharge() {
    const f = this.flood > 0 ? Math.sin(Math.PI * Math.min(1, this.flood / this.floodLen)) : 0;
    // Mountain weather, softened in the close-up scene, plus any flood you call for.
    const m = 1 + (this.now.flow - 1) * (this.p.floodQ - 1) / 2.2;
    return this.p.Q * this.flow * Math.min(3.2, m + (this.p.floodQ - 1) * f);
  }
  startFlood(len = 2600) { if (this.flood <= 0) { this.floodLen = len; this.flood = len; } }

  step() {
    if (this.step_ % 10 === 0) {
      this.now = climate(this.seed, this.step_);
      // High water in the mountains loosens gravel; quiet years let it run out.
      const q = this.discharge() / this.p.Q;
      this.gravel = Math.max(0, Math.min(1, this.gravel + Math.max(0, q - 1.25) * 0.0065 * this.load - 0.0018 * this.gravel));
    }
    this.water(); if (this.step_ & 1) this.sediment();
    this.step_++;
    if (this.flood > 0) this.flood--;
    if (this.step_ % 20 === 0) { this.plants(20); this.settleRocks(); }
    if (this.step_ % TICK === 0 && !this.wild) this.life.tick();
  }

  water() {
    const { W, H, N, z, h, qx, qy, nqx, nqy, u, v, rock, lim, p } = this, dt = p.dt, cf = p.cf;
    // inflow at the top edge
    const per = this.discharge() * dt, feed = this.feed;
    for (let x = 1; x < W - 1; x++) if (feed[x] > 0) h[W + x] += per * feed[x];
    const adv = p.advect, { b, e, cv, reed, tree } = this;
    // Waves in deep water outrun the time step and make pools flash between full and empty.
    // Past this depth, pressure stops growing: deep pools slosh a little slower and stay calm.
    const hp = 0.35 / (G * dt * dt);
    for (let i = 0; i < N; i++) { const t = rock[i] > z[i] ? rock[i] : z[i]; b[i] = t; e[i] = t + h[i]; cv[i] = cf * (1 + 14 * reed[i] + 5 * tree[i]); }
    for (let y = 1; y < H; y++) for (let x = 1, i = y * W + 1; x < W; x++, i++) {
      const bi = b[i], ei = e[i], wet = h[i] > DRY;
      // x face between i-1 and i
      if (y < H - 1 && x < W) {
        const j = i - 1, bj = b[j], ej = e[j];
        const hf = wet || h[j] > DRY ? (ei > ej ? ei : ej) - (bi > bj ? bi : bj) : 0;
        if (hf > DRY) {
          const q = qx[i], t = 0.25 * (qy[i] + qy[j] + (y < H - 1 ? qy[i + W] + qy[j + W] : 0));
          let a = 0.9 * q + 0.05 * (qx[i - 1] + (x < W - 1 ? qx[i + 1] : 0)) - G * (hf < hp ? hf : hp) * dt * (ei - ej);
          if (adv) {
            const uf = 0.5 * (u[i] + u[j]), vf = 0.5 * (v[i] + v[j]);
            const ux = uf > 0 ? u[j] - u[x > 1 ? j - 1 : j] : u[x < W - 1 ? i + 1 : i] - u[i];
            const uy = vf > 0 ? uf - 0.5 * (u[i - W] + u[j - W]) : 0.5 * (u[i + W] + u[j + W]) - uf;
            a -= hf * dt * (uf * ux + vf * uy);
          }
          nqx[i] = a / (1 + dt * 0.5 * (cv[i] + cv[j]) * Math.sqrt(q * q + t * t) / (hf * hf));
        } else nqx[i] = 0;
      }
      // y face between i-W and i
      if (x < W - 1) {
        const j = i - W, bj = b[j], ej = e[j];
        const hf = wet || h[j] > DRY ? (ei > ej ? ei : ej) - (bi > bj ? bi : bj) : 0;
        if (hf > DRY) {
          const q = qy[i], t = 0.25 * (qx[i] + qx[j] + qx[i + 1] + qx[j + 1]);
          let a = 0.9 * q + 0.05 * (qy[j] + (y < H - 1 ? qy[i + W] : q)) - G * (hf < hp ? hf : hp) * dt * (ei - ej);
          if (adv) {
            const vf = 0.5 * (v[i] + v[j]), uf = 0.5 * (u[i] + u[j]);
            const vy = vf > 0 ? v[j] - v[y > 1 ? j - W : j] : v[y < H - 1 ? i + W : i] - v[i];
            const vx = uf > 0 ? vf - 0.5 * (v[i - 1] + v[j - 1]) : 0.5 * (v[i + 1] + v[j + 1]) - vf;
            a -= hf * dt * (vf * vy + uf * vx);
          }
          nqy[i] = a / (1 + dt * 0.5 * (cv[i] + cv[j]) * Math.sqrt(q * q + t * t) / (hf * hf));
        } else nqy[i] = 0;
      }
    }
    for (let y = 0; y < H; y++) { nqx[y * W + 1] = 0; nqx[y * W + W - 1] = 0; }
    for (let x = 0; x < W; x++) nqy[W + x] = 0;
    // never take more water than a cell holds
    for (let y = 1; y < H - 1; y++) for (let x = 1, i = y * W + 1; x < W - 1; x++, i++) {
      let o = 0;
      if (nqx[i] < 0) o -= nqx[i]; if (nqx[i + 1] > 0) o += nqx[i + 1];
      if (nqy[i] < 0) o -= nqy[i]; if (nqy[i + W] > 0) o += nqy[i + W];
      o *= dt; lim[i] = o > h[i] ? h[i] / o : 1;
    }
    for (let i = (H - 1) * W; i < N; i++) lim[i] = 0; // outlet row only receives
    for (let y = 1; y < H; y++) for (let x = 1, i = y * W + 1; x < W; x++, i++) {
      qx[i] = nqx[i] * (nqx[i] > 0 ? lim[i - 1] : lim[i]);
      qy[i] = nqy[i] * (nqy[i] > 0 ? lim[i - W] : lim[i]);
    }
    for (let y = 1; y < H - 1; y++) for (let x = 1, i = y * W + 1; x < W - 1; x++, i++) {
      let d = h[i] + dt * (qx[i] - qx[i + 1] + qy[i] - qy[i + W]);
      if (d < 0) d = 0; h[i] = d;
      if (d > 0.012) {
        let a = 0.5 * (qx[i] + qx[i + 1]) / d, b = 0.5 * (qy[i] + qy[i + W]) / d;
        const m = a * a + b * b; if (m > 16) { const s = 4 / Math.sqrt(m); a *= s; b *= s; }
        u[i] = a; v[i] = b;
      } else { u[i] = 0; v[i] = 0; }
    }
    // Outlet row: water leaves. The floor is fixed, so the river cannot cut down forever.
    const floor = 5 + p.slope - p.chanDepth;
    for (let x = 0, i = (H - 1) * W; x < W; x++, i++) { h[i] = 0; z[i] = Math.max(floor, z[i - W] - p.slope); u[i] = u[i - W]; v[i] = v[i - W]; }
  }

  sediment() {
    const { reed, tree, W, H, z, h, qx, qy, u, v, qs, veg, rock, near, dz, mud, p } = this, dt = p.dt * 2;
    for (let y = 1; y < H - 1; y++) for (let x = 1, i = y * W + 1; x < W - 1; x++, i++) {
      let s = 0;
      if (h[i] > 0.02 && rock[i] <= z[i]) {
        const e = (u[i] * u[i] + v[i] * v[i]) * (1 + 1.6 * near[i]) - p.uc2 * (1 + p.hold * 0.8 * veg[i] + 14 * tree[i] + 5 * reed[i]);
        if (e > 0) { s = p.ks * e * Math.sqrt(e); if (s > 0.05) s = 0.05; }
      }
      qs[i] = s; const m = mud[i] + (s - mud[i]) * 0.04; mud[i] = m > 1e-7 ? m : 0;
    }
    for (let y = 1; y < H - 1; y++) for (let x = 1, i = y * W + 1; x < W - 1; x++, i++)
      if (qs[i] > 0) qs[i] = 0.4 * qs[i] + 0.15 * (qs[i - 1] + qs[i + 1] + qs[i - W] + qs[i + W]);
    dz.fill(0);
    for (let y = 1; y < H; y++) for (let x = 1, i = y * W + 1; x < W - 1; x++, i++) {
      if (rock[i] > z[i]) continue;
      for (let dir = 0; dir < 2; dir++) {
        const j = dir ? i - W : i - 1;
        if ((dir ? y < 2 : x < 2 || y === H - 1) || rock[j] > z[j]) continue;
        const q = dir ? qy[i] : qx[i], up = q > 0 ? j : i;
        let f = 0;
        if (qs[up] > 0) { const sp = Math.sqrt(u[up] * u[up] + v[up] * v[up]) * h[up]; if (sp > 1e-4) { f = qs[up] * q / sp; if (f > qs[up]) f = qs[up]; else if (f < -qs[up]) f = -qs[up]; } }
        // in a bend, flow near the bed drifts to the inside: outer banks erode, inner bars grow
        if (p.helix && act0(qs, i, j)) {
          const uu = 0.5 * (u[i] + u[j]), vv = 0.5 * (v[i] + v[j]), m2 = uu * uu + vv * vv;
          if (m2 > 0.05 && x > 2 && x < W - 3 && y > 2 && y < H - 3) {
            const k = i, ux = (u[k + 2] - u[k - 2]) * 0.25, uy = (u[k + 2 * W] - u[k - 2 * W]) * 0.25, vx = (v[k + 2] - v[k - 2]) * 0.25, vy = (v[k + 2 * W] - v[k - 2 * W]) * 0.25;
            let c = (uu * (uu * vx + vv * vy) - vv * (uu * ux + vv * uy)) / (m2 * Math.sqrt(m2)); // curvature
            c = Math.max(-0.12, Math.min(0.12, c)) * p.helix * 0.5 * (qs[i] + qs[j]) / Math.sqrt(m2);
            f += dir ? c * uu : -c * vv;
          }
        }
        // slope + bank collapse: material slides toward the working channel
        const d = z[j] - z[i], act = qs[i] > qs[j] ? qs[i] : qs[j];
        if (act === 0 && d < p.repose && d > -p.repose) continue;
        const hi = d > 0 ? j : i;
        if (y < H - 1) {
          f += p.kd * act * d / (1 + p.hold * veg[hi] + 16 * tree[hi] + 4 * reed[hi]);
          if (d > p.repose) f += (d - p.repose) * 0.1 / dt; else if (d < -p.repose) f += (d + p.repose) * 0.1 / dt;
        }
        dz[i] += f; dz[j] -= f;
        if (y === H - 1 && dir) this.exported += f * dt;
      }
    }
    for (let i = W; i < W * (H - 1); i++) if (dz[i] !== 0) {
      const d = dz[i] * dt; z[i] += d;
      if (veg[i] > 0) { const loss = Math.abs(d) * 6; veg[i] = veg[i] > loss ? veg[i] - loss : 0; }
      if (tree[i] > 0) { const t = tree[i] - Math.abs(d) * 2.5; tree[i] = t > 0 ? t : 0; }
      if (reed[i] > 0 && d < 0) { const t = reed[i] + d * 5; reed[i] = t > 0 ? t : 0; }
    }
    // Upstream supplies what the current carries off, holding the entry bed at a set level. That level
    // rises and falls with gravel washed out of the mountains: channels clog and split, then cut down and leave old arms dry.
    const lift = p.pulse * this.gravel;
    for (let r = 1; r <= 3; r++) for (let x = 2; x < W - 2; x++) if (this.feed[x] > 0) {
      const i = r * W + x, own = Math.abs(x - this.cx) <= p.inlet >> 1; // the valley's first channel keeps its own shape
      z[i] += ((own ? this.z0[i] : Math.min(this.z0[i], this.lip[r] + 0.08)) + lift - z[i]) * 0.02 * Math.min(1, this.feed[x] * p.inlet);
    }
    for (let x = 1, i = (H - 1) * W + 1; x < W - 1; x++, i++) this.out[x] += (qy[i] - this.out[x]) * 0.002;
    this.shed = (this.shed ?? 0.04) + ((this.exported - (this.sent ?? this.exported)) / 2 - (this.shed ?? 0.04)) * 0.0006; this.sent = this.exported;
    // Thin, slow spill soaks into the ground and drops silt, rebuilding banks.
    // Soaked ground fills up: all of it together takes at most a third of the normal river, or the river would never
    // reach the sea. Most of a flood's extra water can still sink in as it spreads.
    const take = p.seep * this.soak; let took = 0; const q = this.discharge() / p.Q;
    if (p.seep || p.silt) for (let i = W * 4; i < W * (H - 1); i++) {
      const d = h[i]; if (d <= 0) continue;
      if (reed[i] > 0.1 && d > 0.015 && d < 0.4) z[i] += p.trap * reed[i];
      if (d > p.spill) continue;
      const sp = u[i] * u[i] + v[i] * v[i]; if (sp > 0.3) continue;
      const k = 1 - d / p.spill;
      const t = Math.min(d, take * (0.3 + 0.7 * veg[i])); h[i] = d - t; took += t; if (d > 0.01 && rock[i] <= z[i]) z[i] += p.silt * k;
    }
    if (took > 0) this.soak = Math.min(1, this.soak * p.Q * dt * (0.33 * Math.min(1, q) + 0.7 * Math.max(0, q - 1)) / took);
  }

  // Three kinds of growth. Moisture spreads a short way out from water and decides who lives where.
  //   grass: quick, anywhere dry; light grip.
  //   reeds: slow shallows; brake the water and trap silt until the spot dries out and turns to grass.
  //   trees: slow, on damp grass; strong grip and flood-proof, but they fade if the river moves away.
  plants(n) {
    const { N, W, h, veg, reed, tree, moist, rock, z, qs, u, v, p } = this, g = p.vegGrow * n * this.now.grow, m = p.damp;
    for (let i = W; i < N - W; i++) { const a = Math.max(moist[i - 1], moist[i - W]) - m; moist[i] = h[i] > 0.04 ? 1 : Math.max(0, a, moist[i] - 0.004); }
    for (let i = N - W - 1; i >= W; i--) { const a = Math.max(moist[i + 1], moist[i + W]) - m; if (a > moist[i]) moist[i] = a; }
    for (let i = W; i < N - W; i++) {
      const d = h[i], solid = rock[i] > z[i], wet = moist[i];
      if (d > p.drown) veg[i] -= veg[i] * (d > 0.2 ? 0.02 : 0.006);
      else if (!solid && qs[i] === 0 && veg[i] < 1) {
        const nb = Math.max(veg[i - 1], veg[i + 1], veg[i - W], veg[i + W]);
        veg[i] = Math.min(1, veg[i] + g * (0.12 + 0.9 * nb) * (0.45 + 0.75 * wet));
      }
      const sp = u[i] * u[i] + v[i] * v[i];
      if (!solid && d > 0.025 && d < 0.3 && sp < 0.2) {
        const nb = Math.max(reed[i - 1], reed[i + 1], reed[i - W], reed[i + W]);
        reed[i] = Math.min(1, reed[i] + g * 5 * (0.35 + nb));
      } else if (reed[i] > 0) {
        const r = reed[i] - (sp > 0.9 || d > 0.6 ? 0.03 : d <= 0.025 ? 0.004 : 0.0015); reed[i] = r > 0.01 ? r : 0;
      }
      if (!solid && d < 0.06 && wet > 0.12 && veg[i] > 0.6) {
        if (tree[i] > 0 || this.rand() < 0.00006 * n / 20) {
          tree[i] = Math.min(1, Math.max(0.08, tree[i]) + g * 0.45 * wet);
        } else { const nb = Math.max(tree[i - 1], tree[i + 1], tree[i - W], tree[i + W]); if (nb > 0.6 && this.rand() < 0.004) tree[i] = 0.05; }
      } else if (tree[i] > 0) {
        const t = tree[i] - (d > 0.35 ? 0.004 : wet <= 0.12 ? 0.0006 : 0); tree[i] = t > 0.01 ? t : 0;
      }
    }
  }

  snapshot() {
    const { N } = this, z = new Uint16Array(N), h = new Uint8Array(N), veg = new Uint8Array(N), reed = new Uint8Array(N), tree = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      z[i] = Math.max(0, Math.min(65535, this.z[i] * 5000)); h[i] = Math.min(255, this.h[i] * 100); veg[i] = this.veg[i] * 127; reed[i] = this.reed[i] * 255; tree[i] = this.tree[i] * 255;
    }
    return { out: this.out.slice(), feed: this.feed.slice(), shed: this.shed, load: this.load, life: this.life.pack(), gravel: this.gravel, ends: 1, vq: 127, step: this.step_, z, h, veg, reed, tree, rocks: this.rocks.filter(k => !k.held).map(k => ({ ...k })) };
  }
  restore(s) {
    for (let i = 0; i < this.N; i++) { this.z[i] = s.z[i] / 5000; this.h[i] = s.h[i] / 100; 
      const g = s.veg[i] / (s.vq || 255); this.veg[i] = Math.min(1, g);
      // Older saves: hand-planted thicket (above 1) becomes young trees.
      this.tree[i] = s.tree ? s.tree[i] / 255 : Math.max(0, g - 1) * 0.6; this.reed[i] = s.reed ? s.reed[i] / 255 : 0;
     }
    this.qx.fill(0); this.qy.fill(0); this.u.fill(0); this.v.fill(0); this.mud.fill(0); this.qs.fill(0);
    this.rocks = s.rocks.map(k => ({ ...k })); this.step_ = s.step; this.flood = 0; this.gravel = s.gravel ?? 0.3; this.now = climate(this.seed, s.step); this.life.restore(s.life); if (s.out) { this.out.set(s.out); this.feed.set(s.feed); this.shed = s.shed; this.load = s.load; } this.stampRocks();
  }
}
