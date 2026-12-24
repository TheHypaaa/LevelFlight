"""Builds the F-16C in Blender's Python module. Usage: python f16.py out.blend

Sized to published figures: 15.03 m long with the probe, 9.45 m span over the rails, 5.0 m tall, 4.0 m wheelbase, 2.36 m track."""
import json
import math
import sys
import bpy
import numpy as np
from hull import Atlas, edge_z, join, oval, plate, sections, step_wall, use

ATLAS = Atlas(15.35, 4.72, (8.75, .75, 4.45), 1.55, right=False)
CG = 8.9
kit = use(ATLAS, CG)
from shape_tools import Curve, lin, smoothstep     # noqa: E402

# ================================================================= shape
width = Curve((0, .008), (.12, .065), (.3, .125), (.6, .205), (1.2, .335), (1.8, .44), (2.5, .53), (3.2, .59), (4, .63), (5, .67), (6, .72), (7, .76), (8, .78), (9, .78), (10, .76), (11, .72), (12, .675), (13.35, .605))
mid = Curve((0, .08), (1.2, .085), (2.5, .10), (5, .12), (8, .10), (13.35, .12))
high = Curve((0, .008), (.12, .065), (.3, .125), (.6, .20), (1.2, .315), (1.8, .40), (2.5, .465), (3.2, .50), (4, .52), (5, .58), (6, .70), (7, .76), (9, .73), (11, .66), (12, .61), (13.35, .555))
low = Curve((0, .008), (.12, .065), (.3, .125), (.6, .20), (1.2, .315), (1.8, .40), (2.5, .47), (3.5, .53), (5, .56), (6, .6), (8, .65), (10, .66), (12, .62), (13.35, .555))
canopy_top = Curve((2.45, .55), (2.7, .70), (3.0, .90), (3.4, 1.10), (3.8, 1.24), (4.3, 1.335), (4.8, 1.355), (5.4, 1.30), (6.0, 1.18), (6.6, 1.07), (7.5, .93), (8.5, .8))
canopy_w = Curve((2.4, .02), (2.6, .17), (3.0, .345), (3.5, .455), (4, .495), (5, .50), (5.6, .455), (6.2, .36), (7, .29), (8.5, .18))
YR = 1.45                                               # wing root
edge = Curve((3.45, .50), (3.8, .63), (4.3, .76), (5, .91), (6, 1.14), (6.8, 1.335), (7.35, YR), (11.35, YR), (12, 1.33), (13.35, 1.30))
LIP, BLEND, END = 4.42, 5.35, 13.35


def wing_le(y):
    return 6.25 + .8391 * y


def wing_te(y):
    return 11.30 + .012 * y


def foil(t):
    t = min(1., max(0., t))
    return (t ** .56) * ((1 - t) ** .9) / .512


def wing_t(x, y):
    le, te = wing_le(y), wing_te(y)
    return .006 + .0205 * (te - le) * foil((x - le) / (te - le)) if le < x < te else .006


def shoulder_t(x, y):
    """Half thickness of the strake, wing root and tail shelf that blend into the body."""
    Y = edge(x)
    if x <= 7.35:
        root = lin(x, [3.45, 6.8, 7.35], [.010, .012, wing_t(7.60, YR) * .6])
    elif x < 11.2:
        root = max(wing_t(x, YR), lin(x, [7.35, 7.6], [.02, .0]))
    else:
        root = lin(x, [11.2, 11.6, 12.6, 13.35], [.012, .045, .085, .10])
    s = np.clip((Y - y) / max(Y - .45, .1), 0, 1)
    return (root + lin(x, [3.45, 5, 7, 11, 12, 13.35], [.01, .12, .19, .20, .12, .06]) * s ** 1.7) * np.clip((Y + .05 - y) / .05, 0, 1)


nac_w = Curve((LIP, .80), (6, .80), (8, .83), (9.5, .80), (10.6, .70), (12, .5))
nac_top = Curve((LIP, -.52), (5.35, -.50), (6.5, -.38), (8, -.3), (12, -.2))
nac_bot = Curve((LIP, -1.05), (5, -1.07), (7, -1.06), (9, -1.02), (10.3, -.93), (11.2, -.76), (12.2, -.52))


def nacelle(x, y, z):
    zt, zb, w = nac_top(x), nac_bot(x), nac_w(x)
    bow = lin(x, [LIP, 6.5, 8], [.17, .10, 0])
    return oval(y, z - bow * (y / .8) ** 2, 0, (zt + zb) / 2, w, (zt - zb) / 2, (zt - zb) / 2, 2.5)


def field(x):
    def f(y, z):
        d = oval(y, z, 0, mid(x), width(x), high(x), low(x), lin(x, [0, 2, 6, 12], [2, 2.05, 2.3, 2.05]))
        if x > 3.45:
            d = join(d, plate(y, z, 0.0, shoulder_t(x, y), edge(x) + .05), lin(x, [3.45, 5, 8, 13.35], [.01, .20, .36, .20]))
        if 2.42 < x < 8.5:
            t, w = canopy_top(x), canopy_w(x)
            d = join(d, oval(y, z, 0, .42, w, t - .42, .3, 2.05), lin(x, [2.4, 3, 5.4, 6.4, 8], [.10, .035, .035, .15, .3]))
        if BLEND <= x < 12.2:
            d = join(d, oval(y, z, 0, -.52, .64, .24, .24, 4), .05)      # fills the splitter gap
            d = join(d, nacelle(x, y, z), lin(x, [BLEND, 6.5, 9, 12], [.06, .22, .30, .30]))
        return d
    return f


def fin_le(z):
    return lin(z, [.62, .80, 1.05, 1.22, 3.05], [8.85, 9.02, 9.90, 10.36, 12.40])


def fin_te(z):
    return lin(z, [.62, 1.22, 3.05], [13.45, 13.50, 13.78])


def fin_t(x, z):
    c = (x - fin_le(z)) / (fin_te(z) - fin_le(z))
    return .005 + lin(z, [.7, 1.2, 1.35, 3.05], [.12, .10, .075, .024]) * foil(c)


def stab_le(y):
    return 11.95 + (y - 1.33) * .8391


def stab_te(y):
    return lin(y, [1.33, 2.55, 2.79], [14.18, 14.30, 14.10])


def stab_z(x, y, sd):
    c = (x - stab_le(y)) / (stab_te(y) - stab_le(y))
    return -.01 - (y - 1.33) * .1763 + sd * (.004 + lin(y, [1.33, 2.79], [.055, .018]) * foil(c))


hle = lambda y: wing_le(y) + lin(y, [1.5, 4.57], [.60, .26])           # leading edge flap hinge
hte = lambda y: wing_te(y) - lin(y, [1.5, 3.5], [1.02, .72])           # flaperon hinge
FIN_HINGE = lambda z: lin(z, [1.22, 3.05], [12.72, 13.30])

GLASS_1 = [(2.62, .592), (2.50, .70), (3.4, 1.6), (5.22, 1.6), (5.36, .70), (5.3, .672), (4.6, .655), (3.8, .625), (3.1, .600)]
GLASS_2 = [(5.43, .70), (5.29, 1.6), (6.2, 1.6), (6.12, .98), (5.95, .78)]
FRAME = [(2.52, .550), (2.38, .62), (3.4, 1.7), (6.3, 1.7), (6.24, .95), (6.02, .715), (5.4, .645), (4.6, .612), (3.8, .578), (3.1, .558)]
MAIN_LO, MAIN_HI = (8.30, .06, -1.3), (10.22, .95, -.52)
MAIN_DOOR = [(8.30, .06), (8.30, .82), (10.22, .82), (10.22, .06)]
NOSE_DOOR = [(5.42, -.02), (5.42, .17), (5.50, .22), (6.86, .22), (6.95, .15), (6.95, -.02)]
EYE = (4.28, 0, 1.02)


def main():
    import parts as P
    from parts import (Decals, Mesh, RIG, Wound, add_skin, blob, box, build, burner, crew, flip, foil_panel, folding_brace, grid, hinge_open, lathe,
                       left_right, loft, ls, merged, missile, node, orient, petals, ring, seg, side_mesh, swing, track_leg, tube, wheel, lathe_loops)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    node('F16'); node('Airframe', 'F16'); node('gear', 'Airframe')

    # ---------------------------------------------------------------- hull skins
    TOP, LOW = 26, 26
    ZB = (-1.25, 1.55)
    mark = lambda x: lin(x, [0, 1.2], [.08, 0])
    fore = [0, .03, .07, .13, .22, .35, .5] + seg((.5, 2.4, 13), (2.4, BLEND, 30))[1:]
    aft = seg((BLEND, 7.6, 20), (7.6, 11.2, 26), (11.2, END, 17))
    front = sections([max(x, .004) for x in fore], field, 1.7, *ZB, TOP, LOW, mark)
    # the belly ahead of the blend station has no intake; it continues above the splitter gap
    rear = sections([x + (1e-4 if i == 0 else 0) for i, x in enumerate(aft)], field, 1.7, *ZB, TOP, LOW, mark)

    def mode(c):
        x, y, z = c
        if y > max(.55, edge(x) - .75 if x > 5 else 9) and abs(z) < .32 + .3 * (1 - min(1, y / 1.2)):
            return 'top' if z > 0 else 'bot'
        w = width(x)
        if z > mid(x) and x < 3.4:
            return 'side' if z < mid(x) + high(x) * .55 else 'top'
        if z > 0:
            return 'top' if y < w * .72 and not (2.4 < x < 6.4 and z > .55) else 'side'
        return 'bot' if y < (.55 if x > BLEND else w * .55) else 'side'

    skF, skR = Wound(), Wound()
    skF.sheet(front, mode)
    skR.sheet(rear, mode)

    hull = Mesh()
    # the canopy spans the joint between the two sheets
    glass, aft_glass, frame = (merged(skF.cut(p, 'xz'), skR.cut(p, 'xz')) for p in (GLASS_1, GLASS_2, FRAME))
    under = lambda c, n: n.z < -.05
    nose_bay = skR.cut(NOSE_DOOR, 'xy', under)
    main_bay = skR.cut_box(MAIN_LO, MAIN_HI)
    hull.extend(skF.rest()); hull.extend(skR.rest())
    hull.extend(nose_bay.cavity(lambda p: (p[0], p[1] * .99, -.04), 'Bay'))
    x0, x1, y0, y1, z1 = MAIN_LO[0], MAIN_HI[0], MAIN_LO[1], .815, .15
    for x, d in ((x0, 1), (x1, -1)):                                    # end walls follow the edge of the opening exactly
        rim = sorted({(round(p[1], 4), round(p[2], 4)) for p in main_bay.v if abs(p[0] - x) < 1e-3})
        q = [(x, *p) for p in rim] + [(x, max(y1, rim[-1][0]), z1), (x, y0, z1)]
        hull.add(q, orient(q, [tuple(range(len(q)))], lambda c: np.array((d, 0, 0), float)), 'Bay')
    zi = lambda x: min(p[2] for p in main_bay.v if abs(p[0] - x) < 1e-3)
    for q, d in (([(x0, y0, zi(x0)), (x1, y0, zi(x1)), (x1, y0, z1), (x0, y0, z1)], (0, 1, 0)),
                 ([(x0, y1 - .02, -.52), (x1, y1 - .02, -.52), (x1, y1 - .02, z1), (x0, y1 - .02, z1)], (0, -1, 0)), ([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], (0, 0, -1))):
        hull.add(q, orient(q, [(0, 1, 2, 3)], lambda c: np.array(d, float)), 'Bay')
    det = Mesh()
    for x in ls(8.5, 10.05, 7):
        box(det, (x, .42, .135), (.04, .7, .03), 'Bay'); box(det, (x, .075, -.35), (.04, .03, .9), 'Bay')
    for z in (-.3, -.42):
        tube(det, [(8.4, .085, z), (10.1, .085, z)], [.012, .012], 'Chrome', 6)
    for x in ls(5.55, 6.8, 6):
        box(det, (x, .1, -.055), (.03, .2, .02), 'Bay')
    hull.extend(det)

    # step at the blend station: wall behind the splitter gap
    v, f = grid(step_wall(front[-1], field(BLEND + 1e-4), 0, 1.0, lambda y: nac_top(BLEND) - .06 + .17 * (y / .8) ** 2))
    hull.add(v, orient(v, f, lambda c: np.array([-1, 0, 0])), 'SkinEdge')

    # intake: oval nacelle ahead of the blend station, lip, duct
    def loop(x, grow=0., n=44, rake=0.):
        r = []
        zt, zb, w = nac_top(x), nac_bot(x), nac_w(x)
        bow = lin(x, [LIP, 6.5, 8], [.17, .10, 0])
        for i in range(n + 1):
            t = math.pi / 2 - math.pi * i / n
            c, s = max(0, math.cos(t)), math.sin(t)
            y = (w + grow) * c ** (2 / 2.5)
            z = (zt + zb) / 2 + ((zt - zb) / 2 + grow) * math.copysign(abs(s) ** (2 / 2.5), s)
            r.append((x + rake * (nac_top(LIP) - z), y, z + bow * (y / .8) ** 2))
        return r
    outer = [loop(x, g, rake=k) for x, g, k in ((LIP, -.030, .30), (LIP + .015, -.010, .30), (LIP + .05, 0, .28), (4.7, 0, .15), (4.9, 0, .06), (5.1, 0, 0), (BLEND + .02, 0, 0))]
    v, f = grid(outer)
    axis = lambda c: np.array([0, c[1] * .4, c[2] + .78])
    add_skin(hull, v, orient(v, f, axis), lambda c: 'bot' if c[1] < .55 and c[2] < -.6 else 'side')
    inner = [loop(x, g, rake=k) for x, g, k in ((LIP, -.030, .30), (LIP + .02, -.050, .30), (LIP + .10, -.062, .28), (4.9, -.07, .08))]
    inner += [[(5.33, y * .74, z * .82 - .05) for _, y, z in loop(5.33, -.09)]]
    v, f = grid(inner)
    hull.add(v, orient(v, f, lambda c: -axis(c)), 'Duct')
    e = inner[-1]
    hull.add(e, orient(e, [tuple(range(len(e)))], lambda c: np.array([-1, 0, 0])), 'Hot')
    box(hull, (4.95, .03, -.80), (.30, .03, .50), 'Duct', .01)          # intake strut

    # rear bulkhead round the engine and the airbrake shelves
    v, f = grid([[tuple(p) for p in rear[-1]], [(END, p[1] * .5, .1 + (p[2] - .1) * .5) for p in rear[-1]]])
    hull.add(v, orient(v, f, lambda c: np.array([1, 0, 0])), 'Hot')
    brake = Mesh()
    for up in (1, -1):
        loops = []
        for t in ls(0, 1, 8):
            x = 12.75 + 1.35 * t
            th = lin(t, [0, .5, 1], [.095, .098, .028])
            y0, y1 = .60 + .06 * t, 1.29 - .02 * t
            loops.append([(x, y0, up * .004), (x, y1, up * .004), (x, y1 - .015, up * th * .82), (x, y1 - .12, up * th), (x, y0, up * (th + .02 * (1 - t)))])
        loft(brake, loops, 'Skin', uv='top' if up > 0 else 'bot')
    hull.extend(brake)
    build('Hull', hull.both(), 'Airframe', 40)

    # ---------------------------------------------------------------- doors
    def height(pan, x, y):
        return min(pan.v, key=lambda p: math.dist(p[:2], (x, y)))[2]
    for sd in (1, -1):
        T, s = left_right(sd)
        ya, yb = (max(p[1] for p in main_bay.v if abs(p[0] - x) < .15 and p[2] > -.6) for x in (MAIN_LO[0], MAIN_HI[0]))
        hinge_open(f'GearDoor_Main_{T}', flip((MAIN_LO[0], ya + .005, -.525), s), (MAIN_HI[0] - MAIN_LO[0], yb - ya, 0), side_mesh(main_bay.slab(.022, 'Bay'), s), 'gear', 128, (0, s, .4))
        za, zb = height(nose_bay, 5.5, .22), height(nose_bay, 6.86, .22)
        hinge_open(f'GearDoor_Nose_{T}', flip((5.5, .222, za), s), (1.36, 0, zb - za), side_mesh(nose_bay.slab(.02, 'Bay'), s), 'gear', 92, (0, s, -.5))

    # ---------------------------------------------------------------- wings and tail
    tb = ('top', 'bot')
    WP = lambda y, x, sd: (x, y, sd * (wing_t(x, y) + .0008))
    G = .006
    TIP = 4.60
    wing = Mesh()
    wing.extend(foil_panel(WP, [YR - .02, 1.60 - G], wing_le, wing_te, 20, tb, le=True, ends=(False, True)))
    wing.extend(foil_panel(WP, ls(1.60 - G, 3.62, 10), lambda y: hle(y) + G, lambda y: hte(y) - G, 12, tb, ends=(False, True)))
    wing.extend(foil_panel(WP, ls(3.62, TIP, 5), lambda y: hle(y) + G, wing_te, 14, tb))
    # wingtip rail
    rail = [(9.55, .012), (9.75, .045), (10.1, .058), (12.0, .058), (12.25, .05), (12.35, .015)]
    loft(wing, [[(x, TIP + .045 + r * .72 * math.cos(a), r * math.sin(a)) for a in ls(0, 2 * math.pi, 11)[:-1]] for x, r in rail], 'Skin2')
    for x in (9.95, 11.55):
        box(wing, (x, TIP + .10, 0), (.12, .05, .05), 'Metal', .01)
    box(wing, (10.25, TIP + .01, .062), (.16, .05, .03), 'NavL', .008)
    pylons = ((3.05, 8.55, 2.05), (3.92, 9.35, 1.75))
    for y, x0, L in pylons:                                # underwing pylons with launch rails
        loops = []
        for t in ls(0, 1, 9):
            x = x0 + L * t
            w = .045 * max(.12, math.sin(math.pi * min(1, t * 1.02 + .02)) ** .5)
            loops.append([(x, y - w, -.01), (x, y + w, -.01), (x, y + w, -.27 + .1 * max(0, .2 - t)), (x, y - w, -.27 + .1 * max(0, .2 - t))])
        loft(wing, loops, 'Skin2')
        loft(wing, [[(x, y + a, z) for a, z in ((-.035, -.26), (.035, -.26), (.035, -.33), (-.035, -.33))] for x in (x0 - .25, x0 + L + .15)], 'MetalDark')

    FP = lambda z, x, sd: (x, sd * fin_t(x, z), z)
    fin = Mesh()
    fu = ('fin', 'finR')
    fin.extend(foil_panel(FP, sorted({.66, .80, .92, 1.05, 1.22 - G}), fin_le, fin_te, 22, fu, le=True))
    fin.extend(foil_panel(FP, ls(1.22 - G, 3.05, 12), fin_le, lambda z: FIN_HINGE(z) - G, 16, fu, le=True))
    rud = foil_panel(FP, ls(1.22 + G, 3.05 - .02, 10), lambda z: FIN_HINGE(z) + G, fin_te, 8, fu, bulge=True)
    # tail light and warning receiver housings at the fin root and tip
    loft(fin, lathe_loops((13.20, 0, 1.08), [(0, .02), (.12, .085), (.5, .085), (.62, .05)], 14), 'Skin2')
    blob(fin, (13.86, 0, 1.08), (.05, .045, .045), 'NavR', 8, 5)
    loft(fin, lathe_loops((12.35, 0, 3.05), [(0, .006), (.25, .035), (1.3, .035), (1.48, .015)], 10), 'Skin2')
    build('Fin', fin, 'Airframe', 40)
    a, b = (FIN_HINGE(1.22), 0, 1.22), (FIN_HINGE(3.05), 0, 3.05)
    node('Rudder_hinge', 'Airframe', a, tuple(np.array(b) - np.array(a)), (-1, 0, 0))
    build('Rudder', rud, 'Rudder_hinge', 40)
    RIG['Rudder'] = dict(axis='local X', min_deg=-30, max_deg=30, positive='trailing edge right')

    SP = lambda y, x, sd: (x, y, stab_z(x, y, sd))
    stab = foil_panel(SP, sorted(set(ls(1.33, 2.79, 8)) | {2.55}), stab_le, stab_te, 18, tb, le=True)
    vent = Mesh()
    VP = lambda s_, x, sd: (x, .50 + s_ * .26 + sd * .966 * (.004 + .016 * foil((x - (10.55 + s_ * .60)) / (1.95 - s_ * .60))), -.50 - s_ * .66 + sd * .26 * .02)
    vent.extend(foil_panel(VP, ls(-.12, 1, 5), lambda s_: 10.55 + s_ * .60, lambda s_: 12.50, 8, (None, None), le=True, mat='Skin2'))

    for sd in (1, -1):
        T, s = left_right(sd)
        w = Mesh().extend(side_mesh(wing, s))
        w.m = [('NavG' if s < 0 else 'NavR') if q == 'NavL' else q for q in w.m]
        build(f'Wing_{T}', w, 'Airframe', 40)
        build(f'Ventral_{T}', side_mesh(vent, s), 'Airframe', 40)

        def control(name, a, b, mesh, lim, note):
            a, b = flip(a, s), flip(b, s)
            d = np.array(b, float) - np.array(a, float)
            d = d if d[1] < 0 else -d                      # + rotation = trailing edge down
            node(name + '_hinge', 'Airframe', a, tuple(d), (0, 0, 1))
            build(name, side_mesh(mesh, s), name + '_hinge', 40)
            RIG[name] = dict(axis='local X', min_deg=-lim, max_deg=lim, positive=note)
        control(f'Flaperon_{T}', (hte(1.62), 1.62, 0), (hte(3.6), 3.6, 0), foil_panel(WP, ls(1.60 + G, 3.62 - 2 * G, 9), lambda y: hte(y) + G, wing_te, 8, tb, bulge=True), 20, 'trailing edge down')
        control(f'LEFlap_{T}', (hle(1.62), 1.62, 0), (hle(TIP), TIP, 0), foil_panel(WP, ls(1.60 + G, TIP - G, 12), wing_le, hle, 8, tb, le=True), 25, 'leading edge UP (use negative to droop)')
        control(f'Stabilator_{T}', (13.35, 1.33, -.01), (13.35, 2.79, -.267), stab, 25, 'trailing edge down')
        m = Mesh()
        tube(m, [(13.35, 1.15, -.01), (13.35, 1.36, -.01)], [.06, .06], 'MetalDark', 12)
        build(f'StabShaft_{T}', side_mesh(m, s), 'Airframe')

    # ---------------------------------------------------------------- engine
    eng = Mesh()
    ZE = .10
    lathe(eng, (END - .02, 0, ZE), (1, 0, 0), [(0, .575), (.10, .585), (.12, .572), (.26, .568), (.28, .58), (.34, .575)], 'NozzleOuter', 48)
    petals(eng, END + .30, 0, ZE, [(0, .572), (.22, .555), (.5, .505), (.84, .425)], [(-.1, .47), (.18, .36), (.28, .35), (.84, .405)], 15)
    burner(eng, END + .24, 0, ZE, .47, 1.7)
    build('Engine', eng, 'Airframe', 40)
    node('Exhaust', 'Airframe', (END + 1.1, 0, ZE))

    # ---------------------------------------------------------------- canopy and cockpit
    node('canopy', 'Airframe', (6.0, 0, .72), (0, -1, 0))
    build('CanopyFrame', frame.slab(.03, 'CockpitDark', skip_center=True).both(), 'canopy')
    g = glass.outer('Glass', uv=False); g.extend(aft_glass.outer('Glass', uv=False))
    build('CanopyGlass', g.both(), 'CanopyFrame', 180)
    RIG['CanopyFrame'] = dict(axis='local X', open_deg=30)
    ck = Mesh()
    sill = [(x, lin(x, *zip(*[(p[0], p[1]) for p in sorted(FRAME[-1:4:-1])]))) for x in ls(2.75, 6.0, 16)]
    rows = []
    for x, z in sill:
        r = min(front + rear, key=lambda r: abs(r[0][0] - x))
        y = min((abs(p[2] - z), p[1]) for p in r[:TOP + 1])[1]
        rows.append([(x, y - .012, z), (x, y * .90, z - .10), (x, y * .82, .06), (x, 0, .06)])
    v, f = grid(rows)
    ck.add(v, orient(v, f, lambda c: np.array([0, -c[1], .5 if c[2] < .1 else 0])), 'CockpitDark')
    for r, d in ((rows[0], 1), (rows[-1], -1)):
        pts = r + [(r[0][0], 0, r[0][2])]
        ck.add(pts, orient(pts, [tuple(range(5))], lambda c: np.array([d, 0, 0])), 'CockpitDark')
    ck = ck.both()
    cock, pilot = crew(EYE)
    ck.extend(cock)
    box(ck, (5.55, 0, .52), (.85, .74, .36), 'CockpitDark', .05)         # deck under the rear glass
    for y in (-.18, .18):
        box(ck, (5.5, y, .73), (.5, .22, .05), 'Cockpit', .015)
    build('Cockpit', ck, 'Airframe', 40)
    node('PilotEye', 'Airframe', EYE)
    build('Pilot', pilot, 'Airframe', 50)

    # ---------------------------------------------------------------- landing gear
    R = .35
    GP, AX = (10.02, .46, -.56), (9.76, 1.18, -1.98 + R)
    ax, deg, stow = swing(GP, AX, (8.85, .40, -.56))
    foot = (AX[0], AX[1] - .16, AX[2])
    leg = lambda t, dx=0, dy=0: tuple(GP[i] + (foot[i] - GP[i]) * t + (dx, dy, 0)[i] for i in range(3))
    mg = Mesh()
    tube(mg, [leg(0), leg(.25), leg(.6)], [.070, .064, .058], 'GearWhite', 14)
    tube(mg, [leg(.58), leg(.62)], [.066, .066], 'MetalDark', 16)
    tube(mg, [leg(.6), leg(.95)], [.040, .040], 'Chrome', 12)
    tube(mg, [leg(.9), leg(1.03)], [.060, .058], 'GearWhite', 12)
    tube(mg, [(foot[0], foot[1] - .04, foot[2]), (AX[0], AX[1] - .02, AX[2])], [.045, .045], 'GearWhite', 12)
    lathe(mg, (AX[0], AX[1] - .115, AX[2]), (0, 1, 0), [(0, .05), (0, .15), (.04, .15), (.04, .05)], 'MetalDark', 20)
    tube(mg, [leg(.10, -.03, .06), leg(.5, -.05, .05), leg(.95, -.05, .03)], [.010] * 3, 'Rubber', 6)
    for q in (-.03, .03):
        tube(mg, [leg(.56, .06, q), leg(.76, .17, q), leg(.96, .05, q)], [.016, .014, .016], 'GearWhite', 8)
    mw = Mesh(); wheel(mw, AX, R, .21, .185, 8)
    NP, NA, r = (5.62, 0, -.70), (5.74, 0, -1.98 + .235), .235
    ng = Mesh()
    tube(ng, [(NP[0], -.13, NP[2]), (NP[0], .13, NP[2])], [.04, .04], 'GearWhite', 12)
    at = lambda t, dy=0, dx=0: (NP[0] + (NA[0] - NP[0]) * t + dx, dy, NP[2] + (NA[2] - NP[2]) * t)
    tube(ng, [at(0), at(.3), at(.55)], [.056, .052, .048], 'GearWhite', 14)
    tube(ng, [at(.53), at(.57)], [.058, .058], 'MetalDark', 14)
    tube(ng, [at(.55), at(.76)], [.034, .034], 'Chrome', 12)
    tube(ng, [at(.74, 0), at(.78, .10), at(1, .10)], [.034, .034, .034], 'GearWhite', 10)      # one-sided fork
    tube(ng, [at(1, .12), at(1, -.05)], [.026, .026], 'MetalDark', 10)
    for sg in (1, -1):
        tube(ng, [at(.42, sg * .07, -.06), at(.42, sg * .07, -.10)], [.050, .056], 'MetalDark', 14, (True, False))
        p = at(.42, sg * .07, -.102); lathe(ng, p, (-1, 0, 0), [(-.015, .053), (.004, .034), (.008, 0)], 'LandingLight', 14)
    nw = Mesh(); wheel(nw, (NA[0], -.01, NA[2]), r, .14, .11, 6)
    for sd in (1, -1):
        T, s = left_right(sd)
        n = f'Gear_Main_{T}'
        hinge_open(n, flip(GP, s), flip(ax, s) if s > 0 else (-ax[0], ax[1], -ax[2]), side_mesh(mg, s), 'gear', deg, tuple(np.array(flip(stow, s)) - np.array(flip(AX, s))))
        track_leg(n)
        folding_brace(n, flip((9.44, .51, -.20), s), flip(leg(.42, -.03, .0), s), (1, 0, .5), .024)
        node(f'Wheel_Main_{T}_axle', n, flip(AX, s), (0, -1, 0))
        build(f'Wheel_Main_{T}', side_mesh(mw, s), f'Wheel_Main_{T}_axle')
    hinge_open('Gear_Nose', NP, (0, -1, 0), ng, 'gear', 90 + math.degrees(math.atan2(NA[0] - NP[0], NP[2] - NA[2])) * -1, (1, 0, .3))
    track_leg('Gear_Nose')
    folding_brace('Gear_Nose', (6.35, 0, -.32), at(.36, 0, .05), (.3, 0, 1), .02, (-.12, .12))
    node('Wheel_Nose_axle', 'Gear_Nose', NA, (0, -1, 0)); build('Wheel_Nose', nw, 'Wheel_Nose_axle')

    # ---------------------------------------------------------------- missiles: AMRAAMs on the tips, Sidewinders under the wings
    amraam = missile(3.66, .089, .50, (1.95, .30, .06, .145, .24), (3.36, .20, .13, .145, .09), 'MissileBody', 'MissileNose', None)
    winder = missile(3.02, .0635, .12, (.98, .22, .10, .055, .10), (2.70, .22, .16, .085, .08), 'MissileBody', 'MissileNose', 'Glass9')
    rack = Mesh()
    for s in (1, -1):
        for body, at_ in ((amraam, (8.75, TIP + .215, 0)), (winder, (8.05, 3.05, -.405)), (winder, (8.85, 3.92, -.405))):
            rack.extend(body.moved(lambda p: (p[0] + at_[0], p[1] + at_[1] * s, p[2] + at_[2])))
    build('Missiles', rack, 'Airframe')

    # ---------------------------------------------------------------- fittings
    ft = Mesh()
    tube(ft, [(.05, 0, .08), (-.12, 0, .08), (-.14, 0, .08), (-.55, 0, .08)], [.028, .020, .014, .008], 'MetalDark', 8)
    for s in (1, -1):
        y = width(1.75)
        tube(ft, [(1.85, s * y * .99, .06), (1.72, s * (y + .05), .06), (1.55, s * (y + .055), .06)], [.02, .022, .006], 'MetalDark', 8)
    for x, up in ((7.35, 1), (6.95, -1)):                 # blade aerials
        z0 = edge_z(min(rear, key=lambda r: abs(r[0][0] - x)), 0, up > 0) - up * .02
        pts = [(x + a, q, z0 + up * h) for q in (.008, -.008) for a, h in ((0, 0), (.12, .17), (.22, .17), (.26, 0))]
        ft.add(pts, orient(pts, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)], (x + .12, 0, z0 + up * .08)), 'Skin2')
    for i, (dy, z) in enumerate(((-.05, 0), (.05, 0), (0, .03), (-.05, .06), (.05, .06))):        # interrogator aerials ahead of the windscreen
        tube(ft, [(2.30, dy, .50), (2.30, dy, .63 - abs(dy) * .4)], [.006, .004], 'MetalDark', 5)
    # gun muzzle trough on the left shoulder
    r0 = min(front, key=lambda r: abs(r[0][0] - 4.75))
    zg = .33
    yg = min((abs(p[2] - zg), p[1]) for p in r0[:TOP + 1])[1]
    blob(ft, (4.80, yg - .02, zg), (.30, .05, .06), 'Hot', 14, 8)
    tube(ft, [(4.72, yg + .012, zg), (4.55, yg + .008, zg)], [.022, .022], 'MetalDark', 10)
    blob(ft, (7.0, 0, edge_z(min(rear, key=lambda r: abs(r[0][0] - 7.0)), 0)), (.06, .03, .035), 'NavR', 8, 5)
    build('Fittings', ft, 'Airframe')

    # ---------------------------------------------------------------- markings
    D = Decals()
    STAR, CODE, SERIAL, BADGE = (0, 0, .5, .25), (.5, 0, 1, .25), (0, .25, .5, .375), (.5, .25, .75, .5)
    NOSTEP, DANGER, RESCUE, BAND = (0, .375, .25, .4375), (.25, .375, .5, .5), (0, .4375, .25, .5), (.75, .25, 1, .375)
    D.put(lambda u, v: (9.65 - v, 3.2 - u, wing_t(9.65 - v, 3.2 - u)), -.46, .46, -.23, .23, STAR, (0, 0, 1), 12, 8)
    D.put(lambda u, v: (9.65 - v, -3.2 - u * -1, -wing_t(9.65 - v, 3.2 - u)), -.46, .46, -.23, .23, STAR, (0, 0, -1), 12, 8)

    def flank(x, z, s):
        r = np.array(min(front + rear, key=lambda r: abs(r[0][0] - x)))
        near = sorted((front + rear), key=lambda r: abs(r[0][0] - x))[:2]
        ys, xs = [], []
        for r in near:
            q = [p for p in r if p[1] > .2]
            ys.append(np.interp(-z, [-p[2] for p in q], [p[1] for p in q])); xs.append(r[0][0])
        y = ys[0] + (ys[1] - ys[0]) * (x - xs[0]) / (xs[1] - xs[0]) if abs(xs[1] - xs[0]) > 1e-3 else ys[0]
        return (x, y * s, z)
    for s in (1, -1):
        d = 1 if s > 0 else -1                             # text reads aft on the left side and forward on the right
        D.put(lambda u, v: flank(6.62 + d * u, -.68 + v, s), -.40, .40, -.20, .20, STAR, (0, s, 0), 8, 6)
        D.put(lambda u, v: flank(4.0 + d * u, .33 + v, s), -.22, .22, -.05, .05, RESCUE, (0, s, .3), 6, 2)
        D.put(lambda u, v: flank(5.62 + d * u, -.80 + v, s), -.13, .13, -.10, .16, DANGER, (0, s, 0), 4, 3)
        on = lambda x, z: (x, s * fin_t(x, z), z)
        D.put(lambda u, v: on(12.35 + d * u, 2.05 + v), -.40, .40, -.21, .21, CODE, (0, s, 0), 8, 4)
        D.put(lambda u, v: on(11.98 + d * u, 1.58 + v), -.44, .44, -.085, .085, SERIAL, (0, s, 0), 8, 2)
        D.put(lambda u, v: on(12.83 + d * u, 2.74 + v), -.42 * .97, .42, -.055, .055, BAND, (0, s, 0), 8, 2)
        for y in (2.2, 3.2):
            D.put(lambda u, v: (hte(y) + .16 - v, (y - u * d) * s, wing_t(hte(y) + .16 - v, y - u * d)), -.18, .18, -.045, .045, NOSTEP, (0, 0, 1), 3, 1)
    D.put(lambda u, v: flank(7.45 + u, -.66 + v, 1), -.13, .13, -.13, .13, BADGE, (0, 1, 0), 4, 4)
    build('Decals', D.m, 'Airframe', 60)
    L = Decals()
    for s in (1, -1):
        L.put(lambda u, v: flank(1.95 + u, .20 + v, s), 0, .5, 0, .06, (0, 0, 1, 1), (0, s, 0), 4, 1)
        L.put(lambda u, v: (11.75 + u * .9 + v * 1.08, s * fin_t(11.75 + u + v * 1.08, 1.32 + v), 1.32 + v), 0, .05, 0, .0001 + .16, (0, 0, 1, 1), (0, s, 0), 1, 3)
        L.put(lambda u, v: (10.6 + u, s * (4.05 + v), wing_t(10.6 + u, 4.05 + v)), 0, .05, 0, .36, (0, 0, 1, 1), (0, 0, 1), 1, 4)
    L.m.m = ['FormationLight'] * len(L.m.m); L.m.uv = [None] * len(L.m.uv)
    build('FormationLights', L.m, 'Airframe', 60)
    P.save(sys.argv[1], 'rig_f16.json')


if __name__ == '__main__':
    main()
