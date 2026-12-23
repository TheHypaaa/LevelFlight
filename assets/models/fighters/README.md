# F-16C and Su-27 models

Original procedural models, built like the F-22 and sharing its toolkit (`../f22/source/kit.py`). No third-party model is used.

| File in `client/public/models` | What | Triangles | Size |
| --- | --- | --- | --- |
| `f16.glb`, `f16_lod1.glb`, `f16_lod2.glb` | F-16C, 15.0 m long | 61,300 / 12,900 / 2,900 | 2.8 / 0.85 / 0.36 MB |
| `su27.glb`, `su27_lod1.glb`, `su27_lod2.glb` | Su-27, 21.9 m long | 85,000 / 19,000 / 2,800 | 3.5 / 1.0 / 0.4 MB |
| `f16_cockpit.glb`, `su27_cockpit.glb` | Cockpits seen from the pilot's eye | 20,700 / 20,400 | 2.3 MB each |

Sizes and proportions follow published figures; cross-sections, panel lines and the cockpit layouts are judged by eye from
photographs. Markings, panel labels and warning lamps are made up for the game.

Units are metres, Y up, nose toward +Z, left wing +X, origin near the centre of gravity. The wheels stand 1.98 m below it.

- Moving parts turn about their own local X: `Stabilator_*`, `Flaperon_*`, `LEFlap_*`, `Rudder` (F-16), `Rudder_L` and `Rudder_R` (Su-27).
- `Gear` is a clip from gear up to gear down. `Exhaust*` marks each nozzle.
- In the cockpits the game draws on the materials `Screen*`, `Dials` and `HudGlass`, and turns `Throttle` and `Stick`.
  The position of the sight's glass is written in both `source/cockpit.py` and `client/src/view/cockpit.ts` and must match.
  `Dials` is one sheet of 4 by 3 round instruments, drawn by `client/src/view/dials.ts`.

## Rebuild

    pip install bpy numpy pillow contourpy
    cd some/empty/folder
    python .../source/paint.py f16
    python .../source/f16.py f16.blend
    python .../source/finish.py f16 out --ao     # writes the .glb files and out/f16.blend
    python .../source/check_gear.py out/f16.blend
    python .../source/cockpit.py f16 f16_cockpit.glb

The same with `su27`. Run `check_gear.py` after any change to the gear, doors or bays: it fails if a leg, wheel or brace
touches a door or the hull at any point of the movement. `look.py` renders previews.
