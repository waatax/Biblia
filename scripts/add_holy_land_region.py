# -*- coding: utf-8 -*-
"""把 build_footsteps_routes.js --map=grid 產生的聖地高程網格加入 bible_geography_dem.js，並取得同範圍的 NASA 衛星底圖。
用法：python scripts/add_holy_land_region.py <高程暫存資料夾> [--sat]"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from PIL import Image

DEM = os.path.join(ROOT, "app", "data", "bible_geography_dem.js")
MARK = "window.BIBLIA_GEO_DEM = "

grid = json.load(open(os.path.join(sys.argv[1], "holy_land.json")))
topo = "assets/maps/footsteps/land.jpg"
W, H = Image.open(os.path.join(ROOT, "app", topo)).size
hw, hh = Image.open(os.path.join(ROOT, "app", "assets/maps/dem/holy_land_heightmap.png")).size
raw = open(DEM, encoding="utf-8", newline="").read()
i = raw.index(MARK) + len(MARK)
data = json.loads(raw[i:].rstrip(";\r\n "))
data["regions"]["holy_land"] = {
    "id": "holy_land", "nameZh": "聖地全圖（西頓、黑門山至伯利恆與埃及邊界）", "nameEn": "The Holy Land: Sidon & Mt. Hermon to Bethlehem",
    "bbox": grid["bbox"], "srtmZoom": 12, "imgW": W, "imgH": H, "contourStepM": 200,
    "minElevM": grid["minElevM"], "maxElevM": grid["maxElevM"], "gridCols": grid["gridCols"], "gridRows": grid["gridRows"],
    "heightmapPath": "assets/maps/dem/holy_land_heightmap.png", "topoMapPath": topo, "satMapPath": "assets/maps/sat/holy_land_sat.jpg",
    "heightmapW": hw, "heightmapH": hh, "elevGrid": grid["elevGrid"],
}
open(DEM, "w", encoding="utf-8", newline="").write(raw[:i] + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n")
print("holy_land 已寫入高程模組", os.path.getsize(DEM) // 1024, "KB")

if "--sat" in sys.argv:
    import fetch_geography_maps_and_dem as F
    F.REGIONS = [{"id": "holy_land", "bbox": grid["bbox"], "imgW": W, "imgH": H, "zoom": 11}]
    F.fetch_nasa_satellite_maps()
    p = os.path.join(ROOT, "app", "assets/maps/sat/holy_land_sat.jpg")
    Image.open(p).convert("RGB").save(p, quality=74, optimize=True, progressive=True)
    print("衛星底圖", os.path.getsize(p) // 1024, "KB")

# 衛星拼接在外海有黑點與色條，以高程底圖的海岸線為準，把地中海換成平整的深藍
if "--sat" in sys.argv or "--sea" in sys.argv:
    from PIL import ImageDraw, ImageFilter
    p = os.path.join(ROOT, "app", "assets/maps/sat/holy_land_sat.jpg")
    base = Image.open(os.path.join(ROOT, "app", topo)).convert("RGB")
    sat = Image.open(p).convert("RGB").resize(base.size)
    ref = base.getpixel((8, H // 2))
    near = [v for v in range(256)]
    ch = [c.point([255 if abs(v - r) <= 22 else 0 for v in near]) for c, r in zip(base.split(), ref)]
    from PIL import ImageChops
    mask = ImageChops.multiply(ImageChops.multiply(ch[0], ch[1]), ch[2]).filter(ImageFilter.MedianFilter(5))
    ImageDraw.floodfill(mask, (8, H // 2), 128)
    sea = mask.point([255 if v == 128 else 0 for v in near]).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(2.5))
    sat.paste(Image.new("RGB", base.size, (24, 52, 84)), (0, 0), sea)
    sat.save(p, quality=74, optimize=True, progressive=True)
    print("外海已整平", os.path.getsize(p) // 1024, "KB")
