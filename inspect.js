// Plain words for a tapped spot. Pure functions, no DOM.
const near = (a, b, c, v) => v < a ? 0 : v < b ? 1 : v < c ? 2 : 3;
// f: fields being shown, i: cell, old: an earlier snapshot to compare with, when: its label
export function ground(sim, f, i, live, old, when, dams) {
  const D = sim.scene === 'rocks' ? 2.2 : 1, h = f.h[i], z = f.z[i], veg = f.veg[i], tree = f.tree[i], reed = f.reed[i], sp = Math.hypot(f.u[i], f.v[i]);
  let t, w = [];
  const dam = dams.find(d => d.c.includes(i));
  if (dam) { t = 'Beaver dam'; w.push(dam.p > 0.9 ? 'Sound.' : dam.p > 0.6 ? 'Needs work.' : 'Weak. High water could take it.', dam.busy ? 'Still being built longer and higher.' : dam.area > 120 ? 'Holding back a pond.' : ''); }
  else if (h > 0.04) {
    t = reed > 0.3 ? 'Reeds' : h > 0.7 * D ? 'Deep pool' : live && sp < 0.12 ? 'Pond' : h > 0.2 * D ? 'River' : 'Shallows';
    w.push(live ? ['Still water.', 'Slow water.', 'Quick water.', 'Fast water. It is moving gravel.'][near(0.12, 0.45, 1, sp)] : '');
    if (reed > 0.3) w.push('Reeds slow the water and trap silt.'); else w.push(h > 0.2 * D ? 'Deep enough for fish.' : 'Too shallow for fish.');
  } else {
    t = tree > 0.5 ? 'Trees' : tree > 0.08 ? 'Young trees' : veg > 0.6 ? 'Meadow' : veg > 0.15 ? 'Sparse grass' : 'Bare gravel';
    w.push(tree > 0.5 ? 'Roots hold this ground hard.' : veg > 0.6 ? 'Grass holds it lightly.' : 'Easily washed away.');
    if (live && tree <= 0.08) w.push(sim.moist[i] > 0.12 ? 'Damp enough for trees.' : 'Too dry for trees.');
  }
  if (old) {
    const d = z - old.z[i] / 5000, was = old.h[i] / 100 > 0.04, wet = h > 0.04;
    if (was !== wet) w.push(`${was ? 'Was under water' : 'Was dry land'} in ${when}.`); else if (Math.abs(d) > 0.06) w.push(`${d > 0 ? 'Built up' : 'Worn down'} since ${when}.`); else w.push(`Little change since ${when}.`);
  }
  return { t, w: w.filter(Boolean).join(' ') };
}
