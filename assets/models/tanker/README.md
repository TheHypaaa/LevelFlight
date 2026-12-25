# Tanker model

An original procedural model, in `client/public/models`:

| File | What | Size | Triangles |
|---|---|---|---|
| `kc46.glb` | KC-46 Pegasus | 50.5 m long, 48 m span | 24,000 |

Length, span and the general layout are published. Curves, panel lines and thicknesses are guesswork, and there is no lettering,
because both sides share one half of the texture.

Units are metres, Y up, nose toward +Z, left wing +X. `Boom` turns about its root under the tail and `BoomTube` slides out of it;
`client/src/view/boom.ts` aims both at the jet that is refuelling. `Exhaust_L` and `Exhaust_R` mark the jet pipes.

## Rebuild

    pip install numpy pillow
    python source/build_pegasus.py outdir

It uses the lofts, wings and texture sheets in `../drones/source`.
