"""Builds the Su-57 in Blender's Python module. Usage: python su57.py out.blend

Sized to published figures: 20.1 m long, 14.1 m span, two weapon bays in tandem between the engines and a slim one under each wing root.
The first version was measured from photographs on Wikimedia Commons, listed in the README. The cross-sections and outlines below were then adjusted to
measurements of reference models, whose span is 14.5 m."""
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
width = Curve((0, 0.006), (0.12, 0.066), (0.3, 0.167), (0.6, 0.291), (1, 0.435), (1.5, 0.575), (2.2, 0.713), (2.5, 0.766), (2.8, 0.812), (3.05, 0.84), (3.3, 0.864), (3.65, 0.892), (4, 0.911), (4.35, 0.943), (4.7, 0.971), (5.4, 0.998), (5.9, 1.038), (6.2, 1.039), (6.7, 1.057), (7.3, 1.042), (7.65, 1.048), (8, 1.096), (8.7, 1.224), (9.3, 1.25), (9.65, 1.25), (10, 1.25), (10.25, 1.25), (10.5, 1.208), (10.75, 1.103), (11, 1.056), (11.5, 0.971), (12, 0.903), (12.8, 0.824), (13.6, 0.769), (14.4, 0.719), (15.2, 0.661), (16, 0.608), (16.8, 0.613), (17.35, 0.617))
mid = Curve((0, 0), (0.12, 0.015), (0.3, 0.01), (0.6, 0.033), (1, 0.045), (1.5, 0.059), (2.2, 0.094), (2.5, 0.112), (2.8, 0.12), (3.05, 0.124), (3.3, 0.128), (3.65, 0.145), (4, 0.166), (4.35, 0.163), (4.7, 0.166), (5.4, 0.211), (5.9, 0.224), (6.2, 0.255), (6.7, 0.284), (7.3, 0.296), (7.65, 0.3), (8, 0.296), (8.7, 0.278), (9.3, 0.284), (9.65, 0.286), (10, 0.285), (10.25, 0.269), (10.5, 0.248), (10.75, 0.224), (11, 0.212), (11.5, 0.195), (12, 0.178), (12.8, 0.151), (13.6, 0.129), (14.4, 0.108), (15.2, 0.088), (16, 0.072), (16.8, 0.057), (17.35, 0.039))
high = Curve((0, 0.006), (0.12, 0.015), (0.3, 0.077), (0.6, 0.142), (1, 0.239), (1.5, 0.364), (2.2, 0.521), (2.5, 0.597), (2.8, 0.751), (3.05, 0.82), (3.3, 0.889), (3.65, 0.982), (4, 1.042), (4.35, 1.099), (4.7, 1.127), (5.4, 1.096), (5.9, 0.931), (6.2, 0.826), (6.7, 0.729), (7.3, 0.735), (7.65, 0.682), (8, 0.64), (8.7, 0.577), (9.3, 0.48), (9.65, 0.421), (10, 0.42), (10.25, 0.41), (10.5, 0.401), (10.75, 0.394), (11, 0.381), (11.5, 0.35), (12, 0.315), (12.8, 0.28), (13.6, 0.245), (14.4, 0.198), (15.2, 0.168), (16, 0.182), (16.8, 0.212), (17.35, 0.216))
low = Curve((0, 0.006), (0.12, 0.085), (0.3, 0.178), (0.6, 0.306), (1, 0.414), (1.5, 0.501), (2.2, 0.577), (2.5, 0.607), (2.8, 0.623), (3.05, 0.629), (3.3, 0.636), (3.65, 0.656), (4, 0.678), (4.35, 0.67), (4.7, 0.669), (5.4, 0.705), (5.9, 0.71), (6.2, 0.736), (6.7, 0.758), (7.3, 0.759), (7.65, 0.761), (8, 0.756), (8.7, 0.744), (9.3, 0.746), (9.65, 0.748), (10, 0.748), (10.25, 0.732), (10.5, 0.711), (10.75, 0.687), (11, 0.673), (11.5, 0.649), (12, 0.636), (12.8, 0.615), (13.6, 0.59), (14.4, 0.568), (15.2, 0.547), (16, 0.531), (16.8, 0.516), (17.35, 0.498))
flat = Curve((0, 0), (0.12, 0), (0.3, 0.052), (0.6, 0.122), (1, 0.218), (1.5, 0.32), (2.2, 0.427), (2.5, 0.43), (2.8, 0.404), (3.05, 0.436), (3.3, 0.453), (3.65, 0.453), (4, 0.423), (4.35, 0.397), (4.7, 0.375), (5.4, 0.362), (5.9, 0.446), (6.2, 0.508), (6.7, 0.598), (7.3, 0.705), (7.65, 0.788), (8, 0.857), (8.7, 0.958), (9.3, 1.054), (9.65, 1.1), (10, 1.1), (10.25, 1.1), (10.5, 1.1), (10.75, 1.081), (11, 1.034), (11.5, 0.951), (12, 0.885), (12.8, 0.765), (13.6, 0.679), (14.4, 0.636), (15.2, 0.588), (16, 0.596), (16.8, 0.601), (17.35, 0.604))
keel = Curve((0, 0), (0.12, 0.115), (0.3, 0.092), (0.6, 0.186), (1, 0.258), (1.5, 0.345), (2.2, 0.429), (2.5, 0.459), (2.8, 0.492), (3.05, 0.519), (3.3, 0.543), (3.65, 0.573), (4, 0.591), (4.35, 0.613), (4.7, 0.609), (5.4, 0.614), (5.9, 0.603), (6.2, 0.613), (6.7, 0.607), (7.3, 0.607), (7.65, 0.599), (8, 0.589), (8.7, 0.829), (9.3, 0.656), (9.65, 0.556), (10, 0.492), (10.25, 0.454), (10.5, 0.435), (10.75, 0.423), (11, 0.409), (11.5, 0.4), (12, 0.423), (12.8, 0.513), (13.6, 0.56), (14.4, 0.579), (15.2, 0.579), (16, 0.605), (16.8, 0.632), (17.35, 0.65))
round_t = Curve((0.12, 0.354), (0.3, 0.415), (0.6, 0.508), (1, 0.608), (1.5, 0.696), (2.2, 0.78), (2.5, 0.8), (2.8, 0.8), (3.05, 0.8), (3.3, 0.795), (3.65, 0.772), (4, 0.744), (4.35, 0.701), (4.7, 0.659), (5.4, 0.609), (5.9, 0.623), (6.2, 0.653), (6.7, 0.706), (7.3, 0.753), (7.65, 0.775), (8, 0.764), (8.7, 0.716), (9.3, 0.641), (9.65, 0.544), (10, 0.422), (10.25, 0.374), (10.5, 0.351), (10.75, 0.348), (11, 0.357), (11.5, 0.387), (12, 0.413), (12.8, 0.453), (13.6, 0.482), (14.4, 0.504), (15.2, 0.527), (16, 0.552), (16.8, 0.584), (17.35, 0.62))
round_b = Curve((0.12, 0.7), (0.3, 0.652), (0.6, 0.564), (1, 0.446), (1.5, 0.313), (2.2, 0.128), (2.5, 0.072), (2.8, 0.039), (3.05, 0.027), (3.3, 0.022), (3.65, 0.02), (4, 0.02), (4.35, 0.023), (4.7, 0.02), (5.4, 0.021), (5.9, 0.02), (6.2, 0.021), (6.7, 0.02), (7.3, 0.02), (7.65, 0.021), (8, 0.021), (8.7, 0.021), (9.3, 0.028), (9.65, 0.032), (10, 0.041), (10.25, 0.048), (10.5, 0.052), (10.75, 0.058), (11, 0.062), (11.5, 0.068), (12, 0.075), (12.8, 0.092), (13.6, 0.121), (14.4, 0.155), (15.2, 0.182), (16, 0.212), (16.8, 0.245), (17.35, 0.276))
# canopy: top, half width and the height of its widest line
canopy_top = Curve((2.8, 0.68), (3.05, 0.942), (3.3, 1.054), (3.65, 1.213), (4, 1.372), (4.35, 1.458), (4.7, 1.404), (5.4, 1.271), (5.9, 1.182), (6.2, 1.146), (6.7, 1.076), (7.3, 0.806), (7.65, 0.722), (8, 0.652), (8.7, 0.573), (9.3, 0.59), (9.65, 0.601))
canopy_w = Curve((2.8, 0.233), (3.05, 0.448), (3.3, 0.52), (3.65, 0.569), (4, 0.602), (4.35, 0.582), (4.7, 0.575), (5.4, 0.584), (5.9, 0.61), (6.2, 0.603), (6.7, 0.585), (7.3, 0.532), (7.65, 0.505), (8, 0.478), (8.7, 0.424), (9.3, 0.377), (9.65, 0.35))
canopy_z = Curve((2.8, 0.5), (3.05, 0.517), (3.3, 0.495), (3.65, 0.475), (4, 0.475), (4.35, 0.5), (4.7, 0.526), (5.4, 0.596), (5.9, 0.661), (6.2, 0.696), (6.7, 0.722), (7.3, 0.676), (7.65, 0.647), (8, 0.616), (8.7, 0.553), (9.3, 0.511), (9.65, 0.488))
# wing root, whose upper side is two slopes: height above the wing plane of the inner slope 1.2 m from the centre line and how steep it is, steepness of the
# outer slope up from the edge, height of the edge itself, height of the underside, fillet
crest = Curve((6.2, 0.043), (6.7, 0.213), (7.3, 0.406), (7.65, 0.473), (8, 0.506), (8.7, 0.544), (9.3, 0.554), (9.65, 0.547), (10, 0.444), (10.25, 0.39), (10.5, 0.351), (10.75, 0.334), (11, 0.344), (11.5, 0.366), (12, 0.371), (12.8, 0.38), (13.6, 0.382), (14.4, 0.366), (15.2, 0.318), (16, 0.245), (16.8, 0.143), (17.35, 0.07))
tilt = Curve((6.2, 0.335), (6.7, 0.34), (7.3, 0.334), (7.65, 0.3), (8, 0.259), (8.7, 0.213), (9.3, 0.166), (9.65, 0.129), (10, 0.051), (10.25, 0.016), (10.5, 0), (10.75, 0.001), (11, 0.001), (11.5, 0.001), (12, 0.008), (12.8, 0.011), (13.6, 0.001), (14.4, 0.008), (15.2, 0.06), (16, 0.06), (16.8, 0.001), (17.35, 0))
rise = Curve((6.2, 0.401), (6.7, 0.402), (7.3, 0.397), (7.65, 0.421), (8, 0.43), (8.7, 0.473), (9.3, 0.471), (9.65, 0.445), (10, 0.453), (10.25, 0.423), (10.5, 0.398), (10.75, 0.381), (11, 0.364), (11.5, 0.34), (12, 0.323), (12.8, 0.323), (13.6, 0.312), (14.4, 0.298), (15.2, 0.269), (16, 0.338), (16.8, 0.39), (17.35, 0.4))
rim = Curve((6.2, 0.028), (6.7, 0.025), (7.3, 0.021), (7.65, 0.021), (8, 0.021), (8.7, 0.023), (9.3, 0.027), (9.65, 0.033), (10, 0.032), (10.25, 0.051), (10.5, 0.069), (10.75, 0.083), (11, 0.086), (11.5, 0.085), (12, 0.082), (12.8, 0.062), (13.6, 0.049), (14.4, 0.04), (15.2, 0.033), (16, 0.031), (16.8, 0.028), (17.35, 0.027))
under = Curve((6.2, 0.159), (6.7, 0.1), (7.3, 0.035), (7.65, 0.005), (8, -0.048), (8.7, -0.069), (9.3, -0.087), (9.65, -0.098), (10, -0.103), (10.25, -0.141), (10.5, -0.209), (10.75, -0.259), (11, -0.298), (11.5, -0.349), (12, -0.35), (12.8, -0.287), (13.6, -0.218), (14.4, -0.169), (15.2, -0.152), (16, -0.148), (16.8, -0.138), (17.35, -0.126))
fillet = Curve((6.2, 0.036), (6.7, 0.079), (7.3, 0.136), (7.65, 0.163), (8, 0.199), (8.7, 0.199), (9.3, 0.259), (9.65, 0.306), (10, 0.316), (10.25, 0.3), (10.5, 0.274), (10.75, 0.238), (11, 0.222), (11.5, 0.196), (12, 0.184), (12.8, 0.183), (13.6, 0.187), (14.4, 0.191), (15.2, 0.189), (16, 0.176), (16.8, 0.141), (17.35, 0.09))
# engine box: centre line, half widths inboard and outboard, top and bottom, how much each side leans, roundness above and below, fillet
nac_y = Curve((9.65, 1.247), (10, 1.199), (10.25, 1.168), (10.5, 1.15), (10.75, 1.151), (11, 1.151), (11.5, 1.152), (12, 1.193), (12.8, 1.272), (13.6, 1.338), (14.4, 1.381), (15.2, 1.407), (16, 1.426), (16.8, 1.441), (17.35, 1.448))
nac_in = Curve((9.65, 0.636), (10, 0.636), (10.25, 0.624), (10.5, 0.615), (10.75, 0.615), (11, 0.618), (11.5, 0.621), (12, 0.651), (12.8, 0.701), (13.6, 0.731), (14.4, 0.744), (15.2, 0.736), (16, 0.714), (16.8, 0.67), (17.35, 0.639))
nac_out = Curve((9.65, 0.825), (10, 0.869), (10.25, 0.873), (10.5, 0.871), (10.75, 0.851), (11, 0.821), (11.5, 0.797), (12, 0.788), (12.8, 0.714), (13.6, 0.661), (14.4, 0.65), (15.2, 0.657), (16, 0.666), (16.8, 0.666), (17.35, 0.669))
nac_top = Curve((9.65, 0.362), (10, 0.538), (10.25, 0.554), (10.5, 0.572), (10.75, 0.589), (11, 0.612), (11.5, 0.641), (12, 0.649), (12.8, 0.653), (13.6, 0.656), (14.4, 0.656), (15.2, 0.638), (16, 0.618), (16.8, 0.582), (17.35, 0.55))
nac_bot = Curve((9.65, -0.871), (10, -0.908), (10.25, -0.909), (10.5, -0.902), (10.75, -0.896), (11, -0.894), (11.5, -0.89), (12, -0.879), (12.8, -0.87), (13.6, -0.863), (14.4, -0.849), (15.2, -0.827), (16, -0.806), (16.8, -0.784), (17.35, -0.769))
lean_in = Curve((9.65, 0.134), (10, 0.202), (10.25, 0.24), (10.5, 0.247), (10.75, 0.199), (11, 0.15), (11.5, 0.08), (12, 0.034), (12.8, 0.017), (13.6, -0.003), (14.4, -0.026), (15.2, -0.034), (16, -0.035), (16.8, -0.036), (17.35, -0.031))
lean_out = Curve((9.65, 0.388), (10, 0.385), (10.25, 0.361), (10.5, 0.361), (10.75, 0.334), (11, 0.241), (11.5, 0.07), (12, 0.011), (12.8, 0.008), (13.6, 0.062), (14.4, 0.111), (15.2, 0.129), (16, 0.129), (16.8, 0.074), (17.35, 0.031))
nac_nu = Curve((9.65, 2.067), (10, 1.9), (10.25, 1.9), (10.5, 1.9), (10.75, 1.901), (11, 1.901), (11.5, 1.901), (12, 1.9), (12.8, 2.083), (13.6, 2.149), (14.4, 2.141), (15.2, 2.068), (16, 2.027), (16.8, 2.049), (17.35, 2.064))
nac_nl = Curve((9.65, 8.353), (10, 7.765), (10.25, 7.262), (10.5, 6.27), (10.75, 4.728), (11, 3.724), (11.5, 2.837), (12, 2.42), (12.8, 2.18), (13.6, 2.062), (14.4, 2.002), (15.2, 1.995), (16, 2.016), (16.8, 2.043), (17.35, 2.059))
nac_k = Curve((9.65, 0.107), (10, 0.193), (10.25, 0.239), (10.5, 0.25), (10.75, 0.249), (11, 0.249), (11.5, 0.24), (12, 0.221), (12.8, 0.169), (13.6, 0.14), (14.4, 0.126), (15.2, 0.12), (16, 0.118), (16.8, 0.106), (17.35, 0.099))
DX, DZ = -.85, -.41                                     # the canopy and cockpit sit here compared with the layout they were first drawn in
YR = 3.0                                                # wing root
XH, LIP, BLEND, END = 8.05, 7.90, 9.60, 17.4            # vortex control hinge, foremost point of the intake lips, where the nacelles join the body, engine face
XW = 10.05                                              # where the wing leaves the fixed root extension
YN, ZE = 1.468, -.110                                   # engine centre lines
ROOF = -.100                                            # upper edge of the intake mouth
LV0, LV1 = 1.030, 2.655                                  # movable vortex controls ahead of the intakes
SLIT = .08                                              # gap between the wing and the tailplane ahead of which it is cut away


def ZW(x):
    """Height of the plane in which the wing root, the vortex controls and the tail booms lie."""
    return lin(x, [5, 5.8, 6, 7, 7.5, 9, 10.1, 12.4, 14, 15.3, 16.4, 17.4, 18.4, 19.2], [.17, .211, .183, .039, -.018, -.039, -.069, -.070, -.079, -.090, -.088, -.080, -.068, -.066])


def edge(x):
    """Outline of the blended body seen from above, behind the movable vortex controls."""
    return lin(x, [XH, 8.4, XW, XW + .02, 15.6, END], [2.665, 2.757, 3.147, YR, YR, 2.90]) if x >= XH else LV0 - .062


def rootline(x):
    """The same outline with the vortex controls."""
    return edge(x) if x >= XH else lin(x, [5.80, 7.33, XH], [LV0, 2.452, 2.665])


def stab_le(y):
    return 17.253 + 1.0633 * (y - 4.6)


def stab_front(y):
    """Front of the tailplane: the leading edge, then the cut that lets it turn beside the tail boom."""
    return stab_le(y) if y > 3.0 else 17.55 + 1.9 * (3.0 - y)


def wing_le(y):
    return 10.316 + 1.0394 * (y - 3.4)


def wing_te(y):
    return min(TE0(y) - .56 * max(0, y - 6.50), stab_le(y) - SLIT)


def foil(t):
    t = min(1., max(0., t))
    return (t ** .56) * ((1 - t) ** 1.35) / .3155


# Middle and half thickness of the wing in centimetres, by distance from the centre line and by fraction of the chord. The outer flap edges stay thin.
WING_Y, WING_T = (3.0, 4.3, 5.3, 6.3, 7.27), (0, .02, .05, .10, .15, .2, .3, .5, .7, .8, .9, 1)
WING_MID = [Curve(*zip(WING_T, q)) for q in (
    (-6.9, -6.9, -6.8, -6.8, -6.9, -6.9, -6.9, -7.5, -8.4, -9.0, -10.0, -10.8), (-7.3, -7.2, -7.2, -7.1, -7.1, -7.1, -7.5, -8.2, -9.2, -9.7, -11.0, -12.0),
    (-7.6, -7.5, -7.5, -7.4, -7.4, -7.6, -8.1, -8.9, -9.5, -10.0, -11.3, -12.3), (-7.9, -7.8, -7.8, -7.7, -7.6, -7.6, -7.9, -8.6, -9.3, -9.7, -10.5, -11.2),
    (-7.7, -7.7, -7.7, -7.8, -7.8, -7.9, -8.1, -8.5, -9.0, -9.3, -9.7, -10.0))]
WING_HALF = [Curve(*zip(WING_T, q)) for q in (
    (.8, 3.6, 6.0, 9.4, 10.0, 10.0, 9.9, 9.1, 7.6, 7.0, 4.4, .7), (.8, 2.7, 4.5, 7.0, 7.7, 7.7, 7.6, 7.4, 7.3, 7.0, 3.7, .6),
    (.6, 2.0, 3.4, 5.1, 6.1, 6.2, 6.4, 6.7, 6.6, 5.6, 3.0, .5), (.5, 1.4, 2.1, 3.0, 3.9, 4.6, 4.7, 4.7, 4.7, 4.2, 2.4, .6),
    (.5, 1.0, 1.4, 1.7, 1.9, 2.1, 2.5, 2.4, 1.7, 1.4, 1.0, .5))]


def TE0(y):
    """Trailing edge of the wing before the tip is clipped and the inner end cut away ahead of the tailplane."""
    return 16.228 - .193 * (y - 5)


def wing_at(table, x, y):
    t = min(1, max(0, (x - wing_le(y)) / (TE0(y) - wing_le(y))))
    return lin(y, WING_Y, [c(t) for c in table]) / 100


def wing_z(x, y):
    """Middle of the wing."""
    return wing_at(WING_MID, x, y)


def wing_t(x, y):
    """Half its thickness, thinned towards the cut edges at the tip and ahead of the tailplane."""
    return min(wing_at(WING_HALF, x, y), .006 + .14 * max(0, wing_te(y) - x))


def root_up(x, y):
    """Upper side of the wing root, and of the vortex controls ahead of it."""
    Y = rootline(x)
    s = np.maximum(3.147 - y, 0) if x > XW else np.maximum(Y - y, 0)        # the slope runs on over the step where the wing starts
    return ZW(x) + rim(x) * np.clip((Y + .02 - y) / .10, 0, 1) ** .5 + join(rise(x) * s, crest(x) + tilt(x) * (1.2 - y), .05)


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
CANT = math.radians(23.5)
SC, CC = math.sin(CANT), math.cos(CANT)
FY, FZ, FS, FT = 2.577, .23, .36, 2.374
fin_le = lambda s: 14.394 + .857 * s
fin_te = lambda s: 18.055 - .339 * s
fin_t = lambda x, s: .006 + lin(s, [0, .4, .84, 1.49, 2.15, FT], [.080, .068, .058, .037, .012, .003]) * foil((x - fin_le(s)) / (fin_te(s) - fin_le(s)))
up_fin = lambda z: (z - FZ) / CC                        # height on the paint sheet -> distance up the fin
FIN_AXIS = 16.45

stab_te = lambda y: lin(y, [2.40, 2.50, 2.62, 4.92, 5.25], [18.63, 19.0, 19.37, 18.87, 18.117])


def stab_z(x, y, sd):
    t = (x - stab_le(y)) / (stab_te(y) - stab_le(y))
    droop = .021 * max(0, .5 - t) * 2 * lin(y, [3.4, 4], [0, 1])               # the front half bends down a little
    return lin(y, [2.4, 3.5, 4.5, 5.25], [-.062, -.081, -.104, -.120]) - droop + sd * (.004 + lin(y, [2.5, 3.5, 4, 4.5, 5.25], [.050, .038, .019, .012, .003]) * foil(t))



STAB_AXIS = 17.1
lev_le = lambda y: lin(y, [LV0, 2.452, 2.665], [5.80, 7.33, XH])
TIP, MIDY = 6.53, 5.07
Y0, Y1 = 3.26, 3.20                                     # inner ends of the flaperon and of the leading edge flap
hle = lambda y: wing_le(y) + lin(y, [3.1, TIP], [.74, .50])            # leading edge flap hinge
hte = lambda y: lin(y, [3.2, MIDY, TIP], [15.51, 15.20, 15.41])           # flaperon and aileron hinge
_sh = lambda q: [(x + DX, z + DZ) for x, z in q]
SCREEN = _sh([(3.80, 1.160), (3.66, 1.25), (3.9, 2.2), (4.50, 2.2), (4.70, 1.235), (4.4, 1.215), (4.1, 1.185)])
GLASS = _sh([(4.80, 1.24), (4.60, 2.2), (6.35, 2.2), (6.62, 1.36), (6.2, 1.31), (5.6, 1.27)])
FRAME = _sh([(3.68, 1.120), (3.50, 1.2), (3.7, 2.4), (6.6, 2.4), (6.80, 1.345), (6.65, 1.30), (6.2, 1.255), (5.6, 1.215), (4.8, 1.185), (4.4, 1.165), (4.0, 1.140)])
# Pivots of the landing gear. The main leg turns about a slanted axis, which lays its wheel flat into the wing root.
MAIN_PIVOT, MAIN_AXIS, MAIN_SWING = (12.70, 2.26, -.05), (.237, .689, .685), 115
NOSE_PIVOT, NOSE_SWING, NOSE_DROOP = (6.10, 0, -.09), 90, 26
# Nose gear doors: two front leaves that shut again once the leg is down, two side leaves and a leaf behind the leg that hangs from its rear tip
NOSE_FRONT = [(4.04, -.02), (4.04, 0), (3.94, .13), (4.04, .28), (5.75, .28), (5.71, .18), (5.75, .07), (5.71, 0), (5.71, -.02)]
NOSE_SIDE = [(5.71, -.02), (5.71, 0), (5.75, .07), (5.71, .18), (5.75, .28), (6.14, .28), (6.30, .12), (6.30, -.02)]
NOSE_AFT = [(6.30, -.02), (6.30, .12), (7.23, .12), (7.54, .01), (7.54, -.02)]
MAIN_DOOR = [(10.27, 1.94), (10.82, 1.70), (11.41, 1.67), (12.03, 1.78), (13.00, 1.89), (13.02, 2.04), (13.00, 2.35), (12.85, 2.60), (10.45, 2.45), (10.34, 2.39)]
# Weapon bays: outline of the left door of each belly bay, and the ends of the side bays' doors (x, z)
BAY_DOORS = {'Front': [(7.718, 0), (7.630, .219), (7.815, .534), (12.424, .534), (12.560, .219), (12.497, 0)],
             'Rear': [(13.210, 0), (13.126, .219), (13.295, .534), (18.121, .534), (18.273, .216), (18.191, 0)]}
BAYS = {k: (min(x for x, y in q), max(x for x, y in q)) for k, q in BAY_DOORS.items()}
BAY_Y, BAY_ROOF, BAY_JOINT = .534, .02, 17.0                # BAY_JOINT: from here on the rear bay lies in the tail between the engines
SIDE_ENDS = [(8.50, -.05), (8.412, -.197), (8.488, -.308)], [(12.554, -.421), (12.647, -.293), (12.622, -.168)]
SIDE_HINGE = lambda x: (x, 3.075 + .025 * (x - 10.7), -.170 - .022 * (x - 10.7))
EYE = (5.02 + DX, 0, 1.56 + DZ)


def fairing():
    """Stations of the long fairing under the left wing root: both feet above the skin, outer foot, keel, inner foot."""
    skid = lambda x: float(np.interp(x, [8, 9, 10, 10.7, 11.5, 13], [-.05, -.08, -.115, -.14, -.165, -.17]))         # underside of the wing root there
    out = []
    for x, c, b, a, d in ((8.05, 2.53, -.10, 2.45, 2.62), (8.3, 2.56, -.25, 2.44, 2.72), (8.7, 2.60, -.355, 2.43, 2.81), (9.1, 2.64, -.415, 2.44, 2.89), (9.9, 2.70, -.473, 2.46, 3.01), (10.7, 2.74, -.483, 2.52, 3.06),
                          (11.5, 2.79, -.472, 2.60, 3.08), (12.0, 2.82, -.452, 2.65, 3.07), (12.4, 2.835, -.425, 2.70, 3.04), (12.7, 2.85, -.390, 2.73, 3.0), (13.0, 2.86, -.33, 2.78, 2.96), (13.2, 2.87, -.25, 2.82, 2.93), (13.45, 2.87, -.165, 2.86, 2.88)):
        z = max(skid(x), b + .005)
        out.append([(x, a, z + .06), (x, d, z + .06), (x, d, z), (x, c + .018, b), (x, c - .018, b), (x, a, z)])
    return out


def fairing_at(x, k):
    """Point `k` of the fairing's section at any station."""
    rows = fairing()
    return tuple(float(np.interp(x, [q[0][0] for q in rows], [q[k][i] for q in rows])) for i in range(3))


def main():
    import parts as P
    from parts import (Decals, Mesh, RIG, Skin, Wound, add_skin, blob, box, build, burner, crew, flip, foil_panel, folding_brace, grid, hinge_open, lathe,
                       left_right, loft, ls, merged, missile, node, orient, pair, petals, piston, seg, side_mesh, track_leg, tube, wheel, wind)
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
    nose_front, nose_side, nose_aft = (merged(skin.cut(q, 'xy', under)) for q in (NOSE_FRONT, NOSE_SIDE, NOSE_AFT))
    # The flat tail between the engines: flat top and bottom, sloping shoulders, sharp edge along each side. Its columns: top, half width of the top, height of
    # the shoulder, half width and height of the edge, half width of the bottom, bottom
    tail = [Curve(*zip((16.95, 17.5, 18.0, 18.5, 19.0, 19.4, 19.7, 19.9, 20.05, 20.10), q)) for q in (
        (.268, .251, .229, .206, .178, .141, .096, .052, .013, -.004), (.47, .42, .38, .33, .30, .22, .13, .06, .012, .003), (.200, .165, .120, .060, .020, -.012, -.020, -.005, .003, -.006), (.69, .68, .66, .626, .576, .467, .32, .169, .042, .006),
        (-.05, -.05, -.05, -.06, -.06, -.06, -.04, -.02, -.005, -.008), (.56, .56, .56, .53, .44, .33, .20, .10, .02, .003), (-.460, -.458, -.457, -.442, -.400, -.310, -.200, -.109, -.027, -.012))]
    ring = lambda x, t_, yt, zs, ym, ze, yb, b_: [(x, y, z) for y, z in ((0, t_), (yt * .95, t_), (yt + .03 * ym, t_ - .012 * ym), (ym * .97, zs), (ym, ze), (yb + .1 * (ym - yb), b_ + .1 * (ze - b_)), (yb - .03 * ym, b_), (0, b_))]
    sting = Wound()
    sting.sheet([ring(x, *(c(x) for c in tail)) for x in ls(16.95, 17.4, 3) + ls(17.55, 19.2, 10) + [19.35, 19.5, 19.65, 19.8, 19.95, 20.05, 20.10]], lambda c: 'bot' if c[2] < -.2 else 'top')

    def door(outline):
        """Cuts a belly door out of the body, and out of the tail where the door reaches into it."""
        q = [(x, y - .02 * (y == 0)) for x, y in outline]
        if outline[-1][0] < BAY_JOINT:
            return merged(skin.cut(q, 'xy', under))
        front_, back_ = q[:3] + [(BAY_JOINT, BAY_Y), (BAY_JOINT, -.02)], [(BAY_JOINT, -.02), (BAY_JOINT, BAY_Y)] + q[3:]
        skin.cut([(BAY_JOINT, -.02), (BAY_JOINT, BAY_Y), (END + .1, BAY_Y), (END + .1, -.02)], 'xy', under)
        sting.cut([(16.8, -.02), (16.8, BAY_Y), (BAY_JOINT, BAY_Y), (BAY_JOINT, -.02)], 'xy', under)
        p = merged(skin.cut(front_, 'xy', under), sting.cut(back_, 'xy', under))
        p.edge = [(a, b) for a, b in p.edge if not (abs(p.v[a][0] - BAY_JOINT) < 1e-3 and abs(p.v[b][0] - BAY_JOINT) < 1e-3)]
        return p
    bays = {k: door(q) for k, q in BAY_DOORS.items()}
    main_bay = merged(skin.cut(MAIN_DOOR, 'xy', lambda c, n: c.z < 0 and n.z < .1))
    # the engine housing bulges into the side bays: take it out between the inner wall and the edge of the roof
    inner, outer = [], []
    for x in ls(10.05, 12.64, 16):
        foot, keel, top = (np.array(fairing_at(x, k)) for k in (5, 4, 2))
        row = min(every, key=lambda q: abs(q[0][0] - x))
        ys = ls(foot[1], top[1] + .02, 120)
        low = [edge_z(row, y, False) for y in ys]
        sunk = [y for y, z in zip(ys, low) if z < top[2] - .004 and y > np.interp(-z, [-foot[2], -keel[2]], [foot[1], keel[1]]) + .010]
        if sunk:
            inner.append((x, sunk[0])); outer.append((x, sunk[-1]))
    skin.cut(inner + outer[::-1], 'xy', lambda c, n: n.z < -.02 and c.z < -.05)
    hull.extend(skin.rest())
    for q in bays.values():
        hull.extend(q.cavity(lambda p: (p[0], p[1], BAY_ROOF), 'Bay'))

    def stepped(opening, wall, roof, open_at=None):
        """Gear bay that is wider than its opening: the walls step back to `wall(point)` just above the skin and then rise to the roof."""
        def lip(p):
            x, y = wall(p)
            return x, y, max(edge_z(min(every, key=lambda q: abs(q[0][0] - x)), y, False) + .015, p[2] + .004)
        low = [lip(p) for p in opening.v]
        top = [(x, y, roof(x, y)) for x, y, _ in low]
        for a, b in opening.rim(True):
            if open_at and abs(opening.v[a][0] - open_at) + abs(opening.v[b][0] - open_at) < .004:
                continue                                 # the next bay carries on here
            hull.add([opening.v[a], opening.v[b], low[b], low[a]], [(0, 1, 2, 3)], 'Bay')
            hull.add([low[a], low[b], top[b], top[a]], [(0, 1, 2, 3)], 'Bay')
        hull.add(top, opening.f, 'Bay')
    stepped(merged(nose_front, nose_side), lambda p: (p[0] - .07 * (p[0] < 4.1), p[1] * 1.24), lambda x, y: .195, 6.30)
    stepped(nose_aft, lambda p: p[:2], lambda x, y: .10, 6.30)
    upper = lambda x, y: edge_z(min(every, key=lambda q: abs(q[0][0] - x)), y)
    stepped(main_bay, lambda p: (p[0], p[1] - .60 * lin(p[1], [1.7, 2.3], [1, 0]) + .06 * lin(p[1], [2.3, 2.5], [0, 1])), lambda x, y: min(.56, upper(x, y) - .03))
    det = Mesh()
    for x in (10.45, 10.62, 12.0, 12.3, 12.95):
        box(det, (x, 1.80, min(.56, upper(x, 1.8) - .03) - .015), (.045, .62, .03), 'Bay')
    for z in (.10, .20):
        tube(det, [(11.95, 1.40, z), (12.9, 1.45, z)], [.013, .013], 'Chrome', 6)
    tube(det, [(12.66, 2.50, -.02), (12.712, 2.24, -.04), (12.85, 1.54, -.09)], [.060] * 3, 'GearWhite', 14)          # cross tube with the ball that carries the main leg
    blob(det, MAIN_PIVOT, (.098, .098, .098), 'MetalDark', 18, 12)
    for x in ls(4.2, 6.05, 8):
        box(det, (x, .19, .189), (.035, .24, .012), 'Bay')
    for x in (6.6, 7.0):
        box(det, (x, .055, .09), (.035, .11, .02), 'Bay')
    for y in (.315,):                                        # bearing blocks of the nose leg
        box(det, (NOSE_PIVOT[0], y, NOSE_PIVOT[2]), (.13, .05, .13), 'GearWhite', .015)
    for a, b in BAYS.values():                       # frames, pipes and launch rails in the weapon bays
        for x in ls(a + .25, b - .25, 9):
            box(det, (x, .22, BAY_ROOF - .015), (.05, .44, .03), 'Bay'); b_ = -.39; box(det, (x, BAY_Y - .012, (BAY_ROOF - .03 + b_) / 2), (.05, .022, BAY_ROOF - .03 - b_), 'Bay')
        for z in (-.05, -.11):
            tube(det, [(a + .05, BAY_Y - .035, z), (b - .05, BAY_Y - .035, z)], [.012, .012], 'Chrome', 6)
        box(det, ((a + b) / 2, .240, -.04), (2.6, .075, .11), 'MetalDark', .012)
        for x in ((a + b) / 2 - .8, (a + b) / 2 + .8):
            box(det, (x, .240, -.095), (.22, .13, .03), 'Metal', .01)
    hull.extend(det)

    # step from the fuselage side to the fixed root extension, behind the vortex controls
    ys = ls(LV0 - .02, max(p[1] for p in waist[0]) - .001, 24)
    v, f = grid([[(XH, y, edge_z(waist[0], y, up)) for y in ys] for up in (True, False)])
    hull.add(v, orient(v, f, lambda c: np.array([-1, 0, 0])), 'SkinEdge')

    # intakes: tapered box with a raked lip, ramp and duct
    def loop(t, grow=0., n=56, xa=None):
        """Outline of the intake box, from the mouth (t = 0), which slants back towards its lower edge, to the station where it joins the hull (t = 1)."""
        X = BLEND + .02
        zt, zb = nac_top(X), nac_bot(X) + .115 * (1 - t) ** 1.6
        zm, h, r_ = (zt + zb) / 2, (zt - zb) / 2 , []
        nl, cut = nac_nl(X) + 8 * (1 - t), ROOF + grow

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
            x = max(LIP, 7.70 + .29 * f_ + 1.85 * (-.02 - z))
            y += (1 - t) * (.10 * (1 - f_) - .05 * f_)
            r_.append((x + (X - x) * t if xa is None else x + xa, y, z))
        return r_
    outer = [loop(0, -.026), loop(.012, -.009), loop(.05, 0), loop(.3), loop(.65), loop(1)]
    axis = lambda c: np.array([0, c[1] - YN, c[2] + .55])
    v, f = grid(outer, close=True)
    for q in wind(v, f, axis):
        n = np.cross(np.subtract(v[q[1]], v[q[0]]), np.subtract(v[q[2]], v[q[0]]))
        add_skin(hull, [v[i] for i in q], [tuple(range(len(q)))], lambda c: 'side' if abs(n[1]) > abs(n[2]) else 'bot')

    def clear(ring):
        """Moves the inner wall of the duct outwards to where it covers the fuselage."""
        out = []
        for x, y, z in ring:
            if y < YN and x < BLEND:
                ys_ = np.arange(y, YN, .01)
                body = ys_[box_body(x, ys_, z) < .075]
                y = body[-1] + .01 if len(body) else y
            out.append((x, y, z))
        return out
    inner = [loop(0, -.026), clear(loop(0, -.055, xa=.02)), clear(loop(0, -.075, xa=.08))] + [clear(loop(t, -.085)) for t in (.2, .3, .4, .5, .65, .8)]
    inner += [[(x, 1.40 + (y - 1.40) * .92, z * .92 - .03) for _, y, z in loop(1, -.07)] for x in (9.75, 10.25)]
    v, f = grid(inner, close=True)
    hull.add(v, wind(v, f, lambda c: -axis(c)), 'Duct')
    e_ = inner[-1]
    hull.add(e_, orient(e_, [tuple(range(len(e_)))], lambda c: np.array([-1, 0, 0])), 'Hot')
    for k in range(6):                               # slanted blocker vanes that hide the engine face
        y = .90 + .98 * k / 5
        b_ = lin(y, [1.66, 2.0], [-.80, -.40])
        box(hull, (10.0, y, (b_ - .15) / 2), (.40, .014, -.15 - b_), 'MetalDark')
    ramp = [[(x, y, z) for y in ls(.90, 1.90, 3)] for x, z in ((8.95, -.18), (9.2, -.27), (9.4, -.33), (9.7, -.25))]
    v, f = grid(ramp); hull.add(v, orient(v, f, lambda c: np.array([0, 0, -1])), 'Duct')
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
    f = [q for q in f if not all(v[i][1] < .60 and v[i][2] < 0 for i in q)]                 # the rear weapon bay runs on through there
    hull.add(v, orient(v, f, lambda c: np.array([1, 0, 0])), 'Hot')
    whole = pair(hull)
    sting = pair(sting.rest())
    for y in (-.2, 0, .2):                           # flare and chaff launchers
        for x in (18.35, 18.6):
            box(sting, (x, y, .168 - .05 * (x - 18.35)), (.19, .13, .10), 'MetalDark', .008)
    whole.extend(sting)
    build('Hull', whole, 'Airframe', 40)

    # ---------------------------------------------------------------- doors
    def height(pan, x, y):
        return min(pan.v, key=lambda p: math.dist(p[:2], (x, y)))[2]
    for sd in (1, -1):
        T, s = left_right(sd)
        za, zb = height(main_bay, 10.45, 2.45), height(main_bay, 12.85, 2.60)
        hinge_open(f'GearDoor_Main_{T}', flip((10.45, 2.452, za), s), (2.40, s * .15, zb - za), side_mesh(main_bay.slab(.025, 'Bay'), s), 'gear', 89, (0, s, .3))
        for n, pan, a, b, extra in (('Nose', nose_front, 4.04, 5.75, dict(recloses=True)), ('NoseSide', nose_side, 5.75, 6.14, None)):
            za, zb = height(pan, a, .28), height(pan, b, .28)
            hinge_open(f'GearDoor_{n}_{T}', flip((a, .282, za), s), (b - a, 0, zb - za), side_mesh(pan.slab(.020, 'Bay'), s), 'gear', 90, (0, s, -.5), extra)
        for k, (a, b) in BAYS.items():
            (a, _), (b, _) = BAY_DOORS[k][2:4]
            za, zb = height(bays[k], a, BAY_Y), height(bays[k], b, BAY_Y)
            hinge_open(f'WeaponDoor_{k}_{T}', flip((a, BAY_Y, za), s), (b - a, 0, zb - za), side_mesh(bays[k].slab(.025, 'Bay'), s), 'Airframe', 94, (0, s, -.5))

    hinge_open('GearDoor_NoseAft', (7.54, 0, height(nose_aft, 7.54, 0)), (0, -1, 0), nose_aft.slab(.020, 'Bay', skip_center=True).both(), 'gear', 15, (0, 0, -1))

    # ---------------------------------------------------------------- wings and tail
    tb = ('top', 'bot')
    G = .007
    WP = lambda y, x, sd: (x, y, wing_z(x, y) + sd * (wing_t(x, y) + .001))
    wing = Mesh()
    wing.extend(foil_panel(WP, [YR - .02, Y1 - G], wing_le, wing_te, 24, tb, le=True, ends=(False, True)))
    wing.extend(foil_panel(WP, [Y1 - G, Y0 - G], lambda y: hle(y) + G, wing_te, 18, tb, ends=(False, True)))
    wing.extend(foil_panel(WP, ls(Y0 - G, TIP, 18), lambda y: hle(y) + G, lambda y: hte(y) - G, 14, tb, ends=(False, True)))
    wing.extend(foil_panel(WP, ls(TIP + G, 7.265, 8), wing_le, wing_te, 14, tb, le=True))
    box(wing, (15.0, 7.25, wing_z(15, 7.25) + .004), (.22, .07, .05), 'NavL', .010)
    # quick-launch missile bays: long fairings with a triangular section under each wing root
    fair = fairing()                                     # station, lowest point across and down, inner and outer foot
    shell = Mesh()
    loft(shell, fair, 'Skin', uv='bot')
    foot, low_ = {p for q in fair for p in q[2:3]}, {p for q in fair for p in q[3:4]}
    outside = [len({shell.v[i] for i in q} & (foot | low_)) == len(q) for q in shell.f]          # this side is the door, cut from a sheet of its own
    shell.f, shell.m, shell.uv, shell.n = ([p for p, out in zip(w, outside) if not out] for w in (shell.f, shell.m, shell.uv, shell.n))
    wing.extend(shell)
    cover = Skin()
    cover.sheet([[tuple(np.array(q[2]) + (np.array(q[3]) - q[2]) * t) for t in ls(0, 1, 5)] for q in fair], lambda c: np.array([0, 1, -.8]), 'bot')
    (fa, fb, fc), (ra, rb, rc) = SIDE_ENDS
    side_door = merged(cover.cut([(fa[0], .2), fa, fb, fc, (fc[0], -1), (ra[0], -1), ra, rb, rc, (rc[0], .2)], 'xz'))
    wing.extend(cover.rest())
    # lining: roof close under the wing, inner wall and both ends
    lining = []
    for x in ls(8.38, 12.68, 24):
        d, c, a = (np.array(fairing_at(x, k)) for k in (2, 4, 5))
        lining.append([tuple(p) for p in (d + (0, -.012, -.006), a + (0, .014, -.006), c + (0, .016, .022))])
    v, f = grid(lining)
    wing.add(v, wind(v, f, lambda c: np.array([0, 1, -1])), 'Bay')
    for q, d in ((lining[0], 1), (lining[-1], -1)):
        wing.add(q, orient(q, [(0, 1, 2)], lambda c, d=d: np.array([d, 0, 0])), 'Bay')
    # slim fairings over the flap drives; the part behind the hinge moves with the flap
    drives = [Mesh(), Mesh()]
    for m, y, a, b, deep, r_ in ((drives[0], 3.90, 14.60, 16.0, .107, .15), (drives[1], 5.51, 14.75, 15.90, .080, .095)):
        for part, xs in ((wing, ls(a, hte(y) - .01, 7)), (m, ls(hte(y) + .02, b, 5))):
            q = []
            for x in xs:
                k = max(.03, lin(x, [a, a + .3, 15.3, b], [0, .5, 1, 0]))
                z = wing_z(x, y) - wing_t(x, y)
                q.append([(x, y - r_ * k, z + .02), (x, y + r_ * k, z + .02), (x, y + r_ * k, z), (x, y + .02 * k, z - deep * k), (x, y - .02 * k, z - deep * k), (x, y - r_ * k, z)])
            loft(part, q, 'Skin', uv='bot')

    FP = lambda q, x, sd: (x, FY + q * SC + sd * fin_t(x, q) * CC, FZ + q * CC - sd * fin_t(x, q) * SC)
    fu = ('fin', 'finR')
    fin = foil_panel(FP, [-.22, -.05, .1, .25, FS - G], fin_le, fin_te, 24, fu, le=True)
    fly = foil_panel(FP, ls(FS + G, FT, 16), fin_le, fin_te, 26, fu, le=True)
    foot = lambda q, x: (x, FY + q * SC, FZ + q * CC)
    # wedge under each fin, with a slanted scoop at its front end; its tail turns with the tailplane
    def wedge(x, z, yi, ya, yb, yo, rake=0, g=1.):
        zb = ZW(x) + .01
        m_, h = (yi + yo) / 2, z - zb
        return [(x + rake * k, m_ + (y - m_) * g, zb + k * h * (g if k else 1)) for y, k in ((yi, 0), (yi + (ya - yi) * .55, .62), (ya, .96), ((ya + yb) / 2, 1), (yb, .95), (yo + (yb - yo) * .45, .50), (yo, 0))]
    loft(fin, [wedge(*q) for q in ((13.95, .33, 2.45, 2.54, 2.69, 2.75, .36), (14.2, .365, 2.44, 2.54, 2.68, 2.77, .2), (14.6, .385, 2.42, 2.54, 2.68, 2.82), (15.0, .400, 2.36, 2.53, 2.71, 2.88), (16.0, .378, 2.33, 2.52, 2.71, 2.86),
                                   (17.0, .360, 2.33, 2.52, 2.68, 2.84), (17.45, .345, 2.36, 2.54, 2.66, 2.80))], 'Skin', (False, True), uv='fin')
    loft(fin, [wedge(13.95, .33, 2.45, 2.54, 2.69, 2.75, .36, .99), wedge(13.96, .33, 2.45, 2.54, 2.69, 2.75, .36, .86), wedge(14.25, .33, 2.45, 2.54, 2.69, 2.75, .36, .7)], 'Hot', (False, True), inward=True)
    SP = lambda y, x, sd: (x, y, stab_z(x, y, sd))
    stab = foil_panel(SP, [2.42, 2.50, 2.62, 2.8, 2.999, 3.001] + ls(3.2, 4.80, 9) + [4.92, 5.03, 5.14, 5.25], stab_front, stab_te, 22, tb, le=True)
    loft(stab, [wedge(*q) for q in ((17.47, .345, 2.36, 2.54, 2.66, 2.80), (18.0, .235, 2.41, 2.565, 2.63, 2.73), (18.4, .160, 2.46, 2.58, 2.62, 2.70), (18.8, .078, 2.52, 2.59, 2.61, 2.66), (19.15, -.03, 2.57, 2.595, 2.605, 2.63))], 'Skin', uv='fin')
    ys_ = ls(1.0, LV1, 60)
    hz = {sd: [edge_z(waist[0], y, sd > 0) for y in ys_] for sd in (1, -1)}      # the control's rear edge follows the body behind it

    def LP(y, x, sd):
        t = min(1, max(0, (x - lev_le(y)) / max(XH - lev_le(y), .01)))
        middle = lambda x: (root_up(x, y) + root_lo(x, y)) / 2
        own = lambda x: middle(x) + sd * max((root_up(x, y) - root_lo(x, y)) / 2, .004)      # the curves cross just ahead of the edge
        z, m = own(x) + (lin(y, ys_, hz[sd]) - own(XH)) * t, middle(x)
        return (x, y, float(m + (z - m) * min(1, (x - lev_le(y)) / .12)))        # both sides meet at the leading edge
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
    noz = petals(Mesh(), END + .28, YN, ZE, [(0, .604), (.10, .614), (.35, .592), (.63, .556), (.95, .474), (1.29, .386)], [(-.04, .50), (.30, .43), (.60, .375), (1.29, .368)], 18)
    noz.v = [(x, y + .048 * max(0, x - END - .3), z + .054 * max(0, x - END - .3)) for x, y, z in noz.v]          # the flaps point slightly up and outwards
    on_ball = lambda deg: (BALL * math.sin(math.radians(deg)), BALL * math.cos(math.radians(deg)))
    lathe(noz, (PIVOT, YN, ZE), (1, 0, 0), [on_ball(a) for a in ls(-23, 17.5, 10)], 'NozzleOuter', 48)
    v, f = tube_of([on_ball(-23), (.14, .50)])             # inside, from the ball to the first flap
    noz.add(v, orient(v, f, lambda c: -np.array([0, c[1] - YN, c[2] - ZE])), 'Hot')
    for sd in (1, -1):
        T, s = left_right(sd)
        w = Mesh().extend(side_mesh(wing, s))
        w.m = [('NavG' if s < 0 else 'NavR') if q == 'NavL' else q for q in w.m]
        build(f'Wing_{T}', w, 'Airframe', 40)
        p, q = SIDE_HINGE(8.41), SIDE_HINGE(12.65)
        hinge_open(f'WeaponDoor_Side_{T}', flip(p, s), flip(tuple(np.subtract(q, p)), s), side_mesh(side_door.slab(.015, 'Bay'), s), 'Airframe', 95, (0, s, 0))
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
        strip = lambda a, b, n, m: foil_panel(WP, ls(a, b, n), lambda y: hte(y) + G, wing_te, 8, tb, bulge=True).extend(m)
        control(f'Flaperon_{T}', (hte(Y0), Y0, wing_z(hte(Y0), Y0)), (hte(MIDY), MIDY, wing_z(hte(MIDY), MIDY)), strip(Y0 + G, MIDY - G, 13, drives[0]), 25, te)
        control(f'Aileron_{T}', (hte(MIDY), MIDY, wing_z(hte(MIDY), MIDY)), (hte(TIP), TIP, wing_z(hte(TIP), TIP)), strip(MIDY + G, TIP - G, 9, drives[1]), 25, te)
        control(f'LEFlap_{T}', (hle(Y1), Y1, wing_z(hle(Y1), Y1)), (hle(TIP), TIP, wing_z(hle(TIP), TIP)), foil_panel(WP, ls(Y1 + G, TIP - G, 16), wing_le, hle, 8, tb, le=True), 30, droop)
        control(f'Levcon_{T}', (XH, LV0, ZW(XH)), (XH, LV1, ZW(XH)), lev, 30, droop)
        control(f'Stabilator_{T}', (STAB_AXIS, 2.66, ZW(STAB_AXIS)), (STAB_AXIS, 5.0, ZW(STAB_AXIS)), stab, 25, te)
        control(f'Rudder_{T}', foot(FS, FIN_AXIS), foot(FT, FIN_AXIS), fly, 20, 'trailing edge right', up=(-1, 0, 0))
        m = Mesh(); tube(m, [(STAB_AXIS, 2.80, ZW(STAB_AXIS)), (STAB_AXIS, 3.04, ZW(STAB_AXIS))], [.026, .026], 'MetalDark', 12)
        build(f'StabShaft_{T}', side_mesh(m, s), 'Airframe')
        build(f'Engine_{T}', side_mesh(eng, s), 'Airframe', 40)
        control(f'Nozzle_{T}', (PIVOT, YN, ZE), (PIVOT, YN - 1, ZE), noz, 20, 'exhaust down')
        node(f'Exhaust_{T}', 'Airframe', flip((END + 1.57, YN + .06, ZE + .07), s))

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
    def plate(m, outline, thick, mat='GearWhite'):
        """Flat plate: a closed outline of points, extruded by the vector `thick`, centred on the outline."""
        t = np.array(thick, float)
        a, b = ([tuple(np.array(p) + k * t) for p in outline] for k in (-.5, .5))
        v, f = grid([a, b], close=True)
        c0 = np.mean(outline, axis=0)
        m.add(v, orient(v, f, lambda c: (c - c0) - t * np.dot(c - c0, t) / np.dot(t, t)), mat)
        for q, k in ((a, -1), (b, 1)):
            m.add(q, orient(q, [tuple(range(len(q)))], lambda c, k=k: t * k), mat)

    R = .445
    GP, AX = MAIN_PIVOT, (12.625, 2.58, -1.98 + R)
    LY = 2.27                                            # the leg hangs straight down inboard of its wheel
    mg = Mesh()
    lx = lambda z: 12.692 + .040 * (z + .05)
    leg = lambda z, dx=0, dy=0: (lx(z) + dx, LY + dy, z)
    tube(mg, [leg(-.165), leg(-.21), leg(-.50)], [.085, .105, .103], 'GearWhite', 18)
    tube(mg, [leg(-.49), leg(-.53)], [.112, .112], 'MetalDark', 18)
    tube(mg, [leg(-.51), leg(-1.02)], [.090, .088], 'GearWhite', 18)
    box(mg, leg(-1.045), (.20, .29, .09), 'GearWhite', .02)                 # collar with lugs to both sides
    tube(mg, [leg(-1.09), leg(-1.17)], [.095, .092], 'GearWhite', 18)
    tube(mg, [leg(-1.16), leg(-1.40)], [.063, .063], 'Chrome', 16)
    box(mg, leg(-1.475), (.19, .17, .26), 'GearWhite', .03)                 # fork block with the axle
    tube(mg, [(AX[0], LY, AX[2]), (AX[0], AX[1] - .03, AX[2])], [.062, .055], 'GearWhite', 14)
    lathe(mg, (AX[0], AX[1] - .165, AX[2]), (0, 1, 0), [(0, .06), (0, .20), (.055, .20), (.055, .06)], 'MetalDark', 22)
    for w in (-.055, .055):                              # torque links ahead of the leg
        plate(mg, [(12.60, LY + w, -1.10), (12.43, LY + w, -1.13), (12.365, LY + w * .8, -1.25), (12.40, LY + w * .8, -1.27), (12.60, LY + w, -1.18)], (0, .024, 0))
        plate(mg, [(12.36, LY + w * .5, -1.245), (12.40, LY + w * .5, -1.235), (12.58, LY + w * .7, -1.40), (12.58, LY + w * .7, -1.48), (12.37, LY + w * .5, -1.29)], (0, .024, 0))
    for x, z, r_ in ((12.385, -1.258, .022), (12.57, -1.135, .024), (12.57, -1.44, .024)):
        tube(mg, [(x, LY - .075, z), (x, LY + .075, z)], [r_, r_], 'MetalDark', 10)
    for w in (-.055, .055):                              # lugs of the drag brace
        plate(mg, [(12.61, LY + w, -.93), (12.525, LY + w, -.965), (12.525, LY + w, -1.035), (12.61, LY + w, -1.06)], (0, .022, 0))
    tube(mg, [leg(-.25, .03, .105), leg(-.6, .03, .105), leg(-1.0, .06, .10), leg(-1.25, .10, .07), leg(-1.45, .09, .08)], [.011] * 5, 'Rubber', 6)
    tube(mg, [leg(-.25, .10, 0), leg(-.95, .10, 0)], [.009, .009], 'Chrome', 6)
    mw = Mesh(); wheel(mw, AX, R, .24, .235, 10)

    r = .275
    NP, NA = NOSE_PIVOT, (6.38, 0, -1.98 + r)            # the twin wheels sit behind the leg on a trailing arm
    ng = Mesh()
    at = lambda z, dx=0, dy=0: (6.10 + .012 * (-z) + dx, dy, z)
    tube(ng, [at(.03), at(-.35), at(-.70)], [.078, .082, .080], 'GearWhite', 18)
    tube(ng, [(NP[0], -.285, NP[2]), (NP[0], .285, NP[2])], [.042, .042], 'GearWhite', 14)
    for sg_ in (1, -1):
        tube(ng, [(NP[0], sg_ * .235, NP[2] - .01), at(-.50, 0, sg_ * .05)], [.036, .032], 'GearWhite', 12)      # V struts to the pivots
        tube(ng, [(NP[0], sg_ * .235, NP[2]), (NP[0], sg_ * .285, NP[2])], [.055, .055], 'MetalDark', 14)
    box(ng, at(-.72), (.22, .22, .085), 'GearWhite', .02)
    tube(ng, [at(-.75), at(-1.24)], [.084, .080], 'GearWhite', 18)
    tube(ng, [at(-1.22), at(-1.27)], [.092, .092], 'MetalDark', 18)
    tube(ng, [at(-1.25), at(-1.55)], [.048, .048], 'Chrome', 16)
    tube(ng, [(5.90, .14, -.94), (6.34, .14, -1.015)], [.050, .050], 'GearWhite', 16)              # steering cylinder beside the leg
    for q in ((5.89, .14, -.938), (6.33, .14, -1.013)):
        tube(ng, [q, (q[0] + .022, .14, q[2] - .004)], [.056, .056], 'MetalDark', 16)
    box(ng, (6.10, .075, -.97), (.12, .10, .10), 'GearWhite', .015)
    # links forward to the head of the trailing arm, and the arm itself
    HX, HZ = 5.885, -1.365
    arm = Mesh()
    for w in (-.052, .052):
        plate(ng, [(6.09, w, -1.13), (6.09, w, -1.23), (HX, w, HZ - .035), (HX - .03, w, HZ), (HX, w, HZ + .035)], (0, .022, 0))
    tube(ng, [(HX, -.07, HZ), (HX, .07, HZ)], [.030, .030], 'MetalDark', 12)
    arc = ((HX, HZ, .034), (5.905, -1.47, .042), (5.975, -1.565, .046), (6.09, -1.632, .048), (6.23, -1.678, .046), (6.38, -1.705, .044))
    loft(arm, [[(x + n_[0] * b * w, y, z + n_[1] * b * w) for y, b in ((-.036, -1), (.036, -1), (.036, 1), (-.036, 1))] for (x, z, w), n_ in zip(arc, ((-1, 0), (-.97, -.24), (-.6, -.8), (-.32, -.95), (-.16, -.98), (-.1, -1)))], 'GearWhite')
    box(arm, (6.10, 0, -1.565), (.17, .125, .15), 'GearWhite', .025)          # foot of the spring leg
    tube(arm, [(NA[0], -.13, NA[2]), (NA[0], .13, NA[2])], [.034, .034], 'MetalDark', 12)
    for y, z in ((.07, -.60), (-.02, -.80)):            # landing lights, one above the other
        x = 6.02
        tube(ng, [(x, y, z), (x - .085, y, z)], [.040, .072], 'MetalDark', 18, (True, False))
        lathe(ng, (x - .088, y, z), (-1, 0, 0), [(-.018, .067), (.005, .043), (.011, 0)], 'LandingLight', 18)
    guard = [[(NA[0] + (r + .020) * math.cos(a), y, NA[2] + (r + .020) * math.sin(a)) for y in (-.225, .225)] for a in ls(math.radians(-22), math.radians(42), 9)]
    v, f = grid(guard)                                   # mud guard behind the twin wheels
    arm.add(v, orient(v, f, lambda c: np.array([1, 0, .2])), 'GearWhite')
    arm.add([(p[0] - .010, p[1], p[2]) for p in v], orient(v, f, lambda c: np.array([-1, 0, -.2])), 'MetalDark')
    tube(arm, [NA, (NA[0] + r + .02, 0, NA[2] + .05)], [.022, .016], 'GearWhite', 8)
    tube(ng, [at(-.25, .085, .03), at(-.70, .125, .03), at(-1.2, .095, .03), (6.13, .06, -1.42)], [.010] * 4, 'Rubber', 6)
    nw = Mesh()
    for sg_ in (1, -1):
        wheel(nw, (NA[0], sg_ * .122, NA[2]), r, .150, .165, 8)
    for sd in (1, -1):
        T, s = left_right(sd)
        n = f'Gear_Main_{T}'
        ax = flip(MAIN_AXIS, s) if s > 0 else (-MAIN_AXIS[0], MAIN_AXIS[1], -MAIN_AXIS[2])
        hinge_open(n, flip(GP, s), ax, side_mesh(mg, s), 'gear', MAIN_SWING, (-1, -.3 * s, .8))
        track_leg(n)
        folding_brace(n, flip((11.45, 2.0, .25), s), flip((12.55, LY, -1.0), s), (0, -s, 1), .030)
        piston(n, flip((12.80, 1.80, -.175), s), flip(leg(-.41, 0, -.11), s), .030, tag='Side')
        node(f'Wheel_Main_{T}_axle', n, flip(AX, s), (0, -1, 0))
        build(f'Wheel_Main_{T}', side_mesh(mw, s), f'Wheel_Main_{T}_axle')
    hinge_open('Gear_Nose', NP, (0, -1, 0), ng, 'gear', NOSE_SWING, (-1, 0, .3))
    track_leg('Gear_Nose')
    piston('Gear_Nose', (7.34, 0, -.30), at(-.67, .10), .036, reach=(.70, .90))
    hinge_open('Gear_Nose_Arm', (HX, 0, HZ), (0, -1, 0), arm, 'Gear_Nose', NOSE_DROOP, (0, 0, -1))          # without the jet's weight on it the arm hangs lower
    track_leg('Gear_Nose_Arm')
    node('Wheel_Nose_axle', 'Gear_Nose_Arm', NA, (0, -1, 0)); build('Wheel_Nose', nw, 'Wheel_Nose_axle')

    # ---------------------------------------------------------------- four radar missiles in the bays, shown when the doors are open
    long_ = missile(3.60, .10, .55, (1.35, .55, .40, .09, .10), (3.20, .10, .10, .17, .02), 'MissileBody', 'MissileNose', None)
    for k, (a, b) in BAYS.items():
        for sd in (1, -1):
            T, s = left_right(sd)
            p = ((a + b) / 2 - 1.8, .240 * s, -.215)
            node(f'Store_{k}_{T}_rail', 'Airframe', p)
            build(f'Store_{k}_{T}', long_.moved(lambda q: (q[0] + p[0], q[1] + p[1], q[2] + p[2])), f'Store_{k}_{T}_rail')

    # a short missile in each side bay, lying along the fairing
    short = missile(2.75, .080, .34, (.50, .16, .08, .020, .06), (2.45, .22, .14, .022, .06), 'MissileBody', 'MissileNose', None)
    p, q = np.array((9.20, 2.660, -.205)), np.array((11.95, 2.834, -.274))
    for sd in (1, -1):
        T, s = left_right(sd)
        node(f'Store_Side_{T}_rail', 'Airframe', flip(tuple(p), s))
        build(f'Store_Side_{T}', side_mesh(short.moved(lambda c: tuple(p + (q - p) * c[0] / 2.75 + (0, c[1], c[2]))), s), f'Store_Side_{T}_rail')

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
    blob(ft, (20.09, 0, -.007), (.03, .03, .03), 'NavR', 8, 5)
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
