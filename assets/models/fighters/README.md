# F-16C, Su-27, Su-57 and F-35B models

Original procedural models, built like the F-22 and sharing its toolkit (`../f22/source/kit.py`). No third-party model is used.

| File in `client/public/models` | What | Triangles | Size |
| --- | --- | --- | --- |
| `f16.glb`, `f16_lod1.glb`, `f16_lod2.glb` | F-16C, 15.0 m long | 61,300 / 12,900 / 2,900 | 2.8 / 0.85 / 0.36 MB |
| `su27.glb`, `su27_lod1.glb`, `su27_lod2.glb` | Su-27, 21.9 m long | 85,000 / 19,000 / 2,800 | 3.5 / 1.0 / 0.4 MB |
| `su57.glb`, `su57_lod1.glb`, `su57_lod2.glb` | Su-57, 20.1 m long | 96,800 / 20,400 / 2,800 | 3.8 / 1.0 / 0.37 MB |
| `su57_cockpit.glb` | Its cockpit, with displays instead of dials | 21,700 | 2.3 MB |
| `f35b.glb`, `f35b_lod1.glb`, `f35b_lod2.glb` | F-35B, 15.6 m long | 71,800 / 16,900 / 2,800 | 3.1 / 0.97 / 0.33 MB |
| `f35b_cockpit.glb` | Its cockpit, with one wide display and no sight | 14,100 | 1.8 MB |
| `f16_cockpit.glb`, `su27_cockpit.glb` | Cockpits seen from the pilot's eye | 20,700 / 20,400 | 2.3 MB each |

Sizes and proportions follow published figures; cross-sections, panel lines and the cockpit layouts are judged by eye from
photographs. The Su-57 was shaped without photographs to measure from,
from its published length, span, height, wing area, sweep angles and bay sizes. Markings, panel labels and warning lamps are made up for the game.

Units are metres, Y up, nose toward +Z, left wing +X, origin near the centre of gravity. The wheels stand 1.98 m below it.

- Moving parts turn about their own local X: `Stabilator_*`, `Flaperon_*`, `LEFlap_*`, `Rudder` (F-16), `Rudder_L` and `Rudder_R` (Su-27).
- The Su-57 also has `Aileron_*`, `Levcon_*` (the hinged surfaces ahead of the wing roots) and `Nozzle_*`. Its fins turn as one piece, under the name `Rudder_*`.
- `VTOL` is the F-35B's clip from wing flight to hover: the doors `FanDoor*`, `AuxDoor_*`, `SwivelDoor_*` and `RollDoor_*` open and `Swivel_A`, `Swivel_B` and `Swivel_C` turn together to point the nozzle down. `LiftFan` spins about its own axle. The turn angles are in `source/f35b.py` and, for the game, in `client/src/view/swivel.ts`; both must match.
- `WeaponBay` opens the Su-57's four belly doors. The missiles inside are named `Store_*`; the game hides them, since the doors stay shut in flight.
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

The same with `su27`, `su57` and `f35b`. Run `check_gear.py` after any change to the gear, doors or bays: it fails if a leg, wheel or brace
touches a door or the hull at any point of the movement. `look.py` renders previews.
