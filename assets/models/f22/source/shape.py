"""F-22 outer-mould-line definition.

Design frame, metres: x aft from the nose tip, y outboard (left), z up from the
nose waterline. Every function here describes the left half; the right half is
a mirror. Stations were measured from public-domain orthographic views
(DVIDS 9081649 / 9081653 / 9081638 / 9081672 / 9081641) scaled to the published
length (18.92 m). The curves were then adjusted to measurements of a reference model that
is not in the repository; it is a little wider (13.86 m) than the published span (13.56 m).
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
_nose = Curve((0, .008), (.05, .044), (.1, .089), (.2, .167), (.3, .238), (.6, .391), (1, .523), (1.5, .617), (2, .688),
              (2.5, .747), (3, .788), (3.5, .816), (4, .839), (4.4, .855), (4.64, .866))
X_A, X_B, X_WING, X_END = 4.64, 5.83, 8.462, 15.70
Y_ROOT, Y_TAIL = 2.185, 2.01


def half_width(x):
    if x <= X_A:
        return _nose(x)
    return lin(x, [X_A, X_B, 6.5, 7.5, X_WING, 14.72, 14.95, X_END], [.866, 2.005, 2.045, 2.111, Y_ROOT, Y_ROOT, Y_TAIL + .01, Y_TAIL])


# ---------------------------------------------------------------- wing
Y_TIP = 6.93


def wing_le(y):
    return X_WING + (y - Y_ROOT) * .896


def wing_te(y):
    return lin(y, [2.05, 2.77, 2.95, 6.006, Y_TIP], [14.94, 15.575, 15.586, 14.669, 13.823])


def wing_te_full(y):
    """Trailing edge without the clipped tip; hinge lines run parallel to it."""
    return 14.669 + .3 * (6.006 - y)


Y_FLAP, Y_AIL = 4.67, 6.01                                      # outer ends of the flaperon and of the aileron


def hinge_le(y):
    return wing_le(y) + lin(y, [2.5, 6.42], [.62, .34])


def hinge_te(y):
    return 14.597 - .2744 * (y - 2.031) if y < Y_FLAP else 14.171 - .3216 * (y - 4.898)


# Heights of the upper and lower surface, by share of the chord (columns) and span (rows)
_WING_T = (0, .004, .03, .08, .16, .28, .42, .56, .70, .84, .97, 1)
_WING = (
    (2.185, (.130, .143, .200, .256, .292, .289, .246, .203, .166, .118, .030, .010), (.126, .117, .068, .038, .013, -.024, -.052, -.052, -.045, -.030, -.020, .000)),
    (2.30, (.128, .136, .192, .248, .281, .278, .237, .195, .158, .110, .026, .008), (.120, .111, .065, .038, .013, -.024, -.046, -.045, -.042, -.028, -.020, .000)),
    (2.60, (.116, .125, .188, .235, .248, .248, .213, .177, .142, .095, .019, .003), (.108, .099, .064, .039, .013, -.023, -.033, -.032, -.033, -.024, -.019, -.005)),
    (3.10, (.085, .093, .150, .193, .203, .200, .171, .143, .121, .078, .013, .001), (.077, .070, .041, .017, -.007, -.030, -.031, -.032, -.033, -.022, -.019, -.007)),
    (3.70, (.049, .055, .102, .139, .151, .147, .127, .109, .092, .058, .002, -.009), (.041, .035, .012, -.009, -.025, -.040, -.039, -.039, -.036, -.025, -.028, -.017)),
    (4.30, (.013, .019, .057, .089, .100, .096, .084, .075, .068, .038, -.008, -.019), (.005, -.001, -.020, -.036, -.049, -.052, -.047, -.043, -.039, -.030, -.038, -.027)),
    (4.70, (-.011, -.007, .026, .053, .067, .064, .059, .054, .048, .021, -.015, -.026), (-.019, -.024, -.040, -.054, -.063, -.060, -.054, -.048, -.042, -.032, -.043, -.034)),
    (5.40, (-.051, -.048, -.021, .000, .011, .010, .009, .012, .006, -.013, -.039, -.047), (-.059, -.062, -.075, -.086, -.096, -.092, -.085, -.077, -.070, -.062, -.060, -.055)),
    (5.90, (-.080, -.078, -.057, -.038, -.031, -.027, -.020, -.017, -.025, -.040, -.056, -.061), (-.088, -.089, -.100, -.108, -.116, -.114, -.107, -.101, -.088, -.078, -.071, -.069)),
    (6.40, (-.109, -.109, -.092, -.080, -.073, -.073, -.068, -.067, -.073, -.082, -.092, -.096), (-.117, -.116, -.126, -.130, -.134, -.134, -.129, -.124, -.117, -.110, -.105, -.104)),
    (6.93, (-.137, -.137, -.131, -.124, -.118, -.120, -.124, -.126, -.126, -.128, -.133, -.135), (-.145, -.142, -.149, -.152, -.150, -.150, -.149, -.146, -.143, -.143, -.141, -.143)))


def _wing_grid(k, ny=121, nt=101):
    """The table on a fine grid: smooth curves along the chord (over the root of the share, which spreads the round nose out), then along the span."""
    rows = [[c(q) for q in np.linspace(0, 1, nt)] for c in (Curve(*zip(np.sqrt(_WING_T), r[k])) for r in _WING)]
    cols = [Curve(*zip([r[0] for r in _WING], col)) for col in zip(*rows)]
    return [[c(y) for c in cols] for y in np.linspace(Y_ROOT, Y_TIP, ny)]


_GRID = {k: _wing_grid(k) for k in (1, 2)}


def _wing_z(x, y, k):
    le = wing_le(y)
    te = wing_te(y) if y > 6.006 else wing_te_full(y)
    u = math.sqrt(min(1.0, max(0.0, (x - le) / (te - le)))) * 100
    v = min(1.0, max(0.0, (y - Y_ROOT) / (Y_TIP - Y_ROOT))) * 120
    i, j = min(119, int(v)), min(99, int(u))
    a, b, g = v - i, u - j, _GRID[k]
    return (1 - a) * ((1 - b) * g[i][j] + b * g[i][j + 1]) + a * ((1 - b) * g[i + 1][j] + b * g[i + 1][j + 1])


def wing_up(x, y):
    return _wing_z(x, y, 1)


def wing_lo(x, y):
    return _wing_z(x, y, 2)


def wing_mid(x, y):
    return (wing_up(x, y) + wing_lo(x, y)) / 2


# ---------------------------------------------------------------- body, upper
_deck = Curve((0, -.012), (0.1, .066), (0.3, .180), (0.6, .299), (1, .415), (1.5, .521), (2, .615), (2.4, .692), (3, .888), (4, 1.334),
              (5, 1.387), (6, 1.130), (7, 1.019), (8, .830), (9, .785), (10, .742), (11, .669), (12, .632), (13, .602), (14, .569), (15.7, .469))
_canopy = Curve((2, .296), (2.2, .623), (2.4, .755), (2.6, .818), (2.8, .933), (3.1, 1.134), (3.5, 1.375), (3.8, 1.469), (4.1, 1.516),
                (4.5, 1.482), (5, 1.388), (5.5, 1.277), (6, 1.196), (6.5, 1.112), (7, .963), (8, .796), (9, .638), (10, .113))
_canopy_c = Curve((2, 2.552), (2.8, 4.050), (3.4, 3.688), (5, 2.646), (6, 2.023), (7, 1.747), (8, .924), (10, .006))
_chine = Curve((0, -.020), (1, .056), (2, .103), (3, .162), (4, .222), (4.64, .290), (6, .303), (10, -.491), (15.7, .081))
_shoulder = Curve((0, .402), (4.64, .854), (5.5, 1.087), (6.5, 2.097), (8, 3.291), (10, 2.530), (13.5, 1.870), (15.7, 1.639))
_hump = Curve((10.5, .036), (11.5, .064), (12.5, .075), (13.5, .081), (14.2, .091), (15.7, .108))
_power = Curve((0, 2.253), (4.64, 1.286), (6.5, .642), (9, 2.036), (12, 4.742), (15.7, 7.748))


_root = Curve((7.3, .461), (9, .230), (11, .145), (13, .139), (14.8, .019), (15.7, -.129))


def edge_up(x):
    """Height of the upper skin at the body's edge, beside the wing and behind it."""
    return wing_up(x, Y_ROOT) if x < 14.7 else lin(x, [14.7, X_END], [wing_up(14.7, Y_ROOT), .085])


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
    if x > 7.3:                                                 # the wing root carries on inboard as a gentle slope until it meets the body
        b = smoothstep((x - 7.3) / 1.2)
        r = edge_up(x) + _root(x) * max(0, Y_ROOT - y)
        z = z * (1 - b) + b * (r + softpos(z - r, .025) * (1 - smoothstep((y - 1.75) / (Y_ROOT - 1.75))))
    return z


# ---------------------------------------------------------------- body, lower
_keel = Curve((0, -.028), (0.1, -.083), (0.3, -.156), (0.6, -.233), (1, -.320), (1.5, -.412), (2, -.496), (2.5, -.571),
              (3, -.642), (3.5, -.700), (4, -.746), (4.5, -.775), (5, -.810), (5.5, -.842), (6.5, -.900), (7.4, -.910))
_belly = Curve((5.3, -.615), (5.44, -.640), (5.7, -.690), (6.1, -.765), (6.2, -.800), (6.4, -.850), (6.6, -.885), (11.8, -.945),
               (12.8, -.874), (13.5, -.845), (14.2, -.802), (15, -.719), (15.7, -.609))


_flat = Curve((0, .338), (2, .321), (4, .290), (5.7, .278))                                     # half width of the nose belly, as a share of the chine's
_low_y = Curve((5.3, 1.020), (6.05, 1.130), (6.6, 1.247), (7, 1.241), (9.6, 1.272), (12.8, 1.101), (14.3, .932), (15.7, .978))          # lower corner of the body
_knee_y = Curve((5.69, 1.983), (8, 1.944), (9.5, 1.934), (11, 2.084), (13, 2.632), (15.7, 1.281))   # where its side turns outward under the wing
_knee_z = Curve((5.69, .074), (8, -.039), (9.5, -.036), (11, -.036), (13, .333), (15.7, -.400))


_bulge = Curve((10.8, -.065), (11.1, -.058), (11.4, .034), (11.7, .075), (12, .114),
               (12.3, .094), (12.6, .036), (12.9, -.017), (13.2, -.039), (13.6, -.037))
_valley = Curve((12.5, .015), (13.3, .117), (14.5, .214), (15.7, .127))
_bulge_y = Curve((10.8, 1.842), (12.2, 1.844), (13.6, 1.743))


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


def fore_lower(x, v):                                        # at its end it slopes up behind the front of the weapon bay
    w = half_width(x) if x <= X_A else .85 - .05 * (x - X_A)
    ze = top(x, w) if x <= X_A else _chine(x)
    y, z = _corner(_flat(x) * w, _keel(x), w, ze, lin(x, [0, 2, 5], [.02, .15, .10]), v)
    return x, y, z + .10 * abs(_keel(x)) * (min(1, y / (_flat(x) * w + 1e-6)) ** 2) * (1 - v) + .36 * smoothstep((x - 6.48) / .30)


def body_edge_low(x):
    if x <= X_WING:
        return top(x, half_width(x))
    return wing_lo(x, Y_ROOT) if x < 14.7 else lin(x, [14.7, X_END], [wing_lo(14.7, Y_ROOT), -.045])


V_LIP = .235                                                    # where the inner end of the lower lip meets the splitter plate


def lip_x(v):
    """Station where the nacelle skin begins (swept intake lip)."""
    return lin(v, [0, .10, .16, V_LIP, .42, .50, .58, 1], [6.75, 6.50, 6.32, 5.44, 6.03, 6.10, 6.07, 5.55])


def nacelle(x, v):
    """Belly, rounded lower corner, slanted side up to the knee, then outward under the wing root."""
    ky, kz, ye, ze = _knee_y(x), _knee_z(x), half_width(x), body_edge_low(x)
    b = smoothstep((x - 6) / .8)                                                # the side starts out straight at the lip
    ky, kz = (b * k + (1 - b) * (.2 * low + .8 * e) for k, low, e in ((ky, _low_y(x), ye), (kz, _belly(x), ze)))
    side = lambda q: _corner(_low_y(x), _belly(x), ky, kz, lin(x, [6.1, 6.6, 8.0, 12.8, 14.95], [.06, .19, .15, .22, .35]), q)
    if v <= .86:
        y, z = side(v if v < .58 else .58 + (v - .58) * 1.23)
        z += _valley(x) * math.exp(-(y / .3) ** 2)        # valley between the engines
        if 10.8 < x < 13.6:                                                     # bulge of the main gear door
            z -= _bulge(x) * math.exp(-((y - _bulge_y(x)) / .13) ** 2)
        return x, y, z
    (a, b), t = side(.9244), (v - .86) / .14
    if ze < kz:                                                                 # behind the gear bay it ends inside the wing root instead of folding down
        ze += (min(kz, wing_up(x, Y_ROOT) - .03) - ze) * lin(x, [12.9, 13.5, 14.5, 14.72], [0, 1, 1, 0])
    y, z = ((1 - t) ** 2 * p + 2 * t * (1 - t) * q + t * t * r for p, q, r in ((a, ky, ye), (b, kz, ze)))
    return x, y, min(z, wing_up(x, y) - .02) if X_WING < x < 14.5 and y > Y_ROOT else z            # stays inside the wing


def belly_z(x, y, skin=nacelle):
    """Height of the lower skin at (x, y); `skin` is `fore_lower` for the nose."""
    lo, hi = 0.0, 1.0
    for _ in range(40):
        m = (lo + hi) / 2
        lo, hi = (m, hi) if skin(x, m)[1] < y else (lo, m)
    return skin(x, (lo + hi) / 2)[2]


# Landing gear. The main leg swings outward about a trunnion that runs along the lower corner of the body, and the wheel lies down in the wing root.
# An inner door hinged at the belly and an outer door hinged under the wing cover it.
# Weapon bays, left half: front and rear edge of the belly doors with the seams between their leaves, then the two doors of the side bay (x, z)
BAY_FRONT = [(6.779, 0), (6.567, .266), (6.644, .362), (6.662, .384), (6.567, .498), (6.662, .608), (6.567, .717), (6.833, .991), (6.817, 1.014), (6.746, 1.113), (6.773, 1.158)]
BAY_REAR = [(10.820, 0), (11.074, .362), (11.170, .498), (10.685, .991), (10.699, 1.014), (10.757, 1.113), (10.733, 1.158)]
BAY_FOLD, BAY_HINGE, BAY_SIDE = .362, 1.014, 1.158        # the doors hinge at BAY_HINGE; the narrow strip from there to BAY_SIDE stays on the body
SIDE_UP = [(6.862, -.437), (7.030, -.235), (6.980, -.165), (10.240, -.212), (10.162, -.320), (10.298, -.488)]
SIDE_DOWN = [(6.862, -.437), (7.010, -.625), (6.970, -.730), (10.233, -.765), (10.158, -.660), (10.298, -.488)]
DOOR_IN = [(11.37, 1.65), (12.23, 1.65), (12.06, 1.38), (11.94, 1.25), (11.85, 1.13), (11.18, 1.12), (11.11, 1.26)]
DOOR_OUT = [(11.37, 1.65), (11.08, 1.86), (11.16, 1.98), (11.08, 2.10), (11.16, 2.23), (11.03, 2.36), (11.24, 2.56), (11.90, 2.56), (12.40, 2.08), (12.27, 1.96), (12.39, 1.81), (12.23, 1.65)]
DOOR_NOSE = [(4.47, 0), (4.51, .10), (4.60, .18), (4.70, .23), (6.27, .23), (6.20, .16), (6.13, .09), (6.04, 0)]
MAIN_PIVOT, MAIN_AXIS, MAIN_SWING = (11.78, 1.166, -.816), (1.0, 0, 0), 112
NOSE_PIVOT, NOSE_SWING = (6.05, 0, -.525), 85

# ---------------------------------------------------------------- tails
FIN = dict(root_le=13.138, root_te=17.044, tip_le=14.388, tip_te=15.749, z0=.36, z1=3.20, y0=1.640, y1=3.090)
_fin_c = Curve((0, .06), (.02, .24), (.1, .665), (.25, .92), (.4, 1), (.55, .98), (.7, .86), (.8, .76), (.9, .60), (.98, .24), (1, .10))


def fin_point(s, c, side):
    """s 0..1 root to tip, c 0..1 chord, side -1/0/+1 (inboard/mid/outboard)."""
    f = FIN
    le, te = f['root_le'] + s * (f['tip_le'] - f['root_le']), f['root_te'] + s * (f['tip_te'] - f['root_te'])
    dy, dz = f['y1'] - f['y0'], f['z1'] - f['z0']
    L = math.hypot(dy, dz)
    t = side * (.004 + (.107 - .097 * s) * _fin_c(c))
    x = le + c * (te - le)
    if side < 0:                                                # inboard: fillet to the body and the housing of the rudder drive
        t -= .05 * math.exp(-max(0, s) / .02) * min(1, 5 * c * (1 - c)) + .035 * math.exp(-((x - 16.0) / .28) ** 2 - ((s - .115) / .05) ** 2)
    return x, f['y0'] + s * dy + t * dz / L, f['z0'] + s * dz - t * dy / L



def rudder_hinge(s):
    """Share of the chord ahead of the rudder, whose hinge is swept forward."""
    f = FIN
    le, te = f['root_le'] + s * (f['tip_le'] - f['root_le']), f['root_te'] + s * (f['tip_te'] - f['root_te'])
    return (16.18 - 1.28 * s - le) / (te - le)


Y_STAB = 4.49


def stab_le(y):
    return 17.054 - .88 * (4.40 - y)


def stab_te(y):
    return lin(y, [1.95, 2.815, Y_STAB], [18.204, 18.93, 18.45])


_stab_hump = Curve((2.03, .137), (2.1, .127), (2.2, .106), (2.4, .060), (2.6, .026), (2.8, .013), (3.2, .005), (4.49, .001))        # drive housing at the root
_stab_c = Curve((0, 0), (.1, .07), (.2, .22), (.35, .60), (.5, 1), (.65, .88), (.8, .53), (.95, .10), (1, 0))


def stab_z(x, y, side):
    c = min(1.0, max(0.0, (x - stab_le(y)) / (stab_te(y) - stab_le(y))))
    return .027 - .034 * c + side * (.002 + .007 * min(1.0, c * (1 - c) / .05) ** .5 + _stab_hump(y) * _stab_c(c))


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
