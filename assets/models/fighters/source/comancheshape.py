"""The RAH-66 Comanche's outer shape, in metres: x aft from the nose, y outboard, z up from the edge that runs along its sides.

The numbers come from seven pictures that are not in the repository. The place each camera stood was worked out from points that several
pictures share and from the published length, span and rotor diameter; points seen in two or more pictures then give positions in space.
The body is described by lines that run from nose to tail. A cross-section joins them, from the middle of the back round to the middle of the belly."""
import math
import numpy as np

LENGTH = 13.08
HUB = (4.53, 0, 2.13)                                   # middle of the main rotor
FAN, CANT = (10.97, 0, .12), math.radians(17)           # middle of the tail rotor, and how far its duct leans to the left at the top
R_MAIN, R_FAN = 5.95, .685
BODY_END = 10.15                                        # the body ends inside the tail rotor's housing


def line(*pts):
    a, b = np.array(pts, float).T
    return lambda x: np.interp(x, a, b)


def smooth(*pts):
    """Smooth curve through the points that never overshoots them."""
    xs, v = np.array(pts, float).T; h, d = np.diff(xs), np.diff(v) / np.diff(xs)
    m = np.r_[d[0], [0 if a * b <= 0 else 2 * a * b / (a + b) for a, b in zip(d, d[1:])], d[-1]]

    def f(x):
        q = np.clip(np.asarray(x, float), xs[0], xs[-1]); i = np.clip(np.searchsorted(xs, q) - 1, 0, len(h) - 1); t = (q - xs[i]) / h[i]
        return v[i] * (1 + 2 * t) * (1 - t) ** 2 + h[i] * m[i] * t * (1 - t) ** 2 + v[i + 1] * t * t * (3 - 2 * t) + h[i] * m[i + 1] * t * t * (t - 1)
    return f


# Lines from nose to tail as (width, height). Ahead of BLEND each has its own starting station, because the nose is cut at an angle.
BLEND = 1.0
TOP = (lambda x: 0 * x, smooth((0, .39), (.25, .44), (.75, .53), (.95, .66), (1.10, .80), (1.38, 1.02), (1.62, 1.20), (1.90, 1.375), (2.4, 1.475), (3.0, 1.52), (3.65, 1.53), (4.5, 1.52), (5.5, 1.50), (5.95, 1.45), (6.2, 1.37), (7.1, 1.08), (8.0, .74), (9.0, .55), (BODY_END, .44)))
ROOF = (line((0, .17), (.75, .20), (1.0, .235), (1.38, .28), (1.91, .26), (2.64, .31), (3.67, .32), (3.95, .52), (4.5, .60), (5.5, .58), (6.2, .46), (7.1, .30), (8.0, .20), (BODY_END, .12)),
        smooth((0, .39), (.25, .435), (.75, .518), (1.0, .60), (1.38, .75), (1.62, 1.03), (1.91, 1.335), (2.64, 1.40), (3.67, 1.46), (3.95, 1.45), (4.5, 1.40), (5.5, 1.27), (6.2, 1.12), (7.1, .88), (8.0, .62), (9.0, .47), (BODY_END, .38)))
SIDE = (line((0, .235), (.51, .36), (1.38, .50), (2.24, .672), (3.59, .72), (4.6, .86), (6.26, .92), (7.09, .70), (8.0, .47), (BODY_END, .20)), line((0, .25), (.51, .26), (1.38, .40), (2.24, .45), (3.59, .70), (4.6, .57), (6.26, .36), (7.09, .42), (8.0, .33), (BODY_END, .15)))
CHINE = (line((0, .30), (.51, .53), (3.54, 1.06), (5.9, 1.06), (10.37, .26), (BODY_END, .25)), line((0, 0), (.51, -.03), (3.54, .24), (5.9, .13), (10.37, -.07)))
UNDER = (line((0, .298), (.51, .525), (3.54, 1.05), (5.9, 1.045), (6.10, .955), (6.60, .775), (7.16, .49), (8.7, .28), (9.6, .22), (BODY_END, .22)), line((0, -.02), (.51, -.055), (3.54, .20), (5.9, .09), (6.10, -.0), (6.60, -.06), (7.16, -.13), (8.7, -.28), (9.6, -.26), (BODY_END, -.16)))
EDGE = (line((0, .26), (.35, .325), (.75, .39), (1.5, .52), (2.9, .72), (4.5, .84), (5.75, .79), (7.31, .50), (9.06, .15), (BODY_END, .14)), line((0, -.215), (.35, -.365), (.75, -.485), (1.5, -.505), (2.9, -.53), (4.5, -.57), (9.06, -.585), (10.0, -.66), (BODY_END, -.69)))
KEEL = (lambda x: 0 * x, lambda x: EDGE[1](x) - .012)
LINES = (TOP, ROOF, SIDE, CHINE, UNDER, EDGE, KEEL)
START = (.20, .20, .10, 0, .012, .12, .12)              # where each line begins
COUNT = (12, 12, 7, 3, 11, 6)                           # faces between one line and the next
ROUND = (0, .055, .05, .028, .02, .045, 0)               # radius of the rounding at each line


def station(k, t):
    """Station of line k in row t."""
    return t if t >= BLEND else START[k] + (BLEND - START[k]) * t / BLEND


def row(t):
    """Points of one half of the cross-section, from the middle of the back to the middle of the belly."""
    P = [np.array([station(k, t), float(w(t)), float(h(t))]) for k, (w, h) in enumerate(LINES)]
    out = [P[0]]
    for k in range(6):
        a, b = P[k], P[k + 1]; n = COUNT[k]; L = np.linalg.norm(b - a)
        ra, rb = min(ROUND[k], L * .3), min(ROUND[k + 1], L * .3)
        s = np.r_[ra / L, np.linspace(ra / L, 1 - rb / L, n + 1)[1:-1], 1 - rb / L] if n > 1 else np.array([ra / L, 1 - rb / L])
        if k == 0:                                      # the back is rounded: a flat arch
            q = [a + (b - a) * v for v in s[1:]]; q = [np.array([p[0], p[1], b[2] + (a[2] - b[2]) * (1 - v ** 2.2)]) for p, v in zip(q, s[1:])]
        else:
            bow = {1: .018, 2: .0}.get(k, 0) * (1 if 1.2 < t < 4 else 0); nrm = np.array([0, a[2] - b[2], b[1] - a[1]]) / (np.hypot(a[2] - b[2], b[1] - a[1]) + 1e-9)
            q = [a + (b - a) * v + nrm * bow * 4 * v * (1 - v) for v in s]
        if k > 0:                                       # rounded corner between the last face and this one
            p0, p2 = out[-1], q[0]; out += [p0 * .25 + a * .5 + p2 * .25]
        out += q
    out[-1] = P[6]
    return [tuple(float(c) for c in p) for p in out]


KNOTS = sorted({0, .25, .35, .51, .75, 1.0, 1.38, 1.5, 1.91, 2.24, 2.64, 2.9, 3.54, 3.67, 3.95, 4.5, 5.5, 5.75, 5.9, 6.10, 6.26, 6.60, 7.09, 7.16, 7.31, 8.0, 8.7, 9.06, 9.6, 10.0, BODY_END})
STATIONS = sorted(set(round(float(v), 4) for a, b in zip(KNOTS, KNOTS[1:]) for v in np.linspace(a, b, max(1, int(math.ceil((b - a) / .11))) + 1)))


NOSE = .75                                              # ahead of this station the front is a rounded cap
FRONT = [(.35, .457), (.275, .430), (.20, .372), (.035, .200), (-.13, .030), (-.098, -.070), (-.045, -.175), (.025, -.250), (.13, -.308), (.35, -.372)]      # its middle, from the edge of the deck down to the belly (x, z)


TIP = 4                                                 # which of these is the point


def nose(n=16):
    """Rows that close the front: from its middle, every line sweeps round to the flank in one curve, so no corner is left beside the sensor window."""
    E, G = np.array(row(NOSE)), np.array(row(NOSE + .12)); T, R, C, D = (int(np.argmin([math.dist(p, (station(k, NOSE), float(LINES[k][0](NOSE)), float(LINES[k][1](NOSE)))) for p in E])) for k in (0, 1, 3, 5))
    tip = TIP; prof = np.array(FRONT)

    def along(pts, k):                                  # evenly along a stretch of the middle line
        d = np.r_[0, np.cumsum(np.hypot(*np.diff(pts, axis=0).T))]; q = np.linspace(0, d[-1], k); return np.c_[np.interp(q, d, pts[:, 0]), np.interp(q, d, pts[:, 1])]
    deck, belly = np.array([(NOSE - .10, float(TOP[1](NOSE - .1))), (.50, float(TOP[1](.50))), FRONT[0]]), np.array([FRONT[-1], (NOSE - .10, float(KEEL[1](NOSE - .1)))])
    F = np.vstack([along(deck, R - T + 1), along(prof[:tip + 1], C - R + 1)[1:], along(prof[tip:], D - C + 1)[1:], along(belly, len(E) - D)[1:]])
    rows = []
    for t in np.linspace(0, 1, n):
        t = t ** 1.15; r = []
        for j, (e, g) in enumerate(zip(E, G)):
            f = np.array([F[j, 0], 0, F[j, 1]]); d = (e - g) / max(1e-6, abs(e[0] - g[0]))              # the flank's own direction
            if R < j <= D:
                w = 1.0 if j <= C + 2 else max(.0, 1 - (j - C - 2) / (D - C - 2)) * .6 + .4; c = e + d * (e[0] - f[0]) * w; c[2] = f[2] + (c[2] - f[2]) * .55
            else:
                c = np.array([f[0], e[1] * .80, f[2] * .6 + e[2] * .4])
            a, b = f + (c - f) * .66, c + (e - c) * .36; a[0], a[2] = f[0], f[2]                         # level in the middle, so both halves meet without a ridge
            r.append((1 - t) ** 3 * f + 3 * t * (1 - t) ** 2 * a + 3 * t * t * (1 - t) * b + t ** 3 * e)
        r[0][1] = r[-1][1] = 0; rows.append([tuple(float(v) for v in q) for q in r])
    return rows


def half(x, z):
    """Half width of the body at a station and height. Only for stations behind the nose."""
    p = np.array(row(x))[:, 1:]; best = 0.
    for a, b in zip(p, p[1:]):
        if min(a[1], b[1]) <= z <= max(a[1], b[1]) and abs(a[1] - b[1]) > 1e-6:
            best = max(best, a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]))
    return float(best)


def top(x, y):
    """Height of the back at this distance from the middle."""
    p = np.array(row(x))[:, 1:]; k = int(np.argmax(p[:, 0])); return float(np.interp(y, p[:k + 1, 0], p[:k + 1, 1]))


# ---------------------------------------------------------------- tail rotor housing
def lean(x, z, y=0.):
    """From the housing's own plane (x aft, z up in the plane, y out of it to the left) to the aircraft."""
    c, s = math.cos(CANT), math.sin(CANT); return (x, y * c + (z - .1) * s, .1 + (z - .1) * c - y * s)


RIM = [(9.72, .47), (10.02, .72), (10.55, 1.10), (12.05, 1.10), (12.42, .73), (12.72, .34), (12.95, 0), (12.91, -.2), (12.55, -.55), (12.0, -.80), (11.4, -.88), (10.6, -.84), (10.16, -.73), (10.0, -.5), (9.75, 0)]


def rim(a):
    """Distance from the fan's middle to the housing's outline, in direction a, with the corners taken off."""
    def cast(a):
        d = np.array([math.cos(a), math.sin(a)]); best = 9.
        for p, q in zip(RIM, RIM[1:] + RIM[:1]):
            p, q = np.array(p) - (FAN[0], FAN[2]), np.array(q) - (FAN[0], FAN[2]); e = q - p; den = d[0] * e[1] - d[1] * e[0]
            if abs(den) > 1e-9:
                r, s = (p[0] * e[1] - p[1] * e[0]) / den, (p[0] * d[1] - p[1] * d[0]) / den
                if r > 0 and -1e-6 <= s <= 1 + 1e-6:
                    best = min(best, r)
        return best
    return float(np.mean([cast(a + d) for d in np.linspace(-.05, .05, 7)]))


# Fin and tailplane as (leading edge, trailing edge) from foot to tip
FIN = (((10.50, .33, .92), (12.06, .345, .92)), ((11.76, -.075, 2.23), (12.66, -.035, 2.09)))
PLANE = (11.90, 12.60, 1.99, 1.40)                      # leading and trailing edge, height, half span
PLATE = ((12.45, 1.36, 2.41), (13.05, 1.36, 2.36), (11.90, 1.665, 1.45), (11.20, 1.665, 1.49))
