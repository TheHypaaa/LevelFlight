"""Preview renders: python look.py file.blend out.png view[,view...] [width]"""
import math
import sys
import bpy
from mathutils import Vector

src, out, views = sys.argv[1:4]
res = int(sys.argv[4]) if len(sys.argv) > 4 else 900
bpy.ops.wm.open_mainfile(filepath=src)
sc = bpy.context.scene
# camera, target (x left, y aft, z up, metres), field of view, or a negative width for a flat view
V = {'q': ((9, -13, 5), (0, .5, .2), 38), 'rq': ((10, 13, 5.5), (0, 2.5, .4), 38), 'side': ((40, 1.6, .5), (0, 1.6, .5), -17.5), 'front': ((0, -40, .3), (0, 0, .3), -15.5), 'top': ((0, 1.6, 40), (0, 1.601, 0), -17.5), 'low': ((7.5, -11, -3.6), (0, .5, 0), 38),
     'nose': ((3.6, -8.6, 1.5), (0, -3.9, .1), 38), 'cockpit': ((3.2, -5.6, 2.3), (0, -2.9, .7), 38), 'hub': ((3.8, -3.6, 4.6), (0, 0, 2.1), 40), 'wing': ((6.5, -4.2, .7), (1.2, .2, -.3), 36), 'tail': ((5.5, 12.5, 3.2), (0, 7.6, 1.0), 38), 'belly': ((4.5, -5, -4.5), (0, .4, -.4), 44)}
sc.render.engine = 'CYCLES'
sc.cycles.samples, sc.cycles.use_denoising, sc.cycles.max_bounces, sc.cycles.transparent_max_bounces = 14, True, 4, 12
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (.62, .72, .85, 1); bg.inputs[1].default_value = .75
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.2; sun.data.angle = .02
sun.rotation_euler = (math.radians(38), math.radians(25), 0); sc.collection.objects.link(sun)
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.clip_start = .05
sc.view_settings.view_transform = 'AgX'
for m in bpy.data.materials:                                          # the game multiplies the vertex colours in by itself; here they need a node
    if m.use_nodes and m.name in ('Skin', 'Parts'):
        nt = m.node_tree; b = nt.nodes['Principled BSDF']; l = b.inputs['Base Color'].links
        if l:
            a, mix = nt.nodes.new('ShaderNodeVertexColor'), nt.nodes.new('ShaderNodeMix'); a.layer_name = 'Col'
            mix.data_type, mix.blend_type, mix.inputs[0].default_value = 'RGBA', 'MULTIPLY', 1
            nt.links.new(l[0].from_socket, mix.inputs[6]); nt.links.new(a.outputs[0], mix.inputs[7]); nt.links.new(mix.outputs[2], b.inputs['Base Color'])
for v in views.split(','):
    p, t, f = V[v]
    cam.location = Vector(p); cam.rotation_euler = (Vector(t) - Vector(p)).to_track_quat('-Z', 'Y').to_euler()
    cam.data.type = 'ORTHO' if f < 0 else 'PERSP'
    if f < 0:
        cam.data.ortho_scale = -f
    else:
        cam.data.angle = math.radians(f)
    sc.render.resolution_x, sc.render.resolution_y = res, int(res * (.42 if v == 'side' else .62))
    sc.render.filepath = out.replace('.png', f'_{v}.png')
    bpy.ops.render.render(write_still=True)
