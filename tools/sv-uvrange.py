# Debug: UV bounds per mesh and material slot
import bpy
for o in bpy.data.objects:
    if o.type != 'MESH' or not o.data.uv_layers: continue
    uv = o.data.uv_layers.active.data
    rng = {}
    for p in o.data.polygons:
        r = rng.setdefault(p.material_index, [9e9, 9e9, -9e9, -9e9, 0])
        for li in p.loop_indices:
            u, v = uv[li].uv; r[0] = min(r[0], u); r[1] = min(r[1], v); r[2] = max(r[2], u); r[3] = max(r[3], v)
        r[4] += 1
    for k, r in rng.items():
        print('UV', o.name, o.material_slots[k].material.name if k < len(o.material_slots) and o.material_slots[k].material else k, 'u', round(r[0], 2), round(r[2], 2), 'v', round(r[1], 2), round(r[3], 2), 'faces', r[4])
