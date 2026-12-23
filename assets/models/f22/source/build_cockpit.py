"""Builds the detailed F-22 cockpit used by the in-flight cockpit view. Usage: python build_cockpit.py out.glb

The model's origin is the pilot's eye. Layout follows published facts and public-domain USAF photos (among them the
National Museum of the USAF's "Lockheed Martin F-22A Raptor cockpit" on Wikimedia Commons): one 8 x 8 inch
display, three 6.25 inch displays around it, two 3 x 4 inch displays beside the control panel under the HUD,
side stick right, two throttles left, one-piece canopy without a bow."""
import json
import math
import os
import struct
import sys
import bpy
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image, ImageDraw, ImageFont
import kit
import shape as S
from kit import Mesh, box, build, grid, loft, node, orient, tube

EYE = (4.22, 0, 1.12)                       # design frame: aft of the nose, left, up
kit.B = lambda p: Vector((p[1], p[0] - EYE[0], p[2] - EYE[2]))
SIZE = 2048
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
ls = lambda a, b, n: [float(v) for v in np.linspace(a, b, n)]

# ================================================================= painted atlas: plain colours and lettered panels
# name: (sRGB, roughness, metallic)
SWATCH = {
    'black': ((22, 23, 24), .82, 0), 'panel': ((44, 46, 48), .62, 0), 'console': ((52, 54, 56), .66, 0), 'bezel': ((24, 25, 27), .5, 0),
    'button': ((206, 208, 206), .5, 0), 'hood': ((19, 19, 20), .95, 0), 'wall': ((74, 78, 80), .75, 0), 'floor': ((33, 34, 35), .85, 0),
    'rail': ((46, 48, 50), .6, 0), 'metal': ((150, 152, 154), .38, .9), 'steel': ((92, 95, 98), .45, .8), 'rubber': ((17, 17, 18), .75, 0),
    'cushion': ((74, 80, 72), .95, 0), 'edge': ((74, 88, 108), .75, 0), 'seat': ((108, 118, 128), .6, 0), 'lamp': ((205, 48, 30), .35, 0), 'strap': ((92, 90, 74), .9, 0), 'yellow': ((214, 170, 28), .55, 0), 'red': ((150, 28, 22), .5, 0),
    'white': ((205, 207, 204), .6, 0), 'grip': ((30, 31, 33), .6, 0), 'green': ((70, 92, 60), .6, 0), 'seal': ((40, 38, 34), .7, 0),
}
RECT = {'icp': (0, 0, 620, 500), 'stripe': (1280, 0, 1536, 64), 'warn': (1280, 80, 1660, 230)}
CONSOLE = [f'c{i}' for i in range(10)]
for i, n in enumerate(CONSOLE):
    RECT[n] = ((i % 5) * 408, 860 + (i // 5) * 408, (i % 5) * 408 + 400, 1260 + (i // 5) * 408)
names = list(SWATCH)
swatch_uv = lambda n: ((names.index(n) * 64 + 32) / SIZE, 1 - (SIZE - 32) / SIZE)

# Side console panels: title and rows of controls. Letters pick the control: k knob, t toggle, b button, r rotary, g guarded switch.
PANELS = {
    'c0': ('THROTTLE', ['  ', '  ']), 'c1': ('EXT LIGHTS', ['tkt', 'krk']), 'c2': ('ENGINE', ['g g', 'ttt']), 'c3': ('FUEL', ['r t', 'bbb']), 'c4': ('APU / EPU', ['g t', ' r ']),
    'c5': ('INT LIGHTS', ['kkk', 'kkk']), 'c6': ('ENVIRONMENT', ['r r', 'ttt']), 'c7': ('OXYGEN', [' r ', 'ttt']), 'c8': ('COMM', ['bbb', 'krk']), 'c9': ('SEAT / HEAD', ['r g', 't t']),
}
TAGS = 'OFF ON AUTO NORM TEST MAN HI LO ARM BIT L R FWD AFT INT EXT DIM BRT'.split()
OFF = 'OFF'
rng = np.random.default_rng(22)


def spots(name):
    """Control centres on a console panel, as fractions from its top left."""
    out = []
    for j, row in enumerate(PANELS[name][1]):
        for i, k in enumerate(row):
            if k != ' ':
                out.append((k, (i + .5) / len(row) * .86 + .07, .34 + j * .38))
    return out


def paint():
    rng = np.random.default_rng(5)
    im = Image.new('RGB', (SIZE, SIZE), SWATCH['panel'][0]); d = ImageDraw.Draw(im)
    F = lambda n: ImageFont.truetype(FONT, n)
    W, DIM = (206, 212, 208), (150, 156, 152)
    mid = lambda x, y, s, n, c=W: d.text((x, y), s, font=F(n), fill=c, anchor='mm')

    def screws(x0, y0, x1, y1, m=20):
        for x in (x0 + m, x1 - m):
            for y in (y0 + m, y1 - m):
                d.ellipse((x - 9, y - 9, x + 9, y + 9), fill=(92, 94, 96)); a = rng.random() * 3
                d.line((x - 7 * math.cos(a), y - 7 * math.sin(a), x + 7 * math.cos(a), y + 7 * math.sin(a)), fill=(30, 30, 30), width=3)
    x0, y0, x1, y1 = RECT['icp']
    d.rectangle(RECT['icp'], fill=(20, 21, 22))
    for i, t in enumerate(('COM1  305.000', 'COM2  243.000', 'TCN   22X', 'IFF   ON', 'WPT   04')):
        d.rectangle((330, 108 + i * 72, 560, 164 + i * 72), fill=(9, 34, 14)); d.text((340, 136 + i * 72), t, font=F(27), fill=(120, 240, 90), anchor='lm')
    for i in range(-2, 12):
        d.polygon([(1280 + i * 40, 64), (1300 + i * 40, 64), (1340 + i * 40, 0), (1320 + i * 40, 0)], fill=(16, 16, 16))
    px = im.load()
    for x in range(1280, 1536):
        for y in range(64):
            if px[x, y] != (16, 16, 16):
                px[x, y] = (214, 170, 28)
    d.rectangle(RECT['warn'], fill=(150, 28, 22)); mid(1470, 128, 'DANGER', 58); mid(1470, 192, 'EJECTION SEAT', 34)
    for n in CONSOLE:
        x0, y0, x1, y1 = RECT[n]; d.rectangle((x0, y0, x1, y1), fill=SWATCH['console'][0]); screws(x0, y0, x1, y1, 18)
        d.rectangle((x0, y0, x1, y1), outline=(28, 29, 30), width=5); mid((x0 + x1) / 2, y0 + 34, PANELS[n][0], 30)
        d.line((x0 + 50, y0 + 58, x1 - 50, y0 + 58), fill=DIM, width=2)
        for k, u, v in spots(n):
            x, y = x0 + u * 400, y0 + v * 400
            if k in 'kr':
                R = 40 if k == 'k' else 54
                for i in range(9):
                    a = math.radians(-225 + i * 33.75); d.line((x + R * math.cos(a), y + R * math.sin(a), x + (R + 11) * math.cos(a), y + (R + 11) * math.sin(a)), fill=W, width=3)
                mid(x, y + R + 22, TAGS[rng.integers(len(TAGS))], 21, DIM)
            elif k in 'tg':
                mid(x, y - 48, TAGS[rng.integers(8)], 22); mid(x, y + 52, OFF, 22, DIM)
            else:
                mid(x, y + 44, TAGS[rng.integers(8, len(TAGS))], 21)
    a = np.asarray(im, np.float32)
    speck = np.asarray(Image.fromarray((rng.random((512, 512)) * 255).astype(np.uint8)).resize((SIZE, SIZE), Image.BICUBIC), np.float32) / 255
    a = a * (.94 + .12 * speck[..., None])
    im = Image.fromarray(a.clip(0, 255).astype(np.uint8)); d = ImageDraw.Draw(im)
    mr = Image.new('RGB', (SIZE, SIZE), (255, 160, 0)); dm = ImageDraw.Draw(mr)
    for i, n in enumerate(names):
        c, r, m = SWATCH[n]; b = (i * 64, SIZE - 64, i * 64 + 63, SIZE - 1); d.rectangle(b, fill=c); dm.rectangle(b, fill=(255, int(r * 255), int(m * 255)))
    im.save('cockpit_base.png'); im.save('cockpit_base.jpg', quality=90); mr.resize((1024, 1024), Image.NEAREST).save('cockpit_mr.png')


# ================================================================= geometry
class Plane:
    """A flat panel seen by the pilot: r to the right, h up along it, n out toward the pilot."""

    def __init__(self, at, right, up):
        self.o, self.r, self.h = Vector(at), Vector(right).normalized(), Vector(up).normalized()
        self.n = self.h.cross(self.r).normalized()
        self.R = Matrix((self.r, self.h, self.n)).transposed()

    def at(self, r, h, n=0):
        return self.o + self.r * r + self.h * h + self.n * n

    def box(self, m, r, h, n, w, hh, d, mat, bevel=.003, turn=0):
        """Box standing on the plane at height n."""
        R = self.R @ Matrix.Rotation(turn, 3, 'Z') if turn else self.R
        if self.R.determinant() < 0:
            R = R @ Matrix.Diagonal((1, 1, -1))
        return box(m, tuple(self.at(r, h, n + d / 2)), (w, hh, d), mat, bevel, R)

    def face(self, m, r, h, n, w, hh, uv, mat='Cockpit'):
        """Rectangle with a picture. uv is an atlas rectangle name, or None for 0..1."""
        q = [tuple(self.at(r + a * w / 2, h + b * hh / 2, n)) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        x0, y0, x1, y1 = [v / SIZE for v in RECT[uv]] if uv else (0, 0, 1, 1)

        def f(x, y, z):
            p = Vector((x, y, z)) - self.at(r, h, n)
            return (x0 + (x1 - x0) * (p.dot(self.r) / w + .5), 1 - (y0 + (y1 - y0) * (.5 - p.dot(self.h) / hh)))
        m.add(q, orient(q, [(0, 1, 2, 3)], lambda c: np.array(self.n)), mat, f)

    def tube(self, m, pts, radii, mat, n=12):
        return tube(m, [tuple(self.at(*p)) for p in pts], radii, mat, n)


def display(P, m, r, h, w, hh, name, bez=.026, keys=(5, 5)):
    """Black frame, square white keys all round, two corner knobs, and the glass itself, which the game draws on."""
    W, H = w + 2 * bez, hh + 2 * bez
    P.box(m, r, h, 0, W, H, .024, 'bezel', .006)
    for sr, sh, a, b in ((0, 1, w + .012, .006), (0, -1, w + .012, .006), (1, 0, .006, hh + .012), (-1, 0, .006, hh + .012)):
        P.box(m, r + sr * (w / 2 + .003), h + sh * (hh / 2 + .003), .023, a, b, .004, 'black', .0015)
    P.face(m, r, h, .0245, w, hh, None, name)
    k = .0125
    for s in (-1, 1):
        for i in range(keys[1]):
            P.box(m, r + s * (w / 2 + bez * .56), h + (i - (keys[1] - 1) / 2) * hh * .72 / (keys[1] - 1), .023, k, k, .006, 'button', .0018)
        for i in range(keys[0]):
            P.box(m, r + (i - (keys[0] - 1) / 2) * w * .66 / (keys[0] - 1), h + s * (hh / 2 + bez * .56), .023, k, k, .006, 'button', .0018)
        c = (r + s * (W / 2 - .012), h + H / 2 - .014)
        P.tube(m, [(*c, .023), (*c, .036), (*c, .038)], [.0085, .0078, .006], 'steel', 12)


def control(P, m, k, r, h):
    if k == 'k':
        P.tube(m, [(r, h, 0), (r, h, .004), (r, h, .0045), (r, h, .015), (r, h, .017)], [.0115, .0115, .0085, .0078, .006], 'rubber', 14); P.box(m, r, h + .003, .0165, .0016, .008, .001, 'white', 0)
    elif k == 'r':
        P.tube(m, [(r, h, 0), (r, h, .006)], [.017, .016], 'rubber', 18); P.box(m, r, h, .006, .008, .03, .012, 'rubber', .003, rng.random() * 1.6 - .8)
    elif k in 'tg':
        P.tube(m, [(r, h, 0), (r, h, .005)], [.007, .006], 'steel', 10); s = 1 if rng.random() < .6 else -1
        P.tube(m, [(r, h, .004), (r, h + s * .006, .018), (r, h + s * .0075, .022)], [.0022, .0032, .002], 'metal', 8)
        if k == 'g':
            for q in (-1, 1):
                P.box(m, r + q * .0115, h, 0, .003, .034, .022, 'red', .001)
    elif k == 'b':
        P.box(m, r, h, 0, .021, .019, .007, 'button', .002)


def consoles(m, side_stick=True):
    """Side consoles with their control panels, throttle rails and arm rests."""
    for s, first in ((1, 0), (-1, 5)):
        x0, x1, yc, w, z = 3.50, 4.80, .385, .185, .50
        box(m, ((x0 + x1) / 2, s * yc, z - .11), (x1 - x0, w, .22), 'console', .010)
        box(m, ((x0 + x1) / 2, s * (yc - w / 2 - .004), z - .11), (x1 - x0 - .04, .012, .2), 'panel', .004)
        order = [0, 1, 2, 3, 4] if s > 0 else [0, 1, 2, 3, 4]
        x = x0 + .015
        for k, i in enumerate(order):
            ln = .40 if (s > 0 and k == 0) else .20
            n = CONSOLE[first + i]
            if s < 0 and k == 1 and side_stick:
                x += .20                            # room for the side stick
            C = Plane((x + ln / 2, s * yc, z + .001), (0, -1, 0), (-1, 0, 0))
            C.box(m, 0, 0, -.004, w - .012, ln - .006, .008, 'console', .002)
            if n == 'c0':
                C.face(m, 0, 0, .0045, w - .02, ln - .014, None, 'black_')
            else:
                C.face(m, 0, 0, .0045, w - .016, ln - .010, n)
                for kk, u, vv in spots(n):
                    PP = Plane(C.at(0, 0, .0045), C.r, C.h); control(PP, m, kk, (u - .5) * (w - .016), (.5 - vv) * (ln - .010))
            x += ln
    m.m = ['black' if t == 'black_' else t for t in m.m]
    # throttle quadrant rails and arm rests
    for y in (.335, .385, .435):
        box(m, (3.715, y, .512), (.36, .012, .016), 'steel', .003)
    box(m, (4.30, .385, .53), (.26, .10, .035), 'rubber', .014)
    if not side_stick:
        return
    box(m, (4.36, -.385, .545), (.30, .10, .05), 'rubber', .018)
    box(m, (3.84, -.385, .515), (.15, .13, .03), 'panel', .01); tube(m, [(3.84, -.385, .525), (3.84, -.385, .56)], [.040, .024], 'rubber', 16)


def pedals(m):
    """Rudder pedals."""
    for s in (-1, 1):
        R = Matrix.Rotation(math.radians(38), 3, 'Y')
        box(m, (3.02, s * .205, .27), (.02, .11, .19), 'steel', .006, R); box(m, (3.06, s * .205, .17), (.03, .02, .16), 'metal', .004)
        for k in range(4):
            box(m, tuple(Vector((3.02, s * .205, .27)) + R @ Vector((.012, 0, -.06 + k * .04))), (.008, .095, .008), 'rubber', .002, R)


def seat(m):
    """Ejection seat."""
    lean = Matrix.Rotation(math.radians(17), 3, 'Y')
    box(m, (4.36, 0, .27), (.56, .44, .24), 'black', .02); box(m, (4.33, 0, .425), (.48, .37, .085), 'cushion', .035); box(m, (4.18, 0, .43), (.12, .34, .07), 'cushion', .03)
    box(m, (4.70, 0, .70), (.10, .37, .52), 'cushion', .035, lean); box(m, (4.80, 0, .74), (.15, .46, .84), 'seat', .02, lean)
    box(m, (4.84, 0, 1.08), (.15, .29, .20), 'black', .03, lean); box(m, (4.765, 0, 1.075), (.05, .24, .15), 'cushion', .022, lean)
    for s in (-1, 1):
        tube(m, [(4.70, s * .235, .25), (5.00, s * .235, 1.22)], [.017, .017], 'steel', 10)
        box(m, (4.93, s * .165, 1.17), (.12, .045, .13), 'steel', .012, lean)
        box(m, (4.34, s * .235, .40), (.50, .045, .13), 'seat', .014)
        tube(m, [(4.74, s * .10, .98), (4.62, s * .12, .80), (4.60, s * .13, .62), (4.52, s * .10, .50)], [.020, .020, .020, .016], 'strap', 8); box(m, (4.60, s * .127, .70), (.02, .05, .05), 'metal', .005, lean)
        tube(m, [(4.25, s * .232, .455), (4.235, s * .222, .545), (4.19, s * .217, .575), (4.13, s * .217, .570), (4.095, s * .222, .530), (4.10, s * .232, .455)], [.0135] * 6, 'yellow', 10)
        for xx in (4.145, 4.165, 4.185):
            box(m, (xx, s * .217, .5735), (.008, .029, .029), 'black', .003)
    tube(m, [(4.05, -.06, .455), (4.02, -.05, .50), (4.015, 0, .515), (4.02, .05, .50), (4.05, .06, .455)], [.008] * 5, 'yellow', 8)


def make():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    node('CockpitView', None, EYE)
    m = Mesh()

    # ---- tub, canopy rail
    can_o = [(2.36, 0), (2.80, .455), (3.25, .515), (5.02, .575), (5.34, .50), (5.80, 0)]
    can_i = [(2.47, 0), (2.845, .40), (3.27, .462), (5.0, .515), (5.27, .455), (5.66, 0)]

    def run(poly, n=9):
        return [(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) for a, b in zip(poly, poly[1:]) for t in ls(0, 1, n)[:-1]] + [poly[-1]]
    outer, inner = run(can_o), run(can_i)
    for s in (1, -1):
        rows = []
        for (x, y), (xi, yi) in zip(outer, inner):
            z = S.top(x, y); xx = min(max(x, 2.72), 5.5)
            rows.append([(x, s * y, z - .012), (xi, s * yi * .97, z - .035), (xi, s * yi * .955, z - .075), (xx, s * min(y, .50) * .97, min(z - .13, .60)), (xx, s * min(y, .50) * .93, .34), (xx, s * min(y, .47) * .9, .06)])
        for i, mat in enumerate(('rail', 'rail', 'wall', 'wall', 'wall')):
            v, f = grid([[r[i] for r in rows], [r[i + 1] for r in rows]]); m.add(v, orient(v, f, lambda c: np.array([4.1 - c[0], -c[1] * 4, .5 if i < 2 else 0])), mat)
        for x in (3.62, 4.05, 4.62):               # canopy latches and ribs
            y = np.interp(x, [3.25, 5.02], [.515, .575]); z = S.top(x, y) - .058; y = np.interp(x, [3.27, 5.0], [.462, .515]) * .955 - .008
            box(m, (x, s * y, z), (.055, .016, .026), 'bezel', .005); tube(m, [(x - .018, s * (y - .008), z), (x + .022, s * (y - .018), z - .006)], [.0045, .0035], 'steel', 8)
        for x in ls(3.3, 5.1, 10):
            y = min(np.interp(x, [2.8, 3.25, 5.02], [.455, .515, .575]), .50) * .955; box(m, (x, s * y, .47), (.022, .02, .26), 'panel', .003)
        tube(m, [(3.25, s * .455, .56), (3.9, s * .462, .60), (4.9, s * .468, .60)], [.011] * 3, 'black', 8)
    v = [(2.7, -.45, .06), (5.5, -.45, .06), (5.5, .45, .06), (2.7, .45, .06)]
    m.add(v, orient(v, [(0, 1, 2, 3)], lambda c: np.array([0, 0, 1])), 'floor')
    for x, d, zt in ((2.72, 1, .60), (5.5, -1, .74)):
        v = [(x, -.45, .06), (x, .45, .06), (x, .45, zt), (x, -.45, zt)]; m.add(v, orient(v, [(0, 1, 2, 3)], lambda c: np.array([d, 0, 0])), 'black')

    # ---- main instrument panel
    P = Plane((3.40, 0, .58), (0, -1, 0), (-math.sin(math.radians(13)), 0, math.cos(math.radians(13))))
    edge = [(-.41, .06), (-.355, .215), (-.24, .262), (.24, .262), (.355, .215), (.41, .06), (.41, -.17), (.30, -.21), (.145, -.21), (.145, -.335), (-.145, -.335), (-.145, -.21), (-.30, -.21), (-.41, -.17)]
    fr, bk = [tuple(P.at(r, h)) for r, h in edge], [tuple(P.at(r, h, -.05)) for r, h in edge]
    parts = [(0, 1, 2, 3, 4, 5, 6, 7, 12, 13), (8, 9, 10, 11), (7, 8, 11, 12)]
    m.add(fr, orient(fr, parts, lambda c: np.array(P.n)), 'panel')
    v, f = grid([fr, bk], close=True); m.add(v, orient(v, f, lambda c: np.array(c) - np.array(P.at(0, -.02))), 'panel')
    display(P, m, 0, -.022, .2032, .2032, 'ScreenMain', .028, (5, 6))
    turn = math.radians(13)                                             # the outer displays face the pilot
    for sg, side, upper in ((-1, 'ScreenLeft', 'ScreenUpLeft'), (1, 'ScreenRight', 'ScreenUpRight')):
        c = P.at(sg * .243, .010, .012); A = Plane(tuple(c), P.r * math.cos(turn) + P.n * sg * math.sin(turn), P.h)
        display(A, m, 0, 0, .159, .159, side); display(A, m, sg * -.012, .164, .102, .076, upper, .020, (4, 3))
    # integrated control panel, standing out under the HUD: keys on the left, five lines of green text on the right
    I = Plane(tuple(P.at(0, .176, .045)), (0, -1, 0), (-math.sin(math.radians(26)), 0, math.cos(math.radians(26))))
    I.box(m, 0, 0, -.07, .188, .132, .07, 'bezel', .006); I.face(m, 0, 0, .0004, .180, .126, 'icp')
    key = lambda r, h, w=.0125: I.box(m, r, h, 0, w, .0125, .006, 'button', .002)
    for j in range(4):
        for i in range(4):
            key(-.076 + i * .0182, .024 - j * .0205)
        I.tube(m, [(.000, .024 - j * .0205, 0), (.000, .024 - j * .0205, .007)], [.0062, .0056], 'button', 12)
    for i in range(9):
        key(-.076 + i * .019, .049)
    for j in range(3):
        key(.081, .022 - j * .022)
    for sg in (-1, 1):                                                  # guarded red warning lights
        P.box(m, sg * .137, .236, .05, .056, .032, .024, 'steel', .003)
        for q in (-1, 1):
            P.box(m, sg * .137 + q * .0125, .236, .074, .021, .020, .004, 'lamp', .002)
        tube(m, [tuple(P.at(sg * .108, .212, .04)), tuple(P.at(sg * .108, .212, .066))], [.011, .009], 'rubber', 14)
    for s in (-1, 1):                                                   # small round air vents
        P.tube(m, [(s * .325, .165, 0), (s * .325, .165, .014)], [.024, .021], 'black', 18); P.tube(m, [(s * .325, .165, .0145), (s * .325, .165, .0155)], [.016, .016], 'bezel', 18)
    # lower display on the pedestal, tilted up to the pilot
    Q = Plane((3.505, 0, .245), (0, -1, 0), (-math.sin(math.radians(33)), 0, math.cos(math.radians(33))))
    Q.box(m, 0, 0, -.16, .215, .215, .16, 'panel', .008); display(Q, m, 0, .002, .159, .159, 'ScreenLow')

    # ---- glare shield: a deep hood whose cheeks wrap down beside the outer displays, with a blue-grey rubber edge
    def hood(x, w, z, low, back=0.0):
        """Cross-section from the left cheek's foot over the top to the right one's. The cheeks sweep back toward the pilot less."""
        pts = [(-w * .985, low), (-w * 1.0, low + (z - low) * .45), (-w * .985, z - .105), (-w * .93, z - .055), (-w * .80, z - .022), (-w * .55, z - .006), (-w * .28, z), (0, z + .002)]
        pts += [(-a, b) for a, b in pts[-2::-1]]
        return [(x - back * max(0, (z - .06 - b) / (z - low)), a, b) for a, b in pts]
    rows = [hood(2.70, .30, .66, .60), hood(2.95, .385, .775, .62), hood(3.20, .425, .850, .56), hood(3.42, .440, .885, .50), hood(3.52, .442, .886, .47, .10)]
    v, f = grid(rows); m.add(v, orient(v, f, lambda c: np.array([0, c[1] * 3, 1 if c[2] > .74 else 0])), 'hood')
    inner = [[(x - i * .10 - .004, y * (.965 - .01 * i), z - .016 if z > .7 else z) for x, y, z in rows[-1]] for i in range(3)]
    v, f = grid(inner); m.add(v, orient(v, f, lambda c: np.array([0, -c[1] * 3, -1 if c[2] > .74 else 0])), 'black')
    v, f = grid([rows[-1], inner[0]]); m.add(v, orient(v, f, lambda c: np.array([1, 0, 0])), 'edge')
    tube(m, [((a[0] + c[0]) / 2 + .003, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2) for a, c in zip(rows[-1], inner[0])], [.0095] * len(inner[0]), 'edge', 8)
    for s in (-1, 1):
        tube(m, [(3.05, s * .30, .80), (3.05, s * .30, .845), (3.24, s * .30, .868), (3.24, s * .30, .83)], [.008] * 4, 'black', 8)

    # ---- head-up display: projector, posts and combiner glass
    H0, H1, HW = (3.150, .895), (3.410, 1.225), .165       # the game's cockpit.ts holds the same numbers
    box(m, (3.19, 0, .865), (.34, .29, .055), 'black', .014); box(m, (3.27, 0, .893), (.17, .17, .012), 'bezel', .004)
    v = [(3.20, -.07, .9), (3.34, -.07, .9), (3.34, .07, .9), (3.20, .07, .9)]; m.add(v, orient(v, [(0, 1, 2, 3)], lambda c: np.array([0, 0, 1])), 'green')
    U = Plane(((H0[0] + H1[0]) / 2, 0, (H0[1] + H1[1]) / 2), (0, -1, 0), (H1[0] - H0[0], 0, H1[1] - H0[1]))
    if U.n.x < 0:
        U.n = -U.n
    L = math.dist(H0, H1); g = Mesh()
    out = [(-1, -1), (1, -1), (1, .82), (.93, .95), (.80, 1), (-.80, 1), (-.93, .95), (-1, .82)]
    q = [tuple(U.at(a * HW, b * L / 2)) for a, b in out]
    uv = lambda x, y, z: ((Vector((x, y, z)) - U.o).dot(U.r) / (2 * HW) + .5, (Vector((x, y, z)) - U.o).dot(U.h) / L + .5)
    g.add(q, orient(q, [tuple(range(8))], lambda c: np.array([1, 0, 0])), 'HudGlass', uv)
    loop = [tuple(U.at(a * HW * 1.01, b * L / 2 * 1.005)) for a, b in out[2:8]]
    tube(m, [tuple(U.at(HW * 1.01, -L / 2))] + loop + [tuple(U.at(-HW * 1.01, -L / 2))], [.0045] * 8, 'black', 8)
    for s in (-1, 1):
        y0, y1 = s * (HW + .003), s * (HW + .013)                          # broad side plates that carry the glass
        side = [(3.06, .86), (3.33, .86), (3.325, .95), (3.40, 1.14), (3.415, 1.20), (3.385, 1.205), (3.27, 1.08), (3.14, .97)]
        v, f = grid([[(x, y0, z) for x, z in side], [(x, y1, z) for x, z in side]], close=True); m.add(v, orient(v, f, (3.26, s * HW, .99)), 'black')
        for y, d in ((y0, -s), (y1, s)):
            q = [(x, y, z) for x, z in side]; m.add(q, orient(q, [(0, 1, 2, 7), (2, 3, 6, 7), (3, 4, 5, 6)], lambda c: np.array([0, d, 0])), 'black')

    consoles(m); pedals(m); seat(m)
    # deck behind the seat
    box(m, (5.25, 0, .52), (.44, .80, .62), 'black', .03); v = [(4.95, -.46, .60), (5.6, -.40, .74), (5.6, .40, .74), (4.95, .46, .60)]; m.add(v, orient(v, [(0, 1, 2, 3)], lambda c: np.array([0, 0, 1])), 'floor')
    for y, w in ((-.27, .18), (0, .26), (.28, .16)):
        box(m, (5.22, y, .86), (.30, w, .07), 'panel', .012)
    for s in (-1, 1):
        tube(m, [(5.05, s * .36, .72), (5.45, s * .30, .98)], [.022, .014], 'metal', 12)

    # ---- moving controls, each about its own base
    node('Throttle', 'CockpitView', (3.76, .385, .40), (0, 1, 0)); node('Stick', 'CockpitView', (3.84, -.385, .54), (0, 1, 0))
    t = Mesh()
    for y in (.360, .410):
        box(t, (3.76, y, .55), (.022, .010, .09), 'metal', .002)
        tube(t, [(3.702, y, .606), (3.706, y, .608), (3.72, y, .614), (3.76, y, .618), (3.80, y, .612), (3.814, y, .604), (3.818, y, .600)], [.010, .018, .0235, .0245, .023, .018, .010], 'grip', 16)
    for x, y, c in ((3.80, .340, 'button'), (3.775, .338, 'red'), (3.75, .339, 'button')):
        box(t, (x, y, .62), (.014, .008, .012), c, .002)
    tube(t, [(3.81, .36, .632), (3.81, .36, .642)], [.007, .005], 'button', 10)
    k = Mesh()
    pts = [((3.84, -.385, .550), .018), ((3.838, -.385, .575), .021), ((3.832, -.385, .605), .0225), ((3.824, -.383, .640), .0215), ((3.812, -.380, .672), .025), ((3.806, -.379, .690), .024), ((3.803, -.379, .699), .014)]
    tube(k, [p for p, _ in pts], [r for _, r in pts], 'grip', 16); box(k, (3.845, -.385, .566), (.07, .06, .012), 'grip', .005)
    for (x, y, z), c, r in (((3.822, -.392, .700), 'button', .0065), ((3.803, -.367, .7015), 'red', .005), ((3.790, -.388, .700), 'steel', .006)):
        tube(k, [(x, y, z - .006), (x + .002, y, z + .006)], [r, r * .8], c, 10)
    box(k, (3.785, -.381, .655), (.012, .012, .026), 'red', .003)

    objs = [build('CockpitBody', m, 'CockpitView', 35), build('ThrottleGrip', t, 'Throttle', 40), build('StickGrip', k, 'Stick', 40), build('Hud', g, 'CockpitView')]
    return objs


def recolour(o):
    """Turn colour names into places on the painted atlas, leaving one material plus the screens."""
    me = o.data; old = [s.name for s in me.materials]; new = []
    for n in old:
        t = 'Cockpit' if n in SWATCH else n
        if t not in new:
            new.append(t)
    uv = me.uv_layers[0].data
    for p in me.polygons:
        n = old[p.material_index]
        if n in SWATCH:
            for l in p.loop_indices:
                uv[l].uv = swatch_uv(n)
        p.material_index = new.index('Cockpit' if n in SWATCH else n)
    idx = [p.material_index for p in me.polygons]
    me.materials.clear()
    for n in new:
        me.materials.append(kit.material(n))
    me.polygons.foreach_set('material_index', idx)


def bake(objs, size=1024):
    """Ambient occlusion into a second set of texture coordinates."""
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 64; sc.render.bake.margin = 4
    sc.world = bpy.data.worlds.new('w'); sc.world.light_settings.distance = .45
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.data.uv_layers.new(name='AO'); o.data.uv_layers.active = o.data.uv_layers['AO']; o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=.0015, area_weight=.2)
    bpy.ops.object.mode_set(mode='OBJECT')
    img = bpy.data.images.new('ao', size, size)
    for mat in bpy.data.materials:
        mat.use_nodes = True; t = mat.node_tree.nodes.new('ShaderNodeTexImage'); t.image = img; mat.node_tree.nodes.active = t; t.name = 'bake'
    hud = bpy.data.objects['Hud']; hud.hide_render = True
    bpy.ops.object.bake(type='AO'); hud.hide_render = False
    img.filepath_raw = os.path.abspath('cockpit_ao.png'); img.file_format = 'PNG'; img.save()
    a = np.asarray(Image.open('cockpit_ao.png').convert('L'), np.float32) / 255
    Image.fromarray((np.clip(a, 0, 1) ** .9 * 255).astype(np.uint8)).save('cockpit_ao.jpg', quality=90)
    for mat in bpy.data.materials:
        mat.node_tree.nodes.remove(mat.node_tree.nodes['bake'])
    for o in objs:
        o.data.uv_layers.active = o.data.uv_layers['UVMap']; o.data.uv_layers['UVMap'].active_render = True


def dress(path):
    lin = lambda f, nc=False: bpy.data.images.load(os.path.abspath(f))
    for mat in bpy.data.materials:
        nt, b = mat.node_tree, mat.node_tree.nodes['Principled BSDF']
        if mat.name == 'Cockpit':
            t = nt.nodes.new('ShaderNodeTexImage'); t.image = lin('cockpit_base.jpg'); nt.links.new(t.outputs[0], b.inputs['Base Color'])
            t = nt.nodes.new('ShaderNodeTexImage'); t.image = lin('cockpit_mr.png'); t.image.colorspace_settings.name = 'Non-Color'
            s = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(t.outputs[0], s.inputs[0]); nt.links.new(s.outputs[1], b.inputs['Roughness']); nt.links.new(s.outputs[2], b.inputs['Metallic'])
            # carried as "emission" through the exporter, then turned into the occlusion map below
            u = nt.nodes.new('ShaderNodeUVMap'); u.uv_map = 'AO'; t = nt.nodes.new('ShaderNodeTexImage'); t.image = lin('cockpit_ao.jpg'); nt.links.new(u.outputs[0], t.inputs[0])
            nt.links.new(t.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1
        elif mat.name == 'HudGlass':
            b.inputs['Base Color'].default_value = (.35, .6, .45, 1); b.inputs['Alpha'].default_value = .1; b.inputs['Roughness'].default_value = .04; mat.surface_render_method = 'BLENDED'
        else:
            b.inputs['Base Color'].default_value = (.004, .005, .006, 1); b.inputs['Roughness'].default_value = .22
        mat.use_backface_culling = mat.name != 'HudGlass'
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_animations=False, export_yup=True, export_image_format='AUTO')
    d = open(path, 'rb').read(); n = struct.unpack('<I', d[12:16])[0]; j = json.loads(d[20:20 + n])
    for mm in j['materials']:
        if 'emissiveTexture' in mm:
            mm['occlusionTexture'] = mm.pop('emissiveTexture'); mm.pop('emissiveFactor', None); mm.pop('extensions', None)
    used = {e for mm in j['materials'] for e in mm.get('extensions', {})}
    j['extensionsUsed'] = [e for e in j.get('extensionsUsed', []) if e in used] or None
    if not j['extensionsUsed']:
        del j['extensionsUsed']
    j['asset']['copyright'] = 'LevelFlight project'
    b = json.dumps(j, separators=(',', ':')).encode(); b += b' ' * (-len(b) % 4); rest = d[20 + n:]
    open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 20 + len(b) + len(rest)) + struct.pack('<I4s', len(b), b'JSON') + b + rest)


if __name__ == '__main__':
    paint(); objs = make()
    for o in objs:
        recolour(o)
    if '--fast' not in sys.argv or not os.path.exists('cockpit_ao.jpg'):
        bake([o for o in objs if o.name != 'Hud'])
    print('triangles', sum(len(p.vertices) - 2 for o in objs for p in o.data.polygons))
    dress(sys.argv[1]); print('MB', os.path.getsize(sys.argv[1]) / 1e6)
