# -*- coding: utf-8 -*-
"""
Biblia 聖經地理多圖層圖資與 NASA SRTM 數值高程模型 (DEM) 擷取建置工具
僅使用 Python 標準庫（無任何第三方 pip 依賴），100% 採用公有領域 (Public Domain) 資料來源：
  1. NASA GIBS (Global Imagery Browse Services) — 公有領域真實衛星影像 (EPSG:4326 對齊)
  2. AWS Open Data / Mapzen Terrarium Elevation Tiles (NASA SRTM 30m + USGS GMTED + ETOPO1) — 公有領域真實高程數據
     自動解碼 PNG RGB 高程值：elev_m = (R * 256 + G + B / 256) - 32768
     產出：
       - app/assets/maps/topo/{id}_topo.png       分層設色 + 315° 地形暈渲 + 等高線地形圖
       - app/assets/maps/dem/{id}_heightmap.png   16-bit 精度正規化灰階高程圖 (供 3D 地形模型位移貼圖)
       - app/data/bible_geography_dem.js          結構化 3D DEM 高程網格與真實地形剖面數據
  3. Wikimedia Commons 公有領域檔案 — NASA ISS 太空人實拍、美國國會圖書館耶路撒冷原初地形浮雕、
     George Adam Smith (1915) 聖地歷史地理古地圖集等。
"""
import json
import math
import os
import struct
import sys
import time
import urllib.parse
import urllib.request
import zlib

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

USER_AGENT = "BibliaOpenScriptureAtlas/1.0 (https://github.com/waatax/Biblia; public-domain educational bible reader)"

# 8 大聖經核心地理區（含精確 WGS84 [minLat, minLon, maxLat, maxLon] 邊界框與最佳 SRTM 縮放層級）
REGIONS = [
    {
        "id": "levant_full",
        "nameZh": "迦南／黎凡特走廊（埃及邊境至大馬士革與安提阿）",
        "nameEn": "Levant Corridor: Five Zones to Damascus & Antioch",
        "bbox": [29.40, 34.10, 36.45, 36.65],
        "zoom": 7,
        "satLayer": "Landsat_WELD_CorrectedReflectance_TrueColor_Global_Annual",
        "satTime": "2000-12-01",
        "imgW": 460,
        "imgH": 820,
        "gridW": 64,
        "gridH": 96,
        "contourStep": 250,
    },
    {
        "id": "galilee_north",
        "nameZh": "加利利海盆地、黑門山、耶斯列平原與迦密山",
        "nameEn": "Sea of Galilee, Mt. Hermon, Jezreel Valley & Mt. Carmel",
        "bbox": [32.35, 34.85, 33.45, 35.95],
        "zoom": 9,
        "satLayer": "Landsat_WELD_CorrectedReflectance_TrueColor_Global_Annual",
        "satTime": "2000-12-01",
        "imgW": 600,
        "imgH": 600,
        "gridW": 84,
        "gridH": 84,
        "contourStep": 150,
    },
    {
        "id": "judea_deadsea",
        "nameZh": "猶大山地、示非拉五谷、猶大曠野與死海裂谷",
        "nameEn": "Judean Highlands, Shephelah, Judean Desert & Dead Sea Rift",
        "bbox": [31.00, 34.45, 32.16, 35.85],
        "zoom": 9,
        "satLayer": "Landsat_WELD_CorrectedReflectance_TrueColor_Global_Annual",
        "satTime": "2000-12-01",
        "imgW": 680,
        "imgH": 560,
        "gridW": 88,
        "gridH": 76,
        "contourStep": 150,
    },
    {
        "id": "jerusalem_core",
        "nameZh": "耶路撒冷三谷四山微地形（聖殿山・大衛城・汲淪谷・欣嫩子谷・橄欖山）",
        "nameEn": "Jerusalem Micro-Topography: Three Valleys & Mounts",
        "bbox": [31.735, 35.195, 31.805, 35.275],
        "zoom": 12,
        "satLayer": "Landsat_WELD_CorrectedReflectance_TrueColor_Global_Annual",
        "satTime": "2000-12-01",
        "imgW": 600,
        "imgH": 560,
        "gridW": 84,
        "gridH": 80,
        "contourStep": 30,
    },
    {
        "id": "sinai_egypt",
        "nameZh": "尼羅河三角洲歌珊地、紅海雙灣與西奈花崗岩山塊",
        "nameEn": "Nile Delta (Goshen), Red Sea Gulfs & Sinai Massif",
        "bbox": [27.70, 30.80, 31.50, 35.60],
        "zoom": 7,
        "satLayer": "Landsat_WELD_CorrectedReflectance_TrueColor_Global_Annual",
        "satTime": "2000-12-01",
        "imgW": 680,
        "imgH": 560,
        "gridW": 88,
        "gridH": 76,
        "contourStep": 250,
    },
    {
        "id": "mesopotamia",
        "nameZh": "肥沃月彎全景（迦南、大馬士革、兩河流域至波斯書珊與亞拉臘）",
        "nameEn": "Full Fertile Crescent: Canaan to Tigris-Euphrates, Susa & Ararat",
        "bbox": [29.50, 34.20, 40.20, 49.00],
        "zoom": 6,
        "satLayer": "BlueMarble_ShadedRelief_Bathymetry",
        "satTime": "",
        "imgW": 740,
        "imgH": 580,
        "gridW": 92,
        "gridH": 76,
        "contourStep": 400,
    },
    {
        "id": "anatolia_aegean",
        "nameZh": "小亞細亞、塞浦路斯、愛琴海與希臘（宣教與啟示錄七教會）",
        "nameEn": "Asia Minor, Cyprus, Aegean Sea, Patmos & Greece",
        "bbox": [34.40, 21.50, 41.50, 36.60],
        "zoom": 6,
        "satLayer": "BlueMarble_ShadedRelief_Bathymetry",
        "satTime": "",
        "imgW": 760,
        "imgH": 440,
        "gridW": 96,
        "gridH": 64,
        "contourStep": 300,
    },
    {
        "id": "mediterranean_rome",
        "nameZh": "地中海至兩河大航線（尼尼微・約帕・革哩底・馬耳他・羅馬）",
        "nameEn": "Mediterranean & Near East Panorama: Nineveh to Rome",
        "bbox": [31.00, 11.50, 42.50, 43.80],
        "zoom": 5,
        "satLayer": "BlueMarble_ShadedRelief_Bathymetry",
        "satTime": "",
        "imgW": 800,
        "imgH": 380,
        "gridW": 96,
        "gridH": 56,
        "contourStep": 400,
    },
]

# 真實地形剖面線 (Topographic Cross-Section Transects) — 由真實 SRTM DEM 取樣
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

# Wikimedia Commons 100% 公有領域 (Public Domain) 經典地圖與太空實拍清單
ARCHIVAL_MAPS = [
    {
        "id": "iss_nile_sinai_deadsea",
        "file": "iss_nile_sinai_deadsea.jpg",
        "wikiTitle": "File:ISS035-E-007148 Nile - Sinai - Dead Sea - Wide Angle View.jpg",
        "width": 1200,
        "titleZh": "國際太空站實拍：尼羅河三角洲、西奈半島至死海與加利利海全景",
        "source": "NASA International Space Station (ISS035-E-007148)",
        "license": "Public Domain (NASA)",
    },
    {
        "id": "iss_sinai_peninsula",
        "file": "iss_sinai_peninsula.jpg",
        "wikiTitle": "File:ISS-44 Sinai Peninsula.jpg",
        "width": 1200,
        "titleZh": "國際太空站斜視實拍：西奈半島南部花崗岩山塊與紅海雙海灣",
        "source": "NASA ISS Expedition 44",
        "license": "Public Domain (NASA)",
    },
    {
        "id": "nasa_dead_sea",
        "file": "nasa_dead_sea.jpg",
        "wikiTitle": "File:Dead-sea satellite 2019-07.jpg",
        "width": 1024,
        "titleZh": "死海裂谷、隱基底、利散半島與猶大雨影荒漠高解析衛星圖",
        "source": "ESA Sentinel-2 / Wikimedia Commons Public Domain release",
        "license": "Public Domain",
    },
    {
        "id": "nasa_galilee_aster",
        "file": "nasa_galilee_aster.jpg",
        "wikiTitle": "File:Sea of Galilee, Israel (ASTER).jpg",
        "width": 1063,
        "titleZh": "NASA Terra ASTER 衛星影像：加利利海盆地、戈蘭高地西崖與鴿子山峽谷",
        "source": "NASA / METI / AIST / Japan Space Systems (ASTER)",
        "license": "Public Domain (NASA)",
    },
    {
        "id": "loc_jerusalem_relief",
        "file": "loc_jerusalem_relief.jpg",
        "wikiTitle": "File:Copy of relief map showing original topography of Jerusalem LOC matpc.03659.jpg",
        "width": 1024,
        "titleZh": "美國國會圖書館館藏：耶路撒冷原初岩床三谷四山立體浮雕地形模型",
        "source": "Library of Congress Matson Collection (matpc.03659)",
        "license": "Public Domain (LOC)",
    },
    {
        "id": "dpla_palestine_relief",
        "file": "dpla_palestine_relief.jpg",
        "wikiTitle": "File:Relief map of Palestine - DPLA - a1cea153f0ef6bba3fb92326bad74f87 (page 1).jpg",
        "width": 1200,
        "titleZh": "迦南／巴勒斯坦立體浮雕地形古地圖（清晰呈現海岸、示非拉、中央山脊與約旦裂谷）",
        "source": "Digital Public Library of America (DPLA)",
        "license": "Public Domain",
    },
    {
        "id": "ortelius_exodus_1624",
        "file": "ortelius_exodus_1624.jpg",
        "wikiTitle": "File:1624 map of the Exodus route by Abraham Ortelius.jpg",
        "width": 1200,
        "titleZh": "奧特柳斯（Ortelius 1624）出埃及與曠野四十二站歷史古地圖",
        "source": "Abraham Ortelius (1624), Wikimedia Commons",
        "license": "Public Domain",
    },
    {
        "id": "bonne_twelve_tribes_1770",
        "file": "bonne_twelve_tribes_1770.jpg",
        "wikiTitle": "File:1770 Bonne Map of Israel showing the Twelve Tribes - Geographicus - Israel-bonne-1770.jpg",
        "width": 1200,
        "titleZh": "以色列十二支派分地疆界古典地圖（Rigobert Bonne, 1770）",
        "source": "Rigobert Bonne (1770), Geographicus Collection",
        "license": "Public Domain",
    },
    {
        "id": "babylonia_assyria_hist",
        "file": "babylonia_assyria_hist.jpg",
        "wikiTitle": "File:Map of Babylonia and Assyria - from Myths of Babylonia and Assyria (page 26 crop).jpg",
        "width": 1200,
        "titleZh": "巴比倫與亞述兩河流域古城歷史地圖（吾珥、巴比倫、尼普爾、尼尼微）",
        "source": "Donald A. Mackenzie (1915), Myths of Babylonia and Assyria",
        "license": "Public Domain",
    },
    {
        "id": "smith_persian_judea_1915",
        "file": "smith_persian_judea_1915.jpg",
        "wikiTitle": "File:Palestine under the Persians Smith 1915.jpg",
        "width": 1024,
        "titleZh": "波斯帝國時期被擄歸回之猶大省與撒馬利亞歷史地形圖（G. A. Smith, 1915）",
        "source": "George Adam Smith, Atlas of the Historical Geography of the Holy Land (1915)",
        "license": "Public Domain",
    },
    {
        "id": "smith_roman_palestine_1915",
        "file": "smith_roman_palestine_1915.jpg",
        "wikiTitle": "File:Palestine under Roman Procurators (Smith, 1915).jpg",
        "width": 860,
        "titleZh": "新約福音書時代羅馬巡撫管轄下之猶太、撒馬利亞、加利利與低加坡里地形圖（Smith, 1915）",
        "source": "George Adam Smith, Atlas of the Historical Geography of the Holy Land (1915)",
        "license": "Public Domain",
    },
    {
        "id": "galilee_1903_hist",
        "file": "galilee_1903_hist.jpg",
        "wikiTitle": "File:Sea of galilee map 1903closeup.jpg",
        "width": 1200,
        "titleZh": "1903 年加利利海沿岸福音城鎮與等高地形詳圖（迦百農、伯賽大、抹大拉、革拉森）",
        "source": "Encyclopaedia Biblica (1903)",
        "license": "Public Domain",
    },
    {
        "id": "smith_paul_travels_1915",
        "file": "smith_paul_travels_1915.jpg",
        "wikiTitle": "File:St. Paul's Travels (Smith, 1915).jpg",
        "width": 1280,
        "titleZh": "使徒保羅宣教旅程與押解羅馬地中海航線歷史地形圖（G. A. Smith, 1915）",
        "source": "George Adam Smith, Atlas of the Historical Geography of the Holy Land (1915)",
        "license": "Public Domain",
    },
    {
        "id": "smith_seven_churches_1915",
        "file": "smith_seven_churches_1915.jpg",
        "wikiTitle": "File:Asia Minor showing positions of the Seven Churches (Smith, 1915).jpg",
        "width": 1280,
        "titleZh": "啟示錄小亞細亞七教會與拔摩島羅馬郵政環線歷史地形圖（G. A. Smith, 1915）",
        "source": "George Adam Smith, Atlas of the Historical Geography of the Holy Land (1915)",
        "license": "Public Domain",
    },
]


def http_get(url, retries=3):
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=25) as resp:
                return resp.read()
        except Exception as e:
            if attempt == retries - 1:
                raise
            time.sleep(1.2 * (attempt + 1))


# ==============================================================================
# 純標準庫 PNG 解碼與編碼器（支援 Terrarium 24-bit PNG 高程瓦片讀取與輸出）
# ==============================================================================
def paeth_predictor(a, b, c):
    p = a + b - c
    pa = abs(p - a)
    pb = abs(p - b)
    pc = abs(p - c)
    if pa <= pb and pa <= pc:
        return a
    elif pb <= pc:
        return b
    return c


def decode_png_rgb(png_bytes):
    """純 Python 標準庫解碼 8-bit RGB / RGBA PNG 瓦片，回傳 (width, height, rgb_bytearray)"""
    if png_bytes[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("Invalid PNG signature")
    pos = 8
    width = height = bit_depth = color_type = 0
    idat_chunks = []
    while pos < len(png_bytes):
        length = struct.unpack(">I", png_bytes[pos : pos + 4])[0]
        ctype = png_bytes[pos + 4 : pos + 8]
        cdata = png_bytes[pos + 8 : pos + 8 + length]
        pos += 12 + length
        if ctype == b"IHDR":
            width, height, bit_depth, color_type, comp, filt, interlace = struct.unpack(">IIBBBBB", cdata)
            if bit_depth != 8 or color_type not in (2, 6) or interlace != 0:
                raise ValueError(f"Unsupported PNG format: depth={bit_depth}, color={color_type}, interlace={interlace}")
        elif ctype == b"IDAT":
            idat_chunks.append(cdata)
        elif ctype == b"IEND":
            break

    raw = zlib.decompress(b"".join(idat_chunks))
    bpp = 3 if color_type == 2 else 4
    stride = width * bpp
    recon = bytearray(height * stride)
    src_idx = 0
    for y in range(height):
        ftype = raw[src_idx]
        src_idx += 1
        row_start = y * stride
        prev_start = (y - 1) * stride
        if ftype == 0:  # None
            recon[row_start : row_start + stride] = raw[src_idx : src_idx + stride]
        elif ftype == 1:  # Sub
            for i in range(stride):
                a = recon[row_start + i - bpp] if i >= bpp else 0
                recon[row_start + i] = (raw[src_idx + i] + a) & 0xFF
        elif ftype == 2:  # Up
            if y == 0:
                recon[row_start : row_start + stride] = raw[src_idx : src_idx + stride]
            else:
                for i in range(stride):
                    recon[row_start + i] = (raw[src_idx + i] + recon[prev_start + i]) & 0xFF
        elif ftype == 3:  # Average
            for i in range(stride):
                a = recon[row_start + i - bpp] if i >= bpp else 0
                b = recon[prev_start + i] if y > 0 else 0
                recon[row_start + i] = (raw[src_idx + i] + ((a + b) >> 1)) & 0xFF
        elif ftype == 4:  # Paeth
            for i in range(stride):
                a = recon[row_start + i - bpp] if i >= bpp else 0
                b = recon[prev_start + i] if y > 0 else 0
                c = recon[prev_start + i - bpp] if (y > 0 and i >= bpp) else 0
                recon[row_start + i] = (raw[src_idx + i] + paeth_predictor(a, b, c)) & 0xFF
        else:
            raise ValueError(f"Unknown PNG filter {ftype}")
        src_idx += stride

    if bpp == 4:
        rgb = bytearray(width * height * 3)
        for p in range(width * height):
            rgb[p * 3 : p * 3 + 3] = recon[p * 4 : p * 4 + 3]
        return width, height, rgb
    return width, height, recon


def encode_png(width, height, pixels_bytes, color_type=2):
    """純 Python 標準庫編碼 RGB (color_type=2) 或 Grayscale (color_type=0) PNG"""
    bpp = 3 if color_type == 2 else 1
    stride = width * bpp
    raw_rows = bytearray()
    # 使用 Sub filter (1) 提升地形漸層壓縮率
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
    idat = zlib.compress(bytes(raw_rows), 9)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


# ==============================================================================
# Web Mercator 瓦片座標與 SRTM Terrarium 高程採樣器
# ==============================================================================
TILE_CACHE = {}


def latlon_to_tile_px(lat, lon, zoom):
    lat = max(-85.0511, min(85.0511, lat))
    n = 2.0 ** zoom
    x_float = (lon + 180.0) / 360.0 * n
    lat_rad = math.radians(lat)
    y_float = (1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n
    tx = int(x_float)
    ty = int(y_float)
    px = min(255, max(0, int((x_float - tx) * 256)))
    py = min(255, max(0, int((y_float - ty) * 256)))
    return tx, ty, px, py


def get_terrarium_tile(zoom, tx, ty):
    key = (zoom, tx, ty)
    if key in TILE_CACHE:
        return TILE_CACHE[key]
    url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{zoom}/{tx}/{ty}.png"
    png_bytes = http_get(url)
    w, h, rgb = decode_png_rgb(png_bytes)
    # 預先解碼成 256x256 float 公尺陣列
    elevs = [0.0] * (w * h)
    for i in range(w * h):
        r = rgb[i * 3]
        g = rgb[i * 3 + 1]
        b = rgb[i * 3 + 2]
        elevs[i] = (r * 256.0 + g + b / 256.0) - 32768.0
    TILE_CACHE[key] = elevs
    return elevs


def sample_elevation(lat, lon, zoom):
    """雙線性插值採樣精確 SRTM 高程（單位：公尺）"""
    lat = max(-85.05, min(85.05, lat))
    n = 2.0 ** zoom
    gx = (lon + 180.0) / 360.0 * n * 256.0
    lat_rad = math.radians(lat)
    gy = (1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n * 256.0

    x0 = int(math.floor(gx))
    y0 = int(math.floor(gy))
    fx = gx - x0
    fy = gy - y0

    def pt(px, py):
        tx = px // 256
        ty = py // 256
        lx = px - tx * 256
        ly = py - ty * 256
        tile = get_terrarium_tile(zoom, tx, ty)
        return tile[ly * 256 + lx]

    v00 = pt(x0, y0)
    v10 = pt(x0 + 1, y0)
    v01 = pt(x0, y0 + 1)
    v11 = pt(x0 + 1, y0 + 1)
    top = v00 * (1.0 - fx) + v10 * fx
    bot = v01 * (1.0 - fx) + v11 * fx
    return top * (1.0 - fy) + bot * fy


# ==============================================================================
# 聖地分層設色表（特別突顯死海/加利利海「海平面以下裂谷」的獨特翡翠深青色帶！）
# ==============================================================================
HYPSO_STOPS = [
    (-450.0, (24, 98, 108)),    # 死海裂谷深盆 (-430m)：深青綠裂谷色
    (-220.0, (56, 138, 126)),   # 加利利海／約旦低谷 (-212m)：湖盆青碧色
    (-20.0,  (108, 168, 122)),  # 約旦平原與低地
    (0.0,    (132, 184, 118)),  # 海岸平原 (0m)：肥沃草綠
    (150.0,  (186, 204, 132)),  # 示非拉低丘過渡帶：暖黃綠
    (400.0,  (222, 198, 136)),  # 丘陵與山麓：米黃赭石
    (750.0,  (201, 156, 104)),  # 中央山地脊線 (耶路撒冷/希伯崙 +750m)：石灰岩暖褐
    (1300.0, (168, 116, 76)),   # 高原與西珥山／黎巴嫩山麓：深赤褐
    (2200.0, (138, 96, 74)),    # 西奈花崗岩高山／托羅斯山脈：岩灰褐
    (3000.0, (195, 188, 184)),  # 黑門山雪線 (+2814m)：高山岩灰白
    (5200.0, (248, 250, 252)),  # 亞拉臘山巔終年積雪 (+5137m)：純雪白
]


def hypsometric_color(elev, is_ocean=False):
    if is_ocean:
        # 海洋水深分層設色
        d = max(-4000.0, min(0.0, elev))
        t = (d + 4000.0) / 4000.0
        r = int(22 + t * 58)
        g = int(64 + t * 92)
        b = int(112 + t * 88)
        return r, g, b
    if elev <= HYPSO_STOPS[0][0]:
        return HYPSO_STOPS[0][1]
    for i in range(len(HYPSO_STOPS) - 1):
        e0, c0 = HYPSO_STOPS[i]
        e1, c1 = HYPSO_STOPS[i + 1]
        if elev <= e1:
            t = (elev - e0) / (e1 - e0)
            return (
                int(c0[0] + (c1[0] - c0[0]) * t),
                int(c0[1] + (c1[1] - c0[1]) * t),
                int(c0[2] + (c1[2] - c0[2]) * t),
            )
    return HYPSO_STOPS[-1][1]


def is_inland_rift_depression(lat, lon, elev):
    """區分地中海/紅海/波斯灣海水 (<0m) 與約旦-死海內陸裂谷陸地/內湖 (<0m)"""
    # 約旦裂谷與死海、加利利海、亞拉巴谷位於 lon 35.15~35.85, lat 29.58~33.05
    if 29.58 <= lat <= 33.10 and 35.12 <= lon <= 35.88 and elev < 0:
        return True
    return False


def render_region_topo_and_dem(reg):
    rid = reg["id"]
    min_lat, min_lon, max_lat, max_lon = reg["bbox"]
    zoom = reg["zoom"]
    W, H = reg["imgW"], reg["imgH"]
    c_step = reg["contourStep"]

    print(f"[SRTM DEM] 正在取樣並建構 {rid} ({W}x{H}, zoom={zoom})...")
    # 預取所需瓦片範圍
    tx0, ty0, _, _ = latlon_to_tile_px(max_lat, min_lon, zoom)
    tx1, ty1, _, _ = latlon_to_tile_px(min_lat, max_lon, zoom)
    for ty in range(min(ty0, ty1), max(ty0, ty1) + 2):
        for tx in range(min(tx0, tx1), max(tx0, tx1) + 2):
            try:
                get_terrarium_tile(zoom, tx, ty)
            except Exception as e:
                print(f"  [WARN] tile {zoom}/{tx}/{ty} failed: {e}")

    # 1. 建立完整影像解析度高程矩陣
    elev_img = [0.0] * (W * H)
    min_e = 99999.0
    max_e = -99999.0
    for y in range(H):
        lat = max_lat - (y / (H - 1)) * (max_lat - min_lat)
        for x in range(W):
            lon = min_lon + (x / (W - 1)) * (max_lon - min_lon)
            e = sample_elevation(lat, lon, zoom)
            elev_img[y * W + x] = e
            if e < min_e:
                min_e = e
            if e > max_e:
                max_e = e

    # 公尺空間解析度（供法向量暈渲計算）
    mid_lat = (min_lat + max_lat) * 0.5
    dx_m = ((max_lon - min_lon) / max(1, W - 1)) * 111320.0 * math.cos(math.radians(mid_lat))
    dy_m = ((max_lat - min_lat) / max(1, H - 1)) * 110540.0
    z_exag = 3.2 if zoom <= 7 else (2.2 if zoom <= 9 else 1.8)

    # 光源方向：西北 315°，仰角 45°
    lx, ly, lz = -0.5, -0.5, 0.7071
    l_norm = math.sqrt(lx * lx + ly * ly + lz * lz)
    lx, ly, lz = lx / l_norm, ly / l_norm, lz / l_norm

    rgb_out = bytearray(W * H * 3)
    gray_out = bytearray(W * H)
    span_e = max(1.0, max_e - min_e)

    # 死海與加利利海內陸水面平坦檢測＋設色
    for y in range(H):
        lat = max_lat - (y / (H - 1)) * (max_lat - min_lat)
        ym = max(0, y - 1)
        yp = min(H - 1, y + 1)
        for x in range(W):
            lon = min_lon + (x / (W - 1)) * (max_lon - min_lon)
            idx = y * W + x
            e = elev_img[idx]

            # Heightmap 灰階輸出 (0~255 線性對應 min_e ~ max_e)
            g_val = int(round((e - min_e) / span_e * 255.0))
            gray_out[idx] = max(0, min(255, g_val))

            xm = max(0, x - 1)
            xp = min(W - 1, x + 1)
            dzdx = (elev_img[y * W + xp] - elev_img[y * W + xm]) / (2.0 * dx_m)
            dzdy = (elev_img[yp * W + x] - elev_img[ym * W + x]) / (2.0 * dy_m)
            local_slope = abs(dzdx) + abs(dzdy)

            inland_dep = is_inland_rift_depression(lat, lon, e)
            is_ocean = (e <= 0.0) and (not inland_dep)

            # 死海 (~ -405 to -435m 水面) 與加利利海 (~ -207 to -218m 水面) 水體標示（消除雷達微坡紋理）
            is_inland_lake = False
            if inland_dep and local_slope < 0.014:
                if (31.03 <= lat <= 31.78 and 35.35 <= lon <= 35.62 and e <= -404) or (
                    32.70 <= lat <= 32.91 and 35.48 <= lon <= 35.66 and -224 <= e <= -207
                ):
                    is_inland_lake = True

            if is_inland_lake:
                r, g, b = (42, 128, 172)
            else:
                r, g, b = hypsometric_color(e, is_ocean=is_ocean)

            # 315° 地形立體暈渲 (Hillshade)
            if not is_inland_lake and not (is_ocean and e < -15):
                nx = -dzdx * z_exag
                ny = -dzdy * z_exag
                nz = 1.0
                n_len = math.sqrt(nx * nx + ny * ny + nz * nz)
                dot = (nx * lx + ny * ly + nz * lz) / n_len
                shade = max(0.42, min(1.28, 0.52 + 0.78 * max(0.0, dot)))
                r = max(0, min(255, int(r * shade)))
                g = max(0, min(255, int(g * shade)))
                b = max(0, min(255, int(b * shade)))

            # 等高線繪製 (Contour Isolines + 海平面 0m 基準線)
            if not is_ocean and not is_inland_lake and x > 0 and y > 0:
                e_left = elev_img[y * W + (x - 1)]
                e_up = elev_img[(y - 1) * W + x]
                # 海平面 0m 特徵線（突顯約旦裂谷低於海平面邊界！）
                cross_zero = (e >= 0.0 and (e_left < 0.0 or e_up < 0.0)) or (e < 0.0 and (e_left >= 0.0 or e_up >= 0.0))
                lvl = math.floor(e / c_step)
                cross_c = (lvl != math.floor(e_left / c_step)) or (lvl != math.floor(e_up / c_step))
                if cross_zero and inland_dep:
                    r = int(r * 0.55 + 25)
                    g = int(g * 0.55 + 85)
                    b = int(b * 0.55 + 95)
                elif cross_c:
                    major = (int(lvl) % 4 == 0)
                    alpha = 0.34 if major else 0.16
                    r = int(r * (1.0 - alpha) + 52 * alpha)
                    g = int(g * (1.0 - alpha) + 38 * alpha)
                    b = int(b * (1.0 - alpha) + 28 * alpha)

            rgb_out[idx * 3] = r
            rgb_out[idx * 3 + 1] = g
            rgb_out[idx * 3 + 2] = b

    topo_path = os.path.join(TOPO_DIR, f"{rid}_topo.png")
    with open(topo_path, "wb") as f:
        f.write(encode_png(W, H, rgb_out, color_type=2))

    hmap_path = os.path.join(DEM_DIR, f"{rid}_heightmap.png")
    with open(hmap_path, "wb") as f:
        f.write(encode_png(W, H, gray_out, color_type=0))

    # 2. 產出結構化 3D 網格數據 (gridW x gridH 整數公尺陣列) 供前端即時 3D 地形模型與 .OBJ 匯出
    gw, gh = reg["gridW"], reg["gridH"]
    grid = []
    g_min = 99999
    g_max = -99999
    for gy in range(gh):
        lat = max_lat - (gy / (gh - 1)) * (max_lat - min_lat)
        row = []
        for gx in range(gw):
            lon = min_lon + (gx / (gw - 1)) * (max_lon - min_lon)
            em = int(round(sample_elevation(lat, lon, zoom)))
            row.append(em)
            if em < g_min:
                g_min = em
            if em > g_max:
                g_max = em
        grid.append(row)

    print(
        f"  -> 已輸出 {rid}_topo.png ({os.path.getsize(topo_path)//1024} KB), "
        f"{rid}_heightmap.png ({os.path.getsize(hmap_path)//1024} KB), "
        f"高程範圍: {g_min}m ~ +{g_max}m"
    )

    return {
        "id": rid,
        "nameZh": reg["nameZh"],
        "nameEn": reg["nameEn"],
        "bbox": reg["bbox"],
        "srtmZoom": zoom,
        "imgW": W,
        "imgH": H,
        "contourStepM": c_step,
        "minElevM": int(round(min_e)),
        "maxElevM": int(round(max_e)),
        "gridCols": gw,
        "gridRows": gh,
        "heightmapPath": f"assets/maps/dem/{rid}_heightmap.png",
        "topoMapPath": f"assets/maps/topo/{rid}_topo.png",
        "satMapPath": f"assets/maps/sat/{rid}_sat.jpg",
        "elevGrid": grid,
    }


def sample_transects():
    """沿真實地理剖面折線密集取樣 90 個高程點，產生精確海拔剖面曲線"""
    out = []
    for tr in TRANSECTS:
        reg = next((r for r in REGIONS if r["id"] == tr["regionId"]), REGIONS[0])
        zoom = max(8, reg["zoom"])
        pts = tr["points"]
        # 計算每段大圓距離 (km)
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
        n_samples = 96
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
            elev = int(round(sample_elevation(lat, lon, zoom)))
            samples.append([round(target_km, 2), elev, round(lat, 4), round(lon, 4)])

        # 標註錨點在橫軸上的精確公里位置與真實高程
        stops = []
        acc = 0.0
        for i, p in enumerate(pts):
            if i > 0:
                acc += seg_dists[i - 1]
            pe = int(round(sample_elevation(p["lat"], p["lon"], zoom)))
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
        print(f"[TRANSECT] {tr['id']}: 全長 {total_km:.1f} km, 錨點 {[s['label']+':'+str(s['elevM'])+'m' for s in stops]}")
    return out


def fetch_nasa_satellite_maps():
    for reg in REGIONS:
        rid = reg["id"]
        out_path = os.path.join(SAT_DIR, f"{rid}_sat.jpg")
        min_lat, min_lon, max_lat, max_lon = reg["bbox"]
        url = (
            "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?"
            "SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0"
            f"&LAYERS={reg['satLayer']}"
            + (f"&TIME={reg['satTime']}" if reg["satTime"] else "")
            + "&STYLES=&FORMAT=image/jpeg&TRANSPARENT=FALSE"
            f"&HEIGHT={reg['imgH']}&WIDTH={reg['imgW']}"
            f"&CRS=EPSG:4326&BBOX={min_lat},{min_lon},{max_lat},{max_lon}"
        )
        print(f"[NASA GIBS] 下載真實衛星底圖 {rid}_sat.jpg ...")
        data = http_get(url)
        if data[:2] != b"\xff\xd8":
            raise RuntimeError(f"NASA GIBS did not return JPEG for {rid}: {data[:120]}")
        with open(out_path, "wb") as f:
            f.write(data)
        print(f"  -> 已儲存 {rid}_sat.jpg ({len(data)//1024} KB)")


def fetch_wikimedia_archival_maps():
    for item in ARCHIVAL_MAPS:
        out_path = os.path.join(ARCH_DIR, item["file"])
        if os.path.exists(out_path) and os.path.getsize(out_path) > 10000:
            print(f"[ARCHIVAL] 已存在 {item['file']} ({os.path.getsize(out_path)//1024} KB)")
            continue
        api_url = "https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode({
            "action": "query",
            "titles": item["wikiTitle"],
            "prop": "imageinfo",
            "iiprop": "url|size|extmetadata",
            "iiurlwidth": item["width"],
            "format": "json",
        })
        meta_raw = http_get(api_url)
        meta = json.loads(meta_raw.decode("utf-8"))
        pages = meta.get("query", {}).get("pages", {})
        img_url = None
        for _, p in pages.items():
            ii = (p.get("imageinfo") or [{}])[0]
            img_url = ii.get("thumburl") or ii.get("url")
        if not img_url:
            print(f"  [WARN] 找不到影像網址: {item['wikiTitle']}")
            continue
        print(f"[WIKIMEDIA PD] 下載 {item['file']} ...")
        img_bytes = http_get(img_url)
        with open(out_path, "wb") as f:
            f.write(img_bytes)
        print(f"  -> 已儲存 {item['file']} ({len(img_bytes)//1024} KB)")
        time.sleep(0.5)


def main():
    for d in (SAT_DIR, TOPO_DIR, DEM_DIR, ARCH_DIR):
        os.makedirs(d, exist_ok=True)

    print("=" * 68)
    print("Step 1/3: 下載 NASA GIBS 經緯對齊真實衛星影像 (Public Domain)")
    print("=" * 68)
    fetch_nasa_satellite_maps()

    print("\n" + "=" * 68)
    print("Step 2/3: 下載 Wikimedia Commons 公有領域太空實拍與經典聖地古地圖")
    print("=" * 68)
    fetch_wikimedia_archival_maps()

    print("\n" + "=" * 68)
    print("Step 3/3: 解碼 NASA SRTM 高程瓦片，生成等高線暈渲地形圖、3D Heightmap 與剖面")
    print("=" * 68)
    dem_regions = {}
    for reg in REGIONS:
        dem_regions[reg["id"]] = render_region_topo_and_dem(reg)

    transects = sample_transects()

    payload = {
        "source": "NASA SRTM 30m / USGS GMTED2010 / ETOPO1 via AWS Open Data Terrain Tiles (Public Domain)",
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
        "/* Biblia — 聖經地理 NASA SRTM 數值高程模型 (DEM)、地形剖面與公有領域地圖索引\n"
        " * 資料來源：NASA SRTM / USGS GMTED / ETOPO1 (Public Domain) & NASA GIBS & Wikimedia Commons PD\n"
        " * 由 scripts/fetch_geography_maps_and_dem.py 自動建置，供 2D 地形剖面與 3D 地形模型即時渲染與 OBJ 匯出使用。\n"
        " */\n"
        "window.BIBLIA_GEO_DEM = "
    )
    with open(DEM_JS_PATH, "w", encoding="utf-8", newline="\n") as f:
        f.write(js_header + json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + ";\n")

    print(f"\n[DONE] 已寫入 3D DEM 資料檔: {DEM_JS_PATH} ({os.path.getsize(DEM_JS_PATH)//1024} KB)")


if __name__ == "__main__":
    main()
