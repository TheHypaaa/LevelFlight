"""Small mesh-building toolkit on top of bpy, working in the design frame of shape.py."""
import math
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
import shape as S

CG = 11.3          # model origin: metres aft of the nose, on the waterline
NODES = {}


def B(p):
    """Design frame -> Blender (nose -Y, left +X, up +Z), which exports to glTF +Z forward, +Y up."""
    return Vector((p[1], p[0] - CG, p[2]))


class Mesh:
    """Polygon soup in the design frame. Faces carry material, uv mode; loops may carry normals."""

    def __init__(self):
        self.v, self.f, self.m, self.uv, self.n = [], [], [], [], []

    def add(self, verts, faces, mat, uv=None, normals=None):
        o = len(self.v)
        self.v += [tuple(p) for p in verts]
        for f in faces:
            self.f.append(tuple(i + o for i in f))
            self.m.append(mat)
            self.uv.append(uv)
            self.n.append([tuple(normals[i]) for i in f] if normals is not None else None)
        return self

    def extend(self, o):
        k = len(self.v)
        self.v += o.v
        self.f += [tuple(i + k for i in f) for f in o.f]
        self.m += o.m
        self.uv += o.uv
        self.n += o.n
        return self

    def mirrored(self):
        r = Mesh()
        r.v = [(x, -y, z) for x, y, z in self.v]
        r.f = [f[::-1] for f in self.f]
        r.m, r.uv = list(self.m), list(self.uv)
        r.n = [None if n is None else [(a, -b, c) for a, b, c in n[::-1]] for n in self.n]
        return r

    def both(self):
        r = Mesh().extend(self)
        return r.extend(self.mirrored())

    def moved(self, fn):
        r = Mesh().extend(self)
        r.v = [tuple(fn(p)) for p in r.v]
        r.n = [None] * len(r.f)
        return r


def material(name):
    return bpy.data.materials.get(name) or bpy.data.materials.new(name)


def node(name, parent=None, at=(0, 0, 0), xdir=None, up=None):
    """Empty used as a pivot. Local X runs along the hinge when xdir (design-frame vector) is given."""
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = .2
    bpy.context.scene.collection.objects.link(e)
    M = Matrix.Translation(B(at))
    if xdir is not None:
        X = Vector((xdir[1], xdir[0], xdir[2])).normalized()
        u = Vector((up[1], up[0], up[2])) if up else Vector((0, 0, 1))
        Y = u.cross(X).normalized()
        M = M @ Matrix((X, Y, X.cross(Y))).transposed().to_4x4()
    NODES[name] = M
    if parent:
        e.parent = bpy.data.objects[parent]
        e.matrix_local = NODES[parent].inverted() @ M
    else:
        e.matrix_local = M
    return e


def build(name, mesh, parent, angle=35, weld=1e-4):
    """Create a Blender object whose origin is the parent's pivot."""
    M = NODES[parent].inverted()
    me = bpy.data.meshes.new(name)
    # the design->Blender map swaps handedness, so reverse windings
    me.from_pydata([M @ B(p) for p in mesh.v], [], [f[::-1] for f in mesh.f])
    names = sorted(set(mesh.m))
    for n in names:
        me.materials.append(material(n))
    me.polygons.foreach_set('material_index', [names.index(m) for m in mesh.m])
    uvl = me.uv_layers.new(name='UVMap')
    R = M.to_3x3()
    want, uvs = [], []
    for f, mode, nn in zip(mesh.f, mesh.uv, mesh.n):
        for k, i in list(enumerate(f))[::-1]:
            x, y, z = mesh.v[i]
            if isinstance(mode, str):
                a, b = S.atlas(mode, x, abs(y), z)
                uvs += [a / S.ATLAS, 1 - b / S.ATLAS]
            elif callable(mode):
                uvs += list(mode(x, y, z))
            else:
                uvs += [.9995, .0005]
            want.append(None if nn is None else R @ Vector((nn[k][1], nn[k][0], nn[k][2])))
    uvl.data.foreach_set('uv', uvs)
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(angle))
    if any(w is not None for w in want):
        auto = [c.vector.copy() for c in me.corner_normals]
        me.normals_split_custom_set([(w.normalized() if w is not None and w.length > .1 else a) for w, a in zip(want, auto)])
    me.validate()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    o.parent = bpy.data.objects[parent]
    NODES[name] = NODES[parent]
    return o


# ---------------------------------------------------------------- primitives
def grid(rows, flip=False, close=False):
    """Quads between equal-length rows of points; degenerate quads collapse to triangles."""
    n = len(rows[0])
    v = [p for r in rows for p in r]
    f = []
    for i in range(len(rows) - 1):
        for j in range(n if close else n - 1):
            k = (j + 1) % n
            q = [i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j]
            q = [a for t, a in enumerate(q) if math.dist(v[a], v[q[t - 1]]) > 1e-6]
            if len(q) > 2:
                f.append(tuple(q[::-1] if flip else q))
    return v, f


def orient(v, f, ref):
    """Wind faces so normals point away from `ref` (point, or function of face centre -> direction)."""
    out = []
    for q in f:
        p = [np.array(v[i], float) for i in q]
        c = sum(p) / len(p)
        n = sum(np.cross(p[i] - c, p[(i + 1) % len(p)] - c) for i in range(len(p)))
        d = ref(c) if callable(ref) else c - np.array(ref, float)
        out.append(q if np.dot(n, d) >= 0 else q[::-1])
    return out


def wind(v, f, ref):
    """Like `orient`, but turns all faces of one `grid` together, for sheets where single faces lie too close to edge-on to `ref`."""
    total = 0
    for q in f:
        p = [np.array(v[i], float) for i in q]
        c = sum(p) / len(p)
        total += np.dot(sum(np.cross(p[i] - c, p[(i + 1) % len(p)] - c) for i in range(len(p))), ref(c))
    return f if total >= 0 else [q[::-1] for q in f]


def loft(mesh, loops, mat, cap=(True, True), uv=None, inward=False):
    """Closed-section loft, oriented outward from the loops' centre line."""
    cs = [np.mean(np.array(l, float), axis=0) for l in loops]
    v, f = grid(loops, close=True)
    n = len(loops[0])
    C = np.array(cs)
    out = []
    for q in f:
        i = min(min(q) // n, len(loops) - 2)
        p = [np.array(v[a], float) for a in q]
        c = sum(p) / len(p)
        nn = sum(np.cross(p[k] - c, p[(k + 1) % len(p)] - c) for k in range(len(p)))
        d = c - (C[i] + C[i + 1]) / 2
        out.append(q if (np.dot(nn, d) >= 0) != inward else q[::-1])
    mesh.add(v, out, mat, uv)
    for k, on in enumerate(cap):
        if on:
            l = loops[0] if k == 0 else loops[-1]
            other = cs[1] if k == 0 else cs[-2]
            mesh.add(l, orient(l, [tuple(range(n))], other if not inward else 2 * cs[0 if k == 0 else -1] - other), mat, uv)
    return mesh


def ring(c, axis, r, n, squash=1.0, phase=0.0, ref=None):
    a = Vector(axis).normalized()
    u = a.cross(Vector(ref) if ref else (Vector((0, 0, 1)) if abs(a.z) < .9 else Vector((1, 0, 0)))).normalized()
    w = a.cross(u)
    return [tuple(Vector(c) + u * (r * math.cos(t)) + w * (r * squash * math.sin(t)))
            for t in (2 * math.pi * (k + phase) / n for k in range(n))]


def tube(mesh, pts, radii, mat, n=12, cap=(True, True), uv=None):
    """Round bar through points with a radius at each."""
    loops = []
    ref = None
    for i, p in enumerate(pts):
        a = Vector(pts[min(i + 1, len(pts) - 1)]) - Vector(pts[max(i - 1, 0)])
        if ref is None:
            ref = Vector((0, 0, 1)) if abs(a.normalized().z) < .8 else Vector((1, 0, 0))
        loops.append(ring(p, a, max(radii[i], 1e-4), n, ref=ref))
    return loft(mesh, loops, mat, cap, uv)


def lathe(mesh, c, axis, prof, mat, n=32, uv=None):
    """prof: (distance along axis, radius)."""
    a = Vector(axis).normalized()
    v, f = grid([ring(Vector(c) + a * d, a, max(r, 1e-4), n) for d, r in prof], close=True)
    out = []
    for q in f:
        i = min(q) // n
        p = [np.array(v[k], float) for k in q]
        cc = sum(p) / len(p)
        nn = sum(np.cross(p[k] - cc, p[(k + 1) % len(p)] - cc) for k in range(len(p)))
        d0, r0 = prof[i]
        d1, r1 = prof[i + 1]
        rad = cc - np.array(c, float)
        ax = np.array(a)
        rad = rad - ax * np.dot(rad, ax)
        L = np.linalg.norm(rad)
        rad = rad / L if L > 1e-6 else rad
        want = rad * (d1 - d0) - ax * (r1 - r0)
        out.append(q if np.dot(nn, want) >= 0 else q[::-1])
    mesh.add(v, out, mat, uv)
    return mesh


def box(mesh, c, size, mat, bevel=0.0, rot=None, taper=1.0):
    """Box centred at c, optionally bevelled and rotated (3x3) about its centre."""
    sx, sy, sz = (s / 2 for s in size)
    b = min(bevel, sx * .9, sy * .9, sz * .9)
    loops = []
    for z, ins in ([(-sz, b), (-sz + b, 0), (sz - b, 0), (sz, b)] if b else [(-sz, 0), (sz, 0)]):
        k = taper if z > 0 else 1
        X, Y = (sx - ins) * k, (sy - ins) * k
        if b:
            loops.append([(-X + b, -Y, z), (X - b, -Y, z), (X, -Y + b, z), (X, Y - b, z),
                          (X - b, Y, z), (-X + b, Y, z), (-X, Y - b, z), (-X, -Y + b, z)])
        else:
            loops.append([(-X, -Y, z), (X, -Y, z), (X, Y, z), (-X, Y, z)])
    R = Matrix(rot) if rot is not None else Matrix.Identity(3)
    loops = [[tuple(R @ Vector(p) + Vector(c)) for p in l] for l in loops]
    return loft(mesh, loops, mat)


# ---------------------------------------------------------------- skins that can be cut
class Skin:
    """Half-hull sheet held as a bmesh with analytic normals, so panels cut out of it shade seamlessly."""

    def __init__(self):
        self.bm = bmesh.new()
        self.nl = self.bm.verts.layers.float_vector.new('n')
        self.ul = self.bm.faces.layers.int.new('uv')
        self.ml = self.bm.faces.layers.int.new('mat')
        self.modes, self.mats = [], []

    def sheet(self, rows, want, mode, mat='Skin'):
        """mode/mat: name or function(face centre) -> name."""
        v, f = grid(rows)
        f = orient(v, f, want)
        n = np.zeros((len(v), 3))
        P = np.array(v, float)
        key, uniq = {}, []
        for i, p in enumerate(v):          # merge coincident points for smooth normals
            uniq.append(key.setdefault(tuple(round(c, 5) for c in p), i))
        for q in f:
            c = P[list(q)].mean(0)
            nn = sum(np.cross(P[q[k]] - c, P[q[(k + 1) % len(q)]] - c) for k in range(len(q)))
            for i in q:
                n[uniq[i]] += nn
        n = n[uniq]
        n[np.abs(P[:, 1]) < 1e-5, 1] = 0
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
        bv = {}
        for i, p in enumerate(v):
            if uniq[i] == i:
                bv[i] = self.bm.verts.new(p)
                bv[i][self.nl] = Vector(n[i])
        for q in f:
            ids = []
            for i in q:
                if uniq[i] not in ids:
                    ids.append(uniq[i])
            if len(ids) < 3:
                continue
            try:
                face = self.bm.faces.new([bv[i] for i in ids])
            except ValueError:
                continue
            c = P[list(q)].mean(0)
            face[self.ul] = self._idx(self.modes, mode(c) if callable(mode) else mode)
            face[self.ml] = self._idx(self.mats, mat(c) if callable(mat) else mat)

    def take(self, mesh, pick):
        """Moves the faces of a finished mesh for which `pick(centre, normal)` holds into this skin."""
        keep = [[], [], [], []]
        seen = {}
        for q, m, u, n in zip(mesh.f, mesh.m, mesh.uv, mesh.n):
            P = np.array([mesh.v[i] for i in q], float)
            nn = np.cross(P[1] - P[0], P[2] - P[0])
            if n is None or not pick(P.mean(0), nn / (np.linalg.norm(nn) + 1e-12)):
                for lst, k in zip(keep, (q, m, u, n)):
                    lst.append(k)
                continue
            vs = []
            for i, k in zip(q, n):
                key = tuple(round(c, 5) for c in mesh.v[i])
                if key not in seen:
                    seen[key] = self.bm.verts.new(mesh.v[i])
                    seen[key][self.nl] = Vector(k)
                if seen[key] not in vs:
                    vs.append(seen[key])
            if len(vs) > 2:
                face = self.bm.faces.new(vs)
                face[self.ul], face[self.ml] = self._idx(self.modes, u), self._idx(self.mats, m)
        mesh.f, mesh.m, mesh.uv, mesh.n = keep

    @staticmethod
    def _idx(lst, k):
        if k not in lst:
            lst.append(k)
        return lst.index(k)

    def _take(self, faces):
        ids, v, n, f = {}, [], [], []
        for q in faces:
            r = []
            for x in q.verts:
                if x not in ids:
                    ids[x] = len(v)
                    v.append(tuple(x.co))
                    n.append(tuple(x[self.nl]))
                r.append(ids[x])
            f.append(tuple(r))
        return v, n, f, [self.modes[q[self.ul]] for q in faces], [self.mats[q[self.ml]] for q in faces]

    def cut(self, poly, plane, where=lambda c, n: True):
        """Cut the prism over polygon `poly` ('xy' or 'xz' coordinates) out of the skin; returns a Panel."""
        ax = (0, 1) if plane == 'xy' else (0, 2)
        proj = Vector((0, 0, 1)) if plane == 'xy' else Vector((0, 1, 0))
        xs, ys = [p[0] for p in poly], [p[1] for p in poly]

        def near(q, lo, hi):
            a = [x.co[ax[0]] for x in q.verts]
            b = [x.co[ax[1]] for x in q.verts]
            return max(a) > lo[0] and min(a) < hi[0] and max(b) > lo[1] and min(b) < hi[1]

        self.bm.normal_update()
        for i in range(len(poly)):
            p, q = poly[i], poly[(i + 1) % len(poly)]
            e = 1e-4
            lo = (min(p[0], q[0]) - e, min(p[1], q[1]) - e)
            hi = (max(p[0], q[0]) + e, max(p[1], q[1]) + e)
            fs = [f for f in self.bm.faces if near(f, lo, hi) and where(f.calc_center_median(), f.normal)]
            if not fs:
                continue
            geom = set(fs)
            for f in fs:
                geom |= set(f.edges) | set(f.verts)
            P, D = Vector((0, 0, 0)), Vector((0, 0, 0))
            P[ax[0]], P[ax[1]] = p
            D[ax[0]], D[ax[1]] = q[0] - p[0], q[1] - p[1]
            bmesh.ops.bisect_plane(self.bm, geom=list(geom), dist=1e-5, plane_co=P, plane_no=D.cross(proj).normalized())
            self.bm.normal_update()   # the `where` filters read normals of freshly split faces

        def inside(c):
            a, b, r = c[ax[0]], c[ax[1]], False
            for i in range(len(poly)):
                (x1, y1), (x2, y2) = poly[i], poly[i - 1]
                if (y1 > b) != (y2 > b) and a < (x2 - x1) * (b - y1) / (y2 - y1) + x1:
                    r = not r
            return r

        fs = [f for f in self.bm.faces if where(f.calc_center_median(), f.normal) and inside(f.calc_center_median())]
        panel = Panel(*self._take(fs))
        bmesh.ops.delete(self.bm, geom=fs, context='FACES')
        return panel

    def rest(self):
        v, n, f, u, m = self._take(list(self.bm.faces))
        r = Mesh()
        for q, uu, mm in zip(f, u, m):
            r.f.append(q); r.m.append(mm); r.uv.append(uu); r.n.append([n[i] for i in q])
        r.v = v
        return r


class Panel:
    """A piece of skin that was cut out; can become a door, a glass pane, or the walls of a bay."""

    def __init__(self, v, n, f, uv, mat):
        self.v, self.n, self.f, self.uv, self.m = v, n, f, uv, mat
        cnt = {}
        for q in f:
            for k in range(len(q)):
                a, b = q[k], q[(k + 1) % len(q)]
                cnt[(a, b)] = 1
        self.edge = [(a, b) for (a, b) in cnt if (b, a) not in cnt]

    def rim(self, skip_center=True):
        return [(a, b) for a, b in self.edge if not (skip_center and abs(self.v[a][1]) < 1e-4 and abs(self.v[b][1]) < 1e-4)]

    def outer(self, mat=None, uv=True):
        r = Mesh()
        r.v = list(self.v)
        for q, u, m in zip(self.f, self.uv, self.m):
            r.f.append(q); r.m.append(mat or m); r.uv.append(u if uv else None); r.n.append([self.n[i] for i in q])
        return r

    def slab(self, th, inner, mat=None, skip_center=False):
        """Outer skin plus an inner face and rim, i.e. a door leaf."""
        r = self.outer(mat)
        iv = [tuple(np.array(p) - th * np.array(n)) for p, n in zip(self.v, self.n)]
        r.add(iv, [q[::-1] for q in self.f], inner)
        for a, b in self.rim(skip_center):
            r.add([self.v[a], self.v[b], iv[b], iv[a]], [(3, 2, 1, 0)], inner)
        return r

    def cavity(self, to, mat, roof=None, skip_center=True):
        """Walls from the opening inwards to `to(point)`, plus the back wall."""
        r = Mesh()
        iv = [tuple(to(p)) for p in self.v]
        for a, b in self.rim(skip_center):
            r.add([self.v[a], self.v[b], iv[b], iv[a]], [(0, 1, 2, 3)], mat)
        r.add(iv, list(self.f), roof or mat)
        return r
