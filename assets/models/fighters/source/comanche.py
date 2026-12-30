"""Builds the RAH-66 Comanche in Blender's Python module. Usage: python comanche.py out.blend

The outer shape is in comancheshape.py, which says where its numbers come from. The radar that some of the photographed aircraft carry
on top of the rotor is left out on purpose."""
import math
import sys
import bpy
import bmesh      # after bpy, which brings it
import numpy as np
from mathutils import Matrix, Vector
from hull import Atlas, use


class Sheet(Atlas):
    """The usual rows, and the plates at the ends of the tailplane below them."""

    def atlas(self, mode, x, y, z):
        if mode == 'plate':
            return x - 10.9, 7.3 + 2.5 - z
        return super().atlas(mode, x, y, z)


ATLAS = Sheet(13.4, 1.62, (0, 0, .3), 2.50, right=False)
CG = 4.53                                               # the model's origin lies under the rotor
kit = use(ATLAS, CG)
import comancheshape as F      # noqa: E402
from shape_tools import lin      # noqa: E402

EYE, REAR_EYE = (2.12, 0, 1.10), (3.18, 0, 1.24)
GROUND = -1.40


def rounded(poly, d=0., r=.05, n=4):
    """Outline moved inwards by d, with round corners."""
    P = [np.array(p, float) for p in poly]; area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(P, P[1:] + P[:1])); P = P if area > 0 else P[::-1]
    Q = []
    for a, b, c in zip(P[-1:] + P[:-1], P, P[1:] + P[:1]):
        u, v = (b - a) / np.linalg.norm(b - a), (c - b) / np.linalg.norm(c - b); m, k = np.array([-u[1], u[0]]), np.array([-v[1], v[0]])
        Q.append(b + (m + k) * d / max(1 + m @ k, .25))
    if r <= 0:
        return [tuple(q) for q in Q]
    out = []
    for a, b, c in zip(Q[-1:] + Q[:-1], Q, Q[1:] + Q[:1]):
        e = min(r, .4 * np.linalg.norm(b - a), .4 * np.linalg.norm(c - b)); p, q = b + (a - b) / np.linalg.norm(a - b) * e, b + (c - b) / np.linalg.norm(c - b) * e
        out += [tuple(p * (1 - t) ** 2 + 2 * b * t * (1 - t) + q * t * t) for t in np.linspace(0, 1, n)]
    return out


# ================================================================= outlines of what is cut from the skin, seen from the side unless noted
WINDOWS = dict(front=[(1.36, .74), (1.90, 1.325), (2.27, .455), (1.64, .335)], upper=[(1.965, 1.335), (2.60, 1.39), (2.36, .70)], rear=[(2.68, 1.395), (3.64, 1.445), (3.62, .735), (2.70, .515), (2.42, .70)])
SHIELD = [(.965, -.02), (.965, .02), (1.10, .105), (1.39, .262), (1.88, .240), (1.88, -.02)]              # from above, like the two panes in the roof
ROOFS = ([(1.965, -.02), (1.965, .235), (2.56, .272), (2.56, -.02)], [(2.72, -.02), (2.72, .275), (3.60, .285), (3.60, -.02)])
edge_z, under_z = (lambda x: float(F.EDGE[1](x))), (lambda x: float(F.UNDER[1](x)))
BX0, BX1 = 3.60, 5.70                                   # weapons bay
BAY = [(BX0, under_z(BX0) - .035), (BX1, under_z(BX1) - .035), (BX1, edge_z(BX1) + .05), (BX0, edge_z(BX0) + .05)]
GX0, GX1 = 2.40, 3.545                                   # bay of a main wheel
GEAR = [(GX0, .07), (GX1, .115), (GX1, edge_z(GX1) + .05), (2.9, edge_z(2.9) + .05), (GX0, edge_z(GX0) + .05)]
TX0, TX1, TW = 9.14, 10.08, .100                        # bay of the tail wheel and its half width
SCREEN = [(4.05, 1.03), (5.0, 1.02), (5.35, .90), (4.7, .865), (4.05, .985)]                                 # inlet above the vane
VANE = [(3.89, .55, 1.01, .985), (4.05, .67, .98, .90), (4.25, .775, .94, .77), (4.65, .885, .865, .62), (5.09, .955, .785, .53), (5.6, .965, .70, .49), (6.1, .930, .625, .495), (6.42, .87, .585, .515), (6.66, .80, .555, .54)]   # vane: its lip, and the height at which its lower side meets the body


def field(x):
    """Negative inside the body, for the cockpit script."""
    P = np.array(F.row(max(x, 1.0)))[:, 1:]; k = int(np.argmax(P[:, 0])); up, lo = P[:k + 1], P[k:][::-1]
    return lambda y, z: np.where(np.abs(y) > P[k, 0], 1., np.maximum(z - np.interp(np.abs(y), up[:, 0], up[:, 1]), np.interp(np.abs(y), lo[:, 0], lo[:, 1]) - z))


SILL = [(1.0, .60), (1.36, .72), (1.52, .50), (1.64, .335), (2.27, .455), (2.42, .55), (2.70, .515), (3.62, .735)]


def main():
    import parts as P
    from parts import (Decals, Mesh, Panel, RIG, UP, Wound, add_skin, blob, box, build, flip, grid, hinge_open, lathe, left_right, loft, ls, merged,
                       missile, node, orient, piston, side_mesh, swing, track_leg, tube, wheel, NODES)
    from kit import B
    bpy.ops.wm.read_factory_settings(use_empty=True)
    node('Comanche'); node('Airframe', 'Comanche'); node('gear', 'Airframe')
    vec = lambda *q: (lambda c: np.array(q, float))

    # ---------------------------------------------------------------- body
    skin = Wound(); rows = F.nose()[:-1] + [F.row(x) for x in F.STATIONS if x >= F.NOSE - 1e-6]; kink = sum(F.COUNT[:4]) + 6
    def view(c):
        x, y, z = c
        if z > .40 and y < float(F.ROOF[0](x)) - .004 and z > float(F.ROOF[1](x)) - .03:
            return 'top'
        return 'bot' if z < edge_z(x) + .02 or 6.0 < x and z < float(F.CHINE[1](x)) - .01 and y > float(F.UNDER[0](x)) + .01 else 'side'
    skin.sheet(rows, view)
    # the gold window of the sensors, six-sided, lies on the front in a dark seal
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    cap = F.nose(); cv, cf = grid(cap); tree = BVHTree.FromPolygons([Vector(p) for p in cv], cf); hull = Mesh()
    k_ = min(range(len(cap[0])), key=lambda j: math.dist(cap[0][j][::2], F.FRONT[F.TIP])); edge = np.array([r[k_] for r in cap]); fall = lambda y: float(np.interp(y, edge[:, 1], edge[:, 2]))      # how the nose's edge drops toward the sides

    def on_front(y, z, d):
        z += fall(y) * max(0, 1 - abs(z) / .15); return tree.ray_cast(Vector((-1, max(y, 1e-4), z)), Vector((1, 0, 0)))[0].x - d, y, z
    pane = lambda z: lin(z, [-.205, -.115, 0, .125, .195], [.080, .150, .152, .132, .088])
    for off, g, mat in ((.0045, .013, 'Rubber'), (.0085, 0, 'GoldGlass')):
        for z0, z1 in ((-.205, -.0005), (.0005, .195)):  # the two halves meet in the edge that runs round the nose
            lo, hi = (z0 - g if z0 < -.1 else z0), (z1 + g if z1 > .1 else z1)
            v, f = grid([[on_front((pane(z) + g) * t, z, off) for t in ls(0, 1, 13)] for z in sorted({lo, hi, *(q for q in (-.115, .125) if lo < q < hi), *ls(lo, hi, 12)})]); hull.add(v, orient(v, f, vec(-1, 0, 0)), mat)
    # glass
    out = lambda c, n: n.y > .25; above = lambda c, n: n.z > .2 and c.x < 3.7
    panes = {k: skin.cut(rounded(w, .012, .055), 'xz', out) for k, w in WINDOWS.items()}
    panes['shield'] = skin.cut(SHIELD, 'xy', above)
    for i, w in enumerate(ROOFS):
        panes[f'roof{i}'] = skin.cut(w, 'xy', above)
    # doors and openings
    side_ = lambda c, n: n.y > .3
    bay = skin.cut(rounded(BAY, 0, .03), 'xz', side_)
    gear_side = skin.cut(GEAR, 'xz', side_)
    gear_low = skin.cut([(GX0, .42), (GX0, 1.1), (GX1, 1.1), (GX1, .42)], 'xy', lambda c, n: c.z < edge_z(c.x) + .049 and c.z < 0)
    tail_low = skin.cut([(TX0, -.02), (TX0, TW), (TX1, TW), (TX1, -.02)], 'xy', lambda c, n: n.z < -.5 and c.z < -.3)
    screen = skin.cut(rounded(SCREEN, 0, .04), 'xz', side_)
    rest = skin.rest(); hull.extend(rest)
    hull.extend(screen.cavity(lambda p: (p[0], p[1] - .05, p[2]), 'DuctDark'))
    for t in ls(.08, .92, 9):                           # bars of the screen
        x = 4.08 + 1.2 * t; a, b = lin(x, [4.05, 4.7, 5.35], [.985, .865, .90]), lin(x, [4.05, 5.0, 5.35], [1.03, 1.02, .90])
        if b - a > .02:
            tube(hull, [(x, F.half(x, z) - .018, z) for z in (a, b)], [.007, .007], 'MetalDark', 6)
    # inside of the canopy's frame: without it the far side would be a hole, since the game draws only the front of a face
    lining = Mesh()
    for f, n in zip(rest.f, rest.n):
        c = np.mean([rest.v[i] for i in f], axis=0)
        if 1.0 < c[0] < 3.70 and c[2] > .30:
            lining.add([tuple(np.array(rest.v[i]) - .022 * np.array(m)) for i, m in zip(f, n)], [tuple(range(len(f)))[::-1]], 'CockpitDark')
    glass = Mesh()
    for name, p in panes.items():
        centre = name in ('shield', 'roof0', 'roof1')
        glass.extend(p.outer('Glass', uv=False)); iv = [tuple(np.array(a) - .030 * np.array(b)) for a, b in zip(p.v, p.n)]
        for a, b in p.rim(centre):                      # depth of the frame round the pane, and a dark seal
            lining.add([p.v[a], p.v[b], iv[b], iv[a]], [(0, 1, 2, 3)], 'CockpitDark')
        lift = [tuple(np.array(a) + .0015 * np.array(b)) for a, b in zip(p.v, p.n)]
        for a, b in p.rim(centre):
            tube(lining, [lift[a], lift[b]], [.0095, .0095], 'Rubber', 5, (False, False))

    # vane over the scoop: a wedge whose lip stands away from the body
    vn = Mesh(); loops = []
    lips = [np.array(q) for q in zip(*VANE)]; xs = ls(3.89, 6.66, 40); at_x = lambda x: [float(np.interp(x, lips[0], q)) for q in lips[1:]]
    for x in xs:
        y, z, _ = at_x(x); a = z + .045; ya = min(F.half(x, a), y) - .02; y = max(y, F.half(x, z) + lin(x, [3.89, 4.05, 6.42, 6.66], [0, .03, .03, 0])) if 4 < x < 6.6 else F.half(x, z) - .004
        l = [(x, ya, a), (x, ya + (y - ya) * .55, a + (z - a) * .42), (x, y, z), (x, y - .012, z - .018)]
        for t in (.2, .4, .6, .8, 1):                   # the lower side: hollow in front, full at the back, its columns slanting forward
            u = x - .55 * t * min(1, (x - 3.89) / .8) * min(1, (6.66 - x) / .8); b = at_x(u)[2]; yb = F.half(u, b) - .015; k_ = lin(u, [3.89, 4.3, 5.2, 6.0], [.3, .75, .60, .15])
            l.append((u, yb + (y - yb) * (1 - t) ** (1 + 1.6 * k_), z - .018 + (b - z + .018) * t))
        loops.append(l)
    n = len(loops[0]); v, f = grid(loops); c0 = lambda c: np.array([0, c[1] - .45, 1.6 * (c[2] - float(np.interp(c[0], lips[0], lips[2])))]); f = orient(v, f, c0)
    for q in f:                                          # shade in the front of the hollow
        r = min(q) // n; dark = 3 <= min(i % n for i in q) < n - 1 and 3 < r < 24; vn.add([v[i] for i in q], [tuple(range(len(q)))], 'DuctDark' if dark else 'Skin', None if dark else 'side')
    hull.extend(vn)
    # dark exhaust slots along the tail, under the edge
    slot = Mesh()
    for i, (a, b) in enumerate(zip(ls(6.55, 9.75, 14), ls(6.55, 9.75, 14)[1:])):
        g = [[(x, float(F.UNDER[0](x) * (1 - t) + F.CHINE[0](x) * t), float(F.UNDER[1](x) * (1 - t) + F.CHINE[1](x) * t) - .007) for t in (.22, .86)] for x in (a, b)]
        v, f = grid(g); slot.add(v, orient(v, f, vec(0, .2, -1)), 'DuctDark')
    hull.extend(slot)
    q = [p for p in rows[-1]]; hull.add(q, orient(q, [tuple(range(len(q)))], vec(1, 0, 0)), 'SkinEdge')

    # rotor pylon: rings from the roof up to the hub, flat at the sides
    def ring_(z, x0, x1, w, e, n=48):
        xm, r = (x0 + x1) / 2, (x1 - x0) / 2; out = []
        for i in range(n):
            a = 2 * math.pi * i / n; c, s = math.cos(a), math.sin(a); out.append((xm + math.copysign(abs(c) ** (2 / e), c) * r, math.copysign(abs(s) ** (2 / e), s) * w, z))
        return out
    pyl = Mesh(); Z = [(1.02, 3.62, 6.05, .70, 2.7), (1.30, 3.64, 5.92, .685, 2.6), (1.48, 3.67, 5.75, .672, 2.5), (1.62, 3.735, 5.55, .660, 2.35), (1.76, 3.82, 5.32, .645, 2.15), (1.835, 3.862, 5.17, .635, 2.05)]
    loops = [ring_(*z) for z in Z]; v, f = grid(loops, close=True); add_skin(pyl, v, orient(v, f, lambda c: np.array([c[0] - 4.55, c[1], .3])), lambda c: 'side')
    top_ = [(x, y, z) for x, y, z in loops[-1]]; inner = [((x - 4.52) * .90 + 4.52, y * .90, z + .008) for x, y, z in top_]; well = [((x - 4.52) * .88 + 4.52, y * .88, z - .10) for x, y, z in top_]
    v, f = grid([top_, inner], close=True); pyl.add(v, orient(v, f, UP), 'SkinEdge'); v, f = grid([inner, well], close=True); pyl.add(v, orient(v, f, lambda c: np.array([4.52 - c[0], -c[1], 0])), 'DuctDark')
    pyl.add(well, orient(well, [tuple(range(len(well)))], UP), 'DuctDark')
    hull.extend(pyl)
    # hood behind it, open to the front, that hides the hot air leaving behind the mast
    hood = Mesh(); H = [(5.02, 1.955, .52), (5.35, 1.945, .52), (5.62, 1.885, .50), (5.86, 1.76, .47), (6.08, 1.56, .43), (6.30, 1.32, .36), (6.62, 1.14, .30)]
    arch = lambda x, z, w, g=0: [(x, (w - g) * math.cos(a) * (1 + .22 * (1 - math.sin(a))), 1.0 + (z - g - 1.0) * max(0, math.sin(a)) ** .72) for a in ls(0, math.pi, 25)]
    fine = [(x, float(F.smooth(*[(h[0], h[1]) for h in H])(x)), float(F.smooth(*[(h[0], h[2]) for h in H])(x))) for x in ls(5.02, 6.62, 22)]
    v, f = grid([arch(*h) for h in fine]); add_skin(hood, v, orient(v, f, lambda c: np.array([.3, c[1], c[2] - 1.1])), lambda c: 'top' if c[2] > 1.7 else 'side')
    v, f = grid([arch(*h, .03) for h in fine[:9]]); hood.add(v, orient(v, f, lambda c: -np.array([0, c[1], c[2] - 1.1])), 'DuctDark')
    v, f = grid([arch(*fine[0]), arch(*fine[0], .03)]); hood.add(v, orient(v, f, vec(-1, 0, 0)), 'Rubber')
    v, f = grid([[(x + d, y * k, 1.10 + (z - 1.10) * k) for x, y, z in arch(*fine[0], 0)] for d, k in ((-.018, 1.012), (.05, 1.012))]); hood.add(v, orient(v, f, lambda c: np.array([0, c[1], c[2] - 1.1])), 'Rubber')

    # ---------------------------------------------------------------- tail rotor housing: rings from the outline to the opening on both faces, then the duct
    tail = Mesh(); N = 96; A_ = [2 * math.pi * i / N for i in range(N)]; far = [F.rim(a) for a in A_]; RO, RD = .775, F.R_FAN + .012
    def ring2(k, h, s):
        """k: 0 at the outline, 1 at the opening."""
        return [F.lean(F.FAN[0] + math.cos(a) * (r + (RO - r) * k), F.FAN[2] + math.sin(a) * (r + (RO - r) * k), s * h) for a, r in zip(A_, far)]
    mode = lambda c: 'side'
    prof = [(0, 0), (.004, .030), (.02, .055), (.05, .078), (.25, .150), (.5, .228), (.75, .292), (.92, .322), (1, .330)]
    for s in (1, -1):
        v, f = grid([ring2(k, h, s) for k, h in prof], close=True); add_skin(tail, v, orient(v, f, lambda c: np.array([0, s, 0]) + .25 * np.array([c[0] - F.FAN[0], 0, c[2] - F.FAN[2]])), mode)
        lip = [(RO, .330), (RO - .022, .324), (RO - .048, .300), (RO - .062, .262), (RD, .20), (RD, 0)]
        v, f = grid([[F.lean(F.FAN[0] + math.cos(a) * r, F.FAN[2] + math.sin(a) * r, s * h) for a in A_] for r, h in lip], close=True)
        c1 = np.array(F.lean(F.FAN[0], F.FAN[2])); g = orient(v, f, lambda c: c1 - c + np.array([0, s * .3, 0])); tail.add(v, g[:N * 3], 'Skin2'); tail.add(v, g[N * 3:], 'DuctDark')
    hull.extend(tail)
    both = Mesh(); half_ = Mesh(); half_.extend(hull)
    # what stands on the middle line or lies askew is built whole; the rest is mirrored
    k = len(hull.f) - len(tail.f) - len(pyl.f)
    solo = Mesh().extend(pyl).extend(hood).extend(tail); left = Mesh()
    keep = len(hull.f) - len(tail.f) - len(pyl.f)
    left.v = hull.v; left.f, left.m, left.uv, left.n = (q[:keep] for q in (hull.f, hull.m, hull.uv, hull.n))
    used = sorted({i for f in left.f for i in f}); at = {i: n for n, i in enumerate(used)}; left.v = [left.v[i] for i in used]; left.f = [tuple(at[i] for i in f) for f in left.f]
    whole = left.both().extend(solo)

    # ---------------------------------------------------------------- bays: walls, frames, pipes
    def pocket(x0, x1, yin, ztop, top_edge, n=9):
        """Inside of a bay in the flank: back wall, roof, ends, and the inner side of the skin above the opening."""
        m = Mesh(); xs = ls(x0, x1, n); wall = lambda x: [(x, y - .016, z) for _, y, z in F.row(x) if edge_z(x) - .02 < z < ztop and y > yin + .05]
        add = lambda g, d: m.add((vf := grid(g))[0], orient(vf[0], vf[1], vec(*d)), 'Bay')
        lo = lambda x: edge_z(x) + .010
        add([[(x, yin, lo(x)), (x, yin, ztop)] for x in xs], (0, 1, 0)); add([[(x, yin, ztop), (x, F.half(x, ztop) - .016, ztop)] for x in xs], (0, 0, -1))
        add([[(x, yin, lo(x)), (x, F.half(x, edge_z(x) + .05) - .02, lo(x))] for x in xs], (0, 0, 1))
        for x, d in ((x0, 1), (x1, -1)):
            q = [(x, yin, ztop), (x, F.half(x, ztop) - .016, ztop)] + wall(x) + [(x, yin, lo(x))]; m.add(q, orient(q, [tuple(range(len(q)))], vec(d, 0, 0)), 'Bay')
        g = [[(x, F.half(x, z) - .018, z) for z in ls(top_edge(x), ztop, 5)] for x in xs]; add(g, (0, -1, 0))
        return m
    line_ = lambda pts: (lambda x: lin(x, *zip(*pts)))
    G_TOP, B_IN, G_IN = .40, .43, .44
    wb = pocket(BX0 - .008, BX1 + .01, B_IN, .20, line_(BAY[:2])); wg = pocket(GX0 - .01, GX1 + .004, G_IN, G_TOP, line_(GEAR[:2]))
    wg.f = [f for f in wg.f]                              # the wheel's bay is open below, so it has no floor
    drop_ = [i for i, f in enumerate(wg.f) if all(abs(wg.v[j][2] - (edge_z(wg.v[j][0]) + .010)) < 1e-6 for j in f)]
    for lst in (wg.f, wg.m, wg.uv, wg.n):
        for i in reversed(drop_):
            del lst[i]
    for x in ls(BX0 + .12, BX1 - .12, 9):
        box(wb, (x, B_IN + .012, -.19), (.035, .03, .70), 'Bay', .004)
    for z, m_ in ((-.02, 'Chrome'), (-.06, 'MetalDark'), (-.42, 'Rubber'), (-.46, 'Chrome')):
        tube(wb, [(BX0 + .02, B_IN + .035, z), (4.4, B_IN + .035, z), (4.55, B_IN + .035, z - .03), (BX1 - .02, B_IN + .035, z - .03)], [.011] * 4, m_, 6)
    for x, z in ((3.95, .06), (4.85, .06), (5.35, -.30)):
        box(wb, (x, B_IN + .03, z), (.26, .06, .12), 'MetalDark', .012); box(wb, (x, B_IN + .062, z), (.10, .01, .05), 'Ejector', .002)
    for x in ls(GX0 + .1, GX1 - .1, 6):
        box(wg, (x, G_IN + .010, -.04), (.03, .026, .78), 'Bay', .004)
    for z in (.02, -.10):
        tube(wg, [(GX0 + .02, G_IN + .03, z), (GX1 - .02, G_IN + .03, z)], [.010, .010], 'Chrome', 6)
    whole.extend(wb.both()).extend(wg.both())
    tb = Mesh(); zt = -.20; e = lambda x: edge_z(x) - .008
    for s in (1, -1):
        v, f = grid([[(x, s * TW, e(x)), (x, s * TW, zt)] for x in (TX0, 9.6, TX1)]); tb.add(v, orient(v, f, vec(0, -s, 0)), 'Bay')
    v, f = grid([[(x, -TW, zt), (x, TW, zt)] for x in (TX0, TX1)]); tb.add(v, orient(v, f, vec(0, 0, -1)), 'Bay')
    for x, d in ((TX0, 1), (TX1, -1)):
        q = [(x, -TW, zt), (x, TW, zt), (x, TW, e(x)), (x, -TW, e(x))]; tb.add(q, orient(q, [(0, 1, 2, 3)], vec(d, 0, 0)), 'Bay')
    whole.extend(tb)
    build('Hull', whole, 'Airframe', 38)
    fr = lining.both()
    # frame inside: arch between the seats, bars under the roof
    for x, w, z0, z1 in ((1.93, .25, .62, 1.315), (2.66, .29, .58, 1.375)):
        pts = [(x, F.half(x, z) - .035, z) for z in ls(z0, z1, 5)] + [(x, w * k, F.top(x, w * k) - .045) for k in (.7, .35, 0)]; pts += [(a, -b, c) for a, b, c in pts[-2::-1]]
        tube(fr, pts, [.020] * len(pts), 'CockpitDark', 8)
    build('CanopyFrame', fr, 'Airframe', 40)
    build('CanopyGlass', glass.both(), 'Airframe', 40)

    # ---------------------------------------------------------------- fin, tailplane with its end plates
    fin = Mesh(); (a0, a1), (b0, b1) = [[np.array(p) for p in q] for q in F.FIN]
    def foil(t, th):
        return th / .2 * (.2969 * math.sqrt(t) - .126 * t - .3516 * t * t + .2843 * t ** 3 - .1015 * t ** 4)
    ts = [.5 * (1 - math.cos(math.pi * i / 14)) for i in range(15)]
    def blade_(m, le0, te0, le1, te1, th, mode, n=6, cap=True):
        """Tapering surface with a rounded front, between a chord at its foot and one at its tip."""
        le0, te0, le1, te1 = (np.array(p, float) for p in (le0, te0, le1, te1)); span = (le1 - le0) + (te1 - te0); nrm = np.cross(te0 - le0, span); nrm /= np.linalg.norm(nrm); R = {1: [], -1: []}
        for k in ls(0, 1, n):
            p, q = le0 + (le1 - le0) * k, te0 + (te1 - te0) * k; c = np.linalg.norm(q - p)
            for s in (1, -1):
                R[s].append([tuple(p + (q - p) * t + nrm * s * foil(t, th) * c) for t in ts])
        for s in (1, -1):
            v, f = grid(R[s]); add_skin(m, v, orient(v, f, lambda c: nrm * s), lambda c: mode)
        for k, d in ((0, -span), (-1, span)):
            if cap:
                v, f = grid([R[1][k], R[-1][k]]); m.add(v, orient(v, f, lambda c: d), 'SkinEdge')
        return m
    blade_(fin, a0, a1, b0, b1, .13, 'side', 8)
    x0, x1, zp, sp = F.PLANE
    pl = Mesh()
    for y0, y1 in ((-sp, 0), (0, sp)):
        blade_(pl, (x0, y0, zp), (x1, y0, zp), (x0, y1, zp), (x1, y1, zp), .11, 'top', 5)
    box(fin, (12.28, -.03, 2.0), (.80, .13, .12), 'Skin2', .04)                                                  # joint of the two
    build('Fin', fin, 'Airframe', 40)
    for s in (1, -1):
        blade_(pl, *[flip(p, s) for p in (F.PLATE[3], F.PLATE[2], F.PLATE[0], F.PLATE[1])], .055, 'plate', 5)
    build('Tailplane', pl, 'Airframe', 40)

    # ---------------------------------------------------------------- doors
    near = lambda pan, x, z: min(pan.v, key=lambda p: math.dist((p[0], p[2]), (x, z)))
    for s in (1, -1):
        T, _ = left_right(s)
        # weapons bay: hinged along its upper edge, it swings up into a shelf with the missiles hanging from its inner side
        p, q = near(bay, BX0 + .05, BAY[0][1]), near(bay, BX1 - .05, BAY[1][1]); leaf = bay.slab(.026, 'Bay')
        r = len(bay.rim()); leaf.m[-r:] = ['SkinEdge'] * r
        u0, u1 = .10, .90; on = lambda x, t, d: (lambda a, b: tuple(a + (b - a) * t + d * np.array([0, (a - b)[2], (b - a)[1]]) / np.linalg.norm(a - b)))(np.array([x, F.half(x, under_z(x) - .04), under_z(x) - .04]), np.array([x, F.half(x, edge_z(x) + .055), edge_z(x) + .055]))
        for t in ls(.10, .90, 8):                         # ribs that run along the outside
            g = [[on(x, t - .022, .0), on(x, t - .010, .011), on(x, t + .010, .011), on(x, t + .022, .0)] for x in ls(BX0 + .10, BX1 - .12, 8)]
            v, f = grid(g); leaf.add(v, orient(v, f, vec(0, 1, -.2)), 'Skin', 'side')
        for x in ls(BX0 + .15, BX1 - .15, 8):             # frames on the inside
            a, b = np.array(on(x, .06, -.042)), np.array(on(x, .94, -.042)); tube(leaf, [tuple(a), tuple(b)], [.016, .016], 'Bay', 6)
        racks = Mesh()
        for t in (.14, .455, .77):
            for x in (4.35, 4.95):
                a, b = on(x, t, -.03), on(x, t, -.075); tube(racks, [a, b], [.030, .026], 'MetalDark', 8)
            tube(racks, [on(4.05, t, -.068), on(5.15, t, -.068)], [.022, .022], 'Metal', 8)
        leaf.extend(racks)
        hinge_open(f'WeaponDoor_{T}', flip(p, s), tuple(np.array(flip(q, s)) - np.array(flip(p, s))), side_mesh(leaf, s) if s > 0 else side_mesh(leaf, s), 'Airframe', 96, (0, s, .6))
        for i, t in enumerate((.14, .455, .77)):
            ms = missile(1.63, .089, .13, (.62, .18, .08, .050, .09), (1.38, .23, .14, .066, .08), 'MissileBody', 'MissileBody', 'none'); o = Mesh()
            lathe(ms, (0, 0, 0), (1, 0, 0), [(-.012, 0), (-.004, .04), (.03, .066), (.09, .088)], 'Visor', 16); lathe(ms, (0, 0, 0), (1, 0, 0), [(.40, .0905), (.45, .0905)], 'Ejector', 16)
            a = np.array(on(3.82, t, -.178)); b = np.array(on(3.82 + 1.63, t, -.178)); d = (b - a) / np.linalg.norm(b - a)
            if i == 2:                                        # the outer station holds four tubes: two for Stingers, two for rockets
                ms = Mesh()
                for p_, q_ in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
                    c_ = (0, p_ * .046, q_ * .046); lathe(ms, c_, (1, 0, 0), [(.12, 0), (.12, .036), (.05, .038), (.05, .043), (1.50, .043), (1.50, .036), (1.44, 0)], 'MissileBody', 16)
                    lathe(ms, c_, (1, 0, 0), [(.075, 0), (.085, .020), (.12, .035)], 'Visor' if q_ < 0 else 'MetalDark', 12)
                for x_ in (.30, .72, 1.18): box(ms, (x_, 0, 0), (.045, .185, .185), 'MetalDark', .012)
            ms = ms.moved(lambda w: tuple(a + d * w[0] + np.array([0, w[1], w[2]])))
            build(f'Store_{T}{i + 1}', side_mesh(ms, s), f'WeaponDoor_{T}')
        # main wheel: a tall door on the flank and a narrow one below
        p, q = near(gear_side, GX0, GEAR[0][1]), near(gear_side, GX1, GEAR[1][1]); leaf = gear_side.slab(.018, 'Bay'); r = len(gear_side.rim()); leaf.m[-r:] = ['SkinEdge'] * r
        hinge_open(f'GearDoor_Main_{T}', flip(p, s), tuple(np.array(flip(q, s)) - np.array(flip(p, s))), side_mesh(leaf, s), 'gear', 60, (0, s, .2))
        leaf = gear_low.slab(.016, 'Bay'); r = len(gear_low.rim()); leaf.m[-r:] = ['SkinEdge'] * r; z = edge_z(2.9) - .008
        hinge_open(f'GearDoor_MainInner_{T}', (GX0, s * .42, edge_z(GX0) - .008), (GX1 - GX0, 0, edge_z(GX1) - edge_z(GX0)), side_mesh(leaf, s), 'gear', 88, (0, -s, -1))
        leaf = tail_low.slab(.012, 'Bay'); r = len(tail_low.rim()); leaf.m[-r:] = ['SkinEdge'] * r; leaf.v = [(x, max(y, .003), z) for x, y, z in leaf.v]
        hinge_open(f'GearDoor_Nose_{T}', (TX0, s * TW, edge_z(TX0) - .010), (TX1 - TX0, 0, edge_z(TX1) - edge_z(TX0)), side_mesh(leaf, s), 'gear', 100, (0, s, -.4))

    # ---------------------------------------------------------------- landing gear: the main legs shorten as they swing up and aft, the tail leg swings forward
    R, W_ = .245, .185
    GP, AX = np.array([2.56, .60, -.25]), np.array([3.07, 1.02, GROUND + R]); SHORT = .38
    d = AX - (0, .165, 0) - GP; L = np.linalg.norm(d); d /= L                          # the leg ends beside the wheel's inner face
    A1 = AX - SHORT * d; goal = GP + np.array([.64, .10, .34]) / np.linalg.norm([.64, .10, .34]) * np.linalg.norm(A1 - GP)
    ax, deg, stow = swing(GP, A1, goal)
    at_ = lambda t, off=(0, 0, 0): tuple(GP + d * L * t + np.array(off, float))
    upper, lower, mw = Mesh(), Mesh(), Mesh()
    tube(upper, [(GP[0], GP[1] - .11, GP[2]), (GP[0], GP[1] + .11, GP[2])], [.045, .045], 'GearWhite', 14)
    tube(upper, [at_(0), at_(.10), at_(.50)], [.050, .058, .052], 'GearWhite', 16); tube(upper, [at_(.48), at_(.535)], [.062, .062], 'MetalDark', 16)
    tube(upper, [at_(.06, (.06, 0, .03)), at_(.46, (.055, 0, .03))], [.010, .010], 'Rubber', 6); tube(upper, [at_(.06, (-.06, 0, -.02)), at_(.46, (-.055, 0, -.02))], [.008, .008], 'Chrome', 6)
    tube(lower, [at_(.42), at_(.92)], [.038, .038], 'Chrome', 14)
    tube(lower, [at_(.90), at_(1.0), at_(1.03)], [.050, .054, .040], 'GearWhite', 14)
    tube(lower, [at_(1.0), (AX[0], AX[1] - .02, AX[2])], [.042, .034], 'GearWhite', 12)
    lathe(lower, (AX[0], AX[1] - .085, AX[2]), (0, 1, 0), [(0, .05), (0, .11), (.045, .11), (.045, 0)], 'MetalDark', 20)
    wheel(mw, tuple(AX), R, W_, .125, 7)
    for s in (1, -1):
        T, _ = left_right(s); n_ = f'Gear_Main_{T}'
        hinge_open(n_, flip(GP, s), flip(ax, s) if s > 0 else (-ax[0], ax[1], -ax[2]), side_mesh(upper, s), 'gear', deg, tuple(np.array(flip(stow, s)) - np.array(flip(AX, s)))); track_leg(n_)
        build(f'{n_}_Lower', side_mesh(lower, s), n_)
        v = NODES[n_].to_3x3().inverted() @ (B(flip(tuple(GP), s)) - B(flip(tuple(GP + d), s))) * SHORT
        RIG[f'{n_}_Lower'] = dict(shift=list(v), leg=n_, early=4)
        piston(n_, flip((3.24, .515, .32), s), flip(at_(.42, (0, -.055, 0)), s), .027, reach=(.56, .70))
        node(f'Wheel_Main_{T}_axle', f'{n_}_Lower', flip(AX, s), (0, -1, 0)); build(f'Wheel_Main_{T}', side_mesh(mw, s), f'Wheel_Main_{T}_axle')
    r = .150; NP, NA = (10.00, 0, -.60), (10.11, 0, GROUND + r - .02)
    ng = Mesh(); N_ = lambda t, dx=0, dy=0: (NP[0] + (NA[0] - NP[0]) * t + dx, dy, NP[2] + (NA[2] - NP[2]) * t)
    tube(ng, [(NP[0], -.075, NP[2]), (NP[0], .075, NP[2])], [.026, .026], 'GearWhite', 12); tube(ng, [N_(0), N_(.42)], [.040, .038], 'GearWhite', 14); tube(ng, [N_(.40), N_(.45)], [.048, .048], 'MetalDark', 14); tube(ng, [N_(.44), N_(.68)], [.026, .026], 'Chrome', 12)
    tube(ng, [N_(.65), N_(.73)], [.036, .036], 'GearWhite', 12)
    for y in (-.062, .062):
        tube(ng, [N_(.70), N_(.76, 0, y), N_(1.0, 0, y)], [.024, .020, .020], 'GearWhite', 10)
    tube(ng, [N_(1, 0, -.075), N_(1, 0, .075)], [.018, .018], 'MetalDark', 10)
    tube(ng, [N_(.36, .035), N_(.52, .10), N_(.68, .035)], [.011, .013, .011], 'GearWhite', 8)
    nw = Mesh(); wheel(nw, NA, r, .085, .070, 5)
    LN = math.dist(NP, NA); lean_ = math.degrees(math.atan2(NA[0] - NP[0], NP[2] - NA[2]))
    hinge_open('Gear_Nose', NP, (0, -1, 0), ng, 'gear', 90 + lean_ + math.degrees(math.asin((-.375 - NP[2]) / LN)), (-1, 0, .3)); track_leg('Gear_Nose')
    node('Wheel_Nose_axle', 'Gear_Nose', NA, (0, -1, 0)); build('Wheel_Nose', nw, 'Wheel_Nose_axle')

    # ---------------------------------------------------------------- gun: the turning head under the nose, and the fixed fairing behind it
    TC, TR = (1.12, 0, -.47), .330
    # The fairing is hollow: the gun turns right round and its barrels swing in through a slot on the left, which a door closes.
    FX = [1.34, 1.40, 1.75, 2.20, 2.395, 2.62, 2.92]; F0, F1, SZ = FX[0], 2.395, (-.548, -.691); ft_ = -.47
    fw, fb, fc = (lambda x: lin(x, [1.34, 1.75, 2.2, 2.6, 2.92], [.325, .325, .312, .278, .215])), (lambda x: lin(x, [1.34, 1.75, 2.2, 2.6, 2.92], [-.744, -.748, -.746, -.738, -.590])), lambda x: lin(x, [1.4, 1.75, 2.92], [.050, .048, .044])
    def wall(x, z, d=0.):                               # half width of its side at a height, d inside the surface
        z0 = fb(x) + fc(x); return fw(x) * (1 + .06 * (z - z0) / (ft_ - z0)) - d
    def section(x, d=0.):
        z0, b_ = fb(x) + fc(x), fw(x) - fc(x) * 1.1; side = [(x, wall(x, z, d), z) for z in (ft_ - d, max(SZ[0], z0 + .02), max(SZ[1], z0 + .004), z0)]
        return side + [(x, b_ - d * .5, fb(x) + d), (x, -(b_ - d * .5), fb(x) + d)] + [(x, -y, z) for x, y, z in side[::-1]]
    fair = Mesh(); xs_ = sorted({*FX, *ls(F0, F1, 9)}); outer, inner = [section(x) for x in xs_], [section(x, .011) for x in xs_ if x < 2.7]
    slot = lambda c: c[1] > .15 and SZ[1] - .002 < c[2] < SZ[0] + .002 and c[0] < F1
    v, f = grid(outer); f = [q for q in orient(v, f, lambda c: np.array([.05, c[1], c[2] + .55 if abs(c[1]) < .2 else 0])) if not slot(np.mean([v[i] for i in q], axis=0))]; add_skin(fair, v, f, lambda c: 'side' if c[2] > fb(c[0]) + fc(c[0]) else 'bot')
    v, f = grid(inner); f = [q for q in orient(v, f, lambda c: np.array([-.02, -c[1], -(c[2] + .55) if abs(c[1]) < .2 else 0])) if not slot(np.mean([v[i] for i in q], axis=0))]; fair.add(v, f, 'DuctDark')
    q = outer[-1]; fair.add(q, orient(q, [tuple(range(len(q)))], vec(1, 0, 0)), 'SkinEdge'); q = inner[-1]; fair.add(q, orient(q, [tuple(range(len(q)))], vec(-1, 0, 0)), 'DuctDark')
    q = [inner[0][0], inner[-1][0], inner[-1][-1], inner[0][-1]]; fair.add(q, orient(q, [(0, 1, 2, 3)], vec(0, 0, -1)), 'DuctDark')                 # its roof
    v, f = grid([outer[0], inner[0]]); f = [q for q in orient(v, f, vec(-1, 0, 0)) if not slot(np.mean([v[i] for i in q], axis=0))]; fair.add(v, f, 'SkinEdge')
    for k_, up_ in ((1, -1), (2, 1)):                   # edges of the slot
        v, f = grid([[r[k_] for r in outer if r[0][0] <= F1 + 1e-6], [r[k_] for r in inner if r[0][0] <= F1 + 1e-6]]); fair.add(v, orient(v, f, vec(0, 0, up_)), 'SkinEdge')
    q = [next(r for r in g if abs(r[0][0] - F1) < 1e-6)[k_] for g, k_ in ((outer, 1), (outer, 2), (inner, 2), (inner, 1))]; fair.add(q, orient(q, [(0, 1, 2, 3)], vec(-1, 0, 0)), 'SkinEdge')
    build('HullTurret', fair, 'Airframe', 40)
    dr = Mesh(); zt_, zl = SZ[0] - .003, SZ[1] + .003; g = [[(x, wall(x, z, d), z) for z, d in ((zt_, 0), (zl, 0), (zl, .009), (zt_, .009))] for x in ls(F0 + .003, F1 - .003, 9)]
    v, f = grid([r[:2] for r in g]); add_skin(dr, v, orient(v, f, vec(0, 1, 0)), lambda c: 'side'); v, f = grid([r[2:] for r in g]); dr.add(v, orient(v, f, vec(0, -1, 0)), 'DuctDark')
    for i, j, d in ((0, 3, 1), (1, 2, -1)):
        v, f = grid([[r[i], r[j]] for r in g]); dr.add(v, orient(v, f, vec(0, 0, d)), 'SkinEdge')
    for r, d in ((g[0], -1), (g[-1], 1)):
        dr.add(r, orient(r, [(0, 1, 2, 3)], vec(d, 0, 0)), 'SkinEdge')
    hinge_open('GunDoor_L', g[0][0], tuple(np.array(g[-1][0]) - np.array(g[0][0])), dr, 'Airframe', 95, (0, 1, .6))
    head = Mesh(); pr = [(0, TR * 1.03), (.035, TR * 1.03), (.20, TR), (.255, TR - .035), (.273, TR - .085), (.273, 0)]
    v, f = grid([[(TC[0] - r * math.cos(a), r * math.sin(a), TC[2] - h) for a in ls(-math.pi, math.pi, 41)] for h, r in pr])
    add_skin(head, v, orient(v, f, lambda c: np.array([c[0] - TC[0], c[1], (c[2] + .62) * .8])), lambda c: 'bot')
    box(head, (TC[0] - TR + .035, 0, TC[2] - .160), (.10, .135, .200), 'DuctDark', .01)
    for s in (1, -1):
        box(head, (TC[0] - TR + .03, s * .085, TC[2] - .152), (.13, .030, .118), 'Skin2', .01)
    node('GunTurret', 'Airframe', TC, (0, 0, 1), (1, 0, 0)); build('GunBase', head, 'GunTurret', 40)
    GC = (.88, 0, -.625); node('GunMount', 'GunTurret', GC, (0, 1, 0)); gun = Mesh(); g_ = lambda x, y=0, z=0: (x, y, GC[2] + z)
    tube(gun, [(GC[0], -.075, GC[2]), (GC[0], .075, GC[2])], [.055, .055], 'MetalDark', 14)
    tube(gun, [g_(.94), g_(.72), g_(.68)], [.056, .057, .052], 'MetalDark', 18)
    for k_ in range(3):                                 # three barrels in a cluster
        a = 2 * math.pi * k_ / 3 + math.pi / 2; y, z = .030 * math.cos(a), .030 * math.sin(a); tube(gun, [g_(.74, y, z), g_(.20, y, z), g_(-.135, y, z)], [.0165, .0145, .0145], 'MetalDark', 10, (True, False)); tube(gun, [g_(-.075, y, z), g_(-.145, y, z)], [.021, .021], 'MetalDark', 10); q = g_(-.1465, y, z); lathe(gun, q, (-1, 0, 0), [(0, .0105), (.0005, 0)], 'Hot', 10)
    for x in (.54, .22, -.04):
        tube(gun, [g_(x + .012), g_(x - .012)], [.056, .056], 'MetalDark', 16)
    build('GunBarrel', gun, 'GunMount', 40); node('Muzzle', 'GunMount', g_(-.165))

    # ---------------------------------------------------------------- main rotor, all in dark composite
    HX, _, HZ = F.HUB; mast = Mesh()
    tube(mast, [(HX, 0, 1.70), (HX, 0, 2.02)], [.17, .15], 'MetalDark', 24); lathe(mast, (HX, 0, 1.86), (0, 0, 1), [(0, .40), (.03, .40), (.05, .37), (.05, 0)], 'MetalDark', 36)
    for k_ in range(3):
        a = 2 * math.pi * k_ / 3 + .3; tube(mast, [(HX + .32 * math.cos(a), .32 * math.sin(a), 1.72), (HX + .27 * math.cos(a), .27 * math.sin(a), 1.93)], [.035, .030], 'Metal', 10)
    build('Mast', mast, 'Airframe', 40)
    node('Rotor_Main', 'Airframe', F.HUB, (0, 0, 1), (1, 0, 0)); hub, bl = Mesh(), Mesh()
    lathe(hub, (HX, 0, HZ), (0, 0, 1), [(-.19, .20), (-.17, .38), (-.10, .47), (.02, .485), (.12, .44), (.20, .36), (.26, .31), (.285, .30), (.30, .285), (.305, .20), (.33, .18), (.335, 0)], 'Composite', 40)
    lathe(hub, (HX, 0, HZ), (0, 0, 1), [(.2855, .315), (.30, .315), (.30, .285)], 'MetalDark', 40)
    for k_ in range(10):
        a = 2 * math.pi * k_ / 10; box(hub, (HX + .245 * math.cos(a), .245 * math.sin(a), HZ + .308), (.025, .025, .014), 'Metal', .004)
    for k_ in range(5):
        a = math.radians(72 * k_ + 20); u, w = np.array([math.cos(a), math.sin(a), 0]), np.array([math.sin(a), -math.cos(a), 0])       # outwards, and the way the blade moves: anticlockwise from above
        def sec(r, front, back, th, z, tw, n=9):
            """Section of a blade: how far it reaches ahead of and behind its axis, thickness, height, twist."""
            c = front + back; pts = []; co, si = math.cos(math.radians(tw)), math.sin(math.radians(tw)); up_ = [(t, foil(t, th / c)) for t in [.5 * (1 - math.cos(math.pi * i / n)) for i in range(n + 1)]]
            for t, h in up_ + [(t, -h) for t, h in up_[::-1][1:-1]]:
                e, g = front - t * c, h * c / 1.0; e, g = e * co - g * si, e * si + g * co; pts.append(tuple(np.array(F.HUB) + u * r + w * e + np.array([0, 0, z + g])))
            return pts
        cone = lambda r: (r - .4) * math.tan(math.radians(2.2))
        cuff = [(.30, .13, .15, .20), (.46, .15, .17, .19), (.62, .17, .22, .165), (.85, .18, .26, .135), (1.12, .175, .275, .105), (1.42, .165, .272, .080), (1.50, .14, .262, .062)]
        loft(bl, [sec(r, f_, b_, t_, cone(r) + .01, 9 - r) for r, f_, b_, t_ in cuff], 'Composite')
        tip_ = lambda r: max(0, r - 5.42) ** 1.35 * .62
        loft(bl, [sec(r, .098 - tip_(r), .272 + tip_(r) - max(0, r - 5.42) * .22, .044 * (1 if r < 5.9 else .5), cone(r), 8.5 - 1.6 * r) for r in ls(1.38, 5.40, 14) + ls(5.46, 5.95, 7)], 'Composite')
        tube(hub, [tuple(np.array(F.HUB) + u * .36 + w * .19 + np.array([0, 0, -.16])), tuple(np.array(F.HUB) + u * .62 + w * .21 + np.array([0, 0, -.02]))], [.018, .018], 'Metal', 8)
        q = tuple(np.array(F.HUB) + u * .50 + np.array([0, 0, .06])); blob(hub, q, (.10, .10, .085), 'Composite', 12, 8)
    build('RotorHub', hub, 'Rotor_Main', 40); build('RotorBlades', bl, 'Rotor_Main', 32)
    ds = Mesh(); n = 64; v = [(HX + math.cos(2 * math.pi * k_ / n) * r, math.sin(2 * math.pi * k_ / n) * r, HZ + cone(r)) for r in (.9, F.R_MAIN) for k_ in range(n)]
    ds.add(v, [(k_, (k_ + 1) % n, n + (k_ + 1) % n, n + k_) for k_ in range(n)], 'RotorBlur', lambda x, y, z: ((math.hypot(x - HX, y) - .9) / (F.R_MAIN - .9) * .98 + .01, .5)); build('RotorDisc', ds, 'Airframe')

    # ---------------------------------------------------------------- fan in the tail: eight blades, and the arms that hold its hub
    FC = F.lean(F.FAN[0], F.FAN[2]); axis = (0, math.cos(F.CANT), -math.sin(F.CANT)); loc = lambda r, a, h: F.lean(F.FAN[0] + r * math.cos(a), F.FAN[2] + r * math.sin(a), h)
    arms = Mesh(); lathe(arms, F.lean(F.FAN[0], F.FAN[2], .045), axis, [(0, 0), (0, .185), (.18, .185), (.215, .17), (.235, .13), (.245, .06), (.247, 0)], 'Skin2', 28)
    for a, off in ((90, .075), (90, -.075), (270, .075), (270, -.075), (180, 0), (0, 0)):      # pairs of bars up and down, single ones to the front and the rear
        a = math.radians(a); loft(arms, [[F.lean(F.FAN[0] + r * math.cos(a) - (off + e) * math.sin(a), F.FAN[2] + r * math.sin(a) + (off + e) * math.cos(a), .155 + h) for e, h in ((-.032, 0), (-.022, .055), (.022, .055), (.032, 0), (.022, -.055), (-.022, -.055))] for r in (.12, .715)], 'Skin2')
    build('FanMount', arms, 'Airframe', 40)
    node('Rotor_Tail', 'Airframe', FC, axis, (1, 0, 0)); fh, fb = Mesh(), Mesh()
    lathe(fh, F.lean(F.FAN[0], F.FAN[2], -.24), axis, [(0, 0), (.01, .07), (.04, .125), (.09, .155), (.13, .165), (.27, .165), (.27, 0)], 'Composite', 28)
    for k_ in range(8):
        a = 2 * math.pi * k_ / 8
        lp = []
        for r, c, t_, tw in ((.15, .05, .045, 0), (.20, .06, .040, 20), (.24, .115, .020, 34), (.45, .125, .017, 26), (.675, .125, .014, 17)):
            co, si = math.cos(math.radians(tw)), math.sin(math.radians(tw)); sq = []
            for e, h in ((-.5, 0), (-.35, .45), (0, .5), (.35, .3), (.5, 0), (.35, -.3), (0, -.5), (-.35, -.45)):
                e, h = e * c, h * t_; sq.append(loc(r, a + (e * co - h * si) / r, -.05 + e * si + h * co))
            lp.append(sq)
        loft(fb, lp, 'Composite')
    build('TailHub', fh, 'Rotor_Tail', 40); build('TailBlades', fb, 'Rotor_Tail', 32)
    ds = Mesh(); v = [loc(r, 2 * math.pi * k_ / n, -.05) for r in (.17, F.R_FAN) for k_ in range(n)]
    ds.add(v, [(k_, (k_ + 1) % n, n + (k_ + 1) % n, n + k_) for k_ in range(n)], 'RotorBlur', lambda x, y, z: ((math.dist((x, y, z), F.lean(F.FAN[0], F.FAN[2], -.05)) - .17) / (F.R_FAN - .17) * .98 + .01, .5)); build('TailDisc', ds, 'Airframe')

    # ---------------------------------------------------------------- two cockpits, one behind the other
    ck = Mesh(); crew_ = Mesh(); X = ls(1.0, 3.66, 28); fl = lambda x: lin(x, [1.0, 2.55, 2.66, 3.7], [.02, .02, .16, .16]); g = []
    for x in X:
        z = lin(x, *zip(*SILL)) - .03; w = lambda q: min(F.half(x, q) - .035, .56); g.append([(x, w(z), z), (x, w(z) * .96, z - .10), (x, min(.412, w(z)), z - .16), (x, min(.405, w(z)), fl(x)), (x, 0, fl(x))])
    v, f = grid(g); ck.add(v, orient(v, f, lambda c: np.array([0, -c[1], .5 if c[2] < fl(c[0]) + .05 else 0])), 'CockpitDark')
    for q, d in ((g[0], 1), (g[-1], -1)):
        z = F.top(q[0][0], 0) - .03; pts = q + [(q[0][0], 0, z), (q[0][0], .20, z - .03)]; ck.add(pts, orient(pts, [tuple(range(len(pts)))], vec(d, 0, 0)), 'CockpitDark')
    ck = ck.both(); lean = Matrix.Rotation(math.radians(14), 3, 'Y'); tilt = Matrix.Rotation(math.radians(-14), 3, 'Y')
    def station(ex, ez, px, w, fl_):
        """Seat, panel with two wide displays, side sticks and pedals round a pilot's eyes. px: where the panel stands."""
        dz = ez - 1.12; pz = ez - .47
        box(ck, (px, 0, pz), (.07, w * 2, .34), 'CockpitDark', .02, tilt)
        rows_ = [[(px - .30 + .34 * t, (w * .72 + w * .34 * t) * u, pz + .14 + .075 * t - .07 * abs(u) ** 3) for u in ls(-1, 1, 11)] for t in ls(0, 1, 4)]
        v, f = grid(rows_); ck.add(v, orient(v, f, UP), 'Rubber'); v, f = grid([rows_[-1], [(x - .03, y, z - .035) for x, y, z in rows_[-1]]]); ck.add(v, orient(v, f, vec(1, 0, -.4)), 'Rubber')
        for s in (1, -1):
            c = Vector((px, s * w * .50, pz + .015)) + tilt @ Vector((.044, 0, 0)); hw, hh = w * .42, w * .315
            box(ck, tuple(c - tilt @ Vector((.012, 0, 0))), (.022, 2 * hw + .035, 2 * hh + .035), 'Cockpit', .006, tilt)
            q = [tuple(c + tilt @ Vector((.0005, a * hw, b * hh))) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; cell = 0 if s > 0 else 1
            ck.add(q, orient(q, [(0, 1, 2, 3)], vec(1, 0, 0)), 'Screen', lambda x, y, z, c=c: ((cell + .5 - (y - c.y) / hw * .49) / 3, .5 + (tilt.transposed() @ (Vector((x, y, z)) - c)).z / hh * .49))
            # console beside the seat with knobs, grip on it
            box(ck, (ex - .08, s * .335, ez - .66), (.95, .13, .10), 'Cockpit', .012)
            for i in range(5):
                box(ck, (ex - .42 + i * .17, s * .335, ez - .606), (.14, .11, .012), 'CockpitDark', .004)
                for j in range(4):
                    o = (ex - .455 + i * .17 + (j % 2) * .07, s * (.31 + (j // 2) * .05), ez - .60)
                    tube(ck, [o, (o[0], o[1], o[2] + .015)], [.009, .007], 'Rubber' if (i + j) % 3 else 'LightAmber', 6)
            tube(ck, [(ex - .32, s * .33, ez - .60), (ex - .325, s * .33, ez - .54), (ex - .335, s * .33, ez - .46)], [.022, .018, .024], 'Rubber', 10)
            box(ck, (px - .02, s * .15, fl_ + .13), (.03, .10, .14), 'Metal', .01, Matrix.Rotation(math.radians(30), 3, 'Y'))
            # armoured seat
            tube(ck, [(ex + .16, s * .20, fl_ + .02), (ex + .42, s * .20, ez + .02)], [.018, .018], 'Metal', 8); box(ck, (ex + .22, s * .245, ez - .48), (.46, .025, .34), 'Seat', .01, lean)
        box(ck, (ex + .10, 0, ez - .74), (.46, .42, .12), 'CockpitDark', .03); box(ck, (ex + .08, 0, ez - .655), (.44, .38, .06), 'Seat', .025)
        box(ck, (ex + .37, 0, ez - .32), (.09, .42, .72), 'Seat', .03, lean); box(ck, (ex + .43, 0, ez - .30), (.05, .46, .80), 'CockpitDark', .02, lean); box(ck, (ex + .36, 0, ez + .01), (.10, .26, .18), 'Seat', .035, lean)
        # crew member
        m = crew_; blob(m, (ex + .14, 0, ez + .005), (.150, .122, .152), 'Helmet', 20, 12); blob(m, (ex + .098, 0, ez + .01), (.125, .108, .088), 'Visor', 20, 9); tube(m, [(ex + .02, -.085, ez - .07), (ex - .03, -.05, ez - .085), (ex - .035, 0, ez - .085)], [.009, .009, .014], 'Rubber', 8)
        for s in (1, -1):
            blob(m, (ex + .15, s * .115, ez - .02), (.045, .025, .055), 'Rubber', 10, 6)
        blob(m, (ex + .24, 0, ez - .32), (.13, .19, .235), 'Suit', 14, 8, lean); box(m, (ex + .125, 0, ez - .32), (.07, .25, .30), 'Vest', .03, lean); tube(m, [(ex + .23, 0, ez - .17), (ex + .16, 0, ez - .07)], [.065, .06], 'Suit', 10)
        knee = max(px + .16, ex - .42)
        for s in (1, -1):
            hand = (ex - .32, s * .33, ez - .50); tube(m, [(ex + .25, s * .175, ez - .19), (ex + .22, s * .235, ez - .26), (ex + .10, s * .29, ez - .44), (ex - .12, s * .315, ez - .50), hand], [.055, .066, .052, .042, .030], 'Suit', 10); blob(m, hand, (.05, .036, .042), 'Rubber', 10, 7)
            tube(m, [(ex + .20, s * .09, ez - .57), (ex - .10, s * .115, ez - .53), (knee, s * .13, ez - .54), (knee - .10, s * .14, ez - .80), (knee - .18, s * .15, fl_ + .12)], [.085, .083, .068, .055, .045], 'Suit', 10)
            box(m, (knee - .24, s * .15, fl_ + .08), (.24, .085, .09), 'Rubber', .025); tube(m, [(ex + .38, s * .10, ez - .12), (ex + .18, s * .10, ez - .19), (ex + .11, s * .08, ez - .34), (ex + .11, 0, ez - .50)], [.012] * 4, 'Vest', 6)
    station(EYE[0], EYE[2], 1.46, .33, .02); station(REAR_EYE[0], REAR_EYE[2], 2.60, .36, .16)
    build('Cockpit', ck, 'Airframe', 40); node('PilotEye', 'Airframe', EYE); build('Pilot', crew_, 'Airframe', 50)

    # ---------------------------------------------------------------- fittings
    ft = Mesh()
    # sensor head on top of the nose, with its glass to the front, as in the first picture
    sh = [(.18, .155), (.30, .20), (.52, .205), (.66, .13)]; zb = .455
    loft(ft, [[(x + (.03 if i < 2 else -.02) * k_, y * (1 - .10 * k_ ** 2), z) for i, (x, y) in enumerate(sh)] + [(x + (.03 if i > 1 else -.02) * k_, -y * (1 - .10 * k_ ** 2), z) for i, (x, y) in enumerate(sh[::-1])] for k_, z in ((0, zb + .035), (0, zb + .115), (1, zb + .155))], 'Skin2')
    foot = []                                           # a foot that spreads out onto the nose
    for h, rx, ry, dx in ((zb + .037, .165, .140, 0), (zb + .018, .150, .125, .002), (None, .20, .175, .015)):
        ring = [(.42 + dx - rx * math.cos(a), ry * math.sin(a)) for a in ls(0, 2 * math.pi, 33)]; foot.append([(x, y, h or tree.ray_cast(Vector((x, max(abs(y), 1e-4), 2)), Vector((0, 0, -1)))[0].z - .008) for x, y in ring])
    v, f = grid(foot); ft.add(v, orient(v, f, lambda c: np.array([c[0] - .42, c[1], .1])), 'Skin', 'side')
    for s in (1, -1):
        q = [(.176, s * .015, zb + .045), (.176, s * .145, zb + .045), (.176, s * .145, zb + .108), (.176, s * .015, zb + .108)]; ft.add(q, orient(q, [(0, 1, 2, 3)], vec(-1, 0, 0)), 'Visor')
        q = [(.193, s * .168, zb + .045), (.286, s * .203, zb + .045), (.286, s * .203, zb + .108), (.193, s * .168, zb + .108)]; ft.add(q, orient(q, [(0, 1, 2, 3)], vec(-1, s * .5, 0)), 'Visor')
    ft.v = [(.40 + (x - .42) * .80, y * .80, .455 + (z - .455) * .85) if z > .455 + .03 else (x, y, z) for x, y, z in ft.v]            # the head itself is a little smaller
    build('HullSensor', ft, 'Airframe'); ft = Mesh()
    for s in (1, -1):
        # small camera beside the windscreen, air data probe, light on the flank
        y = F.half(1.22, .56); box(ft, (1.22, s * (y + .035), .575), (.05, .06, .03), 'Skin2', .008); tube(ft, [(1.24, s * (y + .075), .585), (1.16, s * (y + .075), .585)], [.036, .036], 'MetalDark', 14); blob(ft, (1.16, s * (y + .075), .585), (.018, .030, .030), 'Visor', 12, 6)
        y = F.half(.95, .36); tube(ft, [(.97, s * (y - .02), .36), (.93, s * (y + .075), .365)], [.014, .010], 'MetalDark', 8); tube(ft, [(.95, s * (y + .075), .365), (.80, s * (y + .078), .365)], [.009, .005], 'Metal', 8)
        y = F.half(3.42, .33); blob(ft, (3.42, s * (y + .004), .33), (.055, .030, .034), 'NavR' if s > 0 else 'NavG', 12, 7)
        for x in (7.9, 8.15):                             # flush warning receivers
            blob(ft, (x + 1.0, s * (F.half(x + 1.0, .1) - .004), .10), (.05, .022, .05), 'MetalDark', 12, 7)
        box(ft, (5.80, s * (F.half(5.80, -.2) - .002), -.2), (.012, .012, .50), 'SkinEdge')
    for x, h, z in ((3.95, .16, None), (6.35, .20, None), (7.4, .12, None)):                                      # blade aerials under the body
        z = edge_z(x) - .008; q = [(x + a, k_, z - b) for k_ in (.007, -.007) for a, b in ((0, 0), (.07, h), (.13, h), (.17, 0))]; ft.add(q, orient(q, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)], (x + .08, 0, z - h / 2)), 'Skin2')
    for x, y, h in ((11.86, -.065, .16), (12.45, -.045, .10)):                                                   # and on top of the fin
        tube(ft, [(x, y, 2.17), (x + .03, y, 2.20 + h)], [.022, .010], 'MetalDark', 10)
    blob(ft, F.lean(12.94, -.08), (.03, .028, .035), 'LandingLight', 10, 6)
    tube(ft, [F.lean(12.75, -.45), F.lean(12.98, -.47)], [.012, .005], 'MetalDark', 8)
    build('Fittings', ft, 'Airframe')

    # ---------------------------------------------------------------- markings
    D = Decals(); ARMY, NUM, UNIT, RESCUE, DANGER, NOSTEP = (0, 0, 1, .125), (0, .125, .5, .25), (.5, .125, .75, .25), (0, .25, .25, .3125), (.25, .25, .5, .3125), (.5, .25, .75, .3125)
    side = lambda s, x0_, z0_, slope=0.: (lambda u, v: (lambda x, z: (x, s * F.half(x, z), z))(x0_ + s * u, z0_ + v + slope * s * u))
    for s in (1, -1):
        D.put(side(s, 7.75, .185, -.055), -.80, .80, -.085, .085, ARMY, (0, s, .3), 18, 4, .008)
        D.put(side(s, 3.02, .36, .10), -.20, .20, -.042, .042, RESCUE, (0, s, .3), 6, 2); D.put(side(s, 1.30, .28, .2), -.17, .17, -.036, .036, RESCUE, (0, s, .3), 6, 2)
        D.put(side(s, 6.05, .24), -.16, .16, -.035, .035, NOSTEP, (0, s, .3), 5, 2)
        D.put(side(s, 2.05, -.12), -.17, .17, -.036, .036, DANGER, (0, s, -.3), 5, 2)
        def on_fin(u, v):
            z = 1.62 + v; k_ = (z - a0[2]) / (b0[2] - a0[2]); x = 11.80 + s * u + v * .60; le, te = a0 + (b0 - a0) * k_, a1 + (b1 - a1) * k_; t = np.clip((x - le[0]) / (te[0] - le[0]), 0, 1); return (x, (le + (te - le) * t)[1] + s * foil(t, .13) * (te[0] - le[0]), z)
        D.put(on_fin, -.32, .32, -.08, .08, NUM, (0, s, 0), 12, 3, .012); D.put(lambda u, v: on_fin(u + s * -.17, v + .24), -.13, .13, -.065, .065, UNIT, (0, s, 0), 8, 3, .012)
        def on_ring(u, v):
            x, z = 12.30 + s * u, -.35 + v; r_ = math.hypot(x - F.FAN[0], z - F.FAN[2]); a = math.atan2(z - F.FAN[2], x - F.FAN[0]); k_ = (F.rim(a) - r_) / (F.rim(a) - RO); return F.lean(x, z, s * float(np.interp(k_, *zip(*prof))))
        D.put(on_ring, -.15, .15, -.034, .034, DANGER, (0, s, 0), 10, 4, .012)
    build('Decals', D.m, 'Airframe', 60)
    P.save(sys.argv[1], 'rig_comanche.json')


if __name__ == '__main__':
    main()
