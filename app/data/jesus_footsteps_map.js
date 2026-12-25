/* ============================================================================
 * Biblia — 《耶穌腳蹤》行程地圖 (jesus_footsteps_map.js)
 *
 * 在高程暈渲底圖上，沿 jesus_footsteps_routes.js 的地形路線逐段行走。
 * 底圖依鏡頭遠近自動換成湖區、猶太或耶路撒冷的細圖；剖面、說明與站點列同步更新。
 * 只重畫自己的畫布與面板，不觸發整頁重繪。
 * ============================================================================ */
(function (window) {
  'use strict';

  var ASSET_V = '55'; // 與地理圖集的底圖版號一致，同一張底圖只下載一次
  var DIR = 'assets/maps/footsteps/';
  var COS = Math.cos(32.36 * Math.PI / 180);
  var LAT0 = 33.62, LON0 = 34.15;
  var MAPS = [
    { id: 'land', b: [31.10, 34.15, 33.62, 36.00], w: 1500 },
    { id: 'lake', b: [32.58, 35.20, 32.97, 35.76], w: 1700 },
    { id: 'judea', b: [31.64, 34.94, 32.10, 35.70], w: 1900 },
    { id: 'city', b: [31.760, 35.210, 31.795, 35.270], w: 1400 }
  ];
  var X = function (lon) { return (lon - LON0) * COS; };
  var Y = function (lat) { return LAT0 - lat; };
  var WORLD = { x0: 0, y0: 0, x1: X(36.00), y1: Y(31.10) };
  var KM = 110.9; // 每度公里數（投影已校正經度）

  // 大區名稱：[名稱, 緯度, 經度, 最小比例, 最大比例, 類別]（比例＝每度像素）
  var AREAS = [
    ['地中海', 32.45, 34.55, 0, 900, 'w'], ['加利利海', 32.815, 35.59, 500, 9000, 'w'], ['死海', 31.52, 35.49, 0, 2600, 'w'],
    ['加利利', 32.90, 35.36, 0, 900, 'r'], ['撒馬利亞', 32.23, 35.14, 0, 1500, 'r'], ['猶太', 31.63, 35.05, 0, 1500, 'r'],
    ['比利亞', 32.02, 35.75, 0, 1500, 'r'], ['低加坡里', 32.62, 35.82, 0, 1500, 'r'], ['腓尼基', 33.37, 35.33, 0, 1500, 'r'],
    ['黑門山', 33.415, 35.86, 0, 2500, 'p'], ['他泊山', 32.687, 35.391, 900, 9000, 'p'], ['迦密山', 32.72, 35.02, 0, 2500, 'p'],
    ['約旦河', 32.28, 35.565, 500, 3500, 'w'], ['呼勒湖', 33.073, 35.609, 700, 4000, 'w'],
    ['耶斯列平原', 32.60, 35.24, 900, 5000, 'r'], ['猶太曠野', 31.74, 35.40, 1300, 9000, 'r'], ['革尼撒勒平原', 32.858, 35.505, 6000, 40000, 'r'],
    ['聖殿山', 31.7797, 35.2351, 9000, 1e9, 'r'], ['上城', 31.7746, 35.2300, 9000, 1e9, 'r'], ['大衛城', 31.7738, 35.2358, 12000, 1e9, 'r'],
    ['橄欖山', 31.7800, 35.2447, 9000, 1e9, 'p'], ['汲淪谷', 31.7762, 35.2392, 12000, 1e9, 'w'], ['欣嫩子谷', 31.7690, 35.2296, 12000, 1e9, 'w']
  ];
  // 第一世紀耶路撒冷示意：城牆與聖殿平臺依考古復原的大致位置
  var CITY = {
    platform: [[31.7803, 35.2333], [31.7807, 35.2366], [31.7761, 35.2371], [31.7757, 35.2340]],
    temple: [[31.7783, 35.2349], [31.7784, 35.2359], [31.7776, 35.2360], [31.7775, 35.2350]],
    wall1: [[31.7767, 35.2338], [31.7768, 35.2312], [31.7766, 35.2279], [31.7738, 35.2274], [31.7716, 35.2277], [31.7703, 35.2292], [31.7700, 35.2320], [31.7697, 35.2351], [31.7708, 35.2360], [31.7735, 35.2367], [31.7761, 35.2371]],
    wall2: [[31.7768, 35.2312], [31.7780, 35.2312], [31.7795, 35.2314], [31.7816, 35.2304], [31.7812, 35.2325], [31.7803, 35.2333]],
    pool: [[31.7709, 35.2349], [31.7708, 35.2354], [31.7704, 35.2353], [31.7705, 35.2348]]
  };
  var BASIS = {
    text: ['經文有記', '福音書交代了起訖或途經地；中間走法依地形與古道推定'],
    terrain: ['依地形推定', '福音書未記走法，依古道、山口與最省力路徑推定'],
    tradition: ['地點屬傳統', '地點本身出於傳統或考證，仍有不同說法']
  };

  var decoded = null, images = {};
  var memory = {}; // 章號 -> 上次停留的站序

  function data() { return window.BIBLIA_JESUS_ROUTES; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function decode() {
    if (decoded) return decoded;
    decoded = data().routes.map(function (r) {
      var pts = [];
      r.segs.forEach(function (s) {
        var a = 0, b = 0;
        for (var i = 0; i < s.p.length; i += 2) {
          a += s.p[i]; b += s.p[i + 1];
          var p = { x: X(b / s.d), y: Y(a / s.d), boat: s.m === 'b' };
          var L = pts[pts.length - 1];
          if (L && Math.abs(L.x - p.x) < 1e-7 && Math.abs(L.y - p.y) < 1e-7) { L.boatNext = p.boat; continue; }
          pts.push(p);
        }
      });
      var cum = [0];
      for (var i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
      return { pts: pts, cum: cum, len: cum[cum.length - 1] || 0 };
    });
    return decoded;
  }

  function at(g, t) {
    var d = Math.max(0, Math.min(1, t)) * g.len, i = 1;
    if (g.pts.length < 2 || !g.len) return { x: g.pts[0] ? g.pts[0].x : 0, y: g.pts[0] ? g.pts[0].y : 0, i: 0, boat: false };
    while (i < g.cum.length - 1 && g.cum[i] < d) i++;
    var a = g.pts[i - 1], b = g.pts[i], f = (d - g.cum[i - 1]) / Math.max(1e-12, g.cum[i] - g.cum[i - 1]);
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, i: i, boat: b.boat };
  }

  function fmtKm(k) { return k === 0 ? '0 公尺' : k < 1 ? Math.max(10, Math.round(k * 100) * 10) + ' 公尺' : (k < 10 ? k.toFixed(1) : Math.round(k)) + ' 公里'; }
  function fmtTime(h) {
    if (h < 0.75) return '約 ' + Math.max(5, Math.round(h * 12) * 5) + ' 分鐘';
    if (h <= 9) return '約 ' + (h < 3 ? Math.round(h * 2) / 2 : Math.round(h)) + ' 小時';
    return '約 ' + Math.round(h / 8 + 0.2) + ' 天';
  }
  function elev(e) { return e < 0 ? '海平面下 ' + (-e) + ' 公尺' : '海拔 ' + e + ' 公尺'; }

  /* 剖面圖 */
  function profileSvg(r, W) {
    if (!r.prof || r.prof.length < 3) return '';
    var H = 132, L = 44, R = 12, T = 30, B = 20, p = r.prof;
    var lo = Math.min.apply(null, p), hi = Math.max.apply(null, p), span = Math.max(60, hi - lo);
    lo -= span * 0.06; hi = lo + span * 1.14;
    var px = function (t) { return L + t * (W - L - R); }, py = function (e) { return T + (1 - (e - lo) / (hi - lo)) * (H - T - B); };
    var line = p.map(function (e, i) { return (i ? 'L' : 'M') + px(i / (p.length - 1)).toFixed(1) + ' ' + py(e).toFixed(1); }).join('');
    var step = [10, 20, 50, 100, 200, 500, 1000].filter(function (s) { return span / s <= 4; })[0] || 1000;
    var grid = '';
    for (var g = Math.ceil(lo / step) * step; g <= hi; g += step) {
      grid += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + py(g).toFixed(1) + '" y2="' + py(g).toFixed(1) + '" class="jfm-pg' + (g === 0 ? ' sea' : '') + '"/><text x="' + (L - 6) + '" y="' + (py(g) + 3.5).toFixed(1) + '" text-anchor="end" class="jfm-pt">' + g + '</text>';
    }
    var lastX = -99, vias = '';
    (r.via || []).forEach(function (v) {
      var x = px(v[3]), w = v[0].length * 11;
      if (x - w / 2 < lastX + 8 || x + w / 2 > W - 2) return;
      lastX = x + w / 2;
      var i = Math.round(v[3] * (p.length - 1));
      vias += '<line x1="' + x.toFixed(1) + '" x2="' + x.toFixed(1) + '" y1="17" y2="' + py(p[i]).toFixed(1) + '" class="jfm-pv"/><text x="' + x.toFixed(1) + '" y="12" text-anchor="middle" class="jfm-pn">' + esc(v[0]) + '</text>';
    });
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="jfm-prof-svg" role="img" aria-label="' + esc('沿途高低剖面，最低 ' + Math.min.apply(null, p) + ' 公尺，最高 ' + Math.max.apply(null, p) + ' 公尺') + '">' +
      grid + '<path d="' + line + 'L' + px(1) + ' ' + (H - B) + 'L' + L + ' ' + (H - B) + 'Z" class="jfm-pa"/><path d="' + line + '" class="jfm-pl"/>' + vias +
      '<text x="' + L + '" y="' + (H - 5) + '" class="jfm-pt">0</text><text x="' + (W - R) + '" y="' + (H - 5) + '" text-anchor="end" class="jfm-pt">' + esc(fmtKm(r.km)) + '</text>' +
      '<g class="jfm-pc" data-l="' + L + '" data-w="' + (W - L - R) + '"><line y1="' + T + '" y2="' + (H - B) + '"/><circle r="4.5"/></g></svg>';
  }

  /* 靜態骨架：先於繫結輸出，沒有 canvas 的環境也能讀到完整行程 */
  function html(chap) {
    var d = data();
    if (!d) return '';
    var st = d.stops.filter(function (s) { return s.chap === chap; });
    if (!st.length) return '';
    var rs = st.map(function (s) { return d.routes[s.n - 1]; });
    var km = rs.reduce(function (a, r) { return a + r.km; }, 0), up = rs.reduce(function (a, r) { return a + r.up; }, 0);
    return '<section class="jfm" data-jfm-chap="' + chap + '" aria-label="本章行程地圖">' +
      '<header class="jfm-head"><h4>本章行程</h4><p>' + st.length + ' 站，沿路約 ' + esc(fmtKm(km)) + '，累計爬升約 ' + Math.round(up / 10) * 10 + ' 公尺</p></header>' +
      '<div class="jfm-grid"><div class="jfm-main">' +
        '<div class="jfm-stage"><canvas tabindex="0" aria-label="行程地圖，可拖曳與縮放；左右方向鍵切換站點，0 看全章路線"></canvas>' +
          '<div class="jfm-hud" aria-hidden="true"></div>' +
          '<div class="jfm-zoom"><button type="button" data-jfm="in" aria-label="放大">＋</button><button type="button" data-jfm="out" aria-label="縮小">－</button><button type="button" class="jfm-pan" data-jfm="pan" aria-pressed="false" aria-label="單指拖曳地圖">拖曳</button></div>' +
        '</div>' +
        '<div class="jfm-bar"><button type="button" class="jfm-btn" data-jfm="prev">上一站</button>' +
          '<button type="button" class="jfm-btn jfm-play" data-jfm="play">沿路行走</button>' +
          '<button type="button" class="jfm-btn" data-jfm="next">下一站</button>' +
          '<button type="button" class="jfm-btn jfm-all" data-jfm="all">看全章路線</button></div>' +
        '<div class="jfm-prof"></div></div>' +
      '<div class="jfm-panel" aria-live="polite"></div></div>' +
      '<ol class="jfm-stops">' + st.map(function (s, i) {
        return '<li><button type="button" data-jfm-stop="' + s.n + '"><i>' + (i + 1) + '</i><span>' + esc(s.name) + (s.tent ? '<em title="地點屬傳統或考證">（位置待考）</em>' : '') + '</span><small>' + esc(d.routes[s.n - 1].road) + '</small></button></li>';
      }).join('') + '</ol>' +
      '<p class="jfm-src">' + (chap === 4 ? '約翰福音 5:1 上耶路撒冷過節的一趟，福音書沒有交代前後行程，圖上未畫出。' : '') +
        '實線為步行，虛線為乘船。路線以古道節點配合 NASA SRTM 高程算出最省力的走法，是合理的推定，不是逐步實錄；里程與時數為估計值。' +
        (chap >= 9 && chap <= 11 ? '城牆與聖殿平臺依考古復原示意。' : '') + '</p></section>';
  }

  function panelHtml(n, first, opts) {
    var d = data(), s = d.stops[n - 1], r = d.routes[n - 1], prev = n > 1 ? d.stops[n - 2] : null;
    var from = r.from || (prev && prev.name), same = r.km < 0.05, b = BASIS[r.basis];
    var ratio = r.airKm > 1 && r.km / r.airKm >= 1.08 ? '<div><dt>直線距離</dt><dd>' + esc(fmtKm(r.airKm)) + '</dd></div>' : '';
    var ev = opts.eventFor ? opts.eventFor(s) : null;
    return '<p class="jfm-where"><span>第 ' + (n - first + 1) + ' 站</span>' + esc(s.date || '') + '</p>' +
      '<h5>' + esc(s.full) + '</h5><p class="jfm-elev">' + esc(elev(s.elev)) + '</p>' +
      '<p class="jfm-event">' + esc(s.event) + '</p>' +
      '<div class="jfm-links"><button type="button" class="jf-ref-chip ref-scripture-jump" data-ref="' + esc(s.ref) + '">' + esc(s.ref) + '</button>' +
        (ev ? '<a href="#' + esc(ev.id) + '" data-jfm-event="' + esc(ev.id) + '">讀這段事蹟</a>' : '') + '</div>' +
      '<div class="jfm-route"><h6>' + (same ? esc(r.road) : esc(from) + ' → ' + esc(s.name) + '：' + esc(r.road)) + '</h6>' +
      (same ? '' : '<dl><div><dt>沿路</dt><dd>' + esc(fmtKm(r.km)) + (r.boatKm > 0.5 ? '<small>（乘船 ' + esc(fmtKm(r.boatKm)) + '）</small>' : '') + '</dd></div>' + ratio +
        '<div><dt>爬升／下降</dt><dd>' + r.up + '／' + r.down + ' 公尺</dd></div><div><dt>路程</dt><dd>' + esc(fmtTime(r.hours)) + '</dd></div></dl>') +
      '<p>' + esc(r.note) + '</p>' + (r.alt ? '<p class="jfm-alt"><b>另一種可能</b>' + esc(r.alt) + '</p>' : '') +
      '<p class="jfm-basis" title="' + esc(b[1]) + '"><b class="' + r.basis + '">' + b[0] + '</b>' + esc(b[1]) + '</p></div>';
  }

  function mount(root, opts) {
    opts = opts || {};
    var box = root && root.querySelector ? root.querySelector('.jfm') : null;
    var canvas = box && box.querySelector('canvas');
    if (!canvas || !canvas.getContext || !data()) return null;
    var ctx = canvas.getContext('2d'), geo = decode(), d = data();
    var chap = +box.getAttribute('data-jfm-chap');
    var list = d.stops.filter(function (s) { return s.chap === chap; });
    var first = list[0].n, last = list[list.length - 1].n;
    var cur = Math.max(first, Math.min(last, opts.stop || memory[chap] || first));
    var t = 1, playing = false, overview = !opts.stop && !memory[chap], raf = 0, dead = false;
    var W = 0, H = 0, dpr = 1, cam = null, target = null, camFrom = null, camStart = 0, phase = null, phaseStart = 0;
    var hits = [], font = 'sans-serif', profW = 0;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var hud = box.querySelector('.jfm-hud'), panel = box.querySelector('.jfm-panel'), prof = box.querySelector('.jfm-prof'), playBtn = box.querySelector('.jfm-play'), allBtn = box.querySelector('.jfm-all');

    function dark() { var c = document.documentElement.classList; return c.contains('dark') || c.contains('oled'); }
    function q(cls) { return box.querySelector(cls); }

    function image(m) {
      var r = images[m.id];
      if (!r) {
        r = images[m.id] = { img: new Image(), ok: false, t: 0, cbs: [] };
        r.img.onload = function () { r.ok = true; r.t = performance.now(); r.cbs.forEach(function (f) { f(); }); r.cbs = []; };
        r.img.onerror = function () { delete images[m.id]; };
        r.img.src = DIR + m.id + '.jpg?v=' + ASSET_V;
      }
      if (!r.ok && r.cbs.indexOf(request) < 0) r.cbs.push(request);
      return r;
    }

    function fit(ns) {
      var b = [1e9, 1e9, -1e9, -1e9];
      ns.forEach(function (n) {
        geo[n - 1].pts.forEach(function (p) { b[0] = Math.min(b[0], p.x); b[1] = Math.min(b[1], p.y); b[2] = Math.max(b[2], p.x); b[3] = Math.max(b[3], p.y); });
        var s = d.stops[n - 1], x = X(s.lon), y = Y(s.lat);
        b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y);
      });
      var padX = Math.min(90, W * 0.14), padT = 62, padB = 46;
      var k = Math.min((W - padX * 2) / Math.max(1e-5, b[2] - b[0]), (H - padT - padB) / Math.max(1e-5, b[3] - b[1]), 62000);
      return clampCam({ x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2 - (padT - padB) / 2 / k, k: k });
    }
    function clampCam(c) {
      var kmin = Math.max(W / (WORLD.x1 - WORLD.x0), H / (WORLD.y1 - WORLD.y0));
      var k = Math.max(kmin, Math.min(90000, c.k)), hw = W / 2 / k, hh = H / 2 / k;
      return { k: k, x: Math.max(WORLD.x0 + hw, Math.min(WORLD.x1 - hw, c.x)), y: Math.max(WORLD.y0 + hh, Math.min(WORLD.y1 - hh, c.y)) };
    }
    function chapterView() { return fit(list.length > 1 ? list.slice(1).map(function (s) { return s.n; }).concat(geo[first - 1].len * KM < 160 ? [first] : []) : [first]); }
    function go(c, now) {
      if (!cam || reduce || now) { cam = c; target = null; } else { camFrom = cam; target = c; camStart = performance.now(); }
      request();
    }

    function sx(x) { return (x - cam.x) * cam.k + W / 2; }
    function sy(y) { return (y - cam.y) * cam.k + H / 2; }

    function drawMaps(now) {
      var need = false;
      MAPS.forEach(function (m, i) {
        var x0 = sx(X(m.b[1])), x1 = sx(X(m.b[3])), y0 = sy(Y(m.b[2])), y1 = sy(Y(m.b[0]));
        if (x1 < 0 || y1 < 0 || x0 > W || y0 > H) return;
        var own = m.w / (X(m.b[3]) - X(m.b[1]));
        var show = i === 0 ? 1 : Math.max(0, Math.min(1, (cam.k / own - 0.16) / 0.12)); // 細圖在夠近時才淡入
        if (!show) return;
        var r = image(m);
        if (!r.ok) return;
        var fade = reduce ? 1 : Math.min(1, (now - r.t) / 350);
        if (fade < 1) need = true;
        ctx.globalAlpha = show * fade;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(r.img, x0, y0, x1 - x0, y1 - y0);
      });
      ctx.globalAlpha = 1;
      if (dark()) { ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = '#8a90a0'; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'source-over'; }
      return need;
    }

    function poly(pts, close) { ctx.beginPath(); pts.forEach(function (p, i) { var x = sx(X(p[1])), y = sy(Y(p[0])); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); if (close) ctx.closePath(); }

    function drawRiver() {
      ctx.strokeStyle = dark() ? '#7fa9bb' : '#6f9fb2'; ctx.lineWidth = Math.max(1.2, Math.min(3, cam.k / 700)); ctx.lineJoin = 'round';
      d.jordan.forEach(function (f) {
        var a = 0, b = 0; ctx.beginPath();
        for (var i = 0; i < f.length; i += 2) { a += f[i]; b += f[i + 1]; var x = sx(X(b / 1e4)), y = sy(Y(a / 1e4)); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
        ctx.stroke();
      });
    }
    function drawCity() {
      var al = Math.max(0, Math.min(1, (cam.k - 5000) / 5000));
      if (!al) return;
      var dk = dark();
      ctx.globalAlpha = al;
      poly(CITY.platform, true); ctx.fillStyle = dk ? 'rgba(226,210,176,.30)' : 'rgba(255,250,236,.72)'; ctx.fill(); ctx.strokeStyle = dk ? '#d8c49c' : '#7a6244'; ctx.lineWidth = 2; ctx.stroke();
      poly(CITY.temple, true); ctx.fillStyle = dk ? 'rgba(232,206,150,.75)' : 'rgba(196,158,92,.75)'; ctx.fill();
      ctx.lineWidth = 2.4; ctx.lineJoin = 'round'; [CITY.wall1, CITY.wall2].forEach(function (w) { poly(w); ctx.stroke(); });
      poly(CITY.pool, true); ctx.fillStyle = '#7ba6b8'; ctx.fill();
      ctx.globalAlpha = 1;
    }

    /* 畫一段路，a–b 為起訖比例 */
    function trace(g, a, b, boat) {
      if (!g.len || b <= a) return;
      var A = at(g, a), B = at(g, b);
      ctx.beginPath(); var pen = false;
      function seg(p, r, isBoat) { if (isBoat !== boat) { pen = false; return; } if (!pen) { ctx.moveTo(sx(p.x), sy(p.y)); pen = true; } ctx.lineTo(sx(r.x), sy(r.y)); }
      var prev = A;
      for (var i = A.i; i < B.i; i++) { seg(prev, g.pts[i], g.pts[i].boat); prev = g.pts[i]; }
      seg(prev, B, g.pts[B.i].boat);
      ctx.stroke();
    }
    function stroke(g, a, b, col, w, casing, alpha) {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.globalAlpha = alpha == null ? 1 : alpha;
      if (casing) { ctx.setLineDash([]); ctx.strokeStyle = casing; ctx.lineWidth = w + 3.4; trace(g, a, b, false); }
      ctx.strokeStyle = col; ctx.lineWidth = w; ctx.setLineDash([]); trace(g, a, b, false);
      if (casing) { ctx.strokeStyle = casing; ctx.lineWidth = w + 2.4; ctx.setLineDash([1, w * 2.7]); trace(g, a, b, true); ctx.strokeStyle = col; }
      ctx.lineWidth = w; ctx.setLineDash([1, w * 2.7]); trace(g, a, b, true); ctx.setLineDash([]); ctx.globalAlpha = 1;
    }

    var boxes;
    function free(b) { for (var i = 0; i < boxes.length; i++) { var o = boxes[i]; if (b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]) return false; } return b[0] > 2 && b[2] < W - 2 && b[1] > 2 && b[3] < H - 2; }
    function label(text, x, y, size, weight, col, halo, r, force) {
      ctx.font = weight + ' ' + size + 'px ' + font;
      var w = ctx.measureText(text).width, h = size * 1.25;
      var spots = [[x + r, y - h / 2], [x - r - w, y - h / 2], [x - w / 2, y - r - h], [x - w / 2, y + r], [x + r * 0.7, y - r - h * 0.7], [x - r * 0.7 - w, y - r - h * 0.7], [x + r * 0.7, y + r * 0.6], [x - r * 0.7 - w, y + r * 0.6]];
      var pick = null;
      for (var i = 0; i < spots.length && !pick; i++) { var b = [spots[i][0] - 2, spots[i][1] - 1, spots[i][0] + w + 2, spots[i][1] + h + 1]; if (free(b)) pick = b; }
      if (!pick) { if (!force) return false; pick = [Math.max(4, Math.min(W - w - 6, spots[0][0])), spots[0][1], 0, 0]; pick[2] = pick[0] + w + 4; pick[3] = pick[1] + h + 2; }
      boxes.push(pick);
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.strokeStyle = halo; ctx.lineWidth = Math.max(3, size * 0.3); ctx.strokeText(text, pick[0] + 2, pick[1] + 1 + h / 2);
      ctx.fillStyle = col; ctx.fillText(text, pick[0] + 2, pick[1] + 1 + h / 2);
      return true;
    }

    function draw(now) {
      var dk = dark(), more = false;
      if (target) {
        var u = Math.min(1, (now - camStart) / 850), e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
        var k = Math.exp(Math.log(camFrom.k) + (Math.log(target.k) - Math.log(camFrom.k)) * e);
        // 平移隨縮放同步，避免畫面亂飄
        var f = Math.abs(target.k - camFrom.k) < 1e-6 ? e : (1 / camFrom.k - 1 / k) / (1 / camFrom.k - 1 / target.k);
        cam = clampCam({ k: k, x: camFrom.x + (target.x - camFrom.x) * f, y: camFrom.y + (target.y - camFrom.y) * f });
        if (u >= 1) { cam = target; target = null; } else more = true;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = dk ? '#38464f' : '#7aa0ac'; ctx.fillRect(0, 0, W, H);
      if (drawMaps(now)) more = true;
      drawRiver(); drawCity();

      var red = dk ? '#ff8f7d' : '#a3211c', casing = dk ? 'rgba(18,20,26,.85)' : 'rgba(255,251,240,.95)', ink = dk ? '#f4ead6' : '#33261a', halo = dk ? 'rgba(16,18,24,.88)' : 'rgba(255,250,238,.92)', past = dk ? '#d9b27c' : '#8a5a2b';
      list.forEach(function (s) {
        if (s.n === cur && !overview) return;
        var g = geo[s.n - 1];
        if (overview) stroke(g, 0, 1, past, 2.6, casing);
        else stroke(g, 0, 1, past, 2, null, s.n < cur ? 0.75 : 0.34);
      });
      boxes = []; hits = [];
      var g0 = geo[cur - 1], r0 = d.routes[cur - 1];
      if (!overview) { stroke(g0, 0, 1, red, 2, casing, 0.5); stroke(g0, 0, t, red, 3.6, casing); }

      // 站點
      var marks = list.map(function (s, i) { return { s: s, i: i + 1, x: sx(X(s.lon)), y: sy(Y(s.lat)), on: s.n === cur && !overview }; });
      var start = !overview && g0.pts[0] ? { x: sx(g0.pts[0].x), y: sy(g0.pts[0].y) } : null;
      marks.forEach(function (m) { boxes.push([m.x - 11, m.y - 11, m.x + 11, m.y + 11]); });
      boxes.push([8, H - 38, 24 + W * 0.18, H - 6]); // 比例尺
      if (!overview) (r0.via || []).forEach(function (v) { var x = sx(X(v[2])), y = sy(Y(v[1])); boxes.push([x - 5, y - 5, x + 5, y + 5]); });
      if (start) {
        ctx.beginPath(); ctx.arc(start.x, start.y, 5, 0, 7); ctx.fillStyle = casing; ctx.fill(); ctx.strokeStyle = red; ctx.lineWidth = 2; ctx.stroke();
      }
      marks.slice().sort(function (a, b) { return a.on - b.on; }).forEach(function (m) {
        var rad = m.on ? 11.5 : 9.5;
        ctx.beginPath(); ctx.arc(m.x, m.y, rad, 0, 7); ctx.fillStyle = m.on ? red : past; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = casing; ctx.stroke();
        ctx.fillStyle = dk ? '#17191f' : '#fffaf0'; ctx.font = '700 ' + (m.on ? 12 : 10.5) + 'px ' + font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(m.i, m.x, m.y + 0.5);
        hits.push([m.x, m.y, m.s.n]);
      });
      var small = W < 520 ? 12.5 : 13.5, names = {};
      marks.slice().sort(function (a, b) { return b.on - a.on; }).forEach(function (m) {
        var id = m.s.name + Math.round(m.x / 30) + ',' + Math.round(m.y / 30);
        if (names[id] || m.x < 0 || m.y < 0 || m.x > W || m.y > H) return; names[id] = 1;
        label(m.s.name, m.x, m.y, m.on ? small + 2.5 : small, m.on ? 800 : 700, m.on ? red : ink, halo, 14, m.on);
      });
      if (start) {
        var fromName = r0.from || (cur > 1 && d.stops[cur - 2].name);
        if (fromName) label(fromName, start.x, start.y, small, 700, ink, halo, 9);
      }
      // 途經地
      if (!overview) (r0.via || []).forEach(function (v) {
        var x = sx(X(v[2])), y = sy(Y(v[1])), done = t >= v[3];
        ctx.beginPath(); ctx.arc(x, y, 3.2, 0, 7); ctx.fillStyle = done ? red : casing; ctx.fill(); ctx.lineWidth = 1.4; ctx.strokeStyle = done ? casing : red; ctx.stroke();
        label(v[0], x, y, small - 1.5, 600, ink, halo, 7);
      });
      // 大區名稱
      AREAS.forEach(function (a) {
        if (cam.k < a[3] || cam.k > a[4]) return;
        var x = sx(X(a[2])), y = sy(Y(a[1])), sz = a[5] === 'p' ? 12 : 14, txt = a[5] === 'p' ? '▲ ' + a[0] : a[0].split('').join('\u2009');
        ctx.font = '600 ' + sz + 'px ' + font; var w = ctx.measureText(txt).width;
        if (!free([x - w / 2 - 4, y - 10, x + w / 2 + 4, y + 10])) return;
        boxes.push([x - w / 2 - 4, y - 10, x + w / 2 + 4, y + 10]);
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.globalAlpha = 0.86;
        if (a[5] !== 'w') { ctx.strokeStyle = halo; ctx.lineWidth = 2.5; ctx.globalAlpha = 0.55; ctx.strokeText(txt, x, y); ctx.globalAlpha = 0.86; }
        ctx.fillStyle = a[5] === 'w' ? (dk ? '#c3dbe4' : '#234f61') : (dk ? '#d9cdb4' : '#6b563c'); ctx.fillText(txt, x, y); ctx.globalAlpha = 1;
      });
      // 行走者
      if (!overview && (t < 1 || playing) && g0.len) {
        var p = at(g0, t), x = sx(p.x), y = sy(p.y), pulse = 0.5 + 0.5 * Math.sin(now / 260);
        ctx.beginPath(); ctx.arc(x, y, 13 + pulse * 4, 0, 7); ctx.fillStyle = dk ? 'rgba(255,190,140,.26)' : 'rgba(163,33,28,.18)'; ctx.fill();
        ctx.beginPath(); ctx.arc(x, y, 7.5, 0, 7); ctx.fillStyle = '#fffaf0'; ctx.fill(); ctx.lineWidth = 3.4; ctx.strokeStyle = red; ctx.stroke();
      }
      // 比例尺
      var goal = W * 0.18 / cam.k * KM, nice = [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50].filter(function (v) { return v <= goal; }).pop() || 0.05, bw = nice / KM * cam.k;
      ctx.strokeStyle = halo; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(14, H - 16); ctx.lineTo(14 + bw, H - 16); ctx.stroke(); ctx.strokeStyle = ink; ctx.lineWidth = 2; ctx.stroke();
      ctx.font = '600 11.5px ' + font; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.lineWidth = 3; ctx.strokeStyle = halo;
      var bt = nice < 1 ? nice * 1000 + ' 公尺' : nice + ' 公里'; ctx.strokeText(bt, 14, H - 23); ctx.fillStyle = ink; ctx.fillText(bt, 14, H - 23);
      return more;
    }

    function hudText() {
      var r = d.routes[cur - 1], s = d.stops[cur - 1];
      if (overview) { hud.textContent = '全章路線'; return; }
      if (t >= 1 || !geo[cur - 1].len) { hud.textContent = s.name + '，' + elev(s.elev); return; }
      var passed = null; (r.via || []).forEach(function (v) { if (t >= v[3]) passed = v[0]; });
      var e = r.prof.length ? r.prof[Math.round(t * (r.prof.length - 1))] : s.elev;
      hud.textContent = (at(geo[cur - 1], t).boat ? '乘船' : passed ? '過' + passed : '出發') + '，已行 ' + fmtKm(r.km * t) + '，' + elev(e);
    }
    // Keep the native slider outside the SVG so resizing never drops keyboard focus.
    var seek = document.createElement('input');
    seek.type = 'range'; seek.min = 0; seek.max = 1000;
    seek.className = 'jfm-seek'; seek.setAttribute('aria-label', '沿高程剖面移動');
    var scrub = document.createElement('label');
    scrub.className = 'jfm-scrub'; scrub.append('拖動查看沿途高度', seek);
    prof.after(scrub);
    function seekTo(f) {
      if (overview || !geo[cur - 1].len) return;
      playing = false; phase = null; t = Math.max(0, Math.min(1, f));
      playBtn.textContent = t < 1 ? '繼續行走' : '沿路行走';
      playBtn.setAttribute('aria-pressed', 'false');
      hudText(); cursor(); request();
    }
    seek.addEventListener('input', function () { seekTo(seek.valueAsNumber / 1000); });
    prof.addEventListener('click', function (event) {
      var svg = q('.jfm-prof-svg'), c = q('.jfm-pc');
      if (!svg || !c || overview) return;
      var rect = svg.getBoundingClientRect();
      seekTo(((event.clientX - rect.left) * svg.viewBox.baseVal.width / rect.width - Number(c.dataset.l)) / Number(c.dataset.w));
    });
    function cursor() {
      seek.value = Math.round(t * 1000);
      seek.setAttribute('aria-valuetext', hud.textContent);
      var c = q('.jfm-pc'), r = d.routes[cur - 1]; if (!c) return;
      c.style.display = overview ? 'none' : '';
      var l = +c.getAttribute('data-l'), w = +c.getAttribute('data-w'), path = q('.jfm-pl').getAttribute('d').split(/[ML]/).slice(1);
      var i = Math.round(t * (path.length - 1)), xy = path[i].split(' ');
      c.firstChild.setAttribute('x1', l + t * w); c.firstChild.setAttribute('x2', l + t * w); c.lastChild.setAttribute('cx', l + t * w); c.lastChild.setAttribute('cy', xy[1]);
      void r;
    }

    function frame(now) {
      raf = 0;
      if (dead || !document.contains(canvas)) { dead = true; cleanup(); return; }
      var more = false;
      if (playing) {
        more = true;
        var g = geo[cur - 1], km = d.routes[cur - 1].km;
        if (phase === 'fly' && now - phaseStart > (reduce ? 0 : 950)) { phase = 'walk'; phaseStart = now; }
        else if (phase === 'walk') {
          var dur = !g.len || reduce ? 1 : Math.min(11000, 2600 + km * 45);
          t = Math.min(1, (now - phaseStart) / dur); hudText(); cursor();
          if (t >= 1) { phase = 'rest'; phaseStart = now; }
        } else if (phase === 'rest' && now - phaseStart > 2200) {
          if (cur < last) { cur++; begin(); } else stop();
        }
      }
      if (draw(now)) more = true;
      if (more) request();
    }
    function request() { if (!raf && !dead) raf = window.requestAnimationFrame(frame); }

    function syncUi() {
      memory[chap] = overview ? 0 : cur;
      box.querySelectorAll('[data-jfm-stop]').forEach(function (b) {
        var on = +b.getAttribute('data-jfm-stop') === cur && !overview; b.classList.toggle('active', on); b.setAttribute('aria-current', on ? 'step' : 'false');
        if (on) { var ol = b.closest('ol'); if (ol.scrollWidth > ol.clientWidth) ol.scrollTo({ left: b.parentNode.offsetLeft - ol.offsetLeft - ol.clientWidth / 2 + b.offsetWidth / 2, behavior: reduce ? 'auto' : 'smooth' }); }
      });
      panel.innerHTML = panelHtml(cur, first, opts); panel.scrollTop = 0;
      profW = Math.max(300, Math.min(960, Math.round(prof.clientWidth - 24) || 760));
      var pr = profileSvg(d.routes[cur - 1], profW);
      scrub.hidden = overview || !pr || !geo[cur - 1].len;
      prof.innerHTML = pr || '<p>這一段路很短，沒有明顯的高低起伏。</p>';
      box.classList.toggle('is-overview', overview);
      allBtn.disabled = overview;
      q('[data-jfm="prev"]').disabled = cur <= first && !overview; q('[data-jfm="next"]').disabled = cur >= last && !overview;
      playBtn.textContent = playing ? '暫停' : !overview && t < 1 ? '繼續行走' : '沿路行走'; playBtn.setAttribute('aria-pressed', playing);
      if (opts.onLinks) opts.onLinks(panel);
      hudText(); if (pr) cursor();
    }
    function begin() { overview = false; t = 0; phase = 'fly'; phaseStart = performance.now(); go(fit([cur])); syncUi(); request(); }
    function stop() { playing = false; phase = null; syncUi(); request(); }
    function show(n) { playing = false; overview = false; cur = Math.max(first, Math.min(last, n)); t = 1; phase = null; go(fit([cur])); syncUi(); }
    function all() { playing = false; overview = true; t = 1; go(chapterView()); syncUi(); }

    box.addEventListener('click', function (e) {
      var el = e.target.closest ? e.target.closest('[data-jfm],[data-jfm-stop],[data-jfm-event]') : null; if (!el) return;
      var a = el.getAttribute('data-jfm');
      if (el.hasAttribute('data-jfm-stop')) show(+el.getAttribute('data-jfm-stop'));
      else if (el.hasAttribute('data-jfm-event')) { e.preventDefault(); var tgt = document.getElementById(el.getAttribute('data-jfm-event')); if (tgt) tgt.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }); }
      else if (a === 'play') {
        if (playing) { stop(); return; }
        playing = true;
        if (!overview && t < 1) { phase = 'walk'; phaseStart = performance.now() - t * Math.min(11000, 2600 + d.routes[cur - 1].km * 45); syncUi(); request(); }
        else { if (!overview && t >= 1 && cur === last) cur = first; begin(); }
      } else if (a === 'prev') show(overview ? first : cur - 1);
      else if (a === 'next') show(overview ? first : cur + 1);
      else if (a === 'all') all();
      else if (a === 'pan') {
        var enabled = el.getAttribute('aria-pressed') !== 'true';
        el.setAttribute('aria-pressed', String(enabled));
        el.textContent = enabled ? '完成' : '拖曳';
        canvas.style.touchAction = enabled ? 'none' : '';
      }
      else if (a === 'in' || a === 'out') zoom(a === 'in' ? 1.6 : 1 / 1.6, W / 2, H / 2, true);
    });
    canvas.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '0') { e.preventDefault(); all(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); show(overview ? first : cur + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); show(overview ? first : cur - 1); }
      else if (e.key === '+' || e.key === '=') zoom(1.4, W / 2, H / 2, true); else if (e.key === '-') zoom(1 / 1.4, W / 2, H / 2, true);
      else if (e.key === ' ') { e.preventDefault(); playBtn.click(); }
    });

    function zoom(f, px, py, ease) {
      var c = target || cam, k = c.k * f, wx = (px - W / 2) / c.k + c.x, wy = (py - H / 2) / c.k + c.y;
      var n = clampCam({ k: k, x: 0, y: 0 }); k = n.k;
      go(clampCam({ k: k, x: wx - (px - W / 2) / k, y: wy - (py - H / 2) / k }), !ease);
    }
    // 滑鼠拖曳移動；觸控以雙指移動與縮放，單指保留給頁面捲動
    var ptr = {}, moved = 0;
    canvas.addEventListener('pointerdown', function (e) { ptr[e.pointerId] = [e.offsetX, e.offsetY]; moved = 0; if (e.pointerType === 'mouse') canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', function (e) {
      var p = ptr[e.pointerId], ids = Object.keys(ptr);
      if (!p) { canvas.style.cursor = near(e.offsetX, e.offsetY) ? 'pointer' : 'grab'; return; }
      var dx = e.offsetX - p[0], dy = e.offsetY - p[1];
      if (ids.length === 1 && (e.pointerType !== 'touch' || canvas.style.touchAction === 'none')) { moved += Math.abs(dx) + Math.abs(dy); if (moved > 3) { target = null; cam = clampCam({ k: cam.k, x: cam.x - dx / cam.k, y: cam.y - dy / cam.k }); request(); } }
      ptr[e.pointerId] = [e.offsetX, e.offsetY];
    });
    var pinch = null;
    canvas.addEventListener('touchstart', function (e) { if (e.touches.length === 2) pinch = info(e); }, { passive: true });
    canvas.addEventListener('touchmove', function (e) {
      if (e.touches.length !== 2 || !pinch) return; e.preventDefault(); moved = 99;
      var n = info(e); target = null; cam = clampCam({ k: cam.k, x: cam.x - (n.x - pinch.x) / cam.k, y: cam.y - (n.y - pinch.y) / cam.k }); zoom(n.d / pinch.d, n.x, n.y); pinch = n;
    }, { passive: false });
    canvas.addEventListener('touchend', function (e) { if (e.touches.length < 2) pinch = null; });
    function info(e) { var r = canvas.getBoundingClientRect(), a = e.touches[0], b = e.touches[1]; return { x: (a.clientX + b.clientX) / 2 - r.left, y: (a.clientY + b.clientY) / 2 - r.top, d: Math.max(20, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)) }; }
    function near(x, y) { var best = null, bd = 20; hits.forEach(function (h) { var v = Math.hypot(h[0] - x, h[1] - y); if (v < bd) { bd = v; best = h[2]; } }); return best; }
    function up(e) { if (ptr[e.pointerId] && moved < 6 && e.type === 'pointerup') { var n = near(e.offsetX, e.offsetY); if (n) show(n); } delete ptr[e.pointerId]; }
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    // 滾輪留給頁面；按住 Ctrl／⌘ 或觸控板捏合才縮放
    canvas.addEventListener('wheel', function (e) { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.004), e.offsetX, e.offsetY); }, { passive: false });
    canvas.addEventListener('dblclick', function (e) { zoom(2, e.offsetX, e.offsetY, true); });

    function size() {
      var r = canvas.parentNode.getBoundingClientRect(); if (!r.width || !r.height) return;
      var firstTime = !W, wOld = W;
      W = r.width; H = r.height; dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      font = window.getComputedStyle(box).fontFamily || font;
      if (firstTime || Math.abs(wOld - W) > 40) go(overview ? chapterView() : fit([cur]), true); else { cam = clampCam(cam); }
      if (profW && Math.abs(prof.clientWidth - 24 - profW) > 40) syncUi();
      draw(performance.now()); request();
    }
    var ro = window.ResizeObserver ? new window.ResizeObserver(size) : null; if (ro) ro.observe(canvas.parentNode); else window.addEventListener('resize', size);
    var mo = window.MutationObserver ? new window.MutationObserver(request) : null; if (mo) mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    function cleanup() { dead = true; if (raf) window.cancelAnimationFrame(raf); if (ro) ro.disconnect(); if (mo) mo.disconnect(); }

    size(); syncUi();
    return { show: function (n) { show(n); box.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }); }, destroy: cleanup };
  }

  window.BibliaFootstepsMap = { html: html, mount: mount, fmtKm: fmtKm };
})(window);
