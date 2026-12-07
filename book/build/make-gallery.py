#!/usr/bin/env python3
"""Home-page gallery of the docs site: every chapter as a row of real app screens.

Nat 2026-12-07: "ทำเป็นรูปแกลเลอรี่ของทุกเพจ ... คนไม่ค่อยอ่านหรอก" - the home page shows pictures, not a preface.

Input:  visual/pages/NN.json (build/make-visual-pages.py), chapter files NN-*.md (route = file name minus "NN-")
Output: site/static/gallery/*.jpg (640 px thumbnails), site/static/gallery/big/*.jpg (1600 px, for the pop-up viewer),
        site/src/components/Gallery/data.json
Real screens only; a chapter with none (code and timeline chapters) shows its cards instead.
Run: uv run --with pillow python build/make-gallery.py
"""
import glob
import json
import os
import re

from PIL import Image

BOOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BOOK)
OUT = "site/static/gallery"
os.makedirs(f"{OUT}/big", exist_ok=True)
for f in glob.glob(f"{OUT}/*.jpg") + glob.glob(f"{OUT}/big/*.jpg"):
    os.remove(f)

route = {f[:2]: ("/" if f.startswith("00-") else "/" + f[3:-3]) for f in glob.glob("[0-9][0-9]-*.md")}
data = []
for f in sorted(glob.glob("visual/pages/[0-9][0-9].json")):
    ch = json.load(open(f, encoding="utf-8"))
    nn = ch["chapter"]
    if nn == "00":
        continue  # the preface is the home page itself
    real = [p for p in ch["pages"] if not re.match(r"images/[GHV]\d", p["img"])]
    pics = real or ch["pages"]
    items = []
    for p in pics:
        name = f"{nn}-{os.path.splitext(os.path.basename(p['img']))[0]}.jpg"
        im = Image.open(p["img"]).convert("RGB")
        big = im.copy()
        big.thumbnail((1600, 1600))
        big.save(f"{OUT}/big/{name}", quality=92, subsampling=0, optimize=True)  # crisp Thai text in the pop-up (Nat 2026-12-07)
        im.thumbnail((640, 640))
        im.save(f"{OUT}/{name}", quality=78, optimize=True)
        items.append({"src": f"gallery/{name}", "big": f"gallery/big/{name}", "cap": p["cap"]})
    data.append({"chapter": nn, "title": ch["title"], "to": route.get(nn, "/"), "items": items})

os.makedirs("site/src/components/Gallery", exist_ok=True)
json.dump(data, open("site/src/components/Gallery/data.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
n = sum(len(c["items"]) for c in data)
size = sum(os.path.getsize(x) for x in glob.glob(f"{OUT}/*.jpg") + glob.glob(f"{OUT}/big/*.jpg"))
print(f"gallery: {n} pictures, {len(data)} chapters, {size / 1e6:.1f} MB")
