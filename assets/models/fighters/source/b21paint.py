"""Paints the B-21's sheets: colour, roughness, metal, normal, markings and cockpit screens. Usage: python b21paint.py [wear]

With "wear" it only writes b21_wear.webp, for the paint schemes in client/src/view/paint.ts: panel lines and dirt on plain grey, without the white marks and the brown exhaust.

It has a painter of its own because its wings lie on the sheet in strips slid back along their sweep. All markings are invented for the game."""
import math
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
import b21 as J
from b21shape import HALF, S, YC, YT, le, lip, rim, te

A, N, SS = J.ATLAS, 4096, 2
K, MM = N * SS / A.ATLAS, N / A.ATLAS
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
LAYERS = 'groove seal pale dark dots white'.split()
IM = {k: Image.new('L', (N * SS, N * SS)) for k in LAYERS}
D = {k: ImageDraw.Draw(v) for k, v in IM.items()}
C = lambda *c: np.array(c, np.float32)
ls = lambda a, b, n: [float(v) for v in np.linspace(a, b, n)]

# ---------------------------------------------------------------- drawing in metres on the jet; `side` is 't' for the top or 'b' for the underside
MODE = {('t', 0): 'top', ('t', 1): 'wtop', ('b', 0): 'bot', ('b', 1): 'wbot'}


def at(mode, p):
    q = A.atlas(mode, p[0], p[1], 0); return q[0] * K, q[1] * K


def line(side, pts, layer='groove', w=.010, v=255, close=False):
    """Lines may cross from the body onto the wing, which lie apart on the sheet, so they are drawn piece by piece."""
    pts = [np.array(p, float) for p in pts]; pts += pts[:1] if close else []; runs = {0: [[]], 1: [[]]}
    for a, b in zip(pts, pts[1:]):
        n = max(1, math.ceil(abs(b[1] - a[1]) / .08)) if min(a[1], b[1]) < YC + .1 and max(a[1], b[1]) > YC - .1 else 1
        for i in range(n):
            p, q = a + (b - a) * i / n, a + (b - a) * (i + 1) / n; m = (p[1] + q[1]) / 2
            for k, on in ((0, m < YC + .06), (1, m > YC - .06)):
                if on:
                    if not runs[k][-1]:
                        runs[k][-1] = [p]
                    runs[k][-1].append(q)
                elif runs[k][-1]:
                    runs[k].append([])
    for k, rr in runs.items():
        for r in rr:
            if len(r) > 1:
                D[layer].line([at(MODE[side, k], p) for p in r], fill=v, width=max(1, round(w * K)), joint='curve')


def poly(side, layer, pts, v=255):
    D[layer].polygon([at(MODE[side, int(np.mean([p[1] for p in pts]) > YC)], p) for p in pts], fill=v)


def seam(side, pts, v=170, close=False, w=.030):
    """Taped joint: a slightly paler strip with a hairline groove."""
    line(side, pts, 'seal', w, v, close); line(side, pts, 'groove', .007, 190, close)


def door(side, pts, close=False):
    """Outline of a door or a moving part."""
    line(side, pts, 'seal', .075, 230, close); line(side, pts, 'groove', .013, 255, close)


def plate(side, x, y, a, b, v=140, clip=.35, sweep=0.):
    """Six-sided cover plate, longer along the flight direction, slid along the sweep if wanted."""
    q = [(-a, 0), (-a * (1 - clip), b), (a * (1 - clip), b), (a, 0), (a * (1 - clip), -b), (-a * (1 - clip), -b)]; q = [(x + p + r * sweep, y + r) for p, r in q]; seam(side, q, v, True, .024); return q


def diamond(x, y, a, b, side='t'):
    q = [(x - a, y), (x, y + b), (x + a, y), (x, y - b)]; poly(side, 'dark', q, 205); line(side, [(x + (p - x) * 1.55, y + (r - y) * 1.55) for p, r in q], 'groove', .010, 200, True)


def dashes(side, pts, on=.075, off=.055, w=.018, v=210):
    for a, b in zip(pts, pts[1:]):
        L = math.dist(a, b); a, b = np.array(a), np.array(b)
        for t in np.arange(0, L, on + off):
            line(side, [a + (b - a) * t / L, a + (b - a) * min(1, (t + on) / L)], 'groove', w, v)


share = lambda y, t: float(le(y)) + (float(te(y)) - float(le(y))) * t
sweep = lambda x, y, dy: (x + S * dy, y + dy)                       # a step along the wing's sweep


def upper_lines():
    span = lambda t, a, b, n=40: [(share(y, t), y) for y in ls(a, b, n)]
    for d, v in ((.40, 150), (.92, 110)):                                                                            # joints of the front edge
        seam('t', [(float(le(y)) + d, y) for y in ls(.0, HALF - .3, 60)], v)
    for y in (3.2, 5.6, 8.0, 10.4, 12.8, 15.2, 17.6, 20.0, 21.8):
        seam('t', [(float(le(y)) + .02, y), (float(le(y)) + .92, y)], 110)
    # wing box
    for a, b, t in ((9.0, 22.4, .30), (9.0, 21.6, .52)):
        seam('t', span(t, a, b), 100)
    for y in (9.6, 12.2, 15.37, 18.64, 20.6):
        seam('t', [(share(y, .18), y), (min(share(y, .80), 19.4), y)], 100)
    for name, a, b, c in J.FLAPS:
        door('t', [(J.hinge(y, c), y) for y in ls(a, b, 6)])
        for y in (a, b):
            line('t', [(J.hinge(y, c), y), (float(te(y)), y)], 'seal', .05, 200)
        for y in ls(a, b, 5)[1:-1]:
            line('t', [(J.hinge(y, c) + .06, y), (float(te(y)) - .10, y)], 'groove', .006, 90)
        plate('t', J.hinge(a + .7, c) - .30, a + .7, .22, .10, 120, .35, S if a > YC else -S)
    line('t', [(float(te(y)) - .055, y) for y in [*ls(.1, YC, 20), *ls(YC, YT, 20), *ls(YT, HALF, 6)]], 'seal', .11, 120)
    # walkway outlines, a pair of lines round the inner wing
    walk = [(10.45, 4.75), (11.35, 5.80), (10.05, 7.25), (10.62, 8.30), (8.15, 9.10), (7.35, 7.70), (6.20, 6.05), (8.95, 4.75)]
    line('t', walk, 'groove', .020, 190, True); c = np.mean(walk, 0); line('t', [tuple(c + (np.array(p) - c) * .86) for p in walk], 'groove', .012, 120, True)
    # covers over the engines and beside the hump
    for q in ([(6.55, 2.42), (6.95, 2.20), (7.85, 2.30), (7.95, 3.05), (7.35, 3.30), (6.60, 3.10)], [(6.35, 6.55), (7.05, 7.60), (7.45, 7.55), (6.75, 6.50)], [(5.55, 5.35), (5.95, 5.95), (6.40, 5.90), (6.0, 5.30)], [(9.15, 6.05), (9.5, 6.45), (10.1, 6.45), (10.35, 6.05), (10.0, 5.65), (9.4, 5.65)]):
        poly('t', 'pale', q, 235); line('t', q, 'groove', .008, 170, True)
    for x, y in ((10.45, 2.62), (10.6, 3.24), (9.55, 3.36), (10.05, 5.55)):
        diamond(x, y, .23, .125)
    plate('t', 9.55, 3.30, .30, .20); plate('t', 12.1, 4.55, .34, .16); plate('t', 8.35, 5.1, .26, .16); plate('t', 12.05, 6.4, .30, .15, sweep=-S)
    seam('t', [(5.35, 3.0), (6.4, 2.9), (11.7, 3.02), (12.9, 3.02)], 90); seam('t', [(5.2, 4.55), (11.9, 4.55)], 90)
    for x in (8.6, 11.6):
        seam('t', [(x, 2.3), (x + .30, 3.0), (x, 3.8), (x + .25, 4.5)], 110)
    for w, k in ((.09, 'pale'), (.012, 'groove')):                                                                   # pale edge of the panel over the exhaust
        line('t', [(11.55, 1.95), (11.30, 2.20), (11.40, 3.02), (11.75, 3.95)], k, w, 230)
    poly('t', 'pale', [(11.30, 1.98), (11.42, 2.16), (12.45, 2.02), (12.40, 1.88)], 235); poly('t', 'pale', [(11.75, 3.92), (11.85, 4.14), (12.80, 4.10), (12.72, 3.92)], 235)
    # hump
    for x, w in ((4.98, 1.30), (7.75, 1.35), (11.15, 1.25), (13.2, 1.10), (15.0, .95)):
        seam('t', [(x + .16, 0), (x, w * .33), (x + .16, w * .66), (x, w)], 120)
    seam('t', [(5.0, 1.42), (8.3, 1.62)], 90); seam('t', [(11.2, 1.45), (15.6, 1.05)], 90)
    q = [(3.68, .15), (3.58, .80), (3.96, .81), (4.36, .52), (4.44, .14)]; dashes('t', q + q[:1], w=.022)            # escape hatch over each seat
    line('t', [(4.99, .66), (4.85, .89), (4.71, .68)], 'groove', .014, 220, True); line('t', [(9.6, 0), (9.6, .46), (9.95, .46), (9.95, 0)], 'groove', .012, 190)
    for y in (.0, .115):                                                                                             # guide stripes for the tanker's boom
        pass
    poly('t', 'white', [(4.95, 0), (4.95, .20), (6.10, .56), (6.10, 0)]); poly('t', 'white', [(6.10, 0), (6.10, .60), (6.95, .60), (6.95, 0)])
    poly('t', 'dark', [(4.95, .13), (4.95, .20), (6.02, .53), (6.02, .40)], 255); poly('t', 'dark', [(5.75, .60), (6.10, .60), (6.10, .98)], 235)
    for x in (5.20, 5.45, 5.70):
        line('t', [(x, 0), (x, .10)], 'dark', .035, 235)
    line('t', [(6.18, 0), (6.18, .22), (6.66, .22), (6.66, 0)], 'groove', .020, 255); line('t', [(6.14, .60), (6.14, .30), (6.70, .30), (6.70, .60)], 'groove', .012, 200)
    # windows and air data sensors
    for p in J.PANES:
        c = np.mean(p, 0); line('t', [tuple(c + (np.array(q) - c) * 1.05) for q in p], 'seal', .075, 255, True)
    poly('t', 'dark', J.STRIP, 235); line('t', J.STRIP, 'groove', .014, 255, True); seam('t', [(1.55, 0), (1.55, .30), (1.25, .46), (1.15, .80)], 110); seam('t', [(1.80, 0), (2.60, .0)], 120)
    door('t', J.AUX, True)
    for t in (.33, .66):
        line('t', [(J.AUX[0][0] + (J.AUX[3][0] - J.AUX[0][0]) * t, 1.2), (J.AUX[1][0] + (J.AUX[2][0] - J.AUX[1][0]) * t, 2.1)], 'groove', .010, 220)
    line('t', [(float(rim(y)) - .05, y) for y in ls(1.9, 4.18, 24)], 'seal', .12, 255); line('t', [(float(rim(y)) - .34, y) for y in ls(1.9, 4.18, 24)], 'groove', .009, 220)
    line('t', [(float(lip(y)) + .05, y) for y in ls(2.1, 4.25, 24)], 'seal', .10, 220); line('t', [(16.2, 1.14), (16.95, .10)], 'dark', .05, 230)
    for x, y in ((9.7, 11.5), (12.3, 14.2), (14.6, 17.3), (8.9, 10.2), (13.0, 16.4)):
        plate('t', x + .55, y, .24, .12, 110, .35, S)


def under_lines():
    for d, v in ((.42, 150), (1.05, 110)):
        seam('b', [(float(le(y)) + d, y) for y in ls(.0, HALF - .3, 60)], v)
    for y in (4.4, 7.0, 9.6, 12.2, 14.8, 17.4, 20.0, 21.8):
        seam('b', [(float(le(y)) + .02, y), (float(le(y)) + 1.05, y)], 110)
    for a, b, t in ((8.6, 22.4, .32), (8.9, 21.6, .56)):
        seam('b', [(share(y, t), y) for y in ls(a, b, 40)], 100)
    for y in (10.6, 13.7, 17.0, 20.0):
        seam('b', [(share(y, .20), y), (min(share(y, .80), 19.2), y)], 100)
    for name, a, b, c in J.FLAPS:
        door('b', [(J.hinge(y, c), y) for y in ls(a, b, 6)])
        for y in (a, b):
            line('b', [(J.hinge(y, c), y), (float(te(y)), y)], 'seal', .05, 200)
        plate('b', J.hinge(b - .8, c) - .30, b - .8, .22, .10, 120, .35, S if a > YC else -S)
    line('b', [(float(te(y)) - .055, y) for y in [*ls(.1, YC, 20), *ls(YC, YT, 20), *ls(YT, HALF, 6)]], 'seal', .11, 120)
    poly('b', 'dark', [(float(te(1.50)) - .03, 1.50), (float(te(1.50)) - .62, 1.50), (float(te(4.75)) - .62, 4.75), (float(te(4.75)) - .03, 4.75)], 255)      # hot strips under the exhausts
    # doors, in toothed outlines
    door('b', [p for p in J.NOSE_BAY if p[1] >= 0]); door('b', J.MAIN_BAY, True); door('b', [p for p in J.BAY if p[1] >= 0]); line('b', [(6.02, 0), (12.92, 0)], 'seal', .05, 230); line('b', [(6.02, 0), (12.92, 0)], 'groove', .013)
    for x in ls(6.9, 12.0, 6):
        line('b', [(x, .06), (x + .12, .70), (x, 1.36)], 'groove', .007, 120)
    # long joints of the keel and the covers beside the bay
    for y, a, b in ((1.90, 5.4, 13.4), (3.62, 6.4, 13.0), (5.85, 8.0, 12.4)):
        seam('b', [(a, y * .92), (a + .5, y), (b - .5, y), (b, y * .92)], 130)
    seam('b', [(7.45, 2.05), (7.62, 2.45), (7.45, 2.90), (7.62, 3.35), (7.45, 3.72), (11.35, 3.72), (11.52, 3.30), (11.35, 2.90), (11.52, 2.45), (11.35, 2.05)], 150, True)
    for x in (8.75, 10.1):
        seam('b', [(x, 2.05), (x + .16, 2.9), (x, 3.72)], 110)
    for q in ([(8.05, 3.0), (8.35, 2.62), (8.95, 2.62), (9.25, 3.0), (8.95, 3.38), (8.35, 3.38)], [(11.42, 1.60), (11.60, 1.42), (11.88, 1.42), (12.06, 1.60), (11.88, 1.78), (11.60, 1.78)], [(5.0, 2.55), (5.22, 2.22), (5.62, 2.22), (5.84, 2.55), (5.62, 2.88), (5.22, 2.88)]):
        poly('b', 'pale', q, 120); line('b', q, 'groove', .012, 210, True)
    for x0, y0, a, b in ((6.55, 4.15, .32, .20), (6.35, 5.35, .30, .18), (12.4, 3.0, .32, .18), (13.4, 2.0, .30, .16), (14.4, .75, .32, .20), (12.6, 5.2, .28, .16), (9.9, 7.2, .28, .16), (3.35, 1.65, .28, .22)):
        plate('b', x0, y0, a, b, 130)
    # sensors: four squares each side, four in the nose
    for i in range(4):
        x, y = 4.0 + .267 * i, 2.70 + .367 * i; q = [(x - .085, y - .05), (x - .02, y + .085), (x + .085, y + .05), (x + .02, y - .085)]; poly('b', 'dark', q, 255); line('b', q, 'seal', .025, 255, True)
    for x, y in ((1.42, .60), (1.13, .20)):
        q = [(x - .075, y - .05), (x - .02, y + .075), (x + .075, y + .05), (x + .02, y - .075)]; poly('b', 'dark', q, 255); line('b', q, 'seal', .025, 255, True)
    for x, y in ((8.8, 9.9), (11.1, 12.6), (13.6, 16.0), (15.4, 18.7)):                                              # small rings of fasteners
        for k in range(10):
            a = 2 * math.pi * k / 10; p, r = x + .55 + .17 * math.cos(a) + S * .17 * math.sin(a), y + .17 * math.sin(a); u, v = at(MODE['b', 1], (p, r)); D['dots'].ellipse((u - 7, v - 7, u + 7, v + 7), fill=220)


upper_lines(); under_lines()

# ---------------------------------------------------------------- where every texel lies on the jet
V, U = np.meshgrid((np.arange(N, dtype=np.float32) + .5) / MM, (np.arange(N, dtype=np.float32) + .5) / MM, indexing='ij'); y0 = A.fin_at[2]
wbot, wtop = (U > 18.42) & (V < 14.75), (V > 17.92) & (U < 14.75); bot = (V > 8.96) & ~wtop & ~wbot; top = ~(wbot | wtop | bot)
Y = np.where(wtop, U - .05 + y0, np.where(wbot, V - .05 + y0, np.where(bot, V - 9.0, V - .05))); X = np.where(wtop, V - 17.98 + S * Y, np.where(wbot, U - 18.45 + S * Y, U - .05)); UP = top | wtop
D1, D2 = X - S * np.abs(Y), np.interp(Y, [0, YC, YT, HALF], [float(te(v)) for v in (0, YC, YT, HALF)]).astype(np.float32) - X
soft = lambda t: (lambda k: k * k * (3 - 2 * k))(np.clip(t, 0, 1))


def value(x, y, seed, scale):
    """Smooth noise sampled in jet coordinates, so it runs on across the seams of the sheet."""
    r = np.random.default_rng(seed).random((64, 64)).astype(np.float32); u, v = x / scale + 20, y / scale + 20; i, j = np.floor(u).astype(int), np.floor(v).astype(int); a, b = soft(u - i), soft(v - j); g = lambda p, q: r[p % 64, q % 64]
    return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b


def down(k, blur=0):
    im = IM[k].filter(ImageFilter.GaussianBlur(blur)) if blur else IM[k]; return np.asarray(im.resize((N, N), Image.BOX), np.float32) / 255


g, seal, pale, dark, dots, white = (down(k) for k in LAYERS)
rng = np.random.default_rng(5); fine = np.asarray(Image.fromarray((rng.random((1500, 1500)) * 255).astype(np.uint8)).resize((N, N), Image.BICUBIC), np.float32) / 255 - .5
rgb = np.where(UP[..., None], C(.655, .660, .655), C(.520, .528, .532))                                                   # pale warm grey, a shade darker below
blot = .6 * value(X, Y, 11, 1.7) + .4 * value(X, Y, 12, .55) - .5; streak = .5 * value(X, Y * 1., 13, 2.4) + .5 * value(X * .16, Y, 14, .13) - .5
rgb = rgb * (1 + .085 * blot + .055 * streak + .030 * fine)[..., None]
rgb *= (1 + .055 * (1 - soft((D1 - .35) / .12)) * soft(D1 / .03))[..., None]                                          # the front edge is a little paler
halo = np.asarray(Image.fromarray((g * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(MM * .04)), np.float32) / 255; rgb *= (1 - .30 * halo)[..., None]
rgb += (np.minimum(rgb * 1.10 + .015, 1) - rgb) * (seal * .55)[..., None]; rgb += (C(.76, .775, .79) - rgb) * (pale * np.where(UP, .55, .22))[..., None]; rgb += (C(.86, .86, .85) - rgb) * white[..., None]
rgb += (C(.075, .078, .085) - rgb) * (dark * .92)[..., None]; rgb *= (1 - .55 * g)[..., None]; rgb *= (1 - .45 * dots)[..., None]
# the doors for extra air are bare brown composite
a, b, c_, d = J.AUX; e0, e1 = np.interp(Y, [a[1], b[1]], [a[0], b[0]]), np.interp(Y, [d[1], c_[1]], [d[0], c_[0]]); aux = top & (Y > a[1]) & (Y < b[1]) & (X > e0) & (X < e1)
rgb = np.where(aux[..., None], C(.345, .315, .285) * (1 + .30 * blot + .25 * fine)[..., None] * (1 - .5 * g)[..., None], rgb)
# exhaust: the sunken deck wears the jet's own pale paint, as in the photograph from the tanker, browned by heat where the gas comes out
y_ = np.clip(Y, 0, 9); rm = np.interp(y_, ls(0, 9, 400), [float(rim(v)) for v in ls(0, 9, 400)]).astype(np.float32); edge = 0
inner, outer = 1.83 + .01 * (X - 13) + edge * .35, 4.22 + .30 * np.clip((X - 12.75) / 2.6, 0, 1) - edge * .5
deck = top * soft((X - rm + .02) / .03) * soft((Y - inner) / .05) * (1 - soft((Y - outer) / .05)) * soft((D2 - .02) / .02)
soot = top * soft((X - rm + 1.1) / 1.1) * np.exp(-np.maximum(0, np.maximum(1.93 - Y, Y - 4.3)) ** 2 / .035) * (X < rm + 6) * (.55 + .45 * value(X * .3, Y, 21, .10))
tile = np.maximum(np.abs(((X + S * Y) * 1.25) % 1 - .5) > .485, np.abs(((X - S * Y) * 1.25) % 1 - .5) > .485)
rgb += (rgb * C(.70, .66, .62) - rgb) * (soot * .28)[..., None]; near = 1 - soft((X - rm) / 2.1)                          # 1 at the slot, 0 two metres behind it
heat = rgb * (1 - near[..., None] * C(.50, .54, .58)) * (1 - .10 * value(X * .25, Y, 22, .12))[..., None] * (1 - .10 * tile)[..., None]; rgb += (heat - rgb) * deck[..., None]
hot = np.maximum(deck, dark * (bot & (D2 < .8)))
if __name__ == '__main__' and sys.argv[1:] == ['wear']:
    grey = .50 * (1 + .085 * blot + .055 * streak + .030 * fine) * (1 - .34 * halo); grey += (np.minimum(grey * 1.10 + .015, 1) - grey) * seal * .55
    grey *= (1 - .55 * g) * (1 - .45 * dots) * (1 - .72 * dark) * (1 - .45 * deck * near) * (1 - .28 * soot)
    sheet = np.stack([grey, 0 * grey, 0 * grey], -1); Image.fromarray((np.clip(sheet, 0, 1) * 255).astype(np.uint8)).resize((2048, 2048), Image.LANCZOS).save('b21_wear.webp', quality=62, method=6)
elif __name__ == '__main__':
    save = lambda a, n: Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(f'b21_tex_{n}.png')
    save(rgb, 'base'); save(np.clip(.50 + .06 * blot + .05 * fine + .16 * g - .05 * seal + .22 * hot, .2, 1), 'rough'); save(.10 * (1 - hot) + .25 * hot, 'metal')
    h = -1.0 * g + .20 * seal + .10 * pale - .45 * dots + .06 * fine - .5 * tile * deck; h = np.asarray(Image.fromarray(np.clip((h + 2) * 60, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(.7)), np.float32) / 60 + .25 * blot
    dx, dy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * .55, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * .55; nz = 1 / np.sqrt(dx * dx + dy * dy + 1); save(np.stack([-dx * nz, dy * nz, nz], -1) * .5 + .5, 'normal')

    # ---------------------------------------------------------------- markings
    Q = 2048; dec = Image.new('RGBA', (Q, Q), (0, 0, 0, 0)); d = ImageDraw.Draw(dec); INK, LT = (72, 76, 80, 255), (178, 182, 183, 255)

    def text(s, box, fill, stretch=False):
        f = ImageFont.truetype(FONT, 400); b = f.getbbox(s); im = Image.new('L', (b[2] - b[0] + 8, b[3] - b[1] + 8)); ImageDraw.Draw(im).text((4 - b[0], 4 - b[1]), s, font=f, fill=255); w, h_ = box[2] - box[0], box[3] - box[1]; k = min(w / im.width, h_ / im.height)
        im = im.resize((w, h_) if stretch else (int(im.width * k), int(im.height * k)), Image.LANCZOS); dec.paste(Image.new('RGBA', im.size, fill), (box[0] + (w - im.width) // 2, box[1] + (h_ - im.height) // 2), im)
    cx, cy, R = 512, 256, 225
    for m, col in ((14, INK), (0, LT)):
        d.rectangle((cx - 2 * R - m + 14, cy - 126 + 14 - m, cx + 2 * R + m - 14, cy + 40 + m), fill=col)
    d.ellipse((cx - R - 12, cy - R - 12, cx + R + 12, cy + R + 12), fill=INK); d.rectangle((cx - 2 * R + 16, cy - 58, cx + 2 * R - 16, cy - 10), fill=INK)
    d.polygon([(cx + (R - 4) * (1 if i % 2 == 0 else .382) * math.sin(math.pi * i / 5), cy - (R - 4) * (1 if i % 2 == 0 else .382) * math.cos(math.pi * i / 5)) for i in range(10)], fill=LT)
    text('LF', (1174, 60, 1898, 452), INK, True); text('LF 0021', (20, 530, 1004, 750), INK); text('NO STEP', (20, 780, 492, 884), INK); text('RESCUE', (150, 910, 500, 1010), INK); d.polygon([(20, 960), (120, 905), (120, 935), (500, 935), (500, 900), (140, 900), (140, 1018), (120, 1015)], fill=INK); text('RESCUE', (170, 940, 480, 1000), LT)
    d.polygon([(768, 776), (1000, 1010), (536, 1010)], fill=INK); text('DANGER', (650, 916, 886, 984), LT)
    b0 = (1044, 522, 1516, 1014)                                                                                      # squadron badge invented for the game
    for q, col in ((0, INK), (16, LT), (36, INK), (48, LT)):
        d.ellipse((b0[0] + q, b0[1] + q + 10, b0[2] - q, b0[3] - q - 10), fill=col)
    cx, cy = 1280, 768; d.polygon([(cx + a, cy + b) for a, b in ((0, -120), (190, 40), (150, 78), (62, 30), (0, 96), (-62, 30), (-150, 78), (-190, 40))], fill=INK)
    dec.save('b21_tex_decal.png')
    sc = Image.new('RGB', (1536, 512), (4, 8, 10)); d = ImageDraw.Draw(sc)
    for k in range(3):
        x = 512 * k; d.rectangle((x + 12, 12, x + 500, 500), outline=(40, 120, 130), width=4)
        for i in range(6):
            d.line((x + 40, 80 + i * 66, x + 470, 80 + i * 66 + (i * k * 7) % 30), fill=(30, 150, 110), width=3)
        d.ellipse((x + 156, 156, x + 356, 356), outline=(90, 200, 160), width=5)
    sc.save('b21_tex_screen.png')
