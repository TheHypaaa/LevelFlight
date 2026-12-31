"""Paints a jet's texture sheets: base colour, roughness, metal, normal, markings and cockpit screens. Usage: python paint.py f15|f16|su35|su57|f35b|yf23|j50|fa18f|av8b|typhoon|rafale|rafalec|gripen|comanche|v22 [wear]

With "wear" it only writes <jet>_wear.webp, for the paint schemes in client/src/view/paint.ts: panel lines and
dirt on plain grey in red (half is clean paint), and bare metal in green."""
import importlib
import math
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

NAME = sys.argv[1]
JET = 'rafale' if NAME == 'rafalec' else NAME            # both Rafales are painted alike
WEAR = sys.argv[2:] == ['wear']
WEST = JET in ('f15', 'f16', 'f35b', 'yf23', 'fa18f', 'av8b', 'comanche', 'v22')                                          # American markings and lettering
J = importlib.import_module(NAME)
A = J.ATLAS
from shape_tools import lin     # noqa: E402

N, SS = 4096, 2
K = N * SS / A.ATLAS
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
MM = N / A.ATLAS                                         # finished texels per metre
CHINA, EURO, RAF, GRI = JET == 'j50', JET in ('typhoon', 'rafale', 'gripen'), JET == 'rafale', JET == 'gripen'
LAYERS = 'groove seal band grille metal dots radome dark'.split() + ['red'] * CHINA
IM = {k: Image.new('L', (N * SS, N * SS)) for k in LAYERS}
D = {k: ImageDraw.Draw(v) for k, v in IM.items()}


# ---------------------------------------------------------------- drawing in jet coordinates
def modes(mode):
    return ('top', 'topR') if mode == 'top' and A.right else (('fin', 'finR') if mode == 'fin' else (mode,))


def at(mode, p):
    x, b = p
    q = A.atlas(mode, x, b if mode in ('top', 'topR', 'bot', 'noz_top', 'noz_low', 'nacT', 'nacB', 'wbot') else 9 * (mode == 'noz_side'), b)
    return q[0] * K, q[1] * K


def line(mode, pts, layer='groove', w=.010, v=255, close=False):
    for m in modes(mode):
        q = [at(m, p) for p in pts]
        D[layer].line(q + (q[:2] if close else []), fill=v, width=max(1, round(w * K)), joint='curve')


def poly(mode, layer, pts, v=255):
    for m in modes(mode):
        D[layer].polygon([at(m, p) for p in pts], fill=v)


def seam(mode, pts, v=200, close=False):
    """Panel joint: a groove in a slightly lighter strip."""
    line(mode, pts, 'seal', .026, v, close)
    line(mode, pts, 'groove', .009, 255, close)


def rivets(mode, pts, gap=.055, off=.022, r=.0048, close=False):
    pts = list(pts) + ([pts[0]] if close else [])
    for m in modes(mode):
        for a, b in zip(pts, pts[1:]):
            a, b = np.array(a, float), np.array(b, float)
            L = math.dist(a, b)
            if L < .02:
                continue
            n = np.array([-(b - a)[1], (b - a)[0]]) / L * off
            for t in np.arange(gap / 2, L, gap) / L:
                for s in (1, -1):
                    x, y = at(m, a + (b - a) * t + n * s)
                    D['dots'].ellipse((x - r * K, y - r * K, x + r * K, y + r * K), fill=170)


def panel(mode, x0, x1, y0, y1, r=.05, bolts=True, v=200):
    """Access panel with clipped corners."""
    q = [(x0 + r, y0), (x1 - r, y0), (x1, y0 + r), (x1, y1 - r), (x1 - r, y1), (x0 + r, y1), (x0, y1 - r), (x0, y0 + r)]
    seam(mode, q, v, True)
    if bolts:
        rivets(mode, q, .06, .020, close=True)


def grille(mode, x0, x1, y0, y1):
    poly(mode, 'grille', [(x0, y0), (x1, y0), (x1, y1), (x0, y1)])
    line(mode, [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], 'groove', .012, 255, True)


ls = lambda a, b, n: [float(v) for v in np.linspace(a, b, n)]


def wing_lines(le, te, hle, hte, y0, y1, flap_end, ribs, spars=(.3, .62)):
    for m in ('top', 'bot'):
        for t in spars:
            seam(m, [(hle(y) + (hte(y) - hle(y)) * t, y) for y in ls(y0, y1, 9)], 130)
            rivets(m, [(hle(y) + (hte(y) - hle(y)) * t, y) for y in ls(y0, y1, 4)])
        for y in ribs:
            seam(m, [(hle(y) + .02, y), (hte(y) - .02, y)], 110)
            rivets(m, [(hle(y) + .05, y), (hte(y) - .05, y)])
        rivets(m, [(hle(y) + .03, y) for y in ls(y0, y1, 6)], .05)
        rivets(m, [(hte(y) - .03, y) for y in ls(y0, flap_end, 6)], .05)
        line(m, [(hle(y), y) for y in ls(y0, y1, 9)], 'seal', .05, 150)
        line(m, [(hte(y), y) for y in ls(y0, flap_end, 9)], 'seal', .05, 150)
        poly(m, 'band', [(le(y) - .02, y) for y in ls(y0 - .2, y1 + .06, 6)] + [(le(y) + .055, y) for y in ls(y1 + .06, y0 - .2, 6)], 160)


def ring_seam(x, half, lo, hi, side_hi, bolts=True):
    """Joint running right round the body: across the top, down the side and over the belly."""
    seam('top', [(x, 0), (x, half)]); seam('side', [(x, lo), (x, side_hi)]); seam('bot', [(x, 0), (x, half)])
    if bolts:
        rivets('top', [(x, 0), (x, half)]); rivets('side', [(x, lo), (x, side_hi)]); rivets('bot', [(x, 0), (x, half)])


def f16_lines():
    # radome, forebody, spine
    for m in ('top', 'side', 'bot'):
        poly(m, 'radome', [(-1, 0), (1.42, 0), (1.42, .6), (-1, .6)] if m != 'side' else [(-1, -1.0), (1.42, -1.0), (1.42, 1.1), (-1, 1.1)])
    ring_seam(1.42, .45, -.40, .30, .30)
    ring_seam(2.22, .55, -.40, .45, .45)
    for x in (2.75, 3.45, 5.15):
        seam('side', [(x, -.36), (x, foot_line(x) - .05)]); rivets('side', [(x, -.32), (x, foot_line(x) - .08)])
    for x in (4.45, 5.25, 6.2, 7.6, 8.9, 9.7, 10.5, 11.4, 12.2):
        seam('side', [(x, -1.05), (x, -.42)]); rivets('side', [(x, -1.0), (x, -.45)])
    seam('side', [(1.42, -.06), (3.2, -.02), (4.3, .14), (5.3, .24)])
    line('side', [(x, foot_line(x) - .035) for x in ls(2.4, 5.5, 14)], 'seal', .03, 170)
    panel('side', 1.55, 1.95, -.27, -.09, .03); panel('side', 2.32, 2.68, -.28, -.09, .03); panel('side', 2.85, 3.35, .02, .26, .04); panel('side', 2.85, 3.35, -.28, -.10, .03); panel('side', 3.6, 4.2, .20, .40, .04)
    panel('side', 4.55, 5.1, -.80, -.50, .04); panel('side', 5.4, 6.05, -.82, -.48); panel('side', 6.32, 6.85, -.80, -.48); panel('side', 8.95, 9.55, -.80, -.48); panel('side', 9.85, 10.35, -.74, -.48, .04); panel('side', 10.65, 11.25, -.70, -.46, .04)
    grille('side', 5.05, 5.35, .33, .42)
    line('side', [(4.0, .075), (4.5, .075)], 'dark', .05, 90)
    for x in (5.9, 6.7, 7.5, 8.35, 9.4, 10.3, 11.1, 11.9):
        w = J.edge(x) - .05
        seam('top', [(x, 0), (x, w)]); rivets('top', [(x, .05), (x, w - .03)])
    seam('top', [(5.6, .30), (12.3, .30)]); rivets('top', [(5.6, .30), (12.3, .30)])
    seam('top', [(5.2, .68), (12.4, .68)]); rivets('top', [(5.2, .68), (12.4, .68)])
    seam('top', [(3.5, .62), (4.6, .80), (5.6, 1.06), (6.4, 1.28)], 140)
    panel('top', 5.98, 6.55, .36, .62); panel('top', 6.82, 7.4, .36, .62); panel('top', 7.62, 8.25, .78, 1.2); panel('top', 8.5, 9.2, .36, .62); panel('top', 9.52, 10.2, .74, 1.02); panel('top', 10.4, 11.0, .74, 1.02); panel('top', 6.82, 7.4, .78, 1.2); panel('top', 9.6, 10.2, .36, .62)
    panel('top', 7.72, 8.38, .03, .24, .03); poly('top', 'band', [(7.70, 0), (8.40, 0), (8.40, .10), (7.70, .10)], 90)
    line('top', [(6.0, .27), (6.9, .27)], 'groove', .012)
    # belly
    for x in (6.35, 6.85, 8.80, 9.5, 10.3, 11.1, 11.9, 12.6):
        seam('bot', [(x, 0), (x, .55)]); rivets('bot', [(x, .02), (x, .52)])
    seam('bot', [(4.2, .40), (6.9, .40)]); seam('bot', [(8.75, .33), (12.7, .33)])
    panel('bot', 6.42, 6.80, .05, .33); panel('bot', 8.95, 9.4, .06, .29); panel('bot', 9.6, 10.2, .10, .29); panel('bot', 10.4, 11.0, .10, .29); panel('bot', 11.2, 11.8, .10, .29)
    line('bot', J.MAIN_DOOR[:3], 'seal', .05); line('bot', J.NOSE_DOOR, 'seal', .05, 255, True)
    x0, x1, zh = J.MAIN
    line('bot', [(x0, .27), (x0, .74)], 'seal', .05); line('bot', [(x1, .06), (x1, .74)], 'seal', .05); line('side', [(x0, -1.05), (x0, zh), (x1, zh), (x1, -1.05)], 'seal', .05)
    # wing, tail
    wing_lines(J.wing_le, J.wing_te, J.hle, J.hte, 1.62, 4.6, 3.62, (2.2, 2.95, 3.64, 4.2))
    seam('top', [(6.55, 1.44), (9.4, 1.44)]); rivets('top', [(6.6, 1.44), (9.4, 1.44)]); seam('bot', [(6.55, 1.44), (9.4, 1.44)]); rivets('bot', [(6.6, 1.44), (9.4, 1.44)])
    for m in ('top', 'bot'):
        panel(m, 8.0, 8.5, 1.72, 2.05, .06); panel(m, 8.65, 9.05, 2.35, 2.7, .05); panel(m, 9.0, 9.35, 3.72, 4.0, .05)
        seam(m, [(11.65, 1.30), (13.85, 1.30)], 150); seam(m, [(12.75, 1.15), (13.35, 2.78)], 120); rivets(m, [(12.75, 1.15), (13.35, 2.78)]); rivets(m, [(12.0, 1.30), (13.8, 1.30)])
        poly(m, 'metal', [(13.30, 1.09), (14.0, 1.09), (14.0, 1.32), (13.30, 1.32)], 80)
        line(m, [(12.58, .68), (12.58, 1.08)], 'seal', .05)
        rivets(m, [(12.70, .88), (13.45, .88)])
        poly(m, 'metal', [(12.75, .60), (13.6, .60), (13.6, .76), (12.75, .76)], 110)
    for m in ('top', 'side', 'bot'):                                    # bare metal in front of the nozzle
        poly(m, 'metal', [(12.72, 0), (13.2, 0), (13.2, .66), (12.72, .66)] if m != 'side' else [(12.72, -.9), (13.2, -.9), (13.2, .5), (12.72, .5)], 170)
    fh = J.FIN_HINGE
    for t in (.28, .55):
        q = [(J.fin_le(z) + (fh(z) - J.fin_le(z)) * t, z) for z in ls(1.05, 2.9, 5)]
        seam('fin', q, 130); rivets('fin', q)
    for z in (.99, 1.55, 2.15, 2.5, 2.92):
        seam('fin', [(J.fin_le(z) + .06, z), (fh(z) - .02, z)], 150); rivets('fin', [(J.fin_le(z) + .1, z), (fh(z) - .05, z)])
    poly('fin', 'radome', [(J.fin_le(2.94), 2.94), (14.3, 2.94), (14.3, 3.3), (J.fin_le(3.3), 3.3)])
    line('fin', [(fh(z), z) for z in ls(.99, 2.92, 5)], 'seal', .05, 150)
    panel('fin', 10.9, 11.5, .62, .88, .04); panel('fin', 11.7, 12.3, .62, .88, .04); grille('fin', 10.0, 10.4, .62, .73); seam('fin', [(12.62, .50), (12.62, .95)]); rivets('fin', [(9.3, .56), (12.5, .56)])
    for z in ls(1.2, 2.75, 5):
        rivets('fin', [(fh(z) + .04, z), (J.fin_te(z) - .04, z)])


foot_line = lambda x: float(J.UPPER(x)[0][1])                           # where the F-16's canopy meets its body


def f15_lines():
    for m, a, b in (('top', 0, .9), ('bot', 0, .9), ('side', -1.2, 1.3)):
        poly(m, 'radome', [(-1, a), (1.72, a), (1.72, b), (-1, b)])
    ring_seam(1.72, .62, -.24, .34, .34)
    ring_seam(2.92, .90, -.30, .40, .40)
    for x, lo, hi in ((3.75, -.32, .92), (4.55, -.34, .98), (5.30, -.36, 1.06)):
        seam('side', [(x, lo), (x, hi)]); rivets('side', [(x, lo + .03), (x, hi - .04)])
    seam('side', [(1.72, .27), (3.4, .36), (5.42, .38)]); rivets('side', [(1.8, .27), (3.4, .36), (5.4, .38)])
    seam('side', [(3.3, .88), (4.4, .95), (5.4, 1.05), (6.6, 1.17), (7.4, 1.22)], 200); rivets('side', [(3.35, .85), (4.4, .92), (5.4, 1.02), (6.6, 1.13)])       # sill under the canopy
    panel('side', 1.95, 2.80, -.16, .10); panel('side', 1.95, 2.80, .36, .60); panel('side', 3.05, 3.65, -.24, .22); panel('side', 3.88, 4.45, -.24, .24); panel('side', 4.66, 5.20, -.26, .24); panel('side', 4.66, 5.20, .46, .68, .04); panel('side', 5.75, 6.55, .84, 1.04, .04)
    # intake sides: joint of the movable lip, bleed louvres
    seam('side', [(6.98, -.02), (6.62, .70)], 255); line('side', [(5.60, .68), (6.62, .70)], 'groove', .012)
    for k in range(6):
        line('side', [(7.12 + k * .075, .02), (7.17 + k * .075, .20)], 'dark', .032, 190)
    seam('top', [(6.62, .69), (6.62, 1.49)], 255); rivets('top', [(6.68, .72), (6.68, 1.46)]); seam('top', [(7.45, .70), (7.45, 1.48)]); grille('top', 7.02, 7.36, .86, 1.32)
    # upper surface: long joints either side of the airbrake, cross joints, access panels
    for x in (8.2, 8.9, 12.25, 13.2, 14.1, 15.0, 15.8):
        w = min(J.edge(x) - .05, 1.72 if x < 9.4 else 2.03 if x < 15 else 1.60); a = .60 if x < 8.5 else .45 if x < 9 else 0
        seam('top', [(x, a), (x, w)]); rivets('top', [(x, a + .04), (x, w)])
    for y, a, b in ((.62, 8.2, 16.8), (1.04, 8.2, 16.8), (1.46, 8.2, 15.4)):
        seam('top', [(a, y), (b, y)]); rivets('top', [(a, y), (b, y)])
    q = [(9.02, 0), (9.02, .30), (9.22, .50), (11.85, .50), (12.05, .36), (12.05, 0)]                    # airbrake
    seam('top', q, 255); line('top', q, 'seal', .05); rivets('top', [(9.3, .44), (11.8, .44)])
    for x in (9.9, 10.6, 11.3):
        rivets('top', [(x, 0), (x, .46)])
    for x0, x1, y0, y1 in ((8.35, 8.78, .70, .96), (9.2, 9.9, 1.12, 1.38), (10.2, 10.9, .70, .96), (11.2, 11.9, 1.12, 1.38), (12.42, 13.02, .70, .96), (13.38, 13.92, 1.12, 1.38), (14.28, 14.82, .70, .96), (10.4, 11.0, 1.58, 1.90), (12.5, 13.05, 1.58, 1.90), (12.45, 13.0, .14, .46), (13.4, 13.95, .14, .46)):
        panel('top', x0, x1, y0, y1)
    panel('top', 8.0, 8.54, 1.18, 1.42); grille('top', 14.28, 14.78, 1.14, 1.38)
    # belly and trunks
    for x in (7.85, 8.75, 9.85, 12.25, 13.15, 14.05, 14.95, 15.8):
        seam('bot', [(x, 0), (x, 1.36)]); rivets('bot', [(x, .04), (x, 1.32)]); seam('side', [(x, -.60), (x, min(.20, -.04 if x > 12 else .0))]); rivets('side', [(x, -.56), (x, -.10)])
    for y in (.30, .90):
        seam('bot', [(7.85, y), (9.85, y)]); seam('bot', [(12.25, y), (16.7, y)]); rivets('bot', [(12.25, y), (16.7, y)]); rivets('bot', [(7.85, y), (9.85, y)])
    seam('side', [(7.9, -.26), (9.9, -.26)]); seam('side', [(12.2, -.36), (16.6, -.36)]); rivets('side', [(12.2, -.36), (16.6, -.36)])
    for x0, x1 in ((8.0, 8.6), (8.9, 9.7), (12.4, 13.0), (13.3, 13.9), (14.2, 14.8)):
        panel('bot', x0, x1, 1.0, 1.26)
    panel('bot', 8.9, 9.7, .36, .80); panel('bot', 10.2, 11.0, .05, .24); panel('bot', 12.4, 13.0, .36, .80); panel('bot', 13.3, 13.9, .36, .80)
    panel('side', 8.0, 8.6, -.50, -.10); panel('side', 8.95, 9.65, -.52, -.12); panel('side', 12.4, 13.0, -.58, -.18); panel('side', 13.3, 13.9, -.56, -.20); grille('side', 14.25, 14.8, -.52, -.30)
    line('bot', J.NOSE_DOOR, 'seal', .05, 255, True); line('bot', [(J.NOSE_SPLIT, 0), (J.NOSE_SPLIT, J.NY)], 'seal', .05)
    for q in (J.MAIN_FRONT, J.MAIN_AFT):
        line('bot', q, 'seal', .055, 255, True)
    for x in (2.3, 3.4):
        seam('bot', [(x, 0), (x, .30)]); rivets('bot', [(x, 0), (x, .28)])
    # bare titanium round the engines
    for m in ('top', 'bot'):
        poly(m, 'metal', [(15.0, 0), (17.3, 0), (17.3, 1.30), (16.8, 1.33), (15.0, 1.42)])
        for x in ls(15.35, 16.95, 5):
            seam(m, [(x, 0), (x, 1.32)], 120); rivets(m, [(x, 0), (x, 1.32)])
        line(m, [(15.0, 0), (15.0, 1.42)], 'seal', .05)
    poly('side', 'metal', [(15.0, -1.0), (16.79, -1.0), (16.79, -.17), (15.0, -.17)])
    seam('side', [(15.0, -.14), (15.0, .38)]); seam('side', [(17.6, -.14), (17.6, .30)]); rivets('side', [(15.1, .02), (18.4, .02)])
    # wing
    for m in ('top', 'bot'):
        F = lambda t, y: (J.wing_le(y) + (J.hte(y) - J.wing_le(y)) * t, y)
        for t in (.12, .36, .58, .82):
            q = [F(t, y) for y in ls(2.15, 6.0 if t < .2 else 5.6, 9)]
            seam(m, q, 130); rivets(m, q[::2])
        for y in (2.55, 3.25, 3.88, 4.55, 5.62, 6.12):
            seam(m, [F(.12, y), F(.98, y)], 110); rivets(m, [F(.14, y), F(.96, y)])
        rivets(m, [F(.98, y) for y in ls(2.15, 5.55, 6)], .05)
        line(m, [(J.hte(y), y) for y in ls(J.FLAP0, J.FLAP, 5)], 'seal', .05, 170); line(m, [(J.hte(y), y) for y in ls(J.AIL0, J.AIL1, 5)], 'seal', .05, 170)
        poly(m, 'band', [(J.wing_le(y) - .02, y) for y in ls(2.05, 6.1, 6)] + [(J.wing_le(y) + .06, y) for y in ls(6.1, 2.05, 6)], 160)
        seam(m, [(9.5, 2.06), (14.9, 2.06)]); rivets(m, [(9.6, 2.10), (13.5, 2.10)])
        for x, y in ((11.1, 2.8), (11.9, 2.9), (12.5, 3.55), (13.2, 5.0)):
            panel(m, x - .2, x + .2, y - .13, y + .13)
        # tailplane
        S = lambda t, y: (J.stab_le(y) + (J.stab_te(y) - J.stab_le(y)) * t, y)
        for t in (.14, .45, .74):
            q = [S(t, y) for y in ls(2.05, 4.2, 5)]
            seam(m, q, 130); rivets(m, q)
        for y in (2.35, J.SNAG, 3.50):
            seam(m, [S(.04, y), S(.96, y)], 130); rivets(m, [S(.06, y), S(.94, y)])
    fh = J.FIN_HINGE
    for t in (.10, .38, .68):
        q = [(J.fin_le(z) + (fh(z) - J.fin_le(z)) * t, z) for z in ls(.45, 3.2, 6)]
        seam('fin', q, 130); rivets('fin', q)
    for z in (.58, 1.10, 1.80, 2.32, 2.86):
        b = (fh(z) - .02) if z < 1.78 else J.fin_te(z) - .02
        seam('fin', [(J.fin_le(z) + .06, z), (b, z)], 150); rivets('fin', [(J.fin_le(z) + .1, z), (b - .03, z)])
    line('fin', [(fh(z), z) for z in ls(J.RUD0, J.RUD1, 5)], 'seal', .05, 170)
    poly('fin', 'band', [(J.fin_le(z) - .02, z) for z in ls(.3, 3.4, 4)] + [(J.fin_le(z) + .05, z) for z in ls(3.4, .3, 4)], 150)
    panel('fin', 16.0, 16.6, .70, .96, .05); grille('fin', 15.75, 16.05, .64, .80)
    for z in ls(.75, 1.65, 4):
        rivets('fin', [(fh(z) + .04, z), (J.fin_te(z) - .04, z)])


def su35_lines():
    for m, a, b in (('top', 0, 1.2), ('bot', 0, 1.2), ('side', -1.2, 1.6)):
        poly(m, 'radome', [(-1, a), (2.28, a), (2.28, b), (-1, b)])
    ring_seam(2.28, .57, -.12, .82, .82)
    ring_seam(2.92, .63, -.06, .98, .98)
    # sides of the nose and of the wing root extension
    for x, lo, hi in ((3.42, .02, 1.24), (4.12, .06, 1.28), (4.86, .50, 1.38), (5.55, .50, 1.47), (6.20, .50, 1.54), (6.85, .50, 1.58)):
        seam('side', [(x, lo), (x, hi)]); rivets('side', [(x, lo + .03), (x, hi - .04)])
    seam('side', [(2.28, .46), (3.0, .56), (3.9, .54), (4.4, .52)]); rivets('side', [(2.35, .47), (3.0, .57), (4.3, .52)])
    seam('side', [(3.5, 1.16), (4.5, 1.27), (5.5, 1.40), (6.6, 1.52)], 200); rivets('side', [(3.6, 1.14), (4.5, 1.25), (5.5, 1.38), (6.6, 1.50)])      # sill under the canopy
    seam('side', [(4.12, .86), (5.4, .90), (6.8, .98)]); rivets('side', [(4.2, .86), (5.4, .90), (6.7, .97)])
    for q in ((2.42, 2.80, .14, .40), (2.42, 2.80, .60, .82), (3.02, 3.36, .16, .46), (3.54, 4.02, .16, .44), (4.24, 4.76, .92, 1.16), (4.98, 5.44, .98, 1.26), (5.68, 6.10, .60, .84), (6.34, 6.74, .62, .90), (6.36, 6.70, 1.10, 1.32)):
        panel('side', *q)
    grille('side', 5.72, 6.08, 1.04, 1.18)
    for z in ls(.10, .40, 4):
        line('side', [(4.30, z), (4.78, z + .02)], 'groove', .008)
    # upper surface: cross joints, long joints, access panels
    for x in (7.5, 8.2, 9.0, 9.8, 10.55, 11.4, 12.3, 13.2, 14.1, 15.0, 15.8, 16.6, 17.4):
        w = min(J.edge(x) - .04, 2.16 if x < 14.6 else 2.03)
        seam('top', [(x, 0), (x, w)]); rivets('top', [(x, .04), (x, w)])
    for y, a, b in ((.36, 7.3, 17.9), (.82, 7.6, 17.9), (1.32, 8.6, 17.9), (1.80, 10.1, 17.4)):
        seam('top', [(a, y), (b, y)]); rivets('top', [(a, y), (b, y)])
    for q in ((7.6, 8.1, .46, .72), (8.35, 8.85, .94, 1.20), (9.15, 9.65, .46, .72), (9.15, 9.65, 1.40, 1.62), (9.95, 10.4, .94, 1.20), (10.75, 11.25, .46, .72), (10.75, 11.25, 1.42, 1.70), (11.6, 12.1, .94, 1.22), (12.5, 13.0, .46, .72), (12.5, 13.0, 1.90, 2.10), (12.5, 13.0, 1.42, 1.70), (13.4, 13.9, .94, 1.22),
              (14.3, 14.8, 1.42, 1.70), (15.2, 15.65, .94, 1.22), (16.0, 16.45, 1.42, 1.70), (16.8, 17.25, .94, 1.22)):
        panel('top', *q)
    grille('top', 11.6, 12.0, 1.46, 1.68); grille('top', 14.3, 14.75, .48, .70); grille('top', 13.45, 13.85, 1.90, 2.08)
    # underside: body, tunnel and trunks
    for x in (2.92, 3.42, 4.12, 4.86):
        seam('bot', [(x, 0), (x, .40)]); rivets('bot', [(x, 0), (x, .38)])
    for x in (9.1, 9.7, 10.5, 11.0, 12.2, 13.1, 14.0, 14.9, 15.8, 16.7, 17.5):
        w = J.edge(x) - .06 if x < 10.4 else 1.44; a = 0 if x > 10.4 else .10
        seam('bot', [(x, a), (x, w)]); rivets('bot', [(x, a + .04), (x, w)])
        if x > 10.6:
            z = float(J.UNDER(x)[11][1]); seam('side', [(x, -.62), (x, z - .02)]); rivets('side', [(x, -.60), (x, z - .04)])
    for y, a, b in ((.56, 5.2, 8.6), (.90, 5.9, 8.6), (.30, 9.1, 17.9), (.95, 12.05, 18.0), (1.40, 12.05, 18.0)):
        seam('bot', [(a, y), (b, y)]); rivets('bot', [(a, y), (b, y)])
    for x in (6.2, 6.9, 7.6, 8.3):
        seam('bot', [(x, .40), (x, J.edge(x) - .05)]); rivets('bot', [(x, .44), (x, J.edge(x) - .08)])
    for q in ((6.3, 6.75, .62, .84), (7.0, 7.45, .96, 1.12), (7.0, 7.45, .62, .84), (7.7, 8.15, .96, 1.24), (12.4, 12.95, 1.02, 1.32), (13.3, 13.85, 1.02, 1.32), (14.2, 14.75, 1.02, 1.32), (15.1, 15.65, 1.02, 1.32), (16.0, 16.5, 1.02, 1.32), (12.4, 12.95, .06, .24), (14.2, 14.75, .06, .24)):
        panel('bot', *q)
    seam('side', [(10.35, -.34), (11.9, -.34)]); rivets('side', [(10.4, -.34), (11.8, -.34)]); seam('side', [(12.2, -.48), (18.0, -.42)]); rivets('side', [(12.2, -.48), (18.0, -.42)])
    for q in ((9.75, 10.35, -.14, .16), (12.35, 12.95, -.44, -.20), (14.25, 14.8, -.42, -.18), (15.05, 15.65, -.40, -.18), (15.95, 16.5, -.38, -.20)):
        panel('side', *q)
    grille('side', 13.3, 13.8, -.42, -.20)
    line('bot', J.NOSE_DOOR, 'seal', .05, 255, True); line('bot', J.NOSE_SLOT, 'seal', .03, 255, True)
    line('bot', J.LOUVRES, 'seal', .04, 255, True)
    a, b, c = J.MX; lo, mid, hi = J.MZ
    y = lambda x, z: J.at_z(J.UNDER, x, z, 1.35, 2.25)
    line('bot', [(x, y(x, hi)) for x in ls(a, c, 12)], 'seal', .05); line('side', [(a, lo), (b, lo), (b, mid), (c, mid)], 'seal', .05)
    for x in (a, b, c):
        line('bot', [(x, y(x, lo if x < c else mid)), (x, y(x, hi))], 'seal', .05); line('side', [(x, lo if x < c else mid), (x, 0)], 'seal', .05)
    # bare metal round the engines
    for m in ('top', 'bot'):
        poly(m, 'metal', [(17.15, .60), (17.75, .55), (18.8, .55), (18.8, 1.84), (17.6, 1.84), (17.15, 1.70)])
        for x in (17.5, 17.95, 18.35):
            seam(m, [(x, .58), (x, 1.84)], 120); rivets(m, [(x, .58), (x, 1.84)])
        for y in (.90, 1.21, 1.52):
            seam(m, [(17.2, y), (18.35, y)], 100); rivets(m, [(17.2, y), (18.35, y)], .075)
    poly('side', 'metal', [(17.15, -.75), (18.8, -.75), (18.8, -.178), (17.15, -.178)])
    for x in (18.6, 19.4, 20.2, 20.9, 21.35):                           # the sting, whose tip is not metal
        for m in ('top', 'bot'):
            seam(m, [(x, 0), (x, .30)]); rivets(m, [(x, 0), (x, .28)])
    for m in ('top', 'bot'):
        poly(m, 'radome', [(21.35, 0), (22, 0), (22, .4), (21.35, .4)])
    panel('top', 18.75, 19.25, .06, .22, .03); panel('top', 20.35, 20.8, .05, .19, .03)
    # wings and tailplanes
    wing_lines(J.wing_le, J.wing_te, J.hle, J.hte, 2.36, 6.9, 5.3, (3.05, 3.75, 4.45, 5.35, 6.0, 6.6), (.2, .45, .72))
    for m in ('top', 'bot'):
        seam(m, [(10.7, 2.30), (14.7, 2.30)]); rivets(m, [(11.2, 2.30), (14.7, 2.30)])
        for x, y in ((12.6, 2.75), (13.6, 3.4), (14.2, 4.1), (14.6, 4.9), (15.3, 5.7), (15.6, 6.3)):
            panel(m, x - .22, x + .22, y - .13, y + .13)
        T = lambda t, y: (J.stab_le(y) + (J.stab_te(y) - J.stab_le(y)) * t, y)
        for t in (.12, .38, .68):
            q = [T(t, y) for y in ls(2.36, 4.55, 6)]
            seam(m, q, 130); rivets(m, q)
        for y in (2.75, 3.35, 3.95):
            seam(m, [T(.05, y), T(.96, y)], 130); rivets(m, [T(.08, y), T(.94, y)])
    # fins
    fh = J.FIN_HINGE
    for t in (.12, .4, .7):
        q = [(J.fin_le(z) + (fh(z) - J.fin_le(z)) * t, z) for z in ls(.62, 2.78, 6)]
        seam('fin', q, 130); rivets('fin', q)
    for z in (.62, 1.05, 1.5, 1.95, 2.4, 2.82):
        seam('fin', [(J.fin_le(z) + .06, z), (fh(z) - .02 if z < 2.8 else J.fin_te(z), z)], 150); rivets('fin', [(J.fin_le(z) + .1, z), (fh(z) - .05, z)])
    poly('fin', 'radome', [(J.fin_le(3.34) - .05, 3.40), (18.6, 3.17), (18.6, 4.1), (17.2, 4.1)])       # light tip over the aerials
    poly('fin', 'radome', [(J.fin_le(.62) - .1, .62), (J.fin_le(1.5) - .1, 1.5), (J.fin_le(1.5) + .16, 1.5), (J.fin_le(.62) + .16, .62)])
    line('fin', [(fh(z), z) for z in ls(J.RUD0, J.RUD1, 5)], 'seal', .05, 150)
    panel('fin', 15.75, 16.3, .74, 1.0, .05); panel('fin', 16.5, 16.95, .72, .98, .05)
    for z in ls(.7, 2.6, 6):
        rivets('fin', [(fh(z) + .04, z), (J.fin_te(z) - .04, z)])


def tape(mode, pts, w=.085, close=False, v=215):
    """Sealed joint of a stealth jet: a wide, lighter strip with only a hairline in it."""
    line(mode, pts, 'seal', w, v, close)
    line(mode, pts, 'groove', .006, 150, close)


def saw(mode, a, b, tooth=.16, deep=.07, w=.07):
    """Sealed joint with a sawtooth edge, running from a to b."""
    a, b = np.array(a, float), np.array(b, float); L = math.dist(a, b); n = max(1, round(L / tooth)); side = np.array([-(b - a)[1], (b - a)[0]]) / L * deep / 2
    tape(mode, [tuple(a + (b - a) * k / (2 * n) + side * (1 if k % 2 else -1)) for k in range(2 * n + 1)], w)


def hatch(mode, x0, x1, y0, y1, t=.10):
    """Access panel with pointed ends."""
    m = (y0 + y1) / 2
    tape(mode, [(x0 + t, y0), (x1 - t, y0), (x1, m), (x1 - t, y1), (x0 + t, y1), (x0, m)], .05, True, 190)


def f35b_lines():
    for m, a, b in (('top', 0, .9), ('bot', 0, .9), ('side', -1.2, 1.3)):
        poly(m, 'radome', [(-1, a), (1.46, a), (1.46, b), (-1, b)])
    for m, a, b in (('top', 0, .6), ('bot', 0, .6), ('side', -.75, .6)):
        saw(m, (1.48, a), (1.48, b), .12, .06)
    for m, b in (('bot', .8),):
        saw(m, (4.24, 0), (4.24, b), .2, .08)
    saw('side', (4.24, -.70), (4.24, .95), .2, .08); saw('side', (2.32, -.66), (2.32, .50), .2, .08)
    for m, b in (('top', 1.75), ('bot', 1.4)):
        saw(m, (6.05, .8 if m == 'bot' else 0), (6.05, b), .2, .08)
    saw('side', (6.05, -.95), (6.05, .45), .2, .08)
    # nose and cockpit sides
    hatch('side', 1.60, 2.2, -.34, -.14); hatch('side', 2.50, 3.25, -.42, -.14); hatch('side', 3.40, 4.1, -.44, -.14); hatch('side', 2.45, 3.1, -.02, .14)
    tape('side', [(1.52, .10), (2.4, .17), (4.2, .34)], .05)
    # upper body: spine joints either side of the lift fan and engine, then cross joints
    tape('top', [(6.1, .97), (8.2, .87), (11.6, .82), (13.2, .78)]); tape('top', [(6.1, 1.42), (7.2, 1.46), (11.5, 1.46), (13.2, 1.44)], .07)
    for x in (8.30, 9.40, 10.55, 11.5, 12.35):
        saw('top', (x, 0), (x, 1.44), .24, .09)
    saw('top', (7.05, .97), (7.05, 1.70), .24, .09)
    tape('top', J.FAN_TOP, .07, True, 240); tape('top', J.AUX, .07, True, 240); tape('top', [(6.62, 0), (8.02, 0)], .05)
    hatch('top', 8.5, 9.2, .10, .42); hatch('top', 9.6, 10.35, .10, .42); hatch('top', 8.6, 9.25, 1.52, 1.9); hatch('top', 10.75, 11.35, .12, .44); hatch('top', 7.3, 8.1, 1.0, 1.36); hatch('top', 9.6, 10.3, 1.62, 2.0)
    grille('top', 6.25, 6.55, .60, .76); hatch('top', 11.65, 12.2, .30, .62)
    # belly: long weapons bay doors, fan doors, gear doors
    tape('bot', [(6.15, 0), (10.9, 0)], .05); tape('bot', J.BAY_INNER, .07, True, 240); tape('bot', J.BAY_OUTER, .07, True, 240)
    tape('bot', [(6.87, .40), (6.87, .20), (8.32, .33), (8.32, .47)], .05)
    tape('bot', J.FAN_LOW, .07, True, 240); tape('bot', J.NOSE_DOOR, .07, True, 240); tape('bot', J.NOSE_AFT, .07, True, 240); tape('bot', J.SWIVEL_DOOR, .07, True, 240)
    tape('bot', J.MAIN_FRONT, .07, True, 240); tape('bot', J.MAIN_REAR, .07, True, 240)
    saw('bot', (11.0, 0), (11.0, 1.45), .24, .09); saw('bot', (12.3, .7), (12.3, 1.7), .24, .09)
    hatch('bot', 5.3, 5.8, .80, 1.10); hatch('bot', 10.75, 11.35, .85, 1.25)
    # sides of the intake trunks
    saw('side', (10.2, -.95), (10.2, .2), .2, .08)
    hatch('side', 5.0, 5.8, -.40, -.16); hatch('side', 6.3, 7.0, -.42, -.18); hatch('side', 8.0, 9.3, -.16, .02); hatch('side', 10.5, 11.4, -.45, -.18); hatch('side', 11.7, 12.4, -.30, -.06)
    # wing and tail
    for m in ('top', 'bot'):
        for t in (.34, .68):
            tape(m, [(J.hle(y) + (J.hte(y) - J.hle(y)) * t, y) for y in ls(2.45, 5.1, 9)], .05, False, 150)
        for y in (2.62, 3.45, 4.35):
            saw(m, (J.hle(y) + .05, y), (J.hte(y) - .05, y), .3, .06, .045)
        line(m, [(J.hle(y), y) for y in ls(2.48, 5.2, 9)], 'seal', .07, 230); line(m, [(J.hte(y), y) for y in ls(1.82, 4.70, 9)], 'seal', .07, 230)
        for e, y0, y1, d in ((J.wing_le, 2.05, 5.36, 1), (J.wing_te, 1.8, 5.36, -1), (J.stab_le, 1.74, 3.35, 1), (J.stab_te, .99, 3.35, -1)):
            poly(m, 'band', [(e(y) - .03 * d, y) for y in ls(y0, y1, 9)] + [(e(y) + .09 * d, y) for y in ls(y1, y0, 9)], 200)
            line(m, [(e(y) + .11 * d, y) for y in ls(y0, y1, 9)], 'groove', .006, 120)
        for x, y in ((9.1, 2.95), (9.9, 3.3), (10.0, 3.9), (10.2, 4.8)):
            if m == 'top' or math.dist((x, y), J.ROLL_POST) > .7:
                hatch(m, x - .2, x + .2, y - .09, y + .09, .07)
        tape(m, [(J.stab_le(y) * .6 + J.stab_te(y) * .4, y) for y in (1.9, 3.2)], .05, False, 150); seam(m, [(J.stab_le(1.76) + .1, 1.76), (J.stab_te(1.76) - .1, 1.76)], 140)
    rx, ry = J.ROLL_POST
    tape('bot', [(rx - .19, ry - .19), (rx + .19, ry - .19), (rx + .19, ry + .19), (rx - .19, ry + .19)], .05, True, 240)
    fh = J.FIN_HINGE
    line('fin', [(fh(z), z) for z in ls(.62, 2.4, 5)], 'seal', .07, 230)
    poly('fin', 'band', [(J.fin_le(z) - .03, z) for z in ls(.3, 2.6, 6)] + [(J.fin_le(z) + .10, z) for z in ls(2.6, .3, 6)], 200)
    poly('fin', 'band', [(J.fin_te(z) + .03, z) for z in ls(.3, 2.6, 6)] + [(J.fin_te(z) - .08, z) for z in ls(2.6, .3, 6)], 200)
    for z in (.62, 1.25, 1.85, 2.40):
        saw('fin', (J.fin_le(z) + .12, z), (fh(z) - .04, z), .24, .06, .05)
    tape('fin', [((J.fin_le(z) + fh(z)) / 2, z) for z in ls(.5, 2.4, 5)], .05, False, 150)
    hatch('fin', 12.05, 12.65, .74, .94, .07)


def yf23_lines():
    for m, a, b in (('top', 0, .9), ('bot', 0, .9), ('side', -1.2, 1.3)):
        poly(m, 'radome', [(-1, a), (1.98, a), (1.98, b), (-1, b)])
    for m in ('top', 'bot'):
        saw(m, (2.0, 0), (2.0, .66), .16, .07)
    # upper body: cross joints, then long ones either side of the engines
    for x in (6.45, 7.75, 9.0, 10.75, 12.5, 14.1, 15.35):
        saw('top', (x, 0), (x, min(J.edge(x) - .03, 2.42)), .28, .10)
    saw('side', (6.45, .1), (6.45, 1.0), .24, .09)
    tape('top', [(7.0, .92), (9.5, .62), (12.0, .33), (16.0, .30)], .06); tape('top', [(8.35, 1.42), (12.0, 1.38), (15.9, 1.36)], .06); tape('top', [(8.6, 2.10), (12.0, 2.12), (15.2, 2.06)], .06)
    tape('top', J.AUX_IN, .06, True, 240); tape('top', J.AUX_OUT, .06, True, 240)
    for x0, x1, y0, y1 in ((11.0, 11.8, .62, .98), (12.9, 13.7, .62, .98), (14.4, 15.1, .62, .98), (11.2, 12.0, 1.62, 1.94), (13.0, 13.7, 1.62, 1.94), (8.0, 8.7, .22, .50), (9.4, 10.2, .10, .36)):
        hatch('top', x0, x1, y0, y1)
    grille('top', 9.55, 10.05, .74, .92); grille('top', 14.45, 15.0, 1.60, 1.80)
    # bare metal and scorched tiles round the engine flaps
    for y0, y1 in ((.30, .40), (1.24, 1.36)):
        poly('top', 'metal', [(16.0, y0), (17.6, y0), (17.6, y1), (16.0, y1)], 110)
    poly('top', 'dark', [(16.0, .24), (19.4, .20), (19.4, 1.30), (16.0, 1.38)], 60)
    saw('top', (16.02, .30), (16.02, 1.36), .26, .10)
    tape('top', [(16.3, 1.62), (19.7, 1.55)], .05); hatch('top', 17.0, 17.8, 1.62, 1.90)
    # sides of the nose and cockpit
    hatch('side', 4.4, 5.2, .22, .42); hatch('side', 5.4, 6.2, .12, .30); tape('side', [(2.4, .28), (3.6, .40), (4.6, .52), (5.9, .72), (7.0, .74)], .05)
    # belly: doors of the wheels and weapons, joints of the engine trunks
    for q in (J.NOSE_DOOR, J.FRONT_BAY, J.REAR_BAY):
        tape('bot', [p for p in q if p[1] >= 0], .07, False, 240)
    tape('bot', J.MAIN_DOOR, .07, True, 240); tape('bot', J.VENT, .05, True, 240); tape('bot', [(2.35, 0), (11.2, 0)], .04)
    for x in (9.55, 10.6, 14.45, 15.6, 17.3):
        saw('bot', (x, .74 if x < 11.4 else 0), (x, min(J.edge(x) - .05, 2.3)), .28, .10)
    tape('bot', [(8.95, .92), (12.0, .98), (15.9, 1.02), (18.9, 1.05)], .06); tape('bot', [(14.2, .42), (18.9, .42)], .05)
    for x0, x1, y0, y1 in ((9.8, 10.4, 1.45, 1.85), (12.0, 12.8, .30, .62), (13.2, 14.0, .30, .62), (14.7, 15.4, 1.25, 1.65), (16.0, 16.8, .56, .90), (16.0, 16.8, 1.25, 1.62)):
        hatch('bot', x0, x1, y0, y1)
    grille('bot', 9.05, 9.35, 1.50, 1.90); hatch('bot', 2.6, 3.4, .36, .54, .08); hatch('bot', 5.0, 5.8, .68, .82, .06)
    # wing
    for m in ('top', 'bot'):
        F = lambda t, y: (J.wing_le(y) + (J.wing_te(y) - J.wing_le(y)) * t, y)
        for t in (.30, .52, .72):
            tape(m, [F(t, y) for y in ls(2.6, 6.2, 7)], .045, False, 150)
        for y in (2.62, 3.5, 4.4, 5.3):
            saw(m, (J.hle(y) + .05, y), (J.hte(y) - .05, y), .32, .06, .045)
        line(m, [(J.hle(y), y) for y in ls(J.Y1, J.YE, 9)], 'seal', .07, 230); line(m, [(J.hte(y), y) for y in ls(J.Y0, J.YA, 9)], 'seal', .07, 230)
        for y in (J.Y0, J.YM, J.YA):
            line(m, [(J.hte(y), y), (J.wing_te(y), y)], 'seal', .06, 230)
        for e, d in ((J.wing_le, 1), (J.wing_te, -1)):
            poly(m, 'band', [(e(y) - .03 * d, y) for y in ls(1.8, 6.66, 9)] + [(e(y) + .10 * d, y) for y in ls(6.66, 1.8, 9)], 200)
            line(m, [(e(y) + .12 * d, y) for y in ls(1.9, 6.6, 9)], 'groove', .006, 120)
        poly(m, 'band', [(11.4, 6.57), (12.7, 6.57), (12.7, 6.7), (11.4, 6.7)], 200)
        for x, y in ((11.0, 3.1), (12.4, 3.0), (11.9, 3.95), (12.0, 4.85)):
            hatch(m, x - .24, x + .24, y - .10, y + .10, .08)
    # tailplanes
    Z = lambda a: J.T_ROOT(18) + (J.T_TOP - J.T_ROOT(18)) * a
    F = lambda t, a: (J.t_le(a) + (J.t_te(a) - J.t_le(a)) * t, Z(a))
    for e, d in ((J.t_le, 1), (J.t_te, -1)):
        poly('fin', 'band', [(e(a) - .03 * d, Z(a)) for a in ls(-.05, 1.02, 12)] + [(e(a) + .10 * d, Z(a)) for a in ls(1.02, -.05, 12)], 200)
        line('fin', [(e(a) + .12 * d, Z(a)) for a in ls(0, 1, 12)], 'groove', .006, 120)
    for t in (.28, .62):
        tape('fin', [F(t, a) for a in ls(.03, .95, 6)], .05, False, 150)
    for a in (.24, .52, .78):
        saw('fin', F(.06, a), F(.94, a), .28, .06, .05)
    tape('fin', [F(0, .03), F(.5, .03), F(1, .03)], .06, False, 230)


def fa18f_lines():
    for m, a, b in (('top', 0, .9), ('bot', 0, .9), ('side', -1.2, 1.3)):
        poly(m, 'radome', [(-1, a), (1.32, a), (1.32, b), (-1, b)])
    ring_seam(1.32, .44, -.36, .36, .36)
    ring_seam(2.30, .52, -.36, .52, .52)
    # nose and cockpit sides
    for x in (3.10, 4.55, 5.55, 6.60, 7.60):
        seam('side', [(x, -.36), (x, .48 if x < 4.5 else .38)]); rivets('side', [(x, -.33), (x, .44 if x < 4.5 else .34)])
    seam('side', [(1.32, .10), (3.1, .16), (4.55, .12), (8.4, .10)]); rivets('side', [(1.35, .10), (3.1, .16), (4.55, .12), (8.4, .10)])
    for x0, x1, z0, z1 in ((1.45, 2.15, -.22, .02), (1.45, 2.15, .18, .38), (2.42, 2.98, -.26, .02), (2.42, 2.98, .24, .48), (3.24, 4.10, -.28, .04), (4.68, 5.42, -.20, .04), (5.70, 6.46, -.22, .02), (6.74, 7.46, -.22, .02), (5.70, 6.46, .16, .34), (6.74, 7.46, .16, .32)):
        panel('side', x0, x1, z0, z1)
    line('side', [(3.55, .30), (3.55, .62), (3.85, .62), (3.85, .30)], 'groove', .012, 255, True)          # ladder and steps
    seam('side', [(4.6, .76), (6.2, .86), (8.0, 1.02), (9.6, .92)]); rivets('side', [(4.6, .72), (6.2, .82), (8.0, .98)])
    for x in (8.05, 9.0, 10.0):
        seam('side', [(x, .70), (x, 1.1)]); rivets('side', [(x, .72), (x, 1.08)])
    # gun: louvred bay on top of the nose
    panel('top', 1.95, 2.75, .02, .26); poly('top', 'dark', [(1.62, 0), (2.10, 0), (2.02, .07), (1.62, .07)], 130)
    for k in range(5):
        line('top', [(2.82 + k * .07, .10), (2.87 + k * .07, .22)], 'dark', .03, 170)
    # spine, root extensions and the deck over the engines
    for x in (8.3, 9.1, 10.0, 10.9, 11.7, 12.55, 13.4, 14.4, 15.4, 16.2):
        w = J.edge(x) - .03; seam('top', [(x, 0), (x, w)]); rivets('top', [(x, .04), (x, w)])
    for y, a, b in ((.24, 8.4, 13.6), (.70, 5.6, 16.6), (1.02, 7.0, 15.9)):
        seam('top', [(a, y), (b, y)]); rivets('top', [(a, y), (b, y)])
    q = [(8.98, .72), (9.02, 1.26), (9.36, 1.28), (9.46, 1.11), (9.62, .72)]                             # spoiler in the root extension
    seam('top', q, 255, True); line('top', q, 'seal', .05, 200, True); rivets('top', [(9.1, .80), (9.1, 1.20)])
    for x0, x1, y0, y1 in ((7.2, 7.9, .74, .98), (10.15, 10.75, .74, .98), (11.05, 11.6, .74, .98), (11.85, 12.4, .28, .62), (12.7, 13.25, .28, .62), (14.55, 15.25, .30, .62), (14.55, 15.25, .74, .92), (15.5, 16.1, .30, .62), (10.15, 10.75, 1.12, 1.44), (11.05, 11.6, 1.12, 1.44), (11.05, 11.6, 1.52, 1.82), (10.15, 10.75, 1.52, 1.82), (7.6, 8.1, 1.10, 1.36), (8.3, 8.8, 1.14, 1.42)):
        panel('top', x0, x1, y0, y1)
    poly('top', 'band', [(5.1, .60), (6.9, .60), (6.9, .98), (5.8, .98)], 0)
    poly('top', 'dark', [(13.55, .27), (14.45, .27), (14.45, .79), (13.55, .79)], 70)
    # intakes: rivets behind the lip, stencilled panels
    for t, w in ((.16, 'seal'), (.24, 'groove')):
        line('side', [(8.60 + t, .19), (9.55 + t, -.73)], w, .03 if w == 'seal' else .010)
    for x in (10.35, 11.15, 12.0, 12.9, 13.8, 14.7, 15.6, 16.3):
        z = lin(x, [10, 13, 15, 16.8], [-.72, -.70, -.58, -.38]); seam('side', [(x, z), (x, .26)]); rivets('side', [(x, z + .03), (x, .22)]); seam('bot', [(x, 0), (x, lin(x, [10, 14, 16.8], [1.2, 1.0, .72]))]); rivets('bot', [(x, .04), (x, lin(x, [10, 14, 16.8], [1.18, .98, .70]))])
    for a, b, z in ((9.9, 16.6, -.02), (10.0, 15.0, -.40)):
        seam('side', [(a, z), (b, z)]); rivets('side', [(a, z), (b, z)])
    for x0, x1, z0, z1 in ((10.5, 11.0, .04, .22), (11.3, 11.85, -.34, -.08), (12.15, 12.75, -.34, -.08), (12.15, 12.75, .04, .22), (13.05, 13.65, -.34, -.08), (13.95, 14.55, -.34, -.08), (14.85, 15.45, -.34, -.08), (13.05, 13.65, .06, .24), (14.85, 15.45, .04, .22)):
        panel('side', x0, x1, z0, z1)
    grille('side', 13.98, 14.42, .06, .20); grille('bot', 13.0, 13.4, .50, .74)
    # belly: wheel doors, joints under the root extensions and the engines
    for q in (J.NOSE_FRONT, J.NOSE_MID, J.NOSE_AFT):
        line('bot', [p for p in q if p[1] >= 0], 'seal', .05, 255)
    for q in (J.DOOR_A, J.DOOR_B, J.DOOR_C):
        line('bot', q, 'seal', .05, 255, True)
    for x in (6.0, 6.9, 7.8):
        seam('bot', [(x, .58), (x, J.edge(x) - .04)]); rivets('bot', [(x, .62), (x, J.edge(x) - .06)]); seam('bot', [(x + .4, 0), (x + .4, .30)])
    panel('bot', 6.15, 6.75, .66, .92); panel('bot', 7.05, 7.65, .66, 1.0); panel('bot', 1.6, 2.2, .03, .24); panel('bot', 2.95, 3.5, .03, .28); panel('bot', 7.1, 7.55, .03, .22); panel('bot', 8.35, 8.95, .03, .20)
    seam('bot', [(12.9, .56), (16.4, .56)]); rivets('bot', [(12.9, .56), (16.4, .56)])
    for x0, x1 in ((12.95, 13.65), (13.95, 14.55), (14.85, 15.45)):
        panel('bot', x0, x1, .62, .86); panel('bot', x0, x1, .32, .50)
    for m in ('top', 'bot', 'side'):                                                    # bare metal in front of the nozzles
        a, b = (-.5, .32) if m == 'side' else (0, 1.02); poly(m, 'metal', [(16.42, a), (17.0, a), (17.0, b), (16.42, b)], 210); line(m, [(16.42, a), (16.42, b)], 'seal', .04)
    # wing
    LE, TE = (lambda y: J.wing_le(y)), J.wing_te
    H = lambda y: lin(y, [1.92, 4.62, 6.4], [9.95, 10.975, 11.69])
    for m in ('top', 'bot'):
        F = lambda t, y: (H(y) + (J.hte(y) - H(y)) * t, y)
        for t in (.22, .48, .74):
            seam(m, [F(t, y) for y in ls(1.95, 6.3, 9)], 140); rivets(m, [F(t, y) for y in ls(1.95, 6.3, 5)])
        for y in (2.35, 2.95, 3.55, 4.62, 5.15, 5.75):
            seam(m, [F(.02, y), F(.98, y)], 130 if y != 4.62 else 255); rivets(m, [F(.04, y), F(.96, y)])
        line(m, [F(.0, 4.56), F(1, 4.56)], 'seal', .06, 200); line(m, [F(.0, 4.62), F(1, 4.62)], 'groove', .016)            # the wing folds here
        for y in ls(1.95, 6.25, 6):
            rivets(m, [(J.hte(y) + .05, y), (TE(y) - .05, y)])
        for e, s in ((H, .05), (J.hte, .05)):
            line(m, [(e(y), y) for y in ls(1.35 if e is J.hte else 1.95, 6.3, 9)], 'seal', s, 200)
        for y in (2.4, 3.3, 4.2, 5.2, 5.9):
            seam(m, [(LE(y) + .08, y), (H(y) - .03, y)], 110); rivets(m, [(LE(y) + .10, y), (H(y) - .05, y)])
        poly(m, 'band', [(LE(y) - .02, y) for y in ls(1.95, 6.4, 12)] + [(LE(y) + .05, y) for y in ls(6.4, 1.95, 12)], 170)
        panel(m, 10.7, 11.2, 2.45, 2.80); panel(m, 11.35, 11.85, 3.05, 3.42); panel(m, 11.5, 11.9, 4.75, 5.05); panel(m, 11.75, 12.1, 5.25, 5.62)
        poly(m, 'band', [(12.4, 1.32), (13.6, 1.32), (13.6, 1.42), (12.4, 1.42)], 60)
        for y in (1.7, 2.4, 3.1):                                                        # tailplane
            seam(m, [(J.stab_le(y) + .1, y), (J.stab_te(y) - .06, y)], 140); rivets(m, [(J.stab_le(y) + .14, y), (J.stab_te(y) - .1, y)])
        for t in (.3, .66):
            seam(m, [(J.stab_le(y) + (J.stab_te(y) - J.stab_le(y)) * t, y) for y in ls(1.3, 3.5, 5)], 130)
        poly(m, 'band', [(J.stab_le(y) - .02, y) for y in ls(1.26, 3.62, 9)] + [(J.stab_le(y) + .05, y) for y in ls(3.62, 1.26, 9)], 170)
    # fins
    G = lambda t, z: (J.fin_le(z) + (J.fin_hinge(z) - J.fin_le(z)) * t, z)
    for t in (.16, .42, .70):
        seam('fin', [G(t, z) for z in ls(.62, 2.32, 6)], 150); rivets('fin', [G(t, z) for z in ls(.62, 2.32, 4)])
    for z in (.95, 1.45, 1.95, 2.34):
        seam('fin', [G(.03, z), G(.99, z)], 150); rivets('fin', [G(.05, z), G(.97, z)])
    line('fin', [(J.fin_hinge(z), z) for z in ls(.62, 2.325, 5)], 'seal', .05, 210); line('fin', [(J.fin_hinge(2.325), 2.325), (J.fin_te(2.325), 2.325)], 'seal', .04)
    for z in ls(.8, 2.2, 6):
        rivets('fin', [(J.fin_hinge(z) + .05, z), (J.fin_te(z) - .05, z)])
    poly('fin', 'radome', [(J.fin_le(2.78), 2.78), (17, 2.78), (17, 3.05), (J.fin_le(3.05), 3.05)], 200)
    poly('fin', 'band', [(J.fin_le(z) - .02, z) for z in ls(.4, 2.98, 6)] + [(J.fin_le(z) + .05, z) for z in ls(2.98, .4, 6)], 170)
    panel('fin', 13.75, 14.35, 1.52, 1.86); panel('fin', 14.95, 15.35, 2.42, 2.66, .04)


def av8b_lines():
    for m, a, b in (('top', 0, .6), ('bot', 0, .6), ('side', -1.2, 1.1)):
        poly(m, 'radome', [(-1, a), (1.10, a), (1.10, b), (-1, b)])
    ring_seam(1.10, .42, -.5, .35, .30)
    ring_seam(1.93, .46, -.6, .45, .42)
    for x in (2.55, 3.22, 3.78):
        seam('side', [(x, -.78), (x, .36)]); rivets('side', [(x, -.72), (x, .33)]); seam('bot', [(x, 0), (x, .36)]); rivets('bot', [(x, .02), (x, .34)])
    seam('side', [(1.10, .10), (3.80, .16)]); rivets('side', [(1.15, .10), (3.78, .16)])
    panel('side', 2.02, 2.46, -.22, .04); panel('side', 2.64, 3.12, -.12, .08); panel('side', 3.30, 3.70, -.42, -.16); panel('side', 2.64, 3.12, -.60, -.42, .03); panel('side', 1.22, 1.82, -.40, -.18)
    grille('side', 3.46, 3.70, .22, .36)
    # intakes: the row of spring-loaded doors that let in more air at low speed, and the warning arrow
    for k in range(9):
        a, b = .52 - k * .125, .52 - (k + 1) * .125
        line('side', [(4.12, a - .012), (4.34, a - .012), (4.34, b + .012), (4.12, b + .012)], 'groove', .009, 230, True)
    line('side', [(3.90, .36), (4.86, .02), (3.90, -.36)], 'dark', .075, 175)
    for x in (4.45, 4.86, 6.25, 7.6, 9.55, 10.35, 11.2, 12.0, 12.75):
        seam('side', [(x, -1.05), (x, .50 if x < 5 else -.02)]); rivets('side', [(x, -1.0), (x, .46 if x < 5 else -.05)])
    for x in (5.35, 6.05, 6.85, 7.7, 8.7, 9.55, 10.35, 11.2, 12.0, 12.75):
        w = min(J.edge(x), 1.0); seam('top', [(x, 0), (x, w)]); rivets('top', [(x, .04), (x, w)])
    for x in (5.3, 6.1, 6.8, 9.6, 10.4, 11.2, 12.0, 12.75):
        seam('bot', [(x, 0), (x, .62)]); rivets('bot', [(x, .02), (x, .6)])
    seam('top', [(4.9, .50), (9.5, .50), (11.9, .22)]); rivets('top', [(4.9, .50), (9.5, .50), (11.9, .22)]); seam('side', [(9.6, -.62), (13.2, -.62)]); rivets('side', [(9.6, -.62), (13.2, -.62)])
    q = [(7.25, 0), (7.25, .40), (9.35, .40), (9.35, 0)]; seam('top', q, 255); rivets('top', q)                       # cover over the engine
    for x0, x1, y0, y1 in ((5.45, 5.9, .10, .36), (5.45, 5.9, .58, .80), (6.2, 6.7, .10, .36), (6.2, 6.7, .58, .80), (9.7, 10.02, .16, .36), (11.35, 11.9, .10, .22)):
        panel('top', x0, x1, y0, y1, .03)
    grille('top', 5.02, 5.20, .10, .30); grille('top', 10.18, 10.50, .19, .40); grille('top', 10.60, 10.92, .18, .38)       # cooling air of the electronics
    for a, b, lo, hi in ((9.75, 10.2, -.52, -.20), (10.5, 11.05, -.55, -.25), (11.35, 11.9, -.55, -.30), (9.75, 10.2, -.95, -.70), (10.5, 11.05, -.95, -.70), (12.15, 12.6, -.80, -.55), (5.0, 5.6, -.72, -.48), (6.5, 7.2, -.76, -.50)):
        panel('side', a, b, lo, hi, .035)
    grille('bot', 10.05, 10.32, .03, .20); panel('bot', 5.5, 5.95, .05, .24); panel('bot', 11.35, 11.85, .05, .25)
    for (a, b, w, _), c in ((J.NOSE_BAY, 1), (J.NOSE_SLOT, 0), (J.MAIN_SLOT, 0), (J.MAIN_BAY, 1)):
        line('bot', [(a, 0), (a, w), (b, w), (b, 0)], 'seal', .04)
    a, b, w = J.BRAKE; line('bot', [(a, 0), (a, w), (b, w), (b, 0)], 'seal', .04)
    # scorched steel behind the hot rear nozzles, streaked with soot
    poly('side', 'metal', [(7.8, -.21), (8.6, -.25), (9.32, -.31), (9.32, -.72), (8.6, -.80), (8.06, -.86), (7.8, -.80)])
    line('side', [(7.8, -.21), (8.6, -.25), (9.32, -.31), (9.32, -.72), (8.6, -.80), (8.06, -.86), (7.8, -.80)], 'groove', .012, 255)
    for x in (8.12, 8.36, 8.62, 8.9, 9.16):
        seam('side', [(x, -.86 + (x - 8.1) * .08), (x, -.24)], 90); rivets('side', [(x, -.84 + (x - 8.1) * .08), (x, -.26)])
    for k in range(17):
        z = -.27 - k * .029; r = ((k * 7) % 5) / 4
        line('side', [(8.0 + .35 * ((k * 3) % 4), z), (8.7 + .66 * r, z - .01)], 'dark', .016 + .02 * r, 130 + 25 * (k % 5))
    line('side', [(9.36, -.42), (9.36, -.62)], 'dark', .05, 90)
    # the front nozzles: joints and light stripes round the box, bolts, a dark arrow towards the mouth; the rear ones are blackened, most of all towards the mouth
    for m, lo, hi in (('noz_side', -.60, .10), ('noz_in', -.60, .10), ('noz_top', .8, 1.3), ('noz_low', .8, 1.3)):
        for x in (6.215, 6.275, 6.40):
            line(m, [(x, lo), (x + .02, hi)], 'band', .022); line(m, [(x + .016, lo), (x + .036, hi)], 'groove', .006, 150)
        rivets(m, [(6.335, lo), (6.355, hi)], .075, .014, .0065)
        for x0, w in ((7.0, 215), (7.86, 235), (8.05, 255)):
            poly(m, 'dark', [(x0, lo - .5 if lo < 0 else .4), (8.7, lo - .5 if lo < 0 else .4), (8.7, hi), (x0, hi)], w)
        line(m, [(7.82, lo - .4 if lo < 0 else .4), (7.82, hi)], 'groove', .008, 150)
    poly('noz_side', 'dark', [(6.245, -.15), (6.245, -.35), (6.385, -.25)], 255)
    # gun pods, nozzle fairings, outrigger fairings
    for x in (5.36, 6.1, 7.0, 7.75):
        seam('pod', [(x, -1.6), (x, -.78)]); rivets('pod', [(x, -1.4), (x, -.8)])
    panel('pod', 6.25, 6.85, -1.22, -1.0, .03); panel('pod', 7.12, 7.6, -1.2, -1.0, .03); panel('pod', 5.5, 5.95, -1.15, -.96, .03)
    line('pod', [(5.9, -1.27), (8.4, -1.27)], 'seal', .03, 160)
    for a, b, z0, z1 in ((4.98, 5.62, -.36, 0), (6.70, 7.42, -.68, -.18)):
        rivets('sleeve', [(a, z0), (b, z0 - .04), (b, z1), (a, z1)], .05, 0, close=True); seam('sleeve', [(b, -1), (b, .1)])
    for x in (7.9, 8.5, 9.1, 9.7):
        seam('rail', [(x, -.7), (x, -.2)], 130)
    rivets('rail', [(7.6, -.34), (10.1, -.46)], .05)
    # wing
    hte = lambda y: J.hfl(y) if y < 2.5 else J.hai(y)
    F = lambda t, y: (J.wing_le(y) + (hte(y) - J.wing_le(y)) * t, y)
    for m in ('top', 'bot'):
        for t in (.10, .34, .62, .86):
            q = [F(t, y) for y in ls(1.4, 2.47, 4) + ls(2.75, 4.18, 6)]; seam(m, q, 130); rivets(m, q)
        for y in (1.40, 1.90, 2.48, 2.74, 3.2, 3.72, 4.19):
            seam(m, [F(.03, y), F(.98, y)], 130); rivets(m, [F(.12, y), F(.96, y)])
        line(m, [(J.hfl(y), y) for y in ls(.9, 2.48, 5)], 'seal', .045, 170); line(m, [(J.hai(y), y) for y in ls(2.74, 4.19, 5)], 'seal', .045, 170)
        poly(m, 'band', [(J.wing_le(y) - .02, y) for y in ls(1.4, 4.6, 8)] + [(J.wing_le(y) + .05, y) for y in ls(4.6, 1.4, 8)], 130)
        S = lambda t, y: (J.st_le(y) + (J.st_te(y) - J.st_le(y)) * t, y)
        for t in (.12, .42, .72):
            q = [S(t, y) for y in ls(.3, 2.0, 4)]; seam(m, q, 130); rivets(m, q)
        for y in (.55, 1.05, 1.60):
            seam(m, [S(.04, y), S(.96, y)], 130); rivets(m, [S(.06, y), S(.94, y)])
    for y in ls(2.9, 4.0, 12):
        line('top', [(J.wing_le(y) + .30, y), (J.wing_le(y) + .37, y + .02)], 'dark', .02, 200)                          # vortex generators
    for t in (.52, .66):                                                # pale lines that mark the walkway
        line('top', [F(t, y) for y in (.98, 2.42)], 'band', .045, 255); line('top', [F(t, y) for y in (.98, 2.42)], 'seal', .040, 255)
    # fin
    H = lambda t, z: (J.fin_le(z) + (J.hru(z) - J.fin_le(z)) * t, z)
    for t in (.16, .52):
        q = [H(t, z) for z in ls(.42, 1.42, 5)]; seam('fin', q, 130); rivets('fin', q)
    for z in (.33, .66, 1.02, 1.43):
        seam('fin', [H(.05, z), H(.98, z)], 150); rivets('fin', [H(.1, z), H(.95, z)])
    line('fin', [(J.hru(z), z) for z in ls(-.05, 1.43, 5)], 'seal', .045, 170)
    poly('fin', 'radome', [(J.fin_le(1.55), 1.55), (14.3, 1.55), (14.3, 1.8), (J.fin_le(1.75), 1.8)])
    for z in ls(.1, 1.3, 5):
        rivets('fin', [(J.hru(z) + .04, z), (J.fin_te(z) - .04, z)])
    for x in (13.62, 14.42):
        seam('side', [(x, -.5), (x, -.05)])


def j50_lines():
    teeth = lambda m, a, b: saw(m, a, b, .30, .11, .05)
    for m, a, b in (('top', 0, 1.3), ('bot', 0, 1.3), ('side', -1.3, 1.3)):
        poly(m, 'radome', [(-1, a), (2.42, a), (2.42, b), (-1, b)])
    for m in ('top', 'bot'):
        saw(m, (2.45, 0), (2.45, J.edge(2.45)), .22, .10)
    # upper body: toothed joints across, long joints along the back and beside the engines
    for x in (7.55, 8.85, 10.2, 11.5, 12.9, 14.4, 16.0, 17.6):
        teeth('top', (x, 0), (x, min(J.edge(x) - .04, 2.75)))
    for q in ([(3.50, .56), (3.12, J.edge(3.12) - .03)], [(4.86, .64), (4.42, J.edge(4.42) - .03)], [(7.52, 0), (7.45, .42), (7.15, .96), (6.52, J.edge(6.52) - .03)]):      # from the corners of the canopy out to the edge
        tape('top', q, .045)
    tape('top', [(5.24, .665), (6.2, .81), (7.15, .97), (9.1, 1.50), (12.0, 2.05), (17.6, 2.0)], .045)
    tape('top', [(7.0, .55), (9.0, .50), (12.5, .42), (19.0, .36)], .045); tape('top', [(9.6, 1.06), (19.0, 1.0)], .045)
    for x0, x1, y0, y1 in ((3.75, 4.25, 1.02, 1.22), (5.2, 5.75, 1.18, 1.40), (6.6, 7.2, .92, 1.16), (8.0, 8.6, .20, .42), (7.95, 8.5, 1.56, 1.80), (9.35, 9.95, 1.32, 1.56), (10.6, 11.2, .10, .36), (10.6, 11.2, 1.35, 1.62),
                           (12.0, 12.6, .62, .88), (13.4, 14.0, 1.30, 1.58), (13.4, 14.0, .08, .34), (15.0, 15.6, .62, .90), (16.6, 17.2, 1.28, 1.58), (18.0, 18.5, .58, .82), (18.0, 18.5, 1.08, 1.32), (11.9, 12.5, 2.22, 2.50), (18.6, 19.2, 1.75, 2.05)):
        hatch('top', x0, x1, y0, y1, .12)
    for x0 in (15.0, 16.65):                                                 # screens over the engine bays
        hatch('top', x0, x0 + .72, 1.60, 1.98, .14); grille('top', x0 + .13, x0 + .59, 1.63, 1.95)
    poly('top', 'dark', [(18.55, .24), (19.1, .24), (19.1, 1.40), (18.55, 1.40)], 70); poly('bot', 'dark', [(18.55, .24), (19.1, .24), (19.1, 1.40), (18.55, 1.40)], 70)
    # underneath: nose panels, doors, engine covers
    for x in (3.35, 4.45, 6.0):
        tape('bot', [(x, 0 if x < 4.9 else .40), (x, J.edge(x) - .03)], .045)
    tape('bot', [(2.55, .55), (5.0, .66), (7.3, .74)], .045); hatch('bot', 5.35, 5.95, .84, 1.12, .12); hatch('bot', 2.75, 3.10, .60, .78, .08); hatch('bot', 6.2, 6.8, .98, 1.26, .12)
    for q in (J.NOSE_FRONT, J.NOSE_REAR):
        tape('bot', [p for p in q if p[1] >= 0], .06, False, 240)
    tape('bot', [(4.76, 0), (7.17, 0)], .035)
    for q in (J.BAY_INNER, J.BAY_OUTER):
        tape('bot', q, .06, True, 240)
    for q in (J.SIDE_BAY, J.MAIN_FRONT, J.MAIN_REAR):                                       # on the sloping sides, which have a view of their own on the sheet
        tape('side', [(x, float(J.lower(x, y)[0])) for x, y in q], .06, True, 240); tape('bot', q, .06, True, 240)
    tape('bot', [(8.95, .02), (10.2, .02)], .04); teeth('bot', (15.6, 0), (15.6, 2.7)); teeth('bot', (17.1, 0), (17.1, 2.4))
    teeth('side', (9.36, -1.05), (9.36, -.20)); teeth('side', (15.6, -1.0), (15.6, -.20)); teeth('side', (17.1, -.95), (17.1, -.20))
    for x0, x1, y0, y1 in ((9.2, 9.8, .62, .90), (15.0, 15.45, .30, .56), (15.0, 15.45, .98, 1.26), (15.95, 16.65, .55, .82), (15.95, 16.65, 1.02, 1.30), (17.5, 18.2, .50, .76), (17.5, 18.2, .98, 1.26)):
        hatch('bot', x0, x1, y0, y1, .12)
    hatch('side', 16.0, 16.7, -.72, -.42, .12); hatch('side', 17.4, 18.0, -.62, -.36, .10); line('side', [(9.02, -.95), (9.30, -.55), (9.02, -.30)], 'seal', .05, 230)
    # spike between the nozzles, and the fairing over the hook
    for m in ('top', 'bot'):
        tape(m, [(20.30, 0), (20.10, .30)], .045); tape(m, [(19.35, 0), (19.45, .10), (19.35, .20), (19.45, .30)], .045)
    tape('bot', [(x, J.HOOK_W(x)) for x in (15.62, 16.02, 18.50, 18.88)], .05, False, 240); tape('bot', [(15.62, 0), (18.88, 0)], .035)
    # wing
    for m in ('top', 'bot'):
        F = lambda t, y: (J.wing_le(y) + (J.hte(y) - J.wing_le(y)) * t, y)
        for t0, t1 in ((.30, .38), (.62, .70)):
            tape(m, [F(t0 + (t1 - t0) * (y - 3) / 5, y) for y in ls(3.0, 7.9, 9)], .04, False, 150)
        for y in (3.9, 5.2, 6.5):
            tape(m, [F(.10, y), F(.99, y)], .04, False, 150)
        line(m, [(J.hle(y), y) for y in ls(J.Y0, J.Y1, 9)], 'seal', .06, 230)
        for a, b in ((J.Y0, J.YB), (J.YC_, J.Y1)):
            line(m, [(J.hte(y), y) for y in ls(a, b, 5)], 'seal', .06, 230)
        for y in (J.Y0, J.YA, J.YB, J.YC_, J.YD, J.Y1):
            line(m, [(J.hte(y), y), (J.wing_te(y), y)], 'seal', .05, 230)
        for e, d, y0, y1 in ((J.wing_le, 1, 2.44, 8.28), (J.wing_te, -1, 2.95, 8.28), (J.tip_le, 1, 8.31, 9.30), (J.tip_te, -1, 8.31, 9.30)):
            poly(m, 'band', [(e(y) - .03 * d, y) for y in ls(y0, y1, 15)] + [(e(y) + .12 * d, y) for y in ls(y1, y0, 15)], 255)
            line(m, [(e(y) + .14 * d, y) for y in ls(y0, y1, 15)], 'groove', .006, 120)
        poly(m, 'band', [(x, J.edge(x) + .04) for x in ls(2.6, 9.1, 9)] + [(x, J.edge(x) - .09) for x in ls(9.1, 2.6, 9)], 230)
        poly(m, 'band', [(16.8, 9.20), (18.4, 9.20), (18.4, 9.36), (16.8, 9.36)], 255)
        for x, y in ((12.6, 3.45), (14.6, 3.45), (13.9, 4.55), (15.4, 4.7), (15.2, 5.85), (16.3, 6.0), (16.4, 7.2)):
            hatch(m, x - .24, x + .24, y - .11, y + .11, .09)
    # red "do not step" lines ahead of the surfaces and round the wing's end
    for a, b in ((J.Y0, J.YK), (J.YK, J.Y1)):
        n = round((b - a) / .16)
        for k in range(n):
            y = [a + (b - a) * (k + t) / n for t in (.12, .78)]; line('top', [(J.hte(q) - .10, q) for q in y], 'red', .035)
    for x in np.arange(15.95, 18.7, .2):
        line('top', [(x, 8.20), (x + .13, 8.20)], 'red', .035)
    for e, a, b in ((J.wing_te, 3.05, 4.62), (J.wing_te, 4.84, 7.9)):         # toothed edge of the surfaces
        n = round((b - a) / .30)
        for k in range(n):
            y0, y1 = a + (b - a) * k / n, a + (b - a) * (k + 1) / n; poly('top', 'dark', [(e(y0) - .13, y0), (e((y0 + y1) / 2) - .30, (y0 + y1) / 2), (e(y1) - .13, y1)], 130)


def su57_lines():
    for m, a, b in (('top', 0, 1.2), ('bot', 0, 1.2), ('side', -1.1, 1.6)):
        poly(m, 'radome', [(-1, a), (2.22, a), (2.22, b), (-1, b)])
    teeth = lambda x, lo, hi, n, d=.09: [(x + (d if i % 2 else 0), lo + (hi - lo) * i / n) for i in range(n + 1)]      # saw-toothed joints
    for x, h, lo, hi in ((2.22, .68, -.45, .6),):
        seam('top', teeth(x, 0, h, 6)); seam('side', teeth(x, lo, hi, 8)); seam('bot', teeth(x, 0, h, 6))
        rivets('side', [(x - .03, lo), (x - .03, hi)]); rivets('bot', [(x - .03, 0), (x - .03, h)])
    for x in (4.3, 5.3, 6.3, 7.1):
        seam('side', [(x, -.55), (x, 1.0)]); rivets('side', [(x, -.5), (x, .95)])
    seam('side', [(2.3, .10), (7.4, .10)]); rivets('side', [(2.4, .10), (7.4, .10)])
    seam('side', [(3.5, .52), (5.4, .60), (7.3, .62)])
    q = [(3.32, .02), (4.12, .02), (4.24, -.12), (4.12, -.40), (3.32, -.36), (3.22, -.16)]                              # side radar
    seam('side', q, 255, True); rivets('side', q, .06, .02, close=True)
    panel('side', 4.55, 5.05, -.36, -.12); panel('side', 5.6, 6.05, .20, .44)
    # upper surface
    for x in (8.4, 9.4, 10.4, 11.4, 12.4, 13.4, 14.4, 15.4, 16.4):
        w = J.edge(x) - .05
        seam('top', teeth(x, 0, w, 12, .07)); rivets('top', [(x - .03, .04), (x - .03, w)])
    for y, a, b in ((.40, 7.6, 17.3), (.95, 8.2, 14.3), (1.50, 8.2, 14.3), (2.12, 8.2, 14.6), (2.62, 9.0, 17.3)):
        seam('top', [(a, y), (b, y)]); rivets('top', [(a, y), (b, y)])
    for x0, x1, y0, y1 in ((8.6, 9.1, .50, .84), (9.6, 10.15, 1.06, 1.40), (10.6, 11.2, .50, .84), (11.6, 12.2, 1.06, 1.40), (12.6, 13.2, .50, .84), (13.6, 14.15, 1.06, 1.40), (10.6, 11.2, 1.62, 1.94), (12.6, 13.2, 1.62, 1.94), (9.7, 10.2, 2.24, 2.52), (11.7, 12.2, 2.24, 2.52)):
        panel('top', x0, x1, y0, y1)
    grille('top', 8.6, 9.05, 1.1, 1.38); grille('top', 13.75, 14.2, .52, .80); grille('top', 14.75, 15.1, 2.20, 2.42)
    for m in ('top', 'bot'):                                 # vortex controls
        line(m, [(J.XH, 1.0), (J.XH, J.LV1 + .02)], 'seal', .06, 255)
        seam(m, [(6.95, 1.06), (7.85, 2.02)], 130); rivets(m, [(6.95, 1.06), (7.85, 2.02)]); seam(m, [(7.45, 1.06), (7.45, 2.0)], 130)
    # belly and nacelles
    for x in (7.2, 9.7, 13.0, 13.9):
        seam('bot', [(x, .5 if 7.63 < x < 17.33 else 0), (x, 2.2)]); rivets('bot', [(x, .55 if 7.63 < x < 17.33 else .04), (x, 2.15)]); seam('side', [(x, -1.0), (x, -.1)]); rivets('side', [(x, -.95), (x, -.12)])
    for y in (.80, 1.25, 1.75):
        seam('bot', [(9.2, y), (14.4, y)]); rivets('bot', [(9.2, y), (14.4, y)])
    for x0, x1 in ((9.8, 10.2), (13.05, 13.75)):
        panel('bot', x0, x1, 1.32, 1.68)
    panel('side', 13.05, 13.75, -.8, -.35); grille('bot', 9.3, 9.7, 1.0, 1.30)
    for q in (J.NOSE_FRONT, J.NOSE_SIDE, J.NOSE_AFT, J.MAIN_DOOR):
        line('bot', q, 'seal', .05, 255, True)
    for k, (a, b) in J.BAYS.items():
        line('bot', J.BAY_DOORS[k], 'seal', .06); line('bot', [(a, .012), (b, .012)], 'groove', .016)
        for x in ls(a + .4, b - .4, 5):
            rivets('bot', [(x, .05), (x, J.BAY_Y - .05)])
        rivets('bot', [(a, J.BAY_Y + .03), (b, J.BAY_Y + .03)])
    for ends in J.SIDE_ENDS:                                 # both ends of the side bays' doors
        seam('bot', [(x, lin(z, [-.42, -.05], [lin(x, [8.5, 12.6], [2.58, 2.84]), lin(x, [8.5, 12.6], [2.77, 3.0])])) for x, z in ends])
    for x in (2.6, 3.4):
        seam('bot', [(x, 0), (x, .42)]); rivets('bot', [(x, 0), (x, .4)])
    MX, y0, y1 = 13.9, J.YN - .66, J.YN + .66               # bare metal engine covers, ribbed at the front like the real ones
    for m in ('top', 'bot'):
        poly(m, 'metal', [(MX, y0 - .14 * (m == 'bot')), (17.7, y0 - .14 * (m == 'bot')), (17.7, y1), (MX, y1)])
        for x in ls(MX + .12, MX + 1.55, 15):
            line(m, [(x, y0), (x, y1)], 'groove', .010, 120)
        for x in (MX + 1.7, MX + 2.3):
            seam(m, [(x, y0), (x, y1)], 160); rivets(m, [(x + .04, y0), (x + .04, y1)])
        for x in (MX + 1.05, MX + 1.8):
            panel(m, x, x + .30, J.YN - .14, J.YN + .14)
        line(m, [(17.4, y0), (MX, y0), (MX, y1), (17.4, y1)], 'seal', .04)
    poly('side', 'metal', [(MX, -1.1), (17.7, -1.1), (17.7, .02), (MX, .02)])
    for x in ls(MX + .12, MX + 1.55, 15):
        line('side', [(x, -1.1), (x, -.02)], 'groove', .010, 120)
    wing_lines(J.wing_le, J.wing_te, J.hle, lambda y: min(J.hte(y), J.wing_te(y) - .02), 3.26, J.TIP, J.TIP, (3.86, 4.4, 4.9, 5.4, 5.95), (.2, .42, .64, .84))
    for m in ('top', 'bot'):
        seam(m, [(J.hte(J.MIDY), J.MIDY), (J.wing_te(J.MIDY), J.MIDY)], 255)
        for x, y in ((12.6, 3.6), (13.6, 4.15), (14.1, 4.7), (14.4, 5.2), (14.8, 5.8)):
            panel(m, x - .2, x + .2, y - .13, y + .13)
        for t in (.30, .60, .85):
            q = [(J.stab_le(y) + (J.stab_te(y) - J.stab_le(y)) * t, y) for y in ls(3.1, 4.9, 5)]
            seam(m, q, 120); rivets(m, q)
        poly(m, 'radome', [(J.stab_le(4.84), 4.84), (20.2, 4.84), (20.2, 5.3), (J.stab_le(5.12), 5.3)])
        poly(m, 'radome', [(J.wing_le(6.75), 6.75), (16.2, 6.75), (16.2, 7.1), (J.wing_le(6.75), 7.1)])
        poly(m, 'radome', [(J.wing_le(3.3), 3.3), (J.wing_le(3.3) + .10, 3.3), (J.wing_le(6.3) + .10, 6.3), (J.wing_le(6.3), 6.3)])
    fz = lambda s: J.FZ + s * J.CC
    F = lambda t, s: (J.fin_le(s) + (J.fin_te(s) - J.fin_le(s)) * t, fz(s))
    e = J.FT - .14
    for t in (.12, .36, .62, .84):
        q = [F(t, s) for s in ls(.5, e, 5)]; seam('fin', q, 130); rivets('fin', q)
    for s in (.85, 1.3, 1.75):
        seam('fin', [F(.03, s), F(.97, s)], 140); rivets('fin', [F(.05, s), F(.95, s)])
    line('fin', [F(-.02, J.FS), F(1.02, J.FS)], 'seal', .06, 255)
    poly('fin', 'radome', [F(-.05, e), F(1.05, e), F(1.3, 2.7), F(-.3, 2.7)])
    poly('fin', 'radome', [F(-.02, .5), F(.05, .5), F(.09, e), F(-.02, e)])


# ---------------------------------------------------------------- texel positions on the jet
def typhoon_lines():
    foot, F = J.foot, J.F
    for m, a, b in (('top', 0, .9), ('bot', 0, .9), ('side', -1.2, 1.3)):
        poly(m, 'radome', [(-1, a), (1.52, a), (1.52, b), (-1, b)])
    ring_seam(1.52, .37, -.28, .45, .45)
    # nose and cockpit sides
    for x, a in ((2.02, -.30), (2.72, -.30), (3.42, -.30), (4.12, -.30), (4.82, -.30), (5.52, -.08), (6.30, -.08)):
        seam('side', [(x, a), (x, foot(x) - .02 if x > 2.1 else .60)]); rivets('side', [(x, a + .03), (x, foot(x) - .05 if x > 2.1 else .56)])
        seam('bot', [(x, 0), (x, .55 if x < 4.8 else .8)]); rivets('bot', [(x, .03), (x, .52 if x < 4.8 else .78)])
    q = [(1.55, .02), (2.72, .10), (4.8, .16), (6.4, .16), (9.6, .20), (13.9, .10)]; seam('side', q); rivets('side', q)
    q = [(2.72, .52), (4.8, .54), (6.4, .55), (9.6, .52), (13.9, .36)]; seam('side', q); rivets('side', q)
    for x0, x1, z0, z1 in ((1.66, 1.94, .10, .32), (2.12, 2.62, .18, .44), (2.12, 2.62, -.18, .02), (2.84, 3.32, .22, .46), (2.84, 3.32, -.20, .04), (3.54, 4.02, .24, .48), (4.24, 4.72, .60, .76), (4.96, 5.44, .60, .76), (5.66, 6.18, .24, .48), (5.66, 6.18, .60, .74)):
        panel('side', x0, x1, z0, z1)
    line('side', [(3.62, -.02), (3.62, .14), (3.98, .14), (3.98, -.02)], 'groove', .012, 255, True)      # steps
    # spine: air brake behind the canopy, covers, and the sides of the engine bays
    q = [(6.18, 0), (6.18, .30), (6.30, .40), (8.10, .36), (8.26, .28), (8.26, 0)]; seam('top', q, 255); line('top', q, 'seal', .05, 210); rivets('top', [(6.4, .08), (8.1, .08)]); rivets('top', [(6.4, .24), (8.1, .22)])
    for x in (7.0, 7.7, 8.5, 9.3, 10.1, 10.9, 11.7, 12.5, 13.3):
        seam('side', [(x, -.02), (x, foot(x) - .02)]); rivets('side', [(x, .02), (x, foot(x) - .05)]); seam('top', [(x, .70), (x, 1.27)], 140); rivets('top', [(x, .98), (x, 1.24)])
        if x > 8.3:
            seam('top', [(x, 0), (x, .36)]); rivets('top', [(x, .03), (x, .34)])
    for x0, x1, z0, z1 in ((7.12, 7.58, .24, .46), (8.62, 9.18, .24, .46), (10.22, 10.78, .22, .44), (11.02, 11.58, .06, .18), (12.62, 13.18, .16, .32), (7.82, 8.38, .60, .72), (9.42, 9.98, .58, .70), (11.82, 12.38, .20, .40)):
        panel('side', x0, x1, z0, z1)
    grille('side', 10.98, 11.42, .40, .52); grille('side', 12.60, 12.92, .42, .54)
    for x0, x1 in ((8.62, 9.2), (9.55, 10.0)):
        panel('top', x0, x1, .05, .27)
    # intake and trunk
    line('side', [(4.98, -.40), (4.98, -.84)], 'seal', .03); line('side', [(5.06, -.40), (5.06, -.84)], 'groove', .010); line('bot', [(4.98, 0), (4.98, .9)], 'seal', .03); line('bot', [(5.27, 0), (5.27, .86)], 'groove', .014)
    for x in (5.95, 6.75, 7.55, 8.35, 10.25, 11.05, 11.85, 12.65, 13.4):
        z0, z1 = lin(x, [5, 9, 12.4, 13.4], [-.86, -.74, -.52, -.40]), lin(x, [5, 9, 12, 13.4], [-.48, -.50, -.42, -.32]); seam('side', [(x, z0), (x, z1)]); w = lin(x, [5, 9, 12, 13.4], [.84, .97, 1.0, 1.0]); seam('bot', [(x, .22 if x < 7.2 else 0), (x, w)]); rivets('bot', [(x, .25 if x < 7.2 else .04), (x, w - .03)])
    seam('bot', [(7.2, .46), (8.85, .46)]); seam('bot', [(9.85, .48), (13.9, .48)]); rivets('bot', [(9.85, .48), (13.9, .48)]); seam('bot', [(5.4, .52), (7.2, .52)])
    for x0, x1, y0, y1 in ((6.05, 6.60, .60, .80), (7.70, 8.20, .54, .82), (10.75, 11.0, .56, .86), (11.15, 11.70, .56, .84), (11.98, 12.52, .58, .86), (12.05, 12.55, .20, .42), (12.80, 13.28, .56, .82), (11.15, 11.6, .20, .42)):
        panel('bot', x0, x1, y0, y1)
    for q in (J.NOSE_DOOR, ):
        line('bot', [p for p in q if p[1] >= 0], 'seal', .05, 255)
    b0, b1 = J.BAY; line('bot', [(b0, J.IN0), (b1, J.IN0), (b1, J.IN1[1]), (b0, J.IN1[0])], 'seal', .05, 255, True); line('bot', [(b0, J.IN1[0]), (b0, J.OUT1), (b1, J.OUT1), (b1, J.IN1[1])], 'seal', .05, 255)
    for m in ('top', 'bot', 'side'):                                                    # bare metal round the engines
        a, b = (-.6, .60) if m == 'side' else (0, 1.02); poly(m, 'metal', [(13.92, a), (14.5, a), (14.5, b), (13.92, b)], 215); line(m, [(13.92, a), (13.92, b)], 'seal', .04); line(m, [(13.92, a), (13.92, b)], 'groove', .012)
    # wing
    LE, TE = J.wing_le, J.wing_te
    H = lambda y: J.hle(y) if y >= J.SLAT0 else LE(y) + .10
    S = lambda t, y: (H(y) + (J.hte(y) - H(y)) * t, y)
    for m in ('top', 'bot'):
        for y in (1.62, 2.12, 2.70, 3.305, 3.95, 4.60):
            seam(m, [S(.02, y), S(.985, y)], 140); rivets(m, [S(.03, y), S(.97, y)])
        for t in (.22, .46, .70, .88):
            q = [S(t, y) for y in ls(1.34, 5.2, 9)]; seam(m, q, 130); rivets(m, q[::2])
        for e in (H, J.hte):
            line(m, [(e(y), y) for y in ls(1.62 if e is H else 1.30, 5.2, 9)], 'seal', .05, 200)
        for y in ls(1.4, 5.1, 7):
            rivets(m, [(J.hte(y) + .06, y), (TE(y) - .05, y)])
        for y in (2.2, 2.8, 3.42, 4.0, 4.6):
            seam(m, [(LE(y) + .06, y), (H(y) - .03, y)], 110)
        line(m, [(J.hte(3.305), 3.305), (TE(3.305), 3.305)], 'groove', .016)
        poly(m, 'band', [(LE(y) - .02, y) for y in ls(1.40, 5.3, 12)] + [(LE(y) + .075, y) for y in ls(5.3, 1.40, 12)], 230)
        panel(m, 10.1, 10.6, 2.28, 2.58); panel(m, 11.2, 11.7, 2.84, 3.16); panel(m, 11.35, 11.8, 4.08, 4.42)
        # foreplanes
        q = [J.fore(a, J.fore_le(a) + .02, 1)[:2] for a in ls(0, 1, 9)]; r_ = [J.fore(a, J.fore_le(a) + .07, 1)[:2] for a in ls(1, 0, 9)]; poly(m, 'band', q + r_, 230)
        for t in (.35, .72):
            q = [J.fore(a, J.fore_le(a) + (J.fore_te(a) - J.fore_le(a)) * t, 1)[:2] for a in ls(.08, .92, 6)]; seam(m, q, 130); rivets(m, q)
        for a in (.33, .66):
            q = [J.fore(a, J.fore_le(a) + (J.fore_te(a) - J.fore_le(a)) * t, 1)[:2] for t in (.12, .95)]; seam(m, q, 120)
    # fin
    G = lambda t, z: (J.fin_le(z) + (J.fin_hinge(z) - J.fin_le(z)) * t, z)
    for t in (.14, .40, .70):
        q = [G(t, z) for z in ls(1.32, 3.28, 6)]; seam('fin', q, 150); rivets('fin', q[::2])
    for z in (1.32, 1.80, 2.30, 2.80, 3.30):
        seam('fin', [G(.03, z), G(.99, z)], 150); rivets('fin', [G(.05, z), G(.97, z)])
    line('fin', [(J.fin_hinge(z), z) for z in ls(.9, 3.31, 5)], 'seal', .05, 210); line('fin', [(J.fin_hinge(3.31), 3.31), (J.fin_te(3.31), 3.31)], 'seal', .04)
    for z in ls(1.1, 3.1, 7):
        rivets('fin', [(J.fin_hinge(z) + .05, z), (J.fin_te(z) - .05, z)])
    poly('fin', 'radome', [(J.fin_le(3.42), 3.42), (17, 3.42), (17, 3.80), (J.fin_le(3.75), 3.80)], 230)
    poly('fin', 'band', [(J.fin_le(z) - .02, z) for z in ls(1.0, 3.74, 8)] + [(J.fin_le(z) + .07, z) for z in ls(3.74, 1.0, 8)], 230)
    panel('fin', 13.0, 13.45, 1.02, 1.24)


def rafale_lines():
    foot, up = (lambda x: float(J.SIDE(x)[0, 1])), lambda x: float(J.TOP(x)[0, 1])
    for m, a, b in (('top', 0, .9), ('bot', 0, .9), ('side', -1.2, 1.3)):
        poly(m, 'radome', [(-1, a), (1.30, a), (1.30, b), (-1, b)])
    ring_seam(1.30, .33, -.30, .30, .45)
    # nose and cockpit sides
    for x in (1.86, 2.60, 3.30, 4.00, 4.70, 5.40):
        z = foot(x) if x > 2.32 else up(x); seam('side', [(x, -.30), (x, z - .02)]); rivets('side', [(x, -.27), (x, z - .05)]); w = lin(x, [1.8, 5.4], [.30, .56]); seam('bot', [(x, .0 if x < 2.8 else .30), (x, w)]); rivets('bot', [(x, .03 if x < 2.8 else .33), (x, w - .03)])
    q = [(1.32, -.06), (2.6, .02), (4.0, .10), (5.4, .14)]; seam('side', q); rivets('side', q)
    q = [(2.4, .24), (4.0, .36), (5.4, .40), (6.6, .42)]; seam('side', q); rivets('side', q)
    for x0, x1, a, b in ((1.42, 1.78, -.02, .16), (1.94, 2.50, .06, .22), (1.94, 2.50, -.20, -.04), (2.70, 3.20, .10, .28), (2.70, 3.20, -.20, -.02), (3.40, 3.90, .14, .32), (3.40, 3.90, -.18, .02), (4.10, 4.60, .18, .34), (4.10, 4.60, -.16, .04), (4.80, 5.30, .20, .36)):
        panel('side', x0, x1, a, b)
    line('side', [(3.44, -.10), (3.44, .06), (3.78, .06), (3.78, -.10)], 'groove', .012, 255, True)      # steps
    # spine and the covers beside it
    for x in (*((5.92,) if J.ONE else ()), 6.62, 7.4, 8.2, 9.0, 9.8, 10.6, 11.4, 12.2, 13.0):
        a = lin(x, [6, 9, 14], [.42, .36, .30]); seam('top', [(x, .0 if x < 9.6 else .14), (x, 1.24)], 150); rivets('top', [(x, .05 if x < 9.6 else .17), (x, 1.20)]); seam('side', [(x, .10), (x, a + .30)]); rivets('side', [(x, .13), (x, a + .27)])
    for y in (.40, .82):
        q = [(x, y) for x in (6.7, 9.0, 11.2, 13.5)]; seam('top', q, 150); rivets('top', q)
    grille('top', 6.40, 6.50, .10, .34); grille('top', 6.53, 6.63, .10, .34)
    for x0, x1, a, b in ((6.80, 7.25, .08, .32), (7.55, 8.05, .48, .74), (8.35, 8.85, .48, .74), (8.35, 8.85, .08, .32), (9.15, 9.65, .48, .74), (9.95, 10.45, .90, 1.16), (10.75, 11.25, .48, .74), (11.55, 12.05, .48, .74), (12.35, 12.85, .48, .74), (12.35, 12.85, .88, 1.12), (11.55, 12.05, .90, 1.16)):
        panel('top', x0, x1, a, b)
    grille('top', 11.0, 11.35, .92, 1.08)
    # intakes and trunk
    for m, a, b in (('side', -.95, .05), ('bot', .30, 1.2)):
        line(m, [(J.LIP + .10, a), (J.LIP + .10, b)], 'groove', .010); line(m, [(J.LIP + .05, a), (J.LIP + .05, b)], 'seal', .03)
    for x in (6.1, 6.8, 10.1, 10.8, 11.5, 12.2, 12.9):
        seam('side', [(x, -.80), (x, -.10)]); seam('bot', [(x, .05), (x, 1.30)]); rivets('bot', [(x, .08), (x, 1.26)])
    seam('bot', [(5.6, .05), (7.5, .05)]); seam('bot', [(9.7, .50), (13.5, .50)]); rivets('bot', [(9.7, .50), (13.5, .50)]); seam('bot', [(6.0, .62), (7.4, .62)])
    for x0, x1, a, b in ((6.25, 6.70, .70, .96), (6.95, 7.35, .72, 1.0), (10.25, 10.70, .62, .90), (10.95, 11.40, .62, .90), (11.65, 12.10, .62, .90), (12.30, 12.80, .62, .90), (10.25, 10.70, .16, .40), (11.65, 12.10, .16, .40), (12.30, 12.80, .16, .40)):
        panel('bot', x0, x1, a, b)
    grille('bot', 10.95, 11.30, .18, .34)
    b0, b1, b2 = 7.50, 9.015, 9.64; line('bot', [(b0, .631), (b2, .631), (b2, 1.37), (b0, 1.37)], 'seal', .05, 255, True); line('bot', [(b1, .631), (b1, 1.37)], 'seal', .04)
    line('bot', [(2.90, 0), (2.90, .285), (5.115, .285), (5.115, 0)], 'seal', .05, 255); line('bot', [(4.255, 0), (4.255, .285)], 'seal', .04)
    for m in ('top', 'bot', 'side'):                                                    # bare metal round the engines
        a, b = (-.8, .30) if m == 'side' else (0, 1.15); poly(m, 'metal', [(13.36, a), (13.9, a), (13.9, b), (13.36, b)], 200); line(m, [(13.36, a), (13.36, b)], 'seal', .04); line(m, [(13.36, a), (13.36, b)], 'groove', .012)
    C_ = lambda a, x: tuple(q + d for q, d in zip(J.fore(a, x, 1)[:2], J.FORE_AT))
    # wing
    LE, TE = J.wing_le, J.wing_te
    H = lambda y: J.hle(y) if y >= J.SLAT0 else LE(y) + .10
    S = lambda t, y: (H(y) + (J.hte(y) - H(y)) * t, y)
    for m in ('top', 'bot'):
        for y in (1.86, 2.45, 3.05, 3.36, 3.95, 4.55):
            seam(m, [S(.02, y), S(.985, y)], 140); rivets(m, [S(.03, y), S(.97, y)])
        for t in (.22, .46, .70, .88):
            q = [S(t, y) for y in ls(1.78, 5.2, 9)]; seam(m, q, 130); rivets(m, q[::2])
        for e, a in ((H, 1.87), (J.hte, 1.40)):
            line(m, [(e(y), y) for y in ls(a, 5.24, 9)], 'seal', .05, 200)
        for y in ls(1.5, 5.1, 7):
            rivets(m, [(J.hte(y) + .06, y), (TE(y) - .05, y)])
        for y in (2.4, 2.95, 4.0, 4.6):
            seam(m, [(LE(y) + .04, y), (H(y) - .03, y)], 110)
        poly(m, 'band', [(LE(y) - .02, y) for y in ls(1.75, 5.27, 12)] + [(LE(y) + .070, y) for y in ls(5.27, 1.75, 12)], 230)
        panel(m, 9.9, 10.4, 2.52, 2.92); panel(m, 10.6, 11.1, 3.45, 3.82); panel(m, 10.95, 11.4, 4.05, 4.42)
        # foreplanes
        q = [C_(a, J.fore_le(a) + .02) for a in ls(0, 1, 9)]; r_ = [C_(a, J.fore_le(a) + .07) for a in ls(1, 0, 9)]; poly(m, 'band', q + r_, 230)
        for t in (.35, .72):
            q = [C_(a, J.fore_le(a) + (J.fore_te(a) - J.fore_le(a)) * t) for a in ls(.08, .92, 6)]; seam(m, q, 130); rivets(m, q)
        for a in (.33, .66):
            q = [C_(a, J.fore_le(a) + (J.fore_te(a) - J.fore_le(a)) * t) for t in (.12, .95)]; seam(m, q, 120)
    # fin
    G = lambda t, z: (J.fin_le(z) + (J.fin_hinge(z) - J.fin_le(z)) * t, z); top = J.RUD1
    for t in (.14, .40, .70):
        q = [G(t, z) for z in ls(.85, top - .02, 6)]; seam('fin', q, 150); rivets('fin', q[::2])
    for z in (.85, 1.25, 1.65, 2.05, top):
        seam('fin', [G(.03, z), G(.99, z)], 150); rivets('fin', [G(.05, z), G(.97, z)])
    line('fin', [(J.fin_hinge(z), z) for z in ls(J.RUD0, top, 5)], 'seal', .05, 210); line('fin', [(J.fin_hinge(top), top), (J.fin_te(top), top)], 'seal', .04)
    for z in ls(.8, top - .15, 6):
        rivets('fin', [(J.fin_hinge(z) + .05, z), (J.fin_te(z) - .05, z)])
    poly('fin', 'radome', [(J.fin_le(2.78), 2.78), (16.5, 2.78), (16.5, 3.3), (J.fin_le(3.1), 3.3)], 230)
    poly('fin', 'band', [(J.fin_le(z) - .02, z) for z in ls(.75, 2.75, 8)] + [(J.fin_le(z) + .07, z) for z in ls(2.75, .75, 8)], 230)
    panel('fin', 12.2, 12.6, .95, 1.17)


def gripen_lines():
    foot, up = (lambda x: float(J.SIDE(x)[0, 1])), lambda x: float(J.TOP(x)[0, 1])
    for m, a, b in (('top', 0, .9), ('bot', 0, .9), ('side', -1.2, 1.3)):
        poly(m, 'radome', [(-1, a), (1.72, a), (1.72, b), (-1, b)])
    ring_seam(1.72, .36, -.42, .15, .40)
    # nose and cockpit sides
    for x in (2.02, 2.45, 2.95, 3.55, 4.05):
        z = foot(x) if x > 2.1 else up(x); w = .30; seam('side', [(x, -.48), (x, z - .02)]); rivets('side', [(x, -.45), (x, z - .05)]); a = .02 if x < 3.0 else .23; seam('bot', [(x, a), (x, w)])
    q = [(1.74, .02), (2.6, .08), (3.4, .12), (4.15, .14)]; seam('side', q); rivets('side', q)
    q = [(2.2, foot(2.2) - .05), (3.0, foot(3.0) - .06), (4.2, foot(4.2) - .06), (5.1, foot(5.1) - .05), (5.9, .39)]; seam('side', q); rivets('side', q)
    for x0, x1, a, b in ((1.84, 2.36, -.22, -.04), (2.10, 2.38, .08, .20), (2.52, 2.88, -.30, -.12), (2.52, 2.88, .12, .26), (3.05, 3.48, -.32, -.10), (3.05, 3.48, .16, .30), (3.62, 3.98, -.36, -.12), (3.62, 3.98, .16, .32)):
        panel('side', x0, x1, a, b)
    line('side', [(3.22, -.06), (3.22, .08), (3.50, .08), (3.50, -.06)], 'groove', .012, 255, True)      # steps
    # spine and trunk
    for x in (5.60, 6.60, 7.35, 8.10, 8.85, 9.60, 10.35, 11.10, 11.80, 12.40):
        a = lin(x, [5.5, 9, 13], [.42, .34, .20]); w = lin(x, [5.5, 7.2, 11.9, 12.5], [.92, 1.30, .93, .70]); seam('top', [(x, .04 if x < 10.5 else .20), (x, w)], 150); rivets('top', [(x, .08 if x < 10.5 else .23), (x, w - .04)]); seam('side', [(x, .06), (x, a + .30)]); rivets('side', [(x, .09), (x, a + .27)])
    for y0, y1 in ((.16, .20), (.52, .50), (.80, .74)):
        q = [(x, lin(x, [6.0, 11.8], [y0, y1])) for x in (6.2, 8.0, 10.0, 11.8)]; seam('top', q, 150); rivets('top', q)
    for x0, x1, a, b in ((6.75, 7.15, .24, .44), (7.55, 7.95, .58, .74), (8.25, 8.72, .24, .44), (9.05, 9.45, .56, .72), (9.75, 10.2, .26, .44), (10.55, 10.95, .56, .70), (11.25, 11.65, .56, .72)):
        panel('top', x0, x1, a, b)
    grille('top', 8.98, 9.30, .24, .42); grille('top', 5.75, 6.00, .56, .76)
    # intakes and underside
    for m, a, b in (('side', -.60, .30), ('bot', .52, 1.1), ('top', .56, 1.1)):
        line(m, [(J.LIP + .22, a), (J.LIP + .22, b)], 'groove', .010); line(m, [(J.LIP + .10, a), (J.LIP + .10, b)], 'seal', .05)
    for x in (4.95, 5.62, 6.30):
        seam('side', [(x, -.60), (x, .04)]); rivets('side', [(x, -.56), (x, .0)]); seam('bot', [(x, .22), (x, .92)]); rivets('bot', [(x, .25), (x, .88)])
    for x in (6.86, 9.10, 9.75, 10.45, 11.15, 11.92, 12.55, 13.15):
        w = lin(x, [6.5, 9, 11.9, 13.7], [.9, 1.5, .92, .46]); seam('bot', [(x, .03), (x, w)]); rivets('bot', [(x, .06), (x, w - .04)])
    for y0, y1 in ((.22, .20), (.60, .56), (.84, .80)):
        q = [(x, lin(x, [9, 12], [y0, y1])) for x in (9.0, 10.5, 11.9)]; seam('bot', q); rivets('bot', q)
    for x0, x1, a, b in ((4.45, 4.80, .60, .86), (5.05, 5.50, .60, .88), (5.75, 6.18, .60, .86), (9.25, 9.62, .28, .50), (9.90, 10.32, .28, .50), (10.60, 11.02, .28, .50), (11.28, 11.78, .28, .48), (12.05, 12.42, .10, .34), (12.05, 12.42, .42, .66), (12.66, 13.04, .10, .32)):
        panel('bot', x0, x1, a, b)
    grille('bot', 6.40, 6.68, .56, .76)
    line('bot', [(J.BN0, 0), (J.BN0, J.NW), (J.BN2, J.NW), (J.BN2, 0)], 'seal', .04, 255); line('bot', [(J.BN1, 0), (J.BN1, J.NW)], 'seal', .035)
    for q in (J.OUTER, J.INNER, J.REARD):
        line('bot', q, 'seal', .04, 220, True)
    q = [(12.82, -.02), (13.42, .0), (13.46, .13), (12.86, .13)]; line('side', q, 'seal', .035, 230, True); line('side', q, 'groove', .010, 255, True)      # airbrake
    for m in ('top', 'bot', 'side'):                                                    # bare metal ahead of the nozzle
        a, b = (-.8, .40) if m == 'side' else (0, .60); poly(m, 'metal', [(13.60, a), (13.9, a), (13.9, b), (13.60, b)], 200); line(m, [(13.60, a), (13.60, b)], 'seal', .04); line(m, [(13.60, a), (13.60, b)], 'groove', .012)
    C_ = lambda a, x: tuple(q + d for q, d in zip(J.fore(a, x, 1)[:2], J.FORE_AT))
    # wing
    LE, TE = J.wing_le, J.wing_te
    H = lambda y: J.hle(y) if J.SLAT0 <= y <= J.SLAT1 else LE(y) + .10
    S = lambda t, y: (H(y) + (J.hte(y) - H(y)) * t, y)
    for m in ('top', 'bot'):
        for y in (1.62, 2.10, 2.60, 3.085, 3.60):
            seam(m, [S(.02, y), S(.985, y)], 140); rivets(m, [S(.03, y), S(.97, y)])
        for t in (.24, .50, .76):
            q = [S(t, y) for y in ls(1.45, 4.05, 9)]; seam(m, q, 130); rivets(m, q[::2])
        for e, a, b in ((H, J.SLAT0, J.SLAT1), (J.hte, 1.0, 4.06)):
            line(m, [(e(y), y) for y in ls(a, b, 9)], 'seal', .05, 200)
        for y in ls(1.1, 3.95, 7):
            rivets(m, [(J.hte(y) + .06, y), (TE(y) - .05, y)])
        for y in (2.2, 2.65, 3.4):
            seam(m, [(LE(y) + .03, y), (H(y) - .03, y)], 110)
        poly(m, 'band', [(LE(y) - .02, y) for y in ls(1.45, 4.1, 12)] + [(LE(y) + .060, y) for y in ls(4.1, 1.45, 12)], 230)
        panel(m, 9.35, 9.75, 1.72, 2.02); panel(m, 9.75, 10.15, 2.70, 3.0); panel(m, 10.15, 10.5, 3.28, 3.52)
        # canards
        q = [C_(a, J.fore_le(a) + .02) for a in ls(0, 1, 9)]; r_ = [C_(a, J.fore_le(a) + .06) for a in ls(1, 0, 9)]; poly(m, 'band', q + r_, 230)
        for t in (.35, .72):
            q = [C_(a, J.fore_le(a) + (J.fore_te(a) - J.fore_le(a)) * t) for a in ls(.08, .92, 6)]; seam(m, q, 130); rivets(m, q)
        for a in (.33, .66):
            q = [C_(a, J.fore_le(a) + (J.fore_te(a) - J.fore_le(a)) * t) for t in (.12, .95)]; seam(m, q, 120)
    # fin
    G = lambda t, z: (J.fin_le(z) + (J.fin_hinge(z) - J.fin_le(z)) * t, z); top = J.RUD1
    for t in (.18, .45, .73):
        q = [G(t, z) for z in ls(.72, top - .02, 6)]; seam('fin', q, 150); rivets('fin', q[::2])
    for z in (.72, 1.02, 1.34, top):
        seam('fin', [G(.03, z), G(.99, z)], 150); rivets('fin', [G(.05, z), G(.97, z)])
    line('fin', [(J.fin_hinge(z), z) for z in ls(J.RUD0, top, 5)], 'seal', .05, 210); line('fin', [(J.fin_hinge(top), top), (J.fin_te(top), top)], 'seal', .04)
    for z in ls(.7, top - .12, 6):
        rivets('fin', [(J.fin_hinge(z) + .05, z), (J.fin_te(z) - .05, z)])
    poly('fin', 'radome', [(J.fin_le(2.02), 2.02), (16, 2.02), (16, 2.6), (J.fin_le(2.4), 2.6)], 230)
    poly('fin', 'band', [(J.fin_le(z) - .02, z) for z in ls(.65, 1.84, 8)] + [(J.fin_le(z) + .06, z) for z in ls(1.84, .65, 8)], 230)
    panel('fin', 11.75, 12.1, .80, .96)


def comanche_lines():
    S = J.F; h_ = lambda k, x: float(S.LINES[k][1](x))
    joint = lambda m, q, v=190: (seam(m, q, v), rivets(m, q))
    # frames of the windows: bolts all round
    for w in J.WINDOWS.values():
        q = J.rounded(w, -.012, .06); rivets('side', q, .042, .012, .0045, True); line('side', J.rounded(w, -.038, .07), 'groove', .009, 230, True)
    rivets('top', J.SHIELD[1:-1], .045, .016); line('top', [(1.06, .13), (1.39, .285), (3.62, .312)], 'groove', .008, 200)
    # nose
    joint('side', [(.51, h_(3, .51)), (1.0, h_(1, 1.0) + .02)]); joint('side', [(.51, h_(3, .51)), (.72, -.47)])
    joint('top', [(.70, 0), (.70, .20)]); joint('side', [(1.36, .70), (1.08, .06)]); joint('side', [(1.08, .02), (1.32, -.49)])
    panel('side', .62, .98, .16, .40, .03); panel('side', 1.52, 1.86, -.32, -.08, .03); panel('side', 1.22, 1.44, .12, .30, .03)
    # crew doors and the long joints of the flank
    q = [(2.40, .43), (2.40, -.10), (2.52, -.22), (3.06, -.02), (3.36, .19), (3.42, .34), (3.05, .47)]; seam('side', q, 230); rivets('side', q, .06, .02)
    q = [(1.62, .30), (1.50, .10), (1.72, -.05), (2.30, .00), (2.33, .40)]; seam('side', q, 200)
    poly('side', 'dark', [(2.62, .505), (2.70, .505), (2.98, .27), (2.93, .25)], 190)                   # hand hold under the rear window
    for x in (4.55, 5.55):
        line('side', [(x, .17), (x + .28, .16)], 'dark', .030, 220)                                      # latches above the bay
    line('side', [(S.STATIONS[0], 0), *[(x, h_(3, x) + .012) for x in ls(.6, 9.9, 30)]], 'seal', .020, 130)
    # engine cowling: its lower edge is an open joint
    q = [(3.69, 1.42), (3.80, 1.08), (3.60, .70), (4.6, .57), (6.26, .355), (7.05, .52)]; line('side', q, 'groove', .022); line('side', q, 'seal', .05, 170); rivets('side', [(a, b + .05) for a, b in q[2:]])
    joint('side', [(5.42, .52), (5.60, 1.18)]); joint('side', [(6.26, .36), (6.42, 1.12)]); joint('side', [(4.35, .60), (4.30, .80)])
    joint('side', [(4.15, 1.12), (5.8, 1.10)]); joint('side', [(3.72, 1.50), (5.75, 1.49)]); joint('side', [(4.45, 1.12), (4.42, 1.80)]); joint('side', [(5.18, 1.12), (5.08, 1.80)])
    for x0, x1, z0, z1 in ((5.28, 5.52, 1.17, 1.32), (5.72, 5.88, 1.14, 1.26), (5.58, 5.67, .90, .98)):  # small vents
        poly('side', 'dark', [(x0, z0), (x1, z0 - .02), (x1 - .03, z1 - .02), (x0 - .03, z1)]); line('side', [(x0, z0), (x1, z0 - .02), (x1 - .03, z1 - .02), (x0 - .03, z1)], 'groove', .012, 255, True)
    poly('side', 'dark', [(3.98, 1.62), (4.55, 1.64), (4.62, 1.73), (4.05, 1.73)]); line('side', [(3.98, 1.62), (4.55, 1.64), (4.62, 1.73), (4.05, 1.73)], 'groove', .012, 255, True)
    # doors
    for q in (J.BAY, J.GEAR):
        line('side', q, 'seal', .05, 230, True)
    rivets('side', J.BAY, .06, .028, close=True)
    q = [(5.78, .05), (6.60, -.05), (7.05, -.50), (5.80, -.50)]; seam('side', q, 210, True); rivets('side', q, .06, .025, close=True)
    # tail boom
    for x in (7.05, 7.95, 8.9, 9.75):
        joint('side', [(x, h_(3, x) + .03), (x, h_(1, x))]); joint('side', [(x, h_(4, x) - .02), (x, h_(5, x) + .02)])
    panel('side', 8.05, 8.55, -.50, -.34, .03); panel('side', 9.0, 9.45, -.52, -.33, .03); panel('side', 7.25, 7.75, -.52, -.24, .03)
    joint('side', [(7.05, .60), (9.9, .24)], 150)
    # housing of the tail rotor, fin
    ring = lambda k: [(S.FAN[0] + math.cos(a) * (.775 + (S.rim(a) - .775) * k), .1 + (S.FAN[2] + math.sin(a) * (.775 + (S.rim(a) - .775) * k) - .1) * math.cos(S.CANT)) for a in ls(-math.pi, math.pi, 73)]
    joint('side', ring(.10)); joint('side', ring(.62), 150)
    for a in (-2.2, -1.45, -.75, -.12, .55, 1.15, 1.75):
        c, s_ = math.cos(a), math.sin(a); r = S.rim(a); p = lambda r: (S.FAN[0] + c * r, .1 + (S.FAN[2] + s_ * r - .1) * math.cos(S.CANT)); joint('side', [p(.85), p(r - .03)], 170)
    f = lambda t, z: (lambda k: ((10.50 + 1.26 * k) * (1 - t) + (12.06 + .60 * k) * t, z))((z - .92) / 1.24)
    for t in (.16, .62):
        joint('side', [f(t, 1.12), f(t, 2.08)], 170)
    for z in (1.18, 1.62, 1.95):
        joint('side', [f(.03, z), f(.97, z)], 170)
    # above and below
    for x in (6.45, 7.05, 7.95, 8.9):
        joint('top', [(x, 0), (x, float(S.ROOF[0](x)))])
    for x in (1.0, 2.0, 2.4, 3.5, 3.6, 4.6, 5.70, 6.5, 7.3, 8.2, 9.1):
        joint('bot', [(x, 0), (x, float(S.EDGE[0](x)))], 170)
    joint('bot', [(1.0, .30), (5.7, .42)]); joint('bot', [(5.7, .42), (9.0, .11)])
    for x0, x1 in ((4.0, 4.5), (4.75, 5.3), (6.0, 6.4)):
        panel('bot', x0, x1, .08, .34)
    line('bot', [(J.TX0, 0), (J.TX0, J.TW), (J.TX1, J.TW), (J.TX1, 0)], 'seal', .035); line('bot', [(J.TX0, 0), (J.TX1, 0)], 'groove', .012)
    line('bot', [(1.24, 0), (1.24, .33)], 'groove', .016); panel('bot', 1.6, 2.2, .04, .24)
    for y in (.45, .95):
        joint('top', [(11.92, y), (12.58, y)], 150)


def v22_lines():
    S = J.F; F_, P_ = S.fin_front, S.PIVOT
    joint = lambda m, q, v=170: (seam(m, q, v), rivets(m, q, .075))
    up = lambda x: S.row(x)[S.COUNT[0] + 6][2]; dn = lambda x: S.row(x)[-13][2]
    # frames round the windows and doors
    for w, r_ in ((J.SIDE_W, .05), (J.QUARTER, .045), (J.CHIN_W, .03)):
        rivets('side', J.rounded(w, -.035, r_ + .03), .055, .0, .0055, True)
    line('side', [(1.25, -.235), (1.90, -.30), (2.66, -.36), (2.91, .56)], 'groove', .009, 230); line('top', [(1.255, 0), (1.255, .88)], 'seal', .03, 200)
    for q in (J.SHIELD, J.ROOF_W):
        rivets('top', J.rounded(q, -.035, .06), .055, .0, .0055, True)
    for x, z in J.CABIN_W:
        seam('side', J.rounded([(x - .30, z - .31), (x + .30, z - .31), (x + .30, z + .31), (x - .30, z + .31)], 0, .09), 230, True); rivets('side', J.rounded([(x - .27, z - .28), (x + .27, z - .28), (x + .27, z + .28), (x - .27, z + .28)], 0, .07), .06, .0, .005, True)
    # joints round the body, and along it
    for x in (.46, 1.02, 3.18, 4.72, 6.55, 7.95, 10.6, 11.9, 13.3, 14.5, 15.25):
        q = [(x, z) for z in ls(dn(x), up(x), 5)]; joint('side', q); w = S.half(x, up(x))
        joint('top', [(x, 0), (x, w + .02)]); joint('bot', [(x, 0), (x, min(2.2, S.half(x, dn(x)) + .02))])
    for z0, z1, a, b in ((.70, .70, 3.2, 14.6), (-.62, -.62, 3.2, 8.2), (-1.06, -1.06, 1.2, 8.2), (.30, .52, 9.3, 14.8), (-.62, -.30, 10.1, 12.3)):
        joint('side', [(a, z0), (b, z1)], 130)
    for y in (.45, .95):
        joint('top', [(3.1, y), (5.4, y)], 130); joint('top', [(8.8, y), (15.2, y - .08)], 130)
    line('side', [(4.75, -.27), (6.5, -.25), (8.6, -.24), (9.2, -.06), (10.2, .14), (11.7, .17), (12.5, .10)], 'seal', .028, 180)
    for x0, x1, z0, z1 in ((1.55, 1.95, -1.12, -.80), (2.05, 2.45, -1.05, -.80), (2.62, 3.0, -1.2, -.9), (5.1, 5.6, -1.0, -.72), (6.7, 7.1, -.9, -.66), (7.2, 7.5, -.55, -.38), (10.2, 10.85, -.65, -.12), (11.0, 11.25, -.42, -.12), (10.25, 10.85, -.95, -.75), (12.7, 13.2, .2, .5)):
        panel('side', x0, x1, z0, z1, .04)
    grille('side', 11.35, 11.62, -.45, -.15); grille('side', 10.95, 11.25, -.40, -.14)
    for x0, x1, y0, y1 in ((3.3, 3.7, .1, .38), (3.8, 4.1, .55, .85), (6.55, 6.95, .15, .55), (7.2, 7.9, .1, .8), (9.75, 10.4, 0, .33), (11.35, 11.9, .1, .5), (13.0, 13.6, 0, .33)):
        panel('top', x0, x1, y0, y1, .05)
    line('top', [(8.45, 0), (8.62, .5), (8.70, .95)], 'groove', .014); line('top', [(5.15, 0), (5.25, .6), (5.5, .95)], 'groove', .010)
    # belly: wheel bay, ramp, hatches
    n0, n1, nw = J.NOSE; line('bot', [(n0, 0), (n0, nw), (n1, nw), (n1, 0)], 'seal', .04); line('bot', [(n0, 0), (n1, 0)], 'groove', .014)
    a, b, c, w = J.RAMP; line('bot', [(a, 0), (a, w), (c, w - .04), (c, 0)], 'seal', .05); line('bot', [(b, 0), (b, w)], 'groove', .014); line('bot', [(J.MAIN[0], J.MAIN[2]), (J.MAIN[1], J.MAIN[2])], 'seal', .04)
    for x0, x1, y0, y1 in ((2.8, 3.4, .1, .5), (4.1, 5.0, 0, .45), (5.4, 6.2, .1, .6), (6.7, 7.5, .1, .6), (8.4, 9.4, .1, .55), (6.8, 7.5, .9, 1.4)):
        panel('bot', x0, x1, y0, y1)
    joint('bot', [(1.2, .72), (10.4, .86)], 130)
    # wing: ice strip, spars, ribs, flaps
    le, te, hi = S.wing_le, S.wing_te, S.hinge
    for m in ('top', 'wbot'):
        for t in (.17, .52, .86):
            joint(m, [(le(y) + (hi(y) - le(y)) * t, y) for y in ls(1.25, 6.45, 6)], 140)
        for y in (1.9, 2.7, 3.5, 4.3, 5.1, 5.9):
            joint(m, [(le(y) + .12, y), (hi(y) - .02, y)], 110)
        line(m, [(hi(y), y) for y in (1.25, 6.4)], 'seal', .05, 160); line(m, [(hi(S.SPLIT), S.SPLIT), (te(S.SPLIT), S.SPLIT)], 'groove', .016)
        for y0, y1 in ((2.0, 2.6), (3.6, 4.2), (5.2, 5.8)):
            panel(m, le(y0) + .55, le(y0) + 1.05, y0 + .08, y1 - .08)
        for y0, y1 in ((1.36, S.SPLIT - .02), (S.SPLIT + .02, 6.3)):
            for y in ls(y0, y1, 5)[1:-1]:
                rivets(m, [(hi(y) + .05, y), (te(y) - .04, y)], .06)
    for m in ('top', 'bot'):
        e = S.PLANE; joint(m, [(e[0] + .35, 0), (e[0] + .35, 2.7)], 130); joint(m, [(16.4, 0), (16.4, 2.7)], 130); line(m, [(16.98, 1.0), (16.98, 2.72)], 'seal', .05, 160)
        for y in (1.02, 1.6, 2.2):
            joint(m, [(e[0] + .06, y), (16.95, y)], 110)
    # fins
    bk = S.fin_back; line('fin', [(17.08, 1.76), (17.20, 3.33)], 'seal', .05, 170)
    for z in (.45, .87, 1.4, 1.76, 2.3, 2.85, 3.33):
        joint('fin', [(F_(z) + .05, z), ((17.08 + (z - 1.76) * .076 if z > 1.7 else bk(z)) - .03, z)], 130)
    joint('fin', [(F_(.3) + .30, .3), (F_(.87) + .32, .87), (F_(3.4) + .28, 3.4)], 140); joint('fin', [(16.55, .1), (16.75, 1.76), (16.98, 3.33)], 120); panel('fin', 16.88, 17.02, 2.85, 3.2, .02, False)
    # nacelles: rings, long seams, doors, and the dark V that shows the crew which way the blades lie
    X_ = lambda a: P_[0] - a; Z_ = lambda b: P_[2] - b
    for m in ('nacO', 'nacI'):
        for a, b0, b1 in ((1.86, -.52, .52), (1.18, -.52, 1.30), (.98, -.52, .62), (.05, -.52, 1.30), (-1.05, -.30, 1.30), (-1.50, -.12, 1.18), (-.55, .1, 1.3)):
            joint(m, [(X_(a), Z_(b0)), (X_(a), Z_(b1))], 140)
        line(m, [(X_(1.60), Z_(.42)), (X_(-1.05), Z_(.42))], 'dark', .035, 120); joint(m, [(X_(1.05), Z_(.74)), (X_(-1.0), Z_(.74))]); joint(m, [(X_(2.1), Z_(.05)), (X_(-1.0), Z_(.05))], 120); line(m, [(X_(1.2), Z_(.86)), (X_(.1), Z_(.86))], 'groove', .016)
        panel(m, X_(-1.55), X_(-2.32), Z_(1.08), Z_(.18), .06); line(m, [(X_(-1.52), Z_(.18)), (X_(-1.52), Z_(.86))], 'dark', .05, 230)
        for a, b in ((.95, 1.05), (.35, .15), (-.35, .18), (-.75, .95), (.7, -.25)):
            panel(m, X_(a + .12), X_(a - .12), Z_(b + .10), Z_(b - .10), .04, False)
        for a in (.75, .25, -.25, -.7):
            line(m, [(X_(a), Z_(.28)), (X_(a), Z_(.36))], 'dark', .03, 190)
        for q in ([(1.56, .50), (.52, .72)], [(1.56, .94), (.52, .72)], [(1.56, .62), (.80, .72)], [(1.56, .82), (.80, .72)]):
            line(m, [(X_(a), Z_(b)) for a, b in q], 'dark', .045, 105)
        grille(m, X_(1.22), X_(1.08), Z_(1.24), Z_(1.10))
    for m in ('nacT', 'nacB'):
        for a in (1.86, 1.18, .05, -1.05, -1.5):
            joint(m, [(X_(a), 6.62), (X_(a), 7.58)], 140)
        for y in (6.85, 7.35):
            joint(m, [(X_(1.1), y), (X_(-1.45), y)], 120)
        for a in (.6, -.5):
            panel(m, X_(a + .25), X_(a - .25), 6.92, 7.28)


def noise(cx, cy, seed, octaves=1, size=N):
    out = np.zeros((size, size), np.float32)
    r = np.random.default_rng(seed)
    amp = 1.
    for _ in range(octaves):
        a = (r.random((max(2, cy), max(2, cx))) * 255).astype(np.uint8)
        out += amp * (np.asarray(Image.fromarray(a).resize((size, size), Image.BICUBIC), np.float32) / 255 - .5)
        cx, cy, amp = cx * 2, cy * 2, amp * .5
    return out


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


M = 1024                                                 # paint scheme is worked out coarsely, then enlarged
px = (np.arange(M) + .5) / M * A.ATLAS
VV, UU = np.meshgrid(px, px, indexing='ij')
XX = UU - .05
row_of = np.full((M, M), '', dtype='U4')
R = A.rows
row_of[(VV >= R['top']) & (VV < R['top'] + A.half + .04)] = 'top'
if A.right:
    row_of[(VV >= R['topR'] - .02) & (VV < R['topR'] + A.half + .02)] = 'topR'
row_of[(VV >= R['bot'] - .02) & (VV < R['bot'] + A.half + .02)] = 'bot'
row_of[VV >= R['side'] - .02] = 'side'
x0, z0, y0 = A.fin_at
FIN = np.zeros((M, M), bool)
FZ = np.zeros((M, M), np.float32); FX = np.zeros((M, M), np.float32)
fin_len, fin_high = {'f15': (3.55, 3.32), 'f16': (5.7, 2.90), 'su35': (4.3, 3.9), 'su57': (4.2, 2.75), 'f35b': (3.85, 2.25), 'yf23': (4.6, 2.4), 'j50': (.01, .01), 'fa18f': (4.3, 2.7), 'av8b': (3.1, 1.9), 'typhoon': (5.0, 3.06), 'rafale': (5.6, 2.75), 'gripen': (4.4, 2.55), 'comanche': (.01, .01), 'v22': (2.52, 3.64)}[JET]
for m in ('fin', 'finR'):
    top = R[A.fin_rows[m]] + y0
    box_ = (VV < top + .06) & (VV > top - fin_high) & (UU < fin_len)
    FIN |= box_
    FZ[box_] = (z0 + top - VV)[box_]; FX[box_] = (UU + x0 - .06)[box_]


def value(x, y, seed, scale):
    """Smooth noise sampled anywhere on the jet, so patches run across the seams of the sheet."""
    r = np.random.default_rng(seed).random((64, 64)).astype(np.float32)
    u, v = x / scale + 20, y / scale + 20
    i, j = np.floor(u).astype(int), np.floor(v).astype(int)
    a, b = smooth(u - i), smooth(v - j)
    g = lambda p, q: r[p % 64, q % 64]
    return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b


def big(a):
    im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).resize((N, N), Image.NEAREST if JET == 'su57' else Image.BICUBIC)
    return np.asarray(im, np.float32) / 255


is_top, is_side = np.isin(row_of, ('top', 'topR')) & ~FIN, row_of == 'side'
is_bot = (row_of == 'bot') & ~FIN
SY = np.where(row_of == 'topR', -(VV - A.rows['topR']), VV - R['top']).astype(np.float32)
SZ = (R['side'] + A.z_top - VV).astype(np.float32)
C = lambda *c: np.array(c, np.float32)


def skin_height():
    """Height of the upper skin over the top view, and distance out over the side view, read off the jet's own sections."""
    from hull import sections
    end = (J.REAR if JET in ('f15', 'su35') else J.BOOM_END if RAF else J.TAIL if GRI else J.STING_END if EURO else J.END) - .01
    xs = np.linspace(.02, end, 700 if JET in ('f15', 'f16', 'su35') else 150)
    if JET in ('yf23', 'j50', 'av8b'):
        rows = []
        for x in xs:
            y = np.linspace(0, J.edge(x), 60); rows.append(np.c_[y, np.minimum.accumulate(np.ravel(J.upper(x, y)))])
        return heights(xs, end, rows)
    if EURO:
        rows = []
        for x in xs:
            q = J.outline(min(x, J.TAIL - .01)).copy(); q[:, 0] = np.maximum.accumulate(q[:, 0]); q[:, 1] = np.minimum.accumulate(q[:, 1]); rows.append(q)
        return heights(xs, end, rows)
    if JET == 'fa18f':
        rows = [np.c_[np.maximum.accumulate(p[:, 0]), np.minimum.accumulate(p[:, 1])] for p in map(J.upper, xs)]
        return heights(xs, end, rows)
    if JET in ('f15', 'f16', 'su35'):
        rows = []
        for x in xs:
            q = J.outline(min(x, J.TAIL - .01) if JET == 'f16' else x); q[:, 0] = np.maximum.accumulate(q[:, 0]); rows.append(q)
        return heights(xs, end, rows)
    ref = {'su57': (3.4, -1.15, 1.85, lambda x: J.chine(x)), 'f35b': (2.6, -1.3, 1.5, lambda x: J.mark(x))}[JET]
    rows = [np.array(r)[:27, 1:] for r in sections(xs, J.field, ref[0], ref[1], ref[2], 26, 8, ref[3])]
    return heights(xs, end, rows)


def heights(xs, end, rows):
    n, k = len(xs) - 1, 899 if len(xs) > 150 else 199                    # finer where a colour's edge runs along a shallow surface
    ty, tz = np.linspace(0, A.half, k + 1), np.linspace(-1.3, 2.2, k + 1)
    top = np.array([np.interp(ty, r[:, 0], r[:, 1]) for r in rows], np.float32)
    out = np.array([np.interp(tz, r[::-1, 1], r[::-1, 0]) for r in rows], np.float32)
    pick = lambda T, a, b: T[np.clip(((XX - .02) / (end - .02) * n).round().astype(int), 0, n), np.clip(((a - b[0]) / (b[-1] - b[0]) * k).round().astype(int), 0, k)]
    return pick(top, np.abs(SY), ty), pick(out, SZ, tz)


TOPZ, SIDEY = skin_height() if JET not in ('comanche', 'v22') else (np.abs(SY) * 0 + .8, SZ * 0 + .7)
if JET == 'f15':                                         # the intakes reach forward beside the nose
    ahead = XX < J.FRONT; roof = np.vectorize(J.box_top)(np.clip(XX[0], 5.5, J.FRONT)).astype(np.float32)[None]
    TOPZ = np.where(ahead & (np.abs(SY) > .66) & (XX > 5.4), roof, TOPZ)
    SIDEY = np.where(ahead & (XX > 5.5 + .9 * np.clip(.7 - SZ, 0, 1.3)) & (SZ < roof), 1.5, SIDEY)
HZ = np.where(is_top, TOPZ, SZ)                          # height and distance out of every texel on the jet
HY = np.where(is_side, SIDEY, np.abs(SY))

if JET == 'f16':
    f16_lines()
    BASE, MIDC, DARKC, RADC = C(.500, .528, .545), C(.405, .430, .450), C(.292, .316, .340), C(.430, .450, .462)
    wob = (value(XX, HY - .8 * HZ, 3, 1.1) - .5) * .10
    J_EDGE = np.interp(XX, [5.6, 6.4], [1.24, 1.44])
    edge_ = np.where(XX < 4.6, .06 + np.clip(4.2 - XX, 0, 9) * .38, .04)          # sweeps up across the cockpit side
    dark = np.where(is_top | is_side, smooth((HZ - edge_ + wob) / .035), 0) * (XX > 2.1)
    dark = np.where(is_top & (XX > 5.6) & (HY > J_EDGE - .45), 1, dark)
    midm = np.where(is_top | FIN, 1, np.where(is_side, smooth((HZ - .10 + .10 * np.sin(XX * 1.3)) / .04), 0))
    TINT = ((MIDC, midm), (DARKC, dark))
    METALC = C(.34, .33, .325)
elif JET == 'f15':
    f15_lines()
    BASE, DARKC, RADC = C(.520, .548, .566), C(.350, .376, .400), C(.470, .492, .506)          # two greys in broad soft patches
    run = HY - .8 * (HZ - .15)
    s1, s2 = value(XX, run, 353, 2.1), value(XX, run, 365, 1.2)
    f1, f2 = value(FX, FZ, 73, 1.7), value(FX, FZ, 89, 1.1)
    n = np.where(FIN, .72 * f1 + .28 * f2, .72 * s1 + .28 * s2)
    low = np.where(is_side, smooth((HZ + .02) / .30), 1)
    TINT = ((DARKC, (is_top | is_side | FIN) * low * smooth((n - np.where(FIN, np.median(n[FIN]), .554)) / .06)),)
    METALC = C(.36, .345, .335)
elif JET == 'f35b':
    f35b_lines()
    BASE, RADC, TAPEC = C(.402, .416, .428), C(.372, .384, .395), C(.500, .512, .520)
    TINT = ()                                                           # one grey all over; the sealed joints make the pattern
    METALC = C(.34, .33, .325)
elif JET == 'yf23':
    yf23_lines()
    BASE, RADC, TAPEC = C(.225, .232, .243), C(.245, .252, .263), C(.285, .293, .304)       # charcoal, like the first prototype
    TINT = ()
    METALC = C(.30, .285, .275)
elif JET == 'fa18f':
    fa18f_lines()
    BASE, DARKC, RADC = C(.560, .585, .600), C(.440, .478, .505), C(.500, .528, .545)          # two navy greys: light below, darker and bluer above
    wob = (value(XX, HY, 353, 1.4) - .5) * .16
    TINT = ((DARKC, np.where(is_top | FIN, 1., np.where(is_side, smooth((HZ - np.interp(XX, [0, 2, 4.5, 9, 9.8, 17], [.08, .10, .16, .16, .02, .02]) + wob) / .05), 0))),)
    METALC = C(.36, .345, .335)
elif JET == 'av8b':
    av8b_lines()
    BASE, DARKC, RADC = C(.535, .560, .572), C(.262, .292, .298), C(.285, .312, .318)      # pale grey with a dark back
    y_ = np.abs(SY); le_, te_ = (np.interp(y_, np.linspace(.6, 4.7, 80), [f(v) for v in np.linspace(.6, 4.7, 80)]) for f in (J.wing_le, J.wing_te))
    wavy = (value(XX, y_, 5, 1.0) - .5) * .06
    back = np.interp(y_, [0, 2.45, 2.55, 4.3], [99, 99, 8.95, 9.35]) - XX                # the dark area ends ahead of the ailerons and runs off the flaps' rear edge
    wing_ = np.minimum(np.minimum(XX - le_ - np.interp(y_, [.9, 1.3, 4.0], [.02, .22, .34]), back), 4.05 - y_ - np.maximum(0, XX - 8.6) * .4); wing_ = np.minimum(wing_, 9.8 - XX)
    root_ = np.interp(XX, [5.0, 9.4, 9.6, 11.4], [1.2, 1.0, .60, .46]); body_ = np.minimum(np.minimum(XX - 4.98, 11.45 - XX), root_ - y_)
    dark = smooth((np.maximum(np.where(y_ > .86, wing_, -9), body_) + wavy) / .05) * is_top
    TINT = ((DARKC, dark),)
    METALC = C(.170, .160, .152)
elif JET == 'j50':
    j50_lines()
    BASE, RADC, TAPEC = C(.415, .440, .466), C(.300, .318, .340), C(.505, .532, .556)       # cool grey with a darker nose and paler edges
    TINT = ()
    METALC = C(.34, .33, .325)
elif JET == 'comanche':
    comanche_lines()
    BASE, DARKC, RADC, TAPEC = C(.352, .362, .318), C(.268, .282, .246), C(.30, .31, .28), C(.41, .42, .375)       # two worn army greens in broad patches with soft edges
    run = np.where(is_side, HZ, 1.0 + HY)
    n = .7 * value(XX, run, 353, 2.0) + .3 * value(XX, run, 365, .9)
    TINT = ((DARKC, smooth((n - .50) / .07) * .85),)
    METALC = C(.34, .33, .32)
elif JET == 'v22':
    v22_lines()
    BASE, DARKC, RADC, TAPEC = C(.470, .492, .508), C(.372, .402, .428), C(.42, .44, .455), C(.510, .532, .548)      # pale grey, a darker one on the upper sides
    NAC = (is_top | is_bot) & (XX > 12.3) & (np.abs(SY) > 2.94); wob = (value(XX, HY, 401, 1.3) - .5) * .22; patch = value(XX, np.where(is_side, SZ + 3, HY), 409, .8)
    aft = np.where((np.abs(SY) < 1.4) | is_side | is_bot, smooth((XX - 1.5 + wob * 2) / 1.1), 1.)      # both darker paints begin behind the windscreen, so the nose is one colour
    SOOT, along = C(.30, .297, .294), XX - 12.75 - 2.3                       # behind the middle of a nacelle the exhaust has browned it
    TINT = ((DARKC, np.where(NAC, .25, np.where(is_top, .9 * aft, np.where(FIN, .45, np.where(is_side, smooth((SZ - .72 + wob) / .45) * .9 * aft, 0))))), (C(.53, .548, .560), smooth((patch - .60) / .12) * .35),
            (C(.43, .415, .39), np.where(is_bot & ~NAC & ~FIN, .45 * aft, np.where(is_side, smooth((-.95 - SZ + wob) / .5) * .45 * aft, 0))), (SOOT, np.where(NAC, smooth((along - 1.0) / 2.2) * .45, 0)))
    METALC = C(.34, .33, .32)
elif RAF:
    rafale_lines()
    BASE, DARKC, RADC, TAPEC = C(.372, .398, .420), C(.332, .358, .382), C(.300, .318, .336), C(.440, .466, .486)      # one darker blue-grey all over with a darker nose cone
    wob = (value(XX, HY, 361, 1.4) - .5) * .16
    TINT = ((DARKC, np.where(is_top | FIN, 1., np.where(is_side, smooth((HZ - .10 + wob) / .30), 0))),)
    METALC = C(.335, .325, .32)
elif GRI:
    gripen_lines()
    BASE, DARKC, RADC, TAPEC = C(.470, .494, .505), C(.352, .376, .392), C(.395, .418, .432), C(.500, .524, .535)      # two greys, the darker one above; a paler edge along the joints
    wob = (value(XX, HY, 367, 1.4) - .5) * .12
    TINT = ((DARKC, np.where(is_top | FIN, 1., np.where(is_side, smooth((HZ - np.interp(XX, [0, 2.2, 4.2, 5.6, 6.8, 14], [-.24, .0, .02, -.05, -.25, -.30]) + wob) / .07), 0))),)
    METALC = C(.335, .325, .32)
elif EURO:
    typhoon_lines()
    BASE, DARKC, RADC, TAPEC = C(.512, .540, .552), C(.468, .496, .510), C(.560, .585, .592), C(.60, .625, .632)      # one pale grey all over, a shade darker above; paler nose and edges
    wob = (value(XX, HY, 353, 1.4) - .5) * .16
    TINT = ((DARKC, np.where(is_top | FIN, 1., np.where(is_side, smooth((HZ - .10 + wob) / .30), 0))),)
    METALC = C(.335, .325, .32)
elif JET == 'su57':
    su57_lines()
    BASE, MIDC, DARKC, RADC = C(.512, .518, .516), C(.420, .436, .452), C(.225, .241, .280), C(.585, .592, .588)
    snap = lambda a, k=.15: (np.floor(a / k) + .5) * k      # small bricks, longer along the body than across: dark along the middle, light at the edges and below
    out = HY
    sx, sy = snap(XX, .34), snap(np.where(is_side, 3 - HZ, np.where(row_of == 'topR', -out, out)), .125)
    n1 = .50 * value(sx, sy, 41, .95) + .50 * value(sx, sy, 47, .24)
    XB = [2.3, 3.2, 4.2, 5.5, 7, 8, 10, 13, 15, 16.2, 17.2, 18.6, 19.0]
    up_ = np.interp(sx, XB, [.10, .34, .74, .92, 1.0, 1.25, 1.85, 3.15, 3.6, 3.3, 3.2, 3.3, -3])                    # half width of the dark area from above
    m = np.where(is_top, up_ - np.abs(sy), np.where(is_side & (XX < J.XH), snap(HZ, .125) - np.interp(sx, [2.3, 3, 4, 5.5, 7, 8], [.62, .48, .34, .30, .34, .30]), -9)) / np.where(is_top, np.interp(sx, XB, [.4, .4, .4, .4, .5, .7, .9, 1.2, 1.2, 1.1, 1.1, 1, 1]), .42)
    fx, fz = snap(FX, .22), snap(FZ, .11)
    along = (fx - J.fin_le(0) - .83 * (fz - J.FZ) / J.CC) / np.maximum(.6, 3.04 - 1.07 * (fz - J.FZ) / J.CC)          # 0 at the leading edge of the fin, 1 at the trailing edge
    m = np.where(FIN, np.minimum(np.minimum(along - .16, 1.0 - along) * 6, (2.12 - fz) * 2.2), m)
    m = np.where(FIN & (fz < .66), 9, m)                  # the wedge under it
    q1 = np.where(FIN, .55 * value(fx, fz, 71, .8) + .45 * value(fx, fz, 73, .26), n1)
    edge_ = m + (q1 - .5) * 3.0
    TINT = ((DARKC, (edge_ > 0) & (FIN | (XX > 2.3))),)
    METALC = C(.168, .182, .200)
else:
    su35_lines()
    BASE, DARKC, RADC = C(.545, .640, .705), C(.262, .312, .362), C(.660, .690, .700)          # dark blue-grey above, light blue below, pale nose and fin tips
    wob = (value(XX, HY, 353, 1.3) - .5) * .07
    split_ = np.interp(XX, [2.2, 3.0, 3.8, 4.6, 5.2], [.40, .43, .44, .42, .40])                # runs along the side of the nose into the edge of the wing root
    TINT = ((DARKC, np.where(is_top | FIN, 1., np.where(is_side, np.where(XX < 8.6, smooth((HZ - split_ + wob) / .035), smooth((HZ - .33) / .02)), 0))),)
    METALC = C(.37, .355, .345)


if WEAR:
    BASE = RADC = TAPEC = C(.5, .5, .5); TINT = ()


def down(k, blur=0):
    im = IM[k].filter(ImageFilter.GaussianBlur(blur)) if blur else IM[k]
    return np.asarray(im.resize((N, N), Image.BOX), np.float32) / 255


g, s_, bd, gr, mt, dt, rd, dk = down('groove'), down('seal'), down('band', 3), down('grille'), down('metal'), down('dots'), down('radome'), down('dark', 4)
rgb = np.broadcast_to(BASE, (N, N, 3)).copy()
for col, mask in TINT:
    rgb += (col - rgb) * big(mask)[..., None]
rgb += (RADC - rgb) * rd[..., None]
rgb += (np.minimum(rgb * (1.05 if JET == 'su57' else 1.16), 1) - rgb) * bd[..., None]
# wear: blotches, streaks along the airflow, dirt gathering at joints
blot, streak, fine = noise(38, 60, 7, 3), noise(26, 620, 8, 2), noise(1300, 1300, 9)
dirt = np.clip(noise(20, 330, 21, 2) - .12, 0, 1)
clean = .55 if JET == 'v22' else .7 if JET == 'av8b' or GRI else .5 if EURO else .4 if JET in ('f35b', 'su57', 'yf23', 'j50') and not (WEAR and JET == 'su57') else 1.
rgb *= (1 + (blot * .08 + streak * .045) * clean + fine * .045)[..., None]
FINE = JET == 'su57' and not WEAR                                       # its joints are filled and painted over
halo = np.asarray(Image.fromarray((g * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(MM * .035)), np.float32) / 255
rgb *= (1 - (.16 if FINE else .60) * halo - .22 * clean * dirt)[..., None]
rgb += (rgb * 1.10 + .012 - rgb) * (s_ * (.18 if FINE else .55))[..., None]
if JET in ('f35b', 'yf23', 'j50', 'typhoon', 'rafale', 'gripen', 'comanche', 'v22'):
    rgb += (TAPEC - rgb) * (s_ * .62)[..., None]
hot = METALC + noise(70, 16, 11, 3)[..., None] * (C(.10, .085, .075) if JET == 'su57' else C(.13, .105, .08))
if JET == 'su57' and not WEAR:                                          # heat-stained bands and fasteners round the engine covers
    xx = np.arange(N) / N * A.ATLAS - .05
    hot = hot * (1 + .22 * np.sin(xx * 9.5) * np.sin(xx * 23) + .20 * (((xx * 5.2) % 1) < .10))[None, :, None] * (1 + .5 * (noise(420, 260, 31) > .33))[..., None]
if JET == 'av8b' and not WEAR:                                          # streaks along the hot air, browner patches
    hot = METALC * (1 + 0.55 * noise(24, 900, 51, 2) + .5 * noise(70, 50, 53, 2))[..., None] + np.clip(noise(60, 50, 57, 2), 0, 1)[..., None] * C(.13, .085, .045)
rgb += (hot - rgb) * mt[..., None]
rgb *= (1 - .55 * dk)[..., None]
p = np.arange(N)
gx = ((p // 5) % 2)[None, :] * ((p // 5) % 2)[:, None]
rgb *= (1 - gr * (.40 + .35 * gx))[..., None]
rgb *= (1 - (.25 if FINE else .58) * g)[..., None]
rgb *= (1 - .32 * dt)[..., None]
if CHINA and not WEAR:
    rgb += (C(.62, .10, .09) - rgb) * (down('red') * .85)[..., None]
if JET in ('f15', 'f16', 'fa18f', 'typhoon', 'rafale', 'gripen', 'v22') and not WEAR:
    rgb *= 1.17                                                         # the greys come out too dark in the game's light
if WEAR:
    sheet = np.stack([rgb[..., 1], mt, mt * 0], -1)
    Image.fromarray((np.clip(sheet, 0, 1) * 255).astype(np.uint8)).resize((2048, 2048), Image.LANCZOS).save(f'{NAME}_wear.webp', quality=62, method=6)
    sys.exit()
Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)).save(f'{NAME}_tex_base.png')
rough = .47 + noise(300, 300, 12, 2) * .09 - .05 * s_ + .18 * g + dirt * .20 + blot * .06 + .05 * rd
rough = rough * (1 - mt) + mt * (.38 + noise(40, 40, 13, 3) * .12)
met = (.30 if JET in ('f35b', 'yf23', 'j50') else .12) * (1 - mt) * (1 - rd) + .85 * mt
Image.fromarray((np.clip(rough, .2, 1) * 255).astype(np.uint8)).save(f'{NAME}_tex_rough.png')
Image.fromarray((np.clip(met, 0, 1) * 255).astype(np.uint8)).save(f'{NAME}_tex_metal.png')
h = -1.0 * g + .22 * s_ - .45 * dt - .6 * gr * gx + .05 * noise(1000, 1000, 14)
h = np.asarray(Image.fromarray(np.clip((h + 2) * 60, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(.7)), np.float32) / 60
h += noise(90, 90, 15, 2) * .5
dx, dy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * .55, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * .55
nz = 1 / np.sqrt(dx * dx + dy * dy + 1)
Image.fromarray((np.stack([-dx * nz, dy * nz, nz], -1) * 127.5 + 127.5).astype(np.uint8)).save(f'{NAME}_tex_normal.png')

# ---------------------------------------------------------------- markings
Q = 2048
dec = Image.new('RGBA', (Q, Q), (0, 0, 0, 0))
d = ImageDraw.Draw(dec)


def star(cx, cy, r, ri, fill):
    d.polygon([(cx + (r if i % 2 == 0 else ri) * math.sin(math.pi * i / 5), cy - (r if i % 2 == 0 else ri) * math.cos(math.pi * i / 5)) for i in range(10)], fill=fill)


def text(s, box, fill, stretch=True, edge=None):
    f = ImageFont.truetype(FONT, 400)
    b = f.getbbox(s)
    im = Image.new('L', (b[2] - b[0] + 8, b[3] - b[1] + 8))
    ImageDraw.Draw(im).text((4 - b[0], 4 - b[1]), s, font=f, fill=255)
    w, h_ = box[2] - box[0], box[3] - box[1]
    k = min(w / im.width, h_ / im.height)
    im = im.resize((w, h_) if stretch else (int(im.width * k), int(im.height * k)), Image.LANCZOS)
    at_ = (box[0] + (w - im.width) // 2, box[1] + (h_ - im.height) // 2)
    if edge:
        wide = Image.new('L', (im.width + 40, im.height + 40)); wide.paste(im, (20, 20)); wide = wide.filter(ImageFilter.MaxFilter(27))
        dec.paste(Image.new('RGBA', wide.size, edge), (at_[0] - 20, at_[1] - 20), wide)
    dec.paste(Image.new('RGBA', im.size, fill), at_, im)


def jet_badge(b0, ring_, back, ink):
    """The squadron badge invented for the game's F-22, recoloured."""
    c, s = (b0[0] + b0[2]) / 2, (b0[2] - b0[0]) / 492
    cy = (b0[1] + b0[3]) / 2
    for q, col in ((0, (44, 49, 55, 255)), (18, ring_), (60, back)):
        d.ellipse((b0[0] + q * s, b0[1] + q * s, b0[2] - q * s, b0[3] - q * s), fill=col)
    d.line((c - 185 * s, cy + 40 * s, c + 185 * s, cy + 40 * s), fill=ink, width=int(14 * s))
    d.polygon([(c + a * s, cy + b * s) for a, b in ((0, -150), (34, -10), (150, 78), (34, 62), (52, 128), (0, 104), (-52, 128), (-34, 62), (-150, 78), (-34, -10))], fill=ink)


if JET == 'comanche':
    INK = (30, 32, 28, 255)
    text('UNITED STATES ARMY', (20, 20, 2028, 236), INK); text('LF-02066', (20, 270, 1004, 500), INK, False)
    text('LF', (1044, 270, 1516, 500), INK, False)
    text('RESCUE', (90, 524, 420, 628), (206, 190, 110, 255), False); d.line([(60, 520), (440, 520), (500, 576), (440, 632), (60, 632), (60, 520)], fill=(206, 190, 110, 255), width=9)
    text('DANGER', (532, 524, 1004, 628), (170, 52, 44, 255), False); text('NO STEP', (1044, 524, 1516, 628), INK, False)
elif JET == 'v22':
    INK = (62, 66, 71, 255)                                             # everything a few shades darker than the paint, as on the aircraft in the photographs
    text('LEVELFLIGHT', (20, 24, 2028, 232), INK); text('22', (60, 270, 452, 500), INK, False)
    cx, cy, R_ = 768, 384, 104
    d.rectangle((cx - 214, cy - 34, cx + 214, cy + 34), outline=INK, width=14); d.ellipse((cx - R_, cy - R_, cx + R_, cy + R_), fill=(0, 0, 0, 0), outline=INK, width=14)
    star(cx, cy, R_ - 6, (R_ - 6) * .40, INK)
    text('LF 022', (1044, 280, 2028, 490), INK, False)
    text('RESCUE', (90, 524, 420, 628), (190, 160, 66, 255), False); d.line([(60, 520), (440, 520), (500, 576), (440, 632), (60, 632), (60, 520)], fill=(190, 160, 66, 255), width=9)
    text('DANGER', (532, 524, 1004, 628), (150, 50, 44, 255), False); text('NO STEP', (1044, 524, 1516, 628), INK, False); text('VTOL 022', (1550, 524, 2034, 628), INK, False)
elif WEST:
    F35 = JET == 'f35b'                                                 # markings only a shade away from the paint
    LT, DK = ((134, 138, 142, 255), (58, 61, 65, 255)) if F35 else ((128, 133, 139, 255), (40, 42, 46, 255)) if JET == 'yf23' else ((156, 164, 170, 255), (74, 82, 90, 255)) if JET == 'fa18f' else ((176, 183, 188, 255), (38, 42, 47, 255))
    cx, cy, R_ = 512, 256, 225
    for m, col in ((14, DK), (0, LT)):
        d.rectangle((cx - 2 * R_ - m + 14, cy - 112 + (14 - m) - 14, cx + 2 * R_ + m - 14, cy + 40 + m), fill=col)
    d.ellipse((cx - R_ - 12, cy - R_ - 12, cx + R_ + 12, cy + R_ + 12), fill=DK)
    d.rectangle((cx - 2 * R_ + 16, cy - 58, cx + 2 * R_ - 16, cy - 10), fill=DK)
    star(cx, cy, R_ - 4, (R_ - 4) * .382, LT)
    INK = LT if JET == 'yf23' else DK                                   # light letters on the black jet
    text(*(('YF-23', (1040, 40, 2032, 472)) if JET == 'yf23' else ('LF', (1024 + 150, 40, 2048 - 150, 472))), INK, JET != 'yf23')
    text({'f35b': 'VTOL 035', 'f15': 'AF 15-015', 'yf23': 'AF 23-023', 'fa18f': 'NAVY 118', 'av8b': 'VTOL 008'}.get(JET, 'AF 16-016'), (20, 540, 1004, 740), INK, False)
    text('NO STEP', (20, 780, 492, 884), INK, False)
    text('RESCUE', (60, 906, 470, 1016), (206, 184, 64, 255), False)
    d.polygon([(768, 776), (1000, 1010), (536, 1010)], fill=(166, 40, 34, 255)); text('DANGER', (650, 916, 886, 984), (232, 232, 228, 255), False)
    jet_badge((1044, 522, 1516, 1014), *(((112, 116, 120, 255), (70, 74, 78, 255), (134, 138, 142, 255)) if F35 else ((120, 124, 130, 255), (34, 36, 40, 255), (170, 40, 36, 255)) if JET == 'yf23' else ((150, 118, 50, 255), (38, 54, 84, 255), (214, 218, 220, 255))))
    d.rectangle((1536, 512, 2047, 767), fill=(34, 48, 78, 255)); d.rectangle((1536, 512, 2047, 548), fill=(186, 146, 58, 255)); d.rectangle((1536, 732, 2047, 767), fill=(186, 146, 58, 255))
    text('LEVELFLIGHT', (1580, 580, 2004, 700), (222, 224, 224, 255), False)
elif RAF:
    INK = (38, 43, 49, 255)                                             # low-visibility roundel: blue middle, pale ring, red edge
    for q, col in ((226, (134, 62, 62, 255)), (152, (168, 176, 182, 255)), (78, (56, 78, 122, 255))):
        d.ellipse((512 - q, 256 - q, 512 + q, 256 + q), fill=col)
    text('LF', (1024 + 150, 40, 2048 - 150, 472), INK); text('RF 129' if NAME == 'rafalec' else 'RF 330', (20, 540, 1004, 740), INK, False)
    text('NO STEP', (20, 780, 492, 884), INK, False); text('RESCUE', (60, 906, 470, 1016), (206, 184, 64, 255), False)
    d.polygon([(768, 776), (1000, 1010), (536, 1010)], fill=(166, 40, 34, 255)); text('DANGER', (650, 916, 886, 984), (232, 232, 228, 255), False)
    jet_badge((1044, 522, 1516, 1014), (138, 148, 158, 255), (44, 60, 92, 255), (214, 218, 222, 255))
elif GRI:
    INK = (44, 49, 54, 255)                                             # low-visibility roundel: a pale disc in a dark ring
    for q, col in ((226, (66, 82, 100, 255)), (176, (148, 154, 150, 255)), (74, (66, 82, 100, 255))):
        d.ellipse((512 - q, 256 - q, 512 + q, 256 + q), fill=col)
    text('LF', (1024 + 150, 40, 2048 - 150, 472), INK); text('JAS 039', (20, 540, 1004, 740), INK, False)
    text('NO STEP', (20, 780, 492, 884), INK, False); text('RESCUE', (60, 906, 470, 1016), (206, 184, 64, 255), False)
    d.polygon([(768, 776), (1000, 1010), (536, 1010)], fill=(166, 40, 34, 255)); text('DANGER', (650, 916, 886, 984), (232, 232, 228, 255), False)
    jet_badge((1044, 522, 1516, 1014), (146, 152, 154, 255), (48, 66, 92, 255), (214, 186, 84, 255))
elif EURO:
    INK, PALE, ROSE = (62, 68, 74, 255), (112, 134, 158, 255), (150, 92, 92, 255)      # low-visibility roundel in washed-out colours
    for q, col in ((226, PALE), (98, ROSE)):
        d.ellipse((512 - q, 256 - q, 512 + q, 256 + q), fill=col)
    text('LF', (1024 + 150, 40, 2048 - 150, 472), INK); text('EF 020', (20, 540, 1004, 740), INK, False)
    text('NO STEP', (20, 780, 492, 884), INK, False); text('RESCUE', (60, 906, 470, 1016), (206, 184, 64, 255), False)
    d.polygon([(768, 776), (1000, 1010), (536, 1010)], fill=(166, 40, 34, 255)); text('DANGER', (650, 916, 886, 984), (232, 232, 228, 255), False)
    jet_badge((1044, 522, 1516, 1014), (150, 160, 168, 255), (52, 74, 104, 255), (222, 226, 228, 255))
elif CHINA:
    INK = (150, 158, 166, 255)                                          # markings only a shade away from the paint
    cx, cy, r = 512, 256, 200
    pts = [(cx + (r if i % 2 == 0 else r * .40) * math.sin(math.pi * i / 5), cy - (r if i % 2 == 0 else r * .40) * math.cos(math.pi * i / 5)) for i in range(10)]
    for sg in (-1, 1):
        a, b = sorted((cx + sg * 130, cx + sg * 490)); d.rectangle((a, cy - 62, b, cy + 62), outline=INK, width=13); d.line((a, cy, b, cy), fill=INK, width=9)
    d.polygon(pts, fill=(0, 0, 0, 0)); d.line(pts + pts[:2], fill=INK, width=15, joint='curve')
    text('5001', (1060, 60, 2012, 460), INK, False)
    text('NO STEP', (20, 780, 492, 884), (176, 60, 52, 255), False); text('RESCUE', (60, 906, 470, 1016), (206, 184, 64, 255), False)
    d.polygon([(768, 776), (1000, 1010), (536, 1010)], fill=(166, 40, 34, 255)); text('DANGER', (650, 916, 886, 984), (232, 232, 228, 255), False)
    jet_badge((1044, 522, 1516, 1014), (128, 136, 144, 255), (92, 100, 110, 255), (166, 174, 182, 255))
else:
    for r, col in ((250, (58, 74, 128, 255) if JET == 'su57' else (190, 30, 28, 255)), (232, (232, 232, 228, 255)), (205, (190, 30, 28, 255))):
        star(256, 268, r, r * .382, col)
    if JET == 'su35':
        text('35', (640, 40, 1408, 472), (186, 32, 30, 255), False, (232, 232, 228, 255))
    else:
        text('57', (640, 40, 1408, 472), (56, 62, 74, 255), False, (214, 220, 226, 255))
    jet_badge((1546, 10, 2038, 502), (206, 206, 200, 255), (150, 30, 28, 255), (232, 232, 228, 255))
    text('НЕ НАСТУПАТЬ', (14, 530, 498, 626), (150, 34, 30, 255), False)
    d.polygon([(640, 524), (760, 756), (520, 756)], outline=(178, 36, 30, 255), width=22); text('!', (616, 610, 664, 730), (178, 36, 30, 255), False)
a = np.asarray(dec).copy()
wear = np.asarray(Image.fromarray((np.random.default_rng(3).random((Q // 4, Q // 4)) * 255).astype(np.uint8)).resize((Q, Q), Image.BICUBIC), np.float32) / 255
a[..., 3] = (a[..., 3] * np.clip(.86 + (wear - .5) * .35, 0, 1)).astype(np.uint8)
clear = a[..., 3] == 0
a[..., :3][clear] = np.array((90, 90, 90) if WEST or CHINA or EURO else (150, 120, 118), np.uint8)
Image.fromarray(a).resize((1024, 1024), Image.LANCZOS).save(f'{NAME}_tex_decal.png')

# ---------------------------------------------------------------- cockpit displays, as seen from outside
im = Image.new('RGB', (1536, 512), (3, 6, 5))
d = ImageDraw.Draw(im)
G, Cc, W = (60, 230, 120), (70, 190, 235), (220, 230, 230)
for k in range(3):
    c = 256 + 512 * k
    if JET in ('su57', 'j50', 'typhoon', 'rafale', 'gripen'):                                            # wide displays: a map, attitude and engine bars
        d.rectangle((c - 236, 40, c + 236, 472), fill=(8, 20, 26)); d.line((c, 60, c, 452), fill=(40, 70, 80), width=4)
        d.rectangle((c - 226, 60, c - 14, 250), fill=(60, 120, 170)); d.rectangle((c - 226, 250, c - 14, 452), fill=(110, 80, 50))
        for r in (50, 95):
            d.ellipse((c + 120 - r, 250 - r, c + 120 + r, 250 + r), outline=G, width=4)
        d.polygon([(c + 120, 228), (c + 134, 268), (c + 106, 268)], fill=Cc)
    elif WEST or k == 1:
        for r in (70, 140, 210):
            d.ellipse((c - r, 290 - r, c + r, 290 + r), outline=(30, 110, 70), width=4)
        d.polygon([(c, 262), (c + 16, 306), (c - 16, 306)], fill=Cc); d.line((c, 290, c - 150, 60), fill=(30, 110, 70), width=4); d.line((c, 290, c + 150, 60), fill=(30, 110, 70), width=4)
    else:
        for i, (a_, b_) in enumerate(((-110, -110), (110, -110), (-110, 110), (110, 110))):
            d.ellipse((c + a_ - 95, 256 + b_ - 95, c + a_ + 95, 256 + b_ + 95), fill=(10, 11, 12), outline=(120, 126, 128), width=6)
            t = 1.1 * i + k; d.line((c + a_, 256 + b_, c + a_ + 74 * math.cos(t), 256 + b_ + 74 * math.sin(t)), fill=W, width=8)
im.resize((1024, 256), Image.LANCZOS).save(f'{NAME}_tex_screen.png')
