"""Aircraft parts shared by the F-16 and Su-27: surfaces, landing gear, missiles, nozzles, crew and decals.

Grown out of the F-22's build script. Everything works in the design frame of hull.py."""
import json
import math
import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
import kit
from kit import *

RIG = {}            # object name -> limits and gear motion, exported as glTF extras
UP, DOWN = (lambda c: np.array([0, 0, 1.])), (lambda c: np.array([0, 0, -1.]))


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
    """The left part itself, or its mirror image using the right half of the paint sheet."""
    if s > 0:
        return m
    r = m.mirrored()
    if kit.S.right:
        r.uv = ['topR' if u == 'top' else u for u in r.uv]
    return r


def pair(m):
    return Mesh().extend(m).extend(side_mesh(m, -1))


class Wound(Skin):
    """Skin whose rows run nose to tail and whose points run top to bottom, so every face winds the same way."""

    def sheet(self, rows, mode, mat='Skin'):
        keep = kit.orient
        kit.orient = lambda v, f, ref: [q[::-1] for q in f]
        super().sheet(rows, None, mode, mat)
        kit.orient = keep

    def cut_box(self, lo, hi):
        """Cut out everything inside an axis-aligned box."""
        for k in range(3):
            for v in (lo[k], hi[k]):
                fs = [f for f in self.bm.faces if all(max(x.co[i] for x in f.verts) > lo[i] - 1e-4 and min(x.co[i] for x in f.verts) < hi[i] + 1e-4 for i in range(3))]
                geom = set(fs)
                for f in fs:
                    geom |= set(f.edges) | set(f.verts)
                P, N = Vector((0, 0, 0)), Vector((0, 0, 0))
                P[k], N[k] = v, 1
                bmesh.ops.bisect_plane(self.bm, geom=list(geom), dist=1e-5, plane_co=P, plane_no=N)
        fs = [f for f in self.bm.faces if all(lo[i] < f.calc_center_median()[i] < hi[i] for i in range(3))]
        p = Panel(*self._take(fs))
        bmesh.ops.delete(self.bm, geom=fs, context='FACES')
        return p


def add_skin(m, v, f, mode):
    """Add painted faces, choosing the texture view face by face."""
    for q in f:
        m.f.append(tuple(i + len(m.v) for i in q)); m.m.append('Skin'); m.n.append(None)
        m.uv.append(mode(np.mean([v[i] for i in q], axis=0)))
    m.v += [tuple(p) for p in v]


def merged(*panels):
    v, n, f, u, m = [], [], [], [], []
    for p in panels:
        k = len(v)
        v += p.v; n += p.n; f += [tuple(i + k for i in q) for q in p.f]; u += p.uv; m += p.m
    # weld so that joints between sheets do not count as edges
    ids, remap = {}, []
    for i, q in enumerate(v):
        remap.append(ids.setdefault(tuple(round(c, 3) for c in q), i))
    faces = [tuple(dict.fromkeys(remap[i] for i in q)) for q in f]
    ok = [i for i, q in enumerate(faces) if len(q) > 2]
    return Panel(v, n, [faces[i] for i in ok], [u[i] for i in ok], [m[i] for i in ok])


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
                if np.linalg.norm(ref) < 1e-5:           # both sides meet here: tell up from down a little further on
                    ref = np.array(P(a, bb + .02, sd)) - np.array(P(a, bb + .02, -sd))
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


STEPS = 30
EASE = [(lambda t: t * t * (3 - 2 * t))(k / STEPS) for k in range(STEPS + 1)]     # 0 stowed .. 1 down


def track_leg(name):
    RIG[name]['stowed_deg'] = RIG[name].pop('open_deg')
    RIG[name]['track'] = [RIG[name]['stowed_deg'] * (1 - e) for e in EASE]


def folding_brace(legname, F, Q, bend, r, ys=(0,)):
    """Two-link brace from hull point F to leg point Q; the knee folds towards `bend` as the leg retracts."""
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
    D = lambda p: (p.y + kit.CG, p.x, p.z)
    k0 = D(K0)
    up_, lo_ = Mesh(), Mesh()
    for y in ys:
        o = lambda p: (p[0], p[1] + y, p[2])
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


def piston(legname, F, Q, r, tag='Brace', reach=(.62, .80)):
    """Cylinder at hull point F and rod at leg point Q, sliding into each other and always pointing at each other.
    `reach` is the length of the cylinder and of the rod as a share of the shortest distance."""
    M = NODES[legname]; F_, Q0 = B(F), B(Q)
    rots = [(M @ Matrix.Rotation(math.radians(a), 4, 'X') @ M.inverted()) for a in RIG[legname]['track']]
    d = np.array(Q, float) - np.array(F, float); at = lambda t: tuple(np.array(F) + d * t)
    short = min((R @ Q0 - F_).length for R in rots) / (Q0 - F_).length
    up_, lo_ = Mesh(), Mesh()
    tube(up_, [at(0), at(short * reach[0])], [r, r], 'GearWhite', 12); tube(up_, [at(short * (reach[0] - .02)), at(short * (reach[0] + .04))], [r * 1.2, r * 1.2], 'MetalDark', 12)
    tube(lo_, [at(1 - short * reach[1]), at(1)], [r * .6, r * .6], 'Chrome', 10)
    for nm, par, p, mesh in ((f'{tag}Upper', 'gear', F, up_), (f'{tag}Lower', legname, Q, lo_)):
        node(f'{legname}_{nm}_pivot', par, p); build(f'{legname}_{nm}', mesh, f'{legname}_{nm}_pivot')
    ua, la = [], []
    for R in rots:
        q = (Q0 - F_).rotation_difference(R @ Q0 - F_); ua.append(list(q)); la.append(list(R.to_quaternion().inverted() @ q))
    for out in (ua, la):                                 # keep neighbouring turns on the same side
        for i in range(1, len(out)):
            if np.dot(out[i], out[i - 1]) < 0:
                out[i] = [-v for v in out[i]]
    RIG[f'{legname}_{tag}Upper'] = dict(track=ua); RIG[f'{legname}_{tag}Lower'] = dict(track=la)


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


def blob(m, c, r, mat, n=20, k=12, rot=None, cut=None):
    loops = [[(math.cos(p) * r[0] * math.cos(a), math.cos(p) * r[1] * math.sin(a), math.sin(p) * r[2]) for a in ls(0, 2 * math.pi, n + 1)[:-1]]
             for p in ls(-math.pi / 2 + .02, math.pi / 2 - .02, k)]
    R = rot or Matrix.Identity(3)
    return loft(m, [[tuple(R @ Vector(p) + Vector(c)) for p in l] for l in loops], mat)




def crew(eye, screens=True, hud=True):
    """Simple cockpit fittings, seat and pilot for the outside view, placed so the pilot's eyes sit at `eye`."""
    ck = Mesh()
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
    if hud:
        box(cock, (3.22, 0, .84), (.30, .19, .10), 'CockpitDark', .02)
        pane = [(3.14, -.105, .87), (3.14, .105, .87), (3.34, .10, 1.10), (3.34, -.10, 1.10)]
        cock.add(pane, [(0, 1, 2, 3), (3, 2, 1, 0)], 'HudGlass')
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
    pl = Mesh()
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

    at = lambda p: (p[0] - 4.22 + eye[0], p[1], p[2] - 1.12 + eye[2])
    return cock.moved(at), pl.moved(at)


def swing(P, A, A1, side=1):
    """Axis (design frame) and angle in degrees that carry a leg from pivot P with axle A to stowed axle A1.

    The wheel's axle starts level across the jet; its stowed direction is chosen to be reachable by a rigid turn."""
    P, A, A1 = (np.array(q, float) for q in (P, A, A1))
    a = (A - P) / np.linalg.norm(A - P)
    b = (A1 - P) / np.linalg.norm(A1 - P)
    w = np.array([0, 1., 0])
    k = a @ w
    u = w - b * (w @ b)
    u /= np.linalg.norm(u)
    w1 = b * k + u * math.sqrt(1 - k * k)
    fr = lambda p, q: np.array([p, (q - p * (p @ q)) / np.linalg.norm(q - p * (p @ q)), np.cross(p, q) / np.linalg.norm(np.cross(p, q))]).T
    R = fr(b, w1) @ fr(a, w).T
    ang = math.acos(max(-1, min(1, (np.trace(R) - 1) / 2)))
    ax = np.array([R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]]) / (2 * math.sin(ang))
    return tuple(ax), math.degrees(ang), P + b * np.linalg.norm(A - P)


def petals(m, x, y, z, prof_out, prof_in, n, mat_out='NozzleOuter', mat_in='NozzleInner'):
    """Round engine nozzle made of n overlapping flaps. Profiles are (distance aft, radius)."""
    for prof, mat, inward in ((prof_out, mat_out, False), (prof_in, mat_in, True)):
        for k in range(n):
            a0, a1 = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
            rows = []
            for d, r in prof:
                row = []
                for t, lift in ((0, .0), (.10, .010), (.5, .012), (.90, .010), (1, .0)):
                    a = a0 + (a1 - a0) * t
                    q = r + lift * (-1 if inward else 1)
                    row.append((x + d, y + q * math.cos(a), z + q * math.sin(a)))
                rows.append(row)
            v, f = grid(rows)
            sg = -1 if inward else 1
            m.add(v, orient(v, f, lambda c: sg * np.array([0, c[1] - y, c[2] - z])), mat)
    (d0, r0), (d1, r1) = prof_out[-1], prof_in[-1]
    v, f = grid([ring((x + d0, y, z), (1, 0, 0), r0 + .010, n * 2), ring((x + d1, y, z), (1, 0, 0), r1 - .010, n * 2)], close=True)
    m.add(v, orient(v, f, lambda c: np.array([1, 0, 0])), 'Hot')
    return m


def burner(m, x, y, z, r, depth):
    """Afterburner pipe, flame holders and turbine face, seen up the nozzle."""
    n = 36
    v, f = grid([ring((x - depth * t, y, z), (1, 0, 0), r, n) for t in (0, .5, 1)], close=True)
    m.add(v, orient(v, f, lambda c: -np.array([0, c[1] - y, c[2] - z])), 'Hot')
    xb = x - depth
    q = ring((xb, y, z), (1, 0, 0), r, n)
    m.add(q, orient(q, [tuple(range(n))], lambda c: np.array([1, 0, 0])), 'Hot')
    lathe(m, (xb + .01, y, z), (1, 0, 0), [(0, r * .33), (.12, r * .29), (.28, r * .16), (.36, 0)], 'MetalDark', 20)
    for k in range(24):
        a = 2 * math.pi * k / 24
        P = lambda rr, aa, d: (xb + .02 + d, y + rr * math.cos(aa), z + rr * math.sin(aa))
        pts = [P(r * .3, a, 0), P(r * .98, a, 0), P(r * .98, a + .15, .07), P(r * .3, a + .24, .07)]
        m.add(pts, orient(pts, [(0, 1, 2, 3)], lambda c: np.array([1, 0, 0])), 'MetalDark')
    for rr in (r * .45, r * .74):
        lathe(m, (xb + .42, y, z), (1, 0, 0), [(0, rr - .018), (0, rr + .018), (-.03, rr)], 'EngineGlow', 32)
        lathe(m, (xb + .42, y, z), (1, 0, 0), [(-.03, rr), (0, rr - .018)], 'EngineGlow', 32)
    for k in range(8):
        a = 2 * math.pi * k / 8
        tube(m, [(xb + .40, y + .06 * math.cos(a), z + .06 * math.sin(a)), (xb + .40, y + r * .97 * math.cos(a), z + r * .97 * math.sin(a))], [.012, .012], 'Hot', 6)
    return m


class Decals:
    """Markings on thin sheets laid just over the skin."""

    def __init__(self):
        self.m = Mesh()

    def put(self, surface, u0, u1, v0, v1, cell, ref, nu=8, nv=4, off=.005):
        """surface(u, v) -> point; cell = (x0, y0, x1, y1) in the sheet, origin top left, u to the right, v upwards."""
        P = [[np.array(surface(u, v), float) for u in ls(u0, u1, nu + 1)] for v in ls(v0, v1, nv + 1)]
        ref = np.array(ref, float)
        rows, lut = [], {}
        for j in range(nv + 1):
            r = []
            for i in range(nu + 1):
                n = np.cross(P[j][min(i + 1, nu)] - P[j][max(i - 1, 0)], P[min(j + 1, nv)][i] - P[max(j - 1, 0)][i])
                n /= np.linalg.norm(n) + 1e-12
                p = tuple(P[j][i] + n * off * (1 if n @ ref > 0 else -1))
                r.append(p)
                lut[tuple(round(c, 6) for c in p)] = (cell[0] + (cell[2] - cell[0]) * i / nu, 1 - (cell[3] - (cell[3] - cell[1]) * j / nv))
            rows.append(r)
        v, f = grid(rows)
        self.m.add(v, orient(v, f, lambda c: ref), 'Decal', lambda x, y, z: lut[(round(x, 6), round(y, 6), round(z, 6))])


def lathe_loops(c, prof, n=16):
    return [ring((c[0] + d, c[1], c[2]), (1, 0, 0), max(r, 1e-3), n) for d, r in prof]


def save(path, rig):
    for n, r in RIG.items():
        for k, v in r.items():
            if k != 'track':
                bpy.data.objects[n][k] = v
    json.dump(RIG, open(rig, 'w'), indent=1)
    bpy.ops.wm.save_as_mainfile(filepath=path)
    print('triangles', {o.name: t for o in bpy.data.objects if o.type == 'MESH' and (t := sum(len(p.vertices) - 2 for p in o.data.polygons)) > 1500},
          sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == 'MESH' for p in o.data.polygons), 'objects', len(bpy.data.objects))
