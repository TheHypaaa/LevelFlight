# AH-64D Apache and Ka-52 Alligator models

The RAH-66 Comanche is built with the fighters' tools and described in [`../fighters`](../fighters/README.md).

Original procedural models, built in Blender's Python module with textures painted by script. In `client/public/models`:

| File | Triangles | Size |
| --- | --- | --- |
| `apache.glb`, `_lod1`, `_lod2` | 48,100, 14,600, 2,900 | 2.2, 1.0, 0.4 MB |
| `alligator.glb`, `_lod1`, `_lod2` | 43,600, 14,000, 2,800 | 2.1, 1.0, 0.4 MB |

Shaped from published dimensions, without photos. Guesswork: most panel lines, the smaller antennas and the cockpit interiors. Markings and numbers are made up for the game.

Units are metres, Y up, nose toward +Z, left side +X. Moving parts turn about their own X axis:

| Node | Part |
| --- | --- |
| `Rotor_Main`, `Rotor_Tail` | Apache rotors |
| `Rotor_Lower`, `Rotor_Upper` | Ka-52 rotors. The lower one turns anticlockwise from above, the upper one the other way |
| `GunTurret`, `GunMount` | The gun, sideways and up or down. `Muzzle` is where rounds leave |
| `Stabilator` | Apache tailplane, not moved in the game |

`RotorDisc`, `TailDisc`, `LowerDisc` and `UpperDisc` are faint blurred discs that do not spin and cast no shadow. `HELI_KIT` in `shared/src/helicopters.ts` repeats the place of each gun, so change it together with the model.

## Rebuild

    pip install bpy numpy pillow
    mkdir work && cd work
    python ../source/paint.py apache
    python ../source/apache.py apache.blend
    python ../source/finish.py apache out
    python ../source/look.py out/apache.blend view.png q,side,nose 1000

The same with `alligator`. `heli.py` holds what both share: hull lofts, canopy frames, blades, weapons and crew. `finish.py` bakes shading, makes the lighter versions and exports. `look.py` draws previews.
