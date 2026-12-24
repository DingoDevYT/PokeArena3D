# The customiser's base body refit (docs/customiser/README.md Phase 1.1, architecture.md section 4.4), run headless by
# tools/build-avatar.mjs, which caches the result in tools/avatar/out/:
#   blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python tools/avatar/refit-body.py -- <job.json> <out.json>
#
# The job is one base body as node assembled it: the teen skin pieces of a player kit (arms with hands, neck, lower
# legs) and a swimmer's full skin, refit to the teen skeleton by per-bone scales, clipped where each teen piece begins
# and zipped to it. Welded (one vertex per position), in the canonical bind pose (metres, Y up, facing +Z). With it come
# the garments the kit's body was made to go under (its own top and bottom) and the teen pieces, with their Game Freak
# skin weights. The teen pieces and the zip strips are pinned (they are the exact sculpt every teen garment was made
# over); the swimmer part is refit in three steps:
#   1. fit: wherever the kit's garments cover it, the swimmer must sit `margin` inside their outward-facing shell (BVH ray
#      casts along the body's smoothed normal, only against garment faces of the same body region: a hanging sleeve is
#      not the torso's shell). What each vertex needs is spread as a membrane over the surface: Laplacian iterations
#      that never go below a vertex's own need and fall away to nothing at the pins, so the torso takes the teen
#      proportions with no dent, crease or step (the old global push into every garment at once pinched the shoulders);
#   2. weights: a DataTransfer modifier (vertex groups by joint name, nearest face interpolated) from the kit's garments
#      and the teen pieces, so the body bends as the clothes made for this skeleton do, and meets the teen arms with the
#      weights of the sleeve that ended there (a wide, natural blend at the arm seam); then cleaned (under 0.005
#      dropped), limited to 4 influences and normalised;
#   3. out: positions and weights for every job vertex, in the job's order (JSON).
# Rips are untrusted input: nothing from the job is executed, only read as numbers and joint names.
import bpy, bmesh, sys, json, math
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index("--") + 1:]
job_path, out_path = argv[0], argv[1]
with open(job_path, "r", encoding="utf-8") as f:
    job = json.load(f)
P = job["params"]
B = job["body"]
names = B["joints"]                       # joint names, indexed by the j4 lists
nv = len(B["pos"]) // 3
pos = [Vector(B["pos"][i * 3:i * 3 + 3]) for i in range(nv)]
tris = [tuple(B["tris"][t * 3:t * 3 + 3]) for t in range(len(B["tris"]) // 3)]
pin = B["pin"]                            # 1: pinned (teen piece, zip strip); 0..1: the swimmer's seam band
reg = [B["reg"][i * 3:i * 3 + 3] for i in range(nv)]   # per vertex: weight on torso / arms / legs

# ---------------------------------------------------------------- topology and normals
nbr = [set() for _ in range(nv)]
for a, b, c in tris:
    nbr[a].update((b, c)); nbr[b].update((a, c)); nbr[c].update((a, b))
nbr = [list(s) for s in nbr]

def vertex_normals(p):
    n = [Vector((0, 0, 0)) for _ in range(nv)]
    for a, b, c in tris:
        fn = (p[b] - p[a]).cross(p[c] - p[a])          # area weighted
        n[a] += fn; n[b] += fn; n[c] += fn
    return [v.normalized() if v.length > 1e-12 else Vector((0, 1, 0)) for v in n]

nor = vertex_normals(pos)
# a smoothed normal field for the move direction (a crease in the mesh must not turn neighbours' moves apart)
sn = [v.copy() for v in nor]
for _ in range(int(P.get("normalSmooth", 4))):
    nx = []
    for i in range(nv):
        s = sn[i] * 2.0
        for j in nbr[i]: s += sn[j]
        nx.append(s.normalized() if s.length > 1e-12 else sn[i])
    sn = nx

# ---------------------------------------------------------------- 1. fit inside the kit's garments
margin, reach, max_in = P["margin"], P["reach"], P["maxIn"]
need = [0.0] * nv
fit_log = []
for G in job["fit"]:
    gv = [Vector(G["pos"][i * 3:i * 3 + 3]) for i in range(len(G["pos"]) // 3)]
    gt = [tuple(G["tris"][t * 3:t * 3 + 3]) for t in range(len(G["tris"]) // 3)]
    greg = [G["reg"][t * 3:t * 3 + 3] for t in range(len(gt))]   # per triangle: torso / arms / legs
    bvh = BVHTree.FromPolygons(gv, gt, all_triangles=True)
    hits = 0; worst = 0.0
    for i in range(nv):
        if pin[i] >= 1.0: continue
        n = sn[i]
        o = pos[i] + n * reach                 # from outside the vertex, inward along -n
        d = -n
        t = 0.0; inner = None
        while t < 2 * reach:
            h = bvh.ray_cast(o + d * t, d, 2 * reach - t)
            if h[0] is None: break
            loc, fno, fi, dist = h
            t += dist + 1e-5
            if fno.dot(n) < 0.3: continue      # a face looking the other way: a lining, the far side of a sleeve
            rg = greg[fi]
            if rg[0] * reg[i][0] + rg[1] * reg[i][1] + rg[2] * reg[i][2] < 0.2: continue   # another region's cloth
            s = reach - (t - 1e-5)             # where the shell is along +n from the vertex (+: outside)
            inner = s if inner is None else min(inner, s)
        if inner is None: continue
        q = margin - inner
        if q > 0:
            hits += 1; worst = max(worst, q)
            need[i] = max(need[i], min(max_in, q))
    fit_log.append("%s: %d vertices in, worst %.1f mm" % (G["name"], hits, worst * 1000))

# the membrane: every free vertex takes at least what it needs, and its neighbours' average less a little; pinned
# vertices stay. Gauss-Seidel sweeps converge in a few dozen.
decay = P["decay"]
D = [0.0] * nv
for it in range(int(P["iterations"])):
    for i in range(nv):
        if pin[i] >= 1.0: D[i] = 0.0; continue
        nb = nbr[i]
        avg = sum(D[j] for j in nb) / len(nb) if nb else 0.0
        D[i] = max(need[i], avg * decay)
# a last few plain Laplacian passes (no floor) take the corners off, then the floor again, scaled by the seam band
for _ in range(int(P.get("relax", 3))):
    D = [0.0 if pin[i] >= 1.0 else 0.5 * D[i] + 0.5 * (sum(D[j] for j in nbr[i]) / max(1, len(nbr[i]))) for i in range(nv)]
D = [0.0 if pin[i] >= 1.0 else max(D[i], need[i] * 0.9) * (1.0 - pin[i]) for i in range(nv)]
new_pos = [pos[i] - sn[i] * D[i] for i in range(nv)]
moved = sum(1 for x in D if x > 1e-5)

# ---------------------------------------------------------------- 2. weights by DataTransfer
bpy.ops.wm.read_factory_settings(use_empty=True)

def mesh_object(name, verts, faces, j4, w4, jnames):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    groups = {}
    for nm in jnames:
        groups[nm] = ob.vertex_groups.new(name=nm)
    for i in range(len(verts)):
        for k in range(4):
            w = w4[i * 4 + k]
            if w > 0 and j4[i * 4 + k] >= 0:
                groups[jnames[j4[i * 4 + k]]].add([i], w, 'ADD')
    return ob

all_names = list(names)
for S in job["weights"]:
    for nm in S["joints"]:
        if nm not in all_names: all_names.append(nm)
# the body, with every joint group the sources carry (DataTransfer fills groups by name, it doesn't create them)
body = mesh_object("body", new_pos, tris, B["j4"], B["w4"], names)
for nm in all_names:
    if body.vertex_groups.get(nm) is None: body.vertex_groups.new(name=nm)
# one source object: the kit's garments and the teen pieces
sv, sf, sj, sw = [], [], [], []
for S in job["weights"]:
    o = len(sv)
    sv += [Vector(S["pos"][i * 3:i * 3 + 3]) for i in range(len(S["pos"]) // 3)]
    sf += [(S["tris"][t * 3] + o, S["tris"][t * 3 + 1] + o, S["tris"][t * 3 + 2] + o) for t in range(len(S["tris"]) // 3)]
    sj += [all_names.index(S["joints"][j]) if j >= 0 else -1 for j in S["j4"]]
    sw += S["w4"]
src = mesh_object("src", sv, sf, sj, sw, all_names)
# how much of the transfer each vertex takes: none on the pins, all of it on the swimmer
mask = body.vertex_groups.new(name="_xfer")
for i in range(nv):
    if pin[i] < 1.0: mask.add([i], 1.0, 'REPLACE')
mod = body.modifiers.new("xfer", 'DATA_TRANSFER')
mod.object = src
mod.use_vert_data = True
mod.data_types_verts = {'VGROUP_WEIGHTS'}
mod.vert_mapping = 'POLYINTERP_NEAREST'
mod.layers_vgroup_select_src = 'ALL'
mod.layers_vgroup_select_dst = 'NAME'
mod.mix_mode = 'REPLACE'
mod.mix_factor = 1.0
mod.vertex_group = "_xfer"
bpy.context.view_layer.objects.active = body
body.select_set(True)
bpy.ops.object.modifier_apply(modifier="xfer")
body.vertex_groups.remove(body.vertex_groups["_xfer"])
bpy.ops.object.vertex_group_clean(group_select_mode='ALL', limit=0.005, keep_single=True)
bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4)
bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)

# ---------------------------------------------------------------- 3. out
me = body.data
gname = {g.index: g.name for g in body.vertex_groups}
out_names = []
out_j4, out_w4 = [], []
for v in me.vertices:
    ws = sorted(((gname[g.group], g.weight) for g in v.groups if g.weight > 0), key=lambda x: -x[1])[:4]
    s = sum(w for _, w in ws) or 1.0
    for k in range(4):
        if k < len(ws):
            nm, w = ws[k]
            if nm not in out_names: out_names.append(nm)
            out_j4.append(out_names.index(nm)); out_w4.append(round(w / s, 5))
        else:
            out_j4.append(-1); out_w4.append(0.0)
res = {
    "pos": [round(c, 6) for v in me.vertices for c in v.co],
    "joints": out_names, "j4": out_j4, "w4": out_w4,
    "moved": moved, "maxMove": round(max(D) if D else 0.0, 5), "log": fit_log,
}
with open(out_path, "w", encoding="utf-8") as f:
    json.dump(res, f)
print("REFIT", job.get("name", "body"), "moved", moved, "max %.1f mm" % (res["maxMove"] * 1000), "; ".join(fit_log))
