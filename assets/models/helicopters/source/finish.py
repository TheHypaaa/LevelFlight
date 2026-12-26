"""Materials, shading of corners into vertex colours, distance models and GLB export.

Usage: python finish.py apache|alligator|thunder outdir. Needs <name>.blend from the build script and the sheets from paint.py in the working folder."""
import json
import math
import os
import struct
import sys
import bpy
import bmesh
import numpy as np
from PIL import Image

NAME, out = sys.argv[1], os.path.abspath(sys.argv[2])
os.makedirs(out, exist_ok=True)
APACHE = NAME == 'apache'
ROOT = NAME.capitalize()
srgb = lambda c: [((v / 12.92) if v <= .04045 else ((v + .055) / 1.055) ** 2.4) for v in c]

# name: (sRGB colour, metallic, roughness, emissive sRGB + strength, alpha)
MAT = {
    'Trim': ((.245, .255, .20) if APACHE else (.195, .215, .20), .1, .66), 'Olive': ((.30, .31, .235) if APACHE else (.40, .44, .43), .1, .6),
    'Radome': ((.20, .21, .17) if APACHE else (.42, .44, .43), 0, .55), 'SeekerGlass': ((.28, .24, .20), .5, .12),
    'Metal': ((.55, .56, .56), .85, .42), 'MetalDark': ((.16, .165, .165), .7, .48), 'Chrome': ((.80, .81, .82), 1, .15), 'Hot': ((.075, .07, .065), .3, .8), 'Black': ((.025, .025, .025), 0, .9),
    'Tire': ((.07, .07, .072), 0, .88), 'Rubber': ((.075, .075, .08), 0, .85), 'CockpitDark': ((.11, .115, .115) if APACHE else (.17, .27, .28), .1, .7), 'Seat': ((.25, .26, .21), 0, .9),
    'Suit': ((.36, .37, .28), 0, .9), 'Vest': ((.22, .23, .17), 0, .9), 'Helmet': ((.33, .34, .27) if APACHE else (.72, .73, .71), .05, .45), 'Ejector': ((.80, .62, .10), 0, .55),
    'Visor': ((.03, .03, .035), .6, .06), 'Lens': ((.05, .06, .10), .9, .05),
    'Screen': ((.03, .10, .05), 0, .3, (.15, .75, .30), .7), 'NavR': ((.6, .05, .05), 0, .2, (1, .05, .04), 3), 'NavG': ((.05, .5, .15), 0, .2, (.05, 1, .3), 3),
    'Glass': ((.12, .145, .135), .35, .04, None, .42),
}
if NAME == 'thunder':
    MAT = {k: MAT[k] for k in ('Metal', 'MetalDark', 'Chrome', 'Black', 'Tire', 'Lens', 'NavR', 'NavG')} | {
        'Trim': ((.115, .113, .11), .2, .55), 'Nose': ((.055, .055, .058), .15, .34), 'Radome': ((.62, .60, .55), 0, .5), 'SeekerGlass': ((.16, .24, .22), .75, .10),
        'LightW': ((.9, .92, .95), 0, .2, (.92, .97, 1), 6), 'LightR': ((.5, .03, .03), 0, .2, (1, .05, .04), 3)}


def nodes(name):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    return m, m.node_tree, m.node_tree.nodes['Principled BSDF']


def tex(nt, path, data=False):
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = bpy.data.images.load(os.path.abspath(path), check_existing=True)
    if data:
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
        b.inputs['Emission Color'].default_value = srgb(p[3]) + [1]; b.inputs['Emission Strength'].default_value = p[4]
    if len(p) > 4 and p[3] is None:
        b.inputs['Alpha'].default_value = p[4]; m.surface_render_method = 'BLENDED'
    m.use_backface_culling = n != 'Glass'
print('unmapped materials:', [m.name for m in bpy.data.materials if m.name not in MAT and m.name not in ('Skin', 'Decal', 'RotorBlur')])


def sheets(size, tag):
    for k, s in (('base', size), ('orm', size // 2 if size > 1024 else size), ('normal', size)):
        Image.open(f'{NAME}_{k}.png').resize((s, s), Image.LANCZOS).save(f'{NAME}_{k}{tag}.jpg', quality=92, subsampling=0)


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


sheets(2048, '_2k'); sheets(1024, '_1k')
skin_material('_2k')
for name, path, rough in (('Decal', f'{NAME}_decal.png', .65), ('RotorBlur', 'thunder_blur.png' if NAME == 'thunder' else 'rotor_blur.png', .8)):
    m, nt, b = nodes(name)
    t = tex(nt, path)
    nt.links.new(t.outputs[0], b.inputs['Base Color']); nt.links.new(t.outputs[1], b.inputs['Alpha'])
    b.inputs['Roughness'].default_value = rough
    m.surface_render_method = 'BLENDED'; m.use_backface_culling = name == 'Decal'

# ---------------------------------------------------------------- ambient occlusion, kept in the vertices
still = [o for o in bpy.data.objects if o.type == 'MESH' and not o.name.endswith(('Blades', 'Disc')) and o.name not in ('Decals', 'CanopyGlass')]
for o in bpy.data.objects:
    if o.type == 'MESH':
        o.hide_render = o not in still
sc.render.engine = 'CYCLES'; sc.cycles.samples = 48
sc.world = bpy.data.worlds.new('w'); sc.world.light_settings.distance = 1.6
for o in still:
    a = o.data.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER'); o.data.color_attributes.active_color = a
bpy.ops.object.select_all(action='DESELECT')
for o in still:
    o.select_set(True)
bpy.context.view_layer.objects.active = still[0]
bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
for o in still:                                                       # one value per vertex, and never quite black
    me = o.data; n = len(me.loops); c = np.empty(n * 4, np.float32); me.color_attributes['Col'].data.foreach_get('color', c); c = c.reshape(-1, 4)[:, 0]
    vi = np.empty(n, np.int32); me.loops.foreach_get('vertex_index', vi)
    v = np.bincount(vi, c, len(me.vertices)) / np.maximum(np.bincount(vi, minlength=len(me.vertices)), 1)
    k = (.34 + .66 * np.clip(v * 1.08, 0, 1))[vi]
    me.color_attributes['Col'].data.foreach_set('color', np.c_[k, k, k, np.ones(n)].astype(np.float32).ravel())
for o in bpy.data.objects:
    o.hide_render = False
    if o.type == 'MESH' and o not in still:                          # white, so that joined parts agree
        o.data.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER').data.foreach_set('color', np.ones(len(o.data.loops) * 4, np.float32))

PALETTE = [n for n, p in MAT.items() if len(p) == 3]
fill = PALETTE + [PALETTE[0]] * (32 - len(PALETTE))
Image.fromarray(np.array([[tuple(int(c * 255 + .5) for c in MAT[n][0]) for n in fill]], np.uint8)).resize((256, 8), Image.NEAREST).save(f'{NAME}_parts.png')
Image.fromarray(np.array([[(255, int(MAT[n][2] * 255), int(MAT[n][1] * 255)) for n in fill]], np.uint8)).resize((256, 8), Image.NEAREST).save(f'{NAME}_parts_orm.png')
m, nt, b = nodes('Parts')                                             # every plain colour in one material, to cut draw calls
nt.links.new(tex(nt, f'{NAME}_parts.png').outputs[0], b.inputs['Base Color'])
sep = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(tex(nt, f'{NAME}_parts_orm.png', True).outputs[0], sep.inputs[0])
nt.links.new(sep.outputs[1], b.inputs['Roughness']); nt.links.new(sep.outputs[2], b.inputs['Metallic'])
m.use_backface_culling = True
for o in [o for o in bpy.data.objects if o.type == 'MESH']:
    me = o.data; old = [s.name for s in me.materials]; new = []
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


def join(names, name):
    objs = [o for o in bpy.data.objects if o.type == 'MESH' and o.name in names]
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = bpy.data.objects[name]
    bpy.ops.object.join()


def tris():
    return sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == 'MESH' for p in o.data.polygons)


FIXED = ['Hull', 'Inside', 'Fittings', 'Nose', 'CanopyFrame', 'Cockpit', 'Weapons', 'Mast']
ROTORS = [('RotorHub', 'RotorBlades'), ('TailHub', 'TailBlades'), ('UpperHub', 'UpperBlades'), ('LowerHub', 'LowerBlades'), ('LeftHub', 'LeftBlades'), ('RightHub', 'RightBlades')]
join(FIXED, 'Hull')
for h, b_ in ROTORS:
    if h in bpy.data.objects:
        join([h, b_], h)
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, f'{NAME}.blend'), compress=True)


def export(path):
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_animations=False, export_yup=True, export_apply=False, export_image_format='WEBP', export_image_quality=86, export_vertex_color='ACTIVE')
    d = open(path, 'rb').read()                                       # name the owner
    n = struct.unpack('<I', d[12:16])[0]; j = json.loads(d[20:20 + n]); j['asset']['copyright'] = 'LevelFlight project'
    b = json.dumps(j, separators=(',', ':')).encode(); b += b' ' * (-len(b) % 4); rest = d[20 + n:]
    open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 20 + len(b) + len(rest)) + struct.pack('<I4s', len(b), b'JSON') + b + rest)
    print(os.path.basename(path), tris(), 'triangles', round(os.path.getsize(path) / 1e6, 2), 'MB', [a['name'] for a in j['meshes']])


export(os.path.join(out, f'{NAME}.glb'))


def decimate(o, target):
    have = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if have <= target:
        return
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-4); bm.to_mesh(o.data); bm.free()
    md = o.modifiers.new('d', 'DECIMATE'); md.ratio = target / have
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier='d')
    o.data.shade_smooth(); o.data.set_sharp_from_angle(angle=math.radians(35))


skin_material('_1k')
if 'Glass' in MAT:
    g = bpy.data.materials['Glass']; g.surface_render_method = 'DITHERED'                       # seen from afar the windows are dark and closed
    gb = g.node_tree.nodes['Principled BSDF']; gb.inputs['Alpha'].default_value = 1; gb.inputs['Base Color'].default_value = srgb((.05, .06, .06)) + [1]
for tag, hull, rotor, rest, gun in (('_lod1', 11000, 1500, 600, 500), ('_lod2', 2100, 260, 90, 70)):
    if tag == '_lod2':
        for n in ('Decals',):
            bpy.data.objects.remove(bpy.data.objects[n])
    for o in [o for o in bpy.data.objects if o.type == 'MESH']:
        decimate(o, hull if o.name == 'Hull' else rotor if o.name.endswith('Hub') or o.name.startswith(('Pod_', 'Rack')) else gun if o.name.startswith('Gun') else rest if not o.name.endswith('Disc') else 60)
    export(os.path.join(out, f'{NAME}{tag}.glb'))
