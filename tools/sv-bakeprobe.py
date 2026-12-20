# Debug: bake object by object and report the mean brightness of each baked image after every step.
import bpy
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 1; sc.cycles.device = 'CPU'
b = sc.render.bake; b.use_pass_direct = False; b.use_pass_indirect = False; b.use_pass_color = True; b.margin = 6; b.use_clear = False
print('margin type', b.margin_type, 'target', b.target)
import sys
mode = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else ''
if 'packed' in mode:
    for im in bpy.data.images:
        if im.source == 'FILE': im.alpha_mode = 'CHANNEL_PACKED'
if 'alpha' in mode:
    for m in bpy.data.materials:
        if not m.use_nodes: continue
        for p in m.node_tree.nodes:
            if p.type == 'BSDF_PRINCIPLED':
                for l in list(p.inputs['Alpha'].links): m.node_tree.links.remove(l)
                p.inputs['Alpha'].default_value = 1
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
imgs = {}
for o in meshes:
    for s in o.material_slots:
        m = s.material
        if m and m not in imgs:
            im = bpy.data.images.new(m.name + '_bk', 256, 256); im.generated_color = (0, 0, 0, 1)
            n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = im; m.node_tree.nodes.active = n; imgs[m] = im
def stats():
    out = []
    for m, im in imgs.items():
        px = im.pixels[:]; out.append(f'{m.name}={sum(px[0::4]) / (len(px) // 4):.3f}')
    return ' '.join(out)
for o in meshes:
    bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = o; o.select_set(True)
    used = sorted({o.data.polygons[i].material_index for i in range(len(o.data.polygons))})
    try: bpy.ops.object.bake(type='DIFFUSE'); print('BAKED', o.name, 'uses slots', used, '->', stats())
    except Exception as e: print('ERR', o.name, e)
