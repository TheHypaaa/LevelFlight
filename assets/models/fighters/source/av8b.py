"""Builds the AV-8B Harrier II in Blender's Python module. Usage: python av8b.py out.blend

The outer shape is in av8bshape.py. It and the landing gear follow measurements of a reference model that is not in the repository.
The four nozzles `JetNozzle_Front_L` ... turn together about axes straight across the jet, from pointing aft to a little forward of straight down."""
import math
import sys
import bpy
import numpy as np
from hull import Atlas, use



class Sheet(Atlas):
    """The usual layout, with the parts that hang beside the body in the corner of the lower view that the nose leaves free: gun pods, fairings ahead of the nozzles, outrigger fairings."""
    EXTRA = dict(pod=(4.8, .80), sleeve=(4.8, 2.70), rail=(7.4, 3.45),
                 noz_side=(-4.2, 1.50), noz_top=(-4.2, 3.55), noz_in=(-4.2, 2.93), noz_low=(-4.2, 5.00))      # x at the left edge, place of z = 0 in the row

    def atlas(self, mode, x, y, z):
        if mode == 'noz_side':                           # the rounded front is unrolled so that it gets its share of the sheet
            x -= .8 * max(0, (1.20 if x < 7 else 1.0 - max(0, x - 7.89) * .66) - abs(y))
        elif mode in ('noz_top', 'noz_low'):
            z = abs(y)
        if mode in self.EXTRA:
            x0, v0 = self.EXTRA[mode]
            return x - x0, self.rows['bot'] + v0 - z
        return super().atlas(mode, x, y, z)


ATLAS = Sheet(16.9, 4.66, (11.2, -.1, 4.5), 1.16)
CG = 7.2
kit = use(ATLAS, CG)
from shape_tools import lin      # noqa: E402
from av8bshape import BODY, CORNER, NOSE, ROOT, TIP, half_width, wing_le, wing_te, wing_z      # noqa: E402

# ================================================================= outlines of what is cut from the skin
SCREEN = [(1.985, .56), (2.13, .445), (2.5, .42), (2.935, .385), (2.935, 1.6), (1.985, 1.6)]                                  # fixed windscreen
GLASS = [(3.05, 1.6), (3.05, .41), (3.4, .50), (3.7, .605), (3.95, .70), (4.28, .93), (4.28, 1.6)]
FRAME = [(2.985, 1.6), (2.985, .335), (3.4, .42), (3.75, .545), (4.03, .66), (4.42, .95), (4.42, 1.6)]
SILL = [(1.95, .56), (2.13, .43), (2.5, .405), (2.96, .37), (2.985, .335), (3.4, .42), (3.75, .545), (4.03, .66), (4.42, .95)]    # lower edge of the glass and its frame, for the cockpit seen from inside
SLIDE = (.95, .30)                                       # the canopy slides back and up by this much
NOSE_BAY = (3.30, 4.40, .205, -.055)                     # from, to, half width, roof
NOSE_SLOT = (4.40, 4.72, .092, -.51)
MAIN_SLOT = (8.16, 8.56, .125, -.34)
MAIN_BAY = (8.56, 9.50, .335, -.34)
BRAKE = (6.87, 8.02, .262)                               # airbrake: from, to, half width

# the nozzles: pivot x and z, joint radius, start inside the body and end of the straight part in front and behind (low: further out underneath, clear of the body when turned down); then the mouth: its outer front and inner rear edge (x, y), middle and half height, lean of the
# edge with height, squareness; how strongly the walls leave the joint and enter the mouth, in front and behind; the vanes (x, y) with their height range and their shift from bottom to top
FRONT = dict(px=6.015, pz=-.245, r=.245, y0=.78, y1=(1.0, .85), low=0, out=(6.425, 1.228), inn=(6.445, .912), mz=-.267, mh=.233, lean=.10, sq=8, go=(.20, .05), come=(.54, .20),
             vanes=[([(5.99, 1.034), (6.02, 1.112), (6.112, 1.129)], (-.425, -.05), (.03, 0)), ([(6.185, .972), (6.217, 1.05), (6.31, 1.060)], (-.478, -.03), (.035, 0))])
REAR = dict(px=7.90, pz=-.52, r=.285, y0=.56, y1=(.78, .64), low=.11, out=(7.885, 1.004), inn=(8.372, .702), mz=-.524, mh=.281, lean=0, sq=3.4, go=(.21, .03), come=(.17, .13),
            vanes=[([(7.872, .825), (7.922, .900), (8.012, .890)], (-.775, -.245), (.02, -.04)), ([(8.02, .765), (8.058, .812), (8.15, .803)], (-.79, -.26), (.02, -.04))])
NOZZLE_DEG = 98.                                         # furthest turn; the game uses the same figure (client/src/view/swivel.ts)

# hinges
hfl = lambda y: lin(y, [.88, 2.5], [8.33, 8.80])         # flap
hai = lambda y: lin(y, [2.74, 4.19], [8.98, 9.43])       # aileron
Y0, Y1, YA, YB, YC = .89, 2.485, 2.67, 2.74, 4.19        # flap, outrigger fairing, aileron
fin_le = lambda z: lin(z, [-.2, .30, .33, .40, .52, .67, 1.58, 1.66, 1.70], [11.35, 11.35, 11.5, 11.78, 12.04, 12.3, 13.5, 13.66, 13.83])
fin_te = lambda z: lin(z, [-.1, 1.43, 1.70], [13.76, 14.13, 14.20])
hru = lambda z: lin(z, [-.05, 1.45], [13.35, 13.85])     # rudder
R0, R1 = -.06, 1.43
st_le = lambda y: lin(y, [.15, 2.06, 2.12], [12.15, 13.55, 13.74])
st_te = lambda y: lin(y, [.16, 2.06, 2.12], [13.72, 14.01, 13.98])
HST = 13.1                                               # the tailplanes turn about this line

END = 14.6
EYE = (3.38, 0, .80)


def _shape(t):
    """Thickness of a fin along its chord, 0 to 1."""
    t = min(1, max(0, t))
    return math.sqrt(max(0, 1 - (1 - t / .3) ** 2)) if t < .3 else 1 - .92 * ((t - .3) / .7) ** 1.4


def outline(x):
    return NOSE(x) if x < 3.95 else BODY(x)


def _side(P, y, up):
    k = int(np.argmax(P[:, 0])); q = P[:k + 1] if up else P[k:][::-1]
    return np.interp(y, np.maximum.accumulate(q[:, 0] + np.arange(len(q)) * 1e-7), q[:, 1])


def upper(x, y):
    """Height of the body's top at x, y; ahead of the intakes and in the hump behind the canopy the nose part counts."""
    y = np.abs(np.atleast_1d(np.asarray(y, float))); z = _side(outline(x), y, True)
    if 3.95 <= x < 4.8:
        n = NOSE(x); z = np.where(y < n[:, 0].max(), np.maximum(z, _side(n, y, True)), z)
    return z


def lower(x, y):
    y = np.abs(np.atleast_1d(np.asarray(y, float))); z = _side(outline(x), y, False)
    if 3.95 <= x < 4.8:
        n = NOSE(x); z = np.where(y < n[:, 0].max() * .98, np.minimum(z, _side(n, y, False)), z)
    return z


def edge(x):
    return float(outline(x)[:, 0].max())


def field(x):
    """Negative inside the nose, for the cockpit script."""
    P = NOSE(min(x, 4.7))
    return lambda y, z: np.where((np.abs(y) > P[:, 0].max()) | (z > P[0, 1]) | (z < P[-1, 1]), 1., np.maximum(z - _side(P, np.abs(y), True), _side(P, np.abs(y), False) - z))


def side_at(x, z):
    """How far out the body's side lies at a height."""
    P = outline(x); out = [0.]
    for a, b in zip(P[:-1], P[1:]):
        if (a[1] - z) * (b[1] - z) <= 0 and a[1] != b[1]:
            out.append(a[0] + (b[0] - a[0]) * (a[1] - z) / (a[1] - b[1]))
    return max(out)


def in_nose(p, m=0.):
    """Inside the nose part by more than m; it runs on behind the intake lips as the wall between them."""
    x, y, z = p
    if x > 4.84:
        return False
    P = NOSE(x)
    if not P[-1, 1] + m < z < P[0, 1] - m:
        return False
    w = max([a[0] + (b[0] - a[0]) * (a[1] - z) / (a[1] - b[1]) for a, b in zip(P[:-1], P[1:]) if (a[1] - z) * (b[1] - z) <= 0 and a[1] != b[1]] or [0])
    return abs(y) < w - m


up1 = lambda x, y: float(upper(x, y)[0])
lo1 = lambda x, y: float(lower(x, y)[0])


def drop_faces(m, bad):
    """Leave out the faces of a mesh whose corners all satisfy `bad`."""
    keep = [i for i, f in enumerate(m.f) if not all(bad(m.v[k]) for k in f)]
    for k in ('f', 'm', 'uv', 'n'):
        setattr(m, k, [getattr(m, k)[i] for i in keep])
    return m


def leaf(*pans):
    """A door with its edges in the colour of the skin, so that closed doors show no bright seams."""
    r = kit.Mesh()
    for pan in filter(None, pans):
        m = pan.slab(.014, 'Bay', skip_center=False); k = len(pan.rim(False)); m.m[-k:] = ['SkinEdge'] * k; r.extend(m)
    return r


def main():
    import parts as P
    from parts import (Decals, Mesh, RIG, Wound, blob, box, build, crew, flip, foil_panel, grid, hinge_open, lathe,
                       left_right, loft, ls, node, orient, pair, piston, ring, seg, side_mesh, track_leg, tube, wheel, wind)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    node('AV8B'); node('Airframe', 'AV8B'); node('gear', 'Airframe')

    # ---------------------------------------------------------------- skins: rows run aft, points from the top round to the bottom
    xn = [.004, .015, .035, .07, .12, .18, .26, .36] + seg((.48, 1.2, 7), (1.2, 2.0, 6), (2.0, 3.0, 12), (3.0, 4.5, 18), (4.5, 4.85, 4))
    xb = seg((3.95, 5.4, 16), (5.4, 9.6, 34), (9.6, 13.5, 26)) + [13.53, 13.545, 13.55, 13.6, 13.7, 13.85, 14.0, 14.15, 14.27, 14.37, 14.45, 14.51, 14.555, 14.59, 14.615, 14.63]
    row = lambda S, x: [(x, float(y), float(z)) for y, z in S(x)]
    nose, body = Wound(), Wound()
    in_duct = lambda c: c[0] > 3.95 and -.70 < c[2] < BODY(c[0])[0, 1] + .02
    nose.sheet([row(NOSE, x) for x in xn], lambda c: 'side' if c[1] > .7 * edge(min(c[0], 3.9)) * (1 if c[0] < 3.9 else .5) else 'top' if c[2] > 0 else 'bot', lambda c: 'Duct' if in_duct(c) else 'Skin')

    def view(c):
        P = BODY(c[0]); w = P[:, 0].max()
        if c[0] > 13.56:
            return 'side' if c[1] > .55 * w else 'top' if c[2] > -.3 else 'bot'
        if c[2] > P[CORNER, 1] - .01 and c[1] <= P[CORNER, 0] + .01:
            return 'side' if c[0] > 11.2 and c[1] > .8 * P[CORNER, 0] else 'top'
        return 'side' if (c[2] > -.92 if 7.2 < c[0] < 10.6 else c[1] > .7 * w or c[2] > -.5) else 'bot'
    body.sheet([row(BODY, x) for x in xb], view)

    hull = Mesh()
    screen, glass = nose.cut(SCREEN, 'xz'), nose.cut(GLASS, 'xz')
    frame = nose.cut(FRAME, 'xz')
    down = lambda c, n: n.z < -.05 and c.z < -.4
    rect = lambda q: [(q[0], -.02), (q[0], q[2]), (q[1], q[2]), (q[1], -.02)]
    nose_bay = nose.cut(rect(NOSE_BAY), 'xy', down); nose.cut(rect(NOSE_SLOT), 'xy', lambda c, n: c.z < -.45); body.cut(rect(NOSE_SLOT), 'xy', down)
    flat = Wound(); flat.sheet([[(x, y, lo1(x, .05)) for y in ls(NOSE_SLOT[2], 0, 5)] for x in ls(*NOSE_SLOT[:2], 5)], 'bot'); slot = flat.cut([(4, -1), (4, 1), (5, 1), (5, -1)], 'xy')      # a flat piece across the end of the nose part
    q = body.cut(rect(NOSE_BAY), 'xy', down); on = [i for i, f in enumerate(q.f) if not all(in_nose(q.v[k]) for k in f)]
    corner = type(q)(q.v, q.n, *([a[i] for i in on] for a in (q.f, q.uv, q.m)))                     # the rear corners of the front doors lie beside the nose part
    main_slot, main_bay, brake = (body.cut(rect(q), 'xy', down) for q in (MAIN_SLOT, MAIN_BAY, BRAKE))
    hull.extend(nose.rest()); hull.extend(drop_faces(body.rest(), lambda p: in_nose(p, .004)))

    def well(q, z0, front=True, back=True):
        """Side wall, roof and end walls of a wheel bay, half of it."""
        x0, x1, w, roof = q; xs = ls(x0, x1, 9); lo = [lo1(x, w) for x in xs]; m = Mesh()
        v, f = grid([[(x, w, z) for x, z in zip(xs, lo)], [(x, w, roof) for x in xs], [(x, 0, roof) for x in xs]]); m.add(v, orient(v, f, lambda c: np.array([0, -1, 0]) if c[1] > w - 1e-6 else np.array([0, 0, -1])), 'Bay')
        for x, d, on in ((x0, 1, front), (x1, -1, back)):
            if on:
                ys = ls(0, w, 5); top = roof if on is True else on; v, f = grid([[(x, y, lo1(x, y)) for y in ys], [(x, y, top) for y in ys]]); m.add(v, orient(v, f, lambda c: np.array([d, 0, 0])), 'Bay')
        return m
    hull.extend(well(NOSE_BAY, 0, True, False)); hull.extend(well(NOSE_SLOT, 0, False, True))
    hull.extend(well(MAIN_SLOT, 0, True, False)); hull.extend(well(MAIN_BAY, 0, False, True))
    for (x, a, b, za, zb) in ((NOSE_BAY[1], 0, NOSE_BAY[2], NOSE_SLOT[3], NOSE_BAY[3]), (NOSE_BAY[1], NOSE_SLOT[2], NOSE_BAY[2], None, NOSE_SLOT[3])):      # step between the bay and the slot
        v, f = grid([[(x, y, lo1(x, y) if za is None else za) for y in ls(a, b, 4)], [(x, y, zb) for y in ls(a, b, 4)]]); hull.add(v, orient(v, f, lambda c: np.array([-1, 0, 0])), 'Bay')
    v, f = grid([[(MAIN_BAY[0], y, lo1(MAIN_BAY[0], y)) for y in ls(MAIN_SLOT[2], MAIN_BAY[2], 4)], [(MAIN_BAY[0], y, MAIN_BAY[3]) for y in ls(MAIN_SLOT[2], MAIN_BAY[2], 4)]]); hull.add(v, orient(v, f, lambda c: np.array([1, 0, 0])), 'Bay')
    hull.extend(brake.cavity(lambda p: (p[0], p[1], p[2] + .10), 'Bay'))
    for x in ls(3.42, 4.28, 6):                              # frames and pipes in the bays
        box(hull, (x, NOSE_BAY[2] / 2, NOSE_BAY[3] - .010), (.03, NOSE_BAY[2], .020), 'Bay')
    for x in ls(8.66, 9.40, 6):
        box(hull, (x, MAIN_BAY[2] / 2, MAIN_BAY[3] - .010), (.03, MAIN_BAY[2], .020), 'Bay')
    for y in (.06, .10):
        tube(hull, [(8.60, y, MAIN_BAY[3] - .03), (9.46, y, MAIN_BAY[3] - .03)], [.010, .010], 'Chrome', 6)
    tube(hull, [(3.36, .17, NOSE_BAY[3] - .02), (4.36, .17, NOSE_BAY[3] - .02)], [.009, .009], 'MetalDark', 6)

    # ---------------------------------------------------------------- intakes: rounded lips, a duct on either side of the nose part, the fan
    ring0 = BODY(3.95); d_ = np.gradient(ring0, axis=0); nrm = np.c_[d_[:, 1], -d_[:, 0]]; nrm /= np.linalg.norm(nrm, axis=1)[:, None]; nrm[[0, -1]] = (0, -1), (0, 1)
    if ((np.array([0, -.08]) - ring0) * nrm).sum() < 0:
        nrm = -nrm; nrm[[0, -1]] = (0, -1), (0, 1)
    circle = lambda r: np.array([(r * math.sin(a), -.08 + r * math.cos(a)) for a in ls(0, math.pi, len(ring0))])
    lip = [(3.95, 0), (3.90, .006), (3.865, .022), (3.843, .046), (3.835, .072), (3.843, .098), (3.875, .118)]
    rows = [[(x, max(0, y), z) for y, z in ring0 + nrm * d] for x, d in lip]
    lips = Mesh(); v, f = grid(rows); lips.add(v, wind(v, f, lambda c: np.array([0, c[1], c[2] + .08]) if c[0] > 3.93 and np.hypot(c[1], c[2] + .08) > np.hypot(*(ring0[20] - (0, -.08))) - .02 else np.zeros(3)), 'Skin', 'side')
    a_, b_, c_ = ring0 + nrm * .118, ring0 + nrm * .13, circle(.585)
    duct = [[(x, max(0, y), z) for y, z in q] for x, q in ((3.875, a_), (4.05, b_), (4.3, b_ + (c_ - b_) * .22), (4.55, b_ + (c_ - b_) * .66), (4.75, b_ + (c_ - b_) * .94), (4.90, c_), (5.10, c_))]
    bump = {4.55: .10, 4.75: .08}                          # room for the top of the nose leg behind the nose part
    duct = [[(x, y, z + bump.get(x, 0) * min(1, max(0, (.26 - y) / .15)) * (z < 0)) for x, y, z in q] for q in duct]
    v, f = grid(duct); lips.add(v, wind(v, f, lambda c: np.array([0, -c[1], -.08 - c[2]])), 'Duct')
    hull.extend(drop_faces(lips, lambda p: in_nose(p, .0)))
    build('Hull', pair(hull), 'Airframe', 40)
    fan = Mesh(); n = 23
    v = ring((5.02, 0, -.08), (1, 0, 0), .585, 32); fan.add(v, orient(v, [tuple(range(32))], lambda c: np.array([-1, 0, 0])), 'Hot')
    lathe(fan, (4.93, 0, -.08), (-1, 0, 0), [(-.08, .175), (0, .170), (.05, .14), (.09, .085), (.11, 0)], 'MetalDark', 20)
    for k in range(n):
        a = 2 * math.pi * k / n; q = []
        for r, tw, ch in ((.165, .55, .075), (.37, .85, .085), (.578, 1.12, .09)):
            for s in (-1, 1):
                q.append((4.93 + s * ch / 2 * math.cos(tw), r * math.cos(a + s * ch / 2 * math.sin(tw) / r), -.08 + r * math.sin(a + s * ch / 2 * math.sin(tw) / r)))
        fan.add(q, orient(q, [(0, 1, 3, 2), (2, 3, 5, 4)], lambda c: np.array([-1, 0, 0])), 'Metal')
    build('Fan', fan, 'Airframe', 50)

    # ---------------------------------------------------------------- wheel bay doors and airbrake
    near = lambda pan, x, y: min(pan.v, key=lambda p: math.dist(p[:2], (x, y)))[2]
    for sd in (1, -1):
        T, s = left_right(sd)
        for name, pan, q, deg, back in (('NoseFront', nose_bay, NOSE_BAY, 92, 3.25), ('NoseSlot', slot, NOSE_SLOT, 88, None), ('MainSlot', main_slot, MAIN_SLOT, 88, None), ('MainRear', main_bay, MAIN_BAY, 94, 3.65)):
            z0, z1 = near(pan, q[0], q[2]), near(pan, q[1], q[2])
            hinge_open(f'GearDoor_{name}_{T}', flip((q[0], q[2] - .002, z0 + .004), s), (q[1] - q[0], 0, z1 - z0), side_mesh(leaf(pan, corner if name == 'NoseFront' else None), s), 'gear', deg, (0, s, -.5), dict(recloses=back) if back else None)
    z0 = near(brake, BRAKE[0], 0)
    hinge_open('GearDoor_Airbrake', (BRAKE[0], 0, z0 + .003), (0, -1, 0), brake.slab(.030, 'Bay', skip_center=True).both(), 'gear', 11, (0, 0, -1))

    # ---------------------------------------------------------------- wings with flaps and ailerons
    tb, G = ('top', 'bot'), .007
    WP = lambda y, x, sd: (x, y, wing_z(x, y, sd))
    wing = Mesh()
    inner = [.84, .87, .91, .95, 1.0, 1.04, 1.08, 1.14, 1.2, 1.23, 1.26, 1.28, 1.30, 1.33, 1.36, 1.45, 1.6, 1.8, 2.0, 2.2, 2.35, Y1 - G]
    wing.extend(foil_panel(WP, [.84, .87, Y0 - G], wing_le, lambda y: 8.9, 22, tb, le=True, ends=(False, False)))
    wing.extend(foil_panel(WP, [y for y in inner if y > Y0] , wing_le, lambda y: hfl(y) - G, 22, tb, le=True, ends=(True, True)))
    wing.extend(foil_panel(WP, [Y0 - G] + [y for y in inner if Y0 < y < 1.0][:1], wing_le, lambda y: hfl(y) - G, 22, tb, le=True, ends=(False, False)))
    wing.extend(foil_panel(WP, [Y1 - G, 2.6, YA, YB - G], wing_le, wing_te, 26, tb, le=True))
    wing.extend(foil_panel(WP, ls(YB - G, YC + G, 9), wing_le, lambda y: hai(y) - G, 22, tb, le=True))
    wing.extend(foil_panel(WP, [YC + G, 4.25, 4.30, 4.38, 4.45, 4.5, 4.55, 4.585, 4.60, 4.612, TIP], wing_le, wing_te, 22, tb, le=True))
    wing.extend(foil_panel(WP, [.55, .87, Y0 - G], lambda y: 8.70, wing_te, 12, tb, ends=(False, True)))      # filler behind the wing root, beside the body
    box(wing, (8.93, 4.572, -.758), (.11, .03, .022), 'NavL', .006)

    # fairing for the outrigger wheel: a channel open below, running out behind the wing
    ya, yb = Y1, YA
    zb_ = lambda x: lin(x, [7.55, 7.80, 9.0, 9.6, 10.18], [-.30, -.40, -.50, -.575, -.645])
    zt_ = lambda x: lin(x, [7.55, 9.44, 10.0, 10.25], [-.26, -.292, -.367, -.405])
    zi_ = lambda x: lin(x, [8.15, 9.2, 9.6, 10.25], [-.365, -.392, -.41, -.432])
    fa = Mesh(); xs = [7.55, 7.62, 7.70, 7.80, 7.95, 8.15]
    loft(fa, [[(x, y, z) for y, z in ((ya, zt_(x)), (ya, zb_(x) + .012), (ya + .02, zb_(x)), (yb - .02, zb_(x)), (yb, zb_(x) + .012), (yb, zt_(x)))] for x in xs], 'Skin', (True, True), 'rail')
    xs = seg((8.15, 9.44, 6), (9.44, 10.18, 5)); e_ = lambda x: x + (.07 if x > 10.17 else 0)
    loops = [[(e_(x) if z > -.5 else x, y, z) for y, z in ((ya, zb_(x)), (ya, zt_(x) - .025), (ya + .025, zt_(x)), (yb - .025, zt_(x)), (yb, zt_(x) - .025), (yb, zb_(x)), (yb - .02, zb_(x) - .008), (yb - .02, zi_(x) - .025), (yb - .045, zi_(x)), (ya + .045, zi_(x)), (ya + .02, zi_(x) - .025), (ya + .02, zb_(x) - .008))] for x in xs]
    v, f = grid(loops, close=True); m_ = (ya + yb) / 2; k_ = len(loops[0])
    out = []
    for q in f:
        j = sorted(i % k_ for i in q); inn = j[0] >= 6 or (j[0] == 5 and False)
        c = np.mean([v[i] for i in q], axis=0); w = np.array([0, c[1] - m_, 0]) if abs(c[1] - m_) > .062 else np.array([0, 0, 1.])
        out += orient(v, [q], (lambda c, w=w, s=-1 if inn else 1: w * s) if not (set(j) <= {5, 6} or set(j) <= {0, 11}) else (lambda c: np.array([0, 0, -1])))
    fa.add(v, out, 'Skin', 'rail')
    rim = loops[-1]; fa.add(rim, orient(rim, [(0, 1, 10, 11), (1, 2, 9, 10), (2, 3, 8, 9), (3, 4, 7, 8), (4, 5, 6, 7)], lambda c: np.array([1, 0, 0])), 'SkinEdge')
    fa.m = [('Bay' if m == 'Skin' and abs(np.mean([fa.v[i][1] for i in q]) - m_) < .074 and np.mean([fa.v[i][2] for i in q]) < zi_(np.mean([fa.v[i][0] for i in q])) + .004 and np.mean([fa.v[i][0] for i in q]) > 8.16 else m) for q, m in zip(fa.f, fa.m)]
    wing.extend(fa)

    # ---------------------------------------------------------------- tail
    fh = lambda z: lin(z, [-.1, .3, 1.0, 1.70], [.105, .085, .05, .022])
    FP = lambda z, x, sd: (x, sd * (.0025 + fh(z) * _shape((x - fin_le(z)) / (fin_te(z) - fin_le(z)))), z)
    fuv = ('fin', 'finR')
    fin = foil_panel(FP, [-.12, 0, .1, .2, .28, .30, .315, .33, .365, .40, .46, .52, .6, .67, .8, .95, 1.1, 1.25, R1], fin_le, lambda z: hru(z) - G, 20, fuv, le=True, ends=(False, True))
    fin.extend(foil_panel(FP, [R1 + G, 1.5, 1.58, 1.62, 1.66, 1.685, 1.70], fin_le, fin_te, 16, fuv, le=True))
    fin.extend(foil_panel(FP, [-.3, R0 - G], lambda z: 13.1, lambda z: 13.75, 6, fuv, ends=(False, True)))
    sp = []                                                 # raised box ahead of the fin, with an air inlet in its front
    for x, w, t in ((10.10, .135, .365), (10.35, .14, .37), (10.9, .13, .352), (11.3, .11, .322), (11.55, .08, .30), (11.75, .04, .285)):
        b_z = up1(x, .1) - .06; sp.append([(x, w * a, b_z + (t - b_z) * c) for a, c in ((-1, 0), (-1, .7), (-.86, .92), (-.55, 1), (.55, 1), (.86, .92), (1, .7), (1, 0))])
    loft(fin, sp, 'Skin', (False, True), 'top')
    v = sp[0]; h_ = [(x + .0, y * .84, max(z - .02, up1(10.1, 0) - .02)) for x, y, z in v]; g_, fg = grid([v, h_]); fin.add(g_, orient(g_, fg, lambda c: np.array([-1, 0, 0])), 'SkinEdge')
    dp = [(x + .28, y, z) for x, y, z in h_]; g_, fg = grid([h_, dp]); fin.add(g_, orient(g_, fg, lambda c: np.array([0, -c[1], up1(10.2, 0) + .05 - c[2]])), 'DuctDark'); fin.add(dp, orient(dp, [tuple(range(8))], lambda c: np.array([-1, 0, 0])), 'DuctDark')
    build('Fin', fin, 'Airframe', 40)
    a, b = np.array((hru(R0), 0, R0)), np.array((hru(R1), 0, R1))
    node('Rudder_hinge', 'Airframe', tuple(a), tuple(b - a), (-1, 0, 0))
    build('Rudder', foil_panel(FP, [R0, .2, .5, .8, 1.1, R1 - G], lambda z: hru(z) + G, fin_te, 8, fuv, bulge=True), 'Rudder_hinge', 40)
    RIG['Rudder'] = dict(axis='local X', min_deg=-25, max_deg=25, positive='trailing edge right')
    zl = [(11.6, -1.05), (11.75, -1.11), (12.3, -1.21), (12.85, -1.30), (13.25, -1.33), (13.35, -1.30), (13.42, -1.23), (13.47, -1.13), (13.57, -.85)]
    vf = lambda x: lin(x, *zip(*zl))
    VP = lambda x, z, sd: (x, sd * (.003 + .032 * min(1, max(0, x - 11.58) / .5, max(0, 13.57 - x) / .22) * min(1, .25 + max(0, z - vf(x)) / .12)), z)
    build('Ventral_Fin', foil_panel(VP, ls(11.62, 13.2, 9) + [13.25, 13.3, 13.35, 13.39, 13.42, 13.45, 13.47, 13.52, 13.56], vf, lambda x: max(lo1(x, .0) + .04, vf(x) + .004), 6, ('side', 'side')), 'Airframe', 40)
    mid = lambda x, y: -.195 - .292 * (y - .2) - .11 * (x - 13.4)
    SP = lambda y, x, sd: (x, y, mid(x, y) + sd * (.003 + lin(y, [.2, 2.06, 2.12], [.036, .014, .003]) * _shape((x - st_le(y)) / (st_te(y) - st_le(y)))))
    stab = foil_panel(SP, [.20, .35, .6, .9, 1.2, 1.5, 1.8, 2.0, 2.06, 2.10, 2.12], st_le, st_te, 20, tb, le=True)

    # ---------------------------------------------------------------- the four turning nozzles: from a round joint in the body's side the walls bend over to the mouth. The front ones end in a box that points aft,
    # the rear ones are cut off at a slant, so their mouth looks outwards as well
    def elbow(N, t=0., ts=(0, .10, .2, .3, .4, .5, .6, .7, .8, .9, 1), k=48):
        """The sections of a nozzle from the joint to the mouth, shrunk by t for its inside."""
        O, I = np.array(N['out']), np.array(N['inn']); c, u = (O + I) / 2, (O - I) / 2; w = np.linalg.norm(u); L = [[] for _ in ts]
        for a in ls(0, 2 * math.pi, k + 1)[:-1]:
            p, q = math.cos(a), math.sin(a); f = (1 + p) / 2; e = (abs(p) ** N['sq'] + abs(q) ** N['sq']) ** (-1 / N['sq'])
            m = c + u * (1 - t / w) * p * e; z = N['mz'] + (N['mh'] - t) * q * e; go, come = (N[g][1] + (N[g][0] - N[g][1]) * f for g in ('go', 'come'))
            A = np.array((N['px'] - (N['r'] - t) * p, N['y1'][1] + (N['y1'][0] - N['y1'][1]) * f ** 1.5 + N['low'] * max(0, -q) * (1 - f), N['pz'] + (N['r'] - t) * q)); D = np.array((m[0] + N['lean'] * (z - N['mz']), m[1], z))
            B, C = A + (0, go, 0), D - np.array((.997, .075, 0)) * come
            for r, h in zip(L, ts):
                r.append(tuple(A * (1 - h) ** 3 + B * 3 * h * (1 - h) ** 2 + C * 3 * h * h * (1 - h) + D * h ** 3))
        return L
    side_of = lambda n: 'noz_top' if n[2] > .72 else 'noz_low' if n[2] < -.72 else 'noz_in' if n[1] < -.3 else 'noz_side'
    noz = {}
    for key, N in (('Front', FRONT), ('Rear', REAR)):
        m = Mesh(); L = elbow(N); inside = elbow(N, .010); root = [(x, N['y0'], z) for x, y, z in L[0]]
        loft(m, [root, L[0]], 'NozzleOuter', (False, False))
        v, f = grid(L, close=True); core, skins = np.mean(L, 1), {}
        for q in orient(v, f, lambda c: c - core[np.argmin(np.linalg.norm(core - c, axis=1))]):
            e = [np.array(v[i]) for i in q]; n = np.cross(e[2] - e[0], e[-1] - e[1]); skins.setdefault(side_of(n / np.linalg.norm(n)), []).append(q)
        o = len(m.v); m.v += v
        for way, q in skins.items():
            m.add([], [tuple(i + o - len(m.v) for i in c) for c in q], 'Skin', way)
        loft(m, inside[1:], 'NozzleInner', (True, False), inward=True)
        v, f = grid([L[-1], inside[-1]], close=True); m.add(v, orient(v, f, lambda c: np.array([1, .4, 0])), 'NozzleOuter')
        for pl, (lo, hi), (dx, dy) in N['vanes']:                    # two bent vanes turn the air round the corner
            for d in (-.003, .003):
                v, f = grid([[(x, y + d, lo) for x, y in pl], [(x + dx, y + dy + d, hi) for x, y in pl]]); m.add(v, orient(v, f, lambda c: np.array([-d * .5, d, 0])), 'NozzleInner')
        lathe(m, (N['px'], N['y0'] + .02, N['pz']), (0, 1, 0), [(0, N['r'] + .006), (N['y1'][1] - N['y0'] - .05, N['r'] + .006), (N['y1'][1] - N['y0'] - .045, N['r'] - .004)], 'MetalDark', 36)      # bearing ring
        noz[key] = m

    def sleeve(x0, x1, N, R, out, zlo, zhi, edge):
        """Fairing on the body's side ahead of a nozzle; its rear edge (z, x) reaches back over the top of the nozzle."""
        L = []; ks = [0, .015, .05, .11, .2, .35, .55, .75, .9, 1]
        for t in ks:
            x = x0 + (x1 - x0) * t; g = min(1, .25 + .75 * (1 - (1 - min(1, t / .2)) ** 2) ** .5); yo_ = lin(t, [0, 1], out); a, b = lin(t, [0, 1], zlo), lin(t, [0, 1], zhi); m_, h = (a + b) / 2, (b - a) / 2 * (.6 + .4 * g); yb_ = side_at(x, m_) - .10
            r = []
            for c in ls(-math.pi / 2, math.pi / 2, 15):
                y = yb_ + (yb_ + .10 + (yo_ - yb_ - .10) * g - yb_) * abs(math.cos(c)) ** .5; z = m_ + h * math.copysign(abs(math.sin(c)) ** .62, math.sin(c)); xx = x
                if t == 1:
                    for _ in range(3):                           # height and width follow the taper at the place where the edge lies
                        xx = lin(z, *zip(*edge)); q = (xx - x0) / (x1 - x0); a, b = (e[0] + (e[1] - e[0]) * q for e in (zlo, zhi)); z = (a + b) / 2 + (b - a) / 2 * math.copysign(abs(math.sin(c)) ** .62, math.sin(c))
                    y = yb_ + (out[0] + (out[1] - out[0]) * q - yb_) * abs(math.cos(c)) ** .5
                r.append((xx, y, z))
            L.append(r)
        L = [r for r, t in zip(L, ks) if t == 1 or max(p[0] for p in r) < min(p[0] for p in L[-1]) - .01]; m = Mesh()
        v, f = grid(L); m.add(v, orient(v, f, lambda c: np.array([0, 1, 0]) if c[1] > np.interp(c[0], [x0, x1], out) - .07 else np.array([0, .15, c[2] - (np.interp(c[0], [x0, x1], zlo) + np.interp(c[0], [x0, x1], zhi)) / 2])), 'Skin', 'sleeve')
        m.add(L[0], orient(L[0], [tuple(range(15))], lambda c: np.array([-1, 0, 0])), 'Skin', 'sleeve')
        back = L[-1]; joint = lambda z: N['px'] - math.sqrt(max(.004, R * R - (z - N['pz']) ** 2)) if z > N['pz'] else N['px'] - R - .16 * (N['pz'] - z)      # below the joint it leaves room for the lowered nozzle
        lip = [(x - .004, y - .010, z + .008 * (1 if z < m_ else -1) * min(1, abs(z - m_) / .1)) for x, y, z in back]; deep = [(min(x - .02, joint(z)), y, z) for x, y, z in lip]; deep = [(a[0], a[1], a[2] + min(1, max(0, (m_ - a[2]) / h - .7) / .2) * .3 * (b[0] - a[0])) for a, b in zip(deep, lip)]
        v, f = grid([back, lip]); m.add(v, orient(v, f, lambda c: np.array([1, 0, 0])), 'SkinEdge')
        v, f = grid([lip, deep]); m.add(v, orient(v, f, lambda c: np.array([0, side_at(c[0], m_) - .1 - c[1], (m_ - c[2]) * 1.5])), 'DuctDark')
        v, f = grid([deep, [(p[0], side_at(min(p[0], 9), p[2]) - .10, p[2]) for p in deep]]); m.add(v, orient(v, f, lambda c: np.array([1, 0, 0])), 'DuctDark')
        return m
    sleeves = sleeve(4.88, 5.77, FRONT, .262, (1.13, 1.215), (-.28, -.43), (.02, .045), [(-.43, 5.69), (-.25, 5.80), (-.10, 5.885), (0, 5.95), (.045, 6.03)])
    sleeves.extend(sleeve(6.54, 7.60, REAR, .303, (.925, .980), (-.50, -.785), (-.08, -.17), [(-.785, 7.51), (-.70, 7.54), (-.52, 7.60), (-.32, 7.695), (-.20, 7.82), (-.17, 7.85)]))

    # ---------------------------------------------------------------- gun pods under the body, the gun in the left one
    px_ = [5.35, 5.6, 5.85, 6.2, 6.8, 7.2, 7.6, 7.9, 8.1, 8.3, 8.36]
    bi, bo = [(.40, -1.255), (.41, -1.29), (.42, -1.325), (.42, -1.36), (.42, -1.42), (.40, -1.39), (.38, -1.355), (.355, -1.29), (.34, -1.23), (.35, -1.13), (.37, -1.09)], [(.72, -1.19), (.73, -1.22), (.74, -1.24), (.735, -1.27), (.74, -1.33), (.725, -1.30), (.71, -1.27), (.69, -1.21), (.665, -1.15), (.585, -1.06), (.55, -1.03)]
    ti, to = [.31, .30, .30, .30, .29, .285, .285, .28, .28, .32, .345], [.63, .63, .62, .62, .61, .60, .60, .595, .59, .55, .53]
    pod = Mesh(); L = []
    c_ = (.53, -1.05)
    for x, r in ((4.985, .012), (4.99, .035), (5.01, .062), (5.06, .10), (5.13, .138)):
        L.append([(x, c_[0] + r * math.cos(a), c_[1] + r * math.sin(a)) for a in (math.radians(d) for d in (165, 195, 225, 243, 260, 277, 295, 330, 5, 20, 90))])
    for x, i, o, a, b in zip(px_, bi, bo, ti, to):
        i, o = np.array(i), np.array(o); A0, B0 = np.array((a, lo1(x, a) + .015)), np.array((b, lo1(x, b) + .015)); mix = lambda p, q, d: p + (q - p) / np.linalg.norm(q - p) * d; e = .045
        L.append([(x, *p) for p in (A0, (A0 + i) / 2, mix(i, A0, e), mix(i, A0, e * .3) * .5 + mix(i, o, e * .3) * .5, mix(i, o, e), (i + o) / 2, mix(o, i, e), mix(o, i, e * .3) * .5 + mix(o, B0, e * .3) * .5, mix(o, B0, e), (o + B0) / 2, B0)])
    loft(pod, L, 'Skin', (True, True), 'pod')
    st = [[(x, *(np.array(a) + np.array((.966, .259)) * d)) for a, d in ((p, -.009), (q, -.006), (q, .006), (p, .009))] for x, p, q in ((5.90, (.70, -1.21), (.71, -1.31)), (6.2, (.695, -1.23), (.757, -1.485)), (6.8, (.695, -1.29), (.767, -1.55)), (7.2, (.675, -1.26), (.737, -1.54)), (7.6, (.625, -1.20), (.692, -1.49)), (7.9, (.57, -1.12), (.64, -1.42)), (8.1, (.525, -1.06), (.60, -1.37)), (8.40, (.46, -.98), (.55, -1.30)))]
    loft(pod, st, 'Skin', (True, True), 'pod')
    lathe(pod, (5.055, .53, -1.05), (-1, 0, 0), [(0, .052), (.072, .050), (.074, .036), (.02, .034), (.02, 0)], 'MetalDark', 14)      # muzzle, or the vent of the right pod
    v = [(5.17, .672, -1.12), (5.345, .712, -1.165), (5.345, .662, -.96), (5.17, .665, -1.0)]; pod.add([(x, y + .012, z) for x, y, z in v], orient(v, [(0, 1, 2, 3)], lambda c: np.array([0, 1, 0])), 'DuctDark')

    for sd in (1, -1):
        T, s = left_right(sd)
        w = Mesh().extend(side_mesh(wing, s)); w.m = [('NavG' if s < 0 else 'NavR') if q == 'NavL' else q for q in w.m]
        build(f'Wing_{T}', w, 'Airframe', 40)

        def control(name, a, b, mesh, lim, note, up=(0, 0, 1)):
            a, b = flip(a, s), flip(b, s); d = np.array(b, float) - np.array(a, float); d = d if d[1] < 0 else -d      # + rotation = trailing edge down
            node(name + '_hinge', 'Airframe', a, tuple(d), up); build(name, side_mesh(mesh, s), name + '_hinge', 40)
            RIG[name] = dict(axis='local X', min_deg=-lim, max_deg=lim, positive=note)
        te, half = 'trailing edge down', lambda x, y: (x, y, (wing_z(x, y, 1) + wing_z(x, y, -1)) / 2)
        control(f'Flap_{T}', half(hfl(Y0), Y0), half(hfl(Y1), Y1), foil_panel(WP, [Y0 + G, 1.0, 1.15, 1.3, 1.5, 1.8, 2.1, Y1 - G * 2], lambda y: hfl(y) + G, wing_te, 10, tb, bulge=True), 25, te)
        control(f'Aileron_{T}', half(hai(YB), YB), half(hai(YC), YC), foil_panel(WP, ls(YB + G, YC - G, 9), lambda y: hai(y) + G, wing_te, 8, tb, bulge=True), 25, te)
        control(f'Stabilator_{T}', (HST, .20, mid(HST, .20)), (HST, 2.0, mid(HST, 2.0)), stab, 15, te)
        m = Mesh(); tube(m, [(HST, .08, mid(HST, .08)), (HST, .24, mid(HST, .24))], [.045, .045], 'MetalDark', 12); build(f'StabShaft_{T}', side_mesh(m, s), 'Airframe')
        build(f'Sleeves_{T}', side_mesh(sleeves, s), 'Airframe', 40); build(f'GunPod_{T}', side_mesh(pod, s), 'Airframe', 35)
        for key, N in (('Front', FRONT), ('Rear', REAR)):
            nm = f'JetNozzle_{key}_{T}'
            node(nm + '_hinge', 'Airframe', (N['px'], s * N['y0'], N['pz']), (0, -1, 0)); build(nm, side_mesh(noz[key], s), nm + '_hinge', 40)      # + turns the end down
            RIG[nm] = dict(axis='local X', open_deg=NOZZLE_DEG)
            node(f'Exhaust_{key}_{T}', nm, (N['inn'][0] - .02, s * (N['inn'][1] + .15), N['pz']))

    # ---------------------------------------------------------------- canopy and cockpit
    build('Windscreen', screen.outer('Glass', uv=False).both(), 'Airframe', 180)
    node('canopy', 'Airframe', (4.40, 0, .95), (0, -1, 0))
    build('CanopyFrame', frame.slab(.022, 'CockpitDark', skip_center=True).both(), 'canopy')
    build('CanopyGlass', glass.outer('Glass', uv=False).both(), 'CanopyFrame', 180)
    RIG['CanopyFrame'] = dict(axis='local X', open_deg=0, slide_back=SLIDE[0], slide_up=SLIDE[1])
    ck, rows = Mesh(), []
    sill = lambda x: lin(x, *zip(*SILL)) - .012
    floor = lambda x: lin(x, [1.98, 2.3, 2.38, 4.40], [.18, .18, .0, .0])
    for x in ls(2.0, 4.39, 26):
        y = min(side_at(x, sill(x)), NOSE(x)[:, 0].max()) if x < 3.95 else max(.1, float(np.interp(-sill(x), -NOSE(x)[:14, 1], NOSE(x)[:14, 0])))
        rows.append([(x, y - .012, sill(x)), (x, y * .92 - .008, sill(x) - .07), (x, y * .84, max(floor(x), lin(x, [3.9, 4.0], [0, .0]))), (x, 0, floor(x))])
    v, f = grid(rows); ck.add(v, orient(v, f, lambda c: np.array([0, -c[1], .5 if c[2] < floor(c[0]) + .05 else 0])), 'CockpitDark')
    for q, d in ((rows[0], 1), (rows[-1], -1)):
        pts = q + [(q[0][0], 0, q[0][2] + (.02 if d < 0 else 0))]; ck.add(pts, orient(pts, [tuple(range(5))], lambda c: np.array([d, 0, 0])), 'CockpitDark')
    dash = [[(x, w * u, z - .05 * u * u) for u in ls(-1, 1, 9)] for x, w, z in ((2.03, .15, .47), (2.2, .25, .485), (2.45, .33, .51), (2.62, .35, .535))]       # shelf between windscreen and instruments
    ck = ck.both(); v, f = grid(dash); ck.add(v, orient(v, f, lambda c: np.array([0, 0, 1])), 'Rubber')
    cock, pilot = crew(EYE)

    def fit(p):
        """Draws the common cockpit in to the Harrier's narrower one."""
        x, y, z = p; w = float(np.interp(min(max(z, .0), .95), NOSE(min(x, 4.3))[:14, 1][::-1], NOSE(min(x, 4.3))[:14, 0][::-1])) - .035 if x < 4.4 else .2
        return (x, max(-w, min(w, y)), max(z, -.02 + .02))
    ck.extend(cock.moved(fit)); pilot = pilot.moved(fit)
    build('Cockpit', ck, 'Airframe', 40)
    node('PilotEye', 'Airframe', EYE); build('Pilot', pilot, 'Airframe', 50)

    # ---------------------------------------------------------------- landing gear: one leg behind the other under the body, an outrigger under each wing
    r, w_ = .325, .200
    NP, NA = (4.62, 0, -.72), (4.885, 0, -1.98 + r)
    ng = Mesh(); u_ = np.array((NA[0] - NP[0] - .12, 0, NA[2] - NP[2] + .10)); N = lambda t, dx=0, dy=0: (NP[0] + u_[0] * t + dx, dy, NP[2] + u_[2] * t)
    tube(ng, [(NP[0], -.052, NP[2]), (NP[0], .052, NP[2])], [.034, .034], 'GearWhite', 12)
    tube(ng, [N(0), N(.45)], [.052, .050], 'GearWhite', 16); tube(ng, [N(.43), N(.48)], [.062, .062], 'MetalDark', 16); tube(ng, [N(.48), N(.70)], [.038, .038], 'Chrome', 12); tube(ng, [N(.66), N(.80)], [.050, .046], 'GearWhite', 14)
    for s in (1, -1):                                                             # trailing fork either side of the wheel
        y = s * (w_ / 2 + .032); tube(ng, [N(.76), (N(.76)[0] - .01, y * .8, N(.76)[2] + .02), (4.74, y, -1.44), (NA[0], y, NA[2])], [.034, .036, .032, .034], 'GearWhite', 10)
        tube(ng, [N(.50, -.045, s * .03), N(.62, -.12, s * .03), N(.75, -.04, s * .03)], [.013, .016, .013], 'GearWhite', 8)
    tube(ng, [(NA[0], -w_ / 2 - .05, NA[2]), (NA[0], w_ / 2 + .05, NA[2])], [.034, .034], 'MetalDark', 12)
    tube(ng, [N(.62, -.12, -.045), N(.62, -.12, .045)], [.016, .016], 'MetalDark', 8)
    tube(ng, [N(.40, -.03), N(.40, -.09)], [.040, .048], 'MetalDark', 14, (True, False)); lathe(ng, N(.40, -.092), (-1, 0, 0), [(-.014, .045), (.004, .030), (.008, 0)], 'LandingLight', 14)
    nw = Mesh(); wheel(nw, NA, r, w_, .175, 8)
    ang = lambda P_, A_, S_: abs(math.degrees(math.atan2(A_[0] - P_[0], P_[2] - A_[2]) - math.atan2(S_[0] - P_[0], P_[2] - S_[2])))
    hinge_open('Gear_Nose', NP, (0, -1, 0), ng, 'gear', ang(NP, NA, (3.705, 0, -.405)), (-1, 0, .3)); track_leg('Gear_Nose')
    node('Wheel_Nose_axle', 'Gear_Nose', NA, (0, -1, 0)); build('Wheel_Nose', nw, 'Wheel_Nose_axle')

    R, W, D2 = .32, .195, .195
    MP, MA = (8.27, 0, -.80), (8.33, 0, -1.98 + R)
    mg = Mesh(); M = lambda t, dx=0, dy=0: (MP[0] + (MA[0] - MP[0]) * t + dx, dy, MP[2] + (MA[2] - MP[2]) * t)
    tube(mg, [(MP[0], -.11, MP[2]), (MP[0], .11, MP[2])], [.045, .045], 'GearWhite', 14)
    tube(mg, [M(0), M(.52)], [.070, .068], 'GearWhite', 18); tube(mg, [M(.50), M(.55)], [.078, .078], 'MetalDark', 18); tube(mg, [M(.55), M(.80)], [.050, .050], 'Chrome', 14); tube(mg, [M(.78), M(1.04)], [.062, .066], 'GearWhite', 14)
    tube(mg, [(MA[0], -D2, MA[2]), (MA[0], D2, MA[2])], [.044, .044], 'GearWhite', 14)
    for y in (-.03, .03):
        tube(mg, [M(.52, -.06, y), M(.70, -.15, y), M(.90, -.055, y)], [.017, .021, .017], 'GearWhite', 8)
    tube(mg, [M(.70, -.15, -.05), M(.70, -.15, .05)], [.020, .020], 'MetalDark', 8)
    for s in (1, -1):
        lathe(mg, (MA[0], s * .055, MA[2]), (0, s, 0), [(0, .06), (0, .14), (.04, .14), (.04, .05)], 'MetalDark', 20); tube(mg, [M(.08, .05, s * .05), M(.5, .075, s * .05), M(.92, .06, s * .045)], [.010] * 3, 'Rubber', 6)
    mw = Mesh()
    for s in (1, -1):
        wheel(mw, (MA[0], s * D2, MA[2]), R, W, .185, 8)
    hinge_open('Gear_Main', MP, (0, -1, 0), mg, 'gear', ang(MP, MA, (9.125, 0, -.72)), (1, 0, .3)); track_leg('Gear_Main')
    node('Wheel_Main_axle', 'Gear_Main', MA, (0, -1, 0)); build('Wheel_Main', mw, 'Wheel_Main_axle')

    ro, wo = .165, .098; yo_ = (Y1 + YA) / 2
    OP, OA = (8.80, yo_, -.46), (8.79, yo_, -1.98 + ro); og = Mesh(); O = lambda t, dx=0, dy=0: (OP[0] + (OA[0] - OP[0]) * t + dx, yo_ + dy, OP[2] + (OA[2] - OP[2]) * t)
    tube(og, [(OP[0], yo_ - .066, OP[2]), (OP[0], yo_ + .066, OP[2])], [.026, .026], 'GearWhite', 12)
    tube(og, [O(0), O(.50)], [.046, .040], 'GearWhite', 14); tube(og, [O(.49), O(.52)], [.047, .047], 'MetalDark', 14); tube(og, [O(.52), O(.74)], [.026, .026], 'Chrome', 12); tube(og, [O(.71), O(.80)], [.036, .034], 'GearWhite', 12)
    for s in (1, -1):
        tube(og, [O(.78), O(.82, 0, s * .050), O(.90, 0, s * .057), O(1, 0, s * .057)], [.020, .018, .012, .013], 'GearWhite', 8); tube(og, [O(.52, .035, s * .016), O(.64, .10, s * .016), O(.76, .032, s * .016)], [.009, .011, .009], 'GearWhite', 6)
    tube(og, [O(1, 0, -.067), O(1, 0, .067)], [.018, .018], 'MetalDark', 10)
    ow = Mesh(); wheel(ow, OA, ro, wo - .012, .085, 5)
    for sd in (1, -1):
        T, s = left_right(sd); n_ = f'Gear_Outrigger_{T}'
        hinge_open(n_, flip(OP, s), (0, -1, 0), side_mesh(og, s), 'gear', 82, (1, 0, .3)); track_leg(n_)
        piston(n_, flip((8.24, yo_, -.415), s), flip(O(.26, -.03), s), .020)
        node(f'Wheel_Outrigger_{T}_axle', n_, flip(OA, s), (0, -1, 0)); build(f'Wheel_Outrigger_{T}', side_mesh(ow, s), f'Wheel_Outrigger_{T}_axle')

    # ---------------------------------------------------------------- fittings
    ft = Mesh()
    top0 = lambda x: up1(x, 0)
    L = [[(x, w * a, top0(x) - .03 + (h + .03) * c) for a, c in ((-1.12, 0), (-1, .75), (-.8, 1), (.8, 1), (1, .75), (1.12, 0))] for x, w, h in ((1.15, .095, .115), (1.17, .105, .135), (1.45, .108, .115), (1.75, .10, .065), (1.93, .085, .01))]
    loft(ft, L, 'Skin', (True, True), 'top')
    lathe(ft, (1.152, 0, top0(1.15) + .055), (-1, 0, 0), [(-.02, .050), (.010, .050), (.010, .042), (.004, .040)], 'MetalDark', 18); lathe(ft, (1.15, 0, top0(1.15) + .055), (-1, 0, 0), [(.004, .040), (.008, 0)], 'Visor', 18)      # infrared camera ahead of the windscreen
    pr = [(3.90, 1.095, .28), (4.3, 1.10, .33), (4.7, 1.095, .375), (5.1, 1.03, .43), (5.5, .95, .47)]               # bolt-on refuelling probe on the left intake
    loft(ft, [[(x, y + (.035 + .035 * k) * math.cos(a), z - .02 * k + (.035 + .06 * k) * math.sin(a)) for a in ls(0, 2 * math.pi, 13)[:-1]] for (x, y, z), k in zip([(3.92, 1.095, .285)] + pr[1:], (.0, .7, 1, .9, .15))], 'Skin2')
    tube(ft, [(3.96, 1.095, .288), (3.82, 1.095, .272)], [.030, .028], 'MetalDark', 12); tube(ft, [(3.83, 1.095, .273), (3.775, 1.095, .267)], [.020, .014], 'Metal', 10)
    for x, up in ((7.75, 1), (2.75, -1), (10.6, -1)):                               # blade aerials
        z0 = (up1(x, 0) if up > 0 else lo1(x, 0)) - up * .015; h0 = .20 if x == 7.75 else .09; q = [(x + a * h0 / .1, k, z0 + up * h) for k in (.007, -.007) for a, h in ((0, 0), (.05, h0), (.085, h0), (.10, 0))]
        ft.add(q, orient(q, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)], (x + .1, 0, z0 + up * .05)), 'Skin2')
    tube(ft, [(2.02, 0, .58), (2.01, 0, .70)], [.006, .005], 'MetalDark', 6); box(ft, (2.03, 0, .72), (.07, .004, .05), 'MetalDark')      # yaw vane in the pilot's view
    for x, up in ((8.05, 1), (9.72, -1)):                                          # beacons
        blob(ft, (x, 0, (up1(x, 0) if up > 0 else lo1(x, 0)) - up * .005), (.055, .04, .05), 'NavR', 12, 7)
    for s in (1, -1):
        blob(ft, (4.50, s * .40, up1(4.5, .40) + .055), (.10, .055, .05), 'Skin2', 14, 8); lathe(ft, (4.42, s * .40, up1(4.5, .40) + .055), (-1, 0, 0), [(-.02, .048), (.02, .044), (.02, .034), (-.02, .030), (-.02, 0)], 'MetalDark', 12)     # cooling air scoops
        blob(ft, (6.05, s * .52, up1(6.05, .52) + .03), (.09, .045, .04), 'Skin2', 12, 7)
        tube(ft, [(1.42, s * (edge(1.42) - .02), .02), (1.36, s * (edge(1.42) + .06), .02)], [.010, .008], 'MetalDark', 8); tube(ft, [(1.36, s * (edge(1.42) + .06), .02), (1.24, s * (edge(1.42) + .06), .02)], [.009, .004], 'Metal', 8)      # air data probes
        lathe(ft, (14.30, s * (side_at(14.3, -.30) - .004), -.30), (0, s, 0), [(-.01, .042), (.010, .040), (.010, .030), (-.005, .028), (-.005, 0)], 'MetalDark', 14)      # reaction control jets that steer the hover
        box(ft, (9.46, s * 4.45, wing_z(9.46, 4.45, -1) - .004), (.16, .09, .02), 'MetalDark', .005); box(ft, (9.46, s * 4.45, wing_z(9.46, 4.45, 1) + .002), (.10, .06, .012), 'MetalDark', .004)
        for y in (1.55,):                                                          # flap drive fairings
            x1 = hfl(y) + .15; loft(ft, [[(x1 - .75 + .75 * t, s * (y + .045 * k * math.cos(a)), wing_z(x1 - .75 + .75 * t, y, -1) + .008 - .045 * k * max(0, -math.sin(a))) for a in ls(0, 2 * math.pi, 13)[:-1]] for t, k in ((0, .08), (.3, .6), (.6, .95), (.78, 1))], 'Skin2')
    box(ft, (14.12, 0, lo1(14.12, 0) - .002), (.12, .10, .02), 'MetalDark', .005); blob(ft, (14.63, 0, -.33), (.03, .022, .02), 'NavR', 8, 5)
    box(ft, (.98, 0, lo1(.98, 0) - .002), (.10, .09, .02), 'MetalDark', .005)
    build('Fittings', ft, 'Airframe')

    # ---------------------------------------------------------------- markings
    D = Decals()
    STAR, CODE, SERIAL, BADGE = (0, 0, .5, .25), (.5, 0, 1, .25), (0, .25, .5, .375), (.5, .25, .75, .5)
    NOSTEP, DANGER, RESCUE = (0, .375, .25, .4375), (.25, .375, .5, .5), (0, .4375, .25, .5)
    D.put(lambda u, v: (8.15 - v, 3.05 - u, wing_z(8.15 - v, 3.05 - u, 1)), -.46, .46, -.23, .23, STAR, (0, 0, 1), 14, 10)
    D.put(lambda u, v: (8.15 - v, -3.05 + u, wing_z(8.15 - v, 3.05 - u, -1)), -.46, .46, -.23, .23, STAR, (0, 0, -1), 14, 10)
    flank = lambda x, z, s: (x, s * side_at(x, z), z)
    fair = lambda x, z, s: (x, s * float(np.interp(x, [4.88, 5.10, 5.77], [1.10, 1.155, 1.225])), z)
    for s in (1, -1):
        d = 1 if s > 0 else -1                             # text reads aft on the left side and forward on the right
        D.put(lambda u, v: fair(5.40 + d * u, -.165 + v, s), -.29, .29, -.145, .145, STAR, (0, s, 0), 6, 4)
        D.put(lambda u, v: flank(1.55 + d * u, .05 + v, s), -.17, .17, -.17, .17, BADGE, (0, s, .1), 6, 6)
        D.put(lambda u, v: flank(3.05 + d * u, .22 + v, s), -.20, .20, -.05, .05, RESCUE, (0, s, .1), 5, 2)
        D.put(lambda u, v: flank(4.35 + d * u, .02 + v, s), -.20, .20, -.10, .10, DANGER, (0, s, .1), 6, 4)
        F_ = lambda x, z: (x, s * FP(z, x, 1)[1], z)
        D.put(lambda u, v: F_(13.18 + d * u, .74 + v), -.40, .40, -.20, .20, CODE, (0, s, 0), 10, 5)
        D.put(lambda u, v: F_(12.95 + d * u, .36 + v), -.34, .34, -.07, .07, SERIAL, (0, s, 0), 10, 2)
        for y in (1.9, 3.5):
            h_ = hfl if y < 2.4 else hai; D.put(lambda u, v: (h_(y) + .14 - v, (y - u * d) * s, wing_z(h_(y) + .14 - v, y - u * d, 1)), -.16, .16, -.04, .04, NOSTEP, (0, 0, 1), 3, 1)
    build('Decals', D.m, 'Airframe', 60)
    L_ = Decals()
    for s in (1, -1):
        for x, z in ((2.05, -.31), (2.85, -.33)):
            L_.put(lambda u, v: flank(x + u, z + v, s), 0, .36, 0, .05, (0, 0, 1, 1), (0, s, .1), 4, 1)
        L_.put(lambda u, v: (13.10 + u * .6, s * FP(1.0 + u, 13.10 + u * .6 + v, 1)[1], 1.0 + u) if False else (13.05 + u + v, s * FP(1.02 + u * 1.1, 13.05 + u + v, 1)[1], 1.02 + u * 1.1), 0, .30, 0, .04, (0, 0, 1, 1), (0, s, 0), 5, 1)
        L_.put(lambda u, v: (8.95 + u, s * (4.47 + v), wing_z(8.95 + u, 4.47 + v, 1)), 0, .28, 0, .035, (0, 0, 1, 1), (0, 0, 1), 5, 1)
    L_.m.m = ['FormationLight'] * len(L_.m.m); L_.m.uv = [None] * len(L_.m.uv)
    build('FormationLights', L_.m, 'Airframe', 60)
    P.save(sys.argv[1], 'rig_av8b.json')


if __name__ == '__main__':
    main()
