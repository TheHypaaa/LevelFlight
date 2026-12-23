"""B-21 Raider for LevelFlight, built from nothing. Usage: python build_b21.py outdir

The skin is two height fields, top(x, y) and bot(x, y), over the outline of the aircraft.
Design frame in metres: x aft from the nose, y toward the left wing tip, z up. Only the left
half is described; the right half mirrors it. Needs numpy and Pillow.
"""
import io
import json
import math
import os
import struct
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
CG = 9.5                       # the model's origin, metres aft of the nose

# ------------------------------------------------------------------ outline
SWEEP = 0.675                  # tan of the leading edge sweep, about 34 degrees
SPAN, TAIL, CHORD = 22.5, 16.8, 5.2
TIP_X = SWEEP * SPAN + .25
NOTCH = (TAIL - CHORD) / (2 * SWEEP)                       # where the trailing edge turns
CLIP = (TIP_X + SWEEP * SPAN - CHORD) / (2 * SWEEP)        # where the raked tip begins


def le(y):
    return SWEEP * np.abs(y)


def te(y):
    y = np.abs(y)
    return np.where(y < NOTCH, TAIL - SWEEP * y, np.where(y < CLIP, CHORD + SWEEP * y, TIP_X + SWEEP * (SPAN - y)))


# ------------------------------------------------------------------ surface
def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def foil(c, nose, tail):
    """Section shape: 0 at both edges and 1 at its thickest."""
    c = np.clip(c, 0, 1)
    peak = nose / (nose + tail)
    return (c ** nose * (1 - c) ** tail) / (peak ** nose * (1 - peak) ** tail)


INLET_Y, NAC_Y = 3.9, 3.75


def inlet_x(y):
    """Station of the inlet lip, which runs parallel to the leading edge."""
    return 5.15 + SWEEP * (np.abs(y) - INLET_Y) * .9


DUCT_Y, INLET_SPAN = (2.85, 4.65), (2.7, 4.95)


def duct_x(y):
    return 11.6 - .35 * np.abs(np.abs(y) - 3.75)


def duct(x, y):
    """1 inside the exhaust trough on top of the wing."""
    y = np.abs(y)
    return step(DUCT_Y[0], DUCT_Y[0] + .15, y) * (1 - step(DUCT_Y[1] - .15, DUCT_Y[1], y)) * step(0, .3, x - duct_x(y))


def chordwise(x, y):
    return (x - le(y)) / np.maximum(te(y) - le(y), 1e-6)


def top(x, y):
    y = np.abs(y)
    c = chordwise(x, y)
    # Thin outer wing that swells into the body.
    z = foil(c, .72, 1.05) * (.09 + .27 * (1 - step(7, 22.5, y)) + .62 * np.exp(-(y / 5.2) ** 2.4))
    # Crew station and spine.
    spine = step(1.3, 5.6, x) * (1 - step(6.6, 16.0, x) ** .9)
    z = z + 1.18 * spine * np.exp(-(y / (1.35 + .55 * step(3, 9, x))) ** 2.6)
    # Engine housings. The front is a sharp lip above the inlet.
    d = x - inlet_x(y)
    nac = step(0, .16, d) * (.62 + .38 * step(0, 3.0, d)) * (1 - step(7.2, 12.6, x))
    z = z + .80 * nac * np.exp(-(np.abs(y - NAC_Y) / 1.62) ** 4)
    # The skin dips ahead of the inlet to feed it.
    z = z - .10 * step(-2.0, -.1, d) * (1 - step(0, .16, d)) * np.exp(-(np.abs(y - INLET_Y) / 1.2) ** 4)
    return z - .16 * duct(x, y) * (1 - step(.93, 1.0, c))


def bot(x, y):
    y = np.abs(y)
    c = chordwise(x, y)
    z = foil(c, .80, .95) * (.07 + .20 * (1 - step(8, 22.5, y)) + .42 * np.exp(-(y / 6.0) ** 2.6))
    keel = step(.8, 5.2, x) * (1 - step(10.5, 16.2, x))
    return -(z + .74 * keel * np.exp(-(y / 3.3) ** 4))


# ------------------------------------------------------------------ texture atlas: left half, top above bottom
N = 2048
AX, AY = N / 23.0, N / 2 / 18.2          # pixels per metre across the span and along the aircraft


def uv(x, y, under):
    return (np.abs(y) + .2) * AX / N, ((x + .1) * AY + (N / 2 if under else 0)) / N


def paint():
    rng = np.random.default_rng(21)
    S = 2                                # drawn at twice the size
    groove, seam, tint, dark = (Image.new('L', (N * S, N * S)) for _ in range(4))
    G = {k: ImageDraw.Draw(v) for k, v in dict(groove=groove, seam=seam, tint=tint, dark=dark).items()}

    def px(p, under):
        u, v = uv(p[0], p[1], under)
        return u * N * S, v * N * S

    def line(pts, under=False, layer='groove', w=2, v=255):
        G[layer].line([px(p, under) for p in pts], fill=v, width=w, joint='curve')

    def area(pts, under=False, layer='tint', v=255):
        G[layer].polygon([px(p, under) for p in pts], fill=v)

    def saw(a, b, n, d):
        a, b = np.array(a, float), np.array(b, float)
        t = b - a
        m = np.array([-t[1], t[0]]) / np.linalg.norm(t)
        return [tuple(a + t * i / (2 * n) + m * (d if i % 2 else 0)) for i in range(2 * n + 1)]

    def seams(pts, under=False):
        line(pts, under, 'seam', 9, 210)
        line(pts, under)

    ys = np.linspace(0, SPAN, 200)
    for under in (False, True):
        # Leading and trailing edges are a different material.
        area([(le(y), y) for y in ys] + [(le(y) + .42 + .25 * math.exp(-y / 4), y) for y in ys[::-1]], under)
        area([(te(y), y) for y in ys] + [(te(y) - .22, y) for y in ys[::-1]], under)
        line([(le(y) + .42 + .25 * math.exp(-y / 4), y) for y in ys], under, 'groove', 2, 170)
        # Control surfaces along the trailing edge.
        for a, b in ((9.2, 12.4), (12.5, 15.6), (15.7, 18.4)):
            hinge = 1.15
            seams([(te(a) - .02, a), (te(a) - hinge, a), (te(b) - hinge, b), (te(b) - .02, b)], under)
        # Span and chord joints, faint.
        for y in (7.4, 11.0, 14.6, 18.0):
            line([(le(y) + .5, y), (te(y) - 1.2, y)], under, 'groove', 2, 105)
        line([(le(y) + 2.1, y) for y in np.linspace(7.4, 20, 30)], under, 'groove', 2, 105)
        line([(le(y) + 3.4, y) for y in np.linspace(7.4, 18.4, 30)], under, 'groove', 2, 80)
    # Top: escape hatches, refuelling receptacle, engine panels.
    seams(saw((5.0, .34), (5.0, 1.15), 2, .08) + [(6.35, 1.2)] + saw((6.35, 1.2), (6.35, .34), 2, .08) + [(5.0, .34)])
    seams([(7.6, 0), (7.6, .28), (8.0, .42), (8.9, .42), (9.2, .28), (9.2, 0)])
    line([(6.9, .9), (7.5, .5)], False, 'seam', 12, 255)
    line([(9.3, .5), (9.9, .9)], False, 'seam', 12, 255)
    seams(saw((6.5, 2.4), (5.9, 5.0), 5, .14))
    seams(saw((11.1, 2.4), (11.1, 5.1), 5, .14))
    seams([(6.5, 2.4), (11.1, 2.4)])
    seams([(6.3, 5.1), (11.1, 5.1)])
    line([(8.6, 2.4), (8.6, 5.1)], False, 'groove', 2, 160)
    seams([(6.9, 3.2), (7.5, 3.2), (7.8, 3.75), (7.5, 4.3), (6.9, 4.3), (6.6, 3.75), (6.9, 3.2)])
    seams(saw((10.2, 0), (10.2, 2.4), 4, .12))
    seams(saw((13.4, 0), (13.4, 2.4), 4, .12))
    for x, y in ((9.7, 1.5), (12.1, 6.4), (10.9, 6.2)):
        seams([(x - .28, y), (x, y + .22), (x + .28, y), (x, y - .22), (x - .28, y)])
    # Bottom: weapon bay, gear doors, access panels.
    seams([(BAY[0], 0), (BAY[0], BAY[2]), (BAY[1], BAY[2]), (BAY[1], 0)], True)
    seams([(BAY[0], .012), (BAY[1], .012)], True)
    seams([(2.7, 0), (2.7, .42), (4.9, .5), (4.9, 0)], True)
    seams(saw((7.7, 2.6), (7.7, 4.2), 2, .1) + [(11.0, 4.2)] + saw((11.0, 4.2), (11.0, 2.6), 2, .1) + [(7.7, 2.6)], True)
    seams([(7.7, 3.4), (11.0, 3.4)], True)
    for x, y in ((5.7, 1.0), (5.9, 2.6), (12.6, 1.2), (12.4, 3.0), (9.3, 5.6), (10.6, 7.6), (13.9, 12.6)):
        seams([(x - .3, y), (x, y + .24), (x + .3, y), (x, y - .24), (x - .3, y)], True)
    # Dark ducts.
    q = np.linspace(DUCT_Y[0] + .08, DUCT_Y[1] - .08, 24)
    area([(duct_x(y) + .15, y) for y in q] + [(float(te(y)) - .5, y) for y in q[::-1]], False, 'dark', 110)
    area([(duct_x(y) + .1, y) for y in q] + [(duct_x(y) + .8, y) for y in q[::-1]], False, 'dark')

    half = lambda im: np.asarray(im.resize((N, N), Image.BOX), np.float32) / 255
    soft = lambda im, r: im.filter(ImageFilter.GaussianBlur(r))
    g, s, t, d = half(groove), half(seam), half(soft(tint, 3)), half(soft(dark, 5))

    def noise(cx, cy, octaves=1):
        out, amp = np.zeros((N, N), np.float32), 1.
        for _ in range(octaves):
            a = (rng.random((cy, cx)) * 255).astype(np.uint8)
            out += amp * (np.asarray(Image.fromarray(a).resize((N, N), Image.BICUBIC), np.float32) / 255 - .5)
            cx, cy, amp = cx * 2, cy * 2, amp * .5
        return out

    # Occlusion from the shape itself: anything lower than its surroundings is shaded.
    vv, uu = np.mgrid[0:N, 0:N].astype(np.float32)
    y, xx = uu / AX - .2, np.where(vv < N / 2, vv, vv - N / 2) / AY - .1
    inside = (xx > le(y)) & (xx < te(y)) & (y > 0)
    z = np.where(inside, np.where(vv < N / 2, top(xx, y), -bot(xx, y)), 0).astype(np.float32)
    small = Image.fromarray(np.clip(z * 80, 0, 255).astype(np.uint8)).resize((512, 512), Image.BOX)
    wide = np.asarray(small.filter(ImageFilter.GaussianBlur(9)).resize((N, N), Image.BICUBIC), np.float32) / 80
    ao = np.clip(1 - .55 * np.clip(wide - z, 0, 1), .45, 1)

    c = np.full((N, N, 3), (.655, .675, .690), np.float32)
    c += (np.array((.585, .605, .622), np.float32) - c) * (t * .9)[..., None]
    c += (noise(14, 12, 3) * .030 + noise(300, 300, 2) * .016)[..., None]
    streak = noise(420, 6, 2)                                       # rain and airflow marks run aft
    c += (streak * .022)[..., None]
    c += (np.array((.72, .735, .745), np.float32) - c) * (s * .35)[..., None]
    near = np.asarray(soft(groove.resize((N, N), Image.BOX), 5), np.float32) / 255
    c *= (1 - .22 * near - .42 * g)[..., None]
    heat = step(12.2, 13.2, xx) * np.exp(-((y - 3.75) / 1.5) ** 4) * (vv < N / 2)
    c += (np.array((.47, .455, .44), np.float32) - c) * (heat * .55)[..., None]
    c *= (.62 + .38 * ao)[..., None]
    c += (np.array((.035, .036, .040), np.float32) - c) * np.clip(d * 1.1, 0, 1)[..., None]
    base = Image.fromarray((np.clip(c, 0, 1) * 255).astype(np.uint8))
    rough = np.clip(.56 + noise(200, 200, 2) * .08 - .05 * s + .1 * g + .25 * d + .08 * t, 0, 1)
    orm = Image.fromarray((np.stack([ao, rough, .12 * (1 - d)], -1) * 255).astype(np.uint8))
    h = -1.1 * g + .25 * s + noise(60, 60, 2) * .35
    dx, dy = np.roll(h, -1, 1) - np.roll(h, 1, 1), np.roll(h, -1, 0) - np.roll(h, 1, 0)
    n = np.stack([-dx * .5, dy * .5, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return base, orm, Image.fromarray((n * 127.5 + 127.5).astype(np.uint8))


def decals():
    im = Image.new('RGBA', (1024, 512), (96, 102, 108, 0))
    d = ImageDraw.Draw(im)
    ink, pale = (92, 99, 106, 235), (176, 182, 187, 235)
    cx, cy, R = 256, 256, 118
    d.rectangle((cx - 2 * R, cy - 46, cx + 2 * R, cy + 40), fill=ink)
    d.rectangle((cx - 2 * R + 12, cy - 34, cx + 2 * R - 12, cy + 28), fill=pale)
    d.rectangle((cx - 2 * R + 12, cy - 13, cx + 2 * R - 12, cy + 7), fill=ink)
    d.ellipse((cx - R, cy - R, cx + R, cy + R), fill=ink)
    d.polygon([(cx + (R - 6) * (1 if i % 2 == 0 else .382) * math.sin(math.pi * i / 5), cy - (R - 6) * (1 if i % 2 == 0 else .382) * math.cos(math.pi * i / 5)) for i in range(10)], fill=pale)
    f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 150)
    for s, y in (('LF 021', 256),):
        b = d.textbbox((0, 0), s, font=f)
        d.text((768 - (b[0] + b[2]) / 2, y - (b[1] + b[3]) / 2), s, font=f, fill=ink)
    return im


# ------------------------------------------------------------------ meshes
BAY = (6.6, 11.4, 1.5)         # weapon bay: front, back and half width


class Part:
    def __init__(self):
        self.p, self.n, self.t, self.i, self.count = [], [], [], [], 0

    def add(self, p, n, t, i):
        """Points in the design frame; triangles wind anticlockwise seen from outside in glTF space."""
        self.p.append(np.stack([p[:, 1], p[:, 2], CG - p[:, 0]], -1))
        self.n.append(np.stack([n[:, 1], n[:, 2], -n[:, 0]], -1))
        self.t.append(t)
        self.i.append(np.asarray(i).reshape(-1, 3) + self.count)
        self.count += len(p)

    def arrays(self, at=(0, 0, 0)):
        p, n, i = np.concatenate(self.p), np.concatenate(self.n), np.concatenate(self.i)
        # Turn every triangle to agree with its normals.
        a, b, c = p[i[:, 0]], p[i[:, 1]], p[i[:, 2]]
        cr = np.cross(b - a, c - a)
        keep = np.linalg.norm(cr, axis=1) > 1e-9
        i, cr = i[keep], cr[keep]
        bad = np.einsum('ij,ij->i', cr, n[i].mean(1)) < 0
        i[bad] = i[bad][:, ::-1]
        return (p - np.array(at)).astype('<f4'), n.astype('<f4'), np.concatenate(self.t).astype('<f4'), i.astype('<u4')


def normals(f, x, y, sign):
    e = .02
    # One-sided at the edges, where the outline ends.
    x0, x1 = np.maximum(x - e, le(y)), np.minimum(x + e, te(y))
    zx = (f(x1, y) - f(x0, y)) / np.maximum(x1 - x0, 1e-3)
    zy = (f(x, np.abs(y) + e) - f(x, np.abs(np.abs(y) - e))) / (2 * e) * np.sign(y)
    zy = np.where(np.abs(y) < e, 0, zy)
    n = np.stack([-np.clip(zx, -4, 4), -np.clip(zy, -2, 2), np.ones_like(x)], -1) * sign
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


# Stations across the half span, close together where the shape changes fast, with one on every corner.
YS = np.unique(np.round(np.concatenate([
    np.linspace(0, 2.4, 19), np.linspace(2.4, 5.4, 41), np.linspace(5.4, NOTCH, 13), np.linspace(NOTCH, CLIP, 24), np.linspace(CLIP, SPAN - .01, 9), [BAY[2], *DUCT_Y, *INLET_SPAN]]), 4))


def rows(y, under):
    """Chordwise stations at one place across the span."""
    a, b = float(le(y)), float(te(y))
    if b - a < .02:
        b = a + .02
    ease = lambda n: .5 * np.linspace(0, 1, n) + .25 * (1 - np.cos(np.pi * np.linspace(0, 1, n)))    # closer together at both ends
    # Edges in the shape get the same station number in every row, so they come out straight.
    if under:
        corners = [(0, a), (18, BAY[0]), (44, BAY[1]), (60, b)] if y < 3 else None
    else:
        i, d = float(inlet_x(y)), float(duct_x(y))
        corners = [(0, a), (14, i - .01), (15, i + .07), (16, i + .16), (42, d), (43, d + .15), (44, d + .3), (60, b)] if y < 5.6 else None
    if not corners:
        return a + (b - a) * ease(61)
    x = np.zeros(61)
    for (k0, x0), (k1, x1) in zip(corners[:-1], corners[1:]):
        x[k0:k1 + 1] = x0 + (x1 - x0) * ease(k1 - k0 + 1)
    return x


def skin(body, doors, mouth):
    for under in (False, True):
        f, sign = (bot, -1) if under else (top, 1)
        for side in (1, -1):
            X = np.stack([rows(y, under) for y in YS])
            Y = np.repeat(YS[:, None], X.shape[1], 1)
            Z = f(X, Y)
            Z[:, 0] = Z[:, -1] = 0
            P = np.stack([X, Y * side, Z], -1).reshape(-1, 3)
            Nn = normals(f, X.ravel(), Y.ravel() * side, sign)
            u, v = uv(X.ravel(), Y.ravel(), under)
            T = np.stack([u, v], -1)
            m, w = X.shape
            a = (np.arange(m - 1)[:, None] * w + np.arange(w - 1)[None]).ravel()
            q = np.stack([a, a + 1, a + w, a + 1, a + w + 1, a + w], -1).reshape(-1, 6)
            if under:                                                 # the bay doors are part of the belly, cut out along grid lines
                mid = P[q].mean(1)
                cut = (mid[:, 0] > BAY[0]) & (mid[:, 0] < BAY[1]) & (np.abs(mid[:, 1]) < BAY[2])
                doors[side].add(P, Nn, T, q[cut])
                inner = P.copy()
                inner[:, 2] += .07
                doors[side].add(inner, -Nn, np.full_like(T, .9995), q[cut])
                q = q[~cut]
            else:                                                     # the step under each inlet lip is the way in
                at, k = Y.ravel()[a], a % w
                cut = np.repeat((k >= 14) & (k < 16) & (at > INLET_SPAN[0] - .001) & (at < INLET_SPAN[1] - .001), 2)
                mouth.add(P, Nn, T, q.reshape(-1, 3)[cut])
                q = q.reshape(-1, 3)[~cut]
            body.add(P, Nn, T, q)


def patch(part, corners, f, sign, lift, t=((0, 0), (1, 0), (1, 1), (0, 1)), n=14, side=1):
    """A piece that follows the skin, `lift` metres above it, over a quadrilateral in (x, y)."""
    a, b, c, d = (np.array(q, float) for q in corners)
    ta, tb, tc, td = (np.array(q, float) for q in t)
    s, r = (g.ravel()[:, None] for g in np.meshgrid(np.linspace(0, 1, n), np.linspace(0, 1, n)))
    mix = lambda a, b, c, d: (a * (1 - s) + b * s) * (1 - r) + (d * (1 - s) + c * s) * r
    q = mix(a, b, c, d)
    x, y = q[:, 0], q[:, 1] * side
    nn = normals(f, x, y, sign)
    p = np.stack([x, y, f(x, y)], -1) + nn * lift
    k = (np.arange(n - 1)[:, None] * n + np.arange(n - 1)[None]).ravel()
    part.add(p, nn, mix(ta, tb, tc, td), np.stack([k, k + 1, k + n, k + 1, k + n + 1, k + n], -1))


def flat(part, pts, normal, t=.9995):
    p = np.array(pts, float)
    part.add(p, np.repeat(np.array([normal], float), len(p), 0), np.full((len(p), 2), t), [(0, i, i + 1) for i in range(1, len(p) - 1)])


def bay(part):
    x0, x1, w = BAY
    roof = .62
    xs = np.linspace(x0, x1, 9)
    for s in (1, -1):
        for a, b in zip(xs[:-1], xs[1:]):
            flat(part, [(a, w * s, float(bot(a, w))), (b, w * s, float(bot(b, w))), (b, w * s, roof), (a, w * s, roof)], (0, -s, 0))
        for x, n in ((x0, 1), (x1, -1)):
            ys = np.linspace(0, w, 5)
            for a, b in zip(ys[:-1], ys[1:]):
                flat(part, [(x, a * s, float(bot(x, a))), (x, b * s, float(bot(x, b))), (x, b * s, roof), (x, a * s, roof)], (n, 0, 0))
    flat(part, [(x0, -w, roof), (x1, -w, roof), (x1, w, roof), (x0, w, roof)], (0, 0, -1))


# ------------------------------------------------------------------ GLB
def write(path, nodes, materials, images):
    """nodes: (name, position, [(Part, material index)])"""
    blob, views, acc, meshes, out = bytearray(), [], [], [], []

    def view(b, target=None):
        while len(blob) % 4:
            blob.append(0)
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(b), **({'target': target} if target else {})})
        blob.extend(b)
        return len(views) - 1

    def accessor(a, kind, comp, target, bounds=False):
        acc.append({'bufferView': view(a.tobytes(), target), 'componentType': comp, 'count': a.size if kind == 'SCALAR' else len(a), 'type': kind,
                    **({'min': a.min(0).tolist(), 'max': a.max(0).tolist()} if bounds else {})})
        return len(acc) - 1

    tris = 0
    for name, at, parts in nodes:
        prims = []
        for part, mat in parts:
            p, n, t, i = part.arrays(at)
            used = np.unique(i)
            back = np.zeros(len(p), '<u4')
            back[used] = np.arange(len(used))
            p, n, t, i = p[used], n[used], t[used], back[i].astype('<u4')
            tris += len(i)
            prims.append({'attributes': {'POSITION': accessor(p, 'VEC3', 5126, 34962, True), 'NORMAL': accessor(n, 'VEC3', 5126, 34962), 'TEXCOORD_0': accessor(t, 'VEC2', 5126, 34962)},
                          'indices': accessor(i.ravel(), 'SCALAR', 5125, 34963), 'material': mat})
        meshes.append({'name': name, 'primitives': prims})
        out.append({'name': name, 'mesh': len(meshes) - 1, 'translation': [float(v) for v in at]})
    ims = []
    for im, fmt in images:
        b = io.BytesIO()
        im.save(b, fmt, **({'quality': 90, 'subsampling': 0} if fmt == 'JPEG' else {}))
        ims.append({'bufferView': view(b.getvalue()), 'mimeType': f'image/{fmt.lower()}'})
    j = {'asset': {'version': '2.0', 'generator': 'build_b21.py', 'copyright': 'LevelFlight project'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(out)))}], 'nodes': out,
         'meshes': meshes, 'materials': materials, 'textures': [{'source': k, 'sampler': 0} for k in range(len(ims))], 'images': ims,
         'samplers': [{'magFilter': 9729, 'minFilter': 9987}], 'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}]}
    while len(blob) % 4:
        blob.append(0)
    j['buffers'][0]['byteLength'] = len(blob)
    head = json.dumps(j, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(head) + len(blob)) + struct.pack('<I4s', len(head), b'JSON') + head + struct.pack('<I4s', len(blob), b'BIN\0') + blob)
    print(os.path.basename(path), tris, 'triangles', round(os.path.getsize(path) / 1e6, 2), 'MB')


body, glass, frame, marks, mouth, inside = (Part() for _ in range(6))
doors = {1: Part(), -1: Part()}
skin(body, doors, mouth)
bay(inside)
for s in (1, -1):
    # A forward pane and a long swept side pane on each side, each in a dark surround.
    for grow, part, lift in ((.05, frame, .006), (0, glass, .014)):
        g = grow
        patch(part, [(3.05 - g, .07 - g * .4), (3.62 - g, .80 + g), (4.12 + g, .70 + g), (3.72 + g, .07 - g * .4)], top, 1, lift, side=s)
        patch(part, [(3.86 - g, .93 - g * .5), (4.55 - g, 1.30 + g), (5.25 + g, 1.36 + g), (4.62 + g, .90 - g * .5)], top, 1, lift, side=s)
# Star on the left wing above and the right wing below; the number on the other two. Text reads from behind the aircraft.
E1, E2 = ((0, 0), (0, 1), (.5, 1), (.5, 0)), ((.5, 0), (.5, 1), (1, 1), (1, 0))


def mark(cx, cy, length, height, t, f, sign, lift=.01):
    """Drawn with its top toward the nose."""
    a, b, c, d = (cx - height / 2, cy + length / 2 * sign), (cx + height / 2, cy + length / 2 * sign), (cx + height / 2, cy - length / 2 * sign), (cx - height / 2, cy - length / 2 * sign)
    s = 1 if cy > 0 else -1
    patch(marks, [(x, abs(y)) for x, y in (a, b, c, d)], f, sign, lift, t, side=s)


mark(11.2, 11.2, 3.3, 3.3, E1, top, 1)
mark(11.4, -11.2, 3.0, 3.0, E2, top, 1)
mark(11.2, -11.2, 3.3, 3.3, E1, bot, -1)
mark(11.4, 11.2, 3.0, 3.0, E2, bot, -1)

plain = lambda name, c, metal, rough, **k: {'name': name, 'pbrMetallicRoughness': {'baseColorFactor': [*c, 1], 'metallicFactor': metal, 'roughnessFactor': rough}, **k}
materials = [
    {'name': 'Skin', 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicRoughnessTexture': {'index': 1}}, 'occlusionTexture': {'index': 1}, 'normalTexture': {'index': 2, 'scale': .8}},
    plain('Glass', (.012, .013, .015), .3, .07), plain('Frame', (.05, .052, .055), .1, .6),
    {'name': 'Decal', 'alphaMode': 'BLEND', 'pbrMetallicRoughness': {'baseColorTexture': {'index': 3}, 'metallicFactor': 0, 'roughnessFactor': .6}},
    plain('Bay', (.55, .56, .55), 0, .6, doubleSided=True), plain('Duct', (.012, .012, .013), 0, .8),
]
base, orm, normal = paint()
hinge = {s: (s * BAY[2], float(bot((BAY[0] + BAY[1]) / 2, BAY[2])), 0) for s in (1, -1)}
write(os.path.join(OUT, 'b21.glb'), [
    ('Body', (0, 0, 0), [(body, 0), (glass, 1), (frame, 2), (mouth, 5)]), ('Decals', (0, 0, 0), [(marks, 3)]), ('Bay', (0, 0, 0), [(inside, 4)]),
    ('BayDoor_L', hinge[1], [(doors[1], 0)]), ('BayDoor_R', hinge[-1], [(doors[-1], 0)]),
], materials, [(base, 'JPEG'), (orm, 'JPEG'), (normal, 'JPEG'), (decals(), 'PNG')])
