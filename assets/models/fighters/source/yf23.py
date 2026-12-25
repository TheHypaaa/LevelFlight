"""Builds the YF-23 in Blender's Python module. Usage: python yf23.py out.blend

The outer shape is in yf23shape.py. It and the landing gear follow measurements of a reference model that is not in the repository."""
import math
import sys
import bpy
import numpy as np
from hull import Atlas, use

ATLAS = Atlas(23.0, 6.68, (16.1, .04, 5.75), 1.40)
CG = 10.9
kit = use(ATLAS, CG)
import yf23shape as F      # noqa: E402
from shape_tools import lin      # noqa: E402
from yf23shape import NOTCH, TIP, WING, YR, aft, edge, edge_z, lower, tip_in, upper, wing_le, wing_te, wing_z      # noqa: E402

up1 = lambda x, y: float(upper(x, abs(y)).ravel()[0])
lo1 = lambda x, y: float(lower(x, abs(y)).ravel()[0])

# ================================================================= outlines of what is cut from the skin
SCREEN = [(2.47, .655), (3.0, .645), (3.63, .665), (3.50, 1.30), (3.4, 2.2), (2.3, 2.2)]                                     # fixed windscreen
GLASS = [(3.585, 1.30), (3.715, .690), (4.2, .715), (4.75, .785), (5.2, .88), (5.5, .985), (5.70, 1.13), (5.7, 2.2), (3.5, 2.2)]
FRAME = [(3.54, 1.24), (3.69, .565), (3.92, .575), (4.71, .68), (5.53, .80), (5.86, .84), (5.74, .93), (6.0, .995), (5.86, 1.055), (6.02, 1.12), (6.02, 2.3), (3.4, 2.3)]
NOSE_DOOR = [(2.27, -.02), (2.27, 0), (2.46, .215), (3.98, .21), (4.15, 0), (4.15, -.02)]
FRONT_BAY = [(4.22, -.02), (4.22, 0), (4.03, .25), (4.235, .50), (7.03, .595), (7.27, .27), (7.09, 0), (7.09, -.02)]
REAR_BAY = [(7.10, -.02), (7.10, 0), (7.285, .27), (7.175, .42), (7.375, .665), (9.4, .71), (11.38, .665), (11.32, .60), (11.41, .48), (11.30, .36), (11.40, .24), (11.24, 0), (11.24, -.02)]
MAIN_DOOR = [(11.39, 1.76), (11.55, 1.54), (13.91, 1.57), (14.08, 1.77), (13.93, 1.94), (11.74, 2.16)]
AUX_IN = [(9.32, 1.78), (9.40, 1.53), (10.30, 1.53), (10.37, 1.78)]
AUX_OUT = [(9.32, 1.78), (10.37, 1.78), (10.30, 2.03), (9.40, 2.03)]
VENT = [(18.20, 1.72), (18.36, 1.50), (18.80, 1.50), (18.95, 1.74), (18.80, 1.98), (18.36, 1.98)]

# intake: how far forward the lip reaches at each distance from the middle, a zigzag
C0, C1, JOIN = .985, 2.425, 8.92
lip = lambda y: lin(y, [C0, 1.05, 1.175, 1.32, 1.61, 1.865, 2.085, 2.36, C1], [8.70, 8.70, 8.865, 8.62, 8.872, 8.62, 8.872, 8.70, 8.70])
# exhaust troughs: inner and outer wall, floor
T0, T1 = 16.10, 17.30
tr_in = lambda x: lin(x, [16.0, 16.5, 17, 18, 18.5, 18.8, 19.3], [.392, .38, .36, .34, .32, .30, .285])
tr_out = lambda x: lin(x, [16.0, 16.5, 18.8, 19.3], [1.25, 1.25, 1.22, 1.215])
tr_floor = lambda x, y: max(-.033, lo1(x, y) + .02)
saw = lambda u, x0, h: x0 + h * abs(((u + 1) * 2) % 1 - .5) * 2      # zigzag across a trough, u = -1 to 1 from the inner to the outer wall
ENG_Y, ENG_Z, ENG_X, ENG_R = .815, .315, 15.40, .335

# wing: hinges of the leading edge flap and of the two surfaces at the back
Y0, YM, YA, Y1, YE = 2.66, 4.20, 5.97, 2.95, 6.30
hte = lambda y: wing_te(y) - lin(y, [2.6, 4.27, 5.97], [.80, .70, .63])
hle = lambda y: wing_le(y) + lin(y, [2.9, 6.3], [.52, .30])

# tailplanes: flat, canted, each turning as one piece. `a` runs from the root (0) to the tip (1), z is the height.
T_ROOT = lambda x: lin(x, [16.24, 16.6, 17, 17.5, 18, 18.5, 19, 19.4, 19.84], [.166, .179, .172, .157, .138, .114, .082, .064, .056]) + .004
T_TOP = 2.235
TAIL_N = np.array([-.0229, 1, -1.0524]) / math.hypot(.0229, 1, 1.0524)        # square to the surface, outwards and down
t_le = lambda a: 16.245 + 2.055 * a
t_te = lambda a: lin(a, [0, .31, 1], [19.835, 20.52, 19.03])
t_half = lambda a: lin(a, [0, .5, 1], [.100, .056, .014])


def tail_at(a, x, sd=0.):
    """Point of the tailplane: sd = 1 on the upper, inner side, -1 on the lower, outer one."""
    z = T_ROOT(x) + (T_TOP - T_ROOT(x)) * a
    t = min(1, max(0, (x - t_le(a)) / (t_te(a) - t_le(a))))
    h = .003 + t_half(a) * min(1, t / .16, (1 - t) / .32)
    p = np.array([x, .0229 * (x - 18) + 1.0524 * z + 2.0212, z]) - TAIL_N * h * sd
    return tuple(p)


END = 19.28                                             # last station on the middle line
EYE = (4.15, 0, 1.0)
SILL = [(2.40, .640), (3.55, .632), (3.72, .567), (3.92, .577), (4.71, .682), (5.53, .802), (5.9, .85)]              # lower edge of the glass and its frame, for the cockpit seen from inside
CORE = 1.147                                            # columns inside this distance run straight back, those outside follow the wing root
COL_UP = [0, .06, .12, .18, .24, .30, .345, .39, .43, .48, .53, .58, .63, .68, .73, .79, .85, .91, .97, 1.03, 1.09]
OUT_UP = [0, .045, .10, .16, .22, .28, .34, .40, .46, .52, .58, .64, .70, .76, .82, .88, .94, 1]
COL_LOW = [0, .10, .20, .30, .37, .43, .48, .53, .58, .62, .66, .70, .73, .77, .81, .85, .89, .93, .96, C0, 1.01, 1.035, 1.06, 1.09, 1.12]
OUT_LOW = [1.175, 1.21, 1.26, 1.32, 1.38, 1.44, 1.50, 1.56, 1.61, 1.66, 1.71, 1.76, 1.81, 1.865, 1.93, 1.99, 2.04, 2.085, 2.13, 2.17, 2.21, 2.25, 2.29, 2.33, 2.36, 2.39, C1, YR]


def field(x):
    """Negative inside the body, for the cockpit script."""
    return lambda y, z: np.where(np.abs(y) > edge(x), 1., np.maximum(z - np.ravel(upper(x, np.abs(y))), np.ravel(lower(x, np.abs(y))) - z))


def cols_up(x):
    e = edge(x)
    if x <= WING:
        return [c / CORE * e for c in COL_UP] + [e] * (len(OUT_UP) + 1)
    d = min((e - CORE) * .3, lin(x, [7.1, 7.6, 15.0, 15.9, NOTCH], [0, .08, .08, .06, edge(NOTCH) - tip_in(NOTCH)]) if x < NOTCH else e - tip_in(x))
    return COL_UP + [CORE + (e - d - CORE) * u for u in OUT_UP] + [e]


def cols_low(x):
    e = edge(x)
    if x <= WING:
        return [c / CORE * e for c in COL_LOW] + [e] * (len(OUT_LOW) + 1)
    return COL_LOW + [CORE] + [CORE + (c - CORE) * (e - CORE) / (YR - CORE) for c in OUT_LOW]


def main():
    import parts as P
    from parts import (Decals, Mesh, RIG, Wound, blob, box, build, burner, crew, flip, foil_panel, grid, hinge_open, lathe,
                       left_right, loft, ls, merged, node, orient, pair, piston, seg, side_mesh, swing, track_leg, tube, wheel)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    node('YF23'); node('Airframe', 'YF23'); node('gear', 'Airframe')

    # ---------------------------------------------------------------- hull skins: rows run aft, points from the middle outwards above and inwards below
    REAR = 17.5
    fore = [0.004, .03, .08, .15, .25, .4, .6, .8, 1.0, 1.2, 1.4, 1.6, 1.85, 2.1, 2.3] + seg((2.5, 3.0, 10), (3.0, 3.5, 5), (3.5, 5.0, 14), (5.0, 7.1, 13))
    lead = [7.13, 7.17, 7.23, 7.3, 7.4, 7.5, 7.633, 7.75, 7.87, 7.985, 8.1, 8.237, 8.35, 8.47, 8.6, 8.76, JOIN]
    xu = fore + lead + seg((9.1, 15.5, 36), (15.67, 16.6, 14), (16.75, REAR, 6))
    xl = seg((JOIN, 9.3, 5), (9.3, 15.5, 34), (15.67, 16.6, 14), (16.75, REAR, 6))

    def slanted(cols, height, steps):
        """Rows that turn gradually from square across the body to its W-shaped rear edge."""
        rows = []
        for t in ls(0, 1, steps)[1:]:
            x0 = REAR + (19.85 - REAR) * t; ys = cols(x0)
            for _ in range(2):
                xs = [REAR + (aft(y) - REAR) * t for y in ys]; ys = [cols(x)[j] for j, x in enumerate(xs)]
            rows.append([(x, y, float(np.ravel(height(x, y))[0])) for x, y in zip(xs, ys)])
        return rows
    rowu = lambda x: [(x, y, float(z)) for y, z in zip(cols_up(x), np.ravel(upper(x, np.array(cols_up(x)))))]
    top = [rowu(x) for x in xu] + slanted(cols_up, upper, 16)

    def under_z(x, y):
        """Underside behind the intake lip; beside the lip the engine trunk swells out of the body within a short way."""
        ys = np.atleast_1d(np.asarray(y, float)); z = lower(x, ys)
        if x < 9.4:
            r = np.ravel(lower(x, ys, False)); k = np.clip((x - JOIN) / .45, 0, 1); k = k * k * (3 - 2 * k)
            out = np.clip(np.maximum(C0 + .02 - ys, ys - C1 + .02) / .02, 0, 1); z = z + (r - z) * out * (1 - k)
        return np.ravel(z)
    rowl = lambda x, h: [(x, y, float(z)) for y, z in zip(cols_low(x), h(x, np.array(cols_low(x))))][::-1]
    front = [rowl(x, lambda x, y: np.ravel(lower(x, y, False))) for x in fore + lead]
    rear = [rowl(x, under_z) for x in xl] + [r[::-1] for r in slanted(cols_low, lower, 16)]
    skin, belly = Wound(), Wound()
    skin.sheet(top, lambda c: 'side' if 2.3 < c[0] < 7.7 and .27 < c[1] < .97 * edge(c[0]) and c[2] > .1 and c[1] < .9 else 'top')
    belly.sheet(front, 'bot'); belly.sheet(rear, 'bot')
    # nacelle between the raked lip and the station where the trunk joins the body
    cy = [y for y in cols_low(JOIN) if C0 - 1e-6 <= y <= C1 + 1e-6][::-1]
    cz = [float(v) for v in under_z(JOIN, np.array(cy))]; roof = lambda x, y: float(np.ravel(lower(x, y, False))[0])
    cz[0], cz[-1] = roof(JOIN, cy[0]) + .004, roof(JOIN, cy[-1]) + .004
    belly.sheet([[(lip(y) + (JOIN - lip(y)) * t, y, z if 0 < j < len(cy) - 1 else roof(lip(y) + (JOIN - lip(y)) * t, y) + .004) for j, (y, z) in enumerate(zip(cy, cz))] for t in (0, .5, 1)], 'bot')

    hull = Mesh()
    screen, glass = skin.cut(SCREEN, 'xz'), skin.cut(GLASS, 'xz')
    frame = skin.cut(FRAME, 'xz')
    down, above = (lambda c, n: n.z < -.05), (lambda c, n: n.z > .02)
    trough = [(saw(u, T0 - .04, .11), ENG_Y + .429 * u) for u in ls(-1, 1, 9)] + [(x, tr_out(x)) for x in (16.5, 18.8, 20.2)] + [(x, tr_in(x)) for x in (20.2, 18.8, 18.5, 18.0, 17.0, 16.5)]
    skin.cut(trough, 'xy', above)
    aux = {'In': skin.cut(AUX_IN, 'xy', above), 'Out': skin.cut(AUX_OUT, 'xy', above)}
    nose_bay, bays = belly.cut(NOSE_DOOR, 'xy', down), {'Front': belly.cut(FRONT_BAY, 'xy', down), 'Rear': belly.cut(REAR_BAY, 'xy', down)}
    main_bay, vent = belly.cut(MAIN_DOOR, 'xy', down), belly.cut(VENT, 'xy', down)
    hull.extend(skin.rest()); hull.extend(belly.rest())
    NR = lambda x: lin(x, [2.3, 2.74, 2.90, 2.97, 4.2], [.19, .19, .10, .02, -.04])
    MR = lambda x, y: min(.42, up1(x, y) - .03)
    hull.extend(nose_bay.cavity(lambda p: (p[0] - (.05 if p[0] < 2.6 else 0), p[1], NR(p[0])), 'Bay'))
    BAY_TOP = {'Front': -.06, 'Rear': .10}
    for k, q in bays.items():
        hull.extend(q.cavity(lambda p: (p[0], p[1], BAY_TOP[k]), 'Bay'))
    hull.extend(main_bay.cavity(lambda p: (p[0], p[1], MR(p[0], p[1])), 'Bay'))
    hull.extend(merged(*aux.values()).cavity(lambda p: (p[0], p[1], .02), 'DuctDark', 'Hot'))
    hull.extend(vent.cavity(lambda p: (p[0], p[1], p[2] + .035), 'MetalDark', 'Hot'))
    det = Mesh()
    for x in ls(2.75, 3.95, 7):                              # frames, pipes and launch rails in the bays
        box(det, (x, .10, NR(x) - .012), (.03, .20, .022), 'Bay')
    for x in ls(11.75, 13.75, 9):
        w = lin(x, [11.74, 13.93], [2.16, 1.94]) - .02
        rows = [[(x + d, y, MR(x, y) - h) for y in ls(1.57, w, 5)] for d, h in ((-.018, 0), (-.018, .025), (.018, .025), (.018, 0))]
        v, f = grid(rows); det.add(v, orient(v, f, lambda c: np.array([(c[0] - x) * 9, 0, -.2])), 'Bay')
    for k, (a, b, w) in {'Front': (4.35, 6.95, .5), 'Rear': (7.5, 11.2, .66)}.items():
        z = BAY_TOP[k]
        for x in ls(a, b, 9 if k == 'Front' else 12):
            box(det, (x, w / 2, z - .012), (.04, w, .024), 'Bay')
        for d in (.03, .075):
            tube(det, [(a, w - .02, z - d), (b, w - .02, z - d)], [.011, .011], 'Chrome', 6)
        for x in (a + (b - a) * .28, a + (b - a) * .72):       # arms that swing the missiles out
            box(det, (x, .33 if k == 'Rear' else .27, z - .05), (.50, .075, .07), 'MetalDark', .012); box(det, (x, .33 if k == 'Rear' else .27, z - .095), (.16, .12, .03), 'Metal', .008)
    hull.extend(det)

    # intake: inner wall and roof of the duct, closed far inside
    C = np.array([1.70, -.33]); ring_ = np.array(list(zip(cy, cz)))
    d_ = np.gradient(ring_, axis=0); nrm = np.c_[-d_[:, 1], d_[:, 0]]; nrm /= np.linalg.norm(nrm, axis=1)[:, None]
    nrm *= np.sign(((C - ring_) * nrm).sum(1))[:, None]; thin = np.r_[.2, .7, np.ones(len(cy) - 4), .7, .2][:, None]
    inner = lambda d: ring_ + nrm * d * thin
    lips = [[(lip(y), y, z) for y, z in zip(cy, cz)], [(lip(y) - .004, *q) for y, q in zip(cy, inner(.018))], [(lip(y) + .008, *q) for y, q in zip(cy, inner(.038))]]
    v, f = grid(lips); hull.add(v, orient(v, f, lambda c: np.array([-1, 0, 0])), 'SkinEdge')
    duct = [lips[-1], [(lip(y) + .16, C[0] + (q[0] - C[0]) * .985, C[1] + .01 + (q[1] - C[1]) * .985) for y, q in zip(cy, inner(.05))], [(9.3, C[0] + (q[0] - C[0]) * .93, C[1] + .05 + (q[1] - C[1]) * .93) for q in inner(.055)], [(10.3, C[0] + (q[0] - C[0]) * .82, C[1] + .10 + (q[1] - C[1]) * .80) for q in inner(.055)]]
    v, f = grid(duct); hull.add(v, orient(v, f, lambda c: np.array([0, C[0] - c[1], C[1] - c[2]])), 'Duct')
    for xs, mat, mode in ((seg((7.855, 7.95, 5), (7.95, 8.3, 6), (8.3, JOIN, 6)), 'Skin', 'bot'), (ls(JOIN, 10.3, 8), 'Duct', None)):      # keel that keeps slow air out of the intake
        rows = []
        for x in xs:
            m_, w, d = F.keel(x); rows.append([(x, m_ + w * u, roof(x, m_ + w * u) + .003 - (d + .003) * (1 - abs(u) ** 1.6)) for u in [math.copysign(abs(q) ** .8, q) for q in ls(-1, 1, 17)]])
        v, f = grid(rows); hull.add(v, orient(v, f, lambda c: np.array([0, 0, -1])), mat, mode)
    v, f = grid([[(x, y, roof(x, y) - .002) for y in ls(C0 - .05, C1 + .03, 40)] for x in ls(JOIN - .005, 10.32, 9)]); hull.add(v, orient(v, f, lambda c: np.array([0, 0, -1])), 'Duct')
    v, f = grid([duct[-1], [(10.3, y, roof(10.3, y)) for _, y, _z in duct[-1]]]); hull.add(v, orient(v, f, lambda c: np.array([-1, 0, 0])), 'Hot')

    # exhaust troughs: walls and floor, then the rear edge that closes the body
    xs = seg((T0, 17.4, 9), (17.4, 18.7, 7))
    tail_rows = [[(17.4 + (aft(y) - 17.4) * t, y) for y in [tr_in(18.8 if t > .5 else 18)] + [.40, .5, .62, .73, .85, 1.0, 1.12] + [tr_out(18.8)]] for t in ls(0, 1, 12)]
    for r in tail_rows:
        r[0], r[-1] = (r[0][0], tr_in(r[0][0])), (r[-1][0], tr_out(r[-1][0]))
    flat = [[(x, y, tr_floor(x, y)) for x, y in r] for r in [[(x, tr_in(x) + (tr_out(x) - tr_in(x)) * (y - .34) / .88) for y in [.34, .40, .5, .62, .73, .85, 1.0, 1.12, 1.22]] for x in ls(T0 - .02, 17.4, 8)[:-1]] + tail_rows]
    v, f = grid(flat); hull.add(v, orient(v, f, lambda c: np.array([0, 0, 1])), 'NozzleInner')
    for k, wall, s in ((0, tr_in, 1), (-1, tr_out, -1)):
        line = [r[k] for r in flat]
        v, f = grid([[(x, y, max(z, up1(x, y) + .001)) for x, y, z in line], line]); hull.add(v, orient(v, f, lambda c: np.array([0, s, 0])), 'NozzleInner')
    ys = sorted([y for y in COL_UP if y < .28] + [.285, .2851, .40, .55, .73, .85, 1.0, 1.1, 1.215, 1.2151, 1.35, 1.5, 1.65, 1.8, 1.95, 2.0, 2.05, 2.1, 2.137])
    hi = lambda y: tr_floor(aft(y), y) if .285 < y < 1.2151 else up1(aft(y), y)
    v, f = grid([[(aft(y) - .001, y, hi(y)) for y in ys], [(aft(y) - .001, y, min(lo1(aft(y), y), hi(y) - .001)) for y in ys]]); hull.add(v, orient(v, f, lambda c: np.array([1, 0, 0])), 'SkinEdge')
    build('Hull', pair(hull), 'Airframe', 40)

    # ---------------------------------------------------------------- doors
    near = lambda pan, x, y: min(pan.v, key=lambda p: math.dist(p[:2], (x, y)))[2]
    leaf = nose_bay.slab(.020, 'Bay', skip_center=True).both()                # the nose door is one piece, hinged on the right
    hinge_open('GearDoor_Nose', (2.46, -.217, near(nose_bay, 2.46, .215) + .002), (1.52, .005, near(nose_bay, 3.98, .21) - near(nose_bay, 2.46, .215)), leaf, 'gear', 88, (0, -1, -.5))
    for sd in (1, -1):
        T, s = left_right(sd)
        za, zb = near(main_bay, 11.74, 2.16), near(main_bay, 13.93, 1.94)
        hinge_open(f'GearDoor_Main_{T}', flip((11.74, 2.166, za), s), flip((2.19, -.22, zb - za), s), side_mesh(main_bay.slab(.016, 'Bay'), s), 'gear', 74, (0, s, -.4))
        for k, y, w in (('In', 1.53, -1), ('Out', 2.03, 1)):                   # spring-loaded air doors on top, open with the wheels down
            z0, z1 = near(aux[k], 9.40, y), near(aux[k], 10.30, y)
            hinge_open(f'GearDoor_Aux{k}_{T}', flip((9.40, y, z0), s), (.9, 0, z1 - z0), side_mesh(aux[k].slab(.014, 'Bay'), s), 'gear', 34, (0, s * w, 1))
        for k, (a, b, y0, y1) in {'Front': (4.235, 7.03, .50, .595), 'Rear': (7.375, 11.38, .69, .69)}.items():
            q = bays[k]; za, zb = near(q, a, y0), near(q, b, y1)
            hinge_open(f'WeaponDoor_{k}_{T}', flip((a, y0 + .004, za), s), flip((b - a, y1 - y0, zb - za), s), side_mesh(q.slab(.022, 'Bay'), s), 'Airframe', 95, (0, s, -.5))

    # ---------------------------------------------------------------- wings and tail
    tb, G = ('top', 'bot'), .007
    WP = lambda y, x, sd: (x, y, wing_z(x, y, sd))
    wing = Mesh()
    wing.extend(foil_panel(WP, [YR - .004, Y0 - G], wing_le, wing_te, 26, tb, le=True, ends=(False, True)))
    wing.extend(foil_panel(WP, ls(Y0 - G, Y1 - G, 4), wing_le, lambda y: hte(y) - G, 22, tb, le=True, ends=(False, True)))
    wing.extend(foil_panel(WP, ls(Y1 - G, YA + G, 20), lambda y: hle(y) + G, lambda y: hte(y) - G, 18, tb, ends=(False, True)))
    wing.extend(foil_panel(WP, ls(YA + G, YE + G, 4), lambda y: hle(y) + G, wing_te, 16, tb))
    wing.extend(foil_panel(WP, [YE + G, 6.45, 6.56, 6.61, TIP], wing_le, wing_te, 18, tb, le=True))
    box(wing, (11.78, 6.628, .034), (.20, .03, .022), 'NavL', .006)
    fin = foil_panel(lambda a, x, sd: tail_at(a, x, sd), [0, .04, .1, .18, .25, .31, .38, .46, .55, .64, .73, .82, .9, .96, 1], t_le, t_te, 26, ('finR', 'fin'), le=True)

    # engines: burner far inside, a duct that turns from round to flat, and the three plates over each trough
    eng = Mesh()
    burner(eng, ENG_X, ENG_Y, ENG_Z, ENG_R, .9)
    n = 48
    def mouth(x, t):
        r_ = []
        for i in range(n):
            a = 2 * math.pi * (i + .5) / n; c, q = math.cos(a), math.sin(a); k = max(abs(c), abs(q))
            sq = (ENG_Y + (tr_out(x) - tr_in(x)) / 2 * c / k, .30 + (.335 - .07 * max(0, abs(c / k) - .8)) * q / k); ro = (ENG_Y + ENG_R * c, ENG_Z + ENG_R * q)
            r_.append((x, ro[0] + (sq[0] - ro[0]) * t, ro[1] + (sq[1] - ro[1]) * t))
        return r_
    v, f = grid([mouth(ENG_X, 0), mouth(15.55, .35), mouth(15.75, .8), mouth(15.9, 1), mouth(T0 + .02, 1)], close=True)
    eng.add(v, orient(v, f, lambda c: np.array([0, ENG_Y - c[1], .30 - c[2]])), 'Hot')
    lat = lambda y, x: (y - (tr_in(x) + tr_out(x)) / 2) / (tr_out(x) - tr_in(x)) * 2                    # -1 at the inner wall, 1 at the outer one
    PLATES = [  # front edge, rear edge, height by station, how far the sides droop, material
        (lambda u: T0 - .08, lambda u: saw(u, 16.40, .10) + .02, None, 0, 'NozzleOuter'),
        (lambda u: saw(u, 16.40, .10), lambda u: 17.28 - .29 * abs(u), ([16.4, 16.7, 17.0, 17.3], [.595, .52, .44, .352]), .045, 'NozzleOuter'),
        (lambda u: 16.8, lambda u: 17.48 - .31 * abs(u), ([16.8, 17.17, 17.5], [.40, .345, .285]), .035, 'NozzleOuter')]
    for x0, x1, h, droop, mat in PLATES:
        us = ls(-1, 1, 33)
        def at(u, t, dz, sq):
            x = x0(u) + (x1(u) - x0(u)) * t; m_ = (tr_in(x) + tr_out(x)) / 2; w = (tr_out(x) - tr_in(x)) / 2 - .004
            z = lin(x, *h) - droop * abs(u) ** 3 if h else lin(x, [T0 + .08, 16.5], [up1(min(x, T0 + .08), m_ + w * u) - .010, .588 - .05 * abs(u) ** 3])
            return (x, m_ + w * u * sq, z - dz)
        a_, b_ = ([[at(u, t, d, 1) for u in us] for t in ls(0, 1, 8)] for d in (0, .022))
        for rows, m_, up in ((a_, mat, 1), (b_, 'Hot', -1)):
            v, f = grid(rows); eng.add(v, orient(v, f, lambda c: np.array([0, 0, up])), m_)
        v, f = grid([a_[-1], b_[-1]]); eng.add(v, orient(v, f, lambda c: np.array([1, 0, 0])), 'NozzleInner')
    for sd in (1, -1):
        T, s = left_right(sd)
        w = Mesh().extend(side_mesh(wing, s)); w.m = [('NavG' if s < 0 else 'NavR') if q == 'NavL' else q for q in w.m]
        build(f'Wing_{T}', w, 'Airframe', 40)

        def control(name, a, b, mesh, lim, note, up=(0, 0, 1)):
            a, b = flip(a, s), flip(b, s); d = np.array(b, float) - np.array(a, float); d = d if d[1] < 0 else -d      # + rotation = trailing edge down
            node(name + '_hinge', 'Airframe', a, tuple(d), up); build(name, side_mesh(mesh, s), name + '_hinge', 40)
            RIG[name] = dict(axis='local X', min_deg=-lim, max_deg=lim, positive=note)
        te, mid = 'trailing edge down', lambda x, y: (x, y, (wing_z(x, y, 1) + wing_z(x, y, -1)) / 2)
        strip = lambda a, b, n_: foil_panel(WP, ls(a, b, n_), lambda y: hte(y) + G, wing_te, 9, tb, bulge=True)
        control(f'Flaperon_{T}', mid(hte(Y0), Y0), mid(hte(YM), YM), strip(Y0 + G, YM - G, 9), 25, te)
        control(f'Aileron_{T}', mid(hte(YM), YM), mid(hte(YA), YA), strip(YM + G, YA - G, 10), 25, te)
        control(f'LEFlap_{T}', mid(hle(Y1), Y1), mid(hle(YE), YE), foil_panel(WP, ls(Y1 + G, YE - G, 18), wing_le, hle, 9, tb, le=True), 30, 'leading edge UP (use negative to droop)')
        control(f'Ruddervator_{T}', tail_at(0, 18.35), tail_at(1, 18.35), fin, 25, te)
        m = Mesh(); a, b = np.array(tail_at(0, 18.35)), np.array(tail_at(.05, 18.35)); tube(m, [tuple(a - (b - a) * .8), tuple(b)], [.05, .05], 'MetalDark', 12); build(f'StabShaft_{T}', side_mesh(m, s), 'Airframe')
        build(f'Engine_{T}', side_mesh(eng, s), 'Airframe', 40)
        node(f'Exhaust_{T}', 'Airframe', flip((17.45, ENG_Y, .13), s))

    # ---------------------------------------------------------------- canopy and cockpit
    build('Windscreen', screen.outer('Glass', uv=False).both(), 'Airframe', 180)
    node('canopy', 'Airframe', (5.98, 0, 1.0), (0, -1, 0))
    build('CanopyFrame', frame.slab(.028, 'CockpitDark', skip_center=True).both(), 'canopy')
    build('CanopyGlass', glass.outer('Glass', uv=False).both(), 'CanopyFrame', 180)
    RIG['CanopyFrame'] = dict(axis='local X', open_deg=38)
    ck, rows = Mesh(), []
    sill = lambda x: lin(x, [2.47, 3.0, 3.63, 3.92, 4.71, 5.53, 5.80], [.648, .638, .60, .572, .676, .796, .83])
    floor = lambda x: lin(x, [2.47, 2.86, 2.93, 5.8], [.30, .30, .06, .06])
    for x in ls(2.48, 5.78, 26):
        yy = np.linspace(.02, edge(x), 300); hh = np.ravel(upper(x, yy)); y = float(yy[np.argmin(np.abs(hh - sill(x)))]) if hh[0] > sill(x) else .03
        rows.append([(x, y - .010, sill(x)), (x, y * .90, sill(x) - .07), (x, y * .82, floor(x)), (x, 0, floor(x))])
    v, f = grid(rows); ck.add(v, orient(v, f, lambda c: np.array([0, -c[1], .5 if c[2] < floor(c[0]) + .05 else 0])), 'CockpitDark')
    for q, d in ((rows[0], 1), (rows[-1], -1)):
        pts = q + [(q[0][0], 0, q[0][2] if d > 0 else 1.05)]; ck.add(pts, orient(pts, [tuple(range(5))], lambda c: np.array([d, 0, 0])), 'CockpitDark')
    dash = [[(x, w * u, z - .05 * u * u) for u in ls(-1, 1, 9)] for x, w, z in ((2.50, .10, .652), (2.7, .30, .66), (3.0, .38, .675), (3.35, .42, .71))]       # shelf between windscreen and instruments
    ck = ck.both(); v, f = grid(dash); ck.add(v, orient(v, f, lambda c: np.array([0, 0, 1])), 'Rubber')
    cock, pilot = crew(EYE); ck.extend(cock)
    box(ck, (5.45, 0, .66), (.56, .60, .36), 'CockpitDark', .05)
    for y in (-.13, .13):
        box(ck, (5.40, y, .865), (.34, .16, .05), 'Cockpit', .015)
    build('Cockpit', ck, 'Airframe', 40)
    node('PilotEye', 'Airframe', EYE); build('Pilot', pilot, 'Airframe', 50)

    # ---------------------------------------------------------------- landing gear: main legs fold aft, the nose leg forward
    R, W = .4075, .257
    GP, AX = (11.80, 1.84, .05), (12.24, 1.828, -1.98 + R)
    ax, deg, stow = swing(GP, AX, (13.46, 1.725, -.05))
    mg, arm = Mesh(), AX[1] + W / 2 + .036
    S = lambda z, dx=0, dy=0: (GP[0] + dx, GP[1] + dy, z)
    tube(mg, [(GP[0], GP[1] - .16, GP[2]), (GP[0], GP[1] + .16, GP[2])], [.05, .05], 'GearWhite', 14)
    tube(mg, [S(.05), S(-.42), S(-.74)], [.082, .080, .080], 'GearWhite', 18)
    tube(mg, [S(-.70), S(-.75)], [.096, .096], 'MetalDark', 18)
    tube(mg, [S(-.75), S(-1.00)], [.092, .092], 'GearWhite', 18)
    tube(mg, [S(-.98), S(-1.13)], [.062, .062], 'Chrome', 14)
    tube(mg, [S(-1.09), S(-1.21)], [.074, .064], 'GearWhite', 14)
    tube(mg, [(11.72, 1.80, -1.19), (11.72, arm + .02, -1.19)], [.044, .044], 'GearWhite', 12); tube(mg, [S(-1.19), (11.72, 1.84, -1.19)], [.046, .044], 'GearWhite', 12)
    loft(mg, [[(x + nx * h, arm + dy, z + nz * h) for dy, h in ((-.027, .5 * t), (.027, .5 * t), (.027, -.5 * t), (-.027, -.5 * t))] for x, z, nx, nz, t in      # curved trailing arm outside the wheel
              ((11.69, -1.21, 0, 1, .08), (11.80, -1.215, .05, 1, .11), (11.97, -1.275, .3, .95, .12), (12.11, -1.38, .6, .8, .115), (12.20, -1.49, .85, .5, .11), (12.27, -1.60, .9, .4, .10))], 'GearWhite')
    tube(mg, [(AX[0], arm + .034, AX[2]), (AX[0], AX[1], AX[2])], [.055, .055], 'GearWhite', 14)
    for y in (1.77, 1.90):                                                       # scissor link ahead of the leg
        tube(mg, [(11.72, y, -.80), (11.57, y, -.95), (11.56, y, -.99), (11.64, y, -1.22)], [.026, .032, .032, .026], 'GearWhite', 8)
    tube(mg, [(11.565, 1.735, -.97), (11.565, 1.935, -.97)], [.026, .026], 'MetalDark', 8); box(mg, (11.725, 1.835, -.82), (.07, .18, .08), 'GearWhite', .012)
    lathe(mg, (AX[0], AX[1] + .10, AX[2]), (0, 1, 0), [(0, .07), (0, .165), (.045, .165), (.045, .06)], 'MetalDark', 20)
    tube(mg, [(11.74, 1.90, -.16), (11.73, 1.90, -.72), (11.76, 1.93, -1.10), (11.95, arm, -1.17), (12.20, arm - .01, -1.42)], [.011] * 5, 'Rubber', 6)
    mw = Mesh(); wheel(mw, AX, R, W, .20, 7)

    r, w_ = .287, .174
    NP, NA = (3.99, 0, -.315), (3.839, 0, -1.98 + r)
    ng = Mesh(); N = lambda t, dx=0, dy=0: (NP[0] + (NA[0] - NP[0]) * t + dx, dy, NP[2] + (NA[2] - NP[2]) * t)
    tube(ng, [(NP[0], -.115, NP[2]), (NP[0], .115, NP[2])], [.036, .036], 'GearWhite', 12)
    tube(ng, [N(0), N(.40)], [.058, .056], 'GearWhite', 16); tube(ng, [N(.38), N(.42)], [.070, .070], 'MetalDark', 16)
    tube(ng, [N(.42), N(.56)], [.066, .066], 'GearWhite', 16); tube(ng, [N(.55), N(.66)], [.042, .042], 'Chrome', 12); tube(ng, [N(.63), N(.72)], [.055, .050], 'GearWhite', 14)
    ya = w_ / 2 + .035
    tube(ng, [N(.70), (3.875, .06, -1.315), (3.862, ya, -1.40), (3.845, ya, -1.58), (NA[0], ya, NA[2])], [.045, .040, .034, .032, .036], 'GearWhite', 10)      # one arm, left of the wheel
    tube(ng, [(NA[0], ya + .025, NA[2]), (NA[0], 0, NA[2])], [.036, .036], 'MetalDark', 12)
    for y in (-.035, .035):
        tube(ng, [N(.47, -.05, y), N(.57, -.135, y), N(.585, -.135, y), N(.69, -.045, y)], [.014, .016, .016, .014], 'GearWhite', 8)
    tube(ng, [N(.578, -.137, -.05), N(.578, -.137, .05)], [.018, .018], 'MetalDark', 8)
    for y in (.080, -.080):                                                      # landing and taxi lights
        tube(ng, [N(.30, -.03, y), N(.30, -.085, y)], [.040, .046], 'MetalDark', 14, (True, False)); lathe(ng, N(.30, -.087, y), (-1, 0, 0), [(-.014, .043), (.004, .028), (.008, 0)], 'LandingLight', 14)
        tube(ng, [N(.30), N(.30, -.03, y)], [.018, .018], 'GearWhite', 8)
    tube(ng, [N(.15), N(.15, 0, -.165)], [.020, .020], 'GearWhite', 8)
    nw = Mesh(); wheel(nw, NA, r, w_, .145, 6)
    for sd in (1, -1):
        T, s = left_right(sd); n_ = f'Gear_Main_{T}'
        hinge_open(n_, flip(GP, s), flip(ax, s) if s > 0 else (-ax[0], ax[1], -ax[2]), side_mesh(mg, s), 'gear', deg, tuple(np.array(flip(stow, s)) - np.array(flip(AX, s))))
        track_leg(n_)
        piston(n_, flip((12.95, 1.985, .08), s), flip((GP[0] + .05, 1.965, -.27), s), .030)
        node(f'Wheel_Main_{T}_axle', n_, flip(AX, s), (0, -1, 0)); build(f'Wheel_Main_{T}', side_mesh(mw, s), f'Wheel_Main_{T}_axle')
    LN = math.dist(NP, NA); back = math.degrees(math.atan2(NA[0] - NP[0], NP[2] - NA[2]))      # angle that brings the wheel up to its place ahead of the leg
    turn = 90 + back + math.degrees(math.asin((-.125 - NP[2]) / LN))
    hinge_open('Gear_Nose', NP, (0, -1, 0), ng, 'gear', turn, (-1, 0, .3)); track_leg('Gear_Nose')
    piston('Gear_Nose', (3.16, -.165, -.19), N(.15, 0, -.165), .024)
    node('Wheel_Nose_axle', 'Gear_Nose', NA, (0, -1, 0)); build('Wheel_Nose', nw, 'Wheel_Nose_axle')

    # ---------------------------------------------------------------- fittings
    ft = Mesh()
    for s in (1, -1):
        y = edge(1.72)                                                             # air data probe under the sharp edge of the nose
        tube(ft, [(1.76, s * (y - .10), lo1(1.76, y - .10) + .02), (1.73, s * (y + .035), -.195)], [.020, .012], 'MetalDark', 8); tube(ft, [(1.76, s * (y + .035), -.195), (1.60, s * (y + .035), -.195)], [.013, .006], 'Metal', 8)
        yb = .655; blob(ft, (2.66, s * (yb - .012), up1(2.66, yb) + .0), (.095, .04, .035), 'Skin2', 16, 8); blob(ft, (2.735, s * yb, up1(2.66, yb)), (.022, .028, .024), 'Visor', 10, 6)
        for y in (3.55, 5.05):                                                     # fairings over the drives of the surfaces
            x1 = hte(y) - .02
            loft(ft, [[(x1 - .7 + .7 * t, s * (y + .05 * k * math.cos(a)), wing_z(x1 - .7 + .7 * t, y, -1) + .008 - .045 * k * max(0, -math.sin(a))) for a in ls(0, 2 * math.pi, 13)[:-1]] for t, k in ((0, .08), (.3, .6), (.6, .95), (1, 1))], 'Skin2')
    for x, up in ((6.6, 1), (4.9, -1), (14.6, -1)):                                 # blade aerials
        z0 = (up1(x, 0) if up > 0 else lo1(x, 0)) - up * .015; q = [(x + a, k, z0 + up * h) for k in (.007, -.007) for a, h in ((0, 0), (.09, .10), (.17, .10), (.20, 0))]
        if x != 4.9:
            ft.add(q, orient(q, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)], (x + .1, 0, z0 + up * .05)), 'Skin2')
    blob(ft, (19.28, 0, -.075), (.025, .03, .018), 'NavR', 8, 5)
    build('Fittings', ft, 'Airframe')

    # ---------------------------------------------------------------- markings
    D = Decals()
    STAR, CODE, SERIAL, BADGE = (0, 0, .5, .25), (.5, 0, 1, .25), (0, .25, .5, .375), (.5, .25, .75, .5)
    NOSTEP, DANGER, RESCUE = (0, .375, .25, .4375), (.25, .375, .5, .5), (0, .4375, .25, .5)
    D.put(lambda u, v: (11.75 - v, 4.35 - u, wing_z(11.75 - v, 4.35 - u, 1)), -.62, .62, -.31, .31, STAR, (0, 0, 1), 14, 10)
    D.put(lambda u, v: (11.75 - v, -4.35 + u, wing_z(11.75 - v, 4.35 - u, -1)), -.62, .62, -.31, .31, STAR, (0, 0, -1), 14, 10)

    def flank(x, z, s):
        yy = np.linspace(.05, edge(x) * .97, 160); return (x, s * float(np.interp(-z, -np.ravel(upper(x, yy)), yy)), z)
    for s in (1, -1):
        d = 1 if s > 0 else -1                             # text reads aft on the left side and forward on the right
        D.put(lambda u, v: flank(6.10 + d * u, .50 + v, s), -.36, .36, -.18, .18, STAR, (0, s, .3), 10, 6)
        D.put(lambda u, v: flank(4.05 + d * u, .46 + v, s), -.22, .22, -.05, .05, RESCUE, (0, s, .3), 6, 2)
        D.put(lambda u, v: (8.98 + v, s * (1.70 - d * u * s), lo1(8.98 + v, 1.70 - d * u * s)), -.16, .16, -.10, .02, DANGER, (0, 0, -1), 4, 3)
        F_ = Decals()                                       # on the outer side of the tailplane, seen from beside the jet
        on = lambda x, a: tuple(np.array(tail_at(a, x, -1)) * (1, s, 1))
        F_.put(lambda u, v: on(18.55 + d * u, .56 + v * .36), -.46, .46, -.23, .23, CODE, (0, s, -1), 10, 5)
        F_.put(lambda u, v: on(18.45 + d * u, .34 + v * .36), -.46, .46, -.09, .09, SERIAL, (0, s, -1), 10, 2)
        F_.put(lambda u, v: on(18.75 + d * u, .82 + v * .36), -.15, .15, -.15, .15, BADGE, (0, s, -1), 5, 5)
        build(f'Decals_{"L" if s > 0 else "R"}', F_.m, f'Ruddervator_{"L" if s > 0 else "R"}', 60)
        for y in (3.4, 5.1):
            D.put(lambda u, v: (hte(y) + .14 - v, (y - u * d) * s, wing_z(hte(y) + .14 - v, y - u * d, 1)), -.18, .18, -.045, .045, NOSTEP, (0, 0, 1), 3, 1)
    build('Decals', D.m, 'Airframe', 60)
    L_ = Decals()
    for s in (1, -1):
        L_.put(lambda u, v: flank(1.55 + u, .10 + v + u * .05, s), 0, .5, 0, .05, (0, 0, 1, 1), (0, s, .3), 4, 1)
        L_.put(lambda u, v: (11.75 + u, s * (6.42 + v), wing_z(11.75 + u, 6.42 + v, 1)), 0, .42, 0, .045, (0, 0, 1, 1), (0, 0, 1), 5, 1)
    L_.m.m = ['FormationLight'] * len(L_.m.m); L_.m.uv = [None] * len(L_.m.uv)
    build('FormationLights', L_.m, 'Airframe', 60)
    P.save(sys.argv[1], 'rig_yf23.json')


if __name__ == '__main__':
    main()
