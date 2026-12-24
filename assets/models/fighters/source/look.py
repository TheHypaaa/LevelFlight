"""Preview renders: python look.py file.blend out.png view[,view...] [res] [second of the clip] [clip, usually Gear]. Views are scaled to the jet's length."""
import math
import sys
import bpy
from mathutils import Vector

src, out, views = sys.argv[1:4]
res = int(sys.argv[4]) if len(sys.argv) > 4 else 800
bpy.ops.wm.open_mainfile(filepath=src)
sc = bpy.context.scene
if len(sys.argv) > 5:
    for o in bpy.data.objects:
        if o.animation_data:
            for t in o.animation_data.nla_tracks:
                t.mute = t.name != (sys.argv[6] if len(sys.argv) > 6 else 'Gear')
    sc.frame_set(int(float(sys.argv[5]) * 24))
pts = [o.matrix_world @ Vector(c) for o in bpy.data.objects if o.type == 'MESH' for c in o.bound_box]
y0, y1 = min(p.y for p in pts), max(p.y for p in pts)
L, my = y1 - y0, (y0 + y1) / 2
# position and target in jet lengths from its middle, field of view (negative: flat projection of that many lengths)
V = {'q': ((.62, -.95, .36), (0, -.02, 0), 42), 'rq': ((.62, .88, .36), (0, 0, .02), 42), 'low': ((.55, -.9, -.4), (0, 0, -.02), 42), 'top': ((0, 0, 3), (0, .0001, 0), -1.06), 'bot': ((0, 0, -3), (0, .0001, 0), -1.06),
     'side': ((3, 0, .05), (0, 0, .05), -1.06), 'front': ((0, -3, .05), (0, 0, .05), -.72), 'back': ((0, 3, .05), (0, 0, .05), -.72), 'nose': ((.24, -.62, .12), (0, -.27, .02), 40), 'intake': ((.2, -.55, -.12), (0, -.18, -.03), 42),
     'canopy': ((.18, -.42, .16), (0, -.2, .06), 42), 'tail': ((.28, .74, .16), (0, .34, .03), 40), 'gear': ((.42, -.52, -.1), (0, -.02, -.07), 40), 'belly': ((.3, -.1, -.42), (0, 0, 0), 48), 'fan': ((.16, -.28, .42), (0, -.12, .03), 46), 'under': ((.42, .38, -.34), (0, .06, -.02), 50), 'shoulder': ((.24, -.34, .20), (.04, -.13, .02), 34), 'fin': ((.5, .3, .16), (0, .32, .1), 40)}
sc.render.engine = 'CYCLES'
sc.cycles.samples, sc.cycles.use_denoising, sc.cycles.max_bounces = 16, True, 4
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (.62, .72, .85, 1); bg.inputs[1].default_value = .75
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.2; sun.data.angle = .02
sun.rotation_euler = (math.radians(38), math.radians(25), 0); sc.collection.objects.link(sun)
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.clip_start = .01
sc.view_settings.view_transform = 'AgX'
for v in views.split(','):
    p, t, f = V[v]
    P, T = Vector(p) * L + Vector((0, my, 0)), Vector(t) * L + Vector((0, my, 0))
    cam.location = P; cam.rotation_euler = (T - P).to_track_quat('-Z', 'Y').to_euler()
    if f < 0:
        cam.data.type = 'ORTHO'; cam.data.ortho_scale = -f * L
    else:
        cam.data.type = 'PERSP'; cam.data.angle = math.radians(f)
    sc.render.resolution_x, sc.render.resolution_y = (int(res * .75), res) if v in ('top', 'bot') else (res, int(res * (.4 if v == 'side' else .62)))
    sc.render.filepath = out.replace('.png', f'_{v}.png')
    bpy.ops.render.render(write_still=True)
