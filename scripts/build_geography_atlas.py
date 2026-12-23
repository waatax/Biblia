# -*- coding: utf-8 -*-
"""
編譯與驗證 Biblia 聖經地理全景圖集結構化資料庫 (app/data/bible_geography_atlas.js)
  - 自動從內建和合本 (app/data/text/zh_unv/*.js) 提取逐字精確經文引文
  - 驗證所有章節引用、經緯度座標、DEM 區域 ID、剖面 ID 與歷史圖檔路徑
  - 建立全本聖經 66 卷 × 章節對應地理場景索引 (bookSceneMap)，供閱讀器雙欄研經台即時聯動
"""
import csv
import json
import math
import os
import re
import sys

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))

from gen_geography_atlas.scenes_ot import SCENES_OT
from gen_geography_atlas.scenes_nt import ERAS, MACRO_FRAMEWORK, SCENES_NT
from gen_geography_atlas.trajectories import TRAJECTORIES
from gen_geography_atlas.human_geo import (
    CLIMOGRAPHS,
    FIVE_ZONES_HUMAN_EXTRA,
    REGION_HUMAN_GEO,
    SCENE_HUMAN_GEO,
    SEVEN_SPECIES_AND_TRADES,
    TRAJECTORY_HUMAN_GEO,
)
from gen_geography_atlas.era_economy import (
    ERA_ECONOMY_DOSSIERS,
    WEIGHTS_AND_CURRENCIES,
)

OUT_JS = os.path.join(ROOT, "app", "data", "bible_geography_atlas.js")
DEM_JS = os.path.join(ROOT, "app", "data", "bible_geography_dem.js")
UNV_DIR = os.path.join(ROOT, "app", "data", "text", "zh_unv")
BOOKS_CSV = os.path.join(ROOT, "config", "books.csv")


def load_books():
    books_by_zh = {}
    books_by_no = {}
    with open(BOOKS_CSV, "r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            no = int(row["book_no"])
            zh = row["name_zh"].strip()
            ab = row["chineses"].strip()
            nch = int(row["chapters"])
            info = {"no": no, "zh": zh, "ab": ab, "nch": nch}
            books_by_no[no] = info
            books_by_zh[zh] = info
            books_by_zh[ab] = info
    books_by_zh["約壹"] = books_by_no[62]
    books_by_zh["約貳"] = books_by_no[63]
    books_by_zh["約參"] = books_by_no[64]
    return books_by_no, books_by_zh


UNV_CACHE = {}


def load_unv_book(book_no):
    if book_no in UNV_CACHE:
        return UNV_CACHE[book_no]
    p = os.path.join(UNV_DIR, f"{book_no:02d}.js")
    with open(p, "r", encoding="utf-8") as f:
        txt = f.read().strip()
    m = re.search(r"BIBLIA\.layer\([^,]+,[^,]+,[^,]+,(\{.*\})\);?\s*$", txt, re.S)
    if not m:
        raise ValueError(f"Cannot parse zh_unv/{book_no:02d}.js")
    obj = json.loads(m.group(1))
    chap_map = {}
    for idx, sec_info in enumerate(obj["s"]):
        chap_no = sec_info[0]
        chap_map[chap_no] = obj["t"][idx]
    UNV_CACHE[book_no] = chap_map
    return chap_map


def get_unv_verse(ref_str, books_by_zh):
    """解析如 '創世記 11:3' 或 '馬可福音 4:37-39' 並回傳內建和合本精確經文"""
    m = re.match(r"^\s*([\u4e00-\u9fa5]+)\s*(\d+):(\d+)(?:[-–](\d+))?\s*$", ref_str)
    if not m:
        raise ValueError(f"無法解析經文引用格式: {ref_str}")
    bname, ch_s, v1_s, v2_s = m.group(1), int(m.group(2)), int(m.group(3)), m.group(4)
    if bname not in books_by_zh:
        raise ValueError(f"未知書卷名稱: {bname} ({ref_str})")
    b = books_by_zh[bname]
    chaps = load_unv_book(b["no"])
    if ch_s not in chaps:
        raise ValueError(f"章數超出範圍: {ref_str}")
    verses = chaps[ch_s]
    v2 = int(v2_s) if v2_s else v1_s
    if v1_s < 1 or v2 > len(verses) or v1_s > v2:
        raise ValueError(f"節數超出範圍 ({len(verses)} 節): {ref_str}")
    return "".join(verses[v1_s - 1 : v2]), b["no"], ch_s, v1_s


def sample_region_elev(reg_info, lat, lon):
    """由內建 SRTM DEM 網格雙線性內插實測海拔（公尺）"""
    grid = reg_info["elevGrid"]
    rows = len(grid)
    cols = len(grid[0])
    min_lat, min_lon, max_lat, max_lon = reg_info["bbox"]
    u = max(0.0, min(1.0, (lon - min_lon) / (max_lon - min_lon)))
    v = max(0.0, min(1.0, (max_lat - lat) / (max_lat - min_lat)))
    gx = u * (cols - 1)
    gy = v * (rows - 1)
    x0 = int(math.floor(gx))
    y0 = int(math.floor(gy))
    x1 = min(cols - 1, x0 + 1)
    y1 = min(rows - 1, y0 + 1)
    fx = gx - x0
    fy = gy - y0
    e00 = grid[y0][x0]
    e10 = grid[y0][x1]
    e01 = grid[y1][x0]
    e11 = grid[y1][x1]
    return int(round((e00 * (1 - fx) + e10 * fx) * (1 - fy) + (e01 * (1 - fx) + e11 * fx) * fy))


def haversine_km(lat1, lon1, lat2, lon2):
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(a)))


def load_jesus_red_letter():
    p = os.path.join(ROOT, "app", "data", "jesus_red_letter.js")
    if not os.path.exists(p):
        return {}
    raw = open(p, encoding="utf-8").read()
    marker = "window.BIBLIA_JESUS_RED_LETTER = "
    idx = raw.find(marker)
    if idx < 0:
        return {}
    return json.loads(raw[idx + len(marker):].rstrip(";\n\r "))


def extract_red_saying(ref_str, books_by_zh, rl_data):
    v_text, b_no, ch_no, v_no = get_unv_verse(ref_str, books_by_zh)
    spans_map = (rl_data.get("spans") or {}).get(str(b_no), {})
    val = spans_map.get(f"{ch_no}:{v_no}")
    if not val:
        raise ValueError(f"redSayingRef {ref_str} 在 jesus_red_letter.js 中非耶穌紅字經節！")
    if val == 1:
        red_txt = v_text
    else:
        red_txt = "".join(v_text[s:e] for s, e in val)
    return red_txt.strip()


def load_terrain_facts():
    """耶穌行蹤的站點海拔與沿路里程，由 build_footsteps_routes.js 在 30–60 公尺高程上算出"""
    p = os.path.join(ROOT, "scripts", "gen_jesus_footsteps", "terrain_facts.json")
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def load_trajectory_facts():
    """其餘五條足跡的實走里程與站點海拔（由 scripts/build_trajectory_routes.js 產生）"""
    p = os.path.join(ROOT, "scripts", "gen_geography_atlas", "trajectory_facts.json")
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def compile_trajectories(dem_data, books_by_zh):
    rl_data = load_jesus_red_letter()
    facts = load_terrain_facts()
    traj_facts = load_trajectory_facts()
    compiled = []
    book_traj_map = {}
    total_stops = 0
    for idx, tr in enumerate(TRAJECTORIES, start=1):
        assert tr["order"] == idx, f"軌跡順序不連續: {tr['id']}"
        compiled_legs = []
        tr_stops = 0
        tr_km = 0.0
        for leg_idx, leg in enumerate(tr["legs"]):
            rid = leg["regionId"]
            assert rid in dem_data["regions"], f"軌跡 {tr['id']} 路段 {leg['id']} 無效 regionId: {rid}"
            reg = dem_data["regions"][rid]
            min_lat, min_lon, max_lat, max_lon = reg["bbox"]
            compiled_stops = []
            leg_km = 0.0
            prev_pt = None
            for s_idx, st in enumerate(leg["stops"], start=1):
                lat, lon = st["lat"], st["lon"]
                if not (min_lat <= lat <= max_lat and min_lon <= lon <= max_lon):
                    raise ValueError(
                        f"軌跡 {tr['id']}/{leg['id']} 站點「{st['n']}」[{lat}, {lon}] "
                        f"超出區域 {rid} bbox {reg['bbox']}！"
                    )
                v_text, b_no, ch_no, v_no = get_unv_verse(st["ref"], books_by_zh)
                term = st.get("matchTerm") or st["n"].split("（")[0]
                if term not in v_text:
                    raise ValueError(
                        f"軌跡 {tr['id']}/{leg['id']} 站點「{st['n']}」檢索詞「{term}」未出現在和合本 {st['ref']}：\n  {v_text}"
                    )
                elev_m = facts["stopElev"][tr_stops] if tr["id"] == "tr_jesus" else st.get("elevM", traj_facts[leg["id"]]["elev"][s_idx - 1])
                if elev_m is None:
                    elev_m = sample_region_elev(reg, lat, lon)
                if prev_pt is not None:
                    leg_km += haversine_km(prev_pt[0], prev_pt[1], lat, lon)
                prev_pt = (lat, lon)
                stop_obj = {
                    "seq": s_idx,
                    "n": st["n"],
                    "lat": lat,
                    "lon": lon,
                    "elevM": elev_m,
                    "ref": st["ref"],
                    "event": st["event"],
                    "verseQuote": v_text,
                    "jumpBookNo": b_no,
                    "jumpChap": ch_no,
                    "jumpVerse": v_no,
                    "tentative": bool(st.get("tentative", False)),
                }
                if st.get("dateTag"):
                    stop_obj["dateTag"] = st["dateTag"]
                if st.get("parallelRefs"):
                    stop_obj["parallelRefs"] = st["parallelRefs"]
                if st.get("footstepChap"):
                    stop_obj["footstepChap"] = st["footstepChap"]
                if st.get("redSayingRef"):
                    stop_obj["redSayingRef"] = st["redSayingRef"]
                    stop_obj["redSaying"] = extract_red_saying(st["redSayingRef"], books_by_zh, rl_data)
                compiled_stops.append(stop_obj)
                tr_stops += 1
                total_stops += 1
            if tr["id"] == "tr_jesus":
                leg_km = facts["legKm"][leg_idx]
            else:
                leg_km = traj_facts[leg["id"]]["km"]
            tr_km += leg_km
            leg_obj = {
                "id": leg["id"],
                "label": leg["label"],
                "scriptureRange": leg["scriptureRange"],
                "regionId": rid,
                "color": leg["color"],
                "summary": leg["summary"],
                "approxKm": int(round(leg_km)),
                "stopCount": len(compiled_stops),
                "stops": compiled_stops,
            }
            if leg.get("dateSpan"):
                leg_obj["dateSpan"] = leg["dateSpan"]
            if leg.get("passoverAnchor"):
                leg_obj["passoverAnchor"] = leg["passoverAnchor"]
            if leg.get("footstepChaps"):
                leg_obj["footstepChaps"] = leg["footstepChaps"]
            compiled_legs.append(leg_obj)
        for b in tr.get("books", []):
            bs = str(b)
            book_traj_map.setdefault(bs, [])
            if tr["id"] not in book_traj_map[bs]:
                book_traj_map[bs].append(tr["id"])
        tr_obj = {
            "id": tr["id"],
            "order": tr["order"],
            "icon": tr["icon"],
            "shortTitle": tr["shortTitle"],
            "title": tr["title"],
            "subtitle": tr["subtitle"],
            "period": tr["period"],
            "books": tr["books"],
            "summary": tr["summary"],
            "caveat": tr.get("caveat", ""),
            "humanGeo": TRAJECTORY_HUMAN_GEO[tr["id"]],
            "totalStops": tr_stops,
            "approxKm": int(round(tr_km)),
            "legs": compiled_legs,
        }
        if tr.get("passoverAnchors"):
            tr_obj["passoverAnchors"] = tr["passoverAnchors"]
        compiled.append(tr_obj)
    return compiled, book_traj_map, total_stops


def verify_ref_list(refs, books_by_zh):
    for raw in refs or []:
        first = raw.split(",")[0].split(";")[0].strip()
        get_unv_verse(first, books_by_zh)


def compile_era_economy(books_by_zh, valid_scene_ids, valid_traj_ids):
    compiled = []
    for idx, era in enumerate(ERA_ECONOMY_DOSSIERS, start=1):
        assert era["order"] == idx, f"時代政經順序不連續: {era['id']}"
        for sid in era.get("sceneIds", []):
            assert sid in valid_scene_ids, f"時代 {era['id']} 無效 sceneId: {sid}"
        for tid in era.get("trajIds", []):
            assert tid in valid_traj_ids, f"時代 {era['id']} 無效 trajId: {tid}"
        for ind in era.get("majorIndustries", []):
            verify_ref_list(ind.get("refs", []), books_by_zh)
        compiled_cases = []
        for cs in era.get("exegeticalCases", []):
            v_text, b_no, ch_no, v_no = get_unv_verse(cs["quoteRef"], books_by_zh)
            compiled_cases.append({
                "title": cs["title"],
                "quoteRef": cs["quoteRef"],
                "verseQuote": v_text,
                "jumpBookNo": b_no,
                "jumpChap": ch_no,
                "jumpVerse": v_no,
                "insight": cs["insight"],
            })
        item = dict(era)
        item["exegeticalCases"] = compiled_cases
        compiled.append(item)
    return compiled


# 全本 66 卷對應之主要時代政經檔案 ID（供閱讀器工作台與 66 卷導讀直連）
BOOK_ERA_ECONOMY_MAP = {
    1: "era1", 18: "era1",
    2: "era2", 3: "era2", 4: "era2", 5: "era2",
    6: "era3", 7: "era3", 8: "era3",
    9: "era4", 10: "era4", 11: "era4", 12: "era4", 13: "era4", 14: "era4",
    19: "era4", 20: "era4", 21: "era4", 22: "era4", 28: "era4", 29: "era4", 30: "era4", 32: "era4", 33: "era4",
    15: "era5", 16: "era5", 17: "era5", 23: "era5", 24: "era5", 25: "era5", 26: "era5", 27: "era5",
    31: "era5", 34: "era5", 35: "era5", 36: "era5", 37: "era5", 38: "era5", 39: "era5",
    40: "era6", 41: "era6", 42: "era6", 43: "era6",
    44: "era7", 45: "era7", 46: "era7", 47: "era7", 48: "era7", 49: "era7", 50: "era7", 51: "era7",
    52: "era7", 53: "era7", 54: "era7", 55: "era7", 56: "era7", 57: "era7", 58: "era7", 59: "era7",
    60: "era7", 61: "era7", 62: "era7", 63: "era7", 64: "era7", 65: "era7",
    66: "era8",
}


# 為未直接作為主場景的書卷補齊最密切的聖經地理場景對應（達成 66 卷 100% 覆蓋）
DEFAULT_BOOK_SCENES = {
    13: ["sc22", "sc05"],        # 歷代志上 -> 大衛攻取耶布斯城與阿珥楠禾場摩利亞山
    20: ["sc22", "sc21"],        # 箴言 -> 耶路撒冷所羅門聖城、猶大曠野智慧觀察
    21: ["sc22", "sc04"],        # 傳道書 -> 耶路撒冷王城、江河歸海卻不滿水循環
    28: ["sc15", "sc23"],        # 何西阿書 -> 撒馬利亞示劍北國山地、迦密耶斯列谷
    29: ["sc22", "sc21"],        # 約珥書 -> 錫安聖殿山與汲淪約沙法谷、猶大乾旱蝗災
    30: ["sc21", "sc15"],        # 阿摩司書 -> 提哥亞猶大曠野牧羊地與北國伯特利撒馬利亞
    35: ["sc24", "sc22"],        # 哈巴谷書 -> 迦勒底巴比倫遠征走廊與耶路撒冷守望樓
    36: ["sc22", "sc24"],        # 西番雅書 -> 耶路撒冷魚門第二城區（泰羅波安谷）與列國審判
    39: ["sc27", "sc25"],        # 瑪拉基書 -> 波斯時期第二聖殿耶路撒冷與以東荒涼對比
    54: ["sc36", "sc34"],        # 提摩太前書 -> 以弗所海港教會與馬其頓宣教線
    59: ["sc22", "sc23"],        # 雅各書 -> 耶路撒冷母會、秋雨春雨氣候與迦密山以利亞求雨
    60: ["sc33", "sc36"],        # 彼得前書 -> 本都、加拉太、加帕多家、亞細亞、庇推尼寄居五省
    61: ["sc29", "sc04"],        # 彼得後書 -> 變像聖山親眼見主威榮、所多瑪蛾摩拉灰燼鑑戒
    62: ["sc36", "sc31"],        # 約翰一書 -> 以弗所亞細亞教會群與耶路撒冷道成肉身見證
    63: ["sc36"],                # 約翰二書 -> 亞細亞教會網絡
    64: ["sc36"],                # 約翰三書 -> 亞細亞巡迴宣教接待網絡
    65: ["sc04", "sc11"],        # 猶大書 -> 出埃及曠野不信鑑戒、所多瑪蛾摩拉永火鑑戒
}


def main():
    books_by_no, books_by_zh = load_books()

    # 讀取 DEM 資料驗證關聯
    with open(DEM_JS, "r", encoding="utf-8") as f:
        dem_txt = f.read()
    dem_json_str = dem_txt.split("window.BIBLIA_GEO_DEM = ", 1)[1].rstrip(";\n ")
    dem_data = json.loads(dem_json_str)
    valid_regions = set(dem_data["regions"].keys())
    valid_transects = {t["id"] for t in dem_data["transects"]}
    valid_archival = {a["id"] for a in dem_data["archivalMaps"]}

    # 驗證實體圖檔存在
    for rid, rinfo in dem_data["regions"].items():
        for key in ("heightmapPath", "topoMapPath", "satMapPath"):
            fp = os.path.join(ROOT, "app", rinfo[key].replace("/", os.sep))
            if not os.path.exists(fp):
                raise FileNotFoundError(f"缺少區域圖檔: {fp}")
    for a in dem_data["archivalMaps"]:
        fp = os.path.join(ROOT, "app", a["path"].replace("/", os.sep))
        if not os.path.exists(fp):
            raise FileNotFoundError(f"缺少歷史公有領域圖檔: {fp}")

    all_scenes = SCENES_OT + SCENES_NT
    if len(all_scenes) != 36:
        raise ValueError(f"預期 36 個場景，實際 {len(all_scenes)}")

    book_scene_map = {str(no): [] for no in range(1, 67)}
    chapter_scene_map = {}  # "bookNo:chap" -> [sceneId, ...]

    compiled_scenes = []
    for idx, sc in enumerate(all_scenes, start=1):
        assert sc["order"] == idx, f"順序不連續: {sc['id']}"
        assert sc["regionId"] in valid_regions, f"無效 regionId: {sc['regionId']}"
        if sc.get("transectId"):
            assert sc["transectId"] in valid_transects, f"無效 transectId: {sc['transectId']}"
        if sc.get("archivalMapId"):
            assert sc["archivalMapId"] in valid_archival, f"無效 archivalMapId: {sc['archivalMapId']}"

        # 驗證並提取內建和合本精確經文
        v_text, b_no, ch_no, v_no = get_unv_verse(sc["quoteRef"], books_by_zh)
        get_unv_verse(sc["primaryRef"], books_by_zh)

        # 驗證每個 marker 經文與經緯度合理性
        for mk in sc["markers"]:
            first_ref = mk["ref"].split(",")[0].split("-")[0].strip()
            get_unv_verse(first_ref, books_by_zh)
            assert -90 <= mk["lat"] <= 90 and -180 <= mk["lon"] <= 180, f"無效座標: {mk}"

        # 建立書卷與章節關聯
        for b in sc["books"]:
            bs = str(b)
            if sc["id"] not in book_scene_map[bs]:
                book_scene_map[bs].append(sc["id"])
        for b, ch_list in sc.get("bookChapters", {}).items():
            bs = str(b)
            if sc["id"] not in book_scene_map[bs]:
                book_scene_map[bs].append(sc["id"])
            for c in ch_list:
                ck = f"{b}:{c}"
                chapter_scene_map.setdefault(ck, [])
                if sc["id"] not in chapter_scene_map[ck]:
                    chapter_scene_map[ck].append(sc["id"])

        entry = dict(sc)
        assert sc["id"] in SCENE_HUMAN_GEO, f"場景缺少人文地理資料: {sc['id']}"
        entry["humanGeo"] = SCENE_HUMAN_GEO[sc["id"]]
        entry["verseQuote"] = v_text
        entry["jumpBookNo"] = b_no
        entry["jumpChap"] = ch_no
        entry["jumpVerse"] = v_no
        # 轉為字串鍵方便 JSON 穩定序列化
        entry["bookChapters"] = {str(k): v for k, v in sc.get("bookChapters", {}).items()}
        compiled_scenes.append(entry)

    # 補齊 66 卷全書卷地理映射
    for b_no in range(1, 67):
        bs = str(b_no)
        if not book_scene_map[bs]:
            if b_no in DEFAULT_BOOK_SCENES:
                book_scene_map[bs] = list(DEFAULT_BOOK_SCENES[b_no])
            else:
                raise ValueError(f"第 {b_no} 卷 ({books_by_no[b_no]['zh']}) 尚未映射任何地理場景！")

    compiled_trajectories, book_traj_map, total_traj_stops = compile_trajectories(dem_data, books_by_zh)

    # 合併五縱帶人文地理擴充並檢驗氣候圖、七大特產、貨幣度量衡與九大時代政經檔案
    macro_enriched = dict(MACRO_FRAMEWORK)
    enriched_zones = []
    for z in MACRO_FRAMEWORK["fiveZones"]:
        ze = dict(z)
        ze.update(FIVE_ZONES_HUMAN_EXTRA[z["zoneNo"]])
        enriched_zones.append(ze)
    macro_enriched["fiveZones"] = enriched_zones

    for rid in valid_regions:
        assert rid in REGION_HUMAN_GEO, f"缺少 DEM 區域人文地理資料: {rid}"
    for cg in CLIMOGRAPHS:
        assert len(cg["tempMean"]) == 12 and len(cg["rainMm"]) == 12, f"氣候圖月份數異常: {cg['id']}"
        for bv in cg.get("biblicalVerses", []):
            get_unv_verse(bv["ref"], books_by_zh)
    for sp in SEVEN_SPECIES_AND_TRADES:
        verify_ref_list(sp.get("refs", []), books_by_zh)
    for wc in WEIGHTS_AND_CURRENCIES:
        verify_ref_list(wc.get("refs", []), books_by_zh)

    valid_scene_ids = {s["id"] for s in compiled_scenes}
    valid_traj_ids = {t["id"] for t in compiled_trajectories}
    compiled_era_economy = compile_era_economy(books_by_zh, valid_scene_ids, valid_traj_ids)
    book_era_econ_str = {str(k): v for k, v in BOOK_ERA_ECONOMY_MAP.items()}
    assert len(book_era_econ_str) == 66, "BOOK_ERA_ECONOMY_MAP 必須 100% 覆蓋 66 卷"

    atlas_payload = {
        "version": "2.0.0",
        "sceneCount": len(compiled_scenes),
        "trajectoryCount": len(compiled_trajectories),
        "trajectoryStopCount": total_traj_stops,
        "eraEconomyCount": len(compiled_era_economy),
        "macroFramework": macro_enriched,
        "climographs": CLIMOGRAPHS,
        "sevenSpecies": SEVEN_SPECIES_AND_TRADES,
        "regionHumanGeo": REGION_HUMAN_GEO,
        "eras": ERAS,
        "eraEconomy": compiled_era_economy,
        "weightsAndCurrencies": WEIGHTS_AND_CURRENCIES,
        "scenes": compiled_scenes,
        "trajectories": compiled_trajectories,
        "bookSceneMap": book_scene_map,
        "chapterSceneMap": chapter_scene_map,
        "bookTrajectoryMap": book_traj_map,
        "bookEraEconomyMap": book_era_econ_str,
    }

    header = (
        "/* Biblia — 聖經地理全景圖集與人文政經資料庫（創世記至啟示錄 36 大核心場景＋六大聖經足跡軌跡＋人文氣候農產＋九大時代政經產業）\n"
        " * 由 scripts/build_geography_atlas.py 自動編譯與內建和合本經文校驗產生。\n"
        " */\n"
        "window.BIBLIA_GEOGRAPHY_ATLAS = "
    )
    with open(OUT_JS, "w", encoding="utf-8", newline="\n") as f:
        f.write(header + json.dumps(atlas_payload, ensure_ascii=False, indent=2) + ";\n")

    print(
        f"[SUCCESS] 已編譯 36 大聖經地理場景（100% 含人文氣候農產）、{len(compiled_trajectories)} 大聖經足跡軌跡（共 {total_traj_stops} 站）、"
        f"{len(compiled_era_economy)} 大時代政經與產業專題、{len(CLIMOGRAPHS)} 組實測氣候農曆圖、"
        f"66 卷全覆蓋映射與 {len(chapter_scene_map)} 個精準章節錨點 -> "
        f"{OUT_JS} ({os.path.getsize(OUT_JS)//1024} KB)"
    )


if __name__ == "__main__":
    main()
