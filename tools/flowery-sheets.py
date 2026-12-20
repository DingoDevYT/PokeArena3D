# Contact sheets for Flowery's clips, rendered from the exported GLB (so they also prove the export round-trips).
#   blender --background --factory-startup --python tools/flowery-sheets.py -- [--glb <glb>] [--out <dir>] [--clips A,B]
#          [--n 6] [--times Clip=0,0.3,0.6] [--views 35,90]
# Row 1 = 3/4 front, row 2 = side. Also prints per-clip floor checks (lowest vertex per frame, toe drift while planted).
import math
import os
import subprocess
import sys

import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
MDIR = os.path.join(os.path.dirname(HERE), 'public', 'models', 'flowery')
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default
GLB = arg('--glb', os.path.join(MDIR, 'flowery.glb'))
OUT = arg('--out', os.path.join(HERE, 'src', 'flowery', 'sheets'))
ONLY = arg('--clips')
NS = int(arg('--n', '6'))
ZMIN = float(arg('--zmin', '-1'))
VIEWS = [float(v) for v in arg('--views', '-35,-90').split(',')]
TIMES = {}
for spec in argv:
    if '=' in spec and spec.split('=')[0][:1].isupper():
        k, v = spec.split('=')
        TIMES[k] = [float(x) for x in v.split(',')]
os.makedirs(OUT, exist_ok=True)
TMP = os.path.join(OUT, '_frames')
os.makedirs(TMP, exist_ok=True)

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
sc = bpy.context.scene
sc.render.fps = 30
bpy.ops.import_scene.gltf(filepath=GLB)
if 'Icosphere' in bpy.data.objects:   # the importer's bone-display shape
    bpy.data.objects.remove(bpy.data.objects['Icosphere'])
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
mesh = next(o for o in bpy.data.objects if o.type == 'MESH')

for m in bpy.data.materials:
    p = os.path.join(MDIR, m.name + '.png')
    if not (m.use_nodes and os.path.exists(p)):
        continue
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(p)
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])

sc.render.engine = 'BLENDER_WORKBENCH'
sh = sc.display.shading
sh.light = 'STUDIO'
sh.color_type = 'TEXTURE'
sh.show_shadows = True
sh.shadow_intensity = 0.35
sh.show_cavity = False
sh.show_object_outline = True
sc.view_settings.view_transform = 'Standard'
sc.view_settings.exposure = 0.45
sc.render.resolution_x, sc.render.resolution_y = [int(v) for v in arg('--res', '380x460').split('x')]
if not sc.world:
    sc.world = bpy.data.worlds.new('w')
sc.world.color = (0.55, 0.6, 0.68)
bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, 0))
floor = bpy.context.object
fm = bpy.data.materials.new('floor')
fm.diffuse_color = (0.33, 0.36, 0.33, 1)
floor.data.materials.append(fm)
# 0.5 m floor grid so slides/sinks are visible
for i in range(-8, 9):
    for axis in (0, 1):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(i * 0.5, 0, 0.0) if axis == 0 else (0, i * 0.5, 0.0))
        c = bpy.context.object
        c.scale = (0.006, 8, 0.001) if axis == 0 else (8, 0.006, 0.001)
        c.data.materials.append(fm)
        c.color = (0.2, 0.2, 0.2, 1)
gm = bpy.data.materials.new('grid')
gm.diffuse_color = (0.18, 0.2, 0.18, 1)
for o in bpy.data.objects:
    if o.name.startswith('Cube'):
        o.data.materials[0] = gm

camd = bpy.data.cameras.new('cam')
camd.type = 'ORTHO'
cam = bpy.data.objects.new('cam', camd)
sc.collection.objects.link(cam)
sc.camera = cam

ad = arm.animation_data or arm.animation_data_create()
key = mesh.data.shape_keys
kd = key.animation_data or key.animation_data_create()
for data in (ad, kd):
    for tr in list(data.nla_tracks):
        data.nla_tracks.remove(tr)
acts = {a.name: a for a in bpy.data.actions}
print('ACTIONS', sorted(acts))

def verts():
    dg = bpy.context.evaluated_depsgraph_get()
    ob = mesh.evaluated_get(dg)
    me = ob.to_mesh()
    co = np.empty(len(me.vertices) * 3, dtype=np.float32)
    me.vertices.foreach_get('co', co)
    ob.to_mesh_clear()
    co = co.reshape(-1, 3)
    mw = np.array(mesh.matrix_world)
    return co @ mw[:3, :3].T + mw[:3, 3]

def cam_axes(az, el=10):
    a, e = math.radians(az), math.radians(el)
    d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))   # target -> camera
    rot = (-d).to_track_quat('-Z', 'Y')
    right = rot @ Vector((1, 0, 0)); up = rot @ Vector((0, 1, 0))
    return d, rot, right, up

def toe(side):
    pb = arm.pose.bones['ValveBiped.Bip01_%s_Toe0' % side]
    return arm.matrix_world @ pb.head

summary = []
for name in sorted(acts):
    clip = name
    if ONLY and clip not in ONLY.split(','):
        continue
    act = acts[name]
    ad.action = act
    kd.action = act                     # clips carry an armature slot and a shape-key slot
    for data, kind in ((ad, 'OBJECT'), (kd, 'KEY')):
        slot = next((s for s in act.slots if s.target_id_type == kind), None)
        if slot:
            data.action_slot = slot
    f0, f1 = [int(round(x)) for x in act.frame_range]
    loop = clip in ('Idle', 'Walk_Loop', 'Run_Loop')
    # floor / slide checks over every frame
    mins, toes, lowest = [], [], []
    for f in range(f0, f1 + 1):
        sc.frame_set(f)
        v = verts()
        mins.append(float(v[:, 2].min()))
        lowest.append(v[int(v[:, 2].argmin())])
        toes.append((toe('L'), toe('R')))
    planted = []
    for s in (0, 1):
        zs = [t[s].z for t in toes]
        zmin = min(zs)
        on = [t[s] for t in toes if t[s].z < zmin + 0.01]
        if len(on) > 1:
            ys = [p.y for p in on]; xs = [p.x for p in on]
            planted.append('%s toe floor-frames=%d x-range=%.3f y-range=%.3f' % ('LR'[s], len(on), max(xs) - min(xs), max(ys) - min(ys)))
    line = '%-16s frames %d-%d  lowest vertex min=%.3f max=%.3f  %s' % (clip, f0, f1, min(mins), max(mins), '; '.join(planted))
    sink = ['%d:%.3f' % (f0 + i, m) for i, m in enumerate(mins) if m < -0.008]
    if sink:
        w = int(np.argmin(mins))
        line += '  SINK ' + ' '.join(sink) + '  worst@(%.2f,%.2f,%.2f)' % tuple(lowest[w])
    print('CHECK', line)
    summary.append(line)

    if clip in TIMES:
        ts = TIMES[clip]
        frames = [f0 + t * 30 for t in ts]
    else:
        n = NS
        span = f1 - f0
        frames = [f0 + span * i / (n if loop else n - 1) for i in range(n)]
    frames = [int(round(f)) for f in frames]
    # framing: union of projected verts over the sampled frames, per view
    files = []
    for vi, az in enumerate(VIEWS):
        d, rot, right, up = cam_axes(az)
        lo = np.array([1e9, 1e9]); hi = -lo
        for f in frames:
            sc.frame_set(f)
            v = verts()
            v = v[v[:, 2] >= ZMIN] if ZMIN > -1 else v
            pr = np.stack([v @ np.array(right), v @ np.array(up)], 1)
            lo = np.minimum(lo, pr.min(0)); hi = np.maximum(hi, pr.max(0))
        if ZMIN <= -1:
            lo[1] = min(lo[1], -0.05)
        c = (lo + hi) / 2
        rx_, ry_ = sc.render.resolution_x, sc.render.resolution_y
        w, h = hi[0] - lo[0], hi[1] - lo[1]
        # ortho_scale spans the larger image side (sensor fit AUTO)
        camd.ortho_scale = (max(w, h * rx_ / ry_) if rx_ >= ry_ else max(h, w * ry_ / rx_)) * 1.1
        center = Vector(right) * c[0] + Vector(up) * c[1]
        cam.location = center + d * 10
        cam.rotation_euler = rot.to_euler()
        for f in frames:
            sc.frame_set(f)
            fp = os.path.join(TMP, '%s_%d_%03d.png' % (clip, vi, f))
            sc.render.filepath = fp
            bpy.ops.render.render(write_still=True)
            files.append((fp, '%s  t=%.2fs' % ({-35: '3/4', 0: 'front', -90: 'side'}.get(int(az), 'az%d' % az), (f - f0) / 30)))
    cmd = ['magick', 'montage']
    for fp, lab in files:
        cmd += ['-label', lab, fp]
    out = os.path.join(OUT, clip + '.png')
    cmd += ['-tile', '%dx%d' % (len(frames), len(VIEWS)), '-geometry', '+3+3', '-pointsize', '16',
            '-title', '%s  (%.2fs)' % (clip, (f1 - f0) / 30), out]
    subprocess.run(cmd, check=True)
    for fp, _ in files:
        os.remove(fp)
    print('SHEET', out)
try:
    os.rmdir(TMP)
except OSError:
    pass
print('\n'.join('CHECK ' + s for s in summary))
