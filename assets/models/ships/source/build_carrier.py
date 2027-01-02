"""Gerald R. Ford class carrier. Usage: python build_carrier.py out.glb

The flight deck surface itself is drawn by the game from DECK_OUTLINE in shared/src/deck.ts, so that wheels and picture
always agree. OUTLINE below must match it. Everything else is here.
"""
import math
import sys
import numpy as np
from ship_kit import BLACK, BOOT, DARK, DECK, HULL, LIGHT, RED, WHITE, YELLOW, Kit, shade, write

OUTLINE = [(-164, -14.6, 20.5), (-161.2, -17.6, 20.5), (-161, -17.8, 34.5), (-137.2, -18, 34.5), (-136, -32.5, 34.5), (-130, -38.2, 34.5), (-63, -38.6, 34.5), (-56, -35, 34.5), (14, -35, 34.5), (31, -40.2, 34.5),
           (56, -40.2, 34.5), (71, -29, 34.5), (85.4, -18.8, 21.4), (90, -18.6, 17.8), (110, -18, 17.2), (165.6, -12.8, 12)]
Y, UNDER = 20.0, 15.6
Z = np.array([o[0] for o in OUTLINE])
PORT, STBD = np.array([o[1] for o in OUTLINE]), np.array([o[2] for o in OUTLINE])
LIFTS = [(1, 0, 25), (1, -75, -49), (-1, -117, -93)]
edge = lambda z, s: float(np.interp(z, Z, STBD if s > 0 else -PORT))
k = Kit()


# ------------------------------------------------------------------ hull
def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


LEVELS = [-11, -9.6, -7, -3, 0, .35, 1.3, 4, 7, 10, 12.6, 14.4, UNDER]
STEM = lambda y: float(np.interp(y, [-11, -5, 0, 5, 10, 14, UNDER], [134, 143, 147, 150, 154.5, 160.5, 163.5]))
STERN = lambda y: float(np.interp(y, [-11, -6, 0, 5, UNDER], [-118, -142, -153, -157, -158]))
BEAM = lambda y: float(np.interp(y, [-11, -9.6, -7, -3, 0, UNDER], [13, 17.5, 20, 20.5, 20.5, 20.5]))


def half(z, y):
    """Half the width of the hull at a station and height."""
    a, b = STERN(y), STEM(y)
    u = np.clip((b - z) / (118 - 18 * smooth(0, UNDER, y)), 0, 1)
    fine = 1 - (1 - u) ** 2.0
    full = 1 - (1 - u) ** 5.0
    bow = fine + (full - fine) * smooth(1, UNDER, y) ** 1.2
    aft = .80 + .20 * smooth(a, a + 46, z) if y > -1 else .35 + .65 * smooth(a, a + 60, z)
    return BEAM(y) * bow * aft


def hull():
    k.use('Main', HULL)
    ts = np.unique(np.concatenate([np.linspace(0, .12, 7), np.linspace(.12, .6, 14), np.linspace(.6, .9, 16), np.linspace(.9, 1, 14)]))
    paint = lambda p: BOOT if p[1] < .2 else BLACK if p[1] < 1.3 else HULL
    for s in (1, -1):
        rings = []
        for t in ts:
            r = []
            for y in LEVELS:
                z = STERN(y) + t * (STEM(y) - STERN(y))
                r.append((s * half(z, y), y, z))
            r.insert(0, (0, -11, r[0][2]))
            rings.append(r)
        k.loft(rings, paint, flip=s > 0)
    # Transom, with the openings of the fantail.
    r = [(half(STERN(y), y), y, STERN(y)) for y in LEVELS]
    for (x0, y0, z0), (x1, y1, z1) in zip(r[:-1], r[1:]):
        k.col = paint((0, (y0 + y1) / 2, 0))
        k.quad((-x0, y0, z0), (-x1, y1, z1), (x1, y1, z1), (x0, y0, z0))
    k.use('Main', BLACK)
    for x, w in ((-9.5, 8), (0, 9), (9.5, 8)): k.box(x, 9.4, -157.75, w, 4.6, .7)
    k.use('Main', LIGHT)
    k.box(0, 8.4, -159.2, 27, .4, 3.4)
    k.use('Detail', LIGHT)
    k.rail([(-13.3, 8.8, -157.8), (-13.3, 8.8, -160.8), (13.3, 8.8, -160.8), (13.3, 8.8, -157.8)])
    for x in (-13.3, -4.8, 4.8, 13.3): k.box(x, 8.8, -158.2, .5, 5.3, .6)
    k.use('Detail', BLACK)
    for x in np.arange(-12, 13, 2.4): k.box(x, 14.5, -158, 1.3, .8, .3)
    # Bilge strakes, anchors, hawse pipes.
    for s in (1, -1):
        k.use('Detail', DARK)
        x, z = half(150, 11.5), 150
        k.tube((s * (x - .5), 11.5, z), (s * (x + .5), 11.3, z + .4), 1.0, n=12)
        k.box(s * (x + .55), 8.4, z + .3, .5, 2.8, .7); k.box(s * (x + .55), 8.2, z + .3, .6, .7, 3.0)


# ------------------------------------------------------------------ gallery deck, flares under it, lifts
def slab():
    zs = sorted({*Z, *[z for _, a, b in LIFTS for z in (a, b)], *np.arange(-160, 165, 8.)})
    zs = [z for i, z in enumerate(zs) if i == 0 or z - zs[i - 1] > .15 or z in Z]
    lift = lambda s, z: any(q == s and a < z < b for q, a, b in LIFTS)
    k.use('Main', HULL)
    for z0, z1 in zip(zs[:-1], zs[1:]):
        m = (z0 + z1) / 2
        x = {}
        for s in (1, -1):
            a, b = (20.4, 20.4) if lift(s, m) else (edge(z0, s), edge(z1, s))
            x[s] = (a, b)
            # A thin bright lip along the deck edge, then the side of the gallery deck.
            k.use('Main', LIGHT); f = [(s * a, Y - .5, z0), (s * b, Y - .5, z1), (s * b, Y - .02, z1), (s * a, Y - .02, z0)]
            k.quad(*(f if s < 0 else f[::-1]))
            i = .25
            k.use('Main', HULL); f = [(s * (a - i * 3), UNDER, z0), (s * (b - i * 3), UNDER, z1), (s * (b - i), Y - .5, z1), (s * (a - i), Y - .5, z0)]
            k.quad(*(f if s < 0 else f[::-1]))
        # A floor over the hull, seen from above wherever the hull is wider than the gallery deck.
        if z0 > -157.9: a, b = half(z0, UNDER), half(z1, UNDER); k.quad((-a, UNDER - .02, z0), (-b, UNDER - .02, z1), (b, UNDER - .02, z1), (a, UNDER - .02, z0))
        k.quad((-x[-1][0] + .7, UNDER, z0), (x[1][0] - .7, UNDER, z0), (x[1][1] - .7, UNDER, z1), (-x[-1][1] + .7, UNDER, z1))
    for z, d in ((Z[0], -1), (Z[-1], 1)):
        a, b = -edge(z, -1), edge(z, 1)
        f = [(a, UNDER + 1, z), (b, UNDER + 1, z), (b, Y - .02, z), (a, Y - .02, z)]
        k.quad(*(f if d > 0 else f[::-1]))
        f = [(a, UNDER, z - d * 2), (b, UNDER, z - d * 2), (b, UNDER + 1, z), (a, UNDER + 1, z)]
        k.quad(*(f if d > 0 else f[::-1]))
    # The step where the port quarter and starboard quarter widen.
    for z, a, b, s, d in ((-161.1, 20.5, 34.5, 1, -1), (-136.6, 18, 32.5, -1, -1)):
        f = [(s * a, UNDER, z), (s * b, UNDER, z), (s * b, Y - .02, z), (s * a, Y - .02, z)]
        k.quad(*(f if s * d > 0 else f[::-1]))
    for s, a, b in LIFTS:
        for z, d in ((a, 1), (b, -1)):
            e = edge(z, s)
            f = [(s * 20.4, UNDER, z), (s * e, UNDER, z), (s * e, Y - .02, z), (s * 20.4, Y - .02, z)]
            k.quad(*(f if s * d > 0 else f[::-1]))
        c, w = (a + b) / 2, b - a
        # The platform, its girders, guide rails, and the hangar door behind.
        k.use('Main', HULL); k.box(s * 27.4, Y - 1.5, c, 14.1, 1.46, w - .5)
        k.use('Detail', LIGHT)
        for i in range(6): k.box(s * 27.2, Y - 2.6, a + 2 + i * (w - 4) / 5, 13, 1.2, .35, top=(13.6, .35))
        for x in (22, 27, 32.6): k.box(s * x, Y - 2.3, c, .35, .85, w - 2)
        h = half(c, 11)
        k.use('Main', LIGHT); k.box(s * h, 6.6, c, 1.2, 9.2, w - .4)
        k.use('Main', BLACK); k.box(s * (h + .55), 7.7, c, .4, 7.2, w - 2.6)
        k.use('Main', DECK); k.box(s * (h + 1.4), 7.1, c, 2.6, .5, w)
        k.use('Detail', DARK)
        for z in (a + 1.6, b - 1.6): k.box(s * (h + 1.0), 7.6, z, .7, 12, .7)
        # Lights and an aircraft-sized shape or two inside the hangar.
        k.use('Detail', (.10, .10, .095))
        for i in range(4): k.box(s * (h + .72), 8.0, a + 4 + i * (w - 8) / 3, .12, 1.6 + (i % 2) * 1.3, 2.6)


def flares():
    """The curved undersides that carry the overhanging deck."""
    k.use('Main', HULL)
    spans = {1: [(-157.4, -75), (-49, 0), (25, 100)], -1: [(-136.4, -117), (-93, 100)]}
    for s, lst in spans.items():
        for a, b in lst:
            zs = np.unique(np.concatenate([np.linspace(a, b, max(3, int((b - a) / 5))), [z for z in Z if a < z < b]]))
            rings = []
            for z in zs:
                h, e = half(z, UNDER), max(edge(z, s) - .75, half(z, UNDER) + .02)
                over = e - h
                y0 = UNDER - min(11.4, .1 + .72 * over)
                hy = half(z, y0) - .05
                pts = []
                for t in np.linspace(0, 1, 7):
                    pts.append((s * (hy + (e - hy) * t), y0 + (UNDER - y0) * t ** (1.25 if s > 0 else 1.1), z))
                rings.append(pts)
            k.loft(rings, crease=40, flip=s > 0)
            for r, d in ((rings[0], -1), (rings[-1], 1)):
                top = (r[0][0], UNDER, r[0][2])
                for p, q in zip(r[:-1], r[1:]):
                    f = [top, p, q]
                    n = np.cross(np.subtract(p, top), np.subtract(q, top))
                    k.tris([f if n[2] * d > 0 else f[::-1]])
    # Sponson boxes and vents set into them.
    k.use('Detail', BLACK)
    for s, z, y in ((-1, -20, 9), (-1, 5, 9.6), (-1, -70, 8.6), (1, -125, 11.2), (1, -30, 11.4), (1, 45, 11.4)):
        e, h = edge(z, s), half(z, UNDER)
        t = .5
        k.box(s * (h + (e - h) * t * .9), y, z, 1.6, 1.6, 5.5)


# ------------------------------------------------------------------ around the deck edge
def walkway(s, a, b, down=1.9, out=1.35):
    zs = np.unique(np.concatenate([[a, b], [z for z in Z if a < z < b]]))
    pts = [np.array((s * edge(z, s), Y - down, z)) for z in zs]
    k.use('Detail', DARK)
    for p, q in zip(pts[:-1], pts[1:]):
        d = q - p
        n = np.array((s * abs(d[2]), 0, -s * d[0] * np.sign(d[2]))) / max(1e-6, np.hypot(d[0], d[2])) * out
        lo, up = np.array((0, .14, 0)), np.array((0, 0, 0))
        k.solid([[p - lo, q - lo, q + n - lo, p + n - lo], [p, q, q + n, p + n], [p + n - lo, q + n - lo, q + n, p + n], [p - lo, p + n - lo, p + n, p], [q - lo, q + n - lo, q + n, q]])
        k.use('Fine', LIGHT); k.rail([p + n * .97, q + n * .97], 1.1, 2.6)
        k.use('Detail', DARK)
        l = np.linalg.norm(d)
        for i in range(int(l / 5)):
            c = p + d * (i + .5) / int(l / 5)
            k.tube(c + n * .95 - lo, c - np.array((0, 1.7, 0)), .07, n=4, caps=False)


def rafts(s, z, n):
    """A rack of white life raft canisters hung outside the walkway."""
    e = edge(z, s) + 1.75
    for i in range(n):
        for j in (0, 1):
            zz = z + i * 1.75
            k.use('Detail', WHITE); k.tube((s * e, 17.0 + j * .8, zz - .72), (s * e, 17.0 + j * .8, zz + .72), .34, n=8)
    k.use('Detail', DARK); k.box(s * (e - .1), 16.5, z + (n - 1) * .875, .9, .12, n * 1.75)


def whip(s, z, l=10.5, tilt=1.15, y=18.3):
    e = edge(z, s) + 1.4
    k.use('Detail', LIGHT)
    k.tube((s * e, y - .4, z), (s * e, y + .9, z), .22, n=6)
    k.tube((s * e, y + .8, z), (s * (e + math.sin(tilt) * l), y + .8 + math.cos(tilt) * l, z), .07, .025, n=4)


def sponson(x, y, z, w, l, h=3.2):
    """A small platform standing out from the side, faired back into the hull."""
    s = 1 if x > 0 else -1
    k.use('Main', HULL)
    k.box(x, y - .35, z, w, .35, l)
    k.prism([(x - s * w / 2, y - h, z - l * .28), (x - s * w / 2 + s * .4, y - h, z - l * .28), (x - s * w / 2 + s * .4, y - h, z + l * .28), (x - s * w / 2, y - h, z + l * .28)],
            [(x - s * w / 2, y - .35, z - l / 2), (x + s * w / 2, y - .35, z - l / 2), (x + s * w / 2, y - .35, z + l / 2), (x - s * w / 2, y - .35, z + l / 2)])
    k.use('Fine', LIGHT)
    k.rail([(x - s * w / 2, y, z - l / 2), (x + s * w / 2, y, z - l / 2), (x + s * w / 2, y, z + l / 2), (x - s * w / 2, y, z + l / 2)])


def phalanx(i, x, y, z):
    """The mount turns as Gun_i about its own middle; at rest it points at the bow."""
    k.use('Main', LIGHT); k.tube((x, y, z), (x, y + .7, z), 1.25, 1.15, 16)
    n = f'Gun_{i}'
    k.pivot(n, (x, y + 2.3, z))
    k.use(n, LIGHT); k.box(x, y + .75, z, 1.9, .5, 1.9)
    for q in (-.85, .85): k.box(x + q, y + 1.2, z, .3, 2.0, 1.1, top=(.3, .7))
    k.box(x, y + 1.5, z + .1, 1.2, 1.3, 2.2)
    k.use(n, WHITE, 'Radome'); k.tube((x, y + 2.8, z - .2), (x, y + 4.1, z - .2), .62, n=16); k.ball((x, y + 4.1, z - .2), .62, low=0, n=16, rows=5)
    k.use(n, DARK); k.tube((x, y + 2.15, z + 1.1), (x, y + 2.15, z + 2.9), .2, .17, 8)


def launcher(x, y, z, yaw, cells=(4, 2), lean=.25):
    """Box launcher on a pedestal."""
    k.use('Main', LIGHT); k.tube((x, y, z), (x, y + 1.0, z), 1.0, n=12)
    c, s = math.cos(yaw), math.sin(yaw)
    f = np.array((s * math.cos(lean), math.sin(lean), c * math.cos(lean))); r = np.array((c, 0, -s)); u = np.cross(f, r)
    m = np.array((x, y + 2.1, z)); w, h, l = cells[0] * .52, cells[1] * .62, 3.4
    P = lambda a, b, d: tuple(m + r * a * w / 2 + u * b * h / 2 + f * d * l / 2)
    k.prism([P(-1, -1, -1), P(1, -1, -1), P(1, 1, -1), P(-1, 1, -1)], [P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)])
    k.use('Detail', DARK)
    for i in range(cells[0]):
        for j in range(cells[1]):
            q = m + r * (i - (cells[0] - 1) / 2) * .52 + u * (j - (cells[1] - 1) / 2) * .62 + f * l / 2
            k.tube(q - f * .02, q + f * .05, .2, n=8)


def deck_edge():
    for s, a, b in ((1, -160, -76), (1, -48, -1), (1, 26, 71), (1, 91, 158), (-1, -129, -118), (-1, -92, 55.5), (-1, 90, 158)): walkway(s, a, b)
    for s, z, n in ((1, -158, 5), (1, -140, 6), (1, -100, 7), (1, -44, 6), (1, -30, 6), (1, 30, 5), (1, 52, 5), (1, 116, 5), (1, 140, 5), (-1, -128, 5), (-1, -88, 6), (-1, -48, 5), (-1, 0, 6), (-1, 36, 5), (-1, 112, 5), (-1, 140, 5)): rafts(s, z, n)
    for s, z in ((1, -146), (1, -118), (1, -20), (1, 60), (1, 128), (-1, -122), (-1, -82), (-1, -52), (-1, 10), (-1, 26), (-1, 104), (-1, 132)): whip(s, z)
    # Sponsons and weapons, laid out as on the real ship.
    sponson(23, 16.2, 99, 11, 17, 5); phalanx(0, 24.5, 16.2, 101); launcher(23, 16.2, 94, 1.2, (7, 3), .2)
    sponson(-25.2, 15.2, -150, 15.4, 22, 9); phalanx(1, -28, 15.2, -153); launcher(-26.5, 15.2, -143.5, -1.7, (4, 2))
    sponson(39.2, 17.0, -110, 8.5, 10, 6); phalanx(2, 40, 17.0, -110)
    sponson(-23, 16.4, 101, 8, 11, 4); launcher(-24, 16.4, 101, -1.3, (4, 2))
    sponson(-42.2, 17.2, -28, 6, 13, 6)
    k.use('Main', LIGHT); k.box(-22.5, 15.2, -141.5, 5, 3.6, 5); k.box(-20, 15.2, -157, 3, 2.4, 5)
    # Rounded ramp at the stern and the bow's catch net.
    k.use('Main', DECK)
    a, b = -14.6, 20.5
    prev = None
    for t in np.linspace(0, math.pi / 2, 7):
        p = (Y - 1.8 + 1.8 * math.cos(t) - .02, -164 - 1.8 * math.sin(t))
        if prev: k.quad((a, *prev), (b, *prev), (b, *p), (a, *p))
        prev = p
    k.use('Fine', LIGHT); k.rail([(-12.8, Y - 1.2, 166.4), (12, Y - 1.2, 166.4)], 1.0, 1.5)
    k.use('Detail', DARK); k.box(-.4, Y - 1.4, 166.1, 25, .16, 1.4)
    # Small lights set in the deck edge.
    # Pipes and lockers along the gallery side.
    r = np.random.default_rng(4)
    k.use('Detail', LIGHT)
    for s in (1, -1):
        for z in np.arange(-128, 155, 6.5):
            if any(q == s and a - 2 < z < b + 2 for q, a, b in LIFTS) or 71 < z < 91: continue
            k.box(s * (edge(z, s) - .05), 16.4 + r.random() * .5, z + r.random() * 2, .8, .9 + r.random() * .9, 1 + r.random() * 2.4)


# ------------------------------------------------------------------ island
# The height of the tower's ground floor, which can be walked into. Its walls match `TOWER` in shared/src/deckwalk.ts.
ROOM = 3.1


def ground_floor():
    """Guard room at the front and the computer room behind it, round the middle of the tower."""
    wall, pale, frame, trim = LIGHT, (.34, .37, .37), (.05, .055, .06), (.5, .36, .06)
    def side(x, z, w, l, y0=0, y1=ROOM, col=wall, node='Main'): k.use(node, col); k.box(x, y0, z, w, y1 - y0, l)
    side(0, -8, 12.6, 3)  # Solid part behind
    side(-6.15, .25, .3, 13.5); side(-6.15, 10.75, .3, 3.5); side(6.15, 3, .3, 19); side(-2.4, 12.35, 7.8, .3); side(4.9, 12.35, 2.8, .3)
    side(-6.15, 8, .3, 2, 2.3); side(2.5, 12.35, 2, .3, 2.3)  # Over the doors
    for s in (-1, 1): side(s * 3.55, 5, 4.9, .24, col=pale)
    side(0, 5, 2.2, .24, 2.25, col=pale)
    k.use('Main', (.06, .075, .08)); k.box(0, .012, 3, 12, .02, 18.6)
    for z in np.arange(-5.6, 12, 1.2): k.use('Detail', (.045, .055, .06)); k.box(0, .03, z, 12, .006, .05)
    # Paint inside: a dark band along the foot of the walls and pale above it.
    for x, z, w, l in ((-5.985, .25, .03, 13.5), (-5.985, 10.6, .03, 3.2), (5.985, 2.85, .03, 18.7)): side(x, z, w, l, .02, ROOM, pale, 'Detail'); side(x * .996, z, w, l, .02, .95, (.1, .15, .17), 'Detail')
    side(0, -6.485, 12, .03, .02, ROOM, pale, 'Detail'); side(0, -6.46, 12, .03, .02, .95, (.1, .15, .17), 'Detail')
    side(-2.4, 12.185, 7.2, .03, .02, ROOM, pale, 'Detail'); side(4.75, 12.185, 2.5, .03, .02, ROOM, pale, 'Detail')
    for s in (-1, 1):
        for d in (-1, 1): side(s * 3.55, 5 + d * .13, 4.9, .02, .02, .95, (.1, .15, .17), 'Detail')
    # Frames of the doorways, and heavy doors standing open.
    def doorway(x, z, across, h=2.3, t=.42):  # `across` is 1 for a door in a wall that runs along x
        k.use('Main', frame)
        for s in (-1, 1): k.box(x + (s * 1.06 if across else 0), 0, z + (0 if across else s * 1.06), .14 if across else t, h + .12, t if across else .14)
        k.box(x, h, z, 2.26 if across else t, .14, t if across else 2.26); k.use('Detail', trim); k.box(x, .03, z, 1.98 if across else t, .012, t if across else 1.98)
    doorway(-6.15, 8, 0); doorway(2.5, 12.35, 1); doorway(0, 5, 1, 2.25, .34)
    k.use('Main', DARK); k.box(-7.25, .12, 9.22, 1.9, 2.15, .12); k.box(1.28, .12, 13.5, .12, 2.15, 1.9)
    k.use('Detail', frame)
    for y in (.45, 1.1, 1.75): k.box(-7.25, y, 9.14, 1.7, .05, .06); k.box(1.36, y, 13.5, .06, .05, 1.7)
    k.tube((-7.9, 1.2, 9.1), (-7.5, 1.2, 9.1), .025, n=5); k.tube((1.4, 1.2, 14.1), (1.4, 1.2, 13.7), .025, n=5)
    # Ceiling: beams, pipes, cable trays and lamps.
    k.use('Main', (.2, .22, .22))
    for z in (-4.5, -1.5, 1.5, 7, 9.5): k.box(0, ROOM - .2, z, 12, .2, .12)
    k.use('Detail', (.3, .32, .31)); k.tube((-5.6, 2.78, -6.4), (-5.6, 2.78, 12.1), .08, n=8); k.tube((-5.35, 2.82, -6.4), (-5.35, 2.82, 12.1), .05, n=7); k.tube((5.55, 2.75, -6.4), (5.55, 2.75, 12.1), .11, n=8)
    k.use('Detail', (.5, .12, .08)); k.tube((5.25, 2.82, -6.4), (5.25, 2.82, 12.1), .04, n=7)
    k.use('Detail', DARK); k.box(3.4, 2.72, -.8, .5, .05, 11.2); k.box(3.4, 2.72, 8.6, .5, .05, 7)
    for x, z in ((-2.2, -3), (2.2, -3), (-2.2, 2.6), (2.2, 2.6), (0, 8.3), (-4.2, 8.3), (4.2, 8.3)): k.use('Detail', frame); k.box(x, 2.78, z, .34, .12, 1.5); k.use('Detail', (1, 1, 1), 'Lamp'); k.box(x, 2.7, z, .2, .075, 1.3)
    def lit(x, y, z, w, h, col, face, tilt=0):  # A lit panel: `face` is the way it looks, as x or z
        k.use('Detail', col, 'Lamp'); k.box(x, y, z, .012 if face == 'x' else w, h, w if face == 'x' else .012)
    teal, amber, green = (.05, .42, .5), (.8, .36, .04), (.06, .5, .16)
    def desk(x, z, w, l, along):  # Consoles with their screens toward the chairs
        k.use('Main', (.16, .18, .19)); k.box(x, 0, z, w, .74, l); k.use('Detail', frame); k.box(x, .74, z, w + .06, .04, l + .06)
        n = 3
        for i in range(n):
            q = ((i + .5) / n - .5) * (w if along else l)
            k.use('Detail', frame); k.box(x + (q if along else .08), .78, z + (.12 if along else q), (.84 if along else .07), .37, (.07 if along else .84))
            lit(x + (q if along else .04), .81, z + (.08 if along else q), .76, .31, (teal, amber, green)[(i + int(abs(x))) % 3], 'z' if along else 'x')
            k.use('Detail', (.22, .23, .23)); k.box(x + (q if along else -.26), .78, z + (-.24 if along else q), .5 if along else .18, .025, .18 if along else .5)
    desk(-3.1, .3, 3, .9, True); desk(3.1, .3, 3, .9, True); desk(4.6, 9.2, .9, 3, False)
    for x, z in ((-3.9, -.75), (-2.4, -.9), (2.3, -.8), (4, -.7)):  # Stools
        k.use('Detail', frame); k.tube((x, .02, z), (x, .5, z), .035, n=6); k.tube((x, .02, z), (x, .05, z), .22, n=10); k.use('Detail', (.05, .09, .12)); k.tube((x, .48, z), (x, .56, z), .19, n=12)
    for s in (-1, 1):  # Cabinets along the walls
        for i in range(4):
            z = -4.4 + (i - 1.5) * .85; k.use('Main', (.2, .22, .23)); k.box(s * 5.3, .02, z, 1, 2.08, .82); k.use('Detail', frame); k.box(s * 4.795, .12, z, .02, 1.88, .72)
            for y in np.arange(.3, 1.9, .2): k.use('Detail', (.13, .14, .15)); k.box(s * 4.78, y, z, .02, .13, .62)
            for q in range(5): lit(s * 4.766, .36 + q * .4, z - .22 + .08 * ((i * 3 + q * 2) % 5), .03, .02, (green, amber, green, teal)[(i + q) % 4], 'x')
    # Guard room: bench, lockers, notice board, fire extinguisher.
    k.use('Detail', (.3, .22, .12)); k.box(-5.5, .42, 2.6 + 3.9, .45, .05, 1.1); k.use('Detail', frame); [k.box(-5.5, .02, 6.5 + q, .4, .4, .05) for q in (-.45, .45)]
    k.use('Detail', (.35, .33, .27)); k.box(-3.4, 1.2, 5.14, 1.6, .9, .02); r = np.random.default_rng(8)
    for i in range(9): k.use('Detail', [(.7, .7, .66), (.55, .6, .65), (.7, .62, .3)][i % 3]); k.box(-4 + .3 * (i % 5) + r.uniform(-.04, .04), 1.28 + .4 * (i // 5), 5.155, .2, .28, .006)
    lit(3.4, 1.15, 5.15, 1.5, .85, teal, 'z'); k.use('Detail', frame); k.box(3.4, 1.1, 5.13, 1.6, .95, .02)
    k.use('Detail', (.5, .03, .02)); k.tube((1.5, .35, 5.24), (1.5, .85, 5.24), .085, n=10); k.use('Detail', frame); k.tube((1.5, .85, 5.24), (1.5, .95, 5.24), .03, n=6)
    # Signs over the doors outside.
    for x, z, w, l in ((-6.33, 8, .02, .7), (2.5, 12.53, .7, .02)): k.use('Detail', (.9, .55, .12), 'Lamp'); k.box(x, 2.5, z, w, .16, l)


def island():
    cx, cz = 23.5, -90.5
    k.offset = np.array((cx, Y, cz))
    W = 'Main'
    oct_ = lambda w, l, c: [(-w / 2, -l / 2 + c), (-w / 2, l / 2 - c), (-w / 2 + c, l / 2), (w / 2 - c, l / 2), (w / 2, l / 2 - c), (w / 2, -l / 2 + c), (w / 2 - c, -l / 2), (-w / 2 + c, -l / 2)]

    def level(x, z, w, l, c, y0, y1, w2=None, l2=None, col=LIGHT, node='Main', mat=None, dz=0, dx=0):
        a, b = oct_(w, l, c), oct_(w2 or w, l2 or l, c)
        k.use(node, col, mat)
        k.prism([(x + p, y0, z + q) for p, q in a], [(x + dx + p, y1, z + dz + q) for p, q in b])

    def gallery(x, z, w, l, c, y, rail=True):
        """A walkway all the way round."""
        level(x, z, w, l, c, y - .25, y, col=HULL)
        if rail:
            o = oct_(w - .15, l - .15, c)
            k.use('Fine', LIGHT); k.rail([(x + p, y, z + q) for p, q in o + o[:1]], 1.1, 1.8)

    def windows(x, z, w, l, c, y0, y1, w2, l2, gap=.16, pane=1.5, skip=()):
        """A band of raked panes with frames between them."""
        a, b = oct_(w, l, c), oct_(w2, l2, c)
        level(x, z, w - .16, l - .16, c, y0 - .05, y1 + .05, w2 - .16, l2 - .16, col=DARK)
        for i in range(8):
            if i in skip: continue
            j = (i + 1) % 8
            A, B, C, D = [np.array((x + p[0], yy, z + p[1])) for p, yy in ((a[i], y0), (a[j], y0), (b[j], y1), (b[i], y1))]
            n = max(1, int(np.linalg.norm(B - A) / pane))
            for q in range(n):
                t0, t1 = (q + gap / 2) / n, (q + 1 - gap / 2) / n
                k.use('Main', (.02, .03, .036), 'Glass')
                nrm = np.cross(D - A, B - A); nrm = nrm / np.linalg.norm(nrm) * .06
                f = [A + (B - A) * t0, A + (B - A) * t1, D + (C - D) * t1, D + (C - D) * t0]
                if np.dot(nrm, (A + B) / 2 - np.array((x, y0, z))) < 0: nrm = -nrm
                f = [p + nrm for p in f]
                g = np.cross(f[1] - f[0], f[2] - f[0])
                k.quad(*(f if np.dot(g, nrm) > 0 else f[::-1]))

    # Base: a tall plain block, with a lower part behind it.
    level(0, 1.5, 12.6, 22, 1.2, ROOM, 13.4)
    ground_floor()
    level(.6, -11.2, 11.4, 9, .8, 0, 9.2)
    level(.6, -11.4, 9.6, 7.4, .8, 9.2, 12.2, 8.4, 6.2, dz=.4)
    # Narrow walkways stacked up the sides, as on the real one.
    for y in (4.2, 7.3, 10.4):
        for s in (-1, 1):
            k.use('Main', HULL); k.box(s * 7.2, y - .2, .5, 2.0, .2, 17 - (y - 4) * .5)
            k.use('Main', LIGHT); k.box(s * 8.05, y, .5, .14, 1.0, 17 - (y - 4) * .5)
            k.use('Detail', DARK)
            for z in (-6, 0, 6): k.box(s * 6.4, y, z, .16, 2.1, 1.0)
            for z in (-7, -3, 1, 5, 8): k.tube((s * 8.0, y - .2, z), (s * 6.4, y - 1.6, z), .09, n=4, caps=False)
    k.use('Detail', DARK)
    for s in (-1, 1):
        for z in (-9.5, -4, 3) + ((8,) if s > 0 else ()): k.box(s * 6.33, .3, z, .12, 2.2, 1.1)
    for z in (-14.6, -8.5): k.box(-5.15, .3, z, .12, 2.3, 1.3)
    # Flag bridge and navigation bridge, each wider than the block and with raked windows.
    gallery(0, 1.8, 18.6, 25.4, 3.2, 13.6)
    windows(0, 2.0, 13.8, 22.6, 2.2, 14.6, 16.1, 14.5, 23.3, skip=(6,))
    level(0, 2.0, 13.8, 22.6, 2.2, 13.6, 14.55)
    level(0, 2.0, 14.6, 23.4, 2.2, 16.15, 17.0)
    gallery(0, 1.8, 17.2, 24.2, 3.0, 17.1)
    level(0, 1.6, 12.4, 20.6, 2.2, 17.1, 18.1)
    windows(0, 1.6, 12.4, 20.6, 2.2, 18.1, 19.6, 13.0, 21.2, skip=(6,))
    level(0, 1.6, 13.2, 21.4, 2.2, 19.65, 20.4)
    # Radar house: faceted, leaning in, with flat arrays on three faces.
    a0, a1 = [(-5.9, -8.2), (-5.9, 5.6), (-2.6, 9.6), (2.6, 9.6), (5.9, 5.6), (5.9, -8.2), (3.6, -10.2), (-3.6, -10.2)], [(-4.1, -6.4), (-4.1, 3.4), (-1.9, 6.4), (1.9, 6.4), (4.1, 3.4), (4.1, -6.4), (2.6, -7.8), (-2.6, -7.8)]
    k.use('Main', LIGHT); k.prism([(p, 20.4, q) for p, q in a0], [(p, 26.4, q) for p, q in a1])

    def panel(i, t0, t1, h0, h1, col, lift=.1, node='Main'):
        j = (i + 1) % 8
        A, B, C, D = [np.array((p[0], yy, p[1])) for p, yy in ((a0[i], 20.4), (a0[j], 20.4), (a1[j], 26.4), (a1[i], 26.4))]
        P = lambda t, h: (A + (B - A) * t) * (1 - h) + (D + (C - D) * t) * h
        n = np.cross(B - A, D - A); n = n / np.linalg.norm(n)
        if np.dot(n, (A + B) / 2 - np.array((0, 20.4, -.5))) < 0: n = -n
        lo = [P(t0, h0), P(t1, h0), P(t1, h1), P(t0, h1)]
        k.use(node, col); k.prism([p - n * .05 for p in lo], [p + n * lift for p in lo])

    for i in (1, 3): panel(i, .08, .92, .12, .56, DARK, .22); panel(i, .13, .87, .16, .52, (.17, .185, .195), .3); panel(i, .22, .78, .64, .92, (.17, .185, .195), .24)
    panel(6, .12, .88, .12, .60, DARK, .22); panel(6, .17, .83, .16, .56, (.17, .185, .195), .3)
    for i in (0, 4): panel(i, .1, .42, .2, .7, (.17, .185, .195), .16); panel(i, .55, .9, .3, .55, DARK, .14, 'Detail')
    gallery(0, -.6, 9.6, 15.4, 1.8, 26.6)
    # Mast: a stout column, two yards, the big dome at the top.
    k.use('Main', LIGHT)
    k.tube((0, 26.4, 0), (0, 31.2, 0), 1.9, 1.45, 14); k.tube((0, 31.2, 0), (0, 38.4, 0), 1.25, 1.1, 14)
    k.box(0, 31.2, 0, 21, .32, 1.6); k.box(0, 31.1, 0, 5, .5, 5)
    for s in (-1, 1):
        k.tube((s * 1.2, 28.6, 0), (s * 7.4, 31.2, 0), .16, n=6)
        for x in (3.5, 6.2, 9.8):
            k.use('Detail', LIGHT); k.tube((s * x, 31.4, 0), (s * x, 32.6 + x % 1, 0), .13, .05, 5)
        k.use('Main', WHITE, 'Radome'); k.ball((s * 8.2, 32.1, 0), .5, n=10, rows=6)
        k.use('Main', LIGHT)
    k.box(0, 38.2, 0, 17.6, .32, 1.5)
    level(0, 0, 6.6, 6.6, 1.6, 37.2, 38.2, 7.4, 7.4)
    level(0, 0, 6.2, 6.2, 1.4, 38.2, 40.2, 4.4, 4.4)
    for s in (-1, 1):
        k.use('Main', LIGHT); k.tube((s * 1.0, 35.6, 0), (s * 6.4, 38.2, 0), .15, n=6)
        k.tube((s * 5.6, 38.5, 0), (s * 5.6, 39.2, 0), .3, n=8)
        k.use('Main', LIGHT, 'Radome'); k.ball((s * 5.6, 39.8, 0), .8, n=12, rows=7)
        k.use('Detail', LIGHT); k.tube((s * 8.2, 38.5, 0), (s * 8.2, 40.2, 0), .1, .04, 5); k.tube((s * 7.2, 38.5, 0), (s * 7.2, 39.6, 0), .1, .04, 5)
    k.use('Main', LIGHT, 'Radome'); k.tube((0, 40.0, 0), (0, 41.2, 0), 1.95, n=20); k.ball((0, 41.2, 0), 1.95, low=0, n=20, rows=7)
    k.use('Fine', LIGHT); o = oct_(7.2, 7.2, 1.6); k.rail([(p, 38.4, q) for p, q in o + o[:1]], 1.0, 1.6)
    for y in np.arange(27, 38, .45): k.tube((-.25, y, 1.55), (.25, y, 1.55), .03, n=3, caps=False)
    # Tactical air navigation mast behind the dome.
    k.use('Main', LIGHT); k.box(0, 38.2, -4.2, .5, .3, 5.4); k.tube((0, 38.3, -6.4), (0, 45.6, -6.4), .22, .12, 8); k.tube((0, 44, -6.4), (0, 45.2, -6.4), .5, n=10)
    k.use('Detail', LIGHT); k.box(0, 42.4, -6.4, 3.4, .14, .14); k.box(0, 43.2, -6.4, 2.2, .14, .14)
    # Domes and small radars on the roofs and round the bridge.
    for x, y, z, r in ((-3.0, 26.6, -5.2, 1.35), (3.1, 26.6, -5.0, 1.2), (2.9, 26.6, 4.3, .95), (-2.9, 26.6, 4.4, .8), (-7.6, 17.1, -7.4, 1.0), (7.7, 17.1, -7.6, 1.0), (7.8, 17.1, 8.8, .8), (3.8, 12.2, -13.2, 1.25), (-2.6, 12.2, -13.0, 1.0)):
        k.use('Main', LIGHT); k.tube((x, y, z), (x, y + r * .8, z), r * .62, r * .55, 10)
        k.use('Main', WHITE, 'Radome'); k.ball((x, y + r * 1.5, z), r, low=-55, n=14, rows=7)
    k.use('Detail', LIGHT)
    for x, z, h in ((-7.9, 10, 5), (7.9, 10.4, 5), (-8.4, 2, 4), (8.4, -2, 6), (-6, 12.8, 3.4), (6, 12.8, 3.4)): k.tube((x, 13.6, z), (x, 13.6 + h, z), .06, .03, 4)
    # Search radar that turns.
    k.pivot('Radar', np.array((0, 28.9, 3.9)) + k.offset)
    k.use('Main', LIGHT); k.tube((0, 26.6, 3.9), (0, 28.4, 3.9), .5, .35, 10)
    k.use('Radar', DARK); k.box(0, 28.5, 3.9, 4.6, .7, .45); k.box(0, 28.2, 3.7, .5, .5, .8)
    # Lockers, floodlights, ladders.
    r = np.random.default_rng(9)
    k.use('Detail', LIGHT)
    for _ in range(46):
        s, y, z = r.choice((-1, 1)), r.uniform(.4, 12), r.uniform(-8.5, 11.5)
        if s < 0 and y < 3.3 and 5.8 < z < 10.2: continue  # Keep the way in free
        k.box(s * 6.4, y, z, .5, r.uniform(.4, 1.3), r.uniform(.4, 1.4))
    for x in np.linspace(-5, 5, 6): k.box(x, 12.4, 12.75, .5, .4, .5)
    k.use('Fine', DARK)
    for y in np.arange(.4, 13.4, .4): k.tube((-1.9, y, 12.62), (-1.4, y, 12.62), .035, n=3, caps=False)
    k.offset = np.zeros(3)


def deck_gear():
    """Vehicles and stores parked round the island, out of the way of everything that rolls."""
    def tractor(x, z, yaw):
        k.use('Detail', YELLOW); k.box(x, Y + .35, z, 1.8, .75, 3.6, yaw); c, s = math.cos(yaw), math.sin(yaw); k.box(x - s * .9, Y + 1.1, z - c * .9, 1.5, .35, 1.2, yaw)
        k.use('Detail', BLACK)
        for a, b in ((-.85, 1.1), (.85, 1.1), (-.85, -1.1), (.85, -1.1)): k.tube((x + a * c + b * s - .16 * c, Y + .4, z - a * s + b * c + .16 * s), (x + a * c + b * s + .16 * c, Y + .4, z - a * s + b * c - .16 * s), .4, n=10)
    for q in ((13.4, -106, .3), (16.4, -107.5, .1), (13.2, -112, 1.4), (30.6, -73.4, 2.9), (31.4, 30, 1.6), (31, 34, 1.5), (28.5, 47, .2)): tractor(*q)
    # The crash crane.
    x, z = 20, -115.5
    k.use('Main', YELLOW); k.box(x, Y + 1.0, z, 3.2, 1.7, 9); k.box(x, Y + 2.7, z - 2.6, 2.8, 1.5, 2.6)
    k.tube((x, Y + 3.0, z - 1), (x + .4, Y + 9.6, z + 9.5), .5, .3, 6); k.tube((x, Y + 2.8, z + 1.5), (x + .25, Y + 6.4, z + 4.2), .22, n=6)
    k.use('Detail', DARK); k.tube((x + .4, Y + 9.4, z + 9.4), (x + .4, Y + 5.2, z + 9.4), .05, n=4)
    k.use('Detail', BLACK)
    for a in (-1.5, 1.5):
        for b in (-3.2, 0, 3.2): k.tube((x + a - .3, Y + .75, z + b), (x + a + .3, Y + .75, z + b), .75, n=12)


hull(); slab(); flares(); deck_edge(); island(); deck_gear()
parts = k.finish(5)
E2 = []
for i in range(len(OUTLINE) - 1):
    (z0, l0, r0), (z1, l1, r1) = OUTLINE[i], OUTLINE[i + 1]
    E2 += [[(l0, Y, z0), (l1, Y, z1), (r1, Y, z1)], [(l0, Y, z0), (r1, Y, z1), (r0, Y, z0)]]
shade(parts, 96, extra=np.array(E2, float), lit=lambda p: (np.abs(p[:, 0] - 23.5) < 6.01) & (p[:, 1] < Y + ROOM + .01) & (p[:, 2] > -97.01) & (p[:, 2] < -78.3))
write(sys.argv[1], parts, k.pivots, 'Carrier')
