"""Materials, ambient-occlusion bake, animation clips and GLB export. Usage: python finish.py f22.blend outdir"""
import bpy, sys, math, json, os
from mathutils.bvhtree import BVHTree
import numpy as np
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
RIG = json.load(open('rig.json'))
Image.MAX_IMAGE_PIXELS = None


def srgb(c):
    return [((v / 12.92) if v <= .04045 else ((v + .055) / 1.055) ** 2.4) for v in c]


# name: (sRGB colour, metallic, roughness, emissive sRGB + strength, alpha)
MAT = {
    'SkinEdge': ((.30, .308, .315), .2, .6), 'Skin2': ((.40, .407, .41), .3, .5), 'Duct': ((.10, .105, .11), .1, .7),
    'NozzleInner': ((.26, .25, .24), .85, .45), 'Hot': ((.27, .25, .235), .6, .55),
    'EngineGlow': ((.25, .12, .08), .2, .6, (1, .45, .15), 1.5),
    'Bay': ((.86, .87, .86), 0, .5), 'GearWhite': ((.85, .86, .86), .1, .4), 'Chrome': ((.85, .86, .88), 1, .12),
    'Metal': ((.62, .63, .64), .9, .38), 'MetalDark': ((.25, .26, .27), .85, .45), 'Tire': ((.075, .075, .08), 0, .85),
    'Rubber': ((.085, .085, .09), 0, .8), 'Cockpit': ((.36, .38, .40), .1, .6), 'CockpitDark': ((.13, .14, .15), .1, .65),
    'Seat': ((.27, .29, .25), 0, .9), 'Suit': ((.36, .40, .31), 0, .9), 'Vest': ((.23, .25, .20), 0, .85),
    'Helmet': ((.50, .52, .53), .05, .35), 'Visor': ((.05, .05, .06), .6, .06), 'Ejector': ((.90, .72, .10), 0, .5),
    'MissileBody': ((.80, .82, .83), .1, .45), 'MissileNose': ((.60, .62, .64), .1, .5),
    'LightAmber': ((.5, .35, .1), 0, .5, (1, .6, .15), 1.0), 'LandingLight': ((.9, .9, .9), .2, .1, (1, .97, .9), 1.5),
    'NavR': ((.6, .05, .05), 0, .2, (1, .05, .04), 3), 'NavG': ((.05, .5, .15), 0, .2, (.05, 1, .3), 3),
    'FormationLight': ((.42, .44, .39), 0, .5, (.62, .85, .35), .03),
    'Glass': ((.80, .55, .17), .9, .05, None, .68), 'HudGlass': ((.35, .55, .42), 0, .05, None, .16),
}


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


bpy.ops.wm.open_mainfile(filepath=src)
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
missing = [m.name for m in bpy.data.materials if m.name not in MAT and m.name not in ('Skin', 'Decal', 'Screen')]
print('unmapped materials:', missing)

# ---------------------------------------------------------------- ambient occlusion, baked once for the left half
AO = 'tex_ao.png'
if not os.path.exists(AO) or '--ao' in sys.argv:
    skip = ('Gear_', 'Wheel_', 'AIM', 'CanopyGlass', 'Decals', 'FormationLights', 'Pilot')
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
    J = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    si = [i for i, s in enumerate(J.material_slots) if s.material.name == 'Skin'][0]
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='DESELECT'); bpy.ops.object.mode_set(mode='OBJECT')
    solid = BVHTree.FromPolygons([v.co for v in J.data.vertices], [tuple(p.vertices) for p in J.data.polygons])
    for p in J.data.polygons:
        p.select = p.material_index == si and p.center.x > 0
        if p.select:                                    # skin that lies under other skin would put its own dark spot on the same place of the sheet
            hit = solid.ray_cast(p.center + p.normal * .003, p.normal, .6)
            p.select = hit[0] is None or hit[1].dot(p.normal) < 0
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.separate(type='SELECTED'); bpy.ops.object.mode_set(mode='OBJECT')
    tgt = [o for o in bpy.context.selected_objects if o != J][0]
    tgt.data.materials.clear()
    m = bpy.data.materials.new('bake'); m.use_nodes = True
    tgt.data.materials.append(m)
    for p in tgt.data.polygons:
        p.material_index = 0
    img = bpy.data.images.new('ao', 2048, 2048)
    t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = img; m.node_tree.nodes.active = t
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 48; sc.render.bake.margin = 10
    sc.world = bpy.data.worlds.new('w'); sc.world.light_settings.distance = 3.0
    bpy.ops.object.select_all(action='DESELECT'); tgt.select_set(True); bpy.context.view_layer.objects.active = tgt
    bpy.ops.object.bake(type='AO')
    img.filepath_raw = os.path.abspath(AO); img.file_format = 'PNG'; img.save()
    for o in (J, tgt):
        bpy.data.objects.remove(o)
    for o in orig:
        o.hide_render = False
    bpy.data.materials.remove(m); bpy.data.images.remove(img)

ao = np.asarray(Image.open(AO).convert('L'), np.float32) / 255
ao = np.where(ao < .02, 1, ao)                      # texels no face uses
ao = np.clip(ao * 1.05, 0, 1)


def write_textures(size, tag):
    q = lambda n, s=size: Image.open(f'tex_{n}.png').resize((s, s), Image.LANCZOS)
    a = np.asarray(Image.fromarray((ao * 255).astype(np.uint8)).resize((size, size), Image.BICUBIC), np.float32) / 255
    b = np.asarray(q('base'), np.float32) * (.55 + .45 * a)[..., None]
    Image.fromarray(b.clip(0, 255).astype(np.uint8)).save(f'f22_base{tag}.jpg', quality=92, subsampling=0)
    k = min(size, 2048)
    a2 = Image.fromarray((ao * 255).astype(np.uint8)).resize((k, k), Image.BICUBIC)
    Image.merge('RGB', (a2, q('rough', k), q('metal', k))).save(f'f22_orm{tag}.jpg', quality=90, subsampling=0)
    q('normal').save(f'f22_normal{tag}.jpg', quality=93, subsampling=0)


def skin_material(tag):
    m, nt, b = nodes('Skin')
    for n in [n for n in nt.nodes if n.type not in ('BSDF_PRINCIPLED', 'OUTPUT_MATERIAL')]:
        nt.nodes.remove(n)
    nt.links.new(tex(nt, f'f22_base{tag}.jpg').outputs[0], b.inputs['Base Color'])
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(tex(nt, f'f22_orm{tag}.jpg', True).outputs[0], sep.inputs[0])
    nt.links.new(sep.outputs[1], b.inputs['Roughness']); nt.links.new(sep.outputs[2], b.inputs['Metallic'])
    nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs[0].default_value = .8
    nt.links.new(tex(nt, f'f22_normal{tag}.jpg', True).outputs[0], nm.inputs[1]); nt.links.new(nm.outputs[0], b.inputs['Normal'])
    m.use_backface_culling = True


write_textures(4096, '_4k')
write_textures(2048, '_2k')
write_textures(1024, '_1k')
skin_material('_4k')
m, nt, b = nodes('Decal')
t = tex(nt, 'tex_decal.png')
nt.links.new(t.outputs[0], b.inputs['Base Color']); nt.links.new(t.outputs[1], b.inputs['Alpha'])
b.inputs['Roughness'].default_value = .55
m.surface_render_method = 'BLENDED'
m, nt, b = nodes('Screen')
t = tex(nt, 'tex_screen.png')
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


op = lambda n: RIG[n]['open_deg']
if '--static' not in sys.argv:
    for T in 'LR':
        for n in ('Main', 'MainInner'):
            key(f'GearDoor_{n}_{T}', 'Gear', [(0, 0), (1.0, op(f'GearDoor_{n}_{T}'))])
        key(f'GearDoor_Nose_{T}', 'Gear', [(0, 0), (1.0, op(f'GearDoor_Nose_{T}'))])
        key(f'BayDoor_Outer_{T}', 'MainBay', [(0, 0), (.8, op(f'BayDoor_Outer_{T}'))])
        key(f'BayDoor_Inner_{T}', 'MainBay', [(0, 0), (.8, op(f'BayDoor_Inner_{T}'))])
        key(f'SideBayDoor_Upper_{T}', 'SideBay', [(0, 0), (.6, op(f'SideBayDoor_Upper_{T}'))])
        key(f'SideBayDoor_Lower_{T}', 'SideBay', [(0, 0), (.6, op(f'SideBayDoor_Lower_{T}'))])
    for n in [n for n, q in RIG.items() if 'track' in q]:            # legs and braces move once the doors are open
        t0, t1 = (1.0, 3.2) if 'Nose' in n else (1.0, 3.6)
        track(n, 'Gear', t0, t1, RIG[n]['track'])
    key('CanopyFrame', 'Canopy', [(0, 0), (3.5, op('CanopyFrame'))])

bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, 'f22_raptor.blend'), compress=True)


def add_occlusion(path):
    """The exporter drops the AO channel; point occlusionTexture at the packed ORM image."""
    import struct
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
Image.fromarray(np.array([[tuple(int(c * 255 + .5) for c in MAT[n][0]) for n in PALETTE + [PALETTE[0]] * (32 - len(PALETTE))]], np.uint8)).resize((256, 8), Image.NEAREST).save('f22_parts_base.png')
Image.fromarray(np.array([[(255, int(MAT[n][2] * 255), int(MAT[n][1] * 255)) for n in PALETTE + [PALETTE[0]] * (32 - len(PALETTE))]], np.uint8)).resize((256, 8), Image.NEAREST).save('f22_parts_orm.png')


def palettize():
    """Fold every plain-coloured material into one swatch-textured material, to cut draw calls."""
    m = bpy.data.materials.new('Parts')
    m, nt, b = nodes('Parts')
    nt.links.new(tex(nt, 'f22_parts_base.png').outputs[0], b.inputs['Base Color'])
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(tex(nt, 'f22_parts_orm.png', True).outputs[0], sep.inputs[0])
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
                              export_extras=True, export_yup=True, export_apply=False, export_image_format='AUTO',
                              export_force_sampling=False, export_optimize_animation_size=False)
    add_occlusion(path)


palettize()
export(os.path.join(out, 'f22_raptor_4k.glb'))
skin_material('_2k')
export(os.path.join(out, 'f22.glb'))

# ---------------------------------------------------------------- distance models
bpy.ops.wm.open_mainfile(filepath=os.path.join(out, 'f22_raptor.blend'))      # back to the full material set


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
    # normals authored for the full mesh no longer fit the reduced one
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
    if o.data.has_custom_normals:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    o.data.shade_smooth(); o.data.set_sharp_from_angle(angle=math.radians(28))


def purge_faces(o, mats):
    import bmesh
    bm = bmesh.new(); bm.from_mesh(o.data)
    bad = {i for i, s in enumerate(o.material_slots) if s.material and s.material.name in mats}
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in bad], context='FACES')
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-4)
    bm.to_mesh(o.data); bm.free()


for o in bpy.data.objects:
    if o.animation_data:
        o.animation_data_clear()
skin_material('_1k')
drop(('AIM', 'Gear_', 'Wheel_', 'Cockpit', 'Fittings', 'StabShaft', 'FormationLights'))
bpy.context.view_layer.update()
g = bpy.data.objects['CanopyGlass']
mw = g.matrix_world.copy(); g.parent = bpy.data.objects['Airframe']; g.matrix_world = mw
bpy.context.view_layer.update()
join([o for o in bpy.data.objects if o.name.startswith(('Hull', 'BayDoor', 'SideBayDoor', 'GearDoor', 'Wing_', 'Fin_', 'CanopyFrame')) and o.type == 'MESH' and o.name != 'CanopyGlass'], 'Hull')
drop(('BayDoor', 'SideBayDoor', 'GearDoor'))
drop(('canopy', 'gear', 'PilotEye'))
gm = bpy.data.materials['Glass']; gm.surface_render_method = 'DITHERED'
gb = gm.node_tree.nodes['Principled BSDF']; gb.inputs['Alpha'].default_value = 1; gb.inputs['Base Color'].default_value = srgb((.16, .14, .10)) + [1]
drop(('Pilot',))
for o in [o for o in bpy.data.objects if o.type == 'MESH']:
    purge_faces(o, ('Bay', 'MetalDark', 'Chrome', 'Metal', 'CockpitDark', 'NavR', 'NavG'))
    decimate(o, .30 if o.name == 'Hull' else (.12 if o.name.startswith('Engine') else (.5 if o.name not in ('Decals',) else .3)))
print('LOD1 triangles', tris())
bpy.ops.wm.save_as_mainfile(filepath='/tmp/f22_lod1.blend')
palettize()
export(os.path.join(out, 'f22_raptor_lod1.glb'), False)
bpy.ops.wm.open_mainfile(filepath='/tmp/f22_lod1.blend')

drop(('Decals',))
join([o for o in bpy.data.objects if o.type == 'MESH' and o.name != 'CanopyGlass'], 'Hull')
h = bpy.data.objects['Hull']
drop(tuple(o.name for o in bpy.data.objects if o.type == 'EMPTY' and o.name not in ('F22', 'Airframe')))
decimate(h, 2600 / sum(len(p.vertices) - 2 for p in h.data.polygons))
decimate(bpy.data.objects['CanopyGlass'], .3)
print('LOD2 triangles', tris())
palettize()
export(os.path.join(out, 'f22_raptor_lod2.glb'), False)
