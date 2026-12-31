"""Materials, ambient-occlusion bake, landing gear and canopy clips, distance models and GLB export.

Usage: python finish.py f15|f16|su35|su57|f35b|yf23|j50|fa18f|av8b|typhoon|rafale|rafalec|gripen|comanche|b21|v22 outdir [--ao]. Needs the .blend and rig from the build script and the sheets from paint.py in the working folder."""
import bpy, sys, math, json, os, struct
import numpy as np
from PIL import Image
from mathutils import Vector
from mathutils.bvhtree import BVHTree

NAME, out = sys.argv[1], sys.argv[2]
JET = 'rafale' if NAME == 'rafalec' else NAME                       # both Rafales share every setting here
os.makedirs(out, exist_ok=True)
RIG = json.load(open(f'rig_{NAME}.json'))
ROOT = {'f15': 'F15', 'f16': 'F16', 'su35': 'Su35', 'su57': 'Su57', 'f35b': 'F35B', 'yf23': 'YF23', 'j50': 'J50', 'fa18f': 'FA18F', 'av8b': 'AV8B', 'typhoon': 'Typhoon', 'rafale': 'Rafale', 'gripen': 'Gripen', 'comanche': 'Comanche', 'b21': 'B21', 'v22': 'Osprey'}[JET]
HELI = JET in ('comanche', 'v22')                                   # rotors, a gun turret, missiles on the doors, no moving canopy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
J = __import__(NAME)
A, CG = J.ATLAS, J.CG
LIP, YMAX = {'f15': (99, 0), 'f16': (99, 0), 'su35': (99, 0), 'su57': (8.0, 2.6), 'f35b': (4.20, 1.5), 'yf23': (99, 0), 'j50': (99, 0), 'fa18f': (99, 0), 'av8b': (99, 0), 'typhoon': (99, 0), 'rafale': (99, 0), 'gripen': (99, 0), 'comanche': (99, 0), 'b21': (99, 0), 'v22': (99, 0)}[JET]


def srgb(c):
    return [((v / 12.92) if v <= .04045 else ((v + .055) / 1.055) ** 2.4) for v in c]


# name: (sRGB colour, metallic, roughness, emissive sRGB + strength, alpha)
MAT = {
    'SkinEdge': ((.40, .43, .45), .2, .6), 'Skin2': ((.41, .44, .465), .3, .5), 'Duct': ((.62, .64, .65), .1, .55),
    'NozzleInner': ((.44, .41, .38), .85, .45), 'Hot': ((.27, .25, .235), .6, .55),
    'EngineGlow': ((.25, .12, .08), .2, .6, (1, .45, .15), 1.5),
    'Bay': ((.86, .87, .86), 0, .5), 'GearWhite': ((.85, .86, .86), .1, .4), 'Chrome': ((.85, .86, .88), 1, .12),
    'Metal': ((.62, .63, .64), .9, .38), 'MetalDark': ((.25, .26, .27), .85, .45), 'Tire': ((.075, .075, .08), 0, .85),
    'Rubber': ((.085, .085, .09), 0, .8), 'Cockpit': ((.36, .38, .40), .1, .6), 'CockpitDark': ((.13, .14, .15), .1, .65),
    'Seat': ((.27, .29, .25), 0, .9), 'Suit': ((.36, .40, .31), 0, .9), 'Vest': ((.23, .25, .20), 0, .85),
    'Helmet': ((.50, .52, .53), .05, .35), 'Visor': ((.05, .05, .06), .6, .06), 'Ejector': ((.90, .72, .10), 0, .5),
    'MissileBody': ((.80, .82, .83), .1, .45), 'MissileNose': ((.60, .62, .64), .1, .5),
    'LightAmber': ((.5, .35, .1), 0, .5, (1, .6, .15), 1.0), 'LandingLight': ((.9, .9, .9), .2, .1, (1, .97, .9), 1.5),
    'NavR': ((.6, .05, .05), 0, .2, (1, .05, .04), 3), 'NavG': ((.05, .5, .15), 0, .2, (.05, 1, .3), 3),
    'FormationLight': ((.62, .70, .42), 0, .5, (.62, .85, .35), .45),
    'Glass': ((.36, .30, .18), .25, .04, None, .34), 'HudGlass': ((.35, .55, .42), 0, .05, None, .16),
}
MAT.update({
    'NozzleOuter': ((.235, .225, .220), .85, .42), 'CockpitTeal': ((.20, .37, .38), .05, .6),
    **({'SkinEdge': ((.37, .395, .415), .2, .6), 'Skin2': ((.40, .425, .445), .2, .52), 'Glass': ((.30, .27, .20), .25, .04, None, .30)} if JET == 'f16' else
       {'SkinEdge': ((.42, .445, .46), .2, .6), 'Skin2': ((.45, .475, .495), .2, .52), 'NozzleOuter': ((.30, .285, .275), .9, .38), 'Glass': ((.30, .27, .20), .25, .04, None, .30)} if JET == 'f15' else
       {'SkinEdge': ((.47, .495, .515), .15, .6), 'Skin2': ((.50, .525, .545), .15, .52), 'NozzleOuter': ((.27, .26, .25), .85, .40), 'Glass': ((.30, .27, .20), .25, .04, None, .30)} if JET == 'fa18f' else
       {'SkinEdge': ((.205, .212, .222), .3, .55), 'Skin2': ((.225, .232, .243), .3, .5), 'Bay': ((.80, .81, .80), 0, .55), 'Duct': ((.15, .155, .16), .1, .6), 'DuctDark': ((.10, .105, .11), .1, .7), 'NozzleOuter': ((.27, .262, .255), .8, .42),
        'NozzleInner': ((.235, .225, .215), .6, .55), 'Glass': ((.34, .26, .12), .4, .04, None, .42)} if JET == 'yf23' else
       {'SkinEdge': ((.40, .42, .44), .25, .55), 'Skin2': ((.395, .418, .442), .25, .5), 'Bay': ((.82, .83, .82), 0, .55), 'DuctDark': ((.12, .125, .13), .1, .7), 'NozzleOuter': ((.215, .205, .195), .85, .40),
        'NozzleInner': ((.30, .28, .26), .75, .5), 'Glass': ((.050, .062, .072), .55, .04, None, .74), 'Cord': ((.42, .44, .44), 0, .6), 'Rim': ((.50, .53, .555), .25, .45)} if JET == 'j50' else
       {'SkinEdge': ((.40, .41, .42), .3, .55), 'Bay': ((.50, .52, .515), 0, .6), 'DuctDark': ((.20, .21, .22), .1, .6), 'Skin2': ((.372, .384, .395), .3, .5), 'Glass': ((.36, .29, .16), .35, .04, None, .40)} if JET == 'f35b' else
       {'SkinEdge': ((.50, .507, .505), .1, .6), 'Skin2': ((.26, .275, .30), .1, .52), 'Radome': ((.585, .592, .588), .05, .5), 'Duct': ((.10, .105, .11), .1, .7), 'NozzleOuter': ((.165, .175, .19), .85, .40), 'GearWhite': ((.80, .82, .82), .1, .4), 'Bay': ((.74, .77, .76), 0, .5),
        'Glass': ((.045, .075, .080), .5, .05, None, .80), 'MissileBody': ((.80, .81, .80), .1, .45), 'MissileNose': ((.86, .86, .84), .05, .5)} if JET == 'su57' else
       {'SkinEdge': ((.48, .505, .52), .15, .6), 'Skin2': ((.50, .525, .54), .15, .55), 'Duct': ((.60, .62, .625), .05, .55), 'DuctDark': ((.06, .06, .065), .1, .8), 'NozzleOuter': ((.20, .185, .175), .85, .48), 'NozzleInner': ((.15, .14, .13), .8, .55),
        'Bay': ((.82, .83, .82), 0, .55), 'FormationLight': ((.66, .69, .58), 0, .5, (.62, .72, .45), .18), 'Glass': ((.20, .23, .25), .3, .04, None, .30)} if JET == 'av8b' else
       {'SkinEdge': ((.375, .402, .425), .1, .6), 'Skin2': ((.415, .443, .466), .1, .52), 'Duct': ((.24, .25, .26), .05, .6), 'DuctDark': ((.07, .075, .08), .1, .8), 'NozzleOuter': ((.235, .225, .215), .85, .42), 'NozzleInner': ((.36, .335, .31), .8, .48), 'Glass': ((.30, .28, .22), .25, .04, None, .30), 'MissileBody': ((.66, .69, .71), .1, .45), 'MissileNose': ((.52, .55, .57), .1, .5)} if JET == 'rafale' else
       {'SkinEdge': ((.385, .408, .422), .1, .6), 'Skin2': ((.415, .440, .455), .1, .52), 'Duct': ((.60, .62, .625), .05, .5), 'DuctDark': ((.10, .105, .11), .1, .8), 'NozzleOuter': ((.225, .215, .205), .85, .42), 'NozzleInner': ((.36, .335, .31), .8, .48), 'Bay': ((.50, .525, .53), 0, .55), 'Glass': ((.26, .27, .26), .25, .04, None, .30), 'MissileBody': ((.62, .65, .66), .1, .45), 'MissileNose': ((.78, .79, .77), .05, .5)} if JET == 'gripen' else
       {'SkinEdge': ((.29, .30, .265), .1, .65), 'Skin2': ((.300, .310, .272), .15, .58), 'DuctDark': ((.045, .045, .045), .1, .85), 'Bay': ((.20, .060, .048), 0, .65), 'GearWhite': ((.235, .245, .225), .3, .5), 'Composite': ((.125, .13, .135), .2, .5), 'GoldGlass': ((.50, .33, .08), .85, .14), 'MissileBody': ((.17, .185, .155), .1, .5),
        'Suit': ((.30, .33, .24), 0, .9), 'Helmet': ((.27, .29, .24), .05, .45), 'NavR': ((.62, .07, .06), 0, .25, (1, .05, .04), 1.2), 'Glass': ((.17, .22, .235), .35, .04, None, .36)} if JET == 'comanche' else
       {'SkinEdge': ((.60, .605, .60), .05, .6), 'Skin2': ((.56, .565, .56), .05, .55), 'Bay': ((.80, .81, .79), 0, .55), 'DuctDark': ((.045, .046, .05), .1, .85), 'NozzleOuter': ((.20, .185, .17), .7, .5), 'NozzleInner': ((.12, .11, .10), .6, .6), 'Hot': ((.06, .055, .05), .4, .7),
        'EngineGlow': ((.25, .12, .08), .2, .6, (1, .42, .14), .7), 'Glass': ((.045, .055, .060), .5, .05, None, .72), 'MissileBody': ((.42, .45, .43), .1, .5), 'MissileNose': ((.36, .38, .37), .1, .5)} if JET == 'b21' else
       {'SkinEdge': ((.45, .475, .49), .1, .6), 'Skin2': ((.50, .525, .54), .1, .55), 'Bay': ((.52, .56, .53), 0, .6), 'BayDark': ((.74, .75, .73), 0, .55), 'DuctDark': ((.045, .046, .05), .1, .85), 'Hot': ((.10, .092, .085), .5, .65), 'Composite': ((.105, .108, .118), .15, .5), 'Stripe': ((.80, .80, .78), 0, .5),
        'Glass': ((.13, .165, .17), .35, .04, None, .42), 'FormationLight': ((.60, .66, .50), 0, .5, (.62, .80, .42), .2), 'NavR': ((.62, .07, .06), 0, .25, (1, .05, .04), 1.6)} if JET == 'v22' else
       {'SkinEdge': ((.50, .525, .535), .1, .6), 'Skin2': ((.545, .572, .584), .1, .52), 'Duct': ((.62, .635, .64), .05, .5), 'NozzleOuter': ((.235, .225, .215), .85, .42), 'NozzleInner': ((.36, .335, .31), .8, .48), 'Glass': ((.30, .28, .22), .25, .04, None, .30), 'MissileBody': ((.74, .76, .77), .1, .45)} if JET == 'typhoon' else
       {'SkinEdge': ((.36, .42, .47), .1, .6), 'Skin2': ((.50, .585, .645), .1, .52), 'SkinDark': ((.255, .302, .350), .1, .52), 'Duct': ((.38, .43, .465), .1, .55), 'GearWhite': ((.66, .72, .75), .1, .4), 'Bay': ((.50, .60, .62), 0, .5), 'DuctDark': ((.08, .085, .09), .1, .8), 'NozzleOuter': ((.30, .28, .265), .88, .40),
        'Glass': ((.24, .28, .30), .2, .04, None, .26), 'MissileBody': ((.74, .76, .76), .1, .45), 'MissileNose': ((.80, .81, .79), .05, .5)}),
})

def nodes(name):
    m = bpy.data.materials[name]
    m.use_nodes = True
    return m, m.node_tree, m.node_tree.nodes['Principled BSDF']


def tex(nt, path, non_color=False):
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = bpy.data.images.load(os.path.abspath(path), check_existing=True)
    if non_color:
        t.image.colorspace_settings.name = 'Non-Color'
    return t


bpy.ops.wm.open_mainfile(filepath=f'{NAME}.blend')
sc = bpy.context.scene
for n, p in MAT.items():
    if n not in bpy.data.materials:
        continue
    m, nt, b = nodes(n)
    b.inputs['Base Color'].default_value = srgb(p[0]) + [1]
    b.inputs['Metallic'].default_value, b.inputs['Roughness'].default_value = p[1], p[2]
    if len(p) > 3 and p[3]:
        b.inputs['Emission Color'].default_value = srgb(p[3]) + [1]
        b.inputs['Emission Strength'].default_value = p[4]
    if len(p) > 4 and p[3] is None:
        b.inputs['Alpha'].default_value = p[4]
        m.surface_render_method = 'BLENDED'
    m.use_backface_culling = n not in ('Glass', 'HudGlass')
missing = [m.name for m in bpy.data.materials if m.name not in MAT and m.name not in ('Skin', 'Decal', 'Screen', 'RotorBlur')]
print('unmapped materials:', missing)

# ---------------------------------------------------------------- ambient occlusion
AO = f'{NAME}_tex_ao.png'
if (not os.path.exists(AO) or '--ao' in sys.argv) and '--rig' not in sys.argv:
    skip = ('Gear_', 'Wheel_', 'Missiles', 'Store_', 'CanopyGlass', *(o.name for o in bpy.data.objects if o.name == 'Windscreen'), 'Decals', 'FormationLights', 'Pilot', *(['Fittings'] if JET in ('typhoon', 'rafale', 'gripen', 'v22') else []), *(['Rotor', 'Gun', 'Decals'] if JET == 'v22' else ['Rotor', 'Tail', 'Gun', 'Mast'] if HELI else []))          # the Eurofighter's sensor and the Rafale's probe sit on one side only, and both share their shading
    dup = []
    for o in [o for o in bpy.data.objects if o.type == 'MESH' and not o.name.startswith(skip)]:
        c = o.copy(); c.data = o.data.copy()
        sc.collection.objects.link(c)
        mw = o.matrix_world.copy(); c.parent = None; c.matrix_world = mw
        dup.append(c)
    orig = [o for o in bpy.data.objects if o.type == 'MESH' and o not in dup]
    for o in orig:
        o.hide_render = True
    bpy.ops.object.select_all(action='DESELECT')
    for c in dup:
        c.select_set(True)
    bpy.context.view_layer.objects.active = dup[0]
    bpy.ops.object.join()
    whole = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    si = [i for i, s in enumerate(whole.material_slots) if s.material.name == 'Skin'][0]
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='DESELECT'); bpy.ops.object.mode_set(mode='OBJECT')
    solid = BVHTree.FromPolygons([v.co for v in whole.data.vertices], [tuple(p.vertices) for p in whole.data.polygons])
    for p in whole.data.polygons:
        v = 1 - whole.data.uv_layers[0].data[p.loop_start].uv[1]                 # both halves of the top view, the left half of the rest
        p.select = p.material_index == si and (p.center.x > 0 or (A.right and A.rows['topR'] <= v * A.ATLAS < A.rows['bot'] and p.normal.z > 0))
        x, y, z = p.center.y + CG, abs(p.center.x), p.center.z               # where two surfaces share a spot on the sheet, bake the one in view
        if z < .1 and (False):
            p.select = False
        if JET == 'f35b' and (4.19 + (1.8 * (z - .15) if z > .15 else .78 * (.15 - z)) < x < 6.02 and y < 1.06 and -.62 < z < .45 or 6.0201 < x < 6.027):      # body beside the intake trunk, and the strip under the joint
            p.select = False
        if JET == 'su57' and (p.normal.x < -.3 if v * A.ATLAS >= A.rows['side'] else p.normal.z > .3 and v * A.ATLAS >= A.rows['bot']):
            # walls facing the middle use the shading of the outer ones, the top of the intake boxes that of their underside
            p.select = False
        if JET == 'av8b' and v * A.ATLAS >= A.rows['bot'] and x < 8.1 and z < -.7 and p.normal.x < -.2:      # inner sides of the gun pods
            p.select = False
        if JET in ('su57', 'su35', 'yf23', 'j50', 'f15', 'f16', 'fa18f', 'av8b', 'typhoon', 'rafale', 'gripen', 'comanche', 'b21', 'v22') and p.select and not (JET == 'j50' and x < 9 and z > .2):   # beside the J-50's canopy the skin only faces the spine across a hollow           # skin inside another part, such as the intakes or under the missile fairings
            hit = solid.ray_cast(p.center + p.normal * .002, p.normal, .6)
            p.select = hit[0] is None or hit[1].dot(p.normal) < 0 and (JET in ('su35', 'yf23', 'j50', 'f15', 'f16', 'fa18f', 'av8b', 'typhoon', 'rafale', 'gripen', 'comanche', 'b21', 'v22') or hit[3] > .12 and whole.material_slots[whole.data.polygons[hit[2]].material_index].name != 'Duct')
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.separate(type='SELECTED'); bpy.ops.object.mode_set(mode='OBJECT')
    tgt = [o for o in bpy.context.selected_objects if o != whole][0]
    tgt.data.materials.clear()
    m = bpy.data.materials.new('bake'); m.use_nodes = True
    tgt.data.materials.append(m)
    for p in tgt.data.polygons:
        p.material_index = 0
    img = bpy.data.images.new('ao', 2048, 2048)
    t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = img; m.node_tree.nodes.active = t
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.render.bake.margin = 10
    sc.world = bpy.data.worlds.new('w'); sc.world.light_settings.distance = 3.0
    bpy.ops.object.select_all(action='DESELECT'); tgt.select_set(True); bpy.context.view_layer.objects.active = tgt
    bpy.ops.object.bake(type='AO')
    img.filepath_raw = os.path.abspath(AO); img.file_format = 'PNG'; img.save()
    for o in (whole, tgt):
        bpy.data.objects.remove(o)
    for o in orig:
        o.hide_render = False
    bpy.data.materials.remove(m); bpy.data.images.remove(img)

ao = np.asarray(Image.open(AO).convert('L'), np.float32) / 255
if JET == 'av8b':                                    # even out the grain in deep corners, where some texels come out black
    near = lambda a: sum(np.roll(a.astype(np.float32), (i, j), (0, 1)) for i in range(-2, 3) for j in range(-2, 3)) / 25
    share = near(ao >= .02); ao = np.where(share > .16, near(np.where(ao < .02, 0, ao)) / np.maximum(share, .16), ao)
ao = np.where(ao < .02, 1, ao)                      # texels no face uses
ao = np.clip(ao * 1.05, 0, 1)


def write_textures(size, tag):
    q = lambda n, s=size: Image.open(f'{NAME}_tex_{n}.png').resize((s, s), Image.LANCZOS)
    a = np.asarray(Image.fromarray((ao * 255).astype(np.uint8)).resize((size, size), Image.BICUBIC), np.float32) / 255
    b = np.asarray(q('base'), np.float32) * (.55 + .45 * a)[..., None]
    Image.fromarray(b.clip(0, 255).astype(np.uint8)).save(f'{NAME}_base{tag}.jpg', quality=92, subsampling=0)
    k = size // 2 if size > 1024 else size       # roughness needs less detail than colour
    a2 = Image.fromarray((ao * 255).astype(np.uint8)).resize((k, k), Image.BICUBIC)
    Image.merge('RGB', (a2, q('rough', k), q('metal', k))).save(f'{NAME}_orm{tag}.jpg', quality=90, subsampling=0)
    q('normal').save(f'{NAME}_normal{tag}.jpg', quality=93, subsampling=0)


def skin_material(tag):
    m, nt, b = nodes('Skin')
    for n in [n for n in nt.nodes if n.type not in ('BSDF_PRINCIPLED', 'OUTPUT_MATERIAL')]:
        nt.nodes.remove(n)
    nt.links.new(tex(nt, f'{NAME}_base{tag}.jpg').outputs[0], b.inputs['Base Color'])
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(tex(nt, f'{NAME}_orm{tag}.jpg', True).outputs[0], sep.inputs[0])
    nt.links.new(sep.outputs[1], b.inputs['Roughness']); nt.links.new(sep.outputs[2], b.inputs['Metallic'])
    nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs[0].default_value = .8
    nt.links.new(tex(nt, f'{NAME}_normal{tag}.jpg', True).outputs[0], nm.inputs[1]); nt.links.new(nm.outputs[0], b.inputs['Normal'])
    m.use_backface_culling = True


if '--rig' not in sys.argv:
    write_textures(2048, '_2k')
    write_textures(1024, '_1k')
skin_material('_2k')
m, nt, b = nodes('Decal')
t = tex(nt, f'{NAME}_tex_decal.png')
nt.links.new(t.outputs[0], b.inputs['Base Color']); nt.links.new(t.outputs[1], b.inputs['Alpha'])
b.inputs['Roughness'].default_value = .55
m.surface_render_method = 'BLENDED'
if HELI:                                                             # blur of the turning blades, fading in from the hub
    m, nt, b = nodes('RotorBlur'); r_ = np.linspace(0, 1, 256); ring_ = np.zeros((4, 256, 4), np.uint8); ring_[..., :3] = 26; ring_[..., 3] = (np.clip(r_ / .08, 0, 1) * (46 - 20 * r_) * np.where(r_ > .985, .3, 1)).astype(np.uint8)
    Image.fromarray(ring_).save(f'{NAME}_tex_blur.png'); t = tex(nt, f'{NAME}_tex_blur.png'); nt.links.new(t.outputs[0], b.inputs['Base Color']); nt.links.new(t.outputs[1], b.inputs['Alpha']); b.inputs['Roughness'].default_value = .9; m.surface_render_method = 'BLENDED'; m.use_backface_culling = False
m, nt, b = nodes('Screen')
t = tex(nt, f'{NAME}_tex_screen.png')
b.inputs['Base Color'].default_value = (.01, .01, .01, 1); b.inputs['Roughness'].default_value = .15
nt.links.new(t.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1.2

# ---------------------------------------------------------------- animation clips
sc.render.fps = 24
bpy.context.preferences.edit.keyframe_new_interpolation_type = 'BEZIER'


def key(name, clip, rot):
    """rot: [(second, degrees about local X)]"""
    o = bpy.data.objects[name]
    for t, a in rot:
        o.rotation_euler.x = math.radians(a); o.keyframe_insert('rotation_euler', frame=t * 24)
    stash(o, name, clip)
    o.rotation_euler.x = math.radians(rot[0][1])


def track(name, clip, t0, t1, samples):
    """Evenly spaced samples between two times: angles about local X, or quaternions."""
    o = bpy.data.objects[name]
    quat = isinstance(samples[0], list)
    path = 'rotation_quaternion' if quat else 'rotation_euler'
    if quat:
        o.rotation_mode = 'QUATERNION'
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'

    def pose(v):
        if quat:
            o.rotation_quaternion = v
        else:
            o.rotation_euler.x = math.radians(v)
    for k, v in enumerate(samples):
        pose(v)
        o.keyframe_insert(path, frame=(t0 + (t1 - t0) * k / (len(samples) - 1)) * 24)
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'BEZIER'
    stash(o, name, clip)
    pose(samples[0])


def stash(o, name, clip):
    act = o.animation_data.action
    act.name = f'{clip}_{name}'
    tr = o.animation_data.nla_tracks.new(); tr.name = clip
    st = tr.strips.new(clip, int(act.frame_range[0]), act); st.name = clip
    o.animation_data.action = None


if '--static' not in sys.argv:
    for n, q in RIG.items():
        if n.startswith(('GearDoor', 'IntakeDoor')):                      # the B-21's extra intakes stand open on the ground
            key(n, 'Gear', [(0, 0), (1.0, q['swings_to']), (3.05, q['swings_to']), (3.6, q['open_deg'])] if 'swings_to' in q else [(0, 0), (1.0, q['open_deg'])] + ([(t := 2.8 if q['recloses'] is True else q['recloses'], q['open_deg']), (t + .7, 0)] if q.get('recloses') else []))
        elif n.startswith('WeaponDoor'):
            key(n, 'WeaponBay', [(0, 0), (.8, q['open_deg'])])
        elif n.startswith('HookDoor'):                                  # the fairing opens before the hook drops through
            key(n, 'Hook', [(0, 0), (.5, q['open_deg'])])
        elif n == 'TailHook':
            key(n, 'Hook', [(0, 0), (.4, 0), (1.5, q['open_deg'])])
        elif 'shift' in q:                                              # the lower part of the Gripen's nose leg draws in while the leg folds
            o = bpy.data.objects[n]; T = RIG[q.get('leg', 'Gear_Nose')]['track']; end = 3.2 if 'leg' not in q else 3.6; bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
            for k, a in enumerate(T):
                o.location = Vector(q['shift']) * min(1, a / T[0] * q.get('early', 1)); o.keyframe_insert('location', frame=(1.0 + (end - 1.0) * k / (len(T) - 1)) * 24)
            bpy.context.preferences.edit.keyframe_new_interpolation_type = 'BEZIER'; stash(o, n, 'Gear'); o.location = Vector(q['shift'])
        elif 'track' in q:                                              # legs and braces move once the doors are open
            track(n, 'Gear', 1.0, 3.2 if 'Nose' in n else 3.6, q['track'])
        elif n.startswith(('FanDoor', 'AuxDoor', 'SwivelDoor', 'RollDoor')):
            key(n, 'VTOL', [(0, 0), (1.4, q['open_deg'])])
        elif n.startswith('Nacelle'):                                   # the Osprey's rotors swing up
            key(n, 'VTOL', [(0, 0), (4.0, q['open_deg'])])
        elif JET == 'v22' and n.startswith('Flap'):                     # out of the way of the air that the rotors blow down
            key(n, 'VTOL', [(0, 0), (1.0, 0), (4.0, 65)])
        elif n.startswith('JetNozzle'):                                 # all four together
            key(n, 'VTOL', [(0, 0), (2.4, q['open_deg'])])
    if JET == 'f35b':                                                   # the three bearings turn together, so the nozzle swings straight down
        T = json.load(open('f35b_swivel.json'))
        for k, n in enumerate(('Swivel_A', 'Swivel_B', 'Swivel_C')):
            track(n, 'VTOL', .8, 3.6, [r[k] for r in T])
    if HELI:
        pass                                                            # the crew's doors stay shut
    elif 'CanopyFrame' not in RIG:
        pass                                                            # the B-21's windows are part of the hull
    elif 'slide_back' in RIG['CanopyFrame']:                               # the Harrier's canopy slides back and up on rails
        o, q = bpy.data.objects['CanopyFrame'], RIG['CanopyFrame']; up = o.parent.matrix_local.to_3x3().inverted() @ Vector((0, q['slide_back'], q['slide_up']))
        for t, k in ((0, 0), (3.5, 1)):
            o.location = up * k; o.keyframe_insert('location', frame=t * 24)
        stash(o, 'CanopyFrame', 'Canopy'); o.location = (0, 0, 0)
    else:
        key('CanopyFrame', 'Canopy', [(0, 0), (3.5, RIG['CanopyFrame']['open_deg'])])

bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, f'{NAME}.blend'), compress=True)
if '--rig' in sys.argv:                                              # stop here to check the moving parts quickly
    sys.exit()


def add_occlusion(path):
    """The exporter drops the AO channel; point occlusionTexture at the packed ORM image."""
    d = open(path, 'rb').read()
    n = struct.unpack('<I', d[12:16])[0]
    j = json.loads(d[20:20 + n])
    for m in j['materials']:
        t = m.get('pbrMetallicRoughness', {}).get('metallicRoughnessTexture')
        if t:
            m['occlusionTexture'] = dict(index=t['index'])
    j['asset']['copyright'] = 'LevelFlight project'
    b = json.dumps(j, separators=(',', ':')).encode()
    b += b' ' * (-len(b) % 4)
    rest = d[20 + n:]
    open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 20 + len(b) + len(rest)) + struct.pack('<I4s', len(b), b'JSON') + b + rest)


PALETTE = [n for n, p in MAT.items() if len(p) == 3]        # opaque, unlit-colour-only parts
Image.fromarray(np.array([[tuple(int(c * 255 + .5) for c in MAT[n][0]) for n in PALETTE + [PALETTE[0]] * (32 - len(PALETTE))]], np.uint8)).resize((256, 8), Image.NEAREST).save(f'{NAME}_parts_base.png')
Image.fromarray(np.array([[(255, int(MAT[n][2] * 255), int(MAT[n][1] * 255)) for n in PALETTE + [PALETTE[0]] * (32 - len(PALETTE))]], np.uint8)).resize((256, 8), Image.NEAREST).save(f'{NAME}_parts_orm.png')


def palettize():
    """Fold every plain-coloured material into one swatch-textured material, to cut draw calls."""
    m = bpy.data.materials.new('Parts')
    m, nt, b = nodes('Parts')
    nt.links.new(tex(nt, f'{NAME}_parts_base.png').outputs[0], b.inputs['Base Color'])
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(tex(nt, f'{NAME}_parts_orm.png', True).outputs[0], sep.inputs[0])
    nt.links.new(sep.outputs[1], b.inputs['Roughness']); nt.links.new(sep.outputs[2], b.inputs['Metallic'])
    m.use_backface_culling = True
    for o in [o for o in bpy.data.objects if o.type == 'MESH']:
        me = o.data
        old = [s.name for s in me.materials]
        new = []
        for n in old:
            t = 'Parts' if n in PALETTE else n
            if t not in new:
                new.append(t)
        uv = me.uv_layers[0].data
        for p in me.polygons:
            n = old[p.material_index]
            if n in PALETTE:
                for l in p.loop_indices:
                    uv[l].uv = ((PALETTE.index(n) + .5) / 32, .5)
            p.material_index = new.index('Parts' if n in PALETTE else n)
        for k, n in enumerate(new):
            me.materials[k] = bpy.data.materials[n]
        while len(me.materials) > len(new):
            me.materials.pop()


def export(path, anim=True):
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_animations=anim, export_animation_mode='NLA_TRACKS',
                              export_extras=True, export_yup=True, export_apply=False, export_image_format='WEBP', export_image_quality=88,
                              export_force_sampling=False, export_optimize_animation_size=False)
    add_occlusion(path)


palettize()
export(os.path.join(out, f'{NAME}.glb'))

# ---------------------------------------------------------------- distance models
bpy.ops.wm.open_mainfile(filepath=os.path.join(out, f'{NAME}.blend'))      # back to the full material set


def tris():
    return sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == 'MESH' for p in o.data.polygons)


def drop(prefixes):
    for o in [o for o in bpy.data.objects if o.name.startswith(prefixes)]:
        bpy.data.objects.remove(o)


def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = bpy.data.objects[name]
    bpy.ops.object.join()


def decimate(o, ratio):
    md = o.modifiers.new('d', 'DECIMATE'); md.ratio = ratio
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier='d')
    o.data.validate()                                                  # reducing can leave two faces on the same corners
    # normals authored for the full mesh no longer fit the reduced one
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
    if o.data.has_custom_normals:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    o.data.shade_smooth(); o.data.set_sharp_from_angle(angle=math.radians(28))


def purge_faces(o, mats, keep=lambda p: False):
    import bmesh
    bm = bmesh.new(); bm.from_mesh(o.data)
    bad = {i for i, s in enumerate(o.material_slots) if s.material and s.material.name in mats}
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in bad and not keep(f.calc_center_median())], context='FACES')
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-4)
    bm.to_mesh(o.data); bm.free()


for o in bpy.data.objects:
    if o.animation_data:
        o.animation_data_clear()
skin_material('_1k')
BOMBER = JET == 'b21'                                                 # phones never load its full model, so the bay opens in the middle one too
drop(('Gear_', 'Wheel_', 'Store_', 'TailHook', 'Cockpit', *(('TailDisc_',) if HELI else ()), 'Fittings', 'StabShaft', 'FormationLights'))
bpy.context.view_layer.update()
g = bpy.data.objects['CanopyGlass']
mw = g.matrix_world.copy(); g.parent = bpy.data.objects['Airframe']; g.matrix_world = mw
bpy.context.view_layer.update()
join([o for o in bpy.data.objects if o.name.startswith(('Hull', 'GearDoor', 'IntakeDoor', *(() if BOMBER else ('WeaponDoor',)), 'HookDoor', 'Wing_', 'Fin', 'Ventral_', 'Sleeves', 'GunPod', 'CanopyFrame', 'WindscreenFrame', *(('Tailplane', 'Mast', 'FanMount') if HELI else ()), *(() if JET in ('f15', 'fa18f', 'typhoon', 'rafale', 'gripen', 'b21') else ('Missiles',)))) and o.type == 'MESH' and o.name != 'CanopyGlass'], 'Hull')
drop(('GearDoor', 'IntakeDoor', *(() if BOMBER else ('WeaponDoor',)), 'HookDoor'))
drop(('canopy', 'gear', 'PilotEye'))
if 'Windscreen' in bpy.data.objects:                                   # a fixed windscreen becomes part of the canopy glass from afar
    join([bpy.data.objects['Windscreen'], bpy.data.objects['CanopyGlass']], 'CanopyGlass')
gm = bpy.data.materials['Glass']; gm.surface_render_method = 'DITHERED'
gb = gm.node_tree.nodes['Principled BSDF']; gb.inputs['Alpha'].default_value = 1; gb.inputs['Base Color'].default_value = srgb((.16, .14, .10)) + [1]
drop(('Pilot',))
for o in [o for o in bpy.data.objects if o.type == 'MESH']:
    if not (HELI and o.name.startswith(('Gun', 'Rotor', 'Tail', 'Nacelle'))):
        purge_faces(o, ('Bay', 'MetalDark', 'Chrome', 'Metal', 'CockpitDark', 'CockpitTeal', 'NavR', 'NavG'), (J.in_bomb_bay if o.name == 'Hull' else lambda p: o.name.startswith(('Missiles', 'WeaponDoor'))) if BOMBER else lambda p: False)
    decimate(o, .15 if BOMBER and o.name == 'Missiles' else .30 if o.name == 'Hull' else (.12 if o.name.startswith(('Engine', 'Nozzle')) else .35 if o.name.startswith(('JetNozzle', 'Fan')) else (.5 if o.name not in ('Decals',) else .3)))
print('LOD1 triangles', tris())
bpy.ops.wm.save_as_mainfile(filepath=f'{NAME}_lod1.blend')
palettize()
export(os.path.join(out, f'{NAME}_lod1.glb'), False)
bpy.ops.wm.open_mainfile(filepath=f'{NAME}_lod1.blend')

drop(('Decals', *(('Missiles',) if JET in ('f15', 'fa18f', 'typhoon', 'rafale', 'gripen', 'b21') else ())))
if BOMBER:
    for o in [o for o in bpy.data.objects if o.type == 'MESH' and o.name.startswith(('Hull', 'WeaponDoor'))]:
        purge_faces(o, ('Bay',))
SPIN = ('Rotor', 'Gun', 'Nacelle') if JET == 'v22' else ('Rotor', 'Tail', 'Gun') if HELI else ()      # what turns stays apart
join([o for o in bpy.data.objects if o.type == 'MESH' and o.name != 'CanopyGlass' and not o.name.startswith(SPIN or '-')], 'Hull')
h = bpy.data.objects['Hull']
drop(tuple(o.name for o in bpy.data.objects if o.type == 'EMPTY' and o.name not in (ROOT, 'Airframe') and not o.name.startswith(SPIN + ('Muzzle',) if HELI else '-')))
if HELI:
    for o in [o for o in bpy.data.objects if o.type == 'MESH' and o.name.startswith(SPIN) and 'Disc' not in o.name]:
        k = {'RotorBlades': 420, 'RotorHub': 160, 'TailBlades': 160, 'Nacelle': 300}.get(o.name.split('_')[0], 70) / sum(len(p.vertices) - 2 for p in o.data.polygons)
        if k < 1:
            decimate(o, k)
decimate(h, 2600 / sum(len(p.vertices) - 2 for p in h.data.polygons))
decimate(bpy.data.objects['CanopyGlass'], .3)
print('LOD2 triangles', tris())
palettize()
export(os.path.join(out, f'{NAME}_lod2.glb'), False)
