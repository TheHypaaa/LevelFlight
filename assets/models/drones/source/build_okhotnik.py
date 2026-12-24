"""S-70 Okhotnik for LevelFlight, built from nothing. Usage: python build_okhotnik.py outdir

A flying wing, 14 m long with a 19.6 m span. The skin is two height fields, top(x, y) and bot(x, y): x aft from the nose,
y toward the left wing tip. One half is described and the other mirrors it.
"""
import os
import sys
import numpy as np
from glb import SKIN, Part, loft, plain, wing, write
from paint import Sheet

OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
CG, SPAN, TAIL, SWEEP = 7.6, 9.8, 13.9, 1.0       # the origin, metres aft of the nose; half span; length; tan of the leading edge sweep
le = lambda y: SWEEP * np.abs(y)
# The trailing edge runs forward from the tail, then back along the wing, and the tips are cut off at an angle.
te = lambda y: np.minimum(np.maximum(TAIL - .98 * np.maximum(0, np.abs(y) - .72), 6.0 + .72 * np.abs(y)), le(SPAN) + 3.2 + 9 * (np.abs(y) < 5) - 6 * np.maximum(0, np.abs(y) - 9.45))


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def foil(c, nose, tail):
    c = np.clip(c, 0, 1); k = nose / (nose + tail); return (c ** nose * (1 - c) ** tail) / (k ** nose * (1 - k) ** tail)


share = lambda x, y: (x - le(y)) / np.maximum(te(y) - le(y), 1e-6)
inlet = lambda y: 3.5 + .55 * np.abs(y)            # the lip of the intake on the back
WIDE = .98                                         # half its width


def top(x, y):
    y = np.abs(y); z = foil(share(x, y), .75, 1.05) * (.13 + .16 * (1 - step(3, SPAN, y)) + .34 * np.exp(-(y / 2.6) ** 2.2)); d = x - inlet(y)
    pod = step(0, .14, d) * (.70 + .30 * step(0, 2.2, d)) * (1 - .80 * step(6.2, 13.6, x)); z = z + .86 * pod * np.exp(-(y / 1.28) ** 5) * (1 - step(12.9, 13.95, x) * .35)
    return z + .42 * step(.5, 3.2, x) * (1 - step(3.2, 5, x)) * np.exp(-(y / 1.0) ** 2) - .07 * step(-1.6, -.1, d) * (1 - step(0, .14, d)) * np.exp(-(y / .95) ** 4)


def bot(x, y):
    y = np.abs(y); return -(foil(share(x, y), .8, 1.0) * (.09 + .10 * (1 - step(4, SPAN, y)) + .30 * np.exp(-(y / 3) ** 2.4)) + .46 * step(.6, 4, x) * (1 - step(9.2, 13.6, x)) * np.exp(-(y / 1.9) ** 4))


# ------------------------------------------------------------------ sheet: top on the left, bottom on the right, nose up
uv = lambda x, y, under: np.stack([np.abs(y) / 20.2 + (.505 if under else .005), .01 + x / 14.2 * .98], -1); sheet = Sheet(1024, 70); INK, EDGE = (.20, .215, .23), (.33, .35, .37)
P = lambda x, y, under=False: tuple(uv(np.array(float(x)), np.array(float(y)), under)); ys = np.linspace(0, SPAN, 60)
for under in (False, True):
    sheet.area([P(le(y), y, under) for y in ys] + [P(le(y) + .32, y, under) for y in ys[::-1]], EDGE, 220); sheet.area([P(te(y), y, under) for y in ys] + [P(te(y) - .18, y, under) for y in ys[::-1]], EDGE, 220)
    for a, b in ((3.9, 5.7), (5.8, 7.6), (7.7, 9.2)):
        sheet.line([P(te(a), a, under), P(te(a) - .75, a, under), P(te(b) - .65, b, under), P(te(b), b, under)])
    for y in (2.6, 4.6, 6.7, 8.4):
        sheet.line([P(le(y) + .35, y, under), P(te(y) - .8, y, under)], 150, 2)
    sheet.line([P(le(y) + 1.1, y, under) for y in np.linspace(1.8, 9.2, 30)], 150, 2); sheet.line([P(le(y) + 2.0, y, under) for y in np.linspace(2.6, 8.4, 30)], 130, 2)
for x, y0, y1 in ((5.6, 0, 1.3), (7.2, 0, 1.3), (9.2, 0, 1.3), (11.2, 0, 1.2)):
    sheet.line([P(x, y0), P(x + .12, (y0 + y1) / 2), P(x, y1)])
for y in (.62, 1.32):
    sheet.line([P(4.4, y), P(12.4, y)], 190, 2)
for x, y in ((2.4, .5), (6.4, 2.0), (8.0, 2.1), (9.6, 1.9), (7.8, 5.4), (9.4, 7.0)):
    sheet.line([P(x - .3, y), P(x, y + .22), P(x + .3, y), P(x, y - .22), P(x - .3, y)])
sheet.line([P(5.0, .9, True), P(9.4, .9, True)]); sheet.line([P(5.0, .02, True), P(9.4, .02, True)])          # weapon bays
for x in (5.0, 9.4):
    sheet.line([P(x, 0, True), P(x + .15, .22, True), P(x - .15, .45, True), P(x + .15, .68, True), P(x, .9, True)])
sheet.line([P(1.6, 0, True), P(1.6, .35, True), P(3.4, .4, True), P(3.4, 0, True)]); sheet.line([P(7, 1.4, True), P(7, 2.2, True), P(9.1, 2.2, True), P(9.1, 1.4, True), P(7, 1.4, True)])
g = np.linspace(0, 1, 1024); u, v = np.meshgrid(g, g); base = np.where((u < .5)[..., None], np.array((.40, .425, .45), np.float32), np.array((.47, .50, .53), np.float32)); half = np.where(u < .5, u - .005, u - .505) * 20.2; xx = (v - .01) / .98 * 14.2
heat = step(11.4, 13.4, xx) * np.exp(-(half / 1.0) ** 4) * (u < .5); base = base + (np.array((.24, .23, .22), np.float32) - base) * (heat * .7)[..., None]
shade = 1 - .35 * np.exp(-((np.abs(half) - 1.36) / .16) ** 2) * step(3.6, 5, xx) * (1 - step(9, 12.5, xx)) * (u < .5)
images = sheet.images(base, .52, .12, shade.astype(np.float32), (300, 6))

# ------------------------------------------------------------------ shape
hull, dark, metal = Part(), Part(), Part(); game = lambda x, y, z: np.stack([y, z, CG - x], -1)
Y = np.unique(np.concatenate([np.linspace(0, 1.7, 26), np.linspace(1.7, 9.45, 34), np.linspace(9.45, SPAN - .005, 5), [WIDE]])); t = .5 * (1 - np.cos(np.linspace(0, np.pi, 49)))
for under in (False, True):
    for s in (1, -1):
        X = []
        for y in Y:
            a, b, i = float(le(y)), float(te(y)), float(inlet(y))
            X.append(np.concatenate([a + (i - .01 - a) * t[::4], [i + .07, i + .15], i + .15 + (b - i - .15) * (.5 * t + .5 * np.linspace(0, 1, 49))[15:]]) if not under and y < 1.75 else a + (b - a) * t)
        X = np.stack(X); yy = np.repeat(Y[:, None], 49, 1); Z = (bot if under else top)(X, yy); Z[:, 0] = 0; Z[:, -1] = 0
        if not under:                              # the hump ends in a blunt edge above the nozzle
            Z[:, -1] = .16 * np.exp(-(Y / 1.0) ** 6); Z[:, -2] = np.maximum(Z[:, -2], Z[:, -1])
        G = game(X, yy * s, Z); T = uv(X, yy, under); way = np.zeros_like(G); way[..., 1] = -1 if under else 1; way[..., 2] = .001; mouth = np.zeros((len(Y) - 1, 48), bool)
        if not under:
            mouth[:, 12:14] = (Y[1:] <= WIDE + 1e-6)[:, None]; dark.add(G, T, way, mouth)
        hull.add(G, T, way, ~mouth)
# Nozzle: a flat slot in the tail
slot = lambda w, h, x, y=.075: np.stack([w * np.clip(np.sin(np.linspace(0, 2 * np.pi, 33)) * 1.6, -1, 1), y + h * np.clip(np.cos(np.linspace(0, 2 * np.pi, 33)) * 1.6, -1, 1), np.full(33, CG - x)], -1); none = np.zeros((2, 33, 2))
for a, b, part in ((slot(.60, .06, 13.2), slot(.60, .075, 14.0), metal), (slot(.56, .055, 14.0), slot(.54, .05, 13.3), dark)):
    c = (a + b) / 2; part.add([a, b], none, (np.stack([a, b]) - [0, .075, 0]) * [1, 1, 0] * (1 if part is metal else -1))
r = np.stack([slot(.60, .075, 14.0), slot(.56, .055, 14.0)]); metal.add(r, none, np.full((2, 33, 3), [0, 0, -1.])); dark.fan(slot(.54, .05, 13.3), (0, 0, -1), (0, 0))
# Probes and antennas
z0 = lambda z, a: np.zeros((len(a), 2)); flat = lambda s, z: np.zeros((len(z), 2))
loft(metal, [(CG - .15, .03, .03, .03, 0, 2), (CG + .75, .01, .01, .01, 0, 2)], np.linspace(CG - .15, CG + .75, 3), z0, 9)
for x, y in ((6.6, 0), (9.0, .0)):
    h = float(top(np.array(x), np.array(y))); wing(dark, (y, h - .03, CG - x, CG - x - .34), (y, h + .24, CG - x - .16, CG - x - .36), flat, (.1, .08), (1, 0, 0), 2)
materials = [SKIN, plain('Dark', (.011, .011, .012), 0, .8, doubleSided=True), plain('Metal', (.09, .085, .08), .5, .6, doubleSided=True)]
write(os.path.join(OUT, 'okhotnik.glb'), [('Body', (0, 0, 0), [(hull, 0), (dark, 1), (metal, 2)]), ('Exhaust', (0, .075, CG - 14.0), [])], materials, images, 'build_okhotnik.py')
