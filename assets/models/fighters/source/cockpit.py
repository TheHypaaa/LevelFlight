"""Builds the cockpits used by the in-flight cockpit view: python cockpit.py f15|f16|su35|su57|f35b|yf23|j50|fa18f|av8b|typhoon|rafale|rafalec|gripen|comanche|b21|v22 out.glb

Everything is placed around the pilot's eye, which is the model's origin, and fitted inside the canopy frame of the jet's
own hull. The seat, consoles, pedals and displays come from the F-22's cockpit script. The game (client/src/view/cockpit.ts)
draws on the materials Screen*, Dials and HudGlass; GLASS below is written there too and must match. Layouts follow
photographs: F-16C with two displays, control panel and round dials between them. The F-15C follows published descriptions:
radar display upper left, stores display below it, warning scope upper right, round dials for the rest. The Su-57 follows published descriptions:
two large displays side by side, small ones above and below and no dials. The Su-35 shares that layout, as the real ones
largely do, under a wide sight. The F-35B has one wide display and a stick on the
right. The YF-23, whose real cockpit was borrowed from the F-15E, has three large displays, two small ones and a stick in the
middle. Nobody has shown the J-50's cockpit: ours follows the general look of the newest Chinese jets, with one wide display, a stick
on the right and Chinese labels (drawn with the WenQuanYi Zen Hei font). These four have no sight, since the game shows its symbols
in the pilot's helmet. The F/A-18F follows published descriptions: a display on each side, a touch screen under its low sight and a map below
that, small engine and standby displays at the bottom, and the second crew member's seat behind. The Harrier's follows published descriptions: a display on either side, keys and a data display under
the sight, a few round dials, and the lever for its nozzles beside the throttle. The Eurofighter's follows published descriptions: three equal
displays side by side under a wide sight, keys and small standby displays round them, and a stick in the middle. The Comanche's front seat follows published descriptions: two wide
displays side by side, a stick on the right, the lift lever on the left and no sight, since its crew wear helmet displays; the second crew member sits behind. Nobody has shown the B-21's cockpit: ours
seats two side by side behind the real windows, each with one wide display, with shared displays between them; the pilot sits on the left. Labels are made up for the game."""
import importlib
import math
import os
import sys
import numpy as np
import bpy
from mathutils import Matrix, Vector

NAME = sys.argv[1]
JET, SOLO = 'rafale' if NAME == 'rafalec' else NAME, NAME == 'rafalec'      # the single-seat Rafale has the two-seater's front cockpit
J = importlib.import_module(NAME)                                        # points the F-22's toolkit at this jet
import build_cockpit as C                                               # noqa: E402
import kit                                                              # noqa: E402
from build_cockpit import Plane, display, ls                            # noqa: E402
from kit import Mesh, box, build, grid, lathe, node, orient, tube       # noqa: E402
from shape_tools import rounded                                         # noqa: E402
from PIL import Image, ImageDraw, ImageFont                             # noqa: E402

EX, _, EZ = EYE = J.EYE
kit.B = lambda p: Vector((p[1], p[0] - EX, p[2] - EZ))
WEST, NEW, WIDE, CHINA = JET in ('f15', 'f16', 'f35b', 'yf23', 'j50', 'fa18f', 'av8b', 'typhoon', 'rafale', 'gripen', 'comanche', 'b21', 'v22'), JET in ('su35', 'su57'), JET == 'f35b', JET == 'j50'
# Combiner glass from the eye: lower edge height and distance ahead, upper edge height and distance ahead, half width
GLASS = (-.205, .86, .070, .665, .120) if JET == 'av8b' else (-.200, .78, .100, .56, .170) if WIDE else (-.200, .82, .062, .62, .150) if CHINA else (-.215, .90, .070, .72, .140) if JET == 'yf23' else (-.205, .70, .040, .50, .125) if JET == 'fa18f' else (-.205, .78, .078, .575, .155) if JET == 'typhoon' else (-.215, .78, .072, .575, .165) if JET in ('rafale', 'gripen') else (-.215, .98, .088, .765, .138) if WEST else (-.215, .86, .085, .66, .165)
CN = dict(BRT='亮度', TEST='测试', RET='光环', NIGHT='夜', SYM='日', ARMAMENT='武器', MASTER='总开关', LASER='激光', GUN='航炮', JETT='投弃', OFF='关', KG='公斤', UP='收', DN='放', BRAKE='刹车') | {'LDG GEAR': '起落架'}
CELLS = (4, 3)                                                          # the sheet of round dials: columns and rows
SPEED, HORIZON, HEIGHT, CLIMB, LOAD, COMPASS, RPM, RADAR, TEMP_L, TEMP_R, CLOCK, WARNING = range(12)


# ================================================================= paint
def paint():
    if JET == 'comanche':
        C.SWATCH.update(panel=((50, 54, 52), .66, 0), console=((50, 54, 52), .68, 0), wall=((66, 71, 67), .78, 0), edge=((24, 25, 26), .8, 0), rail=((40, 43, 42), .65, 0), seat=((56, 60, 54), .7, 0))
    elif JET == 'b21':
        C.SWATCH.update(panel=((56, 59, 62), .64, 0), console=((54, 57, 60), .68, 0), wall=((86, 90, 93), .78, 0), liner=((150, 155, 156), .9, 0), edge=((26, 27, 29), .8, 0), rail=((44, 47, 50), .62, 0), seat=((60, 64, 62), .65, 0)); C.names.append('liner')
    elif JET == 'v22':
        C.SWATCH.update(panel=((44, 47, 49), .66, 0), console=((48, 51, 53), .68, 0), wall=((92, 97, 98), .78, 0), liner=((104, 109, 108), .9, 0), edge=((24, 25, 27), .8, 0), rail=((42, 45, 47), .62, 0), seat=((52, 56, 54), .7, 0)); C.names.append('liner')
    elif WIDE:
        C.SWATCH.update(panel=((60, 63, 66), .62, 0), console=((62, 65, 68), .66, 0), wall=((84, 88, 91), .75, 0), edge=((28, 29, 31), .8, 0), rail=((46, 49, 52), .6, 0), seat=((54, 58, 56), .6, 0))
    elif JET == 'yf23':
        C.SWATCH.update(panel=((70, 74, 78), .62, 0), console=((68, 72, 76), .66, 0), wall=((92, 97, 101), .75, 0), edge=((28, 29, 31), .8, 0), rail=((50, 53, 56), .6, 0), seat=((60, 64, 62), .6, 0))
    elif JET == 'av8b':
        C.SWATCH.update(panel=((74, 78, 80), .62, 0), console=((70, 74, 76), .66, 0), wall=((100, 106, 108), .75, 0), edge=((28, 29, 31), .8, 0), rail=((54, 58, 60), .6, 0), seat=((64, 68, 64), .6, 0))
    elif JET == 'typhoon':
        C.SWATCH.update(panel=((78, 82, 85), .62, 0), console=((74, 78, 81), .66, 0), wall=((104, 109, 112), .75, 0), edge=((28, 29, 31), .8, 0), rail=((54, 58, 60), .6, 0), seat=((62, 66, 64), .6, 0))
    elif JET == 'rafale':
        C.SWATCH.update(panel=((58, 62, 66), .62, 0), console=((56, 60, 64), .66, 0), wall=((88, 94, 99), .75, 0), edge=((28, 29, 31), .8, 0), rail=((48, 52, 55), .6, 0), seat=((58, 62, 58), .6, 0))
    elif JET == 'gripen':
        C.SWATCH.update(panel=((66, 71, 74), .62, 0), console=((62, 67, 70), .66, 0), wall=((96, 102, 104), .75, 0), edge=((28, 29, 31), .8, 0), rail=((50, 54, 57), .6, 0), seat=((60, 64, 60), .6, 0))
    elif CHINA:
        C.FONT = '/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc'
        C.SWATCH.update(panel=((58, 64, 66), .62, 0), console=((56, 62, 64), .66, 0), wall=((98, 108, 108), .75, 0), floor=((40, 43, 45), .85, 0), edge=((28, 29, 31), .8, 0), rail=((50, 55, 57), .6, 0), seat=((60, 66, 62), .6, 0), cushion=((74, 82, 66), .95, 0), grip=((30, 32, 34), .6, 0))
        C.SWATCH['glow'] = ((96, 226, 208), .4, 0); C.names.append('glow')      # light strips
        C.PANELS = {
            'c0': ('油门', ['  ', '  ']), 'c1': ('照明', ['tkt', 'krk']), 'c2': ('发动机', ['g g', 'ttt']), 'c3': ('燃油', ['r t', 'bbb']), 'c4': ('起动', ['g t', ' r ']),
            'c5': ('空调', ['ttt', 'kkk']), 'c6': ('电源', ['ttt', 'ttt']), 'c7': ('氧气', [' r ', 'ttt']), 'c8': ('电台', ['bbb', 'krk']), 'c9': ('通信', ['r g', 't t']),
        }
        C.TAGS, C.OFF = '关 开 自动 正常 测试 手动 最大 最小 总 备用 左 右 前 后 内 外 日 夜'.split(), '关'
    elif WEST:
        C.SWATCH.update(panel=((96, 101, 104), .62, 0), console=((94, 99, 102), .66, 0), wall=((118, 124, 127), .75, 0), edge=((30, 31, 33), .8, 0), rail=((66, 70, 73), .6, 0), seat=((88, 92, 90), .6, 0))
    else:
        C.SWATCH.update(panel=((66, 122, 128), .62, 0), console=((62, 116, 122), .66, 0), wall=((84, 140, 146), .75, 0), floor=((40, 62, 66), .85, 0), rail=((70, 122, 130), .6, 0),
                        cushion=((104, 96, 74), .95, 0), strap=((158, 148, 118), .9, 0), seat=((30, 32, 33), .6, 0), edge=((30, 31, 32), .8, 0), red=((176, 26, 22), .45, 0), grip=((138, 152, 156), .5, 0))
        if NEW:                                                         # dark grey instead of blue-green
            C.SWATCH.update(panel=((62, 67, 72), .62, 0), console=((56, 61, 66), .66, 0), wall=((92, 99, 105), .75, 0), floor=((38, 41, 44), .85, 0), rail=((52, 57, 62), .6, 0), seat=((64, 70, 74), .6, 0), cushion=((58, 66, 60), .95, 0), grip=((32, 34, 36), .6, 0))
        C.PANELS = {
            'c0': ('РУД', ['  ', '  ']), 'c1': ('СВЕТ', ['tkt', 'krk']), 'c2': ('ДВИГАТЕЛИ', ['g g', 'ttt']), 'c3': ('ТОПЛИВО', ['r t', 'bbb']), 'c4': ('ЗАПУСК', ['g t', ' r ']),
            'c5': ('ОБОГРЕВ', ['ttt', 'kkk']), 'c6': ('ЭЛЕКТРО', ['ttt', 'ttt']), 'c7': ('КИСЛОРОД', [' r ', 'ttt']), 'c8': ('РАДИО', ['bbb', 'krk']), 'c9': ('СВЯЗЬ', ['r g', 't t']),
        }
        C.TAGS, C.OFF = 'ОТКЛ ВКЛ АВТ НОРМ ТЕСТ РУЧ МАКС МИН ГЛАВ КОНТР ЛЕВ ПРАВ ПЕР ЗАД ВНУТ НАР ДЕНЬ НОЧЬ'.split(), 'ОТКЛ'
    C.RECT.update(box=(640, 0, 1240, 260), arms=(640, 280, 1240, 700), lamps=(0, 520, 600, 840), card=(1300, 250, 1560, 650), gear=(1600, 250, 2030, 850))
    if CHINA:
        C.RECT.update(breakers=(0, 1690, 800, 1970), quilt=(820, 1690, 1220, 1970), keys=(1240, 1690, 1400, 1970), exits=(1420, 1690, 1900, 1810), hoist=(1420, 1830, 1900, 1970))
    C.paint()
    im = Image.open('cockpit_base.png'); d = ImageDraw.Draw(im); W, DIM, DARK = (208, 212, 208), (140, 146, 144), (18, 19, 20)
    F = lambda n: ImageFont.truetype(C.FONT, n)
    mid = lambda x, y, s, n, c=W: d.text((x, y), s, font=F(n), fill=c, anchor='mm')
    word = lambda en, ru: CN[en] if CHINA else en if WEST else ru
    d.rectangle(C.RECT['icp'], fill=DARK)
    if WEST:                                                            # keys of the control panel under the sight
        for i, t in enumerate(('1  T-ILS', '2  ALOW', '3', '4  STPT', '5  CRUS', '6  TIME', '7  MARK', '8  FIX', '9  A-CAL', 'RCL', '0  M-SEL', 'ENTR')):
            d.rectangle(C.RECT['key%d' % i], fill=C.SWATCH['button'][0]); mid(130 + (i % 3) * 140, 130 + (i // 3) * 92, t, 23, DARK)
    # box under the sight
    d.rectangle(C.RECT['box'], fill=DARK, outline=(52, 54, 55), width=6)
    for x, a in ((750, word('BRT', 'ЯРК')), (940, word('TEST', 'ТЕСТ')), (1130, word('RET', 'СЕТКА'))):
        mid(x, 46, a, 32)
    mid(1130, 226, word('NIGHT', 'НОЧЬ'), 28, DIM); mid(750, 226, word('SYM', 'ДЕНЬ'), 28, DIM)
    # weapons panel
    x0, y0, x1, y1 = C.RECT['arms']; d.rectangle((x0, y0, x1, y1), fill=DARK, outline=(52, 54, 55), width=6)
    mid(940, 318, word('ARMAMENT', 'ОРУЖИЕ'), 36); d.line((690, 348, 1190, 348), fill=DIM, width=3)
    for i, a in enumerate((word('MASTER', 'ГЛАВ'), word('LASER', 'ЛАЗЕР'), word('GUN', 'ПУШКА'), word('JETT', 'СБРОС'))):
        x = 715 + i * 150; mid(x, 410, a, 26); mid(x, 540, word('OFF', 'ОТКЛ'), 26, DIM)
    d.line((690, 580, 1190, 580), fill=DIM, width=3)
    for i in range(6):
        d.rectangle((690 + i * 85, 606, 760 + i * 85, 666), fill=(30, 58, 34) if i % 5 else (92, 58, 14)); mid(725 + i * 85, 636, str(i + 1), 30, (150, 220, 120))
    # warning lamps, unlit apart from two green ones
    x0, y0, x1, y1 = C.RECT['lamps']; d.rectangle((x0, y0, x1, y1), fill=DARK)
    T = 'HYD OIL FUEL ELEC ENG FIRE GEAR FLAPS NAV RADAR ICE CABIN HOOK CANOPY SEAT AVION' if WEST else 'ГИДРО МАСЛО ТОПЛ ЭЛЕКТ ДВИГ ПОЖАР ШАССИ ЗАКР НАВИГ РЛС ЛЁД КАБИНА ГАК ФОНАРЬ КРЕСЛО СДУ'
    if CHINA:
        T = '液压 滑油 燃油 电源 发动机 火警 起落架 襟翼 导航 雷达 结冰 座舱 尾钩 舱盖 座椅 航电'
    for i, t in enumerate(T.split()):
        x, y = 78 + (i % 4) * 148, 562 + (i // 4) * 78; lit = i in (8, 9)
        d.rectangle((x - 66, y - 32, x + 66, y + 32), fill=(34, 84, 40) if lit else (44, 40, 32), outline=(74, 76, 76), width=3); mid(x, y, t, 28, (190, 255, 170) if lit else (128, 112, 72))
    # note card
    x0, y0, x1, y1 = C.RECT['card']; d.rectangle((x0, y0, x1, y1), fill=(206, 208, 200))
    for i, (a, b) in enumerate((('G', word('KG', 'КГ')), ('9.0', '8600'), ('8.0', '9800'), ('7.0', '11200'), ('6.0', '13100'), ('5.0', '15700'))):
        y = 286 + i * 64; mid(1360, y, a, 36, DARK); mid(1475, y, b, 36, DARK); d.line((1310, y + 32, 1550, y + 32), fill=(90, 92, 90), width=2)
    # landing gear panel
    x0, y0, x1, y1 = C.RECT['gear']; d.rectangle((x0, y0, x1, y1), fill=C.SWATCH['panel'][0], outline=(34, 36, 36), width=6)
    mid(1815, 292, word('LDG GEAR', 'ШАССИ'), 44)
    d.polygon([(1815, 350), (1835, 420), (1920, 470), (1835, 465), (1830, 505), (1800, 505), (1795, 465), (1710, 470), (1795, 420)], fill=DARK)
    mid(1690, 600, word('UP', 'УБР'), 36); mid(1690, 800, word('DN', 'ВЫП'), 36); mid(1930, 560, word('BRAKE', 'ТОРМОЗ'), 28)
    if CHINA:
        china_extras(d, mid, W, DIM, DARK)
    im.convert('RGB').save('cockpit_base.jpg', quality=90)


def china_extras(d, mid, W, DIM, DARK):
    """Pictures only the J-50 has: circuit breakers, padding, touch keys and two signs."""
    x0, y0, x1, y1 = C.RECT['breakers']; d.rectangle((x0, y0, x1, y1), fill=DARK, outline=(52, 54, 55), width=6)
    names = '主泵 备泵 雷达 光电 数据链 惯导 电台 敌我 告警 干扰 座舱 灯光 除冰 起动 飞控 油量'.split()
    for i, t in enumerate(names):
        mid(58 + (i % 8) * 98, y0 + 34 + (i // 8) * 134, t, 25, DIM)
    x0, y0, x1, y1 = C.RECT['quilt']; d.rectangle((x0, y0, x1, y1), fill=(52, 58, 56))
    for i in range(-8, 12):
        for k in (1, -1):
            for w, c in ((9, (38, 43, 42)), (3, (70, 77, 74))):
                a = x0 + i * 50; pts = [(a, y0), (a + 280, y1)] if k > 0 else [(a, y1), (a + 280, y0)]
                (xa, ya), (xb, yb) = pts; ta, tb = max(0, (x0 - xa) / 280), min(1, (x1 - xa) / 280)
                if tb > ta:
                    d.line((xa + 280 * ta, ya + (yb - ya) * ta, xa + 280 * tb, ya + (yb - ya) * tb), fill=c, width=w)
    x0, y0, x1, y1 = C.RECT['keys']; d.rectangle((x0, y0, x1, y1), fill=(9, 14, 16), outline=(52, 54, 55), width=4)
    for i, t in enumerate(('态势', '雷达', '光电', '武器', '系统')):
        y = y0 + 34 + i * 53; d.rectangle((x0 + 18, y - 21, x1 - 18, y + 21), fill=(16, 52, 58) if i else (28, 104, 100), outline=(64, 150, 150), width=2); mid((x0 + x1) / 2, y, t, 30, (170, 240, 230))
    x0, y0, x1, y1 = C.RECT['exits']; d.rectangle((x0, y0, x1, y1), fill=(150, 28, 22)); mid((x0 + x1) / 2, y0 + 60, '危险  弹射座椅', 58)
    x0, y0, x1, y1 = C.RECT['hoist']; d.rectangle((x0, y0, x1, y1), fill=(196, 160, 36)); mid((x0 + x1) / 2, y0 + 44, '舱盖抛放', 52, DARK); mid((x0 + x1) / 2, y0 + 104, '拉出手柄', 38, DARK)


# ================================================================= fitting inside the hull
def skin(x, z):
    """Half width of the hull (canopy included) at this station and height."""
    f = J.field(x); lo, hi = 0., 1.6
    for _ in range(24):
        y = (lo + hi) / 2
        if f(np.array([y]), np.array([z]))[0] < 0:
            lo = y
        else:
            hi = y
    return lo


LOW_EDGE = J.SILL if hasattr(J, 'SILL') else sorted(p for p in J.FRAME if p[1] < J.FRAME[0][1] + .4)
sill = lambda x: J.lin(x, *zip(*LOW_EDGE)) - .004


def shift(m):
    """Moves parts of the F-22's cockpit, with their pictures, to the same place from this pilot's eye."""
    dx, dz = EX - 4.22, EZ - 1.12; r = m.moved(lambda p: (p[0] + dx, p[1], p[2] + dz))
    r.uv = [(lambda x, y, z, u=u: u(x - dx, y, z - dz)) if callable(u) else u for u in r.uv]
    return r


def tub(m, x0, x1, floor, arm):
    """Walls from the canopy frame down to the floor."""
    for s in (1, -1):
        rows = []
        for x in ls(x0, x1, 26):
            z = sill(x); y = skin(x, z); w = min(y, .54)
            rows.append([(x, s * (y - .004), z), (x, s * (w - .055), z - .012), (x, s * (w - .062), z - .06), (x, s * min(w - .02, .50), z - .10), (x, s * min(w - .03, .50), arm), (x, s * .43, floor)])
        for i, mat in enumerate(('rail', 'rail', 'wall', 'wall', 'wall')):
            v, f = grid([[r[i] for r in rows], [r[i + 1] for r in rows]]); m.add(v, orient(v, f, lambda c: np.array([0, -c[1] * 4, .5 if i < 2 else 0])), mat)
        for x in ls(x0 + .7, x1 - .5, 5):                               # canopy latches
            y = min(skin(x, sill(x)), .54) - .05
            box(m, (x, s * y, sill(x) + .004), (.055, .018, .024), 'bezel', .005); tube(m, [(x - .018, s * (y - .008), sill(x) + .004), (x + .024, s * (y - .02), sill(x) - .002)], [.0045, .0035], 'steel', 8)
        tube(m, [(x, s * (min(skin(x, sill(x)), .54) - .07), sill(x) - .085) for x in ls(EX - .7, EX + .7, 6)], [.010] * 6, 'black', 8)
    v = [(x0, -.45, floor), (x1, -.45, floor), (x1, .45, floor), (x0, .45, floor)]; m.add(v, orient(v, [(0, 1, 2, 3)], lambda c: np.array([0, 0, 1])), 'floor')
    for x, d in ((x0, 1), (x1, -1)):
        z = sill(x); y = min(skin(x, z), .5); v = [(x, -y, floor), (x, y, floor), (x, y, z), (x, -y, z)]; m.add(v, orient(v, [(0, 1, 2, 3)], lambda c: np.array([d, 0, 0])), 'black')


def hood(m, x0, x1, z0, z1, low, wall, trim='edge'):
    """Glare shield from the front of the canopy to the instrument panel. Its cheeks wrap down beside the panel; `wall` is where the space above the panel ends."""
    rows = []
    for t in ls(0, 1, 7):
        x = x0 + (x1 - x0) * t; z = z0 + (z1 - z0) * math.sin(t * math.pi / 2); lo = sill(x) - .02 + (low - sill(x1) + .02) * t
        rim = lambda f: min(skin(x, lo + (z - lo) * f) - .012, .46)
        half = [(-rim(0), lo), (-rim(.35), lo + (z - lo) * .35), (-rim(.65), lo + (z - lo) * .65), (-min(rim(.86) * .96, .43), lo + (z - lo) * .86), (-min(rim(.95) * .86, .37), lo + (z - lo) * .955), (-min(rim(.98), .40) * .55, z - .005), (-min(rim(.98), .40) * .28, z), (0, z + .002)]
        rows.append([(x, a, b) for a, b in half + [(-a, b) for a, b in half[-2::-1]]])
    v, f = grid(rows); m.add(v, orient(v, f, lambda c: np.array([-.2, c[1] * 3, 1 if c[2] > z1 - .1 else 0])), 'hood')
    inner = [[(x - i * .08 - .004, y * (.965 - .012 * i), z - .014 if z > low + .2 else z) for x, y, z in rows[-1]] for i in range(3)]
    v, f = grid(inner); m.add(v, orient(v, f, lambda c: np.array([0, -c[1] * 3, -1 if c[2] > z1 - .1 else 0])), 'black')
    v, f = grid([rows[-1], inner[0]]); m.add(v, orient(v, f, lambda c: np.array([1, 0, 0])), trim)
    tube(m, [((a[0] + c[0]) / 2 + .003, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2) for a, c in zip(rows[-1], inner[0])], [.008] * len(inner[0]), trim, 8)
    q = [(wall, y * .985, z - .004) for x, y, z in rows[-1]]           # closes the space over and beside the panel
    m.add(q, orient(q, [tuple(range(len(q)))], lambda c: np.array([1, 0, 0])), 'black')
    v = rows[0]; m.add(v, orient(v, [tuple(range(len(v)))], lambda c: np.array([-1, 0, 0])), 'black')


# ================================================================= panel parts
def dial(P, m, r, h, R, cell, ring='bezel'):
    """Round instrument: its ring, and a face showing one cell of the sheet of dials drawn by the game."""
    P.tube(m, [(r, h, 0), (r, h, .012), (r, h, .015)], [R * 1.17, R * 1.17, R * 1.10], ring, 28)
    n = 32; a = [2 * math.pi * i / n for i in range(n)]
    q = [tuple(P.at(r + R * math.cos(t), h + R * math.sin(t), .0156)) for t in a]; o = P.at(r, h)
    c, w = (cell % CELLS[0], cell // CELLS[0]), .485

    def uv(x, y, z):
        p = Vector((x, y, z)) - o; return ((c[0] + .5 + p.dot(P.r) / R * w) / CELLS[0], 1 - (c[1] + .5 - p.dot(P.h) / R * w) / CELLS[1])
    m.add(q, orient(q, [tuple(range(n))], lambda _: np.array(P.n)), 'Dials', uv)
    for k in (-1, 1):
        P.tube(m, [(r + k * R * .95, h - R * .95, .004), (r + k * R * .95, h - R * .95, .008)], [.0045, .004], 'steel', 8)


def toggle(P, m, r, h, on=1, guard=False):
    P.tube(m, [(r, h, 0), (r, h, .005)], [.007, .006], 'steel', 10); P.tube(m, [(r, h, .004), (r, h + on * .006, .018), (r, h + on * .0075, .022)], [.0022, .0032, .002], 'metal', 8)
    if guard:
        P.box(m, r, h, .0, .022, .036, .020, 'red', .003)


def knob(P, m, r, h, R=.012):
    P.tube(m, [(r, h, 0), (r, h, .005), (r, h, .0055), (r, h, .018), (r, h, .020)], [R, R, R * .78, R * .72, R * .55], 'rubber', 16); P.box(m, r, h + R * .3, .0195, .0018, R * .6, .001, 'white', 0)


def gear_panel(P, m, r, h, w):
    """Landing gear panel with its wheel-shaped handle and three lamps."""
    P.face(m, r, h, .0008, w, w * 1.4, 'gear'); k = w / 430
    P.box(m, r, h - 115 * k * 1.0, 0, .012, .10 * w / .1, .004, 'black', .001); P.tube(m, [(r, h - .045, .004), (r, h - .06, .04)], [.004, .004], 'steel', 8)
    P.tube(m, [(r - .008, h - .062, .042), (r + .008, h - .062, .042)], [.014, .014], 'red' if not WEST else 'white', 18)
    for a, b in ((0, .012), (-.018, -.004), (.018, -.004)):
        P.tube(m, [(r + a, h + .03 * w / .1 + b, .001), (r + a, h + .03 * w / .1 + b, .004)], [.005, .004], 'green', 10)


def panel(m, P, edge, parts, mat='panel', depth=.05):
    fr, bk = [tuple(P.at(r, h)) for r, h in edge], [tuple(P.at(r, h, -depth)) for r, h in edge]
    m.add(fr, orient(fr, parts, lambda c: np.array(P.n)), mat)
    v, f = grid([fr, bk], close=True); m.add(v, orient(v, f, lambda c: np.array(c) - np.array(P.at(0, -.02))), mat)


def glass(m, frame=True):
    """The sight's combiner glass, as its own mesh. Returns that and the plane it lies in. Without a frame it only carries the helmet's symbols."""
    y0, d0, y1, d1, w = GLASS; H0, H1 = (EX - d0, EZ + y0), (EX - d1, EZ + y1)
    U = Plane(((H0[0] + H1[0]) / 2, 0, (H0[1] + H1[1]) / 2), (0, -1, 0), (H1[0] - H0[0], 0, H1[1] - H0[1]))
    U.n = U.n if U.n.x > 0 else -U.n
    L = math.dist(H0, H1); g = Mesh(); out = [(-1, -1), (1, -1), (1, .82), (.93, .95), (.80, 1), (-.80, 1), (-.93, .95), (-1, .82)] if WEST else [(-1, -1), (1, -1), (1, .94), (.96, 1), (-.96, 1), (-1, .94)]
    q = [tuple(U.at(a * w, b * L / 2)) for a, b in out]; at = lambda x, y, z: Vector((x, y, z)) - U.o
    g.add(q, orient(q, [tuple(range(len(q)))], lambda c: np.array([1, 0, 0])), 'HudGlass', lambda *p: (at(*p).dot(U.r) / (2 * w) + .5, at(*p).dot(U.h) / L + .5))
    if not frame:
        return g, H0, H1, w
    loop = [tuple(U.at(a * w * 1.01, b * L / 2 * 1.005)) for a, b in out[2:]]
    tube(m, [tuple(U.at(w * 1.01, -L / 2))] + loop + [tuple(U.at(-w * 1.01, -L / 2))], [.0038] * (len(loop) + 2), 'black', 8)
    return g, H0, H1, w


def cover(m, x, z):
    """Flat cover on the hood, where jets with a fixed sight have its projector."""
    box(m, (x, 0, z - .012), (.24, .26, .022), 'black', .008); box(m, (x, 0, z), (.19, .20, .004), 'hood', .001)


def trackers(m, x, z):
    """The two small cameras on the hood that follow the pilot's helmet."""
    for s in (-1, 1):
        tube(m, [(x, s * .30, z - .040), (x, s * .30, z - .008)], [.010, .008], 'black', 10); box(m, (x, s * .30, z), (.022, .030, .018), 'black', .005); box(m, (x + .0115, s * .30, z), (.002, .014, .009), 'steel', .0005)


def plate(m, side, y0, y1, faces, mat='black'):
    """Upright plate parallel to the jet's centre line. `side` lists its outline as (x, z)."""
    v, f = grid([[(x, y0, z) for x, z in side], [(x, y1, z) for x, z in side]], close=True); m.add(v, orient(v, f, (sum(p[0] for p in side) / len(side), (y0 + y1) / 2, sum(p[1] for p in side) / len(side))), mat)
    for y, d in ((min(y0, y1), -1), (max(y0, y1), 1)):
        q = [(x, y, z) for x, z in side]; m.add(q, orient(q, faces, lambda c: np.array([0, d, 0])), mat)


# ================================================================= the cockpits
def hands(t, k):
    """One throttle on the left, stick on the right console."""
    dx, dz = EX - 4.22, EZ - 1.12
    X, Y, Z = 3.76 + dx, .385, .55 + dz
    node('Throttle', 'CockpitView', (X, Y, .40 + dz), (0, 1, 0)); node('Stick', 'CockpitView', (3.84 + dx, -.385, .54 + dz), (0, 1, 0))
    box(t, (X, Y, Z), (.026, .014, .09), 'metal', .002)
    tube(t, [(X - .06, Y, Z + .052), (X - .055, Y, Z + .055), (X - .03, Y, Z + .064), (X, Y, Z + .068), (X + .035, Y, Z + .064), (X + .058, Y, Z + .056), (X + .063, Y, Z + .052)], [.012, .022, .029, .031, .029, .022, .012], 'grip', 18)
    for a, b, c in ((.03, -.030, 'button'), (.0, -.032, 'red'), (-.03, -.030, 'button')):
        box(t, (X + a, Y + b, Z + .070), (.015, .010, .013), c, .002)
    pts = [((3.84, .550), .018), ((3.838, .575), .021), ((3.832, .605), .0225), ((3.824, .640), .0215), ((3.812, .672), .025), ((3.806, .690), .024), ((3.803, .699), .014)]
    tube(k, [(a + dx, -.385, b + dz) for (a, b), _ in pts], [r for _, r in pts], 'grip', 16); box(k, (3.845 + dx, -.385, .566 + dz), (.07, .06, .012), 'grip', .005)
    for (a, y, b), c, r in (((3.822, -.392, .700), 'button', .0065), ((3.803, -.373, .7015), 'red', .005), ((3.790, -.392, .700), 'steel', .006)):
        tube(k, [(a + dx, y, b - .006 + dz), (a + .002 + dx, y, b + .006 + dz)], [r, r * .8], c, 10)
    box(k, (3.785 + dx, -.385, .655 + dz), (.012, .012, .026), 'red', .003)


def middle_stick(m, t, k, levers=(.358, .412)):
    """Centre stick and two throttles, as in the F-15, or as many as `levers` names."""
    sx, sz = EX - .40, EZ - 1.0
    dx, dz = EX - 4.22, EZ - 1.12
    node('Throttle', 'CockpitView', (3.76 + dx, .385, .40 + dz), (0, 1, 0)); node('Stick', 'CockpitView', (sx, 0, sz), (0, 1, 0))
    box(m, (sx, 0, sz - .01), (.24, .20, .06), 'black', .02)
    tube(m, [(sx, 0, sz + .02 + i * .0125) for i in range(9)], [.080 - i * .0055 - (.007 if i % 2 else 0) for i in range(9)], 'rubber', 24)
    tube(k, [(sx, 0, sz + .08), (sx - .01, 0, sz + .22), (sx - .005, 0, sz + .29)], [.020, .018, .020], 'steel', 14)
    tube(k, [(sx - .005, 0, sz + .28), (sx - .002, 0, sz + .315), (sx - .008, 0, sz + .35), (sx - .016, 0, sz + .385), (sx - .026, 0, sz + .415), (sx - .032, 0, sz + .43)], [.022, .025, .023, .027, .031, .019], 'grip', 18)
    box(k, (sx + .002, 0, sz + .288), (.075, .058, .012), 'grip', .005); box(k, (sx - .046, 0, sz + .365), (.014, .014, .042), 'red', .004)
    for a, y, c, r in ((-.024, .016, 'red', .006), (-.018, -.015, 'steel', .007), (-.040, .000, 'button', .006)):
        tube(k, [(sx + a, y, sz + .424), (sx + a, y, sz + .442)], [r, r * .8], c, 12)
    for y in (.358, .412):
        box(t, (3.76 + dx, y, .55 + dz), (.022, .010, .09), 'metal', .002); tube(t, [(3.70 + dx, y, .606 + dz), (3.73 + dx, y, .616 + dz), (3.79 + dx, y, .616 + dz), (3.82 + dx, y, .604 + dz)], [.014, .024, .024, .014], 'grip', 16)
    for x, c in ((3.79, 'button'), (3.765, 'red'), (3.74, 'steel')):
        box(t, (x + dx, .334, .622 + dz), (.012, .008, .010), c, .002)


def f16(m, t, k):
    X, Z = EX - 4.28, EZ - 1.02                                         # the layout was first fitted round an eye at 4.28 / 1.02
    tub(m, X + 2.95, X + 5.45, Z - .04, Z + .40)
    P = Plane((X + 3.47, 0, Z + .50), (0, -1, 0), (-math.sin(math.radians(14)), 0, math.cos(math.radians(14))))
    W = skin(X + 3.44, Z + .56) - .03
    edge = [(-W, .05), (-W + .04, .185), (-.27, .262), (.27, .262), (W - .04, .185), (W, .05), (W, -.15), (.29, -.19), (.135, -.19), (.135, -.34), (-.135, -.34), (-.135, -.19), (-.29, -.19), (-W, -.15)]
    panel(m, P, edge, [(0, 1, 2, 3, 4, 5, 6, 7, 12, 13), (8, 9, 10, 11), (7, 8, 11, 12)])
    for sg, name in ((-1, 'ScreenLeft'), (1, 'ScreenRight')):
        A = Plane(tuple(P.at(sg * .222, .002, .010)), P.r * math.cos(math.radians(8)) + P.n * sg * math.sin(math.radians(8)), P.h)
        display(A, m, 0, 0, .134, .134, name, .024, (5, 5))
    # control panel under the sight: number keys, rocker switches
    I = Plane(tuple(P.at(0, .150, .042)), (0, -1, 0), (-math.sin(math.radians(24)), 0, math.cos(math.radians(24))))
    I.box(m, 0, 0, -.07, .172, .118, .07, 'bezel', .006); I.face(m, 0, 0, .0004, .164, .110, 'icp')
    for j in range(4):
        for i in range(3):
            I.box(m, -.048 + i * .037, .0264 - j * .0204, 0, .0305, .0165, .006, 'button', .002); I.face(m, -.048 + i * .037, .0264 - j * .0204, .0062, .026, .012, 'key%d' % (j * 3 + i))
    for j in range(3):
        I.box(m, .064, .028 - j * .024, 0, .018, .018, .006, 'button', .002)
    for i in range(6):
        I.box(m, -.066 + i * .021, .047, 0, .016, .009, .006, 'button', .0015)
    # data display to the right of it, warning scope to the left
    P.box(m, .166, .160, 0, .128, .066, .030, 'bezel', .005); P.face(m, .166, .160, .0305, .112, .050, None, 'ScreenData')
    Q = Plane(tuple(P.at(-.158, .160, .016)), P.r, P.h); P.box(m, -.158, .160, 0, .094, .094, .017, 'bezel', .006); dial(Q, m, 0, 0, .037, WARNING, 'black')
    # round instruments between the displays, then down the pedestal
    for r, h, R, c in ((-.088, .052, .034, SPEED), (.088, .052, .034, HEIGHT), (0, .030, .046, HORIZON), (0, -.084, .046, COMPASS), (-.090, -.036, .029, LOAD), (.090, -.036, .029, CLIMB)):
        dial(P, m, r, h, R, c)
    D = Plane(tuple(P.at(0, -.225, .012)), P.r, P.h); D.box(m, 0, 0, -.012, .25, .145, .014, 'panel', .004)
    dial(D, m, -.060, .015, .034, RADAR); dial(D, m, .060, .015, .034, CLOCK)
    for i in range(6):
        toggle(D, m, -.09 + i * .036, -.050, 1 if i % 3 else -1)
    x = W - .047
    for h, c in ((.055, RPM), (-.018, TEMP_L), (-.091, TEMP_R)):
        dial(P, m, x, h, .027, c)
    gear_panel(P, m, -x, -.035, .072)
    P.face(m, -.222, -.145, .001, .15, .062, 'lamps'); P.face(m, .222, -.145, .001, .15, .062, 'lamps')
    hood(m, X + 2.90, X + 3.50, Z + .665, EZ - .222, Z + .44, X + 3.402)
    # sight: projector housing, two cheek plates and the glass
    g, H0, H1, w = glass(m); z = EZ - .205
    box(m, (X + 3.30, 0, z - .005), (.42, .25, .06), 'black', .014); box(m, (X + 3.36, 0, z + .026), (.17, .16, .010), 'bezel', .004); box(m, (X + 3.36, 0, z + .032), (.12, .12, .004), 'green', .001)
    for s in (-1, 1):
        plate(m, [(H0[0] - .10, z - .02), (H0[0] + .15, z - .02), (H0[0] + .13, z + .05), (H1[0] + .012, H1[1] - .06), (H1[0] + .012, H1[1] - .012), (H1[0] - .022, H1[1] - .03), (H0[0] + .02, z + .10)], s * (w + .003), s * (w + .012), [(0, 1, 2, 6), (2, 3, 4, 5, 6)])
    # seat, consoles, pedals
    e = Mesh(); C.consoles(e); C.pedals(e); C.seat(e); m.extend(shift(e))
    box(m, (X + 5.30, 0, Z + .40), (.55, .74, .50), 'black', .03)
    for y, w_ in ((-.2, .26), (.2, .26)):
        box(m, (X + 5.26, y, Z + .67), (.34, w_, .05), 'panel', .012)
    hands(t, k)
    return g


def f15(m, t, k):
    tub(m, 3.39, 5.90, EZ - 1.06, EZ - .62)
    P = Plane((EX - .81, 0, EZ - .52), (0, -1, 0), (-math.sin(math.radians(13)), 0, math.cos(math.radians(13))))
    W = min(skin(EX - .84, EZ - .46) - .03, .47)
    edge = [(-W, .05), (-W + .04, .185), (-.29, .255), (.29, .255), (W - .04, .185), (W, .05), (W, -.15), (.31, -.20), (.15, -.20), (.15, -.345), (-.15, -.345), (-.15, -.20), (-.31, -.20), (-W, -.15)]
    panel(m, P, edge, [(0, 1, 2, 3, 4, 5, 6, 7, 12, 13), (8, 9, 10, 11), (7, 8, 11, 12)])
    # radar display upper left, stores display below it, warning scope upper right
    display(P, m, -.270, .130, .140, .140, 'ScreenLeft', .018, (5, 0))
    display(P, m, -.270, -.066, .134, .134, 'ScreenLow', .018, (5, 5))
    P.box(m, .270, .132, 0, .172, .172, .012, 'bezel', .006); Q = Plane(tuple(P.at(.270, .132, .012)), P.r, P.h); dial(Q, m, 0, 0, .064, WARNING, 'black')
    for a in (-1, 1):
        for b in (-1, 1):
            knob(Q, m, a * .073, b * .073, .008)
    # controls under the sight, warning lamps
    I = Plane(tuple(P.at(0, .200, .050)), P.r, P.h); I.box(m, 0, 0, -.09, .200, .082, .09, 'bezel', .006); I.face(m, 0, 0, .0006, .190, .076, 'box')
    knob(I, m, -.060, .002, .013); I.box(m, 0, .002, 0, .010, .010, .006, 'button', .002); knob(I, m, .060, .002, .011)
    P.face(m, 0, .128, .001, .170, .046, 'lamps')
    # round instruments: flight in the middle, engines on the right
    for r, h, R, c in ((0, .036, .056, HORIZON), (0, -.100, .058, COMPASS), (-.122, .040, .041, SPEED), (-.122, -.054, .034, LOAD), (-.108, -.134, .028, CLOCK), (.122, .040, .041, HEIGHT), (.122, -.054, .034, CLIMB),
                       (.226, .000, .033, RPM), (.309, .000, .033, RADAR), (.226, -.085, .033, TEMP_L), (.309, -.085, .033, TEMP_R)):
        dial(P, m, r, h, R, c, 'black')
    for i in range(5):
        toggle(P, m, .215 + i * .030, -.142, 1 if i % 2 else -1, i == 4)
    for i in range(3):
        toggle(P, m, .095 + i * .030, -.125, 1 if i % 2 else -1)
    gear_panel(P, m, -W + .034, -.040, .056)
    # weapons panel between the knees
    P.box(m, 0, -.262, 0, .180, .124, .010, 'bezel', .004); P.face(m, 0, -.262, .0105, .170, .115, 'arms'); A = Plane(tuple(P.at(0, -.262, .0105)), P.r, P.h)
    for i in range(4):
        toggle(A, m, -.0637 + i * .0425, .0045, -1 if i in (1, 3) else 1, i == 3)
    hood(m, 3.24, EX - .78, .68, EZ - .222, EZ - .58, EX - .878)
    # sight: projector housing, two cheek plates and the glass
    g, H0, H1, w = glass(m); z = EZ - .205; x = EX - .98
    box(m, (x, 0, z - .005), (.42, .27, .06), 'black', .014); box(m, (x + .06, 0, z + .026), (.17, .17, .010), 'bezel', .004); box(m, (x + .06, 0, z + .032), (.12, .13, .004), 'green', .001)
    for s in (-1, 1):
        plate(m, [(H0[0] - .10, z - .02), (H0[0] + .15, z - .02), (H0[0] + .13, z + .05), (H1[0] + .012, H1[1] - .06), (H1[0] + .012, H1[1] - .012), (H1[0] - .022, H1[1] - .03), (H0[0] + .02, z + .10)], s * (w + .003), s * (w + .012), [(0, 1, 2, 6), (2, 3, 4, 5, 6)])
    tube(m, [(EX - .74, .30, EZ - .225), (EX - .74, .30, EZ - .190)], [.012, .010], 'black', 10); lathe(m, (EX - .74, .30, EZ - .165), (1, 0, 0), [(-.022, 0), (-.018, .014), (0, .026), (.018, .022), (.022, 0)], 'black', 20)      # standby compass
    # seat, consoles, pedals
    e = Mesh(); C.consoles(e, side_stick=False); C.pedals(e); C.seat(e); m.extend(shift(e))
    box(m, (EX + 1.02, 0, EZ - .62), (.55, .74, .50), 'black', .03)
    for y in (-.2, .2):
        box(m, (EX + .98, y, EZ - .35), (.34, .26, .05), 'panel', .012)
    middle_stick(m, t, k)
    return g


def f35b(m, t, k):
    tub(m, 2.07, 4.15, .04, .40)
    P = Plane((2.61, 0, .52), (0, -1, 0), (-math.sin(math.radians(16)), 0, math.cos(math.radians(16))))
    W = min(skin(2.59, .56), .43) - .02
    edge = [(-W, .04), (-W + .05, .18), (-.26, .232), (.26, .232), (W - .05, .18), (W, .04), (W, -.13), (.15, -.17), (.15, -.32), (-.15, -.32), (-.15, -.17), (-W, -.13)]
    panel(m, P, edge, [(0, 1, 2, 3, 4, 5, 6, 7, 10, 11), (7, 8, 9, 10)])
    # one sheet of glass: a strip along the top, four pictures side by side, a strip below them
    A = Plane(tuple(P.at(0, .098, 0)), P.r, P.h); q = .140; wide = 4 * q; top, low = .035, .044; y = (low - top) / 2
    A.box(m, 0, 0, 0, wide + .030, q + top + low + .030, .022, 'bezel', .006); A.box(m, 0, 0, .021, wide + .008, q + top + low + .008, .004, 'black', .0015)
    for i, name in enumerate(('ScreenLeft', 'ScreenMain', 'ScreenRight', 'ScreenLow')):
        A.face(m, (i - 1.5) * q, y, .0254, q - .003, q - .003, None, name)
    A.face(m, 0, y + q / 2 + top / 2, .0254, wide - .003, top - .003, None, 'ScreenTop'); A.face(m, 0, y - q / 2 - low / 2, .0254, wide - .003, low - .003, None, 'ScreenLift')
    # standby display, landing gear panel, switches and warning lamps below it
    P.box(m, 0, -.092, 0, .120, .096, .020, 'bezel', .005); P.face(m, 0, -.092, .0204, .098, .0735, None, 'ScreenUpRight')
    for sg in (-1, 1):
        knob(P, m, sg * .085, -.070, .012); toggle(P, m, sg * .085, -.110, sg)
    gear_panel(P, m, -.27, -.078, .056)
    P.face(m, .245, -.078, .001, .15, .072, 'lamps')
    for i in range(3):
        knob(P, m, -.09 + i * .09, -.200, .011); toggle(P, m, -.09 + i * .09, -.255, 1 if i % 2 else -1, i == 2)
    hood(m, 2.01, 2.64, .675, EZ - .198, .46, 2.54)
    # hoop inside the canopy, which opens in one piece
    hoop = [J.hoop(v, .045) for v in ls(0, math.pi, 25)]
    tube(m, hoop, [.020] * 25, 'black', 10)
    e = Mesh(); C.consoles(e); C.pedals(e); C.seat(e); m.extend(shift(e))
    box(m, (EX + 1.02, 0, EZ - .62), (.55, .74, .50), 'black', .03)
    for y in (-.2, .2):
        box(m, (EX + .98, y, EZ - .35), (.34, .26, .05), 'panel', .012)
    hands(t, k)


def comanche(m, t, k):
    tub(m, 1.10, 2.62, EZ - .98, EZ - .62)
    P = Plane((1.46, 0, EZ - .46), (0, -1, 0), (-math.sin(math.radians(14)), 0, math.cos(math.radians(14))))
    W = min(skin(1.46, EZ - .44), .46) - .02
    edge = [(-W, .02), (-W + .06, .17), (-.24, .222), (.24, .222), (W - .06, .17), (W, .02), (W, -.13), (.13, -.17), (.13, -.36), (-.13, -.36), (-.13, -.17), (-W, -.13)]
    panel(m, P, edge, [(0, 1, 2, 3, 4, 5, 6, 7, 10, 11), (7, 8, 9, 10)])
    for sg, name in ((-1, 'ScreenLeft'), (1, 'ScreenRight')):            # two displays, turned a little towards the pilot
        A = Plane(tuple(P.at(sg * .142, .062, .012)), P.r * math.cos(math.radians(7)) + P.n * sg * math.sin(math.radians(7)), P.h)
        display(A, m, 0, 0, .215, .215, name, .024, (5, 5))
    P.box(m, 0, -.110, 0, .118, .092, .018, 'bezel', .005); P.face(m, 0, -.110, .0184, .098, .0735, None, 'ScreenUpRight')
    for sg in (-1, 1):
        for i in range(3):
            toggle(P, m, sg * (.085 + i * .024), -.100, 1 if i % 2 else -1, i == 2)
        knob(P, m, sg * .095, -.138, .010)
    P.box(m, 0, -.262, 0, .200, .150, .012, 'bezel', .004); P.face(m, 0, -.262, .0125, .186, .128, 'arms'); B_ = Plane(tuple(P.at(0, -.262, .0125)), P.r, P.h)
    for i in range(4):
        toggle(B_, m, -.0697 + i * .0465, .005, -1 if i in (1, 3) else 1, i == 3)
    gear_panel(P, m, -W + .052, -.068, .050); P.face(m, W - .070, -.075, .001, .115, .056, 'lamps')
    hood(m, 1.02, 1.47, .63, EZ - .205, EZ - .46, 1.37)
    for x, w, z0 in ((1.93, .25, .62),):                                 # frame of the canopy, seen from within
        side = [(x, skin(x, z) - .030, z) for z in ls(z0, 1.315, 6)]; roof = [(x, w * q, J.F.top(x, w * q) - .040) for q in (.7, .35, 0)]; pts = side + roof
        tube(m, pts + [(a, -b, c) for a, b, c in pts[-2::-1]], [.020] * (2 * len(pts) - 1), 'black', 10)
    e = Mesh(); C.consoles(e); C.pedals(e); C.seat(e); m.extend(shift(e))
    box(m, (EX + .86, 0, EZ - .50), (.10, .86, .62), 'black', .03)      # back of the second crew member's panel
    v, f = grid([[(EX + .56 + .34 * q, .30 * u, EZ - .20 + .10 * q - .05 * abs(u) ** 3) for u in ls(-1, 1, 9)] for q in ls(0, 1, 4)]); m.add(v, orient(v, f, lambda c: np.array([-.4, 0, 1])), 'hood')
    hands(t, k)


def su57(m, t, k):
    ox, oz = EX - 5.02, EZ - 1.56                                       # laid out round an eye at (5.02, 1.56), then moved
    X, Z = (lambda x: x + ox), (lambda z: z + oz)
    tub(m, X(3.80), X(6.30), Z(.50), Z(.94))
    P = Plane((X(4.33), 0, Z(1.075)), (0, -1, 0), (-math.sin(math.radians(14)), 0, math.cos(math.radians(14))))
    W = min(skin(X(4.34), Z(1.10)) - .025, .46)
    edge = [(-W, .08), (-W + .05, .20), (-.24, .262), (.24, .262), (W - .05, .20), (W, .08), (W, -.17), (.31, -.21), (.17, -.21), (.17, -.35), (-.17, -.35), (-.17, -.21), (-.31, -.21), (-W, -.17)]
    panel(m, P, edge, [(0, 1, 2, 3, 4, 5, 6, 7, 12, 13), (8, 9, 10, 11), (7, 8, 11, 12)])
    # two large displays, turned a little towards the pilot
    for sg, name in ((-1, 'ScreenLeft'), (1, 'ScreenRight')):
        A = Plane(tuple(P.at(sg * .170, .066, .010)), P.r * math.cos(math.radians(7)) + P.n * sg * math.sin(math.radians(7)), P.h)
        display(A, m, 0, 0, .272, .213, name, .020, (8, 7))
    # control panel under the sight, with a small display
    I = Plane(tuple(P.at(0, .222, .030)), (0, -1, 0), (-math.sin(math.radians(20)), 0, math.cos(math.radians(20))))
    I.box(m, 0, 0, -.07, .244, .056, .07, 'bezel', .005); I.face(m, 0, 0, .0004, .236, .050, None, 'black')
    I.box(m, -.050, 0, 0, .112, .050, .005, 'black', .003); I.face(m, -.050, 0, .0055, .104, .0455, None, 'ScreenData')
    for j in range(2):
        for i in range(5):
            I.box(m, .020 + i * .021, .012 - j * .022, 0, .0165, .015, .006, 'button', .002)
    for s in (-1, 1):
        P.box(m, s * .206, .222, 0, .140, .050, .006, 'bezel', .003); P.face(m, s * .206, .222, .0065, .132, .044, 'lamps')
    # stores display between the knees, warning lamps, gear handle and the few switches that are left
    display(P, m, 0, -.225, .150, .150, 'ScreenLow', .018, (5, 5))
    for s in (-1, 1):
        knob(P, m, s * .245, -.115, .011)
        for i in range(5):
            toggle(P, m, s * (.275 + i * .030), -.115, 1 if (i + s) % 2 else -1)
    gear_panel(P, m, -W + .038, .085, .062)
    P.box(m, W - .036, .070, 0, .052, .100, .006, 'bezel', .003); toggle(P, m, W - .046, .088, 1, True); toggle(P, m, W - .024, .088, -1); knob(P, m, W - .036, .045, .011)
    hood(m, X(3.72), X(4.45), Z(1.215), EZ - .205, Z(1.02), X(4.300))
    z, g = EZ - .205, None
    if JET == 'su35':                                                   # wide sight: projector housing, two cheek plates and the glass
        g, H0, _, w = glass(m)
        box(m, (X(4.20), 0, z - .008), (.34, .30, .05), 'black', .014); box(m, (X(4.24), 0, z + .018), (.16, .22, .010), 'bezel', .004); box(m, (X(4.24), 0, z + .024), (.11, .18, .004), 'green', .001)
        for s in (-1, 1):
            plate(m, [(H0[0] - .08, z - .02), (H0[0] + .06, z - .02), (H0[0] + .08, z + .05), (H0[0] + .11, z + .115), (H0[0] + .085, z + .115), (H0[0] - .02, z + .045)], s * (w + .003), s * (w + .011), [(0, 1, 2, 5), (2, 3, 4, 5)])
    else:                                                               # its symbols are in the pilot's helmet, and the hood only carries a flat cover
        cover(m, X(4.18), z); trackers(m, X(4.24), z)
    # seat, consoles, pedals
    e = Mesh(); C.consoles(e, side_stick=False); C.pedals(e); C.seat(e); m.extend(shift(e))
    for s in (-1, 1):
        tube(m, [(X(5.66), s * .19, Z(1.30)), (X(5.80), s * .19, Z(1.70)), (X(5.803), s * .19, Z(1.71))], [.046, .046, .034], 'black', 18)
    box(m, (X(6.05), 0, Z(.98)), (.40, .80, .56), 'black', .03)
    for y in (-.2, .2):
        box(m, (X(6.02), y, Z(1.27)), (.32, .28, .05), 'panel', .012)
    # centre stick and two throttles
    sx, sz = X(4.62), Z(.56)
    dx, dz = EX - 4.22, EZ - 1.12
    node('Throttle', 'CockpitView', (3.76 + dx, .385, .40 + dz), (0, 1, 0)); node('Stick', 'CockpitView', (sx, 0, sz), (0, 1, 0))
    box(m, (sx, 0, sz - .01), (.24, .20, .06), 'black', .02)
    tube(m, [(sx, 0, sz + .02 + i * .0125) for i in range(9)], [.080 - i * .0055 - (.007 if i % 2 else 0) for i in range(9)], 'rubber', 24)
    tube(k, [(sx, 0, sz + .08), (sx - .01, 0, sz + .24), (sx - .005, 0, sz + .31)], [.020, .018, .020], 'steel', 14)
    tube(k, [(sx - .005, 0, sz + .30), (sx - .002, 0, sz + .335), (sx - .006, 0, sz + .37), (sx - .014, 0, sz + .405), (sx - .026, 0, sz + .435), (sx - .034, 0, sz + .45)], [.024, .027, .024, .029, .033, .020], 'grip', 18)
    box(k, (sx + .002, 0, sz + .308), (.080, .062, .012), 'grip', .005); box(k, (sx - .046, 0, sz + .385), (.014, .014, .046), 'red', .004)
    for a, y, c, r in ((-.024, .017, 'red', .006), (-.018, -.016, 'button', .007), (-.042, .014, 'steel', .006), (-.040, -.013, 'black', .007)):
        tube(k, [(sx + a, y, sz + .444), (sx + a, y, sz + .463)], [r, r * .8], c, 12)
    for y in (.358, .412):
        box(t, (3.76 + dx, y, .55 + dz), (.022, .010, .09), 'metal', .002); tube(t, [(3.70 + dx, y, .606 + dz), (3.73 + dx, y, .616 + dz), (3.79 + dx, y, .616 + dz), (3.82 + dx, y, .604 + dz)], [.014, .024, .024, .014], 'grip', 16)
    for x, c in ((3.79, 'button'), (3.765, 'red'), (3.74, 'steel')):
        box(t, (x + dx, .334, .622 + dz), (.012, .008, .010), c, .002)
    return g


def yf23(m, t, k):
    tub(m, 2.49, 5.62, EZ - 1.02, EZ - .60)
    P = Plane((EX - .81, 0, EZ - .52), (0, -1, 0), (-math.sin(math.radians(13)), 0, math.cos(math.radians(13))))
    W = min(skin(EX - .84, EZ - .46) - .03, .46)
    edge = [(-W, .05), (-W + .04, .185), (-.29, .255), (.29, .255), (W - .04, .185), (W, .05), (W, -.15), (.31, -.20), (.15, -.20), (.15, -.345), (-.15, -.345), (-.15, -.20), (-.31, -.20), (-W, -.15)]
    panel(m, P, edge, [(0, 1, 2, 3, 4, 5, 6, 7, 12, 13), (8, 9, 10, 11), (7, 8, 11, 12)])
    for sg, side, small in ((-1, 'ScreenLeft', 'ScreenUpLeft'), (1, 'ScreenRight', 'ScreenUpRight')):       # large display, small one below it
        A = Plane(tuple(P.at(sg * .226, .062, .010)), P.r * math.cos(math.radians(7)) + P.n * sg * math.sin(math.radians(7)), P.h)
        display(A, m, 0, 0, .152, .152, side, .022, (5, 5))
        P.box(m, sg * .222, -.100, 0, .124, .094, .014, 'bezel', .005); P.face(m, sg * .222, -.100, .0144, .104, .078, None, small)
        knob(P, m, sg * .312, -.078, .010); toggle(P, m, sg * .312, -.120, sg)
    display(P, m, 0, -.022, .172, .172, 'ScreenMain', .022, (6, 6)); display(P, m, 0, -.262, .128, .128, 'ScreenLow', .016, (5, 5))
    I = Plane(tuple(P.at(0, .160, .042)), (0, -1, 0), (-math.sin(math.radians(22)), 0, math.cos(math.radians(22))))               # keys and data display under the sight
    I.box(m, 0, 0, -.07, .172, .112, .07, 'bezel', .006); I.face(m, 0, 0, .0004, .164, .104, 'icp')
    I.box(m, 0, .030, 0, .150, .040, .005, 'black', .003); I.face(m, 0, .030, .0055, .082, .0365, None, 'ScreenData')
    for j in range(2):
        for i in range(6):
            I.box(m, -.0625 + i * .025, -.008 - j * .023, 0, .0205, .0165, .006, 'button', .002); I.face(m, -.0625 + i * .025, -.008 - j * .023, .0062, .018, .011, 'key%d' % (j * 6 + i))
    for s in (-1, 1):
        P.face(m, s * .205, .184, .001, .150, .040, 'lamps')
    gear_panel(P, m, -W + .036, .060, .054)
    P.box(m, W - .036, .062, 0, .050, .100, .006, 'bezel', .003); toggle(P, m, W - .046, .080, 1, True); toggle(P, m, W - .024, .080, -1); knob(P, m, W - .036, .037, .011)
    hood(m, 2.53, EX - .78, .655, EZ - .222, EZ - .58, EX - .878)
    # no sight: its symbols are in the pilot's helmet, and the hood only carries a flat cover
    z = EZ - .205; cover(m, EX - .93, z); trackers(m, EX - .90, z)
    # seat, consoles, pedals
    e = Mesh(); C.consoles(e, side_stick=False); C.pedals(e); C.seat(e); m.extend(shift(e))
    box(m, (EX + 1.02, 0, EZ - .55), (.55, .62, .44), 'black', .03)
    for y in (-.15, .15):
        box(m, (EX + .98, y, EZ - .31), (.34, .22, .05), 'panel', .012)
    middle_stick(m, t, k)


def av8b(m, t, k):
    tub(m, 2.0, 4.37, EZ - .98, EZ - .60)
    P = Plane((EX - .81, 0, EZ - .52), (0, -1, 0), (-math.sin(math.radians(13)), 0, math.cos(math.radians(13))))
    W = min(skin(EX - .84, EZ - .46) - .03, .44)
    edge = [(-W, .05), (-W + .04, .185), (-.27, .255), (.27, .255), (W - .04, .185), (W, .05), (W, -.15), (.30, -.20), (.14, -.20), (.14, -.345), (-.14, -.345), (-.14, -.20), (-.30, -.20), (-W, -.15)]
    panel(m, P, edge, [(0, 1, 2, 3, 4, 5, 6, 7, 12, 13), (8, 9, 10, 11), (7, 8, 11, 12)])
    for sg, side in ((-1, 'ScreenLeft'), (1, 'ScreenRight')):                 # a display on either side
        A = Plane(tuple(P.at(sg * .232, .058, .010)), P.r * math.cos(math.radians(8)) + P.n * sg * math.sin(math.radians(8)), P.h)
        display(A, m, 0, 0, .146, .146, side, .022, (5, 5))
    I = Plane(tuple(P.at(0, .150, .046)), (0, -1, 0), (-math.sin(math.radians(24)), 0, math.cos(math.radians(24))))               # keys and data display under the sight
    I.box(m, 0, 0, -.08, .176, .126, .08, 'bezel', .006); I.face(m, 0, 0, .0004, .168, .118, 'icp')
    I.box(m, -.036, .034, 0, .090, .044, .005, 'black', .003); I.face(m, -.036, .034, .0055, .082, .0365, None, 'ScreenData')
    for j in range(3):
        for i in range(4):
            I.box(m, -.060 + i * .026, .002 - j * .0215, 0, .0215, .0165, .006, 'button', .002); I.face(m, -.060 + i * .026, .002 - j * .0215, .0062, .018, .011, 'key%d' % (j * 4 + i))
    knob(I, m, .062, .036, .012); knob(I, m, .062, .000, .010); knob(I, m, .062, -.036, .010)
    # round instruments between the displays, engine and nozzle figures on the right
    for r, h, R, c in ((0, .012, .048, HORIZON), (0, -.098, .046, COMPASS), (-.098, -.062, .034, SPEED), (.098, -.062, .034, HEIGHT), (-.098, -.140, .028, LOAD), (.098, -.140, .028, CLIMB), (.196, -.095, .030, RPM), (.268, -.095, .030, TEMP_L), (.232, -.160, .025, RADAR)):
        dial(P, m, r, h, R, c, 'black')
    gear_panel(P, m, -.300, -.085, .056); P.face(m, -.212, -.090, .001, .080, .052, 'lamps')
    for i in range(3):
        toggle(P, m, -.250 + i * .034, -.150, 1 if i % 2 else -1, i == 2)
    for s in (-1, 1):
        P.face(m, s * .200, .176, .001, .130, .036, 'lamps')
    P.box(m, 0, -.262, 0, .200, .124, .010, 'bezel', .004); P.face(m, 0, -.262, .0105, .190, .115, 'arms'); A = Plane(tuple(P.at(0, -.262, .0105)), P.r, P.h)      # weapons panel between the knees
    for i in range(4):
        toggle(A, m, -.0637 + i * .0425, .0045, -1 if i in (1, 3) else 1, i == 3)
    hood(m, 2.02, EX - .78, .52, EZ - .222, EZ - .56, EX - .878)
    # sight: projector housing, two cheek plates and the glass
    g, H0, H1, w = glass(m); z = EZ - .205; x = EX - .93
    box(m, (x, 0, z - .010), (.30, .25, .06), 'black', .014); box(m, (x + .05, 0, z + .021), (.16, .16, .010), 'bezel', .004); box(m, (x + .05, 0, z + .027), (.11, .12, .004), 'green', .001)
    for s in (-1, 1):
        plate(m, [(H0[0] - .06, z - .02), (H0[0] + .13, z - .02), (H0[0] + .11, z + .05), (H1[0] + .012, H1[1] - .06), (H1[0] + .012, H1[1] - .012), (H1[0] - .022, H1[1] - .03), (H0[0] + .02, z + .10)], s * (w + .003), s * (w + .012), [(0, 1, 2, 6), (2, 3, 4, 5, 6)])
    # seat, consoles, pedals
    e = Mesh(); C.consoles(e, side_stick=False); C.pedals(e); C.seat(e); m.extend(shift(e))
    box(m, (EX + .86, 0, EZ - .45), (.30, .56, .60), 'black', .03)
    middle_stick(m, t, k, (.345,))
    dx, dz = EX - 4.22, EZ - 1.12                                       # the nozzle lever, between the throttle and the wall
    box(m, (3.76 + dx, .405, .535 + dz), (.20, .030, .012), 'black', .004)
    for i in range(6):
        box(m, (3.68 + dx + i * .032, .4215, .5415 + dz), (.003, .008, .002), 'white', 0)
    box(m, (3.70 + dx, .405, .575 + dz), (.016, .010, .08), 'metal', .002); tube(m, [(3.70 + dx, .388, .618 + dz), (3.70 + dx, .395, .620 + dz), (3.70 + dx, .418, .620 + dz), (3.70 + dx, .424, .618 + dz)], [.010, .017, .017, .010], 'red', 16)
    return g


def enclose(m, P, W):
    """What closes in around the pilot of the J-50: the niche behind the seat, padded rails and walls, breakers, vents, handles and hoses."""
    # niche under the spine, with a padded roof and a bulkhead behind the seat
    rows = J.NICHE()
    for s in (1, -1):
        v, f = grid([[(x, s * y, z) for x, y, z in r] for r in rows]); m.add(v, orient(v, f, lambda c: np.array([-.1, -c[1], .9 - c[2]])), 'wall')
    q = rows[-1]; ring = [(x, y, z) for x, y, z in q] + [(x, -y, z) for x, y, z in q[-2::-1]]
    m.add(ring, orient(ring, [tuple(range(len(ring)))], lambda c: np.array([-1, 0, 0])), 'black')
    lip = [(x, y - .022, z - .012) for x, y, z in rows[0]]; lip = lip[:-1] + [(lip[-1][0], 0, lip[-1][2])]
    tube(m, lip + [(x, -y, z) for x, y, z in lip[-2::-1]], [.020] * (2 * len(lip) - 1), 'edge', 10)                          # padded arch where the canopy shuts
    for s in (-1, 1):
        box(m, (5.53, s * .40, .80), (.12, .16, .20), 'panel', .015); box(m, (5.465, s * .40, .82), (.012, .11, .07), 'bezel', .004)
        tube(m, [(5.45, s * .30, .62), (5.47, s * .31, .85), (5.53, s * .27, 1.10)], [.016] * 3, 'steel', 10)                 # canopy rams
        tube(m, [(5.49, s * .47, .62), (5.49, s * .485, .80), (5.55, s * .44, 1.0)], [.009] * 3, 'rubber', 8)
    for s in (1, -1):
        c = J.CORD(4.62, 5); tube(m, [(x, s * y, z) for x, y, z in c], [.0030] * len(c), 'steel', 5)                          # cords in the glass, only those overhead: the front ones would cross the view
        y_at = lambda x, dz=0.: min(skin(x, sill(x) + dz), .62)
        # padded rail, light strip under it, and quilted padding on the wall
        xs = ls(EX - .90, 5.13, 15)
        tube(m, [(x, s * (y_at(x) - .034), sill(x) + .008) for x in xs], [.021] * len(xs), 'edge', 10)
        tube(m, [(x, s * (min(y_at(x), .54) - .064), sill(x) - .030) for x in ls(EX - .70, 4.95, 10)], [.0021] * 10, 'glow', 6)
        U = Plane((0, s * .478, 0), (-s, 0, 0), (0, 0, 1)); U.n = Vector((0, -s, 0)); at = lambda x: -s * x
        U.face(m, at(EX + .24), .515, .002, .56, .125, 'quilt'); U.face(m, at(EX - .19), .515, .002, .26, .125, 'quilt')
        U.box(m, at(EX + .24), .584, 0, .58, .010, .006, 'black', .002)
        # breakers ahead of it on the right, map case on the left
        if s < 0:
            U.box(m, at(EX - .48), .520, 0, .30, .118, .012, 'panel', .003); U.face(m, at(EX - .48), .520, .0125, .290, .1015, 'breakers')
            for i in range(16):
                r, h = at(EX - .48) - .145 + .290 * (58 + (i % 8) * 98) / 800, .520 + .05075 - .1015 * (84 + (i // 8) * 134) / 280
                U.tube(m, [(r, h, .012), (r, h, .024), (r, h, .026)], [.0062, .0062, .004], 'black', 10); U.tube(m, [(r, h, .026), (r, h, .0265)], [.0034, .0034], 'white', 8)
        else:
            U.box(m, at(EX - .48), .505, 0, .28, .10, .034, 'panel', .006); U.box(m, at(EX - .48), .552, .010, .22, .014, .012, 'white', .001); U.box(m, at(EX - .48), .495, .034, .10, .016, .003, 'black', .001)
        # latch hooks and handles on the canopy rail
        for x in (EX - .52, EX - .06, EX + .32):
            y = s * (y_at(x) - .060); box(m, (x, y, sill(x) + .010), (.085, .030, .034), 'steel', .005); tube(m, [(x - .030, y, sill(x) + .026), (x + .010, y - s * .012, sill(x) + .046), (x + .034, y - s * .012, sill(x) + .040)], [.007, .007, .006], 'metal', 8)
        x = EX - .30; y = s * (y_at(x) - .072)
        tube(m, [(x - .075, y, sill(x) - .012), (x - .070, y - s * .030, sill(x) + .004), (x + .070, y - s * .030, sill(x) + .004), (x + .075, y, sill(x) - .012)], [.0085] * 4, 'yellow' if s > 0 else 'black', 10)
        # cable loom, and the hoses of the breathing mask and the pressure suit
        tube(m, [(x, s * .468, .452 + .006 * math.sin(x * 40)) for x in ls(EX - .62, EX + .50, 24)], [.008] * 24, 'rubber', 7)
        for x in ls(EX - .55, EX + .45, 6):
            box(m, (x, s * .470, .452), (.014, .020, .026), 'steel', .002)
        # air vents in the corners of the panel, light strip under the hood, touch keys beside the display
        r, h = -s * .352, .148; P.tube(m, [(r, h, 0), (r, h, .018), (r, h, .022)], [.034, .034, .029], 'bezel', 22); P.tube(m, [(r, h, .012), (r, h, .0125)], [.028, .028], 'black', 20)
        for i in (-1, 0, 1):
            P.box(m, r, h + i * .014, .013, .050 if not i else .040, .003, .009, 'steel', .0006)
        P.box(m, -s * .340, .030, 0, .046, .150, .012, 'bezel', .003); P.face(m, -s * .340, .030, .0125, .040, .140, 'keys')
        P.box(m, -s * .378, .030, 0, .010, .140, .010, 'black', .002)
        # tracker cameras for the helmet, and warning lamps either side of the middle
        x, z = EX - .80, EZ - .232
        tube(m, [(x, s * .285, z - .03), (x, s * .285, z + .012)], [.010, .008], 'black', 10); box(m, (x, s * .285, z + .020), (.026, .034, .022), 'black', .005); box(m, (x + .0135, s * .285, z + .020), (.002, .016, .011), 'steel', .0005)
        box(m, (EX - .775, s * .205, z + .006), (.030, .052, .026), 'bezel', .004); box(m, (EX - .759, s * .205, z + .006), (.003, .042, .018), 'lamp' if s > 0 else 'yellow', .001)
    hose = [(EX + .10, -.250, .44), (EX - .02, -.262, .50), (EX - .10, -.232, .60), (EX - .02, -.170, .68), (EX + .12, -.120, .66)]
    pts = [tuple(np.array(a) + (np.array(b) - np.array(a)) * t) for a, b in zip(hose, hose[1:]) for t in ls(0, 1, 9)[:-1]]
    pts = [tuple(np.mean([pts[max(0, min(len(pts) - 1, i + k))] for k in (-3, -2, -1, 0, 1, 2, 3)], 0)) for i in range(len(pts))]
    tube(m, pts, [.017 if i % 2 else .0135 for i in range(len(pts))], 'rubber', 10)
    # signs, floor ribs, and the light strip under the hood
    for s in (1, -1):
        c = Plane((EX - .06, s * .2885, .345), (0, -1, 0), (0, 0, 1)); c.r = Vector((-s, 0, 0)); c.n = Vector((0, -s, 0)); c.face(m, 0, 0, .004, .150, .040, 'hoist' if s > 0 else 'exits')
    for x in ls(EX - .95, EX - .35, 9):
        box(m, (x, 0, EZ - .994), (.012, .50, .010), 'steel', .002)
    arc = [(-W + .055, .160), (-.30, .2275), (.30, .2275), (W - .055, .160)]
    P.tube(m, [(r, h, .006) for r, h in arc], [.0020] * 4, 'glow', 6)


def j50(m, t, k):
    tub(m, 3.46, 6.02, EZ - 1.0, EZ - .60)
    P = Plane((EX - .80, 0, EZ - .52), (0, -1, 0), (-math.sin(math.radians(15)), 0, math.cos(math.radians(15))))
    W = min(skin(EX - .84, EZ - .46) - .03, .45)
    edge = [(-W, .05), (-W + .04, .18), (-.29, .242), (.29, .242), (W - .04, .18), (W, .05), (W, -.15), (.31, -.20), (.13, -.20), (.13, -.335), (-.13, -.335), (-.13, -.20), (-.31, -.20), (-W, -.15)]
    panel(m, P, edge, [(0, 1, 2, 3, 4, 5, 6, 7, 12, 13), (8, 9, 10, 11), (7, 8, 11, 12)])
    # one wide sheet of glass: three pictures side by side under a strip of figures
    A = Plane(tuple(P.at(0, .070, 0)), P.r, P.h); q, top = .196, .037; wide = 3 * q
    A.box(m, 0, 0, 0, wide + .030, q + top + .030, .022, 'bezel', .006); A.box(m, 0, 0, .021, wide + .008, q + top + .008, .004, 'black', .0015)
    for i, name in enumerate(('ScreenLeft', 'ScreenMain', 'ScreenRight')):
        A.face(m, (i - 1) * q, -top / 2, .0254, q - .003, q - .003, None, name)
    A.face(m, 0, q / 2, .0254, wide - .003, top - .003, None, 'ScreenTop')
    # keys and a small display above it
    I = Plane(tuple(P.at(0, .222, .030)), (0, -1, 0), (-math.sin(math.radians(22)), 0, math.cos(math.radians(22))))
    I.box(m, 0, 0, -.07, .250, .052, .07, 'bezel', .005); I.face(m, 0, 0, .0004, .242, .046, None, 'black')
    I.box(m, 0, 0, 0, .108, .047, .005, 'black', .003); I.face(m, 0, 0, .0055, .100, .0435, None, 'ScreenData')
    for s in (-1, 1):
        for j in range(2):
            for i in range(3):
                I.box(m, s * (.068 + i * .021), .011 - j * .021, 0, .0165, .015, .006, 'button', .002)
    # stores display between the knees, engine and standby displays beside it
    display(P, m, 0, -.200, .150, .150, 'ScreenLow', .016, (5, 5))
    for sg, name in ((-1, 'ScreenUpLeft'), (1, 'ScreenUpRight')):
        P.box(m, sg * .165, -.112, 0, .112, .086, .014, 'bezel', .005); P.face(m, sg * .165, -.112, .0144, .096, .072, None, name)
        for i in range(3):
            toggle(P, m, sg * (.250 + i * .028), -.092, 1 if (i + sg) % 2 else -1)
        knob(P, m, sg * .252, -.135, .010)
    gear_panel(P, m, -W + .062, -.112, .050); P.face(m, W - .084, -.135, .001, .092, .046, 'lamps')
    hood(m, 3.58, EX - .77, .79, EZ - .212, EZ - .58, EX - .868)
    # seat, consoles, pedals
    e = Mesh(); C.consoles(e); C.pedals(e); C.seat(e); m.extend(shift(e))
    enclose(m, P, W)
    hands(t, k)


def fa18f(m, t, k):
    floor = EZ - 1.0; tub(m, 3.36, 7.88, floor, EZ - .62)
    P = Plane((EX - .81, 0, EZ - .52), (0, -1, 0), (-math.sin(math.radians(13)), 0, math.cos(math.radians(13))))
    W = min(skin(EX - .84, EZ - .46) - .03, .46)
    edge = [(-W, .05), (-W + .02, .185), (-.30, .255), (.30, .255), (W - .02, .185), (W, .05), (W, -.15), (.31, -.20), (.15, -.20), (.15, -.345), (-.15, -.345), (-.15, -.20), (-.31, -.20), (-W, -.15)]
    panel(m, P, edge, [(0, 1, 2, 3, 4, 5, 6, 7, 12, 13), (8, 9, 10, 11), (7, 8, 11, 12)])
    for sg, side, small in ((-1, 'ScreenLeft', 'ScreenUpLeft'), (1, 'ScreenRight', 'ScreenUpRight')):       # one display on each side, a small one below it
        A = Plane(tuple(P.at(sg * .236, .098, .010)), P.r * math.cos(math.radians(6)) + P.n * sg * math.sin(math.radians(6)), P.h)
        display(A, m, 0, 0, .150, .150, side, .021, (5, 5))
        P.box(m, sg * .212, -.066, 0, .124, .094, .014, 'bezel', .005); P.face(m, sg * .212, -.066, .0144, .104, .078, None, small)
        knob(P, m, sg * .305, -.040, .010); knob(P, m, sg * .305, -.074, .009)
        for i in range(4):
            toggle(P, m, sg * (.175 + i * .032), -.140, 1 if i % 2 else -1, i == 3)
    U = Plane(tuple(P.at(0, .138, .034)), P.r, P.h); U.box(m, 0, 0, -.06, .196, .196, .06, 'bezel', .008); display(U, m, 0, .004, .150, .150, 'ScreenLow', .018, (0, 0))       # touch screen
    for s in (-1, 1):
        knob(U, m, s * .084, -.084, .009)
    display(P, m, 0, -.066, .160, .160, 'ScreenMain', .020, (5, 5))
    P.box(m, 0, -.262, 0, .180, .124, .010, 'bezel', .004); P.face(m, 0, -.262, .0105, .170, .115, 'arms'); A = Plane(tuple(P.at(0, -.262, .0105)), P.r, P.h)          # weapons panel between the knees
    for i in range(4):
        toggle(A, m, -.0637 + i * .0425, .0045, -1 if i in (1, 3) else 1, i == 3)
    gear_panel(P, m, -W + .032, -.075, .052)
    P.box(m, W - .034, -.110, 0, .046, .070, .006, 'bezel', .003); toggle(P, m, W - .044, -.100, 1, True); toggle(P, m, W - .024, -.100, -1)
    hood(m, 3.39, EX - .78, .885, EZ - .222, EZ - .58, EX - .878)
    # sight: projector housing, two cheek plates and the glass
    g, H0, H1, w = glass(m); z = EZ - .205; x = EX - .86
    box(m, (x, 0, z - .008), (.34, .25, .05), 'black', .014); box(m, (x + .06, 0, z + .018), (.15, .15, .010), 'bezel', .004); box(m, (x + .06, 0, z + .024), (.10, .11, .004), 'green', .001)
    for s in (-1, 1):
        plate(m, [(H0[0] - .08, z - .02), (H0[0] + .06, z - .02), (H0[0] + .08, z + .05), (H0[0] + .11, z + .115), (H0[0] + .085, z + .115), (H0[0] - .02, z + .045)], s * (w + .003), s * (w + .011), [(0, 1, 2, 5), (2, 3, 4, 5)])
        for a, b in ((.12, -.018), (.20, -.030)):                       # warning lamps at the edge of the hood
            box(m, (EX - .772, s * (w + a - .06), EZ - .235 + b * .4), (.012, .034, .016), 'lamp' if a < .15 else 'yellow', .002)
    # front seat, consoles, pedals
    e = Mesh(); C.consoles(e, side_stick=False); C.pedals(e); C.seat(e); m.extend(shift(e))
    middle_stick(m, t, k)
    # the second crew member behind: panel housing, side consoles, seat and figure
    ex, _, ez = J.EYE2
    box(m, (ex - .74, 0, ez - .41), (.22, .68, .36), 'panel', .03); box(m, (ex - .74, 0, ez - .80), (.20, .34, .44), 'black', .03)
    v, f = grid([[(a, .35 * u, b - .07 * u * u) for u in ls(-1, 1, 9)] for a, b in ((ex - .90, ez - .235), (ex - .70, ez - .215), (ex - .58, ez - .235))]); m.add(v, orient(v, f, lambda c: np.array([0, 0, 1])), 'hood')
    for s in (-1, 1):
        box(m, (ex + .05, s * .36, ez - .68), (1.25, .15, .22), 'console', .015)
    e = Mesh(); C.seat(e); dx, dz = ex - 4.22, ez - 1.12; m.extend(e.moved(lambda p: (p[0] + dx, p[1], p[2] + dz)))
    figure = importlib.import_module('parts').crew(J.EYE2, hud=False)[1]; V, look = np.array(figure.v), dict(Helmet='white', Visor='black', Suit='green', Vest='cushion', Rubber='rubber')
    for q, mat in zip(figure.f, figure.m):
        if V[list(q)].mean(0)[0] > ex - .70:
            m.add([tuple(V[i]) for i in q], [tuple(range(len(q)))], look[mat])
    box(m, (7.60, 0, ez - .42), (.50, .62, .44), 'black', .03)
    for y in (-.15, .15):
        box(m, (7.58, y, ez - .18), (.34, .22, .05), 'panel', .012)
    return g


def typhoon(m, t, k):
    floor = EZ - 1.0; tub(m, 2.40, 4.84, floor, EZ - .62)
    P = Plane((EX - .80, 0, EZ - .52), (0, -1, 0), (-math.sin(math.radians(14)), 0, math.cos(math.radians(14))))
    W = min(skin(EX - .84, EZ - .46) - .03, .45)
    edge = [(-W, .05), (-W + .02, .16), (-.27, .242), (.27, .242), (W - .02, .16), (W, .05), (W, -.15), (.31, -.20), (.14, -.20), (.14, -.335), (-.14, -.335), (-.14, -.20), (-.31, -.20), (-W, -.15)]
    panel(m, P, edge, [(0, 1, 2, 3, 4, 5, 6, 7, 12, 13), (8, 9, 10, 11), (7, 8, 11, 12)])
    q = .158                                                            # three equal displays, the outer two turned towards the pilot
    for sg, name in ((-1, 'ScreenLeft'), (1, 'ScreenRight')):
        A = Plane(tuple(P.at(sg * .213, .040, .012)), P.r * math.cos(math.radians(7)) + P.n * sg * math.sin(math.radians(7)), P.h)
        display(A, m, 0, 0, q, q, name, .021, (5, 5))
    display(P, m, 0, .012, q, q, 'ScreenMain', .018, (5, 5))
    # control panel under the sight: keys, and a wide data display over them
    I = Plane(tuple(P.at(0, .172, .034)), (0, -1, 0), (-math.sin(math.radians(20)), 0, math.cos(math.radians(20))))
    I.box(m, 0, 0, -.07, .236, .094, .07, 'bezel', .006); I.box(m, 0, .022, 0, .150, .040, .005, 'black', .003); I.face(m, 0, .022, .0055, .142, .036, None, 'ScreenData')
    for s in (-1, 1):
        for j in range(2):
            I.box(m, s * .096, .031 - j * .020, 0, .024, .014, .006, 'button', .002)
    for i in range(9):
        I.box(m, (i - 4) * .0245, -.024, 0, .019, .016, .006, 'button', .002)
    # small standby displays under the outer ones, weapons panel between the knees
    for sg, small in ((-1, 'ScreenUpLeft'), (1, 'ScreenUpRight')):
        P.box(m, sg * .196, -.112, 0, .108, .084, .014, 'bezel', .005); P.face(m, sg * .196, -.112, .0144, .092, .070, None, small)
        for i in range(3):
            toggle(P, m, sg * (.272 + i * .026), -.092, 1 if (i + sg) % 2 else -1, i == 2)
        knob(P, m, sg * .274, -.134, .010); knob(P, m, sg * .312, -.134, .009)
    P.face(m, 0, -.128, .001, .118, .050, 'lamps')
    P.box(m, 0, -.262, 0, .180, .124, .010, 'bezel', .004); P.face(m, 0, -.262, .0105, .170, .115, 'arms'); A = Plane(tuple(P.at(0, -.262, .0105)), P.r, P.h)
    for i in range(4):
        toggle(A, m, -.0637 + i * .0425, .0045, -1 if i in (1, 3) else 1, i == 3)
    gear_panel(P, m, -W + .030, .078, .046)
    hood(m, 2.44, EX - .77, .815, EZ - .222, EZ - .58, EX - .868)
    # wide sight: projector housing, two cheek plates and the glass
    g, H0, H1, w = glass(m); z = EZ - .205; x = EX - .92
    box(m, (x, 0, z - .012), (.34, .30, .05), 'black', .014); box(m, (x + .06, 0, z + .014), (.15, .20, .010), 'bezel', .004); box(m, (x + .06, 0, z + .020), (.10, .16, .004), 'green', .001)
    for s in (-1, 1):
        plate(m, [(H0[0] - .08, z - .02), (H0[0] + .06, z - .02), (H0[0] + .08, z + .05), (H0[0] + .11, z + .115), (H0[0] + .085, z + .115), (H0[0] - .02, z + .045)], s * (w + .003), s * (w + .011), [(0, 1, 2, 5), (2, 3, 4, 5)])
        for a, b in ((.205, -.018), (.255, -.040)):                     # warning lamps at the edge of the hood
            box(m, (EX - .762, s * a, EZ - .235 + b * .4), (.012, .034, .016), 'lamp' if a < .23 else 'yellow', .002)
    e = Mesh(); C.consoles(e, side_stick=False); C.pedals(e); C.seat(e); m.extend(shift(e))
    middle_stick(m, t, k)
    return g


def rafale(m, t, k):
    floor = EZ - 1.0; tub(m, 2.50, 4.62 if SOLO else 6.36, floor, EZ - .62)
    P = Plane((EX - .80, 0, EZ - .52), (0, -1, 0), (-math.sin(math.radians(14)), 0, math.cos(math.radians(14))))
    W = min(skin(EX - .84, EZ - .46) - .03, .45)
    edge = [(-W, .05), (-W + .02, .16), (-.27, .236), (.27, .236), (W - .02, .16), (W, .05), (W, -.15), (.31, -.20), (.14, -.20), (.14, -.335), (-.14, -.335), (-.14, -.20), (-.31, -.20), (-W, -.15)]
    panel(m, P, edge, [(0, 1, 2, 3, 4, 5, 6, 7, 12, 13), (8, 9, 10, 11), (7, 8, 11, 12)])
    # the deep middle display, set high and further away so that the eyes need not refocus from the sight
    U = Plane(tuple(P.at(0, .112, .020)), P.r, P.h); U.box(m, 0, 0, -.07, .206, .200, .07, 'bezel', .010); display(U, m, 0, 0, .172, .172, 'ScreenMain', .016, (0, 0))
    # a touch display on either side, turned towards the pilot
    for sg, name in ((-1, 'ScreenLeft'), (1, 'ScreenRight')):
        A = Plane(tuple(P.at(sg * .182, .006, .016)), P.r * math.cos(math.radians(12)) + P.n * sg * math.sin(math.radians(12)), P.h)
        display(A, m, 0, 0, .126, .126, name, .018, (0, 0))
    # engine and fuel figures, standby displays, warning lamps
    P.box(m, 0, -.045, 0, .186, .056, .010, 'bezel', .005); P.face(m, 0, -.045, .0104, .176, .046, None, 'ScreenData')
    for sg, small in ((-1, 'ScreenUpLeft'), (1, 'ScreenUpRight')):
        P.box(m, sg * .164, -.118, 0, .104, .080, .014, 'bezel', .005); P.face(m, sg * .164, -.118, .0144, .088, .066, None, small)
        for i in range(3):
            toggle(P, m, sg * (.236 + i * .024), -.106, 1 if (i + sg) % 2 else -1, i == 2)
        knob(P, m, sg * .238, -.146, .010); knob(P, m, sg * .272, -.146, .009)
    for i in range(6):
        P.box(m, (i - 2.5) * .030, -.096, 0, .022, .016, .006, 'button', .002)
    P.face(m, 0, -.146, .001, .118, .050, 'lamps')
    P.box(m, 0, -.262, 0, .180, .124, .010, 'bezel', .004); P.face(m, 0, -.262, .0105, .170, .115, 'arms'); A = Plane(tuple(P.at(0, -.262, .0105)), P.r, P.h)
    for i in range(4):
        toggle(A, m, -.0637 + i * .0425, .0045, -1 if i in (1, 3) else 1, i == 3)
    gear_panel(P, m, -W + .030, .100, .044)
    hood(m, 2.54, EX - .77, .815, EZ - .222, EZ - .58, EX - .868)
    # wide sight: projector housing, two cheek plates and the glass
    g, H0, H1, w = glass(m); z = EZ - .205; x = EX - .92
    box(m, (x, 0, z - .012), (.34, .30, .05), 'black', .014); box(m, (x + .06, 0, z + .014), (.15, .20, .010), 'bezel', .004); box(m, (x + .06, 0, z + .020), (.10, .16, .004), 'green', .001)
    for s in (-1, 1):
        plate(m, [(H0[0] - .08, z - .02), (H0[0] + .06, z - .02), (H0[0] + .08, z + .05), (H0[0] + .11, z + .115), (H0[0] + .085, z + .115), (H0[0] - .02, z + .045)], s * (w + .003), s * (w + .011), [(0, 1, 2, 5), (2, 3, 4, 5)])
        for a, b in ((.205, -.018), (.255, -.040)):                     # warning lamps at the edge of the hood
            box(m, (EX - .762, s * a, EZ - .235 + b * .4), (.012, .034, .016), 'lamp' if a < .23 else 'yellow', .002)
    e = Mesh(); C.consoles(e); C.pedals(e); C.seat(e); m.extend(shift(e))
    hands(t, k)                                                         # throttle on the left, stick on the right console
    if SOLO:                                                            # avionics behind the seat, the canopy's inner arch is too far back to be seen
        box(m, (4.86, 0, EZ - .36), (.44, .56, .30), 'black', .03); box(m, (5.40, 0, EZ - .42), (.70, .60, .18), 'black', .03)
        return g
    # the second crew member behind: panel housing, side consoles, seat and figure
    ex, _, ez = J.EYE2
    box(m, (ex - .74, 0, ez - .41), (.22, .68, .36), 'panel', .03); box(m, (ex - .74, 0, ez - .80), (.20, .34, .44), 'black', .03)
    v, f = grid([[(a, .35 * u, b - .07 * u * u) for u in ls(-1, 1, 9)] for a, b in ((ex - .90, ez - .235), (ex - .70, ez - .215), (ex - .58, ez - .235))]); m.add(v, orient(v, f, lambda c: np.array([0, 0, 1])), 'hood')
    for s in (-1, 1):
        box(m, (ex + .05, s * .36, ez - .68), (1.25, .15, .22), 'console', .015)
    e = Mesh(); C.seat(e); dx, dz = ex - 4.22, ez - 1.12; m.extend(e.moved(lambda p: (p[0] + dx, p[1], p[2] + dz)))
    figure = importlib.import_module('parts').crew(J.EYE2, hud=False)[1]; V, look = np.array(figure.v), dict(Helmet='white', Visor='black', Suit='green', Vest='cushion', Rubber='rubber')
    for q, mat in zip(figure.f, figure.m):
        if V[list(q)].mean(0)[0] > ex - .70:
            m.add([tuple(V[i]) for i in q], [tuple(range(len(q)))], look[mat])
    box(m, (6.36, 0, ez - .42), (.40, .56, .40), 'black', .03)
    return g


def gripen(m, t, k):
    floor = EZ - 1.0; tub(m, 2.26, 5.00, floor, EZ - .62)
    P = Plane((EX - .80, 0, EZ - .52), (0, -1, 0), (-math.sin(math.radians(14)), 0, math.cos(math.radians(14))))
    W = min(skin(EX - .84, EZ - .46) - .03, .45)
    edge = [(-W, .05), (-W + .02, .16), (-.27, .240), (.27, .240), (W - .02, .16), (W, .05), (W, -.15), (.31, -.20), (.14, -.20), (.14, -.335), (-.14, -.335), (-.14, -.20), (-.31, -.20), (-W, -.15)]
    panel(m, P, edge, [(0, 1, 2, 3, 4, 5, 6, 7, 12, 13), (8, 9, 10, 11), (7, 8, 11, 12)])
    # one wide sheet of glass: three pictures side by side under a strip of figures
    A = Plane(tuple(P.at(0, .042, 0)), P.r, P.h); q, top = .166, .030; wide = 3 * q
    A.box(m, 0, 0, 0, wide + .030, q + top + .030, .022, 'bezel', .006); A.box(m, 0, 0, .021, wide + .008, q + top + .008, .004, 'black', .0015)
    for i, name in enumerate(('ScreenLeft', 'ScreenMain', 'ScreenRight')):
        A.face(m, (i - 1) * q, -top / 2, .0254, q - .003, q - .003, None, name)
    A.face(m, 0, q / 2, .0254, wide - .003, top - .003, None, 'ScreenTop')
    # keys and a small data display above it, under the sight
    I = Plane(tuple(P.at(0, .200, .032)), (0, -1, 0), (-math.sin(math.radians(20)), 0, math.cos(math.radians(20))))
    I.box(m, 0, 0, -.07, .236, .062, .07, 'bezel', .006); I.box(m, 0, .008, 0, .118, .036, .005, 'black', .003); I.face(m, 0, .008, .0055, .110, .032, None, 'ScreenData')
    for s in (-1, 1):
        for i in range(2):
            for j in range(2):
                I.box(m, s * (.074 + i * .024), .014 - j * .024, 0, .019, .016, .006, 'button', .002)
    # standby displays, warning lamps and switches below, weapons panel between the knees
    for sg, small in ((-1, 'ScreenUpLeft'), (1, 'ScreenUpRight')):
        P.box(m, sg * .126, -.122, 0, .104, .080, .014, 'bezel', .005); P.face(m, sg * .126, -.122, .0144, .088, .066, None, small)
        for i in range(3):
            toggle(P, m, sg * (.206 + i * .025), -.108, 1 if (i + sg) % 2 else -1, i == 2)
        knob(P, m, sg * .208, -.150, .010); knob(P, m, sg * .244, -.150, .009)
    P.face(m, 0, -.122, .001, .122, .060, 'lamps')
    P.box(m, 0, -.262, 0, .180, .124, .010, 'bezel', .004); P.face(m, 0, -.262, .0105, .170, .115, 'arms'); B_ = Plane(tuple(P.at(0, -.262, .0105)), P.r, P.h)
    for i in range(4):
        toggle(B_, m, -.0637 + i * .0425, .0045, -1 if i in (1, 3) else 1, i == 3)
    gear_panel(P, m, -W + .034, -.110, .044)
    hood(m, 2.32, EX - .77, .665, EZ - .222, EZ - .58, EX - .868)
    # wide sight: projector housing, two cheek plates and the glass
    g, H0, H1, w = glass(m); z = EZ - .205; x = EX - .92
    box(m, (x, 0, z - .012), (.34, .30, .05), 'black', .014); box(m, (x + .06, 0, z + .014), (.15, .20, .010), 'bezel', .004); box(m, (x + .06, 0, z + .020), (.10, .16, .004), 'green', .001)
    for s in (-1, 1):
        plate(m, [(H0[0] - .08, z - .02), (H0[0] + .06, z - .02), (H0[0] + .08, z + .05), (H0[0] + .11, z + .115), (H0[0] + .085, z + .115), (H0[0] - .02, z + .045)], s * (w + .003), s * (w + .011), [(0, 1, 2, 5), (2, 3, 4, 5)])
        for a, b in ((.205, -.018), (.255, -.040)):                     # warning lamps at the edge of the hood
            box(m, (EX - .762, s * a, EZ - .235 + b * .4), (.012, .034, .016), 'lamp' if a < .23 else 'yellow', .002)
    e = Mesh(); C.consoles(e, side_stick=False); C.pedals(e); C.seat(e); m.extend(shift(e))
    middle_stick(m, t, k, (.385,))
    box(m, (4.86, 0, EZ - .36), (.40, .52, .26), 'black', .03)      # avionics behind the seat
    return g


def b21(m, t, k):
    """Two seats side by side. Everything is laid out round the pilot on the left, so the middle of the aircraft is at y = -MID."""
    MID = J.EYE[1]; top = lambda x, y: float(J.upper(x, abs(y + MID))[0]); floor = EZ - .90; OUT = 1.54; L, R = OUT - MID, -OUT - MID      # inside walls, left and right
    # walls, floor, bulkhead behind the seats
    for y, d in ((L, -1), (R, 1)):
        rows = [[(x, y, max(floor, top(x, y) - .03)), (x, y, max(floor, min(.36, top(x, y) - .05))), (x, y, floor)] for x in ls(1.6, 4.75, 22)]
        for i, mat in enumerate(('wall', 'wall')):
            v, f = grid([[r[i] for r in rows], [r[i + 1] for r in rows]]); m.add(v, orient(v, f, lambda c, d=d: np.array([0, d, 0])), mat)
        a, b = (L, .53) if d < 0 else (R, -.53 - 2 * MID); box(m, (3.80, (a + b) / 2, EZ - .60), (1.90, abs(a - b), .05), 'console', .01)       # shelf between wall and console
        box(m, (3.80, b, EZ - .80), (1.90, .02, .40), 'black', .004)
        for x in ls(3.0, 4.5, 6):
            box(m, (x, y + d * .02, EZ - .47), (.035, .04, .22), 'rail', .006)
        tube(m, [(x, y + d * .03, EZ - .40) for x in ls(2.95, 4.6, 6)], [.010] * 6, 'black', 8); tube(m, [(x, y + d * .03, EZ - .44) for x in ls(2.95, 4.6, 6)], [.007] * 6, 'steel', 8)
        box(m, (3.35, y + d * .05, EZ - .53), (.22, .09, .09), 'black', .015); box(m, (4.15, y + d * .05, EZ - .53), (.30, .09, .09), 'panel', .015)
    q = [(1.6, L, floor), (4.75, L, floor), (4.75, R, floor), (1.6, R, floor)]; m.add(q, orient(q, [(0, 1, 2, 3)], lambda c: np.array([0, 0, 1])), 'floor')
    ys = ls(R, L, 30); rows = [[(4.72, y, top(4.72, y) - .03) for y in ys], [(4.72, y, floor) for y in ys]]; v, f = grid(rows); m.add(v, orient(v, f, lambda c: np.array([-1, 0, 0])), 'wall')
    for y in (L - .50, -MID, R + .50):
        box(m, (4.69, y, EZ - .35), (.05, .36, .70), 'panel', .02)
    box(m, (4.68, -MID, EZ - .05), (.03, .52, .06), 'rail', .008)
    # glare shield across the whole width. It ducks under the skin toward the sides and the nose.
    xs, ys = ls(1.55, EX - .77, 12), ls(R + .02, L - .02, 45); Z = EZ - .215
    ridge = lambda x, y: min(Z - .10 * ((EX - .77 - x) / 1.3) ** 2, top(x, y) - .03); rows = [[(x, y, ridge(x, y)) for y in ys] for x in xs]
    v, f = grid(rows); m.add(v, orient(v, f, lambda c: np.array([0, 0, 1])), 'hood')
    lip = rows[-1]; under = [(x - .02, y, z - .035) for x, y, z in lip]; back = [(x - .10, y, z - .045) for x, y, z in lip]
    v, f = grid([lip, under]); m.add(v, orient(v, f, lambda c: np.array([1, 0, 0])), 'edge'); v, f = grid([under, back]); m.add(v, orient(v, f, lambda c: np.array([0, 0, -1])), 'black')
    # panel from wall to wall
    tilt = math.radians(14); P = Plane((EX - .80, 0, EZ - .52), (0, -1, 0), (-math.sin(tilt), 0, math.cos(tilt)))
    rs = ls(-L + .03, -R - .03, 40); high = [min(.285, (top(EX - .84, -r) - .07 - (EZ - .52)) / math.cos(tilt)) for r in rs]; low = [-.21 if abs(r - MID) > .20 else -.34 for r in rs]
    a, b = [tuple(P.at(r, h)) for r, h in zip(rs, high)], [tuple(P.at(r, h)) for r, h in zip(rs, low)]
    v, f = grid([a, b]); m.add(v, orient(v, f, lambda c: np.array(P.n)), 'panel'); v, f = grid([b, [tuple(P.at(r, h, -.06)) for r, h in zip(rs, low)]]); m.add(v, orient(v, f, lambda c: np.array([0, 0, -1])), 'black')
    # each pilot: one wide sheet of glass with three pictures under a strip of figures, small displays and switches below it
    for r0 in (0, 2 * MID):
        A = Plane(tuple(P.at(r0, .072, 0)), P.r, P.h); q, strip = .188, .036; wide = 3 * q
        A.box(m, 0, 0, 0, wide + .030, q + strip + .030, .022, 'bezel', .006); A.box(m, 0, 0, .021, wide + .008, q + strip + .008, .004, 'black', .0015)
        for i, name in enumerate(('ScreenLeft', 'ScreenMain', 'ScreenRight')):
            A.face(m, (i - 1) * q, -strip / 2, .0254, q - .003, q - .003, None, name)
        A.face(m, 0, q / 2, .0254, wide - .003, strip - .003, None, 'ScreenTop')
        for sg, name in ((-1, 'ScreenUpLeft'), (1, 'ScreenUpRight')):
            P.box(m, r0 + sg * .070, -.122, 0, .118, .092, .014, 'bezel', .005); P.face(m, r0 + sg * .070, -.122, .0144, .100, .075, None, name)
            for i in range(4):
                toggle(P, m, r0 + sg * (.160 + i * .028), -.092, 1 if (i + sg) % 2 else -1, i == 3)
            for i in range(3):
                knob(P, m, r0 + sg * (.165 + i * .038), -.142, .010)
        for i in range(8):                                              # keys along the upper edge
            P.box(m, r0 + (i - 3.5) * .040, .208, 0, .030, .018, .007, 'button', .002)
        P.box(m, r0 - .40 if not r0 else r0 + .40, -.02, 0, .070, .200, .012, 'bezel', .004); P.face(m, r0 - .40 if not r0 else r0 + .40, .020, .0125, .062, .040, 'lamps')
        for i in range(2):
            for j in range(3):
                P.box(m, (r0 - .40 if not r0 else r0 + .40) + (i - .5) * .028, -.035 - j * .026, .012, .021, .018, .005, 'button', .002)
    # shared between them: weapons, data, landing gear, arming panel
    display(P, m, MID, .110, .172, .172, 'ScreenLow', .016, (5, 5)); P.box(m, MID, -.022, 0, .196, .056, .012, 'bezel', .004); P.face(m, MID, -.022, .0125, .108, .046, None, 'ScreenData')
    for s in (-1, 1):
        for j in range(2):
            P.box(m, MID + s * .074, -.012 - j * .022, .012, .026, .016, .005, 'button', .002)
    P.box(m, MID, -.140, 0, .190, .126, .010, 'bezel', .004); P.face(m, MID, -.140, .0105, .180, .116, 'arms'); B_ = Plane(tuple(P.at(MID, -.140, .0105)), P.r, P.h)
    for i in range(4):
        toggle(B_, m, -.0675 + i * .045, .0045, -1 if i in (1, 3) else 1, i == 3)
    gear_panel(P, m, MID, -.262, .060)
    # pedestal between the seats, with trim wheels, radio panels and a cup's worth of switches
    box(m, (3.52, -MID, EZ - .82), (1.36, .20, .52), 'console', .02); D = Plane((3.52, -MID, EZ - .558), (0, -1, 0), (-1, 0, 0))
    for h, w in ((.44, .16), (.24, .16), (.04, .16)):
        D.box(m, 0, h, 0, .172, w, .008, 'bezel', .004)
        for i in range(4):
            for j in range(3):
                D.box(m, (i - 1.5) * .036, h + (j - 1) * .040, .008, .028, .024, .005, 'button', .002) if h > .4 else (toggle(D, m, (i - 1.5) * .036, h + (j - 1) * .044, 1 if (i + j) % 3 else -1, j == 2 and i == 1) if h > .1 else (knob(D, m, (i - 1.5) * .038, h + (j - 1) * .046, .011)))
    for s in (-1, 1):
        lathe(m, (3.80, -MID + s * .055, EZ - .575), (0, 1, 0), [(-.012, .055), (.012, .055), (.012, 0)], 'rubber', 24); box(m, (4.05, -MID + s * .05, EZ - .55), (.16, .07, .03), 'black', .008)
    # switches overhead, between the pilots
    zt = top(3.36, -MID) - .085; O = Plane((3.36, -MID, zt), (0, 1, 0), (-1, 0, -.40))
    O.box(m, 0, 0, 0, .30, .30, .016, 'panel', .006); U = Plane(tuple(O.at(0, 0, .016)), O.r, O.h)
    for i in range(6):
        for j in range(4):
            toggle(U, m, (i - 2.5) * .044, (j - 1.5) * .064, 1 if (i * j) % 3 else -1, j == 3 and i % 2 == 0) if j != 1 else O.box(m, (i - 2.5) * .044, (j - 1.5) * .064, .016, .034, .030, .005, 'button', .002)
    # padded headliner under the skin, with the windows left open
    liner = importlib.import_module('parts').Wound(); liner.sheet([[(x, y, float(J.upper(x, y)[0]) - .080) for y in ls(0, min(1.56, x * .72), 24)] for x in ls(1.6, 4.72, 28)], 'top')
    for q in J.PANES:
        c = np.mean(q, axis=0); liner.cut([tuple(c + (np.array(p) - c) * 1.03) for p in q], 'xy')
    r = liner.rest()
    for s in (1, -1):
        v = [(p[0], s * p[1] - MID, p[2]) for p in r.v]; m.add(v, orient(v, r.f, lambda c: np.array([0, 0, -1])), 'liner')
    # black frames round the windows
    for q in J.PANES:
        c = np.mean(q, axis=0); pts = [tuple(c + (np.array(p) - c) * 1.035) for p in q]; pts = [tuple(np.array(a) + (np.array(b) - np.array(a)) * u / 6) for a, b in zip(pts, pts[1:] + pts[:1]) for u in range(6)]
        for s in (1, -1):
            loop = [(x, s * y - MID, float(J.upper(x, y)[0]) - .055) for x, y in pts]; tube(m, loop + [loop[0]], [.018] * (len(loop) + 1), 'black', 8)
    # seats, consoles, pedals and sticks for both, and the second crew member
    e = Mesh(); C.consoles(e); C.pedals(e); C.seat(e); e = shift(e); m.extend(e); aside = lambda p: (p[0], p[1] - 2 * MID, p[2]); other = e.moved(aside)
    other.uv = [(lambda x, y, z, u=u: u(x, y + 2 * MID, z)) if callable(u) else u for u in e.uv]; m.extend(other)
    figure = importlib.import_module('parts').crew((EX, 0, EZ), hud=False)[1]; V, look = np.array(figure.v), dict(Helmet='white', Visor='black', Suit='green', Vest='cushion', Rubber='rubber')
    for q, mat in zip(figure.f, figure.m):
        if V[list(q)].mean(0)[0] > EX - .62:
            m.add([aside(V[i]) for i in q], [tuple(range(len(q)))], look[mat])
    hands(t, k)                                                         # throttle on the left, stick on the right console
    for part in (t, k):
        m.extend(part.moved(aside))
    cover(m, EX - .93, EZ - .205); trackers(m, EX - .90, EZ - .205)


def v22(m, t, k):
    """Two seats side by side, laid out round the commander on the right, so the middle of the aircraft is at y = +.56. Four square displays, the shared block between them and the overhead panel follow a drawing of the real forward console."""
    F, MID = J.F, J.EYE[1]; floor = EZ - 1.08; wide = lambda x, z: float(F.half(x, z)) - .05; high = lambda x, y: float(F.top(x, y)) - .05; P0 = importlib.import_module('parts')
    # inner shell with its windows, from the skin's own cross-sections
    shell = P0.Wound(); rows = []
    for x in sorted({*ls(.95, 3.0, 34), 1.24, 1.90, 2.82}):
        q = np.array(F.row(x)); c = np.array([x, 0, min(-.2, q[0][2] - .1)]); d = q - c; n = np.linalg.norm(d, axis=1, keepdims=True); rows.append([tuple(p) for p in c + d * (1 - .045 / np.maximum(n, .1))])
    shell.sheet(rows, 'side'); out, above = (lambda c, n: n.y > .2), (lambda c, n: n.z > .12)
    WIN = [(rounded(q, 0, .05), 'xz') for q in (J.SIDE_W, J.QUARTER, J.CHIN_W)] + [(rounded(q, 0, .05), 'xy') for q in (J.SHIELD, J.ROOF_W)]
    PANES = []
    for q, plane in WIN:
        c = np.mean(q, axis=0); PANES.append(shell.cut([tuple(c + (np.array(p) - c) * 1.02) for p in q], plane, out if plane == 'xz' else above))
    r = shell.rest(); keep = [f for f in r.f if np.mean([r.v[i][2] for i in f]) > floor - .03 and not (r.v[f[0]][0] < 1.5 and np.mean([r.v[i][2] for i in f]) < -.95)]
    for s in (1, -1):
        v = [(p[0], s * p[1] - MID, p[2]) for p in r.v]; m.add(v, orient(v, keep, lambda c: np.array([1.9 - c[0], (-MID - c[1]) * 1.5, .1 - c[2]])), 'liner')
    q = [(.98, y - MID, z) for y, z in ((.80, -.86), (.80, -.42), (.55, -.26), (-.55, -.26), (-.80, -.42), (-.80, -.86))]; m.add(q, orient(q, [tuple(range(6))], lambda c: np.array([1, 0, 0])), 'black')
    for p in PANES:                                                     # dark frames along the edges of the openings
        for a, b in p.rim(False):
            for s in (1, -1):
                tube(m, [(p.v[i][0], s * p.v[i][1] - MID, p.v[i][2]) for i in (a, b)], [.016] * 2, 'black', 5)
    for s in (1, -1):                                                   # posts: beside the windscreen, between quarter and side window, and the sliding pane's bars and grip
        w_ = lambda x, z, d=0.: (x, s * (wide(x, z) - d) - MID, z)
        tube(m, [w_(1.932, z, .008) for z in ls(-.27, .50, 8)], [.020] * 8, 'rail', 8)
        tube(m, [w_(x, .115, -.02) for x in ls(1.97, 2.77, 6)], [.013] * 6, 'black', 8); tube(m, [w_(2.40, z, -.02) for z in ls(-.29, .115, 6)], [.013] * 6, 'black', 8)
        tube(m, [w_(2.36, z, .035) for z in ls(-.18, .0, 5)], [.010] * 5, 'steel', 8)
        for x in (1.932, 2.92):                                          # grab handles and lamps on the wall
            tube(m, [w_(x, z, .06 if -.03 < z < .37 else .01) for z in ls(-.11, .45, 9)], [.012] * 9, 'black', 8)
        box(m, (2.74, s * (wide(2.74, -.47) - .03) - MID, -.47), (.34, .07, .16), 'panel', .015); box(m, (2.30, s * (wide(2.3, -.47) - .03) - MID, -.49), (.30, .07, .12), 'black', .015)
        for x in ls(1.75, 2.9, 5):
            box(m, (x, s * (wide(x, -.55) - .01) - MID, -.58), (.035, .03, .24), 'rail', .006)
    L, R = 1.16 - MID, -1.16 - MID; q = [(.96, L, floor), (3.0, L, floor), (3.0, R, floor), (.96, R, floor)]; m.add(q, orient(q, [(0, 1, 2, 3)], lambda c: np.array([0, 0, 1])), 'floor')
    # sloped boards ahead of the pedals and a step over the nose wheel's bay, which stand proud of the floor and hide what is under it
    rows = [[(x, y * a - MID, z) for y in ls(-1, 1, 9)] for x, a, z in ((1.0, .72, -.62), (1.25, .80, -.68), (1.56, .86, floor - .01))]; v, f = grid(rows); m.add(v, orient(v, f, lambda c: np.array([.3, 0, 1])), 'black')
    x0, x1 = 1.0, J.NOSE[1] + .06; box(m, ((x0 + x1) / 2, -MID, floor + .01), (x1 - x0, .84, .24), 'floor', .02)
    ys = ls(-1.17, 1.17, 25); rows = [[(2.98, y - MID, min(high(2.98, abs(y)), 1.0) if abs(y) < 1.0 else .60) for y in ys], [(2.98, y - MID, floor) for y in ys]]; v, f = grid(rows); m.add(v, orient(v, f, lambda c: np.array([-1, 0, 0])), 'wall')
    box(m, (2.96, -MID, EZ - .30), (.05, .52, 1.40), 'black', .02)      # doorway to the cabin
    for s in (-1, 1):
        box(m, (2.95, s * .52 - MID, EZ - .20), (.05, .34, .60), 'panel', .02)
        for i in range(3):
            box(m, (2.92, s * .52 - MID, EZ - .40 + i * .18), (.03, .26, .13), 'black', .008)
    # glare shield: over the panel, under the windscreen
    X0, Z = EX - .76, EZ - .255; xs, ys = ls(1.02, X0, 11), ls(-1.02, 1.02, 41); hump = lambda y: .018 * math.exp(-(y / .30) ** 4) - .03 * abs(y / 1.02) ** 5
    side = lambda x, y: y * min(1, max(.1, (wide(x, min(Z, high(x, .5)) - .04) - .01) / 1.02))
    rows = [[(x, side(x, y) - MID, min(Z + hump(y) - .16 * ((X0 - x) / .55) ** 2, high(x, abs(side(x, y))) - .015)) for y in ys] for x in xs]
    v, f = grid(rows); m.add(v, orient(v, f, lambda c: np.array([0, 0, 1])), 'hood')
    lip = rows[-1]; under = [(x - .02, y, z - .032) for x, y, z in lip]; back = [(x - .10, y, z - .042) for x, y, z in lip]
    v, f = grid([lip, under]); m.add(v, orient(v, f, lambda c: np.array([1, 0, 0])), 'edge'); v, f = grid([under, back]); m.add(v, orient(v, f, lambda c: np.array([0, 0, -1])), 'black')
    # the panel, deeper in the middle
    tilt = math.radians(15); P = Plane((EX - .80, 0, EZ - .54), (0, -1, 0), (-math.sin(tilt), 0, math.cos(tilt))); wall = wide(EX - .80, 0) - .01
    rs = sorted({*ls(MID - wall, MID + wall, 30), MID - .245, MID - .240, MID + .240, MID + .245}); top_ = .255; low = [-.40 if abs(r - MID) < .2425 else -.005 for r in rs]
    a, b = [tuple(P.at(r, top_ - .035 * abs((r - MID) / wall) ** 5)) for r in rs], [tuple(P.at(r, h)) for r, h in zip(rs, low)]
    v, f = grid([a, b]); m.add(v, orient(v, f, lambda c: np.array(P.n)), 'panel'); v, f = grid([b, [tuple(P.at(r, h, -.06)) for r, h in zip(rs, low)]]); m.add(v, orient(v, f, lambda c: np.array([0, 0, -1])), 'black')
    for r0, sg in ((0, -1), (2 * MID, 1)):                              # each pilot: two square displays with keys all round
        for i, name in ((0, 'ScreenMain'), (1, 'ScreenLeft')):
            c = r0 + sg * (-.115 + .230 * i) * (1 if i else 1); display(P, m, c, .128, .176, .176, name, .018, (6, 6))
        for i in range(4):
            P.box(m, r0 + (i - 1.5) * .10, .243, 0, .050, .014, .006, 'button', .002)
        for q_ in (-1, 1):
            for j in range(2):
                P.tube(m, [(r0 + q_ * .225, .02 + j * .22, 0), (r0 + q_ * .225, .02 + j * .22, .004)], [.006, .005], 'steel', 8)
    # between them: flap lever, standby picture, threat warning, two small displays with a gauge between, keyboards and the landing gear lever
    P.box(m, MID - .185, .195, 0, .062, .098, .010, 'black', .004); P.box(m, MID - .185, .195, .008, .010, .076, .003, 'steel', .001); P.box(m, MID - .185, .215, .012, .030, .014, .022, 'white', .004)
    P.box(m, MID - .062, .195, 0, .150, .104, .014, 'bezel', .005); P.face(m, MID - .062, .197, .0144, .124, .088, None, 'ScreenUpRight')
    dial(P, m, MID + .062, .197, .038, RADAR); P.box(m, MID + .172, .195, 0, .096, .104, .010, 'bezel', .004); P.face(m, MID + .172, .195, .0105, .086, .080, 'lamps')
    for s, name in ((-1, 'ScreenUpLeft'), (1, 'ScreenLow')):
        P.box(m, MID + s * .150, .058, 0, .160, .140, .014, 'bezel', .005); P.face(m, MID + s * .150, .064, .0144, .136 if s < 0 else .118, .102 if s < 0 else .118, None, name)
        for i in range(5):
            P.box(m, MID + s * .150 + (i - 2) * .026, -.005, .014, .018, .008, .004, 'button', .001)
        P.box(m, MID + s * .150, -.110, 0, .164, .150, .012, 'black', .004)      # keyboard
        for i in range(6):
            for j in range(6):
                P.box(m, MID + s * .150 + (i - 2.5) * .0255, -.110 + (j - 2.5) * .0230, .012, .0195, .0170, .0055, 'button' if j or i < 4 else 'white', 0)
    dial(P, m, MID, .072, .044, HORIZON)
    for i in range(3):
        knob(P, m, MID + (i - 1) * .036, .000, .010)
    P.box(m, MID, -.110, 0, .112, .150, .010, 'bezel', .004); P.face(m, MID, -.066, .0125, .100, .045, None, 'ScreenData')
    for i in range(3):
        for j in range(2):
            toggle(P, m, MID + (i - 1) * .032, -.112 - j * .042, 1 if (i + j) % 2 else -1, i == 2 and j)
    gear_panel(P, m, MID - .175, -.285, .085); P.box(m, MID + .06, -.285, 0, .290, .170, .010, 'bezel', .004); P.face(m, MID + .06, -.285, .0105, .270, .160, 'arms'); B_ = Plane(tuple(P.at(MID + .06, -.285, .0105)), P.r, P.h)
    for i in range(4):
        toggle(B_, m, -.101 + i * .0675, .006, -1 if i in (1, 3) else 1, i == 3)
    # pedestal between the seats
    x0, x1 = EX - .70, EX + .50; box(m, ((x0 + x1) / 2, -MID, EZ - .84), (x1 - x0, .150, .52), 'console', .02); D = Plane(((x0 + x1) / 2, -MID, EZ - .578), (0, -1, 0), (-1, 0, 0))
    for n_, h in enumerate(ls(-.48, .48, 6)):
        D.box(m, 0, h, 0, .138, .176, .008, 'bezel', .004)
        for i in range(3):
            for j in range(4):
                a, b = (i - 1) * .040, h + (j - 1.5) * .038
                D.box(m, a, b, .008, .032, .026, .005, 'button', .002) if n_ in (1, 4) else toggle(D, m, a, b, 1 if (i + j) % 3 else -1, j == 3 and i == 1 and n_ == 2) if n_ in (2, 5) else knob(D, m, a, b, .011)
    # overhead panel between the roof windows, fire handles at its front
    zt = high(2.35, 0) - .075; box(m, (2.36, -MID, zt + .035), (.92, .33, .07), 'panel', .015); O = Plane((2.36, -MID, zt), (0, 1, 0), (1, 0, 0)); O = O if O.n.z < 0 else Plane((2.36, -MID, zt), (0, -1, 0), (1, 0, 0))
    for n_, h in enumerate(ls(-.36, .36, 5)):
        O.box(m, 0, h, 0, .300, .166, .008, 'bezel', .004); U = Plane(tuple(O.at(0, h, .008)), O.r, O.h)
        for i in range(7):
            for j in range(3):
                a, b = (i - 3) * .040, (j - 1) * .050
                (U.box(m, a, b, 0, .030, .034, .005, 'button', .002) if (i + n_) % 4 == 0 else knob(U, m, a, b, .010) if j == 2 and i % 3 == 1 else toggle(U, m, a, b, 1 if (i * j + n_) % 3 else -1, n_ == 0 and j == 1))
    for s in (-1, 0, 1):
        box(m, (1.885, s * .10 - MID, zt + .010), (.035, .060, .030), 'red' if s else 'black', .006)
    box(m, (1.73, -MID, high(1.72, 0) - .045), (.08, .11, .07), 'black', .02); lathe(m, (1.775, -MID, high(1.72, 0) - .05), (1, 0, 0), [(0, .036), (.012, .036), (.012, 0)], 'steel', 20); lathe(m, (1.788, -MID, high(1.72, 0) - .05), (1, 0, 0), [(0, .030), (.002, 0)], 'black', 20)      # compass on the windscreen's middle post
    # seats, consoles, pedals and centre sticks for both, and the second crew member
    e = Mesh(); C.consoles(e, False); C.pedals(e); C.seat(e); e = shift(e); middle_stick(e, t, k, (.385,)); m.extend(e); aside = lambda p: (p[0], p[1] - 2 * MID, p[2]); other = e.moved(aside)
    other.uv = [(lambda x, y, z, u=u: u(x, y + 2 * MID, z)) if callable(u) else u for u in e.uv]; m.extend(other)
    figure = P0.crew((EX, 0, EZ), hud=False)[1]; V, look = np.array(figure.v), dict(Helmet='white', Visor='black', Suit='green', Vest='cushion', Rubber='rubber')
    for q, mat in zip(figure.f, figure.m):
        if V[list(q)].mean(0)[0] > EX - .62:
            m.add([aside(V[i]) for i in q], [tuple(range(len(q)))], look[mat])
    for part in (t, k):
        m.extend(part.moved(aside))
    trackers(m, X0 - .10, Z + .004)


def make():
    bpy.ops.wm.read_factory_settings(use_empty=True); node('CockpitView', None, EYE)
    m, t, k = Mesh(), Mesh(), Mesh(); g = dict(f15=f15, f16=f16, su35=su57, su57=su57, f35b=f35b, yf23=yf23, j50=j50, fa18f=fa18f, av8b=av8b, typhoon=typhoon, rafale=rafale, gripen=gripen, comanche=comanche, b21=b21, v22=v22)[JET](m, t, k)
    m.uv = [((lambda *p: (0, 0)) if u is None else u) for u in m.uv]
    return [build('CockpitBody', m, 'CockpitView', 35), build('ThrottleGrip', t, 'Throttle', 40), build('StickGrip', k, 'Stick', 40)] + ([build('Hud', g, 'CockpitView')] if g else [])  # jets whose pilots see the sight's symbols in their helmets have none


if __name__ == '__main__':
    out = os.path.abspath(sys.argv[2])
    for i in range(12):                                                 # one patch of the control panel's picture for each key
        x, y = 130 + (i % 3) * 140, 130 + (i // 3) * 92; C.RECT['key%d' % i] = (x - 64, y - 24, x + 64, y + 24)
    paint(); objs = make()
    for o in objs:
        C.recolour(o)
    if '--fast' not in sys.argv or not os.path.exists('cockpit_ao.jpg'):
        C.bake([o for o in objs if o.name != 'Hud'])
    print('triangles', sum(len(p.vertices) - 2 for o in objs for p in o.data.polygons))
    C.dress(out); print('MB', os.path.getsize(out) / 1e6)
