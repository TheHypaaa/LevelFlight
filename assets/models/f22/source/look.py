"""Quick clay/preview renders: python look.py file.blend out.png view[,view...] [res] [mode]"""
import bpy, sys, math
from mathutils import Vector
src, out, views = sys.argv[1:4]
res = int(sys.argv[4]) if len(sys.argv) > 4 else 700
bpy.ops.wm.open_mainfile(filepath=src)
sc = bpy.context.scene
V = {'q': ((12, -20, 7), (0, -1.6, 0), 42), 'rq': ((12, 14, 7), (0, -1.0, 0), 42), 'low': ((11, -18, -7), (0, -1.6, 0), 42), 'top': ((0, -1.8, 40), (0, -1.79, 0), -20), 'bot': ((0, -1.8, -40), (0, -1.79, 0), -20),
     'side': ((40, -1.8, 1), (0, -1.8, 1), -20), 'front': ((0, -40, .6), (0, 0, .6), -14.2), 'back': ((0, 40, .6), (0, 0, .6), -14.2),
     'intake': ((4.5, -11.5, .2), (.8, -5, 0), 45), 'canopy': ((3.2, -10.5, 2.6), (0, -7.4, .8), 42), 'cock': ((0.0, -6.35, 1.45), (0, -8.1, .62), 75), 'pilot': ((1.6, -8.9, 1.7), (0, -7.2, .8), 45),
     'noz': ((2.6, 8.8, 1.5), (.5, 4.4, 0), 42), 'lowrear': ((6, 9, -4.5), (0, 0, 0), 45), 'gear': ((6.5, -11, -.9), (.2, -1.5, -.7), 42), 'bay': ((3.6, -8, -4.5), (0, -1.9, -.6), 48), 'maing': ((7.5, -4.5, -1.6), (1.4, .9, -.6), 34), 'noseg': ((3.2, -9.6, -1.5), (0, -6.4, -.8), 42), 'fin': ((9, 4, 3), (1.8, 3.6, 1.5), 40), 'wing': ((5, -4, 4), (3, 1.5, 0), 50)}
frame = int(sys.argv[5]) if len(sys.argv) > 5 else 0
sc.frame_set(frame)
if len(sys.argv) > 6:                            # only this clip
    for o in bpy.data.objects:
        if o.animation_data:
            for t in o.animation_data.nla_tracks:
                t.mute = t.name != sys.argv[6]
    sc.frame_set(frame)
sc.render.engine = 'CYCLES'
sc.cycles.samples = 24
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 5
w = bpy.data.worlds.new('w'); sc.world = w
w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (.62, .72, .85, 1)
w.node_tree.nodes['Background'].inputs[1].default_value = .75
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.2; sun.data.angle = .02
sun.rotation_euler = (math.radians(38), math.radians(25), 0); sc.collection.objects.link(sun)
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.clip_start = .01
sc.view_settings.view_transform = 'AgX'
for v in views.split(','):
    p, t, f = V[v]
    cam.location = p
    d = Vector(t) - Vector(p)
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    if f < 0:
        cam.data.type = 'ORTHO'; cam.data.ortho_scale = -f
    else:
        cam.data.type = 'PERSP'; cam.data.angle = math.radians(f)
    if v in ('top', 'bot'): sc.render.resolution_x, sc.render.resolution_y = int(res * .75), res
    else: sc.render.resolution_x, sc.render.resolution_y = res, int(res * .62)
    sc.render.filepath = out.replace('.png', f'_{v}.png')
    bpy.ops.render.render(write_still=True)
