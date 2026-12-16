/* Biblia — 聖經地理與 3D 地形圖集互動渲染引擎 (Geography & 3D SRTM DEM Atlas Renderer)
 * 零外部依賴、支援和風五大深淺主題、行動裝置觸控旋轉與桌面端雙欄研經台聯動：
 *  1. 創世記至啟示錄 36 大必讀地理場景（地形地質、氣候水文、地圖解經、救贖神學）
 *  2. 四圖層自由切換：NASA SRTM 等高暈渲地形圖 / NASA 真實衛星圖 / 互動式 3D 立體地形模型 (DEM) / 公有領域古地圖與太空實拍
 *  3. 真實 SRTM 海拔縱橫剖面圖 (SVG Cross-Section Profiler)
 *  4. 3D 地形建模資源中心：即時匯出 Wavefront .OBJ 3D 網格模型與下載 16-bit/8-bit Heightmap 位移高程圖
 */
(function (window) {
  'use strict';

  var state = {
    subTab: 'scenes',        // 'scenes' | 'framework' | 'routes_places' | 'dem_lab'
    eraFilter: 'all',
    sceneId: 'sc01',
    layerMode: 'topo',       // 'topo' | 'sat' | '3d' | 'archival'
    searchQuery: '',
    // 3D Viewer 互動狀態
    yaw: -0.58,
    pitch: 0.62,
    exag: 3.2,
    shader: 'hypso',         // 'hypso' | 'wire' | 'gray'
    activeRegion3D: 'judea_deadsea'
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function fmtElev(m) {
    if (m == null || isNaN(m)) return '';
    return (m > 0 ? '+' + m : String(m)) + 'm';
  }

  function getAtlas() { return window.BIBLIA_GEOGRAPHY_ATLAS || null; }
  function getDem() { return window.BIBLIA_GEO_DEM || null; }

  function findScene(id) {
    var atlas = getAtlas();
    if (!atlas || !atlas.scenes) return null;
    for (var i = 0; i < atlas.scenes.length; i++) {
      if (atlas.scenes[i].id === id) return atlas.scenes[i];
    }
    return atlas.scenes[0] || null;
  }

  function findArchival(id) {
    var dem = getDem();
    if (!dem || !dem.archivalMaps) return null;
    for (var i = 0; i < dem.archivalMaps.length; i++) {
      if (dem.archivalMaps[i].id === id) return dem.archivalMaps[i];
    }
    return dem.archivalMaps[0] || null;
  }

  function findTransect(id) {
    var dem = getDem();
    if (!dem || !dem.transects || !id) return null;
    for (var i = 0; i < dem.transects.length; i++) {
      if (dem.transects[i].id === id) return dem.transects[i];
    }
    return null;
  }

  /* ---------- 經緯對齊疊層 SVG（疊加於 NASA 衛星圖與 SRTM 地形圖之上，1:1 像素長寬比無變形） ---------- */
  function buildGeoOverlaySvg(scene, region) {
    if (!scene || !region || !region.bbox) return '';
    var minLat = region.bbox[0], minLon = region.bbox[1], maxLat = region.bbox[2], maxLon = region.bbox[3];
    var W = region.imgW || 680;
    var H = region.imgH || 560;

    function projX(lon) { return ((lon - minLon) / (maxLon - minLon)) * W; }
    function projY(lat) { return ((maxLat - lat) / (maxLat - minLat)) * H; }
    function inBox(lat, lon) {
      return lat >= minLat && lat <= maxLat && lon >= minLon && lon <= maxLon;
    }

    var svg = '<svg class="ga-overlay-svg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet" aria-label="地標與動線疊層">';
    svg += '<defs>' +
      '<filter id="gaPinShadow" x="-30%" y="-30%" width="160%" height="160%">' +
        '<feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="#000" flood-opacity="0.65"/>' +
      '</filter>' +
    '</defs>';

    // 繪製路線折線
    if (scene.pathCoords && scene.pathCoords.length > 1) {
      var pts = scene.pathCoords.filter(function (p) { return inBox(p[0], p[1]); }).map(function (p) {
        return projX(p[1]).toFixed(1) + ',' + projY(p[0]).toFixed(1);
      }).join(' ');
      if (pts) {
        svg += '<polyline points="' + pts + '" class="ga-route-casing"></polyline>';
        svg += '<polyline points="' + pts + '" class="ga-route-line"></polyline>';
      }
    }

    // 簡易標籤避讓與繪製地標釘
    var placed = [];
    function collides(box) {
      for (var i = 0; i < placed.length; i++) {
        var b = placed[i];
        if (box.x < b.x + b.w && box.x + box.w > b.x && box.y < b.y + b.h && box.y + box.h > b.y) return true;
      }
      return false;
    }

    (scene.markers || []).forEach(function (mk, idx) {
      if (!inBox(mk.lat, mk.lon)) return;
      var x = Math.max(18, Math.min(W - 18, projX(mk.lon)));
      var y = Math.max(18, Math.min(H - 18, projY(mk.lat)));
      placed.push({ x: x - 14, y: y - 14, w: 28, h: 28 });

      var shortName = mk.n.split(/\s*\(/)[0];
      var elevTxt = fmtElev(mk.elevM);
      var fullLabel = shortName + (elevTxt ? ' ' + elevTxt : '');
      var bw = Math.min(260, fullLabel.length * 13 + 18);
      var bh = 23;

      var candidates = [
        { dx: 14, dy: -12, anchor: 'start' },
        { dx: -14 - bw, dy: -12, anchor: 'end' },
        { dx: -bw / 2, dy: -35, anchor: 'start' },
        { dx: -bw / 2, dy: 15, anchor: 'start' },
        { dx: 16, dy: 12, anchor: 'start' },
        { dx: -16 - bw, dy: 12, anchor: 'end' }
      ];
      var chosen = candidates[0];
      for (var c = 0; c < candidates.length; c++) {
        var bx = x + candidates[c].dx;
        var by = y + candidates[c].dy;
        var box = { x: bx, y: by, w: bw, h: bh };
        if (bx >= 5 && bx + bw <= W - 5 && by >= 5 && by + bh <= H - 5 && !collides(box)) {
          chosen = candidates[c];
          placed.push(box);
          break;
        }
      }
      var lx = Math.max(5, Math.min(W - bw - 5, x + chosen.dx));
      var ly = Math.max(5, Math.min(H - bh - 5, y + chosen.dy));

      svg += '<g class="ga-pin-group" data-ga-ref="' + esc(mk.ref) + '" role="button" tabindex="0" aria-label="' + esc(mk.n + ' ' + mk.ref) + '">';
      svg += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="15" class="ga-pin-pulse"></circle>';
      svg += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="10.5" class="ga-pin-dot" filter="url(#gaPinShadow)"></circle>';
      svg += '<text x="' + x.toFixed(1) + '" y="' + (y + 4).toFixed(1) + '" class="ga-pin-num">' + (idx + 1) + '</text>';
      svg += '<rect x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + bh + '" rx="6" class="ga-pin-tag-bg" filter="url(#gaPinShadow)"></rect>';
      svg += '<text x="' + (lx + 8).toFixed(1) + '" y="' + (ly + 16).toFixed(1) + '" class="ga-pin-tag-text">' + esc(fullLabel) + '</text>';
      svg += '</g>';
    });

    svg += '</svg>';
    return svg;
  }

  /* ---------- 真實 SRTM 海拔地形剖面圖 SVG ---------- */
  function renderTransectSvg(tr) {
    if (!tr || !tr.samples || !tr.samples.length) return '';
    var W = 860, H = 250;
    var padL = 58, padR = 26, padT = 34, padB = 42;
    var pw = W - padL - padR, ph = H - padT - padB;

    var minE = 0, maxE = 500;
    tr.samples.forEach(function (s) {
      if (s[1] < minE) minE = s[1];
      if (s[1] > maxE) maxE = s[1];
    });
    minE = Math.floor((minE - 80) / 100) * 100;
    maxE = Math.ceil((maxE + 150) / 100) * 100;
    var spanE = Math.max(200, maxE - minE);
    var totalKm = Math.max(0.5, tr.totalKm);

    function X(km) { return padL + (km / totalKm) * pw; }
    function Y(e) { return padT + ((maxE - e) / spanE) * ph; }

    var yZero = Y(0);
    var pts = tr.samples.map(function (s) {
      return X(s[0]).toFixed(1) + ',' + Y(s[1]).toFixed(1);
    });
    var areaPath = 'M ' + padL + ',' + (padT + ph) + ' L ' + pts.join(' L ') + ' L ' + (padL + pw) + ',' + (padT + ph) + ' Z';
    var linePath = 'M ' + pts.join(' L ');

    // Y 軸網格線
    var stepY = spanE > 2400 ? 1000 : (spanE > 1200 ? 500 : (spanE > 500 ? 250 : 100));
    var grids = '';
    for (var gv = Math.ceil(minE / stepY) * stepY; gv <= maxE; gv += stepY) {
      var gy = Y(gv);
      var isZero = (gv === 0);
      grids += '<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (padL + pw) + '" y2="' + gy.toFixed(1) + '" class="' + (isZero ? 'ga-tr-zeroline' : 'ga-tr-grid') + '"></line>';
      grids += '<text x="' + (padL - 8) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" class="ga-tr-axis-txt">' + (gv > 0 ? '+' + gv : gv) + 'm</text>';
    }
    if (minE < 0 && maxE > 0) {
      grids += '<rect x="' + padL + '" y="' + yZero.toFixed(1) + '" width="' + pw + '" height="' + Math.max(0, padT + ph - yZero).toFixed(1) + '" class="ga-tr-belowsea"></rect>';
      grids += '<text x="' + (padL + pw - 6) + '" y="' + (yZero - 5).toFixed(1) + '" text-anchor="end" class="ga-tr-sealevel-lbl">海平面 0m</text>';
    }

    var stopsHtml = '';
    (tr.stops || []).forEach(function (st, idx) {
      var sx = X(st.km);
      var sy = Y(st.elevM);
      var align = idx === 0 ? 'start' : (idx === tr.stops.length - 1 ? 'end' : 'middle');
      var dy = (idx % 2 === 0) ? -12 : -25;
      if (sy + dy < 16) dy = 18;
      stopsHtml += '<line x1="' + sx.toFixed(1) + '" y1="' + sy.toFixed(1) + '" x2="' + sx.toFixed(1) + '" y2="' + (padT + ph) + '" class="ga-tr-drop"></line>';
      stopsHtml += '<circle cx="' + sx.toFixed(1) + '" cy="' + sy.toFixed(1) + '" r="4.5" class="ga-tr-dot"></circle>';
      stopsHtml += '<text x="' + sx.toFixed(1) + '" y="' + (sy + dy).toFixed(1) + '" text-anchor="' + align + '" class="ga-tr-stop-lbl">' + esc(st.label.split(' (')[0]) + ' (' + fmtElev(st.elevM) + ')</text>';
    });

    // X 軸公里標尺
    var xTicks = '';
    var kmStep = totalKm > 250 ? 50 : (totalKm > 80 ? 20 : (totalKm > 20 ? 5 : 0.5));
    for (var k = 0; k <= totalKm; k += kmStep) {
      var kx = X(k);
      xTicks += '<text x="' + kx.toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle" class="ga-tr-axis-txt">' + (kmStep < 1 ? k.toFixed(1) : Math.round(k)) + ' km</text>';
    }

    return '<div class="ga-transect-card">' +
      '<div class="ga-transect-head">' +
        '<div><h4 class="ga-transect-title">📐 NASA SRTM 真實海拔地形剖面：' + esc(tr.title) + '</h4>' +
        '<p class="ga-transect-sub">' + esc(tr.subtitle) + '（全長 ' + tr.totalKm + ' 公里）</p></div>' +
      '</div>' +
      '<div class="ga-transect-svg-wrap">' +
        '<svg class="ga-transect-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(tr.title) + '">' +
          '<defs><linearGradient id="gaTrGrad_' + esc(tr.id) + '" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0%" stop-color="var(--accent)" stop-opacity="0.48"/>' +
            '<stop offset="100%" stop-color="var(--accent)" stop-opacity="0.08"/>' +
          '</linearGradient></defs>' +
          grids +
          '<path d="' + areaPath + '" fill="url(#gaTrGrad_' + esc(tr.id) + ')"></path>' +
          '<path d="' + linePath + '" class="ga-tr-curve"></path>' +
          stopsHtml + xTicks +
        '</svg>' +
      '</div>' +
    '</div>';
  }

  /* ---------- 3D DEM 立體地形渲染器 (純原生 HTML5 Canvas + .OBJ 3D 網格匯出) ---------- */
  function elevColor3D(elev, regionId, shader) {
    if (shader === 'gray') {
      var g = Math.max(25, Math.min(245, Math.round(((elev + 450) / 3400) * 220 + 25)));
      return [g, g, g];
    }
    var isRiftRegion = (regionId === 'levant_full' || regionId === 'judea_deadsea' || regionId === 'galilee_north');
    if (elev <= -390 && isRiftRegion) return [36, 122, 166];     // 死海深藍
    if (elev <= -205 && regionId === 'galilee_north') return [42, 132, 178];
    if (elev < 0 && !isRiftRegion) return [34, 96, 148];         // 海洋
    if (elev < 0) return [52, 146, 132];                         // 低於海平面裂谷陸地
    if (elev < 150) return [132, 186, 118];                      // 海岸平原
    if (elev < 420) return [208, 198, 132];                      // 示非拉低丘
    if (elev < 850) return [198, 152, 102];                      // 中央山地
    if (elev < 1600) return [164, 114, 76];                      // 高原
    if (elev < 2500) return [142, 108, 92];                      // 花崗岩／高山
    return [236, 238, 242];                                      // 黑門／亞拉臘雪線
  }

  function draw3DTerrainCanvas(canvas, region, markers) {
    if (!canvas || !region || !region.elevGrid) return;
    var ctx = canvas.getContext('2d');
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var cssW = canvas.clientWidth || 680;
    var cssH = canvas.clientHeight || 420;
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }
    ctx.save();
    ctx.scale(dpr, dpr);

    var isDark = document.documentElement.classList.contains('dark') || document.documentElement.classList.contains('oled');
    var bgGrad = ctx.createLinearGradient(0, 0, 0, cssH);
    bgGrad.addColorStop(0, isDark ? '#11161f' : '#eef3f7');
    bgGrad.addColorStop(1, isDark ? '#1a2230' : '#dde6ee');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, cssW, cssH);

    var grid = region.elevGrid;
    var rows = grid.length;
    var cols = grid[0].length;
    var minLat = region.bbox[0], minLon = region.bbox[1], maxLat = region.bbox[2], maxLon = region.bbox[3];
    var midLat = (minLat + maxLat) * 0.5;
    var lonAspect = ((maxLon - minLon) * Math.cos(midLat * Math.PI / 180)) / Math.max(0.01, (maxLat - minLat));
    var spanX = lonAspect >= 1 ? 2.0 : 2.0 * lonAspect;
    var spanY = lonAspect >= 1 ? 2.0 / lonAspect : 2.0;

    // 真實高程縮放
    var realWidthMeters = (maxLon - minLon) * 111320 * Math.cos(midLat * Math.PI / 180);
    var baseZScale = (2.0 / Math.max(2500, realWidthMeters)) * state.exag * 4.2;
    var refElev = Math.max(-200, Math.min(400, (region.minElevM + region.maxElevM) * 0.25));

    var cosY = Math.cos(state.yaw), sinY = Math.sin(state.yaw);
    var cosP = Math.cos(state.pitch), sinP = Math.sin(state.pitch);
    var scale = Math.min(cssW, cssH) * 0.37;
    var cx = cssW * 0.5, cy = cssH * 0.54;

    function project(nx, ny, elevM) {
      var nz = (elevM - refElev) * baseZScale;
      var rx = nx * cosY - ny * sinY;
      var ry = nx * sinY + ny * cosY;
      var py = ry * cosP - nz * sinP;
      var depth = ry * sinP + nz * cosP;
      var persp = 3.6 / (3.6 + py * 0.28);
      return {
        x: cx + rx * scale * persp,
        y: cy + (ry * sinP - nz * cosP) * scale * persp,
        depth: ry
      };
    }

    // 預先計算頂點投影
    var step = (rows * cols > 6500) ? 2 : 1; // 保持 60fps 絲滑旋轉
    var pts = [];
    for (var r = 0; r < rows; r += step) {
      var pRow = [];
      var ny = ((r / (rows - 1)) - 0.5) * spanY;
      for (var c = 0; c < cols; c += step) {
        var nx = ((c / (cols - 1)) - 0.5) * spanX;
        var e = grid[r][c];
        pRow.push({ p: project(nx, ny, e), e: e, r: r, c: c });
      }
      pts.push(pRow);
    }

    // 畫家演算法 (Back-to-Front Quads)
    var quads = [];
    var prLen = pts.length, pcLen = pts[0].length;
    for (var i = 0; i < prLen - 1; i++) {
      for (var j = 0; j < pcLen - 1; j++) {
        var a = pts[i][j], b = pts[i][j + 1], d = pts[i + 1][j], c2 = pts[i + 1][j + 1];
        var avgE = (a.e + b.e + c2.e + d.e) * 0.25;
        var avgDepth = (a.p.depth + b.p.depth + c2.p.depth + d.p.depth) * 0.25;
        var dzx = (b.e - a.e), dzy = (d.e - a.e);
        quads.push({ a: a.p, b: b.p, c: c2.p, d: d.p, e: avgE, depth: avgDepth, dzx: dzx, dzy: dzy });
      }
    }
    quads.sort(function (q1, q2) { return q1.depth - q2.depth; });

    var wireMode = (state.shader === 'wire');
    for (var q = 0; q < quads.length; q++) {
      var qd = quads[q];
      var baseCol = elevColor3D(qd.e, region.id, state.shader);
      var slopeShade = Math.max(0.52, Math.min(1.30, 0.94 - (qd.dzx * 0.0022 + qd.dzy * 0.0022)));
      var cr = Math.min(255, Math.round(baseCol[0] * slopeShade));
      var cg = Math.min(255, Math.round(baseCol[1] * slopeShade));
      var cb = Math.min(255, Math.round(baseCol[2] * slopeShade));

      ctx.beginPath();
      ctx.moveTo(qd.a.x, qd.a.y);
      ctx.lineTo(qd.b.x, qd.b.y);
      ctx.lineTo(qd.c.x, qd.c.y);
      ctx.lineTo(qd.d.x, qd.d.y);
      ctx.closePath();
      if (wireMode) {
        ctx.fillStyle = 'rgba(' + cr + ',' + cg + ',' + cb + ',0.32)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(' + cr + ',' + cg + ',' + cb + ',0.85)';
        ctx.lineWidth = 0.65;
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgb(' + cr + ',' + cg + ',' + cb + ')';
        ctx.fill();
        ctx.strokeStyle = 'rgb(' + cr + ',' + cg + ',' + cb + ')';
        ctx.lineWidth = 0.45;
        ctx.stroke();
      }
    }

    // 投影聖經地標立柱與標籤於 3D 地形上
    (markers || []).forEach(function (mk, idx) {
      if (mk.lat < minLat || mk.lat > maxLat || mk.lon < minLon || mk.lon > maxLon) return;
      var nx = (((mk.lon - minLon) / (maxLon - minLon)) - 0.5) * spanX;
      var ny = (((maxLat - mk.lat) / (maxLat - minLat)) - 0.5) * spanY;
      var baseP = project(nx, ny, mk.elevM || 0);
      var tipY = baseP.y - 24;

      ctx.beginPath();
      ctx.moveTo(baseP.x, baseP.y);
      ctx.lineTo(baseP.x, tipY);
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(baseP.x, tipY, 8.5, 0, Math.PI * 2);
      ctx.fillStyle = '#b45309';
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = '#fff';
      ctx.stroke();

      ctx.fillStyle = '#fff';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(idx + 1), baseP.x, tipY + 3.5);

      var lbl = mk.n.split(/\s*\(/)[0] + ' ' + fmtElev(mk.elevM);
      ctx.font = 'bold 11px sans-serif';
      var tw = ctx.measureText(lbl).width + 10;
      ctx.fillStyle = isDark ? 'rgba(15,20,28,0.84)' : 'rgba(255,252,245,0.90)';
      ctx.fillRect(baseP.x - tw / 2, tipY - 24, tw, 15);
      ctx.fillStyle = isDark ? '#fbbf24' : '#7c2d12';
      ctx.fillText(lbl, baseP.x, tipY - 12.5);
    });

    // 左上角指北與數據浮水印
    ctx.fillStyle = isDark ? 'rgba(255,255,255,0.75)' : 'rgba(30,41,59,0.78)';
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('🏔️ NASA SRTM 3D 網格 (' + cols + '×' + rows + ') · 垂直誇張 ' + state.exag + '× · 拖曳滑鼠/手指可 360° 旋轉俯仰', 12, 22);
    ctx.restore();
  }

  /* ---------- 即時產生並下載 Wavefront .OBJ 3D 地形模型 ---------- */
  function exportRegionObj(region) {
    if (!region || !region.elevGrid) return;
    var grid = region.elevGrid;
    var rows = grid.length, cols = grid[0].length;
    var minLat = region.bbox[0], minLon = region.bbox[1], maxLat = region.bbox[2], maxLon = region.bbox[3];
    var midLat = (minLat + maxLat) * 0.5;
    var widthKm = (maxLon - minLon) * 111.32 * Math.cos(midLat * Math.PI / 180);
    var heightKm = (maxLat - minLat) * 110.54;
    var scaleKm = 100.0 / Math.max(widthKm, heightKm); // 正規化至 100 單位模型尺寸

    var lines = [
      '# Biblia 3D Biblical Terrain Model (NASA SRTM DEM Public Domain)',
      '# Region: ' + region.id + ' (' + region.nameEn + ')',
      '# WGS84 BBox: ' + region.bbox.join(', '),
      '# Elevation Range: ' + region.minElevM + 'm to +' + region.maxElevM + 'm (Vertical Exaggeration: ' + state.exag + 'x)',
      'o biblia_' + region.id
    ];

    for (var r = 0; r < rows; r++) {
      var z = ((r / (rows - 1)) - 0.5) * heightKm * scaleKm;
      for (var c = 0; c < cols; c++) {
        var x = ((c / (cols - 1)) - 0.5) * widthKm * scaleKm;
        var y = (grid[r][c] / 1000.0) * scaleKm * state.exag;
        lines.push('v ' + x.toFixed(4) + ' ' + y.toFixed(4) + ' ' + z.toFixed(4));
      }
    }
    for (var r2 = 0; r2 < rows - 1; r2++) {
      for (var c2 = 0; c2 < cols - 1; c2++) {
        var i1 = r2 * cols + c2 + 1;
        var i2 = i1 + 1;
        var i3 = (r2 + 1) * cols + c2 + 2;
        var i4 = i3 - 1;
        lines.push('f ' + i1 + ' ' + i4 + ' ' + i3 + ' ' + i2);
      }
    }

    var blob = new Blob([lines.join('\n')], { type: 'model/obj;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'biblia_3d_terrain_' + region.id + '_' + state.exag + 'x.obj';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  /* ---------- 主視圖 1：創世至啟示 36 大場景圖集 ---------- */
  function renderScenesTabHtml(atlas, dem) {
    var q = (state.searchQuery || '').trim().toLowerCase();
    var filtered = (atlas.scenes || []).filter(function (sc) {
      if (state.eraFilter !== 'all' && sc.eraId !== state.eraFilter) return false;
      if (q) {
        var hay = [
          sc.title, sc.subtitle, sc.primaryRef, (sc.keyRefs || []).join(' '),
          sc.verseQuote, sc.terrainAndGeology, sc.climateAndHydrology,
          sc.strategicAndExegetical, sc.spiritualInsight,
          (sc.markers || []).map(function (m) { return m.n + ' ' + m.role; }).join(' ')
        ].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    var activeScene = findScene(state.sceneId);
    if (filtered.length && !filtered.some(function (s) { return s.id === activeScene.id; })) {
      activeScene = filtered[0];
      state.sceneId = activeScene.id;
    }

    var eraBtns = '<button type="button" class="ga-era-pill' + (state.eraFilter === 'all' ? ' active' : '') + '" data-ga-era="all">📚 全正典 (' + atlas.scenes.length + ')</button>' +
      (atlas.eras || []).map(function (e) {
        var cnt = atlas.scenes.filter(function (s) { return s.eraId === e.id; }).length;
        return '<button type="button" class="ga-era-pill' + (state.eraFilter === e.id ? ' active' : '') + '" data-ga-era="' + esc(e.id) + '" title="' + esc(e.booksRange) + '">' + esc(e.label) + ' (' + cnt + ')</button>';
      }).join('');

    if (!filtered.length || !activeScene) {
      return '<div class="ga-filter-box">' +
        '<div class="ga-era-bar">' + eraBtns + '</div>' +
        '<div class="ga-search-row"><input type="search" id="gaSceneSearch" class="kb-search-input" value="' + esc(state.searchQuery) + '" placeholder="🔍 搜尋 36 大聖經場景、地貌、氣候或經文（如：雨影、黑門山、以拉谷、老底嘉、希西家水道、友拉革羅）..."><button type="button" class="kb-pill-btn" data-ga-clearsearch="1">清除</button></div>' +
      '</div><p class="placeholder">找不到符合「' + esc(state.searchQuery) + '」的地理場景，請更換關鍵字。</p>';
    }

    var region = (dem && dem.regions && dem.regions[activeScene.regionId]) || null;
    var archival = findArchival(activeScene.archivalMapId);
    var transect = findTransect(activeScene.transectId);

    var sceneChips = filtered.map(function (sc) {
      var on = sc.id === activeScene.id;
      return '<button type="button" class="ga-scene-chip' + (on ? ' active' : '') + '" data-ga-scene="' + esc(sc.id) + '">' +
        '<span class="ga-chip-no">#' + sc.order + '</span>' +
        '<span class="ga-chip-title">' + esc(sc.title.split('（')[0]) + '</span>' +
        '<small class="ga-chip-ref">' + esc(sc.primaryRef) + '</small>' +
      '</button>';
    }).join('');

    // 地圖舞台內容（4 種圖層）
    var stageHtml = '';
    if (state.layerMode === 'topo' && region) {
      stageHtml = '<div class="ga-map-canvas-wrap">' +
        '<img src="' + esc(region.topoMapPath) + '" alt="' + esc(region.nameZh) + ' SRTM 等高暈渲地形圖" class="ga-base-img" loading="eager">' +
        buildGeoOverlaySvg(activeScene, region) +
      '</div>' +
      '<div class="ga-map-caption"><span>🏔️ <strong>NASA SRTM 30m 等高線分層設色暈渲地形圖</strong>（等高距 ' + region.contourStepM + 'm · 區域海拔 ' + fmtElev(region.minElevM) + ' ～ ' + fmtElev(region.maxElevM) + ' · 點擊圖上地標直達經文）</span><span>Public Domain (NASA/USGS)</span></div>';
    } else if (state.layerMode === 'sat' && region) {
      stageHtml = '<div class="ga-map-canvas-wrap">' +
        '<img src="' + esc(region.satMapPath) + '" alt="' + esc(region.nameZh) + ' NASA 真實衛星圖" class="ga-base-img" loading="eager">' +
        buildGeoOverlaySvg(activeScene, region) +
      '</div>' +
      '<div class="ga-map-caption"><span>🛰️ <strong>NASA GIBS 經緯對齊真實衛星影像</strong>（WGS84 [' + region.bbox.join(', ') + '] · 點擊圖上編號釘直達經文）</span><span>Public Domain (NASA Earthdata)</span></div>';
    } else if (state.layerMode === '3d' && region) {
      stageHtml = '<div class="ga-3d-stage">' +
        '<div class="ga-3d-toolbar">' +
          '<span class="ga-3d-ctl">垂直高程誇張：' +
            [1.5, 3.2, 5.0, 7.5].map(function (v) {
              return '<button type="button" class="ga-mini-btn' + (state.exag === v ? ' active' : '') + '" data-ga-exag="' + v + '">' + v + '×</button>';
            }).join('') +
          '</span>' +
          '<span class="ga-3d-ctl">著色：' +
            [['hypso', '分層地貌'], ['wire', '3D 網格'], ['gray', '高程灰階']].map(function (m) {
              return '<button type="button" class="ga-mini-btn' + (state.shader === m[0] ? ' active' : '') + '" data-ga-shader="' + m[0] + '">' + m[1] + '</button>';
            }).join('') +
          '</span>' +
          '<span class="ga-3d-ctl">' +
            '<button type="button" class="ga-mini-btn ga-export-btn" data-ga-export-obj="' + esc(region.id) + '">📥 匯出 3D 模型 (.OBJ)</button>' +
            '<a href="' + esc(region.heightmapPath) + '" download="' + esc(region.id) + '_heightmap.png" class="ga-mini-btn" style="text-decoration:none;">🖼️ 下載 Heightmap PNG</a>' +
          '</span>' +
        '</div>' +
        '<canvas id="ga3DCanvas" class="ga-3d-canvas" data-region="' + esc(region.id) + '" aria-label="互動式 3D 聖經地形模型"></canvas>' +
      '</div>' +
      '<div class="ga-map-caption"><span>🧊 <strong>NASA SRTM 數值高程模型 (DEM) 即時 3D 地形</strong>（網格 ' + region.gridCols + '×' + region.gridRows + ' · 海拔 ' + fmtElev(region.minElevM) + ' ～ ' + fmtElev(region.maxElevM) + '）</span><span>可匯出 .OBJ 至 Blender / 3D 列印</span></div>';
    } else if (archival) {
      stageHtml = '<div class="ga-archival-wrap">' +
        '<img src="' + esc(archival.path) + '" alt="' + esc(archival.titleZh) + '" class="ga-archival-img" loading="lazy">' +
      '</div>' +
      '<div class="ga-map-caption"><span>📜 <strong>' + esc(archival.titleZh) + '</strong></span><span>' + esc(archival.source) + ' · ' + esc(archival.license) + '</span></div>';
    }

    // 地標明細清單
    var markersHtml = (activeScene.markers || []).map(function (mk, idx) {
      return '<div class="ga-mk-item">' +
        '<span class="ga-mk-badge">' + (idx + 1) + '</span>' +
        '<div class="ga-mk-body">' +
          '<div class="ga-mk-top"><strong>' + esc(mk.n) + '</strong><span class="ga-elev-pill">' + esc(fmtElev(mk.elevM)) + '</span></div>' +
          '<div class="ga-mk-role">' + esc(mk.role) + ' · <span class="ref-scripture-jump" data-ref="' + esc(mk.ref) + '">📖 ' + esc(mk.ref) + '</span></div>' +
        '</div>' +
      '</div>';
    }).join('');

    var keyRefsHtml = (activeScene.keyRefs || []).map(function (kr) {
      var jumpTarget = kr.split(/[,;]/)[0].trim();
      return '<button type="button" class="ga-ref-pill ref-scripture-jump" data-ref="' + esc(jumpTarget) + '">📖 ' + esc(kr) + '</button>';
    }).join('');

    var prevOrder = activeScene.order > 1 ? 'sc' + String(activeScene.order - 1).padStart(2, '0') : null;
    var nextOrder = activeScene.order < 36 ? 'sc' + String(activeScene.order + 1).padStart(2, '0') : null;

    return '<div class="ga-filter-box">' +
      '<div class="ga-era-bar" role="tablist" aria-label="救贖歷史地理時代篩選">' + eraBtns + '</div>' +
      '<div class="ga-search-row">' +
        '<input type="search" id="gaSceneSearch" class="kb-search-input" value="' + esc(state.searchQuery) + '" placeholder="🔍 搜尋 36 大聖經場景、地貌、氣候、水文或經文（如：雨影、黑門山、以拉谷、希西家水道、老底嘉、友拉革羅）...">' +
        (state.searchQuery ? '<button type="button" class="kb-pill-btn" data-ga-clearsearch="1">✕ 清除搜尋</button>' : '') +
      '</div>' +
      '<div class="ga-scene-strip" role="listbox" aria-label="選擇聖經地理場景">' + sceneChips + '</div>' +
    '</div>' +

    '<article class="ga-scene-showcase" id="gaSceneShowcase">' +
      '<header class="ga-scene-header">' +
        '<div class="ga-scene-title-wrap">' +
          '<span class="ga-scene-order-badge">場景 ' + activeScene.order + ' / 36</span>' +
          '<h3 class="ga-scene-title">' + esc(activeScene.title) + '</h3>' +
          '<p class="ga-scene-subtitle">' + esc(activeScene.subtitle) + '</p>' +
        '</div>' +
        '<div class="ga-scene-nav-btns">' +
          (prevOrder ? '<button type="button" class="kb-pill-btn" data-ga-scene="' + prevOrder + '">◀ 上一場景</button>' : '') +
          (nextOrder ? '<button type="button" class="kb-pill-btn" data-ga-scene="' + nextOrder + '">下一場景 ▶</button>' : '') +
        '</div>' +
      '</header>' +

      '<div class="ga-verse-banner">' +
        '<div class="ga-verse-quote">「' + esc(activeScene.verseQuote) + '」<span class="ga-verse-cite ref-scripture-jump" data-ref="' + esc(activeScene.quoteRef) + '">—— ' + esc(activeScene.quoteRef) + '（和合本）</span></div>' +
        '<div class="ga-keyrefs-row">' + keyRefsHtml + '</div>' +
      '</div>' +

      '<div class="ga-layer-switcher" role="tablist" aria-label="切換地圖與 3D 模型圖層">' +
        '<button type="button" class="ga-layer-btn' + (state.layerMode === 'topo' ? ' active' : '') + '" data-ga-layer="topo">🏔️ 等高暈渲地形圖 (SRTM)</button>' +
        '<button type="button" class="ga-layer-btn' + (state.layerMode === 'sat' ? ' active' : '') + '" data-ga-layer="sat">🛰️ 真實衛星影像 (NASA)</button>' +
        '<button type="button" class="ga-layer-btn' + (state.layerMode === '3d' ? ' active' : '') + '" data-ga-layer="3d">🧊 3D 立體地形模型 (DEM)</button>' +
        '<button type="button" class="ga-layer-btn' + (state.layerMode === 'archival' ? ' active' : '') + '" data-ga-layer="archival">📜 歷史古地圖／太空實拍</button>' +
      '</div>' +

      '<div class="ga-stage-grid">' +
        '<div class="ga-stage-main">' + stageHtml + '</div>' +
        '<aside class="ga-stage-side">' +
          '<div class="ga-side-head">📍 本場景核心座標與海拔地標</div>' +
          '<div class="ga-mk-list">' + markersHtml + '</div>' +
          '<div class="ga-coord-meta">中心座標：' + activeScene.coords[0].toFixed(3) + '°N, ' + activeScene.coords[1].toFixed(3) + '°E · 基準海拔 ' + fmtElev(activeScene.elevM) + '</div>' +
        '</aside>' +
      '</div>' +

      (transect ? renderTransectSvg(transect) : '') +

      '<div class="ga-dossier-grid">' +
        '<section class="ga-dossier-card">' +
          '<h4 class="ga-dossier-title">⛰️ 地形、海拔與岩層地質</h4>' +
          '<p class="ga-dossier-text">' + esc(activeScene.terrainAndGeology) + '</p>' +
        '</section>' +
        '<section class="ga-dossier-card">' +
          '<h4 class="ga-dossier-title">🌦️ 氣候、風向與水文生態</h4>' +
          '<p class="ga-dossier-text">' + esc(activeScene.climateAndHydrology) + '</p>' +
        '</section>' +
        '<section class="ga-dossier-card ga-dossier-exegetical">' +
          '<h4 class="ga-dossier-title">🔍 為何必看地圖？經文空間解經關鍵</h4>' +
          '<p class="ga-dossier-text">' + esc(activeScene.strategicAndExegetical) + '</p>' +
        '</section>' +
        '<section class="ga-dossier-card ga-dossier-spiritual">' +
          '<h4 class="ga-dossier-title">✝️ 救贖歷史與基督中心神學洞見</h4>' +
          '<p class="ga-dossier-text">' + esc(activeScene.spiritualInsight) + '</p>' +
        '</section>' +
      '</div>' +
    '</article>';
  }

  /* ---------- 主視圖 2：聖經自然地理總論（五縱帶・氣候水文・六大實測剖面） ---------- */
  function renderFrameworkTabHtml(atlas, dem) {
    var mf = atlas.macroFramework || {};
    var zonesHtml = (mf.fiveZones || []).map(function (z) {
      return '<div class="ga-zone-card">' +
        '<div class="ga-zone-num">第 ' + z.zoneNo + ' 縱帶</div>' +
        '<h4 class="ga-zone-name">' + esc(z.name) + '</h4>' +
        '<div class="ga-zone-badges">' +
          '<span class="ga-elev-pill">⛰️ ' + esc(z.elevRange) + '</span>' +
          '<span class="ga-rain-pill">🌧️ ' + esc(z.rainfall) + '</span>' +
        '</div>' +
        '<div class="ga-zone-geo"><strong>岩層地質：</strong>' + esc(z.geology) + '</div>' +
        '<p class="ga-zone-role">' + esc(z.biblicalRole) + '</p>' +
      '</div>';
    }).join('');

    var climateHtml = (mf.climateKeys || []).map(function (ck) {
      var firstRef = ck.ref.split(/[；;]/)[0].trim();
      return '<div class="ga-dossier-card">' +
        '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap;">' +
          '<h4 class="ga-dossier-title" style="margin:0;">🌦️ ' + esc(ck.term) + '</h4>' +
          '<span class="ref-scripture-jump" data-ref="' + esc(firstRef) + '">📖 ' + esc(ck.ref) + '</span>' +
        '</div>' +
        '<p class="ga-dossier-text" style="margin-top:8px;">' + esc(ck.mechanism) + '</p>' +
      '</div>';
    }).join('');

    var hwHtml = (mf.highways || []).map(function (hw) {
      return '<div class="ga-hw-card">' +
        '<h4 class="ga-dossier-title">🛣️ ' + esc(hw.name) + '</h4>' +
        '<div class="ga-hw-route">' + esc(hw.route) + '</div>' +
        '<p class="ga-dossier-text">' + esc(hw.significance) + '</p>' +
      '</div>';
    }).join('');

    var allTransects = ((dem && dem.transects) || []).map(renderTransectSvg).join('');

    return '<div class="ga-framework-wrap">' +
      '<div class="ga-fw-hero">' +
        '<h3>🧭 ' + esc(mf.title) + '</h3>' +
        '<p>' + esc(mf.lead) + '</p>' +
      '</div>' +
      '<h3 class="ig-table-title" style="margin:18px 0 10px;">⛰️ 南黎凡特西至東「五大縱貫地形帶」結構矩陣</h3>' +
      '<div class="ga-zones-grid">' + zonesHtml + '</div>' +
      '<h3 class="ig-table-title" style="margin:22px 0 10px;">🌦️ 聖經氣候與水文解經四大定律</h3>' +
      '<div class="ga-dossier-grid">' + climateHtml + '</div>' +
      '<h3 class="ig-table-title" style="margin:22px 0 10px;">🛣️ 古代近東三大國際戰略與宣教走廊</h3>' +
      '<div class="ga-hw-grid">' + hwHtml + '</div>' +
      '<h3 class="ig-table-title" style="margin:22px 0 10px;">📐 六大經典聖經地形高程實測剖面總覽 (NASA SRTM)</h3>' +
      allTransects +
    '</div>';
  }

  /* ---------- 主視圖 3：3D 地形模型與公有領域圖資中心 ---------- */
  function renderDemLabTabHtml(dem) {
    if (!dem || !dem.regions) return '<p class="placeholder">3D DEM 高程資料載入中...</p>';
    var regIds = Object.keys(dem.regions);
    var curReg = dem.regions[state.activeRegion3D] || dem.regions[regIds[0]];

    var regPills = regIds.map(function (rid) {
      var r = dem.regions[rid];
      return '<button type="button" class="ga-era-pill' + (rid === curReg.id ? ' active' : '') + '" data-ga-reg3d="' + esc(rid) + '">' + esc(r.nameZh.split('（')[0]) + '</button>';
    }).join('');

    var regCards = regIds.map(function (rid) {
      var r = dem.regions[rid];
      return '<div class="ga-dem-pack-card">' +
        '<img src="' + esc(r.topoMapPath) + '" alt="' + esc(r.nameZh) + '" class="ga-dem-thumb" loading="lazy">' +
        '<div class="ga-dem-pack-body">' +
          '<strong>' + esc(r.nameZh) + '</strong>' +
          '<div class="ga-dem-meta">WGS84: [' + r.bbox.join(', ') + '] · 海拔: ' + fmtElev(r.minElevM) + ' ～ ' + fmtElev(r.maxElevM) + '</div>' +
          '<div class="ga-dem-links">' +
            '<button type="button" class="kb-pill-btn" data-ga-reg3d="' + esc(rid) + '">🧊 載入 3D 檢視台</button>' +
            '<button type="button" class="kb-pill-btn" data-ga-export-obj="' + esc(rid) + '">📥 匯出 .OBJ 網格</button>' +
            '<a href="' + esc(r.heightmapPath) + '" download="' + esc(rid) + '_heightmap.png" class="kb-pill-btn" style="text-decoration:none;">🖼️ Heightmap</a>' +
            '<a href="' + esc(r.topoMapPath) + '" target="_blank" rel="noopener" class="kb-pill-btn" style="text-decoration:none;">🗺️ 地形原圖</a>' +
            '<a href="' + esc(r.satMapPath) + '" target="_blank" rel="noopener" class="kb-pill-btn" style="text-decoration:none;">🛰️ 衛星原圖</a>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');

    var archCards = (dem.archivalMaps || []).map(function (a) {
      return '<div class="ga-arch-card">' +
        '<a href="' + esc(a.path) + '" target="_blank" rel="noopener"><img src="' + esc(a.path) + '" alt="' + esc(a.titleZh) + '" class="ga-arch-thumb" loading="lazy"></a>' +
        '<div class="ga-arch-info">' +
          '<strong>' + esc(a.titleZh) + '</strong>' +
          '<small>' + esc(a.source) + ' · ' + esc(a.license) + '</small>' +
        '</div>' +
      '</div>';
    }).join('');

    return '<div class="ga-dem-lab">' +
      '<div class="ga-fw-hero">' +
        '<h3>🧊 聖經 3D 數值地形模型實驗室 (NASA SRTM DEM) 與公有領域圖資庫</h3>' +
        '<p>收錄 8 大聖經區域經緯對齊之 NASA 衛星底圖、SRTM 等高暈渲地形圖、正規化 3D 位移高程貼圖（Heightmap PNG）與即時 Wavefront <code>.OBJ</code> 三維網格匯出器，可直接匯入 Blender、Three.js、Unreal/Unity 或 3D 列印切片軟體生成實體聖地地形模型。</p>' +
      '</div>' +
      '<div class="ga-era-bar" style="margin-bottom:10px;">' + regPills + '</div>' +
      '<div class="ga-3d-stage">' +
        '<div class="ga-3d-toolbar">' +
          '<strong>' + esc(curReg.nameZh) + '</strong>' +
          '<span class="ga-3d-ctl">誇張倍率：' +
            [1.5, 3.2, 5.0, 7.5].map(function (v) {
              return '<button type="button" class="ga-mini-btn' + (state.exag === v ? ' active' : '') + '" data-ga-exag="' + v + '">' + v + '×</button>';
            }).join('') +
          '</span>' +
          '<span class="ga-3d-ctl">著色：' +
            [['hypso', '分層地貌'], ['wire', '3D 網格'], ['gray', 'Heightmap']].map(function (m) {
              return '<button type="button" class="ga-mini-btn' + (state.shader === m[0] ? ' active' : '') + '" data-ga-shader="' + m[0] + '">' + m[1] + '</button>';
            }).join('') +
          '</span>' +
          '<button type="button" class="ga-mini-btn ga-export-btn" data-ga-export-obj="' + esc(curReg.id) + '">📥 下載此區 .OBJ 3D 網格</button>' +
        '</div>' +
        '<canvas id="ga3DCanvas" class="ga-3d-canvas" data-region="' + esc(curReg.id) + '"></canvas>' +
      '</div>' +
      '<h3 class="ig-table-title" style="margin:22px 0 10px;">📦 八大聖經地理區 3D DEM 高程包與衛星／地形原圖下載</h3>' +
      '<div class="ga-dem-packs-grid">' + regCards + '</div>' +
      '<h3 class="ig-table-title" style="margin:24px 0 10px;">📜 十四幅公有領域歷史古地圖、浮雕模型與國際太空站實拍典藏</h3>' +
      '<div class="ga-arch-grid">' + archCards + '</div>' +
    '</div>';
  }

  /* ---------- 雙欄研經工作台 (Workbench W -> ⏳ 年代地圖) 專屬嵌入式地理卡片 ---------- */
  function renderWorkbenchGeoCardsHtml(bookNo, chap) {
    var atlas = getAtlas();
    var dem = getDem();
    if (!atlas) return '';
    var ck = bookNo + ':' + chap;
    var ids = (atlas.chapterSceneMap && atlas.chapterSceneMap[ck]) ||
              (atlas.bookSceneMap && atlas.bookSceneMap[String(bookNo)]) || [];
    var isExactChap = !!(atlas.chapterSceneMap && atlas.chapterSceneMap[ck]);
    if (!ids.length) return '';

    var html = '<div class="wb-card ga-wb-geo-box">' +
      '<div class="wb-card-title">🗺️ ' + (isExactChap ? ('本章（第 ' + chap + ' 章）聖經地理現場') : '本卷核心聖經地理與地形背景') + '</div>';

    ids.slice(0, 2).forEach(function (sid) {
      var sc = findScene(sid);
      if (!sc) return;
      var reg = (dem && dem.regions && dem.regions[sc.regionId]) || null;
      html += '<div class="ga-wb-scene-item">' +
        (reg ? '<div class="ga-wb-thumb-wrap"><img src="' + esc(reg.topoMapPath) + '" alt="' + esc(sc.title) + '" class="ga-wb-thumb" loading="lazy"><span class="ga-wb-elev-tag">基準海拔 ' + esc(fmtElev(sc.elevM)) + '</span></div>' : '') +
        '<div class="ga-wb-scene-title">#' + sc.order + ' ' + esc(sc.title) + '</div>' +
        '<div class="ga-wb-scene-sub">' + esc(sc.subtitle) + '</div>' +
        '<p class="wb-text" style="margin-top:6px;"><strong>⛰️ 地形地質：</strong>' + esc(sc.terrainAndGeology.slice(0, 115)) + '…</p>' +
        '<p class="wb-text" style="margin-top:4px;"><strong>🌦️ 氣候水文：</strong>' + esc(sc.climateAndHydrology.slice(0, 110)) + '…</p>' +
        '<p class="wb-text" style="margin-top:4px;"><strong>🔍 地圖解經：</strong>' + esc(sc.strategicAndExegetical.slice(0, 115)) + '…</p>' +
        '<button type="button" class="wb-btn-fullstudy ga-open-atlas-btn" data-ga-openscene="' + esc(sc.id) + '" style="width:100%;cursor:pointer;margin-top:8px;">' +
          '<span>🏔️ 開啟此場景衛星圖・等高地形圖・3D 模型</span>' +
        '</button>' +
      '</div>';
    });

    html += '</div>';
    return html;
  }

  /* ---------- 綁定 3D Canvas 滑鼠與觸控旋轉互動 ---------- */
  function bind3DCanvas(container) {
    var canvas = container.querySelector('#ga3DCanvas');
    if (!canvas) return;
    var dem = getDem();
    var rid = canvas.getAttribute('data-region');
    var region = dem && dem.regions && dem.regions[rid];
    if (!region) return;

    var markers = [];
    if (state.subTab === 'scenes') {
      var sc = findScene(state.sceneId);
      if (sc) markers = sc.markers || [];
    } else {
      var atlas = getAtlas();
      if (atlas && atlas.scenes) {
        atlas.scenes.forEach(function (s) {
          if (s.regionId === rid && s.markers && s.markers[0]) markers.push(s.markers[0]);
        });
        markers = markers.slice(0, 8);
      }
    }

    draw3DTerrainCanvas(canvas, region, markers);

    var dragging = false, lastX = 0, lastY = 0;
    canvas.addEventListener('pointerdown', function (e) {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      var dx = e.clientX - lastX;
      var dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      state.yaw += dx * 0.0085;
      state.pitch = Math.max(0.18, Math.min(1.28, state.pitch + dy * 0.0065));
      draw3DTerrainCanvas(canvas, region, markers);
    });
    function stopDrag() { dragging = false; }
    canvas.addEventListener('pointerup', stopDrag);
    canvas.addEventListener('pointercancel', stopDrag);
  }

  /* ---------- 總入口：渲染整個 #ref/geography 面板並綁定事件 ---------- */
  function renderPanel(container, legacyRoutesAndPlacesHtmlFn, onReRender, onJumpScripture) {
    var atlas = getAtlas();
    var dem = getDem();
    if (!atlas) {
      container.innerHTML = legacyRoutesAndPlacesHtmlFn ? legacyRoutesAndPlacesHtmlFn() : '<p class="placeholder">地理圖集資料載入中...</p>';
      return;
    }

    var navHtml = '<div class="ga-top-subtabs" role="tablist" aria-label="聖經地理子分頁">' +
      '<button type="button" class="ga-subtab-btn' + (state.subTab === 'scenes' ? ' active' : '') + '" data-ga-subtab="scenes">🏔️ 創世至啟示 36 大場景圖集</button>' +
      '<button type="button" class="ga-subtab-btn' + (state.subTab === 'framework' ? ' active' : '') + '" data-ga-subtab="framework">🧭 五縱帶・氣候水文・地形剖面</button>' +
      '<button type="button" class="ga-subtab-btn' + (state.subTab === 'dem_lab' ? ' active' : '') + '" data-ga-subtab="dem_lab">🧊 3D 地形模型 (DEM) 與古地圖庫</button>' +
      '<button type="button" class="ga-subtab-btn' + (state.subTab === 'routes_places' ? ' active' : '') + '" data-ga-subtab="routes_places">🚩 七大動線與百處地名百科</button>' +
    '</div>';

    var bodyHtml = '';
    if (state.subTab === 'scenes') bodyHtml = renderScenesTabHtml(atlas, dem);
    else if (state.subTab === 'framework') bodyHtml = renderFrameworkTabHtml(atlas, dem);
    else if (state.subTab === 'dem_lab') bodyHtml = renderDemLabTabHtml(dem);
    else bodyHtml = legacyRoutesAndPlacesHtmlFn ? legacyRoutesAndPlacesHtmlFn() : '';

    container.innerHTML = navHtml + bodyHtml;

    // 綁定切換事件
    container.querySelectorAll('[data-ga-subtab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.subTab = btn.getAttribute('data-ga-subtab');
        onReRender();
      });
    });
    container.querySelectorAll('[data-ga-era]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.eraFilter = btn.getAttribute('data-ga-era');
        onReRender();
      });
    });
    container.querySelectorAll('[data-ga-scene]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.sceneId = btn.getAttribute('data-ga-scene');
        onReRender();
        var show = container.querySelector('#gaSceneShowcase');
        if (show) show.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    });
    container.querySelectorAll('[data-ga-layer]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.layerMode = btn.getAttribute('data-ga-layer');
        onReRender();
      });
    });
    container.querySelectorAll('[data-ga-exag]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.exag = parseFloat(btn.getAttribute('data-ga-exag')) || 3.2;
        bind3DCanvas(container);
        container.querySelectorAll('[data-ga-exag]').forEach(function (b) {
          b.classList.toggle('active', parseFloat(b.getAttribute('data-ga-exag')) === state.exag);
        });
      });
    });
    container.querySelectorAll('[data-ga-shader]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.shader = btn.getAttribute('data-ga-shader') || 'hypso';
        bind3DCanvas(container);
        container.querySelectorAll('[data-ga-shader]').forEach(function (b) {
          b.classList.toggle('active', b.getAttribute('data-ga-shader') === state.shader);
        });
      });
    });
    container.querySelectorAll('[data-ga-reg3d]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.activeRegion3D = btn.getAttribute('data-ga-reg3d');
        onReRender();
      });
    });
    container.querySelectorAll('[data-ga-export-obj]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var rid = btn.getAttribute('data-ga-export-obj');
        if (dem && dem.regions && dem.regions[rid]) exportRegionObj(dem.regions[rid]);
      });
    });
    container.querySelectorAll('[data-ga-ref]').forEach(function (g) {
      g.addEventListener('click', function () {
        var r = g.getAttribute('data-ga-ref');
        if (r && onJumpScripture) onJumpScripture(r);
      });
    });

    var sInput = container.querySelector('#gaSceneSearch');
    if (sInput) {
      sInput.addEventListener('input', function () {
        state.searchQuery = sInput.value;
        onReRender();
        var again = container.querySelector('#gaSceneSearch');
        if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
      });
    }
    var clr = container.querySelector('[data-ga-clearsearch]');
    if (clr) {
      clr.addEventListener('click', function () {
        state.searchQuery = '';
        onReRender();
      });
    }

    bind3DCanvas(container);

    // 自動把目前選中的場景按鈕捲進橫向捲軸中央
    var actChip = container.querySelector('.ga-scene-chip.active');
    var strip = container.querySelector('.ga-scene-strip');
    if (actChip && strip && strip.scrollWidth > strip.clientWidth) {
      strip.scrollLeft = Math.max(0, actChip.offsetLeft - strip.offsetLeft - (strip.clientWidth - actChip.offsetWidth) / 2);
    }
  }

  function selectScene(sceneId, layerMode) {
    if (sceneId) {
      state.subTab = 'scenes';
      state.eraFilter = 'all';
      state.searchQuery = '';
      state.sceneId = sceneId;
    }
    if (layerMode) state.layerMode = layerMode;
  }

  window.BibliaGeographyAtlas = {
    state: state,
    renderPanel: renderPanel,
    renderWorkbenchGeoCardsHtml: renderWorkbenchGeoCardsHtml,
    selectScene: selectScene
  };
})(window);
