#!/usr/bin/env python3
"""Draw the two maps of chapter 20 (images/M20a-nangloeng-map.png, images/M20b-boat-lines.png).

Run:  uv run --with matplotlib --with requests python build/make-map.py [--refresh]

Geometry comes from OpenStreetMap through the Overpass API and is cached in
build/osm-nangloeng.json (use --refresh to fetch again).  The map carries the
ODbL attribution "(c) OpenStreetMap contributors".

Only positions that exist in the OSM cache are drawn.  Places that OSM does not
have under their own name (Sala Chalermthani, Baan Narasilp, the shrine inside
the market) are NOT pinned: the map lists them in a box instead of guessing.
"""
import json
import math
import sys
import time
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.patheffects as pe
import matplotlib.pyplot as plt
from matplotlib import font_manager as fm
from matplotlib.patches import FancyBboxPatch, Polygon

HERE = Path(__file__).resolve().parent
BOOK = HERE.parent
CACHE = HERE / "osm-nangloeng.json"
OUT_A = BOOK / "images" / "M20a-nangloeng-map.png"
OUT_B = BOOK / "images" / "M20b-boat-lines.png"

BBOX = (13.750, 100.503, 13.764, 100.520)  # south, west, north, east
QUERY = """[out:json][timeout:90];
(
way["highway"](13.750,100.503,13.764,100.520);
way["waterway"](13.750,100.503,13.764,100.520);
way["natural"="water"](13.750,100.503,13.764,100.520);
way["amenity"="marketplace"](13.750,100.503,13.764,100.520);
way["amenity"="place_of_worship"](13.750,100.503,13.764,100.520);
node["amenity"="place_of_worship"](13.750,100.503,13.764,100.520);
node["amenity"="ferry_terminal"](13.750,100.503,13.764,100.520);
node["public_transport"](13.750,100.503,13.764,100.520);
node["railway"="station"](13.750,100.503,13.764,100.520);
way["building"]["name"](13.750,100.503,13.764,100.520);
node["amenity"="cinema"](13.750,100.503,13.764,100.520);
way["amenity"="cinema"](13.750,100.503,13.764,100.520);
node["amenity"="marketplace"](13.750,100.503,13.764,100.520);
way["bridge"]["name"](13.750,100.503,13.764,100.520);
);
out geom tags;
"""


def fetch(refresh=False):
    if CACHE.exists() and not refresh:
        return json.loads(CACHE.read_text())
    import requests

    for i in range(6):
        r = requests.post(
            "https://overpass-api.de/api/interpreter",
            data={"data": QUERY},
            headers={"User-Agent": "book-map-script/1.0"},
            timeout=150,
        )
        if r.ok and r.text.lstrip().startswith("{"):
            CACHE.write_text(r.text)
            return r.json()
        time.sleep(10 * (i + 1))
    raise SystemExit("Overpass did not answer")


# ---------------------------------------------------------------- fonts
def pick_font():
    have = {f.name for f in fm.fontManager.ttflist}
    for name in ("Sukhumvit Set", "Thonburi", "Ayuthaya"):
        if name in have:
            return name
    for f in fm.fontManager.ttflist:  # file may be a .ttc not listed by name
        if "Sukhumvit" in f.fname:
            fm.fontManager.addfont(f.fname)
            return fm.FontProperties(fname=f.fname).get_name()
    raise SystemExit("no Thai font found")


FONT = pick_font()
plt.rcParams["font.family"] = [FONT, "DejaVu Sans"]
plt.rcParams["axes.unicode_minus"] = False

# ---------------------------------------------------------------- geometry
LAT0, LON0 = 13.757, 100.5115
KX = 111320 * math.cos(math.radians(LAT0))
KY = 110574


def xy(lat, lon):
    return ((lon - LON0) * KX, (lat - LAT0) * KY)


def hav(a, b):
    r = 6371000
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    dp, dl = p2 - p1, math.radians(b[1] - a[1])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


# fixed positions (all read from the OSM cache; ids in comments)
SHOP = (13.7589226, 100.5147998)  # middle of way 627104900 "Soi Luk Luang 7" (first node of 4 shown in cache, see mid())
PIERS = {
    "nakhon": (13.7597686, 100.5132132),  # node 8130282610
    "bobae": (13.7534236, 100.515961),  # node 567014146
    "phanfa": (13.7555116, 100.506445),  # node 567014290
}
MRT_LANLUANG = (13.7564664, 100.5107763)  # node 13980424268, construction:railway=station, status=inactive

BG = "#fbf8f1"
INK = "#2b2b2b"
MUTED = "#6b6b6b"
ACCENT = "#d64545"  # shop
BLUE = "#2f7fc1"
GREEN = "#2e8b57"
ORANGE = "#e08a1e"


def way_pts(e):
    return [xy(g["lat"], g["lon"]) for g in e["geometry"]]


def mid_of_way(e):
    """Midpoint along the polyline by length (lat, lon)."""
    g = e["geometry"]
    seg = [hav((g[i]["lat"], g[i]["lon"]), (g[i + 1]["lat"], g[i + 1]["lon"])) for i in range(len(g) - 1)]
    half, acc = sum(seg) / 2, 0
    for i, s in enumerate(seg):
        if acc + s >= half:
            t = (half - acc) / s if s else 0
            return (g[i]["lat"] + t * (g[i + 1]["lat"] - g[i]["lat"]), g[i]["lon"] + t * (g[i + 1]["lon"] - g[i]["lon"]))
        acc += s
    return (g[-1]["lat"], g[-1]["lon"])


def centroid(e):
    g = e["geometry"]
    return (sum(p["lat"] for p in g) / len(g), sum(p["lon"] for p in g) / len(g))


def halo(w=3.0, c=BG):
    return [pe.withStroke(linewidth=w, foreground=c)]


# ---------------------------------------------------------------- map A
VIEW = (13.7525, 100.5055, 13.7625, 100.5185)  # drawn window (south, west, north, east), inside BBOX


def map_a(data):
    els = data["elements"]
    byid = {e["id"]: e for e in els}
    soi7 = byid[627104900]
    shop = mid_of_way(soi7)  # the pin: middle of the soi, not the door
    dist = {k: hav(shop, v) for k, v in PIERS.items()}

    fig = plt.figure(figsize=(11.0, 8.9), dpi=200)
    ax = fig.add_axes([0.0, 0.06, 1.0, 0.94])
    fig.patch.set_facecolor(BG)
    ax.set_facecolor(BG)

    s, w, n, e_ = VIEW
    x0, y0 = xy(s, w)
    x1, y1 = xy(n, e_)
    ax.set_xlim(x0, x1)
    ax.set_ylim(y0, y1)
    ax.set_aspect("equal")
    ax.axis("off")

    # water
    for e in els:
        t = e.get("tags", {})
        if e["type"] == "way" and ("waterway" in t or t.get("natural") == "water") and e.get("geometry"):
            ax.plot(*zip(*way_pts(e)), color="#b9d9ee", lw=7, solid_capstyle="round", zorder=1)
    # market and temples
    for e in els:
        t = e.get("tags", {})
        if e["type"] != "way" or not e.get("geometry"):
            continue
        if t.get("amenity") == "marketplace" or e["id"] == 301801363:
            ax.add_patch(Polygon(way_pts(e), closed=True, fc="#fcd9b0", ec="#e08a1e", lw=1.2, zorder=2))
        elif t.get("amenity") == "place_of_worship":
            ax.add_patch(Polygon(way_pts(e), closed=True, fc="#d6ebcf", ec="#7bb36c", lw=0.8, zorder=2))
    ax.add_patch(Polygon(way_pts(byid[1227641026]), closed=True, fc="#f6c7d6", ec="#d98aa5", lw=0.8, zorder=2))

    # roads: casing then fill (small lanes kept thin and pale so the main roads read first)
    cls = {
        "primary": (5.2, "#f3d28b", "#d9b866"),
        "secondary": (4.6, "#f3d28b", "#d9b866"),
        "tertiary": (3.4, "#ffffff", "#cfc8b4"),
        "residential": (2.0, "#ffffff", "#e2dccb"),
        "unclassified": (2.0, "#ffffff", "#e2dccb"),
        "service": (1.3, "#ffffff", "#e8e3d4"),
    }
    drawn = []
    for e in els:
        t = e.get("tags", {})
        hw = t.get("highway")
        if e["type"] != "way" or not hw or not e.get("geometry"):
            continue
        if hw in ("footway", "path", "pedestrian", "steps", "cycleway", "track"):
            ax.plot(*zip(*way_pts(e)), color="#ebe6d8", lw=0.6, zorder=3)
        elif hw in cls:
            lw, fc, ec = cls[hw]
            drawn.append((lw, fc, ec, way_pts(e)))
        elif hw in ("trunk", "motorway"):
            drawn.append((6, "#f3d28b", "#d9b866", way_pts(e)))
    for lw, fc, ec, p in sorted(drawn, key=lambda d: d[0]):
        ax.plot(*zip(*p), color=ec, lw=lw + 1.4, solid_capstyle="round", zorder=4)
    for lw, fc, ec, p in sorted(drawn, key=lambda d: d[0]):
        ax.plot(*zip(*p), color=fc, lw=lw, solid_capstyle="round", zorder=5)
    ax.plot(*zip(*way_pts(soi7)), color=ACCENT, lw=3.6, solid_capstyle="round", zorder=6, alpha=0.6)

    def road_label(wid, text, frac=0.5, size=8.5, color="#7a6a3a"):
        p = way_pts(byid[wid])
        L = [math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]) for i in range(len(p) - 1)]
        target, acc = sum(L) * frac, 0
        for i, l in enumerate(L):
            if acc + l >= target:
                t = (target - acc) / l if l else 0
                px = p[i][0] + t * (p[i + 1][0] - p[i][0])
                py = p[i][1] + t * (p[i + 1][1] - p[i][1])
                ang = math.degrees(math.atan2(p[i + 1][1] - p[i][1], p[i + 1][0] - p[i][0]))
                break
            acc += l
        if ang > 90:
            ang -= 180
        if ang < -90:
            ang += 180
        ax.text(px, py, text, rotation=ang, rotation_mode="anchor", ha="center", va="center",
                fontsize=size, color=color, zorder=7, path_effects=halo(2.6, "#ffffff"))

    road_label(257314034, "ถนนนครสวรรค์", 0.55)
    road_label(626789159, "ถนนนครสวรรค์", 0.3)
    road_label(198404624, "ถนนหลานหลวง", 0.45)
    road_label(157690704, "ถนนหลานหลวง", 0.5)
    road_label(157109545, "ถนนพะเนียง", 0.85, size=8)
    road_label(832948777, "คลองผดุงกรุงเกษม", 0.5, size=9, color="#2f6f9f")
    road_label(217409450, "คลองมหานาค", 0.97, size=8.5, color="#2f6f9f")

    def tag(text, pt, at, ha="left", color=INK, size=9.5, weight="normal", z=12):
        ax.annotate(
            text, xy=pt, xytext=at, textcoords="data", ha=ha, va="center", fontsize=size, color=color,
            fontweight=weight, zorder=z, linespacing=1.4,
            bbox=dict(boxstyle="round,pad=0.3", fc="#ffffff", ec=color, lw=0.9, alpha=0.97),
            arrowprops=dict(arrowstyle="-", color=color, lw=0.9, shrinkA=0, shrinkB=3),
        )

    shop_xy = xy(*shop)
    ps = {k: xy(*v) for k, v in PIERS.items()}
    # offsets are in metres from the map origin, chosen by eye on the finished image
    pier_cfg = {
        "nakhon": (f"ท่าเรือนครสวรรค์\nคลองผดุงกรุงเกษม  ~{round(dist['nakhon'], -1):.0f} ม.", (60, 505), "center"),
        "bobae": (f"ท่าเรือตลาดโบ๊เบ๊\nคลองแสนแสบ  ~{round(dist['bobae'], -1):.0f} ม.", (500, -330), "right"),
        "phanfa": (f"ท่าเรือผ่านฟ้าลีลาศ\nปลายสายคลองแสนแสบ  ~{dist['phanfa'] / 1000:.1f} กม.", (-615, -400), "left"),
    }
    for k, (label, at, ha) in pier_cfg.items():
        ax.plot([ps[k][0], shop_xy[0]], [ps[k][1], shop_xy[1]], ls=(0, (4, 3)), color=BLUE, lw=1.3, zorder=8, alpha=0.85)
    for k, (label, at, ha) in pier_cfg.items():
        ax.scatter(*ps[k], marker="s", s=120, fc=BLUE, ec="white", lw=1.4, zorder=11)
        tag(label, ps[k], at, ha=ha, color=BLUE, weight="bold")

    mk = byid[301801363]
    mk_c = xy(*centroid(mk))
    wk_c = xy(*centroid(byid[348393896]))
    art_c = xy(*centroid(byid[1227641026]))
    phan_pt = xy(*mid_of_way(byid[157109545]))
    nks = way_pts(byid[626789159])
    nks_pt = nks[len(nks) // 4]
    somm_c = xy(*centroid(byid[333223519]))

    def stop(n_, pt):
        ax.scatter(*pt, s=250, fc=GREEN, ec="white", lw=1.6, zorder=13)
        ax.text(pt[0], pt[1], str(n_), ha="center", va="center", color="white", fontsize=9.5, fontweight="bold", zorder=14)

    stop(1, nks_pt)
    stop(2, mk_c)
    stop(3, art_c)
    stop(4, phan_pt)
    stop(5, wk_c)
    tag("ตลาดนางเลิ้ง", mk_c, (mk_c[0] - 30, mk_c[1] - 150), ha="left", color="#b3670c", size=11, weight="bold")
    tag("วัดสุนทรธรรมทาน (วัดแค)", wk_c, (wk_c[0] - 120, wk_c[1] - 10), ha="right", color="#3e7a31", weight="bold")
    tag("วัดโสมนัสราชวรวิหาร", somm_c, (somm_c[0] + 10, somm_c[1] + 215), ha="right", color="#3e7a31", size=9)

    m = xy(*MRT_LANLUANG)
    ax.scatter(*m, marker="D", s=95, fc="white", ec="#e0701e", lw=2.0, zorder=11)
    tag("MRT สายสีส้ม สถานีหลานหลวง\n(ยังไม่เปิดใช้ ตามข้อมูล OSM)", m, (m[0] + 40, m[1] - 150), ha="left", color="#b5530c", size=9)

    gm_c = xy(*centroid(byid[243936903]))
    ax.scatter(*gm_c, marker="^", s=70, fc="#d6ebcf", ec="#7bb36c", zorder=9)
    ax.text(gm_c[0] + 25, gm_c[1] - 10, "ภูเขาทอง", fontsize=8.5, color="#3e7a31", ha="left", va="center", zorder=12, path_effects=halo(2.6))

    ax.scatter(*shop_xy, marker="*", s=620, fc=ACCENT, ec="white", lw=1.6, zorder=15)
    ax.annotate(
        "Phone Booth Cider Bar\n(ซอยลูกหลวง 7)", xy=shop_xy, xytext=(shop_xy[0] + 30, shop_xy[1] + 230), ha="left", va="center",
        fontsize=11.5, color=ACCENT, fontweight="bold", zorder=16, linespacing=1.4,
        bbox=dict(boxstyle="round,pad=0.35", fc="#ffffff", ec=ACCENT, lw=1.4),
        arrowprops=dict(arrowstyle="-", color=ACCENT, lw=1.3, shrinkB=6),
    )
    d_mk = hav(centroid(mk), shop)

    def panel(px, py, pw, ph):
        ax.add_patch(FancyBboxPatch((px, py), pw, ph, boxstyle="round,pad=0,rounding_size=10", fc="#ffffff", ec="#c9c2b0",
                                    lw=1.0, alpha=0.97, zorder=20))

    # walk list panel (bottom-left)
    lines = ["1  ถนนนครสวรรค์ หน้าตลาด", "2  ตลาดนางเลิ้ง", "3  ตึกแถวสีชมพู / นางเลิ้งอาร์ต", "4  ถนนพะเนียง",
             "5  วัดสุนทรธรรมทาน (วัดแค)", "6  บ้านนราศิลป์ (ไม่มีหมุด)", "7  ศาลาเฉลิมธานี (ไม่มีหมุด)"]
    pw, ph = 345, 28 * (len(lines) + 1) + 26
    px, py = x0 + 330, y0 + 15
    panel(px, py, pw, ph)
    ax.text(px + 18, py + ph - 24, "จุดเดินเล่น ตามลำดับ", fontsize=9.5, fontweight="bold", color=INK, va="center", zorder=21)
    for i, ln in enumerate(lines):
        ax.text(px + 18, py + ph - 24 - 28 * (i + 1), ln, fontsize=9, color=INK, va="center", zorder=21)

    # symbol key (top-left)
    leg = [("*", ACCENT, "ร้าน (กลางซอย ไม่ใช่หน้าประตู)"), ("s", BLUE, "ท่าเรือ + ระยะเส้นตรงถึงร้าน"),
           ("o", GREEN, "จุดเดินเล่น"), ("D", "#e0701e", "สถานีรถไฟฟ้า (ยังไม่เปิด)")]
    kw_, kh = 345, 30 * (len(leg) + 1) + 14
    kx, ky = x0 + 15, y1 - 15 - kh
    panel(kx, ky, kw_, kh)
    ax.text(kx + 18, ky + kh - 22, "สัญลักษณ์", fontsize=9.5, fontweight="bold", color=INK, va="center", zorder=21)
    for i, (mk_, col, txt) in enumerate(leg):
        yy = ky + kh - 22 - 30 * (i + 1)
        if mk_ == "D":
            ax.scatter(kx + 30, yy, marker="D", s=40, fc="white", ec=col, lw=1.6, zorder=21)
        else:
            ax.scatter(kx + 30, yy, marker=mk_, s=140 if mk_ == "*" else 70, fc=col, ec="white", lw=0.8, zorder=21)
        ax.text(kx + 55, yy, txt, fontsize=8.8, va="center", ha="left", color=INK, zorder=21)

    nx, ny = x1 - 50, y1 - 50
    ax.annotate("", xy=(nx, ny), xytext=(nx, ny - 100), arrowprops=dict(arrowstyle="-|>", color=INK, lw=1.6), zorder=21)
    ax.text(nx, ny + 10, "เหนือ", ha="center", va="bottom", fontsize=9, color=INK, zorder=21, path_effects=halo(2.6))
    sx, sy = x1 - 250, y0 + 40
    ax.plot([sx, sx + 200], [sy, sy], color=INK, lw=3, solid_capstyle="butt", zorder=21)
    for xx in (sx, sx + 200):
        ax.plot([xx, xx], [sy - 7, sy + 7], color=INK, lw=1.5, zorder=21)
    ax.text(sx + 100, sy + 14, "200 เมตร", ha="center", va="bottom", fontsize=9, color=INK, zorder=21, path_effects=halo(2.6))

    fig.text(0.012, 0.034, "ตัวเลขระยะทั้งหมดเป็นเส้นตรงจากกลางซอยลูกหลวง 7 ในแผนที่ ไม่เคยเดินวัดจริง   "
             "บ้านนราศิลป์และศาลาเฉลิมธานีไม่มีชื่อใน OSM จึงไม่ลงหมุดเดา", fontsize=8.6, color=MUTED, ha="left", va="center")
    fig.text(0.988, 0.012, "© OpenStreetMap contributors (ODbL)  ·  ข้อมูล OSM ดึงเมื่อ 6 ธ.ค. 2026", fontsize=8.6, color=MUTED, ha="right", va="center")
    fig.savefig(OUT_A, facecolor=BG)
    plt.close(fig)
    return dist, d_mk


# ---------------------------------------------------------------- map B (schematic)
def map_b(dist):
    fig = plt.figure(figsize=(11.0, 6.2), dpi=200)
    ax = fig.add_axes([0, 0, 1, 1])
    fig.patch.set_facecolor(BG)
    ax.set_xlim(0, 110)
    ax.set_ylim(0, 62)
    ax.axis("off")

    ax.text(55, 58, "เรือสองสาย ลงที่ท่าไหน", ha="center", va="center", fontsize=17, fontweight="bold", color=INK)
    ax.text(55, 54.2, "แผนผังจัดใหม่ ไม่ตรงสัดส่วนระยะจริง  ·  ตารางเวลาและค่าโดยสารต้องเช็กก่อนเดินทาง", ha="center", va="center",
            fontsize=9.5, color=MUTED)

    def line(y, color, name, sub, stops, shop_after):
        ax.plot([10, 100], [y, y], color=color, lw=9, solid_capstyle="round", zorder=2, alpha=0.9)
        ax.text(5.5, y + 8.2, name, fontsize=13, fontweight="bold", color=color, ha="left", va="center")
        ax.text(5.5, y + 5.0, sub, fontsize=9.5, color=MUTED, ha="left", va="center")
        for (x, label, kind) in stops:
            if kind == "get":
                ax.scatter(x, y, s=520, marker="o", fc="white", ec=color, lw=4, zorder=4)
                ax.text(x, y - 6.6, label, ha="center", va="top", fontsize=10.5, fontweight="bold", color=color, linespacing=1.45)
            else:
                ax.scatter(x, y, s=170, marker="o", fc="white", ec=color, lw=2.4, zorder=4)
                ax.text(x, y - 3.6, label, ha="center", va="top", fontsize=8.8, color=MUTED, linespacing=1.4)

    # line 1: Phadung Krung Kasem electric boat (Hua Lamphong -> Thewet)
    line(42, "#1f7fb8", "สาย 1  เรือไฟฟ้าคลองผดุงกรุงเกษม",
         "หัวลำโพง ถึง เทเวศร์",
         [(14, "หัวลำโพง\n(ต้นสาย)", "stop"), (55, "ท่าเรือนครสวรรค์\nลงที่นี่ ~%d ม." % round(dist["nakhon"], -1), "get"),
          (96, "เทเวศร์\n(ปลายสาย)", "stop")], True)
    # line 2: Saen Saep (Golden Mount line)
    line(21, "#d9731a", "สาย 2  เรือคลองแสนแสบ",
         "ตามที่ OSM เรียก Golden Mount Line  ·  ท่าผ่านฟ้าลีลาศอยู่ปลายสายด้านตะวันตก",
         [(14, "ผ่านฟ้าลีลาศ\nลงได้ ~%.1f กม." % (dist["phanfa"] / 1000), "get"),
          (55, "ตลาดโบ๊เบ๊\nลงที่นี่ ~%d ม." % round(dist["bobae"], -1), "get"),
          (96, "ต่อไปทางตะวันออก\n(ตามสายคลองแสนแสบ)", "stop")], True)
    ax.text(55, 2.2, "ระยะ = เส้นตรงจากกลางซอยลูกหลวง 7  ·  ข้อมูลท่าเรือจาก © OpenStreetMap contributors",
            ha="center", va="center", fontsize=8.8, color=MUTED)
    fig.savefig(OUT_B, facecolor=BG)
    plt.close(fig)


if __name__ == "__main__":
    data = fetch(refresh="--refresh" in sys.argv)
    dist, d_mk = map_a(data)
    map_b(dist)
    print("font:", FONT)
    print("distances to shop pin (m):", {k: round(v) for k, v in dist.items()}, "market:", round(d_mk))
    print("wrote", OUT_A, OUT_B)
