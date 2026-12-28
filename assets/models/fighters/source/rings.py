"""Cross-sections kept as tables, for the F-15 and F-16: smooth curves through measured points, from which skins of any density are made.

A table has one line per station: x in metres, then points `y,z` in millimetres round the body, always the same number. A station that
appears twice is a step in the outline; ask for its rear side with side=1."""
import math
import numpy as np


def pchip(xs, v, q):
    """Smooth curve through the knots that never overshoots them. `v` holds one row per knot."""
    xs, v = np.asarray(xs, float), np.asarray(v, float)
    q = np.clip(np.atleast_1d(np.asarray(q, float)), xs[0], xs[-1])
    col = (-1,) + (1,) * (v.ndim - 1)
    h = np.diff(xs).reshape(col); d = np.diff(v, axis=0) / h
    with np.errstate(divide='ignore', invalid='ignore'):
        a, b = d[:-1], d[1:]; w1, w2 = 2 * h[1:] + h[:-1], h[1:] + 2 * h[:-1]
        inner = np.where(a * b > 0, (w1 + w2) / (w1 / a + w2 / b), 0.)
    m = np.concatenate([d[:1], inner, d[-1:]])
    i = np.clip(np.searchsorted(xs, q, side='right') - 1, 0, len(xs) - 2); H = h[i]; t = ((q - xs[i]) / h.reshape(-1)[i]).reshape(col)
    return v[i] * (1 + 2 * t) * (1 - t) ** 2 + H * m[i] * t * (1 - t) ** 2 + v[i + 1] * t * t * (3 - 2 * t) + H * m[i + 1] * t * t * (t - 1)


class Rings:
    """Table of cross-sections. rings(x, k) gives the outline at station x with k steps between neighbouring table points."""

    def __init__(self, text):
        self.blocks = [([], [])]
        for l in text.strip().splitlines():
            x, *p = l.split(); xs, v = self.blocks[-1]
            if xs and abs(xs[-1] - float(x)) < 1e-9:
                self.blocks.append(([], [])); xs, v = self.blocks[-1]
            xs.append(float(x)); v.append([[float(c) / 1000 for c in q.split(',')] for q in p])
        self.blocks = [(np.array(a), np.array(b)) for a, b in self.blocks]
        self.x0, self.x1 = self.blocks[0][0][0], self.blocks[-1][0][-1]

    def block(self, x, side=-1):
        for b in self.blocks:
            if x < b[0][-1] - 1e-9 or (abs(x - b[0][-1]) < 1e-9 and side < 0):
                return b
        return self.blocks[-1]

    def __call__(self, x, k=1, side=-1):
        xs, v = self.block(x, side); p = pchip(xs, v, x)[0]
        return p if k == 1 else pchip(np.arange(len(p)), p, np.linspace(0, len(p) - 1, (len(p) - 1) * k + 1))

    def row(self, x, k=1, side=-1):
        return [(float(x), float(a), float(b)) for a, b in self(x, k, side)]

    def z(self, x, y, side=-1):
        """Height of the outline at distance y from the middle, where it is a single curve over y."""
        p = self(x, 4, side); o = np.argsort(p[:, 0]); return float(np.interp(y, p[o, 0], p[o, 1]))

    def y(self, x, z, side=-1):
        p = self(x, 4, side); o = np.argsort(p[:, 1]); return float(np.interp(z, p[o, 1], p[o, 0]))


def stations(rings, step, lo=-1e9, hi=1e9):
    """(x, side) for a smooth skin: the table's own stations with others between them, no further apart than step(x)."""
    out = []
    for n, (xs, _) in enumerate(rings.blocks):
        xs = [x for x in xs if lo - 1e-9 <= x <= hi + 1e-9]; s = 1 if n else -1
        for a, b in zip(xs, xs[1:]):
            k = max(1, math.ceil((b - a) / step((a + b) / 2) - .2)); out += [(a + (b - a) * i / k, s if i else (1 if n else -1)) for i in range(k)]
        if xs:
            out.append((xs[-1], -1 if n < len(rings.blocks) - 1 else s))
    return out


def soften(skins, angle=24):
    """Average the normals where separate sheets meet at a shallow angle, so that their joint can't be seen; real creases stay sharp."""
    at = {}
    for s in skins:
        for v in s.bm.verts:
            at.setdefault(tuple(round(c, 4) for c in v.co), []).append((v, s.nl))
    c = math.cos(math.radians(angle))
    for group in at.values():
        n = [v[l].copy() for v, l in group]
        for (v, l), a in zip(group, n):
            m = sum((b for b in n if a.dot(b) > c), a * 0)
            if m.length > 1e-6:
                v[l] = m.normalized()


def split(skin, point, normal, where):
    """Cut a skin's faces along a plane without removing anything."""
    import bmesh
    from mathutils import Vector
    fs = [f for f in skin.bm.faces if where(f.calc_center_median())]
    geom = set(fs)
    for f in fs:
        geom |= set(f.edges) | set(f.verts)
    bmesh.ops.bisect_plane(skin.bm, geom=list(geom), dist=1e-5, plane_co=Vector(point), plane_no=Vector(normal))
    skin.bm.normal_update()
