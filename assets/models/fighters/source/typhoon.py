"""Builds the Eurofighter Typhoon in Blender's Python module. Usage: python typhoon.py out.blend

The outer shape is in typhoonshape.py. It and the landing gear follow measurements of a reference model that is not in the repository."""
import math
import sys
import bpy
import numpy as np
from hull import Atlas, use

ATLAS = Atlas(16.4, 5.65, (11.0, .75, 5.62), 1.60, right=False)
CG = 8.5
kit = use(ATLAS, CG)
import typhoonshape as F      # noqa: E402
from rings import soften, split, stations      # noqa: E402
from shape_tools import lin      # noqa: E402
from typhoonshape import (BELLY, F0, FIN0, FIN1, JOIN, LIP, MOUTH, NOSE, NOZ_Y, NOZ_Z, RUD0, RUD1, SHOULDER, SIDE, SLAT0, SLAT1, SPLIT, STING, STING_END, TAIL, TIP, TOP, UNDERW, WALL, YR,      # noqa: E402
                          field, fin_hinge, fin_le, fin_t, fin_te, flank, fore, fore_le, fore_te, hle, hte, lo1, outline, row, up1, wall_y, wing_le, wing_te, wing_z)

GROUND = -1.98
EYE = (4.02, 0, 1.215)
foot = lambda x: float(SIDE(x)[0, 1])                   # height at which canopy and spine meet the body
foot_y = lambda x: float(SIDE(x)[0, 0])
CAN0, CAN1, REAR = 2.10, 3.50, 6.07                     # windscreen frame, joint between windscreen and canopy, rear end of the canopy
SCREEN = [(x, foot(x) + lin(x, [2.33, 2.6, 3.5], [.026, .036, .042])) for x in (2.33, 2.45, 2.6, 2.75, 2.9, 3.05, 3.2, 3.33, 3.45)] + [(3.465, foot(3.46) + .07), (3.462, 1.1), (3.440, 1.7), (2.325, 1.7)]
CANOPY = [(3.505, foot(3.5) + .10), (3.525, foot(3.5) + .050)] + [(x, foot(x) + .042) for x in np.linspace(3.56, 5.72, 15)] + [(5.775, foot(5.8) + .052), (5.815, foot(5.8) + .076), (5.842, foot(5.8) + .112), (5.856, foot(5.8) + .16), (5.862, 1.1), (5.862, 1.7), (3.480, 1.7), (3.502, 1.1)]
SILL = [(x, foot(x) + .012) for x in (2.27, 2.5, 2.8, 3.2, 3.6, 4.0, 4.4, 4.8, 5.2, 5.6, 5.85)]      # lower edge of the glass, for the cockpit seen from inside
NOSE_DOOR = [(5.60, -.02), (5.60, .115), (5.70, .200), (7.12, .200), (7.12, -.02)]
BAY = (8.90, 9.78)                                      # main wheel bay, front and rear
IN0, IN1, OUT1 = .185, (1.058, 1.118), 1.955             # inner edge of the belly door, joint between the two doors at its front and rear end (just below the corner under the wing), outer edge of the wing door
WING_IN = 2.12                                          # the wing is part of the body's skin as far out as this, so the bay can be cut from it
FY, FZ, FR, FACE = .478, .10, .345, 8.62                # engine face


def main():
    import parts as P
    from parts import (B, Decals, Mesh, NODES, RIG, Wound, blob, box, build, burner, crew, flip, foil_panel, folding_brace, grid, hinge_open, lathe,
                       left_right, loft, ls, merged, missile, node, orient, piston, seg, side_mesh, track_leg, tube, wheel)
    from mathutils import Matrix, Vector
    bpy.ops.wm.read_factory_settings(use_empty=True)
    node('Typhoon'); node('Airframe', 'Typhoon'); node('gear', 'Airframe')
    A = lambda *v: np.array(v, float)
    circle = lambda n: ls(0, 2 * math.pi, n + 1)[:-1]

    # ---------------------------------------------------------------- body: sheets that share their edges, softened where they join smoothly
    step = lambda x: .06 if x < .5 else .10 if x < 6.4 else .17
    XS = sorted({round(x, 4) for T in (TOP, SIDE, NOSE, SHOULDER) for x, _ in stations(T, step)} | {round(.003 * 1.9 ** k, 4) for k in range(5)} | {F0, LIP, JOIN, CAN1, REAR, TAIL})
    XS = [x for i, x in enumerate(XS) if i == 0 or x - XS[i - 1] > .012 or x < .1 or x in (F0, LIP, JOIN, CAN1, REAR, TAIL)]
    XB = [x for x in XS if x <= TAIL + 1e-6]
    pick = lambda T, k, a, b, X=XB: [[(x, float(p), float(q)) for p, q in row(T, x, k)] for x in X if a - 1e-6 <= x <= b + 1e-6]

    def spine(c):
        return 'top' if c[2] > lin(c[0], [2, 6, 9, 14.8], [.9, 1.02, .95, .74]) else 'side'
    side = lambda c: 'top' if c[0] < 2.1 and c[1] < .30 and c[2] > .06 + .28 * c[0] else 'side'
    nose = lambda c: 'side' if c[1] > lin(c[0], [0, .5, 1.5, 3, 5], [.0, .10, .33, .56, .62]) else 'bot'
    skT, skS, skN, skO, skB = Wound(), Wound(), Wound(), Wound(), Wound()
    XT = [x for x in XS if F0 <= x <= TAIL] + ls(TAIL, STING_END, 6)[1:]
    skT.sheet(pick(TOP, 2, F0, STING_END, XT), spine)
    skS.sheet(pick(SIDE, 2, 0, TAIL), side)
    skN.sheet(pick(NOSE, 2, 0, 5.30), nose)
    skO.sheet(pick(SHOULDER, 2, LIP, TAIL), lambda c: 'top' if c[1] > .5 else 'side')
    lower_ = lambda c: 'bot' if c[2] < -.70 - .1 * (c[1] - .8) and c[1] < .80 or c[1] > 1.17 or c[0] > 12.7 else 'side'
    skB.sheet(pick(UNDERW, 2, LIP, TAIL), lambda c: 'bot' if c[0] > 6.1 else 'side')
    skB.sheet(pick(WALL, 2, LIP, TAIL), lower_)
    skB.sheet(pick(BELLY, 2, LIP, TAIL), 'bot')
    st = [x for x in XT if x >= TAIL]
    skT.sheet([[(x, float(p), float(q)) for p, q in STING(max(x, 14.22), 2)] for x in st], 'side')
    # inner wing, in one piece with the body so that the wheel bay can be cut from both
    E_ = .006
    chord = lambda y, a, b: [a(y) + (b(y) - a(y)) * t for t in (0, .003, .012, .03, .06, .1, .16, .23, .3, .37, .44, .51, .58, .65, .72, .8, .9, 1)]
    behind = lambda y: hle(y) + E_
    shroud = lambda y: hte(y) - E_
    skW, skX = Wound(), Wound()
    for ys, a in ((ls(YR - .003, SLAT0 - E_, 5), wing_le), (ls(SLAT0 - E_, WING_IN, 7), behind)):
        for w, s in ((skW, 1), (skX, -1)):
            w.sheet([[(x[i], y, wing_z(x[i], y, s)) for y, x in ((y, chord(y, a, shroud)) for y in (ys if s > 0 else ys[::-1]))] for i in range(18)], 'top' if s > 0 else 'bot')
    soften([skT, skS, skN, skO, skB, skW, skX], 30)

    hull = Mesh()
    for x in (CAN0, CAN1, REAR):
        split(skT, (x, 0, 0), (1, 0, 0), lambda c: abs(c[0] - x) < .2)
    screen = skT.cut(SCREEN, 'xz', lambda c, n: c.x < CAN1); canopy = skT.cut(CANOPY, 'xz', lambda c, n: CAN1 < c.x < REAR)
    arch = skT.cut([(CAN0, -1), (CAN1, -1), (CAN1, 2), (CAN0, 2)], 'xz'); frame = skT.cut([(CAN1, -1), (REAR, -1), (REAR, 2), (CAN1, 2)], 'xz')
    down = lambda c, n: n.z < -.02 and c.z < -.28
    nose_bay = skB.cut(NOSE_DOOR, 'xy', down)
    b0, b1 = BAY; r_ = .07
    inner = [(b0, IN0 + r_), (b0 + r_, IN0), (b1 - r_, IN0), (b1, IN0 + r_), (b1, IN1[1]), (b0, IN1[0])]
    outer = [(b0, IN1[0]), (b1, IN1[1]), (b1, OUT1 - r_), (b1 - r_, OUT1), (b0 + r_, OUT1), (b0, OUT1 - r_)]
    door_in = skB.cut(inner, 'xy', down); door_out = merged(skB.cut(outer, 'xy', down), skX.cut(outer, 'xy', down))
    for s in (skT, skS, skN, skO, skB, skW, skX):
        hull.extend(s.rest())
    # edges of the inner wing: strip along the wing root of the body, behind the slats, ahead of the elevon
    for x0_, x1_ in ((12.05, TAIL),):                                   # the body's edge beside the elevon
        xs = [x for x in XB if x0_ <= x <= x1_]
        v, f = grid([[(x, *map(float, SHOULDER(x)[-1])), (x, *map(float, UNDERW(x)[0]))] for x in xs]); hull.add(v, orient(v, f, lambda c: A(0, 1, 0)), 'SkinEdge')
    for ys, at, d in ((ls(SLAT0 - E_, WING_IN, 7), behind, -1), (ls(YR, WING_IN, 9), shroud, 1)):
        v, f = grid([[(at(y), y, wing_z(at(y), y, s)) for y in ys] for s in (1, -1)]); hull.add(v, orient(v, f, lambda c: A(d, 0, 0)), 'SkinEdge')
    xs = ls(wing_le(SLAT0), behind(SLAT0), 6); v, f = grid([[(x, SLAT0 - E_, wing_z(x, SLAT0, s)) for x in xs] for s in (1, -1)]); hull.add(v, orient(v, f, lambda c: A(0, 1, 0)), 'SkinEdge')

    ROOF_N = -.325
    hull.extend(nose_bay.cavity(lambda p: (p[0] - (.10 if p[0] < 5.75 else 0), p[1], ROOF_N), 'Bay'))
    top_ = lambda x, y: lin(y, [.9, 1.29], [-.13, wing_z(x, 1.29, 1) - .022]) if y < 1.29 else wing_z(x, y, 1) - .022
    wide = lambda p: (p[0] + (.10 if p[0] > 9.7 else -.04 if p[0] < 8.95 else 0), p[1] - (.03 if p[1] < .3 else 0))      # wider inside than its opening
    both_ = merged(door_in, door_out); out_ = [*outer[2:], outer[0], *inner[:4]]
    off = lambda q: min(math.dist(q, tuple(A(*a) + (A(*b) - A(*a)) * min(1, max(0, float((A(*q) - A(*a)) @ (A(*b) - A(*a)) / ((A(*b) - A(*a)) @ (A(*b) - A(*a)))))))) for a, b in zip(out_, out_[1:] + out_[:1]))
    for a, b in both_.rim():                                            # walls only along the outline, not where the sheets of the skin meet inside it
        p, q = both_.v[a], both_.v[b]
        if off(((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)) < .004:
            hull.add([p, q, (*wide(q), top_(q[0], q[1])), (*wide(p), top_(p[0], p[1]))], [(0, 1, 2, 3)], 'Bay')
    hull.add([(*wide(p), top_(p[0], p[1])) for p in both_.v], list(both_.f), 'Bay')
    det = Mesh()
    for x in (5.85, 6.10, 6.35, 6.60, 6.85):
        box(det, (x, .10, ROOF_N - .009), (.026, .20, .018), 'Bay')
    for y, r in ((.150, .009), (.125, .006), (.105, .006)):
        tube(det, [(5.80, y, ROOF_N - .030), (7.08, y, ROOF_N - .030)], [r, r], 'Chrome' if r > .008 else 'Rubber', 6)
    for y in (.35, .60, .85, 1.10):
        box(det, (9.34, y, top_(9.34, y) - .008), (.88, .024, .016), 'Bay')
    for x in (8.98, 9.70):
        box(det, (x, .55, -.140), (.026, .70, .030), 'Bay')
    for x, r, m in ((8.89, .011, 'Chrome'), (8.915, .008, 'Rubber'), (9.80, .012, 'Chrome')):
        tube(det, [(x, .24, -.155), (x, .92, -.155)], [r, r], m, 6)
    hull.extend(det)

    # ---------------------------------------------------------------- intake: splitter plate, rounded lip, vane between the two ducts
    plate_z = lambda y: lin(y, [0, .287, .559, .743], [-.390, -.378, -.352, -.322])
    end = [tuple(map(float, q)) for q in SHOULDER(LIP, 2)]; n_ = len(end); cum = np.r_[0, np.cumsum(np.hypot(*np.diff(np.array(end), axis=0).T))]; cum /= cum[-1]
    lead = [(MOUTH + .02 * (y / .743) ** 2, y, plate_z(y)) for y in cum * .743]
    rows = [[tuple(np.array(a) * (1 - t) + np.array((LIP, *b)) * t) for a, b in zip(lead, end)] for t in ls(0, 1, 7)]
    v, f = grid(rows); hull.add(v, orient(v, f, lambda c: A(0, 0, 1)), 'Skin2')
    roof = [(LIP + .03, .835 * t, lin(.835 * t, [0, .835], [-.402, -.405])) for t in cum]
    low_ = [[tuple(np.array((a[0], a[1], a[2] - .011)) * (1 - t) + np.array(b) * t) for a, b in zip(lead, roof)] for t in ls(0, 1, 7)]
    v, f = grid(low_); hull.add(v, orient(v, f, lambda c: A(0, 0, -1)), 'Duct')
    v, f = grid([rows[0], low_[0]]); hull.add(v, orient(v, f, lambda c: A(-1, 0, 0)), 'SkinEdge')
    v, f = grid([[r[-1] for r in rows], [r[-1] for r in low_]]); hull.add(v, orient(v, f, lambda c: A(0, 1, 0)), 'SkinEdge')
    rim = np.vstack([UNDERW(LIP, 2)[:-1], WALL(LIP, 2)[:-1], BELLY(LIP, 2)]); d_ = np.gradient(rim, axis=0); nr = np.c_[d_[:, 1], -d_[:, 0]]; nr /= np.linalg.norm(nr, axis=1)[:, None]
    nr *= np.where(((A(.3, -.6) - rim) * nr).sum(1) < 0, -1, 1)[:, None]; nr[-1] = (0, 1)
    ins = lambda dx, d: [(LIP + dx, max(0., float(p)), float(q)) for p, q in rim + nr * d]
    lips = [ins(0, 0), ins(-.010, .006), ins(-.010, .016), ins(.03, .024)]
    v, f = grid(lips); hull.add(v, orient(v, f, lambda c: A(-1, 0, 0)), 'SkinEdge')
    # left duct as one closed loop: roof outwards, outer wall down, floor inwards, up the vane
    VANE = .048
    wall_ = [q for q in lips[-1] if q[1] >= VANE]
    loop = [(LIP + .03, VANE + (.835 - VANE) * t, -.404) for t in ls(0, 1, 9)] + wall_[1:] + [(LIP + .03, VANE, wall_[-1][2])]
    loop += [(LIP + .03, VANE, wall_[-1][2] + (-.404 - wall_[-1][2]) * t) for t in ls(0, 1, 7)[1:-1]]
    Q = A(*[p[1:] for p in loop]); c0 = A(.45, -.66); g = np.arctan2(Q[:, 1] - c0[1], Q[:, 0] - c0[0])
    duct = [loop]
    for x in (5.0, 5.2, 5.4, 5.62, 5.9, 6.3, 6.7, 7.1, 7.4, 7.7, 8.0, 8.3, FACE):
        k = lin(x, [6.6, 8.45], [0, 1]); k = k * k * (3 - 2 * k); y0 = lin(x, [4.9, 5.45], [VANE, .235]); y1 = lin(x, [4.9, 5.4, 6], [.85, .81, .79]); r = []
        zt, zb = lin(x, [4.9, 5.4, 6.4], [-.404, -.34, -.24]), lin(x, [4.9, 5.4, 6.4], [-.95, -.90, -.82])
        for (a, b), q in zip(Q, g):
            box_ = A(y0 + (a - VANE) / (.862 - VANE) * (y1 - y0), zb + (b + .95) / .546 * (zt - zb)); r.append((x, *(box_ * (1 - k) + A(FY + FR * math.cos(q), FZ + FR * math.sin(q)) * k)))
        duct.append(r)
    mid = lambda x: np.mean(min(duct, key=lambda r: abs(r[0][0] - x)), axis=0)
    v, f = grid(duct, close=True); hull.add(v, P.kit.wind(v, f, lambda c: mid(c[0]) - c), 'Duct')
    e = duct[-1]; hull.add(e, orient(e, [tuple(range(len(e)))], lambda c: A(-1, 0, 0)), 'Hot')
    lathe(hull, (FACE - .02, FY, FZ), (-1, 0, 0), [(0, .11), (.09, .09), (.17, .05), (.20, 0)], 'MetalDark', 18)
    for a in circle(17):
        pt = lambda r, b, x: (x, FY + r * math.cos(b), FZ + r * math.sin(b)); q = [pt(.10, a, FACE - .06), pt(.335, a + .05, FACE - .06), pt(.335, a + .28, FACE - .015), pt(.10, a + .30, FACE - .015)]
        hull.add(q, orient(q, [(0, 1, 2, 3)], lambda c: A(-1, 0, 0)), 'MetalDark')
    rows = []
    for t in ls(0, 1, 6):
        z = -.395 - .570 * t; xf = 4.52 + .185 * t; rows.append([(xf + (4.93 - xf) * u, VANE * w, z) for u, w in ((0, 0), (.02, .10), (.12, .30), (.45, .72), (.8, .95), (1, 1))])
    v, f = grid(rows); hull.add(v, orient(v, f, lambda c: A(-.3, 1, 0)), 'Duct')

    # ---------------------------------------------------------------- tail end: wall round the nozzles, tail boom with the light and the brake parachute's housing
    o = [p for T in (SIDE, SHOULDER, UNDERW, WALL, BELLY) for p in map(tuple, row(T, TAIL, 2)[(0 if T is SIDE else 1):])]
    s_ = [tuple(p) for p in STING(14.22, 2)][::-1]
    loop = [(TAIL, float(a), float(b)) for a, b in o + [(0., float(o[-1][1] + (s_[0][1] - o[-1][1]) * t)) for t in ls(0, 1, 6)[1:-1]] + s_[:-1]]
    hole = lambda r, dx: [(TAIL + dx, NOZ_Y + (y - NOZ_Y) * r / max(math.hypot(y - NOZ_Y, z - NOZ_Z), .01), NOZ_Z + (z - NOZ_Z) * r / max(math.hypot(y - NOZ_Y, z - NOZ_Z), .01)) for _, y, z in loop]
    v, f = grid([loop, hole(.455, .012), hole(.44, -.05)], close=True); hull.add(v, orient(v, f, lambda c: A(1, 0, 0)), 'SkinEdge')
    e = [(STING_END, float(a), float(b)) for a, b in np.vstack([TOP(STING_END, 2), STING(STING_END, 2)[1:]])]; hull.add(e, orient(e, [tuple(range(len(e)))], lambda c: A(1, 0, 0)), 'SkinEdge')
    build('Hull', hull.both(), 'Airframe', 40)

    def blade(m, x0, x1, z0, a0, a1, z1, y=0, t=.007, mat='Skin2'):
        """Radio aerial: root from x0 to x1 at height z0, tip from a0 to a1 at z1."""
        q = [(x, y + k, z) for k in (t, -t) for x, z in ((x0, z0), (a0, z1), (a1, z1), (x1, z0))]
        m.add(q, orient(q, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)], ((x0 + a1) / 2, y, (z0 + z1) / 2)), mat)

    # ---------------------------------------------------------------- doors
    near = lambda pan, x, y: min(pan.v, key=lambda p: math.dist(p[:2], (x, y)))[2]

    def shrink(leaf, both=False):
        V = A(*leaf.v); lo, hi = V.min(0), V.max(0); m = (lo + hi) / 2; k = 1 - .008 / (hi - lo)
        leaf.v = [(m[0] + (x - m[0]) * k[0], y if both and y < .1 else m[1] + (y - m[1]) * k[1], z) for x, y, z in leaf.v]      # a gap all round
        return leaf
    leaf = shrink(nose_bay.slab(.018, 'Bay', skip_center=True), True).both()
    for x in (5.95, 6.55):                                              # hinge fittings inside the door
        for y in (.12, .145, .17):
            box(leaf, (x, y, near(nose_bay, x, y) + .035), (.05, .008, .05), 'GearWhite')
    za, zb = near(nose_bay, 5.70, .2), near(nose_bay, 7.12, .2)
    hinge_open('GearDoor_Nose', (5.70, .202, za + .002), (1.42, 0, zb - za), leaf, 'gear', 91, (0, 1, -.6))
    for sd in (1, -1):
        T, s = left_right(sd)
        leaf = shrink(door_in.slab(.016, 'Bay'))
        for x in (9.05, 9.34, 9.62):
            pts = [(y, near(door_in, x, y)) for y in ls(.26, .92, 7)]
            v, f = grid([[(x + dx, y, z + .014 + h) for y, z in pts] for dx, h in ((-.02, 0), (-.012, .014), (.012, .014), (.02, 0))]); leaf.add(v, orient(v, f, lambda c: A((c[0] - x) * 20, 0, 1)), 'Bay')
        z0, z1 = near(door_in, b0 + .1, IN0), near(door_in, b1 - .1, IN0)
        hinge_open(f'GearDoor_MainInner_{T}', flip((b0, IN0 - .004, z0), s), (b1 - b0, 0, z1 - z0), side_mesh(leaf, s), 'gear', 88, (0, -s, -.4)); RIG[f'GearDoor_MainInner_{T}']['recloses'] = 3.7
        leaf = shrink(door_out.slab(.014, 'Bay'))
        for x in (9.03, 9.64):
            pts = [(y, near(door_out, x, y)) for y in ls(1.32, 1.90, 5)]
            v, f = grid([[(x + dx, y, z + .012 + h) for y, z in pts] for dx, h in ((-.02, 0), (-.012, .016), (.012, .016), (.02, 0))]); leaf.add(v, orient(v, f, lambda c: A((c[0] - x) * 20, 0, 1)), 'Bay')
        z0, z1 = near(door_out, b0 + .1, OUT1), near(door_out, b1 - .1, OUT1)
        hinge_open(f'GearDoor_Main_{T}', flip((b0, OUT1 + .004, z0), s), (b1 - b0, 0, z1 - z0), side_mesh(leaf, s), 'gear', DOOR_WIDE, (0, s, -.2))

    # ---------------------------------------------------------------- wings
    tb, G = ('top', 'bot'), .006
    WP = lambda y, x, sd: (x, y, wing_z(x, y, sd))
    wing = Mesh()
    wing.extend(foil_panel(WP, ls(WING_IN, SLAT1 + G, 20), lambda y: hle(y) + G, lambda y: hte(y) - G, 20, tb, ends=(False, True)))
    wing.extend(foil_panel(WP, [SLAT1 + G, TIP], wing_le, lambda y: hte(y) - G, 24, tb, le=True))
    wing.extend(foil_panel(WP, [TIP - .03, TIP], lambda y: hte(y) - G, wing_te, 6, tb))
    # pod at the tip: warning receivers in front and rear, lamps on its outer side
    pod = [(10.770, .018, .020, -.262), (10.80, .055, .062, -.262), (10.90, .098, .100, -.264), (11.10, .128, .133, -.2655), (11.45, .146, .149, -.236), (11.80, .150, .1495, -.2115), (12.6, .150, .1495, -.1505), (13.10, .138, .1315, -.1105), (13.28, .110, .100, -.097), (13.40, .068, .062, -.090), (13.44, .030, .028, -.088)]
    sq = lambda a, p=.72: (math.copysign(abs(math.cos(a)) ** p, math.cos(a)), math.copysign(abs(math.sin(a)) ** p, math.sin(a)))
    ring_ = lambda q: [(q[0], 5.448 + q[1] * sq(a)[0], q[3] + q[2] * sq(a)[1]) for a in circle(20)]
    for a, b, m in ((0, 4, 'MissileNose'), (3, 9, 'Skin2'), (8, 11, 'MissileNose')):
        loft(wing, [ring_(q) for q in pod[a:b]], m)
    for x in (11.42, 12.55):
        z = lin(x, [q[0] for q in pod], [q[3] for q in pod]); box(wing, (x, 5.598, z), (.09, .02, .05), 'Metal', .006)
    z = lin(11.2, [q[0] for q in pod], [q[3] for q in pod]); box(wing, (11.22, 5.572, z + .03), (.15, .05, .045), 'NavL', .012)

    def fairing(y, a, b, w, deep):
        """Boat-shaped housing under the wing over the drive of an elevon or aileron."""
        loops = []
        for t in ls(0, 1, 15):
            x = a + (b - a) * t; k = max(.02, math.sin(math.pi * t ** .62)) ** .62; zt = wing_z(min(x, wing_te(y)), y, -1); zl = lin(t, [0, .5, 1], [wing_z(a, y, -1), deep, wing_z(min(b, hte(y)), y, -1)])
            h = max(.006, (zt - deep) * k); loops.append([(x, y + w * k * math.cos(q), zt + .012 + (h + .012) * min(0, math.sin(q)) * abs(math.sin(q)) ** -.25 if math.sin(q) < -1e-6 else zt + .012) for q in circle(18)])
        loft(wing, loops, 'Skin', uv='bot')
    fairing(2.09, 9.53, 12.23, .115, -.556); fairing(3.79, 10.69, 12.32, .115, -.429)

    def pylon(m, y, a, b, lo, w, lead=.30, tail=.12, top=None):
        """Weapon pylon from station a to b with its lower edge along `lo`, sharp in front and at the rear."""
        loops = []
        for t in (0, .02, .05, .1, .18, .3, .5, .7, .82, .92, .97, 1):
            x = a + (b - a) * t; k = max(.08, min(1, math.sqrt(t / .16), math.sqrt((1 - t) / .20))); zl = lin(x, *zip(*lo)); under = (top(x) if top else wing_z(max(x, wing_le(y) + .03), y, -1) + .014)
            zt = min(under, zl + .02 + (x - a) / lead * (under - zl)) if x < a + lead else min(under, zl + .02 + (b - x) / tail * (under - zl)); q = min(.02, (zt - zl) / 3)
            loops.append([(x, y - w * k, zt), (x, y - w * k, zl + q), (x, y - w * k * .6, zl), (x, y + w * k * .6, zl), (x, y + w * k, zl + q), (x, y + w * k, zt)])
        loft(m, loops, 'Skin2')

    def rail(m, y, a, b, za, zb, h=.075):
        """Launch rail with a pointed front end; za and zb are the height of its lower edge in front and at the rear."""
        z = lambda x: za + (zb - za) * (x - a) / (b - a) + h * .72
        loft(m, [[(x, y + p * k, z(x) + q * k * h / .075) for p, q in ((-.070, -.012), (-.046, -.052), (.046, -.052), (.070, -.012), (.070, .030), (.040, .060), (-.040, .060), (-.070, .030))] for x, k in ((a, .22), (a + .07, .62), (a + .28, 1), (b - .20, 1), (b, .72))], 'Skin2')
        loft(m, [[(x, y + p, z(x) + q) for p, q in ((-.022, -.050), (.022, -.050), (.022, -.066), (-.022, -.066))] for x in (a + .22, b - .10)], 'MetalDark')
        for x in (a + .6, (a + b) / 2, b - .6):
            box(m, (x, y, z(x) - .004), (.11, .148, .045), 'Metal', .006)
    for y, a, b, l0, l1, ra, rb, z0, z1 in ((1.55, 6.29, 8.48, -.858, -.750, 5.37, 8.48, -1.008, -.883), (3.79, 9.63, 11.62, -.700, -.590, 8.65, 11.60, -.805, -.683), (4.69, 10.45, 12.55, -.545, -.425, 9.77, 12.63, -.656, -.530)):
        pylon(wing, y, a, b, [(a, l0), (b, l1)], .045); rail(wing, y, ra, rb, z0, z1)
    pylon(wing, 2.89, 8.59, 10.48, [(8.59, -.690), (8.85, -.711), (10.48, -.610)], .045, .34, .16)
    for x in (8.95, 9.55, 10.15):
        box(wing, (x, 2.89, lin(x, [8.85, 10.48], [-.711, -.610]) + .004), (.10, .11, .022), 'Metal', .005)
    slat = Mesh()
    for a, b in ((SLAT0, 3.42), (3.428, SLAT1)):
        slat.extend(foil_panel(WP, ls(a + G * .3, b - G * .3, 9), wing_le, hle, 12, tb, le=True))
    fp = foil_panel(fore, [0, .06, .14, .25, .37, .5, .63, .76, .87, .95, 1], fore_le, fore_te, 22, tb, le=True)
    for a in (.45, .75):                                                # static wicks
        x = fore_te(a); q = fore(a, x, 0); tube(fp, [(x - .02, q[1], q[2]), (x + .09, q[1], q[2] - .004)], [.004, .002], 'Rubber', 4)
    CP0 = fore(0, 3.12, 0); CP1 = fore(.8, 3.12, 0)

    # ---------------------------------------------------------------- fin on the spine
    fu, FP = ('fin', 'finR'), lambda z, x, sd: (x, sd * fin_t(x, z), z)
    fin = Mesh()
    fin.extend(foil_panel(FP, [FIN0, RUD0 - G], fin_le, fin_te, 24, fu, le=True))
    fin.extend(foil_panel(FP, ls(RUD0 - G, RUD1 + G, 14), fin_le, lambda z: fin_hinge(z) - G, 20, fu, le=True))
    fin.extend(foil_panel(FP, [RUD1 + G, 3.45, 3.55, 3.6, 3.65, 3.7, 3.74, FIN1], fin_le, fin_te, 24, fu, le=True))
    rud = foil_panel(FP, ls(RUD0 + G, RUD1 - G, 13), lambda z: fin_hinge(z) + G, fin_te, 9, fu, bulge=True)
    for z in (1.4, 2.0, 2.6, 3.1):                                      # static wicks
        x = fin_te(z); tube(rud, [(x - .02, 0, z), (x + .11, 0, z + .01)], [.004, .002], 'Rubber', 4)
    loft(fin, [[(x, w * sq(a)[0], 3.375 + h * sq(a)[1]) for a in circle(12)] for x, w, h in ((14.80, .02, .02), (14.95, .045, .040), (15.3, .050, .046), (15.80, .046, .046), (15.86, .030, .032))], 'Skin2')
    lathe(fin, (15.858, 0, 3.375), (1, 0, 0), [(0, .030), (.014, .025), (.024, .012), (.026, 0)], 'NavR', 12)
    # air scoop at the foot of the fin, which cools the systems: a round mouth on a housing that thins out to the rear
    sc = [(11.13, .118, .128, 1.125), (11.16, .128, .138, 1.126), (11.35, .135, .150, 1.128), (11.7, .138, .160, 1.128), (12.1, .130, .165, 1.120), (12.5, .112, .160, 1.105), (12.85, .092, .145, 1.085), (13.09, .072, .120, 1.06)]
    loops = [[(x, w * sq(a, .85)[0], c + h * sq(a, .85)[1]) for a in circle(24)] for x, w, h, c in sc]
    v, f = grid(loops, close=True); fin.add(v, orient(v, f, lambda c: A(0, c[1], c[2] - 1.11)), 'Skin2'); fin.add(loops[-1], orient(loops[-1], [tuple(range(24))], lambda c: A(1, 0, 0)), 'Skin2')
    v, f = grid([loops[0], [(11.118, y * .93, 1.125 + (z - 1.125) * .93) for _, y, z in loops[0]], [(11.14, y * .82, 1.125 + (z - 1.125) * .82) for _, y, z in loops[0]], [(11.55, y * .70, 1.125 + (z - 1.125) * .70) for _, y, z in loops[0]]], close=True)
    fin.add(v, orient(v, f, lambda c: A(-1, 0, 0) if c[0] < 11.135 else A(0, -c[1], 1.125 - c[2])), 'MetalDark'); e = [(11.55, y * .70, 1.125 + (z - 1.125) * .70) for _, y, z in loops[0]]; fin.add(e, orient(e, [tuple(range(24))], lambda c: A(-1, 0, 0)), 'Hot')
    loft(fin, [[(x, -w, up1(x, 0) - .04), (x, w, up1(x, 0) - .04), (x, w * .8, 1.04), (x, -w * .8, 1.04)] for x, w in ((11.20, .03), (11.5, .085), (12.4, .09), (13.1, .06))], 'Skin2')
    build('Fin', fin, 'Airframe', 40)
    a, b = (fin_hinge(RUD0), 0, RUD0), (fin_hinge(RUD1), 0, RUD1)
    node('Rudder_hinge', 'Airframe', a, tuple(A(*b) - A(*a)), (-1, 0, 0)); build('Rudder', rud, 'Rudder_hinge', 40)
    RIG['Rudder'] = dict(axis='local X', min_deg=-28, max_deg=28, positive='trailing edge right')

    # ---------------------------------------------------------------- engines: twelve nozzle flaps with dark seals between them
    eng = Mesh()
    out = [(14.262, .449), (14.36, .420), (14.48, .381), (14.62, .332), (14.76, .284), (14.885, .240)]
    inn_ = [(14.20, .376), (14.32, .366), (14.55, .312), (14.75, .258), (14.892, .219)]
    lathe(eng, (0, NOZ_Y, NOZ_Z), (1, 0, 0), [(14.15, .452), (14.222, .461), (14.245, .452), (14.262, .428)], 'MetalDark', 48)
    for k in range(12):
        g0 = 2 * math.pi * (k + .5) / 12; P_ = lambda x, r, q: (x, NOZ_Y + r * math.cos(g0 + q), NOZ_Z + r * math.sin(g0 + q)); hw = lambda i: .244 + .0035 * i; away = lambda c: A(0, c[1] - NOZ_Y, c[2] - NOZ_Z)
        rows = [[P_(x, r + d, q) for q, d in ((-hw(i), -.014), (-hw(i), .002), (-hw(i) * .55, .005), (0, .006), (hw(i) * .55, .005), (hw(i), .002), (hw(i), -.014))] for i, (x, r) in enumerate(out)]
        v, f = grid(rows); eng.add(v, orient(v, f, away), 'NozzleOuter')
        rows = [[P_(x, r - .014, q) for q in (.20, math.pi / 12, 2 * math.pi / 12 - .20)] for x, r in out]; v, f = grid(rows); eng.add(v, orient(v, f, away), 'Hot')
        x_, r_ = out[-1]; e = [P_(x_, r_ + .006, 0), P_(x_, r_ + .002, hw(5)), P_(x_, r_ - .014, hw(5)), P_(x_, r_ - .014, -hw(5)), P_(x_, r_ + .002, -hw(5))]; eng.add(e, orient(e, [tuple(range(5))], lambda c: A(1, 0, 0)), 'NozzleOuter')
        for lo_, hi_, lift, m_ in ((-.235, .235, 0, 'NozzleInner'), (.21, 2 * math.pi / 12 - .21, .010, 'Hot')):
            v, f = grid([[P_(x, r + lift, q) for q in ls(lo_, hi_, 5)] for x, r in inn_]); eng.add(v, orient(v, f, lambda c: -away(c)), m_)
    lathe(eng, (0, NOZ_Y, NOZ_Z), (1, 0, 0), [(14.88, .229), (14.893, .222), (14.86, .214)], 'NozzleInner', 48)
    burner(eng, 14.22, NOZ_Y, NOZ_Z, .378, 1.2)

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
        move = lambda a, b, n: foil_panel(WP, ls(a, b, n), lambda y: hte(y) + G, wing_te, 9, tb, bulge=True)
        control(f'Elevon_Inner_{T}', mid_(hte(YR + .012), YR + .012), mid_(hte(SPLIT), SPLIT), move(YR + .012, SPLIT - .004, 12), 24, te)
        control(f'Elevon_Outer_{T}', mid_(hte(SPLIT), SPLIT), mid_(hte(TIP - .036), TIP - .036), move(SPLIT + .004, TIP - .036, 12), 24, te)
        control(f'LEFlap_{T}', mid_(hle(SLAT0), SLAT0), mid_(hle(SLAT1), SLAT1), slat, 20, 'leading edge UP (use negative to droop)')
        control(f'Canard_{T}', CP0, CP1, fp, 30, te)
        m = Mesh(); tube(m, [(CP0[0], .58, CP0[2] + .008), (CP0[0], fore(.05, 3.12, 0)[1], fore(.05, 3.12, 0)[2])], [.055, .050], 'MetalDark', 14); build(f'CanardShaft_{T}', side_mesh(m, s), 'Airframe')
        build(f'Engine_{T}', side_mesh(eng, s), 'Airframe', 40); node(f'Exhaust_{T}', 'Airframe', flip((14.89, NOZ_Y, NOZ_Z), s))

    # ---------------------------------------------------------------- canopy and cockpit
    build('WindscreenFrame', arch.slab(.022, 'CockpitDark', skip_center=True).both(), 'Airframe')
    build('Windscreen', screen.outer('Glass', uv=False).both(), 'Airframe', 180)
    node('canopy', 'Airframe', (6.02, 0, foot(6.0) + .03), (0, -1, 0))
    build('CanopyFrame', frame.slab(.024, 'CockpitDark', skip_center=True).both(), 'canopy')
    build('CanopyGlass', canopy.outer('Glass', uv=False).both(), 'CanopyFrame', 180)
    RIG['CanopyFrame'] = dict(axis='local X', open_deg=34)
    floor, ck, rows = (lambda x: lin(x, [2.3, 2.9, 3.05, 4.9, 5.0, 6], [.60, .45, .16, .16, .62, .66])), Mesh(), []
    for x in seg((2.28, 3.4, 11), (3.45, 6.05, 22)):
        y, z = foot_y(x), foot(x); fl = min(floor(x), z - .05); rows.append([(x, max(y - .012, .01), z + .006), (x, max(y - .035, .008), z - .04), (x, max(.006, y - .05), min(.55, z - .045)) if fl < .5 else (x, max(.006, y - .05), z - .048), (x, max(.005, y - .07), fl), (x, 0, fl)])
    v, f = grid(rows); ck.add(v, orient(v, f, lambda c: A(0, -c[1], .5 if c[2] < floor(c[0]) + .05 else 0)), 'CockpitDark')
    for q, d in ((rows[0], 1), (rows[-1], -1)):
        pts = q + [(q[0][0], 0, q[0][2])]; ck.add(pts, orient(pts, [tuple(range(6))], lambda c: A(d, 0, 0)), 'CockpitDark')
    ck = ck.both()
    dash = [[(x, w * u, z - .05 * u * u) for u in ls(-1, 1, 9)] for x, w, z in ((2.30, .09, .800), (2.5, .22, .826), (2.8, .31, .860), (3.0, .335, .885))]
    v, f = grid(dash); ck.add(v, orient(v, f, lambda c: A(0, 0, 1)), 'Rubber')
    cock, pilot = crew(EYE)
    def fit(p):
        x, y, z = p; y *= lin(x, [2.4, 3.0, 3.6], [.55, .76, .90]); return x, y, min(z, up1(x, y) - .055) if x < 3.6 else z
    ck.extend(cock.moved(fit))
    e = [(4.86, float(a) * .955, float(b) - .03) for a, b in TOP(4.86, 2) if b < 1.24]      # bulkhead behind the seat
    e = [(4.86, 0, e[0][2])] + e + [(4.86, e[-1][1], .2), (4.86, 0, .2)]; e += [(x, -y, z) for x, y, z in e[-2:0:-1]]; ck.add(e, orient(e, [tuple(range(len(e)))], lambda c: A(-1, 0, 0)), 'CockpitDark')
    box(ck, (5.35, 0, .82), (.80, .62, .34), 'CockpitDark', .05); box(ck, (5.30, 0, 1.0), (.50, .44, .05), 'Cockpit', .015)
    for s in (1, -1):
        box(ck, (5.25, s * .15, 1.045), (.30, .13, .05), 'MetalDark', .01)
        tube(ck, [(5.02, s * .28, .70), (5.45, s * .28, 1.02)], [.018, .018], 'Metal', 8)
    build('Cockpit', ck, 'Airframe', 40)
    node('PilotEye', 'Airframe', EYE); build('Pilot', pilot, 'Airframe', 50)

    # ---------------------------------------------------------------- main gear: one leg each side that swings straight inwards, the wheel lying flat below it in the belly
    R, W = .36, .25
    GP, FT, AX = A(9.33, 1.84, -.335), A(9.37, 1.785, GROUND + R), A(9.37, 2.015, GROUND + R)
    L = lambda t, dx=0, dy=0: tuple(GP + (FT - GP) * t + (dx, dy, 0))
    mg = Mesh()
    tube(mg, [tuple(GP + (-.21, 0, 0)), tuple(GP + (.25, 0, 0))], [.036, .036], 'MetalDark', 14)
    for dx in (-.17, .20):                                              # two arms carry the leg from its hinge
        tube(mg, [tuple(GP + (dx, 0, 0)), L(.16, dx * .7), L(.30, dx * .28)], [.046, .046, .040], 'GearWhite', 10)
    tube(mg, [L(.05), L(.20), L(.54)], [.055, .080, .082], 'GearWhite', 20)
    for t in (.34, .55):
        tube(mg, [L(t), L(t + .022)], [.100, .100], 'GearWhite', 20)
    tube(mg, [L(.57), L(.70)], [.076, .074], 'GearWhite', 18); tube(mg, [L(.695), L(.715)], [.086, .086], 'MetalDark', 18)
    tube(mg, [L(.70), L(.90)], [.052, .052], 'Chrome', 16); tube(mg, [L(.86), L(.90), L(1.05)], [.066, .072, .066], 'GearWhite', 16)
    for a, b, w0, w1 in (((.67, -.05), (.80, -.36), .052, .026), ((.94, -.05), (.82, -.36), .052, .026)):      # scissor link ahead of the leg, in two forks
        for q in (-1, 1):
            tube(mg, [L(a[0], a[1], q * w0), L(b[0], b[1], q * w1)], [.020, .016], 'GearWhite', 8)
        tube(mg, [L(a[0], a[1], -w0 - .015), L(a[0], a[1], w0 + .015)], [.024, .024], 'GearWhite', 10)
    tube(mg, [L(.81, -.36, -.05), L(.81, -.36, .05)], [.030, .030], 'MetalDark', 12)
    tube(mg, [tuple(AX - (0, .25, 0)), tuple(AX - (0, .050, 0))], [.050, .046], 'GearWhite', 14)
    lathe(mg, tuple(AX - (0, .130, 0)), (0, 1, 0), [(0, .05), (0, .150), (.045, .150), (.045, .05)], 'MetalDark', 22)
    tube(mg, [L(.10, .05, .01), L(.35, .098, -.01), L(.60, .092, -.02), L(.86, .078, -.02), L(1.0, .05, -.02)], [.010] * 5, 'Rubber', 6); tube(mg, [L(.12, .055, -.01), L(.36, .095, -.035), L(.66, .078, -.045)], [.008] * 3, 'Rubber', 6)
    c = L(.42, -.105, .020); tube(mg, [L(.42), tuple(A(*c) + (.03, 0, 0))], [.022, .022], 'GearWhite', 8); tube(mg, [tuple(A(*c) + (.03, 0, 0)), tuple(A(*c) + (-.035, 0, 0))], [.055, .078], 'MetalDark', 16, (True, False)); lathe(mg, tuple(A(*c) + (-.036, 0, 0)), (-1, 0, 0), [(-.014, .074), (.004, .048), (.009, 0)], 'LandingLight', 16)
    box(mg, L(.525, .10, -.02), (.09, .08, .07), 'GearWhite', .012)
    mw = Mesh(); wheel(mw, tuple(AX), R, W, .195, 9)
    for sd in (1, -1):
        T, s = left_right(sd); n = f'Gear_Main_{T}'
        hinge_open(n, flip(GP, s), (1, 0, 0), side_mesh(mg, s), 'gear', LEG_TURN, (0, -s, .3)); track_leg(n)
        node(f'Wheel_Main_{T}_axle', n, flip(AX, s), (0, -1, 0)); build(f'Wheel_Main_{T}', side_mesh(mw, s), f'Wheel_Main_{T}_axle')
        folding_brace(n, flip(BR_F, s), flip(L(.525, .19, -.03), s), (0, -s, 0), .030)

    # ---------------------------------------------------------------- nose gear: one wheel in a one-sided fork, folds straight back
    r, w_ = .275, .185
    NP_, NA = A(5.715, 0, -.625), A(5.760, 0, GROUND + r)
    N = lambda t, dx=0, dy=0: tuple(NP_ + (NA - NP_) * t + (dx, dy, 0)); ng = Mesh()
    tube(ng, [tuple(NP_ + (0, -.170, 0)), tuple(NP_ + (0, .170, 0))], [.030, .030], 'GearWhite', 12)
    for q in (-1, 1):
        tube(ng, [tuple(NP_ + (0, q * .13, 0)), N(.22, 0, q * .03)], [.028, .028], 'GearWhite', 10)
    tube(ng, [N(0), N(.12), N(.47)], [.046, .060, .060], 'GearWhite', 18); tube(ng, [N(.40), N(.49)], [.078, .078], 'GearWhite', 18); tube(ng, [N(.49), N(.51)], [.070, .070], 'MetalDark', 18)
    tube(ng, [N(.50), N(.64)], [.042, .042], 'Chrome', 14); tube(ng, [N(.615), N(.70)], [.056, .052], 'GearWhite', 16)
    for q in (-1, 1):                                                   # steering motors, lamps, scissor link ahead of the leg
        tube(ng, [N(.445, -.02, q * .055), N(.445, -.02, q * .125)], [.034, .034], 'MetalDark', 12)
        tube(ng, [N(.505, -.045, q * .040), N(.60, -.215, q * .018)], [.018, .015], 'GearWhite', 8); tube(ng, [N(.665, -.040, q * .040), N(.605, -.215, q * .018)], [.018, .015], 'GearWhite', 8)
    tube(ng, [N(.603, -.215, -.036), N(.603, -.215, .036)], [.022, .022], 'MetalDark', 10); tube(ng, [N(.505, -.045, -.055), N(.505, -.045, .055)], [.022, .022], 'GearWhite', 10); tube(ng, [N(.665, -.040, -.055), N(.665, -.040, .055)], [.022, .022], 'GearWhite', 10)
    for t, y in ((.30, 0), (.385, -.0)):
        tube(ng, [N(t, -.03, y), N(t, -.085, y)], [.030, .042], 'MetalDark', 14, (True, False)); lathe(ng, N(t, -.086, y), (-1, 0, 0), [(-.012, .040), (.003, .026), (.007, 0)], 'LandingLight', 14)
    ya = -(w_ / 2 + .034)
    tube(ng, [N(.665, .0), N(.690, .015, ya * .45), N(.735, .02, ya), N(.88, .015, ya), N(1, 0, ya)], [.046, .046, .040, .034, .040], 'GearWhite', 14)      # fork leg right of the wheel
    tube(ng, [N(1, 0, ya - .028), N(1, 0, w_ / 2 + .012)], [.030, .024], 'MetalDark', 12)
    tube(ng, [N(.24), N(.24, .115)], [.034, .026], 'GearWhite', 10)
    tube(ng, [N(.06, .055, .03), N(.40, .070, .02), N(.62, .050, .02)], [.009] * 3, 'Rubber', 6)
    nw = Mesh(); wheel(nw, tuple(NA), r, w_, .145, 8)
    LN = math.dist(NP_, NA); hub = -.618                                # height of the hub with the wheel up
    turn = 90 - math.degrees(math.atan2(NA[0] - NP_[0], NP_[2] - NA[2])) + math.degrees(math.asin((hub - NP_[2]) / LN))
    hinge_open('Gear_Nose', tuple(NP_), (0, -1, 0), ng, 'gear', turn, (1, 0, .3)); track_leg('Gear_Nose')
    node('Wheel_Nose_axle', 'Gear_Nose', tuple(NA), (0, -1, 0)); build('Wheel_Nose', nw, 'Wheel_Nose_axle')
    piston('Gear_Nose', (6.24, 0, -.395), N(.24, .115), .028, reach=(.74, .86))

    # ---------------------------------------------------------------- missiles for the model on its own; the game hides them and hangs the chosen loadout instead
    amraam = missile(3.66, .089, .50, (1.95, .30, .06, .145, .24), (3.36, .20, .13, .145, .09), 'MissileBody', 'MissileNose', None)
    winder = missile(2.90, .083, .10, (1.55, .30, .12, .020, .14), (2.66, .20, .12, .135, .08), 'MissileBody', 'MissileNose', 'Glass9')
    rack = Mesh()
    for s in (1, -1):
        for body, (x, y, z), rise in STORES:
            rack.extend({'A': amraam, 'W': winder}[body].moved(lambda p: (p[0] + x, (p[1] + y) * s, p[2] + z + p[0] * rise)))
    build('Missiles', rack, 'Airframe')

    # ---------------------------------------------------------------- arrestor hook in its housing under the tail
    HP, HE = A(12.38, 0, -.685), A(14.14, 0, -.430); u = (HE - HP) / np.linalg.norm(HE - HP); Lh = float(np.linalg.norm(HE - HP)); hk = Mesh(); at = lambda a, y=0, z=0: tuple(HP + u * a + (0, y, z))
    tube(hk, [at(0, -.05), at(0, .05)], [.034, .034], 'MetalDark', 12); tube(hk, [at(0), at(.15), at(Lh)], [.034, .032, .027], 'Metal', 12); tube(hk, [at(Lh - .10), at(Lh)], [.036, .036], 'MetalDark', 12)
    tube(hk, [at(Lh, 0), at(Lh + .06, 0, -.02), at(Lh + .075, 0, -.065), at(Lh + .03, 0, -.095)], [.034, .034, .028, .014], 'MetalDark', 10)
    low = lambda a: min(HP[2] + (x - HP[0]) * -math.sin(a) + (z - HP[2]) * math.cos(a) for x, _, z in hk.v)
    hinge_open('TailHook', tuple(HP), (0, -1, 0), hk, 'Airframe', next((d / 4 for d in range(280) if low(math.radians(d / 4)) < GROUND + .04), 62), (0, 0, -1))

    # ---------------------------------------------------------------- fittings
    ft = Mesh()
    loft(ft, [[(x, -w, lo1(x, w) + .02), (x, -w, z + .02), (x, -w * .7, z), (x, w * .7, z), (x, w, z + .02), (x, w, lo1(x, w) + .02)] for x, w, z in ((11.68, .05, -.735), (11.80, .120, -.775), (12.05, .135, -.755), (12.30, .135, -.700))], 'Skin2')
    for s in (1, -1):
        loft(ft, [[(x, s * .055, lo1(x, .06) + .02), (x, s * .125, lo1(x, .12) + .02), (x, s * .125, z), (x, s * .055, z)] for x, z in ((12.28, -.700), (12.55, -.655))], 'Skin2')
    ctr = lambda x: lo1(x, 0) + .02
    pylon(ft, 0, 8.38, 10.57, [(8.38, -.95), (8.75, -1.12), (10.57, -1.02)], .045, .16, .16, top=ctr)
    for x in (8.95, 9.55, 10.2):
        box(ft, (x, 0, lin(x, [8.75, 10.57], [-1.12, -1.02]) + .004), (.10, .11, .022), 'Metal', .005)
    # infrared sensor ahead of the windscreen, on the left only
    loft(ft, [[(x, y + .115 * k * sq(a, .9)[0], z + .118 * k * sq(a, .9)[1]) for a in circle(20)] for x, k, y, z in ((2.215, .60, .365, .672), (2.24, .82, .367, .676), (2.32, 1, .372, .690), (2.50, 1.02, .380, .705), (2.70, .90, .388, .712), (2.90, .62, .398, .712), (3.04, .25, .405, .712))], 'Skin2')
    blob(ft, (2.215, .365, .672), (.080, .076, .080), 'Visor', 18, 10); lathe(ft, (2.222, .365, .672), (-1, 0, 0), [(0, .072), (.012, .080), (.020, .074), (.010, .066)], 'MetalDark', 20)
    for s in (1, -1):
        # strakes beside the cockpit
        q = [(4.49, .762), (4.62, .860), (4.85, .930), (5.05, .958), (5.45, .958), (5.45, .800)]; z = lambda x: lin(x, [4.49, 5.45], [.262, .335]); loops = [[(x, s * y, z(x) + h - .10 * (y - .76)) for x, y in q] for h in (.012, -.012)]
        v, f = grid(loops, close=True); c = A(5.05, s * .85, .30); ft.add(v, orient(v, f, lambda p: p - c), 'Skin2')
        for lp, d in zip(loops, (1, -1)):
            ft.add(lp, orient(lp, [tuple(range(6))], lambda p: A(0, 0, d)), 'Skin2')
        # air data probes under the nose
        for x, z, L_ in ((2.62, -.215, .30), (2.20, -.265, .14)):
            y = float(np.interp(z, *NOSE(x, 4)[::-1].T[::-1])); tube(ft, [(x + .05, s * (y - .01), z + .01), (x, s * (y + .035), z - .055)], [.020, .012], 'MetalDark', 8); tube(ft, [(x + .02, s * (y + .036), z - .055), (x - L_ * .6, s * (y + .036), z - .058)], [.012, .005], 'Metal', 8)
        # housings beside the nose, and small lamps
        loft(ft, [[(x, s * (flank(x, .12)[1] - .02 + .055 * k * math.cos(a)), .12 + .145 * k * math.sin(a)) for a in ls(-math.pi / 2, math.pi / 2, 9)] for x, k in ((2.74, .08), (2.82, .7), (2.97, 1), (3.12, .7), (3.20, .08))], 'Skin2')
        for x, y, z0 in ((9.77, .785, .055),):                          # cooling air outlets under the engines
            zf = lambda x, y: lo1(x, y)
            loft(ft, [[(x, s * .66, zf(x, .66) + .02), (x, s * .91, zf(x, .91) + .02), (x, s * .90, zf(x, .90) - h), (x, s * .67, zf(x, .67) - h)] for x, h in ((9.77, .004), (9.95, .055), (10.45, .090), (10.57, .092))], 'Skin2')
            e = [(10.572, s * p, zf(10.57, p) - q) for p, q in ((.685, .0), (.885, .0), (.885, .080), (.685, .080))]; ft.add(e, orient(e, [(0, 1, 2, 3)], lambda c: A(1, 0, 0)), 'Hot')
        for x in (12.98, 13.05, 13.12):                                 # louvres beside the spine
            z = up1(x, .38); box(ft, (x, s * .38, z + .004), (.045, .13, .016), 'MetalDark', .004, Matrix.Rotation(math.radians(-14 * 1), 3, 'Y'))
        # launchers for the half-recessed missiles along the corners of the belly
        for a, b in ((5.95, 6.25), (7.55, 7.85), (9.95, 10.25), (11.55, 11.85)):
            y = lambda x: float(WALL(x)[-1, 0]) - .035; z = lambda x: float(WALL(x)[-1, 1]) - .012
            loft(ft, [[(x, s * (y(x) + p), z(x) + q) for p, q in ((-.05, -.018 * k), (.05, -.010 * k), (.05, .05), (-.05, .04))] for x, k in ((a, .2), (a + .04, 1), (b - .04, 1), (b, .2))], 'Skin2')
        for x, y in ((13.0, .62), (13.55, .50), (11.2, .86)):           # drains
            z = lo1(x, y); tube(ft, [(x, s * y, z + .01), (x + .04, s * y, z - .055)], [.014, .008], 'MetalDark', 6)
        blob(ft, (12.86, s * 1.18, -.20), (.10, .03, .03), 'Skin2', 12, 6)
    blade(ft, 9.32, 9.47, up1(9.4, 0) - .01, 9.40, 9.51, up1(9.4, 0) + .13); blade(ft, 5.64, 5.86, lo1(5.75, .66) + .01, 5.70, 5.89, -1.12, y=.66); blade(ft, 7.10, 7.28, lo1(7.2, .3) + .01, 7.16, 7.31, lo1(7.2, .3) - .13, y=-.3)
    blob(ft, (5.62, -.55, lo1(5.62, .55) - .005), (.11, .07, .035), 'Skin2', 14, 7); blob(ft, (7.62, 0, lo1(7.62, 0)), (.05, .03, .035), 'NavR', 10, 6); blob(ft, (8.72, 0, up1(8.72, 0)), (.05, .025, .032), 'NavR', 10, 6)
    blade(ft, 2.07, 2.150, float(SIDE(2.0)[0, 1]) - .01, 2.140, 2.158, .772, t=.004)      # fin ahead of the windscreen
    # housing of the refuelling probe, on the right only, and a small sensor below it
    loft(ft, [[(x, y + k * .094 * math.cos(a), z + k * .092 * math.sin(a)) for a in circle(18)] for x, k, y, z in ((2.188, .04, -.316, .619), (2.21, .30, -.322, .620), (2.255, .56, -.340, .628), (2.34, .72, -.368, .635), (2.70, .82, -.440, .620), (3.05, .93, -.500, .604), (3.19, .97, -.522, .593), (3.28, .86, -.536, .585), (3.345, .56, -.548, .576), (3.374, .08, -.553, .573))], 'Skin2')
    y, z = flank(2.21, .36)[1], .36; blob(ft, (2.21, -y, z), (.024, .024, .024), 'Visor', 12, 8)
    blade(ft, 13.25, 13.39, -.64, 13.365, 13.388, -.78, y=-.505)
    for s, w in ((1, .10), (-1, -.15)):                                 # aerials on the wingtip pods, which sit higher on the left than on the right
        c = lambda x: lin(x, [11.10, 11.45, 11.80, 12.6, 13.10], [-.2655, -.236, -.2115, -.1505, -.1105])
        for x in (11.20 + .02 * (s < 0), 12.98 + .09 * (s < 0)):
            blob(ft, (x, s * 5.545, c(x) + w), (.075, .062, .050), 'Skin2', 12, 8)
        blob(ft, (12.13, s * 5.594, c(12.13) - .02 * (s < 0)), (.19, .030, .058), 'Skin2', 16, 8)
        blade(ft, 11.93, 12.20, -.31, 12.09, 12.24, -.45 - .045 * (s < 0), y=s * 5.455, t=.012)
    # gun port in the right wing root
    p = A(5.70, -1.010, -.376); lathe(ft, tuple(p), (-1, 0, 0), [(-.10, .022), (0, .024), (.004, .030), (-.03, .034), (-.20, .032), (-.32, .008)], 'MetalDark', 14); lathe(ft, tuple(p + (.05, 0, 0)), (-1, 0, 0), [(0, .024), (0, 0)], 'Hot', 12)
    # tail boom: lamp, cover of the brake parachute
    lathe(ft, (STING_END - .06, 0, .365), (1, 0, 0), [(0, .169), (.100, .168), (.122, .155), (.132, .11), (.134, 0)], 'Skin2', 28); loft(ft, [[(x, w * sq(a)[0], .50 + h * sq(a)[1]) for a in circle(14)] for x, w, h in ((STING_END - .02, .068, .13), (14.86, .064, .125), (14.885, .045, .10))], 'Skin2')
    lathe(ft, (STING_END - .06, 0, .752), (1, 0, 0), [(0, .080), (.24, .080), (.36, .072), (.44, .050), (.485, .022), (.49, 0)], 'Skin2', 18); lathe(ft, (STING_END + .425, 0, .752), (1, 0, 0), [(0, .048), (.030, .036), (.052, .018), (.056, 0)], 'LandingLight', 12)
    build('Fittings', ft, 'Airframe')

    # ---------------------------------------------------------------- markings
    D = Decals()
    ROUND, CODE, SERIAL, NOSTEP, RESCUE, WARN, BADGE = (0, 0, .5, .25), (.5, 0, 1, .25), (0, .25, .5, .375), (0, .375, .25, .4375), (0, .4375, .25, .5), (.25, .375, .5, .5), (.5, .25, .75, .5)
    D.put(lambda u, v: (11.05 - v, 4.10 - u, wing_z(11.05 - v, 4.10 - u, 1)), -.62, .62, -.31, .31, ROUND, (0, 0, 1), 14, 8)
    D.put(lambda u, v: (11.25 - v, -4.28 + u, wing_z(11.25 - v, 4.28 - u, -1)), -.24, .24, -.12, .12, ROUND, (0, 0, -1), 6, 4)
    for s in (1, -1):
        d = 1 if s > 0 else -1; on = lambda x, z: (x, s * fin_t(x, z), z)      # text reads aft on the left side and forward on the right
        D.put(lambda u, v: flank(1.62 + d * u, .05 + v, s), -.36, .36, -.18, .18, ROUND, (0, s, 0), 12, 8)
        D.put(lambda u, v: flank(3.30 + d * u, (.56 if s > 0 else .41) + v, s), -.20, .20, -.05, .05, RESCUE, (0, s, .2), 6, 2)      # lower on the right, clear of the probe housing
        D.put(lambda u, v: (5.12 + d * u, s * wall_y(5.12, -.66 + v), -.66 + v), -.13, .13, -.13, .13, WARN, (0, s, 0), 3, 3)
        D.put(lambda u, v: on(14.12 + d * u, 2.42 + v), -.40, .40, -.21, .21, CODE, (0, s, 0), 8, 5)
        D.put(lambda u, v: on(13.15 + d * u, 1.45 + v), -.42, .42, -.085, .085, SERIAL, (0, s, 0), 8, 2)
        D.put(lambda u, v: on(13.45 + d * u, 1.92 + v), -.16, .16, -.16, .16, BADGE, (0, s, 0), 4, 4)
        for y in (2.4, 4.4):
            D.put(lambda u, v: (hte(y) - .16 - v, (y - u * d) * s, wing_z(hte(y) - .16 - v, y - u * d, 1)), -.18, .18, -.045, .045, NOSTEP, (0, 0, 1), 3, 1)
    build('Decals', D.m, 'Airframe', 60)
    L_ = Decals()
    for s in (1, -1):
        L_.put(lambda u, v: flank(1.95 + u, .28 + v + u * .06, s), 0, .42, 0, .05, (0, 0, 1, 1), (0, s, .3), 5, 1)
        L_.put(lambda u, v: flank(11.55 + u, .30 + v, s), 0, .50, 0, .05, (0, 0, 1, 1), (0, s, .1), 5, 1)
        L_.put(lambda u, v: (14.70 + u + v * 1.0, s * fin_t(14.70 + u + v * 1.0, 3.06 + v), 3.06 + v), 0, .05, 0, .17, (0, 0, 1, 1), (0, s, 0), 1, 3)
    L_.m.m = ['FormationLight'] * len(L_.m.m); L_.m.uv = [None] * len(L_.m.uv)
    build('FormationLights', L_.m, 'Airframe', 60)
    P.save(sys.argv[1], 'rig_typhoon.json')


DOOR_WIDE, LEG_TURN = 119, 90
BR_F = (9.555, 1.170, -.262)                            # where the side brace meets the wing
STORES = (('W', (9.95, 4.69, -.735), .044), ('A', (8.60, 3.79, -.905), .041), ('A', (5.05, 1.55, -1.115), .040), ('A', (5.10, .80, -.975), .022), ('A', (9.95, .945, -.80), .070))      # nose of each missile and how much it rises towards the tail

if __name__ == '__main__':
    main()
