"""Builds the B-21 Raider in Blender's Python module. Usage: python b21.py out.blend

The outer shape is in b21shape.py, which says where its numbers come from."""
import math
import sys
import bpy
import numpy as np
from mathutils import Matrix, Vector
from hull import Atlas, use
import b21shape as F
from b21shape import HALF, IN0, IN1, OUT0, OUT1, S, TAIL, YC, YT, cowl, front, le, lip, lip_top, lower, rear, rim, rim_top, te, upper


class Sheet(Atlas):
    """The wing is far wider than long, so the body lies along the sheet and each outer wing in a strip of its own, slid back along its sweep."""

    def __init__(self):
        super().__init__(24.10, 8.85, (0, 0, 8.65), 0, right=False); self.rows = dict(top=.05, bot=9.0, side=99, topR=.05)

    def atlas(self, mode, x, y, z):
        y = abs(y); y0 = self.fin_at[2]
        return {'top': (x + .05, .05 + y), 'bot': (x + .05, 9.0 + y), 'wtop': (y - y0 + .05, 17.98 + x - S * y), 'wbot': (18.45 + x - S * y, .05 + y - y0)}[mode]


ATLAS = Sheet()
CG = 9.5
kit = use(ATLAS, CG)
END = TAIL
GROUND, AHEAD = -2.74, -3.0
up1 = lambda x, y: float(upper(x, y)[0])
lo1 = lambda x, y: float(lower(x, y)[0])

# ================================================================= outlines of what is cut from the skin
PANES = [[(2.98, .48), (2.72, .12), (2.02, .12), (1.88, .30), (1.99, .46), (2.11, .61), (2.29, .83), (2.55, 1.10)],            # windscreen
         [(4.02, 1.09), (3.81, 1.39), (3.10, 1.38), (2.92, 1.08)]]                                                   # side window
STRIP = [(1.47, .46), (1.58, .66), (1.72, .88), (1.90, 1.12), (2.02, 1.03), (1.86, .81), (1.73, .61), (1.61, .46)]    # air data sensors under the windscreen
NOSE_BAY = [(1.86, -.02), (1.86, 0), (2.28, .46), (5.10, .46), (5.36, 0), (5.36, -.02)]
MAIN_BAY = [(7.92, 4.55), (8.22, 3.84), (10.95, 3.84), (11.38, 4.60), (10.88, 5.56), (8.25, 5.56)]
BAY_W = 1.42


def teeth(a, b, n, h):
    """Points from a to b with n teeth of height h to the left of the way."""
    a, b = np.array(a, float), np.array(b, float); d = b - a; s = np.array([-d[1], d[0]]) / np.linalg.norm(d) * h
    return [tuple(a + d * k / (2 * n) + (s if k % 2 else 0)) for k in range(2 * n + 1)]


BAY = [(6.02, -.02)] + teeth((6.02, 0), (6.02, BAY_W), 2, .20) + teeth((12.92, BAY_W), (12.92, 0), 2, .20) + [(12.92, -.02)]
in_bomb_bay = lambda p: abs(p[0]) < BAY_W + .02 and 5.7 < p[1] < 13.2      # in the hull's own axes, for the far versions
AUX = [(8.45, 1.17), (9.00, 2.13), (11.00, 2.13), (10.62, 1.17)]                                                      # doors on the sides of the hump that let in more air on the ground
G = .008
EYE = (3.62, .56, .92)                                                                                               # of the pilot in the left seat
SILL = [(1.0, .5), (5.0, .5)]                                                                                        # both for the cockpit script, whose other jets have a canopy
field = lambda x: lambda y, z: np.maximum(z - upper(x, y), lower(x, y) - z)
FLAPS = [('Elevon_Inner', 4.98, 8.46, .95), ('Elevon_Outer', 9.10, 12.18, 1.05), ('Aileron_Inner', 12.20, 15.36, 1.05), ('Aileron_Outer', 15.38, 18.62, 1.05)]
hinge = lambda y, c: float(te(y)) - c


def main():
    import parts as P
    from parts import (Decals, Mesh, Panel, RIG, Wound, blob, box, build, crew, flip, foil_panel, grid, hinge_open, lathe, left_right, ls, missile, node, orient, pair, piston, seg, side_mesh, track_leg, tube, wheel)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    node('B21'); node('Airframe', 'B21'); node('gear', 'Airframe')

    # ---------------------------------------------------------------- skins: rows run aft, points from the middle outwards above and inwards below
    cy = np.array(seg((0, 1.72, 30), (1.72, OUT0, 3), (OUT0, IN0, 5), (IN0, 2.32, 6), (2.32, F.PEAK, 9), (F.PEAK, F.TOOTH, 2), (F.TOOTH, 4.02, 14), (4.02, OUT1, 4), (OUT1, IN1, 2), (IN1, 4.75, 7), (4.75, YC, 24), (YC, YT, 28), (YT, 22.6, 10), (22.6, HALF, 5)))
    band = lambda f, a, b, tt: [[(float(a(y) + (b(y) - a(y)) * t), float(y), 0.) for y in cy] for t in tt]
    fill = lambda rows, f: [[(x, y, float(z)) for (x, y, _), z in zip(r, np.ravel(f(np.array([q[0] for q in r]), cy)))] for r in rows]
    where = lambda a, b: (lambda c: a if c[1] < YC else b)
    skin, belly = Wound(), Wound()
    rows = fill(band(None, le, lip, np.linspace(0, 1, 44) ** 1.7), front); skin.sheet(rows, where('top', 'wtop'))
    rows = fill(band(None, lip, rim, np.r_[np.linspace(0, .22, 13), np.linspace(.25, .84, 22), np.linspace(.86, 1, 10)]), cowl)
    rows[0] = [(x, y, float(z)) for (x, y, _), z in zip(rows[0], lip_top(cy))]; rows[-1] = [(x, y, float(z)) for (x, y, _), z in zip(rows[-1], rim_top(cy))]; skin.sheet(rows, where('top', 'wtop'))
    rows = fill(band(None, rim, te, np.linspace(0, 1, 26)), rear); skin.sheet(rows, where('top', 'wtop'))
    by = np.array(seg((0, 3.4, 26), (3.4, 6.2, 22), (6.2, YC, 14), (YC, YT, 22), (YT, 22.6, 8), (22.6, HALF, 5))); under = []
    for t in np.r_[np.linspace(0, 1, 34) ** 1.6 * .40, np.linspace(.42, 1, 34)]:
        x = le(by) + (te(by) - le(by)) * t; under.append([(float(a), float(b), float(c)) for a, b, c in zip(x, by, lower(x, by))][::-1])
    belly.sheet(under, where('bot', 'wbot'))
    # shade across the joints of the sheets, and round the front edge
    near = {}
    for w in (skin, belly):
        for v in w.bm.verts:
            near.setdefault(tuple(round(c, 3) for c in v.co), []).append((v, w.nl))
    for vs in near.values():
        if len(vs) > 1:
            n = [v[l].copy() for v, l in vs]; x, y, _ = vs[0][0].co; edge_ = x - le(y) < 2e-3
            for i, (v, l) in enumerate(vs):
                q = sum((b for b in n if edge_ or b.dot(n[i]) > .8), Vector()); q = q if q.length > .05 else n[i]; v[l] = q.normalized()

    hull = Mesh(); up_, down = (lambda c, n: n.z > .02), (lambda c, n: n.z < -.02)
    panes = [skin.cut(q, 'xy', up_) for q in PANES]
    aux = skin.cut(AUX, 'xy', up_)
    nose_door, main_door, bay_door = (belly.cut(q, 'xy', down) for q in (NOSE_BAY, MAIN_BAY, BAY))
    cuts = []
    for name, a, b, c in FLAPS:                                                  # the moving surfaces are built anew below
        q = [(hinge(a, c), a), (float(te(a)) + .02, a), (float(te(b)) + .02, b), (hinge(b, c), b)]; skin.cut(q, 'xy', lambda c, n: True); belly.cut(q, 'xy', lambda c, n: True)
        ys = ls(a, b, 9); wall = [[(hinge(y, c), y, up1(hinge(y, c), y)) for y in ys], [(hinge(y, c), y, lo1(hinge(y, c), y)) for y in ys]]; v, f = grid(wall); hull.add(v, orient(v, f, lambda c: np.array([1, 0, 0])), 'MetalDark')
        for y, d in ((a, 1), (b, -1)):
            xs = ls(hinge(y, c), float(te(y)), 8); v, f = grid([[(x, y, up1(x, y)) for x in xs], [(x, y, lo1(x, y)) for x in xs]]); hull.add(v, orient(v, f, lambda c, d=d: np.array([0, d, 0])), 'SkinEdge')
    hull.extend(skin.rest()); hull.extend(belly.rest())

    # ---------------------------------------------------------------- intakes: lip, duct and what can be seen inside
    yy = np.array([y for y in cy if IN0 - 1e-6 <= y <= IN1 + 1e-6]); lx, top, low = lip(yy), lip_top(yy), front(lip(yy), yy); gap = np.clip((top - low) / .10, 0, 1)
    face = [[(float(x), float(y), float(z)) for x, y, z in zip(lx + d, yy, top - gap * h)] for d, h in ((0, 0), (-.012, .012), (.004, .034), (.06, .046))]
    v, f = grid(face); hull.add(v, orient(v, f, lambda c: np.array([-1, 0, -.6])), 'SkinEdge')
    ym = 3.10; duct = lambda z, y, t, k: (ym + (y - ym) * (1 - .30 * t), z + k * t)
    D = (0, .12, .25, .45, .7, 1.)
    for sheet, k, sign in ((top - gap * .046, -.10, -1), (low, -.16, 1)):
        rows = []
        for t in D:
            rows.append([(float(x + (.06 if sign < 0 else 0) + 2.6 * t + (5.3 - x) * .8 * t), *map(float, duct(z, y, t, k))) for x, y, z in zip(lx, yy, sheet)])
        for a, b, m in ((0, 6, 'DuctDark'),):
            v, f = grid(rows[a:b]); hull.add(v, orient(v, f, lambda c: np.array([-.2, 0, sign])), m)
        if sign < 0:
            ceiling = rows[-1]
    v, f = grid([ceiling, rows[-1]]); hull.add(v, orient(v, f, lambda c: np.array([-1, 0, 0])), 'Hot')
    for y in (2.75, 3.45):                                                                                           # splitters deep in the duct
        zt, zb = float(np.interp(y, yy, top)), float(np.interp(y, yy, low)); q = [(5.9, y, zt - .13), (7.4, y, zt - .15), (7.4, y, zb - .10), (5.9, y, zb - .05)]
        for d in (1, -1):
            r = [(a, b + d * .008, c) for a, b, c in q]; hull.add(r, orient(r, [(0, 1, 2, 3)], lambda c, d=d: np.array([0, d, 0])), 'DuctDark')

    # ---------------------------------------------------------------- exhausts: slot under the toothed rear edge of the housing
    yy = np.array([y for y in cy if OUT0 - 1e-6 <= y <= OUT1 + 1e-6]); lx, top, low = rim(yy), rim_top(yy), rear(rim(yy), yy); gap = np.clip((top - low) / .10, 0, 1)
    face = [[(float(x), float(y), float(z)) for x, y, z in zip(lx + d, yy, top - gap * h)] for d, h in ((0, 0), (.004, .010), (-.010, .032), (-.08, .040))]
    v, f = grid(face); hull.add(v, orient(v, f, lambda c: np.array([1, 0, -.6])), 'NozzleOuter')
    back = lambda x, t: float(x + (11.2 - x) * t)
    for sheet, k, sign in ((top - gap * .040, -.04, -1), (low, .02, 1)):
        rows = [[(back(x - (.08 if sign < 0 else 0), t), float(y), float(z + k * t)) for x, y, z in zip(lx, yy, sheet)] for t in (0, .15, .35, .6, .8, 1)]
        for a, b, m in ((0, 3, 'NozzleInner'), (2, 6, 'Hot')):
            v, f = grid(rows[a:b]); hull.add(v, orient(v, f, lambda c: np.array([.2, 0, sign])), m)
        if sign < 0:
            ceiling = rows[-1]
    v, f = grid([ceiling, rows[-1]]); hull.add(v, orient(v, f, lambda c: np.array([1, 0, 0])), 'Hot')
    for y in np.linspace(2.15, 3.9, 8):                                                                              # vanes that hold the slot apart
        zt, zb = float(np.interp(y, yy, top)) - .045, float(np.interp(y, yy, low)) + .002; e = float(np.interp(y, yy, lx)) - .42
        q = [(e, y, zt), (e - .9, y, zt - .01), (e - .9, y, zb + .01), (e, y, zb)]
        for d in (1, -1):
            r = [(a, b + d * .012, c) for a, b, c in q]; hull.add(r, orient(r, [(0, 1, 2, 3)], lambda c, d=d: np.array([0, d, 0])), 'NozzleInner')
        r = [(e, y + d * .012, z) for d, z in ((1, zt), (-1, zt), (-1, zb), (1, zb))]; hull.add(r, orient(r, [(0, 1, 2, 3)], lambda c: np.array([1, 0, 0])), 'NozzleOuter')
    q = [(11.23, y, z) for y, z in ((2.1, .16), (4.0, .16), (4.0, .28), (2.1, .28))]; hull.add(q, orient(q, [(0, 1, 2, 3)], lambda c: np.array([1, 0, 0])), 'EngineGlow')

    # ---------------------------------------------------------------- bays, with frames, pipes and boxes on their walls
    NR, MR = -.02, .30; BR = lambda x: min(.72, up1(x, BAY_W) - .16)
    hull.extend(nose_door.cavity(lambda p: (p[0], p[1], NR), 'Bay'))
    hull.extend(main_door.cavity(lambda p: (p[0], p[1], MR), 'Bay'))
    hull.extend(bay_door.cavity(lambda p: (p[0], p[1], BR(p[0])), 'Bay'))
    hull.extend(aux.cavity(lambda p: (p[0], p[1] - .10, p[2] - .42), 'DuctDark'))
    det = Mesh(); rng = np.random.default_rng(21)
    for x in ls(2.6, 4.95, 9):
        box(det, (x, .20, NR - .03), (.035, .44, .06), 'Bay'); z0 = lo1(x, .43) + .07; box(det, (x, .435, (z0 + NR) / 2), (.035, .04, NR - z0), 'Bay')
    for x in ls(8.6, 10.8, 9):
        box(det, (x, 4.70, MR - .035), (.04, 1.62, .07), 'Bay')
        for y, d in ((3.86, 1), (5.54, -1)):
            z0 = lo1(x, y) + .06; box(det, (x, y + d * .02, (z0 + MR) / 2), (.04, .06, MR - z0), 'Bay')
    for z in (.14, .04, -.10):
        tube(det, [(8.5, 3.90, z), (10.9, 3.90, z)], [.018, .018], 'Chrome', 6); tube(det, [(8.6, 5.50, z), (10.8, 5.50, z)], [.014, .014], 'Rubber', 6)
    for k in range(14):
        x, y = rng.uniform(8.6, 10.7), rng.choice([3.94, 5.44]); box(det, (x, y, rng.uniform(-.35, .1)), (rng.uniform(.10, .26), .07, rng.uniform(.08, .20)), 'MetalDark' if k % 3 else 'Metal', .008)
    for x in ls(6.35, 12.6, 20):
        z0, z1 = lo1(x, BAY_W) + .08, BR(x); box(det, (x, .70, z1 - .04), (.05, 1.40, .08), 'Bay'); box(det, (x, BAY_W - .03, (z0 + z1) / 2), (.05, .06, z1 - z0), 'Bay')
    for z in (.42, .34, .24, -.55):
        tube(det, [(6.2, BAY_W - .075, z), (12.75, BAY_W - .075, z)], [.017, .017], 'Chrome', 6)
    for k in range(16):
        box(det, (rng.uniform(6.5, 12.4), BAY_W - .09, rng.uniform(-.40, .20)), (rng.uniform(.16, .40), .09, rng.uniform(.12, .28)), 'MetalDark' if k % 2 else 'Metal', .01)
    hull.extend(det); lining = Wound(); xs = ls(1.25, 5.0, 40)
    lining.sheet([[(x, y, up1(x, y) - .045) for y in ls(0, min(1.62, x / S * .74), 34)] for x in xs], 'top')          # inside of the cockpit's roof, so that no window looks through the shell
    for q in PANES:
        c = np.mean(q, axis=0); lining.cut([tuple(c + (np.array(p) - c) * 1.03) for p in q], 'xy')
    r = lining.rest(); r.f = [q[::-1] for q in r.f]; r.n = [None] * len(r.f); r.uv = [None] * len(r.f); r.m = ['CockpitDark'] * len(r.f); hull.extend(r)
    build('Hull', pair(hull), 'Airframe', 40)

    # two rotary launchers with four bombs each in view, eight in all
    st = Mesh(); C_ = (0, -.20)
    for x0 in (6.42, 9.62):
        tube(st, [(x0 - .10, 0, C_[1]), (x0 + 3.05, 0, C_[1])], [.17, .17], 'Metal', 16)
        for x in (x0 + .35, x0 + 1.5, x0 + 2.6):
            tube(st, [(x, 0, C_[1]), (x + .12, 0, C_[1])], [.30, .30], 'MetalDark', 8)
        for x in (x0 - .16, x0 + 3.05):
            box(st, (x, 0, C_[1] + .10), (.07, 2.60, .22), 'Bay', .01); box(st, (x, 0, .28), (.07, .30, .56), 'Bay', .01)
        one = missile(2.85, .175, .52, (1.05, .75, .45, .13, .18), (2.42, .34, .24, .19, .10), 'MissileBody', 'MissileNose', 'x')
        for k in range(8):
            a = 2 * math.pi * (k + .5) / 8; st.extend(one.moved(lambda p, a=a, x0=x0: (p[0] + x0, p[1] + .50 * math.cos(a), p[2] + C_[1] + .50 * math.sin(a))))
    build('Missiles', st, 'Airframe', 40)

    # ---------------------------------------------------------------- doors
    def door(name, pan, a, b, s, group, deg, want, th=.035, both=False, back_='Bay', **extras):
        leaf = pan.slab(th, back_, skip_center=both); k = len(pan.rim(both)); leaf.m[-k:] = ['SkinEdge'] * k
        z = lambda x, y: min(pan.v, key=lambda p: math.dist(p[:2], (x, y)))[2]
        if both:
            leaf = leaf.both()
        else:
            leaf = side_mesh(leaf, s)
        p, q = (flip((x, y, z(x, abs(y))), s if not both else 1) for x, y in (a, b)); return hinge_open(name, p, tuple(np.array(q) - np.array(p)), leaf, group, deg, want, extras or None)
    door('GearDoor_Nose', nose_door, (2.28, -.46), (5.10, -.46), 1, 'gear', 88, (0, -1, -.6), both=True)
    for sd in (1, -1):
        T, s = left_right(sd)
        door(f'GearDoor_Main_{T}', main_door, (8.25, 5.56), (10.88, 5.56), s, 'gear', 84, (0, s, -.5), .05)
        door(f'IntakeDoor_{T}', aux, (9.00, 2.13), (11.00, 2.13), s, 'gear', 118, (0, s, 1), .025, back_='Skin2')
        d = door(f'WeaponDoor_{T}', bay_door, (6.02, BAY_W), (12.92, BAY_W), s, 'Airframe', 96, (0, s, -.5), .05)

    # ---------------------------------------------------------------- moving surfaces
    for sd in (1, -1):
        T, s = left_right(sd)
        WP = lambda y, x, k: (x, y, up1(x, y) if k > 0 else lo1(x, y))
        for name, a, b, c in FLAPS:
            mid = lambda y: (hinge(y, c), y, (up1(hinge(y, c), y) + lo1(hinge(y, c), y)) / 2); inner = b < YC
            m = foil_panel(WP, ls(a + G, b - G, 14), lambda y: hinge(y, c) + .012, lambda y: float(te(y)) - 1e-4, 8, ('top', 'bot') if inner else ('wtop', 'wbot'), bulge=True)
            p, q = flip(mid(a), s), flip(mid(b), s); d = np.array(q) - np.array(p); d = d if d[1] < 0 else -d       # + rotation = trailing edge down
            node(f'{name}_{T}_hinge', 'Airframe', p, tuple(d)); build(f'{name}_{T}', side_mesh(m, s), f'{name}_{T}_hinge', 40); RIG[f'{name}_{T}'] = dict(axis='local X', min_deg=-25, max_deg=25, positive='trailing edge down')
        node(f'Exhaust_{T}', 'Airframe', flip((14.0, F.TOOTH, .34), s))

    # ---------------------------------------------------------------- windows and the crew of two behind them
    pane = Mesh()
    for q in panes:
        pane.extend(q.outer('Glass', uv=False)); rim_ = {a: b for a, b in q.rim()}; a = next(iter(rim_)); loop = [a]
        while rim_[loop[-1]] != a:
            loop.append(rim_[loop[-1]])
        pts = [tuple(np.array(q.v[i]) + np.array(q.n[i]) * .001) for i in loop + [a]]; tube(pane, pts, [.013] * len(pts), 'Rubber', 5)
    build('CanopyGlass', pane.both(), 'Airframe', 180)
    ck, pl = Mesh(), Mesh()
    for s in (1, -1):
        a, b = crew((EYE[0], 0, EYE[2]), hud=False); mv = lambda p, s=s: (p[0], p[1] * .94 + s * EYE[1], p[2]); ck.extend(a.moved(mv)); pl.extend(b.moved(mv))
    for m in (ck, pl):                                                                                               # nothing may poke through the skin
        q = np.array(m.v); q[:, 2] = np.minimum(q[:, 2], upper(q[:, 0], q[:, 1]) - .07); m.v = [tuple(map(float, r)) for r in q]
    box(ck, (3.0, 0, .02), (4.0, 2.3, .03), 'CockpitDark')
    build('Cockpit', ck, 'Airframe', 40); build('Pilot', pl, 'Airframe', 50); node('PilotEye', 'Airframe', EYE)

    # ---------------------------------------------------------------- landing gear: main legs with two wheels side by side fold forwards, the nose leg backwards
    R, W = .535, .34; GP, AX = (10.68, 4.62, -.36), (10.24, 4.62, GROUND + R); L = lambda t, dx=0, dy=0: (GP[0] + (AX[0] - GP[0]) * t + dx, GP[1] + dy, GP[2] + (AX[2] - GP[2]) * t)
    mg = Mesh(); tube(mg, [L(0, 0, -.31), L(0, 0, .31)], [.075, .075], 'GearWhite', 16); tube(mg, [L(.30, 0, -.42), L(.30, 0, .42)], [.045, .045], 'GearWhite', 12)
    for y in (-.31, .31):
        tube(mg, [L(0, 0, y * .92), L(0, 0, y)], [.105, .105], 'MetalDark', 16)
    for s in (1, -1):                                                                                                # the two arms of the frame at the top of the leg
        tube(mg, [L(0, 0, .25 * s), L(.20, 0, .13 * s), L(.40, 0, .05 * s)], [.075, .070, .060], 'GearWhite', 12)
    tube(mg, [L(0), L(.45), L(.58)], [.115, .115, .110], 'GearWhite', 20); tube(mg, [L(.56), L(.60)], [.132, .132], 'MetalDark', 20); tube(mg, [L(.60), L(.86)], [.078, .078], 'Chrome', 16)
    tube(mg, [L(.82), L(.90), L(1.02), L(1.06)], [.100, .115, .115, .08], 'GearWhite', 16); tube(mg, [L(1, 0, -.335), L(1, 0, .335)], [.060, .060], 'GearWhite', 14)
    for dy in (-.07, .07):                                                                                           # scissor link behind the leg
        tube(mg, [L(.57, .11, dy), L(.70, .30, dy), L(.73, .30, dy), L(.92, .10, dy)], [.026, .034, .034, .026], 'GearWhite', 8)
    tube(mg, [L(.715, .30, -.10), L(.715, .30, .10)], [.026, .026], 'MetalDark', 8)
    for dy, q in ((-.05, 'Rubber'), (.0, 'Chrome'), (.05, 'Rubber')):
        tube(mg, [L(.06, -.13, dy), L(.40, -.14, dy * 1.4), L(.62, -.15, dy * 1.8), L(.95, -.13, dy * 2)], [.013] * 4, q, 6)
    for y in (-.40, .40):                                                                                            # brakes
        lathe(mg, L(1, 0, y), (0, -np.sign(y), 0), [(.072, .06), (.072, .215), (.17, .215), (.17, .06)], 'MetalDark', 24)
    tube(mg, [L(.42, -.02, -.10), L(.42, -.04, -.27)], [.030, .030], 'GearWhite', 8); tube(mg, [L(.42, .06, -.30), L(.42, -.10, -.30)], [.062, .085], 'MetalDark', 14, (True, False)); lathe(mg, L(.42, -.103, -.30), (-1, 0, 0), [(-.014, .088), (.006, .050), (.012, 0)], 'LandingLight', 16)
    mw = Mesh()
    for y in (-.40, .40):
        wheel(mw, L(1, 0, y), R, W, .275, 10)
    r, w_, half = .37, .20, .21; NP, NA = (2.36, 0, -.24), (2.30, 0, AHEAD + r); N = lambda t, dx=0, dy=0: (NP[0] + (NA[0] - NP[0]) * t + dx, dy, NP[2] + (NA[2] - NP[2]) * t)
    ng = Mesh(); tube(ng, [N(0, 0, -.33), N(0, 0, .33)], [.052, .052], 'GearWhite', 14)
    for s in (1, -1):
        tube(ng, [N(0, 0, .28 * s), N(.24, 0, .06 * s)], [.045, .045], 'GearWhite', 10)
    tube(ng, [N(0), N(.44)], [.080, .076], 'GearWhite', 18); tube(ng, [N(.42), N(.47)], [.096, .096], 'MetalDark', 18); tube(ng, [N(.47), N(.62)], [.088, .088], 'GearWhite', 18); tube(ng, [N(.61), N(.86)], [.056, .056], 'Chrome', 14); tube(ng, [N(.80), N(1), N(1.03)], [.072, .076, .055], 'GearWhite', 16)
    tube(ng, [N(1, 0, -.17), N(1, 0, .17)], [.042, .042], 'GearWhite', 12)
    for y in (-.045, .045):
        tube(ng, [N(.54, .07, y), N(.68, .23, y), N(.70, .23, y), N(.90, .06, y)], [.018, .022, .022, .018], 'GearWhite', 8)
    tube(ng, [N(.69, .23, -.07), N(.69, .23, .07)], [.020, .020], 'MetalDark', 8)
    for y in (.15, -.15):
        tube(ng, [N(.38, 0, y * .4), N(.38, -.02, y)], [.022, .022], 'GearWhite', 8); tube(ng, [N(.38, .02, y), N(.38, -.10, y)], [.055, .072], 'MetalDark', 14, (True, False)); lathe(ng, N(.38, -.102, y), (-1, 0, 0), [(-.014, .074), (.006, .042), (.012, 0)], 'LandingLight', 16)
    tube(ng, [N(.05, -.09, .02), N(.45, -.11, .02), N(.95, -.09, .03)], [.012] * 3, 'Rubber', 6); tube(ng, [N(.05, -.09, -.03), N(.45, -.11, -.03)], [.010] * 2, 'Chrome', 6)
    nw = Mesh()
    for y in (-half, half):
        wheel(nw, N(1, 0, y), r, w_, .19, 8)
    angle = lambda a, b, to: math.degrees(math.acos((to[0] - a[0]) / math.hypot(to[0] - a[0], to[2] - a[2]) * (b[0] - a[0]) / math.dist(a, b) + (to[2] - a[2]) / math.hypot(to[0] - a[0], to[2] - a[2]) * (b[2] - a[2]) / math.dist(a, b)))
    for sd in (1, -1):
        T, s = left_right(sd); n_ = f'Gear_Main_{T}'
        hinge_open(n_, flip(GP, s), (0, -1, 0), side_mesh(mg, s), 'gear', angle(GP, AX, (GP[0] - 1.8, 0, GP[2] + .03)), (-1, 0, .3)); track_leg(n_)
        for dy, tag in ((-.40, 'Brace'), (.40, 'Side')):
            piston(n_, flip((11.02, 4.62 + dy, .16), s), flip(L(.30, 0, dy), s), .042, tag)
        node(f'Wheel_Main_{T}_axle', n_, flip(AX, s), (0, -1, 0)); build(f'Wheel_Main_{T}', side_mesh(mw, s), f'Wheel_Main_{T}_axle')
    hinge_open('Gear_Nose', NP, (0, -1, 0), ng, 'gear', angle(NP, NA, (NP[0] + 1.9, 0, NP[2] - .24)), (1, 0, .3)); track_leg('Gear_Nose')
    piston('Gear_Nose', (3.62, 0, -.10), N(.36, .06), .032)
    node('Wheel_Nose_axle', 'Gear_Nose', NA, (0, -1, 0)); build('Wheel_Nose', nw, 'Wheel_Nose_axle')

    # ---------------------------------------------------------------- fittings
    ft = Mesh()
    for s in (1, -1):
        for f_, k in ((up1, 1), (lo1, -1)):
            blob(ft, (17.1, s * 20.3, f_(17.1, 20.3) + k * .004), (.10, .045, .022), 'NavR' if s > 0 else 'NavG', 12, 7)
    for x, y in ((8.6, 0.), (9.9, 0.)):                                                                              # blade aerials under the belly, beside the doors' joint
        z1 = lo1(x, 2.05) + .02
        for s in (1, -1):
            q = [(x + a, s * 2.05 + k, z1 - h) for k in (.010, -.010) for a, h in ((0, 0), (.07, .20), (.16, .20), (.22, 0))]; ft.add(q, orient(q, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)], (x + .1, s * 2.05, z1 - .1)), 'Skin2')
    z = up1(6.42, 0); tube(ft, [(6.42, 0, z - .03), (6.42, 0, z + .006)], [.125, .115], 'MetalDark', 20); lathe(ft, (6.42, 0, z + .008), (0, 0, 1), [(0, .100), (-.012, .070), (-.02, 0)][::-1], 'Metal', 20)      # refuelling receptacle
    build('Fittings', ft, 'Airframe')

    # ---------------------------------------------------------------- markings
    D = Decals(); STAR, NUM, LF, BADGE = (0, 0, .5, .25), (0, .25, .5, .375), (.5, 0, 1, .25), (.5, .25, .75, .5); NOSTEP, DANGER, RESCUE, FLAG = (0, .375, .25, .4375), (.25, .375, .5, .5), (0, .4375, .25, .5), (.75, .25, 1, .375)
    along = lambda s, x0, y0, f_, d: (lambda u, v: (lambda y, x: (x, s * y, f_(x, y)))(y0 + u * d, x0 - v + u * d * S))
    D.put(along(-1, 13.6, 15.4, lo1, -1), -.62, .62, -.31, .31, STAR, (0, 0, -1), 12, 8); D.put(along(1, 13.6, 15.4, up1, -1), -.62, .62, -.31, .31, STAR, (0, 0, 1), 12, 8)
    D.put(along(1, 14.0, 15.6, lo1, 1), -.62, .62, -.31, .31, LF, (0, 0, -1), 12, 8); D.put(along(-1, 13.6, 15.4, up1, 1), -.62, .62, -.31, .31, LF, (0, 0, 1), 12, 8)
    for s in (1, -1):
        d = 1 if s > 0 else -1
        D.put(lambda u, v: (lambda x, y: (x, s * y, up1(x, y)))(11.75 + d * u, 1.30 - v * .8), -.92, .92, -.23, .23, NUM, (0, s, 1), 14, 6)
        for k, x0 in enumerate((5.30, 5.92, 6.55)):
            D.put(lambda u, v: (lambda x, y: (x, s * y, up1(x, y)))(x0 + d * u, 1.27 - v * .75), -.27, .27, -.27, .27, BADGE, (0, s, 1), 8, 8)
        D.put(along(s, 5.35, 4.95, up1, -d), -.42, .42, -.10, .10, RESCUE, (0, 0, 1), 6, 3); D.put(along(s, 3.95, 4.55, up1, -d), -.20, .20, -.20, .20, DANGER, (0, 0, 1), 5, 5)
        for y in (7.2, 10.6, 13.8, 17.0):
            D.put(along(s, hinge(y, .95) - .32, y, up1, -d if y > YC else d), -.34, .34, -.07, .07, NOSTEP, (0, 0, 1), 5, 2) if y > YC else D.put(lambda u, v: (lambda yy: (float(te(yy)) - 1.25 - v, s * yy, up1(float(te(yy)) - 1.25 - v, yy)))(y + u * -d), -.34, .34, -.07, .07, NOSTEP, (0, 0, 1), 5, 2)
    build('Decals', D.m, 'Airframe', 60)
    P.save(sys.argv[1], 'rig_b21.json')


if __name__ == '__main__':
    main()
