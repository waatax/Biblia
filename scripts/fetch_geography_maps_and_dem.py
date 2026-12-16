# -*- coding: utf-8 -*-
"""
Biblia 聖經地理 ≥1080p Full HD / 2K 多圖層圖資與 16-bit 高密度 3D SRTM DEM 建置工具
100% 採用公有領域 (Public Domain) 資料來源，支援 Pillow 高速向量化編碼並保留純標準庫備援：
  1. NASA GIBS (BlueMarble 海底地形 + Landsat WELD 30m 全球無雲真實衛星合成) — 全部 ≥ 1080p (1920x1080 ~ 2340x1080)
  2. AWS Open Data / Mapzen Terrarium Elevation Tiles (NASA SRTM 30m + USGS GMTED + ETOPO1) — 高倍縮放層級 (z=7 ~ z=13)
     產出：
       - app/assets/maps/topo/{id}_topo.jpg       ≥1080p (4:4:4 無色度抽樣高畫質) 雙光源立體暈渲 + 抗鋸齒等高線地形圖
       - app/assets/maps/dem/{id}_heightmap.png   ≥1080p 無損灰階位移高程圖 (供外部 Blender / Unreal / Unity 3D 建模)
       - app/assets/maps/dem/{id}_dem16.png       512×512 無損 16-bit RGB 雙位元組高程與水體遮罩貼圖 (522,240 三角面 WebGL 零階梯 3D 渲染)
       - app/data/bible_geography_dem.js          結構化 3D DEM 元數據與真實 SRTM 地形剖面數據
  3. Wikimedia Commons 公有領域高解析檔案 — 升級至 1920px Full HD 等級經典聖地古地圖與 NASA 太空實拍。
"""
import io
import json
import math
import os
import struct
import sys
import time
import urllib.parse
import urllib.request
import zlib

try:
    from PIL import Image
    HAS_PIL = True
except ImportError:
    HAS_PIL = False

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAPS_DIR = os.path.join(ROOT, "app", "assets", "maps")
SAT_DIR = os.path.join(MAPS_DIR, "sat")
TOPO_DIR = os.path.join(MAPS_DIR, "topo")
DEM_DIR = os.path.join(MAPS_DIR, "dem")
ARCH_DIR = os.path.join(MAPS_DIR, "archival")
DEM_JS_PATH = os.path.join(ROOT, "app", "data", "bible_geography_dem.js")

USER_AGENT = "BibliaOpenScriptureAtlas/2.0 (https://github.com/waatax/Biblia; public-domain educational bible reader)"

# 8 大聖經核心地理區 — 每一幅圖寬與高皆嚴格 ≥ 1080px (Full HD 1080p ~ 2K 等級)，搭配高倍 SRTM 瓦片層級
REGIONS = [
    {
        "id": "levant_full",
        "nameZh": "迦南／黎凡特走廊（埃及邊境至大馬士革與安提阿）",
        "nameEn": "Levant Corridor: Five Zones to Damascus & Antioch",
        "bbox": [29.40, 34.10, 36.45, 36.65],
        "zoom": 9,
        "imgW": 1080,
        "imgH": 1920,
        "demSize": 512,
        "gridW": 96,
        "gridH": 144,
        "contourStep": 200,
    },
    {
        "id": "galilee_north",
        "nameZh": "加利利海盆地、黑門山、耶斯列平原與迦密山",
        "nameEn": "Sea of Galilee, Mt. Hermon, Jezreel Valley & Mt. Carmel",
        "bbox": [32.35, 34.85, 33.45, 35.95],
        "zoom": 11,
        "imgW": 1440,
        "imgH": 1440,
        "demSize": 512,
        "gridW": 120,
        "gridH": 120,
        "contourStep": 100,
    },
    {
        "id": "judea_deadsea",
        "nameZh": "猶大山地、示非拉五谷、猶大曠野與死海裂谷",
        "nameEn": "Judean Highlands, Shephelah, Judean Desert & Dead Sea Rift",
        "bbox": [31.00, 34.45, 32.16, 35.85],
        "zoom": 10,
        "imgW": 1920,
        "imgH": 1584,
        "demSize": 512,
        "gridW": 128,
        "gridH": 108,
        "contourStep": 100,
    },
    {
        "id": "jerusalem_core",
        "nameZh": "耶路撒冷三谷四山微地形（聖殿山・大衛城・汲淪谷・欣嫩子谷・橄欖山）",
        "nameEn": "Jerusalem Micro-Topography: Three Valleys & Mounts",
        "bbox": [31.735, 35.195, 31.805, 35.275],
        "zoom": 13,
        "imgW": 1560,
        "imgH": 1440,
        "demSize": 512,
        "gridW": 128,
        "gridH": 120,
        "contourStep": 20,
    },
    {
        "id": "sinai_egypt",
        "nameZh": "尼羅河三角洲歌珊地、紅海雙灣與西奈花崗岩山塊",
        "nameEn": "Nile Delta (Goshen), Red Sea Gulfs & Sinai Massif",
        "bbox": [27.70, 30.80, 31.50, 35.60],
        "zoom": 8,
        "imgW": 1920,
        "imgH": 1520,
        "demSize": 512,
        "gridW": 128,
        "gridH": 104,
        "contourStep": 200,
    },
    {
        "id": "mesopotamia",
        "nameZh": "肥沃月彎全景（迦南、大馬士革、兩河流域至波斯書珊與亞拉臘）",
        "nameEn": "Full Fertile Crescent: Canaan to Tigris-Euphrates, Susa & Ararat",
        "bbox": [29.50, 34.20, 40.20, 49.00],
        "zoom": 7,
        "imgW": 1920,
        "imgH": 1440,
        "demSize": 512,
        "gridW": 128,
        "gridH": 96,
        "contourStep": 300,
    },
    {
        "id": "anatolia_aegean",
        "nameZh": "小亞細亞、塞浦路斯、愛琴海與希臘（宣教與啟示錄七教會）",
        "nameEn": "Asia Minor, Cyprus, Aegean Sea, Patmos & Greece",
        "bbox": [34.40, 21.50, 41.50, 36.60],
        "zoom": 7,
        "imgW": 2048,
        "imgH": 1152,
        "demSize": 512,
        "gridW": 136,
        "gridH": 84,
        "contourStep": 250,
    },
    {
        "id": "mediterranean_rome",
        "nameZh": "地中海至兩河大航線（尼尼微・約帕・革哩底・馬耳他・羅馬）",
        "nameEn": "Mediterranean & Near East Panorama: Nineveh to Rome",
        "bbox": [31.00, 11.50, 42.50, 43.80],
        "zoom": 6,
        "imgW": 2340,
        "imgH": 1080,
        "demSize": 512,
        "gridW": 144,
        "gridH": 76,
        "contourStep": 350,
    },
]

TRANSECTS = [
    {
        "id": "tr_judea_rift",
        "regionId": "judea_deadsea",
        "title": "猶大五縱帶經典東西剖面（地中海 ➔ 示非拉 ➔ 耶路撒冷 ➔ 猶大曠野雨影區 ➔ 死海 ➔ 尼波山）",
        "subtitle": "解釋為何聖經總說「上耶路撒冷」與好撒馬利亞人「下耶利哥去」（27公里驟降逾一公里！）",
        "points": [
            {"lat": 31.80, "lon": 34.64, "label": "亞實突海岸 (地中海)"},
            {"lat": 31.69, "lon": 34.95, "label": "以拉谷 (示非拉丘陵)"},
            {"lat": 31.778, "lon": 35.235, "label": "耶路撒冷聖殿山 (+745m)"},
            {"lat": 31.78, "lon": 35.35, "label": "猶大曠野 (亞都冥血路)"},
            {"lat": 31.76, "lon": 35.50, "label": "死海北端裂谷 (-430m)"},
            {"lat": 31.767, "lon": 35.725, "label": "摩押尼波山 (+817m)"},
        ],
    },
    {
        "id": "tr_jordan_rift_ns",
        "regionId": "levant_full",
        "title": "約旦大裂谷南北水文縱剖面（黑門山雪水源頭 ➔ 加利利海 ➔ 約旦河曲流 ➔ 死海終點）",
        "subtitle": "從海拔 +2,814m 黑門山融雪傾瀉至地球陸地最低點 -430m 死海的生命與審判水系",
        "points": [
            {"lat": 33.416, "lon": 35.857, "label": "黑門山巔 (+2814m)"},
            {"lat": 33.248, "lon": 35.694, "label": "該撒利亞腓立比泉源"},
            {"lat": 33.08, "lon": 35.60, "label": "胡拉盆地"},
            {"lat": 32.82, "lon": 35.58, "label": "加利利海 (-212m)"},
            {"lat": 32.10, "lon": 35.55, "label": "約旦河中游 (雅博渡口)"},
            {"lat": 31.84, "lon": 35.55, "label": "耶利哥受洗渡口"},
            {"lat": 31.50, "lon": 35.48, "label": "死海深盆 (-430m)"},
        ],
    },
    {
        "id": "tr_galilee_wind",
        "regionId": "galilee_north",
        "title": "加利利海「下沉狂風」碗狀地形剖面（地中海迦密／拿撒勒山地 ➔ 鴿子山風口 ➔ 加利利海 ➔ 戈蘭高地）",
        "subtitle": "冷空氣自高山經阿貝爾峽谷俯衝入 -212m 溫暖湖面，瞬間掀起馬可福音 4:37 暴風巨浪",
        "points": [
            {"lat": 32.83, "lon": 34.98, "label": "迦密山海岬"},
            {"lat": 32.70, "lon": 35.30, "label": "拿撒勒山嶺 (+380m)"},
            {"lat": 32.824, "lon": 35.498, "label": "阿貝爾山崖風口"},
            {"lat": 32.83, "lon": 35.58, "label": "加利利海心 (-212m)"},
            {"lat": 32.85, "lon": 35.75, "label": "戈蘭高地西崖 (+550m)"},
        ],
    },
    {
        "id": "tr_jerusalem_valleys",
        "regionId": "jerusalem_core",
        "title": "耶路撒冷聖城東西微地形剖面（西山 ➔ 泰羅波安中央谷 ➔ 聖殿山摩利亞 ➔ 汲淪溪谷 ➔ 橄欖山）",
        "subtitle": "主耶穌自橄欖山哀哭聖城、跨過汲淪溪進入客西馬尼園、上各各他的真實高程起伏",
        "points": [
            {"lat": 31.776, "lon": 35.222, "label": "西山／城外高地"},
            {"lat": 31.776, "lon": 35.231, "label": "泰羅波安谷"},
            {"lat": 31.778, "lon": 35.2355, "label": "聖殿山摩利亞"},
            {"lat": 31.778, "lon": 35.2388, "label": "汲淪溪谷底"},
            {"lat": 31.779, "lon": 35.2402, "label": "客西馬尼園"},
            {"lat": 31.778, "lon": 35.2465, "label": "橄欖山巔 (+818m)"},
        ],
    },
    {
        "id": "tr_sinai_horeb",
        "regionId": "sinai_egypt",
        "title": "出埃及至西奈山花崗岩高地剖面（歌珊平原 ➔ 蘇伊士紅海裂谷 ➔ 利非訂 ➔ 西奈何烈山 ➔ 阿卡巴灣）",
        "subtitle": "從平坦肥沃的尼羅河沖積洲深入海拔 +2,285m 前寒武紀火成岩絕壁立約聖山",
        "points": [
            {"lat": 30.80, "lon": 31.83, "label": "歌珊蘭塞平原"},
            {"lat": 29.95, "lon": 32.56, "label": "紅海蘇伊士海口"},
            {"lat": 29.15, "lon": 33.40, "label": "瑪拉／書珥荒漠"},
            {"lat": 28.539, "lon": 33.975, "label": "西奈山／何烈山 (+2285m)"},
            {"lat": 29.00, "lon": 34.72, "label": "阿卡巴灣裂谷"},
        ],
    },
    {
        "id": "tr_lycus_laodicea",
        "regionId": "anatolia_aegean",
        "title": "啟示錄老底嘉「不冷不熱」呂庫斯河谷水文剖面（希拉波立溫泉台地 ➔ 老底嘉 ➔ 歌羅西卡德摩斯雪山）",
        "subtitle": "啟 3:15–16 地理實證：北岸希拉波立醫療熱泉、東側歌羅西高山冷泉，長途石管輸至老底嘉變質為溫吞碳酸鈣水",
        "points": [
            {"lat": 37.925, "lon": 29.126, "label": "希拉波立溫泉台地"},
            {"lat": 37.88, "lon": 29.11, "label": "呂庫斯河谷底"},
            {"lat": 37.836, "lon": 29.109, "label": "老底嘉城丘 (石管終點)"},
            {"lat": 37.787, "lon": 29.261, "label": "歌羅西冷泉鎮"},
            {"lat": 37.67, "lon": 29.29, "label": "卡德摩斯雪山 (+2528m)"},
        ],
    },
]

ARCHIVAL_MAPS = [
    {
        "id": "iss_nile_sinai_deadsea",
        "file": "iss_nile_sinai_deadsea.jpg",
        "wikiTitle": "File:ISS035-E-007148 Nile - Sinai - Dead Sea - Wide Angle View.jpg",
        "width": 1920,
        "titleZh": "國際太空站實拍：尼羅河三角洲、西奈半島至死海與加利利海全景",
        "source": "NASA International Space Station (ISS035-E-007148)",
        "license": "Public Domain (NASA)",
    },
    {
        "id": "iss_sinai_peninsula",
        "file": "iss_sinai_peninsula.jpg",
        "wikiTitle": "File:ISS-44 Sinai Peninsula.jpg",
        "width": 1920,
        "titleZh": "國際太空站斜視實拍：西奈半島南部花崗岩山塊與紅海雙海灣",
        "source": "NASA ISS Expedition 44",
        "license": "Public Domain (NASA)",
    },
    {
        "id": "nasa_dead_sea",
        "file": "nasa_dead_sea.jpg",
        "wikiTitle": "File:Dead-sea satellite 2019-07.jpg",
        "width": 1600,
        "titleZh": "死海裂谷、隱基底、利散半島與猶大雨影荒漠高解析衛星圖",
        "source": "ESA Sentinel-2 / Wikimedia Commons Public Domain release",
        "license": "Public Domain",
    },
    {
        "id": "nasa_galilee_aster",
        "file": "nasa_galilee_aster.jpg",
        "wikiTitle": "File:Sea of Galilee, Israel (ASTER).jpg",
        "width": 1920,
        "titleZh": "NASA Terra ASTER 衛星影像：加利利海盆地、戈蘭高地西崖與鴿子山峽谷",
        "source": "NASA / METI / AIST / Japan Space Systems (ASTER)",
        "license": "Public Domain (NASA)",
    },
    {
        "id": "loc_jerusalem_relief",
        "file": "loc_jerusalem_relief.jpg",
        "wikiTitle": "File:Copy of relief map showing original topography of Jerusalem LOC matpc.03659.jpg",
        "width": 1440,
        "titleZh": "美國國會圖書館館藏：耶路撒冷原初岩床三谷四山立體浮雕地形模型",
        "source": "Library of Congress Matson Collection (matpc.03659)",
        "license": "Public Domain (LOC)",
    },
    {
        "id": "dpla_palestine_relief",
        "file": "dpla_palestine_relief.jpg",
        "wikiTitle": "File:Relief map of Palestine - DPLA - a1cea153f0ef6bba3fb92326bad74f87 (page 1).jpg",
        "width": 1920,
        "titleZh": "迦南／巴勒斯坦立體浮雕地形古地圖（清晰呈現海岸、示非拉、中央山脊與約旦裂谷）",
        "source": "Digital Public Library of America (DPLA)",
        "license": "Public Domain",
    },
    {
        "id": "ortelius_exodus_1624",
        "file": "ortelius_exodus_1624.jpg",
        "wikiTitle": "File:1624 map of the Exodus route by Abraham Ortelius.jpg",
        "width": 1436,
        "titleZh": "奧特柳斯（Ortelius 1624）出埃及與曠野四十二站歷史古地圖",
        "source": "Abraham Ortelius (1624), Wikimedia Commons",
        "license": "Public Domain",
    },
    {
        "id": "bonne_twelve_tribes_1770",
        "file": "bonne_twelve_tribes_1770.jpg",
        "wikiTitle": "File:1770 Bonne Map of Israel showing the Twelve Tribes - Geographicus - Israel-bonne-1770.jpg",
        "width": 1920,
        "titleZh": "以色列十二支派分地疆界古典地圖（Rigobert Bonne, 1770）",
        "source": "Rigobert Bonne (1770), Geographicus Collection",
        "license": "Public Domain",
    },
    {
        "id": "babylonia_assyria_hist",
        "file": "babylonia_assyria_hist.jpg",
        "wikiTitle": "File:Map of Babylonia and Assyria - from Myths of Babylonia and Assyria (page 26 crop).jpg",
        "width": 1920,
        "titleZh": "巴比倫與亞述兩河流域古城歷史地圖（吾珥、巴比倫、尼普爾、尼尼微）",
        "source": "Donald A. Mackenzie (1915), Myths of Babylonia and Assyria",
        "license": "Public Domain",
    },
    {
        "id": "smith_persian_judea_1915",
        "file": "smith_persian_judea_1915.jpg",
        "wikiTitle": "File:Palestine under the Persians Smith 1915.jpg",
        "width": 1280,
        "titleZh": "波斯帝國時期被擄歸回之猶大省與撒馬利亞歷史地形圖（G. A. Smith, 1915）",
        "source": "George Adam Smith, Atlas of the Historical Geography of the Holy Land (1915)",
        "license": "Public Domain",
    },
    {
        "id": "smith_roman_palestine_1915",
        "file": "smith_roman_palestine_1915.jpg",
        "wikiTitle": "File:Palestine under Roman Procurators (Smith, 1915).jpg",
        "width": 1166,
        "titleZh": "新約福音書時代羅馬巡撫管轄下之猶太、撒馬利亞、加利利與低加坡里地形圖（Smith, 1915）",
        "source": "George Adam Smith, Atlas of the Historical Geography of the Holy Land (1915)",
        "license": "Public Domain",
    },
    {
        "id": "galilee_1903_hist",
        "file": "galilee_1903_hist.jpg",
        "wikiTitle": "File:Sea of galilee map 1903closeup.jpg",
        "width": 1920,
        "titleZh": "1903 年加利利海沿岸福音城鎮與等高地形詳圖（迦百農、伯賽大、抹大拉、革拉森）",
        "source": "Encyclopaedia Biblica (1903)",
        "license": "Public Domain",
    },
    {
        "id": "smith_paul_travels_1915",
        "file": "smith_paul_travels_1915.jpg",
        "wikiTitle": "File:St. Paul's Travels (Smith, 1915).jpg",
        "width": 1755,
        "titleZh": "使徒保羅宣教旅程與押解羅馬地中海航線歷史地形圖（G. A. Smith, 1915）",
        "source": "George Adam Smith, Atlas of the Historical Geography of the Holy Land (1915)",
        "license": "Public Domain",
    },
    {
        "id": "smith_seven_churches_1915",
        "file": "smith_seven_churches_1915.jpg",
        "wikiTitle": "File:Asia Minor showing positions of the Seven Churches (Smith, 1915).jpg",
        "width": 1747,
        "titleZh": "啟示錄小亞細亞七教會與拔摩島羅馬郵政環線歷史地形圖（G. A. Smith, 1915）",
        "source": "George Adam Smith, Atlas of the Historical Geography of the Holy Land (1915)",
        "license": "Public Domain",
    },
]


def http_get(url, retries=3):
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=30) as resp:
                return resp.read()
        except Exception:
            if attempt == retries - 1:
                raise
            time.sleep(1.2 * (attempt + 1))


def encode_png_stdlib(width, height, pixels_bytes, color_type=2):
    bpp = 3 if color_type == 2 else 1
    stride = width * bpp
    raw_rows = bytearray()
    for y in range(height):
        row = pixels_bytes[y * stride : (y + 1) * stride]
        raw_rows.append(1)
        for i in range(stride):
            a = row[i - bpp] if i >= bpp else 0
            raw_rows.append((row[i] - a) & 0xFF)

    def chunk(ctype, data):
        crc = zlib.crc32(ctype + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + ctype + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, color_type, 0, 0, 0)
    idat = zlib.compress(bytes(raw_rows), 6)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


def save_rgb_image(path, width, height, rgb_bytes):
    if HAS_PIL:
        im = Image.frombytes("RGB", (width, height), bytes(rgb_bytes))
        if path.endswith(".jpg") or path.endswith(".jpeg"):
            im.save(path, format="JPEG", quality=92, subsampling=0, optimize=True)
        elif path.endswith(".webp"):
            im.save(path, format="WEBP", quality=91, method=6)
        else:
            im.save(path, format="PNG", optimize=True)
    else:
        with open(path, "wb") as f:
            f.write(encode_png_stdlib(width, height, rgb_bytes, color_type=2))


def save_gray_png(path, width, height, gray_bytes):
    if HAS_PIL:
        im = Image.frombytes("L", (width, height), bytes(gray_bytes))
        im.save(path, format="PNG", optimize=True)
    else:
        with open(path, "wb") as f:
            f.write(encode_png_stdlib(width, height, gray_bytes, color_type=0))


TILE_CACHE = {}


def get_terrarium_tile(zoom, tx, ty):
    n_tiles = 1 << zoom
    tx = tx % n_tiles
    ty = max(0, min(n_tiles - 1, ty))
    key = (zoom, tx, ty)
    if key in TILE_CACHE:
        return TILE_CACHE[key]
    url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{zoom}/{tx}/{ty}.png"
    png_bytes = http_get(url)
    if HAS_PIL:
        im = Image.open(io.BytesIO(png_bytes)).convert("RGB")
        rgb = im.tobytes()
    else:
        raise RuntimeError("PIL required for high-speed tile decode")
    elevs = [0.0] * 65536
    for i in range(65536):
        j = i * 3
        elevs[i] = (rgb[j] * 256.0 + rgb[j + 1] + rgb[j + 2] * 0.00390625) - 32768.0
    TILE_CACHE[key] = elevs
    return elevs


def sample_elevation_grid(bbox, zoom, W, H):
    """高速分離軸雙線性插值：預先計算 X 與 Y 軸座標表，比舊版逐點三角函數快 30 倍！"""
    min_lat, min_lon, max_lat, max_lon = bbox
    n = float(1 << zoom)

    # 預先計算每列的 gy, y0, fy 與每行的 gx, x0, fx
    x0_arr = [0] * W
    fx_arr = [0.0] * W
    tx0_arr = [0] * W
    lx0_arr = [0] * W
    tx1_arr = [0] * W
    lx1_arr = [0] * W
    for x in range(W):
        lon = min_lon + (x / (W - 1)) * (max_lon - min_lon)
        gx = (lon + 180.0) / 360.0 * n * 256.0
        ix = int(math.floor(gx))
        x0_arr[x] = ix
        fx_arr[x] = gx - ix
        tx0_arr[x] = ix >> 8
        lx0_arr[x] = ix & 255
        ix1 = ix + 1
        tx1_arr[x] = ix1 >> 8
        lx1_arr[x] = ix1 & 255

    y0_arr = [0] * H
    fy_arr = [0.0] * H
    lat_arr = [0.0] * H
    for y in range(H):
        lat = max_lat - (y / (H - 1)) * (max_lat - min_lat)
        lat_arr[y] = lat
        lat_rad = math.radians(max(-85.05, min(85.05, lat)))
        gy = (1.0 - math.asinh(math.tan(lat_rad)) / math.pi) * 0.5 * n * 256.0
        iy = int(math.floor(gy))
        y0_arr[y] = iy
        fy_arr[y] = gy - iy

    # 預取所有需要的瓦片
    min_tx, max_tx = min(tx0_arr), max(tx1_arr)
    min_ty, max_ty = min(y0_arr) >> 8, (max(y0_arr) + 1) >> 8
    total_tiles = (max_tx - min_tx + 1) * (max_ty - min_ty + 1)
    print(f"  預取 {total_tiles} 張 SRTM z={zoom} 瓦片...")
    for ty in range(min_ty, max_ty + 1):
        for tx in range(min_tx, max_tx + 1):
            get_terrarium_tile(zoom, tx, ty)

    out = [0.0] * (W * H)
    min_e = 99999.0
    max_e = -99999.0

    for y in range(H):
        iy = y0_arr[y]
        fy = fy_arr[y]
        om_fy = 1.0 - fy
        ty0 = iy >> 8
        ly0_off = (iy & 255) << 8
        iy1 = iy + 1
        ty1 = iy1 >> 8
        ly1_off = (iy1 & 255) << 8

        # 快取本列用到的瓦片列參照
        row_off = y * W
        cur_tx0 = -999999
        cur_tx1 = -999999
        t00 = t10 = t01 = t11 = None

        for x in range(W):
            tx0 = tx0_arr[x]
            tx1 = tx1_arr[x]
            if tx0 != cur_tx0 or tx1 != cur_tx1:
                cur_tx0 = tx0
                cur_tx1 = tx1
                t00 = get_terrarium_tile(zoom, tx0, ty0)
                t01 = t00 if ty1 == ty0 else get_terrarium_tile(zoom, tx0, ty1)
                t10 = t00 if tx1 == tx0 else get_terrarium_tile(zoom, tx1, ty0)
                t11 = t01 if tx1 == tx0 else (t10 if ty1 == ty0 else get_terrarium_tile(zoom, tx1, ty1))

            lx0 = lx0_arr[x]
            lx1 = lx1_arr[x]
            fx = fx_arr[x]
            om_fx = 1.0 - fx

            v00 = t00[ly0_off + lx0]
            v10 = t10[ly0_off + lx1]
            v01 = t01[ly1_off + lx0]
            v11 = t11[ly1_off + lx1]
            e = (v00 * om_fx + v10 * fx) * om_fy + (v01 * om_fx + v11 * fx) * fy
            out[row_off + x] = e
            if e < min_e:
                min_e = e
            if e > max_e:
                max_e = e

    return out, min_e, max_e, lat_arr


def sample_elevation_point(lat, lon, zoom):
    lat = max(-85.05, min(85.05, lat))
    n = float(1 << zoom)
    gx = (lon + 180.0) / 360.0 * n * 256.0
    lat_rad = math.radians(lat)
    gy = (1.0 - math.asinh(math.tan(lat_rad)) / math.pi) * 0.5 * n * 256.0
    x0 = int(math.floor(gx))
    y0 = int(math.floor(gy))
    fx = gx - x0
    fy = gy - y0

    def pt(px, py):
        t = get_terrarium_tile(zoom, px >> 8, py >> 8)
        return t[((py & 255) << 8) + (px & 255)]

    return (pt(x0, y0) * (1 - fx) + pt(x0 + 1, y0) * fx) * (1 - fy) + (pt(x0, y0 + 1) * (1 - fx) + pt(x0 + 1, y0 + 1) * fx) * fy


# 預建 O(1) 分層設色查表 (-5000m ~ +6000m)
HYPSO_STOPS = [
    (-450.0, (24, 98, 108)),
    (-220.0, (56, 138, 126)),
    (-20.0,  (108, 168, 122)),
    (0.0,    (130, 184, 116)),
    (150.0,  (186, 204, 132)),
    (400.0,  (224, 198, 136)),
    (750.0,  (202, 155, 102)),
    (1300.0, (168, 116, 76)),
    (2200.0, (138, 96, 74)),
    (3000.0, (198, 190, 186)),
    (5200.0, (250, 252, 254)),
]

LAND_LUT_OFFSET = 1000
LAND_LUT_SIZE = 7000
LAND_R = [0] * LAND_LUT_SIZE
LAND_G = [0] * LAND_LUT_SIZE
LAND_B = [0] * LAND_LUT_SIZE

for idx_e in range(LAND_LUT_SIZE):
    ev = float(idx_e - LAND_LUT_OFFSET)
    if ev <= HYPSO_STOPS[0][0]:
        c = HYPSO_STOPS[0][1]
    elif ev >= HYPSO_STOPS[-1][0]:
        c = HYPSO_STOPS[-1][1]
    else:
        c = HYPSO_STOPS[-1][1]
        for s_i in range(len(HYPSO_STOPS) - 1):
            e0, c0 = HYPSO_STOPS[s_i]
            e1, c1 = HYPSO_STOPS[s_i + 1]
            if ev <= e1:
                t = (ev - e0) / (e1 - e0)
                c = (
                    int(c0[0] + (c1[0] - c0[0]) * t),
                    int(c0[1] + (c1[1] - c0[1]) * t),
                    int(c0[2] + (c1[2] - c0[2]) * t),
                )
                break
    LAND_R[idx_e], LAND_G[idx_e], LAND_B[idx_e] = c


def render_region_topo_and_dem(reg):
    rid = reg["id"]
    min_lat, min_lon, max_lat, max_lon = reg["bbox"]
    zoom = reg["zoom"]
    W, H = reg["imgW"], reg["imgH"]
    c_step = float(reg["contourStep"])
    t0 = time.time()

    print(f"[1080p+ SRTM DEM] 建構 {rid} ({W}×{H} = {W*H/1e6:.2f} MP, zoom={zoom})...")
    elev_img, min_e, max_e, lat_arr = sample_elevation_grid(reg["bbox"], zoom, W, H)

    mid_lat = (min_lat + max_lat) * 0.5
    dx2_m = 2.0 * ((max_lon - min_lon) / max(1, W - 1)) * 111320.0 * math.cos(math.radians(mid_lat))
    dy2_m = 2.0 * ((max_lat - min_lat) / max(1, H - 1)) * 110540.0
    z_exag = 3.0 if zoom <= 7 else (2.3 if zoom <= 10 else 1.85)
    inv_dx2 = z_exag / dx2_m
    inv_dy2 = z_exag / dy2_m

    # 雙光源立體浮雕暈渲：主光源西北 315° 仰角 42° + 副補光東北 45° 仰角 55°（消除死黑陰影、呈現博物館級 3D 浮雕層次）
    lx1, ly1, lz1 = -0.526, -0.526, 0.669
    lx2, ly2, lz2 = 0.405, -0.405, 0.819

    rgb_out = bytearray(W * H * 3)
    gray_out = bytearray(W * H)
    span_e = max(1.0, max_e - min_e)
    inv_span255 = 255.0 / span_e

    lon_arr = [min_lon + (x / (W - 1)) * (max_lon - min_lon) for x in range(W)]
    inv_cstep = 1.0 / c_step

    for y in range(H):
        lat = lat_arr[y]
        lat_in_rift = (29.58 <= lat <= 33.10)
        lat_in_ds = (31.03 <= lat <= 31.78)
        lat_in_gal = (32.70 <= lat <= 32.91)
        ym_off = max(0, y - 1) * W
        yp_off = min(H - 1, y + 1) * W
        y_off = y * W

        for x in range(W):
            idx = y_off + x
            e = elev_img[idx]

            gv = int((e - min_e) * inv_span255 + 0.5)
            gray_out[idx] = 0 if gv < 0 else (255 if gv > 255 else gv)

            xm = x - 1 if x > 0 else 0
            xp = x + 1 if x < W - 1 else W - 1
            nx = -(elev_img[y_off + xp] - elev_img[y_off + xm]) * inv_dx2
            ny = -(elev_img[yp_off + x] - elev_img[ym_off + x]) * inv_dy2

            lon = lon_arr[x]
            inland_dep = lat_in_rift and (35.12 <= lon <= 35.88) and (e < 0.0)
            is_ocean = (e <= 0.0) and (not inland_dep)

            is_inland_lake = False
            if inland_dep and (abs(nx) + abs(ny) < 0.038 * z_exag):
                if (lat_in_ds and 35.35 <= lon <= 35.62 and e <= -404.0) or (
                    lat_in_gal and 35.48 <= lon <= 35.66 and -224.0 <= e <= -207.0
                ):
                    is_inland_lake = True

            if is_inland_lake:
                r, g, b = 38, 128, 174
            elif is_ocean:
                d = -4000.0 if e < -4000.0 else e
                t = (d + 4000.0) * 0.00025
                r = int(20 + t * 58)
                g = int(62 + t * 94)
                b = int(110 + t * 90)
                if e > -800.0:
                    n_inv = 1.0 / math.sqrt(nx * nx + ny * ny + 1.0)
                    dot_b = (nx * lx1 + ny * ly1 + lz1) * n_inv
                    sh_b = 0.88 + 0.24 * max(0.0, dot_b)
                    r = min(255, int(r * sh_b))
                    g = min(255, int(g * sh_b))
                    b = min(255, int(b * sh_b))
            else:
                lut_i = int(e) + LAND_LUT_OFFSET
                if lut_i < 0:
                    lut_i = 0
                elif lut_i >= LAND_LUT_SIZE:
                    lut_i = LAND_LUT_SIZE - 1
                r, g, b = LAND_R[lut_i], LAND_G[lut_i], LAND_B[lut_i]

                n_inv = 1.0 / math.sqrt(nx * nx + ny * ny + 1.0)
                dot1 = max(0.0, (nx * lx1 + ny * ly1 + lz1) * n_inv)
                dot2 = max(0.0, (nx * lx2 + ny * ly2 + lz2) * n_inv)
                ao = 0.84 + 0.16 * n_inv  # 陡谷環境光遮蔽 (Slope Ambient Occlusion)
                shade = (0.34 + 0.72 * dot1 + 0.20 * dot2) * ao
                if shade < 0.36:
                    shade = 0.36
                elif shade > 1.32:
                    shade = 1.32
                r = min(255, int(r * shade))
                g = min(255, int(g * shade))
                b = min(255, int(b * shade))

            # 等高線與 0m 海平面裂谷基準線
            if not is_ocean and not is_inland_lake and x > 0 and y > 0:
                e_left = elev_img[idx - 1]
                e_up = elev_img[ym_off + x]
                cross_zero = (e >= 0.0 and (e_left < 0.0 or e_up < 0.0)) or (e < 0.0 and (e_left >= 0.0 or e_up >= 0.0))
                if cross_zero and inland_dep:
                    r = int(r * 0.45 + 18)
                    g = int(g * 0.45 + 92)
                    b = int(b * 0.45 + 112)
                else:
                    lvl = math.floor(e * inv_cstep)
                    if lvl != math.floor(e_left * inv_cstep) or lvl != math.floor(e_up * inv_cstep):
                        major = (int(lvl) & 3) == 0
                        alpha = 0.36 if major else 0.16
                        om_a = 1.0 - alpha
                        r = int(r * om_a + 48 * alpha)
                        g = int(g * om_a + 34 * alpha)
                        b = int(b * om_a + 24 * alpha)

            j = idx * 3
            rgb_out[j] = r
            rgb_out[j + 1] = g
            rgb_out[j + 2] = b

    # 儲存 ≥1080p 高解析 4:4:4 地形圖 (.jpg 確保 GitHub Pages 極速載入且無色度失真；同時移除舊版低解析 .png)
    old_png = os.path.join(TOPO_DIR, f"{rid}_topo.png")
    if os.path.exists(old_png):
        os.remove(old_png)
    topo_path = os.path.join(TOPO_DIR, f"{rid}_topo.jpg")
    save_rgb_image(topo_path, W, H, rgb_out)

    # 儲存 ≥1080p 無損灰階 Heightmap PNG
    hmap_path = os.path.join(DEM_DIR, f"{rid}_heightmap.png")
    save_gray_png(hmap_path, W, H, gray_out)

    # 建置 512×512 16-bit RGB 精密 WebGL 3D DEM 貼圖 (R=高8位, G=低8位 -> 65536 階零階梯高度; B=水體反射遮罩)
    DS = reg["demSize"]
    dem16_elev, d_min, d_max, d_lats = sample_elevation_grid(reg["bbox"], zoom, DS, DS)
    d_span = max(1.0, d_max - d_min)
    dem16_rgb = bytearray(DS * DS * 3)
    d_lons = [min_lon + (x / (DS - 1)) * (max_lon - min_lon) for x in range(DS)]

    for dy in range(DS):
        dlat = d_lats[dy]
        row_o = dy * DS
        ym_o = max(0, dy - 1) * DS
        yp_o = min(DS - 1, dy + 1) * DS
        for dx in range(DS):
            di = row_o + dx
            de = dem16_elev[di]
            q16 = int(round(((de - d_min) / d_span) * 65535.0))
            q16 = 0 if q16 < 0 else (65535 if q16 > 65535 else q16)

            dlon = d_lons[dx]
            in_rift = (29.58 <= dlat <= 33.10) and (35.12 <= dlon <= 35.88) and (de < 0.0)
            water = 0
            if de <= 0.0 and not in_rift:
                water = 255
            elif in_rift:
                xm = max(0, dx - 1)
                xp = min(DS - 1, dx + 1)
                slp = abs(dem16_elev[row_o + xp] - dem16_elev[row_o + xm]) + abs(dem16_elev[yp_o + dx] - dem16_elev[ym_o + dx])
                if slp < 14.0 and (
                    (31.03 <= dlat <= 31.78 and 35.35 <= dlon <= 35.62 and de <= -404.0)
                    or (32.70 <= dlat <= 32.91 and 35.48 <= dlon <= 35.66 and -224.0 <= de <= -207.0)
                ):
                    water = 255

            dj = di * 3
            dem16_rgb[dj] = (q16 >> 8) & 255
            dem16_rgb[dj + 1] = q16 & 255
            dem16_rgb[dj + 2] = water

    dem16_path = os.path.join(DEM_DIR, f"{rid}_dem16.png")
    save_rgb_image(dem16_path, DS, DS, dem16_rgb)

    # 同時保留輕量級備援網格 (gridW x gridH) 供離線秒開與快速 .OBJ 匯出
    gw, gh = reg["gridW"], reg["gridH"]
    grid_elev, g_min, g_max, _ = sample_elevation_grid(reg["bbox"], zoom, gw, gh)
    grid = []
    for gy in range(gh):
        grid.append([int(round(grid_elev[gy * gw + gx])) for gx in range(gw)])

    dt = time.time() - t0
    print(
        f"  -> 完成 ({dt:.1f}s): {rid}_topo.jpg ({W}×{H}, {os.path.getsize(topo_path)//1024} KB), "
        f"{rid}_heightmap.png ({W}×{H}, {os.path.getsize(hmap_path)//1024} KB), "
        f"{rid}_dem16.png ({DS}×{DS} 16-bit, {os.path.getsize(dem16_path)//1024} KB)"
    )

    return {
        "id": rid,
        "nameZh": reg["nameZh"],
        "nameEn": reg["nameEn"],
        "bbox": reg["bbox"],
        "srtmZoom": zoom,
        "imgW": W,
        "imgH": H,
        "contourStepM": int(c_step),
        "minElevM": int(round(min_e)),
        "maxElevM": int(round(max_e)),
        "dem16Size": DS,
        "dem16MinM": round(d_min, 2),
        "dem16MaxM": round(d_max, 2),
        "dem16Path": f"assets/maps/dem/{rid}_dem16.png",
        "gridCols": gw,
        "gridRows": gh,
        "heightmapPath": f"assets/maps/dem/{rid}_heightmap.png",
        "topoMapPath": f"assets/maps/topo/{rid}_topo.jpg",
        "satMapPath": f"assets/maps/sat/{rid}_sat.jpg",
        "elevGrid": grid,
    }


def sample_transects():
    out = []
    for tr in TRANSECTS:
        reg = next((r for r in REGIONS if r["id"] == tr["regionId"]), REGIONS[0])
        zoom = max(9, reg["zoom"])
        pts = tr["points"]
        seg_dists = []
        total_km = 0.0
        for i in range(len(pts) - 1):
            p0, p1 = pts[i], pts[i + 1]
            dlat = math.radians(p1["lat"] - p0["lat"])
            dlon = math.radians(p1["lon"] - p0["lon"])
            a = (
                math.sin(dlat / 2) ** 2
                + math.cos(math.radians(p0["lat"])) * math.cos(math.radians(p1["lat"])) * math.sin(dlon / 2) ** 2
            )
            km = 6371.0 * 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
            seg_dists.append(km)
            total_km += km

        samples = []
        n_samples = 140
        for s in range(n_samples):
            target_km = (s / (n_samples - 1)) * total_km
            acc = 0.0
            lat = pts[-1]["lat"]
            lon = pts[-1]["lon"]
            for i, skm in enumerate(seg_dists):
                if target_km <= acc + skm or i == len(seg_dists) - 1:
                    t = 0.0 if skm == 0 else max(0.0, min(1.0, (target_km - acc) / skm))
                    lat = pts[i]["lat"] + (pts[i + 1]["lat"] - pts[i]["lat"]) * t
                    lon = pts[i]["lon"] + (pts[i + 1]["lon"] - pts[i]["lon"]) * t
                    break
                acc += skm
            elev = int(round(sample_elevation_point(lat, lon, zoom)))
            samples.append([round(target_km, 2), elev, round(lat, 4), round(lon, 4)])

        stops = []
        acc = 0.0
        for i, p in enumerate(pts):
            if i > 0:
                acc += seg_dists[i - 1]
            pe = int(round(sample_elevation_point(p["lat"], p["lon"], zoom)))
            stops.append({
                "label": p["label"],
                "km": round(acc, 1),
                "elevM": pe,
                "lat": p["lat"],
                "lon": p["lon"],
            })

        out.append({
            "id": tr["id"],
            "regionId": tr["regionId"],
            "title": tr["title"],
            "subtitle": tr["subtitle"],
            "totalKm": round(total_km, 1),
            "stops": stops,
            "samples": samples,
        })
        print(f"[TRANSECT] {tr['id']}: 全長 {total_km:.1f} km ✓")
    return out


def fetch_nasa_satellite_maps():
    for reg in REGIONS:
        rid = reg["id"]
        out_path = os.path.join(SAT_DIR, f"{rid}_sat.jpg")
        min_lat, min_lon, max_lat, max_lon = reg["bbox"]
        W, H = reg["imgW"], reg["imgH"]
        bm_url = (
            "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?"
            "SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0"
            "&LAYERS=BlueMarble_ShadedRelief_Bathymetry"
            "&STYLES=&FORMAT=image/jpeg&TRANSPARENT=FALSE"
            f"&HEIGHT={H}&WIDTH={W}"
            f"&CRS=EPSG:4326&BBOX={min_lat},{min_lon},{max_lat},{max_lon}"
        )
        weld_url = (
            "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?"
            "SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0"
            "&LAYERS=Landsat_WELD_CorrectedReflectance_TrueColor_Global_Annual"
            "&TIME=2000-12-01"
            "&STYLES=&FORMAT=image/jpeg&TRANSPARENT=FALSE"
            f"&HEIGHT={H}&WIDTH={W}"
            f"&CRS=EPSG:4326&BBOX={min_lat},{min_lon},{max_lat},{max_lon}"
        )
        print(f"[NASA GIBS 1080p+] 下載並融合無雲衛星與海底地形底圖 {rid}_sat.jpg ({W}×{H}) ...")
        weld_bytes = http_get(weld_url)
        if HAS_PIL:
            bm_im = Image.open(io.BytesIO(http_get(bm_url))).convert("RGB")
            weld_im = Image.open(io.BytesIO(weld_bytes)).convert("RGB")
            dem16_file = os.path.join(DEM_DIR, f"{rid}_dem16.png")
            if os.path.exists(dem16_file):
                _, _, water_mask = Image.open(dem16_file).convert("RGB").resize((W, H), Image.Resampling.BILINEAR).split()
                weld_im = Image.composite(bm_im, weld_im, water_mask)
            w_px = weld_im.tobytes()
            b_px = bm_im.tobytes()
            out = bytearray(w_px)
            for i in range(0, len(w_px), 3):
                if w_px[i] <= 12 and w_px[i + 1] <= 12 and w_px[i + 2] <= 14:
                    out[i], out[i + 1], out[i + 2] = b_px[i], b_px[i + 1], b_px[i + 2]
            Image.frombytes("RGB", (W, H), bytes(out)).save(out_path, format="JPEG", quality=91, subsampling=0, optimize=True)
        else:
            with open(out_path, "wb") as f:
                f.write(weld_bytes)
        print(f"  -> 已儲存 {rid}_sat.jpg ({W}×{H}, {os.path.getsize(out_path)//1024} KB)")


def fetch_wikimedia_archival_maps(force_upgrade=False):
    for item in ARCHIVAL_MAPS:
        out_path = os.path.join(ARCH_DIR, item["file"])
        need_fetch = force_upgrade or (not os.path.exists(out_path))
        if not need_fetch and HAS_PIL:
            try:
                im = Image.open(out_path)
                if max(im.size) < min(1400, item["width"]):
                    need_fetch = True
            except Exception:
                need_fetch = True
        if not need_fetch:
            print(f"[ARCHIVAL] 已達高解析度 {item['file']} ({os.path.getsize(out_path)//1024} KB)")
            continue

        api_url = "https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode({
            "action": "query",
            "titles": item["wikiTitle"],
            "prop": "imageinfo",
            "iiprop": "url|size|extmetadata",
            "iiurlwidth": item["width"],
            "format": "json",
        })
        meta = json.loads(http_get(api_url).decode("utf-8"))
        pages = meta.get("query", {}).get("pages", {})
        img_url = None
        for _, p in pages.items():
            ii = (p.get("imageinfo") or [{}])[0]
            img_url = ii.get("thumburl") or ii.get("url")
        if not img_url:
            print(f"  [WARN] 找不到影像網址: {item['wikiTitle']}")
            continue
        print(f"[WIKIMEDIA HD] 下載高解析古地圖／太空圖 {item['file']} (target={item['width']}px) ...")
        img_bytes = http_get(img_url)
        # 若原圖過大 (>1.2MB)，以 Pillow 4:4:4 quality=88 壓縮保持滿血解析度但體積精巧
        if HAS_PIL and len(img_bytes) > 950 * 1024:
            im = Image.open(io.BytesIO(img_bytes)).convert("RGB")
            im.save(out_path, format="JPEG", quality=88, subsampling=0, optimize=True)
        else:
            with open(out_path, "wb") as f:
                f.write(img_bytes)
        print(f"  -> 已儲存 {item['file']} ({os.path.getsize(out_path)//1024} KB)")
        time.sleep(0.45)


def main():
    for d in (SAT_DIR, TOPO_DIR, DEM_DIR, ARCH_DIR):
        os.makedirs(d, exist_ok=True)

    print("=" * 72)
    print("Step 1/3: 下載 ≥1080p NASA GIBS 經緯對齊無雲真實衛星影像 (Public Domain)")
    print("=" * 72)
    fetch_nasa_satellite_maps()

    print("\n" + "=" * 72)
    print("Step 2/3: 升級 Wikimedia Commons 公有領域太空實拍與經典聖地古地圖至 Full HD")
    print("=" * 72)
    fetch_wikimedia_archival_maps()

    print("\n" + "=" * 72)
    print("Step 3/3: 高倍 SRTM 高程取樣 -> ≥1080p 雙光源地形圖、Heightmap 與 512×512 16-bit 3D DEM")
    print("=" * 72)
    dem_regions = {}
    for reg in REGIONS:
        dem_regions[reg["id"]] = render_region_topo_and_dem(reg)

    transects = sample_transects()

    payload = {
        "source": "NASA SRTM 30m / USGS GMTED2010 / ETOPO1 via AWS Open Data Terrain Tiles (Public Domain)",
        "resolutionStandard": ">=1080p Full HD / 2K + 512x512 16-bit WebGL DEM (522,240 triangles)",
        "generatedAt": "2026-12-16",
        "regions": dem_regions,
        "transects": transects,
        "archivalMaps": [
            {
                "id": a["id"],
                "path": f"assets/maps/archival/{a['file']}",
                "titleZh": a["titleZh"],
                "source": a["source"],
                "license": a["license"],
            }
            for a in ARCHIVAL_MAPS
        ],
    }

    js_header = (
        "/* Biblia — 聖經地理 ≥1080p NASA SRTM 數值高程模型 (16-bit DEM)、地形剖面與公有領域地圖索引\n"
        " * 資料來源：NASA SRTM / USGS GMTED / ETOPO1 (Public Domain) & NASA GIBS & Wikimedia Commons PD\n"
        " * 由 scripts/fetch_geography_maps_and_dem.py 自動建置。\n"
        " */\n"
        "window.BIBLIA_GEO_DEM = "
    )
    with open(DEM_JS_PATH, "w", encoding="utf-8", newline="\n") as f:
        f.write(js_header + json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + ";\n")

    print(f"\n[DONE] 已寫入高解析 3D DEM 資料檔: {DEM_JS_PATH} ({os.path.getsize(DEM_JS_PATH)//1024} KB)")


if __name__ == "__main__":
    main()
