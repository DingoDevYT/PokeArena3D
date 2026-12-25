"""Build the 3D trainers: rigged trainer rips (Collada/FBX) + Quaternius' Universal Animation Library clips, retargeted
onto each trainer's own skeleton and baked into one GLB per trainer.

  blender --background --factory-startup --disable-autoexec --python tools/build-trainers.py -- \
      --out <build-dir> --ual1 <AnimationLibrary_Godot_Standard.glb> --ual2 <UAL2_Standard.glb> id=path/to/model.dae ...
  then node tools/slim-models.mjs --level high --out public/trainers <build-dir> (slim each fresh build once: a second
  pass over already-slimmed files quantises them again), and check with node tools/arm-clip-check.mjs public/trainers
The customiser's stopgap clips (the same 8 on its Let's Go rig, see RIG below):
  blender ... --python tools/build-trainers.py -- --rig gf --out <build-dir> --ual1 ... --ual2 ... \
      avatar=../PokeSolo/assets/converted/tr0001_00_hero.glb
  then node tools/avatar/clips.mjs <build-dir>/avatar-clips.json (writes public/avatar/clips.glb)

The rips share one humanoid core (Hips, Spine0/1, Neck, Head, arms, five-finger hands, legs) but each was re-exported with
different tools, so their bone axes differ: a clip can't be copied across as local rotations. Each bone is retargeted in
world space instead: the source bone's rotation away from its rest pose (after lining its rest direction up with the
trainer's bone) is applied to the trainer bone's rest rotation. Bones outside the core (hair, skirts, bags) ride along.

Arm clean-up (docs/customiser/animation.md): torso, clavicle and foot bones copy the source's rotation change rather than
its direction (--delta 0 turns that off), the forearm's twist is shared with the wrist (--twist off|<share>, default 0.5),
and each frame's arms are pushed out of the trainer's own torso, hips, skirt and bags (--collide 0 turns that off), within
a per-trainer budget (BUDGET_BY_ID). Long-haired trainers get a throw that keeps the arms out of their hair (CLIPS_BY_ID).
Props the Masters app moves with its own clips (Shauntal's book and pen, Skyla's bag) are put in place first (PROPS)."""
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
# Per trainer, clips built from another source (same game clip name, so TRAINER_LIST and trainer.ts are unchanged). The
# overhand throw winds the arms up beside and behind the head and bends the body forward, so with long hair hanging there
# an arm goes through it (Iris 12.5 cm, Korrina's ponytail 9.3, Hex Maniac 8.9, Serena 4.7, Rosa's twin tails 2.6): these
# trainers send their Pokemon out with a forward one-handed cast instead, which keeps both arms in front of the body.
CLIPS_BY_ID = {tid: {'throw': ('ual1', 'Spell_Simple_Enter', 'Spell_Simple_Shoot')} for tid in ('iris', 'korrina', 'hexmaniac', 'serena', 'rosa')}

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
# Bones whose rest direction differs between the rigs by convention, not by pose: Rigify's clavicle runs 38 deg backward
# from the sternum while a Masters clavicle runs straight out, its pelvis leans 14 deg, heeled feet point down. Copying
# the source's absolute direction there drags every trainer's shoulders 2-12 cm back and in, so the arms hang into
# backpacks, hair and the torso. These bones copy the source's world-space rotation *change* from its rest and keep the
# trainer's own rest direction; arms, legs and fingers keep copying the source's absolute direction.
DELTA = set() if opts.get('delta') == '0' else {'Hips', 'Spine0', 'Spine1', 'Neck', 'Head', 'LShoulder', 'RShoulder', 'LFoot', 'RFoot', 'LToe', 'RToe'}
LOOPS = {'idle', 'idle_fold', 'cheer', 'sad'}  # clips the game loops: their arm fixes are smoothed across the seam
COLLIDE = opts.get('collide') != '0'
# A Masters forearm has no twist bone: a clip's pronation twists the whole forearm at the elbow (118 deg in 'throw'), the
# elbow skin collapses and the sleeve folds through itself. The forearm carries this share of the upper-arm-to-hand
# twist; the hand keeps its world rotation, so the wrist takes the rest.
TWIST_SHARE = None if opts.get('twist') == 'off' else float(opts.get('twist', 0.5))
# the bone that carries the body's travel (and the arm collision's low carriers, whose hands are pushed out sideways)
ROOT, LOW = 'Hips', ('Hips', 'LThigh', 'RThigh')
CARRIERS = ('Spine1', 'Spine0', 'Hips', 'LThigh', 'RThigh')  # body bones whose geometry the arms must clear

# --rig gf: the customiser's Let's Go rig (src/avatar, public/avatar/index.json: Chase's 82 joints), the job a Let's Go
# model on it (../PokeSolo/assets/converted/tr0001_00_hero.glb). Its body root is Waist (Hips is only the legs' pelvis,
# at the same point), the spine has three bones, fingers count 1-3, and the arms have twist bones: LArmEX at the shoulder
# and LForeArmEX at the wrist. The same retarget, DELTA bones and arm collision run; the forearm keeps no twist of its own
# (--twist 0: tools/avatar/clips.mjs drives the twist bones from the hand and upper arm instead). Nothing is exported as
# glTF: each clip's per-frame world rotation change of every mapped bone (and the root's travel) goes to
# <out>/avatar-clips.json, which tools/avatar/clips.mjs turns into local clips for the rig (public/avatar/clips.glb).
RIG = opts.get('rig', 'masters')
if RIG == 'gf':
    SPINE2 = {'ual1': 'DEF-spine.002', 'ual2': 'spine_02'}
    for lib_, m_ in MAP.items():
        hips_, s0_, s1_ = m_.pop('Hips'), m_.pop('Spine0'), m_.pop('Spine1')
        m_.update({'Waist': hips_, 'Spine1': s0_, 'Spine2': SPINE2[lib_], 'Spine3': s1_})
    for k_ in ('Hips', 'Spine0', 'Spine1'):
        AIM.pop(k_)
    AIM.update({'Waist': 'Spine2', 'Spine1': 'Spine2', 'Spine2': 'Spine3', 'Spine3': 'Neck'})
    if DELTA:
        DELTA = (DELTA - {'Hips', 'Spine0'}) | {'Waist', 'Spine1', 'Spine2', 'Spine3'}
    ROOT, LOW = 'Waist', ('Waist', 'Hips', 'LThigh', 'RThigh')
    CARRIERS = ('Spine3', 'Spine2', 'Spine1', 'Waist', 'Hips', 'LThigh', 'RThigh')
    if 'twist' not in opts:
        TWIST_SHARE = 0.0
    # The customiser's avatar also walks the adventure: its locomotion (src/avatar AvatarBody.setLocomotion blends walk, run
    # and sprint by speed, phase-locked, at the speed tools/avatar/clips.mjs measures from the planted foot) and an NPC's
    # talking idle. In-place loops: clips.mjs takes any drift out of the root's travel. --only walk,run builds just those.
    CLIPS.update({
        'walk': ('ual1', 'Walk_Loop'),
        'run': ('ual1', 'Jog_Fwd_Loop'),
        'sprint': ('ual1', 'Sprint_Loop'),
        'talk': ('ual1', 'Idle_Talking_Loop'),
    })
    LOOPS |= {'walk', 'run', 'sprint', 'talk'}
    if opts.get('only'):
        CLIPS = {k_: v_ for k_, v_ in CLIPS.items() if k_ in opts['only'].split(',')}
GF_OUT = {}

# ---- arm collision: the arms must clear the trainer's own torso, hips, skirt and bags (the Quaternius mannequin they
# were authored on has shoulders 1.2x its hip width; a Masters trainer's are 0.3-1.1x) ----
SKIP_UNDER = ('Head', 'LArm', 'RArm', 'LShoulder', 'RShoulder', 'LLeg', 'RLeg')  # hair, the arms, shoulder caps, shins
SLICE, MIN_PEN = 0.02, 0.002
BUDGET = {'Arm': math.radians(35), 'ForeArm': math.radians(30)}   # most the shoulder / elbow may move per frame
RESIDUAL = {'Arm': math.radians(4), 'ForeArm': math.radians(4)}    # unsmoothed clean-up after the smoothing
# per trainer: the spheres round Hau's wide short sleeves and hands make the hull model ask for 35 deg at the shoulder in
# 'idle', a stiff, lopsided splay; his mesh measures clean at 18 (tools/arm-clip-check.mjs)
BUDGET_BY_ID = {'hau': {'Arm': math.radians(18)}}

# Props the Masters app moves with its own clips. Ours don't touch them, so they stay where the rip left them, at the
# trainer's feet: per trainer id, prop bone -> (new parent, move). The prop (bone, child bones and every vertex riding on
# them) moves first, then changes parent; with no move it keeps its rest. A move is
#   a hand hold (prop axis, hand axis, prop axis, hand axis, grip, offset): the prop axes are world axes of the rip's rest
#     ('-y' runs to the trainer's front); the hand's are 'a' (wrist to middle knuckle), 't' (to the thumb side) and 'n'
#     (palm normal). The grip point (0-1 across the prop's rest box, per world axis) lands at the hand's head + offset
#     along (a, t, n);
#   or ('floor', dx, dy, deg): set down elsewhere on the floor (metres; +x is the trainer's left, -y the front), turned deg
#     about its own centre.
PROPS = {
    # Shauntal's book in her left hand, held by its spine across the fingers (the book hangs along them), her pen through
    # her right fist. The right hand throws (UAL2 OverhandThrow): it takes the smaller prop.
    'shauntal': {'Note0': ('LHand', ('-y', 'a', 'z', 't', (0.5, 1.0, 0.5), (0.075, 0.0, 0.012))),
                 'Pen': ('RHand', ('-y', 't', '-x', 'a', (0.5, 0.6, 0.5), (0.055, 0.0, 0.02)))},
    # Skyla's cargo bag stands on the floor between her feet, where every clip's staggered stance puts a boot through it.
    # It stays on the floor (on the hips it would swing and lift with her pelvis), set down beside her left foot: clear of
    # both feet and of the throwing hand's low swing in all eight clips.
    'skyla': {'Bag0': ('Origin', ('floor', 0.42, 0.03, 10))},
}


def hull2d(pts):
    """convex hull, counter-clockwise (Andrew's monotone chain)"""
    pts = sorted(set(pts))
    if len(pts) < 3:
        return pts
    cross = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, hi = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(hi) >= 2 and cross(hi[-2], hi[-1], p) <= 0:
            hi.pop()
        hi.append(p)
    return lo[:-1] + hi[:-1]


def poly_exit(poly, x, y, dx, dy):
    """how far a point inside a convex CCW polygon must move along (dx, dy) to leave it"""
    t = 1e9
    for i in range(len(poly)):
        ax, ay = poly[i]
        bx, by = poly[(i + 1) % len(poly)]
        ex, ey = bx - ax, by - ay
        L = math.hypot(ex, ey) or 1e-9
        nx, ny = ey / L, -ex / L
        dn = dx * nx + dy * ny
        if dn > 1e-9:
            t = min(t, -((x - ax) * nx + (y - ay) * ny) / dn)
    return max(t, 0.0)


def poly_signed(poly, x, y):
    """signed distance from (x, y) to a convex CCW polygon (negative inside) and the outward direction"""
    inside, best, bn, od, on = True, -1e9, (0.0, 0.0), 1e9, (0.0, 0.0)
    for i in range(len(poly)):
        ax, ay = poly[i]
        bx, by = poly[(i + 1) % len(poly)]
        ex, ey = bx - ax, by - ay
        L2 = ex * ex + ey * ey or 1e-12
        L = math.sqrt(L2)
        nx, ny = ey / L, -ex / L
        d = (x - ax) * nx + (y - ay) * ny
        if d > best:
            best, bn = d, (nx, ny)
        if d > 0:
            inside = False
        t = max(0.0, min(1.0, ((x - ax) * ex + (y - ay) * ey) / L2))
        cx, cy = ax + ex * t, ay + ey * t
        dd = math.hypot(x - cx, y - cy)
        if dd < od:
            od, on = dd, (((x - cx) / dd, (y - cy) / dd) if dd > 1e-9 else (nx, ny))
    return (best, bn) if inside else (od, on)


def arm_setup(T, mesh, fingers, held=frozenset()):
    """Collision volumes from the trainer's own skinned mesh at rest: for each carrier bone (and each bag, skirt or other
    accessory riding on it) 2 cm horizontal slices, each the convex hull of that group's vertices. Arm samples: spheres
    along the distal upper arm, the forearm and the hand, sized from the arm's own vertices (not from the `held` props
    of PROPS: chasing a book through every pose spends the whole budget and bends the clip out of shape)."""
    bpy.context.view_layer.update()
    Tmw, mw, bones = T.matrix_world.copy(), mesh.matrix_world.copy(), T.data.bones
    gname = {g.index: g.name for g in mesh.vertex_groups}
    under = {n: {n} | {c.name for c in bones[n].children_recursive} for n in bones.keys()}
    arms = under['LArm'] | under['RArm']
    groups, armpts = {}, {}
    for v in mesh.data.vertices:
        if not v.groups:
            continue
        n = gname.get(max(v.groups, key=lambda x: x.weight).group)
        if n not in bones:
            continue
        p = mw @ v.co
        if n in arms:
            armpts.setdefault(n, []).append(p)
            continue
        b, acc = bones[n], None
        while b and b.name not in CARRIERS and b.name not in SKIP_UNDER:
            acc, b = b.name, b.parent
        if not b or b.name in SKIP_UNDER:
            continue
        kind = 'body' if acc is None or re.search('breast|collar|pocket|belt', acc, re.I) else \
            'skirt' if re.search('skirt|dress|cloth|hem|jaket|jacket|coat|pants|scarf', acc, re.I) else acc
        # cloth on the chest keeps one volume per piece: a single hull round all of Shauntal's collar pieces closed over
        # the front of her chest and out across her shoulders, so arms crossing in front read 7-10 cm deep at full budget
        if kind == 'skirt' and b.name == 'Spine1':
            kind = acc
        groups.setdefault((b.name, kind), []).append(p)
    vols = []
    for (car, kind), pts in groups.items():
        if len(pts) < 20:
            continue
        z0, z1 = min(p.z for p in pts), max(p.z for p in pts)
        sl = []
        for i in range(int((z1 - z0) / SLICE) + 1):
            zc = z0 + i * SLICE
            h = hull2d([(round(p.x, 4), round(p.y, 4)) for p in pts if abs(p.z - zc) <= 0.75 * SLICE])
            sl.append(h if len(h) >= 3 else None)
        rest = Tmw @ bones[car].matrix_local
        box = [(min(p[0] for p in h), max(p[0] for p in h), min(p[1] for p in h), max(p[1] for p in h)) if h else None for h in sl]
        vols.append(dict(carrier=car, kind=kind, z0=z0, slices=sl, box=box, rest=rest, rest_rot=rest.decompose()[1]))
    samples = {}
    for s in 'LR':
        head = lambda n: Tmw @ bones[n].head_local
        segs = [(s + 'Arm', head(s + 'Arm'), head(s + 'ForeArm'), (0.6, 0.8, 1.0), 'upper'),
                (s + 'ForeArm', head(s + 'ForeArm'), head(s + 'Hand'), (0.25, 0.5, 0.75, 1.0), 'fore')]
        mid = fingers.get(s, {}).get('middle')
        if mid:
            segs += [(s + 'Hand', head(s + 'Hand'), head(mid[0]), (0.5, 1.0), 'hand'), (mid[0], head(mid[0]), head(mid[1]), (1.0,), 'hand')]
        out = []
        for bone, a, b, ts, seg in segs:
            ax = b - a
            d = ax.normalized()
            mine = [p for n_, ps in armpts.items() if n_ in under[bone] and n_ not in held for p in ps]
            for t in ts:
                c = a + ax * t
                rs = sorted(((p - c) - d * (p - c).dot(d)).length for p in mine if abs((p - c).dot(d)) < 0.025)
                r = rs[int(len(rs) * 0.8)] if len(rs) >= 5 else 0.03
                out.append(dict(bone=bone, seg=seg, r=min(r, 0.08), local=(Tmw @ bones[bone].matrix_local).inverted() @ c))
        # plus the arm's outermost vertices (farthest-point sampled), each riding on its own bone: cuffs, gloves and spread
        # fingers stick out past any sphere around the bone. Only the arm's own bones: a sleeve or ribbon riding on the
        # forearm (LSleeve...) hangs into the body in any arm pose, and chasing it flings the arm out (Iris: 70 deg)
        a0, e0 = head(s + 'Arm'), head(s + 'ForeArm')
        own = {s + 'Arm', s + 'ForeArm', s + 'Hand'} | {n_ for ch in fingers.get(s, {}).values() for n_ in ch}
        pick = {'upper': [], 'fore': [], 'hand': []}
        for n_, ps in armpts.items():
            if n_ not in own:
                continue
            seg = 'hand' if n_ in under[s + 'Hand'] else 'fore' if n_ in under[s + 'ForeArm'] else 'upper'
            for p in ps:
                if seg != 'upper' or (p - a0).dot(e0 - a0) >= 0.5 * (e0 - a0).length_squared:
                    pick[seg].append((p, n_))
        for seg, lst in pick.items():
            chosen, dist = [], [1e9] * len(lst)
            for _ in range(min(8, len(lst))):
                i = max(range(len(lst)), key=lambda j: dist[j])
                chosen.append(lst[i])
                dist = [min(dist[j], (lst[j][0] - lst[i][0]).length) for j in range(len(lst))]
            for p, n_ in chosen:
                out.append(dict(bone=n_, seg=seg, r=0.006, local=(Tmw @ bones[n_].matrix_local).inverted() @ p))
        samples[s] = out
    chains = {s + j: sorted(under[s + j]) for s in 'LR' for j in ('Arm', 'ForeArm')}
    # which way is "out" for each arm (rest world X): hands in the hips, thighs or skirt are pushed straight out to the
    # side (an arm spread), so a hand swinging past the hip never flips between being pushed forward and backward
    lat = {s: 1.0 if (Tmw @ bones[s + 'Arm'].head_local).x > (Tmw @ bones[ROOT].head_local).x else -1.0 for s in 'LR'}
    log('collision', ' '.join(f"{v['carrier']}/{v['kind']}" for v in vols), 'radii', [round(x['r'], 3) for x in samples['L']])
    return dict(vols=vols, samples=samples, chains=chains, lat=lat)


def pen_worst(P, setup, side, Tmw, cache):
    """deepest overlap of one arm's samples with the body volumes this frame: (depth, sample, push dir (world), point)"""
    best = None
    for s in setup['samples'][side]:
        pw = Tmw @ P[s['bone']] @ s['local']
        for g in setup['vols']:
            car = g['carrier']
            if car not in cache:
                M = Tmw @ P[car]
                cache[car] = (M.inverted(), M.decompose()[1])
            inv, rot = cache[car]
            q = g['rest'] @ inv @ pw  # back to the rest pose through the carrier's own motion
            i = int(round((q.z - g['z0']) / SLICE))
            if i < 0 or i >= len(g['slices']) or g['slices'][i] is None:
                continue
            bx = g['box'][i]
            r = s['r']
            if q.x < bx[0] - r or q.x > bx[1] + r or q.y < bx[2] - r or q.y > bx[3] + r:
                continue
            d, (nx, ny) = poly_signed(g['slices'][i], q.x, q.y)
            pen = s['r'] - d
            if d < 0 and car in LOW:
                nx, ny = setup['lat'][side], 0.0
                pen = s['r'] + poly_exit(g['slices'][i], q.x, q.y, nx, ny)
            if pen > (best[0] if best else MIN_PEN):
                best = (pen, s, ((rot @ g['rest_rot'].inverted()) @ Vector((nx, ny, 0.0))).normalized(), pw)
    return best


def solve(P, setup, side, Tmw, Tinv, budget):
    """push one arm out of the body: the smallest rotation about the shoulder that clears the deepest sample, then the
    elbow for forearm/hand samples once the shoulder's budget is spent. Edits P (armature-space pose) in place."""
    used, cache = {'Arm': 0.0, 'ForeArm': 0.0}, {}
    for _ in range(12):
        w = pen_worst(P, setup, side, Tmw, cache)
        if not w:
            return 0.0
        pen, s, nw, pw = w
        for j in ('Arm', 'ForeArm'):
            if (j == 'ForeArm' and s['seg'] == 'upper') or used[j] >= budget[j] - 1e-4:
                continue
            pivot = (Tmw @ P[side + j]).translation
            lever = pw - pivot
            axis = lever.cross(nw)
            if axis.length < 1e-6:
                continue
            axis.normalize()
            lp = (lever - axis * lever.dot(axis)).length
            ang = min(math.atan2(pen + 0.002, lp), budget[j] - used[j])
            M = Tinv @ Matrix.Translation(pivot) @ Quaternion(axis, ang).to_matrix().to_4x4() @ Matrix.Translation(-pivot) @ Tmw
            for n in setup['chains'][side + j]:
                P[n] = M @ P[n]
            used[j] += ang
            break
        else:
            return pen
    w = pen_worst(P, setup, side, Tmw, cache)
    return w[0] if w else 0.0


def split_twist(P, T, side):
    """move part of the forearm's twist (about its own axis) to the wrist; the hand's world rotation is untouched"""
    b = T.data.bones
    a, f, h = b[side + 'Arm'], b[side + 'ForeArm'], b[side + 'Hand']
    # the elbow->wrist line in the forearm's own frame (a Collada bone's Y axis needn't point at its child)
    d = (f.matrix_local.inverted() @ h.head_local).normalized()
    axis = (P[f.name].to_quaternion() @ d).normalized()
    pred = P[a.name].to_quaternion() @ (a.matrix_local.inverted() @ f.matrix_local).to_quaternion()
    ref = (pred @ d).rotation_difference(axis) @ pred  # the forearm with no twist of its own
    dq = P[h.name].to_quaternion() @ (ref @ (f.matrix_local.inverted() @ h.matrix_local).to_quaternion()).inverted()
    tw = 2 * math.atan2(Vector((dq.x, dq.y, dq.z)).dot(axis), dq.w)  # the hand's twist about the forearm
    tw = (tw + math.pi) % (2 * math.pi) - math.pi
    P[f.name] = Matrix.Translation(P[f.name].translation) @ (Quaternion(axis, tw * TWIST_SHARE) @ ref).to_matrix().to_4x4()


def rechain(P, order, mapped):
    """re-derive each bone's head from its parent (and ride-along bones' whole pose) after an edit"""
    for tb in order:
        n = tb.name
        if not tb.parent or n == ROOT:
            continue
        c = P[tb.parent.name] @ tb.parent.matrix_local.inverted() @ tb.matrix_local
        P[n] = Matrix.Translation(c.translation) @ P[n].to_quaternion().to_matrix().to_4x4() if n in mapped else c


def local_delta(P0, P1, parent, bone):
    """the rotation, in the parent's frame, that turns the bone's old local rotation into its new one"""
    r = lambda P, n: P[n].decompose()[1]
    return (r(P1, parent).inverted() @ r(P1, bone)) @ (r(P0, parent).inverted() @ r(P0, bone)).inverted()


def apply_delta(P, parent, bone, dq, chain):
    rp = P[parent].decompose()[1]
    piv = P[bone].translation.copy()
    M = Matrix.Translation(piv) @ (rp @ dq @ rp.inverted()).to_matrix().to_4x4() @ Matrix.Translation(-piv)
    for n in chain:
        P[n] = M @ P[n]


def smooth(qs, loop, sigma=1.5):
    """Gaussian-blur per-frame fixes (rotation vectors), so the arm eases out before it would touch and back after;
    a looping clip wraps around its seam"""
    rv = []
    for q in qs:
        q = -q if q.w < 0 else q
        ax, an = q.to_axis_angle()
        rv.append(Vector(ax) * an)
    n = len(rv)
    m = n - 1 if loop and n > 2 else n  # a looping clip's last frame repeats its first
    idx = (lambda i: i % m) if loop else (lambda i: min(max(i, 0), n - 1))
    K = int(3 * sigma + 0.5)
    g = [math.exp(-k * k / (2 * sigma * sigma)) for k in range(-K, K + 1)]
    out = []
    for i in range(n):
        v = Vector((0.0, 0.0, 0.0))
        for k, gk in zip(range(-K, K + 1), g):
            v += rv[idx(i + k)] * gk
        v /= sum(g)
        out.append(Quaternion(v.normalized(), v.length) if v.length > 1e-9 else Quaternion())
    return out


def fix_arms(poses, setup, T, loop, budget, rounds=2):
    """per frame minimal shoulder/elbow fixes within `budget`, smoothed over time (twice: the second round fixes what the
    blur gave back), then a small unsmoothed clean-up; edits poses"""
    Tmw = T.matrix_world.copy()
    Tinv = Tmw.inverted()
    st = {}
    for side in 'LR':
        par = T.data.bones[side + 'Arm'].parent.name
        ch_a, ch_f = setup['chains'][side + 'Arm'], setup['chains'][side + 'ForeArm']
        tot_sh, tot_el, pre = [Quaternion() for _ in poses], [Quaternion() for _ in poses], []
        for rnd in range(rounds):
            ex_sh, ex_el = [], []
            for i, P in enumerate(poses):
                Q = dict(P)
                apply_delta(Q, par, side + 'Arm', tot_sh[i], ch_a)
                apply_delta(Q, side + 'Arm', side + 'ForeArm', tot_el[i], ch_f)
                Q0 = dict(Q)
                if rnd == 0:
                    w = pen_worst(Q, setup, side, Tmw, {})
                    pre.append(w[0] if w else 0.0)
                solve(Q, setup, side, Tmw, Tinv, budget)
                ex_sh.append(local_delta(Q0, Q, par, side + 'Arm'))
                ex_el.append(local_delta(Q0, Q, side + 'Arm', side + 'ForeArm'))
            cap = lambda q, a: q if q.angle <= a else Quaternion(q.axis, a)
            tot_sh = [cap(e @ t, budget['Arm']) for e, t in zip(smooth(ex_sh, loop), tot_sh)]
            tot_el = [cap(e @ t, budget['ForeArm']) for e, t in zip(smooth(ex_el, loop), tot_el)]
        post = []
        for i, P in enumerate(poses):
            apply_delta(P, par, side + 'Arm', tot_sh[i], ch_a)
            apply_delta(P, side + 'Arm', side + 'ForeArm', tot_el[i], ch_f)
            post.append(solve(P, setup, side, Tmw, Tinv, RESIDUAL))
        st[side] = dict(pre_cm=round(max(pre) * 100, 1), post_cm=round(max(post) * 100, 1),
                        shoulder_deg=round(max(math.degrees(q.angle) for q in tot_sh), 1), elbow_deg=round(max(math.degrees(q.angle) for q in tot_el), 1))
    return st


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
    """trainer finger chains of one hand: thumb, index, middle, ring, pinky -> [base, mid, tip] bone names (Masters count
    them 0-2, Let's Go 1-3)"""
    b0 = 1 if RIG == 'gf' else 0
    letters = sorted({m.group(1) for b in arm.data.bones for m in [re.match(side + r'Finger([A-Z])' + str(b0) + '$', b.name)] if m})
    if len(letters) < 5:
        return {}
    mw = arm.matrix_world
    hand = mw @ arm.data.bones[side + 'Hand'].head_local
    bases = {L: mw @ arm.data.bones[f'{side}Finger{L}{b0}'].head_local for L in letters}
    # the thumb sits furthest toward the front (the trainer faces -Y once oriented), the rest run index -> pinky
    thumb = min(letters, key=lambda L: bases[L].y)
    rest = sorted([L for L in letters if L != thumb], key=lambda L: (bases[L] - bases[thumb]).length)
    names = ['thumb', 'index', 'middle', 'ring', 'pinky']
    return {n: [f'{side}Finger{L}{j + b0}' for j in range(3)] for n, L in zip(names, [thumb] + rest[:4])}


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


def place_prop(T, meshes, bone, parent, move):
    """Re-parent a prop bone to `parent` (see PROPS), after moving the prop rigidly (into a hand, or elsewhere on the
    floor): its bones in edit mode, its vertices with their mesh objects (join() then bakes them in, normals and all).
    Before the join. Returns the prop's bone names."""
    bones = T.data.bones
    if bone not in bones or parent not in bones:
        log('prop', bone, '->', parent, 'missing'); return set()
    names = {bone} | {c.name for c in bones[bone].children_recursive}
    bpy.context.view_layer.update()
    mw = T.matrix_world.copy()
    X = Matrix.Identity(4)
    if move:
        own = {}  # mesh object -> its vertices that ride on the prop alone
        for m in meshes:
            gname = {g.index: g.name for g in m.vertex_groups}
            vs = [v for v in m.data.vertices if v.groups and all(gname[g.group] in names for g in v.groups if g.weight > 1e-4)]
            if vs:
                own[m] = vs
        pts = [m.matrix_world @ v.co for m, vs in own.items() for v in vs]
        lo = [min(p[i] for p in pts) for i in range(3)]
        hi = [max(p[i] for p in pts) for i in range(3)]
    if move and move[0] == 'floor':
        _, dx, dy, deg = move
        c = Vector(((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, 0.0))
        X = Matrix.Translation(c + Vector((dx, dy, 0.0))) @ Matrix.Rotation(math.radians(deg), 4, 'Z') @ Matrix.Translation(-c)
    elif move:
        pa, ha, pb, hb, grip, off = move
        g = Vector([lo[i] + (hi[i] - lo[i]) * grip[i] for i in range(3)])
        # the hand's frame: toward the middle knuckle, toward the thumb side, out of the palm (the thumb sits on its side)
        f = finger_names(T, parent[0])
        hd = lambda n: mw @ bones[n].head_local
        h = hd(parent)
        a = (hd(f['middle'][0]) - h).normalized()
        t = hd(f['index'][0]) - hd(f['pinky'][0])
        t = (t - a * t.dot(a)).normalized()
        n = a.cross(t)
        if (hd(f['thumb'][0]) - h).dot(n) < 0:
            n = -n
        W = {'x': Vector((1, 0, 0)), 'y': Vector((0, 1, 0)), 'z': Vector((0, 0, 1))}
        H = {'a': a, 't': t, 'n': n}
        pick = lambda s, D: -D[s[1:]] if s[0] == '-' else D[s]
        def frame(u, v):  # orthonormal columns: u, v made square to u, u x v
            w = u.cross(v).normalized()
            return Matrix((u, w.cross(u).normalized(), w)).transposed()
        R = frame(pick(ha, H), pick(hb, H)) @ frame(pick(pa, W), pick(pb, W)).transposed()
        X = Matrix.Translation(h + a * off[0] + t * off[1] + n * off[2]) @ R.to_4x4() @ Matrix.Translation(-g)
    if move:
        for m, vs in own.items():
            if len(vs) == len(m.data.vertices):
                m.matrix_world = X @ m.matrix_world
            else:
                L = m.matrix_world.inverted() @ X @ m.matrix_world
                for v in vs:
                    v.co = L @ v.co
                if m.data.has_custom_normals:
                    log('prop', bone, 'moved inside', m.name, 'whose custom normals stay put')
    bpy.ops.object.select_all(action='DESELECT')
    T.select_set(True)
    bpy.context.view_layer.objects.active = T
    bpy.ops.object.mode_set(mode='EDIT')
    eb = T.data.edit_bones
    Xa = mw.inverted() @ X @ mw
    for n_ in names:
        eb[n_].transform(Xa)
    eb[bone].use_connect = False
    eb[bone].parent = eb[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    log('prop', bone, '->', parent, 'kept its rest' if not move else 'set down on the floor' if move[0] == 'floor' else 'in the hand')
    return names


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
    # props the Masters app moves with its own clips: into a hand, or out from between the feet (PROPS)
    held = set()  # what the hands hold: the arm collision pass sizes the arm without it
    for bone, (parent, move) in PROPS.get(tid, {}).items():
        names = place_prop(T, meshes, bone, parent, move)
        if move and move[0] != 'floor':
            held |= names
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
    flip = Trest['LArm'][0].x < Trest[ROOT][0].x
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

    setup = arm_setup(T, skinned[0], fingers, held) if COLLIDE else None
    made = []
    for clip, spec in {**CLIPS, **CLIPS_BY_ID.get(tid, {})}.items():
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
            nxt = m and f'{m.group(1)}Finger{m.group(2)}{int(m.group(3)) + 1}'
            return nxt if nxt and nxt in T.data.bones else None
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
        hip_src = mp[ROOT]
        k = (Trest[ROOT][0].z) / max(1e-6, Srest[hip_src][0].z)
        keys = {n: [] for n in mp}
        hip_loc = []
        poses = []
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
                qw = qs @ Srest[sn][1].inverted() @ (Quaternion() if n in DELTA else align[n].inverted()) @ Trest[n][1]
                q_arm = (Trot.inverted() @ qw).normalized()
                pos = chain.translation.copy()
                if n == ROOT:
                    d = Sw[sn].translation - Srest[sn][0]
                    wpos = Trest[ROOT][0] + d * k
                    pos = Tmw.inverted() @ wpos
                P[n] = Matrix.Translation(pos) @ q_arm.to_matrix().to_4x4()
            if TWIST_SHARE is not None:
                for s_ in 'LR':
                    split_twist(P, T, s_)
                rechain(P, order, mp)
            poses.append(P)
        if setup:
            log(tid, clip, fix_arms(poses, setup, T, clip in LOOPS, {**BUDGET, **BUDGET_BY_ID.get(tid, {})}))
        if RIG == 'gf':
            # per frame: each mapped bone's world rotation change from its rest (w, x, y, z; Blender's Z-up world, which is
            # independent of how the importer turned the bones' own axes), and the root's travel in metres
            names = [tb.name for tb in order if tb.name in mp]
            rec = {'fps': bpy.context.scene.render.fps, 'loop': clip in LOOPS, 'bones': {n: [] for n in names}, 'root': []}
            for P in poses:
                for n in names:
                    d = (Trot @ P[n].to_quaternion() @ T.data.bones[n].matrix_local.to_quaternion().inverted() @ Trot.inverted()).normalized()
                    rec['bones'][n].append([round(d.w, 5), round(d.x, 5), round(d.y, 5), round(d.z, 5)])
                rec['root'].append([round(v, 5) for v in (Tmw @ P[ROOT].translation - Tmw @ T.data.bones[ROOT].head_local)])
            GF_OUT[clip] = rec
            continue
        for P in poses:
            for tb in order:
                n = tb.name
                if n not in mp:
                    continue
                chain = P[tb.parent.name] @ tb.parent.matrix_local.inverted() @ tb.matrix_local if tb.parent else tb.matrix_local
                basis = chain.inverted() @ P[n]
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
    if RIG == 'gf':
        import json
        out = os.path.join(OUT, 'avatar-clips.json')
        with open(out, 'w') as fh:
            # rootH: the root's rest height in this build's metres (the job may have been scaled): travel scales by it
            json.dump({'rig': 'gf', 'source': tid, 'rootH': round(world_rest(T)[ROOT][0].z, 5), 'clips': GF_OUT}, fh)
        log(tid, f'height {height:.2f} m, {len(GF_OUT)} clips -> {out}')
        return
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
