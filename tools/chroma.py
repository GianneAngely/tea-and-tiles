# Chroma-key a #00FF00 background to alpha with despill. usage: chroma.py in.jpg out.png
import sys
import numpy as np
from PIL import Image, ImageFilter
im = np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(np.float32)
r, g, b = im[..., 0], im[..., 1], im[..., 2]
greenness = g - np.maximum(r, b)            # how much greener than other channels
a = 1.0 - np.clip((greenness - 25) / 70, 0, 1)  # 0 = background
# despill: clamp green to max(r,b) where it dominates
g2 = np.where(g > np.maximum(r, b), np.maximum(r, b) + (g - np.maximum(r, b)) * 0.15, g)
out = np.dstack([r, g2, b, a * 255]).clip(0, 255).astype(np.uint8)
img = Image.fromarray(out, 'RGBA')
# soften alpha edge 1px
al = img.getchannel('A').filter(ImageFilter.GaussianBlur(0.6))
img.putalpha(al)
img.save(sys.argv[2])
