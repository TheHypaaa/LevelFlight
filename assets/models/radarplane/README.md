# Radar plane model

An original procedural model, in `client/public/models`:

| File | What | Size | Triangles |
|---|---|---|---|
| `e3.glb` | E-3 Sentry | 46.6 m long, 44.4 m span | 33,700 |

Length, span and the dome's width of 9.14 m are published. The outline was read off a three-view line drawing on Wikimedia Commons.
Curves between its lines, panel lines and thicknesses are guesswork, and the markings are the game's own.

Units are metres, Y up, nose toward +Z, left wing +X. `Dome` turns about its own Y axis and its holder leans 2.5 degrees forward;
`client/src/view/jets.ts` turns it. The `Exhaust_` nodes mark the four jet pipes.

## Rebuild

    pip install numpy pillow
    python source/build_sentry.py outdir

It uses the lofts, wings and texture sheets in `../drones/source`.
