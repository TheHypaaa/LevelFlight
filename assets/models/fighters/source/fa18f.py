"""Builds the F/A-18F in Blender's Python module. Usage: python fa18f.py out.blend

The outer shape is in fa18fshape.py. It and the landing gear follow measurements of a reference model that is not in the repository."""
import math
import sys
import bpy
import numpy as np
from hull import Atlas, use

ATLAS = Atlas(18.9, 6.60, (12.6, .40, 6.55), 1.74, right=False)
CG = 10.3
kit = use(ATLAS, CG)
import fa18fshape as F      # noqa: E402
from shape_tools import lin      # noqa: E402
from fa18fshape import (BELLY, DECK, END, FIN0, FIN1, FLANK, FLAP, GUTTER, JOIN, KEEL, MIDDLE, NOSE, RUD0, RUD1, S0, S1, SHELF_LOW, SHELF_UP, SNAG,      # noqa: E402
                        SPINE, SX, SZ, TIP, UNDER, UNDER_REAR, YB, YR, edge, fin_c, fin_hinge, fin_le, fin_t, fin_te, fin_y, hle, hte, lip, nacelle, stab_le, stab_te,
                        stab_z, upper, wing_le, wing_te, wing_z)

FOOT = 18                                               # which point of the spine outline is the foot of the canopy
foot_z = lambda x: lin(x, [4.56, 5, 5.5, 6, 6.5, 6.9, 7.3, 7.9, 8.04], [.83, .90, .965, 1.02, 1.08, 1.14, 1.17, 1.20, 1.25])
SILL = [(3.35, .87), (3.9, .85), (4.5, .85), (4.56, .83), (5.0, .90), (5.5, .965), (6, 1.02), (6.5, 1.08), (6.9, 1.14), (7.3, 1.17), (7.9, 1.20)]      # lower edge of the glass and its frame
EYE, EYE2 = (4.80, 0, 1.25), (6.34, 0, 1.385)            # front and rear seat
GROUND = -1.98
FY, FZ, FR = .54, .07, .38                               # engine face at the end of the air duct
NY, NZ, NR = .492, 0, .469                              # engine nozzle: middle and radius


def lower(x):
    """Points of the underside from the outer edge of the root extension to the middle."""
    if x < NOSE + .05:
        return KEEL(x)
    return np.vstack([q(x) for q in ((SHELF_LOW, UNDER, KEEL) if x < JOIN else (SHELF_LOW, UNDER_REAR, FLANK, BELLY, GUTTER, MIDDLE))])


def up1(x, y):
    """Height of the upper skin at a distance from the middle."""
    p = upper(x); return float(np.interp(abs(y), np.maximum.accumulate(p[:, 0]) + np.arange(len(p)) * 1e-7, p[:, 1]))


def lo1(x, y):
    """Height of the lowest skin at a distance from the middle."""
    p = lower(x); best = [np.interp(abs(y), sorted((a[0], b[0])), (a[1], b[1]) if a[0] < b[0] else (b[1], a[1])) for a, b in zip(p, p[1:]) if min(a[0], b[0]) - 1e-6 <= abs(y) <= max(a[0], b[0]) + 1e-6]
    return float(min(best)) if best else float(p[0, 1])


def flank(x, z, s=1):
    """Point of the side of the body at a height, ahead of the root extension and below it."""
    p = np.vstack([upper(x), lower(x)]) if x < NOSE else lower(x); hit = [(a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]), a) for a, b in zip(p, p[1:]) if (a[1] - z) * (b[1] - z) <= 0 and abs(a[1] - b[1]) > 1e-9]
    return x, s * float(max(q[0] for q in hit)), z


def spine_y(x, z):
    """Distance from the middle to the side of the canopy or spine at a height."""
    p = SPINE(x)[::-1]; return float(np.interp(z, np.maximum.accumulate(p[:, 1]) + np.arange(len(p)) * 1e-7, p[:, 0]))


def field(x):
    """Negative inside the body, for the cockpit script."""
    return lambda y, z: np.where(np.abs(y) > edge(x), 1., np.maximum(np.asarray(z) - np.vectorize(lambda a: up1(x, a))(y), np.vectorize(lambda a: lo1(x, a))(y) - np.asarray(z)))


# ================================================================= outlines of what is cut from the skin
SCREEN = [(3.352, .885), (3.55, .872), (4.0, .862), (4.40, .862), (4.455, .885), (4.485, 1.0), (4.475, 1.2), (4.44, 1.5), (4.4, 1.8), (3.352, 1.8)]
CANOPY = [(4.52, .80)] + [(x, float(foot_z(x))) for x in (4.56, 4.8, 5, 5.25, 5.5, 5.75, 6, 6.25, 6.5, 6.7, 6.9, 7.1, 7.3, 7.6, 7.9)] + [(8.04, 1.25), (8.06, 1.9), (4.46, 1.9), (4.515, 1.2)]
ARCH = [(3.30, .845), (3.55, .83), (4.0, .82), (4.52, .80), (4.515, 1.2), (4.46, 1.9), (3.30, 1.9)]
pane = lambda a, b, d, c: [(x, float(foot_z(x)) + d) for x in np.linspace(a + c, b - c, 12)]
FRONT = [(4.585, .99)] + pane(4.585, 5.865, .075, .07) + [(5.865, 1.15), (5.865, 1.9), (4.52, 1.9), (4.575, 1.2)]
REAR = [(5.915, 1.16)] + pane(5.915, 7.86, .075, .07) + [(7.845, 1.34), (7.80, 1.9), (5.915, 1.9)]
NOSE_FRONT = [(3.703, -.02), (3.703, .36), (4.52, .36), (4.52, .17), (4.52, -.02)]
NOSE_MID = [(4.52, -.02), (4.52, .17), (5.83, .17), (5.83, -.02)]
NOSE_AFT = [(5.83, -.02), (5.83, .17), (6.75, .17), (6.89, .10), (6.89, -.02)]
DOOR_A = [(10.44, .33), (10.44, 1.06), (10.56, 1.16), (11.66, 1.16), (11.71, 1.07), (11.67, .97), (11.71, .87), (11.67, .75), (11.70, .71), (11.82, .56), (11.82, .40), (11.75, .33)]
DOOR_B = [(11.71, .87), (11.67, .97), (11.71, 1.07), (12.54, 1.08), (12.63, .98), (12.58, .90), (12.66, .76), (12.61, .62), (11.82, .56), (11.70, .71), (11.67, .75)]
DOOR_C = [(11.80, .262), (11.75, .33), (11.82, .40), (11.82, .56), (12.61, .62), (12.67, .48), (12.60, .36), (12.63, .31), (12.60, .262)]


def soften(skins, angle=38, crisp=()):
    """Sheets that meet at a shallow angle share the average of their normals along the joint, so no seam shows; sharp edges stay sharp.
    Joints next to a sheet in `crisp` count as sharp from 10 degrees ahead of station 8.1: the foot of the canopy."""
    at, new, lim = {}, [], math.cos(math.radians(angle))
    for s in skins:
        for v in s.bm.verts:
            at.setdefault(tuple(round(c, 3) for c in v.co), []).append((s, v, np.array(v[s.nl])))
    for group in at.values():
        for s, v, n in group if len(group) > 1 else []:
            m = sum(q for _, _, q in group if q @ n > (.985 if v.co.x < 8.1 and any(a in crisp for a, _, _ in group) else lim))
            if np.any(m):
                new.append((s, v, tuple(m / np.linalg.norm(m))))
    for s, v, n in new:
        v[s.nl] = n


def main():
    import parts as P
    from parts import (Decals, EASE, Matrix, Mesh, NODES, RIG, B, Vector, Wound, blob, box, build, burner, crew, flip, foil_panel, grid, hinge_open, lathe,
                       left_right, loft, ls, merged, missile, node, orient, pair, petals, piston, seg, side_mesh, track_leg, tube, wheel)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    node('FA18F'); node('Airframe', 'FA18F'); node('gear', 'Airframe')

    # ---------------------------------------------------------------- hull skins: rows run aft, points from the middle outwards above and inwards below
    fore = [.004, .03, .06, .12, .2, .3, .45, .6, .8, 1.0, 1.2, 1.4, 1.6, 1.8, 2.0, 2.2, 2.4, 2.6, 2.8, 3.0, 3.15, 3.28] + seg((3.345, 4.5, 14))[0:]
    lex = [4.551, 4.6, 4.65, 4.7, 4.8, 4.9] + seg((5.0, 8.04, 22), (8.04, 8.22, 2), (8.22, JOIN, 10))
    back = seg((JOIN, FLAP, 16)); tail = [FLAP + 2e-6] + seg((FLAP, END, 28))[1:]
    skins = []

    def lay(strip, xs, mode, first=None):
        """One strip of the skin; `first` closes it to a point at its front end."""
        rows = [[(x, float(y), float(z)) for y, z in strip(x)] for x in xs]
        if first is not None:
            rows.insert(0, [first] * len(rows[0]))
        for r in rows:
            r[:] = [(x, 0. if abs(y) < 1e-3 else y, z) for x, y, z in r]
        w = Wound(); w.sheet(rows, mode); skins.append(w); return w
    def after(strip, *before):
        """A strip that starts exactly where the one before it ends."""
        def f(x):
            r = strip(x).copy(); r[0] = (before[0] if len(before) == 1 or x > NOSE + 1e-6 else before[1])(x)[-1]; return r
        return f
    peak = (NOSE, *map(float, SPINE(NOSE)[-1]))
    lid, wall = (lambda x: SPINE(x)[:FOOT + 1]), (lambda x: SPINE(x)[FOOT:])
    steep = lambda c: 'side' if c[0] < 11 and c[2] < 1.12 else 'top'
    top = lay(lid, fore + lex + back + tail, lambda c: 'top'); flankside = lay(wall, fore + lex + back + tail, steep)
    _ = [lay(after(DECK, SPINE), lex + back, 'top', peak), lay(after(DECK, SPINE), tail, 'top'), lay(after(SHELF_UP, DECK), lex + back, 'top', peak), lay(after(SHELF_UP, DECK), tail, 'top')]
    lay(SHELF_LOW, lex + back, 'bot', peak); lay(after(UNDER, SHELF_LOW), lex, 'bot', peak)
    keel = lay(after(KEEL, UNDER, SPINE), fore + lex, lambda c: 'side' if c[0] < 8.55 and c[2] > -.22 else 'bot')
    lay(lambda x: np.vstack([SHELF_UP(x)[-1:], SHELF_LOW(x)[:1]]), lex + back, 'bot')
    lay(after(UNDER_REAR, SHELF_LOW), back, 'bot'); lay(after(UNDER_REAR, SHELF_LOW), tail, 'bot'); side = 'side'
    lay(after(FLANK, UNDER_REAR), back, side); lay(after(FLANK, UNDER_REAR), tail, side)
    belly = lay(after(BELLY, FLANK), back + tail, 'bot'); gutter = lay(after(GUTTER, BELLY), back + tail, 'bot'); lay(after(MIDDLE, GUTTER), back + tail, 'bot')
    # intake box between its raked lip and the station where it joins the body
    shape = nacelle(JOIN); n_ = len(shape); lips = [lip(p) for p in shape]
    box_ = Wound(); at_n = lambda j, x: (x, *map(float, nacelle(x)[j]))
    box_.sheet([[at_n(j, lips[j] + (JOIN - lips[j]) * t) for j in (*range(n_), 0)] for t in ls(0, 1, 9)], lambda c: 'side' if c[1] > 1.17 and c[2] > -.62 else 'bot'); skins.append(box_)
    soften(skins, crisp=(top,))

    hull = Mesh()
    screen = top.cut(SCREEN, 'xz'); more = flankside.cut(SCREEN, 'xz'); screen = merged(screen, more)
    arch = merged(top.cut(ARCH, 'xz'), flankside.cut(ARCH, 'xz')); parts_ = []
    for poly in (FRONT, REAR, CANOPY):
        parts_.append(merged(top.cut(poly, 'xz'), flankside.cut(poly, 'xz')))
    front, rear, frame = parts_
    down = lambda c, n: n.z < -.04
    nose_front, nose_mid, nose_aft = (keel.cut(q, 'xy', down) for q in (NOSE_FRONT, NOSE_MID, NOSE_AFT))
    mains = {k: merged(belly.cut(q, 'xy', down), gutter.cut(q, 'xy', down)) for k, q in (('Inner', DOOR_A), ('Outer', DOOR_B), ('Rear', DOOR_C))}
    for w in skins:
        hull.extend(w.rest())
    nose_top = lambda x: lin(x, [3.7, 4.50, 4.54, 5.6, 5.8, 6.89], [.285, .285, .225, .20, .06, -.20])
    hull.extend(merged(nose_front, nose_mid, nose_aft).cavity(lambda p: (p[0], p[1], nose_top(p[0])), 'Bay'))

    def bay_top(x, y):
        r = (FR + .02) ** 2 - (y - FY) ** 2                      # the air duct crosses the front of the bay
        return min(.02, (FZ - math.sqrt(r) - max(0, 10.75 - x) * .30 if r > 0 else .02) + max(0, x - 11.2) * 2)
    hull.extend(merged(*mains.values()).cavity(lambda p: (p[0] - .06 * (p[0] < 10.5) + .22 * (p[0] > 12.5), p[1] + max(0, p[1] - .9) * .12 - .15 * (p[1] < .4 and p[0] > 11.72), bay_top(p[0], p[1])), 'Bay'))        # wider inside than its opening
    det = Mesh()
    for x in ls(3.85, 4.4, 4) + ls(4.7, 5.6, 5):               # frames and pipes in the bays
        w = .34 if x < 4.5 else .165; box(det, (x, w / 2, nose_top(x) - .012), (.03, w, .024), 'Bay')
    for x in ls(10.6, 12.4, 9):
        rows = [[(x + d, y, bay_top(x, y) - h) for y in ls(.36, 1.04, 7)] for d, h in ((-.016, 0), (-.016, .022), (.016, .022), (.016, 0))]
        v, f = grid(rows); det.add(v, orient(v, f, lambda c: np.array([(c[0] - x) * 9, 0, -.2])), 'Bay')
    for z in (-.30, -.36, -.42):
        tube(det, [(10.46, .36, z - .12), (11.72, .36, z - .12)], [.011, .011], 'Chrome', 6)
    hull.extend(det)

    # the strips step at the flap: short walls that face both ways close them
    for q in (DECK, UNDER_REAR, FLANK):
        a_, b_ = q(FLAP), q(FLAP + 2e-6)
        for d in (1, -1):
            v, f = grid([[(FLAP + d * 2e-4, *map(float, p)) for p in r] for r in (a_, b_)]); hull.add(v, orient(v, f, lambda c: np.array([d, 0, 0])), 'SkinEdge')
    # rear wall of the wing root ahead of the flap
    a_, b_ = SHELF_UP(FLAP), np.vstack([SHELF_LOW(FLAP), UNDER_REAR(FLAP)[:1]])
    ys = ls(YB, float(a_[-1, 0]), 9)
    v, f = grid([[(FLAP, y, float(np.interp(y, a_[:, 0], a_[:, 1]))) for y in ys], [(FLAP, y, float(np.interp(y, b_[::-1, 0], b_[::-1, 1]))) for y in ys]]); hull.add(v, orient(v, f, lambda c: np.array([1, 0, 0])), 'SkinEdge')

    # intake: rounded lip, then a duct that turns from the box to a round engine face
    C = np.array([.86, -.27]); d_ = np.roll(shape, -1, 0) - np.roll(shape, 1, 0); nrm = np.c_[-d_[:, 1], d_[:, 0]]; nrm /= np.linalg.norm(nrm, axis=1)[:, None]
    nrm *= np.sign(((C - shape) * nrm).sum(1))[:, None]
    ring_at = lambda j, x, d: (x, *map(float, nacelle(x)[j] + nrm[j] * d))
    rings = [[ring_at(j, lips[j] + dx, d) for j in range(n_)] for dx, d in ((0, 0), (-.012, .008), (-.004, .020), (.03, .030))]
    v, f = grid(rings, close=True); hull.add(v, orient(v, f, lambda c: np.array([-1, 0, 0])), 'SkinEdge')
    ang = np.unwrap([math.atan2(q[1], q[0]) for q in shape - C]); duct = [rings[-1]]
    for t in ls(0, 1, 12)[1:]:
        row = []
        for j in range(n_):
            x = lips[j] + .03 + (11.02 - lips[j] - .03) * t; box_p = nacelle(min(x, JOIN))[j] + nrm[j] * .035; k = min(1, max(0, (x - 9.74) / .9)); k = k * k * (3 - 2 * k)      # stays a box inside the box, then turns round
            row.append((x, *(box_p + (np.array([FY + FR * math.cos(ang[j]), FZ + FR * math.sin(ang[j])]) - box_p) * k)))
        duct.append(row)
    v, f = grid(duct, close=True); hull.add(v, P.kit.wind(v, f, lambda c: np.array([0, C[0] - .1 - c[1], C[1] + .1 - c[2]])), 'Duct')
    fan = ls(0, 2 * math.pi, 41)[:-1]; q = [(11.02, FY + FR * math.cos(a), FZ + FR * math.sin(a)) for a in fan]
    hull.add(q, orient(q, [tuple(range(40))], lambda c: np.array([-1, 0, 0])), 'Hot'); lathe(hull, (10.99, FY, FZ), (-1, 0, 0), [(0, .13), (.10, .10), (.19, .05), (.22, 0)], 'MetalDark', 20)
    for k in range(20):
        a = 2 * math.pi * k / 20; pt = lambda r, a, x: (x, FY + r * math.cos(a), FZ + r * math.sin(a)); q = [pt(.12, a, 10.95), pt(.375, a + .05, 10.95), pt(.375, a + .24, 11.0), pt(.12, a + .26, 11.0)]
        hull.add(q, orient(q, [(0, 1, 2, 3)], lambda c: np.array([-1, 0, 0])), 'MetalDark')
    # wedge that keeps the slow air beside the body out of the intake
    line = [(8.86, .556), (9.0, .64), (9.1, .74), (9.3, .97), (9.5, 1.07), (JOIN, 1.10)]; rows = []
    for x, y in line:
        zt = float(np.interp(y, UNDER(x)[::-1, 0], UNDER(x)[::-1, 1])) + .01; rows.append([(x, y, zt), (x, y, min(zt - .02, .165))])
    v, f = grid(rows); hull.add(v, orient(v, f, lambda c: np.array([-1, 1, 0])), 'SkinEdge')
    # wall that closes the body round the two nozzles
    out = [(float(y), float(z)) for y, z in np.vstack([upper(END), lower(END)])]; out += [(0., out[-1][1] + (out[0][1] - out[-1][1]) * t) for t in ls(0, 1, 8)[1:-1]]
    hole = [(END - .02, NY + (y - NY) * .43 / max(math.hypot(y - NY, z - NZ), .01), NZ + (z - NZ) * .43 / max(math.hypot(y - NY, z - NZ), .01)) for y, z in out]
    v, f = grid([[(END, *q) for q in out], hole], close=True); hull.add(v, orient(v, f, lambda c: np.array([1, 0, 0])), 'MetalDark')
    build('Hull', pair(hull), 'Airframe', 40)

    def blade(m, x0, x1, z0, a0, a1, z1, y=0, t=.007):
        """Radio aerial: root from x0 to x1 at height z0, tip from a0 to a1 at z1."""
        q = [(x, y + k, z) for k in (t, -t) for x, z in ((x0, z0), (a0, z1), (a1, z1), (x1, z0))]
        m.add(q, orient(q, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)], ((x0 + a1) / 2, y, (z0 + z1) / 2)), 'Skin2')

    # ---------------------------------------------------------------- doors: all of them stay open with the wheels down
    near = lambda pan, x, y: min(pan.v, key=lambda p: math.dist(p[:2], (x, y)))[2]

    def door(name, pan, a, b, deg, want, s=1, th=.018, both=False):
        p, q = ((x, y, near(pan, x, abs(y))) for x, y in (a, b)); leaf = pan.slab(th, 'Bay', skip_center=both); k = len(pan.rim(both)); leaf.m[-k:] = ['SkinEdge'] * k
        V = np.array(leaf.v); lo, hi = V.min(0), V.max(0); mid = (lo + hi) / 2; leaf.v = [(mid[0] + (x - mid[0]) * (1 - .006 / (hi[0] - lo[0])), y if both and y < .1 else mid[1] + (y - mid[1]) * (1 - .006 / (hi[1] - lo[1])), z) for x, y, z in leaf.v]      # a gap all round
        leaf = leaf.both() if both else side_mesh(leaf, s)
        hinge_open(name, flip(p, s), tuple(np.array(flip(q, s)) - np.array(flip(p, s))), leaf, 'gear', deg, want)
    door('GearDoor_NoseSide', nose_mid, (4.52, -.172), (5.83, -.172), 90, (0, -1, -.5), both=True)
    p = near(nose_aft, 6.89, 0); leaf = nose_aft.slab(.018, 'Bay', skip_center=True).both(); blade(leaf, 5.86, 6.02, lo1(5.95, .137) + .01, 6.04, 6.131, -.74, y=-.137)
    hinge_open('GearDoor_NoseAft', (6.89, 0, p), (0, 1, 0), leaf, 'gear', 29, (0, 0, -1))
    for sd in (1, -1):
        T, s = left_right(sd)
        door(f'GearDoor_Nose_{T}', nose_front, (3.703, .362), (4.52, .362), 88, (0, s, -.5), s)
        door(f'GearDoor_MainInner_{T}', mains['Inner'], (10.44, .328), (11.745, .328), 97, (0, -s, -.5), s)
        door(f'GearDoor_Main_{T}', mains['Outer'], (11.71, 1.082), (12.54, 1.082), 88, (0, s, -.5), s)
        door(f'GearDoor_MainRear_{T}', mains['Rear'], (11.80, .258), (12.60, .258), 108, (0, -s, -.5), s)

    # ---------------------------------------------------------------- wings and tail
    tb, G = ('top', 'bot'), .006
    WP = lambda outer: lambda y, x, sd: (x, y, wing_z(x, y, sd, outer))
    LE = lambda outer: lambda y: wing_le(y, outer)
    H = lambda outer: lambda y: lin(y, *(([4.62, 6.4], [10.985, 11.69]) if outer else ([1.92, 4.62], [9.95, 10.965])))
    LE1, FL0, FL1, AI1 = 6.30, 1.31, 4.385, 6.355            # outer end of the leading edge flap, ends of the flap, outer end of the aileron
    wing = Mesh(); fixed = lambda y: hte(y) - G
    wing.extend(foil_panel(WP(False), ls(YR - .004, FL1, 14), lambda y: H(False)(y) + G, fixed, 18, tb, ends=(False, False)))
    wing.extend(foil_panel(WP(False), [FL1, SNAG], lambda y: H(False)(y) + G, fixed, 18, tb, ends=(False, True)))
    wing.extend(foil_panel(WP(True), ls(SNAG, LE1, 9), lambda y: H(True)(y) + G, fixed, 18, tb, ends=(True, False)))
    wing.extend(foil_panel(WP(True), [LE1, AI1], LE(True), fixed, 22, tb, le=True, ends=(True, True)))
    wing.extend(foil_panel(WP(True), [AI1, TIP], LE(True), wing_te, 22, tb, le=True, ends=(True, True)))
    # launch rail at the tip and the pod under it
    rail = [(10.436, .012), (10.50, .035), (10.60, .058), (13.45, .058), (13.54, .04), (13.58, .012)]
    loft(wing, [[(x, 6.446 + a * k, .1115 + b * k) for a, b in ((-.066, -.6 * .1), (-.04, -.1), (.04, -.1), (.066, -.06), (.066, .06), (.04, .1), (-.04, .1), (-.066, .06))] for x, r_ in rail for k in (r_ / .1 * 1.04,)], 'Skin2')
    loft(wing, [[(x, 6.43 + w * math.cos(a), .02 + h * math.sin(a)) for a in ls(0, 2 * math.pi, 13)[:-1]] for x, w, h in ((11.6, .01, .02), (11.68, .04, .055), (12.2, .045, .07), (12.35, .035, .055), (12.4, .01, .02))], 'Skin2')
    box(wing, (11.92, 6.505, .1115), (.16, .03, .05), 'NavL', .01)

    def blister(x0, x1, y0, y1, zlow):
        """Wedge under the wing over the drive of a flap: it grows deeper towards the hinge and ends just behind it."""
        ym, w = (y0 + y1) / 2, (y1 - y0) / 2; loops = []
        for t in ls(0, 1, 9):
            x = x0 + (x1 - x0) * t; k = max(.02, min(t / .8, (1 - t) / .08 if t > .92 else 1)); top_ = wing_z(x, ym, -1) + .02; q = max(.15, min(1, t / .4)) * (1 if t < .85 else 1 - (t - .85) * 2)
            loops.append([(x, ym + w * q * c, top_ + (zlow - top_) * k * d) for c, d in ((-1, 0), (-1, .75), (-.7, 1), (.7, 1), (1, .75), (1, 0))])
        loft(wing, loops, 'Skin2')
    blister(11.68, 12.72, 5.01, 5.29, -.06); blister(11.92, 12.66, 3.61, 3.75, -.06); blister(11.63, 12.45, 1.49, 1.63, .02)

    def pylon(at, y_, top_, low, half, foot):
        """Weapon pylon, toed out by 4 degrees. `top_`, `low` and `half` are its upper and lower edge and half its thickness by station, `foot` the share of that left at the lower edge."""
        loops = []
        for x in sorted({q[0] for q in top_ + low + half}):
            y, zl, k = y_ - (x - at) * .0697, lin(x, *zip(*low)), lin(x, *zip(*half)); under = wing_z(x, y, -1) + .012 if x > wing_le(y) + .02 else 9; zt = max(zl + .004, min(under, lin(x, *zip(*top_)))); b = min(.02, (zt - zl) / 3)
            loops.append([(x, y - k, zt), (x, y - k, zl + b), (x, y - k * foot, zl), (x, y + k * foot, zl), (x, y + k, zl + b), (x, y + k, zt)])
        loft(wing, loops, 'Skin2')
    TOP = [(9.153, -.30), (9.17, -.286), (9.22, -.22), (9.30, -.13), (9.40, -.076), (9.62, -.049), (9.84, -.006), (10.0, .04), (10.10, .080), (10.20, .14), (10.30, .215), (10.34, .25), (11.74, .23), (11.85, .132), (11.96, .035), (12.07, -.067), (12.094, -.15)]
    LOW = [(9.153, -.32), (9.40, -.317), (9.62, -.313), (9.84, -.323), (10.07, -.318), (10.29, -.300), (11.18, -.283), (11.63, -.275), (12.094, -.259)]
    HALF = [(9.153, .015), (9.17, .029), (9.22, .050), (9.30, .064), (9.40, .069), (11.18, .070), (11.40, .065), (11.63, .054), (11.85, .040), (12.07, .012), (12.094, .006)]
    pylon(10.62, 2.352, TOP, LOW, HALF, .63)
    shift = lambda q, dz: [(x + .394, z + dz) for x, z in q]
    pylon(11.02, 3.5235, shift(TOP, -.039), shift(LOW, -.039), shift(HALF, 0), .63)
    pylon(11.615, 4.495, [(10.642, -.13), (10.66, -.129), (10.81, .002), (10.96, .133), (11.0, .165), (12.32, .165), (12.42, .084), (12.57, -.074), (12.589, -.095)], [(10.642, -.148), (11.36, -.147), (11.40, -.098), (12.589, -.096)],
          [(10.642, .004), (10.66, .005), (10.81, .045), (12.28, .047), (12.42, .039), (12.57, .006), (12.589, .003)], .6)

    lean = np.array([0, math.cos(math.atan(.37)), -math.sin(math.atan(.37))])
    FP = lambda z, x, sd: (x, fin_y(z) + fin_c(x, z) + lean[1] * sd * fin_t(x, z), z + lean[2] * sd * fin_t(x, z))
    fu = ('fin', 'finR'); fin = Mesh()
    fin.extend(foil_panel(FP, [FIN0, .5, RUD0 - G], fin_le, fin_te, 24, fu, le=True))
    fin.extend(foil_panel(FP, ls(RUD0 - G, RUD1 + G, 13), fin_le, lambda z: fin_hinge(z) - G, 20, fu, le=True))
    fin.extend(foil_panel(FP, [RUD1 + G, 2.5, 2.75, 2.9, 2.94, FIN1], fin_le, fin_te, 24, fu, le=True))
    for x0, x1, z, y, r in ((15.21, 16.39, 2.777, 1.886, .045), (15.57, 16.34, 2.65, 1.84, .045), (15.555, 16.33, 2.53, 1.795, .05), (15.344, 16.23, 2.41, 1.75, .045)):      # lights and warning receivers at the rear edge
        lathe(fin, (x0, y, z), (1, 0, 0), [(0, .004), (.10, r * .7), (.25, r), (x1 - x0 - .06, r), (x1 - x0 - .01, r * .7), (x1 - x0, .002)], 'Skin2', 12)
    blob(fin, (15.10, 1.79, 2.40), (.13, .035, .035), 'Skin2', 12, 6); blob(fin, (15.18, 1.84, 2.52), (.10, .03, .03), 'NavR', 12, 6)
    rud = foil_panel(FP, ls(RUD0 + G, RUD1 - G, 11), lambda z: fin_hinge(z) + G, fin_te, 9, fu, bulge=True)
    SP = lambda y, x, sd: (x, y, stab_z(x, y, sd))
    stab = foil_panel(SP, [S0, .975, 1.02, 1.071, 1.15, 1.237] + ls(1.4, 3.05, 9) + [3.126, 3.3, 3.5, 3.6, S1], stab_le, stab_te, 22, tb, le=True)
    lef = Mesh().extend(foil_panel(WP(False), ls(YR + G, SNAG - .004, 14), LE(False), H(False), 9, tb, le=True)).extend(foil_panel(WP(True), ls(SNAG + .004, LE1 - G, 9), LE(True), H(True), 9, tb, le=True))

    # engines: nozzle flaps, the pipe behind them and the burner far inside
    eng = Mesh()
    petals(eng, 16.79, NY, NZ, [(0, .432), (.06, .419), (.24, .365), (.43, .304), (.60, .238), (.67, .207)], [(-.6, .375), (-.05, .372), (.06, .345), (.24, .29), (.43, .235), (.66, .200)], 12)
    burner(eng, 16.22, NY, NZ, .380, 1.0); lathe(eng, (END - .06, NY, NZ), (1, 0, 0), [(0, .448), (.055, .446), (.055, .40)], 'MetalDark', 36)
    for sd in (1, -1):
        T, s = left_right(sd); w = Mesh().extend(side_mesh(wing, s)); w.m = [('NavG' if s < 0 else 'NavR') if q == 'NavL' else q for q in w.m]
        build(f'Wing_{T}', w, 'Airframe', 40); build(f'Fin_{T}', side_mesh(fin, s), 'Airframe', 40)

        def control(name, a, b, mesh, lim, note, up=(0, 0, 1)):
            a, b = flip(a, s), flip(b, s); d = np.array(b, float) - np.array(a, float)
            if up == (0, 0, 1):
                d = d if d[1] < 0 else -d                  # + rotation = trailing edge down
            node(name + '_hinge', 'Airframe', a, tuple(d), up); build(name, side_mesh(mesh, s), name + '_hinge', 40)
            RIG[name] = dict(axis='local X', min_deg=-lim, max_deg=lim, positive=note)
        te, mid = 'trailing edge down', lambda x, y: (x, y, (wing_z(x, y, 1) + wing_z(x, y, -1)) / 2)
        move = lambda a, b, n: foil_panel(WP(None), ls(a + G, b - G, n), lambda y: hte(y) + G, wing_te, 9, tb, bulge=True)
        control(f'Flap_{T}', mid(hte(1.75), 1.75), mid(hte(FL1), FL1), move(FL0, FL1, 12), 30, te)
        control(f'Aileron_{T}', mid(hte(FL1 + .03), FL1 + .03), mid(hte(AI1), AI1), move(FL1 + .008, AI1, 8), 25, te)
        control(f'LEFlap_{T}', mid(9.95, 1.95), mid(H(True)(LE1), LE1), lef, 34, 'leading edge UP (use negative to droop)')
        control(f'Stabilator_{T}', (SX, S0, SZ), (SX, S1, SZ), stab, 24, te)
        control(f'Rudder_{T}', (fin_hinge(RUD0), fin_y(RUD0), RUD0), (fin_hinge(RUD1), fin_y(RUD1), RUD1), rud, 30, 'trailing edge right', up=(-1, 0, 0))
        m = Mesh(); tube(m, [(SX, .90, SZ), (SX, S0 + .3, SZ)], [.05, .05], 'MetalDark', 14); build(f'StabShaft_{T}', side_mesh(m, s), 'Airframe')
        build(f'Engine_{T}', side_mesh(eng, s), 'Airframe', 40); node(f'Exhaust_{T}', 'Airframe', flip((17.46, NY, NZ), s))

    # ---------------------------------------------------------------- canopy and the two cockpits
    build('WindscreenFrame', arch.slab(.022, 'CockpitDark', skip_center=True).both(), 'Airframe')
    build('Windscreen', screen.outer('Glass', uv=False).both(), 'Airframe', 180)
    node('canopy', 'Airframe', (7.95, 0, 1.19), (0, -1, 0))
    build('CanopyFrame', frame.slab(.026, 'CockpitDark', skip_center=True).both(), 'canopy')
    panes = front.outer('Glass', uv=False).both(); panes.extend(rear.outer('Glass', uv=False).both()); build('CanopyGlass', panes, 'CanopyFrame', 180)
    RIG['CanopyFrame'] = dict(axis='local X', open_deg=38)
    floor, ck, rows = (lambda x: lin(x, [3.3, 4.5, 4.62], [.32, .32, .27])), Mesh(), []
    for x in seg((3.355, 4.5, 9), (4.53, 7.90, 26)):
        z = lin(x, *zip(*SILL)); y = spine_y(x, z)
        rows.append([(x, y - .010, z), (x, max(.02, y - .035), z - .08), (x, max(.02, min(y - .02, .47)), .62), (x, max(.02, min(y - .02, .42)), floor(x)), (x, 0, floor(x))])
    v, f = grid(rows); ck.add(v, orient(v, f, lambda c: np.array([0, -c[1], .5 if c[2] < floor(c[0]) + .05 else 0])), 'CockpitDark')
    for q, d in ((rows[0], 1), (rows[-1], -1)):
        pts = q + [(q[0][0], 0, q[0][2] + (0 if d > 0 else .07))]; ck.add(pts, orient(pts, [tuple(range(6))], lambda c: np.array([d, 0, 0])), 'CockpitDark')
    dash = [[(x, w * u, z - .05 * u * u) for u in ls(-1, 1, 9)] for x, w, z in ((3.38, .25, .885), (3.6, .33, .90), (3.8, .37, .915))]       # shelf between windscreen and instruments
    ck = ck.both(); v, f = grid(dash); ck.add(v, orient(v, f, lambda c: np.array([0, 0, 1])), 'Rubber')

    def some(mesh, keep):
        """Only the separate pieces of a mesh whose middle passes `keep`."""
        up = list(range(len(mesh.v)))
        def root(i):
            while up[i] != i:
                up[i] = up[up[i]]; i = up[i]
            return i
        for q in mesh.f:
            for i in q[1:]:
                up[root(i)] = root(q[0])
        ids = np.array([root(q[0]) for q in mesh.f]); V, r = np.array(mesh.v), Mesh(); r.v = mesh.v
        for g in set(ids.tolist()):
            fs = np.flatnonzero(ids == g); c = V[sorted({i for k in fs for i in mesh.f[k]})].mean(0)
            if keep(c):
                for k in fs:
                    r.f.append(mesh.f[k]); r.m.append(mesh.m[k]); r.uv.append(mesh.uv[k]); r.n.append(mesh.n[k])
        return r
    one, pilot = crew(EYE); two, second = crew(EYE2, hud=False)
    ck.extend(some(one, lambda c: c[0] < 5.60).moved(lambda p: (p[0], p[1] * (.86 if p[0] < 4.3 else .95), min(p[2], SPINE(p[0])[:, 1].max() - .055) if p[0] < 4.5 else p[2]))); ck.extend(some(two, lambda c: 5.47 < c[0] < 7.20)); pilot.extend(some(second, lambda c: c[0] > 5.45))
    box(ck, (5.60, 0, .97), (.20, .66, .34), 'CockpitDark', .03)             # rear instrument panel's housing and shade
    v, f = grid([[(x, .34 * u, z - .06 * u * u) for u in ls(-1, 1, 9)] for x, z in ((5.50, 1.15), (5.68, 1.165), (5.76, 1.15))]); ck.add(v, orient(v, f, lambda c: np.array([0, 0, 1])), 'Rubber')
    box(ck, (6.55, 0, .42), (.8, .5, .24), 'CockpitDark', .03); box(ck, (7.55, 0, .98), (.60, .50, .34), 'CockpitDark', .05); box(ck, (7.52, 0, 1.165), (.42, .36, .05), 'Cockpit', .015)
    build('Cockpit', ck, 'Airframe', 40)
    node('PilotEye', 'Airframe', EYE); build('Pilot', pilot, 'Airframe', 50)

    # ---------------------------------------------------------------- main gear: the leg swings aft while links roll its trailing arm a quarter turn, which lays the wheel flat under the duct
    R, W = .36, .25
    GP, KN, AX = (10.67, .97, -.40), (10.74, 1.02, -1.42), (11.29, 1.60, GROUND + R)
    K1 = np.array(GP) + np.array([.945, -.02, .165]) / math.hypot(.945, .02, .165) * math.dist(GP, KN); WH = np.array([12.185, .668, -.40])                 # stowed knee and hub
    lv = lambda t, dx=0, dy=0: tuple(GP[i] + (KN[i] - GP[i]) * t + (dx, dy, 0)[i] for i in range(3))
    mg, ml, mx = Mesh(), Mesh(), Mesh()
    tube(mg, [(GP[0] - .16, GP[1], GP[2]), (GP[0] + .13, GP[1], GP[2])], [.055, .055], 'GearWhite', 14)
    tube(mg, [lv(0), lv(.25), lv(.9)], [.085, .078, .066], 'GearWhite', 18); tube(mg, [lv(.55), lv(.60)], [.080, .080], 'MetalDark', 18)
    box(mg, lv(.93), (.17, .13, .16), 'GearWhite', .03); tube(mg, [(KN[0], KN[1] - .08, KN[2]), (KN[0], KN[1] + .08, KN[2])], [.062, .062], 'GearWhite', 16); tube(mg, [(KN[0], KN[1] - .095, KN[2]), (KN[0], KN[1] + .095, KN[2])], [.028, .028], 'MetalDark', 12)
    tube(mg, [lv(.05, -.13, .02), lv(.55, -.135, .02), lv(.90, -.05, .01)], [.022, .022, .022], 'GearWhite', 10); tube(mg, [lv(.12, .02, .085), lv(.5, .02, .08), lv(.9, .03, .08)], [.011] * 3, 'Rubber', 6)
    ar = lambda t, d=0, e=0: tuple(KN[i] + (AX[i] - KN[i]) * t + (0, e, d)[i] for i in range(3))
    hub = (AX[0], AX[1] - W / 2 - .03, AX[2])
    tube(ml, [ar(0), ar(.18), ar(.5, .02, -.05), (hub[0] - .06, hub[1] - .06, hub[2] + .03), hub], [.070, .072, .064, .058, .055], 'GearWhite', 16)
    box(ml, ar(.36, .055, -.04), (.11, .09, .10), 'GearWhite', .02)
    tube(mx, [(hub[0], hub[1] - .035, hub[2]), (AX[0], AX[1], AX[2])], [.050, .050], 'GearWhite', 14)
    lathe(mx, (AX[0], AX[1] - .125, AX[2]), (0, 1, 0), [(0, .05), (0, .155), (.045, .155), (.045, .05)], 'MetalDark', 20)
    mw = Mesh(); wheel(mw, AX, R, W, .19, 8)
    vb = lambda p: Vector((p[1], p[0], p[2])).normalized(); vd = lambda q: (q.y, q.x, q.z)
    ease2 = lambda a, b: [(lambda t: t * t * (3 - 2 * t))(min(1, max(0, (k / P.STEPS - a) / (b - a)))) for k in range(P.STEPS + 1)]

    def fold(name, parent, base, at, v0, v1, mesh, ease, w0=None, w1=None):
        """Joint further down the leg: turns the direction v0 (wheels down) so that it points along v1 with the wheels up, and with w0 and w1 also rolls about it
        to bring w0 as near to w1 as it goes, all in one turn about one axis. Returns the turn it then has."""
        a = vb(v0); b = base.inverted() @ vb(v1)
        if w0:
            side = lambda d, w: Matrix((d, (e := (w - d * w.dot(d)).normalized()), d.cross(e))).transposed()
            q = (side(b, base.inverted() @ vb(w1)) @ side(a, vb(w0)).transposed()).to_quaternion(); ax, ang_ = q.axis, math.degrees(q.angle)
            if ang_ > 180:
                ax, ang_ = -ax, 360 - ang_
        else:
            ax = a.cross(b).normalized(); ang_ = math.degrees(a.angle(b))
        node(name + '_hinge', parent, at, vd(ax)); build(name, mesh, name + '_hinge', 40); RIG[name] = dict(axis='local X', stowed_deg=ang_, track=[ang_ * (1 - e) for e in ease])
        turns[name] = (ax, ang_); return base @ Matrix.Rotation(math.radians(ang_), 3, ax)
    turns = {}
    for sd in (1, -1):
        T, s = left_right(sd); n = f'Gear_Main_{T}'; gp, kn, axl, hb = (flip(q, s) for q in (GP, KN, AX, hub)); eye3 = Matrix.Identity(3)
        k1, wh = np.array(flip(K1, s)), np.array(flip(WH, s))
        r1 = fold(n, 'gear', eye3, gp, np.array(kn) - gp, k1 - gp, side_mesh(mg, s), ease2(*LEG))
        r2 = fold(f'{n}_Lower', n, r1, kn, np.array(hb) - kn, wh - k1, side_mesh(ml, s), ease2(*ARM), (0, s, 0), (0, 0, -1))
        fold(f'{n}_Axle', f'{n}_Lower', r2, hb, (0, s, 0), (0, 0, -1), side_mesh(mx, s), ease2(*AXLE))
        # shock strut between the leg and the arm, its two halves always in line
        fa, qa = B(flip(lv(.10, .15, .02), s)), B(flip(ar(.55, .085, -.13), s)); kb, gb = B(kn), B(gp); d0 = qa - fa; up_t, lo_t = [], []
        for k in range(P.STEPS + 1):
            r1_ = Matrix.Rotation(math.radians(RIG[n]['track'][k]), 3, turns[n][0]); r2_ = r1_ @ Matrix.Rotation(math.radians(RIG[f'{n}_Lower']['track'][k]), 3, turns[f'{n}_Lower'][0])
            f_ = gb + r1_ @ (fa - gb); q_ = gb + r1_ @ (kb - gb) + r2_ @ (qa - kb); d = q_ - f_
            up_t.append(list(d0.rotation_difference(r1_.inverted() @ d))); lo_t.append(list(d0.rotation_difference(r2_.inverted() @ d))); reach.append(d.length)
        for tr in (up_t, lo_t):
            for i in range(1, len(tr)):
                if np.dot(tr[i], tr[i - 1]) < 0:
                    tr[i] = [-c for c in tr[i]]
        f0, q0 = np.array(flip(lv(.10, .15, .02), s)), np.array(flip(ar(.55, .085, -.13), s)); L0, short = float(np.linalg.norm(q0 - f0)), min(reach); at_ = lambda a: tuple(f0 + (q0 - f0) * a / L0)
        ua, la = Mesh(), Mesh(); tube(ua, [at_(0), at_(short * .60)], [.060, .060], 'GearWhite', 16); tube(ua, [at_(short * .57), at_(short * .64)], [.067, .067], 'MetalDark', 16)
        tube(la, [at_(L0 - short * .88), at_(L0)], [.044, .044], 'Chrome', 12); tube(la, [at_(L0 - .10), at_(L0)], [.056, .056], 'GearWhite', 12)
        for nm, par, p, m, tr in ((f'{n}_ShockUpper', n, f0, ua, up_t), (f'{n}_ShockLower', f'{n}_Lower', q0, la, lo_t)):
            node(nm + '_pivot', par, tuple(p)); build(nm, m, nm + '_pivot', 40); RIG[nm] = dict(track=tr)
        node(f'Wheel_Main_{T}_axle', f'{n}_Axle', axl, (0, -1, 0)); build(f'Wheel_Main_{T}', side_mesh(mw, s), f'Wheel_Main_{T}_axle')
    print('shock strut', round(min(reach), 3), round(max(reach), 3))

    # ---------------------------------------------------------------- nose gear: twin wheels, launch bar, folds forward
    r, yw = .26, .1985; NP, NA = (5.52, 0, -.20), (5.4955, 0, GROUND + r)
    ng = Mesh(); N = lambda t, dx=0, dy=0: (NP[0] + (NA[0] - NP[0]) * t + dx, dy, NP[2] + (NA[2] - NP[2]) * t)
    tube(ng, [(NP[0], -.145, NP[2]), (NP[0], .145, NP[2])], [.042, .042], 'GearWhite', 14)
    for y in (-.10, .10):
        tube(ng, [(NP[0], y, NP[2]), N(.28, 0, y * .3)], [.032, .028], 'GearWhite', 10)
    tube(ng, [N(.0), N(.55)], [.074, .080], 'GearWhite', 18); tube(ng, [N(.53), N(.575)], [.108, .108], 'GearWhite', 20); tube(ng, [N(.575), N(.60)], [.085, .085], 'MetalDark', 18)
    tube(ng, [N(.60), N(.72)], [.074, .070], 'GearWhite', 18); tube(ng, [N(.72), N(.86)], [.048, .048], 'Chrome', 14); tube(ng, [N(.85), N(1.02)], [.062, .066], 'GearWhite', 16)
    tube(ng, [N(1, 0, -.12), N(1, 0, .12)], [.040, .040], 'GearWhite', 14); tube(ng, [N(1, 0, -.27), N(1, 0, .27)], [.024, .024], 'MetalDark', 12)
    for y in (-.036, .036):                                                      # scissor link behind the leg
        tube(ng, [N(.70, .05, y), N(.80, .165, y), N(.815, .165, y), N(.93, .05, y)], [.016, .018, .018, .016], 'GearWhite', 8)
    tube(ng, [N(.807, .165, -.055), N(.807, .165, .055)], [.020, .020], 'MetalDark', 10)
    tube(ng, [N(.64, -.06, -.12), N(.64, -.06, .12)], [.030, .030], 'GearWhite', 12)
    nb, BP, tip = Mesh(), N(.64, -.075), (4.80, 0, -.72)                          # launch bar: held out ahead of the leg, folded up against it with the wheels up
    on = lambda t, y=0: (BP[0] + (tip[0] - BP[0]) * t, y, BP[2] + (tip[2] - BP[2]) * t)
    tube(nb, [on(0, -.10), on(0, .10)], [.034, .034], 'GearWhite', 12); tube(nb, [on(0), on(.12), on(.95)], [.040, .034, .024], 'GearWhite', 12)
    for y in (-.09, .09):
        tube(nb, [on(0, y), on(.28)], [.020, .020], 'GearWhite', 8)
    tube(nb, [on(.96, -.06), on(.96, .06)], [.030, .030], 'Metal', 12)
    for t, y, r_ in ((.47, .105, .046), (.47, -.105, .046), (.38, .0, .052)):     # approach lights and taxi light
        tube(ng, [N(t, -.05, y), N(t, -.10, y)], [r_ * .85, r_], 'MetalDark', 14, (True, False)); lathe(ng, N(t, -.102, y), (-1, 0, 0), [(-.014, r_ * .94), (.004, r_ * .6), (.008, 0)], 'LandingLight', 14)
        tube(ng, [N(t), N(t, -.05, y)], [.020, .020], 'GearWhite', 8)
    tube(ng, [N(.40), N(.40, .13)], [.034, .034], 'GearWhite', 10); tube(ng, [N(.62, .02, .085), N(.62, .02, -.085)], [.040, .040], 'MetalDark', 12)
    tube(ng, [N(.06, .055, .05), N(.5, .075, .04), N(.72, .06, .05)], [.010] * 3, 'Rubber', 6)
    nw = Mesh()
    for y in (-yw, yw):
        wheel(nw, (NA[0], y, NA[2]), r, .155, .135, 6)
    LN = math.dist(NP, NA); turn = 90 + math.degrees(math.atan2(NA[0] - NP[0], NP[2] - NA[2])) + math.degrees(math.asin((.0 - NP[2]) / LN))
    hinge_open('Gear_Nose', NP, (0, -1, 0), ng, 'gear', turn, (-1, 0, .3)); track_leg('Gear_Nose')
    up_nose = P.NODES['Gear_Nose'].to_3x3() @ Matrix.Rotation(math.radians(RIG['Gear_Nose']['stowed_deg']), 3, 'X') @ P.NODES['Gear_Nose'].to_3x3().inverted()
    fold('Gear_Nose_Bar', 'Gear_Nose', up_nose, BP, np.array(tip) - BP, vd(up_nose @ B((CG - .06, 0, 1)) - up_nose @ B((CG, 0, 0))), nb, ease2(.55, 1))
    piston('Gear_Nose', (6.66, 0, -.27), N(.40, .13), .046, reach=(.74, .88))
    node('Wheel_Nose_axle', 'Gear_Nose', NA, (0, -1, 0)); build('Wheel_Nose', nw, 'Wheel_Nose_axle')

    # ---------------------------------------------------------------- arrestor hook between the engines
    HP, HE = np.array([15.70, 0, -.605]), np.array([17.34, 0, -.42]); u = (HE - HP) / np.linalg.norm(HE - HP); q_ = np.array([u[2], 0, -u[0]])
    hk_at = lambda a, b=0, y=0: tuple(HP + u * a + q_ * b + np.array([0, y, 0])); L = float(np.linalg.norm(HE - HP))
    hk = Mesh(); tube(hk, [hk_at(0, 0, -.04), hk_at(0, 0, .04)], [.040, .040], 'Metal', 14); tube(hk, [hk_at(0), hk_at(.2), hk_at(L)], [.034, .036, .032], 'HookStripe', 14)
    for k in range(4):
        a = L * (.52 + .1 * k); tube(hk, [hk_at(a), hk_at(a + L * .05)], [.0365, .0365], 'GearWhite', 14)
    tube(hk, [hk_at(L - .02, 0, -.10), hk_at(L - .02, 0, .10)], [.040, .040], 'Metal', 14)
    tube(hk, [hk_at(L - .08), hk_at(L + .02), hk_at(L + .08, .03), hk_at(L + .09, .075), hk_at(L + .05, .12), hk_at(L, .125)], [.045, .052, .050, .045, .036, .018], 'Metal', 12)
    hk.m = ['MetalDark' if q == 'HookStripe' else q for q in hk.m]
    low = lambda a: min(HP[2] + (x - HP[0]) * -math.sin(a) + (z - HP[2]) * math.cos(a) for x, _, z in hk.v)
    hinge_open('TailHook', tuple(HP), (0, -1, 0), hk, 'Airframe', next((d / 4 for d in range(280) if low(math.radians(d / 4)) < GROUND + .04), 62), (0, 0, -1))

    # ---------------------------------------------------------------- fittings
    ft = Mesh()
    zc = lambda x: lo1(x, 0) + .03
    hs = [(14.28, -.50), (14.6, -.60), (15.2, -.665), (15.58, -.69)]                    # housing of the hook: solid ahead of it, two cheeks beside it
    loft(ft, [[(x, -w, zc(x)), (x, -w, z + .03), (x, -w * .6, z), (x, w * .6, z), (x, w, z + .03), (x, w, zc(x))] for (x, z), w in zip(hs, (.012, .055, .07, .07))], 'Skin2')
    for s in (1, -1):
        loft(ft, [[(x, s * .046, zc(min(x, 16.4))), (x, s * .072, zc(min(x, 16.4))), (x, s * .072, z), (x, s * .046, z)] for x, z in ((15.58, -.69), (15.75, -.70), (16.2, -.60), (16.55, -.46))], 'Skin2')
        for x0, x1, y, z0, z1 in ((11.1, 11.8, 1.265, -.915, -.76),):                                                                    # launcher at the corner of the intake box
            loft(ft, [[(x, s * (y - .06), z0 + d), (x, s * (y + .05), z0 + d), (x, s * (y + .05), z1 + .06), (x, s * (y - .10), z1 + .06)] for x, d in ((x0, .06), (x0 + .08, 0), (x1 - .08, 0), (x1, .06))], 'Skin2')
        tube(ft, [(2.98, s * .30, -.22), (2.91, s * .37, -.295), (2.88, s * .40, -.325), (2.84, s * .404, -.33), (2.70, s * .404, -.33)], [.024, .020, .015, .013, .006], 'MetalDark', 8)      # pitot tubes and angle of attack vanes
        p = flank(2.64, .06, s); tube(ft, [(p[0], p[1] - s * .01, p[2]), (p[0] + .02, p[1] + s * .06, p[2])], [.014, .006], 'MetalDark', 6)
    cp = [(7.65, -.45, .006), (7.72, -.52, .022), (7.83, -.605, .043), (7.92, -.622, .050), (7.99, -.626, .051), (8.6, -.639, .056), (9.61, -.656, .061), (9.70, -.57, .035), (9.79, -.475, .005)]      # centre line pylon
    loft(ft, [[(x, -w, zt), (x, -w, z + b), (x, -w * .6, z), (x, w * .6, z), (x, w, z + b), (x, w, zt)] for x, z, w in cp for zt in (lo1(x, 0) + .02,) for b in (min(.03, (zt - z) / 3),)], 'Skin2')

    blade(ft, 10.80, 11.0, 1.02, 11.0, 11.115, 1.381); blade(ft, 2.635, 2.80, -.335, 2.80, 2.91, -.695)      # radio aerials above and below
    blob(ft, (2.30, 0, lo1(2.3, 0) + .01), (.24, .13, .055), 'Skin2', 18, 8)
    for s in (1, -1):                                                             # handholds beside the rear seat
        tube(ft, [(x, s * (spine_y(x, z) + .012), z) for x, z in ((5.45, .880), (5.48, .884), (5.80, .910), (5.83, .912))], [.008, .020, .020, .008], 'Skin2', 8)
    blob(ft, (1.80, 0, up1(1.80, 0) - .035), (.075, .062, .050), 'Hot', 14, 8)      # gun port
    for s in (1, -1):
        for y in (.32, .43, .52, .63, .735):                                     # louvres over the engines
            for x in (13.62, 13.75, 13.88, 14.01, 14.14):
                box(ft, (x, s * y, up1(x, y) + .008), (.085, .05, .022), 'MetalDark', .006, Matrix.Rotation(math.radians(-9), 3, 'Y'))
    build('Fittings', ft, 'Airframe')

    # missiles for the model on its own; the game hides them and hangs the chosen loadout instead
    winder = missile(3.02, .0635, .12, (.98, .22, .10, .055, .10), (2.70, .22, .16, .085, .08), 'MissileBody', 'MissileNose', 'Glass9'); amraam = missile(3.66, .089, .50, (1.95, .30, .06, .145, .24), (3.36, .20, .13, .145, .09), 'MissileBody', 'MissileNose', None)
    rack = Mesh()
    for s in (1, -1):
        for body, (x, y, z) in ((winder, (10.22, 6.60, .1115)), (amraam, (9.55, 1.29, -1.007))):
            rack.extend(body.moved(lambda p: (p[0] + x, p[1] + y * s, p[2] + z)))
    build('Missiles', rack, 'Airframe')

    # ---------------------------------------------------------------- markings
    D = Decals()
    STAR, CODE, SERIAL, STENCIL, RESCUE, WARN, BADGE = (0, 0, .5, .25), (.5, 0, 1, .25), (0, .25, .5, .375), (0, .375, .25, .4375), (0, .4375, .25, .5), (.25, .375, .5, .5), (.5, .25, .75, .5)
    D.put(lambda u, v: (11.55 - v, 4.55 - u, wing_z(11.55 - v, 4.55 - u, 1)), -.70, .70, -.35, .35, STAR, (0, 0, 1), 16, 8)
    D.put(lambda u, v: (12.35 - v, -4.55 + u, wing_z(12.35 - v, 4.55 - u, -1)), -.16, .16, -.08, .08, STAR, (0, 0, -1), 4, 2)
    for s in (1, -1):
        d = 1 if s > 0 else -1; on = lambda x, z: tuple(np.array(FP(z, x, 1)) * (1, s, 1))
        D.put(lambda u, v: on(14.65 + d * u, 1.95 + v * .94), -.46, .46, -.25, .25, CODE, (0, s, -.3), 10, 6)
        D.put(lambda u, v: on(13.85 + d * u, 1.02 + v * .94), -.40, .40, -.10, .10, SERIAL, (0, s, -.3), 8, 3)
        D.put(lambda u, v: on(14.75 + d * u, 1.45 + v * .94), -.19, .19, -.19, .19, BADGE, (0, s, -.3), 6, 6)
        D.put(lambda u, v: flank(2.75 + d * u, .12 + v, s), -.44, .44, -.22, .22, STAR, (0, s, 0), 14, 8)
        D.put(lambda u, v: flank(4.25 + d * u, .22 + v, s), -.22, .22, -.055, .055, RESCUE, (0, s, 0), 5, 2)
        D.put(lambda u, v: (9.45 + d * u, s * at_nac(9.45 + d * u, -.18 + v), -.18 + v), -.16, .16, -.16, .16, WARN, (0, s, 0), 3, 3)
        for y in (2.6, 5.4):
            D.put(lambda u, v: (hte(y) - .16 - v, (y - u * d) * s, wing_z(hte(y) - .16 - v, y - u * d, 1)), -.2, .2, -.05, .05, STENCIL, (0, 0, 1), 3, 1)
    build('Decals', D.m, 'Airframe', 60)
    L_ = Decals()
    for s in (1, -1):
        L_.put(lambda u, v: flank(1.75 + u, .02 + v + u * .06, s), 0, .5, 0, .055, (0, 0, 1, 1), (0, s, .3), 4, 1)
        L_.put(lambda u, v: tuple(np.array(FP(2.62 + v, 14.95 + u, 1)) * (1, s, 1)), 0, .45, 0, .05, (0, 0, 1, 1), (0, s, -.3), 4, 1)
    L_.m.m = ['FormationLight'] * len(L_.m.m); L_.m.uv = [None] * len(L_.m.uv)
    build('FormationLights', L_.m, 'Airframe', 60)
    P.save(sys.argv[1], 'rig_fa18f.json')


def at_nac(x, z):
    """Outer wall of the intake box at a height."""
    p = nacelle(x)[2:20]; k = np.argsort(p[:, 1]); return float(np.interp(z, p[k, 1], p[k, 0]))


reach = []
LEG, ARM, AXLE = (0, .90), (.30, .85), (.20, 1)             # when, from wheels up to wheels down, the leg swings, the arm turns out and the wheel lines up: overlapping, so it reads as one movement

if __name__ == '__main__':
    main()
