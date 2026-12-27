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

Looking: the Look tool pans on drag and inspects on tap (`inspect.js` words it). Any tool pans when
the drag starts outside the patch. Edits can be undone for 15 seconds; undoing also winds time back to the edit.

Animals (`life.js` decides, `fauna.js` draws): never placed, they arrive when the land
suits them and leave when it stops, so they double as a health meter.
- Fish need deep, shaded, clear water joined to both ends of the valley. Herons follow fish.
- Beavers fell trees and dam wooded side channels, or the main river if there is nothing quieter. Dams grow
  sideways where water slips past and rise once sealed, until the pond suits the family. Ponds are fish nurseries;
  drained ones turn to meadow. A colony with no pond moves. Storms, neglect or your digging break dams.
- Deer graze the banks; many deer bring wolves, which keep them moving and off the water's edge.
- Geese winter on the delta: more land, more geese.
All of it is plain data inside each snapshot, so looking back or restarting includes the animals.

Soaking ground takes at most about a third of the normal river, so the river always reaches the sea.

Valleys: up to three, stacked along one river (`up`, `home`, `down`), each its own `Sim` with its own
history. A strong autumn salmon run through a valley (`GOAL` in `life.js`) earns one new valley, upstream or
downstream. Salmon need every valley between them and the sea to be passable. The valley you are in runs first;
the others keep pace in spare time and catch up when entered. Between valleys: where water crosses and how much
gravel comes with it. How much water there is comes from the weather, so soaking or dams above do not change it.

World (`world.js`, not for rocks): the painted land around the valleys, plus the delta, fed by whatever the lowest
valley loses and by fine mud that reeds can catch. Valley edges run on into the painting so no border shows.
Delta growth is exaggerated about 3x.

`sim.js` is the river (no DOM, runs in Node). `render.js` draws it. `main.js` is touch, time and saving.

Away time: 800 steps per real hour, capped at 14,000 (about 17 hours). Saves live in the browser only.

The site sits behind a CDN that caches scripts for 4 hours. When changing any
script, bump every `?v=` number in `index.html` and `main.js`.
