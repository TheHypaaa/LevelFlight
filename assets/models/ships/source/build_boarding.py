"""What stands on a flight deck for the fight on foot: cover, the three targets before and after, and the charge.

Each part has its own origin at the middle of its foot, and its size matches shared/src/deckwalk.ts.
Run: python3 build_boarding.py ../../../../client/public/models/boarding.glb
"""
import math
import sys

import numpy as np
from ship_kit import Kit, shade, write

GREY, DARK, BLACK, OLIVE, TAN, WHITE = (.2, .225, .235), (.05, .055, .06), (.014, .015, .016), (.1, .115, .06), (.27, .22, .14), (.6, .61, .59)
YELLOW, RED, WOOD, CHAR, RUST, STEEL = (.62, .4, .04), (.45, .04, .025), (.26, .17, .085), (.018, .016, .015), (.07, .035, .02), (.3, .31, .32)
k = Kit(); r = np.random.default_rng(5)


def bar(a, b, w, col): k.use(None, col); k.tube(a, b, w, n=5)
def sign(x, y, z, w, h, col, face=1, lamp=False): k.use(None, col, 'Lamp' if lamp else None); k.box(x, y, z, w, h, .012)
def junk(n, w, h, l, y=0, big=.9):
    """Torn and burnt plates, thicker toward the middle."""
    for i in range(n):
        x, z = r.normal(0, w / 4.2), r.normal(0, l / 4.2); x, z = np.clip(x, -w / 2, w / 2), np.clip(z, -l / 2, l / 2); up = h * max(.1, 1 - math.hypot(x / w, z / l) * 2.1); a = r.uniform(0, 6.28); s = r.uniform(.25, big)
        k.use(None, [CHAR, CHAR, RUST, DARK][i % 4]); k.box(x, y + r.uniform(0, up) * .8, z, s, r.uniform(.03, .22), r.uniform(.12, .6) * s * 2, a, top=(s * r.uniform(.3, 1), .1), shift=(r.uniform(-.3, .3) * s, r.uniform(-.3, .3) * s))


def crate(x, y, z, w, h, l, col, yaw=0.):
    c, s = math.cos(yaw), math.sin(yaw); at = lambda a, b: (x + a * c + b * s, z - a * s + b * c); k.use(None, col); k.box(x, y + .04, z, w - .05, h - .08, l - .05, yaw); dark = tuple(q * .72 for q in col)
    k.use(None, dark)
    for yy in (y, y + h - .09):
        for b in (-1, 1): u, v = at(0, b * (l / 2 - .025)); k.box(u, yy, v, w, .09, .05, yaw); u, v = at(b * (w / 2 - .025), 0); k.box(u, yy, v, .05, .09, l, yaw)
    for a in (-1, 1):
        for b in (-1, 1): u, v = at(a * (w / 2 - .045), b * (l / 2 - .045)); k.box(u, y, v, .09, h, .09, yaw)
    for b in (-1, 1): u, v = at(0, b * (l / 2 + .002)); k.box(u, y + h * .46, v, w * .96, .07, .035, yaw)


k.use('Crates'); crate(-.55, .1, .05, 1.2, .62, 1.55, OLIVE); crate(.66, .1, -.1, 1.02, .78, 1.4, WOOD, .04); crate(-.5, .72, .1, 1.1, .5, 1.1, TAN, -.06); crate(.66, .88, -.05, .8, .34, .7, OLIVE, .1)
k.use(None, WOOD)
for x in (-.9, 0, .9): k.box(x, 0, 0, .12, .1, 1.75)
for z in (-.7, 0, .7): k.box(0, .07, z, 2.35, .03, .16)
for x in (-.75, -.25): bar((x, .09, .82), (x, 1.24, .68), .012, BLACK); bar((x, 1.235, .68), (x, 1.235, -.48), .012, BLACK)
k.use(None, WHITE); k.box(-.55, .36, .832, .5, .1, .004); k.box(.5, .4, .625, .3, .16, .004)

# A steel blast screen on feet, with a warning stripe.
k.use('Barrier', GREY); k.prism([(x, .12, z) for x, z in ((-1.58, -.13), (1.58, -.13), (1.58, .13), (-1.58, .13))], [(x, 1.1, z) for x, z in ((-1.52, -.05), (1.52, -.05), (1.52, .07), (-1.52, .07))])
for x in (-1.1, 1.1): k.use(None, DARK); k.box(x, 0, 0, .16, .13, .7); k.prism([(x + a, .1, b) for a, b in ((-.03, -.33), (.03, -.33), (.03, -.1), (-.03, -.1))], [(x + a, .75, b) for a, b in ((-.03, -.1), (.03, -.1), (.03, -.07), (-.03, -.07))])
for i in range(12):
    x = -1.43 + i * .26; k.use(None, YELLOW if i % 2 else BLACK)
    for s in (-1, 1): k.quad(*[(x + a + (y - .86) * .7, y, s * (.083 if s > 0 else .083) + (.0 if s > 0 else .0) + s * (1.1 - y) * .06 + (.0 if s > 0 else 0)) for a, y in (((-.13, .86), (.13, .86), (.13, 1.0), (-.13, 1.0)) if s < 0 else ((.13, .86), (-.13, .86), (-.13, 1.0), (.13, 1.0)))])
for x in np.arange(-1.3, 1.4, .52): k.use(None, STEEL); k.box(x, .2, 0, .05, .6, .27)
for x in (-.6, .6): k.use(None, DARK); k.tube((x - .14, 1.1, .01), (x - .14, 1.16, .01), .018, n=5); k.tube((x + .14, 1.1, .01), (x + .14, 1.16, .01), .018, n=5); k.tube((x - .15, 1.16, .01), (x + .15, 1.16, .01), .018, n=5)

# Bombs on their racks, where they stood before as part of the ship.
def racks(burnt):
    for i in range(5):
        for j in range(2):
            x, z = -1.45 + j * 2.9, 5.4 - i * 2.7
            if burnt and (i + j) % 3 == 0: continue
            tilt = r.uniform(-.3, .3) if burnt else 0; k.use(None, CHAR if burnt else DARK)
            for a in (-.95, .95): k.box(x + a, 0, z, .12, .3, 2.0, tilt)
            for b in (-.8, .8): k.box(x, .3, z + b, 2.4, .1, .12, tilt)
            if burnt: continue
            for t in (-.6, 0, .6):
                for y in ((.64, 1.08) if j == 0 or i % 2 else (.64,)):
                    col = OLIVE if (i + j) % 3 else (.3, .32, .33); q = z + t * (1 if y < 1 else .55)
                    if y > 1 and t == 0: continue
                    k.use(None, col); k.tube((x - .75, y, q), (x + .55, y, q), .2, n=12); k.tube((x + .55, y, q), (x + 1.08, y, q), .2, .05, 12); k.tube((x - 1.1, y, q), (x - .75, y, q), .1, .2, 12); k.use(None, YELLOW); k.tube((x + .5, y, q), (x + .56, y, q), .203, n=12, caps=False); k.use(None, col)
                    for a in (45, 135, 225, 315): c, s = math.cos(math.radians(a)), math.sin(math.radians(a)); k.tube((x - 1.1, y + s * .1, q + c * .1), (x - .9, y + s * .28, q + c * .28), .02, n=4)
k.use('Bombs'); racks(False)
k.use('Bombs_gone'); racks(True); junk(70, 5.6, .9, 12)

# Fuel pumps: two tanks and a pump between rails, hoses on reels, a board of gauges.
def skid(col, edge): k.use(None, col); [k.box(s * 1.1, 0, 0, .18, .2, 5.9) for s in (-1, 1)]; [k.box(0, .1, z, 2.3, .1, .16) for z in (-2.7, -1, 1, 2.7)]; k.use(None, edge); k.box(0, .2, 0, 2.5, .04, 5.9)
k.use('Pumps'); skid(DARK, GREY)
for s in (-1, 1): k.use(None, WHITE); k.tube((s * .58, 1.02, .9), (s * .58, 1.02, 2.75), .52, n=20); k.ball((s * .58, 1.02, .9), .52, n=20); k.ball((s * .58, 1.02, 2.75), .52, n=20); k.use(None, RED); k.tube((s * .58, 1.02, 1.7), (s * .58, 1.02, 1.95), .526, n=20, caps=False); k.use(None, DARK); k.box(s * .58, .2, 1.1, .7, .4, .12); k.box(s * .58, .2, 2.5, .7, .4, .12); k.tube((s * .58, 1.5, 1.8), (s * .58, 1.66, 1.8), .16, n=12)
k.use(None, GREY); k.box(0, .24, -.55, 1.5, .9, 1.5); k.use(None, STEEL); k.tube((-.2, 1.14, -.55), (-.2, 1.42, -.55), .3, n=14); k.tube((.45, 1.14, -.2), (.45, 1.34, -.2), .13, n=10)
for x in (-.9, .9): bar((x, .4, -.9), (x, .4, .5), .08, RED); bar((x, .4, .5), (x * .64, .8, .9), .08, RED); k.use(None, YELLOW); k.tube((x, .62, 0), (x, .66, 0), .17, n=12); k.use(None, STEEL); k.tube((x, .4, 0), (x, .64, 0), .03, n=6)
for s in (-1, 1): k.use(None, DARK); k.tube((s * .15, .95, -2.05), (s * 1.0, .95, -2.05), .5, n=18); k.use(None, BLACK); [k.tube((s * (.2 + q * .1), .95, -2.05), (s * (.29 + q * .1), .95, -2.05), .66, n=18) for q in range(8)]; k.use(None, YELLOW); [k.tube((s * q, .95, -2.05), (s * (q + .04), .95, -2.05), .76, n=18) for q in (.13, 1.04)]; k.use(None, DARK); k.box(s * .6, .2, -2.05, .1, .7, .3)
k.use(None, GREY); k.box(1.24, 1.0, -.6, .06, .8, 1.1); k.box(1.2, .24, -1.1, .07, .8, .07); k.box(1.2, .24, -.1, .07, .8, .07)
for z in (-.95, -.6, -.25): k.use(None, WHITE); k.tube((1.27, 1.55, z), (1.285, 1.55, z), .12, n=14); k.use(None, BLACK); k.tube((1.285, 1.55, z), (1.29, 1.62, z), .012, n=4)
k.use(None, (.8, .36, .04), 'Lamp'); k.box(1.28, 1.12, -.6, .012, .12, .7)
for z in (-2.85, 2.95): bar((-1.15, .2, z), (-1.15, 1.15, z), .03, YELLOW); bar((1.15, .2, z), (1.15, 1.15, z), .03, YELLOW); bar((-1.15, 1.15, z), (1.15, 1.15, z), .03, YELLOW)
k.use('Pumps_gone'); skid(CHAR, RUST)
for s in (-1, 1): a = np.linspace(0, 2 * math.pi, 15); n = [(s * .6 + math.cos(t) * .5, .95 + math.sin(t) * .5 * (1 if math.sin(t) < .2 else r.uniform(.2, .9)), 2.6) for t in a]; m = [(s * .6 + math.cos(t) * .5, .95 + math.sin(t) * .5 * (1 if math.sin(t) < .1 else r.uniform(-.2, .7)), 1.1) for t in a]; k.use(None, CHAR); k.loft([m, n]); k.loft([m, n], flip=True)
k.use(None, CHAR); k.box(.1, .2, -.5, 1.4, .6, 1.3, .2, top=(.9, 1), shift=(.2, 0)); k.tube((-.9, .7, -2.05), (.3, .8, -2.2), .45, n=12); junk(45, 2.6, 1.4, 6, .2, .7)

# Combat computers: three racks back to back with a console in front.
k.use('Computers')
for i in range(3):
    x = (i - 1) * 1.04; k.use(None, (.12, .135, .145)); k.box(x, 0, 0, 1.0, 2.15, 1.2); k.use(None, BLACK)
    for s in (-1, 1):
        k.use(None, BLACK); k.box(x, .12, s * .605, .88, 1.92, .012)
        for q in range(8):
            y = .2 + q * .225; k.use(None, (.2, .215, .22) if (q + i) % 3 else (.09, .1, .11)); k.box(x, y, s * .615, .82, .19, .03); k.use(None, STEEL); [k.box(x + e * .37, y + .04, s * .64, .02, .11, .03) for e in (-1, 1)]
            for d in range(7):
                if r.random() < .7: k.use(None, [(.1, .9, .3), (.1, .9, .3), (.1, .55, .9), (.95, .5, .08)][int(r.integers(4))], 'Lamp'); k.box(x - .24 + d * .07, y + .1, s * .634, .028, .028, .012)
    for s in (-1, 1):
        if i == 1: k.use(None, (.05, .42, .55), 'Lamp'); k.box(x, 1.1, s * .65, .7, .4, .012); k.use(None, DARK); k.box(x, 1.06, s * .64, .78, .48, .016)
    k.use(None, DARK); k.tube((x - .25, 2.15, 0), (x - .25, 2.95, .1), .05, n=7); k.tube((x + .1, 2.15, -.1), (x + .1, 2.95, -.05), .07, n=7); k.use(None, (.45, .16, .03)); k.tube((x + .32, 2.15, .15), (x + .28, 2.95, .2), .03, n=6)
k.use('Computers_gone')
for i in range(3):
    x = (i - 1) * 1.04; k.use(None, CHAR); h = (1.5, 1.1, 1.75)[i]; k.box(x, 0, 0, 1.0, h, 1.2, top=(.85, 1.0), shift=((-.12, .1, .15)[i], 0))
    for s in (-1, 1):
        for q in range(5): k.use(None, (RUST, DARK, CHAR)[(q + i) % 3]); k.box(x + r.uniform(-.08, .08), .15 + q * .22, s * .58, .8, .1, .1, r.uniform(-.1, .1))
    bar((x, h - .1, 0), (x + r.uniform(-.5, .5), h + .5, r.uniform(-.5, .5)), .03, BLACK); bar((x + .2, h - .1, 0), (x + .5, h + .2, .5), .02, BLACK)
junk(30, 3.4, .9, 2.6, 0, .5)

# The charge: a satchel with blocks strapped together, and a light.
k.use('Charge', OLIVE); k.box(0, 0, 0, .42, .17, .3); k.use(None, TAN); [k.box(x, .17, 0, .115, .08, .26) for x in (-.13, 0, .13)]; k.use(None, BLACK); k.box(0, .245, 0, .41, .012, .05); k.box(0, .25, .05, .14, .05, .1); bar((.07, .28, .05), (.17, .26, .1), .008, RED); bar((-.07, .28, .05), (-.16, .26, -.1), .008, YELLOW)
k.use('Charge_light', (1, .05, .02), 'Lamp'); k.box(0, .3, .05, .09, .025, .06)

parts = k.finish(1.2)
# Parts are baked side by side, so that none darkens another.
at = {n: i * 30. for i, n in enumerate(dict.fromkeys(q[0] for q in parts))}
for (n, _), v in parts.items(): v[0] = v[0] + (at[n], 0, 0)
shade(parts, 64, 3., extra=np.array([[(-50, -.01, -50), (-50, -.01, 50), (400, -.01, 50)], [(-50, -.01, -50), (400, -.01, 50), (400, -.01, -50)]], float))
for (n, _), v in parts.items(): v[0] = v[0] - (at[n], 0, 0)
write(sys.argv[1], parts, {}, 'Boarding')
