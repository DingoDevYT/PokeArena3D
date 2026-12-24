# Blender (3.2) side of tools/avatar/convert-lgpe.mjs: one Let's Go .gfbmdl -> GLB, with PokeSolo's own patched
# io_gfbmdl importer (the same steps as PokeSolo's conv.py, but every path comes in as an argument).
#   blender --background --factory-startup --disable-autoexec --python tools/avatar/convert-lgpe.py -- \
#     <model.gfbmdl> <out.glb> <PokeSolo gfbmdl tools dir (holds io_gfbmdl/ and pylibs/)>
# The textures are read from PNG files beside the .gfbmdl (convert-lgpe.mjs decodes the DDS into a work folder first).
import bpy, sys, os, traceback

argv = sys.argv[sys.argv.index("--") + 1:]
src, dst, addon = argv[0], argv[1], argv[2]
sys.path.insert(0, os.path.join(addon, "pylibs"))
sys.path.insert(0, addon)
bpy.ops.wm.read_factory_settings(use_empty=True)

import io_gfbmdl
io_gfbmdl.register()
from io_gfbmdl.import_model import ImportModel

# The operator's execute() returns None instead of {'FINISHED'}; call the loader directly with a stand-in operator.
# load() joins directory + file name with no separator, so the directory keeps its trailing separator.
class F:
    def __init__(self, n): self.name = n

class Shim:
    filepath = src
    files = [F(os.path.basename(src))]
    directory = os.path.dirname(src) + os.sep
    def report(self, *a, **k): print("REPORT", a)

try:
    ImportModel.load(Shim(), bpy.context)
except Exception as e:
    traceback.print_exc(); print("IMPORT FAILED:", e); sys.exit(3)

objs = list(bpy.data.objects)
meshes = [o for o in objs if o.type == 'MESH']
arms = [o for o in objs if o.type == 'ARMATURE']
print("RESULT meshes=%d armatures=%d bones=%d verts=%d polys=%d" % (
    len(meshes), len(arms), sum(len(a.data.bones) for a in arms),
    sum(len(o.data.vertices) for o in meshes), sum(len(o.data.polygons) for o in meshes)))
# export_extras carries the gfbmdl material record (Material["gfb"]) through to glTF material.extras
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_extras=True)
print("EXPORTED", os.path.getsize(dst) if os.path.exists(dst) else "MISSING")
