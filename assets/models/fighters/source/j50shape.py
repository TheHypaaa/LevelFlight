"""The J-50's outer shape, in metres: x aft from the nose, y outboard, z up from the sharp edge that runs round the whole jet.

Nobody has published drawings or sizes. The numbers here come from five photographs that are not in the repository: the outline seen from above,
the canopy, the belly and the intakes from pictures of the real jet, the engine humps, the bays and the heights of the back from pictures of a
scale model. The cameras' positions were worked out from points that several pictures share, assuming a length of 21 m.

The body is two sheets, one above and one below, that meet at `edge(x)`. The wing carries on inside them."""
import math
import numpy as np
from shape_tools import lin

LENGTH = 21.0
WING, YR = 9.12, 2.95                                   # station where the wing starts, and where the body hands over to the separate wing
YK, YE = 4.72, 8.28                                     # kink in the rear edge, end of the fixed wing
XE = 19.0                                               # end of the body proper: the nozzles, the tail cone and the two outer points follow
Y_IN, Y_OUT = .28, 1.36                                 # the gap for a nozzle, between the tail cone and the outer point


def pchip(xs, v, q):
    """Smooth curve through the knots that never overshoots them."""
    xs, v, q = np.asarray(xs, float), np.asarray(v, float), np.clip(q, xs[0], xs[-1])
    h, d = np.diff(xs), np.diff(v) / np.diff(xs)
    m = np.r_[d[0], [0 if a * b <= 0 else 2 * a * b / (a + b) for a, b in zip(d, d[1:])], d[-1]]
    i = np.clip(np.searchsorted(xs, q) - 1, 0, len(h) - 1); t = (q - xs[i]) / h[i]
    return v[i] * (1 + 2 * t) * (1 - t) ** 2 + h[i] * m[i] * t * (1 - t) ** 2 + v[i + 1] * t * t * (3 - 2 * t) + h[i] * m[i + 1] * t * t * (t - 1)


def line(*pts):
    """Smooth function through (x, value) points."""
    a, b = zip(*pts)
    return lambda x: float(pchip(a, b, float(x)))


class Sheet:
    """Values on a grid of stations (rows) and distances (columns)."""

    def __init__(self, cols, rows):
        self.b = np.array(cols, float); self.a = np.array([r[0] for r in rows], float); self.v = np.array([r[1:] for r in rows], float)

    def __call__(self, a, b):
        return pchip(self.b, [float(pchip(self.a, c, float(a))) for c in self.v.T], np.asarray(b, float))


def over(a, b, k):
    """The higher of two surfaces, with a soft joint about k metres wide."""
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.maximum(a, b) + h * h * k / 4


under = lambda a, b, k: -over(-a, -b, k)

# ---------------------------------------------------------------- outline from above
wing_le = lambda y: WING + (y - 2.43) * 1.145
wing_te = lambda y: 21.0 - (y - 1.64) * 1.104 if y < YK else 17.60 + (y - YK) * .345
_nose = line((0, .004), (.03, .035), (.12, .10), (.3, .22), (.6, .385), (1.0, .575), (1.54, .795), (2.2, .985), (3.0, 1.18), (4.0, 1.41), (5.0, 1.61), (6.0, 1.81), (7.0, 2.01), (8.0, 2.21), (WING, 2.43))


def edge(x):
    """Half width of the body from above, out to the wing root."""
    if x <= WING:
        return _nose(x)
    return min(YR, 2.43 + (x - WING) / 1.145, 1.64 + (LENGTH - x) / 1.104)


# the wing tips turn as one piece each
tip_le = lambda y: lin(y, [8.31, 9.16, 9.30], [15.90, 16.93, 17.28])
tip_te = lambda y: lin(y, [8.31, 8.62, 9.30], [18.84, 18.92, 18.16])
TIP_X, TIP_Y = 17.36, 9.30


def foil(t):
    return 0. if t <= 0 or t >= 1 else math.sin(math.pi * t ** .66) ** .92


def wing_z(x, y, sd):
    """Height of the wing's upper (sd = 1) or lower (-1) skin."""
    le, te = (wing_le(y), wing_te(y)) if y < 8.30 else (tip_le(y), tip_te(y))
    t = min(1, max(0, (x - le) / (te - le)))
    k = lin(y, [YR, YK, YE, TIP_Y], [.0200, .0215, .0190, .012]) * (1 if sd > 0 else .80)
    return sd * (.0025 + foil(t) * k * (te - le))


def root_z(x, y, sd):
    """The surface that the body rises from: the wing carried straight inwards."""
    if x < WING:
        return 0.
    k = min(1, (x - WING) / 1.6); y = max(y, YR)
    if x > wing_te(YR) - .02:
        return 0.
    return wing_z(x, y, sd) * (k if x < WING + 1.6 and y == YR and x < wing_le(YR) else 1)


# ---------------------------------------------------------------- the body above
SPINE = line((0, .0), (.03, .025), (.12, .062), (.36, .135), (1.0, .285), (1.7, .435), (2.4, .575), (3.1, .70), (4.0, .81), (5.0, .89), (6.0, .95), (7.0, .985), (8.0, .97), (9.12, .91))
U = [0, .12, .25, .40, .55, .70, .85, 1]
RISE = Sheet(U, [[0, 1, .985, .93, .82, .65, .43, .19, 0], [3.5, 1, .985, .93, .81, .63, .40, .16, 0], [6.5, 1, .985, .92, .77, .555, .33, .125, 0], [9.12, 1, .985, .92, .76, .53, .30, .11, 0]])
CANOPY = line((3.42, .74), (3.8, .90), (4.3, 1.08), (4.8, 1.22), (5.3, 1.305), (5.7, 1.32), (6.2, 1.29), (6.8, 1.225), (7.4, 1.14), (8.0, 1.045), (8.5, .975), (9.0, .92), (9.12, .91))
CAN_W = line((3.42, .03), (3.6, .25), (3.9, .42), (4.3, .565), (4.8, .66), (5.4, .695), (6.0, .71), (6.8, .74), (7.6, .76), (9.0, .76))
HUMP_W = line((5.5, .95), (6.2, 1.06), (7.0, 1.24), (8.0, 1.42), (9.12, 1.5))          # half width of the hump behind the canopy, where it has run out into the back
Y_UP = [0, .25, .5, .75, 1.0, 1.25, 1.5, 1.75, 2.0, 2.3, 2.6, 2.95]
_first = [WING] + [float(.91 * RISE(WING, y / 2.43)) - max(0, y - 1.9) * .25 for y in Y_UP]
BACK = Sheet(Y_UP, [
    _first,
    [10.2, .83, .83, .835, .80, .74, .63, .49, .35, .22, .06, -.12, -.35],
    [11.5, .749, .763, .815, .872, .867, .787, .646, .47, .3, .1, -.12, -.35],
    [13.0, .696, .72, .818, .935, .968, .902, .76, .594, .39, .15, -.1, -.35],
    [14.5, .655, .682, .783, .935, .988, .93, .788, .637, .43, .16, -.1, -.35],
    [16.0, .618, .646, .747, .903, .956, .903, .77, .625, .41, .13, -.12, -.35],
    [17.5, .54, .567, .691, .81, .86, .819, .719, .558, .32, .06, -.16, -.35],
    [XE, .4, .4, .56, .669, .702, .679, .588, .4, .19, 0, -.18, -.35],
    [19.6, .30, .31, .48, .60, .64, .61, .43, .30, .12, -.04, -.20, -.35],
    [LENGTH, .02, .02, .1, .1, .1, .08, .03, .0, -.05, -.10, -.20, -.35]])


def upper(x, y, canopy=True):
    y = np.atleast_1d(np.asarray(y, float)); e = edge(x)
    if x <= WING:
        z = SPINE(x) * RISE(x, y / e)
        if canopy and 3.42 < x < 9.0:
            w, s = CAN_W(x), float(SPINE(x) * RISE(x, CAN_W(x) / e)) - .07
            c = np.where(y < w, s + max(.0, CANOPY(x) - s) * np.maximum(0, 1 - np.clip(y / w, 0, 1) ** 2.15) ** lin(x, [4.3, 4.8, 5.2, 5.5, 5.75, 6.0], [1 / 2.15, .50, .58, .70, .90, 1.2]), s - (y - w) * 1.6)                  # falls away below the skin outside its foot, so the fillet has no step
            arch = over(z, c, lin(x, [3.42, 3.9, 4.6, 5.2, 5.8, 7.0], [.001, .07, .12, .20, .38, .45]))
            hump = z + max(0., CANOPY(x) - SPINE(x)) * np.maximum(0, 1 - (y / HUMP_W(x)) ** 2) ** 2          # runs out into the back without an edge
            m = np.clip((x - 5.0) / 1.0, 0, 1); m = m * m * (3 - 2 * m); z = arch + (hump - arch) * m
    else:
        base = np.array([root_z(x, q, 1) for q in y]); z = over(BACK(x, y), base, .16 if x < 18 else .10)
        z = np.where(y > e - .25, z + (base - z) * np.clip((y - e + .25) / .25, 0, 1) ** 2, z)
    return np.where(y >= e - 1e-6, root_z(x, e, 1) if x > wing_le(YR) and x < wing_te(YR) else 0, z)


# ---------------------------------------------------------------- the body below
KEEL = line((0, 0), (.03, -.025), (.12, -.058), (.36, -.13), (1.0, -.29), (1.56, -.425), (2.23, -.545), (3.2, -.665), (4.2, -.715), (5.5, -.73), (6.8, -.725), (7.6, -.675), (8.95, -.52), (10.3, -.36), (11.5, -.2))
FALL = Sheet(U, [[0, 1, .985, .93, .82, .65, .43, .19, 0], [3.5, 1, .998, .985, .92, .77, .53, .245, 0], [7, 1, .999, .99, .95, .81, .565, .27, 0], [11.5, 1, .999, .98, .92, .76, .51, .23, 0]])


def roof(x, y):
    """Underside of the nose, which carries on as the roof of the intakes, with the bump ahead of each that turns slow air away."""
    y = np.atleast_1d(np.asarray(y, float)); e = min(edge(x), 2.6) if x > WING else edge(x)
    z = KEEL(x) * FALL(x, np.minimum(y / e, 1))
    return z - .15 * np.exp(-((x - 8.35) / .75) ** 2 - ((y - 1.0) / .42) ** 2)


BELLY = line((7.4, -1.12), (8.9, -1.15), (10.5, -1.19), (12.5, -1.21), (14.0, -1.195), (15.5, -1.14), (17.0, -1.02), (18.0, -.90), (XE, -.745), (19.6, -.63), (LENGTH, -.05))
CORNER = line((7.4, 1.56), (13.0, 1.56), (15.5, 1.54), (17.0, 1.50), (XE, 1.42), (LENGTH, 1.30))
SHOULDER = line((7.4, 2.12), (8.9, 2.22), (10.0, 2.56), (11.2, 2.80), (12.5, 2.90), (15.0, 2.90), (16.5, 2.72), (17.7, 2.42), (XE, 2.16), (LENGTH, 1.64))
GROOVE = line((14.5, 0), (15.8, .10), (17.0, .24), (18.0, .33), (XE, .36), (LENGTH, .1))      # between the engines, how much higher the middle lies


def trunk(x, y):
    """The box that holds intakes, bays and engines: flat below, with straight sloping sides."""
    y = np.atleast_1d(np.asarray(y, float)); b, c, s = BELLY(x), CORNER(x), SHOULDER(x)
    side = b * (1 - (y - c) / (s - c))
    z = over(np.full_like(y, b), side, .16)
    return z + GROOVE(x) * np.exp(-(y / .30) ** 4) if x > 14.5 else z


def lower(x, y, box=True):
    """Underside. `box` includes the engine trunk, which starts at the intake lip."""
    y = np.atleast_1d(np.asarray(y, float)); e = edge(x)
    if not box or x < 7.4:
        z = roof(x, y)
    else:
        base = np.array([root_z(x, q, -1) for q in y])
        r = np.minimum(roof(x, y), base) if x < 11.5 else base
        z = under(trunk(x, y), r, .03 if x < 9.2 else min(.14, .03 + (x - 9.2) * .06))
        z = np.where(y > e - .2, z + (r - z) * np.clip((y - e + .2) / .2, 0, 1), z)
    return np.where(y >= e - 1e-6, root_z(x, e, -1) if x > wing_le(YR) and x < wing_te(YR) else 0, z)


# ---------------------------------------------------------------- intakes: how far forward the lip reaches, a V below and raked back at the sides
JOIN, APEX = 8.95, 7.62
lip = lambda y: lin(y, [0, 1.56, 2.14, 2.3], [APEX, 8.88, 8.52, 8.52])
