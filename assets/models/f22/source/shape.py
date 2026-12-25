"""F-22 outer-mould-line definition.

Design frame, metres: x aft from the nose tip, y outboard (left), z up from the
nose waterline. Every function here describes the left half; the right half is
a mirror. Stations were measured from public-domain orthographic views
(DVIDS 9081649 / 9081653 / 9081638 / 9081672 / 9081641) scaled to the published
span (13.56 m) and length (18.92 m). The curves were then adjusted to measurements of
a reference model that is not in the repository.
"""
import math
import numpy as np


class Curve:
    """Monotone cubic (PCHIP) curve through a table; clamps outside it."""

    def __init__(self, *pts):
        self.x = np.array([p[0] for p in pts], float)
        self.y = np.array([p[1] for p in pts], float)
        h, d = np.diff(self.x), np.diff(self.y) / np.diff(self.x)
        m = np.zeros(len(pts))
        m[0], m[-1] = d[0], d[-1]
        for i in range(1, len(pts) - 1):
            if d[i - 1] * d[i] > 0:
                a, b = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
                m[i] = (a + b) / (a / d[i - 1] + b / d[i])
        self.m = m

    def __call__(self, x):
        if x <= self.x[0]:
            return float(self.y[0])
        if x >= self.x[-1]:
            return float(self.y[-1])
        i = int(np.searchsorted(self.x, x) - 1)
        h = self.x[i + 1] - self.x[i]
        t = (x - self.x[i]) / h
        return float((2*t**3 - 3*t*t + 1) * self.y[i] + (t**3 - 2*t*t + t) * h * self.m[i]
                     + (3*t*t - 2*t**3) * self.y[i + 1] + (t**3 - t*t) * h * self.m[i + 1])


def lin(x, xs, ys):
    return float(np.interp(x, xs, ys))


def smoothstep(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def softpos(v, k):
    return v if v / k > 30 else k * math.log1p(math.exp(v / k))


def smax(a, b, k):
    return b + softpos(a - b, k)


# ---------------------------------------------------------------- planform
_nose = Curve((0, 0.004), (.1, .055), (.3, .15), (.6, .275), (1, .42), (1.5, .545), (2, .628),
              (2.5, .694), (3, .748), (3.5, .789), (4, .817), (4.4, .836), (4.77, .85))
X_A, X_B, X_WING, X_END = 4.77, 5.69, 8.51, 14.95
Y_ROOT = 2.17


def half_width(x):
    if x <= X_A:
        return _nose(x)
    return lin(x, [X_A, X_B, X_WING, 14.70, X_END], [.85, 1.905, Y_ROOT, Y_ROOT, 1.955])


# ---------------------------------------------------------------- wing
def wing_le(y):
    return X_WING + (y - Y_ROOT) * (12.65 - X_WING) / (6.78 - Y_ROOT)


def wing_te(y):
    return lin(y, [2.05, 2.95, 5.88, 6.78], [14.90, 15.39, 14.55, 13.71])


def wing_te_full(y):
    """Trailing edge without the clipped tip; hinge lines run parallel to it."""
    return 14.55 + .2867 * (5.88 - y)


_mid_le, _mid_c, _mid_te = (Curve(*zip((2.17, 2.9, 3.5, 4.1, 4.7, 5.3, 5.9, 6.78), q)) for q in (
    (.145, .099, .062, .025, -.012, -.050, -.090, -.147), (.094, .063, .048, .046, .038, .002, -.046, -.120), (-.018, -.008, -.008, -.006, -.008, -.031, -.064, -.106)))
_thick = Curve((2.17, .142), (2.9, .120), (3.5, .108), (4.1, .095), (4.7, .087), (5.3, .069), (5.9, .044), (6.78, .026))
_wedge = Curve((2.17, .16), (2.9, .17), (3.5, .20), (4.1, .24), (4.7, .30), (5.3, .38), (5.9, .45), (6.78, .50))     # share of the chord that tapers to the trailing edge


def _chord(x, y):
    le = wing_le(y)
    return min(1.0, max(0.0, (x - le) / (max(wing_te(y), wing_te_full(y)) - le)))


def wing_mid(x, y):
    """Camber line: the leading edge twists down towards the tip, the trailing edge stays level inboard."""
    t, a, b, c = min(.85, _chord(x, y)), _mid_le(y), _mid_c(y), _mid_te(y)
    return a * (1 - t / .42) * (1 - t / .85) + b * t / .42 * (.85 - t) / .43 + c * t / .85 * (t - .42) / .43


def _foil(t):
    t = min(1.0, max(0.0, t))
    return (t ** .56) * ((1 - t) ** .9) / .512


def wing_half_t(x, y):
    """Rounded nose, a long flat middle and a straight wedge to the trailing edge."""
    t = _chord(x, y)
    a, b = 1 - max(0, 1 - 2 * t) ** 4.3, (1 - t) / _wedge(y)
    h = max(.25 - abs(a - b), 0) / .25
    return .004 + _thick(y) * max(0, min(a, b) - h * h * .0625)


def wing_up(x, y):
    return wing_mid(x, y) + wing_half_t(x, y)


def wing_lo(x, y):
    return wing_mid(x, y) - wing_half_t(x, y)


# ---------------------------------------------------------------- body, upper
_deck = Curve((0, .004), (0.1, .05), (0.3, .113), (0.6, .230), (1, .338), (1.5, .433), (2, .534), (2.4, .645), (3, .818), (4, 1.225),
              (5, 1.323), (6, 1.027), (7, .890), (8, .780), (9, .754), (10, .742), (11, .714), (12, .654), (13, .604), (14, .553), (14.95, .499))
_canopy = Curve((2, .297), (2.2, .582), (2.4, .698), (2.6, .770), (2.8, .911), (3.1, 1.063), (3.5, 1.290), (3.8, 1.381), (4.1, 1.410),
                (4.5, 1.392), (5, 1.299), (5.5, 1.204), (6, 1.145), (6.5, 1.033), (7, .922), (8, .718), (9, .534), (10, -.010))
_canopy_c = Curve((2, 2.387), (2.8, 3.137), (3.4, 3.493), (5, 2.222), (6, 1.667), (7, 1.022), (8, .752), (10, .083))
_chine = Curve((0, 0), (1, .069), (2, .112), (3, .155), (4, .213), (4.77, .277), (6, .279), (15, .105))
_shoulder = Curve((0, .01), (4.77, .812), (5.5, 1.060), (6.5, 1.812), (8, 2.454), (10, 2.320), (15, 1.651))
_hump = Curve((10.5, 0), (11.5, .056), (12.5, .085), (13.5, .099), (14.2, .127), (15, .144))
_power = Curve((0, 2.723), (4.77, 1.627), (6.5, .740), (9, 1.692), (12, 2.297), (15, 6.496))


def top(x, y):
    """Upper surface height."""
    y = abs(y)
    zc = _chine(x) - .135 * max(0, y - .85)
    s = half_width(x) if x < X_A else _shoulder(x)
    k = lin(x, [0, .5, 4.4, 5.6], [.0005, .004, .008, .06])
    z = zc + softpos((_deck(x) - _chine(x)) * (1 - (y / s) ** _power(x)), k)
    # engine humps with a shallow valley between them
    if x > 10.5:
        z += _hump(x) * (math.exp(-((y - .66) / .36) ** 2) - .6 * math.exp(-(y / .22) ** 2))
    if x > 2.0:
        z = smax(z, _canopy(x) - _canopy_c(x) * y ** 2.46, lin(x, [2, 5, 8], [.012, .03, .10]))
    if x > 7.3:
        b = smoothstep((y - 1.35) / (Y_ROOT - 1.35)) * smoothstep((x - 7.3) / 1.2)
        z = z * (1 - b) + wing_up(x, Y_ROOT) * b
    return z


# ---------------------------------------------------------------- body, lower
_keel = Curve((0, -.004), (0.1, -.101), (0.3, -.182), (0.6, -.275), (1, -.365), (1.5, -.452), (2, -.528), (2.5, -.587),
              (3, -.644), (3.5, -.702), (4, -.738), (4.5, -.775), (5, -.810), (5.5, -.842), (6.5, -.900), (7.4, -.910))
_belly = Curve((5.3, -.60), (5.7, -.67), (6.05, -.79), (6.6, -.905), (11.8, -.910), (12.8, -.840), (13.5, -.800), (14, -.752), (14.95, -.665))


_flat = Curve((0, .648), (2, .345), (4, .249), (5.7, .226))                                     # half width of the nose belly, as a share of the chine's
_low_y = Curve((5.3, 1.02), (6.05, 1.13), (6.6, 1.245), (7, 1.259), (9.6, 1.271), (12.8, 1.083), (14.95, 1.014))          # lower corner of the body
_knee_y = Curve((5.69, 1.78), (8, 1.909), (9.5, 1.896), (11, 1.813), (13, 1.906), (14.95, 1.706))   # where its side turns outward under the wing
_knee_z = Curve((5.69, .13), (8, .051), (9.5, .048), (11, -.189), (13, -.135), (14.95, -.174))


def _corner(yb, zb, ye, ze, r, v):
    """Flat belly to (yb, zb), rounded corner, straight side to (ye, ze). v in [0, 1]."""
    L = math.hypot(ye - yb, ze - zb)
    r = min(r, .45 * yb, .45 * L)
    ux, uz = (ye - yb) / L, (ze - zb) / L
    if v <= .42:
        return (yb - r) * v / .42, zb
    if v >= .58:
        t = (v - .58) / .42
        a, b = yb + ux * r, zb + uz * r
        return a + (ye - a) * t, b + (ze - b) * t
    t = (v - .42) / .16
    p0, p1, p2 = (yb - r, zb), (yb, zb), (yb + ux * r, zb + uz * r)
    return tuple((1 - t) ** 2 * p0[i] + 2 * t * (1 - t) * p1[i] + t * t * p2[i] for i in (0, 1))


def fore_lower(x, v):
    w = half_width(x) if x <= X_A else .85 - .05 * (x - X_A)
    ze = top(x, w) if x <= X_A else _chine(x)
    y, z = _corner(_flat(x) * w, _keel(x), w, ze, lin(x, [0, 2, 5], [.02, .15, .10]), v)
    return x, y, z + .10 * abs(_keel(x)) * (min(1, y / (_flat(x) * w + 1e-6)) ** 2) * (1 - v)


def body_edge_low(x):
    if x <= X_WING:
        return top(x, half_width(x))
    return wing_lo(x, Y_ROOT) if x < 14.7 else lin(x, [14.7, X_END], [wing_lo(14.7, Y_ROOT), -.12])


def lip_x(v):
    """Station where the nacelle skin begins (swept intake lip)."""
    if v <= .42:
        return lin(v, [0, .145, .42], [6.65, 5.36, 6.05])
    return lin(v, [.42, .58, 1], [6.05, 6.05, X_B])


def nacelle(x, v):
    """Belly, rounded lower corner, slanted side up to the knee, then outward under the wing root."""
    ky, kz, ye, ze = _knee_y(x), _knee_z(x), half_width(x), body_edge_low(x)
    side = lambda q: _corner(_low_y(x), _belly(x), ky, kz, lin(x, [6.6, 8.0, 12.8, X_END], [.19, .15, .22, .35]), q)
    if v <= .86:
        y, z = side(v if v < .58 else .58 + (v - .58) * 1.23)
        z += .10 * smoothstep((x - 12.5) / 2) * math.exp(-(y / .3) ** 2)        # valley between the engines
        if 10.9 < x < 13.1:                                                     # bulge of the main gear door
            z -= .11 * smoothstep((x - 10.9) / .8) * smoothstep((13.1 - x) / .8) * math.exp(-((y - 1.80) / .12) ** 2)
        return x, y, z
    (a, b), t = side(.9244), (v - .86) / .14
    return (x,) + tuple((1 - t) ** 2 * p + 2 * t * (1 - t) * q + t * t * r for p, q, r in ((a, ky, ye), (b, kz, ze)))


def belly_z(x, y):
    """Height of the lower skin at (x, y)."""
    lo, hi = 0.0, 1.0
    for _ in range(40):
        m = (lo + hi) / 2
        lo, hi = (m, hi) if nacelle(x, m)[1] < y else (lo, m)
    return nacelle(x, (lo + hi) / 2)[2]


# Landing gear. The main leg swings aft about a skewed trunnion that also tilts the wheel,
# so the stowed tyre fits between the belly skin and the upper skin.
MAIN_DOOR = [(11.00, 1.40), (11.27, 1.06), (13.00, 1.06), (13.25, 1.40), (13.25, 1.85), (13.05, 2.02), (11.20, 2.02), (11.00, 1.85)]
MAIN_PIVOT, MAIN_AXIS, MAIN_SWING = (11.170, 1.599, -.229), (.6211, 1.0, -.3521), 82.76
NOSE_PIVOT, NOSE_SWING = (5.58, 0, -.42), 88.0

# ---------------------------------------------------------------- tails
FIN = dict(root_le=13.03, root_te=16.95, tip_le=14.38, tip_te=15.68, z0=.36, z1=3.11, y0=1.521, y1=2.991)


def fin_point(s, c, side):
    """s 0..1 root to tip, c 0..1 chord, side -1/0/+1 (inboard/mid/outboard)."""
    f = FIN
    le, te = f['root_le'] + s * (f['tip_le'] - f['root_le']), f['root_te'] + s * (f['tip_te'] - f['root_te'])
    dy, dz = f['y1'] - f['y0'], f['z1'] - f['z0']
    L = math.hypot(dy, dz)
    t = side * (.004 + (.092 - .063 * s + .045 * math.exp(-max(0, s) / .07)) * _foil(c))
    x = le + c * (te - le)
    if side < 0:                                                # inboard: fillet to the body and the housing of the rudder drive
        t -= .09 * math.exp(-max(0, s) / .035) * min(1, 5 * c * (1 - c)) + .075 * math.exp(-((x - 15.8) / .30) ** 2 - ((s - .15) / .075) ** 2)
    return x, f['y0'] + s * dy + t * dz / L, f['z0'] + s * dz - t * dy / L


def stab_le(y):
    return 17.08 - .898 * (4.40 - y)


def stab_te(y):
    return lin(y, [1.92, 2.79, 4.40], [18.17, 18.94, 18.42])


def stab_z(x, y, side):
    c = (x - stab_le(y)) / (stab_te(y) - stab_le(y))
    return .028 + side * (.003 + lin(y, [1.95, 3, 4.4], [.112, .066, .006]) * _foil(c))


# ---------------------------------------------------------------- texture atlas (20 m x 20 m)
ATLAS = 20.0
ROW = dict(top=.05, bot=7.0, side=15.10, fin_out=16.45, fin_in=16.45)


def atlas(mode, x, y, z):
    """Design point -> metres in the atlas, origin top-left."""
    if mode == 'top':
        return x + .05, ROW['top'] + y
    if mode == 'bot':
        return x + .05, ROW['bot'] + y
    if mode == 'side':
        return x + .05, ROW['side'] - z
    d = math.hypot(FIN['y1'] - FIN['y0'], FIN['z1'] - FIN['z0']) / (FIN['z1'] - FIN['z0'])
    return x - 12.9 + (0 if mode == 'fin_out' else 4.3), 19.85 - (z - .3) * d


def _sill(x, z):
    """Half width at which the canopy surface passes height z."""
    a, b = .30, .66
    for _ in range(40):
        m = (a + b) / 2
        a, b = (m, b) if top(x, m) > z else (a, m)
    return round(a, 4)


# lower edge of the canopy frame and of its glass: straight lines in the side view, seen from above as (x, half width)
SILL_O = [(x, _sill(x, lin(x, [2.80, 5.02], [.585, .672]))) for x in (2.80, 3.0, 3.25, 3.6, 4.0, 4.4, 4.75, 5.02)]
SILL_I = [(x, _sill(x, lin(x, [2.86, 5.0], [.685, .775]))) for x in (2.86, 3.05, 3.3, 3.6, 4.0, 4.4, 4.75, 5.0)]
CANOPY_O = [(2.36, 0)] + SILL_O + [(5.34, .48), (5.80, 0)]
CANOPY_I = [(2.47, 0)] + SILL_I + [(5.27, .425), (5.66, 0)]
