/* Biblia — 多語逐字對照聖經閱讀器
 *
 * 介面沿用信望愛 read100.html 的選擇方式：舊約 / 新約 各自一組
 * 「書卷 → 章 → 閱讀」，另加版本選擇；原站的「背景」選項不做。
 *
 * 資料以 <script src="data/text/<版本>/NN.js"> 動態注入載入，而不是 fetch()；
 * 經文按「版本 × 書卷」分檔，只抓目前勾選的版本（見 scripts/build_layers.py）。
 * 原因：用 file:// 直接開啟時，fetch()/XHR 會被 CORS 擋掉，讀不到本地檔案；
 * <script src> 不受此限。這是「雙擊 index.html 即可用、免架伺服器」的關鍵。
 *
 * 版面策略：欄數不寫死在 CSS，改由 JS 依「容器寬度 ÷ 單欄最小可讀寬度」算出
 * --cols。因為要幾欄取決於使用者勾了幾個版本、字級調多大，不是只看螢幕寬度。
 */
var BIBLIA = (function () {
  'use strict';

  /* 譯本順序：和合本置首，接著 KJV、WEB、其他現代譯本，最後為希伯來文與希臘文原文 */
  var VERSIONS = [
    { key: 'zh_unv', label: '和合本', full: '和合本 (1919)', strong: true, lang: 'zh-TW' },
    { key: 'en_kjv', label: 'KJV', full: 'King James Version', strong: true, lang: 'en-US' },
    { key: 'en_web', label: 'WEB', full: 'World English Bible', strong: false, lang: 'en-US' },
    { key: 'es_rvr1909', label: 'RVR1909', full: 'Reina-Valera 1909', strong: false, lang: 'es-ES' },
    { key: 'es_rvc', label: 'RVC', full: 'Reina Valera Contemporánea', strong: false, lang: 'es-ES' },
    { key: 'fr_nbs', label: 'NBS', full: 'Nouvelle Bible Segond (法文)', strong: false, lang: 'fr-FR' },
    { key: 'ja_jp', label: '日語', full: '日語聖經 (口語訳)', strong: false, lang: 'ja-JP' },
    { key: 'ko_kor', label: '韓語', full: '韓語聖經 (개역한글)', strong: false, lang: 'ko-KR' },
    { key: 'vi_vie', label: '越南語', full: '越南聖經 (Kinh Thánh)', strong: false, lang: 'vi-VN' },
    { key: 'he_wlc', label: '希伯來文', full: '希伯來文原文 WLC（僅舊約）',
      strong: true, otonly: true, rtl: true, orig: true, lang: 'he' },
    { key: 'gr_wh', label: '希臘文', full: '希臘文原文 Westcott-Hort（僅新約）',
      strong: true, ntonly: true, greek: true, orig: true, lang: 'el' }
  ];

  var DEFAULTS = { zh_unv: true, en_kjv: false, en_web: false,
                   es_rvr1909: false, es_rvc: false,
                   fr_nbs: false, ja_jp: false, ko_kor: false, vi_vie: false,
                   he_wlc: false, gr_wh: false };
  var FIRST_NT = 40;

  var state = {
    index: [],
    byNo: {},
    cache: {},
    bookNo: 1,
    chap: 1,
    on: {},
    inter: false,
    size: 18,
    lh: 'normal',       // 'compact' | 'normal' | 'relaxed'
    font: 'serif',      // 'serif' | 'sans' | 'kaiti'
    theme: 'light',     // 'light' | 'sepia' | 'dark' | 'oled'
    largeVn: false,     // boolean
    redLetter: true,    // 四福音和合本主耶穌紅字顯示
    strong: null
  };

  var el = {};

  /* ---------- Toast 輕量提示訊息 ---------- */
  function showToast(text, duration) {
    var toast = document.getElementById('bibliaToast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'bibliaToast';
      toast.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);' +
        'background:rgba(28,26,23,0.92);color:#fff;padding:9px 18px;border-radius:20px;' +
        'font-family:var(--font-ui);font-size:0.88rem;font-weight:600;z-index:9999;' +
        'box-shadow:0 6px 20px rgba(0,0,0,0.3);pointer-events:none;transition:opacity 0.2s ease, transform 0.2s ease;' +
        'opacity:0;display:flex;align-items:center;gap:6px;';
      document.body.appendChild(toast);
    }
    toast.textContent = text;
    toast.style.opacity = '1';
    toast.style.transform = 'translateX(-50%) translateY(0)';
    clearTimeout(toast._timer);
    toast._timer = setTimeout(function () {
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(-50%) translateY(10px)';
    }, duration || 2000);
  }

  /* ---------- 設定持久化 ---------- */
  function save() {
    try {
      localStorage.setItem('biblia', JSON.stringify({
        v: 2,
        on: state.on,
        inter: state.inter,
        size: state.size,
        lh: state.lh,
        font: state.font,
        theme: state.theme,
        largeVn: state.largeVn,
        redLetter: state.redLetter !== false,
        bookNo: state.bookNo,
        chap: state.chap,
        dark: state.theme === 'dark' || state.theme === 'oled',
        tools: document.body.classList.contains('tools-open')
      }));
    } catch (e) { /* 忽略 */ }
  }

  function load() {
    try {
      var raw = localStorage.getItem('biblia');
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  /* ---------- 書籤、螢光與歷史記錄儲存 ---------- */
  function loadUserAsset(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }

  function saveUserAsset(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (e) { /* 忽略 */ }
  }

  var bookmarks = loadUserAsset('biblia_bookmarks', {});
  var highlights = loadUserAsset('biblia_highlights', {});
  var readHistory = loadUserAsset('biblia_history', []);

  function addReadHistory(bNo, ch) {
    var bMeta = state.byNo[bNo];
    if (!bMeta) return;
    var now = new Date();
    function pad(n) { return n < 10 ? '0' + n : '' + n; }
    var timeStr = (now.getMonth() + 1) + '/' + pad(now.getDate()) + ' ' + pad(now.getHours()) + ':' + pad(now.getMinutes());

    readHistory = readHistory.filter(function (h) { return !(h.bookNo === bNo && h.chap === ch); });
    readHistory.unshift({ bookNo: bNo, chap: ch, bookZh: bMeta.zh, time: timeStr });
    if (readHistory.length > 30) readHistory = readHistory.slice(0, 30);
    saveUserAsset('biblia_history', readHistory);
  }

  /* ---------- 指令碼載入佇列 ----------
   * 一律以 <script> 注入（file:// 可用）。使用者正在等的（閱讀、對照、搜尋）
   * 立即開抓；背景預載排隊、限制同時數量，不跟前景搶頻寬。 */
  var scripts = {};          // src -> { st: new|queued|loading|ready|failed, cbs, bg, failedAt }
  var scriptQueue = [];
  var bgActive = 0;
  var BG_LIMIT = 4;
  var RETRY_MS = 10000;      // 失敗（多半是斷線）超過 10 秒，下次要用到時自動重試
  // 經文分層檔很小（數十 KB），20 秒沒回應幾乎就是卡住；研經資料等大檔給到 60 秒
  function scriptTimeout(src) { return /(^|\/)data\/(text|words)\//.test(src) ? 20000 : 60000; }

  function loadScript(src, cb, priority) {
    var job = scripts[src];
    if (job && job.st === 'failed' && Date.now() - job.failedAt > RETRY_MS) {
      delete scripts[src];
      job = null;
    }
    if (job && (job.st === 'ready' || job.st === 'failed')) {
      if (cb) cb(job.st === 'ready');
      return;
    }
    if (!job) job = scripts[src] = { src: src, st: 'new', cbs: [], bg: false };
    if (cb) job.cbs.push(cb);
    if (job.st === 'loading') return;
    if (priority) { startScript(job, false); return; }
    if (job.st === 'new') {
      job.st = 'queued';
      scriptQueue.push(job);
      pumpScripts();
    }
  }

  function pumpScripts() {
    while (bgActive < BG_LIMIT && scriptQueue.length) {
      var job = scriptQueue.shift();
      if (job.st === 'queued') startScript(job, true);
    }
  }

  function startScript(job, bg) {
    job.st = 'loading';
    job.bg = bg;
    if (bg) bgActive++;
    var s = document.createElement('script');
    s.src = job.src;
    s.charset = 'utf-8';
    s.async = true;
    var settled = false;
    // 手機網路不穩時請求可能既不成功也不失敗：逾時就當失敗，閱讀頁出現「重新載入」、搜尋照常收尾
    var timer = setTimeout(function () { settle(false); }, scriptTimeout(job.src));
    function settle(ok) {
      if (settled) {
        if (ok) job.st = 'ready';   // 逾時後才到：資料已合併，補記為就緒，下次直接使用
        return;
      }
      settled = true;
      clearTimeout(timer);
      job.st = ok ? 'ready' : 'failed';
      if (!ok) job.failedAt = Date.now();
      if (job.bg) bgActive--;
      pumpScripts();
      var cbs = job.cbs;
      job.cbs = [];
      cbs.forEach(function (fn) {
        try { fn(ok); } catch (err) { console.error(err); }
      });
    }
    s.onload = s.onerror = function (e) {
      if (s.parentNode) s.parentNode.removeChild(s);
      settle(e.type === 'load');
    };
    document.head.appendChild(s);
  }

  /* 已就緒，或剛失敗不久（避免失敗後立刻重繪又重抓的迴圈）。 */
  function scriptSettled(src) {
    var job = scripts[src];
    if (!job) return false;
    return job.st === 'ready' || (job.st === 'failed' && Date.now() - job.failedAt <= RETRY_MS);
  }

  /* ---------- 經文資料：版本 × 書卷 分層載入 ----------
   * data/text/<版本>/NN.js   該版本經文（和合本創世記 ≈ 56 KB gzip）
   * data/words/<版本>/NN.js  逐字 Strong 對照，只在開啟逐字對照時才抓
   * 各層到齊後合併成 state.cache[no] = { ch: [{ c, v: [{ s, p, t:{}, w:{}, n }] }] }，
   * 與舊版整卷檔結構相同，其餘程式碼照舊讀 verse.t[版本]。 */
  var VERSION_BY_KEY = {};
  VERSIONS.forEach(function (v) { VERSION_BY_KEY[v.key] = v; });

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  function layerExists(id, no) {
    var kind = id.charAt(0);
    var v = VERSION_BY_KEY[id.slice(2)];
    if (!v || !state.byNo[no]) return false;
    var isNT = no >= FIRST_NT;
    if (v.otonly && isNT) return false;
    if (v.ntonly && !isNT) return false;
    if (kind === 'w' && !v.strong) return false;
    return true;
  }

  function layerSrc(id, no) {
    return 'data/' + (id.charAt(0) === 'w' ? 'words' : 'text') + '/' + id.slice(2) + '/' + pad2(no) + '.js';
  }

  /* 閱讀目前章節需要的層：和合本永遠載入（複製、書籤、朗讀都用它）。 */
  function readerLayers(no) {
    var ids = ['t:zh_unv'];
    VERSIONS.forEach(function (v) {
      if (!state.on[v.key]) return;
      if (v.key !== 'zh_unv') ids.push('t:' + v.key);
      if (state.inter && v.strong) ids.push('w:' + v.key);
    });
    return ids.filter(function (id) { return layerExists(id, no); });
  }

  function allTextLayers(no) {
    return VERSIONS.map(function (v) { return 't:' + v.key; })
      .filter(function (id) { return layerExists(id, no); });
  }

  function hasLayers(no, ids) {
    return ids.every(function (id) { return scriptSettled(layerSrc(id, no)); });
  }

  function layerFailed(no, id) {
    var job = scripts[layerSrc(id, no)];
    return !!job && job.st === 'failed';
  }

  function forgetFailedLayers(no) {
    VERSIONS.forEach(function (v) {
      ['t:', 'w:'].forEach(function (k) {
        var src = layerSrc(k + v.key, no);
        if (scripts[src] && scripts[src].st === 'failed') delete scripts[src];
      });
    });
  }

  /* cb(data)：data 為合併後的整卷物件；所有要求的層都失敗時為 null。 */
  function loadBook(no, cb, ids, priority) {
    if (!state.byNo[no]) { cb(null); return; }
    ids = (ids || readerLayers(no)).filter(function (id) { return layerExists(id, no); });
    var remaining = ids.length;
    if (!remaining) { cb(state.cache[no] || null); return; }
    ids.forEach(function (id) {
      loadScript(layerSrc(id, no), function () {
        if (--remaining) return;
        var anyOk = ids.some(function (x) { return !layerFailed(no, x); });
        cb(anyOk ? state.cache[no] || null : null);
      }, priority !== false);
    });
  }

  function ensureSkeleton(no, skel) {
    var book = state.cache[no];
    if (book) return book;
    var meta = state.byNo[no] || {};
    book = { no: no, engs: meta.engs, dir: meta.dir, ab: meta.ab, zh: meta.zh,
             en: meta.en, t: meta.t, nch: meta.nch, ch: [] };
    skel.forEach(function (c) {
      var secs = typeof c[1] === 'number' ? null : c[1];
      var n = secs ? secs.length : c[1];
      var paras = {};
      (c[2] || []).forEach(function (i) { paras[i] = true; });
      var vs = new Array(n);
      for (var i = 0; i < n; i++) {
        vs[i] = { s: secs ? secs[i] : i + 1, t: {}, w: {} };
        if (paras[i]) vs[i].p = 1;
      }
      book.ch.push({ c: c[0], v: vs });
    });
    state.cache[no] = book;
    return book;
  }

  function layer(kind, vkey, no, payload) {   // 由 data/text|words/<版本>/NN.js 呼叫
    var chs = ensureSkeleton(no, payload.s).ch;
    var rows = kind === 'w' ? payload.w : payload.t;
    var field = kind === 'w' ? 'w' : 't';
    for (var ci = 0; ci < rows.length; ci++) {
      var row = rows[ci], vs = chs[ci].v;
      for (var vi = 0; vi < row.length; vi++) {
        if (row[vi] !== null) vs[vi][field][vkey] = row[vi];
      }
    }
    (payload.n || []).forEach(function (n) {
      var v = chs[n[0]].v[n[1]];
      (v.n || (v.n = {}))[vkey] = n[2];
    });
  }

  /* 閒置時請 Service Worker 把整本和合本（≈ 1.2 MB gzip）預先存進離線快取：
   * 之後換卷秒開、全文搜尋免等網路、斷線也能讀。省流量模式與 2G 不做。 */
  var offlineWarmed = false;
  function warmOfflineText() {
    if (offlineWarmed) return;
    var sw = navigator.serviceWorker;
    if (!sw) return;
    offlineWarmed = true;
    if (!sw.controller) {
      // 第一次造訪時 SW 尚未接管頁面，等它接管後再請它預存
      sw.addEventListener('controllerchange', function () {
        offlineWarmed = false;
        warmOfflineText();
      }, { once: true });
      return;
    }
    var conn = navigator.connection;
    if (conn && (conn.saveData || /2g/.test(conn.effectiveType || ''))) return;
    sw.controller.postMessage({
      type: 'WARM',
      urls: state.index.map(function (b) { return layerSrc('t:zh_unv', b.no); })
    });
  }

  /* ---------- 延後載入的大型參考資料（研經導讀、時間軸…）約 2 MB，進入「聖經補充資料」才抓 ---------- */
  var RED_LETTER_SCRIPT = 'data/jesus_red_letter.js?v=61';

  var JESUS_ROUTES_SCRIPT = 'data/jesus_footsteps_routes.js?v=61';

  var GEO_SCRIPTS = [
    JESUS_ROUTES_SCRIPT,
    'data/trajectory_routes.js?v=61',
    'data/bible_geography_dem.js?v=61',
    'data/bible_geography_atlas.js?v=61',
    'data/geography_atlas_renderer.js?v=61'
  ];

  var WORD_STUDY_SCRIPTS = [
    'data/word_studies.js?v=61'
  ];

  var JESUS_SCRIPTS = [
    RED_LETTER_SCRIPT,
    JESUS_ROUTES_SCRIPT,
    'data/jesus_footsteps_data.js?v=61',
    'data/jesus_footsteps_map.js?v=61',
    'data/jesus_footsteps_renderer.js?v=61'
  ];

  var REF_SCRIPTS = [
    'data/su101_references.js',
    'data/book_intros.js',
    'data/intro_revelation.js',
    'data/bible_surveys.js',
    'data/book_studies_ot.js',
    'data/book_studies_nt.js',
    'data/book_guide_renderer.js',
    'data/timeline_data.js',
    'data/bible_chronology.js?v=61',
    'data/ref_infographics.js?v=61',
    'data/reader_tutorial.js',
    'data/knowledge_base.js?v=61',
    'data/challenge_data.js',
    'data/hermeneutics_guide.js'
  ].concat(WORD_STUDY_SCRIPTS, GEO_SCRIPTS, JESUS_SCRIPTS);

  function ensureRedLetterData(cb) {
    loadScript(RED_LETTER_SCRIPT, function () { if (cb) cb(); }, true);
  }

  function ensureJesusFootstepsData(cb) {
    var remaining = JESUS_SCRIPTS.length;
    JESUS_SCRIPTS.forEach(function (src) {
      loadScript(src, function () { if (!--remaining) cb(); }, true);
    });
  }

  function jesusFootstepsDataReady() {
    return JESUS_SCRIPTS.every(scriptSettled);
  }

  function ensureGeographyData(cb) {
    var remaining = GEO_SCRIPTS.length;
    GEO_SCRIPTS.forEach(function (src) {
      loadScript(src, function () { if (!--remaining) cb(); }, true);
    });
  }

  function geoDataReady() {
    return GEO_SCRIPTS.every(scriptSettled);
  }

  function ensureWordStudyData(cb) {
    var remaining = WORD_STUDY_SCRIPTS.length;
    WORD_STUDY_SCRIPTS.forEach(function (src) {
      loadScript(src, function () { if (!--remaining) cb(); }, true);
    });
  }

  function wordStudyDataReady() {
    return !!(window.BIBLIA_WORD_STUDIES && window.BIBLIA_WORD_STUDIES.length) || WORD_STUDY_SCRIPTS.every(scriptSettled);
  }

  var _wsIndexCache = { len: -1, byStrong: {} };
  function getWordStudies() {
    if (window.BIBLIA_WORD_STUDIES && window.BIBLIA_WORD_STUDIES.length) {
      return window.BIBLIA_WORD_STUDIES;
    }
    var kb = window.BIBLIA_KNOWLEDGE_BASE;
    return (kb && kb.wordStudies && kb.wordStudies.length) ? kb.wordStudies : [];
  }

  function normalizeStrongCode(raw) {
    if (!raw) return '';
    var s = String(raw).trim().toUpperCase();
    // 若含多碼如 "H3722 / H3727"，取首個有效 Strong 編號
    var m = s.match(/([HG])0*([1-9]\d*[A-Z]?)/);
    if (m) return m[1] + m[2];
    var mNum = s.match(/^0*([1-9]\d*)$/);
    if (mNum) return mNum[1];
    return s;
  }

  function findWordStudyByStrong(code) {
    var norm = normalizeStrongCode(code);
    if (!norm) return null;
    var list = getWordStudies();
    if (_wsIndexCache.len !== list.length) {
      var map = {};
      for (var i = 0; i < list.length; i++) {
        map[list[i].strong] = list[i];
      }
      _wsIndexCache = { len: list.length, byStrong: map };
    }
    return _wsIndexCache.byStrong[norm] || null;
  }

  function normalizeWordSearchText(str) {
    if (!str) return '';
    var s = String(str).toLowerCase();
    try {
      s = s.normalize('NFD').replace(/[\u0300-\u036f\u0591-\u05c7]/g, '');
    } catch (e) {}
    return s;
  }

  function openWordStudyByStrong(strongCode) {
    var norm = normalizeStrongCode(strongCode);
    if (!norm) return;
    clearStrong();
    refState.wordStudyLang = 'all';
    refState.wordStudyCategory = 'all';
    refState.wordStudySearch = norm;
    refState.wordStudyLimit = 36;
    showRef('word_study');
  }

  function ensureRefData(cb) {
    var remaining = REF_SCRIPTS.length;
    REF_SCRIPTS.forEach(function (src) {
      loadScript(src, function () { if (!--remaining) cb(); }, true);
    });
  }

  function refDataReady() {
    return REF_SCRIPTS.every(scriptSettled);
  }

  var searchGen = 0;           // 每次新搜尋 +1，舊搜尋的非同步回呼一律作廢
  var liveSearchTimer = 0;

  /* 邊打邊搜：停手 380~420ms 才搜；單一英文字母太廣（也可能是 Strong 前綴 H/G），等多打一點 */
  function scheduleLiveSearch() {
    clearTimeout(liveSearchTimer);
    var q = el.searchInput ? el.searchInput.value.trim() : '';
    if (!q) {
      runSearch();
      return;
    }
    if (q === searchState.query || /^[a-z]$/i.test(q)) return;
    if (!isSearchWarmed) warmSearchData();
    var delay = /[\u4e00-\u9fa5]/.test(q) ? 400 : 350;
    liveSearchTimer = setTimeout(function () { runSearch({ replace: true }); }, delay);
  }
  var searchState = {
    results: [],
    filteredResults: [],
    activeBookFilter: 'all',
    bookCounts: {},
    otCount: 0,
    ntCount: 0,
    page: 1,
    pageSize: 20,
    query: '',
    cleanQuery: '',
    tokens: [],
    version: 'zh_unv',
    scope: 'all',
    directRef: null,
    isSearching: false
  };

  /* ---------- Strong 反向索引（H / G 分檔，只在 Strong 搜尋時載入） ---------- */
  var strongIdx = { H: null, G: null };

  function strongIndex(lang, data) {   // 由 data/strong_index_<lang>.js 呼叫
    strongIdx[lang] = data;
  }

  function ensureStrongIndex(langs, cb) {
    var remaining = langs.length;
    langs.forEach(function (lang) {
      loadScript('data/strong_index_' + lang + '.js', function () { if (!--remaining) cb(); }, true);
    });
  }

  /* 經節位置以 b*1e6 + c*1e3 + s 編碼並差分儲存，這裡還原成 [書, 章, 節]。 */
  function strongHits(code) {
    var bag = strongIdx[code.charAt(0)];
    var deltas = bag && bag[code];
    if (!deltas) return [];
    var out = new Array(deltas.length);
    var acc = 0;
    for (var i = 0; i < deltas.length; i++) {
      acc += deltas[i];
      out[i] = [Math.floor(acc / 1000000), Math.floor(acc / 1000) % 1000, acc % 1000];
    }
    return out;
  }

  /* ---------- Strong 原文字典 ---------- */
  var strongDictData = { H: null, G: null };
  var strongDictState = { H: 'idle', G: 'idle' };   // idle|loading|ready|failed
  var strongDictWaiting = { H: [], G: [] };

  function strongDict(lang, data) {   // 由 data/strong_dict_<lang>.js 呼叫
    strongDictData[lang] = data;
    strongDictState[lang] = 'ready';
    var waiting = strongDictWaiting[lang];
    strongDictWaiting[lang] = [];
    waiting.forEach(function (fn) { fn(); });
  }

  function dictEntry(code) {
    var lang = code.charAt(0);
    var bag = strongDictData[lang];
    return bag ? bag[code] : null;
  }

  function ensureStrongDict(code, cb) {
    var lang = code.charAt(0) === 'H' ? 'H' : 'G';
    if (strongDictState[lang] === 'ready' || strongDictState[lang] === 'failed') {
      cb(); return;
    }
    strongDictWaiting[lang].push(cb);
    if (strongDictState[lang] === 'loading') return;

    strongDictState[lang] = 'loading';
    var s = document.createElement('script');
    s.src = 'data/strong_dict_' + lang + '.js';
    s.charset = 'utf-8';
    s.onerror = function () {
      strongDictState[lang] = 'failed';
      var waiting = strongDictWaiting[lang];
      strongDictWaiting[lang] = [];
      waiting.forEach(function (fn) { fn(); });
    };
    document.head.appendChild(s);
  }

  var THEMES = {
    light:  { name: '和紙白練', icon: '☀️', color: '#fbf9f5', next: 'sepia' },
    sepia:  { name: '枯茶琥珀', icon: '📜', color: '#f5eedc', next: 'matcha' },
    matcha: { name: '若竹抹茶', icon: '🍵', color: '#edf3ed', next: 'dark' },
    dark:   { name: '藍鼠夜讀', icon: '🌙', color: '#13161c', next: 'oled' },
    oled:   { name: '漆黑墨玄', icon: '🖤', color: '#000000', next: 'light' }
  };

  function applyTheme(themeName) {
    state.theme = themeName || 'light';
    ['light', 'sepia', 'matcha', 'dark', 'oled'].forEach(function (t) {
      document.body.classList.toggle(t, state.theme === t);
      document.documentElement.classList.toggle(t, state.theme === t);
    });

    var meta = document.querySelector('meta[name="theme-color"]:not([media])');
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'theme-color');
      document.head.appendChild(meta);
    }
    var tInfo = THEMES[state.theme] || THEMES.light;
    meta.setAttribute('content', tInfo.color);

    var nextInfo = THEMES[tInfo.next];

    // 更新全域主題切換按鈕文字、圖示與 tooltip
    var themeButtons = [el.themeBtn, el.planThemeBtn, el.refThemeBtn, el.searchThemeBtn].filter(Boolean);
    themeButtons.forEach(function (btn) {
      btn.setAttribute('title', '目前主題：' + tInfo.name + '（點擊切換為 ' + nextInfo.name + '）');
      btn.setAttribute('aria-label', '切換色彩主題（目前：' + tInfo.name + '）');
      btn.textContent = tInfo.icon;
    });

    if (el.mobThemeBtn) {
      el.mobThemeBtn.setAttribute('title', '目前主題：' + tInfo.name + '（點擊切換為 ' + nextInfo.name + '）');
      var mobIcon = el.mobThemeBtn.querySelector('.mob-theme-icon');
      if (mobIcon) mobIcon.textContent = tInfo.icon;
      var mobText = document.getElementById('mobThemeText');
      if (mobText) mobText.textContent = '主題：' + tInfo.name;
    }

    if (el.startDark) {
      el.startDark.checked = state.theme === 'dark' || state.theme === 'oled';
    }

    if (el.startThemeGroup) {
      Array.prototype.forEach.call(el.startThemeGroup.querySelectorAll('.start-chip-btn'), function (btn) {
        btn.classList.toggle('active', btn.getAttribute('data-theme') === state.theme);
      });
    }

    if (el.aaThemeControls) {
      Array.prototype.forEach.call(el.aaThemeControls.querySelectorAll('.aa-theme-card'), function (card) {
        var isAct = card.getAttribute('data-theme') === state.theme;
        card.classList.toggle('active', isAct);
        card.setAttribute('aria-checked', isAct ? 'true' : 'false');
      });
    }
  }

  function prefersDark() {
    try {
      return window.matchMedia &&
             window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch (e) { return false; }
  }

  function defaultSize() {
    var w = window.innerWidth || 1280;
    if (w >= 2560) return 22;
    if (w >= 1920) return 19;
    if (w <= 600) return 17;
    return 18;
  }

  /* ---------- 進入點：由 data/books.js 呼叫 ---------- */
  function books(list) {
    state.index = list;
    list.forEach(function (b) { state.byNo[b.no] = b; });

    var saved = load();
    var isOldDefault = saved && saved.on &&
      saved.on.zh_unv && saved.on.en_kjv && saved.on.es_rvr1909 &&
      saved.on.he_wlc && saved.on.gr_wh &&
      !saved.on.en_web && !saved.on.es_rvc && !saved.on.fr_nbs &&
      !saved.on.ja_jp && !saved.on.ko_kor && !saved.on.vi_vie;

    if (!saved || !saved.on || saved.v !== 2 || isOldDefault) {
      state.on = Object.assign({}, DEFAULTS);
    } else {
      state.on = saved.on;
    }
    state.inter = saved ? !!saved.inter : false;
    state.size = (saved && typeof saved.size === 'number') ? saved.size : defaultSize();
    state.lh = (saved && saved.lh) || 'normal';
    state.font = (saved && saved.font) || 'serif';
    state.theme = (saved && saved.theme) ? saved.theme : ((saved && saved.dark) ? 'dark' : (prefersDark() ? 'dark' : 'light'));
    state.largeVn = saved ? !!saved.largeVn : false;
    state.redLetter = (saved && typeof saved.redLetter === 'boolean') ? saved.redLetter : true;

    state.bookNo = (saved && saved.bookNo) || 1;
    state.chap = (saved && saved.chap) || 1;

    document.body.classList.toggle('tools-open',
      (window.innerWidth || 1280) >= 900 &&
      (!saved || typeof saved.tools !== 'boolean' || saved.tools));
    if (!state.byNo[state.bookNo]) { state.bookNo = 1; state.chap = 1; }

    cacheEls();
    buildStart();
    buildDailyVerseWidget();
    buildQuickNavUI();
    buildVerseActionMenu();
    buildVerseNoteModal();
    buildCompareVerseModal();
    buildAudioPlayer();
    buildStudyCenterUI();
    buildShortcutsGuide();
    buildMobileMenu();
    buildReaderControls();
    buildAppearanceControls();
    buildVersionModal();
    buildSearchControls();
    buildPlanUI();
    buildRefUI();
    setupWorkbench();
    setupFullscreenAndWidescreen();
    initSwipeGesture();
    observeLayout();
    applyAppearance();
    // 先畫首頁但不動網址：否則 #read/書卷/章 會在 handleHash 讀到之前就被清掉，
    // 重新整理或開啟分享連結都只會回到首頁
    var initialHash = window.location.hash;
    showStart({ fromHash: true });
    window.addEventListener('hashchange', handleHash);
    window.addEventListener('popstate', handleHash);
    if (initialHash) handleHash();
  }

  function cacheEls() {
    [
      'startView', 'readerView', 'planView', 'refView', 'searchView', 'searchBar', 'otBook', 'otChap', 'ntBook', 'ntChap',
      'startVersions', 'startInter', 'startDark', 'bookSelect', 'chapSelect',
      'reader', 'readerBar', 'versionBox', 'origVersionBox', 'interlinearChk', 'strongPanel', 'strongOverlay',
      'strongNum', 'strongMeta', 'strongHits', 'strongOrig', 'strongDict', 'strongCopyBtn', 'strongMorphBox', 'strongLexiconBox',
      'strongSearchBtn', 'strongEngBtn', 'startSearchBtn', 'searchBarBtn',
      'searchHomeBtn', 'searchReaderBtn', 'searchPlanBtn', 'searchRefBtn', 'searchThemeBtn',
      'searchInput', 'searchClearBtn', 'searchExecBtn', 'searchVersionSelect', 'searchScopeSelect',
      'searchPageSizeSelect', 'searchPresetTags', 'searchHistoryBox', 'searchHistoryList', 'searchClearHistoryBtn',
      'searchStatsCard', 'searchSummary',
      'searchProgressWrap', 'searchProgressFill', 'searchProgressText',
      'searchBookFilterRow', 'searchBookPills',
      'searchPaginationTop', 'searchPageInfoTop', 'searchPaginationControlsTop',
      'searchResults',
      'searchPaginationBottom', 'searchPageInfoBottom', 'searchPaginationControlsBottom',
      'searchScrollTopBtn', 'planSearchNavBtn', 'refSearchNavBtn',
      'startPlanBtn', 'readerPlanBtn', 'planHomeBtn', 'planReaderBtn', 'planJumpTodayBtn',
      'planPrintBtn', 'planSchedulePageBtn', 'planBadgeType', 'planStatsUnread',
      'planMonthMetricBox', 'planMonthTitle', 'planMonthPercent', 'planMonthProgressBar', 'planMonthProgressFill', 'planMonthCount', 'planMonthUnread',
      'planQuarterMetricBox', 'planQuarterTitle', 'planQuarterPercent', 'planQuarterProgressBar', 'planQuarterProgressFill', 'planQuarterCount', 'planQuarterUnread',
      'planQuarterBreakdown', 'planQuarterBreakdownGrid',
      'planModeTableBtn', 'planModeCardsBtn',
      'planStatusAllBtn', 'planStatusUnreadBtn', 'planStatusReadBtn', 'pillUnreadCount', 'pillReadCount',
      'planSectionHeader', 'planSectionTitle', 'planSectionSubtitle', 'planSectionQuickStats',
      'planThemeBtn', 'planStatsPercent', 'planProgressFill', 'planProgressBar',
      'planStatsCount', 'planStreakBadge', 'planMarkTodayBtn', 'planMonthTabs', 'planWeekSelect',
      'planSearchInput', 'planList', 'startPlanTodayBox', 'startPlanDate',
      'planSwitch', 'planTitle', 'planSubtitle', 'planSource', 'planHeadTitle',
      'startRefBtn', 'startTutorialBtn', 'readerRefBtn', 'planRefBtn', 'refHomeBtn', 'refReaderBtn',
      'refPlanBtn', 'refThemeBtn', 'refNavTabs', 'refPanelSu101', 'refPanelIntros',
      'refPanelBookStudy', 'refPanelOtSurvey', 'refPanelNtSurvey', 'refPanelJesusFootsteps',
      'refPanelProphecy', 'refPanelGeography', 'refPanelEraEconomy', 'refPanelCharacters', 'refPanelWordStudy',
      'refPanelApologetics', 'refPanelCovenantsCreeds', 'refWidescreenBtn', 'refMain',
      'refPanelRevStudy', 'refPanelTimeline', 'refPanelReaderGuide', 'refPanelHermeneutics', 'refPanelLearning',
      'startDailyVerseCard', 'dailyVerseTheme', 'dailyVerseShuffleBtn', 'dailyVerseText',
      'dailyVerseEn', 'dailyVerseOrig', 'dailyVerseRef', 'dailyVerseCopyBtn', 'dailyVerseShareBtn', 'dailyVerseReadBtn',
      'startQuickNavBtn', 'quickNavBtn', 'quickNavBtnText', 'quickNavModal', 'quickNavOverlay',
      'quickNavCloseBtn', 'quickNavSearchInput', 'quickNavBooksPanel', 'quickNavTestamentTabs',
      'quickNavCategoryPills', 'quickNavBooksGrid', 'quickNavChapsPanel', 'quickNavBackBtn',
      'quickSelectedBookTitle', 'quickNavChapsGrid',
      'verseActionMenu', 'vamRefTitle', 'vamCloseBtn', 'vamCopyBtn', 'vamCompareBtn',
      'vamBookmarkBtn', 'vamNoteBtn', 'vamShareBtn', 'vamAudioBtn', 'vamHighlighterColors',
      'verseNoteModal', 'noteOverlay', 'noteModalTitle', 'noteModalVerseText', 'noteCloseBtn',
      'noteInput', 'notePresetTags', 'noteTagsInput', 'noteDeleteBtn', 'noteCancelBtn', 'noteSaveBtn',
      'compareVerseModal', 'compareOverlay', 'compareVerseTitle', 'compareCopyAllBtn',
      'compareCloseBtn', 'compareVerseList',
      'studyCenterModal', 'studyOverlay', 'studyCloseBtn', 'studyNavTabs', 'studyPanelHistory',
      'studyPanelBookmarks', 'studyPanelHighlights', 'studyPanelBackup', 'studyHistoryList',
      'studyBookmarksList', 'studyHighlightsList', 'bookmarksCountText', 'studyBookmarkSearch', 'studyTagFilterRow',
      'studyHlFilterPills', 'clearHistoryBtn', 'exportBackupBtn', 'importBackupInput', 'backupStatusMsg',
      'startStudyCenterBtn', 'readerStudyBtn',
      'audioControlBar', 'audioStatusDot', 'audioProgressLabel', 'audioModeBadge',
      'audioPrevChapBtn', 'audioRewind10Btn', 'audioToggleBtn', 'audioForward10Btn',
      'audioNextChapBtn', 'audioStopBtn', 'audioCurrentTime', 'audioSeekBar',
      'audioSeekProgress', 'audioDuration', 'audioVersionSelect', 'audioSpeedSelect',
      'audioAutoNextCheck', 'audioDownloadLink', 'audioCloseBtn', 'audioPlayBtn',
      'refPanelAudio',
      'shortcutsModal', 'shortcutsOverlay', 'shortcutsCloseBtn', 'shortcutsBtn',
      'toolsBtn', 'barTools', 'sizeVal', 'pager', 'pagerPrev', 'pagerNext', 'pagerLoc',
      'workbenchToggleBtn', 'fullscreenToggleBtn', 'readerMainWrap', 'readerStudyWorkbench',
      'wbBookLabel', 'wbWidescreenBtn', 'wbCloseBtn', 'workbenchTabs', 'workbenchBody',
      'readerAaBtn', 'openAaModalBtn', 'pagerAaBtn', 'zenBtn', 'pagerZenBtn', 'readingProgressBar', 'readingProgressFill',
      'versionModalBtn', 'versionBadgeCount', 'versionModal', 'versionOverlay', 'versionCloseBtn',
      'versionConfirmBtn', 'versionCountSummary', 'modalInterlinearChk', 'versionPresetGrid',
      'versionGroupZh', 'versionGroupEn', 'versionGroupWorld', 'versionGroupOrig',
      'appearanceModal', 'appearanceOverlay',
      'appearanceCloseBtn', 'aaSizeText', 'aaFontSlider', 'aaFontDown', 'aaFontUp',
      'aaLhControls', 'aaFontControls', 'aaThemeControls', 'aaInterlinearSwitch', 'aaRedLetterSwitch', 'aaLargeVnSwitch',
      'mobileMenuBtn', 'mobileMenuModal', 'mobileMenuOverlay', 'mobileMenuCloseBtn',
      'mobSearchBtn', 'mobStudyBtn', 'mobPlanBtn', 'mobRefBtn', 'mobAudioBtn', 'mobVersionBtn', 'mobWorkbenchBtn', 'mobFullscreenBtn', 'mobZenBtn', 'mobAaBtn', 'mobThemeBtn', 'mobHomeBtn',
      'startThemeGroup', 'startSizeGroup', 'themeBtn'
    ].forEach(function (id) { el[id] = document.getElementById(id); });
  }

  /* ---------- 版面度量 ---------- */
  var layoutTimer = 0, lastReaderW = -1, lastBarH = -1;

  function measureLayout() {
    clearTimeout(layoutTimer);
    layoutTimer = 0;

    if (el.readerBar) {
      var h = Math.round(el.readerBar.getBoundingClientRect().height);
      if (h > 0 && h !== lastBarH) {
        lastBarH = h;
        document.documentElement.style.setProperty('--bar-h', h + 'px');
      }
    }
    var w = el.reader ? el.reader.clientWidth : 0;
    if (w !== lastReaderW) { lastReaderW = w; colLayout(); }
  }

  function scheduleLayout() {
    if (layoutTimer) return;
    layoutTimer = setTimeout(measureLayout, 16);
  }

  function setToolsOpen(open) {
    document.body.classList.toggle('tools-open', !!open);
    if (el.toolsBtn) el.toolsBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    measureLayout();
  }

  function observeLayout() {
    if (window.ResizeObserver) {
      var ro = new ResizeObserver(scheduleLayout);
      if (el.readerBar) ro.observe(el.readerBar);
      if (el.reader) ro.observe(el.reader);
    }
    window.addEventListener('resize', scheduleLayout);
    window.addEventListener('orientationchange', scheduleLayout);
    measureLayout();
  }

  function colLayout() {
    if (!el.reader) return;
    var total = activeVersions().length;
    if (!total) return;

    var w = el.reader.clientWidth || document.documentElement.clientWidth || 1280;
    var cssMin = parseInt(getComputedStyle(document.documentElement)
                            .getPropertyValue('--col-min'), 10) || 300;
    var min = Math.round(cssMin * (state.size / 18));
    var gap = w < 600 ? 14 : 24;

    var fit = Math.max(1, Math.floor((w + gap) / (min + gap)));
    if (w < 560) fit = 1;                 // 手機直式一律單欄

    var rows = Math.ceil(total / Math.min(total, fit));
    var n = Math.ceil(total / rows);

    el.reader.style.setProperty('--cols', n);
    el.reader.classList.toggle('wrapped', n < total);
  }

  /* ---------- 初始介面 ---------- */
  function fillBookSelect(sel, from, to) {
    sel.innerHTML = '';
    state.index.forEach(function (b) {
      if (b.no < from || b.no > to) return;
      var o = document.createElement('option');
      o.value = b.no;
      o.textContent = b.zh;
      sel.appendChild(o);
    });
  }

  function fillChapSelect(sel, nch, labelled) {
    sel.innerHTML = '';
    for (var i = 1; i <= nch; i++) {
      var o = document.createElement('option');
      o.value = i;
      o.textContent = labelled ? ('第 ' + i + ' 章') : i;
      sel.appendChild(o);
    }
  }

  function buildStart() {
    fillBookSelect(el.otBook, 1, FIRST_NT - 1);
    fillBookSelect(el.ntBook, FIRST_NT, 66);

    function bind(bookSel, chapSel, goBtn) {
      function refresh() {
        var meta = state.byNo[parseInt(bookSel.value, 10)];
        fillChapSelect(chapSel, meta ? meta.nch : 1, true);
      }
      bookSel.addEventListener('change', refresh);
      goBtn.addEventListener('click', function () {
        showReader(parseInt(bookSel.value, 10), parseInt(chapSel.value, 10));
      });
      refresh();
    }
    bind(el.otBook, el.otChap, document.getElementById('otGo'));
    bind(el.ntBook, el.ntChap, document.getElementById('ntGo'));

    VERSIONS.forEach(function (v) {
      var lab = document.createElement('label');
      lab.className = 'pick-opt';
      var box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = !!state.on[v.key];
      box.addEventListener('change', function () {
        state.on[v.key] = box.checked;
        syncVersions();
        save();
        if (!el.readerView.hidden) render();
      });
      lab.appendChild(box);
      var t = document.createElement('span');
      t.textContent = v.full;
      lab.appendChild(t);
      lab.setAttribute('data-v', v.key);
      el.startVersions.appendChild(lab);
    });

    el.startInter.checked = state.inter;
    el.startInter.addEventListener('change', function () {
      state.inter = el.startInter.checked;
      syncVersions();
      save();
      if (!el.readerView.hidden) render();
    });

    el.startDark.checked = state.theme === 'dark' || state.theme === 'oled';
    el.startDark.addEventListener('change', function () {
      applyTheme(el.startDark.checked ? 'dark' : 'light');
      syncVersions();
      save();
    });

    if (el.startThemeGroup) {
      Array.prototype.forEach.call(el.startThemeGroup.querySelectorAll('.start-chip-btn'), function (btn) {
        btn.addEventListener('click', function () {
          var t = btn.getAttribute('data-theme');
          if (t) {
            applyTheme(t);
            syncVersions();
            save();
            showToast('已切換主題：' + (THEMES[t] ? THEMES[t].name : t));
          }
        });
      });
    }

    if (el.startSizeGroup) {
      Array.prototype.forEach.call(el.startSizeGroup.querySelectorAll('.start-chip-btn'), function (btn) {
        btn.addEventListener('click', function () {
          var sz = parseInt(btn.getAttribute('data-size'), 10);
          if (sz) {
            state.size = sz;
            updateAaUI();
            applyAppearance();
            save();
            showToast('字體大小：' + sz + 'px');
          }
        });
      });
    }

    if (el.startQuickNavBtn) el.startQuickNavBtn.addEventListener('click', openQuickNav);
    if (el.startStudyCenterBtn) el.startStudyCenterBtn.addEventListener('click', openStudyCenter);
  }

  function syncVersions() {
    if (el.startVersions) {
      Array.prototype.forEach.call(
        el.startVersions.querySelectorAll('label'), function (lab) {
          var k = lab.getAttribute('data-v');
          lab.querySelector('input').checked = !!state.on[k];
        });
    }
    var readerVersionLabels = [];
    if (el.versionBox) readerVersionLabels = readerVersionLabels.concat(Array.prototype.slice.call(el.versionBox.querySelectorAll('label')));
    if (el.origVersionBox) readerVersionLabels = readerVersionLabels.concat(Array.prototype.slice.call(el.origVersionBox.querySelectorAll('label')));
    readerVersionLabels.forEach(function (lab) {
      var k = lab.getAttribute('data-v');
      lab.querySelector('input').checked = !!state.on[k];
      lab.classList.toggle('on', !!state.on[k]);
    });
    if (el.startInter) el.startInter.checked = state.inter;
    if (el.interlinearChk) el.interlinearChk.checked = state.inter;
    if (el.aaInterlinearSwitch) el.aaInterlinearSwitch.checked = state.inter;
    if (el.modalInterlinearChk) el.modalInterlinearChk.checked = state.inter;
    if (el.startDark) el.startDark.checked = state.theme === 'dark' || state.theme === 'oled';

    if (el.startThemeGroup) {
      Array.prototype.forEach.call(el.startThemeGroup.querySelectorAll('.start-chip-btn'), function (btn) {
        btn.classList.toggle('active', btn.getAttribute('data-theme') === state.theme);
      });
    }
    if (el.startSizeGroup) {
      Array.prototype.forEach.call(el.startSizeGroup.querySelectorAll('.start-chip-btn'), function (btn) {
        var sz = parseInt(btn.getAttribute('data-size'), 10);
        btn.classList.toggle('active', sz === state.size);
      });
    }

    // 同步版本抽屜 (Version Modal)
    if (el.versionModal) {
      var modalCards = el.versionModal.querySelectorAll('.version-card');
      Array.prototype.forEach.call(modalCards, function (card) {
        var k = card.getAttribute('data-v');
        var input = card.querySelector('input');
        if (input) input.checked = !!state.on[k];
        card.classList.toggle('active', !!state.on[k]);
      });

      var activeCount = activeVersions().length;
      if (el.versionCountSummary) {
        el.versionCountSummary.textContent = '已選取 ' + activeCount + ' 款譯本並排閱讀';
      }
      if (el.versionBadgeCount) {
        el.versionBadgeCount.textContent = activeCount;
      }

      // 同步預設按鈕 active 樣式
      if (el.versionPresetGrid) {
        var isOnlyUnv = state.on.zh_unv && !VERSIONS.some(function (v) { return v.key !== 'zh_unv' && state.on[v.key]; });
        var isZhEn = state.on.zh_unv && state.on.en_kjv && !VERSIONS.some(function (v) { return v.key !== 'zh_unv' && v.key !== 'en_kjv' && state.on[v.key]; });
        var isZhOrig = state.on.zh_unv && state.on.he_wlc && state.on.gr_wh && !VERSIONS.some(function (v) { return v.key !== 'zh_unv' && !v.orig && state.on[v.key]; });
        var isZhEnOrig = state.on.zh_unv && state.on.en_kjv && state.on.he_wlc && state.on.gr_wh && !VERSIONS.some(function (v) { return v.key !== 'zh_unv' && v.key !== 'en_kjv' && !v.orig && state.on[v.key]; });
        var isAll = VERSIONS.every(function (v) { return !!state.on[v.key]; });

        Array.prototype.forEach.call(el.versionPresetGrid.querySelectorAll('.version-preset-chip'), function (btn) {
          var p = btn.getAttribute('data-preset');
          btn.classList.toggle('active',
            (p === 'unv' && isOnlyUnv) ||
            (p === 'zh_en' && isZhEn) ||
            (p === 'zh_orig' && isZhOrig) ||
            (p === 'zh_en_orig' && isZhEnOrig) ||
            (p === 'all' && isAll)
          );
        });
      }
    }
  }

  /* ---------- 每日精選金句卡片邏輯 ---------- */
  var currentGoldenVerseIdx = 0;

  function buildDailyVerseWidget() {
    var verses = window.BIBLIA_GOLDEN_VERSES || [];
    if (!verses.length) return;

    var dayOfYear = Math.floor((new Date() - new Date(new Date().getFullYear(), 0, 0)) / 1000 / 60 / 60 / 24);
    currentGoldenVerseIdx = dayOfYear % verses.length;
    renderDailyVerseWidget();

    if (el.dailyVerseShuffleBtn) {
      el.dailyVerseShuffleBtn.addEventListener('click', function () {
        currentGoldenVerseIdx = Math.floor(Math.random() * verses.length);
        renderDailyVerseWidget();
      });
    }

    if (el.dailyVerseCopyBtn) {
      el.dailyVerseCopyBtn.addEventListener('click', function () {
        var gv = verses[currentGoldenVerseIdx];
        if (!gv) return;
        var copyText = '【Biblia 每日經文手籤】\n「' + gv.zh + '」\n' + (gv.en ? gv.en + '\n' : '') + (gv.orig ? gv.orig + '\n' : '') + '—— ' + gv.ref;
        navigator.clipboard.writeText(copyText).then(function () {
          showToast('已複製每日經文手籤 📋');
        });
      });
    }

    if (el.dailyVerseShareBtn) {
      el.dailyVerseShareBtn.addEventListener('click', function () {
        var gv = verses[currentGoldenVerseIdx];
        if (!gv) return;
        var shareText = '【Biblia 每日經文手籤】\n「' + gv.zh + '」\n' + (gv.en ? gv.en + '\n' : '') + '—— ' + gv.ref + '\n' + window.location.href;
        if (navigator.share) {
          navigator.share({
            title: 'Biblia 每日金句 — ' + gv.ref,
            text: shareText,
            url: window.location.href
          }).catch(function () {});
        } else {
          navigator.clipboard.writeText(shareText).then(function () {
            showToast('已複製每日金句手籤 📋');
          });
        }
      });
    }

    if (el.dailyVerseReadBtn) {
      el.dailyVerseReadBtn.addEventListener('click', function () {
        var gv = verses[currentGoldenVerseIdx];
        if (gv) jumpToVerse(gv.bookNo, gv.chap, gv.sec);
      });
    }
  }

  function renderDailyVerseWidget() {
    var verses = window.BIBLIA_GOLDEN_VERSES || [];
    if (!verses.length) return;
    var gv = verses[currentGoldenVerseIdx];
    if (!gv) return;

    if (el.dailyVerseTheme) el.dailyVerseTheme.textContent = gv.theme || '靈修金句';
    if (el.dailyVerseText) el.dailyVerseText.textContent = '「' + gv.zh + '」';
    if (el.dailyVerseEn) el.dailyVerseEn.textContent = gv.en || '';
    if (el.dailyVerseRef) el.dailyVerseRef.textContent = gv.ref;
  }

  /* ---------- 極速選卷選章導航盤 (Quick Nav Modal) ---------- */
  var quickNavState = {
    testament: 'OT',
    category: 'all',
    search: '',
    selectedBook: null
  };

  function getBookCategory(b) {
    var n = b.no;
    if (n >= 1 && n <= 5) return '律法書';
    if (n >= 6 && n <= 17) return '歷史書';
    if (n >= 18 && n <= 22) return '詩歌智慧書';
    if (n >= 23 && n <= 27) return '大先知書';
    if (n >= 28 && n <= 39) return '小先知書';
    if (n >= 40 && n <= 44) return '福音書與歷史';
    if (n >= 45 && n <= 57) return '保羅書信';
    if (n >= 58 && n <= 66) return '普通書信與啟示';
    return '其他';
  }

  function buildQuickNavUI() {
    if (el.quickNavBtn) el.quickNavBtn.addEventListener('click', openQuickNav);
    if (el.quickNavCloseBtn) el.quickNavCloseBtn.addEventListener('click', closeQuickNav);
    if (el.quickNavOverlay) el.quickNavOverlay.addEventListener('click', closeQuickNav);

    if (el.quickNavTestamentTabs) {
      el.quickNavTestamentTabs.querySelectorAll('.quick-tab-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          quickNavState.testament = btn.getAttribute('data-testament');
          quickNavState.category = 'all';
          renderQuickNav();
        });
      });
    }

    if (el.quickNavSearchInput) {
      el.quickNavSearchInput.addEventListener('input', function () {
        quickNavState.search = el.quickNavSearchInput.value.trim();
        renderQuickNav();
      });
    }

    if (el.quickNavBackBtn) {
      el.quickNavBackBtn.addEventListener('click', function () {
        if (el.quickNavChapsPanel) el.quickNavChapsPanel.hidden = true;
        if (el.quickNavBooksPanel) el.quickNavBooksPanel.hidden = false;
        quickNavState.selectedBook = null;
      });
    }
  }

  function openQuickNav() {
    if (!el.quickNavModal) return;
    var meta = state.byNo[state.bookNo];
    quickNavState.testament = meta && meta.no >= FIRST_NT ? 'NT' : 'OT';
    quickNavState.category = 'all';
    quickNavState.search = '';
    quickNavState.selectedBook = null;

    if (el.quickNavSearchInput) el.quickNavSearchInput.value = '';
    if (el.quickNavChapsPanel) el.quickNavChapsPanel.hidden = true;
    if (el.quickNavBooksPanel) el.quickNavBooksPanel.hidden = false;

    renderQuickNav();
    el.quickNavModal.hidden = false;
    setTimeout(function () {
      if (el.quickNavSearchInput) el.quickNavSearchInput.focus();
    }, 100);
  }

  function closeQuickNav() {
    if (el.quickNavModal) el.quickNavModal.hidden = true;
  }

  function renderQuickNav() {
    if (!el.quickNavBooksGrid) return;

    if (el.quickNavTestamentTabs) {
      el.quickNavTestamentTabs.querySelectorAll('.quick-tab-btn').forEach(function (btn) {
        var isAct = btn.getAttribute('data-testament') === quickNavState.testament;
        btn.classList.toggle('active', isAct);
        btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
      });
    }

    // 分類 Pills
    var otCategories = ['all', '律法書', '歷史書', '詩歌智慧書', '大先知書', '小先知書'];
    var ntCategories = ['all', '福音書與歷史', '保羅書信', '普通書信與啟示'];
    var categories = quickNavState.testament === 'OT' ? otCategories : ntCategories;

    if (el.quickNavCategoryPills) {
      var pillsHtml = '';
      categories.forEach(function (cat) {
        var label = cat === 'all' ? '全部' : cat;
        var actCls = quickNavState.category === cat ? 'active' : '';
        pillsHtml += '<button type="button" class="quick-cat-btn ' + actCls + '" data-cat="' + escapeHtml(cat) + '">' + escapeHtml(label) + '</button>';
      });
      el.quickNavCategoryPills.innerHTML = pillsHtml;

      el.quickNavCategoryPills.querySelectorAll('.quick-cat-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          quickNavState.category = btn.getAttribute('data-cat');
          renderQuickNav();
        });
      });
    }

    // 過濾書卷
    var isNT = quickNavState.testament === 'NT';
    var filteredBooks = state.index.filter(function (b) {
      if (isNT && b.no < FIRST_NT) return false;
      if (!isNT && b.no >= FIRST_NT) return false;
      if (quickNavState.category !== 'all' && getBookCategory(b) !== quickNavState.category) return false;

      if (quickNavState.search) {
        var q = quickNavState.search.toLowerCase();
        var mZh = (b.zh || '').toLowerCase().indexOf(q) !== -1;
        var mEn = (b.en || '').toLowerCase().indexOf(q) !== -1;
        var mAb = (b.ab || '').toLowerCase().indexOf(q) !== -1;
        var mDir = (b.dir || '').toLowerCase().indexOf(q) !== -1;
        if (!mZh && !mEn && !mAb && !mDir) return false;
      }
      return true;
    });

    var booksHtml = '';
    filteredBooks.forEach(function (b) {
      var isCurrent = b.no === state.bookNo;
      booksHtml += '<button type="button" class="quick-book-btn ' + (isCurrent ? 'current' : '') + '" data-bookno="' + b.no + '">' +
        '<span class="qb-zh">' + escapeHtml(b.zh) + '</span>' +
        '<span class="qb-sub">' + escapeHtml(b.en || '') + ' (' + b.nch + '章)</span>' +
      '</button>';
    });

    el.quickNavBooksGrid.innerHTML = booksHtml || '<p class="placeholder">查無符合的書卷</p>';

    el.quickNavBooksGrid.querySelectorAll('.quick-book-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var bNo = parseInt(btn.getAttribute('data-bookno'), 10);
        openQuickChaps(bNo);
      });
    });
  }

  function openQuickChaps(bNo) {
    var bMeta = state.byNo[bNo];
    if (!bMeta) return;
    quickNavState.selectedBook = bMeta;

    if (el.quickSelectedBookTitle) {
      el.quickSelectedBookTitle.textContent = bMeta.zh + ' (' + bMeta.en + ' · 共 ' + bMeta.nch + ' 章)';
    }

    var chapsHtml = '';
    for (var c = 1; c <= bMeta.nch; c++) {
      var isCurrent = (bNo === state.bookNo && c === state.chap);
      chapsHtml += '<button type="button" class="quick-chap-btn ' + (isCurrent ? 'current' : '') + '" data-chap="' + c + '">' + c + '</button>';
    }
    el.quickNavChapsGrid.innerHTML = chapsHtml;

    el.quickNavChapsGrid.querySelectorAll('.quick-chap-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var ch = parseInt(btn.getAttribute('data-chap'), 10);
        closeQuickNav();
        go(bNo, ch);
      });
    });

    if (el.quickNavBooksPanel) el.quickNavBooksPanel.hidden = true;
    if (el.quickNavChapsPanel) el.quickNavChapsPanel.hidden = false;
  }

  /* ---------- 經文深度互動工具箱 (Verse Action Menu) ---------- */
  var activeVerseCtx = null;

  function buildVerseActionMenu() {
    if (el.vamCloseBtn) el.vamCloseBtn.addEventListener('click', closeVerseActionMenu);

    if (el.vamCopyBtn) {
      el.vamCopyBtn.addEventListener('click', function () {
        if (!activeVerseCtx) return;
        copyVerseText(activeVerseCtx.bookNo, activeVerseCtx.chap, activeVerseCtx.sec);
        closeVerseActionMenu();
      });
    }

    if (el.vamCompareBtn) {
      el.vamCompareBtn.addEventListener('click', function () {
        if (!activeVerseCtx) return;
        var ctx = activeVerseCtx;
        closeVerseActionMenu();
        openCompareVerseModal(ctx.bookNo, ctx.chap, ctx.sec);
      });
    }

    if (el.vamBookmarkBtn) {
      el.vamBookmarkBtn.addEventListener('click', function () {
        if (!activeVerseCtx) return;
        toggleVerseBookmark(activeVerseCtx.bookNo, activeVerseCtx.chap, activeVerseCtx.sec);
        closeVerseActionMenu();
      });
    }

    if (el.vamNoteBtn) {
      el.vamNoteBtn.addEventListener('click', function () {
        if (!activeVerseCtx) return;
        var ctx = activeVerseCtx;
        closeVerseActionMenu();
        openVerseNoteModal(ctx.bookNo, ctx.chap, ctx.sec);
      });
    }

    if (el.vamShareBtn) {
      el.vamShareBtn.addEventListener('click', function () {
        if (!activeVerseCtx) return;
        shareVerseText(activeVerseCtx.bookNo, activeVerseCtx.chap, activeVerseCtx.sec);
        closeVerseActionMenu();
      });
    }

    if (el.vamAudioBtn) {
      el.vamAudioBtn.addEventListener('click', function () {
        if (!activeVerseCtx) return;
        var sec = activeVerseCtx.sec;
        closeVerseActionMenu();
        startAudio(state.bookNo, state.chap, sec);
      });
    }

    if (el.vamHighlighterColors) {
      el.vamHighlighterColors.querySelectorAll('.vam-color-dot').forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (!activeVerseCtx) return;
          var color = btn.getAttribute('data-hl');
          setVerseHighlight(activeVerseCtx.bookNo, activeVerseCtx.chap, activeVerseCtx.sec, color);
          closeVerseActionMenu();
        });
      });
    }

    document.addEventListener('click', function (e) {
      if (el.verseActionMenu && !el.verseActionMenu.hidden) {
        if (!el.verseActionMenu.contains(e.target) && !e.target.classList.contains('vn')) {
          closeVerseActionMenu();
        }
      }
    });
  }

  function openVerseActionMenu(bNo, chap, sec, anchorEl) {
    activeVerseCtx = { bookNo: bNo, chap: chap, sec: sec, anchor: anchorEl };
    var bMeta = state.byNo[bNo];
    if (el.vamRefTitle) {
      el.vamRefTitle.textContent = (bMeta ? bMeta.zh : '') + ' ' + chap + ':' + sec;
    }

    var key = bNo + ':' + chap + ':' + sec;
    var isBookmarked = !!bookmarks[key];
    if (el.vamBookmarkBtn) {
      el.vamBookmarkBtn.innerHTML = isBookmarked
        ? '<span aria-hidden="true">★</span> 移除書籤'
        : '<span aria-hidden="true">🔖</span> 加入書籤';
    }

    el.verseActionMenu.hidden = false;

    // 計算定位
    var rect = anchorEl.getBoundingClientRect();
    var top = window.scrollY + rect.bottom + 6;
    var left = window.scrollX + rect.left;
    var maxLeft = window.innerWidth - 320;
    if (left > maxLeft) left = maxLeft;
    if (left < 10) left = 10;

    el.verseActionMenu.style.top = top + 'px';
    el.verseActionMenu.style.left = left + 'px';
  }

  function closeVerseActionMenu() {
    if (el.verseActionMenu) el.verseActionMenu.hidden = true;
    activeVerseCtx = null;
  }

  function shareVerseText(bNo, chap, sec) {
    var bMeta = state.byNo[bNo];
    var data = state.cache[bNo];
    if (!bMeta || !data) return;

    var chapter = data.ch.find(function (c) { return c.c === chap; });
    var verse = chapter ? chapter.v.find(function (v) { return v.s === sec; }) : null;
    if (!verse) return;

    var zhText = (verse.t && verse.t.zh_unv) || '';
    var kjvText = (verse.t && verse.t.en_kjv) || '';
    var shareText = '「' + zhText + '」（' + bMeta.zh + ' ' + chap + ':' + sec + ' 和合本）' +
      (kjvText ? '\n' + kjvText + ' (KJV)' : '') + '\n' + window.location.href;

    if (navigator.share) {
      navigator.share({
        title: (bMeta ? bMeta.zh : '') + ' ' + chap + ':' + sec + ' — Biblia',
        text: shareText,
        url: window.location.href
      }).catch(function () {});
    } else {
      navigator.clipboard.writeText(shareText).then(function () {
        showToast('已複製經文與連結至剪貼簿 📋');
      });
    }
  }

  function copyVerseText(bNo, chap, sec) {
    var bMeta = state.byNo[bNo];
    var data = state.cache[bNo];
    if (!bMeta || !data) return;

    var chapter = data.ch.find(function (c) { return c.c === chap; });
    var verse = chapter ? chapter.v.find(function (v) { return v.s === sec; }) : null;
    if (!verse) return;

    var zhText = (verse.t && verse.t.zh_unv) || '';
    var kjvText = (verse.t && verse.t.en_kjv) || '';
    var textToCopy = '「' + zhText + '」（' + bMeta.zh + ' ' + chap + ':' + sec + ' 和合本）' +
      (kjvText ? '\n' + kjvText + ' (KJV)' : '');

    navigator.clipboard.writeText(textToCopy).then(function () {
      showToast('已複製 ' + bMeta.zh + ' ' + chap + ':' + sec + ' 經文 📋');
    });
  }

  function toggleVerseBookmark(bNo, chap, sec) {
    var bMeta = state.byNo[bNo];
    var key = bNo + ':' + chap + ':' + sec;

    if (bookmarks[key]) {
      delete bookmarks[key];
      saveUserAsset('biblia_bookmarks', bookmarks);
      showToast('已自書籤移除 ✕');
    } else {
      var data = state.cache[bNo];
      var ch = data ? data.ch.find(function (c) { return c.c === chap; }) : null;
      var v = ch ? ch.v.find(function (item) { return item.s === sec; }) : null;
      var text = (v && v.t && v.t.zh_unv) || '';

      var now = new Date();
      var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
      var dateStr = (now.getMonth() + 1) + '/' + pad(now.getDate()) + ' ' + now.getHours() + ':' + pad(now.getMinutes());

      bookmarks[key] = {
        bookNo: bNo,
        chap: chap,
        sec: sec,
        bookZh: bMeta ? bMeta.zh : '',
        text: text,
        time: dateStr,
        note: '',
        tags: []
      };
      saveUserAsset('biblia_bookmarks', bookmarks);
      showToast('已加入書籤 🔖');
    }
    render();
  }

  /* ---------- 經文靈修筆記彈窗 (Verse Note Modal) ---------- */
  var activeNoteCtx = null;

  function buildVerseNoteModal() {
    if (el.noteCloseBtn) el.noteCloseBtn.addEventListener('click', closeVerseNoteModal);
    if (el.noteCancelBtn) el.noteCancelBtn.addEventListener('click', closeVerseNoteModal);
    if (el.noteOverlay) el.noteOverlay.addEventListener('click', closeVerseNoteModal);

    if (el.notePresetTags) {
      el.notePresetTags.querySelectorAll('.note-tag-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var tag = btn.getAttribute('data-tag');
          if (!el.noteTagsInput) return;
          var cur = el.noteTagsInput.value.trim();
          if (cur.indexOf(tag) === -1) {
            el.noteTagsInput.value = cur ? (cur + ' ' + tag) : tag;
          }
        });
      });
    }

    if (el.noteSaveBtn) {
      el.noteSaveBtn.addEventListener('click', function () {
        if (!activeNoteCtx) return;
        saveVerseNote(activeNoteCtx.bookNo, activeNoteCtx.chap, activeNoteCtx.sec);
        closeVerseNoteModal();
      });
    }

    if (el.noteDeleteBtn) {
      el.noteDeleteBtn.addEventListener('click', function () {
        if (!activeNoteCtx) return;
        deleteVerseNote(activeNoteCtx.bookNo, activeNoteCtx.chap, activeNoteCtx.sec);
        closeVerseNoteModal();
      });
    }
  }

  function openVerseNoteModal(bNo, chap, sec) {
    activeNoteCtx = { bookNo: bNo, chap: chap, sec: sec };
    var bMeta = state.byNo[bNo];
    var data = state.cache[bNo];
    var chapter = data ? data.ch.find(function (c) { return c.c === chap; }) : null;
    var verse = chapter ? chapter.v.find(function (v) { return v.s === sec; }) : null;
    var vText = (verse && verse.t && verse.t.zh_unv) || '';

    if (el.noteModalTitle) {
      el.noteModalTitle.textContent = (bMeta ? bMeta.zh : '') + ' ' + chap + ':' + sec + ' 靈修筆記';
    }
    if (el.noteModalVerseText) {
      el.noteModalVerseText.textContent = vText ? ('「' + vText + '」') : '';
    }

    var key = bNo + ':' + chap + ':' + sec;
    var bm = bookmarks[key];
    if (el.noteInput) el.noteInput.value = (bm && bm.note) ? bm.note : '';
    if (el.noteTagsInput) el.noteTagsInput.value = (bm && bm.tags) ? bm.tags.join(' ') : '';
    if (el.noteDeleteBtn) el.noteDeleteBtn.hidden = !(bm && (bm.note || (bm.tags && bm.tags.length)));

    if (el.verseNoteModal) el.verseNoteModal.hidden = false;
    if (el.noteInput) el.noteInput.focus();
  }

  function closeVerseNoteModal() {
    if (el.verseNoteModal) el.verseNoteModal.hidden = true;
    activeNoteCtx = null;
  }

  function saveVerseNote(bNo, chap, sec) {
    var bMeta = state.byNo[bNo];
    var key = bNo + ':' + chap + ':' + sec;
    var noteVal = (el.noteInput ? el.noteInput.value.trim() : '');
    var tagsVal = (el.noteTagsInput ? el.noteTagsInput.value.trim() : '');
    var tagList = tagsVal ? tagsVal.split(/\s+/).filter(Boolean) : [];

    var data = state.cache[bNo];
    var ch = data ? data.ch.find(function (c) { return c.c === chap; }) : null;
    var v = ch ? ch.v.find(function (item) { return item.s === sec; }) : null;
    var text = (v && v.t && v.t.zh_unv) || '';

    var now = new Date();
    var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
    var dateStr = (now.getMonth() + 1) + '/' + pad(now.getDate()) + ' ' + now.getHours() + ':' + pad(now.getMinutes());

    bookmarks[key] = {
      bookNo: bNo,
      chap: chap,
      sec: sec,
      bookZh: bMeta ? bMeta.zh : '',
      text: text,
      time: dateStr,
      note: noteVal,
      tags: tagList
    };

    saveUserAsset('biblia_bookmarks', bookmarks);
    showToast('已儲存靈修筆記 ✏️');
    render();
    if (el.studyCenterModal && !el.studyCenterModal.hidden) renderStudyCenter();
  }

  function deleteVerseNote(bNo, chap, sec) {
    var key = bNo + ':' + chap + ':' + sec;
    if (bookmarks[key]) {
      bookmarks[key].note = '';
      bookmarks[key].tags = [];
      saveUserAsset('biblia_bookmarks', bookmarks);
      showToast('已刪除筆記內容');
      render();
      if (el.studyCenterModal && !el.studyCenterModal.hidden) renderStudyCenter();
    }
  }

  function setVerseHighlight(bNo, chap, sec, color) {
    var key = bNo + ':' + chap + ':' + sec;
    if (!color || color === 'none') {
      delete highlights[key];
      showToast('已清除高亮劃線');
    } else {
      highlights[key] = color;
      showToast('已套用螢光劃線 🎨');
    }
    saveUserAsset('biblia_highlights', highlights);
    render();
  }

  /* ---------- 單節 11 譯本深度對照彈窗 ---------- */
  function buildCompareVerseModal() {
    if (el.compareCloseBtn) el.compareCloseBtn.addEventListener('click', closeCompareVerseModal);
    if (el.compareOverlay) el.compareOverlay.addEventListener('click', closeCompareVerseModal);

    if (el.compareCopyAllBtn) {
      el.compareCopyAllBtn.addEventListener('click', function () {
        var list = el.compareVerseList;
        if (!list) return;
        var lines = [];
        lines.push('【' + el.compareVerseTitle.textContent + '】\n');
        list.querySelectorAll('.compare-card').forEach(function (card) {
          var tag = card.querySelector('.compare-v-tag').textContent;
          var text = card.querySelector('.compare-card-text').textContent;
          lines.push(tag + ': ' + text);
        });
        navigator.clipboard.writeText(lines.join('\n\n')).then(function () {
          showToast('已複製所有譯本對照經文 📋');
        });
      });
    }
  }

  function openCompareVerseModal(bNo, chap, sec) {
    var bMeta = state.byNo[bNo];
    if (!bMeta) return;

    if (el.compareVerseTitle) {
      el.compareVerseTitle.textContent = bMeta.zh + ' ' + chap + ':' + sec + ' 單節全版本對照';
    }

    el.compareVerseList.innerHTML = '<p class="placeholder">載入各版本對照中…</p>';
    el.compareVerseModal.hidden = false;

    loadBook(bNo, function (data) {
      if (!data) {
        el.compareVerseList.innerHTML = '<p class="placeholder">對照資料載入失敗，請檢查網路連線。</p>';
        return;
      }
      var chapter = data.ch.find(function (c) { return c.c === chap; });
      var verse = chapter ? chapter.v.find(function (v) { return v.s === sec; }) : null;
      if (!verse) {
        el.compareVerseList.innerHTML = '<p class="placeholder">查無本節資料</p>';
        return;
      }

      var cardsHtml = '';
      var isNT = bNo >= FIRST_NT;

      VERSIONS.forEach(function (v) {
        if (v.otonly && isNT) return;
        if (v.ntonly && !isNT) return;

        var text = (verse.t && verse.t[v.key]) || '';
        if (text === undefined || text === null) return;

        var rtlCls = v.rtl ? 'rtl' : '';
        // dir/lang 只掛在內文上；掛在整張卡會把標籤列也翻過去。
        var langAttr = (v.lang ? ' lang="' + v.lang + '"' : '') + (v.rtl ? ' dir="rtl"' : '');
        cardsHtml += '<div class="compare-card ' + rtlCls + '">' +
          '<div class="compare-card-head">' +
            '<span class="compare-v-tag">' + escapeHtml(v.label) + '</span>' +
            '<span class="compare-v-lang">' + escapeHtml(v.full) + '</span>' +
          '</div>' +
          '<div class="compare-card-text"' + langAttr + '>' + (text ? escapeHtml(text) : '<span class="blank">（此版本本節無內文）</span>') + '</div>' +
        '</div>';
      });

      el.compareVerseList.innerHTML = cardsHtml;
    }, allTextLayers(bNo));
  }

  function closeCompareVerseModal() {
    if (el.compareVerseModal) el.compareVerseModal.hidden = true;
  }

  /* ---------- 聖經有聲朗讀播放器 (Dual Engine: Real MP3 Streaming & Web Speech TTS) ---------- */
  var AUDIO_SOURCES = {
    'zh_unv': { id: 4, label: '國語和合本 (真人原聲)', lang: 'zh-TW', mode: 'mp3' },
    'zh_yue': { id: 13, label: '粵語和合本 (真人原聲)', lang: 'zh-HK', mode: 'mp3' },
    'en_kjv': { id: 1, label: '英文 KJV (真人原聲)', lang: 'en-US', mode: 'mp3' },
    'es_spa': { id: 6, label: '西班牙文 (真人原聲)', lang: 'es-ES', mode: 'mp3' },
    'fr_fra': { id: 7, label: '法文 (真人原聲)', lang: 'fr-FR', mode: 'mp3' },
    'ja_jpn': { id: 12, label: '日本語 (真人原聲)', lang: 'ja-JP', mode: 'mp3' },
    'ko_kor': { id: 11, label: '한국어 (真人原聲)', lang: 'ko-KR', mode: 'mp3' },
    'tts':    { id: null, label: 'AI 語音合成 (逐節跟讀)', lang: 'zh-TW', mode: 'tts' }
  };

  var audioState = {
    isPlaying: false,
    isPaused: false,
    versionKey: 'zh_unv',
    rate: 1.0,
    autoNext: true,
    bookNo: 1,
    chap: 1,
    sec: 1,
    totalSecs: 1,
    audioEl: null,
    synth: window.speechSynthesis,
    currentUtterance: null,
    isSeeking: false
  };

  function getAudioUrl(versionKey, bookNo, chap) {
    var src = AUDIO_SOURCES[versionKey] || AUDIO_SOURCES['zh_unv'];
    if (!src.id) return null;
    return 'https://www.wordproaudio.net/bibles/app/audio/' + src.id + '/' + bookNo + '/' + chap + '.mp3';
  }

  function formatTime(sec) {
    if (isNaN(sec) || sec === Infinity || sec < 0) return '0:00';
    var s = Math.floor(sec);
    var m = Math.floor(s / 60);
    var remS = s % 60;
    return m + ':' + (remS < 10 ? '0' : '') + remS;
  }

  function buildAudioPlayer() {
    if (!audioState.audioEl) {
      audioState.audioEl = new Audio();
      audioState.audioEl.preload = 'auto';

      audioState.audioEl.addEventListener('play', function () {
        audioState.isPlaying = true;
        audioState.isPaused = false;
        updateAudioUIState();
        updateMediaSession();
      });

      audioState.audioEl.addEventListener('pause', function () {
        if (audioState.isPlaying) {
          audioState.isPaused = true;
          updateAudioUIState();
          updateMediaSession();
        }
      });

      audioState.audioEl.addEventListener('timeupdate', function () {
        if (!audioState.audioEl) return;
        var cur = audioState.audioEl.currentTime || 0;
        var dur = audioState.audioEl.duration || 0;
        if (el.audioCurrentTime) el.audioCurrentTime.textContent = formatTime(cur);
        if (dur > 0 && !audioState.isSeeking && el.audioSeekBar) {
          el.audioSeekBar.value = (cur / dur) * 100;
        }
      });

      audioState.audioEl.addEventListener('loadedmetadata', function () {
        if (!audioState.audioEl) return;
        var dur = audioState.audioEl.duration || 0;
        if (el.audioDuration) el.audioDuration.textContent = formatTime(dur);
        audioState.audioEl.playbackRate = audioState.rate;
      });

      audioState.audioEl.addEventListener('ended', function () {
        handleAudioEnded();
      });

      audioState.audioEl.addEventListener('error', function () {
        if (audioState.isPlaying && audioState.versionKey !== 'tts') {
          showToast('此章節原聲載入失敗，建議切換為 AI 語音合成或重試 ⚠️');
          stopAudio();
        }
      });
    }

    if (el.audioPlayBtn) {
      el.audioPlayBtn.addEventListener('click', function () {
        if (!audioState.isPlaying) {
          startAudio(state.bookNo, state.chap, 1);
          if (el.audioControlBar) {
            el.audioControlBar.hidden = false;
            if (window.matchMedia && window.matchMedia('(max-width: 599px)').matches) {
              el.audioControlBar.classList.add('audio-expanded');
            }
          }
          showToast('已開啟有聲聖經朗讀 🎧');
        } else {
          if (window.matchMedia && window.matchMedia('(max-width: 599px)').matches && el.audioControlBar) {
            if (el.audioControlBar.hidden) {
              el.audioControlBar.hidden = false;
              el.audioControlBar.classList.add('audio-expanded');
            } else if (!el.audioControlBar.classList.contains('audio-expanded')) {
              el.audioControlBar.classList.add('audio-expanded');
            } else {
              toggleAudioPlayPause();
            }
          } else {
            toggleAudioPlayPause();
          }
        }
      });
    }

    if (el.audioToggleBtn) el.audioToggleBtn.addEventListener('click', toggleAudioPlayPause);
    if (el.audioStopBtn) el.audioStopBtn.addEventListener('click', stopAudio);
    if (el.audioCloseBtn) el.audioCloseBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      closeAudioBar();
    });

    if (el.audioControlBar) {
      el.audioControlBar.addEventListener('click', function (e) {
        if (window.matchMedia && window.matchMedia('(max-width: 599px)').matches) {
          if (e.target.closest('button') || e.target.closest('input') || e.target.closest('select') || e.target.closest('a')) {
            return;
          }
          el.audioControlBar.classList.toggle('audio-expanded');
        }
      });
    }

    if (el.audioPrevChapBtn) el.audioPrevChapBtn.addEventListener('click', function () { stepAudioChapter(-1); });
    if (el.audioNextChapBtn) el.audioNextChapBtn.addEventListener('click', function () { stepAudioChapter(1); });

    if (el.audioRewind10Btn) el.audioRewind10Btn.addEventListener('click', function () { seekAudioRelative(-10); });
    if (el.audioForward10Btn) el.audioForward10Btn.addEventListener('click', function () { seekAudioRelative(10); });

    if (el.audioSeekBar) {
      el.audioSeekBar.addEventListener('mousedown', function () { audioState.isSeeking = true; });
      el.audioSeekBar.addEventListener('touchstart', function () { audioState.isSeeking = true; }, { passive: true });
      el.audioSeekBar.addEventListener('input', function () {
        if (audioState.audioEl && audioState.audioEl.duration) {
          var pct = parseFloat(el.audioSeekBar.value) || 0;
          var previewSec = (pct / 100) * audioState.audioEl.duration;
          if (el.audioCurrentTime) el.audioCurrentTime.textContent = formatTime(previewSec);
        }
      });
      el.audioSeekBar.addEventListener('change', function () {
        audioState.isSeeking = false;
        if (audioState.audioEl && audioState.audioEl.duration) {
          var pct = parseFloat(el.audioSeekBar.value) || 0;
          audioState.audioEl.currentTime = (pct / 100) * audioState.audioEl.duration;
        }
      });
      el.audioSeekBar.addEventListener('mouseup', function () { audioState.isSeeking = false; });
      el.audioSeekBar.addEventListener('touchend', function () { audioState.isSeeking = false; });
    }

    if (el.audioSpeedSelect) {
      el.audioSpeedSelect.addEventListener('change', function () {
        var rate = parseFloat(el.audioSpeedSelect.value) || 1.0;
        setAudioSpeed(rate);
      });
    }

    if (el.audioVersionSelect) {
      el.audioVersionSelect.addEventListener('change', function () {
        audioState.versionKey = el.audioVersionSelect.value;
        if (audioState.isPlaying) {
          startAudio(audioState.bookNo, audioState.chap, audioState.sec);
        } else {
          updateAudioLabels();
        }
      });
    }

    if (el.audioAutoNextCheck) {
      el.audioAutoNextCheck.addEventListener('change', function () {
        audioState.autoNext = el.audioAutoNextCheck.checked;
        showToast(audioState.autoNext ? '已開啟：播完自動接續下一章 🔄' : '已關閉自動接續');
      });
    }
  }

  function setAudioSpeed(rate) {
    audioState.rate = rate;
    if (el.audioSpeedSelect) el.audioSpeedSelect.value = String(rate);
    if (audioState.audioEl) {
      audioState.audioEl.playbackRate = rate;
    }
    if (audioState.isPlaying && audioState.versionKey === 'tts') {
      readCurrentVerseTTS();
    }
    showToast('播放速度已設為 ' + rate + 'x ⚡');
  }

  function startAudio(bNo, chap, startSec) {
    audioState.bookNo = bNo || state.bookNo;
    audioState.chap = chap || state.chap;
    audioState.sec = startSec || 1;
    audioState.isPlaying = true;
    audioState.isPaused = false;

    if (el.audioControlBar) el.audioControlBar.hidden = false;
    updateAudioLabels();

    var src = AUDIO_SOURCES[audioState.versionKey] || AUDIO_SOURCES['zh_unv'];
    if (src.mode === 'tts') {
      if (audioState.audioEl) {
        audioState.audioEl.pause();
        audioState.audioEl.removeAttribute('src');
      }
      startAudioTTS(audioState.bookNo, audioState.chap, audioState.sec);
    } else {
      if (audioState.synth) audioState.synth.cancel();
      document.querySelectorAll('.audio-reading-active').forEach(function (n) {
        n.classList.remove('audio-reading-active');
      });
      playChapterMp3(audioState.bookNo, audioState.chap);
    }
  }

  function playChapterMp3(bNo, chap) {
    var url = getAudioUrl(audioState.versionKey, bNo, chap);
    if (!url || !audioState.audioEl) return;

    if (el.audioCurrentTime) el.audioCurrentTime.textContent = '0:00';
    if (el.audioSeekBar) el.audioSeekBar.value = 0;

    audioState.audioEl.src = url;
    audioState.audioEl.playbackRate = audioState.rate;
    audioState.audioEl.play().catch(function (err) {
      console.warn('Audio play prevented:', err);
    });

    updateAudioUIState();
    updateMediaSession();
  }

  function handleAudioEnded() {
    if (!audioState.isPlaying) return;
    if (audioState.autoNext) {
      var meta = state.byNo[audioState.bookNo];
      if (!meta) { stopAudio(); return; }

      if (audioState.chap < meta.nch) {
        var nextChap = audioState.chap + 1;
        showToast('本章播放完畢，自動接續第 ' + nextChap + ' 章 🎧');
        go(audioState.bookNo, nextChap, function () {
          startAudio(audioState.bookNo, nextChap, 1);
        });
      } else if (state.byNo[audioState.bookNo + 1]) {
        var nextBook = audioState.bookNo + 1;
        var nextMeta = state.byNo[nextBook];
        showToast('《' + meta.zh + '》全卷播畢，自動進入《' + nextMeta.zh + '》第 1 章 🎧');
        go(nextBook, 1, function () {
          startAudio(nextBook, 1, 1);
        });
      } else {
        stopAudio();
        showToast('全書朗讀已全部播放完畢 ✓');
      }
    } else {
      stopAudio();
      showToast('本章音檔播放完畢 ✓');
    }
  }

  function stepAudioChapter(dir) {
    var meta = state.byNo[audioState.bookNo];
    if (!meta) return;
    var targetChap = audioState.chap + dir;
    var targetBook = audioState.bookNo;

    if (targetChap >= 1 && targetChap <= meta.nch) {
      go(targetBook, targetChap, function () {
        startAudio(targetBook, targetChap, 1);
      });
    } else if (dir > 0 && state.byNo[targetBook + 1]) {
      go(targetBook + 1, 1, function () {
        startAudio(targetBook + 1, 1, 1);
      });
    } else if (dir < 0 && state.byNo[targetBook - 1]) {
      var prevMeta = state.byNo[targetBook - 1];
      go(targetBook - 1, prevMeta.nch, function () {
        startAudio(targetBook - 1, prevMeta.nch, 1);
      });
    }
  }

  function seekAudioRelative(offsetSeconds) {
    var src = AUDIO_SOURCES[audioState.versionKey] || AUDIO_SOURCES['zh_unv'];
    if (src.mode === 'mp3' && audioState.audioEl && !isNaN(audioState.audioEl.duration)) {
      var newTime = Math.max(0, Math.min(audioState.audioEl.duration, audioState.audioEl.currentTime + offsetSeconds));
      audioState.audioEl.currentTime = newTime;
      if (el.audioCurrentTime) el.audioCurrentTime.textContent = formatTime(newTime);
      showToast((offsetSeconds > 0 ? '快進 +' : '倒退 ') + Math.abs(offsetSeconds) + ' 秒');
    } else if (src.mode === 'tts') {
      stepAudioVerse(offsetSeconds > 0 ? 1 : -1);
    }
  }

  function toggleAudioPlayPause() {
    if (!audioState.isPlaying) {
      startAudio(state.bookNo, state.chap, 1);
      return;
    }

    var src = AUDIO_SOURCES[audioState.versionKey] || AUDIO_SOURCES['zh_unv'];
    if (src.mode === 'tts') {
      if (audioState.synth.paused || audioState.isPaused) {
        audioState.synth.resume();
        audioState.isPaused = false;
      } else {
        audioState.synth.pause();
        audioState.isPaused = true;
      }
    } else if (audioState.audioEl) {
      if (audioState.audioEl.paused) {
        audioState.audioEl.play().catch(function () {});
        audioState.isPaused = false;
      } else {
        audioState.audioEl.pause();
        audioState.isPaused = true;
      }
    }

    updateAudioUIState();
    updateMediaSession();
  }

  function stopAudio() {
    audioState.isPlaying = false;
    audioState.isPaused = false;
    if (audioState.audioEl) {
      audioState.audioEl.pause();
      audioState.audioEl.currentTime = 0;
    }
    if (audioState.synth) audioState.synth.cancel();
    updateAudioUIState();
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'none';
    document.querySelectorAll('.audio-reading-active').forEach(function (n) {
      n.classList.remove('audio-reading-active');
    });
  }

  function closeAudioBar() {
    stopAudio();
    if (el.audioControlBar) el.audioControlBar.hidden = true;
  }

  function updateAudioLabels() {
    var bMeta = state.byNo[audioState.bookNo];
    var bookName = bMeta ? bMeta.zh : '';
    if (el.audioProgressLabel) {
      el.audioProgressLabel.textContent = bookName + ' 第 ' + audioState.chap + ' 章';
    }
    var src = AUDIO_SOURCES[audioState.versionKey] || AUDIO_SOURCES['zh_unv'];
    if (el.audioModeBadge) {
      el.audioModeBadge.textContent = src.label;
    }
    if (el.audioDownloadLink) {
      var mp3Url = getAudioUrl(audioState.versionKey, audioState.bookNo, audioState.chap);
      if (mp3Url) {
        el.audioDownloadLink.href = mp3Url;
        el.audioDownloadLink.style.display = 'inline-flex';
        el.audioDownloadLink.title = '開啟或下載 ' + bookName + ' 第 ' + audioState.chap + ' 章 MP3 音檔';
      } else {
        el.audioDownloadLink.style.display = 'none';
      }
    }
    if (el.audioVersionSelect && el.audioVersionSelect.value !== audioState.versionKey) {
      el.audioVersionSelect.value = audioState.versionKey;
    }
  }

  function updateAudioUIState() {
    var isActuallyPlaying = audioState.isPlaying && !audioState.isPaused;
    if (el.audioToggleBtn) {
      el.audioToggleBtn.textContent = isActuallyPlaying ? '⏸' : '▶';
      el.audioToggleBtn.title = isActuallyPlaying ? '暫停 (空白鍵)' : '播放 (空白鍵)';
    }
    if (el.audioStatusDot) {
      el.audioStatusDot.classList.toggle('playing', isActuallyPlaying);
      el.audioStatusDot.title = isActuallyPlaying ? '正在播放中…' : '已暫停';
    }
    if (el.audioPlayBtn) {
      el.audioPlayBtn.classList.toggle('active', audioState.isPlaying);
    }
  }

  function updateMediaSession() {
    if (!('mediaSession' in navigator)) return;
    var bMeta = state.byNo[audioState.bookNo];
    var src = AUDIO_SOURCES[audioState.versionKey] || AUDIO_SOURCES['zh_unv'];
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: (bMeta ? bMeta.zh : '') + ' 第 ' + audioState.chap + ' 章',
        artist: 'Biblia 有聲聖經 · ' + src.label,
        album: (bMeta ? bMeta.en : 'Bible') + ' Chapter ' + audioState.chap,
        artwork: [
          { src: 'icons/icon.svg', sizes: '512x512', type: 'image/svg+xml' }
        ]
      });

      navigator.mediaSession.playbackState = (audioState.isPlaying && !audioState.isPaused) ? 'playing' : 'paused';

      navigator.mediaSession.setActionHandler('play', function () {
        if (audioState.isPaused) toggleAudioPlayPause();
      });
      navigator.mediaSession.setActionHandler('pause', function () {
        if (audioState.isPlaying && !audioState.isPaused) toggleAudioPlayPause();
      });
      navigator.mediaSession.setActionHandler('previoustrack', function () {
        stepAudioChapter(-1);
      });
      navigator.mediaSession.setActionHandler('nexttrack', function () {
        stepAudioChapter(1);
      });
      navigator.mediaSession.setActionHandler('seekbackward', function () {
        seekAudioRelative(-10);
      });
      navigator.mediaSession.setActionHandler('seekforward', function () {
        seekAudioRelative(10);
      });
      navigator.mediaSession.setActionHandler('stop', function () {
        stopAudio();
      });
    } catch (e) {}
  }

  /* ---------- Web Speech API AI 逐節語音朗讀 ---------- */
  function startAudioTTS(bNo, chap, startSec) {
    if (!window.speechSynthesis) {
      showToast('您的瀏覽器不支援語音合成功能 (Web Speech API)');
      stopAudio();
      return;
    }
    audioState.sec = startSec || 1;
    var data = state.cache[bNo];
    if (data) {
      var chapter = data.ch.find(function (c) { return c.c === chap; });
      audioState.totalSecs = chapter ? chapter.v.length : 30;
    }
    readCurrentVerseTTS();
  }

  function readCurrentVerseTTS() {
    if (!audioState.isPlaying || audioState.versionKey !== 'tts') return;
    if (audioState.synth) audioState.synth.cancel();

    var bNo = audioState.bookNo;
    var chap = audioState.chap;
    var sec = audioState.sec;

    var bMeta = state.byNo[bNo];
    if (el.audioProgressLabel) {
      el.audioProgressLabel.textContent = (bMeta ? bMeta.zh : '') + ' ' + chap + ':' + sec;
    }

    document.querySelectorAll('.audio-reading-active').forEach(function (n) {
      n.classList.remove('audio-reading-active');
    });

    var targetRow = document.querySelector('.verse[data-sec="' + sec + '"]');
    if (targetRow) {
      targetRow.classList.add('audio-reading-active');
      targetRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    var data = state.cache[bNo];
    if (!data || !hasLayers(bNo, ['t:zh_unv'])) {
      loadBook(bNo, function (loaded) {
        if (loaded) { readCurrentVerseTTS(); return; }
        showToast('經文載入失敗，無法朗讀，請檢查網路連線', 3000);
        stopAudio();
      }, ['t:zh_unv']);
      return;
    }

    var chapter = data.ch.find(function (c) { return c.c === chap; });
    if (chapter) audioState.totalSecs = chapter.v.length;
    var verse = chapter ? chapter.v.find(function (v) { return v.s === sec; }) : null;
    if (!verse) {
      handleAudioEnded();
      return;
    }

    var text = (verse.t && verse.t.zh_unv) || (verse.t && verse.t.en_kjv) || '';
    if (!text) {
      stepAudioVerse(1);
      return;
    }

    var utter = new SpeechSynthesisUtterance(text);
    utter.rate = audioState.rate;
    utter.lang = 'zh-TW';

    if (window.speechSynthesis && window.speechSynthesis.getVoices) {
      var voices = window.speechSynthesis.getVoices();
      var matchingVoice = voices.find(function (v) {
        return v.lang && v.lang.replace('_', '-').toLowerCase().startsWith('zh');
      });
      if (matchingVoice) utter.voice = matchingVoice;
    }

    utter.onend = function () {
      if (!audioState.isPlaying || audioState.isPaused || audioState.versionKey !== 'tts') return;
      if (audioState.sec < audioState.totalSecs) {
        audioState.sec++;
        readCurrentVerseTTS();
      } else {
        handleAudioEnded();
      }
    };

    utter.onerror = function () {
      if (audioState.isPlaying && audioState.versionKey === 'tts') stepAudioVerse(1);
    };

    audioState.currentUtterance = utter;
    updateAudioUIState();
    audioState.synth.speak(utter);
  }

  function stepAudioVerse(dir) {
    var nextSec = audioState.sec + dir;
    if (nextSec >= 1 && nextSec <= audioState.totalSecs) {
      audioState.sec = nextSec;
      readCurrentVerseTTS();
    } else if (nextSec > audioState.totalSecs) {
      handleAudioEnded();
    }
  }

  /* ---------- 靈修研經與書籤中心 (Study Center Modal) ---------- */
  var studyCenterTab = 'history';
  var hlFilterColor = 'all';

  var studyBookmarkQuery = '';
  var studySelectedTag = 'all';

  function buildStudyCenterUI() {
    if (el.readerStudyBtn) el.readerStudyBtn.addEventListener('click', function () { openStudyCenter(); });
    if (el.studyCloseBtn) el.studyCloseBtn.addEventListener('click', closeStudyCenter);
    if (el.studyOverlay) el.studyOverlay.addEventListener('click', closeStudyCenter);

    if (el.studyNavTabs) {
      el.studyNavTabs.querySelectorAll('.study-tab-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          studyCenterTab = btn.getAttribute('data-studytab');
          renderStudyCenter();
        });
      });
    }

    if (el.studyBookmarkSearch) {
      el.studyBookmarkSearch.addEventListener('input', function () {
        studyBookmarkQuery = (el.studyBookmarkSearch.value || '').trim().toLowerCase();
        renderStudyBookmarks();
      });
    }

    if (el.clearHistoryBtn) {
      el.clearHistoryBtn.addEventListener('click', function () {
        readHistory = [];
        saveUserAsset('biblia_history', readHistory);
        renderStudyCenter();
        showToast('已清空閱讀歷程');
      });
    }

    if (el.studyHlFilterPills) {
      el.studyHlFilterPills.querySelectorAll('.hl-pill-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          hlFilterColor = btn.getAttribute('data-color');
          renderStudyCenter();
        });
      });
    }

    // 備份匯出與匯入
    if (el.exportBackupBtn) {
      el.exportBackupBtn.addEventListener('click', function () {
        var backupData = {
          version: 'Biblia_Backup_v4',
          exportedAt: new Date().toISOString(),
          bookmarks: bookmarks,
          highlights: highlights,
          history: readHistory,
          planProgress: planProgress
        };
        var blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'biblia_backup_' + todayIso() + '.json';
        a.click();
        URL.revokeObjectURL(url);
        showToast('已匯出備份檔案 📥');
      });
    }

    if (el.importBackupInput) {
      el.importBackupInput.addEventListener('change', function (e) {
        var file = e.target.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function (evt) {
          try {
            var data = JSON.parse(evt.target.result);
            if (data.bookmarks) { bookmarks = Object.assign(bookmarks, data.bookmarks); saveUserAsset('biblia_bookmarks', bookmarks); }
            if (data.highlights) { highlights = Object.assign(highlights, data.highlights); saveUserAsset('biblia_highlights', highlights); }
            if (data.history) { readHistory = data.history; saveUserAsset('biblia_history', readHistory); }
            if (data.planProgress) { planProgress = Object.assign(planProgress, data.planProgress); savePlanProgress(); }

            renderStudyCenter();
            render();
            if (el.backupStatusMsg) {
              el.backupStatusMsg.textContent = '✓ 成功還原備份資料（' + new Date().toLocaleTimeString() + '）';
            }
            showToast('已成功還原備份資料！✓');
          } catch (err) {
            alert('匯入失敗：檔案格式不正確。');
          }
        };
        reader.readAsText(file);
      });
    }
  }

  function openStudyCenter(tab) {
    if (tab) studyCenterTab = tab;
    el.studyCenterModal.hidden = false;
    renderStudyCenter();
  }

  function closeStudyCenter() {
    if (el.studyCenterModal) el.studyCenterModal.hidden = true;
  }

  function renderStudyCenter() {
    if (!el.studyNavTabs) return;

    el.studyNavTabs.querySelectorAll('.study-tab-btn').forEach(function (btn) {
      var isAct = btn.getAttribute('data-studytab') === studyCenterTab;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
    });

    if (el.studyPanelHistory) el.studyPanelHistory.hidden = (studyCenterTab !== 'history');
    if (el.studyPanelBookmarks) el.studyPanelBookmarks.hidden = (studyCenterTab !== 'bookmarks');
    if (el.studyPanelHighlights) el.studyPanelHighlights.hidden = (studyCenterTab !== 'highlights');
    if (el.studyPanelBackup) el.studyPanelBackup.hidden = (studyCenterTab !== 'backup');

    if (studyCenterTab === 'history') {
      renderStudyHistory();
    } else if (studyCenterTab === 'bookmarks') {
      renderStudyBookmarks();
    } else if (studyCenterTab === 'highlights') {
      renderStudyHighlights();
    }
  }

  function renderStudyHistory() {
    if (!el.studyHistoryList) return;
    if (!readHistory.length) {
      el.studyHistoryList.innerHTML = '<p class="placeholder">尚無閱讀歷程紀錄</p>';
      return;
    }

    var htmlStr = '';
    readHistory.forEach(function (h) {
      htmlStr += '<div class="study-item-card">' +
        '<div class="study-item-top">' +
          '<span class="study-item-ref" data-bookno="' + h.bookNo + '" data-chap="' + h.chap + '">' + escapeHtml(h.bookZh) + ' 第 ' + h.chap + ' 章</span>' +
          '<span class="study-item-time">' + escapeHtml(h.time) + '</span>' +
        '</div></div>';
    });
    el.studyHistoryList.innerHTML = htmlStr;

    el.studyHistoryList.querySelectorAll('.study-item-ref').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var bNo = parseInt(btn.getAttribute('data-bookno'), 10);
        var ch = parseInt(btn.getAttribute('data-chap'), 10);
        closeStudyCenter();
        showReader(bNo, ch);
      });
    });
  }

  function renderStudyBookmarks() {
    if (!el.studyBookmarksList) return;
    var allKeys = Object.keys(bookmarks);

    // 收集所有標籤
    var tagCounts = {};
    allKeys.forEach(function (k) {
      var bm = bookmarks[k];
      if (bm && bm.tags && Array.isArray(bm.tags)) {
        bm.tags.forEach(function (t) {
          tagCounts[t] = (tagCounts[t] || 0) + 1;
        });
      }
    });

    // 渲染標籤篩選列
    if (el.studyTagFilterRow) {
      var tagKeys = Object.keys(tagCounts);
      if (tagKeys.length > 0) {
        var pillsHtml = '<button type="button" class="study-tag-chip' + (studySelectedTag === 'all' ? ' active' : '') + '" data-tag="all">全部 (' + allKeys.length + ')</button>';
        tagKeys.forEach(function (t) {
          pillsHtml += '<button type="button" class="study-tag-chip' + (studySelectedTag === t ? ' active' : '') + '" data-tag="' + escapeHtml(t) + '">' + escapeHtml(t) + ' (' + tagCounts[t] + ')</button>';
        });
        el.studyTagFilterRow.innerHTML = pillsHtml;
        el.studyTagFilterRow.querySelectorAll('.study-tag-chip').forEach(function (chip) {
          chip.addEventListener('click', function () {
            studySelectedTag = chip.getAttribute('data-tag');
            renderStudyBookmarks();
          });
        });
      } else {
        el.studyTagFilterRow.innerHTML = '';
      }
    }

    // 依關鍵字與標籤過濾
    var filteredKeys = allKeys.filter(function (k) {
      var bm = bookmarks[k];
      if (!bm) return false;
      if (studySelectedTag !== 'all') {
        if (!bm.tags || bm.tags.indexOf(studySelectedTag) === -1) return false;
      }
      if (studyBookmarkQuery) {
        var matchRef = (bm.bookZh + ' ' + bm.chap + ':' + bm.sec).toLowerCase().indexOf(studyBookmarkQuery) !== -1;
        var matchText = (bm.text || '').toLowerCase().indexOf(studyBookmarkQuery) !== -1;
        var matchNote = (bm.note || '').toLowerCase().indexOf(studyBookmarkQuery) !== -1;
        var matchTag = (bm.tags || []).some(function (t) { return t.toLowerCase().indexOf(studyBookmarkQuery) !== -1; });
        return matchRef || matchText || matchNote || matchTag;
      }
      return true;
    });

    if (el.bookmarksCountText) {
      el.bookmarksCountText.textContent = '共 ' + filteredKeys.length + ' 條書籤' + (allKeys.length !== filteredKeys.length ? '（篩選中）' : '');
    }

    if (!filteredKeys.length) {
      el.studyBookmarksList.innerHTML = '<p class="placeholder">' + (allKeys.length ? '查無相符之書籤筆記' : '尚無書籤收藏。點擊經文節號即可將感動經文加入書籤！') + '</p>';
      return;
    }

    var htmlStr = '';
    filteredKeys.forEach(function (k) {
      var bm = bookmarks[k];
      var tagsHtml = '';
      if (bm.tags && bm.tags.length) {
        tagsHtml = '<div class="study-card-tags">';
        bm.tags.forEach(function (t) {
          tagsHtml += '<span class="study-tag-pill">' + escapeHtml(t) + '</span>';
        });
        tagsHtml += '</div>';
      }

      htmlStr += '<div class="study-item-card">' +
        '<div class="study-item-top">' +
          '<span class="study-item-ref" data-bookno="' + bm.bookNo + '" data-chap="' + bm.chap + '" data-sec="' + bm.sec + '">' +
            '★ ' + escapeHtml(bm.bookZh) + ' ' + bm.chap + ':' + bm.sec + '</span>' +
          '<span class="study-item-time">' + escapeHtml(bm.time || '') + '</span>' +
        '</div>' +
        '<div class="study-item-text">' + escapeHtml(bm.text || '') + '</div>' +
        (bm.note ? ('<div class="study-note-box">📝 <strong>筆記：</strong>' + escapeHtml(bm.note) + '</div>') : '') +
        tagsHtml +
        '<div class="study-item-actions">' +
          '<button type="button" class="btn btn-sm btn-ghost edit-note-btn" data-key="' + k + '">✏️ 編輯筆記/標籤</button>' +
          '<button type="button" class="btn btn-sm btn-ghost del-bm-btn" data-key="' + k + '">✕ 刪除</button>' +
        '</div></div>';
    });
    el.studyBookmarksList.innerHTML = htmlStr;

    el.studyBookmarksList.querySelectorAll('.study-item-ref').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var bNo = parseInt(btn.getAttribute('data-bookno'), 10);
        var ch = parseInt(btn.getAttribute('data-chap'), 10);
        var sec = parseInt(btn.getAttribute('data-sec'), 10);
        closeStudyCenter();
        jumpToVerse(bNo, ch, sec);
      });
    });

    el.studyBookmarksList.querySelectorAll('.del-bm-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var k = btn.getAttribute('data-key');
        delete bookmarks[k];
        saveUserAsset('biblia_bookmarks', bookmarks);
        renderStudyBookmarks();
        render();
        showToast('已刪除書籤');
      });
    });

    el.studyBookmarksList.querySelectorAll('.edit-note-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var k = btn.getAttribute('data-key');
        var bm = bookmarks[k];
        if (bm) {
          openVerseNoteModal(bm.bookNo, bm.chap, bm.sec);
        }
      });
    });
  }

  function renderStudyHighlights() {
    if (!el.studyHighlightsList) return;
    if (el.studyHlFilterPills) {
      el.studyHlFilterPills.querySelectorAll('.hl-pill-btn').forEach(function (btn) {
        btn.classList.toggle('active', btn.getAttribute('data-color') === hlFilterColor);
      });
    }

    var keys = Object.keys(highlights);
    var filteredKeys = keys.filter(function (k) {
      return hlFilterColor === 'all' || highlights[k] === hlFilterColor;
    });

    if (!filteredKeys.length) {
      el.studyHighlightsList.innerHTML = '<p class="placeholder">此篩選條件下無螢光標記經文</p>';
      return;
    }

    var htmlStr = '';
    filteredKeys.forEach(function (k) {
      var parts = k.split(':');
      var bNo = parseInt(parts[0], 10);
      var ch = parseInt(parts[1], 10);
      var sec = parseInt(parts[2], 10);
      var bMeta = state.byNo[bNo];
      var color = highlights[k];

      var colorEmoji = { yellow: '💛 金黃', green: '🌿 草綠', blue: '💧 天藍', pink: '🌸 粉紅' }[color] || color;

      htmlStr += '<div class="study-item-card hl-' + color + '">' +
        '<div class="study-item-top">' +
          '<span class="study-item-ref" data-bookno="' + bNo + '" data-chap="' + ch + '" data-sec="' + sec + '">' +
            escapeHtml(bMeta ? bMeta.zh : '') + ' ' + ch + ':' + sec + '</span>' +
          '<span class="study-item-time">' + colorEmoji + '</span>' +
        '</div>' +
        '<div class="study-item-actions">' +
          '<button type="button" class="btn btn-sm btn-ghost del-hl-btn" data-key="' + k + '">✕ 清除高亮</button>' +
        '</div></div>';
    });
    el.studyHighlightsList.innerHTML = htmlStr;

    el.studyHighlightsList.querySelectorAll('.study-item-ref').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var bNo = parseInt(btn.getAttribute('data-bookno'), 10);
        var ch = parseInt(btn.getAttribute('data-chap'), 10);
        var sec = parseInt(btn.getAttribute('data-sec'), 10);
        closeStudyCenter();
        jumpToVerse(bNo, ch, sec);
      });
    });

    el.studyHighlightsList.querySelectorAll('.del-hl-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var k = btn.getAttribute('data-key');
        delete highlights[k];
        saveUserAsset('biblia_highlights', highlights);
        renderStudyHighlights();
        render();
        showToast('已清除高亮');
      });
    });
  }

  /* ---------- 全域鍵盤快捷鍵指南 (Shortcuts Modal) ---------- */
  function buildShortcutsGuide() {
    if (el.shortcutsBtn) el.shortcutsBtn.addEventListener('click', openShortcutsGuide);
    if (el.shortcutsCloseBtn) el.shortcutsCloseBtn.addEventListener('click', closeShortcutsGuide);
    if (el.shortcutsOverlay) el.shortcutsOverlay.addEventListener('click', closeShortcutsGuide);
  }

  function openShortcutsGuide() {
    if (el.shortcutsModal) el.shortcutsModal.hidden = false;
  }

  function closeShortcutsGuide() {
    if (el.shortcutsModal) el.shortcutsModal.hidden = true;
  }

  /* ---------- 手機版選單 (Mobile Menu) ---------- */
  function buildMobileMenu() {
    if (el.mobileMenuBtn) el.mobileMenuBtn.addEventListener('click', openMobileMenu);
    if (el.mobileMenuCloseBtn) el.mobileMenuCloseBtn.addEventListener('click', closeMobileMenu);
    if (el.mobileMenuOverlay) el.mobileMenuOverlay.addEventListener('click', closeMobileMenu);

    if (el.mobSearchBtn) el.mobSearchBtn.addEventListener('click', function() { closeMobileMenu(); goSearch(); });
    if (el.mobStudyBtn) el.mobStudyBtn.addEventListener('click', function() { closeMobileMenu(); openStudyCenter(); });
    if (el.mobPlanBtn) el.mobPlanBtn.addEventListener('click', function() { closeMobileMenu(); goPlan(); });
    if (el.mobRefBtn) el.mobRefBtn.addEventListener('click', function() { closeMobileMenu(); goRef(); });
    if (el.mobAudioBtn) el.mobAudioBtn.addEventListener('click', function() {
      closeMobileMenu();
      if (el.audioControlBar) {
        el.audioControlBar.hidden = false;
        if (window.matchMedia && window.matchMedia('(max-width: 599px)').matches) {
          el.audioControlBar.classList.add('audio-expanded');
        }
      }
      if (!audioState.isPlaying) {
        startAudio(state.bookNo, state.chap, 1);
      }
      showToast('已開啟語音朗讀 🎧');
    });
    if (el.mobVersionBtn) el.mobVersionBtn.addEventListener('click', function() {
      closeMobileMenu();
      openVersionModal();
    });
    if (el.mobWorkbenchBtn) el.mobWorkbenchBtn.addEventListener('click', function() {
      closeMobileMenu();
      if (el.workbenchToggleBtn) el.workbenchToggleBtn.click();
    });
    if (el.mobFullscreenBtn) el.mobFullscreenBtn.addEventListener('click', function() {
      closeMobileMenu();
      if (el.fullscreenToggleBtn) el.fullscreenToggleBtn.click();
    });
    if (el.mobZenBtn) el.mobZenBtn.addEventListener('click', function() { closeMobileMenu(); toggleZen(); });
    if (el.mobAaBtn) el.mobAaBtn.addEventListener('click', function() { closeMobileMenu(); openAppearanceModal(); });
    if (el.mobThemeBtn) el.mobThemeBtn.addEventListener('click', function() {
      var tInfo = THEMES[state.theme] || THEMES.light;
      applyTheme(tInfo.next);
      syncVersions();
      save();
      showToast('已切換主題：' + (THEMES[state.theme] ? THEMES[state.theme].name : state.theme));
    });
    if (el.mobHomeBtn) el.mobHomeBtn.addEventListener('click', function() { closeMobileMenu(); goHome(); });
  }

  function openMobileMenu() {
    if (el.mobileMenuModal) el.mobileMenuModal.hidden = false;
  }

  function closeMobileMenu() {
    if (el.mobileMenuModal) el.mobileMenuModal.hidden = true;
  }

  /* ---------- URL Hash 路由與瀏覽器歷史堆疊 (Navigation & History) ---------- */
  var isNavigatingFromHistory = false;

  function updateHash(options) {
    options = options || {};
    var targetHash = '';
    var stateObj = { view: 'start' };

    if (!el.startView || el.startView.hidden === false) {
      targetHash = '';
      stateObj = { view: 'start' };
    } else if (el.planView && !el.planView.hidden) {
      var currentP = currentPlan();
      var planHash = '#plan';
      if (currentP) {
        if (currentP.id === 'church_q4_2026') planHash = '#plan/wol/q4';
        else if (currentP.id === 'church_q3_2026') planHash = '#plan/wol/q3';
        else if (currentP.id === 'su101_2026') {
          planHash = '#plan/su101' + (planFilterState.month !== 'all' ? '/' + planFilterState.month : '');
        }
      }
      targetHash = planHash;
      stateObj = { view: 'plan', planId: currentP ? currentP.id : null, month: planFilterState.month };
    } else if (el.refView && !el.refView.hidden) {
      var refHash = '#ref' + (refState && refState.activeTab ? '/' + refState.activeTab : '');
      if (refState && refState.activeTab === 'timeline') refHash += '/' + refState.timelineTab;
      if (refState && refState.activeTab === 'book_study' && refState.currentBookStudyNo) {
        refHash += '/' + refState.currentBookStudyNo;
      }
      if (refState && refState.activeTab === 'hermeneutics' && refState.hermSubTab) {
        refHash += '/' + refState.hermSubTab;
      }
      if (refState && refState.activeTab === 'geography') {
        if (window.BibliaGeographyAtlas) {
          var gs = window.BibliaGeographyAtlas.state;
          if (gs.subTab === 'trajectories' && gs.trajId) refHash += '/' + gs.trajId;
          else if (gs.subTab === 'scenes' && gs.sceneId) refHash += '/' + gs.sceneId;
          else if (gs.subTab) refHash += '/' + gs.subTab;
        } else if (refState.pendingGeoTraj) {
          refHash += '/' + refState.pendingGeoTraj;
        } else if (refState.pendingGeoScene) {
          refHash += '/' + refState.pendingGeoScene;
        } else if (refState.pendingGeoSubTab) {
          refHash += '/' + refState.pendingGeoSubTab;
        }
      }
      if (refState && refState.activeTab === 'era_economy' && window.BibliaGeographyAtlas) {
        var ge = window.BibliaGeographyAtlas.state;
        if (ge.eraEconView === 'matrix' || ge.eraEconView === 'currency') refHash += '/' + ge.eraEconView;
        else if (ge.eraEconId) refHash += '/' + ge.eraEconId;
      }
      if (refState && refState.activeTab === 'jesus_footsteps' && window.BibliaJesusFootsteps) {
        var jfSuf = window.BibliaJesusFootsteps.getRouteSuffix();
        if (jfSuf) refHash += '/' + jfSuf;
      }
      targetHash = refHash;
      stateObj = { view: 'ref', tab: refState.activeTab, bookNo: refState.currentBookStudyNo };
    } else if (el.searchView && !el.searchView.hidden) {
      var q = searchState.query ? '?q=' + encodeURIComponent(searchState.query) : '';
      targetHash = '#search' + q;
      stateObj = { view: 'search', query: searchState.query };
    } else if (el.readerView && !el.readerView.hidden) {
      var bMeta = state.byNo[state.bookNo];
      var bKey = bMeta ? bMeta.dir : state.bookNo;   // 例：#read/Gen/1、#read/1Sam/3
      targetHash = '#read/' + bKey + '/' + state.chap;
      stateObj = { view: 'reader', bookNo: state.bookNo, chap: state.chap };
    }

    if (isNavigatingFromHistory || options.fromHash) {
      // 由 popstate 或 hashchange 驅動，不產生重複堆疊
      return;
    }

    var currentHash = window.location.hash || '';
    if (!targetHash) {
      if (currentHash && currentHash !== '#') {
        try {
          if (options.replace) {
            history.replaceState(stateObj, '', window.location.pathname + window.location.search);
          } else {
            history.pushState(stateObj, '', window.location.pathname + window.location.search);
          }
        } catch (e) {
          window.location.hash = '';
        }
      }
    } else if (currentHash === targetHash) {
      try {
        history.replaceState(stateObj, '', targetHash);
      } catch (e) {}
    } else {
      try {
        if (options.replace) {
          history.replaceState(stateObj, '', targetHash);
        } else {
          history.pushState(stateObj, '', targetHash);
        }
      } catch (e) {
        window.location.hash = targetHash;
      }
    }
  }

  function handleHash() {
    isNavigatingFromHistory = true;
    try {
      var hash = window.location.hash || '';
      if (!hash || hash === '#' || hash === '#/' || hash === '#start') {
        showStart({ fromHash: true });
        return;
      }
      if (hash === '#plan' || hash.indexOf('#plan') === 0) {
        var pParts = hash.split('/');
        var pOpts = { fromHash: true };
        if (pParts[1] === 'wol') {
          if (pParts[2] === 'q3') pOpts.planId = 'church_q3_2026';
          else pOpts.planId = 'church_q4_2026';
        } else if (pParts[1] === 'su101') {
          pOpts.planId = 'su101_2026';
          if (pParts[2]) pOpts.month = parseInt(pParts[2], 10);
        }
        showPlan(pOpts);
        return;
      }
      if (hash.indexOf('#ref') === 0) {
        var parts = hash.split('/');
        var refTab = parts[1] || 'intros';
        var subParam = parts[2] ? decodeURIComponent(parts.slice(2).join('/')) : '';
        if (refTab === 'book_study' && subParam) {
          refState.currentBookStudyNo = parseInt(subParam, 10) || 1;
        }
        if (refTab === 'timeline' && subParam) {
          refState.timelineTab = subParam === 'eras' ? 'overview' : subParam;
        }
        if (refTab === 'hermeneutics' && subParam) {
          refState.hermSubTab = subParam;
        }
        if (refTab === 'characters' && subParam) {
          refState.charCategory = 'all';
          refState.charSearch = subParam;
        }
        if (refTab === 'geography' && subParam) {
          var mTraj = /^tr_([a-z]+)(?:\/(\d+))?$/i.exec(subParam);
          if (mTraj) {
            refState.pendingGeoTraj = ('tr_' + mTraj[1]).toLowerCase();
            refState.pendingGeoLegIdx = mTraj[2] != null ? parseInt(mTraj[2], 10) : null;
          } else if (/^sc\d{2}$/i.test(subParam)) {
            refState.pendingGeoScene = subParam.toLowerCase();
          } else if (['trajectories', 'scenes', 'era_economy', 'framework', 'dem_lab', 'routes_places'].indexOf(subParam) !== -1) {
            refState.pendingGeoSubTab = subParam;
          } else {
            refState.pendingGeoSubTab = 'routes_places';
            refState.geoSearch = subParam;
          }
        }
        if (refTab === 'jesus_footsteps' && subParam) {
          refState.pendingJesusRoute = subParam;
        }
        if (refTab === 'era_economy' && subParam) {
          if (subParam === 'matrix' || subParam === 'currency') {
            refState.pendingEraEconView = subParam;
          } else if (/^era[0-9a-z]+$/i.test(subParam)) {
            refState.pendingEraEconId = subParam.toLowerCase();
            refState.pendingEraEconView = 'detail';
          }
        }
        if (refTab === 'intros' && subParam) {
          refState.introsCategory = 'all';
          var introBookNo = /^\d+$/.test(subParam) ? parseInt(subParam, 10) : 0;
          if (introBookNo) {
            refState.introsSearch = '';
            refState.pendingScrollIntroNo = introBookNo;
          } else {
            refState.introsSearch = subParam;
          }
        }
        showRef(refTab, { fromHash: true });
        return;
      }
      if (hash.indexOf('#search') === 0) {
        var q = '';
        if (hash.indexOf('?q=') !== -1) {
          q = decodeURIComponent(hash.split('?q=')[1].split('&')[0]);
        } else if (hash.indexOf('#search/') === 0) {
          q = decodeURIComponent(hash.slice(8));
        }
        showSearch(q, { fromHash: true });
        return;
      }
      if (hash === '#study') {
        openStudyCenter();
        return;
      }
      var m = hash.match(/^#(?:read\/)?([^\/]+)(?:\/(\d+))?(?:\/(\d+))?$/);
      if (m) {
        var bkKey = decodeURIComponent(m[1]).toLowerCase();
        var chap = m[2] ? parseInt(m[2], 10) : 1;
        var sec = m[3] ? parseInt(m[3], 10) : null;
        var targetBookNo = null;
        var num = /^\d+$/.test(bkKey) ? parseInt(bkKey, 10) : NaN;
        if (!isNaN(num) && state.byNo[num]) {
          targetBookNo = num;
        } else if (bkKey === 'undefined') {
          // 舊版網址曾誤寫成 #read/undefined/章，沿用上次閱讀的書卷
          targetBookNo = state.bookNo;
        } else {
          for (var i = 0; i < state.index.length; i++) {
            var b = state.index[i];
            if ([b.dir, b.engs, b.ab, b.zh, b.en].some(function (k) {
              return k && String(k).toLowerCase() === bkKey;
            })) {
              targetBookNo = b.no;
              break;
            }
          }
        }
        if (targetBookNo) {
          if (sec) {
            jumpToVerse(targetBookNo, chap, sec, { fromHash: true });
          } else {
            showReader(targetBookNo, chap, function () { restorePosition(targetBookNo, chap); }, { fromHash: true });
          }
          return;
        }
      }

      // 未知 hash 則回到首頁
      showStart({ fromHash: true });
    } finally {
      setTimeout(function () {
        isNavigatingFromHistory = false;
      }, 50);
    }
  }

  /* ---------- 檢視切換 ---------- */
  function showStart(options) {
    options = options || {};
    el.readerView.hidden = true;
    if (el.planView) el.planView.hidden = true;
    if (el.refView) el.refView.hidden = true;
    if (el.searchView) el.searchView.hidden = true;
    el.startView.hidden = false;
    var meta = state.byNo[state.bookNo];
    if (meta) {
      if (meta.no < FIRST_NT) {
        el.otBook.value = meta.no;
        fillChapSelect(el.otChap, meta.nch, true);
        el.otChap.value = state.chap;
      } else {
        el.ntBook.value = meta.no;
        fillChapSelect(el.ntChap, meta.nch, true);
        el.ntChap.value = state.chap;
      }
    }
    syncVersions();
    renderResumeCard();
    renderStartPlanCard();
    renderDailyVerseWidget();
    window.scrollTo(0, 0);
    updateHash(options);
  }

  function renderResumeCard() {
    var box = document.getElementById('startResume');
    if (!box) return;
    var history = readHistory.filter(function (h) { return state.byNo[h.bookNo]; });
    if (!history.length) { box.hidden = true; return; }

    var last = history[0];
    var sec = savedVerse(last.bookNo, last.chap);
    document.getElementById('startResumeRef').textContent =
      state.byNo[last.bookNo].zh + ' 第 ' + last.chap + ' 章' + (sec ? ' · 第 ' + sec + ' 節' : '');
    var btn = document.getElementById('startResumeBtn');
    btn.onclick = function () { openResume(last.bookNo, last.chap); };

    var recent = history.slice(1, 5);
    var wrap = document.getElementById('startRecent');
    wrap.innerHTML = '';
    if (recent.length) {
      var label = document.createElement('span');
      label.className = 'start-recent-label';
      label.textContent = '最近讀過';
      wrap.appendChild(label);
      recent.forEach(function (h) {
        var chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'start-recent-chip';
        chip.textContent = state.byNo[h.bookNo].zh + ' ' + h.chap;
        chip.addEventListener('click', function () { openResume(h.bookNo, h.chap); });
        wrap.appendChild(chip);
      });
    }
    wrap.hidden = !recent.length;
    box.hidden = false;
  }

  function showReader(no, chap, cb, options) {
    if (typeof cb === 'object' && !options) {
      options = cb;
      cb = null;
    }
    options = options || {};
    no = parseInt(no, 10) || state.bookNo || 1;
    chap = parseInt(chap, 10) || state.chap || 1;
    el.startView.hidden = true;
    if (el.planView) el.planView.hidden = true;
    if (el.refView) el.refView.hidden = true;
    if (el.searchView) el.searchView.hidden = true;
    el.readerView.hidden = false;
    if (workbenchState.isOpen && window.innerWidth <= 900) {
      toggleWorkbench(false);
    }
    measureLayout();
    go(no, chap, cb, options);
  }

  function showPlan(options) {
    options = options || {};
    el.startView.hidden = true;
    el.readerView.hidden = true;
    if (el.refView) el.refView.hidden = true;
    if (el.searchView) el.searchView.hidden = true;
    if (el.planView) el.planView.hidden = false;

    normalisePlans();

    if (options.planId) {
      plans.forEach(function (p, i) {
        if (p.id === options.planId) planIdx = i;
      });
      try { localStorage.setItem('biblia_plan_id', plans[planIdx].id); } catch (e) {}
    }
    if (options.month) {
      planFilterState.month = options.month;
    }

    // 每次開啟讀經計畫時重設週次與搜尋條件，避免跨月/跨計畫週次殘留
    planFilterState.week = 'all';
    planFilterState.query = '';
    if (el.planSearchInput) el.planSearchInput.value = '';
    if (el.planWeekSelect) el.planWeekSelect.value = 'all';

    // 第一次打開時直接切到本月並捲到今天：原本從 1/1 第 1 週列起，今天的進度要往下捲兩百多張卡
    var todayIt = !planOpened && planFilterState.month === 'all'
      ? todayItemOf(currentPlan()) : null;
    planOpened = true;
    if (todayIt && !options.month) planFilterState.month = todayIt.month;
    buildPlanSwitch();
    renderPlan();
    window.scrollTo(0, 0);
    if (todayIt) {
      var target = document.getElementById('plan-item-' + todayIt.id);
      if (target) {
        var barH = el.planView.querySelector('.bar') ? el.planView.querySelector('.bar').getBoundingClientRect().height : 0;
        window.scrollTo({ top: target.getBoundingClientRect().top + window.pageYOffset - barH - 16, behavior: 'instant' });
      }
    }
    updateHash(options);
  }
  var planOpened = false;

  /* ===================== 讀經計畫資料與邏輯 ===================== */
  var PLAN_SOURCES = [
    {
      id: 'church_q4_2026',
      name: 'WOL 教會速讀 (Q4)',
      sub: '一年讀完聖經 (第四季)',
      get: function () { return window.BIBLIA_PLAN_2026_Q4; },
      note: 'WOL 教會 2026 年聖經速讀進度表（第四季，10/1 ~ 12/31，一年讀完聖經進度）'
    },
    {
      id: 'su101_2026',
      name: '每日研經釋義',
      sub: '2026 全年 (365天)',
      get: function () { return window.BIBLIA_PLAN_SU101_2026; },
      note: '國際讀經會台灣總會 2026 年讀經進度表（含聖教會第四季進度，全年 365 天）'
    },
    {
      id: 'church_q3_2026',
      name: 'WOL 教會速讀 (Q3)',
      sub: '一年讀完聖經 (第三季)',
      get: function () { return window.BIBLIA_PLAN_2026_Q3; },
      note: 'WOL 教會 2026 年聖經速讀進度表（第三季，7/1 ~ 9/30，一年讀完聖經進度）'
    }
  ];

  var WEEKDAY = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];

  var initialPlanViewMode = 'table';
  try { initialPlanViewMode = localStorage.getItem('biblia_plan_view_mode') || 'table'; } catch (e) {}

  var plans = [];
  var planIdx = 0;
  var planProgress = loadPlanProgress();
  var planFilterState = {
    month: 'all',
    week: 'all',
    query: '',
    status: 'all',          // 'all' | 'unread' | 'read'
    viewMode: initialPlanViewMode  // 'table' | 'cards'
  };

  function normalisePlans() {
    plans = [];
    PLAN_SOURCES.forEach(function (src) {
      var raw = src.get();
      if (!raw || !raw.items || !raw.items.length) return;

      var items = raw.items.map(function (it) {
        var iso = it.isoDate;
        var wd = it.wd;
        if (!wd && iso) {
          var parts = iso.split('-');
          wd = WEEKDAY[new Date(+parts[0], +parts[1] - 1, +parts[2]).getDay()];
        }
        return {
          id: it.id,
          isoDate: iso,
          date: it.date,
          month: it.month,
          day: it.day,
          week: it.week,
          wd: wd || '',
          rawText: it.rawText || '',
          passages: it.passages || [],
          link: it.link || '',
          src: it.src || ''
        };
      });

      var months = [], weeks = [];
      items.forEach(function (it) {
        if (months.indexOf(it.month) === -1) months.push(it.month);
        if (weeks.indexOf(it.week) === -1) weeks.push(it.week);
      });
      months.sort(function (a, b) { return a - b; });
      weeks.sort(function (a, b) { return a - b; });

      var planType = src.id.indexOf('church_') === 0 ? 'wol' : 'su101';
      var planQuarter = raw.quarter || (src.id === 'church_q4_2026' ? 4 : (src.id === 'church_q3_2026' ? 3 : null));

      plans.push({
        id: src.id,
        type: planType,
        quarter: planQuarter,
        year: raw.year || 2026,
        name: src.name,
        sub: src.sub,
        title: raw.title || src.name,
        subtitle: raw.subtitle || '',
        org: raw.org || '',
        sourceUrl: raw.sourceUrl || '',
        note: src.note,
        coverage: raw.coverage || '',
        coverageNote: raw.coverageNote || '',
        months: months,
        weeks: weeks,
        items: items
      });
    });

    var savedId = null;
    try { savedId = localStorage.getItem('biblia_plan_id'); } catch (e) {}
    planIdx = 0;
    if (savedId) {
      if (savedId === 'church_q3_2026') {
        var iso = todayIso();
        if (plans.some(function (p) { return p.id === 'church_q4_2026' && p.items.some(function (it) { return it.isoDate === iso; }); })) {
          savedId = 'church_q4_2026';
          try { localStorage.setItem('biblia_plan_id', savedId); } catch (e) {}
        }
      }
      plans.forEach(function (p, i) { if (p.id === savedId) planIdx = i; });
    } else {
      var iso = todayIso();
      for (var i = 0; i < plans.length; i++) {
        if (plans[i].items.some(function (it) { return it.isoDate === iso; })) {
          planIdx = i;
          break;
        }
      }
    }
  }

  function computePlanMetrics(plan) {
    if (!plan || !plan.items) return null;
    var p = progressOf(plan);
    var total = plan.items.length;
    var done = 0;

    var byMonth = {};
    (plan.months || []).forEach(function (m) {
      byMonth[m] = {
        month: m,
        total: 0,
        done: 0,
        unread: 0,
        percent: 0,
        quarter: Math.ceil(m / 3)
      };
    });

    var byQuarter = {
      1: { quarter: 1, name: '第一季 (Q1)', total: 0, done: 0, unread: 0, percent: 0, months: [1, 2, 3] },
      2: { quarter: 2, name: '第二季 (Q2)', total: 0, done: 0, unread: 0, percent: 0, months: [4, 5, 6] },
      3: { quarter: 3, name: '第三季 (Q3)', total: 0, done: 0, unread: 0, percent: 0, months: [7, 8, 9] },
      4: { quarter: 4, name: '第四季 (Q4)', total: 0, done: 0, unread: 0, percent: 0, months: [10, 11, 12] }
    };

    plan.items.forEach(function (it) {
      var isDone = !!p[it.id];
      if (isDone) done++;

      var m = it.month;
      if (m && byMonth[m]) {
        byMonth[m].total++;
        if (isDone) byMonth[m].done++;
      }

      var q = plan.quarter || Math.ceil(m / 3);
      if (q && byQuarter[q]) {
        byQuarter[q].total++;
        if (isDone) byQuarter[q].done++;
      }
    });

    Object.keys(byMonth).forEach(function (m) {
      var b = byMonth[m];
      b.unread = b.total - b.done;
      b.percent = b.total ? Math.round((b.done / b.total) * 100) : 0;
    });

    Object.keys(byQuarter).forEach(function (q) {
      var b = byQuarter[q];
      b.unread = b.total - b.done;
      b.percent = b.total ? Math.round((b.done / b.total) * 100) : 0;
    });

    // 決定當前活躍月份與季度的統計
    var activeM = planFilterState.month !== 'all' ? Number(planFilterState.month) : null;
    if (!activeM) {
      var tIt = todayItemOf(plan);
      if (tIt) activeM = tIt.month;
      else if (plan.months && plan.months.length) activeM = plan.months[0];
    }
    var monthMetrics = activeM && byMonth[activeM] ? byMonth[activeM] : null;

    var activeQ = plan.quarter || (activeM ? Math.ceil(activeM / 3) : 4);
    var quarterMetrics = activeQ && byQuarter[activeQ] ? byQuarter[activeQ] : null;

    return {
      total: total,
      done: done,
      unread: total - done,
      percent: total ? Math.round((done / total) * 100) : 0,
      byMonth: byMonth,
      byQuarter: byQuarter,
      activeMonth: activeM,
      monthMetrics: monthMetrics,
      activeQuarter: activeQ,
      quarterMetrics: quarterMetrics
    };
  }

  function currentPlan() { return plans[planIdx] || null; }

  function loadPlanProgress() {
    var bag = {};
    try {
      var raw = localStorage.getItem('biblia_plan_progress');
      if (raw) bag = JSON.parse(raw) || {};
    } catch (e) { bag = {}; }

    return bag;
  }

  function savePlanProgress() {
    try {
      localStorage.setItem('biblia_plan_progress', JSON.stringify(planProgress));
    } catch (e) { /* 忽略 */ }
  }

  function progressOf(plan) {
    if (!planProgress[plan.id]) planProgress[plan.id] = {};
    return planProgress[plan.id];
  }

  function todayIso() {
    var d = new Date();
    function pad(n) { return n < 10 ? '0' + n : '' + n; }
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function todayItemOf(plan) {
    if (!plan) return null;
    var iso = todayIso();
    for (var i = 0; i < plan.items.length; i++) {
      if (plan.items[i].isoDate === iso) return plan.items[i];
    }
    return null;
  }

  /* ---------- 計畫 UI ---------- */
  function buildPlanUI() {
    normalisePlans();
    if (!plans.length) return;

    buildPlanSwitch();

    if (el.planWeekSelect) {
      el.planWeekSelect.addEventListener('change', function () {
        planFilterState.week = el.planWeekSelect.value;
        renderPlanList();
      });
    }

    if (el.planSearchInput) {
      el.planSearchInput.addEventListener('input', function () {
        planFilterState.query = el.planSearchInput.value.trim().toLowerCase();
        renderPlanList();
      });
    }

    if (el.planHomeBtn) el.planHomeBtn.addEventListener('click', showStart);
    if (el.planReaderBtn) el.planReaderBtn.addEventListener('click', function () {
      showReader(state.bookNo, state.chap);
    });
    if (el.planRefBtn) el.planRefBtn.addEventListener('click', function () { showRef(); });

    if (el.planThemeBtn) {
      el.planThemeBtn.addEventListener('click', function () {
        var tInfo = THEMES[state.theme] || THEMES.light;
        applyTheme(tInfo.next);
        save();
        showToast('已切換主題：' + (THEMES[state.theme] ? THEMES[state.theme].name : state.theme));
      });
    }

    if (el.planPrintBtn) {
      el.planPrintBtn.addEventListener('click', function () {
        window.print();
      });
    }

    if (el.planModeTableBtn) {
      el.planModeTableBtn.addEventListener('click', function () {
        planFilterState.viewMode = 'table';
        try { localStorage.setItem('biblia_plan_view_mode', 'table'); } catch (e) {}
        updatePlanViewModeButtons();
        renderPlanList();
      });
    }

    if (el.planModeCardsBtn) {
      el.planModeCardsBtn.addEventListener('click', function () {
        planFilterState.viewMode = 'cards';
        try { localStorage.setItem('biblia_plan_view_mode', 'cards'); } catch (e) {}
        updatePlanViewModeButtons();
        renderPlanList();
      });
    }

    var statusBtns = [
      { btn: el.planStatusAllBtn, status: 'all' },
      { btn: el.planStatusUnreadBtn, status: 'unread' },
      { btn: el.planStatusReadBtn, status: 'read' }
    ];
    statusBtns.forEach(function (item) {
      if (item.btn) {
        item.btn.addEventListener('click', function () {
          planFilterState.status = item.status;
          statusBtns.forEach(function (s) {
            if (s.btn) s.btn.classList.toggle('active', s.status === item.status);
          });
          renderPlanList();
        });
      }
    });

    updatePlanViewModeButtons();

    if (el.planMarkTodayBtn) {
      el.planMarkTodayBtn.addEventListener('click', function () {
        var plan = currentPlan();
        var todayIt = todayItemOf(plan);
        if (!todayIt) return;
        var p = progressOf(plan);
        p[todayIt.id] = !p[todayIt.id];
        savePlanProgress();
        updatePlanStats();
        renderMonthTabs(plan);
        renderPlanList();
      });
    }

    if (el.planJumpTodayBtn) {
      el.planJumpTodayBtn.addEventListener('click', function () {
        var plan = currentPlan();
        var todayIt = todayItemOf(plan);
        if (!todayIt) {
          alert('今天（' + todayIso() + '）不在目前計畫的進度範圍內。');
          return;
        }
        planFilterState.month = todayIt.month;
        planFilterState.week = 'all';
        planFilterState.query = '';
        if (el.planSearchInput) el.planSearchInput.value = '';
        renderPlan(function () {
          var target = document.getElementById('plan-item-' + todayIt.id);
          if (target) {
            target.scrollIntoView({ behavior: 'smooth', block: 'center' });
            target.classList.add('plan-target-highlight');
            setTimeout(function () { target.classList.remove('plan-target-highlight'); }, 2400);
          }
        });
      });
    }

    if (el.startPlanBtn) el.startPlanBtn.addEventListener('click', showPlan);
    if (el.readerPlanBtn) el.readerPlanBtn.addEventListener('click', showPlan);
  }

  function updatePlanViewModeButtons() {
    if (el.planModeTableBtn) el.planModeTableBtn.classList.toggle('active', planFilterState.viewMode === 'table');
    if (el.planModeCardsBtn) el.planModeCardsBtn.classList.toggle('active', planFilterState.viewMode === 'cards');
  }

  function buildPlanSwitch() {
    if (!el.planSwitch) return;
    el.planSwitch.innerHTML = '';
    if (plans.length <= 1) {
      el.planSwitch.hidden = true;
      return;
    }
    el.planSwitch.hidden = false;
    plans.forEach(function (p, i) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'plan-switch-btn' + (i === planIdx ? ' active' : '');
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', i === planIdx ? 'true' : 'false');
      btn.innerHTML = '<span class="plan-switch-main sw-name">' + escapeHtml(p.name) + '</span>' +
                      '<span class="plan-switch-sub sw-sub">' + escapeHtml(p.sub) + '</span>';
      btn.addEventListener('click', function () {
        if (planIdx === i) return;
        planIdx = i;
        try { localStorage.setItem('biblia_plan_id', p.id); } catch (e) {}
        var todayIt = todayItemOf(p);
        if (todayIt) {
          planFilterState.month = todayIt.month;
        } else if (p.months && p.months.length && p.months.indexOf(planFilterState.month) === -1) {
          planFilterState.month = p.months[0];
        } else {
          planFilterState.month = 'all';
        }
        planFilterState.week = 'all';
        planFilterState.query = '';
        if (el.planSearchInput) el.planSearchInput.value = '';
        if (el.planWeekSelect) el.planWeekSelect.value = 'all';
        buildPlanSwitch();
        renderPlan();
        updateHash();
      });
      el.planSwitch.appendChild(btn);
    });
  }

  function renderStartPlanCard() {
    if (!el.startPlanTodayBox) return;
    normalisePlans();
    if (!plans.length) return;

    var iso = todayIso();
    var parts = iso.split('-');
    var d = new Date(+parts[0], +parts[1] - 1, +parts[2]);
    var dateLabel = (+parts[1]) + ' 月 ' + (+parts[2]) + ' 日 ' + WEEKDAY[d.getDay()];
    if (el.startPlanDate) el.startPlanDate.textContent = dateLabel;

    el.startPlanTodayBox.innerHTML = '';
    var frag = document.createDocumentFragment();

    // 篩選首頁卡片：若已有進行中的同系列進度（如 Q4），不需在首頁展示已結束的舊季度（如 Q3）
    var visiblePlans = plans.filter(function (plan) {
      var it = todayItemOf(plan);
      if (it) return true;
      var lastIso = plan.items.length ? plan.items[plan.items.length - 1].isoDate : '';
      if (lastIso && iso > lastIso) {
        var hasActiveCounterpart = plans.some(function (other) {
          return other.id !== plan.id && other.id.indexOf('church_') === 0 && todayItemOf(other);
        });
        if (hasActiveCounterpart) return false;
      }
      return true;
    });

    visiblePlans.forEach(function (plan) {
      var it = todayItemOf(plan);
      var firstIso = plan.items.length ? plan.items[0].isoDate : '';
      var lastIso = plan.items.length ? plan.items[plan.items.length - 1].isoDate : '';

      var card = document.createElement('div');
      card.className = 'start-plan-subcard';

      var top = document.createElement('div');
      top.className = 'start-plan-subtop';

      var name = document.createElement('span');
      name.className = 'start-plan-subname';
      name.textContent = plan.name;
      top.appendChild(name);

      if (it) {
        var p = progressOf(plan);
        var done = !!p[it.id];
        var chk = document.createElement('label');
        chk.className = 'start-plan-chk';
        var box = document.createElement('input');
        box.type = 'checkbox';
        box.checked = done;
        box.addEventListener('change', function () {
          p[it.id] = box.checked;
          savePlanProgress();
          renderStartPlanCard();
        });
        chk.appendChild(box);
        var chkText = document.createElement('span');
        chkText.textContent = done ? '今日已讀 ✓' : '標為已讀';
        chk.appendChild(chkText);
        top.appendChild(chk);
      }
      card.appendChild(top);

      var body = document.createElement('div');
      body.className = 'start-plan-subbody';
      if (it) {
        var rawT = document.createElement('div');
        rawT.className = 'start-plan-rawtext';
        rawT.textContent = it.rawText;
        if (it.passages && it.passages.length) {
          rawT.title = '點擊前往閱讀今日進度經文（和合本）';
          rawT.style.cursor = 'pointer';
          rawT.addEventListener('click', function () {
            var p0 = it.passages[0];
            var sChap = parseInt(p0.startChap || p0.chap, 10) || 1;
            var sVerse = parseInt(p0.startVerse || p0.secStart || p0.sec, 10) || 1;
            var eVerse = parseInt(p0.endVerse || p0.secEnd, 10) || (p0.startVerse ? sVerse : null);
            if (!state.on['zh_unv']) {
              state.on['zh_unv'] = true;
              syncVersions();
            }
            jumpToVerse(p0.bookNo, sChap, sVerse, eVerse);
          });
        }
        body.appendChild(rawT);

        if (it.passages && it.passages.length) {
          body.appendChild(passageChips(it.passages));
        }

        // 月完成度與季完成度徽章指示
        var metrics = computePlanMetrics(plan);
        if (metrics) {
          var statPill = document.createElement('div');
          statPill.className = 'start-plan-stats-pill';
          statPill.style.cssText = 'font-size:0.75rem; color:var(--fg-dim); font-weight:700; margin-top:5px; display:flex; align-items:center; gap:8px; flex-wrap:wrap;';
          if (plan.type === 'wol') {
            var qText = (plan.quarter ? ('第 ' + plan.quarter + ' 季完成度 ') : '季完成度 ') + metrics.percent + '%';
            var mText = metrics.monthMetrics ? (metrics.monthMetrics.month + '月完成度 ' + metrics.monthMetrics.percent + '%') : '';
            statPill.innerHTML = '<span style="color:var(--accent);">🌿 ' + escapeHtml(qText) + '</span>' + (mText ? '<span>· ' + escapeHtml(mText) + '</span>' : '');
          } else {
            var mText2 = metrics.monthMetrics ? (metrics.monthMetrics.month + '月完成度 ' + metrics.monthMetrics.percent + '%') : '';
            var allText = '全年完成度 ' + metrics.percent + '%';
            statPill.innerHTML = '<span style="color:var(--accent);">📖 ' + escapeHtml(mText2 || allText) + '</span>' + (mText2 ? '<span>· ' + escapeHtml(allText) + '</span>' : '');
          }
          body.appendChild(statPill);
        }

        var subFoot = document.createElement('div');
        subFoot.style.cssText = 'display:flex; justify-content:flex-end; align-items:center; margin-top:4px;';
        var jumpPlanBtn = document.createElement('button');
        jumpPlanBtn.type = 'button';
        jumpPlanBtn.className = 'btn btn-ghost btn-sm';
        jumpPlanBtn.style.padding = '2px 8px';
        jumpPlanBtn.style.fontSize = '0.75rem';
        jumpPlanBtn.textContent = plan.type === 'wol' ? '查看季進度表 →' : '查看每月進度表 →';
        jumpPlanBtn.addEventListener('click', function () {
          showPlan({ planId: plan.id, month: it.month });
        });
        subFoot.appendChild(jumpPlanBtn);
        body.appendChild(subFoot);

      } else {
        var nodata = document.createElement('div');
        nodata.className = 'start-plan-nodata';
        if (firstIso && iso < firstIso) {
          nodata.textContent = '將於 ' + plan.items[0].date + ' 開始';
        } else if (lastIso && iso > lastIso) {
          nodata.textContent = '已於 ' + plan.items[plan.items.length - 1].date + ' 結束';
        } else {
          nodata.textContent = '今日非此計畫進度日';
        }
        body.appendChild(nodata);
      }
      card.appendChild(body);
      frag.appendChild(card);
    });

    el.startPlanTodayBox.appendChild(frag);
  }

  function renderPlan(cb) {
    var plan = currentPlan();
    if (!plan) return;

    if (el.planHeadTitle) {
      el.planHeadTitle.textContent = plan.type === 'wol' ? (plan.name + ' 季進度表') : '讀經釋義每月進度表';
    }
    if (el.planTitle) el.planTitle.textContent = plan.title;
    if (el.planSubtitle) {
      el.planSubtitle.textContent = plan.subtitle || (plan.sub + (plan.org ? ' · ' + plan.org : ''));
    }
    if (el.planBadgeType) {
      el.planBadgeType.textContent = plan.type === 'wol' ? (plan.quarter ? ('2026 第 ' + plan.quarter + ' 季速讀進度') : '季進度') : '2026 全年釋義每月進度';
    }
    if (el.planSource) {
      el.planSource.innerHTML = '';
      if (plan.coverage) {
        var span = document.createElement('span');
        span.className = 'plan-coverage-badge';
        span.textContent = plan.coverage;
        el.planSource.appendChild(span);
      }
      if (plan.sourceUrl) {
        var a = document.createElement('a');
        a.href = plan.sourceUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = plan.org ? ('來源：' + plan.org + ' ↗') : '官方網頁 ↗';
        el.planSource.appendChild(a);
      }
      if (plan.note) {
        var noteSpan = document.createElement('span');
        noteSpan.textContent = plan.note;
        el.planSource.appendChild(noteSpan);
      }
    }

    renderMonthTabs(plan);
    renderWeekSelect(plan);
    updatePlanStats();
    renderPlanList();
    if (cb) cb();
  }

  function renderMonthTabs(plan) {
    if (!el.planMonthTabs) return;
    el.planMonthTabs.innerHTML = '';
    var frag = document.createDocumentFragment();

    var metrics = computePlanMetrics(plan);

    var allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'plan-tab' + (planFilterState.month === 'all' ? ' active' : '');
    allBtn.innerHTML = '全部 (' + plan.items.length + '天)<span class="tab-badge">' + (metrics ? metrics.percent + '%' : '') + '</span>';
    allBtn.addEventListener('click', function () {
      planFilterState.month = 'all';
      planFilterState.week = 'all';
      renderWeekSelect(plan);
      renderMonthTabs(plan);
      updatePlanStats();
      renderPlanList();
      updateHash();
    });
    frag.appendChild(allBtn);

    plan.months.forEach(function (m) {
      var count = plan.items.filter(function (it) { return it.month === m; }).length;
      var b = (metrics && metrics.byMonth) ? metrics.byMonth[m] : null;
      var pctText = b ? (b.percent + '%') : (count + '天');

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'plan-tab' + (planFilterState.month === m ? ' active' : '');
      btn.innerHTML = m + ' 月 (' + count + ')<span class="tab-badge">' + pctText + '</span>';
      btn.title = m + ' 月進度：已讀 ' + (b ? b.done : 0) + ' / ' + count + ' 天（' + (b ? b.unread : count) + ' 天未讀，完成度 ' + pctText + '）';
      btn.addEventListener('click', function () {
        planFilterState.month = m;
        planFilterState.week = 'all';
        renderWeekSelect(plan);
        renderMonthTabs(plan);
        updatePlanStats();
        renderPlanList();
        updateHash();
      });
      frag.appendChild(btn);
    });

    el.planMonthTabs.appendChild(frag);
  }

  function renderWeekSelect(plan) {
    if (!el.planWeekSelect) return;
    // 依據當前選取的月份，動態篩選出該月實際涵蓋的週次清單
    var availableWeeks = [];
    var itemsInMonth = (planFilterState.month === 'all')
      ? plan.items
      : plan.items.filter(function (it) { return it.month === planFilterState.month; });

    var seenWeeks = {};
    itemsInMonth.forEach(function (it) {
      if (it.week && !seenWeeks[it.week]) {
        seenWeeks[it.week] = true;
        availableWeeks.push(it.week);
      }
    });
    availableWeeks.sort(function (a, b) { return a - b; });

    // 若當前所選的週次不在該月的週次內，自動重設為 'all'
    if (planFilterState.week !== 'all' && availableWeeks.indexOf(+planFilterState.week) === -1) {
      planFilterState.week = 'all';
    }

    el.planWeekSelect.innerHTML = '<option value="all">所有週次' + (planFilterState.month !== 'all' ? ' (' + planFilterState.month + '月)' : '') + '</option>';
    availableWeeks.forEach(function (w) {
      var o = document.createElement('option');
      o.value = w;
      o.textContent = '第 ' + w + ' 週';
      if (String(planFilterState.week) === String(w)) o.selected = true;
      el.planWeekSelect.appendChild(o);
    });
    el.planWeekSelect.value = planFilterState.week;
  }

  function computeReadingStreaks() {
    var allDays = {};
    try {
      var prog = planProgress || {};
      (plans || []).forEach(function (pl) {
        var pMap = prog[pl.id];
        if (pMap && typeof pMap === 'object') {
          (pl.items || []).forEach(function (it) {
            if (pMap[it.id]) {
              if (it.isoDate) allDays[it.isoDate] = true;
              if (it.date) allDays[it.date] = true;
            }
          });
        }
      });
      Object.keys(prog).forEach(function (pk) {
        if (prog[pk] && typeof prog[pk] === 'object') {
          Object.keys(prog[pk]).forEach(function (k) { if (prog[pk][k]) allDays[k] = true; });
        }
      });
    } catch (e) {}

    (readHistory || []).forEach(function (h) {
      if (h.time) {
        var parts = h.time.split(' ')[0];
        if (parts) allDays['2026/' + parts] = true;
      }
    });

    var today = new Date();
    var streak = 0;
    var checkDate = new Date(today);

    for (var i = 0; i < 365; i++) {
      var y = checkDate.getFullYear();
      var m = checkDate.getMonth() + 1;
      var d = checkDate.getDate();
      var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
      var kIso = y + '-' + pad(m) + '-' + pad(d);

      var isHit = Object.keys(allDays).some(function (k) {
        return k.indexOf(kIso) !== -1 || k.indexOf(m + '/' + d) !== -1 || k.indexOf(pad(m) + '/' + pad(d)) !== -1;
      });

      if (isHit || (i === 0 && streak === 0)) {
        if (isHit) streak++;
        checkDate.setDate(checkDate.getDate() - 1);
      } else {
        break;
      }
    }
    return streak;
  }

  function updatePlanStats() {
    var plan = currentPlan();
    if (!plan) return;
    var metrics = computePlanMetrics(plan);
    if (!metrics) return;

    var p = progressOf(plan);

    // 1. 全計畫總累計完成度
    if (el.planStatsPercent) el.planStatsPercent.textContent = metrics.percent + '%';
    if (el.planStatsCount) el.planStatsCount.textContent = '已完成 ' + metrics.done + ' / ' + metrics.total + ' 天';
    if (el.planStatsUnread) el.planStatsUnread.textContent = '未讀 ' + metrics.unread + ' 天';
    if (el.planProgressFill) el.planProgressFill.style.width = metrics.percent + '%';
    if (el.planProgressBar) el.planProgressBar.setAttribute('aria-valuenow', metrics.percent);

    // 2. 月完成度 (Monthly Completion Rate)
    if (el.planMonthMetricBox) {
      if (metrics.monthMetrics) {
        el.planMonthMetricBox.style.display = '';
        var mm = metrics.monthMetrics;
        if (el.planMonthTitle) el.planMonthTitle.textContent = mm.month + ' 月完成度';
        if (el.planMonthPercent) el.planMonthPercent.textContent = mm.percent + '%';
        if (el.planMonthCount) el.planMonthCount.textContent = '已完成 ' + mm.done + ' / ' + mm.total + ' 天';
        if (el.planMonthUnread) el.planMonthUnread.textContent = '未讀 ' + mm.unread + ' 天';
        if (el.planMonthProgressFill) el.planMonthProgressFill.style.width = mm.percent + '%';
        if (el.planMonthProgressBar) el.planMonthProgressBar.setAttribute('aria-valuenow', mm.percent);
      } else {
        el.planMonthMetricBox.style.display = 'none';
      }
    }

    // 3. 季完成度 (Quarterly Completion Rate)
    if (el.planQuarterMetricBox) {
      if (metrics.quarterMetrics) {
        el.planQuarterMetricBox.style.display = '';
        var qm = metrics.quarterMetrics;
        if (el.planQuarterTitle) el.planQuarterTitle.textContent = (qm.name || ('第 ' + qm.quarter + ' 季')) + ' 完成度';
        if (el.planQuarterPercent) el.planQuarterPercent.textContent = qm.percent + '%';
        if (el.planQuarterCount) el.planQuarterCount.textContent = '已完成 ' + qm.done + ' / ' + qm.total + ' 天';
        if (el.planQuarterUnread) el.planQuarterUnread.textContent = '未讀 ' + qm.unread + ' 天';
        if (el.planQuarterProgressFill) el.planQuarterProgressFill.style.width = qm.percent + '%';
        if (el.planQuarterProgressBar) el.planQuarterProgressBar.setAttribute('aria-valuenow', qm.percent);
      } else {
        el.planQuarterMetricBox.style.display = 'none';
      }
    }

    // 4. WOL 季計畫專屬分解卡片
    if (el.planQuarterBreakdown && el.planQuarterBreakdownGrid) {
      if (plan.type === 'wol' && plan.quarter) {
        el.planQuarterBreakdown.style.display = '';
        el.planQuarterBreakdownGrid.innerHTML = '';
        var qMonths = metrics.quarterMetrics ? metrics.quarterMetrics.months : plan.months;
        (qMonths || []).forEach(function (m) {
          var b = metrics.byMonth[m] || { total: 0, done: 0, unread: 0, percent: 0 };
          var item = document.createElement('div');
          item.className = 'breakdown-item' + (planFilterState.month === m ? ' active' : '');
          item.innerHTML =
            '<div class="breakdown-item-head"><span>' + m + ' 月</span><span style="color:var(--accent);">' + b.percent + '%</span></div>' +
            '<div class="plan-progress-bar" style="height:5px; margin:3px 0 4px;"><div class="plan-progress-fill plan-fill-month" style="width:' + b.percent + '%;"></div></div>' +
            '<div class="breakdown-item-foot"><span>已讀 ' + b.done + '/' + b.total + '</span><span style="color:#d97706;">未讀 ' + b.unread + '</span></div>';
          item.addEventListener('click', function () {
            planFilterState.month = (planFilterState.month === m) ? 'all' : m;
            planFilterState.week = 'all';
            renderWeekSelect(plan);
            renderMonthTabs(plan);
            updatePlanStats();
            renderPlanList();
          });
          el.planQuarterBreakdownGrid.appendChild(item);
        });
      } else {
        el.planQuarterBreakdown.style.display = 'none';
      }
    }

    if (el.planStreakBadge) {
      var streaks = computeReadingStreaks();
      el.planStreakBadge.textContent = '🔥 連續 ' + streaks + ' 天';
      el.planStreakBadge.title = '持續讀經 ' + streaks + ' 天！堅持不懈，生命豐盛！';
    }

    var todayIt = todayItemOf(plan);
    if (el.planMarkTodayBtn) {
      if (todayIt) {
        var todayDone = !!p[todayIt.id];
        el.planMarkTodayBtn.disabled = false;
        el.planMarkTodayBtn.textContent = todayDone ? '✓ 今日已讀（點擊取消）' : '✓ 標記今天已讀';
        el.planMarkTodayBtn.classList.toggle('done', todayDone);
      } else {
        el.planMarkTodayBtn.disabled = true;
        el.planMarkTodayBtn.textContent = '今天非進度日';
        el.planMarkTodayBtn.classList.remove('done');
      }
    }
  }

  function renderPlanList() {
    if (!el.planList) return;
    var plan = currentPlan();
    if (!plan) return;

    var p = progressOf(plan);

    // 容錯防護：若當前週次在當前選取的月份範圍內不存在，自動重置為 'all'，避免月份切換時清單空白
    if (planFilterState.week !== 'all' && planFilterState.month !== 'all') {
      var weekExistsInMonth = plan.items.some(function (it) {
        return it.month === planFilterState.month && String(it.week) === String(planFilterState.week);
      });
      if (!weekExistsInMonth) {
        planFilterState.week = 'all';
        if (el.planWeekSelect) el.planWeekSelect.value = 'all';
      }
    }

    // 首先按月份、週次、關鍵字篩選出基礎集合
    var inScope = plan.items.filter(function (it) {
      if (planFilterState.month !== 'all' && it.month !== planFilterState.month) return false;
      if (planFilterState.week !== 'all' && String(it.week) !== String(planFilterState.week)) return false;
      if (planFilterState.query) {
        var q = planFilterState.query;
        var inRaw = it.rawText.toLowerCase().indexOf(q) !== -1;
        var inDate = it.date.indexOf(q) !== -1 || (it.isoDate && it.isoDate.indexOf(q) !== -1);
        var inPass = it.passages.some(function (pass) {
          var b = state.byNo[pass.bookNo];
          return (b && b.zh.indexOf(q) !== -1) || pass.label.toLowerCase().indexOf(q) !== -1;
        });
        if (!inRaw && !inDate && !inPass) return false;
      }
      return true;
    });

    // 計算當前範圍內的已讀與未讀計數
    var scopeRead = 0, scopeUnread = 0;
    inScope.forEach(function (it) {
      if (p[it.id]) scopeRead++;
      else scopeUnread++;
    });

    if (el.pillUnreadCount) el.pillUnreadCount.textContent = scopeUnread;
    if (el.pillReadCount) el.pillReadCount.textContent = scopeRead;

    // 根據狀態（全部 / 未讀 / 已讀完）進行過濾
    var filtered = inScope.filter(function (it) {
      if (planFilterState.status === 'unread') return !p[it.id];
      if (planFilterState.status === 'read') return !!p[it.id];
      return true;
    });

    // 更新抬頭資訊
    if (el.planSectionTitle) {
      if (plan.type === 'wol') {
        el.planSectionTitle.textContent = (plan.quarter ? ('2026年 第 ' + plan.quarter + ' 季聖經速讀進度表') : 'WOL 聖經速讀進度表');
      } else {
        el.planSectionTitle.textContent = (planFilterState.month !== 'all' ? ('2026年 ' + planFilterState.month + ' 月 每日研經釋義每月進度表') : '2026 全年 每日研經釋義進度表');
      }
    }
    if (el.planSectionSubtitle) {
      if (plan.type === 'wol') {
        el.planSectionSubtitle.textContent = plan.subtitle || (plan.coverage ? '涵蓋範圍：' + plan.coverage : '');
      } else {
        el.planSectionSubtitle.textContent = (planFilterState.month !== 'all' ? (planFilterState.month + ' 月完整每日進度與釋義連結') : '國際讀經會台灣總會 365 天讀經進度');
      }
    }
    if (el.planSectionQuickStats) {
      var pct = inScope.length ? Math.round((scopeRead / inScope.length) * 100) : 0;
      el.planSectionQuickStats.textContent = '此範圍共 ' + inScope.length + ' 天（已讀完 ' + scopeRead + ' 天 · 未讀 ' + scopeUnread + ' 天 · 完成率 ' + pct + '%）';
    }

    el.planList.innerHTML = '';
    if (!filtered.length) {
      var emp = document.createElement('div');
      emp.className = 'plan-empty';
      if (planFilterState.status === 'unread' && scopeRead > 0 && scopeUnread === 0) {
        emp.innerHTML = '🎉 <strong>太棒了！</strong>目前所選範圍的讀經進度已全部讀完！';
      } else {
        emp.textContent = '沒有符合條件的讀經進度';
      }
      el.planList.appendChild(emp);
      return;
    }

    if (planFilterState.viewMode === 'table') {
      renderPlanTable(filtered, plan);
    } else {
      renderPlanCards(filtered, plan);
    }
  }

  function renderPlanTable(filtered, plan) {
    var p = progressOf(plan);
    var todayStr = todayIso();

    var wrap = document.createElement('div');
    wrap.className = 'plan-table-wrap';

    var table = document.createElement('table');
    table.className = 'plan-table';

    var thead = document.createElement('thead');
    thead.innerHTML =
      '<tr>' +
        '<th style="width:115px;">閱讀狀態</th>' +
        '<th style="width:115px;">日期</th>' +
        '<th style="width:85px;">週次</th>' +
        '<th>讀經進度經文</th>' +
        '<th style="width:130px;">研經釋義</th>' +
        '<th style="width:90px; text-align:right;">直達研讀</th>' +
      '</tr>';
    table.appendChild(thead);

    var tbody = document.createElement('tbody');

    filtered.forEach(function (it) {
      var isToday = (it.isoDate === todayStr);
      var done = !!p[it.id];

      var tr = document.createElement('tr');
      tr.className = 'plan-table-row' + (done ? ' done' : '') + (isToday ? ' today' : '');
      tr.id = 'plan-item-' + it.id;

      // Col 1: 閱讀狀態 Checkbox + 標籤
      var tdStatus = document.createElement('td');
      var chkLabel = document.createElement('label');
      chkLabel.className = 'plan-table-chk-label';
      var box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = done;
      box.setAttribute('aria-label', it.date + ' ' + it.rawText + ' 已讀完打卡');

      var tag = document.createElement('span');
      tag.className = 'plan-status-tag ' + (done ? 'tag-done' : 'tag-unread');
      tag.textContent = done ? '✓ 已讀完' : '未讀';

      box.addEventListener('change', function () {
        var isChecked = box.checked;
        p[it.id] = isChecked;
        savePlanProgress();
        tr.classList.toggle('done', isChecked);
        tag.className = 'plan-status-tag ' + (isChecked ? 'tag-done' : 'tag-unread');
        tag.textContent = isChecked ? '✓ 已讀完' : '未讀';
        updatePlanStats();
        renderMonthTabs(plan);
        if (planFilterState.status !== 'all') {
          renderPlanList();
        }
      });
      chkLabel.appendChild(box);
      chkLabel.appendChild(tag);
      tdStatus.appendChild(chkLabel);
      tr.appendChild(tdStatus);

      // Col 2: 日期
      var tdDate = document.createElement('td');
      var dateSpan = document.createElement('span');
      dateSpan.className = 'plan-table-date';
      dateSpan.textContent = it.date;
      tdDate.appendChild(dateSpan);

      var wdSpan = document.createElement('span');
      wdSpan.className = 'plan-table-wd';
      wdSpan.textContent = it.wd;
      tdDate.appendChild(wdSpan);

      if (isToday) {
        var tPill = document.createElement('span');
        tPill.className = 'plan-table-today-pill';
        tPill.textContent = '今日';
        tdDate.appendChild(tPill);
      }
      tr.appendChild(tdDate);

      // Col 3: 週次
      var tdWeek = document.createElement('td');
      if (it.week) {
        var wBadge = document.createElement('span');
        wBadge.className = 'plan-table-week-badge';
        wBadge.textContent = '第 ' + it.week + ' 週';
        tdWeek.appendChild(wBadge);
      }
      tr.appendChild(tdWeek);

      // Col 4: 經文
      var tdRef = document.createElement('td');
      var refTitle = document.createElement('div');
      refTitle.className = 'plan-table-ref-title';
      refTitle.textContent = it.rawText;
      if (it.passages && it.passages.length) {
        refTitle.title = '點擊前往閱讀今日進度經文（和合本）';
        refTitle.addEventListener('click', function () {
          var p0 = it.passages[0];
          var sChap = parseInt(p0.startChap || p0.chap, 10) || 1;
          var sVerse = parseInt(p0.startVerse || p0.secStart || p0.sec, 10) || 1;
          var eVerse = parseInt(p0.endVerse || p0.secEnd, 10) || (p0.startVerse ? sVerse : null);
          if (!state.on['zh_unv']) {
            state.on['zh_unv'] = true;
            syncVersions();
          }
          jumpToVerse(p0.bookNo, sChap, sVerse, eVerse);
        });
      }
      tdRef.appendChild(refTitle);

      if (it.passages && it.passages.length) {
        var pWrap = passageChips(it.passages);
        pWrap.classList.add('plan-table-passages');
        tdRef.appendChild(pWrap);
      }
      tr.appendChild(tdRef);

      // Col 5: 釋義連結
      var tdLink = document.createElement('td');
      if (it.link) {
        var aLink = document.createElement('a');
        aLink.className = 'plan-table-link';
        aLink.href = it.link;
        aLink.target = '_blank';
        aLink.rel = 'noopener noreferrer';
        aLink.textContent = it.src === 'plan' ? '整季進度表 ↗' : '看當日釋義 ↗';
        tdLink.appendChild(aLink);
      } else {
        var spanNoLink = document.createElement('span');
        spanNoLink.style.color = 'var(--fg-mute)';
        spanNoLink.style.fontSize = '.75rem';
        spanNoLink.textContent = plan.type === 'wol' ? '速讀經文' : '進度經文';
        tdLink.appendChild(spanNoLink);
      }
      tr.appendChild(tdLink);

      // Col 6: 直達閱讀
      var tdAction = document.createElement('td');
      tdAction.style.textAlign = 'right';
      if (it.passages && it.passages.length) {
        var readBtn = document.createElement('button');
        readBtn.type = 'button';
        readBtn.className = 'plan-pass-btn';
        readBtn.innerHTML = '<span class="plan-pass-icon" aria-hidden="true">📖</span> 研讀';
        readBtn.title = '在閱讀器中研讀 ' + it.rawText;
        readBtn.addEventListener('click', function () {
          var p0 = it.passages[0];
          var sChap = parseInt(p0.startChap || p0.chap, 10) || 1;
          var sVerse = parseInt(p0.startVerse || p0.secStart || p0.sec, 10) || 1;
          var eVerse = parseInt(p0.endVerse || p0.secEnd, 10) || (p0.startVerse ? sVerse : null);
          if (!state.on['zh_unv']) {
            state.on['zh_unv'] = true;
            syncVersions();
          }
          jumpToVerse(p0.bookNo, sChap, sVerse, eVerse);
        });
        tdAction.appendChild(readBtn);
      }
      tr.appendChild(tdAction);

      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    wrap.appendChild(table);
    el.planList.appendChild(wrap);
  }

  function renderPlanCards(filtered, plan) {
    var byWeek = {};
    filtered.forEach(function (it) {
      var w = it.week || 0;
      if (!byWeek[w]) byWeek[w] = [];
      byWeek[w].push(it);
    });

    var todayStr = todayIso();
    var frag = document.createDocumentFragment();

    Object.keys(byWeek).sort(function (a, b) { return a - b; }).forEach(function (w) {
      var sec = document.createElement('section');
      sec.className = 'plan-week-section';

      if (w !== '0') {
        var head = document.createElement('h2');
        head.className = 'plan-week-title';
        head.textContent = '第 ' + w + ' 週';
        sec.appendChild(head);
      }

      var grid = document.createElement('div');
      grid.className = 'plan-grid';
      byWeek[w].forEach(function (it) {
        grid.appendChild(buildPlanItemCard(plan, it, it.isoDate === todayStr));
      });
      sec.appendChild(grid);
      frag.appendChild(sec);
    });

    el.planList.appendChild(frag);
  }

  function buildPlanItemCard(plan, it, isToday) {
    var p = progressOf(plan);
    var done = !!p[it.id];

    var card = document.createElement('div');
    card.className = 'plan-card' + (done ? ' done' : '') + (isToday ? ' today' : '');
    card.id = 'plan-item-' + it.id;

    var head = document.createElement('div');
    head.className = 'plan-card-head';

    var dateBadge = document.createElement('div');
    dateBadge.className = 'plan-card-date';
    dateBadge.innerHTML = '<span class="plan-date-num">' + escapeHtml(it.date) + '</span>' +
                          '<span class="plan-date-wd">' + escapeHtml(it.wd) + '</span>';
    head.appendChild(dateBadge);

    if (isToday) {
      var todayPill = document.createElement('span');
      todayPill.className = 'plan-today-pill';
      todayPill.textContent = '今日';
      head.appendChild(todayPill);
    }

    var chk = document.createElement('label');
    chk.className = 'plan-chk';
    var box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = done;
    box.addEventListener('change', function () {
      p[it.id] = box.checked;
      savePlanProgress();
      card.classList.toggle('done', box.checked);
      updatePlanStats();
      renderMonthTabs(plan);
      if (planFilterState.status !== 'all') {
        renderPlanList();
      }
    });
    chk.appendChild(box);
    var mark = document.createElement('span');
    mark.className = 'plan-chk-mark';
    mark.setAttribute('aria-hidden', 'true');
    chk.appendChild(mark);
    head.appendChild(chk);
    card.appendChild(head);

    var body = document.createElement('div');
    body.className = 'plan-card-body';

    var ref = document.createElement('div');
    ref.className = 'plan-card-ref';
    ref.textContent = it.rawText;
    if (it.passages && it.passages.length) {
      ref.title = '點擊前往閱讀此進度經文（和合本）';
      ref.style.cursor = 'pointer';
      ref.addEventListener('click', function () {
        var p0 = it.passages[0];
        var sChap = parseInt(p0.startChap || p0.chap, 10) || 1;
        var sVerse = parseInt(p0.startVerse || p0.secStart || p0.sec, 10) || 1;
        var eVerse = parseInt(p0.endVerse || p0.secEnd, 10) || (p0.startVerse ? sVerse : null);
        if (!state.on['zh_unv']) {
          state.on['zh_unv'] = true;
          syncVersions();
        }
        jumpToVerse(p0.bookNo, sChap, sVerse, eVerse);
      });
    }
    body.appendChild(ref);

    if (it.passages && it.passages.length) body.appendChild(passageChips(it.passages));

    if (it.link) {
      var a = document.createElement('a');
      a.className = 'plan-card-link';
      a.href = it.link;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = it.src === 'plan' ? '看整季進度表 ↗' : '看當日釋義 ↗';
      body.appendChild(a);
    }

    card.appendChild(body);
    return card;
  }

  function passageChips(passages) {
    var wrap = document.createElement('div');
    wrap.className = 'plan-passages';
    (passages || []).forEach(function (pass) {
      var bMeta = state.byNo[pass.bookNo];
      var bookName = bMeta ? bMeta.zh : (pass.bookZh || '');
      var startChap = parseInt(pass.startChap || pass.chap, 10) || 1;
      var endChap = parseInt(pass.endChap || pass.startChap || pass.chap, 10) || startChap;
      var startVerse = parseInt(pass.startVerse || pass.secStart || pass.sec, 10) || 1;
      var endVerse = parseInt(pass.endVerse || pass.secEnd || pass.sec, 10) || (pass.startVerse ? startVerse : null);

      if (startChap === endChap) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'plan-pass-btn';
        var label = pass.label || (bookName + ' ' + startChap + (pass.startVerse ? ':' + startVerse + (endVerse && endVerse !== startVerse ? '-' + endVerse : '') : ''));
        btn.innerHTML = '<span class="plan-pass-icon" aria-hidden="true">📖</span>' +
                        '<span class="plan-pass-label">' + escapeHtml(label) + '</span>';
        btn.title = '前往 ' + bookName + ' 第 ' + startChap + ' 章' + (pass.startVerse ? ' ' + startVerse + (endVerse ? '-' + endVerse : '') + '節' : '') + '（和合本）';
        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          if (!state.on['zh_unv']) {
            state.on['zh_unv'] = true;
            syncVersions();
          }
          jumpToVerse(pass.bookNo, startChap, startVerse, endVerse);
        });
        wrap.appendChild(btn);
      } else {
        // 多章節跨度（如 王下 10-11，士 8-9，得 1-4）
        for (var c = startChap; c <= endChap; c++) {
          (function (chapNum) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'plan-pass-btn';
            var cLabel = (pass.abbr || bookName) + ' ' + chapNum + '章';
            btn.innerHTML = '<span class="plan-pass-icon" aria-hidden="true">📖</span>' +
                            '<span class="plan-pass-label">' + escapeHtml(cLabel) + '</span>';
            btn.title = '前往 ' + bookName + ' 第 ' + chapNum + ' 章（和合本）';
            btn.addEventListener('click', function (e) {
              e.stopPropagation();
              if (!state.on['zh_unv']) {
                state.on['zh_unv'] = true;
                syncVersions();
              }
              jumpToVerse(pass.bookNo, chapNum, 1);
            });
            wrap.appendChild(btn);
          })(c);
        }
      }
    });
    return wrap;
  }

  /* ===================== 聖經補充資料邏輯 ===================== */
  var refState = {
    activeTab: 'intros',      // 'intros' | 'ot_survey' | 'nt_survey' | 'su101' | 'book_study' | 'rev_study' | 'timeline' | 'reader_guide' | 'hermeneutics' | 'audio' | 'prophecy' | 'geography' | 'characters' | 'word_study' | 'apologetics' | 'covenants_creeds'
    currentBookStudyNo: 1,
    hermSubTab: 'fourfold',
    su101Quarter: 'all',
    su101Search: '',
    introsCategory: 'all',
    introsSearch: '',
    revStudyTab: 'all',       // 'all' | 'intro' | 'approaches' | 'traditions' | 'heresy' | 'exposition' | 'millennium' | 'biblio'
    timelineTab: 'overview',  // 見 BibliaInfographics.TIMELINE_TABS
    prophecyCategory: 'all',
    prophecySearch: '',
    geoSearch: '',
    charCategory: 'all',
    charSearch: '',
    wordStudyLang: 'all',
    wordStudyCategory: 'all',
    wordStudySort: 'theme',
    wordStudySearch: '',
    wordStudyLimit: 36,
    apologeticsCategory: 'all',
    apologeticsSearch: '',
    covTab: 'covenants',
    pendingJesusRoute: '',
    pendingGeoLegIdx: null
  };

  function buildRefUI() {
    if (el.startRefBtn) el.startRefBtn.addEventListener('click', function () { showRef(); });
    if (el.startTutorialBtn) el.startTutorialBtn.addEventListener('click', function () { showRef('reader_guide'); });
    if (el.readerRefBtn) el.readerRefBtn.addEventListener('click', function () {
      if (state.bookNo) {
        showRefForBook(state.bookNo);
      } else {
        showRef();
      }
    });
    if (el.planRefBtn) el.planRefBtn.addEventListener('click', function () { showRef(); });
    if (el.refHomeBtn) el.refHomeBtn.addEventListener('click', function () { showStart(); });
    if (el.refReaderBtn) el.refReaderBtn.addEventListener('click', function () { showReader(state.bookNo, state.chap); });
    if (el.refPlanBtn) el.refPlanBtn.addEventListener('click', function () { showPlan(); });
    if (el.refWidescreenBtn) el.refWidescreenBtn.addEventListener('click', function () {
      toggleFullscreenAndWidescreen();
    });
    if (el.refThemeBtn) el.refThemeBtn.addEventListener('click', function () {
      var tInfo = THEMES[state.theme] || THEMES.light;
      applyTheme(tInfo.next);
      save();
      showToast('已切換主題：' + (THEMES[state.theme] ? THEMES[state.theme].name : state.theme));
    });

    if (el.refNavTabs) {
      el.refNavTabs.querySelectorAll('.ref-tab-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var tab = btn.getAttribute('data-reftab');
          refState.activeTab = tab;
          renderRefView();
          updateHash();
        });
      });
    }
  }

  function showRefForBook(bookNo) {
    bookNo = parseInt(bookNo, 10);
    refState.activeTab = 'intros';
    refState.introsCategory = 'all';
    refState.introsSearch = '';
    showRef('intros');
    ensureRefData(function () {
      setTimeout(function () {
        var target = document.querySelector('.book-intro-card[data-bookno="' + bookNo + '"]');
        if (target) {
          // 卡片可能比整個螢幕還高（如啟示錄），對齊頂端才看得到書名
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
          target.classList.add('ref-card-highlight');
          setTimeout(function () { target.classList.remove('ref-card-highlight'); }, 2500);
        }
      }, 150);
    });
  }

  function showRef(tabName, options) {
    if (typeof tabName === 'object' && !options) {
      options = tabName;
      tabName = null;
    }
    options = options || {};
    if (tabName) refState.activeTab = tabName;
    el.startView.hidden = true;
    el.readerView.hidden = true;
    if (el.planView) el.planView.hidden = true;
    if (el.searchView) el.searchView.hidden = true;
    if (el.refView) el.refView.hidden = false;
    renderRefView();
    window.scrollTo(0, 0);
    updateHash(options);
  }

  function renderRefView() {
    if (el.refNavTabs) {
      el.refNavTabs.querySelectorAll('.ref-tab-btn').forEach(function (btn) {
        var isCurrent = btn.getAttribute('data-reftab') === refState.activeTab;
        btn.classList.toggle('active', isCurrent);
        btn.setAttribute('aria-selected', isCurrent ? 'true' : 'false');
        // 手機上分頁是橫滑單列：把目前分頁捲進可視範圍（只捲分頁列，不動整頁）
        if (isCurrent && el.refNavTabs.scrollWidth > el.refNavTabs.clientWidth) {
          var nav = el.refNavTabs;
          var left = btn.offsetLeft - nav.offsetLeft;
          if (left < nav.scrollLeft || left + btn.offsetWidth > nav.scrollLeft + nav.clientWidth) {
            nav.scrollLeft = Math.max(0, left - (nav.clientWidth - btn.offsetWidth) / 2);
          }
        }
      });
    }

    if (el.refPanelSu101) el.refPanelSu101.hidden = (refState.activeTab !== 'su101');
    if (el.refPanelIntros) el.refPanelIntros.hidden = (refState.activeTab !== 'intros');
    if (el.refPanelBookStudy) el.refPanelBookStudy.hidden = (refState.activeTab !== 'book_study');
    if (el.refPanelOtSurvey) el.refPanelOtSurvey.hidden = (refState.activeTab !== 'ot_survey');
    if (el.refPanelNtSurvey) el.refPanelNtSurvey.hidden = (refState.activeTab !== 'nt_survey');
    if (el.refPanelJesusFootsteps) el.refPanelJesusFootsteps.hidden = (refState.activeTab !== 'jesus_footsteps');
    if (el.refPanelProphecy) el.refPanelProphecy.hidden = (refState.activeTab !== 'prophecy');
    if (el.refPanelGeography) el.refPanelGeography.hidden = (refState.activeTab !== 'geography');
    if (el.refPanelEraEconomy) el.refPanelEraEconomy.hidden = (refState.activeTab !== 'era_economy');
    if (el.refPanelCharacters) el.refPanelCharacters.hidden = (refState.activeTab !== 'characters');
    if (el.refPanelWordStudy) el.refPanelWordStudy.hidden = (refState.activeTab !== 'word_study');
    if (el.refPanelApologetics) el.refPanelApologetics.hidden = (refState.activeTab !== 'apologetics');
    if (el.refPanelCovenantsCreeds) el.refPanelCovenantsCreeds.hidden = (refState.activeTab !== 'covenants_creeds');
    if (el.refPanelRevStudy) el.refPanelRevStudy.hidden = (refState.activeTab !== 'rev_study');
    if (el.refPanelTimeline) el.refPanelTimeline.hidden = (refState.activeTab !== 'timeline');
    if (el.refPanelReaderGuide) el.refPanelReaderGuide.hidden = (refState.activeTab !== 'reader_guide');
    if (el.refPanelHermeneutics) el.refPanelHermeneutics.hidden = (refState.activeTab !== 'hermeneutics');
    if (el.refPanelAudio) el.refPanelAudio.hidden = (refState.activeTab !== 'audio');
    if (el.refPanelLearning) el.refPanelLearning.hidden = (refState.activeTab !== 'learning');

    // 讀經學習法面板由 learning_engine.js 繪製，不需等待大型參考資料
    if (refState.activeTab === 'learning') {
      if (window.BibliaLearn && typeof window.BibliaLearn.renderLearningPanel === 'function') {
        window.BibliaLearn.renderLearningPanel(el.refPanelLearning);
      }
      return;
    }

    // 《耶穌腳蹤》四福音編年紅字專欄採輕量快車道：僅載入紅字索引＋耶穌腳蹤資料與渲染器
    if (refState.activeTab === 'jesus_footsteps') {
      if (!jesusFootstepsDataReady()) {
        if (el.refPanelJesusFootsteps) el.refPanelJesusFootsteps.innerHTML = '<div class="reader-skeleton ref-skeleton" role="status" aria-label="耶穌腳蹤專欄載入中">' +
          '<div class="sk-line" style="width:55%"></div><div class="sk-line"></div><div class="sk-line" style="width:82%"></div></div>';
        ensureJesusFootstepsData(function () {
          if (el.refView && !el.refView.hidden && refState.activeTab === 'jesus_footsteps') renderRefPanelJesusFootsteps();
        });
        return;
      }
      renderRefPanelJesusFootsteps();
      return;
    }

    // 聖經地理圖集與九大時代政經產業採輕量快車道：僅載入 3 個地理小檔，秒開免苦等全套 5 MB 參考檔
    if (refState.activeTab === 'geography' || refState.activeTab === 'era_economy') {
      var targetPanel = refState.activeTab === 'era_economy' ? el.refPanelEraEconomy : el.refPanelGeography;
      if (!geoDataReady()) {
        if (targetPanel) targetPanel.innerHTML = '<div class="reader-skeleton ref-skeleton" role="status" aria-label="聖經地理與時代政經載入中">' +
          '<div class="sk-line" style="width:55%"></div><div class="sk-line"></div><div class="sk-line" style="width:80%"></div></div>';
        var reqTab = refState.activeTab;
        ensureGeographyData(function () {
          if (el.refView && !el.refView.hidden && refState.activeTab === reqTab) {
            if (reqTab === 'era_economy') renderRefPanelEraEconomy();
            else renderRefPanelGeography();
            updateHash({ replace: true });
          }
        });
        return;
      }
      if (refState.activeTab === 'era_economy') renderRefPanelEraEconomy();
      else renderRefPanelGeography();
      return;
    }

    // 原文神學詞庫採輕量快車道：僅載入校正詞庫（378 筆），無須等候全套 5 MB 參考檔
    if (refState.activeTab === 'word_study') {
      if (!wordStudyDataReady()) {
        if (el.refPanelWordStudy) el.refPanelWordStudy.innerHTML = '<div class="reader-skeleton ref-skeleton" role="status" aria-label="原文詞庫載入中">' +
          '<div class="sk-line" style="width:55%"></div><div class="sk-line"></div><div class="sk-line" style="width:82%"></div></div>';
        ensureWordStudyData(function () {
          if (el.refView && !el.refView.hidden && refState.activeTab === 'word_study') renderRefPanelWordStudy();
        });
        return;
      }
      renderRefPanelWordStudy();
      return;
    }

    if (refState.activeTab !== 'audio' && !refDataReady()) {
      var panel = {
        su101: el.refPanelSu101, intros: el.refPanelIntros, book_study: el.refPanelBookStudy,
        ot_survey: el.refPanelOtSurvey, nt_survey: el.refPanelNtSurvey,
        jesus_footsteps: el.refPanelJesusFootsteps,
        prophecy: el.refPanelProphecy, geography: el.refPanelGeography,
        characters: el.refPanelCharacters, word_study: el.refPanelWordStudy,
        apologetics: el.refPanelApologetics, covenants_creeds: el.refPanelCovenantsCreeds,
        rev_study: el.refPanelRevStudy, timeline: el.refPanelTimeline,
        reader_guide: el.refPanelReaderGuide, hermeneutics: el.refPanelHermeneutics
      }[refState.activeTab];
      if (panel) panel.innerHTML = '<div class="reader-skeleton ref-skeleton" role="status" aria-label="資料載入中">' +
        '<div class="sk-line" style="width:60%"></div><div class="sk-line"></div><div class="sk-line" style="width:85%"></div>' +
        '<div class="sk-line" style="width:92%"></div><div class="sk-line" style="width:70%"></div></div>';
      var tabAtRequest = refState.activeTab;
      ensureRefData(function () {
        if (el.refView && !el.refView.hidden && refState.activeTab === tabAtRequest) renderRefView();
      });
      return;
    }

    if (refState.activeTab === 'su101') renderRefPanelSu101();
    else if (refState.activeTab === 'intros') renderRefPanelIntros();
    else if (refState.activeTab === 'book_study') renderRefPanelBookStudy();
    else if (refState.activeTab === 'ot_survey') renderRefPanelOtSurvey();
    else if (refState.activeTab === 'nt_survey') renderRefPanelNtSurvey();
    else if (refState.activeTab === 'jesus_footsteps') renderRefPanelJesusFootsteps();
    else if (refState.activeTab === 'prophecy') renderRefPanelProphecy();
    else if (refState.activeTab === 'geography') renderRefPanelGeography();
    else if (refState.activeTab === 'era_economy') renderRefPanelEraEconomy();
    else if (refState.activeTab === 'characters') renderRefPanelCharacters();
    else if (refState.activeTab === 'word_study') renderRefPanelWordStudy();
    else if (refState.activeTab === 'apologetics') renderRefPanelApologetics();
    else if (refState.activeTab === 'covenants_creeds') renderRefPanelCovenantsCreeds();
    else if (refState.activeTab === 'rev_study') renderRefPanelRevStudy();
    else if (refState.activeTab === 'timeline') renderRefPanelTimeline();
    else if (refState.activeTab === 'reader_guide') renderRefPanelReaderGuide();
    else if (refState.activeTab === 'hermeneutics') renderRefPanelHermeneutics();
    else if (refState.activeTab === 'audio') renderRefPanelAudio();
  }

  function findBookNoFromTitle(title) {
    if (!title) return null;
    var clean = title.replace(/[《》\s]/g, '');
    var books = state.index || [];
    for (var i = 0; i < books.length; i++) {
      var b = books[i];
      if (clean.indexOf(b.zh) !== -1 || (b.ab && clean.indexOf(b.ab) !== -1)) {
        return b.no;
      }
    }
    return null;
  }

  function parseLinksFromHtml(htmlContent) {
    if (!htmlContent) return [];
    var links = [];
    var re = /<a[^>]+href="([^"]+)"[^>]*>(.*?)<\/a>/gi;
    var match;
    var count = 0;
    while ((match = re.exec(htmlContent)) !== null && count < 15) {
      var url = match[1];
      var rawLabel = match[2].replace(/<[^>]+>/g, '').trim();
      var label = rawLabel || url;
      if (url && !url.startsWith('javascript:')) {
        links.push({ url: url, label: label });
        count++;
      }
    }
    return links;
  }

  function renderRefPanelSu101() {
    var container = el.refPanelSu101;
    if (!container) return;

    var items = window.BIBLIA_SU101_REFERENCES || [];

    var quartersMap = {};
    items.forEach(function (it) {
      if (it.quarter) quartersMap[it.quarter] = (quartersMap[it.quarter] || 0) + 1;
    });

    var quartersList = ['all'].concat(Object.keys(quartersMap));

    var filtered = items.filter(function (it) {
      if (refState.su101Quarter !== 'all' && it.quarter !== refState.su101Quarter) return false;
      if (refState.su101Search) {
        var q = refState.su101Search.toLowerCase().trim();
        var matchTitle = (it.title || '').toLowerCase().includes(q);
        var matchQuarter = (it.quarter || '').toLowerCase().includes(q);
        var matchContent = (it.content_html || '').toLowerCase().includes(q);
        if (!matchTitle && !matchQuarter && !matchContent) return false;
      }
      return true;
    });

    var htmlStr = '<div class="ref-sub-header">' +
      '<div class="ref-search-row">' +
        '<input type="search" class="ref-search-input" id="refSu101SearchInput" placeholder="🔍 搜尋研經釋義資料（如 馬太福音、出埃及記、猶太曆...）" value="' + escapeHtml(refState.su101Search) + '">' +
      '</div>' +
      '<div class="ref-pills-row" id="refSu101QuarterPills">';

    quartersList.forEach(function (q) {
      var activeClass = refState.su101Quarter === q ? 'active' : '';
      var label = q === 'all' ? ('全部 (' + items.length + ')') : (q + ' (' + (quartersMap[q] || 0) + ')');
      htmlStr += '<button type="button" class="ref-pill-btn ' + activeClass + '" data-quarter="' + escapeHtml(q) + '">' + escapeHtml(label) + '</button>';
    });

    htmlStr += '</div>' +
      '<div class="ref-count-bar">找到 ' + filtered.length + ' 篇參考資料庫文獻</div>' +
    '</div>';

    htmlStr += '<div class="ref-cards-grid">';
    if (!filtered.length) {
      htmlStr += '<div class="ref-empty-state">查無符合關鍵字的參考資料</div>';
    } else {
      filtered.forEach(function (it) {
        var matchedBookNo = findBookNoFromTitle(it.title);
        var parsedLinks = parseLinksFromHtml(it.content_html);

        htmlStr += '<div class="ref-card">' +
          '<div class="ref-card-header">' +
            '<span class="ref-quarter-badge">' + escapeHtml(it.quarter || '參考資料') + '</span>' +
            '<h3 class="ref-card-title">' + escapeHtml(it.title) + '</h3>' +
          '</div>' +
          '<div class="ref-card-body">';

        if (parsedLinks.length) {
          htmlStr += '<ul class="ref-links-list">';
          parsedLinks.forEach(function (lk) {
            htmlStr += '<li><a href="' + escapeHtml(lk.url) + '" target="_blank" rel="noopener noreferrer" class="ref-ext-link">' +
              '<span class="ref-link-icon">🔗</span>' + escapeHtml(lk.label) + ' ↗</a></li>';
          });
          htmlStr += '</ul>';
        } else if (it.content_html) {
          htmlStr += '<div class="ref-raw-preview">' + it.content_html + '</div>';
        }

        if (matchedBookNo && typeof window.renderBookOutlineChartHtml === 'function') {
          var outlineId = 'su101Outline_' + (it.id || matchedBookNo);
          htmlStr += '<div class="ref-su101-outline-wrapper">' +
            '<button type="button" class="btn btn-sm ref-toggle-outline-btn" data-target="' + outlineId + '">' +
              '📊 查看整卷書大綱圖表 ▾' +
            '</button>' +
            '<div class="ref-su101-outline-body" id="' + outlineId + '" hidden>' +
              window.renderBookOutlineChartHtml(matchedBookNo, {
                isStandalone: false,
                compact: true,
                showHeading: true,
                title: '📊《' + (it.title ? escapeHtml(it.title.replace(/[《》\s]/g, '').replace('參考資料', '').replace('補充資料', '')) : '') + '》結構大綱圖表'
              }) +
            '</div>' +
          '</div>';
        }

        htmlStr += '</div>' +
          '<div class="ref-card-footer">';

        if (matchedBookNo) {
          htmlStr += '<button type="button" class="btn btn-sm btn-primary ref-go-book-btn" data-bookno="' + matchedBookNo + '">' +
            '📖 開啟聖經經文</button>';
        }
        if (it.url) {
          htmlStr += '<a href="' + escapeHtml(it.url) + '" target="_blank" rel="noopener noreferrer" class="btn btn-sm ref-orig-link">' +
            '🌐 讀經會官網頁面 ↗</a>';
        }

        htmlStr += '</div></div>';
      });
    }
    htmlStr += '</div>';

    container.innerHTML = htmlStr;

    container.querySelectorAll('.ref-toggle-outline-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var targetId = btn.getAttribute('data-target');
        var body = container.querySelector('#' + targetId);
        if (body) {
          var isHidden = body.hidden;
          body.hidden = !isHidden;
          btn.innerHTML = isHidden ? '📊 收合整卷書大綱圖表 ▴' : '📊 查看整卷書大綱圖表 ▾';
          btn.classList.toggle('active', isHidden);
        }
      });
    });

    var searchInput = container.querySelector('#refSu101SearchInput');
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        refState.su101Search = searchInput.value;
        renderRefPanelSu101();
      });
    }

    var pillsRow = container.querySelector('#refSu101QuarterPills');
    if (pillsRow) {
      pillsRow.querySelectorAll('.ref-pill-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          refState.su101Quarter = btn.getAttribute('data-quarter');
          renderRefPanelSu101();
        });
      });
    }

    container.querySelectorAll('.ref-go-book-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var bNo = parseInt(btn.getAttribute('data-bookno'), 10);
        if (bNo) showReader(bNo, 1);
      });
    });
  }

  function renderRefPanelIntros() {
    var container = el.refPanelIntros;
    if (!container) return;

    var intros = window.BIBLIA_BOOK_INTROS || [];

    var categories = [
      { key: 'all', label: '全部 (66卷)' },
      { key: 'ot', label: '舊約 (39卷)' },
      { key: 'nt', label: '新約 (27卷)' },
      { key: '律法書', label: '律法書 (5卷)' },
      { key: '歷史書', label: '歷史書 (13卷)' },
      { key: '詩歌智慧書', label: '詩歌智慧書 (5卷)' },
      { key: '大先知書', label: '大先知書 (5卷)' },
      { key: '小先知書', label: '小先知書 (12卷)' },
      { key: '福音書', label: '福音書 (4卷)' },
      { key: '保羅書信', label: '保羅書信 (13卷)' },
      { key: '通用書信', label: '普通書信與啟示錄 (9卷)' }
    ];

    var filtered = intros.filter(function (b) {
      if (refState.introsCategory === 'ot' && b.testament !== 'OT') return false;
      if (refState.introsCategory === 'nt' && b.testament !== 'NT') return false;
      if (refState.introsCategory !== 'all' && refState.introsCategory !== 'ot' && refState.introsCategory !== 'nt') {
        var catMembers = {
          '保羅書信': ['保羅書信', '監獄書信', '教牧書信'],
          '通用書信': ['通用書信', '預言書']
        }[refState.introsCategory] || [refState.introsCategory];
        if (catMembers.indexOf(b.category) === -1) return false;
      }

      if (refState.introsSearch) {
        var q = refState.introsSearch.toLowerCase().trim();
        var mZh = (b.name_zh || '').toLowerCase().includes(q);
        var mEn = (b.name_en || '').toLowerCase().includes(q);
        var mAb = (b.abbr || '').toLowerCase().includes(q);
        var mTheme = (b.theme || '').toLowerCase().includes(q);
        var mKey = (b.key_verse || '').toLowerCase().includes(q);
        if (!mZh && !mEn && !mAb && !mTheme && !mKey) return false;
      }
      return true;
    });

    var igI = window.BibliaInfographics;
    if (igI && refState.introsSort && refState.introsSort !== 'canon') {
      var chronoOrder = {};
      igI.sortBooks(window.BIBLIA_CHRONOLOGY.books, refState.introsSort).forEach(function (c, i) { chronoOrder[c.no] = i; });
      filtered = filtered.slice().sort(function (x, y) { return chronoOrder[x.no] - chronoOrder[y.no]; });
    }

    var htmlStr = (igI ? igI.shelfHtml(refInfographicCtx(renderRefPanelIntros)) : '') +
      '<div class="ref-sub-header">' +
      '<div class="ref-surveys-feature-banner">' +
        '<div class="survey-feature-card ot" data-survey="ot_survey">' +
          '<div class="sf-icon">📜</div>' +
          '<div class="sf-content">' +
            '<h3 class="sf-title">舊約聖經總覽 (Old Testament Survey)</h3>' +
            '<p class="sf-desc">救贖歷史、聖約架構、希伯來正典 (TaNaKh)、近東考古與基督論預表成全。</p>' +
            '<span class="sf-btn">閱讀舊約總覽 ➔</span>' +
          '</div>' +
        '</div>' +
        '<div class="survey-feature-card nt" data-survey="nt_survey">' +
          '<div class="sf-icon">✝️</div>' +
          '<div class="sf-content">' +
            '<h3 class="sf-title">新約聖經總覽 (New Testament Survey)</h3>' +
            '<p class="sf-desc">基督國度臨在、四福音合參、使徒宣教、因信稱義、正典形成與新天新地。</p>' +
            '<span class="sf-btn">閱讀新約總覽 ➔</span>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="ref-search-row">' +
        '<input type="search" class="ref-search-input" id="refIntrosSearchInput" placeholder="🔍 搜尋書卷簡介（如 創世記、大衛、因信稱義...）" value="' + escapeHtml(refState.introsSearch) + '">' +
      '</div>' +
      '<div class="ref-pills-row" id="refIntrosCategoryPills">';

    categories.forEach(function (cat) {
      var activeClass = refState.introsCategory === cat.key ? 'active' : '';
      htmlStr += '<button type="button" class="ref-pill-btn ' + activeClass + '" data-cat="' + escapeHtml(cat.key) + '">' + escapeHtml(cat.label) + '</button>';
    });

    htmlStr += '</div>' +
      '<div class="ref-count-bar ig-count-row"><span>共顯示 ' + filtered.length + ' 卷聖經書卷簡介</span>' +
        '<span class="ig-seg" id="refIntrosSort" role="group" aria-label="排序方式">' +
          [['canon', '正典順序'], ['written', '寫作先後'], ['history', '歷史先後']].map(function (o) {
            var on = (refState.introsSort || 'canon') === o[0];
            return '<button type="button" class="ig-seg-btn' + (on ? ' active' : '') + '" data-sort="' + o[0] + '" aria-pressed="' + on + '">' + o[1] + '</button>';
          }).join('') +
        '</span></div>' +
    '</div>';

    htmlStr += '<div class="book-intros-grid">';
    if (!filtered.length) {
      htmlStr += '<div class="ref-empty-state">查無符合關鍵字的聖經書卷</div>';
    } else {
      filtered.forEach(function (b) {
        htmlStr += '<div class="book-intro-card" data-bookno="' + b.no + '" id="refIntroBook_' + b.no + '">' +
          '<div class="book-intro-head">' +
            '<div class="book-intro-title-group">' +
              '<span class="book-no-badge">#' + b.no + '</span>' +
              '<h3 class="book-name-zh">' + escapeHtml(b.name_zh) + '</h3>' +
              '<span class="book-name-en">' + escapeHtml(b.name_en) + '</span>' +
            '</div>' +
            '<div class="book-badges-group">' +
              '<span class="testament-badge ' + (b.testament === 'OT' ? 'ot' : 'nt') + '">' + (b.testament === 'OT' ? '舊約' : '新約') + '</span>' +
              '<span class="cat-badge">' + escapeHtml(b.category) + '</span>' +
            '</div>' +
          '</div>' +

          '<div class="book-intro-meta">' +
            '<span>✍️ <strong>作者：</strong>' + escapeHtml(b.author) + '</span>' +
            '<span>📅 <strong>年代：</strong>' + escapeHtml(b.date) + '</span>' +
          '</div>' +
          (igI ? igI.miniBarHtml(b.no) : '') +

          '<div class="book-intro-box theme-box">' +
            '<strong>🎯 核心主題：</strong>' + escapeHtml(b.theme) +
          '</div>' +

          '<div class="book-intro-box keyverse-box">' +
            '<strong>🔑 核心鑰節：</strong>' + escapeHtml(b.key_verse) +
          '</div>';

        var hasVisual1 = typeof window.renderBookOutlineChartHtml === 'function';
        var hasVisual2 = typeof window.renderBookGeoMapHtml === 'function';
        var hasVisual3 = typeof window.renderBookTheologyMatrixHtml === 'function';
        var hasVisual4 = typeof window.renderBookDossierHtml === 'function';

        if (hasVisual1 || hasVisual2 || hasVisual3 || hasVisual4) {
          htmlStr += '<div class="book-intro-visuals-container">' +
            '<div class="book-intro-tabs-box" data-bookno="' + b.no + '">' +
              '<div class="intro-tab-nav" role="tablist">' +
                '<button type="button" class="intro-tab-btn active" data-tab="outline" data-bookno="' + b.no + '">📊 宏觀分期圖表</button>' +
                '<button type="button" class="intro-tab-btn" data-tab="geomap" data-bookno="' + b.no + '">🗺️ 歷史地理動線圖</button>' +
                '<button type="button" class="intro-tab-btn" data-tab="theology" data-bookno="' + b.no + '">✝️ 救贖神學矩陣</button>' +
                '<button type="button" class="intro-tab-btn" data-tab="dossier" data-bookno="' + b.no + '">📑 正典檔案速查</button>' +
              '</div>' +
              '<div class="intro-tab-content">' +
                '<div class="intro-tab-pane pane-outline active" data-tab="outline">' +
                  (hasVisual1 ? window.renderBookOutlineChartHtml(b.no, { isStandalone: false, compact: true, showHeading: true, title: '📊 全書結構大綱圖表' }) : '') +
                '</div>' +
                // 其餘三個分頁點開才繪製：66 卷 × 3 張隱藏圖表原本一次建出約 2 萬個節點，手機開頁會卡數秒
                '<div class="intro-tab-pane pane-geomap" data-tab="geomap" data-lazy="1" style="display:none;"></div>' +
                '<div class="intro-tab-pane pane-theology" data-tab="theology" data-lazy="1" style="display:none;"></div>' +
                '<div class="intro-tab-pane pane-dossier" data-tab="dossier" data-lazy="1" style="display:none;"></div>' +
              '</div>' +
            '</div>' +
          '</div>';
        } else if (b.outline && b.outline.length) {
          htmlStr += '<div class="book-outline-section">' +
            '<strong>📋 全書結構大綱：</strong>' +
            '<ol class="book-outline-list">';
          b.outline.forEach(function (item) {
            htmlStr += '<li><strong>' + escapeHtml(item.title) + '：</strong>' + escapeHtml(item.desc) + '</li>';
          });
          htmlStr += '</ol></div>';
        }

        htmlStr += '<div class="book-intro-actions">' +
          '<button type="button" class="btn btn-primary go-book-study-btn" data-bookno="' + b.no + '" style="background: linear-gradient(135deg, var(--accent), #b8860b); color: #ffffff; font-weight: 700; border: none; flex: 1 1 100%;">👑 進入《' + escapeHtml(b.name_zh) + '》深度學術研經專頁</button>' +
          '<button type="button" class="btn btn-primary go-book-reader-btn" data-bookno="' + b.no + '">' +
            '📖 開啟《' + escapeHtml(b.name_zh) + '》經文閱讀器</button>' +
          '<button type="button" class="btn filter-su101-ref-btn" data-bookname="' + escapeHtml(b.name_zh) + '">' +
            '📑 查閱研經釋義資料庫</button>' +
        '</div></div>';
      });
    }
    htmlStr += '</div>';

    container.innerHTML = htmlStr;

    var searchInput = container.querySelector('#refIntrosSearchInput');
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        refState.introsSearch = searchInput.value;
        renderRefPanelIntros();
      });
    }

    if (igI) igI.bind(container, refInfographicCtx(renderRefPanelIntros));
    container.querySelectorAll('#refIntrosSort .ig-seg-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        refState.introsSort = btn.getAttribute('data-sort');
        renderRefPanelIntros();
      });
    });

    var pillsRow = container.querySelector('#refIntrosCategoryPills');
    if (pillsRow) {
      pillsRow.querySelectorAll('.ref-pill-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          refState.introsCategory = btn.getAttribute('data-cat');
          renderRefPanelIntros();
        });
      });
    }

    container.querySelectorAll('.survey-feature-card').forEach(function (card) {
      card.addEventListener('click', function () {
        var sKey = card.getAttribute('data-survey');
        refState.activeTab = sKey;
        renderRefView();
        updateHash();
        window.scrollTo(0, 0);
      });
    });

    container.querySelectorAll('.go-book-study-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var bNo = parseInt(btn.getAttribute('data-bookno'), 10);
        if (bNo) {
          refState.currentBookStudyNo = bNo;
          refState.activeTab = 'book_study';
          renderRefView();
          updateHash();
          window.scrollTo(0, 0);
        }
      });
    });

    container.querySelectorAll('.go-rev-guide-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        refState.activeTab = 'rev_study';
        renderRefView();
        window.scrollTo(0, 0);
      });
    });

    container.querySelectorAll('.go-book-reader-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var bNo = parseInt(btn.getAttribute('data-bookno'), 10);
        if (bNo) showReader(bNo, 1);
      });
    });

    container.querySelectorAll('.filter-su101-ref-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var bName = btn.getAttribute('data-bookname');
        refState.activeTab = 'su101';
        refState.su101Quarter = 'all';
        refState.su101Search = bName;
        renderRefView();
      });
    });

    container.querySelectorAll('.intro-tab-btn').forEach(function (tabBtn) {
      tabBtn.addEventListener('click', function () {
        var parentCard = tabBtn.closest('.book-intro-tabs-box');
        if (!parentCard) return;
        var targetTab = tabBtn.getAttribute('data-tab');
        parentCard.querySelectorAll('.intro-tab-btn').forEach(function (btn) {
          btn.classList.remove('active');
        });
        tabBtn.classList.add('active');
        parentCard.querySelectorAll('.intro-tab-pane').forEach(function (pane) {
          if (pane.getAttribute('data-tab') === targetTab) {
            if (pane.getAttribute('data-lazy')) {
              pane.removeAttribute('data-lazy');
              pane.innerHTML = introPaneHtml(targetTab, parseInt(parentCard.getAttribute('data-bookno'), 10));
            }
            pane.style.display = 'block';
          } else {
            pane.style.display = 'none';
          }
        });
      });
    });
    if (refState.pendingScrollIntroNo) {
      var targetIntroNo = refState.pendingScrollIntroNo;
      refState.pendingScrollIntroNo = 0;
      setTimeout(function () {
        var card = document.getElementById('refIntroBook_' + targetIntroNo);
        if (card) {
          card.scrollIntoView({ behavior: 'smooth', block: 'start' });
          card.classList.add('ig-flash');
          setTimeout(function () { card.classList.remove('ig-flash'); }, 2200);
        }
      }, 120);
    }
  }

  var INTRO_PANES = {
    geomap: ['renderBookGeoMapHtml', '🗺️ 聖經歷史地緣動線圖'],
    theology: ['renderBookTheologyMatrixHtml', '✝️ 救贖歷史神學矩陣'],
    dossier: ['renderBookDossierHtml', '📑 正典檔案速查表']
  };

  function introPaneHtml(tab, bookNo) {
    var spec = INTRO_PANES[tab];
    var fn = spec && window[spec[0]];
    return typeof fn === 'function'
      ? fn(bookNo, { isStandalone: false, compact: true, showHeading: true, title: spec[1] })
      : '';
  }

  function renderRefPanelBookStudy() {
    var container = el.refPanelBookStudy;
    if (!container) return;

    var bNo = refState.currentBookStudyNo || 1;
    if (typeof window.renderBookStudyGuideHtml === 'function') {
      container.innerHTML = window.renderBookStudyGuideHtml(bNo, { isStandalone: false });

      container.querySelectorAll('.guide-btn-back').forEach(function (btn) {
        btn.addEventListener('click', function (e) {
          e.preventDefault();
          refState.activeTab = 'intros';
          renderRefView();
          updateHash();
          window.scrollTo(0, 0);
        });
      });

      container.querySelectorAll('.guide-prev-next-group a, .footer-nav-buttons a').forEach(function (btn) {
        var href = btn.getAttribute('href') || '';
        if (href.indexOf('#ref/book_study/') === 0) {
          btn.addEventListener('click', function (e) {
            e.preventDefault();
            var targetNo = parseInt(href.split('/')[2], 10);
            if (targetNo) {
              refState.currentBookStudyNo = targetNo;
              renderRefPanelBookStudy();
              updateHash();
              window.scrollTo(0, 0);
            }
          });
        }
      });

      container.querySelectorAll('.guide-book-jump-select').forEach(function (sel) {
        sel.addEventListener('change', function () {
          var targetNo = parseInt(sel.value, 10);
          if (targetNo) {
            refState.currentBookStudyNo = targetNo;
            renderRefPanelBookStudy();
            updateHash();
            window.scrollTo(0, 0);
          }
        });
      });

      container.querySelectorAll('a[href^="#read/"]').forEach(function (btn) {
        btn.addEventListener('click', function (e) {
          var href = btn.getAttribute('href') || '';
          var parts = href.replace('#read/', '').split('/');
          var b = parseInt(parts[0], 10);
          var c = parseInt(parts[1], 10) || 1;
          var s = parts[2] ? parseInt(parts[2], 10) : null;
          if (b) {
            e.preventDefault();
            if (s) jumpToVerse(b, c, s);
            else showReader(b, c);
          }
        });
      });

      container.querySelectorAll('.clickable-strong-tag').forEach(function (tag) {
        tag.addEventListener('click', function (e) {
          e.preventDefault();
          var sCode = tag.getAttribute('data-strong') || tag.textContent.trim();
          if (sCode) {
            showStrong(sCode);
          }
        });
      });
    } else {
      container.innerHTML = '<div class="ref-empty-state">書卷研究資料庫未載入</div>';
    }
  }

  function renderRefPanelOtSurvey() {
    var container = el.refPanelOtSurvey;
    if (!container) return;

    if (typeof window.renderSurveyGuideHtml === 'function') {
      var igSOT = window.BibliaInfographics;
      container.innerHTML = (igSOT ? igSOT.compositionHtml(refInfographicCtx(function () {}), 'OT') : '') + window.renderSurveyGuideHtml('ot_survey', { isStandalone: false });
      if (igSOT) igSOT.bind(container, refInfographicCtx(function () {}));

      container.querySelectorAll('.guide-btn-back').forEach(function (btn) {
        btn.addEventListener('click', function (e) {
          e.preventDefault();
          refState.activeTab = 'intros';
          renderRefView();
          updateHash();
          window.scrollTo(0, 0);
        });
      });

      container.querySelectorAll('.guide-prev-next-group a, .footer-nav-buttons a').forEach(function (btn) {
        var href = btn.getAttribute('href') || '';
        if (href.indexOf('#ref/nt_survey') !== -1) {
          btn.addEventListener('click', function (e) {
            e.preventDefault();
            refState.activeTab = 'nt_survey';
            renderRefView();
            updateHash();
            window.scrollTo(0, 0);
          });
        }
      });

      container.querySelectorAll('.clickable-strong-tag').forEach(function (tag) {
        tag.addEventListener('click', function (e) {
          e.preventDefault();
          var sCode = tag.getAttribute('data-strong') || tag.textContent.trim();
          if (sCode) {
            showStrong(sCode);
          }
        });
      });
    } else {
      container.innerHTML = '<div class="ref-empty-state">舊約總覽資料庫未載入</div>';
    }
  }

  function renderRefPanelNtSurvey() {
    var container = el.refPanelNtSurvey;
    if (!container) return;

    if (typeof window.renderSurveyGuideHtml === 'function') {
      var igSNT = window.BibliaInfographics;
      container.innerHTML = (igSNT ? igSNT.compositionHtml(refInfographicCtx(function () {}), 'NT') : '') + window.renderSurveyGuideHtml('nt_survey', { isStandalone: false });
      if (igSNT) igSNT.bind(container, refInfographicCtx(function () {}));

      container.querySelectorAll('.guide-btn-back').forEach(function (btn) {
        btn.addEventListener('click', function (e) {
          e.preventDefault();
          refState.activeTab = 'intros';
          renderRefView();
          updateHash();
          window.scrollTo(0, 0);
        });
      });

      container.querySelectorAll('.guide-prev-next-group a, .footer-nav-buttons a').forEach(function (btn) {
        var href = btn.getAttribute('href') || '';
        if (href.indexOf('#ref/ot_survey') !== -1) {
          btn.addEventListener('click', function (e) {
            e.preventDefault();
            refState.activeTab = 'ot_survey';
            renderRefView();
            updateHash();
            window.scrollTo(0, 0);
          });
        }
      });

      container.querySelectorAll('.clickable-strong-tag').forEach(function (tag) {
        tag.addEventListener('click', function (e) {
          e.preventDefault();
          var sCode = tag.getAttribute('data-strong') || tag.textContent.trim();
          if (sCode) {
            showStrong(sCode);
          }
        });
      });
    } else {
      container.innerHTML = '<div class="ref-empty-state">新約總覽資料庫未載入</div>';
    }
  }

  function renderRefPanelRevStudy() {
    var container = el.refPanelRevStudy;
    if (!container) return;

    if (typeof window.renderRevelationStudyGuideHtml === 'function') {
      container.innerHTML = window.renderRevelationStudyGuideHtml(refState.revStudyTab);

      var navPills = container.querySelector('#revGuideNavPills');
      if (navPills) {
        navPills.querySelectorAll('.rev-nav-pill').forEach(function (pill) {
          pill.addEventListener('click', function () {
            refState.revStudyTab = pill.getAttribute('data-revtab');
            renderRefPanelRevStudy();
          });
        });
      }

      container.querySelectorAll('.back-to-intros-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          refState.activeTab = 'intros';
          renderRefView();
          window.scrollTo(0, 0);
        });
      });

      container.querySelectorAll('.go-book-reader-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var bNo = parseInt(btn.getAttribute('data-bookno'), 10) || 66;
          var chap = parseInt(btn.getAttribute('data-chap'), 10) || 1;
          showReader(bNo, chap);
        });
      });
    } else {
      container.innerHTML = '<div class="ref-empty-state">啟示錄導論資料庫未載入</div>';
    }
  }

  function renderRefPanelTimeline() {
    var container = el.refPanelTimeline;
    if (!container) return;

    var data = window.BIBLIA_TIMELINE_DATA || {};

    var ig = window.BibliaInfographics;
    var subTabs = ig ? ig.TIMELINE_TABS : [];
    var igCtx = refInfographicCtx(renderRefPanelTimeline);

    var htmlStr = '<div class="ref-sub-header">' +
      '<div class="ref-pills-row ig-subtabs" id="refTimelineSubTabs">';

    subTabs.forEach(function (tab) {
      var activeClass = refState.timelineTab === tab.key ? 'active' : '';
      htmlStr += '<button type="button" class="ref-pill-btn ' + activeClass + '" data-sub="' + tab.key + '" aria-pressed="' + (refState.timelineTab === tab.key) + '">' + tab.label + '</button>';
    });

    htmlStr += '</div></div>';

    if (ig) htmlStr += ig.timelineChartHtml(refState.timelineTab, igCtx);

    if (refState.timelineTab === 'overview' || refState.timelineTab === 'books' || refState.timelineTab === 'kings' || refState.timelineTab === 'apostolic') {
      // 全由資訊圖表呈現
    } else if (refState.timelineTab === 'prophets') {
      htmlStr += '<h3 class="ig-table-title">先知分期詳表</h3><div class="timeline-table-wrap">' +
        '<table class="ref-data-table">' +
          '<thead>' +
            '<tr><th>歷史時期</th><th>先知</th><th>主要對象</th><th>年代</th><th>核心信息與審判焦點</th></tr>' +
          '</thead><tbody>';

      (data.prophetic_periods || []).forEach(function (pEra) {
        (pEra.prophets || []).forEach(function (p, idx) {
          htmlStr += '<tr>';
          if (idx === 0) {
            htmlStr += '<td rowspan="' + pEra.prophets.length + '" class="tbl-era-cell">' +
              '<strong>' + escapeHtml(pEra.era) + '</strong><br>' +
              '<span class="tbl-time">' + escapeHtml(pEra.time) + '</span><br>' +
              '<small class="tbl-bg">' + escapeHtml(pEra.bg) + '</small></td>';
          }
          htmlStr += '<td class="tbl-prophet-name">' + escapeHtml(p.name) + '</td>' +
            '<td><span class="target-badge">' + escapeHtml(p.target) + '</span></td>' +
            '<td class="tbl-date">' + escapeHtml(p.date) + '</td>' +
            '<td class="tbl-focus">' + escapeHtml(p.focus) + '</td>' +
          '</tr>';
        });
      });
      htmlStr += '</tbody></table></div>';
    } else if (refState.timelineTab === 'calendar') {
      htmlStr += '<h3 class="ig-table-title">十二個月詳表</h3><div class="timeline-table-wrap">' +
        '<table class="ref-data-table calendar-table">' +
          '<thead>' +
            '<tr><th>神聖曆</th><th>民政曆</th><th>猶太月份名稱</th><th>對應公曆</th><th>主要節期與神聖日子</th><th>氣候與農業收割</th></tr>' +
          '</thead><tbody>';

      (data.jewish_calendar || []).forEach(function (m) {
        htmlStr += '<tr>' +
          '<td class="tbl-num">第 ' + m.month_no + ' 月</td>' +
          '<td class="tbl-num">第 ' + m.civil_no + ' 月</td>' +
          '<td class="tbl-jname"><strong>' + escapeHtml(m.jewish_name) + '</strong></td>' +
          '<td class="tbl-greg">' + escapeHtml(m.gregorian) + '</td>' +
          '<td class="tbl-feasts">' + (m.feasts !== '無重大節期' ? ('<span class="feast-highlight">🎉 ' + escapeHtml(m.feasts) + '</span>') : '無重大節期') + '</td>' +
          '<td class="tbl-agri">🌾 ' + escapeHtml(m.agri) + '</td>' +
        '</tr>';
      });
      htmlStr += '</tbody></table></div>';
    } else if (refState.timelineTab === 'charts') {
      htmlStr += '<div class="charts-grid">';
      (data.charts || []).forEach(function (ch) {
        htmlStr += '<div class="chart-card">' +
          '<div class="chart-card-header">' +
            '<h3 class="chart-title">' + escapeHtml(ch.title) + '</h3>' +
          '</div>';

        if (ch.vector_html) {
          htmlStr += '<div class="chart-vector-wrap">' + ch.vector_html + '</div>';
        }

        htmlStr += '<div class="chart-card-body">' +
            '<p>' + escapeHtml(ch.desc) + '</p>';

        if (ch.img) {
          htmlStr += '<a href="' + escapeHtml(ch.img) + '" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-outline">' +
            '🔍 檢視來源原圖 ↗</a>';
        }

        htmlStr += '</div></div>';
      });
      htmlStr += '</div>';
    }

    container.innerHTML = htmlStr;

    var subRow = container.querySelector('#refTimelineSubTabs');
    if (subRow) {
      subRow.querySelectorAll('.ref-pill-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          refState.timelineTab = btn.getAttribute('data-sub');
          renderRefPanelTimeline();
          updateHash();
        });
      });
      var activeSub = subRow.querySelector('.ref-pill-btn.active');
      if (activeSub && subRow.scrollWidth > subRow.clientWidth) {
        subRow.scrollLeft = activeSub.offsetLeft - subRow.offsetLeft - (subRow.clientWidth - activeSub.offsetWidth) / 2;
      }
    }
    if (ig) ig.bind(container, igCtx);
  }

  /* 資訊圖表共用的資料與導覽動作 */
  function refInfographicCtx(rerender) {
    return {
      books: state.index || [],
      intros: window.BIBLIA_BOOK_INTROS || [],
      tdata: window.BIBLIA_TIMELINE_DATA || {},
      kb: window.BIBLIA_KNOWLEDGE_BASE || {},
      rerender: rerender,
      jump: jumpToScriptureRef,
      openBook: function (no) { showReader(no, 1); },
      openStudy: function (no) {
        refState.currentBookStudyNo = no;
        refState.activeTab = 'book_study';
        renderRefView();
        updateHash();
        window.scrollTo(0, 0);
      },
      openIntro: function (no) {
        refState.activeTab = 'intros';
        refState.introsCategory = 'all';
        refState.introsSearch = '';
        renderRefView();
        updateHash();
        var card = document.getElementById('refIntroBook_' + no);
        if (card) {
          card.scrollIntoView({ behavior: 'smooth', block: 'start' });
          card.classList.add('ig-flash');
          setTimeout(function () { card.classList.remove('ig-flash'); }, 2000);
        }
      }
    };
  }

  function renderRefPanelReaderGuide() {
    var container = el.refPanelReaderGuide;
    if (!container) return;
    if (typeof window.renderReaderTutorialHtml === 'function') {
      container.innerHTML = window.renderReaderTutorialHtml();
    } else {
      container.innerHTML = '<div class="ref-empty-state">研經教學指南載入中...</div>';
    }
  }

  function renderRefPanelHermeneutics() {
    var container = el.refPanelHermeneutics;
    if (!container) return;
    if (typeof window.renderHermeneuticsGuideHtml === 'function') {
      container.innerHTML = window.renderHermeneuticsGuideHtml({
        subTab: refState.hermSubTab || 'fourfold'
      });
      if (typeof window.initHermeneuticsInteractions === 'function') {
        window.initHermeneuticsInteractions(container);
      }
    } else {
      container.innerHTML = '<div class="ref-empty-state">研經法指南載入中...</div>';
    }
  }

  function renderRefPanelAudio() {
    var container = el.refPanelAudio;
    if (!container) return;

    var books = state.index || [];
    var html = '<div class="audio-hub-container">' +
      '<div class="audio-hub-hero">' +
        '<div class="audio-hub-hero-title"><span>🎧</span> 全書卷有聲聖經資源庫 (Audio Bible Hub)</div>' +
        '<div class="audio-hub-hero-desc">' +
          '完整收錄聖經 66 卷書每一章節的真人原聲朗讀音檔與 AI 語音合成資源，支援多版本切換、1.0x～2.0x 倍速播放、以及自動連續接續下一章。' +
        '</div>' +
        '<div class="audio-hub-features-grid">' +
          '<div class="audio-hub-feature-card">' +
            '<div class="audio-hub-feature-head"><span>🎙️</span> 國語和合本原聲</div>' +
            '<div class="audio-hub-feature-body">標準國語真人清晰朗讀，語調自然溫潤，支援全本舊約與新約 1,189 章線上即時串流與 MP3 下載。</div>' +
          '</div>' +
          '<div class="audio-hub-feature-card">' +
            '<div class="audio-hub-feature-head"><span>🎙️</span> 粵語和合本原聲</div>' +
            '<div class="audio-hub-feature-body">純正廣東話真人朗讀，發音典雅，適合粵語使用者靈修、聆聽與研讀。</div>' +
          '</div>' +
          '<div class="audio-hub-feature-card">' +
            '<div class="audio-hub-feature-head"><span>🎙️</span> 英文欽定本 (KJV)</div>' +
            '<div class="audio-hub-feature-body">經典 King James Version 原聲朗讀，莊嚴典雅，提供清晰美式/英式發音。</div>' +
          '</div>' +
          '<div class="audio-hub-feature-card">' +
            '<div class="audio-hub-feature-head"><span>⚡</span> 連續播放與倍速</div>' +
            '<div class="audio-hub-feature-body">支援 1.0x、1.25x、1.5x、1.75x、2.0x 任意切換，章節播畢無縫接續下一章。</div>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="audio-hub-table-card">' +
        '<div class="audio-hub-filter-bar">' +
          '<h3 style="margin:0;font-size:1.1rem;color:var(--fg);">📚 66 卷書音檔目錄與試聽</h3>' +
          '<div class="audio-hub-filter-pills" id="audioHubFilterPills">' +
            '<button type="button" class="audio-hub-pill active" data-filter="all">全部 (66)</button>' +
            '<button type="button" class="audio-hub-pill" data-filter="OT">舊約 (39)</button>' +
            '<button type="button" class="audio-hub-pill" data-filter="NT">新約 (27)</button>' +
          '</div>' +
        '</div>' +

        '<div class="audio-book-list-grid" id="audioBookListGrid"></div>' +
      '</div>' +
    '</div>';

    container.innerHTML = html;

    var filter = 'all';
    function renderBookCards() {
      var grid = document.getElementById('audioBookListGrid');
      if (!grid) return;
      var filtered = books.filter(function (b) {
        if (filter === 'OT') return b.t === 'OT';
        if (filter === 'NT') return b.t === 'NT';
        return true;
      });

      var cardsHtml = '';
      filtered.forEach(function (b) {
        cardsHtml += '<div class="audio-book-card">' +
          '<div class="audio-book-head">' +
            '<span class="audio-book-name">' + escapeHtml(b.zh) + ' <small style="font-weight:normal;color:var(--fg-dim);">' + escapeHtml(b.en) + '</small></span>' +
            '<span class="audio-book-chaps">共 ' + b.nch + ' 章</span>' +
          '</div>' +
          '<div class="audio-book-actions">' +
            '<button type="button" class="audio-book-action-btn play-book-audio" data-book="' + b.no + '" data-ver="zh_unv" title="播放國語和合本第 1 章">' +
              '▶ 國語' +
            '</button>' +
            '<button type="button" class="audio-book-action-btn play-book-audio" data-book="' + b.no + '" data-ver="zh_yue" title="播放粵語和合本第 1 章">' +
              '▶ 粵語' +
            '</button>' +
            '<button type="button" class="audio-book-action-btn play-book-audio" data-book="' + b.no + '" data-ver="en_kjv" title="播放英文 KJV 第 1 章">' +
              '▶ KJV' +
            '</button>' +
            '<button type="button" class="audio-book-action-btn go-book-read" data-book="' + b.no + '" title="前往閱讀經文">' +
              '📖 閱讀' +
            '</button>' +
          '</div>' +
        '</div>';
      });
      grid.innerHTML = cardsHtml;

      grid.querySelectorAll('.play-book-audio').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var bNo = parseInt(btn.getAttribute('data-book'), 10);
          var ver = btn.getAttribute('data-ver');
          audioState.versionKey = ver;
          showReader(bNo, 1, function () {
            startAudio(bNo, 1, 1);
          });
        });
      });

      grid.querySelectorAll('.go-book-read').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var bNo = parseInt(btn.getAttribute('data-book'), 10);
          showReader(bNo, 1);
        });
      });
    }

    renderBookCards();

    var filterPills = document.getElementById('audioHubFilterPills');
    if (filterPills) {
      filterPills.querySelectorAll('.audio-hub-pill').forEach(function (p) {
        p.addEventListener('click', function () {
          filterPills.querySelectorAll('.audio-hub-pill').forEach(function (x) { x.classList.remove('active'); });
          p.classList.add('active');
          filter = p.getAttribute('data-filter');
          renderBookCards();
        });
      });
    }
  }

  /* ===================== 知識網跳轉輔助函式 ===================== */
  function jumpToScriptureRef(refStr, highlightStrong) {
    if (!refStr) return false;
    var m = /^([\u4e00-\u9fa5\w]+)\s*(\d+)[:：](\d+)/.exec(refStr.trim());
    if (!m) {
      m = /^([\u4e00-\u9fa5\w]+)\s*(\d+)/.exec(refStr.trim());
    }
    if (m) {
      var bName = m[1];
      var chap = parseInt(m[2], 10) || 1;
      var sec = parseInt(m[3], 10) || null;
      var book = (state.index || []).find(function (b) {
        return b.zh === bName || b.ab === bName || (b.en && b.en.toLowerCase() === bName.toLowerCase());
      });
      if (book) {
        var normStrong = highlightStrong ? normalizeStrongCode(highlightStrong) : '';
        showReader(book.no, chap, function () {
          if (sec) {
            setTimeout(function () {
              var vRow = document.querySelector('.verse[data-sec="' + sec + '"]');
              if (vRow) {
                vRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
                vRow.classList.add('verse-flash-highlight');
                setTimeout(function () { vRow.classList.remove('verse-flash-highlight'); }, 2200);
              }
              if (normStrong && state.inter) {
                state.strong = normStrong;
                paintStrong();
              }
            }, 250);
          }
        });
        return true;
      }
    }
    return false;
  }

  function bindScriptureJumpLinks(container) {
    if (!container) return;
    container.querySelectorAll('.ref-scripture-jump').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        var ref = btn.getAttribute('data-ref') || btn.textContent;
        var st = btn.getAttribute('data-strong') || '';
        jumpToScriptureRef(ref, st);
      });
    });
  }

  /* ===================== 0. 《耶穌腳蹤》四福音編年與和合本紅字專欄面板 ===================== */
  function renderRefPanelJesusFootsteps() {
    var container = el.refPanelJesusFootsteps;
    if (!container) return;
    var jf = window.BibliaJesusFootsteps;
    if (!jf) {
      container.innerHTML = '<div class="ref-empty-state">《耶穌腳蹤》資料庫載入中…</div>';
      return;
    }
    if (refState.pendingJesusRoute) {
      jf.applyRoute(refState.pendingJesusRoute);
      refState.pendingJesusRoute = '';
    }
    jf.renderPanel(
      container,
      function () {
        renderRefPanelJesusFootsteps();
        updateHash({ replace: true });
      },
      jumpToScriptureRef,
      function (trajId, legIdx) {
        refState.pendingGeoTraj = trajId || 'tr_jesus';
        refState.pendingGeoLegIdx = typeof legIdx === 'number' ? legIdx : 0;
        if (window.BibliaGeographyAtlas) {
          window.BibliaGeographyAtlas.selectTrajectory(refState.pendingGeoTraj, refState.pendingGeoLegIdx);
          refState.pendingGeoTraj = '';
          refState.pendingGeoLegIdx = null;
        }
        showRef('geography');
      },
      showStrong
    );
    bindScriptureJumpLinks(container);
  }

  /* ===================== 1. 基督彌賽亞預言與新約應驗面板 ===================== */
  function renderRefPanelProphecy() {
    var container = el.refPanelProphecy;
    if (!container) return;

    var kb = window.BIBLIA_KNOWLEDGE_BASE || {};
    var allItems = kb.prophecies || [];

    var catsMap = {};
    allItems.forEach(function (p) {
      if (p.category) catsMap[p.category] = (catsMap[p.category] || 0) + 1;
    });

    var filtered = allItems.filter(function (p) {
      if (refState.prophecyCategory !== 'all' && p.category !== refState.prophecyCategory) return false;
      if (refState.prophecySearch) {
        var q = refState.prophecySearch.toLowerCase().trim();
        var matchTheme = (p.theme || '').toLowerCase().includes(q);
        var matchOt = (p.otRef + ' ' + p.otText).toLowerCase().includes(q);
        var matchNt = (p.ntRef + ' ' + p.ntText).toLowerCase().includes(q);
        var matchSig = (p.significance || '').toLowerCase().includes(q);
        if (!matchTheme && !matchOt && !matchNt && !matchSig) return false;
      }
      return true;
    });

    var html = '<div class="kb-sub-header">' +
      '<div class="kb-search-row">' +
        '<input type="search" id="prophecySearchInput" class="kb-search-input" placeholder="🔍 搜尋彌賽亞預言（如：童女、受難、創世記、復活、代贖）..." value="' + escapeHtml(refState.prophecySearch) + '">' +
      '</div>' +
      '<div class="kb-filter-pills" id="prophecyFilterPills">' +
        '<button type="button" class="kb-pill-btn ' + (refState.prophecyCategory === 'all' ? 'active' : '') + '" data-cat="all">全部 (' + allItems.length + ')</button>';

    Object.keys(catsMap).forEach(function (cat) {
      html += '<button type="button" class="kb-pill-btn ' + (refState.prophecyCategory === cat ? 'active' : '') + '" data-cat="' + escapeHtml(cat) + '">' +
        escapeHtml(cat) + ' (' + catsMap[cat] + ')</button>';
    });

    html += '</div></div>';

    if (!filtered.length) {
      html += '<p class="placeholder">無符合篩選條件之彌賽亞預言條目。</p>';
    } else {
      html += '<div class="prophecy-grid">';
      filtered.forEach(function (p) {
        html += '<div class="prophecy-card">' +
          '<div class="prophecy-card-header">' +
            '<h3 class="prophecy-title">' + escapeHtml(p.theme) + '</h3>' +
            '<span class="prophecy-badge">' + escapeHtml(p.category) + '</span>' +
          '</div>' +
          '<div class="prophecy-pair-box">' +
            '<div class="prophecy-side prophecy-side-ot">' +
              '<span class="prophecy-side-label">📜 舊約預言</span>' +
              '<span class="prophecy-side-ref ref-scripture-jump" data-ref="' + escapeHtml(p.otRef) + '">' + escapeHtml(p.otRef) + '</span>' +
              '<div class="prophecy-side-text">「' + escapeHtml(p.otText) + '」</div>' +
            '</div>' +
            '<div class="prophecy-divider-icon" aria-hidden="true">➔</div>' +
            '<div class="prophecy-side prophecy-side-nt">' +
              '<span class="prophecy-side-label">✝️ 新約應驗</span>' +
              '<span class="prophecy-side-ref ref-scripture-jump" data-ref="' + escapeHtml(p.ntRef) + '">' + escapeHtml(p.ntRef) + '</span>' +
              '<div class="prophecy-side-text">「' + escapeHtml(p.ntText) + '」</div>' +
            '</div>' +
          '</div>' +
          '<div class="prophecy-footer-meta">' +
            (p.hebrewGreek ? '<div><span class="prophecy-orig-term">原文字詞：' + escapeHtml(p.hebrewGreek) + '</span></div>' : '') +
            '<div style="margin-top:4px;"><strong>救贖神學釋義：</strong>' + escapeHtml(p.significance) + '</div>' +
          '</div>' +
        '</div>';
      });
      html += '</div>';
    }

    container.innerHTML = html;

    var sInput = container.querySelector('#prophecySearchInput');
    if (sInput) {
      sInput.addEventListener('input', function () {
        refState.prophecySearch = sInput.value;
        renderRefPanelProphecy();
      });
    }

    var pills = container.querySelector('#prophecyFilterPills');
    if (pills) {
      pills.querySelectorAll('.kb-pill-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          refState.prophecyCategory = btn.getAttribute('data-cat') || 'all';
          renderRefPanelProphecy();
        });
      });
    }

    bindScriptureJumpLinks(container);
  }

  /* ===================== 2. 聖經地理、多圖層地圖與 3D 地形圖集面板 ===================== */
  function renderRefPanelGeography() {
    var container = el.refPanelGeography;
    if (!container) return;

    var ga = window.BibliaGeographyAtlas;
    if (ga) {
      if (refState.pendingGeoTraj) {
        ga.selectTrajectory(refState.pendingGeoTraj, typeof refState.pendingGeoLegIdx === 'number' ? refState.pendingGeoLegIdx : undefined);
        refState.pendingGeoTraj = '';
        refState.pendingGeoLegIdx = null;
      }
      if (refState.pendingGeoScene) {
        ga.selectScene(refState.pendingGeoScene);
        refState.pendingGeoScene = '';
      }
      if (refState.pendingGeoSubTab) {
        ga.state.subTab = refState.pendingGeoSubTab;
        refState.pendingGeoSubTab = '';
      }
    }

    var igG = window.BibliaInfographics;
    var igGCtx = refInfographicCtx(renderRefPanelGeography);

    function buildLegacyRoutesAndPlacesHtml() {
      if (!refDataReady()) {
        ensureRefData(function () {
          if (el.refView && !el.refView.hidden && refState.activeTab === 'geography') renderRefPanelGeography();
        });
        return '<div class="reader-skeleton ref-skeleton" role="status" aria-label="正在載入動線與百處地名百科"><div class="sk-line" style="width:50%"></div><div class="sk-line"></div><div class="sk-line" style="width:75%"></div></div>';
      }
      var kb = window.BIBLIA_KNOWLEDGE_BASE || {};
      var chData = window.BIBLIA_CHALLENGE_DATA || {};
      var allItems = kb.geography || [];
      var allPlaces = chData.places || [];

      var filtered = allItems.filter(function (g) {
        if (refState.geoSearch) {
          var q = refState.geoSearch.toLowerCase().trim();
          var matchTitle = (g.title || '').toLowerCase().includes(q);
          var matchRoute = (g.routePoints || '').toLowerCase().includes(q);
          var matchDesc = (g.description || '').toLowerCase().includes(q);
          if (!matchTitle && !matchRoute && !matchDesc) return false;
        }
        return true;
      });

      var filteredPlaces = allPlaces.filter(function (p) {
        if (refState.geoSearch) {
          var q = refState.geoSearch.toLowerCase().trim();
          var hay = [p.name, (p.aliases || []).join(' '), p.nameMeaning, p.region, p.notes, p.verseRef, (p.clues || []).join(' ')].join(' ').toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      var html = (igG ? igG.mapHtml(igGCtx) : '') + '<div class="kb-sub-header">' +
        '<div class="kb-search-row" style="display:flex;gap:8px;align-items:center;">' +
          '<input type="search" id="geoSearchInput" class="kb-search-input" style="flex:1;" placeholder="🔍 搜尋聖經路線或地點（如：伯利恆、耶路撒冷、西奈山、加利利海、出埃及、保羅、羅馬）..." value="' + escapeHtml(refState.geoSearch) + '">' +
          (refState.geoSearch ? '<button type="button" id="geoClearSearchBtn" class="kb-pill-btn">✕ 顯示全部 (' + allPlaces.length + ' 處地標)</button>' : '') +
        '</div>' +
      '</div>';

      if (filtered.length) {
        html += '<h3 class="ig-table-title" style="margin:12px 0 8px;">🚩 聖經七大歷史與宣教動線 (' + filtered.length + ')</h3><div class="geo-grid">';
        filtered.forEach(function (g) {
          html += '<div class="geo-card">' +
            '<div class="geo-card-head">' +
              '<h3 class="geo-card-title">🗺️ ' + escapeHtml(g.title) + '</h3>' +
              '<span class="geo-period-tag">⏳ ' + escapeHtml(g.period) + '</span>' +
            '</div>' +
            '<div class="geo-route-flow">' +
              '<span class="geo-route-label">🚩 核心動線：</span>' +
              '<span class="geo-route-steps">' + g.routePoints.split(/\s*➔\s*/).map(function (pt) { return '<span>' + escapeHtml(pt) + '</span>'; }).join('<i aria-hidden="true">›</i>') + '</span>' +
            '</div>' +
            '<div><strong>📖 核心經文：</strong><span class="ref-scripture-jump" data-ref="' + escapeHtml(g.keyScriptures.split(';')[0]) + '">' + escapeHtml(g.keyScriptures) + '</span></div>' +
            '<p class="geo-desc-text">' + escapeHtml(g.description) + '</p>' +
            '<div class="geo-spiritual-box">' +
              '<strong>🕊️ 救贖象徵與靈修指引：</strong>' + escapeHtml(g.spiritualMeaning) +
            '</div>' +
          '</div>';
        });
        html += '</div>';
      }

      if (filteredPlaces.length) {
        html += '<h3 class="ig-table-title" style="margin:22px 0 10px;">📍 聖經關鍵城市與地標百科圖鑑 (' + filteredPlaces.length + ' 處)</h3>' +
          '<div class="character-grid">';
        filteredPlaces.forEach(function (p) {
          var bMeta = state.byNo && state.byNo[p.bookNo];
          var bName = bMeta ? bMeta.zh : ('書卷 #' + p.bookNo);
          html += '<div class="character-card" id="kbPlace_' + escapeHtml(p.id) + '">' +
            '<div class="char-header">' +
              '<div>' +
                '<h3 class="char-name">📍 ' + escapeHtml(p.name) + (p.aliases && p.aliases.length ? ' <small style="font-weight:normal;color:var(--fg-mute);">（' + escapeHtml(p.aliases.join('、')) + '）</small>' : '') + '</h3>' +
                '<div class="char-meaning">字義：' + escapeHtml(p.nameMeaning || '') + ' · 🧭 ' + escapeHtml(p.region || '') + '</div>' +
              '</div>' +
              '<span class="char-category-badge">《' + escapeHtml(bName) + '》</span>' +
            '</div>' +
            '<div class="char-keyverse"><span class="ref-scripture-jump" data-ref="' + escapeHtml((p.verseRef || '').split('/')[0].trim()) + '">📖 ' + escapeHtml(p.verseRef || '') + '</span>「' + escapeHtml(p.verseText || '') + '」</div>' +
            '<div class="char-body">' +
              '<div><strong>🏛️ 歷史事蹟：</strong>' + escapeHtml((p.clues || []).slice(1, 4).join(' ')) + '</div>' +
              '<div><strong>🌟 屬靈意義：</strong>' + escapeHtml(p.notes || '') + '</div>' +
              '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">' +
                '<a href="book_guide.html?book=' + p.bookNo + '" class="kb-pill-btn" style="text-decoration:none;font-size:0.78rem;">📘《' + escapeHtml(bName) + '》深度導讀</a>' +
                '<a href="#read/' + p.bookNo + '/' + (p.chap || 1) + '" class="kb-pill-btn" style="text-decoration:none;font-size:0.78rem;">📖 閱讀 ' + escapeHtml(bName) + ' ' + (p.chap || 1) + ' 章</a>' +
                '<a href="challenge.html#place" class="kb-pill-btn" style="text-decoration:none;font-size:0.78rem;">🎮 挑戰地名問答</a>' +
              '</div>' +
            '</div>' +
          '</div>';
        });
        html += '</div>';
      }

      if (!filtered.length && !filteredPlaces.length) {
        html += '<p class="placeholder">無符合搜尋條件之聖經地理路線或城市地標。</p>';
      }
      return html;
    }

    if (ga) {
      ga.renderPanel(container, buildLegacyRoutesAndPlacesHtml, function () {
        renderRefPanelGeography();
        updateHash({ replace: true });
      }, jumpToScriptureRef);
    } else {
      container.innerHTML = buildLegacyRoutesAndPlacesHtml();
    }

    var sInput = container.querySelector('#geoSearchInput');
    if (sInput) {
      sInput.addEventListener('input', function () {
        refState.geoSearch = sInput.value;
        renderRefPanelGeography();
        var again = el.refPanelGeography.querySelector('#geoSearchInput');
        if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
      });
    }
    var clearBtn = container.querySelector('#geoClearSearchBtn');
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        refState.geoSearch = '';
        renderRefPanelGeography();
      });
    }

    bindScriptureJumpLinks(container);
    if (igG) igG.bind(container, igGCtx);
  }

  /* ===================== 2B. 聖經九大時代主要產業與政經狀況面板 ===================== */
  function renderRefPanelEraEconomy() {
    var container = el.refPanelEraEconomy;
    if (!container) return;

    var ga = window.BibliaGeographyAtlas;
    if (ga && typeof ga.renderEraEconomyPanel === 'function') {
      if (refState.pendingEraEconId || refState.pendingEraEconView) {
        ga.selectEraEconomy(refState.pendingEraEconId || null, refState.pendingEraEconView || null);
        refState.pendingEraEconId = '';
        refState.pendingEraEconView = '';
      }
      ga.renderEraEconomyPanel(
        container,
        function () {
          renderRefPanelEraEconomy();
          updateHash({ replace: true });
        },
        jumpToScriptureRef,
        function (sceneId) {
          ga.selectScene(sceneId);
          showRef('geography');
        },
        function (trajId) {
          ga.selectTrajectory(trajId);
          showRef('geography');
        }
      );
      bindScriptureJumpLinks(container);
    } else {
      container.innerHTML = '<div class="ref-empty-state">各時代政經與主要產業資料庫載入中...</div>';
    }
  }

  /* ===================== 3. 聖經關鍵人物志面板 ===================== */
  function renderRefPanelCharacters() {
    var container = el.refPanelCharacters;
    if (!container) return;

    var kb = window.BIBLIA_KNOWLEDGE_BASE || {};
    var chData = window.BIBLIA_CHALLENGE_DATA || {};
    var baseChars = kb.characters || [];
    var extraChars = chData.characters || [];

    // 合併知識庫人物與挑戰題庫 74 位人物，確保任何人物連結皆有完整百科卡片
    var seenNames = {};
    var allItems = [];
    baseChars.forEach(function (c) {
      var shortName = (c.name || '').split(' (')[0].trim();
      seenNames[shortName] = c;
      allItems.push(c);
    });
    extraChars.forEach(function (ch) {
      if (seenNames[ch.name]) {
        seenNames[ch.name].bookNo = seenNames[ch.name].bookNo || ch.bookNo;
        seenNames[ch.name].chap = seenNames[ch.name].chap || ch.chap;
        return;
      }
      var bMeta = state.byNo && state.byNo[ch.bookNo];
      var bName = bMeta ? bMeta.zh : ('書卷 #' + ch.bookNo);
      allItems.push({
        id: ch.id,
        name: ch.name + (ch.aliases && ch.aliases.length ? ' (' + ch.aliases[0] + ')' : ''),
        nameMeaning: ch.nameMeaning || '',
        category: ch.category || '聖經人物',
        era: ch.era || '',
        keyVerse: (ch.verseRef ? ch.verseRef + ' ' : '') + '「' + (ch.verseText || '') + '」',
        books: bName + (ch.chap ? ' 第 ' + ch.chap + ' 章' : '') + (ch.verseRef ? '（' + ch.verseRef + '）' : ''),
        typologyAndRole: (ch.clues || []).slice(0, 3).join(' '),
        spiritualLegacy: ch.bio || (ch.clues && ch.clues[3]) || '',
        bookNo: ch.bookNo,
        chap: ch.chap
      });
    });

    var catsMap = {};
    allItems.forEach(function (c) {
      if (c.category) catsMap[c.category] = (catsMap[c.category] || 0) + 1;
    });

    var filtered = allItems.filter(function (c) {
      if (refState.charCategory !== 'all' && c.category !== refState.charCategory) return false;
      if (refState.charSearch) {
        var q = refState.charSearch.toLowerCase().trim();
        var matchName = (c.name || '').toLowerCase().includes(q);
        var matchBooks = (c.books || '').toLowerCase().includes(q);
        var matchRole = (c.typologyAndRole || '').toLowerCase().includes(q);
        var matchLegacy = (c.spiritualLegacy || '').toLowerCase().includes(q);
        if (!matchName && !matchBooks && !matchRole && !matchLegacy) return false;
      }
      return true;
    });

    var igP = window.BibliaInfographics;
    var igPCtx = refInfographicCtx(renderRefPanelCharacters);
    var html = (igP ? igP.peopleHtml(igPCtx) : '') + '<div class="kb-sub-header">' +
      '<div class="kb-search-row" style="display:flex;gap:8px;align-items:center;">' +
        '<input type="search" id="charSearchInput" class="kb-search-input" style="flex:1;" placeholder="🔍 搜尋聖經人物（共 ' + allItems.length + ' 位，如：亞伯拉罕、摩西、大衛、路得、以斯帖、彼得、保羅）..." value="' + escapeHtml(refState.charSearch) + '">' +
        (refState.charSearch ? '<button type="button" id="charClearSearchBtn" class="kb-pill-btn">✕ 顯示全部 (' + allItems.length + ')</button>' : '') +
      '</div>' +
      '<div class="kb-filter-pills" id="charFilterPills">' +
        '<button type="button" class="kb-pill-btn ' + (refState.charCategory === 'all' ? 'active' : '') + '" data-cat="all">全部 (' + allItems.length + ')</button>';

    Object.keys(catsMap).forEach(function (cat) {
      html += '<button type="button" class="kb-pill-btn ' + (refState.charCategory === cat ? 'active' : '') + '" data-cat="' + escapeHtml(cat) + '">' +
        escapeHtml(cat) + ' (' + catsMap[cat] + ')</button>';
    });

    html += '</div></div>';

    if (!filtered.length) {
      html += '<p class="placeholder">無符合篩選條件之聖經人物。</p>';
    } else {
      html += '<div class="character-grid">';
      filtered.forEach(function (c) {
        var bMeta = c.bookNo && state.byNo ? state.byNo[c.bookNo] : null;
        var bName = bMeta ? bMeta.zh : '';
        html += '<div class="character-card">' +
          '<div class="char-header">' +
            '<div>' +
              '<h3 class="char-name">👤 ' + escapeHtml(c.name) + '</h3>' +
              '<div class="char-meaning">名義原意：' + escapeHtml(c.nameMeaning) + ' · ⏳ ' + escapeHtml(c.era) + '</div>' +
            '</div>' +
            '<span class="char-category-badge">' + escapeHtml(c.category) + '</span>' +
          '</div>' +
          '<div class="char-keyverse">' + escapeHtml(c.keyVerse) + '</div>' +
          '<div class="char-body">' +
            '<div><strong>📜 記載書卷：</strong>' + escapeHtml(c.books) + '</div>' +
            '<div><strong>👑 事蹟與基督預表：</strong>' + escapeHtml(c.typologyAndRole) + '</div>' +
            '<div><strong>🌟 屬靈傳承與操練：</strong>' + escapeHtml(c.spiritualLegacy) + '</div>' +
            (c.bookNo ? (
              '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">' +
                '<a href="book_guide.html?book=' + c.bookNo + '" class="kb-pill-btn" style="text-decoration:none;font-size:0.78rem;">📘《' + escapeHtml(bName || ('書卷#' + c.bookNo)) + '》深度導讀</a>' +
                '<a href="#read/' + c.bookNo + '/' + (c.chap || 1) + '" class="kb-pill-btn" style="text-decoration:none;font-size:0.78rem;">📖 閱讀經文</a>' +
                '<a href="challenge.html#char" class="kb-pill-btn" style="text-decoration:none;font-size:0.78rem;">🎮 挑戰人物問答</a>' +
              '</div>'
            ) : '') +
          '</div>' +
        '</div>';
      });
      html += '</div>';
    }

    container.innerHTML = html;

    var sInput = container.querySelector('#charSearchInput');
    if (sInput) {
      sInput.addEventListener('input', function () {
        refState.charSearch = sInput.value;
        renderRefPanelCharacters();
        var again = el.refPanelCharacters.querySelector('#charSearchInput');
        if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
      });
    }
    var clearCharBtn = container.querySelector('#charClearSearchBtn');
    if (clearCharBtn) {
      clearCharBtn.addEventListener('click', function () {
        refState.charSearch = '';
        renderRefPanelCharacters();
      });
    }

    var pills = container.querySelector('#charFilterPills');
    if (pills) {
      pills.querySelectorAll('.kb-pill-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          refState.charCategory = btn.getAttribute('data-cat') || 'all';
          renderRefPanelCharacters();
        });
      });
    }

    bindScriptureJumpLinks(container);
    if (igP) igP.bind(container, igPCtx);
  }

  /* ===================== 4. 希伯來文與希臘文核心神學字詞庫面板（378 筆語料校正與即時查考） ===================== */
  function renderRefPanelWordStudy() {
    var container = el.refPanelWordStudy;
    if (!container) return;

    var allItems = getWordStudies();
    var meta = window.BIBLIA_WORD_STUDIES_META || {};
    var hebrewTotal = 0;
    var greekTotal = 0;
    var catOrder = meta.categories && meta.categories.length ? meta.categories.slice() : [];
    var catSeen = {};
    catOrder.forEach(function (c) { catSeen[c] = true; });
    allItems.forEach(function (w) {
      if (w.lang === 'Hebrew') hebrewTotal++;
      else if (w.lang === 'Greek') greekTotal++;
      if (w.category && !catSeen[w.category]) {
        catSeen[w.category] = true;
        catOrder.push(w.category);
      }
      if (!w._searchBlob) {
        w._searchBlob = normalizeWordSearchText(
          [w.term, w.translit, w.ascii, w.strong, w.category, w.pos, w.lexRef, w.meaning,
           (w.cuvRenderings || []).join(' '), w.theologicalCore, w.keyVerses].join(' ')
        );
      }
    });

    // 建立持久外殼（避免打字或中文組字時重建 input 導致焦點遺失）
    if (!container.querySelector('#wsShellRoot')) {
      var verifiedVerses = meta.verifiedVerses || 1466;
      container.innerHTML =
        '<div id="wsShellRoot" class="ws-shell">' +
          '<div class="ws-hero-banner">' +
            '<div class="ws-hero-title-row">' +
              '<h2 class="ws-hero-title">🔤 原文神學核心詞庫・語料校正查考中心</h2>' +
              '<span class="ws-verified-badge" title="所有原文字形、Strong 編號、出現節數與代表經節均與內建 WLC/WH 及和合本 1919 逐筆校正">✓ 語料 100% 校正</span>' +
            '</div>' +
            '<div class="ws-hero-stats">' +
              '<span class="ws-stat-chip"><strong>' + allItems.length + '</strong> 核心原文字詞</span>' +
              '<span class="ws-stat-chip">舊約希伯來文 <strong>' + hebrewTotal + '</strong></span>' +
              '<span class="ws-stat-chip">新約希臘文 <strong>' + greekTotal + '</strong></span>' +
              '<span class="ws-stat-chip"><strong>' + catOrder.length + '</strong> 大神學主題</span>' +
              '<span class="ws-stat-chip"><strong>' + verifiedVerses + '</strong> 處校正代表經節</span>' +
            '</div>' +
          '</div>' +
          '<div class="kb-sub-header ws-controls">' +
            '<div class="ws-search-toolbar">' +
              '<div class="ws-search-input-wrap">' +
                '<input type="text" id="wordSearchInput" class="kb-search-input" placeholder="🔍 搜尋原文、音譯、Strong 編號、和合本譯詞或主題（如：Hesed, H2617, G26, 恩典, 稱義, 救贖）..." autocomplete="off">' +
                '<button type="button" id="wordSearchClearBtn" class="ws-clear-btn" title="清除搜尋條件" aria-label="清除搜尋條件" hidden>×</button>' +
              '</div>' +
              '<select id="wordSortSelect" class="ws-sort-select" aria-label="詞條排序方式">' +
                '<option value="theme">排序：神學主題</option>' +
                '<option value="freq_desc">排序：出現節數（高→低）</option>' +
                '<option value="freq_asc">排序：出現節數（低→高）</option>' +
                '<option value="strong">排序：Strong 編號</option>' +
                '<option value="alpha">排序：音譯字母 A→Z</option>' +
              '</select>' +
            '</div>' +
            '<div class="ws-quick-row" id="wordQuickTags">' +
              '<span class="ws-quick-label">熱門查考：</span>' +
              '<button type="button" class="ws-quick-chip" data-wq="H2617">חֶסֶד 慈愛</button>' +
              '<button type="button" class="ws-quick-chip" data-wq="H7965">שָׁלוֹם 平安</button>' +
              '<button type="button" class="ws-quick-chip" data-wq="H1285">בְּרִית 聖約</button>' +
              '<button type="button" class="ws-quick-chip" data-wq="H6918">קָדוֹשׁ 聖潔</button>' +
              '<button type="button" class="ws-quick-chip" data-wq="G26">ἀγάπη 神愛</button>' +
              '<button type="button" class="ws-quick-chip" data-wq="G5485">χάρις 恩典</button>' +
              '<button type="button" class="ws-quick-chip" data-wq="G4102">πίστις 信心</button>' +
              '<button type="button" class="ws-quick-chip" data-wq="G1343">δικαιοσύνη 公義</button>' +
              '<button type="button" class="ws-quick-chip" data-wq="G3056">λόγος 道</button>' +
              '<button type="button" class="ws-quick-chip" data-wq="G4151">πνεῦμα 聖靈</button>' +
            '</div>' +
            '<div class="kb-filter-pills" id="wordFilterPills"></div>' +
            '<div class="kb-filter-pills ws-cat-pills" id="wordCategoryPills"></div>' +
          '</div>' +
          '<div class="ws-results-meta" id="wordResultsMeta"></div>' +
          '<div id="wordStudyGridHost"></div>' +
          '<div class="ws-pager-bar" id="wordPagerBar" hidden></div>' +
        '</div>';

      var sInput = container.querySelector('#wordSearchInput');
      var clearBtn = container.querySelector('#wordSearchClearBtn');
      var sortSel = container.querySelector('#wordSortSelect');
      var isComposing = false;
      var wsInputTimer = 0;

      if (sInput) {
        sInput.addEventListener('compositionstart', function () { isComposing = true; });
        sInput.addEventListener('compositionend', function () {
          isComposing = false;
          clearTimeout(wsInputTimer);
          refState.wordStudySearch = sInput.value;
          refState.wordStudyLimit = 36;
          if (container._wsUpdate) container._wsUpdate();
        });
        sInput.addEventListener('input', function () {
          if (isComposing) return;
          refState.wordStudySearch = sInput.value;
          refState.wordStudyLimit = 36;
          clearTimeout(wsInputTimer);
          wsInputTimer = setTimeout(function () {
            if (container._wsUpdate) container._wsUpdate();
          }, 70);
        });
      }
      if (clearBtn) {
        clearBtn.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          clearTimeout(wsInputTimer);
          refState.wordStudySearch = '';
          refState.wordStudyLimit = 36;
          if (sInput) { sInput.value = ''; sInput.focus(); }
          if (container._wsUpdate) container._wsUpdate();
        });
      }
      if (sortSel) {
        sortSel.addEventListener('change', function () {
          refState.wordStudySort = sortSel.value || 'theme';
          refState.wordStudyLimit = 36;
          if (container._wsUpdate) container._wsUpdate();
        });
      }
      var quickWrap = container.querySelector('#wordQuickTags');
      if (quickWrap) {
        quickWrap.querySelectorAll('.ws-quick-chip').forEach(function (qBtn) {
          qBtn.addEventListener('click', function () {
            var qVal = qBtn.getAttribute('data-wq') || '';
            clearTimeout(wsInputTimer);
            refState.wordStudyLang = 'all';
            refState.wordStudyCategory = 'all';
            refState.wordStudySearch = qVal;
            refState.wordStudyLimit = 36;
            if (sInput) sInput.value = qVal;
            if (container._wsUpdate) container._wsUpdate();
          });
        });
      }
    }

    // 同步控制項值
    var inputEl = container.querySelector('#wordSearchInput');
    if (inputEl && inputEl.value !== refState.wordStudySearch) {
      inputEl.value = refState.wordStudySearch || '';
    }
    var sortEl = container.querySelector('#wordSortSelect');
    if (sortEl) sortEl.value = refState.wordStudySort || 'theme';

    function updateWordStudyResults() {
      var rawQ = (refState.wordStudySearch || '').trim();
      var clearBtnEl = container.querySelector('#wordSearchClearBtn');
      if (clearBtnEl) clearBtnEl.hidden = !rawQ;

      var normQ = normalizeWordSearchText(rawQ);
      var qTokens = normQ ? normQ.split(/\s+/).filter(Boolean) : [];
      var strongQ = normalizeStrongCode(rawQ);

      // 1. 語言與搜尋過濾（供計算主題分類計數）
      var byLangAndSearch = allItems.filter(function (w) {
        if (refState.wordStudyLang !== 'all' && w.lang !== refState.wordStudyLang) return false;
        if (!qTokens.length) return true;
        if (strongQ && w.strong === strongQ) return true;
        for (var t = 0; t < qTokens.length; t++) {
          if (w._searchBlob.indexOf(qTokens[t]) === -1) return false;
        }
        return true;
      });

      // 統計主題計數
      var catCounts = {};
      byLangAndSearch.forEach(function (w) {
        if (w.category) catCounts[w.category] = (catCounts[w.category] || 0) + 1;
      });

      // 2. 語言篩選列
      var langPillsEl = container.querySelector('#wordFilterPills');
      if (langPillsEl) {
        langPillsEl.innerHTML =
          '<button type="button" class="kb-pill-btn ' + (refState.wordStudyLang === 'all' ? 'active' : '') + '" data-lang="all">全部 (' + allItems.length + ')</button>' +
          '<button type="button" class="kb-pill-btn ' + (refState.wordStudyLang === 'Hebrew' ? 'active' : '') + '" data-lang="Hebrew">希伯來文・舊約 (' + hebrewTotal + ')</button>' +
          '<button type="button" class="kb-pill-btn ' + (refState.wordStudyLang === 'Greek' ? 'active' : '') + '" data-lang="Greek">希臘文・新約 (' + greekTotal + ')</button>';
        langPillsEl.querySelectorAll('.kb-pill-btn').forEach(function (btn) {
          btn.addEventListener('click', function () {
            refState.wordStudyLang = btn.getAttribute('data-lang') || 'all';
            refState.wordStudyLimit = 36;
            updateWordStudyResults();
          });
        });
      }

      // 3. 十二大神學主題篩選列
      var catPillsEl = container.querySelector('#wordCategoryPills');
      if (catPillsEl) {
        var cHtml = '<button type="button" class="kb-pill-btn ws-cat-pill ' + (refState.wordStudyCategory === 'all' ? 'active' : '') + '" data-cat="all">全部主題 (' + byLangAndSearch.length + ')</button>';
        catOrder.forEach(function (cat) {
          var cnt = catCounts[cat] || 0;
          if (!cnt && refState.wordStudyCategory !== cat) return;
          cHtml += '<button type="button" class="kb-pill-btn ws-cat-pill ' + (refState.wordStudyCategory === cat ? 'active' : '') + '" data-cat="' + escapeHtml(cat) + '">' + escapeHtml(cat) + ' (' + cnt + ')</button>';
        });
        catPillsEl.innerHTML = cHtml;
        catPillsEl.querySelectorAll('.ws-cat-pill').forEach(function (btn) {
          btn.addEventListener('click', function () {
            refState.wordStudyCategory = btn.getAttribute('data-cat') || 'all';
            refState.wordStudyLimit = 36;
            updateWordStudyResults();
          });
        });
      }

      // 4. 主題過濾 + 排序
      var filtered = byLangAndSearch.filter(function (w) {
        return refState.wordStudyCategory === 'all' || w.category === refState.wordStudyCategory;
      });

      var sortMode = refState.wordStudySort || 'theme';
      if (sortMode !== 'theme') {
        filtered = filtered.slice();
        if (sortMode === 'freq_desc') {
          filtered.sort(function (a, b) { return (b.verseCount || 0) - (a.verseCount || 0); });
        } else if (sortMode === 'freq_asc') {
          filtered.sort(function (a, b) { return (a.verseCount || 0) - (b.verseCount || 0); });
        } else if (sortMode === 'strong') {
          filtered.sort(function (a, b) {
            if (a.lang !== b.lang) return a.lang === 'Hebrew' ? -1 : 1;
            return parseInt((a.strong || '').slice(1), 10) - parseInt((b.strong || '').slice(1), 10);
          });
        } else if (sortMode === 'alpha') {
          filtered.sort(function (a, b) {
            return normalizeWordSearchText(a.ascii || a.translit).localeCompare(normalizeWordSearchText(b.ascii || b.translit));
          });
        }
      }

      // 若精確搜尋 Strong 編號，將精確命中置頂
      if (strongQ) {
        filtered = filtered.slice().sort(function (a, b) {
          var am = a.strong === strongQ ? 0 : 1;
          var bm = b.strong === strongQ ? 0 : 1;
          return am - bm;
        });
      }

      var limit = refState.wordStudyLimit || 36;
      var shown = filtered.slice(0, limit);

      var metaEl = container.querySelector('#wordResultsMeta');
      if (metaEl) {
        var metaText = '顯示 <strong>' + shown.length + '</strong> / 共符合 <strong>' + filtered.length + '</strong> 筆原文字詞';
        if (rawQ) metaText += '（關鍵字：「' + escapeHtml(rawQ) + '」）';
        if (refState.wordStudyCategory !== 'all') metaText += ' · 主題：<strong>' + escapeHtml(refState.wordStudyCategory) + '</strong>';
        if (rawQ || refState.wordStudyLang !== 'all' || refState.wordStudyCategory !== 'all') {
          metaText += ' <button type="button" class="ws-reset-inline-btn" id="wsResetFiltersBtn">重置篩選</button>';
        }
        metaEl.innerHTML = metaText;
        var rstBtn = metaEl.querySelector('#wsResetFiltersBtn');
        if (rstBtn) {
          rstBtn.addEventListener('click', function () {
            refState.wordStudyLang = 'all';
            refState.wordStudyCategory = 'all';
            refState.wordStudySearch = '';
            refState.wordStudyLimit = 36;
            if (inputEl) inputEl.value = '';
            updateWordStudyResults();
          });
        }
      }

      var gridHost = container.querySelector('#wordStudyGridHost');
      var pagerBar = container.querySelector('#wordPagerBar');
      if (!gridHost) return;

      if (!filtered.length) {
        gridHost.innerHTML = '<p class="placeholder">無符合篩選條件之神學原文字詞。可嘗試輸入 Strong 編號（如 H2617、G26）、中文神學關鍵字或英文音譯。</p>';
        if (pagerBar) pagerBar.hidden = true;
        return;
      }

      var gHtml = '<div class="word-study-grid">';
      shown.forEach(function (w) {
        var isHeb = w.lang === 'Hebrew';
        var metaBits = [];
        if (w.category) metaBits.push('<span class="word-cat-tag">' + escapeHtml(w.category) + '</span>');
        if (w.pos) metaBits.push('<span class="word-pos-tag">' + escapeHtml(w.pos) + '</span>');
        if (w.lexRef) metaBits.push('<span class="word-lexref-tag">' + escapeHtml(w.lexRef) + '</span>');

        var cuvHtml = '';
        if (w.cuvRenderings && w.cuvRenderings.length) {
          cuvHtml = '<div class="word-cuv-row"><span class="word-cuv-label">和合本常見譯詞：</span>' +
            w.cuvRenderings.map(function (c) { return '<span class="word-cuv-chip">' + escapeHtml(c) + '</span>'; }).join('') +
          '</div>';
        }

        var versesHtml = '';
        if (w.keyVerseItems && w.keyVerseItems.length) {
          versesHtml = '<div class="word-verses-row"><div class="word-verses-title">📖 校正代表經節（點擊直達經文）：</div><div class="word-verses-list">' +
            w.keyVerseItems.map(function (kv) {
              return '<div class="word-verse-item">' +
                '<button type="button" class="ref-scripture-jump word-verse-btn" data-ref="' + escapeHtml(kv.ref) + '" data-strong="' + escapeHtml(w.strong) + '" title="跳轉至 ' + escapeHtml(kv.ref) + ' 閱讀原文對照">' + escapeHtml(kv.ref) + '</button>' +
                (kv.note ? '<span class="word-verse-quote">「' + escapeHtml(kv.note) + '」</span>' : '') +
              '</div>';
            }).join('') +
          '</div></div>';
        } else if (w.keyVerses) {
          versesHtml = '<div class="word-verses-row"><strong>📖 代表經節：</strong>' + escapeHtml(w.keyVerses) + '</div>';
        }

        var relHtml = '';
        if (w.related && w.related.length) {
          relHtml = '<div class="word-related-row"><span class="word-rel-label">🔗 關聯／新舊約對應：</span>' +
            w.related.map(function (r) {
              var lbl = r.strong + (r.term ? ' ' + r.term : '');
              return '<button type="button" class="word-rel-chip' + (r.inLexicon ? ' in-lexicon' : '') + '" data-strong="' + escapeHtml(r.strong) + '" data-inlex="' + (r.inLexicon ? '1' : '0') + '" title="' + (r.inLexicon ? '點擊於原文詞庫查看 ' + escapeHtml(lbl) : '點擊查閱 Strong 字典 ' + escapeHtml(lbl)) + '">' + escapeHtml(lbl) + '</button>';
            }).join('') +
          '</div>';
        }

        var vCntLabel = w.verseCount ? (' (' + w.verseCount + ' 節)') : '';
        gHtml += '<article class="word-study-card" data-strong="' + escapeHtml(w.strong) + '">' +
          '<div class="word-header-row">' +
            '<div class="word-orig-wrap">' +
              '<span class="word-orig-text ' + (isHeb ? 'rtl' : 'greek') + '" dir="' + (isHeb ? 'rtl' : 'ltr') + '">' + escapeHtml(w.term) + '</span>' +
              '<span class="word-translit">' + escapeHtml(w.translit) + '</span>' +
            '</div>' +
            '<button type="button" class="word-strong-badge open-strong-btn" data-strong="' + escapeHtml(w.strong) + '" title="開啟 Strong 原文字典釋義">' + escapeHtml(w.strong) + '</button>' +
          '</div>' +
          '<div class="word-meta-badges">' + metaBits.join('') + '</div>' +
          '<div class="word-definition">' + escapeHtml(w.meaning) + '</div>' +
          cuvHtml +
          '<div class="word-occurrences">📊 ' + escapeHtml(w.occurrences) + '</div>' +
          '<div class="word-core-text">' + escapeHtml(w.theologicalCore) + '</div>' +
          versesHtml +
          relHtml +
          '<div class="word-card-actions">' +
            '<button type="button" class="word-action-btn primary open-strong-btn" data-strong="' + escapeHtml(w.strong) + '">📖 Strong 字典</button>' +
            '<button type="button" class="word-action-btn search-strong-btn" data-strong="' + escapeHtml(w.strong) + '">🔍 查考全書' + escapeHtml(vCntLabel) + '</button>' +
            '<button type="button" class="word-action-btn copy-word-btn" data-strong="' + escapeHtml(w.strong) + '" title="複製此原文字詞神學筆記">📋 複製</button>' +
          '</div>' +
        '</article>';
      });
      gHtml += '</div>';
      gridHost.innerHTML = gHtml;

      // 綁定按鈕事件
      gridHost.querySelectorAll('.open-strong-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var code = btn.getAttribute('data-strong');
          if (code && typeof showStrong === 'function') showStrong(code);
        });
      });

      gridHost.querySelectorAll('.search-strong-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var code = normalizeStrongCode(btn.getAttribute('data-strong'));
          if (!code) return;
          if (el.searchVersionSelect) el.searchVersionSelect.value = 'strong';
          showSearch(code, 'strong');
        });
      });

      gridHost.querySelectorAll('.word-rel-chip').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var code = btn.getAttribute('data-strong');
          var inLex = btn.getAttribute('data-inlex') === '1';
          if (inLex) {
            refState.wordStudyLang = 'all';
            refState.wordStudyCategory = 'all';
            refState.wordStudySearch = code;
            refState.wordStudyLimit = 36;
            if (inputEl) inputEl.value = code;
            updateWordStudyResults();
            if (el.refPanelWordStudy) el.refPanelWordStudy.scrollIntoView({ behavior: 'smooth', block: 'start' });
          } else if (code) {
            showStrong(code);
          }
        });
      });

      gridHost.querySelectorAll('.copy-word-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var w = findWordStudyByStrong(btn.getAttribute('data-strong'));
          if (!w) return;
          var txt = w.term + ' (' + w.translit + ', ' + w.strong + ')\n' +
            '釋義：' + w.meaning + '\n' +
            '語料統計：' + w.occurrences + '\n' +
            '神學核心：' + w.theologicalCore + '\n' +
            '代表經節：' + w.keyVerses;
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(txt).then(function () {
              showToast('已複製原文詞條：' + w.term + ' (' + w.strong + ')');
            });
          } else {
            showToast('已選取詞條：' + w.strong);
          }
        });
      });

      bindScriptureJumpLinks(gridHost);

      // 分頁／顯示更多列
      if (pagerBar) {
        var remaining = filtered.length - shown.length;
        if (remaining > 0) {
          pagerBar.hidden = false;
          pagerBar.innerHTML =
            '<button type="button" class="btn btn-primary" id="wsLoadMoreBtn">顯示更多（尚餘 ' + remaining + ' 筆）</button>' +
            '<button type="button" class="btn" id="wsShowAllBtn">展開全部 ' + filtered.length + ' 筆</button>';
          var moreBtn = pagerBar.querySelector('#wsLoadMoreBtn');
          var allBtn = pagerBar.querySelector('#wsShowAllBtn');
          if (moreBtn) {
            moreBtn.addEventListener('click', function () {
              refState.wordStudyLimit = (refState.wordStudyLimit || 36) + 36;
              updateWordStudyResults();
            });
          }
          if (allBtn) {
            allBtn.addEventListener('click', function () {
              refState.wordStudyLimit = filtered.length;
              updateWordStudyResults();
            });
          }
        } else {
          pagerBar.hidden = true;
          pagerBar.innerHTML = '';
        }
      }
    }

    container._wsUpdate = updateWordStudyResults;
    updateWordStudyResults();
  }

  /* ===================== 5. 研經難題與護教專題面板 ===================== */
  function renderRefPanelApologetics() {
    var container = el.refPanelApologetics;
    if (!container) return;

    var kb = window.BIBLIA_KNOWLEDGE_BASE || {};
    var allItems = kb.apologetics || [];

    var catsMap = {};
    allItems.forEach(function (a) {
      if (a.category) catsMap[a.category] = (catsMap[a.category] || 0) + 1;
    });

    var filtered = allItems.filter(function (a) {
      if (refState.apologeticsCategory !== 'all' && a.category !== refState.apologeticsCategory) return false;
      if (refState.apologeticsSearch) {
        var q = refState.apologeticsSearch.toLowerCase().trim();
        var matchTitle = (a.title || '').toLowerCase().includes(q);
        var matchQ = (a.question || '').toLowerCase().includes(q);
        var matchCore = (a.exegeticalCore || '').toLowerCase().includes(q);
        if (!matchTitle && !matchQ && !matchCore) return false;
      }
      return true;
    });

    var html = '<div class="kb-sub-header">' +
      '<div class="kb-search-row">' +
        '<input type="search" id="apologeticsSearchInput" class="kb-search-input" placeholder="🔍 搜尋研經難題（如：創造、苦難、約伯、迦南、福音書、稱義）..." value="' + escapeHtml(refState.apologeticsSearch) + '">' +
      '</div>' +
      '<div class="kb-filter-pills" id="apologeticsFilterPills">' +
        '<button type="button" class="kb-pill-btn ' + (refState.apologeticsCategory === 'all' ? 'active' : '') + '" data-cat="all">全部 (' + allItems.length + ')</button>';

    Object.keys(catsMap).forEach(function (cat) {
      html += '<button type="button" class="kb-pill-btn ' + (refState.apologeticsCategory === cat ? 'active' : '') + '" data-cat="' + escapeHtml(cat) + '">' +
        escapeHtml(cat) + ' (' + catsMap[cat] + ')</button>';
    });

    html += '</div></div>';

    if (!filtered.length) {
      html += '<p class="placeholder">無符合篩選條件之研經難題。</p>';
    } else {
      html += '<div class="apologetics-list">';
      filtered.forEach(function (a) {
        html += '<div class="apologetics-card">' +
          '<div class="apologetics-card-head">' +
            '<h3 class="apologetics-card-title">💡 ' + escapeHtml(a.title) + '</h3>' +
            '<span class="prophecy-badge">' + escapeHtml(a.category) + '</span>' +
          '</div>' +
          '<div class="apologetics-q-box">❓ 爭端焦點：' + escapeHtml(a.question) + '</div>' +
          '<div class="apologetics-section">' +
            '<span class="apologetics-sec-label">🏛️ 正統學術進路：</span>' +
            '<div class="apologetics-sec-content">' + escapeHtml(a.scholarshipView) + '</div>' +
          '</div>' +
          '<div class="apologetics-section">' +
            '<span class="apologetics-sec-label">🔑 釋經學核心解答：</span>' +
            '<div class="apologetics-sec-content">' + escapeHtml(a.exegeticalCore) + '</div>' +
          '</div>' +
          '<div><strong>📖 核心經文：</strong>' + escapeHtml(a.keyReferences) + '</div>' +
        '</div>';
      });
      html += '</div>';
    }

    container.innerHTML = html;

    var sInput = container.querySelector('#apologeticsSearchInput');
    if (sInput) {
      sInput.addEventListener('input', function () {
        refState.apologeticsSearch = sInput.value;
        renderRefPanelApologetics();
      });
    }

    var pills = container.querySelector('#apologeticsFilterPills');
    if (pills) {
      pills.querySelectorAll('.kb-pill-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          refState.apologeticsCategory = btn.getAttribute('data-cat') || 'all';
          renderRefPanelApologetics();
        });
      });
    }

    bindScriptureJumpLinks(container);
  }

  /* ===================== 6. 聖約神學矩陣與歷代信經面板 ===================== */
  function renderRefPanelCovenantsCreeds() {
    var container = el.refPanelCovenantsCreeds;
    if (!container) return;

    var kb = window.BIBLIA_KNOWLEDGE_BASE || {};
    var covs = kb.covenants || [];
    var creeds = kb.creeds || [];

    var igV = window.BibliaInfographics;
    var html = (igV && refState.covTab === 'covenants' ? igV.covenantChainHtml(refInfographicCtx(renderRefPanelCovenantsCreeds)) : '') + '<div class="kb-sub-header">' +
      '<div class="kb-filter-pills" id="covCreedNavTabs">' +
        '<button type="button" class="kb-pill-btn ' + (refState.covTab === 'covenants' ? 'active' : '') + '" data-tab="covenants">📜 六大聖約神學立體矩陣</button>' +
        '<button type="button" class="kb-pill-btn ' + (refState.covTab === 'creeds' ? 'active' : '') + '" data-tab="creeds">🏛️ 歷代大公信經 (使徒/尼西亞/迦克敦)</button>' +
      '</div>' +
    '</div>';

    if (refState.covTab === 'covenants') {
      html += '<div class="covenants-matrix-wrap">' +
        '<table class="covenants-table">' +
          '<thead>' +
            '<tr>' +
              '<th>聖約名稱</th>' +
              '<th>立約雙方與代表</th>' +
              '<th>立約記號</th>' +
              '<th>恩典應許</th>' +
              '<th>基督裡的終極成全</th>' +
            '</tr>' +
          '</thead>' +
          '<tbody>';
      covs.forEach(function (c) {
        html += '<tr>' +
          '<td class="cov-name">' + escapeHtml(c.name) + '<br><small style="color:var(--fg-dim);font-weight:normal;">' + escapeHtml(c.scripture) + '</small></td>' +
          '<td>' + escapeHtml(c.parties) + '</td>' +
          '<td><span class="prophecy-badge">' + escapeHtml(c.covenantSign) + '</span></td>' +
          '<td>' + escapeHtml(c.promises) + '</td>' +
          '<td>' + escapeHtml(c.christFulfillment) + '</td>' +
        '</tr>';
      });
      html += '</tbody></table></div>';
    } else {
      html += '<div class="creed-grid">';
      creeds.forEach(function (cr) {
        html += '<div class="creed-card">' +
          '<h3 class="creed-card-title">' + escapeHtml(cr.title) + '</h3>' +
          '<div class="creed-meta-sub">⏳ ' + escapeHtml(cr.period) + ' · 🛡️ ' + escapeHtml(cr.role) + '</div>' +
          '<div class="creed-text-box">' + escapeHtml(cr.textZh) + '</div>' +
        '</div>';
      });
      html += '</div>';
    }

    container.innerHTML = html;

    var tabs = container.querySelector('#covCreedNavTabs');
    if (tabs) {
      tabs.querySelectorAll('.kb-pill-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          refState.covTab = btn.getAttribute('data-tab') || 'covenants';
          renderRefPanelCovenantsCreeds();
        });
      });
    }

    bindScriptureJumpLinks(container);
  }

  /* ===================== 7. 雙欄研經對照工作台 (Study Workbench) 控制器 ===================== */
  var workbenchState = {
    isOpen: false,
    isExpanded: false,
    activeTab: 'outline', // 'outline' | 'theology' | 'history' | 'notes' | 'wordstudy'
    wordSearch: ''
  };

  function setupWorkbench() {
    if (el.workbenchToggleBtn) {
      el.workbenchToggleBtn.addEventListener('click', function () {
        toggleWorkbench();
      });
    }
    if (el.wbCloseBtn) {
      el.wbCloseBtn.addEventListener('click', function () {
        toggleWorkbench(false);
      });
    }
    if (el.wbWidescreenBtn) {
      el.wbWidescreenBtn.addEventListener('click', function () {
        workbenchState.isExpanded = !workbenchState.isExpanded;
        if (el.readerStudyWorkbench) el.readerStudyWorkbench.classList.toggle('wb-expanded', workbenchState.isExpanded);
        el.wbWidescreenBtn.textContent = workbenchState.isExpanded ? '⤡' : '⤢';
      });
    }
    if (el.workbenchTabs) {
      el.workbenchTabs.querySelectorAll('.wb-tab-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var tab = btn.getAttribute('data-wbtab');
          workbenchState.activeTab = tab;
          el.workbenchTabs.querySelectorAll('.wb-tab-btn').forEach(function (x) {
            var active = (x.getAttribute('data-wbtab') === tab);
            x.classList.toggle('active', active);
            x.setAttribute('aria-selected', active ? 'true' : 'false');
          });
          renderWorkbenchContent();
        });
      });
    }
  }

  function toggleWorkbench(forceOpen) {
    if (typeof forceOpen === 'boolean') {
      workbenchState.isOpen = forceOpen;
    } else {
      workbenchState.isOpen = !workbenchState.isOpen;
    }

    if (el.readerStudyWorkbench) el.readerStudyWorkbench.hidden = !workbenchState.isOpen;
    if (el.readerMainWrap) el.readerMainWrap.classList.toggle('with-workbench', workbenchState.isOpen);
    if (el.workbenchToggleBtn) el.workbenchToggleBtn.classList.toggle('active', workbenchState.isOpen);

    if (workbenchState.isOpen) {
      ensureRefData(function () {
        renderWorkbenchContent();
      });
      showToast('已開啟雙欄研經工作台 🖥️（按 W 鍵關閉）');
    }
  }

  function renderWorkbenchContent() {
    if (!workbenchState.isOpen || !el.workbenchBody) return;

    var bNo = state.bookNo || 1;
    var chap = state.chap || 1;
    var meta = (state.index || []).find(function (b) { return b.no === bNo; }) || { zh: '書卷', en: 'Book' };

    if (el.wbBookLabel) {
      el.wbBookLabel.textContent = meta.zh + ' 第 ' + chap + ' 章 (' + meta.en + ')';
    }

    var isOT = bNo <= 39;
    var studiesData = isOT ? (window.BIBLIA_BOOK_STUDIES_OT || {}) : (window.BIBLIA_BOOK_STUDIES_NT || {});
    var bookStudy = studiesData[String(bNo)] || null;
    var kb = window.BIBLIA_KNOWLEDGE_BASE || {};

    var html = '';

    // 1. 導讀大綱分頁 (Outline Tab)
    if (workbenchState.activeTab === 'outline') {
      if (bookStudy && bookStudy.meta) {
        html += '<div class="wb-card">' +
          '<div class="wb-card-title">📖 ' + escapeHtml(meta.zh) + ' 核心神學主題</div>' +
          '<p class="wb-text"><i class="fas fa-quote-left"></i> ' + escapeHtml(bookStudy.meta.theme) + ' <i class="fas fa-quote-right"></i></p>' +
          '<div class="wb-meta-grid">' +
            '<div class="wb-meta-item">原知名稱：<strong>' + escapeHtml(bookStudy.meta.originalTitle || '') + '</strong></div>' +
            '<div class="wb-meta-item">全書章數：<strong>共 ' + escapeHtml(bookStudy.meta.chapters || '') + ' 章</strong></div>' +
          '</div>' +
        '</div>';

        if (bookStudy.meta.keyVerses && bookStudy.meta.keyVerses.length) {
          html += '<div class="wb-card">' +
            '<div class="wb-card-title">✨ 本書核心金句</div>';
          bookStudy.meta.keyVerses.forEach(function (kv) {
            html += '<div class="wb-key-verse">' +
              '<span class="wb-kv-ref ref-scripture-jump" data-ref="' + escapeHtml(kv.ref) + '">' + escapeHtml(kv.ref) + '</span>' +
              '<div class="wb-kv-text">「' + escapeHtml(kv.text) + '」</div>' +
              '<div style="font-size:0.75rem;color:var(--fg-dim);margin-top:2px;">' + escapeHtml(kv.note || '') + '</div>' +
            '</div>';
          });
          html += '</div>';
        }

        if (bookStudy.structureAndOutline && bookStudy.structureAndOutline.outline) {
          html += '<div class="wb-card">' +
            '<div class="wb-card-title">📊 全書文學架構與大綱</div>' +
            '<div class="wb-outline-list">';
          bookStudy.structureAndOutline.outline.forEach(function (item) {
            var isCurrent = (item.chapters || '').includes(String(chap));
            html += '<div class="wb-outline-row ' + (isCurrent ? 'current-chap' : '') + '">' +
              '<span class="wb-outline-chaps">' + escapeHtml(item.part || '') + ' (' + escapeHtml(item.chapters || '') + ')</span>' +
              '<span class="wb-outline-title">' + escapeHtml(item.title || '') + '</span>' +
            '</div>';
          });
          html += '</div></div>';
        }

        html += '<a class="wb-btn-fullstudy" href="#ref/book_study/' + bNo + '">' +
          '<span>👑 開啟 ' + escapeHtml(meta.zh) + ' 完整 7x7 專家級研經專頁</span>' +
        '</a>';
        if (bNo >= 40 && bNo <= 43) {
          html += '<div class="wb-card wb-jesus-card">' +
            '<div class="wb-card-title">👣 四福音《耶穌腳蹤》編年與紅字聖言</div>' +
            '<p class="wb-text">同步對照十二章四福音合參時間軸、1,941 節和合本紅字聖言、貨幣度量衡與舊約出處。</p>' +
            '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;">' +
              '<a class="kb-pill-btn" href="#ref/jesus_footsteps" style="text-decoration:none;">👣 開啟《耶穌腳蹤》專欄 ➔</a>' +
              '<a class="kb-pill-btn" href="#ref/geography/tr_jesus" style="text-decoration:none;">🗺️ 3D 耶穌移動軌跡（8 期 63 站）</a>' +
            '</div>' +
          '</div>';
        }
      } else {
        html += '<div class="wb-card"><p class="wb-text">正典研經資料載入中或正在準備本卷導讀...</p></div>';
      }
    }
    // 2. 神學基督分頁 (Theology Tab)
    else if (workbenchState.activeTab === 'theology') {
      if (bookStudy && bookStudy.theologyAndChrist) {
        var tc = bookStudy.theologyAndChrist;
        html += '<div class="wb-card">' +
          '<div class="wb-card-title">👑 基督預表與應驗 (Christology)</div>' +
          '<p class="wb-text">' + escapeHtml(tc.christTypology || '') + '</p>' +
        '</div>';

        if (tc.covenantConnection) {
          html += '<div class="wb-card">' +
            '<div class="wb-card-title">📜 聖約神學脈絡 (Covenant)</div>' +
            '<p class="wb-text">' + escapeHtml(tc.covenantConnection) + '</p>' +
          '</div>';
        }

        if (tc.coreThemes && tc.coreThemes.length) {
          html += '<div class="wb-card">' +
            '<div class="wb-card-title">💎 核心神學教義主題</div>';
          tc.coreThemes.forEach(function (ct) {
            html += '<div style="margin-bottom:8px;">' +
              '<strong style="color:var(--accent);">' + escapeHtml(ct.theme || '') + '：</strong>' +
              '<span style="font-size:0.875rem;color:var(--fg);">' + escapeHtml(ct.content || '') + '</span>' +
            '</div>';
          });
          html += '</div>';
        }
      } else {
        html += '<div class="wb-card"><p class="wb-text">本卷神學與基督論資料載入中...</p></div>';
      }
    }
    // 3. 歷史年代與地圖分頁 (History Tab)
    else if (workbenchState.activeTab === 'history') {
      if (bookStudy && bookStudy.historicalContext) {
        var hc = bookStudy.historicalContext;
        html += '<div class="wb-card">' +
          '<div class="wb-card-title">⏳ 成書歷史與地理背景</div>' +
          '<p class="wb-text">' + escapeHtml(hc.summary || '') + '</p>' +
          '<div class="wb-meta-grid">' +
            '<div class="wb-meta-item">作者：<strong>' + escapeHtml(bookStudy.meta.author || '') + '</strong></div>' +
            '<div class="wb-meta-item">成書年代：<strong>' + escapeHtml(bookStudy.meta.date || '') + '</strong></div>' +
            '<div class="wb-meta-item">寫作地點：<strong>' + escapeHtml(bookStudy.meta.location || '') + '</strong></div>' +
            '<div class="wb-meta-item">首要受眾：<strong>' + escapeHtml(bookStudy.meta.recipients || '') + '</strong></div>' +
          '</div>' +
        '</div>';

        if (hc.archaeology) {
          html += '<div class="wb-card">' +
            '<div class="wb-card-title">🏺 考古文物實證</div>' +
            '<p class="wb-text">' + escapeHtml(hc.archaeology) + '</p>' +
          '</div>';
        }
      } else {
        html += '<div class="wb-card"><p class="wb-text">本卷歷史考古背景載入中...</p></div>';
      }

      if (window.BibliaGeographyAtlas && typeof window.BibliaGeographyAtlas.renderWorkbenchGeoCardsHtml === 'function') {
        html += window.BibliaGeographyAtlas.renderWorkbenchGeoCardsHtml(bNo, chap);
      }
    }
    // 4. 本章筆記分頁 (Notes Tab)
    else if (workbenchState.activeTab === 'notes') {
      var chapterPrefix = bNo + ':' + chap + ':';
      var chapNotes = [];
      var allNotes = notes || {};
      Object.keys(allNotes).forEach(function (k) {
        if (k.startsWith(chapterPrefix)) {
          var sec = k.split(':')[2];
          chapNotes.push({ sec: sec, text: allNotes[k].text, tags: allNotes[k].tags });
        }
      });

      html += '<div class="wb-card">' +
        '<div class="wb-card-title">✏️ 經文靈修筆記（第 ' + chap + ' 章）</div>' +
        '<p class="wb-text">在此快速記錄本章靈修感想，或點擊左側經節號開啟指定節筆記。</p>' +
        '<div class="wb-note-box">' +
          '<textarea id="wbQuickNoteInput" class="wb-note-textarea" rows="4" placeholder="記錄本章第 ' + chap + ' 章的靈修心得與講章札記..."></textarea>' +
          '<button type="button" id="wbSaveNoteBtn" class="btn btn-primary wb-note-save-btn">儲存本章筆記</button>' +
        '</div>' +
      '</div>';

      if (chapNotes.length) {
        html += '<div class="wb-card">' +
          '<div class="wb-card-title">🔖 已存經節筆記 (' + chapNotes.length + ')</div>';
        chapNotes.forEach(function (cn) {
          html += '<div style="margin-bottom:8px;padding-bottom:8px;border-bottom:1px dashed var(--line);">' +
            '<strong class="ref-scripture-jump" data-ref="' + meta.zh + ' ' + chap + ':' + cn.sec + '">第 ' + cn.sec + ' 節：</strong> ' +
            '<span>' + escapeHtml(cn.text) + '</span>' +
          '</div>';
        });
        html += '</div>';
      }
    }
    // 5. 原文神學字彙分頁 (Word Study Tab — 自動透過語料／Strong 索引比對本章出現的核心神學原文字詞 + 378 筆速查)
    else if (workbenchState.activeTab === 'wordstudy') {
      var targetLang = isOT ? 'Hebrew' : 'Greek';
      var idxLang = isOT ? 'H' : 'G';
      var allLangWords = getWordStudies().filter(function (w) { return w.lang === targetLang; });

      // 若 Strong 反向索引尚未載入，背景非同步載入後立即自動重新渲染本章精準匹配詞條
      if (!strongIdx[idxLang]) {
        var reqB = bNo, reqC = chap;
        ensureStrongIndex([idxLang], function () {
          if (workbenchState.isOpen && workbenchState.activeTab === 'wordstudy' && state.bookNo === reqB && state.chap === reqC) {
            renderWorkbenchContent();
          }
        });
      }

      // 1) 優先透過 Strong 反向索引精確掃描本章（不需開啟逐字對照也能精準抓出本章出現節數！）
      var chapStrongs = {};
      if (strongIdx[idxLang]) {
        var chapStart = bNo * 1000000 + chap * 1000;
        var chapEnd = chapStart + 999;
        var bag = strongIdx[idxLang];
        for (var wi = 0; wi < allLangWords.length; wi++) {
          var sKey = allLangWords[wi].strong;
          var deltas = bag[sKey];
          if (!deltas) continue;
          var acc = 0, hitsInChap = 0;
          for (var di = 0; di < deltas.length; di++) {
            acc += deltas[di];
            if (acc > chapEnd) break;
            if (acc >= chapStart) hitsInChap++;
          }
          if (hitsInChap > 0) chapStrongs[sKey] = hitsInChap;
        }
      }
      // 2) 若索引尚未回傳，備援掃描已載入之字詞層或 DOM
      if (!Object.keys(chapStrongs).length) {
        var bookObj = state.cache[bNo];
        if (bookObj && bookObj.ch) {
          var cObj = bookObj.ch.find(function (c) { return c.c === chap; });
          if (cObj && cObj.v) {
            cObj.v.forEach(function (v) {
              if (!v.w) return;
              Object.keys(v.w).forEach(function (vk) {
                (v.w[vk] || []).forEach(function (u) {
                  (u.s || []).forEach(function (sc) {
                    var n = normalizeStrongCode(sc);
                    if (n) chapStrongs[n] = (chapStrongs[n] || 0) + 1;
                  });
                });
              });
            });
          }
        }
      }

      var chapMatches = allLangWords
        .filter(function (w) { return !!chapStrongs[w.strong]; })
        .sort(function (a, b) { return (chapStrongs[b.strong] || 0) - (chapStrongs[a.strong] || 0); });
      var wbQ = normalizeWordSearchText((workbenchState.wordSearch || '').trim());
      var displayWords;
      var sectionHeading;
      if (wbQ) {
        displayWords = allLangWords.filter(function (w) {
          var blob = w._searchBlob || normalizeWordSearchText([w.term, w.translit, w.ascii, w.strong, w.meaning, w.category, w.theologicalCore].join(' '));
          return blob.indexOf(wbQ) !== -1;
        }).slice(0, 30);
        sectionHeading = '搜尋「' + escapeHtml(workbenchState.wordSearch.trim()) + '」找到 ' + displayWords.length + ' 筆';
      } else if (chapMatches.length) {
        displayWords = chapMatches;
        sectionHeading = '✨ ' + escapeHtml(meta.zh) + '第 ' + chap + ' 章出現的核心神學原文字詞（共 ' + chapMatches.length + ' 筆）';
      } else {
        displayWords = allLangWords.slice(0, 18);
        sectionHeading = strongIdx[idxLang]
          ? ('精選' + (isOT ? '舊約希伯來文' : '新約希臘文') + '神學核心詞條')
          : '⏳ 正在比對本章原文字詞…（先顯示精選詞條）';
      }

      html += '<div class="wb-card">' +
        '<div class="wb-card-title" style="display:flex;justify-content:space-between;align-items:center;gap:8px;">' +
          '<span>🔤 ' + (isOT ? '舊約希伯來文' : '新約希臘文') + ' 原文詞庫（' + allLangWords.length + ' 筆）</span>' +
          '<button type="button" class="kb-pill-btn" id="wbOpenFullWordStudyBtn" style="font-size:0.75rem;padding:3px 9px;">完整詞庫 ↗</button>' +
        '</div>' +
        '<input type="text" id="wbWordSearchInput" class="kb-search-input" style="margin-top:8px;width:100%;box-sizing:border-box;padding:7px 10px;font-size:0.84rem;" placeholder="🔍 速查本約原文字詞、Strong 編號或中文釋義..." value="' + escapeHtml(workbenchState.wordSearch || '') + '">' +
        '<p class="wb-text" style="margin-top:8px;margin-bottom:0;font-size:0.78rem;color:var(--fg-dim);">' + sectionHeading + '</p>' +
      '</div>';

      if (!displayWords.length) {
        html += '<div class="wb-card"><p class="wb-text">查無相符的原文字詞。</p></div>';
      } else {
        displayWords.forEach(function (w) {
          var chapCnt = chapStrongs[w.strong] || 0;
          html += '<div class="wb-card">' +
            '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:6px;">' +
              '<strong style="font-size:1.08rem;color:var(--strong);">' + escapeHtml(w.term) + ' <span style="font-weight:600;font-size:0.86rem;color:var(--fg-dim);">(' + escapeHtml(w.translit) + ')</span></strong>' +
              '<span style="display:inline-flex;align-items:center;gap:5px;flex-shrink:0;">' +
                (chapCnt ? '<span class="wb-chap-hit-pill">本章 ' + chapCnt + ' 節</span>' : '') +
                '<button type="button" class="word-strong-badge open-strong-btn" data-strong="' + escapeHtml(w.strong) + '">' + escapeHtml(w.strong) + '</button>' +
              '</span>' +
            '</div>' +
            '<div style="font-size:0.86rem;font-weight:700;color:var(--accent);margin-top:3px;">' + escapeHtml(w.meaning) + '</div>' +
            '<div style="font-size:0.8rem;line-height:1.55;color:var(--fg);margin-top:4px;">' + escapeHtml(w.theologicalCore) + '</div>' +
            '<div style="display:flex;gap:6px;margin-top:7px;flex-wrap:wrap;">' +
              '<button type="button" class="word-action-btn open-strong-btn" data-strong="' + escapeHtml(w.strong) + '" style="font-size:0.74rem;padding:3px 8px;">📖 Strong 字典</button>' +
              '<button type="button" class="word-action-btn wb-search-strong-btn" data-strong="' + escapeHtml(w.strong) + '" style="font-size:0.74rem;padding:3px 8px;">🔍 查考全書 (' + (w.verseCount || 0) + ' 節)</button>' +
            '</div>' +
          '</div>';
        });
      }
    }

    el.workbenchBody.innerHTML = html;

    var saveBtn = el.workbenchBody.querySelector('#wbSaveNoteBtn');
    if (saveBtn) {
      saveBtn.addEventListener('click', function () {
        var input = el.workbenchBody.querySelector('#wbQuickNoteInput');
        if (input && input.value.trim()) {
          var k = bNo + ':' + chap + ':1';
          notes[k] = { text: input.value.trim(), tags: ['#靈修'], updatedAt: Date.now() };
          save();
          showToast('已儲存第 ' + chap + ' 章靈修筆記！✏️');
          renderWorkbenchContent();
        }
      });
    }

    el.workbenchBody.querySelectorAll('.open-strong-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var code = btn.getAttribute('data-strong');
        if (code && typeof openStrongModal === 'function') openStrongModal(code);
        else if (code && typeof showStrong === 'function') showStrong(code);
      });
    });

    el.workbenchBody.querySelectorAll('.wb-search-strong-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var code = normalizeStrongCode(btn.getAttribute('data-strong'));
        if (!code) return;
        if (el.searchVersionSelect) el.searchVersionSelect.value = 'strong';
        showSearch(code, 'strong');
      });
    });

    var wbFullWsBtn = el.workbenchBody.querySelector('#wbOpenFullWordStudyBtn');
    if (wbFullWsBtn) {
      wbFullWsBtn.addEventListener('click', function () {
        refState.wordStudyLang = isOT ? 'Hebrew' : 'Greek';
        refState.wordStudyCategory = 'all';
        refState.wordStudySearch = '';
        showRef('word_study');
      });
    }

    var wbWsInput = el.workbenchBody.querySelector('#wbWordSearchInput');
    if (wbWsInput) {
      var wbComp = false;
      wbWsInput.addEventListener('compositionstart', function () { wbComp = true; });
      wbWsInput.addEventListener('compositionend', function () {
        wbComp = false;
        workbenchState.wordSearch = wbWsInput.value;
        renderWorkbenchContent();
        var ag = el.workbenchBody.querySelector('#wbWordSearchInput');
        if (ag) { ag.focus(); ag.setSelectionRange(ag.value.length, ag.value.length); }
      });
      wbWsInput.addEventListener('input', function () {
        if (wbComp) return;
        workbenchState.wordSearch = wbWsInput.value;
        renderWorkbenchContent();
        var ag = el.workbenchBody.querySelector('#wbWordSearchInput');
        if (ag) { ag.focus(); ag.setSelectionRange(ag.value.length, ag.value.length); }
      });
    }

    el.workbenchBody.querySelectorAll('[data-ga-opentraj]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var tid = btn.getAttribute('data-ga-opentraj');
        if (window.BibliaGeographyAtlas && tid) {
          window.BibliaGeographyAtlas.selectTrajectory(tid);
        }
        showRef('geography');
      });
    });

    el.workbenchBody.querySelectorAll('[data-ga-openscene]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var sid = btn.getAttribute('data-ga-openscene');
        if (window.BibliaGeographyAtlas && sid) {
          window.BibliaGeographyAtlas.selectScene(sid);
        }
        showRef('geography');
      });
    });

    el.workbenchBody.querySelectorAll('[data-ga-openeraecon]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var eid = btn.getAttribute('data-ga-openeraecon');
        if (window.BibliaGeographyAtlas && eid) {
          window.BibliaGeographyAtlas.selectEraEconomy(eid, 'detail');
        }
        showRef('era_economy');
      });
    });

    bindScriptureJumpLinks(el.workbenchBody);
  }

  /* ===================== 8. 橫向全螢幕與寬屏控制器 ===================== */
  function toggleFullscreenAndWidescreen() {
    var isFull = !!(document.fullscreenElement || document.webkitFullscreenElement);
    if (!isFull) {
      var elem = document.documentElement;
      if (elem.requestFullscreen) elem.requestFullscreen();
      else if (elem.webkitRequestFullscreen) elem.webkitRequestFullscreen();
      document.body.classList.add('fullscreen-active');
      document.body.classList.add('widescreen-mode');
      showToast('已開啟橫式全螢幕沉浸研經模式 ⛶（按 Esc 或 F 退出）');
    } else {
      if (document.exitFullscreen) document.exitFullscreen();
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      document.body.classList.remove('fullscreen-active');
      showToast('已退出全螢幕模式');
    }
    colLayout();
  }

  function setupFullscreenAndWidescreen() {
    if (el.fullscreenToggleBtn) {
      el.fullscreenToggleBtn.addEventListener('click', function () {
        toggleFullscreenAndWidescreen();
      });
    }
    document.addEventListener('fullscreenchange', function () {
      var isFull = !!document.fullscreenElement;
      document.body.classList.toggle('fullscreen-active', isFull);
      if (el.fullscreenToggleBtn) {
        el.fullscreenToggleBtn.classList.toggle('active', isFull);
      }
      colLayout();
    });
  }

  /* ===================== 閱讀排版與外觀設定 (Aa Modal) 控制器 ===================== */
  var appearanceOpener = null;

  function buildAppearanceControls() {
    if (el.readerAaBtn) el.readerAaBtn.addEventListener('click', openAppearanceModal);
    if (el.openAaModalBtn) el.openAaModalBtn.addEventListener('click', openAppearanceModal);
    if (el.pagerAaBtn) el.pagerAaBtn.addEventListener('click', openAppearanceModal);
    if (el.appearanceCloseBtn) el.appearanceCloseBtn.addEventListener('click', closeAppearanceModal);
    if (el.appearanceOverlay) el.appearanceOverlay.addEventListener('click', closeAppearanceModal);

    if (el.aaFontSlider) {
      el.aaFontSlider.addEventListener('input', function () {
        state.size = parseInt(el.aaFontSlider.value, 10);
        updateAaUI();
        applyAppearance();
        save();
      });
    }

    if (el.aaFontDown) el.aaFontDown.addEventListener('click', function () { bump(-1); });
    if (el.aaFontUp) el.aaFontUp.addEventListener('click', function () { bump(1); });

    if (el.appearanceModal) {
      Array.prototype.forEach.call(el.appearanceModal.querySelectorAll('.aa-preset-btn'), function (btn) {
        btn.addEventListener('click', function () {
          var sz = parseInt(btn.getAttribute('data-size'), 10);
          if (sz) {
            state.size = sz;
            updateAaUI();
            applyAppearance();
            save();
          }
        });
      });
    }

    if (el.aaLhControls) {
      Array.prototype.forEach.call(el.aaLhControls.querySelectorAll('.aa-seg-btn'), function (btn) {
        btn.addEventListener('click', function () {
          state.lh = btn.getAttribute('data-lh') || 'normal';
          updateAaUI();
          applyAppearance();
          save();
        });
      });
    }

    if (el.aaFontControls) {
      Array.prototype.forEach.call(el.aaFontControls.querySelectorAll('.aa-seg-btn'), function (btn) {
        btn.addEventListener('click', function () {
          state.font = btn.getAttribute('data-font') || 'serif';
          updateAaUI();
          applyAppearance();
          save();
        });
      });
    }

    if (el.aaThemeControls) {
      Array.prototype.forEach.call(el.aaThemeControls.querySelectorAll('.aa-theme-card'), function (card) {
        card.addEventListener('click', function () {
          state.theme = card.getAttribute('data-theme') || 'light';
          updateAaUI();
          applyAppearance();
          syncVersions();
          save();
        });
      });
    }

    if (el.aaInterlinearSwitch) {
      el.aaInterlinearSwitch.addEventListener('change', function () {
        state.inter = el.aaInterlinearSwitch.checked;
        syncVersions();
        save();
        if (!el.readerView.hidden) render();
      });
    }

    if (el.aaRedLetterSwitch) {
      el.aaRedLetterSwitch.addEventListener('change', function () {
        state.redLetter = el.aaRedLetterSwitch.checked;
        save();
        if (!el.readerView.hidden) render();
        showToast(state.redLetter ? '已開啟四福音主耶穌紅字聖言' : '已關閉主耶穌紅字顯示');
      });
    }

    if (el.aaLargeVnSwitch) {
      el.aaLargeVnSwitch.addEventListener('change', function () {
        state.largeVn = el.aaLargeVnSwitch.checked;
        applyAppearance();
        save();
      });
    }
  }

  function openAppearanceModal() {
    appearanceOpener = document.activeElement;
    updateAaUI();
    if (el.appearanceModal) {
      el.appearanceModal.hidden = false;
      document.body.classList.add('appearance-open');
    }
  }

  function closeAppearanceModal() {
    if (el.appearanceModal) {
      el.appearanceModal.hidden = true;
      document.body.classList.remove('appearance-open');
    }
    if (appearanceOpener && appearanceOpener.focus) appearanceOpener.focus();
    appearanceOpener = null;
  }

  function updateAaUI() {
    if (el.aaSizeText) el.aaSizeText.textContent = state.size;
    if (el.aaFontSlider) el.aaFontSlider.value = state.size;
    if (el.sizeVal) el.sizeVal.textContent = state.size;

    if (el.appearanceModal) {
      Array.prototype.forEach.call(el.appearanceModal.querySelectorAll('.aa-preset-btn'), function (btn) {
        var sz = parseInt(btn.getAttribute('data-size'), 10);
        btn.classList.toggle('active', sz === state.size);
      });
    }

    if (el.aaLhControls) {
      Array.prototype.forEach.call(el.aaLhControls.querySelectorAll('.aa-seg-btn'), function (btn) {
        var isAct = btn.getAttribute('data-lh') === state.lh;
        btn.classList.toggle('active', isAct);
        btn.setAttribute('aria-checked', isAct ? 'true' : 'false');
      });
    }

    if (el.aaFontControls) {
      Array.prototype.forEach.call(el.aaFontControls.querySelectorAll('.aa-seg-btn'), function (btn) {
        var isAct = btn.getAttribute('data-font') === state.font;
        btn.classList.toggle('active', isAct);
        btn.setAttribute('aria-checked', isAct ? 'true' : 'false');
      });
    }

    if (el.aaThemeControls) {
      Array.prototype.forEach.call(el.aaThemeControls.querySelectorAll('.aa-theme-card'), function (card) {
        var isAct = card.getAttribute('data-theme') === state.theme;
        card.classList.toggle('active', isAct);
        card.setAttribute('aria-checked', isAct ? 'true' : 'false');
      });
    }

    if (el.aaInterlinearSwitch) el.aaInterlinearSwitch.checked = state.inter;
    if (el.aaRedLetterSwitch) el.aaRedLetterSwitch.checked = state.redLetter !== false;
    if (el.aaLargeVnSwitch) el.aaLargeVnSwitch.checked = !!state.largeVn;

    if (el.startSizeGroup) {
      Array.prototype.forEach.call(el.startSizeGroup.querySelectorAll('.start-chip-btn'), function (btn) {
        var sz = parseInt(btn.getAttribute('data-size'), 10);
        btn.classList.toggle('active', sz === state.size);
      });
    }
  }

  function loadFontCss(id, family) {
    if (document.getElementById(id)) return;
    var link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=' + family + '&display=swap';
    document.head.appendChild(link);
  }

  function applyAppearance() {
    document.documentElement.style.setProperty('--reading-size', state.size + 'px');
    if (el.sizeVal) el.sizeVal.textContent = state.size;

    ['font-serif', 'font-shippori', 'font-sans', 'font-kaiti'].forEach(function (cls) {
      document.body.classList.remove(cls);
    });
    document.body.classList.add('font-' + (state.font || 'serif'));
    if (state.font === 'shippori') {
      // 和風明朝的字型表單 150 KB、上百個子集，只有選用時才載入
      loadFontCss('fontShippori', 'Shippori+Mincho:wght@400;700');
    }

    ['lh-compact', 'lh-normal', 'lh-relaxed', 'lh-generous'].forEach(function (cls) {
      document.body.classList.remove(cls);
    });
    document.body.classList.add('lh-' + (state.lh || 'normal'));

    document.body.classList.toggle('large-vn', !!state.largeVn);
    applyTheme(state.theme);

    colLayout();
    measureLayout();
  }

  /* ===================== 聖經譯本選擇隱藏式選單 (Version Selection Modal / Drawer) ===================== */
  var versionOpener = null;

  function buildVersionModal() {
    if (el.versionModalBtn) el.versionModalBtn.addEventListener('click', openVersionModal);
    if (el.versionCloseBtn) el.versionCloseBtn.addEventListener('click', closeVersionModal);
    if (el.versionOverlay) el.versionOverlay.addEventListener('click', closeVersionModal);
    if (el.versionConfirmBtn) el.versionConfirmBtn.addEventListener('click', closeVersionModal);

    // 逐字對照開關
    if (el.modalInterlinearChk) {
      el.modalInterlinearChk.addEventListener('change', function () {
        state.inter = el.modalInterlinearChk.checked;
        syncVersions();
        save();
        if (!el.readerView.hidden) render();
        showToast(state.inter ? '逐字對照模式：開啟 🔤' : '逐字對照模式：關閉');
      });
    }

    // 一鍵快速組合預設
    if (el.versionPresetGrid) {
      Array.prototype.forEach.call(el.versionPresetGrid.querySelectorAll('.version-preset-chip'), function (btn) {
        btn.addEventListener('click', function () {
          var preset = btn.getAttribute('data-preset');
          applyVersionPreset(preset);
        });
      });
    }

    // 渲染各語言譯本卡片
    renderVersionCards();
  }

  function renderVersionCards() {
    var groups = {
      zh: el.versionGroupZh,
      en: el.versionGroupEn,
      world: el.versionGroupWorld,
      orig: el.versionGroupOrig
    };

    // 清空現有容器
    Object.keys(groups).forEach(function (k) {
      if (groups[k]) groups[k].innerHTML = '';
    });

    VERSIONS.forEach(function (v) {
      var targetGroup = groups.world;
      if (v.key === 'zh_unv') targetGroup = groups.zh;
      else if (v.key === 'en_kjv' || v.key === 'en_web') targetGroup = groups.en;
      else if (v.orig) targetGroup = groups.orig;

      if (!targetGroup) return;

      var card = document.createElement('label');
      card.className = 'version-card' + (state.on[v.key] ? ' active' : '');
      card.setAttribute('data-v', v.key);

      var left = document.createElement('div');
      left.className = 'version-card-main';

      var header = document.createElement('div');
      header.className = 'version-card-header';

      var name = document.createElement('span');
      name.className = 'version-card-name';
      name.textContent = v.label;
      header.appendChild(name);

      if (v.strong) {
        var strongTag = document.createElement('span');
        strongTag.className = 'version-tag tag-strong';
        strongTag.textContent = 'Strong 字典';
        header.appendChild(strongTag);
      }

      if (v.orig) {
        var origTag = document.createElement('span');
        origTag.className = 'version-tag tag-orig';
        origTag.textContent = v.otonly ? '舊約原文' : '新約原文';
        header.appendChild(origTag);
      }

      left.appendChild(header);

      var full = document.createElement('div');
      full.className = 'version-card-desc';
      full.textContent = v.full;
      left.appendChild(full);

      var right = document.createElement('div');
      right.className = 'version-card-right';

      var chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.className = 'version-card-input';
      chk.setAttribute('data-v', v.key);
      chk.checked = !!state.on[v.key];
      chk.setAttribute('aria-label', v.full);

      chk.addEventListener('change', function () {
        state.on[v.key] = chk.checked;
        card.classList.toggle('active', chk.checked);
        syncVersions();
        save();
        if (!el.readerView.hidden) render();
      });

      var customChk = document.createElement('span');
      customChk.className = 'version-custom-checkbox';
      customChk.setAttribute('aria-hidden', 'true');

      right.appendChild(chk);
      right.appendChild(customChk);

      card.appendChild(left);
      card.appendChild(right);
      targetGroup.appendChild(card);
    });
  }

  function applyVersionPreset(preset) {
    if (preset === 'unv') {
      VERSIONS.forEach(function (v) { state.on[v.key] = (v.key === 'zh_unv'); });
      showToast('已切換為「和合本 (繁體中文)」單一譯本 📖');
    } else if (preset === 'zh_en') {
      VERSIONS.forEach(function (v) { state.on[v.key] = (v.key === 'zh_unv' || v.key === 'en_kjv'); });
      showToast('已切換為「中英對照 (和合本 + KJV)」 🌐');
    } else if (preset === 'zh_orig') {
      VERSIONS.forEach(function (v) { state.on[v.key] = (v.key === 'zh_unv' || v.orig); });
      showToast('已切換為「中原對照 (和合本 + 原文)」 📜');
    } else if (preset === 'zh_en_orig') {
      VERSIONS.forEach(function (v) { state.on[v.key] = (v.key === 'zh_unv' || v.key === 'en_kjv' || v.orig); });
      showToast('已切換為「中英原文三語並排」 🏛️');
    } else if (preset === 'all') {
      VERSIONS.forEach(function (v) { state.on[v.key] = true; });
      showToast('已開啟所有 11 款全譯本對照 ✨');
    }
    syncVersions();
    save();
    if (!el.readerView.hidden) render();
  }

  function openVersionModal() {
    versionOpener = document.activeElement;
    if (el.versionModal) {
      el.versionModal.hidden = false;
      document.body.classList.add('version-modal-open');
    }
    syncVersions();
  }

  function closeVersionModal() {
    if (el.versionModal) {
      el.versionModal.hidden = true;
      document.body.classList.remove('version-modal-open');
    }
    if (versionOpener && versionOpener.focus) versionOpener.focus();
    versionOpener = null;
  }

  /* ---------- 手機直式章節滑動手勢引擎 (Swipe Gesture) ---------- */
  function initSwipeGesture() {
    var readerEl = el.reader;
    if (!readerEl) return;

    var startX = 0, startY = 0, startTime = 0, isSwiping = false;

    readerEl.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) return;
      var touch = e.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      startTime = Date.now();
      isSwiping = true;
    }, { passive: true });

    readerEl.addEventListener('touchmove', function (e) {
      if (!isSwiping || e.touches.length !== 1) return;
      var touch = e.touches[0];
      var dx = touch.clientX - startX;
      var dy = touch.clientY - startY;

      if (Math.abs(dy) > Math.abs(dx) * 1.2) {
        isSwiping = false;
      }
    }, { passive: true });

    readerEl.addEventListener('touchend', function (e) {
      if (!isSwiping) return;
      isSwiping = false;
      var touch = e.changedTouches[0];
      if (!touch) return;

      var dx = touch.clientX - startX;
      var dy = touch.clientY - startY;
      var duration = Date.now() - startTime;

      if (duration >= 50 && duration <= 600 && Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.6) {
        if (navigator.vibrate) {
          try { navigator.vibrate(12); } catch (e) {}
        }
        if (dx < 0) {
          step(1);  // 向左滑 -> 下一章
        } else {
          step(-1); // 向右滑 -> 上一章
        }
      }
    }, { passive: true });
  }

  /* ---------- 閱讀介面控制列與快捷鍵 ---------- */
  /* ---------- 禪意專注閱讀模式與閱讀進度 ---------- */
  function toggleZen(force) {
    if (el.readerView && el.readerView.hidden) return;
    var next = typeof force === 'boolean' ? force : !document.body.classList.contains('zen-mode');
    document.body.classList.toggle('zen-mode', next);
    state.zen = next;

    var exitPill = document.getElementById('zenExitPill');
    if (!exitPill && next) {
      exitPill = document.createElement('button');
      exitPill.id = 'zenExitPill';
      exitPill.className = 'zen-exit-pill';
      exitPill.type = 'button';
      exitPill.innerHTML = '<span aria-hidden="true">✕</span><span>退出專注 (Z)</span>';
      exitPill.addEventListener('click', function () {
        toggleZen(false);
      });
      document.body.appendChild(exitPill);
    }

    showToast(next ? '🍵 進入禪意專注閱讀模式 (按 Z 或 Esc 退出)' : '📖 退出專注模式');
  }

  var lastScrollTop = 0;
  /* ---------- 閱讀位置記憶：停止捲動時記下畫面最上方那一節，重新整理或「繼續閱讀」時回到原處 ---------- */
  var posTimer = 0;

  function topVisibleVerse() {
    var barBottom = el.readerBar ? Math.max(0, el.readerBar.getBoundingClientRect().bottom) : 0;
    var rows = el.reader.querySelectorAll('.verse');
    for (var i = 0; i < rows.length; i++) {
      // 露出超過 24px 才算「正在讀」；需大於 restorePosition 的 12px 間距，否則每次續讀都會往前退一節
      if (rows[i].getBoundingClientRect().bottom > barBottom + 24) {
        return parseInt(rows[i].getAttribute('data-sec'), 10) || 1;
      }
    }
    return 1;
  }

  function rememberPosition() {
    clearTimeout(posTimer);
    posTimer = setTimeout(function () {
      if (!el.readerView || el.readerView.hidden || !el.reader.querySelector('.verse')) return;
      saveUserAsset('biblia_pos', { b: state.bookNo, c: state.chap, s: topVisibleVerse() });
    }, 400);
  }

  function savedVerse(no, chap) {
    var pos = loadUserAsset('biblia_pos', null);
    return pos && pos.b === no && pos.c === chap && pos.s > 1 ? pos.s : 0;
  }

  function restorePosition(no, chap) {
    var sec = savedVerse(no, chap);
    if (!sec || state.bookNo !== no || state.chap !== chap) return;
    var row = el.reader.querySelector('.verse[data-sec="' + sec + '"]');
    if (!row) return;
    var barH = el.readerBar ? el.readerBar.getBoundingClientRect().height : 0;
    window.scrollTo({ top: row.getBoundingClientRect().top + window.pageYOffset - barH - 12, behavior: 'instant' });
  }

  function openResume(no, chap) {
    showReader(no, chap, function () { restorePosition(no, chap); });
  }

  function updateReadingProgress() {
    if (el.readerView && el.readerView.hidden) return;
    var st = window.pageYOffset || document.documentElement.scrollTop || 0;
    
    // 手機版往下捲動自動隱藏導覽列
    if (window.matchMedia && window.matchMedia('(max-width: 599px)').matches) {
      if (st > lastScrollTop && st > 100) {
        document.body.classList.add('bar-hidden');
      } else if (st < lastScrollTop) {
        document.body.classList.remove('bar-hidden');
      }
    } else {
      document.body.classList.remove('bar-hidden');
    }
    lastScrollTop = st <= 0 ? 0 : st;

    var fill = document.getElementById('readingProgressFill');
    if (fill) {
      var sh = document.documentElement.scrollHeight - document.documentElement.clientHeight;
      var pct = sh > 0 ? Math.min(100, Math.max(0, (st / sh) * 100)) : 0;
      fill.style.width = pct + '%';
    }

    // 浮動回到頂部按鈕顯隱控制
    var readerScrollTop = document.getElementById('readerScrollTopBtn');
    if (readerScrollTop) {
      readerScrollTop.hidden = st < 280;
    }
  }

  function quickBookmarkCurrentChapter() {
    if (el.readerView.hidden) return;
    var bMeta = state.byNo[state.bookNo];
    var bName = bMeta ? bMeta.zh : '經文';
    var key = state.bookNo + '_' + state.chap + '_1';
    if (bookmarks[key]) {
      delete bookmarks[key];
      saveUserAsset('biblia_bookmarks', bookmarks);
      showToast('已取消 ' + bName + ' 第 ' + state.chap + ' 章書籤 🔖');
    } else {
      bookmarks[key] = {
        bookNo: state.bookNo,
        chap: state.chap,
        sec: 1,
        bookName: bName,
        time: Date.now(),
        note: ''
      };
      saveUserAsset('biblia_bookmarks', bookmarks);
      showToast('已加入 ' + bName + ' 第 ' + state.chap + ' 章書籤 🔖');
    }
  }

  function buildReaderControls() {
    var ot = document.createElement('optgroup'); ot.label = '舊約';
    var nt = document.createElement('optgroup'); nt.label = '新約';
    state.index.forEach(function (b) {
      var o = document.createElement('option');
      o.value = b.no;
      o.textContent = b.zh;   // 已依舊約／新約分組，編號只會在手機上擠掉書名
      (b.no >= FIRST_NT ? nt : ot).appendChild(o);
    });
    el.bookSelect.appendChild(ot);
    el.bookSelect.appendChild(nt);

    VERSIONS.forEach(function (v) {
      var lab = document.createElement('label');
      lab.setAttribute('data-v', v.key);
      lab.title = v.full;
      var box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = !!state.on[v.key];
      box.setAttribute('aria-label', v.full);
      box.addEventListener('change', function () {
        state.on[v.key] = box.checked;
        syncVersions();
        save();
        render();
      });
      lab.appendChild(box);
      lab.appendChild(document.createTextNode(v.label));
      lab.classList.toggle('on', box.checked);
      if (v.orig && el.origVersionBox) {
        el.origVersionBox.appendChild(lab);
      } else {
        el.versionBox.appendChild(lab);
      }
    });

    el.interlinearChk.checked = state.inter;
    el.interlinearChk.addEventListener('change', function () {
      state.inter = el.interlinearChk.checked;
      syncVersions();
      save();
      render();
    });

    el.bookSelect.addEventListener('change', function () {
      go(parseInt(el.bookSelect.value, 10), 1);
    });
    el.chapSelect.addEventListener('change', function () {
      go(state.bookNo, parseInt(el.chapSelect.value, 10));
    });

    document.getElementById('homeBtn').addEventListener('click', showStart);
    document.getElementById('prevBtn').addEventListener('click', function () { step(-1); });
    document.getElementById('nextBtn').addEventListener('click', function () { step(1); });
    document.getElementById('fontUp').addEventListener('click', function () { bump(1); });
    document.getElementById('fontDown').addEventListener('click', function () { bump(-1); });

    if (el.zenBtn) el.zenBtn.addEventListener('click', function () { toggleZen(); });
    if (el.pagerZenBtn) el.pagerZenBtn.addEventListener('click', function () { toggleZen(); });

    document.getElementById('themeBtn').addEventListener('click', function () {
      var tInfo = THEMES[state.theme] || THEMES.light;
      applyTheme(tInfo.next);
      syncVersions();
      save();
      showToast('已切換主題：' + (THEMES[state.theme] ? THEMES[state.theme].name : state.theme));
    });
    document.getElementById('strongClose').addEventListener('click', clearStrong);
    if (el.strongOverlay) el.strongOverlay.addEventListener('click', clearStrong);
    if (el.strongSearchBtn) el.strongSearchBtn.addEventListener('click', searchCurrentStrong);
    if (el.strongEngBtn) el.strongEngBtn.addEventListener('click', toggleDictLang);

    if (el.strongCopyBtn) {
      el.strongCopyBtn.addEventListener('click', function () {
        if (!state.strong) return;
        var entry = dictEntry(state.strong);
        var copyText = state.strong + (entry && entry.o ? ' (' + entry.o + ')' : '') + '\n' +
          (entry && entry.z ? entry.z : (entry && entry.e ? entry.e : ''));
        navigator.clipboard.writeText(copyText).then(function () {
          showToast('已複製 Strong 釋義 📋');
        });
      });
    }

    if (el.toolsBtn) {
      el.toolsBtn.setAttribute('aria-expanded',
        document.body.classList.contains('tools-open') ? 'true' : 'false');
      el.toolsBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        setToolsOpen(!document.body.classList.contains('tools-open'));
        save();
      });

      document.addEventListener('click', function (e) {
        if (!document.body.classList.contains('tools-open')) return;
        if (window.matchMedia && window.matchMedia('(min-width: 900px)').matches) return;
        if (el.barTools && el.barTools.contains(e.target)) return;
        if (el.toolsBtn.contains(e.target)) return;
        setToolsOpen(false);
        save();
      });
    }

    if (el.versionModalBtn) el.versionModalBtn.addEventListener('click', openVersionModal);

    if (el.pagerPrev) el.pagerPrev.addEventListener('click', function () { step(-1); });
    if (el.pagerNext) el.pagerNext.addEventListener('click', function () { step(1); });

    var sidePrev = document.getElementById('sidePrevBtn');
    if (sidePrev) sidePrev.addEventListener('click', function () { step(-1); });
    var sideNext = document.getElementById('sideNextBtn');
    if (sideNext) sideNext.addEventListener('click', function () { step(1); });

    var readerScrollTop = document.getElementById('readerScrollTopBtn');
    if (readerScrollTop) {
      readerScrollTop.addEventListener('click', function () {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }

    var progressTicking = false;
    window.addEventListener('scroll', function () {
      if (progressTicking) return;
      progressTicking = true;
      requestAnimationFrame(function () {
        progressTicking = false;
        updateReadingProgress();
      });
      if (el.readerView && !el.readerView.hidden) rememberPosition();
    }, { passive: true });

    // 全域快捷鍵
    document.addEventListener('keydown', function (e) {
      if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) {
        if (e.key === 'Escape') {
          if (el.quickNavModal && !el.quickNavModal.hidden) closeQuickNav();
          if (el.appearanceModal && !el.appearanceModal.hidden) closeAppearanceModal();
          if (el.versionModal && !el.versionModal.hidden) closeVersionModal();
          if (el.compareVerseModal && !el.compareVerseModal.hidden) closeCompareVerseModal();
          if (el.studyCenterModal && !el.studyCenterModal.hidden) closeStudyCenter();
          if (el.shortcutsModal && !el.shortcutsModal.hidden) closeShortcutsGuide();
        }
        return;
      }

      if (e.key === 'Escape') {
        if (document.body.classList.contains('zen-mode')) { toggleZen(false); return; }
        if (el.quickNavModal && !el.quickNavModal.hidden) { closeQuickNav(); return; }
        if (el.appearanceModal && !el.appearanceModal.hidden) { closeAppearanceModal(); return; }
        if (el.versionModal && !el.versionModal.hidden) { closeVersionModal(); return; }
        if (el.compareVerseModal && !el.compareVerseModal.hidden) { closeCompareVerseModal(); return; }
        if (el.studyCenterModal && !el.studyCenterModal.hidden) { closeStudyCenter(); return; }
        if (el.shortcutsModal && !el.shortcutsModal.hidden) { closeShortcutsGuide(); return; }
        if (el.verseActionMenu && !el.verseActionMenu.hidden) { closeVerseActionMenu(); return; }
        clearStrong();
        return;
      }

      if ((e.key === 'w' || e.key === 'W') && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        toggleWorkbench();
        return;
      }

      if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        toggleFullscreenAndWidescreen();
        return;
      }

      if ((e.key === 'v' || e.key === 'V') && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        if (el.versionModal && !el.versionModal.hidden) {
          closeVersionModal();
        } else {
          openVersionModal();
        }
        return;
      }

      if ((e.key === 'z' || e.key === 'Z') && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        toggleZen();
        return;
      }

      if (e.key === '/' && (el.searchView ? el.searchView.hidden : true)) {
        e.preventDefault();
        showSearch('');
        return;
      }

      if ((e.key === 'g' || e.key === 'G') && el.quickNavModal && el.quickNavModal.hidden) {
        e.preventDefault();
        openQuickNav();
        return;
      }

      if ((e.key === 'b' || e.key === 'B') && el.studyCenterModal && el.studyCenterModal.hidden) {
        e.preventDefault();
        openStudyCenter();
        return;
      }

      if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        quickBookmarkCurrentChapter();
        return;
      }

      if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
        e.preventDefault();
        openShortcutsGuide();
        return;
      }

      if ((e.key === 't' || e.key === 'T') && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        var tInfo = THEMES[state.theme] || THEMES.light;
        applyTheme(tInfo.next);
        syncVersions();
        save();
        showToast('已切換主題：' + (THEMES[state.theme] ? THEMES[state.theme].name : state.theme));
        return;
      }

      if ((e.key === 'i' || e.key === 'I') && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        state.inter = !state.inter;
        syncVersions();
        save();
        if (!el.readerView.hidden) render();
        showToast(state.inter ? '逐字對照：開啟' : '逐字對照：關閉');
        return;
      }

      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        bump(1);
        return;
      }

      if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        bump(-1);
        return;
      }

      if (e.code === 'Space' && audioState.isPlaying) {
        e.preventDefault();
        toggleAudioPlayPause();
        return;
      }

      if (el.readerView.hidden || (el.searchView && !el.searchView.hidden)) return;
      if (e.key === 'ArrowLeft' || e.key === 'p' || e.key === 'P' || e.key === '[' || e.key === 'PageUp') {
        e.preventDefault();
        step(-1);
      } else if (e.key === 'ArrowRight' || e.key === 'n' || e.key === 'N' || e.key === ']' || e.key === 'PageDown') {
        e.preventDefault();
        step(1);
      } else if (e.key === 'Home' || ((e.key === 'h' || e.key === 'H') && !e.ctrlKey && !e.metaKey)) {
        e.preventDefault();
        showStart();
      } else if (e.key === 'j' || e.key === 'J') {
        window.scrollBy({ top: 150, behavior: 'smooth' });
      } else if (e.key === 'k' || e.key === 'K') {
        window.scrollBy({ top: -150, behavior: 'smooth' });
      }
    });
  }

  function bump(dir) {
    state.size = Math.max(12, Math.min(40, state.size + dir));
    updateAaUI();
    applyAppearance();
    save();
    showToast('字級大小：' + state.size + 'px');
  }

  /* ---------- 導覽 ---------- */
  function step(dir) {
    var meta = state.byNo[state.bookNo];
    if (!meta) return;
    var c = state.chap + dir;
    if (c >= 1 && c <= meta.nch) { go(state.bookNo, c); return; }

    var nextMeta = state.byNo[state.bookNo + dir];   // 跨卷
    if (!nextMeta) return;
    go(nextMeta.no, dir > 0 ? 1 : nextMeta.nch);
  }

  function schedulePreloadAdjacent(no, chap) {
    var meta = state.byNo[no];
    if (!meta) return;

    function doPreload() {
      if (chap >= meta.nch - 1 && state.byNo[no + 1]) {
        loadBook(no + 1, function () {}, readerLayers(no + 1), false);
      }
      if (chap <= 2 && state.byNo[no - 1]) {
        loadBook(no - 1, function () {}, readerLayers(no - 1), false);
      }
      warmOfflineText();
      warmSearchData();
    }

    if (window.requestIdleCallback) {
      window.requestIdleCallback(doPreload, { timeout: 2500 });
    } else {
      setTimeout(doPreload, 800);
    }
  }

  function readerSkeleton(no, chap) {
    var meta = state.byNo[no] || {};
    var lines = '';
    for (var i = 0; i < 7; i++) {
      lines += '<div class="sk-line" style="width:' + (92 - (i % 3) * 14) + '%"></div>';
    }
    return '<div class="chapter-head"><div class="bk">' + escapeHtml(meta.zh || '') + ' 第 ' + chap + ' 章</div>' +
      '<div class="ch">' + escapeHtml(meta.en || '') + ' ' + chap + '</div></div>' +
      '<div class="reader-skeleton" role="status" aria-label="經文載入中">' + lines + '</div>';
  }

  function readerLoadError(no, chap) {
    var meta = state.byNo[no] || {};
    el.reader.innerHTML = '<div class="placeholder reader-load-error">' +
      '<p>「' + escapeHtml(meta.zh || '') + '」經文載入失敗，請檢查網路連線。</p>' +
      '<button type="button" class="reader-retry-btn">重新載入</button></div>';
    var btn = el.reader.querySelector('.reader-retry-btn');
    if (btn) btn.addEventListener('click', function () { go(no, chap, { replace: true }); });
  }

  function go(no, chap, cb, options) {
    if (typeof cb === 'object' && !options) {
      options = cb;
      cb = null;
    }
    options = options || {};
    no = parseInt(no, 10) || state.bookNo || 1;
    chap = parseInt(chap, 10) || state.chap || 1;
    var meta = state.byNo[no];
    if (meta && meta.nch && (chap < 1 || chap > meta.nch)) {
      chap = Math.max(1, Math.min(chap, meta.nch));
    }
    state.bookNo = no;
    state.chap = chap;
    clearStrong();
    if (el.bookSelect) el.bookSelect.value = no;
    fillChapSelect(el.chapSelect, state.byNo[no].nch, false);
    if (el.chapSelect) el.chapSelect.value = chap;
    updatePager();
    save();
    addReadHistory(no, chap);

    if (el.quickNavBtnText) {
      var bMeta = state.byNo[no];
      el.quickNavBtnText.textContent = (bMeta ? bMeta.zh : '') + ' 第 ' + chap + ' 章';
    }
    updateHash(options);

    // 更新音訊標籤與同步播放
    if (audioState && audioState.isPlaying) {
      if (audioState.bookNo !== no || audioState.chap !== chap) {
        startAudio(no, chap, 1);
      }
    } else if (typeof updateAudioLabels === 'function') {
      audioState.bookNo = no;
      audioState.chap = chap;
      updateAudioLabels();
    }

    var ids = readerLayers(no);
    if (hasLayers(no, ids) && state.cache[no]) {
      render();
      schedulePreloadAdjacent(no, chap);
      if (cb) cb();
      return;
    }
    forgetFailedLayers(no);
    el.reader.innerHTML = readerSkeleton(no, chap);
    loadBook(no, function (data) {
      if (state.bookNo !== no || state.chap !== chap) return;   // 使用者已經換到別章
      if (!data) { readerLoadError(no, chap); return; }
      if (ids.some(function (id) { return layerFailed(no, id); })) {
        showToast('部分譯本載入失敗，請檢查網路連線', 3000);
      }
      render();
      schedulePreloadAdjacent(no, chap);
      if (cb) cb();
    }, ids);
  }

  function updatePager() {
    if (!el.pagerLoc) return;
    var meta = state.byNo[state.bookNo];
    if (!meta) return;
    el.pagerLoc.textContent = meta.zh + ' ' + state.chap + '/' + meta.nch;
    el.pagerLoc.title = meta.zh + ' 第 ' + state.chap + ' 章（共 ' + meta.nch + ' 章）';
    // 窄螢幕放不下長書名（如「帖撒羅尼迦前書」）時改用簡稱「帖前」，不出現刪節號
    if (el.pagerLoc.clientWidth && el.pagerLoc.scrollWidth > el.pagerLoc.clientWidth + 1 && meta.ab) {
      el.pagerLoc.textContent = meta.ab + ' ' + state.chap + '/' + meta.nch;
    }

    var atStart = state.chap <= 1 && !state.byNo[state.bookNo - 1];
    var atEnd = state.chap >= meta.nch && !state.byNo[state.bookNo + 1];
    if (el.pagerPrev) el.pagerPrev.disabled = atStart;
    if (el.pagerNext) el.pagerNext.disabled = atEnd;
    var prevBtn = document.getElementById('prevBtn');
    var nextBtn = document.getElementById('nextBtn');
    if (prevBtn) prevBtn.disabled = atStart;
    if (nextBtn) nextBtn.disabled = atEnd;

    // 桌機浮動側邊按鈕更新
    var sidePrev = document.getElementById('sidePrevBtn');
    var sideNext = document.getElementById('sideNextBtn');
    var sidePrevLabel = document.getElementById('sidePrevLabel');
    var sideNextLabel = document.getElementById('sideNextLabel');

    if (sidePrev) {
      sidePrev.disabled = atStart;
      if (sidePrevLabel) {
        if (state.chap > 1) {
          sidePrevLabel.textContent = meta.zh + ' ' + (state.chap - 1) + ' 章';
        } else if (state.byNo[state.bookNo - 1]) {
          var prevMeta = state.byNo[state.bookNo - 1];
          sidePrevLabel.textContent = prevMeta.zh + ' ' + prevMeta.nch + ' 章';
        } else {
          sidePrevLabel.textContent = '已至卷首';
        }
      }
    }
    if (sideNext) {
      sideNext.disabled = atEnd;
      if (sideNextLabel) {
        if (state.chap < meta.nch) {
          sideNextLabel.textContent = meta.zh + ' ' + (state.chap + 1) + ' 章';
        } else if (state.byNo[state.bookNo + 1]) {
          var nextMeta = state.byNo[state.bookNo + 1];
          sideNextLabel.textContent = nextMeta.zh + ' 1 章';
        } else {
          sideNextLabel.textContent = '已至卷末';
        }
      }
    }
  }

  /* ---------- 繪製 ---------- */
  function activeVersions() {
    var meta = state.byNo[state.bookNo];
    var isNT = meta ? meta.no >= FIRST_NT : false;
    return VERSIONS.filter(function (v) {
      if (!state.on[v.key]) return false;
      if (v.otonly && isNT) return false;
      if (v.ntonly && !isNT) return false;
      return true;
    });
  }

  function render() {
    var no = state.bookNo;
    var need = readerLayers(no);
    if (!hasLayers(no, need)) {
      // 剛勾選新譯本或開啟逐字對照：先保留目前畫面，該層到了再重繪
      var chap = state.chap;
      if (!state.cache[no]) el.reader.innerHTML = readerSkeleton(no, chap);
      loadBook(no, function (data) {
        if (state.bookNo !== no || state.chap !== chap) return;
        if (!data) { readerLoadError(no, chap); return; }
        if (need.some(function (id) { return layerFailed(no, id); })) {
          showToast('部分譯本載入失敗，請檢查網路連線', 3000);
        }
        render();
      }, need);
      return;
    }
    var data = state.cache[no];
    if (!data) return;

    // 閱讀四福音且開啟紅字顯示時，按需載入 23 KB 紅字索引並自動平滑套用
    if (no >= 40 && no <= 43 && state.redLetter !== false && !window.BIBLIA_JESUS_RED_LETTER && !scriptSettled(RED_LETTER_SCRIPT)) {
      var rlNo = no, rlChap = state.chap;
      ensureRedLetterData(function () {
        if (state.bookNo === rlNo && state.chap === rlChap && el.readerView && !el.readerView.hidden) render();
      });
    }

    var targetChap = parseInt(state.chap, 10);
    var chapter = null;
    for (var i = 0; i < data.ch.length; i++) {
      if (parseInt(data.ch[i].c, 10) === targetChap) { chapter = data.ch[i]; break; }
    }

    var cols = activeVersions();
    el.reader.innerHTML = '';
    colLayout();

    var head = document.createElement('div');
    head.className = 'chapter-head';
    var isNT = data.t === 'NT';
    var tSurvey = isNT ? '#ref/nt_survey' : '#ref/ot_survey';
    var tLabel = isNT ? '✝️ 新約聖經' : '📜 舊約聖經';
    var studyUrl = '#ref/book_study/' + state.bookNo;

    head.innerHTML =
      '<nav class="reader-breadcrumb" aria-label="經文路徑導覽">' +
        '<a href="' + tSurvey + '" class="breadcrumb-item breadcrumb-testament" title="前往' + (isNT ? '新約' : '舊約') + '聖經總覽">' + tLabel + '</a>' +
        '<span class="breadcrumb-sep">›</span>' +
        '<a href="' + studyUrl + '" class="breadcrumb-item breadcrumb-book" title="查看 ' + data.zh + ' 深度學術導讀">' + data.zh + ' (' + data.en + ')</a>' +
        '<span class="breadcrumb-sep">›</span>' +
        '<span class="breadcrumb-item breadcrumb-current">第 ' + state.chap + ' 章</span>' +
        '<button type="button" class="breadcrumb-study-badge breadcrumb-outline-btn" title="查看 ' + data.zh + ' 整卷大綱圖表">📊 大綱圖表</button>' +
        '<a href="' + studyUrl + '" class="breadcrumb-study-badge" title="進入 ' + data.zh + ' 深度學術研經專頁">👑 深度研經</a>' +
        (state.bookNo >= 40 && state.bookNo <= 43
          ? '<a href="#ref/jesus_footsteps" class="breadcrumb-study-badge breadcrumb-jesus-badge" title="開啟四福音編年《耶穌腳蹤》與紅字聖言專欄">👣 耶穌腳蹤</a>'
          : '') +
      '</nav>' +
      '<div class="bk">' + data.zh + ' 第 ' + state.chap + ' 章</div>' +
      '<div class="ch">' + data.en + ' ' + state.chap + '</div>';
    el.reader.appendChild(head);

    if (window.BibliaLearn && typeof window.BibliaLearn.mountChapterTop === 'function') {
      window.BibliaLearn.mountChapterTop(el.reader, data, state.chap, chapter);
    }

    var bOutlineBtn = head.querySelector('.breadcrumb-outline-btn');
    if (bOutlineBtn) {
      bOutlineBtn.addEventListener('click', function (e) {
        e.preventDefault();
        showRefForBook(state.bookNo);
      });
    }

    if (!cols.length) { el.reader.appendChild(msg('請至少勾選一個版本。')); return; }
    if (!chapter || !chapter.v.length) { el.reader.appendChild(msg('本章尚無資料。')); return; }

    var ch = document.createElement('div');
    ch.className = 'colhead' + (cols.length === 1 ? ' single' : '');
    cols.forEach(function (v) {
      var d = document.createElement('div');
      d.textContent = v.label;
      ch.appendChild(d);
    });
    el.reader.appendChild(ch);

    var frag = document.createDocumentFragment();
    chapter.v.forEach(function (verse) {
      var row = document.createElement('div');
      var hlColor = highlights[state.bookNo + ':' + state.chap + ':' + verse.s];
      row.className = 'verse' + (verse.p ? ' para' : '') + (hlColor ? (' hl-' + hlColor) : '');
      row.setAttribute('data-sec', verse.s);
      cols.forEach(function (v) { row.appendChild(cell(verse, v)); });
      frag.appendChild(row);
    });
    el.reader.appendChild(frag);

    if (window.BibliaLearn && typeof window.BibliaLearn.mountChapterBottom === 'function') {
      window.BibliaLearn.mountChapterBottom(el.reader, data, state.chap, chapter);
    }

    if (state.strong) paintStrong();
    if (workbenchState.isOpen) renderWorkbenchContent();
  }

  function msg(text) {
    var p = document.createElement('p');
    p.className = 'placeholder';
    p.textContent = text;
    return p;
  }

  function cell(verse, v) {
    var d = document.createElement('div');
    d.className = 'cell' + (v.rtl ? ' rtl' : '') + (v.greek ? ' greek' : '');
    d.setAttribute('data-label', v.label);
    // dir/lang 讓瀏覽器自己跑 bidi（標點、數字、複製出去的字串才會對）。
    if (v.lang) d.setAttribute('lang', v.lang);
    if (v.rtl) d.setAttribute('dir', 'rtl');

    var text = verse.t ? verse.t[v.key] : null;
    var units = verse.w ? verse.w[v.key] : null;

    if (text === undefined || text === null) {
      d.className += ' empty';
      return d;
    }

    var num = document.createElement('span');
    num.className = 'vn';
    num.title = '點擊操作本節（複製 / 螢光 / 書籤 / 對照 / 朗讀）';

    var key = state.bookNo + ':' + state.chap + ':' + verse.s;
    if (bookmarks[key]) {
      var bmIcon = document.createElement('span');
      bmIcon.className = 'verse-bookmark-badge';
      bmIcon.textContent = '★';
      num.appendChild(bmIcon);
    }
    num.appendChild(document.createTextNode(verse.s));

    num.addEventListener('click', function (e) {
      e.stopPropagation();
      openVerseActionMenu(state.bookNo, state.chap, verse.s, num);
    });
    d.appendChild(num);

    var rlSpans = (v.key === 'zh_unv' && state.redLetter !== false && state.bookNo >= 40 && state.bookNo <= 43 &&
      window.BIBLIA_JESUS_RED_LETTER && window.BIBLIA_JESUS_RED_LETTER.spans &&
      window.BIBLIA_JESUS_RED_LETTER.spans[String(state.bookNo)])
      ? window.BIBLIA_JESUS_RED_LETTER.spans[String(state.bookNo)][state.chap + ':' + verse.s]
      : null;

    if (!text) {
      var blank = document.createElement('span');
      blank.className = 'blank';
      blank.textContent = '（此版本本節無內文）';
      blank.title = '這是該譯本的版本化差異，不是資料缺漏。'
                  + '經文可能併入鄰近章節，或為現代校勘本所略去。';
      d.appendChild(blank);
    } else if (state.inter && units && units.length) {
      var wrap = document.createElement('span');
      wrap.className = 'interlinear';
      var rlCursor = 0;
      units.forEach(function (u) {
        var node = unitNode(u);
        if (rlSpans) {
          var isRedUnit = false;
          if (rlSpans === 1) {
            isRedUnit = true;
          } else if (Array.isArray(rlSpans) && u.w) {
            var token = u.w.trim();
            var idx = token ? text.indexOf(token, rlCursor) : -1;
            if (idx !== -1) {
              var mid = idx + Math.floor(token.length / 2);
              for (var ri = 0; ri < rlSpans.length; ri++) {
                if (mid >= rlSpans[ri][0] && mid < rlSpans[ri][1]) { isRedUnit = true; break; }
              }
              rlCursor = idx + token.length;
            }
          }
          if (isRedUnit) {
            var uw = node.querySelector('.u-w');
            if (uw) uw.classList.add('jesus-red-letter');
          }
        }
        wrap.appendChild(node);
      });
      d.appendChild(wrap);
    } else if (rlSpans === 1) {
      var rlFull = document.createElement('span');
      rlFull.className = 'jesus-red-letter';
      rlFull.textContent = text;
      d.appendChild(rlFull);
    } else if (Array.isArray(rlSpans)) {
      var cur = 0;
      rlSpans.forEach(function (sp) {
        if (sp[0] > cur) d.appendChild(document.createTextNode(text.slice(cur, sp[0])));
        var rlPart = document.createElement('span');
        rlPart.className = 'jesus-red-letter';
        rlPart.textContent = text.slice(sp[0], sp[1]);
        d.appendChild(rlPart);
        cur = sp[1];
      });
      if (cur < text.length) d.appendChild(document.createTextNode(text.slice(cur)));
    } else {
      d.appendChild(document.createTextNode(text));
    }

    if (verse.n && verse.n[v.key]) {
      verse.n[v.key].forEach(function (n) {
        var s = document.createElement('span');
        s.className = 'note';
        s.textContent = '註：' + n;
        d.appendChild(s);
      });
    }
    return d;
  }

  function unitNode(u) {
    var span = document.createElement('span');
    span.className = 'unit' + (u.i ? ' italic' : '');

    var w = document.createElement('span');
    w.className = 'u-w';
    w.textContent = u.w;
    span.appendChild(w);

    if (u.s && u.s.length) {
      span.className += ' has-strong';
      span.setAttribute('data-s', u.s.join(' '));

      var s = document.createElement('span');
      s.className = 'u-s';
      s.textContent = u.s.join('/');
      span.appendChild(s);

      if (u.m && u.m.length) {
        var m = document.createElement('span');
        m.className = 'u-m';
        m.textContent = u.m.join('/');
        span.appendChild(m);
      }
      span.addEventListener('click', function (e) {
        e.stopPropagation();
        showStrong(u.s[0], u);
      });
    }
    return span;
  }

  /* ---------- Strong 高亮與釋義 ---------- */
  function renderStrongLexiconBox(code) {
    if (!el.strongLexiconBox) return;
    if (state.strong !== code) return;
    var w = findWordStudyByStrong(code);
    if (!w) {
      el.strongLexiconBox.hidden = true;
      el.strongLexiconBox.innerHTML = '';
      return;
    }
    el.strongLexiconBox.innerHTML =
      '<div class="slb-head">' +
        '<span class="slb-badge">🔤 原文神學詞庫精要</span>' +
        '<span class="slb-cat">' + escapeHtml(w.category || '') + '</span>' +
      '</div>' +
      '<div class="slb-meaning">' + escapeHtml(w.translit) + ' — ' + escapeHtml(w.meaning) + '</div>' +
      '<div class="slb-core">' + escapeHtml(w.theologicalCore) + '</div>' +
      '<div class="slb-foot">' +
        '<span class="slb-occ">📊 全書出現 ' + (w.verseCount || 0) + ' 節</span>' +
        '<button type="button" class="slb-open-btn" id="slbJumpWordStudyBtn">前往詞庫詳細查考 ↗</button>' +
      '</div>';
    el.strongLexiconBox.hidden = false;
    var jumpBtn = el.strongLexiconBox.querySelector('#slbJumpWordStudyBtn');
    if (jumpBtn) {
      jumpBtn.addEventListener('click', function () {
        openWordStudyByStrong(code);
      });
    }
  }

  function showStrong(rawCode, unit) {
    var code = normalizeStrongCode(rawCode);
    if (!code) return;
    state.strong = code;
    el.strongNum.textContent = code;
    el.strongMeta.textContent = (code.charAt(0) === 'H' ? '希伯來文' : '希臘文') +
      ' Strong' + (unit && unit.m && unit.m.length ? '　文法碼 ' + unit.m.join('/') : '');

    // 文法詞形解碼 (Morphology Decoder)
    if (el.strongMorphBox) {
      var morphDict = window.BIBLIA_MORPH_CODES || {};
      if (unit && unit.m && unit.m.length) {
        var explanations = [];
        unit.m.forEach(function (mCode) {
          var entry = morphDict[mCode];
          if (entry) {
            explanations.push('🏷️ ' + mCode + '：' + entry.zh + (entry.en ? ' (' + entry.en + ')' : ''));
          } else {
            explanations.push('🏷️ ' + mCode + ' (文法解析代碼)');
          }
        });
        el.strongMorphBox.innerHTML = explanations.join('<br>');
        el.strongMorphBox.hidden = false;
      } else {
        el.strongMorphBox.hidden = true;
      }
    }

    // 同步顯示原文詞庫神學精要（若詞庫尚未載入則背景載入後補上）
    if (el.strongLexiconBox) {
      if (wordStudyDataReady()) {
        renderStrongLexiconBox(code);
      } else {
        el.strongLexiconBox.hidden = true;
        ensureWordStudyData(function () {
          renderStrongLexiconBox(code);
          paintStrong();
        });
      }
    }

    el.strongOrig.textContent = '';
    el.strongDict.textContent = '載入釋義中…';
    el.strongDict.className = 'strong-dict loading';
    el.strongEngBtn.hidden = true;
    el.strongPanel.hidden = false;
    if (el.strongOverlay) el.strongOverlay.hidden = false;
    document.body.classList.add('strong-open');
    paintStrong();

    ensureStrongDict(code, function () { renderDict(code); });
  }

  function renderDict(code) {
    if (state.strong !== code) return;

    var lang = code.charAt(0) === 'H' ? 'H' : 'G';
    if (strongDictState[lang] !== 'ready') {
      el.strongDict.className = 'strong-dict muted';
      el.strongDict.textContent =
        '尚無字典資料。請執行 scripts/fetch_strong_dict.py 與 build_strong_dict.py。';
      return;
    }
    var entry = dictEntry(code);
    if (!entry) {
      el.strongDict.className = 'strong-dict muted';
      el.strongDict.textContent =
        '此號碼尚無釋義資料。若字典尚未下載完整，請執行 '
        + 'scripts/fetch_strong_dict.py 後再跑 build_strong_dict.py。';
      return;
    }

    el.strongOrig.textContent = entry.o || '';
    el.strongDict.className = 'strong-dict';
    el.strongDict.textContent = entry.z || entry.e || '';

    if (entry.e && entry.z) {
      el.strongEngBtn.hidden = false;
      el.strongEngBtn.textContent = '顯示英文釋義';
      el.strongEngBtn.setAttribute('data-mode', 'zh');
    } else {
      el.strongEngBtn.hidden = true;
    }
  }

  function toggleDictLang() {
    var entry = state.strong ? dictEntry(state.strong) : null;
    if (!entry) return;
    var mode = el.strongEngBtn.getAttribute('data-mode') === 'zh' ? 'en' : 'zh';
    el.strongEngBtn.setAttribute('data-mode', mode);
    el.strongDict.textContent = mode === 'en' ? entry.e : entry.z;
    el.strongEngBtn.textContent = mode === 'en' ? '顯示中文釋義' : '顯示英文釋義';
  }

  function searchCurrentStrong() {
    if (!state.strong) return;
    var code = state.strong;
    clearStrong();
    if (el.searchVersionSelect) el.searchVersionSelect.value = 'strong';
    showSearch(code, 'strong');
  }

  function clearStrong() {
    state.strong = null;
    el.strongPanel.hidden = true;
    if (el.strongOverlay) el.strongOverlay.hidden = true;
    document.body.classList.remove('strong-open');
    Array.prototype.forEach.call(el.reader.querySelectorAll('.unit.hit'),
      function (n) { n.classList.remove('hit'); });
  }

  function paintStrong() {
    var hitsByVersion = {};
    var cols = activeVersions();

    Array.prototype.forEach.call(el.reader.querySelectorAll('.unit'),
      function (n) { n.classList.remove('hit'); });

    Array.prototype.forEach.call(el.reader.querySelectorAll('.verse'), function (row) {
      Array.prototype.forEach.call(row.children, function (cellNode, idx) {
        var v = cols[idx];
        if (!v) return;
        Array.prototype.forEach.call(cellNode.querySelectorAll('.unit'), function (n) {
          if ((n.getAttribute('data-s') || '').split(' ').indexOf(state.strong) !== -1) {
            n.classList.add('hit');
            hitsByVersion[v.label] = (hitsByVersion[v.label] || 0) + 1;
          }
        });
      });
    });

    var parts = Object.keys(hitsByVersion).map(function (k) {
      return k + ' <b>' + hitsByVersion[k] + '</b> 處';
    });
    var readerHidden = !!(el.readerView && el.readerView.hidden);
    var lexW = state.strong ? findWordStudyByStrong(state.strong) : null;
    if (!readerHidden && parts.length) {
      el.strongHits.innerHTML = '本章出現：' + parts.join('、') +
        (lexW && lexW.verseCount ? '（全書共 <b>' + lexW.verseCount + '</b> 節）' : '');
    } else if (readerHidden) {
      if (lexW && lexW.verseCount) {
        el.strongHits.innerHTML = '全書收錄：共 <b>' + lexW.verseCount + '</b> 節（點擊下方「搜尋全書此號碼」逐節查考）';
      } else {
        el.strongHits.innerHTML = '點擊下方「搜尋全書此號碼」可逐節查考全本聖經出現經文。';
      }
    } else {
      el.strongHits.innerHTML = state.inter ? '本章其他版本未標此號。' : '切到「逐字對照」才會顯示高亮。';
    }
  }

  /* ===================== 全域經文與 Strong 原文搜尋中心 ===================== */
  function showSearch(initialQuery, targetVersion, targetScope, options) {
    if (typeof targetVersion === 'object' && !options) {
      options = targetVersion;
      targetVersion = null;
    }
    options = options || {};
    el.startView.hidden = true;
    el.readerView.hidden = true;
    if (el.planView) el.planView.hidden = true;
    if (el.refView) el.refView.hidden = true;
    if (el.searchView) el.searchView.hidden = false;

    if (targetVersion && el.searchVersionSelect) el.searchVersionSelect.value = targetVersion;
    if (targetScope && el.searchScopeSelect) el.searchScopeSelect.value = targetScope;

    warmSearchData();
    renderSearchHistory();

    if (initialQuery !== undefined && initialQuery !== null && initialQuery !== '') {
      if (el.searchInput) {
        el.searchInput.value = initialQuery;
        if (el.searchClearBtn) el.searchClearBtn.hidden = false;
      }
      runSearch();
    } else {
      if (el.searchInput) {
        el.searchInput.focus();
        if (el.searchClearBtn) el.searchClearBtn.hidden = !el.searchInput.value.trim();
      }
    }

    window.scrollTo(0, 0);
    updateHash(options);
  }

  function buildSearchControls() {
    if (el.startSearchBtn) {
      el.startSearchBtn.addEventListener('click', function () { showSearch(''); });
    }
    if (el.searchBarBtn) {
      el.searchBarBtn.addEventListener('click', function () {
        showSearch(searchState.query || '');
      });
    }
    if (el.planSearchNavBtn) {
      el.planSearchNavBtn.addEventListener('click', function () { showSearch(''); });
    }
    if (el.refSearchNavBtn) {
      el.refSearchNavBtn.addEventListener('click', function () { showSearch(''); });
    }
    if (el.searchHomeBtn) el.searchHomeBtn.addEventListener('click', showStart);
    if (el.searchReaderBtn) el.searchReaderBtn.addEventListener('click', function () { showReader(); });
    if (el.searchPlanBtn) el.searchPlanBtn.addEventListener('click', showPlan);
    if (el.searchRefBtn) el.searchRefBtn.addEventListener('click', function () { showRef(); });
    if (el.searchThemeBtn) el.searchThemeBtn.addEventListener('click', function () {
      var tInfo = THEMES[state.theme] || THEMES.light;
      applyTheme(tInfo.next);
      save();
      showToast('已切換主題：' + (THEMES[state.theme] ? THEMES[state.theme].name : state.theme));
    });

    if (el.searchExecBtn) el.searchExecBtn.addEventListener('click', function () { runSearch(); });
    if (el.searchInput) {
      el.searchInput.addEventListener('focus', function () { warmSearchData(); });
      el.searchInput.addEventListener('input', function (e) {
        if (el.searchClearBtn) el.searchClearBtn.hidden = !el.searchInput.value.trim();
        if (!e.isComposing) scheduleLiveSearch();   // 注音／倉頡選字中不搜尋
      });
      el.searchInput.addEventListener('compositionend', scheduleLiveSearch);
      el.searchInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          runSearch();
        }
      });
    }
    if (el.searchClearBtn) {
      el.searchClearBtn.addEventListener('click', function () {
        if (el.searchInput) {
          el.searchInput.value = '';
          el.searchInput.focus();
        }
        el.searchClearBtn.hidden = true;
        runSearch();
      });
    }

    if (el.searchVersionSelect) {
      el.searchVersionSelect.addEventListener('change', function () {
        if (searchState.query) runSearch();
      });
    }
    if (el.searchScopeSelect) {
      el.searchScopeSelect.addEventListener('change', function () {
        if (searchState.query) runSearch();
      });
    }
    if (el.searchPageSizeSelect) {
      el.searchPageSizeSelect.addEventListener('change', function () {
        searchState.pageSize = parseInt(el.searchPageSizeSelect.value, 10) || 20;
        searchState.page = 1;
        renderSearchResults();
      });
    }

    if (el.searchPresetTags) {
      el.searchPresetTags.addEventListener('click', function (e) {
        var btn = e.target.closest('.search-tag-chip');
        if (!btn) return;
        var q = btn.getAttribute('data-q') || btn.textContent.trim();
        if (/^[HG]\d+$/i.test(q)) {
          if (el.searchVersionSelect) el.searchVersionSelect.value = 'strong';
        }
        showSearch(q);
      });
    }

    if (el.searchClearHistoryBtn) {
      el.searchClearHistoryBtn.addEventListener('click', function () {
        clearSearchHistory();
      });
    }

    if (el.searchHistoryList) {
      el.searchHistoryList.addEventListener('click', function (e) {
        var btn = e.target.closest('.search-hist-chip');
        if (!btn) return;
        var q = btn.getAttribute('data-q');
        if (q) showSearch(q);
      });
    }

    var warmNavBtns = [el.searchBarBtn, el.startSearchBtn, el.planSearchNavBtn, el.refSearchNavBtn];
    warmNavBtns.forEach(function (btn) {
      if (btn) btn.addEventListener('mouseenter', function () { warmSearchData(); }, { once: true });
    });

    if (el.searchScrollTopBtn) {
      el.searchScrollTopBtn.addEventListener('click', function () {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      window.addEventListener('scroll', function () {
        if (el.searchView && !el.searchView.hidden) {
          var showScrollTop = window.scrollY > 300;
          el.searchScrollTopBtn.hidden = !showScrollTop;
        }
      }, { passive: true });
    }
  }

  function filterBooksByScope(scope) {
    if (scope === 'ot') return state.index.filter(function (b) { return b.no < FIRST_NT; });
    if (scope === 'nt') return state.index.filter(function (b) { return b.no >= FIRST_NT; });
    if (scope === 'law') return state.index.filter(function (b) { return b.no >= 1 && b.no <= 5; });
    if (scope === 'history_ot') return state.index.filter(function (b) { return b.no >= 6 && b.no <= 17; });
    if (scope === 'poetry') return state.index.filter(function (b) { return b.no >= 18 && b.no <= 22; });
    if (scope === 'prophets_major') return state.index.filter(function (b) { return b.no >= 23 && b.no <= 27; });
    if (scope === 'prophets_minor') return state.index.filter(function (b) { return b.no >= 28 && b.no <= 39; });
    if (scope === 'gospels') return state.index.filter(function (b) { return b.no >= 40 && b.no <= 44; });
    if (scope === 'pauline') return state.index.filter(function (b) { return b.no >= 45 && b.no <= 57; });
    if (scope === 'general') return state.index.filter(function (b) { return b.no >= 58 && b.no <= 66; });
    if (scope === 'current') return state.index.filter(function (b) { return b.no === state.bookNo; });
    return state.index;
  }

  /* ---------- 經文文字層快取檢驗與前景/背景預熱 ---------- */
  function hasBookTextLoaded(bookNo, vkey) {
    vkey = vkey || 'zh_unv';
    var b = state.cache[bookNo];
    if (!b || !b.ch || !b.ch.length) return false;
    for (var c = 0; c < b.ch.length; c++) {
      var ch = b.ch[c];
      if (ch.v && ch.v.length) {
        for (var v = 0; v < ch.v.length; v++) {
          if (ch.v[v].t && ch.v[v].t[vkey]) return true;
        }
      }
    }
    return false;
  }

  var isSearchWarmed = false;
  var searchWarmingInProgress = false;
  var searchWarmCallbacks = [];

  function warmSearchData(cb) {
    if (cb) searchWarmCallbacks.push(cb);
    if (isSearchWarmed) {
      flushSearchWarmCallbacks();
      return;
    }
    if (searchWarmingInProgress) return;
    searchWarmingInProgress = true;

    var missingBooks = [];
    for (var i = 1; i <= 66; i++) {
      if (!hasBookTextLoaded(i, 'zh_unv')) {
        missingBooks.push(i);
      }
    }

    if (!missingBooks.length) {
      isSearchWarmed = true;
      searchWarmingInProgress = false;
      flushSearchWarmCallbacks();
      return;
    }

    var idx = 0;
    var BATCH_SIZE = 22;

    function processBatch() {
      if (idx >= missingBooks.length) {
        isSearchWarmed = true;
        searchWarmingInProgress = false;
        flushSearchWarmCallbacks();
        return;
      }
      var batch = missingBooks.slice(idx, idx + BATCH_SIZE);
      idx += BATCH_SIZE;
      var remaining = batch.length;
      batch.forEach(function (bNo) {
        loadBook(bNo, function () {
          if (--remaining === 0) {
            setTimeout(processBatch, 25);
          }
        }, ['t:zh_unv'], false);
      });
    }

    processBatch();
  }

  function flushSearchWarmCallbacks() {
    var cbs = searchWarmCallbacks.slice();
    searchWarmCallbacks = [];
    cbs.forEach(function (fn) {
      try { fn(); } catch (e) { console.error(e); }
    });
  }

  /* ---------- 最近搜尋歷史紀錄 (LocalStorage 持久化) ---------- */
  function loadSearchHistory() {
    try {
      return JSON.parse(localStorage.getItem('biblia_search_history') || '[]');
    } catch (e) {
      return [];
    }
  }

  function saveSearchQuery(q) {
    if (!q || q.length < 2) return;
    try {
      var hist = loadSearchHistory();
      hist = hist.filter(function (x) { return x.toLowerCase() !== q.toLowerCase(); });
      hist.unshift(q);
      if (hist.length > 10) hist = hist.slice(0, 10);
      localStorage.setItem('biblia_search_history', JSON.stringify(hist));
      renderSearchHistory();
    } catch (e) {}
  }

  function clearSearchHistory() {
    try {
      localStorage.removeItem('biblia_search_history');
      renderSearchHistory();
    } catch (e) {}
  }

  function renderSearchHistory() {
    if (!el.searchHistoryBox || !el.searchHistoryList) return;
    var hist = loadSearchHistory();
    if (!hist.length) {
      el.searchHistoryBox.hidden = true;
      return;
    }
    el.searchHistoryBox.hidden = false;
    var html = '';
    hist.forEach(function (item) {
      html += '<button type="button" class="search-tag-chip search-hist-chip" data-q="' + escapeHtml(item) + '">' +
        '<span class="hist-icon">⏱️</span> ' + escapeHtml(item) + '</button>';
    });
    el.searchHistoryList.innerHTML = html;
  }

  /* ---------- 智慧經文引用辨識 (例如「約 3:16」、「創 1:1」、「Rom 8:28」) ---------- */
  function parseScriptureReference(rawStr) {
    if (!rawStr) return null;
    var s = rawStr.trim();
    var re = /^([1-3一二三]?\s*[\u4e00-\u9fa5a-zA-Z]+)\s*(\d+)[\s:：章節]*(\d+)?(?:\s*[-~到至]\s*(\d+))?[\s節]*$/;
    var m = s.match(re);
    if (!m) return null;
    var rawBook = m[1].replace(/\s+/g, '').toLowerCase();
    var chap = parseInt(m[2], 10);
    var sec = m[3] ? parseInt(m[3], 10) : null;
    var secEnd = m[4] ? parseInt(m[4], 10) : sec;

    var numMap = { '一': '1', '二': '2', '三': '3' };
    rawBook = rawBook.replace(/^[一二三]/, function (c) { return numMap[c]; });

    var books = state.index || [];
    var matchedBook = null;
    for (var i = 0; i < books.length; i++) {
      var b = books[i];
      var names = [b.zh, b.ab, b.en, b.engs, b.dir].map(function (x) {
        return x ? String(x).toLowerCase().replace(/\s+/g, '') : '';
      });
      if (names.indexOf(rawBook) !== -1) {
        matchedBook = b;
        break;
      }
    }
    if (!matchedBook) {
      for (var j = 0; j < books.length; j++) {
        var bk = books[j];
        var bzh = bk.zh.toLowerCase();
        var ben = (bk.en || '').toLowerCase();
        if (bzh.indexOf(rawBook) === 0 || ben.indexOf(rawBook) === 0) {
          matchedBook = bk;
          break;
        }
      }
    }

    if (matchedBook && chap >= 1 && chap <= (matchedBook.nch || 150)) {
      return {
        bookNo: matchedBook.no,
        bookZh: matchedBook.zh,
        bookEn: matchedBook.en || matchedBook.zh,
        chap: chap,
        sec: sec,
        secEnd: secEnd
      };
    }
    return null;
  }

  function getDirectVerseText(bookNo, chap, sec, secEnd) {
    var b = state.cache[bookNo];
    if (!b || !b.ch) return '';
    var chapter = b.ch.find(function (c) { return c.c === chap; });
    if (!chapter || !chapter.v) return '';
    if (!sec) {
      var preview = chapter.v.slice(0, 3).map(function (v) {
        return (v.t && v.t['zh_unv']) ? (v.s + '. ' + v.t['zh_unv']) : '';
      }).filter(Boolean).join(' ');
      return preview ? (preview + '…') : '';
    }
    secEnd = secEnd || sec;
    var texts = [];
    for (var s = sec; s <= secEnd; s++) {
      var vObj = chapter.v.find(function (v) { return v.s === s; });
      if (vObj && vObj.t && vObj.t['zh_unv']) {
        texts.push((secEnd > sec ? (s + '. ') : '') + vObj.t['zh_unv']);
      }
    }
    return texts.join(' ');
  }

  /* ---------- 極速串流經文全文搜尋引擎 (Progressive Streaming Search) ---------- */
  function runSearch(opts) {
    clearTimeout(liveSearchTimer);
    var rawQ = (el.searchInput ? el.searchInput.value : '').trim();
    if (!rawQ) {
      searchState.query = '';
      searchState.results = [];
      searchState.filteredResults = [];
      searchState.directRef = null;
      el.searchSummary.innerHTML = '請輸入關鍵字或 Strong 號碼進行搜尋';
      el.searchResults.innerHTML = '<div class="search-empty-state"><div class="search-empty-icon">📖</div><h3 class="search-empty-title">探索聖經經文與原文寶庫</h3><p class="search-empty-desc">在上方輸入字詞（支援多詞空白隔開，如「信 望 愛」），或點選推薦關鍵字開始檢索。</p></div>';
      if (el.searchPaginationTop) el.searchPaginationTop.hidden = true;
      if (el.searchPaginationBottom) el.searchPaginationBottom.hidden = true;
      if (el.searchBookFilterRow) el.searchBookFilterRow.hidden = true;
      if (el.searchProgressWrap) el.searchProgressWrap.hidden = true;
      renderSearchHistory();
      return;
    }

    var targetVersion = el.searchVersionSelect ? el.searchVersionSelect.value : 'zh_unv';
    var targetScope = el.searchScopeSelect ? el.searchScopeSelect.value : 'all';
    var isStrongMatch = /^[HG]\d+[a-zA-Z]?$/i.test(rawQ) || targetVersion === 'strong';

    // 辨識精確經文引用（如「約 3:16」、「創 1:1」）
    var directRef = (!isStrongMatch && targetVersion !== 'strong') ? parseScriptureReference(rawQ) : null;

    // 分詞：過濾中文標點符號，相容「神愛世人，甚至」
    var cleanQ = rawQ.toLowerCase().replace(/[,，.。!！?？;；:：、\(\)（）「」『』\[\]【】\-_—─]/g, ' ');
    var tokens = cleanQ.split(/\s+/).filter(Boolean);
    if (!tokens.length) tokens = [rawQ.toLowerCase()];

    searchState.query = rawQ;
    searchState.cleanQuery = cleanQ;
    searchState.tokens = tokens;
    searchState.version = targetVersion;
    searchState.scope = targetScope;
    searchState.directRef = directRef;
    searchState.results = [];
    searchState.filteredResults = [];
    searchState.activeBookFilter = 'all';
    searchState.page = 1;
    searchState.isSearching = true;

    saveSearchQuery(rawQ);

    el.searchSummary.innerHTML = '正在檢索經文資料庫（關鍵字：「<mark>' + escapeHtml(rawQ) + '</mark>」）…';
    if (el.searchPaginationTop) el.searchPaginationTop.hidden = true;
    if (el.searchPaginationBottom) el.searchPaginationBottom.hidden = true;
    if (el.searchBookFilterRow) el.searchBookFilterRow.hidden = true;

    updateHash(opts && opts.replace ? { replace: true } : undefined);
    var gen = ++searchGen;

    if (isStrongMatch) {
      var code = normalizeStrongCode(rawQ);
      var bare = !/^[HG]/.test(code);
      if (!wordStudyDataReady()) {
        ensureWordStudyData(function () {
          if (gen === searchGen && !searchState.isSearching) renderSearchResults();
        });
      }
      ensureStrongIndex(bare ? ['H', 'G'] : [code.charAt(0)], function () {
        if (gen !== searchGen) return;
        var hits = bare ? strongHits('H' + code).concat(strongHits('G' + code)) : strongHits(code);
        if (!strongIdx.H && !strongIdx.G) {
          searchFailed('Strong 索引載入失敗，請檢查網路連線後再試一次。');
          return;
        }
        var scopedBookNos = {};
        filterBooksByScope(targetScope).forEach(function (b) { scopedBookNos[b.no] = true; });

        searchState.results = hits.filter(function (ref) { return scopedBookNos[ref[0]]; })
          .map(function (ref) {
            return { bookNo: ref[0], chap: ref[1], sec: ref[2], vkey: 'zh_unv', isStrong: true, code: code, text: '' };
          });
        finishSearchRender();
      });
      return;
    }

    var scanKeys = targetVersion === 'all' || targetVersion === 'strong'
      ? VERSIONS.map(function (v) { return v.key; })
      : [targetVersion];

    var scopedBooks = filterBooksByScope(targetScope);
    var jobs = [];
    scopedBooks.forEach(function (b) {
      var ids = scanKeys.map(function (k) { return 't:' + k; })
        .filter(function (id) { return layerExists(id, b.no); });
      if (ids.length) jobs.push({ no: b.no, ids: ids });
    });

    if (!jobs.length) { finishSearchRender(); return; }

    // 核心高速逐節比對演算法
    function scanBook(no, data) {
      var out = [];
      if (!data || !data.ch) return out;
      var chs = data.ch;
      var numTokens = tokens.length;
      var singleTok = (numTokens === 1) ? tokens[0] : null;

      for (var ci = 0; ci < chs.length; ci++) {
        var ch = chs[ci];
        var vs = ch.v;
        for (var vi = 0; vi < vs.length; vi++) {
          var verse = vs[vi];
          for (var k = 0; k < scanKeys.length; k++) {
            var vkey = scanKeys[k];
            var text = verse.t[vkey];
            if (!text) continue;

            var lower = verse._tl && verse._tl[vkey];
            if (!lower) {
              if (!verse._tl) verse._tl = {};
              lower = verse._tl[vkey] = text.toLowerCase();
            }

            var hit = true;
            if (singleTok) {
              if (lower.indexOf(singleTok) === -1) hit = false;
            } else {
              for (var t = 0; t < numTokens; t++) {
                if (lower.indexOf(tokens[t]) === -1) { hit = false; break; }
              }
            }

            if (hit) {
              out.push({ bookNo: no, chap: ch.c, sec: verse.s, vkey: vkey, text: text, tokens: tokens });
            }
          }
        }
      }
      return out;
    }

    var alreadyLoadedJobs = [];
    var pendingJobs = [];
    var perBook = {};

    jobs.forEach(function (j) {
      var allLoaded = j.ids.every(function (id) {
        var vkey = id.slice(2);
        return hasBookTextLoaded(j.no, vkey);
      });
      if (allLoaded) {
        alreadyLoadedJobs.push(j);
      } else {
        pendingJobs.push(j);
      }
    });

    // 階段 1：針對已快取在記憶體中的書卷執行 0ms 極速同步比對
    var instantHits = [];
    alreadyLoadedJobs.forEach(function (j) {
      perBook[j.no] = scanBook(j.no, state.cache[j.no]);
      Array.prototype.push.apply(instantHits, perBook[j.no]);
    });
    searchState.results = instantHits.slice();

    // 若全部書卷已預載在記憶體（如背景已預熱），立即同步完成（1~2ms）
    if (!pendingJobs.length) {
      if (el.searchProgressWrap) el.searchProgressWrap.hidden = true;
      finishSearchRender();
      return;
    }

    // 階段 2：若已有部分命中或經文直達，立即渲染首頁（極速串流漸進體驗）
    if (instantHits.length > 0 || searchState.directRef) {
      searchState.filteredResults = searchState.results;
      renderSearchResults({ isProgressive: true });
      el.searchSummary.innerHTML = '正在檢索「<mark>' + escapeHtml(rawQ) + '</mark>」… 已找到 <strong>' + instantHits.length + '</strong> 筆 <small class="search-live-badge">⚡ 串流載入中</small>';
    } else {
      el.searchResults.innerHTML = '<div class="search-empty-state"><div class="search-empty-icon">⏳</div><h3 class="search-empty-title">正在極速檢索中…</h3><p class="search-empty-desc">系統正在搜尋書卷內容，已找到即時呈現。</p></div>';
    }

    // 階段 3：以高並行度（Concurrency 24）非同步串流加載其餘書卷
    var totalPending = pendingJobs.length;
    var nextPending = 0;
    var donePending = 0;
    var inflight = 0;
    var CONCURRENCY = 24;
    var lastProgressUpdate = Date.now();

    if (el.searchProgressWrap) {
      el.searchProgressWrap.hidden = false;
      var initPct = Math.round(alreadyLoadedJobs.length / jobs.length * 100);
      if (el.searchProgressFill) el.searchProgressFill.style.width = initPct + '%';
      if (el.searchProgressText) el.searchProgressText.textContent = alreadyLoadedJobs.length + ' / ' + jobs.length + ' 卷';
    }

    function pumpPending() {
      while (inflight < CONCURRENCY && nextPending < totalPending) {
        launchPending(pendingJobs[nextPending++]);
      }
    }

    function launchPending(job) {
      inflight++;
      loadBook(job.no, function (data) {
        inflight--;
        if (gen !== searchGen) return;

        perBook[job.no] = scanBook(job.no, data);
        if (perBook[job.no].length) {
          Array.prototype.push.apply(searchState.results, perBook[job.no]);
        }

        donePending++;
        var totalDone = alreadyLoadedJobs.length + donePending;
        var totalAll = jobs.length;

        if (el.searchProgressFill) {
          el.searchProgressFill.style.width = Math.round(totalDone / totalAll * 100) + '%';
        }
        if (el.searchProgressText) {
          el.searchProgressText.textContent = totalDone + ' / ' + totalAll + ' 卷';
        }

        var now = Date.now();
        var isLast = (donePending >= totalPending);
        if (isLast || (now - lastProgressUpdate > 90 && perBook[job.no].length)) {
          lastProgressUpdate = now;
          el.searchSummary.innerHTML = '正在檢索「<mark>' + escapeHtml(rawQ) + '</mark>」… 已找到 <strong>' + searchState.results.length + '</strong> 筆' +
            (isLast ? '' : ' <small class="search-live-badge">⚡ 串流載入中</small>');
          if (!isLast && searchState.page === 1) {
            searchState.filteredResults = searchState.results;
            renderSearchResults({ isProgressive: true });
          }
        }

        if (donePending < totalPending) {
          pumpPending();
          return;
        }

        // 全數完成：依照聖經正典順序排列（書卷號 ➔ 章 ➔ 節）
        searchState.results.sort(function (a, b) {
          if (a.bookNo !== b.bookNo) return a.bookNo - b.bookNo;
          if (a.chap !== b.chap) return a.chap - b.chap;
          return a.sec - b.sec;
        });

        finishSearchRender();
      }, job.ids, true);
    }

    pumpPending();
  }

  function searchFailed(text) {
    searchState.isSearching = false;
    if (el.searchProgressWrap) el.searchProgressWrap.hidden = true;
    el.searchSummary.textContent = text;
    el.searchResults.innerHTML = '<div class="search-empty-state"><div class="search-empty-icon">📡</div><h3 class="search-empty-title">無法完成搜尋</h3><p class="search-empty-desc">' + escapeHtml(text) + '</p></div>';
  }

  function finishSearchRender() {
    searchState.isSearching = false;
    if (el.searchProgressWrap) el.searchProgressWrap.hidden = true;

    // 計算各書卷及新舊約分佈
    searchState.bookCounts = {};
    searchState.otCount = 0;
    searchState.ntCount = 0;
    searchState.results.forEach(function (item) {
      searchState.bookCounts[item.bookNo] = (searchState.bookCounts[item.bookNo] || 0) + 1;
      if (item.bookNo < FIRST_NT) searchState.otCount++;
      else searchState.ntCount++;
    });

    renderBookFilterPills();
    applyBookFilter('all');
  }

  function renderBookFilterPills() {
    if (!el.searchBookFilterRow || !el.searchBookPills) return;
    var total = searchState.results.length;
    if (total <= 1) {
      el.searchBookFilterRow.hidden = true;
      return;
    }

    el.searchBookFilterRow.hidden = false;
    var html = '';
    html += '<button type="button" class="search-book-pill' + (searchState.activeBookFilter === 'all' ? ' active' : '') + '" data-bfilter="all">全部 (' + total + ')</button>';

    if (searchState.otCount > 0 && searchState.ntCount > 0) {
      html += '<button type="button" class="search-book-pill' + (searchState.activeBookFilter === 'ot' ? ' active' : '') + '" data-bfilter="ot">舊約 (' + searchState.otCount + ')</button>';
      html += '<button type="button" class="search-book-pill' + (searchState.activeBookFilter === 'nt' ? ' active' : '') + '" data-bfilter="nt">新約 (' + searchState.ntCount + ')</button>';
    }

    var bookNos = Object.keys(searchState.bookCounts).map(Number).sort(function (a, b) { return a - b; });
    bookNos.forEach(function (bNo) {
      var bMeta = state.byNo[bNo];
      var name = bMeta ? bMeta.zh : ('第' + bNo + '卷');
      var count = searchState.bookCounts[bNo];
      var isActive = searchState.activeBookFilter === bNo;
      html += '<button type="button" class="search-book-pill' + (isActive ? ' active' : '') + '" data-bfilter="' + bNo + '">' + escapeHtml(name) + ' (' + count + ')</button>';
    });

    el.searchBookPills.innerHTML = html;

    el.searchBookPills.querySelectorAll('.search-book-pill').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var val = btn.getAttribute('data-bfilter');
        var filterVal = (val === 'all' || val === 'ot' || val === 'nt') ? val : parseInt(val, 10);
        applyBookFilter(filterVal);
      });
    });
  }

  function applyBookFilter(bFilter) {
    searchState.activeBookFilter = bFilter;

    // 更新 pills 狀態
    if (el.searchBookPills) {
      el.searchBookPills.querySelectorAll('.search-book-pill').forEach(function (btn) {
        var val = btn.getAttribute('data-bfilter');
        var btnVal = (val === 'all' || val === 'ot' || val === 'nt') ? val : parseInt(val, 10);
        var isAct = (btnVal === bFilter);
        btn.classList.toggle('active', isAct);
      });
    }

    if (bFilter === 'all') {
      searchState.filteredResults = searchState.results;
    } else if (bFilter === 'ot') {
      searchState.filteredResults = searchState.results.filter(function (item) { return item.bookNo < FIRST_NT; });
    } else if (bFilter === 'nt') {
      searchState.filteredResults = searchState.results.filter(function (item) { return item.bookNo >= FIRST_NT; });
    } else {
      searchState.filteredResults = searchState.results.filter(function (item) { return item.bookNo === bFilter; });
    }

    searchState.page = 1;
    renderSearchResults();
  }

  function buildDirectJumpCard(d) {
    var card = document.createElement('div');
    card.className = 'search-direct-jump-card';

    var header = document.createElement('div');
    header.className = 'sdj-header';

    var badge = document.createElement('span');
    badge.className = 'sqj-badge';
    badge.innerHTML = '<span aria-hidden="true">🎯</span> 經文直達';
    header.appendChild(badge);

    var refSpan = document.createElement('span');
    refSpan.className = 'sqj-ref';
    var refStr = d.bookZh + ' ' + d.chap + ':' + (d.secEnd ? (d.sec + '-' + d.secEnd) : d.sec);
    refSpan.textContent = refStr;
    header.appendChild(refSpan);
    card.appendChild(header);

    var textDiv = document.createElement('div');
    textDiv.className = 'sqj-text';
    var vText = getDirectVerseText(d.bookNo, d.chap, d.sec, d.secEnd);
    if (vText) {
      textDiv.textContent = vText;
    } else {
      textDiv.innerHTML = '<span style="color:var(--text-muted);font-style:italic;">載入經文中…</span>';
      loadBook(d.bookNo, function () {
        var loadedText = getDirectVerseText(d.bookNo, d.chap, d.sec, d.secEnd);
        if (loadedText) textDiv.textContent = loadedText;
      }, ['t:zh_unv']);
    }
    card.appendChild(textDiv);

    var actions = document.createElement('div');
    actions.className = 'sqj-actions';

    var readBtn = document.createElement('button');
    readBtn.type = 'button';
    readBtn.className = 'sqj-btn primary';
    readBtn.innerHTML = '<span aria-hidden="true">📖</span> 直接開啟本章閱讀';
    readBtn.addEventListener('click', function () {
      jumpToVerse(d.bookNo, d.chap, d.sec, d.secEnd);
    });
    actions.appendChild(readBtn);

    var compBtn = document.createElement('button');
    compBtn.type = 'button';
    compBtn.className = 'sqj-btn';
    compBtn.innerHTML = '<span aria-hidden="true">🔀</span> 11 譯本即時對照';
    compBtn.addEventListener('click', function () {
      openCompareVerseModal(d.bookNo, d.chap, d.sec);
    });
    actions.appendChild(compBtn);

    var copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'sqj-btn';
    copyBtn.innerHTML = '<span aria-hidden="true">📋</span> 複製經文';
    copyBtn.addEventListener('click', function () {
      var fullCopy = refStr + ' ' + (textDiv.textContent || '');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(fullCopy).then(function () {
          showToast('已複製：' + refStr);
        });
      } else {
        showToast('已複製經文');
      }
    });
    actions.appendChild(copyBtn);

    card.appendChild(actions);
    return card;
  }

  function renderSearchResults(opts) {
    var isProgressive = opts && opts.isProgressive;
    var total = searchState.filteredResults.length;
    var allTotal = searchState.results.length;

    if (!allTotal) {
      if (searchState.directRef) {
        var dRef = searchState.directRef;
        var refText = dRef.bookZh + ' ' + dRef.chap + ':' + (dRef.secEnd ? (dRef.sec + '-' + dRef.secEnd) : dRef.sec);
        el.searchSummary.innerHTML = '已鎖定經文直達：<strong>' + escapeHtml(refText) + '</strong>';
        el.searchResults.innerHTML = '';
        el.searchResults.appendChild(buildDirectJumpCard(dRef));
        if (el.searchPaginationTop) el.searchPaginationTop.hidden = true;
        if (el.searchPaginationBottom) el.searchPaginationBottom.hidden = true;
        return;
      }
      el.searchSummary.innerHTML = '未找到相符的經文結果（關鍵字：「<mark>' + escapeHtml(searchState.query) + '</mark>」）';
      el.searchResults.innerHTML = '<div class="search-empty-state"><div class="search-empty-icon">🔍</div><h3 class="search-empty-title">查無相符經文</h3><p class="search-empty-desc">請嘗試更改搜尋詞、減少關鍵字，或調整譯本與書卷範圍。</p></div>';
      if (el.searchPaginationTop) el.searchPaginationTop.hidden = true;
      if (el.searchPaginationBottom) el.searchPaginationBottom.hidden = true;
      return;
    }

    if (!isProgressive) {
      var summaryText = '共找到 <strong>' + allTotal + '</strong> 筆結果（關鍵字：「<mark>' + escapeHtml(searchState.query) + '</mark>」）';
      if (searchState.directRef) {
        var dRefSummary = searchState.directRef;
        var rStr = dRefSummary.bookZh + ' ' + dRefSummary.chap + ':' + (dRefSummary.secEnd ? (dRefSummary.sec + '-' + dRefSummary.secEnd) : dRefSummary.sec);
        summaryText = '已鎖定經文直達：<strong>' + escapeHtml(rStr) + '</strong> · 全文檢索共找到 <strong>' + allTotal + '</strong> 筆';
      }
      if (searchState.activeBookFilter !== 'all') {
        summaryText += ' · 當前篩選顯示 <strong>' + total + '</strong> 筆';
      }
      el.searchSummary.innerHTML = summaryText;
    }

    var pageSize = searchState.pageSize;
    var totalPages = Math.max(1, Math.ceil(total / pageSize));
    if (searchState.page > totalPages) searchState.page = totalPages;
    if (searchState.page < 1) searchState.page = 1;

    var startIndex = (searchState.page - 1) * pageSize;
    var endIndex = Math.min(total, startIndex + pageSize);
    var pageBatch = searchState.filteredResults.slice(startIndex, endIndex);

    // 渲染分頁控制器
    renderPaginationBars(searchState.page, totalPages, total, startIndex + 1, endIndex);

    // 渲染經文卡片
    var frag = document.createDocumentFragment();

    // 若有經文直達且位於第 1 頁且未過濾單一特定其他書卷時，置頂呈現經文直達卡片
    if (searchState.directRef && searchState.page === 1) {
      var showDirect = true;
      if (searchState.activeBookFilter !== 'all') {
        if (searchState.activeBookFilter === 'ot' && searchState.directRef.bookNo >= FIRST_NT) showDirect = false;
        if (searchState.activeBookFilter === 'nt' && searchState.directRef.bookNo < FIRST_NT) showDirect = false;
        if (typeof searchState.activeBookFilter === 'number' && searchState.activeBookFilter !== searchState.directRef.bookNo) showDirect = false;
      }
      if (showDirect) {
        frag.appendChild(buildDirectJumpCard(searchState.directRef));
      }
    }

    // 若為 Strong 編號搜尋且該號碼收錄於 378 筆原文神學詞庫，於第 1 頁置頂顯示神學精要卡
    if (searchState.page === 1 && pageBatch.length && pageBatch[0].isStrong) {
      var sCode = normalizeStrongCode(pageBatch[0].code);
      var wsHit = findWordStudyByStrong(sCode);
      if (wsHit) {
        var wsBanner = document.createElement('div');
        wsBanner.className = 'search-ws-banner';
        wsBanner.innerHTML =
          '<div class="swb-head">' +
            '<div class="swb-title-wrap">' +
              '<span class="word-orig-text ' + (wsHit.lang === 'Hebrew' ? 'rtl' : 'greek') + '" dir="' + (wsHit.lang === 'Hebrew' ? 'rtl' : 'ltr') + '">' + escapeHtml(wsHit.term) + '</span>' +
              '<span class="word-translit">' + escapeHtml(wsHit.translit) + '</span>' +
              '<span class="word-cat-tag">' + escapeHtml(wsHit.category || '') + '</span>' +
            '</div>' +
            '<span class="word-strong-badge">' + escapeHtml(wsHit.strong) + '</span>' +
          '</div>' +
          '<div class="swb-meaning">' + escapeHtml(wsHit.meaning) + '</div>' +
          '<div class="swb-core">' + escapeHtml(wsHit.theologicalCore) + '</div>' +
          '<div class="swb-actions">' +
            '<button type="button" class="sqj-btn primary" data-swb-dict="' + escapeHtml(wsHit.strong) + '">📖 查閱 Strong 完整字典</button>' +
            '<button type="button" class="sqj-btn" data-swb-lex="' + escapeHtml(wsHit.strong) + '">🔤 在原文詞庫中查看</button>' +
          '</div>';
        var dictBtn = wsBanner.querySelector('[data-swb-dict]');
        if (dictBtn) dictBtn.addEventListener('click', function () { showStrong(wsHit.strong); });
        var lexBtn = wsBanner.querySelector('[data-swb-lex]');
        if (lexBtn) lexBtn.addEventListener('click', function () { openWordStudyByStrong(wsHit.strong); });
        frag.appendChild(wsBanner);
      }
    }

    pageBatch.forEach(function (item) {
      var bMeta = state.byNo[item.bookNo];
      var bookZh = bMeta ? bMeta.zh : ('第' + item.bookNo + '卷');
      var isNT = item.bookNo >= FIRST_NT;
      var testamentLabel = isNT ? '新約' : '舊約';
      var vMeta = VERSIONS.find(function (v) { return v.key === item.vkey; });
      var vLabel = vMeta ? vMeta.label : item.vkey;

      var card = document.createElement('article');
      card.className = 'search-card';

      // 檢查是否已有暫存內文
      var verseText = item.text || '';
      // 內文可能退回和合本（該版本此節缺內文），那時就不能當成原文版本排版。
      var textIsOwnVersion = true;
      if (!verseText && state.cache[item.bookNo] && state.cache[item.bookNo].ch) {
        var chapter = state.cache[item.bookNo].ch.find(function (c) { return c.c === item.chap; });
        var verse = chapter ? chapter.v.find(function (v) { return v.s === item.sec; }) : null;
        if (verse && verse.t) {
          verseText = verse.t[item.vkey] || '';
          if (!verseText) {
            verseText = verse.t['zh_unv'] || '';
            textIsOwnVersion = false;
          }
        }
      }

      var cardHeader = document.createElement('header');
      cardHeader.className = 'search-card-header';

      var refWrap = document.createElement('div');
      refWrap.className = 'search-card-ref-wrap';

      var refLink = document.createElement('span');
      refLink.className = 'search-card-ref';
      refLink.textContent = bookZh + ' ' + item.chap + ':' + item.sec;
      refWrap.appendChild(refLink);

      var vTag = document.createElement('span');
      vTag.className = 'search-card-version-tag';
      vTag.textContent = vLabel;
      refWrap.appendChild(vTag);

      var tBadge = document.createElement('span');
      tBadge.className = 'search-card-testament-badge';
      tBadge.textContent = testamentLabel;
      refWrap.appendChild(tBadge);

      cardHeader.appendChild(refWrap);

      // 卡片操作按鈕群
      var actions = document.createElement('div');
      actions.className = 'search-card-actions';

      var readBtn = document.createElement('button');
      readBtn.type = 'button';
      readBtn.className = 'search-action-btn primary';
      readBtn.title = '跳轉至此章節閱讀';
      readBtn.innerHTML = '<span aria-hidden="true">📖</span><span class="sab-text"> 閱讀</span>';
      readBtn.setAttribute('aria-label', '閱讀');
      readBtn.addEventListener('click', function () {
        jumpToVerse(item.bookNo, item.chap, item.sec);
      });
      actions.appendChild(readBtn);

      var compareBtn = document.createElement('button');
      compareBtn.type = 'button';
      compareBtn.className = 'search-action-btn';
      compareBtn.title = '單節 11 譯本即時對照';
      compareBtn.innerHTML = '<span aria-hidden="true">🔀</span><span class="sab-text"> 對照</span>';
      compareBtn.setAttribute('aria-label', '對照');
      compareBtn.addEventListener('click', function () {
        openCompareVerseModal(item.bookNo, item.chap, item.sec);
      });
      actions.appendChild(compareBtn);

      var copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'search-action-btn';
      copyBtn.title = '複製此節經文';
      copyBtn.innerHTML = '<span aria-hidden="true">📋</span><span class="sab-text"> 複製</span>';
      copyBtn.setAttribute('aria-label', '複製');
      copyBtn.addEventListener('click', function () {
        var copyText = bookZh + ' ' + item.chap + ':' + item.sec + ' ' + (item.text || verseText);
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(copyText).then(function () {
            showToast('已複製：' + bookZh + ' ' + item.chap + ':' + item.sec);
          });
        } else {
          showToast('已複製經文');
        }
      });
      actions.appendChild(copyBtn);

      var bmBtn = document.createElement('button');
      bmBtn.type = 'button';
      bmBtn.className = 'search-action-btn';
      var bmKey = item.bookNo + '_' + item.chap + '_' + item.sec;
      var isBm = !!bookmarks[bmKey];
      bmBtn.title = isBm ? '已收藏在書籤' : '加入靈修書籤';
      var bmLabel = function (on) {
        bmBtn.setAttribute('aria-label', on ? '已收藏' : '加入書籤');
        bmBtn.classList.toggle('is-on', on);
        return '<span aria-hidden="true">🔖</span><span class="sab-text"> ' + (on ? '已收藏' : '書籤') + '</span>';
      };
      bmBtn.innerHTML = bmLabel(isBm);
      bmBtn.addEventListener('click', function () {
        toggleVerseBookmark(item.bookNo, item.chap, item.sec);
        var nowBm = !!bookmarks[bmKey];
        bmBtn.innerHTML = bmLabel(nowBm);
      });
      actions.appendChild(bmBtn);

      cardHeader.appendChild(actions);
      card.appendChild(cardHeader);

      var cardBody = document.createElement('div');
      cardBody.className = 'search-card-body';
      // 希伯來文要由右到左，希臘文沿用原文字體。
      if (vMeta && textIsOwnVersion) {
        if (vMeta.rtl) cardBody.className += ' rtl';
        if (vMeta.greek) cardBody.className += ' greek';
        if (vMeta.lang) cardBody.setAttribute('lang', vMeta.lang);
        if (vMeta.rtl) cardBody.setAttribute('dir', 'rtl');
      }

      if (verseText) {
        var highlighted = escapeHtml(verseText);
        searchState.tokens.forEach(function (tok) {
          var re = new RegExp('(' + escapeRegExp(tok) + ')', 'gi');
          highlighted = highlighted.replace(re, '<mark>$1</mark>');
        });
        cardBody.innerHTML = highlighted;
      } else if (item.isStrong) {
        cardBody.innerHTML = '包含 Strong 原文字典編號 <mark>' + escapeHtml(item.code) + '</mark>';
        // 如果該書尚未載入，背景載入並補齊內文
        loadBook(item.bookNo, function (data) {
          if (data && data.ch) {
            var cObj = data.ch.find(function (c) { return c.c === item.chap; });
            var vObj = cObj ? cObj.v.find(function (v) { return v.s === item.sec; }) : null;
            if (vObj && vObj.t && vObj.t['zh_unv']) {
              item.text = vObj.t['zh_unv'];
              var hl = escapeHtml(item.text) + ' <span class="search-strong-badge">[' + escapeHtml(item.code) + ']</span>';
              cardBody.innerHTML = hl;
            }
          }
        }, ['t:zh_unv']);
      }
      card.appendChild(cardBody);

      frag.appendChild(card);
    });

    el.searchResults.innerHTML = '';
    el.searchResults.appendChild(frag);
  }

  function renderPaginationBars(currentPage, totalPages, totalCount, startNum, endNum) {
    var isMultiple = totalPages > 1;
    if (el.searchPaginationTop) el.searchPaginationTop.hidden = !isMultiple;
    if (el.searchPaginationBottom) el.searchPaginationBottom.hidden = !isMultiple;
    if (!isMultiple) return;

    var infoHtml = '第 <strong>' + currentPage + '</strong> / <strong>' + totalPages + '</strong> 頁（顯示第 ' + startNum + ' - ' + endNum + ' 筆，共 ' + totalCount + ' 筆）';
    if (el.searchPageInfoTop) el.searchPageInfoTop.innerHTML = infoHtml;
    if (el.searchPageInfoBottom) el.searchPageInfoBottom.innerHTML = infoHtml;

    var generateBtnsHtml = function () {
      var html = '';
      // 上一頁
      html += '<button type="button" class="search-page-btn" data-page="' + (currentPage - 1) + '" ' + (currentPage <= 1 ? 'disabled' : '') + ' aria-label="上一頁">◀ 上一頁</button>';

      // 計算頁碼範圍
      var pagesToShow = [];
      if (totalPages <= 7) {
        for (var i = 1; i <= totalPages; i++) pagesToShow.push(i);
      } else {
        pagesToShow.push(1);
        var left = Math.max(2, currentPage - 2);
        var right = Math.min(totalPages - 1, currentPage + 2);
        if (left > 2) pagesToShow.push('...');
        for (var j = left; j <= right; j++) pagesToShow.push(j);
        if (right < totalPages - 1) pagesToShow.push('...');
        pagesToShow.push(totalPages);
      }

      pagesToShow.forEach(function (p) {
        if (p === '...') {
          html += '<span class="search-page-ellipsis">…</span>';
        } else {
          var isCur = p === currentPage;
          html += '<button type="button" class="search-page-btn' + (isCur ? ' active' : '') + '" data-page="' + p + '" ' + (isCur ? 'aria-current="page"' : '') + '>' + p + '</button>';
        }
      });

      // 下一頁
      html += '<button type="button" class="search-page-btn" data-page="' + (currentPage + 1) + '" ' + (currentPage >= totalPages ? 'disabled' : '') + ' aria-label="下一頁">下一頁 ▶</button>';
      return html;
    };

    var btnsHtml = generateBtnsHtml();
    if (el.searchPaginationControlsTop) el.searchPaginationControlsTop.innerHTML = btnsHtml;
    if (el.searchPaginationControlsBottom) el.searchPaginationControlsBottom.innerHTML = btnsHtml;

    var attachPaginationEvents = function (container) {
      if (!container) return;
      container.querySelectorAll('.search-page-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var targetPage = parseInt(btn.getAttribute('data-page'), 10);
          if (targetPage && targetPage >= 1 && targetPage <= totalPages && targetPage !== searchState.page) {
            searchState.page = targetPage;
            renderSearchResults();
            window.scrollTo({ top: el.searchStatsCard ? el.searchStatsCard.offsetTop - 60 : 0, behavior: 'smooth' });
          }
        });
      });
    };

    attachPaginationEvents(el.searchPaginationControlsTop);
    attachPaginationEvents(el.searchPaginationControlsBottom);
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function jumpToVerse(bookNo, chap, sec, secEnd) {
    bookNo = parseInt(bookNo, 10) || state.bookNo || 1;
    chap = parseInt(chap, 10) || state.chap || 1;
    sec = parseInt(sec, 10) || 1;
    secEnd = parseInt(secEnd, 10) || sec;

    if (!state.on['zh_unv']) {
      state.on['zh_unv'] = true;
      syncVersions();
    }

    showReader(bookNo, chap, function () {
      setTimeout(function () {
        var firstRow = null;
        for (var i = sec; i <= secEnd; i++) {
          var row = el.reader.querySelector('.verse[data-sec="' + i + '"]') ||
                    el.reader.querySelectorAll('.verse')[i - 1];
          if (row) {
            if (!firstRow) firstRow = row;
            row.classList.add('target-highlight');
          }
        }
        if (firstRow) {
          firstRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
          setTimeout(function () {
            for (var j = sec; j <= secEnd; j++) {
              var r = el.reader.querySelector('.verse[data-sec="' + j + '"]') ||
                      el.reader.querySelectorAll('.verse')[j - 1];
              if (r) r.classList.remove('target-highlight');
            }
          }, 2800);
        }
      }, 150);
    });
  }

  /* ---------- 啟動守門 ---------- */
  function guard() {
    if (state.index.length) return;
    var box = document.getElementById('startPickCard');
    if (!box) return;
    var warn = document.createElement('div');
    warn.className = 'start-card';
    warn.style.borderColor = '#c0392b';
    warn.style.marginTop = '16px';
    warn.innerHTML =
      '<b>載入不到經文資料</b><br><br>' +
      '請確認 <code>app/data/</code> 底下有 <code>books.js</code> 與 <code>text/</code> 經文資料夾；' +
      '若沒有，請先執行：<br><code>python scripts/parse.py</code><br><br>' +
      '若檔案存在但仍看到這則訊息，代表你的瀏覽器擋掉了 file:// 的指令碼載入。' +
      '改用本機伺服器開啟即可：<br>' +
      '<code>python -m http.server 8777 --directory app</code><br>' +
      '然後開 <code>http://localhost:8777</code>';
    box.parentNode.appendChild(warn);
  }

  function scheduleSearchPrewarm() {
    // 延遲 2.5 秒，確保首頁所有資源都載入並就緒後，在瀏覽器閒置時預熱搜尋資料庫
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(function () { warmSearchData(); }, { timeout: 4000 });
    } else {
      setTimeout(function () { warmSearchData(); }, 2500);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      setTimeout(guard, 1200);
      scheduleSearchPrewarm();
    });
  } else {
    setTimeout(guard, 1200);
    scheduleSearchPrewarm();
  }

  return { books: books, layer: layer, loadBook: loadBook, strongIndex: strongIndex,
           strongDict: strongDict, showPlan: showPlan, showStart: showStart, showRef: showRef,
           showSearch: showSearch, showReader: showReader, jumpToVerse: jumpToVerse };
})();
