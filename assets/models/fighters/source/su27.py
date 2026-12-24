"""Builds the Su-27S in Blender's Python module. Usage: python su27.py out.blend

Sized to published figures: 21.94 m long without the nose probe, 14.70 m span, 5.93 m tall, 5.8 m wheelbase, 4.33 m track."""
import math
import sys
import bpy
import numpy as np
from hull import Atlas, edge_z, join, oval, plate, sections, step_wall, use

ATLAS = Atlas(25.0, 7.06, (14.0, .15, 6.95), 2.12)
CG = 12.0
kit = use(ATLAS, CG)
from shape_tools import Curve, lin, smoothstep     # noqa: E402

# ================================================================= shape
width = Curve((0, .008), (.12, .07), (.3, .14), (.8, .30), (1.5, .465), (2.3, .60), (3, .69), (4, .77), (5, .81), (6, .83), (7, .86), (9, .90), (11, .86), (13, .74), (15, .58), (17, .44), (18.3, .36))
mid = Curve((0, .06), (.8, .13), (1.5, .20), (3, .36), (5, .52), (7, .50), (9, .42), (12, .32), (15, .25), (18.3, .20))
high = Curve((0, .008), (.12, .07), (.3, .14), (.8, .29), (1.5, .45), (2.3, .57), (3, .65), (4, .70), (5, .74), (6, .84), (7, .95), (8, .93), (10, .76), (12, .60), (14, .47), (16, .37), (18.3, .30))
low = Curve((0, .008), (.12, .07), (.3, .14), (.8, .29), (1.5, .46), (2.3, .60), (3, .69), (4, .78), (5, .85), (7, .85), (9, .74), (11, .60), (13, .50), (15, .42), (18.3, .32))
canopy_top = Curve((3.5, 1.05), (3.8, 1.24), (4.2, 1.53), (4.6, 1.76), (5.1, 1.93), (5.5, 1.97), (6.0, 1.90), (6.6, 1.74), (7.3, 1.57), (8.2, 1.40), (9.5, 1.15))
canopy_w = Curve((3.5, .06), (3.7, .22), (4.1, .39), (4.6, .47), (5.2, .51), (5.8, .51), (6.5, .45), (7.4, .36), (9.5, .2))
YR, ZW = 2.30, .15                                      # wing root and wing plane height
edge = Curve((4.6, .50), (5.2, .72), (5.8, .87), (6.6, 1.02), (7.4, 1.27), (8.2, 1.57), (9.0, 1.91), (9.6, 2.17), (9.97, YR), (15.0, YR), (15.7, 2.44), (18.3, 2.44))
LIP, BLEND, END = 8.0, 9.45, 18.3
YN = 1.23                                               # engine centre lines
ZE = -.29


def wing_le(y):
    return 9.95 + .9 * (y - 2.3)


def wing_te(y):
    return 15.02 + .195 * (y - 2.3)


def foil(t):
    t = min(1., max(0., t))
    return (t ** .56) * ((1 - t) ** .9) / .512


def wing_t(x, y):
    le, te = wing_le(y), wing_te(y)
    return .007 + .0225 * (te - le) * foil((x - le) / (te - le)) if le < x < te else .007


def shoulder_t(x, y):
    """Half thickness of the blended wing root, the leading edge extension and the tail booms."""
    Y = edge(x)
    root = lin(x, [4.6, 9, 9.97], [.012, .016, .014]) if x < 10.2 else (wing_t(x, YR) if x < 14.6 else lin(x, [14.6, 15.2, 16.2, 18.3], [wing_t(14.6, YR), .07, .15, .12]))
    if 9.97 < x < 10.2:
        root = max(root, wing_t(x, YR))
    s = np.clip((Y - y) / max(Y - .75, .05), 0, 1)
    return (root + lin(x, [4.6, 7, 9.5, 12, 14.5, 16, 18.3], [.02, .16, .26, .26, .20, .10, .06]) * s ** 1.6) * np.clip((Y + .05 - y) / .05, 0, 1)


nac_w = Curve((LIP, .56), (10, .58), (13, .64), (15, .685), (17, .69), (18.3, .645))
nac_top = Curve((LIP, -.10), (9.45, -.03), (12, .12), (14, .30), (16, .40), (18.3, .345))
nac_bot = Curve((LIP, -1.10), (9.45, -1.12), (12, -1.11), (14, -1.06), (16, -.99), (18.3, -.925))
nac_n = lambda x: lin(x, [LIP, 9.5, 12, 15], [7, 6, 3.4, 2.05])


def nacelle(x, y, z):
    zt, zb = nac_top(x), nac_bot(x)
    return oval(y, z, YN, (zt + zb) / 2, nac_w(x), (zt - zb) / 2, (zt - zb) / 2, nac_n(x))


def field(x):
    def f(y, z):
        d = oval(y, z, 0, mid(x), width(x), high(x), low(x), lin(x, [0, 2, 8, 14], [2, 2.05, 2.2, 2.0]))
        if x > 4.6:
            d = join(d, plate(y, z, ZW, shoulder_t(x, y), edge(x) + .05), lin(x, [4.6, 5.6, 7, 10, 15, 18.3], [.004, .10, .36, .55, .35, .22]))
        if 3.52 < x < 9.5:
            t, w = canopy_top(x), canopy_w(x)
            d = join(d, oval(y, z, 0, 1.0, w, max(t - 1.0, .02), .35, 2.05), lin(x, [3.5, 4.2, 6.3, 7.4, 9.4], [.08, .035, .04, .2, .35]))
        if x >= BLEND:
            d = join(d, nacelle(x, y, z), lin(x, [BLEND, 11, 15, 18.3], [.08, .24, .26, .16]))
        return d
    return f


FY, FZ0, FZ1 = 2.04, .28, 3.95                          # fins


def fin_le(z):
    return lin(z, [.15, .28, .75, FZ1], [13.6, 13.9, 14.72, 17.32])


def fin_te(z):
    return lin(z, [.15, .75, FZ1], [17.75, 17.80, 18.72])


def fin_t(x, z):
    return .006 + lin(z, [.28, .75, .95, FZ1], [.15, .13, .085, .032]) * foil((x - fin_le(z)) / (fin_te(z) - fin_le(z)))


FIN_HINGE = lambda z: lin(z, [.98, 3.45], [16.62, 17.78])


def stab_le(y):
    return 16.25 + (y - 2.47) * 1.0


def stab_te(y):
    return lin(y, [2.47, 4.70, 4.94], [19.25, 20.15, 19.95])


def stab_z(x, y, sd):
    return .10 + sd * (.005 + lin(y, [2.47, 4.94], [.075, .024]) * foil((x - stab_le(y)) / (stab_te(y) - stab_le(y))))


TIP = 7.0
hle = lambda y: wing_le(y) + lin(y, [2.4, TIP], [.62, .34])            # leading edge flap hinge
hte = lambda y: wing_te(y) - lin(y, [2.4, 5.2], [1.25, .85])           # flaperon hinge
SCREEN = [(3.80, 1.160), (3.66, 1.25), (3.9, 2.2), (4.50, 2.2), (4.70, 1.235), (4.4, 1.215), (4.1, 1.185)]
GLASS = [(4.80, 1.24), (4.60, 2.2), (6.35, 2.2), (6.62, 1.36), (6.2, 1.31), (5.6, 1.27)]
FRAME = [(3.68, 1.120), (3.50, 1.2), (3.7, 2.4), (6.6, 2.4), (6.80, 1.345), (6.65, 1.30), (6.2, 1.255), (5.6, 1.215), (4.8, 1.185), (4.4, 1.165), (4.0, 1.140)]
NOSE_DOOR = [(5.02, -.02), (5.02, .20), (5.12, .27), (7.52, .27), (7.62, .20), (7.62, -.02)]
MAIN_LO, MAIN_HI = (11.08, 1.18, -1.3), (13.42, 2.2, -.13)
EYE = (5.02, 0, 1.56)


def main():
    import parts as P
    from parts import (Decals, Mesh, RIG, Wound, add_skin, blob, box, build, burner, crew, flip, foil_panel, folding_brace, grid, hinge_open, lathe,
                       left_right, loft, ls, merged, missile, node, orient, pair, petals, seg, side_mesh, swing, track_leg, tube, wheel, lathe_loops)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    node('Su27'); node('Airframe', 'Su27'); node('gear', 'Airframe')

    # ---------------------------------------------------------------- hull skins
    TOP, LOW = 28, 40
    ZB = (-1.3, 2.15)
    mark = lambda x: lin(x, [0, 1.5], [.06, ZW])
    fore = [0, .03, .07, .13, .22, .35, .5] + seg((.5, 3.4, 15), (3.4, 6.8, 30), (6.8, BLEND, 18))[1:]
    aft = seg((BLEND, 11.2, 14), (11.2, 14.6, 24), (14.6, END, 28))
    front = sections([max(x, .004) for x in fore], field, 2.75, *ZB, TOP, LOW, mark)
    rear = sections([x + (1e-4 if i == 0 else 0) for i, x in enumerate(aft)], field, 2.75, *ZB, TOP, LOW, mark)
    every = front + rear

    def mode(c):
        x, y, z = c
        if x < BLEND:
            if x > 7.2:
                return 'top' if z > ZW else ('bot' if y < width(x) * .52 or y > width(x) * .97 else 'side')
            if y > width(x) * .97 or (x > 6.5 and y > .62 and z < .8):
                return 'top' if z > ZW else 'bot'
            if z > mid(x):
                lim = .62 if x < 3.3 else 9
                return 'top' if z > mid(x) + high(x) * lim and y < width(x) * .75 else 'side'
            return 'bot' if y < width(x) * .52 else 'side'
        if z > ZW - .02 and not (x > 15 and y > edge(x) - .02):
            return 'top'
        w = nac_w(x) * .80
        return 'side' if abs(y - YN) > w and abs(y - YN) < nac_w(x) * 1.12 and nac_bot(x) + .14 < z < -.10 else 'bot'
    skF, skR = Wound(), Wound()
    skF.sheet(front, mode)
    skR.sheet(rear, mode)

    hull = Mesh()
    screen, glass = skF.cut(SCREEN, 'xz'), skF.cut(GLASS, 'xz')
    frame = skF.cut(FRAME, 'xz')
    nose_bay = skF.cut(NOSE_DOOR, 'xy', lambda c, n: n.z < -.05 and c.z < .1)
    main_bay = skR.cut_box(MAIN_LO, MAIN_HI)
    hull.extend(skF.rest()); hull.extend(skR.rest())
    hull.extend(nose_bay.cavity(lambda p: (p[0], p[1] * .97, .53), 'Bay'))
    # main bay: a box inside the nacelle behind the opening
    r = Mesh()
    x0, x1, y0, y1, z0, z1 = MAIN_LO[0], MAIN_HI[0], MAIN_LO[1] - .07, 1.86, -1.09, .20
    for q, d in (([(x0, y0, z0), (x0, y1, z0), (x0, y1, z1), (x0, y0, z1)], (1, 0, 0)), ([(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)], (-1, 0, 0)),
                 ([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], (0, 1, 0)), ([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], (0, 0, -1))):
        r.add(q, orient(q, [(0, 1, 2, 3)], lambda c: np.array(d, float)), 'Bay')
    hull.extend(r)
    det = Mesh()
    for x in ls(11.3, 13.2, 9):
        box(det, (x, 1.52, .185), (.045, .62, .03), 'Bay'); box(det, (x, y0 + .004, -.5), (.045, .008, .9), 'Bay')
    for z in (-.18, -.30):
        tube(det, [(12.45, y0 + .04, z), (13.35, y0 + .04, z)], [.013, .013], 'Chrome', 6)
    for x in ls(5.4, 7.4, 8):
        box(det, (x, .13, .515), (.035, .26, .025), 'Bay')
    hull.extend(det)

    # intakes: box nacelle ahead of the blend station with a raked lip, ramp and duct
    def loop(x, grow=0., n=48, rake=0.):
        r_ = []
        zt, zb, w, e = nac_top(x), nac_bot(x), nac_w(x), 2 / nac_n(x)
        for i in range(n):
            t = math.pi / 2 - 2 * math.pi * (i + .5) / n
            c, s = math.cos(t), math.sin(t)
            z = (zt + zb) / 2 + ((zt - zb) / 2 + grow) * math.copysign(abs(s) ** e, s)
            r_.append((x + rake * (nac_top(LIP) - z), YN + (w + grow) * math.copysign(abs(c) ** e, c), z))
        return r_
    RK = .72
    outer = [loop(x, g, rake=k) for x, g, k in ((LIP, -.030, RK), (LIP + .015, -.010, RK), (LIP + .06, 0, RK), (8.5, 0, .55), (9.0, 0, .3), (BLEND + .02, 0, 0))]
    axis = lambda c: np.array([0, c[1] - YN, c[2] + .6])
    v, f = grid(outer, close=True)
    add_skin(hull, v, orient(v, f, axis), lambda c: 'side' if abs(c[1] - YN) > nac_w(c[0]) * .93 else 'bot')
    inner = [loop(x, g, rake=k) for x, g, k in ((LIP, -.030, RK), (LIP + .02, -.048, RK), (LIP + .12, -.055, RK), (9.0, -.06, .3))]
    inner += [[(x, YN + (y - YN) * .9, z * .86 - .08) for _, y, z in loop(9.4, -.06)] for x in (9.40, 10.6)]
    v, f = grid(inner, close=True)
    hull.add(v, orient(v, f, lambda c: -axis(c)), 'Duct')
    e = inner[-1]
    hull.add(e, orient(e, [tuple(range(len(e)))], lambda c: np.array([-1, 0, 0])), 'Hot')
    ramp = [[(x, y, z) for y in ls(YN - .49, YN + .49, 3)] for x, z in ((8.16, -.21), (8.75, -.31), (9.3, -.42), (9.8, -.26))]
    v, f = grid(ramp); hull.add(v, orient(v, f, lambda c: np.array([0, 0, -1])), 'Metal')
    # wall behind the splitter gap above the intake
    v, f = grid(step_wall(front[-1], field(BLEND + 1e-4), .3, 2.1, lambda y: nac_top(BLEND) - .06, 26))
    hull.add(v, orient(v, f, lambda c: np.array([-1, 0, 0])), 'SkinEdge')
    for y in (YN - .3, YN + .3):                      # splitter struts
        z = edge_z(front[-6], y, False)
        box(hull, (8.75, y, (z - .08) / 2), (.8, .02, abs(z + .08) + .05), 'SkinEdge')

    # tail booms, which carry the fins and tailplanes, and the round beam between the engines
    boom = Mesh()
    loops = []
    for t in ls(0, 1, 9):
        x = END - .02 + 1.05 * t
        k = 1 - .82 * t ** 1.7
        ya, yb = 1.86 + .05 * t, 2.44 - .06 * t
        loops.append([(x, ya, ZW + .17 * k), (x, ya + .1, ZW + .175 * k), (x, yb - .08, ZW + .125 * k), (x, yb, ZW + .05 * k), (x, yb, ZW - .06 * k), (x, yb - .08, ZW - .125 * k), (x, ya + .1, ZW - .175 * k), (x, ya, ZW - .17 * k)])
    loft(boom, loops, 'Skin', uv='top')
    boom.uv = ['bot' if np.mean([boom.v[i][2] for i in q]) < ZW - .02 else 'top' for q in boom.f]
    hull.extend(boom)
    v, f = grid([[tuple(p) for p in rear[-1]], [(END - .25, p[1] if p[1] < .5 or p[1] > 1.88 else YN + (p[1] - YN) * .8, p[2] * .85) for p in rear[-1]]])
    hull.add(v, orient(v, f, lambda c: np.array([1, 0, 0])), 'Hot')
    whole = pair(hull)
    sting = Mesh()
    loft(sting, [[(x, w * math.cos(a), zc + h * math.sin(a)) for a in ls(0, 2 * math.pi, 25)[:-1]] for x, w, h, zc in
                 ((END - .3, .36, .31, .20), (19.2, .32, .29, .19), (20.2, .285, .275, .18), (21.3, .27, .27, .18), (21.62, .25, .25, .18), (21.84, .17, .17, .18), (21.94, .06, .06, .18))], 'Skin2')
    lathe(sting, (21.28, 0, .18), (1, 0, 0), [(0, .270), (.02, .278), (.05, .278), (.07, .270)], 'MetalDark', 24)
    whole.extend(sting)
    build('Hull', whole, 'Airframe', 40)

    # ---------------------------------------------------------------- doors
    def height(pan, x, y):
        return min(pan.v, key=lambda p: math.dist(p[:2], (x, y)))[2]
    for sd in (1, -1):
        T, s = left_right(sd)
        ya, yb = (max(p[1] for p in main_bay.v if abs(p[0] - x) < .15 and p[2] > -.2) for x in (11.08, 13.42))
        hinge_open(f'GearDoor_Main_{T}', flip((11.08, ya + .006, -.135), s), (2.34, yb - ya, 0), side_mesh(main_bay.slab(.025, 'Bay'), s), 'gear', 96, (0, s, .3))
        za, zb = height(nose_bay, 5.12, .27), height(nose_bay, 7.52, .27)
        hinge_open(f'GearDoor_Nose_{T}', flip((5.12, .272, za), s), (2.40, 0, zb - za), side_mesh(nose_bay.slab(.022, 'Bay'), s), 'gear', 92, (0, s, -.5))

    # ---------------------------------------------------------------- wings and tail
    tb = ('top', 'bot')
    G = .007
    WP = lambda y, x, sd: (x, y, ZW + sd * (wing_t(x, y) + .001))
    FL = 5.25                                             # flaperon's outer end
    wing = Mesh()
    wing.extend(foil_panel(WP, [YR - .02, 2.48 - G], wing_le, wing_te, 22, tb, le=True, ends=(False, True)))
    wing.extend(foil_panel(WP, ls(2.48 - G, FL, 12), lambda y: hle(y) + G, lambda y: hte(y) - G, 13, tb, ends=(False, True)))
    wing.extend(foil_panel(WP, ls(FL, TIP, 7), lambda y: hle(y) + G, wing_te, 15, tb))
    rail = [(13.35, .015), (13.55, .05), (13.9, .065), (15.9, .065), (16.2, .055), (16.35, .02)]
    loft(wing, [[(x, TIP + .045 + r_ * .7 * math.cos(a), ZW + r_ * math.sin(a)) for a in ls(0, 2 * math.pi, 11)[:-1]] for x, r_ in rail], 'Skin2')
    box(wing, (14.1, TIP + .02, ZW + .068), (.18, .05, .03), 'NavL', .008)
    for y, x0, L, dz in ((4.10, 11.75, 2.5, .34), (5.55, 13.0, 2.0, .30)):
        loops = []
        for t in ls(0, 1, 9):
            x, w = x0 + L * t, .055 * max(.12, math.sin(math.pi * min(1, t * 1.02 + .02)) ** .5)
            low_ = ZW - dz + .12 * max(0, .2 - t)
            loops.append([(x, y - w, ZW - .01), (x, y + w, ZW - .01), (x, y + w, low_), (x, y - w, low_)])
        loft(wing, loops, 'Skin2')
        loft(wing, [[(x, y + a, z) for a, z in ((-.04, ZW - dz + .01), (.04, ZW - dz + .01), (.04, ZW - dz - .07), (-.04, ZW - dz - .07))] for x in (x0 - .25, x0 + L + .1)], 'MetalDark')

    FP = lambda z, x, sd: (x, FY + sd * fin_t(x, z), z)
    fu = ('fin', 'finR')
    fin = Mesh()
    fin.extend(foil_panel(FP, [.18, .28, .45, .75, .98 - G], fin_le, fin_te, 22, fu, le=True))
    fin.extend(foil_panel(FP, ls(.98 - G, 3.45 + G, 11), fin_le, lambda z: FIN_HINGE(z) - G, 16, fu, le=True))
    fin.extend(foil_panel(FP, [3.45 + G, 3.7, FZ1], fin_le, fin_te, 20, fu, le=True))
    rud = foil_panel(FP, ls(.98 + G, 3.45 - G, 10), lambda z: FIN_HINGE(z) + G, fin_te, 8, fu, bulge=True)
    # intake scoop at the fin root
    loft(fin, [[(x, FY + w * math.cos(a), .62 + h * math.sin(a)) for a in ls(0, 2 * math.pi, 15)[:-1]] for x, w, h in ((14.60, .075, .11), (15.1, .125, .14), (16.4, .125, .13), (17.6, .04, .05))], 'Skin2', (False, True))
    loft(fin, [[(x, FY + w * math.cos(a), .62 + h * math.sin(a)) for a in ls(0, 2 * math.pi, 15)[:-1]] for x, w, h in ((14.60, .068, .10), (14.95, .055, .08))], 'Hot', (False, True), inward=True)
    SP = lambda y, x, sd: (x, y, stab_z(x, y, sd))
    stab = foil_panel(SP, sorted(set(ls(2.47, 4.94, 11)) | {4.70}), stab_le, stab_te, 20, tb, le=True)
    vent = Mesh()
    VP = lambda s_, x, sd: (x, 2.10 + s_ * .10 + sd * (.005 + .028 * foil((x - (14.9 + s_ * .75)) / (2.2 - s_ * .75))), ZW - .06 - s_ * .98)
    vent.extend(foil_panel(VP, ls(0, 1, 6), lambda s_: 14.9 + s_ * .75, lambda s_: 17.1 - .15 * s_, 9, (None, None), le=True, mat='Skin2'))

    for sd in (1, -1):
        T, s = left_right(sd)
        w = Mesh().extend(side_mesh(wing, s))
        w.m = [('NavG' if s < 0 else 'NavR') if q == 'NavL' else q for q in w.m]
        build(f'Wing_{T}', w, 'Airframe', 40)
        m = side_mesh(fin, s); build(f'Fin_{T}', m, 'Airframe', 40)
        build(f'Ventral_{T}', side_mesh(vent, s), 'Airframe', 40)

        def control(name, a, b, mesh, lim, note, up=(0, 0, 1)):
            a, b = flip(a, s), flip(b, s)
            d = np.array(b, float) - np.array(a, float)
            if up == (0, 0, 1):
                d = d if d[1] < 0 else -d                  # + rotation = trailing edge down
            node(name + '_hinge', 'Airframe', a, tuple(d), up)
            build(name, side_mesh(mesh, s), name + '_hinge', 40)
            RIG[name] = dict(axis='local X', min_deg=-lim, max_deg=lim, positive=note)
        te = 'trailing edge down'
        control(f'Flaperon_{T}', (hte(2.5), 2.5, ZW), (hte(FL), FL, ZW), foil_panel(WP, ls(2.48 + G, FL - 2 * G, 10), lambda y: hte(y) + G, wing_te, 8, tb, bulge=True), 25, te)
        control(f'LEFlap_{T}', (hle(2.5), 2.5, ZW), (hle(TIP), TIP, ZW), foil_panel(WP, ls(2.48 + G, TIP - G, 14), wing_le, hle, 8, tb, le=True), 30, 'leading edge UP (use negative to droop)')
        control(f'Stabilator_{T}', (18.05, 2.47, .10), (18.05, 4.94, .10), stab, 25, te)
        control(f'Rudder_{T}', (FIN_HINGE(.98), FY, .98), (FIN_HINGE(3.45), FY, 3.45), rud, 25, 'trailing edge right', up=(-1, 0, 0))
        m = Mesh(); tube(m, [(18.05, 2.3, .10), (18.05, 2.5, .10)], [.075, .075], 'MetalDark', 12)
        build(f'StabShaft_{T}', side_mesh(m, s), 'Airframe')

    # ---------------------------------------------------------------- engines
    eng = Mesh()
    lathe(eng, (END - .1, YN, ZE), (1, 0, 0), [(0, .618), (.14, .622), (.16, .608), (.30, .600), (.32, .612), (.40, .604)], 'NozzleOuter', 48)
    petals(eng, END + .28, YN, ZE, [(0, .602), (.30, .590), (.62, .560), (1.0, .500), (1.28, .452)], [(-.1, .50), (.25, .40), (.42, .375), (1.28, .432)], 16)
    burner(eng, END + .2, YN, ZE, .50, 1.9)
    for sd in (1, -1):
        T, s = left_right(sd)
        build(f'Engine_{T}', side_mesh(eng, s), 'Airframe', 40)
        node(f'Exhaust_{T}', 'Airframe', flip((END + 1.50, YN, ZE), s))

    # ---------------------------------------------------------------- canopy and cockpit
    node('canopy', 'Airframe', (6.7, 0, 1.32), (0, -1, 0))
    build('CanopyFrame', frame.slab(.03, 'CockpitTeal', skip_center=True).both(), 'canopy')
    g = screen.outer('Glass', uv=False); g.extend(glass.outer('Glass', uv=False))
    build('CanopyGlass', g.both(), 'CanopyFrame', 180)
    RIG['CanopyFrame'] = dict(axis='local X', open_deg=35)
    ck = Mesh()
    low_edge = sorted(FRAME[5:] + [FRAME[1]])
    rows = []
    for x in ls(3.85, 6.6, 16):
        z = lin(x, *zip(*low_edge))
        r_ = min(front, key=lambda q: abs(q[0][0] - x))
        y = min((abs(p[2] - z), p[1]) for p in r_[:TOP + 1])[1]
        rows.append([(x, y - .012, z), (x, y * .88, z - .10), (x, y * .78, .56), (x, 0, .56)])
    v, f = grid(rows)
    ck.add(v, orient(v, f, lambda c: np.array([0, -c[1], .5 if c[2] < .6 else 0])), 'CockpitDark')
    for q, d in ((rows[0], 1), (rows[-1], -1)):
        pts = q + [(q[0][0], 0, q[0][2])]
        ck.add(pts, orient(pts, [tuple(range(5))], lambda c: np.array([d, 0, 0])), 'CockpitDark')
    ck = ck.both()
    cock, pilot = crew(EYE)
    cock.m = ['CockpitTeal' if m_ == 'Cockpit' else m_ for m_ in cock.m]
    ck.extend(cock)
    box(ck, (6.25, 0, 1.0), (.62, .72, .42), 'CockpitDark', .05)
    for y in (-.17, .17):
        box(ck, (6.22, y, 1.24), (.4, .2, .06), 'CockpitTeal', .015)
    build('Cockpit', ck, 'Airframe', 40)
    node('PilotEye', 'Airframe', EYE)
    build('Pilot', pilot, 'Airframe', 50)

    # ---------------------------------------------------------------- landing gear
    R = .515
    GP, AX = (13.18, 1.55, -.16), (13.0, 2.165, -1.98 + R)
    ax, deg, stow = swing(GP, AX, (11.72, 1.465, -.37))
    foot = (AX[0], AX[1] - .24, AX[2])
    leg = lambda t, dx=0, dy=0: tuple(GP[i] + (foot[i] - GP[i]) * t + (dx, dy, 0)[i] for i in range(3))
    mg = Mesh()
    tube(mg, [leg(0), leg(.25), leg(.6)], [.098, .090, .082], 'GearWhite', 14)
    tube(mg, [leg(.58), leg(.62)], [.094, .094], 'MetalDark', 16)
    tube(mg, [leg(.6), leg(.95)], [.056, .056], 'Chrome', 12)
    tube(mg, [leg(.9), leg(1.04)], [.082, .078], 'GearWhite', 12)
    tube(mg, [(foot[0], foot[1] - .05, foot[2]), (AX[0], AX[1] - .02, AX[2])], [.06, .06], 'GearWhite', 12)
    lathe(mg, (AX[0], AX[1] - .175, AX[2]), (0, 1, 0), [(0, .06), (0, .21), (.05, .21), (.05, .06)], 'MetalDark', 20)
    tube(mg, [leg(.10, -.04, .08), leg(.5, -.07, .07), leg(.95, -.07, .04)], [.012] * 3, 'Rubber', 6)
    for q in (-.04, .04):
        tube(mg, [leg(.56, .09, q), leg(.76, .22, q), leg(.96, .07, q)], [.02, .017, .02], 'GearWhite', 8)
    mw = Mesh(); wheel(mw, AX, R, .32, .27, 10)
    NP, NA, r = (7.42, 0, .20), (7.20, 0, -1.98 + .34), .34
    ng = Mesh()
    tube(ng, [(NP[0], -.17, NP[2]), (NP[0], .17, NP[2])], [.05, .05], 'GearWhite', 12)
    at = lambda t, dy=0, dx=0: (NP[0] + (NA[0] - NP[0]) * t + dx, dy, NP[2] + (NA[2] - NP[2]) * t)
    tube(ng, [at(0), at(.3), at(.55)], [.075, .068, .062], 'GearWhite', 16)
    tube(ng, [at(.53), at(.57)], [.075, .075], 'MetalDark', 14)
    tube(ng, [at(.55), at(.76)], [.045, .045], 'Chrome', 12)
    box(ng, at(.77), (.12, .30, .07), 'GearWhite', .02)
    for sg in (1, -1):
        tube(ng, [at(.77, sg * .135), at(1, sg * .135)], [.030, .032], 'GearWhite', 10)
        tube(ng, [at(.40, sg * .13, -.06), at(.40, sg * .13, -.11)], [.062, .070], 'MetalDark', 16, (True, False))
        lathe(ng, at(.40, sg * .13, -.112), (-1, 0, 0), [(-.018, .066), (.005, .042), (.010, 0)], 'LandingLight', 16)
        tube(ng, [at(.40, 0), at(.40, sg * .13, -.05)], [.02, .02], 'GearWhite', 8)
    tube(ng, [at(1, -.15), at(1, .15)], [.028, .028], 'MetalDark', 10)
    # mud guard behind the wheel
    arc = [[(NA[0] + (r + .035) * math.cos(a), y, NA[2] + (r + .035) * math.sin(a)) for y in (-.12, .12)] for a in ls(math.radians(-38), math.radians(70), 12)]
    v, f = grid(arc)
    ng.add(v, orient(v, f, lambda c: np.array([1, 0, .2])), 'GearWhite')
    ng.add([(p[0] - .012, p[1], p[2]) for p in v], orient(v, f, lambda c: np.array([-1, 0, -.2])), 'MetalDark')
    nw = Mesh(); wheel(nw, NA, r, .19, .17, 8)
    for sd in (1, -1):
        T, s = left_right(sd)
        n = f'Gear_Main_{T}'
        hinge_open(n, flip(GP, s), flip(ax, s) if s > 0 else (-ax[0], ax[1], -ax[2]), side_mesh(mg, s), 'gear', deg, tuple(np.array(flip(stow, s)) - np.array(flip(AX, s))))
        track_leg(n)
        folding_brace(n, flip((12.70, 1.413, -.10), s), flip(leg(.40, -.04, .0), s), (-1, 0, 0), .032)
        node(f'Wheel_Main_{T}_axle', n, flip(AX, s), (0, -1, 0))
        build(f'Wheel_Main_{T}', side_mesh(mw, s), f'Wheel_Main_{T}_axle')
    hinge_open('Gear_Nose', NP, (0, -1, 0), ng, 'gear', 80.5, (-1, 0, .3))
    track_leg('Gear_Nose')
    folding_brace('Gear_Nose', (6.85, 0, .10), at(.20), (-1, 0, 1), .026, (-.15, .15))
    node('Wheel_Nose_axle', 'Gear_Nose', NA, (0, -1, 0)); build('Wheel_Nose', nw, 'Wheel_Nose_axle')

    # ---------------------------------------------------------------- missiles: R-73s at the tips and outboard, R-27s inboard and in the tunnel
    archer = missile(2.90, .085, .42, (.42, .30, .10, .15, .16), (2.50, .34, .24, .17, .10), 'MissileBody', 'MissileNose', 'Glass9')
    alamo = missile(4.08, .115, .62, (1.05, .52, .10, .26, .34), (3.62, .36, .26, .27, .10), 'MissileBody', 'MissileNose', None)
    rack = Mesh()
    for s in (1, -1):
        for body, at_ in ((archer, (13.1, TIP + .20, ZW)), (archer, (12.55, 5.55, ZW - .47)), (alamo, (10.9, 4.10, ZW - .54))):
            rack.extend(body.moved(lambda p: (p[0] + at_[0], p[1] + at_[1] * s, p[2] + at_[2])))
    rack.extend(alamo.moved(lambda p: (p[0] + 10.2, p[1], p[2] - .62)))
    box(rack, (12.1, 0, -.42), (1.6, .09, .26), 'Skin2', .01)
    build('Missiles', rack, 'Airframe')

    # ---------------------------------------------------------------- fittings
    ft = Mesh()
    tube(ft, [(.06, 0, .06), (-.25, 0, .05), (-.27, 0, .05), (-.95, 0, .045)], [.034, .024, .016, .008], 'MetalDark', 8)
    for t in (.35, .55):
        tube(ft, [(-t, -.05, .05), (-t, .05, .05)], [.006, .006], 'MetalDark', 5)
    # infrared search ball ahead of the windscreen
    z0 = edge_z(min(front, key=lambda q: abs(q[0][0] - 3.4)), 0)
    lathe(ft, (3.42, .0, z0 - .05), (0, 0, 1), [(0, .16), (.08, .155), (.09, .14)], 'Skin2', 20)
    blob(ft, (3.42, .0, z0 + .05), (.135, .135, .135), 'Visor', 18, 10)
    for x, up in ((7.7, 1), (4.6, -1)):
        z0 = edge_z(min(every, key=lambda q: abs(q[0][0] - x)), 0, up > 0) - up * .02
        pts = [(x + a, q, z0 + up * h) for q in (.009, -.009) for a, h in ((0, 0), (.16, .24), (.30, .24), (.34, 0))]
        ft.add(pts, orient(pts, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)], (x + .16, 0, z0 + up * .1)), 'Skin2')

    def flank(x, z, s, y0=.3):
        near = sorted(every, key=lambda q: abs(q[0][0] - x))[:2]
        ys, xs = [], []
        for q in near:
            q = [p for p in q if p[1] > y0]
            i = min(range(len(q)), key=lambda i: abs(q[i][2] - z) + (0 if x < 8 or q[i][1] > YN + .3 else 9))
            j = max(0, min(len(q) - 2, i if (q[i][2] - z) * (q[min(i + 1, len(q) - 1)][2] - z) <= 0 else i - 1))
            a_, b_ = q[j], q[j + 1]
            t = 0 if abs(b_[2] - a_[2]) < 1e-6 else max(0, min(1, (z - a_[2]) / (b_[2] - a_[2])))
            ys.append(a_[1] + (b_[1] - a_[1]) * t); xs.append(a_[0])
        return (x, s * (ys[0] + (ys[1] - ys[0]) * (x - xs[0]) / (xs[1] - xs[0])), z)
    # gun port in the right wing root extension
    p = flank(6.35, .62, -1)
    blob(ft, (p[0], p[1] + .015, p[2]), (.42, .055, .075), 'MetalDark', 14, 8)
    tube(ft, [(5.98, p[1] - .02, p[2]), (5.80, p[1] - .015, p[2])], [.032, .032], 'Hot', 10)
    blob(ft, (21.93, 0, .18), (.03, .04, .04), 'NavR', 8, 5)
    for s in (1, -1):
        for x in (3.05, 3.35):                             # angle of attack vanes
            p = flank(x, .32, s); tube(ft, [p, (p[0] + .02, p[1] + s * .07, p[2])], [.012, .006], 'MetalDark', 6)
    build('Fittings', ft, 'Airframe')

    # ---------------------------------------------------------------- markings
    D = Decals()
    STAR, CODE, BADGE, STENCIL, WARN, FLAG = (0, 0, .25, .25), (.25, 0, .75, .25), (.75, 0, 1, .25), (0, .25, .25, .3125), (.25, .25, .375, .375), (.5, .25, .75, .375)
    for s in (1, -1):
        d = 1 if s > 0 else -1
        up = lambda x, y: ZW + wing_t(x, y)
        D.put(lambda u, v: (14.05 - v, s * 5.9 - u, up(14.05 - v, abs(s * 5.9 - u))), -.55, .55, -.55, .55, STAR, (0, 0, 1), 8, 8)
        D.put(lambda u, v: (14.05 - v, s * 5.9 + u, 2 * ZW - up(14.05 - v, abs(s * 5.9 + u))), -.55, .55, -.55, .55, STAR, (0, 0, -1), 8, 8)
        side = lambda x, z, o=1: (x, s * (FY + o * fin_t(x, z)), z)
        D.put(lambda u, v: side(16.35 + d * u, 1.95 + v), -.46, .46, -.46, .46, STAR, (0, s, 0), 8, 8)
        D.put(lambda u, v: side(17.0 + d * u, 3.05 + v), -.24, .24, -.24, .24, BADGE, (0, s, 0), 6, 6)
        D.put(lambda u, v: flank(3.05 + d * u * .95, .42 + v, s), -.46, .46, -.23, .23, CODE, (0, s, 0), 12, 8)
        D.put(lambda u, v: flank(5.7 + d * u, .72 + v, s), -.20, .20, -.05, .05, STENCIL, (0, s, 0), 5, 2)
        D.put(lambda u, v: flank(9.9 + d * u, -.55 + v, s), -.16, .16, -.16, .16, WARN, (0, s, 0), 4, 4)
        for y in (3.0, 4.4):
            D.put(lambda u, v: (hte(y) + .2 - v, (y - u * d) * s, up(hte(y) + .2 - v, y - u * d)), -.2, .2, -.05, .05, STENCIL, (0, 0, 1), 3, 1)
    build('Decals', D.m, 'Airframe', 60)
    P.save(sys.argv[1], 'rig_su27.json')


if __name__ == '__main__':
    main()
