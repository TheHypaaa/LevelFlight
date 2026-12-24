"""Shared shape tools for the F-16 and Su-27: blended cross-sections and the texture layout.

Design frame, metres: x aft from the radome tip, y outboard (left), z up from the wing plane.
A cross-section is a 2D distance field built from rounded shapes joined with a fillet, traced with
contours and resampled to a fixed number of points, so sections can be lofted along the fuselage.
"""
import os
import sys
import numpy as np
import contourpy

HERE = os.path.dirname(os.path.abspath(__file__))
F22 = os.path.join(HERE, '..', '..', 'f22', 'source')


class Atlas:
    """Texture sheet, square, `size` metres: left top, right top, belly and side views in rows, fins in the free corners."""

    def __init__(self, size, half, fin_at, z_top, right=True):
        self.ATLAS, self.half, self.fin_at, self.z_top, self.right = size, half, fin_at, z_top, right
        k = 2 if right else 1                        # one top view serves both halves of a symmetrical paint scheme
        self.rows = dict(top=.04, bot=k * half + .04 + .04 * k, side=(k + 1) * half + .08 + .04 * k, topR=half + .08 if right else .04)
        self.fin_rows = dict(fin='top', finR='topR' if right else 'bot')

    def atlas(self, mode, x, y, z):
        y = abs(y)
        if mode in ('top', 'topR', 'bot'):
            return x + .05, self.rows[mode] + y
        if mode == 'side':
            return x + .05, self.rows['side'] + self.z_top - z
        x0, z0, y0 = self.fin_at                       # 'fin' left/outer face, 'finR' right/inner face
        return x - x0 + .06, self.rows[self.fin_rows[mode]] + y0 - (z - z0)


def use(atlas, cg):
    """Point the F-22 mesh kit at this jet's texture layout and origin."""
    sys.modules['shape'] = atlas
    sys.path.insert(1, F22)
    import kit
    kit.S, kit.CG = atlas, cg
    return kit


# ---------------------------------------------------------------- 2D fields: negative inside, about metres
def oval(y, z, cy, cz, w, hu, hl, n=2.0):
    """Superellipse with separate upper and lower heights."""
    dy, dz = np.abs(y - cy), z - cz
    h = np.where(dz > 0, hu, hl)
    q = ((dy / w) ** n + (np.abs(dz) / h) ** n) ** (1 / n)
    return np.hypot(dy, dz) * (1 - 1 / np.maximum(q, 1e-3)) - np.where(q < 1e-3, min(w, hu, hl), 0)


def plate(y, z, zc, t, edge):
    """Thin plate of half thickness t(y) about height zc(y), ending at y = edge."""
    return np.maximum(np.abs(z - zc) - t, y - edge)


def join(a, b, k):
    """Union with a fillet of about k metres."""
    if k <= 0:
        return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k / 4


def trace(field, ymax, z0, z1, top, low, mark, dy=.010, dz=.006):
    """Half section from the top centre line round to the bottom one: `top` points to the outer edge near height `mark`, `low` points below it."""
    ys, zs = np.arange(-3 * dy, ymax, dy), np.arange(z0, z1, dz)
    Y, Z = np.meshgrid(ys, zs)
    lines = contourpy.contour_generator(ys, zs, field(np.abs(Y), Z)).lines(0)
    best, size = None, 0
    for l in lines:
        keep = l[:, 0] >= 0
        if keep.sum() < 3:
            continue
        i = np.flatnonzero(keep)
        if len(i) != i[-1] - i[0] + 1:                  # closed loop starting inside: roll so it starts at the plane
            j = np.flatnonzero(~keep)[-1] + 1
            l = np.roll(l[:-1] if np.allclose(l[0], l[-1]) else l, -j, axis=0)
            l = l[l[:, 0] >= 0]
        else:
            l = l[i[0]:i[-1] + 1]
        s = np.hypot(*np.diff(l, axis=0).T).sum()
        if s > size:
            best, size = l, s
    l = best if best[0, 1] > best[-1, 1] else best[::-1]
    l = np.vstack([[0, l[0, 1]], l, [0, l[-1, 1]]])
    k = int(np.argmax(l[:, 0] - 3 * np.abs(l[:, 1] - mark)))
    return np.vstack([_resample(l[:k + 1], top + 1), _resample(l[k:], low + 1)[1:]])


def _resample(p, n):
    d = np.diff(p, axis=0)
    s = np.hypot(*d.T)
    keep = np.r_[True, s > 1e-7]
    p, s = p[keep], s[s > 1e-7]
    a = np.unwrap(np.arctan2(*np.diff(p, axis=0).T[::-1]))
    # crowd points where the outline turns, smoothed so stations match up
    bend = np.r_[0, np.abs(np.diff(a))]
    L = np.r_[0, np.cumsum(s)]
    fine = np.linspace(0, L[-1], 400)
    b = np.interp(fine, L, np.r_[0, np.cumsum(bend)])
    b = np.convolve(np.pad(b, 14, mode='edge'), np.ones(29) / 29, 'valid')
    w = fine / L[-1] + .42 * (b - b[0]) / max(b[-1] - b[0], .6)
    t = np.interp(np.linspace(0, w[-1], n), w, fine)
    return np.c_[np.interp(t, L, p[:, 0]), np.interp(t, L, p[:, 1])]


def sections(xs, field, ymax, z0, z1, top, low, mark):
    """Rows of design points for each station. field(x) returns a function of (y, z), mark(x) the height of the outer edge."""
    return [[(float(x), float(a), float(b)) for a, b in trace(field(x), ymax, z0, z1, top, low, mark(x))] for x in xs]


def edge_z(row, y, upper=True):
    """Height of a traced section at distance y from the centre."""
    p = np.array(row)[:, 1:]
    k = int(np.argmax(p[:, 0]))
    q = p[:k + 1] if upper else p[k:][::-1]
    return float(np.interp(y, q[:, 0], q[:, 1]))


def step_wall(row, field, y0, y1, floor, n=16):
    """Flat wall at a station where the outline suddenly grows: from the forward section's underside down to the new outline.

    floor(y) limits it, so the wall stops inside a nacelle that starts further forward."""
    x = row[0][0]
    top, bottom = [], []
    for y in np.linspace(y0, y1, n):
        z = edge_z(row, y, False)
        zs = np.arange(z - .004, z - 1.2, -.004)
        out = np.flatnonzero(field(np.full_like(zs, y), zs) > 0)
        low = zs[out[0]] if len(out) else zs[-1]
        top.append((x, float(y), z + .03))
        bottom.append((x, float(y), float(min(max(low, floor(y)), z))))
    return [top, bottom]
