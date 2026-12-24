"""Texture sheets: a coat of paint with panel lines, wear and dirt, plus matching roughness and normal maps."""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter


class Sheet:
    """Drawn at twice the size. `line` and `area` take places in the 0..1 range."""

    def __init__(self, size, seed):
        self.n, self.S = size, 2; self.rng = np.random.default_rng(seed); s = size * 2
        self.groove, self.seam = Image.new('L', (s, s)), Image.new('L', (s, s)); self.ink = Image.new('RGBA', (s, s), (0, 0, 0, 0))
        self.g, self.s, self.i = ImageDraw.Draw(self.groove), ImageDraw.Draw(self.seam), ImageDraw.Draw(self.ink)

    def px(self, pts):
        return [(u * self.n * self.S, v * self.n * self.S) for u, v in pts]

    def line(self, pts, v=235, w=3, seam=True):
        if seam:
            self.s.line(self.px(pts), fill=int(v * .8), width=w * 4, joint='curve')
        self.g.line(self.px(pts), fill=v, width=w, joint='curve')

    def area(self, pts, c, a=255):
        self.i.polygon(self.px(pts), fill=(*[int(v * 255) for v in c], a))

    def noise(self, cx, cy, octaves=1):
        out, amp = np.zeros((self.n, self.n), np.float32), 1.
        for _ in range(octaves):
            a = (self.rng.random((cy, cx)) * 255).astype(np.uint8); out += amp * (np.asarray(Image.fromarray(a).resize((self.n, self.n), Image.BICUBIC), np.float32) / 255 - .5); cx, cy, amp = cx * 2, cy * 2, amp * .5
        return out

    def images(self, base, rough=.5, metal=.12, shade=None, streaks=(6, 300)):
        """base: a colour or a sheet of them. Returns colour, roughness with metal, and normals."""
        n = self.n; half = lambda im: np.asarray(im.resize((n, n), Image.BOX), np.float32) / 255; g, s = half(self.groove), half(self.seam); near = np.asarray(self.groove.resize((n, n), Image.BOX).filter(ImageFilter.GaussianBlur(4)), np.float32) / 255
        c = np.ones((n, n, 3), np.float32) * np.asarray(base, np.float32); ink = half(self.ink); c += (ink[..., :3] - c) * ink[..., 3:]
        c += (self.noise(9, 9, 3) * .05 + self.noise(200, 200, 2) * .018 + self.noise(*streaks, 2) * .03)[..., None] * (c.mean(-1, keepdims=True) + .15)
        c += (s * .03)[..., None]; c *= (1 - .3 * near - .5 * g)[..., None]
        if shade is not None:
            c *= shade[..., None]
        r = np.clip(rough + self.noise(120, 120, 2) * .1 + .12 * g, 0, 1); orm = np.stack([np.ones_like(r), r, np.full_like(r, metal)], -1)
        h = -1.2 * g + .2 * s + self.noise(60, 60, 2) * .2; dx, dy = np.roll(h, -1, 1) - np.roll(h, 1, 1), np.roll(h, -1, 0) - np.roll(h, 1, 0); m = np.stack([-dx * .5, dy * .5, np.ones_like(h)], -1); m /= np.linalg.norm(m, axis=-1, keepdims=True)
        im = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)); return [im(c), im(orm), im(m * .5 + .5)]
