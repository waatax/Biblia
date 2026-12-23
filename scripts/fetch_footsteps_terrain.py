# -*- coding: utf-8 -*-
"""
路線考察用高程資料讀取 (scripts/fetch_footsteps_terrain.py)

讀取 AWS Open Data Terrain Tiles（SRTM 等公有領域高程，與 fetch_geography_maps_and_dem.py 同一來源），
拼成各範圍的原始高程檔，供計算最省力路徑與繪製底圖：
  footsteps（預設）  《耶穌腳蹤》，由 scripts/build_footsteps_routes.js 使用
  trajectories       地理圖集其餘五條足跡，由 scripts/build_trajectory_routes.js 使用
原始檔只放暫存資料夾，不進版控；兩組請放不同資料夾。

用法：python scripts/fetch_footsteps_terrain.py <暫存資料夾> [footsteps|trajectories]
"""
import io
import json
import math
import os
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from PIL import Image

URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"

# id: (zoom, min_lat, min_lon, max_lat, max_lon)
AREA_SETS = {"footsteps": {
    "land": (11, 31.05, 34.10, 33.68, 36.05),
    "lake": (12, 32.56, 35.18, 33.00, 35.78),
    "judea": (12, 31.62, 34.92, 32.12, 35.72),
    "city": (14, 31.755, 35.205, 31.800, 35.275),
}, "trajectories": {
    "sinai": (10, 27.70, 30.80, 32.00, 35.80),
    "levant": (11, 29.40, 34.10, 33.95, 36.65),
    "fertile": (8, 29.50, 34.20, 38.20, 49.00),
    "aegean": (9, 34.30, 21.50, 41.50, 36.60),
    "med": (8, 31.00, 11.50, 42.50, 37.50),
    "italy": (10, 40.60, 12.20, 42.10, 14.60),
    "city": (14, 31.755, 35.205, 31.800, 35.275),
}}


def lon2x(lon, z):
    return (lon + 180.0) / 360.0 * (1 << z)


def lat2y(lat, z):
    r = math.radians(lat)
    return (1.0 - math.asinh(math.tan(r)) / math.pi) * 0.5 * (1 << z)


def read_tile(job):
    z, x, y = job
    for attempt in range(4):
        try:
            req = urllib.request.Request(URL.format(z=z, x=x, y=y), headers={"User-Agent": "terrain-reader/1.0"})
            with urllib.request.urlopen(req, timeout=30) as resp:
                return job, Image.open(io.BytesIO(resp.read())).convert("RGB")
        except Exception:
            if attempt == 3:
                raise
            time.sleep(1 + attempt)


def main():
    out_dir = sys.argv[1]
    areas = AREA_SETS[sys.argv[2] if len(sys.argv) > 2 else "footsteps"]
    os.makedirs(out_dir, exist_ok=True)
    meta = {}
    for aid, (z, a0, o0, a1, o1) in areas.items():
        x0, x1 = int(lon2x(o0, z)), int(lon2x(o1, z))
        y0, y1 = int(lat2y(a1, z)), int(lat2y(a0, z))
        jobs = [(z, x, y) for y in range(y0, y1 + 1) for x in range(x0, x1 + 1)]
        mosaic = Image.new("RGB", ((x1 - x0 + 1) * 256, (y1 - y0 + 1) * 256))
        with ThreadPoolExecutor(12) as ex:
            for (_, x, y), im in ex.map(read_tile, jobs):
                mosaic.paste(im, ((x - x0) * 256, (y - y0) * 256))
        with open(os.path.join(out_dir, aid + ".rgb"), "wb") as f:
            f.write(mosaic.tobytes())
        meta[aid] = {"zoom": z, "x0": x0, "y0": y0, "w": mosaic.width, "h": mosaic.height, "bbox": [a0, o0, a1, o1]}
        print(f"{aid}: {len(jobs)} tiles -> {mosaic.width}x{mosaic.height}", flush=True)
    with open(os.path.join(out_dir, "meta.json"), "w") as f:
        json.dump(meta, f)


if __name__ == "__main__":
    main()
