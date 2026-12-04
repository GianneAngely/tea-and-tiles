# Extract CJK glyph outlines (Noto Serif TC, SIL OFL) into SVG paths normalised to a 0..100 box.
import json, sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
chars = "一二三四五六七八九萬東南西北中發梅蘭菊竹春夏秋冬"
out = {}
for weight in ["Black", "Bold"]:
    f = TTFont(f"tools/fontsrc/NotoSerifTC-{weight}.otf")
    cmap = f.getBestCmap(); gs = f.getGlyphSet()
    for ch in chars:
        g = gs[cmap[ord(ch)]]
        bp = BoundsPen(gs); g.draw(bp); x0,y0,x1,y1 = bp.bounds
        w, h = x1-x0, y1-y0; s = 100/max(w,h)
        # center in 100x100, flip y
        ox = (100 - w*s)/2; oy = (100 - h*s)/2
        sp = SVGPathPen(gs, ntos=lambda v: ("%.1f" % v).rstrip('0').rstrip('.'))
        tp = TransformPen(sp, (s, 0, 0, -s, ox - x0*s, oy + y1*s))
        g.draw(tp)
        out[f"{weight}:{ch}"] = {"d": sp.getCommands(), "w": round(w*s,1), "h": round(h*s,1)}
open("src/render/glyphs.json","w").write(json.dumps(out, ensure_ascii=False))
print(len(json.dumps(out)))
