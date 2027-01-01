"""The smooth curve and small helpers from the F-22's shape file, without its shape."""
import importlib.util
import os
import numpy as np
from hull import F22

_spec = importlib.util.spec_from_file_location('f22_shape', os.path.join(F22, 'shape.py'))
_m = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_m)
Curve, lin, smoothstep = _m.Curve, _m.lin, _m.smoothstep


def rounded(poly, d=0., r=.05, n=4):
    """Outline moved inwards by d, with round corners."""
    P = [np.array(p, float) for p in poly]; area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(P, P[1:] + P[:1])); P = P if area > 0 else P[::-1]
    Q = []
    for a, b, c in zip(P[-1:] + P[:-1], P, P[1:] + P[:1]):
        u, v = (b - a) / np.linalg.norm(b - a), (c - b) / np.linalg.norm(c - b); m, k = np.array([-u[1], u[0]]), np.array([-v[1], v[0]])
        Q.append(b + (m + k) * d / max(1 + m @ k, .25))
    if r <= 0:
        return [tuple(q) for q in Q]
    out = []
    for a, b, c in zip(Q[-1:] + Q[:-1], Q, Q[1:] + Q[:1]):
        e = min(r, .4 * np.linalg.norm(b - a), .4 * np.linalg.norm(c - b)); p, q = b + (a - b) / np.linalg.norm(a - b) * e, b + (c - b) / np.linalg.norm(c - b) * e
        out += [tuple(p * (1 - t) ** 2 + 2 * b * t * (1 - t) + q * t * t) for t in np.linspace(0, 1, n)]
    return out
