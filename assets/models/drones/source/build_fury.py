"""YFQ-44A Fury for LevelFlight, built from nothing. Usage: python build_fury.py outdir

Chin intake, swept wing, stabilators and one fin, 6.1 m long with a 5.2 m span, and four missiles under the wing.
"""
import os
import sys
import numpy as np
from glb import SKIN, Part, loft, plain, wing, write
from paint import Sheet

OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
NOSE, TAIL = 3.05, -3.0
# z, half width, above, below, middle, squareness
BODY = [(TAIL, .235, .235, .235, .06, 2), (-2.5, .30, .30, .29, .05, 2), (-1.6, .39, .40, .40, .02, 2.2), (-.4, .43, .44, .42, 0, 2.5), (.7, .43, .42, .36, 0, 2.5), (1.5, .37, .34, .27, 0, 2.2), (2.2, .27, .22, .18, -.02, 2), (2.7, .15, .115, .10, -.04, 2), (2.95, .06, .05, .045, -.05, 2), (NOSE, .012, .01, .01, -.052, 2)]
CHIN = [(-2.3, .10, .06, .06, -.24, 2.2), (-1.5, .27, .14, .15, -.30, 2.8), (-.4, .33, .18, .20, -.37, 3.4), (.6, .33, .18, .20, -.40, 3.8), (1.12, .32, .16, .175, -.41, 4)]
RAKE = -.55                                        # the lower lip reaches further forward

# ------------------------------------------------------------------ sheet: hull 0-.5, wing .5-.8, tail and fin below
body_uv = lambda z, a: np.stack([np.full_like(a, .02 + (NOSE - z) / 6.2 * .96), .01 + a * .47], -1)
wing_uv = lambda s, z: np.stack([.02 + s * .60, .51 + (1.05 - z) / 3.1 * .47], -1)
tail_uv = lambda s, z: np.stack([.65 + s * .33, .52 + (-1.6 - z) / 1.7 * .21], -1)
fin_uv = lambda s, z: np.stack([.65 + s * .33, .76 + (-1.3 - z) / 2 * .22], -1)
sheet = Sheet(1024, 44); B = lambda z, a: tuple(body_uv(z, np.array(a, float))); W = lambda s, z: tuple(wing_uv(np.array(s, float), z)); T = lambda s, z: tuple(tail_uv(np.array(s, float), z)); F = lambda s, z: tuple(fin_uv(np.array(s, float), z))
DARK, INK, LIGHT = (.30, .32, .34), (.22, .235, .25), (.62, .64, .655)
sheet.area([B(NOSE, 0), B(2.42, 0), B(2.30, .5), B(2.42, 1), B(NOSE, 1)], DARK)
sheet.area([B(-2.62, 0), B(TAIL - .05, 0), B(TAIL - .05, 1), B(-2.62, 1)], (.27, .265, .26))
for z in (2.35, 1.62, .72, -.35, -1.45, -2.15, -2.62):
    sheet.line([B(z, a) for a in np.linspace(0, 1, 9)])
for a, z0, z1 in ((.27, 1.62, -2.6), (.62, 1.62, -1.45), (.12, .72, -1.45)):
    sheet.line([B(z0, a), B(z1, a)], 190, 2)
for z, a, w, h in ((1.15, .06, .5, .1), (.2, .02, .75, .07), (-.95, .04, .7, .08), (1.95, .3, .35, .13), (.25, .42, .5, .12), (-1.85, .36, .4, .12), (-.9, .45, .55, .09)):
    sheet.line([B(z, a), B(z - w, a), B(z - w, a + h), B(z, a + h), B(z, a)])
for z in (-.1, -.3, -.5):                          # antennas along the back
    sheet.area([B(z, 0), B(z - .12, 0), B(z - .12, .035), B(z, .035)], DARK)
# Both sides share the sheet, so markings are stripes: letters would read backwards on one of them.
for z in (-1.98, -2.08):
    sheet.area([B(z, 0), B(z - .05, 0), B(z - .05, 1), B(z, 1)], INK, 210)
for s in (.33, .66):
    sheet.line([W(s, 1.0), W(s, -2)], 170, 2)
sheet.line([W(0, .15), W(1, -1.28)], 170, 2); sheet.line([W(0, -.45), W(1, -1.55)], 200, 2)
sheet.line([W(.50, -1.60), W(.50, -1.28), W(.93, -1.60), W(.93, -1.9)]); sheet.line([W(.08, -1.2), W(.08, -.90), W(.47, -1.24), W(.47, -1.6)])
sheet.area([W(0, .72), W(1, -1.02), W(1, -1.12), W(0, .55)], DARK, 170); sheet.area([W(.965, 1), W(1, 1), W(1, -2.1), W(.965, -2.1)], DARK, 200)
sheet.line([T(0, -2.28), T(1, -2.82)], 170, 2); sheet.line([F(0, -1.85), F(1, -2.65)], 170, 2); sheet.line([F(.12, -2.45), F(.88, -2.86)]); sheet.area([F(.86, -1.3), F(1, -1.3), F(1, -3.3), F(.86, -3.3)], DARK)
for s in (.70, .78):
    sheet.area([F(s, -1.3), F(s + .035, -1.3), F(s + .035, -3.3), F(s, -3.3)], INK, 210)
base = np.ones((1024, 1024, 3), np.float32) * np.array((.50, .515, .53), np.float32); v = np.linspace(0, 1, 1024)[:, None, None]
base += (np.array(LIGHT, np.float32) - base) * np.clip((v - .27) / .06, 0, 1) * (v < .49)          # lighter below
images = sheet.images(base, .5, .1)

# ------------------------------------------------------------------ shape
hull, dark, metal, lens, white = (Part() for _ in range(5)); zs = np.unique(np.concatenate([np.linspace(TAIL, 2.2, 40), np.linspace(2.2, NOSE, 18)]))
loft(hull, BODY, zs, body_uv, 57); lip = loft(hull, CHIN, np.linspace(-2.3, 1.12, 26), lambda z, a: body_uv(z, .5 + a * .5), 41, rake=RAKE)[-1]
# Into the duct: a rounded lip, then dark walls.
mid = lip.mean(0); inner = np.stack([mid + (lip - mid) * k + np.array([0, 0, d]) for k, d in ((1, 0), (.97, .018), (.93, .012), (.9, -.03))]); hull.add(inner, np.repeat(body_uv(1.0, np.linspace(.6, .9, 41))[None], 4, 0), inner - mid + [0, 0, .06])
duct = np.stack([mid + (lip - mid) * k + np.array([0, u, d]) for k, u, d in ((.9, 0, -.03), (.85, .03, -.4), (.6, .1, -.9), (.02, .15, -1.0))]); dark.add(duct, np.zeros((4, 41, 2)), mid - duct)
# Diverter between the body and the intake
dark.add([[[x, y, z] for x in (-.26, .26)] for y, z in ((-.27, .72), (-.33, 1.0), (-.26, .60))], np.zeros((3, 2, 2)), np.full((3, 2, 3), [0, 0, 1.]))
# Jet pipe
a = np.linspace(0, 2 * np.pi, 41); circle = lambda r, z: np.stack([r * np.sin(a), .06 + r * np.cos(a), np.full(41, z)], -1)
metal.add([circle(.235, TAIL), circle(.232, TAIL - .06), circle(.20, TAIL - .08), circle(.195, TAIL)], np.zeros((4, 41, 2)), np.stack([circle(k, 0) - [0, .06, -d] for k, d in ((1, 0), (1, -.3), (.1, -1), (-1, 0))]))
dark.add([circle(.195, TAIL), circle(.185, TAIL + .5), circle(.001, TAIL + .55)], np.zeros((3, 41, 2)), np.stack([-(circle(1, 0) - [0, .06, 0]) - [0, 0, .3]] * 3))
stabs = {1: Part(), -1: Part()}
for s in (1, -1):
    wing(hull, (.30 * s, -.02, .95, -1.12), (2.6 * s, -.06, -1.0, -1.72), wing_uv, (.055, .045)); wing(stabs[s], (.24 * s, .04, -1.86, -2.68), (1.26 * s, .04, -2.62, -3.04), tail_uv, (.05, .04), rows=5)
wing(hull, (0, .24, -1.42, -2.66), (0, 1.36, -2.52, -3.0), fin_uv, (.055, .045), (1, 0, 0), 7)
# Camera on the nose, a probe, antennas
loft(lens, [(1.72, .02, .02, .02, .24, 2), (1.86, .075, .075, .05, .245, 2), (2.02, .085, .08, .05, .21, 2), (2.12, .03, .03, .03, .19, 2)], np.linspace(1.72, 2.12, 12), lambda z, a: np.zeros((len(a), 2)), 21)
loft(metal, [(3.0, .012, .012, .012, -.052, 2), (3.45, .006, .006, .006, -.052, 2)], np.linspace(3.0, 3.45, 3), lambda z, a: np.zeros((len(a), 2)), 9)
wing(dark, (0, .40, -.75, -.95), (0, .60, -.86, -.98), lambda s, z: np.zeros((len(z), 2)), (.1, .08), (1, 0, 0), 2); wing(dark, (0, -.55, -.6, -.8), (0, -.72, -.7, -.82), lambda s, z: np.zeros((len(z), 2)), (.1, .08), (1, 0, 0), 2)
# Two pylons, each with a pair of missiles
none = lambda z, a: np.zeros((len(a), 2)); flat = lambda s, z: np.zeros((len(z), 2))
for s in (1, -1):
    x = 1.18 * s; wing(hull, (x, -.05, -.02, -1.05), (x, -.24, -.12, -1.0), flat, (.09, .09), (1, 0, 0), 2); loft(hull, [(-1.0, .02, .03, .03, -.25, 4), (-.9, .11, .04, .04, -.25, 4), (-.2, .11, .04, .04, -.25, 4), (-.05, .02, .03, .03, -.25, 4)], np.linspace(-1.0, -.05, 9), lambda z, a: np.repeat([body_uv(.5, np.array(.7))], len(a), 0), 17)
    for d in (-.15, .15):
        m, y = x + d, -.33; loft(white, [(-1.55, .05, .05, .05, y, 2), (.45, .05, .05, .05, y, 2), (.68, .032, .032, .032, y, 2), (.8, .004, .004, .004, y, 2)], np.concatenate([np.linspace(-1.55, .45, 5), np.linspace(.5, .8, 7)]), none, 17, m); dark.fan(np.stack([m + .05 * np.sin(a), y + .05 * np.cos(a), np.full(41, -1.55)], -1), (0, 0, -1), (0, 0))
        for k in (1, -1):
            for e in (1, -1):
                u = np.array([k, e, 0]) / 2 ** .5; q = np.array([-e, k, 0]) / 2 ** .5
                for z0, z1, z2, z3, r in ((-.28, -.55, -.5, -.55, .20), (-1.28, -1.52, -1.4, -1.53, .19)):
                    wing(white, (m + u[0] * .045, y + u[1] * .045, z0, z1), (m + u[0] * r * .8, y + u[1] * r * .8, z2, z3), flat, (.03, .03), q, 2)
materials = [SKIN, plain('Dark', (.012, .012, .013), 0, .8, doubleSided=True), plain('Metal', (.22, .20, .18), .85, .35, doubleSided=True), plain('Lens', (.01, .012, .016), .3, .08), plain('White', (.60, .61, .62), 0, .45)]
write(os.path.join(OUT, 'fury.glb'), [('Body', (0, 0, 0), [(hull, 0), (dark, 1), (metal, 2), (lens, 3), (white, 4)]), ('Stabilator_L', (0, .04, -2.36), [(stabs[1], 0)]), ('Stabilator_R', (0, .04, -2.36), [(stabs[-1], 0)]), ('Exhaust', (0, .06, TAIL - .08), [])], materials, images, 'build_fury.py')
