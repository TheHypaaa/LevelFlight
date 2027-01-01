"""Builds hard-edged ship parts, shades them by how enclosed they are, and writes a small GLB.

Ship axes in metres: x to starboard, y up from the waterline, z toward the bow.
Colour and shading live in the vertices, so a ship needs no texture of its own.
"""
import json
import math
import struct
import numpy as np

HULL, LIGHT, DARK, DECK = (.262, .284, .300), (.330, .352, .366), (.045, .049, .054), (.072, .077, .082)
WHITE, BLACK, RED, YELLOW, BOOT = (.62, .63, .62), (.012, .013, .014), (.42, .035, .025), (.62, .4, .025), (.15, .026, .02)


class Kit:
    def __init__(self):
        self.parts = {}
        self.pivots = {}
        self.node, self.mat, self.col = 'Main', 'Paint', HULL
        self.offset = np.zeros(3)

    def use(self, node=None, col=None, mat=None):
        if node: self.node = node
        if col is not None: self.col = col
        self.mat = mat or 'Paint'
        return self

    def pivot(self, node, at):
        self.pivots[node] = np.array(at, float)

    # ---------------------------------------------------------------- faces
    def tris(self, p, n=None):
        """p: (m, 3, 3). Flat normals unless given."""
        p = np.asarray(p, float) + self.offset
        c = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
        l = np.linalg.norm(c, axis=1)
        ok = l > 1e-7
        p, c, l = p[ok], c[ok], l[ok]
        n = np.repeat((c / l[:, None])[:, None], 3, 1) if n is None else np.asarray(n, float)[ok]
        self.parts.setdefault((self.node, self.mat), []).append((p, n, np.tile(np.array(self.col, float), (len(p), 3, 1))))

    def quad(self, a, b, c, d):
        self.tris([[a, b, c], [a, c, d]])

    def solid(self, faces, centre=None):
        """Faces of a convex solid, turned to face outward."""
        pts = np.array([q for f in faces for q in f], float)
        mid = pts.mean(0) if centre is None else np.array(centre, float)
        out = []
        for f in faces:
            f = [np.array(q, float) for q in f]
            nrm = np.zeros(3)
            for i in range(1, len(f) - 1):
                nrm += np.cross(f[i] - f[0], f[i + 1] - f[0])
            if np.dot(nrm, np.mean(f, 0) - mid) < 0: f = f[::-1]
            out += [[f[0], f[i], f[i + 1]] for i in range(1, len(f) - 1)]
        self.tris(out)

    def prism(self, lower, upper, caps=(True, True)):
        """Skin between two outlines with the same number of points."""
        n = len(lower)
        f = [[lower[i], lower[(i + 1) % n], upper[(i + 1) % n], upper[i]] for i in range(n)]
        mid = np.mean(list(lower) + list(upper), 0)
        if caps[0]: f.append(list(lower))
        if caps[1]: f.append(list(upper))
        self.solid(f, mid)

    def slab(self, outline, y0, y1, grow=0.0, caps=(True, True)):
        """An outline of (x, z) points pulled up from y0 to y1. `grow` spreads the top."""
        o = np.array(outline, float)
        m = o.mean(0)
        d = o - m
        top = m + d * (1 + grow / np.maximum(np.abs(d), 1e-6).max(0))
        self.prism([(x, y0, z) for x, z in o], [(x, y1, z) for x, z in top], caps)

    def box(self, x, y, z, w, h, l, yaw=0., top=None, shift=(0, 0)):
        """Middle of the underside, then size. `top` is the width and length at the top."""
        tw, tl = top or (w, l)
        c, s = math.cos(yaw), math.sin(yaw)
        at = lambda a, b, yy: (x + a * c + b * s, yy, z - a * s + b * c)
        lo = [at(i * w / 2, j * l / 2, y) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        hi = [at(i * tw / 2 + shift[0], j * tl / 2 + shift[1], y + h) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        self.prism(lo, hi)

    def tube(self, a, b, r, r2=None, n=8, caps=True):
        a, b = np.array(a, float), np.array(b, float)
        r2 = r if r2 is None else r2
        d = b - a
        d /= np.linalg.norm(d)
        u = np.cross(d, (0, 1, 0) if abs(d[1]) < .9 else (1, 0, 0))
        u /= np.linalg.norm(u)
        v = np.cross(d, u)
        q = np.arange(n + 1) / n * 2 * math.pi
        ring = np.cos(q)[:, None] * u + np.sin(q)[:, None] * v
        A, B = a + ring * r, b + ring * r2
        T, N = [], []
        for i in range(n):
            T += [[A[i], B[i + 1], A[i + 1]], [A[i], B[i], B[i + 1]]]
            N += [[ring[i], ring[i + 1], ring[i + 1]], [ring[i], ring[i], ring[i + 1]]]
        T, N = np.array(T), np.array(N)
        if np.dot(np.cross(T[0, 1] - T[0, 0], T[0, 2] - T[0, 0]), N[0, 0]) < 0: T, N = T[:, ::-1], N[:, ::-1]
        self.tris(T, N)
        if caps:
            for c, R, k in ((a, A, -1), (b, B, 1)):
                f = np.array([[c, R[i], R[i + 1]] for i in range(n)])
                nn = np.cross(f[0, 1] - f[0, 0], f[0, 2] - f[0, 0])
                self.tris(f if np.dot(nn, d) * k > 0 else f[:, ::-1])

    def ball(self, c, r, squash=1., low=-90, n=12, rows=7):
        lat = np.radians(np.linspace(low, 90, rows + 1))
        lon = np.arange(n + 1) / n * 2 * math.pi
        N = np.array([[(math.cos(a) * math.cos(b), math.sin(a), math.cos(a) * math.sin(b)) for b in lon] for a in lat])
        P = N * (r, r * squash, r) + np.array(c, float)
        T, M = [], []
        for i in range(rows):
            for j in range(n):
                T += [[P[i, j], P[i + 1, j], P[i + 1, j + 1]], [P[i, j], P[i + 1, j + 1], P[i, j + 1]]]
                M += [[N[i, j], N[i + 1, j], N[i + 1, j + 1]], [N[i, j], N[i + 1, j + 1], N[i, j + 1]]]
        self.tris(T, M)

    def rail(self, path, h=1.05, step=2.4, r=.035):
        """Posts and two wires along a line of points at walking level."""
        path = [np.array(p, float) for p in path]
        up = np.array((0, 1, 0))
        for a, b in zip(path[:-1], path[1:]):
            l = np.linalg.norm(b - a)
            if l < .05: continue
            for k in (h, h * .52): self.tube(a + up * k, b + up * k, r, n=3, caps=False)
            for i in range(max(1, int(round(l / step)))):
                p = a + (b - a) * i / max(1, int(round(l / step)))
                self.tube(p, p + up * h, r * 1.2, n=3, caps=False)

    def loft(self, rings, colour=None, crease=35, flip=False):
        """Skin over open or closed rings of points. Smooth except over edges sharper than `crease` degrees. `colour` picks a colour from a face centre."""
        R = np.array(rings, float)
        m, n = R.shape[:2]
        Q = []
        for i in range(m - 1):
            for j in range(n - 1):
                a, b, c, d = R[i, j], R[i + 1, j], R[i + 1, j + 1], R[i, j + 1]
                Q += [[a, b, c], [a, c, d]]
        Q = np.array(Q)
        if flip: Q = Q[:, ::-1]
        nn = np.cross(Q[:, 1] - Q[:, 0], Q[:, 2] - Q[:, 0])
        area = np.linalg.norm(nn, axis=1)
        ok = area > 1e-6
        Q, nn = Q[ok], nn[ok]
        unit = nn / np.linalg.norm(nn, axis=1, keepdims=True)
        key = {}
        for t in range(len(Q)):
            for k in range(3): key.setdefault(tuple(np.round(Q[t, k], 3)), []).append(t)
        lim, N = math.cos(math.radians(crease)), np.zeros_like(Q)
        for t in range(len(Q)):
            for k in range(3):
                near = [s for s in key[tuple(np.round(Q[t, k], 3))] if np.dot(unit[s], unit[t]) > lim]
                v = nn[near].sum(0)
                N[t, k] = v / np.linalg.norm(v)
        if colour is None: return self.tris(Q, N)
        keep, mid = self.col, Q.mean(1)
        cols = [colour(p) for p in mid]
        for c in set(cols):
            s = np.array([q == c for q in cols])
            self.col = c
            self.tris(Q[s], N[s])
        self.col = keep

    # ---------------------------------------------------------------- output
    def finish(self, longest=7.0):
        """Merge, and split big triangles so the shading has points to live on."""
        out = {}
        for key, lst in self.parts.items():
            p, n, c = (np.concatenate([q[i] for q in lst]) for i in range(3))
            for _ in range(9):
                e = np.stack([np.linalg.norm(p[:, (i + 1) % 3] - p[:, i], axis=1) for i in range(3)], 1)
                big = e.max(1) > longest
                if not big.any(): break
                P, M, C, k = p[big], n[big], c[big], e[big].argmax(1)
                r = np.arange(len(P))
                roll = lambda X: np.stack([X[r, k], X[r, (k + 1) % 3], X[r, (k + 2) % 3]], 1)
                P, M, C = roll(P), roll(M), roll(C)
                mp, mn = (P[:, 0] + P[:, 1]) / 2, M[:, 0] + M[:, 1]
                mn /= np.linalg.norm(mn, axis=1, keepdims=True)
                j = lambda X, mid: np.concatenate([np.stack([X[:, 0], mid, X[:, 2]], 1), np.stack([mid, X[:, 1], X[:, 2]], 1)])
                p, n, c = np.concatenate([p[~big], j(P, mp)]), np.concatenate([n[~big], j(M, mn)]), np.concatenate([c[~big], j(C, C[:, 0])])
            out[key] = [p, n, c]
        return out


def shade(parts, samples=48, reach=11.0, extra=None, lit=None):
    """Darken corners and recesses, using Blender's ambient occlusion baked to vertices. `lit` picks out places with lamps of their own."""
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    keys = list(parts)
    P = np.concatenate([parts[k][0] for k in keys])
    N = np.concatenate([parts[k][1] for k in keys])
    allp = P if extra is None else np.concatenate([P, extra])
    me = bpy.data.meshes.new('ship')
    v = allp.reshape(-1, 3)
    me.vertices.add(len(v)); me.vertices.foreach_set('co', v.astype('f4').ravel())
    me.loops.add(len(v)); me.loops.foreach_set('vertex_index', np.arange(len(v), dtype='i4'))
    me.polygons.add(len(allp)); me.polygons.foreach_set('loop_start', np.arange(0, len(v), 3, dtype='i4'))
    me.update(calc_edges=True); me.validate()
    a = me.color_attributes.new('ao', 'FLOAT_COLOR', 'CORNER')
    me.color_attributes.active_color = a
    ob = bpy.data.objects.new('ship', me)
    sc = bpy.context.scene
    sc.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    m = bpy.data.materials.new('m'); me.materials.append(m)
    w = bpy.data.worlds.new('w'); sc.world = w; w.light_settings.distance = reach
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = samples
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    d = np.zeros(len(v) * 4, 'f4'); me.color_attributes['ao'].data.foreach_get('color', d)
    ao = d.reshape(-1, 4)[:len(P) * 3, 0].reshape(-1, 3)
    # Corners at the same spot facing the same way share their light, which removes the noise.
    _, inv = np.unique(np.concatenate([np.round(P.reshape(-1, 3), 2), np.round(N.reshape(-1, 3), 1)], 1), axis=0, return_inverse=True)
    inv = inv.ravel()
    ao = (np.bincount(inv, ao.ravel()) / np.bincount(inv))[inv].reshape(-1, 3)
    i = 0
    for k in keys:
        n = len(parts[k][0])
        light = .25 + .75 * np.clip(ao[i:i + n], 0, 1) ** 1.1
        if lit is not None: light = np.where(lit(parts[k][0].mean(1))[:, None], 1.35 + .5 * light, light)
        if k[1] != 'Lamp': parts[k][2] = parts[k][2] * light[..., None]
        i += n
    return parts


def write(path, parts, pivots, name):
    blob, views, acc, nodes, meshes = bytearray(), [], [], [], []
    mats = sorted({m for _, m in parts})

    def put(a, kind, comp, target, norm=False, bounds=False):
        while len(blob) % 4: blob.append(0)
        b = a.tobytes()
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(b), 'target': target, **({'byteStride': a.strides[0]} if target == 34962 else {})})
        blob.extend(b)
        acc.append({'bufferView': len(views) - 1, 'componentType': comp, 'count': len(a), 'type': kind, **({'normalized': True} if norm else {}),
                    **({'min': a.min(0).tolist(), 'max': a.max(0).tolist()} if bounds else {})})
        return len(acc) - 1

    total = 0
    for node in dict.fromkeys(k[0] for k in parts):
        prims, at = [], pivots.get(node, np.zeros(3))
        for (nd, mat), (p, n, c) in parts.items():
            if nd != node: continue
            # glTF is right-handed, so starboard is -x in the file and triangles turn the other way.
            p, n, c = p[:, ::-1], n[:, ::-1], c[:, ::-1]
            pos = ((p.reshape(-1, 3) - at) * (-1, 1, 1)).astype('<f4')
            nr = np.zeros((len(pos), 4), 'i1'); nr[:, :3] = np.round(n.reshape(-1, 3) * (-127, 127, 127))
            cl = np.full((len(pos), 4), 65535, '<u2'); cl[:, :3] = np.round(np.clip(c.reshape(-1, 3), 0, 1) * 65535)
            row = np.concatenate([np.round(pos * 500).astype('i8'), nr[:, :3].astype('i8'), (cl[:, :3] >> 7).astype('i8')], 1)
            _, first, inv = np.unique(row, axis=0, return_index=True, return_inverse=True)
            inv = inv.ravel()
            total += len(p)
            prims.append({'attributes': {'POSITION': put(pos[first], 'VEC3', 5126, 34962, bounds=True), 'NORMAL': put(nr[first].copy(), 'VEC3', 5120, 34962, True),
                                         'COLOR_0': put(cl[first].copy(), 'VEC4', 5123, 34962, True)},
                          'indices': put(inv.astype('<u4'), 'SCALAR', 5125, 34963), 'material': mats.index(mat)})
        meshes.append({'name': node, 'primitives': prims})
        nodes.append({'name': node, 'mesh': len(meshes) - 1, 'translation': [float(q) for q in at * (-1, 1, 1)]})
    look = {'Paint': (0, .65), 'Glass': (.2, .08), 'Radome': (0, .45), 'Lamp': (0, .5)}
    j = {'asset': {'version': '2.0', 'generator': 'ship_kit.py', 'copyright': 'LevelFlight project'}, 'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'],
         'scene': 0, 'scenes': [{'name': name, 'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes,
         'materials': [{'name': m, 'pbrMetallicRoughness': {'metallicFactor': look[m][0], 'roughnessFactor': look[m][1]}, **({'emissiveFactor': [1, 1, 1]} if m == 'Lamp' else {})} for m in mats],
         'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': 0}]}
    while len(blob) % 4: blob.append(0)
    j['buffers'][0]['byteLength'] = len(blob)
    head = json.dumps(j, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(head) + len(blob)) + struct.pack('<I4s', len(head), b'JSON') + head + struct.pack('<I4s', len(blob), b'BIN\0') + blob)
    print(path, total, 'triangles', round((28 + len(head) + len(blob)) / 1e6, 2), 'MB')
