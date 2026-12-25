# Drone models

Original procedural models, in `client/public/models`:

| File | What | Size | Triangles |
|---|---|---|---|
| `fury.glb` | YFQ-44A Fury, a CCA | 6.1 m long, 5.2 m span | 17,000 |
| `okhotnik.glb` | S-70 Okhotnik, a CCA | 14 m long, 19.6 m span | 25,000 |
| `shahed.glb` | Kamikaze drone with a propeller | 5 m long, 4.3 m span | 5,000 |

Length and span of the Fury, its chin intake, the all-moving tail and two pylons with a pair of missiles each are published. Its
panel lines and thicknesses are guesswork, and so is most of the Okhotnik's back and belly. The kamikaze drone is a general shape,
larger than real ones so that it can be seen and hit. Both sides of a model share one half of the texture, so there is no lettering.

Units are metres, Y up, nose toward +Z, left wing +X. `Stabilator_L` and `Stabilator_R` move with the flight controls, and the game
spins `Propeller`. `Exhaust` marks the jet pipe.

## Rebuild

    pip install numpy pillow
    python source/build_fury.py outdir
    python source/build_okhotnik.py outdir
    python source/build_shahed.py outdir

`source/glb.py` has the lofts, wings and the file writer, `source/paint.py` the texture sheets.
