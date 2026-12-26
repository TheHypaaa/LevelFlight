"""Texture sheets for the helicopters. Usage: python paint.py apache|alligator|thunder (writes <name>_base, _orm, _normal .png and _decal.png, and rotor_blur.png or thunder_blur.png)"""
import math
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

NAME = sys.argv[1]
ATLAS, ZTOP, ROWS = 16.5, 3.1, dict(side=.05, top=4.95, bot=8.85, blade=12.8)          # as in heli.py
N, S = 2048, 2
K = N * S / ATLAS
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
rng = np.random.default_rng(dict(apache=64, alligator=52, thunder=1)[NAME])
groove, seam, dirt, tint, worn, mark = (Image.new('L', (N * S, N * S)) for _ in range(6))
G = {k: ImageDraw.Draw(v) for k, v in dict(groove=groove, seam=seam, dirt=dirt, tint=tint, worn=worn, mark=mark).items()}


def px(view, p):
    x, q = p
    return ((x + .5) * K, (ROWS['side'] + ZTOP - q if view == 'side' else ROWS[view] + q) * K)


def line(view, pts, w=3, v=255, rivets=True, layer='groove'):
    q = [px(view, p) for p in pts]
    G[layer].line(q, fill=v, width=w, joint='curve')
    if layer != 'groove':
        return
    G['seam'].line(q, fill=170, width=11, joint='curve')
    if rivets:
        for (x0, y0), (x1, y1) in zip(q[:-1], q[1:]):
            L = math.hypot(x1 - x0, y1 - y0)
            if L < 24:
                continue
            nx, ny = -(y1 - y0) / L * 9, (x1 - x0) / L * 9
            for t in np.arange(7, L - 4, 13):
                for sg in (1, -1):
                    cx, cy = x0 + (x1 - x0) * t / L + nx * sg, y0 + (y1 - y0) * t / L + ny * sg
                    G['groove'].ellipse((cx - 1.4, cy - 1.4, cx + 1.4, cy + 1.4), fill=120)


def door(view, x0, x1, a, b, r=.05, screws=True):
    """Rounded access panel with a latch or two."""
    (px0, py0), (px1, py1) = px(view, (x0, b if view == 'side' else a)), px(view, (x1, a if view == 'side' else b))
    G['seam'].rounded_rectangle((px0 - 4, py0 - 4, px1 + 4, py1 + 4), r * K, outline=190, width=8)
    G['groove'].rounded_rectangle((px0, py0, px1, py1), r * K, outline=255, width=3)
    G['tint'].rounded_rectangle((px0 + 2, py0 + 2, px1 - 2, py1 - 2), r * K, fill=int(rng.integers(90, 165)))
    if screws:
        for t in np.linspace(.12, .88, max(2, int((px1 - px0) / 40))):
            for y in (py0 + 9, py1 - 9):
                cx = px0 + (px1 - px0) * t
                G['groove'].ellipse((cx - 2.4, y - 2.4, cx + 2.4, y + 2.4), fill=200)


def walkway(view, x0, x1, a, b):
    (px0, py0), (px1, py1) = px(view, (x0, a)), px(view, (x1, b))
    G['worn'].rectangle((px0, py0, px1, py1), fill=255)


if NAME == 'apache':
    SKIN, UNDER, SPLIT = (.300, .310, .245), None, None
    for x in (1.55, 2.62, 3.72, 4.95, 6.1, 7.4):
        line('side', [(x, -1.0), (x, .62 if x < 5 else 1.0)])
        line('bot', [(x, 0), (x, .56)]); line('top', [(x, 0), (x, .5)])
    for x in (8.2, 9.2, 10.2, 11.2, 12.2, 13.1):
        t = (x - 8.2) / 5
        line('side', [(x, -.62 + .62 * t), (x, .80 - .32 * t)]); line('top', [(x, 0), (x, .4)]); line('bot', [(x, 0), (x, .4)])
    line('side', [(1.4, -.12), (6.0, -.12)]); line('side', [(1.5, -.82), (6.0, -.82)])
    line('side', [(7.4, .30), (13.2, .26)]); line('side', [(7.4, -.25), (12.6, .06)])
    line('side', [(4.95, .28), (8.8, .30)]); line('side', [(5.2, 1.06), (8.6, 1.02)]); line('side', [(5.1, .70), (7.6, .70)], rivets=False)
    line('side', [(5.0, 1.38), (7.4, 1.10)])
    for a in ((1.66, 2.5, -.46, -.18), (2.72, 3.6, -.44, -.18), (1.66, 2.2, -.76, -.54), (3.82, 4.7, -.50, -.18), (4.8, 5.4, -.76, -.56), (2.30, 2.5, -.76, -.54), (5.35, 6.05, .78, 1.0), (6.25, 7.25, .38, .98), (5.35, 6.0, .36, .62),
              (7.6, 8.05, -.10, .22), (8.35, 9.0, -.05, .22), (9.3, 9.62, -.12, .10), (10.4, 10.9, -.08, .16), (11.4, 11.7, .30, .44), (5.1, 5.5, 1.10, 1.36), (5.7, 6.3, 1.10, 1.44), (6.4, 6.9, 1.10, 1.26), (3.0, 3.35, .06, .30), (4.0, 4.3, .12, .40)):
        door('side', *a)
    for x in (12.9, 13.35, 13.8):
        line('side', [(x, .4), (x + 1.35 - (x - 12.9) * .5, 2.6)])
    for z in (.95, 1.6, 2.2):
        line('side', [(12.3 + z * .55, z), (14.9, z)])
    line('side', [(13.92, .35), (14.62, 2.5)], 5, rivets=False)
    for y in (.75, 1.1, 1.52, 1.95, 2.32):
        line('top', [(5.3, y), (6.8, y)]); line('bot', [(5.3, y), (6.8, y)])
    line('top', [(5.62, .6), (5.78, 2.6)]); line('bot', [(5.62, .6), (5.78, 2.6)]); line('top', [(6.36, .75), (6.34, 2.6)], 5, rivets=False)
    for y in (.45, .95, 1.4):
        line('top', [(13.4, y), (14.35, y)]); line('bot', [(13.4, y), (14.35, y)])
    line('top', [(13.72, .1), (13.8, 1.7)]); line('top', [(14.12, .2), (14.12, 1.65)], 5, rivets=False)
    for a in ((5.3, 5.9, .1, .34), (6.1, 7.0, .08, .34), (7.5, 8.3, .05, .25), (5.6, 6.5, .72, 1.28), (6.7, 7.4, .74, 1.3), (5.9, 6.25, 1.65, 2.2)):
        door('top', *a)
    for a in ((1.7, 2.0, .08, .4), (3.0, 3.6, .08, .45), (3.9, 4.8, .1, .5), (5.2, 6.0, .08, .45), (6.3, 7.1, .08, .4), (8.4, 9.0, .05, .28), (5.7, 6.2, 1.62, 2.2)):
        door('bot', *a)
    walkway('top', 5.75, 6.5, .75, 1.35)
    SOOT = [((8.2, .95), (11.5, .62), .5, .50)]
elif NAME == 'thunder':
    SKIN, UNDER, SPLIT = (.345, .325, .298), None, None
    fine = lambda view, pts: line(view, pts, 3, 200, rivets=False)                          # smooth composite skin: few joints, no rivets
    fine('side', [(2.10, .30), (2.16, -1.2)]); fine('side', [(2.98, .60), (2.98, -1.2)]); fine('side', [(5.32, .70), (5.32, -1.1)]); fine('side', [(7.75, .62), (7.55, -.62)])
    fine('side', [(.62, .02), (2.10, .30)]); fine('side', [(.30, -.93), (2.1, -1.0), (5.3, -.95), (7.6, -.45)])
    for x in (2.1, 2.98, 7.6):
        fine('bot', [(x, 0), (x, .8)]); fine('top', [(x, 0), (x, .6)])
    fine('top', [(1.72, 0), (1.72, .36), (.46, .30), (.46, 0)]); fine('top', [(3.7, 1.5), (5.2, 1.5)]); fine('bot', [(3.7, 1.5), (5.2, 1.5)])
    for a in ((5.6, 6.2, -.10, .28), (6.5, 7.1, .02, .30), (2.3, 2.75, -.62, -.36), (.98, 1.4, -.86, -.66)):
        door('side', *a, screws=False)
    for a in ((3.2, 3.9, .08, .5), (4.2, 5.0, .08, .5), (6.6, 7.2, .04, .2)):
        door('bot', *a, screws=False)
    for a in ((4.2, 4.7, 2.2, 2.9), (4.25, 4.7, 1.75, 2.0)):
        door('top', *a, screws=False)

    def arrow(cx, cz, L, turn):
        """Thin outlined arrow, as beside the lamps on the pictures."""
        a = math.radians(turn)
        p = [(-.5, -.10), (.18, -.10), (.18, -.22), (.5, 0), (.18, .22), (.18, .10), (-.5, .10), (-.5, -.10)]
        G['mark'].line([px('side', (cx + L * (u_ * math.cos(a) - w_ * math.sin(a)), cz + L * (u_ * math.sin(a) + w_ * math.cos(a)))) for u_, w_ in p], fill=255, width=4, joint='curve')
    arrow(2.52, .10, .50, 0); arrow(1.36, -.38, .56, 118)
    for x_, z_ in ((3.15, -.98), (5.0, -.98), (5.55, .42), (5.7, -.45), (2.2, -.98)):       # small service marks
        G['mark'].rectangle((*px('side', (x_, z_ + .012)), *px('side', (x_ + .10, z_ - .012))), fill=230)
    SOOT = []
else:
    SKIN, UNDER, SPLIT = (.225, .250, .235), (.415, .490, .520), lambda x: -.52 + np.clip((x - 6) * .10, 0, .50) - .7 * np.clip((1.5 - x) / .8, 0, 1)
    for x in (1.05, 1.9, 3.0, 4.1, 5.2, 6.4, 7.5, 8.6):
        line('side', [(x, -1.2), (x, 1.0)]); line('bot', [(x, 0), (x, 1.0)]); line('top', [(x, 0), (x, .9)])
    for x in (9.6, 10.6, 11.4, 12.2):
        line('side', [(x, -.7 + (x - 9.6) * .16), (x, .92)]); line('bot', [(x, 0), (x, .5)]); line('top', [(x, 0), (x, .5)])
    line('side', [(.9, -.12), (8.6, -.05)]); line('side', [(1.2, -.72), (8.0, -.66)]); line('side', [(8.6, .22), (12.6, .26)]); line('side', [(4.2, .62), (8.2, .62)]); line('side', [(4.3, 1.34), (7.6, 1.30)])
    line('side', [(1.62, -.55), (2.05, -.55), (2.08, .30)], 4); line('side', [(3.02, .36), (3.0, -.55), (1.62, -.55)], 4)
    for a in ((3.15, 3.95, -.55, -.2), (4.25, 5.05, -.55, -.2), (5.35, 6.2, -.58, -.2), (6.55, 7.3, -.55, -.18), (7.65, 8.4, -.45, -.1), (4.4, 5.0, .02, .5), (5.4, 6.2, .08, .5), (6.6, 7.35, .06, .5), (7.7, 8.4, .06, .5), (8.8, 9.4, -.2, .16),
              (9.8, 10.4, -.12, .18), (10.8, 11.2, .0, .22), (4.6, 5.6, .72, 1.24), (5.75, 6.7, .72, 1.24), (4.2, 4.5, .74, .98), (8.8, 9.3, .32, .66), (9.8, 10.3, .34, .66), (1.12, 1.6, -.48, -.18)):
        door('side', *a)
    for z in (1.15, 1.7, 2.2):
        line('side', [(10.7 + z * .75, z), (13.7, z)])
    for x in (11.6, 12.1, 12.6):
        line('side', [(x, .8), (x + .85, 2.6)])
    line('side', [(12.72, .6), (13.32, 2.6)], 5, rivets=False)
    for y in (1.1, 1.5, 1.95, 2.4, 2.85, 3.3):
        line('top', [(5.0, y), (6.8, y)]); line('bot', [(5.0, y), (6.8, y)])
    line('top', [(5.42, .9), (5.52, 3.4)]); line('bot', [(5.42, .9), (5.52, 3.4)]); line('top', [(6.25, 1.0), (6.12, 3.4)], 5, rivets=False)
    line('top', [(10.95, .3), (11.0, 2.0)]); line('top', [(11.62, .3), (11.6, 2.0)], 5, rivets=False)
    for a in ((4.4, 5.2, .1, .4), (5.9, 6.8, .1, .4), (7.0, 7.9, .1, .4), (4.7, 5.7, .75, 1.2), (5.9, 6.9, .75, 1.2), (5.6, 6.0, 1.6, 1.9), (5.6, 6.0, 2.5, 2.8)):
        door('top', *a)
    for a in ((1.3, 2.4, .05, .3), (4.6, 5.9, .35, .8), (3.2, 3.9, .1, .6), (6.6, 7.3, .1, .6), (7.8, 8.4, .1, .5), (5.6, 6.0, 1.6, 1.9)):
        door('bot', *a)
    walkway('top', 5.5, 6.25, 1.0, 1.75)
    SOOT = [((7.4, 1.05), (10.4, .75), .42, .50)]

half = lambda im: np.asarray(im.resize((N, N), Image.BOX), np.float32) / 255
soft = lambda im, r: im.filter(ImageFilter.GaussianBlur(r))
g, s, t, w = half(groove), half(seam), half(tint), half(worn)
near = np.asarray(soft(groove.resize((N, N), Image.BOX), 4), np.float32) / 255


def noise(cx, cy, octaves=1):
    out, amp = np.zeros((N, N), np.float32), 1.
    for _ in range(octaves):
        a = (rng.random((cy, cx)) * 255).astype(np.uint8)
        out += amp * (np.asarray(Image.fromarray(a).resize((N, N), Image.BICUBIC), np.float32) / 255 - .5)
        cx, cy, amp = min(N, cx * 2), min(N, cy * 2), amp * .5
    return out


v, u = np.mgrid[0:N, 0:N].astype(np.float32)
x, q = u * ATLAS / N - .5, v * ATLAS / N
z = np.where(q < 4.9, ZTOP - (q - ROWS['side']), np.where(q < 8.8, 9, -9))                 # height on the side view, far up on top and far down below
c = np.empty((N, N, 3), np.float32); c[:] = SKIN
if UNDER:
    edge = 1 / (1 + np.exp(-((SPLIT(x) - z) + noise(24, 24, 2) * .10) / .035))
    edge = np.where(q > 8.8, np.clip((x - .7) / .8, 0, 1) ** 2, edge)                         # the nose is dark all round
    c += (np.array(UNDER, np.float32) - c) * edge[..., None]
fade = noise(22, 20, 3)
c *= (1 + fade * (.10 if NAME == 'thunder' else .20) + noise(260, 260, 2) * .07 + (t - .5) * (t > 0) * .16)[..., None]
c += (np.array((.47, .47, .41), np.float32) - c) * (np.clip(noise(40, 36, 3) - .12, 0, 1) * .35)[..., None]          # sun-bleached patches
run = noise(700, 9, 2)                                                                      # rain marks run down the sides
c *= (1 - np.clip(run, 0, 1) * (.05 if NAME == 'thunder' else .22) * (q < 4.9))[..., None]
c += (c * 1.28 - c) * (s * .45)[..., None]
c *= (1 - .30 * near - .55 * g)[..., None]
c += (np.array((.13, .13, .125), np.float32) - c) * (w * (.72 + noise(1024, 1024) * .3))[..., None]                   # grit where the crew walks
for (x0, z0), (x1, z1), r, k in SOOT:                                                       # exhaust stains
    a = np.clip((x - x0) / (x1 - x0), 0, 1)
    d = np.exp(-((z - (z0 + (z1 - z0) * a)) / (r * (.55 + .6 * a))) ** 2) * (x > x0 - .3) * (1 - a) ** .7
    c *= (1 - k * d)[..., None]
rough = np.clip(.68 + noise(180, 180, 2) * .10 - .06 * s + .08 * g + .16 * w, .3, 1)
metal = np.zeros((N, N), np.float32)
chips = np.clip((noise(900, 900) + noise(60, 60) * .8 - .62) * 6, 0, 1) * np.clip(s * 2 + w, 0, 1)                      # paint worn off along the edges
c += (np.array((.50, .50, .48), np.float32) - c) * (chips * .75)[..., None]
metal += chips * .7; rough -= chips * .25

k_ = half(mark)                                                                              # orange service marks
c += (np.array((.72, .27, .13), np.float32) - c) * (k_ * .85)[..., None]

# rotor blade: dark, with a metal nose, a yellow tip and wear toward it
b = q > 12.75
sp, ch = (x + .5 - .3) / 7.0, (q - ROWS['blade'] - .1) / .6
col = np.empty((N, N, 3), np.float32); col[:] = (.105, .108, .105)
col *= (1 + noise(90, 200, 2) * .35)[..., None]
col += (np.array((.40, .40, .39), np.float32) - col) * (np.exp(-(ch / .07) ** 2) * np.clip(.25 + sp, 0, 1))[..., None]
if NAME == 'thunder':
    col *= 1.5
    col[sp > .975] = (.62, .63, .62)
else:
    col[(sp > .945) & (sp < .99)] = (.70, .53, .08)
if NAME == 'alligator':
    for a in (.86, .90):
        col[(sp > a) & (sp < a + .02)] = (.62, .12, .08)
c = np.where(b[..., None], col, c)
rough = np.where(b, .62, rough); metal = np.where(b, 0, metal)

ao = np.ones((N, N), np.float32)
Image.fromarray((np.clip(c, 0, 1) * 255).astype(np.uint8)).save(f'{NAME}_base.png')
Image.fromarray((np.clip(np.stack([ao, rough, metal], -1), 0, 1) * 255).astype(np.uint8)).save(f'{NAME}_orm.png')
h = np.where(b, 0, -1.25 * g + .22 * s + noise(48, 48, 2) * .30 + w * noise(1500, 1500) * .5)
dx, dy = np.roll(h, -1, 1) - np.roll(h, 1, 1), np.roll(h, -1, 0) - np.roll(h, 1, 0)
n = np.stack([-dx * .55, dy * .55, np.ones_like(h)], -1)
n /= np.linalg.norm(n, axis=-1, keepdims=True)
Image.fromarray((n * 127.5 + 127.5).astype(np.uint8)).save(f'{NAME}_normal.png')

# ---------------------------------------------------------------- markings. Quarter by quarter, v counted from the bottom as in the build scripts
W, HH = 1024, 1024
ink = dict(apache=(22, 23, 21), alligator=(222, 224, 220), thunder=(14, 14, 13))[NAME]
im = Image.new('RGBA', (W, HH), (*ink, 0))
d = ImageDraw.Draw(im)


def text(s_, box, colour=(*ink, 255), font=FONT):
    x0, y0, x1, y1 = [int(a * W) for a in (box[0], 1 - box[3], box[2], 1 - box[1])]
    f = ImageFont.truetype(font, 200)
    l, t_, r, b_ = d.textbbox((0, 0), s_, font=f)
    tmp = Image.new('RGBA', (r - l + 8, b_ - t_ + 8), (*colour[:3], 0))
    ImageDraw.Draw(tmp).text((4 - l, 4 - t_), s_, font=f, fill=colour)
    k = min((x1 - x0) / tmp.width, (y1 - y0) / tmp.height)
    tmp = tmp.resize((max(1, int(tmp.width * k)), max(1, int(tmp.height * k))), Image.LANCZOS)
    im.alpha_composite(tmp, (x0 + (x1 - x0 - tmp.width) // 2, y0 + (y1 - y0 - tmp.height) // 2))


def star(cx, cy, R, fill, turn=0):
    d.polygon([(cx + R * (1 if i % 2 == 0 else .382) * math.sin(math.pi * i / 5 + turn), cy - R * (1 if i % 2 == 0 else .382) * math.cos(math.pi * i / 5 + turn)) for i in range(10)], fill=fill)


if NAME == 'apache':
    text('UNITED STATES ARMY', (0, .5, 1, .72))
    d.ellipse((22, 22, 234, 234), outline=(*ink, 255), width=16); star(128, 128, 84, (*ink, 255))
    text('LF 64', (.27, .78, .62, .88)); text('00-5164', (.27, .89, .62, .99))
    d.polygon([(int(.69 * W), int(.155 * W)), (int(.645 * W), int(.245 * W)), (int(.735 * W), int(.245 * W))], fill=(205, 160, 30, 255)); text('RESCUE', (.65, .76, .73, .785), (30, 25, 10, 255))
elif NAME == 'thunder':
    text('ARMY', (0, .86, .5, .98)); text('A001', (0, .60, .60, .84))
else:
    for k, col_ in ((112, (225, 226, 222, 255)), (100, (28, 62, 140, 255)), (91, (225, 226, 222, 255)), (82, (176, 28, 30, 255))):
        star(128, 134, k, col_)
    text('52', (.27, .75, .62, .99), (214, 172, 44, 255))
    text('ВКС РОССИИ', (0, .5, 1, .68))
    text('RF-91352', (.66, .80, .98, .92))
im.save(f'{NAME}_decal.png')

# ---------------------------------------------------------------- blur of a turning rotor: faint, with a brighter edge where the tips pass
r = np.linspace(0, 1, 512)
al = (.17 * (1 - .45 * r) + .05 * np.exp(-((r - .965) / .018) ** 2)) * np.clip((1 - r) / .012, 0, 1) * np.clip(r / .06, 0, 1)
yel = np.exp(-((r - .965) / .016) ** 2)
rgb = np.stack([.07 + .38 * yel, .07 + .27 * yel, .07 + .02 * yel], -1) if NAME != 'thunder' else np.stack([.07 + .75 * yel] * 3, -1)       # the Thunder's tips are pale
strip = np.dstack([np.repeat(rgb[None], 8, 0), np.repeat(al[None, :, None], 8, 0)])
Image.fromarray((np.clip(strip, 0, 1) * 255).astype(np.uint8), 'RGBA').save('thunder_blur.png' if NAME == 'thunder' else 'rotor_blur.png')
