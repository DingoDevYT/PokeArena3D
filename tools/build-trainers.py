"""Build the 3D trainers: rigged trainer rips (Collada/FBX) + Quaternius' Universal Animation Library clips, retargeted
onto each trainer's own skeleton and baked into one GLB per trainer.

  blender --background --factory-startup --disable-autoexec --python tools/build-trainers.py -- \
      --out public/trainers --ual1 <AnimationLibrary_Godot_Standard.glb> --ual2 <UAL2_Standard.glb> id=path/to/model.dae ...

The rips share one humanoid core (Hips, Spine0/1, Neck, Head, arms, five-finger hands, legs) but each was re-exported with
different tools, so their bone axes differ: a clip can't be copied across as local rotations. Each bone is retargeted in
world space instead: the source bone's rotation away from its rest pose (after lining its rest direction up with the
trainer's bone) is applied to the trainer bone's rest rotation. Bones outside the core (hair, skirts, bags) ride along."""
import bpy, sys, os, re, math
from mathutils import Matrix, Quaternion, Vector

argv = sys.argv[sys.argv.index('--') + 1:]
opts, jobs = {}, []
i = 0
while i < len(argv):
    if argv[i].startswith('--'):
        opts[argv[i][2:]] = argv[i + 1]; i += 2
    else:
        k, v = argv[i].split('=', 1); jobs.append((k, v)); i += 1
OUT = opts['out']
os.makedirs(OUT, exist_ok=True)

# clip name in the game -> (library, source action, [more actions played after it])
CLIPS = {
    'idle': ('ual1', 'Idle_Loop'),
    'idle_fold': ('ual2', 'Idle_FoldArms_Loop'),
    'throw': ('ual2', 'OverhandThrow'),
    'command': ('ual1', 'Spell_Simple_Enter', 'Spell_Simple_Shoot', 'Spell_Simple_Exit'),
    'flinch': ('ual1', 'Hit_Chest'),
    'cheer': ('ual1', 'Dance_Loop'),
    'yes': ('ual2', 'Yes'),
    'sad': ('ual2', 'Idle_No_Loop'),
}

# trainer core bone -> source bone, per library (L/R are fixed up by side below)
MAP = {
    'ual1': {
        'Hips': 'DEF-hips', 'Spine0': 'DEF-spine.001', 'Spine1': 'DEF-spine.003', 'Neck': 'DEF-neck', 'Head': 'DEF-head',
        'LShoulder': 'DEF-shoulder.L', 'LArm': 'DEF-upper_arm.L', 'LForeArm': 'DEF-forearm.L', 'LHand': 'DEF-hand.L',
        'RShoulder': 'DEF-shoulder.R', 'RArm': 'DEF-upper_arm.R', 'RForeArm': 'DEF-forearm.R', 'RHand': 'DEF-hand.R',
        'LThigh': 'DEF-thigh.L', 'LLeg': 'DEF-shin.L', 'LFoot': 'DEF-foot.L', 'LToe': 'DEF-toe.L',
        'RThigh': 'DEF-thigh.R', 'RLeg': 'DEF-shin.R', 'RFoot': 'DEF-foot.R', 'RToe': 'DEF-toe.R',
    },
    'ual2': {
        'Hips': 'pelvis', 'Spine0': 'spine_01', 'Spine1': 'spine_03', 'Neck': 'neck_01', 'Head': 'Head',
        'LShoulder': 'clavicle_l', 'LArm': 'upperarm_l', 'LForeArm': 'lowerarm_l', 'LHand': 'hand_l',
        'RShoulder': 'clavicle_r', 'RArm': 'upperarm_r', 'RForeArm': 'lowerarm_r', 'RHand': 'hand_r',
        'LThigh': 'thigh_l', 'LLeg': 'calf_l', 'LFoot': 'foot_l', 'LToe': 'ball_l',
        'RThigh': 'thigh_r', 'RLeg': 'calf_r', 'RFoot': 'foot_r', 'RToe': 'ball_r',
    },
}
FINGERS_SRC = {
    'ual1': lambda f, j, s: (f'DEF-thumb.0{j + 1}.{s.upper()}' if f == 'thumb' else f'DEF-f_{f}.0{j + 1}.{s.upper()}'),
    'ual2': lambda f, j, s: f'{f}_0{j + 1}_{s}',
}
# the bone each core bone points at (its direction for lining the rest poses up); None: keep the parent's alignment
AIM = {
    'Hips': 'Spine0', 'Spine0': 'Spine1', 'Spine1': 'Neck', 'Neck': 'Head', 'Head': None,
    'LShoulder': 'LArm', 'LArm': 'LForeArm', 'LForeArm': 'LHand', 'LHand': 'LFingerMid0',
    'RShoulder': 'RArm', 'RArm': 'RForeArm', 'RForeArm': 'RHand', 'RHand': 'RFingerMid0',
    'LThigh': 'LLeg', 'LLeg': 'LFoot', 'LFoot': 'LToe', 'LToe': None,
    'RThigh': 'RLeg', 'RLeg': 'RFoot', 'RFoot': 'RToe', 'RToe': None,
}


def log(*a):
    print('[trainers]', *a, flush=True)


def import_any(path):
    before = set(bpy.data.objects)
    if path.lower().endswith('.fbx'):
        bpy.ops.import_scene.fbx(filepath=path)
    elif path.lower().endswith(('.glb', '.gltf')):
        bpy.ops.import_scene.gltf(filepath=path)
    else:
        src = open(path, encoding='utf-8').read()
        # some rips' material slots name no UV set: Blender's Collada reader rejects the whole file over it
        if re.search(r'<texture texture="[^"]+"/>', src):
            fixed = os.path.join(bpy.app.tempdir, 'fixed_' + os.path.basename(path))
            open(fixed, 'w', encoding='utf-8').write(re.sub(r'<texture texture="([^"]+)"/>', r'<texture texture="\1" texcoord="UVMap"/>', src))
            bpy.ops.wm.collada_import(filepath=fixed)
        else:
            bpy.ops.wm.collada_import(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    d = os.path.dirname(path)
    # Collada files written by Blender 2.79 come in with no textures at all: give each material its colour map by name
    # (the rips ship <name>_co.png for the body and <name>_face_co.png for the face)
    cos = [f for f in os.listdir(d) if re.search(r'_co(\.ktx)?\.png$', f)]
    face = next((f for f in cos if 'face' in f), None)
    body = next((f for f in cos if 'face' not in f), None)
    for o in new:
        if o.type != 'MESH':
            continue
        for slot in o.material_slots:
            m = slot.material
            if not m or not m.use_nodes or any(n.type == 'TEX_IMAGE' for n in m.node_tree.nodes):
                continue
            pick = face if ('face' in m.name.lower() or 'eye' in m.name.lower()) and face else body
            bsdf = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
            if not pick or not bsdf:
                continue
            tx = m.node_tree.nodes.new('ShaderNodeTexImage')
            tx.image = bpy.data.images.load(os.path.join(d, pick), check_existing=True)
            m.node_tree.links.new(tx.outputs['Color'], bsdf.inputs['Base Color'])
    # textures the file names relative to itself
    for img in bpy.data.images:
        if img.source == 'FILE' and not os.path.exists(bpy.path.abspath(img.filepath)):
            cand = os.path.join(d, os.path.basename(img.filepath.replace('\\', '/')))
            if os.path.exists(cand):
                img.filepath = cand; img.reload()
    return new


def world_rest(arm):
    """bone name -> (world head, world rotation quaternion) at rest"""
    mw = arm.matrix_world
    out = {}
    for b in arm.data.bones:
        m = mw @ b.matrix_local
        loc, rot, _ = m.decompose()
        out[b.name] = (loc, rot.normalized())
    return out


def finger_names(arm, side):
    """trainer finger chains of one hand: thumb, index, middle, ring, pinky -> [base, mid, tip] bone names"""
    letters = sorted({m.group(1) for b in arm.data.bones for m in [re.match(side + r'Finger([A-Z])0$', b.name)] if m})
    if len(letters) < 5:
        return {}
    mw = arm.matrix_world
    hand = mw @ arm.data.bones[side + 'Hand'].head_local
    bases = {L: mw @ arm.data.bones[f'{side}Finger{L}0'].head_local for L in letters}
    # the thumb sits furthest toward the front (the trainer faces -Y once oriented), the rest run index -> pinky
    thumb = min(letters, key=lambda L: bases[L].y)
    rest = sorted([L for L in letters if L != thumb], key=lambda L: (bases[L] - bases[thumb]).length)
    names = ['thumb', 'index', 'middle', 'ring', 'pinky']
    return {n: [f'{side}Finger{L}{j}' for j in range(3)] for n, L in zip(names, [thumb] + rest[:4])}


def facing_fix(arm, foot, toe, roots):
    """turn the model so the character faces -Y (its toes point that way); whole object trees turn, so skinned meshes follow"""
    bpy.context.view_layer.update()
    mw = arm.matrix_world
    f = (mw @ arm.data.bones[toe].head_local) - (mw @ arm.data.bones[foot].head_local)
    f.z = 0
    if f.length < 1e-6:
        return
    ang = math.atan2(f.x, -f.y)  # angle from -Y
    if abs(ang) > 0.2:
        for r in roots:
            r.matrix_world = Matrix.Rotation(-ang, 4, 'Z') @ r.matrix_world
        bpy.context.view_layer.update()


def build(tid, path, libs):
    new = import_any(path)
    arms = [o for o in new if o.type == 'ARMATURE']
    if not arms:
        log(tid, 'no armature'); return
    T = max(arms, key=lambda a: len(a.data.bones))
    # rips name bones with or without a prefix (ch0130_00_serena_Hips): use the bare core names
    for b in T.data.bones:
        m = re.match(r'^ch\d+_\d+_[a-z]+_(.+)$', b.name)
        if m and m.group(1) not in T.data.bones:
            b.name = m.group(1)
    missing = [b for b in MAP['ual1'] if b not in T.data.bones]
    if missing:
        log(tid, 'missing core bones', missing); return
    # whole object tree to metres, feet on the floor, facing -Y
    roots = [o for o in new if o.parent is None]
    bpy.context.view_layer.update()
    meshes = [o for o in new if o.type == 'MESH']
    pts = [m.matrix_world @ Vector(c) for m in meshes for c in m.bound_box]
    h = max(p.z for p in pts) - min(p.z for p in pts)
    s = 1.0 if 1.2 < h < 2.6 else 1.65 / h
    for r in roots:
        r.matrix_world = Matrix.Scale(s, 4) @ r.matrix_world
    facing_fix(T, 'LFoot', 'LToe', roots)
    bpy.context.view_layer.update()
    pts = [m.matrix_world @ Vector(c) for m in meshes for c in m.bound_box]
    lift = -min(p.z for p in pts)
    cx, cy = sum(p.x for p in pts) / len(pts), sum(p.y for p in pts) / len(pts)
    for r in roots:
        r.matrix_world = Matrix.Translation((-cx, -cy, lift)) @ r.matrix_world
    bpy.context.view_layer.update()
    height = max(p.z for p in [m.matrix_world @ Vector(c) for m in meshes for c in m.bound_box])
    # one mesh per trainer (a primitive per material): the rips split bodies into up to 13 pieces, each its own draw call in
    # the main, ink-outline and shadow passes
    skinned = [m for m in meshes if any(md.type == 'ARMATURE' and md.object == T for md in m.modifiers)]
    if len(skinned) > 1:
        keep = [o.name for o in new if o not in skinned[1:]]  # the joined pieces are deleted: hold names, not objects
        # join merges UV layers by name, and every piece names its own (mesh_001-mesh-map-0...): one shared name, or the
        # pieces' UVs land in layers the materials never read
        for m in skinned:
            uvs = m.data.uv_layers
            if not len(uvs):
                continue
            act = uvs.active or uvs[0]
            for u in [u for u in uvs if u != act]:
                uvs.remove(u)
            uvs[0].name = 'UVMap'
        bpy.ops.object.select_all(action='DESELECT')
        for m in skinned:
            m.select_set(True)
        bpy.context.view_layer.objects.active = skinned[0]
        bpy.ops.object.join()
        new = [bpy.data.objects[n] for n in keep if n in bpy.data.objects]

    Trest = world_rest(T)
    # which trainer side is the character's left: Rigify/UE "left" bones sit at +X when facing -Y
    flip = Trest['LArm'][0].x < Trest['Hips'][0].x
    fingers = {s_: finger_names(T, s_) for s_ in ('L', 'R')}

    order = []  # trainer bones parent-first
    def walk(b):
        order.append(b)
        for c in b.children:
            walk(c)
    for b in T.data.bones:
        if b.parent is None:
            walk(b)

    T.animation_data_create()
    T.rotation_mode = 'QUATERNION'
    for pb in T.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    Tmw = T.matrix_world.copy()
    Trot = Tmw.decompose()[1].normalized()
    Tsc = Tmw.to_scale()

    made = []
    for clip, spec in CLIPS.items():
        lib = spec[0]
        S = libs[lib]
        suffix = '_Rig' if lib == 'ual1' else '_Armature'
        acts = [bpy.data.actions.get(n + suffix) or bpy.data.actions.get(n) for n in spec[1:]]
        if not all(acts):
            log(tid, clip, 'missing source action', spec[1:]); continue
        Srest = libs[lib + '_rest']
        # core map, sides swapped if this rip's L is the character's right
        mp = {}
        for tb, sb in MAP[lib].items():
            if flip and tb[0] in 'LR' and tb[1].isupper():
                tb = ('R' if tb[0] == 'L' else 'L') + tb[1:]
            mp[tb] = sb
        for side_, src_side in (('L', 'l'), ('R', 'r')):
            for fname, chain in fingers[side_].items():
                ss = ('r' if src_side == 'l' else 'l') if flip else src_side
                for j, tb in enumerate(chain):
                    mp[tb] = FINGERS_SRC[lib](fname, j, ss)
        mp = {t: s_ for t, s_ in mp.items() if t in T.data.bones and s_ in S.data.bones}
        # aim targets for the rest alignment (hands aim at the middle finger)
        def aim_of(tb):
            if tb in AIM:
                a = AIM[tb]
                if a and a.endswith('FingerMid0'):
                    ch = fingers[a[0]].get('middle')
                    return ch[0] if ch else None
                return a
            m = re.match(r'([LR])Finger([A-Z])(\d)$', tb)
            if m and int(m.group(3)) < 2:
                return f'{m.group(1)}Finger{m.group(2)}{int(m.group(3)) + 1}'
            return None
        align = {}
        for tb in order:
            n = tb.name
            if n not in mp:
                continue
            a = aim_of(n)
            if a and a in mp:
                dt = Trest[a][0] - Trest[n][0]
                ds = Srest[mp[a]][0] - Srest[mp[n]][0]
                align[n] = ds.normalized().rotation_difference(dt.normalized()) if dt.length > 1e-6 and ds.length > 1e-6 else Quaternion()
            else:
                p = tb.parent
                while p and p.name not in align:
                    p = p.parent
                align[n] = align[p.name] if p else Quaternion()
        # bake
        frames = []
        for act in acts:
            S.animation_data.action = act
            f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
            for f in range(f0, f1 + 1):
                frames.append((act, f))
        hip_src = mp['Hips']
        k = (Trest['Hips'][0].z) / max(1e-6, Srest[hip_src][0].z)
        keys = {n: [] for n in mp}
        hip_loc = []
        for act, f in frames:
            S.animation_data.action = act
            bpy.context.scene.frame_set(f)
            Smw = S.matrix_world
            Sw = {n: (Smw @ S.pose.bones[n].matrix) for n in set(mp.values())}
            P = {}  # trainer bone -> pose matrix in armature space (this frame)
            for tb in order:
                n = tb.name
                R_b = tb.matrix_local
                if tb.parent:
                    chain = P[tb.parent.name] @ tb.parent.matrix_local.inverted() @ R_b
                else:
                    chain = R_b.copy()
                if n not in mp:
                    P[n] = chain
                    continue
                sn = mp[n]
                qs = Sw[sn].decompose()[1].normalized()
                qw = qs @ Srest[sn][1].inverted() @ align[n].inverted() @ Trest[n][1]
                q_arm = (Trot.inverted() @ qw).normalized()
                pos = chain.translation.copy()
                if n == 'Hips':
                    d = Sw[sn].translation - Srest[sn][0]
                    wpos = Trest['Hips'][0] + d * k
                    pos = Tmw.inverted() @ wpos
                Pm = Matrix.Translation(pos) @ q_arm.to_matrix().to_4x4()
                P[n] = Pm
                basis = chain.inverted() @ Pm
                keys[n].append(basis.to_quaternion().normalized())
                if n == 'Hips':
                    hip_loc.append(basis.translation.copy())
        # write the action
        A = bpy.data.actions.new(f'{tid}_{clip}')
        def curve(path, idx, vals, group):
            fc = A.fcurves.new(path, index=idx, action_group=group)
            fc.keyframe_points.add(len(vals))
            co = []
            for fi, v in enumerate(vals):
                co += [fi, v]
            fc.keyframe_points.foreach_set('co', co)
            for kp in fc.keyframe_points:
                kp.interpolation = 'LINEAR'
            fc.update()
        for n, qs_ in keys.items():
            # keep quaternions in one hemisphere so interpolation doesn't spin the long way
            for a_ in range(1, len(qs_)):
                if qs_[a_].dot(qs_[a_ - 1]) < 0:
                    qs_[a_] = -qs_[a_]
            for c in range(4):
                curve(f'pose.bones["{n}"].rotation_quaternion', c, [q[c] for q in qs_], n)
        for c in range(3):
            curve('pose.bones["Hips"].location', c, [v[c] for v in hip_loc], 'Hips')
        made.append(A)
    # one NLA track per clip, so the exporter writes each as its own animation
    T.animation_data.action = None
    for A in made:
        tr = T.animation_data.nla_tracks.new()
        tr.name = A.name.split('_', 1)[1]
        st = tr.strips.new(tr.name, 0, A)
        tr.mute = False
    # export just this trainer
    for o in bpy.context.scene.objects:
        o.select_set(o in new)
    bpy.context.view_layer.objects.active = T
    out = os.path.join(OUT, f'{tid}.glb')
    bpy.ops.export_scene.gltf(filepath=out, use_selection=True, export_format='GLB', export_animations=True,
                              export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_frame_step=1,
                              export_optimize_animation_size=True, export_image_format='WEBP', export_image_quality=88,
                              export_skins=True, export_morph=False, export_lights=False, export_cameras=False,
                              export_yup=True)
    log(tid, f'height {height:.2f} m, scale {s:.3f}, flip {flip}, fingers {sum(len(v) for v in fingers.values())}, clips {len(made)}, {os.path.getsize(out) // 1024} KB')


def load_lib(name, path, libs):
    new = import_any(path)
    arm = max([o for o in new if o.type == 'ARMATURE'], key=lambda a: len(a.data.bones))
    arm.name = 'SRC_' + name
    feet = ('DEF-foot.L', 'DEF-toe.L') if name == 'ual1' else ('foot_l', 'ball_l')
    facing_fix(arm, *feet, [o for o in new if o.parent is None])
    arm.animation_data_create()
    # the importer may leave clips on NLA tracks: they would blend under the action being sampled
    for tr in list(arm.animation_data.nla_tracks):
        arm.animation_data.nla_tracks.remove(tr)
    libs[name] = arm
    libs[name + '_rest'] = world_rest(arm)


def run():
    for tid, path in jobs:
        # a fresh scene per trainer, with both animation libraries loaded into it
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.scene.render.fps = 30
        libs = {}
        load_lib('ual1', opts['ual1'], libs)
        load_lib('ual2', opts['ual2'], libs)
        try:
            build(tid, path, libs)
        except Exception as e:
            import traceback; traceback.print_exc()
            log(tid, 'FAILED', e)


run()
