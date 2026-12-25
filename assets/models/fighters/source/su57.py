"""Builds the Su-57 in Blender's Python module. Usage: python su57.py out.blend

Sized to published figures: 20.1 m long, 14.1 m span, two 4.4 m by 0.9 m weapon bays in tandem between the engines.
Outline and heights are measured from photographs on Wikimedia Commons, listed in the README, scaled to that length and span."""
import math
import sys
import bpy
import numpy as np
from hull import Atlas, edge_z, join, oval, plate, sections, step_wall, use

ATLAS = Atlas(25.0, 7.1, (13.95, .15, 6.95), 1.80)
CG = 11.3
kit = use(ATLAS, CG)
from shape_tools import Curve, lin     # noqa: E402

# ================================================================= shape
# The body is a flat-sided box with a sharp edge along its widest line, not a tube: `mid` is the height of that edge, `high` and `low` the
# height above and below it, `width` its distance out, `flat` and `keel` the half widths of the flat top and bottom.
width = Curve((0, .008), (.12, .08), (.3, .155), (.8, .315), (1.5, .48), (2.3, .66), (3, .77), (4, .89), (5, .96), (6, 1.02), (7, 1.06), (8, 1.10), (9, 1.08), (10.4, .95), (12, .80), (14, .70), (17.6, .66))
mid = Curve((0, -.075), (.8, -.03), (1.5, .0), (3, .04), (4.4, .08), (5.4, .10), (17.6, .10))
high = Curve((0, .008), (.12, .06), (.3, .12), (.8, .245), (1.5, .385), (2.3, .535), (3, .67), (4, .80), (5, .90), (6, .93), (7, .87), (8, .76), (9, .65), (10, .525), (11, .40), (12, .31), (13, .26), (14, .215), (16, .115), (17.6, .07))
low = Curve((0, .008), (.12, .06), (.3, .125), (.8, .25), (1.5, .37), (2.3, .50), (3, .585), (4, .635), (5, .655), (6, .665), (7, .66), (9, .645), (14, .645), (17.6, .65))
flat = Curve((0, 0), (.8, .09), (1.5, .17), (2.3, .25), (3, .31), (4, .36), (5, .41), (6, .47), (7, .54), (8, .62), (9, .66), (10.4, .66), (12, .62), (17.6, .62))
keel = Curve((0, 0), (.8, .14), (1.5, .24), (2.3, .36), (3, .45), (4, .54), (5, .59), (6, .61), (7, .63), (8, .68), (9, .70), (12, .64), (17.6, .62))
DX, DZ = -.85, -.46                                     # the canopy and cockpit sit here compared with the Su-27's
canopy_top = Curve((2.65, .56), (2.95, .745), (3.35, 1.01), (3.75, 1.22), (4.25, 1.355), (4.65, 1.385), (5.15, 1.33), (5.75, 1.225), (6.45, 1.09), (7.35, .94), (8.65, .74), (9.4, .62), (10.1, .48))
canopy_w = Curve(*[(x + DX, w * 1.02) for x, w in ((3.5, .20), (3.7, .30), (4.1, .41), (4.6, .47), (5.2, .51), (5.8, .51), (6.5, .45), (7.4, .36), (9.5, .2), (10.95, .15))])
YR, ZW = 3.0, .10                                       # wing root and wing plane height
XH, LIP, BLEND, END = 8.05, 8.12, 9.40, 17.4            # vortex control hinge, intake lip, where the nacelles join the body, engine face
XW = 10.15                                              # where the wing leaves the fixed root extension
FAIR = 2.72                                             # centre line of the quick-launch missile bays under the wing roots
YN, ZE = 1.47, -.17                                     # engine centre lines
LV0, LV1 = 1.055, 2.50                                  # movable vortex controls ahead of the intakes
SLIT = .09                                              # gap between the wing and the tailplane ahead of which it is cut away


def edge(x):
    """Outline of the blended body seen from above, behind the movable vortex controls."""
    return lin(x, [XH, XW - .05, XW + .02, 15.6, END], [LV1, 3.10, YR, YR, 2.94]) if x >= XH else LV0 - .062


def stab_le(y):
    return 15.49 + 1.13 * (y - 2.66)


def stab_front(y):
    """Front of the tailplane: the leading edge, then the cut that lets it turn beside the tail boom."""
    return stab_le(y) if y > 3.0 else 17.55 + 1.9 * (3.0 - y)


def wing_le(y):
    return 10.25 + 1.158 * (y - 3.16)


def wing_te(y):
    return min(16.10 + .20 * (6.35 - y) - .44 * max(0, y - 6.35), stab_le(y) - SLIT)


def foil(t):
    t = min(1., max(0., t))
    return (t ** .56) * ((1 - t) ** .9) / .512


def wing_t(x, y):
    le, te = wing_le(y), wing_te(y)
    return .007 + .0205 * (te - le) * foil((x - le) / (te - le)) if le < x < te else .007


def shoulder_t(x, y):
    """Half thickness of the blended wing root, the fixed root extension and the tail booms."""
    Y = edge(max(x, XH))
    if x < XH:                                          # a narrow ledge beside the movable vortex control
        return lin(x, [5.6, XH], [.05, 1]) * shoulder_t(XH, y)
    root = lin(x, [XH, XW], [.035, .016]) if x < XW + .2 else (wing_t(x, YR) if x < 15.0 else lin(x, [15.0, 15.8, 16.4, END], [wing_t(15.0, YR), .08, .13, .12]))
    if XW < x < XW + .2:
        root = max(root, wing_t(x, YR))
    s = np.clip((Y - y) / max(Y - .75, .05), 0, 1)
    return (root + lin(x, [XH, 9, 11, 13.5, 15.5, END], [.17, .27, .29, .22, .09, .02]) * s ** 1.35) * np.sqrt(np.clip((Y + .05 - y) / lin(x, [15.0, 15.8], [.05, .20]), 0, 1))


nac_w = Curve((LIP, .64), (9.9, .67), (12, .70), (14, .71), (16, .70), (END, .675))
nac_top = Curve((LIP, -.12), (9.4, -.04), (10.2, .16), (11.0, .37), (12.0, .48), (13.2, .535), (15.4, .54), (END, .505))
nac_bot = Curve((LIP, -.97), (9.4, -1.03), (11, -1.055), (12.7, -1.01), (15, -.89), (END, -.845))      # the engines slope up toward the tail
nac_n = lambda x: lin(x, [LIP, 9.4, 11.8, 15], [6.5, 6, 4.0, 2.05])
taper = lambda x: lin(x, [LIP, 9.4, 12, 15], [.21, .17, .09, 0])     # the box is wider at the top than at the bottom


def chine(x):
    """Height of the body's outermost edge."""
    return lin(x, [5, 5.9], [mid(min(x, 5)), ZW]) if x < XH else ZW


def nacelle(x, y, z):
    zt, zb = nac_top(x), nac_bot(x)
    zm, h = (zt + zb) / 2, (zt - zb) / 2
    k = 1 + taper(x) * np.clip((z - zm) / h, -1, 1)
    y = YN + (y - YN) / k                                # rounder on top than below, where the wheel is stowed
    return np.where(z > zm, oval(y, z, YN, zm, nac_w(x), h, h, min(nac_n(x), lin(x, [BLEND, 10.6], [6, 2.1]))), oval(y, z, YN, zm, nac_w(x), h, h, nac_n(x)))


def smax(a, b, k):
    return -join(-a, -b, k)


def box_body(x, y, z):
    """The chined body: sloped sides meeting at the edge, rounded into a flat top and bottom."""
    w, m, h, l, y = width(x), mid(x), high(x), low(x), np.abs(y)

    def half(up, to, k):                             # up: distance above (or below) the edge
        run, L = w - to, math.hypot(w - to, k)
        return (y - w) * k / L + up * run / L
    r = min(1, x / 2.4)
    top_ = smax(half(z - m, flat(x), h), z - m - h, max(.004, lin(x, [0, 3, 7, 10], [.75, .62, .46, .34]) * h))
    bot_ = smax(half(m - z, keel(x), l), m - z - l, max(.004, lin(x, [0, 3, 6], [.7, .5, .30]) * l))
    return smax(np.where(z > m, top_, bot_), y - w, .004 + .02 * r)


def field(x):
    def f(y, z):
        d = box_body(x, y, z)
        if x > 5.6:
            d = join(d, plate(y, z, ZW, shoulder_t(x, y), edge(x) + .05 if x >= 6.2 else min(edge(x) + .05, width(x) + .012 * min(1, (x - 5.6) / .5))), lin(x, [5.6, XH, 9, 11, 15, END], [.005, .10, .36, .55, .35, .22]))
        if 2.67 < x < 10.05:
            t, w = canopy_top(x), canopy_w(x)
            d = join(d, oval(y, z, 0, 1.0 + DZ, w, max(t - 1.0 - DZ, .02), .35, 2.05), lin(x, [2.65, 3.35, 5.45, 6.55, 8.55, 10.05], [.08, .035, .04, .22, .4, .05]))
        if x >= BLEND:
            d = join(d, nacelle(x, y, z), lin(x, [BLEND, 10.8, 13, 14.3, END], [.08, .22, .19, .09, .06]))
        return d
    return f


# Fins: s runs up the canted fin from its foot. The part above FS turns as one piece.
CANT = math.radians(26)
SC, CC = math.sin(CANT), math.cos(CANT)
FY, FZ, FS, FT = 2.45, .23, .42, 2.21
fin_le = lambda s: 14.68 + .83 * s
fin_te = lambda s: 17.72 - .24 * s
fin_t = lambda x, s: .006 + lin(s, [0, .42, .43, FT], [.14, .085, .078, .030]) * foil((x - fin_le(s)) / (fin_te(s) - fin_le(s)))
up_fin = lambda z: (z - FZ) / CC                        # height on the paint sheet -> distance up the fin
FIN_AXIS = 16.45

stab_te = lambda y: lin(y, [2.52, 4.78, 5.02], [19.34, 18.98, 18.26])
stab_z = lambda x, y, sd: .10 + sd * (.005 + lin(y, [2.52, 5.02], [.074, .020]) * foil((x - stab_le(y)) / (stab_te(y) - stab_le(y))))

STAB_AXIS = 17.1
lev_le = lambda y: lin(y, [LV0, LV1], [6.20, 7.87])
TIP, MIDY = 6.39, 4.90
Y0, Y1 = 3.86, 3.22                                     # inner ends of the flaperon and of the leading edge flap
hle = lambda y: wing_le(y) + lin(y, [3.1, TIP], [.74, .50])            # leading edge flap hinge
hte = lambda y: 16.10 + .20 * (6.35 - y) - lin(y, [3.8, TIP], [1.25, .66])           # flaperon and aileron hinge
_sh = lambda q: [(x + DX, z + DZ) for x, z in q]
SCREEN = _sh([(3.80, 1.160), (3.66, 1.25), (3.9, 2.2), (4.50, 2.2), (4.70, 1.235), (4.4, 1.215), (4.1, 1.185)])
GLASS = _sh([(4.80, 1.24), (4.60, 2.2), (6.35, 2.2), (6.62, 1.36), (6.2, 1.31), (5.6, 1.27)])
FRAME = _sh([(3.68, 1.120), (3.50, 1.2), (3.7, 2.4), (6.6, 2.4), (6.80, 1.345), (6.65, 1.30), (6.2, 1.255), (5.6, 1.215), (4.8, 1.185), (4.4, 1.165), (4.0, 1.140)])
NOSE_DOOR = [(3.92, -.02), (3.92, .22), (4.02, .30), (6.12, .30), (6.22, .22), (6.22, -.02)]
BAYS = {'Front': (7.72, 12.02), 'Rear': (12.32, 16.62)}
BAY_Y = .45
MAIN_LO, MAIN_HI = (10.30, 1.43, -1.3), (12.64, 2.6, -.13)
EYE = (5.02 + DX, 0, 1.56 + DZ)


def main():
    import parts as P
    from parts import (Decals, Mesh, RIG, Wound, add_skin, blob, box, build, burner, crew, flip, foil_panel, folding_brace, grid, hinge_open, lathe,
                       left_right, loft, ls, merged, missile, node, orient, pair, petals, seg, side_mesh, swing, track_leg, tube, wheel)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    node('Su57'); node('Airframe', 'Su57'); node('gear', 'Airframe')

    # ---------------------------------------------------------------- hull skins
    TOP, LOW = 28, 40
    ZB = (-1.3, 1.85)
    e = 1e-4
    stations = [([max(x, .004) for x in [0, .03, .07, .13, .22, .35, .5] + seg((.5, 3.0, 15), (3.0, 6.4, 30), (6.4, XH - e, 7))[1:]], chine),
                (seg((XH, 9.0, 6), (9.0, BLEND, 3)), lambda x: ZW), (seg((BLEND + e, 10.4, 12), (10.4, 13.8, 26), (13.8, END, 30)), lambda x: ZW)]
    front, waist, rear = (sections(xs, field, 3.4, *ZB, TOP, LOW, mk) for xs, mk in stations)
    every = front + waist + rear

    def mode(c):
        x, y, z = c
        if x < XH:
            if z > mid(x):
                lim = .62 if x < 2.9 else 9
                return 'top' if z > mid(x) + high(x) * lim and y < width(x) * .75 else 'side'
            return 'bot' if y < width(x) * .60 else 'side'
        if x < BLEND:
            return 'top' if z > ZW else ('bot' if y < width(x) * .60 or y > width(x) * .97 else 'side')
        if z > ZW - .02 and not (x > 15 and y > edge(x) - .02):
            return 'top'
        w = nac_w(x) * .80
        return 'side' if abs(y - YN) > w and abs(y - YN) < nac_w(x) * 1.25 and nac_bot(x) + .14 < z < -.12 else 'bot'
    skin = Wound()
    for rows in (front, waist, rear):
        skin.sheet(rows, mode)

    hull = Mesh()
    screen, glass = skin.cut(SCREEN, 'xz'), skin.cut(GLASS, 'xz')
    frame = skin.cut(FRAME, 'xz')
    under = lambda c, n: n.z < -.05 and c.z < .1
    nose_bay = skin.cut(NOSE_DOOR, 'xy', under)
    bays = {k: merged(skin.cut([(a, -.02), (a, BAY_Y), (b, BAY_Y), (b, -.02)], 'xy', under)) for k, (a, b) in BAYS.items()}
    main_bay = skin.cut_box(MAIN_LO, MAIN_HI)
    hull.extend(skin.rest())
    hull.extend(nose_bay.cavity(lambda p: (p[0], p[1] * .97, .15), 'Bay'))
    for q in bays.values():
        hull.extend(q.cavity(lambda p: (p[0], p[1], .24), 'Bay'))
    r = Mesh()                                       # main gear bay: a box inside the nacelle behind the opening
    x0, x1, y0, y1, z0, z1 = MAIN_LO[0], MAIN_HI[0], MAIN_LO[1] - .07, 2.12, -1.05, .20
    for x, d in ((x0, 1), (x1, -1)):                  # end walls stop at the skin, whose lower corner is rounded
        rim = sorted({(round(p[1], 4), round(p[2], 4)) for p in main_bay.v if abs(p[0] - x) < 1e-3}, key=lambda p: math.atan2(p[1] + .55, p[0] - YN + .1))
        q = [(x, y0, rim[0][1] + .012)] + [(x, a, b) for a, b in rim] + [(x, y1, z1), (x, y0, z1)]
        r.add(q, orient(q, [tuple(range(len(q)))], lambda c: np.array([d, 0, 0], float)), 'Bay')
    for q, d in (([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], (0, 1, 0)), ([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], (0, 0, -1))):
        r.add(q, orient(q, [(0, 1, 2, 3)], lambda c: np.array(d, float)), 'Bay')
    hull.extend(r)
    det = Mesh()
    for x in ls(x0 + .2, x1 - .2, 9):
        box(det, (x, 1.76, z1 - .015), (.045, .62, .03), 'Bay'); box(det, (x, y0 + .004, -.5), (.045, .008, .9), 'Bay')
    for z in (-.18, -.30):
        tube(det, [(11.67, y0 + .04, z), (12.57, y0 + .04, z)], [.013, .013], 'Chrome', 6)
    for x in ls(4.2, 6.05, 8):
        box(det, (x, .14, .135), (.035, .28, .025), 'Bay')
    for a, b in BAYS.values():                       # frames, pipes and launch rails in the weapon bays
        for x in ls(a + .25, b - .25, 9):
            box(det, (x, .22, .225), (.05, .44, .03), 'Bay'); b_ = mid(x) - low(x) + .07; box(det, (x, BAY_Y - .012, (.21 + b_) / 2), (.05, .022, .21 - b_), 'Bay')
        for z in (.10, .04):
            tube(det, [(a + .05, BAY_Y - .035, z), (b - .05, BAY_Y - .035, z)], [.012, .012], 'Chrome', 6)
        box(det, ((a + b) / 2, .225, .135), (2.6, .075, .16), 'MetalDark', .012)
        for x in ((a + b) / 2 - .8, (a + b) / 2 + .8):
            box(det, (x, .225, .05), (.22, .13, .04), 'Metal', .01)
    hull.extend(det)

    # step from the fuselage side to the fixed root extension, behind the vortex controls
    ys = ls(LV0 - .02, max(p[1] for p in waist[0]) - .001, 24)
    v, f = grid([[(XH, y, edge_z(waist[0], y, up)) for y in ys] for up in (True, False)])
    hull.add(v, orient(v, f, lambda c: np.array([-1, 0, 0])), 'SkinEdge')

    # intakes: tapered box with a raked lip, ramp and duct
    def loop(x, grow=0., n=64, slant=0.):
        """Outline of the nacelle at x. slant 1 is the full slope of the mouth: lower edge and outer side further aft."""
        r_ = []
        zt, zb, w, ex, k = nac_top(x), nac_bot(x), nac_w(x), 2 / nac_n(x), taper(x)
        for i in range(n):
            t = math.pi / 2 - 2 * math.pi * (i + .5) / n
            c, s = math.cos(t), math.sin(t)
            q, u = math.copysign(abs(s) ** ex, s), math.copysign(abs(c) ** ex, c)
            back = .64 * (nac_top(LIP) - ((zt + zb) / 2 + (zt - zb) / 2 * q)) + .25 * (1 + u)
            r_.append((x + slant * back, YN + (w + grow) * u * (1 + k * q), (zt + zb) / 2 + ((zt - zb) / 2 + grow) * q))
        return r_
    outer = [loop(x, g, slant=k) for x, g, k in ((LIP, -.026, 1), (LIP + .015, -.009, 1), (LIP + .05, 0, 1), (8.5, 0, .76), (8.95, 0, .37), (BLEND + .02, 0, 0))]
    axis = lambda c: np.array([0, c[1] - YN, c[2] + .55])
    v, f = grid(outer, close=True)
    add_skin(hull, v, orient(v, f, axis), lambda c: 'side' if abs(c[1] - YN) > nac_w(c[0]) * .80 and -.93 < c[2] < -.16 else 'bot')
    inner = [loop(x, g, slant=k) for x, g, k in ((LIP, -.026, 1), (LIP + .02, -.055, 1), (LIP + .12, -.075, 1), (9.1, -.08, .26))]
    inner += [[(x, YN + (y - YN) * .9, z * .86 - .06) for _, y, z in loop(9.5, -.06)] for x in (9.55, 10.2)]
    v, f = grid(inner, close=True)
    hull.add(v, orient(v, f, lambda c: -axis(c)), 'Duct')
    e_ = inner[-1]
    hull.add(e_, orient(e_, [tuple(range(len(e_)))], lambda c: np.array([-1, 0, 0])), 'Hot')
    for k in range(6):                               # slanted blocker vanes that hide the engine face
        y = YN - .46 + .92 * k / 5
        box(hull, (9.92, y, -.52), (.45, .014, .84), 'MetalDark')
    ramp = [[(x, y, z) for y in ls(YN - .56, YN + .56, 3)] for x, z in ((8.90, -.17), (9.1, -.27), (9.3, -.34), (9.6, -.24))]
    v, f = grid(ramp); hull.add(v, orient(v, f, lambda c: np.array([0, 0, -1])), 'Metal')
    v, f = grid(step_wall(waist[-1], field(BLEND + e), .3, 2.3, lambda y: nac_top(BLEND) - .06, 28))      # wall behind the gap above the intake
    hull.add(v, orient(v, f, lambda c: np.array([-1, 0, 0])), 'SkinEdge')
    for y in (YN - .34, YN + .34):
        z = edge_z(waist[4], y, False)
        box(hull, (9.18, y, (z - .10) / 2), (.42, .02, abs(z + .10) + .05), 'SkinEdge')

    # tail booms, which carry the fins and tailplanes, and the flat tail between the engines
    boom, loops = Mesh(), []
    for t in ls(0, 1, 10):
        x = END - .02 + 1.0 * t
        k = 1 - .84 * t ** 1.9
        ya, yb = 2.12 + .06 * t, 2.92 - .46 * t
        loops.append([(x, ya, ZW + .17 * k), (x, ya + .1, ZW + .175 * k), (x, yb - .08, ZW + .13 * k), (x, yb, ZW + .05 * k), (x, yb, ZW - .06 * k), (x, yb - .08, ZW - .13 * k), (x, ya + .1, ZW - .175 * k), (x, ya, ZW - .17 * k)])
    loft(boom, loops, 'Skin', uv='top')
    boom.uv = ['bot' if np.mean([boom.v[i][2] for i in q]) < ZW - .02 else 'top' for q in boom.f]
    hull.extend(boom)
    v, f = grid([[tuple(p) for p in rear[-1]], [(END - .25, p[1] if p[1] < .72 or p[1] > 2.2 else YN + (p[1] - YN) * .8, p[2] * .85) for p in rear[-1]]])
    hull.add(v, orient(v, f, lambda c: np.array([1, 0, 0])), 'Hot')
    whole = pair(hull)
    sting = Mesh()
    sg = lambda c, n: math.copysign(abs(c) ** (2 / n), c)
    tail = [(END - .45, .70, .262, -.545, 7), (END + .15, .70, .246, -.545, 7), (17.95, .64, .215, -.54, 7), (18.25, .615, .19, -.535, 6), (18.7, .595, .135, -.505, 5), (19.1, .535, .08, -.45, 4.2), (19.45, .42, .035, -.375, 3.6), (19.75, .27, -.01, -.285, 3), (19.97, .12, -.05, -.20, 2.4), (20.10, .012, -.105, -.125, 2)]
    loft(sting, [[(x, w * sg(math.cos(a), n), (t_ + b_) / 2 + (t_ - b_) / 2 * sg(math.sin(a), n)) for a in ls(0, 2 * math.pi, 49)[:-1]] for x, w, t_, b_, n in tail], 'Skin', (False, True), uv='top')
    sting.uv = [None if q is None else ('bot' if np.mean([sting.v[i][2] for i in f_]) < -.2 else 'top') for q, f_ in zip(sting.uv, sting.f)]
    for y in (-.2, 0, .2):                           # flare and chaff launchers
        for x in (18.35, 18.6):
            box(sting, (x, y, .137 - .125 * (x - 18.35)), (.19, .15, .10), 'MetalDark', .008)
    whole.extend(sting)
    build('Hull', whole, 'Airframe', 40)

    # ---------------------------------------------------------------- doors
    def height(pan, x, y):
        return min(pan.v, key=lambda p: math.dist(p[:2], (x, y)))[2]
    for sd in (1, -1):
        T, s = left_right(sd)
        ya, yb = (max(p[1] for p in main_bay.v if abs(p[0] - x) < .15 and p[2] > -.2) for x in (x0, x1))
        hinge_open(f'GearDoor_Main_{T}', flip((x0, ya + .006, -.135), s), (x1 - x0, yb - ya, 0), side_mesh(main_bay.slab(.025, 'Bay'), s), 'gear', 66, (0, s, .3))
        za, zb = height(nose_bay, 4.02, .30), height(nose_bay, 6.12, .30)
        hinge_open(f'GearDoor_Nose_{T}', flip((4.02, .302, za), s), (2.10, 0, zb - za), side_mesh(nose_bay.slab(.020, 'Bay'), s), 'gear', 92, (0, s, -.5))
        for k, (a, b) in BAYS.items():
            za, zb = height(bays[k], a, BAY_Y), height(bays[k], b, BAY_Y)
            hinge_open(f'WeaponDoor_{k}_{T}', flip((a, BAY_Y, za), s), (b - a, 0, zb - za), side_mesh(bays[k].slab(.025, 'Bay'), s), 'Airframe', 94, (0, s, -.5))

    # ---------------------------------------------------------------- wings and tail
    tb = ('top', 'bot')
    G = .007
    WP = lambda y, x, sd: (x, y, ZW + sd * (wing_t(x, y) + .001))
    wing = Mesh()
    wing.extend(foil_panel(WP, [YR - .02, Y1 - G], wing_le, wing_te, 24, tb, le=True, ends=(False, True)))
    wing.extend(foil_panel(WP, ls(Y1 - G, Y0 - G, 5), lambda y: hle(y) + G, wing_te, 18, tb, ends=(False, True)))
    wing.extend(foil_panel(WP, ls(Y0 - G, TIP, 18), lambda y: hle(y) + G, lambda y: hte(y) - G, 14, tb, ends=(False, True)))
    wing.extend(foil_panel(WP, ls(TIP + G, 7.05, 6), wing_le, wing_te, 14, tb, le=True))
    box(wing, (15.12, 7.035, ZW + .006), (.22, .07, .05), 'NavL', .010)
    # quick-launch missile bays: long fairings with a triangular section under each wing root
    fair = []
    for t in ls(0, 1, 15):
        x = 9.3 + 4.75 * t
        k = max(.03, min(1, math.sin(math.pi * min(.5, t * 1.9)) ** .8 if t < .3 else (math.sin(math.pi * min(.5, (1 - t) * 1.7)) ** .9)))
        w, top_, bot_ = .06 + .23 * k, ZW, ZW - shoulder_t(x, FAIR) - .32 * k
        fair.append([(x, FAIR + a * w, z) for a, z in ((-1, top_), (1, top_), (1, top_ - .02), (.55, bot_ + .12 * k), (.12, bot_ + .01), (-.12, bot_), (-.75, bot_ + .13 * k), (-1, top_ - .02))])
    loft(wing, fair, 'Skin', uv='bot')
    for y in (4.15, 5.35):                               # slim fairings over the flap drives, ending at the hinge
        x1 = hte(y) - .03
        loft(wing, [[(x1 - 1.05 + 1.05 * t, y + .085 * k * math.cos(a), ZW - wing_t(x1 - 1.05 + 1.05 * t, y) * .7 - .10 * k * max(0, -math.sin(a)) + .01 * max(0, math.sin(a))) for a in ls(0, 2 * math.pi, 13)[:-1]]
                    for t, k in ((0, .08), (.25, .55), (.55, .9), (1, 1))], 'Skin', uv='bot')

    FP = lambda q, x, sd: (x, FY + q * SC + sd * fin_t(x, q) * CC, FZ + q * CC - sd * fin_t(x, q) * SC)
    fu = ('fin', 'finR')
    fin = foil_panel(FP, [-.22, -.05, .1, .25, FS - G], fin_le, fin_te, 24, fu, le=True)
    fly = foil_panel(FP, ls(FS + G, FT, 16), fin_le, fin_te, 26, fu, le=True)
    foot = lambda q, x: (x, FY + q * SC, FZ + q * CC)
    # wedge under each fin, with a slanted scoop at its front end
    wedge = lambda x, k, g=1.: [(x, foot(0, x)[1] + a * g, ZW + (.02 if b == 0 else shoulder_t(x, FY) * .5 + b * k * g)) for a, b in ((-.21, 0), (-.15, .10), (.05, .37), (.13, .39), (.20, .35), (.30, .10), (.33, 0))]
    loft(fin, [wedge(x, k) for x, k in ((14.45, .50), (14.8, .72), (15.3, .92), (16.2, 1.0), (17.2, .95), (17.8, .70), (18.15, .30))], 'Skin', (False, True), uv='fin')
    loft(fin, [wedge(x, k, g) for x, k, g in ((14.45, .50, .99), (14.47, .45, .82), (14.75, .42, .7))], 'Hot', (False, True), inward=True)
    SP = lambda y, x, sd: (x, y, stab_z(x, y, sd))
    stab = foil_panel(SP, [2.52, 2.76, 2.999, 3.001] + ls(3.2, 4.78, 9) + [4.86, 4.94, 5.02], stab_front, stab_te, 22, tb, le=True)
    hz = {(y, sd): edge_z(waist[0], y, sd > 0) for y in ls(1.0, 2.54, 60) for sd in (1, -1)}      # the control's rear edge follows the body behind it
    hinge_z = lambda y, sd: float(np.interp(y, ls(1.0, 2.54, 60), [hz[q, sd] for q in ls(1.0, 2.54, 60)]))

    def LP(y, x, sd):
        t = min(1, max(0, (x - lev_le(y)) / (XH - lev_le(y))))
        return (x, y, ZW + sd * .005 * (1 - t) + (hinge_z(y, sd) - ZW) * t ** .75)
    lev = foil_panel(LP, ls(LV0, LV1, 12), lev_le, lambda y: XH - .012, 16, tb, le=True)

    eng = Mesh()
    lathe(eng, (END - .1, YN, ZE), (1, 0, 0), [(0, .664), (.14, .668), (.16, .652), (.30, .646), (.32, .660), (.40, .650)], 'NozzleOuter', 48)
    burner(eng, END + .2, YN, ZE, .50, 1.9)
    noz = petals(Mesh(), END + .28, YN, ZE, [(0, .646), (.26, .640), (.55, .600), (.92, .520), (1.20, .460)], [(-.04, .53), (.25, .42), (.42, .385), (1.20, .440)], 18)
    for sd in (1, -1):
        T, s = left_right(sd)
        w = Mesh().extend(side_mesh(wing, s))
        w.m = [('NavG' if s < 0 else 'NavR') if q == 'NavL' else q for q in w.m]
        build(f'Wing_{T}', w, 'Airframe', 40)
        build(f'Fin_{T}', side_mesh(fin, s), 'Airframe', 40)

        def control(name, a, b, mesh, lim, note, up=(0, 0, 1)):
            a, b = flip(a, s), flip(b, s)
            d = np.array(b, float) - np.array(a, float)
            if up == (0, 0, 1):
                d = d if d[1] < 0 else -d                  # + rotation = trailing edge down
            node(name + '_hinge', 'Airframe', a, tuple(d), up)
            build(name, side_mesh(mesh, s), name + '_hinge', 40)
            RIG[name] = dict(axis='local X', min_deg=-lim, max_deg=lim, positive=note)
        te, droop = 'trailing edge down', 'leading edge UP (use negative to droop)'
        strip = lambda a, b, n: foil_panel(WP, ls(a, b, n), lambda y: hte(y) + G, wing_te, 8, tb, bulge=True)
        control(f'Flaperon_{T}', (hte(Y0), Y0, ZW), (hte(MIDY), MIDY, ZW), strip(Y0 + G, MIDY - G, 9), 25, te)
        control(f'Aileron_{T}', (hte(MIDY), MIDY, ZW), (hte(TIP), TIP, ZW), strip(MIDY + G, TIP - G, 9), 25, te)
        control(f'LEFlap_{T}', (hle(Y1), Y1, ZW), (hle(TIP), TIP, ZW), foil_panel(WP, ls(Y1 + G, TIP - G, 16), wing_le, hle, 8, tb, le=True), 30, droop)
        control(f'Levcon_{T}', (XH, LV0, ZW), (XH, LV1, ZW), lev, 30, droop)
        control(f'Stabilator_{T}', (STAB_AXIS, 2.66, .10), (STAB_AXIS, 5.0, .10), stab, 25, te)
        control(f'Rudder_{T}', foot(FS, FIN_AXIS), foot(FT, FIN_AXIS), fly, 20, 'trailing edge right', up=(-1, 0, 0))
        m = Mesh(); tube(m, [(STAB_AXIS, 2.80, .10), (STAB_AXIS, 3.04, .10)], [.036, .036], 'MetalDark', 12)
        build(f'StabShaft_{T}', side_mesh(m, s), 'Airframe')
        build(f'Engine_{T}', side_mesh(eng, s), 'Airframe', 40)
        control(f'Nozzle_{T}', (END + .30, YN, ZE), (END + .30, YN - 1, ZE), noz, 16, 'exhaust down')
        node(f'Exhaust_{T}', 'Airframe', flip((END + 1.42, YN, ZE), s))

    # ---------------------------------------------------------------- canopy and cockpit
    node('canopy', 'Airframe', (6.7 + DX, 0, 1.32 + DZ), (0, -1, 0))
    build('CanopyFrame', frame.slab(.03, 'CockpitDark', skip_center=True).both(), 'canopy')
    g = screen.outer('Glass', uv=False); g.extend(glass.outer('Glass', uv=False))
    build('CanopyGlass', g.both(), 'CanopyFrame', 180)
    RIG['CanopyFrame'] = dict(axis='local X', open_deg=35)
    ck = Mesh()
    low_edge = sorted(FRAME[5:] + [FRAME[1]])
    rows, fl = [], .60 + DZ
    for x in ls(3.85 + DX, 6.6 + DX, 16):
        z = lin(x, *zip(*low_edge))
        r_ = min(front, key=lambda q: abs(q[0][0] - x))
        y = min((abs(p[2] - z), p[1]) for p in r_[:TOP + 1])[1]
        rows.append([(x, y - .012, z), (x, y * .88, z - .10), (x, y * .78, fl), (x, 0, fl)])
    v, f = grid(rows)
    ck.add(v, orient(v, f, lambda c: np.array([0, -c[1], .5 if c[2] < fl + .04 else 0])), 'CockpitDark')
    for q, d in ((rows[0], 1), (rows[-1], -1)):
        pts = q + [(q[0][0], 0, q[0][2])]
        ck.add(pts, orient(pts, [tuple(range(5))], lambda c: np.array([d, 0, 0])), 'CockpitDark')
    ck = ck.both()
    cock, pilot = crew(EYE)
    ck.extend(cock)
    box(ck, (6.25 + DX, 0, 1.0 + DZ), (.62, .72, .42), 'CockpitDark', .05)
    for y in (-.17, .17):
        box(ck, (6.22 + DX, y, 1.24 + DZ), (.4, .2, .06), 'Cockpit', .015)
    build('Cockpit', ck, 'Airframe', 40)
    node('PilotEye', 'Airframe', EYE)
    build('Pilot', pilot, 'Airframe', 50)

    # ---------------------------------------------------------------- landing gear, all legs fold forward
    R = .515
    GP, AX = (12.40, 1.80, -.16), (12.22, 2.415, -1.98 + R)
    ax, deg, stow = swing(GP, AX, (10.94, 1.715, -.37))
    foot_ = (AX[0], AX[1] - .24, AX[2])
    leg = lambda t, dx=0, dy=0: tuple(GP[i] + (foot_[i] - GP[i]) * t + (dx, dy, 0)[i] for i in range(3))
    mg = Mesh()
    tube(mg, [leg(0), leg(.25), leg(.6)], [.098, .090, .082], 'GearWhite', 14)
    tube(mg, [leg(.58), leg(.62)], [.094, .094], 'MetalDark', 16)
    tube(mg, [leg(.6), leg(.95)], [.056, .056], 'Chrome', 12)
    tube(mg, [leg(.9), leg(1.04)], [.082, .078], 'GearWhite', 12)
    tube(mg, [(foot_[0], foot_[1] - .05, foot_[2]), (AX[0], AX[1] - .02, AX[2])], [.06, .06], 'GearWhite', 12)
    lathe(mg, (AX[0], AX[1] - .175, AX[2]), (0, 1, 0), [(0, .06), (0, .21), (.05, .21), (.05, .06)], 'MetalDark', 20)
    tube(mg, [leg(.10, -.04, .08), leg(.5, -.07, .07), leg(.95, -.07, .04)], [.012] * 3, 'Rubber', 6)
    for q in (-.04, .04):
        tube(mg, [leg(.56, .09, q), leg(.76, .22, q), leg(.96, .07, q)], [.02, .017, .02], 'GearWhite', 8)
    mw = Mesh(); wheel(mw, AX, R, .32, .27, 10)
    r = .30
    NP, NA = (6.00, 0, -.10), (5.83, 0, -1.98 + r)
    ng = Mesh()
    tube(ng, [(NP[0], -.115, NP[2]), (NP[0], .115, NP[2])], [.045, .045], 'GearWhite', 12)
    at = lambda t, dy=0, dx=0: (NP[0] + (NA[0] - NP[0]) * t + dx, dy, NP[2] + (NA[2] - NP[2]) * t)
    tube(ng, [at(0), at(.3), at(.58)], [.070, .066, .060], 'GearWhite', 16)
    tube(ng, [at(.56), at(.60)], [.072, .072], 'MetalDark', 14)
    tube(ng, [at(.58), at(.86)], [.042, .042], 'Chrome', 12)
    tube(ng, [at(.84), at(1.03)], [.056, .052], 'GearWhite', 12)
    for sg_ in (1, -1):
        tube(ng, [at(.48, sg_ * .125, -.06), at(.48, sg_ * .125, -.11)], [.058, .066], 'MetalDark', 16, (True, False))
        lathe(ng, at(.48, sg_ * .125, -.112), (-1, 0, 0), [(-.018, .062), (.005, .040), (.010, 0)], 'LandingLight', 16)
        tube(ng, [at(.48, 0), at(.48, sg_ * .125, -.05)], [.02, .02], 'GearWhite', 8)
        tube(ng, [at(.60, sg_ * .02, .05), at(.75, sg_ * .02, .13), at(.90, sg_ * .02, .05)], [.015, .013, .015], 'GearWhite', 8)
    tube(ng, [at(1, -.13), at(1, .13)], [.034, .034], 'MetalDark', 10)
    arc = [[(NA[0] + (r + .030) * math.cos(a), y, NA[2] + (r + .030) * math.sin(a)) for y in (-.235, .235)] for a in ls(math.radians(-34), math.radians(58), 12)]
    v, f = grid(arc)                                      # mud guard behind the twin wheels
    ng.add(v, orient(v, f, lambda c: np.array([1, 0, .2])), 'GearWhite')
    ng.add([(p[0] - .010, p[1], p[2]) for p in v], orient(v, f, lambda c: np.array([-1, 0, -.2])), 'MetalDark')
    for sg_ in (1, -1):
        tube(ng, [at(1, sg_ * .055), (NA[0] + r + .025, sg_ * .055, NA[2] + .02)], [.012, .012], 'MetalDark', 6)
    nw = Mesh()
    for sg_ in (1, -1):
        wheel(nw, (NA[0], sg_ * .152, NA[2]), r, .155, .16, 8)
    for sd in (1, -1):
        T, s = left_right(sd)
        n = f'Gear_Main_{T}'
        hinge_open(n, flip(GP, s), flip(ax, s) if s > 0 else (-ax[0], ax[1], -ax[2]), side_mesh(mg, s), 'gear', deg, tuple(np.array(flip(stow, s)) - np.array(flip(AX, s))))
        track_leg(n)
        folding_brace(n, flip((11.92, 1.663, -.10), s), flip(leg(.40, -.04, .0), s), (-1, 0, 0), .032)
        node(f'Wheel_Main_{T}_axle', n, flip(AX, s), (0, -1, 0))
        build(f'Wheel_Main_{T}', side_mesh(mw, s), f'Wheel_Main_{T}_axle')
    hinge_open('Gear_Nose', NP, (0, -1, 0), ng, 'gear', 80.2, (-1, 0, .3))
    track_leg('Gear_Nose')
    folding_brace('Gear_Nose', (5.43, 0, -.24), at(.20), (-1, 0, 1), .024, (-.155, .155))
    node('Wheel_Nose_axle', 'Gear_Nose', NA, (0, -1, 0)); build('Wheel_Nose', nw, 'Wheel_Nose_axle')

    # ---------------------------------------------------------------- four radar missiles in the bays, shown when the doors are open
    long_ = missile(3.60, .10, .55, (1.35, .55, .40, .09, .10), (3.20, .10, .10, .17, .02), 'MissileBody', 'MissileNose', None)
    for k, (a, b) in BAYS.items():
        for sd in (1, -1):
            T, s = left_right(sd)
            p = ((a + b) / 2 - 1.8, .225 * s, -.075)
            node(f'Store_{k}_{T}_rail', 'Airframe', p)
            build(f'Store_{k}_{T}', long_.moved(lambda q: (q[0] + p[0], q[1] + p[1], q[2] + p[2])), f'Store_{k}_{T}_rail')

    # ---------------------------------------------------------------- fittings
    ft = Mesh()
    row_at = lambda x: min(every, key=lambda q: abs(q[0][0] - x))
    x = 2.45; z0 = edge_z(row_at(x), .24)                  # infrared search ball, to starboard ahead of the windscreen
    lathe(ft, (x, -.24, z0 - .10), (0, 0, 1), [(0, .14), (.075, .13), (.09, .11)], 'Skin2', 22)
    blob(ft, (x, -.24, z0 + .025), (.103, .103, .107), 'Visor', 20, 12)
    blob(ft, (x + .045, -.24, z0 + .02), (.103, .108, .111), 'Skin2', 20, 12)
    for x, up in ((6.75, 1), (3.35, -1)):                 # laser turrets against missiles, above and below
        z0 = edge_z(row_at(x), 0, up > 0)
        lathe(ft, (x, 0, z0 - up * .04), (0, 0, up), [(0, .15), (.07, .14), (.085, .115)], 'Skin2', 22)
        blob(ft, (x, 0, z0 + up * .045), (.105, .105, .095), 'Visor', 18, 10)
    for x, up in ((7.4, 1), (2.75, -1)):       # blade aerials
        z0 = edge_z(row_at(x), 0, up > 0) - up * .02
        pts = [(x + a, q, z0 + up * h) for q in (.009, -.009) for a, h in ((0, 0), (.12, .11), (.22, .11), (.26, 0))]
        ft.add(pts, orient(pts, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)], (x + .16, 0, z0 + up * .1)), 'Skin2')

    def flank(x, z, s, y0=.3):
        near = sorted(every, key=lambda q: abs(q[0][0] - x))[:2]
        ys, xs = [], []
        for q in near:
            q = [p for p in q if p[1] > y0]
            i = min(range(len(q)), key=lambda i: abs(q[i][2] - z) + (0 if x < XH or q[i][1] > YN + .3 else 9))
            j = max(0, min(len(q) - 2, i if (q[i][2] - z) * (q[min(i + 1, len(q) - 1)][2] - z) <= 0 else i - 1))
            a_, b_ = q[j], q[j + 1]
            t = 0 if abs(b_[2] - a_[2]) < 1e-6 else max(0, min(1, (z - a_[2]) / (b_[2] - a_[2])))
            ys.append(a_[1] + (b_[1] - a_[1]) * t); xs.append(a_[0])
        return (x, s * (ys[0] + (ys[1] - ys[0]) * (x - xs[0]) / (xs[1] - xs[0])), z)
    p = flank(5.55, .55, -1)                               # gun port above the right vortex control
    blob(ft, (p[0], p[1] + .02, p[2]), (.42, .055, .075), 'MetalDark', 14, 8)
    tube(ft, [(5.18, p[1] - .02, p[2]), (5.00, p[1] - .015, p[2])], [.030, .030], 'Hot', 10)
    blob(ft, (20.09, 0, -.115), (.03, .04, .03), 'NavR', 8, 5)
    for s in (1, -1):
        p = flank(2.62, .30, s); blob(ft, (p[0], p[1] - s * .015, p[2]), (.075, .035, .06), 'Visor', 14, 8)      # missile warning windows
        for x in (2.95, 3.2):                              # angle of attack vanes
            p = flank(x, .06, s); tube(ft, [p, (p[0] + .02, p[1] + s * .07, p[2])], [.012, .006], 'MetalDark', 6)
    build('Fittings', ft, 'Airframe')

    # ---------------------------------------------------------------- markings
    D = Decals()
    STAR, CODE, BADGE, STENCIL, WARN = (0, 0, .25, .25), (.25, 0, .75, .25), (.75, 0, 1, .25), (0, .25, .25, .3125), (.25, .25, .375, .375)
    for s in (1, -1):
        d = 1 if s > 0 else -1
        up = lambda x, y: ZW + wing_t(x, y)
        D.put(lambda u, v: (14.25 - v, s * 5.35 - u, up(14.25 - v, abs(s * 5.35 - u))), -.5, .5, -.5, .5, STAR, (0, 0, 1), 8, 8)
        D.put(lambda u, v: (14.25 - v, s * 5.35 + u, 2 * ZW - up(14.25 - v, abs(s * 5.35 + u))), -.5, .5, -.5, .5, STAR, (0, 0, -1), 8, 8)
        side = lambda x, q: (x, s * (FY + q * SC + fin_t(x, q) * CC), FZ + q * CC - fin_t(x, q) * SC)
        F = Decals()
        F.put(lambda u, v: side(16.55 + d * u, 1.16 + v), -.36, .36, -.36, .36, STAR, (0, s, 0), 8, 8)
        F.put(lambda u, v: side(16.78 + d * u, 1.84 + v), -.16, .16, -.16, .16, BADGE, (0, s, 0), 6, 6)
        build(f'Decals_{"L" if s > 0 else "R"}', F.m, f'Rudder_{"L" if s > 0 else "R"}', 60)
        D.put(lambda u, v: flank(6.45 + d * u, .56 + v, s), -.25, .25, -.125, .125, CODE, (0, s, 0), 12, 8)
        D.put(lambda u, v: flank(7.3 + d * u, .52 + v, s), -.20, .20, -.05, .05, STENCIL, (0, s, 0), 5, 2)
        D.put(lambda u, v: flank(10.0 + d * u, -.52 + v, s), -.16, .16, -.16, .16, WARN, (0, s, 0), 4, 4)
        for y in (3.3, 5.3):
            D.put(lambda u, v: (hte(y) + .2 - v, (y - u * d) * s, up(hte(y) + .2 - v, y - u * d)), -.2, .2, -.05, .05, STENCIL, (0, 0, 1), 3, 1)
    build('Decals', D.m, 'Airframe', 60)
    P.save(sys.argv[1], 'rig_su57.json')


if __name__ == '__main__':
    main()
