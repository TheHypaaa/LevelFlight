"""Builds the J-50 (J-XDS) in Blender's Python module. Usage: python j50.py out.blend

The outer shape is in j50shape.py, which says where its numbers come from."""
import math
import sys
import bpy
import bmesh      # after bpy, which brings it
import numpy as np
from mathutils import Vector
from hull import Atlas, use

ATLAS = Atlas(22.0, 9.40, (0, 0, .3), 1.40, right=False)
CG = 12.6
kit = use(ATLAS, CG)
LIFT = .50                                              # the jet stands tall: its wing plane lies this far above the model's centre, so that the wheels reach the game's ground
kit.B = lambda p: Vector((p[1], p[0] - CG, p[2] + LIFT))
import j50shape as F      # noqa: E402
from shape_tools import lin      # noqa: E402
from j50shape import APEX, JOIN, LENGTH, TIP_X, TIP_Y, WING, XE, Y_IN, Y_OUT, YE, YK, YR, edge, lip, lower, roof, tip_le, tip_te, trunk, upper, wing_le, wing_te, wing_z      # noqa: E402

up1 = lambda x, y: float(upper(x, abs(y))[0])
lo1 = lambda x, y: float(lower(x, abs(y))[0])
END = XE                                                # last station on the middle line that the paint sheet needs
EYE = (4.67, 0, .985)
GROUND = -1.98 - LIFT


def zigzag(a, b, n, h):
    """Points from a to b with n teeth of height h to the left of the way."""
    a, b = np.array(a, float), np.array(b, float); d = b - a; s = np.array([-d[1], d[0]]) / np.linalg.norm(d) * h
    return [tuple(a + d * k / (2 * n) + (s if k % 2 else 0)) for k in range(2 * n + 1)]


# ================================================================= outlines of what is cut from the skin
# Canopy as in the photographs: an angular pane in a thin painted frame of even width, whose outer edge is the line where the canopy meets the deck. Two front edges
# meet in a point, a long edge runs along each side, and the rear end leans back. Each is (point in front, corner in front, distance in from the foot, rear end at a height,
# radius at the point in front, at the front corner and at the rear corner).
REAR = lambda z: 5.24 + (z - .74) * .72
RIM = (2.925, 3.50, .016, REAR, (.19, .45, .28))                                                                                     # outer edge of the frame
FRAME_WIDTH = .09                                                                                                            # from there to the glass, the same all round
# Gear doors in two parts: the long front ones shut again once the legs are down, the short ones round the legs stay open
NOSE_CUT = [(6.42, -.02), (6.42, 0), (6.50, .18), (6.42, .36)]
NOSE_FRONT = [(4.76, -.02), (4.76, 0), (4.86, .36)] + NOSE_CUT[::-1]
NOSE_REAR = NOSE_CUT + [(7.17, .36), (7.27, .2), (7.17, 0), (7.17, -.02)]
BAY_I, BAY_M, BAY_O = .42, .92, 1.42
BAY_A = zigzag((10.35, BAY_I), (10.35, BAY_O), 4, .12)          # front end, teeth forwards
BAY_B = zigzag((14.85, BAY_O), (14.85, BAY_I), 4, .12)          # rear end, teeth aft
BAY_INNER = [p for p in BAY_A if p[1] <= BAY_M + 1e-6] + [p for p in BAY_B if p[1] <= BAY_M + 1e-6]
BAY_OUTER = [p for p in BAY_A if p[1] >= BAY_M - 1e-6] + [p for p in BAY_B if p[1] >= BAY_M - 1e-6]
SIDE_IN, SIDE_OUT = (lambda x: lin(x, [9.4, 11.9], [1.80, 1.84])), (lambda x: lin(x, [9.4, 11.9], [2.19, 2.60]))
SIDE_BAY = zigzag((9.52, SIDE_IN(9.52)), (9.52, SIDE_OUT(9.52)), 2, .11) + zigzag((11.78, SIDE_OUT(11.78)), (11.78, SIDE_IN(11.78)), 2, .11)
MAIN_IN, MAIN_OUT = 1.52, 2.73
MAIN_X = 13.70
MAIN_CUT = zigzag((MAIN_X, MAIN_OUT), (MAIN_X, MAIN_IN), 4, .10)
MAIN_FRONT = zigzag((12.05, MAIN_IN), (12.05, MAIN_OUT), 4, .10) + MAIN_CUT
MAIN_REAR = MAIN_CUT[::-1] + zigzag((14.78, MAIN_OUT), (14.78, MAIN_IN), 4, .10)

# wing: hinges of the leading edge flap and of the four surfaces at the back
G = .007
Y0, YA, YB, YC_, YD = 3.02, 3.84, 4.66, 4.80, 6.45
Y1 = 7.94
hte = lambda y: wing_te(y) - lin(y, [2.95, YK, 8.1], [1.72, 1.45, 1.36])
hle = lambda y: wing_le(y) + lin(y, [3, 8], [.50, .34])

# nozzles
YN, HW = .815, .50
TAIL = 20.70                                            # tip of the spike between the nozzles
XN, ZN = XE - .02, {1: .27, -1: -.33}
XI, XB = 18.99, 18.62                                   # where the flaps' inner faces begin, and the wall inside the body
DROP = .018
flap_end = lambda y: 19.95 + .48 * (1 - abs(y - YN) / HW)

LOW_COL = [0, .10, .20, .28, .36, .42, .47, .52, .58, .66, .74, .82, .92, 1.02, 1.12, 1.22, 1.32, 1.40, 1.46, 1.51, 1.56, 1.61, 1.66, 1.72, 1.80, 1.90, 2.0, 2.08, 2.15, 2.22, 2.32, 2.45, 2.58, 2.70, 2.80, 2.88, YR]


# arrestor hook: it lies in a trough between the engines, under a faceted fairing that splits along the middle into two doors
HOOK_W = lambda x: lin(x, [15.62, 16.02, 18.50, 18.88], [.004, .155, .155, .004])      # half width of the fairing
HOOK_D = lambda x: lin(x, [15.62, 16.02, 18.45, 18.88], [.003, .115, .125, .003])      # and how far it stands out
HOOK_BAY = [(15.70, -.02), (15.70, 0), (16.04, .138), (18.48, .138), (18.78, 0), (18.78, -.02)]


def on_skin(x, z, out=0.):
    """The outermost point of the upper body at this station and height, or the top of the body where it stays lower."""
    yy = np.linspace(0, edge(x), 1500); hh = np.ravel(upper(x, yy)); k = np.flatnonzero(hh >= z)
    if not len(k):
        return (x, 0., float(hh[0]) + out)
    return (x, float(yy[k[-1]]) + out, z)


def corners(shape):
    """Point in front, front corner and rear corner of the frame, on the skin."""
    tip, front, inset, rear, _ = shape; at = lambda x, y: np.array([x, y, float(upper(x, y)[0])]); side = lambda x: F.FOOT_LINE(x) - inset
    x = 5.2
    for _ in range(20):
        x = rear(at(x, side(x))[2])
    return at(tip, 0), at(front, side(front)), at(x, side(x))


SILL = [(float(x), float(z)) for x, _, z in corners(RIM)]                                                                # the frame's lower edge, for the cockpit's walls


def rear_edge(d=0., n=16):
    """Rear end of the canopy, from the frame's lower corner up to the middle, moved aft by d."""
    top = max((z for z in np.linspace(.8, 1.5, 281) if float(upper(REAR(z) + d, 0)[0]) >= z), default=1.); low = SILL[2][1]
    return [on_skin(REAR(z) + d, z) for z in low + (top - low) * np.sin(np.linspace(0, math.pi / 2, n))]


def NICHE():
    """Rows from the canopy's rear end back under the spine, for the space the seat stands in."""
    def row(d, k):
        r = [(x, max(0, y - k), z - k * .8) for x, y, z in rear_edge(d)]; r[-1] = (r[-1][0], 0., r[-1][2]); return r
    return [row(0, .012), row(.10, .03), row(.40, .04)]


def cuts(shape):
    """The upright planes that bound the frame on one side, as point and inward normal, and its rounded corners as (corner, axis' point, radius, normals)."""
    A, C, D = corners(shape); rear = shape[3]; out = []; unit = lambda v: v / np.linalg.norm(v)
    for p, q in ((A, C), (C, D)):
        out.append((p, unit(np.array([q[1] - p[1], p[0] - q[0], 0]))))
    out.append((np.array([rear(1.), 0, 1.]), unit(np.array([-1, 0, rear(1.) - rear(0.)])))); n = [q for _, q in out]
    mirrored = n[0] * (1, -1, 1); rounds = []
    for p, r, u, v in ((A, shape[4][0], mirrored, n[0]), (C, shape[4][1], n[0], n[1]), (D, shape[4][2], n[1], n[2])):
        axis = p + r * (u + v) / (1 + u @ v); rounds.append((p, axis, r, [unit(u + (v - u) * t) for t in np.linspace(0, 1, 7)[1:-1]]))
    return out, rounds


def chain(edges):
    """The corners along a line of loose edges, from the middle in front to the middle at the back."""
    path = [min((v for e in edges for v in e.verts if abs(v.co.y) < 1e-4), key=lambda v: v.co.x)]; left = set(edges)
    while True:
        e = next((e for e in left if path[-1] in e.verts), None)
        if e is None:
            break
        left.discard(e); path.append(e.other_vert(path[-1]))
    assert not left and abs(path[-1].co.y) < 1e-4, 'the edge of the canopy is not one line'
    return np.array([v.co for v in path])


def even(path, step=.01, soft=3):
    """The closed line round both sides, in even steps and with its small kinks smoothed out."""
    loop = np.r_[path, path[-2:0:-1] * (1, -1, 1), path[:1]]; far = np.r_[0, np.cumsum(np.linalg.norm(np.diff(loop, axis=0), axis=1))]
    q = np.linspace(0, far[-1], int(far[-1] / step), endpoint=False); p = np.stack([np.interp(q, far, loop[:, i]) for i in range(3)], 1)
    k = np.arange(-4 * soft, 4 * soft + 1); w = np.exp(-(k / soft) ** 2 / 2)
    return sum(np.roll(p, i, 0) * g for i, g in zip(k, w)) / w.sum()


def border(fs):
    """Outer edges of a patch, without those along the middle of the jet."""
    own = set(fs); return [e for e in {e for f in fs for e in f.edges} if sum(f in own for f in e.link_faces) == 1 and max(abs(v.co.y) for v in e.verts) > 1e-4]


def inset(fs, width):
    """Cut the faces of a patch along the line that runs at an even distance from the patch's outer edge, measured on the skin itself and not from above.
    Returns the faces inside that line, and the line from the middle in front to the middle at the back."""
    A = even(chain(border(fs))); D = np.roll(A, -1, 0) - A; L = (D * D).sum(1)

    def depth(p):
        p = np.array(p); t = np.clip(((p - A) * D).sum(1) / L, 0, 1); return float(np.sqrt((((A + D * t[:, None]) - p) ** 2).sum(1).min())) - width
    at = {v: depth(v.co) for v in {v for f in fs for v in f.verts}}; line = set()
    for v, d in at.items():
        if abs(d) < 1e-3:
            at[v] = 0.; line.add(v)
    for e in list({e for f in fs for e in f.edges}):
        v, w = e.verts
        if at[v] * at[w] < 0:
            lo, hi, sign = 0., 1., at[v] > 0
            for _ in range(24):
                mid = (lo + hi) / 2
                if (depth(v.co.lerp(w.co, mid)) > 0) == sign:
                    lo = mid
                else:
                    hi = mid
            n = bmesh.utils.edge_split(e, v, lo)[1]; at[n] = 0.; line.add(n)
    todo = list(fs); inside = []
    while todo:
        f = todo.pop(); on = [v for v in f.verts if v in line]; signs = {at[v] > 0 for v in f.verts if v not in line}
        if len(signs) == 2 and len(on) == 2:
            g = bmesh.utils.face_split(f, on[0], on[1])[0]; todo += [f, g]
        elif signs == {True}:
            inside.append(f)
    return inside, chain(border(inside))


def CORD(x0=3.55, n=13, down=.013):
    """A zigzag cord on the inside of the glass, beside the top, as in the photograph of the opened canopy. From x0 aft."""
    xs = np.linspace(x0, 5.20, n); ys = [.17 + (.07 if i % 2 else 0) for i in range(n)]
    pts = [(a + (c - a) * t, b + (d - b) * t) for a, b, c, d in zip(xs, ys, xs[1:], ys[1:]) for t in (0, .33, .67)] + [(xs[-1], ys[-1])]
    return [(x, y, float(upper(x, y)[0]) - down) for x, y in pts]


def field(x):
    """Negative inside the body, for the cockpit script."""
    return lambda y, z: np.where(np.abs(y) > edge(x), 1., np.maximum(z - np.ravel(upper(x, np.abs(y))), np.ravel(lower(x, np.abs(y))) - z))


def main():
    import parts as P
    from parts import (Decals, Mesh, Panel, RIG, Wound, add_skin, blob, box, build, burner, crew, flip, foil_panel, grid, hinge_open, lathe,
                       left_right, loft, ls, merged, node, orient, pair, piston, seg, side_mesh, swing, track_leg, tube, wheel)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    node('J50'); node('Airframe', 'J50'); node('gear', 'Airframe')

    # ---------------------------------------------------------------- hull skins: rows run aft, points from the middle outwards above and inwards below
    fore = [.004, .015, .04, .08, .15, .25, .4, .6, .8, 1.0, 1.25, 1.5, 1.75, 2.0, 2.25, 2.5, 2.75, 3.0, 3.2, 3.36]
    xu = [x for x in fore if x < 2.8] + seg((2.8, 2.9, 2), (2.9, F.TIP, 4), (F.TIP, 3.08, 8), (3.08, 3.5, 14), (3.5, 5.24, 20), (5.24, 6.4, 13), (6.4, 8.8, 15))
    xl = [JOIN, 9.04, WING, 9.24, 9.36, 9.48, 9.6, wing_le(YR) + 1e-4] + seg((9.95, 17.6, 40), (17.75, XE, 8)); xu += xl
    xr = fore + seg((3.5, 7.2, 18), (7.35, JOIN, 11))
    cu = np.r_[np.linspace(0, .50, 46), np.linspace(.525, 1, 20)]

    foot = np.r_[np.sin(np.linspace(0, math.pi / 2, 40)), 1 + np.linspace(0, 1, 27)[1:] ** 1.5]         # 0 in the middle, 1 at the foot of the canopy and the spine, 2 at the edge

    def row_up(x):
        # beside the canopy and the spine one column runs along their foot, or the crease there would be ragged
        e = edge(x); w = max(F.FOOT(x), lin(x, [2.55, 2.95], [.2 * e, .02])); k = np.clip(min((x - 2.55) / .3, (9.1 - x) / .5), 0, 1); k = k * k * (3 - 2 * k)
        y = cu * e * (1 - k) + np.where(foot < 1, foot * w, w + (foot - 1) * (e - w)) * k; return [(x, float(a), float(b)) for a, b in zip(y, upper(x, y))]

    def row_low(x, box_):
        e = edge(x)
        y = np.array(LOW_COL) / YR * e if x < WING else np.array([c if c < 2.0 else 2.0 + (c - 2.0) * (e - 2.0) / (YR - 2.0) for c in LOW_COL])
        return [(x, float(a), float(b)) for a, b in zip(y, lower(x, y, box_))][::-1]
    skin, belly = Wound(), Wound()
    skin.sheet([row_up(x) for x in xu], 'top')
    sides = lambda c: 'side' if c[0] > 7.4 and c[1] > F.CORNER(c[0]) + .08 and c[2] < -.16 and c[1] < F.SHOULDER(c[0]) else 'bot'
    # the nose's underside reaches back over the intakes; from the join on, the sheet follows the trunk
    belly.sheet([row_low(x, False) for x in xr], 'bot')
    cols = [c * (edge(JOIN) / YR) for c in LOW_COL]
    first = lower(JOIN, np.array(cols)); belly.sheet([row_low(x, True) for x in [JOIN + 1e-4] + xl[1:]], sides)
    # trunk between the raked lip and the join
    cy = [y for y, z in zip(cols, first) if z < float(roof(JOIN, y)[0]) - .012]; cy.append(cols[len(cy)])
    cz = [float(v) for v in lower(JOIN, np.array(cy))]; NC = len(cy)
    ceil = lambda x, y: float(roof(x, y)[0])
    meet = lambda x, y, z, j: z if x > JOIN - 1e-6 else ceil(x, y) + .004 if j == NC - 1 else min(z, ceil(x, y) + .004)          # the plate ends in the roof
    plate = []
    for t in ls(0, 1, 7):
        r = []
        for j, (y, z) in enumerate(zip(cy, cz)):
            x = lip(y) + (JOIN - lip(y)) * t; r.append((x, y, meet(x, y, z, j)))
        plate.append(r[::-1])
    belly.sheet(plate, sides)

    hull = Mesh()
    near = lambda c: 2.7 < c.x < 6.4 and c.y < 1.0 and c.z > .4; planes, rounds = cuts(RIM)
    sharp = [(p, n, None) for p, n in planes]; soft = [(axis - r * n, n, (p, 1.8 * r + .08)) for p, axis, r, ns in rounds for n in ns]
    planes = [(p, n) for p, n, _ in sharp + soft]
    for p, n, at in sharp + soft:                                                                                         # a rounded corner is cut only close to it
        fs = [f for f in skin.bm.faces if near(f.calc_center_median()) and (at is None or np.linalg.norm(np.array(f.calc_center_median()) - at[0]) < at[1]
              and all(np.dot(np.array(f.calc_center_median()) - q, k) > 0 for q, k, _ in sharp))]
        bmesh.ops.bisect_plane(skin.bm, geom=list({*fs, *(e for f in fs for e in f.edges), *(v for f in fs for v in f.verts)}), dist=1e-5, plane_co=tuple(p), plane_no=tuple(n))
    canopy = lambda: [f for f in skin.bm.faces if near(f.calc_center_median()) and all(np.dot(np.array(f.calc_center_median()) - p, n) > 0 for p, n in planes)]
    panes = []; inside, edge_of_glass = inset(canopy(), FRAME_WIDTH)
    for pick in (lambda: inside, canopy):                                                                                 # the glass first, then the frame round it
        fs = pick(); skin.bm.normal_update(); panes.append(Panel(*skin._take(fs))); bmesh.ops.delete(skin.bm, geom=fs, context='FACES')
    glass, frame = panes
    down = lambda c, n: n.z < -.05
    nose_front, nose_rear = (belly.cut(q, 'xy', lambda c, n: n.z < -.05 and c.x < 7.35) for q in (NOSE_FRONT, NOSE_REAR))
    bay_in, bay_out = belly.cut(BAY_INNER, 'xy', down), belly.cut(BAY_OUTER, 'xy', down)
    side_bay, main_front, main_rear = (belly.cut(q, 'xy', down) for q in (SIDE_BAY, MAIN_FRONT, MAIN_REAR))
    trough = belly.cut(HOOK_BAY, 'xy', down)
    hull.extend(skin.rest()); hull.extend(belly.rest())
    hull.extend(trough.cavity(lambda p: (p[0], p[1], lo1(p[0], 0) + .15), 'Bay'))
    NR = lambda x: lin(x, [4.7, 5.75, 5.95, 7.3], [-.02, -.02, -.16, -.16])
    hull.extend(merged(nose_front, nose_rear).cavity(lambda p: (p[0], p[1], NR(p[0])), 'Bay'))
    BAY_TOP = -.60
    hull.extend(merged(bay_in, bay_out).cavity(lambda p: (p[0], p[1], BAY_TOP), 'Bay'))
    MR = lambda x, y: min(.46, up1(x, y) - .035)
    hull.extend(merged(main_front, main_rear).cavity(lambda p: (p[0], p[1], MR(p[0], p[1])), 'Bay'))
    hull.extend(side_bay.cavity(lambda p: (p[0], p[1] - .20, p[2] + .24), 'Bay'))
    det = Mesh()
    for x in ls(5.15, 7.05, 9):
        box(det, (x, .17, NR(x) - .012), (.03, .33, .022), 'Bay')
    for x in ls(10.6, 14.7, 14):                               # frames, pipes and the arms that push the missiles out
        box(det, (x, .92, BAY_TOP - .014), (.04, .98, .028), 'Bay')
    for y in (BAY_I + .03, BAY_O - .03):
        for d in (.05, .09):
            tube(det, [(10.5, y, BAY_TOP - d), (14.7, y, BAY_TOP - d)], [.011, .011], 'Chrome', 6)
    for x in (11.7, 13.5):
        for y in (.68, 1.16):
            box(det, (x, y, BAY_TOP - .055), (.50, .075, .07), 'MetalDark', .012); box(det, (x, y, BAY_TOP - .10), (.16, .12, .03), 'Metal', .008)
    for x in ls(12.25, 14.6, 9):
        rows = [[(x + d, y, MR(x, y) - h) for y in ls(1.56, 2.70, 7)] for d, h in ((-.018, 0), (-.018, .025), (.018, .025), (.018, 0))]
        v, f = grid(rows); det.add(v, orient(v, f, lambda c: np.array([(c[0] - x) * 200, 0, -.5])), 'Bay')
    for z in (.10, .16):
        tube(det, [(12.2, 1.55, z), (14.6, 1.55, z)], [.012, .012], 'Chrome', 6)
    ym = (SIDE_IN(10.6) + SIDE_OUT(10.6)) / 2 - .17; tube(det, [(9.75, ym - .02, lo1(9.75, ym + .17) + .19), (11.6, ym + .12, lo1(11.6, ym + .30) + .19)], [.028, .028], 'MetalDark', 8)
    hull.extend(det)

    # intakes: thickness of the lip, duct, the wedge between them
    ring_ = np.array(list(zip(cy, cz))); d_ = np.gradient(ring_, axis=0); nrm = np.c_[-d_[:, 1], d_[:, 0]]; nrm /= np.linalg.norm(nrm, axis=1)[:, None]
    thin = np.r_[np.ones(NC - 2), .5, .1][:, None]; inner = lambda d: ring_ + nrm * d * thin
    row = lambda x, pts: [(x(y), q[0], meet(x(y), *q, j)) for j, (y, q) in enumerate(zip(cy, pts))]
    lips = [row(lip, ring_), row(lambda y: lip(y) - .006, inner(.014)), row(lambda y: lip(y) + .012, inner(.034))]
    v, f = grid(lips); hull.add(v, orient(v, f, lambda c: np.array([-1, 0, 0])), 'SkinEdge')
    squeeze = lambda q, a, b, c: (.95 + (q[0] - .95) * (a if q[0] > .95 else 1), -.72 + (q[1] + .72) * b + c)
    duct = [lips[-1], *[row(lambda y: lip(y) + .012 + (JOIN - lip(y)) * t, inner(.034 + .011 * t)) for t in (.33, .67, 1)], [(9.35, *squeeze(q, .84, .92, .02)) for q in inner(.05)], [(9.8, *squeeze(q, .62, .80, .07)) for q in inner(.05)], [(10.22, *squeeze(q, .52, .62, .14)) for q in inner(.05)]]
    v, f = grid(duct); hull.add(v, orient(v, f, lambda c: np.array([0, .9 - c[1], -.55 - c[2]])), 'DuctDark')
    v, f = grid([[(x, y, ceil(x, y) - .003) for y in ls(0, 2.1, 30)] for x in ls(JOIN - .005, 10.24, 9)]); hull.add(v, orient(v, f, lambda c: np.array([0, 0, -1])), 'DuctDark')
    v, f = grid([duct[-1], [(10.22, y, ceil(10.22, y)) for _, y, _z in duct[-1]]]); hull.add(v, orient(v, f, lambda c: np.array([-1, 0, 0])), 'Hot')
    rows = []
    for x in seg((7.30, 7.70, 7), (7.70, 10.2, 12)):
        w = lin(x, [7.30, 7.45, 7.7, 8.95, 10.2], [.004, .07, .15, .27, .30]); b = lin(x, [7.30, 7.70], [ceil(7.30, 0) - .002, float(trunk(7.7, 0)[0]) + .035]) if x < 7.70 else float(trunk(x, 0)[0]) + .035
        rows.append([(x, 0, b), (x, w * .6, b), (x, w, b + min(.05, (ceil(x, 0) - b) * .3)), (x, w * 1.12, (b + ceil(x, w)) / 2), (x, w * 1.5 + .004, ceil(x, w * 1.5 + .004) + .004)])
    v, f = grid(rows); hull.add(v, orient(v, f, lambda c: np.array([-.3, 1, -.3])), 'Skin2')

    # ---------------------------------------------------------------- behind the body: tail cone, outer points, and the walls of the gaps for the nozzles
    # The middle between the engines runs on without a joint, thins out like a wedge and ends in a point as wide as a nozzle flap's
    TAIL_W, TAIL_H = F.line((XE, Y_IN), (19.6, .275), (20.12, .255)), F.line((XE, 1), (19.4, .90), (19.9, .71), (20.3, .44), (TAIL, .03))
    centre, rims = Mesh(), []
    for body, columns, d in ((up1, row_up(XE), 1), (lo1, row_low(XE, True), -1)):
        ys = sorted({q[1] for q in columns if q[1] < Y_IN - .004} | {Y_IN}); rows = []                # the body's own columns, so that the skins join
        for x in seg((XE, 20.12, 12), (20.12, TAIL, 8)):
            w = TAIL_W(x) if x < 20.12 else lin(x, [20.12, TAIL], [.255, .004]); c = min(1, (x - XE) / 1.05) ** 1.5
            rows.append([(x, w * y / Y_IN, body(XE, y) * TAIL_H(x) * (1 - .93 * c * (y / Y_IN) ** 5)) for y in ys])
        v, f = grid(rows); add_skin(centre, v, orient(v, f, lambda c: np.array([0, 0, d])), lambda c: 'top' if d > 0 else 'bot'); rims.append([q[-1] for q in rows])
        if d < 0:
            tip = [rims[0][-1], *rows[-1][::-1]]
    v, f = grid(rims); centre.add(v, orient(v, f, lambda c: np.array([0, 1, 0])), 'SkinEdge')
    centre.add(tip, orient(tip, [tuple(range(len(tip)))], lambda c: np.array([1, 0, 0])), 'SkinEdge')
    hull.extend(centre)
    spikes = []
    for x in seg((XE, 19.55, 5), (19.55, 20.6, 8), (20.6, 20.97, 4)):
        yi, e = lin(x, [XE, 19.7, 20.98], [Y_OUT, 1.39, 1.655]), edge(x) if x > wing_te(YR) else YR; k = max(0, (x - XE) / 1.99)
        ys = [yi + (e - yi) * t for t in ls(0, 1, 17)]
        zu = [up1(XE, y) if k == 0 else max(up1(XE, y + .10 * k) * (1 - k) ** .85, wing_z(x, max(y, YR), 1) if x < wing_te(YR) else 0) for y in ys]
        zl = [lo1(XE, y) if k == 0 else min(lo1(XE, y + .10 * k) * (1 - k) ** 1.1, wing_z(x, max(y, YR), -1) if x < wing_te(YR) else 0) for y in ys]
        if x > wing_te(YR):
            f_ = [1 - t ** 3 for t in ls(0, 1, 17)]; zu, zl = [a * b for a, b in zip(zu, f_)], [a * b for a, b in zip(zl, f_)]
        else:
            zu[-1], zl[-1] = wing_z(x, YR, 1), wing_z(x, YR, -1)
        spikes.append([(x, y, z) for y, z in zip(ys, zu)] + [(x, y, z) for y, z in list(zip(ys, zl))[::-1]])
    n = 17
    for rows, d, mode in (([r[:n] for r in spikes], (0, 0, 1), 'top'), ([r[n:] for r in spikes], (0, 0, -1), 'bot')):
        v, f = grid(rows); f = orient(v, f, lambda c: np.array(d, float)); add_skin(hull, v, f, lambda c: mode)
    v, f = grid([[r[0] for r in spikes], [r[-1] for r in spikes]]); hull.add(v, orient(v, f, lambda c: np.array([0, -1, 0])), 'SkinEdge')
    v, f = grid([[r[n - 1] for r in spikes if r[0][0] >= wing_te(YR) - .01], [r[n] for r in spikes if r[0][0] >= wing_te(YR) - .01]]); hull.add(v, orient(v, f, lambda c: np.array([1, 1, 0])), 'SkinEdge')
    l = spikes[-1]; hull.add(l, orient(l, [tuple(range(len(l)))], lambda c: np.array([1, 0, 0])), 'SkinEdge')
    for y, d in ((Y_IN, 1), (Y_OUT, -1)):
        q = [[(x, y, up1(x, y) - .012) for x in ls(XB, XE, 4)], [(x, y, lo1(x, y) + .012) for x in ls(XB, XE, 4)]]; v, f = grid(q); hull.add(v, orient(v, f, lambda c: np.array([0, d, 0])), 'MetalDark')
    ys = ls(Y_IN, Y_OUT, 13)
    for a, b in ((lambda y: up1(XB, y), .40), (-.46, lambda y: lo1(XB, y))):                         # wall across the body with a window for the duct
        h = lambda q, y: q(y) if callable(q) else q
        v, f = grid([[(XB, y, h(a, y)) for y in ys], [(XB, y, h(b, y)) for y in ys]]); hull.add(v, orient(v, f, lambda c: np.array([1, 0, 0])), 'Hot')
    for y0, y1 in ((Y_IN, YN - HW + .01), (YN + HW - .01, Y_OUT)):
        q = [(XB, y0, .40), (XB, y1, .40), (XB, y1, -.46), (XB, y0, -.46)]; hull.add(q, orient(q, [(0, 1, 2, 3)], lambda c: np.array([1, 0, 0])), 'Hot')
    for sd in (1, -1):                                                              # inner side of the skin over the flaps, seen from behind
        z = up1 if sd > 0 else lo1
        v, f = grid([[(x, y, z(x, y) - sd * .010) for y in ys] for x in ls(XB, XE, 4)]); hull.add(v, orient(v, f, lambda c: np.array([0, 0, -sd])), 'MetalDark')
        v, f = grid([[(XE, y, z(XE, y)) for y in ys], [(XE, y, z(XE, y) - sd * .010) for y in ys]]); hull.add(v, orient(v, f, lambda c: np.array([1, 0, 0])), 'SkinEdge')
    build('Hull', pair(hull), 'Airframe', 40)

    # ---------------------------------------------------------------- doors
    near = lambda pan, x, y: min(pan.v, key=lambda p: math.dist(p[:2], (x, y)))[2]
    for sd in (1, -1):
        T, s = left_right(sd)

        def door(name, pan, a, b, group, deg, want, th=.020, extras=None):
            p, q = ((x, y, near(pan, x, y)) for x, y in (a, b)); leaf = pan.slab(th, 'Bay', skip_center=False); k = len(pan.rim(False)); leaf.m[-k:] = ['SkinEdge'] * k
            for cut, part, sign in ((MAIN_X, main_front, -1), (MAIN_X, main_rear, 1), (6.42, nose_front, -1), (6.42, nose_rear, 1)):      # and between the two parts of a gear door
                if pan is part:
                    leaf.v = [(x + sign * .004, y, z) if abs(x - cut) < .11 and -.3 < x - cut else (x, y, z) for x, y, z in leaf.v]
            leaf.v = [(x, y + math.copysign(.004, b[1] - y), z) if pan in (bay_in, bay_out) and abs(y - BAY_M) < .002 else (x, y, z) for x, y, z in leaf.v]      # a gap between the two leaves
            hinge_open(name, flip(p, s), tuple(np.array(flip(q, s)) - np.array(flip(p, s))), side_mesh(leaf, s), group, deg, want, extras)
        door(f'GearDoor_Nose_{T}', nose_front, (4.86, .36), (6.42, .36), 'gear', 92, (0, s, -.5), extras=dict(recloses=3.5))
        door(f'GearDoor_NoseSide_{T}', nose_rear, (6.42, .36), (7.17, .36), 'gear', 92, (0, s, -.5))
        door(f'GearDoor_MainFront_{T}', main_front, (12.05, MAIN_OUT), (MAIN_X, MAIN_OUT), 'gear', 74, (0, s, -.4), .016, dict(recloses=3.5))
        door(f'GearDoor_Main_{T}', main_rear, (MAIN_X, MAIN_OUT), (14.78, MAIN_OUT), 'gear', 74, (0, s, -.4), .016)
        door(f'WeaponDoor_Inner_{T}', bay_in, (10.35, BAY_I), (14.85, BAY_I), 'Airframe', 96, (0, -s, -.5))
        door(f'WeaponDoor_Outer_{T}', bay_out, (10.35, BAY_O), (14.85, BAY_O), 'Airframe', 100, (0, s, -.5))
        door(f'WeaponDoor_Side_{T}', side_bay, (9.52, SIDE_OUT(9.52)), (11.78, SIDE_OUT(11.78)), 'Airframe', 78, (0, s, -.3), .016)

    # ---------------------------------------------------------------- arrestor hook and the two halves of its fairing
    for sd in (1, -1):
        T, s = left_right(sd); leaf = Mesh(); xs = seg((15.62, 16.02, 3), (16.02, 18.45, 12), (18.45, 18.88, 3))
        shell = lambda k: [[(x, max(.003, HOOK_W(x) * a - k * .3), lo1(x, HOOK_W(x) * a) if a == 1 else lo1(x, 0) - max(.002, HOOK_D(x) - k)) for a in (0, .30, .62, 1)] for x in xs]
        out, in_ = shell(0), shell(.014)
        v, f = grid(out); add_skin(leaf, v, orient(v, f, lambda c: np.array([0, .4, -1])), lambda c: 'bot')
        v, f = grid(in_); leaf.add(v, orient(v, f, lambda c: np.array([0, -.4, 1])), 'Bay')
        v, f = grid([[r[0] for r in out], [r[0] for r in in_]]); leaf.add(v, orient(v, f, lambda c: np.array([0, -1, 0])), 'SkinEdge')
        v, f = grid([[r[3] for r in out], [r[3] for r in in_]]); leaf.add(v, orient(v, f, lambda c: np.array([0, 1, .3])), 'SkinEdge')
        a, b = ((x, HOOK_W(x), lo1(x, HOOK_W(x))) for x in (16.02, 18.45))
        hinge_open(f'HookDoor_{T}', flip(a, s), tuple(np.array(flip(b, s)) - np.array(flip(a, s))), side_mesh(leaf, s), 'Airframe', 72, (0, s, -.5))
    HP, HE = np.array([16.16, 0, lo1(16.16, 0) + .03]), np.array([18.42, 0, lo1(18.42, 0) + .045])      # its hinge and the end of the bar, folded
    u = (HE - HP) / np.linalg.norm(HE - HP); n_ = np.array([u[2], 0, -u[0]]); at_ = lambda a, b=0, y=0: tuple(HP + (HE - HP) * a + n_ * b + np.array([0, y, 0]))
    hk = Mesh(); tube(hk, [at_(0, 0, -.115), at_(0, 0, .115)], [.034, .034], 'Metal', 14)
    for y in (-.075, .075):                                                          # fork that keeps it from swinging sideways
        tube(hk, [at_(0, 0, y), at_(.16, 0, y * .25)], [.030, .026], 'MetalDark', 10)
    tube(hk, [at_(.13), at_(.17), at_(1)], [.030, .040, .034], 'MetalDark', 14)
    for t in (.62, .72, .82):
        tube(hk, [at_(t), at_(t + .05)], [.0425 - t * .004] * 2, 'GearWhite', 14)
    tube(hk, [at_(.94), at_(1.0), at_(1.035, .02), at_(1.05, .06), at_(1.035, .095), at_(1.0, .105)], [.040, .050, .050, .045, .036, .018], 'Metal', 12)      # the claw, open to the front
    box(hk, at_(.985, -.01), (.16, .10, .055), 'Metal', .012)
    low = lambda a: min(HP[2] + (x - HP[0]) * -math.sin(a) + (z - HP[2]) * math.cos(a) for x, _, z in hk.v)
    hinge_open('TailHook', tuple(HP), (0, -1, 0), hk, 'Airframe', next(d / 4 for d in range(400) if low(math.radians(d / 4)) < GROUND + .06), (0, 0, -1))

    # ---------------------------------------------------------------- wings
    tb = ('top', 'bot'); WP = lambda y, x, sd: (x, y, wing_z(x, y, sd))
    wing = Mesh()
    whole_te = dict(uv=tb, le=True)
    wing.extend(foil_panel(WP, [YR, Y0 - G], wing_le, wing_te, 30, ends=(False, True), **whole_te))
    H = lambda y: hle(y) + G
    wing.extend(foil_panel(WP, ls(Y0 - G, YB + G, 12), H, lambda y: hte(y) - G, 20, tb, ends=(True, False)))
    wing.extend(foil_panel(WP, [YB + G, YK - .001, YC_ - G], H, wing_te, 26, tb))
    wing.extend(foil_panel(WP, ls(YC_ - G, Y1 + G, 18), H, lambda y: hte(y) - G, 18, tb, ends=(False, True)))
    wing.extend(foil_panel(WP, ls(Y1 + G, YE, 5), wing_le, wing_te, 20, **whole_te))
    te_, tip = 'trailing edge down', foil_panel(WP, [8.315, 8.45, 8.62, 8.8, 9.0, 9.16, 9.24, TIP_Y], tip_le, tip_te, 18, **whole_te)

    def pod(m, a, b):
        """Part of the fairing round the tip's hinge, between two distances out."""
        c, r = np.array([TIP_X + .05, 8.30, -.045]), (.62, .43, .17); rows = []
        for y in ls(a, b, 9):
            k = math.sqrt(max(0, 1 - ((y - c[1]) / r[1]) ** 2)); rows.append([(c[0] - r[0] * k * math.cos(t), y, c[2] - r[2] * k * math.sin(t)) for t in ls(-.35, math.pi + .35, 25)])
        v, f = grid(rows); add_skin(m, v, orient(v, f, lambda q: q - c), lambda q: 'bot')
        for row, d in ((rows[0], -1), (rows[-1], 1)):
            if max(p[0] for p in row) - min(p[0] for p in row) > .2:
                m.add(row, orient(row, [tuple(range(len(row)))], lambda q: np.array([0, d, 0])), 'SkinEdge')
    pod(wing, 7.88, YE); pod(tip, 8.315, 8.72)
    box(wing, (wing_le(8.12) + .30, 8.12, wing_z(wing_le(8.12) + .30, 8.12, 1) + .004), (.16, .07, .022), 'NavL', .008)
    box(tip, (18.55, 8.95, .0), (.07, .05, .022), 'LandingLight', .006)

    # engines: burner far inside and a duct that turns from round to square
    eng = Mesh(); ER, EX_, ZE = .44, 17.35, -.03
    burner(eng, EX_, YN, ZE, ER, 1.0)
    n_ = 40

    def mouth(x, t, hw=HW, hz=.40):
        out = []
        for i in range(n_):
            a = 2 * math.pi * i / n_; c, q = math.cos(a), math.sin(a); k = max(abs(c), abs(q))
            out.append((x, YN + ER * c + (hw * c / k - ER * c) * t, ZE + ER * q + (hz * q / k - ER * q) * t))
        return out
    v, f = grid([mouth(EX_, 0), mouth(17.65, .3), mouth(18.05, .8), mouth(18.4, 1), mouth(XI, 1)], close=True)
    eng.add(v, orient(v, f, lambda c: np.array([0, YN - c[1], ZE - c[2]])), 'Hot')
    for y, d in ((YN - HW - .006, 1), (YN + HW + .006, -1)):                       # side plates between the flaps
        q = [(XB, y, -.50), (XE, y, -.46), (19.55, y, -.30), (19.95, y, -.02), (19.55, y, .30), (XE, y, .44), (XB, y, .46)]
        eng.add(q, orient(q, [tuple(range(7))], lambda c: np.array([0, d, 0])), 'NozzleInner'); q = [(x, y - d * .004, z) for x, y, z in q]; eng.add(q, orient(q, [tuple(range(7))], lambda c: np.array([0, -d, 0])), 'Hot')

    def noz(sd):
        """Flap that turns the exhaust: sd +1 upper, -1 lower. Ahead of its hinge it runs on under the skin as an arc about the hinge, so that no gap opens."""
        m = Mesh(); ys = ls(YN - HW, YN + HW, 17); zn = ZN[sd]
        root = [(up1 if sd > 0 else lo1)(XE, y) - sd * DROP for y in ys]; tipz = .23 if sd > 0 else -.30
        arc = [[(XN - abs(r - zn) * math.sin(math.radians(a)), y, zn + (r - zn) * math.cos(math.radians(a))) for y, r in zip(ys, root)] for a in ls(42, 0, 10)]
        v, f = grid(arc); m.add(v, orient(v, f, lambda c: np.array([-.3, 0, sd])), 'MetalDark')
        outer = lambda y, r, t, h=0.: (XN + (flap_end(y) - XN) * t, y, r + (tipz - r) * t ** 1.35 + sd * h)
        rows = [[outer(y, r, t) for y, r in zip(ys, root)] for t in ls(0, 1, 12)]
        v, f = grid(rows); m.add(v, orient(v, f, lambda c: np.array([0, 0, sd])), 'NozzleOuter')
        for a, b in ((.06, .30), (.33, .56), (.59, .82)):                         # overlapping rows of plates with toothed edges
            us = ls(-.96, .96, 25); tooth = lambda u: .10 * abs(((u + 1) * 2) % 1 - .5)
            sheet = [[outer(YN + HW * u, float(np.interp(YN + HW * u, ys, root)), a + tooth(u) + (b - a) * k, .009) for u in us] for k in ls(0, 1, 4)]
            v, f = grid(sheet); m.add(v, orient(v, f, lambda c: np.array([0, 0, sd])), 'NozzleOuter')
            for e_, d in ((sheet[0], -1), (sheet[-1], 1)):
                low = [(x, y, z - sd * .010) for x, y, z in e_]; v, f = grid([e_, low]); m.add(v, orient(v, f, lambda c: np.array([d, 0, 0])), 'NozzleInner')
        ir = [[(XI + (flap_end(y) - XI) * t, y, sd * lin(t, [0, .35, 1], [.385, .285, .20]) - .035) for y in ys] for t in ls(0, 1, 12)]
        v, f = grid(ir); m.add(v, orient(v, f, lambda c: np.array([0, 0, -sd])), 'NozzleInner')
        full = arc[:-1] + rows; ir = [ir[0]] * (len(full) - len(ir)) + ir
        for A, C, d in ((full[-1], ir[-1], (1, 0, 0)), (full[0], ir[0], (-1, 0, 0)), ([r[0] for r in full], [r[0] for r in ir], (0, -1, 0)), ([r[-1] for r in full], [r[-1] for r in ir], (0, 1, 0))):
            v, f = grid([A, C]); m.add(v, orient(v, f, lambda c, d=d: np.array(d, float)), 'NozzleInner')
        for y in ls(YN - HW + .12, YN + HW - .12, 5):
            box(m, (19.55, y, sd * .245 - .035), (.55, .012, .018), 'Hot')
        return m

    for sd in (1, -1):
        T, s = left_right(sd)
        w = Mesh().extend(side_mesh(wing, s)); w.m = [('NavG' if s < 0 else 'NavR') if q == 'NavL' else q for q in w.m]
        build(f'Wing_{T}', w, 'Airframe', 40)

        def control(name, a, b, mesh, lim, note, up=(0, 0, 1)):
            a, b = flip(a, s), flip(b, s); d = np.array(b, float) - np.array(a, float); d = d if d[1] < 0 else -d      # + rotation = trailing edge down
            node(name + '_hinge', 'Airframe', a, tuple(d), up); build(name, side_mesh(mesh, s), name + '_hinge', 40)
            RIG[name] = dict(axis='local X', min_deg=-lim, max_deg=lim, positive=note)
        at = lambda x, y: (x, y, (wing_z(x, y, 1) + wing_z(x, y, -1)) / 2)
        strip = lambda a, b, k: foil_panel(WP, ls(a, b, k), lambda y: hte(y) + G, wing_te, 10, tb, bulge=True)
        for name, a, b, k in (('Elevon_Inner', Y0, YA, 5), ('Elevon_Outer', YA, YB, 5), ('Aileron_Inner', YC_, YD, 8), ('Aileron_Outer', YD, Y1, 8)):
            control(f'{name}_{T}', at(hte(a), a), at(hte(b), b), strip(a + G, b - G, k), 25, te_)
        control(f'LEFlap_{T}', at(hle(Y0), Y0), at(hle(Y1), Y1), foil_panel(WP, ls(Y0 + G, Y1 - G, 22), wing_le, hle, 10, tb, le=True), 30, 'leading edge UP (use negative to droop)')
        control(f'WingTip_{T}', (TIP_X, 8.30, 0), (TIP_X, 9.0, 0), tip, 30, te_)
        m = Mesh(); tube(m, [(TIP_X, 8.1, -.02), (TIP_X, 8.5, -.02)], [.035, .035], 'MetalDark', 10); build(f'StabShaft_{T}', side_mesh(m, s), 'Airframe')
        build(f'Engine_{T}', side_mesh(eng, s), 'Airframe', 40)
        for nm, k in (('Upper', 1), ('Lower', -1)):
            node(f'Nozzle_{nm}_{T}_hinge', 'Airframe', flip((XN, YN, ZN[k]), s), (0, -1, 0)); build(f'Nozzle_{nm}_{T}', side_mesh(noz(k), s), f'Nozzle_{nm}_{T}_hinge', 40)
            RIG[f'Nozzle_{nm}_{T}'] = dict(axis='local X', min_deg=-20, max_deg=20, positive='thrust deflected down (nose down)')
        node(f'Exhaust_{T}', 'Airframe', flip((19.75, YN, -.03), s))

    # ---------------------------------------------------------------- canopy and cockpit: one piece, hinged at the front
    node('canopy', 'Airframe', (2.88, 0, .60), (0, -1, 0))
    fr = frame.slab(.030, 'CockpitDark', skip_center=True).both()
    fr.m = ['Rim' if q == 'Skin' else q for q in fr.m]; fr.uv = [None if q == 'Rim' else u for q, u in zip(fr.m, fr.uv)]    # a plain painted rim, lighter than the body
    seal = [(x, y, z + .002) for x, y, z in edge_of_glass.tolist()]                                                               # dark seal round the pane
    for s in (1, -1):
        tube(fr, [(x, s * y, z) for x, y, z in seal], [.009] * len(seal), 'Rubber', 6)
    build('CanopyFrame', fr, 'canopy')
    pane = glass.outer('Glass', uv=False).both()
    for s in (1, -1):                                                                                                     # cords that shatter the glass before the seat leaves, a zigzag along each side
        tube(pane, [(x, s * y, z) for x, y, z in CORD()], [.0045] * len(CORD()), 'Cord', 5)
    build('CanopyGlass', pane, 'CanopyFrame', 180)
    RIG['CanopyFrame'] = dict(axis='local X', open_deg=-35)
    ck, rows = Mesh(), []
    sill = lambda x: lin(x, *zip(*SILL)) - .006
    floor = lambda x: lin(x, [2.9, 3.30, 3.40, 6.25], [.40, .40, .03, .03])
    for x in ls(3.04, 5.65, 28):
        y = on_skin(x, sill(x))[1]; rows.append([(x, y - .010, sill(x)), (x, y * .92, sill(x) - .07), (x, y * .85, floor(x)), (x, 0, floor(x))])
    v, f = grid(rows); ck.add(v, orient(v, f, lambda c: np.array([0, -c[1], .5 if c[2] < floor(c[0]) + .05 else 0])), 'CockpitDark')
    q = rows[0]; pts = q + [(q[0][0], 0, q[0][2] + .012)]; ck.add(pts, orient(pts, [tuple(range(5))], lambda c: np.array([1, 0, 0])), 'CockpitDark')
    # the seat stands in a niche under the spine
    v, f = grid(NICHE()); ck.add(v, orient(v, f, lambda c: np.array([-.1, -c[1], .9 - c[2]])), 'CockpitDark')
    q = NICHE()[-1]; pts = [(q[0][0], q[0][1] * .85, .03)] + q + [(q[0][0], 0, .03)]; ck.add(pts, orient(pts, [tuple(range(len(pts)))], lambda c: np.array([-1, 0, 0])), 'CockpitDark')
    dash = [[(x, w * u, z - .05 * u * u) for u in ls(-1, 1, 9)] for x, w, z in ((3.02, .06, .66), (3.25, .22, .70), (3.55, .38, .74), (3.85, .42, .77))]
    ck = ck.both(); v, f = grid(dash); ck.add(v, orient(v, f, lambda c: np.array([0, 0, 1])), 'Rubber')
    box(ck, (3.61, 0, .78), (.30, .24, .05), 'Rubber', .012)                                                            # flat cover on the dashboard
    cock, pilot = crew(EYE, hud=False); ck.extend(cock)
    build('Cockpit', ck, 'Airframe', 40)
    node('PilotEye', 'Airframe', EYE); build('Pilot', pilot, 'Airframe', 50)

    # ---------------------------------------------------------------- landing gear: all three legs fold forwards
    R, W = .470, .300
    GP, AX = (14.28, 2.28, -.23), (14.22, 2.46, GROUND + R)
    ax, deg, stow = swing(GP, AX, (12.56, 1.87, -.205))
    mg = Mesh(); L_ = lambda t, dx=0, dy=0, dz=0: tuple(np.array(GP) + (np.array([14.28, 2.21, AX[2] + .02]) - GP) * t + (dx, dy, dz))
    tube(mg, [(GP[0], GP[1] - .17, GP[2]), (GP[0], GP[1] + .17, GP[2])], [.058, .058], 'GearWhite', 14)
    tube(mg, [L_(0), L_(.30), L_(.52)], [.090, .088, .086], 'GearWhite', 18); tube(mg, [L_(.50), L_(.54)], [.104, .104], 'MetalDark', 18)
    tube(mg, [L_(.54), L_(.70)], [.098, .096], 'GearWhite', 18); tube(mg, [L_(.69), L_(.86)], [.064, .064], 'Chrome', 14); tube(mg, [L_(.83), L_(1.0), L_(1.04)], [.080, .084, .060], 'GearWhite', 14)
    tube(mg, [L_(1.0), (AX[0], AX[1] + .02, AX[2])], [.070, .055], 'GearWhite', 14)
    lathe(mg, (AX[0], AX[1] - .02, AX[2]), (0, -1, 0), [(0, .08), (0, .20), (.075, .20), (.075, .0)], 'MetalDark', 22)
    for dy in (-.055, .055):                                                    # scissor link behind the leg
        tube(mg, [L_(.60, .09, dy), L_(.72, .25, dy), L_(.75, .25, dy), L_(.90, .08, dy)], [.022, .028, .028, .022], 'GearWhite', 8)
    tube(mg, [L_(.735, .255, -.075), L_(.735, .255, .075)], [.022, .022], 'MetalDark', 8)
    tube(mg, [L_(.05, -.10, -.03), L_(.45, -.115, -.03), L_(.70, -.12, -.02), L_(.95, -.11, .02)], [.012] * 4, 'Rubber', 6)
    tube(mg, [L_(.05, -.09, .04), L_(.50, -.105, .04)], [.010] * 2, 'Chrome', 6)
    mw = Mesh(); wheel(mw, AX, R, W, .235, 10)

    r, w_, half = .310, .185, .185
    NP, NA = (6.98, 0, -.43), (7.02, 0, GROUND + r)
    ng = Mesh(); N = lambda t, dx=0, dy=0: (NP[0] + (NA[0] - NP[0]) * t + dx, dy, NP[2] + (NA[2] - NP[2]) * t)
    tube(ng, [(NP[0], -.20, NP[2]), (NP[0], .20, NP[2])], [.040, .040], 'GearWhite', 12)
    tube(ng, [N(0), N(.45)], [.066, .062], 'GearWhite', 16); tube(ng, [N(.43), N(.48)], [.080, .080], 'MetalDark', 16)
    tube(ng, [N(.48), N(.64)], [.072, .072], 'GearWhite', 16); tube(ng, [N(.63), N(.80)], [.046, .046], 'Chrome', 12); tube(ng, [N(.77), N(1.0), N(1.03)], [.058, .062, .045], 'GearWhite', 14)
    tube(ng, [(NA[0], -half, NA[2]), (NA[0], half, NA[2])], [.036, .036], 'GearWhite', 12)
    for y in (-.035, .035):
        tube(ng, [N(.55, .06, y), N(.67, .19, y), N(.69, .19, y), N(.86, .05, y)], [.015, .018, .018, .015], 'GearWhite', 8)
    tube(ng, [N(.68, .193, -.055), N(.68, .193, .055)], [.018, .018], 'MetalDark', 8)
    for y in (.085, -.085):                                                      # landing and taxi lights
        tube(ng, [N(.34, -.02, y), N(.34, -.085, y)], [.044, .050], 'MetalDark', 14, (True, False)); lathe(ng, N(.34, -.087, y), (-1, 0, 0), [(-.014, .053), (.004, .030), (.008, 0)], 'LandingLight', 14)
    tube(ng, [N(.26), N(.26, 0, -.17)], [.020, .020], 'GearWhite', 8)
    nw = Mesh()
    for y in (-half, half):
        wheel(nw, (NA[0], y, NA[2]), r, w_, .150, 6)
    for sd in (1, -1):
        T, s = left_right(sd); n_ = f'Gear_Main_{T}'
        hinge_open(n_, flip(GP, s), flip(ax, s) if s > 0 else (-ax[0], ax[1], -ax[2]), side_mesh(mg, s), 'gear', deg, tuple(np.array(flip(stow, s)) - np.array(flip(AX, s))))
        track_leg(n_)
        piston(n_, flip((13.05, 2.31, .08), s), flip(L_(.30, -.02, .10), s), .034)
        node(f'Wheel_Main_{T}_axle', n_, flip(AX, s), (0, -1, 0)); build(f'Wheel_Main_{T}', side_mesh(mw, s), f'Wheel_Main_{T}_axle')
    LN = math.dist(NP, NA); lean = math.degrees(math.atan2(NA[0] - NP[0], NP[2] - NA[2]))
    hinge_open('Gear_Nose', NP, (0, -1, 0), ng, 'gear', 90 + lean + math.degrees(math.asin((-.365 - NP[2]) / LN)), (-1, 0, .3)); track_leg('Gear_Nose')
    piston('Gear_Nose', (6.05, -.17, -.24), N(.26, 0, -.17), .022)
    node('Wheel_Nose_axle', 'Gear_Nose', NA, (0, -1, 0)); build('Wheel_Nose', nw, 'Wheel_Nose_axle')

    # ---------------------------------------------------------------- fittings
    ft = Mesh()
    x0, z0 = 3.72, lo1(3.72, 0) + .015                                             # faceted window of the sensor under the nose
    gem = [[(x0 - .42, 0, z0), (x0 - .10, .19, z0), (x0 + .22, .17, z0), (x0 + .46, 0, z0), (x0 + .22, -.17, z0), (x0 - .10, -.19, z0)], [(x0 - .16, 0, z0 - .16), (x0 - .05, .085, z0 - .16), (x0 + .10, .08, z0 - .15), (x0 + .20, 0, z0 - .12), (x0 + .10, -.08, z0 - .15), (x0 - .05, -.085, z0 - .16)]]
    loft(ft, gem, 'Visor'); loft(ft, [[(x0 + (x - x0) * 1.10, y * 1.14, z + .006) for x, y, z in gem[0]], [(x0 + (x - x0) * 1.04, y * 1.06, z - .016) for x, y, z in gem[0]]], 'Skin2')
    for s in (1, -1):
        y = edge(2.05) - .06; tube(ft, [(2.10, s * (y - .05), lo1(2.10, y - .05) + .02), (2.06, s * (y + .02), -.15)], [.018, .011], 'MetalDark', 8); tube(ft, [(2.09, s * (y + .02), -.15), (1.94, s * (y + .02), -.15)], [.012, .006], 'Metal', 8)
        for y in (3.9, 5.6, 7.1):                                                  # fairings over the drives of the surfaces
            x1 = hte(y) - .02
            loft(ft, [[(x1 - .8 + .8 * t, s * (y + .055 * k * math.cos(a)), wing_z(x1 - .8 + .8 * t, y, -1) + .008 - .05 * k * max(0, -math.sin(a))) for a in ls(0, 2 * math.pi, 13)[:-1]] for t, k in ((0, .08), (.3, .6), (.6, .95), (1, 1))], 'Skin2')
        yy = Y_OUT + .02; blob(ft, (20.96, s * 1.655, 0), (.03, .02, .014), 'NavR', 8, 5)
    for x, up in ((12.9, 1), (15.1, -1)):                                           # blade aerials
        z1 = (up1(x, 0) if up > 0 else lo1(x, 0)) - up * .015; q = [(x + a, k, z1 + up * h) for k in (.008, -.008) for a, h in ((0, 0), (.09, .15), (.17, .15), (.20, 0))]
        ft.add(q, orient(q, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)], (x + .1, 0, z1 + up * .07)), 'Skin2')
    blob(ft, (2.62, .0, up1(2.62, 0) - .01), (.085, .055, .035), 'Visor', 14, 8)      # infrared sensor ahead of the canopy
    build('Fittings', ft, 'Airframe')

    # ---------------------------------------------------------------- markings
    D = Decals()
    STAR, NUM, BADGE = (0, 0, .5, .25), (.5, 0, 1, .25), (.5, .25, .75, .5)
    NOSTEP, DANGER, RESCUE = (0, .375, .25, .4375), (.25, .375, .5, .5), (0, .4375, .25, .5)
    for s in (1, -1):
        d = 1 if s > 0 else -1
        for sd in (1, -1):                                                       # along the wing, near its tip
            D.put(lambda u, v: (lambda y, x: (x, s * y, wing_z(x, y, sd)))(7.05 + u * .92 * -d * sd, 16.0 - v + u * .42 * -d * sd), -.60, .60, -.30, .30, STAR, (0, 0, sd), 12, 8)
        D.put(lambda u, v: (lambda x, y: (x, s * y, up1(x, y)))(8.35 + d * u, 1.42 - v), -.50, .50, -.125, .125, NUM, (0, s, 1), 10, 4)
        D.put(lambda u, v: (lambda x, y: (x, s * y, lo1(x, y)))(4.7 + d * u, 1.02 + v), -.52, .52, -.26, .26, STAR, (0, s, -1), 12, 8)
        D.put(lambda u, v: (lambda x, y: (x, s * y, up1(x, y)))(4.75 + d * u, .98 - v), -.22, .22, -.05, .05, RESCUE, (0, s, 1), 6, 2)
        D.put(lambda u, v: (lambda x, y: (x, s * y, float(trunk(x, y)[0])))(9.12 + d * u, 1.86 + v * .6), -.13, .13, -.13, .13, DANGER, (0, s, -.5), 4, 4)
        D.put(lambda u, v: (lambda x, y: (x, s * y, up1(x, y)))(17.55 + d * u, 1.72 - v), -.22, .22, -.22, .22, BADGE, (0, s, 1), 6, 6)
        for y in (3.8, 5.8, 7.3):
            D.put(lambda u, v: (hte(y) - .20 - v, (y - u * d) * s, wing_z(hte(y) - .20 - v, y - u * d, 1)), -.18, .18, -.045, .045, NOSTEP, (0, 0, 1), 3, 1)
    build('Decals', D.m, 'Airframe', 60)
    L_ = Decals(); sheet = (0, 0, 1, 1)
    for s in (1, -1):
        for g in (0, .36):
            for f_, ref in ((up1, (0, s, 1)), (lo1, (0, s, -1))):
                L_.put(lambda u, v: (lambda x, y: (x, s * y, f_(x, y)))(2.75 + g + u, edge(2.75 + g + u) * .72 + v), 0, .30, 0, .045, sheet, ref, 3, 1)
            for sd in (1, -1):
                L_.put(lambda u, v: (lambda y: (lambda x: (x, s * y, wing_z(x, y, sd)))(wing_le(y) + .52 + v))(7.35 + g + u), 0, .30, 0, .06, sheet, (0, 0, sd), 3, 1)
    L_.m.m = ['FormationLight'] * len(L_.m.m); L_.m.uv = [None] * len(L_.m.uv)
    build('FormationLights', L_.m, 'Airframe', 60)
    P.save(sys.argv[1], 'rig_j50.json')


if __name__ == '__main__':
    main()
