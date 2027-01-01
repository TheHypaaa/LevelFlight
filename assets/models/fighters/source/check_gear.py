"""Fails if any gear part touches a door or the airframe during the Gear clip: python check_gear.py file.blend. Works for the F-15, F-16, Su-35, Su-57, F-35B, YF-23, J-50, F/A-18F, Harrier, Typhoon, Rafale, Gripen, Comanche, B-21 and V-22"""
import math
import sys
import bpy
import numpy as np
from mathutils import Matrix
from mathutils.bvhtree import BVHTree

bpy.ops.wm.open_mainfile(filepath=sys.argv[1])
sc = bpy.context.scene
for o in bpy.data.objects:                       # only the gear clip matters here
    if o.animation_data:
        for t in o.animation_data.nla_tracks:
            t.mute = t.name != 'Gear'


def tree(o, dg):
    e = o.evaluated_get(dg)
    m = e.to_mesh()
    t = BVHTree.FromPolygons([o.matrix_world @ v.co for v in m.vertices], [tuple(p.vertices) for p in m.polygons])
    e.to_mesh_clear()
    return t


end = int(max(s.frame_end for o in bpy.data.objects if o.animation_data for t in o.animation_data.nla_tracks if t.name == 'Gear' for s in t.strips))
MOVING = {'main leg L': ['Gear_Main_L', 'Wheel_Main_L'], 'other wheel': ['Wheel_Main_R'], 'main brace L': ['Gear_Main_L_BraceUpper', 'Gear_Main_L_BraceLower'],
          'nose leg': ['Gear_Nose', 'Wheel_Nose'], 'nose brace': ['Gear_Nose_BraceUpper', 'Gear_Nose_BraceLower']}
MOVING = {k: [n for n in v if n in bpy.data.objects] for k, v in MOVING.items()}
if 'Gear_Main' in bpy.data.objects:                 # the Harrier: one main leg in the middle, an outrigger under each wing
    MOVING['main leg'] = ['Gear_Main', 'Wheel_Main']; MOVING['outrigger L'] = ['Gear_Outrigger_L', 'Wheel_Outrigger_L']
DOORS = [n for n in ('IntakeDoor_L', 'GearDoor_NoseFront_L', 'GearDoor_NoseFront_R', 'GearDoor_NoseSlot_L', 'GearDoor_NoseSlot_R', 'GearDoor_MainRear_L', 'GearDoor_MainRear_R', 'GearDoor_MainSlot_L', 'GearDoor_MainSlot_R', 'GearDoor_Airbrake', 'GearDoor_Main_L', 'GearDoor_MainFront_L', 'GearDoor_Nose_L', 'GearDoor_Nose_R', 'GearDoor_NoseSide_L', 'GearDoor_NoseSide_R', 'GearDoor_NoseAft', 'GearDoor_Nose', 'GearDoor_NoseSide', 'GearDoor_MainInner_L', 'GearDoor_MainRear_L', 'GearDoor_MainOuter_L', 'GearDoor_MainInner_R') if n in bpy.data.objects]
if 'Gear_Nose_Arm' in bpy.data.objects:
    MOVING['nose leg'].append('Gear_Nose_Arm')
if 'Gear_Nose_Strut' in bpy.data.objects:
    MOVING['nose leg'].append('Gear_Nose_Strut')
if 'Gear_Nose_Bar' in bpy.data.objects:
    MOVING['nose leg'].append('Gear_Nose_Bar')
if 'Gear_Main_L_SideUpper' in bpy.data.objects:
    MOVING['main side strut L'] = ['Gear_Main_L_SideUpper', 'Gear_Main_L_SideLower']
if 'Gear_Main_L_Lower' in bpy.data.objects:
    MOVING['main leg L'].append('Gear_Main_L_Lower')
if 'Gear_Main_L_Axle' in bpy.data.objects:
    MOVING['main leg L'].append('Gear_Main_L_Axle')
    MOVING['main shock strut L'] = ['Gear_Main_L_ShockUpper', 'Gear_Main_L_ShockLower']
FIXED = [n for n in ('Hull', 'Wing_L', 'WeaponDoor_Front_L', 'WeaponDoor_Rear_L', 'WeaponDoor_Side_L', 'WeaponDoor_Inner_L', 'WeaponDoor_Outer_L', 'Engine', 'Engine_L', 'LiftFanCase', 'Cockpit', 'Pilot', 'Missiles', 'Ventral_L', 'Flap_L', 'GunPod_L', 'Fittings', 'WeaponDoor_L', 'HullTurret', 'GunDoor_L', 'Store_L1', 'Store_L2', 'Store_L3', 'WeaponDoor_Ramp', 'GunBase', 'GunBarrel') if n in bpy.data.objects]
bad = 0
for f in range(0, end + 1, 2):
    sc.frame_set(f)
    dg = bpy.context.evaluated_depsgraph_get()
    T = {n: tree(bpy.data.objects[n], dg) for n in sum(MOVING.values(), []) + DOORS + FIXED if n in bpy.data.objects}
    row = [f'{a}x{d}:{len(h)}' for g in MOVING.values() for a in g if a in T for d in DOORS + FIXED if (h := T[a].overlap(T[d]))]
    row += [f'{a}x{d}:{len(h)}' for a in DOORS for d in FIXED[1:] if (h := T[a].overlap(T[d]))]
    row += [f'{w}x{b}:{len(h)}' for w, b in (('Wheel_Main_L', 'Gear_Main_L_BraceUpper'), ('Wheel_Main_L', 'Gear_Main_L_BraceLower'), ('Wheel_Nose', 'Gear_Nose_BraceUpper'), ('Wheel_Nose', 'Gear_Nose_BraceLower'), ('Gear_Main_L', 'Gear_Main_L_BraceUpper'), ('Gear_Nose', 'Gear_Nose_BraceUpper'), *((('Wheel_Main_L', 'Gear_Main_L'),) if 'Nacelle_L' not in bpy.data.objects else ()), ('Wheel_Main_L', 'Gear_Main_L_ShockUpper'), ('Wheel_Main_L', 'Gear_Main_L_ShockLower')) if w in T and b in T and (h := T[w].overlap(T[b]))]
    bad += bool(row)
    if row:
        print(f, row)
if 'Swivel_A' in bpy.data.objects:                 # the F-35B's lift doors and swivelling nozzle; doors share their hinge edge with the skin round them
    for o in bpy.data.objects:
        if o.animation_data:
            for t in o.animation_data.nla_tracks:
                t.mute = t.name != 'VTOL'
    LIFT = ['Swivel_B', 'Swivel_C', 'FanDoor', 'AuxDoor_L', 'FanDoor_Lower_L', 'SwivelDoor_L', 'SwivelDoor_R', 'RollDoor_L']
    REST = ['Hull', 'Wing_L', 'Stabilator_L', 'LiftFan', 'LiftFanCase', 'GearDoor_Main_L', 'GearDoor_Nose_L']
    for f in range(2, 88, 2):
        sc.frame_set(f)
        dg = bpy.context.evaluated_depsgraph_get()
        T = {n: tree(bpy.data.objects[n], dg) for n in LIFT + REST}
        row = [f'{a}x{b}:{len(h)}' for i, a in enumerate(LIFT) for b in LIFT[i + 1:] + REST if (a, b) != ('Swivel_B', 'Swivel_C') and not ('Door' in a and b in ('Hull', 'Wing_L')) and (h := T[a].overlap(T[b]))]
        bad += bool(row)
        if row:
            print('lift', f, row)
if 'GunDoor_L' in bpy.data.objects:                # the Comanche's gun swings round into its fairing, past the open door, with the wheels up and down
    O = bpy.data.objects; rest = {n: O[n].matrix_basis.copy() for n in ('GunTurret', 'GunDoor_L')}
    for f in (0, end):
        sc.frame_set(f)
        for a in (*range(110, 181, 5), 0):
            for n, t in (('GunTurret', a), ('GunDoor_L', O['GunDoor_L']['open_deg'] if 0 < a < 175 else 0)):
                O[n].matrix_basis = rest[n] @ Matrix.Rotation(math.radians(t), 4, 'X')
            bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); T = {n: tree(O[n], dg) for n in ('GunBarrel', *DOORS, *FIXED, *sum(MOVING.values(), [])) if n in O}
            row = [f'GunBarrelx{n}:{len(h)}' for n in T if n != 'GunBarrel' and (h := T['GunBarrel'].overlap(T[n]))] + [f'GunDoor_Lx{n}:{len(h)}' for n in T if n.startswith(('Gear', 'Wheel')) and (h := T['GunDoor_L'].overlap(T[n]))]
            bad += bool(row)
            if row:
                print('gun', f, a, row)
if 'JetNozzle_Front_L' in bpy.data.objects:        # the Harrier's nozzles; their round ends turn inside the body's side
    for o in bpy.data.objects:
        if o.animation_data:
            for t in o.animation_data.nla_tracks:
                t.mute = t.name != 'VTOL'
    for f in range(0, 60, 2):
        sc.frame_set(f)
        dg = bpy.context.evaluated_depsgraph_get()
        T = {n: tree(bpy.data.objects[n], dg) for n in ('JetNozzle_Front_L', 'JetNozzle_Rear_L', 'Hull', 'Wing_L', 'Flap_L', 'GunPod_L', 'Sleeves_L', 'GearDoor_MainRear_L')}
        row = [f'{a}x{b}:{len(h)}' for a in ('JetNozzle_Front_L', 'JetNozzle_Rear_L') for b in list(T)[1:] if a != b and b != 'Hull' and (h := T[a].overlap(T[b]))]
        for a, joint, r in (('JetNozzle_Front_L', .97, .26), ('JetNozzle_Rear_L', .755, .30)):      # only the round joint may pass through the skin
            o = bpy.data.objects[a]; h = bpy.data.objects[a + '_hinge'].matrix_world.translation
            c = [o.matrix_world @ o.data.polygons[i].center for i, _ in T[a].overlap(T['Hull'])]
            row += [f'{a}xHull beside the joint'] * any(p.x > joint or p.x > .62 and math.hypot(p.y - h.y, p.z - h.z) > r for p in c)
        bad += bool(row)
        if row:
            print('nozzles', f, row)
if 'Nacelle_L' in bpy.data.objects:                # the Osprey's nacelles and rotors through the tilt; the blades sweep a disc whatever their place
    for o in bpy.data.objects:
        if o.animation_data:
            for t in o.animation_data.nla_tracks:
                t.mute = t.name != 'VTOL'
    for f in range(0, 98, 4):
        sc.frame_set(f)
        dg = bpy.context.evaluated_depsgraph_get()
        T = {n: tree(bpy.data.objects[n], dg) for n in ('Nacelle_L', 'RotorDisc_L', 'RotorDisc_R', 'Hull', 'Fittings', 'CanopyFrame', 'Flap_L', 'Flaperon_L', 'Fin_L', 'Wing_L')}
        row = [f'{a}x{b}:{len(h)}' for a, b in (('Nacelle_L', 'Flap_L'), ('Nacelle_L', 'Flaperon_L'), ('Nacelle_L', 'Hull'), *(('RotorDisc_L', n) for n in ('Hull', 'Fittings', 'CanopyFrame', 'Fin_L', 'Wing_L', 'RotorDisc_R'))) if (h := T[a].overlap(T[b]))]
        bad += bool(row)
        if row:
            print('tilt', f, row)
if 'WeaponDoor_Inner_L' in bpy.data.objects:       # the weapon bay doors of the F-35B and the J-50, wheels up
    for o in bpy.data.objects:
        if o.animation_data:
            for t in o.animation_data.nla_tracks:
                t.mute = t.name != 'WeaponBay'
    LEAVES = [n for n in ('WeaponDoor_Inner_L', 'WeaponDoor_Outer_L', 'WeaponDoor_Inner_R', 'WeaponDoor_Outer_R', 'WeaponDoor_Side_L') if n in bpy.data.objects]
    for f in range(2, 20, 2):
        sc.frame_set(f)
        dg = bpy.context.evaluated_depsgraph_get()
        T = {n: tree(bpy.data.objects[n], dg) for n in LEAVES + ['GearDoor_Main_L', 'GearDoor_MainFront_L', 'Wing_L'] if n in bpy.data.objects}
        row = [f'{a}x{b}:{len(h)}' for i, a in enumerate(LEAVES) for b in LEAVES[i + 1:] + ['GearDoor_Main_L', 'GearDoor_MainFront_L', 'Wing_L'] if b in T and (h := T[a].overlap(T[b]))]
        bad += bool(row)
        if row:
            print('bay', f, row)
if 'TailHook' in bpy.data.objects:                 # the hook dropping, on the J-50 out of its fairing; the wheels are down by then
    for o in bpy.data.objects:
        if o.animation_data:
            for t in o.animation_data.nla_tracks:
                t.mute = t.name != 'Hook'
    for f in range(0, 38, 2):
        sc.frame_set(f)
        dg = bpy.context.evaluated_depsgraph_get()
        T = {n: tree(bpy.data.objects[n], dg) for n in ('TailHook', 'HookDoor_L', 'HookDoor_R', 'Hull', 'Engine_L', 'Nozzle_Lower_L', 'WeaponDoor_Inner_L', 'Fittings') if n in bpy.data.objects}
        row = [f'{a}x{b}:{len(h)}' for a, b in (('TailHook', 'Engine_L') if 'HookDoor_L' not in T else ('TailHook', 'Hull'), ('TailHook', 'HookDoor_L'), ('TailHook', 'HookDoor_R'), ('TailHook', 'Hull'), ('HookDoor_L', 'HookDoor_R'), ('TailHook', 'Nozzle_Lower_L'), ('HookDoor_L', 'WeaponDoor_Inner_L')) if a in T and b in T and (h := T[a].overlap(T[b]))]
        bad += bool(row)
        if row:
            print('hook', f, row)
print('frames checked:', end // 2 + 1, ' frames with contact:', bad)
sys.exit(bad > 0)
