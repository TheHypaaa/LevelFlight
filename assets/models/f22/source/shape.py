"""F-22 outer-mould-line definition.

Design frame, metres: x aft from the nose tip, y outboard (left), z up from the
nose waterline. Every function here describes the left half; the right half is
a mirror. Stations were measured from public-domain orthographic views
(DVIDS 9081649 / 9081653 / 9081638 / 9081672 / 9081641) scaled to the published
span (13.56 m) and length (18.92 m).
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
    return lin(x, [X_A, X_B, X_WING, 14.70, X_END], [.85, 1.905, Y_ROOT, Y_ROOT, 1.90])


# ---------------------------------------------------------------- wing
def wing_le(y):
    return X_WING + (y - Y_ROOT) * (12.65 - X_WING) / (6.78 - Y_ROOT)


def wing_te(y):
    return lin(y, [2.05, 2.95, 5.88, 6.78], [14.90, 15.39, 14.55, 13.71])


def wing_te_full(y):
    """Trailing edge without the clipped tip; hinge lines run parallel to it."""
    return 14.55 + .2867 * (5.88 - y)


def wing_mid(y):
    return .08 - .042 * (y - 2.2)


def _foil(t):
    t = min(1.0, max(0.0, t))
    return (t ** .56) * ((1 - t) ** .9) / .512


def wing_half_t(x, y):
    le, te = wing_le(y), max(wing_te(y), wing_te_full(y))
    tmax = lin(y, [2.17, 6.78], [.165, .030])
    return .006 + tmax * _foil((x - le) / (te - le)) * (1 if x > le else 0)


def wing_up(x, y):
    return wing_mid(y) + wing_half_t(x, y)


def wing_lo(x, y):
    return wing_mid(y) - wing_half_t(x, y)


# ---------------------------------------------------------------- body, upper
_deck = Curve((0, .004), (.1, .07), (.3, .15), (.6, .255), (1, .36), (1.5, .465), (2, .55), (2.4, .62),
              (3, .70), (4, .76), (5, .775), (6, .745), (7, .765), (8, .775), (9, .755), (10, .735),
              (11, .71), (12, .69), (13, .64), (14, .555), (14.95, .44))
_canopy = Curve((2.0, .30), (2.2, .52), (2.4, .70), (2.6, .83), (2.8, .94), (3.1, 1.11), (3.5, 1.315),
                (3.8, 1.405), (4.1, 1.43), (4.5, 1.41), (5, 1.35), (5.5, 1.25), (6, 1.165), (6.5, 1.06),
                (7, .965), (8, .82), (9, .70), (10, .45))
_canopy_c = Curve((2, 2.2), (2.8, 2.4), (3.4, 2.9), (5, 2.9), (6, 2.4), (7, 1.5), (8, .9), (10, .5))
_chine = Curve((0, 0), (1, .04), (2, .09), (3, .15), (4, .21), (4.77, .25), (6, .27), (15, .27))
_shoulder = Curve((0, .01), (4.77, .85), (5.5, 1.2), (6.5, 1.65), (8, 2.05), (10, 2.15), (15, 2.1))
_power = Curve((0, 1.9), (4.77, 1.9), (6.5, 2.0), (9, 2.4), (12, 2.9), (15, 3.2))


def top(x, y):
    """Upper surface height."""
    y = abs(y)
    zc = _chine(x) - .135 * max(0, y - .85)
    s = half_width(x) if x < X_A else _shoulder(x)
    k = lin(x, [0, .5, 4.4, 5.6], [.0005, .004, .008, .06])
    z = zc + softpos((_deck(x) - _chine(x)) * (1 - (y / s) ** _power(x)), k)
    # engine humps with a shallow valley between them
    if x > 11.5:
        a = smoothstep((x - 11.5) / 2.5)
        z += a * .105 * (math.exp(-((y - .66) / .36) ** 2) - .6 * math.exp(-(y / .22) ** 2))
    if x > 2.0:
        z = smax(z, _canopy(x) - _canopy_c(x) * y ** 2.46, lin(x, [2, 5, 8], [.012, .03, .10]))
    if x > 7.3:
        b = smoothstep((y - 1.35) / (Y_ROOT - 1.35)) * smoothstep((x - 7.3) / 1.2)
        z = z * (1 - b) + wing_up(x, Y_ROOT) * b
    return z


# ---------------------------------------------------------------- body, lower
_keel = Curve((0, -.004), (.1, -.07), (.3, -.15), (.6, -.24), (1, -.335), (1.5, -.425), (2, -.50), (2.5, -.56),
              (3, -.615), (3.5, -.665), (4, -.70), (4.5, -.73), (5, -.765), (5.5, -.79), (6.5, -.82), (7.4, -.80))
_belly = Curve((5.45, -.80), (6, -.85), (6.65, -.88), (11.8, -.88), (12.8, -.83), (13.5, -.79), (14, -.74), (14.95, -.62))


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
    y, z = _corner(.44 * w, _keel(x), w, ze, lin(x, [0, 2, 5], [.02, .15, .10]), v)
    return x, y, z + .10 * abs(_keel(x)) * (min(1, y / (.44 * w + 1e-6)) ** 2) * (1 - v)


def body_edge_low(x):
    if x <= X_WING:
        return top(x, half_width(x))
    return wing_lo(x, Y_ROOT) if x < 14.7 else lin(x, [14.7, X_END], [wing_lo(14.7, Y_ROOT), -.12])


def lip_x(v):
    """Station where the nacelle skin begins (swept intake lip)."""
    if v <= .42:
        return lin(v, [0, .145, .42], [6.65, 5.45, 6.20])
    return lin(v, [.42, .58, 1], [6.20, 6.22, X_B])


def nacelle(x, v):
    # the box leans in more at the mouth, with a rounder lower corner, and reaches its full width behind the side bays
    y, z = _corner(lin(x, [7.0, 9.6, 12.8, X_END], [1.17, 1.27, 1.27, 1.21]), _belly(x), half_width(x), body_edge_low(x), lin(x, [6.6, 8.0, 12.8, X_END], [.19, .13, .13, .24]), v)
    return x, y, z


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
MAIN_PIVOT, MAIN_AXIS, MAIN_SWING = (11.367, 1.428, -.296), (.4076, 1.0, -.2379), 94.5
NOSE_PIVOT, NOSE_SWING = (5.58, 0, -.42), 88.0

# ---------------------------------------------------------------- tails
FIN = dict(root_le=12.99, root_te=16.86, tip_le=14.36, tip_te=15.66, z0=.36, z1=3.11, y0=1.42, y1=2.98)


def fin_point(s, c, side):
    """s 0..1 root to tip, c 0..1 chord, side -1/0/+1 (inboard/mid/outboard)."""
    f = FIN
    le, te = f['root_le'] + s * (f['tip_le'] - f['root_le']), f['root_te'] + s * (f['tip_te'] - f['root_te'])
    dy, dz = f['y1'] - f['y0'], f['z1'] - f['z0']
    L = math.hypot(dy, dz)
    t = side * (.005 + (.075 - .05 * s) * _foil(c))
    return le + c * (te - le), f['y0'] + s * dy + t * dz / L, f['z0'] + s * dz - t * dy / L


def stab_le(y):
    return 17.08 - .898 * (4.40 - y)


def stab_te(y):
    return lin(y, [1.92, 2.79, 4.40], [18.17, 18.92, 18.40])


def stab_z(x, y, side):
    c = (x - stab_le(y)) / (stab_te(y) - stab_le(y))
    return .02 + side * (.004 + lin(y, [1.9, 4.4], [.075, .022]) * _foil(c))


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
