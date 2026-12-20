# Debug: the node graph inside a shader group, from its Principled's Base Color back (-- <group name>)
import bpy, sys
name = sys.argv[sys.argv.index('--') + 1]
g = bpy.data.node_groups[name]
def walk(n, d, seen):
    if d > 9 or n in seen: return
    seen.add(n)
    extra = ''
    if n.type in ('MIX_RGB', 'MIX'): extra = f' {getattr(n, "blend_type", "")} ' + ' '.join(f'{i.name}={tuple(round(x,2) for x in i.default_value) if hasattr(i.default_value, "__len__") else round(i.default_value,2)}' for i in n.inputs if not i.is_linked and hasattr(i, 'default_value'))
    if n.type == 'MATH': extra = f' {n.operation} ' + ' '.join(str(round(i.default_value, 2)) for i in n.inputs if not i.is_linked)
    if n.type == 'GROUP_INPUT': extra = ''
    print('  ' * d + n.type + ' ' + n.name + extra)
    for i in n.inputs:
        for l in i.links: print('  ' * d + ' <' + i.name + '[' + l.from_socket.name + ']'); walk(l.from_node, d + 1, seen)
p = next(n for n in g.nodes if n.type == 'BSDF_PRINCIPLED')
for s in ('Base Color', 'Emission Color', 'Emission Strength', 'Metallic', 'Alpha'):
    i = p.inputs[s]
    print('==', s, 'linked' if i.is_linked else round(i.default_value, 2) if not hasattr(i.default_value, '__len__') else tuple(round(x, 2) for x in i.default_value))
    if i.is_linked: walk(i.links[0].from_node, 1, set())
