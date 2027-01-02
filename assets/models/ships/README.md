# Aircraft carrier, destroyer and submarine models

Original procedural models made for this project. No third-party model is used.

| File in `client/public/models` | What | Triangles | Size |
| --- | --- | --- | --- |
| `ford.glb` | Carrier after the Gerald R. Ford class, 333 m long | 82,700 | 2.5 MB |
| `zumwalt.glb` | Destroyer after the Zumwalt class, 186 m long | 46,800 | 1.3 MB |
| `virginia.glb` | Blue's submarine after the Virginia class | 15,000 | 0.5 MB |
| `yasen.glb` | Red's submarine after the Yasen class | 15,800 | 0.5 MB |

Main sizes follow published figures, and the flight deck outline, catapults and lifts were measured from an overhead photograph.
The submarines, 118 m long in the game, are shaped by eye.
The rest is judged by eye from photographs. The hull numbers of the second team, the stripes in team colours and the exact
places of small fittings are made up. The close-in guns on the destroyer stand where the real ship has its aft gun mounts.

Units are metres, Y up, bow toward +Z, origin on the waterline. Colour and soft shading are stored in the vertices.

- `Main` is always drawn. `Detail` and `Fine` are left out from further away (`RANGE` in `client/src/view/ships.ts`).
- `Gun_0`, `Gun_1` and so on turn toward a target. Their places must match `SHIP_ARMS` in `shared/src/warships.ts`.
- `Radar` spins, and so does `Prop` on a submarine. The origin of a submarine is on the axis of the hull, in the middle.
- The top of the flight deck is not in the file. The game draws it from `DECK_OUTLINE` in `shared/src/deck.ts`, the same shape
  the wheels roll on. `OUTLINE` in `source/build_carrier.py` must match it.
- Hit boxes are `SHIP_BOXES` in `shared/src/ships.ts`, and `BOXES` in `shared/src/submarines.ts`.

## Rebuild

    pip install bpy numpy
    cd assets/models/ships/source
    python build_carrier.py ../../../../client/public/models/ford.glb
    python build_destroyer.py ../../../../client/public/models/zumwalt.glb
    PYTHONHASHSEED=0 python build_submarine.py virginia ../../../../client/public/models/virginia.glb
    PYTHONHASHSEED=0 python build_submarine.py yasen ../../../../client/public/models/yasen.glb
    python look.py ford.glb out.png eye at lens     # a quick picture; look.py shows both sides of a face, the game does not
