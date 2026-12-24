"""Quick picture of a ship file. Usage: python look.py ship.glb out.png eye_x,eye_y,eye_z at_x,at_y,at_z [lens] (ship axes)"""
import sys
import bpy
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
f, out, eye, at = sys.argv[1:5]
bpy.ops.import_scene.gltf(filepath=f)
V = lambda t: Vector((lambda x, y, z: (-x, -z, y))(*map(float, t.split(','))))   # ship axes to Blender's
for m in bpy.data.materials:
    nt = m.node_tree; b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    if not b.inputs['Base Color'].links:
        a = nt.nodes.new('ShaderNodeVertexColor'); nt.links.new(a.outputs[0], b.inputs['Base Color'])
s = bpy.context.scene
bpy.ops.mesh.primitive_plane_add(size=4000); w = bpy.data.materials.new('sea'); w.use_nodes = True
q = next(n for n in w.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); q.inputs['Base Color'].default_value = (.01, .035, .06, 1); q.inputs['Roughness'].default_value = .35
bpy.context.object.data.materials.append(w)
c = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', c); s.collection.objects.link(o); s.camera = o; c.clip_end = 9000; c.lens = float(sys.argv[5]) if len(sys.argv) > 5 else 40
o.location = V(eye); o.rotation_euler = (V(at) - V(eye)).to_track_quat('-Z', 'Y').to_euler()
l = bpy.data.lights.new('sun', 'SUN'); l.energy = 3.5; l.angle = .02; lo = bpy.data.objects.new('sun', l); lo.rotation_euler = (.85, .25, 2.2); s.collection.objects.link(lo)
wd = bpy.data.worlds.new('w'); s.world = wd; wd.use_nodes = True; wd.node_tree.nodes['Background'].inputs[0].default_value = (.5, .62, .75, 1); wd.node_tree.nodes['Background'].inputs[1].default_value = .8
s.render.engine = 'CYCLES'; s.cycles.samples = 12; s.cycles.use_denoising = True; s.render.resolution_x, s.render.resolution_y = 1500, 800; s.view_settings.view_transform = 'AgX'; s.view_settings.exposure = .6
s.render.filepath = out; bpy.ops.render.render(write_still=True)
