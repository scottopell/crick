// Weather for a given land and moment. Pure function of seed and step, so looking back in time always agrees.
export const YEAR = 12000; // steps; the year opens in spring
const hash = (a, b, c) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul(c + 1, 0x27d4eb2f); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
const bump = (p, c, w) => { let d = Math.abs(p - c); d = Math.min(d, 1 - d) / w; return d < 1 ? (1 - d * d) ** 2 : 0; };
const wetness = (seed, y) => 0.5 + 1.1 * hash(seed, y, 1);
const cache = new Map();
function storms(seed, y) {
  const key = seed + ':' + y; let s = cache.get(key); if (s) return s;
  const wet = wetness(seed, y), n = 1 + Math.floor(hash(seed, y, 2) * 2 + wet * 1.5); s = [];
  for (let k = 0; k < n; k++) {
    const r = hash(seed, y, 10 + k), big = hash(seed, y, 30 + k);
    s.push({ at: (0.3 + 0.52 * Math.sqrt(r)) * YEAR, peak: big > 0.88 ? 2.8 : (0.5 + 1.5 * hash(seed, y, 50 + k)) * Math.min(1.3, wet) });
  }
  if (cache.size > 40) cache.clear(); cache.set(key, s); return s;
}
export function climate(seed, step) {
  const y = Math.floor(step / YEAR), t = step - y * YEAR, p = t / YEAR, snowYear = p > 0.6 ? y : y - 1;
  const pack = wetness(seed, snowYear); // how much snow that winter brings
  let storm = 0, rain = 0;
  for (let k = y - 1; k <= y; k++) for (const s of storms(seed, k)) {
    const d = step - k * YEAR - s.at;
    if (d > 0 && d < 1800) storm += s.peak * Math.min(1, d / 120) * Math.exp(-Math.max(0, d - 120) / 300);
    if (d > -250 && d < 350) rain = Math.max(rain, Math.min(1, s.peak / 1.6) * Math.min(1, (d + 250) / 150, (350 - d) / 150));
  }
  const snow = p < 0.3 ? Math.max(0, 1 - p / 0.3) : p > 0.72 ? (p - 0.72) / 0.28 : 0;
  return {
    year: y, p, season: Math.floor(p * 4) % 4, wet: wetness(seed, y), rain,
    snow: snow * Math.min(1, pack / 1.5),
    flow: 0.62 + 0.2 * bump(p, 0.75, 0.3) + 1.7 * pack * bump(p, 0.12, 0.13) + storm,
    grow: 0.12 + 2.1 * bump(p, 0.27, 0.42),
    dry: bump(p, 0.44, 0.2), autumn: bump(p, 0.64, 0.17), winter: bump(p, 0.9, 0.17),
  };
}
