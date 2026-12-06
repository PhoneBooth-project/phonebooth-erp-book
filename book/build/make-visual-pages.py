#!/usr/bin/env python3
"""Page lists of the picture edition, real screens first (Nat 2026-12-07: "not too many chart image,
from real app real screen").

Input:  visual/NN.json      page lists written per chapter (captions for every image the chapter uses)
        captures/screens.json  new real screens [{file, chapter, what}]
Output: visual/pages/NN.json   the list make-visual.py builds from

Per chapter:
- every real image the chapter already uses (screenshots, maps M*), in the chapter's order, with its caption
- then the new real screens of that chapter, caption = "what"
- cards (G/H/V) only as a seasoning: at most MAX_CARDS per chapter, the chapter's own G cards first
"""
import glob
import json
import os
import re

MAX_CARDS = 2
BOOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BOOK)

screens = json.load(open("captures/screens.json", encoding="utf-8")) if os.path.exists("captures/screens.json") else []
os.makedirs("visual/pages", exist_ok=True)


def is_card(img):
    return re.match(r"images/[GHV]\d", img) is not None


tot_real = tot_card = 0
for f in sorted(glob.glob("visual/[0-9][0-9].json")):
    ch = json.load(open(f, encoding="utf-8"))
    nn = ch["chapter"]
    real = [p for p in ch["pages"] if not is_card(p["img"])]
    seen = {p["img"] for p in real}
    new = [{"img": s["file"], "cap": s["what"]} for s in screens
           if s["chapter"] == nn and s["file"] not in seen and os.path.exists(s["file"])]
    cards = [p for p in ch["pages"] if is_card(p["img"])]
    cards.sort(key=lambda p: (not p["img"].startswith("images/G"), ch["pages"].index(p)))
    cards = cards[:MAX_CARDS]
    pages = real + new
    # cards go where the chapter had them relative to the real images: one early, one late
    if cards:
        pages.insert(min(2, len(pages)), cards[0])
    if len(cards) > 1:
        pages.append(cards[1])
    n_real = len(real) + len(new)
    tot_real += n_real
    tot_card += len(cards)
    json.dump({"chapter": nn, "title": ch["title"], "pages": pages},
              open(f"visual/pages/{nn}.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"{nn}  real {n_real:3d}  cards {len(cards)}  {ch['title'][:40]}")
print(f"total real {tot_real}  cards {tot_card}")
