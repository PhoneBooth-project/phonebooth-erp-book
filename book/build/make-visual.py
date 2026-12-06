#!/usr/bin/env python3
"""ฉบับภาพ (picture edition): wide images two per page, tall ones one per page, a 1-2 line caption under each.

Reads visual/NN.json (page lists, in chapter order) and writes build/visual.typ, then
compiles visual.pdf. Images live in images/ (screenshots, G/H/M cards, V cards from
visual/graphics/VNN.json rendered by graphics.py). Light only, Sukhumvit Set.
Run: python3 build/make-visual.py
"""
import glob
import json
import os
import subprocess

from PIL import Image

TEXT_W, MAX_H = 18.2, 21.5  # cm: A4 minus margins; tallest image leaves room for a 2-line caption


HALF_H = 10.4  # cm: two wide images and their captions share one page (Nat 2026-12-07: a short card
               # alone on a page left half of it empty)


def width_cm(path, max_h=MAX_H):
    w, h = Image.open(path).size
    return round(min(TEXT_W, max_h * w / h), 2)


def is_wide(path):
    """Fits a half page at full text width or close to it: screenshots, cards, maps in landscape."""
    w, h = Image.open(path).size
    return w / h >= 1.35


def shot(p, max_h):
    return [f'#align(center, block(stroke: 0.5pt + rgb("#d0d7de"), radius: 4pt, clip: true, image("../{p["img"]}", width: {width_cm(p["img"], max_h)}cm)))',
            '#v(0.25cm)',
            f'#block(width: 100%, inset: (x: 2pt))[#text(size: 13pt)[{esc(p["cap"])}]]']

BOOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BOOK)


def esc(s):
    # typst markup: escape the characters that start markup
    for c in "\\#$*_`<>@[]~/":
        s = s.replace(c, "\\" + c)
    return s


chapters = [json.load(open(f, encoding="utf-8")) for f in sorted(glob.glob("visual/pages/[0-9][0-9].json"))]
missing = [p["img"] for ch in chapters for p in ch["pages"] if not os.path.exists(p["img"])]
if missing:
    raise SystemExit("missing images:\n  " + "\n  ".join(missing))

n_pages = sum(len(ch["pages"]) for ch in chapters)
out = [
    '#set document(title: "Phone Booth บน Odoo ฉบับภาพ", author: "erp Oracle (AI) กับ Nat Weerawan")',
    '#set text(font: ("Sukhumvit Set", "Thonburi"), size: 13pt, fill: rgb("#181d16"), lang: "th")',
    '#set par(leading: 0.75em)',
    '#let accent = rgb("#b7162d")',
    '#let soft = rgb("#4a4e48")',
    # cover: the full book's cover art, page 1
    '#page(paper: "a4", margin: 0pt, image("../cover/cover.png", width: 100%, height: 100%, fit: "cover"))',
    '#set page(paper: "a4", margin: (x: 1.4cm, top: 1.3cm, bottom: 1.6cm),',
    '  footer: context [#set text(size: 9pt, fill: soft); #h(1fr) #counter(page).display() #h(1fr)])',
    '#counter(page).update(1)',
    # page 2: what this edition is
    '#v(0.6cm)',
    '#text(size: 28pt, weight: "bold")[ฉบับภาพ]',
    '#v(0.4cm)',
    '#block(width: 100%, stroke: (top: 3pt + accent), inset: (top: 10pt))[',
    f'  #text(size: 15pt)[หนังสือเล่มเดียวกับฉบับเต็ม 347 หน้า แต่เล่าด้วยภาพ ภาพแนวนอนวางหน้าละสองภาพ ภาพสูงหน้าละภาพ ใต้ทุกภาพมีคำอธิบายสั้นๆ ไม่เกินสองบรรทัด ทั้งเล่มมี {n_pages} ภาพ จาก {len(chapters)} บท]',
    '  #v(0.4cm)',
    '  #text(fill: soft)[ภาพหน้าจอทุกภาพมาจากแอปจริงบน Odoo 20 Community ข้อมูลลูกค้า ออเดอร์ ใบแจ้งหนี้ และยอดเงินทั้งหมดเป็นข้อมูลสมมติ อ่านรายละเอียดและโค้ดทุกบรรทัดได้ในฉบับเต็ม]',
    ']',
    '#v(0.6cm)',
    '#text(size: 18pt, weight: "bold")[สารบัญ]',
    '#v(0.3cm)',
]
for ch in chapters:
    out.append(f'#grid(columns: (2.2em, 1fr, auto), gutter: 4pt, text(fill: accent, weight: "bold")[{ch["chapter"]}], [{esc(ch["title"])}], text(fill: soft)[{len(ch["pages"])} ภาพ])')
out.append('#v(1fr)')

for ch in chapters:
    # chapter opener
    out += [
        '#pagebreak()',
        '#v(1fr)',
        f'#text(size: 64pt, weight: "bold", fill: accent)[{ch["chapter"]}]',
        '#v(0.2cm)',
        '#block(width: 100%, stroke: (top: 3pt + accent), inset: (top: 12pt))[',
        f'  #text(size: 26pt, weight: "bold")[{esc(ch["title"])}]',
        '  #v(0.3cm)',
        f'  #text(size: 13pt, fill: soft)[{len(ch["pages"])} ภาพ]',
        ']',
        '#v(1.2fr)',
    ]
    pages, i = ch["pages"], 0
    while i < len(pages):
        p = pages[i]
        out.append('#pagebreak()')
        if is_wide(p["img"]) and i + 1 < len(pages) and is_wide(pages[i + 1]["img"]):
            out += shot(p, HALF_H) + ['#v(0.6cm)'] + shot(pages[i + 1], HALF_H)
            i += 2
        else:
            out += shot(p, MAX_H)
            i += 1

open("build/visual.typ", "w", encoding="utf-8").write("\n".join(out) + "\n")
subprocess.run(["typst", "compile", "--root", ".", "build/visual.typ", "visual.pdf"], check=True)
print("visual.pdf:", n_pages, "pictures,", len(chapters), "chapters")
