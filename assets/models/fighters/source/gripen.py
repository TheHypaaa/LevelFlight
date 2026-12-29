"""Builds the Saab JAS 39E Gripen in Blender's Python module. Usage: python gripen.py out.blend

The outer shape is in gripenshape.py. It and the landing gear follow measurements of a reference model that is not in the repository."""
import math
import sys
import bpy
import numpy as np
from hull import Atlas, use

ATLAS = Atlas(14.9, 4.40, (10.44, .55, 4.36), 1.05, right=False)
CG = 7.65
kit = use(ATLAS, CG)
import gripenshape as F      # noqa: E402
from rings import soften, split, stations      # noqa: E402
from shape_tools import lin      # noqa: E402
from gripenshape import (BC, BESIDE, DOG, ELV, F0, FIN0, FIN1, GN, GW, HOOD, IN_Y, LIP, LM, NB, NM, NOZ_Z, RUD0, RUD1, SCOOP, SH, SIDE, SLAT0, SLAT1, SPLIT, ST, STEP, SW, TAIL, TIP, TOP, UW, VW, WL, WU, YR,      # noqa: E402
                         core, field, fin_hinge, fin_le, fin_t, fin_te, flank, fore, fore_le, fore_te, hle, hte, lo1, outline, row, up1, wall_y, wing_le, wing_te, wing_z)

GROUND = -1.98
FORE_AT = (.0, .06)                                     # how far the canards' paint is moved on the sheet
EYE = (3.80, 0, .700)
foot = lambda x: float(SIDE(x)[0, 1])                   # height at which canopy and spine meet the body
foot_y = lambda x: float(SIDE(x)[0, 0])
CAN0, REAR = 2.10, 5.150                                # front of the windscreen's frame, rear end of the canopy
JZ = lambda z, d=0: 3.330 + (.870 - z) * .423 + d       # the slanting joint between windscreen and canopy
PANE = lambda a, b, lift=.030: [(x, foot(x) + lift) for x in np.linspace(a, b, max(4, int((b - a) * 9)))]
SCREEN = [(2.150, foot(2.15) + .016)] + PANE(2.23, 3.475) + [(JZ(.43, -.028), .43), (JZ(1.5, -.028), 1.5), (2.145, 1.5)]
CANOPY = [(JZ(.46, .028), .46), (JZ(.425, .040), .425)] + PANE(3.62, 4.98) + [(5.05, foot(5.05) + .05), (5.085, .56), (5.095, .70), (5.095, 1.5), (JZ(1.5, .028), 1.5)]
SILL = [(x, foot(x) + .012) for x in (2.25, 2.4, 2.6, 2.8, 3.2, 3.6, 4.0, 4.4, 4.8, 5.0)]      # lower edge of the glass, for the cockpit seen from inside
NW = .206                                               # half width of the nose bay
BN0, BN1, BN2 = 3.100, 3.652, 4.985                     # its front end, the joint between front and rear doors, its rear end
OUTER = [(7.040, .930), (7.040, 1.385), (7.130, 1.465), (7.255, 1.510), (8.565, 1.510), (8.565, 1.205), (8.505, 1.115), (8.410, 1.060), (8.020, .955), (7.870, .930)]      # doors of the main bay seen from below: outer, inner and rear one
INNER = [(7.040, .497), (7.855, .688), (7.870, .930), (7.040, .930)]
REARD = [(7.855, .688), (8.800, .925), (8.800, 1.490), (8.565, 1.490), (8.565, 1.205), (8.505, 1.115), (8.410, 1.060), (8.020, .955), (7.870, .930)]
WING_IN = 1.92                                          # the wing is part of the body's skin as far out as this
FY, FZ, FR, FACE = .285, -.225, .165, 6.40              # dark end of the air duct


def main():
    import parts as P
    from parts import (B, Decals, Mesh, NODES, RIG, Wound, blob, box, build, burner, crew, flip, foil_panel, folding_brace, grid, hinge_open, lathe,
                       left_right, loft, ls, merged, missile, node, orient, piston, seg, side_mesh, track_leg, tube, wheel)
    from mathutils import Matrix, Vector
    bpy.ops.wm.read_factory_settings(use_empty=True)
    node('Gripen'); node('Airframe', 'Gripen'); node('gear', 'Airframe')
    A = lambda *v: np.array(v, float)
    circle = lambda n: ls(0, 2 * math.pi, n + 1)[:-1]
    sq = lambda a, p=.72: (math.copysign(abs(math.cos(a)) ** p, math.cos(a)), math.copysign(abs(math.sin(a)) ** p, math.sin(a)))

    # ---------------------------------------------------------------- body: sheets that share their edges, softened where they join smoothly
    step = lambda x: .06 if x < .5 else .10 if x < 6.6 else .16
    KEEP = (F0, LIP, REAR, HOOD, SCOOP, ELV, BESIDE, STEP, TAIL, 7.17)
    XS = sorted({round(x, 4) for x, _ in stations(SIDE, step)} | {round(.003 * 1.9 ** k, 4) for k in range(5)} | set(KEEP))
    XS = [x for i, x in enumerate(XS) if x in KEEP or i == 0 or (min(abs(x - k) for k in KEEP) > .012 and (x - XS[i - 1] > .012 or x < .1))]
    pick = lambda T, k, a, b: [[(x, float(p), float(q)) for p, q in row(T, x, k, 1 if abs(x - a) < 1e-6 else -1)] for x in XS if a - 1e-6 <= x <= b + 1e-6]
    spine = lambda c: 'top' if c[2] > lin(c[0], [2, 3, 5, 6, 9, 14], [.30, .62, .62, .58, .50, .30]) or c[0] < 2.1 else 'side'
    side = lambda c: 'top' if c[1] > .30 and c[0] > 4.2 and c[2] > lin(c[0], [4.2, 5, 14], [.24, .25, .05]) else 'side'
    out_ = lambda c: 'top' if c[2] > lin(c[0], [4.2, 6.2, 7.5, 9, 14], [.17, .17, .05, -.1, -.1]) or c[1] > .96 else 'side'
    low = lambda c: 'side' if c[0] < 4.2 and c[2] > lin(c[0], [0, .5, 1.5, 3, 4.2], [-.25, -.28, -.36, -.42, -.44]) else 'bot'
    lowO = lambda c: 'side' if c[0] < 6.6 and c[2] > -.50 or c[0] > 12 and c[2] > -.46 else 'bot'
    skT, skS, skN, skO, skW2, skB = (Wound() for _ in range(6))
    for a, b in ((0, HOOD), (HOOD, SCOOP), (SCOOP, STEP), (STEP, TAIL)):
        skT.sheet(pick(TOP, 2, a, b), spine)
    for a, b in ((0, HOOD), (HOOD, SCOOP), (SCOOP, TAIL)):
        skS.sheet(pick(SIDE, 2, a, b), side)
    skN.sheet(pick(NM, 2, 0, LIP), low)
    for a, b in ((0, LIP), (LIP, TAIL)):
        skB.sheet(pick(ST, 2, a, b), low); skB.sheet(pick(BC, 2, a, b), low)
    skS.sheet(pick(GW, 1, LIP, TAIL), side); skS.sheet(pick(GN, 2, LIP, TAIL), side)
    skO.sheet(pick(SH, 2, LIP, TAIL), out_); skO.sheet(pick(SW, 2, LIP, TAIL), out_)
    for a, b in ((LIP, ELV), (ELV, BESIDE), (BESIDE, TAIL)):             # the skin steps in beside the elevon
        skW2.sheet(pick(WU, 2, a, b), out_); skB.sheet(pick(WL, 2, a, b), lowO)
    skB.sheet(pick(UW, 2, LIP, TAIL), lowO); skB.sheet(pick(NB, 2, LIP, TAIL), 'bot'); skB.sheet(pick(LM, 1, LIP, TAIL), 'bot'); skB.sheet(pick(VW, 1, LIP, TAIL), 'bot')
    E_ = .006
    chord = lambda y, a, b: [a(y) + (b(y) - a(y)) * t for t in (0, .003, .012, .03, .06, .1, .16, .23, .3, .37, .44, .51, .58, .65, .72, .8, .9, 1)]
    behind = lambda y: hle(y) + E_
    shroud = lambda y: hte(y) - .022
    skW, skX = Wound(), Wound()
    for ys, a in ((ls(YR, SLAT0 - E_, 4), wing_le), (ls(SLAT0 - E_, WING_IN, 4), behind)):
        for w, s in ((skW, 1), (skX, -1)):
            w.sheet([[(x[i], y, wing_z(x[i], y, s)) for y, x in ((y, chord(y, a, shroud)) for y in (ys if s > 0 else ys[::-1]))] for i in range(18)], 'top' if s > 0 else 'bot')
    soften([skT, skS, skN, skO, skW2, skB, skW, skX], 30)

    hull = Mesh()
    split(skT, (CAN0, 0, 0), (1, 0, 0), lambda c: abs(c[0] - CAN0) < .2)
    split(skT, (JZ(.87), 0, .87), (.52, 0, .22), lambda c: 3.0 < c[0] < 3.8)
    split(skT, (REAR, 0, 0), (1, 0, 0), lambda c: abs(c[0] - REAR) < .2)
    front_of = lambda c: c.x < JZ(c.z)
    screen = skT.cut(SCREEN, 'xz', lambda c, n: front_of(c)); canopy = skT.cut(CANOPY, 'xz', lambda c, n: not front_of(c) and c.x < REAR)
    arch = skT.cut([(CAN0, -1), (JZ(-1), -1), (JZ(2), 2), (CAN0, 2)], 'xz'); frame = skT.cut([(JZ(-1), -1), (REAR, -1), (REAR, 2), (JZ(2), 2)], 'xz')
    down = lambda c, n: n.z < -.02 and c.z < -.22
    box_ = lambda a, b, y0, y1: [(a, y0), (b, y0), (b, y1), (a, y1)]
    nose_front, nose_rear = skB.cut(box_(BN0, BN1, -.02, NW), 'xy', down), skB.cut(box_(BN1, BN2, -.02, NW), 'xy', down)
    main_out, main_in, main_rear = (skB.cut(p, 'xy', down) for p in (OUTER, INNER, REARD))
    for s in (skT, skS, skN, skO, skW2, skB, skW, skX):
        hull.extend(s.rest())
    # edges: the body beside the elevon, the shroud ahead of it, the wing behind the slats
    xs = [x for x in XS if ELV <= x <= BESIDE]
    v, f = grid([[(x, *map(float, row(WU, x, 1, 1 if x == ELV else -1)[-1])), (x, *map(float, row(WL, x, 1, 1 if x == ELV else -1)[0]))] for x in xs]); hull.add(v, orient(v, f, lambda c: A(0, 1, 0)), 'Skin2')
    xs = [x for x in XS if BESIDE <= x <= TAIL]      # the blunt side of the fairing behind it
    v, f = grid([[(x, *map(float, row(WU, x, 1, 1 if x == BESIDE else -1)[-1])), (x, *map(float, row(WL, x, 1, 1 if x == BESIDE else -1)[0]))] for x in xs]); hull.add(v, orient(v, f, lambda c: A(0, 1, 0)), 'Skin2')
    ys = ls(.92, YR, 9); hi_, lo_ = (np.array(row(T, ELV, 3, -1)) for T in (WU, WL))
    v, f = grid([[(ELV, y, float(np.interp(y, hi_[:, 0], hi_[:, 1]))) for y in ys], [(ELV, y, float(np.interp(y, lo_[::-1, 0], lo_[::-1, 1]))) for y in ys]]); hull.add(v, orient(v, f, lambda c: A(1, 0, 0)), 'SkinEdge')
    for ys, at, d in ((ls(SLAT0 - E_, WING_IN, 4), behind, -1), (ls(YR, WING_IN, 5), shroud, 1)):
        v, f = grid([[(at(y), y, wing_z(at(y), y, s)) for y in ys] for s in (1, -1)]); hull.add(v, orient(v, f, lambda c: A(d, 0, 0)), 'SkinEdge')
    xs = ls(wing_le(SLAT0), behind(SLAT0), 6); v, f = grid([[(x, SLAT0 - E_, wing_z(x, SLAT0, s)) for x in xs] for s in (1, -1)]); hull.add(v, orient(v, f, lambda c: A(0, 1, 0)), 'SkinEdge')

    # rear end of the hood behind the canopy: a rim, two dark openings and the spine that runs between them
    a, b = [np.array(row(TOP, HOOD, 2, s)) for s in (-1, 1)]; c0 = A(0, .47)
    prof = a
    inn = c0 + (prof - c0) * [.94, .92]
    v, f = grid([[(HOOD, *map(float, p)) for p in prof], [(HOOD - .004, *map(float, p)) for p in inn]]); hull.add(v, orient(v, f, lambda c: A(1, 0, 0)), 'SkinEdge')
    v, f = grid([[(HOOD - .004, *map(float, p)) for p in inn], [(HOOD - .42, *map(float, c0 + (p - c0) * [.9, .9])) for p in inn]]); hull.add(v, orient(v, f, lambda c: c0_away(c, c0)), 'Hot')
    e = [(HOOD - .42, *map(float, c0 + (p - c0) * [.9, .9])) for p in inn] + [(HOOD - .42, 0, .44)]; hull.add(e, orient(e, [tuple(range(len(e)))], lambda c: A(1, 0, 0)), 'Hot')
    lowr = [(float(y), float(z)) for y, z in np.array(row(SIDE, HOOD, 2, 1))[:9] if y < .27]
    v, f = grid([[(x, y, z - (HOOD - x) * .02) for y, z in [(0., .52)] + lowr + [(.27, .438)]] for x in (HOOD, HOOD - .42)]); hull.add(v, orient(v, f, lambda c: A(0, 0, 1)), 'Skin2')      # floor of the openings
    loops = [[(x, *map(float, p)) for p in b] for x in (HOOD, HOOD - .42)]; v, f = grid(loops); hull.add(v, orient(v, f, lambda c: A(0, 1, .3)), 'Skin2')
    # the scoop on the spine: an opening above the gap that keeps the slow air out
    b = np.array(row(TOP, SCOOP, 2, 1)); k = int(np.argmax(b[:, 0] * (b[:, 1] > .60))); n = next(i for i in range(k, len(b)) if b[i, 1] < .588); mouth = b[:n + 1]; c1 = A(0, .640)
    shape_ = [(float(y), float(z)) for y, z in mouth] + [(0., float(mouth[-1][1]))]
    ring = lambda x, k: [(x, *(c1 + (A(*p) - c1) * k)) for p in shape_]
    v, f = grid([ring(SCOOP, 1), ring(SCOOP - .006, .93), ring(SCOOP + .02, .86), ring(SCOOP + .30, .80)]); hull.add(v[:2 * len(shape_)], orient(v[:2 * len(shape_)], [q for q in f if max(q) < 2 * len(shape_)], lambda c: A(-1, 0, 0)), 'SkinEdge')
    r = [ring(SCOOP - .006, .93), ring(SCOOP + .02, .86), ring(SCOOP + .30, .80)]; v, f = grid(r); hull.add(v, orient(v, f, lambda c: A(0, c1[0] - c[1], c1[1] - c[2])), 'Hot'); hull.add(r[-1], orient(r[-1], [tuple(range(len(shape_)))], lambda c: A(-1, 0, 0)), 'Hot')
    # foot of the rudder: the spine ends here
    a, b = [np.array(row(TOP, STEP, 2, s)) for s in (-1, 1)]
    e = [(STEP, *map(float, p)) for p in a] + [(STEP, *map(float, p)) for p in b[::-1]]; hull.add(e, orient(e, [tuple(range(len(e)))], lambda c: A(1, 0, 0)), 'SkinEdge')

    # ---------------------------------------------------------------- wheel bays
    ROOF_N = -.075
    bayN = merged(nose_front, nose_rear)
    edge_only = lambda pan, near_: [(a, b) for a, b in pan.rim() if near_((np.array(pan.v[a]) + np.array(pan.v[b])) / 2)]
    def bay(pan, to, near_):
        """Walls along the outline only (not where sheets of the skin meet inside it), and the roof."""
        for a, b in edge_only(pan, near_):
            p, q = pan.v[a], pan.v[b]; hull.add([p, q, tuple(to(q)), tuple(to(p))], [(0, 1, 2, 3)], 'Bay')
        hull.add([tuple(to(p)) for p in pan.v], list(pan.f), 'Bay')
    bay(bayN, lambda p: (p[0] - .05 * (p[0] < BN0 + .01) + .12 * (p[0] > BN2 - .01), p[1], lin(p[0], [BN0, 3.25, BN2], [-.22, ROOF_N, ROOF_N])), lambda c: c[1] > NW - .003 or c[0] < BN0 + .003 or c[0] > BN2 - .003)
    bayM = merged(main_out, main_in, main_rear)
    ROOF_M = lambda x, y: min(lin(y, [.3, .9, 1.2, 1.5], [.02, -.085, -.150, -.215]), up1(x, y) - .035)
    LOOP = [INNER[0], INNER[1], REARD[1], REARD[2], (8.565, 1.510), OUTER[3], OUTER[2], OUTER[1]]
    def on_loop(c):
        for (x1, y1), (x2, y2) in zip(LOOP, LOOP[1:] + LOOP[:1]):
            d = A(x2 - x1, y2 - y1); t = float(np.clip((A(c[0], c[1]) - (x1, y1)) @ d / (d @ d), 0, 1))
            if math.hypot(c[0] - x1 - d[0] * t, c[1] - y1 - d[1] * t) < .004:
                return True
        return False
    def into(p):                                                         # wider inside than its opening
        x, y = p[0], p[1]
        if on_loop(p):
            x += .07 * (x > 8.79) - .03 * (x < 7.045); y += (-.13 if y < .93 and x < 8.79 else .03 if y > 1.45 and x < 8.7 else 0)
        return x, y, ROOF_M(x, y)
    bay(bayM, into, on_loop)
    det = Mesh()
    for x in ls(3.35, 4.45, 6):
        box(det, (x, .10, ROOF_N - .008), (.026, .20, .016), 'Bay')
    for y, r in ((.185, .009), (.165, .006)):
        tube(det, [(3.3, y, ROOF_N - .024), (4.9, y, ROOF_N - .024)], [r, r], 'Chrome' if r > .008 else 'Rubber', 6)
    for x in ls(7.16, 8.55, 6):
        pts = [(y, ROOF_M(x, y)) for y in ls(.62, 1.42, 6)]; v, f = grid([[(x + dx, y, z - h) for y, z in pts] for dx, h in ((-.014, 0), (-.012, .020), (.012, .020), (.014, 0))]); det.add(v, orient(v, f, lambda c: A((c[0] - x) * 20, 0, -1)), 'Bay')
    for y, r, m in ((1.36, .012, 'Chrome'), (1.40, .008, 'Rubber'), (1.44, .009, 'Chrome')):
        tube(det, [(7.12, y, ROOF_M(7.12, y) - .035), (8.70, y, ROOF_M(8.70, y) - .035)], [r, r], m, 6)
    hull.extend(det)

    # ---------------------------------------------------------------- intakes: splitter plate next to the body, thin lip, duct
    sec_ = lambda x, k=2: np.vstack([row(T, x, k, 1)[:-1] for T in (GN, SH, SW, WU, WL, UW, NB, LM)] + [row(LM, x, k, 1)[-1:]])
    base = sec_(LIP); c0 = A(.72, -.17)
    LIPS = A(*[q for q in ((.551, -.185, 3.798), (.551, -.142, 3.789), (.551, -.099, 3.799), (.551, .166, 3.925), (.651, .165, 3.948), (.752, .164, 3.976), (.790, .160, 3.991), (.820, .152, 4.006), (.843, .138, 4.019), (.860, .118, 4.030), (.872, .093, 4.041), (.878, .060, 4.050), (.887, -.133, 4.090), (.895, -.284, 4.127), (.897, -.334, 4.139), (.893, -.380, 4.150), (.880, -.417, 4.155), (.860, -.447, 4.154), (.832, -.469, 4.150), (.795, -.483, 4.142), (.745, -.485, 4.134), (.563, -.485, 4.118), (.560, -.500, 4.116), (.551, -.488, 3.893), (.551, -.185, 3.798))])

    def nearest(p):
        best = (9, None)
        for a, b in zip(LIPS, LIPS[1:]):
            t = float(np.clip((p - a[:2]) @ (b - a)[:2] / max((b - a)[:2] @ (b - a)[:2], 1e-9), 0, 1)); q = a + (b - a) * t; d = math.hypot(*(p - q[:2]))
            if d < best[0]:
                best = (d, q)
        return best[1]
    tip_ = np.array([nearest(p) for p in base]); front = [(float(x), float(y), float(z)) for y, z, x in tip_]
    d_ = np.roll(base, -1, 0) - np.roll(base, 1, 0); nr = np.c_[d_[:, 1], -d_[:, 0]]; nr /= np.maximum(np.linalg.norm(nr, axis=1), 1e-6)[:, None]
    nr *= np.where(((c0 - base) * nr).sum(1) < 0, -1, 1)[:, None]
    for _ in range(2):                                                  # inward directions, evened out at the corners
        nr = (np.roll(nr, 1, 0) + nr * 2 + np.roll(nr, -1, 0)); nr /= np.linalg.norm(nr, axis=1)[:, None]
    yz = tip_[:, :2]
    skinF = [front, [(x + (LIP - x) * .15, *(np.array((y, z)) * .4 + b * .6)) for (x, y, z), b in zip(front, base)], [(LIP, float(a), float(b)) for a, b in base]]
    away = lambda c: A(0, *(np.array(c[1:]) - c0)); v, f = grid(skinF, close=True); hull.add(v, orient(v, f, away), 'Skin2')
    ins = lambda dx, d: [(x + dx, *map(float, p + n * d)) for (x, _, _), p, n in zip(front, yz, nr)]
    rim_ = [front, ins(.002, .006), ins(.012, .011)]
    v, f = grid(rim_, close=True); hull.add(v, orient(v, f, lambda c: A(-1, 0, 0)), 'SkinEdge')
    g = np.arctan2(base[:, 1] - c0[1], base[:, 0] - c0[0]); duct = [rim_[-1]]; dc = A(.70, -.20)
    for x in (4.30, 4.45, 4.7, 5.0, 5.3, 5.6, 5.85, 6.05, 6.2, FACE):
        k = lin(x, [5.2, FACE], [0, 1]); k = k * k * (3 - 2 * k); d = lin(x, [4.30, 4.6, 5.3], [.030, .040, .075])
        duct.append([(x, *map(float, (p + n * d) * (1 - k) + A(FY + FR * math.cos(q), FZ + FR * math.sin(q)) * k)) for p, n, q in zip(base, nr, g)])
    mid = lambda x: np.mean(min(duct, key=lambda r: abs(np.mean([p[0] for p in r]) - x)), axis=0)
    v, f = grid(duct, close=True); hull.add(v, P.kit.wind(v, f, lambda c: mid(c[0]) - c), 'Duct')
    e = duct[-1]; hull.add(e, orient(e, [tuple(range(len(e)))], lambda c: A(-1, 0, 0)), 'Hot')
    # the plate reaches a little below the trunk, and a wedge fills the gap between it and the body
    q = [(3.900, -.480), (3.925, -.528), (3.955, -.553), (4.205, -.556), (4.245, -.500)]
    v = [(x, y, z) for y in (.538, .562) for x, z in q]; hull.add(v, orient(v, [tuple(range(5)), tuple(range(5, 10))] + [(i, (i + 1) % 5, (i + 1) % 5 + 5, i + 5) for i in range(5)], (4.05, .55, -.51)), 'Skin2')
    a, b = row(GW, LIP, 1, 1), row(VW, LIP, 1, 1); W_ = ((3.985, -.062, -.066), (4.03, -.044, -.180), (4.09, -.020, -.262), (LIP, None, None)); yb = lambda x, z: flank(min(x, LIP), z)[1] - .012
    for i, (s_, src) in enumerate(((1, a), (-1, b))):
        rows = [[(x, yb(x, zs[i]) + (.5385 - yb(x, zs[i])) * t, zs[i]) for t in (0, .5, 1)] if zs[0] is not None else [(x, *map(float, p)) for p in (src if i == 0 else src[::-1])] for x, *zs in W_]
        v, f = grid(rows); hull.add(v, orient(v, f, lambda c: A(0, 0, s_)), 'Skin2')
    x = W_[0][0]; v = [(x, yb(x, -.062), -.062), (x, .5385, -.062), (x, .5385, -.066), (x, yb(x, -.066), -.066)]; hull.add(v, orient(v, [(0, 1, 2, 3)], lambda c: A(-1, 0, 0)), 'Skin2')

    # ---------------------------------------------------------------- tail end: ring round the nozzle
    o = [tuple(p) for T in (TOP, SIDE, GW, GN, SH, SW, WU, WL, UW, NB, LM, VW, ST, BC) for p in row(T, TAIL, 2)[(0 if T is TOP else 1):]]
    loop = [(TAIL, float(a), float(b)) for a, b in o]; hole = lambda r, dx: [(TAIL + dx, r * math.cos(q), NOZ_Z + r * math.sin(q)) for q in [math.atan2(z - NOZ_Z, y) for _, y, z in loop]]
    v, f = grid([loop, hole(.434, .010), hole(.426, -.05)]); hull.add(v, orient(v, f, lambda c: A(1, 0, 0)), 'SkinEdge')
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
    for y in (-.13, .13):
        box(leaf, (3.36, y, lo1(3.36, y) + .030), (.36, .020, .030), 'Bay')
    zf = near(nose_front, BN0, 0); hinge_open('GearDoor_NoseFront', (BN0 - .003, 0, zf + .004), (0, 1, 0), leaf, 'gear', 66, (0, 0, -1))
    for sd in (1, -1):
        T, s = left_right(sd)
        leaf = shrink(nose_rear.slab(.014, 'Bay')); leaf.v = [(x, max(y, .004), z) for x, y, z in leaf.v]
        for x in (3.80, 4.30, 4.82):
            box(leaf, (x, NW - .045, near(nose_rear, x, NW - .045) + .026), (.05, .030, .040), 'GearWhite')
        za, zb = near(nose_rear, BN1, NW), near(nose_rear, BN2, NW)
        hinge_open(f'GearDoor_Nose_{T}', flip((BN1, NW + .002, za + .002), s), (BN2 - BN1, 0, zb - za), side_mesh(leaf, s), 'gear', 97, (0, s, -.5))
        leaf = shrink(main_out.slab(.016, 'Bay'))
        for x in (7.20, 7.62, 8.04, 8.38):
            pts = [(y, near(main_out, x, y)) for y in ls(1.10 if x > 8 else 1.0, 1.44 if x > 7.3 else 1.36, 7)]
            v, f = grid([[(x + dx, y, z + .014 + h) for y, z in pts] for dx, h in ((-.02, 0), (-.012, .014), (.012, .014), (.02, 0))]); leaf.add(v, orient(v, f, lambda c: A((c[0] - x) * 20, 0, 1)), 'Bay')
        za, zb = near(main_out, 7.26, 1.51), near(main_out, 8.56, 1.51)
        hinge_open(f'GearDoor_MainOuter_{T}', flip((7.26, 1.514, za + .002), s), (8.56 - 7.26, 0, zb - za), side_mesh(leaf, s), 'gear', DOOR_OUT, (0, s, -.8)); RIG[f'GearDoor_MainOuter_{T}']['swings_to'] = math.copysign(DOOR_WIDE, RIG[f'GearDoor_MainOuter_{T}']['open_deg'])
        leaf = shrink(main_in.slab(.014, 'Bay')); a, b = A(7.04, .497, near(main_in, 7.04, .497)), A(7.855, .688, near(main_in, 7.855, .688))
        hinge_open(f'GearDoor_MainInner_{T}', flip(tuple(a + (0, -.084, .031)), s), flip(tuple(b - a), s), side_mesh(leaf, s), 'gear', DOOR_IN, (0, -s, -.8))
        leaf = shrink(main_rear.slab(.014, 'Bay')); a, b = A(8.856, .95, near(main_rear, 8.80, .95) - .004), A(8.856, 1.47, near(main_rear, 8.80, 1.47) - .004)
        hinge_open(f'GearDoor_Main_{T}', flip(tuple(a), s), flip(tuple(b - a), s), side_mesh(leaf, s), 'gear', DOOR_REAR, (1, 0, -.6))

    # ---------------------------------------------------------------- wings
    tb, G = ('top', 'bot'), .006
    WP = lambda y, x, sd: (x, y, wing_z(x, y, sd))
    wing = Mesh()
    wing.extend(foil_panel(WP, ls(WING_IN, DOG - G, 13), lambda y: hle(y) + G, shroud, 20, tb, ends=(False, True)))
    wing.extend(foil_panel(WP, ls(DOG + G, SLAT1 + G, 10), lambda y: hle(y) + G, shroud, 20, tb))
    wing.extend(foil_panel(WP, ls(SLAT1 + G, TIP, 3), wing_le, shroud, 24, tb, le=True))
    v = [(x, DOG + dy, wing_z(x, DOG + dy, s)) for dy in (-G, G) for s in (1, -1) for x in (hle(DOG + G) + .02, shroud(DOG) - .02)]; hull_ = Mesh(); hull_.add(v, orient(v, [(0, 1, 5, 4), (2, 3, 7, 6)], lambda c: A(0, 0, 1 if c[2] > wing_z(c[0], DOG, 0) else -1)), 'SkinEdge'); wing.extend(hull_)
    # launch rail at the tip
    RAILS = ((8.712, .010, .020, -.402), (8.735, .035, .062, -.402), (8.78, .062, .098, -.402), (8.85, .098, .120, -.401), (8.93, .120, .131, -.4015), (9.02, .124, .1335, -.4015), (9.20, .118, .1335, -.4025), (9.62, .090, .133, -.406), (11.45, .091, .133, -.420), (11.75, .110, .1335, -.4225), (11.98, .1385, .1335, -.4245), (12.08, .124, .130, -.4245), (12.18, .095, .113, -.4245), (12.26, .045, .072, -.4245), (12.300, .012, .025, -.4245))
    loops = []
    for x, w, h, z in RAILS:                                            # the outer side is flat along the middle, the inner side bulges at both ends
        yo = min(4.308, 4.158 + w * 1.25); yi = 4.158 - w if x < 9.62 or x > 11.45 else lin(x, [9.62, 11.45], [4.127, 4.127]); yi = min(yi, yo - .012) if 9.3 > x or x > 11.6 else 4.127
        loops.append([(x, (yo + yi) / 2 + (yo - yi) / 2 * sq(q, .55)[0], z + h * sq(q, .62)[1]) for q in circle(24)])
    loft(wing, loops, 'Skin2')
    for z0 in (-.330, -.478):
        loft(wing, [[(x, 4.302, z0 + dz + h), (x, 4.302, z0 + dz + h + .022), (x, 4.312, z0 + dz + h + .022), (x, 4.312, z0 + dz + h)] for x, dz, h in ((9.05, 0, 0), (11.95, -.024, 0))], 'MetalDark')
    for x in (9.45, 10.15, 11.35):
        box(wing, (x, 4.304, -.404 + (x - 9.45) * -.008), (.10, .022, .110), 'Metal', .005)
    lathe(wing, (8.99, 4.175, -.276), (0, 0, 1), [(0, .030), (.014, .026), (.022, .012), (.024, 0)], 'NavL', 12)

    def fairing(y, table, m=None):
        """Boat-shaped housing under the wing over the drive of an elevon: (x, half width, height of its lowest point)."""
        loops = []
        for x, w, lo in table:
            zt = wing_z(min(x, wing_te(y) - .01), y, -1) + .014; h = max(.004, zt - lo)
            loops.append([(x, y + w * math.cos(q), zt - h * abs(math.sin(q)) ** .8 if math.sin(q) < -1e-6 else zt) for q in circle(18)])
        loft(m or wing, loops, 'Skin', uv='bot')
    fairing(2.002, ((8.60, .02, -.330), (8.80, .055, -.350), (9.02, .0625, -.364), (9.35, .062, -.423), (9.69, .060, -.465), (10.03, .056, -.497), (10.36, .051, -.516), (10.60, .047, -.522), (10.78, .043, -.519), (hte(2.0) - .03, .040, -.508)))
    fairing(2.955, ((9.55, .02, -.355), (9.75, .06, -.365), (9.96, .065, -.399), (10.16, .0635, -.443), (10.37, .061, -.475), (10.57, .057, -.496), (10.78, .050, -.503), (hte(2.95) - .03, .046, -.500)))

    def pylon(m, y, a, b, lo, w, lead=.30, tail=.12, top=None):
        """Weapon pylon from station a to b with its lower edge along `lo`, sharp in front and at the rear."""
        loops = []
        for t in (0, .02, .05, .1, .18, .3, .5, .7, .82, .92, .97, 1):
            x = a + (b - a) * t; k = max(.06, min(1, math.sqrt(t / .28), math.sqrt((1 - t) / .30))); zl = lin(x, *zip(*lo)); under = (top(x) if top else wing_z(max(x, wing_le(y) + .03), y, -1) + .014)
            zt = min(under, zl + .02 + (x - a) / lead * (under - zl)) if x < a + lead else min(under, zl + .02 + (b - x) / tail * (under - zl)); q = min(.02, (zt - zl) / 3)
            loops.append([(x, y - w * k, zt), (x, y - w * k, zl + q), (x, y - w * k * .6, zl), (x, y + w * k * .6, zl), (x, y + w * k, zl + q), (x, y + w * k, zt)])
        loft(m, loops, 'Skin2')
    for y, a, b, l0, l1, w, lead in ((2.0, 7.514, 10.042, -.598, -.697, .066, .62), (2.955, 8.304, 10.941, -.603, -.714, .066, .75)):
        pylon(wing, y, a, b, [(a, l0), (b, l1)], w, lead, .10)
        for x in (a + .88, a + 1.55):                                    # sway braces
            box(wing, (x, y, lin(x, [a, b], [l0, l1]) + .008), (.085, .172, .024), 'Metal', .005); box(wing, (x, y, lin(x, [a, b], [l0, l1]) + .034), (.03, .145, .03), 'MetalDark', .005)
    slat = Mesh()
    for a, b in ((SLAT0, DOG - .003), (DOG + .003, SLAT1)):
        slat.extend(foil_panel(WP, ls(a + G * .3, b - G * .3, 9), wing_le, hle, 12, tb, le=True))
    fp = foil_panel(fore, [0, .06, .14, .25, .37, .5, .63, .76, .87, .94, .975, .992, 1], fore_le, fore_te, 22, tb, le=True)
    away = {m: (lambda x, y, z, m=m: (lambda a, b: (a / ATLAS.ATLAS, 1 - b / ATLAS.ATLAS))(*ATLAS.atlas(m, x + FORE_AT[0], abs(y) + FORE_AT[1], z))) for m in tb}
    fp.uv = [away.get(u, u) for u in fp.uv]                             # moved clear of the body's edge on the paint sheet
    CP0 = fore(0, 5.55, 0); CP1 = (5.55, 2.1, CP0[2] + (2.1 - CP0[1]) * .158)

    # ---------------------------------------------------------------- fin on the spine
    fu, FP = ('fin', 'finR'), lambda z, x, sd: (x, sd * fin_t(x, z), z)
    fin = Mesh()
    fin.extend(foil_panel(FP, [FIN0] + ls(.70, RUD1 + G, 14), fin_le, lambda z: fin_hinge(z) - G, 22, fu, le=True))
    fin.extend(foil_panel(FP, [RUD1 + G, 1.72, 1.80, 1.86], fin_le, fin_te, 24, fu, le=True)); fin.extend(foil_panel(FP, [1.8611, 2.0, 2.15, 2.3, 2.38, 2.40, 2.415, FIN1], fin_le, fin_te, 24, fu, le=True))
    rud = foil_panel(FP, [RUD0 + G, .40, .45, .50, .53, .557, .58, .60] + ls(.70, RUD1 - G, 11), lambda z: fin_hinge(z) + G, fin_te, 9, fu, bulge=True)
    for z in (.95, 1.30, 1.58):                                         # static wicks
        x = fin_te(z); tube(rud, [(x - .02, 0, z), (x + .11, 0, z + .01)], [.004, .002], 'Rubber', 4)
    # housing of the electronics near the top, with an aerial in front of it
    PODS = ((11.640, .010, .012, 1.940), (11.665, .042, .043, 1.940), (11.70, .062, .061, 1.940), (11.80, .075, .069, 1.935), (12.00, .091, .081, 1.927), (12.22, .082, .081, 1.919), (12.42, .0765, .0805, 1.9105), (13.00, .0805, .081, 1.885), (13.42, .081, .079, 1.868), (13.52, .062, .069, 1.863), (13.60, .049, .063, 1.8595), (13.66, .030, .042, 1.859), (13.672, .010, .014, 1.859))
    loft(fin, [[(x, w * sq(q, .5)[0], z + h * sq(q, .5)[1]) for q in circle(24)] for x, w, h, z in PODS], 'Skin2')
    lathe(fin, (13.655, 0, 1.859), (1, 0, 0), [(0, .030), (.018, .026), (.030, .014), (.034, 0)], 'NavR', 12)
    loft(fin, [[(x, w * a, 1.991 + h * b) for a, b in ((-1, -1), (1, -1), (.7, 1), (-.7, 1))] for x, w, h in ((12.30, .006, .006), (12.36, .034, .022), (12.52, .038, .028), (12.62, .030, .020), (12.64, .006, .010))], 'Skin2')
    tube(fin, [(10.675, 0, 1.230), (11.20, 0, 1.2075), (11.21, 0, 1.207), (11.38, 0, 1.200)], [.003, .012, .024, .025], 'Metal', 10)      # probe on the leading edge
    loft(fin, [[(x, .030 * a, z + b) for a, b in ((-1, -.030), (1, -.030), (1, .030), (-1, .030))] for x, z in ((11.36, 1.200), (11.52, 1.194))], 'Skin2')
    for s in (1, -1):
        q = [(11.70, .010), (11.845, .212), (11.905, .212), (11.965, .010)]; lp = [[(x, s * y, 1.4585 - (y * .02) + h) for x, y in q] for h in (.007, -.007)]; c = A(11.85, s * .1, 1.458)
        v, f = grid(lp, close=True); fin.add(v, orient(v, f, lambda p: p - c), 'Skin2')
        for l_, d in zip(lp, (1, -1)):
            fin.add(l_, orient(l_, [(0, 1, 2, 3)], lambda p: A(0, 0, d)), 'Skin2')
    build('Fin', fin, 'Airframe', 40)
    a, b = (fin_hinge(RUD0), 0, RUD0), (fin_hinge(RUD1), 0, RUD1)
    node('Rudder_hinge', 'Airframe', a, tuple(A(*b) - A(*a)), (-1, 0, 0)); build('Rudder', rud, 'Rudder_hinge', 40)
    RIG['Rudder'] = dict(axis='local X', min_deg=-28, max_deg=28, positive='trailing edge right')

    # ---------------------------------------------------------------- engine: twelve nozzle flaps with dark seals between them
    eng = Mesh(); NF = 12
    out = [(13.765, .432), (13.83, .428), (13.90, .418), (14.00, .396), (14.10, .368), (14.20, .335), (14.30, .299), (14.39, .262), (14.436, .240)]
    inn_ = [(13.62, .40), (13.80, .350), (14.00, .285), (14.20, .240), (14.35, .223), (14.438, .222)]
    lathe(eng, (0, 0, NOZ_Z), (1, 0, 0), [(13.66, .420), (13.745, .424), (13.752, .418), (13.756, .400), (13.70, .392)], 'MetalDark', 60)
    for k in range(NF):
        g0 = 2 * math.pi * (k + .5) / NF; P_ = lambda x, r, q: (x, r * math.cos(g0 + q), NOZ_Z + r * math.sin(g0 + q)); hw = lambda i: .2595 - .0040 * max(0, i - 5); away_ = lambda c: A(0, c[1], c[2] - NOZ_Z)
        rows = [[P_(x, r + d, q) for q, d in ((-hw(i), -.012), (-hw(i), .000), (-hw(i) * .55, .003), (0, .004), (hw(i) * .55, .003), (hw(i), .000), (hw(i), -.012))] for i, (x, r) in enumerate(out)]
        v, f = grid(rows); eng.add(v, orient(v, f, away_), 'NozzleOuter')
        rows = [[P_(x, r - .010, q) for q in (.21, math.pi / NF, 2 * math.pi / NF - .21)] for x, r in out]; v, f = grid(rows); eng.add(v, orient(v, f, away_), 'Hot')
        i = len(out) - 1; x_, r_ = out[-1]; e = [P_(x_, r_ + .004, 0), P_(x_, r_, hw(i)), P_(x_, r_ - .014, hw(i)), P_(x_, r_ - .014, -hw(i)), P_(x_, r_, -hw(i))]; eng.add(e, orient(e, [tuple(range(5))], lambda c: A(1, 0, 0)), 'NozzleOuter')
        loft(eng, [[P_(x, r + h, q) for q, h in ((-w, .002), (-w * .7, .008), (w * .7, .008), (w, .002))] for x, r, w in ((14.30, .302, .070), (14.37, .2735, .075), (14.41, .2560, .055))], 'NozzleOuter')      # small housing at the end of each flap
        for lo_, hi_, lift, m_ in ((-.236, .236, 0, 'NozzleInner'), (.21, 2 * math.pi / NF - .21, .010, 'Hot')):
            v, f = grid([[P_(x, r + lift, q) for q in ls(lo_, hi_, 5)] for x, r in inn_]); eng.add(v, orient(v, f, lambda c: -away_(c)), m_)
    lathe(eng, (0, 0, NOZ_Z), (1, 0, 0), [(14.425, .229), (14.439, .225), (14.41, .219)], 'NozzleInner', 48)
    burner(eng, 13.66, 0, NOZ_Z, .392, 1.1)
    build('Engine', eng, 'Airframe', 40); node('Exhaust', 'Airframe', (14.44, 0, NOZ_Z))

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
        move = lambda ys: foil_panel(WP, ys, lambda y: hte(y) + G, wing_te, 9, tb, bulge=True)
        inner_ = move([IN_Y + .008, 1.02, 1.088, 1.16, 1.232, 1.28, 1.34, 1.405, 1.45, 1.52, YR] + ls(1.72, SPLIT - .004, 9))
        ys = [IN_Y + .008, 1.02, 1.088, 1.16, 1.232, 1.34]; v, f = grid([[(wing_te(y), y, wing_z(wing_te(y), y, d)) for y in ys] for d in (1, -1)]); inner_.add(v, orient(v, f, lambda c: A(1, 0, 0)), 'SkinEdge')      # its inner end is blunt
        fairing(2.002, ((hte(2.0) + .03, .036, -.500), (11.08, .031, -.487), (11.21, .026, -.461), (11.34, .015, -.424), (11.45, .004, -.388)), inner_)
        outer_ = move(ls(SPLIT + .004, SLAT1 + .07, 12)); fairing(2.955, ((hte(2.95) + .03, .042, -.498), (11.12, .034, -.480), (11.25, .024, -.448), (11.36, .012, -.408), (11.41, .004, -.384)), outer_)
        control(f'Elevon_Inner_{T}', mid_(hte(IN_Y + .008), IN_Y + .008), mid_(hte(SPLIT - .004), SPLIT - .004), inner_, 24, te)
        control(f'Elevon_Outer_{T}', mid_(hte(SPLIT + .004), SPLIT + .004), mid_(hte(4.08), 4.08), outer_, 24, te)
        control(f'LEFlap_{T}', mid_(hle(SLAT0), SLAT0), mid_(hle(SLAT1), SLAT1), slat, 20, 'leading edge UP (use negative to droop)')
        control(f'Canard_{T}', CP0, CP1, fp, 30, te)
        m = Mesh(); tube(m, [(CP0[0], .90, CP0[2] - .008), (CP0[0], 1.0, CP0[2] + .006)], [.030, .030], 'MetalDark', 14); build(f'CanardShaft_{T}', side_mesh(m, s), 'Airframe')

    # ---------------------------------------------------------------- canopy and cockpit: one seat, the canopy opens to the left
    build('WindscreenFrame', arch.slab(.020, 'CockpitDark', skip_center=True).both(), 'Airframe')
    build('Windscreen', screen.outer('Glass', uv=False).both(), 'Airframe', 180)
    CX = 4.3
    node('canopy', 'Airframe', (CX, foot_y(CX) - .01, foot(CX) + .01), (1, 0, 0))
    build('CanopyFrame', frame.slab(.022, 'CockpitDark', skip_center=True).both(), 'canopy')
    build('CanopyGlass', canopy.outer('Glass', uv=False).both(), 'CanopyFrame', 180)
    RIG['CanopyFrame'] = dict(axis='local X', open_deg=48)
    floor, ck, rows = (lambda x: lin(x, [2.14, 2.62, 2.80, 4.36, 4.46, 5.15], [.22, .20, -.045, -.045, .33, .37])), Mesh(), []
    for x in seg((2.14, 3.36, 13), (3.42, REAR - .03, 20)):
        y, z = foot_y(x), foot(x); fl = min(floor(x), z - .05); low_ = fl < .1
        rows.append([(x, max(y - .012, .01), z + .006), (x, max(y - .032, .008), z - .04), (x, max(.006, y - (.05 if low_ else .055)), min(.22, z - .05) if low_ else z - .048), (x, max(.005, y - .10), fl), (x, 0, fl)])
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
        x, y, z = p; y *= lin(x, [2.3, 2.8, 3.2], [.62, .76, .88]); return x, y, min(z, up1(x, y) - .055)
    one, pilot = crew(EYE)
    pilot = pilot.moved(lambda p: (p[0], p[1], min(p[2], up1(p[0], p[1]) - .055)))
    ck.extend(some(one, lambda c: c[0] < 4.52).moved(fit))
    box(ck, (4.76, 0, .44), (.56, .44, .20), 'CockpitDark', .04); box(ck, (4.72, 0, .552), (.40, .32, .035), 'Cockpit', .012)      # avionics behind the seat
    for y in (-.12, .12):
        tube(ck, [(4.44, y, .36), (4.50, y, .60)], [.015, .015], 'Metal', 8)
    xb = REAR - .035; q = [(xb, float(y) * .97, float(z) - .012) for y, z in row(TOP, xb, 2)]; q += [(x, -y, z) for x, y, z in q[-1:0:-1]]      # bulkhead that closes the cockpit under the hood
    ck.add(q, orient(q, [tuple(range(len(q)))], lambda c: A(-1, 0, 0)), 'CockpitDark')
    build('Cockpit', ck, 'Airframe', 40)
    node('PilotEye', 'Airframe', EYE); build('Pilot', pilot, 'Airframe', 50)

    # ---------------------------------------------------------------- main gear: swings forward about one slanting pin, which turns the wheel so that it ends up lying along the wing's underside
    R, W = .370, .240
    PV, AX = A(*PIVOT), A(8.590, 1.090, GROUND + R)
    axis, deg, stow = stow_turn(PV, AX, A(*WHEEL_IN), A(*AXLE_IN)); print('main leg turns', round(deg, 1), 'wheel stowed at', np.round(stow, 3))
    FT = A(8.602, 1.055, AX[2]); d_l = FT - PV
    at = lambda t, dx=0, dy=0: tuple(PV + d_l * t + (dx, dy, 0))
    mg = Mesh(); k_ = A(*axis)
    tube(mg, [tuple(PV - k_ * .10), tuple(PV + k_ * .10)], [.046, .046], 'GearWhite', 16); tube(mg, [tuple(PV - k_ * .12), tuple(PV + k_ * .12)], [.028, .028], 'MetalDark', 12)      # the pin it turns on
    tube(mg, [at(-.02), at(.06), at(.24), at(.40)], [.055, .066, .066, .064], 'GearWhite', 20); tube(mg, [at(.36), at(.375), at(.50), at(.515)], [.066, .088, .088, .068], 'GearWhite', 20)
    tube(mg, [at(.50), at(.56)], [.064, .060], 'GearWhite', 20); tube(mg, [at(.555), at(.575)], [.068, .068], 'MetalDark', 18)
    tube(mg, [at(.56), at(.66)], [.048, .048], 'Chrome', 16)
    # the lower end reaches round to the inner side of the wheel
    arm = [(-1.100, .940, 1.140, .062), (-1.170, .925, 1.135, .070), (-1.215, .908, 1.080, .072), (-1.255, .905, .968, .072), (-1.300, .905, .960, .071), (-1.50, .905, .960, .070), (AX[2] - .02, .905, .960, .064), (AX[2] - .072, .910, .955, .034)]
    loft(mg, [[(8.602 + a * h + (z + 1.1) * -.02, y, z + b) for a, y, b in ((-1, y0, 0), (-.8, y0 - .004, 0), (.8, y0 - .004, 0), (1, y0, 0), (1, y1, 0), (.8, y1 + .004, 0), (-.8, y1 + .004, 0), (-1, y1, 0))] for z, y0, y1, h in arm], 'GearWhite')
    tube(mg, [(AX[0], .915, AX[2]), tuple(AX - (0, .040, 0))], [.050, .046], 'GearWhite', 16)
    lathe(mg, tuple(AX - (0, .125, 0)), (0, 1, 0), [(0, .055), (0, .150), (.045, .150), (.045, .055)], 'MetalDark', 24)
    for a in circle(8):
        x, z = AX[0] + .120 * math.cos(a), AX[2] + .120 * math.sin(a); tube(mg, [(x, .955, z), (x, .985, z)], [.022, .022], 'Metal', 8)      # pistons of the brake
    for q in (-.042, .042):                                             # torque links behind the leg
        tube(mg, [at(.44, .080, q), at(.545, .270, q * .5)], [.021, .015], 'GearWhite', 8); tube(mg, [at(.545, .270, q * .5), at(.655, .070, q)], [.015, .021], 'GearWhite', 8)
    for t, dx, w in ((.44, .080, .055), (.545, .270, .034), (.655, .070, .055)):
        tube(mg, [at(t, dx, -w), at(t, dx, w)], [.021, .021], 'MetalDark', 10)
    tube(mg, [at(.22, -.045, -.105), at(.22, -.075, -.105)], [.040, .048], 'MetalDark', 14, (True, False)); lathe(mg, at(.22, -.076, -.105), (-1, 0, 0), [(-.012, .046), (.003, .030), (.007, 0)], 'LandingLight', 14); tube(mg, [at(.22, 0, 0), at(.22, -.03, -.10)], [.018, .018], 'GearWhite', 8)      # landing light
    for dy in (-.030, .034):                                            # hydraulic lines
        tube(mg, [at(.04, .058, dy), at(.22, .072, dy), at(.35, .080, dy), at(.44, .098, dy * 1.4), at(.62, .060, dy * 1.2)], [.008] * 5, 'Rubber', 6)
    tube(mg, [at(BR_T, -.080, -.040), at(BR_T, -.080, .040)], [.032, .032], 'GearWhite', 12)      # lug for the drag brace
    mw = Mesh(); wheel(mw, tuple(AX), R, W, .205, 8)
    for sd in (1, -1):
        T, s = left_right(sd); n = f'Gear_Main_{T}'; fx = lambda v_: tuple(v_) if s > 0 else (-v_[0], v_[1], -v_[2])
        hinge_open(n, flip(PV, s), fx(axis), side_mesh(mg, s), 'gear', deg, tuple(np.array(flip(stow, s)) - np.array(flip(AX, s)))); track_leg(n)
        node(f'Wheel_Main_{T}_axle', n, flip(AX, s), (0, -1, 0)); build(f'Wheel_Main_{T}', side_mesh(mw, s), f'Wheel_Main_{T}_axle')
        folding_brace(n, flip(BR_F, s), flip(at(BR_T, -.080), s), flip(BR_BEND, s), .024)

    # ---------------------------------------------------------------- nose gear: one wheel on a trailing arm, folds straight back; the strut draws in on the way
    r, w_ = .210, .147
    NP_, NA = A(3.545, 0, -.315), A(3.722, 0, GROUND + r); FT_ = A(3.555, 0, -1.70)
    N = lambda z, dx=0, dy=0: (NP_[0] + (FT_[0] - NP_[0]) * (NP_[2] - z) / (NP_[2] - FT_[2]) + dx, dy, z); ng, ns = Mesh(), Mesh()
    tube(ng, [tuple(NP_ + (0, -.180, 0)), tuple(NP_ + (0, .180, 0))], [.028, .028], 'GearWhite', 14)
    for q in (-1, 1):
        tube(ng, [tuple(NP_ + (0, q * .16, 0)), N(-.80, 0, q * .100), N(-.99, 0, q * .045)], [.024, .024, .022], 'GearWhite', 10)
    tube(ng, [N(-.29), N(-.60), N(-1.06)], [.046, .053, .053], 'GearWhite', 18); tube(ng, [N(-1.00), N(-1.02), N(-1.16), N(-1.18)], [.055, .070, .070, .058], 'GearWhite', 20)
    tube(ng, [N(-1.18), N(-1.205)], [.076, .076], 'MetalDark', 20)
    for z, h in ((-1.055, .020), (-1.125, .024)):
        tube(ng, [N(z, -.01, -.13), N(z, -.01, .13)], [h * 1.7, h * 1.7], 'GearWhite' if h < .022 else 'MetalDark', 14)      # steering motor
    for dy in (-.09, .09):                                              # taxi lights
        tube(ng, [N(-1.06, -.03, dy), N(-1.06, -.095, dy)], [.030, .042], 'MetalDark', 14, (True, False)); lathe(ng, N(-1.06, -.096, dy), (-1, 0, 0), [(-.012, .040), (.003, .026), (.007, 0)], 'LandingLight', 14)
    for dy in (-.045, .045):
        tube(ng, [N(-.50, .052, dy), N(-.90, .062, dy), N(-1.13, .082, dy * 1.2)], [.007] * 3, 'Rubber', 6)
    tube(ng, [N(-.90, -.085, -.034), N(-.90, -.085, .034)], [.028, .028], 'GearWhite', 12); box(ng, N(-.90, -.058), (.055, .050, .050), 'GearWhite', .006)      # lug for the drag strut
    # the part that slides: rod, knuckle and the arm on the wheel's right
    tube(ns, [N(-1.10), N(-1.48)], [.040, .040], 'Chrome', 16); tube(ns, [N(-1.46), N(-1.475), N(-1.535), N(-1.55)], [.046, .064, .064, .048], 'GearWhite', 18)
    box(ns, (3.505, 0, -1.535), (.135, .125, .060), 'GearWhite', .012); tube(ns, [(3.452, -.115, -1.560), (3.452, .080, -1.560)], [.040, .040], 'GearWhite', 14); tube(ns, [(3.452, -.128, -1.560), (3.452, .092, -1.560)], [.022, .022], 'MetalDark', 10)
    u = A(NA[0] - 3.452, NA[2] + 1.560); u /= np.linalg.norm(u); p_ = A(-u[1], u[0]); Lf = math.hypot(NA[0] - 3.452, NA[2] + 1.560); pt = lambda t, h: (3.452 + u[0] * t + p_[0] * h, -1.560 + u[1] * t + p_[1] * h)
    loft(ns, [[(pt(t, h * a)[0], y, pt(t, h * a)[1]) for a, y in ((-1, y0), (1, y0), (1, y1), (-1, y1))] for t, h, y0, y1 in ((-.045, .022, -.118, -.086), (-.02, .046, -.120, -.084), (Lf * .6, .044, -.121, -.084), (Lf + .01, .038, -.121, -.084), (Lf + .040, .016, -.119, -.086))], 'GearWhite')
    tube(ns, [tuple(NA - (0, .128, 0)), tuple(NA - (0, .024, 0))], [.026, .026], 'MetalDark', 14)
    q0, q1 = N(-1.515, -.030), pt(Lf * .45, .03); tube(ns, [(q0[0] + .05, -.052, -1.500), (q1[0], -.075, q1[1])], [.020, .015], 'Chrome', 10)      # damper of the arm
    nw = Mesh(); wheel(nw, tuple(NA), r, w_, .112, 8)
    LN = math.dist(NP_, NA) - NOSE_IN; tilt = math.degrees(math.atan2(NA[0] - NP_[0], NP_[2] - NA[2]))
    hinge_open('Gear_Nose', tuple(NP_), (0, -1, 0), ng, 'gear', 90 - tilt + math.degrees(math.asin((NOSE_Z - NP_[2]) / LN)), (1, 0, .3)); track_leg('Gear_Nose')
    sl = A(*N(-1)) - A(*N(-1.7)); sl = sl / np.linalg.norm(sl) * NOSE_IN
    node('Gear_Nose_Strut_slide', 'Gear_Nose', tuple(N(-1.2)), (0, -1, 0)); build('Gear_Nose_Strut', ns, 'Gear_Nose_Strut_slide', 40); RIG['Gear_Nose_Strut'] = dict(shift=list(P.NODES['Gear_Nose_Strut_slide'].to_3x3().inverted() @ P.Vector((sl[1], sl[0], sl[2]))))
    node('Wheel_Nose_axle', 'Gear_Nose_Strut', tuple(NA), (0, -1, 0)); build('Wheel_Nose', nw, 'Wheel_Nose_axle')
    piston('Gear_Nose', (3.170, 0, -.435), N(-.90, -.085), .021, reach=(.62, .92))

    # ---------------------------------------------------------------- missiles for the model on its own; the game hides them and hangs the chosen loadout instead
    meteor = missile(3.65, .089, .50, (2.30, .95, .92, .030, .02), (3.22, .36, .22, .20, .20), 'MissileBody', 'MissileNose', None)
    iris = missile(2.94, .0635, .22, (.86, 1.20, 1.05, .050, .10), (2.62, .25, .15, .16, .12), 'MissileBody', 'MissileNose', 'Glass9')
    rack = Mesh()
    for s in (1, -1):
        for body, (x, y, z), rise in STORES:
            if y or s > 0:
                rack.extend({'M': meteor, 'I': iris}[body].moved(lambda p: (p[0] + x, (p[1] + y) * s, p[2] + z - p[0] * rise)))
    build('Missiles', rack, 'Airframe')

    # ---------------------------------------------------------------- arrestor hook under the tail
    HP, HE = A(12.05, 0, -.905), A(13.70, 0, -.800); u = (HE - HP) / np.linalg.norm(HE - HP); Lh = float(np.linalg.norm(HE - HP)); hk = Mesh(); at = lambda a, y=0, z=0: tuple(HP + u * a + (0, y, z))
    tube(hk, [at(0, -.05), at(0, .05)], [.026, .026], 'MetalDark', 12); tube(hk, [at(0), at(.15), at(Lh)], [.026, .020, .018], 'Metal', 12); tube(hk, [at(Lh - .10), at(Lh)], [.026, .026], 'MetalDark', 12)
    tube(hk, [at(Lh, 0), at(Lh + .04, 0, -.012), at(Lh + .052, 0, -.040), at(Lh + .02, 0, -.062)], [.026, .026, .022, .012], 'MetalDark', 10)
    low = lambda a: min(HP[2] + (x - HP[0]) * -math.sin(a) + (z - HP[2]) * math.cos(a) for x, _, z in hk.v)
    hinge_open('TailHook', tuple(HP), (0, -1, 0), hk, 'Airframe', next((d / 4 for d in range(280) if low(math.radians(d / 4)) < GROUND + .04), 62), (0, 0, -1))

    # ---------------------------------------------------------------- fittings
    ft = Mesh()
    loft(ft, [[(x, y, z) for y, z in ((-.060, lo1(x, 0) + .02), (-.060, zb), (.060, zb), (.060, lo1(x, 0) + .02))] for x, zb in ((11.62, -.898), (11.78, -.930), (11.94, -.938), (12.02, -.938), (12.035, -.915))], 'Skin2')      # housing of the hook's pivot
    pylon(ft, 0, 7.218, 9.387, [(7.218, -1.040), (9.387, -1.128)], .064, .30, .14, top=lambda x: lo1(x, 0) + .015)
    for x in (7.95, 8.55):
        box(ft, (x, 0, lin(x, [7.218, 9.387], [-1.040, -1.128]) + .008), (.085, .165, .024), 'Metal', .005)
    # pitot tube and the two small strakes that steady the air over the nose
    tube(ft, [(-.776, 0, -.293), (-.60, 0, -.2885), (-.10, 0, -.272), (-.092, 0, -.2715), (.03, 0, -.262)], [.0055, .008, .0125, .021, .0275], 'Metal', 14)
    for s in (1, -1):
        q = [(-.060, .013, -.262), (.070, .020, -.262), (.262, .118, -.244), (.322, .172, -.238), (.322, .110, -.238), (-.05, .008, -.262)]; q = [(-.060, .012, -.262), (.240, .166, -.241), (.322, .172, -.238), (.322, .100, -.238)]
        v = [(x, s * y, z + d) for d in (.003, -.003) for x, y, z in q]; ft.add(v, orient(v, [(0, 1, 2, 3), (4, 5, 6, 7)] + [(i, (i + 1) % 4, (i + 1) % 4 + 4, i + 4) for i in range(4)], (.2, s * .1, -.245)), 'Skin2')
        # roots of the canards
        loft(ft, [[(x, s * y, z) for y, z in ((.86, z0), (y1 - .02, z0), (y1, z0 + .02), (y1, z1 - .02), (y1 - .02, z1), (.86, z1 + .006))] for x, y1, z0, z1 in ((4.225, .905, .055, .108), (4.27, .928, .040, .126), (4.35, .977, .036, .150), (4.44, 1.030, .036, .172), (4.475, 1.050, .050, .170), (4.50, 1.046, .066, .180), (4.60, 1.024, .066, .186), (4.80, .986, .070, .192), (5.00, .966, .076, .196), (5.20, .960, .084, .198), (5.40, .9575, .092, .196), (5.46, .950, .110, .190))], 'Skin2')
        # long housings beside the keel, from the intakes to the wheel bays; the gun fires from the left one
        H = ((3.66, .316, .366, -.560, .3), (3.72, .306, .370, -.592, .35), (3.80, .298, .373, -.607, .4), (3.95, .294, .374, -.612, .4), (4.20, .294, .374, -.620, .4), (4.40, .294, .376, -.632, .5), (4.60, .293, .383, -.639, .75), (4.90, .277, .392, -.664, .95), (5.05, .263, .405, -.689, 1), (5.20, .249, .420, -.715, 1), (5.40, .232, .437, -.747, 1), (5.70, .214, .456, -.785, 1), (5.95, .206, .464, -.806, 1), (6.20, .208, .463, -.817, 1), (6.50, .222, .447, -.822, 1), (6.80, .250, .418, -.821, 1), (6.95, .272, .397, -.817, 1), (7.03, .296, .372, -.808, 1))
        loft(ft, [[(x, s * ((a + b) / 2 + (b - a) / 2 * sq(q, lin(k, [.3, 1], [.35, .85]))[0]), (zt := lin((a + b) / 2, [a, b], [lo1(x, a), lo1(x, b)] if x > 4.3 else [-.57, -.53]) + .01) + (zb - zt) * abs(sq(q, lin(k, [.3, 1], [.35, .85]))[1]) if q > math.pi + 1e-6 and q < 2 * math.pi - 1e-6 else lin((a + b) / 2 + (b - a) / 2 * math.cos(q), [a, b], [-.50, -.44]) + (0 if x < 4.5 else -.10)) for q in circle(28)] for x, a, b, zb, k in H], 'Skin2')
        # stubs under the belly for the inner pylons
        q = [(7.55, .398, .53, -.8), (7.8, .397, .541, -.812), (8.2, .395, .523, -.816), (8.6, .394, .535, -.830), (9.0, .392, .535, -.846), (9.3, .400, .53, -.856), (9.46, .44, .49, -.850)]
        loft(ft, [[(x, s * y, z) for y, z in ((a, lo1(x, a) + .02), (a, zb), (b, zb), (b, lo1(x, b) + .02))] for x, a, b, zb in q], 'Skin2')
        pylon(ft, s * .4595, 7.313, 9.482, [(7.313, -1.012), (9.482, -1.100)], .060, .30, .14, top=lambda x: lo1(x, .46) + .02)
        for x in (8.05, 8.65):
            box(ft, (x, s * .4595, lin(x, [7.313, 9.482], [-1.012, -1.100]) + .008), (.085, .155, .024), 'Metal', .005)
        # missile warning sensors on the intakes, small canted fins above them, vanes and lamps
        blob(ft, (5.26, s * .945, -.336), (.140, .036, .034), 'Skin2', 16, 8); blob(ft, (5.20, s * .966, -.336), (.040, .020, .020), 'Visor', 12, 6)
        v = [(x, s * y, z) for x, y, z in ((6.20, .843, .238), (6.565, .800, .240), (6.60, .905, .324), (6.385, .934, .328), (6.21, .853, .230), (6.565, .815, .225), (6.60, .912, .316), (6.385, .942, .320))]; ft.add(v, orient(v, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], (6.44, s * .87, .275)), 'Skin2')
        x, z = 2.475, -.091; y = flank(x, z)[1]; tube(ft, [(x, s * (y - .01), z), (x, s * (y + .012), z)], [.016, .012], 'MetalDark', 10); v = [(a, s * b, z + d) for d in (.004, -.004) for a, b in ((2.463, y + .008), (2.545, .546), (2.572, .546), (2.490, y + .008))]; ft.add(v, orient(v, [(0, 1, 2, 3), (4, 5, 6, 7)] + [(i, (i + 1) % 4, (i + 1) % 4 + 4, i + 4) for i in range(4)], (2.515, s * (y + .546) / 2, z)), 'Metal')
        # pointed probes and lamps beside the tail
        def spindle(x, r):
            z = lin(x, [12.45, 13.25], [-.112, -.180]); y = flank(max(x, 12.52), z)[1] + .010; return [(x, s * (y + r * math.cos(q)), z + r * math.sin(q)) for q in circle(14)]
        loft(ft, [spindle(x, r) for x, r in ((12.45, .002), (12.52, .015), (12.60, .025), (12.662, .029))], 'Skin2'); loft(ft, [spindle(x, r) for x, r in ((12.668, .031), (12.74, .032), (12.90, .026), (13.08, .016), (13.24, .003))], 'Skin2')
        loft(ft, [[(x, s * y, z) for y, z in ((yo - .14, z1 + .012), (yo - .035, z1), (yo, z1 - .03), (yo - .002, z0 + .03), (yo - .03, z0), (yo - .14, z0 - .01))] for x, yo, z0, z1 in ((12.575, .748, -.455, -.335), (12.60, .765, -.480, -.300), (12.72, .741, -.476, -.303), (12.90, .700, -.474, -.309), (13.10, .643, -.462, -.306), (13.25, .601, -.450, -.306), (13.40, .560, -.436, -.312), (13.455, .543, -.430, -.316), (13.460, .520, -.420, -.330))], 'Skin2')      # drive of the airbrake
        loft(ft, [[(x, s * (.500 + (y - .5) * k), -.361 + z * k) for y, z in ((.462, -.036), (.500, -.038), (.528, -.012), (.528, .014), (.500, .036), (.470, .036))] for x, k in ((13.36, 1.1), (13.485, 1), (13.54, .82), (13.575, .5))], 'NavR' if s > 0 else 'NavG')
        # cooling air: outlets in the side of the spine under the fin, small ones on the trunk
        def on_spine(x, z):
            p = np.array(row(TOP, x, 4)); k = p[:, 0] > .10; p = p[k]; o_ = np.argsort(p[:, 1]); return float(np.interp(z, p[o_, 1], p[o_, 0]))
        if s > 0:                                                       # the left side only
            def slot(w, d):                                             # a slanting slot with round ends
                L = .115; u_ = A(.82, .57); n_ = A(-.57, .82); pts = [A(11.355, .440) + u_ * (math.copysign(L, math.cos(q)) + w * math.cos(q)) + n_ * w * math.sin(q) for q in ls(.01, 2 * math.pi + .01, 21)[:-1]]
                return [(x, s * (on_spine(x, z) + d), z) for x, z in pts]
            r_ = [slot(.064, -.004), slot(.062, .007), slot(.053, .007), slot(.050, .003)]; v, f = grid(r_, close=True); ft.add(v, orient(v, f, lambda c: A(0, s, 0)), 'Skin2'); r_ = slot(.051, .0035); ft.add(r_, orient(r_, [tuple(range(20))], lambda c: A(0, s, 0)), 'Hot')
        for x, y in ((11.00, .597), (11.27, .348), (11.00, .769)):
            z = up1(x, y); n_ = A(0, up1(x, y - .03) - up1(x, y + .03), .06); n_ /= np.linalg.norm(n_); lathe(ft, (x, s * y, z), (n_[0], s * n_[1], n_[2]), [(-.02, .030), (.006, .030), (.007, .022), (-.01, .020)], 'Skin2', 12); lathe(ft, (x, s * y, z), (n_[0], s * n_[1], n_[2]), [(.002, .022), (.002, 0)], 'Hot', 12)
        for x0, x1, y, w in ((9.70, 9.89, .797, .055),):
            z = lambda x, y: up1(x, y); lp = [[(x, s * (y + a * w), z(x, y + a * w) + h * (1 - a * a) ** .5 + .002 if abs(a) < 1 else z(x, y + a * w) - .004) for a in ls(-1, 1, 9)] for x, h in ((x0, .030), (x0 + .05, .034), (x1 - .04, .014), (x1, .002))]
            v, f = grid(lp); ft.add(v, orient(v, f, lambda c: A(0, .3 * s, 1)), 'Skin2'); q = [(x0, *p[1:]) for p in lp[0]]; ft.add(q, orient(q, [tuple(range(9))], lambda c: A(-1, 0, 0)), 'Hot')
    # the infrared sensor ahead of the windscreen, right of the middle
    blob(ft, (2.078, -.083, .322), (.068, .064, .067), 'Visor', 20, 10); loft(ft, [[(x, -.083 - .008 * (x - 2.08) + .0665 * k * sq(a, .9)[0], .322 + dz + .068 * k * sq(a, .9)[1]) for a in circle(20)] for x, k, dz in ((2.082, 1, 0), (2.10, 1.03, 0), (2.18, 1.06, .008), (2.28, .92, .022), (2.38, .55, .040), (2.44, .15, .055))], 'Skin2')
    # gun: the muzzle in the front end of the left housing
    lathe(ft, (3.735, .334, -.572), (-1, 0, 0), [(-.10, .020), (.085, .020), (.09, .014), (.02, .012)], 'MetalDark', 14)
    e = [(3.655, y, z) for y, z in ((.312, -.592), (.358, -.592), (.366, -.555), (.312, -.555))]
    # aerials, lamps
    blade(ft, 6.76, 7.215, up1(7.0, 0) - .01, 7.105, 7.270, 1.043, t=.010); blade(ft, 11.190, 11.360, -.890, 11.330, 11.450, -1.021, t=.007); blade(ft, 12.74, 13.045, lo1(12.9, 0) + .02, 12.770, 13.010, -.846, t=.005)
    blade(ft, 7.62, 7.70, up1(7.66, 0) - .01, 7.66, 7.71, .685, t=.006); blade(ft, 10.23, 10.31, .69, 10.27, 10.32, .770, t=.006); blade(ft, 2.565, 2.680, lo1(2.6, 0) + .01, 2.690, 2.790, -.785, t=.007)
    loft(ft, [[(x, w * math.cos(q), lo1(x, 0) + .015 - h * abs(math.sin(q)) if math.sin(q) < -1e-6 else lo1(x, 0) + .015) for q in circle(18)] for x, w, h in ((6.44, .02, .02), (6.46, .050, .045), (6.50, .068, .075), (6.57, .080, .088), (6.68, .070, .083), (6.78, .053, .072), (6.94, .024, .040), (6.99, .006, .017))], 'Skin2')
    loft(ft, [[(x, w * a, z) for a, z in ((-1, lo1(x, 0) + .01), (-.7, zb), (.7, zb), (1, lo1(x, 0) + .01))] for x, w, zb in ((10.46, .038, -.915), (10.50, .040, -.948), (10.62, .031, -.941), (10.70, .019, -.931), (10.79, .004, -.912))], 'Skin2')
    blob(ft, (8.20, 0, up1(8.2, 0) + .002), (.055, .020, .022), 'NavR', 12, 6); blob(ft, (6.62, -.62, lo1(6.62, .62) - .006), (.050, .028, .024), 'NavR', 12, 6)
    build('Fittings', ft, 'Airframe')

    # ---------------------------------------------------------------- markings
    D = Decals()
    ROUND, CODE, SERIAL, NOSTEP, RESCUE, WARN, BADGE = (0, 0, .5, .25), (.5, 0, 1, .25), (0, .25, .5, .375), (0, .375, .25, .4375), (0, .4375, .25, .5), (.25, .375, .5, .5), (.5, .25, .75, .5)
    D.put(lambda u, v: (10.05 - v, 3.25 - u, wing_z(10.05 - v, 3.25 - u, 1)), -.50, .50, -.25, .25, ROUND, (0, 0, 1), 14, 8)
    D.put(lambda u, v: (10.35 - v, -3.55 + u, wing_z(10.35 - v, 3.55 - u, -1)), -.30, .30, -.15, .15, ROUND, (0, 0, -1), 6, 4)
    for s in (1, -1):
        d = 1 if s > 0 else -1; on = lambda x, z: (x, s * fin_t(x, z), z)      # text reads aft on the left side and forward on the right
        D.put(lambda u, v: flank(1.62 + d * u, -.08 + v, s), -.30, .30, -.15, .15, ROUND, (0, s, 0), 12, 8)
        D.put(lambda u, v: flank(3.06 + d * u, .16 + v, s), -.18, .18, -.045, .045, RESCUE, (0, s, .1), 6, 2)
        D.put(lambda u, v: (4.62 + d * u, s * wall_y(4.62, -.15 + v), -.15 + v), -.10, .10, -.10, .10, WARN, (0, s, 0), 3, 3)
        D.put(lambda u, v: on(12.35 + d * u, 1.36 + v), -.38, .38, -.20, .20, CODE, (0, s, 0), 8, 5)
        D.put(lambda u, v: on(12.05 + d * u, .84 + v), -.42, .42, -.085, .085, SERIAL, (0, s, 0), 8, 2)
        D.put(lambda u, v: on(12.55 + d * u, 1.12 + v), -.09, .09, -.09, .09, BADGE, (0, s, 0), 4, 4)
        for y in (1.9, 3.3):
            D.put(lambda u, v: (hte(y) - .16 - v, (y - u * d) * s, wing_z(hte(y) - .16 - v, y - u * d, 1)), -.18, .18, -.045, .045, NOSTEP, (0, 0, 1), 3, 1)
    build('Decals', D.m, 'Airframe', 60)
    L_ = Decals()
    for s in (1, -1):
        L_.put(lambda u, v: flank(2.10 + u, .06 + v + u * .06, s), 0, .40, 0, .05, (0, 0, 1, 1), (0, s, .1), 5, 1)
        L_.put(lambda u, v: flank(12.10 + u, -.02 + v, s), 0, .40, 0, .05, (0, 0, 1, 1), (0, s, .3), 5, 1)
        L_.put(lambda u, v: (12.55 + u + v * .8, s * fin_t(12.55 + u + v * .8, 1.60 + v), 1.60 + v), 0, .05, 0, .18, (0, 0, 1, 1), (0, s, 0), 1, 3)
    L_.m.m = ['FormationLight'] * len(L_.m.m); L_.m.uv = [None] * len(L_.m.uv)
    build('FormationLights', L_.m, 'Airframe', 60)
    P.save(sys.argv[1], 'rig_gripen.json')


def c0_away(c, c0):
    """Towards the middle of the opening."""
    return np.array([0, c0[0] - c[1], c0[1] - c[2]])


def stow_turn(P, A, A1, w1):
    """Axis and angle in degrees of the one turn about P that brings the axle's middle from A towards A1 and lays the axle, level across the jet at first, as close as it can along w1."""
    a = (A - P) / np.linalg.norm(A - P); b = (A1 - P) / np.linalg.norm(A1 - P); w = np.array([0, 1., 0]); k = a @ w
    u = w1 - b * (w1 @ b); u /= np.linalg.norm(u); w1 = b * k + u * math.sqrt(1 - k * k)
    fr = lambda p, q: np.array([p, (r := q - p * (p @ q)) / np.linalg.norm(r), np.cross(p, r) / np.linalg.norm(r)]).T
    R = fr(b, w1) @ fr(a, w).T; g = math.acos(max(-1, min(1, (np.trace(R) - 1) / 2)))
    return tuple(np.array([R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]]) / (2 * math.sin(g))), math.degrees(g), P + b * np.linalg.norm(A - P)


DOOR_OUT, DOOR_WIDE, DOOR_IN, DOOR_REAR = 50, 74.6, 66, 104          # the outer door swings wider while the wheel passes
PIVOT = (8.7016, 1.0530, -.3789)
WHEEL_IN, AXLE_IN = (7.7217, .9354, -.2881), (.2808, .2581, .9661)                # where the main wheel is stowed, and the way its axle then points
BR_T, BR_F, BR_BEND = .317, (8.092, .850, -.497), (-.557, -.495, .666)          # where the drag brace meets the leg and the bay, and the way its knee folds
NOSE_IN, NOSE_Z = .240, -.315                                         # how far the nose strut draws in, and the height of the stowed wheel
STORES = (('I', (9.10, 4.395, -.400), .008), ('M', (7.05, 2.955, -.815), .028), ('M', (6.55, .4595, -1.165), .028))      # nose of each missile and how much it drops towards the tail

if __name__ == '__main__':
    main()
