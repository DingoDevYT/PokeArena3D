# Debug: print a rip's armatures, meshes (bound armature, visibility) and each material's node graph feeding the output.
#   blender --factory-startup --disable-autoexec -b file.blend --python tools/sv-inspect.py
import bpy

for o in bpy.data.objects:
    if o.type == 'ARMATURE': print('ARM', o.name, 'hidden', o.hide_viewport, o.hide_get(), 'render', not o.hide_render)
for o in bpy.data.objects:
    if o.type != 'MESH': continue
    arms = [m.object.name if m.object else None for m in o.modifiers if m.type == 'ARMATURE']
    print('MESH', o.name, 'parent', o.parent.name if o.parent else None, 'mods', arms, 'hidev', o.hide_viewport, 'hide', o.hide_get(), 'render', not o.hide_render,
          'uvs', [u.name + ('*' if u.active_render else '') for u in o.data.uv_layers], 'mats', [s.material.name for s in o.material_slots if s.material])

def walk(node, depth, seen):
    if depth > 6 or node in seen: return
    seen.add(node)
    extra = ''
    if node.type == 'TEX_IMAGE' and node.image: extra = f' img={node.image.name} {tuple(node.image.size)} cs={node.image.colorspace_settings.name}'
    if node.type == 'UVMAP': extra = f' uv={node.uv_map}'
    if node.type == 'GROUP' and node.node_tree: extra = f' group={node.node_tree.name}'
    if node.type == 'ATTRIBUTE': extra = f' attr={node.attribute_name}'
    print('   ' * depth, node.type, node.name, extra)
    for i in node.inputs:
        for l in i.links:
            print('   ' * depth, ' <-', i.name)
            walk(l.from_node, depth + 1, seen)

done = set()
for o in bpy.data.objects:
    if o.type != 'MESH': continue
    for s in o.material_slots:
        m = s.material
        if not m or m in done: continue
        done.add(m)
        print('MAT', m.name, 'blend', m.blend_method)
        out = next((n for n in m.node_tree.nodes if n.type == 'OUTPUT_MATERIAL' and n.is_active_output), None) if m.use_nodes else None
        if out: walk(out, 1, set())
