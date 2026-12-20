# Scarlet/Violet rip (.blend, from the user's Gen 1-7 packs) -> game GLB.  Run headless, never with the file's own scripts:
#   blender --factory-startup --disable-autoexec -b pmNNNN_00.blend --python tools/sv-convert.py -- out.glb report.json
# - keeps the clips the game uses, renamed to its clip names (see CLIPS)
# - bakes every material's final colour (Blender's node graph: albedo, layer-mask tints, eye colours) into one texture per
#   material, then swaps in a plain material with just that texture: toon shading needs nothing else
# - writes the GLB (WebP textures) and a JSON report: clips + durations, size, bones
import bpy, json, sys, os, re

argv = sys.argv[sys.argv.index('--') + 1:]
OUT, REPORT = argv[0], argv[1]
FPS = 30  # Trinity animations are authored at 30 fps

# SV action suffix -> game clip name
CLIPS = [
    (r'_battlewait01_loop$', 'Idle'), (r'_defaultwait01_loop$', 'Wait'),
    (r'_walk01_loop$', 'Walk_Loop'), (r'_run01_loop$', 'Run_Loop'),
    (r'_attack01$', 'Attack_Physical'), (r'_attack02$', 'Attack_Physical2'),
    (r'_rangeattack01$', 'Attack_Special'),
    (r'_rangeattack02_start$', 'Special_Start'), (r'_rangeattack02_loop$', 'Special_Loop'), (r'_rangeattack02_end$', 'Special_End'),
    (r'_roar01$', 'Roar'), (r'_damage01$', 'Hurt'), (r'_stun01_loop$', 'Stun'),
    (r'_down01_start$', 'Faint'), (r'_down01_loop$', 'Down_Loop'),
    (r'_sleep01_loop$', 'Sleep'), (r'_glad01$', 'Happy'), (r'_eye01$', 'Blink'),
    # Sword/Shield + Let's Go naming (some packs' models come from there): ba = battle, fi = field, kw = Camp
    (r'_ba10_waitA01$', 'Idle'), (r'_fi01_wait01$', 'Wait'), (r'_fi20_walk01$', 'Walk_Loop'), (r'_fi21_run01$', 'Run_Loop'),
    (r'_ba20_buturi01$', 'Attack_Physical'), (r'_ba21_tokusyu01$', 'Attack_Special'), (r'_ba02_roar01$', 'Roar'),
    (r'_ba30_damageS01$', 'Hurt'), (r'_ba41_down01$', 'Faint'), (r'_kw32_happyB01$', 'Happy'), (r'_kw\d+_sleep\w*01$', 'Sleep'),
]

scene = bpy.context.scene
scene.render.fps = FPS
VERSION = 3  # bump when output changes: the watcher re-converts files whose report is older
report = {'v': VERSION, 'clips': {}, 'baked': [], 'warnings': []}

# ---------- objects: the armature and its meshes only ----------
# some files hold several forms (pm0026.blend: Raichu, Alolan Raichu, female): keep the base form's rig and only its meshes
arms = sorted((o for o in bpy.data.objects if o.type == 'ARMATURE'), key=lambda o: (not re.search(r'_00(\.trmdl)?$', o.name), o.name))
arm = arms[0] if arms else None
if not arm: raise SystemExit('no armature')
if len(arms) > 1: report['warnings'].append('forms in file: ' + ', '.join(a.name for a in arms) + ' -> ' + arm.name)
meshes = [o for o in bpy.data.objects if o.type == 'MESH' and (o.parent == arm or any(m.type == 'ARMATURE' and m.object == arm for m in o.modifiers))]
for o in list(bpy.data.objects):
    if o != arm and o not in meshes: bpy.data.objects.remove(o, do_unlink=True)

# ---------- clips ----------
keep = {}
for a in list(bpy.data.actions):
    name = next((g for p, g in CLIPS if re.search(p, a.name.replace('.gfbanm', ''))), None)
    if name and name not in keep:
        keep[name] = a; a.name = name; a.use_fake_user = True
        report['clips'][name] = round((a.frame_range[1] - a.frame_range[0]) / FPS, 3)
    else:
        bpy.data.actions.remove(a)
if 'Idle' not in keep and 'Wait' in keep: keep['Wait'].name = 'Idle'; report['clips']['Idle'] = report['clips'].pop('Wait')
if arm.animation_data: arm.animation_data.action = None
for o in meshes:  # shape-key / material animation would export as extra tracks
    if o.animation_data: o.animation_data_clear()

# ---------- bake each material's colour ----------
scene.render.engine = 'CYCLES'
scene.cycles.samples = 1
scene.cycles.device = 'CPU'
scene.render.bake.use_pass_direct = False
scene.render.bake.use_pass_indirect = False
scene.render.bake.use_pass_color = True
scene.render.bake.margin = 6
scene.render.bake.use_clear = False

def src_size(mat):
    best = 0
    for n in mat.node_tree.nodes:
        if n.type == 'TEX_IMAGE' and n.image and n.image.size[0]:
            nm = n.image.name.lower()
            if '_alb' in nm or '_lym' in nm or '_col' in nm: best = max(best, n.image.size[0])
    return max(64, min(1024, best or 512))

# some materials sit in a UV tile other than 0-1 (Meowth's body_b: v 1-2). Textures repeat, so they render, but a bake only
# writes tile 0-1 and left those parts black: move each face back into 0-1 (whole faces, so islands stay intact)
import math
for o in meshes:
    if not o.data.uv_layers: continue
    for layer in o.data.uv_layers:
        uv = layer.data
        for p in o.data.polygons:
            li = p.loop_indices
            cu = sum(uv[i].uv[0] for i in li) / len(li); cv = sum(uv[i].uv[1] for i in li) / len(li)
            du, dv = math.floor(cu), math.floor(cv)
            if du or dv:
                for i in li: uv[i].uv = (uv[i].uv[0] - du, uv[i].uv[1] - dv)

# the rips' textures carry masks in alpha (not transparency): read as straight alpha, Blender zeroes the colour wherever
# alpha is 0 (Meowth's body, Vulpix's tails baked black). Channel-packed keeps RGB and A independent.
for im in bpy.data.images:
    if im.source == 'FILE': im.alpha_mode = 'CHANNEL_PACKED'

def principled(tree, seen):
    if tree in seen: return
    seen.add(tree)
    for n in tree.nodes:
        if n.type == 'BSDF_PRINCIPLED': yield n
        elif n.type == 'GROUP' and n.node_tree: yield from principled(n.node_tree, seen)

# Gen 7/8-era shader groups lay environment reflections over the albedo (soft light / add): their images aren't in the
# rips, so they bake black and darken the whole model (Melmetal, Stakataka, Silvally). Fade those mixes out for the bake.
for tree in [m.node_tree for m in bpy.data.materials if m.use_nodes] + list(bpy.data.node_groups):
    for l in list(tree.links):
        if l.from_node.type == 'TEX_ENVIRONMENT' and l.to_node.type in ('MIX', 'MIX_RGB') and l.to_socket.name in ('B', 'Color2'):
            for inp in l.to_node.inputs:
                if inp.name in ('Fac', 'Factor'):
                    for k in list(inp.links): tree.links.remove(k)
                    try: inp.default_value = 0.0
                    except (TypeError, ValueError): inp.default_value = (0.0,) * len(inp.default_value)

mats = []
for o in meshes:
    for s in o.material_slots:
        if s.material and s.material.use_nodes and s.material not in mats: mats.append(s.material)
# truly see-through materials (Gastly's gas) are alpha BLEND in the rips; the HASHED ones only use alpha as a mask
see_through = {m for m in mats if m.blend_method == 'BLEND'}
targets = {}
for m in mats:
    sz = src_size(m)
    img = bpy.data.images.new(f'{m.name}_baked', sz, sz, alpha=False)
    img.generated_color = (0, 0, 0, 1)
    node = m.node_tree.nodes.new('ShaderNodeTexImage'); node.image = img
    m.node_tree.nodes.active = node
    targets[m] = img
    # metal, transmission and alpha all scale the diffuse colour pass (metal 1 = black): neutralise them on every Principled,
    # including the ones inside the rips' shader groups, so the bake is the plain surface colour
    for p in principled(m.node_tree, set()):
        for name, v in (('Metallic', 0.0), ('Alpha', 1.0), ('Transmission Weight', 0.0), ('Transmission', 0.0)):
            s = p.inputs.get(name)
            if s is None: continue
            for l in list(s.links): p.id_data.links.remove(l)
            s.default_value = v

bpy.ops.object.select_all(action='DESELECT')
for o in meshes:
    used = {s.material for s in o.material_slots if s.material}
    if not used: continue
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    try:
        bpy.ops.object.bake(type='DIFFUSE')
    except Exception as e:
        report['warnings'].append(f'bake {o.name}: {e}')
    o.select_set(False)

# ---------- plain materials with the baked colour ----------
for m, img in targets.items():
    img.pack()
    nt = m.node_tree
    for n in list(nt.nodes): nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = 0.8
    bsdf.inputs['Metallic'].default_value = 0
    tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = img
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    if m in see_through:
        bsdf.inputs['Alpha'].default_value = 0.35
        for attr, v in (('blend_method', 'BLEND'), ('surface_render_method', 'BLENDED')):
            try: setattr(m, attr, v)
            except (AttributeError, TypeError): pass
    else: m.blend_method = 'OPAQUE'
    report['baked'].append([m.name, img.size[0]])

# ---------- size + export ----------
dims = [0, 0, 0]
for o in meshes:
    dims = [max(a, b) for a, b in zip(dims, o.dimensions)]
report['dims'] = [round(v, 3) for v in dims]
report['bones'] = len(arm.data.bones)
bpy.ops.object.select_all(action='DESELECT')
arm.select_set(True)
for o in meshes: o.select_set(True)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=OUT, export_format='GLB', use_selection=True, export_yup=True,
    export_animations=True, export_animation_mode='ACTIONS', export_force_sampling=True,
    export_image_format='WEBP', export_morph=False, export_skins=True,
)
report['bytes'] = os.path.getsize(OUT)
os.makedirs(os.path.dirname(REPORT), exist_ok=True)
with open(REPORT, 'w') as f: json.dump(report, f)
print('@@OK ' + json.dumps({'clips': list(report['clips']), 'bytes': report['bytes'], 'warnings': report['warnings']}))
