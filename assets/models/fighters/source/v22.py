"""Builds the V-22 Osprey in Blender's Python module. Usage: python v22.py out.blend

The outer shape is in v22shape.py, which says where its numbers come from. The nacelles are built as in level flight; the VTOL clip turns them upright."""
import math
import sys
import bpy
import bmesh      # after bpy, which brings it
import numpy as np
from mathutils import Matrix, Vector
from hull import Atlas, use


class Sheet(Atlas):
    """The usual rows. The nacelle's four sides lie beside the tailplane, in the corners that the wing leaves free."""

    def atlas(self, mode, x, y, z):
        if mode in ('nacO', 'nacI'):
            return x + 8.30, self.rows['top' if mode == 'nacO' else 'bot'] + 2.98 + 2.42 - z
        if mode in ('nacT', 'nacB'):
            return x + 8.30, self.rows['top' if mode == 'nacT' else 'bot'] + 5.10 + y - 6.40
        if mode == 'wbot':                                # the wing's underside lies ahead of its place, since the belly is as wide as the sponsons there
            y = abs(y); return x - 2.90, self.rows['bot'] + min(6.68, y if y > 1.78 else 3.56 - y)
        return super().atlas(mode, x, y, z)


ATLAS = Sheet(17.85, 6.70, (15.35, 0, 6.62), 1.95, right=False)
CG = 6.90
kit = use(ATLAS, CG)
import v22shape as F      # noqa: E402
from shape_tools import lin, rounded      # noqa: E402

END = F.LENGTH - .02
GROUND = F.GROUND
EYE = (2.32, -.56, .22)                                 # the commander sits on the right
# outlines of what is cut from the skin, seen from the side unless noted
SIDE_W = [(1.96, .51), (2.85, .51), (2.685, -.305), (1.985, -.285)]
QUARTER = [(1.89, .555), (1.897, -.255), (1.27, -.20), (1.55, .165)]
CHIN_W = [(1.295, -.455), (1.32, -.685), (1.42, -.685), (1.645, -.565), (1.645, -.495), (1.42, -.455)]
SHIELD = [(1.275, .035), (1.835, .035), (1.835, .835), (1.285, .855)]      # from above
ROOF_W = [(1.955, .43), (2.25, .42), (2.55, .52), (2.78, .74), (2.90, 1.07), (2.4, 1.02), (2.2, .974), (1.955, .868)]      # from above
SILL = [(1.20, -.24), (2.85, -.24)]                     # lower edge of the windows, for the cockpit script
CABIN_W = [(5.19, .19), (8.82, .19)]                    # middles of the cabin windows
MAIN = (8.25, 10.08, 1.38, -.86)                         # bay of a main wheel: from, to, inner edge, height of the door's hinge
NOSE = (1.02, 2.36, .30)
RAMP = (10.72, 12.98, 14.90, .86)                       # ramp and the door above it: hinge, joint, rear end, half width
FLOOR, CEIL = -1.34, .72


def in_cargo(p):
    return False


def field(x):
    """Negative inside the body, for the cockpit script."""
    P = np.array(F.row(max(x, .45)))[:, 1:]; k = int(np.argmax(P[:, 0])); up, lo = P[:k + 1], P[k:][::-1]
    return lambda y, z: np.where(np.abs(y) > P[k, 0], 1., np.maximum(z - np.interp(np.abs(y), up[:, 0], up[:, 1]), np.interp(np.abs(y), lo[:, 0], lo[:, 1]) - z))


def main():
    import parts as P
    from parts import (Decals, Mesh, RIG, UP, Wound, add_skin, blob, box, build, flip, foil_panel, folding_brace, grid, hinge_open, lathe, left_right, loft, ls, merged,
                       node, orient, piston, ring, side_mesh, swing, track_leg, tube, wheel, NODES)
    from kit import B
    from mathutils.geometry import tessellate_polygon
    bpy.ops.wm.read_factory_settings(use_empty=True)
    node('Osprey'); node('Airframe', 'Osprey'); node('gear', 'Airframe')
    vec = lambda *q: (lambda c: np.array(q, float))

    def sheet_(m, rows, ref, mat, close=False):
        v, f = grid(rows, close=close); m.add(v, orient(v, f, ref), mat)

    # ---------------------------------------------------------------- body
    skin = Wound(); rows = [F.row(x) for x in F.STATIONS]; C = np.cumsum(F.COUNT)
    up_mid, low_mid = C[0] + 6, C[6] + 5
    zs = np.array([[r[up_mid][2], r[low_mid][2]] for r in rows]); X = np.array(F.STATIONS)

    def view(c):
        return 'top' if c[2] > np.interp(c[0], X, zs[:, 0]) else 'bot' if c[2] < np.interp(c[0], X, zs[:, 1]) else 'side'
    skin.sheet(rows, view); hull = Mesh()
    tipz = -.97; r0 = rows[0]; v = [(F.NOSE_X, 0, tipz)] + r0; hull.add(v, orient(v, [(0, i + 1, i + 2) for i in range(len(r0) - 1)], vec(-1, 0, 0)), 'Skin', 'side')
    out, above = (lambda c, n: n.y > .2), (lambda c, n: n.z > .12)
    panes = {'side': skin.cut(rounded(SIDE_W, .0, .05), 'xz', out), 'quarter': skin.cut(rounded(QUARTER, .0, .045), 'xz', out), 'chin': skin.cut(rounded(CHIN_W, 0, .03), 'xz', out),
             'shield': skin.cut(rounded(SHIELD, 0, .045), 'xy', above), 'roof': skin.cut(rounded(ROOF_W, 0, .07), 'xy', above)}
    cw, holes = [], []
    for i, (x, z) in enumerate(CABIN_W):
        q = [(x + .185 * math.cos(a), z + .185 * math.sin(a)) for a in ls(0, 2 * math.pi, 25)[:-1]]; cw.append(skin.cut(q, 'xz', lambda c, n: n.y > .3))
    main_door = skin.cut_box((MAIN[0], MAIN[2], -1.9), (MAIN[1], 2.7, MAIN[3]))
    nose_door = skin.cut([(NOSE[0], -.02), (NOSE[0], NOSE[2]), (NOSE[1], NOSE[2]), (NOSE[1], -.02)], 'xy', lambda c, n: n.z < -.3 and c.z < -1.1)
    below = lambda c, n: n.z < -.1 and c.x > 10
    ramp = skin.cut([(RAMP[0], -.02), (RAMP[0], RAMP[3]), (RAMP[1], RAMP[3]), (RAMP[1], -.02)], 'xy', below)
    upper = skin.cut([(RAMP[1], -.02), (RAMP[1], RAMP[3]), (RAMP[2], RAMP[3] - .04), (RAMP[2], -.02)], 'xy', below)
    rest = skin.rest(); hull.extend(rest)

    lining = Mesh(); glass = Mesh()                      # inner side of the cockpit's shell, since the game draws only the front of a face
    for f, n in zip(rest.f, rest.n):
        c = np.mean([rest.v[i] for i in f], axis=0)
        if .22 < c[0] < 3.2 and c[2] > -.75 or 3.2 < c[0] < 15.0 and c[2] > -1.3:
            lining.add([tuple(np.array(rest.v[i]) - (.028 if c[0] < 3.2 else .045) * np.array(m)) for i, m in zip(f, n)], [tuple(range(len(f)))[::-1]], 'CockpitDark' if c[0] < 3.2 else 'Bay')
    for name, p in [*panes.items(), ('c0', cw[0]), ('c1', cw[1])]:
        centre = False
        glass.extend(p.outer('Glass', uv=False)); iv = [tuple(np.array(a) - .040 * np.array(b)) for a, b in zip(p.v, p.n)]
        for a, b in p.rim(centre):                      # depth of the frame round the pane, and a dark seal
            lining.add([p.v[a], p.v[b], iv[b], iv[a]], [(0, 1, 2, 3)], 'CockpitDark')
        lift = [tuple(np.array(a) + .0015 * np.array(b)) for a, b in zip(p.v, p.n)]
        for a, b in p.rim(centre):
            tube(lining, [lift[a], lift[b]], [.0095, .0095], 'Rubber', 5, (False, False))
    on = lambda x, z, d=0.: (x, F.half(x, z) + d, z)
    for q in ([(1.97, .115), (2.40, .115), (2.77, .115)], [(2.40, .115), (2.40, -.10), (2.40, -.295)], [(2.05, .04), (2.32, .04), (2.32, -.14), (2.05, -.14), (2.05, .04)]):      # bars of the sliding pane in the side window
        q = [tuple(np.array(a) + (np.array(b) - np.array(a)) * t) for a, b in zip(q, q[1:]) for t in ls(0, 1, 4)]
        tube(lining, [on(x, z, .004) for x, z in q], [.013] * len(q), 'Skin2', 6)

    # floors, bulkheads, bays
    ins = Mesh(); W = .96
    sheet_(ins, [[(x, 0, FLOOR), (x, W + .1, FLOOR)] for x in ls(3.05, RAMP[0], 10)], UP, 'Bay')
    sheet_(ins, [[(x, y, z) for y, z in ((W, max(FLOOR, F.low(x, W) + .05)), (W, CEIL - .15), (W - .15, CEIL), (0, CEIL))] for x in ls(3.05, 10.6, 10) + ls(10.9, 12.4, 6)], lambda c: np.array([0, -c[1], .1 - c[2]]), 'Bay')
    sheet_(ins, [[(x, y, z - lin(x, [12.4, 14.9], [0, .02])) for y, z in ((W - .06, lin(x, [12.4, 14.9], [CEIL - .3, .60])), (0, lin(x, [12.4, 14.9], [CEIL, .72])))] for x in ls(12.4, 14.9, 5)], vec(0, 0, -1), 'Bay')
    for x, d, top_ in ((3.05, 1, CEIL), (3.02, -1, .74)):
        q = [(x, 0, FLOOR - .1), (x, W + .16, FLOOR - .1), (x, W + .16, top_ - .35), (x, .66, top_), (x, 0, top_)]; ins.add(q, orient(q, [tuple(range(5))], vec(d, 0, 0)), 'Bay' if d > 0 else 'CockpitDark')
    for x in ls(3.6, 10.4, 12):                          # frames of the cabin
        tube(ins, [(x, W - .01, FLOOR), (x, W - .01, CEIL - .16), (x, W - .16, CEIL - .02), (x, 0, CEIL - .02)], [.025] * 4, 'Bay', 6)
    for x in ls(3.7, 10.0, 12):                          # folding seats along the wall
        box(ins, (x, W - .30, FLOOR + .42), (.44, .40, .035), 'Seat', .01); box(ins, (x, W - .09, FLOOR + .80), (.44, .03, .62), 'Seat', .01); tube(ins, [(x, W - .48, FLOOR + .41), (x, W - .48, FLOOR)], [.012, .012], 'Metal', 6)
    for z in (CEIL - .10, CEIL - .16):
        tube(ins, [(3.3, .55, z), (12.0, .55, z)], [.018, .018], 'MetalDark' if z > CEIL - .12 else 'Chrome', 6)
    for x in ls(4.2, 11.6, 6):
        box(ins, (x, .20, CEIL - .02), (.30, .10, .02), 'LightAmber', .004)
    # wheel bays
    x0, x1, y0, zh = MAIN; y0 -= .09; zt = -.50
    wall = lambda x: [(x, y - .02, z) for _, y, z in F.row(x) if zh - .01 < z < zt and y > y0 + .02]
    sheet_(ins, [[(x, y0, -1.52), (x, y0, zt)] for x in ls(x0, x1, 5)], vec(0, 1, 0), 'BayDark'); sheet_(ins, [[(x, y0, zt), (x, F.half(x, zt) - .02, zt)] for x in ls(x0, x1, 9)], vec(0, 0, -1), 'BayDark')
    sheet_(ins, [[(x, F.half(x, z) - .02, z) for z in ls(zh, zt, 5)] for x in ls(x0, x1, 9)], vec(0, -1, 0), 'BayDark')
    for x, d in ((x0, 1), (x1, -1)):
        q = [(x, y0, -1.52), (x, y0, zt), *[(x, F.half(x, z) - .012, z) for z in ls(zt, -1.12, 8)], *[(x, y, F.low(x, y) + .012) for y in (F.half(x, -1.12) - .1, F.half(x, -1.12) - .3)]]; ins.add(q, orient(q, [tuple(range(len(q)))], vec(d, 0, 0)), 'BayDark')
    for x in ls(x0 + .2, x1 - .2, 6):
        box(ins, (x, y0 + .02, -1.0), (.035, .04, .95), 'BayDark', .005)
    for z, m_ in ((-.62, 'Chrome'), (-.68, 'Rubber'), (-1.3, 'Chrome')):
        tube(ins, [(x0 + .03, y0 + .05, z), (x1 - .03, y0 + .05, z)], [.012, .012], m_, 6)
    x0, x1, w_ = NOSE; zt = -.76
    sheet_(ins, [[(x, 0, zt), (x, w_, zt), (x, w_, F.low(x, w_) + .004)] for x in ls(x0, x1, 7)], lambda c: np.array([0, -c[1], -.4 if c[2] > zt - .05 else 0]), 'BayDark')
    for x, d in ((x0, 1), (x1, -1)):
        q = [(x, 0, zt), (x, w_, zt), (x, w_, F.low(x, w_)), (x, 0, F.low(x, 0))]; ins.add(q, orient(q, [(0, 1, 2, 3)], vec(d, 0, 0)), 'BayDark')
    # sides of the opening at the back
    sheet_(ins, [[(x, RAMP[3] + (0 if x < 14.8 else -.04), F.low(x, RAMP[3]) + .003), (x, W, FLOOR if x < 11.1 else max(FLOOR, F.low(x, RAMP[3]) + .10))] for x in ls(RAMP[0], RAMP[2], 12)], vec(0, -1, .6), 'Bay')
    sheet_(ins, [[(x, W - .02, max(FLOOR, F.low(x, RAMP[3]) + .08)), (x, W - .02, CEIL - .1)] for x in ls(RAMP[0], RAMP[2], 8)], vec(0, -1, 0), 'Bay')
    sheet_(ins, [[(RAMP[0], y, FLOOR), (RAMP[0], y, F.low(RAMP[0], y) + .002)] for y in (0, .4, RAMP[3])], vec(1, 0, 0), 'Bay')
    q = [(14.9, 0, F.low(14.9, 0)), (14.9, .82, F.low(14.9, .82)), (14.9, .82, .72), (14.9, 0, .72)]; ins.add(q, orient(q, [(0, 1, 2, 3)], vec(-1, 0, 0)), 'Bay')
    whole = hull.both().extend(ins.both())
    q = rows[-1]; q = q + [(x, -y, z) for x, y, z in q[-2:0:-1]]; whole.add(q, orient(q, [tuple(range(len(q)))], vec(1, 0, 0)), 'SkinEdge')
    build('Hull', whole, 'Airframe', 38)
    fr = lining.both()
    tube(fr, [(x, 0, F.top(x, 0) + .003) for x in ls(1.25, 1.85, 6)], [.022] * 6, 'Skin2', 8)
    build('CanopyFrame', fr, 'Airframe', 40); build('CanopyGlass', glass.both(), 'Airframe', 40)

    # ---------------------------------------------------------------- wing with two flaps on each side
    G = .008; WP = lambda y, x, sd: F.wing(y, x, sd); tb, tw = ('top', 'bot'), ('top', 'wbot')
    wing = foil_panel(WP, sorted({1.0, 1.29, *ls(1.5, 6.4, 11), F.TIP}), F.wing_le, lambda y: F.hinge(y), 26, tw, le=True)
    FL = {'Flap': (1.36, F.SPLIT - .02), 'Flaperon': (F.SPLIT + .02, 6.30)}
    # what stands behind the hinge line between the flaps and the body, and at the tip
    for a, b in ((1.0, FL['Flap'][0] - G), (FL['Flaperon'][1] + G, F.TIP)):
        wing.extend(foil_panel(WP, ls(a, b, 3), lambda y: F.hinge(y), F.wing_te, 8, tw))
    ice = Mesh()                                         # rubber strip along the leading edge
    for sd in (1, -1):
        rows_ = []
        for y in ls(1.30, 6.0, 14):
            r = []
            for t in ls(0, 1, 6):
                x = F.wing_le(y) + .10 * t * t + 1e-4; p, q = np.array(WP(y, x, 1)), np.array(WP(y, x, -1)); m_ = (p + q) / 2; k = np.array(WP(y, x, sd)); r.append(tuple(k + np.array([-.0035 * (1 - t), 0, sd * .0035 * min(1, 3 * t)])))
            rows_.append(r)
        sheet_(ice, rows_, vec(-1, 0, sd * .8), 'Rubber')
    # fairing with a round air inlet between wing and nacelle
    far = Mesh(); FY, FZ = 6.46, 1.76; prof = [(5.21, .355, 1.0), (5.17, .385, 1.0), (5.18, .415, 1.0), (5.28, .445, 1.0), (5.6, .465, 1.0), (6.1, .455, .95), (6.8, .40, .9), (7.5, .26, .8), (8.0, .10, .6)]
    loops = [[(x, FY + r * .86 * math.cos(a), FZ + .02 * (x - 5) + r * k * 1.12 * math.sin(a)) for a in ls(0, 2 * math.pi, 29)[:-1]] for x, r, k in prof]
    v, f = grid(loops, close=True); mid_ = lambda c: np.array([-.8 if c[0] < 5.0 else 0, c[1] - FY, c[2] - FZ]); add_skin(far, v, orient(v, f, mid_), lambda c: 'top' if c[2] > FZ + .1 else 'wbot')
    lathe_in = [[(5.21 + d, FY + r * .86 * math.cos(a), FZ + r * 1.12 * math.sin(a)) for a in ls(0, 2 * math.pi, 29)[:-1]] for d, r in ((0, .355), (.06, .345), (.115, .34))]
    v, f = grid(lathe_in, close=True); far.add(v, orient(v, f, lambda c: np.array([0, FY - c[1], FZ - c[2]])), 'DuctDark'); q = lathe_in[-1]; far.add(q, orient(q, [tuple(range(len(q)))], vec(-1, 0, 0)), 'DuctDark')
    for a in ls(0, math.pi, 5)[:-1]:
        tube(far, [(5.285, FY + .28 * math.cos(a), FZ + .36 * math.sin(a)), (5.285, FY - .28 * math.cos(a), FZ - .36 * math.sin(a))], [.012, .012], 'MetalDark', 6)
    wing.extend(ice).extend(far)
    # spindle that carries the nacelle
    tube(wing, [(F.PIVOT[0], 6.4, F.PIVOT[2]), (F.PIVOT[0], 7.2, F.PIVOT[2])], [.30, .30], 'MetalDark', 24)
    ts = ls(0, 1, 9)
    flaps = {n: foil_panel(WP, ls(a + G, b - G, 9), lambda y: F.hinge(y) + G, F.wing_te, 10, tw, bulge=True) for n, (a, b) in FL.items()}
    hang = Mesh()                                        # hinge brackets under the wing
    for y in (1.75, 3.3, 4.6, 5.8):
        x = F.hinge(y); z = WP(y, x - .10, -1)[2]; loft(hang, [[(x - .55, y + d, z + .02 + .08 * abs(k)), (x - .1, y + d * 1.4, z - .10), (x + .28, y + d, z - .05), (x + .1, y + d, z + .10)][::1] for d, k in ((-.022, 1), (.022, 1))], 'Skin2')
    wing.extend(hang)

    # ---------------------------------------------------------------- tail: thick tailplane, two fins
    tp = lambda y, x, sd: (x, y, F.PLANE[2] + .37 * F.airfoil((x - F.PLANE[0]) / (F.PLANE[1] - F.PLANE[0]), sd)); EH = 16.98
    tail = foil_panel(tp, [0, .5, 1.0, 1.5, 2.1, F.PLANE[3]], lambda y: F.PLANE[0], lambda y: EH, 18, tb, le=True)
    tail.extend(foil_panel(tp, [0, .5, .96], lambda y: EH, lambda y: F.PLANE[1], 5, tb))
    elev = foil_panel(tp, [1.02, 1.6, 2.2, F.PLANE[3] - .10], lambda y: EH + G, lambda y: F.PLANE[1], 7, tb, bulge=True)
    fz0 = lambda x: float(np.interp(x, [15.74, 17.60], [0, .12])); fz1 = lambda x: float(np.interp(x, [16.50, 17.65], [3.55, 3.47]))

    def fin_t(x, z):
        a, b = F.fin_front(z), F.fin_back(z); c = b - a; t = np.clip((x - a) / c, 0, 1); return F.FIN_T * .5 * (.75 + .25 * min(1, c / 2.2)) * (F.airfoil(t, 1) - F.airfoil(t, -1)) / .92 + .006
    FP = lambda z, x, sd: (x, F.FIN_Y + sd * fin_t(x, z), z)
    fu = ('fin', 'finR'); rh = lambda z: float(np.interp(z, [1.76, 3.33], [17.08, 17.20]))
    fin = foil_panel(FP, [.02, .3, .6, .87, 1.2, 1.55, 1.76 - G], F.fin_front, F.fin_back, 22, fu, le=True)
    fin.extend(foil_panel(FP, [1.76 - G, 2.1, 2.5, 2.9, 3.33 + G], F.fin_front, lambda z: rh(z) - G, 18, fu, le=True))
    fin.extend(foil_panel(FP, [3.33 + G, 3.45, 3.53], F.fin_front, F.fin_back, 22, fu, le=True))
    rud = foil_panel(FP, [1.76, 2.2, 2.7, 3.33 - G], lambda z: rh(z) + G, F.fin_back, 6, fu, bulge=True)
    for z in (.42, 1.13, 2.25, 2.85, 3.38):                 # static dischargers
        tube(fin if z < 1.7 or z > 3.33 else rud, [(17.6, F.FIN_Y, z), (17.86, F.FIN_Y, z - .01)], [.008, .004], 'MetalDark', 5)
    blob(fin, (16.70, F.FIN_Y, 3.555), (.10, .045, .055), 'NavR', 12, 7)

    # ---------------------------------------------------------------- nacelle
    nac = lambda a, u, b: F.nac(a, u, b); N = 72
    AA = [-2.40, -2.25, -2.05, -1.80, -1.55, -1.42, -1.25, -1.10, -.85, -.6, -.35, -.1, .15, .4, .65, .9, 1.1, 1.25, 1.36, 1.45, 1.52, 1.57, 1.60, F.COWL]
    body = Mesh()

    def nac_skin(m, loops, flat=None):
        v, f = grid(loops, close=True); mid = [np.mean(l, axis=0) for l in loops]; f = orient(v, f, lambda c: (lambda i: c - mid[i])(int(np.argmin([abs(c[0] - q[0]) for q in mid]))))
        for q in f:
            p = [np.array(v[i]) for i in q]; n_ = np.cross(p[1] - p[0], p[2] - p[0]); n_ /= np.linalg.norm(n_) + 1e-9
            mode = ('nacO' if n_[1] > 0 else 'nacI') if abs(n_[1]) > .62 else ('nacT' if n_[2] > 0 else 'nacB'); m.f.append(tuple(i + len(m.v) for i in q)); m.m.append('Skin'); m.n.append(None); m.uv.append(mode)
        m.v += [tuple(p) for p in v]
    rounding = lambda a: .11 * (1 - math.sqrt(max(0, 1 - max(0, (a - 1.42) / .20) ** 2)))
    ringed = lambda a, eng=True, d=0.: [nac(a, u, b) for u, b in F.nacelle_ring(a, N, eng, d)]

    def cowl_ring(a):
        """The full outline, with the engine's front edge rounded off."""
        full, own = F.nacelle_ring(a, N, True), F.nacelle_ring(min(a, F.COWL), N, False); k = rounding(a); c = np.array([0, .80]); p = []
        for q in full:
            on_engine = q[1] > .62; d = c - q; p.append(q + d / np.linalg.norm(d) * k * (1 if on_engine else max(0, (q[1] - .40) / .22)))
        return [nac(a, u, b) for u, b in p]
    nac_skin(body, [cowl_ring(a) for a in AA])
    # the gearbox's own neck runs through behind the engine's front and on to the collar
    nk = [1.30, 1.62, 1.75, 1.9, 2.05, F.COLLAR]; nac_skin(body, [ringed(a, a > 9, .003 if a < 1.7 else 0) for a in nk])
    # front of the engine with its round intake
    lip = [np.array(p) for p in cowl_ring(F.COWL)]; ex = F.PIVOT[0] - F.COWL; RC, RI = .90, .285
    outer = [(p[1] - F.PIVOT[1], F.PIVOT[2] - p[2]) for p in lip]; outer = [q for q in outer if q[1] > .42]; hole = [(RI * math.cos(a), RC + RI * math.sin(a)) for a in ls(0, 2 * math.pi, 33)[:-1]]
    if outer[0][0] < outer[-1][0]:
        outer = outer[::-1]
    outer.sort(key=lambda q: math.atan2(q[1] - RC, q[0])); flatp = outer + hole
    tri = tessellate_polygon([[Vector((u, b, 0)) for u, b in outer], [Vector((u, b, 0)) for u, b in hole]]); v = [(ex, F.PIVOT[1] + u, F.PIVOT[2] - b) for u, b in flatp]
    body.add(v, orient(v, [tuple(t) for t in tri], vec(-1, 0, 0)), 'Skin2')
    ic = (ex, F.PIVOT[1], F.PIVOT[2] - RC); lathe(body, ic, (-1, 0, 0), [(-.05, RI + .055), (.03, RI + .045), (.055, RI + .02), (.05, RI - .005), (.0, RI - .02), (-.6, RI - .05)], 'MetalDark', 36)
    lathe(body, ic, (1, 0, 0), [(.6, 0), (.6, RI)], 'DuctDark', 28); lathe(body, ic, (-1, 0, 0), [(-.6, .17), (-.2, .16), (-.03, .11), (.03, .05), (.045, 0)], 'MetalDark', 24)
    # exhaust: the skin turns in at the rear end, and the duct is dark inside
    R0 = np.array(ringed(-2.40)); mid = R0.mean(0); inner = [tuple(p + (mid - p) / np.linalg.norm(mid - p) * .035) for p in R0]; deep = [(p[0] - .75, p[1], p[2]) for p in inner]
    sheet_(body, [[tuple(p) for p in R0], inner], vec(1, 0, 0), 'SkinEdge', True); v, f = grid([inner, deep], close=True); body.add(v, orient(v, f, lambda c: np.array([0, mid[1] - c[1], mid[2] - c[2]])), 'Hot'); body.add(deep, orient(deep, [tuple(range(N))], vec(1, 0, 0)), 'Hot')
    for k in (-.3, 0, .3):                               # vanes that hide the hot turbine
        box(body, (mid[0] - .10, mid[1], mid[2] + k), (.16, .50, .018), 'Hot')
    # collar and small parts
    lathe(body, nac(F.COLLAR, 0, 0), (-1, 0, 0), [(0, .54), (.02, .545), (.04, .54), (.04, 0)], 'MetalDark', 48)

    def side_at(a, b, sgn, d=0.):                       # point on the nacelle's side
        q = F.nacelle_ring(a, 180); q = q[(q[:, 0] * sgn > .05)]; i = np.argsort(q[:, 1]); return nac(a, sgn * (float(np.interp(b, q[i, 1], np.abs(q[i, 0]))) + d), b)
    # cooling inlets on the back, as on both sides of the ridge in the drawing: a scoop with a dark mouth
    for u in (-.26, .30):
        a0, a1 = 1.98, 1.35; rows_ = []
        for t in ls(0, 1, 7):
            a = a0 + (a1 - a0) * t; w_, h = .13 * (1 - t) ** .6 + .004, .10 * (1 - t) ** .8 + .002; q = F.nacelle_ring(min(a, 1.6), 180); q = q[q[:, 1] < .0]; i = np.argsort(q[:, 0])
            rows_.append([nac(a, u + w_ * k, float(np.interp(u + w_ * k, q[i, 0], q[i, 1])) + .012 - h * (1 - k ** 4)) for k in ls(-1, 1, 9)])
        sheet_(body, rows_, vec(.2, 0, 1), 'Skin2'); q = rows_[0]; body.add(q, orient(q, [tuple(range(9))], vec(-1, 0, 0)), 'DuctDark')
    # fin with a sensor on the back, seen in the side photographs
    q = [nac(-.30, 0, -.50), nac(-.60, 0, -.80), nac(-.68, 0, -.80), nac(-1.45, 0, -.12)]; loft(body, [[(x, y + d * k, z) for (x, y, z), k in zip(q, (1, .5, .5, 1))] for d in (-.16, .16)], 'Skin2')
    for a, b, sgn, w_, h in ((.55, .95, 1, .20, .09), (-.35, .95, 1, .24, .10), (.9, .95, -1, .18, .09)):      # louvres
        for k in range(4):
            p = side_at(a - k * .055, b, sgn, .002); box(body, p, (.022, .012, h * 2), 'DuctDark')
    for a, b in ((1.15, .1),):
        p = side_at(a, b, 1, .0); blob(body, p, (.07, .035, .035), 'NavR', 12, 7)
    # grille of the cooler and an open bay near the rear end
    p = side_at(-1.62, .55, 1, -.02); box(body, p, (.42, .07, .30), 'DuctDark', .02)

    # ---------------------------------------------------------------- rotor
    A = np.array([-1., 0, 0]); HUB = np.array(nac(F.ROTOR_AT, 0, 0)); hub, blades = Mesh(), Mesh(); at_ = lambda a: tuple(np.array(nac(a, 0, 0)))
    lathe(hub, nac(0, 0, 0), (-1, 0, 0), [(F.COLLAR + .045, .10), (F.COLLAR + .05, .505), (F.COLLAR + .08, .52), (2.45, .515), (2.65, .49), (2.80, .445), (2.93, .37), (3.05, .27), (3.13, .165), (3.18, .08), (F.SPINNER, 0)], 'Composite', 44)
    for k in range(3):
        th = math.radians(90 + 120 * k); u = np.array([0, math.cos(th), math.sin(th)]); w = np.cross(A, u)

        def sec(r, chord, th_, tw, ahead=.36, n=10):
            """Section of a blade: chord across the turning direction, its front raised by the twist."""
            up_ = [.5 * (1 - math.cos(math.pi * i / n)) for i in range(n + 1)]; co, si = math.cos(math.radians(tw)), math.sin(math.radians(tw)); out_ = []
            for t, sd in [(t, 1) for t in up_] + [(t, -1) for t in up_[::-1][1:-1]]:
                h = sd * th_ * chord * F.airfoil(t, 1) / .5 * .5; e = (ahead - t) * chord; e, g = e * co - h * si, e * si + h * co; out_.append(tuple(HUB + u * r + w * e + A * (g + (r - .4) * math.tan(math.radians(2.5)))))
            return out_
        cuff = [(.34, .40, .62, 40), (.50, .46, .58, 40), (.66, .62, .46, 40), (.85, .82, .36, 39), (1.05, .90, .30, 38), (1.35, .90, .255, 35.5), (1.62, .885, .215, 33)]
        loft(blades, [sec(r, c, t, tw) for r, c, t, tw in cuff], 'Composite')
        cuts = [1.55, 2.0, 2.5, 3.0, 3.42, 3.47, 3.60, 3.65, 4.1, 4.6, 5.1, 5.5, 5.72, F.R_ROTOR]
        for i, (a, b) in enumerate(zip(cuts, cuts[1:])):
            loft(blades, [sec(r, F.CHORD(r) * (1 if r < 5.78 else .93), F.THICK(r) * (1 if r < 5.78 else .6), F.TWIST(r)) for r in (a, b)], 'Stripe' if i in (4, 6) else 'Composite', (i == 0, i == len(cuts) - 2))
        tube(hub, [tuple(HUB + u * .30), tuple(HUB + u * .62)], [.23, .19], 'Composite', 20)
        for e, g in ((.24, -.05), (-.24, .06)):            # links that turn the blade
            tube(hub, [tuple(HUB + u * .42 + w * e + A * (g - .12)), tuple(HUB + u * .60 + w * e * .9 + A * (g + .10))], [.025, .025], 'MetalDark', 8)
        blob(hub, tuple(HUB + u * .52 + A * .17), (.10, .10, .10), 'Composite', 12, 8)
    disc = Mesh(); n = 64; v = [tuple(HUB + np.array([-(r - .4) * math.tan(math.radians(2.5)), math.cos(2 * math.pi * i / n) * r, math.sin(2 * math.pi * i / n) * r])) for r in (.7, F.R_ROTOR) for i in range(n)]
    disc.add(v, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], 'RotorBlur', lambda x, y, z: ((math.hypot(abs(y) - HUB[1], z - HUB[2]) - .7) / (F.R_ROTOR - .7) * .98 + .01, .5))

    # ---------------------------------------------------------------- put the moving parts on both sides
    for s in (1, -1):
        T, _ = left_right(s); w = Mesh().extend(side_mesh(wing, s)); build(f'Wing_{T}', w, 'Airframe', 40)
        fb = Mesh().extend(side_mesh(fin, s)); build(f'Fin_{T}', fb, 'Airframe', 40)

        def control(name, a, b, mesh, lim, note, up=(0, 0, 1)):
            a, b = flip(a, s), flip(b, s); d = np.array(b, float) - np.array(a, float)
            if up == (0, 0, 1):
                d = d if d[1] < 0 else -d                  # + rotation = trailing edge down
            node(name + '_hinge', 'Airframe', a, tuple(d), up); build(name, side_mesh(mesh, s), name + '_hinge', 40)
            RIG[name] = dict(axis='local X', min_deg=-lim, max_deg=lim, positive=note)
        te = 'trailing edge down'
        for nme, (a, b) in FL.items():
            lo_ = lambda y: (F.hinge(y), y, WP(y, F.hinge(y), -1)[2] + .06); control(f'{nme}_{T}', lo_(a), lo_(b), flaps[nme], 73, te)
        control(f'Elevator_{T}', (EH, 1.02, F.PLANE[2]), (EH, 2.6, F.PLANE[2]), elev, 25, te)
        control(f'Rudder_{T}', (rh(1.76), F.FIN_Y, 1.76), (rh(3.3), F.FIN_Y, 3.3), rud, 25, 'trailing edge right', up=(-1, 0, 0))
        bm = side_mesh(body, s); bm = Mesh().extend(bm); bm.m = ['NavG' if q == 'NavR' and s < 0 else q for q in bm.m]
        hinge_open(f'Nacelle_{T}', flip(F.PIVOT, s), (0, 1, 0), bm, 'Airframe', 90, (-1, 0, 0))
        node(f'Rotor_{T}', f'Nacelle_{T}', flip(tuple(HUB), s), tuple(A), (0, 0, 1)); build(f'RotorHub_{T}', side_mesh(hub, s), f'Rotor_{T}', 40); build(f'RotorBlades_{T}', side_mesh(blades, s), f'Rotor_{T}', 32)
        build(f'RotorDisc_{T}', side_mesh(disc, s), f'Nacelle_{T}')
    build('Tailplane', tail.both(), 'Airframe', 40)

    # ---------------------------------------------------------------- doors: ramp and the door above it, wheel bays
    lf = ramp.slab(.05, 'Bay').both(); hx = RAMP[0]
    sheet_(lf, [[(x, y, F.low(x, 0) + (.16 if x < 12.7 else .10)) for y in (-.78, .78)] for x in ls(hx + .12, RAMP[1] - .06, 6)], UP, 'Bay')
    for y in (-.45, 0, .45):
        box(lf, ((hx + RAMP[1]) / 2, y, 0), (.01, .01, .01), 'Bay')
    for i, x in enumerate(ls(hx + .25, RAMP[1] - .2, 9)):
        z = F.low(x, 0) + .165; box(lf, (x, 0, z - (.03 if x > 12.6 else 0)), (.03, 1.5, .02), 'MetalDark')
    hinge_open('WeaponDoor_Ramp', (hx, 0, F.low(hx, 0) + .03), (0, 1, 0), lf, 'Airframe', 29, (0, 0, -1))
    lf = upper.slab(.045, 'Bay').both(); hinge_open('WeaponDoor_Upper', (RAMP[2], 0, F.low(RAMP[2], 0) + .05), (0, 1, 0), lf, 'Airframe', 24, (0, 0, 1))
    near = lambda pan, x, z: min(pan.v, key=lambda p: math.dist((p[0], p[2]), (x, z)))
    for s in (1, -1):
        T, _ = left_right(s)
        leaf = main_door.slab(.030, 'Bay'); r = len(main_door.rim()); leaf.m[-r:] = ['SkinEdge'] * r
        p, q = near(main_door, MAIN[0] + .02, MAIN[3]), near(main_door, MAIN[1] - .02, MAIN[3])
        hinge_open(f'GearDoor_Main_{T}', flip(p, s), tuple(np.array(flip(q, s)) - np.array(flip(p, s))), side_mesh(leaf, s), 'gear', 100, (0, s, .2))
        leaf = nose_door.slab(.020, 'Bay'); r = len(nose_door.rim()); leaf.m[-r:] = ['SkinEdge'] * r; leaf.v = [(x, max(y, .003), z) for x, y, z in leaf.v]
        a, b = (NOSE[0], s * NOSE[2], F.low(NOSE[0], NOSE[2])), (NOSE[1], s * NOSE[2], F.low(NOSE[1], NOSE[2])); hinge_open(f'GearDoor_Nose_{T}', a, tuple(np.array(b) - np.array(a)), side_mesh(leaf, s), 'gear', 145, (0, s, -.4))

    # ---------------------------------------------------------------- landing gear: twin wheels, main legs swing aft and in, the nose leg swings aft
    R, W_ = .370, .225; DY = .200
    GP, AX = np.array([8.70, 1.92, -.70]), np.array([8.87, 2.02, GROUND + R]); goal = np.array([9.64, 1.70, -.98])
    ax, deg, stow = swing(GP, AX, goal); L = np.linalg.norm(AX - GP); d = (AX - GP) / L; at = lambda t, off=(0, 0, 0): tuple(GP + d * L * t + np.array(off, float))
    leg, mw = Mesh(), Mesh()
    tube(leg, [(GP[0], GP[1] - .16, GP[2]), (GP[0], GP[1] + .03, GP[2])], [.055, .055], 'GearWhite', 14); tube(leg, [at(0), at(.12), at(.56)], [.066, .076, .070], 'GearWhite', 18); tube(leg, [at(.54), at(.60)], [.082, .082], 'MetalDark', 18)
    tube(leg, [at(.58), at(.92)], [.048, .048], 'Chrome', 16); tube(leg, [at(.88), at(1.05)], [.066, .058], 'GearWhite', 14)
    tube(leg, [(AX[0], AX[1] - DY - .06, AX[2]), (AX[0], AX[1] + DY + .06, AX[2])], [.042, .042], 'MetalDark', 14)
    tube(leg, [at(.52, (-.07, 0, 0)), at(.76, (-.17, 0, 0)), at(.96, (-.06, 0, 0))], [.020, .024, .020], 'GearWhite', 8)
    tube(leg, [at(.08, (.07, .04, 0)), at(.54, (.08, .04, 0)), at(.95, (.07, .03, 0))], [.011] * 3, 'Rubber', 6); tube(leg, [at(.08, (.07, -.04, 0)), at(.54, (.08, -.04, 0))], [.009] * 2, 'Chrome', 6)
    for y in (-DY, DY):
        wheel(mw, (AX[0], AX[1] + y, AX[2]), R, W_, .185, 8)
        lathe(leg, (AX[0], AX[1] + y * .36, AX[2]), (0, 1, 0), [(-.014, .06), (-.014, .15), (.014, .15), (.014, .06)], 'MetalDark', 22)
    for s in (1, -1):
        T, _ = left_right(s); n_ = f'Gear_Main_{T}'
        hinge_open(n_, flip(GP, s), flip(ax, s) if s > 0 else (-ax[0], ax[1], -ax[2]), side_mesh(leg, s), 'gear', deg, tuple(np.array(flip(stow, s)) - np.array(flip(AX, s)))); track_leg(n_)
        folding_brace(n_, flip((8.30, 2.03, -1.10), s), flip(at(.50), s), (0, 0, 1), .032)
        node(f'Wheel_Main_{T}_axle', n_, flip(AX, s), (0, -1, 0)); build(f'Wheel_Main_{T}', side_mesh(mw, s), f'Wheel_Main_{T}_axle')
    r = .240; NP, NA = (1.27, 0, -1.06), (1.17, 0, GROUND + r); ng = Mesh(); N_ = lambda t, dx=0, dy=0: (NP[0] + (NA[0] - NP[0]) * t + dx, dy, NP[2] + (NA[2] - NP[2]) * t)
    tube(ng, [(NP[0], -.15, NP[2]), (NP[0], .15, NP[2])], [.040, .040], 'GearWhite', 12); tube(ng, [N_(0), N_(.50)], [.056, .054], 'GearWhite', 16); tube(ng, [N_(.48), N_(.54)], [.066, .066], 'MetalDark', 16); tube(ng, [N_(.52), N_(.90)], [.038, .038], 'Chrome', 14); tube(ng, [N_(.86), N_(1.05)], [.050, .046], 'GearWhite', 12)
    tube(ng, [N_(1, 0, -.21), N_(1, 0, .21)], [.030, .030], 'MetalDark', 10); tube(ng, [N_(.46, .06), N_(.70, .13), N_(.92, .05)], [.015, .018, .015], 'GearWhite', 8)
    box(ng, N_(.36, -.075), (.07, .10, .09), 'MetalDark', .01); lathe(ng, N_(.36, -.112), (-1, 0, 0), [(0, .035), (.012, .036), (.016, 0)], 'LandingLight', 14)
    nw = Mesh()
    for y in (-.150, .150):
        wheel(nw, (NA[0], y, NA[2]), r, .150, .115, 6)
    LN = math.dist(NP, NA); a0 = math.degrees(math.atan2(NA[0] - NP[0], NP[2] - NA[2]))
    hinge_open('Gear_Nose', NP, (0, -1, 0), ng, 'gear', 90 - a0 - math.degrees(math.asin(.10 / LN)), (1, 0, .3)); track_leg('Gear_Nose'); folding_brace('Gear_Nose', (1.72, 0, -.97), N_(.20), (0, 0, 1), .028)
    node('Wheel_Nose_axle', 'Gear_Nose', NA, (0, -1, 0)); build('Wheel_Nose', nw, 'Wheel_Nose_axle')

    # ---------------------------------------------------------------- gun under the belly: a small turret that is drawn up into the floor
    TC = (4.55, 0, -1.56); tur = Mesh(); fixed = Mesh()
    lathe(fixed, (TC[0], 0, -1.50), (0, 0, -1), [(-.02, .36), (.012, .36), (.025, .335), (.025, 0)], 'Skin2', 32)
    lathe(tur, (TC[0], 0, -1.52), (0, 0, -1), [(0, .29), (.06, .30), (.16, .27), (.24, .20), (.28, .10), (.285, 0)], 'Skin2', 32)
    blob(tur, (TC[0] - .20, .13, -1.72), (.09, .075, .075), 'Skin2', 14, 8); blob(tur, (TC[0] - .245, .13, -1.72), (.055, .05, .05), 'Visor', 12, 7)
    for y in (-.075, .075):
        box(tur, (TC[0], y - .02, -1.78), (.22, .02, .14), 'MetalDark', .006)
    build('GunFairing', fixed, 'Airframe'); node('GunTurret', 'Airframe', TC, (0, 0, 1), (1, 0, 0)); build('GunBase', tur, 'GunTurret', 40)
    GC = (TC[0], -.02, -1.80); node('GunMount', 'GunTurret', GC, (0, 1, 0)); gun = Mesh(); g_ = lambda x, y=0, z=0: (GC[0] + x, GC[1] + y, GC[2] + z)
    box(gun, g_(.06), (.36, .10, .11), 'MetalDark', .02); tube(gun, [g_(-.12), g_(-.20)], [.050, .050], 'MetalDark', 16)
    for k in range(6):
        a = 2 * math.pi * k / 6; tube(gun, [g_(-.18, .028 * math.cos(a), .028 * math.sin(a)), g_(-.78, .028 * math.cos(a), .028 * math.sin(a))], [.009, .009], 'MetalDark', 6)
    for x in (-.42, -.74):
        lathe(gun, g_(x), (1, 0, 0), [(0, .012), (0, .043), (.02, .043), (.02, .012)], 'MetalDark', 16)
    build('GunBarrel', gun, 'GunMount', 40); node('Muzzle', 'GunMount', g_(-.80))

    # ---------------------------------------------------------------- cockpit with two crew, side by side
    ck, crew_ = Mesh(), Mesh(); fl = -.94; xs = ls(1.05, 3.02, 16)
    sheet_(ck, [[(x, 0, fl + .34), (x, .385, fl + .34), (x, .385, fl), (x, min(F.half(x, fl) - .04, 1.12), fl), (x, min(F.half(x, -.45) - .05, 1.15), -.45)] for x in xs], lambda c: np.array([0, .3 if c[1] < .386 else -c[1], .6 if c[2] < -.9 or c[1] < .3 else 0]), 'CockpitDark'); ck = ck.both()
    lean = Matrix.Rotation(math.radians(12), 3, 'Y'); tilt = Matrix.Rotation(math.radians(-16), 3, 'Y'); ez = EYE[2]; px = 1.50
    box(ck, (px, 0, -.44), (.08, 1.72, .42), 'CockpitDark', .02, tilt)
    rows_ = [[(px - .24 + .30 * t, (.66 + .16 * t) * u, -.20 + .05 * t - .05 * abs(u) ** 4) for u in ls(-1, 1, 15)] for t in ls(0, 1, 4)]
    sheet_(ck, rows_, UP, 'Rubber'); sheet_(ck, [rows_[-1], [(x - .03, y, z - .035) for x, y, z in rows_[-1]]], vec(1, 0, -.4), 'Rubber')
    for i, y in enumerate((-.74, -.36, .36, .74)):         # two square displays before each seat
        c = Vector((px, y, -.425)) + tilt @ Vector((.05, 0, 0)); h = .150; box(ck, tuple(c - tilt @ Vector((.012, 0, 0))), (.022, .35, .35), 'Cockpit', .006, tilt)
        q = [tuple(c + tilt @ Vector((.0005, a * h, b * h))) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; cell = i % 2
        ck.add(q, orient(q, [(0, 1, 2, 3)], vec(1, 0, 0)), 'Screen', lambda x, y_, z, c=c, cell=cell: ((cell + .5 - (y_ - c.y) / .15 * .49) / 3, .5 + (tilt.transposed() @ (Vector((x, y_, z)) - c)).z / .15 * .49))
    box(ck, (1.78, 0, -.56), (.80, .34, .32), 'CockpitDark', .03); box(ck, (1.82, 0, -.395), (.66, .30, .02), 'Cockpit', .006)
    for i in range(6):
        for j in range(4):
            box(ck, (1.55 + i * .10, -.10 + j * .067, -.380), (.05, .035, .018), 'Rubber' if (i + j) % 4 else 'LightAmber', .004)
    box(ck, (2.35, 0, .72), (.55, .32, .07), 'CockpitDark', .015)
    for i in range(5):
        for j in range(3):
            tube(ck, [(2.15 + i * .10, -.10 + j * .10, .685), (2.15 + i * .10, -.10 + j * .10, .66)], [.010, .008], 'Metal' if (i + j) % 2 else 'LightAmber', 6)
    for ey in (EYE[1], -EYE[1]):
        ex = EYE[0]; o = lambda x, y, z: (ex + x, ey + y, ez + z)
        box(ck, o(.10, 0, -.80), (.42, .40, .34), 'CockpitDark', .03); box(ck, o(.08, 0, -.655), (.46, .44, .07), 'Seat', .025); box(ck, o(.37, 0, -.32), (.09, .46, .72), 'Seat', .03, lean); box(ck, o(.43, 0, -.30), (.05, .52, .84), 'CockpitDark', .02, lean); box(ck, o(.37, 0, .02), (.10, .28, .18), 'Seat', .035, lean)
        for sg in (1, -1):
            box(ck, o(.10, sg * .26, -.47), (.40, .03, .10), 'Cockpit', .01); box(ck, (px + .02, ey + sg * .12, fl + .10), (.03, .11, .14), 'Metal', .01, Matrix.Rotation(math.radians(30), 3, 'Y'))
        tube(ck, [o(-.30, 0, -1.28), o(-.36, 0, -.80), o(-.31, 0, -.56), o(-.32, 0, -.46)], [.022, .018, .024, .026], 'Rubber', 10)
        tube(ck, [o(.02, .33, -.80), o(-.20, .33, -.62), o(-.28, .33, -.55)], [.016, .018, .028], 'Rubber', 10)
        m = crew_; blob(m, o(.14, 0, .005), (.150, .122, .152), 'Helmet', 20, 12); blob(m, o(.098, 0, .01), (.125, .108, .088), 'Visor', 20, 9); tube(m, [o(.02, -.085, -.07), o(-.03, -.05, -.085), o(-.035, 0, -.085)], [.009, .009, .014], 'Rubber', 8)
        for sg in (1, -1):
            blob(m, o(.15, sg * .115, -.02), (.045, .025, .055), 'Rubber', 10, 6)
        blob(m, o(.24, 0, -.32), (.13, .19, .235), 'Suit', 14, 8, lean); box(m, o(.125, 0, -.32), (.07, .25, .30), 'Vest', .03, lean); tube(m, [o(.23, 0, -.17), o(.16, 0, -.07)], [.065, .06], 'Suit', 10)
        for sg, hand in ((-1, o(-.30, -.01, -.50)), (1, o(-.25, .33, -.53))):
            tube(m, [o(.25, sg * .175, -.19), o(.22, sg * .235, -.26), o(.08, sg * .28, -.46), o(-.10, sg * .22, -.51), hand], [.055, .066, .052, .042, .030], 'Suit', 10); blob(m, hand, (.05, .036, .042), 'Rubber', 10, 7)
            knee = -.36; tube(m, [o(.20, sg * .09, -.57), o(-.10, sg * .125, -.53), o(knee, sg * .14, -.56), o(knee - .10, sg * .14, -.88), (px + .10, ey + sg * .13, fl + .10)], [.085, .083, .068, .055, .045], 'Suit', 10)
            box(m, (px + .06, ey + sg * .13, fl + .07), (.25, .085, .09), 'Rubber', .025); tube(m, [o(.38, sg * .10, -.12), o(.18, sg * .10, -.19), o(.11, sg * .08, -.34), o(.11, 0, -.50)], [.012] * 4, 'Vest', 6)
    build('Cockpit', ck, 'Airframe', 40); node('PilotEye', 'Airframe', EYE); build('Pilot', crew_, 'Airframe', 50)

    # ---------------------------------------------------------------- fittings
    ft = Mesh()
    # refuelling probe on the right of the nose: a fairing that grows out of the skin, the tube and its tip
    py, pz = -.415, -1.12
    q = [(1.05, .02, .16), (.85, .07, .12), (.68, .115, .06), (.52, .135, .02), (.42, .135, 0), (.39, .115, 0)]; loft(ft, [[(x, py - 1.6 * d_ + r * math.cos(a), pz + r * math.sin(a)) for a in ls(0, 2 * math.pi, 25)[:-1]] for x, r, d_ in q], 'Skin2')
    lathe(ft, (.41, py, pz), (-1, 0, 0), [(0, .118), (.03, .118), (.09, .102), (.15, .070), (.18, .044), (.20, .030), (.31, .026), (.33, .034), (.36, .030), (.375, 0)], 'Rubber', 24)
    # infrared ball under the nose
    lathe(ft, (.635, 0, -1.27), (0, 0, -1), [(0, .20), (.115, .20), (.125, .175)], 'DuctDark', 32); lathe(ft, (.635, 0, -1.37), (0, 0, -1), [(0, .160), (.14, .160), (.19, .149), (.235, .121), (.27, .08), (.29, .035), (.293, 0)], 'Skin2', 32); lathe(ft, (.50, 0, -1.475), (-1, 0, 0), [(-.03, .078), (.028, .078), (.034, .066)], 'DuctDark', 24); lathe(ft, (.50, 0, -1.475), (-1, 0, 0), [(.030, .068), (.031, 0)], 'Visor', 24)
    for s in (1, -1):
        # long fairing low on the side of the nose, rounded in front and cut off behind, with the warning receivers in its front
        hump = [(.72, .0, .09), (.76, .03, .14), (.88, .065, .18), (1.05, .09, .205), (1.25, .10, .205), (1.45, .095, .19), (1.58, .08, .175), (1.62, .05, .155)]
        lump = lambda x, a, o_, h: (lambda z: (x, s * (F.half(x, z) - .012 + (o_ + .012) * (1 - abs(math.cos(a)) ** 3.2)), z))(-1.06 + .015 * (x - 1.1) + h * math.cos(a))
        loft(ft, [[lump(x, a, o_, h) for a in ls(0, math.pi, 15)] + [(x, s * (F.half(x, -1.06) - .10), -1.06)] for x, o_, h in hump], 'Skin2')
        for z, r_ in ((-1.00, .032), (-1.125, .042)):
            p = lump(.94, math.acos((z + 1.06) / .19), .073, .19); blob(ft, p, (r_, .016, r_), 'Visor', 14, 8)
        for z in (-.70, -.85):                             # pitot tubes, close to the skin
            y = F.half(.50, z); tube(ft, [(.50, s * (y - .02), z), (.44, s * (y + .035), z)], [.012, .009], 'Skin2', 8); tube(ft, [(.45, s * (y + .035), z), (.33, s * (y + .035), z)], [.008, .005], 'Skin2', 8)
        blob(ft, (6.4, s * (F.half(6.4, -.9) + .004), -.9), (.075, .030, .038), 'NavR' if s > 0 else 'NavG', 12, 7)
        blob(ft, (7.80, s * (F.half(7.80, -1.02) - .03), -1.02), (.34, .12, .20), 'Skin2', 20, 10); blob(ft, (11.35, s * (F.half(11.35, .02) - .02), .02), (.26, .12, .12), 'Skin2', 18, 9)      # blisters before the wheel bay and on the rear of the sponson
        for x in (4.95, 12.1):
            z = -.55 if x < 9 else -.10; y = F.half(x, z); box(ft, (x, s * (y + .002), z), (.34, .014, .055), 'FormationLight', .004)
        blob(ft, (12.62, s * (F.half(12.62, -.30) + .01), -.28), (.16, .10, .10), 'Skin2', 14, 8); blob(ft, (12.75, s * (F.half(12.62, -.30) + .03), -.28), (.06, .07, .07), 'Visor', 12, 7)
        for k in range(5):                                 # louvres behind the crew door
            x = 4.62 + k * .05; box(ft, (x, s * (F.half(x, -.45) + .001), -.45), (.024, .012, .30), 'DuctDark')
    for x, y, h, c in ((9.30, .30, .34, .24), (11.0, 0, .36, .26), (4.2, 0, .20, .16), (13.2, 0, .22, .18)):                          # blade aerials on the back
        z = F.top(x, y) - .02; q = [(x, y - .012, z), (x + c * .35, y - .005, z + h), (x + c * .85, y - .005, z + h), (x + c, y - .012, z)]; loft(ft, [q, [(a, 2 * y - b, d_) for a, b, d_ in q]], 'Skin2')
    for x, h in ((3.6, .16), (6.2, .20), (10.0, .18)):                                                                   # and under the belly
        z = -1.50; q = [(x, -.010, z), (x + .07, -.005, z - h), (x + .15, -.005, z - h), (x + .20, -.010, z)]; loft(ft, [q, [(a, -b, d_) for a, b, d_ in q]], 'Skin2')
    lathe(ft, (12.2, 0, F.top(12.2, 0) - .01), (0, 0, 1), [(0, .13), (.03, .13), (.06, .10), (.10, .05), (.105, 0)], 'Skin2', 20); blob(ft, (10.3, 0, F.top(10.3, 0) + .01), (.09, .09, .07), 'NavR', 14, 8)
    # wipers, and the seams of the crew door on the right side
    for s in (1, -1):
        tube(ft, [(1.255, s * .16, F.top(1.255, .16) + .014), (1.60, s * .44, F.top(1.60, .44) + .014)], [.009, .007], 'Rubber', 6)
    x0, x1, z0, z1, zm = 3.47, 4.35, -1.18, .52, -.33
    def onside(x, z, d=.003): return (x, -(F.half(x, z) + d), z)
    ring_ = rounded([(x0, z0), (x1, z0), (x1, z1), (x0, z1)], 0, .09, 6); ring_ = ring_ + ring_[:1]; fine = [tuple(np.array(a) + (np.array(b) - np.array(a)) * t) for a, b in zip(ring_, ring_[1:]) for t in ls(0, 1, 7)[:-1]] + ring_[-1:]
    tube(ft, [onside(x, z, 0) for x, z in fine], [.009] * len(fine), 'DuctDark', 5, (False, False)); tube(ft, [onside(x, zm, 0) for x in ls(x0, x1, 5)], [.008] * 5, 'DuctDark', 5)
    for x, z in ((x0 + .10, zm + .12), (x0 + .10, zm - .14)):
        p = onside(x, z); box(ft, p, (.05, .03, .14), 'MetalDark', .008)
    build('Fittings', ft, 'Airframe', 40)

    # ---------------------------------------------------------------- markings
    D = Decals(); NAME_, NUM, STAR, TAIL_, RESCUE, DANGER, NOSTEP, UNIT = (0, 0, 1, .125), (0, .125, .25, .25), (.25, .125, .5, .25), (.5, .125, 1, .25), (0, .25, .25, .3125), (.25, .25, .5, .3125), (.5, .25, .75, .3125), (.75, .25, 1, .3125)
    side = lambda s, x0_, z0_, slope=0.: (lambda u, v: (lambda x, z: (x, s * F.half(x, z), z))(x0_ + s * u, z0_ + v + slope * s * u))
    for s in (1, -1):
        D.put(side(s, 12.15, .58, .045), -1.05, 1.05, -.13, .13, NAME_, (0, s, .2), 20, 4, .006); D.put(side(s, 12.15, .26, .045), -.50, .50, -.062, .062, UNIT, (0, s, .2), 10, 2, .006)
        D.put(side(s, 10.35, .60), -.42, .42, -.21, .21, STAR, (0, s, .2), 8, 5, .006); D.put(side(s, 6.05, -.72), -.40, .40, -.20, .20, NUM, (0, s, .1), 10, 5, .006); D.put(side(s, 2.35, -.60), -.22, .22, -.11, .11, NUM, (0, s, .1), 6, 4, .006)
        D.put(side(s, 3.95, .86) if False else side(s, 3.1, .15), -.17, .17, -.042, .042, RESCUE, (0, s, 0), 4, 2, .006); D.put(side(s, 7.3, -.45), -.22, .22, -.055, .055, NOSTEP, (0, s, .2), 6, 2, .006)
        fo = lambda x0_, z0_: (lambda u, v: (lambda x, z: (x, s * (F.FIN_Y + fin_t(x, z)), z))(x0_ + s * u, z0_ + v))
        D.put(fo(16.52, 1.62), -.52, .52, -.13, .13, TAIL_, (0, s, 0), 12, 3, .005); D.put(fo(16.70, .55), -.32, .32, -.16, .16, NUM, (0, s, 0), 8, 3, .005); D.put(fo(16.62, 2.62) if False else fo(16.68, 2.55), -.36, .36, -.18, .18, STAR, (0, s, 0), 8, 4, .005)
    build('Decals', D.m, 'Airframe', 60)
    P.save(sys.argv[1], 'rig_v22.json')


if __name__ == '__main__':
    main()
