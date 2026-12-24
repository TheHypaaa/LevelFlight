"""AH-64D with mast radar. Usage: python apache.py out.blend"""
import math
import sys
import bpy
import numpy as np
from mathutils import Matrix, Vector
import heli as H
from heli import *

CG = 5.75                                    # the origin sits under the rotor
kit.CG = CG
ROOT = 'Apache'

# x, half width, top, bottom, height of the widest line, squareness above, below
HULL = [
    (.62, .20, .22, -.42, -.10, 3.0, 3.0), (.95, .36, .29, -.60, -.14, 3.4, 3.4), (1.5, .47, .33, -.76, -.16, 4.4, 4.0), (2.6, .52, .38, -.88, -.16, 5.0, 4.4), (3.4, .55, .52, -.93, -.14, 5.0, 4.6),
    (4.5, .58, .62, -.95, -.12, 5.0, 4.6), (4.95, .60, .98, -.95, -.08, 4.6, 4.6), (5.6, .60, 1.12, -.95, -.05, 4.2, 4.6), (6.6, .58, 1.10, -.92, 0, 4.0, 4.4), (7.4, .52, .98, -.80, .05, 3.6, 4.0), (8.2, .44, .80, -.62, .08, 3.2, 3.4),
    (9.4, .35, .66, -.44, .10, 3.0, 3.0), (11.2, .27, .56, -.24, .14, 2.8, 2.8), (12.9, .20, .50, -.06, .20, 2.6, 2.6), (13.9, .13, .46, .06, .24, 2.4, 2.4), (14.25, .07, .42, .14, .27, 2.2, 2.2),
]
CANOPY = [(1.04, .25, .245, 1.12, .20, .29), (1.34, .455, .31, 1.92, .33, .99), (2.05, .49, .34, 2.78, .37, 1.09), (3.02, .53, .42, 3.05, .38, 1.12), (3.30, .545, .49, 3.62, .37, 1.55), (4.02, .565, .57, 4.10, .385, 1.63), (4.74, .58, .62, 4.80, .40, 1.62)]


def airframe():
    m = Mesh()
    xs = sorted(set([round(v, 3) for v in np.r_[np.linspace(.62, 1.6, 9), np.linspace(1.6, 5.0, 23), np.linspace(5.0, 8.2, 20), np.linspace(8.2, 14.25, 26)]]))
    body(m, HULL, xs, 48)
    # floor of the two cockpits, seen through the glass
    skin(m, where=lambda c, n: 'CockpitDark' if n[2] > .55 and 1.15 < c[0] < 4.75 and abs(c[1]) < .46 and c[2] > .2 else None)
    w = Mesh()
    # avionics bays along both cheeks
    ck = [(1.32, .10, -.36, -.62, -.50, 4, 4), (1.55, .24, -.12, -.84, -.48, 5, 5), (2.2, .28, -.08, -.88, -.48, 6, 6), (4.6, .29, -.06, -.90, -.48, 6, 6), (5.5, .27, -.08, -.88, -.48, 6, 5), (6.1, .12, -.20, -.74, -.48, 4, 4)]
    c = Mesh()
    body(c, ck, ls(1.32, 6.1, 26), 32, .66)
    w.extend(c.both())
    # engine nacelles, their inlets, and the cooled exhaust boxes
    e = Mesh()
    en = [(5.05, .30, 1.00, .40, .70, 2.4, 2.4), (5.35, .37, 1.08, .32, .70, 2.6, 2.6), (6.2, .40, 1.11, .28, .70, 3.0, 3.0), (7.2, .39, 1.09, .29, .70, 3.2, 3.2), (7.75, .33, 1.02, .36, .69, 3.2, 3.2)]
    body(e, en, ls(5.05, 7.75, 20), 36, 1.02, cap=(False, True))
    sup = [(7.55, .27, .98, .42, .70, 4, 4), (7.8, .33, 1.05, .36, .70, 6, 6), (8.5, .31, 1.03, .40, .71, 6, 6), (8.86, .25, .96, .47, .71, 6, 6)]
    body(e, sup, ls(7.55, 8.86, 9), 32, 1.09)
    w.extend(e.both())
    # shoulder between the nacelles and the body, up to the rotor pylon
    sh = [(4.78, .28, 1.60, .5, .9, 4, 4), (5.0, .42, 1.66, .5, .9, 4, 4), (5.6, .46, 1.68, .4, .9, 3.6, 4), (6.3, .46, 1.60, .4, .9, 3.4, 4), (7.2, .40, 1.32, .4, .85, 3.0, 4), (8.2, .28, .92, .3, .7, 2.8, 4), (8.9, .14, .72, .3, .6, 2.6, 3)]
    body(w, sh, ls(4.78, 8.9, 26), 36)
    for s in (1, -1):
        b = Mesh()
        box(b, (6.35, s * .66, .72), (2.0, .34, .62), 'Skin', .10)
        w.extend(b)
    # tail boom spine cover
    sp = [(8.3, .10, .86, .5, .7, 3, 3), (9.0, .13, .80, .5, .65, 4, 4), (12.6, .10, .62, .4, .5, 4, 4), (13.0, .05, .54, .4, .48, 3, 3)]
    body(w, sp, ls(8.3, 13.0, 12), 20)
    skin(w)
    m.extend(w)
    # fin with a cambered look, and the drive shaft cover up its front edge
    f = Mesh()
    slab(f, (12.35, 14.35, .20, 0), (13.95, 14.92, 2.52, 0), thick=(.17, .13), axis='z', cut=.05, n=11)
    slab(f, (12.95, 14.2, .25, 0), (13.55, 14.1, -.42, 0), thick=(.13, .10), axis='z')
    skin(f)
    m.extend(f)
    # stub wings
    wg = Mesh()
    slab(wg, (5.35, 6.75, .5, .02), (5.62, 6.62, 2.62, -.10), thick=(.17, .13), n=11, cut=.04)
    for y, x0, x1 in ((1.52, 5.42, 6.72), (2.32, 5.52, 6.62)):
        loft(wg, [[(x, y + d * w_, z) for x, d in ((x0 + i, 0), (x0 + .12 + i, 1), (x1 - .2 - i, 1), (x1 - i, 0), (x1 - .2 - i, -1), (x0 + .12 + i, -1))] for z, w_, i in ((-.08, .075, 0), (-.38, .07, .06))], 'Skin')
    tube(wg, [(5.72, 2.60, -.10), (5.95, 2.70, -.10), (6.5, 2.70, -.10), (6.62, 2.66, -.10)], [.02, .055, .055, .02], 'Skin', 10)
    skin(wg)
    m.extend(wg.both())
    return m


def fittings():
    """Everything bolted on: struts, wheels, antennas, vents, steps."""
    m, h = Mesh(), Mesh()
    # main gear with trailing arm and shock strut
    tube(h, [(3.72, .55, -.70), (4.35, .92, -1.42)], [.085, .07], 'Trim', 12)
    tube(h, [(3.95, .62, -.25), (4.22, .87, -1.15)], [.062, .062], 'Trim', 12)
    tube(h, [(4.10, .76, -.75), (4.30, .90, -1.30)], [.038, .038], 'Chrome', 10)
    tube(h, [(4.35, .86, -1.42), (4.35, 1.12, -1.42)], [.05, .05], 'MetalDark', 10)
    wheel(h, (4.35, 1.10, -1.42), .42, .27)
    tube(h, [(3.80, .60, -.72), (4.16, .83, -1.16), (4.30, .93, -1.34)], [.012, .012, .012], 'Rubber', 6)
    # step and grab rails
    for x, z in ((2.35, .02), (3.45, .10), (4.35, .24)):
        tube(h, [(x, .55, z), (x, .62, z), (x + .28, .62, z), (x + .28, .56, z)], [.013] * 4, 'Trim', 6)
    # exhaust mouths: dark slots in the outer rear face, in three stacks
    for k in range(3):
        box(h, (8.30 + k * .17, 1.36 - k * .015, .71), (.10, .10, .46), 'Hot', .01, Matrix.Rotation(math.radians(-24), 3, 'Z'))
    box(h, (8.84, 1.09, .71), (.05, .36, .36), 'Hot', .01)
    # engine inlet: rim, throat and shaft fairing
    lathe(h, (5.05, 1.02, .70), (1, 0, 0), [(.05, .30), (-.02, .31), (-.04, .285), (-.01, .255), (.22, .22)], 'Trim', 28)
    lathe(h, (5.05, 1.02, .70), (1, 0, 0), [(.20, .23), (.20, 0)], 'Black', 28)
    lathe(h, (5.05, 1.02, .70), (-1, 0, 0), [(-.18, .15), (-.02, .14), (.12, .10), (.20, .03), (.21, 0)], 'Metal', 20)
    grille(h, (6.35, 1.42, .82), (.55, .16), 1)
    grille(h, (5.70, .955, -.36), (.42, .24), 1)
    grille(h, (4.98, .614, .32), (.26, .34), 1, 7)
    # flare and chaff boxes, tail
    box(h, (9.55, .36, .16), (.34, .06, .26), 'Trim', .01)
    for i in range(6):
        for j in range(5):
            box(h, (9.42 + i * .052, .392, .06 + j * .05), (.036, .008, .036), 'Black')
    # warning receivers and lights
    for x, y, z, d in ((.98, .36, -.02, (-.5, 1, 0)), (14.05, .16, .30, (.4, 1, 0))):
        lathe(h, (x, y, z), d, [(0, .06), (.05, .06), (.09, .035), (.10, 0)], 'Radome', 12)
    m.extend(h.both())
    # tail wheel
    tube(m, [(13.35, 0, .0), (13.85, 0, -.62)], [.055, .05], 'Trim', 10)
    for s in (1, -1):
        tube(m, [(13.75, s * .11, -.50), (13.98, s * .11, -.78)], [.026, .026], 'Trim', 8)
    tube(m, [(13.75, -.11, -.50), (13.75, .11, -.50)], [.03, .03], 'Trim', 8)
    wheel(m, (13.98, 0, -.78), .19, .15)
    # wire cutters, probes, antennas
    slab(m, (3.45, 3.75, 1.50, 0), (3.60, 3.72, 1.86, 0), 'Trim', axis='z', thick=(.08, .08), n=4)
    slab(m, (1.15, 1.42, .25, 0), (1.02, 1.10, .52, 0), 'Trim', axis='z', thick=(.08, .08), n=4)
    for x, z0, z1 in ((7.05, 1.30, 1.62), (10.3, .66, .98)):
        slab(m, (x, x + .30, z0, 0), (x + .20, x + .36, z1, 0), 'Trim', axis='z', thick=(.09, .09), n=5)
    for x, z in ((9.1, -.50), (10.8, -.28)):
        slab(m, (x, x + .34, z + .06, 0), (x + .20, x + .38, z - .26, 0), 'Trim', axis='z', thick=(.09, .09), n=5)
    lathe(m, (7.55, 0, 1.22), (0, 0, 1), [(-.05, .12), (.06, .12), (.10, .09), (.11, 0)], 'Radome', 18)
    for s in (1, -1):                                                 # air data probes on the engine cowls
        tube(m, [(5.55, s * 1.14, 1.08), (5.55, s * 1.18, 1.28), (5.30, s * 1.18, 1.31)], [.02, .016, .010], 'Trim', 8)
        tube(m, [(9.6, s * .36, .42), (12.6, s * .235, .40)], [.010, .010], 'Trim', 5)
        for x in ls(9.6, 12.6, 5):
            tube(m, [(x, s * (.33 - (x - 9.6) * .036), .41), (x, s * (.365 - (x - 9.6) * .041), .41)], [.012, .012], 'Trim', 5)
    lathe(m, (6.15, 2.74, -.10), (0, 1, 0), [(0, .04), (.05, .035), (.07, 0)], 'NavR', 10)
    lathe(m, (6.15, -2.74, -.10), (0, -1, 0), [(0, .04), (.05, .035), (.07, 0)], 'NavG', 10)
    lathe(m, (14.55, 0, 2.52), (0, 0, 1), [(0, .06), (.05, .055), (.08, 0)], 'NavR', 10)
    lathe(m, (6.5, 0, -.93), (0, 0, -1), [(0, .06), (.05, .055), (.08, 0)], 'NavR', 10)
    return m


def nose():
    """Night vision ball on top and the bigger sight drum below, on the nose."""
    m = Mesh()
    lathe(m, (.62, 0, -.12), (-1, 0, 0), [(-.06, .30), (.05, .29), (.08, .26), (.09, 0)], 'Trim', 28)
    lathe(m, (.42, -.42, -.18), (0, 1, 0), [(0, .0), (0, .20), (.02, .23), (.30, .23), (.32, .15), (.52, .15), (.54, .23), (.82, .23), (.84, .20), (.84, 0)], 'Trim', 30)
    box(m, (.21, .26, -.18), (.08, .24, .30), 'Trim', .02)
    box(m, (.21, -.26, -.18), (.08, .24, .30), 'Trim', .02)
    box(m, (.166, .26, -.14), (.012, .17, .17), 'Lens', .01)
    box(m, (.166, -.26, -.14), (.012, .19, .22), 'Lens', .01)
    lathe(m, (.17, .26, -.28), (-1, 0, 0), [(0, .035), (.01, .035), (.012, 0)], 'Lens', 12)
    lathe(m, (.42, 0, .12), (0, 0, 1), [(-.08, .17), (.05, .17), (.07, .15)], 'Trim', 24)
    lathe(m, (.42, -.16, .30), (0, 1, 0), [(0, 0), (0, .12), (.03, .145), (.29, .145), (.32, .12), (.32, 0)], 'Trim', 24)
    lathe(m, (.30, 0, .31), (-1, 0, .05), [(0, .085), (.03, .085), (.035, .07)], 'Trim', 18)
    lathe(m, (.30, 0, .31), (-1, 0, .05), [(.028, .072), (.030, 0)], 'Lens', 18)
    return m


def canopy():
    fr, gl, inside = Mesh(), Mesh(), Mesh()
    cage(CANOPY, fr, gl, .042, (True, True), lambda i: 'Skin' if i == 2 else None)
    # blast shield between the two seats
    v = [(3.0, .36, .45), (3.05, .34, 1.10), (3.05, -.34, 1.10), (3.0, -.36, .45)]
    gl.add(v, [(0, 1, 2, 3)], 'Glass')
    panel_board(inside, 1.62, 0, .47, .74, .28)
    panel_board(inside, 3.42, 0, .74, .80, .32)
    for x, z in ((1.75, .62), (3.50, .92)):                            # glare shields
        inside.add([(x - .32, .28, z - .08), (x + .06, .36, z), (x + .06, -.36, z), (x - .32, -.28, z - .08)], [(3, 2, 1, 0), (0, 1, 2, 3)], 'Rubber')
    seated(inside, 2.42, 0, .88)
    seated(inside, 4.22, 0, 1.40)
    for x, z in ((2.35, .42), (4.15, .66)):
        for s in (1, -1):
            box(inside, (x, s * .31, z), (.95, .12, .16), 'CockpitDark', .02)
    return skin(fr), gl, inside


def weapons():
    """Two launchers with four missiles each and two rocket pods."""
    m, h = Mesh(), Mesh()
    y, z = 1.52, -.42
    box(h, (6.02, y, z - .02), (1.05, .10, .12), 'Trim', .02)
    for sy in (1, -1):
        for k, dz in enumerate((-.20, -.60)):
            box(h, (6.02, y + sy * .20, z + dz + .13), (1.25, .07, .07), 'Trim', .01)
            rail_missile(h, 5.18, y + sy * .20, z + dz)
    box(h, (6.05, y, z - .30), (.55, .05, .50), 'Trim', .01)
    for dz in (-.08, -.48):
        box(h, (6.05, y, z + dz), (.30, .44, .05), 'Trim', .01)
    rocket_pod(h, 5.28, 2.32, -.64, 1.62, .205, [(.062, 1), (.075, 6), (.150, 12), .034])
    box(h, (6.05, 2.32, -.42), (.55, .06, .10), 'Trim', .01)
    m.extend(h.both())
    return m


def gun():
    """Chain gun in its own frame: turns about the vertical axis at the turret, and tilts at the trunnion."""
    base, barrel = Mesh(), Mesh()
    c = (2.35, 0, -.92)
    lathe(base, c, (0, 0, -1), [(-.06, .30), (.06, .30), (.10, .24), (.12, 0)], 'Trim', 28)
    for s in (1, -1):
        box(base, (2.35, s * .17, -1.16), (.22, .05, .34), 'Trim', .02)
    t = (2.33, 0, -1.25)
    box(barrel, (2.45, 0, -1.25), (.85, .17, .19), 'MetalDark', .03)
    box(barrel, (2.70, .06, -1.17), (.42, .16, .12), 'MetalDark', .02)
    tube(barrel, [(2.05, 0, -1.25), (1.42, 0, -1.25), (1.40, 0, -1.25), (.92, 0, -1.25), (.90, 0, -1.25), (.72, 0, -1.25)], [.042, .036, .028, .026, .040, .038], 'MetalDark', 14)
    tube(barrel, [(.725, 0, -1.25), (.715, 0, -1.25)], [.022, .022], 'Black', 10)
    tube(barrel, [(2.0, .07, -1.21), (1.70, .07, -1.21), (1.55, .0, -1.24)], [.02, .02, .015], 'Metal', 8)
    for k in range(9):
        a = k / 8 * math.pi * .55
        box(base, (2.62 + .30 * math.sin(a), .22, -1.18 + .30 * (1 - math.cos(a)) * .9), (.05, .10, .055), 'Metal', .008, Matrix.Rotation(-a, 3, 'Y'))
    return c, base, t, barrel


def main_rotor():
    """Hub, blades and mast radar, around the mast top."""
    hub, bl, still = Mesh(), Mesh(), Mesh()
    lathe(hub, (0, 0, 0), (0, 0, 1), [(-.42, .13), (-.20, .13), (-.18, .24), (-.10, .27), (-.09, .20), (.08, .20), (.09, .27), (.15, .25), (.17, .15), (.26, .12)], 'MetalDark', 28)
    for k in range(4):
        R = Matrix.Rotation(math.radians(90 * k), 3, 'Z')
        g = Mesh()
        for z in (.055, -.055):                                       # strap packs
            g.add(*_plate([(.14, .13), (.62, .075), (.62, -.075), (.14, -.13)], z, .035), 'Metal')
        tube(g, [(.40, 0, 0), (.95, 0, .018), (1.02, 0, .02)], [.085, .075, .07], 'MetalDark', 14)
        for s in (1, -1):
            tube(g, [(.36, s * .20, .0), (.62, s * .17, .005), (.70, s * .16, .01), (1.05, s * .10, .02)], [.045, .045, .022, .022], 'Trim', 10)   # dampers
        tube(g, [(.52, -.17, .0), (.50, -.21, -.02), (.42, -.24, -.52)], [.028, .022, .022], 'Metal', 8)                                          # pitch link
        box(g, (1.10, 0, .024), (.30, .20, .085), 'MetalDark', .02)
        for x in (1.03, 1.16):
            tube(g, [(x, 0, -.05), (x, 0, .10)], [.026, .026], 'Chrome', 8)
        hub.extend(g.moved(lambda p: tuple(R @ Vector(p))))
        bl.extend(_blade(90 * k))
    lathe(hub, (0, 0, -.56), (0, 0, 1), [(-.03, .16), (-.03, .30), (.03, .32), (.05, .30), (.05, .16)], 'Metal', 26)
    # what stands still: swashplate base, rods, mast radar
    lathe(still, (0, 0, -.60), (0, 0, 1), [(-.45, .24), (-.15, .22), (-.05, .28), (.01, .28), (.01, .14)], 'Trim', 26)
    for a in (30, 150, 270):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        tube(still, [(c * .30, s * .30, -1.05), (c * .30, s * .30, -.62)], [.03, .024], 'Metal', 8)
    lathe(still, (0, 0, .24), (0, 0, 1), [(0, .10), (.12, .10), (.14, .22), (.20, .45), (.27, .56), (.36, .60), (.50, .585), (.60, .50), (.68, .30), (.71, .10), (.715, 0)], 'Radome', 40)
    lathe(still, (0, 0, .60), (0, 0, 1), [(-.02, .600), (.02, .603)], 'Trim', 40)
    bl_disc = Mesh()
    disc(bl_disc, 1.1, 7.25, .16)
    return hub, bl, still, bl_disc


def _plate(poly, z, th):
    n = len(poly)
    v = [(x, y, z + s * th / 2) for s in (-1, 1) for x, y in poly]
    f = [tuple(range(n)), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return v, orient(v, f, (sum(p[0] for p in poly) / n, 0, z))


def _blade(phase):
    m = Mesh()
    blade(m, 1.14, 7.31, .53, .03, phase)
    return m


def tail_rotor():
    hub, bl, ds = Mesh(), Mesh(), Mesh()
    lathe(hub, (0, 0, 0), (0, 0, 1), [(-.30, .09), (-.05, .09), (-.04, .15), (.10, .15), (.12, .08), (.16, .06), (.17, 0)], 'MetalDark', 20)
    for p, z in ((0, .0), (180, .0), (55, .09), (235, .09)):
        R = Matrix.Rotation(math.radians(p), 3, 'Z')
        g = Mesh()
        tube(g, [(.10, 0, z), (.34, 0, z)], [.05, .04], 'Metal', 10)
        tube(g, [(.28, .09, z), (.26, .10, z - .12), (.12, .06, z - .16)], [.014, .014, .014], 'Metal', 6)
        hub.extend(g.moved(lambda q: tuple(R @ Vector(q))))
        blade(bl, .26, 1.40, .25, z, p, twist=8, cone=0, sweep=0, tip=.12, n=7)
    disc(ds, .3, 1.38, .05, 48)
    return hub, bl, ds


def marks():
    m = Mesh()
    H_ = .34
    for s in (1, -1):
        x0, x1 = (10.15, 12.35) if s > 0 else (12.35, 10.15)          # reads from the outside on both sides
        y = lambda x: s * (smooth(HULL, [x])[0][0] + .003)
        decal(m, [(x0, y(x0), .06), (x1, y(x1), .06), (x1, y(x1), .06 + H_), (x0, y(x0), .06 + H_)], (0, .5, 1, .72), (0, s, 0))
        a, b = (6.44, 6.98) if s > 0 else (6.98, 6.44)
        decal(m, [(a, s * 1.425, .43), (b, s * 1.425, .43), (b, s * 1.425, .97), (a, s * 1.425, .97)], (0, .75, .25, 1), (0, s, 0), .012)
        a, b = (2.5, 3.2) if s > 0 else (3.2, 2.5)
        decal(m, [(a, s * .945, -.58), (b, s * .945, -.58), (b, s * .945, -.38), (a, s * .945, -.38)], (.27, .78, .62, .88), (0, s, 0), .010)
        a, b = (3.40, 3.62) if s > 0 else (3.62, 3.40)
        decal(m, [(a, s * .57, .20), (b, s * .57, .20), (b, s * .57, .42), (a, s * .57, .42)], (.64, .75, .74, .85), (0, s, 0), .010)
        a, b = (13.72, 14.42) if s > 0 else (14.42, 13.72)
        decal(m, [(a, s * .128, 1.18), (b, s * .128, 1.18), (b, s * .118, 1.53), (a, s * .118, 1.53)], (.27, .89, .62, .99), (0, s, 0), .02)
    return m


def make():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    node(ROOT)
    node('Airframe', ROOT)
    build('Hull', airframe(), 'Airframe', 32)
    build('Fittings', fittings(), 'Airframe', 40)
    build('Nose', nose(), 'Airframe', 40)
    fr, gl, ins = canopy()
    build('CanopyFrame', fr, 'Airframe', 25)
    build('CanopyGlass', gl, 'Airframe', 5)
    build('Cockpit', ins, 'Airframe', 40)
    build('Weapons', weapons(), 'Airframe', 40)
    build('Decals', marks(), 'Airframe')
    st = Mesh()
    slab(st, (13.35, 14.35, .1, .02), (13.55, 14.28, 1.72, .02), thick=(.13, .11), n=9, cut=.05)
    node('Stabilator', 'Airframe', (13.75, 0, .02), (0, 1, 0))
    build('Stabilizer', skin(st.both()), 'Stabilator', 32)
    c, base, t, barrel = gun()
    node('GunTurret', 'Airframe', c, (0, 0, 1), (1, 0, 0))
    build('GunBase', base, 'GunTurret', 40)
    node('GunMount', 'GunTurret', t, (0, 1, 0))
    build('GunBarrel', barrel, 'GunMount', 40)
    node('Muzzle', 'GunMount', (.70, 0, -1.25))
    top = (5.75, 0, 2.12)
    hub, bl, still, d = main_rotor()
    build('Mast', hubframe(still, top), 'Airframe', 40)
    node('Rotor_Main', 'Airframe', top, (0, 0, 1), (1, 0, 0))
    build('RotorHub', hubframe(hub, top), 'Rotor_Main', 40)
    build('RotorBlades', moved_uv(bl, lambda p: (p[0] + top[0], p[1] + top[1], p[2] + top[2])), 'Rotor_Main', 32)
    build('RotorDisc', moved_uv(d, lambda p: (p[0] + top[0], p[1] + top[1], p[2] + top[2])), 'Airframe')
    tail = (14.42, .46, 2.02)
    hub, bl, d = tail_rotor()
    lay = lambda p: (p[0] + tail[0], p[2] + tail[1], -p[1] + tail[2])
    node('Rotor_Tail', 'Airframe', tail, (0, 1, 0))
    build('TailHub', hubframe(hub, tail, 'y'), 'Rotor_Tail', 40)
    build('TailBlades', moved_uv(bl, lay), 'Rotor_Tail', 32)
    build('TailDisc', moved_uv(d, lay), 'Airframe')


if __name__ == '__main__':
    make()
    n = sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == 'MESH' for p in o.data.polygons)
    print('triangles', n)
    bpy.ops.wm.save_as_mainfile(filepath=sys.argv[1])
