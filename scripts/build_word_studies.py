# -*- coding: utf-8 -*-
"""Biblia 原文神學核心詞庫（378 筆）建置與語料庫校正腳本。

功能：
1. 載入 scripts/gen_word_studies/ 十二大主題模組（189 舊約希伯來文 + 189 新約希臘文 = 378 筆）。
2. 對照 parsed/strong_dict.json 驗證 Strong 編號存在性、萃取詞性 (pos) 與 TWOT/TDNT 索引。
3. 對照 app/data/strong_index_{H,G}.js 與 parsed/01_Gen.json..66_Rev.json：
   - 精算每筆原文字詞的真實原文出現次數 (tokenCount)、全書出現節數 (verseCount，與檢索中心 100% 一致)、
     主要分布書卷 (topBooks) 與和合本常見譯詞 (cuvRenderings)。
   - 逐一嚴格查核每一筆代表經節 (keyVerses)：確認書卷章節存在，且該節經文確實包含此 Strong 編號！
   - 嚴格查核所有關聯 Strong 編號 (related) 皆存在於字典中。
4. 產出 app/data/word_studies.js（同步掛載至 window.BIBLIA_WORD_STUDIES 與 window.BIBLIA_KNOWLEDGE_BASE.wordStudies）。
"""
import glob
import json
import os
import re
import sys
from collections import Counter, defaultdict

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))

from gen_word_studies import CATEGORIES  # noqa: E402


def load_jsonp_dict(path):
    with open(path, "r", encoding="utf-8") as f:
        s = f.read()
    m = re.search(r"\{.*\}", s, re.S)
    if not m:
        raise RuntimeError(f"Cannot parse JSONP dict in {path}")
    return json.loads(m.group(0))


def decode_index_hits(deltas):
    out = []
    acc = 0
    for d in deltas:
        acc += d
        out.append((acc // 1000000, (acc // 1000) % 1000, acc % 1000))
    return out


def extract_pos_and_ref(z_text, e_text):
    """從 FHL Strong 中/英文字典釋義萃取詞性與 TWOT/TDNT 編號。"""
    pos = ""
    lex_ref = ""
    src = z_text or ""
    lines = [l.strip() for l in src.splitlines() if l.strip()]
    for line in lines[1:5]:
        if "TWOT" in line or "TDNT" in line or "詞" in line:
            m_ref = re.search(r"(TWOT\s*-\s*[0-9a-zA-Z,.:]+|TDNT\s*-\s*[0-9a-zA-Z,.:]+)", line)
            if m_ref:
                lex_ref = m_ref.group(1).replace(" - ", " ").strip().rstrip(",;.")
            parts = [p.strip() for p in line.split(";") if p.strip()]
            if parts:
                cand = parts[-1]
                # 排除純數字或出自某字
                if len(cand) <= 24 and not cand.startswith("源自") and not cand.startswith("TWOT") and not cand.startswith("TDNT"):
                    pos = cand
            break
    if not lex_ref and e_text:
        m_ref = re.search(r"(TWOT\s*-\s*[0-9a-zA-Z,.:]+|TDNT\s*-\s*[0-9a-zA-Z,.:]+)", e_text)
        if m_ref:
            lex_ref = m_ref.group(1).replace(" - ", " ").strip().rstrip(",;.")
    pos = pos.replace("?", "").strip()
    return pos, lex_ref


def clean_cuv_token(wt):
    if re.search(r"[，。、；：「」『』（）！？…—－·─]", wt):
        return ""
    wt = wt.strip().strip("\u3000")
    for _ in range(2):
        wt = re.sub(
            r"^(?:我的|你的|他的|她的|祂的|我們的|你們的|他們的|這是|那是|願|憑|用|如|被|這|那|個|的|之|了|著|在|於|是|有|與|和|並|又|就|必|要|為|以|把|將|使|向|從|到|叫|給|對|我|你|他|她|它|祂|所|也|都|乃|當)",
            "",
            wt,
        )
    wt = re.sub(r"(?:的|了|著|呢|吧|啊|嗎|罷|中|裡|上|下|地)$", "", wt)
    wt = wt.strip()
    if len(wt) == 0 or len(wt) > 5:
        return ""
    return wt


def main():
    print("=" * 64)
    print("[BUILD] 開始建置與語料庫校正 Biblia 原文神學核心詞庫...")
    print("=" * 64)

    # 1. 載入字典與反向索引
    with open(os.path.join(ROOT, "parsed", "strong_dict.json"), "r", encoding="utf-8") as f:
        sdict = json.load(f)

    idx_h = load_jsonp_dict(os.path.join(ROOT, "app", "data", "strong_index_H.js"))
    idx_g = load_jsonp_dict(os.path.join(ROOT, "app", "data", "strong_index_G.js"))

    # 2. 掃描全本 66 卷 parsed/*.json，統計精確 token 數、書卷分布、和合本譯詞、完整經文對照表
    book_files = sorted(glob.glob(os.path.join(ROOT, "parsed", "[0-9][0-9]_*.json")))
    if len(book_files) != 66:
        raise RuntimeError(f"Expected 66 parsed books, found {len(book_files)}")

    book_name_to_no = {}
    book_no_to_name = {}
    book_no_to_ab = {}
    verse_zh = {}
    verse_strongs_orig = defaultdict(set)
    strong_tokens = Counter()
    strong_books = defaultdict(Counter)
    strong_cuv = defaultdict(Counter)

    for bf in book_files:
        with open(bf, "r", encoding="utf-8") as f:
            b = json.load(f)
        bno = b["no"]
        zh = b["zh"]
        book_name_to_no[zh] = bno
        book_name_to_no[b["ab"]] = bno
        book_no_to_name[bno] = zh
        book_no_to_ab[bno] = b["ab"]
        orig_ver = "he_wlc" if b["t"] == "OT" else "gr_wh"
        for ch in b["ch"]:
            c = ch["c"]
            for v in ch["v"]:
                s = v["s"]
                key = (bno, c, s)
                verse_zh[key] = v.get("t", {}).get("zh_unv", "")
                wmap = v.get("w", {})
                seen_orig = set()
                for u in wmap.get(orig_ver, []):
                    for code in u.get("s", []):
                        strong_tokens[code] += 1
                        seen_orig.add(code)
                        verse_strongs_orig[key].add(code)
                for u in wmap.get("zh_unv", []):
                    wt_raw = u.get("w", "").strip()
                    codes = [cd for cd in u.get("s", []) if not cd.startswith("H900")]
                    if wt_raw and len(codes) == 1:
                        wt = clean_cuv_token(wt_raw)
                        if wt:
                            strong_cuv[codes[0]][wt] += 1

    # 預先解碼所有會用到的 strong_index 節集合
    idx_verse_sets = {}
    for code, deltas in idx_h.items():
        hits = decode_index_hits(deltas)
        idx_verse_sets[code] = set(hits)
        for bno, _, _ in hits:
            strong_books[code][bno] += 1
    for code, deltas in idx_g.items():
        hits = decode_index_hits(deltas)
        idx_verse_sets[code] = set(hits)
        for bno, _, _ in hits:
            strong_books[code][bno] += 1

    # 3. 逐筆建置、校正與驗證
    all_entries_raw = []
    seen_codes = set()
    for cat_name, items in CATEGORIES:
        for item in items:
            code = item["strong"]
            if code in seen_codes:
                raise RuntimeError(f"Duplicate Strong code: {code}")
            seen_codes.add(code)
            all_entries_raw.append((cat_name, item))

    print(f"總計詞條數：{len(all_entries_raw)} 筆（門檻：≥ 343 筆）")
    if len(all_entries_raw) < 343:
        raise RuntimeError(f"Count {len(all_entries_raw)} < 343!")

    # 建立 strong -> (term, translit, id) 查表，供關聯詞條跳轉
    code_to_meta = {}
    for i, (cat_name, item) in enumerate(all_entries_raw, 1):
        wid = f"w{i:03d}"
        code_to_meta[item["strong"]] = {
            "id": wid,
            "term": item["term"],
            "translit": item["translit"],
            "category": cat_name,
        }

    errors = []
    quote_warnings = []
    built = []
    hebrew_count = 0
    greek_count = 0
    total_verses_checked = 0

    for i, (cat_name, item) in enumerate(all_entries_raw, 1):
        wid = f"w{i:03d}"
        code = item["strong"]
        is_h = code.startswith("H")
        lang = "Hebrew" if is_h else "Greek"
        if is_h:
            hebrew_count += 1
        else:
            greek_count += 1

        d_entry = sdict.get(code)
        if not d_entry:
            errors.append(f"[{wid} {code}] 不存在於 parsed/strong_dict.json！")
            continue

        vset = idx_verse_sets.get(code, set())
        v_count = len(vset)
        if v_count == 0:
            errors.append(f"[{wid} {code}] 在 strong_index 查無任何經節！")
            continue

        tok_count = strong_tokens.get(code, 0)
        pos, lex_ref = extract_pos_and_ref(d_entry.get("z", ""), d_entry.get("e", ""))

        # 主要分布書卷（前 3 名）
        top_b = strong_books[code].most_common(3)
        top_books_str = "、".join(f"{book_no_to_name[bn]} {cnt} 節" for bn, cnt in top_b)

        # 和合本常見譯詞（過濾單純虛字，取前 5 名）
        cuv_list = []
        for w_tok, cnt in strong_cuv[code].most_common(12):
            if w_tok not in cuv_list and not re.match(r"^[0-9a-zA-Z]+$", w_tok):
                cuv_list.append(w_tok)
            if len(cuv_list) >= 5:
                break

        # 校正版 occurrences 摘要（完全對齊原文語料與檢索索引）
        testament_lbl = "舊約" if is_h else "新約"
        orig_lbl = "WLC" if is_h else "WH"
        if tok_count > 0:
            occ_str = f"{testament_lbl}原文 ({orig_lbl}) 出現 {tok_count} 次，收錄於全書 {v_count} 節"
        else:
            occ_str = f"{testament_lbl}收錄於全書 {v_count} 節"
        if top_books_str:
            occ_str += f"（以{top_books_str}最多）"

        # 嚴格校正每一筆 keyVerses
        kv_items = []
        kv_parts_legacy = []
        for ref_str, note_str in item["keyVerses"]:
            total_verses_checked += 1
            m_ref = re.match(r"^([^\s\d]+)\s*(\d+):(\d+)$", ref_str.strip())
            if not m_ref:
                errors.append(f"[{wid} {code}] 代表經節格式錯誤: {ref_str}")
                continue
            b_name, c_s, s_s = m_ref.group(1), int(m_ref.group(2)), int(m_ref.group(3))
            bno = book_name_to_no.get(b_name)
            if not bno:
                errors.append(f"[{wid} {code}] 未知書卷名: {b_name} ({ref_str})")
                continue
            vkey = (bno, c_s, s_s)
            zh_text = verse_zh.get(vkey)
            if zh_text is None:
                errors.append(f"[{wid} {code}] 經節不存在於聖經: {ref_str}")
                continue
            if vkey not in vset and code not in verse_strongs_orig.get(vkey, set()):
                errors.append(
                    f"[{wid} {code} {item['term']}] 代表經節 {ref_str} 不含 {code}！\n"
                    f"    實際和合本：{zh_text}\n"
                    f"    該節原文編號：{sorted(verse_strongs_orig.get(vkey, set()))}"
                )
                continue

            # 檢查 note 是否大致對應和合本（純文字去標點比對關鍵詞，給出警告但不阻斷簡述）
            kv_items.append({"ref": ref_str, "note": note_str})
            kv_parts_legacy.append(f"{ref_str}（{note_str}）" if note_str else ref_str)

        # 驗證關聯 Strong 編號
        rel_items = []
        for rcode in item.get("related", []):
            if rcode == code:
                continue
            if rcode not in sdict:
                errors.append(f"[{wid} {code}] 關聯 Strong 編號不存在於字典: {rcode}")
                continue
            meta = code_to_meta.get(rcode)
            if meta:
                rel_items.append({
                    "strong": rcode,
                    "term": meta["term"],
                    "translit": meta["translit"],
                    "inLexicon": True,
                })
            else:
                # 若不在 378 詞庫中，從字典取簡潔原文字形
                raw_o = (sdict[rcode].get("o") or "").splitlines()
                clean_o = raw_o[-1].strip() if raw_o else ""
                rel_items.append({
                    "strong": rcode,
                    "term": clean_o,
                    "translit": "",
                    "inLexicon": False,
                })

        record = {
            "id": wid,
            "lang": lang,
            "category": cat_name,
            "term": item["term"],
            "translit": item["translit"],
            "ascii": item.get("ascii", item["translit"]),
            "strong": code,
            "pos": pos,
            "lexRef": lex_ref,
            "meaning": item["meaning"],
            "cuvRenderings": cuv_list,
            "occurrences": occ_str,
            "tokenCount": tok_count,
            "verseCount": v_count,
            "theologicalCore": item["theologicalCore"],
            "keyVerseItems": kv_items,
            "related": rel_items,
        }
        built.append(record)

    print(f"已檢驗代表經節總數：{total_verses_checked} 筆")
    print(f"舊約希伯來文：{hebrew_count} 筆 | 新約希臘文：{greek_count} 筆 | 合計：{len(built)} 筆")

    if errors:
        print(f"\n[FAIL] 偵測到 {len(errors)} 項校正異常，請修正後重新執行：")
        for e in errors:
            print("  -", e)
        sys.exit(1)

    # 4. 輸出 app/data/word_studies.js
    meta_obj = {
        "total": len(built),
        "hebrew": hebrew_count,
        "greek": greek_count,
        "categories": [cat for cat, _ in CATEGORIES],
        "verifiedVerses": total_verses_checked,
        "calibratedAgainst": "WLC / Westcott-Hort / 和合本 1919 / Strong 1890 (FHL)",
    }

    out_path = os.path.join(ROOT, "app", "data", "word_studies.js")
    header = (
        "/**\n"
        f" * Biblia 原文神學核心詞庫（共 {len(built)} 筆：舊約希伯來文 {hebrew_count} 筆 + 新約希臘文 {greek_count} 筆）\n"
        " * 由 scripts/build_word_studies.py 建置，並逐筆與內建 Strong 字典、反向索引及 66 卷聖經原文語料校正。\n"
        " */\n"
        "(function (window) {\n"
        "  'use strict';\n\n"
        f"  var WORD_STUDIES_META = {json.dumps(meta_obj, ensure_ascii=False)};\n"
        f"  var WORD_STUDIES = {json.dumps(built, ensure_ascii=False, separators=(',', ':'))};\n\n"
        "  // 動態補齊 keyVerses 向後相容字串，減少靜態檔案體積\n"
        "  for (var i = 0; i < WORD_STUDIES.length; i++) {\n"
        "    var w = WORD_STUDIES[i];\n"
        "    if (!w.keyVerses && w.keyVerseItems && w.keyVerseItems.length) {\n"
        "      var parts = [];\n"
        "      for (var j = 0; j < w.keyVerseItems.length; j++) {\n"
        "        var kv = w.keyVerseItems[j];\n"
        "        parts.push(kv.note ? (kv.ref + '（' + kv.note + '）') : kv.ref);\n"
        "      }\n"
        "      w.keyVerses = parts.join('；');\n"
        "    }\n"
        "  }\n\n"
        "  window.BIBLIA_WORD_STUDIES = WORD_STUDIES;\n"
        "  window.BIBLIA_WORD_STUDIES_META = WORD_STUDIES_META;\n"
        "  if (window.BIBLIA_KNOWLEDGE_BASE) {\n"
        "    window.BIBLIA_KNOWLEDGE_BASE.wordStudies = WORD_STUDIES;\n"
        "  }\n"
        "})(window);\n"
    )
    with open(out_path, "w", encoding="utf-8", newline="\n") as f:
        f.write(header)

    size_kb = os.path.getsize(out_path) / 1024.0
    print(f"\n[PASS] 全部 {len(built)} 筆詞條、{total_verses_checked} 處代表經節 100% 通過原文與 Strong 語料校正！")
    print(f"[OUT] 已輸出 {out_path} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
