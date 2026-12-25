"""Small helpers for the drone models: smooth lofts, wings, and a GLB writer. Needs numpy and Pillow.

Game axes throughout: metres, x to the left wing tip, y up, z to the nose.
"""
import io
import json
import os
import struct
import numpy as np


class Part:
    """Triangles of one material. `add` takes a grid of points and works the normals out from it."""

    def __init__(self):
        self.p, self.n, self.t, self.i, self.count = [], [], [], [], 0

    def raw(self, p, n, t, i):
        self.p.append(np.asarray(p, float)); self.n.append(np.asarray(n, float)); self.t.append(np.asarray(t, float))
        self.i.append(np.asarray(i).reshape(-1, 3) + self.count); self.count += len(p)

    def add(self, grid, uv, out=None, keep=None, wrap=False):
        """grid: rows x columns x 3. `out` is a point inside, so that normals face away from it, or a grid of rough directions."""
        g = np.asarray(grid, float); m, w = g.shape[:2]
        du = np.gradient(g, axis=1); dv = np.gradient(g, axis=0)
        if wrap:                                                     # first and last column are the same place
            du[:, 0] = du[:, -1] = (g[:, 1] - g[:, -2]) / 2
        n = np.cross(du, dv); size = np.linalg.norm(n, axis=-1, keepdims=True)
        n = np.where(size > 1e-12, n / np.maximum(size, 1e-12), 0)
        if out is not None:
            d = np.asarray(out, float); d = d if d.ndim == 3 else g - d
            n = n * np.where((n * d).sum(-1, keepdims=True) < 0, -1, 1)
        a = (np.arange(m - 1)[:, None] * w + np.arange(w - 1)[None]).ravel(); q = np.stack([a, a + 1, a + w, a + 1, a + w + 1, a + w], -1)
        if keep is not None:
            q = q[np.asarray(keep).ravel()]
        self.raw(g.reshape(-1, 3), n.reshape(-1, 3), np.asarray(uv, float).reshape(-1, 2), q)

    def fan(self, ring, normal, t):
        """A flat lid on a closed line of points."""
        r = np.asarray(ring, float); c = r.mean(0); p = np.vstack([c, r]); k = np.arange(1, len(r))
        self.raw(p, np.repeat([normal], len(p), 0), np.repeat([t], len(p), 0), np.stack([0 * k, k, k + 1], -1))

    def arrays(self, at):
        p, n, i = np.concatenate(self.p), np.concatenate(self.n), np.concatenate(self.i)
        a, b, c = p[i[:, 0]], p[i[:, 1]], p[i[:, 2]]; cr = np.cross(b - a, c - a); good = np.linalg.norm(cr, axis=1) > 1e-10; i, cr = i[good], cr[good]
        bad = np.einsum('ij,ij->i', cr, n[i].mean(1)) < 0; i[bad] = i[bad][:, ::-1]   # every triangle agrees with its normals
        used = np.unique(i); back = np.zeros(len(p), int); back[used] = np.arange(len(used)); n = n[used]
        n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        return (p[used] - np.array(at)).astype('<f4'), n.astype('<f4'), np.concatenate(self.t)[used].astype('<f4'), back[i].astype('<u4')


def smooth(xs, table, at):
    """Smooth curves through a table of stations without overshoot (monotone cubic)."""
    xs, t, at = np.asarray(xs, float), np.asarray(table, float), np.asarray(at, float)
    h = np.diff(xs)[:, None]; d = np.diff(t, axis=0) / h; m = np.zeros_like(t); m[0], m[-1] = d[0], d[-1]
    a, b = d[:-1], d[1:]; m[1:-1] = np.where(a * b > 0, 2 * a * b / np.where(np.abs(a + b) < 1e-12, 1, a + b), 0)
    k = np.clip(np.searchsorted(xs, at, 'right') - 1, 0, len(xs) - 2); H = h[k]; s = ((at - xs[k])[:, None] / H)
    return (1 + 2 * s) * (1 - s) ** 2 * t[k] + s * (1 - s) ** 2 * H * m[k] + s * s * (3 - 2 * s) * t[k + 1] + s * s * (s - 1) * H * m[k + 1]


def ring(w, up, down, power, n):
    """Points around a section, from the top down the left side and back. Different heights above and below."""
    a = np.linspace(0, 2 * np.pi, n); s, c = np.sin(a), np.cos(a); f = lambda v: np.sign(v) * np.abs(v) ** (2 / power)
    return np.stack([w * f(s), np.where(c > 0, up, down) * f(c)], -1)


def loft(part, stations, zs, uv, n=49, x=0., rake=0.):
    """stations: z, half width, height above and below the middle, middle height, squareness; from tail to nose. uv(z, angle 0..1)."""
    s = np.array(sorted(stations)); v = smooth(s[:, 0], s[:, 1:], zs); a = np.abs(np.linspace(-1, 1, n)); a = 1 - a
    g = np.zeros((len(zs), n, 3)); t = np.zeros((len(zs), n, 2))
    for k, z in enumerate(zs):
        r = ring(v[k, 0], v[k, 1], v[k, 2], v[k, 4], n); g[k] = np.stack([r[:, 0] + x, r[:, 1] + v[k, 3], np.full(n, z) - rake * r[:, 1]], -1); t[k] = uv(z, a)
    mid = np.stack([np.full((len(zs), n), x), np.repeat(v[:, 3:4], n, 1), g[..., 2]], -1); part.add(g, t, g - mid, wrap=True); return g


def section(thick, n=17):
    """Aerofoil outline, 0 at the leading edge to 1, from the trailing edge over the top and back."""
    c = .5 * (1 - np.cos(np.linspace(0, np.pi, n))); y = thick * 5 * (.2969 * np.sqrt(c) - .126 * c - .3516 * c ** 2 + .2843 * c ** 3 - .1036 * c ** 4)
    return np.concatenate([c[::-1], c[1:]]), np.concatenate([y[::-1], -y[1:]])


def wing(part, root, tip, uv, thick=(.07, .05), up=(0, 1, 0), rows=9):
    """root and tip: (x, y, z of the leading edge, z of the trailing edge). uv(share of the span, z)."""
    root, tip, up = np.array(root, float), np.array(tip, float), np.array(up, float); g, t, d = [], [], []
    side = np.r_[np.ones(16), 0, -np.ones(16)]                    # by place, since the height at the trailing edge is only rounding error
    for s in np.linspace(0, 1, rows):
        x, y, le, te = root + (tip - root) * s; c, h = section(thick[0] + (thick[1] - thick[0]) * s); z = le + (te - le) * c
        g.append(np.array([x, y, 0]) + np.stack([0 * z, 0 * z, z], -1) + (h * (le - te))[:, None] * up); t.append(uv(np.full(len(z), s), z)); d.append(side[:, None] * up + np.stack([0 * z, 0 * z, .02 * (.4 - c)], -1))
    part.add(g, t, np.array(d)); e = np.array(g[-1]); k = tip[:3] - root[:3]; k[2] = 0; part.fan(e, k / np.linalg.norm(k), t[-1][0])


def write(path, nodes, materials, images, by):
    """nodes: (name, position, [(Part, material index)]). A node without parts is just a place."""
    blob, views, acc, meshes, out = bytearray(), [], [], [], []

    def view(b, target=None):
        while len(blob) % 4:
            blob.append(0)
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(b), **({'target': target} if target else {})}); blob.extend(b); return len(views) - 1

    def accessor(a, kind, comp, target, bounds=False):
        acc.append({'bufferView': view(a.tobytes(), target), 'componentType': comp, 'count': a.size if kind == 'SCALAR' else len(a), 'type': kind, **({'min': a.min(0).tolist(), 'max': a.max(0).tolist()} if bounds else {})}); return len(acc) - 1

    tris = 0
    for name, at, parts in nodes:
        node = {'name': name, 'translation': [float(v) for v in at]}; prims = []
        for part, mat in parts:
            p, n, t, i = part.arrays(at); tris += len(i)
            prims.append({'attributes': {'POSITION': accessor(p, 'VEC3', 5126, 34962, True), 'NORMAL': accessor(n, 'VEC3', 5126, 34962), 'TEXCOORD_0': accessor(t, 'VEC2', 5126, 34962)}, 'indices': accessor(i.ravel(), 'SCALAR', 5125, 34963), 'material': mat})
        if prims:
            meshes.append({'name': name, 'primitives': prims}); node['mesh'] = len(meshes) - 1
        out.append(node)
    ims = []
    for im in images:
        b = io.BytesIO(); im.convert('RGB').save(b, 'JPEG', quality=88, subsampling=0); ims.append({'bufferView': view(b.getvalue()), 'mimeType': 'image/jpeg'})
    j = {'asset': {'version': '2.0', 'generator': by, 'copyright': 'LevelFlight project'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(out)))}], 'nodes': out, 'meshes': meshes, 'materials': materials,
         'textures': [{'source': k, 'sampler': 0} for k in range(len(ims))], 'images': ims, 'samplers': [{'magFilter': 9729, 'minFilter': 9987}], 'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': 0}]}
    while len(blob) % 4:
        blob.append(0)
    j['buffers'][0]['byteLength'] = len(blob); head = json.dumps(j, separators=(',', ':')).encode(); head += b' ' * (-len(head) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(head) + len(blob)) + struct.pack('<I4s', len(head), b'JSON') + head + struct.pack('<I4s', len(blob), b'BIN\0') + blob)
    print(os.path.basename(path), tris, 'triangles', round(os.path.getsize(path) / 1e6, 2), 'MB')


def plain(name, c, metal, rough, alpha=1., **k):
    return {'name': name, 'pbrMetallicRoughness': {'baseColorFactor': [*c, alpha], 'metallicFactor': metal, 'roughnessFactor': rough}, **({'alphaMode': 'BLEND', 'doubleSided': True} if alpha < 1 else {}), **k}


SKIN = {'name': 'Hull', 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicRoughnessTexture': {'index': 1}}, 'normalTexture': {'index': 2, 'scale': .7}}
