"""The V-22 Osprey's outer shape, in metres: x aft from the radome tip, y outboard, z up from a line 1.98 m above the ground.

The numbers come from thirteen pictures that are not in the repository: a three-view with a scale bar (body lines, wing, nacelles, fins),
the maker's dimension drawing (length, rotor diameter, distance between the rotors, heights) and photographs (windows, doors, intakes, blades).
The nose and the cockpit windows were worked out from seven of the photographs together.
The three-view shows the main wheels a metre too far forward; the maker's drawing and the photographs agree on the place used here.
A cross-section of the body is a polygon whose corners are rounded, so its lines run unbroken from nose to tail."""
import math
import numpy as np
from comancheshape import line, smooth

LENGTH = 17.67                                          # without the refuelling probe
GROUND = -1.98
PIVOT = (6.79, 7.10, 1.80)                              # where the nacelle turns, 14.2 m between the two
R_ROTOR, ROTOR_AT, SPINNER = 5.805, 2.64, 3.20          # blade radius, rotor and spinner tip ahead of the pivot along the nacelle
CLEAR = lambda *p: np.array(p, float)

# ---------------------------------------------------------------- body: lines from nose to tail
NOSE_X = .15                                            # the nose's tip; the elevators' rear edge is 17.5 m behind it, as in the maker's drawing
TOP = smooth((NOSE_X, -.97), (.170, -.865), (.22, -.765), (.31, -.67), (.43, -.585), (.60, -.465), (.80, -.33), (1.00, -.195), (1.14, -.125), (1.23, -.085), (1.27, -.05), (1.50, .225), (1.70, .455), (1.84, .60), (1.95, .685), (2.10, .765), (2.35, .84), (2.7, .87), (3.4, .88), (4.1, .915), (4.35, .965), (4.62, 1.08), (4.90, 1.27),
             (5.13, 1.43), (5.5, 1.60), (5.95, 1.76), (6.4, 1.845), (7.0, 1.865), (7.6, 1.80), (8.3, 1.62), (9.0, 1.42), (9.54, 1.28), (10.1, 1.175), (10.7, 1.09), (11.5, 1.00), (12.3, .94), (13.4, .90), (14.4, 1.00), (15.0, 1.13), (15.4, 1.17), (15.8, 1.14), (16.6, 1.03), (17.3, .915), (LENGTH, .86))
KEEL = smooth((NOSE_X, -.97), (.170, -1.04), (.22, -1.115), (.31, -1.20), (.45, -1.295), (.62, -1.35), (1.0, -1.41), (1.9, -1.49), (2.6, -1.51), (10.55, -1.51), (10.9, -1.46), (11.4, -1.27), (12.67, -.70), (15.0, .49), (15.4, .61), (15.9, .67), (16.6, .735), (LENGTH, .835))
HALF = smooth((NOSE_X, 0), (.170, .13), (.22, .24), (.31, .36), (.45, .50), (.70, .69), (1.0, .85), (1.25, .95), (1.60, 1.045), (2.0, 1.11), (2.7, 1.19), (3.5, 1.23), (4.35, 1.24), (9.3, 1.24), (12.7, 1.20), (15.0, 1.10), (LENGTH, 1.01))
SPONSON = smooth((4.45, 1.24), (4.62, 1.30), (5.1, 1.56), (5.7, 1.87), (6.6, 2.12), (7.6, 2.25), (8.5, 2.27), (9.3, 2.23), (10.4, 2.03), (11.3, 1.76), (12.0, 1.52), (12.45, 1.33), (12.80, 1.20))
JOIN = smooth((4.4, -.27), (8.5, -.24), (9.0, -.13), (9.4, -.01), (10.2, .13), (11.6, .16), (12.4, .10), (12.8, -.12))       # where the side meets the sponson
# rounding of the corners: how far it reaches along the edges to either side
ROOF_Y = line((0, .5), (.6, .42), (1.0, .30), (1.25, .20), (1.80, .22), (2.0, .40), (2.4, .72), (4.3, .72), (5.2, .62), (6.2, .55), (9.5, .52), (13.0, .48), (15.0, .30), (LENGTH, .12))
ROOF_Z = line((0, .5), (.6, .30), (1.0, .24), (1.25, .20), (1.80, .24), (2.0, .34), (2.4, .46), (4.3, .46), (5.2, .62), (9.5, .5), (13.0, .42), (15.0, .22), (LENGTH, .02))
LOW = line((0, .6), (1.0, .55), (2.2, .42), (4.4, .36), (5.7, .48), (9.0, .50), (12.0, .32), (15.0, .18), (LENGTH, .02))


def corners(x):
    """The polygon of one half: top middle, roof corner, where the sponson begins, its shoulder, its lower corner, keel."""
    t, k, w = float(TOP(x)), float(KEEL(x)), float(HALF(x)); s = max(w, float(SPONSON(x))) if x > 4.45 else w; m = float(np.interp(x, [3.4, 4.45, 12.3, 12.9], [0, 1, 1, 0]))
    out = min(1, (s - w) / .8); j = k + (t - k) * .52; j += (float(JOIN(x)) - j) * m; h = j - .30 - .26 * out if x > 3 else k + (t - k) * .40
    h = max(h, k + (j - k) * .35); lean = float(np.interp(x, [.6, 1.2, 1.9, 2.8, 4.2, 5], [.95, .92, .87, .87, .92, .985]))
    return [(0, t), (w * lean, t - .015 * min(1, w)), (w, j), (s * .985, h), (s, k), (0, k)]


COUNT = (6, 11, 9, 5, 4, 7, 5, 10, 7)                    # points on straight stretches and corners in turn


def row(x):
    """Points of one half of the cross-section, from the middle of the back to the middle of the belly."""
    P = [np.array(p, float) for p in corners(x)]; soft = float(np.interp(x, [NOSE_X, .45, 1.2, 2.0], [.97, .92, .70, .62])); L = [np.linalg.norm(b - a) for a, b in zip(P, P[1:])]
    reach = [(float(ROOF_Y(x)), float(ROOF_Z(x))), (.16, .16), (.30, .30), (float(LOW(x)), float(LOW(x)))]
    ends, prev = [], P[0]
    out = [P[0]]
    for i, (a, b) in enumerate(reach):
        l0, l1 = L[i], L[i + 1]; k0 = soft if i == 0 else soft * .5 if i < 3 else soft * .52; k1 = soft if i == 3 else soft * .48
        c = P[i + 1]; p, q = c + (P[i] - c) / max(l0, 1e-6) * min(a, l0 * k0), c + (P[i + 2] - c) / max(l1, 1e-6) * min(b, l1 * k1)
        out += [prev + (p - prev) * t for t in np.linspace(0, 1, COUNT[2 * i] + 1)[1:]]
        for t in np.linspace(0, 1, COUNT[2 * i + 1] + 1)[1:]:
            w = (1 - t) ** 2, 1.414 * t * (1 - t), t * t; out.append((p * w[0] + c * w[1] + q * w[2]) / sum(w))
        prev = q
    out += [prev + (P[5] - prev) * t for t in np.linspace(0, 1, COUNT[8] + 1)[1:]]
    k = float(np.interp(x, [NOSE_X, .30, .85], [1, .75, 0]))              # towards the tip the section turns into an oval, so that the nose ends round
    if k > 0:
        t, b, w = P[0][1], P[5][1], float(HALF(x)); m = b + (t - b) * .46; oval = []
        for p in out:
            h = t - m if p[1] > m else m - b; r = ((max(p[0], 0) / w) ** 2.3 + (abs(p[1] - m) / h) ** 2.3) ** (1 / 2.3); oval.append(np.array([p[0] / r, m + (p[1] - m) / r]))
        out = [p + (q - p) * k for p, q in zip(out, oval)]
    return [(float(x), max(0., float(p[0])), float(p[1])) for p in out]


def spread(knots, step):
    return sorted(set(round(float(v), 4) for a, b in zip(knots, knots[1:]) for v in np.linspace(a, b, max(1, int(math.ceil((b - a) / step))) + 1)))


STATIONS = [NOSE_X + d for d in (.003, .010, .022, .042, .07, .11, .16, .22)] + spread([.40, 1.14], .09) + spread([1.19, 1.23, 1.27, 1.84, 1.95, 2.35], .075) + spread([2.42, 4.35], .16) + spread([4.45, 5.2, 6.2], .10) + spread([6.35, 9.3], .16) + spread([9.44, 12.2], .14) + spread([12.3, 13.0], .08) + spread([13.2, 15.0, 15.4, LENGTH - .02], .17)


def half(x, z):
    """Half width of the body at a station and height."""
    p = np.array(row(x))[:, 1:]; best = 0.
    for a, b in zip(p, p[1:]):
        if min(a[1], b[1]) <= z <= max(a[1], b[1]) and abs(a[1] - b[1]) > 1e-6:
            best = max(best, a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]))
    return float(best)


def top(x, y):
    p = np.array(row(x))[:, 1:]; k = COUNT[0] + COUNT[1] + 4; return float(np.interp(abs(y), p[:k, 0], p[:k, 1]))


def low(x, y):
    p = np.array(row(x))[:, 1:]; k = int(np.argmax(p[:, 0])); q = p[k:][::-1]; return float(np.interp(abs(y), q[:, 0], q[:, 1]))


# ---------------------------------------------------------------- wing: swept a little forward, thick, level chord, rising outwards
TIP = 6.62
LE, TE, HINGE = line((1.29, 5.77), (6.6, 5.31)), line((1.29, 8.39), (6.6, 7.85)), line((1.29, 7.61), (6.6, 7.12))
wing_le, wing_te, hinge = (lambda y: 5.77 - (y - 1.29) * .0866), (lambda y: 8.39 - (y - 1.29) * .1017), (lambda y: 7.61 - (y - 1.29) * .0923)
WZ = lambda y: 1.49 + (y - 1.1) * .0696                    # middle of the wing's thickness
SPLIT = 4.05                                            # between the two flaps


def airfoil(t, sd):
    """Height above and below the chord as a share of the thickness: blunt in front, thickest at 37%."""
    t = min(1., max(0., t)); a = math.sqrt(t) * (1 - t) * 1.30 + .62 * t * (1 - t) ** 1.0
    return sd * a / .708 * .5 + (.05 * math.sin(math.pi * t) if sd > 0 else .05 * math.sin(math.pi * t)) * .6 + .012 * sd * t


def wing(y, x, sd):
    a, b = wing_le(y), wing_te(y); return (x, y, WZ(y) + .66 * airfoil((x - a) / (b - a), sd))


# ---------------------------------------------------------------- tail
PLANE = (15.33, 17.65, .85, 2.76)                        # tailplane: leading and trailing edge, height, half span
FIN = [(16.50, 3.55), (15.35, .87), (15.74, 0.0), (17.60, .12), (17.65, 3.47)]       # outline: upper front, knee, lower front, lower rear, upper rear
FIN_Y, FIN_T = 2.76, .17
RUDDER = [(17.20, 3.33), (17.08, 1.76)]                  # its hinge, from the top down; it ends there


def fin_front(z):
    return float(np.interp(z, [0, .87, 3.55], [15.74, 15.35, 16.50]))


def fin_back(z):
    return float(np.interp(z, [.12, 3.47], [17.60, 17.65]))


# ---------------------------------------------------------------- nacelle. a: along the rotor's axis, forwards in level flight. u: outboard. b: the side that is below in level flight and in front in the hover
BACK = line((-2.40, .10), (-2.1, .02), (-1.44, -.19), (-.77, -.41), (-.1, -.565), (.3, -.565), (1.6, -.55), (2.5, -.54))                       # b of its back
OUTER = line((-2.40, .30), (-1.9, .43), (-1.2, .60), (-.4, .71), (.5, .765), (1.1, .75), (1.7, .655), (2.05, .555), (2.5, .54))   # half width of the body, outboard
INNER = line((-2.40, .30), (-1.9, .42), (-1.2, .52), (-.4, .59), (.5, .62), (1.1, .62), (1.7, .60), (2.05, .555), (2.5, .54))
CHIN = line((-2.40, 1.16), (-2.1, 1.20), (-1.45, 1.21), (-1.10, 1.33), (-.6, 1.35), (1.25, 1.345), (1.45, 1.325), (1.62, 1.27))   # b of the engine's front
CHEEK = line((-2.40, .30), (-1.9, .42), (-1.2, .52), (-.4, .55), (1.25, .55), (1.45, .53), (1.62, .47))                         # half width of the engine
COWL, BACK_END, COLLAR = 1.62, -2.40, 2.14


def rbox(u, b, c0, c1, h0, h1, r):
    """Distance to a rectangle from b = c0 to c1 with its left and right half widths, corners rounded."""
    m, h = (c0 + c1) / 2, (c1 - c0) / 2; w = np.where(u > 0, h1, h0); r = min(r, h * .98); r = np.minimum(r, w * .98)
    p, q = np.abs(u) - w + r, np.abs(b - m) - h + r
    return np.minimum(np.maximum(p, q), 0) + np.hypot(np.maximum(p, 0), np.maximum(q, 0)) - r


def nacelle_field(a, u, b, engine=True):
    """Negative inside: the gearbox and shaft housing, and the engine's cowling in front of it with a groove between them."""
    from hull import join
    full = float(np.interp(a, [1.75, 2.2], [0, 1])); lo = .54 if a > 2.2 else float(np.interp(a, [-2.4, -1.4, -.4, 1.7, 2.2], [1.10, 1.0, .72, .58, .54]))
    body = rbox(u, b, float(BACK(a)), lo, float(INNER(a)), float(OUTER(a)), .56 if a > 0 else float(np.interp(a, [-2.4, -1.5, 0], [.06, .24, .56])))
    if a > COWL + 1e-6 or not engine:
        return body
    r = float(np.interp(a, [-2.4, -1.2, -.6, 1.3, 1.62], [.06, .12, .26, .34, .40])); c = float(CHEEK(a))
    return join(body, rbox(u, b, float(np.interp(a, [-2.4, -.4, 1.62], [.12, .30, .42])), float(CHIN(a)), c, c, r), .10)


def nacelle_ring(a, n=72, engine=True, d=0.):
    """Points round the nacelle at one station, as (u, b), starting at the back and turning outboard. d moves them inwards."""
    c = np.array([0, .40 * (1 if engine and a <= COWL else 0)]); c[1] = max(c[1], float(BACK(a)) + .3) if a < -1 else c[1]; th = np.linspace(0, 2 * np.pi, n, endpoint=False); D = np.c_[np.sin(th), -np.cos(th)]; lo, hi = np.zeros(n), np.full(n, 2.6)
    for _ in range(26):
        m = (lo + hi) / 2; P = c + D * m[:, None]; inside = nacelle_field(a, P[:, 0], P[:, 1], engine) < -d; lo, hi = np.where(inside, m, lo), np.where(inside, hi, m)
    return c + D * lo[:, None]


def nac(a, u, b, s=1):
    """From the nacelle's own directions to the aircraft, in level flight."""
    return (PIVOT[0] - a, PIVOT[1] + u, PIVOT[2] - b)


# ---------------------------------------------------------------- blades: distance from the middle -> chord, thickness, twist
CHORD, THICK, TWIST = line((1.0, .90), (1.5, .885), (5.805, .56)), line((1.0, .30), (1.5, .215), (3, .13), (5.805, .085)), line((.9, 40), (1.5, 34), (3.0, 19), (4.4, 9.5), (5.805, 2))
