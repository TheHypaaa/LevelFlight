"""Builds the F-35B in Blender's Python module. Usage: python f35b.py out.blend

Sized to published figures: 15.6 m long, 10.67 m span, 4.36 m tall. The lift fan, its doors, the roll post doors and the
three-bearing swivelling nozzle all move, each about its own local X; `swivel_table` works out the nozzle's angles."""
import json
import math
import sys
import bpy
import numpy as np
from hull import Atlas, edge_z, join, oval, plate, sections, use

ATLAS = Atlas(15.9, 5.42, (10.3, .40, 4.95), 1.30, right=False)
CG = 9.1
kit = use(ATLAS, CG)
from shape_tools import Curve, lin     # noqa: E402

# ================================================================= shape
width = Curve((0, .006), (.12, .055), (.3, .118), (.6, .215), (1.2, .375), (1.8, .515), (2.5, .650), (3.2, .755), (4, .84), (5, .90), (5.4, .92), (7, .97), (10, .97), (13.3, .92))
mid = Curve((0, -.12), (1, -.075), (2, -.01), (4, .09), (5.4, .15), (9, .18), (13.3, .08))
high = Curve((0, .006), (.12, .045), (.3, .092), (.6, .16), (1.2, .27), (2, .375), (2.6, .43), (4, .49), (5.4, .60), (6.3, .68), (7.5, .67), (9, .58), (11, .53), (13.3, .56))
low = Curve((0, .006), (.12, .05), (.3, .105), (.6, .19), (1.2, .335), (2, .51), (3, .675), (4, .80), (5.4, .95), (7, 1.05), (9.5, 1.07), (11, .97), (12, .78), (13.3, .60))
canopy_top = Curve((2.2, .36), (2.45, .50), (2.8, .715), (3.2, .925), (3.6, 1.085), (4.0, 1.175), (4.4, 1.20), (4.9, 1.165), (5.4, 1.10), (6.2, 1.03), (7, .97), (8.5, .82), (10, .60))
canopy_w = Curve((2.2, .02), (2.4, .17), (2.8, .345), (3.3, .465), (4, .535), (4.8, .565), (5.4, .64), (6.3, .74), (7.2, .72), (8.5, .60), (10, .40))
YR, WZ = 1.72, .27                                        # wing root station and height
BLEND, END = 5.38, 13.30
ZE = .06                                                  # height of the engine's axis
edge = Curve((BLEND, 1.50), (6.2, 1.64), (6.80, YR), (11.55, YR), (12.2, 1.50), (13.3, 1.46))
shelf = lambda x: lin(x, [10.4, 12.6], [WZ, .12])


def wing_le(y):
    return 5.65 + .67 * y


def wing_te(y):
    return 11.95 - .21 * y


def foil(t):
    t = min(1., max(0., t))
    return (t ** .56) * ((1 - t) ** .9) / .512


def wing_t(x, y):
    le, te = wing_le(y), wing_te(y)
    return .006 + .0235 * (te - le) * foil((x - le) / (te - le)) if le < x < te else .006


def shoulder_t(x, y):
    Y = edge(x)
    if x <= 6.95:
        root = lin(x, [BLEND, 6.5, 6.95], [.016, .018, wing_t(7.1, YR) * .7])
    elif x < 11.45:
        root = max(wing_t(x, YR), lin(x, [6.95, 7.2], [.03, 0]))
    else:
        root = lin(x, [11.45, 11.9, 12.7, 13.3], [.015, .06, .095, .10])
    s = np.clip((Y - y) / max(Y - .8, .1), 0, 1)
    return (root + lin(x, [BLEND, 7, 11, 13.3], [.05, .10, .10, .04]) * s ** 1.7) * np.clip((Y + .05 - y) / .05, 0, 1)


nac_w = Curve((4.2, 1.44), (BLEND, 1.50), (7, 1.60), (9, 1.60), (10.5, 1.52), (12, 1.42), (13.3, 1.38))
nac_top = Curve((4.2, .30), (BLEND, .34), (8, .38), (11, .36), (12.5, .24), (13.3, .20))
nac_bot = Curve((4.2, -.58), (BLEND, -.68), (6.5, -.80), (9.5, -.82), (11, -.62), (12.3, -.24), (13.3, -.04))
LEAN = .20                                                # the sides lean in toward the belly


def nacelle(x, y, z):
    zt, zb = nac_top(x), nac_bot(x)
    return oval(y + LEAN * np.clip(zt - z, 0, 2), z, 0, (zt + zb) / 2, nac_w(x), (zt - zb) / 2, (zt - zb) / 2, 5)


def field(x):
    def f(y, z):
        d = oval(y, z, 0, mid(x), width(x), high(x), low(x), lin(x, [0, 1, 3, 5.4, 8], [1.9, 1.65, 1.75, 2.5, 3.0]))
        if 2.22 < x < 10:
            t, w = canopy_top(x), canopy_w(x)
            d = join(d, oval(y, z, 0, .30, w, t - .30, .3, lin(x, [3, 5.4, 6.3, 9], [2.05, 2.3, 2.8, 2.3])), lin(x, [2.2, 3, 5, 6, 9], [.10, .05, .06, .16, .3]))
        if x >= BLEND:
            d = join(d, nacelle(x, y, z), lin(x, [BLEND, 6.5, 13.3], [.06, .16, .16]))
            d = join(d, plate(y, z, shelf(x), shoulder_t(x, y), edge(x) + .05), lin(x, [BLEND, 7, 13.3], [.05, .14, .12]))
        return d
    return f


def fin_y(z):
    return 1.34 + (z - .40) * .455


def fin_le(z):
    return lin(z, [.20, .55, 2.38], [10.20, 10.62, 12.78])


def fin_te(z):
    return lin(z, [.20, .55, 2.38], [13.62, 13.66, 13.92])


def fin_t(x, z):
    c = (x - fin_le(z)) / (fin_te(z) - fin_le(z))
    return .005 + lin(z, [.3, 2.38], [.085, .026]) * foil(c)


def stab_le(y):
    return 12.42 + (y - 1.40) * .67


def stab_te(y):
    return lin(y, [1.40, 1.80, 3.33], [15.05, 15.60, 15.24])


STZ = .11


def stab_z(x, y, sd):
    c = (x - stab_le(y)) / (stab_te(y) - stab_le(y))
    return STZ + sd * (.004 + lin(y, [1.40, 3.33], [.070, .020]) * foil(c))


hle = lambda y: wing_le(y) + lin(y, [1.9, 5.2], [.62, .30])            # leading edge flap hinge
hte = lambda y: wing_te(y) - lin(y, [1.9, 5.0], [1.02, .52])           # flaperon hinge
FIN_HINGE = lambda z: lin(z, [.62, 2.2], [12.92, 13.42])

GLASS = [(2.52, .455), (2.36, .56), (3.0, 1.7), (5.06, 1.7), (5.16, .86), (5.08, .70), (4.4, .600), (3.6, .545), (3.0, .500)]
FRAME = [(2.42, .400), (2.24, .52), (3.0, 1.8), (5.14, 1.8), (5.26, .84), (5.16, .645), (4.4, .545), (3.6, .490), (3.0, .445)]
MAIN_LO, MAIN_HI = (7.24, .80, -1.4), (9.66, 1.90, -.34)
NOSE_DOOR = [(2.88, -.02), (2.88, .12), (3.00, .20), (4.72, .20), (4.84, .12), (4.84, -.02)]
FAN, FAN_R = (6.24, 0), .635                              # middle and radius of the lift fan
FAN_TOP = [(5.47, -.02), (5.47, .60), (5.56, .70), (6.92, .70), (7.02, .60), (7.02, -.02)]
FAN_LOW = [(5.53, -.02), (5.53, .56), (5.60, .64), (6.88, .64), (6.95, .56), (6.95, -.02)]
AUX = [(7.16, -.02), (7.16, .40), (7.24, .47), (8.32, .47), (8.40, .40), (8.40, -.02)]
SWIVEL_DOOR = [(12.02, -.02), (12.02, .56), (12.12, .66), (13.4, .66), (13.4, -.02)]
SWIVEL = (12.42, 12.86, 13.44, 14.60)                     # first bearing, second, third, end of the nozzle
TILT = 23.75                                              # lean of the two slanted bearings, degrees
ROLL_POST = (9.72, 2.16)
EYE = (3.98, 0, .90)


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
    from parts import (Decals, Mesh, RIG, Wound, add_skin, blob, box, build, burner, crew, flip, foil_panel, folding_brace, grid, hinge_open, lathe,
                       left_right, loft, ls, merged, node, orient, petals, ring, seg, side_mesh, swing, track_leg, tube, wheel)
    from mathutils import Matrix, Vector
    bpy.ops.wm.read_factory_settings(use_empty=True)
    node('F35B'); node('Airframe', 'F35B'); node('gear', 'Airframe'); node('lift', 'Airframe')

    # ---------------------------------------------------------------- hull skins
    TOP, LOW = 26, 26
    ZB = (-1.3, 1.45)
    mark = lambda x: lin(x, [0, 1.2, 5], [-.12, -.07, .13])
    fore = [0, .03, .07, .13, .22, .35, .5] + seg((.5, 2.2, 13), (2.2, BLEND, 34))[1:]
    aft = seg((BLEND, 7.2, 20), (7.2, 11.4, 30), (11.4, END, 16))
    front = sections([max(x, .004) for x in fore], field, 2.0, *ZB, TOP, LOW, mark)
    rear = sections([x + (1e-4 if i == 0 else 0) for i, x in enumerate(aft)], field, 2.0, *ZB, TOP, LOW, mark)

    def mode(c):
        x, y, z = c
        if x < BLEND:
            if z > mid(x):
                return 'side' if 2.3 < x < 5.3 and z > .44 and y > .24 else 'top'
            return 'bot' if y < width(x) * .60 else 'side'
        if z > .20 and y > .95 or abs(z - shelf(x)) < .10 and y > 1.3:
            return 'top' if z > shelf(x) - .02 else 'bot'
        if z > .30:
            return 'top'
        return 'bot' if y < 1.02 else 'side'

    skF, skR = Wound(), Wound()
    skF.sheet(front, mode); skR.sheet(rear, mode)
    hull = Mesh()
    glass = skF.cut(GLASS, 'xz'); frame = skF.cut(FRAME, 'xz')
    under, over = (lambda c, n: n.z < -.05), (lambda c, n: n.z > .05)
    nose_bay = skF.cut(NOSE_DOOR, 'xy', under)
    main_bay = skR.cut_box(MAIN_LO, MAIN_HI)
    fan_top, aux = skR.cut(FAN_TOP, 'xy', over), skR.cut(AUX, 'xy', over)
    fan_low, sw_door = skR.cut(FAN_LOW, 'xy', under), skR.cut(SWIVEL_DOOR, 'xy', under)
    hull.extend(skF.rest()); hull.extend(skR.rest())
    hull.extend(nose_bay.cavity(lambda p: (p[0], p[1] * .99, -.055), 'Bay'))

    # main gear bay: walls follow the edge of the opening
    x0, x1, y0, y1, z1 = MAIN_LO[0], MAIN_HI[0], MAIN_LO[1], 1.46, .21
    for x, d in ((x0, 1), (x1, -1)):
        rim = sorted({(round(p[1], 4), round(p[2], 4)) for p in main_bay.v if abs(p[0] - x) < 1e-3})
        q = [(x, *p) for p in rim] + [(x, min(y1, rim[-1][0]), z1), (x, y0, z1)]
        hull.add(q, orient(q, [tuple(range(len(q)))], lambda c: np.array((d, 0, 0), float)), 'Bay')
    zi = lambda x: min(p[2] for p in main_bay.v if abs(p[0] - x) < 1e-3)
    for q, d in (([(x0, y0, zi(x0)), (x1, y0, zi(x1)), (x1, y0, z1), (x0, y0, z1)], (0, 1, 0)),
                 ([(x0, y1 - .02, -.36), (x1, y1 - .02, -.36), (x1, y1 - .02, z1), (x0, y1 - .02, z1)], (0, -1, 0)), ([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], (0, 0, -1))):
        hull.add(q, orient(q, [(0, 1, 2, 3)], lambda c: np.array(d, float)), 'Bay')
    det = Mesh()
    for x in ls(7.6, 9.4, 7):
        box(det, (x, 1.13, .195), (.04, .6, .03), 'Bay'); box(det, (x, .812, -.25), (.04, .024, .84), 'Bay')
    for z in (-.05, -.6):
        tube(det, [(7.35, .825, z), (9.55, .825, z)], [.012, .012], 'Chrome', 6)
    for x in ls(3.05, 4.7, 7):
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
    deck(hull, fan_top, .56, 1, 'Duct'); deck(hull, fan_low, -.62, -1, 'Duct')
    half = [math.pi * k / 24 for k in range(25)]
    lip = [(FAN_R + .035, .565), (FAN_R + .02, .59), (FAN_R - .01, .59), (FAN_R - .03, .55), (FAN_R - .03, .30), (FAN_R - .03, -.45), (FAN_R, -.62)]
    v, f = grid([[(fx + r * math.cos(a), r * math.sin(a), z) for a in half] for r, z in lip])
    hull.add(v, orient(v, f, lambda c: np.array([fx - c[0], -c[1], .6 if c[2] > .56 else 0])), 'NozzleInner')
    # air for the main engine
    hull.extend(aux.cavity(lambda p: (p[0], p[1] * .95, .28), 'Duct', 'Hot'))
    for x in ls(7.35, 8.2, 6):
        box(det, (x, .22, .42), (.02, .46, .16), 'MetalDark')

    # ---------------------------------------------------------------- tunnel round the swivelling nozzle
    ts = ls(0, 1, 15)
    def tunnel(x):
        top_, yd = edge_z(min(rear, key=lambda r: abs(r[0][0] - x)), 0) - .025, .66
        zd = lin(x, *zip(*sorted({(round(p[0], 4), p[2]) for p in sw_door.v if abs(p[1] - .66) < 1e-3})))
        w = min(.84, edge(x) - .3)
        r = []
        for t in ts[:-1]:
            a = math.pi / 2 - t * math.pi * .78
            c, s = max(0, math.cos(a)) ** .7, math.sin(a)
            r.append((x, w * c, ZE + (top_ - ZE if s > 0 else .62) * math.copysign(abs(s) ** .8, s)))
        return [(x, y, max(z, zd + .03)) for _, y, z in r] + [(x, yd, zd)]
    TX = ls(12.12, END, 7)
    tun = [tunnel(x) for x in TX]
    v, f = grid(tun); hull.add(v, orient(v, f, lambda c: np.array([0, -c[1], ZE - c[2]])), 'Hot')
    q = tun[0] + [(TX[0], 0, tun[0][-1][2])]
    hull.add(q, orient(q, [tuple(range(len(q)))], lambda c: np.array([1, 0, 0])), 'Hot')
    sill = [(12.02, p[1], p[2]) for p in sorted(sw_door.v, key=lambda p: p[1]) if abs(p[0] - 12.02) < 1e-3]
    v, f = grid([sill, [(TX[0], p[1], p[2] + .02) for p in sill]]); hull.add(v, orient(v, f, lambda c: np.array([0, 0, -1])), 'Hot')
    # rear edge: skin to tunnel
    e = [p for p in rear[-1] if not (p[1] < .66 and p[2] < 0)]
    e = [p for p in e] + [tun[-1][-1]]
    n = 60
    def even(l):
        l = np.array(l, float); s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(l, axis=0), axis=1))]
        return [tuple(np.interp(t * s[-1], s, l[:, k]) for k in range(3)) for t in ls(0, 1, n)]
    v, f = grid([even(e), even(tun[-1])]); hull.add(v, orient(v, f, lambda c: np.array([1, 0, 0])), 'SkinEdge')
    hull.extend(det)

    # ---------------------------------------------------------------- intakes: cowl ahead of the blend station
    def cowl(x, grow=0., rake=0., n=30):
        """Top, outside and bottom of the intake, from body to body; the lip reaches furthest forward away from the body."""
        zt, zb, W = nac_top(max(x, 4.2)) + grow, nac_bot(max(x, 4.2)) - grow, nac_w(max(x, 4.2)) + grow
        r = []
        for i in range(n + 1):
            t = math.pi / 2 - math.pi * i / n
            c, s = max(0, math.cos(t)), math.sin(t)
            y, z = W * c ** .4, (zt + zb) / 2 + (zt - zb) / 2 * math.copysign(abs(s) ** .4, s)
            y -= LEAN * max(0, zt - z)
            y = max(y, .55)
            r.append((x + rake * (.75 * max(0, 1.42 - y) + .30 * (zt - z)), y, z))
        return r
    outer = [cowl(x, g, k) for x, g, k in ((4.36, -.030, 1), (4.375, -.008, 1), (4.42, 0, .97), (4.7, 0, .70), (5.0, 0, .35), (5.25, 0, .08), (BLEND + .02, 0, 0))]
    v, f = grid(outer); axis = lambda c: np.array([0, c[1] - .6, (c[2] + .15) * 1.6])
    add_skin(hull, v, orient(v, f, axis), lambda c: 'top' if c[2] > nac_top(c[0]) - .09 else ('bot' if c[1] < 1.02 and c[2] < -.4 else 'side'))
    inner = [cowl(x, g, k) for x, g, k in ((4.36, -.030, 1), (4.38, -.055, 1), (4.46, -.066, .95), (4.9, -.08, .45))]
    inner += [[(BLEND - .03, .55 + (y - .55) * .80, z * .84 - .02) for _, y, z in cowl(BLEND, -.09)]]
    v, f = grid(inner); hull.add(v, orient(v, f, lambda c: -axis(c)), 'Duct')
    e = inner[-1]; hull.add(e, orient(e, [tuple(range(len(e)))], lambda c: np.array([-1, 0, 0])), 'Hot')
    bump = Mesh(); blob(bump, (4.92, .80, -.16), (.62, .20, .36), 'Skin2', 26, 14); hull.extend(bump)
    # step behind the cowl, where the nacelle section starts
    v, f = grid([[(BLEND + .001, y, z) for _, y, z in cowl(BLEND)], [(BLEND + .001, y * .93, z * .9) for _, y, z in cowl(BLEND)]]); hull.add(v, orient(v, f, lambda c: np.array([-1, 0, 0])), 'Hot')

    # ---------------------------------------------------------------- tail booms that carry the stabilators
    boom, loops = Mesh(), []
    r1 = [p for p in rear[-1] if p[1] > .84]
    for t in ls(0, 1, 9):
        x = END - .005 + 1.02 * t; k = 1 - t ** 1.6; ya, yb = .84 + .30 * t, 1.44 - .02 * t
        up_ = lambda y: max([p[2] for p in r1 if abs(p[1] - y) < .09 and p[2] > shelf(END) - .02] or [.22]); dn = lambda y: min([p[2] for p in r1 if abs(p[1] - y) < .09] or [.0])
        q = lambda y, s: STZ + ((up_(y) if s > 0 else dn(y)) - STZ) * k + s * .014 * (1 - k)
        ys = ls(ya, yb, 6)
        loops.append([(x, y, q(y, 1)) for y in ys] + [(x, y, q(y, -1)) for y in ys[::-1]])
    v, f = grid(loops, close=True); f = orient(v, f, lambda c: np.array([0, (c[1] - 1.14) * .5, c[2] - STZ]))
    add_skin(boom, v, f, lambda c: 'top' if c[2] > STZ else 'bot')
    l = loops[-1]; boom.add(l, orient(l, [tuple(range(len(l)))], lambda c: np.array([1, 0, 0])), 'SkinEdge')
    hull.extend(boom)
    build('Hull', hull.both(), 'Airframe', 40)

    # ---------------------------------------------------------------- doors
    height = lambda pan, x, y: min(pan.v, key=lambda p: math.dist(p[:2], (x, y)))[2]
    for sd in (1, -1):
        T, s = left_right(sd)
        ya, yb = (max(p[1] for p in main_bay.v if abs(p[0] - x) < .15 and p[2] > -.45) for x in (MAIN_LO[0], MAIN_HI[0]))
        hinge_open(f'GearDoor_Main_{T}', flip((MAIN_LO[0], ya + .005, -.345), s), (MAIN_HI[0] - MAIN_LO[0], (yb - ya) * s, 0), side_mesh(main_bay.slab(.022, 'Bay'), s), 'gear', 118, (0, s, .4))
        za, zb = height(nose_bay, 3.0, .20), height(nose_bay, 4.72, .20)
        hinge_open(f'GearDoor_Nose_{T}', flip((3.0, .202, za), s), (1.72, 0, zb - za), side_mesh(nose_bay.slab(.02, 'Bay'), s), 'gear', 94, (0, s, -.5))
        za, zb = height(fan_low, 5.6, .64), height(fan_low, 6.88, .64)
        hinge_open(f'FanDoor_Lower_{T}', flip((5.6, .642, za), s), (1.28, 0, zb - za), side_mesh(fan_low.slab(.022, 'Duct'), s), 'lift', 96, (0, s, -.5))
        za, zb = height(aux, 7.24, .47), height(aux, 8.32, .47)
        hinge_open(f'AuxDoor_{T}', flip((7.24, .472, za), s), (1.08, 0, zb - za), side_mesh(aux.slab(.022, 'Duct'), s), 'lift', 82, (0, s, .5))
        za, zb = height(sw_door, 12.12, .66), height(sw_door, 13.28, .66)
        hinge_open(f'SwivelDoor_{T}', flip((12.12, .662, za), s), (1.16, 0, zb - za), side_mesh(sw_door.slab(.022, 'Duct'), s), 'lift', 88, (0, s, -.5))
    hinge_open('FanDoor', (7.03, 0, height(fan_top, 7.02, 0) + .005), (0, -1, 0), fan_top.slab(.03, 'Duct', skip_center=True).both(), 'lift', 66, (0, 0, 1))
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
        a = 2 * math.pi * k / 18; q = [(fx + r * math.cos(a + b), r * math.sin(a + b), z) for r, b, z in ((.05, 0, .12), (.6, 0, .12), (.6, .05, -.06), (.05, .05, -.06))]
        for d in (1, -1):
            st.add(q, orient(q, [(0, 1, 2, 3)], lambda c: np.array([-math.sin(a) * d, math.cos(a) * d, 0])), 'MetalDark')
    for x in ls(fx - .5, fx + .5, 7):
        w = math.sqrt(max(.01, .59 ** 2 - (x - fx) ** 2)); box(st, (x, 0, -.50), (.018, 2 * w, .17), 'Metal', 0, Matrix.Rotation(math.radians(8), 3, 'Y'))
    q = ring((fx, 0, -.08), (0, 0, 1), .60, 24); st.add(q, orient(q, [tuple(range(24))], lambda c: np.array([0, 0, 1])), 'Hot'); st.add(q, orient(q, [tuple(range(24))], lambda c: np.array([0, 0, -1])), 'Hot')
    build('LiftFanCase', st, 'lift', 30)

    # ---------------------------------------------------------------- wings and tail
    tb = ('top', 'bot')
    WP = lambda y, x, sd: (x, y, WZ + sd * (wing_t(x, y) + .0008))
    G, TIP = .006, 5.335
    wing = Mesh()
    wing.extend(foil_panel(WP, [YR - .02, 1.90 - G], wing_le, wing_te, 20, tb, le=True, ends=(False, True)))
    wing.extend(foil_panel(WP, ls(1.90 - G, 4.98, 12), lambda y: hle(y) + G, lambda y: hte(y) - G, 12, tb, ends=(False, True)))
    wing.extend(foil_panel(WP, ls(4.98, 5.20, 3), lambda y: hle(y) + G, wing_te, 14, tb))
    wing.extend(foil_panel(WP, [5.20 + G, TIP], lambda y: wing_le(y) + (y - 5.20) * 1.2, lambda y: wing_te(y) - (y - 5.20) * .8, 14, tb, le=True))
    box(wing, (9.72, TIP - .012, WZ), (.20, .03, .035), 'NavL', .008)
    for y, x0_, L in ((2.75, 9.9, 1.7), (4.05, 9.95, 1.35)):             # flap actuator fairings
        loops = []
        for t in ls(0, 1, 11):
            x = x0_ + L * t; k = max(.03, math.sin(math.pi * t ** .8) ** .75); z = WZ - wing_t(min(x, hte(y) - .02), y)
            loops.append([(x, y + .085 * k * math.cos(a), z + .015 + (.12 * k * math.sin(a) if math.sin(a) < 0 else .01 * math.sin(a))) for a in ls(0, 2 * math.pi, 11)[:-1]])
        loft(wing, loops, 'Skin2')
    # roll post under the wing root: a square opening with its nozzle behind a small door
    rx, ry = ROLL_POST; zu = lambda x, y: WZ - wing_t(x, y) - .001
    plate_ = lambda m, d, off, mat, uv=None: [m.add(v, orient(v, f, lambda c: np.array([0, 0, k])), mat, uv if k < 0 else None) for v, f in [grid([[(x, y, zu(x, y) - off - (.004 if k < 0 else 0)) for x in ls(rx - d, rx + d, 6)] for y in ls(ry - d, ry + d, 6)])] for k in (1, -1)]
    plate_(wing, .185, .0015, 'Hot')
    lathe(wing, (rx, ry, zu(rx, ry) - .0025), (0, 0, -1), [(0, .150), (.003, .150), (.003, .118), (0, .112)], 'Metal', 24)

    ca = 1 / math.hypot(1, .455); FP = lambda z, x, sd: (x, fin_y(z) + sd * fin_t(x, z) * ca, z - sd * fin_t(x, z) * .455 * ca)
    fu, fin = ('fin', 'finR'), Mesh()
    fin.extend(foil_panel(FP, sorted({.22, .40, .62 - G}), fin_le, fin_te, 22, fu, le=True))
    fin.extend(foil_panel(FP, ls(.62 - G, 2.20, 11), fin_le, lambda z: FIN_HINGE(z) - G, 16, fu, le=True))
    fin.extend(foil_panel(FP, [2.20, 2.30, 2.38], lambda z: fin_le(z) + max(0, z - 2.3) * 1.4, fin_te, 18, fu, le=True))
    rud = foil_panel(FP, ls(.62 + G, 2.20 - 2 * G, 10), lambda z: FIN_HINGE(z) + G, fin_te, 8, fu, bulge=True)
    SP = lambda y, x, sd: (x, y, stab_z(x, y, sd))
    stab = foil_panel(SP, sorted(set(ls(1.46, 3.33, 10)) | {1.80}), stab_le, stab_te, 20, tb, le=True)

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
        control(f'Flaperon_{T}', (hte(1.92), 1.92, WZ), (hte(4.96), 4.96, WZ), foil_panel(WP, ls(1.90 + G, 4.98 - 2 * G, 10), lambda y: hte(y) + G, wing_te, 8, tb, bulge=True), 25, 'trailing edge down')
        control(f'LEFlap_{T}', (hle(1.92), 1.92, WZ), (hle(5.18), 5.18, WZ), foil_panel(WP, ls(1.90 + G, 5.20 - G, 12), wing_le, hle, 8, tb, le=True), 30, 'leading edge UP (use negative to droop)')
        control(f'Stabilator_{T}', (14.02, 1.46, STZ), (14.02, 3.33, STZ), stab, 25, 'trailing edge down')
        control(f'Rudder_{T}', (FIN_HINGE(.62), fin_y(.62), .62), (FIN_HINGE(2.2), fin_y(2.2), 2.2), rud, 30, 'trailing edge right', up=(-1, 0, 0))
        m = Mesh(); tube(m, [(14.02, 1.30, STZ), (14.02, 1.49, STZ)], [.055, .055], 'MetalDark', 12); build(f'StabShaft_{T}', side_mesh(m, s), 'Airframe')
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
    petals(segC, x, 0, ZE, [(0, R + .035), (L * .35, R + .040), (L * .72, R - .01), (L, R - .075)], [(-.02, R - .035), (L * .35, .40), (L * .5, .39), (L, .405)], 15)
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
    node('canopy', 'Airframe', (2.45, 0, .42), (0, -1, 0))
    build('CanopyFrame', frame.slab(.03, 'CockpitDark', skip_center=True).both(), 'canopy')
    build('CanopyGlass', glass.outer('Glass', uv=False).both(), 'CanopyFrame', 180)
    RIG['CanopyFrame'] = dict(axis='local X', open_deg=-35)
    ck, rows = Mesh(), []
    low_edge = sorted(p for p in FRAME if p[1] < .70)
    for x in ls(2.52, 5.05, 16):
        z = lin(x, *zip(*low_edge)); r = min(front, key=lambda r: abs(r[0][0] - x)); y = min((abs(p[2] - z), p[1]) for p in r[:TOP + 1])[1]
        rows.append([(x, y - .012, z), (x, y * .90, z - .08), (x, min(y * .82, .56), .02), (x, 0, .02)])
    v, f = grid(rows); ck.add(v, orient(v, f, lambda c: np.array([0, -c[1], .5 if c[2] < .06 else 0])), 'CockpitDark')
    for r, d in ((rows[0], 1), (rows[-1], -1)):
        q = r + [(r[0][0], 0, r[0][2])]; ck.add(q, orient(q, [tuple(range(5))], lambda c: np.array([d, 0, 0])), 'CockpitDark')
    # bow frame inside the one-piece glass
    bow = []
    for a in ls(math.pi / 2, .06, 14):
        x = 3.80 - .12 * math.sin(a); w_, t_ = canopy_w(x) - .035, canopy_top(x) - .035 - .52; bow.append((x, max(.0, w_ * math.cos(a)), .52 + t_ * math.sin(a)))
    v, f = grid([bow, [(p[0] + .055, p[1] * .985, p[2] - .004) for p in bow], [(p[0] + .05, p[1] * .93, p[2] - .035) for p in bow], [(p[0] + .005, p[1] * .93, p[2] - .035) for p in bow], bow])
    ck.add(v, orient(v, f, lambda c: np.array([(c[0] - 3.76) * 3, 0, 0]) + np.array([0, c[1], c[2] - .6])), 'CockpitDark'); ck.add(v, orient(v, f, lambda c: -np.array([0, c[1], c[2] - .6])), 'CockpitDark')
    ck = ck.both(); cock, pilot = crew(EYE, hud=False); cock.v = [(p[0], p[1], max(p[2], .02)) for p in cock.v]; ck.extend(cock)
    build('Cockpit', ck, 'Airframe', 40); node('PilotEye', 'Airframe', EYE); build('Pilot', pilot, 'Airframe', 50)

    # ---------------------------------------------------------------- landing gear
    R = .37
    GP, AX = (9.20, 1.17, -.30), (9.42, 1.86, -1.98 + R)
    ax, deg, stow = swing(GP, AX, (7.78, 1.10, -.25))
    foot = (AX[0], AX[1] - .19, AX[2]); leg = lambda t, dx=0, dy=0: tuple(GP[i] + (foot[i] - GP[i]) * t + (dx, dy, 0)[i] for i in range(3))
    mg = Mesh()
    tube(mg, [leg(0), leg(.25), leg(.6)], [.085, .078, .070], 'GearWhite', 14); tube(mg, [leg(.58), leg(.62)], [.080, .080], 'MetalDark', 16); tube(mg, [leg(.6), leg(.95)], [.048, .048], 'Chrome', 12)
    tube(mg, [leg(.9), leg(1.03)], [.070, .066], 'GearWhite', 12); tube(mg, [(foot[0], foot[1] - .04, foot[2]), (AX[0], AX[1] - .02, AX[2])], [.050, .050], 'GearWhite', 12)
    lathe(mg, (AX[0], AX[1] - .135, AX[2]), (0, 1, 0), [(0, .05), (0, .17), (.045, .17), (.045, .05)], 'MetalDark', 20)
    tube(mg, [leg(.10, -.03, .07), leg(.5, -.05, .06), leg(.95, -.05, .03)], [.010] * 3, 'Rubber', 6)
    for q in (-.03, .03):
        tube(mg, [leg(.56, .06, q), leg(.76, .17, q), leg(.96, .05, q)], [.018, .015, .018], 'GearWhite', 8)
    mw = Mesh(); wheel(mw, AX, R, .22, .19, 9)
    NP, r = (4.62, 0, -.40), .255; NA = (4.46, 0, -1.98 + r)
    ng = Mesh(); tube(ng, [(NP[0], -.13, NP[2]), (NP[0], .13, NP[2])], [.04, .04], 'GearWhite', 12)
    at = lambda t, dy=0, dx=0: (NP[0] + (NA[0] - NP[0]) * t + dx, dy, NP[2] + (NA[2] - NP[2]) * t)
    tube(ng, [at(0), at(.3), at(.55)], [.062, .058, .054], 'GearWhite', 14); tube(ng, [at(.53), at(.57)], [.064, .064], 'MetalDark', 14); tube(ng, [at(.55), at(.74)], [.038, .038], 'Chrome', 12)
    box(ng, at(.755), (.10, .27, .06), 'GearWhite', .015)
    for sg in (1, -1):
        tube(ng, [at(.75, sg * .115), at(1, sg * .115)], [.028, .032], 'GearWhite', 10)
        tube(ng, [at(.46, sg * .075, -.06), at(.46, sg * .075, -.10)], [.048, .054], 'MetalDark', 14, (True, False)); lathe(ng, at(.46, sg * .075, -.102), (-1, 0, 0), [(-.015, .051), (.004, .033), (.008, 0)], 'LandingLight', 14)
    tube(ng, [at(1, -.135), at(1, .135)], [.026, .026], 'MetalDark', 10)
    nw = Mesh(); wheel(nw, NA, r, .165, .125, 6)
    for sd in (1, -1):
        T, s = left_right(sd); n = f'Gear_Main_{T}'
        hinge_open(n, flip(GP, s), flip(ax, s) if s > 0 else (-ax[0], ax[1], -ax[2]), side_mesh(mg, s), 'gear', deg, tuple(np.array(flip(stow, s)) - np.array(flip(AX, s)))); track_leg(n)
        folding_brace(n, flip((8.52, 1.28, .02), s), flip(leg(.40, -.05, .0), s), (1, 0, .5), .026)
        node(f'Wheel_Main_{T}_axle', n, flip(AX, s), (0, -1, 0)); build(f'Wheel_Main_{T}', side_mesh(mw, s), f'Wheel_Main_{T}_axle')
    stowed = math.degrees(math.atan2(NP[0] - NA[0], NP[2] - NA[2]))
    hinge_open('Gear_Nose', NP, (0, -1, 0), ng, 'gear', 90 - stowed + 1.7, (-1, 0, .3)); track_leg('Gear_Nose')
    folding_brace('Gear_Nose', (3.86, 0, -.13), at(.36, 0, -.05), (-.3, 0, -1), .02, (-.165, .165))
    node('Wheel_Nose_axle', 'Gear_Nose', NA, (0, -1, 0)); build('Wheel_Nose', nw, 'Wheel_Nose_axle')

    # ---------------------------------------------------------------- gun pod on the centre line
    pod, loops = Mesh(), []
    for x, w, h_, zc in ((7.30, .02, .02, -1.03), (7.42, .10, .09, -1.03), (7.75, .19, .16, -1.03), (8.3, .235, .20, -1.02), (9.4, .235, .20, -1.02), (10.1, .17, .15, -.98), (10.6, .06, .07, -.92), (10.72, .01, .01, -.90)):
        loops.append([(x, w * abs(math.cos(a)) ** .75 * math.copysign(1, math.cos(a)), zc + h_ * abs(math.sin(a)) ** .75 * math.copysign(1, math.sin(a))) for a in ls(0, 2 * math.pi, 25)[:-1]])
    loft(pod, loops, 'Skin2'); box(pod, (8.85, 0, -.88), (1.5, .16, .16), 'Skin2', .02)
    tube(pod, [(7.50, .10, -1.05), (7.22, .10, -1.05)], [.042, .042], 'MetalDark', 14); q = ring((7.219, .10, -1.05), (1, 0, 0), .032, 12); pod.add(q, orient(q, [tuple(range(12))], lambda c: np.array([-1, 0, 0])), 'Hot')
    build('GunPod', pod, 'Airframe', 40)

    # ---------------------------------------------------------------- fittings
    ft = Mesh()
    zb = lambda x: edge_z(min(front + rear, key=lambda r: abs(r[0][0] - x)), 0, False)
    # targeting sensor's faceted window under the nose
    base = [(1.62, 0), (1.78, .155), (2.10, .17), (2.36, .075)]; ridge = [(1.80, 0, -.115), (1.88, .06, -.115), (2.06, .062, -.115), (2.16, 0, -.115)]
    rim = [(x, y, edge_z(min(front, key=lambda r: abs(r[0][0] - x)), 0, False) + .015 + y * .12) for x, y in base] + [(2.36, 0, zb(2.36) + .012)]
    e_ = [(x, y, zb(x) + z + .02) for x, y, z in ridge]
    g_ = Mesh(); v = rim + e_
    g_.add(v, orient(v, [(0, 1, 6, 5), (1, 2, 7, 6), (2, 3, 8, 7), (3, 4, 8), (5, 6, 7, 8)], (2.0, 0, zb(2.0) + .1)), 'Visor'); ft.extend(g_.both())
    for s in (1, -1):                                                   # air data probes, infrared camera windows
        w = width(1.35); tube(ft, [(1.48, s * w * .97, mid(1.4) - .06), (1.38, s * (w + .045), mid(1.4) - .075), (1.20, s * (w + .055), mid(1.4) - .075)], [.015, .012, .004], 'MetalDark', 8)
        blob(ft, (1.62, s * width(1.62) * .52, mid(1.62) + high(1.62) * .80), (.07, .05, .035), 'Visor', 12, 6)
    for x, up in ((8.9, 1), (11.2, -1)):
        z0 = edge_z(min(rear, key=lambda r: abs(r[0][0] - x)), 0, up > 0) - up * .02; q = [(x + a, k, z0 + up * h) for k in (.008, -.008) for a, h in ((0, 0), (.12, .15), (.21, .15), (.25, 0))]
        ft.add(q, orient(q, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)], (x + .12, 0, z0 + up * .08)), 'Skin2')
    blob(ft, (9.5, 0, edge_z(min(rear, key=lambda r: abs(r[0][0] - 9.5)), 0)), (.06, .03, .03), 'NavR', 8, 5)
    build('Fittings', ft, 'Airframe')

    # ---------------------------------------------------------------- markings
    D = Decals()
    STAR, CODE, SERIAL, BADGE = (0, 0, .5, .25), (.5, 0, 1, .25), (0, .25, .5, .375), (.5, .25, .75, .5)
    NOSTEP, DANGER, RESCUE, BAND = (0, .375, .25, .4375), (.25, .375, .5, .5), (0, .4375, .25, .5), (.75, .25, 1, .375)
    up_ = lambda x, y: WZ + wing_t(x, y)
    D.put(lambda u, v: (9.55 - v, 3.75 - u, up_(9.55 - v, 3.75 - u)), -.46, .46, -.23, .23, STAR, (0, 0, 1), 12, 8)
    D.put(lambda u, v: (9.55 - v, -3.75 + u, 2 * WZ - up_(9.55 - v, 3.75 - u)), -.46, .46, -.23, .23, STAR, (0, 0, -1), 12, 8)

    def flank(x, z, s):
        a, b = sorted(rear if x > BLEND else front, key=lambda r: abs(r[0][0] - x))[:2]; ys = []
        for r in (a, b):
            q = [p for p in r if p[1] > .2]; ys.append(np.interp(-z, [-p[2] for p in q], [p[1] for p in q]))
        t = (x - a[0][0]) / (b[0][0] - a[0][0]); return (x, (ys[0] + (ys[1] - ys[0]) * t) * s, z)
    for s in (1, -1):
        d = 1 if s > 0 else -1                             # text reads aft on the left side and forward on the right
        D.put(lambda u, v: flank(6.25 + d * u, -.24 + v, s), -.38, .38, -.19, .19, STAR, (0, s, 0), 8, 6)
        D.put(lambda u, v: flank(3.75 + d * u, .30 + v, s), -.22, .22, -.05, .05, RESCUE, (0, s, .3), 6, 2)
        D.put(lambda u, v: flank(5.62 + d * u, .10 + v, s), -.09, .09, -.075, .11, DANGER, (0, s, 0), 4, 3)
        on = lambda x, z: tuple(np.array(FP(z, x, 1)) * (1, s, 1))
        D.put(lambda u, v: on(12.62 + d * u, 1.42 + v), -.42, .42, -.21, .21, CODE, (0, s, .3), 8, 4)
        D.put(lambda u, v: on(12.35 + d * u, 1.02 + v), -.42, .42, -.08, .08, SERIAL, (0, s, .3), 8, 2)
        D.put(lambda u, v: on(12.95 + d * u, 1.90 + v), -.16, .16, -.16, .16, BADGE, (0, s, .3), 5, 5)
        for y in (2.6, 4.2):
            D.put(lambda u, v: (hte(y) + .14 - v, (y - u * d) * s, up_(hte(y) + .14 - v, y - u * d)), -.18, .18, -.045, .045, NOSTEP, (0, 0, 1), 3, 1)
    build('Decals', D.m, 'Airframe', 60)
    L_ = Decals()
    for s in (1, -1):
        L_.put(lambda u, v: flank(2.05 + u, .02 + v + u * .05, s), 0, .5, 0, .055, (0, 0, 1, 1), (0, s, 0), 4, 1)
        L_.put(lambda u, v: tuple(np.array(FP(.60 + v, 11.12 + u + v * 1.18, 1)) * (1, s, 1)), 0, .05, 0, .34, (0, 0, 1, 1), (0, s, .3), 1, 3)
        L_.put(lambda u, v: (9.95 + u, s * (4.72 + v), up_(9.95 + u, 4.72 + v)), 0, .05, 0, .34, (0, 0, 1, 1), (0, 0, 1), 1, 4)
    L_.m.m = ['FormationLight'] * len(L_.m.m); L_.m.uv = [None] * len(L_.m.uv)
    build('FormationLights', L_.m, 'Airframe', 60)
    P.save(sys.argv[1], 'rig_f35b.json')


if __name__ == '__main__':
    main()
