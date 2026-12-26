# AH-64D Apache, Ka-52 Alligator and Anduril Thunder models

Original procedural models, built in Blender's Python module with textures painted by script. In `client/public/models`:

| File | Triangles | Size |
| --- | --- | --- |
| `apache.glb`, `_lod1`, `_lod2` | 48,100, 14,600, 2,900 | 2.2, 1.0, 0.4 MB |
| `alligator.glb`, `_lod1`, `_lod2` | 43,600, 14,000, 2,800 | 2.1, 1.0, 0.4 MB |
| `thunder.glb`, `_lod1`, `_lod2` | 47,700, 23,700, 4,600 | 2.3, 1.2, 0.4 MB |

The helicopters are shaped from published dimensions, without photos. Guesswork: most panel lines, the smaller antennas and the cockpit interiors. Markings and numbers are made up for the game.

The Thunder follows five of the maker's pictures. No dimensions are published: its length of 11.3 m and 13.2 m across the rotors are estimates. The wheels, the gun barrel on its right cheek and the insides of its bays are made up.

Units are metres, Y up, nose toward +Z, left side +X. Moving parts turn about their own X axis:

| Node | Part |
| --- | --- |
| `Rotor_Main`, `Rotor_Tail` | Apache rotors |
| `Rotor_Lower`, `Rotor_Upper` | Ka-52 rotors. The lower one turns anticlockwise from above, the upper one the other way |
| `GunTurret`, `GunMount` | The gun, sideways and up or down. `Muzzle` is where rounds leave |
| `Stabilator` | Apache tailplane, not moved in the game |
| `Nacelle_L`, `Nacelle_R` | Thunder engine pods, 0° forward and 90° up. `Rotor_L` and `Rotor_R` spin on them, one against the other |
| `MissileDoor_L`, `MissileDoor_R`, `NoseHatch` | Thunder bay doors, 72°, -72° and -28° open. `Rack_L` and `Rack_R` slide 0.72 m out along their own X axis |
| `Leg_L`, `Leg_R`, `Leg_Nose` | Thunder wheels, modelled down. Stowed at -105° and, for the nose, -90° |
| `Ruddervator_L`, `Ruddervator_R`, `Flaperon_L`, `Flaperon_R` | Thunder control surfaces |

`RotorDisc`, `TailDisc`, `LowerDisc`, `UpperDisc`, `LeftDisc` and `RightDisc` are faint blurred discs that do not spin and cast no shadow. `HELI_KIT` in `shared/src/helicopters.ts` repeats the place of each gun, so change it together with the model.

## Rebuild

    pip install bpy numpy pillow
    mkdir work && cd work
    python ../source/paint.py apache
    python ../source/apache.py apache.blend
    python ../source/finish.py apache out
    python ../source/look.py out/apache.blend view.png q,side,nose 1000

The same with `alligator`. For the Thunder, run `thunder.py thunder.blend` before `paint.py thunder`, since the paint follows the finished shape. `heli.py` holds what both share: hull lofts, canopy frames, blades, weapons and crew. `finish.py` bakes shading, makes the lighter versions and exports. `look.py` draws previews.
