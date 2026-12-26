"""Paints the airframe atlas (base colour, roughness/metal, normal), decal sheet and cockpit screens."""
import math
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import shape as S

N, SS = 4096, 2
K = N * SS / S.ATLAS
WEAR = sys.argv[1:] == ['wear']                        # only write f22_wear.webp, as fighters/source/paint.py does
rng = np.random.default_rng(22)
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'

groove, seal, band, grille, metal, dots = (Image.new('L', (N * SS, N * SS)) for _ in range(6))
D = {k: ImageDraw.Draw(v) for k, v in dict(groove=groove, seal=seal, band=band, grille=grille, metal=metal, dots=dots).items()}


def T(mode):
    return lambda p: tuple(c * K for c in S.atlas(mode, p[0], p[1] if mode in ('top', 'bot') else 0, p[1]))


def line(mode, pts, layer='groove', w=.010, v=255, close=False):
    f = T(mode)
    q = [f(p) for p in pts]
    if close:
        q += q[:2]
    D[layer].line(q, fill=v, width=max(1, round(w * K)), joint='curve')


def panel(mode, pts, w=.010, s=.034, v=255, bolts=True):
    """Closed panel outline: light sealant strip with a groove in the middle, plus fasteners."""
    line(mode, pts, 'seal', s, v, True)
    line(mode, pts, 'groove', w, 255, True)
    if bolts:
        cx, cy = np.mean(pts, axis=0)
        f = T(mode)
        for a, b in zip(pts, pts[1:] + pts[:1]):
            L = math.dist(a, b)
            for t in np.arange(.03, L, .06) / max(L, 1e-6):
                p = np.array(a) + (np.array(b) - a) * t
                d = np.array([cx, cy]) - p
                p = p + d / (np.linalg.norm(d) + 1e-6) * .034
                x, y = f(p)
                r = .0055 * K
                D['dots'].ellipse((x - r, y - r, x + r, y + r), fill=255)


def saw(p, q, n, d):
    p, q = np.array(p, float), np.array(q, float)
    t = q - p
    nrm = np.array([-t[1], t[0]]) / np.linalg.norm(t)
    return [tuple(p + t * i / (2 * n) + nrm * (d if i % 2 else 0)) for i in range(2 * n + 1)]


def diamond(mode, x, y, a, b, **k):
    panel(mode, [(x - a, y), (x, y + b), (x + a, y), (x, y - b)], bolts=False, **k)


def poly(mode, layer, pts, v=255):
    f = T(mode)
    D[layer].polygon([f(p) for p in pts], fill=v)


ys = lambda a, b, n: list(np.linspace(a, b, n))
hle, hte = S.hinge_le, S.hinge_te

# ---------------------------------------------------------------- lighter edge treatment
B1 = .13
W1 = 0 if WEAR else .07                                # the dark borders are wider than the light rim of the wear sheet
for m in ('top', 'bot'):
    te, cut = S.wing_te, .15 + W1
    poly(m, 'band', [(S.wing_le(2.17) - .05, 2.10), (S.wing_le(6.93), 6.95), (te(6.93) + .02, 6.95), (te(6.006) + .02, 6.02), (te(2.95) + .02, 2.97), (14.9, 2.02),
                     (14.9, 2.12), (te(2.95) - cut, 2.93), (te(6.006) - cut, 5.95 - W1), (te(6.8) - .10 - W1, 6.80 - W1), (S.wing_le(6.8) + .16 + W1, 6.80 - W1), (S.wing_le(2.17) + .16 + W1, 2.10)])
    out = [(S.stab_le(1.9), 1.9), (S.stab_le(S.Y_STAB), 4.51), (S.stab_te(S.Y_STAB) + .02, 4.51), (18.95, 2.815), (18.17, 1.9)]
    inn = [(S.stab_le(1.9) + .19 + W1, 1.9), (17.19 + W1, 4.36 - W1), (18.36 - W1, 4.36 - W1), (18.78 - W1, 2.82), (17.95 - W1, 1.9)]
    poly(m, 'band', out + inn[::-1])
    ne = [(x, S.half_width(x)) for x in np.linspace(0, 8.6, 90)]
    poly(m, 'band', ne + [(x, max(0, y - .05 - .06 * (x > 4.8))) for x, y in ne[::-1]])
for m in ('fin_out', 'fin_in'):
    F = S.FIN
    a, b, c, d = (F['root_le'], F['z0']), (F['tip_le'], F['z1']), (F['tip_te'], F['z1']), (F['root_te'], F['z0'])
    poly(m, 'band', [a, b, c, d, (d[0] - .15 - W1, d[1]), (c[0] - .13 - W1, c[1] - .13 - W1), (b[0] + .10 + W1, b[1] - .13 - W1), (a[0] + .15 + W1, a[1])])
poly('side', 'band', [(4.9, .3), (5.69, .15), (6.25, -.75), (6.25, -.95), (6.45, -.95), (6.38, -.70), (5.86, .3)])
poly('bot', 'band', [(5.45, .42), (6.20, 1.14), (6.24, 1.4), (6.44, 1.4), (6.36, 1.12), (5.62, .34)])

# darker radome with a saw-toothed edge
for m, a, b in (('top', 0, .8), ('bot', 0, .8), ('side', .5, -.9)):
    poly(m, 'band', [(-1, a)] + saw((1.72, a), (1.84, b), 4, .07 if m != 'side' else -.07) + [(-1, b)])

# ---------------------------------------------------------------- upper surface
line('top', saw((1.72, 0), (2.02, .64), 2, .05), 'seal', .034)
line('top', saw((1.72, 0), (2.02, .64), 2, .05))
panel('top', [(2.10, .30), (2.28, .50), (2.75, .56), (2.62, .42), (2.32, .12)])
panel('top', [(5.05, .66), (5.22, .92), (5.95, 1.25), (6.30, 1.0), (6.05, .62), (5.45, .60)])
panel('top', [(5.92, -.1), (5.92, .02), (6.02, .24), (6.42, .24), (6.42, -.1)], bolts=False)
line('top', saw((6.57, 0), (6.57, 1.30), 7, -.07), 'seal', .040)
line('top', saw((6.57, 0), (6.57, 1.30), 7, -.07))
line('top', saw((7.52, 0), (7.52, 1.30), 7, -.07), 'seal', .040)
line('top', saw((7.52, 0), (7.52, 1.30), 7, -.07))
for x0, x1 in ((6.57, 7.52), (7.52, 9.32), (9.32, 10.45)):
    line('top', [(x0, 1.30), (x1, 1.30)], 'seal', .034)
    line('top', [(x0, 1.30), (x1, 1.30)])
for x in (9.32, 9.75, 10.45):
    line('top', saw((x, .24 if x < 10.3 else 0), (x, 1.30), 6, -.06), 'seal', .034, 200)
    line('top', saw((x, .24 if x < 10.3 else 0), (x, 1.30), 6, -.06))
panel('top', [(6.68, .28), (6.68, .78), (7.36, .78), (7.36, .28)])
poly('top', 'grille', [(6.71, .31), (6.71, .75), (7.33, .75), (7.33, .31)])
panel('top', [(9.44, -.1), (9.44, .02), (9.58, .20), (10.12, .20), (10.27, .02), (10.27, -.1)], bolts=False)
line('top', [(9.6, .07), (10.1, .07)], 'groove', .02)
panel('top', [(11.82, -.1), (11.9, .13), (12.35, .13), (12.48, 0), (12.48, -.1)], bolts=False)
diamond('top', 10.72, 1.58, .22, .20)
poly('top', 'band', [(10.56, 1.58), (10.72, 1.72), (10.88, 1.58), (10.72, 1.44)], 120)
panel('top', [(6.6, 1.45), (6.75, 1.62), (7.85, 1.78), (8.0, 1.66), (7.85, 1.52), (6.75, 1.40)])
panel('top', [(8.25, 1.50), (8.35, 1.72), (9.4, 1.80), (9.5, 1.62), (9.4, 1.46), (8.4, 1.42)])
line('top', [(10.45, .655), (15.4, .655)], w=.008)
line('top', [(10.45, 1.18), (14.2, 1.18)], 'seal', .03, 160)
line('top', [(10.45, 1.18), (14.2, 1.18)])
for x in (11.4, 12.6, 13.6):
    line('top', saw((x, .14), (x, 1.18), 4, .06), 'seal', .03, 170)
    line('top', saw((x, .14), (x, 1.18), 4, .06))
for x, y, a, b in ((11.0, .9, .16, .12), (12.1, .9, .18, .13), (13.1, .4, .15, .10), (13.1, .92, .15, .10)):
    panel('top', [(x - a, y - b + .05), (x - a + .05, y - b), (x + a - .05, y - b), (x + a, y - b + .05), (x + a, y + b - .05), (x + a - .05, y + b), (x - a + .05, y + b), (x - a, y + b - .05)])
zz = [(15.68, 0), (15.68, .165), (15.56, .41), (15.68, .655), (15.56, .90), (15.68, 1.145), (15.68, 1.17)]
for m in ('top', 'bot'):
    poly(m, 'metal', [(17, -.05), (15.68, -.05)] + zz + [(17, 1.155)])
    line(m, zz, 'seal', .05)
    line(m, zz, 'groove', .014)
    for x in (15.95, 16.2, 16.42):
        line(m, saw((x, .17), (x, 1.11), 2, .08), 'groove', .010, 190)
# wing, both faces
for m in ('top', 'bot'):
    line(m, [(9.05, 2.40), (9.25, 2.52), (12.0, 2.52), (12.18, 2.40), (14.6, 2.40)], 'seal', .034)
    line(m, [(9.05, 2.40), (9.25, 2.52), (12.0, 2.52), (12.18, 2.40), (14.6, 2.40)])
    line(m, [(9.2, 2.05), (12.6, 2.05), (12.8, 2.2), (12.8, 2.40)], 'seal', .030, 170)
    line(m, [(9.2, 2.05), (12.6, 2.05), (12.8, 2.2), (12.8, 2.40)])
    for a, b in ((.14, 'seal'),):
        q = [(hle(y) + a, y) for y in ys(2.6, 6.35, 6)] + [(S.wing_te(6.35) - .35, 6.35)] + [(hte(y) - a, y) for y in ys(6.0, 2.62, 9)]
        line(m, q, 'seal', .028, 190, True)
        line(m, q, 'groove', .008, 255, True)
    for y in (3.35, 4.25, 5.15):
        line(m, [(hle(y) + .16, y), (hte(y) - .16, y)], 'groove', .006, 120)
    for t in (.33, .66):
        line(m, [(hle(y) + (hte(y) - hle(y)) * t, y) for y in ys(2.62, 6.0, 6)], 'groove', .006, 120)
    line(m, [(12.7, 6.50), (13.95, 6.50)], 'seal', .028, 190)
for x, y in ((11.0, 2.95), (12.4, 3.0), (12.9, 4.7), (13.2, 5.7)):
    panel('top', [(x - .17, y), (x - .10, y + .10), (x + .10, y + .10), (x + .17, y), (x + .10, y - .10), (x - .10, y - .10)])
# stabilator
for m in ('top', 'bot'):
    line(m, [(16.45, 1.92), (17.55, 4.2)], 'groove', .007, 150)
    line(m, [(17.15, 1.92), (18.0, 4.25)], 'groove', .007, 130)
    panel(m, [(16.15, 2.0), (16.15, 2.3), (16.75, 2.3), (16.75, 2.0)])
    line(m, [(15.2, 1.62), (17.6, 1.62)], 'groove', .008, 160)
    line(m, saw((15.45, 1.18), (15.45, 1.88), 2, .07), 'groove', .010)

# ---------------------------------------------------------------- lower surface
def round_door(pts, off=.045):
    line('bot', pts, 'seal', .075, 255)


for E in (S.BAY_FRONT, S.BAY_REAR):
    round_door([p for p in E if p[1] <= S.BAY_HINGE])
    line('bot', [p for p in E if p[1] >= S.BAY_HINGE], 'groove', .008, 160)
for y in (0, S.BAY_FOLD):
    round_door([[p for p in E if p[1] == y][0] for E in (S.BAY_FRONT, S.BAY_REAR)])
line('bot', [(6.817, S.BAY_HINGE), (10.699, S.BAY_HINGE)], 'groove', .012)
line('bot', [S.BAY_FRONT[-1], S.BAY_REAR[-1]], 'groove', .008, 160)
q = []                                                             # main gear door, densified so it follows the corner
for a, b in [e for D in (S.DOOR_IN, S.DOOR_OUT) for e in zip(D, D[1:] + D[:1])]:
    q += [tuple(np.array(a) + (np.array(b) - a) * t) for t in np.linspace(0, 1, 13)[:-1]]
round_door(q + q[:1])
line('side', [(x, S.belly_z(x, y)) for x, y in q], 'seal', .075, 255, True)
round_door(S.DOOR_NOSE)
panel('bot', [(1.9, -.1), (1.9, 0), (2.05, .16), (2.75, .24), (2.9, .10), (2.9, -.1)])
panel('bot', [(3.0, -.1), (3.0, .12), (3.12, .24), (3.7, .27), (3.82, .12), (3.82, -.1)])
for x, y, a in ((7.55 - .85, .62, .11), (11.42, .52, .16), (11.42, .16, .10), (12.0, .52, .13), (12.0, .16, .10), (12.55, .52, .11)):
    diamond('bot', x, y, a, a * .85)
    poly('bot', 'band', [(x - a * .7, y), (x, y + a * .6), (x + a * .7, y), (x, y - a * .6)], 110)
for y, xs_ in ((4.5, (11.62, 12.2, 12.75, 13.15)), (3.5, (10.95, 11.7, 12.25, 12.9))):
    for x in xs_:
        diamond('bot', x, y, .22, .13)
        diamond('bot', x, y, .12, .07, w=.006, s=.012)
line('bot', [(12.7, 0), (13.35, .62), (12.95, .98)], 'seal', .034)
line('bot', [(12.7, 0), (13.35, .62), (12.95, .98)])
line('bot', [(13.35, .62), (15.4, .655)])
panel('bot', [(13.6, .75), (13.6, 1.12), (14.35, 1.12), (14.35, .75)])
panel('bot', [(13.6, .14), (13.6, .50), (14.35, .50), (14.35, .14)])
panel('bot', [(12.6, 2.45), (12.75, 2.32), (13.2, 2.32), (13.35, 2.45), (13.2, 2.58), (12.75, 2.58)])

# ---------------------------------------------------------------- flanks
q = S.SIDE_UP + S.SIDE_DOWN[:0:-1][1:]
line('side', q, 'seal', .05, 255, True)
line('side', [S.SIDE_UP[0], S.SIDE_UP[-1]], 'seal', .05)
panel('side', [(10.254, -.643), (10.387, -.514), (10.265, -.358), (10.630, -.363), (10.740, -.514), (10.628, -.648)])          # flare doors
panel('side', [(10.239, -.889), (10.364, -.800), (10.254, -.643), (10.628, -.648), (10.736, -.804), (10.670, -.895)])
panel('side', [(2.62, -.02), (2.52, -.12), (2.62, -.24), (4.55, -.44), (4.75, -.34), (4.85, .06), (4.72, .12), (3.0, .02)])
panel('side', [(1.35, -.02), (1.25, -.10), (1.35, -.20), (1.95, -.24), (2.05, -.14), (1.95, -.02)])
panel('side', [(4.95, .02), (4.92, -.45), (5.25, -.55), (5.42, -.40), (5.42, .02)])
line('side', [(10.8, .1), (10.95, -.35), (10.8, -.85)], 'seal', .034)
line('side', [(10.8, .1), (10.95, -.35), (10.8, -.85)])

# ---------------------------------------------------------------- fins
for m in ('fin_out', 'fin_in'):
    line(m, [(13.35, .55), (14.55, 2.92)], 'seal', .028, 190)
    line(m, [(13.35, .55), (14.55, 2.92)])
    line(m, [(13.4, .95), (15.9, .95)], 'groove', .007, 140)
    line(m, [(14.0, 1.9), (15.25, 1.9)], 'groove', .007, 140)
    line(m, [(14.6, .62), (14.75, 2.95)], 'groove', .007, 140)
    line(m, [(13.45, .62), (15.95, .62)], 'seal', .030, 190)
    panel(m, [(14.05, 1.15), (14.05, 1.42), (14.4, 1.42), (14.4, 1.15)])
    panel(m, [(14.5, 2.72), (14.62, 2.86), (15.2, 2.86), (15.3, 2.72)], bolts=False)


def down(im):
    return np.asarray(im.resize((N, N), Image.BOX), np.float32) / 255


g, s_, bd, gr, mt, dt = map(down, (groove, seal, band.filter(ImageFilter.GaussianBlur(3)), grille, metal, dots))


def noise(cx, cy, seed, octaves=1):
    out = np.zeros((N, N), np.float32)
    r = np.random.default_rng(seed)
    amp = 1.
    for _ in range(octaves):
        a = (r.random((max(2, cy), max(2, cx))) * 255).astype(np.uint8)
        out += amp * (np.asarray(Image.fromarray(a).resize((N, N), Image.BICUBIC), np.float32) / 255 - .5)
        cx, cy, amp = cx * 2, cy * 2, amp * .5
    return out


# two-tone camouflage with feathered borders
base = np.array([.510, .517, .518], np.float32)       # light grey, sRGB
dark = np.array([.392, .399, .402], np.float32)
edgec = np.array([.292, .300, .308], np.float32)
if WEAR:
    base = dark = np.array([.5, .5, .5], np.float32); edgec = base * 1.08
c = noise(13, 13, 5, 2)
camo = np.clip((c + .16) / .34, 0, 1)                  # soft mottling, no hard borders
camo = camo * camo * (3 - 2 * camo)
yy = np.arange(N, dtype=np.float32) / N * S.ATLAS
under = ((yy > 6.95) & (yy < 14.2)).astype(np.float32)[:, None]     # belly is a single tone
camo = camo * (1 - under * .8)
rgb = base + (dark - base) * camo[..., None]
rgb += (edgec - rgb) * (bd * .85)[..., None]
if not WEAR:                                           # panels differ a little in tone, worn paler along the airflow
    tone = np.asarray(Image.fromarray((np.random.default_rng(41).random((46, 30)) * 255).astype(np.uint8)).resize((N, N), Image.NEAREST).filter(ImageFilter.GaussianBlur(3)), np.float32) / 255 - .5
    rgb *= (1 + .075 * tone + .10 * noise(24, 260, 43, 2))[..., None]
grime = noise(40, 110, 7, 3) * .034 + noise(400, 400, 8, 2) * .030 + noise(1400, 1400, 9) * .035
rgb += grime[..., None]
lin_blur = np.asarray(Image.fromarray((g * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(9)), np.float32) / 255
rgb *= (1 - .30 * lin_blur)[..., None]
rgb += ((base * 1.1 if WEAR else np.array([.50, .505, .505], np.float32)) - rgb) * (s_ * (.42 if WEAR else .09))[..., None]
hot = np.array([.235, .23, .228], np.float32) + noise(60, 14, 11, 3)[..., None] * np.array([.10, .085, .07], np.float32)
rgb += (hot - rgb) * mt[..., None]
px = np.arange(N)
gx = ((px // 5) % 2)[None, :] * ((px // 5) % 2)[:, None]
rgb *= (1 - gr * (.35 + .35 * gx))[..., None]
rgb *= (1 - .55 * g)[..., None]
rgb *= (1 - .30 * dt)[..., None]
if WEAR:
    sheet = np.stack([rgb[..., 1], mt, mt * 0], -1)
    Image.fromarray((np.clip(sheet, 0, 1) * 255).astype(np.uint8)).resize((2048, 2048), Image.LANCZOS).save('f22_wear.webp', quality=62, method=6)
    sys.exit()
Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)).save('tex_base.png')

rough = .50 + noise(300, 300, 12, 2) * .08 + .10 * camo - .06 * s_ + .15 * g + grime * .8
rough = rough * (1 - mt) + mt * (.40 + noise(40, 40, 13, 3) * .12)
met = .30 * (1 - mt) + .85 * mt
Image.fromarray((np.clip(rough, .2, 1) * 255).astype(np.uint8)).save('tex_rough.png')
Image.fromarray((np.clip(met, 0, 1) * 255).astype(np.uint8)).save('tex_metal.png')

h = -1.0 * g + .28 * s_ - .5 * dt - .6 * gr * gx + .05 * noise(1000, 1000, 14)
h = np.asarray(Image.fromarray(np.clip((h + 2) * 60, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(.7)), np.float32) / 60
h += noise(90, 90, 15, 2) * .5                           # faint skin waviness
dx, dy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * .55, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * .55
nz = 1 / np.sqrt(dx * dx + dy * dy + 1)
Image.fromarray((np.stack([-dx * nz, dy * nz, nz], -1) * 127.5 + 127.5).astype(np.uint8)).save('tex_normal.png')

# ---------------------------------------------------------------- decals (low-visibility markings)
Q = 2048
dec = Image.new('RGBA', (Q, Q), (0, 0, 0, 0))
d = ImageDraw.Draw(dec)
LT, DK = (150, 153, 154, 255), (62, 65, 69, 255)


def star(cx, cy, r, ri, fill):
    d.polygon([(cx + (r if i % 2 == 0 else ri) * math.sin(math.pi * i / 5), cy - (r if i % 2 == 0 else ri) * math.cos(math.pi * i / 5)) for i in range(10)], fill=fill)


cx, cy, R = 512, 256, 225
for m, col in ((14, DK), (0, LT)):
    d.rectangle((cx - 2 * R - m + 14, cy - 112 + (14 - m) - 14, cx + 2 * R + m - 14, cy + 40 + m), fill=col)
d.ellipse((cx - R - 12, cy - R - 12, cx + R + 12, cy + R + 12), fill=DK)
d.rectangle((cx - 2 * R + 16, cy - 58, cx + 2 * R - 16, cy - 10), fill=DK)
d.ellipse((cx - R + 4, cy - R + 4, cx + R - 4, cy + R - 4), fill=DK)
star(cx, cy, R - 4, (R - 4) * .382, LT)


def text(s, box, fill, stretch=True):
    f = ImageFont.truetype(FONT, 400)
    b = f.getbbox(s)
    im = Image.new('L', (b[2] - b[0] + 8, b[3] - b[1] + 8))
    ImageDraw.Draw(im).text((4 - b[0], 4 - b[1]), s, font=f, fill=255)
    w, h_ = box[2] - box[0], box[3] - box[1]
    k = min(w / im.width, h_ / im.height)
    im = im.resize((w, h_) if stretch else (int(im.width * k), int(im.height * k)), Image.LANCZOS)
    dec.paste(Image.new('RGBA', im.size, fill), (box[0] + (w - im.width) // 2, box[1] + (h_ - im.height) // 2), im)


text('LF', (1024 + 150, 40, 2048 - 150, 472), DK)
text('AF 22-001', (20, 540, 1004, 740), DK, False)
text('NO STEP', (20, 780, 492, 884), DK, False)
text('RESCUE', (60, 906, 470, 1016), (196, 178, 70, 255), False)
text('DANGER', (520, 780, 1000, 1010), (150, 50, 45, 255), False)
b0 = (1024 + 20, 512 + 10, 1536 - 20, 1024 - 10)                    # original LevelFlight squadron badge
d.ellipse(b0, fill=DK)
d.ellipse(tuple(v + (18 if i < 2 else -18) for i, v in enumerate(b0)), fill=(112, 122, 132, 255))
d.ellipse(tuple(v + (60 if i < 2 else -60) for i, v in enumerate(b0)), fill=(60, 70, 82, 255))
bx, by = 1280, 768
d.line((bx - 185, by + 40, bx + 185, by + 40), fill=LT, width=14)
d.polygon([(bx, by - 150), (bx + 34, by - 10), (bx + 150, by + 78), (bx + 34, by + 62), (bx + 52, by + 128), (bx, by + 104), (bx - 52, by + 128), (bx - 34, by + 62), (bx - 150, by + 78), (bx - 34, by - 10)], fill=LT)
a = np.asarray(dec).copy()
wear = np.random.default_rng(3).random((Q // 4, Q // 4))
wear = np.asarray(Image.fromarray((wear * 255).astype(np.uint8)).resize((Q, Q), Image.BICUBIC), np.float32) / 255
a[..., 3] = (a[..., 3] * np.clip(.80 + (wear - .5) * .35, 0, 1)).astype(np.uint8)
for i in range(3):                                                  # bleed colour under transparent texels
    a[..., i][a[..., 3] == 0] = 90
Image.fromarray(a).resize((1024, 1024), Image.LANCZOS).save('tex_decal.png')

# ---------------------------------------------------------------- cockpit displays
im = Image.new('RGB', (1536, 512), (3, 6, 5))
d = ImageDraw.Draw(im)
G, C, A, W = (60, 230, 120), (70, 190, 235), (240, 180, 60), (220, 230, 230)
f = lambda n: ImageFont.truetype(FONT, n)
for r in (70, 140, 210):
    d.ellipse((256 - r, 290 - r, 256 + r, 290 + r), outline=(30, 110, 70), width=3)
d.polygon([(256, 262), (272, 306), (240, 306)], fill=C)
d.line((256, 290, 100, 40), fill=(30, 110, 70), width=3); d.line((256, 290, 412, 40), fill=(30, 110, 70), width=3)
for x, y, col in ((210, 120, (235, 70, 60)), (310, 90, (235, 70, 60)), (355, 170, A), (180, 230, G), (330, 250, G)):
    d.polygon([(x, y - 13), (x + 13, y + 10), (x - 13, y + 10)], outline=col, width=4)
d.text((20, 14), 'SIT  80NM', font=f(26), fill=W); d.text((380, 14), 'HDG 350', font=f(26), fill=W)
for i in range(5):
    d.text((536, 40 + i * 88), ('RPM', 'EGT', 'FUEL', 'HYD', 'OIL')[i], font=f(34), fill=G)
    d.rectangle((660, 46 + i * 88, 980, 76 + i * 88), outline=(40, 120, 80), width=3)
    d.rectangle((664, 50 + i * 88, 664 + (240, 200, 280, 170, 220)[i], 72 + i * 88), fill=(G, A, C, G, G)[i])
d.rectangle((1040, 16, 1520, 496), outline=(60, 80, 80), width=4)
d.text((1070, 60), 'COM1 243.0', font=f(60), fill=G); d.text((1070, 200), 'NAV  TCN 22', font=f(60), fill=C); d.text((1070, 340), 'IFF  M4', font=f(60), fill=A)
im.resize((2048, 512), Image.LANCZOS).save('tex_screen.png')
