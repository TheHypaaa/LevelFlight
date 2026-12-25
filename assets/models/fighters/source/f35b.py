"""Builds the F-35B in Blender's Python module. Usage: python f35b.py out.blend

Sized to published figures: 15.6 m long, 10.67 m span, 6.65 m across the tailplane. The outer shape follows Lockheed Martin's public drawings of the F-35B and,
where those show nothing, measurements of a reference model of the F-35C (see f35shape.py and the README). The lift fan, its doors, the roll post doors and the
three-bearing swivelling nozzle all move, each about its own local X; `swivel_table` works out the nozzle's angles."""
import json
import math
import sys
import bpy
import numpy as np
from hull import Atlas, edge_z, sections, trace, use

ATLAS = Atlas(15.9, 5.42, (11.1, .40, 4.95), 1.45, right=False)
CG = 9.1
kit = use(ATLAS, CG)
from shape_tools import lin, smoothstep  # noqa: E402
import f35shape as F                   # noqa: E402
from f35shape import edge              # noqa: E402

# ================================================================= shape
BLEND, END = 6.02, 13.30                                  # where the intake trunks join the body, end of the hull
ZE = .04                                                  # height of the engine's axis
WZ = .115                                                 # height of the wing plane
YR = 2.42                                                 # wing root
part = lambda x: F.FRONT if x < BLEND else F.REAR
width, mid = (lambda x: part(x)['width'](x)), (lambda x: part(x)['mid'](x))


def mark(x):
    """Height of the widest line."""
    return F.FRONT['mid'](x) if x < BLEND else lin(x, [BLEND, 7, 7.6, 8.3, 9.3, 10.5, 11.5, 12.7, 14], [.15, .15, .14, .117, .10, .05, .05, .10, .12])


def section_of(x, rear):
    p = {k: c(x) for k, c in (F.REAR if rear else F.FRONT).items()}
    if not rear and x > 5.35:
        return lambda y, z: F.join(F.section(x, y, z, p, False), F.belly(x, y, z), .05)
    return lambda y, z: F.section(x, y, z, p, rear)


def field(x):
    return section_of(x, x >= BLEND)


def canopy_top(x):
    return F.FRONT['ht'](x)


def wing_le(y):
    return 6.357 + .675 * y


def wing_te(y):
    return 12.838 - .2495 * y


def foil(t):
    t = min(1., max(0., t))
    return (t ** .56) * ((1 - t) ** .9) / .512


def wing_t(x, y):
    le, te = wing_le(y), wing_te(y)
    return .006 + .0205 * (te - le) * foil((x - le) / (te - le)) if le < x < te else .006


def wing_z(x, y):
    """Middle of the wing: it droops towards the trailing edge, less so at the tip."""
    t = min(1, max(0, (x - wing_le(y)) / (wing_te(y) - wing_le(y))))
    return WZ + lin(t, [0, .3, .6, .8, 1], [.003, -.012, -.055, -.085, -.13]) * lin(y, [2.4, 5.3], [1, .5])


def flaperon_low(x, y):
    """How far the gear fairing's tail hangs below the flaperon: full at the hinge, gone at the trailing edge."""
    h, e = hte(y), wing_te(y); t = min(1, max(0, (x - h) / (e - h)))
    return min(0, float(F.across(F.ROOT_LOW, 11.6, np.array([y]))[0]) - wing_z(h, y) + wing_t(h, y)) * (1 - t) ** 1.1 * (1 - smoothstep(min(1, max(0, (y - 2.36) / .10))))


def fin_y(z):
    return 1.46 + (z - .50) * .374


def fin_le(z):
    return 11.587 + .877 * (z - .50)


def fin_te(z):
    return 13.774 + .525 * (z - .50)


def fin_t(x, z):
    c = (x - fin_le(z)) / (fin_te(z) - fin_le(z))
    return .005 + lin(z, [.3, 1.4, 2.55], [.080, .036, .012]) * foil(c)


# Tailplane: outboard of SIDE it starts at its leading edge, inboard along the joint behind the tail boom.
SIDE, STAB_IN, STAB_TIP = 1.74, .99, 3.325
joint = lambda y: 14.23 - .26 * (y - .84)


def stab_le(y):
    return 11.60 + .675 * y


def stab_te(y):
    return 15.83 - .25 * y


def stab_z(x, y, sd):
    c = (x - stab_le(y)) / (stab_te(y) - stab_le(y))
    u = min(1, max(0, (stab_te(y) - x) / (stab_te(y) - joint(min(y, SIDE)))))
    root = lin(y, [STAB_IN, 1.15, SIDE, SIDE + .35], [.09, .11, .035, 0]) * u if sd > 0 else lin(y, [STAB_IN, 1.2, 1.5, SIDE, SIDE + .35], [.34, .33, .21, .04, 0]) * u ** 1.3      # it carries on the boom's shape
    return lin(y, [1.0, SIDE, 3.33], [.12, .135, .21]) + sd * (.004 + lin(y, [1.40, 3.33], [.045, .016]) * foil(c) + root)


hle = lambda y: 8.365 + .682 * (y - 2.373)                             # leading edge flap hinge
hte = lambda y: 11.656 - .2478 * (y - 1.81)                            # flaperon hinge
FIN_HINGE = lambda z: 13.29 + .434 * (z - .50)

GLASS = [(1.90, .66), (1.80, .82), (2.6, 1.9), (4.10, 1.9), (4.17, 1.30), (4.06, 1.08), (3.80, .84), (3.55, .745), (3.3, .70), (2.86, .635), (2.3, .625)]
FRAME = [(1.80, .60), (1.68, .78), (2.5, 2.0), (4.20, 2.0), (4.27, 1.30), (4.14, 1.03), (3.86, .775), (3.58, .685), (3.3, .64), (2.86, .575), (2.3, .565)]
SILL = [p for p in FRAME if p[1] < 1.31][::-1]
# gear doors: two leaves under each wing root that meet along a slanted joint, two long ones under the nose and one behind the nose leg
MAIN_FRONT = [(8.02, 1.475), (9.45, 1.475), (9.08, 2.09), (9.00, 2.255), (8.40, 2.25), (8.03, 2.195), (7.96, 2.12), (7.85, 2.04), (7.94, 1.875), (7.84, 1.765), (7.93, 1.625)]
MAIN_REAR = [(9.45, 1.475), (10.30, 1.475), (10.45, 1.625), (10.42, 1.69), (10.31, 1.80), (10.47, 1.895), (10.35, 2.04), (10.28, 2.16), (10.21, 2.27), (9.61, 2.28), (9.39, 2.265), (9.08, 2.09)]
NOSE_DOOR = [(1.99, -.02), (1.89, .155), (1.97, .22), (1.90, .28), (2.04, .34), (2.90, .33), (3.39, .30), (3.91, .285), (4.15, .28), (4.08, .155), (4.19, -.02)]
NOSE_AFT = [(4.19, -.02), (4.08, .155), (4.15, .28), (4.22, .325), (4.42, .32), (4.46, .22), (4.46, -.02)]
# weapon bay doors: an inner and an outer leaf on each side
BAY_JOINT = [(6.24, .865), (6.37, .88), (7.16, .95), (7.31, 1.03), (8.20, 1.09), (8.30, 1.01), (9.44, 1.06), (9.60, 1.14), (10.12, 1.14)]
BAY_INNER = [*BAY_JOINT, (10.17, 1.08), (10.12, 1.01), (10.18, .94), (10.09, .82), (10.00, .71), (9.79, .71), (9.64, .49), (9.03, .46), (8.44, .43), (8.36, .49), (6.84, .41), (6.75, .36), (6.42, .335), (6.20, .42), (6.08, .585)]
BAY_OUTER = [*BAY_JOINT, (10.17, 1.21), (10.12, 1.27), (10.21, 1.36), (10.06, 1.45), (6.62, 1.45), (6.30, 1.29), (6.13, 1.03)]
FAN, FAN_R, FAN_R2 = (5.15, 0), .635, .50                 # middle of the lift fan, its radius at the top and at the bottom
FAN_TOP = [(4.32, -.02), (4.32, .62), (4.42, .74), (5.80, .74), (5.95, .62), (5.95, -.02)]
FAN_LOW = [(4.50, -.02), (4.50, .46), (4.58, .55), (5.74, .55), (5.82, .46), (5.82, -.02)]
AUX = [(6.62, -.02), (6.62, .46), (6.70, .53), (7.92, .53), (8.02, .46), (8.02, -.02)]
SWIVEL_DOOR = [(11.30, -.02), (11.30, .60), (11.40, .70), (13.4, .70), (13.4, -.02)]
SWIVEL = (11.60, 12.04, 12.62, 13.72)                     # first bearing, second, third, end of the nozzle
TILT = 23.75                                              # lean of the two slanted bearings, degrees
ROLL_POST = (9.75, 2.85)
EYE = (3.35, 0, 1.02)
BOW = 3.02                                                # the hoop inside the one-piece canopy


def hoop(a, gap):
    """Point of the canopy's inner hoop at angle a, `gap` metres inside the glass."""
    x = BOW - .12 * math.sin(a); f = field(x); lo, hi = .1, 1.2
    for _ in range(20):
        r = (lo + hi) / 2; lo, hi = (r, hi) if f(np.array([r * abs(math.cos(a))]), np.array([.62 + r * math.sin(a)]))[0] < 0 else (lo, r)
    return x, max(0., (lo - gap) * math.cos(a)) if a <= math.pi / 2 else (lo - gap) * math.cos(a), .62 + (lo - gap) * math.sin(a)


def swivel_table(steps=10, most=95):
    """Bearing angles in degrees for nozzle angles from straight back to `most` degrees down, keeping it in the middle plane."""
    from mathutils import Matrix, Vector
    t = math.radians(TILT)
    x, b, c = Vector((0, 1, 0)), Vector((0, math.cos(t), -math.sin(t))), Vector((0, math.cos(t), math.sin(t)))

    def pose(q):
        """Angle of the first bearing that brings the nozzle back to the middle, and how far down it then points."""
        R = Matrix.Rotation(q, 3, b) @ Matrix.Rotation(-q, 3, c)
        d = R @ x
        a = math.atan2(d.x, -d.z) if math.hypot(d.x, d.z) > 1e-9 else 0
        e = Matrix.Rotation(a, 3, x) @ d
        if abs(e.x) > 1e-6 or e.z > 1e-9:
            a = -a; e = Matrix.Rotation(a, 3, x) @ d
        return a, math.degrees(math.atan2(-e.z, e.y))
    out = []
    for k in range(steps + 1):
        lo, hi, want = 0, math.pi, most * k / steps
        for _ in range(50):
            m = (lo + hi) / 2
            lo, hi = (m, hi) if pose(m)[1] < want else (lo, m)
        q = (lo + hi) / 2
        a = pose(max(q, 1e-3))[0]
        out.append((math.degrees(a), math.degrees(q), -math.degrees(q)))
    return out


def main():
    import parts as P
    from parts import (Decals, Mesh, RIG, Wound, add_skin, blob, box, build, burner, crew, flip, foil_panel, folding_brace, piston, grid, hinge_open, lathe,
                       left_right, loft, ls, merged, node, orient, petals, ring, seg, side_mesh, swing, track_leg, tube, wheel)
    from mathutils import Matrix, Vector
    bpy.ops.wm.read_factory_settings(use_empty=True)
    node('F35B'); node('Airframe', 'F35B'); node('gear', 'Airframe'); node('lift', 'Airframe')

    # ---------------------------------------------------------------- hull skins
    TOP, LOW = 30, 52
    ZB, YB = (-1.3, 1.50), 2.6
    fore = [0, .03, .07, .13, .22, .35, .5] + seg((.5, 2.2, 13), (2.2, BLEND, 42))[1:]
    aft = seg((BLEND, 7.0, 9), (7.0, 8.05, 14), (8.05, 11.48, 31), (11.48, 11.66, 7), (11.66, END, 17))
    front = sections([min(max(x, .004), BLEND - 1e-4) for x in fore], field, YB, *ZB, TOP, LOW, mark)
    tuck = lambda r: [(BLEND + .006, y * .9985, z * .9985) for _, y, z in r]        # slips under the next sheet, so no hairline shows between them
    front.append(tuck(front[-1]))
    rear = sections([x + (1e-4 if i == 0 else 0) for i, x in enumerate(aft)], field, YB, *ZB, TOP, LOW, mark)

    def mode(c):
        x, y, z = c
        if z > mark(x):
            return 'side' if 1.9 < x < BLEND and z < .66 and y > .5 else 'top'
        if x < BLEND:
            return 'bot' if y < part(x)['keel'](x) + .03 else 'side'
        return 'bot' if y < part(x)['keel'](x) - .02 or x > 7.4 and y > 1.52 or x > 7.0 and y > 1.70 else 'side'

    sk = Wound(); sk.sheet(front, mode); sk.sheet(rear, mode)
    hull = Mesh()
    glass = sk.cut(GLASS, 'xz'); frame = sk.cut(FRAME, 'xz')
    under, over = (lambda c, n: n.z < -.05 and c.z < .1), (lambda c, n: n.z > .05)
    nose_bay, nose_aft = sk.cut(NOSE_DOOR, 'xy', under), sk.cut(NOSE_AFT, 'xy', under)
    bay_in, bay_out = sk.cut(BAY_INNER, 'xy', under), sk.cut(BAY_OUTER, 'xy', under)
    main_front, main_rear = sk.cut(MAIN_FRONT, 'xy', under), sk.cut(MAIN_REAR, 'xy', under)
    fan_top, aux = sk.cut(FAN_TOP, 'xy', over), sk.cut(AUX, 'xy', over)
    fan_low, sw_door = sk.cut(FAN_LOW, 'xy', under), sk.cut(SWIVEL_DOOR, 'xy', lambda c, n: n.z < .95 and c.z < 0)
    hull.extend(sk.rest())
    hull.extend(merged(nose_bay, nose_aft).cavity(lambda p: (p[0], p[1] * .99, -.055), 'Bay'))

    # main gear bays in the wing roots
    hull.extend(merged(main_front, main_rear).cavity(lambda p: (p[0], lin(p[1], [1.475, 1.62, 2.10, 2.28], [1.26, 1.55, 2.12, 2.30]), edge_z(min(rear, key=lambda r: abs(r[0][0] - p[0])), p[1]) - .035), 'Bay', skip_center=False))
    # weapon bays: low under the intake ducts, then up to the wing's height; the walls lean in towards the roof
    roof = lambda x: lin(x, [6.0, 6.96, 7.10], [-.43, -.36, -.10])
    hull.extend(merged(bay_in, bay_out).cavity(lambda p: (min(max(p[0], 6.16), 10.10), lin(p[1], [.33, .60, 1.15, 1.45], [.42, .66, 1.05, 1.22]), roof(p[0])), 'Bay', skip_center=False))
    det = Mesh()
    box(det, (8.10, .95, -.22), (1.15, .46, .25), 'Bay', .02); box(det, (8.10, .95, -.352), (.90, .10, .02), 'MetalDark')          # what the big stores hang from
    box(det, (7.75, .60, -.53), (1.05, .09, .12), 'Bay', .01)                                                                      # and the missile's own rail
    for x in (7.40, 8.10):
        box(det, (x, .60, -.36), (.06, .05, .42), 'Bay')
    for x in ls(7.45, 9.80, 6):
        box(det, (x, .88, -.115), (.035, .42, .035), 'Bay')
    for y, z in ((.735, -.135), (1.10, -.135), (1.14, -.135)):
        tube(det, [(7.40, y, z), (9.95, y, z)], [.012, .012], 'Chrome' if y < 1 else 'MetalDark', 6)
    for x in ls(8.90, 9.95, 5):
        box(det, (x, 1.475, -.03), (.035, .02, .30), 'Bay')
    for z in (-.02, -.16):
        tube(det, [(8.85, 1.485, z), (9.95, 1.485, z)], [.010, .010], 'Chrome', 6)
    for x in ls(2.59, 4.24, 7):
        box(det, (x, .1, -.062), (.03, .19, .014), 'Bay')

    # ---------------------------------------------------------------- lift fan: throat, rotor, vanes
    fx = FAN[0]
    def deck(m, pan, z, d, mat, r=FAN_R):
        """Walls from an opening to a flat plate at height z with the fan's round hole in it."""
        m.extend(pan.cavity(lambda p: (p[0], p[1], z), mat, 'gone'))
        keep = [i for i, a in enumerate(m.m) if a != 'gone']
        m.f, m.uv, m.n, m.m = ([l[i] for i in keep] for l in (m.f, m.uv, m.n, m.m))
        lim = lambda a: min((hi - fx if math.cos(a) > 0 else fx - lo) / max(1e-6, abs(math.cos(a))) if True else 0 for lo, hi in [(min(p[0] for p in pan.v), max(p[0] for p in pan.v))])
        wy = max(p[1] for p in pan.v)
        half = [math.pi * k / 24 for k in range(25)]
        out = [(fx + math.cos(a) * min(lim(a), wy / max(1e-6, math.sin(a))), math.sin(a) * min(lim(a), wy / max(1e-6, math.sin(a))), z) for a in half]
        v, f = grid([out, [(fx + r * math.cos(a), r * math.sin(a), z) for a in half]])
        m.add(v, orient(v, f, lambda c: np.array([0, 0, d])), mat)
    deck(hull, fan_top, .56, 1, 'Duct'); deck(hull, fan_low, -.44, -1, 'Duct', FAN_R2)
    half = [math.pi * k / 24 for k in range(25)]
    lip = [(FAN_R + .035, .565), (FAN_R + .02, .59), (FAN_R - .01, .59), (FAN_R - .03, .55), (FAN_R - .03, .10), (FAN_R2 - .02, -.30), (FAN_R2, -.44)]
    v, f = grid([[(fx + r * math.cos(a), r * math.sin(a), z) for a in half] for r, z in lip])
    hull.add(v, orient(v, f, lambda c: np.array([fx - c[0], -c[1], .6 if c[2] > .56 else 0])), 'NozzleInner')
    # air for the main engine
    hull.extend(aux.cavity(lambda p: (p[0], p[1] * .95, .45), 'Duct', 'Hot'))
    for x in ls(6.80, 7.84, 7):
        box(det, (x, .25, .56), (.02, .46, .16), 'MetalDark')

    # ---------------------------------------------------------------- tunnel round the swivelling nozzle
    ts = ls(0, 1, 15)
    def tunnel(x):
        near = np.array(min(rear, key=lambda r: abs(r[0][0] - x))); near = near[:int(np.argmax(near[:, 1])) + 1]; over = lambda y: float(np.interp(y, near[:, 1], near[:, 2])) - .03
        top_, yd = over(0), .70
        zd = lin(x, *zip(*sorted({(round(p[0], 4), p[2]) for p in sw_door.v if abs(p[1] - .70) < 1e-3})))
        w = lin(x, [12.5, END], [.78, .70])
        r = []
        for t in ts[:-1]:
            a = math.pi / 2 - t * math.pi * .78
            c, s = max(0, math.cos(a)) ** .7, math.sin(a)
            r.append((x, w * c if s > 0 else w + (yd - w) * min(1, -s * 1.5), ZE + (top_ - ZE if s > 0 else .60) * math.copysign(abs(s) ** .8, s)))
        return [(x, y, max(min(z, over(y)), zd + .03)) for _, y, z in r] + [(x, yd, zd)]
    TX = ls(11.40, END, 9)
    tun = [tunnel(x) for x in TX]
    v, f = grid(tun); hull.add(v, orient(v, f, lambda c: np.array([0, -c[1], ZE - c[2]])), 'Hot')
    q = tun[0] + [(TX[0], 0, tun[0][-1][2])]
    hull.add(q, orient(q, [tuple(range(len(q)))], lambda c: np.array([1, 0, 0])), 'Hot')
    sill = [(SWIVEL_DOOR[0][0], p[1], p[2]) for p in sorted(sw_door.v, key=lambda p: p[1]) if abs(p[0] - SWIVEL_DOOR[0][0]) < 1e-3]
    v, f = grid([sill, [(TX[0], p[1], p[2] + .02) for p in sill]]); hull.add(v, orient(v, f, lambda c: np.array([0, 0, -1])), 'Hot')
    # rear edge: skin to tunnel
    r1 = np.array(rear[-1]); k = int(np.argmax(r1[:, 1])); hi, lo = r1[:k + 1], r1[k:][::-1]
    up_, dn = (lambda y: float(np.interp(y, hi[:, 1], hi[:, 2]))), (lambda y: float(np.interp(y, lo[:, 1], lo[:, 2])))
    e = [tuple(p) for p in hi if p[1] < .705] + [(END, .71, z) for z in ls(up_(.71), dn(.71), 8)] + [tun[-1][-1]]
    n = 60
    def even(l):
        l = np.array(l, float); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(l, axis=0), axis=1))]
        return [tuple(np.interp(t * s[-1], s, l[:, k]) for k in range(3)) for t in ls(0, 1, n)]
    v, f = grid([even(e), even(tun[-1])]); hull.add(v, orient(v, f, lambda c: np.array([1, 0, 0])), 'SkinEdge')
    hull.extend(det)

    # ---------------------------------------------------------------- intakes: chined trunks ahead of the station where they join the body
    N, K = 48, 21                                         # points round the trunk, and which of them lies on the chine
    def trunk(x):
        """Outline of the trunk from the body's shoulder round the chine to the belly."""
        r = np.array(trace(section_of(x, True), YB, *ZB, 60, 90, mark(BLEND)))
        k = int(np.argmax(r[:, 0])); up, lo = r[:k + 1], r[k:]
        foot = F.REAR['mid'](x) + F.REAR['high'](x) + .05          # start where the shoulder meets the hump
        up, lo = up[(up[:, 0] > .90) & (up[:, 1] < foot)], lo[lo[:, 0] > F.SEAM(x) - .10]
        def even(q, n):
            s = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]; t = np.linspace(0, s[-1], n)
            return np.c_[np.interp(t, s, q[:, 0]), np.interp(t, s, q[:, 1])]
        return np.vstack([even(up, K), even(lo, N - K + 1)[1:]])
    XT = ls(4.6, BLEND, 15); RT = np.array([trunk(x) for x in XT])
    corner = K - 1 + int(np.argmin(np.abs(RT[7][K - 1:, 0] - 1.25)))
    LIP = np.array([[np.interp(i, [0, K - 1, corner, N - 1], q) for q in ((4.72, 4.17, 4.74, 5.20), (RT[0][0, 0], 1.475, 1.20, RT[0][-1, 0]), (RT[0][0, 1], .150, -.585, -.56))] for i in range(N)])       # straight edges, swept back both ways from the chine
    def at_x(x, i):
        return np.array([np.interp(x, XT, RT[:, i, k]) for k in (0, 1)])
    def below(x):
        r = np.array(trace(section_of(x, False), YB, *ZB, 60, 60, mark(x))); lo, hi = np.minimum(r[1:, 0], r[:-1, 0]), np.maximum(r[1:, 0], r[:-1, 0])
        def lowest(y):
            i = np.flatnonzero((lo <= y) & (hi > y)); w = (y - r[i, 0]) / (r[i + 1, 0] - r[i, 0])
            return float((r[i, 1] + (r[i + 1, 1] - r[i, 1]) * w).min())
        return lowest
    XB = ls(5.15, BLEND - 1e-3, 8); under_ = [below(x) for x in XB]
    def ring_at(back, grow):
        """Trunk outline `back` metres behind the lip, moved in towards the duct's middle by `grow`. Flat faces lead from the lip into the trunk."""
        out = []
        for i in range(N):
            x = min(LIP[i, 0] + back, BLEND); y, z = at_x(x, i) + (LIP[i, 1:] - at_x(LIP[i, 0], i)) * max(0, 1 - back / .62)
            t = smoothstep(min(1, max(0, (F.SEAM(x) + .12 - y) / .16))) if z < -.3 else 0        # the last points settle onto the body's own belly
            if t > 0:
                z += (float(np.interp(x, XB, [u(min(y, F.SEAM(q) - .09)) + .006 for q, u in zip(XB, under_)])) - z) * t
            d = np.array((1.17 - y, -.12 - z)); d = d / np.hypot(*d) * grow
            out.append((x, y + d[0], z + d[1]))
        return out
    BACK = [0, .01, .04, .15, .3, .45, .62, .8, 1.0, 1.4, 1.9]
    v, f = grid([ring_at(b, g) for b, g in zip(BACK, (.012, .004, *[0] * 9))] + [tuck(ring_at(1.9, 0))]); axis = lambda c: np.array([0, c[1] - 1.17, c[2] + .12])
    add_skin(hull, v, orient(v, f, axis), lambda c: 'top' if c[2] > mark(BLEND) else ('bot' if c[2] < -.5 and c[1] < 1.33 else 'side'))
    # the duct: walls thicken quickly behind the lip, and it narrows towards the middle of the jet
    DUCT = [(4.2, (.98, .41), (1.44, .145), (1.17, -.51), (.74, -.53)), (4.8, (.98, .40), (1.41, .14), (1.16, -.51), (.72, -.53)), (5.4, (.95, .41), (1.38, .14), (1.13, -.475), (.72, -.49)),
            (BLEND, (.93, .40), (1.25, .15), (1.03, -.37), (.66, -.38)), (6.95, (.62, .33), (.98, .15), (.80, -.25), (.40, -.27))]
    def duct(x, i):
        c = [[np.interp(x, [r[0] for r in DUCT], [r[q][k] for r in DUCT]) for k in (0, 1)] for q in (1, 2, 3, 4)]
        return np.array([np.interp(i, [0, K - 1, corner, N - 1], [p[k] for p in c]) for k in (0, 1)])
    def inner_at(back):
        out = []
        for i, (x, y, z) in enumerate(ring_at(back, .012 + min(back, .02) * .5)):
            t = smoothstep(min(1, back / .42)); a = duct(x, i); out.append((x, y + (a[0] - y) * t, z + (a[1] - z) * t))
        return out
    v, f = grid([inner_at(b) for b in (0, .012, .06, .14, .24, .33, .42, .8, 1.2, 1.9)]); hull.add(v, orient(v, f, lambda c: -axis(c)), 'DuctDark')
    deep = [[(x, *duct(x, i)) for i in range(N)] for x in (BLEND, 6.3, 6.6, 6.95)]
    v, f = grid(deep, close=True); hull.add(v, orient(v, f, lambda c: np.array([0, lin(c[0], [6, 7], [1.0, .7]) - c[1], -c[2]])), 'DuctDark')
    hull.add(deep[-1], orient(deep[-1], [tuple(range(N))], lambda c: np.array([-1, 0, 0])), 'Hot')
    # the trunk's inner edge joins the belly
    seam_ = [ring_at(b, 0)[N - 1] for b in (.0, .15, .3, .45, .62, BLEND - LIP[N - 1, 0])]
    v, f = grid([seam_, [(x, y - .03, max(below(min(x, BLEND - 1e-3))(y - .03), z) + .02) for x, y, z in seam_]]); hull.add(v, orient(v, f, lambda c: np.array([-.3, -1, -.3])), 'Skin2')
    v, f = grid([[(BLEND + .001, y, z) for y, z in RT[-1]], [(BLEND + .001, y * .93, z * .9) for y, z in RT[-1]]]); hull.add(v, orient(v, f, lambda c: np.array([-1, 0, 0])), 'Hot')

    # ---------------------------------------------------------------- tail booms that carry the tailplanes
    boom, loops = Mesh(), []
    for t in ls(0, 1, 12):
        q = []
        for sd in (1, -1):
            ys = [lin(t, [0, 1], [.71, .86]) + (lin(t, [0, 1], [edge(END) - .002, SIDE - .02]) - lin(t, [0, 1], [.71, .86])) * u for u in ls(0, 1, 10)][::sd]
            for y in ys:
                x = END - .005 + (joint(y) - .015 - END) * t; a, b = (up_(y), stab_z(joint(y), max(y, STAB_IN), 1)) if sd > 0 else (dn(y), stab_z(joint(y), max(y, STAB_IN), -1))
                q.append((x, y, a + (b - a) * smoothstep(t)))
        loops.append(q)
    v, f = grid(loops, close=True); f = orient(v, f, lambda c: np.array([0, (c[1] - 1.2) * .5, c[2] - .10]))
    add_skin(boom, v, f, lambda c: 'top' if c[2] > .10 else 'bot')
    l = loops[-1]; boom.add(l, orient(l, [tuple(range(len(l)))], lambda c: np.array([1, 0, 0])), 'SkinEdge')
    hull.extend(boom)
    build('Hull', hull.both(), 'Airframe', 40)

    # ---------------------------------------------------------------- doors
    height = lambda pan, x, y: min(pan.v, key=lambda p: math.dist(p[:2], (x, y)))[2]
    for sd in (1, -1):
        T, s = left_right(sd)
        def door(name, pan, a, b, group, deg, want, extras=None):
            """Leaf hinged along a line from a to b on the skin; its edges are in body colour, so the closed joint stays dark."""
            p, q = ((x, y, height(pan, x, y)) for x, y in (a, b)); leaf = pan.slab(.02, 'Bay'); k = len(pan.rim(False)); leaf.m[-k:] = ['SkinEdge'] * k
            hinge_open(name, flip(p, s), tuple(np.array(flip(q, s)) - np.array(flip(p, s))), side_mesh(leaf, s), group, deg, want, extras)
        door(f'GearDoor_Main_{T}', main_rear, (9.39, 2.265), (10.21, 2.27), 'gear', 80, (0, s, -.2))
        door(f'GearDoor_MainFront_{T}', main_front, (8.03, 2.195), (9.00, 2.255), 'gear', 90, (0, s, -.2), dict(recloses=True))         # shut again once the leg is down
        door(f'GearDoor_Nose_{T}', nose_bay, (2.04, .34), (3.91, .285), 'gear', 94, (0, s, -.5))
        door(f'WeaponDoor_Inner_{T}', bay_in, (6.42, .335), (9.64, .49), 'Airframe', 96, (0, -s, -.5))
        door(f'WeaponDoor_Outer_{T}', bay_out, (6.62, 1.45), (10.06, 1.45), 'Airframe', 100, (0, s, -.5))
        za, zb = height(fan_low, 4.58, .55), height(fan_low, 5.74, .55)
        hinge_open(f'FanDoor_Lower_{T}', flip((4.58, .552, za), s), (1.16, 0, zb - za), side_mesh(fan_low.slab(.022, 'Duct'), s), 'lift', 96, (0, s, -.5))
        za, zb = height(aux, 6.70, .53), height(aux, 7.92, .53)
        hinge_open(f'AuxDoor_{T}', flip((6.70, .532, za), s), (1.22, 0, zb - za), side_mesh(aux.slab(.022, 'Duct'), s), 'lift', 82, (0, s, .5))
        za, zb = height(sw_door, 11.40, .70), height(sw_door, 13.28, .70)
        hinge_open(f'SwivelDoor_{T}', flip((11.40, .662, za), s), (1.88, 0, zb - za), side_mesh(sw_door.slab(.022, 'Duct'), s), 'lift', 88, (0, s, -.5))
    aft_leaf = nose_aft.slab(.02, 'Bay', skip_center=True); hinge_open('GearDoor_NoseAft', (4.462, 0, height(nose_aft, 4.46, 0)), (0, -1, 0), aft_leaf.both(), 'gear', 88, (0, 0, -1))
    hinge_open('FanDoor', (5.96, 0, height(fan_top, 5.95, 0) + .005), (0, -1, 0), fan_top.slab(.03, 'Duct', skip_center=True).both(), 'lift', 66, (0, 0, 1))
    fan = Mesh()
    lathe(fan, (fx, 0, .30), (0, 0, 1), [(-.10, .20), (.06, .20), (.14, .17), (.20, .10), (.22, 0)], 'MetalDark', 28)
    for k in range(28):
        a = 2 * math.pi * k / 28
        pt = lambda r, b, z: (fx + r * math.cos(a + b), r * math.sin(a + b), z)
        q = [pt(.19, 0, .33), pt(.40, .03, .335), pt(.598, .08, .34), pt(.598, .27, .25), pt(.40, .27, .235), pt(.19, .26, .22)]
        fan.add(q, orient(q, [(0, 1, 4, 5), (1, 2, 3, 4)], lambda c: np.array([0, 0, 1])), 'Metal'); fan.add(q, orient(q, [(0, 1, 4, 5), (1, 2, 3, 4)], lambda c: np.array([0, 0, -1])), 'Metal')
    node('LiftFan_axle', 'lift', (fx, 0, .30), (0, 0, 1), (0, 1, 0)); build('LiftFan', fan, 'LiftFan_axle', 30)
    st = Mesh()
    for k in range(18):                                                 # fixed blades below, and the louvres that aim the air
        a = 2 * math.pi * k / 18; q = [(fx + r * math.cos(a + b), r * math.sin(a + b), z) for r, b, z in ((.05, 0, .12), (.59, 0, .12), (.52, .05, -.06), (.05, .05, -.06))]
        for d in (1, -1):
            st.add(q, orient(q, [(0, 1, 2, 3)], lambda c: np.array([-math.sin(a) * d, math.cos(a) * d, 0])), 'MetalDark')
    for x in ls(fx - .4, fx + .4, 6):
        w = math.sqrt(max(.01, .475 ** 2 - (x - fx) ** 2)); box(st, (x, 0, -.37), (.018, 2 * w, .13), 'Metal', 0, Matrix.Rotation(math.radians(8), 3, 'Y'))
    q = ring((fx, 0, -.08), (0, 0, 1), .53, 24); st.add(q, orient(q, [tuple(range(24))], lambda c: np.array([0, 0, 1])), 'Hot'); st.add(q, orient(q, [tuple(range(24))], lambda c: np.array([0, 0, -1])), 'Hot')
    build('LiftFanCase', st, 'lift', 30)

    # ---------------------------------------------------------------- wings and tail
    tb = ('top', 'bot')
    WP = lambda y, x, sd: (x, y, wing_z(x, y) + sd * (wing_t(x, y) + .0008))
    G, TIP = .006, 5.335
    wing = Mesh()
    wing.extend(foil_panel(WP, [YR - .02, 2.48 - G], wing_le, lambda y: hte(y) - G, 18, tb, le=True, ends=(False, True)))
    wing.extend(foil_panel(WP, ls(2.48 - G, 4.70, 11), lambda y: hle(y) + G, lambda y: hte(y) - G, 12, tb, ends=(False, True)))
    wing.extend(foil_panel(WP, ls(4.70, 5.20, 4), lambda y: hle(y) + G, wing_te, 14, tb))
    wing.extend(foil_panel(WP, [5.20 + G, TIP], lambda y: wing_le(y) + (y - 5.20) * .3, wing_te, 14, tb, le=True))
    box(wing, (10.35, TIP - .012, wing_z(10.35, TIP)), (.20, .03, .035), 'NavL', .008)
    for y, x0_, L in ((2.95, 10.45, 1.75), (4.05, 10.30, 1.45)):             # flap actuator fairings
        loops = []
        for t in ls(0, 1, 11):
            x = x0_ + L * t; k = max(.03, math.sin(math.pi * t ** .8) ** .75); z = wing_z(x, y) - wing_t(min(x, hte(y) - .02), y)
            loops.append([(x, y + .085 * k * math.cos(a), z + .015 + (.12 * k * math.sin(a) if math.sin(a) < 0 else .01 * math.sin(a))) for a in ls(0, 2 * math.pi, 11)[:-1]])
        loft(wing, loops, 'Skin2')
    # roll post under the wing root: a square opening with its nozzle behind a small door
    rx, ry = ROLL_POST; zu = lambda x, y: wing_z(x, y) - wing_t(x, y) - .001
    plate_ = lambda m, d, off, mat, uv=None: [m.add(v, orient(v, f, lambda c: np.array([0, 0, k])), mat, uv if k < 0 else None) for v, f in [grid([[(x, y, zu(x, y) - off - (.004 if k < 0 else 0)) for x in ls(rx - d, rx + d, 6)] for y in ls(ry - d, ry + d, 6)])] for k in (1, -1)]
    plate_(wing, .185, .0015, 'Hot')
    lathe(wing, (rx, ry, zu(rx, ry) - .0025), (0, 0, -1), [(0, .150), (.003, .150), (.003, .118), (0, .112)], 'Metal', 24)

    ca = 1 / math.hypot(1, .374); FP = lambda z, x, sd: (x, fin_y(z) + sd * fin_t(x, z) * ca, z - sd * fin_t(x, z) * .374 * ca)
    fu, fin = ('fin', 'finR'), Mesh()
    fin.extend(foil_panel(FP, sorted({.22, .40, .62 - G}), fin_le, fin_te, 22, fu, le=True))
    fin.extend(foil_panel(FP, ls(.62 - G, 2.40, 12), fin_le, lambda z: FIN_HINGE(z) - G, 16, fu, le=True))
    fin.extend(foil_panel(FP, [2.40, 2.48, 2.55], lambda z: fin_le(z) + max(0, z - 2.48) * .5, fin_te, 18, fu, le=True))
    rud = foil_panel(FP, ls(.62 + G, 2.40 - 2 * G, 11), lambda z: FIN_HINGE(z) + G, fin_te, 8, fu, bulge=True)
    STZ = .14; SP = lambda y, x, sd: (x, y, stab_z(x, y, sd))
    stab = foil_panel(SP, ls(SIDE, STAB_TIP, 10), stab_le, stab_te, 20, tb, le=True)
    stab.extend(foil_panel(SP, ls(STAB_IN, SIDE, 7), joint, stab_te, 12, tb))
    stab.extend(foil_panel(SP, [.86, STAB_IN], joint, lambda y: joint(y) + max(.02, (stab_te(STAB_IN) - joint(y)) * (y - .86) / (STAB_IN - .86)), 12, tb))

    for sd in (1, -1):
        T, s = left_right(sd)
        w = Mesh().extend(side_mesh(wing, s)); w.m = [('NavG' if s < 0 else 'NavR') if q == 'NavL' else q for q in w.m]
        build(f'Wing_{T}', w, 'Airframe', 40); build(f'Fin_{T}', side_mesh(fin, s), 'Airframe', 40)

        def control(name, a, b, mesh, lim, note, up=(0, 0, 1)):
            a, b = flip(a, s), flip(b, s); d = np.array(b, float) - np.array(a, float)
            if up == (0, 0, 1):
                d = d if d[1] < 0 else -d                      # + rotation = trailing edge down
            node(name + '_hinge', 'Airframe', a, tuple(d), up); build(name, side_mesh(mesh, s), name + '_hinge', 40)
            RIG[name] = dict(axis='local X', min_deg=-lim, max_deg=lim, positive=note)
        control(f'Flaperon_{T}', (hte(1.83), 1.83, wing_z(hte(1.83), 1.83)), (hte(4.68), 4.68, wing_z(hte(4.68), 4.68)), foil_panel(lambda y, x, sd: (x, y, WP(y, x, sd)[2] + (flaperon_low(x, y) if sd < 0 else 0)), [1.81 + G, 1.9, 2.0, 2.1, 2.2, 2.3, 2.36, 2.42, 2.47, *ls(2.75, 4.70 - 2 * G, 7)], lambda y: hte(y) + G, wing_te, 8, tb, bulge=True), 25, 'trailing edge down')
        control(f'LEFlap_{T}', (hle(2.50), 2.50, wing_z(hle(2.50), 2.50)), (hle(5.18), 5.18, wing_z(hle(5.18), 5.18)), foil_panel(WP, ls(2.48 + G, 5.20 - G, 11), wing_le, hle, 8, tb, le=True), 30, 'leading edge UP (use negative to droop)')
        control(f'Stabilator_{T}', (14.02, 1.0, STZ), (14.02, 3.33, STZ), stab, 25, 'trailing edge down')
        control(f'Rudder_{T}', (FIN_HINGE(.62), fin_y(.62), .62), (FIN_HINGE(2.4), fin_y(2.4), 2.4), rud, 30, 'trailing edge right', up=(-1, 0, 0))
        m = Mesh(); tube(m, [(13.80, 1.25, STZ - .04), (14.02, 1.25, STZ - .04)], [.05, .05], 'MetalDark', 12); build(f'StabShaft_{T}', side_mesh(m, s), 'Airframe')
        d = Mesh(); plate_(d, .19, .006, 'Skin', 'bot')
        hinge_open(f'RollDoor_{T}', flip((rx - .19, ry - .19, zu(rx, ry - .19) - .005), s), (1, 0, 0), side_mesh(d, s), 'lift', 95, (0, -s, -1))

    # ---------------------------------------------------------------- swivelling nozzle: three bearings, then the flaps
    A_, B_, C_, X_ = SWIVEL; R = .50; tn = math.tan(math.radians(TILT)); nb = (math.cos(math.radians(TILT)), 0, -math.sin(math.radians(TILT))); nc = (nb[0], 0, -nb[2])
    N = 40
    def cut(x, r, lean):
        """Ring of the duct where it meets a bearing leaning by `lean` (-1, 0, 1)."""
        out = []
        for k in range(N):
            a = 2 * math.pi * k / N; z = r * math.sin(a)
            out.append((x + lean * tn * z, r * math.cos(a), ZE + z))
        return out
    def duct(m, a, b, mat='NozzleInner', inn='Hot', ribs=3):
        for (r, mt, inward) in ((R, mat, False), (R - .035, inn, True)):
            la, lb = cut(a[0], r, a[1]), cut(b[0], r, b[1])
            ring_ = [[tuple(np.array(p) + (np.array(q) - np.array(p)) * t) for p, q in zip(la, lb)] for t in ls(0, 1, 4)]
            v, f = grid(ring_, close=True); m.add(v, orient(v, f, lambda c: (-1 if inward else 1) * np.array([0, c[1], c[2] - ZE])), mt)
        for t in ls(.2, .8, ribs):
            for k0 in range(0, N):
                pass
            la, lb = cut(a[0], R, a[1]), cut(b[0], R, b[1])
            c = [np.array(p) + (np.array(q) - np.array(p)) * t for p, q in zip(la, lb)]
            o = lambda p, g, dx: tuple(p + np.array([dx, p[1] * g, (p[2] - ZE) * g]))
            v, f = grid([[o(p, .0, -.018) for p in c], [o(p, .035, -.010) for p in c], [o(p, .035, .010) for p in c], [o(p, .0, .018) for p in c]], close=True)
            m.add(v, orient(v, f, lambda c: np.array([0, c[1], c[2] - ZE])), 'MetalDark')
    def bearing(m, x, axis, r):
        lathe(m, (x, 0, ZE), axis, [(-.035, r - .03), (-.032, r + .012), (.032, r + .012), (.035, r - .03)], 'MetalDark', N)
    pipe = Mesh(); burner(pipe, A_ + .02, 0, ZE, R - .02, 1.0); lathe(pipe, (A_ - .5, 0, ZE), (1, 0, 0), [(0, .56), (.42, .56), (.48, R)], 'MetalDark', 36); build('Engine', pipe, 'Airframe', 40)
    segA, segB, segC = Mesh(), Mesh(), Mesh()
    bearing(segA, A_, (1, 0, 0), R); duct(segA, (A_, 0), (B_, 1), ribs=2)
    bearing(segB, B_, nb, R * 1.055); duct(segB, (B_, 1), (C_, -1))
    bearing(segC, C_, nc, R * 1.055); duct(segC, (C_, -1), (C_ + .30, 0), ribs=1)
    x = C_ + .30; L = X_ - x
    petals(segC, x, 0, ZE, [(0, R + .035), (L * .30, R + .085), (L * .42, R + .100), (L * .60, R + .085), (L, R - .075)], [(-.02, R - .035), (L * .35, .40), (L * .5, .39), (L, .405)], 15)
    for k in range(15):                                                 # sawtooth trailing edge
        a = [2 * math.pi * (k + t) / 15 for t in (.06, .5, .94)]; r_ = R - .066
        q = [(X_ - .01, r_ * math.cos(a[0]), ZE + r_ * math.sin(a[0])), (X_ + .11, (r_ - .02) * math.cos(a[1]), ZE + (r_ - .02) * math.sin(a[1])), (X_ - .01, r_ * math.cos(a[2]), ZE + r_ * math.sin(a[2]))]
        for d in (1, -1):
            segC.add(q, orient(q, [(0, 1, 2)], lambda c: d * np.array([0, c[1], c[2] - ZE])), 'NozzleOuter' if d > 0 else 'NozzleInner')
    par = 'lift'
    for name, x, ax, mesh in (('Swivel_A', A_, (1, 0, 0), segA), ('Swivel_B', B_, nb, segB), ('Swivel_C', C_, nc, segC)):
        node(name + '_hinge', par, (x, 0, ZE), ax, (0, 1, 0)); build(name, mesh, name + '_hinge', 40); par = name
    node('Exhaust', 'Swivel_C', (X_, 0, ZE))
    table = swivel_table(); RIG['Swivel_A'] = dict(axis='local X', nozzle_deg=95.)
    json.dump([[round(a, 2) for a in r] for r in table], open('f35b_swivel.json', 'w'))
    # the same table for the game (client/src/view/swivel.ts), with where the nozzle then ends: height and distance ahead of the centre
    t = math.radians(TILT); b, c = Vector((0, math.cos(t), -math.sin(t))), Vector((0, math.cos(t), math.sin(t))); along = lambda d: Vector((0, d, 0))
    for a, q, _ in table:
        q = math.radians(q); e = Matrix.Rotation(math.radians(a), 3, along(1)) @ (along(B_ - A_) + Matrix.Rotation(q, 3, b) @ (along(C_ - B_) + Matrix.Rotation(-q, 3, c) @ along(X_ - C_)))
        print('swivel', [round(v, 2) for v in (a, math.degrees(q), ZE + e.z, CG - A_ - e.y)])

    # ---------------------------------------------------------------- canopy and cockpit
    node('canopy', 'Airframe', (1.76, 0, .52), (0, -1, 0))
    build('CanopyFrame', frame.slab(.03, 'CockpitDark', skip_center=True).both(), 'canopy')
    build('CanopyGlass', glass.outer('Glass', uv=False).both(), 'CanopyFrame', 180)
    RIG['CanopyFrame'] = dict(axis='local X', open_deg=-35)
    ck, rows = Mesh(), []
    for x in ls(1.86, 4.14, 16):
        z = min(lin(x, *zip(*sorted(SILL))), canopy_top(x) - .05); r = min(front, key=lambda r: abs(r[0][0] - x)); y = min((abs(p[2] - z), p[1]) for p in r[:TOP + 1])[1]
        rows.append([(x, y - .012, z), (x, y * .90, z - .08), (x, min(y * .82, .56), .02), (x, 0, .02)])
    v, f = grid(rows); ck.add(v, orient(v, f, lambda c: np.array([0, -c[1], .5 if c[2] < .06 else 0])), 'CockpitDark')
    for r, d in ((rows[0], 1), (rows[-1], -1)):
        q = r + [(r[0][0], 0, r[0][2])]; ck.add(q, orient(q, [tuple(range(5))], lambda c: np.array([d, 0, 0])), 'CockpitDark')
    # bow frame inside the one-piece glass
    bow = []
    for a in ls(math.pi / 2, .06, 14):
        bow.append(hoop(a, .035))
    v, f = grid([bow, [(p[0] + .055, p[1] * .985, p[2] - .004) for p in bow], [(p[0] + .05, p[1] * .93, p[2] - .035) for p in bow], [(p[0] + .005, p[1] * .93, p[2] - .035) for p in bow], bow])
    ck.add(v, orient(v, f, lambda c: np.array([(c[0] - BOW + .04) * 3, 0, 0]) + np.array([0, c[1], c[2] - .7])), 'CockpitDark'); ck.add(v, orient(v, f, lambda c: -np.array([0, c[1], c[2] - .7])), 'CockpitDark')
    ck = ck.both(); cock, pilot = crew(EYE, hud=False); cock.v = [(min(p[0], 4.28), p[1], max(p[2], .02)) for p in cock.v]; ck.extend(cock)
    build('Cockpit', ck, 'Airframe', 40); node('PilotEye', 'Airframe', EYE); build('Pilot', pilot, 'Airframe', 50)

    # ---------------------------------------------------------------- landing gear
    # main legs hang straight down from the wing roots; they fold forwards while the lower half turns, so the wheel lies flat in its bay
    R = .37
    GP, foot, AX, STOW = (9.96, 1.75, -.10), (9.80, 1.75, -1.98 + R), (9.80, 1.95, -1.98 + R), (8.42, 1.727, .085)
    leg = lambda t, dx=0, dy=0: tuple(GP[i] + (foot[i] - GP[i]) * t + (dx, dy, 0)[i] for i in range(3))
    mg, ml = Mesh(), Mesh()
    tube(mg, [(GP[0], GP[1] - .07, GP[2]), (GP[0], GP[1] + .13, GP[2])], [.05, .05], 'GearWhite', 12)
    tube(mg, [leg(0), leg(.2), leg(.62)], [.088, .082, .076], 'GearWhite', 16); tube(mg, [leg(.60), leg(.635)], [.092, .092], 'GearWhite', 18)
    tube(mg, [leg(.12, -.02, .085), leg(.58, -.03, .085)], [.012, .012], 'Rubber', 6); box(mg, leg(.44, .0, -.085), (.10, .05, .12), 'GearWhite', .01)
    tube(ml, [leg(.64), leg(.655)], [.080, .080], 'MetalDark', 18); tube(ml, [leg(.66), leg(.71)], [.092, .088], 'GearWhite', 18); tube(ml, [leg(.70), leg(.96)], [.056, .056], 'Chrome', 14)
    box(ml, leg(1.0), (.12, .11, .17), 'GearWhite', .025); tube(ml, [leg(1.0, 0, .05), (AX[0], AX[1] - .02, AX[2])], [.062, .055], 'GearWhite', 14)
    lathe(ml, (AX[0], AX[1] - .135, AX[2]), (0, 1, 0), [(0, .05), (0, .16), (.035, .16), (.035, .05)], 'MetalDark', 20)
    knee_ = leg(.865, -.20)
    for q in (.055, -.055):
        tube(ml, [leg(.685, -.075, q), (knee_[0], knee_[1] + q * .4, knee_[2])], [.022, .016], 'GearWhite', 8); tube(ml, [leg(1.0, -.07, q), (knee_[0], knee_[1] + q * .4, knee_[2])], [.024, .016], 'GearWhite', 8)
    tube(ml, [(knee_[0], knee_[1] - .045, knee_[2]), (knee_[0], knee_[1] + .045, knee_[2])], [.019, .019], 'MetalDark', 10)
    mw = Mesh(); wheel(mw, AX, R, .22, .19, 9)
    NP, r = (4.16, 0, -.40), .255; NA = (4.00, 0, -1.98 + r)
    ng = Mesh(); tube(ng, [(NP[0], -.13, NP[2]), (NP[0], .13, NP[2])], [.04, .04], 'GearWhite', 12)
    at = lambda t, dy=0, dx=0: (NP[0] + (NA[0] - NP[0]) * t + dx, dy, NP[2] + (NA[2] - NP[2]) * t)
    # one arm down the left side of a single wheel, scissor links behind, one lamp in front: as on the F-35A and B (the C has two wheels)
    tube(ng, [at(0), at(.3), at(.50)], [.064, .062, .060], 'GearWhite', 16)
    for t0, t1, w, mat in ((.455, .490, .082, 'GearWhite'), (.492, .506, .072, 'MetalDark'), (.508, .550, .088, 'GearWhite'), (.550, .562, .066, 'MetalDark')):
        tube(ng, [at(t0), at(t1)], [w, w], mat, 18)
    tube(ng, [at(.56), at(.75)], [.044, .044], 'Chrome', 14)
    tube(ng, [at(.722), at(.775)], [.064, .060], 'GearWhite', 14)
    tube(ng, [at(.757, 0, .01), at(.755, .055, .015), at(.764, .105, .022), at(.790, .130, .030), at(.84, .136, .034), at(.92, .134, .022), at(.975, .130, .004), at(1.012, .128, 0)],
         [.040, .042, .042, .040, .036, .033, .036, .030], 'GearWhite', 12)
    lathe(ng, at(1, .095), (0, 1, 0), [(0, .0), (0, .046), (.062, .046), (.070, .038), (.070, .022), (.076, .020), (.076, 0)], 'GearWhite', 16)
    knee = at(.652, 0, .215)
    for sg in (1, -1):
        tube(ng, [at(.530, sg * .058, .070), (knee[0], sg * .016, knee[2])], [.017, .013], 'GearWhite', 8)
        tube(ng, [at(.748, sg * .050, .050), (knee[0], sg * .016, knee[2])], [.019, .013], 'GearWhite', 8)
    tube(ng, [(knee[0], -.034, knee[2]), (knee[0], .034, knee[2])], [.015, .015], 'MetalDark', 10)
    box(ng, at(.385, .045, -.050), (.05, .07, .06), 'GearWhite', .010)
    tube(ng, [at(.385, .058, -.065), at(.385, .058, -.112)], [.050, .064], 'MetalDark', 18, (True, False)); lathe(ng, at(.385, .058, -.114), (-1, 0, 0), [(-.016, .061), (.004, .040), (.009, 0)], 'LandingLight', 18)
    tube(ng, [at(1, -.062), at(1, .135)], [.024, .024], 'MetalDark', 10)
    nw = Mesh(); wheel(nw, NA, r, .165, .125, 6)
    for sd in (1, -1):
        T, s = left_right(sd); n = f'Gear_Main_{T}'
        a_, b_ = (np.array(flip(q, s)) - np.array(flip(GP, s)) for q in (foot, STOW)); a_, b_ = a_ / np.linalg.norm(a_), b_ / np.linalg.norm(b_)
        hinge_open(n, flip(GP, s), tuple(np.cross(a_, b_)), side_mesh(mg, s), 'gear', math.degrees(math.acos(a_ @ b_)), tuple(b_ - a_)); track_leg(n)
        piston(n, flip((10.12, 1.61, .10), s), flip(leg(.42, .02, -.13), s), .034)
        node(f'{n}_Lower_hinge', n, flip(foot, s), tuple(a_), (-1, 0, 0)); build(f'{n}_Lower', side_mesh(ml, s), f'{n}_Lower_hinge')
        up_leg, turn = P.NODES[n].to_3x3() @ Matrix.Rotation(math.radians(RIG[n]['stowed_deg']), 3, 'X') @ P.NODES[n].to_3x3().inverted(), P.NODES[f'{n}_Lower_hinge'].to_3x3()
        axle = turn.inverted() @ Vector((s, 0, 0)); lift = lambda q: (up_leg @ turn @ Matrix.Rotation(math.radians(q), 3, 'X') @ axle) @ Vector((s * .50, 0, -.866))      # the wheel ends up under the leg, its outer rim higher, like the skin below it
        flat = max(range(-120, 121), key=lift); RIG[f'{n}_Lower'] = dict(axis='local X', stowed_deg=flat, track=[flat * (1 - smoothstep(min(1, max(0, (k / P.STEPS - .30) / .60)))) for k in range(P.STEPS + 1)])
        node(f'Wheel_Main_{T}_axle', f'{n}_Lower', flip(AX, s), (0, -1, 0)); build(f'Wheel_Main_{T}', side_mesh(mw, s), f'Wheel_Main_{T}_axle')
    stowed = math.degrees(math.atan2(NP[0] - NA[0], NP[2] - NA[2]))
    hinge_open('Gear_Nose', NP, (0, -1, 0), ng, 'gear', 90 - stowed + 3.2, (-1, 0, .3)); track_leg('Gear_Nose')
    folding_brace('Gear_Nose', (3.50, 0, -.13), at(.25, 0, -.05), (-.3, 0, -1), .02, (-.145, .145))
    node('Wheel_Nose_axle', 'Gear_Nose', NA, (0, -1, 0)); build('Wheel_Nose', nw, 'Wheel_Nose_axle')

    # ---------------------------------------------------------------- fittings
    ft = Mesh()
    zb = lambda x: edge_z(min(front + rear, key=lambda r: abs(r[0][0] - x)), 0, False)
    # targeting sensor's faceted window under the nose
    base = [(1.16, 0), (1.34, .155), (1.72, .17), (1.98, .075)]; ridge = [(1.35, 0, -.115), (1.44, .06, -.115), (1.66, .062, -.115), (1.80, 0, -.115)]
    rim = [(x, y, edge_z(min(front, key=lambda r: abs(r[0][0] - x)), 0, False) + .015 + y * .12) for x, y in base] + [(1.98, 0, zb(1.98) + .012)]
    e_ = [(x, y, zb(x) + z + .02) for x, y, z in ridge]
    g_ = Mesh(); v = rim + e_
    g_.add(v, orient(v, [(0, 1, 6, 5), (1, 2, 7, 6), (2, 3, 8, 7), (3, 4, 8), (5, 6, 7, 8)], (1.6, 0, zb(1.6) + .1)), 'Visor'); ft.extend(g_.both())
    for s in (1, -1):                                                   # air data probes, infrared camera windows
        w = width(1.15); tube(ft, [(1.28, s * w * .97, .02), (1.18, s * (w + .045), .0), (1.00, s * (w + .055), .0)], [.015, .012, .004], 'MetalDark', 8)
        blob(ft, (1.50, s * .29, edge_z(min(front, key=lambda r: abs(r[0][0] - 1.5)), .29) - .01), (.07, .05, .035), 'Visor', 12, 6)
    for x, up in ((6.35, 1), (10.9, -1)):
        z0 = edge_z(min(rear, key=lambda r: abs(r[0][0] - x)), 0, up > 0) - up * .02; q = [(x + a, k, z0 + up * h) for k in (.008, -.008) for a, h in ((0, 0), (.12, .15), (.21, .15), (.25, 0))]
        ft.add(q, orient(q, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)], (x + .12, 0, z0 + up * .08)), 'Skin2')
    blob(ft, (9.5, 0, edge_z(min(rear, key=lambda r: abs(r[0][0] - 9.5)), 0)), (.06, .03, .03), 'NavR', 8, 5)
    build('Fittings', ft, 'Airframe')

    # ---------------------------------------------------------------- markings
    D = Decals()
    STAR, CODE, SERIAL, BADGE = (0, 0, .5, .25), (.5, 0, 1, .25), (0, .25, .5, .375), (.5, .25, .75, .5)
    NOSTEP, DANGER, RESCUE, BAND = (0, .375, .25, .4375), (.25, .375, .5, .5), (0, .4375, .25, .5), (.75, .25, 1, .375)
    up_ = lambda x, y: wing_z(x, y) + wing_t(x, y); lo_ = lambda x, y: wing_z(x, y) - wing_t(x, y)
    D.put(lambda u, v: (10.15 - v, 3.75 - u, up_(10.15 - v, 3.75 - u)), -.46, .46, -.23, .23, STAR, (0, 0, 1), 12, 8)
    D.put(lambda u, v: (10.15 - v, -3.75 + u, lo_(10.15 - v, 3.75 - u)), -.46, .46, -.23, .23, STAR, (0, 0, -1), 12, 8)

    def flank(x, z, s):
        a, b = sorted(rear if x > BLEND else front, key=lambda r: abs(r[0][0] - x))[:2]; ys = []
        for r in (a, b):
            q = [p for p in r if p[1] > .2]; ys.append(np.interp(-z, [-p[2] for p in q], [p[1] for p in q]))
        t = (x - a[0][0]) / (b[0][0] - a[0][0]); return (x, (ys[0] + (ys[1] - ys[0]) * t) * s, z)
    for s in (1, -1):
        d = 1 if s > 0 else -1                             # text reads aft on the left side and forward on the right
        D.put(lambda u, v: flank(6.75 + d * u, -.24 + v, s), -.38, .38, -.19, .19, STAR, (0, s, 0), 8, 6)
        D.put(lambda u, v: flank(3.05 + d * u, .44 + v, s), -.22, .22, -.05, .05, RESCUE, (0, s, .3), 6, 2)
        D.put(lambda u, v: flank(6.20 + d * u, -.10 + v, s), -.09, .09, -.075, .11, DANGER, (0, s, 0), 4, 3)
        on = lambda x, z: tuple(np.array(FP(z, x, 1)) * (1, s, 1))
        D.put(lambda u, v: on(13.02 + d * u, 1.42 + v), -.40, .40, -.20, .20, CODE, (0, s, .3), 8, 4)
        D.put(lambda u, v: on(12.78 + d * u, 1.02 + v), -.42, .42, -.08, .08, SERIAL, (0, s, .3), 8, 2)
        D.put(lambda u, v: on(13.36 + d * u, 1.90 + v), -.16, .16, -.16, .16, BADGE, (0, s, .3), 5, 5)
        for y in (2.6, 4.2):
            D.put(lambda u, v: (hte(y) + .14 - v, (y - u * d) * s, up_(hte(y) + .14 - v, y - u * d)), -.18, .18, -.045, .045, NOSTEP, (0, 0, 1), 3, 1)
    build('Decals', D.m, 'Airframe', 60)
    L_ = Decals()
    for s in (1, -1):
        L_.put(lambda u, v: flank(1.30 + u, .13 + v + u * .09, s), 0, .5, 0, .055, (0, 0, 1, 1), (0, s, 0), 4, 1)
        L_.put(lambda u, v: tuple(np.array(FP(.70 + v, 12.02 + u + v * .877, 1)) * (1, s, 1)), 0, .05, 0, .34, (0, 0, 1, 1), (0, s, .3), 1, 3)
        L_.put(lambda u, v: (10.40 + u, s * (4.72 + v), up_(10.40 + u, 4.72 + v)), 0, .05, 0, .34, (0, 0, 1, 1), (0, 0, 1), 1, 4)
    L_.m.m = ['FormationLight'] * len(L_.m.m); L_.m.uv = [None] * len(L_.m.uv)
    build('FormationLights', L_.m, 'Airframe', 60)
    P.save(sys.argv[1], 'rig_f35b.json')


if __name__ == '__main__':
    main()
