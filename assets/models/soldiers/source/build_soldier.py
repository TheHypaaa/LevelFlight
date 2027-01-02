"""Builds the soldier, his rifle and his hands, and writes client/public/models/soldier.glb.

    pip install bpy numpy scikit-image && python build_soldier.py [output.glb]

Cloth, gear and hands are described as distances to soft shapes that melt into each other, then skinned. Hard things, like the rifle,
come from the kit the ships are made with. Every part has its own joint at the origin and hangs down from it, so the game can put the
body together in any pose. Metres, x to the right, y up, z ahead. Parts for both sides are built for the right and mirrored in the game.
"""
import math
import os
import sys
import numpy as np
import bpy
from skimage.measure import marching_cubes

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../ships/source'))
from ship_kit import Kit, write  # noqa: E402

CLOTH, CLOTH2, CLOTH3 = (.235, .235, .22), (.165, .17, .162), (.31, .305, .28)
VEST, STRAP, POUCH = (.105, .108, .1), (.075, .077, .072), (.125, .127, .117)
HELMET, RUBBER, GLOVE, BOOT, MASK, LENS = (.15, .153, .145), (.022, .023, .024), (.05, .051, .05), (.06, .055, .048), (.07, .072, .07), (.01, .012, .016)
GUN, POLY, STEEL, BRASS = (.026, .027, .029), (.04, .041, .042), (.07, .072, .075), (.3, .2, .07)
A = lambda *q: np.array(q, float)


# ------------------------------------------------------------------ soft shapes: p is (n, 3)
def ball(p, c, r): return (np.linalg.norm((p - A(*c)) / A(*r), axis=1) - 1) * min(r)
def limb(p, a, b, ra, rb):
    a, b = A(*a), A(*b); d = b - a; t = np.clip((p - a) @ d / (d @ d), 0, 1); return np.linalg.norm(p - a - t[:, None] * d, axis=1) - (ra + (rb - ra) * t)
def turn(p, c, rx=0., ry=0., rz=0.):
    q = p - A(*c)
    for ax, t in ((2, rz), (1, ry), (0, rx)):
        if t: i, j = [(1, 2), (2, 0), (0, 1)][ax]; u, v = q[:, i].copy(), q[:, j].copy(); q[:, i] = u * math.cos(t) + v * math.sin(t); q[:, j] = -u * math.sin(t) + v * math.cos(t)
    return q
def box(p, c, half, r=.01, **rot): q = np.abs(turn(p, c, **rot)) - (A(*half) - r); return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - r
def melt(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)
def noise(p, s, seed=0):
    r = np.random.default_rng(seed); out = np.zeros(len(p))
    for _ in range(7): d = r.normal(size=3); d /= np.linalg.norm(d); out += np.sin(p @ d * s * r.uniform(.6, 1.5) + r.uniform(0, 6.28))
    return out / 3.2


class Soft:
    """Pieces in order. `k` melts a piece into what is already there; 0 sets it on top with an edge."""
    def __init__(self): self.q = []
    def add(self, f, col, k=0.): self.q.append((f, col, k)); return self
    def d(self, p):
        out = None
        for f, _, k in self.q: v = f(p); out = v if out is None else melt(out, v, k) if k else np.minimum(out, v)
        return out
    def colours(self, p):
        best, col = np.full(len(p), 9.), np.zeros((len(p), 3))
        for f, c, k in self.q:
            v = f(p); s = v < best - 1e-4; best = np.where(s, v, best); col[s] = (c(p) if callable(c) else np.tile(A(*c), (len(p), 1)))[s]
        return col


def camo(p):
    n, m = noise(p, 26, 4), noise(p, 34, 9); c = np.tile(A(*CLOTH), (len(p), 1)); c[n > .32] = CLOTH2; c[m > .5] = CLOTH3; c[(m < -.72)] = A(*CLOTH2) * .72; return c
def skin(s, lo, hi, step, count):
    """Triangles, normals and colours of a soft shape, thinned out to about `count` triangles."""
    lo, hi = A(*lo), A(*hi); n = np.ceil((hi - lo) / step).astype(int) + 1
    g = np.stack(np.meshgrid(*[lo[i] + np.arange(n[i]) * step for i in range(3)], indexing='ij'), -1).reshape(-1, 3)
    v, f, _, _ = marching_cubes(s.d(g).reshape(n), 0, spacing=(step,) * 3); v = v + lo
    me = bpy.data.meshes.new('m'); me.from_pydata(v.tolist(), [], f.tolist()); ob = bpy.data.objects.new('m', me); bpy.context.scene.collection.objects.link(ob)
    if len(f) > count: m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = count / len(f)
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); ev.calc_loop_triangles()
    V = np.array([q.co[:] for q in ev.vertices]); T = np.array([t.vertices[:] for t in ev.loop_triangles]); e = .0015
    N = np.stack([s.d(V + np.eye(3)[i] * e) - s.d(V - np.eye(3)[i] * e) for i in range(3)], 1); N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    shade = np.ones(len(V))
    for h in (.006, .016, .04): shade *= np.clip(.45 + .55 * s.d(V + N * h) / h, .25, 1)
    col = s.colours(V + N * .0005) * (.3 + .7 * shade)[:, None] * (1 + .07 * noise(V, 90, 2))[:, None]
    P, M, C = V[T], N[T], col[T]; c = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); back = np.einsum('ij,ij->i', c, M.sum(1)) < 0
    for X in (P, M, C): X[back] = X[back][:, ::-1]
    bpy.data.objects.remove(ob); return [P, M, np.clip(C, 0, 1)]
def merge(*l): return [np.concatenate([q[i] for q in l]) for i in range(3)]


# ------------------------------------------------------------------ the body
def folds(p, a=.0045, s=60): return noise(p * A(1, 2.1, 1), s, 7) * a

def torso():  # joint at the waist, 1.02 m up
    s = Soft(); w = lambda p: folds(p, .005)
    s.add(lambda p: melt(melt(ball(p, (0, .27, -.005), (.17, .2, .118)), ball(p, (0, .06, 0), (.148, .15, .105)), .09), limb(p, (-.15, .385, -.012), (.15, .385, -.012), .062, .062), .07) + w(p), camo)
    s.add(lambda p: limb(p, (0, .4, -.01), (0, .47, .0), .068, .06) + folds(p, .004), CLOTH2, .02)
    vest = lambda p: melt(box(p, (0, .225, .098), (.135, .16, .024), .02), box(p, (0, .23, -.108), (.135, .165, .026), .02), .01)
    s.add(vest, VEST).add(lambda p: np.maximum(ball(p, (0, .15, -.002), (.182, .6, .136)), np.abs(p[:, 1] - .145) - .062), VEST)
    for x in (-.088, .088): s.add(lambda p, x=x: np.maximum(np.abs(np.linalg.norm((p[:, 1:] - A(.31, -.005)) * A(.86, 1), axis=1) - .125) - .012, np.maximum(np.abs(p[:, 0] - x) - .028, .33 - p[:, 1])), STRAP)
    for i, x in enumerate((-.083, 0, .083)): s.add(lambda p, x=x: box(p, (x, .145, .142), (.037, .072, .021), .009), POUCH).add(lambda p, x=x: box(p, (x, .205, .144), (.036, .022, .024), .008), VEST).add(lambda p, x=x: box(p, (x, .188, .169), (.011, .012, .004), .003), RUBBER)
    s.add(lambda p: box(p, (.0, .3, .13), (.07, .038, .016), .008), POUCH).add(lambda p: box(p, (.0, .3, .147), (.04, .016, .003), .002), STRAP)
    for y in (.345, .255): s.add(lambda p, y=y: box(p, (0, y, .122), (.134, .008, .004), .003), STRAP)
    s.add(lambda p: box(p, (-.15, .17, .07), (.03, .07, .03), .012, ry=-.6), POUCH).add(lambda p: box(p, (.148, .2, .068), (.028, .075, .028), .01, ry=.6), POUCH)
    s.add(lambda p: box(p, (.118, .318, .103), (.022, .05, .017), .006), RUBBER).add(lambda p: limb(p, (.118, .36, .1), (.13, .5, .06), .005, .003), RUBBER)  # Radio and its aerial
    s.add(lambda p: box(p, (0, .245, -.178), (.118, .15, .052), .035) + folds(p, .003), POUCH, .006).add(lambda p: box(p, (0, .2, -.238), (.085, .075, .024), .018), POUCH)
    for x in (-.06, .06): s.add(lambda p, x=x: box(p, (x, .25, -.19), (.011, .156, .054), .01), STRAP)
    s.add(lambda p: np.maximum(ball(p, (0, .43, .0), (.095, .05, .09)), -ball(p, (0, .47, .01), (.075, .07, .07))) + folds(p, .003), CLOTH2, .01)
    return s, (-.24, -.1, -.28), (.24, .52, .2)

def hips():  # joint at 1.0 m
    s = Soft(); s.add(lambda p: melt(melt(ball(p, (0, -.02, 0), (.155, .12, .112)), ball(p, (.083, -.09, -.01), (.088, .11, .1)), .05), ball(p, (-.083, -.09, -.01), (.088, .11, .1)), .05) + folds(p, .004), camo)
    s.add(lambda p: np.maximum(np.maximum(ball(p, (0, .035, 0), (.166, .5, .122)), -ball(p, (0, .035, 0), (.1, .5, .06))), np.abs(p[:, 1] - .035) - .024), STRAP).add(lambda p: box(p, (0, .035, .12), (.026, .02, .008), .004), RUBBER)
    s.add(lambda p: box(p, (-.15, .0, -.035), (.03, .065, .05), .015, ry=.3), POUCH).add(lambda p: box(p, (.155, .005, -.02), (.026, .05, .045), .012, ry=-.3), POUCH).add(lambda p: box(p, (0, .02, -.125), (.075, .045, .03), .018), POUCH).add(lambda p: box(p, (.1, .0, .11), (.03, .045, .022), .01, ry=.5), POUCH)
    return s, (-.2, -.22, -.18), (.2, .1, .16)

def head():  # joint at the top of the neck, 1.5 m
    s = Soft(); s.add(lambda p: melt(ball(p, (0, .115, .004), (.078, .112, .094)), ball(p, (0, .05, .042), (.052, .055, .055)), .04), MASK).add(lambda p: limb(p, (0, -.05, -.012), (0, .05, -.008), .062, .058) + folds(p, .003), CLOTH2, .02)
    s.add(lambda p: ball(p, (0, .088, .098), (.016, .022, .018)), MASK, .02)
    shell = lambda p: np.maximum(np.maximum(ball(p, (0, .135, -.006), (.112, .118, .134)), -ball(p, (0, .125, -.006), (.1, .108, .122))), -(p[:, 1] - .125 - np.clip(-p[:, 2] * .55, -.03, .035) + .035 * (np.abs(p[:, 2] + .01) < .06)))
    s.add(shell, HELMET).add(lambda p: np.maximum(np.abs(shell(p)) - .004, np.maximum(np.abs(p[:, 0]) - .028, .215 - p[:, 1])), STRAP)
    s.add(lambda p: box(p, (0, .188, .118), (.02, .024, .012), .004, rx=-.35), RUBBER).add(lambda p: box(p, (0, .16, -.14), (.032, .028, .012), .006, rx=.2), STRAP)
    for k in (-1, 1): s.add(lambda p, k=k: box(p, (k * .111, .15, -.012), (.006, .012, .062), .003), RUBBER).add(lambda p, k=k: limb(p, (k * .086, .085, -.012), (k * .108, .085, -.012), .036, .032), RUBBER).add(lambda p, k=k: limb(p, (k * .085, .11, .05), (k * .05, .015, .07), .006, .006), STRAP)
    s.add(lambda p: limb(p, (-.1, .065, .01), (-.045, .035, .1), .004, .004), RUBBER).add(lambda p: ball(p, (-.04, .034, .102), (.011, .009, .009)), RUBBER)
    s.add(lambda p: np.maximum(ball(p, (0, .135, .02), (.096, .046, .105)), -(p[:, 2] - .035)), RUBBER).add(lambda p: np.maximum(ball(p, (0, .135, .024), (.088, .034, .107)), -(p[:, 2] - .055)), LENS)
    return s, (-.15, -.12, -.17), (.15, .27, .17)

def upper_arm():  # joint at the shoulder, 29 cm long
    s = Soft(); s.add(lambda p: melt(ball(p, (0, -.01, 0), (.066, .075, .068)), limb(p, (0, -.02, 0), (0, -.285, 0), .06, .047), .03) + folds(p, .006), camo).add(lambda p: np.maximum(limb(p, (0, -.03, 0), (0, -.285, 0), .064, .051), np.maximum(np.maximum(np.abs(p[:, 1] + .1) - .035, np.abs(p[:, 2]) - .03), -p[:, 0])), POUCH)
    return s, (-.09, -.35, -.09), (.09, .08, .09)
def forearm():  # joint at the elbow, 25 cm to the wrist
    s = Soft(); s.add(lambda p: limb(p, (0, 0, 0), (0, -.215, 0), .05, .037) + folds(p, .005), camo).add(lambda p: limb(p, (0, -.19, 0), (0, -.265, 0), .036, .031), GLOVE, .004).add(lambda p: np.maximum(limb(p, (0, -.19, 0), (0, -.27, 0), .039, .035), np.abs(p[:, 1] + .215) - .01), STRAP)
    s.add(lambda p: ball(p, (0, -.01, -.03), (.042, .055, .034)), STRAP)
    return s, (-.07, -.32, -.08), (.07, .07, .07)
def thigh():  # joint at the hip, 43 cm to the knee
    s = Soft(); s.add(lambda p: limb(p, (0, 0, 0), (0, -.42, .0), .092, .062) + folds(p, .007, 45), camo).add(lambda p: box(p, (.078, -.2, -.005), (.02, .08, .062), .015), CLOTH).add(lambda p: box(p, (.088, -.145, -.005), (.018, .018, .064), .01), CLOTH2)
    s.add(lambda p: np.maximum(limb(p, (0, -.05, 0), (0, -.42, 0), .092, .065), np.abs(p[:, 1] + .11) - .014), STRAP)
    s.add(lambda p: np.maximum(ball(p, (0, -.425, .022), (.068, .092, .068)), -(p[:, 2] - .01)), RUBBER)
    return s, (-.12, -.54, -.12), (.13, .11, .12)
def shin():  # joint at the knee, 42 cm to the ankle
    s = Soft(); s.add(lambda p: melt(limb(p, (0, 0, 0), (0, -.29, -.006), .063, .055), ball(p, (0, -.13, -.03), (.055, .12, .05)), .04) + folds(p, .006, 50), camo).add(lambda p: limb(p, (0, -.27, -.006), (0, -.41, 0), .052, .046), BOOT, .008)
    for y in (-.31, -.345, -.38): s.add(lambda p, y=y: box(p, (0, y, .047), (.022, .004, .006), .003), RUBBER)
    return s, (-.09, -.48, -.12), (.09, .08, .1)
def boot():  # joint at the ankle, 8 cm above the ground
    s = Soft(); s.add(lambda p: melt(melt(ball(p, (0, -.02, .0), (.049, .062, .07)), box(p, (0, -.045, .06), (.044, .026, .1), .024), .03), ball(p, (0, -.028, .1), (.046, .036, .06)), .02), BOOT).add(lambda p: box(p, (0, -.07, .045), (.05, .011, .135), .01), RUBBER)
    for z in (.05, .075, .1): s.add(lambda p, z=z: box(p, (0, .012 - (z - .05) * .5, z), (.024, .004, .004), .003), RUBBER)
    return s, (-.07, -.1, -.1), (.07, .06, .2)


# ------------------------------------------------------------------ hands, where they hold the rifle
def hand_r():
    s = Soft(); K = .011
    s.add(lambda p: box(p, (.012, -.052, -.072), (.022, .04, .021), .016, rx=.3), GLOVE).add(lambda p: limb(p, (.016, -.06, -.085), (.03, -.085, -.14), .03, .03), GLOVE, .02)
    for y, r in ((-.036, .0105), (-.059, .0105), (-.081, .0098)):
        z = -.02 - (-.01 - y) * .35; pts = [(.028, y, z - .035), (.029, y, z + .004), (.014, y, z + .027), (-.012, y - .002, z + .026), (-.026, y - .003, z + .004)]
        for a, b in zip(pts, pts[1:]): s.add(lambda p, a=a, b=b, r=r: limb(p, a, b, r, r), GLOVE, .006)
    for a, b in (((.029, -.014, -.06), (.03, -.002, -.018)), ((.03, -.002, -.018), (.024, -.006, .022)), ((.024, -.006, .022), (.008, -.012, .034))): s.add(lambda p, a=a, b=b: limb(p, a, b, .0115, .0098), GLOVE, .006)
    for a, b in (((.0, -.02, -.085), (-.022, -.008, -.06)), ((-.022, -.008, -.06), (-.028, -.006, -.02))): s.add(lambda p, a=a, b=b: limb(p, a, b, .014, .011), GLOVE, .008)
    for y in (-.036, -.059, -.081): s.add(lambda p, y=y: ball(p, (.036, y, -.03 + y * .35), (.006, .009, .013)), RUBBER)
    return s, (-.05, -.13, -.18), (.07, .03, .055)
def hand_l():
    s = Soft(); z0 = .315
    s.add(lambda p: box(p, (-.02, .0, z0), (.02, .03, .042), .016, rz=.75), GLOVE).add(lambda p: limb(p, (-.03, -.012, z0 - .03), (-.055, -.055, z0 - .09), .031, .03), GLOVE, .02)
    for i, z in enumerate((-.032, -.01, .012, .033)):
        z += z0; pts = [(-.02, .004, z), (.008, .004 - .002 * i, z + .004), (.034, .02, z + .006), (.041, .045, z + .006), (.036, .066, z + .005)]
        for a, b in zip(pts, pts[1:]): s.add(lambda p, a=a, b=b: limb(p, a, b, .0115, .0105), GLOVE, .006)
    for a, b in (((-.036, .01, z0 - .03), (-.045, .045, z0 - .005)), ((-.045, .045, z0 - .005), (-.034, .078, z0 + .02))): s.add(lambda p, a=a, b=b: limb(p, a, b, .015, .0115), GLOVE, .008)
    return s, (-.1, -.1, .19), (.07, .11, .38)


# ------------------------------------------------------------------ the rifle: the hand closes round the grip at the origin
def rifle(k, fine):
    k.use('Rifle', GUN); n = 14 if fine else 6
    def bevel(x0, x1, y0, y1, z0, z1, c=.004, col=GUN):  # A bar along z with its long edges cut
        k.use('Rifle', col); o = [(x0 + c, y0), (x1 - c, y0), (x1, y0 + c), (x1, y1 - c), (x1 - c, y1), (x0 + c, y1), (x0, y1 - c), (x0, y0 + c)]; k.prism([(x, y, z0) for x, y in o], [(x, y, z1) for x, y in o])
    bevel(-.0175, .0175, .032, .072, -.05, .165); bevel(-.016, .016, -.004, .034, -.055, .075); bevel(-.0165, .0165, -.03, .034, .07, .138)  # Receivers and magazine well
    k.prism([(-.0135, -.0, -.045), (.0135, -.0, -.045), (.0135, -.0, .004), (-.0135, -.0, .004)], [(-.0145, -.108, -.082), (.0145, -.108, -.082), (.0145, -.112, -.034), (-.0145, -.112, -.034)])  # Grip
    m = [(.0, .082, .13), (-.05, .083, .132), (-.1, .09, .14), (-.15, .103, .152), (-.19, .117, .165)]  # Magazine
    k.use('Rifle', POLY)
    for (ya, a0, a1), (yb, b0, b1) in zip(m, m[1:]): k.prism([(-.0115, ya - .01, a0), (.0115, ya - .01, a0), (.0115, ya - .01, a1), (-.0115, ya - .01, a1)], [(-.0115, yb - .01, b0), (.0115, yb - .01, b0), (.0115, yb - .01, b1), (-.0115, yb - .01, b1)])
    k.box(0, -.208, .1415, .027, .012, .056)
    c = .0115; q = .0235; o = [(c, -q), (q, -c), (q, c), (c, q), (-c, q), (-q, c), (-q, -c), (-c, -q)]  # Eight-sided handguard with slots
    k.use('Rifle', POLY); k.prism([(x, .052 + y, .165) for x, y in o], [(x, .052 + y, .475) for x, y in o]); k.use('Rifle', GUN); k.tube((0, .052, .47), (0, .052, .59), .0085, .008, n); k.tube((0, .052, .585), (0, .052, .665), .0115, .0115, n); k.use('Rifle', (.005, .005, .005)); k.tube((0, .052, .664), (0, .052, .6655), .0055, .0055, n)
    k.use('Rifle', GUN); k.tube((0, .052, -.05), (0, .052, -.215), .0145, .0145, n)
    k.use('Rifle', POLY); k.prism([(-.017, .03, -.12), (.017, .03, -.12), (.014, .076, -.12), (-.014, .076, -.12)], [(-.018, -.045, -.272), (.018, -.045, -.272), (.014, .077, -.272), (-.014, .077, -.272)]); k.use('Rifle', RUBBER); k.box(0, -.049, -.281, .037, .127, .018)
    k.use('Rifle', GUN); k.box(0, .0725, .055, .0205, .0055, .225)
    if not fine: k.box(0, .078, .07, .034, .046, .05); k.box(0, -.035, .02, .006, .032, .05); return
    for z in np.arange(-.04, .47, .0105): k.box(0, .078 - (0 if z < .165 else .0015), z, .021, .0035, .0055)
    k.box(0, .0725, .32, .0205, .0045, .305)
    for z in np.arange(.2, .46, .036):
        k.use('Rifle', (.006, .006, .007))
        for s_ in (-1, 1): k.box(s_ * .0232, .046, z, .0016, .0115, .024)
        k.box(0, .0282, z, .012, .0016, .024)
    k.use('Rifle', GUN)  # Trigger guard, trigger, catch, charging handle, forward assist, ejection port
    k.tube((0, -.004, .066), (0, -.03, .055), .0028, n=6); k.tube((0, -.03, .055), (0, -.03, .018), .0028, n=6); k.tube((0, -.03, .018), (0, -.008, .004), .0028, n=6); k.use('Rifle', STEEL); k.tube((0, -.003, .032), (0, -.02, .037), .0026, n=6)
    k.use('Rifle', GUN); k.box(0, .062, -.056, .046, .008, .014); k.tube((.016, .05, -.028), (.026, .05, -.036), .0055, n=10); k.use('Rifle', STEEL); k.box(.0176, .042, .045, .0012, .019, .062); k.use('Rifle', GUN); k.box(.0175, .0385, .045, .004, .0035, .07); k.box(.0175, .0, .06, .005, .01, .012); k.box(-.0175, .006, .05, .004, .018, .008)
    for z, y in ((-.04, .022), (.0, .022), (.066, .026)): k.use('Rifle', STEEL); k.tube((-.0172, y, z), (.0172, y, z), .0032, n=8)
    # Red dot sight: a round tube on a mount, with lenses
    k.use('Rifle', GUN); k.box(0, .078, .07, .026, .018, .042); bevel(-.0095, .0095, .09, .098, .05, .092, .002)
    rings = lambda r, z: [(math.cos(a) * r, .116 + math.sin(a) * r, z) for a in np.linspace(0, 2 * math.pi, 25)]
    k.loft([rings(.0175, .038), rings(.0195, .042), rings(.0195, .1), rings(.0175, .104), rings(.0155, .104), rings(.0155, .038), rings(.0175, .038)], crease=30)
    k.loft([rings(.0175, .038), rings(.0195, .042), rings(.0195, .1), rings(.0175, .104), rings(.0155, .104), rings(.0155, .038), rings(.0175, .038)], crease=30, flip=True)
    k.tube((.017, .118, .06), (.03, .118, .06), .0075, n=12); k.tube((0, .134, .075), (0, .141, .075), .007, n=12)
    k.use('Rifle', (.18, .17, .13)); k.box(-.0, .079, .41, .034, .013, .07); k.use('Rifle', RUBBER); k.tube((-.009, .079, .445), (-.009, .079, .45), .005, n=12); k.tube((.01, .079, .445), (.01, .079, .45), .005, n=12)  # Laser box
    k.use('Rifle', GUN); k.tube((.03, .05, .4), (.03, .05, .475), .0115, n=14); k.tube((.03, .05, .47), (.03, .05, .492), .014, .015, n=14)  # Torch
    for a in np.linspace(0, 2 * math.pi, 6)[:-1]: k.use('Rifle', (.004, .004, .004)); k.box(math.cos(a) * .0108, .05 + math.sin(a) * .0108, .635, .003, .004, .034)


def hard(fine):
    k = Kit(); rifle(k, fine); p, n, c = k.finish(9)[('Rifle', 'Paint')]; r = np.random.default_rng(1)
    # Worn edges catch the light a little, and undersides are darker.
    c = c * (1 + .1 * noise(p.reshape(-1, 3), 160, 3).reshape(c.shape[:2])[..., None]) * (.72 + .28 * np.clip(n[..., 1:2] + .6, 0, 1)); return [p, n, np.clip(c, 0, 1)]


if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../../client/public/models/soldier.glb')
    parts = {('Rifle', 'Paint'): hard(True), ('Rifle_far', 'Paint'): hard(False)}
    for name, f, near, far in (('Torso', torso, 4200, 420), ('Hips', hips, 1500, 160), ('Head', head, 3000, 300), ('UpperArm', upper_arm, 800, 90), ('Forearm', forearm, 800, 90), ('Thigh', thigh, 1100, 120), ('Shin', shin, 800, 90), ('Boot', boot, 600, 60), ('HandR', hand_r, 2600, 60), ('HandL', hand_l, 2600, 60)):
        s, lo, hi = f(); step = .003 if name.startswith('Hand') else .006
        full = skin(s, lo, hi, step, near); parts[(name, 'Paint')] = full; parts[(name + '_far', 'Paint')] = skin(s, lo, hi, .012 if not name.startswith('Hand') else .006, far); print(name, len(full[0]))
    write(out, parts, {}, 'Soldier')
