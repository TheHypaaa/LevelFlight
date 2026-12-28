"""Builds the F-16C in Blender's Python module. Usage: python f16.py out.blend

The outer shape is in f16shape.py. It and the landing gear follow measurements of a reference model that is not in the repository."""
import math
import sys
import bpy
import numpy as np
from hull import Atlas, use

ATLAS = Atlas(14.45, 4.82, (8.62, .46, 4.80), 1.14, right=False)
CG = 7.7
kit = use(ATLAS, CG)
import f16shape as F      # noqa: E402
from rings import soften, split, stations      # noqa: E402
from shape_tools import lin      # noqa: E402
from f16shape import (CANOPY, END, FIN_HINGE, JOIN, NOZ_Z, PLATE, SHELF, SPLIT, TAIL, TAIL_Z, TIP, TRUNK, UPPER, XF, Y0, Y1, YR, YS, edge, field, fin_le, fin_t, fin_te,      # noqa: E402,F401
                      hle, hte, outline, stab_le, stab_te, stab_z, tail_r, wing_le, wing_te, wing_z)

# ================================================================= outlines of what is cut from the skin
foot = lambda x: float(CANOPY(x)[-1][1])                               # height at which the canopy meets the body
CAN0, CAN1 = 2.30, 4.74                                                # the part that opens
GLASS = [(x, foot(x) + lin(x, [2.36, 2.6, 4.5], [.018, .034, .040])) for x in (2.365, 2.5, 2.7, 3.0, 3.4, 3.8, 4.2, 4.341)] + [(4.368, .681), (4.414, .763), (4.456, .837), (4.489, .898), (4.520, .949), (4.538, .979), (4.545, 1.3), (2.365, 1.3)]
MAIN = (6.98, 8.65, -.585)                                              # main wheel bay: front, rear, height of the hinge on the trunk's side
MAIN_DOOR = [(6.98, .27), (7.50, .062), (8.65, .062), (8.65, 1.2), (6.98, 1.2)]
NOSE_DOOR = [(4.57, -.02), (4.57, .27), (5.93, .27), (6.08, .16), (6.08, -.02)]
EYE = (3.80, 0, .80)
SILL = [(x, foot(x) + .012) for x in (2.36, 2.6, 3.0, 3.6, 4.2, 4.7, 5.4)]      # lower edge of the glass and its frame, for the cockpit seen from inside
GUN = (4.93, .67, .075)
DUCT_END = 6.75


def main():
    import parts as P
    from parts import (Decals, Mesh, Panel, RIG, Wound, blob, box, build, burner, crew, flip, foil_panel, folding_brace, grid, hinge_open, lathe,
                       lathe_loops, left_right, loft, ls, missile, node, orient, piston, ring, seg, side_mesh, swing, track_leg, tube, wheel)
    from mathutils import Matrix, Vector
    bpy.ops.wm.read_factory_settings(use_empty=True)
    node('F16'); node('Airframe', 'F16'); node('gear', 'Airframe')
    A = lambda *v: np.array(v, float)

    # ---------------------------------------------------------------- body: five sheets, softened where they join smoothly
    step = lambda x: .06 if x < .6 else .11 if x < 5.9 else .16
    XS = sorted(stations(UPPER, step) + [(SPLIT, -1), (CAN1, -1)])
    XS = [q for i, q in enumerate(XS) if not (i and abs(q[0] - XS[i - 1][0]) < 1e-6 and q[1] == XS[i - 1][1])]

    def row_(T, x, k, s):
        r = T.row(x, k, s)
        if abs(x - XF) < 1e-6 and s > 0 and T in (UPPER, SHELF):        # behind the wing the body goes on exactly from the last section ahead of it
            y, z = zip(*sorted((p[1], p[2]) for p in T.row(x, k, -1))); r = [(p[0], p[1], float(np.interp(p[1], y, z))) for p in r]
        return r
    pick = lambda T, k, a, b: [row_(T, x, k, s) for x, s in XS if a - 1e-6 <= x <= b + 1e-6]

    def mode(c):
        x, y, z = c
        if x < 2.4:
            return 'top' if z > .02 + .16 * x and y < .30 else 'side'
        return 'side' if y < lin(x, [2.4, 4, 5.5, 7, 9, 12.4], [.52, .58, .55, .52, .55, .60]) and z > -.02 and y > lin(x, [2.4, 5, 6, 8, 12.4], [.0, .1, .30, .36, .36]) else 'top'
    under = lambda c: 'bot' if c[1] < lin(c[0], [0, 1, 2.3, 3.4], [.05, .26, .42, 9]) or c[2] > -.09 and c[0] > 3.2 else 'side'
    trunk = lambda c: 'bot' if c[2] < -.62 - .30 * max(0, c[1] - .35) and c[1] < .66 or c[0] > 11.9 and c[1] < .5 else 'side'
    skU, skC, skL, skN = Wound(), Wound(), Wound(), Wound()
    skU.sheet(pick(UPPER, 2, 0, TAIL), mode)
    skC.sheet(pick(CANOPY, 2, 2.27, 5.85), 'side')
    skL.sheet(pick(SHELF, 2, 0, TAIL), under)
    skL.sheet([[p, tuple(np.array(p) * .5 + np.array(q) * .5), q] for p, q in ((SHELF.row(x, 1, s)[-1], PLATE.row(x, 1, s)[0]) for x, s in XS if SPLIT - 1e-6 <= x <= JOIN + 1e-6)], 'side', 'Skin2')     # wall between body and intake
    # the intake starts at a raked lip: well forward at the splitter, further back at the sides
    first = 4.12
    lip_top = lambda y: lin(y, [0, .25, .45, .60, .71, .78], [3.862, 3.856, 3.846, 3.868, 3.925, 3.99])
    skN.sheet([[(lip_top(.71 * u) + (first - lip_top(.71 * u)) * t, .71 * u + (y - .71 * u) * t, z) for u, (_, y, z) in zip(ls(0, 1, 6), PLATE.row(first))] for t in (0, .4, .75, 1)], 'side', 'Skin2')
    skN.sheet(pick(PLATE, 1, first, TAIL), lambda c: 'side', lambda c: 'Skin2' if c[0] < 6.0 and c[1] < .70 else 'Skin')
    lip_side = lambda j, n: lin(j / (n - 1), [0, .12, .3, 1], [3.935, 4.02, 4.045, 4.06])
    row0 = TRUNK.row(first, 2)
    skN.sheet([[(lip_side(j, len(row0)) + (first - lip_side(j, len(row0))) * t, y, z) for j, (_, y, z) in enumerate(row0)] for t in (0, .5, 1)] + pick(TRUNK, 2, first + .01, TAIL), trunk)
    # shelf's outer edge behind the wing, and its step
    skL.sheet([[p, q] for p, q in ((UPPER.row(x, 1, s)[-1], SHELF.row(x, 1, s)[0]) for x, s in XS if x > XF - 1e-6 and (x > XF + 1e-6 or s > 0))], 'side')
    def wall(x, y0, a, b, mat):
        """Closes the end of the body at a step, between its upper and lower outline outside y0."""
        zz = lambda r, y: float(np.interp(y, *zip(*sorted((p[1], p[2]) for p in r)))); ys = sorted({y0} | {round(p[1], 4) for p in a + b if p[1] > y0 + .002})
        v, f = grid([[(x, y, zz(r, y)) for y in ys] for r in (a, b)]); walls.append((v, orient(v, f, lambda c: A(1, 0, 0)), mat))
    walls = []
    wall(XF, YS - .01, UPPER.row(XF, 2), SHELF.row(XF, 2), 'SkinEdge'); wall(TAIL, .60, UPPER.row(TAIL, 2)[16:], SHELF.row(TAIL, 2), 'SkinEdge')
    # round tail between the shelves
    n1, n2, n3 = 17, 7, 29
    up, low = UPPER.row(TAIL, 2)[:n1], TRUNK.row(TAIL, 2)
    side = [tuple(np.array(up[-1]) * (1 - t) + np.array(low[0]) * t) for t in ls(0, 1, n2)]
    start = up[:-1] + side + low[1:]
    ang = [math.atan2(z - TAIL_Z, y) for _, y, z in start]; ang[0], ang[-1] = math.pi / 2, -math.pi / 2
    rear = [start]
    for x in (12.42, 12.52, 12.65, 12.8, 12.92, END):
        k = lin(x, [TAIL, 12.55], [1, 0]); r = tail_r(x)
        rear.append([(x, (r * max(0, math.cos(a))) * (1 - k) + p[1] * k, (TAIL_Z + r * math.sin(a)) * (1 - k) + p[2] * k) for a, p in zip(ang, start)])
    skN.sheet(rear, lambda c: 'top' if c[2] > .12 else 'bot' if c[2] < -.55 else 'side', lambda c: 'Skin' if c[0] > 12.42 or c[2] > 0 or c[2] < -.42 else 'SkinEdge')
    for s in (skU, skL):                                                # the step itself is closed by a flat wall
        for f in [f for f in s.bm.faces if all(abs(v.co.x - XF) < 1e-5 for v in f.verts) and max(v.co.y for v in f.verts) > YS + 1e-4]:
            s.bm.faces.remove(f)
    soften([skU, skC, skL, skN])

    hull = Mesh()
    in_can = lambda c, n: CAN0 < c[0] < CAN1
    for x in (CAN0, CAN1):
        split(skC, (x, 0, 0), (1, 0, 0), lambda c: abs(c[0] - x) < .2)
    glass = skC.cut(GLASS, 'xz', in_can)
    frame = skC.cut([(CAN0, -1), (CAN1, -1), (CAN1, 2), (CAN0, 2)], 'xz')
    down = lambda c, n: n.z < -.05 and c.z < -.6
    x0, x1, zh = MAIN
    split(skN, (0, 0, zh), (0, 0, 1), lambda c: x0 - .3 < c[0] < x1 + .3 and c[1] > .5)
    main_bay = skN.cut(MAIN_DOOR, 'xy', lambda c, n: c.z < zh)
    nose_bay = skN.cut(NOSE_DOOR, 'xy', down)
    for s in (skU, skC, skL, skN):
        hull.extend(s.rest())
    for w in walls:
        hull.add(*w)
    ROOF_N, ROOF_M = -.72, -.345
    hull.extend(nose_bay.cavity(lambda p: (p[0], p[1], ROOF_N), 'Bay'))
    side_y = lambda x: TRUNK.y(x, -.50) - .025
    shelf_ = lambda p: (p[0], .040 if p[1] < .30 and p[2] < -.85 else p[1], p[2] + (.035 if p[2] < -.85 else 0))      # the bay is wider than its opening at the front
    roof_ = lambda p: (p[0], min(shelf_(p)[1], side_y(p[0])), ROOF_M)
    for a, b in main_bay.rim():
        p, q = main_bay.v[a], main_bay.v[b]
        hull.add([p, q, shelf_(q), shelf_(p), roof_(q), roof_(p)], [(0, 1, 2, 3), (3, 2, 4, 5)], 'Bay')
    hull.add([roof_(p) for p in main_bay.v], list(main_bay.f), 'Bay')

    # frames, pipes and boxes inside the bays
    det = Mesh()
    for x in (4.72, 4.92, 5.13, 5.34, 5.72, 5.95):
        box(det, (x, .125, ROOF_N - .007), (.028, .25, .014), 'Bay')
    box(det, (5.28, .245, ROOF_N - .012), (1.30, .025, .024), 'Bay')
    for y, r in ((.150, .008), (.130, .006), (.115, .006)):
        tube(det, [(4.62, y, ROOF_N - .034), (5.88, y, ROOF_N - .034)], [r, r], 'Chrome' if r > .008 else 'Rubber', 6)
    for x in (7.20, 7.42, 7.62, 7.82, 8.05, 8.28):
        yi = .062; yo = side_y(x) - .004
        box(det, (x, (yi + yo) / 2, ROOF_M - .010), (.030, yo - yi, .020), 'Bay')
        box(det, (x, yo - .012, -.46), (.030, .024, .20), 'Bay')
        if x > 7.5:
            box(det, (x, .062, -.70), (.030, .03, .56), 'Bay')
    for z in (-.50, -.84):
        box(det, (8.03, .058, z), (.60, .022, .018), 'Bay')
    for y, z, r, m in ((.13, -.380, .013, 'Chrome'), (.165, -.376, .009, 'Rubber'), (.20, -.380, .013, 'Chrome')):
        a_ = 7.42 if y < .3 else 7.05
        tube(det, [(a_, y, z), (8.36, y, z)], [r, r], m, 6)
    lathe(det, (7.90, .63, -.405), (1, 0, 0), [(0, 0), (.0, .032), (.02, .045), (.28, .045), (.30, .032), (.30, 0)], 'MetalDark', 16)      # brake fluid tank
    box(det, (8.30, .17, -.43), (.22, .13, .09), 'Metal', .012); box(det, (8.34, .61, -.40), (.10, .09, .07), 'Bay', .012)
    hull.extend(det)

    # intake: lip, duct bending down to the engine face, strut
    ztop = lambda y: float(np.interp(y, [p[1] for p in PLATE.row(first)], [p[2] for p in PLATE.row(first)]))
    T_ = [(lip_top(.71 * u), .71 * u, ztop(.71 * u)) for u in ls(0, 1, 11)]
    loop0 = T_ + [(lip_side(j, len(row0)), y, z) for j, (_, y, z) in enumerate(row0)][1:]
    Q = np.array([p[1:] for p in loop0]); t_ = np.gradient(Q, axis=0); nr = np.c_[t_[:, 1], -t_[:, 0]]; nr /= np.linalg.norm(nr, axis=1)[:, None]
    nr[0], nr[-1] = (0, -1), (0, 1); nr *= np.where(((A(.3, -.65) - Q) * nr).sum(1) < 0, -1, 1)[:, None]
    th = np.r_[np.full(8, .026), .034, .046, np.full(len(Q) - 10, .062)][:, None]
    inn = lambda f, dx: [(p[0] + dx, max(0, a), b) for p, (a, b) in zip(loop0, Q + nr * th * f)]
    lips = [loop0, inn(.18, -.012), inn(.5, -.014), inn(.85, .004), inn(1, .04)]
    v, f = grid(lips); hull.add(v, orient(v, f, lambda c: A(-1, 0, 0)), 'SkinEdge')
    mid_ = lambda x: lin(x, [4, 4.5, 5.2, 6, DUCT_END], [-.655, -.60, -.52, -.41, -.40])
    duct = [lips[-1]]
    for x in (4.25, 4.5, 4.85, 5.2, 5.6, 6.0, 6.4, DUCT_END):
        k = lin(x, [4.6, 6.3], [0, 1]); k = k * k * (3 - 2 * k)
        sy, sz = lin(x, [4.2, 5, 6], [1, .93, .80]), lin(x, [4.2, 4.55, 5.2], [1, .52, .50])
        r = []
        for (a, b) in Q + nr * th:
            q = (a * sy, mid_(x) + (b + .655) * sz); g = math.atan2(q[1] - mid_(x), max(q[0], 1e-6))
            c = (.42 * math.cos(g), mid_(x) + .27 * math.sin(g)); r.append((x, max(0, q[0] + (c[0] - q[0]) * k), q[1] + (c[1] - q[1]) * k))
        r[0], r[-1] = (x, 0, r[0][2]), (x, 0, r[-1][2]); duct.append(r)
    v, f = grid(duct); hull.add(v, orient(v, f, lambda c: A(0, -c[1], mid_(c[0]) - c[2])), 'Duct')
    e = duct[-1]; hull.add(e, orient(e, [tuple(range(len(e)))], lambda c: A(-1, 0, 0)), 'Hot')
    lathe(hull, (DUCT_END - .02, 0, mid_(DUCT_END)), (-1, 0, 0), [(0, .10), (.08, .09), (.16, .05), (.18, 0)], 'MetalDark', 18)
    for k in range(11):                                                 # engine face
        g = math.pi * (k / 10 - .5); c, s = math.cos(g), math.sin(g)
        q = [(DUCT_END - .03, .08 * c, mid_(DUCT_END) + .08 * s), (DUCT_END - .012, .40 * c, mid_(DUCT_END) + .26 * s), (DUCT_END - .012, .40 * c + .03 * s, mid_(DUCT_END) + .26 * s - .03 * c + .012)]
        hull.add([(a, max(0, b), z) for a, b, z in q], orient(q, [(0, 1, 2)], lambda c: A(-1, 0, 0)), 'MetalDark')
    loft(hull, [[(4.40 + dx - .05 * t, w, z) for dx, w in ((-.10, 0), (.0, .014), (.16, .010), (.20, 0))] for t, z in ((0, -.40), (1, -.92))], 'Duct', (False, False))
    # closing ring round the nozzle
    v, f = grid([rear[-1], [(END + .01, p[1] * .90, TAIL_Z + (p[2] - TAIL_Z) * .90) for p in rear[-1]], [(END - .25, p[1] * .86, TAIL_Z + (p[2] - TAIL_Z) * .86) for p in rear[-1]]])
    hull.add(v, orient(v, f, lambda c: A(1, 0, 0) if c[0] > END - .02 else A(0, -c[1], TAIL_Z - c[2])), 'Hot')
    # air brakes: the split shelves beside the nozzle
    for sgn in (1, -1):
        loops = []
        for x in (TAIL - .02, 12.48, 12.6, 12.8, 12.95, 13.1, 13.3, 13.48, 13.55):
            hi, ho, lo = F.shelf_up(x), F.shelf_out(x), F.shelf_low(x); m = lo + (hi - lo) * .45; g = .0025 * sgn if x > 12.6 else -.004 * sgn
            yi = lin(x, [TAIL, 12.55], [.655, F.SHELF_IN]); loops.append([(x, yi, m + g), (x, YS, m + g), (x, YS, (ho if sgn > 0 else lo) - .008 * sgn), (x, YS - .015, ho if sgn > 0 else lo), (x, (yi + YS) / 2, (hi + ho) / 2 + .002 if sgn > 0 else lo), (x, yi, hi if sgn > 0 else lo)])
        loft(hull, loops, 'Skin', uv='top' if sgn > 0 else 'bot')
        for y in (.79, .98):                                            # hinge arms and jack
            box(hull, (12.66, y, F.shelf_low(12.66) - .012 if sgn < 0 else (F.shelf_up(12.66) + F.shelf_out(12.66)) / 2 + .010), (.17, .035, .03), 'Skin2', .008)
    build('Hull', hull.both(), 'Airframe', 40)

    # ---------------------------------------------------------------- doors
    near = lambda pan, x, y: min(pan.v, key=lambda p: math.dist(p[:2], (x, y)))[2]
    for sd in (1, -1):
        T, s = left_right(sd)
        ya, yb = (max(p[1] for p in main_bay.v if abs(p[0] - x) < .02 and p[2] > zh - .02) for x in (x0, x1))
        leaf = main_bay.slab(.011, 'Bay')
        for x in (7.06, 7.75, 8.15, 8.55):                             # stiffeners inside the leaf
            pts = [p for p in ((y, TRUNK.z(x, y)) for y in ls(.36, .70, 8))]
            v, f = grid([[(x + dx, y - h * .5, z + .014 + h) for y, z in pts] for dx, h in ((-.02, 0), (-.012, .012), (.012, .012), (.02, 0))]); leaf.add(v, orient(v, f, lambda c: A((c[0] - x) * 20, -.3, 1)), 'Bay')
        hinge_open(f'GearDoor_Main_{T}', flip((x0, ya + .004, zh), s), (x1 - x0, (yb - ya) * s, 0), side_mesh(leaf, s), 'gear', 82, (0, s, .2)); RIG[f'GearDoor_Main_{T}']['swings_to'] = DOOR_WIDE * math.copysign(1, RIG[f'GearDoor_Main_{T}']['open_deg'])      # wide open while the wheel passes
    leaf = nose_bay.slab(.018, 'Bay', skip_center=True).both()          # one door, hinged on the right
    for y in (-.242, .242):
        loft(leaf, [[(x, y + a_, near(nose_bay, x, abs(y)) + b_) for a_, b_ in ((-.011, .016), (.011, .016), (.011, .042), (-.011, .042))] for x in ls(4.70, 5.82, 9)], 'Bay')
    for x in (4.75, 5.05, 5.35):
        loft(leaf, [[(x + a_, y, near(nose_bay, x, abs(y)) + b_) for a_, b_ in ((-.011, .014), (.011, .014), (.011, .032), (-.011, .032))] for y in ls(-.22, .22, 7)], 'Bay')
    za, zb = near(nose_bay, 4.57, .27), near(nose_bay, 5.93, .27)
    hinge_open('GearDoor_Nose', (4.57, -.274, za + .002), (1.36, 0, zb - za), leaf, 'gear', 88, (0, -1, -.6))

    # ---------------------------------------------------------------- wings
    tb, G = ('top', 'bot'), .006
    WP = lambda y, x, sd: (x, y, wing_z(x, y, sd))
    wing = Mesh()
    wing.extend(foil_panel(WP, ls(YS - .012, YR, 4), lambda y: XF - .03, lambda y: hte(y) - G, 2, tb, ends=(False, False)))      # strip in front of the flaperon, beside the body
    wing.extend(foil_panel(WP, [YR - .004, 1.53, Y0 - G], wing_le, lambda y: hte(y) - G, 28, tb, le=True, ends=(False, True)))
    wing.extend(foil_panel(WP, ls(Y0 - G, Y1 + G, 16), lambda y: hle(y) + G, lambda y: hte(y) - G, 18, tb, ends=(False, True)))
    wing.extend(foil_panel(WP, ls(Y1 + G, TIP, 7), lambda y: hle(y) + G, wing_te, 20, tb))
    # wingtip rail with its fittings
    rail = [(7.89, .010, .03), (8.02, .040, .055), (8.3, .062, .075), (9.9, .062, .075), (10.35, .055, .065), (10.60, .03, .035)]
    zr = lambda x: lin(x, [7.89, 10.6], [-.175, -.20])
    loft(wing, [[(x, 4.70 + a * w, zr(x) + b * h) for a, b in ((-1, -.55), (-.7, -1), (.55, -1), (.8, -.45), (.8, .45), (.55, 1), (-.7, 1), (-1, .55))] for x, w, h in rail], 'Skin2')
    loft(wing, [[(x, 4.76 + a, zr(x) + b) for a, b in ((-.02, -.024), (.028, -.024), (.028, .024), (-.02, .024))] for x in (7.98, 10.52)], 'MetalDark')
    box(wing, (8.50, 4.635, -.09), (.20, .05, .030), 'NavL', .008)
    for x in (8.45, 9.2, 10.1):
        box(wing, (x, 4.785, zr(x)), (.09, .02, .06), 'Metal', .006)
    for y, a, b in ((3.915, 7.67, 10.26), (2.985, 7.05, 9.64)):         # underwing pylons with launch rails
        x0_, L_ = a + .12, b - a - .35
        loops = []
        for t in ls(0, 1, 13):
            x = x0_ + L_ * t; w = .048 * max(.10, math.sin(math.pi * min(1, t * .97 + .03)) ** .45); zt = wing_z(max(x, wing_le(y) + .02), y, -1) + .012 if x > wing_le(y) - .05 else -.24
            zl = -.385 + .10 * max(0, .16 - t) / .16; zt = min(zt, -.15); loops.append([(x, y - w, zt), (x, y + w, zt), (x, y + w * .8, zl), (x, y - w * .8, zl)])
        loft(wing, loops, 'Skin2')
        loft(wing, [[(x, y + p * k, -.445 + q * k) for p, q in ((-.052, -.03), (-.03, -.062), (.03, -.062), (.052, -.03), (.052, .055), (.03, .066), (-.03, .066), (-.052, .055))] for x, k in ((a, .35), (a + .10, .8), (a + .3, 1), (b - .35, 1), (b, .7))], 'Skin2')
        loft(wing, [[(x, y + p, z) for p, z in ((-.018, -.500), (.018, -.500), (.018, -.522), (-.018, -.522))] for x in (a + .15, b - .12)], 'MetalDark')
        for x in (a + .5, a + 1.3, b - .5):
            box(wing, (x, y, -.445), (.10, .112, .05), 'Metal', .006)
    for y in (1.78, 2.72):                                              # fairings over the flaperon's hinges
        xh = hte(y)
        loft(wing, [[(xh - .42 + .50 * t, y + .030 * k * math.cos(a), wing_z(xh - .42 + .50 * t, y, -1) + .006 - .040 * k * max(0, -math.sin(a))) for a in ls(0, 2 * math.pi, 13)[:-1]] for t, k in ((0, .08), (.3, .7), (.6, 1), (1, .6))], 'Skin2')

    # ---------------------------------------------------------------- fin on its fairing
    fu, FP = ('fin', 'finR'), lambda z, x, sd: (x, sd * fin_t(x, z), z)
    fin = Mesh()
    xs = [8.72, 8.8, 8.9, 9.02, 9.2, 9.4, 9.6, 9.8, 10.05, 10.35, 10.6, 10.85, 11.2, 11.6, 12.0, 12.35, 12.6, 12.8, 12.95, 13.1, 13.31]
    base = lambda x: UPPER.z(x, F.root_w(x)) - .03 if x <= 12.35 else F.root_low(x)
    rows = []
    for x in xs:
        h, w, b = F.root_top(x), F.root_w(x), base(x); h = max(h, b + .035); r = min(.05, w * .5, (h - b) * .5)
        rows.append([(x, 0, h)] + [(x, w - r + r * math.sin(a), h - .006 - r + r * math.cos(a)) for a in ls(0, math.pi / 2, 5)] + [(x, w, h - .006 - r - (h - .006 - r - b) * t) for t in (.35, .7, 1)] + [(x, 0, b)])
    fsk = Wound(); fsk.sheet(rows, 'fin'); half = fsk.rest(); fin.extend(half); fin.extend(side_mesh(half, 1).mirrored())
    fin.uv = ['finR' if q == 'fin' and i >= len(half.f) else q for i, q in enumerate(fin.uv)]
    e = [p for p in rows[-1]]; e = e + [flip(p, -1) for p in e[1:-1][::-1]]; fin.add(e, orient(e, [tuple(range(len(e)))], lambda c: A(1, 0, 0)), 'SkinEdge')
    fin.extend(foil_panel(FP, [F.FIN0, F.RUD0 - G], fin_le, fin_te, 24, fu, le=True))
    fin.extend(foil_panel(FP, ls(F.RUD0 - G, F.RUD1 + G, 16), fin_le, lambda z: FIN_HINGE(z) - G, 20, fu, le=True))
    fin.extend(foil_panel(FP, ls(F.RUD1 + G, F.FIN1, 4), fin_le, fin_te, 24, fu, le=True))
    rud = foil_panel(FP, ls(F.RUD0 + G, F.RUD1 - G, 13), lambda z: FIN_HINGE(z) + G, fin_te, 9, fu, bulge=True)
    # aerial housings: a flat box at the tip, lamps, the parachute housing's end cap
    loft(fin, [[(x, a * w, 3.07 + b * h) for a, b in ((-1, -.6), (-.6, -1), (.6, -1), (1, -.6), (1, .6), (.6, 1), (-.6, 1), (-1, .6))] for x, w, h in ((13.05, .02, .03), (13.25, .055, .075), (13.6, .072, .100), (14.10, .072, .100), (14.20, .060, .085))], 'Skin2')
    lathe(fin, (14.198, 0, 3.10), (1, 0, 0), [(0, .042), (.022, .036), (.036, .018), (.038, 0)], 'NavR', 14)
    lathe(fin, (13.305, 0, .84), (1, 0, 0), [(0, .040), (.018, .036), (.034, .018), (.036, 0)], 'MissileNose', 14)
    for s in (1, -1):
        blob(fin, (10.72, s * .172, .80), (.055, .02, .030), 'Skin2', 12, 6); blob(fin, (10.75, s * .186, .80), (.022, .012, .018), 'NavR' if s > 0 else 'NavG', 8, 5)
    for z in (1.35, 2.05, 2.7):                                         # static discharge wicks
        x = fin_te(z); tube(rud, [(x - .02, 0, z), (x + .11, 0, z + .01)], [.004, .002], 'Rubber', 4)
    build('Fin', fin, 'Airframe', 40)
    a, b = (FIN_HINGE(F.RUD0), 0, F.RUD0), (FIN_HINGE(F.RUD1), 0, F.RUD1)
    node('Rudder_hinge', 'Airframe', a, tuple(np.array(b) - np.array(a)), (-1, 0, 0)); build('Rudder', rud, 'Rudder_hinge', 40)
    RIG['Rudder'] = dict(axis='local X', min_deg=-30, max_deg=30, positive='trailing edge right')

    # ---------------------------------------------------------------- tailplanes, ventral fins, control surfaces
    SP = lambda y, x, sd: (x, y, stab_z(x, y, sd))
    stab = foil_panel(SP, sorted({*ls(YS + .008, 2.5, 11), 2.6, 2.7, 2.78, 2.82, 2.84}), stab_le, stab_te, 24, tb, le=True)
    for y in (1.6, 2.1, 2.45):
        tube(stab, [(13.92, y, stab_z(13.9, y, 0)), (14.05, y, stab_z(13.9, y, 0) - .01)], [.004, .002], 'Rubber', 4)
    vent = Mesh()
    LE_, TE_ = (A(9.813, .3704, -.872), A(.3386, .2130, -.6265)), (A(11.188, .3904, -.853), A(-.015, .1537, -.4740))     # front and rear edge: root, and from there to the tip
    vle, vte = lambda t: LE_[0][0] + LE_[1][0] * t, lambda t: TE_[0][0] + TE_[1][0] * t

    def VP(t, x, sd):
        """A wedge, thickest at the root and sharp along the tip, which slopes up towards the rear."""
        c = (x - vle(t)) / (vte(t) - vle(t)); q = (LE_[0] + LE_[1] * t) * (1 - c) + (TE_[0] + TE_[1] * t) * c
        h = sd * (.0012 + .0225 * (1 - t) * lin(min(1, max(0, c)), [0, .27, .42, .68, .86, 1], [0, .93, 1, 1, .60, 0]))
        return (x, q[1] + .945 * h, q[2] + .325 * h)
    vent.extend(foil_panel(VP, [-.12, .05, .2, .4, .6, .8, 1], vle, vte, 14, (None, None), le=True, mat='Skin2'))
    S0, S1 = (12.86, YS + .008, stab_z(12.86, YS, 0)), (12.86, 2.8, stab_z(12.86, YS, 0) - .18 * (2.8 - YS) - .06)
    for sd in (1, -1):
        T, s = left_right(sd)
        w = Mesh().extend(side_mesh(wing, s)); w.m = [('NavG' if s < 0 else 'NavR') if q == 'NavL' else q for q in w.m]
        build(f'Wing_{T}', w, 'Airframe', 40); build(f'Ventral_{T}', side_mesh(vent, s), 'Airframe', 40)

        def control(name, a, b, mesh, lim, note):
            a, b = flip(a, s), flip(b, s); d = np.array(b, float) - np.array(a, float); d = d if d[1] < 0 else -d      # + rotation = trailing edge down
            node(name + '_hinge', 'Airframe', a, tuple(d), (0, 0, 1)); build(name, side_mesh(mesh, s), name + '_hinge', 40)
            RIG[name] = dict(axis='local X', min_deg=-lim, max_deg=lim, positive=note)
        te, mid = 'trailing edge down', lambda x, y: (x, y, (wing_z(x, y, 1) + wing_z(x, y, -1)) / 2)
        control(f'Flaperon_{T}', mid(hte(1.09), 1.09), mid(hte(Y1), Y1), foil_panel(WP, ls(YS + .012, Y1 - G, 15), lambda y: hte(y) + G, wing_te, 11, tb, bulge=True), 20, te)
        control(f'LEFlap_{T}', mid(hle(Y0), Y0), mid(hle(TIP), TIP), foil_panel(WP, ls(Y0 + G, TIP - G, 18), wing_le, hle, 12, tb, le=True), 25, 'leading edge UP (use negative to droop)')
        control(f'Stabilator_{T}', S0, S1, stab, 25, te)
        m = Mesh(); tube(m, [(S0[0], YS - .1, S0[2]), (S0[0], YS + .03, S0[2])], [.055, .055], 'MetalDark', 12); build(f'StabShaft_{T}', side_mesh(m, s), 'Airframe')

    # ---------------------------------------------------------------- engine: twelve nozzle flaps with seals between them
    eng = Mesh()
    out = [(12.955, .530), (13.08, .505), (13.20, .482), (13.46, .410), (13.64, .355), (13.745, .325)]
    inn_ = [(12.90, .400), (13.12, .395), (13.46, .350), (13.80, .292)]
    lathe(eng, (0, 0, NOZ_Z), (1, 0, 0), [(12.90, .500), (12.985, .546), (13.0, .528), (13.02, .500)], 'MetalDark', 48)
    for k in range(12):
        g0 = 2 * math.pi * k / 12
        P_ = lambda x, r, g: (x, r * math.cos(g0 + g), NOZ_Z + r * math.sin(g0 + g))
        hw = lambda i: .215 + .010 * i
        rows = [[P_(x, r + d, g) for g, d in ((-hw(i), -.012), (-hw(i), .010), (-hw(i) * .55, .016), (0, .017), (hw(i) * .55, .016), (hw(i), .010), (hw(i), -.012))] for i, (x, r) in enumerate(out)]
        v, f = grid(rows); eng.add(v, orient(v, f, lambda c: A(0, c[1], c[2] - NOZ_Z)), 'NozzleOuter')
        rows = [[P_(x, r - .012, g) for g in (.18, math.pi / 12, 2 * math.pi / 12 - .18)] for x, r in out]                # seal between two flaps
        v, f = grid(rows); eng.add(v, orient(v, f, lambda c: A(0, c[1], c[2] - NOZ_Z)), 'MetalDark')
        x_, r_ = out[-1]; q = [P_(x_, r_ + .017, 0), P_(x_, r_ + .010, hw(5)), P_(x_, r_ - .014, hw(5)), P_(x_, r_ - .014, -hw(5)), P_(x_, r_ + .010, -hw(5))]
        eng.add(q, orient(q, [tuple(range(5))], lambda c: A(1, 0, 0)), 'NozzleOuter')
        for i in (1, 3):                                                # stiffening ribs across the flap
            x_, r_ = out[i]; v, f = grid([[P_(x_ + dx, r_ + h, g) for g in ls(-hw(i) * .9, hw(i) * .9, 5)] for dx, h in ((-.012, .014), (-.008, .024), (.008, .023), (.012, .012))]); eng.add(v, orient(v, f, lambda c: A(0, c[1], c[2] - NOZ_Z)), 'NozzleOuter')
        for lo_, hi_, lift, m_ in ((-.24, .24, 0, 'NozzleInner'), (.20, 2 * math.pi / 12 - .20, .010, 'Hot')):
            v, f = grid([[P_(x, r + lift, g) for g in ls(lo_, hi_, 5)] for x, r in inn_]); eng.add(v, orient(v, f, lambda c: A(0, -c[1], NOZ_Z - c[2])), m_)
        rows = [[P_(x, r, g) for g in ls(-.24, .24, 5)] for x, r in ((13.60, .345), (13.79, .306), (13.80, .292))]          # inner flap's outside, showing past the outer one
        v, f = grid(rows); eng.add(v, orient(v, f, lambda c: A(.3, c[1], c[2] - NOZ_Z)), 'NozzleInner')
    lathe(eng, (0, 0, NOZ_Z), (1, 0, 0), [(13.735, .318), (13.70, .300)], 'Hot', 48)
    burner(eng, 12.92, 0, NOZ_Z, .405, 1.15)
    build('Engine', eng, 'Airframe', 40)
    node('Exhaust', 'Airframe', (13.80, 0, NOZ_Z))

    # ---------------------------------------------------------------- canopy and cockpit
    node('canopy', 'Airframe', (4.72, 0, foot(4.70) + .02), (0, -1, 0))
    build('CanopyFrame', frame.slab(.024, 'CockpitDark', skip_center=True).both(), 'canopy')
    build('CanopyGlass', glass.outer('Glass', uv=False).both(), 'CanopyFrame', 180)
    RIG['CanopyFrame'] = dict(axis='local X', open_deg=30)
    ck, rows = Mesh(), []
    low_ = lambda x: lin(x, [2.33, 2.75, 2.86, 5.4], [.17, .14, -.17, -.17])
    for x in ls(2.34, 5.42, 30):
        y, z = CANOPY(x)[-1]; y = max(y - .010, .01)
        rows.append([(x, y, z + .008), (x, y * .92, z - .07), (x, y * .86, min(low_(x), z - .1)), (x, 0, min(low_(x), z - .1))])
    v, f = grid(rows); ck.add(v, orient(v, f, lambda c: A(0, -c[1], .6 if c[2] < low_(c[0]) + .04 else 0)), 'CockpitDark')
    for q, d in ((rows[0], 1), (rows[-1], -1)):
        pts = q + [(q[0][0], 0, q[0][2])]; ck.add(pts, orient(pts, [tuple(range(5))], lambda c: A(d, 0, 0)), 'CockpitDark')
    ck = ck.both()
    cock, pilot = crew(EYE)
    fit = lambda p: (p[0] + max(0, 2.75 - p[0]) * .42, p[1] * lin(p[0], [2.2, 2.9, 3.4], [.62, .82, .92]), p[2])       # the nose is narrow ahead of the instruments
    ck.extend(cock.moved(fit))
    wall_ = [(4.752, y * .985, z - .006) for y, z in CANOPY(4.752)]        # bulkhead behind the seat, which closes the fairing
    wall_ += [(4.752, wall_[-1][1], foot(4.752) - .32), (4.752, 0, foot(4.752) - .32)]; wall_ += [(x, -y, z) for x, y, z in wall_[-2:0:-1]]
    ck.add(wall_, orient(wall_, [tuple(range(len(wall_)))], lambda c: A(-1, 0, 0)), 'CockpitDark')
    build('Cockpit', ck, 'Airframe', 40)
    node('PilotEye', 'Airframe', EYE); build('Pilot', pilot, 'Airframe', 50)

    # ---------------------------------------------------------------- main legs: a shock strut and a lower arm hinged at the belly, folding forward; the wheel turns flat on the way
    R, W = .305, .19
    TOP_, BOT_ = A(8.53, .45, -.58), A(8.52, .140, -.790)                # hinges of strut and arm; the leg turns about the line through them
    HUB, AX = A(8.515, .965, -1.588), A(8.535, 1.185, -1.98 + R)
    axis = (TOP_ - BOT_) / np.linalg.norm(TOP_ - BOT_)
    at = lambda p, q, t: tuple(np.array(p) + (np.array(q) - np.array(p)) * t)
    S1_ = A(8.51, .995, -1.51); L1_ = A(8.52, .915, -1.56)
    mg = Mesh()
    tube(mg, [tuple(TOP_ - (.10, 0, 0)), tuple(TOP_ + (.09, 0, 0))], [.036, .036], 'MetalDark', 12)
    tube(mg, [at(TOP_, S1_, t) for t in (0, .10, .16)], [.050, .066, .066], 'GearWhite', 16)
    tube(mg, [at(TOP_, S1_, t) for t in (.15, .17, .56, .58)], [.072, .076, .076, .070], 'GearWhite', 18)
    tube(mg, [at(TOP_, S1_, t) for t in (.575, .61)], [.082, .082], 'MetalDark', 18)
    tube(mg, [at(TOP_, S1_, t) for t in (.60, .84)], [.050, .050], 'Chrome', 16)
    tube(mg, [at(TOP_, S1_, t) for t in (.82, .86, 1.0)], [.060, .058, .052], 'GearWhite', 14)
    tube(mg, [tuple(BOT_ - (.075, 0, 0)), tuple(BOT_ + (.075, 0, 0))], [.032, .032], 'MetalDark', 12)
    loft(mg, [[(c[0] + a * w, c[1] + b * h * .63, c[2] + b * h * .77) for a, b in ((-1, -.6), (-.7, -1), (.7, -1), (1, -.6), (1, .6), (.7, 1), (-.7, 1), (-1, .6))] for c, w, h in ((at(BOT_, L1_, t), w, h) for t, w, h in ((0, .040, .038), (.12, .052, .046), (.80, .050, .046), (1, .044, .040)))], 'GearWhite')
    for dx in (-.055, .055):                                            # hydraulic lines along the arm
        tube(mg, [at(BOT_ + (dx, .02, .05), L1_ + (dx, .02, .05), t) for t in (.05, .5, .97)], [.009] * 3, 'Rubber', 6)
    for t in (.3, .6, .85):
        c = at(BOT_, L1_, t); box(mg, (c[0], c[1] + .028, c[2] + .036), (.135, .018, .020), 'Metal', .004)
    tube(mg, [at(TOP_, S1_, .14) + A(-.07, 0, .02), at(TOP_, S1_, .5) + A(-.095, .0, 0), at(TOP_, S1_, .98) + A(-.06, .0, 0)], [.010] * 3, 'Rubber', 6)
    box(mg, tuple((S1_ + L1_) / 2 + (0, -.005, -.01)), (.13, .13, .13), 'GearWhite', .02)
    low_leg = Mesh()                                                    # hub, axle and brake turn with the wheel
    tube(low_leg, [tuple(HUB + (0, -.04, .055)), tuple(HUB + (.005, .03, -.01)), tuple(AX - (0, .11, 0))], [.050, .054, .050], 'GearWhite', 14)
    tube(low_leg, [tuple(AX - (0, .16, 0)), tuple(AX + (0, .02, 0))], [.045, .045], 'MetalDark', 14)
    lathe(low_leg, tuple(AX - (0, .125, 0)), (0, 1, 0), [(0, .05), (0, .135), (.045, .135), (.045, .05)], 'MetalDark', 22)
    for k in range(6):
        g = 2 * math.pi * k / 6; c = AX + (.10 * math.cos(g), -.13, .10 * math.sin(g)); tube(low_leg, [tuple(c), tuple(c + (0, .03, 0))], [.018, .018], 'Metal', 8)
    box(low_leg, tuple(AX + (-.12, -.13, .02)), (.10, .05, .16), 'GearWhite', .012)
    mw = Mesh(); wheel(mw, tuple(AX), R, W, .165, 8)
    # how far the leg swings, and how the hub turns so the wheel lies along the belly
    Rot = lambda v_, deg: np.array(Matrix.Rotation(math.radians(deg), 3, Vector(v_)))
    def lay(turn, way):
        Rl = Rot(axis, turn); g_ = Rl @ A(0, 1, 0); flat = A(0, .50, -.86); flat /= np.linalg.norm(flat); flat = flat * way
        tw = np.cross(g_, flat); deg = math.degrees(math.atan2(np.linalg.norm(tw), g_ @ flat)); tw = Rl.T @ (tw / np.linalg.norm(tw))
        return Rl, flat, tw, deg, Rl @ (Rot(tw, deg) @ (AX - HUB) + HUB - BOT_) + BOT_
    turn, way = min(((d, w) for d in range(60, 125) for w in (1, -1)), key=lambda q: abs(lay(*q)[4][2] - WHEEL_Z) + .5 * abs(lay(*q)[4][1] - WHEEL_Y)); Rl, flat, tw, tw_deg, wheel_at = lay(turn, way); stow = Rl @ (HUB - BOT_) + BOT_
    print('main leg turns', turn, 'wheel stowed at', wheel_at.round(3), 'hub turns', round(tw_deg))
    for sd in (1, -1):
        T, s = left_right(sd); n = f'Gear_Main_{T}'; fx = lambda v_: tuple(v_) if s > 0 else (-v_[0], v_[1], -v_[2])
        hinge_open(n, flip(BOT_, s), fx(axis), side_mesh(mg, s), 'gear', abs(turn), tuple(np.array(flip(stow, s)) - np.array(flip(HUB, s)))); track_leg(n)
        node(f'{n}_Lower_hinge', n, flip(HUB, s), fx(tw), (0, 0, 1) if abs(tw[2]) < .9 else (1, 0, 0)); build(f'{n}_Lower', side_mesh(low_leg, s), f'{n}_Lower_hinge')
        M0, Ml = P.NODES[f'{n}_Lower_hinge'], P.NODES[n]                # sign of the turn: whichever lays the wheel flat
        def tilt(d):
            L = Ml @ Matrix.Rotation(math.radians(RIG[n]['stowed_deg']), 4, 'X') @ Ml.inverted() @ M0 @ Matrix.Rotation(math.radians(d), 4, 'X') @ M0.inverted(); return abs((L.to_3x3() @ Vector((1, 0, 0))).dot(Vector((flat[1] * s, flat[0], flat[2]))))
        d_ = max((tw_deg, -tw_deg), key=tilt)
        RIG[f'{n}_Lower'] = dict(axis='local X', stowed_deg=d_, track=[d_ * (1 - e) for e in P.EASE])
        node(f'Wheel_Main_{T}_axle', f'{n}_Lower', flip(AX, s), (0, -1, 0)); build(f'Wheel_Main_{T}', side_mesh(mw, s), f'Wheel_Main_{T}_axle')
        folding_brace(n, flip((7.72, .15, -.80), s), flip((8.44, .72, -1.33), s), BRACE_BEND(s), .030)

    # ---------------------------------------------------------------- nose leg: folds aft, its fork turning so the wheel lies flat under the intake
    r, w_ = .215, .135
    NP, NK, NA = A(4.93, 0, -.875), A(4.735, 0, -1.455), A(4.645, 0, -1.98 + r)
    d = (NK - NP) / np.linalg.norm(NK - NP); N = lambda t, dx=0, dy=0: tuple(NP + (NK - NP) * t + (dx, dy, 0))
    ng = Mesh()
    tube(ng, [tuple(NP + (0, -.21, 0)), tuple(NP + (0, .21, 0))], [.030, .030], 'GearWhite', 12)
    tube(ng, [N(0), N(.12), N(.50)], [.046, .056, .054], 'GearWhite', 16); tube(ng, [N(.48), N(.54)], [.066, .066], 'MetalDark', 16)
    tube(ng, [N(.53), N(.80)], [.046, .046], 'GearWhite', 16); tube(ng, [N(.78), N(.84)], [.058, .058], 'MetalDark', 16); tube(ng, [N(.83), N(.99)], [.034, .034], 'Chrome', 14)
    for sg in (1, -1):
        tube(ng, [N(.55), N(.03, 0, sg * .19)], [.018, .020], 'GearWhite', 10)
        p = np.array(N(.44, -.075, sg * .088)); tube(ng, [tuple(p + (.06, 0, 0)), tuple(p)], [.036, .046], 'MetalDark', 14, (True, False)); lathe(ng, tuple(p + (-.002, 0, 0)), (-1, 0, 0), [(-.014, .043), (.004, .028), (.008, 0)], 'LandingLight', 14)
        tube(ng, [N(.44), tuple(p + (.03, 0, 0))], [.016, .016], 'GearWhite', 8)
    tube(ng, [N(.08, .05, .02), N(.5, .065, .015), N(.95, .05, .0)], [.008] * 3, 'Rubber', 6)
    arm = Mesh()
    K = lambda t, dy=0, dx=0: tuple(NK + (NA - NK) * t + (dx, dy, 0))
    ya = -(w_ / 2 + .036)
    tube(arm, [K(-.02), K(.10)], [.050, .048], 'GearWhite', 14)
    tube(arm, [K(.05), K(.12, ya * .55, -.01), K(.26, ya, -.01), K(.60, ya), K(1, ya)], [.040, .040, .034, .030, .036], 'GearWhite', 12)      # one arm, right of the wheel
    tube(arm, [K(1, ya - .03), K(1, w_ / 2 + .012)], [.030, .024], 'MetalDark', 12)
    for y in (-.03, .03):
        tube(arm, [K(.02, y, .02), K(.10, y, .11), K(.10, y, .12)], [.012, .014, .012], 'GearWhite', 8)
        tube(ng, [N(.82, .03, y), tuple(np.array(K(.10, y, .125)))], [.012, .013], 'GearWhite', 8)
    tube(arm, [K(.10, -.045, .122), K(.10, .045, .122)], [.015, .015], 'MetalDark', 8)
    nw = Mesh(); wheel(nw, tuple(NA), r, w_, .105, 6)
    tail_ = math.degrees(math.atan2(NP[0] - NA[0], NP[2] - NA[2])); LN = math.dist(NP, NA)
    hinge_open('Gear_Nose', tuple(NP), (0, -1, 0), ng, 'gear', 90 + tail_ + math.degrees(math.asin((NOSE_Z - NP[2]) / LN)), (1, 0, .3)); track_leg('Gear_Nose')
    node('Gear_Nose_Arm_hinge', 'Gear_Nose', tuple(NK), tuple(d), (0, 1, 0)); build('Gear_Nose_Arm', arm, 'Gear_Nose_Arm_hinge')
    RIG['Gear_Nose_Arm'] = dict(axis='local X', stowed_deg=90, track=[90 * (1 - min(1, max(0, (k / P.STEPS - .15) / .6))) for k in range(P.STEPS + 1)])
    node('Wheel_Nose_axle', 'Gear_Nose_Arm', tuple(NA), (0, -1, 0)); build('Wheel_Nose', nw, 'Wheel_Nose_axle')
    piston('Gear_Nose', (5.97, .195, -.795), N(.42, .02, .045), .022, reach=(.80, .90))

    # ---------------------------------------------------------------- missiles: AMRAAMs on the tips, Sidewinders under the wings
    amraam = missile(3.66, .089, .50, (1.95, .30, .06, .145, .24), (3.36, .20, .13, .145, .09), 'MissileBody', 'MissileNose', None)
    winder = missile(3.02, .0635, .12, (.98, .22, .10, .055, .10), (2.70, .22, .16, .085, .08), 'MissileBody', 'MissileNose', 'Glass9')
    rack = Mesh()
    for s in (1, -1):
        for body, at_ in STORES:
            rack.extend((amraam if body == 'A' else winder).moved(lambda p: (p[0] + at_[0], p[1] + at_[1] * s, p[2] + at_[2])))
    build('Missiles', rack, 'Airframe')

    # ---------------------------------------------------------------- fittings
    ft = Mesh()
    lathe(ft, (.10, 0, -.208), (-1, 0, 0), [(0, .03), (.075, .044), (.095, .040), (.13, .032), (.22, .026), (.40, .019), (.62, .013), (.75, .006), (.75, 0)], 'MetalDark', 14)      # probe
    for s in (1, -1):
        y = SHELF.y(2.02, -.17); tube(ft, [(2.10, s * (y - .03), -.17), (2.04, s * (y + .05), -.185)], [.022, .012], 'MetalDark', 8); tube(ft, [(2.05, s * (y + .05), -.185), (1.88, s * (y + .05), -.185)], [.013, .005], 'Metal', 8)
        for x, z in ((1.62, .02), (2.0, .12)):                          # air data vanes
            y = UPPER.y(x, z); tube(ft, [(x, s * (y - .01), z), (x, s * (y + .05), z)], [.016, .010], 'MetalDark', 8)
        blob(ft, (2.12, s * UPPER.y(2.12, .22), .22), (.075, .034, .030), 'Skin2', 14, 7); blob(ft, (2.05, s * (UPPER.y(2.12, .22) + .006), .22), (.016, .020, .018), 'Visor', 8, 5)      # warning receivers
        x, y = 4.16, .80; blob(ft, (4.42, s * .795, -.50), (.17, .030, .032), 'Skin2', 16, 8); blob(ft, (4.27, s * .80, -.50), (.030, .022, .022), 'NavR' if s > 0 else 'NavG', 10, 6)      # lamps on the intake
        for x, y in ((8.9, .62), (9.3, .58), (11.4, .50)):              # drains and lift points
            z = TRUNK.z(x, y); tube(ft, [(x, s * y, z + .01), (x + .02, s * (y + .004), z - .035)], [.010, .008], 'MetalDark', 6)
        box(ft, (11.6, s * (YS + .012), -.12), (.5, .03, .04), 'Skin2', .010)
    def blade(x, y, z0, up, c, h, sw):
        pts = [(x + a, y + q, z0 + up * k) for q in (.007, -.007) for a, k in ((0, 0), (sw, h), (sw + c * .55, h), (c, 0))]
        ft.add(pts, orient(pts, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)], (x + c / 2, y, z0 + up * h / 2)), 'Skin2')
    blade(6.52, 0, UPPER(6.52)[0][1] - .015, 1, .22, .16, .10); blade(8.36, 0, UPPER(8.5)[0][1] - .015, 1, .17, .12, .08)
    blade(6.35, 0, TRUNK(6.35)[-1][1] + .015, -1, .24, .12, .08); blade(2.86, .16, SHELF.z(2.86, .16) + .012, -1, .10, .10, .03); blade(2.86, -.16, SHELF.z(2.86, .16) + .012, -1, .10, .10, .03)
    for i, dy in enumerate((-.075, -.025, .025, .075)):                 # interrogator aerials ahead of the windscreen
        z = UPPER.z(2.16, abs(dy)); tube(ft, [(2.16, dy, z - .01), (2.17, dy, z + .115)], [.006, .004], 'MetalDark', 5)
    blob(ft, (7.62, 0, UPPER(7.62)[0][1]), (.055, .028, .034), 'NavR', 8, 5)
    # refuelling receptacle on the spine
    z = UPPER(8.05)[0][1]; box(ft, (8.05, 0, z + .001), (.42, .16, .006), 'MetalDark', .002); box(ft, (8.13, 0, z + .005), (.16, .10, .006), 'Metal', .002)
    for x in (7.86, 8.25):
        box(ft, (x, 0, UPPER(x)[0][1] + .001), (.03, .20, .010), 'Skin2', .003)
    # gun: bulge on the left shoulder with the muzzles in its trough
    loft(ft, [[(x, GUN[1] + .055 * lin(x, [4.45, 5.6], [.2, .9]) + b * w, GUN[2] + .045 + c * h) for b, c in ((math.cos(g), math.sin(g)) for g in ls(0, 2 * math.pi, 17)[:-1])] for x, w, h in ((4.98, .085, .085), (5.02, .098, .095), (5.15, .10, .095), (5.35, .085, .080), (5.55, .055, .052), (5.72, .015, .015))], 'Skin2')
    lathe(ft, (4.972, GUN[1] + .07, GUN[2] + .045), (-1, 0, 0), [(0, .083), (.004, .070), (-.03, .062), (-.03, 0)], 'Hot', 18)
    for k in range(6):
        g = 2 * math.pi * k / 6; c = (0, GUN[1] + .07 + .030 * math.cos(g), GUN[2] + .045 + .030 * math.sin(g)); lathe(ft, (4.90, c[1], c[2]), (1, 0, 0), [(.03, .005), (0, .006), (0, .012), (.12, .012)], 'MetalDark', 8)
    yg = UPPER.y(4.72, .10); loft(ft, [[(x, UPPER.y(x, .11 + b * .055) + a, .11 + b * .055) for a, b in ((-.02, -1), (.004, -.7), (.005, 0), (.004, .7), (-.02, 1))] for x in (4.42, 4.70, 4.97)], 'Hot')      # scorched trough ahead of it
    # arrestor hook under the tail
    zk = lambda x: TRUNK.z(x, .0) if x < TAIL else TAIL_Z - tail_r(x)
    tube(ft, [(10.55, 0, zk(10.55) - .015), (12.3, 0, zk(12.3) - .035), (12.62, 0, zk(12.62) - .045)], [.028, .026, .024], 'Metal', 10)
    box(ft, (12.70, 0, zk(12.7) - .055), (.17, .075, .05), 'MetalDark', .018); box(ft, (10.5, 0, zk(10.5) - .012), (.22, .12, .05), 'Skin2', .015)
    build('Fittings', ft, 'Airframe')

    # ---------------------------------------------------------------- markings
    D = Decals()
    STAR, CODE, SERIAL, BADGE = (0, 0, .5, .25), (.5, 0, 1, .25), (0, .25, .5, .375), (.5, .25, .75, .5)
    NOSTEP, DANGER, RESCUE, BAND = (0, .375, .25, .4375), (.25, .375, .5, .5), (0, .4375, .25, .5), (.75, .25, 1, .375)
    D.put(lambda u, v: (9.05 - v, 3.10 - u, wing_z(9.05 - v, 3.10 - u, 1)), -.46, .46, -.23, .23, STAR, (0, 0, 1), 12, 8)
    D.put(lambda u, v: (8.95 - v, -2.30 + u, wing_z(8.95 - v, 2.30 - u, -1)), -.42, .42, -.21, .21, STAR, (0, 0, -1), 12, 8)
    lowside = lambda x, z, s: (x, s * TRUNK.y(x, z), z)
    upside = lambda x, z, s: (x, s * UPPER.y(x, z), z)
    for s in (1, -1):
        d = 1 if s > 0 else -1                             # text reads aft on the left side and forward on the right
        D.put(lambda u, v: lowside(5.62 + d * u, -.66 + v, s), -.32, .32, -.16, .16, STAR, (0, s, 0), 8, 6)
        D.put(lambda u, v: upside(3.45 + d * u, .30 + v, s), -.22, .22, -.05, .05, RESCUE, (0, s, .3), 6, 2)
        D.put(lambda u, v: lowside(4.62 + d * u, -.70 + v, s), -.13, .13, -.10, .14, DANGER, (0, s, 0), 4, 3)
        on = lambda x, z: (x, s * fin_t(x, z), z)
        D.put(lambda u, v: on(12.36 + d * u, 1.98 + v), -.40, .40, -.21, .21, CODE, (0, s, 0), 8, 4)
        D.put(lambda u, v: on(11.98 + d * u, 1.50 + v), -.44, .44, -.085, .085, SERIAL, (0, s, 0), 8, 2)
        D.put(lambda u, v: on(13.10 + d * u, 2.72 + v), -.40, .40, -.055, .055, BAND, (0, s, 0), 8, 2)
        for y in (2.0, 3.1):
            D.put(lambda u, v: (hte(y) + .16 - v, (y - u * d) * s, wing_z(hte(y) + .16 - v, y - u * d, 1)), -.18, .18, -.045, .045, NOSTEP, (0, 0, 1), 3, 1)
    D.put(lambda u, v: lowside(6.45 + u, -.64 + v, 1), -.13, .13, -.13, .13, BADGE, (0, 1, 0), 4, 4)
    build('Decals', D.m, 'Airframe', 60)
    L = Decals()
    for s in (1, -1):
        L.put(lambda u, v: upside(1.62 + u, .05 + v, s), 0, .45, 0, .055, (0, 0, 1, 1), (0, s, 0), 4, 1)
        L.put(lambda u, v: (11.55 + u * .9 + v * 1.1, s * fin_t(11.55 + u + v * 1.1, 1.22 + v), 1.22 + v), 0, .05, 0, .16, (0, 0, 1, 1), (0, s, 0), 1, 3)
        L.put(lambda u, v: (9.55 + u, s * (4.12 + v), wing_z(9.55 + u, 4.12 + v, 1)), 0, .05, 0, .36, (0, 0, 1, 1), (0, 0, 1), 1, 4)
    L.m.m = ['FormationLight'] * len(L.m.m); L.m.uv = [None] * len(L.m.uv)
    build('FormationLights', L.m, 'Airframe', 60)
    P.save(sys.argv[1], 'rig_f16.json')


WHEEL_Y, WHEEL_Z, NOSE_Z = .38, -.602, -.895                             # where the wheels are stowed
DOOR_WIDE = 124
BRACE_BEND = lambda s: (.91, .24 * s, .342)
STORES = (('A', (7.35, 4.88, -.19)), ('W', (7.25, 2.985, -.590)), ('W', (7.87, 3.915, -.590)))      # nose of each missile

if __name__ == '__main__':
    main()
