"""Builds the Su-35S in Blender's Python module. Usage: python su35.py out.blend

The outer shape is in su35shape.py. It and the landing gear follow measurements of a reference model that is not in the repository."""
import math
import sys
import bpy
import numpy as np
from hull import Atlas, use

ATLAS = Atlas(22.1, 7.42, (14.50, -.05, 7.36), 2.03, right=False)
CG = 12.6
kit = use(ATLAS, CG)
import su35shape as F      # noqa: E402
from rings import soften, split, stations      # noqa: E402
from shape_tools import lin      # noqa: E402
from su35shape import (CANOPY, COWL, FIN_HINGE, FL0, FL1, FRONT, FY, FZ1, LOWER, NOZ_Y, NOZ_Z, PIVOT, REAR, RUD0, RUD1, SL0, SL1, STAB_AXIS, STING, SY0, SY1, TIP, TOP, UNDER, UPPER, VY,      # noqa: E402,F401
                       WX0, WX1, YR, edge, field, fin_le, fin_t, fin_te, fin_z, hle, hte, lip_x, outline, stab_le, stab_te, stab_z, top_row, under_row, wing_le, wing_te, wing_z)

# ================================================================= outlines of what is cut from the skin
foot = lambda x: float(CANOPY(x)[-1][1])                               # height at which the canopy meets the body
ARCH, CAN1 = (lambda z: 4.505 + .42 * (1.86 - z)), 6.68                 # the part that opens: its slanting front edge and its rear end
SCREEN = [(x, foot(x) + lin(x, [3.45, 3.7, 4.5], [.022, .034, .034])) for x in (3.47, 3.55, 3.7, 3.9, 4.1, 4.3, 4.5, 4.612)] + [(ARCH(1.86) - .065, 1.86), (ARCH(2.2) - .065, 2.2), (3.35, 2.2), (3.35, 1.30), (3.44, 1.30)]
GLASS = [(x, foot(x) + .036) for x in (4.755, 5.0, 5.25, 5.5, 5.74)] + [(5.72, 2.2), (ARCH(2.2) + .060, 2.2)]
GLASS_AFT = [(x, foot(x) + .036) for x in (5.84, 6.05, 6.3, 6.42)] + [(6.50, foot(6.5) + .11), (6.42, 2.2), (5.82, 2.2)]
SILL = [(x, foot(x) + .010) for x in (3.42, 3.5, 3.6, 3.8, 4.0, 4.35, 4.75, 5.1, 5.45, 5.85, 6.25, 6.65)]      # lower edge of the glass and its frame, for the cockpit seen from inside
NX, NY, SLOT = (5.46, 7.926), .342, (8.98, .085)                         # nose bay, and the slot behind it for the brace
NOSE_DOOR = [(NX[0], -.02), (NX[0], NY - .04), (NX[0] + .05, NY), (NX[1], NY), (NX[1], -.02)]
NOSE_SLOT = [(NX[1], -.02), (NX[1], SLOT[1]), (SLOT[0], SLOT[1]), (SLOT[0], -.02)]
MX, MZ = (11.142, 12.50, 15.02), (-.42, -.13, .425)                     # main bay: front, joint of its two doors, rear; lower edge of the front and rear door, upper edge of both
LOUVRES = [(10.70, .81), (10.70, 1.40), (11.93, 1.49), (11.93, .81)]
EYE = (4.95, 0, 1.655)
PYLONS = [(3.39, 12.11, 14.02), (4.675, 13.18, 15.09), (6.255, 14.49, 16.24)]
at_z = lambda T, x, z, lo, hi: next(a[1] + (b[1] - a[1]) * (z - a[2]) / (b[2] - a[2]) for a, b in zip(T.row(x, 4), T.row(x, 4)[1:]) if (a[2] - z) * (b[2] - z) <= 0 and a[2] != b[2] and lo < a[1] < hi)


def main():
    import parts as P
    from parts import (Decals, Mesh, RIG, Wound, blob, box, build, burner, crew, flip, foil_panel, folding_brace, grid, hinge_open, lathe,
                       left_right, loft, ls, missile, node, orient, petals, piston, side_mesh, track_leg, tube, wheel)
    from mathutils import Matrix
    bpy.ops.wm.read_factory_settings(use_empty=True)
    node('Su35'); node('Airframe', 'Su35'); node('gear', 'Airframe')
    A = lambda *v: np.array(v, float)

    # ---------------------------------------------------------------- body: sheets that share their edges, softened where they join smoothly
    XF = sorted(x for x, _ in stations(UPPER, lambda x: .07 if x < .6 else .165)); XF = [x for i, x in enumerate(XF) if not (i and x - XF[i - 1] < 1e-6)]
    XR = sorted({x for x, _ in stations(TOP, lambda x: .235)} | {10.52, 10.56, WX1, 12.72, 12.95, *MX}); XR = [x for i, x in enumerate(XR) if not (i and x - XR[i - 1] < .012)]
    XS = [x for x, _ in stations(STING, lambda x: .16)]
    pick = lambda T: [T.row(x, 2) for x in XF if T.x0 - 1e-6 <= x <= T.x1 + 1e-6]
    half = lambda x: float(UPPER(x)[:, 0].max())
    front = lambda c: ('top' if c[1] < .62 * half(c[0]) else 'side') if c[0] < 3.4 else 'top' if c[0] > 6.9 else 'side'
    under = lambda c: 'bot' if c[0] > 4.4 or c[1] < .62 * half(c[0]) else 'side'
    ZD = lambda x: lin(x, [10.5, 10.75, 11, 11.4, 11.95, 12.55, 13.35, 14.25, 15.4, 16.4, 18.05], [.239, .189, .15, .10, .047, 0, -.043, -.09, -.131, -.158, -.185])
    YE = lambda x: lin(x, [10.5, 11.65, 13, 14.5, 18.05], [1.42, 1.52, 1.50, 1.47, 1.45])
    rear = lambda c: 'side' if (c[1] > 2.14 and c[0] > 14.8 and c[2] > -.18) or (c[1] > YE(c[0]) and c[2] < ZD(c[0]) + .004) else 'bot'
    over = lambda c: 'Skin2' if c[0] > 8.72 and .54 < c[1] < 1.46 else 'Skin'      # hidden above the intakes, whose floor uses this place on the sheet
    skU, skC, skL, skT, skB, skI, skS = (Wound() for _ in range(7))
    skU.sheet(pick(UPPER), front)
    skC.sheet(pick(CANOPY), front)
    skL.sheet(pick(LOWER), under, over)
    skT.sheet([top_row(x) for x in XR], lambda c: 'top')
    skB.sheet([under_row(x) for x in XR], rear)
    ab = [x for x in XR if x >= WX1 - 1e-6]                              # side of the boom behind the wing
    skB.sheet([[p, tuple((np.array(p) + q) / 2), q] for p, q in ((TOP.row(x, 2)[-1] if x > WX1 + 1e-6 else (x, YR, wing_z(x, YR, 1)), under_row(x)[0]) for x in ab)], 'side')
    skS.sheet([STING.row(x, 2) for x in XS], lambda c: 'top' if c[2] > lin(c[0], [18, 19.9, 20.6, 21.9], [.30, .215, .20, .17]) else 'bot')

    # intake trunk ahead of FRONT: four walls whose front edge is raked, from the thin roof back to the floor
    u0 = under_row(FRONT); pi, po = u0[52], u0[20]
    ring = [((FRONT, pi[1] + (po[1] - pi[1]) * t, pi[2] + (po[2] - pi[2]) * t), 'top') for t in ls(0, 1, 11)[:-1]] + [(p, 'out') for p in u0[20:30]] + [(p, 'low') for p in u0[30:42]] + [(p, 'in') for p in u0[42:52]]

    def shell(p, w, x):
        """Point of the outer wall at station x that ends at p."""
        if x >= FRONT:
            return p
        k = (p[1] - pi[1]) / (po[1] - pi[1]) if w in ('top', 'low') else float(w == 'out'); k = min(1, max(0, k))
        y = p[1] + (1 - k) * (F.box_in(x) - F.box_in(FRONT)) + k * (F.box_out(x) - F.box_out(FRONT))
        return (x, y, F.roof(x, y) if w == 'top' else p[2] + (F.roof(x, y) - F.roof(FRONT, p[1])) * min(1, max(0, (p[2] + .1) / .3)))

    def start(p, w):
        q = shell(p, w, 8.7)
        return 8.70 if w == 'top' else min(max(8.70, lip_x(q[1], q[2])), 10.30) + .030
    rows = [[shell(p, w, start(p, w) + (FRONT - start(p, w)) * t) for p, w in ring] for t in ls(0, 1, 15)]
    imode = lambda c: 'bot' if c[2] < -.62 else 'side'
    skI.sheet([r + r[:1] for r in rows], imode, lambda c: 'Skin' if c[1] > 1.3 and c[2] < F.roof(c[0], c[1]) - .01 or c[2] < -.62 else 'Skin2')
    soften([skU, skC, skL, skT, skB, skI, skS])

    hull = Mesh()
    split(skC, (ARCH(1.6), 0, 1.6), (1, 0, .42), lambda c: 4.0 < c[0] < 5.1); split(skC, (CAN1, 0, 0), (1, 0, 0), lambda c: abs(c[0] - CAN1) < .25)
    ahead = lambda c, n: c.x < ARCH(c.z)
    screen = skC.cut(SCREEN, 'xz', ahead)
    sframe = skC.cut([(3.0, 1), (4.95, 1), (4.95, 1.4), (4.2, 2.5), (3.0, 2.5)], 'xz', ahead)
    opens = lambda c, n: ARCH(c.z) < c.x < CAN1
    glass = [skC.cut(q, 'xz', opens) for q in (GLASS, GLASS_AFT)]
    frame = skC.cut([(4.2, 1), (CAN1, 1), (CAN1, 3), (4.2, 3)], 'xz', opens)
    down = lambda c, n: n.z < -.05 and c.z < .45
    nose, slot = skL.cut(NOSE_DOOR, 'xy', down), skL.cut(NOSE_SLOT, 'xy', down)
    louvres = skB.cut(LOUVRES, 'xy', lambda c, n: c.z < -.55)
    main_front, main_aft = skB.cut_box((MX[0], 1.30, MZ[0]), (MX[1], 2.19, MZ[2])), skB.cut_box((MX[1], 1.45, MZ[1]), (MX[2], 2.19, MZ[2]))
    for s in (skU, skC, skL, skT, skB, skI, skS):
        hull.extend(s.rest())
    hull.extend(louvres.cavity(lambda p: (p[0], p[1], p[2] + .10), 'DuctDark'))
    for x in ls(10.75, 11.88, 13):                                      # slats of the louvres, tilted
        y1 = lin(x, [10.70, 11.93], [1.40, 1.49]); z = lambda y: UNDER.z(x, y)
        v = [(x + a, y, min(F.UNDER.row(x, 4)[q][2] for q in range(60, 90) if abs(F.UNDER.row(x, 4)[q][1] - y) < .08) + b) for y in ls(.812, y1 - .002, 6) for a, b in ((-.030, .004), (-.022, .004), (.028, .062), (.020, .062))]
        loft(hull, [v[i:i + 4] for i in range(0, 24, 4)], 'SkinDark')

    # nose bay: one room with a lower slot behind it
    ROOF_N, ROOF_S = .90, .50
    for pan, roof in ((nose, ROOF_N), (slot, ROOF_S)):
        to = lambda p: (p[0], p[1], roof)
        for a, b in pan.rim():
            p, q = pan.v[a], pan.v[b]
            if abs(p[0] - NX[1]) < 1e-4 and abs(q[0] - NX[1]) < 1e-4:
                if max(p[1], q[1]) <= SLOT[1] + 1e-3:
                    if roof == ROOF_N:
                        hull.add([(p[0], p[1], ROOF_S), (q[0], q[1], ROOF_S), to(q), to(p)], [(0, 1, 2, 3)], 'Bay')
                    continue
            hull.add([p, q, to(q), to(p)], [(0, 1, 2, 3)], 'Bay')
        hull.add([to(p) for p in pan.v], list(pan.f), 'Bay')
    # main bay: profiles from the lower edge of the opening round to its upper edge
    bx = [[x for x in XR if a - 1e-6 <= x <= b + 1e-6] for a, b in (MX[:2], MX[1:])]
    lo_y = lambda x, z: at_z(UNDER, x, z, 1.35, 2.25)
    yi, yn = lambda x: lin(x, [12.75, 13.45], [1.17, 1.64]), lambda x: lin(x, [12.72, 12.95], [.92, 1.40])       # inner wall beside the duct, and above it where the wheel lies
    lift = lambda x: lin(x, [12.4, 12.9], [.212, .25])
    top_ = lambda x, y: min(TOP.z(x, y) - .03, lin(x, [12.72, 12.95, 14, 15.02], [.9, .56, .56, .50]))
    prof = lambda x, z: [(x, lo_y(x, z), z), (x, yi(x), z), (x, yi(x), lift(x)), (x, yn(x), lift(x))] + [(x, y, top_(x, y)) for y in ls(yn(x), 2.17, 6)] + [(x, lo_y(x, MZ[2]), MZ[2])]
    for z, xs in zip(MZ, bx):
        v, f = grid([prof(x, z) for x in xs]); hull.add(v, orient(v, f, lambda c: A(0, 1.8 - c[1], .35 - c[2])), 'Bay')
    skin_ = lambda x, a, b: [p for p in UNDER.row(x, 4) if a < p[2] < b and p[1] > 1.35 and p[2] > -.5]
    for x, q, d in ((MX[0], prof(MX[0], MZ[0]) + skin_(MX[0], MZ[0], MZ[2]), 1), (MX[2], prof(MX[2], MZ[1]) + skin_(MX[2], MZ[1], MZ[2]), -1)):
        hull.add(q, orient(q, [tuple(range(len(q)))], lambda c: A(d, 0, 0)), 'Bay')
    for x, a, b, d in ((MX[0], MZ[0], MZ[2], 1), (MX[2], MZ[1], MZ[2], -1)):      # their edge along the skin, painted like it
        q = skin_(x, a, b); v = [(x + d * .0006, y - o, z + o) for o in (0, .03) for _, y, z in q]; n_ = len(q)
        hull.add(v, orient(v, [(i, i + 1, i + 1 + n_, i + n_) for i in range(n_ - 1)], lambda c: A(d, 0, 0)), 'SkinEdge')
    a, b = prof(MX[1], MZ[0]), prof(MX[1], MZ[1]); q = [a[1], b[1], b[0]] + skin_(MX[1], MZ[0], MZ[1]) + [a[0]]
    hull.add(q, orient(q, [tuple(range(len(q)))], lambda c: A(-1, 0, 0)), 'Bay')
    det = Mesh()
    for x in ls(11.4, 14.7, 11):                                        # frames, pipes and boxes
        loft(det, [[(x + c, y, top_(x, y) - h) for c, h in ((-.018, 0), (.018, 0), (.012, .012), (-.012, .012))] for y in ls(yn(x), 2.12, 6)], 'Bay'); box(det, (x, yi(x) + .008, .02), (.035, .016, .40), 'Bay')
    for y, r, m in ((1.46, .013, 'Chrome'), (1.50, .009, 'Rubber'), (1.54, .009, 'Chrome')):
        tube(det, [(13.0, y, .526), (14.6, y, top_(14.6, y) - .034)], [r, r], m, 6)
    box(det, (14.70, 1.98, .36), (.26, .16, .14), 'Metal', .012); lathe(det, (14.35, 1.50, .36), (1, 0, 0), [(0, 0), (0, .04), (.02, .055), (.30, .055), (.32, .04), (.32, 0)], 'MetalDark', 16)
    for x in ls(5.6, 7.8, 10):
        box(det, (x, .16, ROOF_N - .010), (.03, .32, .020), 'Bay'); box(det, (x, NY - .008, .50), (.03, .016, .56), 'Bay')
    for y, r, m in ((.30, .012, 'Rubber'), (.27, .009, 'Chrome')):
        tube(det, [(5.6, y, ROOF_N - .030), (7.85, y, ROOF_N - .030)], [r, r], m, 6)
    hull.extend(det)

    # lip and duct: the roof inside is a ramp, and behind it the duct narrows beside the wheel bay and runs round to the engine face
    def inner(p, w, x):
        q = shell(p, w, x) if x < FRONT else p; m = (F.box_in(x) + F.box_out(x)) / 2 + .02; y, z = m + (q[1] - m) * .91, -.24 + (q[2] + .24) * .925; r = F.ramp_z(x)
        return (x, y, r if w == 'top' else min(z, r))
    lip_in = [start(p, w) - (0 if w == 'top' else .004) for p, w in ring]
    first = [inner(p, w, x + .012) for (p, w), x in zip(ring, lip_in)]
    strips = [[tuple(np.array(a) * (1 - t) + np.array(b) * t - A(.024 * math.sin(math.pi * t), 0, 0)) for a, b in zip(rows[0], first)] for t in (0, .25, .5, .75, 1)]
    v, f = grid(strips, close=True); hull.add(v, orient(v, f, lambda c: A(-1, 0, -.4)), 'SkinEdge')
    duct = [first] + [[inner(p, w, a + (FRONT - a) * t) for (p, w), a in zip(ring, lip_in)] for t in ls(0, 1, 11)[1:]]
    ce = (1.13, -.20)                                                    # centre of the engine face
    for x, k, out in ((10.9, .0, 1.36), (11.3, .06, 1.17), (11.8, .25, 1.145), (12.3, .55, 1.145), (12.75, .80, 1.145), (13.1, .92, 1.36), (13.45, 1, 9)):
        r_ = []
        for p, w in ring:
            q = inner(p, w, x); g = math.atan2(q[2] - ce[1], q[1] - ce[0]); y, z = q[1] + (ce[0] + .43 * math.cos(g) - q[1]) * k, q[2] + (ce[1] + .43 * math.sin(g) - q[2]) * k
            r_.append((x, .64 + (y - .64) * min(1, (out - .64) / .92) if out < 9 else y, z))
        duct.append(r_)
    v, f = grid(duct, close=True); hull.add(v, orient(v, f, lambda c: A(0, lin(c[0], [10.5, 11.4, 13], [1.05, .95, 1.13]) - c[1], lin(c[0], [8.7, 10, 11, 13], [.05, -.25, -.35, -.2]) - c[2])), 'Duct')
    e = duct[-1]; hull.add(e, orient(e, [tuple(range(len(e)))], lambda c: A(-1, 0, 0)), 'Hot')
    lathe(hull, (13.43, ce[0], ce[1]), (-1, 0, 0), [(0, .13), (.08, .12), (.18, .065), (.22, 0)], 'MetalDark', 18)
    for k in range(22):                                                 # engine face
        g = 2 * math.pi * k / 22; R_ = lambda r, h, x: (x, ce[0] + r * math.cos(h), ce[1] + r * math.sin(h))
        q = [R_(.11, g, 13.42), R_(.42, g, 13.43), R_(.42, g + .18, 13.40), R_(.11, g + .22, 13.40)]; hull.add(q, orient(q, [(0, 1, 2, 3)], lambda c: A(-1, 0, 0)), 'MetalDark')
    # the wedge between body and intake
    xs = [8.86, 8.95, 9.1, 9.3, 9.6, 9.9, 10.1, 10.3, 10.45]
    for g_, d in ((F.gap_in, -1), (F.gap_out, 1)):
        v, f = grid([[(x, g_(x), LOWER.z(x, g_(x)) + .02), (x, g_(x), F.roof(x, g_(x)) - .015)] for x in xs]); hull.add(v, orient(v, f, lambda c: A(-.4, d, 0)), 'Skin2')

    # ---------------------------------------------------------------- behind the body: cowls round the nozzles, ends of the booms, and the wall between them
    up, low = top_row(REAR), under_row(REAR); a, b = up[18:39], low[20:53]
    link = lambda p, q, bend, n: [tuple(np.array(p) * (1 - t) + np.array(q) * t + A(0, bend * math.sin(math.pi * t), 0)) for t in ls(0, 1, n)[1:-1]]
    r0 = a + link(a[-1], b[0], .01, 6) + b + link(b[-1], a[0], .0, 5)
    ang = [math.atan2(p[2] + .012, p[1] - 1.212) for p in r0]
    sk = Wound(); sk.sheet([q + q[:1] for q in [r0] + [[(x, y + r * math.cos(g), z + r * math.sin(g)) for g in ang] for x, y, z, r in COWL]], lambda c: 'top' if c[2] > -.02 else 'bot')
    hull.extend(sk.rest())
    x, y, z, r = COWL[-1]
    lathe(hull, (0, y, z), (1, 0, 0), [(x, r), (x + .006, r - .006), (x + .002, r - .012), (x - .22, r - .014)], 'MetalDark', 60)
    boom = Mesh(); end = up[38:] + low[1:21]                            # the boom ends in a point beside the tailplane's root
    a, b = np.array(end)[:, 1], np.array(end)[:, 2]; ya, yb, za, zb = a.min(), a.max(), b.min(), b.max()
    loft(boom, [end] + [[(x, y1 + (y2 - y1) * (p[1] - ya) / (yb - ya), z1 + (z2 - z1) * (p[2] - za) / (zb - za)) for p in end] for x, y1, y2, z1, z2 in
                        ((18.30, 1.895, 2.232, -.185, .062), (18.50, 1.885, 2.232, -.175, .042), (18.70, 1.868, 2.232, -.155, .020), (18.90, 1.862, 2.231, -.140, -.002), (19.05, 1.905, 2.230, -.135, -.024), (19.20, 1.968, 2.230, -.132, -.042), (19.40, 2.050, 2.229, -.125, -.060), (19.62, 2.142, 2.228, -.120, -.080), (19.80, 2.205, 2.226, -.116, -.100))], 'Skin', uv='top')
    boom.uv = ['side' if np.mean([boom.v[i][1] for i in q]) > 2.2 else 'bot' if np.mean([boom.v[i][2] for i in q]) < -.06 else 'top' for q in boom.f]
    hull.extend(boom)
    whole = hull.both()
    build('Hull', whole, 'Airframe', 40)

    # ---------------------------------------------------------------- doors
    near = lambda pan, x, y: min(pan.v, key=lambda p: math.dist(p[:2], (x, y)))[2]
    for sd in (1, -1):
        T, s = left_right(sd)
        for n, pan, a, b, deg, more in (('MainFront', main_front, MX[0], MX[1], 112, dict(recloses=True)), ('Main', main_aft, MX[1], MX[2], 88, {})):
            leaf = pan.slab(.018, 'Bay'); n_ = len(pan.rim()); leaf.m[-n_:] = ['SkinEdge'] * n_       # a painted rim: white would shine through the gap
            for x in ls(a + .18, b - (.62 if n == 'MainFront' else .18), 4 if n == 'MainFront' else 6):                 # ribs that follow the leaf inside
                pts = [p for p in UNDER.row(x, 4) if p[1] > 1.4 and (MZ[0] if n == 'MainFront' else MZ[1]) + .05 < p[2] < MZ[2] - .12][::2]
                loft(leaf, [[(x + c, y - .016 - h * .5, z + (.008 + h * .5)) for c, h in ((-.018, 0), (.018, 0), (.010, .024), (-.010, .024))] for _, y, z in pts], 'Bay')
            ya, yb = lo_y(a, MZ[2]), lo_y(b, MZ[2])
            hinge_open(f'GearDoor_{n}_{T}', flip((a, ya + (.050 if n == 'MainFront' else .004), MZ[2] + .002), s), (b - a, (yb - ya) * s, 0), side_mesh(leaf, s), 'gear', deg, (0, s, .1), more)
    leaf = nose.slab(.018, 'Bay', skip_center=True).both()
    for x in ls(6.15, 7.60, 5):
        loft(leaf, [[(x + a, y, LOWER.z(x, abs(y)) + b) for a, b in ((-.018, .016), (.018, .016), (.010, .038), (-.010, .038))] for y in ls(-.30, .30, 9)], 'Bay')
    tube(leaf, [(6.35, -.05, LOWER.z(6.35, .05) + .075), (6.40, -.05, LOWER.z(6.4, .05) + .075), (6.86, -.05, LOWER.z(6.86, .05) + .075), (6.90, -.05, LOWER.z(6.9, .05) + .075)], [.022, .038, .038, .024], 'GearWhite', 12)      # actuator on the leaf
    for x in (6.48, 6.78):
        box(leaf, (x, -.05, LOWER.z(x, .05) + .038), (.03, .05, .06), 'GearWhite', .004)
    za, zb = near(nose, NX[0] + .05, NY), near(nose, NX[1], NY)
    hinge_open('GearDoor_Nose', (NX[0] + .05, -NY - .003, za + .002), (NX[1] - NX[0] - .05, 0, zb - za), leaf, 'gear', 97, (0, -1, -.5))      # one leaf, hinged on the right
    za, zb = near(slot, NX[1], SLOT[1]), near(slot, SLOT[0], SLOT[1])
    hinge_open('GearDoor_NoseAft', (NX[1], -SLOT[1] - .003, za + .002), (SLOT[0] - NX[1], 0, zb - za), slot.slab(.012, 'Bay', skip_center=True).both(), 'gear', 100, (0, -1, -.5))

    # ---------------------------------------------------------------- wings
    tb, G = ('top', 'bot'), .006
    WP = lambda y, x, sd: (x, y, wing_z(x, y, sd))
    gap = lambda f, d: (lambda y: f(y) + d)
    wing = Mesh()
    wing.extend(foil_panel(WP, [YR - .004, SL0 - G], wing_le, gap(hte, -G), 24, tb, le=True, ends=(False, True)))
    wing.extend(foil_panel(WP, ls(SL0 - G, FL1 + G, 15), gap(hle, G), gap(hte, -G), 16, tb, ends=(False, True)))
    wing.extend(foil_panel(WP, ls(FL1 + G, SL1 + G, 8), gap(hle, G), wing_te, 18, tb))
    wing.extend(foil_panel(WP, [SL1 + G, 7.05, 7.15, 7.22, TIP], wing_le, wing_te, 22, tb, le=True))
    # launch rail at the tip
    loft(wing, [[(x, 7.34 + a * k, .455 + b * h) for a, b in ((-.060, .02), (-.060, .085), (-.035, .125), (.030, .125), (.060, .085), (.060, -.085), (.035, -.13), (-.035, -.13), (-.060, -.085))] for x, k, h in ((13.63, .25, .22), (13.72, .62, .62), (13.95, 1, 1), (16.7, 1, 1), (16.95, .85, .7), (17.11, .4, .3))], 'Skin2')
    for x in (14.1, 15.3, 16.35):
        box(wing, (x, 7.402, .40), (.10, .012, .05), 'Metal', .004)
    zt = wing_z(15.45, 7.2, 1); box(wing, (15.36, 7.20, zt + .006), (.19, .055, .035), 'NavL', .010)
    for y, x0, x1 in PYLONS:                                            # pylons with a launch rail each
        zb = .275; loops = []
        for t in ls(0, 1, 13):
            w = .052 * max(.10, math.sin(math.pi * min(1, t * 1.02 + .02)) ** .5); xu = x0 + .16 + (x1 - x0 - .22) * t; xl = x0 + (x1 - x0) * t; zl = zb + .10 * max(0, .12 - t) / .12 + .05 * max(0, t - .85) / .15
            zu = wing_z(xu, y, -1) + .012
            loops.append([(xu, y - w, zu), (xu, y + w, zu), (xl, y + w, zl), (xl, y - w, zl)])
        loft(wing, loops, 'Skin2')
        loft(wing, [[(x, y + a, z) for a, z in ((-.045 * k, zb + .02), (.045 * k, zb + .02), (.045 * k, .222), (-.045 * k, .222))] for x, k in ((x0 + .16, .5), (x0 + .24, 1), (x1 - .20, 1), (x1 - .12, .6))], 'Skin2')
        for x in (x0 + .45, x1 - .40):
            for sg in (-1, 1):
                box(wing, (x, y + sg * .046, .248), (.09, .012, .035), 'Metal', .003)
    for y in (2.95, 3.85, 4.75):                                        # fairings over the flaperon's hinges
        xh = hte(y); loft(wing, [[(xh - .26 + .40 * t, y + .024 * k * math.cos(g), wing_z(xh - .26 + .40 * t, y, -1) + .006 - .034 * k * max(0, -math.sin(g))) for g in ls(0, 2 * math.pi, 13)[:-1]] for t, k in ((0, .08), (.3, .7), (.62, 1), (1, .5))], 'Skin2')
    for y in (5.7, 6.2, 6.7):
        x = wing_te(y); tube(wing, [(x - .02, y, wing_z(x, y, 0)), (x + .10, y, wing_z(x, y, 0))], [.004, .002], 'Rubber', 4)

    # ---------------------------------------------------------------- fins, tailplanes and the fins underneath
    fu, FP = ('fin', 'finR'), lambda z, x, sd: (x, FY + sd * fin_t(x, z), fin_z(x, z))
    fin = Mesh()
    fin.extend(foil_panel(FP, [0, .15, .30, RUD0 - G], fin_le, lambda z: 18.10, 30, fu, le=True))
    fin.extend(foil_panel(FP, ls(RUD0 - G, RUD1 + G, 13), fin_le, lambda z: FIN_HINGE(z) - G, 20, fu, le=True))
    fin.extend(foil_panel(FP, [RUD1 + G, 2.95, 3.1, 3.25, 3.4, 3.5, 3.6, 3.7, FZ1], fin_le, fin_te, 24, fu, le=True))
    rud = foil_panel(FP, ls(RUD0 + G, RUD1 - G, 13), lambda z: FIN_HINGE(z) + G, fin_te, 9, fu, bulge=True)
    for z0, w, h in ((.79, .070, .085),):                                # air scoop at the foot of the leading edge
        box_ = lambda x, k: [(x, FY + a * w * k, z0 + b * h * k) for a, b in ((-1, -.8), (-.7, -1), (.7, -1), (1, -.8), (1, .8), (.7, 1), (-.7, 1), (-1, .8))]
        loft(fin, [box_(x, k) for x, k in ((14.70, 1), (14.95, 1.12), (15.15, 1.05), (15.32, .8))], 'SkinDark', (False, True)); loft(fin, [box_(14.70, 1), box_(14.71, .86), box_(14.92, .80)], 'Hot', (False, True), inward=True)
    for z, L, r_ in ((3.31, .15, .020), (3.215, .11, .029), (3.05, .13, .056)):      # receivers and wicks on the trailing edge
        loft(fin, [[(18.32 + d, FY + q * r_ * math.cos(g), z + q * r_ * math.sin(g)) for g in ls(0, 2 * math.pi, 13)[:-1]] for d, q in ((-.34, .15), (-.20, .75), (-.05, 1), (L - .08, 1), (L - .02, .7), (L, .2))], 'SkinDark')
    for z in (3.36, 2.86):
        x = fin_te(z); tube(fin, [(x - .02, FY, z), (x + .14, FY, z)], [.007, .003], 'Rubber', 5)
    for sg in (1, -1):                                                  # strip across the tip, and the fairing that ends the fin's foot
        tube(fin, [(17.13 + 1.22 * t, FY + sg * (fin_t(17.13 + 1.22 * t, 3.4) + .002), 3.40 - .10 * t) for t in ls(0, 1, 7)], [.010] * 7, 'SkinDark', 6)
    loft(fin, [[(x, 2.145 + w * a, b * h - .02) for a, b in ((-1, 0), (-1, .72), (-.72, .90), (-.3, .99), (.3, .99), (.72, .90), (1, .72), (1, 0))] for x, w, h in ((18.115, .076, .43), (18.30, .062, .39), (18.50, .044, .30), (18.70, .022, .15), (18.86, .006, .05))], 'SkinDark')
    SP = lambda y, x, sd: (x, y, stab_z(x, y, sd))
    stab = foil_panel(SP, [SY0, 2.4, 2.8, 3.2, 3.6, 4.0, 4.2, 4.35, 4.5, 4.6, 4.7, 4.8, 4.85, SY1], stab_le, stab_te, 24, tb, le=True)
    VP = lambda s_, x, sd: (x, VY + sd * (.004 + (.0245 - .015 * s_) * P_foil((x - F.VENTRAL(s_)[0]) / (F.VENTRAL(s_)[1] - F.VENTRAL(s_)[0]))), F.ventral_z(x, s_))
    P_foil = F.foil
    vent = foil_panel(VP, ls(0, 1, 7), lambda s_: F.VENTRAL(s_)[0], lambda s_: F.VENTRAL(s_)[1], 12, (None, None), le=True, mat='Skin2')
    for sd in (1, -1):
        T, s = left_right(sd)
        w = Mesh().extend(side_mesh(wing, s)); w.m = [('NavG' if s < 0 else 'NavR') if q == 'NavL' else q for q in w.m]
        build(f'Wing_{T}', w, 'Airframe', 40)
        build(f'Fin_{T}', side_mesh(fin, s), 'Airframe', 40)
        build(f'Ventral_{T}', side_mesh(vent, s), 'Airframe', 40)

        def control(name, a, b, mesh, lim, note, up=(0, 0, 1)):
            a, b = flip(a, s), flip(b, s); d = np.array(b, float) - np.array(a, float)
            if up == (0, 0, 1):
                d = d if d[1] < 0 else -d                  # + rotation = trailing edge down
            node(name + '_hinge', 'Airframe', a, tuple(d), up); build(name, side_mesh(mesh, s), name + '_hinge', 40)
            RIG[name] = dict(axis='local X', min_deg=-lim, max_deg=lim, positive=note)
        te, hp = 'trailing edge down', lambda f, y: (f(y), y, (wing_z(f(y), y, 1) + wing_z(f(y), y, -1)) / 2)
        control(f'Flaperon_{T}', hp(hte, FL0), hp(hte, FL1), foil_panel(WP, ls(FL0 + G, FL1 - G, 15), gap(hte, G), wing_te, 11, tb, bulge=True), 25, te)
        control(f'LEFlap_{T}', hp(hle, SL0), hp(hle, SL1), foil_panel(WP, ls(SL0 + G, SL1 - G, 20), wing_le, hle, 10, tb, le=True), 30, 'leading edge UP (use negative to droop)')
        zs = stab_z(STAB_AXIS, SY0, 0); control(f'Stabilator_{T}', (STAB_AXIS, SY0, zs), (STAB_AXIS, SY1, zs), stab, 25, te)
        control(f'Rudder_{T}', (FIN_HINGE(RUD0), FY, RUD0), (FIN_HINGE(RUD1), FY, RUD1), rud, 25, 'trailing edge right', up=(-1, 0, 0))
        m = Mesh(); tube(m, [(STAB_AXIS, 2.10, zs), (STAB_AXIS, 2.28, zs)], [.070, .070], 'MetalDark', 14)
        build(f'StabShaft_{T}', side_mesh(m, s), 'Airframe')

    # ---------------------------------------------------------------- engines, whose nozzles turn in a ball joint
    eng, yn, zn = Mesh(), NOZ_Y, NOZ_Z
    BALL = .612
    burner(eng, PIVOT, yn, zn, .47, 1.7)
    spin = [2 * math.pi * k / 60 for k in range(60)]
    tube_of = lambda rows: grid([[(PIVOT + d, yn + r * math.cos(a), zn + r * math.sin(a)) for a in spin] for d, r in rows], close=True)
    v, f = tube_of([(-.42, .47), (-.42, .606), (-.07, .606)]); eng.add(v, orient(v, f, lambda c: A(1.2 if c[0] < PIVOT - .41 else 0, yn - c[1], zn - c[2])), 'Hot')      # lining behind the ball
    on_ball = lambda deg: (BALL * math.sin(math.radians(deg)), BALL * math.cos(math.radians(deg)))
    noz = Mesh()
    lathe(noz, (PIVOT, yn, zn), (1, 0, 0), [on_ball(a) for a in ls(-27, 4, 9)] + [(.10, .608), (.20, .600), (.32, .584), (.44, .566), (.535, .553), (.540, .547), (.535, .541), (.44, .548), (.40, .550)], 'NozzleOuter', 60)
    petals(noz, PIVOT, yn, zn, [(.42, .527), (.54, .506), (.72, .450), (.90, .392), (1.07, .352)], [(.05, .50), (.42, .44), (.60, .375), (.80, .336), (1.07, .330)], 15)
    petals(noz, PIVOT, yn, zn, [(1.02, .336), (1.10, .327), (1.175, .319)], [(1.02, .324), (1.10, .319), (1.175, .323)], 30)      # the inner flaps reach a little further back
    v, f = tube_of([on_ball(-27), (.06, .50)]); noz.add(v, orient(v, f, lambda c: -A(0, c[1] - yn, c[2] - zn)), 'Hot')
    for sd in (1, -1):
        T, s = left_right(sd)
        build(f'Engine_{T}', side_mesh(eng, s), 'Airframe', 40)
        name = f'Nozzle_{T}'; node(name + '_hinge', 'Airframe', flip((PIVOT, yn, zn), s), (0, -1, 0)); build(name, side_mesh(noz, s), name + '_hinge', 40)
        RIG[name] = dict(axis='local X', min_deg=-18, max_deg=18, positive='exhaust down')
        node(f'Exhaust_{T}', 'Airframe', flip((PIVOT + 1.16, yn, zn), s))

    # ---------------------------------------------------------------- canopy and cockpit
    build('WindscreenFrame', sframe.slab(.026, 'CockpitDark', skip_center=True).both(), 'Airframe')
    build('Windscreen', screen.outer('Glass', uv=False).both(), 'Airframe', 180)
    node('canopy', 'Airframe', (CAN1 + .03, 0, foot(CAN1) - .01), (0, -1, 0))
    build('CanopyFrame', frame.slab(.026, 'CockpitDark', skip_center=True).both(), 'canopy')
    g = glass[0].outer('Glass', uv=False); g.extend(glass[1].outer('Glass', uv=False)); build('CanopyGlass', g.both(), 'CanopyFrame', 180)
    RIG['CanopyFrame'] = dict(axis='local X', open_deg=38)
    ck, rows = Mesh(), []
    low_ = lambda x: lin(x, [3.4, 3.8, 3.95, 5.40, 5.45, 6.7], [.95, .80, .66, .66, .905, .905])
    for x in ls(3.44, 6.72, 32):
        y, z = CANOPY(x)[-1]; y = max(y - .010, .01)
        rows.append([(x, y, z + .008), (x, y * .97, z - .07), (x, y * .96, min(low_(x), z - .1)), (x, 0, min(low_(x), z - .1))])
    v, f = grid(rows); ck.add(v, orient(v, f, lambda c: A(0, -c[1], .6 if c[2] < low_(c[0]) + .04 else 0)), 'CockpitDark')
    for q, d in ((rows[0], 1), (rows[-1], -1)):
        pts = q + [(q[0][0], 0, q[0][2])]; ck.add(pts, orient(pts, [tuple(range(5))], lambda c: A(d, 0, 0)), 'CockpitDark')
    ck = ck.both()
    cock, pilot = crew(EYE)
    ck.extend(cock.moved(lambda p: (p[0], p[1], max(p[2], .915) if p[0] > 5.25 else p[2])))      # the nose wheels lie under the shelf behind the seat
    zb_ = lambda x: foot(x) - .05
    loft(ck, [[(x, a * w, zb_(x) + h) for a, h in ((-1, -.09), (-1, 0), (-.7, .02), (.7, .02), (1, 0), (1, -.09))] for x, w in ((5.80, .345), (6.2, .30), (6.5, .255), (6.72, .22))], 'CockpitDark')      # deck under the rear of the canopy
    for y in (-.12, .12):
        box(ck, (6.12, y, zb_(6.1) + .055), (.40, .18, .07), 'Cockpit', .015)
    build('Cockpit', ck, 'Airframe', 40)
    node('PilotEye', 'Airframe', EYE); build('Pilot', pilot, 'Airframe', 50)

    # ---------------------------------------------------------------- main legs: swing forward in one piece, about a slanting axis: the wheel passes outside the intake and ends up lying flat in the wing root, on top of the leg
    R, W = .52, .34
    PV, AX = A(13.834, 1.911, .308), A(13.75, 2.25, -1.98 + R)
    axis, deg, stow = stow_turn(PV, AX, A(*WHEEL_IN), A(*AXLE_IN)); print('main leg turns', round(deg, 1), 'wheel stowed at', np.round(stow, 3))
    FT = A(13.77, 1.937, AX[2]); d = FT - PV
    at = lambda t, dx=0, dy=0: tuple(PV + d * t + (dx, dy, 0))
    mg = Mesh()
    k_ = A(*axis); tube(mg, [tuple(PV - k_ * .15), tuple(PV + k_ * .15)], [.062, .062], 'GearWhite', 16); tube(mg, [tuple(PV - k_ * .175), tuple(PV + k_ * .175)], [.036, .036], 'MetalDark', 12)      # the pin it turns on
    tube(mg, [at(-.03), at(.06), at(.30), at(.57)], [.085, .118, .116, .110], 'GearWhite', 22); tube(mg, [at(.555), at(.60)], [.128, .128], 'MetalDark', 22); tube(mg, [at(.59), at(.64)], [.104, .100], 'GearWhite', 20)
    tube(mg, [at(.62), at(.82)], [.072, .072], 'Chrome', 18); tube(mg, [at(.80), at(.84), at(1.045)], [.090, .098, .088], 'GearWhite', 20)
    tube(mg, [tuple(FT - (0, .055, 0)), tuple(AX - (0, .062, 0))], [.078, .066], 'GearWhite', 16); tube(mg, [tuple(FT - (0, .075, 0)), tuple(AX - (0, .056, 0))], [.046, .046], 'MetalDark', 14)
    lathe(mg, tuple(AX - (0, .185, 0)), (0, 1, 0), [(0, .06), (0, .205), (.05, .205), (.05, .06)], 'MetalDark', 26)
    for k in range(8):
        g = 2 * math.pi * k / 8; c = AX + (.165 * math.cos(g), -.195, .165 * math.sin(g)); tube(mg, [tuple(c), tuple(c + (0, .02, 0))], [.020, .020], 'Metal', 8)
    for q in (-.055, .055):                                             # torque links behind the leg
        tube(mg, [at(.60, .110, q), at(.775, .372, q * .5)], [.026, .018], 'GearWhite', 10); tube(mg, [at(.775, .372, q * .5), at(.965, .085, q)], [.018, .022], 'GearWhite', 10)
    for t, dx, w in ((.60, .105, .085), (.775, .372, .048), (.965, .080, .062)):
        tube(mg, [at(t, dx, -w), at(t, dx, w)], [.026, .026], 'MetalDark', 10)
    for dy in (-.055, .055):                                            # hydraulic lines
        tube(mg, [at(.05, .105, dy), at(.30, .128, dy), at(.56, .138, dy * .6), at(.78, .16, dy * 1.7), at(.95, .10, dy * 1.4)], [.010] * 5, 'Rubber', 6)
    box(mg, at(.40, -.115), (.07, .11, .16), 'GearWhite', .015); box(mg, at(.20, .10), (.09, .09, .09), 'GearWhite', .012)
    mw = Mesh(); wheel(mw, tuple(AX), R, W, .275, 11)
    for sd in (1, -1):
        T, s = left_right(sd); n = f'Gear_Main_{T}'; fx = lambda v_: tuple(v_) if s > 0 else (-v_[0], v_[1], -v_[2])
        hinge_open(n, flip(PV, s), fx(axis), side_mesh(mg, s), 'gear', deg, tuple(np.array(flip(stow, s)) - np.array(flip(AX, s)))); track_leg(n)
        node(f'Wheel_Main_{T}_axle', n, flip(AX, s), (0, -1, 0)); build(f'Wheel_Main_{T}', side_mesh(mw, s), f'Wheel_Main_{T}_axle')
        piston(n, flip(STRUT_M[0], s), flip(at(*STRUT_M[1]), s), .046)

    # ---------------------------------------------------------------- nose leg: folds forward; twin wheels with a grille behind them that keeps stones out of the intakes
    r, w_ = .32, .19
    NP, NA = A(7.84, 0, .345), A(7.88, 0, -1.98 + r)
    N = lambda z, dx=0, dy=0: (7.70 + .045 * (.27 - z) + dx, dy, z)      # along the leg, which leans a little
    ng = Mesh()
    for sg in (1, -1):                                                  # the pin it turns on, in two halves so that the strut passes between them
        tube(ng, [(NP[0], sg * .055, NP[2]), (NP[0], sg * .29, NP[2])], [.038, .038], 'GearWhite', 14); tube(ng, [N(.33, 0, sg * .05), (NP[0], sg * .085, NP[2])], [.034, .034], 'GearWhite', 12)
    tube(ng, [N(.36), N(.05), N(-.52)], [.066, .082, .082], 'GearWhite', 20); tube(ng, [N(-.50), N(-.56)], [.102, .102], 'MetalDark', 20); tube(ng, [N(-.55), N(-.86)], [.086, .082], 'GearWhite', 20); tube(ng, [N(-.84), N(-.89)], [.098, .098], 'MetalDark', 20)
    tube(ng, [N(-.88), N(-1.13)], [.056, .056], 'Chrome', 16); tube(ng, [N(-1.10), N(-1.15), N(-1.34)], [.074, .080, .070], 'GearWhite', 18)
    for sg in (1, -1):
        tube(ng, [(NP[0], sg * .285, NP[2]), N(-.50, .02, sg * .070)], [.036, .030], 'GearWhite', 12); tube(ng, [(NP[0], sg * .235, NP[2]), (NP[0], sg * .275, NP[2])], [.044, .044], 'MetalDark', 14)      # side struts
        tube(ng, [N(-1.30, 0, sg * .02), N(-1.42, .04, sg * .035), (NA[0] - .02, sg * .045, NA[2] + .10), (NA[0], sg * .045, NA[2])], [.055, .050, .046, .046], 'GearWhite', 12)      # fork between the wheels
        tube(ng, [N(-.62, -.10, sg * .035), N(-.62, -.30, sg * .045)], [.020, .017], 'GearWhite', 8)
    tube(ng, [(NA[0], -.255, NA[2]), (NA[0], .255, NA[2])], [.036, .036], 'MetalDark', 14)
    for q in (-.04, .04):                                               # torque links ahead of the leg
        tube(ng, [N(-.80, -.080, q), N(-1.00, -.235, q * .6)], [.020, .016], 'GearWhite', 8); tube(ng, [N(-1.00, -.235, q * .6), N(-1.22, -.075, q)], [.016, .020], 'GearWhite', 8)
    tube(ng, [N(-1.00, -.235, -.045), N(-1.00, -.235, .045)], [.020, .020], 'MetalDark', 8)
    box(ng, N(-.70, .10), (.12, .15, .13), 'GearWhite', .02)
    for sg in (1, -1):
        tube(ng, [N(-.70, .03, sg * .115), N(-.70, .17, sg * .115)], [.040, .040], 'GearWhite', 12)                    # steering cylinders
    for z, dy, dx, r_ in ((.04, -.13, -.17, .092), (-.09, .115, -.20, .092), (-.66, .09, -.17, .062)):                 # landing and taxi lights
        c = A(*N(z, dx, dy)); tube(ng, [tuple(c + (.085, 0, 0)), tuple(c)], [r_ * .72, r_], 'MetalDark', 20, (True, False)); lathe(ng, tuple(c + (-.002, 0, 0)), (-1, 0, 0), [(-.018, r_ * .94), (.005, r_ * .6), (.012, 0)], 'LandingLight', 20)
        tube(ng, [N(z - .02), tuple(c + (.075, 0, 0))], [.022, .022], 'GearWhite', 8)
    for dy in (-.03, .03):
        tube(ng, [N(.15, .088, dy), N(-.40, .098, dy), N(-.85, .108, dy), N(-1.15, .095, dy)], [.009] * 4, 'Rubber', 6)
    for sg in (1, -1):                                                  # the grille: arms, bars and end plates
        tube(ng, [(NA[0], sg * .275, NA[2]), (NA[0] + .335, sg * .285, NA[2] - .06)], [.022, .018], 'GearWhite', 8)
        box(ng, (NA[0] + .335, sg * .285, NA[2] - .085), (.035, .016, .25), 'GearWhite', .004)
    for k in range(5):
        z = NA[2] - .20 + .056 * k; tube(ng, [(NA[0] + .345, -.29, z), (NA[0] + .345, .29, z)], [.013, .013], 'GearWhite', 8)
    for y in (-.10, .10):
        box(ng, (NA[0] + .335, y, NA[2] - .085), (.014, .014, .25), 'GearWhite')
    nw = Mesh()
    for sg in (1, -1):
        wheel(nw, (NA[0], sg * .158, NA[2]), r, w_, .165, 8)
    tube(ng, [N(-.44, .05), N(-.44, .29)], [.050, .034], 'GearWhite', 12)                       # lug for the strut
    LN, tail_ = math.dist(NP, NA), math.degrees(math.atan2(NA[0] - NP[0], NP[2] - NA[2]))
    hinge_open('Gear_Nose', tuple(NP), (0, -1, 0), ng, 'gear', 90 + tail_ + math.degrees(math.asin((NOSE_Z - NP[2]) / LN)), (-1, 0, .3)); track_leg('Gear_Nose')
    node('Wheel_Nose_axle', 'Gear_Nose', tuple(NA), (0, -1, 0)); build('Wheel_Nose', nw, 'Wheel_Nose_axle')
    piston('Gear_Nose', (8.93, 0, .312), N(-.44, .28), .030, reach=(.92, .90))

    # ---------------------------------------------------------------- missiles: R-73s at the tips and outboard, R-77s further in and under the trunks
    archer = missile(2.90, .085, .42, (.42, .30, .10, .15, .16), (2.50, .34, .24, .17, .10), 'MissileBody', 'MissileNose', 'Glass9')
    adder = missile(3.60, .100, .58, (1.40, .85, .70, .085, .12), (3.30, .05, .05, .02, 0), 'MissileBody', 'MissileNose', None)
    for k in range(4):                                                  # lattice fins
        g = math.radians(45 + 90 * k); o, t = A(0, math.cos(g), math.sin(g)), A(0, -math.sin(g), math.cos(g)); q = lambda x, a, b: tuple(A(3.32 + x, 0, 0) + o * a + t * b)
        for b in ls(-.085, .085, 5):
            loft(adder, [[q(x, a, b + e) for x, e in ((0, -.004), (.05, -.004), (.05, .004), (0, .004))] for a in (.10, .29)], 'Metal')
        for a in ls(.12, .286, 5):
            loft(adder, [[q(x, a + e, b) for x, e in ((0, -.004), (.05, -.004), (.05, .004), (0, .004))] for b in (-.088, .088)], 'Metal')
    rack = Mesh()
    for s in (1, -1):
        for body, p_ in ((archer, (13.75, 7.34 + .06 + .09, .455)), (archer, (14.15, 6.255, .222 - .088)), (adder, (12.35, 4.675, .222 - .104)), (adder, (11.35, 3.39, .222 - .104)), (adder, (11.2, 1.215, -.905))):
            rack.extend(body.moved(lambda p: (p[0] + p_[0], p[1] + p_[1] * s, p[2] + p_[2])))
    build('Missiles', rack, 'Airframe')

    # ---------------------------------------------------------------- fittings
    ft = Mesh()
    side = lambda x, z, s, o=0: (x, s * ((UPPER if z > UPPER(x)[-1][1] else LOWER).y(x, z) + o), z)
    top = lambda x, y: (UPPER if x < 3.38 or x >= 7.18 else CANOPY).z(x, abs(y)) if x < FRONT else (TOP if x < REAR else STING).z(x, abs(y))
    # infrared search ball ahead of the windscreen, to the right of the middle
    loft(ft, [[(x, -.235 + a, zc + b) for a, b in [(w * math.cos(g), h * math.sin(g)) for g in ls(0, math.pi, 13)] + [(-w, -.15), (w, -.15)]] for x, w, h, zc in ((3.335, .102, .100, 1.325), (3.45, .108, .108, 1.330), (3.60, .100, .100, 1.325), (3.80, .075, .080, 1.315), (3.98, .03, .03, 1.30))], 'SkinDark')
    lathe(ft, (3.345, -.235, 1.325), (-1, 0, 0), [(-.02, .104), (.012, .104), (.020, .092)], 'MetalDark', 24); blob(ft, (3.335, -.235, 1.325), (.096, .092, .092), 'Visor', 22, 12)

    def blade(x, y, z0, up_, c, h, sw, t=.008, mat='Skin2'):
        pts = [(x + a, y + q, z0 + up_ * k) for q in (t, -t) for a, k in ((0, 0), (sw, h), (sw + c * .55, h), (c, 0))]
        ft.add(pts, orient(pts, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)], (x + c / 2, y, z0 + up_ * h / 2)), mat)
    for x, h, c in ((7.72, .05, .12), (8.08, .05, .12), (9.70, .31, .22)):
        blade(x, 0, top(x + .05, 0) - .015, 1, c, h, c * .45, mat='SkinDark')
    for x, h, c in ((3.38, .07, .10), (4.20, .12, .16), (4.55, .09, .30)):
        blade(x, 0, LOWER(x + .05)[-1][1] + .015, -1, c, h, .04)
    for s in (1, -1):
        tube(ft, [side(2.55, .40, s, -.02), side(2.47, .40, s, .085)], [.024, .015], 'MetalDark', 8); tube(ft, [side(2.48, .40, s, .085), (2.16, side(2.48, .40, s, .10)[1], .40)], [.015, .005], 'Metal', 8)      # air data probes
        tube(ft, [side(2.95, .52, s, -.01), side(2.97, .52, s, .055)], [.014, .008], 'MetalDark', 8)
        blob(ft, side(3.58, 1.0, s, .004), (.20, .030, .050), 'SkinDark', 14, 8)                                         # warning sensor beside the windscreen
        blob(ft, side(3.42, 1.0, s, .016), (.045, .026, .032), 'Visor', 10, 7)
        blob(ft, side(2.80, .86, s, .0), (.05, .02, .03), 'MetalDark', 8, 5)
        for x, y in ((15.35, .50), (15.95, .50)):                         # air scoops over the engines
            z = TOP.z(x, y); loft(ft, [[(x + a, s * (y + q), TOP.z(x + a, y) + h) for q, h in ((-.055, -.01), (-.055, k), (.055, k), (.055, -.01))] for a, k in ((0, .055), (.10, .055), (.26, .004))], 'SkinDark', (False, True)); box(ft, (x + .012, s * y, TOP.z(x, y) + .024), (.012, .085, .040), 'Hot')
        for x in (11.9, 14.2, 16.2):                                    # drains and lift points under the trunks
            z = min(p[2] for p in UNDER.row(x, 1)); tube(ft, [(x, s * 1.2, z + .02), (x + .02, s * 1.2, z - .04)], [.012, .008], 'MetalDark', 6)
        for x0, x1 in ((11.84, 13.75),):                                # pylons under the trunks
            loft(ft, [[(x0 + (x1 - x0) * t, s * 1.215 + a * k, z) for a, z in ((-.05, -.66), (.05, -.66), (.05, -.80), (-.05, -.80))] for t, k in ((0, .15), (.08, .8), (.2, 1), (.85, 1), (1, .2))], 'Skin2')
        blade(20.02, s * .10, top(20.02, .10) - .01, 1, .10, .055, .03)
        box(ft, (21.40, s * (float(STING(21.4)[:, 0].max()) - .004), .182), (.09, .016, .040), 'LandingLight', .004)
    for x0, x1, z0_, z1_ in ((10.45, 12.33, .23, -.02), (15.49, 17.38, .17, -.09)):      # and in the tunnel between them
        loft(ft, [[(x0 + (x1 - x0) * t, a * k, z) for a, z in ((-.05, z0_ + .04), (.05, z0_ + .04), (.05, z1_), (-.05, z1_))] for t, k in ((0, .15), (.08, .8), (.2, 1), (.85, 1), (1, .2))], 'Skin2')
    blade(19.96, 0, top(19.98, 0) - .01, 1, .16, .10, .05); blade(19.96, 0, STING(20.0)[-1][1] + .01, -1, .16, .08, .05)
    for y in ls(-.07, .07, 4):                                          # cooling grille on the spine
        box(ft, (15.72, y, top(15.72, y) + .004), (.16, .022, .010), 'MetalDark', .002)
    blob(ft, (15.12, 0, top(15.12, 0) + .004), (.10, .05, .045), 'SkinDark', 12, 7); blob(ft, (8.45, 0, top(8.45, 0)), (.055, .030, .034), 'NavR', 8, 5)
    tube(ft, [(21.88, 0, .172), (21.96, 0, .172)], [.010, .004], 'MetalDark', 8); blob(ft, (21.62, 0, top(21.62, 0) + .004), (.028, .020, .018), 'NavR', 8, 5)
    # gun port in the right wing root extension
    q = [side(x, z, -1) for x, z in ((5.02, .60),)][0]
    loft(ft, [[(x, side(x, .60, -1)[1] - .010 + w * .45 * math.cos(g), .60 + w * math.sin(g)) for g in ls(0, 2 * math.pi, 17)[:-1]] for x, w in ((4.88, .046), (4.94, .062), (5.2, .066), (5.55, .05), (5.8, .015))], 'MetalDark')
    lathe(ft, (4.875, side(4.9, .60, -1)[1] - .010, .60), (-1, 0, 0), [(0, .036), (.05, .034), (.05, .022), (-.05, .020), (-.05, 0)], 'Hot', 16)
    build('Fittings', ft, 'Airframe')

    # ---------------------------------------------------------------- markings
    D = Decals()
    STAR, CODE, BADGE, STENCIL, WARN = (0, 0, .25, .25), (.25, 0, .75, .25), (.75, 0, 1, .25), (0, .25, .25, .3125), (.25, .25, .375, .375)
    for s in (1, -1):
        d = 1 if s > 0 else -1
        D.put(lambda u, v: (14.85 - v, s * 5.6 - u, wing_z(14.85 - v, abs(s * 5.6 - u), 1)), -.60, .60, -.60, .60, STAR, (0, 0, 1), 10, 10)
        D.put(lambda u, v: (14.85 - v, s * 5.6 + u, wing_z(14.85 - v, abs(s * 5.6 + u), -1)), -.60, .60, -.60, .60, STAR, (0, 0, -1), 10, 10)
        fs = lambda x, z: (x, s * (FY + fin_t(x, z)), fin_z(x, z))
        D.put(lambda u, v: fs(16.72 + d * u, 1.95 + v), -.46, .46, -.46, .46, STAR, (0, s, 0), 8, 8)
        D.put(lambda u, v: fs(17.72 + d * u, 3.14 + v), -.22, .22, -.22, .22, BADGE, (0, s, 0), 6, 6)
        D.put(lambda u, v: side(4.55 + d * u * .9, .98 + v, s), -.36, .36, -.18, .18, CODE, (0, s, 0), 14, 8)
        D.put(lambda u, v: side(5.75 + d * u, 1.24 + v, s), -.20, .20, -.05, .05, STENCIL, (0, s, 0), 6, 3)
        wall = lambda x, z: (x, s * (at_z(UNDER, max(x, FRONT), z, 1.3, 1.8) + (F.box_out(min(x, FRONT)) - F.box_out(FRONT))), z)
        D.put(lambda u, v: wall(10.62 + d * u, -.24 + v), -.16, .16, -.16, .16, WARN, (0, s, 0), 4, 4)
        for y in (3.0, 4.6):
            D.put(lambda u, v: (hte(y) - .22 - v, (y - u * d) * s, wing_z(hte(y) - .22 - v, y - u * d, 1)), -.2, .2, -.05, .05, STENCIL, (0, 0, 1), 3, 1)
    build('Decals', D.m, 'Airframe', 60)
    P.save(sys.argv[1], 'rig_su35.json')


def stow_turn(P, A, A1, w1):
    """Axis and angle in degrees of the one turn about P that brings the axle's middle from A towards A1 and lays the axle, level across the jet at first, as close as it can along w1."""
    a = (A - P) / np.linalg.norm(A - P); b = (A1 - P) / np.linalg.norm(A1 - P); w = np.array([0, 1., 0]); k = a @ w
    u = w1 - b * (w1 @ b); u /= np.linalg.norm(u); w1 = b * k + u * math.sqrt(1 - k * k)
    fr = lambda p, q: np.array([p, (r := q - p * (p @ q)) / np.linalg.norm(r), np.cross(p, r) / np.linalg.norm(r)]).T
    R = fr(b, w1) @ fr(a, w).T; g = math.acos(max(-1, min(1, (np.trace(R) - 1) / 2)))
    return tuple(np.array([R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]]) / (2 * math.sin(g))), math.degrees(g), P + b * np.linalg.norm(A - P)


WHEEL_IN, AXLE_IN = (11.814, 1.388, .523), (0, .204, .979)                  # where the main wheel is stowed, and the way its axle then points
STRUT_M = (15.02 - .05, 1.80, .10), (.27, .12, -.02)                       # main leg's strut: end in the bay, and on the leg
NOSE_Z = .55                                                             # height of the stowed nose wheels

if __name__ == '__main__':
    main()
