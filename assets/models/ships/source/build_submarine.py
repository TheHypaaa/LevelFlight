"""The two attack submarines. `python build_submarine.py virginia out.glb` or `yasen`.

Unlike the ships, the origin is in the middle of the hull, on its axis. z points to the bow.
"""
import math
import sys
import numpy as np
from ship_kit import Kit, shade, write

KIND = sys.argv[1]
US = KIND == 'virginia'
L, R = 118.0, 5.2
BLACK, TILE, WORN, KEEL = (.031, .035, .039), (.036, .041, .045), (.047, .052, .057), (.085, .030, .022)
STEEL, BRONZE, PALE, SEAM = (.20, .215, .225), (.34, .20, .075), (.50, .51, .50), (.014, .016, .018)
TEAM = (.05, .25, .75) if US else (.75, .07, .04)
k, rnd = Kit(), np.random.default_rng(7 if US else 11)


def radius(z):
    """Of the hull at a place along it."""
    bow, aft = (13.0, 42.0) if US else (19.0, 50.0)
    if z > L / 2 - bow:
        t = (z - (L / 2 - bow)) / bow
        return R * max(0., 1 - t ** (2.3 if US else 2.0)) ** .5
    if z < -L / 2 + aft:
        t = ((-L / 2 + aft) - z) / aft
        return R * (1 - .84 * t ** (1.9 if US else 1.7))
    return R


def raise_(z):
    """Height of the flat casing on top of the Russian boat's hull."""
    if US: return 0.
    return .95 * max(0., min(1., (54 - z) / 16)) * max(0., min(1., (z + 46) / 26))


def top(z, x=0.):
    r = radius(z)
    return math.sqrt(max(0, r * r - x * x)) + raise_(z) * (1 - min(1, abs(x) / 3.4) ** 4)


def skin(p):
    """Rubber tiles, each a little different, scraped along the waterline and red underneath."""
    x, y, z = p
    if y < -1.4: return KEEL
    i, j = int(np.searchsorted(ZS, z)), int(math.floor(math.atan2(y, abs(x)) / (2 * math.pi / 48) / 3))
    v = np.random.default_rng(abs(hash((i, j, x > 0))) % 2 ** 32).random()
    if 1.0 < y < 3.9 and v > .72: return WORN
    return TILE if v > .5 else BLACK


ZS = sorted({*np.linspace(-L / 2, L / 2 - 13, 52), *(L / 2 - 13 + 13 * np.sin(np.linspace(0, math.pi / 2, 16)))})


def hull():
    rings = []
    for z in ZS:
        r, ring = radius(z), []
        for i in range(49):
            a = i / 48 * 2 * math.pi - math.pi / 2
            x, y = r * math.cos(a), r * math.sin(a)
            if y > 0: y = max(y, top(z, x)) if abs(x) < 3.4 else y
            ring.append((x, y, z))
        rings.append(ring)
    k.use('Main'); k.loft(rings, skin, crease=50, flip=True)
    k.use('Main', SEAM); k.tube((0, 0, -L / 2), (0, 0, -L / 2 - .05), radius(-L / 2), .1, 24)
    k.use('Detail', SEAM)
    for z in np.arange(-38, 50, 11.0):  # Welds between the sections
        for i in range(32):
            a, b = (math.pi * (q / 32) for q in (i, i + 1))
            f = lambda q: (math.cos(q) * (radius(z) + .015), max(math.sin(q) * (radius(z) + .015), top(z, math.cos(q) * radius(z)) + .015), z)
            k.tube(f(a), f(b), .04, n=3, caps=False)
    # Sonar panels along the side
    k.use('Main', SEAM)
    for s in (1, -1):
        for z in ((-24, -4, 30) if US else (-22, 0, 33)):
            for h, c in ((1.55, SEAM), (1.35, BLACK)):
                e = .05 if c == SEAM else .1
                P = lambda a, zz: (s * math.cos(a) * (R + e), math.sin(a) * (R + e), zz)
                A = np.linspace(-.18 * h, .18 * h, 5); w = 5.2 if c == SEAM else 4.9
                k.use('Main', c); k.loft([[P(a, z - w) for a in A], [P(a, z + w) for a in A]], flip=s < 0)


def sail():
    z0, h, half, w = (17.5, 6.1, 6.6, 1.55) if US else (16.0, 5.4, 10.5, 2.15)
    rows, rings = 15, []
    for i in range(rows):
        t = i / (rows - 1); y = R - 1.0 + raise_(z0) + t * (h + 1.0)
        foot = max(0, 1 - t * (4.2 if US else 2.6)) ** 2
        shrink = 1 - .05 * t - (.16 * max(0, (t - .86) / .14) ** 2 if US else .45 * max(0, (t - .55) / .45) ** 2)
        front, back = half * (1 if US else 1 - .18 * t) + foot * (2.6 if US else 5.5), half * (1 if US else 1 - .28 * t) + foot * (.4 if US else 6.5)
        ring = []
        for j in range(41):
            a = j / 40 * 2 * math.pi
            c, s = math.cos(a), math.sin(a)
            zz = (front if c > 0 else back) * math.copysign(abs(c) ** (.9 if c > 0 else 1.05), c)
            xx = (w + foot * (.5 if US else 1.5)) * shrink * math.copysign(abs(s) ** (.72 if c > 0 else .95), s) * (1 if c > 0 else max(.1, 1 + c * .25))
            at = z0 + zz * (1 if US else (1 - .1 * max(0, t - .7)))
            ring.append((xx, y - foot * max(0, y - top(at, xx) + .25), at))  # Down to the hull all the way round
        rings.append(ring)
    lid = [[(p[0] * q, p[1] + (1 - q) * .22, z0 + (p[2] - z0) * q) for p in rings[-1]] for q in (1, .8, .45, .02)]
    k.use('Main'); k.loft(rings + lid[1:], lambda p: WORN if p[1] > R + h + raise_(z0) - .12 and rnd.random() > .5 else skin((9, 5, p[2] * 1.3 + p[1])), crease=40)
    # A stripe in the colour of the team
    i = rows - 5
    grow = lambda ring, e: [(p[0] * (1 + e / max(.5, w)), p[1], z0 + (p[2] - z0) * (1 + e / half)) for p in ring]
    a, b = grow(rings[i], .035), grow(rings[i], .035)
    b = [(p[0], p[1] + .5, p[2]) for p in grow(rings[i + 1], .035)]; b = [(p[0], min(p[1], a[0][1] + .42), p[2]) for p in b]
    k.use('Main', TEAM); k.loft([a, b], crease=40)
    y = R + h + raise_(z0)
    # Bridge, windows and masts
    k.use('Detail', SEAM); k.box(0, y + .05, z0 + half * .55, 1.5, .14, 1.9)
    if not US:
        for s in (1, -1):
            for q in range(3): k.box(s * (.95 + q * .1), y - 1.15, z0 + half * .62 - q * 1.15, .9, .45, .8)
    k.use('Detail', STEEL)
    for z, x, r, up in ((1.6, .35, .2, 3.3), (-.3, -.4, .26, 2.5), (-1.9, .3, .17, 4.1), (-3.4, 0, .36, 1.7)):
        k.tube((x, y, z0 + z), (x, y + up, z0 + z), r, r * .85, 10); k.ball((x, y + up, z0 + z), r * 1.35, 1, -50, 10, 5)
    k.use('Detail', SEAM); k.box(.3, y + 3.1, z0 - 1.9, 1.5, .16, .22)
    k.use('Fine', PALE); k.tube((0, y, z0 - half * .62), (0, y + 5, z0 - half * .7), .035, n=4)
    for s in (1, -1):  # Footholds up the side
        k.use('Fine', STEEL)
        for q in range(7): k.tube((s * (w + .25), R + raise_(z0) + .3 + q * .62, z0 - 2.2), (s * (w + .25), R + raise_(z0) + .3 + q * .62, z0 - 1.6), .04, n=4)
    return z0, half


def deck(z0, half):
    lid = lambda z, r, x=0, c=BLACK: (k.use('Detail', SEAM), k.tube((x, top(z, x) - .1, z), (x, top(z, x) + .035, z), r + .09, n=20), k.use('Detail', c), k.tube((x, top(z, x), z), (x, top(z, x) + .07, z), r, n=20))
    if US:  # Two big tubes of six missiles each, ahead of the sail
        for z in (37.5, 33.2): lid(z, 1.3, 0, TILE)
    else:
        for z in np.arange(-3, -21, -4.4):
            for x in (-.82, .82): lid(z, .66, x, TILE)
    for z in (44 if US else 42, -28, -36): lid(z, .48, 0, WORN)
    k.use('Detail', WORN)
    for s in (1, -1):
        for z in (47, 41, 3, -12, -34):
            x = s * 2.2; y = top(z, x); k.tube((x, y - .1, z - .3), (x, y + .25, z - .3), .12, n=8); k.tube((x, y - .1, z + .3), (x, y + .25, z + .3), .12, n=8); k.tube((x, y + .22, z - .6), (x, y + .22, z + .6), .09, n=6)
    k.use('Fine', STEEL)  # The track that sailors clip their lines to
    for a, b in ((49, z0 + half + 4), (z0 - half - 3, -40)):
        q = np.linspace(a, b, 14)
        for z, zz in zip(q[:-1], q[1:]): k.tube((.9, top(z, .9) + .05, z), (.9, top(zz, .9) + .05, zz), .05, n=4, caps=False)
    k.use('Main', PALE)  # Draught marks at the bow and stern
    for s in (1, -1):
        for z in (40, -33):
            for i in range(5):
                a = .05 + i * .16; r = radius(z) + .03; P = lambda q, e: (s * math.cos(q) * r, math.sin(q) * r, z + e)
                k.quad(*([P(a, -.18), P(a, .18), P(a + .055, .18), P(a + .055, -.18)][::s]))


def fin(root, tip, span, thick, angle, z, col=BLACK, plate=0.):
    """A plane that stands out from the hull at an angle. `root` and `tip` are front and back, along z."""
    c, s = math.cos(angle), math.sin(angle)
    r0 = radius(z) * .55
    sec = [(0, 0), (.08, .55), (.3, 1), (.6, .72), (1, .05), (.6, -.72), (.3, -1), (.08, -.55), (0, 0)]
    rings = []
    for q in np.linspace(0, 1, 7):
        f, b = root[0] + (tip[0] - root[0]) * q, root[1] + (tip[1] - root[1]) * q; d = r0 + (span - r0) * q; t = thick * (1 - .45 * q)
        rings.append([(c * d - s * t * v, s * d + c * t * v, f + (b - f) * u) for u, v in sec])
    k.use('Main', col); k.loft(rings, crease=50); end = rings[-1]
    k.solid([end[:-1]], np.mean(rings[0], 0))
    if plate: k.box(c * span, s * span - plate / 2, (tip[0] + tip[1]) / 2, .22, plate, (tip[0] - tip[1]) * 1.15)


def stern():
    z = -L / 2
    for a in (math.pi / 2, -math.pi / 2): fin((z + 15, z + 7.2), (z + 11.5, z + 7.4), 6.4 if a > 0 or US else 5.6, .42, a, z + 10)
    for a in (0, math.pi): fin((z + 16, z + 7.2), (z + 11.5, z + 7.4), 6.6, .42, a, z + 10, plate=3.0 if US else 0)
    if not US:
        k.use('Main', BLACK); y = 6.2; k.tube((0, y, z + 13), (0, y, z + 9), .55, .5, 14); k.ball((0, y, z + 13), .55, 1, -90); k.tube((0, y, z + 9), (0, y, z + 6.4), .5, .08, 14)
    for s in (1, -1):  # Bow planes, half folded in
        k.use('Detail', TILE); k.box(s * 5.6, 1.2, 38 if US else 40, 2.3, .22, 1.9, top=(2.2, 1.7))
    k.pivot('Prop', (0, 0, z - 1.2)); n = 9 if US else 7
    k.use('Prop', BRONZE); k.tube((0, 0, z), (0, 0, z - 2.2), .85, .55, 20); k.ball((0, 0, z - 2.2), .55, 1, -90)
    for i in range(n):
        a = i / n * 2 * math.pi; rows = []
        for q in np.linspace(0, 1, 9):
            r = .7 + q * (1.75 if US else 2.3); b = a + .75 * q ** 1.6; w = .28 + .5 * math.sin(math.pi * min(1, q * .9 + .12)); tw = .95 - .5 * q
            f = np.array((math.cos(b), math.sin(b), 0)); t = np.array((-math.sin(b), math.cos(b), 0)); e = t * math.cos(tw) + np.array((0, 0, 1)) * math.sin(tw)
            rows.append([tuple(f * r + e * w * u + np.array((0, 0, z - 1.2)) + np.cross(f, e) * .05 * v) for u, v in ((-1, 0), (0, 1), (1, 0), (0, -1), (-1, 0))])
        k.loft(rows, crease=70)
    if US:  # A ring round the pump
        prof = [(1.2, 2.75), (.6, 2.95), (-1.2, 2.85), (-3.2, 2.45), (-3.2, 2.33), (-1.2, 2.62), (.8, 2.65), (1.2, 2.75)]
        rings = [[(math.cos(a) * r, math.sin(a) * r, z + q) for a in np.linspace(0, 2 * math.pi, 41)] for q, r in prof]
        k.use('Main', BLACK); k.loft(rings, crease=40)
        for i in range(8): a = i / 8 * 2 * math.pi; k.tube((math.cos(a) * .8, math.sin(a) * .8, z + .5), (math.cos(a) * 2.7, math.sin(a) * 2.7, z + .5), .1, n=6)


hull(); deck(*sail()); stern()
write(sys.argv[2], shade(k.finish(4), 96), k.pivots, 'Submarine')
