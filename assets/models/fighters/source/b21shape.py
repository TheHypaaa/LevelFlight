"""Outer shape of the B-21 Raider: the outline seen from above, and the heights of its upper and lower skin.

Design frame in metres: x aft from the nose, y outboard, z up from the plane of the leading edge.
No drawings of this aircraft are published. The outline follows a satellite picture, scaled to the 152 ft span that was estimated from it (twz.com). Heights, windows, intakes,
exhausts and gear were measured by solving the cameras of the Air Force's own photographs: from the tanker, from the side in flight, and from below on approach."""
import numpy as np

S = .727                                                # every edge of the outline runs at this slope, one way or the other
HALF, YC, YT = 23.15, 8.73, 19.36                       # half span, the notch in the trailing edge, rear corner of the wing tip
TAIL = 18.20
XC = TAIL - S * YC
END = TAIL


def curve(xs, ys):
    """Smooth curve through points that never overshoots between them."""
    xs, ys = np.array(xs, float), np.array(ys, float); h = np.diff(xs); d = np.diff(ys) / h; m = np.zeros(len(xs))
    m[0], m[-1] = d[0], d[-1]
    for i in range(1, len(xs) - 1):
        if d[i - 1] * d[i] > 0:
            a, b = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]; m[i] = (a + b) / (a / d[i - 1] + b / d[i])

    def at(x):
        x = np.clip(np.asarray(x, float), xs[0], xs[-1]); i = np.clip(np.searchsorted(xs, x, 'right') - 1, 0, len(h) - 1); t = (x - xs[i]) / h[i]
        return ys[i] * (1 + 2 * t) * (1 - t) ** 2 + h[i] * m[i] * t * (1 - t) ** 2 + ys[i + 1] * t * t * (3 - 2 * t) + h[i] * m[i + 1] * t * t * (t - 1)
    return at


soft = lambda t: (lambda k: k * k * (3 - 2 * k))(np.clip(t, 0, 1))
le = lambda y: S * np.abs(y)


def te(y):
    y = np.abs(y); return np.where(y <= YT, XC + S * np.abs(y - YC), XC + S * (YT - YC) - S * (y - YT))


# ---------------------------------------------------------------- plain wing: rounded front edge, thin wedge at the back
UP_H = curve([0, 5, 7, 9, 14, 19.4, 23.15], [.33, .46, .42, .36, .29, .22, .16])
LO_H = curve([0, 5, 7, 9, 14, 19.4, 23.15], [.24, .24, .24, .22, .19, .15, .11])
RISE = curve([0, 1.2, 3.5, 9, 23.15], [4.2, 3.4, 2.5, 2.1, 1.8]); BLUNT = curve([0, 1.2, 3.0, 23.15], [.42, .46, .54, .60])


def foil(x, y, high, blunt):
    d1, d2 = np.maximum(x - le(y), 0), np.maximum(te(y) - x, 0); c = np.maximum(te(y) - le(y), 1e-6)
    fall = np.minimum(5.2, .66 * c); rise = np.minimum(RISE(y), .5 * c); small = np.minimum(1, c / 5.4) ** .8                          # the raked tip thins out with its chord
    return high * small * (1 - (1 - np.minimum(d1 / rise, 1)) ** 2) ** blunt * (1 - (1 - np.minimum(d2 / fall, 1)) ** 1.8)


deck = lambda x, y: foil(x, y, UP_H(y), BLUNT(y))

# ---------------------------------------------------------------- hump with the cockpit in front, running out into the tail
SPINE = curve([0, .21, .46, .71, .96, 1.18, 1.46, 1.70, 1.95, 2.19, 2.6, 3.0, 3.41, 3.81, 4.21, 4.61, 5.2, 6, 7.4, 8.86, 10.2, 11.5, 12.75, 13.4, 14.5, 15.55, 16.6, 17.5, 18.2],
              [0, .10, .15, .185, .21, .235, .335, .46, .59, .72, .94, 1.13, 1.30, 1.45, 1.57, 1.66, 1.76, 1.83, 1.81, 1.70, 1.53, 1.29, 1.00, .84, .57, .33, .16, .05, 0])
WIDE = curve([0, 1.7, 2.65, 3.2, 3.9, 5, 6.5, 8.5, 11, 13, 15, 17, 18.2], [.75, .90, 1.01, 1.15, 1.32, 1.58, 1.72, 1.96, 1.98, 1.80, 1.58, 1.40, 1.30])
POWER = curve([0, 1.7, 2.65, 3.9, 5.5, 8.5, 18.2], [2.4, 3.0, 3.3, 2.45, 2.1, 2.0, 2.3])

HALF_W = curve([0, 1.7, 2.65, 3.2, 3.9, 5, 6.5, 8.5], [.70, .73, .88, 1.0, 1.13, 1.38, 1.42, 1.5]); FALL = curve([0, 2.65, 3.9, 5.5, 8.5], [3.2, 4.0, 3.5, 3.0, 2.8])


def hump(x, y):
    run = lambda b: 1 - (1 - np.clip((te(b) - x) / 2.4, 0, 1)) ** 2
    amp = np.maximum(SPINE(x) - deck(x, 0. * x), 0) / np.maximum(run(0. * x), 1e-3); k = soft((x - 5) / 3); y = np.abs(y)                 # the cockpit's sides run out gently into the wing
    side = (1 - k) / (1 + (y / HALF_W(x)) ** FALL(x)) + k * np.exp(-(y / WIDE(x)) ** POWER(x)); return amp * run(y) * side * soft((x - le(y)) / 1.3)


# ---------------------------------------------------------------- engine housings between the intakes and the exhausts
IN0, IN1, PEAK = 2.08, 4.27, 2.90                       # inner and outer end of an intake, and the corner of its upper lip
OUT0, OUT1, TOOTH = 1.85, 4.20, 3.02                    # the same for the exhausts, whose upper edge has one tooth pointing aft


def _share(y, a, b):
    """A line across the jet that keeps its place ahead of the notch and turns into a fixed share of the chord on the wing."""
    k = np.clip((y - a[0]) / (YC - a[0]), 0, 1); f0 = (a[1] - le(a[0])) / (te(a[0]) - le(a[0])); return le(y) + (te(y) - le(y)) * (f0 + (b - f0) * k)


def lip(y):
    y = np.abs(np.asarray(y, float)); return np.where(y <= IN1, np.interp(y, [0, IN0, PEAK, IN1], [5.02, 5.02, 4.90, 4.24]), _share(y, (IN1, 4.21), .28))


def rim(y):
    y = np.abs(np.asarray(y, float)); return np.where(y <= OUT1, np.interp(y, [0, OUT0, TOOTH, OUT1], [12.80, 12.80, 13.55, 12.75]), _share(y, (OUT1, 12.75), .74))


HOUSE = curve([0, 4.6, 6, 8, 10, 11.8, 13.6, 14.4], [.05, .05, .07, .14, .26, .33, .27, .25])
house = lambda x, y: HOUSE(x) * np.exp(-(np.abs(np.abs(y) - np.interp(x, [5, 12], [2.98, 3.0])) / 1.12) ** 2.6)
full = lambda x, y: deck(x, y) + hump(x, y) + house(x, y)

SCOOP = curve([0, 1.15, 1.6, 2.08, 2.5, 3.0, 3.5, 4.0, 4.5], [0, 0, .16, .57, .81, .68, .44, .16, 0])                      # hollow in the skin ahead of the intakes
front = lambda x, y: deck(x, y) + hump(x, y) - SCOOP(np.abs(y)) * soft((x - lip(y) + 2.1) / 2.1) * soft((x - le(y)) / 1.5)


def rear(x, y):
    """Behind the exhausts: a sunken deck on each side that runs out to the trailing edge."""
    a = np.abs(y); z = deck(x, y) + hump(x, y); k = soft((a - OUT0 + .02) / .26) * (1 - soft((a - OUT1 - .30 * np.clip((x - 12.75) / 2.6, 0, 1) + .26) / .28))
    floor = .05 * (1 - (1 - np.clip((te(y) - x) / 3.6, 0, 1)) ** 1.8); return z + (np.minimum(floor, z) - z) * k


def _ends(y, a, b, za, zb, inside):
    """Height of an opening's upper edge: `inside` between its ends, where it comes down to the skin."""
    return np.where((y > a) & (y < b), inside, np.where(y <= a, za, zb))


def lip_top(y):
    """Upper edge of the intake: round at the inner end, a straight line down to a point at the outer one."""
    y = np.abs(np.asarray(y, float)); here = front(lip(y), y); a, b = float(front(lip(IN0), IN0)), float(front(lip(IN1), IN1)); t = np.clip((y - IN0) / (PEAK - IN0), 0, 1); top = .70
    return np.where((y <= IN0) | (y >= IN1), here, np.where(y <= PEAK, a + (top - a) * (1 - (1 - t) ** 2.0) ** .62, top + (b - top) * (y - PEAK) / (IN1 - PEAK)))


def rim_top(y):
    """Upper edge of the exhaust, close to level with rounded ends."""
    y = np.abs(np.asarray(y, float)); here = rear(rim(y), y); t = np.clip((y - OUT0) / (OUT1 - OUT0), 0, 1); a, b = float(rear(rim(OUT0), OUT0)), float(rear(rim(OUT1), OUT1))
    return np.where((y <= OUT0) | (y >= OUT1), here, a + (b - a) * t + (.45 - .06 * t - a - (b - a) * t) * (1 - np.abs(2 * t - 1) ** 5) ** .6)


def cowl(x, y):
    y = np.abs(y); a, b = lip(y), rim(y); fore, aft = 1 - soft((x - a) / np.minimum(np.interp(y, [IN0, 2.6], [1.3, 2.6]), .45 * (b - a))), 1 - soft((b - x) / np.minimum(1.9, .45 * (b - a)))
    return full(x, y) + (lip_top(y) - full(a, y)) * fore + (rim_top(y) - full(b, y)) * aft


def upper(x, y):
    x, y = np.broadcast_arrays(np.asarray(x, float), np.abs(np.asarray(y, float))); return np.atleast_1d(np.where(x < lip(y) - 1e-9, front(x, y), np.where(x <= rim(y) + 1e-9, cowl(x, y), rear(x, y))))


# ---------------------------------------------------------------- underside: a broad flat keel that rises to the edges
FORE = curve([0, 1.2, 1.82, 2.33, 3.0, 3.7, 4.7], [0, .01, .21, .47, .74, .92, 1.0]); AFT = curve([0, .8, 1.8, 2.6, 3.4, 4.2, 5.4, 7.0], [0, .10, .36, .56, .74, .87, .97, 1.0])
KEEL, KEEL_W = 1.05, 6.3


def lower(x, y):
    x, y = np.broadcast_arrays(np.asarray(x, float), np.abs(np.asarray(y, float))); s = np.sqrt(y * y + .49) - .7
    keel = KEEL * FORE(x - S * s) * AFT(TAIL - S * s - x) * np.exp(-(y / KEEL_W) ** 4) * soft((x - le(y)) / 1.0) * soft((te(y) - x) / .8)
    return np.atleast_1d(-foil(x, y, LO_H(y), BLUNT(y) + .12) - keel)
