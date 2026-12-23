# B-21 Raider model

Original procedural model, 45 m span and 17.8 m long. `client/public/models/b21.glb`: about 54,000 triangles, 2K textures, 2.8 MB.

Nobody outside the programme has published its exact size or a clear view from behind. Known from public photos and reports:
the flying wing outline, the beak-like leading edge, the two front and two swept side windows, the shallow inlets near the
wing root, the deep belly and the light grey paint. Guesswork: the exact span and thickness, the exhausts, most panel lines
and the underside. Markings are invented for the game (LF 021).

Units are metres, Y up, nose toward +Z, left wing +X, origin 9.5 m aft of the nose. `BayDoor_L` and `BayDoor_R` turn about
their local Z: positive opens the left one, negative the right one, up to about 95 degrees. There is no landing gear, because
the game only shows it in the air.

## Rebuild

    pip install numpy pillow
    python source/build_b21.py outdir

`top()` and `bot()` in the script are the shape, `paint()` the textures.
