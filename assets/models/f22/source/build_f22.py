"""Builds the F-22 in Blender's Python module. Usage: python build_f22.py out.blend"""
import math
import sys
import json
import bpy
import numpy as np
from mathutils import Matrix, Vector
import shape as S
from kit import *

bpy.ops.wm.read_factory_settings(use_empty=True)
UP, DOWN = (lambda c: np.array([0, 0, 1.])), (lambda c: np.array([0, 0, -1.]))
RIG = {}            # object name -> dict(axis note, limits), exported as glTF extras


def ls(a, b, n):
    return list(np.linspace(a, b, n))


def seg(*parts):
    """Concatenate linspaces given as (a, b, n) without repeating the joints."""
    out = []
    for a, b, n in parts:
        out += ls(a, b, n + 1)[1 if out else 0:]
    return out


def left_right(side):
    return ('L', 1) if side > 0 else ('R', -1)


def flip(p, s):
    return (p[0], p[1] * s, p[2])


def side_mesh(m, s):
    return m if s > 0 else m.mirrored()


node('F22')
node('Airframe', 'F22')
node('gear', 'Airframe')

# ================================================================= hull skins
xs = [0, .03, .07, .13, .22, .34, .5] + seg((.5, 2.2, 13), (2.2, 5.7, 58), (5.7, S.X_WING, 24), (S.X_WING, 14.72, 28), (14.72, 14.95, 2), (14.95, S.X_END, 5))[1:]
xs = sorted(set(round(x, 4) for x in xs) | {S.X_A, S.X_B})
cols = [(i / 38) ** 1.08 for i in range(39)]


def top_row(x):
    w = S.half_width(x)
    return [(x, u * w, S.top(x, u * w)) for u in cols]


skinT = Skin()
skinT.sheet([top_row(x) for x in xs], UP, 'top')

skinF = Skin()
fx = [0, .03, .07, .13, .22, .34, .5] + seg((.5, S.X_A, 26), (S.X_A, 6.2, 7), (6.2, 6.78, 6))[1:]
vv = seg((0, .42, 8), (.42, .58, 6), (.58, 1, 12))
skinF.sheet([[S.fore_lower(x, v * S.lin(x, [6.2, 6.7], [1, .42])) for v in vv] for x in fx], lambda c: np.array([0, c[1] * .8, -1 + c[1]]),
            lambda c: 'bot' if c[1] < .42 * min(.85, S.half_width(min(c[0], S.X_A))) else ('side' if c[0] < 5.68 else None),
            lambda c: 'Skin' if c[0] < 5.68 or c[0] < 6.6 and c[1] < .36 else 'Skin2')          # its hidden end would share the paint of the bay doors

skinN = Skin()
kb = (S.X_B - S.lip_x(1)) / (8.0 - S.lip_x(1))       # keeps a row on the corner of the outline
nt = ls(0, kb, 3) + ls(kb, 1, 14)[1:]
nx = seg((8.0, S.X_WING, 3), (S.X_WING, 14.72, 26), (14.72, 14.95, 2), (14.95, S.X_END, 5))[1:]
nv = seg((0, S.V_LIP, 6), (S.V_LIP, .42, 8), (.42, .58, 6), (.58, .86, 9), (.86, 1, 7))
rows = [[S.nacelle(S.lip_x(v) + (8.0 - S.lip_x(v)) * t, v) for v in nv] for t in nt]
rows += [[S.nacelle(x, v) for v in nv] for x in nx]
skinN.sheet(rows, lambda c: np.array([0, .8 if c[1] > 1.2 else 0, -.6]),
            lambda c: 'side' if c[1] > 1.255 else 'bot')

# ================================================================= openings
def saw(x, y0, y1, n, d):
    """Sawtooth edge across the span at station x."""
    return [(x + (d if i % 2 else 0), y) for i, y in enumerate(ls(y0, y1, 2 * n + 1))]


can_o = [(2.36, -.02)] + S.CANOPY_O + [(5.80, -.02)]
can_i = [(2.47, -.02)] + S.CANOPY_I + [(5.66, -.02)]
glass = skinT.cut(can_i, 'xy')
frame = skinT.cut(can_o, 'xy')

low = lambda c, n: n.z < -.2
nose_bay = skinF.cut([(S.DOOR_NOSE[0][0], -.02)] + S.DOOR_NOSE + [(S.DOOR_NOSE[-1][0], -.02)], 'xy', low)
leaf = lambda a, b: [(x, y - .02 * (y == 0)) for x, y in S.BAY_FRONT if a <= y <= b] + [(x, y - .02 * (y == 0)) for x, y in S.BAY_REAR[::-1] if a <= y <= b]
bay_in, bay_out = skinN.cut(leaf(0, S.BAY_FOLD), 'xy', low), skinN.cut(leaf(S.BAY_FOLD, S.BAY_HINGE), 'xy', low)
sidew = lambda c, n: n.y > .3
sb_top, sb_bot = skinN.cut(S.SIDE_UP, 'xz', sidew), skinN.cut(S.SIDE_DOWN, 'xz', sidew)
door_in = skinN.cut(S.DOOR_IN, 'xy', lambda c, n: True)
door_out = skinN.cut(S.DOOR_OUT, 'xy', lambda c, n: True)

hull = Mesh()
for s in (skinT, skinF, skinN):
    hull.extend(s.rest())

# bays


def stepped(opening, wall, lip, roof):
    """Gear bay that is wider than its opening: the walls step back to `wall(point)` just above the skin and then rise to the roof."""
    low = [(*wall(p), max(lip(*wall(p)), p[2] + .004)) for p in opening.v]
    top = [(x, y, roof(x, y)) for x, y, _ in low]
    for a, b in opening.rim(True):
        hull.add([opening.v[a], opening.v[b], low[b], low[a]], [(0, 1, 2, 3)], 'Bay')
        hull.add([low[a], low[b], top[b], top[a]], [(0, 1, 2, 3)], 'Bay')
    hull.add(top, opening.f, 'Bay')


stepped(nose_bay, lambda p: (4.46 if p[0] < 4.9 else 6.34 if p[0] > 6 else p[0], p[1] * 1.04), lambda x, y: S.belly_z(x, y, S.fore_lower) + (.07 if x > 6.2 else .015), lambda x, y: .045)


def joined(*panels):
    v, n, f, uv, m = [], [], [], [], []
    for q in panels:
        f += [tuple(i + len(v) for i in t) for t in q.f]
        v, n, uv, m = v + q.v, n + q.n, uv + q.uv, m + q.m
    return Panel(v, n, f, uv, m)


def without_edge(panel, on):
    """Leaves out the part of the rim where `on(point)` holds, because another panel carries on there."""
    panel.edge = [(a, b) for a, b in panel.edge if not (on(panel.v[a]) and on(panel.v[b]))]
    return panel


bay = joined(bay_in, bay_out)
bay.edge = [(a, b) for a, b in bay.edge if not (abs(bay.v[a][1] - S.BAY_FOLD) < 1e-3 and abs(bay.v[b][1] - S.BAY_FOLD) < 1e-3)]
# behind the pointed ends of the doors lies a shallow ledge, then a straight end wall; the roof slopes up under the intake duct
stepped(bay, lambda p: (min(max(p[0], 6.80), 10.72), p[1] + .066 * (p[1] > .98)), lambda x, y: S.belly_z(x, y) + .035, lambda x, y: S.lin(x, [6.80, 7.15], [-.60, -.40]))
sbay = [Panel(q.v, q.n, q.f, q.uv, q.m) for q in (sb_top, sb_bot)]
for q in sbay:
    seam = lambda p: abs(p[2] - S.lin(p[0], [6.862, 10.298], [-.437, -.488])) < 1e-3
    q.edge = [(a, b) for a, b in q.edge if not (seam(q.v[a]) and seam(q.v[b]))]
    hull.extend(q.cavity(lambda p: (p[0], S.lin(p[0], [6.86, 7.5], [1.245, 1.17]) + (p[1] - 1.16) * .06, p[2] * .9 - .02), 'Bay'))
# main gear bay: the walls step back above the skin, which leaves room for the leg and the wheel
both_ = without_edge(joined(door_in, door_out), lambda p: abs(p[1] - 1.65) < 2e-3 or p[1] > S.Y_ROOT - 2e-3)
def main_wall(p):
    f = S.lin(p[1], [2.02, S.Y_ROOT], [1, 0])
    return p[0] + (-.24 if p[0] < 11.74 else .18) * f, p[1] - .40 * S.lin(p[1], [1.14, 1.27], [1, 0])


stepped(both_, main_wall, lambda x, y: S.belly_z(x, y) + .06, lambda x, y: S.top(x, y) - .02)

det = Mesh()        # structure inside the bays, left half
box(det, (8.76, .022, -.63), (3.88, .044, .44), 'Bay')           # wall between the two halves of the belly bay
for x in ls(7.3, 10.6, 9):
    box(det, (x, .54, -.41), (.05, 1.04, .03), 'Bay')
    box(det, (x, 1.055, -.62), (.05, .05, .42), 'Bay')
for y in (.21, .505, .80):
    box(det, (8.95, y, -.45), (2.2, .07, .08), 'Metal', .01)
for x in ls(7.35, 10.1, 7):
    box(det, (x, 1.20, -.36), (.04, .06, .44), 'Bay')
for k, y in enumerate((.985, 1.02)):
    tube(det, [(7.25, y, -.45), (10.68, y, -.45)], [.014, .014], 'MetalDark' if k else 'Chrome', 6)
for x in (11.15, 11.45, 12.05, 12.3):
    box(det, (x, 1.04, S.top(x, 1.04) - .06), (.04, .30, .05), 'Bay')
for z in (.10, .18):
    tube(det, [(11.1, .87, z), (12.3, .87, z)], [.012, .012], 'Chrome', 6)
for x, w in ((11.35, .78), (11.89, .14)):
    box(det, (x, 1.03, -.25), (w, .05, .17), 'Metal', .012)        # beam that carries the side brace
for x in ls(5.0, 6.1, 5):
    box(det, (x, .12, .035), (.035, .24, .02), 'Bay')
hull.extend(det)

# ================================================================= intakes
lipA = (S.X_A + .07, .930, S.top(S.X_A + .07, .930) - .004)
D = S.nacelle(S.lip_x(S.V_LIP), S.V_LIP)
AB = [(x, S.half_width(x), S.top(x, S.half_width(x))) for x in ls(S.X_A + .10, S.lip_x(1), 9)]
AB[0] = lipA
BC = [S.nacelle(S.lip_x(v), v) for v in ls(1, .58, 9)[1:] + ls(.58, .42, 5)[1:]]
CD = [S.nacelle(S.lip_x(v), v) for v in ls(.42, S.V_LIP, 9)[1:]]
DA = [tuple(np.array(D) + (np.array(lipA) - np.array(D)) * t) for t in ls(0, 1, 9)[1:-1]]
outer = AB + BC + CD + DA
inner = np.array(outer)
for _ in range(3):                                       # thin lip, with the corners of the opening rounded
    inner = inner * .5 + (np.roll(inner, 1, 0) + np.roll(inner, -1, 0)) * .25
ce = inner.mean(axis=0)
inner = [tuple(p + (ce - p) / np.linalg.norm(ce - p) * .022 + np.array([.03, 0, 0])) for p in inner]


def rect_loop(x, y0, y1, z0, z1):
    a, b, c, d = (x, y0, z1), (x, y1, z1), (x, y1, z0), (x, y0, z0)
    L = lambda p, q, n: [tuple(np.array(p) + (np.array(q) - np.array(p)) * i / n) for i in range(1, n + 1)]
    return [a] + L(a, b, 8) + L(b, c, 8) + [c] * 4 + L(c, d, 8) + L(d, a, 8)[:-1]


v, f = grid([outer, inner], close=True)
lip = Mesh().add(v, wind(v, f, lambda c: np.array([-1, 0, 0])), 'SkinEdge')
mid = [tuple(np.array(a) * .70 + np.array(b) * .30) for a, b in zip(inner, rect_loop(6.95, .74, 1.22, -.36, .06))]
loft(lip, [inner, mid, rect_loop(6.95, .74, 1.22, -.36, .06), rect_loop(8.3, .50, 1.12, -.36, .12)], 'Duct', (False, True), inward=True)
plate = [D] + DA + [lipA]
back = [(7.25, y - .17, z) for x, y, z in plate]
v, f = grid([plate, [tuple(np.array(a) * .5 + np.array(b) * .5) for a, b in zip(plate, back)], back])
lip.add(v, orient(v, f, lambda c: np.array([0, -1, 0])), 'Skin2')
# wall behind the gap that lets the slow air along the nose pass under the intake
edge = [S.nacelle(S.lip_x(v), v) for v in ls(0, S.V_LIP, 9)]
v, f = grid([edge, [(min(x + .30, 6.78), y * .55, z + .30) for x, y, z in edge]])
f = [t for q in f for t in (q[:3], (q[0], *q[2:]))]             # triangles, so that both sides of the bent sheet lie flat on each other
lip.add(v, orient(v, f, lambda c: np.array([-.6, -1, -.3])), 'Skin2')
lip.add([(x + .0004, y + .0004, z) for x, y, z in v], orient(v, f, lambda c: np.array([.6, 1, .3])), 'Skin2')         # its other side, which shows past the splitter plate; faces in the same place would be merged into one
# the end of that gap, across from the nose to the splitter plate
xg, side = 6.15, np.array([S.fore_lower(6.15, t) for t in ls(0, 1, 60)])
ends = np.array([(y - .17 * (xg - x) / (7.25 - x), z) for x, y, z in plate])
v, f = grid([[(xg, float(np.interp(z, side[:, 2], side[:, 1])) - .03, z) for z in ls(-.74, .29, 14)],
             [(xg, float(np.interp(z, ends[:, 1], ends[:, 0])) + .01, z) for z in ls(-.74, .29, 14)]])
lip.add(v, orient(v, f, lambda c: np.array([-1, 0, 0])), 'Duct')
(xt, yt, zt) = plate[-1]                                   # and its ceiling, close under the skin
rows = []
for x in ls(S.X_A, xt, 4) + ls(xt, xg + .02, 8)[1:]:
    w = S.half_width(x)
    z = max(zt, S.top(x, w)) if x < xt else zt
    rows.append([(x, float(np.interp(zt, side[:, 2], side[:, 1])) - .03, z), (x, min(yt + .01, w) - .17 * max(0, x - xt) / (7.25 - xt), z)])
v, f = grid(rows)
lip.add(v, orient(v, f, DOWN), 'Duct')
hull.extend(lip)

# ================================================================= tail booms, engine bay end, stinger
XE = S.X_END
# side wall where the body narrows behind the wing root
wx = [14.55, 14.72, 14.80, 14.88, 14.95, 15.30, XE]
v, f = grid([[(x, S.half_width(x), S.top(x, S.half_width(x))) for x in wx], [(x, S.half_width(x), S.body_edge_low(x)) for x in wx]])
hull.add(v, orient(v, f, lambda c: np.array([.3, 1, 0])), 'Skin2')


YB0, YB1 = 1.15, S.Y_TAIL                                        # each boom lies between the engine and the stabilator
BOOM_IN = ([15.7, 16, 16.4, 16.7, 16.9, 17.1, 17.3, 17.5, 17.65], [.395, .345, .270, .205, .165, .120, .075, .025, -.02], [-.475, -.420, -.325, -.260, -.220, -.170, -.133, -.095, -.05])     # x, top and bottom at the inner wall
BOOM_OUT = ([15.7, 16, 16.4, 16.9, 17.1, 17.3, 17.5, 17.7, 17.9, 18.25], [.085, .130, .160, .163, .146, .125, .101, .074, .046, .005], [-.045, -.078, -.127, -.150, -.136, -.121, -.104, -.081, -.050, -.01])      # and beside the stabilator
DRIVE = S.Curve((15.4, 0), (15.7, .045), (16, .085), (16.4, .10), (16.9, .083), (17.3, .075), (17.5, .045), (17.75, 0))      # depth of the housing of the stabilator drive


def boom_z(x, y, side):
    k = (y - YB0) / (YB1 - YB0)
    a, b = (S.lin(x, q[0], q[1 if side > 0 else 2]) for q in (BOOM_IN, BOOM_OUT))
    z = a * (1 - k) + b * k
    return z - .03 * math.sin(math.pi * k) * (1 - S.smoothstep((x - 16.2) / 1)) if side > 0 else z - DRIVE(x) * math.exp(-((y - 1.70) / .11) ** 2)


def boom_loop(t):
    pts = []
    ys = sorted(set(ls(YB0, YB1, 10)) | {1.58, 1.64, 1.70, 1.76, 1.82})
    for side in (1, -1):
        for y in (ys if side > 0 else ys[::-1]):
            xe = 17.59 + (y - 1.17) * .80
            x = XE + (xe - XE) * t
            start = S.top(XE, y) if side > 0 else S.belly_z(XE, y)
            end = (boom_z(xe, y, 1) + boom_z(xe, y, -1)) / 2 + side * .008
            z = boom_z(x, y, side) + (start - boom_z(XE, y, side)) * (1 - S.smoothstep((x - XE) / .5))
            e = S.smoothstep((t - .8) / .2)
            pts.append((x, y, z * (1 - e) + end * e))
    return pts


boom = Mesh()
loops = [boom_loop(t) for t in ls(0, 1, 18)]
v, f = grid(loops, close=True)
f = wind(v, f, lambda c: c - np.array([c[0], 1.55, (boom_z(c[0], c[1], 1) + boom_z(c[0], c[1], -1)) / 2]))
for q in f:
    c = np.mean([v[i] for i in q], axis=0)
    ys_ = [v[i][1] for i in q]
    wall = max(ys_) - min(ys_) < 1e-3
    zz = [v[i][2] for i in q]
    n = np.cross(np.array(v[q[1]]) - v[q[0]], np.array(v[q[2]]) - v[q[0]])
    boom.add([v[i] for i in q], [tuple(range(len(q)))], 'Hot' if wall and c[1] < 1.2 else 'Skin',
             None if wall and c[1] < 1.2 else ('top' if n[2] > 0 else ('side' if c[1] > 1.4 else 'bot')))
l = loops[-1]
boom.add(l, orient(l, [tuple(range(len(l)))], lambda c: np.array([1, 0, 0])), 'SkinEdge')
hull.extend(boom)
# bulkhead closing the body behind the last station (hidden behind the nozzles)
ys = ls(0, 1.17, 8)
v, f = grid([[(XE, y, S.top(XE, y)) for y in ys], [(XE, y, S.belly_z(XE, y)) for y in ys]])
hull.add(v, orient(v, f, lambda c: np.array([1, 0, 0])), 'Hot')

st = Mesh()
loops = []
# spine between the engines with a narrow keel below it: x, half width, top in the middle and at the sides, lower edge of the sides, keel, half width of the keel
for x, w, zt, zs, zb, zk, wk in ((14.13, .05, .3, .3, -.5, -.68, .01), (14.25, .10, .3, .3, -.5, -.725, .05), (14.6, .12, .4, .4, -.5, -.727, .075), (15, .12, .4, .4, -.5, -.672, .075), (15.55, .145, .37, .43, -.50, -.594, .075),
                                 (16, .145, .305, .345, -.414, -.522, .075), (16.4, .145, .245, .258, -.331, -.460, .075), (16.6, .145, .207, .207, -.281, -.419, .07), (16.8, .145, .172, .169, -.247, -.335, .06),
                                 (17, .145, .137, .131, -.212, -.225, .05), (17.2, .145, .100, .089, -.175, -.187, .05), (17.4, .145, .061, .046, -.135, -.151, .05), (17.5, .142, .041, .021, -.111, -.133, .05), (17.6, .125, .017, -.024, -.069, -.110, .04), (17.72, .012, -.03, -.04, -.055, -.065, .004)):
    loops.append([(x, -w, zs), (x, -w * .6, (zs + zt) / 2), (x, 0, zt), (x, w * .6, (zs + zt) / 2), (x, w, zs), (x, w, zb), (x, wk + (w - wk) * .15, zb + (zk - zb) * .2), (x, wk, zk + (zb - zk) * .12), (x, wk * .7, zk),
                  (x, -wk * .7, zk), (x, -wk, zk + (zb - zk) * .12), (x, -wk - (w - wk) * .15, zb + (zk - zb) * .2), (x, -w, zb)])
loft(st, loops, 'Skin2')

hullo = hull.both().extend(st)
build('Hull', hullo, 'Airframe', 40)

# ================================================================= doors
def hinge_open(name, axis_pt, axis, mesh, parent, deg, want, extras=None, up=None):
    """Hinged part whose open angle sign moves its centroid along `want`."""
    node(name + '_hinge', parent, axis_pt, axis, up)
    o = build(name, mesh, name + '_hinge')
    M = NODES[name + '_hinge']
    c = sum((B(p) for p in mesh.v), Vector()) / len(mesh.v)
    lc = M.inverted() @ c
    move = lambda a: (M @ (Matrix.Rotation(math.radians(a), 4, 'X') @ lc) - c).dot(Vector((want[1], want[0], want[2])))
    a = deg if move(deg * .3) > move(-deg * .3) else -deg
    RIG[name] = dict(axis='local X', open_deg=a, **(extras or {}))
    return o


# nose door hinge height, read off the cut panel's outer edge
_ne = sorted((p[0], p[2]) for p in nose_bay.v if abs(p[1] - .23) < 1e-3)
nz = lambda x: S.lin(x, [p[0] for p in _ne], [p[1] for p in _ne])


def hinge(panel, on, up=0.):
    """Front end and direction of the door edge on which `on(point)` holds, the front end raised by `up`."""
    p = sorted(q for q in panel.v if on(q))
    a, b = np.array(p[0]), np.array(p[-1])
    return tuple(a + (0, 0, up)), b - a


OUTER, FOLD = hinge(bay_out, lambda p: abs(p[1] - S.BAY_HINGE) < 1e-3), hinge(bay_in, lambda p: abs(p[1] - S.BAY_FOLD) < 1e-3, .028)
SIDE_A = hinge(sb_top, lambda p: abs(p[2] - S.lin(p[0], *zip(*S.SIDE_UP[2:4]))) < 1e-3)
SIDE_B = hinge(sb_bot, lambda p: abs(p[2] - S.lin(p[0], *zip(*S.SIDE_DOWN[2:4]))) < 1e-3)


def bar(mesh, a, b, up, w, h):
    """Rib of width `w` and height `h` on the inside of a door, from a to b; `up` points away from the door."""
    a, b, up = (np.array(q, float) for q in (a, b, up))
    side = np.cross(b - a, up)
    side *= w / 2 / np.linalg.norm(side)
    up = up * h / np.linalg.norm(up)
    v = [p + k * side + t for p in (a, b) for k, t in ((-1, 0 * up), (1, 0 * up), (1, up), (-1, up))]
    f = [(1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (0, 1, 2, 3), (4, 5, 6, 7)]
    mid = (a + b + up) / 2
    mesh.add([tuple(p) for p in v], orient([tuple(p) for p in v], f, lambda c: c - mid), 'Bay')


def ribbed(panel, th, at, x0, x1, n, lengthwise, up, w=.030, h=.022):
    """Door leaf with ribs inside: `n` across and one along each line of `lengthwise`. at(x, t) is a point on the skin, t from hinge to free edge."""
    leaf_, up = panel.slab(th, 'Bay'), np.array(up, float) / np.linalg.norm(up)
    on = lambda x, t: np.array(at(x, t)) + up * (th - .003)
    for x in ls(x0, x1, n):
        bar(leaf_, on(x, .06), on(x, .94), up, w, h)
    for t in lengthwise:
        bar(leaf_, on(x0 - .08, t), on(x1 + .08, t), up, w, h * .8)
    return leaf_


# how far the doors open is measured from photos: the main doors lean out and their inner leaves hang almost level from them
belly = lambda y0, y1: lambda x, t: (x, y0 + (y1 - y0) * t, S.belly_z(x, y0 + (y1 - y0) * t))
def flank(outline):
    top, low_ = (lambda x, k=k: S.lin(x, *zip(*k)) for k in (outline[2:4], (outline[0], outline[-1])))
    def at(x, t):
        z = top(x) + (low_(x) - top(x)) * t
        return x, side_y(x, z), z
    return at


def side_y(x, z):
    """Half width of the body side at height z."""
    p = [S.nacelle(x, v) for v in ls(.3, 1, 141)]
    return float(np.interp(z, *zip(*sorted((q[2], q[1]) for q in p if q[1] > 1.2))))


for sd in (1, -1):
    T, s = left_right(sd)
    ob = ribbed(bay_out, .028, belly(S.BAY_HINGE, S.BAY_FOLD), 6.95, 10.55, 9, (.08, .5, .93), (0, 0, 1))
    hinge_open(f'BayDoor_Outer_{T}', flip(OUTER[0], s), flip(OUTER[1], s), side_mesh(ob, s), 'Airframe', 130, (0, 0, -1))
    ib = bay_in.slab(.028, 'Bay')
    hinge_open(f'BayDoor_Inner_{T}', flip(FOLD[0], s), flip(FOLD[1], s), side_mesh(ib, s), f'BayDoor_Outer_{T}', 140, (0, 0, 1))
    for part, panel, outline, line_, deg in (('Upper', sb_top, S.SIDE_UP, SIDE_A, 95), ('Lower', sb_bot, S.SIDE_DOWN, SIDE_B, 110)):
        mesh_ = ribbed(panel, .022, flank(outline), 7.25, 10.0, 7, (.1, .9), (0, -.8, .6), .026, .016)
        hinge_open(f'SideBayDoor_{part}_{T}', flip(line_[0], s), flip(line_[1], s), side_mesh(mesh_, s), 'Airframe', deg, (0, s, 0))
    hinge_open(f'GearDoor_Nose_{T}', flip((4.70, .23, nz(4.70)), s), (1.57, 0, nz(6.27) - nz(4.70)), side_mesh(nose_bay.slab(.025, 'Bay'), s), 'gear', 80, (0, s, -.5))

# ================================================================= lifting surfaces
def foil_panel(P, aa, b0, b1, nb, uv, le=False, bulge=False, mat='Skin', edge='SkinEdge', ends=(True, True), flipref=1):
    """Closed panel between surfaces P(a, b, +1) and P(a, b, -1), a spanwise, b chordwise."""
    m = Mesh()
    ts = [t ** 1.7 for t in ls(0, 1, nb + 1)] if le else ls(0, 1, nb + 1)
    G = {}
    for sd in (1, -1):
        rows, nrm = [], []
        for a in aa:
            r, nr = [], []
            for t in ts:
                b = b0(a) + (b1(a) - b0(a)) * t
                p = np.array(P(a, b, sd))
                e = 2e-3
                bb = max(b, b0(a) + 1e-3) if le else b
                da = np.array(P(a + e, bb, sd)) - np.array(P(a - e, bb, sd))
                db = np.array(P(a, bb + e, sd)) - np.array(P(a, bb - e if not le or bb - e > b0(a) else bb, sd))
                n = np.cross(da, db)
                ref = np.array(P(a, bb, sd)) - np.array(P(a, bb, -sd))
                n = n / (np.linalg.norm(n) + 1e-12)
                nr.append(tuple(n if np.dot(n, ref) > 0 else -n))
                r.append(tuple(p))
            rows.append(r)
            nrm.append(nr)
        v, f = grid(rows)
        fl = [n for r in nrm for n in r]
        f = [q if np.dot(np.cross(np.array(v[q[1]]) - v[q[0]], np.array(v[q[2]]) - v[q[0]]), fl[q[0]]) > 0 else q[::-1] for q in f]
        m.add(v, f, mat, uv[0 if sd > 0 else 1], fl)
        G[sd] = rows
    cen = np.mean([p for r in G[1] for p in r], axis=0)
    # leading / trailing walls
    for k, on in ((0, True), (-1, True)):
        A, C = [r[k] for r in G[1]], [r[k] for r in G[-1]]
        if k == 0 and bulge:
            strips = [A]
            for th in (45, 90, 135):
                strip = []
                for i, (p, q) in enumerate(zip(A, C)):
                    p, q = np.array(p), np.array(q)
                    h = (p - q) / 2
                    fw = np.array(G[1][i][0]) - np.array(G[1][i][1])
                    fw = fw / np.linalg.norm(fw)
                    strip.append(tuple((p + q) / 2 + h * math.cos(math.radians(th)) + fw * np.linalg.norm(h) * .8 * math.sin(math.radians(th))))
                strips.append(strip)
            v, f = grid(strips + [C])
        else:
            v, f = grid([A, C])
        dirn = np.array(G[1][0][0]) - np.array(G[1][0][-1])
        m.add(v, orient(v, f, (lambda c, d=dirn: d) if k == 0 else (lambda c, d=dirn: -d)), edge)
    for k, on in ((0, ends[0]), (-1, ends[1])):
        if on:
            v, f = grid([G[1][k], G[-1][k]])
            m.add(v, orient(v, f, lambda c: c - cen), edge)
    return m


WP = lambda y, x, sd: (x, y, S.wing_up(x, y) if sd > 0 else S.wing_lo(x, y))
hle, hte = S.hinge_le, S.hinge_te
G_ = .008
wing = Mesh()
tb = ('top', 'bot')
wing.extend(foil_panel(WP, [S.Y_ROOT - .015, 2.3 - G_], S.wing_le, S.wing_te, 18, tb, le=True, ends=(False, True)))
xr = ls(12.6, S.wing_te(S.Y_ROOT - .014), 7)               # closes the root behind the gear bay, where the body draws in from the wing
v, f = grid([[(x, S.Y_ROOT - .014, S.wing_up(x, S.Y_ROOT) - .001) for x in xr], [(x, S.Y_ROOT - .014, S.wing_lo(x, S.Y_ROOT) + .001) for x in xr]])
wing.add(v, orient(v, f, lambda c: np.array([0, -1, 0])), 'SkinEdge')
wing.extend(foil_panel(WP, [2.3 - G_, 2.5 - G_], S.wing_le, lambda y: hte(y) - G_, 16, tb, le=True, ends=(False, True)))
wing.extend(foil_panel(WP, sorted(set(ls(2.5 - G_, S.Y_FLAP - 1e-4, 9)) | {2.6}), lambda y: hle(y) + G_, lambda y: hte(y) - G_, 12, tb, ends=(False, True)))
# the outer main gear door reaches into the underside of the wing root
skinW = Skin()
skinW.take(wing, lambda c, n: n[2] < -.5 and c[1] < 2.62)
skinW.cut([(10.9, 2.0), (12.5, 2.0), (12.5, S.Y_ROOT), (10.9, S.Y_ROOT)], 'xy')        # the wing starts a little inside the body
door_wing = skinW.cut(S.DOOR_OUT, 'xy')
wing.extend(skinW.rest())
wing.extend(without_edge(Panel(door_wing.v, door_wing.n, door_wing.f, door_wing.uv, door_wing.m), lambda p: p[1] < S.Y_ROOT + 2e-3).cavity(lambda p: (p[0], p[1], S.wing_up(p[0], p[1]) - .02), 'Bay'))
for sd in (1, -1):
    T, s = left_right(sd)
    leaf = without_edge(joined(door_out, door_wing), lambda p: abs(p[1] - S.Y_ROOT) < 2e-3).slab(.025, 'Bay')
    for x in (11.33, 11.93):                             # hinge arms
        box(leaf, (x, 2.31, S.wing_lo(x, 2.31) + .045), (.035, .36, .05), 'GearWhite', .008)
    z = [S.wing_lo(x, 2.56) for x in (11.24, 11.90)]
    hinge_open(f'GearDoor_Main_{T}', flip((11.24, 2.56, z[0]), s), (.66, 0, z[1] - z[0]), side_mesh(leaf, s), 'gear', 75, (0, s, -.3))
    z = [S.belly_z(x, 1.125) for x in (11.18, 11.85)]
    hinge_open(f'GearDoor_MainInner_{T}', flip((11.18, 1.125, z[0] + .004), s), (.67, 0, z[1] - z[0]), side_mesh(door_in.slab(.025, 'Bay'), s), 'gear', 112, (0, s, -1))
wing.extend(foil_panel(WP, ls(S.Y_FLAP, S.Y_AIL, 6), lambda y: hle(y) + G_, lambda y: hte(y) - G_, 12, tb, ends=(True, True)))
wing.extend(foil_panel(WP, ls(S.Y_AIL, 6.42 + G_, 4), lambda y: hle(y) + G_, S.wing_te, 14, tb))
wing.extend(foil_panel(WP, ls(6.42 + G_, S.Y_TIP, 4), S.wing_le, S.wing_te, 14, tb, le=True))
# flap actuator fairings
for y, x0, x1, r in ((5.12, 13.35, 14.85, .16), (2.35, 14.05, 15.1, .13)):
    loops = []
    for t in ls(0, 1, 13):
        x = x0 + (x1 - x0) * t
        k = max(.02, math.sin(math.pi * t ** .8) ** .75)
        z = S.wing_lo(min(x, hte(y) - .02), y) if x < hte(y) else S.wing_lo(hte(y) - .02, y) + (x - hte(y)) * .06
        loops.append([(x, y + r * k * 1.1 * math.cos(a), z + .02 + (r * k * math.sin(a) if math.sin(a) < 0 else .02 * math.sin(a))) for a in ls(0, 2 * math.pi, 13)[:-1]])
    loft(wing, loops, 'Skin2')
# wingtip formation light + nav light
box(wing, (13.1, S.Y_TIP - .005, S.wing_mid(13.1, S.Y_TIP)), (.22, .03, .035), 'NavL', .008)

fin = Mesh()
FP = lambda s, c, sd: S.fin_point(s, c, sd)
HC = S.rudder_hinge
SR = .02                                       # foot of the rudder
fin.extend(foil_panel(FP, ls(-.07, SR - .007, 3), lambda a: 0, lambda a: 1, 20, ('fin_out', 'fin_in'), le=True, ends=(False, True)))
fin.extend(foil_panel(FP, ls(SR - .007, 1, 14), lambda a: 0, lambda a: HC(a) - .003, 16, ('fin_out', 'fin_in'), le=True))
rud = foil_panel(FP, ls(SR, 1, 14), lambda a: HC(a) + .003, lambda a: 1, 8, ('fin_out', 'fin_in'), bulge=True)

SP = lambda y, x, sd: (x, y, S.stab_z(x, y, sd))
stab = foil_panel(SP, sorted(set(ls(S.Y_TAIL + .024, 2.3, 4)) | set(ls(2.4, S.Y_STAB, 11)) | {2.815}), S.stab_le, S.stab_te, 22, tb, le=True)

for sd in (1, -1):
    T, s = left_right(sd)
    w = Mesh().extend(side_mesh(wing, s))
    w.m = [('NavG' if s < 0 else 'NavR') if q == 'NavL' else q for q in w.m]
    build(f'Wing_{T}', w, 'Airframe', 40)
    build(f'Fin_{T}', side_mesh(fin, s), 'Airframe', 40)

    def control(name, a, b, mesh, lim, note, up=(0, 0, 1)):
        a, b = flip(a, s), flip(b, s)
        d = np.array(b, float) - np.array(a, float)
        if up == (0, 0, 1):
            d = d if d[1] < 0 else -d        # local +X points to the right wing: + rotation = trailing edge down
        node(name + '_hinge', 'Airframe', a, tuple(d), up)
        build(name, side_mesh(mesh, s), name + '_hinge', 40)
        RIG[name] = dict(axis='local X', min_deg=-lim, max_deg=lim, positive=note)

    te = 'trailing edge down'
    control(f'Aileron_{T}', *((hte(y), y, S.wing_mid(hte(y), y)) for y in (S.Y_FLAP, S.Y_AIL - .01)),
            foil_panel(WP, ls(S.Y_FLAP, S.Y_AIL - 2 * G_, 6), lambda y: hte(y) + G_, S.wing_te, 8, tb, bulge=True), 25, te)
    control(f'Flaperon_{T}', *((hte(y), y, S.wing_mid(hte(y), y)) for y in (2.32, S.Y_FLAP - .02)),
            foil_panel(WP, sorted(set(ls(2.3 + G_, S.Y_FLAP - 2 * G_, 8)) | {2.77, 2.95}), lambda y: hte(y) + G_, S.wing_te, 8, tb, bulge=True), 30, te)
    control(f'LEFlap_{T}', (hle(2.5), 2.5, S.wing_mid(hle(2.5), 2.5)), (hle(6.42), 6.42, S.wing_mid(hle(6.42), 6.42)),
            foil_panel(WP, ls(2.5 + G_, 6.42 - G_, 12), S.wing_le, hle, 8, tb, le=True), 35, 'leading edge UP (use negative to droop)')
    control(f'Stabilator_{T}', (16.55, S.Y_TAIL + .024, .012), (16.55, 4.4, .012), stab, 30, te)
    p0, p1 = S.fin_point(SR, HC(SR), 0), S.fin_point(1, HC(1), 0)
    control(f'Rudder_{T}', p0, p1, rud, 30, 'trailing edge right', up=(-1, 0, 0))
    # stabilator pivot shaft
    m = Mesh()
    tube(m, [(16.55, 1.7, .012), (16.55, S.Y_TAIL + .034, .012)], [.07, .07], 'MetalDark', 14)
    build(f'StabShaft_{T}', side_mesh(m, s), 'Airframe')

# ================================================================= engines
YC, HW = .655, .49
XN, ZN = XE - .02, {1: .28, -1: -.33}          # hinge lines of the upper and lower nozzle flaps, below and above the skin they carry on from
XI = 15.83                                     # where the inner faces begin
DROP = .018                                    # step down from the body to the flaps, which slide under it. Any closer and the two flicker through each other


def noz(sd):
    """Thrust-vectoring flap: sd +1 upper, -1 lower."""
    m = Mesh()
    ys = ls(YC - HW, YC + HW, 15)
    xe = lambda y: 16.50 + .37 * (1 - abs(y - YC) / HW)
    root = (lambda y: S.top(XE, y) - DROP) if sd > 0 else (lambda y: S.belly_z(XE, y) + DROP)
    tipz = .25 if sd > 0 else -.335
    # Ahead of the hinge the flap runs on under the body in an arc around the hinge line, so turning it opens no gap.
    # Bare metal, because it lies over the body's part of the paint sheet and its shading would be baked onto the body.
    zn = ZN[sd]
    rows = [[(XN - abs(root(y) - zn) * math.sin(math.radians(a)), y, zn + (root(y) - zn) * math.cos(math.radians(a))) for y in ys] for a in ls(45, 0, 10)]
    v, f = grid(rows)
    m.add(v, orient(v, f, lambda c: np.array([-.3, 0, sd])), 'MetalDark')
    arc = rows[:-1]; rows = []
    for t in ls(0, 1, 11):
        rows.append([(XN + (xe(y) - XN) * t, y,
                      root(y) + (tipz - root(y)) * t ** 1.9 ) for y in ys])
    v, f = grid(rows)
    ref = lambda c: np.array([0, 0, sd])
    m.add(v, orient(v, f, ref), 'Skin', 'top' if sd > 0 else 'bot')
    # inner face: convergent then divergent
    ir = []
    for t in ls(0, 1, 11):
        r = []
        for y in ys:
            x = XI + (xe(y) - XI) * t
            z = sd * S.lin(t, [0, .28, 1], [.36, .270, .265]) - .042
            r.append((x, y, z))
        ir.append(r)
    v, f = grid(ir)
    m.add(v, orient(v, f, lambda c: np.array([0, 0, -sd])), 'NozzleInner')
    rows = arc + rows
    ir = [ir[0]] * (len(rows) - len(ir)) + ir          # the sides also close the part ahead of the hinge
    for A, C, d in ((rows[-1], ir[-1], (1, 0, 0)), (rows[0], ir[0], (-1, 0, 0)),
                    ([r[0] for r in rows], [r[0] for r in ir], (0, -1, 0)), ([r[-1] for r in rows], [r[-1] for r in ir], (0, 1, 0))):
        v, f = grid([A, C])
        m.add(v, orient(v, f, lambda c, d=d: np.array(d, float)), 'SkinEdge')
    # stiffener seams on the inner face
    for y in ls(YC - HW + .12, YC + HW - .12, 5):
        box(m, (16.3, y, sd * .268 - .042), (.45, .012, .018), 'Hot')
    return m


eng = Mesh()
circ = lambda x, r: [(x, YC + r * math.cos(a), r * math.sin(a) + .0) for a in [math.pi * .75 - 2 * math.pi * k / 36 for k in range(36)]]


def sq(x, hw, hz):
    out = []
    for k in range(36):
        a = math.pi * .75 - 2 * math.pi * k / 36
        c, s_ = math.cos(a), math.sin(a)
        q = max(abs(c), abs(s_))
        out.append((x, YC + hw * c / q, hz * s_ / q))
    return out


loft(eng, [sq(XI, HW, .36), sq(15.70, HW, .36), [tuple(np.array(a) * .5 + np.array(b) * .5) for a, b in zip(sq(15.3, .45, .38), circ(15.3, .44))], circ(14.7, .45), circ(13.0, .45)],
     'Hot', (False, False), inward=True)
for x in np.arange(13.25, 14.3, .14):          # liner corrugations
    lathe(eng, (x, YC, 0), (1, 0, 0), [(0, .449), (.03, .425), (.06, .449)], 'NozzleInner', 36)
    eng.f[-72:] = [q[::-1] for q in eng.f[-72:]]
# turbine face, cone, flame holders
lathe(eng, (13.0, YC, 0), (1, 0, 0), [(.02, .45), (.02, .14)], 'Hot', 36)
eng.f[-36:] = orient(eng.v, eng.f[-36:], lambda c: np.array([1, 0, 0]))
lathe(eng, (13.02, YC, 0), (1, 0, 0), [(0, .15), (.12, .13), (.28, .07), (.36, 0)], 'MetalDark', 24)
for k in range(30):
    a = 2 * math.pi * k / 30
    c, s_ = math.cos(a), math.sin(a)
    r0, r1 = .14, .44
    pts = [(13.05, YC + r0 * c, r0 * s_), (13.05, YC + r1 * c, r1 * s_),
           (13.13, YC + r1 * math.cos(a + .13), r1 * math.sin(a + .13)), (13.13, YC + r0 * math.cos(a + .2), r0 * math.sin(a + .2))]
    eng.add(pts, orient(pts, [(0, 1, 2, 3)], lambda c: np.array([1, 0, 0])), 'MetalDark')
for r in (.20, .32):
    loops = [ring((13.45 + .025 * math.cos(b), YC, 0), (1, 0, 0), r + .018 * math.sin(b), 32) for b in [2 * math.pi * k / 6 for k in range(6)]]
    v, f = grid(loops + [loops[0]], close=True)
    cc = np.array([13.45, YC, 0])
    def out(c, r=r):
        d = c - cc
        q = np.array([0, d[1], d[2]])
        return d - q / np.linalg.norm(q) * r
    eng.add(v, orient(v, f, out), 'EngineGlow')
for k in range(8):
    a = 2 * math.pi * k / 8
    tube(eng, [(13.45, YC + .06 * math.cos(a), .06 * math.sin(a)), (13.45, YC + .44 * math.cos(a), .44 * math.sin(a))], [.012, .012], 'Hot', 6)
# side cheeks
for y, d in ((YC - HW - .004, 1), (YC + HW + .004, -1)):
    pts = [(15.68, y, -.47), (16.0, y, -.43), (16.46, y, -.31), (16.46, y, .22), (16.0, y, .35), (15.68, y, .39)]
    eng.add(pts, orient(pts, [tuple(range(6))], lambda c, d=d: np.array([0, d, 0.])), 'Hot')
    pts = [(x, y - d * .004, z) for x, y, z in pts]          # the other side; faces in the same place would be merged into one
    eng.add(pts, orient(pts, [tuple(range(6))], lambda c, d=d: np.array([0, -d, 0.])), 'Hot')

for sd in (1, -1):
    T, s = left_right(sd)
    build(f'Engine_{T}', side_mesh(eng, s), 'Airframe', 40)
    node(f'nozzle_{T}', 'Airframe', flip((XN, YC, 0), s))
    for nm, k in (('Upper', 1), ('Lower', -1)):
        node(f'Nozzle_{nm}_{T}_hinge', f'nozzle_{T}', flip((XN, YC, ZN[k]), s), (0, -1, 0))
        build(f'Nozzle_{nm}_{T}', side_mesh(noz(k), s), f'Nozzle_{nm}_{T}_hinge', 40)
        RIG[f'Nozzle_{nm}_{T}'] = dict(axis='local X', min_deg=-20, max_deg=20, positive='thrust deflected down (nose down)')
    node(f'Exhaust_{T}', f'nozzle_{T}', flip((16.35, YC, 0), s))

# ================================================================= canopy and cockpit
node('canopy', 'Airframe', (5.78, 0, 1.0), (0, -1, 0))
can = frame.slab(.03, 'CockpitDark', skip_center=True).both()
build('CanopyFrame', can, 'canopy')
g = glass.outer('Glass', uv=False)
build('CanopyGlass', g.both(), 'CanopyFrame', 180)
RIG['CanopyFrame'] = dict(axis='local X', open_deg=38)

ck = Mesh()             # left half of the tub, mirrored below
ins = lambda p: (min(max(p[0], 2.75), 5.45), p[1] * .84, .10)
rim = [(a, b) for a, b in frame.rim() if min(math.dist(frame.v[a][:2], q[:2]) for q in glass.v) > .025]
for a, b in rim:
    A, B_ = frame.v[a], frame.v[b]
    ck.add([A, B_, ins(B_), ins(A)], [(0, 1, 2, 3)], 'CockpitDark')
ck.add([(2.75, 0, .10), (5.45, 0, .10), (5.45, .44, .10), (2.75, .44, .10)], [(0, 1, 2, 3)], 'CockpitDark')
# side consoles with panels, knobs and switches
box(ck, (4.05, .375, .42), (1.35, .17, .10), 'Cockpit', .012)
rng = np.random.default_rng(22)
for k, x in enumerate(ls(3.52, 4.6, 6)):
    box(ck, (x, .375, .475), (.17, .145, .014), 'CockpitDark', .004)
    for i in range(3):
        for j in range(3):
            q = (x - .055 + i * .055, .33 + j * .045, .489)
            if rng.random() < .5:
                tube(ck, [q, (q[0], q[1], q[2] + .016)], [.009, .007], 'Rubber', 6, (False, True))
            else:
                box(ck, (q[0], q[1], q[2] - .002), (.022, .016, .010), 'Metal' if rng.random() < .4 else 'LightAmber')
cock = ck.both()
# glare shield and instrument panel
gs = []
for x, w, z in ((2.72, .10, .69), (2.95, .30, .745), (3.2, .40, .80), (3.42, .43, .835)):
    gs.append([(x, w * u, z - .10 * abs(u) ** 3) for u in ls(-1, 1, 11)])
v, f = grid(gs)
cock.add(v, orient(v, f, UP), 'Rubber')
v, f = grid([gs[-1], [(x - .03, y, z - .03) for x, y, z in gs[-1]]])
cock.add(v, orient(v, f, lambda c: np.array([1, 0, -.5])), 'Rubber')
tilt = Matrix.Rotation(math.radians(-14), 3, 'Y')
pn = lambda y, z: tuple(tilt @ Vector((0, y, z)) + Vector((3.36, 0, .56)))
box(cock, pn(0, 0), (.05, .80, .44), 'CockpitDark', .02, tilt)


def screen(y, z, w, h, mat, bez=.022):
    R = tilt
    box(cock, tuple(Vector(pn(y, z)) + R @ Vector((.028, 0, 0))), (.018, w + 2 * bez, h + 2 * bez), 'Cockpit', .006, R)
    c = Vector(pn(y, z)) + R @ Vector((.0385, 0, 0))
    q = [tuple(c + R @ Vector((0, a * w / 2, b * h / 2))) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    um = {'ScreenMain': 0, 'ScreenSide': 1, 'ScreenUp': 2}[mat]
    uvf = lambda x, yy, zz, c=c, R=R: ((um + .5 + (R.transposed() @ (Vector((x, yy, zz)) - c)).y / w * -.98) / 3, .5 + (R.transposed() @ (Vector((x, yy, zz)) - c)).z / h * .98)
    cock.add(q, orient(q, [(0, 1, 2, 3)], lambda c: np.array([1, 0, 0])), 'Screen', uvf)
    for i in range(5):
        for sy in (-1, 1):
            b = c + R @ Vector((0, sy * (w / 2 + .012), (i - 2) * h / 5.5))
            box(cock, tuple(b), (.008, .011, .016), 'Rubber', 0, R)


screen(0, .015, .21, .21, 'ScreenMain')
screen(.245, .03, .165, .165, 'ScreenSide')
screen(-.245, .03, .165, .165, 'ScreenSide')
screen(0, -.155, .165, .075, 'ScreenSide')
screen(.13, .175, .085, .06, 'ScreenUp')
screen(-.13, .175, .085, .06, 'ScreenUp')
# HUD: projector body, frame, combiner
box(cock, (3.22, 0, .84), (.30, .19, .10), 'CockpitDark', .02)
hud = [(3.14, -.105, .87), (3.14, .105, .87), (3.34, .10, 1.10), (3.34, -.10, 1.10)]
cock.add(hud, [(0, 1, 2, 3), (3, 2, 1, 0)], 'HudGlass')
for sgn in (1, -1):
    tube(cock, [(3.14, sgn * .108, .85), (3.34, sgn * .103, 1.10)], [.008, .006], 'CockpitDark', 6)
tube(cock, [(3.34, -.103, 1.10), (3.34, .103, 1.10)], [.006, .006], 'CockpitDark', 6)
# stick, throttle, centre pedestal, pedals
box(cock, (3.62, 0, .27), (.45, .16, .34), 'CockpitDark', .02)
tube(cock, [(3.92, -.33, .48), (3.92, -.33, .53), (3.905, -.325, .60), (3.90, -.32, .66)], [.030, .016, .022, .026], 'Rubber', 10)
box(cock, (3.90, .34, .525), (.12, .06, .08), 'Rubber', .02)
for sgn in (1, -1):
    box(cock, (3.02, sgn * .17, .28), (.03, .11, .15), 'Metal', .01, Matrix.Rotation(math.radians(30), 3, 'Y'))
# ejection seat
lean = Matrix.Rotation(math.radians(18), 3, 'Y')
box(cock, (4.32, 0, .34), (.50, .42, .22), 'CockpitDark', .03)
box(cock, (4.30, 0, .465), (.44, .38, .06), 'Seat', .025)
box(cock, (4.66, 0, .76), (.10, .40, .66), 'Seat', .03, lean)
box(cock, (4.77, 0, .76), (.14, .44, .86), 'CockpitDark', .02, lean)
box(cock, (4.80, 0, 1.13), (.13, .30, .22), 'Seat', .04, lean)
for sgn in (1, -1):
    tube(cock, [(4.72, sgn * .235, .34), (4.98, sgn * .235, 1.16)], [.018, .018], 'Metal', 8)
    box(cock, (4.86, sgn * .17, 1.20), (.10, .05, .16), 'Metal', .015, lean)
    box(cock, (4.32, sgn * .225, .43), (.36, .03, .09), 'Cockpit', .01)
    tube(cock, [(4.10, sgn * .05, .50), (4.07, sgn * .025, .545), (4.07, 0, .555)], [.009, .009, .009], 'Ejector', 6)
# avionics shelf behind the seat
box(cock, (5.22, 0, .55), (.46, .70, .80), 'CockpitDark', .05)
for y in (-.2, 0, .2):
    box(cock, (5.18, y, .97), (.30, .15, .06), 'Cockpit', .015)
build('Cockpit', cock, 'Airframe', 40)
node('PilotEye', 'Airframe', (4.20, 0, 1.14))

pl = Mesh()


def blob(m, c, r, mat, n=20, k=12, rot=None, cut=None):
    loops = [[(math.cos(p) * r[0] * math.cos(a), math.cos(p) * r[1] * math.sin(a), math.sin(p) * r[2]) for a in ls(0, 2 * math.pi, n + 1)[:-1]]
             for p in ls(-math.pi / 2 + .02, math.pi / 2 - .02, k)]
    R = rot or Matrix.Identity(3)
    return loft(m, [[tuple(R @ Vector(p) + Vector(c)) for p in l] for l in loops], mat)


blob(pl, (4.36, 0, 1.125), (.150, .122, .152), 'Helmet', 20, 12)
blob(pl, (4.318, 0, 1.13), (.125, .108, .088), 'Visor', 20, 9)
tube(pl, [(4.25, 0, 1.055), (4.185, 0, 1.035), (4.155, 0, 1.025)], [.058, .050, .032], 'Rubber', 14)
tube(pl, [(4.16, 0, 1.02), (4.15, .03, .93), (4.24, .10, .80), (4.32, .17, .66)], [.018] * 4, 'Rubber', 8)
blob(pl, (4.46, 0, .80), (.13, .19, .235), 'Suit', 14, 8, lean)
box(pl, (4.345, 0, .80), (.07, .25, .30), 'Vest', .03, lean)
tube(pl, [(4.45, 0, .95), (4.38, 0, 1.05)], [.065, .06], 'Suit', 10)
for sgn, hand in ((1, (3.93, .335, .585)), (-1, (3.915, -.325, .63))):
    tube(pl, [(4.47, sgn * .175, .93), (4.44, sgn * .235, .86), (4.33, sgn * .30, .68), (4.12, sgn * .315, .615), hand], [.055, .066, .052, .042, .030], 'Suit', 10)
    blob(pl, hand, (.05, .036, .042), 'Rubber', 10, 7)
    tube(pl, [(4.42, sgn * .09, .55), (4.12, sgn * .115, .60), (3.86, sgn * .13, .60), (3.55, sgn * .15, .40), (3.18, sgn * .17, .22)], [.085, .083, .068, .058, .045], 'Suit', 10)
    box(pl, (3.12, sgn * .17, .21), (.25, .085, .09), 'Rubber', .025, Matrix.Rotation(math.radians(-25), 3, 'Y'))
    tube(pl, [(4.60, sgn * .10, 1.0), (4.40, sgn * .10, .93), (4.33, sgn * .08, .78), (4.33, 0, .62)], [.012] * 4, 'Vest', 6)
build('Pilot', pl, 'Airframe', 50)

# ================================================================= landing gear
def wheel(m, c, r, w, hub, spokes):
    a = (0, 1, 0)
    prof = [(-w * .36, hub), (-w * .46, hub + .02), (-w * .5, r * .80), (-w * .43, r * .93), (-w * .30, r * .985)]
    for g_ in (-.18, 0, .18):
        prof += [(w * (g_ - .035), r), (w * (g_ - .025), r - .012), (w * (g_ + .025), r - .012), (w * (g_ + .035), r)]
    prof += [(w * .30, r * .985), (w * .43, r * .93), (w * .5, r * .80), (w * .46, hub + .02), (w * .36, hub)]
    lathe(m, c, a, prof, 'Tire', 28)
    for sg in (1, -1):
        lathe(m, c, (0, sg, 0), [(w * .10, .0), (w * .14, .05), (w * .16, hub * .45), (w * .10, hub * .55), (w * .14, hub * .85), (w * .36, hub)][::-1], 'GearWhite', 20)
        for k in range(spokes):
            t = 2 * math.pi * k / spokes
            p = (c[0] + math.cos(t) * hub * .34, c[1] + sg * w * .14, c[2] + math.sin(t) * hub * .34)
            tube(m, [p, (p[0], p[1] + sg * .022, p[2])], [.011, .011], 'MetalDark', 6, (sg < 0, sg > 0))


def plate(m, outline, thick, mat):
    """Flat plate: a closed outline of points, extruded by the vector `thick`, centred on the outline."""
    a = [tuple(np.array(p) - np.array(thick) / 2) for p in outline]
    b = [tuple(np.array(p) + np.array(thick) / 2) for p in outline]
    v, f = grid([a, b], close=True)
    c0 = np.mean(outline, axis=0)
    t = np.array(thick, float)
    m.add(v, orient(v, f, lambda c: (c - c0) - t * np.dot(c - c0, t) / np.dot(t, t)), mat)
    for q, sg in ((a, -1), (b, 1)):
        m.add(q, orient(q, [tuple(range(len(q)))], lambda c, sg=sg: t * sg), mat)
    return m


# Main leg: hangs from a tube along the lower corner of the body. Behind the leg's sleeve a sliding piston carries the axle.
GP, AX = S.MAIN_PIVOT, (11.77, 1.685, -1.98 + .47)
main = Mesh()
TY, TZ = GP[1], GP[2]
tube(main, [(10.98, TY, TZ), (11.965, TY, TZ)], [.036, .036], 'GearWhite', 12)
for x in (11.02, 11.93):
    tube(main, [(x - .02, TY, TZ), (x + .02, TY, TZ)], [.048, .048], 'MetalDark', 12)
leg = lambda t, dx=0, dy=0: (11.78 + dx, 1.352 + .098 * t + dy, -.72 - .84 * t)           # down the middle of the leg, t = 1 at the axle
for w in (-.062, .062):                                                                                # head: two cheeks, the side brace works between them
    x = 11.78 + w
    plate(main, [(x, 1.135, -.775), (x, 1.150, -.865), (x, 1.315, -.90), (x, 1.425, -.86), (x, 1.485, -.70), (x, 1.460, -.640), (x, 1.405, -.645), (x, 1.30, -.70)], (.046, 0, 0), 'GearWhite')
tube(main, [leg(.10), leg(.30), leg(.63)], [.080, .074, .070], 'GearWhite', 16)
tube(main, [leg(.60), leg(.645)], [.080, .080], 'MetalDark', 18)
tube(main, [leg(.62), leg(.90)], [.048, .048], 'Chrome', 14)
tube(main, [leg(.80), leg(1.09)], [.062, .060], 'GearWhite', 14)
tube(main, [(11.77, 1.455, AX[2]), (11.77, 1.60, AX[2])], [.050, .046], 'GearWhite', 14)
lathe(main, (11.77, 1.535, AX[2]), (0, 1, 0), [(0, .06), (0, .20), (.05, .20), (.05, .06)], 'MetalDark', 20)
tube(main, [(11.72, 1.45, -.67), (11.84, 1.45, -.67)], [.034, .034], 'MetalDark', 12)                               # ear that the side brace pulls on
# drag brace from the front of the tube to the foot of the sleeve
plate(main, [(11.04, 1.158, -.83), (11.11, 1.168, -.83), (11.73, 1.385, -1.19), (11.73, 1.392, -1.26), (11.68, 1.375, -1.27)], (0, .040, .014), 'GearWhite')
tube(main, [(11.08, 1.14, -.835), (11.08, 1.20, -.835)], [.03, .03], 'MetalDark', 10)
# torque links ahead of the leg
A, K, C = leg(.55, -.075), leg(.80, -.235), leg(1.03, -.070)
for w in (-.040, .040):
    plate(main, [(A[0], A[1] + w, A[2] + .035), (K[0] - .02, K[1] + w * .7, K[2] + .02), (K[0] - .01, K[1] + w * .7, K[2] - .03), (A[0], A[1] + w, A[2] - .035)], (0, .022, 0), 'GearWhite')
    plate(main, [(C[0], C[1] + w, C[2] + .035), (K[0], K[1] + w * .35, K[2] + .03), (K[0] - .02, K[1] + w * .35, K[2] - .02), (C[0], C[1] + w, C[2] - .035)], (0, .022, 0), 'GearWhite')
for q in (A, K, C):
    tube(main, [(q[0], q[1] - .058, q[2]), (q[0], q[1] + .058, q[2])], [.018, .018], 'MetalDark', 8)
# lock actuator and hoses
tube(main, [(11.655, 1.43, -.665), (11.655, 1.335, -.80)], [.026, .026], 'MetalDark', 10)
tube(main, [(11.655, 1.335, -.80), (11.655, 1.28, -.875)], [.014, .014], 'Chrome', 8)
tube(main, [leg(.10, .085, -.02), leg(.5, .088, -.02), leg(.75, .09, 0), leg(.98, .070, .02)], [.010] * 4, 'Rubber', 6)
tube(main, [leg(.10, .078, -.045), leg(.58, .078, -.045)], [.008] * 2, 'Chrome', 6)
mw = Mesh()
wheel(mw, AX, .47, .30, .245, 9)

NP, NA = S.NOSE_PIVOT, (5.768, 0, -1.98 + .325)
nose = Mesh()
nleg = lambda z, dx=0, dy=0: (5.832 + (z + .318) * .047 + dx, dy, z)
tube(nose, [nleg(-.33), nleg(-1.03)], [.060, .058], 'GearWhite', 18)
tube(nose, [nleg(-1.0), nleg(-1.045)], [.068, .068], 'MetalDark', 18)
tube(nose, [nleg(-1.03), nleg(-1.26)], [.041, .041], 'Chrome', 16)
for sgn in (1, -1):                                          # cone-shaped arms back to the pivots
    loops = []
    for t, h, z0 in ((0, .135, -.525), (.45, .10, -.525), (1, .055, -.525)):
        x0, x1 = 5.80 + .20 * t, 5.90 + .16 * t
        y = sgn * (.035 + .135 * t)
        loops.append([(x0, y, z0 + h), (x1, y, z0 + h * .9), (x1, y, z0 - h * .9), (x0, y, z0 - h)])
    loft(nose, loops, 'GearWhite')
    tube(nose, [(NP[0], sgn * .155, NP[2]), (NP[0], sgn * .218, NP[2])], [.055, .048], 'GearWhite', 12)
    tube(nose, [(NP[0], sgn * .212, NP[2]), (NP[0], sgn * .222, NP[2])], [.030, .030], 'MetalDark', 10)
    # fork leg
    loft(nose, [[(x + a, sgn * (y + b), z) for a, b in ((-w, -.016), (w, -.016), (w, .016), (-w, .016))] for x, y, z, w in ((5.790, .02, -1.262, .045), (5.790, .085, -1.272, .045), (5.788, .128, -1.310, .042), (5.786, .139, -1.38, .038), (5.775, .134, -1.56, .034), (5.768, .130, -1.70, .030))], 'GearWhite')
    # landing lights
    tube(nose, [nleg(-.94, -.005, sgn * .083), nleg(-.945, -.080, sgn * .083)], [.040, .066], 'MetalDark', 18, (True, False))
    lathe(nose, nleg(-.945, -.083, sgn * .083), (-1, 0, 0), [(-.018, .062), (.004, .040), (.010, 0)], 'LandingLight', 18)
    tube(nose, [nleg(-.94, .02, sgn * .03), nleg(-.94, .01, sgn * .083)], [.020, .020], 'GearWhite', 8)
    # steering cylinders behind the leg, meeting at the torque arm
    tube(nose, [(5.888, sgn * .098, -.690), (6.035, sgn * .062, -.945)], [.031, .031], 'GearWhite', 12)
    tube(nose, [(6.035, sgn * .062, -.945), (6.145, sgn * .030, -1.135)], [.016, .016], 'Chrome', 10)
    tube(nose, [(6.165, sgn * .045, -1.165), (5.815, sgn * .070, -1.262)], [.015, .018], 'GearWhite', 8)
box(nose, (5.900, 0, -.675), (.10, .23, .07), 'GearWhite', .012)
tube(nose, [(6.150, -.060, -1.150), (6.150, .060, -1.150)], [.020, .020], 'MetalDark', 10)
tube(nose, [(5.905, 0, -.70), (6.145, 0, -1.14)], [.009, .009], 'Rubber', 6)
tube(nose, [(NA[0], -.155, NA[2]), (NA[0], .155, NA[2])], [.028, .028], 'MetalDark', 12)
for sgn in (1, -1):
    tube(nose, [(NA[0], sgn * .138, NA[2]), (NA[0], sgn * .160, NA[2])], [.042, .042], 'GearWhite', 12)
NB = (5.735, 0, -.590)
plate(nose, [(5.765, 0, -.54), (5.735, 0, -.565), (5.720, 0, -.59), (5.735, 0, -.615), (5.765, 0, -.64)], (0, .05, 0), 'GearWhite')
tube(nose, [(5.735, -.040, -.59), (5.735, .040, -.59)], [.018, .018], 'MetalDark', 10)
box(nose, (5.725, 0, -.43), (.06, .07, .10), 'MetalDark', .008)
nw = Mesh()
wheel(nw, NA, .325, .185, .20, 8)

STEPS = 30
EASE = [S.smoothstep(k / STEPS) for k in range(STEPS + 1)]     # 0 stowed .. 1 down


def track_leg(name):
    RIG[name]['stowed_deg'] = RIG[name].pop('open_deg')
    RIG[name]['track'] = [RIG[name]['stowed_deg'] * (1 - e) for e in EASE]


def folding_brace(legname, F, Q, bend, r, ys=(0,), frame=0):
    """Two-link brace from hull point F to leg point Q; the knee folds towards `bend` as the leg retracts.
    With `frame`, the upper link is a V whose two arms reach that far to either side."""
    M = NODES[legname]
    F_, Q0, bd = B(F), B(Q), Vector((bend[1], bend[0], bend[2]))
    rots = [(M @ Matrix.Rotation(math.radians(a), 4, 'X') @ M.inverted()) for a in RIG[legname]['track']]
    qs = [R @ Q0 for R in rots]
    L = max((q - F_).length for q in qs) / 2 * 1.006

    def knee(q):
        d = q - F_
        p = bd - d.normalized() * bd.dot(d.normalized())
        return F_ + d / 2 + p.normalized() * math.sqrt(max(0, L * L - d.length_squared / 4))
    K0 = knee(Q0)
    D = lambda p: (p.y + CG, p.x, p.z)
    k0 = D(K0)
    up_, lo_ = Mesh(), Mesh()
    for y in ys:
        o = lambda p: (p[0], p[1] + y, p[2])
        if frame:
            for w in (-frame, frame):
                tube(up_, [(F[0], w, F[2]), (F[0] + (k0[0] - F[0]) * .55, w * .30, F[2] + (k0[2] - F[2]) * .55), o(k0)], [r * .8, r, r * .9], 'GearWhite', 8)
            tube(up_, [(F[0], -frame, F[2]), (F[0], frame, F[2])], [r * .9] * 2, 'GearWhite', 8)
        else:
            tube(up_, [o(F), o(k0)], [r, r * .9], 'GearWhite', 8)
        tube(up_, [(k0[0], k0[1] + y - r * 1.3, k0[2]), (k0[0], k0[1] + y + r * 1.3, k0[2])], [r * 1.25] * 2, 'MetalDark', 8)
        tube(lo_, [o(k0), o(Q)], [r * .8, r * .9], 'GearWhite', 8)
    for nm, par, at, mesh in (('BraceUpper', 'gear', F, up_), ('BraceLower', legname, Q, lo_)):
        node(f'{legname}_{nm}_pivot', par, at)
        build(f'{legname}_{nm}', mesh, f'{legname}_{nm}_pivot')
    ua, la, prev = [], [], [None, None]
    for R, q in zip(rots, qs):
        k = knee(q)
        a = (K0 - F_).rotation_difference(k - F_)
        b = R.to_quaternion().inverted() @ (K0 - Q0).rotation_difference(k - q)
        for i, (v, out) in enumerate(((a, ua), (b, la))):
            if prev[i] and prev[i].dot(v) < 0:
                v = -v
            prev[i] = v
            out.append(list(v))
    RIG[f'{legname}_BraceUpper'] = dict(track=ua)
    RIG[f'{legname}_BraceLower'] = dict(track=la)


for sd in (1, -1):
    T, s = left_right(sd)
    n = f'Gear_Main_{T}'
    hinge_open(n, flip(GP, s), flip(S.MAIN_AXIS, s), side_mesh(main, s), 'gear', S.MAIN_SWING, (0, s, .3))
    track_leg(n)
    folding_brace(n, flip((11.78, 1.085, -.255), s), flip((11.78, 1.45, -.67), s), (0, -s, .4), .026)
    node(f'Wheel_Main_{T}_axle', n, flip(AX, s), (0, -1, 0))
    build(f'Wheel_Main_{T}', side_mesh(mw, s), f'Wheel_Main_{T}_axle')
hinge_open('Gear_Nose', NP, (0, -1, 0), nose, 'gear', S.NOSE_SWING, (-1, 0, 0))
track_leg('Gear_Nose')
folding_brace('Gear_Nose', (5.25, 0, -.12), NB, (.2, 0, 1), .024, frame=.19)
node('Wheel_Nose_axle', 'Gear_Nose', NA, (0, -1, 0))
build('Wheel_Nose', nw, 'Wheel_Nose_axle')

# ================================================================= missiles
def missile(L, r, nose_len, mid, tail, body, dark, seeker, roll=45):
    """mid / tail fins: (x of root LE, root chord, tip chord, span from the body, sweep)."""
    m = Mesh()
    og = [(nose_len * t, r * math.sin(math.pi / 2 * t) ** .75) for t in ls(0, 1, 9)]
    og[0] = (0, r * .25 if seeker == 'Glass9' else .002)
    if seeker == 'Glass9':
        lathe(m, (0, 0, 0), (1, 0, 0), [(-.022, 0), (-.012, r * .2), (.0, r * .25)] + og[1:3], 'Visor', 16)
        lathe(m, (0, 0, 0), (1, 0, 0), og[2:] + [(L * .22, r)], dark, 16)
    else:
        lathe(m, (0, 0, 0), (1, 0, 0), og, dark, 16)
    st_ = L * .22 if seeker == 'Glass9' else nose_len
    bands = [st_, L * .42, L * .425, L * .70, L * .705, L - .03]
    for i, (a, b) in enumerate(zip(bands[:-1], bands[1:])):
        lathe(m, (0, 0, 0), (1, 0, 0), [(a, r), (b, r)], dark if i % 2 else body, 16)
    lathe(m, (0, 0, 0), (1, 0, 0), [(L - .03, r), (L, r * .82), (L - .01, r * .6), (L - .10, r * .35), (L - .10, 0)], 'MetalDark', 16)
    lathe(m, (0, 0, 0), (1, 0, 0), [(L * .5, r * 1.004), (L * .5 + .05, r * 1.004)], 'Ejector', 16)
    for x, rc, tc, sp, sw in (mid, tail):
        for k in range(4):
            a = math.radians(roll + 90 * k)
            d, t = Vector((0, math.cos(a), math.sin(a))), Vector((0, -math.sin(a), math.cos(a)))
            prof = [(0, 0), (sw, sp), (sw + tc, sp), (rc, 0)]
            P = []
            for sgn in (1, -1):
                for q, (dx, h) in enumerate(prof):
                    P.append(tuple(Vector((x + dx, 0, 0)) + d * (r * .96 + h) + t * sgn * (.0025 if q in (0, 3, 1, 2) else 0)))
            c = Vector((x + rc / 2, 0, 0)) + d * (r + sp / 2)
            m.add(P, orient(P, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)], tuple(c)), body)
    return m


amraam = missile(3.66, .089, .50, (1.95, .30, .06, .145, .24), (3.36, .20, .13, .145, .09), 'MissileBody', 'MissileNose', None)
winder = missile(3.02, .0635, .12, (.98, .22, .10, .055, .10), (2.70, .22, .16, .085, .08), 'MissileBody', 'MissileNose', 'Glass9')
k = 0
for sd in (1, -1):
    T, s = left_right(sd)
    for y, x, z in ((.21, 7.04, -.600), (.505, 6.93, -.650), (.80, 7.04, -.600)):
        k += 1
        node(f'AIM120_{k}_rail', 'Airframe', flip((x, y, z), s))
        build(f'AIM120_{k}', amraam.moved(lambda p: (p[0] + x, p[1] + y * s, p[2] + z)), f'AIM120_{k}_rail')
    p0 = (7.08, 1.40, -.45)
    node(f'AIM9X_{T}_rail', 'Airframe', flip(p0, s))
    build(f'AIM9X_{T}', winder.moved(lambda p: (p[0] + p0[0], p[1] + p0[1] * s, p[2] + p0[2])), f'AIM9X_{T}_rail')

# ================================================================= small fittings and decals
ft = Mesh()
for s in (1, -1):
    # air-data probes, side formation strips
    x = 1.55
    w = S.half_width(x)
    tube(ft, [(x + .14, s * (w * .93), -.03), (x + .06, s * (w + .05), -.045), (x - .10, s * (w + .062), -.045)], [.014, .011, .003], 'MetalDark', 8)
for x, z0 in ((6.55, None), (12.3, None)):
    zt = S.top(x, 0)
    ft.add(*(lambda P: (P, orient(P, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)], (x + .12, 0, zt + .05))))(
        [(x, .010, zt - .02), (x + .13, .006, zt + .13), (x + .22, .006, zt + .13), (x + .28, .010, zt - .02),
         (x, -.010, zt - .02), (x + .13, -.006, zt + .13), (x + .22, -.006, zt + .13), (x + .28, -.010, zt - .02)]), 'Skin2')
blob(ft, (12.9, 0, S.top(12.9, 0) - .01), (.07, .035, .045), 'NavR', 8, 5)
blob(ft, (11.6, 0, -.885), (.07, .035, .04), 'NavR', 8, 5)
build('Fittings', ft, 'Airframe')

dec = Mesh()


def decal(surface, u0, u1, v0, v1, cell, nu=8, nv=4, off=.004, ref=None):
    """surface(u, v) -> point; cell = (x0, y0, x1, y1) in the decal sheet, origin top-left, u to the right, v upwards."""
    P = [[np.array(surface(u, v), float) for u in ls(u0, u1, nu + 1)] for v in ls(v0, v1, nv + 1)]
    rows = []
    for j in range(nv + 1):
        r = []
        for i in range(nu + 1):
            a = P[j][min(i + 1, nu)] - P[j][max(i - 1, 0)]
            b = P[min(j + 1, nv)][i] - P[max(j - 1, 0)][i]
            n = np.cross(a, b)
            n /= np.linalg.norm(n)
            r.append(tuple(P[j][i] + n * off * (1 if np.dot(n, ref) > 0 else -1)))
        rows.append(r)
    lut = {}
    for j, r in enumerate(rows):
        for i, p in enumerate(r):
            lut[tuple(round(c, 6) for c in p)] = (cell[0] + (cell[2] - cell[0]) * i / nu, 1 - (cell[3] - (cell[3] - cell[1]) * j / nv))
    v, f = grid(rows)
    dec.add(v, orient(v, f, lambda c: np.array(ref, float)), 'Decal', lambda x, y, z: lut[(round(x, 6), round(y, 6), round(z, 6))])


STAR, CODE, SERIAL, BADGE = (0, 0, .5, .25), (.5, 0, 1, .25), (0, .25, .5, .375), (.5, .25, .75, .5)
NOSTEP, DANGER, RESCUE, NUM = (0, .375, .25, .4375), (.25, .375, .5, .5), (0, .4375, .25, .5), (.75, .25, 1, .375)
# insignia: upper left wing, lower right wing, both flanks. Read from behind (top) and ahead (bottom) as painted.
decal(lambda u, v: (12.75 - v, 5.0 - u, S.wing_up(12.75 - v, 5.0 - u)), -.62, .62, -.31, .31, STAR, 14, 8, .005, (0, 0, 1))
decal(lambda u, v: (12.75 - v, -5.0 - u * -1, S.wing_lo(12.75 - v, 5.0 - u)), -.62, .62, -.31, .31, STAR, 14, 8, .005, (0, 0, -1))


def flank(x, z, s):
    a = min((abs(S.nacelle(x, q)[2] - z), q) for q in ls(.58, 1, 200))[1]
    y = S.nacelle(x, a)[1]
    return (x, y * s, z)


for s in (1, -1):
    # viewed from the left side the nose is to the left, so text runs aft (+x); from the right it runs forward
    d = 1 if s > 0 else -1
    decal(lambda u, v: flank(13.98 + d * u, -.36 + v, s), -.34, .34, -.17, .17, STAR, 6, 6, .005, (0, s, 0))
    decal(lambda u, v: flank(6.62 + d * u, -.24 + v, s), -.16, .16, -.16, .16, BADGE, 4, 4, .005, (0, s, 0))

    def on_fin(u, v, s=s, d=d):
        p = S.fin_point(v, .0, 1)
        f_ = S.FIN
        le = f_['root_le'] + v * (f_['tip_le'] - f_['root_le'])
        te = f_['root_te'] + v * (f_['tip_te'] - f_['root_te'])
        q = S.fin_point(v, (15.0 + d * u - le) / (te - le), 1)
        return (q[0], q[1] * s, q[2])
    decal(on_fin, -.55, .55, .34, .53, CODE, 8, 4, .006, (0, s, 0))
    decal(on_fin, -.42, .42, .235, .305, SERIAL, 8, 2, .006, (0, s, 0))
    decal(on_fin, -.22, .22, .60, .75, BADGE, 6, 4, .006, (0, s, 0))

    def on_fore(u, v, s=s, d=d):
        x = 4.45 + d * u
        y = (S.half_width(x) - .22 * (.0 + v))
        return (x, y * s, S.top(x, y))
    decal(on_fore, -.24, .24, .10, .62, RESCUE, 6, 3, .004, (0, s, .6))
    for y in (3.4, 5.4):
        x = hte(y) + .2
        decal(lambda u, v: (x - v - .2867 * -u * 0, (y - u * (1 if s > 0 else -1)) * s, S.wing_up(x - v, y - u * (1 if s > 0 else -1))), -.22, .22, -.055, .055, NOSTEP, 3, 1, .005, (0, 0, 1))
build('Decals', dec, 'Airframe', 60)

# formation light strips: thin emissive patches hugging the skin
fl = Mesh()
lum = dec
dec = Mesh()
for s in (1, -1):
    decal(lambda u, v: (3.05 + u, s * (S.half_width(3.05 + u) * (.985 - .0) - v * .0 - (.11 - v) * .55), S._chine(3.05 + u) - (.13 - v)), 0, .55, 0, .07, (0, 0, 1, 1), 4, 1, .012, (0, s, 0))
    def fs(u, v, s=s):
        q = S.fin_point(.62 + v, .10 + u + v * .0, 1)
        return (q[0], q[1] * s, q[2])
    decal(fs, 0, .055, 0, .24, (0, 0, 1, 1), 1, 5, .006, (0, s, 0))
    decal(lambda u, v: (13.10 + u, s * (6.05 + v), S.wing_up(13.10 + u, 6.05 + v)), 0, .06, 0, .42, (0, 0, 1, 1), 1, 5, .005, (0, 0, 1))
dec.m = ['FormationLight'] * len(dec.m)
dec.uv = [None] * len(dec.uv)
build('FormationLights', dec, 'Airframe', 60)

for n, r in RIG.items():
    for kk, vv_ in r.items():
        if kk == 'track':
            continue
        bpy.data.objects[n][kk] = vv_
json.dump(RIG, open('rig.json', 'w'), indent=1)

if __name__ == '__main__':
    bpy.ops.wm.save_as_mainfile(filepath=sys.argv[1] if len(sys.argv) > 1 else '/tmp/f22.blend')
    dg = bpy.context.evaluated_depsgraph_get()
    tot = 0
    for o in bpy.data.objects:
        if o.type == 'MESH':
            t = sum(len(p.vertices) - 2 for p in o.data.polygons)
            tot += t
    print('triangles', tot, 'objects', len(bpy.data.objects))
