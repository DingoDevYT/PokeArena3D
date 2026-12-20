# Hand-keyed animation clips for Flowery (DELTARUNE ch.5), the joke playable character.
#   blender --background --factory-startup --python tools/flowery-anims.py -- [--out <glb>] [--clips Idle,Roar] [--test]
# Imports public/models/flowery/flowery_rest.glb (made from flowery.glb on first run, so re-runs are idempotent), keys each
# clip as its own Action on the ValveBiped armature (+ a same-named shape-key Action for his face) and writes
# public/models/flowery/flowery.glb with one glTF animation per clip (NLA_TRACKS export merges the bone and morph-weight
# tracks by name). Poses follow tools/src/flowery/RESEARCH.md (JoJo pose, Naruto run, "Take that!" point, pirouette,
# Jarona flash kick). Check the result with tools/flowery-sheets.py (contact sheets + floor checks).
#
# Posing model (Blender world space: +X = his left, -Y = his front, +Z = up; the armature object is identity):
#   every bone gets a delta rotation Q in *rest-aligned world axes, relative to its parent*: D_bone = D_parent @ Q, and
#   the pose-bone quaternion is R_rest^-1 @ Q @ R_rest. So E(pitch, roll, yaw) means the same on every bone:
#   pitch + = top of the bone tips forward, roll + = tips to his left, yaw + = turns to his left.
#   Body-frame vectors are (out, fwd, up) per side. Arms: aimed by direction in the chest frame, by world direction
#   (WorldAim), or by 2-bone IK to a wrist target carried by an anchor bone (ArmIK). Legs: FK (he floats in battle, so
#   every clip is airborne with the hover baked into the pelvis height), or 2-bone IK to ankle targets for the part of
#   Faint where he lies on the floor. Right-side recipes are mirrors of the left-side ones.
import math
import os
import shutil
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
MDIR = os.path.join(os.path.dirname(HERE), 'public', 'models', 'flowery')
GLB = os.path.join(MDIR, 'flowery.glb')
REST = os.path.join(MDIR, 'flowery_rest.glb')
FPS = 30

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default
OUT = arg('--out', GLB)
ONLY = arg('--clips')
TEST = '--test' in argv

# ---------------------------------------------------------------- scene
if not os.path.exists(REST):
    shutil.copy2(GLB, REST)
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
for a in list(bpy.data.actions):
    bpy.data.actions.remove(a)
bpy.context.scene.render.fps = FPS
bpy.ops.import_scene.gltf(filepath=REST)
# the glTF importer adds an 'Icosphere' bone-display shape; drop it so it is not exported as a mesh
if 'Icosphere' in bpy.data.objects:
    bpy.data.objects.remove(bpy.data.objects['Icosphere'])
ARM = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
assert ARM.matrix_world == Matrix.Identity(4), 'armature object must be identity'

# ---------------------------------------------------------------- bones
P = 'ValveBiped.Bip01_'
B = {'pelvis': 'Pelvis', 'spine': 'Spine', 'spine1': 'Spine1', 'spine2': 'Spine2', 'spine4': 'Spine4',
     'neck': 'Neck1', 'head': 'Head1'}
for s in 'LR':
    B.update({f'clav.{s}': f'{s}_Clavicle', f'uarm.{s}': f'{s}_UpperArm', f'farm.{s}': f'{s}_Forearm',
              f'hand.{s}': f'{s}_Hand', f'thigh.{s}': f'{s}_Thigh', f'calf.{s}': f'{s}_Calf',
              f'foot.{s}': f'{s}_Foot', f'toe.{s}': f'{s}_Toe0'})
    for i in range(5):
        for j, suf in enumerate(('', '1', '2')):
            B[f'f{i}{j}.{s}'] = f'{s}_Finger{i}{suf}'
B = {k: P + v for k, v in B.items()}
SHORT = {v: k for k, v in B.items()}

bones = ARM.data.bones
RREST = {k: bones[v].matrix_local.to_quaternion() for k, v in B.items()}
HEAD = {k: bones[v].head_local.copy() for k, v in B.items()}
PARENT = {k: (SHORT[bones[v].parent.name] if bones[v].parent else None) for k, v in B.items()}
ORDER = sorted(B, key=lambda k: len(bones[B[k]].parent_recursive))

def rest_dir(a, b):
    return (HEAD[b] - HEAD[a]).normalized()

LEG = ((HEAD['calf.L'] - HEAD['thigh.L']).length, (HEAD['foot.L'] - HEAD['calf.L']).length)
ARML = ((HEAD['farm.L'] - HEAD['uarm.L']).length, (HEAD['hand.L'] - HEAD['farm.L']).length)
UARM_DIR = {s: rest_dir(f'uarm.{s}', f'farm.{s}') for s in 'LR'}
FARM_DIR = {s: rest_dir(f'farm.{s}', f'hand.{s}') for s in 'LR'}
BALL = {s: HEAD[f'toe.{s}'] - HEAD[f'foot.{s}'] for s in 'LR'}          # ankle -> ball of foot, at rest
HEEL = {s: HEAD[f'foot.{s}'] + Vector((0, 0.052, -0.068)) for s in 'LR'}  # back edge of the sole, at rest
ANKLE0 = {s: HEAD[f'foot.{s}'].copy() for s in 'LR'}

# ---------------------------------------------------------------- rotation helpers
def rx(d): return Quaternion((1, 0, 0), math.radians(d))
def ry(d): return Quaternion((0, 1, 0), math.radians(d))
def rz(d): return Quaternion((0, 0, 1), math.radians(d))
def E(p=0, r=0, y=0):
    return rz(y) @ ry(r) @ rx(p)
def mirror(q):
    return Quaternion((q.w, q.x, -q.y, -q.z))
def sgn(side):
    return 1 if side == 'L' else -1
def sidev(side, v):
    """(out, fwd, up) body-frame vector -> world vector for that side."""
    return Vector((sgn(side) * v[0], -v[1], v[2]))
def slerp(a, b, u):
    d = a.inverted() @ b
    if d.w < 0:
        d.negate()
    ax, ang = d.to_axis_angle()
    return a @ Quaternion(ax, ang * u)
def aim_q(side, rest, d, twist):
    d = d.normalized()
    return Quaternion(d, math.radians(sgn(side) * twist)) @ rest.rotation_difference(d)
def smooth(u):
    u = max(0.0, min(1.0, u))
    return u * u * (3 - 2 * u)

class WorldAim:
    """Upper arm along a world (out, fwd, up) direction, resolved against the posed parent at solve time."""
    def __init__(self, side, d, twist=0):
        self.side, self.d, self.twist = side, d, twist

class ArmIK:
    """Wrist at `target` = rest-space point (out, fwd, up) carried by `anchor`'s motion; elbow toward `pole`
    (out, fwd, up in the chest frame); ftwist rolls the forearm."""
    def __init__(self, side, target, anchor='spine4', pole=(0.3, -1, -0.3), ftwist=0):
        self.side, self.target, self.anchor, self.pole, self.ftwist = side, target, anchor, pole, ftwist

SPECIAL = (WorldAim, ArmIK)

# ---------------------------------------------------------------- feet
class Foot:
    """IK target: ankle position (world), foot rotation (pitch + = toes down, yaw + = toes to his left), knee pole."""
    def __init__(self, pos, pitch=0, yaw=0, roll=0, pole=None, toe=0):
        self.pos, self.pitch, self.yaw, self.roll, self.pole, self.toe = Vector(pos), pitch, yaw, roll, pole, toe
    def lerp(self, o, u):
        if self.pole is None and o.pole is None:
            pole = None
        else:
            pole = (self.pole or Vector((0, -1, 0))).lerp(o.pole or Vector((0, -1, 0)), u)
        return Foot(self.pos.lerp(o.pos, u), self.pitch + (o.pitch - self.pitch) * u, self.yaw + (o.yaw - self.yaw) * u,
                    self.roll + (o.roll - self.roll) * u, pole, self.toe + (o.toe - self.toe) * u)
    def moved(self, d):
        return Foot(self.pos + d, self.pitch, self.yaw, self.roll, self.pole, self.toe)

def foot_roll(side, out=0.0, fwd=0.0, up=0.0, yaw=0, pitch=0, pole=None, toe=None, roll=0, wpole=None):
    """Foot placed by its ball (rest ball + offset; yaw + = toes out). pitch > 0 lifts the heel about the ball (toes stay
    flat), pitch < 0 lifts the toes about the heel. So a sole rolling heel->toe never leaves the ground."""
    s = sgn(side)
    ball = HEAD[f'toe.{side}'] + Vector((s * out, -fwd, up))
    qy = rz(s * yaw)
    q = qy @ ry(s * roll) @ rx(pitch)
    if pitch >= 0:
        ank = ball - q @ BALL[side]
        tb = -pitch
    else:
        heel = ball + qy @ (HEEL[side] - HEAD[f'toe.{side}'])
        ank = heel + q @ (ANKLE0[side] - HEEL[side])
        tb = 0
    pv = wpole if wpole is not None else (None if pole is None else sidev(side, pole))
    return Foot(ank, pitch, s * yaw, s * roll, pv, tb if toe is None else toe)

foot_at = foot_roll

class Pose:
    def __init__(self, q=None, root=(0, 0, 0), rootq=None, feet=None):
        self.q = dict(q or {})
        self.root = Vector(root)
        self.rootq = rootq or Quaternion()
        self.feet = dict(feet or {})       # side -> Foot (IK) ; missing -> FK from q
    def copy(self):
        return Pose(self.q, self.root.copy(), self.rootq.copy(), dict(self.feet))
    def set(self, d):
        self.q.update(d)
        return self
    def add(self, d):
        """Post-multiply extra parent-relative deltas (additive layer)."""
        for k, v in d.items():
            self.q[k] = self.q.get(k, Quaternion()) @ v
        return self

# ---------------------------------------------------------------- solver
def two_bone(S, T, pole, l1, l2):
    v = T - S
    D = v.length
    reach = D / (l1 + l2)
    D = max(min(D, (l1 + l2) * 0.9995), abs(l1 - l2) + 1e-4)
    u = v.normalized()
    w = pole - u * pole.dot(u)
    w = w.normalized() if w.length > 1e-6 else Vector((0, -1, 0))
    a = (l1 * l1 - l2 * l2 + D * D) / (2 * D)
    b = math.sqrt(max(l1 * l1 - a * a, 0))
    K = S + u * a + w * b
    return K, S + u * D, w.cross(u).normalized(), reach

def frame_q(d, h):
    d = d.normalized(); h = (h - d * h.dot(d)).normalized()
    return Matrix((d, h, d.cross(h))).transposed()

REACH = []
LEG_F0 = {s: (frame_q(rest_dir(f'thigh.{s}', f'calf.{s}'), Vector((1, 0, 0))),
              frame_q(rest_dir(f'calf.{s}', f'foot.{s}'), Vector((1, 0, 0)))) for s in 'LR'}
ARM_F0 = {s: (frame_q(UARM_DIR[s], Vector((0, 0, -sgn(s)))), frame_q(FARM_DIR[s], Vector((0, 0, -sgn(s))))) for s in 'LR'}

def solve(pose):
    """FK + IK -> (local pose-bone quaternions, pelvis local location, heads, world deltas)."""
    Dw, H, local = {}, {}, {}
    ik = {}
    for b in ORDER:
        p = PARENT[b]
        if p is None:
            Q = pose.rootq
            Dw[b] = Q
            H[b] = HEAD[b] + pose.root
        else:
            H[b] = H[p] + Dw[p] @ (HEAD[b] - HEAD[p])
            side = b[-1]
            Q = pose.q.get(b, Quaternion())
            kind = b[:-2]
            if kind == 'thigh' and side in pose.feet:
                f = pose.feet[side]
                pole = f.pole or (Quaternion((0, 0, 1), math.radians(f.yaw)) @ Vector((sgn(side) * 0.15, -1, 0)))
                K, A, h, reach = two_bone(H[b], f.pos, pole.normalized(), *LEG)
                REACH.append(reach)
                ik['leg' + side] = (frame_q(K - H[b], h) @ LEG_F0[side][0].transposed(),
                                    frame_q(A - K, h) @ LEG_F0[side][1].transposed(), f)
                Q = Dw[p].inverted() @ ik['leg' + side][0].to_quaternion()
            elif kind == 'calf' and 'leg' + side in ik:
                Q = Dw[p].inverted() @ ik['leg' + side][1].to_quaternion()
            elif kind == 'foot' and 'leg' + side in ik:
                f = ik['leg' + side][2]
                want = Quaternion((0, 0, 1), math.radians(f.yaw)) @ Quaternion((0, 1, 0), math.radians(f.roll)) @ rx(f.pitch)
                Q = Dw[p].inverted() @ want
            elif kind == 'toe' and 'leg' + side in ik:
                Q = rx(ik['leg' + side][2].toe)
            elif isinstance(Q, WorldAim):
                Q = aim_q(side, UARM_DIR[side], Dw[p].inverted() @ sidev(side, Q.d), Q.twist)
            elif isinstance(Q, ArmIK):
                a = Q
                tgt = H[a.anchor] + Dw[a.anchor] @ (sidev(side, a.target) - HEAD[a.anchor])
                pole = Dw['spine4'] @ sidev(side, a.pole)
                K, A, h, _ = two_bone(H[b], tgt, pole.normalized(), *ARML)
                du = (frame_q(K - H[b], h) @ ARM_F0[side][0].transposed()).to_quaternion()
                df = (frame_q(A - K, h) @ ARM_F0[side][1].transposed()).to_quaternion()
                df = df @ Quaternion(FARM_DIR[side], math.radians(sgn(side) * a.ftwist))
                ik['arm' + side] = df
                Q = Dw[p].inverted() @ du
            elif kind == 'farm' and 'arm' + side in ik:
                Q = Dw[p].inverted() @ ik['arm' + side]
            Dw[b] = Dw[p] @ Q
        local[b] = RREST[b].inverted() @ Q @ RREST[b]
    loc = RREST['pelvis'].inverted() @ pose.root
    return local, loc, H, Dw

def resolve(pose, bones_=None, drop_feet=True):
    """Bake IK/aims into plain parent-relative quaternions."""
    _, _, _, Dw = solve(pose)
    out = pose.copy()
    for b in (bones_ or ORDER):
        if PARENT[b] is not None:
            out.q[b] = Dw[PARENT[b]].inverted() @ Dw[b]
    if drop_feet:
        out.feet = {}
    return out

def resolve_aims(pose):
    sp = [k for k, v in pose.q.items() if isinstance(v, SPECIAL)]
    if not sp:
        return pose
    sp += [k.replace('uarm', 'farm') for k in sp if isinstance(pose.q[k], ArmIK)]
    return resolve(pose, sp, drop_feet=False)

def blend(a, b, u):
    a = resolve_aims(a); b = resolve_aims(b)
    if set(a.feet) != set(b.feet):
        ra, rb = resolve(a), resolve(b)
        a = a.copy(); b = b.copy()
        for s in set(a.feet) | set(b.feet):
            for k in (f'thigh.{s}', f'calf.{s}', f'foot.{s}', f'toe.{s}'):
                a.q[k] = ra.q[k]; b.q[k] = rb.q[k]
            a.feet.pop(s, None); b.feet.pop(s, None)
    out = Pose(root=a.root.lerp(b.root, u), rootq=slerp(a.rootq, b.rootq, u))
    for k in set(a.q) | set(b.q):
        out.q[k] = slerp(a.q.get(k, Quaternion()), b.q.get(k, Quaternion()), u)
    for s in a.feet:
        out.feet[s] = a.feet[s].lerp(b.feet[s], max(0.0, min(1.0, u)))   # no overshoot through the floor
    return out

# ---------------------------------------------------------------- easing / timelines
def ease(kind, u):
    u = max(0.0, min(1.0, u))
    if kind == 'linear':
        return u
    if kind == 'smooth':
        return u * u * (3 - 2 * u)
    if kind == 'in':
        return u * u * u
    if kind == 'in2':
        return u * u
    if kind == 'out':
        return 1 - (1 - u) ** 3
    if kind == 'snap':                      # very fast out, long settle
        return 1 - (1 - u) ** 5
    if kind == 'back':                      # overshoot then settle
        c1 = 1.7; c3 = c1 + 1
        return 1 + c3 * (u - 1) ** 3 + c1 * (u - 1) ** 2
    if kind == 'hold':
        return 0.0 if u < 1 else 1.0
    raise ValueError(kind)

def timeline(keys):
    """keys: [(t, pose, ease_into_this_key), ...] -> f(t) -> Pose. Repeat a pose to hold it."""
    keys = sorted(keys, key=lambda k: k[0])
    cache = {}
    def f(t):
        if t <= keys[0][0]:
            return keys[0][1]
        for i, ((t0, p0, _), (t1, p1, e)) in enumerate(zip(keys, keys[1:])):
            if t <= t1:
                if p0 is p1:
                    return p0
                return blend(p0, p1, ease(e, (t - t0) / max(t1 - t0, 1e-6)))
        return keys[-1][1]
    return f

def lagged(f, lags):
    """Follow-through: the listed (FK) bones sample the timeline `lag` seconds late."""
    def g(t):
        p = f(t).copy()
        for k, lag in lags.items():
            p.q[k] = resolve_aims(f(max(t - lag, 0))).q.get(k, Quaternion())
        return p
    return g

def shake(t, t0, t1, amp, hz=14):
    """Impact tremble that dies out between t0 and t1."""
    if t < t0 or t > t1:
        return 0.0
    u = (t - t0) / (t1 - t0)
    return amp * (1 - u) * math.sin(2 * math.pi * hz * (t - t0))

# ---------------------------------------------------------------- body-part recipes
def torso(p=0, r=0, y=0, w=(0.4, 0.2, 0.2, 0.2)):
    return {k: E(p * wi, r * wi, y * wi) for k, wi in zip(('spine', 'spine1', 'spine2', 'spine4'), w)}

def headq(p=0, r=0, y=0, neck=0.4):
    return {'neck': E(p * neck, r * neck, y * neck), 'head': E(p * (1 - neck), r * (1 - neck), y * (1 - neck))}

HANDS = {
    # thumb (base, mid, tip curl, across-palm); fingers index..pinky: (base, mid, tip curl, splay)
    'relaxed': dict(t=(8, 10, 10, 5), f=[(10, 16, 10, -3), (14, 20, 12, 0), (18, 24, 14, 3), (22, 28, 16, 6)]),
    'limp':    dict(t=(5, 10, 10, 5), f=[(18, 22, 12, -4), (22, 26, 14, 0), (26, 30, 16, 4), (30, 34, 18, 8)]),
    'flat':    dict(t=(0, 0, 0, 0), f=[(0, 0, 0, -2), (0, 0, 0, 0), (0, 0, 0, 2), (0, 0, 0, 4)]),
    'splay':   dict(t=(-5, -10, 0, 25), f=[(-10, 0, 0, -16), (-10, 0, 0, -5), (-10, 0, 0, 7), (-10, 0, 0, 18)]),
    'fist':    dict(t=(30, 30, 30, 45), f=[(80, 95, 60, 0), (85, 95, 60, 0), (85, 95, 60, 0), (85, 95, 60, 0)]),
    'point':   dict(t=(25, 25, 25, 40), f=[(-4, 0, 0, 0), (85, 95, 60, 0), (85, 95, 60, 0), (85, 95, 60, 0)]),
    'claw':    dict(t=(10, 20, 20, 20), f=[(10, 45, 35, -12), (10, 45, 35, -4), (10, 45, 35, 6), (10, 45, 35, 14)]),
}

def hand(side, shape='relaxed'):
    h = HANDS[shape]
    q = {}
    tc0, tc1, tc2, tac = h['t']
    q[f'f00.{side}'] = rx(-tac) @ ry(tc0)
    q[f'f01.{side}'] = ry(tc1)
    q[f'f02.{side}'] = ry(tc2)
    for i, (c0, c1, c2, sp) in enumerate(h['f'], start=1):
        q[f'f{i}0.{side}'] = rz(-sp) @ ry(c0)
        q[f'f{i}1.{side}'] = ry(c1)
        q[f'f{i}2.{side}'] = ry(c2)
    if side == 'R':
        q = {k: mirror(v) for k, v in q.items()}
    return q

def arm(side, aim=(0.25, 0.05, -1), twist=0, elbow=12, ftwist=0, flex=0, dev=0, shrug=0, cfwd=0, shape='relaxed',
        world=False, ik=None, anchor='spine4', pole=(0.3, -1, -0.3), swing=0):
    """aim = upper-arm direction (out, fwd, up) in the chest frame (world if world=True); twist = internal rotation of
    the upper arm (+ swings a bent forearm toward the belly); elbow = flex; ftwist = forearm roll; flex/dev = wrist
    (+flex toward the palm, +dev toward the thumb); shrug/cfwd = clavicle up/forward; ik = wrist target (out, fwd, up)
    in rest space carried by `anchor`, with the elbow toward `pole`; swing = forward swing about the shoulder axis."""
    q = {}
    q[f'clav.{side}'] = rz(-cfwd) @ ry(-shrug)
    q[f'farm.{side}'] = rz(-elbow) @ Quaternion(FARM_DIR['L'], math.radians(ftwist))
    q[f'hand.{side}'] = rz(-dev) @ ry(flex)
    if side == 'R':
        q = {k: mirror(v) for k, v in q.items()}
    if ik is not None:
        q[f'uarm.{side}'] = ArmIK(side, ik, anchor, pole, ftwist)
    elif world:
        q[f'uarm.{side}'] = WorldAim(side, aim, twist)
    else:   # swing: + carries the aimed arm forward about the shoulder's left-right axis
        q[f'uarm.{side}'] = rx(-swing) @ aim_q(side, UARM_DIR[side], sidev(side, aim), twist)
    q.update(hand(side, shape))
    return q

def legs_fk(side, hip=0, knee=0, foot=0, out=0, twist=0):
    """Airborne legs: hip flex (+ = thigh forward), knee bend, foot pitch (+ = toes down), abduction, thigh twist."""
    q = {f'thigh.{side}': rz(twist) @ ry(-out) @ rx(-hip), f'calf.{side}': rx(knee), f'foot.{side}': rx(foot),
         f'toe.{side}': Quaternion()}
    if side == 'R':
        q = {k: mirror(v) for k, v in q.items()}
    return q

def spun(p, yaw, pivot):
    """Whole pose (root and planted feet) turned by `yaw` deg about the vertical axis through `pivot`."""
    q = rz(yaw)
    out = p.copy()
    piv = Vector((pivot[0], pivot[1], 0))
    pel = HEAD['pelvis'] + p.root
    out.root = (piv + q @ (pel - piv)) - HEAD['pelvis']
    out.root.z = p.root.z
    out.rootq = q @ p.rootq
    out.feet = {}
    for s, f in p.feet.items():
        np_ = piv + q @ (f.pos - piv)
        np_.z = f.pos.z
        out.feet[s] = Foot(np_, f.pitch, f.yaw + yaw, f.roll, None if f.pole is None else q @ f.pole, f.toe)
    return out

def pelvis_ws(p):
    return HEAD['pelvis'] + p.root

# ================================================================ poses
# He floats in battle (RESEARCH.md: hovers, wind-blown idle), so every clip but the end of Faint is airborne: FK legs
# dangling with pointed toes, the hover baked into the pelvis height (shoes ~0.35 m off the floor).
HOVER = 0.42
AKIMBO = dict(shape='fist', flex=30, ftwist=60, ik=(0.19, -0.05, 0.88), anchor='pelvis', pole=(0.6, -1, 0.1))   # fist on hip

def legs(l=(20, 42, 50, 4, 10), r=(-4, 10, 45, 2, 4)):
    """Both legs FK: (hip flex, knee bend, toe point, abduction, turn-out) per side."""
    q = legs_fk('L', *l)
    q.update(legs_fk('R', *r))
    return q

FLOAT_LEGS = legs()                                        # left knee a little bent, toes pointed down

def idle_base():
    """Smug float: chest out, chin up, left fist on the hip, right arm loose, legs dangling."""
    p = Pose(root=(-0.02, 0.0, HOVER), rootq=E(p=-2, r=4, y=-8))
    p.set(FLOAT_LEGS)
    p.set(torso(p=-8, r=-8, y=10))
    p.set(headq(p=-13, r=7, y=-6))
    p.set(arm('L', **AKIMBO))
    p.set(arm('R', aim=(0.32, 0.1, -1), twist=15, elbow=22, flex=12, shape='relaxed'))
    return p

IDLE = idle_base()

def jojo_pose():
    """The JoJo pose (spr_flowery_pose) in mid-air: back arched and twisted, right hand splayed over the face, left arm
    flung out with splayed fingers, right knee drawn up across the straight left leg."""
    p = Pose(root=(0.03, 0.02, HOVER), rootq=E(r=-6, y=15))
    p.set(legs(l=(-4, 8, 55, 3, 4), r=(40, 78, 50, -14, -20)))
    p.set(torso(p=-20, r=-13, y=16))
    p.set(headq(p=-10, r=22, y=-26))
    p.set(arm('R', shape='splay', flex=-30, dev=20, ik=(0.06, 0.14, 1.15), anchor='head', pole=(1, 0, -0.15), ftwist=-60))
    p.set(arm('L', aim=(1, 0.25, -0.3), world=True, elbow=4, flex=-35, dev=10, shape='splay', shrug=8))
    return p

JOJO = jojo_pose()

# ================================================================ clips
CLIPS = {}
def clip(name, dur, loop=False):
    def deco(fn):
        CLIPS[name] = (dur, loop, fn)
        return fn
    return deco

def legs_add(p, hl=0, kl=0, hr=0, kr=0):
    """Additive leg swing (hip flex / knee bend deltas) on top of a pose's FK legs."""
    return p.add({'thigh.L': rx(-hl), 'calf.L': rx(kl), 'thigh.R': rx(-hr), 'calf.R': rx(kr)})

@clip('Idle', 1.6, loop=True)
def idle(t):
    """Floating idle: slow 4 cm bob, wind-blown sway at twice the rate, head, arms and legs trailing behind it."""
    tau = 2 * math.pi
    b = math.sin(tau * t / 1.6)
    bl = math.sin(tau * (t - 0.22) / 1.6)
    w = math.sin(tau * t / 0.8)
    wl = math.sin(tau * (t - 0.12) / 0.8)
    p = IDLE.copy()
    p.root = p.root + Vector((0.012 * math.cos(tau * t / 1.6), 0, 0.02 * b))
    p.rootq = p.rootq @ E(r=1.5 * w)
    p.add(torso(p=1.5 * bl, r=-2.5 * w, y=1.5 * wl))
    p.add(headq(p=-2.5 * bl, r=3.5 * wl, y=-1.5 * w))
    p.add({'clav.L': ry(-2 * bl), 'clav.R': mirror(ry(-2.5 * bl)), 'farm.R': mirror(rz(-7 * bl)),
           'hand.R': mirror(ry(12 * wl))})
    legs_add(p, hl=-5 * bl + 2 * wl, kl=6 * wl, hr=-4 * bl, kr=4 * math.sin(tau * (t - 0.3) / 0.8))
    return p

@clip('Walk_Loop', 1.2, loop=True)
def walk(t):
    """Slow forward flight: leaning in, legs trailing loose behind, right arm out like a glider wing, fist still on the
    hip, a smug side-to-side drift. No steps."""
    tau = 2 * math.pi
    s = math.sin(tau * t / 1.2)
    sl = math.sin(tau * (t - 0.2) / 1.2)
    b2 = math.sin(tau * t / 0.6)
    b2l = math.sin(tau * (t - 0.1) / 0.6)
    p = Pose(root=(0.03 * s, 0, HOVER - 0.21 + 0.015 * b2), rootq=E(p=16 + 2 * b2, r=-5 * s, y=4 * sl))
    p.set(legs(l=(-14 + 6 * sl, 38 + 8 * b2l, 58, 4, 6), r=(-24 - 6 * sl, 22 - 8 * b2l, 58, 3, 4)))
    p.set(torso(p=-6, r=3 * sl, y=-3 * s))
    p.set(headq(p=-18 - 1.5 * b2l, r=4 * sl, y=-4 * s))
    p.set(arm('L', **AKIMBO))
    p.set(arm('R', aim=(1, -0.2, -0.5 + 0.08 * b2l), elbow=22, flex=-14 + 10 * b2l, dev=6, twist=-10, shape='relaxed'))
    return p

@clip('Run_Loop', 0.5, loop=True)
def run(t):
    """Fast flight, Naruto-run style: body near horizontal, both arms stiff and straight back, legs stretched out
    behind and pressed together, head up, a small fast wobble."""
    tau = 2 * math.pi
    w = math.sin(tau * t / 0.25)
    wl = math.sin(tau * (t - 0.04) / 0.25)
    s = math.sin(tau * t / 0.5)
    p = Pose(root=(0.0, 0.0, -0.155 + 0.012 * w), rootq=E(p=66 + 1.5 * w, r=3 * s, y=2 * wl))
    p.set(legs(l=(-10 + 3 * s, 6, 62, -3, 0), r=(-10 - 3 * s, 6, 62, -3, 0)))
    p.set(torso(p=2, r=-2 * s))
    p.set(headq(p=-60 - 2 * wl, r=-2 * s, neck=0.5))
    for side in 'LR':
        p.set(arm(side, aim=(0.18, -1, 0.06 + 0.03 * wl), world=True, twist=-80, elbow=3, flex=-8, shrug=4,
                  cfwd=-12, shape='flat'))
    return p

# ---------------------------------------------------------------- Attack_Physical: Jarona, in the air
def jarona():
    I0 = idle(0)
    DX = 0.62
    wind = Pose(root=(0.02, 0.06, HOVER + 0.04), rootq=E(p=-4, y=-28))
    wind.set(legs(l=(45, 80, 45, 5, 6), r=(8, 35, 50, 3, 4)))
    wind.set(torso(p=6, y=-18)); wind.set(headq(p=-4, y=38))
    wind.set(arm('R', aim=(0.35, -0.55, -0.55), twist=40, elbow=125, shape='fist'))
    wind.set(arm('L', aim=(0.25, 0.85, -0.15), twist=-30, elbow=85, shape='fist'))
    dash = wind.copy()                                  # flash-dash: zips forward, legs streaming behind
    dash.root = Vector((0.0, -DX, HOVER + 0.02)); dash.rootq = E(p=22, y=-22)
    dash.set(legs(l=(-10, 40, 55, 3, 4), r=(-25, 25, 55, 3, 4))); dash.set(torso(p=10, y=-14))
    pr = Pose(root=(0.0, -DX - 0.02, HOVER), rootq=E(p=10, y=26))
    pr.set(legs(l=(30, 55, 45, 4, 6), r=(-15, 30, 50, 3, 4)))
    pr.set(torso(p=6, y=22)); pr.set(headq(p=-6, y=-42))
    pr.set(arm('R', aim=(0.02, 1, 0.12), world=True, twist=-90, elbow=0, shape='fist', shrug=6, cfwd=18))
    pr.set(arm('L', aim=(0.4, -0.45, -0.6), twist=40, elbow=125, shape='fist'))
    pl = Pose(root=(0.0, -DX - 0.06, HOVER), rootq=E(p=10, y=-22))
    pl.set(legs(l=(-15, 30, 50, 3, 4), r=(30, 55, 45, 4, 6)))
    pl.set(torso(p=6, y=-22)); pl.set(headq(p=-6, y=40))
    pl.set(arm('L', aim=(0.02, 1, 0.12), world=True, twist=-90, elbow=0, shape='fist', shrug=6, cfwd=18))
    pl.set(arm('R', aim=(0.4, -0.45, -0.6), twist=40, elbow=125, shape='fist'))
    crouch = Pose(root=(0.0, -DX, HOVER - 0.04), rootq=E(p=12))      # mid-air tuck, loading the kick
    crouch.set(legs(l=(70, 110, 40, 6, 6), r=(65, 105, 40, 6, 6)))
    crouch.set(torso(p=10)); crouch.set(headq(p=-14))
    for s in 'LR':
        crouch.set(arm(s, aim=(0.35, -0.6, -0.7), elbow=30, shape='fist'))
    def air(t_root, pitch, kick, tuck, arms):
        p = Pose(root=(t_root[0], t_root[1], t_root[2] + HOVER), rootq=E(p=pitch))
        p.set(legs_fk('R', hip=kick[0], knee=kick[1], foot=40)); p.set(legs_fk('L', hip=tuck[0], knee=tuck[1], foot=40))
        p.set(torso(p=-6)); p.set(headq(p=-10))
        for s in 'LR':
            p.set(arm(s, aim=arms, elbow=25, shape='fist'))
        return p
    k1 = air((0, -DX + 0.05, 0.06), -55, (150, 0), (30, 70), (0.5, -0.5, -0.7))     # flash kick: right leg slices up
    k2 = air((0, -DX * 0.62, 0.30), -150, (115, 10), (95, 120), (0.95, 0.1, 0.1))
    k3 = air((0, -DX * 0.32, 0.26), -235, (125, 140), (120, 140), (0.35, 0.8, -0.5))   # tucked, hugging the shins
    k4 = air((0, -0.08, 0.08), -320, (60, 85), (50, 75), (0.9, 0.2, 0.2))
    recover = Pose(root=(0.0, 0.0, HOVER + 0.02), rootq=E(p=8))
    recover.set(legs(l=(30, 60, 45, 5, 6), r=(15, 40, 45, 4, 4)))
    recover.set(torso(p=8)); recover.set(headq(p=-14))
    for s in 'LR':
        recover.set(arm(s, aim=(1, 0.2, 0.05), elbow=15, shape='splay'))
    keys = [(0.00, I0, 'linear'), (0.16, wind, 'out'), (0.24, wind, 'hold'), (0.31, dash, 'in2'), (0.36, pr, 'snap'),
            (0.42, pr, 'hold'), (0.48, pl, 'snap'), (0.54, pl, 'hold'), (0.61, crouch, 'smooth'), (0.67, k1, 'out'),
            (0.75, k2, 'linear'), (0.81, k3, 'linear'), (0.87, k4, 'linear'), (0.94, recover, 'out'),
            (1.10, JOJO, 'back'), (1.32, JOJO, 'hold'), (1.55, I0, 'smooth')]
    return timeline(keys)

_jarona = jarona()
@clip('Attack_Physical', 1.55)
def attack_physical(t):
    p = _jarona(t)
    tr = shake(t, 0.17, 0.25, 1.6, 22)                 # charging tremble before the flash
    if tr:
        p = p.copy(); p.add(torso(r=tr))
    return p

# ---------------------------------------------------------------- Attack_Special: mid-air pirouette into "Take that!"
def take_that():
    I0 = idle(0)
    prep = Pose(root=(0.0, 0.0, HOVER + 0.06), rootq=E(p=-2))
    prep.set(legs(l=(55, 115, 50, 30, 35), r=(0, 0, 60, 0, 0)))          # passe: left toe at the right knee
    prep.set(torso(p=-4)); prep.set(headq(p=-14))
    for s in 'LR':
        prep.set(arm(s, aim=(0.4, 0.3, 0.95), elbow=42, twist=-35, flex=-10, shape='relaxed'))     # ballet arms overhead
    lunge = Pose(root=(0.0, -0.12, HOVER + 0.02), rootq=E(p=10, y=20))
    lunge.set(legs(l=(-30, 30, 55, 4, 8), r=(65, 75, 35, 4, 0)))
    lunge.set(torso(p=12, y=16)); lunge.set(headq(p=-8, y=-30, r=-4))
    lunge.set(arm('R', aim=(0.0, 1, 0.16), world=True, twist=-70, elbow=0, flex=-8, shape='point', shrug=8, cfwd=22))
    lunge.set(arm('L', aim=(0.45, -0.3, -0.85), twist=30, elbow=95, shape='fist'))
    return I0, prep, lunge

_tt = take_that()
@clip('Attack_Special', 1.3)
def attack_special(t):
    I0, prep, lunge = _tt
    spin_t0, spin_t1 = 0.12, 0.5
    if t < spin_t0:
        p = blend(I0, prep, ease('out', t / spin_t0))
    elif t < spin_t1:
        u = (t - spin_t0) / (spin_t1 - spin_t0)
        p = prep.copy()                                  # spins to his right about his own axis, ends facing front
        p.rootq = rz(-360 * ease('smooth', u)) @ prep.rootq
    elif t < 0.6:
        p = blend(prep, lunge, ease('back', (t - spin_t1) / 0.1))
    elif t < 0.95:
        p = resolve_aims(lunge).copy()
        tr = shake(t, 0.6, 0.85, 1.4, 16)
        p.add({'uarm.R': mirror(rz(-tr))}); p.add(torso(p=tr * 0.5))
    else:
        p = blend(lunge, I0, ease('smooth', (t - 0.95) / 0.35))
    return p

# ---------------------------------------------------------------- Roar: hair flip into the JoJo pose
def roar():
    I0 = idle(0)
    reach = IDLE.copy()
    reach.set(headq(p=6, r=10, y=-10))
    reach.set(arm('R', shape='claw', flex=-25, ik=(0.05, 0.10, 1.26), anchor='head', pole=(1, 0.2, -0.2), ftwist=-40))
    flip = IDLE.copy()
    flip.set(torso(p=-14, r=-10, y=14)); flip.set(headq(p=-30, r=16, y=-26))
    flip.set(arm('R', shape='claw', flex=-15, ik=(0.13, -0.02, 1.37), anchor='head', pole=(1, -0.2, 0.3), ftwist=-40))
    flip.set(legs(l=(20, 45, 55, 4, 10), r=(4, 15, 50, 2, 4)))
    fling = IDLE.copy()
    fling.set(torso(p=-10, r=-8, y=10)); fling.set(headq(p=-6, r=-4, y=-6))
    fling.set(arm('R', aim=(1, 0.15, 0.55), elbow=12, flex=-20, shape='splay'))
    keys = [(0.0, I0, 'linear'), (0.16, reach, 'smooth'), (0.30, flip, 'out'), (0.40, fling, 'smooth'),
            (0.52, JOJO, 'back'), (1.30, JOJO, 'hold'), (1.66, I0, 'smooth')]
    return timeline(keys)

_roar = roar()
@clip('Roar', 1.66)
def roar_clip(t):
    p = _roar(t)
    if 0.55 < t < 1.3:                                  # menacing breathe + hover drift while holding
        u = (t - 0.55) / 0.75
        b = math.sin(math.pi * u) * math.sin(2 * math.pi * 2 * u)
        p = p.copy(); p.add(torso(p=-1.2 * b)); p.add(headq(r=1.5 * b))
        p.root = p.root + Vector((0, 0, 0.012 * b))
    return p

# ---------------------------------------------------------------- Hurt: knocked back in the air
def hurt():
    I0 = idle(0)
    hit = IDLE.copy()
    hit.root = IDLE.root + Vector((0.0, 0.12, 0.06))
    hit.rootq = E(p=-14, r=4, y=-4)
    hit.set(legs(l=(50, 35, 30, 6, 6), r=(35, 20, 35, 4, 4)))
    hit.set(torso(p=-14, r=4)); hit.set(headq(p=-26, r=-8, y=10))
    hit.set(arm('L', aim=(0.85, -0.1, 0.35), elbow=35, flex=-25, shape='splay'))
    hit.set(arm('R', aim=(0.85, -0.2, 0.15), elbow=30, flex=-25, shape='splay'))
    ugh = IDLE.copy()
    ugh.root = IDLE.root + Vector((0.0, 0.04, 0.01))
    ugh.rootq = E(p=4, r=3, y=-6); ugh.set(torso(p=10, r=-4)); ugh.set(headq(p=12, y=-18))
    ugh.set(legs(l=(35, 75, 45, 5, 6), r=(20, 55, 45, 4, 4)))
    ugh.set(arm('L', aim=(0.3, 0.05, -1), elbow=35, twist=20, shape='fist', shrug=12))
    ugh.set(arm('R', aim=(0.3, 0.05, -1), elbow=35, twist=20, shape='fist', shrug=12))
    ugh2 = ugh.copy(); ugh2.set(headq(p=10, y=18))
    keys = [(0.0, I0, 'linear'), (0.06, hit, 'snap'), (0.15, hit, 'hold'), (0.25, ugh, 'smooth'),
            (0.32, ugh2, 'smooth'), (0.5, I0, 'smooth')]
    return timeline(keys)

_hurt = hurt()
@clip('Hurt', 0.5)
def hurt_clip(t):
    return _hurt(t)

# ---------------------------------------------------------------- Faint: swoon in the air, lose lift, land on his back
def faint():
    I0 = idle(0)
    gut = IDLE.copy()
    gut.root = IDLE.root + Vector((0, 0.05, 0.0))
    gut.rootq = E(p=8, r=2, y=-8)
    gut.set(legs(l=(50, 90, 40, 5, 6), r=(35, 70, 40, 4, 4)))
    gut.set(torso(p=16, r=-4)); gut.set(headq(p=14, r=-6))
    gut.set(arm('R', shape='relaxed', flex=30, ik=(0.03, 0.15, 0.93), anchor='spine', pole=(0.8, -0.3, -0.5)))
    gut.set(arm('L', aim=(0.7, 0.2, -0.6), elbow=30, flex=-20, shape='splay'))
    swoon = gut.copy()
    swoon.root = IDLE.root + Vector((0, 0.06, 0.03))
    swoon.rootq = E(p=-8, r=-4, y=-4)
    swoon.set(legs(l=(0, 12, 45, 3, 4), r=(-4, 6, 45, 2, 2)))
    swoon.set(torso(p=-16, r=8, y=-6)); swoon.set(headq(p=-30, r=-14, y=8))
    swoon.set(arm('L', shape='limp', flex=-20, ik=(0.10, 0.09, 1.24), anchor='head', pole=(1, 0, 0), ftwist=-60))
    return I0, gut, swoon

_faint = faint()
FALL_PIVOT = Vector((0, HEEL['L'].y, HEEL['L'].z))

def fall_pose(theta, flop=0.0, settle=0.0, bounce=0.0):
    """On the floor, tipped back by theta deg about his heels (heels planted, IK); lying flat at 90.
    flop 0..1: swoon arms -> arms splayed on the floor; settle 0..1: left knee drawn up, toes roll out, head lolls."""
    q = rx(-theta)
    pel = HEAD['pelvis']
    newpel = FALL_PIVOT + q @ (pel + Vector((0, 0, -0.035)) - FALL_PIVOT)
    lift = 0.065 * smooth(theta / 90) + bounce
    feet = {}
    for s in 'LR':
        pole = q @ Vector((sgn(s) * 0.3, -1, 0))
        if s == 'L':
            f0 = foot_roll(s, out=0.045, pitch=-theta, wpole=pole)
            f1 = foot_roll(s, out=0.07, fwd=-0.22, up=0.0, pitch=-14, yaw=10, wpole=Vector((0.3, 0, 1)))
            f = f0.lerp(f1, smooth(settle)).moved(Vector((0, 0, 0.035 * math.sin(math.pi * settle)))) if settle > 0 else f0
        else:
            f = foot_roll(s, out=0.045 + 0.03 * settle, pitch=-theta, roll=20 * settle, wpole=pole)
        feet[s] = f
    base = Pose(root=newpel - pel + Vector((0, 0, lift)), rootq=q @ E(p=-3), feet=feet)
    base.set(arm('R', shape='relaxed', flex=40, ik=(0.06, 0.14, 0.92), anchor='spine', pole=(0.8, -0.2, -0.6)))
    sw = base.copy()
    k = 1 - smooth((theta - 50) / 40)                  # head stops tipping back as he meets the floor
    sw.set(torso(p=-10 * k, r=6, y=-4)); sw.set(headq(p=-26 * k + 12 * (1 - k), r=-12, y=8))
    sw.set(arm('L', shape='limp', flex=-20, ik=(0.10, 0.09, 1.24), anchor='head', pole=(1, 0, 0), ftwist=-60))
    fl = base.copy()
    fl.set(torso(p=-4 * settle, r=3 * settle)); fl.set(headq(p=12 + 4 * settle, r=-4 * settle, y=-26 * settle - 6))
    fl.set(arm('L', aim=(1, -0.5, 0.0), world=True, elbow=25 + 10 * settle, twist=80, flex=-15, shape='limp'))
    return blend(sw, fl, flop) if flop > 0 else sw

LANDED = resolve(fall_pose(90))                        # the touchdown pose as plain FK, to fall into from the air

@clip('Faint', 1.5)
def faint_clip(t):
    """Gut-clutch in the air, back-of-hand-to-forehead swoon, then his lift gives out: he tips back and drops,
    thuds onto his back and stays down."""
    I0, gut, swoon = _faint
    if t < 0.14:
        return blend(I0, gut, ease('snap', t / 0.14))
    if t < 0.42:
        return blend(gut, swoon, ease('smooth', (t - 0.14) / 0.28))
    if t < 0.90:
        return blend(swoon, LANDED, ease('in2', (t - 0.42) / 0.48))
    if t < 1.04:                                    # thud: bounce up a little, arms fling out
        u = (t - 0.90) / 0.14
        return fall_pose(90 - 5 * math.sin(math.pi * u), flop=ease('out', u), bounce=0.02 * math.sin(math.pi * u))
    return fall_pose(90, flop=1, settle=ease('smooth', (t - 1.04) / 0.36))
if TEST:   # --test: a 'Test' clip that steps through the key poses one per second (for tuning with flowery-sheets.py)
    LAB = [IDLE, JOJO, _tt[1], _tt[2], _faint[1], _faint[2], fall_pose(90, 1, 1), walk(0), run(0)]
    @clip('Test', len(LAB) - 1)
    def _test(t):
        return LAB[min(int(round(t)), len(LAB) - 1)]
# ---------------------------------------------------------------- face (shape keys; eyes stay closed, he's smug)
MESH = next(o for o in bpy.data.objects if o.type == 'MESH' and o.data.shape_keys)
KEYS = MESH.data.shape_keys
SMUG = {'SmirkR': 1.0, 'Smile': 0.35, 'BrowOuterUp': 0.25}
SHOUT = {'AA': 1.0, 'BrowInnerDown': 0.6}
FACE = {   # clip -> [(t, {shape: weight})]; '.L/.R' pairs can be named without the suffix
    'Idle': [(0, SMUG)],
    'Walk_Loop': [(0, {'SmirkR': 1.0, 'Smile': 0.45, 'BrowOuterUp': 0.3})],
    'Run_Loop': [(0, {'Grin': 0.9, 'BrowInnerDown': 0.45})],
    'Attack_Physical': [(0, SMUG), (0.14, {'Frown': 0.3, 'BrowInnerDown': 0.9}), (0.24, {'Frown': 0.3, 'BrowInnerDown': 0.9}),
                        (0.30, SHOUT), (0.55, SHOUT), (0.66, {'AA': 0.6, 'BrowInnerDown': 0.3}), (0.95, {'AA': 0.4}),
                        (1.08, {'Grin': 1.0, 'BrowInnerDown': 0.4}), (1.32, {'Grin': 1.0, 'BrowInnerDown': 0.4}), (1.55, SMUG)],
    'Attack_Special': [(0, SMUG), (0.12, {'Smile': 1.0, ':3': 0.4}), (0.48, {'Smile': 1.0, ':3': 0.4}),
                       (0.56, SHOUT), (0.95, SHOUT), (1.3, SMUG)],
    'Roar': [(0, SMUG), (0.16, {':3': 0.8, 'Smile': 0.5}), (0.4, {':3': 0.8, 'Smile': 0.5}),
             (0.52, {'Grin': 1.0, 'BrowInnerDown': 0.5}), (1.3, {'Grin': 1.0, 'BrowInnerDown': 0.5}), (1.66, SMUG)],
    'Hurt': [(0, SMUG), (0.05, {'OO': 1.0, 'BrowInnerUp': 1.0}), (0.15, {'OO': 1.0, 'BrowInnerUp': 1.0}),
             (0.25, {'Frown': 1.0, 'BrowInnerDown': 1.0}), (0.38, {'Frown': 1.0, 'BrowInnerDown': 1.0}), (0.5, SMUG)],
    'Faint': [(0, SMUG), (0.1, {'OO': 0.9, 'BrowInnerUp': 1.0}), (0.3, {'AA': 0.35, 'BrowInnerUp': 1.0}),
              (0.9, {'AA': 0.35, 'BrowInnerUp': 1.0}), (1.05, {'OO': 0.5, 'BrowInnerUp': 0.8}),
              (1.3, {'Frown': 0.5, 'U': 0.3, 'BrowInnerUp': 0.6})],
}

def face_at(keys, t):
    def expand(d):
        out = {}
        for k, v in d.items():
            if k in KEYS.key_blocks:
                out[k] = v
            else:
                out[k + '.L'] = v; out[k + '.R'] = v
        return out
    if t <= keys[0][0] or len(keys) == 1:
        return expand(keys[0][1])
    for (t0, a), (t1, b) in zip(keys, keys[1:]):
        if t <= t1:
            u = smooth((t - t0) / (t1 - t0)); a, b = expand(a), expand(b)
            return {k: a.get(k, 0) * (1 - u) + b.get(k, 0) * u for k in set(a) | set(b)}
    return expand(keys[-1][1])
# ---------------------------------------------------------------- bake + export
def bake(name, dur, loop, fn):
    n = max(1, int(round(dur * FPS)))
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    ad = ARM.animation_data or ARM.animation_data_create()
    ad.action = act
    pbs = {k: ARM.pose.bones[v] for k, v in B.items()}
    for pb in pbs.values():
        pb.rotation_mode = 'QUATERNION'
    prev = {}
    del REACH[:]
    for f in range(n + 1):
        t = 0.0 if (loop and f == n) else f / FPS
        local, loc, _, _ = solve(fn(t))
        for k, pb in pbs.items():
            q = local[k].normalized()
            if k in prev and prev[k].dot(q) < 0:
                q.negate()
            prev[k] = q
            pb.rotation_quaternion = q
            pb.keyframe_insert('rotation_quaternion', frame=f, group=pb.name)
        pbs['pelvis'].location = loc
        pbs['pelvis'].keyframe_insert('location', frame=f, group=pbs['pelvis'].name)
    tracks = [(ad, act)]
    if name in FACE:                                   # same-named NLA track on the shape keys -> merged into the clip
        fact = bpy.data.actions.new(name + '_face')
        fact.use_fake_user = True
        kad = KEYS.animation_data or KEYS.animation_data_create()
        kad.action = fact
        names = [kb.name for kb in KEYS.key_blocks if kb.name != 'Basis']
        for f in range(n + 1):
            t = 0.0 if (loop and f == n) else f / FPS
            w = face_at(FACE[name], t)
            for kn in names:
                kb = KEYS.key_blocks[kn]
                kb.value = w.get(kn, 0.0)
                kb.keyframe_insert('value', frame=f)
        tracks.append((kad, fact))
    for adata, a in tracks:
        for fc in a.fcurves:
            for kp in fc.keyframe_points:
                kp.interpolation = 'LINEAR'
        a.use_frame_range = True
        a.frame_start, a.frame_end = 0, n
        tr = adata.nla_tracks.new()
        tr.name = name
        tr.strips.new(name, 0, a)
        tr.mute = True
        adata.action = None
    print('CLIP %-16s %5.2fs %3d frames  max leg reach %.3f' % (name, n / FPS, n + 1, max(REACH) if REACH else 0))

for name, (dur, loop, fn) in CLIPS.items():
    if ONLY and name not in ONLY.split(','):
        continue
    bake(name, dur, loop, fn)

for pb in ARM.pose.bones:
    pb.rotation_quaternion = (1, 0, 0, 0)
    pb.location = (0, 0, 0)
for kb in KEYS.key_blocks:
    kb.value = 0.0

bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_animations=True, export_animation_mode='NLA_TRACKS',
                          export_skins=True, export_morph=True, export_force_sampling=True, export_frame_step=1,
                          export_anim_slide_to_zero=False, export_reset_pose_bones=True, export_optimize_animation_size=False)
print('WROTE', OUT, os.path.getsize(OUT))
