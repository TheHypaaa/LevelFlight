"""Builds the F-15C in Blender's Python module. Usage: python f15.py out.blend

The outer shape is in f15shape.py. It and the landing gear follow measurements of a reference model that is not in the repository."""
import math
import sys
import bpy
import numpy as np
from hull import Atlas, use

ATLAS = Atlas(19.75, 6.60, (14.90, .20, 6.55), 1.76, right=False)
CG = 10.5
kit = use(ATLAS, CG)
import f15shape as F      # noqa: E402
from rings import soften, split, stations      # noqa: E402
from shape_tools import lin      # noqa: E402
from f15shape import (AIL0, AIL1, BOOM, CANOPY, COWL, FIN_HINGE, FLAP, FLAP0, FRONT, LOWER, NOZ_X, NOZ_Y, NOZ_Z, REAR, RUD0, RUD1, SNAG, SY1, TIP, TOP, UNDER, UPPER,      # noqa: E402,F401
                      WX0, WX1, YR, box_in, box_out, box_top, edge, field, fin_le, fin_t, fin_te, fin_y, hle, hte, lip_x, outline, stab_le, stab_te, stab_z, top_row, under_row, wing_le,
                      wing_te, wing_z)

# ================================================================= outlines of what is cut from the skin
foot = lambda x: float(CANOPY(x)[-1][1])                               # height at which the canopy meets the body
CAN0, CAN1 = 4.23, 7.22                                                # the part that opens
SCREEN = [(x, foot(x) + lin(x, [3.32, 3.6, 4.15], [.02, .040, .045])) for x in (3.335, 3.42, 3.6, 3.8, 4.0, 4.165)] + [(4.135, 1.3), (4.08, 2), (3.30, 2), (3.30, 1.15)]
GLASS = [(x, foot(x) + .045) for x in (4.305, 4.6, 5.0, 5.4, 5.8, 6.15)] + [(6.42, foot(6.42) + .075), (6.50, foot(6.5) + .15), (6.40, 1.52), (6.30, 2), (4.22, 2), (4.275, 1.3)]
SILL = [(x, foot(x) + .012) for x in (3.25, 3.4, 3.6, 4.0, 4.5, 5.0, 5.5, 6.0, 6.6)]      # lower edge of the glass and its frame, for the cockpit seen from inside
NOSE_SPLIT, NY = 5.62, .18
NOSE_FRONT = [(4.37, -.02), (4.37, .13), (4.42, NY), (NOSE_SPLIT, NY), (NOSE_SPLIT, -.02)]
NOSE_AFT = [(NOSE_SPLIT, -.02), (NOSE_SPLIT, NY), (6.57, NY), (6.57, -.02)]
NOSE_DOOR = NOSE_FRONT[:4] + NOSE_AFT[2:]
MX, MY0, MY1, MY2 = (10.07, 11.24, 12.01), .34, .72, 1.335              # main bay: front, joint of its two doors, rear; inner edges, outer edge
MAIN_FRONT, MAIN_AFT = [(MX[0], MY0), (MX[1], MY0), (MX[1], MY2), (MX[0], MY2)], [(MX[1], MY1), (MX[2], MY1), (MX[2], MY2), (MX[1], MY2)]
EYE = (4.72, 0, 1.33)
PY, RAIL = 2.945, .285                                                   # wing pylon and its launch rails
STORES = [('A', (6.35, 1.17, -.735)), ('A', (12.45, 1.07, -.875)), ('S', (8.98, PY - RAIL - .135, .015)), ('S', (8.98, PY + RAIL + .135, .015))]
zr = lambda x: lin(x, [9.2, 11.7], [.035, -.005])                       # height of the rails


def main():
    import parts as P
    from parts import (Decals, Mesh, RIG, Wound, blob, box, build, burner, crew, flip, foil_panel, folding_brace, grid, hinge_open, lathe,
                       lathe_loops, left_right, loft, ls, missile, node, orient, petals, side_mesh, track_leg, tube, wheel)
    from mathutils import Matrix
    bpy.ops.wm.read_factory_settings(use_empty=True)
    node('F15'); node('Airframe', 'F15'); node('gear', 'Airframe')
    A = lambda *v: np.array(v, float)

    # ---------------------------------------------------------------- body: sheets that share their edges, softened where they join smoothly
    XF = sorted(stations(UPPER, lambda x: .07 if x < .6 else .13) + [(CAN0, -1), (CAN1, -1)])
    XF = [q for i, q in enumerate(XF) if not (i and abs(q[0] - XF[i - 1][0]) < 1e-6)]
    XR = [x for x, _ in stations(TOP, lambda x: .19)]
    XR = sorted(set(XR) | {9.43, 9.5, WX1, 13.0})
    XR = [x for i, x in enumerate(XR) if not (i and x - XR[i - 1] < .012)]
    pick = lambda T, k: [T.row(x, k) for x, _ in XF if T.x0 - 1e-6 <= x <= T.x1 + 1e-6]
    half = lambda x: float(UPPER(x)[:, 0].max())

    def front(c):
        x, y, z = c
        if x < 3.2:
            return 'top' if y < .62 * half(x) else 'side'
        return 'top' if x > 6.6 and y < .36 else 'side'
    # where the intake's outer side takes the same place on the sheet, the body beside it is plain
    beside = lambda c: 'Skin2' if c[0] > lip_x(c[2]) - .03 and -.46 < c[2] < box_top(c[0]) + .02 and c[1] > .45 else 'Skin'
    under = lambda c: 'bot' if c[1] < .62 * half(c[0]) else 'side'
    ZD, YE = (lambda x: lin(x, [7.7, 8.4, 9.8, 11.5, 13.2, 14.6, 16.8], [.25, .16, .05, -.03, -.125, -.17, -.225])), (lambda x: lin(x, [7.7, 9.4, 11.5, 13.2, 14.6, 15.4, 16.4, 16.8], [1.40, 1.385, 1.33, 1.30, 1.21, 1.09, 1.0, .96]))
    rear = lambda c: 'side' if c[1] > YE(c[0]) and c[2] < ZD(c[0]) + .005 else 'bot'
    skU, skC, skL, skT, skB, skI = (Wound() for _ in range(6))
    skU.sheet(pick(UPPER, 2), front, beside)
    skC.sheet(pick(CANOPY, 2), front)
    skL.sheet(pick(LOWER, 2), under, beside)
    skT.sheet([top_row(x) for x in XR], lambda c: 'side' if c[0] < 9 and .34 < c[1] < .56 and c[2] > .78 else 'top')
    skB.sheet([under_row(x) for x in XR], rear)
    # side of the body between the wing and the shelf under it, then of the boom
    ab = [x for x in XR if 13.0 - 1e-6 <= x]
    skB.sheet([[p, tuple((np.array(p) + q) / 2), q] for x in ab for p, q in ([((x, YR, wing_z(x, YR, -1)), under_row(x)[0])] if x <= WX1 + 1e-6 else []) + ([(top_row(x)[-1], under_row(x)[0])] if x >= WX1 - 1e-6 else [])], 'side')

    # intake: four walls whose front edge is raked, from the thin roof back to the floor
    t0, u0 = TOP.row(FRONT, 2), UNDER.row(FRONT, 2)
    ring = [(p, 'top') for p in t0[28:39]] + [((FRONT, 1.497, z), 'out') for z in (.70, .60, .50, .40, .32)] + [(p, 'out') for p in u0[14:23]] + [(p, 'low') for p in u0[23:33]] + [(p, 'in') for p in u0[33:38]] + [((FRONT, .677, z), 'in') for z in (-.12, 0, .15, .3, .45, .58, .68)]
    n_ = len(ring)
    start = lambda p, w: 5.50 if w == 'top' else max(5.50, lip_x(min(p[2], .705)) + .055)

    def shell(p, w, x):
        """Point of the outer wall at station x that ends at p."""
        k = (x - 5.5) / (FRONT - 5.5); o = p[1] - .677 if w == 'top' else 0
        y = box_in(x) + o / .82 * (box_out(x) - box_in(x)) if w == 'top' else p[1] + (box_out(x) - 1.497) if p[1] > 1.087 else p[1] + (box_in(x) - .677)
        return (x, y, box_top(x) if w == 'top' else p[2] if p[2] < .6 else p[2] + (box_top(x) - .763) * min(1, (p[2] - .6) / .1)) if k < 1 else p
    rows = [[shell(p, w, start(p, w) + (FRONT - start(p, w)) * t) for p, w in ring] for t in ls(0, 1, 15)]
    imode = lambda c: 'top' if c[2] > box_top(c[0]) - .012 else 'bot' if c[2] < -.44 or c[1] < .9 else 'side'
    skI.sheet([r + r[:1] for r in rows], imode, lambda c: 'Skin2' if c[1] < .72 else 'Skin')
    # bulge outside it, growing back into the wing root
    pod = t0[38:51] + u0[1:15]
    skI.sheet([[(x, 1.4925 + .0045 * (x == FRONT) + (p[1] - 1.497) * F.bulge_w(x), .47 + (p[2] - .47) * F.bulge_h(x)) if x < FRONT else p for p in pod] for x in (6.77, 6.785, 6.81, 6.85, 6.92, 7.0, 7.1, 7.2, 7.32, 7.45, 7.58, FRONT)], lambda c: 'top' if c[2] > .47 else 'bot')
    soften([skU, skC, skL, skT, skB, skI])
    for sk in (skU, skL):                                 # a straight edge for that plain strip, along the raked lip
        split(sk, (5.77, 0, .56), (.4925, 0, 1), lambda c: 5.4 < c[0] < 7.7 and c[1] > .45)
        for q in sk.bm.faces:
            c = q.calc_center_median()
            if 5.4 < c[0] < 7.7 and c[1] > .45:
                q[sk.ml] = sk._idx(sk.mats, beside(c))

    hull = Mesh()
    in_can = lambda c, n: CAN0 < c[0] < CAN1
    for x in (CAN0, CAN1):
        split(skC, (x, 0, 0), (1, 0, 0), lambda c: abs(c[0] - x) < .25)
    screen = skC.cut(SCREEN, 'xz', lambda c, n: c[0] < CAN0)
    sframe = skC.cut([(3.0, -1), (CAN0, -1), (CAN0, 3), (3.0, 3)], 'xz')
    glass = skC.cut(GLASS, 'xz', in_can)
    frame = skC.cut([(CAN0, -1), (CAN1, -1), (CAN1, 3), (CAN0, 3)], 'xz')
    down = lambda c, n: n.z < -.05 and c.z < -.3
    nose_front, nose_aft = skL.cut(NOSE_FRONT, 'xy', down), skL.cut(NOSE_AFT, 'xy', down)
    main_front, main_aft = skB.cut(MAIN_FRONT, 'xy', down), skB.cut(MAIN_AFT, 'xy', down)
    for s in (skU, skC, skL, skT, skB, skI):
        hull.extend(s.rest())

    # wheel bays: each is one room behind two doors
    ROOF_N, ROOF_M = .285, -.02

    def bay(panels, joint, roof, out):
        for pan in panels:
            to = lambda p: (p[0], out(p[1]), roof)
            for a, b in pan.rim():
                p, q = pan.v[a], pan.v[b]
                if not joint(p, q):
                    hull.add([p, q, to(q), to(p)], [(0, 1, 2, 3)], 'Bay')
            hull.add([to(p) for p in pan.v], list(pan.f), 'Bay')
    bay((nose_front, nose_aft), lambda p, q: abs(p[0] - NOSE_SPLIT) < 1e-4 and abs(q[0] - NOSE_SPLIT) < 1e-4, ROOF_N, lambda y: y * 1.12)
    bay((main_front, main_aft), lambda p, q: abs(p[0] - MX[1]) < 1e-4 and abs(q[0] - MX[1]) < 1e-4 and min(p[1], q[1]) > MY1 - 1e-4, ROOF_M, lambda y: y)
    det = Mesh()
    for x in (10.30, 10.54, 10.77, 11.0, 11.5, 11.98):                  # frames, pipes and boxes
        a, b = (MY0, MY2) if x < MX[1] else (MY1, MY2)
        box(det, (x, (a + b) / 2, ROOF_M - .012), (.035, b - a, .024), 'Bay')
        for y, d in ((a, 1), (b, -1)):
            box(det, (x, y + d * .012, -.27), (.035, .024, .46), 'Bay')
    for y, r, m in ((.42, .014, 'Chrome'), (.455, .009, 'Rubber'), (.49, .014, 'Chrome'), (1.27, .012, 'Rubber')):
        tube(det, [(10.10, y, ROOF_M - .040), (11.20 if y < 1 else 11.95, y, ROOF_M - .040)], [r, r], m, 6)
    box(det, (11.10, .47, -.13), (.20, .16, .14), 'Metal', .012); lathe(det, (11.55, .80, -.12), (1, 0, 0), [(0, 0), (0, .04), (.02, .055), (.30, .055), (.32, .04), (.32, 0)], 'MetalDark', 16)
    for x in ls(4.55, 6.45, 9):
        box(det, (x, .10, ROOF_N - .008), (.03, .20, .016), 'Bay')
        box(det, (x, .192, -.08), (.03, .014, .60), 'Bay')
    for y, r, m in ((.165, .007, 'Rubber'), (.145, .009, 'Chrome')):
        tube(det, [(5.40, y, ROOF_N - .026), (6.55, y, ROOF_N - .026)], [r, r], m, 6)
    hull.extend(det)

    # lip and duct: the roof inside is a ramp, and behind it the duct runs round to the engine face
    def inner(p, w, x):
        y, z = 1.087 + (p[1] - 1.087) * .78, .13 + (p[2] - .13) * .864; r = F.ramp_z(x)
        return (x, y, r if w == 'top' else min(z, r))
    lip_in = [(5.515 if w == 'top' else max(5.515, lip_x(min(inner(p, w, 5.6)[2], .69)))) for p, w in ring]
    first = [inner(p, w, x) for (p, w), x in zip(ring, lip_in)]
    outer = rows[0]; mid = []
    for a, b in zip(outer, first):
        mid.append([tuple(np.array(a) * (1 - t) + np.array(b) * t - A(.022 * math.sin(math.pi * t), 0, 0)) for t in (.25, .5, .75)])
    v, f = grid([outer] + [[m[k] for m in mid] for k in range(3)] + [first], close=True); hull.add(v, orient(v, f, lambda c: A(-1, 0, -.4)), 'SkinEdge')
    duct = [first]
    for t in ls(0, 1, 9)[1:]:
        duct.append([inner(p, w, a + (FRONT - a) * t) for (p, w), a in zip(ring, lip_in)])
    for x, k in ((8.0, .15), (8.35, .5), (8.75, .85), (9.15, 1)):
        r_ = []
        for p, w in ring:
            q = inner(p, w, x); g = math.atan2(q[2] + .08, q[1] - 1.06); r_.append((x, q[1] + (1.04 + .41 * math.cos(g) - q[1]) * k, q[2] + (-.04 + .41 * math.sin(g) - q[2]) * k))
        duct.append(r_)
    v, f = grid(duct, close=True); hull.add(v, orient(v, f, lambda c: A(0, 1.087 - c[1], lin(c[0], [5.5, 6.5, 7.7, 9.2], [.0, .0, -.08, -.04]) - c[2])), 'Duct')
    e = duct[-1]; hull.add(e, orient(e, [tuple(range(len(e)))], lambda c: A(-1, 0, 0)), 'Hot')
    lathe(hull, (9.13, 1.04, -.04), (-1, 0, 0), [(0, .12), (.08, .11), (.17, .06), (.20, 0)], 'MetalDark', 18)
    for k in range(20):                                                 # engine face
        g = 2 * math.pi * k / 20; R_ = lambda r, h, x: (x, 1.04 + r * math.cos(h), -.04 + r * math.sin(h))
        q = [R_(.10, g, 9.12), R_(.40, g, 9.13), R_(.40, g + .20, 9.10), R_(.10, g + .24, 9.10)]; hull.add(q, orient(q, [(0, 1, 2, 3)], lambda c: A(-1, 0, 0)), 'MetalDark')
    # the strip that joins body and intake
    xs = [6.70, 6.8, 6.95, 7.1, 7.3, 7.5, FRONT]
    for z_, T, d in ((F.gap_hi, UPPER, 1), (F.gap_lo, LOWER, -1)):
        yb = lambda x, z: (UPPER if z > .36 or x < 6.71 and T is UPPER else LOWER).y(x, z) - .012
        v, f = grid([[(x, yb(x, z_(x)), z_(x)), (x, .69, z_(x))] for x in xs]); hull.add(v, orient(v, f, lambda c: A(-.5, 0, d)), 'Skin2')

    # ---------------------------------------------------------------- behind the body: cowls round the nozzles, booms, and the wall between them
    up, low = top_row(REAR), under_row(REAR); a, b = up[20:39], low[14:45]
    link = lambda p, q, bend, n: [tuple(np.array(p) * (1 - t) + np.array(q) * t + A(0, bend * math.sin(math.pi * t), 0)) for t in ls(0, 1, n)[1:-1]]
    r0 = a + link(a[-1], b[0], .0, 5) + b + link(b[-1], a[0], -.03, 7)
    ang = [math.atan2(p[2] - .038, p[1] - .682) for p in r0]
    sk = Wound(); sk.sheet([q + q[:1] for q in [r0] + [[(x, y + r * math.cos(g), z + r * math.sin(g)) for g in ang] for x, y, z, r in COWL]], lambda c: 'top' if c[2] > .06 else 'bot')
    hull.extend(sk.rest())
    x, y, z, r = COWL[-1]
    lathe(hull, (0, y, z), (1, 0, 0), [(x, r), (x + .006, r - .012), (x - .004, r - .030), (x - .25, r - .05)], 'Hot', 48)
    q = [(REAR, 0, up[0][2])] + up[1:21] + low[44:][:-1] + [(REAR, 0, low[-1][2])]; hull.add(q, orient(q, [tuple(range(len(q)))], lambda c: A(1, 0, 0)), 'SkinEdge')
    boom = Mesh()
    loft(boom, [BOOM.row(x, 1) for x in (16.80, 16.90, 17.0, 17.10, 17.3, 17.5, 17.7, 17.9, 18.1, 18.3, 18.45, 18.6, 18.72, 18.85)] + [[(18.90, 1.722 + (p[1] - 1.722) * .5, .02 + (p[2] - .02) * .5) for p in BOOM.row(18.85)]], 'Skin', uv='top')
    # the fin's foot rises out of the boom
    deck = lambda x: TOP.z(x, 1.60) - .012
    rows = []
    for x in (15.25, 15.6, 16.0, 16.4, 16.8):
        k = ((x - 15.25) / 1.55) ** 1.3; h = deck(x) + .008 + .158 * k; e = lin(x, [15.25, 16.8], [2.0, 1.835])
        rows.append([(x, lin(x, [15.25, 16.8], [1.72, 1.50]), deck(x)), (x, lin(x, [15.25, 16.8], [1.76, 1.645]), h), (x, lin(x, [15.25, 16.8], [1.86, 1.815]), h), (x, min(e, 1.835 + .10 * (1 - k)), deck(x))])
    v, f = grid(rows); boom.add(v, orient(v, f, lambda c: A(0, (c[1] - 1.74) * 2, 1)), 'Skin', 'top')
    boom.uv = [('top' if P_[0] < 16.79 else 'side' if P_[1] > lin(P_[0], [16.8, 17.5, 19], [1.822, 1.755, 1.735]) and P_[2] > -.15 else 'bot' if P_[2] < -.06 else 'top') if u else u for u, P_ in ((u, np.mean([boom.v[i] for i in q], axis=0)) for u, q in zip(boom.uv, boom.f))]
    hull.extend(boom)
    whole = hull.both()
    loft(whole, [[(x, w * math.cos(g), zc + h * math.sin(g)) for g in ls(0, 2 * math.pi, 17)[:-1]] for x, w, h, zc in ((15.4, .02, .02, -.41), (15.9, .07, .07, -.36), (16.8, .075, .08, -.22), (17.15, .06, .06, -.16), (17.38, .02, .02, -.13))], 'Skin2')      # fairing of the tail hook between the engines
    build('Hull', whole, 'Airframe', 40)

    # ---------------------------------------------------------------- doors
    near = lambda pan, x, y: min(pan.v, key=lambda p: math.dist(p[:2], (x, y)))[2]

    def ribs(leaf, pan, xs, y0, y1):
        for x in xs:
            loft(leaf, [[(x + a, y, near(pan, x, abs(y)) + b) for a, b in ((-.018, .016), (.018, .016), (.010, .034), (-.010, .034))] for y in ls(y0, y1, 6)], 'Bay')
    for sd in (1, -1):
        T, s = left_right(sd)
        leaf = main_front.slab(.016, 'Bay'); ribs(leaf, main_front, (10.2, 10.45, 10.7, 10.95), MY0 + .04, 1.24)
        za, zb = near(main_front, MX[0], MY0), near(main_front, MX[1], MY0)
        hinge_open(f'GearDoor_MainFront_{T}', flip((MX[0], MY0 - .003, za + .002), s), (MX[1] - MX[0], 0, zb - za), side_mesh(leaf, s), 'gear', 96, (0, -s, -.2), dict(recloses=True))
        leaf = main_aft.slab(.016, 'Bay'); ribs(leaf, main_aft, (11.4, 11.62, 11.85), MY1 + .04, 1.24)
        za, zb = near(main_aft, MX[1], MY1), near(main_aft, MX[2], MY1)
        hinge_open(f'GearDoor_Main_{T}', flip((MX[1], MY1 - .003, za + .002), s), (MX[2] - MX[1], 0, zb - za), side_mesh(leaf, s), 'gear', 100, (0, -s, -.2))
    leaf = nose_front.slab(.016, 'Bay', skip_center=True).both(); ribs(leaf, nose_front, (4.6, 4.9, 5.2, 5.5), -.14, .14)
    za, zb = near(nose_front, 4.42, NY), near(nose_front, NOSE_SPLIT, NY)
    hinge_open('GearDoor_Nose', (4.42, -NY - .003, za + .002), (NOSE_SPLIT - 4.42, 0, zb - za), leaf, 'gear', 98, (0, -1, -.5), dict(recloses=True))      # hinged on the right, shut again once the leg is down
    leaf = nose_aft.slab(.016, 'Bay', skip_center=True).both(); ribs(leaf, nose_aft, (5.75, 6.0, 6.25, 6.45), -.14, .14)
    hinge_open('GearDoor_NoseAft', (6.573, 0, near(nose_aft, 6.57, 0) + .002), (0, 1, 0), leaf, 'gear', 108, (.6, 0, -1))      # hangs behind the leg

    # ---------------------------------------------------------------- wings
    tb, G = ('top', 'bot'), .006
    WP = lambda y, x, sd: (x, y, wing_z(x, y, sd))
    fixed = lambda y: hte(y) - G
    wing = Mesh()
    wing.extend(foil_panel(WP, [YR - .004, FLAP0 - G], wing_le, wing_te, 26, tb, le=True, ends=(False, True)))
    wing.extend(foil_panel(WP, ls(FLAP0 - G, FLAP + G, 9), wing_le, fixed, 24, tb, le=True, ends=(False, True)))
    wing.extend(foil_panel(WP, [FLAP + G, (FLAP + AIL0) / 2, AIL0 - G], wing_le, wing_te, 26, tb, le=True))
    wing.extend(foil_panel(WP, ls(AIL0 - G, AIL1 + G, 9), wing_le, fixed, 22, tb, le=True))
    wing.extend(foil_panel(WP, [AIL1 + G, 5.72, 5.8, 5.95, 6.1, 6.2, 6.3, 6.4, 6.45, TIP], wing_le, wing_te, 24, tb, le=True))
    zt = wing_z(13.9, 6.42, 0)
    box(wing, (13.62, 6.30, zt), (.16, .05, .035), 'NavL', .008)
    loft(wing, [[(x, 6.47 + r_ * .8 * math.cos(g), zt + r_ * math.sin(g)) for g in ls(0, 2 * math.pi, 11)[:-1]] for x, r_ in ((13.58, .012), (13.64, .032), (13.95, .034), (14.14, .026), (14.18, .012))], 'Skin2')   # warning receiver
    loops = []
    for t in ls(0, 1, 15):                                # underwing pylon, its front edge swept forward to the lower corner
        w = .058 * max(.10, math.sin(math.pi * min(1, t * 1.02 + .02)) ** .5); xu, xl = 10.36 + 3.60 * t, 9.78 + 4.26 * t
        zu = wing_z(xu, PY, -1) + .012 if t else .36; zl = lin(t, [0, .3, 1], [-.180, -.215, -.262])
        loops.append([(xu, PY - w, zu), (xu, PY + w, zu), (xl, PY + w, zl), (xl, PY - w, zl)])
    loft(wing, loops, 'Skin2')
    for sg in (1, -1):                                    # with a launch rail on each side
        y = PY + sg * RAIL
        loft(wing, [[(x, PY + sg * d, zr(x) + h) for d, h in ((.03, -.028), (RAIL - .02, -.028), (RAIL - .02, .028), (.03, .028))] for x in (10.45, 11.25)], 'Skin2')
        loft(wing, [[(x, y + a_ * k, zr(x) + b_ * k) for a_, b_ in ((-.055, -.035), (-.035, -.052), (.035, -.052), (.055, -.035), (.055, .035), (.035, .052), (-.035, .052), (-.055, .035))] for x, k in ((9.22, .4), (9.32, .85), (9.5, 1), (11.55, 1), (11.72, .7))], 'Skin2')
        for x in (9.7, 10.9, 11.4):
            box(wing, (x, y + sg * .058, zr(x)), (.09, .02, .05), 'Metal', .006)
    for y in (2.45, 3.45):                                              # fairings over the flap's hinges
        xh = hte(y)
        loft(wing, [[(xh - .30 + .42 * t, y + .026 * k * math.cos(g), wing_z(xh - .30 + .42 * t, y, -1) + .006 - .034 * k * max(0, -math.sin(g))) for g in ls(0, 2 * math.pi, 13)[:-1]] for t, k in ((0, .08), (.3, .7), (.6, 1), (1, .6))], 'Skin2')

    # ---------------------------------------------------------------- fins and tailplanes
    fu, FP = ('fin', 'finR'), lambda z, x, sd: (x, fin_y(x) + sd * fin_t(x, z), z)
    fin = Mesh()
    fin.extend(foil_panel(FP, [F.FIN0, .35, .45, RUD0 - G], fin_le, fin_te, 24, fu, le=True))
    fin.extend(foil_panel(FP, ls(RUD0 - G, RUD1 + G, 9), fin_le, lambda z: FIN_HINGE(z) - G, 20, fu, le=True))
    fin.extend(foil_panel(FP, [RUD1 + G, 2.1, 2.5, 2.9, 3.2, F.FIN1], fin_le, fin_te, 24, fu, le=True))
    rud = foil_panel(FP, ls(RUD0 + G, RUD1 - G, 9), lambda z: FIN_HINGE(z) + G, fin_te, 9, fu, bulge=True)
    for z in (2.0, 2.4, 2.75):                                          # static discharge wicks
        x = fin_te(z); tube(fin, [(x - .02, fin_y(x), z), (x + .10, fin_y(x), z)], [.004, .002], 'Rubber', 4)
    SP = lambda y, x, sd: (x, y, stab_z(x, y, sd, False))
    SO = lambda y, x, sd: (x, y, stab_z(x, y, sd, True))
    stab = foil_panel(SP, [1.785, 1.80, 1.83, 1.86, 1.95, 2.0, 2.2, 2.4, 2.6, SNAG], lambda y: stab_le(y, False), stab_te, 24, tb, le=True)
    stab.extend(foil_panel(SO, [SNAG, 2.9, 3.15, 3.4, 3.6, 3.8, 3.9, 4.0, 4.1, 4.2, 4.25, SY1], lambda y: stab_le(y, True), stab_te, 22, tb, le=True))
    for sd in (1, -1):
        T, s = left_right(sd)
        w = Mesh().extend(side_mesh(wing, s)); w.m = [('NavG' if s < 0 else 'NavR') if q == 'NavL' else q for q in w.m]
        build(f'Wing_{T}', w, 'Airframe', 40)
        m = Mesh().extend(fin)
        # pods on the tips: the left one, which holds the warning receiver, is the larger; two short ones below each
        R_, a_, b_, zc = (.078, 16.93, 18.39, 3.48) if s > 0 else (.042, 17.03, 18.27, 3.46)
        loft(m, lathe_loops((a_, fin_y(17.6), zc), [(0, .006), (.05, R_ * .55), (.16, R_ * .92), (.32, R_), (b_ - a_ - .12, R_), (b_ - a_ - .02, R_ * .82), (b_ - a_, R_ * .3)], 16), 'Skin2')
        blob(m, (b_ + .005, fin_y(17.6), zc), (.022, .022, .022), 'NavR', 8, 5)
        for z, x in ((3.30, 18.07), (3.135, 18.05)):
            loft(m, lathe_loops((x, fin_y(18.2), z), [(0, .010), (.05, .034), (.14, .045), (.30, .045), (.34, .030), (.345, .008)], 12), 'Skin2')
        build(f'Fin_{T}', side_mesh(m, s), 'Airframe', 40)

        def control(name, a, b, mesh, lim, note, up=(0, 0, 1)):
            a, b = flip(a, s), flip(b, s); d = np.array(b, float) - np.array(a, float)
            if up == (0, 0, 1):
                d = d if d[1] < 0 else -d                  # + rotation = trailing edge down
            node(name + '_hinge', 'Airframe', a, tuple(d), up); build(name, side_mesh(mesh, s), name + '_hinge', 40)
            RIG[name] = dict(axis='local X', min_deg=-lim, max_deg=lim, positive=note)
        te, hp = 'trailing edge down', lambda y: (hte(y), y, (wing_z(hte(y), y, 1) + wing_z(hte(y), y, -1)) / 2)
        move = lambda a, b, n: foil_panel(WP, ls(a + G, b - G, n), lambda y: hte(y) + G, wing_te, 11, tb, bulge=True)
        control(f'Flap_{T}', hp(FLAP0), hp(FLAP), move(FLAP0, FLAP, 9), 30, te)
        control(f'Aileron_{T}', hp(AIL0), hp(AIL1), move(AIL0, AIL1, 9), 20, te)
        zs = stab_z(F.STAB_AXIS, 2.0, 0); control(f'Stabilator_{T}', (F.STAB_AXIS, 1.8, zs), (F.STAB_AXIS, SY1, zs), stab, 25, te)
        control(f'Rudder_{T}', (FIN_HINGE(RUD0), fin_y(17.29), RUD0), (FIN_HINGE(RUD1), fin_y(17.55), RUD1), rud, 30, 'trailing edge right', up=(-1, 0, 0))
        m = Mesh(); tube(m, [(F.STAB_AXIS, 1.62, zs), (F.STAB_AXIS, 1.80, zs)], [.060, .060], 'MetalDark', 14)
        build(f'StabShaft_{T}', side_mesh(m, s), 'Airframe')

    # ---------------------------------------------------------------- engines: the nozzles fly without their outer covers, so rods and rings show
    eng, yn, zn = Mesh(), NOZ_Y, NOZ_Z
    lathe(eng, (0, yn, zn), (1, 0, 0), [(16.95, .47), (17.10, .455), (17.24, .435), (17.34, .405)], 'MetalDark', 45)
    petals(eng, 17.27, yn, zn, [(0, .405), (.10, .385), (.24, .345), (.36, .306), (.55, .276)], [(-.1, .40), (.15, .30), (.28, .245), (.55, .258)], 15)
    pt = lambda x, r_, g: (x, yn + r_ * math.cos(g), zn + r_ * math.sin(g))
    lathe(eng, (0, yn, zn), (1, 0, 0), [(17.055, .485), (17.055, .512), (17.095, .512), (17.095, .485)], 'Metal', 45)
    for x, r_ in ((17.36, .385), (17.50, .340)):
        lathe(eng, (x, yn, zn), (1, 0, 0), [(0, r_ - .02), (0, r_ + .012), (.028, r_ + .006), (.028, r_ - .02)], 'MetalDark', 45)
    for k in range(15):
        g = 2 * math.pi * (k + .5) / 15
        tube(eng, [pt(17.08, .505, g), pt(17.62, .315, g)], [.011, .009], 'Metal', 6)                      # long rods, short struts from the same ring, and their links
        for d in (-.085, .085):
            tube(eng, [pt(17.08, .500, g + d), pt(17.36, .405, g + d * .3)], [.009, .008], 'MetalDark', 5)
        tube(eng, [pt(17.36, .385, g), pt(17.36, .418, g)], [.018, .014], 'Metal', 6); tube(eng, [pt(17.62, .285, g), pt(17.62, .325, g)], [.016, .014], 'Metal', 6)
    burner(eng, 17.30, yn, zn, .38, 1.5)
    for sd in (1, -1):
        T, s = left_right(sd)
        build(f'Engine_{T}', side_mesh(eng, s), 'Airframe', 40)
        node(f'Exhaust_{T}', 'Airframe', flip((17.82, yn, zn), s))

    # ---------------------------------------------------------------- canopy and cockpit
    build('WindscreenFrame', sframe.slab(.026, 'CockpitDark', skip_center=True).both(), 'Airframe')
    build('Windscreen', screen.outer('Glass', uv=False).both(), 'Airframe', 180)
    node('canopy', 'Airframe', (CAN1 - .03, 0, foot(CAN1) - .01), (0, -1, 0))
    build('CanopyFrame', frame.slab(.026, 'CockpitDark', skip_center=True).both(), 'canopy')
    build('CanopyGlass', glass.outer('Glass', uv=False).both(), 'CanopyFrame', 180)
    RIG['CanopyFrame'] = dict(axis='local X', open_deg=32)
    ck, rows = Mesh(), []
    low_ = lambda x: lin(x, [3.25, 3.75, 3.9, 6.3, 6.45, 7.2], [.62, .60, .33, .33, .85, .85])
    for x in ls(3.27, 7.18, 34):
        y, z = CANOPY(x)[-1]; y = max(y - .010, .01)
        rows.append([(x, y, z + .008), (x, y * .97, z - .07), (x, y * .93, min(low_(x), z - .1)), (x, 0, min(low_(x), z - .1))])
    v, f = grid(rows); ck.add(v, orient(v, f, lambda c: A(0, -c[1], .6 if c[2] < low_(c[0]) + .04 else 0)), 'CockpitDark')
    for q, d in ((rows[0], 1), (rows[-1], -1)):
        pts = q + [(q[0][0], 0, q[0][2])]; ck.add(pts, orient(pts, [tuple(range(5))], lambda c: A(d, 0, 0)), 'CockpitDark')
    ck = ck.both()
    cock, pilot = crew(EYE)
    ck.extend(cock)
    zb_ = lambda x: foot(x) - .05
    loft(ck, [[(x, a * w, zb_(x) + h) for a, h in ((-1, -.3), (-1, 0), (-.7, .02), (.7, .02), (1, 0), (1, -.3))] for x, w in ((5.62, .40), (6.2, .39), (6.7, .33), (7.15, .22))], 'CockpitDark')      # deck under the rear of the canopy
    for y in (-.17, .17):
        box(ck, (5.95, y, zb_(5.95) + .06), (.46, .22, .08), 'Cockpit', .015)
    build('Cockpit', ck, 'Airframe', 40)
    node('PilotEye', 'Airframe', EYE); build('Pilot', pilot, 'Airframe', 50)

    # ---------------------------------------------------------------- main legs: fold forward and inward while the lower half turns the wheel flat
    R, W = .385, .27
    PV, HUB, AX = A(11.815, 1.185, -.46), A(11.795, 1.115, -1.985 + R), A(11.795, 1.33, -1.98 + R)
    leg = HUB - PV; L = np.linalg.norm(leg); a_ = leg / L
    b_ = A(0, HUB_IN[0] - PV[1], HUB_IN[1] - PV[2]); b_[0] = -math.sqrt(L * L - b_ @ b_); b_ /= L
    axis = np.cross(a_, b_); turn = math.degrees(math.atan2(np.linalg.norm(axis), a_ @ b_)); axis /= np.linalg.norm(axis)
    at = lambda t, dx=0, dy=0: tuple(PV + leg * t + (dx, dy, 0))
    mg = Mesh()
    tube(mg, [tuple(PV - (0, .15, 0)), tuple(PV + (0, .11, 0))], [.055, .055], 'GearWhite', 14); tube(mg, [tuple(PV - (0, .17, 0)), tuple(PV + (0, .125, 0))], [.030, .030], 'MetalDark', 12)
    tube(mg, [at(-.03), at(.05), at(.30)], [.070, .088, .084], 'GearWhite', 20)
    tube(mg, [at(.29), at(.42)], [.078, .078], 'GearWhite', 20); tube(mg, [at(.405), at(.45)], [.104, .104], 'MetalDark', 22); tube(mg, [at(.44), at(.52)], [.080, .076], 'GearWhite', 20)
    box(mg, at(.36, -.075), (.09, .07, .10), 'GearWhite', .015)
    for dy in (-.05, .05):                                              # hydraulic lines
        tube(mg, [at(.04, .075, dy), at(.25, .10, dy), at(.44, .115, dy * .6)], [.009] * 3, 'Rubber', 6)
    low_leg = Mesh()
    tube(low_leg, [at(.50), at(.70)], [.056, .056], 'Chrome', 18); tube(low_leg, [at(.68), at(.73), at(1.03)], [.066, .074, .068], 'GearWhite', 18)
    tube(low_leg, [tuple(HUB - (0, .03, -.005)), tuple(AX - (0, .03, 0))], [.060, .052], 'GearWhite', 16); tube(low_leg, [tuple(AX - (0, .16, 0)), tuple(AX + (0, .125, 0))], [.036, .036], 'MetalDark', 14)
    lathe(low_leg, tuple(AX - (0, .150, 0)), (0, 1, 0), [(0, .05), (0, .165), (.05, .165), (.05, .05)], 'MetalDark', 24)
    for k in range(7):
        g = 2 * math.pi * k / 7; c = AX + (.125 * math.cos(g), -.158, .125 * math.sin(g)); tube(low_leg, [tuple(c), tuple(c + (0, .02, 0))], [.018, .018], 'Metal', 8)
    for q in (-.032, .032):                                             # torque links
        tube(low_leg, [at(.55, .070, q), at(.72, .165, q * .6), at(.90, .070, q)], [.015, .014, .016], 'GearWhite', 8)
    tube(low_leg, [at(.72, .165, -.035), at(.72, .165, .035)], [.018, .018], 'MetalDark', 8)
    lathe(low_leg, at(.53), tuple(a_), [(-.012, .060), (-.012, .078), (.020, .078), (.020, .060)], 'Metal', 18)
    mw = Mesh(); wheel(mw, tuple(AX), R, W, .205, 9)
    for sd in (1, -1):
        T, s = left_right(sd); n = f'Gear_Main_{T}'; fx = lambda v_: tuple(v_) if s > 0 else (-v_[0], v_[1], -v_[2])
        hinge_open(n, flip(PV, s), fx(axis), side_mesh(mg, s), 'gear', turn, (-1, 0, .5)); track_leg(n)
        node(f'{n}_Lower_hinge', n, flip(HUB, s), fx(a_), (1, 0, 0)); build(f'{n}_Lower', side_mesh(low_leg, s), f'{n}_Lower_hinge')
        M0, Ml = P.NODES[f'{n}_Lower_hinge'], P.NODES[n]
        fold = Ml @ Matrix.Rotation(math.radians(RIG[n]['stowed_deg']), 4, 'X') @ Ml.inverted()
        lies = lambda d: fold @ M0 @ Matrix.Rotation(math.radians(d), 4, 'X') @ M0.inverted() @ kit.B(flip(AX, s))
        d_ = min(range(-150, 151), key=lambda d: lies(d).z)             # the turn that brings the wheel under the leg
        if s > 0:
            c = lies(d_); print('main leg turns', round(turn), 'wheel turns', d_, 'stowed at', round(c.y + CG, 3), round(c.x, 3), round(c.z, 3))
        RIG[f'{n}_Lower'] = dict(axis='local X', stowed_deg=d_, track=[d_ * (1 - min(1, max(0, (k / P.STEPS - TWIST[0]) / (TWIST[1] - TWIST[0])))) for k in range(P.STEPS + 1)])
        node(f'Wheel_Main_{T}_axle', f'{n}_Lower', flip(AX, s), (0, -1, 0)); build(f'Wheel_Main_{T}', side_mesh(mw, s), f'Wheel_Main_{T}_axle')
        folding_brace(n, flip(BRACE_M[0], s), flip(BRACE_M[1], s), (BRACE_M[2][0], BRACE_M[2][1] * s, BRACE_M[2][2]), .034)

    # ---------------------------------------------------------------- nose leg: folds forward; its fork holds the wheel from the left
    r, w_ = .295, .20
    NP, NA = A(6.42, 0, -.25), A(6.39, 0, -1.98 + r)
    d = NA - NP; LN = np.linalg.norm(d); N = lambda t, dx=0, dy=0: tuple(NP + d * t + (dx, dy, 0))
    ng = Mesh()
    tube(ng, [tuple(NP - (0, .165, 0)), tuple(NP + (0, .165, 0))], [.040, .040], 'GearWhite', 12)
    tube(ng, [N(-.02), N(.08), N(.40)], [.058, .066, .062], 'GearWhite', 18); tube(ng, [N(.39), N(.43)], [.074, .074], 'MetalDark', 18); tube(ng, [N(.42), N(.56)], [.060, .058], 'GearWhite', 18)
    tube(ng, [N(.55), N(.67)], [.040, .040], 'Chrome', 14)
    tube(ng, [N(.655), N(.70)], [.056, .056], 'GearWhite', 16)
    yk = w_ / 2 + .032
    tube(ng, [N(.69), N(.72, 0, yk * .55), N(.76, 0, yk), N(1, 0, yk)], [.050, .046, .034, .036], 'GearWhite', 12)
    tube(ng, [N(1, 0, yk + .030), N(1, 0, -w_ / 2 - .012)], [.030, .024], 'MetalDark', 12)
    for q in (-.026, .026):                                             # torque links behind the leg
        tube(ng, [N(.52, .055, q), N(.61, .135, q * .7), N(.70, .050, q)], [.012, .011, .012], 'GearWhite', 8)
    for t, dx, r_ in ((.625, -.135, .078), (.515, -.150, .056)):        # landing and taxi lights, one above the other
        c = A(*N(t, dx)); tube(ng, [tuple(c + (.075, 0, 0)), tuple(c)], [r_ * .80, r_], 'MetalDark', 18, (True, False)); lathe(ng, tuple(c + (-.002, 0, 0)), (-1, 0, 0), [(-.016, r_ * .94), (.004, r_ * .6), (.010, 0)], 'LandingLight', 18)
        tube(ng, [N(t), tuple(c + (.07, 0, 0))], [.022, .022], 'GearWhite', 8)
    tube(ng, [N(.06, .062, .02), N(.3, .072, .02), N(.54, .062, .015)], [.008] * 3, 'Rubber', 6)
    nw = Mesh(); wheel(nw, tuple(NA), r, w_, .145, 8)
    tail_ = math.degrees(math.atan2(NP[0] - NA[0], NP[2] - NA[2]))
    hinge_open('Gear_Nose', tuple(NP), (0, -1, 0), ng, 'gear', 90 - tail_ + math.degrees(math.asin((NOSE_Z - NP[2]) / LN)), (-1, 0, .3)); track_leg('Gear_Nose')
    node('Wheel_Nose_axle', 'Gear_Nose', tuple(NA), (0, -1, 0)); build('Wheel_Nose', nw, 'Wheel_Nose_axle')
    folding_brace('Gear_Nose', BRACE_N[0], N(BRACE_N[1]), BRACE_N[2], .020, (-.098, .098))

    # ---------------------------------------------------------------- missiles: four AMRAAMs on the trunks' lower corners, four Sidewinders on the pylons
    amraam = missile(3.66, .089, .50, (1.95, .30, .06, .145, .24), (3.36, .20, .13, .145, .09), 'MissileBody', 'MissileNose', None)
    winder = missile(3.02, .0635, .12, (.98, .22, .10, .055, .10), (2.70, .22, .16, .085, .08), 'MissileBody', 'MissileNose', 'Glass9')
    rack, ft = Mesh(), Mesh()
    for s in (1, -1):
        for body, at_ in STORES:
            rack.extend((amraam if body == 'A' else winder).moved(lambda p: (p[0] + at_[0], p[1] + at_[1] * s, p[2] + at_[2])))
        for x, (_, q) in ((8.75, STORES[0]), (9.55, STORES[0]), (14.1, STORES[1]), (14.9, STORES[1])):      # launchers, which stay on the jet when the game hides the missiles
            zt = UNDER.z(x, q[1]); box(ft, (x, q[1] * s, (zt + q[2] + .085) / 2 + .01), (.30, .07, max(.03, zt - q[2] - .075)), 'Skin2', .008)
    build('Missiles', rack, 'Airframe')

    # ---------------------------------------------------------------- fittings
    body = lambda x, z, s, o=0: (x, s * ((UPPER if z > .36 or x < 2 and z > UPPER(x)[-1][1] else LOWER).y(x, z) + o), z)
    for s in (1, -1):
        tube(ft, [body(3.28, -.06, s, -.02), body(3.20, -.06, s, .075)], [.026, .016], 'MetalDark', 8); tube(ft, [body(3.21, -.06, s, .075), (2.98, body(3.21, -.06, s, .075)[1], -.06)], [.016, .005], 'Metal', 8)      # air data probes
        tube(ft, [body(3.50, .38, s, -.01), body(3.52, .38, s, .055)], [.014, .008], 'MetalDark', 8)
        for x in (8.4, 13.3):                                           # lift points and drains under the trunks
            z = UNDER.z(x, .95); tube(ft, [(x, s * .95, z + .01), (x + .02, s * .95, z - .045)], [.012, .008], 'MetalDark', 6)
        lathe(ft, (18.905, s * 1.722, .02), (1, 0, 0), [(0, .022), (.02, .018), (.05, .012), (.05, 0)], 'MetalDark', 10)

    def blade(x, y, z0, up_, c, h, sw):
        pts = [(x + a, y + q, z0 + up_ * k) for q in (.008, -.008) for a, k in ((0, 0), (sw, h), (sw + c * .55, h), (c, 0))]
        ft.add(pts, orient(pts, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)], (x + c / 2, y, z0 + up_ * h / 2)), 'Skin2')
    for x, h, c in ((2.61, .19, .17), (3.57, .10, .09), (4.16, .19, .15), (5.29 - 1.35, .07, .08)):
        blade(x, 0, LOWER(x + .05)[-1][1] + .015, -1, c, h, .03)
    blade(8.36, 0, TOP(8.5)[0][1] - .015, 1, .24, .20, .10)
    blob(ft, (7.90, 0, TOP(7.9)[0][1]), (.055, .028, .034), 'NavR', 8, 5)
    # refuelling receptacle in the left wing root, gun in the right one
    zt = lambda x, y: TOP.z(x, y)
    for x, a, b, m, h in ((8.27, .40, .15, 'MetalDark', .001), (8.33, .16, .09, 'Metal', .008)):
        loft(ft, [[(xx, 1.30 + yy, zt(xx, 1.30 + yy) + h + dz) for yy, dz in [(b * t, -.004) for t in ls(-.5, .5, 5)] + [(b * t, .006) for t in ls(.5, -.5, 5)]] for xx in ls(x - a / 2, x + a / 2, 5)], m)
    gy = 1.655
    loft(ft, [[(x, -(gy + w * math.cos(g)), .50 + h * math.sin(g)) for g in ls(0, 2 * math.pi, 15)[:-1]] for x, w, h in ((7.42, .072, .072), (7.46, .084, .084), (7.8, .088, .088), (8.3, .07, .07), (8.8, .02, .02))], 'Skin2')
    lathe(ft, (7.415, -gy, .50), (-1, 0, 0), [(0, .070), (.004, .058), (-.04, .052), (-.04, 0)], 'Hot', 18)
    for k in range(6):
        g = 2 * math.pi * k / 6; lathe(ft, (7.36, -gy + .028 * math.cos(g), .50 + .028 * math.sin(g)), (1, 0, 0), [(.03, .005), (0, .006), (0, .012), (.10, .012)], 'MetalDark', 8)
    build('Fittings', ft, 'Airframe')

    # ---------------------------------------------------------------- markings
    D = Decals()
    STAR, CODE, SERIAL, STENCIL, RESCUE, WARN, BADGE, BAND = (0, 0, .5, .25), (.5, 0, 1, .25), (0, .25, .5, .375), (0, .375, .25, .4375), (0, .4375, .25, .5), (.25, .375, .5, .5), (.5, .25, .75, .5), (.75, .25, 1, .375)
    D.put(lambda u, v: (12.95 - v, 4.35 - u, wing_z(12.95 - v, 4.35 - u, 1)), -.80, .80, -.40, .40, STAR, (0, 0, 1), 16, 8)          # left wing above, right wing below
    D.put(lambda u, v: (12.95 - v, -(4.35 - u), wing_z(12.95 - v, 4.35 - u, -1)), -.80, .80, -.40, .40, STAR, (0, 0, -1), 16, 8)
    for s in (1, -1):
        d = 1 if s > 0 else -1
        side = lambda x, z: (x, s * (fin_y(x) + fin_t(x, z)), z)
        D.put(lambda u, v: side(17.02 + d * u, 2.05 + v), -.43, .43, -.24, .24, CODE, (0, s, 0), 10, 6)
        D.put(lambda u, v: side(16.60 + d * u, 1.48 + v), -.46, .46, -.115, .115, SERIAL, (0, s, 0), 8, 3)
        D.put(lambda u, v: side(17.35 + d * u, 2.58 + v), -.19, .19, -.19, .19, BADGE, (0, s, 0), 6, 6)
        D.put(lambda u, v: side(17.72 + d * u, 3.10 + v), -.36, .36, -.10, .10, BAND, (0, s, 0), 8, 3)
        flank = lambda x, z: body(x, z, s)
        D.put(lambda u, v: flank(2.45 + d * u, .28 + v), -.42, .42, -.21, .21, STAR, (0, s, 0), 14, 8)
        D.put(lambda u, v: flank(4.95 + d * u, .86 + v), -.24, .24, -.06, .06, RESCUE, (0, s, 0), 5, 2)
        D.put(lambda u, v: (6.55 + d * u, s * box_out(6.55), .50 + v), -.13, .13, -.13, .13, WARN, (0, s, 0), 3, 3)
        for y in (2.7, 4.8):
            D.put(lambda u, v: (hte(y) - .2 - v, (y - u * d) * s, wing_z(hte(y) - .2 - v, y - u * d, 1)), -.2, .2, -.05, .05, STENCIL, (0, 0, 1), 3, 1)
    build('Decals', D.m, 'Airframe', 60)
    Q = Decals()                                                        # formation light strips
    for s in (1, -1):
        Q.put(lambda u, v: body(3.62 + u, .06 + v, s), 0, .50, 0, .055, (0, 0, 1, 1), (0, s, 0), 4, 1)
        Q.put(lambda u, v: (17.72 + u + v * .10, s * (fin_y(17.74) + fin_t(17.72 + u + v * .10, 2.62 + v)), 2.62 + v), 0, .05, 0, .40, (0, 0, 1, 1), (0, s, 0), 1, 3)
        Q.put(lambda u, v: (13.55 + u + v * .5, s * (5.75 + v), wing_z(13.55 + u + v * .5, 5.75 + v, 1)), 0, .05, 0, .36, (0, 0, 1, 1), (0, 0, 1), 1, 4)
    Q.m.m = ['FormationLight'] * len(Q.m.m); Q.m.uv = [None] * len(Q.m.uv)
    build('FormationLights', Q.m, 'Airframe', 60)
    P.save(sys.argv[1], 'rig_f15.json')


HUB_IN, TWIST = (.90, -.19), (.25, .80)                                  # where the lower end of the main leg is stowed (y, z); part of the travel in which the wheel turns
BRACE_M = (11.2, 1.2, -.45), (11.717, 1.157, -.916), (-.62, 0, .78)         # main leg's brace: fixed end, end on the leg, way the knee folds
BRACE_N = (5.70, 0, -.14), .30, (0, 0, 1)
NOSE_Z = -.055

if __name__ == '__main__':
    main()
