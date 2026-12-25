"""Builds the Su-57 in Blender's Python module. Usage: python su57.py out.blend

Sized to published figures: 20.1 m long, 14.1 m span, two 4.4 m by 0.9 m weapon bays in tandem between the engines.
The first version was measured from photographs on Wikimedia Commons, listed in the README. The cross-sections and outlines below were then adjusted to
measurements of a reference model, whose span is 14.5 m."""
import math
import sys
import bpy
import numpy as np
from hull import Atlas, edge_z, join, sections, step_wall, use

ATLAS = Atlas(25.0, 7.3, (13.95, .15, 6.95), 1.80)
CG = 11.3
kit = use(ATLAS, CG)
from shape_tools import Curve, lin     # noqa: E402

# ================================================================= shape
# Each cross-section joins four simple shapes: a body with a sharp edge along its widest line, the canopy, the blended wing root and the engine box.
# The numbers along the length were fitted to measured cross-sections; between them they are interpolated.
# Body: `width` and `mid` place the sharp edge, `high` and `low` the heights above and below it, `flat` and `keel` the half widths of the flat top
# and bottom, `round_t` and `round_b` how much the corners are rounded.
width = Curve((0, 0.006), (0.12, 0.053), (0.3, 0.123), (0.8, 0.327), (1.5, 0.522), (2.3, 0.685), (2.8, 0.756), (3.3, 0.811), (4, 0.871), (4.7, 0.927), (5.5, 0.974), (6.2, 1.004), (7, 1.045), (8, 1.07), (8.8, 1.119), (9.4, 1.121), (9.6, 1.141), (10, 1.214), (10.6, 1.207), (11.3, 0.951), (12, 0.876), (12.8, 0.843), (13.6, 0.849), (14.4, 0.851), (15.2, 0.817), (16, 0.744), (16.8, 0.664), (17.3, 0.625))
mid = Curve((0, -0), (0.12, 0.043), (0.3, 0.076), (0.8, 0.062), (1.5, 0.044), (2.3, 0.063), (2.8, 0.086), (3.3, 0.109), (4, 0.109), (4.7, 0.116), (5.5, 0.13), (6.2, 0.156), (7, 0.19), (8, 0.15), (8.8, 0.124), (9.4, 0.111), (9.6, 0.109), (10, 0.105), (10.6, 0.096), (11.3, 0.087), (12, 0.072), (12.8, 0.056), (13.6, 0.044), (14.4, 0.033), (15.2, 0.018), (16, -0), (16.8, -0.017), (17.3, -0.027))
high = Curve((0, 0.006), (0.12, 0.024), (0.3, 0.044), (0.8, 0.199), (1.5, 0.393), (2.3, 0.572), (2.8, 0.753), (3.3, 0.914), (4, 1.06), (4.7, 1.1), (5.5, 1.064), (6.2, 0.901), (7, 0.811), (8, 0.751), (8.8, 0.684), (9.4, 0.628), (9.6, 0.601), (10, 0.539), (10.6, 0.39), (11.3, 0.296), (12, 0.221), (12.8, 0.182), (13.6, 0.168), (14.4, 0.183), (15.2, 0.174), (16, 0.177), (16.8, 0.255), (17.3, 0.251))
low = Curve((0, 0.006), (0.12, 0.095), (0.3, 0.191), (0.8, 0.323), (1.5, 0.425), (2.3, 0.52), (2.8, 0.557), (3.3, 0.576), (4, 0.59), (4.7, 0.568), (5.5, 0.577), (6.2, 0.599), (7, 0.632), (8, 0.593), (8.8, 0.583), (9.4, 0.569), (9.6, 0.566), (10, 0.566), (10.6, 0.561), (11.3, 0.547), (12, 0.539), (12.8, 0.537), (13.6, 0.529), (14.4, 0.52), (15.2, 0.501), (16, 0.479), (16.8, 0.462), (17.3, 0.452))
flat = Curve((0, 0), (0.12, 0), (0.3, 0.04), (0.8, 0.149), (1.5, 0.296), (2.3, 0.389), (2.8, 0.352), (3.3, 0.332), (4, 0.351), (4.7, 0.397), (5.5, 0.454), (6.2, 0.556), (7, 0.638), (8, 0.797), (8.8, 0.909), (9.4, 0.941), (9.6, 0.937), (10, 0.931), (10.6, 0.935), (11.3, 0.932), (12, 0.858), (12.8, 0.805), (13.6, 0.781), (14.4, 0.767), (15.2, 0.736), (16, 0.672), (16.8, 0.552), (17.3, 0.506))
keel = Curve((0, 0), (0.12, 0.113), (0.3, 0.137), (0.8, 0.204), (1.5, 0.314), (2.3, 0.444), (2.8, 0.511), (3.3, 0.575), (4, 0.626), (4.7, 0.686), (5.5, 0.689), (6.2, 0.693), (7, 0.681), (8, 0.648), (8.8, 0.837), (9.4, 0.805), (9.6, 0.757), (10, 0.663), (10.6, 0.56), (11.3, 0.472), (12, 0.467), (12.8, 0.564), (13.6, 0.63), (14.4, 0.67), (15.2, 0.683), (16, 0.701), (16.8, 0.67), (17.3, 0.65))
round_t = Curve((0.12, 0.362), (0.3, 0.418), (0.8, 0.55), (1.5, 0.646), (2.3, 0.724), (2.8, 0.8), (3.3, 0.785), (4, 0.699), (4.7, 0.617), (5.5, 0.553), (6.2, 0.549), (7, 0.541), (8, 0.571), (8.8, 0.62), (9.4, 0.655), (9.6, 0.661), (10, 0.666), (10.6, 0.655), (11.3, 0.616), (12, 0.615), (12.8, 0.618), (13.6, 0.616), (14.4, 0.605), (15.2, 0.574), (16, 0.511), (16.8, 0.411), (17.3, 0.341))
round_b = Curve((0.12, 0.7), (0.3, 0.7), (0.8, 0.7), (1.5, 0.691), (2.3, 0.612), (2.8, 0.584), (3.3, 0.569), (4, 0.561), (4.7, 0.437), (5.5, 0.328), (6.2, 0.253), (7, 0.176), (8, 0.105), (8.8, 0.074), (9.4, 0.082), (9.6, 0.092), (10, 0.102), (10.6, 0.103), (11.3, 0.108), (12, 0.112), (12.8, 0.112), (13.6, 0.109), (14.4, 0.098), (15.2, 0.087), (16, 0.076), (16.8, 0.066), (17.3, 0.057))
# canopy: top, half width and the height of its widest line
canopy_top = Curve((2.8, 0.68), (3.3, 1.025), (4, 1.363), (4.7, 1.419), (5.5, 1.282), (6.2, 1.121), (7, 0.977), (8, 0.77), (8.8, 0.668), (9.4, 0.667), (9.6, 0.665))
canopy_w = Curve((2.8, 0.233), (3.3, 0.451), (4, 0.51), (4.7, 0.545), (5.5, 0.56), (6.2, 0.582), (7, 0.546), (8, 0.476), (8.8, 0.423), (9.4, 0.375), (9.6, 0.351))
canopy_z = Curve((2.8, 0.5), (3.3, 0.492), (4, 0.513), (4.7, 0.584), (5.5, 0.663), (6.2, 0.722), (7, 0.664), (8, 0.56), (8.8, 0.494), (9.4, 0.482), (9.6, 0.486))
# wing root: how high it swells towards the body, how full it is, height of its upper edge above and of its underside from the wing plane, fillet
swell = Curve((6.2, 0.05), (7, 0.268), (8, 0.406), (8.8, 0.445), (9.4, 0.476), (9.6, 0.472), (10, 0.411), (10.6, 0.383), (11.3, 0.337), (12, 0.307), (12.8, 0.321), (13.6, 0.342), (14.4, 0.339), (15.2, 0.326), (16, 0.285), (16.8, 0.129), (17.3, 0.059))
full = Curve((6.2, 1.021), (7, 0.94), (8, 0.778), (8.8, 0.581), (9.4, 0.559), (9.6, 0.599), (10, 0.617), (10.6, 0.759), (11.3, 0.81), (12, 0.759), (12.8, 0.725), (13.6, 0.679), (14.4, 0.528), (15.2, 0.5), (16, 0.5), (16.8, 0.583), (17.3, 0.667))
rim = Curve((6.2, 0.047), (7, 0.013), (8, 0.01), (8.8, 0.015), (9.4, 0.018), (9.6, 0.033), (10, 0.101), (10.6, 0.16), (11.3, 0.172), (12, 0.161), (12.8, 0.128), (13.6, 0.098), (14.4, 0.092), (15.2, 0.09), (16, 0.08), (16.8, 0.041), (17.3, 0.01))
under = Curve((6.2, 0.02), (7, 0.02), (8, -0.03), (8.8, -0.064), (9.4, -0.092), (9.6, -0.104), (10, -0.116), (10.6, -0.144), (11.3, -0.247), (12, -0.3), (12.8, -0.296), (13.6, -0.185), (14.4, -0.179), (15.2, -0.188), (16, -0.194), (16.8, -0.197), (17.3, -0.175))
fillet = Curve((6.2, 0.03), (7, 0.093), (8, 0.23), (8.8, 0.285), (9.4, 0.332), (9.6, 0.343), (10, 0.364), (10.6, 0.368), (11.3, 0.343), (12, 0.278), (12.8, 0.239), (13.6, 0.228), (14.4, 0.237), (15.2, 0.247), (16, 0.263), (16.8, 0.292), (17.3, 0.307))
# engine box: centre line, half widths inboard and outboard, top and bottom, how much each side leans, roundness above and below, fillet
nac_y = Curve((9.6, 1.228), (10, 1.224), (10.6, 1.207), (11.3, 1.179), (12, 1.155), (12.8, 1.197), (13.6, 1.255), (14.4, 1.287), (15.2, 1.322), (16, 1.369), (16.8, 1.417), (17.3, 1.442))
nac_in = Curve((9.6, 0.538), (10, 0.549), (10.6, 0.547), (11.3, 0.537), (12, 0.524), (12.8, 0.581), (13.6, 0.643), (14.4, 0.679), (15.2, 0.7), (16, 0.713), (16.8, 0.682), (17.3, 0.645))
nac_out = Curve((9.6, 0.85), (10, 0.839), (10.6, 0.829), (11.3, 0.83), (12, 0.794), (12.8, 0.743), (13.6, 0.735), (14.4, 0.748), (15.2, 0.748), (16, 0.728), (16.8, 0.678), (17.3, 0.641))
nac_top = Curve((9.6, 0.237), (10, 0.252), (10.6, 0.29), (11.3, 0.395), (12, 0.485), (12.8, 0.567), (13.6, 0.589), (14.4, 0.605), (15.2, 0.599), (16, 0.586), (16.8, 0.567), (17.3, 0.554))
nac_bot = Curve((9.6, -0.894), (10, -0.938), (10.6, -0.931), (11.3, -0.904), (12, -0.894), (12.8, -0.878), (13.6, -0.835), (14.4, -0.824), (15.2, -0.813), (16, -0.796), (16.8, -0.757), (17.3, -0.732))
lean_in = Curve((9.6, -0.011), (10, 0.059), (10.6, 0.112), (11.3, 0.123), (12, 0.132), (12.8, 0.114), (13.6, 0.068), (14.4, 0.05), (15.2, 0.06), (16, 0.055), (16.8, 0.021), (17.3, 0.004))
lean_out = Curve((9.6, 0.364), (10, 0.338), (10.6, 0.317), (11.3, 0.197), (12, 0.02), (12.8, -0.02), (13.6, -0.004), (14.4, -0.02), (15.2, -0.02), (16, -0.02), (16.8, -0.008), (17.3, 0))
nac_nu = Curve((9.6, 2.807), (10, 2.544), (10.6, 2.302), (11.3, 2.089), (12, 2), (12.8, 2), (13.6, 2.02), (14.4, 2), (15.2, 2), (16, 2), (16.8, 2), (17.3, 2.007))
nac_nl = Curve((9.6, 7.504), (10, 7.08), (10.6, 6.118), (11.3, 4.296), (12, 3.125), (12.8, 2.483), (13.6, 2.275), (14.4, 2.209), (15.2, 2.23), (16, 2.24), (16.8, 2.054), (17.3, 2.007))
nac_k = Curve((9.6, 0.05), (10, 0.093), (10.6, 0.189), (11.3, 0.295), (12, 0.305), (12.8, 0.192), (13.6, 0.145), (14.4, 0.092), (15.2, 0.084), (16, 0.096), (16.8, 0.097), (17.3, 0.05))
DX, DZ = -.85, -.41                                     # the canopy and cockpit sit here compared with the Su-27's
YR = 3.0                                                # wing root
XH, LIP, BLEND, END = 8.05, 8.42, 9.60, 17.4            # vortex control hinge, intake lip, where the nacelles join the body, engine face
XW = 9.92                                               # where the wing leaves the fixed root extension
YN, ZE = 1.46, -.075                                    # engine centre lines
ROOF = -.115                                            # upper edge of the intake mouth
LV0, LV1 = 1.055, 2.64                                  # movable vortex controls ahead of the intakes
SLIT = .08                                              # gap between the wing and the tailplane ahead of which it is cut away


def ZW(x):
    """Height of the wing plane at the root: it slopes down towards the tail."""
    return lin(x, [5, 5.9, 7.2, 8, 9, 10.5, 12, 13, 14, 15, 16, 17.4, 18, 19.2], [.10, .13, .06, .02, .0, .01, .0, -.02, -.06, -.095, -.115, -.132, -.148, -.19])


def FAIR(x):
    """Centre line of the quick-launch missile bays under the wing roots."""
    return lin(x, [8.3, 9.1, 9.7, 10.7, 11.5, 12.2, 13.2], [2.57, 2.66, 2.69, 2.75, 2.81, 2.84, 2.88])


def edge(x):
    """Outline of the blended body seen from above, behind the movable vortex controls."""
    return lin(x, [XH, 9.18, 9.9, XW + .02, 15.6, END], [2.65, 3.0, 3.2, YR, YR, 2.90]) if x >= XH else LV0 - .062


def rootline(x):
    """The same outline with the vortex controls."""
    return edge(x) if x >= XH else lin(x, [6.05, 7.73, XH], [LV0, 2.55, 2.65])


def stab_le(y):
    return 17.28 + 1.083 * (y - 4.6)


def stab_front(y):
    """Front of the tailplane: the leading edge, then the cut that lets it turn beside the tail boom."""
    return stab_le(y) if y > 3.0 else 17.55 + 1.9 * (3.0 - y)


def wing_le(y):
    return 10.22 + 1.125 * (y - 3.4)


def wing_te(y):
    return min(16.10 + .21 * (5.8 - y) - .46 * max(0, y - 6.65), stab_le(y) - SLIT)


def foil(t):
    t = min(1., max(0., t))
    return (t ** .56) * ((1 - t) ** 1.35) / .3155


def wing_t(x, y):
    le, te = wing_le(y), wing_te(y)
    return .007 + .0205 * (te - le) * foil((x - le) / (te - le)) if le < x < te else .007


def wing_z(x, y):
    """Middle of the wing: level with the root plane inboard, twisted and drooping slightly towards the tip."""
    le, te = wing_le(y), 16.10 + .21 * (5.8 - y)
    t = min(1, max(0, (x - le) / (te - le)))
    return lin(y, [3.2, 5.0, 7.27], [ZW(x), lin(t, [0, .25, .5, .75, 1], [-.035, -.012, 0, .004, -.018]), lin(t, [0, .25, .5, .75, 1], [-.078, -.067, -.055, -.046, -.040])])


def root_up(x, y):
    """Upper side of the wing root, and of the vortex controls ahead of it."""
    Y = rootline(x)
    s = np.clip((Y - y) / (Y - .75), 0, 1)
    return ZW(x) + rim(x) * np.clip((Y + .02 - y) / .16, 0, 1) ** .5 + swell(x) * s ** full(x)


def root_lo(x, y):
    return ZW(x) + (under(x) - ZW(x)) * np.clip((rootline(x) + .02 - y) / .16, 0, 1) ** .5


def chine(x):
    """Height of the body's outermost edge."""
    return lin(x, [5.9, 6.6], [mid(min(x, 5.9)), ZW(max(x, 6.6))])


def oval_d(dy, dz, w, h, n):
    q = ((dy / w) ** n + (dz / h) ** n) ** (1 / n)
    return np.hypot(dy, dz) * (1 - 1 / np.maximum(q, 1e-3))


def nacelle(x, y, z):
    zm, h, yc = (nac_top(x) + nac_bot(x)) / 2, (nac_top(x) - nac_bot(x)) / 2, nac_y(x)
    s = np.clip((z - zm) / h, -1, 1)
    w = np.where(y > yc, nac_out(x) * (1 + lean_out(x) * s), nac_in(x) * (1 + lean_in(x) * s))
    return oval_d(np.abs(y - yc), np.abs(z - zm), w, h, np.where(z > zm, nac_nu(x), nac_nl(x)))


def smax(a, b, k):
    return -join(-a, -b, k)


def box_body(x, y, z):
    """The chined body: sloped sides meeting at the edge, rounded into a flat top and bottom."""
    w, m, h, l, y = width(x), mid(x), high(x), low(x), np.abs(y)

    def half(up, to, k):                             # up: distance above (or below) the edge
        run, L = w - to, math.hypot(w - to, k)
        return (y - w) * k / L + up * run / L
    top_ = smax(half(z - m, min(flat(x), w * .98), h), z - m - h, max(.004, round_t(x) * h))
    bot_ = smax(half(m - z, min(keel(x), w * .98), l), m - z - l, max(.004, round_b(x) * l))
    return smax(np.where(z > m, top_, bot_), y - w, .004 + .02 * min(1, x / 2.4))


def field(x):
    def f(y, z):
        d = box_body(x, y, z)
        if x > 6.05:
            d = join(d, np.maximum(np.maximum(z - root_up(x, y), root_lo(x, y) - z), y - edge(x) - .05), fillet(x))
        if 2.67 < x < 10.0:
            c = canopy_z(x)
            d = join(d, np.where(z > c, oval_d(np.abs(y), np.abs(z - c), canopy_w(x), max(canopy_top(x) - c, .02), 2.05), oval_d(np.abs(y), np.abs(z - c), canopy_w(x), .35, 2.05)),
                     lin(x, [2.65, 3.35, 5.45, 6.55, 8.55, 10.05], [.08, .035, .04, .22, .4, .05]))
        if x >= BLEND:
            d = join(d, nacelle(x, y, z), nac_k(x))
        return d
    return f


# Fins: s runs up the canted fin from its foot. The part above FS turns as one piece.
CANT = math.radians(25.2)
SC, CC = math.sin(CANT), math.cos(CANT)
FY, FZ, FS, FT = 2.52, .23, .42, 2.218
fin_le = lambda s: 14.523 + .928 * s
fin_te = lambda s: 17.854 - .284 * s
fin_t = lambda x, s: .006 + lin(s, [0, .42, .43, FT], [.085, .072, .066, .030]) * foil((x - fin_le(s)) / (fin_te(s) - fin_le(s)))
up_fin = lambda z: (z - FZ) / CC                        # height on the paint sheet -> distance up the fin
FIN_AXIS = 16.45

stab_te = lambda y: lin(y, [2.40, 2.54, 4.89, 5.18], [18.74, 19.17, 18.78, 17.90])
stab_z = lambda x, y, sd: ZW(x) + sd * (.004 + lin(y, [2.52, 5.18], [.040, .014]) * foil((x - stab_le(y)) / (stab_te(y) - stab_le(y))))

STAB_AXIS = 17.1
lev_le = lambda y: lin(y, [LV0, 2.55, 2.65], [6.05, 7.73, XH])
TIP, MIDY = 6.55, 4.90
Y0, Y1 = 3.86, 3.22                                     # inner ends of the flaperon and of the leading edge flap
hle = lambda y: wing_le(y) + lin(y, [3.1, TIP], [.74, .50])            # leading edge flap hinge
hte = lambda y: 16.10 + .21 * (5.8 - y) - lin(y, [3.8, TIP], [1.25, .66])           # flaperon and aileron hinge
_sh = lambda q: [(x + DX, z + DZ) for x, z in q]
SCREEN = _sh([(3.80, 1.160), (3.66, 1.25), (3.9, 2.2), (4.50, 2.2), (4.70, 1.235), (4.4, 1.215), (4.1, 1.185)])
GLASS = _sh([(4.80, 1.24), (4.60, 2.2), (6.35, 2.2), (6.62, 1.36), (6.2, 1.31), (5.6, 1.27)])
FRAME = _sh([(3.68, 1.120), (3.50, 1.2), (3.7, 2.4), (6.6, 2.4), (6.80, 1.345), (6.65, 1.30), (6.2, 1.255), (5.6, 1.215), (4.8, 1.185), (4.4, 1.165), (4.0, 1.140)])
NOSE_DOOR = [(3.92, -.02), (3.92, .22), (4.02, .30), (6.12, .30), (6.22, .22), (6.22, -.02)]
BAYS = {'Front': (7.72, 12.02), 'Rear': (12.32, 16.62)}
BAY_Y = .45
MAIN_LO, MAIN_HI = (10.30, 1.36, -1.3), (12.64, 2.02, -.33)
EYE = (5.02 + DX, 0, 1.56 + DZ)


def main():
    import parts as P
    from parts import (Decals, Mesh, RIG, Wound, add_skin, blob, box, build, burner, crew, flip, foil_panel, folding_brace, grid, hinge_open, lathe,
                       left_right, loft, ls, merged, missile, node, orient, pair, petals, seg, side_mesh, swing, track_leg, tube, wheel)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    node('Su57'); node('Airframe', 'Su57'); node('gear', 'Airframe')

    # ---------------------------------------------------------------- hull skins
    TOP, LOW = 28, 40
    ZB = (-1.3, 1.85)
    e = 1e-4
    stations = [([max(x, .004) for x in [0, .03, .07, .13, .22, .35, .5] + seg((.5, 3.0, 15), (3.0, 6.4, 30), (6.4, XH - e, 7))[1:]], chine),
                (seg((XH, 9.0, 6), (9.0, BLEND, 4)), ZW), (seg((BLEND + e, 10.4, 12), (10.4, 13.8, 26), (13.8, END, 30)), ZW)]
    front, waist, rear = (sections(xs, field, 3.4, *ZB, TOP, LOW, mk) for xs, mk in stations)
    every = front + waist + rear

    def mode(c):
        x, y, z = c
        if x < XH:
            if z > mid(x):
                lim = .62 if x < 2.9 else 9
                return 'top' if z > mid(x) + high(x) * lim and y < width(x) * .75 else 'side'
            return 'bot' if y < width(x) * .60 else 'side'
        if x < BLEND:
            return 'top' if z > ZW(x) else ('bot' if y < width(x) * .60 or y > width(x) * .97 else 'side')
        if z > ZW(x) - .02 and not (x > 15 and y > edge(x) - .02):
            return 'top'
        yc = nac_y(x)
        return 'side' if (y > yc + nac_out(x) * .80 or y < yc - nac_in(x) * .80) and abs(y - yc) < 1.0 and nac_bot(x) + .12 < z < -.24 else 'bot'
    skin = Wound()
    for rows in (front, waist, rear):
        skin.sheet(rows, mode)

    hull = Mesh()
    screen, glass = skin.cut(SCREEN, 'xz'), skin.cut(GLASS, 'xz')
    frame = skin.cut(FRAME, 'xz')
    under = lambda c, n: n.z < -.05 and c.z < .1
    nose_bay = skin.cut(NOSE_DOOR, 'xy', under)
    bays = {k: merged(skin.cut([(a, -.02), (a, BAY_Y), (b, BAY_Y), (b, -.02)], 'xy', under)) for k, (a, b) in BAYS.items()}
    main_bay = skin.cut_box(MAIN_LO, MAIN_HI)
    hull.extend(skin.rest())
    hull.extend(nose_bay.cavity(lambda p: (p[0], p[1] * .97, .19), 'Bay'))
    for q in bays.values():
        hull.extend(q.cavity(lambda p: (p[0], p[1], .17), 'Bay'))
    r = Mesh()                                       # main gear bay: a box inside the nacelle behind the opening
    x0, x1, y0, y1, z0, z1 = MAIN_LO[0], MAIN_HI[0], MAIN_LO[1] - .04, 2.10, -.86, .24
    for x, d in ((x0, 1), (x1, -1)):                  # end walls stop at the skin, whose lower corner is rounded
        rim = sorted({(round(p[1], 4), round(p[2], 4)) for p in main_bay.v if abs(p[0] - x) < 1e-3}, key=lambda p: math.atan2(p[1] + .55, p[0] - YN + .1))
        q = [(x, y0, rim[0][1] + .012)] + [(x, a, b) for a, b in rim] + [(x, y1, z1), (x, y0, z1)]
        r.add(q, orient(q, [tuple(range(len(q)))], lambda c: np.array([d, 0, 0], float)), 'Bay')
    for q, d in (([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], (0, 1, 0)), ([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], (0, 0, -1))):
        r.add(q, orient(q, [(0, 1, 2, 3)], lambda c: np.array(d, float)), 'Bay')
    hull.extend(r)
    det = Mesh()
    for x in ls(x0 + .2, x1 - .2, 9):
        box(det, (x, 1.76, z1 - .015), (.045, .62, .03), 'Bay'); box(det, (x, y0 + .004, -.33), (.045, .008, .9), 'Bay')
    for z in (-.18, -.30):
        tube(det, [(11.67, y0 + .04, z), (12.57, y0 + .04, z)], [.013, .013], 'Chrome', 6)
    for x in ls(4.2, 6.05, 8):
        box(det, (x, .14, .175), (.035, .28, .025), 'Bay')
    for a, b in BAYS.values():                       # frames, pipes and launch rails in the weapon bays
        for x in ls(a + .25, b - .25, 9):
            box(det, (x, .22, .155), (.05, .44, .03), 'Bay'); b_ = mid(x) - low(x) + .07; box(det, (x, BAY_Y - .012, (.14 + b_) / 2), (.05, .022, .14 - b_), 'Bay')
        for z in (.10, .04):
            tube(det, [(a + .05, BAY_Y - .035, z), (b - .05, BAY_Y - .035, z)], [.012, .012], 'Chrome', 6)
        box(det, ((a + b) / 2, .225, .11), (2.6, .075, .11), 'MetalDark', .012)
        for x in ((a + b) / 2 - .8, (a + b) / 2 + .8):
            box(det, (x, .225, .05), (.22, .13, .04), 'Metal', .01)
    hull.extend(det)

    # step from the fuselage side to the fixed root extension, behind the vortex controls
    ys = ls(LV0 - .02, max(p[1] for p in waist[0]) - .001, 24)
    v, f = grid([[(XH, y, edge_z(waist[0], y, up)) for y in ys] for up in (True, False)])
    hull.add(v, orient(v, f, lambda c: np.array([-1, 0, 0])), 'SkinEdge')

    # intakes: tapered box with a raked lip, ramp and duct
    def loop(t, grow=0., n=56, xa=None):
        """Outline of the intake box, from the raked mouth (t = 0) to the station where it joins the hull (t = 1). The mouth's lower edge and outer side are further aft."""
        X = BLEND + .02
        zt, zb = nac_top(X), nac_bot(X) + .09 * (1 - t) ** 1.6
        zm, h, r_ = (zt + zb) / 2, (zt - zb) / 2 , []
        nl, cut = nac_nl(X), ROOF + grow

        def at(a):                                   # a runs from the outer side round the bottom to the inner side
            c, q = math.cos(a), -abs(math.sin(a)) ** (2 / nl)
            u = math.copysign(abs(c) ** (2 / nl), c)
            z = zm + (h + grow) * q
            k = (nac_out(X) + grow) * (1 + lean_out(X) * q) if u > 0 else (nac_in(X) + grow) * (1 + lean_in(X) * q)
            return nac_y(X) + k * u, z
        ring = [at(math.pi * (i + .5) / n) for i in range(n)]
        up = [(nac_y(X) + (nac_out(X) + grow) * lin(z, [zm, ROOF], [1, 1.12]), z) for z in ls(zm + .02, cut, 5)]      # the outer side leans on up to the roof
        ring = up[::-1] + ring + [(ring[-1][0], z) for z in ls(zm + .02, cut, 5)]
        ya, yb = ring[0][0], ring[-1][0]
        ring += [(yb + (ya - yb) * i / 8, cut) for i in range(1, 8)]
        for y, z in ring:
            f_ = min(1, max(0, (y - yb) / (ya - yb)))
            x = LIP + 1.45 * (ROOF - min(z, ROOF)) * f_ + 1.9 * max(0, -.42 - z) * (1 - f_)
            r_.append((x + (X - x) * t if xa is None else x + xa, y, z))
        return r_
    outer = [loop(0, -.026), loop(.012, -.009), loop(.05, 0), loop(.3), loop(.65), loop(1)]
    axis = lambda c: np.array([0, c[1] - YN, c[2] + .55])
    v, f = grid(outer, close=True)
    add_skin(hull, v, orient(v, f, axis), lambda c: 'side' if (c[1] > 1.86 or c[1] < .74) and -.82 < c[2] < -.24 else 'bot')
    inner = [loop(0, -.026), loop(0, -.055, xa=.02), loop(0, -.075, xa=.12), loop(.8, -.085)]
    inner += [[(x, 1.40 + (y - 1.40) * .92, z * .92 - .03) for _, y, z in loop(1, -.07)] for x in (9.75, 10.25)]
    v, f = grid(inner, close=True)
    hull.add(v, orient(v, f, lambda c: -axis(c)), 'Duct')
    e_ = inner[-1]
    hull.add(e_, orient(e_, [tuple(range(len(e_)))], lambda c: np.array([-1, 0, 0])), 'Hot')
    for k in range(6):                               # slanted blocker vanes that hide the engine face
        y = .90 + .98 * k / 5
        b_ = lin(y, [1.66, 2.0], [-.80, -.40])
        box(hull, (10.0, y, (b_ - .15) / 2), (.40, .014, -.15 - b_), 'MetalDark')
    ramp = [[(x, y, z) for y in ls(.90, 1.90, 3)] for x, z in ((8.95, -.18), (9.2, -.27), (9.4, -.33), (9.7, -.25))]
    v, f = grid(ramp); hull.add(v, orient(v, f, lambda c: np.array([0, 0, -1])), 'Metal')
    v, f = grid(step_wall(waist[-1], field(BLEND + e), .3, 2.3, lambda y: ROOF - .05, 28))      # wall behind the gap above the intake
    hull.add(v, orient(v, f, lambda c: np.array([-1, 0, 0])), 'SkinEdge')

    # tail booms, which carry the fins and tailplanes, and the flat tail between the engines
    boom, loops = Mesh(), []
    for t in ls(0, 1, 10):
        x = END - .02 + 1.0 * t
        h, z = .046 - .020 * t, ZW(x)
        ya, yb = 2.10 + .26 * t ** 1.5, min(2.90, 3.0 - (x - 17.55) / 1.9 - .025)
        loops.append([(x, ya, z + h * .6), (x, ya + .04, z + h), (x, yb - .06, z + h), (x, yb, z + h * .4), (x, yb, z - h * .4), (x, yb - .06, z - h), (x, ya + .04, z - h), (x, ya, z - h * .6)])
    loft(boom, loops, 'Skin', uv='top')
    boom.uv = ['bot' if np.mean([boom.v[i][2] for i in q]) < ZW(boom.v[q[0]][0]) else 'top' for q in boom.f]
    hull.extend(boom)
    v, f = grid([[tuple(p) for p in rear[-1]], [(END - .25, p[1] if p[1] < .72 or p[1] > 2.2 else YN + (p[1] - YN) * .8, p[2] * .85) for p in rear[-1]]])
    hull.add(v, orient(v, f, lambda c: np.array([1, 0, 0])), 'Hot')
    whole = pair(hull)
    sting = Mesh()
    # flat top and bottom, bevelled upper corners, sharp edge along each side: top, half width of the top, of the edge and of the bottom, bottom
    tail = [Curve(*zip((16.95, 17.4, 18.0, 18.6, 19.2, 19.7, 19.95, 20.11), q)) for q in (
        (.236, .222, .195, .158, .105, .038, -.012, -.066), (.47, .46, .41, .36, .25, .12, .04, .004), (.69, .68, .65, .59, .45, .26, .10, .010), (.64, .64, .62, .55, .42, .20, .08, .008), (-.48, -.48, -.475, -.45, -.36, -.22, -.13, -.078))]
    ring = lambda x, t_, yt, ym, yb, b_: [(x, y, z) for y, z in ((0, t_), (yt * .9, t_), (yt + .02, t_ - .012), (ym - .02, (t_ + b_) / 2 + .075 * (t_ - b_)), (ym, (t_ + b_) / 2), (yb + .01, b_ + .1 * (t_ - b_)), (yb - .04 * yb / .6, b_), (0, b_))]
    ring_ = lambda *q: ring(*q) + [(x, -y, z) for x, y, z in ring(*q)[-2:0:-1]]
    loft(sting, [ring_(x, *(c(x) for c in tail)) for x in ls(16.95, 17.4, 3) + ls(17.55, 19.2, 10) + [19.35, 19.5, 19.65, 19.8, 19.95, 20.04, 20.11]], 'Skin', (False, True), uv='top')
    sting.uv = [None if q is None else ('bot' if np.mean([sting.v[i][2] for i in f_]) < -.2 else 'top') for q, f_ in zip(sting.uv, sting.f)]
    for y in (-.2, 0, .2):                           # flare and chaff launchers
        for x in (18.35, 18.6):
            box(sting, (x, y, .128 - .075 * (x - 18.35)), (.19, .13, .10), 'MetalDark', .008)
    whole.extend(sting)
    build('Hull', whole, 'Airframe', 40)

    # ---------------------------------------------------------------- doors
    def height(pan, x, y):
        return min(pan.v, key=lambda p: math.dist(p[:2], (x, y)))[2]
    for sd in (1, -1):
        T, s = left_right(sd)
        ya, yb = (max(p[1] for p in main_bay.v if abs(p[0] - x) < .15 and p[2] > MAIN_HI[2] - .08) for x in (x0, x1))
        hinge_open(f'GearDoor_Main_{T}', flip((x0, ya + .006, MAIN_HI[2] - .005), s), (x1 - x0, yb - ya, 0), side_mesh(main_bay.slab(.025, 'Bay'), s), 'gear', 84, (0, s, .3))
        za, zb = height(nose_bay, 4.02, .30), height(nose_bay, 6.12, .30)
        hinge_open(f'GearDoor_Nose_{T}', flip((4.02, .302, za), s), (2.10, 0, zb - za), side_mesh(nose_bay.slab(.020, 'Bay'), s), 'gear', 92, (0, s, -.5))
        for k, (a, b) in BAYS.items():
            za, zb = height(bays[k], a, BAY_Y), height(bays[k], b, BAY_Y)
            hinge_open(f'WeaponDoor_{k}_{T}', flip((a, BAY_Y, za), s), (b - a, 0, zb - za), side_mesh(bays[k].slab(.025, 'Bay'), s), 'Airframe', 94, (0, s, -.5))

    # ---------------------------------------------------------------- wings and tail
    tb = ('top', 'bot')
    G = .007
    WP = lambda y, x, sd: (x, y, wing_z(x, y) + sd * (wing_t(x, y) + .001))
    wing = Mesh()
    wing.extend(foil_panel(WP, [YR - .02, Y1 - G], wing_le, wing_te, 24, tb, le=True, ends=(False, True)))
    wing.extend(foil_panel(WP, ls(Y1 - G, Y0 - G, 5), lambda y: hle(y) + G, wing_te, 18, tb, ends=(False, True)))
    wing.extend(foil_panel(WP, ls(Y0 - G, TIP, 18), lambda y: hle(y) + G, lambda y: hte(y) - G, 14, tb, ends=(False, True)))
    wing.extend(foil_panel(WP, ls(TIP + G, 7.265, 8), wing_le, wing_te, 14, tb, le=True))
    box(wing, (15.0, 7.25, wing_z(15, 7.25) + .004), (.22, .07, .05), 'NavL', .010)
    # quick-launch missile bays: long fairings with a triangular section under each wing root
    fair = []                                            # station, lowest point, how far it reaches inboard and outboard of the centre line
    for x, b_, a, c_ in ((8.3, -.11, .02, .03), (8.45, -.17, .06, .10), (8.7, -.24, .11, .17), (9.1, -.285, .14, .22), (9.9, -.305, .15, .29), (10.7, -.33, .17, .31), (11.5, -.345, .19, .29), (11.9, -.34, .20, .25), (12.3, -.31, .18, .21), (12.7, -.27, .14, .14), (13.0, -.23, .08, .08), (13.3, -.18, .03, .03)):
        c, h = FAIR(x), min(0, ZW(x) - .02)
        fair.append([(x, c - a, h), (x, c + c_, h), (x, c + c_, min(h - .01, -.09)), (x, c + .12 * c_ / .29, b_ + (h - b_) * .16), (x, c + .03, b_), (x, c - .03, b_), (x, c - .5 * a, b_ + (h - b_) * .22), (x, c - a, min(h - .01, -.10))])
    loft(wing, fair, 'Skin', uv='bot')
    for y in (4.15, 5.35):                               # slim fairings over the flap drives, ending at the hinge
        x1 = hte(y) - .03
        loft(wing, [[(x1 - 1.05 + 1.05 * t, y + .085 * k * math.cos(a), wing_z(x1 - 1.05 + 1.05 * t, y) - wing_t(x1 - 1.05 + 1.05 * t, y) * .7 - .10 * k * max(0, -math.sin(a)) + .01 * max(0, math.sin(a))) for a in ls(0, 2 * math.pi, 13)[:-1]]
                    for t, k in ((0, .08), (.25, .55), (.55, .9), (1, 1))], 'Skin', uv='bot')

    FP = lambda q, x, sd: (x, FY + q * SC + sd * fin_t(x, q) * CC, FZ + q * CC - sd * fin_t(x, q) * SC)
    fu = ('fin', 'finR')
    fin = foil_panel(FP, [-.22, -.05, .1, .25, FS - G], fin_le, fin_te, 24, fu, le=True)
    fly = foil_panel(FP, ls(FS + G, FT, 16), fin_le, fin_te, 26, fu, le=True)
    foot = lambda q, x: (x, FY + q * SC, FZ + q * CC)
    # wedge under each fin, with a slanted scoop at its front end
    def wedge(x, za, yi, yo, g=1.):
        zb = ZW(x) + .01
        h, m_ = za - zb, 2.57
        return [(x, m_ + (y - m_) * g, z if z > zb + .001 else z) for y, z in ((yi, zb), (yi + (2.47 - yi) * .45, zb + .5 * h), (2.51, zb + .93 * h * g), (2.57, zb + h * g), (2.62, zb + .92 * h * g), (2.62 + (yo - 2.62) * .55, zb + .5 * h), (yo, zb))]
    loft(fin, [wedge(*q) for q in ((14.35, .27, 2.42, 2.82), (14.6, .36, 2.38, 2.85), (14.9, .405, 2.36, 2.86), (15.4, .425, 2.34, 2.86), (16.2, .42, 2.35, 2.85), (17.0, .385, 2.38, 2.82), (17.6, .26, 2.46, 2.69), (18.0, .17, 2.50, 2.64), (18.42, .02, 2.53, 2.60))], 'Skin', (False, True), uv='fin')
    loft(fin, [wedge(14.35, .27, 2.42, 2.82, .99), wedge(14.37, .26, 2.42, 2.82, .84), wedge(14.65, .24, 2.42, 2.82, .7)], 'Hot', (False, True), inward=True)
    SP = lambda y, x, sd: (x, y, stab_z(x, y, sd))
    stab = foil_panel(SP, [2.40, 2.54, 2.76, 2.999, 3.001] + ls(3.2, 4.80, 9) + [4.89, 4.99, 5.09, 5.18], stab_front, stab_te, 22, tb, le=True)
    ys_ = ls(1.0, LV1, 60)
    hz = {sd: [edge_z(waist[0], y, sd > 0) for y in ys_] for sd in (1, -1)}      # the control's rear edge follows the body behind it

    def LP(y, x, sd):
        t = min(1, max(0, (x - lev_le(y)) / max(XH - lev_le(y), .01)))
        own = root_up if sd > 0 else root_lo
        return (x, y, float(own(x, y) + (lin(y, ys_, hz[sd]) - own(XH, y)) * t))
    lev = foil_panel(LP, ls(LV0, 2.55, 12) + [2.60, LV1], lev_le, lambda y: XH - .012, 16, tb, le=True)

    eng = Mesh()
    # The nozzle turns in a ball joint: its front end is part of a ball around the pivot, inside a fixed collar, so no gap opens at any angle.
    PIVOT, BALL = END + .10, .630
    lathe(eng, (END - .1, YN, ZE), (1, 0, 0), [(0, .640), (.10, .642), (.17, .650), (.20, .650), (.205, .642), (.10, .640)], 'NozzleOuter', 48)
    burner(eng, PIVOT, YN, ZE, .46, 1.8)
    spin = [2 * math.pi * k / 48 for k in range(48)]
    tube_of = lambda rows: grid([[(PIVOT + d, YN + r * math.cos(a), ZE + r * math.sin(a)) for a in spin] for d, r in rows], close=True)
    v, f = tube_of([(-.48, .46), (-.48, .638), (.10, .638)])         # lining behind the ball, seen through the slit beside the pipe
    eng.add(v, orient(v, f, lambda c: np.array([1.2 if c[0] < PIVOT - .47 else 0, YN - c[1], ZE - c[2]])), 'Hot')
    noz = petals(Mesh(), END + .28, YN, ZE, [(0, .602), (.26, .562), (.55, .510), (.85, .460), (1.07, .428)], [(-.04, .50), (.25, .40), (.42, .365), (1.07, .410)], 18)
    on_ball = lambda deg: (BALL * math.sin(math.radians(deg)), BALL * math.cos(math.radians(deg)))
    lathe(noz, (PIVOT, YN, ZE), (1, 0, 0), [on_ball(a) for a in ls(-23, 17.5, 10)], 'NozzleOuter', 48)
    v, f = tube_of([on_ball(-23), (.14, .50)])             # inside, from the ball to the first flap
    noz.add(v, orient(v, f, lambda c: -np.array([0, c[1] - YN, c[2] - ZE])), 'Hot')
    for sd in (1, -1):
        T, s = left_right(sd)
        w = Mesh().extend(side_mesh(wing, s))
        w.m = [('NavG' if s < 0 else 'NavR') if q == 'NavL' else q for q in w.m]
        build(f'Wing_{T}', w, 'Airframe', 40)
        build(f'Fin_{T}', side_mesh(fin, s), 'Airframe', 40)

        def control(name, a, b, mesh, lim, note, up=(0, 0, 1)):
            a, b = flip(a, s), flip(b, s)
            d = np.array(b, float) - np.array(a, float)
            if up == (0, 0, 1):
                d = d if d[1] < 0 else -d                  # + rotation = trailing edge down
            node(name + '_hinge', 'Airframe', a, tuple(d), up)
            build(name, side_mesh(mesh, s), name + '_hinge', 40)
            RIG[name] = dict(axis='local X', min_deg=-lim, max_deg=lim, positive=note)
        te, droop = 'trailing edge down', 'leading edge UP (use negative to droop)'
        strip = lambda a, b, n: foil_panel(WP, ls(a, b, n), lambda y: hte(y) + G, wing_te, 8, tb, bulge=True)
        control(f'Flaperon_{T}', (hte(Y0), Y0, wing_z(hte(Y0), Y0)), (hte(MIDY), MIDY, wing_z(hte(MIDY), MIDY)), strip(Y0 + G, MIDY - G, 9), 25, te)
        control(f'Aileron_{T}', (hte(MIDY), MIDY, wing_z(hte(MIDY), MIDY)), (hte(TIP), TIP, wing_z(hte(TIP), TIP)), strip(MIDY + G, TIP - G, 9), 25, te)
        control(f'LEFlap_{T}', (hle(Y1), Y1, wing_z(hle(Y1), Y1)), (hle(TIP), TIP, wing_z(hle(TIP), TIP)), foil_panel(WP, ls(Y1 + G, TIP - G, 16), wing_le, hle, 8, tb, le=True), 30, droop)
        control(f'Levcon_{T}', (XH, LV0, ZW(XH)), (XH, LV1, ZW(XH)), lev, 30, droop)
        control(f'Stabilator_{T}', (STAB_AXIS, 2.66, ZW(STAB_AXIS)), (STAB_AXIS, 5.0, ZW(STAB_AXIS)), stab, 25, te)
        control(f'Rudder_{T}', foot(FS, FIN_AXIS), foot(FT, FIN_AXIS), fly, 20, 'trailing edge right', up=(-1, 0, 0))
        m = Mesh(); tube(m, [(STAB_AXIS, 2.80, ZW(STAB_AXIS)), (STAB_AXIS, 3.04, ZW(STAB_AXIS))], [.026, .026], 'MetalDark', 12)
        build(f'StabShaft_{T}', side_mesh(m, s), 'Airframe')
        build(f'Engine_{T}', side_mesh(eng, s), 'Airframe', 40)
        control(f'Nozzle_{T}', (PIVOT, YN, ZE), (PIVOT, YN - 1, ZE), noz, 20, 'exhaust down')
        node(f'Exhaust_{T}', 'Airframe', flip((END + 1.35, YN, ZE), s))

    # ---------------------------------------------------------------- canopy and cockpit
    node('canopy', 'Airframe', (6.7 + DX, 0, 1.32 + DZ), (0, -1, 0))
    build('CanopyFrame', frame.slab(.03, 'CockpitDark', skip_center=True).both(), 'canopy')
    g = screen.outer('Glass', uv=False); g.extend(glass.outer('Glass', uv=False))
    build('CanopyGlass', g.both(), 'CanopyFrame', 180)
    RIG['CanopyFrame'] = dict(axis='local X', open_deg=35)
    ck = Mesh()
    low_edge = sorted(FRAME[5:] + [FRAME[1]])
    rows, fl = [], .62 + DZ
    for x in ls(3.85 + DX, 6.6 + DX, 16):
        z = lin(x, *zip(*low_edge))
        r_ = min(front, key=lambda q: abs(q[0][0] - x))
        y = min((abs(p[2] - z), p[1]) for p in r_[:TOP + 1])[1]
        rows.append([(x, y - .012, z), (x, y * .88, z - .10), (x, y * .78, fl), (x, 0, fl)])
    v, f = grid(rows)
    ck.add(v, orient(v, f, lambda c: np.array([0, -c[1], .5 if c[2] < fl + .04 else 0])), 'CockpitDark')
    for q, d in ((rows[0], 1), (rows[-1], -1)):
        pts = q + [(q[0][0], 0, q[0][2])]
        ck.add(pts, orient(pts, [tuple(range(5))], lambda c: np.array([d, 0, 0])), 'CockpitDark')
    ck = ck.both()
    cock, pilot = crew(EYE)
    ck.extend(cock)
    box(ck, (6.25 + DX, 0, 1.0 + DZ), (.62, .72, .42), 'CockpitDark', .05)
    for y in (-.17, .17):
        box(ck, (6.22 + DX, y, 1.24 + DZ), (.4, .2, .06), 'Cockpit', .015)
    build('Cockpit', ck, 'Airframe', 40)
    node('PilotEye', 'Airframe', EYE)
    build('Pilot', pilot, 'Airframe', 50)

    # ---------------------------------------------------------------- landing gear, all legs fold forward
    R = .47
    GP, AX = (12.428, 1.729, .044), (12.344, 2.279, -1.98 + R)
    ax, deg, stow = swing(GP, AX, (10.949, 1.662, -.258))
    foot_ = (AX[0], AX[1] - .21, AX[2])
    leg = lambda t, dx=0, dy=0: tuple(GP[i] + (foot_[i] - GP[i]) * t + (dx, dy, 0)[i] for i in range(3))
    mg = Mesh()
    tube(mg, [leg(0), leg(.25), leg(.6)], [.098, .090, .082], 'GearWhite', 14)
    tube(mg, [leg(.58), leg(.62)], [.094, .094], 'MetalDark', 16)
    tube(mg, [leg(.6), leg(.95)], [.056, .056], 'Chrome', 12)
    tube(mg, [leg(.9), leg(1.04)], [.082, .078], 'GearWhite', 12)
    tube(mg, [(foot_[0], foot_[1] - .05, foot_[2]), (AX[0], AX[1] - .02, AX[2])], [.06, .06], 'GearWhite', 12)
    lathe(mg, (AX[0], AX[1] - .145, AX[2]), (0, 1, 0), [(0, .06), (0, .20), (.05, .20), (.05, .06)], 'MetalDark', 20)
    tube(mg, [leg(.10, -.04, .08), leg(.5, -.07, .07), leg(.95, -.07, .04)], [.012] * 3, 'Rubber', 6)
    for q in (-.04, .04):
        tube(mg, [leg(.56, .09, q), leg(.76, .22, q), leg(.96, .07, q)], [.02, .017, .02], 'GearWhite', 8)
    mw = Mesh(); wheel(mw, AX, R, .25, .25, 10)
    r = .26
    NP, NA = (6.00, 0, -.07), (5.83, 0, -1.98 + r)
    ng = Mesh()
    tube(ng, [(NP[0], -.115, NP[2]), (NP[0], .115, NP[2])], [.045, .045], 'GearWhite', 12)
    at = lambda t, dy=0, dx=0: (NP[0] + (NA[0] - NP[0]) * t + dx, dy, NP[2] + (NA[2] - NP[2]) * t)
    tube(ng, [at(0), at(.3), at(.58)], [.070, .066, .060], 'GearWhite', 16)
    tube(ng, [at(.56), at(.60)], [.072, .072], 'MetalDark', 14)
    tube(ng, [at(.58), at(.86)], [.042, .042], 'Chrome', 12)
    tube(ng, [at(.84), at(1.03)], [.056, .052], 'GearWhite', 12)
    for sg_ in (1, -1):
        tube(ng, [at(.48, sg_ * .125, -.06), at(.48, sg_ * .125, -.11)], [.058, .066], 'MetalDark', 16, (True, False))
        lathe(ng, at(.48, sg_ * .125, -.112), (-1, 0, 0), [(-.018, .062), (.005, .040), (.010, 0)], 'LandingLight', 16)
        tube(ng, [at(.48, 0), at(.48, sg_ * .125, -.05)], [.02, .02], 'GearWhite', 8)
        tube(ng, [at(.60, sg_ * .02, .05), at(.75, sg_ * .02, .13), at(.90, sg_ * .02, .05)], [.015, .013, .015], 'GearWhite', 8)
    tube(ng, [at(1, -.13), at(1, .13)], [.034, .034], 'MetalDark', 10)
    arc = [[(NA[0] + (r + .030) * math.cos(a), y, NA[2] + (r + .030) * math.sin(a)) for y in (-.235, .235)] for a in ls(math.radians(-34), math.radians(58), 12)]
    v, f = grid(arc)                                      # mud guard behind the twin wheels
    ng.add(v, orient(v, f, lambda c: np.array([1, 0, .2])), 'GearWhite')
    ng.add([(p[0] - .010, p[1], p[2]) for p in v], orient(v, f, lambda c: np.array([-1, 0, -.2])), 'MetalDark')
    for sg_ in (1, -1):
        tube(ng, [at(1, sg_ * .055), (NA[0] + r + .025, sg_ * .055, NA[2] + .02)], [.012, .012], 'MetalDark', 6)
    nw = Mesh()
    for sg_ in (1, -1):
        wheel(nw, (NA[0], sg_ * .152, NA[2]), r, .155, .16, 8)
    for sd in (1, -1):
        T, s = left_right(sd)
        n = f'Gear_Main_{T}'
        hinge_open(n, flip(GP, s), flip(ax, s) if s > 0 else (-ax[0], ax[1], -ax[2]), side_mesh(mg, s), 'gear', deg, tuple(np.array(flip(stow, s)) - np.array(flip(AX, s))))
        track_leg(n)
        folding_brace(n, flip((11.686, 1.717, -.008), s), flip(leg(.30, -.05), s), (.56, s * .65, -.52), .032)
        node(f'Wheel_Main_{T}_axle', n, flip(AX, s), (0, -1, 0))
        build(f'Wheel_Main_{T}', side_mesh(mw, s), f'Wheel_Main_{T}_axle')
    hinge_open('Gear_Nose', NP, (0, -1, 0), ng, 'gear', 83, (-1, 0, .3))
    track_leg('Gear_Nose')
    folding_brace('Gear_Nose', (5.43, 0, -.24), at(.20), (-1, 0, 1), .024, (-.155, .155))
    node('Wheel_Nose_axle', 'Gear_Nose', NA, (0, -1, 0)); build('Wheel_Nose', nw, 'Wheel_Nose_axle')

    # ---------------------------------------------------------------- four radar missiles in the bays, shown when the doors are open
    long_ = missile(3.60, .10, .55, (1.35, .55, .40, .09, .10), (3.20, .10, .10, .17, .02), 'MissileBody', 'MissileNose', None)
    for k, (a, b) in BAYS.items():
        for sd in (1, -1):
            T, s = left_right(sd)
            p = ((a + b) / 2 - 1.8, .225 * s, -.075)
            node(f'Store_{k}_{T}_rail', 'Airframe', p)
            build(f'Store_{k}_{T}', long_.moved(lambda q: (q[0] + p[0], q[1] + p[1], q[2] + p[2])), f'Store_{k}_{T}_rail')

    # ---------------------------------------------------------------- fittings
    ft = Mesh()
    row_at = lambda x: min(every, key=lambda q: abs(q[0][0] - x))
    x = 2.34; z0 = edge_z(row_at(x), .24)                  # infrared search ball, to starboard ahead of the windscreen
    lathe(ft, (x, -.24, z0 - .10), (0, 0, 1), [(0, .14), (.075, .13), (.09, .11)], 'Skin2', 22)
    blob(ft, (x, -.24, z0 + .025), (.103, .103, .107), 'Visor', 20, 12)
    blob(ft, (x + .045, -.24, z0 + .02), (.103, .108, .111), 'Skin2', 20, 12)
    blob(ft, (x + .26, -.23, edge_z(row_at(x + .26), .23) + .01), (.30, .10, .10), 'Skin2', 20, 10)
    for x, up in ((6.35, 1), (3.35, -1)):                 # laser turrets against missiles, above and below
        z0 = edge_z(row_at(x), 0, up > 0)
        lathe(ft, (x, 0, z0 - up * .04), (0, 0, up), [(0, .15), (.07, .14), (.085, .115)], 'Skin2', 22)
        blob(ft, (x, 0, z0 + up * .045), (.105, .105, .095), 'Visor', 18, 10)
    for x, up in ((2.75, -1),):       # blade aerials
        z0 = edge_z(row_at(x), 0, up > 0) - up * .02
        pts = [(x + a, q, z0 + up * h) for q in (.009, -.009) for a, h in ((0, 0), (.12, .11), (.22, .11), (.26, 0))]
        ft.add(pts, orient(pts, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)], (x + .16, 0, z0 + up * .1)), 'Skin2')

    def flank(x, z, s, y0=.3):
        near = sorted(every, key=lambda q: abs(q[0][0] - x))[:2]
        ys, xs = [], []
        for q in near:
            q = [p for p in q if p[1] > y0]
            i = min(range(len(q)), key=lambda i: abs(q[i][2] - z) + (0 if x < XH or q[i][1] > YN + .3 else 9))
            j = max(0, min(len(q) - 2, i if (q[i][2] - z) * (q[min(i + 1, len(q) - 1)][2] - z) <= 0 else i - 1))
            a_, b_ = q[j], q[j + 1]
            t = 0 if abs(b_[2] - a_[2]) < 1e-6 else max(0, min(1, (z - a_[2]) / (b_[2] - a_[2])))
            ys.append(a_[1] + (b_[1] - a_[1]) * t); xs.append(a_[0])
        return (x, s * (ys[0] + (ys[1] - ys[0]) * (x - xs[0]) / (xs[1] - xs[0])), z)
    p = flank(5.55, .55, -1)                               # gun port above the right vortex control
    blob(ft, (p[0], p[1] + .02, p[2]), (.42, .055, .075), 'MetalDark', 14, 8)
    tube(ft, [(5.18, p[1] - .02, p[2]), (5.00, p[1] - .015, p[2])], [.030, .030], 'Hot', 10)
    blob(ft, (20.10, 0, -.07), (.03, .03, .03), 'NavR', 8, 5)
    for s in (1, -1):
        p = flank(2.62, .30, s); blob(ft, (p[0], p[1] - s * .015, p[2]), (.075, .035, .06), 'Visor', 14, 8)      # missile warning windows
        for x in (2.95, 3.2):                              # angle of attack vanes
            p = flank(x, .06, s); tube(ft, [p, (p[0] + .02, p[1] + s * .07, p[2])], [.012, .006], 'MetalDark', 6)
    build('Fittings', ft, 'Airframe')

    # ---------------------------------------------------------------- markings
    D = Decals()
    STAR, CODE, BADGE, STENCIL, WARN = (0, 0, .25, .25), (.25, 0, .75, .25), (.75, 0, 1, .25), (0, .25, .25, .3125), (.25, .25, .375, .375)
    for s in (1, -1):
        d = 1 if s > 0 else -1
        up = lambda x, y, sd=1: wing_z(x, y) + sd * wing_t(x, y)
        D.put(lambda u, v: (14.25 - v, s * 5.35 - u, up(14.25 - v, abs(s * 5.35 - u))), -.5, .5, -.5, .5, STAR, (0, 0, 1), 8, 8)
        D.put(lambda u, v: (14.25 - v, s * 5.35 + u, up(14.25 - v, abs(s * 5.35 + u), -1)), -.5, .5, -.5, .5, STAR, (0, 0, -1), 8, 8)
        side = lambda x, q: (x, s * (FY + q * SC + fin_t(x, q) * CC), FZ + q * CC - fin_t(x, q) * SC)
        F = Decals()
        F.put(lambda u, v: side(16.55 + d * u, 1.16 + v), -.36, .36, -.36, .36, STAR, (0, s, 0), 8, 8)
        F.put(lambda u, v: side(16.78 + d * u, 1.84 + v), -.16, .16, -.16, .16, BADGE, (0, s, 0), 6, 6)
        build(f'Decals_{"L" if s > 0 else "R"}', F.m, f'Rudder_{"L" if s > 0 else "R"}', 60)
        D.put(lambda u, v: flank(6.45 + d * u, .56 + v, s), -.25, .25, -.125, .125, CODE, (0, s, 0), 12, 8)
        D.put(lambda u, v: flank(7.3 + d * u, .52 + v, s), -.20, .20, -.05, .05, STENCIL, (0, s, 0), 5, 2)
        D.put(lambda u, v: flank(10.0 + d * u, -.52 + v, s), -.16, .16, -.16, .16, WARN, (0, s, 0), 4, 4)
        for y in (3.3, 5.3):
            D.put(lambda u, v: (hte(y) + .2 - v, (y - u * d) * s, up(hte(y) + .2 - v, y - u * d)), -.2, .2, -.05, .05, STENCIL, (0, 0, 1), 3, 1)
    build('Decals', D.m, 'Airframe', 60)
    P.save(sys.argv[1], 'rig_su57.json')


if __name__ == '__main__':
    main()
