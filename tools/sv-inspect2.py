# Debug: Principled emission wiring + the colour nodes feeding it, for every material in a rip.
import bpy
def desc(n):
    d = n.type
    if n.type == 'MIX_RGB': d += f' {n.blend_type} fac={n.inputs[0].default_value:.2f} c1={tuple(round(v,2) for v in n.inputs[1].default_value)} c2={tuple(round(v,2) for v in n.inputs[2].default_value)}'
    if n.type == 'RGB': d += f' {tuple(round(v,2) for v in n.outputs[0].default_value)}'
    if n.type == 'TEX_IMAGE' and n.image: d += f' {n.image.name}'
    if n.type == 'SEPRGB': d += ''
    return d
def walk(n, depth, seen):
    if depth > 12 or n in seen: return
    seen.add(n); print('  ' * depth + desc(n))
    for i in n.inputs:
        for l in i.links: print('  ' * depth + ' <' + i.name + '[' + l.from_socket.name + ']'); walk(l.from_node, depth + 1, seen)
for m in bpy.data.materials:
    if not m.use_nodes or m.users == 0: continue
    p = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not p: continue
    es = p.inputs['Emission Strength']
    print('MAT', m.name, 'emit strength', es.default_value, 'linked', es.is_linked)
    if m.name in ('body_a_00', 'body_b'): walk(p.inputs['Emission Color'].links[0].from_node, 1, set()) if p.inputs['Emission Color'].links else None
