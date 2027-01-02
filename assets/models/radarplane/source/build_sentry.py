"""E-3 Sentry for LevelFlight, built from nothing. Usage: python build_sentry.py outdir

46.6 m long with a 44.4 m span. Game axes: metres, x to the left wing tip, y up, z to the nose. Places were read off a three-view line drawing
and agree with the published sizes. The dome is a part of its own that turns about its y axis, and its holder leans 2.5 degrees forward.
"""
import os
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'drones', 'source'))
from glb import SKIN, Part, loft, plain, smooth, wing, write  # noqa: E402
from paint import Sheet  # noqa: E402

OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
NOSE, TAIL = 23.3, -22.3
DOME = (0., 6.58, -6.5); R, HIGH, BAND = 4.57, .9, .93           # middle of the dome, its radius, half its thickness, half the width of the pale band
# z, half width, height above and below the middle, middle height, squareness
BODY = [(23.3, .02, .02, .02, -.36, 2), (23.22, .2, .2, .21, -.36, 2), (23.02, .36, .4, .42, -.36, 2), (22.7, .52, .6, .62, -.35, 2), (22.3, .69, .76, .8, -.34, 2), (21.5, .97, 1.08, 1.12, -.3, 2), (20.5, 1.25, 1.5, 1.5, -.25, 2), (19.3, 1.52, 1.87, 1.78, -.18, 2), (18.0, 1.74, 2.07, 1.95, -.1, 2), (16.5, 1.87, 2.15, 2.1, -.02, 2), (14, 1.88, 2.16, 2.16, 0, 2),
        (-3.7, 1.88, 2.16, 2.16, 0, 2), (-7.4, 1.86, 2.12, 2.0, .02, 2), (-11, 1.72, 1.98, 1.78, .15, 2), (-14, 1.47, 1.67, 1.55, .45, 2), (-17, 1.02, 1.17, 1.12, .85, 2), (-20, .52, .74, .82, 1.12, 2), (-21.8, .26, .46, .46, 1.3, 2), (-22.3, .1, .2, .2, 1.36, 2)]
# x, y, leading and trailing edge of the left wing, from the root to the tip
WING = [(1.2, -1.15, 8.9, -2.35), (3.9, -.78, 6.95, -2.35), (9.3, -.12, 3.0, -3.5), (15.5, .52, -1.6, -6.35), (20.9, 1.0, -5.65, -9.25), (21.9, 1.07, -7.1, -9.75), (22.2, 1.09, -8.4, -9.9)]
SPLIT = [w[0] for w in WING]
at_x = lambda x, k: np.interp(x, SPLIT, [w[k] for w in WING])

# ------------------------------------------------------------------ two sheets: one for the body, whose sides differ, and one for wings, tail and engines
U = lambda z: (np.asarray(z, float) + 23.6) / 47.2
body_uv = lambda z, a: np.stack([np.full(len(a), U(z)), np.linspace(0, 1, len(a))], -1)      # from the top down the left side and up the right one
flat_uv = lambda x0, x1, off: (lambda s, z: np.stack([U(z), off + (x0 + (x1 - x0) * s) / 23 * .46], -1))
W0, T0, F0, E0 = .01, .5, .68, .9                                # where wings, tailplane, fin and engines begin
B = lambda z, a: (float(U(z)), a / 2); both = lambda pts: (pts, [(u, 1 - v) for u, v in pts]); WX = lambda x, z: (float(U(z)), W0 + x / 23 * .46)
body, flat = Sheet(2048, 31), Sheet(2048, 32); DARK = (.07, .075, .08)
for side in (0, 1):
    L = lambda pts, *k: body.line(both([B(*p) for p in pts])[side], *k); A = lambda pts, *k: body.area(both([B(*p) for p in pts])[side], *k)
    for z in (21.6, 19.0, 16.2, 13.2, 10.2, 7.0, 3.6, .2, -3.4, -8.4, -11.2, -13.8, -16.6, -19.2):
        L([(z, 0), (z, 1)], 130, 2)
    for a in (.16, .36, .56, .8):
        L([(21.6, a), (-19, a)], 100, 2)
    for z0, z1, a0, a1 in ((18.4, 17.55, .28, .52), (-12.4, -13.4, .28, .56), (3.9, 3.3, .33, .44), (5.9, 5.3, .33, .44)):   # doors and the two hatches over the wing
        L([(z0, a0), (z0, a1), (z1, a1), (z1, a0), (z0, a0)], 245, 3)
    A([(21.9, 0), (21.84, .17), (21.35, .31), (20.95, .33), (20.95, .18), (21.1, 0)], DARK)                                 # against glare
    A([(8, .93), (-9, .93), (-9, 1), (8, 1)], (.42, .44, .46), 130)
    for z in (-1.5, 12.1):
        A([(z, .7), (z - .5, .7), (z - .5, .73), (z, .73)], (.3, .32, .34))
S = body.n * body.S; FONT = lambda px: ImageFont.load_default(px)


def words(text, z, a, metres, colour=(70, 76, 82)):
    """Letters on both sides, readable from each. `z` is the middle, `a` how far down the side, `metres` their height."""
    px = S / 47.2; f = FONT(200); w, h = f.getbbox(text)[2:]; im = Image.new('L', (w + 8, h + 8)); ImageDraw.Draw(im).text((4, 4), text, 255, f)
    k = metres * px / 145; im = im.resize((int(im.width * k), int(im.height * k * 47.2 / 12.7)), Image.LANCZOS); ink = Image.new('RGBA', im.size, (*colour, 255))
    for flip, v in ((Image.FLIP_LEFT_RIGHT, a / 2), (Image.FLIP_TOP_BOTTOM, 1 - a / 2)):
        m = im.transpose(flip); body.ink.paste(ink, (int(float(U(z)) * S - m.width / 2), int(v * S - m.height / 2)), m)


words('LEVELFLIGHT', 11.3, .4, .62); words('LF 903', -15.0, .46, .3)
for a in (.43, 2 - .43):                                         # a plain ring, like the other aircraft wear
    c = (float(U(-9.9)) * S, a / 2 * S)
    for r, col in ((.62, (70, 76, 82, 255)), (.44, (168, 172, 176, 255)), (.2, (70, 76, 82, 255))):
        rx, ry = r * S / 47.2, r * S / 12.7; body.i.ellipse([c[0] - rx, c[1] - ry, c[0] + rx, c[1] + ry], fill=col)

xs = np.linspace(2, 21.6, 40); zle, zte = lambda x: at_x(x, 2), lambda x: at_x(x, 3)
flat.area([WX(x, zle(x) + .1) for x in xs] + [WX(x, zle(x) - .3) for x in xs[::-1]], (.74, .75, .76)); flat.line([WX(x, zle(x) - .9) for x in xs], 170, 2); flat.line([WX(x, zte(x) + 1.35) for x in xs], 160, 2)
for a, b, deep in ((2.2, 3.9, 1.9), (4.1, 8.0, 1.9), (9.4, 14.6, 1.5), (15.6, 20.3, 1.1)):                                    # flaps and ailerons
    flat.line([WX(a, zte(a) - .1), WX(a, zte(a) + deep), WX(b, zte(b) + deep * .85), WX(b, zte(b) - .1)], 245, 3)
for a, b in ((5.4, 7.0), (7.1, 8.6), (11.3, 12.8), (12.9, 14.4)):                                                            # spoilers
    flat.line([WX(a, zte(a) + 2), WX(a, zte(a) + 2.9), WX(b, zte(b) + 2.9), WX(b, zte(b) + 2), WX(a, zte(a) + 2)], 200, 2)
for x in (4.5, 7, 9.5, 12, 14.5, 17, 19.5):
    flat.line([WX(x, zle(x) - .9), WX(x, zte(x) + 1.35)], 110, 2)
for off, span, pts in ((T0, 6.9, ((-20.0, .4), (-22.5, 6.7))), (F0, 8.5, ((-19.0, .6), (-21.6, 7.4)))):
    flat.line([(float(U(z)), off + x / 23 * .46) for z, x in pts], 210, 3)
flat.line([(0, E0 + .05), (1, E0 + .05)], 120, 2)
for z in (.2, 4.9, 7.0):
    flat.line([(float(U(z)), E0), (float(U(z)), 1)], 200, 2)
GREY = np.array((.56, .58, .6), np.float32); paint = lambda s, *k: s.images(np.ones((2048, 2048, 3), np.float32) * GREY, .5, .06, None, *k); images = [*paint(body, (8, 500)), *paint(flat, (8, 500))]

# ------------------------------------------------------------------ shape
hull, wings, glass, dark, metal, lamp = (Part() for _ in range(6)); blank = lambda z, a: np.zeros((len(a), 2)); nothing = lambda s, z: np.zeros((len(z), 2))
zs = np.unique(np.concatenate([np.linspace(NOSE, 22.9, 9), np.linspace(22.9, 15, 42), np.linspace(15, -4, 12), np.linspace(-4, TAIL, 34)])); loft(hull, BODY, zs, body_uv, 65)


def on_body(z, a, lift):
    """A place on the skin: a is the angle from the top, positive to the left, in radians."""
    s = np.array(sorted(BODY)); w, up, down, mid = smooth(s[:, 0], s[:, 1:5], [z])[0]; h = up if np.cos(a) > 0 else down; return np.array([(w + lift) * np.sin(a), mid + (h + lift) * np.cos(a), z])


def pane(part, corners, lift=.015, n=7):
    """A patch that follows the body between four corners (z, angle)."""
    a, b, c, d = (np.array(q, float) for q in corners); g = np.zeros((n, n, 3))
    for i, r in enumerate(np.linspace(0, 1, n)):
        for k, s in enumerate(np.linspace(0, 1, n)):
            g[i, k] = on_body(*((a * (1 - s) + b * s) * (1 - r) + (d * (1 - s) + c * s) * r), lift)
    part.add(g, np.zeros((n, n, 2)), np.array([0, -.3, g[..., 2].mean() - 2.0]))


engine = []
for s in (1, -1):
    # Cockpit: three panes on each side and two small ones above them
    for q in (((21.27, .03), (21.2, .58), (20.62, .46), (20.75, .03)), ((21.17, .64), (20.75, 1.03), (20.2, .9), (20.56, .53)), ((20.69, 1.08), (20.15, 1.25), (19.75, 1.08), (20.15, .96)), ((20.5, .28), (20.42, .5), (20.1, .44), (20.16, .25)), ((20.33, .56), (20.1, .74), (19.8, .66), (20.02, .5))):
        pane(glass, [(z, a * s) for z, a in q])
    at = lambda w: (w[0] * s, *w[1:])
    for a, b, t in zip(WING[:-1], WING[1:], ((.13, .125), (.125, .11), (.11, .1), (.1, .09), (.09, .08), (.08, .04))):
        wing(wings, at(a), at(b), flat_uv(a[0], b[0], W0), t, rows=6)
    wing(wings, (.3 * s, 1.0, -15.5, -20.9), (6.95 * s, 1.95, -20.9, -23.3), flat_uv(.3, 6.95, T0), (.1, .08), rows=9)
    # The legs of the dome, and a fairing where each one meets the body
    wing(wings, (1.62 * s, 1.1, -5.7, -7.3), (.88 * s, 6.0, -5.7, -7.3), flat_uv(0, 4, F0), (.17, .17), (1, 0, 0), 5)
    loft(wings, [(-4.9, .03, .03, .03, 1.5, 2), (-5.6, .3, .42, .42, 1.5, 2), (-7.3, .3, .42, .42, 1.5, 2), (-8.2, .03, .03, .03, 1.5, 2)], np.linspace(-8.2, -4.9, 12), lambda z, a: np.stack([U(np.full(len(a), z)), F0 + a * .02], -1), 17, 1.47 * s)
    # Engines: a wide fan cowl, a slimmer one behind it, inlet, fan, jet pipe and pylon
    for x0, y, front, name in ((10.1, -1.62, 7.05, 'In'), (16.1, -1.05, 2.3, 'Out')):
        x = x0 * s; e = front - 7.05; turn = np.linspace(0, 2 * np.pi, 33); hoop = lambda r, z: np.stack([x + r * np.sin(turn), y + r * np.cos(turn), np.full(33, z)], -1); hole = np.zeros((2, 33, 2)); mid = np.array([x, y, 0])
        cowl = lambda z, a: np.stack([U(np.full(len(a), z - e)), E0 + .005 + a * .09], -1); tube = lambda *st: [(front - back, r, r, r, y, 2) for back, r in st]
        loft(wings, tube((0, .7), (.12, .79), (.5, .87), (1.7, .88), (2.3, .82)), np.linspace(front - 2.3, front, 12), cowl, 33, x)
        loft(wings, tube((2.15, .66), (2.6, .7), (4.0, .66), (5.1, .5)), np.linspace(front - 5.1, front - 2.15, 9), cowl, 33, x)
        g = np.stack([hoop(.82, front - 2.3), hoop(.66, front - 2.25)]); dark.add(g, hole, np.full((2, 33, 3), [0, 0, -1.]))
        metal.add([hoop(.7, front), hoop(.63, front + .03)], hole, np.full((2, 33, 3), [0, 0, 1.]))
        g = np.stack([hoop(.63, front + .03), hoop(.66, front - .8)]); dark.add(g, hole, (mid - g) * [1, 1, 0]); dark.fan(hoop(.67, front - .8), (0, 0, 1), (0, 0)); dark.fan(hoop(.49, front - 5.05), (0, 0, -1), (0, 0))
        loft(metal, tube((.35, .03), (.8, .2)), np.linspace(front - .8, front - .35, 6), blank, 15, x)
        loft(metal, tube((4.9, .36), (5.5, .3), (5.9, .05)), np.linspace(front - 5.9, front - 4.9, 7), blank, 17, x)
        top = float(at_x(x0, 1)); wing(wings, (x, y + .6, front - .9, front - 5.2), (x, top + .08, float(zle(x0)) + .25, float(zle(x0)) - 2.6), flat_uv(6, 8, W0), (.06, .06), (1, 0, 0), 5)
        engine.append((f'Exhaust_{name}_{"L" if s > 0 else "R"}', (x, y, front - 5.4), []))
    # Wing tip lights, blade antennas and the long probe at the left tip
    lx = 22.16 * s; loft(lamp, [(-7.6, .02, .02, .02, 1.09, 2), (-7.9, .07, .07, .07, 1.09, 2), (-8.3, .02, .02, .02, 1.09, 2)], np.linspace(-8.3, -7.6, 6), blank, 9, lx)
for z, h in ((8.2, .5), (11.6, .55), (3.6, .35), (18.6, .3)):
    wing(wings, (0, 2.1, z + .35, z - .1), (0, 2.12 + h, z, z - .2), nothing, (.1, .1), (1, 0, 0), 2)
for z in (15, 11, 6, -4, -7):
    wing(wings, (0, -2.1, z + .3, z - .1), (0, -2.5, z, z - .2), nothing, (.1, .1), (1, 0, 0), 2)
# Fin with the curved fillet in front of it, and the long radio antenna at its top
FIN = [(1.5, -12.3, -20.6), (2.25, -13.5, -20.65), (2.75, -14.75, -20.8), (3.5, -15.7, -20.95), (9.5, -20.0, -22.2)]
for (y0, l0, t0), (y1, l1, t1) in zip(FIN[:-1], FIN[1:]):
    wing(wings, (0, y0, l0, t0), (0, y1, l1, t1), flat_uv(y0 - 1, y1 - 1, F0), (.085, .085), (1, 0, 0), 3 if y1 < 9 else 9)
loft(wings, [(-17.4, .02, .02, .02, 9.5, 2), (-19.9, .07, .07, .07, 9.5, 2), (-22.3, .12, .1, .1, 9.48, 2), (-22.5, .03, .03, .03, 9.48, 2)], np.linspace(-22.5, -17.4, 12), lambda z, a: np.stack([U(np.full(len(a), z)), F0 + .17 + a * .005], -1), 11)

# The dome: two dark halves that let radar through, and a pale band with the antennas' frame between them. It turns, so the band shows how fast.
halves, strip = Part(), Part(); cx, cy, cz = DOME


def slab(part, x0, x1, n, tint):
    """A slice of a flattened ball between two places across the band."""
    ang = np.linspace(0, 2 * np.pi, 57); g = np.zeros((n, 57, 3)); t = np.zeros((n, 57, 2))
    for k, x in enumerate(np.linspace(x0, x1, n)):
        w = R * np.sin(x); r = R * np.cos(x); g[k] = np.stack([np.full(57, cx + w), cy + HIGH * np.cos(x) * np.cos(ang), cz + r * np.sin(ang)], -1); t[k] = np.stack([U(r * np.sin(ang)), np.full(57, tint + k / n * .03)], -1)
    d = (g - np.array(DOME)) / np.array([R, HIGH, R]) ** 2; part.add(g, t, d, wrap=True); part.n[-1] = (d / np.linalg.norm(d, axis=-1, keepdims=True)).reshape(-1, 3)   # exact, also at the rim


edge = np.arcsin(BAND / R); slab(halves, -np.pi / 2, -edge, 16, 0); slab(strip, -edge, edge, 6, F0 + .01); slab(halves, edge, np.pi / 2, 16, 0)
materials = [SKIN, {**SKIN, 'name': 'Wings', 'pbrMetallicRoughness': {'baseColorTexture': {'index': 3}, 'metallicRoughnessTexture': {'index': 4}}, 'normalTexture': {'index': 5, 'scale': .7}},
             plain('Glass', (.012, .014, .017), .3, .08), plain('Dark', (.012, .012, .013), 0, .8, doubleSided=True), plain('Metal', (.46, .46, .47), .8, .35, doubleSided=True), plain('Lamp', (.9, .9, .85), 0, .5, emissiveFactor=[.9, .9, .8]), plain('Radome', (.035, .036, .04), 0, .55)]
write(os.path.join(OUT, 'e3.glb'), [('Body', (0, 0, 0), [(hull, 0), (wings, 1), (glass, 2), (dark, 3), (metal, 4), (lamp, 5)]), ('Dome', DOME, [(halves, 6), (strip, 1)]), *engine], materials, images, 'build_sentry.py')
