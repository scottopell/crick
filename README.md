# Crick lab

Browser prototypes, served by GitHub Pages from this `gh-pages` branch. No build step.
This branch shares no history with `main`; pushing here does not start the iOS build.

- `#plain` - a miniature alluvial plain. Dig, raise, drop rocks, plant, flood, skip a night, slide time back.
- `#rocks` - the same rules up close, with larger rocks, with slack water and gravel tails forming behind them.

Growth: grass is quick with a light grip; reeds fill slow shallows, brake the
water and trap silt; trees grow slowly on damp ground and grip banks hardest.

Weather: a year is 12,000 steps (about a minute at 1x). Winter snow melts into a
spring rise, summer runs low, storms break mostly in late summer and autumn, and
years differ. It is a pure function of land seed and step (`climate.js`), so the
timeline always agrees with itself. The Water slider scales it.

World (`world.js`, plain only, read-only): mountains feed the valley water and
gravel; whatever the valley loses, plus fine mud that reeds can catch, builds the
delta. Influence runs downstream only. Delta growth is exaggerated about 3x.

`sim.js` is the river (no DOM, runs in Node). `render.js` draws it. `main.js` is touch, time and saving.

Away time: 800 steps per real hour, capped at 14,000 (about 17 hours). Saves live in the browser only.

The site sits behind a CDN that caches scripts for 4 hours. When changing any
script, bump every `?v=` number in `index.html` and `main.js`.
