"""KC-46 Pegasus for LevelFlight, built from nothing. Usage: python build_pegasus.py outdir

50.5 m long with a 48 m span. Game axes: metres, x to the left wing tip, y up, z to the nose. The boom is a part of its own
that turns about its root, with a tube that slides out of it.
"""
import os
import sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'drones', 'source'))
from glb import SKIN, Part, loft, plain, smooth, wing, write  # noqa: E402
from paint import Sheet  # noqa: E402

OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
NOSE, TAIL = 25.2, -25.2
PIVOT = (0., -1.05, -18.0)             # the root of the boom. `client/src/view/boom.ts` aims it from there
# z, half width, height above and below the middle, middle height, squareness
BODY = [(25.2, .04, .04, .04, -.75, 2), (24.7, .62, .55, .55, -.72, 2), (23.6, 1.25, 1.15, 1.1, -.55, 2), (22.0, 1.85, 1.95, 1.75, -.3, 2), (20.0, 2.3, 2.5, 2.3, -.08, 2), (17.5, 2.5, 2.7, 2.65, 0, 2), (6, 2.52, 2.72, 2.7, 0, 2),
        (-8, 2.52, 2.72, 2.7, 0, 2), (-13, 2.4, 2.6, 2.2, .1, 2), (-18, 1.85, 2.1, 1.45, .5, 2), (-22, 1.0, 1.35, .85, 1.1, 2), (-24.6, .42, .6, .42, 1.55, 2), (-25.2, .12, .18, .14, 1.65, 2)]
# x, y, leading and trailing edge of the left wing: root, kink, tip
WING = [(1.6, -1.55, 9.6, -3.9), (8.0, -.95, 4.6, -4.4), (22.6, .75, -5.6, -8.4), (24.05, .95, -7.6, -8.95)]

# ------------------------------------------------------------------ sheet: the body on the upper half, wings and tail on the lower
U = lambda z: (np.asarray(z, float) + 25.6) / 51.2
body_uv = lambda z, a: np.stack([np.full(len(a), U(z)), .004 + a * .49], -1)
flat_uv = lambda x0, x1, off: (lambda s, z: np.stack([U(z), off + (x0 + (x1 - x0) * s) / 25 * .3], -1))
W0, T0, F0 = .505, .81, .905           # where wings, tailplane and fin begin
sheet = Sheet(2048, 46); B = lambda z, a: (float(U(z)), .004 + a * .49); WX = lambda x, z: (float(U(z)), W0 + x / 25 * .3)
for z in (21.6, 18.2, 14.6, 11.0, 7.2, 3.2, -.8, -4.8, -8.8, -12.6, -16.2, -20.0, -23.0):
    sheet.line([B(z, 0), B(z, 1)], 140, 2)
for a in (.18, .42, .60, .82):
    sheet.line([B(21.6, a), B(-20, a)], 110, 2)
sheet.line([B(16.4, .27), B(16.4, .47), B(15.2, .47), B(15.2, .27), B(16.4, .27)]); sheet.line([B(12.6, .2), B(12.6, .46), B(9.2, .46), B(9.2, .2), B(12.6, .2)])   # crew and cargo doors
sheet.line([B(-14.4, .3), B(-14.4, .47), B(-15.4, .47), B(-15.4, .3), B(-14.4, .3)])
for z in np.arange(-11, 8, 3.8):                                                    # the few windows it has
    sheet.area([B(z, .385), B(z + .28, .385), B(z + .28, .41), B(z, .41)], (.05, .055, .06))
sheet.area([B(24.2, .93), B(-12, .965), B(-12, 1), B(24.2, 1)], (.42, .44, .46), 120)
sheet.area([B(6, .992), B(-15, .992), B(-15, 1), B(6, 1)], (.85, .62, .08))         # the yellow line that pilots follow in
zle = lambda x: np.interp(x, [w[0] for w in WING], [w[2] for w in WING]); zte = lambda x: np.interp(x, [w[0] for w in WING], [w[3] for w in WING]); xs = np.linspace(2.5, 23.6, 40)
sheet.area([WX(x, zle(x)) for x in xs] + [WX(x, zle(x) - .35) for x in xs[::-1]], (.72, .73, .74)); sheet.line([WX(x, zle(x) - .95) for x in xs], 170, 2); sheet.line([WX(x, zte(x) + 1.5) for x in xs], 150, 2)
for a, b in ((2.9, 7.6), (9.2, 15.2), (16.4, 21.6)):
    sheet.line([WX(a, zte(a) - .1), WX(a, zte(a) + 1.1), WX(b, zte(b) + .9), WX(b, zte(b) - .1)])
for x in (5, 8, 11, 14, 17, 20):
    sheet.line([WX(x, zle(x) - .9), WX(x, zte(x) + 1.5)], 110, 2)
for off, top in ((T0, 9.4), (F0, 8.0)):
    sheet.line([(float(U(-22.0)), off), (float(U(-24.6)), off + top / 25 * .3)], 200, 2)
base = np.ones((2048, 2048, 3), np.float32) * np.array((.50, .525, .55), np.float32)
images = sheet.images(base, .46, .08, None, (8, 500))

# ------------------------------------------------------------------ shape
hull, glass, dark, metal, lamp = Part(), Part(), Part(), Part(), Part(); none = lambda s, z: np.zeros((len(z), 2)); blank = lambda z, a: np.zeros((len(a), 2))
zs = np.unique(np.concatenate([np.linspace(NOSE, 17, 34), np.linspace(17, -9, 14), np.linspace(-9, TAIL, 30)])); loft(hull, BODY, zs, body_uv, 57)


def on_body(z, a, lift):
    """A place on the skin: a is the angle from the top, positive to the left, in radians."""
    s = np.array(sorted(BODY)); w, up, down, mid = smooth(s[:, 0], s[:, 1:5], [z])[0]; h = up if np.cos(a) > 0 else down; return np.array([(w + lift) * np.sin(a), mid + (h + lift) * np.cos(a), z])


def pane(part, corners, lift=.02, n=7):
    """A patch that follows the body between four corners (z, angle)."""
    a, b, c, d = (np.array(q, float) for q in corners); g = np.zeros((n, n, 3))
    for i, r in enumerate(np.linspace(0, 1, n)):
        for k, s in enumerate(np.linspace(0, 1, n)):
            g[i, k] = on_body(*((a * (1 - s) + b * s) * (1 - r) + (d * (1 - s) + c * s) * r), lift)
    part.add(g, np.zeros((n, n, 2)), np.array([0, -.3, g[..., 2].mean() - 2.0]))


for s in (1, -1):
    for z0, z1, a0, a1 in ((23.05, 22.05, .05, .52), (22.85, 21.75, .57, .98), (22.35, 21.25, 1.03, 1.32)):   # cockpit
        pane(glass, [(z0, a0 * s), (z0 - .1, a1 * s), (z1 - .1, a1 * s), (z1, a0 * s)])
    for z in np.arange(5, 17, 1.5):                                                 # director lights under the front
        pane(lamp, [(z, (np.pi - .34) * s), (z, (np.pi - .28) * s), (z + .8, (np.pi - .28) * s), (z + .8, (np.pi - .34) * s)], .03, 3)
    at = lambda w: (w[0] * s, w[1], w[2], w[3])
    for a, b, t in zip(WING[:-1], WING[1:], ((.13, .11), (.11, .09), (.09, .05))):
        wing(hull, at(a), at(b), flat_uv(a[0], b[0], W0), t, rows=9)
    wing(hull, (.6 * s, 1.3, -16.6, -22.6), (9.35 * s, 2.35, -22.1, -24.3), flat_uv(.6, 9.35, T0), (.1, .08), rows=9)
    # Engines: cowl, inlet, fan, core and pylon
    x, y, front = 7.9 * s, -3.05, 10.9; cowl = [(front, 1.24, 1.24, 1.24, y, 2), (front - .35, 1.42, 1.42, 1.45, y, 2), (front - 1.8, 1.54, 1.54, 1.58, y, 2), (front - 3.6, 1.46, 1.46, 1.46, y, 2), (front - 5.4, 1.12, 1.12, 1.12, y, 2)]
    loft(hull, cowl, np.linspace(front - 5.4, front, 18), lambda z, a: np.stack([U(np.full(len(a), z - 6)), W0 + .02 + a * .06], -1), 41, x)
    turn = np.linspace(0, 2 * np.pi, 41); hoop = lambda r, z: np.stack([x + r * np.sin(turn), y + r * np.cos(turn), np.full(41, z)], -1); hole = np.zeros((2, 41, 2))
    metal.add([hoop(1.24, front), hoop(1.12, front + .06)], hole, np.full((2, 41, 3), [0, 0, 1.])); mid = np.array([x, y, 0]); inward = lambda g: (mid - g) * [1, 1, 0]
    g = np.stack([hoop(1.12, front + .06), hoop(1.16, front - 1.2)]); dark.add(g, hole, inward(g)); dark.fan(hoop(1.17, front - 1.2), (0, 0, 1), (0, 0)); dark.fan(hoop(1.11, front - 5.4), (0, 0, -1), (0, 0))
    loft(metal, [(front - 1.25, .32, .32, .32, y, 2), (front - .7, .04, .04, .04, y, 2)], np.linspace(front - 1.25, front - .7, 6), blank, 17, x)
    loft(metal, [(front - 7.4, .28, .28, .28, y, 2), (front - 6.4, .62, .62, .62, y, 2), (front - 5.2, .82, .82, .82, y, 2)], np.linspace(front - 7.4, front - 5.2, 8), blank, 25, x)
    wing(hull, (x, y + 1.3, front - 1.6, front - 6.6), (x, -.75, front - 4.8, front - 9.4), flat_uv(6, 8, W0), (.09, .07), (1, 0, 0), 4)
    # Hose pods under the outer wings, and fairings for the flap tracks
    py = -.32; loft(hull, [(-3.0, .05, .05, .05, py, 2), (-3.8, .34, .34, .34, py, 2), (-6.4, .36, .36, .36, py, 2), (-7.6, .2, .2, .2, py, 2)], np.linspace(-7.6, -3.0, 14), lambda z, a: np.stack([U(np.full(len(a), z)), W0 + .2 + a * .02], -1), 21, 17.6 * s)
    wing(hull, (17.6 * s, py + .2, -4.4, -6.6), (17.6 * s, .3, -4.4, -6.8), flat_uv(17, 18, W0), (.08, .08), (1, 0, 0), 2); dark.fan(np.stack([17.6 * s + .19 * np.sin(turn), py + .19 * np.cos(turn), np.full(41, -7.6)], -1), (0, 0, -1), (0, 0))
    for fx in (4.6, 11.4, 14.6):
        fy, e = float(np.interp(fx, [w[0] for w in WING], [w[1] for w in WING])) - .3, float(zte(fx)); loft(hull, [(e - 1.1, .03, .03, .03, fy + .05, 2), (e + .4, .2, .2, .3, fy, 2), (e + 2.6, .05, .05, .05, fy + .05, 2)], np.linspace(e - 1.1, e + 2.6, 9), lambda z, a: np.stack([U(np.full(len(a), z)), W0 + .1 + a * .02], -1), 13, fx * s)
wing(hull, (0, 2.0, -13.4, -22.8), (0, 10.85, -21.9, -25.4), flat_uv(0, 8, F0), (.1, .08), (1, 0, 0), 10)
wing(hull, (0, 2.2, -9.6, -15), (0, 3.5, -14.6, -16), flat_uv(0, 1, F0), (.05, .05), (1, 0, 0), 4)
loft(hull, [(11.5, 1.6, .4, .3, -1.9, 2.4), (8, 2.75, .9, 1.15, -1.95, 2.6), (-3, 2.75, .9, 1.15, -1.95, 2.6), (-8.5, 1.3, .3, .5, -2.0, 2.4)], np.linspace(-8.5, 11.5, 22), lambda z, a: np.stack([U(np.full(len(a), z)), .3 + a * .19], -1), 33)

# The boom at rest points straight back from its root. The tube slides along it.
boom, tube, stripe = Part(), Part(), Part(); bx, by, bz = PIVOT; long = lambda z, a: np.stack([U(np.full(len(a), z)), .3 + a * .05], -1)
loft(boom, [(bz + .3, .16, .2, .2, by, 2), (bz - .8, .3, .36, .36, by, 2), (bz - 8.5, .27, .33, .33, by, 2), (bz - 11.2, .19, .19, .19, by, 2)], np.linspace(bz - 11.2, bz + .3, 14), long, 21)
for s in (1, -1):
    wing(boom, (.2 * s, by + .1, bz - 8.1, bz - 9.7), (1.75 * s, by + 1.0, bz - 8.9, bz - 9.9), flat_uv(0, 1, T0), (.1, .08), (0, 1, 0), 4)
loft(tube, [(bz - 11.4, .1, .1, .1, by, 2), (bz - 3, .1, .1, .1, by, 2)], np.linspace(bz - 11.4, bz - 3, 3), blank, 15); loft(stripe, [(bz - 11.95, .06, .06, .06, by, 2), (bz - 11.8, .13, .13, .13, by, 2), (bz - 11.35, .13, .13, .13, by, 2)], np.linspace(bz - 11.95, bz - 11.35, 5), blank, 15)

materials = [SKIN, plain('Glass', (.012, .014, .017), .3, .08), plain('Dark', (.012, .012, .013), 0, .8, doubleSided=True), plain('Metal', (.46, .46, .47), .8, .35, doubleSided=True), plain('Lamp', (.1, .5, .2), 0, .5, emissiveFactor=[.15, .9, .35]), plain('Tip', (.8, .55, .05), 0, .5)]
engine = [(f'Exhaust_{n}', (7.9 * s, -3.05, 3.5), []) for n, s in (('L', 1), ('R', -1))]
write(os.path.join(OUT, 'kc46.glb'), [('Body', (0, 0, 0), [(hull, 0), (glass, 1), (dark, 2), (metal, 3), (lamp, 4)]), ('Boom', PIVOT, [(boom, 0)]), ('BoomTube', PIVOT, [(tube, 3), (stripe, 5)]), *engine], materials, images, 'build_pegasus.py')
