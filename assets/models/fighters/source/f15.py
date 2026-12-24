"""Builds the F-15C in Blender's Python module. Usage: python f15.py out.blend

Sized to published figures: 19.43 m long, 13.05 m span, 5.63 m tall, 56.5 m2 wing with a 45 degree leading edge, 8.61 m across the
tailplanes, 5.42 m wheelbase, 2.75 m track. Finer shapes were judged by eye, without photographs to measure from."""
import math
import sys
import bpy
import numpy as np
from hull import Atlas, edge_z, join, oval, plate, sections, step_wall, use  # noqa: F401

ATLAS = Atlas(19.75, 6.60, (13.55, .30, 6.55), 1.74, right=False)
CG = 9.9
kit = use(ATLAS, CG)
from shape_tools import Curve, lin, smoothstep     # noqa: E402,F401

# ================================================================= shape
width = Curve((0, .008), (.12, .06), (.3, .12), (.8, .265), (1.3, .39), (1.75, .485), (2.5, .60), (3.2, .665), (4, .70), (5, .71), (6.5, .71), (7.5, .78), (9, .90), (12, .92), (14, .78), (16.75, .50))
mid = Curve((0, -.10), (.8, -.08), (1.75, -.05), (3, .0), (5, .04), (8, .08), (12, .08), (16.75, .02))
high = Curve((0, .008), (.12, .06), (.3, .12), (.8, .26), (1.3, .37), (1.75, .45), (2.5, .52), (3.2, .555), (4, .59), (5, .64), (6, .75), (7, .84), (8, .84), (10, .76), (12, .69), (14, .60), (16.75, .47))
low = Curve((0, .008), (.12, .06), (.3, .12), (.8, .265), (1.3, .39), (1.75, .48), (2.5, .57), (3.2, .625), (4, .68), (5, .72), (7, .76), (10, .78), (13, .72), (15, .62), (16.75, .50))
canopy_top = Curve((3.0, .56), (3.25, .80), (3.6, 1.15), (4.0, 1.45), (4.4, 1.61), (4.85, 1.67), (5.3, 1.63), (5.9, 1.47), (6.5, 1.24), (7.1, 1.06), (8.0, .93), (9.0, .80))
canopy_w = Curve((3.0, .05), (3.2, .22), (3.6, .40), (4.1, .50), (4.8, .545), (5.4, .54), (6.0, .47), (6.6, .38), (7.4, .30), (9.0, .2))
YR, ZW = 1.60, .47                                      # wing root and wing plane height
LIP, BLEND, END = 5.40, 6.85, 16.75
YN, ZE, RE = .625, .02, .60                             # engine centre lines and radius at the back of the body
ZB = .24                                                # tail booms
edge = Curve((6.8, 1.36), (7.1, 1.42), (7.5, YR), (12.9, YR), (13.6, 1.80), (14.4, 2.03), (15.0, 2.06), (16.75, 2.06))
plane = lambda x: lin(x, [6.8, 12.6, 14.4, 16.75], [ZW, ZW, ZB, ZB])                         # height of the wing root, sinking to the booms
nac_y = Curve((LIP, 1.135), (8, 1.10), (10, 1.0), (12, .85), (14, .70), (16.75, YN))          # intake trunks close in on the engines
nac_w = Curve((LIP, .355), (7, .375), (8, .40), (10, .49), (12, .61), (14, .66), (16.75, RE))
nac_top = Curve((LIP, .58), (7, .62), (9, .62), (12, .60), (14, .61), (16.75, ZE + RE))
nac_bot = Curve((LIP, -.74), (8, -.76), (12, -.76), (14, -.71), (16.75, ZE - RE))
nac_n = lambda x: lin(x, [LIP, 8, 11, 13, 15, 16.75], [7.5, 7, 5.5, 4, 2.6, 2.02])


def wing_le(y):
    return 5.90 + y + lin(y, [6.10, 6.525], [0, .90])       # raked tip


def wing_te(y):
    return 12.83 + .2025 * y - lin(y, [6.30, 6.525], [0, .10])


def foil(t):
    t = min(1., max(0., t))
    return (t ** .56) * ((1 - t) ** .9) / .512


def wing_t(x, y):
    le, te = wing_le(y), wing_te(y)
    return .007 + lin(y, [1.5, 6.5], [.0295, .015]) * (te - le) * foil((x - le) / (te - le)) if le < x < te else .007


wing_z = lambda y: ZW - max(0, y - YR) * .0175                          # one degree of droop


def shoulder_t(x, y):
    """Half thickness of the wing root blended into the trunk, and of the shelf that becomes the tail boom."""
    Y = edge(x)
    root = wing_t(x, YR) if 7.5 < x < 12.4 else lin(x, [6.8, 7.5, 12.4, 13.2, 14.4, 16.75], [.03, .012, wing_t(12.4, YR), .09, .18, .185])
    s = np.clip((Y - y) / max(Y - 1.15, .05), 0, 1)
    return (root + lin(x, [6.8, 8, 12, 14, 16.75], [.0, .05, .07, .05, .03]) * s ** 1.6) * np.clip((Y + .05 - y) / .05, 0, 1)


def nacelle(x, y, z):
    zt, zb = nac_top(x), nac_bot(x)
    return oval(y, z, nac_y(x), (zt + zb) / 2, nac_w(x), (zt - zb) / 2, (zt - zb) / 2, nac_n(x))


def field(x):
    def f(y, z):
        d = oval(y, z, 0, mid(x), width(x), high(x), low(x), lin(x, [0, 2, 4, 8, 14, 16.75], [2, 2.05, 2.3, 2.7, 2.6, 2.1]))
        if 3.02 < x < 9.0:
            t, w = canopy_top(x), canopy_w(x)
            d = join(d, oval(y, z, 0, .48, w, max(t - .48, .02), .35, 2.05), lin(x, [3.0, 3.6, 5.6, 6.6, 9.0], [.10, .035, .04, .18, .4]))
        if x >= BLEND:
            d = join(d, oval(y, z, .76, -.08, .16, .60, .58, 6), .04)       # closes the gap between the body and the trunk
            d = join(d, nacelle(x, y, z), lin(x, [BLEND, 8, 11, 16.75], [.05, .16, .22, .12]))
            d = join(d, plate(y, z, plane(x), shoulder_t(x, y), edge(x) + .05), lin(x, [BLEND, 7.5, 12, 14, 16.75], [.02, .07, .10, .16, .14]))
        return d
    return f


FY, FZ1 = 1.74, 3.50                                    # fins


def fin_le(z):
    return 13.92 + (z - .42) * .743


def fin_te(z):
    return lin(z, [.30, .42, FZ1], [16.74, 16.75, 17.12])


def fin_t(x, z):
    return .006 + lin(z, [.42, FZ1], [.075, .026]) * foil((x - fin_le(z)) / (fin_te(z) - fin_le(z)))


RUD0, RUD1 = .92, 2.72
FIN_HINGE = lambda z: lin(z, [RUD0, RUD1], [16.12, 16.56])
SY0, SNAG, SY1 = 2.10, 3.12, 4.305                      # tailplane root, notch in its leading edge, and tip


def stab_le(y, outer=None):
    return 15.42 + (y - 2.06) * 1.19 - (.28 if (y > SNAG if outer is None else outer) else 0) + lin(y, [4.08, SY1], [0, .22])


def stab_te(y):
    return lin(y, [2.06, 4.12, SY1], [18.60, 19.43, 19.36])


def stab_z(x, y, sd):
    return ZB + sd * (.005 + lin(y, [2.06, SY1], [.062, .020]) * foil((x - stab_le(y)) / (stab_te(y) - stab_le(y))))


FLAP, AIL0, AIL1 = 3.72, 3.78, 5.62                     # flap's outer end, aileron
hle = wing_le                                           # no moving leading edge
hte = lambda y: wing_te(y) - lin(y, [1.6, FLAP, AIL1], [1.28, 1.02, .62])
SCREEN = [(3.20, .565), (3.02, .64), (3.3, 2.0), (4.045, 2.0), (4.105, .601), (3.7, .585)]
GLASS = [(4.170, .605), (4.110, 2.0), (6.0, 2.0), (6.34, .93), (6.1, .78), (5.6, .68), (4.9, .625)]
SFRAME = [(3.08, .528), (2.90, .60), (3.2, 2.2), (4.075, 2.2), (4.135, .562), (3.7, .548)]                      # fixed windscreen
FRAME = [(4.140, .562), (4.080, 2.2), (6.1, 2.2), (6.52, .98), (6.42, .84), (6.12, .725), (5.6, .635), (4.9, .582)]
NOSE_DOOR = [(3.50, -.02), (3.50, .17), (3.58, .23), (5.42, .23), (5.50, .17), (5.50, -.02)]
MAIN_LO, MAIN_HI = (8.72, .83, -1.3), (10.98, 1.9, -.10)
EYE = (4.72, 0, 1.24)


def main():
    import parts as P
    from parts import (Decals, Mesh, RIG, Wound, add_skin, blob, box, build, burner, crew, flip, foil_panel, folding_brace, grid, hinge_open, lathe,
                       left_right, loft, ls, missile, node, orient, pair, petals, seg, side_mesh, swing, track_leg, tube, wheel, lathe_loops)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    node('F15'); node('Airframe', 'F15'); node('gear', 'Airframe')

    # ---------------------------------------------------------------- hull skins
    TOP, LOW = 32, 36
    ZR = (-1.0, 1.8)
    mark = lambda x: lin(x, [0, 1.75, 5, BLEND - .001, BLEND], [-.10, -.05, .04, .06, ZW]) if x < BLEND else plane(x)
    fore = [0, .03, .07, .13, .22, .35, .5] + seg((.5, 2.9, 13), (2.9, 6.6, 36), (6.6, BLEND, 2))[1:]
    aft = seg((BLEND, 7.6, 10), (7.6, 12.4, 32), (12.4, 14.6, 16), (14.6, END, 12))
    front = sections([max(x, .004) if x < BLEND else BLEND - 1e-4 for x in fore], field, 2.4, *ZR, TOP, LOW, mark)
    rear = sections([x + (1e-4 if i == 0 else 0) for i, x in enumerate(aft)], field, 2.4, *ZR, TOP, LOW, mark)
    every = front + rear

    def mode(c):
        x, y, z = c
        if x < BLEND:
            if z > mid(x):
                lim = .62 if x < 2.9 else 9
                return 'top' if (z > mid(x) + high(x) * lim or x > 6.3 and z > .62) and y < width(x) * .75 else 'side'
            return 'bot' if y < width(x) * .60 and z < mid(x) - low(x) * .55 else 'side'
        if z > plane(x) - .02 and not (x > 14 and y > edge(x) - .02):
            return 'top'
        out = nac_y(x) + nac_w(x)
        return 'side' if out * .90 < y < out + .06 and nac_bot(x) + .12 < z < plane(x) - .10 else 'bot'
    skF, skR = Wound(), Wound()
    skF.sheet(front, mode)
    skR.sheet(rear, mode)

    hull = Mesh()
    screen, sframe = skF.cut(SCREEN, 'xz'), skF.cut(SFRAME, 'xz')
    glass, frame = skF.cut(GLASS, 'xz'), skF.cut(FRAME, 'xz')
    nose_bay = skF.cut(NOSE_DOOR, 'xy', lambda c, n: n.z < -.05 and c.z < -.2)
    main_bay = skR.cut_box(MAIN_LO, MAIN_HI)
    hull.extend(skF.rest()); hull.extend(skR.rest())
    hull.extend(nose_bay.cavity(lambda p: (p[0], p[1] * .97, .10), 'Bay'))
    # main bay: a box inside the trunk behind the opening
    x0, x1, y0, y1, z1 = MAIN_LO[0], MAIN_HI[0], MAIN_LO[1], 1.43, .32
    r = Mesh()
    for x, d in ((x0, 1), (x1, -1)):                    # end walls follow the edge of the opening exactly
        rim = sorted({(round(p[1], 4), round(p[2], 4)) for p in main_bay.v if abs(p[0] - x) < 1e-3}, key=lambda p: math.atan2(p[1] + .1, p[0] - .9))
        q = [(x, *p) for p in rim] + [(x, y1, z1), (x, y0, z1)]
        r.add(q, orient(q, [tuple(range(len(q)))], lambda c: np.array((d, 0, 0), float)), 'Bay')
    zi = lambda x: min(p[2] for p in main_bay.v if abs(p[0] - x) < 1e-3)
    yo = lambda x: max(p[1] for p in main_bay.v if abs(p[0] - x) < 1e-3)
    for q, d in (([(x0, y0, zi(x0)), (x1, y0, zi(x1)), (x1, y0, z1), (x0, y0, z1)], (0, 1, 0)), ([(x0, yo(x0), MAIN_HI[2]), (x1, yo(x1), MAIN_HI[2]), (x1, y1, z1), (x0, y1, z1)], (0, -1, 0)),
                 ([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], (0, 0, -1))):
        r.add(q, orient(q, [(0, 1, 2, 3)], lambda c: np.array(d, float)), 'Bay')
    hull.extend(r)
    det = Mesh()
    for x in ls(8.95, 10.8, 8):
        box(det, (x, (y0 + y1) / 2, z1 - .015), (.045, .46, .03), 'Bay'); box(det, (x, y0 + .004, -.2), (.045, .008, .9), 'Bay')
    for z in (.05, .16):
        tube(det, [(9.9, y0 + .03, z), (10.9, y0 + .03, z)], [.012, .012], 'Chrome', 6)
    for x in ls(3.75, 5.3, 8):
        box(det, (x, .11, .085), (.035, .21, .025), 'Bay')
    hull.extend(det)

    # intakes: a tall box ahead of the blend station with a raked lip, the ramps inside its roof and the duct
    def loop(x, grow=0., n=52, rake=0.):
        r_ = []
        zt, zb, w, e = nac_top(x), nac_bot(x), nac_w(x), 2 / nac_n(x)
        for i in range(n):
            t = math.pi / 2 - 2 * math.pi * (i + .5) / n
            c, s = math.cos(t), math.sin(t)
            z = (zt + zb) / 2 + ((zt - zb) / 2 + grow) * math.copysign(abs(s) ** e, s)
            r_.append((x + rake * (nac_top(LIP) - z), nac_y(x) + (w + grow) * math.copysign(abs(c) ** e, c), z))
        return r_
    RK = .80
    outer = [loop(x, g, rake=k) for x, g, k in ((LIP, -.026, RK), (LIP + .012, -.009, RK), (LIP + .05, 0, RK), (5.8, 0, .62), (6.3, 0, .34), (BLEND + .02, 0, 0))]
    axis = lambda c: np.array([0, (c[1] - nac_y(c[0])) * 1.8, c[2] + .08])
    v, f = grid(outer, close=True)
    add_skin(hull, v, orient(v, f, axis), lambda c: 'side' if abs(c[1] - nac_y(c[0])) > nac_w(c[0]) * .93 else ('top' if c[2] > .3 else 'bot'))
    inner = [loop(x, g, rake=k) for x, g, k in ((LIP, -.026, RK), (LIP + .015, -.040, RK), (LIP + .10, -.046, RK), (6.3, -.05, .34))]
    inner += [[(x, nac_y(x) + (y - nac_y(6.8)) * .94, z * k - dz) for _, y, z in loop(6.8, -.05)] for x, k, dz in ((6.85, .92, .05), (8.4, .84, .08))]
    v, f = grid(inner, close=True)
    hull.add(v, orient(v, f, lambda c: -axis(c)), 'Duct')
    e = inner[-1]
    hull.add(e, orient(e, [tuple(range(len(e)))], lambda c: np.array([-1, 0, 0])), 'Hot')
    ramp = [[(x, y, z) for y in ls(nac_y(LIP) - .305, nac_y(LIP) + .305, 3)] for x, z in ((LIP + .13, .515), (6.05, .39), (6.65, .22), (7.3, .16), (8.2, .40))]
    v, f = grid(ramp); hull.add(v, orient(v, f, lambda c: np.array([0, 0, -1])), 'Metal')
    # wall that closes the gap between the body and the trunk
    rows = []
    for z in ls(-.66, .52, 18):
        q = [p for p in front[-1] if p[1] > .3]
        rows.append([(BLEND, min(q, key=lambda p: abs(p[2] - z))[1] - .03, z), (BLEND, .82, z)])
    v, f = grid(rows); hull.add(v, orient(v, f, lambda c: np.array([-1, 0, 0])), 'SkinEdge')
    for z in (-.35, .30):                              # struts across the gap
        box(hull, (6.2, .745, z), (.9, .14, .02), 'SkinEdge')

    # tail booms, which carry the fins and tailplanes past the nozzles
    boom = Mesh()
    loops = []
    for t in ls(0, 1, 10):
        x = END - .02 + 1.62 * t
        k = 1 - .70 * t ** 2
        ya, yb = 1.40 + .22 * t, 2.06 - .10 * t
        loops.append([(x, ya, ZB + .13 * k), (x, ya + .09, ZB + .20 * k), (x, yb - .10, ZB + .20 * k), (x, yb, ZB + .11 * k), (x, yb, ZB - .11 * k), (x, yb - .10, ZB - .19 * k), (x, ya + .09, ZB - .19 * k), (x, ya, ZB - .13 * k)])
    loft(boom, loops, 'Skin', uv='top')
    boom.uv = ['bot' if np.mean([boom.v[i][2] for i in q]) < ZB - .02 else 'top' for q in boom.f]
    hull.extend(boom)
    v, f = grid([[tuple(p) for p in rear[-1]], [(END - .25, p[1] if p[1] < .1 or p[1] > 1.4 else YN + (p[1] - YN) * .8, ZE + (p[2] - ZE) * .8 if p[1] < 1.3 else ZB + (p[2] - ZB) * .7) for p in rear[-1]]])
    hull.add(v, orient(v, f, lambda c: np.array([1, 0, 0])), 'Hot')
    whole = pair(hull)
    beam = Mesh()                                       # fairing between the nozzles, above the tail hook
    loft(beam, [[(x, w * math.cos(a), zc + h * math.sin(a)) for a in ls(0, 2 * math.pi, 17)[:-1]] for x, w, h, zc in
                ((END - .4, .15, .30, -.18), (17.0, .10, .24, -.20), (17.6, .06, .14, -.24), (17.95, .02, .05, -.27))], 'Skin2')
    whole.extend(beam)
    build('Hull', whole, 'Airframe', 40)

    # ---------------------------------------------------------------- doors
    def height(pan, x, y):
        return min(pan.v, key=lambda p: math.dist(p[:2], (x, y)))[2]
    for sd in (1, -1):
        T, s = left_right(sd)
        ya, yb = (max(p[1] for p in main_bay.v if abs(p[0] - x) < .15 and p[2] > -.2) for x in (MAIN_LO[0], MAIN_HI[0]))
        hinge_open(f'GearDoor_Main_{T}', flip((MAIN_LO[0], ya + .006, -.105), s), (MAIN_HI[0] - MAIN_LO[0], yb - ya, 0), side_mesh(main_bay.slab(.022, 'Bay'), s), 'gear', 100, (0, s, .3))
        za, zb = height(nose_bay, 3.58, .23), height(nose_bay, 5.42, .23)
        hinge_open(f'GearDoor_Nose_{T}', flip((3.58, .232, za), s), (1.84, 0, zb - za), side_mesh(nose_bay.slab(.02, 'Bay'), s), 'gear', 92, (0, s, -.5))

    # ---------------------------------------------------------------- wings and tail
    tb = ('top', 'bot')
    G = .006
    WP = lambda y, x, sd: (x, y, wing_z(y) + sd * (wing_t(x, y) + .001))
    fixed = lambda y: hte(y) - G
    wing = Mesh()
    wing.extend(foil_panel(WP, [YR - .02, 1.70 - G], wing_le, wing_te, 24, tb, le=True, ends=(False, True)))
    wing.extend(foil_panel(WP, ls(1.70 - G, FLAP + G, 9), wing_le, fixed, 20, tb, le=True, ends=(False, True)))
    wing.extend(foil_panel(WP, [FLAP + G, AIL0 - G], wing_le, wing_te, 22, tb, le=True))
    wing.extend(foil_panel(WP, ls(AIL0 - G, AIL1 + G, 8), wing_le, fixed, 20, tb, le=True))
    wing.extend(foil_panel(WP, sorted(set(ls(AIL1 + G, 6.30, 5)) | {6.10, 6.42, 6.525}), wing_le, wing_te, 22, tb, le=True))
    box(wing, (12.75, 6.36, wing_z(6.4)), (.22, .05, .035), 'NavL', .008)
    loft(wing, [[(x, 6.50 + r_ * .7 * math.cos(a), wing_z(6.5) + r_ * math.sin(a)) for a in ls(0, 2 * math.pi, 11)[:-1]] for x, r_ in ((13.95, .020), (14.05, .040), (14.35, .036), (14.48, .012))], 'Skin2')   # warning receiver
    PY, PX = 2.95, 9.55
    loops = []
    for t in ls(0, 1, 13):                                # underwing pylon with a launch rail on each side
        x, w = PX + 2.75 * t, .07 * max(.10, math.sin(math.pi * min(1, t * 1.02 + .02)) ** .5)
        zt, zl = wing_z(PY) - .01, wing_z(PY) - .42 + .20 * max(0, .25 - t) + .12 * max(0, t - .7)
        loops.append([(x, PY - w, zt), (x, PY + w, zt), (x, PY + w, zl), (x, PY - w, zl)])
    loft(wing, loops, 'Skin2')
    ZP = wing_z(PY) - .27
    for sg in (1, -1):
        box(wing, (10.95, PY + sg * .115, ZP + .03), (1.0, .14, .06), 'Skin2', .012)
        loft(wing, [[(x, PY + sg * .20 + a, ZP + .03 + b) for a, b in ((-.03, -.045), (.03, -.045), (.03, .045), (-.03, .045))] for x in (9.62, 9.75, 12.25, 12.35)], 'MetalDark')

    FP = lambda z, x, sd: (x, FY + sd * fin_t(x, z), z)
    fu = ('fin', 'finR')
    fin = Mesh()
    fin.extend(foil_panel(FP, [.36, .42, .55, .75, RUD0 - G], fin_le, fin_te, 22, fu, le=True))
    fin.extend(foil_panel(FP, ls(RUD0 - G, RUD1 + G, 10), fin_le, lambda z: FIN_HINGE(z) - G, 18, fu, le=True))
    fin.extend(foil_panel(FP, [RUD1 + G, 2.95, 3.2, FZ1], fin_le, fin_te, 20, fu, le=True))
    rud = foil_panel(FP, ls(RUD0 + G, RUD1 - G, 10), lambda z: FIN_HINGE(z) + G, fin_te, 8, fu, bulge=True)
    SP = lambda y, x, sd: (x, y, stab_z(x, y, sd))
    stab = foil_panel(SP, ls(SY0, SNAG, 6), lambda y: stab_le(y, False), stab_te, 20, tb, le=True)

    def outer_z(y, x, sd):
        a, b = stab_le(y, True), stab_te(y)
        return (x, y, ZB + sd * (.005 + lin(y, [2.06, SY1], [.062, .020]) * foil((x - a) / (b - a))))
    stab.extend(foil_panel(outer_z, sorted(set(ls(SNAG, 4.12, 6)) | {4.22, SY1}), lambda y: stab_le(y, True), stab_te, 20, tb, le=True))

    for sd in (1, -1):
        T, s = left_right(sd)
        w = Mesh().extend(side_mesh(wing, s))                # a copy, so that renaming the left light leaves the right one alone
        w.m = [('NavG' if s < 0 else 'NavR') if q == 'NavL' else q for q in w.m]
        build(f'Wing_{T}', w, 'Airframe', 40)
        m = Mesh().extend(fin)
        # pods on the fin tips: the left one, which holds the warning receiver, is the larger
        R_, a_, b_ = (.105, 15.88, 17.72) if s > 0 else (.070, 15.95, 17.55)
        loft(m, lathe_loops((a_, FY, FZ1 + .03), [(0, .008), (.10, R_ * .55), (.28, R_ * .9), (.50, R_), (b_ - a_ - .30, R_), (b_ - a_ - .08, R_ * .72), (b_ - a_, R_ * .3)], 16), 'Skin2')
        blob(m, (b_ + .01, FY, FZ1 + .03), (.04, .03, .03), 'NavR', 8, 5)
        build(f'Fin_{T}', side_mesh(m, s), 'Airframe', 40)

        def control(name, a, b, mesh, lim, note, up=(0, 0, 1)):
            a, b = flip(a, s), flip(b, s)
            d = np.array(b, float) - np.array(a, float)
            if up == (0, 0, 1):
                d = d if d[1] < 0 else -d                  # + rotation = trailing edge down
            node(name + '_hinge', 'Airframe', a, tuple(d), up)
            build(name, side_mesh(mesh, s), name + '_hinge', 40)
            RIG[name] = dict(axis='local X', min_deg=-lim, max_deg=lim, positive=note)
        te = 'trailing edge down'
        hp = lambda y: (hte(y), y, wing_z(y))
        move = lambda a, b, n: foil_panel(WP, ls(a + G, b - G, n), lambda y: hte(y) + G, wing_te, 9, tb, bulge=True)
        control(f'Flap_{T}', hp(1.70), hp(FLAP), move(1.70, FLAP, 9), 30, te)
        control(f'Aileron_{T}', hp(AIL0), hp(AIL1), move(AIL0, AIL1, 8), 20, te)
        control(f'Stabilator_{T}', (17.30, SY0, ZB), (17.30, SY1, ZB), stab, 25, te)
        control(f'Rudder_{T}', (FIN_HINGE(RUD0), FY, RUD0), (FIN_HINGE(RUD1), FY, RUD1), rud, 30, 'trailing edge right', up=(-1, 0, 0))
        m = Mesh(); tube(m, [(17.30, 1.95, ZB), (17.30, SY0 + .02, ZB)], [.085, .085], 'MetalDark', 14)
        build(f'StabShaft_{T}', side_mesh(m, s), 'Airframe')

    # ---------------------------------------------------------------- engines: the nozzles fly without their outer covers, so rods and rings show
    eng = Mesh()
    lathe(eng, (END - .1, YN, ZE), (1, 0, 0), [(0, .592), (.13, .592), (.15, .575), (.30, .566), (.32, .578), (.38, .570)], 'NozzleOuter', 48)
    petals(eng, END + .26, YN, ZE, [(0, .545), (.30, .530), (.62, .485), (.92, .430), (1.12, .395)], [(-.1, .47), (.22, .36), (.36, .34), (1.12, .375)], 15)
    ang = [2 * math.pi * (k + .5) / 15 for k in range(15)]
    pt = lambda x, r_, a: (x, YN + r_ * math.cos(a), ZE + r_ * math.sin(a))
    for a in ang:
        tube(eng, [pt(END + .22, .560, a), pt(END + .62, .548, a), pt(END + 1.08, .432, a)], [.013, .015, .011], 'Metal', 6)
        tube(eng, [pt(END + .60, .515, a), pt(END + .60, .562, a)], [.020, .017], 'MetalDark', 6)
    for x, r_ in ((END + .44, .556), (END + .80, .503)):
        lathe(eng, (x, YN, ZE), (1, 0, 0), [(0, r_ - .02), (0, r_), (.035, r_), (.035, r_ - .02)], 'MetalDark', 36)
    burner(eng, END + .2, YN, ZE, .47, 1.9)
    for sd in (1, -1):
        T, s = left_right(sd)
        build(f'Engine_{T}', side_mesh(eng, s), 'Airframe', 40)
        node(f'Exhaust_{T}', 'Airframe', flip((END + 1.32, YN, ZE), s))

    # ---------------------------------------------------------------- canopy and cockpit
    build('WindscreenFrame', sframe.slab(.03, 'CockpitDark', skip_center=True).both(), 'Airframe')
    build('Windscreen', screen.outer('Glass', uv=False).both(), 'Airframe', 180)
    node('canopy', 'Airframe', (6.45, 0, .86), (0, -1, 0))
    build('CanopyFrame', frame.slab(.03, 'CockpitDark', skip_center=True).both(), 'canopy')
    build('CanopyGlass', glass.outer('Glass', uv=False).both(), 'CanopyFrame', 180)
    RIG['CanopyFrame'] = dict(axis='local X', open_deg=36)
    ck = Mesh()
    low_edge = sorted([SFRAME[0], SFRAME[4], SFRAME[5]] + FRAME[4:])
    rows = []
    for x in ls(3.25, 6.40, 18):
        z = lin(x, *zip(*low_edge))
        r_ = min(front, key=lambda q: abs(q[0][0] - x))
        y = min((abs(p[2] - z), p[1]) for p in r_[:TOP + 1])[1]
        rows.append([(x, y - .012, z), (x, y * .90, z - .10), (x, y * .80, .20), (x, 0, .20)])
    v, f = grid(rows)
    ck.add(v, orient(v, f, lambda c: np.array([0, -c[1], .5 if c[2] < .25 else 0])), 'CockpitDark')
    for q, d in ((rows[0], 1), (rows[-1], -1)):
        pts = q + [(q[0][0], 0, q[0][2])]
        ck.add(pts, orient(pts, [tuple(range(5))], lambda c: np.array([d, 0, 0])), 'CockpitDark')
    ck = ck.both()
    cock, pilot = crew(EYE)
    ck.extend(cock)
    box(ck, (6.02, 0, .52), (.68, .74, .40), 'CockpitDark', .05)         # deck under the rear of the canopy
    for y in (-.17, .17):
        box(ck, (5.98, y, .75), (.44, .20, .06), 'Cockpit', .015)
    build('Cockpit', ck, 'Airframe', 40)
    node('PilotEye', 'Airframe', EYE)
    build('Pilot', pilot, 'Airframe', 50)

    # ---------------------------------------------------------------- landing gear
    R = .438
    GP, AX = (10.72, 1.13, -.16), (10.74, 1.375, -1.98 + R)
    ax, deg, stow = swing(GP, AX, (9.34, 1.135, -.20))
    foot = (AX[0], AX[1] - .20, AX[2])
    leg = lambda t, dx=0, dy=0: tuple(GP[i] + (foot[i] - GP[i]) * t + (dx, dy, 0)[i] for i in range(3))
    mg = Mesh()
    tube(mg, [leg(0), leg(.25), leg(.6)], [.090, .084, .076], 'GearWhite', 14)
    tube(mg, [leg(.58), leg(.62)], [.088, .088], 'MetalDark', 16)
    tube(mg, [leg(.6), leg(.95)], [.052, .052], 'Chrome', 12)
    tube(mg, [leg(.9), leg(1.04)], [.076, .072], 'GearWhite', 12)
    tube(mg, [(foot[0], foot[1] - .04, foot[2]), (AX[0], AX[1] - .02, AX[2])], [.055, .055], 'GearWhite', 12)
    lathe(mg, (AX[0], AX[1] - .140, AX[2]), (0, 1, 0), [(0, .06), (0, .18), (.045, .18), (.045, .06)], 'MetalDark', 20)
    tube(mg, [leg(.10, .04, .07), leg(.5, .06, .06), leg(.95, .06, .03)], [.011] * 3, 'Rubber', 6)
    for q in (-.035, .035):
        tube(mg, [leg(.56, .08, q), leg(.76, .19, q), leg(.96, .06, q)], [.018, .016, .018], 'GearWhite', 8)
    mw = Mesh(); wheel(mw, AX, R, .25, .23, 9)
    NP, NA, r = (5.30, 0, -.22), (5.33, 0, -1.98 + .28), .28
    ng = Mesh()
    tube(ng, [(NP[0], -.07, NP[2]), (NP[0], .07, NP[2])], [.045, .045], 'GearWhite', 12)
    at = lambda t, dy=0, dx=0: (NP[0] + (NA[0] - NP[0]) * t + dx, dy, NP[2] + (NA[2] - NP[2]) * t)
    tube(ng, [at(0), at(.3), at(.55)], [.066, .060, .055], 'GearWhite', 16)
    tube(ng, [at(.53), at(.57)], [.066, .066], 'MetalDark', 14)
    tube(ng, [at(.55), at(.74)], [.040, .040], 'Chrome', 12)
    box(ng, at(.755), (.11, .26, .06), 'GearWhite', .02)
    for sg in (1, -1):
        tube(ng, [at(.755, sg * .115), at(1, sg * .115)], [.026, .028], 'GearWhite', 10)
    tube(ng, [at(.20, -.125), at(.20, .125)], [.022, .022], 'MetalDark', 10)
    tube(ng, [at(1, -.13), at(1, .13)], [.026, .026], 'MetalDark', 10)
    for t, r_ in ((.36, .062), (.48, .050)):              # landing and taxi lights, one above the other
        tube(ng, [at(t, 0, -.055), at(t, 0, -.105)], [r_ * .88, r_], 'MetalDark', 16, (True, False))
        lathe(ng, at(t, 0, -.107), (-1, 0, 0), [(-.016, r_ * .94), (.004, r_ * .6), (.009, 0)], 'LandingLight', 16)
    nw = Mesh(); wheel(nw, NA, r, .17, .14, 8)
    for sd in (1, -1):
        T, s = left_right(sd)
        n = f'Gear_Main_{T}'
        hinge_open(n, flip(GP, s), flip(ax, s) if s > 0 else (-ax[0], ax[1], -ax[2]), side_mesh(mg, s), 'gear', deg, tuple(np.array(flip(stow, s)) - np.array(flip(AX, s))))
        track_leg(n)
        folding_brace(n, flip((10.20, .965, .02), s), flip(leg(.40, -.04, -.02), s), (-1, 0, 0), .028)
        node(f'Wheel_Main_{T}_axle', n, flip(AX, s), (0, -1, 0))
        build(f'Wheel_Main_{T}', side_mesh(mw, s), f'Wheel_Main_{T}_axle')
    hinge_open('Gear_Nose', NP, (0, -1, 0), ng, 'gear', 91, (-1, 0, .3))
    track_leg('Gear_Nose')
    folding_brace('Gear_Nose', (5.40, 0, -.04), at(.20), (0, 0, 1), .020, (-.105, .105))
    node('Wheel_Nose_axle', 'Gear_Nose', NA, (0, -1, 0)); build('Wheel_Nose', nw, 'Wheel_Nose_axle')

    # ---------------------------------------------------------------- missiles: four AMRAAMs under the trunks, four Sidewinders on the pylons
    amraam = missile(3.66, .089, .50, (1.95, .30, .06, .145, .24), (3.36, .20, .13, .145, .09), 'MissileBody', 'MissileNose', None)
    winder = missile(3.02, .0635, .12, (.98, .22, .10, .055, .10), (2.70, .22, .16, .085, .08), 'MissileBody', 'MissileNose', 'Glass9')
    rack, ft = Mesh(), Mesh()
    MY, MZ = .66, -.93
    for s in (1, -1):
        for body, at_ in ((amraam, (6.75, MY, MZ)), (amraam, (11.05, MY, MZ)), (winder, (9.45, PY + .305, ZP + .03)), (winder, (9.45, PY - .305, ZP + .03))):
            rack.extend(body.moved(lambda p: (p[0] + at_[0], p[1] + at_[1] * s, p[2] + at_[2])))
        for x in (8.35, 12.65):                           # launchers, which stay on the jet when the game hides the missiles
            box(ft, (x, MY * s, -.80), (.9, .07, .12), 'Skin2', .01)
    build('Missiles', rack, 'Airframe')

    # ---------------------------------------------------------------- fittings
    def flank(x, z, s, y0=.3):
        near = sorted(every, key=lambda q: abs(q[0][0] - x))[:2]
        ys, xs = [], []
        for q in near:
            q = [p for p in q if p[1] > (y0 if x < BLEND else 1.0)]
            i = min(range(len(q)), key=lambda i: abs(q[i][2] - z))
            j = max(0, min(len(q) - 2, i if (q[i][2] - z) * (q[min(i + 1, len(q) - 1)][2] - z) <= 0 else i - 1))
            a_, b_ = q[j], q[j + 1]
            t = 0 if abs(b_[2] - a_[2]) < 1e-6 else max(0, min(1, (z - a_[2]) / (b_[2] - a_[2])))
            ys.append(a_[1] + (b_[1] - a_[1]) * t); xs.append(a_[0])
        return (x, s * (ys[0] + (ys[1] - ys[0]) * (x - xs[0]) / (xs[1] - xs[0])), z)
    for s in (1, -1):
        p = flank(2.35, -.12, s)                          # pitot tubes and angle of attack vanes
        tube(ft, [p, (p[0] - .04, p[1] + s * .07, p[2]), (p[0] - .30, p[1] + s * .075, p[2])], [.018, .018, .007], 'MetalDark', 8)
        p = flank(2.75, -.02, s); tube(ft, [p, (p[0] + .02, p[1] + s * .07, p[2])], [.012, .006], 'MetalDark', 6)
        tube(ft, [(18.33, s * 1.79, ZB), (18.42, s * 1.79, ZB)], [.05, .035], 'MetalDark', 10)
    for x, up in ((7.65, 1), (6.35, -1)):                 # blade aerials
        z0 = edge_z(min(every, key=lambda q: abs(q[0][0] - x)), 0, up > 0) - up * .02
        pts = [(x + a, q, z0 + up * h) for q in (.009, -.009) for a, h in ((0, 0), (.14, .22), (.27, .22), (.31, 0))]
        ft.add(pts, orient(pts, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)], (x + .16, 0, z0 + up * .1)), 'Skin2')
    # gun in the root of the right wing
    blob(ft, (8.05, -1.60, ZW + .015), (.75, .10, .115), 'Skin2', 18, 10)
    tube(ft, [(7.52, -1.60, ZW + .02), (7.30, -1.60, ZW + .02)], [.055, .050], 'Hot', 12)
    build('Fittings', ft, 'Airframe')

    # ---------------------------------------------------------------- markings
    D = Decals()
    STAR, CODE, SERIAL, STENCIL, RESCUE, WARN, BADGE, BAND = (0, 0, .5, .25), (.5, 0, 1, .25), (0, .25, .5, .375), (0, .375, .25, .4375), (0, .4375, .25, .5), (.25, .375, .5, .5), (.5, .25, .75, .5), (.75, .25, 1, .375)
    wz = lambda x, y, sd=1: wing_z(y) + sd * wing_t(x, y)
    D.put(lambda u, v: (12.05 - v, 4.35 - u, wz(12.05 - v, 4.35 - u)), -.88, .88, -.44, .44, STAR, (0, 0, 1), 16, 8)          # left wing above, right wing below
    D.put(lambda u, v: (12.05 - v, -(4.35 - u), wz(12.05 - v, 4.35 - u, -1)), -.88, .88, -.44, .44, STAR, (0, 0, -1), 16, 8)
    for s in (1, -1):
        d = 1 if s > 0 else -1
        side = lambda x, z, o=1: (x, s * (FY + o * fin_t(x, z)), z)
        D.put(lambda u, v: side(15.80 + d * u, 1.92 + v), -.43, .43, -.24, .24, CODE, (0, s, 0), 10, 6)
        D.put(lambda u, v: side(15.60 + d * u, 1.50 + v), -.46, .46, -.115, .115, SERIAL, (0, s, 0), 8, 3)
        D.put(lambda u, v: side(16.20 + d * u, 2.47 + v), -.19, .19, -.19, .19, BADGE, (0, s, 0), 6, 6)
        D.put(lambda u, v: side(16.62 + d * u, 3.17 + v), -.40, .40, -.12, .12, BAND, (0, s, 0), 8, 3)
        D.put(lambda u, v: flank(2.95 + d * u, .06 + v, s), -.46, .46, -.23, .23, STAR, (0, s, 0), 14, 8)
        D.put(lambda u, v: flank(4.55 + d * u, .34 + v, s), -.24, .24, -.06, .06, RESCUE, (0, s, 0), 5, 2)
        D.put(lambda u, v: (6.55 + d * u, s * (nac_y(6.55) + nac_w(6.55)), .25 + v), -.17, .17, -.17, .17, WARN, (0, s, 0), 3, 3)
        for y in (2.4, 4.7):
            D.put(lambda u, v: (hte(y) - .2 - v, (y - u * d) * s, wz(hte(y) - .2 - v, y - u * d)), -.2, .2, -.05, .05, STENCIL, (0, 0, 1), 3, 1)
    build('Decals', D.m, 'Airframe', 60)
    P.save(sys.argv[1], 'rig_f15.json')


if __name__ == '__main__':
    main()
