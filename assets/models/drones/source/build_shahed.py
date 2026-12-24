"""Attack drone for LevelFlight, built from nothing. Usage: python build_shahed.py outdir

A cropped delta with fins at the tips and a pushing propeller, like the drones that made this shape known, but drawn larger: 5 m long.
"""
import os
import sys
import numpy as np
from glb import SKIN, Part, loft, plain, wing, write
from paint import Sheet

OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
BODY = [(-2.0, .20, .20, .20, 0, 2), (-1.4, .31, .31, .29, 0, 2.2), (0, .35, .34, .31, 0, 2.3), (1.1, .33, .32, .29, 0, 2.2), (1.9, .24, .23, .21, 0, 2), (2.35, .11, .11, .10, 0, 2), (2.5, .01, .01, .01, 0, 2)]
body_uv = lambda z, a: np.stack([np.full_like(a, .02 + (2.5 - z) / 4.6 * .96), .01 + a * .38], -1)
wing_uv = lambda s, z: np.stack([.02 + s * .6, .42 + (2.0 - z) / 4.3 * .56], -1); fin_uv = lambda s, z: np.stack([.66 + s * .3, .45 + (-1 - z) / 1.4 * .3], -1)
sheet = Sheet(512, 136); B = lambda z, a: tuple(body_uv(z, np.array(a, float))); W = lambda s, z: tuple(wing_uv(np.array(s, float), z)); BLACK = (.07, .07, .075)
sheet.area([B(2.5, 0), B(1.72, 0), B(1.72, 1), B(2.5, 1)], BLACK); sheet.area([B(-1.5, 0), B(-2.05, 0), B(-2.05, 1), B(-1.5, 1)], (.24, .22, .2))
for z in (1.72, .9, -.1, -1.0, -1.5):
    sheet.line([B(z, 0), B(z, 1)], 220, 2)
sheet.line([B(.6, .06), B(.1, .06), B(.1, .22), B(.6, .22), B(.6, .06)], 220, 2); sheet.area([B(1.5, 0), B(1.42, 0), B(1.42, 1), B(1.5, 1)], BLACK, 220)
for s in (.3, .65):
    sheet.line([W(s, 2), W(s, -2.2)], 170, 2)
sheet.line([W(.30, -1.75), W(.95, -1.75)], 230, 2); sheet.line([W(0, .3), W(1, -1.3)], 150, 2)
images = sheet.images((.55, .53, .47), .75, 0)

hull, dark, metal, blades, disc = (Part() for _ in range(5)); loft(hull, BODY, np.unique(np.concatenate([np.linspace(-2, 1.8, 18), np.linspace(1.8, 2.5, 12)])), body_uv, 33)
none = lambda z, a: np.zeros((len(a), 2)); flat = lambda s, z: np.zeros((len(z), 2))
for s in (1, -1):
    # A long root ahead of the wing proper, as one piece with it
    wing(hull, (.05 * s, -.02, 2.05, -1.95), (.75 * s, -.02, .45, -1.95), lambda k, z: wing_uv(k * .32, z), (.05, .06), rows=5); wing(hull, (.75 * s, -.02, .45, -1.95), (2.15 * s, -.02, -1.15, -2.0), lambda k, z: wing_uv(.32 + k * .68, z), (.06, .06), rows=6)
    for y in (.52, -.42):
        wing(hull, (2.15 * s, -.02, -1.1, -2.02), (2.15 * s, y, -1.62, -2.1), fin_uv, (.05, .05), (1, 0, 0), 3)
a = np.linspace(0, 2 * np.pi, 33); circle = lambda r, z: np.stack([r * np.sin(a), r * np.cos(a), np.full(33, z)], -1)
dark.fan(circle(.2, -2.0), (0, 0, -1), (0, 0)); loft(metal, [(-2.32, .05, .05, .05, 0, 2), (-1.95, .09, .09, .09, 0, 2)], np.linspace(-2.32, -1.95, 3), none, 17)
for s in (1, -1):                                  # cylinders of the engine
    for z in (-1.75, -1.6):
        loft(dark, [(z - .06, .07, .07, .07, .02, 4), (z + .06, .07, .07, .07, .02, 4)], np.linspace(z - .06, z + .06, 2), none, 13, .30 * s)
    twist = np.array([.0, .55, .84 * s]); wing(blades, (.04 * s, 0, -2.18, -2.26), (.72 * s, 0, -2.2, -2.25), flat, (.35, .2), twist / np.linalg.norm(twist), 5)
loft(blades, [(-2.42, .01, .01, .01, 0, 2), (-2.3, .07, .07, .07, 0, 2), (-2.16, .08, .08, .08, 0, 2)], np.linspace(-2.42, -2.16, 7), none, 17); disc.fan(circle(.72, -2.22), (0, 0, -1), (0, 0))
materials = [SKIN, plain('Dark', (.02, .02, .021), .3, .6, doubleSided=True), plain('Metal', (.2, .2, .2), .8, .4), plain('Blade', (.05, .045, .04), 0, .4, doubleSided=True), plain('Blur', (.12, .12, .12), 0, .6, .16)]
write(os.path.join(OUT, 'shahed.glb'), [('Body', (0, 0, 0), [(hull, 0), (dark, 1), (metal, 2)]), ('Propeller', (0, 0, -2.22), [(blades, 3)]), ('Blur', (0, 0, 0), [(disc, 4)])], materials, images, 'build_shahed.py')
