# Builds the photographic configurator assets for one room:
# base photo (desktop + mobile), region map (R = region id, G = coverage) and
# room.json with, per region, the homography image(px in 1344x752 space) -> slab (meters).
# Usage: python3 -I room/build.py kitchen   (from omg-concept)
import json, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOMS = json.load(open('room/rooms.json'))
name = sys.argv[1]
R = ROOMS[name]
SRC_W, SRC_H = 1344, 752

def homography(img_pts, world_pts):
    A = []
    for (x, y), (u, v) in zip(img_pts, world_pts):
        A.append([x, y, 1, 0, 0, 0, -u * x, -u * y, -u])
        A.append([0, 0, 0, x, y, 1, -v * x, -v * y, -v])
    _, _, vt = np.linalg.svd(np.array(A, float))
    H = vt[-1].reshape(3, 3)
    return (H / H[2, 2]).tolist()

base = Image.open(R['hires']).convert('RGB')
out = {'name': name, 'src': [SRC_W, SRC_H], 'zones': R['zones'], 'regions': []}
SS = 4  # supersampling for the coverage edge
mw, mh = SRC_W * SS, SRC_H * SS
ids = Image.new('L', (mw, mh), 0)
d = ImageDraw.Draw(ids)
for i, reg in enumerate(R['regions'], start=1):
    poly = [(x * SS, y * SS) for x, y in reg['poly']]
    d.polygon(poly, fill=i)
    for hole in reg.get('holes', []):
        d.polygon([(x * SS, y * SS) for x, y in hole], fill=0)
    out['regions'].append({'id': i, 'zone': reg['zone'], 'H': homography(reg['img'], reg['world'])})

# region map at the web resolution
for tag, W in (('d', 2560), ('m', 1440)):
    H = round(W * SRC_H / SRC_W)
    idmap = ids.resize((W, H), Image.NEAREST)
    cov = ids.point(lambda v: 255 if v else 0).resize((W, H), Image.BOX)
    rmap = Image.merge('RGB', (idmap.point(lambda v: v * 16), cov, Image.new('L', (W, H), 0)))
    rmap.save(f'assets/rooms/{name}-regions-{tag}.png', optimize=True)
    base.resize((W, H), Image.LANCZOS).save(f'assets/rooms/{name}-{tag}.jpg', quality=86, optimize=True, progressive=True)

# per-region white reference (95th percentile luminance of the neutral stone)
lum = np.asarray(base.resize((SRC_W, SRC_H), Image.LANCZOS).convert('L'), float) / 255
idsmall = np.asarray(ids.resize((SRC_W, SRC_H), Image.NEAREST))
for reg in out['regions']:
    px = lum[idsmall == reg['id']]
    # one white reference for the stone (keeps shadow sides darker), the floor's own mid-tone
    spec = R['regions'][reg['id'] - 1].get('ref', 'p50' if reg['zone'] == 'pavimento' else 0.9)
    reg['ref'] = round(float(np.percentile(px, int(spec[1:]))), 3) if isinstance(spec, str) and px.size else float(spec)
json.dump(out, open(f'assets/rooms/{name}.json', 'w'))
print(name, [(r['id'], r['zone'], r['ref']) for r in out['regions']])
