# Debug: one material's Principled inputs in full (-- <material name>)
import bpy, sys
name = sys.argv[sys.argv.index('--') + 1]
m = bpy.data.materials[name]
for n in m.node_tree.nodes:
    ins = []
    for i in n.inputs:
        if i.is_linked: ins.append(f'{i.name}<-{i.links[0].from_node.name}.{i.links[0].from_socket.name}')
        elif hasattr(i, 'default_value') and n.type in ('BSDF_PRINCIPLED', 'MIX_RGB', 'MIX'):
            v = i.default_value
            try: v = tuple(round(x, 2) for x in v)
            except TypeError: v = round(v, 2)
            ins.append(f'{i.name}={v}')
    extra = (n.blend_type if hasattr(n, 'blend_type') else '') + (f' img={n.image.name} interp={n.interpolation} ext={n.extension}' if n.type == 'TEX_IMAGE' and n.image else '')
    if n.type == 'UVMAP': extra += f' uv={n.uv_map}'
    print(n.type, n.name, extra, '|', '; '.join(ins))
