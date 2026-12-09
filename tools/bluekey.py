# Cut a Flow 2-panel sheet on flat blue into two RGBA sprites (left = idle, right = happy), same scale and same
# canvas height, cushion bottoms aligned. usage: bluekey.py sheet.jpg out_idle.png out_happy.png
import sys
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage
im = np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(np.float32)
r, g, b = im[..., 0], im[..., 1], im[..., 2]
# key colour from the border
bd = np.concatenate([im[:8].reshape(-1, 3), im[-8:].reshape(-1, 3), im[:, :8].reshape(-1, 3), im[:, -8:].reshape(-1, 3)])
kr, kg, kb = np.median(bd, 0)
blue = b - np.maximum(r, g)  # background ~ +200, art far lower
kblue = kb - max(kr, kg)
a = np.clip((kblue * 0.78 - blue) / (kblue * 0.42), 0, 1)
# keep only big blobs (drop speckles), fill holes inside the art
solid = a > 0.5
lab, n = ndimage.label(solid)
sizes = ndimage.sum(solid, lab, range(1, n + 1))
keep = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s > 20000])
# (no hole fill: pockets between arms and head are background)
near = ndimage.binary_dilation(keep, iterations=3)
a = np.where(keep, np.maximum(a, 1.0 * ndimage.binary_erosion(keep, iterations=2)), np.where(near, a, 0))
# despill: edge pixels lose the blue cast
spill = np.clip(b - np.maximum(r, g), 0, None) * (1 - a)
b2 = np.where(a < 1, np.minimum(b - spill * 0.85, np.maximum(r, g) * 1.05 + 6), b)
rgba = np.dstack([r, g, np.clip(b2, 0, 255), a * 255]).clip(0, 255).astype(np.uint8)
H, W = a.shape
cols = np.where((a > 0.5).any(0))[0]
# split at the widest empty column gap
gaps = np.diff(cols)
k = np.argmax(gaps)
mid = (cols[k] + cols[k + 1]) // 2
rows = np.where((a > 0.5).any(1))[0]
top, bot = rows.min() - 6, rows.max() + 6
out = []
for x0, x1 in ((0, mid), (mid, W)):
    sub = a[:, x0:x1] > 0.5
    cs = np.where(sub.any(0))[0]
    out.append(Image.fromarray(rgba[top:bot, x0 + cs.min() - 6:x0 + cs.max() + 7], 'RGBA'))
for o, p in zip(out, sys.argv[2:4]):
    al = o.getchannel('A').filter(ImageFilter.GaussianBlur(0.5))
    o.putalpha(al)
    o.save(p)
    print(p, o.size)
