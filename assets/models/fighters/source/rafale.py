"""Builds the Dassault Rafale (the two-seat B; rafalec.py makes the single-seat C from it) in Blender's Python module. Usage: python rafale.py out.blend

The outer shape is in rafaleshape.py. It and the landing gear follow measurements of a reference model that is not in the repository."""
import math
import sys
import bpy
import numpy as np
from hull import Atlas, use

ATLAS = Atlas(16.4, 5.65, (9.85, .50, 5.62), 1.60, right=False)
CG = 8.5
kit = use(ATLAS, CG)
import rafaleshape as F      # noqa: E402
from rafaleshape import ONE      # noqa: E402
from rings import soften, split, stations      # noqa: E402
from shape_tools import lin      # noqa: E402
from rafaleshape import (BC, BOOM_END, F0, field, FIN0, FIN1, GN, GU, GW, HINGE, IN_Y, JOIN, LIP, NB, NI, NM, NOZ_Y, NOZ_Z, RUD0, RUD1, SH, SIDE, SLAT0, SLAT1, SPLIT, TAIL, TIP, TOP, UW, VW, YR,      # noqa: E402
                         core, fin_hinge, fin_le, fin_t, fin_te, flank, fore, fore_le, fore_te, hle, hte, lo1, outline, row, up1, wall_y, wing_le, wing_te, wing_z)

GROUND = -1.98
FORE_AT = (-.60, .25)                                   # how far the canards' paint is moved on the sheet
EYE, EYE2 = (3.86, 0, .905 if ONE else .965), (5.31, 0, 1.000)            # front and rear seat
foot = lambda x: float(SIDE(x)[0, 1])                   # height at which canopy and spine meet the body
foot_y = lambda x: float(SIDE(x)[0, 0])
CAN0, CAN1, REAR = 2.32, 3.50, 5.84 if ONE else 6.40                     # front of the windscreen, joint between windscreen and canopy, rear end of the canopy
PANE = lambda a, b, lift=.034: [(x, foot(x) + lift) for x in np.linspace(a, b, max(4, int((b - a) * 9)))]
SCREEN = [(2.350, foot(2.35) + .012)] + PANE(2.42, 3.435) + [(3.470, foot(3.47) + .06), (3.476, .9), (3.468, 1.7), (2.345, 1.7)]
CANOPY = [(3.524, foot(3.52) + .07)] + PANE(3.56, 4.80) + [(4.825, foot(4.82) + .07), (4.815, .95), (4.800, 1.7), (3.512, 1.7), (3.520, .95)]
CANOPY2 = [(4.925, foot(4.93) + .07)] + PANE(4.96, 6.00) + [(6.10, foot(6.1) + .07), (6.20, .84), (6.262, 1.02), (6.29, 1.7), (4.900, 1.7), (4.915, .95)]
SILL = [(x, foot(x) + .012) for x in (2.42, 2.6, 2.8, 3.2, 3.6, 4.0, 4.4, 4.8, 5.2, 5.6, 6.0)]      # lower edge of the glass, for the cockpit seen from inside
if ONE:                                                 # one pane that ends in front of a slanting bulkhead
    CANOPY, CANOPY2 = [(3.524, foot(3.52) + .07)] + PANE(3.56, 5.36) + [(5.43, foot(5.43) + .05), (5.56, .74), (5.70, .83), (5.735, .90), (5.74, 1.7), (3.512, 1.7), (3.520, .95)], None
    SILL = [p for p in SILL if p[0] < 5.5]
NW = .285                                               # half width of the nose bay
BN0, BN1, BN2 = 2.90, 4.255, 5.115                      # its front end, the joint between front and rear doors, its rear end
BAY = (7.50, 9.015, 9.64)                                # main bay: front, joint between front and rear door, rear end
MY0, MY1 = .631, 1.370                                  # its inner and outer edge
WING_IN = 2.10                                          # the wing is part of the body's skin as far out as this
FY, FZ, FR, FACE = .715, -.255, .270, 7.36              # engine face at the end of the air duct


def main():
    import parts as P
    from parts import (B, Decals, Mesh, NODES, RIG, Wound, blob, box, build, burner, crew, flip, foil_panel, folding_brace, grid, hinge_open, lathe,
                       left_right, loft, ls, merged, missile, node, orient, piston, seg, side_mesh, track_leg, tube, wheel)
    from mathutils import Matrix, Vector
    bpy.ops.wm.read_factory_settings(use_empty=True)
    node('Rafale'); node('Airframe', 'Rafale'); node('gear', 'Airframe')
    A = lambda *v: np.array(v, float)
    circle = lambda n: ls(0, 2 * math.pi, n + 1)[:-1]
    sq = lambda a, p=.72: (math.copysign(abs(math.cos(a)) ** p, math.cos(a)), math.copysign(abs(math.sin(a)) ** p, math.sin(a)))

    # ---------------------------------------------------------------- body: sheets that share their edges, softened where they join smoothly
    step = lambda x: .06 if x < .5 else .10 if x < 6.6 else .17
    KEEP = (F0, LIP, JOIN, CAN1, REAR, TAIL, 7.37, 11.9)
    XS = sorted({round(x, 4) for x, _ in stations(SIDE, step)} | {round(.003 * 1.9 ** k, 4) for k in range(5)} | set(KEEP))
    XS = [x for i, x in enumerate(XS) if x in KEEP or i == 0 or (min(abs(x - k) for k in KEEP) > .012 and (x - XS[i - 1] > .012 or x < .1))]
    pick = lambda T, k, a, b, sd=-1: [[(x, float(p), float(q)) for p, q in row(T, x, k, sd)] for x in XS if a - 1e-6 <= x <= b + 1e-6]
    spine = lambda c: 'top' if c[2] > lin(c[0], [2, 4, 6, 9, 14], [.45, .85, .80, .56, .47]) or c[0] < 2.3 else 'side'
    side = lambda c: 'top' if c[1] > .42 and c[0] > 3.2 and c[2] > lin(c[0], [3.2, 5, 14], [.42, .36, .12]) else 'side'
    out_ = lambda c: 'top' if c[1] > .5 else 'side'
    low = lambda c: 'side' if c[0] < 5 and c[2] > lin(c[0], [0, .5, 1.5, 3, 5], [-.20, -.22, -.24, -.26, -.20]) else 'bot'
    gap = lambda c: 'Skin2' if JOIN < c[0] < 6.75 else 'Skin'             # inside the gap between body and intake, which shares its place on the paint sheet with the skin outside
    skT, skS, skU, skN, skO, skB = (Wound() for _ in range(6))
    skT.sheet(pick(TOP, 2, 0, TAIL), spine); skS.sheet(pick(SIDE, 2, 0, TAIL), side); skU.sheet(pick(GU, 2, 0, TAIL), lambda c: 'side' if c[0] < 5.5 else out_(c), gap)
    skN.sheet(pick(NM, 2, 0, JOIN), low); skB.sheet(pick(BC, 2, 0, TAIL), low)
    skO.sheet(pick(GW, 1, JOIN, TAIL), 'side', gap); skO.sheet(pick(GN, 2, LIP, TAIL), out_, lambda c: 'Skin2' if c[0] < 6.75 else 'Skin')
    lowO = lambda c: 'side' if c[0] < 7.2 and c[2] > -.66 else 'bot'
    for a, b, sd in ((LIP, 11.9, -1), (11.9, TAIL, 1)):                 # the skin steps in beside the elevon
        skO.sheet(pick(SH, 2, a, b, sd), out_ if a > 8 else lambda c: 'top' if c[0] > 6.9 else 'side'); skB.sheet(pick(UW, 2, a, b, sd), lowO)
    skB.sheet(pick(NB, 2, LIP, TAIL), 'bot'); skB.sheet(pick(VW, 1, JOIN, TAIL), 'bot'); skN.sheet(pick(NI, 2, LIP, JOIN), 'bot')
    E_ = .006
    chord = lambda y, a, b: [a(y) + (b(y) - a(y)) * t for t in (0, .003, .012, .03, .06, .1, .16, .23, .3, .37, .44, .51, .58, .65, .72, .8, .9, 1)]
    behind = lambda y: hle(y) + E_
    shroud = lambda y: hte(y) - .022
    skW, skX = Wound(), Wound()
    for ys, a in ((ls(YR, SLAT0 - E_, 4), wing_le), (ls(SLAT0 - E_, WING_IN, 6), behind)):
        for w, s in ((skW, 1), (skX, -1)):
            w.sheet([[(x[i], y, wing_z(x[i], y, s)) for y, x in ((y, chord(y, a, shroud)) for y in (ys if s > 0 else ys[::-1]))] for i in range(18)], 'top' if s > 0 else 'bot')
    soften([skT, skS, skU, skN, skO, skB, skW, skX], 30)

    hull = Mesh()
    for x in (CAN0, CAN1, REAR):
        split(skT, (x, 0, 0), (1, 0, 0), lambda c: abs(c[0] - x) < .2)
    screen = skT.cut(SCREEN, 'xz', lambda c, n: c.x < CAN1); canopy = skT.cut(CANOPY, 'xz', lambda c, n: CAN1 < c.x < REAR); canopy2 = None if ONE else skT.cut(CANOPY2, 'xz', lambda c, n: CAN1 < c.x < REAR)
    arch = skT.cut([(CAN0, -1), (CAN1, -1), (CAN1, 2), (CAN0, 2)], 'xz'); frame = skT.cut([(CAN1, -1), (REAR, -1), (REAR, 2), (CAN1, 2)], 'xz')
    down = lambda c, n: n.z < -.02 and c.z < -.28
    box_ = lambda a, b, y0, y1: [(a, y0), (b, y0), (b, y1), (a, y1)]
    both_cut = lambda p: merged(skN.cut(p, 'xy', down), skB.cut(p, 'xy', down))
    nose_front, nose_rear = both_cut(box_(BN0, BN1, -.02, NW)), both_cut(box_(BN1, BN2, -.02, NW))
    main_front, main_rear = skB.cut(box_(BAY[0], BAY[1], MY0, MY1), 'xy', down), skB.cut(box_(BAY[1], BAY[2], MY0, MY1), 'xy', down)
    for s in (skT, skS, skU, skN, skO, skB, skW, skX):
        hull.extend(s.rest())
    # edges: the body beside the elevon, the shroud ahead of it, the wing behind the slats
    xs = [x for x in XS if 11.9 <= x <= TAIL]
    v, f = grid([[(x, *map(float, row(SH, x, 1, 1)[-1])), (x, *map(float, row(UW, x, 1, 1)[0]))] for x in xs]); hull.add(v, orient(v, f, lambda c: A(0, 1, 0)), 'Skin2')
    ys = ls(1.30, YR, 7); hi_, lo_ = (np.array(row(T, 11.9, 3, -1)) for T in (SH, UW))
    v, f = grid([[(11.9, y, float(np.interp(y, hi_[:, 0], hi_[:, 1]))) for y in ys], [(11.9, y, float(np.interp(y, lo_[::-1, 0], lo_[::-1, 1]))) for y in ys]]); hull.add(v, orient(v, f, lambda c: A(1, 0, 0)), 'SkinEdge')
    for ys, at, d in ((ls(SLAT0 - E_, WING_IN, 6), behind, -1), (ls(YR, WING_IN, 7), shroud, 1)):
        v, f = grid([[(at(y), y, wing_z(at(y), y, s)) for y in ys] for s in (1, -1)]); hull.add(v, orient(v, f, lambda c: A(d, 0, 0)), 'SkinEdge')
    xs = ls(wing_le(SLAT0), behind(SLAT0), 6); v, f = grid([[(x, SLAT0 - E_, wing_z(x, SLAT0, s)) for x in xs] for s in (1, -1)]); hull.add(v, orient(v, f, lambda c: A(0, 1, 0)), 'SkinEdge')
    # front face of the wedge between intake and body
    pl = lambda T: [np.array([np.interp(t, ls(0, 1, len(q)), q[:, i]) for i in (0, 1)]) for q in (np.array(row(T, JOIN, 2)),) for t in ls(0, 1, 9)]
    v, f = grid([[(JOIN, *map(float, p)) for p in pl(NM)], [(JOIN, *map(float, p)) for p in pl(NI)[::-1]]]); hull.add(v, orient(v, f, lambda c: A(-1, 0, 0)), 'Skin2')

    # ---------------------------------------------------------------- wheel bays
    ROOF_N = -.045
    bayN = merged(nose_front, nose_rear)
    edge_only = lambda pan, near_: [(a, b) for a, b in pan.rim() if near_((np.array(pan.v[a]) + np.array(pan.v[b])) / 2)]
    def bay(pan, to, near_, det=None):
        """Walls along the outline only (not where sheets of the skin meet inside it), and the roof."""
        for a, b in edge_only(pan, near_):
            p, q = pan.v[a], pan.v[b]; hull.add([p, q, tuple(to(q)), tuple(to(p))], [(0, 1, 2, 3)], 'Bay')
        hull.add([tuple(to(p)) for p in pan.v], list(pan.f), 'Bay')
    bay(bayN, lambda p: (p[0] - .05 * (p[0] < BN0 + .01) + .16 * (p[0] > BN2 - .01), p[1], lin(p[0], [BN0, 3.0, BN2], [-.115, ROOF_N, ROOF_N])), lambda c: c[1] > NW - .003 or c[0] < BN0 + .003 or c[0] > BN2 - .003)
    bayM = merged(main_front, main_rear)
    ROOF_M = lambda y: lin(y, [.3, 1.1, 1.5], [-.02, -.02, -.12])
    inside = lambda y: lin(y, [MY0, MY0 + .10, MY1 - .06, MY1], [MY0 - .30, MY0 + .10, MY1 - .06, MY1 + .10])      # wider inside than its opening
    bay(bayM, lambda p: (p[0] + .16 * (p[0] > BAY[2] - .01), inside(p[1]), ROOF_M(inside(p[1]))), lambda c: c[1] < MY0 + .003 or c[1] > MY1 - .003 or c[0] < BAY[0] + .003 or c[0] > BAY[2] - .003)
    det = Mesh()
    for x in ls(3.15, 4.95, 7):
        box(det, (x, .14, ROOF_N - .008), (.026, .28, .016), 'Bay')
    for y, r in ((.262, .009), (.240, .006)):
        tube(det, [(3.1, y, ROOF_N - .024), (4.9, y, ROOF_N - .024)], [r, r], 'Chrome' if r > .008 else 'Rubber', 6)
    for x in ls(7.70, 9.0, 6):
        box(det, (x, .90, -.036), (.026, .80, .030), 'Bay')
    for y, r, m in ((.43, .012, 'Chrome'), (.47, .008, 'Rubber'), (1.36, .009, 'Chrome')):
        tube(det, [(7.62, y, ROOF_M(y) - .045), (9.40, y, ROOF_M(y) - .045)], [r, r], m, 6)
    hull.extend(det)

    # ---------------------------------------------------------------- intakes: splitter plate next to the body, thin lip, duct to the engine face
    sec_ = lambda x, k=2: np.vstack([row(T, x, k)[:-1] for T in (GN, SH, UW, NB, NI)])
    base = sec_(LIP); c0 = A(.80, -.38)
    PLATE = A((.278, -.752, 5.113), (.290, -.740, 5.069), (.314, -.705, 5.032), (.336, -.676, 5.020), (.398, -.562, 5.006), (.457, -.445, 4.995), (.510, -.348, 4.987), (.550, -.280, 4.983), (.600, -.221, 4.984), (.659, -.174, 4.985), (.727, -.138, 4.988), (.828, -.091, 4.994), (.958, -.031, 5.007), (1.064, .008, 5.026), (1.110, .024, 5.041), (1.152, .036, 5.075), (1.175, .043, 5.111))
    CHEEK = A((1.165, -.022, 5.190), (1.204, -.052, 5.180), (1.229, -.110, 5.173), (1.236, -.189, 5.173), (1.224, -.275, 5.174), (1.208, -.358, 5.176), (1.178, -.441, 5.179), (1.130, -.526, 5.183), (1.052, -.616, 5.188), (.966, -.684, 5.194), (.857, -.733, 5.200), (.760, -.756, 5.207), (.659, -.757, 5.216), (.541, -.749, 5.230), (.436, -.724, 5.242), (.392, -.698, 5.262))

    def nearest(p):
        best = (9, None)
        for L in (PLATE, CHEEK):
            for a, b in zip(L, L[1:]):
                t = float(np.clip((p - a[:2]) @ (b - a)[:2] / ((b - a)[:2] @ (b - a)[:2]), 0, 1)); q = a + (b - a) * t; d = math.hypot(*(p - q[:2]))
                if d < best[0]:
                    best = (d, q)
        return best[1]
    tip_ = np.array([nearest(p) for p in base]); front = [(float(x), float(y), float(z)) for y, z, x in tip_]
    d_ = np.roll(base, -1, 0) - np.roll(base, 1, 0); nr = np.c_[d_[:, 1], -d_[:, 0]]; nr /= np.linalg.norm(nr, axis=1)[:, None]
    nr *= np.where(((c0 - base) * nr).sum(1) < 0, -1, 1)[:, None]
    for _ in range(2):                                                  # inward directions, evened out at the corners
        nr = (np.roll(nr, 1, 0) + nr * 2 + np.roll(nr, -1, 0)); nr /= np.linalg.norm(nr, axis=1)[:, None]
    yz = tip_[:, :2]
    skinF = [front, [(x + (LIP - x) * .4, *(np.array((y, z)) * .5 + b * .5)) for (x, y, z), b in zip(front, base)], [(LIP, float(a), float(b)) for a, b in base]]
    away = lambda c: A(0, *(np.array(c[1:]) - c0)); v, f = grid(skinF, close=True); hull.add(v, orient(v, f, away), 'Skin2')
    ins = lambda dx, d: [(x + dx, *map(float, p + n * d)) for (x, _, _), p, n in zip(front, yz, nr)]
    rim_ = [front, ins(-.004, .005), ins(.004, .013)]
    v, f = grid(rim_, close=True); hull.add(v, orient(v, f, lambda c: A(-1, 0, 0)), 'SkinEdge')
    g = np.arctan2(base[:, 1] - c0[1], base[:, 0] - c0[0]); duct = [rim_[-1]]
    for x in (5.32, 5.45, 5.62, 5.85, 6.1, 6.4, 6.7, 6.95, 7.18, FACE):
        k = lin(x, [5.5, 7.25], [0, 1]); k = k * k * (3 - 2 * k); d = lin(x, [5.32, 5.6, 6.2], [.024, .040, .062]); squeeze = lin(x, [5.32, 6.2], [1, .95])
        duct.append([(x, *map(float, (c0 + (p + n * d - c0) * squeeze) * (1 - k) + A(FY + FR * math.cos(q), FZ + FR * math.sin(q)) * k)) for p, n, q in zip(base, nr, g)])
    mid = lambda x: np.mean(min(duct, key=lambda r: abs(np.mean([p[0] for p in r]) - x)), axis=0)
    v, f = grid(duct, close=True); hull.add(v, P.kit.wind(v, f, lambda c: mid(c[0]) - c), 'Duct')
    e = duct[-1]; hull.add(e, orient(e, [tuple(range(len(e)))], lambda c: A(-1, 0, 0)), 'Hot')
    lathe(hull, (FACE - .02, FY, FZ), (-1, 0, 0), [(0, .09), (.07, .075), (.14, .04), (.17, 0)], 'MetalDark', 18)
    for a in circle(17):
        pt = lambda r, b, x: (x, FY + r * math.cos(b), FZ + r * math.sin(b)); q = [pt(.085, a, FACE - .05), pt(.262, a + .05, FACE - .05), pt(.262, a + .28, FACE - .012), pt(.085, a + .30, FACE - .012)]
        hull.add(q, orient(q, [(0, 1, 2, 3)], lambda c: A(-1, 0, 0)), 'MetalDark')

    # ---------------------------------------------------------------- tail end: wall round the nozzles, the narrow web between them, tail boom under the fin
    o = [tuple(p) for T in (TOP, SIDE, GU, GW, GN, SH, UW, NB, VW, BC) for p in row(T, TAIL, 2)[(0 if T is TOP else 1):]]
    loop = [(TAIL, float(a), float(b)) for a, b in o + [(0., float(o[-1][1] + (o[0][1] - o[-1][1]) * t)) for t in ls(0, 1, 8)[1:-1]]]
    hole = lambda r, dx: [(TAIL + dx, NOZ_Y + (y - NOZ_Y) * r / max(math.hypot(y - NOZ_Y, z - NOZ_Z), .01), NOZ_Z + (z - NOZ_Z) * r / max(math.hypot(y - NOZ_Y, z - NOZ_Z), .01)) for _, y, z in loop]
    v, f = grid([loop, hole(.472, .016), hole(.460, -.06)], close=True); hull.add(v, orient(v, f, lambda c: A(1, 0, 0)), 'SkinEdge')
    BOOM = {TAIL - .01: [(0, .565), (.052, .562), (.110, .537), (.151, .476), (.172, .403), (.172, .346), (.166, .307), (.150, .285)], 13.87: [(0, .560), (.048, .558), (.104, .532), (.146, .471), (.160, .396), (.157, .340), (.149, .300), (.132, .276)],
            14.095: [(0, .556), (.045, .553), (.098, .526), (.138, .466), (.148, .394), (.143, .338), (.137, .292), (.115, .268)], 14.465: [(0, .548), (.040, .546), (.088, .518), (.121, .459), (.117, .387), (.100, .338), (.080, .297), (.040, .258)], 14.480: [(0, .542), (.038, .539), (.083, .513), (.114, .457), (.110, .387), (.094, .340), (.074, .301), (.035, .263)]}
    WEB = {TAIL - .01: [(.075, .235), (.285, .205), (.215, .130), (.130, .040), (.075, -.050), (.045, -.145), (.033, -.232), (.040, -.320), (.070, -.405), (.110, -.480), (.165, -.548), (0, -.548)], 13.87: [(.063, .228), (.250, .179), (.187, .130), (.112, .025), (.066, -.060), (.036, -.150), (.026, -.235), (.032, -.322), (.056, -.408), (.085, -.485), (.140, -.548), (0, -.548)],
           14.095: [(.049, .223), (.171, .125), (.121, .060), (.085, .003), (.050, -.070), (.028, -.153), (.018, -.237), (.023, -.320), (.046, -.410), (.070, -.455), (.085, -.488), (0, -.488)]}
    web = Mesh()
    v, f = grid([[(x, *p) for p in BOOM[x] + WEB[x]] for x in (TAIL - .01, 13.87, 14.095)]); web.add(v, orient(v, f, lambda c: A(0, c[1] - (.0 if c[2] > .24 else .0), c[2] - (.40 if c[2] > .24 else -.2)) if c[2] > .24 or c[2] < -.5 else A(0, 1, .2 if c[2] > .17 else 0)), 'Skin2')
    e = [(14.095, *p) for p in WEB[14.095]] + [(14.095, 0, .223)]; web.add(e, orient(e, [tuple(range(len(e)))], lambda c: A(1, 0, 0)), 'SkinEdge')
    end_ = {14.095: (0, .252), 14.465: (0, .245), 14.480: (0, .251)}
    v, f = grid([[(x, *p) for p in BOOM[x] + [end_[x]]] for x in (14.095, 14.465, 14.480)]); web.add(v, orient(v, f, lambda c: A(0, c[1], c[2] - .40)), 'Skin2')
    cap = BOOM[14.480] + [end_[14.480]]; ce = A(0, .395); rec = [[(x, *map(float, ce + (A(*p) - ce) * k)) for p in cap] for x, k in ((14.480, 1), (14.488, .88), (14.44, .84))]
    v, f = grid(rec); web.add(v, orient(v, f, lambda c: A(1, 0, 0)), 'SkinEdge'); web.add(rec[-1], orient(rec[-1], [tuple(range(len(cap)))], lambda c: A(1, 0, 0)), 'MetalDark')
    sl = [[(x, w * p, z) for p, z in ((1, z1), (.93, z1 - .06), (.74, z0 + .055), (.42, z0 + .015), (0, z0))] for x, w, z1, z0 in ((14.10, .125, .30, .234), (14.16, .156, .36, .234), (14.24, .157, .47, .236), (14.37, .140, .43, .236), (14.49, .112, .32, .238))]
    v, f = grid(sl); web.add(v, orient(v, f, lambda c: A(0, c[1], c[2] - .42)), 'Skin2')      # shell under the rear end of the boom
    hull.extend(web)
    build('Hull', hull.both(), 'Airframe', 40)

    def blade(m, x0, x1, z0, a0, a1, z1, y=0, t=.007, mat='Skin2'):
        """Radio aerial: root from x0 to x1 at height z0, tip from a0 to a1 at z1."""
        q = [(x, y + k, z) for k in (t, -t) for x, z in ((x0, z0), (a0, z1), (a1, z1), (x1, z0))]
        m.add(q, orient(q, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)], ((x0 + a1) / 2, y, (z0 + z1) / 2)), mat)

    # ---------------------------------------------------------------- doors
    near = lambda pan, x, y: min(pan.v, key=lambda p: math.dist(p[:2], (x, y)))[2]

    def shrink(leaf, center=False):
        V = A(*leaf.v); lo, hi = V.min(0), V.max(0); m = (lo + hi) / 2; k = 1 - .008 / (hi - lo)
        leaf.v = [(m[0] + (x - m[0]) * k[0], y if center and y < .1 else m[1] + (y - m[1]) * k[1], z) for x, y, z in leaf.v]      # a gap all round
        return leaf
    leaf = shrink(nose_front.slab(.016, 'Bay', skip_center=True), True).both()
    za, zb = near(nose_front, BN0, NW), near(nose_front, BN1, NW)
    hinge_open('GearDoor_NoseFront', (BN0, -NW - .003, za + .002), (BN1 - BN0, 0, zb - za), leaf, 'gear', 96, (0, -1, -.5), dict(recloses=True))      # hinged on the right, shut again once the leg is down
    for sd in (1, -1):
        T, s = left_right(sd)
        leaf = shrink(nose_rear.slab(.014, 'Bay')); leaf.v = [(x, max(y, .004), z) for x, y, z in leaf.v]
        for x in (4.42, 4.95):
            box(leaf, (x, NW - .05, near(nose_rear, x, NW - .05) + .028), (.05, .035, .045), 'GearWhite')
        za, zb = near(nose_rear, BN1, NW), near(nose_rear, BN2, NW)
        hinge_open(f'GearDoor_Nose_{T}', flip((BN1, NW + .003, za + .002), s), (BN2 - BN1, 0, zb - za), side_mesh(leaf, s), 'gear', 92, (0, s, -.5))
        leaf = shrink(main_front.slab(.016, 'Bay'))
        for x in (7.70, 8.30, 8.90):
            pts = [(y, near(main_front, x, y)) for y in ls(MY0 + .06, MY1 - .07, 7)]
            v, f = grid([[(x + dx, y, z + .014 + h) for y, z in pts] for dx, h in ((-.02, 0), (-.012, .014), (.012, .014), (.02, 0))]); leaf.add(v, orient(v, f, lambda c: A((c[0] - x) * 20, 0, 1)), 'Bay')
        za, zb = near(main_front, BAY[0], MY0), near(main_front, BAY[1], MY0)
        hinge_open(f'GearDoor_MainFront_{T}', flip((BAY[0], MY0 - .003, za + .002), s), (BAY[1] - BAY[0], 0, zb - za), side_mesh(leaf, s), 'gear', DOOR_WIDE, (0, -s, -.4), dict(recloses=3.15))
        leaf = shrink(main_rear.slab(.014, 'Bay')); ya, yb = MY0 + .06, MY1 - .06; za, zb = near(main_rear, BAY[2], ya), near(main_rear, BAY[2], yb)
        hinge_open(f'GearDoor_Main_{T}', flip((BAY[2] + .003, ya, za + .004), s), flip((0, yb - ya, zb - za), s), side_mesh(leaf, s), 'gear', DOOR_REAR, (1, 0, -.6))

    # ---------------------------------------------------------------- wings
    tb, G = ('top', 'bot'), .006
    WP = lambda y, x, sd: (x, y, wing_z(x, y, sd))
    wing = Mesh()
    wing.extend(foil_panel(WP, ls(WING_IN, SLAT1 + G, 20), lambda y: hle(y) + G, shroud, 20, tb, ends=(False, True)))
    wing.extend(foil_panel(WP, [SLAT1 + G, TIP], wing_le, shroud, 24, tb, le=True))
    loft(wing, [[(x, y, z + h) for y, h in ((5.19, .002 - t), (5.19, t), (5.34, t), (5.34, .002 - t))] for x, z, t in ((10.78, -.542, .004), (10.82, -.543, .010), (10.89, -.545, .014), (11.16, -.553, .018), (11.45, -.563, .022), (11.90, -.580, .012))], 'Skin2')      # foot of the rail
    # launch rail at the tip
    RAILS = ((10.292, .012, .012, -.607), (10.36, .055, .036, -.606), (10.49, .058, .058, -.605), (10.62, .118, .059, -.603), (10.87, .128, .059, -.600), (11.42, .110, .059, -.592), (11.98, .115, .058, -.583), (12.39, .155, .057, -.577), (12.76, .150, .054, -.571), (12.99, .138, .034, -.568), (13.09, .131, .015, -.566))
    loft(wing, [[(x, y, z + q) for y, q in ((5.42 - w, -h * .35), (5.42 - w * .75, -h * .85), (5.42 - w * .35, -h), (5.426, -h * .97), (5.430, 0), (5.426, h * .97), (5.42 - w * .35, h), (5.42 - w * .75, h * .85), (5.42 - w, h * .35))] for x, w, h, z in RAILS], 'Skin2')
    for z0 in (-.540, -.632):
        loft(wing, [[(x, y, z0 + dz + h) for y, h in ((5.424, 0), (5.424, .034), (5.436, .034), (5.436, 0))] for x, dz in ((10.73, -.016), (12.76, .008))], 'MetalDark')
    for x in (10.86, 11.10, 12.10):
        box(wing, (x, 5.405, -.598 + (x - 10.9) * .014), (.10, .035, .122), 'Metal', .006)
    lathe(wing, (10.42, 5.40, -.606), (-1, 0, 0), [(0, .046), (.06, .036), (.12, .014), (.13, 0)], 'NavL', 12)

    def fairing(y, w, table, m=None):
        """Boat-shaped housing under the wing over the drive of an elevon: (x, height of its lowest point)."""
        loops = []
        for x, k, lo in table:
            zt = wing_z(min(x, wing_te(y) - .01), y, -1) + .014; h = max(.004, zt - lo)
            loops.append([(x, y + w * k * math.cos(q), zt - h * abs(math.sin(q)) ** .8 if math.sin(q) < -1e-6 else zt) for q in circle(18)])
        loft(m or wing, loops, 'Skin', uv='bot')
    fairing(3.744, .070, ((10.40, .10, -.464), (10.50, .45, -.505), (10.62, .66, -.568), (10.85, .80, -.650), (11.07, .92, -.715), (11.31, 1, -.748), (11.57, .97, -.752), (11.75, .92, -.735), (11.905, .80, -.700)))
    def pylon(m, y, a, b, lo, w, lead=.30, tail=.12, top=None):
        """Weapon pylon from station a to b with its lower edge along `lo`, sharp in front and at the rear."""
        loops = []
        for t in (0, .02, .05, .1, .18, .3, .5, .7, .82, .92, .97, 1):
            x = a + (b - a) * t; k = max(.08, min(1, math.sqrt(t / .16), math.sqrt((1 - t) / .20))); zl = lin(x, *zip(*lo)); under = (top(x) if top else wing_z(max(x, wing_le(y) + .03), y, -1) + .014)
            zt = min(under, zl + .02 + (x - a) / lead * (under - zl)) if x < a + lead else min(under, zl + .02 + (b - x) / tail * (under - zl)); q = min(.02, (zt - zl) / 3)
            loops.append([(x, y - w * k, zt), (x, y - w * k, zl + q), (x, y - w * k * .6, zl), (x, y + w * k * .6, zl), (x, y + w * k, zl + q), (x, y + w * k, zt)])
        loft(m, loops, 'Skin2')

    # pylons
    for y, a, b, l0, l1, w, lead in ((2.20, 8.11, 11.33, -.505, -.565, .033, .16), (4.375, 10.45, 11.645, -.630, -.650, .045, .06), (3.315, 9.54, 11.47, -.640, -.680, .040, .26)):
        pylon(wing, y, a, b, [(a, l0), (b, l1)], w, lead, .08)
        n = 3 if b - a > 1.5 else 2
        for x in ls(a + (b - a) * .23, b - (b - a) * .16, n):           # sway braces
            box(wing, (x, y, lin(x, [a, b], [l0, l1]) + .006), (.085, .120, .022), 'Metal', .005); box(wing, (x, y, lin(x, [a, b], [l0, l1]) + .030), (.03, .10, .03), 'MetalDark', .005)
    slat = Mesh()
    for a, b in ((SLAT0, 3.46), (3.468, SLAT1)):
        slat.extend(foil_panel(WP, ls(a + G * .3, b - G * .3, 9), wing_le, hle, 12, tb, le=True))
    fp = foil_panel(fore, [0, .06, .14, .25, .37, .5, .63, .76, .87, .94, .975, .992, 1], fore_le, fore_te, 22, tb, le=True)
    away = {m: (lambda x, y, z, m=m: (lambda a, b: (a / ATLAS.ATLAS, 1 - b / ATLAS.ATLAS))(*ATLAS.atlas(m, x + FORE_AT[0], abs(y) + FORE_AT[1], z))) for m in tb}
    fp.uv = [away.get(u, u) for u in fp.uv]                             # moved to a free place on the paint sheet, as the body lies below it
    for a in (.45, .75):                                                # static wicks
        x = fore_te(a); q = fore(a, x, 0); tube(fp, [(x - .02, q[1], q[2]), (x + .09, q[1], q[2] - .004)], [.004, .002], 'Rubber', 4)
    CP0 = fore(0, 6.02, 0); CP1 = (6.02, 2.4, CP0[2] + (2.4 - CP0[1]) * .0975)

    # ---------------------------------------------------------------- fin on the spine
    fu, FP = ('fin', 'finR'), lambda z, x, sd: (x, sd * fin_t(x, z), z)
    fin = Mesh()
    fin.extend(foil_panel(FP, [FIN0, RUD0 - G], fin_le, fin_te, 24, fu, le=True))
    fin.extend(foil_panel(FP, [RUD0 - G, .65, .70, .75, .8, .9, 1, 1.1, 1.2, 1.35] + ls(1.5, RUD1 + G, 8), fin_le, lambda z: fin_hinge(z) - G, 20, fu, le=True))
    fin.extend(foil_panel(FP, [RUD1 + G, 2.6, 2.75, 2.88, 2.90, 2.92, 2.94, 2.97, 3, 3.05, 3.10, 3.13, FIN1], fin_le, fin_te, 24, fu, le=True))
    rud = foil_panel(FP, ls(RUD0 + G, RUD1 - G, 13), lambda z: fin_hinge(z) + G, fin_te, 9, fu, bulge=True)
    for z in (1.0, 1.5, 2.0):                                           # static wicks
        x = fin_te(z); tube(rud, [(x - .02, 0, z), (x + .11, 0, z + .01)], [.004, .002], 'Rubber', 4)
    loft(fin, [[(x, y, z) for y, z in ((-.085, .55), (-.085, .612), (-.045, .625), (.045, .625), (.085, .612), (.085, .55))] for x in (10.75, 13.05)], 'Skin2')      # foot
    loft(fin, [[(x, w * a, z + h * b) for a, b in ((-1, -.72), (-.86, -1), (.86, -1), (1, -.72), (1, .72), (.86, 1), (-.86, 1), (-1, .72))] for x, w, h, z in ((13.430, .040, .070, 2.640), (13.445, .058, .098, 2.640), (13.475, .083, .114, 2.640), (13.52, .096, .119, 2.639), (15.195, .096, .118, 2.605), (15.212, .085, .106, 2.604))], 'Skin2')      # housing of the electronics near the top
    loft(fin, [[(x, w * a, z) for a, z in ((-1, 2.49), (1, 2.49), (1, zt), (-1, zt))] for x, w, zt in ((15.20, .080, 2.63), (15.29, .034, 2.63), (15.32, .010, 2.59))], 'MissileNose')
    box(fin, (15.23, 0, 2.67), (.05, .10, .06), 'MissileNose', .008); tube(fin, [(14.94, 0, 2.745), (14.98, 0, 2.752), (15.27, 0, 2.752)], [.012, .030, .030], 'Skin2', 12); lathe(fin, (15.268, 0, 2.752), (1, 0, 0), [(0, .028), (.018, .024), (.030, .012), (.032, 0)], 'NavR', 12)
    for s in (1, -1):
        loft(fin, [[(x, s * y, z) for y, z in ((.0, z0), (fin_t(max(x, fin_le(z0) + .03), z0) + .006, z0), (fin_t(max(x, fin_le(z1) + .03), z1) + .006, z1), (.0, z1))] for x, z0, z1 in ((12.64, 1.900, 1.925), (12.68, 1.880, 1.985), (12.87, 1.985, 2.080), (12.91, 2.030, 2.072))], 'FormationLight')
        q = [(13.725, .03), (13.735, .155), (14.005, .155), (13.985, .03)]; lp = [[(x, s * y, 2.240 + h) for x, y in q] for h in (.006, -.006)]; c = A(13.86, s * .09, 2.24)
        v, f = grid(lp, close=True); fin.add(v, orient(v, f, lambda p: p - c), 'Skin2')
        for l_, d in zip(lp, (1, -1)):
            fin.add(l_, orient(l_, [(0, 1, 2, 3)], lambda p: A(0, 0, d)), 'Skin2')
        loft(fin, [[(x, s * (.022 + h * a), 2.235 + b * .022) for a, b in ((0, -1), (1, -.6), (1, .6), (0, 1))] for x, h in ((13.76, .004), (13.80, .018), (13.88, .018), (13.915, .004))], 'Skin2')
        loft(fin, [[(x, s * y, z) for y, z in ((.09, 2.552), (.09 + w, 2.552), (.09 + w, 2.672), (.09, 2.672))] for x, w in ((14.49, .006), (14.54, .042), (14.56, .042), (14.61, .006))] if s > 0 else [[(x, s * y, z) for y, z in ((.09, 2.572), (.09 + w, 2.572), (.09 + w, 2.680), (.09, 2.680))] for x, w in ((13.86, .006), (13.90, .040), (13.93, .040), (13.97, .006))], 'MetalDark')
    build('Fin', fin, 'Airframe', 40)
    a, b = (fin_hinge(RUD0), 0, RUD0), (fin_hinge(RUD1), 0, RUD1)
    node('Rudder_hinge', 'Airframe', a, tuple(A(*b) - A(*a)), (-1, 0, 0)); build('Rudder', rud, 'Rudder_hinge', 40)
    RIG['Rudder'] = dict(axis='local X', min_deg=-28, max_deg=28, positive='trailing edge right')

    # ---------------------------------------------------------------- engines: ten nozzle flaps with dark seals between them
    eng = Mesh(); NF = 10
    out = [(13.690, .418), (13.74, .405), (13.80, .390), (13.90, .360), (14.00, .328), (14.10, .298), (14.170, .277)]
    inn_ = [(13.60, .372), (13.72, .340), (13.90, .272), (14.05, .268), (14.172, .262)]
    lathe(eng, (0, NOZ_Y, NOZ_Z), (1, 0, 0), [(13.52, .458), (13.60, .466), (13.638, .464), (13.642, .446), (13.70, .438), (13.702, .420), (13.66, .410)], 'MetalDark', 48)
    for a in (0, 90, 180, 270, 45, 135, 225, 315):
        a = math.radians(a + 22.5); box(eng, (13.645, NOZ_Y + .452 * math.cos(a), NOZ_Z + .452 * math.sin(a)), (.04, .022, .09), 'Metal', .004, Matrix.Rotation(a, 3, 'X'))
    for k in range(NF):
        g0 = 2 * math.pi * (k + .5) / NF; P_ = lambda x, r, q: (x, NOZ_Y + r * math.cos(g0 + q), NOZ_Z + r * math.sin(g0 + q)); hw = lambda i: .292 + .0030 * i; away_ = lambda c: A(0, c[1] - NOZ_Y, c[2] - NOZ_Z)
        rows = [[P_(x, r + d, q) for q, d in ((-hw(i), -.014), (-hw(i), .000), (-hw(i) * .55, .005), (0, .006), (hw(i) * .55, .005), (hw(i), .000), (hw(i), -.014))] for i, (x, r) in enumerate(out)]
        v, f = grid(rows); eng.add(v, orient(v, f, away_), 'NozzleOuter')
        rows = [[P_(x, r - .012, q) for q in (.24, math.pi / NF, 2 * math.pi / NF - .24)] for x, r in out]; v, f = grid(rows); eng.add(v, orient(v, f, away_), 'Hot')
        x_, r_ = out[-1]; e = [P_(x_, r_ + .006, 0), P_(x_, r_, hw(6)), P_(x_, r_ - .014, hw(6)), P_(x_, r_ - .014, -hw(6)), P_(x_, r_, -hw(6))]; eng.add(e, orient(e, [tuple(range(5))], lambda c: A(1, 0, 0)), 'NozzleOuter')
        for q in (-.16, .16):                                           # ribs along each flap
            loft(eng, [[P_(x, r + h, q + p) for p, h in ((-.020, .002), (-.012, .011), (.012, .011), (.020, .002))] for x, r in ((13.70, .4155), (13.80, .390), (13.95, .344))], 'NozzleOuter')
        for lo_, hi_, lift, m_ in ((-.285, .285, 0, 'NozzleInner'), (.25, 2 * math.pi / NF - .25, .010, 'Hot')):
            v, f = grid([[P_(x, r + lift, q) for q in ls(lo_, hi_, 5)] for x, r in inn_]); eng.add(v, orient(v, f, lambda c: -away_(c)), m_)
    lathe(eng, (0, NOZ_Y, NOZ_Z), (1, 0, 0), [(14.160, .270), (14.173, .264), (14.14, .258)], 'NozzleInner', 48)
    burner(eng, 13.62, NOZ_Y, NOZ_Z, .374, 1.1)

    # ---------------------------------------------------------------- left and right copies, control surfaces
    for sd in (1, -1):
        T, s = left_right(sd)
        w = Mesh().extend(side_mesh(wing, s)); w.m = [('NavG' if s < 0 else 'NavR') if q == 'NavL' else q for q in w.m]
        build(f'Wing_{T}', w, 'Airframe', 40)

        def control(name, a, b, mesh, lim, note):
            a, b = flip(a, s), flip(b, s); d = A(*b) - A(*a); d = d if d[1] < 0 else -d      # + rotation = trailing edge down
            node(name + '_hinge', 'Airframe', a, tuple(d), (0, 0, 1)); build(name, side_mesh(mesh, s), name + '_hinge', 40)
            RIG[name] = dict(axis='local X', min_deg=-lim, max_deg=lim, positive=note)
        te, mid_ = 'trailing edge down', lambda x, y: (x, y, wing_z(x, y, 0))
        move = lambda a, b, n: foil_panel(WP, ls(a, b, n), lambda y: HINGE + G, wing_te, 9, tb, bulge=True)
        control(f'Elevon_Inner_{T}', mid_(HINGE, IN_Y + .008), mid_(HINGE, SPLIT), move(IN_Y + .008, SPLIT - .004, 14), 24, te)
        outer_ = move(SPLIT + .004, 5.245, 12); fairing(3.744, .066, ((11.940, .80, -.695), (12.10, .76, -.678), (12.30, .60, -.640), (12.48, .40, -.592), (12.62, .18, -.545), (12.68, .05, -.515)), outer_)
        control(f'Elevon_Outer_{T}', mid_(HINGE, SPLIT), mid_(HINGE, 5.245), outer_, 24, te)
        control(f'LEFlap_{T}', mid_(hle(SLAT0), SLAT0), mid_(hle(SLAT1), SLAT1), slat, 20, 'leading edge UP (use negative to droop)')
        control(f'Canard_{T}', CP0, CP1, fp, 30, te)
        m = Mesh(); tube(m, [(CP0[0], 1.17, CP0[2]), (CP0[0], 1.30, CP0[2])], [.026, .026], 'MetalDark', 14); build(f'CanardShaft_{T}', side_mesh(m, s), 'Airframe')
        build(f'Engine_{T}', side_mesh(eng, s), 'Airframe', 40); node(f'Exhaust_{T}', 'Airframe', flip((14.17, NOZ_Y, NOZ_Z), s))

    # ---------------------------------------------------------------- canopy and cockpit: one or two seats under one long canopy that opens to the right
    build('WindscreenFrame', arch.slab(.020, 'CockpitDark', skip_center=True).both(), 'Airframe')
    build('Windscreen', screen.outer('Glass', uv=False).both(), 'Airframe', 180)
    CX = 4.6 if ONE else 4.9
    node('canopy', 'Airframe', (CX, -foot_y(CX) + .01, foot(CX) + .01), (-1, 0, 0))
    build('CanopyFrame', frame.slab(.022, 'CockpitDark', skip_center=True).both(), 'canopy')
    build('CanopyGlass', (canopy if ONE else merged(canopy, canopy2)).outer('Glass', uv=False).both(), 'CanopyFrame', 180)
    RIG['CanopyFrame'] = dict(axis='local X', open_deg=48)
    deck = ([4.46, 4.56, 5.84], [.03, .56, .60]) if ONE else ([4.62, 4.74, 6.02, 6.10, 6.4], [.03, .03, .03, .55, .60])      # behind the front seat
    floor, ck, rows = (lambda x: lin(x, [2.40, 2.72, 2.86] + deck[0], [.42, .36, .03] + deck[1])), Mesh(), []
    for x in seg((2.37, 3.45, 12), (3.50, REAR - .04, 28)):
        y, z = foot_y(x), foot(x); fl = min(floor(x), z - .05); low_ = fl < .3
        rows.append([(x, max(y - .012, .01), z + .006), (x, max(y - .032, .008), z - .04), (x, max(.006, y - (.05 if low_ else .055)), min(.40, z - .05) if low_ else z - .048), (x, max(.005, y - .10), fl), (x, 0, fl)])
    v, f = grid(rows); ck.add(v, orient(v, f, lambda c: A(0, -c[1], .5 if c[2] < floor(c[0]) + .05 else 0)), 'CockpitDark')
    for q, d in ((rows[0], 1), (rows[-1], -1)):
        pts = q + [(q[0][0], 0, q[0][2])]; ck.add(pts, orient(pts, [tuple(range(6))], lambda c: A(d, 0, 0)), 'CockpitDark')
    ck = ck.both()

    def some(mesh, keep):
        r = Mesh(); r.v = list(mesh.v)
        for k, q in enumerate(mesh.f):
            if keep(np.mean([mesh.v[i] for i in q], axis=0)):
                r.f.append(mesh.f[k]); r.m.append(mesh.m[k]); r.uv.append(mesh.uv[k]); r.n.append(mesh.n[k])
        return r

    def fit(p):
        x, y, z = p; y *= lin(x, [2.4, 2.9, 3.3], [.60, .74, .86]); return x, y, min(z, up1(x, y) - (.062 if ONE else .050)) if x < 3.5 or ONE else z
    one, pilot = crew(EYE)
    if ONE:
        pilot = pilot.moved(lambda p: (p[0], p[1], min(p[2], up1(p[0], p[1]) - .055)))
    ck.extend(some(one, lambda c: c[0] < 4.64).moved(fit))
    if ONE:                                             # avionics behind the seat and the arch that stiffens the canopy inside
        box(ck, (4.80, 0, .66), (.50, .46, .20), 'CockpitDark', .04); box(ck, (4.79, 0, .772), (.38, .32, .035), 'Cockpit', .012)
        for y in (-.12, .12):
            tube(ck, [(4.52, y, .58), (4.60, y, .84)], [.015, .015], 'Metal', 8)
        box(ck, (5.36, 0, .645), (.46, .40, .06), 'CockpitDark', .02)
        hoop = Mesh(); zt = up1(4.66, 0) - .060; z0 = foot(4.30) + .02
        for off, r, mat in ((0, .026, 'CockpitDark'), (.055, .016, 'CockpitDark')):
            pts = []
            for a in ls(0, math.pi / 2, 14):
                z = z0 + (zt - z0) * math.sin(a); x = 4.30 + (z - z0) / (zt - z0) * .36 + off; q = F.hits(np.array(row(TOP, x, 4)), 1, min(z, up1(x, 0) - .056 - .35 * off)); pts.append((x, max(0., float(q.max()) * (.92 - 2.2 * off) - .034) if len(q) else 0., min(z, up1(x, 0) - .056 - .35 * off)))
            pts = [p for p in pts if p[1] > .02] + [(pts[-1][0], 0, pts[-1][2])]
            tube(hoop, pts, [r] * len(pts), mat, 8)
        build('CanopyArch', hoop.both(), 'CanopyFrame')
    else:
        two, second = crew(EYE2, hud=False)
        ck.extend(some(two, lambda c: 4.44 < c[0] < 6.20).moved(lambda p: (p[0], p[1] * .86, p[2]))); pilot.extend(some(second, lambda c: c[0] > 4.42))
        box(ck, (4.62, 0, .56), (.16, .60, .34), 'CockpitDark', .03)        # rear instrument panel's housing and shade
        v, f = grid([[(x, .30 * u, z - .06 * u * u) for u in ls(-1, 1, 9)] for x, z in ((4.50, .760), (4.66, .775), (4.74, .760))]); ck.add(v, orient(v, f, lambda c: A(0, 0, 1)), 'Rubber')
        box(ck, (6.10, 0, .66), (.44, .52, .20), 'CockpitDark', .04); box(ck, (6.08, 0, .775), (.34, .38, .04), 'Cockpit', .012)
        for y in (-.13, .13):
            tube(ck, [(5.90, y, .50), (6.12, y, .90)], [.016, .016], 'Metal', 8)
    xb = REAR - .05; q = [(xb, float(y) * .97, float(z) - .012) for y, z in row(TOP, xb, 2)]; q += [(x, -y, z) for x, y, z in q[-1:0:-1]]      # bulkhead that closes the cockpit under the spine
    ck.add(q, orient(q, [tuple(range(len(q)))], lambda c: A(-1, 0, 0)), 'CockpitDark')
    build('Cockpit', ck, 'Airframe', 40)
    node('PilotEye', 'Airframe', EYE); build('Pilot', pilot, 'Airframe', 50)

    # ---------------------------------------------------------------- main gear: swings forward about one slanting pin, which turns the wheel so that it ends up lying flat under the intake duct
    R, W = .40, .235
    PV, AX = A(9.5815, 1.0034, -.5498), A(9.430, 1.232, GROUND + R)
    axis, deg, stow = stow_turn(PV, AX, A(*WHEEL_IN), A(*AXLE_IN)); print('main leg turns', round(deg, 1), 'wheel stowed at', np.round(stow, 3))
    FT = A(9.432, .985, AX[2]); d_l = FT - PV
    at = lambda t, dx=0, dy=0: tuple(PV + d_l * t + (dx, dy, 0))
    mg = Mesh(); k_ = A(*axis)
    tube(mg, [tuple(PV - k_ * .125), tuple(PV + k_ * .125)], [.050, .050], 'GearWhite', 16); tube(mg, [tuple(PV - k_ * .15), tuple(PV + k_ * .15)], [.030, .030], 'MetalDark', 12)      # the pin it turns on
    tube(mg, [at(-.02), at(.08), at(.30), at(.52)], [.062, .084, .082, .080], 'GearWhite', 20); tube(mg, [at(.505), at(.55)], [.098, .098], 'GearWhite', 20)
    tube(mg, [at(.54), at(.62), at(.82)], [.086, .090, .076], 'GearWhite', 20); tube(mg, [at(.815), at(.835)], [.084, .084], 'MetalDark', 18)
    tube(mg, [at(.82), at(.93)], [.054, .054], 'Chrome', 16); tube(mg, [at(.90), at(.93), at(1.055)], [.070, .078, .074], 'GearWhite', 18)
    tube(mg, [tuple(FT - (0, .02, 0)), tuple(AX - (0, .040, 0))], [.056, .048], 'GearWhite', 16)
    lathe(mg, tuple(AX - (0, .132, 0)), (0, 1, 0), [(0, .05), (0, .160), (.045, .160), (.045, .05)], 'MetalDark', 24)
    for q in (-.045, .045):                                             # torque links ahead of the leg
        tube(mg, [at(.84, -.055, q * 1.0), at(.925, -.300, q * .45)], [.019, .014], 'GearWhite', 8); tube(mg, [at(.925, -.300, q * .45), at(1.005, -.055, q)], [.014, .019], 'GearWhite', 8)
    for t, dx, w in ((.84, -.055, .060), (.925, -.300, .030), (1.005, -.055, .060)):
        tube(mg, [at(t, dx, -w), at(t, dx, w)], [.021, .021], 'MetalDark', 10)
    box(mg, at(.68, .150, -.01), (.14, .06, .05), 'GearWhite', .012); box(mg, at(.79, .145, -.01), (.13, .06, .05), 'GearWhite', .012); tube(mg, [at(.66, .185, -.01), at(.81, .185, -.01)], [.026, .026], 'MetalDark', 12)      # bracket behind the leg
    for dy in (-.030, .034):                                            # hydraulic lines
        tube(mg, [at(.05, .070, dy), at(.30, .087, dy), at(.52, .112, dy * .8), at(.70, .108, dy * 1.6), at(.95, .088, dy * 1.2)], [.009] * 5, 'Rubber', 6)
    tube(mg, [at(.412, -.037, -.040), at(.412, -.037, .040)], [.036, .036], 'GearWhite', 12)      # lug for the drag brace
    mw = Mesh(); wheel(mw, tuple(AX), R, W, .215, 9)
    for sd in (1, -1):
        T, s = left_right(sd); n = f'Gear_Main_{T}'; fx = lambda v_: tuple(v_) if s > 0 else (-v_[0], v_[1], -v_[2])
        hinge_open(n, flip(PV, s), fx(axis), side_mesh(mg, s), 'gear', deg, tuple(np.array(flip(stow, s)) - np.array(flip(AX, s)))); track_leg(n)
        node(f'Wheel_Main_{T}_axle', n, flip(AX, s), (0, -1, 0)); build(f'Wheel_Main_{T}', side_mesh(mw, s), f'Wheel_Main_{T}_axle')
        folding_brace(n, flip(BR_F, s), flip(at(.412, -.037), s), flip(BR_BEND, s), .026)

    # ---------------------------------------------------------------- nose gear: twin wheels, folds straight forward
    r, w_ = .190, .130
    NP_, NA = A(4.800, 0, -.215), A(4.770, 0, GROUND + r)
    N = lambda z, dx=0, dy=0: (NP_[0] + (NA[0] - NP_[0]) * (NP_[2] - z) / (NP_[2] - NA[2]) + dx, dy, z); ng = Mesh()
    tube(ng, [tuple(NP_ + (0, -.225, 0)), tuple(NP_ + (0, .225, 0))], [.032, .032], 'GearWhite', 14)
    for q in (-1, 1):
        tube(ng, [tuple(NP_ + (0, q * .19, 0)), N(-.60, 0, q * .050)], [.030, .028], 'GearWhite', 10)
    tube(ng, [N(-.18), N(-.40), N(-1.02)], [.046, .062, .062], 'GearWhite', 18); tube(ng, [N(-1.00), N(-1.10), N(-1.30), N(-1.34)], [.076, .086, .086, .070], 'GearWhite', 20)
    tube(ng, [N(-1.34), N(-1.375)], [.092, .092], 'MetalDark', 20); tube(ng, [N(-1.37), N(-1.60)], [.045, .045], 'Chrome', 16); tube(ng, [N(-1.55), N(-1.60), N(NA[2] - .045)], [.054, .060, .056], 'GearWhite', 16)
    for q in (-1, 1):
        box(ng, N(-1.065, -.055, q * .125), (.095, .085, .23), 'GearWhite', .014, Matrix.Rotation(math.radians(9), 3, 'Y'))      # boxes on both sides of the leg
        tube(ng, [N(-.90, -.04, q * .050), N(-.90, -.055, q * .150)], [.026, .026], 'GearWhite', 10); tube(ng, [N(-1.245, -.02, q * .06), N(-1.245, -.02, q * .235)], [.034, .030], 'MetalDark', 14)      # steering motor
        tube(ng, [N(-1.385, .055, q * .040), N(-1.505, .285, q * .022)], [.018, .015], 'GearWhite', 8); tube(ng, [N(-1.625, .045, q * .040), N(-1.505, .285, q * .022)], [.018, .015], 'GearWhite', 8)      # torque links behind the leg
        tube(ng, [N(-1.19, -.075, q * .085), N(-1.19, -.105, q * .085)], [.036, .046], 'MetalDark', 14, (True, False)); lathe(ng, N(-1.19, -.106, q * .085), (-1, 0, 0), [(-.012, .044), (.003, .028), (.007, 0)], 'LandingLight', 14)
    for z, dx, w in ((-1.385, .055, .056), (-1.505, .285, .036), (-1.625, .045, .056)):
        tube(ng, [N(z, dx, -w), N(z, dx, w)], [.021, .021], 'MetalDark', 10)
    tube(ng, [N(-1.21, .04), N(-1.215, .150)], [.056, .034], 'GearWhite', 12); tube(ng, [N(-1.215, .155, -.045), N(-1.215, .155, .045)], [.036, .036], 'MetalDark', 12)      # lug for the drag strut
    tube(ng, [tuple(NA - (0, .205, 0)), tuple(NA + (0, .205, 0))], [.032, .032], 'MetalDark', 14)
    for dy in (-.045, .045):
        tube(ng, [N(-.40, .060, dy), N(-.95, .078, dy), N(-1.32, .100, dy * 1.3)], [.008] * 3, 'Rubber', 6)
    nw = Mesh()
    for q in (-1, 1):
        wheel(nw, tuple(NA + (0, q * .137, 0)), r, w_, .105, 8)
    LN = math.dist(NP_, NA)
    hinge_open('Gear_Nose', tuple(NP_), (0, -1, 0), ng, 'gear', 90 - math.degrees(math.atan2(NP_[0] - NA[0], NP_[2] - NA[2])) + math.degrees(math.asin((NOSE_Z - NP_[2]) / LN)), (-1, 0, .3)); track_leg('Gear_Nose')
    node('Wheel_Nose_axle', 'Gear_Nose', tuple(NA), (0, -1, 0)); build('Wheel_Nose', nw, 'Wheel_Nose_axle')
    piston('Gear_Nose', (5.150, 0, -.300), N(-1.215, .155), .030, reach=(.62, .92))

    # ---------------------------------------------------------------- missiles for the model on its own; the game hides them and hangs the chosen loadout instead
    mica = missile(3.10, .080, .42, (1.05, 1.30, .50, .075, .115), (2.72, .26, .14, .13, .10), 'MissileBody', 'MissileNose', None)
    seeker = missile(3.10, .080, .12, (1.05, 1.30, .50, .075, .115), (2.72, .26, .14, .13, .10), 'MissileBody', 'MissileNose', 'Glass9')
    rack = Mesh()
    for s in (1, -1):
        for body, (x, y, z), rise in STORES:
            rack.extend({'A': mica, 'W': seeker}[body].moved(lambda p: (p[0] + x, (p[1] + y) * s, p[2] + z - p[0] * rise)))
    build('Missiles', rack, 'Airframe')

    # ---------------------------------------------------------------- arrestor hook under the tail
    HP, HE = A(11.92, 0, -.725), A(13.44, 0, -.655); u = (HE - HP) / np.linalg.norm(HE - HP); Lh = float(np.linalg.norm(HE - HP)); hk = Mesh(); at = lambda a, y=0, z=0: tuple(HP + u * a + (0, y, z))
    tube(hk, [at(0, -.05), at(0, .05)], [.026, .026], 'MetalDark', 12); tube(hk, [at(0), at(.15), at(Lh)], [.026, .020, .018], 'Metal', 12); tube(hk, [at(Lh - .10), at(Lh)], [.026, .026], 'MetalDark', 12)
    tube(hk, [at(Lh, 0), at(Lh + .04, 0, -.012), at(Lh + .052, 0, -.040), at(Lh + .02, 0, -.062)], [.026, .026, .022, .012], 'MetalDark', 10)
    low = lambda a: min(HP[2] + (x - HP[0]) * -math.sin(a) + (z - HP[2]) * math.cos(a) for x, _, z in hk.v)
    hinge_open('TailHook', tuple(HP), (0, -1, 0), hk, 'Airframe', next((d / 4 for d in range(280) if low(math.radians(d / 4)) < GROUND + .04), 62), (0, 0, -1))

    # ---------------------------------------------------------------- fittings
    ft = Mesh()
    loft(ft, [[(x, y, z) for y, z in ((-.072, lo1(x, 0) + .02), (-.072, zb), (.072, zb), (.072, lo1(x, 0) + .02))] for x, zb in ((11.30, -.722), (11.51, -.760), (11.80, -.780), (11.88, -.780), (11.90, -.760))], 'Skin2')      # housing of the hook's pivot
    pylon(ft, 0, 6.64, 9.72, [(6.64, -.795), (7.2, -.810), (9.72, -.850)], .032, .08, .06, top=lambda x: lo1(x, 0) + .015)
    for x in (7.22, 7.72, 8.9, 9.4):
        box(ft, (x, 0, lin(x, [6.64, 9.72], [-.800, -.850]) + .008), (.085, .115, .022), 'Metal', .005)
    for s in (1, -1):
        # roots of the canards
        loft(ft, [[(x, s * y, z) for y, z in ((1.12, z0), (y1, z0 + .012), (y1, z1), (1.12, z1 + .01))] for x, y1, z0, z1 in ((4.975, 1.200, .246, .336), (5.090, 1.365, .248, .332), (5.150, 1.408, .254, .331), (5.265, 1.396, .250, .332), (5.60, 1.322, .246, .330), (5.95, 1.258, .246, .327))], 'Skin2')
        # rails for missiles along the trunk's lower corner
        R3 = Matrix.Rotation(math.radians(41) * s, 3, 'X')
        for (xa, xb, w, h, k) in ((9.16, 11.20, .055, .070, 0),):
            sec4 = [(9.02, .10, 1.330, -.520), (9.18, .75, 1.350, -.560), (9.31, 1, 1.366, -.575), (9.50, 1, 1.366, -.577), (10.92, 1, 1.336, -.545), (11.04, .95, 1.327, -.532), (11.14, .80, 1.318, -.515), (11.30, .35, 1.300, -.490)]
            loops = []
            for x, k, y, z in sec4:
                p = [Vector((0, a * k, b * (k if b < 0 else 1))) for a, b in ((-.045, -.095), (.045, -.095), (.045, .09), (-.045, .09))]; loops.append([(x, *(np.array([y * s, z]) + np.array([(R3 @ q)[1], (R3 @ q)[2]]))) for q in p])
            loft(ft, loops, 'Skin2')
        # housings beside the intakes' cheeks
        loft(ft, [[(x, s * (y + a), z + b) for a, b in ((-.09 * k, -.01 * k), (-.02 * k, -.085 * k), (.055 * k, -.085 * k), (.082 * k, -.04 * k), (.082 * k, .055 * k), (.05 * k, .085 * k), (-.02 * k, .085 * k))] for x, k, y, z in ((5.275, .55, 1.120, -.640), (5.33, .95, 1.150, -.628), (5.47, 1, 1.152, -.630), (5.72, .92, 1.158, -.634), (5.93, .60, 1.168, -.632), (6.10, .10, 1.178, -.618))], 'Skin2')
        # cooling air outlets under the engines' front
        loft(ft, [[(x, s * y, z) for y, z in ((.845, lo1(x, .845) + .02), (.855, z0 + .006), (.885, z0 - .012), (.995, z1 - .008), (1.008, z1 + .010), (1.002, lo1(x, 1.0) + .02))] for x, z0, z1 in ((9.775, -.852, -.808), (9.815, -.888, -.850), (10.15, -.882, -.846), (10.34, -.876, -.842))], 'Skin2')
        e = [(10.345, s * y, z) for y, z in ((.862, -.866), (.888, -.880), (.990, -.840), (.985, -.80), (.862, -.84))]; ft.add(e, orient(e, [tuple(range(5))], lambda c: A(1, 0, 0)), 'Hot')
        # tail fairings beside the nozzles
        zc = lambda x: lin(x, [12.95, 13.5, 13.9], [-.318, -.336, -.344])
        loft(ft, [[(x, s * y, zc(x) + h) for y, h in ((y0, -.062), (y1 - .012, -.062), (y1, -.050), (y1, .050), (y1 - .012, .062), (y0, .062))] for x, y0, y1 in ((12.98, 1.215, 1.301), (13.30, 1.190, 1.283), (13.60, 1.170, 1.270), (13.80, 1.178, 1.246), (13.895, 1.178, 1.220))], 'Skin2')
        for z in (-.313, -.371):
            blob(ft, (13.835, s * 1.234, z), (.045, .022, .026), 'NavR' if s > 0 else 'NavG', 12, 7)
        # lamps, drains and probes
        loft(ft, [[(x, s * (y + a), z + b) for a, b in ((-.02, -.035), (.018, -.028), (.018, .028), (-.02, .035))] for x, y, z in ((12.86, .966, -.002), (13.17, .960, -.022))], 'MetalDark')
        for x, y, z, L_ in ((2.40, .455, -.300, .22), (2.40, .285, -.445, .22)):
            tube(ft, [(x - .03, s * y, z + .015), (x - .055, s * (y + .012), z - .015)], [.018, .012], 'MetalDark', 8); tube(ft, [(x - .045, s * (y + .012), z - .015), (x - L_, s * (y - .10), z + .06)], [.011, .005], 'Metal', 8)
        loft(ft, [[(x, s * (flank(x, z)[1] - .01 + h), z + b) for h, b in ((0, -.022), (.022, -.014), (.022, .014), (0, .022))] for x, z in ((2.65, .030), (2.88, .055))], 'Skin2')
        box(ft, (3.115, s * (flank(3.11, .12)[1] - .004), .120), (.07, .035, .050), 'MetalDark', .008)
        tube(ft, [(5.99, s * 1.235, .285), (5.99, s * 1.275, .285)], [.034, .034], 'MetalDark', 14)      # pivots of the canards
        for x in (6.44, 6.53):                                          # louvres beside the spine, behind the canopy
            y, z = .265, up1(x, .265); box(ft, (x, s * y, z + .002), (.060, .19, .016), 'MetalDark', .004, Matrix.Rotation(math.radians(52 * s), 3, 'X'))
    # sensors ahead of the windscreen: the camera and laser in a square head on the left, the infrared ball on the right
    loft(ft, [[(x, .100 + w * a, z0 + (z1 - z0) * b) for a, b in ((-1, 0), (1, 0), (1, .62), (.55, 1), (-.55, 1), (-1, .62))] for x, w, z0, z1 in ((1.785, .076, .30, .375), (1.835, .080, .30, .470), (1.885, .088, .30, .490), (1.970, .094, .32, .500), (2.060, .080, .36, .470), (2.085, .055, .38, .425))], 'Skin2')
    v, f = grid([[(1.788, .035, .392), (1.788, .165, .392)], [(1.832, .055, .462), (1.832, .145, .462)]]); v = [(x - .010, y, z) for x, y, z in v]; ft.add(v, orient(v, f, lambda c: A(-1, 0, .6)), 'Visor')
    blob(ft, (1.822, -.118, .390), (.084, .078, .080), 'Visor', 18, 10); loft(ft, [[(x, -.118 + .084 * k * sq(a, .9)[0], .390 + dz + .084 * k * sq(a, .9)[1]) for a in circle(18)] for x, k, dz in ((1.832, 1, 0), (1.85, 1.02, 0), (1.95, 1, .004), (2.05, .84, .010), (2.13, .45, .020))], 'Skin2')
    # refuelling probe, on the right only
    # thicker than in the reference model, after side views in photos: about 10 cm across, more towards the foot
    tube(ft, [(1.440, -.512, .838), (1.448, -.512, .838), (1.50, -.510, .841), (1.62, -.508, .845), (1.70, -.505, .843), (1.78, -.496, .826), (1.88, -.473, .776), (2.05, -.428, .650), (2.24, -.387, .500), (2.36, -.362, .405), (2.50, -.335, .290)], [.036, .042, .048, .050, .051, .052, .052, .054, .058, .064, .074], 'Skin2', 20)
    lathe(ft, (1.450, -.512, .838), (-1, 0, 0), [(0, .034), (.050, .031), (.055, .037), (.080, .037), (.086, .028), (.150, .024), (.156, .029), (.172, .027), (.184, .014), (.187, 0)], 'Metal', 16)
    # gun port on the right cheek, with a small grille behind it
    trough = [[(x, -wall_y(x, -.290 + h * k) - .003, -.290 + h * k) for k in ls(-1, 1, 7)] for x, h in ((6.04, .006), (6.09, .036), (6.16, .048), (6.42, .046), (6.54, .030), (6.62, .006))]
    v, f = grid(trough); ft.add(v, orient(v, f, lambda c: A(0, -1, 0)), 'Hot')
    p, q = A(6.105, -wall_y(6.105, -.29) - .012, -.290), A(6.56, -wall_y(6.56, -.29) + .030, -.290); u = (p - q) / np.linalg.norm(p - q)
    lathe(ft, tuple(p), tuple(u), [(-.46, .030), (-.20, .034), (-.06, .034), (-.055, .040), (0, .040), (.004, .034), (-.05, .026)], 'MetalDark', 14); lathe(ft, tuple(p - u * .05), tuple(u), [(0, .027), (0, 0)], 'Hot', 12)
    # outlet of the cooling air beside the foot of the fin, on the left only
    p, u = A(11.135, .192, .535), A(.62, .62, .48); u /= np.linalg.norm(u); lathe(ft, tuple(p), tuple(u), [(-.16, .036), (-.05, .056), (0, .058), (.004, .050), (-.03, .046)], 'Skin2', 18); lathe(ft, tuple(p - u * .03), tuple(u), [(0, .047), (0, 0)], 'Hot', 16)
    for x in ls(6.93, 7.09, 4):
        y = -.42; q = wall_y(x, y); n_ = wall_y(x, y - .05) - wall_y(x, y + .05); box(ft, (x, -q, y), (.018, .012, .13), 'MetalDark', .003, Matrix.Rotation(math.atan2(-n_, .10), 3, 'X'))
    # aerials, lamps
    blade(ft, 2.475, 2.535, lo1(2.5, 0) + .01, 2.485, 2.520, -.612, t=.004); blade(ft, 3.850, 3.960, lo1(3.9, 0) + .01, 3.890, 3.955, -.770, t=.005); blade(ft, 6.860, 6.945, up1(6.9, 0) - .01, 6.915, 6.960, 1.082)
    blob(ft, (7.45, 0, up1(7.45, 0) + .002), (.055, .020, .022), 'NavR', 12, 6); blob(ft, (9.385, 0, up1(9.385, 0)), (.066, .050, .046), 'Skin2', 14, 8); blob(ft, (6.285, -.705, lo1(6.28, .705) - .008), (.050, .028, .024), 'NavR', 12, 6)
    blade(ft, 13.51, 13.60, -.60, 13.585, 13.600, -.685, y=0, t=.02)
    build('Fittings', ft, 'Airframe')

    # ---------------------------------------------------------------- markings
    D = Decals()
    ROUND, CODE, SERIAL, NOSTEP, RESCUE, WARN, BADGE = (0, 0, .5, .25), (.5, 0, 1, .25), (0, .25, .5, .375), (0, .375, .25, .4375), (0, .4375, .25, .5), (.25, .375, .5, .5), (.5, .25, .75, .5)
    D.put(lambda u, v: (10.95 - v, 3.95 - u, wing_z(10.95 - v, 3.95 - u, 1)), -.56, .56, -.28, .28, ROUND, (0, 0, 1), 14, 8)
    D.put(lambda u, v: (11.25 - v, -4.75 + u, wing_z(11.25 - v, 4.75 - u, -1)), -.24, .24, -.12, .12, ROUND, (0, 0, -1), 6, 4)
    for s in (1, -1):
        d = 1 if s > 0 else -1; on = lambda x, z: (x, s * fin_t(x, z), z)      # text reads aft on the left side and forward on the right
        D.put(lambda u, v: flank(1.95 + d * u, .04 + v, s), -.30, .30, -.15, .15, ROUND, (0, s, 0), 12, 8)
        D.put(lambda u, v: flank(3.13 + d * u, .30 + v, s), -.20, .20, -.05, .05, RESCUE, (0, s, .2), 6, 2)
        D.put(lambda u, v: (5.62 + d * u, s * wall_y(5.62, -.30 + v), -.30 + v), -.11, .11, -.11, .11, WARN, (0, s, 0), 3, 3)
        D.put(lambda u, v: on(13.10 + d * u, 1.62 + v), -.40, .40, -.21, .21, CODE, (0, s, 0), 8, 5)
        D.put(lambda u, v: on(12.35 + d * u, .82 + v), -.42, .42, -.085, .085, SERIAL, (0, s, 0), 8, 2)
        D.put(lambda u, v: on(12.55 + d * u, 1.24 + v), -.16, .16, -.16, .16, BADGE, (0, s, 0), 4, 4)
        for y in (2.5, 4.4):
            D.put(lambda u, v: (hte(y) - .16 - v, (y - u * d) * s, wing_z(hte(y) - .16 - v, y - u * d, 1)), -.18, .18, -.045, .045, NOSTEP, (0, 0, 1), 3, 1)
    build('Decals', D.m, 'Airframe', 60)
    L_ = Decals()
    for s in (1, -1):
        L_.put(lambda u, v: flank(2.45 + u, .25 + v + u * .06, s), 0, .40, 0, .05, (0, 0, 1, 1), (0, s, .3), 5, 1)
        L_.put(lambda u, v: flank(11.75 + u, .14 + v, s), 0, .50, 0, .05, (0, 0, 1, 1), (0, s, .1), 5, 1)
        L_.put(lambda u, v: (13.62 + u + v * .8, s * fin_t(13.62 + u + v * .8, 2.05 + v), 2.05 + v), 0, .05, 0, .20, (0, 0, 1, 1), (0, s, 0), 1, 3)
    L_.m.m = ['FormationLight'] * len(L_.m.m); L_.m.uv = [None] * len(L_.m.uv)
    build('FormationLights', L_.m, 'Airframe', 60)
    P.save(sys.argv[1], f'rig_rafale{"c" if ONE else ""}.json')


def stow_turn(P, A, A1, w1):
    """Axis and angle in degrees of the one turn about P that brings the axle's middle from A towards A1 and lays the axle, level across the jet at first, as close as it can along w1."""
    a = (A - P) / np.linalg.norm(A - P); b = (A1 - P) / np.linalg.norm(A1 - P); w = np.array([0, 1., 0]); k = a @ w
    u = w1 - b * (w1 @ b); u /= np.linalg.norm(u); w1 = b * k + u * math.sqrt(1 - k * k)
    fr = lambda p, q: np.array([p, (r := q - p * (p @ q)) / np.linalg.norm(r), np.cross(p, r) / np.linalg.norm(r)]).T
    R = fr(b, w1) @ fr(a, w).T; g = math.acos(max(-1, min(1, (np.trace(R) - 1) / 2)))
    return tuple(np.array([R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]]) / (2 * math.sin(g))), math.degrees(g), P + b * np.linalg.norm(A - P)


DOOR_WIDE, DOOR_REAR = 104, 96
WHEEL_IN, AXLE_IN = (8.3292, .9849, -.4251), (-.0275, .8136, -.5814)                # where the main wheel is stowed, and the way its axle then points
BR_F, BR_BEND = (8.924, 1.281, -.276), (.578, .655, .486)                         # where the drag brace meets the bay, and the way its knee folds
NOSE_Z = -.290                                                          # height of the stowed nose wheels
STORES = (('W', (9.85, 5.505, -.690), .0132), ('A', (8.75, 3.315, -.800), .02), ('A', (8.05, 2.20, -.640), .018), ('A', (9.74, 1.475, -.710), -.02))      # nose of each missile and how much it drops towards the tail

if __name__ == '__main__':
    main()
