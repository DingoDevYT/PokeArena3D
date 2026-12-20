# Flowery (DELTARUNE) Garry's Mod playermodel -> GLB, through the SourceIO add-on.
#   set BLENDER_USER_SCRIPTS=<folder holding addons/SourceIO>
#   blender --background --factory-startup --python tools/flowery-convert.py -- <flowery.mdl> <out.glb>
# The .mdl's addon root (with materials/) is scanned for its VMT/VTF textures. Each material's first image texture is
# wired straight into a Principled BSDF so the glTF exporter carries it (SourceIO builds its own shader groups).
import os
import sys

import addon_utils
import bpy

mdl, out = sys.argv[sys.argv.index('--') + 1:][:2]
addon_utils.enable('SourceIO', default_set=True)
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

bpy.ops.sourceio.mdl(filepath=mdl, directory=os.path.dirname(mdl) + os.sep, files=[{'name': os.path.basename(mdl)}])

for m in bpy.data.materials:
    if not m.use_nodes:
        continue
    nt = m.node_tree
    img = next((n for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image), None)
    if not img:
        continue
    out_node = next((n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'), None) or nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(img.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(bsdf.outputs['BSDF'], out_node.inputs['Surface'])
    img.image.pack()

# SourceIO leaves its VTF images empty here: the sheets are decoded by tools/vtf2png.mjs and bound by material name
print('OBJECTS', [(o.name, o.type, len(o.data.bones) if o.type == 'ARMATURE' else '') for o in bpy.data.objects])
print('MATERIALS', [(m.name, [n.image.name for n in m.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image]) for m in bpy.data.materials if m.use_nodes])
print('ACTIONS', [a.name for a in bpy.data.actions])
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animations=True, export_skins=True)
print('WROTE', out, os.path.getsize(out))
