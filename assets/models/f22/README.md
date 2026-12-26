# F-22 Raptor model

Original procedural model. Shape measured from public-domain US Navy orthographic views on DVIDS
(images 9081649, 9081653, 9081638, 9081672, 9081641) and scaled to the published 18.92 m length. The curves in `source/shape.py` were then fitted to measurements of a reference model that is not in the repository,
which is why the span is 13.9 m instead of the published 13.56 m. The landing gear, its bays and its doors are modelled after the same reference. No mesh or texture was copied from it.

The game loads the files from `client/public/models/`.

| File | Use | Triangles | Draw calls |
|---|---|---|---|
| `f22.glb` | player and nearby jets, 2K textures | 99,732 | 107 |
| `f22_cockpit.glb` | detailed cockpit for the view from the pilot's seat | 26,298 | 10 |
| `f22_raptor_lod1.glb` | medium distance, 1K textures | 20,118 | 36 |
| `f22_raptor_lod2.glb` | far distance, 1K textures | 3,221 | 4 |

Units are metres, Y up, nose toward +Z, left wing +X. The origin is on the fuselage waterline 11.3 m aft of the nose
(centre of gravity). With gear down the wheels touch the ground at about y = -1.98.

## Moving parts

Rotate the named mesh about its **local X**; each sits under a `<name>_hinge` node that holds the hinge direction.
Limits are in the glTF node `extras`. Positive angles:

| Part | Positive |
|---|---|
| `Stabilator_L/R`, `Aileron_L/R`, `Flaperon_L/R` | trailing edge down |
| `LEFlap_L/R` | leading edge up, so use negative angles to droop |
| `Rudder_L/R` | trailing edge right |
| `Nozzle_Upper_L/R`, `Nozzle_Lower_L/R` (inside `nozzle_L/R`) | thrust down, nose down |

Clips: `Gear`, `MainBay`, `SideBay`, `Canopy`. Each runs from closed/up to open/down. In Babylon.js, open with
`group.start(false, 1, group.from, group.to)` and close with `group.start(false, -1, group.from, group.to)`; keep from/to in that order.
The main wheels fold outwards into the wing roots; each has an outer door `GearDoor_Main_*` and an inner one `GearDoor_MainInner_*`.
The file rests with gear up and everything closed. The `Gear` clip opens the doors first (0 to 1 s), then swings the legs.
The stowed gear sits inside the hull at full size, so you can disable the `Gear_*` meshes in flight to save draw calls.
Other nodes: `gear`, `canopy`, `Wheel_*`, `AIM120_1..6`, `AIM9X_L/R`, `Exhaust_L/R`, `PilotEye`, `Pilot`, `Cockpit`.
Disable the missile nodes while the bays are closed to save draw calls. The `EngineGlow` material is the afterburner ring.
LOD1 keeps the control surfaces and nozzles. LOD2 is static.

## Cockpit

`f22_cockpit.glb` has its origin at the pilot's eye, which sits at (0, 1.12, 7.08) in the jet model. It replaces the simple
`Cockpit`, `Pilot` and `CanopyGlass` nodes. `ScreenMain/Left/Right/Low/UpLeft/UpRight` are materials whose
surfaces run from 0 to 1 in both texture directions; the game draws the displays on them. `Throttle` and `Stick` turn about local X.
The real jet has a fixed head-up display. Here the pilot wears a helmet display instead, so in its place there is a flat cover and two small cameras that follow the helmet.
Layout after public-domain USAF photos on Wikimedia Commons: "Lockheed Martin F-22A Raptor cockpit" (National Museum of the
USAF) and "F-22 cockpit close-up".

## Rebuild

From `source/` (also writes a 4K-texture version and an editable `.blend`, which are not committed):

    pip install bpy numpy pillow
    python build_f22.py f22.blend && python paint.py && python finish.py f22.blend out --ao

`python check_gear.py out/f22_raptor.blend` fails if any gear part touches a door or the airframe during the clip.

`python build_cockpit.py f22_cockpit.glb` builds the cockpit.

`shape.py` holds the outer shape, `build_f22.py` the parts, `paint.py` the textures, `finish.py` materials, baking, clips and export.
