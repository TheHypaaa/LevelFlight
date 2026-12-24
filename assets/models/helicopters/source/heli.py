"""What the two helicopters share: texture layout, hulls, flat-pane canopies, rotors, weapons, crew.

Design frame, metres: x aft from the nose, y outboard (left), z up. Uses the F-22's mesh kit.
"""
import math
import os
import sys
import types
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))

# Texture sheet, 16.5 m square: side view (both sides share it), top, underside, then a rotor blade.
ATLAS = 16.5
ZTOP = 3.1
ROWS = dict(side=.05, top=4.95, bot=8.85, blade=12.8)


def atlas(mode, x, y, z):
    if mode == 'side':
        return x + .5, ROWS['side'] + ZTOP - z
    return x + .5, ROWS[mode] + abs(y)


_layout = types.ModuleType('shape')
_layout.ATLAS, _layout.atlas = ATLAS, atlas
sys.modules['shape'] = _layout
sys.path.insert(1, os.path.join(HERE, '..', '..', 'f22', 'source'))
import kit                                                            # noqa: E402
from kit import Mesh, B, NODES, node, build, grid, orient, loft, tube, lathe, box, ring   # noqa: E402,F401


def ls(a, b, n):
    return [float(v) for v in np.linspace(a, b, n)]


def view(n):
    """Which part of the sheet a face with this normal is painted from."""
    n = np.array(n, float)
    n = n / (np.linalg.norm(n) + 1e-12)
    return 'side' if abs(n[1]) >= .62 else ('top' if n[2] >= 0 else 'bot') if abs(n[2]) > .3 else 'side'


def skin(m, mat=None, where=None):
    """Turn plain faces into painted skin, choosing the view face by face. `where(centre, normal)` may name another material."""
    for i, f in enumerate(m.f):
        p = [np.array(m.v[k], float) for k in f]
        c = sum(p) / len(p)
        n = sum(np.cross(p[k] - c, p[(k + 1) % len(p)] - c) for k in range(len(p)))
        n = n / (np.linalg.norm(n) + 1e-12)
        if m.m[i] != 'Skin':
            continue
        other = where(c, n) if where else None
        if other:
            m.m[i] = other
        else:
            m.uv[i] = view(n)
    return m


def smooth(table, xs):
    """Monotone cubic through the rows of a table whose first column is x."""
    T = np.array(table, float)
    X, Y = T[:, 0], T[:, 1:]
    h = np.diff(X)
    d = np.diff(Y, axis=0) / h[:, None]
    s = np.zeros_like(Y)
    s[0], s[-1] = d[0], d[-1]
    for i in range(1, len(X) - 1):
        a, b = d[i - 1], d[i]
        w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
        with np.errstate(divide='ignore', invalid='ignore'):
            s[i] = np.where(a * b > 0, (w1 + w2) / (w1 / a + w2 / b), 0)
    out = []
    for x in xs:
        i = int(np.clip(np.searchsorted(X, x) - 1, 0, len(X) - 2))
        t = (x - X[i]) / h[i]
        out.append((2 * t ** 3 - 3 * t ** 2 + 1) * Y[i] + (t ** 3 - 2 * t ** 2 + t) * h[i] * s[i] + (-2 * t ** 3 + 3 * t ** 2) * Y[i + 1] + (t ** 3 - t ** 2) * h[i] * s[i + 1])
    return np.array(out)


def body(m, table, xs, n=44, at=0.0, mat='Skin', cap=(True, True)):
    """Lofted hull. Rows: x, half width, top, bottom, height of the widest line, squareness above and below. `at` moves it sideways."""
    loops = []
    for x, (w, zt, zb, zm, eu, el) in zip(xs, smooth(table, xs)):
        l = []
        for k in range(n):
            a = 2 * math.pi * (k + .5) / n
            c, s = math.cos(a), math.sin(a)
            e = eu if s > 0 else el
            l.append((x, at + math.copysign(abs(c) ** (2 / e), c) * w, zm + math.copysign(abs(s) ** (2 / e), s) * ((zt - zm) if s > 0 else (zm - zb))))
        loops.append(l)
    return loft(m, loops, mat, cap)


def slab(m, root, tip, mat='Skin', n=9, thick=(.12, .12), axis='y', cut=0.0):
    """Wing, tailplane or fin with a rounded nose. root and tip: (leading edge x, trailing edge x, position along the span, height)."""
    loops = []
    for t in (0, 1) if not cut else (0, 1 - cut, 1):
        a, b, s, h = (r + (q - r) * min(t, 1) for r, q in zip(root, tip))
        th = (thick[0] + (thick[1] - thick[0]) * t) * (b - a) * (.55 if cut and t == 1 else 1)
        up, lo = [], []
        for c in [.5 * (1 - math.cos(math.pi * k / n)) for k in range(n + 1)]:
            y = th / .2 * (.2969 * math.sqrt(c) - .126 * c - .3516 * c * c + .2843 * c ** 3 - .1015 * c ** 4)
            up.append((a + c * (b - a), y)); lo.append((a + c * (b - a), -y))
        pts = up + lo[::-1][1:-1]
        loops.append([(x, s, h + d) if axis == 'y' else (x, h + d, s) for x, d in pts])
    return loft(m, loops, mat)


def pane(frame, glass, quad, w=.045, depth=.03, out=None, mat='Skin'):
    """A flat window: a frame of width w around the edge and glass inside it. `quad` runs round the edge; `out` points outward."""
    q = [Vector(p) for p in quad]
    c = sum(q, Vector()) / len(q)
    nrm = sum(((q[i] - c).cross(q[(i + 1) % len(q)] - c) for i in range(len(q))), Vector()).normalized()
    if nrm.dot(Vector(out)) < 0:
        q, nrm = q[::-1], -nrm
    n = len(q)
    inner = []
    for i in range(n):                                               # inset every side by the same width
        a, b, d = q[i - 1], q[i], q[(i + 1) % n]
        e1, e2 = (b - a).normalized(), (d - b).normalized()
        n1, n2 = nrm.cross(e1), nrm.cross(e2)
        k = 1 + n1.dot(n2)
        inner.append(b + (n1 + n2) * (w / max(k, .4)))
    low = [p - nrm * depth for p in inner]
    v = [tuple(p) for p in q + inner + low]
    f = []
    for i in range(n):
        j = (i + 1) % n
        f += [(i, j, n + j, n + i), (n + i, n + j, 2 * n + j, 2 * n + i)]
    frame.add(v, f, mat)
    glass.add([tuple(p - nrm * depth * .35) for p in inner], [tuple(range(n))], 'Glass')


def cage(sections, frame, glass, w=.045, ends=(False, False), roof=None):
    """Flat-pane canopy over sections of (x sill, half sill, z sill, x top, half top, z top). `roof(i)` may name the material of a bay's roof instead of glass."""
    P = [dict(L=(a, b, c), l=(d, e, f), r=(d, -e, f), R=(a, -b, c)) for a, b, c, d, e, f in sections]
    for i, (s, t) in enumerate(zip(P[:-1], P[1:])):
        up = Vector((t['l'][0] - s['l'][0], 0, t['l'][2] - s['l'][2])).normalized()
        nr = (-up[2], 0, up[0]) if up[0] > 0 else (-1, 0, 0)
        r = roof(i) if roof else None
        if r:
            q = [s['l'], t['l'], t['r'], s['r']]
            frame.add(q, orient(q, [(0, 1, 2, 3)], lambda c: np.array(nr)), r)
        else:
            pane(frame, glass, [s['l'], t['l'], t['r'], s['r']], w, out=nr)
        for a, b, sg in (('L', 'l', 1), ('R', 'r', -1)):
            q = [s[a], s[b], t[b], t[a]]
            if (Vector(q[0]) - Vector(q[1])).length < .03:
                q = q[1:]
            pane(frame, glass, q, w, out=(0, sg, .1))
    for on, s, d in ((ends[0], P[0], -1), (ends[1], P[-1], 1)):
        if on:
            pane(frame, glass, [s['L'], s['l'], s['r'], s['R']], w, out=(d, 0, .1))


def seated(m, x, y, z, look=0.0):
    """Someone in a helmet and vest on an armoured seat. x, y, z is where the eyes are."""
    box(m, (x + .28, y, z - .28), (.10, .46, .95), 'CockpitDark', .03)
    box(m, (x + .20, y, z - .55), (.12, .40, .50), 'Seat', .03)
    loft(m, [[(x + .10 + a * d, y + b * w, z - h) for a, b in ((-1, -.7), (-1, .7), (0, 1), (1, .8), (1, -.8), (0, -1))] for h, w, d in ((.72, .20, .14), (.45, .24, .15), (.26, .25, .13), (.19, .12, .09))], 'Vest')
    for s in (1, -1):
        tube(m, [(x + .10, y + s * .25, z - .28), (x + .02, y + s * .31, z - .52), (x - .22, y + s * .20, z - .62)], [.062, .055, .042], 'Suit', 8)
    tube(m, [(x + .08, y, z - .22), (x + .06, y, z - .08)], [.06, .07], 'Suit', 8)
    prof = [(-.125 * math.cos(a), .125 * math.sin(a)) for a in ls(.02, math.pi - .5, 9)]
    lathe(m, (x + .055, y, z + .02), (0, 0, -1), [(d, r * 1.02) for d, r in prof], 'Helmet', 16)
    lathe(m, (x + .012, y, z + .0), (-1, 0, -.12), [(.0, .105), (.05, .095), (.085, .068), (.10, .02)], 'Visor', 14)
    tube(m, [(x - .03, y - .10, z - .02), (x - .10, y - .055, z - .015)], [.016, .020], 'MetalDark', 6)


def panel_board(m, x, y, z, w, h, lean=-18):
    """Instrument panel with two screens."""
    R = Matrix.Rotation(math.radians(lean), 3, 'Y')
    box(m, (x, y, z), (.06, w, h), 'CockpitDark', .02, R)
    for s in (1, -1):
        c = Vector((x, y + s * w * .24, z)) + R @ Vector((.034, 0, .01))
        box(m, tuple(c), (.008, w * .36, h * .62), 'Screen', 0, R)


def rail_missile(m, x, y, z, L=1.63, r=.089, body_='Olive', nose='SeekerGlass'):
    """Laser-guided missile with four fins amidships and four at the tail."""
    lathe(m, (x, y, z), (1, 0, 0), [(0, .002), (.012, r * .55), (.05, r * .92), (.09, r)], nose, 14)
    lathe(m, (x, y, z), (1, 0, 0), [(.09, r), (.34, r)], body_, 14)
    lathe(m, (x, y, z), (1, 0, 0), [(.34, r * 1.01), (.37, r * 1.01)], 'Ejector', 14)
    lathe(m, (x, y, z), (1, 0, 0), [(.37, r), (.98, r), (.985, r * 1.01), (1.0, r * 1.01), (1.005, r), (L, r), (L, r * .6), (L - .05, 0)], body_, 14)
    for a0, c, s in ((.62, .16, .05), (L - .24, .22, .085)):
        for k in range(4):
            t = math.radians(45 + 90 * k)
            d, u = Vector((0, math.cos(t), math.sin(t))), Vector((0, -math.sin(t), math.cos(t))) * .005
            P = [Vector((x + a, y, z)) + d * h + e * u for e in (1, -1) for a, h in ((a0, r * .9), (a0 + c * .5, r + s), (a0 + c, r + s), (a0 + c, r * .9))]
            P = [tuple(p) for p in P]
            m.add(P, orient(P, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)], tuple(sum((Vector(p) for p in P), Vector()) / 8)), body_)


def rocket_pod(m, x, y, z, L, r, holes, mat='Olive', front='MetalDark'):
    """Tube launcher. `holes` lists (radius of the circle, how many on it), with the size of a tube last."""
    size = holes[-1]
    lathe(m, (x, y, z), (1, 0, 0), [(0, r * .955), (.02, r), (L * .3, r), (L * .3 + .005, r * 1.015), (L * .3 + .03, r * 1.015), (L * .3 + .035, r), (L * .7, r), (L * .7 + .005, r * 1.015), (L * .7 + .03, r * 1.015), (L * .7 + .035, r), (L - .10, r), (L, r * .86)], mat, 26)
    lathe(m, (x, y, z), (1, 0, 0), [(.012, 0), (.012, r * .4), (.012, r * .955), (0, r * .955)], front, 26)
    lathe(m, (x, y, z), (1, 0, 0), [(L, r * .86), (L - .02, r * .5), (L - .02, 0)], front, 26)
    for R, n in holes[:-1]:
        for k in range(n):
            a = 2 * math.pi * k / n
            c = (x + .008, y + math.cos(a) * R, z + math.sin(a) * R)
            lathe(m, c, (-1, 0, 0), [(0, size), (.012, size), (.012, size * .82), (-.004, size * .8)], mat, 10)
            lathe(m, c, (-1, 0, 0), [(.002, size * .8), (.002, 0)], 'Black', 10)
            lathe(m, c, (-1, 0, 0), [(.002, size * .5), (.03, size * .22), (.036, 0)], 'Ejector', 8)


def blade(m, r0, r1, chord, z, phase, twist=9, cone=2.5, sweep=.35, tip=.45, hand=1, n=9):
    """Rotor blade in the hub's own frame (x, y in the disc, z up), pointing along `phase` degrees. `hand` 1 turns anticlockwise from above."""
    S = np.r_[np.linspace(0, 1 - tip / (r1 - r0), 13), np.linspace(1 - tip / (r1 - r0), 1, 5)[1:]]
    P = Matrix.Rotation(math.radians(phase), 3, 'Z')
    loops, uvs = [], []
    for k, s in enumerate(S):
        r = r0 + (r1 - r0) * s
        c = chord * (min(1, .42 + s * 9) if s < .07 else 1)
        back = max(0, r - (r1 - tip)) * math.tan(math.radians(sweep * 90))
        if s > .985:
            c *= .72
        th = .115 * c * (1.7 if s < .03 else 1)
        a = math.radians(twist * (.72 - s))
        up, lo = [], []
        for q in [.5 * (1 - math.cos(math.pi * i / n)) for i in range(n + 1)]:
            y = th / .2 * (.2969 * math.sqrt(q) - .126 * q - .3516 * q * q + .2843 * q ** 3 - .1015 * q ** 4)
            up.append((q, y)); lo.append((q, -y))
        l = []
        for q, y in up + lo[::-1][1:-1]:
            e, h = (.27 - q) * c - back, y                            # distance ahead of the pitch axis
            e, h = e * math.cos(a) - h * math.sin(a), e * math.sin(a) + h * math.cos(a)
            l.append(tuple(P @ Vector((r, hand * e, z + h + (r - r0) * math.tan(math.radians(cone))))))
        loops.append(l)
        uvs.append(r)
    inv = P.transposed()

    def uv(x, y, zz):
        p = inv @ Vector((x, y, zz))
        s = (p.x - r0) / (r1 - r0)
        return (.3 + s * 7.0) / ATLAS, 1 - (ROWS['blade'] + .1 + (.27 * chord - hand * p.y) / chord * .6) / ATLAS
    return loft(m, loops, 'Skin', (True, True), uv)


def hubframe(m, at, axis='z'):
    """Move a mesh built around the origin with its spin axis along z to its place. 'y' lays the disc on its side for a tail rotor."""
    if axis == 'z':
        return m.moved(lambda p: (p[0] + at[0], p[1] + at[1], p[2] + at[2]))
    return m.moved(lambda p: (p[0] + at[0], p[2] + at[1], -p[1] + at[2]))


def moved_uv(m, fn):
    """Like Mesh.moved, but texture functions keep working from the old coordinates."""
    r = Mesh()
    for f, mm, u in zip(m.f, m.m, m.uv):
        o = len(r.v)
        pts = [m.v[i] for i in f]
        r.v += [tuple(fn(p)) for p in pts]
        r.f.append(tuple(range(o, o + len(f)))); r.m.append(mm); r.n.append(None)
        if callable(u):
            table = {tuple(round(c, 5) for c in fn(p)): u(*p) for p in pts}
            r.uv.append(lambda x, y, z, t=table: t[(round(x, 5), round(y, 5), round(z, 5))])
        else:
            r.uv.append(u)
    # weld again, so that shading stays smooth
    ids, remap, v = {}, [], []
    for p in r.v:
        k = tuple(round(c, 5) for c in p)
        if k not in ids:
            ids[k] = len(v); v.append(p)
        remap.append(ids[k])
    r.v, r.f = v, [tuple(remap[i] for i in f) for f in r.f]
    return r


def disc(m, r0, r1, z, n=64):
    """Blur of the turning blades: a flat ring with the radius along the texture."""
    v = [(math.cos(2 * math.pi * k / n) * r, math.sin(2 * math.pi * k / n) * r, z) for r in (r0, r1) for k in range(n)]
    m.add(v, [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)], 'RotorBlur', lambda x, y, zz: ((math.hypot(x, y) - r0) / (r1 - r0) * .98 + .01, .5))


def decal(m, corners, uv, out, lift=.006):
    """A flat marking. corners: lower left, lower right, upper right, upper left as read; uv: (u0, v0, u1, v1)."""
    d = Vector(out).normalized() * lift
    v = [tuple(Vector(p) + d) for p in corners]
    u0, v0, u1, v1 = uv
    t = {tuple(round(c, 4) for c in p): q for p, q in zip(v, ((u0, v0), (u1, v0), (u1, v1), (u0, v1)))}
    m.add(v, orient(v, [(0, 1, 2, 3)], lambda c: np.array(out)), 'Decal', lambda x, y, z: t[(round(x, 4), round(y, 4), round(z, 4))])


def wheel(m, c, r, w):
    prof = [(-w * .36, r * .5), (-w * .5, r * .62), (-w * .5, r * .82), (-w * .40, r * .95), (-w * .25, r), (w * .25, r), (w * .40, r * .95), (w * .5, r * .82), (w * .5, r * .62), (w * .36, r * .5)]
    lathe(m, c, (0, 1, 0), prof, 'Tire', 24)
    for s in (1, -1):
        lathe(m, c, (0, s, 0), [(w * .36, r * .5), (w * .22, r * .42), (w * .22, r * .2), (w * .42, r * .16), (w * .42, 0)], 'Metal', 18)


def grille(m, c, size, normal, n=6, mat='Black'):
    """Slotted vent: a dark plate with slats across it. size: along x, height; normal: +1 or -1 in y, or 'top'."""
    x, y, z = c
    L, H = size
    if normal == 'top':
        box(m, (x, y, z), (L, H, .01), mat)
        for k in range(n):
            box(m, (x - L / 2 + (k + .5) * L / n, y, z + .008), (L / n * .45, H, .014), 'Trim', 0, Matrix.Rotation(math.radians(28), 3, 'Y'))
    else:
        box(m, (x, y, z), (L, .01, H), mat)
        for k in range(n):
            box(m, (x, y + normal * .008, z - H / 2 + (k + .5) * H / n), (L, .014, H / n * .45), 'Trim', 0, Matrix.Rotation(math.radians(28 * normal), 3, 'X'))
