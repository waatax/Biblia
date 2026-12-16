# -*- coding: utf-8 -*-
"""
Build script to compile all Bible surveys and 66 book study modules into:
- app/data/bible_surveys.js
- app/data/book_studies_ot.js
- app/data/book_studies_nt.js
- app/data/book_guide_renderer.js (shared UI renderer for standalone and reader embedded mode)

Also verifies integrity of all 66 books and 2 surveys.
"""

import json
import os
import sys

# Add scripts/gen_book_studies to path
current_dir = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, current_dir)

from surveys import SURVEYS_DATA
from ot_pentateuch import BOOKS_PENTATEUCH
from ot_history import BOOKS_HISTORY
from ot_poetry import BOOKS_POETRY
from ot_prophets_major import BOOKS_PROPHETS_MAJOR
from ot_prophets_minor import BOOKS_PROPHETS_MINOR
from nt_gospels_acts import BOOKS_GOSPELS_ACTS
from nt_pauline import BOOKS_PAULINE
from nt_general_rev import BOOKS_GENERAL_REV
from expert_council_data import EXPERT_COUNCIL_ALL_BOOKS, EXPERT_SEATS_INFO
from academic_youth_ot import ACADEMIC_YOUTH_OT
from academic_youth_nt import ACADEMIC_YOUTH_NT
from geo_theology_ot import GEO_THEOLOGY_OT
from geo_theology_nt import GEO_THEOLOGY_NT
from dossier_intertext_ot import DOSSIER_INTERTEXT_OT
from dossier_intertext_nt import DOSSIER_INTERTEXT_NT
from fourfold_time_data import build_fourfold_time_for_book

APP_DATA_DIR = os.path.abspath(os.path.join(current_dir, "..", "..", "app", "data"))
os.makedirs(APP_DATA_DIR, exist_ok=True)

def validate_all_books():
    all_ot_books = (
        BOOKS_PENTATEUCH +
        BOOKS_HISTORY +
        BOOKS_POETRY +
        BOOKS_PROPHETS_MAJOR +
        BOOKS_PROPHETS_MINOR
    )
    all_nt_books = (
        BOOKS_GOSPELS_ACTS +
        BOOKS_PAULINE +
        BOOKS_GENERAL_REV
    )
    all_books = all_ot_books + all_nt_books
    print(f"Total OT books: {len(all_ot_books)}")
    print(f"Total NT books: {len(all_nt_books)}")
    print(f"Total Bible books: {len(all_books)}")
    assert len(all_books) == 66, f"Expected 66 books, got {len(all_books)}"

    # Check numbering and schema completeness
    required_keys = [
        "meta", "historicalContext", "authorshipDebate", "theologyAndChrist",
        "literaryStructure", "keyWordsOriginal", "interpretiveIssues",
        "pastoralApplications", "bibliography", "expertCouncilPerspectives",
        "academicPaper", "youthGuide", "macroStructureChart",
        "geographyMap", "theologyMatrixChart",
        "bookDossier", "canonicalIntertextuality", "fourfoldTimeHermeneutics"
    ]
    meta_keys = [
        "bookNo", "nameZh", "nameEn", "originalTitle", "abbr", "testament",
        "category", "chapters", "author", "date", "location", "recipients",
        "theme", "keyVerses"
    ]

    for idx, book in enumerate(all_books, 1):
        assert book["meta"]["bookNo"] == idx, f"Book {idx} has wrong bookNo {book['meta'].get('bookNo')}"
        # Inject expertCouncilPerspectives from master expert council dataset
        if idx in EXPERT_COUNCIL_ALL_BOOKS:
            book["expertCouncilPerspectives"] = EXPERT_COUNCIL_ALL_BOOKS[idx]

        # Inject academicPaper, youthGuide, macroStructureChart
        ay_data = ACADEMIC_YOUTH_OT.get(idx) if idx <= 39 else ACADEMIC_YOUTH_NT.get(idx)
        assert ay_data, f"Book {idx} missing academic_youth data"
        book["academicPaper"] = ay_data["academicPaper"]
        book["youthGuide"] = ay_data["youthGuide"]
        book["macroStructureChart"] = ay_data["macroStructureChart"]

        # Inject geographyMap and theologyMatrixChart
        gt_data = GEO_THEOLOGY_OT.get(idx) if idx <= 39 else GEO_THEOLOGY_NT.get(idx)
        assert gt_data, f"Book {idx} missing geo_theology data"
        book["geographyMap"] = gt_data["geographyMap"]
        book["theologyMatrixChart"] = gt_data["theologyMatrixChart"]

        # Inject bookDossier and canonicalIntertextuality
        di_data = DOSSIER_INTERTEXT_OT.get(idx) if idx <= 39 else DOSSIER_INTERTEXT_NT.get(idx)
        assert di_data, f"Book {idx} missing dossier_intertext data"
        book["bookDossier"] = di_data["bookDossier"]
        book["canonicalIntertextuality"] = di_data["canonicalIntertextuality"]

        # Inject fourfoldTimeHermeneutics (莊信德《重返聖經現場：四重時間的聖經詮釋學》& 台灣各大神學院/宗派研經透鏡)
        book["fourfoldTimeHermeneutics"] = build_fourfold_time_for_book(book)
        assert len(book["fourfoldTimeHermeneutics"]["fourTimes"]) == 4, f"Book {idx} must have 4 times"
        assert len(book["fourfoldTimeHermeneutics"]["taiwanTheologicalPrism"]) == 6, f"Book {idx} must have 6 theological prisms"

        for k in required_keys:
            assert k in book, f"Book {idx} ({book['meta']['nameZh']}) missing top-level key '{k}'"
        for mk in meta_keys:
            assert mk in book["meta"], f"Book {idx} ({book['meta']['nameZh']}) missing meta key '{mk}'"
        
        # Validate all 7 expert council seats
        for seat in EXPERT_SEATS_INFO:
            s_id = seat["id"]
            assert s_id in book["expertCouncilPerspectives"], f"Book {idx} ({book['meta']['nameZh']}) missing expert seat '{s_id}'"
            assert len(book["expertCouncilPerspectives"][s_id]) >= 10, f"Book {idx} expert seat '{s_id}' content too short"

        # Validate academicPaper & youthGuide & macroStructureChart
        assert book["academicPaper"]["thesis"], f"Book {idx} missing thesis"
        assert len(book["academicPaper"]["abstract"]) >= 50, f"Book {idx} abstract too short"
        assert len(book["academicPaper"]["keywordsAcademic"]) >= 3, f"Book {idx} keywords too few"
        assert book["youthGuide"]["hookQuestion"], f"Book {idx} missing hookQuestion"
        assert book["youthGuide"]["elevatorPitch30s"], f"Book {idx} missing elevatorPitch30s"
        assert len(book["youthGuide"]["beginnerTips"]) >= 3, f"Book {idx} tips too few"
        assert book["youthGuide"]["youthLifeConnection"], f"Book {idx} missing youthLifeConnection"
        assert len(book["macroStructureChart"]["stages"]) >= 3, f"Book {idx} macroStructureChart stages too few"

        # Validate geographyMap & theologyMatrixChart
        assert book["geographyMap"]["mapTitle"], f"Book {idx} missing mapTitle"
        assert len(book["geographyMap"]["routeStages"]) >= 3, f"Book {idx} routeStages too few"
        assert book["geographyMap"]["strategicNote"], f"Book {idx} missing strategicNote"
        assert book["theologyMatrixChart"]["chartTitle"], f"Book {idx} missing chartTitle"
        assert len(book["theologyMatrixChart"]["comparisonRows"]) >= 2, f"Book {idx} comparisonRows too few"
        assert book["theologyMatrixChart"]["christologicalCenter"], f"Book {idx} missing christologicalCenter"

        # Validate bookDossier & canonicalIntertextuality
        assert book["bookDossier"]["hebrewGreekTitle"], f"Book {idx} missing hebrewGreekTitle"
        assert book["bookDossier"]["canonicalOrder"], f"Book {idx} missing canonicalOrder"
        assert book["bookDossier"]["covenantAnchor"], f"Book {idx} missing covenantAnchor"
        assert len(book["canonicalIntertextuality"]["citations"]) >= 2, f"Book {idx} citations too few"

        assert len(book["literaryStructure"]["outline"]) >= 2, f"Book {idx} outline too short"
        assert len(book["meta"]["keyVerses"]) >= 1, f"Book {idx} has no keyVerses"
        assert len(book["keyWordsOriginal"]) >= 1, f"Book {idx} has no keyWordsOriginal"
        assert len(book["interpretiveIssues"]) >= 1, f"Book {idx} has no interpretiveIssues"
        assert len(book["pastoralApplications"]) >= 1, f"Book {idx} has no pastoralApplications"
        assert len(book["bibliography"]) >= 1, f"Book {idx} has no bibliography"

    # Validate Surveys
    assert "ot_survey" in SURVEYS_DATA, "Missing ot_survey"
    assert "nt_survey" in SURVEYS_DATA, "Missing nt_survey"
    assert len(SURVEYS_DATA["ot_survey"]["sections"]) >= 7, "ot_survey sections incomplete"
    assert len(SURVEYS_DATA["nt_survey"]["sections"]) >= 7, "nt_survey sections incomplete"

    print("SUCCESS: All 66 books & 2 surveys strictly validated against 13-dimension Academic & Youth schema!")
    return all_ot_books, all_nt_books

def build_surveys_js():
    js_content = "/* Auto-generated by scripts/gen_book_studies/build.py - DO NOT EDIT MANUALLY */\n"
    js_content += "(function(window) {\n"
    js_content += "  'use strict';\n\n"
    js_content += "  window.BIBLIA_BIBLE_SURVEYS = " + json.dumps(SURVEYS_DATA, ensure_ascii=False, indent=2) + ";\n\n"
    js_content += "})(typeof window !== 'undefined' ? window : this);\n"

    target_path = os.path.join(APP_DATA_DIR, "bible_surveys.js")
    with open(target_path, "w", encoding="utf-8") as f:
        f.write(js_content)
    print(f"Generated {target_path} ({len(js_content)} bytes)")

def build_book_studies_ot_js(all_ot_books):
    ot_dict = {book["meta"]["bookNo"]: book for book in all_ot_books}
    js_content = "/* Auto-generated by scripts/gen_book_studies/build.py - DO NOT EDIT MANUALLY */\n"
    js_content += "(function(window) {\n"
    js_content += "  'use strict';\n\n"
    js_content += "  window.BIBLIA_BOOK_STUDIES_OT = " + json.dumps(ot_dict, ensure_ascii=False, indent=2) + ";\n\n"
    js_content += "})(typeof window !== 'undefined' ? window : this);\n"

    target_path = os.path.join(APP_DATA_DIR, "book_studies_ot.js")
    with open(target_path, "w", encoding="utf-8") as f:
        f.write(js_content)
    print(f"Generated {target_path} ({len(js_content)} bytes)")

def build_book_studies_nt_js(all_nt_books):
    nt_dict = {book["meta"]["bookNo"]: book for book in all_nt_books}
    js_content = "/* Auto-generated by scripts/gen_book_studies/build.py - DO NOT EDIT MANUALLY */\n"
    js_content += "(function(window) {\n"
    js_content += "  'use strict';\n\n"
    js_content += "  window.BIBLIA_BOOK_STUDIES_NT = " + json.dumps(nt_dict, ensure_ascii=False, indent=2) + ";\n\n"
    js_content += "})(typeof window !== 'undefined' ? window : this);\n"

    target_path = os.path.join(APP_DATA_DIR, "book_studies_nt.js")
    with open(target_path, "w", encoding="utf-8") as f:
        f.write(js_content)
    print(f"Generated {target_path} ({len(js_content)} bytes)")

def build_book_guide_renderer_js(all_books):
    books_meta = [
        {
            "no": b["meta"]["bookNo"],
            "nameZh": b["meta"]["nameZh"],
            "nameEn": b["meta"]["nameEn"],
            "originalTitle": b["meta"].get("originalTitle", ""),
            "testament": b["meta"]["testament"],
            "category": b["meta"].get("category", ""),
            "chapters": b["meta"].get("chapters", 1),
            "theme": b["meta"].get("theme", "")
        }
        for b in all_books
    ]
    books_meta_json = json.dumps(books_meta, ensure_ascii=False, indent=2)

    prefix = "/* Auto-generated by scripts/gen_book_studies/build.py - DO NOT EDIT MANUALLY */\n"
    prefix += "/**\n * Unified Deep Study Guide HTML Renderer for 66 Books of the Bible & OT/NT Surveys\n"
    prefix += " * Works seamlessly in reader.js ref panel and book_guide.html standalone viewer\n */\n"
    prefix += "(function(window) {\n  'use strict';\n\n"
    prefix += "  var ALL_BOOKS_META = " + books_meta_json + ";\n\n"

    renderer_code = prefix + """  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  // Simple Markdown to HTML formatter for survey sections
  function formatMarkdown(text) {
    if (!text) return '';
    var raw = escapeHtml(text);

    // Markdown Table parsing
    var lines = raw.split(/\\r?\\n/);
    var inTable = false;
    var tableHtml = '';
    var outLines = [];

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (line.indexOf('|') === 0 && line.lastIndexOf('|') === line.length - 1) {
        // Table row
        var cells = line.split('|').slice(1, -1);
        if (cells.length > 0 && cells[0].indexOf('---') !== -1) {
          // separator row, skip
          continue;
        }
        if (!inTable) {
          inTable = true;
          tableHtml = '<div class="guide-table-responsive"><table class="guide-table"><thead><tr>';
          for (var c = 0; c < cells.length; c++) {
            tableHtml += '<th>' + cells[c].trim() + '</th>';
          }
          tableHtml += '</tr></thead><tbody>';
          continue;
        }
        tableHtml += '<tr>';
        for (var c = 0; c < cells.length; c++) {
          var cellContent = cells[c].trim();
          tableHtml += '<td>' + cellContent + '</td>';
        }
        tableHtml += '</tr>';
      } else {
        if (inTable) {
          inTable = false;
          tableHtml += '</tbody></table></div>';
          outLines.push(tableHtml);
          tableHtml = '';
        }
        outLines.push(line);
      }
    }
    if (inTable) {
      tableHtml += '</tbody></table></div>';
      outLines.push(tableHtml);
    }

    var result = outLines.join('\\n');

    // Bold **text**
    result = result.replace(/\\*\\*(.+?)\\*\\*/g, '<strong>$1</strong>');
    // Italic *text*
    result = result.replace(/\\*(.+?)\\*/g, '<em>$1</em>');
    // Headers ###
    result = result.replace(/^###\\s+(.+)$/gm, '<h4 class="guide-md-h4">$1</h4>');
    result = result.replace(/^##\\s+(.+)$/gm, '<h3 class="guide-md-h3">$1</h3>');
    // Unordered lists * or -
    result = result.replace(/^[\\*\\-]\\s+(.+)$/gm, '<li class="guide-md-li">$1</li>');
    // Numbered lists 1.
    result = result.replace(/^\\d+\\.\\s+(.+)$/gm, '<li class="guide-md-li-num">$1</li>');

    // Paragraph breaks (double newlines)
    var paras = result.split(/\\n\\s*\\n/);
    var formatted = paras.map(function(p) {
      p = p.trim();
      if (!p) return '';
      if (p.indexOf('<div class="guide-table-responsive">') === 0 ||
          p.indexOf('<h3') === 0 || p.indexOf('<h4') === 0) {
        return p;
      }
      if (p.indexOf('<li') !== -1) {
        return '<ul class="guide-md-ul">' + p + '</ul>';
      }
      return '<p class="guide-md-p">' + p.replace(/\\n/g, '<br>') + '</p>';
    }).join('');

    return formatted;
  }

  function getBookStudyData(bookNo) {
    bookNo = parseInt(bookNo, 10);
    if (bookNo >= 1 && bookNo <= 39) {
      if (window.BIBLIA_BOOK_STUDIES_OT && window.BIBLIA_BOOK_STUDIES_OT[bookNo]) {
        return window.BIBLIA_BOOK_STUDIES_OT[bookNo];
      }
    } else if (bookNo >= 40 && bookNo <= 66) {
      if (window.BIBLIA_BOOK_STUDIES_NT && window.BIBLIA_BOOK_STUDIES_NT[bookNo]) {
        return window.BIBLIA_BOOK_STUDIES_NT[bookNo];
      }
    }
    return null;
  }

  function getBookIntroData(bookNo) {
    bookNo = parseInt(bookNo, 10);
    var intros = window.BIBLIA_BOOK_INTROS || [];
    for (var i = 0; i < intros.length; i++) {
      if (intros[i].no === bookNo) return intros[i];
    }
    return null;
  }

  function getStartChapter(rangeStr) {
    if (!rangeStr) return 1;
    var m = String(rangeStr).match(/(\d+)/);
    return m ? parseInt(m[1], 10) : 1;
  }

  function renderBookOutlineChartHtml(bookNo, options) {
    options = options || {};
    bookNo = parseInt(bookNo, 10);
    var isStandalone = !!options.isStandalone;
    var isCompact = !!options.compact;
    var showHeading = options.showHeading !== false;
    var customTitle = options.title;

    var studyData = getBookStudyData(bookNo);
    var introData = getBookIntroData(bookNo);

    if (!studyData && !introData) {
      return '<div class="book-outline-empty">查無此書卷大綱資料</div>';
    }

    var bookName = (studyData && studyData.meta) ? studyData.meta.nameZh : (introData ? introData.name_zh : ('第 ' + bookNo + ' 卷'));
    var bookEn = (studyData && studyData.meta) ? studyData.meta.nameEn : (introData ? introData.name_en : '');
    var chapters = (studyData && studyData.meta) ? studyData.meta.chapters : (introData ? (introData.chapters || '') : '');
    var genre = (studyData && studyData.literaryStructure) ? studyData.literaryStructure.genre : (introData ? introData.category : '');
    var structureHighlights = (studyData && studyData.literaryStructure) ? studyData.literaryStructure.structureHighlights : '';

    // Normalize parts
    var parts = [];
    if (studyData && studyData.literaryStructure && studyData.literaryStructure.outline && studyData.literaryStructure.outline.length) {
      parts = studyData.literaryStructure.outline.map(function(item, idx) {
        return {
          partNo: item.partNo || (idx + 1),
          range: item.range || '',
          title: item.title || '',
          focus: item.focus || '',
          theologicalPoint: item.theologicalPoint || '',
          startChap: getStartChapter(item.range)
        };
      });
    } else if (introData && introData.outline && introData.outline.length) {
      parts = introData.outline.map(function(item, idx) {
        var startChap = getStartChapter(item.title);
        return {
          partNo: idx + 1,
          range: item.title,
          title: item.title,
          focus: item.desc || '',
          theologicalPoint: '',
          startChap: startChap
        };
      });
    }

    if (!parts.length) {
      return '<div class="book-outline-empty">此書卷暫無結構大綱資料</div>';
    }

    var html = '<div class="book-outline-chart-box' + (isCompact ? ' compact' : '') + '" data-bookno="' + bookNo + '">';

    if (showHeading) {
      var headingText = customTitle || ('《' + escapeHtml(bookName) + '》整卷書結構大綱圖表');
      html += '<div class="outline-chart-header">';
      html += '  <div class="outline-header-main">';
      html += '    <span class="outline-header-icon" aria-hidden="true">📊</span>';
      html += '    <h3 class="outline-header-title">' + headingText + '</h3>';
      if (chapters) {
        html += '    <span class="outline-badge-total">共 ' + chapters + ' 章 · ' + parts.length + ' 大段落</span>';
      }
      html += '  </div>';
      if (structureHighlights) {
        html += '  <div class="outline-header-highlights"><span class="highlight-tag">💡 結構脈絡</span> ' + escapeHtml(structureHighlights) + '</div>';
      }
      html += '</div>';
    }

    // 0. Macro Structure Stages Visual Chart (巨觀架構分析圖表)
    if (studyData && studyData.macroStructureChart && studyData.macroStructureChart.stages && studyData.macroStructureChart.stages.length) {
      var mc = studyData.macroStructureChart;
      html += '<div class="macro-chart-box">';
      html += '  <div class="macro-chart-title-bar">';
      html += '    <span class="macro-badge"><i class="fas fa-project-diagram"></i> 巨觀架構階段圖表</span>';
      html += '    <h4 class="macro-chart-title">' + escapeHtml(mc.visualTitle || (bookName + ' 巨觀結構進程')) + '</h4>';
      html += '  </div>';
      html += '  <div class="macro-chart-track">';
      mc.stages.forEach(function(st) {
        var startChap = getStartChapter(st.range);
        var readUrl = (isStandalone ? 'index.html#read/' : '#read/') + bookNo + '/' + startChap;
        html += '    <div class="macro-stage-item" style="flex: ' + (st.pct || 20) + ' 1 0;" data-stage="' + st.stageNo + '">';
        html += '      <div class="stage-top-bar">';
        html += '        <span class="stage-num-badge">Phase ' + st.stageNo + '</span>';
        if (st.pct) html += '        <span class="stage-pct-badge">' + st.pct + '%</span>';
        html += '      </div>';
        html += '      <div class="stage-range-tag"><i class="fas fa-bookmark"></i> ' + escapeHtml(st.range) + '</div>';
        html += '      <div class="stage-title">' + escapeHtml(st.title) + '</div>';
        html += '      <div class="stage-theme">' + escapeHtml(st.theme) + '</div>';
        if (st.pivot) {
          html += '      <div class="stage-pivot"><i class="fas fa-anchor"></i> 樞紐：<strong>' + escapeHtml(st.pivot) + '</strong></div>';
        }
        html += '      <a href="' + readUrl + '" class="stage-read-btn" title="跳轉閱讀第 ' + startChap + ' 章"><i class="fas fa-book-open"></i> 閱讀第 ' + startChap + ' 章</a>';
        html += '    </div>';
      });
      html += '  </div>';
      html += '</div>';
    }

    // 1. Horizontal Flow Track (橫向分段比例導覽條)
    html += '<div class="outline-flow-track" role="navigation" aria-label="全書架構導覽軌道">';
    parts.forEach(function(p) {
      var readUrl = (isStandalone ? 'index.html#read/' : '#read/') + bookNo + '/' + p.startChap;
      html += '<a href="' + readUrl + '" class="outline-flow-item" data-part="' + p.partNo + '" title="跳轉閱讀：第 ' + p.startChap + ' 章 (' + escapeHtml(p.range) + ')">';
      html += '  <div class="flow-item-head">';
      html += '    <span class="flow-item-num">P' + p.partNo + '</span>';
      html += '    <span class="flow-item-range">' + escapeHtml(p.range) + '</span>';
      html += '  </div>';
      html += '  <div class="flow-item-title">' + escapeHtml(p.title) + '</div>';
      html += '</a>';
    });
    html += '</div>';

    // 2. Structured Diagram Node Cards (大綱架構節點圖解陣列)
    html += '<div class="outline-diagram-grid">';
    parts.forEach(function(p) {
      var readUrl = (isStandalone ? 'index.html#read/' : '#read/') + bookNo + '/' + p.startChap;
      html += '<div class="outline-diagram-card" data-part="' + p.partNo + '">';
      html += '  <div class="card-part-header">';
      html += '    <div class="card-part-badge-group">';
      html += '      <span class="part-pill">Part ' + p.partNo + '</span>';
      html += '      <span class="range-pill"><i class="fas fa-bookmark" aria-hidden="true"></i> ' + escapeHtml(p.range) + '</span>';
      html += '    </div>';
      html += '    <a href="' + readUrl + '" class="card-quick-read-link" title="開啟第 ' + p.startChap + ' 章經文">';
      html += '      <span>閱讀經文</span> <i class="fas fa-external-link-alt" aria-hidden="true"></i>';
      html += '    </a>';
      html += '  </div>';

      html += '  <h4 class="card-section-title">' + escapeHtml(p.title) + '</h4>';

      if (p.focus) {
        html += '  <div class="card-info-box focus-box">';
        html += '    <div class="box-label"><i class="fas fa-compass" aria-hidden="true"></i> <strong>經文焦點與敘事脈絡：</strong></div>';
        html += '    <div class="box-content">' + escapeHtml(p.focus) + '</div>';
        html += '  </div>';
      }

      if (p.theologicalPoint) {
        html += '  <div class="card-info-box theology-box">';
        html += '    <div class="box-label"><i class="fas fa-lightbulb" aria-hidden="true"></i> <strong>神學要義與救贖啟示：</strong></div>';
        html += '    <div class="box-content">' + escapeHtml(p.theologicalPoint) + '</div>';
        html += '  </div>';
      }

      html += '  <div class="card-footer-nav">';
      html += '    <a href="' + readUrl + '" class="btn-card-read-chapter">';
      html += '      <i class="fas fa-book-open" aria-hidden="true"></i> 進入經文閱讀器（第 ' + p.startChap + ' 章）';
      html += '    </a>';
      html += '  </div>';
      html += '</div>';
    });
    html += '</div>';

    html += '</div>';
    return html;
  }

  function renderBookGeoMapHtml(bookNo, options) {
    options = options || {};
    bookNo = parseInt(bookNo, 10);
    var isStandalone = !!options.isStandalone;
    var isCompact = !!options.compact;
    var showHeading = options.showHeading !== false;
    var customTitle = options.title;

    var studyData = getBookStudyData(bookNo);
    if (!studyData || !studyData.geographyMap) {
      return '<div class="book-outline-empty">查無此書卷聖經地理動線圖資料</div>';
    }

    var gm = studyData.geographyMap;
    var bookName = (studyData.meta) ? studyData.meta.nameZh : ('第 ' + bookNo + ' 卷');
    var headingText = customTitle || ('🗺️ 《' + escapeHtml(bookName) + '》' + escapeHtml(gm.mapTitle));

    var html = '<div class="biblia-geo-map-box' + (isCompact ? ' compact' : '') + '" data-bookno="' + bookNo + '">';

    if (showHeading) {
      html += '<div class="geo-map-header">';
      html += '  <div class="geo-header-main">';
      html += '    <span class="geo-header-icon" aria-hidden="true">🗺️</span>';
      html += '    <h3 class="geo-header-title">' + headingText + '</h3>';
      if (gm.mapType) {
        html += '    <span class="geo-badge-type">' + escapeHtml(gm.mapType) + '</span>';
      }
      html += '  </div>';
      if (gm.keyRegions && gm.keyRegions.length) {
        html += '  <div class="geo-key-regions">';
        html += '    <span class="regions-label"><i class="fas fa-map-pin"></i> 核心地緣樞紐：</span>';
        gm.keyRegions.forEach(function(r) {
          html += '    <span class="geo-region-pill">' + escapeHtml(r) + '</span>';
        });
        html += '  </div>';
      }
      html += '</div>';
    }

    // Itinerary flow stages
    if (gm.routeStages && gm.routeStages.length) {
      html += '<div class="geo-map-track" role="region" aria-label="聖經歷史地理行進站點">';
      gm.routeStages.forEach(function(st) {
        var startChap = getStartChapter(st.ref);
        var readUrl = (isStandalone ? 'index.html#read/' : '#read/') + bookNo + '/' + startChap;
        html += '<div class="geo-stop-card" data-stop="' + st.stopNo + '">';
        html += '  <div class="stop-card-top">';
        html += '    <span class="stop-num-badge">Stop ' + st.stopNo + '</span>';
        if (st.ref) {
          html += '    <span class="stop-ref-tag"><i class="fas fa-bookmark"></i> ' + escapeHtml(st.ref) + '</span>';
        }
        html += '  </div>';
        html += '  <div class="stop-location-name"><i class="fas fa-location-arrow"></i> ' + escapeHtml(st.location) + '</div>';
        if (st.region) {
          html += '  <div class="stop-region-meta"><i class="fas fa-mountain-sun"></i> ' + escapeHtml(st.region) + '</div>';
        }
        html += '  <div class="stop-event-desc">' + escapeHtml(st.event) + '</div>';
        html += '  <a href="' + readUrl + '" class="stop-jump-btn" title="閱讀第 ' + startChap + ' 章經文"><i class="fas fa-book-open"></i> 查閱經文</a>';
        html += '</div>';
      });
      html += '</div>';
    }

    // Strategic theological note
    if (gm.strategicNote) {
      html += '<div class="geo-strategic-note">';
      html += '  <span class="note-label"><i class="fas fa-compass"></i> 地理地緣戰略神學意涵：</span>';
      html += '  <div class="note-text">' + escapeHtml(gm.strategicNote) + '</div>';
      html += '</div>';
    }

    // Cross-link to Interactive Satellite / SRTM Topographic / 3D DEM Geography Atlas
    var gAtlas = (typeof window !== 'undefined') ? window.BIBLIA_GEOGRAPHY_ATLAS : null;
    var gSceneIds = (gAtlas && gAtlas.bookSceneMap && gAtlas.bookSceneMap[String(bookNo)]) || [];
    if (gSceneIds.length && gAtlas.scenes) {
      html += '<div class="geo-strategic-note" style="margin-top:10px;">';
      html += '  <span class="note-label">🏔️ 本卷關聯實測衛星圖・NASA SRTM 等高地形圖與 3D 地形模型場景：</span>';
      html += '  <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;">';
      gSceneIds.forEach(function (sid) {
        var scObj = null;
        for (var k = 0; k < gAtlas.scenes.length; k++) {
          if (gAtlas.scenes[k].id === sid) { scObj = gAtlas.scenes[k]; break; }
        }
        if (!scObj) return;
        var atlasHref = (isStandalone ? 'index.html#ref/geography/' : '#ref/geography/') + scObj.id;
        html += '<a href="' + atlasHref + '" class="stop-jump-btn" style="display:inline-flex;align-items:center;gap:5px;text-decoration:none;">' +
          '🗺️ #' + scObj.order + ' ' + escapeHtml(scObj.title.split('（')[0]) + ' (' + escapeHtml(scObj.primaryRef) + ')</a>';
      });
      html += '  </div>';
      html += '</div>';
    }

    html += '</div>';
    return html;
  }

  function renderBookTheologyMatrixHtml(bookNo, options) {
    options = options || {};
    bookNo = parseInt(bookNo, 10);
    var isStandalone = !!options.isStandalone;
    var isCompact = !!options.compact;
    var showHeading = options.showHeading !== false;
    var customTitle = options.title;

    var studyData = getBookStudyData(bookNo);
    if (!studyData || !studyData.theologyMatrixChart) {
      return '<div class="book-outline-empty">查無此書卷救贖歷史神學矩陣資料</div>';
    }

    var tm = studyData.theologyMatrixChart;
    var bookName = (studyData.meta) ? studyData.meta.nameZh : ('第 ' + bookNo + ' 卷');
    var headingText = customTitle || ('✝️ 《' + escapeHtml(bookName) + '》' + escapeHtml(tm.chartTitle));

    var html = '<div class="biblia-theology-matrix-box' + (isCompact ? ' compact' : '') + '" data-bookno="' + bookNo + '">';

    if (showHeading) {
      html += '<div class="matrix-header">';
      html += '  <div class="matrix-header-main">';
      html += '    <span class="matrix-header-icon" aria-hidden="true">✝️</span>';
      html += '    <h3 class="matrix-header-title">' + headingText + '</h3>';
      html += '    <span class="matrix-badge-type">預表與基督成全矩陣</span>';
      html += '  </div>';
      html += '</div>';
    }

    if (tm.comparisonRows && tm.comparisonRows.length) {
      html += '<div class="theology-matrix-table-wrap">';
      html += '<table class="theology-matrix-table">';
      html += '  <thead>';
      html += '    <tr>';
      html += '      <th class="th-dim"><i class="fas fa-layer-group"></i> 神學維度</th>';
      html += '      <th class="th-type"><i class="fas fa-moon"></i> 舊約預表 / 律法之影</th>';
      html += '      <th class="th-antitype"><i class="fas fa-sun"></i> 基督成全 / 新約實體</th>';
      html += '      <th class="th-ref"><i class="fas fa-bible"></i> 聖經經文印證</th>';
      html += '    </tr>';
      html += '  </thead>';
      html += '  <tbody>';
      tm.comparisonRows.forEach(function(row) {
        html += '    <tr>';
        html += '      <td class="td-dim"><strong>' + escapeHtml(row.dimension) + '</strong></td>';
        html += '      <td class="td-type">' + escapeHtml(row.typeShadow) + '</td>';
        html += '      <td class="td-antitype">' + escapeHtml(row.antitypeChrist) + '</td>';
        html += '      <td class="td-ref"><span class="matrix-ref-pill">' + escapeHtml(row.scriptureSupport) + '</span></td>';
        html += '    </tr>';
      });
      html += '  </tbody>';
      html += '</table>';
      html += '</div>';
    }

    if (tm.christologicalCenter) {
      html += '<div class="theology-christ-center-box">';
      html += '  <div class="center-banner-title"><i class="fas fa-cross"></i> 基督論核心歸結 (Christological Focus)</div>';
      html += '  <div class="center-banner-body">' + escapeHtml(tm.christologicalCenter) + '</div>';
      html += '</div>';
    }

    html += '</div>';
    return html;
  }

  function renderBookDossierHtml(bookNo, options) {
    options = options || {};
    bookNo = parseInt(bookNo, 10);
    var isStandalone = !!options.isStandalone;
    var isCompact = !!options.compact;
    var showHeading = options.showHeading !== false;
    var customTitle = options.title;

    var studyData = getBookStudyData(bookNo);
    if (!studyData || !studyData.bookDossier) {
      return '<div class="book-outline-empty">查無此書卷正典檔案資料</div>';
    }

    var bd = studyData.bookDossier;
    var bookName = (studyData.meta) ? studyData.meta.nameZh : ('第 ' + bookNo + ' 卷');
    var headingText = customTitle || ('📑 《' + escapeHtml(bookName) + '》正典檔案速查表 (Canonical Dossier)');

    var html = '<div class="biblia-book-dossier-box' + (isCompact ? ' compact' : '') + '" data-bookno="' + bookNo + '">';

    if (showHeading) {
      html += '<div class="dossier-header">';
      html += '  <div class="dossier-header-main">';
      html += '    <span class="dossier-header-icon" aria-hidden="true">📑</span>';
      html += '    <h3 class="dossier-header-title">' + headingText + '</h3>';
      if (bd.canonicalOrder) {
        html += '    <span class="dossier-badge-order">' + escapeHtml(bd.canonicalOrder) + '</span>';
      }
      html += '  </div>';
      html += '</div>';
    }

    html += '<div class="dossier-table-wrap">';
    html += '<table class="dossier-table">';
    html += '  <tbody>';
    html += '    <tr>';
    html += '      <th class="dossier-th"><i class="fas fa-scroll"></i> 原文書名題注</th>';
    html += '      <td class="dossier-td dossier-title-orig">' + escapeHtml(bd.hebrewGreekTitle) + '</td>';
    html += '    </tr>';
    html += '    <tr>';
    html += '      <th class="dossier-th"><i class="fas fa-list-ol"></i> 正典地位歸類</th>';
    html += '      <td class="dossier-td">' + escapeHtml(bd.canonicalOrder) + '</td>';
    html += '    </tr>';
    html += '    <tr>';
    html += '      <th class="dossier-th"><i class="fas fa-hourglass-half"></i> 涵蓋歷史年代</th>';
    html += '      <td class="dossier-td">' + escapeHtml(bd.historicalEra) + '</td>';
    html += '    </tr>';
    html += '    <tr>';
    html += '      <th class="dossier-th"><i class="fas fa-feather-alt"></i> 成書寫作年代</th>';
    html += '      <td class="dossier-td">' + escapeHtml(bd.writingPeriod) + '</td>';
    html += '    </tr>';
    html += '    <tr>';
    html += '      <th class="dossier-th"><i class="fas fa-globe"></i> 地緣帝國脈絡</th>';
    html += '      <td class="dossier-td">' + escapeHtml(bd.geopoliticalContext) + '</td>';
    html += '    </tr>';
    html += '    <tr>';
    html += '      <th class="dossier-th"><i class="fas fa-book-open"></i> 主要文學體裁</th>';
    html += '      <td class="dossier-td"><span class="dossier-genre-pill">' + escapeHtml(bd.primaryLiteraryGenre) + '</span></td>';
    html += '    </tr>';
    html += '    <tr>';
    html += '      <th class="dossier-th"><i class="fas fa-ring"></i> 救贖聖約樞紐</th>';
    html += '      <td class="dossier-td dossier-covenant"><strong>' + escapeHtml(bd.covenantAnchor) + '</strong></td>';
    html += '    </tr>';
    html += '    <tr>';
    html += '      <th class="dossier-th"><i class="fas fa-cross"></i> 基督論原型</th>';
    html += '      <td class="dossier-td dossier-christology">' + escapeHtml(bd.christologicalArchetype) + '</td>';
    html += '    </tr>';
    html += '  </tbody>';
    html += '</table>';
    html += '</div>';

    html += '</div>';
    return html;
  }

  function renderBookIntertextualityHtml(bookNo, options) {
    options = options || {};
    bookNo = parseInt(bookNo, 10);
    var isStandalone = !!options.isStandalone;
    var isCompact = !!options.compact;
    var showHeading = options.showHeading !== false;
    var customTitle = options.title;

    var studyData = getBookStudyData(bookNo);
    if (!studyData || !studyData.canonicalIntertextuality) {
      return '<div class="book-outline-empty">查無此書卷正典互文資料</div>';
    }

    var ci = studyData.canonicalIntertextuality;
    var bookName = (studyData.meta) ? studyData.meta.nameZh : ('第 ' + bookNo + ' 卷');
    var headingText = customTitle || ('📖 《' + escapeHtml(bookName) + '》' + escapeHtml(ci.tableTitle));

    var html = '<div class="biblia-intertextuality-box' + (isCompact ? ' compact' : '') + '" data-bookno="' + bookNo + '">';

    if (showHeading) {
      html += '<div class="intertext-header">';
      html += '  <div class="intertext-header-main">';
      html += '    <span class="intertext-header-icon" aria-hidden="true">📖</span>';
      html += '    <h3 class="intertext-header-title">' + headingText + '</h3>';
      html += '    <span class="intertext-badge-type">新舊約正典互文與救贖神學回響</span>';
      html += '  </div>';
      html += '</div>';
    }

    if (ci.citations && ci.citations.length) {
      html += '<div class="intertext-table-wrap">';
      html += '<table class="intertext-table">';
      html += '  <thead>';
      html += '    <tr>';
      html += '      <th class="th-source"><i class="fas fa-bookmark"></i> 正典原處 / 引證經節</th>';
      html += '      <th class="th-target"><i class="fas fa-link"></i> 正典互文 / 對應成全經卷</th>';
      html += '      <th class="th-echo"><i class="fas fa-lightbulb"></i> 救贖歷史神學回響與釋經成全</th>';
      html += '    </tr>';
      html += '  </thead>';
      html += '  <tbody>';
      ci.citations.forEach(function(c) {
        html += '    <tr>';
        html += '      <td class="td-source"><span class="source-ref-pill">' + escapeHtml(c.sourceRef) + '</span></td>';
        html += '      <td class="td-target"><span class="target-ref-pill">' + escapeHtml(c.targetRef) + '</span></td>';
        html += '      <td class="td-echo">' + escapeHtml(c.theologicalEcho) + '</td>';
        html += '    </tr>';
      });
      html += '  </tbody>';
      html += '</table>';
      html += '</div>';
    }

    html += '</div>';
    return html;
  }

  function renderBookFourfoldTimeHtml(bookNo, options) {
    options = options || {};
    bookNo = parseInt(bookNo, 10);
    var isStandalone = !!options.isStandalone;
    var isCompact = !!options.compact;
    var showHeading = options.showHeading !== false;
    var customTitle = options.title;

    var studyData = getBookStudyData(bookNo);
    if (!studyData || !studyData.fourfoldTimeHermeneutics) {
      return '<div class="book-outline-empty">查無此書卷四重時間聖經詮釋資料</div>';
    }

    var ft = studyData.fourfoldTimeHermeneutics;
    var bookName = (studyData.meta) ? studyData.meta.nameZh : ('第 ' + bookNo + ' 卷');
    var headingText = customTitle || ft.sceneTitle || ('⏳ 《' + escapeHtml(bookName) + '》四重時間重返聖經現場與台灣神學研經透鏡');
    var hermLink = isStandalone ? 'index.html#ref/hermeneutics' : '#ref/hermeneutics';

    var html = '<div class="biblia-fourfold-time-box' + (isCompact ? ' compact' : '') + '" data-bookno="' + bookNo + '">';

    if (showHeading) {
      html += '<div class="fourfold-header">';
      html += '  <div class="fourfold-header-top">';
      html += '    <span class="fourfold-badge"><i class="fas fa-hourglass-half"></i> 四重時間聖經詮釋學 · 校園書房 VID=73</span>';
      html += '    <div class="fourfold-header-links">';
      if (ft.videoUrl) {
        html += '      <a href="' + escapeHtml(ft.videoUrl) + '" target="_blank" rel="noopener noreferrer" class="fourfold-ext-btn"><i class="fas fa-video"></i> 校園書房 VID=73 影音 ↗</a>';
      }
      html += '      <a href="' + hermLink + '" class="fourfold-hub-btn"><i class="fas fa-compass"></i> 主流研經法與台灣神學院大全 ➔</a>';
      html += '    </div>';
      html += '  </div>';
      html += '  <h3 class="fourfold-header-title">' + escapeHtml(headingText) + '</h3>';
      if (ft.sourceRef) {
        html += '  <p class="fourfold-header-sub">' + escapeHtml(ft.sourceRef) + ' · 將詮釋主權交還給正在說話的三一上帝</p>';
      }
      html += '</div>';
    }

    if (ft.fourTimes && ft.fourTimes.length) {
      html += '<div class="fourfold-times-grid">';
      var timeColors = ['#d97706', '#2563eb', '#dc2626', '#059669'];
      ft.fourTimes.forEach(function(tm, idx) {
        var accentColor = timeColors[idx % 4];
        html += '<div class="fourfold-time-card" data-time="' + tm.timeNo + '" style="--ft-accent:' + accentColor + ';">';
        html += '  <div class="ft-card-head">';
        html += '    <span class="ft-time-pill">' + escapeHtml(tm.badge) + '</span>';
        html += '    <span class="ft-trinity-tag">' + escapeHtml(tm.trinityRole) + '</span>';
        html += '  </div>';
        html += '  <h4 class="ft-card-title">' + escapeHtml(tm.title) + '</h4>';
        if (tm.sceneFocus) {
          html += '  <div class="ft-scene-anchor"><strong>🎯 現場焦點：</strong>' + escapeHtml(tm.sceneFocus) + '</div>';
        }
        html += '  <p class="ft-card-desc">' + escapeHtml(tm.description) + '</p>';
        if (tm.reflectionQuestion) {
          html += '  <div class="ft-reflection-box"><i class="fas fa-lightbulb"></i> <strong>重返現場默想提問：</strong>' + escapeHtml(tm.reflectionQuestion) + '</div>';
        }
        html += '</div>';
      });
      html += '</div>';
    }

    if (ft.taiwanTheologicalPrism && ft.taiwanTheologicalPrism.length) {
      html += '<div class="fourfold-prism-section">';
      html += '  <div class="prism-sec-head">';
      html += '    <h4 class="prism-sec-title"><i class="fas fa-university"></i> 台灣正統神學院（台神・華神・靈神・浸神・中神・正道）與五大教會體系研經透鏡</h4>';
      html += '    <span class="prism-sec-sub">長老會 · 靈糧堂 · 行道會 · 浸信會 · 聖教會 多元互補亮光</span>';
      html += '  </div>';
      html += '  <div class="fourfold-prism-grid">';
      ft.taiwanTheologicalPrism.forEach(function(pr) {
        html += '    <div class="fourfold-prism-card">';
        html += '      <div class="prism-card-title"><i class="fas fa-place-of-worship"></i> ' + escapeHtml(pr.tradition) + '</div>';
        html += '      <div class="prism-card-body">' + escapeHtml(pr.focus) + '</div>';
        html += '    </div>';
      });
      html += '  </div>';
      html += '</div>';
    }

    html += '</div>';
    return html;
  }

  function renderBookStudyGuideHtml(bookNo, options) {
    options = options || {};
    var isStandalone = !!options.isStandalone;
    var data = getBookStudyData(bookNo);
    if (!data) {
      return '<div class="book-guide-error"><p>查無第 ' + escapeHtml(bookNo) + ' 卷聖經深入研究導讀資料。</p></div>';
    }

    var m = data.meta;
    var h = data.historicalContext;
    var a = data.authorshipDebate;
    var t = data.theologyAndChrist;
    var l = data.literaryStructure;
    var prevBookNo = m.bookNo > 1 ? m.bookNo - 1 : null;
    var nextBookNo = m.bookNo < 66 ? m.bookNo + 1 : null;

    var prevLink = prevBookNo ? (isStandalone ? 'book_guide.html?book=' + prevBookNo : '#ref/book_study/' + prevBookNo) : null;
    var nextLink = nextBookNo ? (isStandalone ? 'book_guide.html?book=' + nextBookNo : '#ref/book_study/' + nextBookNo) : null;
    var listLink = isStandalone ? 'index.html#ref/intros' : '#ref/intros';
    var readLink = '#read/' + m.bookNo + '/1';

    // Build quick book jump options
    var jumpSelectHtml = '<div class="guide-book-jump-wrap">' +
      '<select class="guide-book-jump-select" data-isstandalone="' + (isStandalone ? '1' : '0') + '" aria-label="切換研讀書卷" onchange="if(this.dataset.isstandalone===\\\'1\\\'){location.href=\\\'book_guide.html?book=\\\'+this.value;}">' +
      '<optgroup label="── 舊約聖經 (39卷) ──">';
    
    ALL_BOOKS_META.forEach(function(bk) {
      if (bk.no === 40) {
        jumpSelectHtml += '</optgroup><optgroup label="── 新約聖經 (27卷) ──">';
      }
      var isSel = (bk.no === m.bookNo) ? ' selected' : '';
      var numStr = bk.no < 10 ? ('0' + bk.no) : ('' + bk.no);
      jumpSelectHtml += '<option value="' + bk.no + '"' + isSel + '>#' + numStr + ' ' + escapeHtml(bk.nameZh) + ' (' + escapeHtml(bk.nameEn) + ')</option>';
    });
    jumpSelectHtml += '</optgroup></select></div>';

    var html = '';
    html += '<div class="book-guide-container' + (isStandalone ? ' standalone' : '') + '">';
    
    // Top Navigation & Breadcrumbs
    html += '  <header class="book-guide-header">';
    html += '    <div class="book-guide-nav-bar">';
    html += '      <a href="' + listLink + '" class="guide-nav-btn guide-btn-back"><i class="fas fa-arrow-left"></i> 返回 66 卷簡介</a>';
    html += '      ' + jumpSelectHtml;
    html += '      <div class="guide-prev-next-group">';
    if (prevLink) {
      html += '        <a href="' + prevLink + '" class="guide-nav-btn"><i class="fas fa-chevron-left"></i> 上一卷</a>';
    }
    if (nextLink) {
      html += '        <a href="' + nextLink + '" class="guide-nav-btn">下一卷 <i class="fas fa-chevron-right"></i></a>';
    }
    html += '        <a href="' + readLink + '" class="guide-nav-btn guide-btn-read"><i class="fas fa-book-open"></i> 開始閱讀經文</a>';
    html += '      </div>';
    html += '    </div>';

    // Hero Section
    html += '    <div class="book-guide-hero">';
    html += '      <div class="hero-badge-group">';
    html += '        <span class="guide-badge badge-testament">' + (m.testament === 'OT' ? '舊約' : '新約') + '</span>';
    html += '        <span class="guide-badge badge-category">' + escapeHtml(m.category) + '</span>';
    html += '        <span class="guide-badge badge-chapters">共 ' + m.chapters + ' 章</span>';
    html += '        <span class="guide-badge badge-no">卷 ' + m.bookNo + ' / 66</span>';
    html += '      </div>';
    html += '      <h1 class="hero-book-title">' + escapeHtml(m.nameZh) + ' <span class="hero-en-title">' + escapeHtml(m.nameEn) + '</span></h1>';
    html += '      <div class="hero-original-title"><i class="fas fa-scroll"></i> 原文題名：<strong>' + escapeHtml(m.originalTitle) + '</strong></div>';
    html += '      <p class="hero-theme-summary"><i class="fas fa-quote-left"></i> ' + escapeHtml(m.theme) + ' <i class="fas fa-quote-right"></i></p>';
    html += '    </div>';

    // Meta Specs Grid
    html += '    <div class="book-guide-specs-grid">';
    html += '      <div class="spec-card"><div class="spec-label"><i class="fas fa-user-edit"></i> 執筆作者</div><div class="spec-val">' + escapeHtml(m.author) + '</div></div>';
    html += '      <div class="spec-card"><div class="spec-label"><i class="fas fa-calendar-alt"></i> 寫作日期</div><div class="spec-val">' + escapeHtml(m.date) + '</div></div>';
    html += '      <div class="spec-card"><div class="spec-label"><i class="fas fa-map-marker-alt"></i> 寫作地點</div><div class="spec-val">' + escapeHtml(m.location) + '</div></div>';
    html += '      <div class="spec-card"><div class="spec-label"><i class="fas fa-users"></i> 受書對象</div><div class="spec-val">' + escapeHtml(m.recipients) + '</div></div>';
    html += '    </div>';
    html += '  </header>';

    // Main Content Sections
    html += '  <main class="book-guide-main">';

    // 00. Canonical Book Dossier (正典檔案速查表)
    if (data.bookDossier) {
      html += '    <section class="guide-section section-book-dossier" id="guide-sec-dossier" data-section-title="正典檔案速查" data-section-icon="fa-table-list">';
      html += renderBookDossierHtml(bookNo, { isStandalone: isStandalone, showHeading: true });
      html += '    </section>';
    }

    // 0. Youth & Beginner Field Guide (青少年與初信者平易近人導讀)
    if (data.youthGuide) {
      var yg = data.youthGuide;
      html += '    <section class="guide-section section-youth-guide" id="guide-sec-youth" data-section-title="青年破冰導讀" data-section-icon="fa-compass">';
      html += '      <div class="youth-guide-banner">';
      html += '        <div class="youth-banner-badge"><i class="fas fa-compass"></i> 青少年與初信者專屬指南 · 30秒極速讀懂</div>';
      html += '        <h2 class="guide-section-title youth-title"><i class="fas fa-sparkles"></i> 青年破冰與生命探索視角</h2>';
      html += '        <p class="youth-banner-sub">為第一次接觸聖經的讀者與青少年量身打造 · 告別枯燥 · 30秒秒懂 · 破案線索 · 痛點共鳴</p>';
      html += '      </div>';
      
      html += '      <div class="youth-cards-grid">';
      if (yg.hookQuestion) {
        html += '        <div class="youth-card hook-card">';
        html += '          <div class="card-tag tag-hook"><i class="fas fa-fire"></i> 🎯 震撼破冰大問句</div>';
        html += '          <div class="card-body hook-text">' + escapeHtml(yg.hookQuestion) + '</div>';
        html += '        </div>';
      }
      
      if (yg.elevatorPitch30s) {
        html += '        <div class="youth-card pitch-card">';
        html += '          <div class="card-tag tag-pitch"><i class="fas fa-bolt"></i> ⚡ 30秒極速秒懂這卷書</div>';
        html += '          <div class="card-body pitch-text">' + escapeHtml(yg.elevatorPitch30s) + '</div>';
        html += '        </div>';
      }
      html += '      </div>';

      html += '      <div class="youth-sub-grid">';
      if (yg.beginnerTips && yg.beginnerTips.length) {
        html += '        <div class="youth-sub-card tips-card">';
        html += '          <div class="sub-card-header"><i class="fas fa-lightbulb"></i> 🔍 初學者讀經避坑錦囊</div>';
        html += '          <ul class="tips-list">';
        yg.beginnerTips.forEach(function(tip) {
          html += '            <li><i class="fas fa-check-circle tip-check-icon"></i> ' + escapeHtml(tip) + '</li>';
        });
        html += '          </ul>';
        html += '        </div>';
      }

      if (yg.youthLifeConnection) {
        html += '        <div class="youth-sub-card life-card">';
        html += '          <div class="sub-card-header"><i class="fas fa-heartbeat"></i> 💡 當代青年生活痛點共鳴與實踐</div>';
        html += '          <div class="life-content">' + escapeHtml(yg.youthLifeConnection) + '</div>';
        html += '        </div>';
      }
      html += '      </div>';
      html += '    </section>';
    }

    // 0.1 Academic Paper Research Specification (正統神學院碩博士等級學術論文規格)
    if (data.academicPaper) {
      var ap = data.academicPaper;
      html += '    <section class="guide-section section-academic-paper" id="guide-sec-academic" data-section-title="學術論文命題" data-section-icon="fa-graduation-cap">';
      html += '      <div class="academic-paper-card">';
      html += '        <div class="academic-header-bar">';
      html += '          <div class="academic-badge-group">';
      html += '            <span class="academic-badge"><i class="fas fa-graduation-cap"></i> 正統神學院碩博士等級學術論文規格</span>';
      html += '            <span class="academic-sub-badge">Biblia 研經學術論壇 · 專題論證</span>';
      html += '          </div>';
      html += '          <h3 class="academic-paper-title">《' + escapeHtml(m.nameZh) + '》神學命題、正典定位與救贖歷史論辯</h3>';
      html += '        </div>';

      if (ap.thesis) {
        html += '        <div class="academic-block thesis-block">';
        html += '          <div class="block-label"><i class="fas fa-certificate"></i> 【論文核心命題 Thesis Proposition】</div>';
        html += '          <div class="block-content">' + escapeHtml(ap.thesis) + '</div>';
        html += '        </div>';
      }

      if (ap.abstract) {
        html += '        <div class="academic-block abstract-block">';
        html += '          <div class="block-label"><i class="fas fa-file-alt"></i> 【學術論文摘要 Scholarly Abstract】</div>';
        html += '          <div class="block-content">' + escapeHtml(ap.abstract) + '</div>';
        html += '        </div>';
      }

      if (ap.keywordsAcademic && ap.keywordsAcademic.length) {
        html += '        <div class="academic-keywords-row">';
        html += '          <span class="keywords-title"><i class="fas fa-tags"></i> 【專門學術關鍵詞 Keywords】：</span>';
        html += '          <div class="keywords-pills">';
        ap.keywordsAcademic.forEach(function(kw) {
          html += '            <span class="kw-academic-pill">' + escapeHtml(kw) + '</span>';
        });
        html += '          </div>';
        html += '        </div>';
      }

      html += '      </div>';
      html += '    </section>';
    }

    // 1. Key Verses
    if (m.keyVerses && m.keyVerses.length) {
      html += '    <section class="guide-section section-key-verses" id="guide-sec-verses" data-section-title="核心金句鑰節" data-section-icon="fa-key">';
      html += '      <h2 class="guide-section-title"><i class="fas fa-key"></i> 核心金句與神學鑰節</h2>';
      html += '      <div class="key-verses-list">';
      m.keyVerses.forEach(function(kv) {
        var jumpMatch = String(kv.ref).match(/(\d+):(\d+)/);
        var jumpChap = jumpMatch ? jumpMatch[1] : 1;
        var jumpVerse = jumpMatch ? jumpMatch[2] : 1;
        var readJumpUrl = (isStandalone ? 'index.html#read/' : '#read/') + m.bookNo + '/' + jumpChap + '/' + jumpVerse;
        html += '        <div class="key-verse-card">';
        html += '          <div class="verse-header">';
        html += '            <span class="verse-ref"><i class="fas fa-bookmark"></i> ' + escapeHtml(kv.ref) + '</span>';
        html += '            <div class="verse-actions-group">';
        html += '              <button type="button" class="verse-action-btn btn-copy-verse" data-book="' + escapeHtml(m.nameZh) + '" data-ref="' + escapeHtml(kv.ref) + '" data-text="' + escapeHtml(kv.text) + '" title="複製此節金句與出處"><i class="fas fa-copy"></i> 複製金句</button>';
        html += '              <a href="' + readJumpUrl + '" class="verse-jump-btn" title="在閱讀器中開啟此經節"><i class="fas fa-external-link-alt"></i> 閱讀經文</a>';
        html += '            </div>';
        html += '          </div>';
        html += '          <blockquote class="verse-text">' + escapeHtml(kv.text) + '</blockquote>';
        if (kv.note) {
          html += '          <div class="verse-note"><i class="fas fa-info-circle"></i> ' + escapeHtml(kv.note) + '</div>';
        }
        html += '        </div>';
      });
      html += '      </div>';
      html += '    </section>';
    }

    // 2. Historical & Canonical Context
    html += '    <section class="guide-section section-history" id="guide-sec-history" data-section-title="歷史地理考古" data-section-icon="fa-landmark">';
    html += '      <h2 class="guide-section-title"><i class="fas fa-landmark"></i> 歷史地理、考古發現與正典脈絡</h2>';
    html += '      <div class="guide-text-block summary-block">' + escapeHtml(h.summary) + '</div>';
    html += '      <div class="history-details-grid">';
    html += '        <div class="detail-card"><div class="detail-title"><i class="fas fa-globe-asia"></i> 地緣政治與歷史背景</div><div class="detail-content">' + escapeHtml(h.geopolitical) + '</div></div>';
    html += '        <div class="detail-card"><div class="detail-title"><i class="fas fa-archway"></i> 考古學重大實證</div><div class="detail-content">' + escapeHtml(h.archaeology) + '</div></div>';
    html += '        <div class="detail-card full-width"><div class="detail-title"><i class="fas fa-layer-group"></i> 正典位置與救贖進程</div><div class="detail-content">' + escapeHtml(h.canonicalContext) + '</div></div>';
    html += '      </div>';
    html += renderBookGeoMapHtml(bookNo, { isStandalone: isStandalone, showHeading: true, title: '🗺️ 《' + escapeHtml(m.nameZh) + '》歷史地緣與行進動線全圖' });
    html += '    </section>';

    // 3. Authorship & Evangelical Defense
    html += '    <section class="guide-section section-authorship" id="guide-sec-authorship" data-section-title="作者爭辯辨析" data-section-icon="fa-feather-alt">';
    html += '      <h2 class="guide-section-title"><i class="fas fa-feather-alt"></i> 作者爭辯與正統福音派學術辨析</h2>';
    html += '      <div class="authorship-grid">';
    html += '        <div class="author-view-card traditional"><div class="view-tag">正統教會傳統立場</div><div class="view-body">' + escapeHtml(a.traditionalView) + '</div></div>';
    html += '        <div class="author-view-card critical"><div class="view-tag">批判學派假設</div><div class="view-body">' + escapeHtml(a.criticalTheories) + '</div></div>';
    html += '        <div class="author-view-card rebuttal full-width"><div class="view-tag">正統福音派學術駁議與證據</div><div class="view-body">' + escapeHtml(a.evangelicalRebuttal) + '</div></div>';
    html += '      </div>';
    html += '    </section>';

    // 4. Theology, Covenant & Christology
    html += '    <section class="guide-section section-theology" id="guide-sec-theology" data-section-title="聖約基督成全" data-section-icon="fa-cross">';
    html += '      <h2 class="guide-section-title"><i class="fas fa-cross"></i> 聖約神學定位、核心主題與基督論成全</h2>';
    html += '      <div class="covenant-card"><div class="covenant-title"><i class="fas fa-ring"></i> 聖約歷史定位 (Covenantal Location)</div><div class="covenant-body">' + escapeHtml(t.covenantLocation) + '</div></div>';
    
    html += '      <div class="themes-container">';
    html += '        <h3 class="subsection-title"><i class="fas fa-shield-alt"></i> 本書核心神學主題</h3>';
    html += '        <div class="themes-grid">';
    t.majorThemes.forEach(function(th) {
      html += '          <div class="theme-card">';
      html += '            <div class="theme-title">' + escapeHtml(th.title) + '</div>';
      html += '            <div class="theme-desc">' + escapeHtml(th.desc) + '</div>';
      html += '          </div>';
    });
    html += '        </div>';
    html += '      </div>';

    html += renderBookTheologyMatrixHtml(bookNo, { isStandalone: isStandalone, showHeading: true, title: '✝️ 《' + escapeHtml(m.nameZh) + '》聖約神學與基督成全矩陣' });
    if (data.canonicalIntertextuality) {
      html += renderBookIntertextualityHtml(bookNo, { isStandalone: isStandalone, showHeading: true });
    }

    html += '      <div class="christology-card">';
    html += '        <div class="christology-header"><i class="fas fa-sun"></i> 基督論與彌賽亞預表 (Christology & Typology)</div>';
    html += '        <div class="christology-content">' + escapeHtml(t.christology) + '</div>';
    html += '      </div>';
    html += '    </section>';

    // 5. 🏛️ Biblia 專家委員會七大座席評註與 7x7 研經典範 (The 7-Seat Expert Council)
    if (data.expertCouncilPerspectives) {
      html += '    <section class="guide-section section-expert-council" id="guide-sec-council" data-section-title="專家七席評註" data-section-icon="fa-landmark">';
      html += '      <div class="expert-council-banner">';
      html += '        <div class="expert-banner-badge"><i class="fas fa-certificate"></i> 專家委員會座席審定 · 7x7 深度研經</div>';
      html += '        <h2 class="guide-section-title expert-title"><i class="fas fa-landmark"></i> Biblia 專家委員會七席評註與 7x7 研經典範</h2>';
      html += '        <p class="expert-banner-sub">跨學科、正統神學院級 7 大座席聯合審核 · 聖約神學 · 原文字義 · 近東考古 · 基督論 · 護教學 · 門徒操練 · 文庫美學</p>';
      html += '      </div>';
      html += '      <div class="expert-seats-grid">';
      
      var seatsInfo = [
        { id: "covenantTheology", name: "席位 1: 正統聖約神學席", title: "Covenant Theology", icon: "fa-scroll", color: "#8b5cf6" },
        { id: "originalLanguages", name: "席位 2: 閃族與希臘語文學席", title: "Philology & Strong Exegesis", icon: "fa-language", color: "#3b82f6" },
        { id: "archaeology", name: "席位 3: 古代近東考古與地理席", title: "Archaeology & Geography", icon: "fa-monument", color: "#d97706" },
        { id: "christologyTypology", name: "席位 4: 正典互文與基督論席", title: "Canonical Christology", icon: "fa-cross", color: "#ef4444" },
        { id: "apologeticsOrthodoxy", name: "席位 5: 正統教義防衛與護教學席", title: "Apologetics & Orthodoxy", icon: "fa-shield-halved", color: "#059669" },
        { id: "pastoralDiscipleship", name: "席位 6: 教牧釋經與信徒門訓席", title: "Pastoral & Discipleship", icon: "fa-hands-holding-child", color: "#0284c7" },
        { id: "literaryArtistry", name: "席位 7: 文學修辭與和風工藝席", title: "Literary Architecture & Cadence", icon: "fa-feather-pointed", color: "#b45309" }
      ];

      seatsInfo.forEach(function(st) {
        var text = data.expertCouncilPerspectives[st.id];
        if (text) {
          html += '        <div class="expert-seat-card" data-seat="' + st.id + '">';
          html += '          <div class="expert-seat-header">';
          html += '            <span class="seat-icon-box" style="color: ' + st.color + '"><i class="fas ' + st.icon + '"></i></span>';
          html += '            <div class="seat-title-group">';
          html += '              <div class="seat-name">' + escapeHtml(st.name) + '</div>';
          html += '              <div class="seat-en-title">' + escapeHtml(st.title) + '</div>';
          html += '            </div>';
          html += '          </div>';
          html += '          <div class="expert-seat-body">' + escapeHtml(text) + '</div>';
          html += '        </div>';
        }
      });

      html += '      </div>';
      html += '    </section>';
    }

    // 5B. ⏳ 四重時間重返聖經現場與台灣正統神學研經透鏡 (Fourfold Time Hermeneutics & Taiwan Seminary/Denominational Prism)
    if (data.fourfoldTimeHermeneutics) {
      html += '    <section class="guide-section section-fourfold-time" id="guide-sec-fourfold" data-section-title="四重時間釋經" data-section-icon="fa-hourglass-half">';
      html += renderBookFourfoldTimeHtml(bookNo, { isStandalone: isStandalone, showHeading: true });
      html += '    </section>';
    }

    // 6. Literary Structure & Detailed Outline
    html += '    <section class="guide-section section-structure" id="guide-sec-structure" data-section-title="宏觀架構大綱" data-section-icon="fa-sitemap">';
    html += '      <h2 class="guide-section-title"><i class="fas fa-sitemap"></i> 文學體裁、結構特點與逐段深度大綱</h2>';
    html += '      <div class="structure-meta-card">';
    html += '        <div class="meta-row"><strong>文學體裁：</strong> ' + escapeHtml(l.genre) + '</div>';
    html += '        <div class="meta-row"><strong>結構特色：</strong> ' + escapeHtml(l.structureHighlights) + '</div>';
    html += '      </div>';
    
    html += renderBookOutlineChartHtml(bookNo, { isStandalone: isStandalone, showHeading: true, title: '《' + escapeHtml(m.nameZh) + '》整卷書宏觀架構圖表' });

    html += '      <div class="outline-timeline">';
    l.outline.forEach(function(item) {
      html += '        <div class="outline-node">';
      html += '          <div class="node-part-badge">第 ' + item.partNo + ' 部分</div>';
      html += '          <div class="node-content">';
      html += '            <div class="node-header">';
      html += '              <span class="node-range">' + escapeHtml(item.range) + '</span>';
      html += '              <h4 class="node-title">' + escapeHtml(item.title) + '</h4>';
      html += '            </div>';
      html += '            <div class="node-focus"><i class="fas fa-align-left"></i> <strong>經文綜述：</strong> ' + escapeHtml(item.focus) + '</div>';
      html += '            <div class="node-point"><i class="fas fa-lightbulb"></i> <strong>神學要義：</strong> ' + escapeHtml(item.theologicalPoint) + '</div>';
      html += '          </div>';
      html += '        </div>';
    });
    html += '      </div>';
    html += '    </section>';

    // 6. Original Key Words & Exegesis
    if (data.keyWordsOriginal && data.keyWordsOriginal.length) {
      html += '    <section class="guide-section section-keywords" id="guide-sec-keywords" data-section-title="原文關鍵字詞" data-section-icon="fa-language">';
      html += '      <h2 class="guide-section-title"><i class="fas fa-language"></i> 原文關鍵詞彙神學釋經 (Hebrew / Greek)</h2>';
      html += '      <div class="keywords-grid">';
      data.keyWordsOriginal.forEach(function(kw) {
        html += '        <div class="keyword-card">';
        html += '          <div class="kw-header">';
        html += '            <span class="kw-orig">' + escapeHtml(kw.original) + '</span>';
        html += '            <span class="kw-trans">(' + escapeHtml(kw.transliteration) + ')</span>';
        if (kw.strongs) {
          html += '            <span class="kw-strongs clickable-strong-tag" data-strong="' + escapeHtml(kw.strongs) + '" title="點擊檢視 Strong 字典釋義"><i class="fas fa-search-plus"></i> ' + escapeHtml(kw.strongs) + '</span>';
        }
        html += '          </div>';
        html += '          <div class="kw-meaning"><strong>字義：</strong> ' + escapeHtml(kw.meaning) + '</div>';
        html += '          <div class="kw-exp">' + escapeHtml(kw.explanation) + '</div>';
        html += '        </div>';
      });
      html += '      </div>';
      html += '    </section>';
    }

    // 7. Interpretive Issues & Controversies
    if (data.interpretiveIssues && data.interpretiveIssues.length) {
      html += '    <section class="guide-section section-interpretive" id="guide-sec-interpretive" data-section-title="難解爭議共識" data-section-icon="fa-balance-scale">';
      html += '      <h2 class="guide-section-title"><i class="fas fa-balance-scale"></i> 難解經文、學術爭議與歸正神學共識</h2>';
      html += '      <div class="interpretive-list">';
      data.interpretiveIssues.forEach(function(issue) {
        html += '        <div class="issue-card">';
        html += '          <h3 class="issue-title"><i class="fas fa-question-circle"></i> ' + escapeHtml(issue.issue) + '</h3>';
        html += '          <div class="issue-views"><strong>主要學術觀點：</strong> ' + escapeHtml(issue.views) + '</div>';
        html += '          <div class="issue-consensus"><strong>正統歸正福音派共識：</strong> ' + escapeHtml(issue.reformedConsensus) + '</div>';
        html += '        </div>';
      });
      html += '      </div>';
      html += '    </section>';
    }

    // 8. Pastoral Applications
    if (data.pastoralApplications && data.pastoralApplications.length) {
      html += '    <section class="guide-section section-applications" id="guide-sec-applications" data-section-title="教牧生活應用" data-section-icon="fa-hands-helping">';
      html += '      <h2 class="guide-section-title"><i class="fas fa-hands-helping"></i> 教牧與基督徒生活實踐應用</h2>';
      html += '      <div class="applications-grid">';
      data.pastoralApplications.forEach(function(app) {
        html += '        <div class="application-card">';
        html += '          <div class="app-area"><i class="fas fa-check-circle"></i> ' + escapeHtml(app.area) + '</div>';
        html += '          <div class="app-principle"><strong>聖經原則：</strong> ' + escapeHtml(app.principle) + '</div>';
        html += '          <div class="app-desc">' + escapeHtml(app.application) + '</div>';
        html += '        </div>';
      });
      html += '      </div>';
      html += '    </section>';
    }

    // 9. Bibliography & Recommended Commentaries
    if (data.bibliography && data.bibliography.length) {
      html += '    <section class="guide-section section-biblio" id="guide-sec-biblio" data-section-title="經典註釋書目" data-section-icon="fa-book">';
      html += '      <h2 class="guide-section-title"><i class="fas fa-book"></i> 學術註釋書目與經典研經書單</h2>';
      html += '      <div class="biblio-grid">';
      data.bibliography.forEach(function(b) {
        html += '        <div class="biblio-card">';
        html += '          <div class="biblio-cat-badge">' + escapeHtml(b.category) + '</div>';
        html += '          <div class="biblio-title">' + escapeHtml(b.title) + '</div>';
        html += '          <div class="biblio-author"><i class="fas fa-user-pen"></i> ' + escapeHtml(b.author) + '</div>';
        html += '          <div class="biblio-desc">' + escapeHtml(b.desc) + '</div>';
        html += '        </div>';
      });
      html += '      </div>';
      html += '    </section>';
    }

    // Bottom Navigation
    html += '    <footer class="book-guide-footer-nav">';
    html += '      <div class="footer-nav-buttons">';
    if (prevLink) {
      html += '        <a href="' + prevLink + '" class="guide-nav-btn"><i class="fas fa-arrow-left"></i> 前往第 ' + prevBookNo + ' 卷</a>';
    }
    html += '        <a href="' + listLink + '" class="guide-nav-btn guide-btn-back"><i class="fas fa-th"></i> 66 卷聖經簡介總表</a>';
    html += '        ' + jumpSelectHtml;
    html += '        <a href="' + readLink + '" class="guide-nav-btn guide-btn-read"><i class="fas fa-book-open"></i> 閱讀經文第 1 章</a>';
    if (nextLink) {
      html += '        <a href="' + nextLink + '" class="guide-nav-btn">前往第 ' + nextBookNo + ' 卷 <i class="fas fa-arrow-right"></i></a>';
    }
    html += '      </div>';
    html += '    </footer>';

    html += '  </main>';
    html += '</div>';

    return html;
  }

  function renderSurveyGuideHtml(surveyKey, options) {
    options = options || {};
    var isStandalone = !!options.isStandalone;
    var data = null;
    if (window.BIBLIA_BIBLE_SURVEYS) {
      data = window.BIBLIA_BIBLE_SURVEYS[surveyKey] || window.BIBLIA_BIBLE_SURVEYS[surveyKey.toLowerCase()];
    }
    if (!data) {
      return '<div class="book-guide-error"><p>查無總覽研究資料 (' + escapeHtml(surveyKey) + ')。</p></div>';
    }

    var listLink = isStandalone ? 'index.html#ref/intros' : '#ref/intros';
    var isOT = (data.id === 'ot_survey' || surveyKey === 'otSurvey' || surveyKey === 'ot_survey');

    var html = '';
    html += '<div class="book-guide-container survey-container' + (isStandalone ? ' standalone' : '') + '">';
    
    // Header
    html += '  <header class="book-guide-header survey-header">';
    html += '    <div class="book-guide-nav-bar">';
    html += '      <a href="' + listLink + '" class="guide-nav-btn guide-btn-back"><i class="fas fa-arrow-left"></i> 返回 66 卷簡介</a>';
    html += '      <div class="guide-prev-next-group">';
    if (isOT) {
      html += '        <a href="' + (isStandalone ? 'book_guide.html?survey=nt_survey' : '#ref/nt_survey') + '" class="guide-nav-btn">前往新約總覽 <i class="fas fa-arrow-right"></i></a>';
    } else {
      html += '        <a href="' + (isStandalone ? 'book_guide.html?survey=ot_survey' : '#ref/ot_survey') + '" class="guide-nav-btn"><i class="fas fa-arrow-left"></i> 前往舊約總覽</a>';
    }
    html += '      </div>';
    html += '    </div>';

    // Hero
    html += '    <div class="book-guide-hero survey-hero">';
    html += '      <div class="hero-badge-group">';
    html += '        <span class="guide-badge badge-testament">' + (isOT ? '舊約全書 39 卷' : '新約全書 27 卷') + '</span>';
    html += '        <span class="guide-badge badge-category">神學院級權威總覽</span>';
    html += '      </div>';
    html += '      <h1 class="hero-book-title">' + escapeHtml(data.title) + '</h1>';
    html += '      <div class="hero-original-title"><i class="fas fa-compass"></i> 主題副標：<strong>' + escapeHtml(data.subtitle) + '</strong></div>';
    html += '      <p class="hero-theme-summary"><i class="fas fa-quote-left"></i> ' + escapeHtml(data.meta.coreMotto) + ' <i class="fas fa-quote-right"></i></p>';
    html += '    </div>';

    // Meta Specs Grid
    html += '    <div class="book-guide-specs-grid">';
    html += '      <div class="spec-card"><div class="spec-label"><i class="fas fa-book"></i> 書卷總數</div><div class="spec-val">' + escapeHtml(data.meta.bookCount) + ' 卷</div></div>';
    html += '      <div class="spec-card"><div class="spec-label"><i class="fas fa-history"></i> 涵蓋時期</div><div class="spec-val">' + escapeHtml(data.meta.spanYears) + '</div></div>';
    html += '      <div class="spec-card"><div class="spec-label"><i class="fas fa-language"></i> 主要語言</div><div class="spec-val">' + escapeHtml(data.meta.primaryLanguage) + '</div></div>';
    html += '      <div class="spec-card"><div class="spec-label"><i class="fas fa-layer-group"></i> 正典分卷</div><div class="spec-val">' + escapeHtml(data.meta.canonCategories) + '</div></div>';
    html += '    </div>';
    html += '  </header>';

    // Main Sections
    html += '  <main class="book-guide-main">';

    if (data.sections && data.sections.length) {
      data.sections.forEach(function(sec, idx) {
        html += '    <section class="guide-section section-survey-part" id="' + escapeHtml(sec.id) + '" data-section-title="' + escapeHtml(sec.title) + '" data-section-icon="fa-book-reader">';
        html += '      <h2 class="guide-section-title"><i class="fas fa-book-reader"></i> ' + escapeHtml(sec.title) + '</h2>';
        html += '      <div class="survey-section-content">' + formatMarkdown(sec.content) + '</div>';
        html += '    </section>';
      });
    }

    // Bottom Nav
    html += '    <footer class="book-guide-footer-nav">';
    html += '      <div class="footer-nav-buttons">';
    html += '        <a href="' + listLink + '" class="guide-nav-btn guide-btn-back"><i class="fas fa-th"></i> 返回 66 卷聖經簡介</a>';
    if (isOT) {
      html += '        <a href="' + (isStandalone ? 'book_guide.html?survey=nt_survey' : '#ref/nt_survey') + '" class="guide-nav-btn">閱讀新約總覽 <i class="fas fa-arrow-right"></i></a>';
    } else {
      html += '        <a href="' + (isStandalone ? 'book_guide.html?survey=ot_survey' : '#ref/ot_survey') + '" class="guide-nav-btn"><i class="fas fa-arrow-left"></i> 閱讀舊約總覽</a>';
    }
    html += '      </div>';
    html += '    </footer>';

    html += '  </main>';
    html += '</div>';

    return html;
  }

  // Export functions to window
  window.renderBookOutlineChartHtml = renderBookOutlineChartHtml;
  window.renderBookGeoMapHtml = renderBookGeoMapHtml;
  window.renderBookTheologyMatrixHtml = renderBookTheologyMatrixHtml;
  window.renderBookDossierHtml = renderBookDossierHtml;
  window.renderBookIntertextualityHtml = renderBookIntertextualityHtml;
  window.renderBookFourfoldTimeHtml = renderBookFourfoldTimeHtml;
  window.renderBookStudyGuideHtml = renderBookStudyGuideHtml;
  window.renderSurveyGuideHtml = renderSurveyGuideHtml;
  window.ALL_BOOKS_META = ALL_BOOKS_META;

})(typeof window !== 'undefined' ? window : this);
"""
    target_path = os.path.join(APP_DATA_DIR, "book_guide_renderer.js")
    with open(target_path, "w", encoding="utf-8") as f:
        f.write(renderer_code)
    print(f"Generated {target_path} ({len(renderer_code)} bytes)")

def main():
    print("=== STARTING BIBLIA 66 BOOK STUDIES & SURVEYS BUILD ===")
    all_ot_books, all_nt_books = validate_all_books()
    build_surveys_js()
    build_book_studies_ot_js(all_ot_books)
    build_book_studies_nt_js(all_nt_books)
    build_book_guide_renderer_js(all_ot_books + all_nt_books)
    print("=== BUILD COMPLETED SUCCESSFULLY! ===")

if __name__ == "__main__":
    main()
