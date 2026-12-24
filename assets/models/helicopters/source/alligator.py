"""Ka-52 with two rotors, one above the other, and its wheels up. Usage: python alligator.py out.blend"""
import math
import sys
import bpy
import numpy as np
from mathutils import Matrix, Vector
import heli as H
from heli import *

CG = 5.55
kit.CG = CG
ROOT = 'Alligator'

HULL = [
    (.10, .07, -.24, -.39, -.32, 2.0, 2.0), (.19, .23, -.09, -.56, -.32, 2.1, 2.1), (.50, .47, .11, -.79, -.32, 2.4, 2.4), (1.10, .69, .25, -.94, -.30, 2.8, 2.8), (1.7, .81, .37, -1.02, -.28, 3.4, 3.4), (2.6, .89, .46, -1.10, -.26, 4.0, 3.8), (3.7, .92, .52, -1.14, -.24, 4.2, 4.0),
    (4.2, .92, .92, -1.15, -.22, 4.0, 4.0), (4.55, .92, 1.34, -1.15, -.20, 3.6, 4.0), (5.5, .90, 1.44, -1.14, -.18, 3.4, 4.0), (6.7, .86, 1.36, -1.08, -.14, 3.2, 3.8), (7.8, .74, 1.14, -.92, -.06, 3.0, 3.4), (9.0, .56, .96, -.70, .04, 2.8, 3.0), (10.4, .39, .84, -.47, .12, 2.6, 2.8),
    (11.8, .25, .74, -.24, .20, 2.4, 2.4), (12.8, .13, .64, -.04, .27, 2.2, 2.2), (13.15, .05, .54, .10, .30, 2, 2),
]
CANOPY = [(1.22, .56, .28, 2.02, .48, 1.10), (1.66, .78, .35, 2.16, .66, 1.14), (2.42, .88, .43, 2.56, .76, 1.30), (3.52, .92, .50, 3.46, .80, 1.41), (4.42, .92, .62, 4.40, .80, 1.42)]
LOWER, UPPER = (5.55, 0, 2.10), (5.55, 0, 3.30)
PYLONS = (1.72, 2.42, 3.05)


def airframe():
    m = Mesh()
    xs = sorted(set(round(v, 3) for v in np.r_[np.linspace(.10, 1.2, 11), np.linspace(1.2, 4.2, 20), np.linspace(4.2, 7.8, 22), np.linspace(7.8, 13.15, 24)]))
    body(m, HULL, xs, 52)
    skin(m, where=lambda c, n: 'CockpitDark' if n[2] > .5 and 1.7 < c[0] < 4.35 and abs(c[1]) < .62 else None)
    w = Mesh()
    e = Mesh()
    en = [(4.42, .28, 1.20, .62, .91, 2.2, 2.2), (4.62, .36, 1.28, .54, .91, 2.4, 2.4), (5.5, .40, 1.32, .50, .91, 2.8, 2.8), (6.7, .39, 1.30, .50, .90, 3, 3), (7.25, .33, 1.24, .56, .90, 3, 3)]
    body(e, en, ls(4.42, 7.25, 20), 36, 1.10, cap=(False, True))
    su = [(7.05, .26, 1.20, .60, .90, 3, 3), (7.35, .36, 1.32, .50, .91, 5, 5), (8.05, .36, 1.36, .54, .95, 5, 5), (8.34, .26, 1.28, .64, .96, 4, 4)]
    body(e, su, ls(7.05, 8.34, 9), 32, 1.20)
    w.extend(e.both())
    top = [(4.30, .34, 1.40, .8, 1.1, 3, 3), (4.7, .46, 1.68, .8, 1.1, 3.4, 3), (5.5, .50, 1.80, .8, 1.1, 3.4, 3), (6.2, .48, 1.72, .8, 1.1, 3.2, 3), (7.2, .38, 1.48, .8, 1.1, 3, 3), (8.4, .22, 1.16, .7, .9, 2.6, 3), (9.2, .08, .98, .7, .8, 2.4, 3)]
    body(w, top, ls(4.30, 9.2, 24), 36)
    # side sponsons where the wheels fold away
    sp = Mesh()
    body(sp, [(4.7, .06, -.52, -.82, -.67, 3, 3), (5.0, .20, -.36, -1.0, -.68, 4, 4), (6.6, .22, -.34, -1.02, -.68, 4, 4), (7.4, .05, -.50, -.82, -.66, 3, 3)], ls(4.7, 7.4, 14), 28, .84)
    w.extend(sp.both())
    skin(w)
    m.extend(w)
    f = Mesh()
    slab(f, (10.75, 12.95, .66, 0), (12.42, 13.52, 2.66, 0), thick=(.12, .11), axis='z', cut=.05, n=11)
    slab(f, (11.3, 12.75, -.18, 0), (12.0, 12.75, -.72, 0), thick=(.12, .10), axis='z')
    # low fairing ahead of the fin
    body(f, [(8.9, .03, 1.00, .8, .9, 2, 2), (9.8, .07, 1.06, .7, .85, 2.4, 2), (11.2, .09, 1.10, .7, .85, 2.4, 2), (11.7, .03, .95, .7, .8, 2, 2)], ls(8.9, 11.7, 10), 16)
    skin(f)
    m.extend(f)
    wg = Mesh()
    slab(wg, (5.02, 6.62, .75, .26), (5.38, 6.36, 3.52, .16), thick=(.17, .13), n=11)
    lathe(wg, (4.78, 3.58, .16), (1, 0, 0), [(0, .01), (.06, .09), (.22, .15), (.5, .165), (1.5, .165), (1.75, .14), (1.92, .06), (1.94, 0)], 'Skin', 20)
    for y in PYLONS:
        z = .24 - (y - .75) * .036
        x0, x1 = 5.02 + (y - .75) * .13 + .10, 6.62 - (y - .75) * .094 - .06
        loft(wg, [[(x, y + d * w_, z + h) for x, d in ((x0 + i, 0), (x0 + .12 + i, 1), (x1 - .2 - i, 1), (x1 - i, 0), (x1 - .2 - i, -1), (x0 + .12 + i, -1))] for h, w_, i in ((-.02, .075, 0), (-.30, .07, .06))], 'Skin')
    # tailplane with a fin on each end
    slab(wg, (10.62, 11.86, .2, .46), (10.98, 11.82, 2.08, .46), thick=(.13, .11), n=9)
    loft(wg, _endplate(2.10), 'Skin')
    skin(wg)
    m.extend(wg.both())
    return m


def _endplate(y):
    """Fin at the tip of the tailplane, taller above it than below."""
    out = []
    for z, a, b in ((-.42, 11.42, 12.02), (-.38, 11.30, 12.06), (.46, 10.82, 12.02), (1.20, 11.42, 12.26), (1.24, 11.52, 12.24)):
        th = .038 if -.4 < z < 1.22 else .015
        out.append([(a + (b - a) * c, y + s * th * h, z) for c, s, h in ((0, 0, 0), (.08, 1, .7), (.3, 1, 1), (.7, 1, .7), (1, 1, .12), (1, -1, .12), (.7, -1, .7), (.3, -1, 1), (.08, -1, .7))])
    return out


def fittings():
    m, h = Mesh(), Mesh()
    # engine inlets with a dust separator dome standing in the mouth
    c = (4.42, 1.10, .91)
    lathe(h, c, (1, 0, 0), [(.05, .28), (-.02, .29), (-.05, .265), (-.02, .235), (.20, .21)], 'Trim', 28)
    lathe(h, c, (1, 0, 0), [(.18, .22), (.18, 0)], 'Black', 28)
    lathe(h, c, (-1, 0, 0), [(-.14, .10), (.02, .12), (.03, .205), (.09, .205), (.18, .17), (.25, .09), (.27, 0)], 'Trim', 24)
    # cooled exhausts blow outwards and up
    for k in range(3):
        box(h, (7.52 + k * .22, 1.515, .98), (.15, .10, .44), 'Hot', .01, Matrix.Rotation(math.radians(-26), 3, 'Z'))
    box(h, (8.31, 1.20, .96), (.06, .34, .42), 'Hot', .01)
    for x in ls(7.45, 8.0, 5):
        box(h, (x, 1.22, 1.345), (.05, .42, .02), 'Hot')
    grille(h, (5.9, 1.503, 1.0), (.6, .2), 1)
    grille(h, (7.1, .86, .20), (.5, .3), 1)
    grille(h, (4.9, .455, 1.42), (.36, .22), 1)
    # grab rail, step, door handle
    for x, z in ((2.95, .30), (3.3, -.62)):
        tube(h, [(x, .88, z), (x, .97, z), (x + .30, .97, z), (x + .30, .89, z)], [.013] * 4, 'Trim', 6)
    # flare launchers in the wingtip pods
    for i in range(7):
        for j in range(2):
            box(h, (5.45 + i * .11, 3.742, .11 + j * .10), (.075, .012, .075), 'Black')
    # warning sensors: nose, tail and flanks
    for p, d in (((1.0, .62, -.06), (-.6, 1, .1)), ((12.4, .19, .36), (.4, 1, 0)), ((8.7, .60, -.10), (.1, 1, 0))):
        lathe(h, p, d, [(-.03, .075), (.05, .075), (.09, .05), (.10, 0)], 'Radome', 14)
    lathe(h, (6.9, .66, -.99), (.1, .5, -1), [(-.05, .13), (.05, .13), (.06, .10)], 'Trim', 18)
    lathe(h, (6.9, .66, -.99), (.1, .5, -1), [(.055, .10), (.08, .07), (.09, 0)], 'Lens', 18)
    m.extend(h.both())
    # sight ball under the nose, and the small one in front of the windscreen
    lathe(m, (1.32, 0, -.86), (0, 0, -1), [(-.08, .24), (.05, .24), (.08, .20)], 'Trim', 26)
    lathe(m, (1.32, 0, -1.16), (0, 1, 0), [(-.31 * math.cos(a), .31 * math.sin(a)) for a in ls(0.01, math.pi - .01, 17)], 'Trim', 30)
    for y, r, z in ((.10, .085, -1.14), (-.10, .065, -1.10), (-.06, .045, -1.26)):
        lathe(m, (1.10, y, z), (-1, 0, -.1), [(-.05, r * 1.15), (.10, r * 1.15), (.10, r * .95), (.085, r * .92)], 'MetalDark', 16)
        lathe(m, (1.10, y, z), (-1, 0, -.1), [(.088, r * .95), (.092, 0)], 'Lens', 16)
    # probes and vanes on the nose
    for s in (1, -1):
        tube(m, [(.42, s * .34, -.18), (.40, s * .46, -.12), (-.10, s * .46, -.11)], [.020, .016, .008], 'Metal', 8)
        slab(m, (.95, 1.25, .16, s * .30), (1.05, 1.18, .42, s * .30), 'Trim', axis='z', thick=(.07, .07), n=4)
        tube(m, [(9.2, s * .56, .52), (12.2, s * .24, .50)], [.010, .010], 'Trim', 5)
        for x in ls(9.2, 12.2, 5):
            y = .56 - (x - 9.2) * .1067
            tube(m, [(x, s * (y - .05), .51), (x, s * y, .51)], [.012, .012], 'Trim', 5)
    slab(m, (4.45, 4.75, 1.62, 0), (4.62, 4.72, 1.98, 0), 'Trim', axis='z', thick=(.08, .08), n=4)
    for x, z0, z1 in ((7.7, 1.34, 1.72), (8.5, 1.12, 1.40)):
        slab(m, (x, x + .32, z0, 0), (x + .22, x + .38, z1, 0), 'Trim', axis='z', thick=(.09, .09), n=5)
    for x, z in ((8.3, -.84), (9.6, -.58)):
        slab(m, (x, x + .36, z + .06, 0), (x + .20, x + .40, z - .28, 0), 'Trim', axis='z', thick=(.09, .09), n=5)
    lathe(m, (12.98, 0, 2.62), (0, 0, 1), [(0, .06), (.08, .055), (.11, 0)], 'NavR', 10)
    lathe(m, (5.2, 0, -1.14), (0, 0, -1), [(0, .06), (.05, .055), (.08, 0)], 'NavR', 10)
    lathe(m, (5.1, 3.74, .16), (0, 1, 0), [(0, .04), (.05, .03), (.06, 0)], 'NavR', 10)
    lathe(m, (5.1, -3.74, .16), (0, -1, 0), [(0, .04), (.05, .03), (.06, 0)], 'NavG', 10)
    return m


def canopy():
    fr, gl, inside = Mesh(), Mesh(), Mesh()
    cage(CANOPY, fr, gl, .05, (True, True), lambda i: 'Skin' if i in (2, 3) else None)
    a, b = Vector((1.24, 0, .30)), Vector((2.03, 0, 1.11))               # post down the middle of the windscreen
    tube(fr, [tuple(a), tuple(b)], [.028, .028], 'Trim', 8)
    panel_board(inside, 1.98, 0, .56, 1.36, .30)
    inside.add([(1.45, .62, .42), (2.02, .74, .74), (2.02, -.74, .74), (1.45, -.62, .42)], [(3, 2, 1, 0), (0, 1, 2, 3)], 'Rubber')
    box(inside, (2.75, 0, .52), (1.2, .20, .22), 'CockpitDark', .03)
    for s in (1, -1):
        seated(inside, 2.98, s * .42, 1.10)
        box(inside, (2.9, s * .60, .50), (1.2, .10, .14), 'CockpitDark', .02)
    return skin(fr), gl, inside


def weapons():
    """From the inside out: six tubes of guided missiles, a rocket pod, and two tubes of heat seekers."""
    h = Mesh()
    y, z = PYLONS[0], -.18
    box(h, (5.85, y, z + .06), (.9, .12, .10), 'Trim', .02)
    for i in range(3):
        for j in range(2):
            c = (4.75, y + (i - 1) * .185, z - .10 - j * .19)
            lathe(h, c, (1, 0, 0), [(0, .070), (.0, .086), (.05, .088), (2.5, .088), (2.52, .075)], 'Olive', 16)
            lathe(h, c, (1, 0, 0), [(.004, .072), (.03, .05), (.032, 0)], 'Ejector', 14)
            lathe(h, c, (1, 0, 0), [(2.51, .078), (2.51, 0)], 'MetalDark', 14)
    for x in (5.3, 6.3):
        box(h, (x, y, z - .19), (.08, .60, .42), 'Trim', .03)
    y = PYLONS[1]
    box(h, (5.85, y, -.13), (.7, .10, .10), 'Trim', .02)
    rocket_pod(h, 5.05, y, -.42, 1.70, .26, [(.075, 5), (.155, 5), (.215, 10), .040])
    y = PYLONS[2]
    box(h, (5.85, y, -.17), (.6, .22, .09), 'Trim', .02)
    for s in (1, -1):
        c = (5.05, y + s * .10, -.28)
        lathe(h, c, (1, 0, 0), [(0, .055), (.03, .062), (1.45, .062), (1.47, .05)], 'Trim', 14)
        lathe(h, c, (1, 0, 0), [(.02, .058), (-.03, .035), (-.045, 0)], 'SeekerGlass', 14)
    return Mesh().extend(h.both())


def gun():
    """The cannon sits on the right side and can only swing a little."""
    base, barrel = Mesh(), Mesh()
    c = (4.55, -1.02, -.42)
    box(base, (4.62, -1.02, -.36), (1.5, .30, .30), 'Skin', .07)
    lathe(base, (4.35, -1.04, -.48), (0, -1, 0), [(-.02, .16), (.16, .16), (.18, .12), (.18, 0)], 'Trim', 20)
    skin(base)
    t = (4.35, -1.06, -.50)
    box(barrel, (4.30, -1.08, -.54), (1.3, .19, .22), 'MetalDark', .03)
    tube(barrel, [(3.70, -1.08, -.52), (3.05, -1.08, -.52), (3.03, -1.08, -.52), (2.18, -1.08, -.52), (2.16, -1.08, -.52), (1.92, -1.08, -.52)], [.055, .048, .036, .032, .056, .052], 'MetalDark', 14)
    tube(barrel, [(1.925, -1.08, -.52), (1.915, -1.08, -.52)], [.028, .028], 'Black', 10)
    for x in (2.0, 2.07):
        box(barrel, (x, -1.08, -.52), (.025, .125, .04), 'Black')
    return c, base, t, barrel


def rotor(hand, up):
    """One of the two hubs with three blades. `hand` is the way it turns, `up` marks the top one."""
    hub, bl, ds = Mesh(), Mesh(), Mesh()
    lathe(hub, (0, 0, 0), (0, 0, 1), [(-.22, .15), (-.13, .16), (-.12, .30), (-.07, .33), (-.06, .22), (.06, .22), (.07, .33), (.12, .30), (.14, .17), (.24, .15), (.30, .10) if up else (.28, .13), (.31, 0)], 'MetalDark', 28)
    if up:
        lathe(hub, (0, 0, .28), (0, 0, 1), [(0, .16), (.05, .20), (.14, .16), (.18, .05), (.185, 0)], 'Trim', 20)
    for k in range(3):
        R = Matrix.Rotation(math.radians(120 * k + (0 if up else 60)), 3, 'Z')
        g = Mesh()
        tube(g, [(.24, 0, 0), (.44, 0, 0), (.50, 0, .004), (1.02, 0, .03)], [.10, .10, .075, .07], 'MetalDark', 14)
        for z in (.09, -.09):
            box(g, (.42, 0, z), (.36, .22, .03), 'Metal', .01)
        for s in (1, -1):
            tube(g, [(.62, s * .06, .10), (.92, s * .06, .12)], [.024, .024], 'Chrome', 8)
        tube(g, [(.60, hand * .07, .0), (.58, hand * .27, .0), (.48, hand * .30, -.42)], [.034, .028, .022], 'Metal', 8)
        tube(g, [(.86, -hand * .02, -.06), (.86, -hand * .02, -.22), (.80, -hand * .02, -.26)], [.022, .022, .035], 'Trim', 8)
        box(g, (1.10, 0, .034), (.30, .22, .09), 'MetalDark', .02)
        for x in (1.03, 1.17):
            tube(g, [(x, 0, -.045), (x, 0, .115)], [.026, .026], 'Chrome', 8)
        hub.extend(g.moved(lambda p: tuple(R @ Vector(p))))
        blade(bl, 1.12, 7.25, .53, .04, 120 * k + (0 if up else 60), twist=7, hand=hand, sweep=.36, tip=.6)
    disc(ds, 1.1, 7.2, .17)
    return hub, bl, ds


def mast():
    m = Mesh()
    x, _, z0 = LOWER
    lathe(m, (x, 0, 0), (0, 0, 1), [(1.55, .34), (1.74, .30), (1.80, .22), (z0 - .2, .16)], 'Trim', 26)
    for zz, r in ((1.78, .36), (z0 + .52, .30), (z0 + .78, .30)):         # the plates that tilt the blades
        lathe(m, (x, 0, zz), (0, 0, 1), [(-.03, .14), (-.03, r), (.03, r + .02), (.05, r), (.05, .14)], 'Metal', 26)
    lathe(m, (x, 0, z0), (0, 0, 1), [(.2, .115), (.98, .115)], 'MetalDark', 18)
    for k in range(6):
        a = math.radians(60 * k + 20); c, s = math.cos(a), math.sin(a)
        tube(m, [(x + c * .24, s * .24, z0 + .55), (x + c * .24, s * .24, z0 + .76)], [.02, .02], 'Chrome', 6)
        if k % 2:
            tube(m, [(x + c * .32, s * .32, 1.45), (x + c * .30, s * .30, 1.76)], [.03, .024], 'Metal', 8)
    return m


def marks():
    m = Mesh()
    side = lambda x: smooth(HULL, [x])[0][0] + .004
    for s in (1, -1):
        def flat(x0, x1, z0, z1, y, uv, lift=.008):
            a, b = (x0, x1) if s > 0 else (x1, x0)
            decal(m, [(a, s * y(a), z0), (b, s * y(b), z0), (b, s * y(b), z1), (a, s * y(a), z1)], uv, (0, s, 0), lift)
        flat(9.2, 10.75, .02, .32, side, (0, .5, 1, .68))
        flat(3.30, 3.88, -.12, .30, lambda x: side(x) + .002, (.27, .75, .62, .99))
        flat(8.45, 9.05, -.16, .44, lambda x: side(x) + .004, (0, .745, .25, .995), .012)
        flat(12.62, 13.42, 1.72, 1.96, lambda x: .088, (.66, .80, .98, .92), .02)
    return m


def make():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    node(ROOT)
    node('Airframe', ROOT)
    build('Hull', airframe(), 'Airframe', 32)
    build('Fittings', fittings(), 'Airframe', 40)
    fr, gl, ins = canopy()
    build('CanopyFrame', fr, 'Airframe', 25)
    build('CanopyGlass', gl, 'Airframe', 5)
    build('Cockpit', ins, 'Airframe', 40)
    build('Weapons', weapons(), 'Airframe', 40)
    build('Mast', mast(), 'Airframe', 40)
    build('Decals', marks(), 'Airframe')
    c, base, t, barrel = gun()
    node('GunTurret', 'Airframe', c, (0, 0, 1), (1, 0, 0))
    build('GunBase', base, 'GunTurret', 40)
    node('GunMount', 'GunTurret', t, (0, 1, 0))
    build('GunBarrel', barrel, 'GunMount', 40)
    node('Muzzle', 'GunMount', (1.9, -1.08, -.52))
    for name, at, hand, up in (('Lower', LOWER, 1, False), ('Upper', UPPER, -1, True)):
        hub, bl, d = rotor(hand, up)
        lay = lambda p, at=at: (p[0] + at[0], p[1] + at[1], p[2] + at[2])
        node(f'Rotor_{name}', 'Airframe', at, (0, 0, 1), (1, 0, 0))
        build(f'{name}Hub', hubframe(hub, at), f'Rotor_{name}', 40)
        build(f'{name}Blades', moved_uv(bl, lay), f'Rotor_{name}', 32)
        build(f'{name}Disc', moved_uv(d, lay), 'Airframe')


if __name__ == '__main__':
    make()
    n = sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == 'MESH' for p in o.data.polygons)
    print('triangles', n)
    bpy.ops.wm.save_as_mainfile(filepath=sys.argv[1])
