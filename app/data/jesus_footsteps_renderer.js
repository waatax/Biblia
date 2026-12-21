/* ============================================================================
 * Biblia — 《耶穌腳蹤》四福音編年專欄渲染與互動引擎 (jesus_footsteps_renderer.js)
 *
 * 七大深度研經分頁：
 *   1. chapters   分章編年敘事（12 章・61 關鍵事件群・紅字聖言・地理人文・舊約連結・四卷比較・度量衡）
 *   2. red_letter 耶穌口裡所說的話（和合本四福音全 1,941 節紅字總庫＋八大精華主題＋全文檢索）
 *   3. harmony    四福音平行合參比較（61 事件四欄矩陣＋21 則經典異同深度對照）
 *   4. measures   貨幣・重量・容量・距離與計時考察（23 筆考據＋互動購買力換算工坊＋視覺圖表）
 *   5. ot_links   福音書連結舊約聖經總表（47 筆預言應驗／直接引述／預表呼應並排對照）
 *   6. world      耶穌時代地理人文、政教圖譜與節期年曆（四區分治 SVG＋政權／教派／節期表）
 *   7. teachings  神蹟（35）・比喻（36）與約翰七大「我是」視覺總覽
 * ============================================================================ */
(function (window) {
  'use strict';

  var state = {
    subTab: 'chapters',     // 'chapters' | 'red_letter' | 'harmony' | 'measures' | 'ot_links' | 'world' | 'teachings'
    chapNum: 1,             // 1..12
    eventCat: 'all',
    rlMode: 'collections',  // 'collections' | 'all_verses'
    rlBook: 40,             // 40 | 41 | 42 | 43 | 0 (all)
    rlChap: 0,              // 0 = all chapters in selected book
    rlOnlyRed: false,
    rlSearch: '',
    rlLimit: 60,
    harmonyFilter: 'all',   // 'all' | 'all4' | 'synoptic3' | 'two' | 'unique'
    harmonySearch: '',
    measureGroup: 'all',    // 'all' | 'currency' | 'weight' | 'capacity' | 'length' | 'time'
    wageInput: 1600,
    wageCurrency: 'NT$',
    otType: 'all',          // 'all' | '預言應驗' | '直接引述' | '預表呼應'
    otChap: 0,
    otSearch: '',
    teachSub: 'miracles',   // 'miracles' | 'parables' | 'iam'
    teachCat: 'all'
  };

  var _gospelTextCache = {}; // bookNo -> array of chapters (from zh_unv)
  var _gospelLoading = false;

  function D() { return window.BIBLIA_JESUS_FOOTSTEPS; }
  function RL() { return window.BIBLIA_JESUS_RED_LETTER; }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* 將和合本經文依照精確 redSpans 渲染為優雅的紅字 HTML */
  function renderRedTextHtml(text, redSpans, onlyRed) {
    if (!text) return '';
    if (!redSpans) return onlyRed ? '' : esc(text);
    if (redSpans === 1) {
      return '<span class="jesus-red-letter">' + esc(text) + '</span>';
    }
    if (Array.isArray(redSpans)) {
      if (onlyRed) {
        return '<span class="jesus-red-letter">' + redSpans.map(function (sp) {
          return esc(text.slice(sp[0], sp[1]));
        }).join(' … ') + '</span>';
      }
      var out = '';
      var cursor = 0;
      for (var i = 0; i < redSpans.length; i++) {
        var s = redSpans[i][0], e = redSpans[i][1];
        if (s > cursor) out += esc(text.slice(cursor, s));
        out += '<span class="jesus-red-letter">' + esc(text.slice(s, e)) + '</span>';
        cursor = e;
      }
      if (cursor < text.length) out += esc(text.slice(cursor));
      return out;
    }
    return esc(text);
  }

  function refBtnHtml(ref, extraClass) {
    if (!ref) return '';
    var jump = String(ref).split(/[;；,，]/)[0].trim();
    return '<button type="button" class="jf-ref-chip ref-scripture-jump' + (extraClass ? ' ' + extraClass : '') + '" data-ref="' + esc(jump) + '">📖 ' + esc(ref) + '</button>';
  }

  function fmtMoney(num, sym) {
    if (num >= 1e8) return sym + ' ' + (num / 1e8).toFixed(1) + ' 億';
    if (num >= 1e4) return sym + ' ' + (num / 1e4).toFixed(num >= 1e6 ? 0 : 1) + ' 萬';
    if (num >= 100) return sym + ' ' + Math.round(num).toLocaleString();
    return sym + ' ' + num.toFixed(num < 10 ? 1 : 0);
  }

  /* ===================== SVG INFOGRAPHICS ===================== */

  /* Infographic 1: 耶穌生平 12 章編年與四大逾越節全景甘特圖 (SVG) */
  function buildLifeTimelineSvg(data) {
    var chs = data.chapters || [];
    var phaseColors = ['#0284c7', '#0369a1', '#0d9488', '#16a34a', '#15803d', '#7c3aed', '#ea580c', '#d97706', '#dc2626', '#b91c1c', '#991b1b', '#059669'];
    var shortTitles = ['道成肉身', '受洗試探', '猶太初期', '加利利早', '神蹟比喻', '北境變像', '猶太比利', '面朝聖城', '榮進潔殿', '最後晚餐', '十架代贖', '榮耀復活'];
    var W = 1000, H = 228;
    var segW = (W - 48) / 12;
    var svg = '<svg class="jf-svg-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="四福音耶穌生平十二章編年全景圖">';
    // 背景橫軸線
    svg += '<rect x="10" y="10" width="' + (W - 20) + '" height="' + (H - 20) + '" rx="14" class="jf-svg-panel"/>';
    svg += '<text x="24" y="34" class="jf-svg-title">四福音編年全景時間軸（約 BC 5/4 — AD 30/33｜點擊任一章節即刻跳轉）</text>';
    // 時代標記軸
    svg += '<line x1="24" y1="74" x2="' + (W - 24) + '" y2="74" class="jf-svg-axis"/>';
    var rulers = [
      { x: 24, w: segW * 1.55, label: '大希律・奧古斯都' },
      { x: 24 + segW * 1.55, w: segW * 10.45, label: '提庇留凱撒（羅馬帝國）・希律安提帕（加利利）・本丟彼拉多（猶太巡撫）' }
    ];
    rulers.forEach(function (r, idx) {
      svg += '<rect x="' + r.x.toFixed(1) + '" y="46" width="' + (r.w - 4).toFixed(1) + '" height="20" rx="5" class="jf-svg-ruler ' + (idx === 0 ? 'r0' : 'r1') + '"/>';
      svg += '<text x="' + (r.x + (r.w - 4) / 2).toFixed(1) + '" y="60" text-anchor="middle" class="jf-svg-ruler-txt">' + esc(r.label) + '</text>';
    });

    // 12 章互動節點與條帶
    chs.forEach(function (c, i) {
      var x = 24 + i * segW;
      var active = c.num === state.chapNum;
      var col = phaseColors[i % phaseColors.length];
      var shortT = shortTitles[i] || c.title.split('、')[0].slice(0, 4);
      svg += '<g class="jf-svg-chap-node' + (active ? ' active' : '') + '" data-jf-chap="' + c.num + '" role="button" tabindex="0">';
      svg += '<rect x="' + (x + 2).toFixed(1) + '" y="86" width="' + (segW - 4).toFixed(1) + '" height="62" rx="8" fill="' + col + '" fill-opacity="' + (active ? '0.95' : '0.18') + '" stroke="' + col + '" stroke-width="' + (active ? '2.5' : '1.2') + '"/>';
      svg += '<text x="' + (x + segW / 2).toFixed(1) + '" y="106" text-anchor="middle" class="jf-svg-ch-num" fill="' + (active ? '#ffffff' : col) + '">第 ' + c.num + ' 章</text>';
      svg += '<text x="' + (x + segW / 2).toFixed(1) + '" y="124" text-anchor="middle" class="jf-svg-ch-lbl" fill="' + (active ? '#ffffff' : 'currentColor') + '">' + esc(shortT) + '</text>';
      svg += '<text x="' + (x + segW / 2).toFixed(1) + '" y="140" text-anchor="middle" class="jf-svg-ch-cnt" fill="' + (active ? '#fff5f5' : 'currentColor') + '">' + c.events.length + ' 事件</text>';
      svg += '</g>';
    });

    // 四大逾越節與關鍵里程碑下標
    var marks = [
      { idx: 0.5, label: '★ 伯利恆降生 (BC 5/4)', c: '#0284c7' },
      { idx: 2.5, label: '● 第一逾越節 (約 2:13)', c: '#0d9488' },
      { idx: 5.5, label: '● 第三逾越節近 (約 6:4)', c: '#7c3aed' },
      { idx: 6.5, label: '◆ 住棚＆修殿節', c: '#ea580c' },
      { idx: 10.1, label: '✝ 最終逾越節十架 (尼散14)', c: '#dc2626' },
      { idx: 11.5, label: '☀ 復活升天', c: '#059669' }
    ];
    marks.forEach(function (m, mi) {
      var mx = 24 + m.idx * segW;
      var my = mi % 2 === 0 ? 176 : 199;
      svg += '<line x1="' + mx.toFixed(1) + '" y1="148" x2="' + mx.toFixed(1) + '" y2="' + (my - 11) + '" stroke="' + m.c + '" stroke-dasharray="3 2" stroke-width="1.2"/>';
      svg += '<circle cx="' + mx.toFixed(1) + '" cy="150" r="3.5" fill="' + m.c + '"/>';
      svg += '<text x="' + Math.max(92, Math.min(W - 80, mx)).toFixed(1) + '" y="' + my + '" text-anchor="middle" class="jf-svg-mark" fill="' + m.c + '">' + esc(m.label) + '</text>';
    });
    svg += '</svg>';
    return svg;
  }

  /* Infographic 2: 四福音紅字聖言比例儀表板 (SVG) */
  function buildRedLetterStatsSvg(data) {
    var byG = (data.meta && data.meta.redLetterByGospel) || {};
    var sum = (data.meta && data.meta.redLetterSummary) || {};
    var rows = [
      { no: '40', label: '馬太福音', color: '#b91c1c', role: '彌賽亞君王・五大講論' },
      { no: '41', label: '馬可福音', color: '#dc2626', role: '受苦僕人・行動神蹟' },
      { no: '42', label: '路加福音', color: '#c2410c', role: '完全人子・恩典比喻' },
      { no: '43', label: '約翰福音', color: '#991b1b', role: '神之獨生子・七大我是' }
    ];
    var W = 820, H = 220;
    var svg = '<svg class="jf-svg-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="四福音和合本主耶穌紅字聖言比例統計圖">';
    svg += '<rect x="6" y="6" width="' + (W - 12) + '" height="' + (H - 12) + '" rx="14" class="jf-svg-panel"/>';
    svg += '<text x="26" y="34" class="jf-svg-title">中文和合本（zh_unv）四福音主耶穌親口聖言統計（總計 ' + (sum.redVerses || 1941) + ' / ' + (sum.totalVerses || 3778) + ' 節 · ' + (sum.verseRatioPct || 51.4) + '%）</text>';

    rows.forEach(function (r, idx) {
      var st = byG[r.no] || {};
      var y = 56 + idx * 38;
      var pct = st.verseRatioPct || 0;
      var barMax = 430;
      var barW = (pct / 100) * barMax;
      svg += '<text x="26" y="' + (y + 16) + '" class="jf-svg-row-lbl">' + esc(r.label) + '</text>';
      svg += '<text x="108" y="' + (y + 16) + '" class="jf-svg-row-sub">' + esc(r.role) + '</text>';
      svg += '<rect x="260" y="' + (y + 2) + '" width="' + barMax + '" height="20" rx="10" class="jf-svg-track"/>';
      svg += '<rect x="260" y="' + (y + 2) + '" width="' + barW.toFixed(1) + '" height="20" rx="10" fill="' + r.color + '" fill-opacity="0.86"/>';
      svg += '<text x="' + (260 + barW + 10).toFixed(1) + '" y="' + (y + 16) + '" class="jf-svg-val">' + st.redVerses + ' / ' + st.totalVerses + ' 節（' + pct + '%｜字數 ' + st.charRatioPct + '%）</text>';
    });
    svg += '</svg>';
    return svg;
  }

  /* Infographic 3: 聖週八日逐日行程與各各他雙計時制對照圖 (SVG) */
  function buildPassionWeekSvg() {
    var days = [
      { d: '尼散 9（週六晚）', t: '伯大尼膏主', sub: '馬利亞一斤香膏', col: '#7c3aed' },
      { d: '尼散 10（週日）', t: '棕枝主日進城', sub: '騎驢・和散那・哀哭', col: '#16a34a' },
      { d: '尼散 11（週一）', t: '咒樹・二度潔殿', sub: '萬國禱告的殿', col: '#d97706' },
      { d: '尼散 12（週二）', t: '辯論・七禍・末世論', sub: '寡婦二小錢・橄欖山', col: '#ea580c' },
      { d: '尼散 13（週三）', t: '靜修・猶大密約', sub: '三十塊錢出賣主', col: '#64748b' },
      { d: '尼散 14（週四晚）', t: '最後晚餐・客西馬尼', sub: '洗腳・新約・約 14-17', col: '#2563eb' },
      { d: '尼散 14（週五）', t: '六審・十架七言・安葬', sub: '巳初釘十架・申初「成了」', col: '#dc2626' },
      { d: '尼散 16（主日）', t: '空墳榮耀復活！', sub: '初熟果子・以馬忤斯', col: '#059669' }
    ];
    var W = 980, H = 272;
    var cw = (W - 44) / 4;
    var svg = '<svg class="jf-svg-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="聖週八日逐日行程與釘十字架猶太羅馬雙計時制對照圖">';
    svg += '<rect x="6" y="6" width="' + (W - 12) + '" height="' + (H - 12) + '" rx="14" class="jf-svg-panel"/>';
    svg += '<text x="24" y="32" class="jf-svg-title">✝️ 受難聖週八日逐日行程 ＆ 受難日雙計時制調和圖（猶太日出制 vs 羅馬子夜制）</text>';

    days.forEach(function (dy, i) {
      var col = i % 4, row = Math.floor(i / 4);
      var x = 22 + col * cw;
      var y = 46 + row * 68;
      svg += '<rect x="' + (x + 3).toFixed(1) + '" y="' + y + '" width="' + (cw - 8).toFixed(1) + '" height="58" rx="9" fill="' + dy.col + '" fill-opacity="0.12" stroke="' + dy.col + '" stroke-width="1.3"/>';
      svg += '<text x="' + (x + 12).toFixed(1) + '" y="' + (y + 18) + '" class="jf-svg-ch-cnt" fill="' + dy.col + '" font-weight="700">' + esc(dy.d) + '</text>';
      svg += '<text x="' + (x + 12).toFixed(1) + '" y="' + (y + 36) + '" class="jf-svg-row-lbl">' + esc(dy.t) + '</text>';
      svg += '<text x="' + (x + 12).toFixed(1) + '" y="' + (y + 51) + '" class="jf-svg-row-sub">' + esc(dy.sub) + '</text>';
    });

    // 下半部：週五受難日精準小時軸（00:00 → 18:00，均勻分布零重疊）
    svg += '<line x1="36" y1="216" x2="' + (W - 36) + '" y2="216" stroke="#dc2626" stroke-width="2.5"/>';
    var hrs = [
      { p: 0.0, t: '00:00 客西馬尼', sub: '血汗禱告被捕' },
      { p: 0.165, t: '02:00 亞那該亞法', sub: '猶太夜間三審' },
      { p: 0.335, t: '06:00 彼拉多(約19:14)', sub: '羅馬制第6時＝清晨' },
      { p: 0.51, t: '09:00 巳初(可15:25)', sub: '釘十架・前3言' },
      { p: 0.675, t: '12:00 午正黑暗', sub: '遍地黑暗三小時' },
      { p: 0.835, t: '15:00 申初「成了」', sub: '幔子裂開・後4言' },
      { p: 1.0, t: '17:30 新墓安葬', sub: '百斤沒藥沉香' }
    ];
    hrs.forEach(function (h, hi) {
      var hx = 36 + h.p * (W - 72);
      var anchor = hi === 0 ? 'start' : (hi === hrs.length - 1 ? 'end' : 'middle');
      var tx = hi === 0 ? 28 : (hi === hrs.length - 1 ? W - 28 : hx);
      svg += '<circle cx="' + hx.toFixed(1) + '" cy="216" r="5" fill="#dc2626"/>';
      svg += '<text x="' + tx.toFixed(1) + '" y="201" text-anchor="' + anchor + '" class="jf-svg-mark" fill="var(--jesus-red)">' + esc(h.t) + '</text>';
      svg += '<text x="' + tx.toFixed(1) + '" y="237" text-anchor="' + anchor + '" class="jf-svg-row-sub">' + esc(h.sub) + '</text>';
    });
    svg += '</svg>';
    return svg;
  }

  /* Infographic 4: 第一世紀貨幣對數購買力與實物度量視覺圖 (SVG) */
  function buildCurrencyScaleSvg() {
    var coins = [
      { name: '1 小錢 Lepton', days: '1/128 日', log: 12, col: '#92400e', ref: '寡婦二小錢' },
      { name: '1 大錢 Quadrans', days: '1/64 日', log: 18, col: '#a16207', ref: '太 5:26 一文錢' },
      { name: '1 分銀子 Assarion', days: '1/16 日', log: 26, col: '#b45309', ref: '兩麻雀賣一分' },
      { name: '1 銀錢 Denarius ★', days: '1 日工資', log: 40, col: '#475569', ref: '葡萄園日薪基準' },
      { name: '1 斯塔特 Stater', days: '4 日工資', log: 50, col: '#334155', ref: '魚口納兩人殿稅' },
      { name: '30 塊錢 (30 舍客勒)', days: '120 日(4月)', log: 64, col: '#64748b', ref: '猶大賣主／奴隸價' },
      { name: '30 兩銀子 (300 銀錢)', days: '300 日(1年)', log: 72, col: '#0284c7', ref: '馬利亞真哪達香膏' },
      { name: '1 他連得 Talent', days: '6,000 日(18年)', log: 86, col: '#d97706', ref: '太 25 一千銀子' },
      { name: '1 萬他連得 (一千萬)', days: '6,000 萬日(20萬年)', log: 100, col: '#dc2626', ref: '太 18:24 罪債＝60萬倍' }
    ];
    var W = 940, H = 310;
    var barX = 198, barMax = 350, valX = 562;
    var svg = '<svg class="jf-svg-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="第一世紀四福音貨幣價值對數購買力階梯圖">';
    svg += '<rect x="6" y="6" width="' + (W - 12) + '" height="' + (H - 12) + '" rx="14" class="jf-svg-panel"/>';
    svg += '<text x="24" y="32" class="jf-svg-title">⚖️ 四福音貨幣價值購買力對數階梯圖（以「一日農工工資 ＝ 1 得拿利烏斯」為基準）</text>';
    coins.forEach(function (c, i) {
      var y = 48 + i * 28;
      var bw = (c.log / 100) * barMax;
      svg += '<text x="24" y="' + (y + 15) + '" class="jf-svg-row-lbl">' + esc(c.name) + '</text>';
      svg += '<rect x="' + barX + '" y="' + (y + 2) + '" width="' + barMax + '" height="18" rx="9" class="jf-svg-track"/>';
      svg += '<rect x="' + barX + '" y="' + (y + 2) + '" width="' + bw.toFixed(1) + '" height="18" rx="9" fill="' + c.col + '" fill-opacity="0.85"/>';
      svg += '<text x="' + valX + '" y="' + (y + 15) + '" class="jf-svg-val">' + esc(c.days) + ' · ' + esc(c.ref) + '</text>';
    });
    svg += '</svg>';
    return svg;
  }

  /* Infographic 5: 四福音平行事件覆蓋統計與四活物視角圖 (SVG) */
  function buildHarmonyStatsSvg(data) {
    var gc = (data.meta && data.meta.gospelEventCounts) || {};
    var tot = (data.meta && data.meta.eventCount) || 61;
    var W = 880, H = 198;
    var cards = [
      { k: 'all4', label: '四福音共同記載', n: gc.all4 || 0, col: '#dc2626', sub1: '受洗・五餅二魚・進城', sub2: '最後晚餐・十架・空墳' },
      { k: 'synoptic3', label: '對觀三卷（太可路）', n: gc.synoptic3 || 0, col: '#2563eb', sub1: '曠野試探・彼得認信', sub2: '登山變像・聖殿大辯論' },
      { k: 'two', label: '兩卷福音記載', n: gc.two || 0, col: '#d97706', sub1: '登山平原寶訓・百夫長', sub2: '泰爾西頓・門徒差遣' },
      { k: 'unique', label: '單卷獨有珍貴記載', n: gc.unique || 0, col: '#059669', sub1: '迦拿婚宴・敘加活水', sub2: '浪子回頭・拉撒路復活' }
    ];
    var cw = (W - 44) / 4;
    var svg = '<svg class="jf-svg-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="四福音六十一大事件共載與獨載分佈統計圖">';
    svg += '<rect x="6" y="6" width="' + (W - 12) + '" height="' + (H - 12) + '" rx="14" class="jf-svg-panel"/>';
    svg += '<text x="24" y="32" class="jf-svg-title">⚖️ 四福音 61 大編年事件群共載分佈（點擊下方矩陣可逐列篩選對照）</text>';
    cards.forEach(function (c, i) {
      var x = 22 + i * cw;
      var pct = tot ? Math.round((c.n / tot) * 100) : 0;
      svg += '<rect x="' + (x + 4).toFixed(1) + '" y="46" width="' + (cw - 8).toFixed(1) + '" height="132" rx="11" fill="' + c.col + '" fill-opacity="0.1" stroke="' + c.col + '" stroke-width="1.4"/>';
      svg += '<text x="' + (x + 16).toFixed(1) + '" y="70" class="jf-svg-row-lbl" fill="' + c.col + '">' + esc(c.label) + '</text>';
      svg += '<text x="' + (x + 16).toFixed(1) + '" y="106" font-size="28" font-weight="800" fill="' + c.col + '">' + c.n + '<tspan font-size="13" font-weight="600"> 群 (' + pct + '%)</tspan></text>';
      svg += '<rect x="' + (x + 16).toFixed(1) + '" y="118" width="' + (cw - 36).toFixed(1) + '" height="7" rx="3.5" class="jf-svg-track"/>';
      svg += '<rect x="' + (x + 16).toFixed(1) + '" y="118" width="' + ((cw - 36) * pct / 100).toFixed(1) + '" height="7" rx="3.5" fill="' + c.col + '"/>';
      svg += '<text x="' + (x + 16).toFixed(1) + '" y="145" class="jf-svg-row-sub">' + esc(c.sub1) + '</text>';
      svg += '<text x="' + (x + 16).toFixed(1) + '" y="162" class="jf-svg-row-sub">' + esc(c.sub2) + '</text>';
    });
    svg += '</svg>';
    return svg;
  }

  /* Infographic 6: 第一世紀巴勒斯坦四區分治與高程剖面圖 (SVG) */
  function buildPalestineWorldSvg() {
    var W = 880, H = 250;
    var pts = [
      { name: '黑門山', elev: 2814, x: 70, y: 54, col: '#6366f1', note: '變像高山 +2,814m' },
      { name: '拿撒勒', elev: 320, x: 210, y: 146, col: '#0284c7', note: '成長故鄉 +320m' },
      { name: '加利利海', elev: -212, x: 350, y: 184, col: '#0d9488', note: '迦百農 -212m' },
      { name: '撒馬利亞敘加', elev: 590, x: 495, y: 126, col: '#16a34a', note: '雅各井 +590m' },
      { name: '耶路撒冷橄欖山', elev: 818, x: 645, y: 108, col: '#dc2626', note: '聖殿與十架 +760~818m' },
      { name: '耶利哥／死海谷', elev: -385, x: 805, y: 196, col: '#d97706', note: '受洗渡口 -250~-385m' }
    ];
    var pathD = 'M 40 212 L ' + pts.map(function (p) { return p.x + ' ' + p.y; }).join(' L ') + ' L 845 212 Z';
    var lineD = 'M ' + pts.map(function (p) { return p.x + ' ' + p.y; }).join(' L ');
    var svg = '<svg class="jf-svg-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="耶穌時代巴勒斯坦南北高程剖面與四大政區分治圖">';
    svg += '<rect x="6" y="6" width="' + (W - 12) + '" height="' + (H - 12) + '" rx="14" class="jf-svg-panel"/>';
    svg += '<text x="24" y="30" class="jf-svg-title">⛰️ 主耶穌足跡南北實測高程剖面（從黑門雪峰 +2,814m 至加利利海 -212m 與死海裂谷 -385m）</text>';
    // 海平面基準線 (0m ≈ y=166)
    svg += '<line x1="36" y1="166" x2="' + (W - 36) + '" y2="166" stroke="#0284c7" stroke-dasharray="5 4" stroke-width="1.2" opacity="0.65"/>';
    svg += '<text x="40" y="161" class="jf-svg-row-sub" fill="#0284c7">海平面 0m</text>';
    svg += '<path d="' + pathD + '" fill="var(--accent)" fill-opacity="0.12"/>';
    svg += '<path d="' + lineD + '" fill="none" stroke="var(--accent)" stroke-width="2.6"/>';
    pts.forEach(function (p) {
      svg += '<circle cx="' + p.x + '" cy="' + p.y + '" r="6" fill="' + p.col + '" stroke="#fff" stroke-width="1.5"/>';
      svg += '<text x="' + p.x + '" y="' + (p.y - 12) + '" text-anchor="middle" class="jf-svg-row-lbl" fill="' + p.col + '">' + esc(p.name) + '</text>';
      svg += '<text x="' + p.x + '" y="' + Math.min(234, p.y + 22) + '" text-anchor="middle" class="jf-svg-row-sub">' + esc(p.note) + '</text>';
    });
    svg += '</svg>';
    return svg;
  }

  /* ===================== 1. 分章編年敘事 ===================== */
  function renderChaptersTab(data) {
    var chs = data.chapters || [];
    var ch = chs[state.chapNum - 1] || chs[0];
    if (!ch) return '';

    var navGrid = '<div class="jf-chap-selector" role="tablist" aria-label="選擇耶穌腳蹤十二章">' +
      chs.map(function (c) {
        var on = c.num === ch.num;
        var cleanDate = String(c.dateSpan || '').replace(/（[^）]*）/g, '').trim();
        return '<button type="button" class="jf-chap-pill' + (on ? ' active' : '') + '" data-jf-chap="' + c.num + '" aria-pressed="' + on + '">' +
          '<span class="jf-cp-num">第 ' + c.num + ' 章</span>' +
          '<strong class="jf-cp-title">' + esc(c.title.split('、')[0]) + '</strong>' +
          '<small class="jf-cp-date">' + esc(cleanDate) + '</small>' +
        '</button>';
      }).join('') +
    '</div>';

    var cov = ch.gospelCoverage || {};
    var covHtml = ['matt', 'mark', 'luke', 'john'].map(function (k, idx) {
      var names = ['馬太', '馬可', '路加', '約翰'];
      var val = cov[k] || '—';
      var has = val && val !== '—';
      return '<div class="jf-cov-cell' + (has ? ' has' : ' none') + '">' +
        '<span class="jf-cov-book">' + names[idx] + '</span>' +
        '<strong>' + esc(val) + '</strong>' +
      '</div>';
    }).join('');

    var redCardsHtml = (ch.keyRedSayings || []).map(function (rq) {
      return '<div class="jf-red-card">' +
        '<div class="jf-red-card-top">' +
          '<span class="jf-red-tag">🔴 主耶穌紅字聖言</span>' +
          refBtnHtml(rq.ref) +
        '</div>' +
        '<blockquote class="jf-red-quote">' + renderRedTextHtml(rq.text, rq.redSpans, false) + '</blockquote>' +
        '<p class="jf-red-note">' + esc(rq.note) + '</p>' +
      '</div>';
    }).join('');

    var gc = ch.geoCultureContext || {};
    var geoHtml = '<section class="jf-geo-culture-box">' +
      '<div class="jf-gc-head">' +
        '<h4>🗺️ 本章地理現場與第一世紀人文考察</h4>' +
        '<div class="jf-gc-actions">' +
          '<button type="button" class="kb-pill-btn jf-open-geo-btn" data-jf-geoleg="' + ch.geoLegIdx + '">🗺️ 在 3D 地理圖集追蹤本章動線 ➔</button>' +
          '<a href="#ref/era_economy/era6" class="kb-pill-btn">🏛️ 四福音時代政經產業</a>' +
        '</div>' +
      '</div>' +
      '<div class="jf-gc-regions">' + (ch.primaryRegions || []).map(function (r) {
        return '<span class="jf-region-tag">📍 ' + esc(r) + '</span>';
      }).join('') + '</div>' +
      '<div class="jf-gc-grid">' +
        '<div class="jf-gc-card"><strong>⛰️ 地形、距離與氣候現場</strong><p>' + esc(gc.topography) + '</p></div>' +
        '<div class="jf-gc-card"><strong>🏛️ 政經局勢與宗教生態</strong><p>' + esc(gc.politicsAndSociety) + '</p></div>' +
        '<div class="jf-gc-card"><strong>🏺 第一世紀民俗與考古印證</strong><p>' + esc(gc.dailyLifeAndCustoms) + '</p></div>' +
      '</div>' +
    '</section>';

    var cats = ['all'];
    (ch.events || []).forEach(function (ev) {
      if (cats.indexOf(ev.category) === -1) cats.push(ev.category);
    });
    var catBar = cats.length > 2 ? ('<div class="jf-cat-filter">' + cats.map(function (cat) {
      var on = state.eventCat === cat;
      return '<button type="button" class="kb-pill-btn' + (on ? ' active' : '') + '" data-jf-evcat="' + esc(cat) + '">' + (cat === 'all' ? '全部事件 (' + ch.events.length + ')' : esc(cat)) + '</button>';
    }).join('') + '</div>') : '';

    var filteredEvents = (ch.events || []).filter(function (ev) {
      return state.eventCat === 'all' || ev.category === state.eventCat;
    });
    if (!filteredEvents.length) {
      state.eventCat = 'all';
      filteredEvents = ch.events || [];
    }

    var eventsHtml = filteredEvents.map(function (ev) {
      var g = ev.gospels || {};
      var gBadges = [
        { k: 'matt', ab: '太' },
        { k: 'mark', ab: '可' },
        { k: 'luke', ab: '路' },
        { k: 'john', ab: '約' }
      ].map(function (item) {
        var r = g[item.k];
        if (!r) return '<span class="jf-gbadge none">' + item.ab + '：—</span>';
        var firstJump = r.split(/[;；,，]/)[0].trim();
        return '<button type="button" class="jf-gbadge has ref-scripture-jump" data-ref="' + esc(firstJump) + '" title="跳轉至經文閱讀">' + esc(r) + '</button>';
      }).join('');

      var redBlock = (ev.redQuotes && ev.redQuotes.length) ? (
        '<div class="jf-ev-red-block">' +
          '<div class="jf-ev-sec-label">🔴 耶穌口裡所說的話（和合本紅字實錄）</div>' +
          ev.redQuotes.map(function (rq) {
            return '<div class="jf-ev-red-line">' +
              '<span class="jf-ev-red-txt">' + renderRedTextHtml(rq.text, rq.redSpans, false) + '</span> ' +
              refBtnHtml(rq.ref, 'jf-ref-inline') +
            '</div>';
          }).join('') +
        '</div>'
      ) : '';

      var otBlock = (ev.otLinks && ev.otLinks.length) ? (
        '<div class="jf-ev-ot-block">' +
          '<div class="jf-ev-sec-label">📜 福音書連結舊約聖經與出處</div>' +
          ev.otLinks.map(function (ol) {
            return '<div class="jf-ev-ot-row">' +
              '<div class="jf-ot-row-head">' +
                '<span class="jf-ot-type">' + esc(ol.type) + '</span>' +
                refBtnHtml(ol.otRef) +
              '</div>' +
              '<div class="jf-ot-quote">「' + esc(ol.otQuote) + '」</div>' +
              '<div class="jf-ot-note">' + esc(ol.note) + '</div>' +
            '</div>';
          }).join('') +
        '</div>'
      ) : '';

      var parBlock = ev.parallelComparison ? (
        '<div class="jf-ev-par-block">' +
          '<div class="jf-ev-sec-label">⚖️ 四福音平行記載異同比較</div>' +
          '<p>' + esc(ev.parallelComparison) + '</p>' +
        '</div>'
      ) : '';

      var measBlock = ev.measureNote ? (
        '<div class="jf-ev-meas-block">' +
          '<div class="jf-ev-sec-label">⚖️ 經文貨幣、重量與度量衡考察</div>' +
          '<p>' + esc(ev.measureNote) + '</p>' +
        '</div>'
      ) : '';

      return '<article class="jf-event-card" id="' + esc(ev.id) + '">' +
        '<header class="jf-ev-head">' +
          '<div class="jf-ev-title-row">' +
            '<span class="jf-ev-seq">#' + ev.seq + '</span>' +
            '<span class="jf-ev-cat">' + esc(ev.category) + '</span>' +
            '<h4 class="jf-ev-title">' + esc(ev.title) + '</h4>' +
          '</div>' +
          '<div class="jf-ev-meta">' +
            '<span>⏳ ' + esc(ev.dateTag) + '</span>' +
            '<span>📍 ' + esc(ev.location) + '</span>' +
          '</div>' +
          '<div class="jf-ev-gospels">' + gBadges + '</div>' +
        '</header>' +
        '<p class="jf-ev-narrative">' + esc(ev.narrative) + '</p>' +
        redBlock + otBlock + parBlock + measBlock +
      '</article>';
    }).join('');

    var passionExtra = (ch.num >= 9 && ch.num <= 11) ? (
      '<div class="jf-infographic-wrap">' + buildPassionWeekSvg() + '</div>'
    ) : '';

    var pagerHtml = '<div class="jf-chap-pager">' +
      '<button type="button" class="btn jf-pager-btn" data-jf-chap="' + (ch.num - 1) + '"' + (ch.num <= 1 ? ' disabled' : '') + '>◀ 上一章' + (ch.num > 1 ? '：第 ' + (ch.num - 1) + ' 章' : '') + '</button>' +
      '<span class="jf-pager-pos">第 ' + ch.num + ' / 12 章</span>' +
      '<button type="button" class="btn btn-primary jf-pager-btn" data-jf-chap="' + (ch.num + 1) + '"' + (ch.num >= 12 ? ' disabled' : '') + '>下一章' + (ch.num < 12 ? '：第 ' + (ch.num + 1) + ' 章' : '') + ' ▶</button>' +
    '</div>';

    return '<div class="jf-infographic-wrap">' + buildLifeTimelineSvg(data) + '</div>' +
      navGrid +
      '<section class="jf-chapter-showcase">' +
        '<header class="jf-chap-header">' +
          '<div class="jf-chap-badges">' +
            '<span class="jf-phase-badge">' + esc(ch.phase) + '</span>' +
            '<span class="jf-date-badge">⏳ ' + esc(ch.dateSpan) + '</span>' +
          '</div>' +
          '<h3 class="jf-chap-title">第 ' + ch.num + ' 章｜' + esc(ch.title) + '</h3>' +
          '<p class="jf-chap-subtitle">' + esc(ch.subtitle) + '</p>' +
          '<div class="jf-chap-passover">🗓️ 編年錨點：' + esc(ch.passoverNote) + '</div>' +
          '<div class="jf-cov-grid">' + covHtml + '</div>' +
          '<div class="jf-chap-summary"><p>' + esc(ch.summary) + '</p>' +
            '<div class="jf-theme-strip"><strong>✝️ 本章神學主軸：</strong>' + esc(ch.theologicalTheme) + '</div>' +
          '</div>' +
        '</header>' +
        passionExtra +
        (redCardsHtml ? '<section class="jf-red-section"><h4>🔴 本章核心紅字聖言精選（中文和合本）</h4><div class="jf-red-grid">' + redCardsHtml + '</div></section>' : '') +
        geoHtml +
        '<section class="jf-events-section">' +
          '<div class="jf-events-head"><h4>📜 本章編年事蹟與教導逐段詳解</h4>' + catBar + '</div>' +
          '<div class="jf-events-list">' + eventsHtml + '</div>' +
        '</section>' +
        pagerHtml +
      '</section>';
  }

  /* ===================== 2. 主耶穌紅字聖言大全 ===================== */
  function loadAllGospelsZh(cb) {
    if (_gospelTextCache[40] && _gospelTextCache[41] && _gospelTextCache[42] && _gospelTextCache[43]) {
      cb();
      return;
    }
    if (_gospelLoading) return;
    _gospelLoading = true;
    var nos = [40, 41, 42, 43];
    var done = 0;
    function finishOne(no, dataObj) {
      if (dataObj && dataObj.ch) {
        _gospelTextCache[no] = dataObj.ch.map(function (c) {
          return c.v.map(function (v) { return (v.t && v.t.zh_unv) || ''; });
        });
      }
      if (++done >= nos.length) {
        _gospelLoading = false;
        cb();
      }
    }
    if (window.BIBLIA && typeof window.BIBLIA.loadBook === 'function') {
      nos.forEach(function (no) {
        window.BIBLIA.loadBook(no, function (d) { finishOne(no, d); }, ['t:zh_unv'], true);
      });
    } else {
      // Fallback: 直接動態載入（保留容錯）
      _gospelLoading = false;
      cb();
    }
  }

  function renderRedLetterTab(data) {
    var rl = RL();
    var modeBar = '<div class="jf-sub-switch" role="tablist">' +
      '<button type="button" class="kb-pill-btn' + (state.rlMode === 'collections' ? ' active' : '') + '" data-jf-rlmode="collections">✨ 八大主題紅字精粹</button>' +
      '<button type="button" class="kb-pill-btn' + (state.rlMode === 'all_verses' ? ' active' : '') + '" data-jf-rlmode="all_verses">🔴 四福音全 1,941 節紅字總庫與檢索</button>' +
    '</div>';

    var body = '';
    if (state.rlMode === 'collections') {
      body = '<div class="jf-rl-col-list">' + (data.redLetterCollections || []).map(function (col) {
        return '<section class="jf-rl-col-card">' +
          '<header class="jf-rl-col-head"><h4>' + esc(col.icon) + ' ' + esc(col.title) + '</h4><p>' + esc(col.subtitle) + '</p></header>' +
          '<div class="jf-rl-verse-grid">' + col.verses.map(function (v) {
            return '<div class="jf-rl-vitem">' +
              '<div class="jf-rl-vtext">' + renderRedTextHtml(v.text, v.redSpans, false) + '</div>' +
              '<div class="jf-rl-vfoot">' + refBtnHtml(v.ref) + '</div>' +
            '</div>';
          }).join('') + '</div>' +
        '</section>';
      }).join('') + '</div>';
    } else {
      var ready = _gospelTextCache[40] && _gospelTextCache[41] && _gospelTextCache[42] && _gospelTextCache[43];
      if (!ready || !rl) {
        body = '<div class="jf-loading-card"><p>📖 正在載入內建和合本四福音全本經文（馬太・馬可・路加・約翰 1,941 節紅字聖言）…</p></div>';
      } else {
        var bookNames = { 40: '馬太福音', 41: '馬可福音', 42: '路加福音', 43: '約翰福音' };
        var bookBtns = [
          { no: 0, lbl: '四福音全部 (1,941)' },
          { no: 40, lbl: '馬太福音 (645)' },
          { no: 41, lbl: '馬可福音 (291)' },
          { no: 42, lbl: '路加福音 (586)' },
          { no: 43, lbl: '約翰福音 (419)' }
        ].map(function (b) {
          return '<button type="button" class="kb-pill-btn' + (state.rlBook === b.no ? ' active' : '') + '" data-jf-rlbook="' + b.no + '">' + b.lbl + '</button>';
        }).join('');

        var chapSel = '';
        if (state.rlBook && _gospelTextCache[state.rlBook]) {
          var nch = _gospelTextCache[state.rlBook].length;
          chapSel = '<label class="jf-rl-chap-ctl">章節：<select id="jfRlChapSel"><option value="0">全卷所有章</option>';
          for (var c = 1; c <= nch; c++) {
            chapSel += '<option value="' + c + '"' + (state.rlChap === c ? ' selected' : '') + '>第 ' + c + ' 章</option>';
          }
          chapSel += '</select></label>';
        }

        var q = (state.rlSearch || '').trim().toLowerCase();
        var targets = state.rlBook ? [state.rlBook] : [40, 41, 42, 43];
        var matched = [];
        targets.forEach(function (bno) {
          var chaps = _gospelTextCache[bno] || [];
          var spMap = (rl.spans && rl.spans[String(bno)]) || {};
          for (var ci = 0; ci < chaps.length; ci++) {
            var chNo = ci + 1;
            if (state.rlBook && state.rlChap && chNo !== state.rlChap) continue;
            var vs = chaps[ci] || [];
            for (var vi = 0; vi < vs.length; vi++) {
              var key = chNo + ':' + (vi + 1);
              var sp = spMap[key];
              if (!sp) continue;
              var txt = vs[vi] || '';
              if (q && txt.toLowerCase().indexOf(q) === -1) continue;
              matched.push({ bno: bno, bookZh: bookNames[bno], chap: chNo, sec: vi + 1, text: txt, sp: sp });
            }
          }
        });

        var shown = matched.slice(0, state.rlLimit);
        var rowsHtml = shown.map(function (it) {
          var ref = it.bookZh + ' ' + it.chap + ':' + it.sec;
          return '<div class="jf-rl-full-row">' +
            '<div class="jf-rl-full-ref">' + refBtnHtml(ref) + '</div>' +
            '<div class="jf-rl-full-text">' + renderRedTextHtml(it.text, it.sp, state.rlOnlyRed) + '</div>' +
          '</div>';
        }).join('');

        var moreBtn = matched.length > shown.length
          ? '<div class="jf-more-wrap"><button type="button" class="btn btn-primary" data-jf-rlmore="1">顯示更多紅字聖言（已顯示 ' + shown.length + ' / 共 ' + matched.length + ' 節）</button></div>'
          : '';

        body = '<div class="jf-rl-toolbar">' +
          '<div class="jf-rl-book-bar">' + bookBtns + '</div>' +
          '<div class="jf-rl-search-row">' +
            chapSel +
            '<input type="search" id="jfRlSearch" class="kb-search-input" value="' + esc(state.rlSearch) + '" placeholder="🔍 搜尋主耶穌紅字聖言（如：天國、不要怕、活水、我實在告訴你們、父啊…）">' +
            '<label class="jf-rl-only-chk"><input type="checkbox" id="jfRlOnlyChk"' + (state.rlOnlyRed ? ' checked' : '') + '> 僅顯示紅字引語</label>' +
          '</div>' +
          '<div class="jf-rl-count-bar">符合條件：<strong>' + matched.length + '</strong> 節主耶穌親口聖言（內建中文和合本逐節審計）</div>' +
        '</div>' +
        '<div class="jf-rl-full-list">' + (rowsHtml || '<p class="placeholder">查無符合「' + esc(state.rlSearch) + '」的主耶穌紅字聖言。</p>') + '</div>' + moreBtn;
      }
    }

    return '<div class="jf-infographic-wrap">' + buildRedLetterStatsSvg(data) + '</div>' +
      '<div class="jf-tip-banner">💡 <strong>和合本紅字聖經亦已同步內建於主閱讀器！</strong>閱讀馬太、馬可、路加、約翰福音時，主耶穌親口所說的話將自動以優雅紅字呈現（可於右上角 <code>Aa 外觀排版</code> 隨時開關）。</div>' +
      modeBar + body;
  }

  /* ===================== 3. 四福音平行事件合參比較 ===================== */
  function renderHarmonyTab(data) {
    var allEvents = [];
    (data.chapters || []).forEach(function (ch) {
      (ch.events || []).forEach(function (ev) {
        var g = ev.gospels || {};
        var cnt = ['matt', 'mark', 'luke', 'john'].filter(function (k) { return !!g[k]; }).length;
        var bucket = cnt === 4 ? 'all4' : (cnt === 3 && !g.john ? 'synoptic3' : (cnt === 1 ? 'unique' : 'two'));
        allEvents.push({ chNum: ch.num, chTitle: ch.title, bucket: bucket, ev: ev });
      });
    });

    var q = (state.harmonySearch || '').trim().toLowerCase();
    var filtered = allEvents.filter(function (row) {
      if (state.harmonyFilter !== 'all' && row.bucket !== state.harmonyFilter) return false;
      if (q) {
        var hay = (row.ev.title + ' ' + row.ev.location + ' ' + row.ev.narrative + ' ' + (row.ev.parallelComparison || '')).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    var fBtns = [
      ['all', '全部 (' + allEvents.length + ')'],
      ['all4', '四福音共載'],
      ['synoptic3', '對觀三卷 (太可路)'],
      ['two', '兩卷合參'],
      ['unique', '單卷獨載']
    ].map(function (it) {
      return '<button type="button" class="kb-pill-btn' + (state.harmonyFilter === it[0] ? ' active' : '') + '" data-jf-hfilter="' + it[0] + '">' + it[1] + '</button>';
    }).join('');

    var matrixRows = filtered.map(function (r) {
      var ev = r.ev, g = ev.gospels || {};
      function cell(ref) {
        if (!ref) return '<td class="jf-hm-none">—</td>';
        var first = ref.split(/[;；,，]/)[0].trim();
        return '<td class="jf-hm-has"><button type="button" class="jf-hm-link ref-scripture-jump" data-ref="' + esc(first) + '">' + esc(ref) + '</button></td>';
      }
      return '<tr>' +
        '<td class="jf-hm-seq"><span>第' + r.chNum + '章</span> #' + ev.seq + '</td>' +
        '<td class="jf-hm-title"><button type="button" class="jf-hm-jump-ev" data-jf-chap="' + r.chNum + '">' + esc(ev.title) + '</button><small>' + esc(ev.dateTag) + ' · ' + esc(ev.location) + '</small></td>' +
        cell(g.matt) + cell(g.mark) + cell(g.luke) + cell(g.john) +
      '</tr>';
    }).join('');

    var deepCards = (data.parallelComparisons || []).map(function (pc, idx) {
      return '<article class="jf-pc-card">' +
        '<header class="jf-pc-head">' +
          '<span class="jf-pc-idx">比較 #' + (idx + 1) + '</span>' +
          '<h4>' + esc(pc.title) + '</h4>' +
          '<button type="button" class="kb-pill-btn" data-jf-chap="' + pc.chap + '">📖 第 ' + pc.chap + ' 章</button>' +
        '</header>' +
        '<div class="jf-pc-grid">' +
          '<div class="jf-pc-col"><strong>🦁 馬太福音</strong><p>' + esc(pc.matt) + '</p></div>' +
          '<div class="jf-pc-col"><strong>🐂 馬可福音</strong><p>' + esc(pc.mark) + '</p></div>' +
          '<div class="jf-pc-col"><strong>👤 路加福音</strong><p>' + esc(pc.luke) + '</p></div>' +
          '<div class="jf-pc-col"><strong>🦅 約翰福音</strong><p>' + esc(pc.john) + '</p></div>' +
        '</div>' +
        '<div class="jf-pc-res"><strong>✨ 異同闡明與正統合參解析：</strong>' + esc(pc.resolution) + '</div>' +
      '</article>';
    }).join('');

    return '<div class="jf-infographic-wrap">' + buildHarmonyStatsSvg(data) + '</div>' +
      '<section class="jf-harmony-matrix-sec">' +
        '<div class="jf-sec-head-row"><h4>📊 四福音 61 大編年事件四欄合參總表</h4><div class="jf-filter-bar">' + fBtns + '</div></div>' +
        '<input type="search" id="jfHarmonySearch" class="kb-search-input" value="' + esc(state.harmonySearch) + '" placeholder="🔍 篩選事件名稱、地點或關鍵字（如：五餅二魚、逾越節、瞎子、香膏…）">' +
        '<div class="jf-table-scroll"><table class="jf-table jf-harmony-table"><thead><tr><th>章／序</th><th>編年事件與地點</th><th>🦁 馬太福音</th><th>🐂 馬可福音</th><th>👤 路加福音</th><th>🦅 約翰福音</th></tr></thead><tbody>' +
          (matrixRows || '<tr><td colspan="6" style="text-align:center;padding:24px;">查無符合條件之事件。</td></tr>') +
        '</tbody></table></div>' +
      '</section>' +
      '<section class="jf-pc-section">' +
        '<h4>⚖️ 二十一則四福音平行記載經典異同深度比較</h4>' +
        '<p class="jf-sec-lead">針對讀者研讀四福音最常提出的時間次序、人數、地名、計時制與神學側重差異，並列四卷原文實錄並給出歷史、地理、原文與考古完整調和。</p>' +
        '<div class="jf-pc-list">' + deepCards + '</div>' +
      '</section>';
  }

  /* ===================== 4. 貨幣・重量・容量・距離與計時考察 ===================== */
  function renderMeasuresTab(data) {
    var list = data.measuresAndCurrencies || [];
    var groups = [
      ['all', '全部 (' + list.length + ')'],
      ['currency', '🪙 貨幣單位 (10)'],
      ['weight', '⚖️ 重量單位 (2)'],
      ['capacity', '🏺 液固容量 (5)'],
      ['length', '📏 長度距離 (4)'],
      ['time', '⏱️ 計時制度 (2)']
    ];
    var filtered = list.filter(function (m) {
      return state.measureGroup === 'all' || m.group === state.measureGroup;
    });

    // 互動式第一世紀貨幣購買力換算工坊
    var wage = Math.max(1, Number(state.wageInput) || 1600);
    var sym = state.wageCurrency || 'NT$';
    var calcRows = (data.calculatorScenarios || []).map(function (sc) {
      var val = sc.days * wage;
      return '<tr>' +
        '<td><strong>' + esc(sc.label) + '</strong><small class="jf-calc-sub">' + esc(sc.desc) + '</small></td>' +
        '<td><code>' + esc(sc.unit) + '</code></td>' +
        '<td>' + (sc.days < 1 ? '1/' + Math.round(1 / sc.days) + ' 日薪' : sc.days.toLocaleString() + ' 日薪') + '</td>' +
        '<td class="jf-calc-money"><strong>' + esc(fmtMoney(val, sym)) + '</strong></td>' +
        '<td>' + refBtnHtml(sc.ref) + '</td>' +
      '</tr>';
    }).join('');

    var calcBox = '<section class="jf-calc-box">' +
      '<div class="jf-calc-head">' +
        '<div><h4>🧮 第一世紀四福音貨幣購買力即時換算工坊</h4><p>設定您熟悉的「當代基層勞工一日工資」（相當第一世紀 1 羅馬銀錢 Denarius），即刻體會經文中每一筆金額的真實震撼！</p></div>' +
        '<div class="jf-calc-inputs">' +
          '<label>幣別：<select id="jfWageCurr">' +
            ['NT$', 'HK$', 'US$', 'CN¥'].map(function (c) { return '<option value="' + c + '"' + (sym === c ? ' selected' : '') + '>' + c + '</option>'; }).join('') +
          '</select></label>' +
          '<label>一日工資：<input type="number" id="jfWageInput" min="10" max="100000" step="50" value="' + wage + '"></label>' +
          '<div class="jf-calc-presets">' +
            '<button type="button" class="kb-pill-btn" data-jf-wage="1600" data-jf-curr="NT$">台灣基本日薪 NT$1,600</button>' +
            '<button type="button" class="kb-pill-btn" data-jf-wage="2500" data-jf-curr="NT$">台灣常見日薪 NT$2,500</button>' +
            '<button type="button" class="kb-pill-btn" data-jf-wage="120" data-jf-curr="US$">美國日薪 US$120</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="jf-table-scroll"><table class="jf-table jf-calc-table"><thead><tr><th>四福音經文金額與意涵</th><th>希臘／羅馬原單位</th><th>第一世紀工資折算</th><th>當代等值估算</th><th>出處</th></tr></thead><tbody>' + calcRows + '</tbody></table></div>' +
    '</section>';

    var cardsHtml = filtered.map(function (m) {
      var samplesHtml = (m.refSamples || []).slice(0, 3).map(function (rs) {
        return '<div class="jf-meas-sample">' +
          refBtnHtml(rs.ref) +
          '<span>' + renderRedTextHtml(rs.text, rs.redSpans, false) + '</span>' +
        '</div>';
      }).join('');
      return '<article class="jf-meas-card">' +
        '<header class="jf-meas-head">' +
          '<span class="jf-meas-grp">' + esc(m.groupLabel) + '</span>' +
          '<h4>' + esc(m.nameZh) + '</h4>' +
          '<span class="jf-meas-greek">' + esc(m.greek) + '</span>' +
          '<button type="button" class="jf-strong-pill" data-jf-strong="' + esc(m.strong) + '" title="點擊開啟 Strong 原文字典">' + esc(m.strong) + '</button>' +
        '</header>' +
        '<div class="jf-meas-specs">' +
          '<div><span>材質／定義：</span><strong>' + esc(m.metalOrType) + '</strong></div>' +
          '<div><span>換算／公制：</span><strong>' + esc(m.metricValue) + '</strong></div>' +
          '<div><span>工資／實物對比：</span><strong>' + esc(m.wageEquiv) + '</strong></div>' +
          '<div><span>當代直觀參照：</span><strong>' + esc(m.modernApproxNote) + '</strong></div>' +
        '</div>' +
        '<p class="jf-meas-note">💡 <strong>解經考察：</strong>' + esc(m.exegeticalNote) + '</p>' +
        '<div class="jf-meas-samples">' + samplesHtml + '</div>' +
      '</article>';
    }).join('');

    return '<div class="jf-infographic-wrap">' + buildCurrencyScaleSvg() + '</div>' +
      '<div class="jf-tip-banner">🔍 <strong>和合本翻譯關鍵解密：</strong>和合本譯者按清末民初「十錢為一兩」慣例，將新約羅馬銀錢 <em>Denarius</em> 逢十譯作「兩」（故 50=五兩、100=十兩、200=二十兩、300=三十兩、500=五十兩），並將希臘長度 <em>Stadion</em>（185m）換算成中國「華里」（約 2.5 stadia ＝ 1 華里），將巨大計帳單位 <em>Talent</em>（約 30 公斤白銀）譯作「一千銀子」！</div>' +
      calcBox +
      '<div class="jf-filter-bar">' + groups.map(function (g) {
        return '<button type="button" class="kb-pill-btn' + (state.measureGroup === g[0] ? ' active' : '') + '" data-jf-mgrp="' + g[0] + '">' + g[1] + '</button>';
      }).join('') + '</div>' +
      '<div class="jf-meas-grid">' + cardsHtml + '</div>';
  }

  /* ===================== 5. 福音書連結舊約聖經總表 ===================== */
  function renderOtLinksTab(data) {
    var list = data.otFulfillments || [];
    var q = (state.otSearch || '').trim().toLowerCase();
    var filtered = list.filter(function (it) {
      if (state.otType !== 'all' && it.type !== state.otType) return false;
      if (state.otChap && it.chap !== state.otChap) return false;
      if (q) {
        var hay = (it.otRef + ' ' + it.ntRef + ' ' + it.theme + ' ' + it.otQuote + ' ' + it.ntQuote + ' ' + it.note).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    var typeBtns = ['all', '預言應驗', '直接引述', '預表呼應'].map(function (t) {
      var cnt = t === 'all' ? list.length : list.filter(function (x) { return x.type === t; }).length;
      return '<button type="button" class="kb-pill-btn' + (state.otType === t ? ' active' : '') + '" data-jf-ottype="' + esc(t) + '">' + (t === 'all' ? '全部 (' + cnt + ')' : esc(t) + ' (' + cnt + ')') + '</button>';
    }).join('');

    var chapOpts = '<option value="0">全部 12 章</option>';
    for (var i = 1; i <= 12; i++) {
      chapOpts += '<option value="' + i + '"' + (state.otChap === i ? ' selected' : '') + '>第 ' + i + ' 章</option>';
    }

    var rowsHtml = filtered.map(function (it) {
      return '<article class="jf-ot-card">' +
        '<header class="jf-ot-card-head">' +
          '<span class="jf-ot-type">' + esc(it.type) + '</span>' +
          '<h4>' + esc(it.theme) + '</h4>' +
          '<button type="button" class="kb-pill-btn" data-jf-chap="' + it.chap + '">第 ' + it.chap + ' 章</button>' +
        '</header>' +
        '<div class="jf-ot-pair">' +
          '<div class="jf-ot-side ot">' +
            '<div class="jf-ot-side-head"><span>📜 舊約出處</span>' + refBtnHtml(it.otRef) + '</div>' +
            '<blockquote>「' + esc(it.otQuote) + '」</blockquote>' +
          '</div>' +
          '<div class="jf-ot-arrow" aria-hidden="true">➔</div>' +
          '<div class="jf-ot-side nt">' +
            '<div class="jf-ot-side-head"><span>✝️ 四福音應驗／引述</span>' + refBtnHtml(it.ntRef) + '</div>' +
            '<blockquote>「' + esc(it.ntQuote) + '」</blockquote>' +
          '</div>' +
        '</div>' +
        '<p class="jf-ot-exp">💡 ' + esc(it.note) + '</p>' +
      '</article>';
    }).join('');

    return '<div class="jf-tip-banner">📜 <strong>整本舊約都是為基督作見證！</strong>「摩西的律法、先知的書，和詩篇上所記的，凡指著我的話都必須應驗。」（路加福音 24:44）以下完整整理四福音連結舊約之 47 處核心出處，雙邊均逐字核對內建中文和合本並支援一鍵跳轉讀經。</div>' +
      '<div class="jf-ot-toolbar">' +
        '<div class="jf-filter-bar">' + typeBtns + '</div>' +
        '<div class="jf-ot-search-row">' +
          '<label>章節：<select id="jfOtChapSel">' + chapOpts + '</select></label>' +
          '<input type="search" id="jfOtSearch" class="kb-search-input" value="' + esc(state.otSearch) + '" placeholder="🔍 搜尋舊約書卷、主題或關鍵字（如：以賽亞、詩篇 22、彌迦、驢駒、三十塊…）">' +
        '</div>' +
      '</div>' +
      '<div class="jf-ot-list">' + (rowsHtml || '<p class="placeholder">查無符合條件之舊約連結。</p>') + '</div>';
  }

  /* ===================== 6. 耶穌時代地理人文、政教圖譜與節期 ===================== */
  function renderWorldTab(data) {
    var w = data.firstCenturyWorld || {};
    var rulerRows = (w.rulers || []).map(function (r) {
      return '<tr><td><strong>' + esc(r.name) + '</strong></td><td>' + esc(r.role) + '</td><td><code>' + esc(r.reign) + '</code></td><td>' + esc(r.territory) + '</td><td>' + esc(r.gospelLink) + '</td></tr>';
    }).join('');
    var sectRows = (w.sects || []).map(function (s) {
      return '<tr><td><strong>' + esc(s.name) + '</strong><small class="jf-calc-sub">字義：' + esc(s.meaning) + ' · ' + esc(s.size) + '</small></td><td>' + esc(s.belief) + '</td><td>' + esc(s.jesusInteraction) + '</td></tr>';
    }).join('');
    var festRows = (w.festivals || []).map(function (f) {
      return '<tr><td><strong>' + esc(f.name) + '</strong></td><td>' + esc(f.hebrewMonth) + '</td><td>' + esc(f.otOrigin) + '</td><td>' + esc(f.jesusFulfillment) + '</td></tr>';
    }).join('');

    return '<div class="jf-infographic-wrap">' + buildPalestineWorldSvg() + '</div>' +
      '<div class="jf-world-cta-bar">' +
        '<button type="button" class="btn btn-primary jf-open-geo-btn" data-jf-geoleg="0">🗺️ 開啟 3D WebGL 耶穌移動軌跡（8 期・63 站實景）➔</button>' +
        '<a href="#ref/era_economy/era6" class="btn">🏛️ 開啟四福音羅馬希律時代政經與主要產業專論 ➔</a>' +
      '</div>' +
      '<section class="jf-world-sec"><h4>👑 第一世紀巴勒斯坦政權與羅馬／希律統治者年表</h4>' +
        '<div class="jf-table-scroll"><table class="jf-table"><thead><tr><th>統治者</th><th>職稱</th><th>在位年份</th><th>轄區</th><th>與四福音關鍵交會</th></tr></thead><tbody>' + rulerRows + '</tbody></table></div>' +
      '</section>' +
      '<section class="jf-world-sec"><h4>🕍 耶穌時代猶太八大宗教派別與社會階層比較表</h4>' +
        '<div class="jf-table-scroll"><table class="jf-table"><thead><tr><th>派別／群體</th><th>核心信仰與社會角色</th><th>與主耶穌互動實況</th></tr></thead><tbody>' + sectRows + '</tbody></table></div>' +
      '</section>' +
      '<section class="jf-world-sec"><h4>📅 猶太聖經五大節期與耶穌基督救贖應驗年曆</h4>' +
        '<div class="jf-table-scroll"><table class="jf-table"><thead><tr><th>節期名稱</th><th>希伯來曆與季節</th><th>舊約起源</th><th>基督在四福音中的終極成全</th></tr></thead><tbody>' + festRows + '</tbody></table></div>' +
      '</section>';
  }

  /* ===================== 7. 神蹟（35）・比喻（36）・七大「我是」總覽 ===================== */
  function renderTeachingsTab(data) {
    var w = data.firstCenturyWorld || {};
    var subBar = '<div class="jf-sub-switch">' +
      '<button type="button" class="kb-pill-btn' + (state.teachSub === 'miracles' ? ' active' : '') + '" data-jf-tsub="miracles">⚡ 耶穌 35 件神蹟全表</button>' +
      '<button type="button" class="kb-pill-btn' + (state.teachSub === 'parables' ? ' active' : '') + '" data-jf-tsub="parables">🌾 耶穌 36 則天國比喻全表</button>' +
      '<button type="button" class="kb-pill-btn' + (state.teachSub === 'iam' ? ' active' : '') + '" data-jf-tsub="iam">👑 約翰福音七大「我是」紅字神學</button>' +
    '</div>';

    var body = '';
    if (state.teachSub === 'iam') {
      body = '<div class="jf-iam-grid">' + (w.sevenIAm || []).map(function (it) {
        var rq = it.redQuote || {};
        return '<article class="jf-iam-card">' +
          '<div class="jf-iam-num">我是 #' + it.num + '</div>' +
          '<h4>' + esc(it.saying) + '</h4>' +
          '<blockquote class="jf-red-quote">' + renderRedTextHtml(rq.text, rq.redSpans, false) + '</blockquote>' +
          '<div class="jf-iam-meta"><span>📜 舊約迴響：' + esc(it.otEcho) + '</span></div>' +
          '<p>' + esc(it.meaning) + '</p>' +
          '<div class="jf-iam-foot">' + refBtnHtml(it.ref) + '<button type="button" class="kb-pill-btn" data-jf-chap="' + it.chap + '">📖 第 ' + it.chap + ' 章</button></div>' +
        '</article>';
      }).join('') + '</div>';
    } else {
      var arr = state.teachSub === 'miracles' ? (w.miracles || []) : (w.parables || []);
      var cats = ['all'];
      arr.forEach(function (x) { if (cats.indexOf(x.cat) === -1) cats.push(x.cat); });
      if (cats.indexOf(state.teachCat) === -1) state.teachCat = 'all';
      var filtered = arr.filter(function (x) { return state.teachCat === 'all' || x.cat === state.teachCat; });
      var cBar = '<div class="jf-filter-bar">' + cats.map(function (c) {
        var cnt = c === 'all' ? arr.length : arr.filter(function (x) { return x.cat === c; }).length;
        return '<button type="button" class="kb-pill-btn' + (state.teachCat === c ? ' active' : '') + '" data-jf-tcat="' + esc(c) + '">' + (c === 'all' ? '全部 (' + cnt + ')' : esc(c) + ' (' + cnt + ')') + '</button>';
      }).join('') + '</div>';

      var rows = filtered.map(function (it) {
        var refButtons = String(it.refs || '').split('；').map(function (r) { return refBtnHtml(r.trim()); }).join(' ');
        return '<tr><td><strong>#' + it.no + '</strong></td><td><span class="jf-ev-cat">' + esc(it.cat) + '</span></td><td><strong>' + esc(it.title) + '</strong></td><td><button type="button" class="kb-pill-btn" data-jf-chap="' + it.chap + '">第 ' + it.chap + ' 章</button></td><td>' + refButtons + '</td></tr>';
      }).join('');

      body = cBar + '<div class="jf-table-scroll"><table class="jf-table"><thead><tr><th>序</th><th>分類</th><th>' + (state.teachSub === 'miracles' ? '神蹟事件名稱' : '天國比喻名稱') + '</th><th>所屬編年章</th><th>四福音出處（點擊讀經）</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
    }

    return subBar + body;
  }

  /* ===================== 主渲染進入點 ===================== */
  function renderPanel(container, onReRender, onJumpRef, onOpenGeoTraj, onOpenStrong) {
    if (!container) return;
    var data = D();
    if (!data) {
      container.innerHTML = '<div class="ref-empty-state">《耶穌腳蹤》資料庫載入中…</div>';
      return;
    }
    var m = data.meta || {};
    var tabs = [
      { id: 'chapters', icon: '📖', label: '十二章編年敘事', cnt: m.chapterCount + '章' },
      { id: 'red_letter', icon: '🔴', label: '耶穌紅字聖言大全', cnt: (m.redLetterSummary ? m.redLetterSummary.redVerses : 1941) + '節' },
      { id: 'harmony', icon: '⚖️', label: '四福音平行比較', cnt: m.parallelCompareCount + '專題' },
      { id: 'measures', icon: '🪙', label: '貨幣・重量・度量衡', cnt: m.measureCount + '項' },
      { id: 'ot_links', icon: '📜', label: '舊約出處與應驗', cnt: m.otLinkCount + '處' },
      { id: 'world', icon: '🏛️', label: '時代地理與人文', cnt: '政教曆' },
      { id: 'teachings', icon: '✨', label: '神蹟・比喻・七大我是', cnt: (m.miracleCount + m.parableCount) + '篇' }
    ];

    var heroHtml = '<header class="jf-hero">' +
      '<div class="jf-hero-badge">✝️ 四福音編年旗艦專欄 · 中文和合本紅字實錄</div>' +
      '<h2 class="jf-hero-title">' + esc(m.title) + '</h2>' +
      '<p class="jf-hero-sub">' + esc(m.subtitle) + '</p>' +
      '<div class="jf-kpi-strip">' +
        '<div class="jf-kpi"><strong>12 章</strong><span>四福音編年全史</span></div>' +
        '<div class="jf-kpi"><strong>' + (m.eventCount || 61) + ' 群</strong><span>事蹟與教導全覽</span></div>' +
        '<div class="jf-kpi jf-kpi-red"><strong>' + (m.redLetterSummary ? m.redLetterSummary.redVerses : 1941) + ' 節</strong><span>和合本紅字聖言</span></div>' +
        '<div class="jf-kpi"><strong>' + (m.otLinkCount || 47) + ' 處</strong><span>舊約應驗出處</span></div>' +
        '<div class="jf-kpi"><strong>' + (m.measureCount || 23) + ' 項</strong><span>貨幣重量度量衡</span></div>' +
        '<div class="jf-kpi"><strong>' + (m.parallelCompareCount || 21) + ' 則</strong><span>多卷平行比較</span></div>' +
      '</div>' +
    '</header>';

    var navHtml = '<nav class="jf-sub-nav" role="tablist" aria-label="耶穌腳蹤專欄子分頁">' +
      tabs.map(function (t) {
        var on = state.subTab === t.id;
        return '<button type="button" class="jf-sub-tab' + (on ? ' active' : '') + '" data-jf-tab="' + t.id + '" role="tab" aria-selected="' + on + '">' +
          '<span aria-hidden="true">' + t.icon + '</span> ' + esc(t.label) +
          ' <small>' + esc(t.cnt) + '</small>' +
        '</button>';
      }).join('') +
    '</nav>';

    var contentHtml = '';
    if (state.subTab === 'chapters') contentHtml = renderChaptersTab(data);
    else if (state.subTab === 'red_letter') contentHtml = renderRedLetterTab(data);
    else if (state.subTab === 'harmony') contentHtml = renderHarmonyTab(data);
    else if (state.subTab === 'measures') contentHtml = renderMeasuresTab(data);
    else if (state.subTab === 'ot_links') contentHtml = renderOtLinksTab(data);
    else if (state.subTab === 'world') contentHtml = renderWorldTab(data);
    else if (state.subTab === 'teachings') contentHtml = renderTeachingsTab(data);

    container.innerHTML = '<div class="jf-container">' + heroHtml + navHtml + '<div class="jf-body">' + contentHtml + '</div></div>';

    // 若使用者進入「四福音全紅字總庫」，自動非同步載入 4 卷和合本後重繪
    if (state.subTab === 'red_letter' && state.rlMode === 'all_verses' && !(_gospelTextCache[40] && _gospelTextCache[41] && _gospelTextCache[42] && _gospelTextCache[43])) {
      loadAllGospelsZh(function () { if (onReRender) onReRender(); });
    }

    // 綁定所有互動事件
    container.querySelectorAll('[data-jf-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.subTab = btn.getAttribute('data-jf-tab');
        if (onReRender) onReRender();
      });
    });

    container.querySelectorAll('[data-jf-chap]').forEach(function (elCh) {
      elCh.addEventListener('click', function () {
        var num = parseInt(elCh.getAttribute('data-jf-chap'), 10);
        if (num >= 1 && num <= 12) {
          state.subTab = 'chapters';
          state.chapNum = num;
          state.eventCat = 'all';
          if (onReRender) onReRender();
          var top = container.querySelector('.jf-chapter-showcase');
          if (top && top.scrollIntoView) top.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });

    container.querySelectorAll('[data-jf-evcat]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.eventCat = btn.getAttribute('data-jf-evcat') || 'all';
        if (onReRender) onReRender();
      });
    });

    container.querySelectorAll('[data-jf-rlmode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.rlMode = btn.getAttribute('data-jf-rlmode') || 'collections';
        state.rlLimit = 60;
        if (onReRender) onReRender();
      });
    });

    container.querySelectorAll('[data-jf-rlbook]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.rlBook = parseInt(btn.getAttribute('data-jf-rlbook'), 10) || 0;
        state.rlChap = 0;
        state.rlLimit = 60;
        if (onReRender) onReRender();
      });
    });

    var rlChapSel = container.querySelector('#jfRlChapSel');
    if (rlChapSel) {
      rlChapSel.addEventListener('change', function () {
        state.rlChap = parseInt(rlChapSel.value, 10) || 0;
        state.rlLimit = 60;
        if (onReRender) onReRender();
      });
    }

    var rlSearch = container.querySelector('#jfRlSearch');
    if (rlSearch) {
      var rlComp = false;
      rlSearch.addEventListener('compositionstart', function () { rlComp = true; });
      rlSearch.addEventListener('compositionend', function () {
        rlComp = false;
        state.rlSearch = rlSearch.value;
        state.rlLimit = 60;
        if (onReRender) onReRender();
        var again = container.querySelector('#jfRlSearch');
        if (again) { again.focus(); try { again.setSelectionRange(again.value.length, again.value.length); } catch (e) {} }
      });
      rlSearch.addEventListener('input', function () {
        if (rlComp) return;
        state.rlSearch = rlSearch.value;
        state.rlLimit = 60;
        if (onReRender) onReRender();
        var again = container.querySelector('#jfRlSearch');
        if (again) { again.focus(); try { again.setSelectionRange(again.value.length, again.value.length); } catch (e) {} }
      });
    }

    var rlOnly = container.querySelector('#jfRlOnlyChk');
    if (rlOnly) {
      rlOnly.addEventListener('change', function () {
        state.rlOnlyRed = !!rlOnly.checked;
        if (onReRender) onReRender();
      });
    }

    container.querySelectorAll('[data-jf-rlmore]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.rlLimit += 80;
        if (onReRender) onReRender();
      });
    });

    container.querySelectorAll('[data-jf-hfilter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.harmonyFilter = btn.getAttribute('data-jf-hfilter') || 'all';
        if (onReRender) onReRender();
      });
    });

    var hSearch = container.querySelector('#jfHarmonySearch');
    if (hSearch) {
      var hComp = false;
      hSearch.addEventListener('compositionstart', function () { hComp = true; });
      hSearch.addEventListener('compositionend', function () {
        hComp = false;
        state.harmonySearch = hSearch.value;
        if (onReRender) onReRender();
        var again = container.querySelector('#jfHarmonySearch');
        if (again) { again.focus(); try { again.setSelectionRange(again.value.length, again.value.length); } catch (e) {} }
      });
      hSearch.addEventListener('input', function () {
        if (hComp) return;
        state.harmonySearch = hSearch.value;
        if (onReRender) onReRender();
        var again = container.querySelector('#jfHarmonySearch');
        if (again) { again.focus(); try { again.setSelectionRange(again.value.length, again.value.length); } catch (e) {} }
      });
    }

    container.querySelectorAll('[data-jf-mgrp]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.measureGroup = btn.getAttribute('data-jf-mgrp') || 'all';
        if (onReRender) onReRender();
      });
    });

    var wageInp = container.querySelector('#jfWageInput');
    if (wageInp) {
      wageInp.addEventListener('change', function () {
        state.wageInput = Math.max(1, parseFloat(wageInp.value) || 1600);
        if (onReRender) onReRender();
      });
    }
    var wageCurr = container.querySelector('#jfWageCurr');
    if (wageCurr) {
      wageCurr.addEventListener('change', function () {
        state.wageCurrency = wageCurr.value || 'NT$';
        if (onReRender) onReRender();
      });
    }
    container.querySelectorAll('[data-jf-wage]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.wageInput = parseFloat(btn.getAttribute('data-jf-wage')) || 1600;
        state.wageCurrency = btn.getAttribute('data-jf-curr') || 'NT$';
        if (onReRender) onReRender();
      });
    });

    container.querySelectorAll('[data-jf-ottype]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.otType = btn.getAttribute('data-jf-ottype') || 'all';
        if (onReRender) onReRender();
      });
    });
    var otChapSel = container.querySelector('#jfOtChapSel');
    if (otChapSel) {
      otChapSel.addEventListener('change', function () {
        state.otChap = parseInt(otChapSel.value, 10) || 0;
        if (onReRender) onReRender();
      });
    }
    var otSearch = container.querySelector('#jfOtSearch');
    if (otSearch) {
      var otComp = false;
      otSearch.addEventListener('compositionstart', function () { otComp = true; });
      otSearch.addEventListener('compositionend', function () {
        otComp = false;
        state.otSearch = otSearch.value;
        if (onReRender) onReRender();
        var again = container.querySelector('#jfOtSearch');
        if (again) { again.focus(); try { again.setSelectionRange(again.value.length, again.value.length); } catch (e) {} }
      });
      otSearch.addEventListener('input', function () {
        if (otComp) return;
        state.otSearch = otSearch.value;
        if (onReRender) onReRender();
        var again = container.querySelector('#jfOtSearch');
        if (again) { again.focus(); try { again.setSelectionRange(again.value.length, again.value.length); } catch (e) {} }
      });
    }

    container.querySelectorAll('[data-jf-tsub]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.teachSub = btn.getAttribute('data-jf-tsub') || 'miracles';
        state.teachCat = 'all';
        if (onReRender) onReRender();
      });
    });
    container.querySelectorAll('[data-jf-tcat]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.teachCat = btn.getAttribute('data-jf-tcat') || 'all';
        if (onReRender) onReRender();
      });
    });

    container.querySelectorAll('[data-jf-geoleg]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var legIdx = parseInt(btn.getAttribute('data-jf-geoleg'), 10) || 0;
        if (typeof onOpenGeoTraj === 'function') onOpenGeoTraj('tr_jesus', legIdx);
      });
    });

    container.querySelectorAll('[data-jf-strong]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var code = btn.getAttribute('data-jf-strong');
        if (code && typeof onOpenStrong === 'function') onOpenStrong(code);
      });
    });
  }

  function applyRoute(subParam) {
    if (!subParam) return;
    var p = String(subParam).toLowerCase();
    var mCh = /^ch_?(\d+)$/.exec(p);
    if (mCh) {
      var n = parseInt(mCh[1], 10);
      if (n >= 1 && n <= 12) {
        state.subTab = 'chapters';
        state.chapNum = n;
        state.eventCat = 'all';
        return;
      }
    }
    if (['chapters', 'red_letter', 'harmony', 'measures', 'ot_links', 'world', 'teachings'].indexOf(p) !== -1) {
      state.subTab = p;
    }
  }

  function getRouteSuffix() {
    if (state.subTab === 'chapters') return 'ch_' + state.chapNum;
    return state.subTab;
  }

  window.BibliaJesusFootsteps = {
    state: state,
    renderPanel: renderPanel,
    applyRoute: applyRoute,
    getRouteSuffix: getRouteSuffix,
    renderRedTextHtml: renderRedTextHtml
  };
})(window);
