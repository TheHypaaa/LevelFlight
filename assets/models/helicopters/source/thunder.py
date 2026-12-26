"""Anduril Thunder, the uncrewed attack tiltrotor. Usage: python thunder.py out.blend

Its maker has published no sizes. Everything here is scaled from its own pictures, see ../README.md."""
import math
import sys
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
import heli as H
from heli import *
from kit import Skin

CG = 4.45                                    # under the wing and the hinge of the rotor pods
kit.CG = CG
ROOT = 'Thunder'
GROUND = -1.98                               # the game stands every aircraft this far above the ground

# Half cross-section from the ridge to the keel. Rows: x, how far the top leans ahead of the keel,
# ridge half width and height, shoulder, widest line, lower side, keel half width and height
BODY = [
    (.00, .74, .30, .02, .41, -.10, .455, -.34, .36, -.70, .16, -1.04),
    (.50, .66, .30, .15, .45, .00, .56, -.36, .47, -.76, .19, -1.12),
    (1.4, .42, .31, .33, .50, .15, .70, -.38, .60, -.80, .23, -1.17),
    (2.4, .12, .34, .52, .55, .32, .78, -.38, .67, -.81, .26, -1.18),
    (3.2, .00, .36, .66, .58, .46, .79, -.36, .68, -.80, .27, -1.17),
    (4.4, .00, .36, .76, .58, .55, .79, -.33, .67, -.77, .27, -1.13),
    (5.4, .00, .34, .75, .54, .54, .76, -.26, .63, -.66, .26, -1.02),
    (6.4, .00, .28, .70, .45, .51, .65, -.16, .53, -.54, .23, -.88),
    (7.4, .00, .22, .65, .35, .49, .50, -.03, .40, -.33, .18, -.62),
    (8.4, .00, .17, .62, .27, .49, .36, .10, .28, -.11, .13, -.33),
    (8.95, .00, .14, .61, .22, .49, .28, .17, .21, .00, .10, -.17),
    (9.25, .00, .13, .60, .20, .49, .24, .20, .17, .00, .075, -.19),
    (9.6, .00, .10, .58, .16, .48, .19, .25, .13, .07, .06, -.07),
    (10.0, .00, .08, .56, .13, .47, .15, .31, .11, .20, .05, .12),
]
TILT = (4.45, 4.0, .86)                      # hinge of the left rotor pod
HUB = 1.24                                   # from there to the rotor
RADIUS = 2.6
BAY = (3.05, 5.25, -.84, .36)                # side doors: from, to, bottom, top
HATCH = (.52, 1.62, .27)                     # nose launcher: from, to, half width
LEGS = {'Nose': (1.78, 0, .125, 90, 1.02), 'Main': (5.38, .40, .125, 105, 1.36)}         # hinge x and y, half width of the opening, degrees from down to stowed, length of the opening behind the hinge


def corner(pts, times=3):
    """Round the corners of an open line."""
    p = [np.array(q, float) for q in pts]
    for i in range(times):                                                # a small first cut leaves the sides flat and the edges crisp
        c = .25 if i else .16
        p = [p[0]] + [a * (1 - k) + b * k for a, b in zip(p[:-1], p[1:]) for k in (c, 1 - c)] + [p[-1]]
    return p


def section(x):
    s = smooth(BODY, [x])[0]
    lean, zt, zb = s[0], s[2], s[10]
    pts = corner([(0, zt), (s[1], zt), (s[3], s[4]), (s[5], s[6]), (s[7], s[8]), (s[9], zb), (0, zb)])
    return [(x + lean * (zt - z) / (zt - zb), y, z) for y, z in pts]


def surface(x, z=None, y=None):
    """Half width at a height, or the lowest point at a distance from the middle, on the part of the body whose sections stand upright."""
    p = [(a, b) for _, a, b in section(x)]
    if z is not None:
        hit = [a0 + (a1 - a0) * (z - b0) / (b1 - b0) for (a0, b0), (a1, b1) in zip(p[:-1], p[1:]) if min(b0, b1) <= z <= max(b0, b1) and b0 != b1]
        return max(hit)
    return min(b0 + (b1 - b0) * (y - a0) / (a1 - a0) for (a0, b0), (a1, b1) in zip(p[:-1], p[1:]) if min(a0, a1) <= y <= max(a0, a1) and a0 != a1)


def round_box(x0, x1, z0, z1, r, n=4):
    out = []
    for cx, cz, a in ((x1 - r, z0 + r, -90), (x1 - r, z1 - r, 0), (x0 + r, z1 - r, 90), (x0 + r, z0 + r, 180)):
        out += [(cx + r * math.cos(math.radians(a + 90 * k / n)), cz + r * math.sin(math.radians(a + 90 * k / n))) for k in range(n + 1)]
    return out


def edge(panel):
    """The outline of a cut-out piece, in order."""
    seen = {}
    for f in panel.f:
        for a, b in zip(f, f[1:] + f[:1]):
            if (b, a) in seen:
                del seen[(b, a)]
            else:
                seen[(a, b)] = 1
    nxt = dict(seen)
    nxt = {a: b for a, b in seen}
    start = a = next(iter(nxt))
    loop = []
    while True:
        loop.append(a)
        a = nxt[a]
        if a == start or len(loop) > len(nxt):
            return loop


def plate(panel, thick=.035, inside='Trim'):
    """A cut-out piece of skin as a door with an inner face and closed edges."""
    m = Mesh()
    n = [np.array(k) for k in panel.n]
    v = [np.array(p) for p in panel.v]
    for f, uv in zip(panel.f, panel.uv):
        m.add([tuple(v[i]) for i in f], [tuple(range(len(f)))], 'Skin', uv, [tuple(n[i]) for i in f])
        m.add([tuple(v[i] - n[i] * thick) for i in f[::-1]], [tuple(range(len(f)))], inside)
    l = edge(panel)
    for a, b in zip(l, l[1:] + l[:1]):
        m.add([tuple(v[a]), tuple(v[a] - n[a] * thick), tuple(v[b] - n[b] * thick), tuple(v[b])], [(0, 1, 2, 3)], 'Trim')
    return m


def pit(panel, to, spread=0.0, mat='MetalDark'):
    """The walls and floor behind a cut-out piece. `to` maps a point of the edge to the floor."""
    l = [np.array(panel.v[i]) for i in edge(panel)]
    c = sum(l) / len(l)
    low = [np.array(to(p)) + (p - c) * spread * np.array((1, 0, 0)) for p in l]
    m = Mesh()
    k = len(l)
    m.add([tuple(p) for p in l + low], [(j, (j + 1) % k, k + (j + 1) % k, k + j) for j in range(k)], mat)
    m.add([tuple(p) for p in low], [tuple(range(k))], mat)
    return m


def airframe():
    """Body with its openings cut out, and the pieces that came out of them."""
    xs = sorted(set(round(v, 3) for v in np.r_[np.linspace(0, .5, 5), np.linspace(.5, 3, 18), np.linspace(3, 8, 30), np.linspace(8, 10, 12)]))
    rows = [section(x) for x in xs]
    first, last = rows[0], rows[-1]
    mid = lambda r: [(p[0], p[1], p[2]) for p in r]
    # The flat face of the nose, and a blunt end under the tail
    cap = []
    for k, out in ((0, .035), (.5, .035), (.90, .035), (.965, .024)):
        row = [(p[1] * k, -.45 + (p[2] + .45) * (k if k > .9 else .25 + .75 * k)) for p in first]
        cap.append([(face_x(z) + .035 - out, y, z) for y, z in row])
    end = [[(p[0] + .03, p[1] * k, .34 + (p[2] - .34) * k) for p in last] for k in (.8, 0)]
    sk = Skin()
    front = lambda c: np.array((-1, c[1] * .6, .0))
    sk.sheet(cap + [mid(first)], front, 'side', 'Nose')
    side = lambda c: np.array((0, max(c[1], .001), (c[2] - float(np.interp(c[0], [r[0] for r in BODY], [(r[3] + r[11]) / 2 for r in BODY]))) * .9))
    pick = lambda c: 'top' if c[2] > smooth(BODY, [min(max(c[0], 0), 10)])[0][4] - .02 else 'bot' if c[2] < smooth(BODY, [min(max(c[0], 0), 10)])[0][8] - .02 else 'side'
    sk.sheet([mid(first)] + rows[1:], side, pick)
    sk.sheet([mid(last)] + end, lambda c: np.array((1, 0, 0)), 'side')
    out = {}
    out['bay'] = sk.cut(round_box(*BAY, .07), 'xz', lambda c, n: n.y > .12)
    x0, x1, w = HATCH
    out['hatch'] = sk.cut([(x0, -.02), (x1, -.02), (x1, w * 1.08), (x0 + .04, w * .92), (x0, w * .8)], 'xy', lambda c, n: n.z > .35 and c.x < 2)
    out['mouth'] = sk.cut([(.17, -.02), (.40, -.02), (.40, .235), (.25, .20), (.17, .12)], 'xy', lambda c, n: n.z > .35 and c.x < 2)
    for k, (x, y, w, _, long) in LEGS.items():
        a, b = x - .2, x + long
        out[k] = sk.cut([(a, -.02), (b, -.02), (b, w), (a, w)] if not y else [(a, y - w), (b, y - w), (b, y + w), (a, y + w)], 'xy', lambda c, n: n.z < -.2)
    return sk.rest(), out


def whole(p):
    """A half piece that reaches the middle, as one with its mirror image."""
    from kit import Panel
    n = len(p.v)
    ids = {tuple(round(c, 4) for c in v): i for i, v in enumerate(p.v)}
    v, nn = list(p.v), list(p.n)
    back = []
    for i, q in enumerate(p.v):
        m = (q[0], -q[1], q[2])
        k = ids.get(tuple(round(c, 4) for c in m)) if abs(q[1]) < 2e-3 else None
        if abs(q[1]) < 2e-3:
            back.append(i)
        else:
            back.append(len(v)); v.append(m); nn.append((p.n[i][0], -p.n[i][1], p.n[i][2]))
    return Panel(v, nn, p.f + [tuple(back[i] for i in f[::-1]) for f in p.f], p.uv * 2, p.mat * 2 if hasattr(p, 'mat') else p.m * 2)


def foil(c0, c1, a, b, th, n=9):
    """Upper and lower line of a wing section between two shares of its chord, as (x, height)."""
    y = lambda c: th / .2 * (.2969 * math.sqrt(c) - .126 * c - .3516 * c * c + .2843 * c ** 3 - .1036 * c ** 4)
    cs = [c0 + (c1 - c0) * .5 * (1 - math.cos(math.pi * k / n)) for k in range(n + 1)] if c0 == 0 else ls(c0, c1, n + 1)
    up = [(a + c * (b - a), y(c)) for c in cs]
    lo = [(a + c * (b - a), -y(c) * .8) for c in cs]
    return up, lo


def surf(m, stations, c0, c1, place, n=9, mat='Skin'):
    """Wing or fin between two shares of its chord. stations: (along the span, leading edge, trailing edge, thickness in metres)."""
    loops = []
    for s, a, b, t in stations:
        up, lo = foil(c0, c1, a, b, t, n)
        pts = up + (lo[::-1][:-1] if c0 == 0 else lo[::-1])
        loops.append([place(x, s, h) for x, h in pts])
    return loft(m, loops, mat)


# along the span, leading edge, trailing edge, thickness
WING = [(.0, 2.25, 6.30, .30), (.35, 2.48, 6.10, .30), (.62, 2.98, 5.65, .27), (.90, 3.50, 5.26, .235), (1.2, 3.84, 5.04, .215), (1.55, 3.93, 4.97, .20), (3.3, 3.98, 4.92, .175), (3.66, 3.99, 4.91, .17)]
WING = [(y, *smooth(WING, [y])[0]) for y in (0, .12, .24, .36, .48, .6, .7, .8, .9, 1.0, 1.1, 1.2, 1.35, 1.55, 3.3, 3.66)]
AIL = (1.7, 3.5)
wing_z = lambda y: .75 + .11 * min(1, y / 1.55) ** 1.5


def at_wing(x, y, h):
    """The underside swells towards the body and the middle lies on its back, so that the wing grows out of it."""
    k = min(max((1.55 - y) / .75, 0), 1)
    top = float(np.interp(x, [r[0] for r in BODY], [r[3] for r in BODY]))
    return x, y, wing_z(y) - k * k * (3 - 2 * k) * max(0, .80 - top) + (h * (1 + 2.6 * k * k * (3 - 2 * k)) if h < 0 else h)



def span(table, s):
    return tuple(float(np.interp(s, [r[0] for r in table], [r[k] for r in table])) for k in range(1, 4))


FIN = [(-.10, 8.05, 9.85, .16), (.10, 8.30, 9.88, .14), (.4, 8.60, 10.0, .125), (1.2, 9.18, 10.45, .105), (2.35, 10.02, 11.08, .08), (2.72, 10.30, 11.30, .07), (2.80, 10.45, 11.32, .045)]
LEAN = math.radians(43)                      # of the tail, from upright
fin_at = lambda x, s, h: (x, .10 + s * math.sin(LEAN) + h * math.cos(LEAN), .47 + s * math.cos(LEAN) - h * math.sin(LEAN))


def wings():
    m, ail = Mesh(), Mesh()
    hinge, g = .74, .012
    inner = [w for w in WING if w[0] <= 1.6] + [(AIL[0], *span(WING, AIL[0]))]
    surf(m, inner, 0, 1, at_wing, 12)
    mid = [(y, *span(WING, y)) for y in ls(*AIL, 4)]
    surf(m, mid, 0, hinge - g / 2, at_wing, 10)
    surf(m, [(y, *span(WING, y)) for y in (AIL[1], 3.66)], 0, 1, at_wing, 12)
    y0, y1 = AIL[0] + g, AIL[1] - g
    surf(ail, [(y, *span(WING, y)) for y in ls(y0, y1, 4)], hinge + g / 2, 1, at_wing, 5)
    h = [(lambda a, b: (a + hinge * (b - a), y, wing_z(y)))(*span(WING, y)[:2]) for y in AIL]
    return skin(m), skin(ail), h


def tails():
    m, rud = Mesh(), Mesh()
    hinge, g, a, b = .68, .012, .42, 2.45
    surf(m, [f for f in FIN if f[0] < a] + [(a, *span(FIN, a))], 0, 1, fin_at, 11)
    surf(m, [(s, *span(FIN, s)) for s in ls(a, b, 4)], 0, hinge - g / 2, fin_at, 9)
    surf(m, [(b, *span(FIN, b))] + [f for f in FIN if f[0] > b], 0, 1, fin_at, 11)
    surf(rud, [(s, *span(FIN, s)) for s in ls(a + g, b - g, 4)], hinge + g / 2, 1, fin_at, 5)
    h = [fin_at((lambda p, q: p + hinge * (q - p))(*span(FIN, s)[:2]), s, 0) for s in (a, b)]
    return skin(m), skin(rud), h


# Rotor pod lying forward: x from the rotor aft, half width, top, bottom, height of the widest line, squareness
POD = [(.03, .285, .285, -.285, 0, 2, 2), (.16, .315, .31, -.33, 0, 2.2, 2.2), (.55, .33, .33, -.42, -.03, 2.6, 2.4), (1.0, .32, .335, -.52, -.07, 3, 2.6), (1.45, .29, .32, -.62, -.10, 3, 2.6),
       (1.85, .23, .285, -.66, -.12, 2.8, 2.4), (2.15, .16, .24, -.58, -.10, 2.6, 2.2), (2.42, .085, .19, -.34, -.03, 2.4, 2), (2.60, .03, .14, -.06, .04, 2, 2)]


def pod_uv(kind):
    """The pods are painted on the free right end of the sheet, wherever they sit on the wing."""
    x0, y0, z0 = TILT[0] - HUB, TILT[1], TILT[2]
    return lambda x, y, z: (lambda a, b: (a / H.ATLAS, 1 - b / H.ATLAS))(*H.atlas(kind, 12.6 + x - x0, abs(abs(y) - y0), z - z0))


def pods():
    """The left pod: skin, dark parts and the two halves of its rotor."""
    x0, y0, z0 = TILT[0] - HUB, TILT[1], TILT[2]
    m, d = Mesh(), Mesh()
    body(m, POD, [.03, .08, .16, .28, .42, *ls(.55, 2.2, 14), 2.32, 2.42, 2.52, 2.60], 36)
    m = skin(m.moved(lambda p: (p[0] + x0, p[1] + y0, p[2] + z0)))
    m.uv = [pod_uv(u) if u else None for u in m.uv]
    t = lambda x, y, z: (x0 + x, y0 + y, z0 + z)
    lathe(d, t(0, 0, 0), (1, 0, 0), [(-.02, .20), (.04, .27)], 'Black', 28)
    tube(d, [(TILT[0], 3.60, z0), (TILT[0], 3.80, z0)], [.115, .115], 'MetalDark', 18)                  # what it turns on
    # air in under the lip, and out at the tail
    for s in (1, -1):
        box(d, t(.62, s * .318, -.10), (.34, .035, .15), 'Black', .012)
        for k in range(3):
            box(d, t(.52 + k * .10, s * .334, -.10), (.02, .02, .15), 'Trim', 0, Matrix.Rotation(math.radians(25 * s), 3, 'Z'))
    box(d, t(1.99, 0, -.60), (.30, .15, .06), 'Black', .015, Matrix.Rotation(math.radians(-14), 3, 'Y'))
    tube(d, [t(.75, .332, -.02), t(1.1, .331, -.03), t(1.45, .295, -.04)], [.007, .009, .007], 'LightR', 6)
    lathe(d, t(2.58, 0, .04), (1, 0, 0), [(-.02, .03), (.03, .03), (.05, 0)], 'LightW', 10)
    # spinner and three blades, built round their own axis with z ahead
    hub, bl, ds = Mesh(), Mesh(), Mesh()
    lathe(hub, (0, 0, 0), (0, 0, 1), [(-.04, .20), (-.035, .292), (.10, .285), (.20, .262), (.30, .222), (.38, .172), (.45, .108), (.485, .055), (.50, 0)], 'Trim', 36)
    lathe(hub, (0, 0, 0), (0, 0, 1), [(-.028, .2935), (-.012, .2935)], 'Metal', 36)
    for k in range(3):
        prop(bl, 120 * k)
        a = math.radians(120 * k)
        c = Vector((math.cos(a), math.sin(a), 0))
        lathe(hub, tuple(c * .25) [:2] + (.07,), tuple(c), [(0, .10), (.055, .10), (.075, .085), (.075, 0)], 'MetalDark', 16)
    disc(ds, .3, RADIUS, .07, 72)
    lay = lambda p: (x0 - p[2], y0 + p[0], z0 + p[1])
    return m, d, moved_uv(hub, lay), moved_uv(bl, lay), moved_uv(ds, lay)


def prop(m, phase, n=9):
    """One broad blade with a lot of twist, its tip swept back a little."""
    r0, P = .26, Matrix.Rotation(math.radians(phase), 3, 'Z')
    S = [0, .03, .07, .12, .18, .26, .35, .45, .55, .65, .75, .84, .91, .96, .985, 1]
    loops, back = [], P.transposed()
    ch = lambda s: float(np.interp(s, [0, .04, .16, .30, .55, .80, .93, .985, 1], [.15, .17, .36, .40, .355, .28, .225, .15, .07]))
    for s in S:
        r, c = r0 + (RADIUS - r0) * s, ch(s)
        a = math.radians(float(np.interp(s, [0, .1, .4, 1], [58, 52, 30, 14])))
        th = .12 * float(np.interp(s, [0, .05, .16, 1], [5.4, 4.2, 1.7, .75]))
        th = min(th, .95) * c
        up, lo = [], []
        for q in [.5 * (1 - math.cos(math.pi * i / n)) for i in range(n + 1)]:
            y = th / .2 * (.2969 * math.sqrt(q) - .126 * q - .3516 * q * q + .2843 * q ** 3 - .1015 * q ** 4)
            up.append((q, y)); lo.append((q, -y * .7))
        l = []
        for q, y in up + lo[::-1][1:-1]:
            e, h = (.34 - q) * c - .12 * max(0, s - .6) ** 1.6 / .4 ** 1.6, y
            e, h = e * math.cos(a) - h * math.sin(a), e * math.sin(a) + h * math.cos(a)
            l.append(tuple(P @ Vector((r, e, .07 + h))))
        loops.append(l)

    def uv(x, y, z):
        p = back @ Vector((x, y, z))
        s = (p.x - r0) / (RADIUS - r0)
        return (.3 + s * 7.0) / H.ATLAS, 1 - (H.ROWS['blade'] + .1 + min(max((.2 - p.y) / .4, 0), 1) * .6) / H.ATLAS
    loft(m, loops, 'Skin', (True, True), uv)


def launcher(hatch, mouth):
    """Twelve tubes under the nose hatch, leaning forward."""
    m = pit(hatch, lambda p: (p[0] + .10, p[1] * .96, p[2] - .52), 0, 'MetalDark')
    m.extend(pit(mouth, lambda p: (p[0] + .05, p[1] * .9, p[2] - .10), 0, 'Black'))
    ax = Vector((-.42, 0, 1)).normalized()
    for i in range(4):
        for j in range(3):
            x = .74 + i * .235
            z = float(np.interp(x, [.4, 1.7], [.07, .32])) - .06
            c = Vector((x, (j - 1) * .165, z - .02))
            lathe(m, tuple(c - ax * .36), ax, [(0, .070), (.36, .070), (.36, .060), (.20, .058)], 'Chrome', 16)
            lathe(m, tuple(c - ax * .36), ax, [(.30, .0585), (.34, .045), (.355, 0)], 'Radome', 14)
            lathe(m, tuple(c - ax * .36), ax, [(.12, .0725), (.15, .0725)], 'MetalDark', 16)
    return m


def side_bay(panel):
    """Inside of a side bay: ribs, lamps and the rails its launchers ride on."""
    m = pit(panel, lambda p: (p[0], .12, p[2]), 0, 'MetalDark')
    x0, x1, z0, z1 = BAY
    for x in ls(x0 + .35, x1 - .35, 4):
        box(m, (x, .145, (z0 + z1) / 2), (.05, .05, z1 - z0 - .12), 'Trim')
    for x in (x0 + .55, x1 - .55):
        box(m, (x, .40, z1 - .07), (.09, .56, .06), 'Metal', .01)
        box(m, (x, .40, z1 - .13), (.05, .50, .05), 'Trim', .005)
    box(m, ((x0 + x1) / 2, .50, z1 - .04), (1.2, .03, .02), 'LightW')
    return m


def rack(side):
    """What a side bay carries: rockets and missile cells on the left, five launch tubes on the right. It slides out under the open door."""
    m = Mesh()
    x0, x1 = 3.25, 5.05
    if side > 0:
        c, r = (.525, -.06), .15
        tube(m, [(x0 + .06, *c), (x1 - .2, *c), (x1, *c)], [r, r, r * .72], 'Trim', 28)
        lathe(m, (x0 + .06, *c), (-1, 0, 0), [(0, r), (.02, r), (.02, r - .012), (0, r - .014), (0, 0)], 'MetalDark', 28)
        for n, q in ((1, 0), (6, .056), (12, .109)):
            for k in range(n):
                a = 2 * math.pi * (k + .5 * (n > 6)) / n
                lathe(m, (x0 + .066, c[0] + q * math.cos(a), c[1] + q * math.sin(a)), (-1, 0, 0), [(0, .024), (.012, .024), (.006, .017), (.03, .008), (.034, 0)], 'Radome', 10)
        box(m, ((x0 + x1) / 2, .25, -.06), (x1 - x0, .25, .28), 'Trim', .012)
        for y in (.19, .31):
            for z in (.008, -.128):
                lathe(m, (x0 - .002, y, z), (-1, 0, 0), [(0, .058), (.02, .058), (.024, .050), (.014, .047), (.018, 0)], 'Radome', 18)
        hang = (.25, .525)
    else:
        for y, z in ((.205, .01), (.390, .01), (.575, .01), (.298, -.175), (.482, -.175)):
            tube(m, [(x0 + .10, y, z), (x1, y, z)], [.078, .078], 'Trim', 18)
            for x in (x0 + .14, x0 + .7, x1 - .3):
                lathe(m, (x, y, z), (1, 0, 0), [(0, .079), (.005, .090), (.05, .090), (.055, .079)], 'MetalDark', 18)
            lathe(m, (x0 + .10, y, z), (-1, 0, 0), [(0, .078), (.02, .078), (.02, .064), (-.02, .062), (.03, .045), (.055, .02), (.058, 0)], 'Chrome', 18)
        hang = (.298, .482)
    for x in (x0 + .5, x1 - .55):                                      # the hangers under its rails
        for y in hang:
            box(m, (x, y, .13), (.10, .05, .14), 'Metal', .006)
        box(m, (x, .39, .205), (.07, .52, .03), 'Metal', .006)
    return m


def leg(kind, panel):
    """A strut with a wheel, and the piece of skin that closes over it. Modelled standing."""
    x, y, w, stow, long = LEGS[kind]
    low = surface(x, y=y + .02) if y else surface(x, y=.02)
    at = (x, y, low + .19)
    r = .16
    foot = GROUND + r
    m = Mesh()
    L = at[2] - foot
    assert L + r < long, (kind, L)
    tube(m, [(x, y - w * .8, at[2]), (x, y + w * .8, at[2])], [.035, .035], 'MetalDark', 12)
    tube(m, [(x, y, at[2]), (x, y, at[2] - L * .52)], [.052, .047], 'Trim', 14)
    tube(m, [(x, y, at[2] - L * .5), (x, y, foot + .05)], [.033, .033], 'Chrome', 14)
    for s in (1, -1):
        box(m, (x, y + s * .072, foot + .03), (.05, .016, .20), 'Trim', .006)
    box(m, (x, y, foot + .175), (.055, .155, .035), 'Trim', .008)
    tube(m, [(x, y - .085, foot), (x, y + .085, foot)], [.022, .022], 'Metal', 10)
    wheel(m, (x, y, foot), r, .10)
    box(m, (x - .075, y, at[2] - L * .30), (.09, .05, L * .34), 'Trim', .01)                          # holds the skin
    door = plate(whole(panel) if not y else panel, .022)
    a = math.radians(stow)

    def stand(p):                                                     # undo the swing: aft goes down
        dx, dz = p[0] - at[0], p[2] - at[2]
        return at[0] + dx * math.cos(a) + dz * math.sin(a), p[1], at[2] - dx * math.sin(a) + dz * math.cos(a)
    turned = Mesh()
    for f, mm, u, n in zip(door.f, door.m, door.uv, door.n):
        pts = [door.v[i] for i in f]
        o = len(turned.v)
        turned.v += [stand(p) for p in pts]
        turned.f.append(tuple(range(o, o + len(f)))); turned.m.append(mm)
        turned.n.append(None if n is None else [(q[0] * math.cos(a) + q[2] * math.sin(a), q[1], -q[0] * math.sin(a) + q[2] * math.cos(a)) for q in n])
        t = {tuple(round(c, 5) for c in stand(p)): tuple(c / H.ATLAS if k == 0 else 1 - c / H.ATLAS for k, c in enumerate(H.atlas(u or 'bot', *p))) for p in pts}
        turned.uv.append((lambda X, Y, Z, t=t: t[(round(X, 5), round(Y, 5), round(Z, 5))]) if mm == 'Skin' else None)
    m.extend(turned)
    return at, m


def face_x(z, y=0.0):
    """Where the flat face of the nose is at this height."""
    s = BODY[0]
    return s[1] * (s[3] - z) / (s[3] - s[11]) - .035


def fittings():
    m, h = Mesh(), Mesh()
    ax = Vector((-1, 0, -(BODY[0][1]) / 1.06)).normalized()
    R = Matrix.Rotation(-math.atan2(BODY[0][1], 1.06), 3, 'Y')

    def window(z, w, hgt, mat, cut):
        """A pane with cut corners, standing a little proud of the face. `cut` is how much narrower it is below."""
        for grow, lift, mm in ((.018, .004, 'Black'), (0, .012, mat)):
            a, b, c = w / 2 + grow, hgt / 2 + grow, .035
            q = [(-a + c, b), (a - c, b), (a, b - c), (a - cut, -b + c), (a - cut - c, -b), (-a + cut + c, -b), (-a + cut, -b + c), (-a, b - c)]
            o = Vector((face_x(z), 0, z))
            loops = [[tuple(o + R @ Vector((-d, y, zz))) for y, zz in q] for d in (0, lift)]
            loft(m, loops, mm)
    window(-.40, .40, .235, 'SeekerGlass', 0)
    window(-.70, .125, .085, 'SeekerGlass', .02)
    box(m, (face_x(-.17) - .003, 0, -.17), (.012, .06, .045), 'Lens', .004, R)
    # the eye under the chin: a ball in a collar
    c = (.90, 0, -1.05)
    lathe(m, c, (0, 0, -1), [(0, .16), (.07, .155), (.085, .13)], 'Trim', 24)
    prof = [(.125 - .125 * math.cos(a), .125 * math.sin(a)) for a in ls(.35, math.pi - .02, 12)]
    lathe(m, (c[0], 0, c[2] - .01), (0, 0, -1), prof, 'Black', 24)
    lathe(m, (c[0] - .055, 0, c[2] - .155), (-1, 0, -.35), [(0, .085), (.062, .085), (.066, .07), (.052, .066), (.052, 0)], 'Lens', 20)
    # lamps along the shoulder, and the small probes behind the face
    for x, l in ((.86, .23), (1.11, .23), (1.36, .16)):
        s = smooth(BODY, [x])[0]
        a = Vector(near_skin(x, s[4] - .02)); b = Vector(near_skin(x + l, smooth(BODY, [x + l])[0][4] - .02))
        tube(h, [tuple(a), tuple((a + b) / 2), tuple(b)], [.011, .016, .009], 'LightW', 8)
    for z in (-.42, -.56):
        p = Vector(near_skin(.55, z))
        tube(h, [tuple(p - Vector((0, .02, 0))), tuple(p + Vector((0, .055, 0))), tuple(p + Vector((-.09, .062, 0)))], [.011, .010, .006], 'Metal', 8)
    # a grille under the root of the wing, where the engine breathes
    grille(h, (3.42, surface(3.42, z=.50) + .012, .50), (.46, .075), 1, 7)
    m.extend(h.both())
    # low hump over the wing, an aerial, fins under the tail, lights
    loops = []
    for x, w, t in ((3.55, .10, .0), (3.75, .26, .055), (4.2, .33, .085), (4.9, .33, .085), (5.6, .24, .05), (6.05, .08, .0)):
        z = .88 if 3.7 < x < 5.2 else .84 if x < 5 else .78
        loops.append([(x, w * a, z + t * b) for a, b in ((-1, -3), (-1, -.2), (-.8, .7), (-.4, 1), (.4, 1), (.8, .7), (1, -.2), (1, -3))])
    hump = Mesh(); loft(hump, loops, 'Skin'); m.extend(skin(hump))
    slab(m, (4.95, 5.20, .90, 0), (5.09, 5.21, 1.17, 0), 'Trim', axis='z', thick=(.14, .14), n=5)
    for x in (7.55, 8.15, 8.70):
        z = surface(x, y=.02)
        slab(m, (x, x + .24, z + .05, 0), (x + .13, x + .27, z - .13, 0), 'Trim', axis='z', thick=(.12, .12), n=5)
    box(m, (10.035, 0, .34), (.025, .16, .10), 'LightW', .008)
    lathe(m, (6.3, 0, .69), (0, 0, 1), [(-.03, .05), (.03, .045), (.055, 0)], 'LightR', 10)
    for s, mm in ((1, 'NavR'), (-1, 'NavG')):
        lathe(m, (3.985, s * 3.60, wing_z(3.6)), (-1, 0, 0), [(-.02, .035), (.02, .03), (.035, 0)], mm, 10)
    # a slim gun barrel low on the right cheek
    p = Vector(near_skin(1.35, -.62)); p = Vector((p.x, -p.y, p.z))
    lathe(m, tuple(p + Vector((.38, .01, 0))), (-1, 0, 0), [(0, .02), (.12, .075), (.42, .075), (.46, .05), (.46, .034)], 'Trim', 18)
    lathe(m, tuple(p + Vector((-.05, .01, 0))), (-1, 0, 0), [(0, .034), (.34, .030), (.34, .046), (.46, .046), (.46, .024), (.40, .02), (.40, 0)], 'MetalDark', 14)
    return m


def near_skin(x, z):
    """A point on the side of the leaning front of the body, close to x at a height."""
    best = None
    for s in np.linspace(max(0, x - .8), x, 60):
        p = section(float(s))
        for a, b in zip(p[:-1], p[1:]):
            if min(a[2], b[2]) <= z <= max(a[2], b[2]) and a[2] != b[2]:
                k = (z - a[2]) / (b[2] - a[2])
                q = tuple(u + (v - u) * k for u, v in zip(a, b))
                if q[1] > .2 and (best is None or abs(q[0] - x) < abs(best[0] - x)):
                    best = q
    return best


def marks():
    """ARMY and its number on the outside of both fins, as in the pictures."""
    m = Mesh()
    o = Vector((0, math.cos(LEAN), -math.sin(LEAN)))
    for s in (1, -1):
        def p(x, v):
            q = fin_at(x, v, 0)
            th = foil_at(x, v)
            q = (q[0], q[1] + th * math.cos(LEAN) * .85, q[2] - th * math.sin(LEAN) * .85)
            return q[0], q[1] * s, q[2]
        for x, v, L, h, uv in ((9.22, 1.02, .56, .12, (0, .86, .5, .98)), (8.98, .72, .62, .20, (0, .60, .60, .84))):
            k = .45                                                   # leans with the fin
            a, b = (x, x + L) if s > 0 else (x + L, x)
            for i in range(8):                                        # in strips, to follow the curve of the fin
                q, r = (a + (b - a) * j / 8 for j in (i, i + 1))
                u, w = (uv[0] + (uv[2] - uv[0]) * j / 8 for j in (i, i + 1))
                decal(m, [p(q, v), p(r, v), p(r + k * h, v + h), p(q + k * h, v + h)], (u, uv[1], w, uv[3]), (0, o.y * s, o.z), .010)
    return m


def foil_at(x, s):
    a, b, t = span(FIN, s)
    c = min(max((x - a) / (b - a), 0), 1)
    return t / .2 * (.2969 * math.sqrt(c) - .126 * c - .3516 * c * c + .2843 * c ** 3 - .1036 * c ** 4)


def make():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    node(ROOT)
    node('Airframe', ROOT)
    hull, cut = airframe()
    hull = hull.both()
    w, ail, ah = wings()
    t, rud, rh = tails()
    hull.extend(w.both()); hull.extend(t.both())
    build('Hull', hull, 'Airframe', 34)
    inside = launcher(whole(cut['hatch']), whole(cut['mouth']))
    inside.extend(side_bay(cut['bay']).both())
    inside.extend(pit(whole(cut['Nose']), lambda p: (p[0], p[1] * .9, p[2] + .40), .12))
    inside.extend(pit(cut['Main'], lambda p: (p[0], p[1], p[2] + .40), .12).both())
    build('Inside', inside, 'Airframe', 35)
    build('Fittings', fittings(), 'Airframe', 40)
    build('Decals', marks(), 'Airframe')

    door, hatch = plate(cut['bay']), plate(whole(cut['hatch']))
    for s, T in ((1, 'L'), (-1, 'R')):
        side = lambda m: m if s > 0 else mirror_uv(m).mirrored()
        x0, x1, z0, z1 = BAY
        y = surface((x0 + x1) / 2, z=z1)
        node(f'MissileDoor_{T}', 'Airframe', (x0, s * y, z1), (-1, 0, 0))
        build(f'MissileDoorSkin_{T}', side(door), f'MissileDoor_{T}', 40)
        node(f'Rack_{T}', 'Airframe', (4.15, s * .42, -.05), (0, s, 0))
        build(f'RackParts_{T}', rack(1) if s > 0 else rack(-1).mirrored(), f'Rack_{T}', 40)
        for name, mesh, hinge in ((f'Flaperon_{T}', ail, ah), (f'Ruddervator_{T}', rud, rh)):
            a, b = (np.array((q[0], q[1] * s, q[2])) for q in hinge)
            d = b - a if s < 0 else a - b
            node(name, 'Airframe', tuple(a), tuple(d))
            build(f'{name}_skin', side(mesh), name, 35)
        at, m = leg('Main', cut['Main'])
        node(f'Leg_{T}', 'Airframe', (at[0], at[1] * s, at[2]), (0, -1, 0))
        build(f'LegParts_{T}', side(m), f'Leg_{T}', 40)
        pod, dark, hub, bl, ds = pods()
        L = 'Left' if s > 0 else 'Right'
        node(f'Nacelle_{T}', 'Airframe', (TILT[0], TILT[1] * s, TILT[2]), (0, -1, 0))
        pod.extend(dark)
        build(f'Pod_{T}', side(pod), f'Nacelle_{T}', 40)
        node(f'Rotor_{T}', f'Nacelle_{T}', (TILT[0] - HUB, TILT[1] * s, TILT[2]), (-1, 0, 0))
        build(f'{L}Hub', side(hub), f'Rotor_{T}', 40)
        build(f'{L}Blades', side(bl), f'Rotor_{T}', 40)
        build(f'{L}Disc', side(ds), f'Nacelle_{T}')
    node('NoseHatch', 'Airframe', (HATCH[1], 0, .33), (0, -1, 0))
    build('NoseHatchSkin', hatch, 'NoseHatch', 40)
    at, m = leg('Nose', cut['Nose'])
    node('Leg_Nose', 'Airframe', at, (0, -1, 0))
    build('LegParts_Nose', m, 'Leg_Nose', 40)
    node('Eye', 'Airframe', (.77, 0, -1.27))                          # the camera looks out from here


def mirror_uv(m):
    """Texture functions look up points on the left side, also after mirroring."""
    r = Mesh().extend(m)
    r.uv = [(lambda x, y, z, u=u: u(x, -y, z)) if callable(u) else u for u in m.uv]
    return r


if __name__ == '__main__':
    make()
    n = sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == 'MESH' for p in o.data.polygons)
    print('triangles', n)
    bpy.ops.wm.save_as_mainfile(filepath=sys.argv[1])
