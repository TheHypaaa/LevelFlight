"""Zumwalt class destroyer. Usage: python build_destroyer.py out.glb"""
import math
import sys
import numpy as np
from ship_kit import BLACK, BOOT, DARK, Kit, shade, write

GREY, PALE, SEAM = (.262, .284, .292), (.300, .322, .328), (.215, .233, .242)
NONSKID = (.115, .123, .128)
k = Kit()
interp = lambda x, a, b: float(np.interp(x, a, b))
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(min(1, max(0, (x - a) / (b - a))))

# ------------------------------------------------------------------ hull: widest at the waterline, leaning in above it
LEVELS = [-8.4, -7.6, -5.5, -2.5, 0, .3, 1.3, 3.5, 6, 8, 9.6]
STEM = lambda y: interp(y, [-8.4, -4, 0, 9.6], [84, 93, 93, 80.5])
STERN = lambda y: interp(y, [-8.4, -3, 0, 9.6], [-62, -88, -92.6, -90.2])
BEAM = lambda y: interp(y, [-8.4, -7.6, -5.5, -2.5, 0, 9.6], [4, 9.4, 11.6, 12.2, 12.3, 9.7])
TOP = lambda z: interp(z, [-90, -53, -51, 60, 81], [8.4, 8.4, 9.6, 9.6, 9.9])


def half(z, y):
    a, b = STERN(y), STEM(y)
    u = min(1, max(0, (b - z) / 104))
    return BEAM(y) * (1 - (1 - u) ** 1.75) * (.84 + .16 * smooth(a, a + 45, z) if y > -3 else .3 + .7 * smooth(a, a + 55, z))


def hull():
    paint = lambda p: BOOT if p[1] < .15 else BLACK if p[1] < 1.3 else GREY
    ts = np.unique(np.concatenate([np.linspace(0, .5, 16), np.linspace(.5, 1, 30)]))
    for s in (1, -1):
        rings = []
        for t in ts:
            r = []
            for y in LEVELS:
                z = STERN(y) + t * (STEM(y) - STERN(y))
                yy = y if y < 8 else (8 + (y - 8) / 1.6 * (TOP(z) - 8))
                r.append((s * half(z, yy), yy, z))
            rings.append([(0, -8.4, r[0][2])] + r)
        k.use('Main', GREY); k.loft(rings, paint, flip=s > 0)
        # A knuckle line and shell door, faint.
        k.use('Detail', SEAM)
        for a, b in ((-88, -54), (-50, 14), (16, 78)):
            n = int((b - a) / 6)
            for i in range(n):
                z0, z1 = a + (b - a) * i / n, a + (b - a) * (i + 1) / n
                k.tube((s * (half(z0, 8.2) + .0), 8.2, z0), (s * (half(z1, 8.2) + .0), 8.2, z1), .05, n=4, caps=False)
    r = [(half(STERN(y), y), y if y < 9 else 8.4, STERN(y)) for y in LEVELS]
    for (x0, y0, z0), (x1, y1, z1) in zip(r[:-1], r[1:]):
        k.use('Main', paint((0, (y0 + y1) / 2, 0))); k.quad((-x0, y0, z0), (-x1, y1, z1), (x1, y1, z1), (x0, y0, z0))
    # Boat bay door in the stern.
    k.use('Main', SEAM); k.box(0, 1.6, -92.0, 8.6, 5.4, .5, top=(8.2, .5), shift=(0, 1.35))
    k.use('Detail', DARK)
    for x in (-4.3, 4.3): k.tube((x, 1.6, -92.4), (x * .96, 7, -91.0), .09, n=4)
    # Deck.
    zs = [*np.linspace(-90.2, -53, 7), *np.linspace(-51, 80.2, 27)]
    for z0, z1 in zip(zs[:-1], zs[1:]):
        a, b = half(z0, TOP(z0)) + .02, half(z1, TOP(z1)) + .02
        k.use('Main', NONSKID if z0 < 42 else SEAM); k.quad((-b, TOP(z1), z1), (b, TOP(z1), z1), (a, TOP(z0), z0), (-a, TOP(z0), z0))
    # Flush windows and mooring ports along the side.
    for s in (1, -1):
        for z, y, w, h in ((72, 7.6, 1.2, .9), (60, 7.7, 1.9, 1.2), (49, 7.8, 1.2, .9), (-6, 5.2, 1.6, 1.8), (-66, 6.4, 1, 1), (-79, 6.4, 1, 1)):
            k.use('Detail', BLACK); x = half(z, y); lean = (BEAM(y) - BEAM(y + h)) / 1
            k.prism([(s * (x - .4), y, z - w / 2), (s * (x + .05), y, z - w / 2), (s * (x + .05), y, z + w / 2), (s * (x - .4), y, z + w / 2)],
                    [(s * (x - .4), y + h, z - w / 2), (s * (x + .05 - lean), y + h, z - w / 2), (s * (x + .05 - lean), y + h, z + w / 2), (s * (x - .4), y + h, z + w / 2)])


# ------------------------------------------------------------------ deckhouse
D = 9.55
# Outline at three heights, starboard side from bow to stern: (x, z).
FOOT, LEDGE, ROOF = [(3.6, 27.5), (8.3, 19.5), (8.7, -51.5)], [(3.35, 24.3), (7.35, 17.0), (7.55, -45.5)], [(2.2, 14.6), (4.5, 10.8), (4.4, -26.5)]
H1, H2 = 15.4, 31.0
full = lambda o, y: [(x, y, z) for x, z in o] + [(-x, y, z) for x, z in o[::-1]]


def on_side(i, t, h, s=1):
    """A point on a face of the upper house: face i of the starboard outline, t along it, h from ledge to roof, and the way it faces."""
    a, b = (LEDGE[i], LEDGE[i + 1]) if i >= 0 else ((-LEDGE[0][0], LEDGE[0][1]), LEDGE[0])
    c, d = (ROOF[i], ROOF[i + 1]) if i >= 0 else ((-ROOF[0][0], ROOF[0][1]), ROOF[0])
    A, B, C, E = np.array((a[0], H1, a[1])), np.array((b[0], H1, b[1])), np.array((c[0], H2, c[1])), np.array((d[0], H2, d[1]))
    p = (A + (B - A) * t) * (1 - h) + (C + (E - C) * t) * h
    n = np.cross(B - A, C - A); n /= np.linalg.norm(n)
    if n[0] < 0 or (i < 0 and n[2] < 0): n = -n
    f = np.array((s, 1, 1))
    return p * f, n * f


def upright(t, h, mid):
    """The long side narrows toward the roof. Keep things square: `t` counts at height `mid`."""
    ends = lambda q: [LEDGE[j][1] + (ROOF[j][1] - LEDGE[j][1]) * q for j in (1, 2)]
    (a, b), (c, d) = ends(mid), ends(h)
    return min(1, max(0, (a + (b - a) * t - c) / (d - c)))


def plate(i, t0, t1, h0, h1, col, lift=.05, s=1, node='Detail', mat=None):
    P = [on_side(i, upright(t, h, (h0 + h1) / 2) if i == 1 else t, h, s) for t, h in ((t0, h0), (t1, h0), (t1, h1), (t0, h1))]
    k.use(node, col, mat); k.prism([p - n * .04 for p, n in P], [p + n * lift for p, n in P])


def house():
    k.use('Main', PALE)
    k.prism(full(FOOT, D - .1), full(LEDGE, H1))
    k.prism(full(LEDGE, H1), full(ROOF, H2))
    # The ledge over the bridge windows, which wrap round the front.
    lip = [(3.7, 25.0), (7.75, 17.5), (7.85, 8.0)]
    k.prism(full(lip, H1 + .05), full([(3.5, 24.4), (7.45, 17.0), (7.5, 8.0)], H1 + .45))
    def pane(a, b, n, s=1):
        for i in range(n):
            q = [np.array(a) + (np.array(b) - np.array(a)) * t for t in ((i + .1) / n, (i + .9) / n)]
            e = np.array(b) - np.array(a); o = np.array((e[2], 0, -e[0])); o = o / np.linalg.norm(o); o = o if o[2] > 0 or (abs(o[2]) < .2 and o[0] > 0) else -o
            f = [q[0] + o * .1, q[1] + o * .1, q[1] + o * .06 + (0, .95, 0), q[0] + o * .06 + (0, .95, 0)]
            f = [p * (s, 1, 1) for p in f]
            g = np.cross(f[1] - f[0], f[2] - f[0])
            k.use('Main', (.02, .028, .034), 'Glass'); k.quad(*(f if np.dot(g, o * (s, 1, 1)) > 0 else f[::-1]))
    f = lambda i, y: tuple(np.array((FOOT[i][0], D, FOOT[i][1])) + (np.array((LEDGE[i][0], H1, LEDGE[i][1])) - np.array((FOOT[i][0], D, FOOT[i][1]))) * (y - D) / (H1 - D))
    y = 14.3
    a, b, c = f(0, y), f(1, y), f(2, y)
    pane((-a[0], *a[1:]), a, 5)
    for s in (1, -1):
        pane(a, b, 6, s); pane(b, tuple(np.array(b) + (np.array(c) - np.array(b)) * .06), 3, s)
    # Flat radar arrays, sensor windows and intakes, read off photos of the ship.
    arr = (.225, .242, .25)
    plate(-1, .16, .84, .10, .22, arr, .08, node='Main'); plate(-1, .2, .5, .72, .9, arr, .07); plate(-1, .62, .84, .5, .62, BLACK, .05)
    for s in (1, -1):
        plate(0, .16, .86, .10, .17, arr, .08, s, 'Main'); plate(0, .32, .74, .62, .80, arr, .08, s, 'Main'); plate(0, .5, .74, .5, .54, (.3, .22, .1), .06, s)
        for t0, t1, h0, h1 in ((.12, .20, .50, .57), (.23, .33, .87, .93), (.47, .53, .44, .51), (.50, .55, .29, .35), (.09, .13, .06, .13)): plate(1, t0, t1, h0, h1, BLACK, .05, s)
        for t0, t1, h0, h1 in ((.04, .1, .76, .92), (.56, .74, .66, .86), (.62, .80, .18, .40)): plate(1, t0, t1, h0, h1, arr, .07, s, 'Main')
        for t, h, r in ((.30, .68, .95), (.72, .62, .8)):
            p, n = on_side(1, t, h, s)
            k.use('Main', PALE); k.box(p[0], p[1] - 3.2, p[2], .4, 2.6, 2.2, top=(2.0, 2.2), shift=(s * .5, 0)); k.tube((p[0] + s * .5, p[1] - .6, p[2]), (p[0] + s * .5, p[1] + .2, p[2]), r * .8, n=12)
            k.use('Main', (.5, .51, .5), 'Radome'); k.ball((p[0] + s * .5, p[1] + .55, p[2]), r, low=-40, n=14, rows=6)
        # Panel seams in the skin.
        for h in np.linspace(.08, .94, 12): k.use('Fine', SEAM); a, b = on_side(1, .005, h, s)[0], on_side(1, .995, h, s)[0]; k.tube(a, b, .03, n=4, caps=False)
        for t in np.linspace(.08, .92, 9): a, b = on_side(1, upright(t, .02, .5), .02, s)[0], on_side(1, upright(t, .98, .5), .98, s)[0]; k.use('Fine', SEAM); k.tube(a, b, .025, n=4, caps=False)
    # Roof: exhaust well, dome, masts.
    k.use('Main', SEAM); k.box(0, H2, -9, 7.2, .5, 31, top=(6.8, 30.6))
    k.use('Main', BLACK); k.box(0, H2 + .45, -14, 5.2, .1, 13)
    k.use('Main', DARK)
    for z in (-18, -14, -10): k.tube((0, H2 + .3, z), (0, H2 + .8, z), 1.5, n=18)
    k.use('Main', (.5, .51, .5), 'Radome'); k.ball((0, H2 + .5, -1.5), 2.0, .55, low=0, n=18, rows=5)
    k.use('Main', PALE); k.box(0, H2 + .4, 9, 1.8, 1.6, 2.0, top=(.8, .9)); k.tube((0, H2 + 2, 9), (0, H2 + 6.4, 9), .16, .07, 8); k.box(0, H2 + 4.2, 9, 3, .12, .12)
    k.pivot('Radar', (0, H2 + 2.9, 9)); k.use('Radar', DARK); k.box(0, H2 + 2.7, 9.3, 2.2, .3, .25)
    k.use('Detail', DARK)
    for x, z, h in ((-2.4, 6, 3.6), (2.4, 6, 3.6), (-2.8, -24, 4.4), (2.8, -24, 4.4)): k.tube((x, H2 + .4, z), (x, H2 + h, z), .06, .03, 4)
    # Hangar block behind, with the close-in guns on its roof.
    k.use('Main', PALE)
    k.prism([(-8.7, 8.3, -56.4), (8.7, 8.3, -56.4), (8.7, 8.3, -40), (-8.7, 8.3, -40)], [(-7.4, 16.8, -52.4), (7.4, 16.8, -52.4), (7.4, 16.8, -34), (-7.4, 16.8, -34)])
    k.use('Main', SEAM)
    for x in (-3.9, 3.9):
        q = lambda y: -56 + 3.6 * (y - D) / (16.8 - D) - .08
        k.prism([(x - 3, D, q(D)), (x + 3, D, q(D)), (x + 3, D, q(D) + .2), (x - 3, D, q(D) + .2)], [(x - 3, 15, q(15)), (x + 3, 15, q(15)), (x + 3, 15, q(15) + .2), (x - 3, 15, q(15) + .2)])
        k.use('Fine', DARK)
        for y in np.arange(D + .5, 15, .7): k.tube((x - 3, y, q(y) - .02), (x + 3, y, q(y) - .02), .03, n=3, caps=False)
        k.use('Main', SEAM)
    for i, s in enumerate((1, -1)):
        x, z = s * 4.9, -44
        k.use('Main', PALE); k.slab([(x - 1.9, z - 2.2), (x + 1.9, z - 2.2), (x + 1.9, z + 2.2), (x - 1.9, z + 2.2)], 16.7, 17.5)
        k.pivot(f'Gun_{i}', (x, 18.5, z)); k.use(f'Gun_{i}', PALE)
        k.prism([(x - 1.45, 17.5, z - 1.7), (x + 1.45, 17.5, z - 1.7), (x + 1.45, 17.5, z + 1.6), (x - 1.45, 17.5, z + 1.6)], [(x - .8, 19.6, z - 1.2), (x + .8, 19.6, z - 1.2), (x + .8, 19.6, z + .5), (x - .8, 19.6, z + .5)])
        k.use(f'Gun_{i}', DARK); k.tube((x, 18.6, z + .9), (x, 18.6, z + 3.9), .1, .07, 8); k.tube((x, 18.6, z + .8), (x, 18.6, z + 1.9), .2, n=8); k.box(x + .95, 18.8, z + .3, .4, .5, .6)


def forward():
    """Gun houses, missile hatches along both sides, capstans and rails."""
    for z, l in ((50, 21), (31.5, 18)):
        y = TOP(z)
        b, f, t0, t1 = z - l / 2, z + l / 2, z - l / 2 + .8, z - l / 2 + l * .42
        k.use('Main', PALE)
        lo = [(-2.6, b), (2.6, b), (3.5, b + 1.2), (3.5, z + l * .1), (1.7, f), (-1.7, f), (-3.5, z + l * .1), (-3.5, b + 1.2)]
        hi = [(-1.7, t0), (1.7, t0), (2.1, t0 + 1), (2.1, t1), (.9, t1 + .5), (-.9, t1 + .5), (-2.1, t1), (-2.1, t0 + 1)]
        k.prism([(a, y - .05, c) for a, c in lo], [(a, y + 4.3 if c < t1 + .2 else y + 4.1, c) for a, c in hi])
        k.use('Detail', SEAM); k.tube((0, y + 3.7, t1 + 1.6), (0, y + .8, f - .8), .16, n=5); k.box(0, y + 4.25, t0 + 3, 1.4, .3, 1.8)
        k.use('Detail', DARK); k.box(3.05, y + 1.2, b + 3.4, .7, 1.5, .9, top=(.2, .9), shift=(-.35, 0)); k.box(-3.05, y + 1.2, b + 3.4, .7, 1.5, .9, top=(.2, .9), shift=(.35, 0))
    # Vertical launch cells: modules of four hatches just inside the deck edge.
    for s in (1, -1):
        for z in (58, 53.4, 48.8, 44.2, 39.6, 35, 30.4, -60, -64.6, -69.2):
            y, x = TOP(z), s * (half(z, 9.6) - 1.75)
            k.use('Main', SEAM); k.box(x, y - .02, z, 2.1, .14, 4.1)
            k.use('Detail', GREY)
            for i in range(4): k.box(x, y + .1, z - 1.5 + i, 1.5, .1, .82)
        k.use('Fine', PALE)
        k.rail([(s * (half(z, 9.6) - .15), TOP(z), z) for z in np.linspace(78, 27, 12)], 1.0, 2.6)
        k.rail([(s * (half(z, 8.4) - .15), 8.4, z) for z in np.linspace(-58, -89.5, 7)], .9, 2.4)
        k.use('Detail', DARK)
        for z in (76, 70, 65, -86): k.tube((s * (half(z, 9) - .9), TOP(z), z), (s * (half(z, 9) - .9), TOP(z) + .5, z), .18, n=8); k.tube((s * (half(z, 9) - .9), TOP(z), z - .8), (s * (half(z, 9) - .9), TOP(z) + .5, z - .8), .18, n=8)
    k.use('Fine', PALE); k.rail([(-half(-89.5, 8.4), 8.4, -89.7), (half(-89.5, 8.4), 8.4, -89.7)], .9, 2.4)
    k.use('Detail', PALE)
    for z in (68, 73): k.tube((0, TOP(z), z), (0, TOP(z) + .8, z), .45, .35, 12)
    # Flight deck markings.
    k.use('Main', (.55, .56, .55)); y = 8.42
    line = lambda a, b, w=.28: (lambda d: k.quad(*[(p[0], y, p[1]) for p in ((a[0] - d[0], a[1] - d[1]), (a[0] + d[0], a[1] + d[1]), (b[0] + d[0], b[1] + d[1]), (b[0] - d[0], b[1] - d[1]))][::-1]))((lambda v: (v[1] * w / 2 / math.hypot(*v), -v[0] * w / 2 / math.hypot(*v)))((b[0] - a[0], b[1] - a[1])))
    line((-6.4, -87), (6.4, -87)); line((6.4, -87), (6.4, -58)); line((6.4, -58), (-6.4, -58)); line((-6.4, -58), (-6.4, -87)); line((0, -87), (0, -58)); line((-6.4, -73), (6.4, -73))
    for i in range(28): a, b = i / 28 * 2 * math.pi, (i + 1) / 28 * 2 * math.pi; line((4.2 * math.sin(a), -73 + 4.2 * math.cos(a)), (4.2 * math.sin(b), -73 + 4.2 * math.cos(b)))
    k.use('Main', DARK); k.quad((-1, y + .01, -74), (1, y + .01, -74), (1, y + .01, -72), (-1, y + .01, -72))


hull(); house(); forward()
write(sys.argv[1], shade(k.finish(3.5), 160), k.pivots, 'Destroyer')

# Corners for the painted bow number: aft and forward, bottom and top.
print('number', [[round(half(z, y) + .04, 2), y, z] for y in (3.6, 6.8) for z in (62, 73)])
