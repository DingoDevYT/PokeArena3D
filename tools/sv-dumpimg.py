# Debug: save a rip's colour-ish images (alb/ao/lym) as small PNGs: -- <outdir> <name filter>
import bpy, sys, os
out, flt = sys.argv[sys.argv.index('--') + 1:][:2]
os.makedirs(out, exist_ok=True)
for img in bpy.data.images:
    n = img.name.lower()
    if flt in n and any(k in n for k in ('_alb', '_ao', '_lym')) and img.size[0]:
        c = img.copy(); c.scale(192, 192)
        c.filepath_raw = os.path.join(out, img.name.replace('.png', '').replace('.', '_') + '.png'); c.file_format = 'PNG'; c.save()
        print('saved', c.filepath_raw)
