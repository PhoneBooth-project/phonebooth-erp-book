#!/usr/bin/env python3
"""Write 98-read-all.md: every chapter on one page, for the site's "อ่านทั้งเล่ม" route.

Same chapter files as the PDF and the per-chapter pages (no copy is edited by hand):
- part titles from OUTLINE.md ("## ภาค N ...") become H2, chapter H1 -> H3, H2 -> H4, H3 -> H5,
  so the page keeps one H1 and the left contents column can show parts > chapters
- lives in the book dir as 98-*.md so the main docs instance serves it at /read (a second
  docs instance cannot: the main one reads '..', the whole book dir, and claims every .md in it);
  it is in no sidebar, so the page has none; build/make-pdf.sh leaves 98 out of the PDF
- headings inside code fences are left alone
Run before the site build: python3 build/make-full.py
"""
import glob
import os
import re

BOOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BOOK)

# chapter file -> part title, from OUTLINE.md
part_of, part = {}, None
for line in open("OUTLINE.md", encoding="utf-8"):
    m = re.match(r"^## (.+)", line)
    if m:
        part = m.group(1).strip()
    m = re.search(r"`(\d\d-[^`]+\.md)`", line)
    if m and line.startswith("###") and part:
        part_of[m.group(1)] = part

out = [
    "---",
    "title: อ่านทั้งเล่ม",
    "slug: /read",
    "displayed_sidebar: null",
    "toc_min_heading_level: 2",
    "toc_max_heading_level: 3",
    "---",
    "",
    "# Phone Booth บน Odoo อ่านทั้งเล่มในหน้าเดียว",
    "",
    "ทุกบทของเล่มต่อกันในหน้านี้ เลื่อนลงอ่านได้ยาวๆ แถบซ้ายจะบอกว่าตอนนี้อ่านถึงบทไหน และกดเพื่อกระโดดไปบทอื่นได้",
    "",
]
last_part = None
for f in sorted(glob.glob("[0-9][0-9]-*.md")):
    if f.startswith(("98-", "99-")):
        continue  # this page itself, and the full source appendix (it stays on its own page)
    p = part_of.get(f)
    if p and p != last_part:
        out += [f"## {p}", ""]
        last_part = p
    fence = False
    for line in open(f, encoding="utf-8").read().splitlines():
        if re.match(r"^\s*(```|~~~)", line):
            fence = not fence
        if not fence:
            m = re.match(r"^(#{1,4}) (.*)", line)
            if m:
                line = "#" * (len(m.group(1)) + 2) + " " + m.group(2)
        out.append(line)
    out.append("")

open("98-read-all.md", "w", encoding="utf-8").write("\n".join(out))
print("98-read-all.md", len(out), "lines")
