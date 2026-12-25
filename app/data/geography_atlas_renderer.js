/* Biblia — 聖經地理與輕量極速 WebGL 3D 立體地形圖集引擎
 * 零外部依賴、純標準 GLSL ES 1.00 (100% 相容 WebGL1 / WebGL2 / 行動裝置，並內建 2D Canvas 3D 備援)：
 *  1. 創世記至啟示錄 36 大必讀地理場景（地形地質、氣候水文、地圖解經、救贖神學）
 *  2. 四圖層秒開切換：3D 立體地形 / SRTM 等高暈渲地形圖 / NASA 無雲衛星圖 / 公有領域古地圖與太空實拍
 *  3. 3D 地形模型直接由輕量內建 DEM 網格於 <15ms 即時平滑建構，並自動披覆輕量化地形／衛星貼圖，
 *     支援 360° 旋轉、縮放平移、動態日照方位、全螢幕檢視、匯出立體圖 PNG 與 Wavefront .OBJ 模型。
 */
(function (window) {
  'use strict';

  var MAP_ASSET_V = '55';

  var state = {
    subTab: 'trajectories',  // 'trajectories' | 'scenes' | 'era_economy' | 'framework' | 'dem_lab' | 'routes_places'
    eraFilter: 'all',
    sceneId: 'sc01',
    sceneMarkerIdx: 0,
    layerMode: '3d',         // '3d' | 'topo' | 'sat' | 'archival'
    searchQuery: '',
    showClimateHud: true,    // 地圖浮動人文氣候農產 HUD 圖層開關
    climographId: 'jerusalem',
    // 九大時代政經與產業狀態
    eraEconId: 'era1',
    eraEconView: 'detail',   // 'detail' | 'matrix' | 'currency'
    eraEconSearch: '',
    // 六大聖經足跡與移動軌跡狀態
    trajId: 'tr_jesus',
    trajLegIdx: 0,
    trajStopIdx: 0,
    trajLayerMode: 'topo',   // 'topo' | '3d' | 'sat'
    trajZoomFocus: true,
    // 3D 互動相機與渲染狀態
    dragMode: 'pan',         // 'pan' (左鍵/單指拖曳移動) | 'rotate' (左鍵/單指360°旋轉)
    yaw: -0.56,
    pitch: 0.60,
    zoom: 0.93,
    panX: 0.0,
    panY: 0.0,
    exag: 0,
    sunDeg: 315,
    shader: 'topo_tex',      // 'topo_tex' | 'sat_tex' | 'hypso_gpu' | 'clay_relief' | 'wire_3d'
    showPins3D: true,
    activeRegion3D: 'judea_deadsea'
  };

  var glCtxCache = null;
  var smoothDemCache = {};   // regionId -> { cols, rows, elevs: Float32Array, water: Uint8Array }
  var imageAssetCache = {};  // url -> { img, state: 'loading'|'ok'|'err', cbs }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function verUrl(p) {
    if (!p) return '';
    return p.indexOf('?') === -1 ? (p + '?v=' + MAP_ASSET_V) : p;
  }

  function fmtElev(m) {
    if (m == null || isNaN(m)) return '';
    var r = Math.round(m);
    return (r > 0 ? '+' + r : String(r)) + 'm';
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

  function findTrajectory(id) {
    var atlas = getAtlas();
    if (!atlas || !atlas.trajectories || !atlas.trajectories.length) return null;
    for (var i = 0; i < atlas.trajectories.length; i++) {
      if (atlas.trajectories[i].id === id) return atlas.trajectories[i];
    }
    return atlas.trajectories[0];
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

  function findEraEconomy(atlas, id) {
    if (!atlas || !atlas.eraEconomy || !atlas.eraEconomy.length) return null;
    for (var i = 0; i < atlas.eraEconomy.length; i++) {
      if (atlas.eraEconomy[i].id === id) return atlas.eraEconomy[i];
    }
    return atlas.eraEconomy[0];
  }

  function findClimograph(atlas, id) {
    if (!atlas || !atlas.climographs || !atlas.climographs.length) return null;
    for (var i = 0; i < atlas.climographs.length; i++) {
      if (atlas.climographs[i].id === id) return atlas.climographs[i];
    }
    return atlas.climographs[0];
  }

  /* ---------- 人文氣候浮動地圖 HUD 與雨量刻度條 ---------- */
  function buildRainGaugeHtml(minMm, maxMm) {
    var hi = Math.max(minMm || 0, maxMm || 0);
    var lo = Math.min(minMm || 0, maxMm || 0);
    var avg = (lo + hi) * 0.5;
    var pct = Math.max(4, Math.min(100, Math.round((avg / 1200) * 100)));
    var threshPct = Math.round((200 / 1200) * 100); // 200mm 無灌溉旱農極限線
    var lvl = avg < 150 ? '極乾旱荒漠' : (avg < 300 ? '半乾旱臨界' : (avg < 550 ? '地中海旱農' : '濕潤豐雨區'));
    var colClass = avg < 150 ? 'arid' : (avg < 300 ? 'semi' : (avg < 550 ? 'med' : 'wet'));
    return '<div class="ga-rain-gauge" title="年均雨量相對 200mm 旱農極限線刻度">' +
      '<div class="ga-rain-track">' +
        '<div class="ga-rain-fill ' + colClass + '" style="width:' + pct + '%"></div>' +
        '<span class="ga-rain-thresh" style="left:' + threshPct + '%" title="200mm 無灌溉旱農臨界線"></span>' +
      '</div>' +
      '<span class="ga-rain-lvl ' + colClass + '">' + lvl + '</span>' +
    '</div>';
  }

  function buildClimateHudHtml(opts) {
    if (!state.showClimateHud || !opts) return '';
    var crops = (opts.crops || []).slice(0, 4).map(function (c) {
      return '<span class="ga-hud-crop">' + esc(c) + '</span>';
    }).join('');
    return '<div class="ga-climate-hud" aria-label="人文地理與氣候摘要">' +
      '<div class="ga-climate-hud-row">' +
        '<span class="ga-hud-kpi">🌡️ ' + esc(opts.temp || '') + '</span>' +
        '<span class="ga-hud-kpi">🌧️ ' + esc(opts.rain || '') + '</span>' +
      '</div>' +
      (crops ? '<div class="ga-climate-hud-crops">🌾 ' + crops + '</div>' : '') +
      (opts.zone ? '<div class="ga-climate-hud-zone">' + esc(opts.zone) + '</div>' : '') +
    '</div>';
  }

  function renderHumanGeoDashboardHtml(sc, atlas) {
    var hg = sc && sc.humanGeo;
    if (!hg) return '';
    var eraObj = findEraEconomy(atlas, sc.eraId);
    var cropChips = (hg.crops || []).map(function (c) {
      return '<span class="ga-crop-chip">' + esc(c) + '</span>';
    }).join('');
    var indChips = (hg.industries || []).map(function (ind) {
      return '<span class="ga-ind-chip">' + esc(ind) + '</span>';
    }).join('');
    return '<section class="ga-hg-dashboard" aria-label="本場景人文地理、氣候與農產數據">' +
      '<div class="ga-hg-head">' +
        '<div class="ga-hg-head-left">' +
          '<h4 class="ga-hg-title">🌡️ 人文地理・氣候農產與地方產業檔案</h4>' +
          '<span class="ga-hg-zone-badge">' + esc(hg.climateZone) + '</span>' +
        '</div>' +
        (eraObj
          ? '<button type="button" class="kb-pill-btn ga-era-econ-jump" data-ga-openeraecon="' + esc(eraObj.id) + '">' +
              '🏛️ 深入「' + esc(eraObj.eraName.split('：')[0]) + '」政經與產業 ➔' +
            '</button>'
          : '') +
      '</div>' +
      '<div class="ga-hg-kpi-grid">' +
        '<div class="ga-hg-kpi-card">' +
          '<div class="ga-hg-kpi-lbl">🌡️ 平均溫度與冬夏節律</div>' +
          '<div class="ga-hg-kpi-val">' + esc(hg.avgTempC) + '</div>' +
          '<div class="ga-hg-temp-pills">' +
            '<span class="ga-temp-pill summer">☀️ 夏 ' + esc(hg.summerTempC) + '</span>' +
            '<span class="ga-temp-pill winter">❄️ 冬 ' + esc(hg.winterTempC) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="ga-hg-kpi-card">' +
          '<div class="ga-hg-kpi-lbl">🌧️ 年降雨量與季節水文</div>' +
          '<div class="ga-hg-kpi-val">' + esc(hg.annualRainMm) + '</div>' +
          buildRainGaugeHtml(hg.rainMinMm, hg.rainMaxMm) +
          '<div class="ga-hg-kpi-sub">' + esc(hg.rainSeason) + '</div>' +
        '</div>' +
        '<div class="ga-hg-kpi-card">' +
          '<div class="ga-hg-kpi-lbl">🌾 代表農作物與特產</div>' +
          '<div class="ga-chip-cloud">' + cropChips + '</div>' +
        '</div>' +
        '<div class="ga-hg-kpi-card">' +
          '<div class="ga-hg-kpi-lbl">⚒️ 當時地方主要產業</div>' +
          '<div class="ga-chip-cloud">' + indChips + '</div>' +
        '</div>' +
      '</div>' +
    '</section>';
  }

  /* ---------- 12 個月 WMO/IMS 聖地氣候與基色農曆互動 SVG 雙軸圖 ---------- */
  function renderClimographSvg(cg) {
    if (!cg || !cg.tempMean || !cg.rainMm) return '';
    var W = 900, H = 318;
    var padL = 56, padR = 54, padT = 62, padB = 42;
    var pw = W - padL - padR, ph = H - padT - padB;
    var maxRain = 160;
    var minT = 0, maxT = 36;
    var colW = pw / 12;

    function xCenter(i) { return padL + (i + 0.5) * colW; }
    function yRain(mm) { return padT + ph - (Math.min(maxRain, Math.max(0, mm)) / maxRain) * ph; }
    function yTemp(t) { return padT + ph - ((Math.min(maxT, Math.max(minT, t)) - minT) / (maxT - minT)) * ph; }

    var svg = '<svg class="ga-climo-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(cg.name) + ' 12 個月溫度降雨與農曆對照圖">';
    svg += '<defs>' +
      '<linearGradient id="gaRainBarGrad" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0%" stop-color="#0284c7" stop-opacity="0.90"/>' +
        '<stop offset="100%" stop-color="#38bdf8" stop-opacity="0.38"/>' +
      '</linearGradient>' +
    '</defs>';

    // 乾季背景底色（5月–9月：滴雨不降靠露水）
    var dryX = padL + 4 * colW;
    svg += '<rect x="' + dryX.toFixed(1) + '" y="' + padT + '" width="' + (5 * colW).toFixed(1) + '" height="' + ph + '" class="ga-climo-dryband"></rect>';
    svg += '<text x="' + (dryX + 2.5 * colW).toFixed(1) + '" y="' + (padT + 16) + '" text-anchor="middle" class="ga-climo-drylbl">☀️ 夏乾季（5–9 月幾乎無雨・倚靠夏夜甘露與蓄水池）</text>';

    // 頂部《基色農曆》與猶太三大朝聖節期色帶
    var seasons = [
      { s: 0, e: 2.5, lbl: '冬雨播種・除草', cls: 'winter' },
      { s: 2.5, e: 4.2, lbl: '春雨・逾越節割大麥', cls: 'spring' },
      { s: 4.2, e: 5.8, lbl: '五旬節割小麥', cls: 'wheat' },
      { s: 5.8, e: 8.2, lbl: '修葡萄・採夏果無花果', cls: 'summer' },
      { s: 8.2, e: 10.2, lbl: '住棚節・收葡萄橄欖', cls: 'autumn' },
      { s: 10.2, e: 12, lbl: '秋雨犁田撒種', cls: 'winter' }
    ];
    seasons.forEach(function (se) {
      var bx = padL + se.s * colW + 1.5;
      var bw = (se.e - se.s) * colW - 3;
      svg += '<rect x="' + bx.toFixed(1) + '" y="10" width="' + bw.toFixed(1) + '" height="24" rx="5" class="ga-climo-seband ' + se.cls + '"></rect>';
      svg += '<text x="' + (bx + bw * 0.5).toFixed(1) + '" y="26" text-anchor="middle" class="ga-climo-selbl">' + esc(se.lbl) + '</text>';
    });
    svg += '<text x="' + padL + '" y="50" class="ga-climo-axistitle rain">🌧️ 月降雨量 (mm)</text>';
    svg += '<text x="' + (W - padR) + '" y="50" text-anchor="end" class="ga-climo-axistitle temp">🌡️ 月均溫 (°C)</text>';

    // 水平網格與雙側軸標籤
    [0, 40, 80, 120, 160].forEach(function (rv) {
      var gy = yRain(rv);
      svg += '<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + gy.toFixed(1) + '" class="ga-tr-grid"></line>';
      svg += '<text x="' + (padL - 7) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" class="ga-climo-axnum rain">' + rv + '</text>';
    });
    [0, 9, 18, 27, 36].forEach(function (tv) {
      var gy = yTemp(tv);
      svg += '<text x="' + (W - padR + 7) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="start" class="ga-climo-axnum temp">' + tv + '°</text>';
    });

    // 降雨量柱狀圖 + 月份標籤（智慧避開溫度折線，100% 零重疊）
    var monthsZh = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];
    for (var i = 0; i < 12; i++) {
      var mm = cg.rainMm[i];
      var xc = xCenter(i);
      var barW = colW * 0.52;
      var by = yRain(mm);
      var tyMonth = yTemp(cg.tempMean[i]);
      var bh = Math.max(0, (padT + ph) - by);
      if (bh > 0.5) {
        svg += '<rect x="' + (xc - barW * 0.5).toFixed(1) + '" y="' + by.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="4" fill="url(#gaRainBarGrad)"></rect>';
      }
      if (mm >= 1) {
        var topLblY = Math.max(padT + 12, by - 4);
        var clashesTemp = Math.abs(topLblY - tyMonth) < 18 || Math.abs(topLblY - (tyMonth - 9)) < 14;
        if (clashesTemp && bh >= 17) {
          svg += '<text x="' + xc.toFixed(1) + '" y="' + (by + 13).toFixed(1) + '" text-anchor="middle" class="ga-climo-val-in">' + mm + '</text>';
        } else {
          var safeY = clashesTemp ? Math.min(padT + ph - 3, by + 12) : topLblY;
          svg += '<text x="' + xc.toFixed(1) + '" y="' + safeY.toFixed(1) + '" text-anchor="middle" class="ga-climo-val rain">' + mm + '</text>';
        }
      }
      svg += '<text x="' + xc.toFixed(1) + '" y="' + (H - 15) + '" text-anchor="middle" class="ga-tr-axis-txt">' + monthsZh[i] + '</text>';
    }

    // 溫度折線 + 圓點 + 數值
    var tPts = [];
    for (var j = 0; j < 12; j++) {
      tPts.push(xCenter(j).toFixed(1) + ',' + yTemp(cg.tempMean[j]).toFixed(1));
    }
    svg += '<polyline points="' + tPts.join(' ') + '" class="ga-climo-tline-casing"></polyline>';
    svg += '<polyline points="' + tPts.join(' ') + '" class="ga-climo-tline"></polyline>';
    for (var k = 0; k < 12; k++) {
      var tx = xCenter(k), ty = yTemp(cg.tempMean[k]);
      svg += '<circle cx="' + tx.toFixed(1) + '" cy="' + ty.toFixed(1) + '" r="4.5" class="ga-climo-tdot"></circle>';
      svg += '<text x="' + tx.toFixed(1) + '" y="' + (ty - 9).toFixed(1) + '" text-anchor="middle" class="ga-climo-val temp">' + cg.tempMean[k].toFixed(0) + '°</text>';
    }

    svg += '</svg>';
    return svg;
  }

  /* ==========================================================================
   * 4×4 矩陣運算（供 WebGL 與 2D 備援引擎及 3D 地標投射共用）
   * ========================================================================== */
  function mat4Identity() {
    return new Float32Array([1, 0, 0, 0,  0, 1, 0, 0,  0, 0, 1, 0,  0, 0, 0, 1]);
  }
  function mat4Multiply(a, b) {
    var o = new Float32Array(16);
    for (var i = 0; i < 4; i++) {
      var ai0 = a[i], ai1 = a[i + 4], ai2 = a[i + 8], ai3 = a[i + 12];
      o[i]      = ai0 * b[0]  + ai1 * b[1]  + ai2 * b[2]  + ai3 * b[3];
      o[i + 4]  = ai0 * b[4]  + ai1 * b[5]  + ai2 * b[6]  + ai3 * b[7];
      o[i + 8]  = ai0 * b[8]  + ai1 * b[9]  + ai2 * b[10] + ai3 * b[11];
      o[i + 12] = ai0 * b[12] + ai1 * b[13] + ai2 * b[14] + ai3 * b[15];
    }
    return o;
  }
  function mat4Perspective(fovyRad, aspect, near, far) {
    var f = 1.0 / Math.tan(fovyRad * 0.5);
    var nf = 1.0 / (near - far);
    var o = new Float32Array(16);
    o[0] = f / aspect;
    o[5] = f;
    o[10] = (far + near) * nf;
    o[11] = -1.0;
    o[14] = (2.0 * far * near) * nf;
    return o;
  }
  function mat4LookAt(eye, center, up) {
    var zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
    var zlen = Math.sqrt(zx * zx + zy * zy + zz * zz) || 1;
    zx /= zlen; zy /= zlen; zz /= zlen;
    var xx = up[1] * zz - up[2] * zy;
    var xy = up[2] * zx - up[0] * zz;
    var xz = up[0] * zy - up[1] * zx;
    var xlen = Math.sqrt(xx * xx + xy * xy + xz * xz) || 1;
    xx /= xlen; xy /= xlen; xz /= xlen;
    var yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    var o = mat4Identity();
    o[0] = xx; o[4] = xy; o[8]  = xz; o[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    o[1] = yx; o[5] = yy; o[9]  = yz; o[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    o[2] = zx; o[6] = zy; o[10] = zz; o[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    return o;
  }
  function projectPointMVP(mvp, x, y, z, viewW, viewH) {
    var cx = mvp[0] * x + mvp[4] * y + mvp[8]  * z + mvp[12];
    var cy = mvp[1] * x + mvp[5] * y + mvp[9]  * z + mvp[13];
    var cz = mvp[2] * x + mvp[6] * y + mvp[10] * z + mvp[14];
    var cw = mvp[3] * x + mvp[7] * y + mvp[11] * z + mvp[15];
    if (cw <= 0.05) return null;
    return {
      x: ((cx / cw) * 0.5 + 0.5) * viewW,
      y: (0.5 - (cy / cw) * 0.5) * viewH,
      z: cz / cw,
      w: cw
    };
  }

  /* ==========================================================================
   * 輕量秒開平滑 DEM 升頻器（直接由內建 elevGrid 2× 平滑至 ~144×116，< 8ms 零網路延遲）
   * ========================================================================== */
  function catmullRom(p0, p1, p2, p3, t) {
    var t2 = t * t, t3 = t2 * t;
    return 0.5 * (
      (2.0 * p1) +
      (-p0 + p2) * t +
      (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2 +
      (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
    );
  }

  // Target a readable silhouette at regional scales. Metres in the data never change.
  function reliefFactor(region) {
    var b = region.bbox, width = (b[3]-b[1])*111320*Math.cos((b[0]+b[2])*Math.PI/360);
    var span = Math.max(width, (b[2]-b[0])*111320);
    var relief = Math.max(100, region.maxElevM - Math.max(-430, region.minElevM));
    // Wide maps contain many ridges in a single pixel. Compress their default gain.
    var target = 0.165*span/relief;
    var auto = Math.max(4, Math.round(target <= 15 ? target : 15 + 2.6*Math.sqrt(target-15)));
    return state.exag > 0 ? state.exag : Math.round(auto*(state.exag === -1 ? 1.45 : 1)*10)/10;
  }

  function surface(lat,lon,h) {
    // Negative elevations in the Jordan depression are frequently dry land.
    if (lon>35.12 && lon<35.88 && lat>=29.58 && lat<=33.10 && h<0) {
      if (lat>=31.03 && lat<=31.78 && lon>=35.35 && lon<=35.62 && h<=-404) return [-404,255];
      if (lat>=32.7 && lat<=32.91 && lon>=35.48 && lon<=35.66 && h<=-207) return [-207,255];
      return [h,0];
    }
    return h<=0 ? [0,255] : [h,0];
  }

  function upgradeRelief(region, stage, redraw) {
    if (!region.heightmapPath || getSmoothDem(region).detailed || typeof Image === 'undefined') return;
    loadImageCached(region.heightmapPath,function(img) {
      if (!getSmoothDem(region).detailed) {
        // Leave room for the four skirts below the WebGL1 index limit.
        var tile=document.createElement('canvas'), scale=Math.min(1,Math.sqrt(61500/(img.width*img.height)));
        var cols=tile.width=Math.min(380,Math.round(img.width*scale));
        var rows=tile.height=Math.min(380,Math.round(img.height*scale));
        var ctx=tile.getContext('2d');
        ctx.imageSmoothingQuality='high';
        ctx.drawImage(img,0,0,cols,rows);
        var rgb=ctx.getImageData(0,0,cols,rows).data;
        var elevs=new Float32Array(cols*rows),water=new Uint8Array(cols*rows),b=region.bbox;
        for(var i=0;i<cols*rows;i++) {
          var lat=b[2]-Math.floor(i/cols)/(rows-1)*(b[2]-b[0]);
          var lon=b[1]+(i%cols)/(cols-1)*(b[3]-b[1]);
          var sample=surface(lat,lon,region.minElevM+rgb[i*4]*(region.maxElevM-region.minElevM)/255);
          elevs[i]=sample[0]; water[i]=sample[1];
        }
        // A gentle low-pass on continental maps suppresses isolated grid spikes.
        if (b[3]-b[1] > 6) {
          var raw=elevs.slice();
          for (var row=1;row<rows-1;row++) for (var col=1;col<cols-1;col++) {
            var at=row*cols+col;
            if (water[at]) continue;
            var total=raw[at]*4, weight=4;
            for (var dy=-1;dy<=1;dy++) for (var dx=-1;dx<=1;dx++) {
              var j=at+dy*cols+dx;
              if (j===at || water[j]) continue;
              var w=dx && dy ? 1 : 2;
              total+=raw[j]*w; weight+=w;
            }
            elevs[at]=total/weight;
          }
        }
        smoothDemCache[region.id]={cols:cols,rows:rows,elevs:elevs,water:water,detailed:true};
      }
      if (stage.isConnected) redraw();
    });
  }

  function getSmoothDem(region) {
    if (!region || !region.elevGrid) return null;
    if (smoothDemCache[region.id]) return smoothDemCache[region.id];

    var g = region.elevGrid;
    var sRows = g.length, sCols = g[0].length;
    // 2 倍平滑（總頂點約 15,000～20,000，完全符合標準 WebGL1 Uint16Array 上限 65535，0 擴充依賴！）
    var targetCols = Math.min(168, sCols * 2);
    var targetRows = Math.min(168, sRows * 2);
    var elevs = new Float32Array(targetCols * targetRows);
    var water = new Uint8Array(targetCols * targetRows);
    var minLat = region.bbox[0], minLon = region.bbox[1], maxLat = region.bbox[2], maxLon = region.bbox[3];

    function at(r, c) {
      var rr = r < 0 ? 0 : (r >= sRows ? sRows - 1 : r);
      var cc = c < 0 ? 0 : (c >= sCols ? sCols - 1 : c);
      return g[rr][cc];
    }

    for (var y = 0; y < targetRows; y++) {
      var gy = (y / (targetRows - 1)) * (sRows - 1);
      var iy = Math.floor(gy), ty = gy - iy;
      var lat = maxLat - (y / (targetRows - 1)) * (maxLat - minLat);
      for (var x = 0; x < targetCols; x++) {
        var gx = (x / (targetCols - 1)) * (sCols - 1);
        var ix = Math.floor(gx), tx = gx - ix;
        var c0 = catmullRom(at(iy - 1, ix - 1), at(iy - 1, ix), at(iy - 1, ix + 1), at(iy - 1, ix + 2), tx);
        var c1 = catmullRom(at(iy,     ix - 1), at(iy,     ix), at(iy,     ix + 1), at(iy,     ix + 2), tx);
        var c2 = catmullRom(at(iy + 1, ix - 1), at(iy + 1, ix), at(iy + 1, ix + 1), at(iy + 1, ix + 2), tx);
        var c3 = catmullRom(at(iy + 2, ix - 1), at(iy + 2, ix), at(iy + 2, ix + 1), at(iy + 2, ix + 2), tx);
        var ev = catmullRom(c0, c1, c2, c3, ty);
        var idx = y * targetCols + x;
        var lon = minLon + (x / (targetCols - 1)) * (maxLon - minLon);
        var sample = surface(lat,lon,ev);
        elevs[idx] = sample[0]; water[idx] = sample[1];
      }
    }

    var res = { cols: targetCols, rows: targetRows, elevs: elevs, water: water };
    smoothDemCache[region.id] = res;
    return res;
  }

  function sampleDemAtLatLon(demObj, region, lat, lon) {
    if (!demObj || !region) return 0;
    var minLat = region.bbox[0], minLon = region.bbox[1], maxLat = region.bbox[2], maxLon = region.bbox[3];
    var u = Math.max(0, Math.min(1, (lon - minLon) / (maxLon - minLon)));
    var v = Math.max(0, Math.min(1, (maxLat - lat) / (maxLat - minLat)));
    var gx = u * (demObj.cols - 1), gy = v * (demObj.rows - 1);
    var x0 = Math.floor(gx), y0 = Math.floor(gy);
    var x1 = Math.min(demObj.cols - 1, x0 + 1), y1 = Math.min(demObj.rows - 1, y0 + 1);
    var fx = gx - x0, fy = gy - y0;
    var e00 = demObj.elevs[y0 * demObj.cols + x0];
    var e10 = demObj.elevs[y0 * demObj.cols + x1];
    var e01 = demObj.elevs[y1 * demObj.cols + x0];
    var e11 = demObj.elevs[y1 * demObj.cols + x1];
    return (e00 * (1 - fx) + e10 * fx) * (1 - fy) + (e01 * (1 - fx) + e11 * fx) * fy;
  }

  function loadImageCached(rawPath, cb) {
    if (!rawPath) return;
    var url = verUrl(rawPath);
    var rec = imageAssetCache[url];
    if (rec) {
      if (rec.state === 'ok') { if (cb) cb(rec.img); return; }
      if (rec.state === 'err') return;
      if (cb) rec.cbs.push(cb);
      return;
    }
    var img = new Image();
    img.decoding = 'async';
    rec = imageAssetCache[url] = { img: img, state: 'loading', cbs: cb ? [cb] : [] };
    img.onload = function () {
      rec.state = 'ok';
      var list = rec.cbs; rec.cbs = [];
      list.forEach(function (fn) { try { fn(img); } catch (e) {} });
    };
    img.onerror = function () {
      rec.state = 'err';
      rec.cbs = [];
    };
    img.src = url;
  }

  /* ==========================================================================
   * 純標準 GLSL ES 1.00 WebGL 3D 著色器（零 #extension、零 GL_* 保留巨集、零 fwidth！）
   * 100% 保證在所有 Chrome / Edge / Safari / Firefox / 手機 WebGL1 & WebGL2 無錯編譯！
   * ========================================================================== */
  var VS_SRC = [
    'attribute vec3 aPos;',
    'attribute vec3 aNorm;',
    'attribute vec2 aUv;',
    'attribute vec2 aMeta;',
    'uniform mat4 uMVP;',
    'varying vec3 vPos;',
    'varying vec3 vNorm;',
    'varying vec2 vUv;',
    'varying vec2 vMeta;',
    'void main() {',
    '  vPos = aPos;',
    '  vNorm = aNorm;',
    '  vUv = aUv;',
    '  vMeta = aMeta;',
    '  gl_Position = uMVP * vec4(aPos, 1.0);',
    '}'
  ].join('\n');

  var FS_SRC = [
    'precision mediump float;',
    'varying vec3 vPos;',
    'varying vec3 vNorm;',
    'varying vec2 vUv;',
    'varying vec2 vMeta;',
    'uniform sampler2D uTex;',
    'uniform float uHasTex;',
    'uniform int uMode;',
    'uniform vec3 uSunDir;',
    'uniform vec3 uEyePos;',
    'uniform float uContourStep;',
    'uniform float uIsRift;',
    '',
    'vec3 hypsoPalette(float e, float waterMask) {',
    '  if (waterMask > 0.45) {',
    '    float d = clamp((e + 4000.0) / 4000.0, 0.0, 1.0);',
    '    return mix(vec3(0.08, 0.24, 0.44), vec3(0.16, 0.50, 0.68), d);',
    '  }',
    '  if (e < -220.0) return mix(vec3(0.10, 0.38, 0.42), vec3(0.22, 0.54, 0.49), clamp((e + 450.0) / 230.0, 0.0, 1.0));',
    '  if (e < 0.0)    return mix(vec3(0.22, 0.54, 0.49), vec3(0.51, 0.72, 0.46), clamp((e + 220.0) / 220.0, 0.0, 1.0));',
    '  if (e < 180.0)  return mix(vec3(0.51, 0.72, 0.46), vec3(0.75, 0.80, 0.52), e / 180.0);',
    '  if (e < 450.0)  return mix(vec3(0.75, 0.80, 0.52), vec3(0.88, 0.77, 0.53), (e - 180.0) / 270.0);',
    '  if (e < 850.0)  return mix(vec3(0.88, 0.77, 0.53), vec3(0.78, 0.59, 0.39), (e - 450.0) / 400.0);',
    '  if (e < 1500.0) return mix(vec3(0.78, 0.59, 0.39), vec3(0.64, 0.44, 0.29), (e - 850.0) / 650.0);',
    '  if (e < 2500.0) return mix(vec3(0.64, 0.44, 0.29), vec3(0.56, 0.42, 0.35), (e - 1500.0) / 1000.0);',
    '  return mix(vec3(0.56, 0.42, 0.35), vec3(0.96, 0.97, 0.99), clamp((e - 2500.0) / 1200.0, 0.0, 1.0));',
    '}',
    '',
    'void main() {',
    '  float elev = vMeta.x;',
    '  float flag = vMeta.y;',
    '  vec3 N = normalize(vNorm);',
    '  vec3 L = normalize(uSunDir);',
    '  vec3 V = normalize(uEyePos - vPos);',
    '',
    '  // 立體地質切面底座',
    '  if (flag > 1.5) {',
    '    float strata = 0.88 + 0.12 * sin(elev * 0.025);',
    '    vec3 rock = vec3(0.36, 0.29, 0.23) * strata;',
    '    if (elev < 0.0 && uIsRift > 0.5) rock = mix(vec3(0.20, 0.31, 0.33), rock, 0.55);',
    '    float sDiff = 0.48 + 0.52 * max(dot(N, L), 0.0);',
    '    gl_FragColor = vec4(rock * sDiff, 1.0);',
    '    return;',
    '  }',
    '',
    '  float waterMask = flag;',
    '  vec3 baseCol;',
    '  if (uMode == 0 && uHasTex > 0.5) {',
    '    baseCol = texture2D(uTex, vUv).rgb;',
    '  } else if (uMode == 2) {',
    '    baseCol = (waterMask > 0.45) ? vec3(0.54, 0.68, 0.79) : vec3(0.89, 0.85, 0.78);',
    '  } else {',
    '    baseCol = hypsoPalette(elev, waterMask);',
    '  }',
    '',
    '  float ndotl = max(dot(N, L), 0.0);',
    '  vec3 fillDir = normalize(vec3(-L.x, 0.68, -L.z));',
    '  float fill = max(dot(N, fillDir), 0.0);',
    '  float ao = 0.80 + 0.20 * clamp(N.y, 0.0, 1.0);',
    '  float lightFactor = (uMode == 0 && uHasTex > 0.5)',
    '    ? (0.48 + 0.78 * ndotl + 0.12 * fill) * ao',
    '    : (0.36 + 0.72 * ndotl + 0.18 * fill) * ao;',
    '  vec3 col = baseCol * lightFactor;',
    '',
    '  if (waterMask > 0.45) {',
    '    vec3 H = normalize(L + V);',
    '    float spec = pow(max(dot(N, H), 0.0), 42.0);',
    '    col += vec3(0.95, 0.92, 0.82) * spec * 0.38;',
    '  }',
    '',
    '  // 純數學平滑等高線與三維網格（完全不依賴任何 WebGL 擴充！）',
    '  float slope = clamp(length(N.xz), 0.0, 1.0);',
    '  if ((uMode == 1 || uMode == 2) && waterMask < 0.45) {',
    '    float stepM = max(15.0, uContourStep);',
    '    float distC = abs(fract(elev / stepM + 0.5) - 0.5);',
    '    float band = mix(0.025, 0.075, slope);',
    '    float lineA = 1.0 - smoothstep(0.0, band, distC);',
    '    float distM = abs(fract(elev / (stepM * 4.0) + 0.5) - 0.5);',
    '    float majorA = 1.0 - smoothstep(0.0, band * 0.65, distM);',
    '    col = mix(col, vec3(0.20, 0.14, 0.10), lineA * 0.22 + majorA * 0.28);',
    '    if (uIsRift > 0.5) {',
    '      float zeroA = 1.0 - smoothstep(0.0, 14.0, abs(elev));',
    '      col = mix(col, vec3(0.04, 0.58, 0.80), zeroA * 0.70);',
    '    }',
    '  }',
    '  if (uMode == 3) {',
    '    vec2 g = abs(fract(vUv * 68.0 - 0.5) - 0.5);',
    '    float wLine = 1.0 - smoothstep(0.0, 0.065, min(g.x, g.y));',
    '    col = mix(col * 0.50, vec3(0.98, 0.76, 0.24), wLine * 0.88);',
    '  }',
    '',
    '  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);',
    '}'
  ].join('\n');

  function compileShaderSafe(gl, type, src) {
    var sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.warn('Biblia 3D shader warning:', gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function initWebGLForCanvas(canvas) {
    if (glCtxCache && glCtxCache.canvas === canvas && glCtxCache.gl && !glCtxCache.gl.isContextLost()) {
      return glCtxCache;
    }
    try {
      var opts = { antialias: true, alpha: false, depth: true, preserveDrawingBuffer: true };
      var gl = canvas.getContext('webgl', opts) ||
               canvas.getContext('experimental-webgl', opts) ||
               canvas.getContext('webgl2', opts);
      if (!gl) return null;

      var vs = compileShaderSafe(gl, gl.VERTEX_SHADER, VS_SRC);
      var fs = compileShaderSafe(gl, gl.FRAGMENT_SHADER, FS_SRC);
      if (!vs || !fs) return null;

      var prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        console.warn('Biblia 3D link warning:', gl.getProgramInfoLog(prog));
        return null;
      }

      glCtxCache = {
        canvas: canvas,
        gl: gl,
        prog: prog,
        attribs: {
          aPos: gl.getAttribLocation(prog, 'aPos'),
          aNorm: gl.getAttribLocation(prog, 'aNorm'),
          aUv: gl.getAttribLocation(prog, 'aUv'),
          aMeta: gl.getAttribLocation(prog, 'aMeta')
        },
        uniforms: {
          uMVP: gl.getUniformLocation(prog, 'uMVP'),
          uTex: gl.getUniformLocation(prog, 'uTex'),
          uHasTex: gl.getUniformLocation(prog, 'uHasTex'),
          uMode: gl.getUniformLocation(prog, 'uMode'),
          uSunDir: gl.getUniformLocation(prog, 'uSunDir'),
          uEyePos: gl.getUniformLocation(prog, 'uEyePos'),
          uContourStep: gl.getUniformLocation(prog, 'uContourStep'),
          uIsRift: gl.getUniformLocation(prog, 'uIsRift')
        },
        vbo: gl.createBuffer(),
        ibo: gl.createBuffer(),
        textures: {},
        meshKey: '',
        indexCount: 0,
        geomMeta: null
      };
      return glCtxCache;
    } catch (err) {
      console.warn('Biblia WebGL init fallback:', err);
      return null;
    }
  }

  function getOrUploadTexture(ctxObj, rawPath, onReady) {
    if (!rawPath) return null;
    var url = verUrl(rawPath);
    var gl = ctxObj.gl;
    if (ctxObj.textures[url]) {
      return ctxObj.textures[url].ready ? ctxObj.textures[url].tex : null;
    }
    var entry = { tex: gl.createTexture(), ready: false };
    ctxObj.textures[url] = entry;
    var syncCall = true;
    loadImageCached(rawPath, function (img) {
      if (!ctxObj.gl || ctxObj.gl.isContextLost()) return;
      try {
        gl.bindTexture(gl.TEXTURE_2D, entry.tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        // 使用 WebGL1 100% 相容之 CLAMP_TO_EDGE + LINEAR（任何長寬比非 2 的冪皆安全無黑屏！）
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        entry.ready = true;
        if (!syncCall && onReady) onReady();
      } catch (e) {
        entry.failed = true;
      }
    });
    syncCall = false;
    return entry.ready ? entry.tex : null;
  }

  function computeTerrainTransform(region) {
    var minLat = region.bbox[0], minLon = region.bbox[1], maxLat = region.bbox[2], maxLon = region.bbox[3];
    var midLat = (minLat + maxLat) * 0.5;
    var cosLat = Math.cos(midLat * Math.PI / 180);
    var lonAspect = ((maxLon - minLon) * cosLat) / Math.max(0.005, (maxLat - minLat));
    var spanX = lonAspect >= 1 ? 2.2 : 2.2 * lonAspect;
    var spanZ = lonAspect >= 1 ? 2.2 / lonAspect : 2.2;
    var realWidthM = (maxLon - minLon) * 111320.0 * cosLat;
    var yScale = (spanX / Math.max(2200.0, realWidthM)) * reliefFactor(region);
    var refElev = (Math.max(-430,region.minElevM) + region.maxElevM)*0.38;
    var baseFloorM = Math.max(-430,region.minElevM) - Math.max(45, (region.maxElevM - Math.max(-430,region.minElevM))*0.10);
    return {
      minLat: minLat, minLon: minLon, maxLat: maxLat, maxLon: maxLon,
      spanX: spanX, spanZ: spanZ, yScale: yScale, refElev: refElev, baseFloorM: baseFloorM
    };
  }

  function buildWebGLTerrainMesh(ctxObj, region, demObj) {
    var gl = ctxObj.gl;
    var cols = demObj.cols, rows = demObj.rows;
    var key = region.id + '|' + cols + 'x' + rows + '|' + reliefFactor(region).toFixed(2);
    if (ctxObj.meshKey === key) return ctxObj.geomMeta;

    var tf = computeTerrainTransform(region);
    var surfVerts = cols * rows;
    var skirtVerts = (cols * 2 + rows * 2) * 2;
    var totalVerts = surfVerts + skirtVerts;
    var vData = new Float32Array(totalVerts * 10);

    var dxStep = tf.spanX / (cols - 1);
    var dzStep = tf.spanZ / (rows - 1);

    for (var r = 0; r < rows; r++) {
      var v = r / (rows - 1);
      var pz = (v - 0.5) * tf.spanZ;
      var rm = r > 0 ? r - 1 : 0;
      var rp = r < rows - 1 ? r + 1 : rows - 1;
      for (var c = 0; c < cols; c++) {
        var u = c / (cols - 1);
        var px = (u - 0.5) * tf.spanX;
        var idx = r * cols + c;
        var elev = demObj.elevs[idx];
        var py = (elev - tf.refElev) * tf.yScale;

        var cm = c > 0 ? c - 1 : 0;
        var cp = c < cols - 1 ? c + 1 : cols - 1;
        var dydx = ((demObj.elevs[r * cols + cp] - demObj.elevs[r * cols + cm]) * tf.yScale) / ((cp - cm || 1) * dxStep);
        var dydz = ((demObj.elevs[rp * cols + c] - demObj.elevs[rm * cols + c]) * tf.yScale) / ((rp - rm || 1) * dzStep);
        var nx = -dydx, ny = 1.0, nz = -dydz;
        var nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1.0;

        var vo = idx * 10;
        vData[vo]     = px;
        vData[vo + 1] = py;
        vData[vo + 2] = pz;
        vData[vo + 3] = nx / nl;
        vData[vo + 4] = ny / nl;
        vData[vo + 5] = nz / nl;
        vData[vo + 6] = u;
        vData[vo + 7] = v;
        vData[vo + 8] = elev;
        vData[vo + 9] = demObj.water[idx] / 255.0;
      }
    }

    var surfTris = (cols - 1) * (rows - 1) * 2;
    var skirtTris = ((cols - 1) * 2 + (rows - 1) * 2) * 2;
    var iData = new Uint16Array((surfTris + skirtTris) * 3);

    var ptr = 0;
    for (var r2 = 0; r2 < rows - 1; r2++) {
      var rowBase = r2 * cols;
      var nextBase = (r2 + 1) * cols;
      for (var c2 = 0; c2 < cols - 1; c2++) {
        var i0 = rowBase + c2;
        var i1 = i0 + 1;
        var i2 = nextBase + c2;
        var i3 = i2 + 1;
        iData[ptr++] = i0; iData[ptr++] = i2; iData[ptr++] = i1;
        iData[ptr++] = i1; iData[ptr++] = i2; iData[ptr++] = i3;
      }
    }

    // 四邊立體地層底座
    var sVertCursor = surfVerts;
    var floorY = (tf.baseFloorM - tf.refElev) * tf.yScale;
    function addSkirtEdge(count, getSurfIdx, nx, nz) {
      var startV = sVertCursor;
      for (var k = 0; k < count; k++) {
        var si = getSurfIdx(k) * 10;
        var topO = sVertCursor * 10;
        vData[topO] = vData[si]; vData[topO + 1] = vData[si + 1]; vData[topO + 2] = vData[si + 2];
        vData[topO + 3] = nx; vData[topO + 4] = 0.08; vData[topO + 5] = nz;
        vData[topO + 6] = vData[si + 6]; vData[topO + 7] = vData[si + 7];
        vData[topO + 8] = vData[si + 8]; vData[topO + 9] = 2.0;
        sVertCursor++;

        var botO = sVertCursor * 10;
        vData[botO] = vData[si]; vData[botO + 1] = floorY; vData[botO + 2] = vData[si + 2];
        vData[botO + 3] = nx; vData[botO + 4] = 0.08; vData[botO + 5] = nz;
        vData[botO + 6] = vData[si + 6]; vData[botO + 7] = vData[si + 7];
        vData[botO + 8] = tf.baseFloorM; vData[botO + 9] = 2.0;
        sVertCursor++;
      }
      for (var m = 0; m < count - 1; m++) {
        var a = startV + m * 2, b = a + 1, c3 = a + 2, d = a + 3;
        iData[ptr++] = a; iData[ptr++] = b; iData[ptr++] = c3;
        iData[ptr++] = c3; iData[ptr++] = b; iData[ptr++] = d;
      }
    }

    addSkirtEdge(cols, function (k) { return (rows - 1) * cols + k; }, 0, 1);
    addSkirtEdge(cols, function (k) { return cols - 1 - k; }, 0, -1);
    addSkirtEdge(rows, function (k) { return k * cols; }, -1, 0);
    addSkirtEdge(rows, function (k) { return (rows - 1 - k) * cols + (cols - 1); }, 1, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, ctxObj.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, vData, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ctxObj.ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, iData, gl.STATIC_DRAW);

    ctxObj.meshKey = key;
    ctxObj.indexCount = ptr;
    ctxObj.geomMeta = { cols: cols, rows: rows, triangles: Math.round(ptr / 3), tf: tf };
    return ctxObj.geomMeta;
  }

  /* ---------- 2D Canvas 3D 備援渲染器（無 WebGL 環境也能 100% 秒開立體地形！） ---------- */
  function elevColor2D(elev, isWater) {
    if (isWater) return [38, 122, 166];
    if (elev < -220) return [36, 118, 118];
    if (elev < 0)    return [68, 152, 126];
    if (elev < 180)  return [136, 188, 120];
    if (elev < 450)  return [212, 196, 134];
    if (elev < 850)  return [198, 152, 100];
    if (elev < 1600) return [164, 114, 76];
    if (elev < 2500) return [142, 108, 92];
    return [238, 240, 245];
  }

  function render3DFallback2D(canvas, region, demObj, mvp, tf, cssW, cssH, hudStats) {
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var bw = Math.round(cssW * dpr), bh = Math.round(cssH * dpr);
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw; canvas.height = bh;
    }
    ctx.save();
    ctx.scale(dpr, dpr);
    var isDark = document.documentElement.classList.contains('dark') || document.documentElement.classList.contains('oled');
    ctx.fillStyle = isDark ? '#121822' : '#eaf0f6';
    ctx.fillRect(0, 0, cssW, cssH);

    var cols = demObj.cols, rows = demObj.rows;
    var step = Math.max(2, Math.floor(Math.max(cols, rows) / 96));
    var pts = [];
    for (var r = 0; r < rows; r += step) {
      var pRow = [];
      var pz = ((r / (rows - 1)) - 0.5) * tf.spanZ;
      for (var c = 0; c < cols; c += step) {
        var px = ((c / (cols - 1)) - 0.5) * tf.spanX;
        var idx = r * cols + c;
        var e = demObj.elevs[idx];
        var py = (e - tf.refElev) * tf.yScale;
        var pr = projectPointMVP(mvp, px, py, pz, cssW, cssH);
        pRow.push({ p: pr, e: e, w: demObj.water[idx] > 120 });
      }
      pts.push(pRow);
    }

    var quads = [];
    for (var i = 0; i < pts.length - 1; i++) {
      for (var j = 0; j < pts[0].length - 1; j++) {
        var a = pts[i][j], b = pts[i][j + 1], d = pts[i + 1][j], c2 = pts[i + 1][j + 1];
        if (!a.p || !b.p || !c2.p || !d.p) continue;
        quads.push({
          a: a.p, b: b.p, c: c2.p, d: d.p,
          e: (a.e + b.e + c2.e + d.e) * 0.25,
          water: a.w && b.w && c2.w && d.w,
          dz: ((b.e-a.e)*Math.sin(state.sunDeg*Math.PI/180)/(tf.spanX/(cols-1)) -
               (d.e-a.e)*Math.cos(state.sunDeg*Math.PI/180)/(tf.spanZ/(rows-1))) * tf.yScale / step,
          depth: (a.p.w + b.p.w + c2.p.w + d.p.w) * 0.25
        });
      }
    }
    quads.sort(function (q1, q2) { return q2.depth - q1.depth; });

    for (var q = 0; q < quads.length; q++) {
      var qd = quads[q];
      var col = elevColor2D(qd.e, qd.water);
      var sh = Math.max(0.55, Math.min(1.28, qd.water ? 1 : 0.96 - qd.dz * 0.58));
      var rgb = 'rgb(' + Math.min(255, Math.round(col[0] * sh)) + ',' +
        Math.min(255, Math.round(col[1] * sh)) + ',' +
        Math.min(255, Math.round(col[2] * sh)) + ')';
      ctx.beginPath();
      ctx.moveTo(qd.a.x, qd.a.y); ctx.lineTo(qd.b.x, qd.b.y);
      ctx.lineTo(qd.c.x, qd.c.y); ctx.lineTo(qd.d.x, qd.d.y);
      ctx.closePath();
      ctx.fillStyle = rgb;
      ctx.fill();
      ctx.strokeStyle = state.shader === 'wire_3d' ? '#fbbf24' : rgb;
      ctx.lineWidth = state.shader === 'wire_3d' ? 0.65 : 0.4;
      ctx.stroke();
    }
    ctx.restore();
    if (hudStats) {
      hudStats.textContent = '🧊 3D 立體地形 (相容渲染模式) · 垂直 ' + reliefFactor(region) + '×';
    }
  }

  function focus3DCameraOnMarker(region, mk) {
    if (!region || !region.bbox || !mk) return;
    var tf = computeTerrainTransform(region);
    var u = Math.max(0, Math.min(1, (mk.lon - tf.minLon) / (tf.maxLon - tf.minLon)));
    var v = Math.max(0, Math.min(1, (tf.maxLat - mk.lat) / (tf.maxLat - tf.minLat)));
    state.panX = Math.max(-1.05, Math.min(1.05, (u - 0.5) * tf.spanX * 0.72));
    state.panY = Math.max(-1.05, Math.min(1.05, (v - 0.5) * tf.spanZ * 0.72));
    if (state.zoom < 1.25) state.zoom = 1.32;
  }

  /* ---------- 主 3D 繪製入口（WebGL 優先 + 自動 2D 備援，100% 永不卡死） ---------- */
  function render3DSceneToCanvas(stageEl, region, scene, markers, opts) {
    if (!stageEl || !region) return;
    opts = opts || {};
    var canvas = stageEl.querySelector('#ga3DCanvas');
    if (!canvas) return;
    var pinsOverlay = stageEl.querySelector('#ga3DPinsOverlay');
    var hudStats = stageEl.querySelector('#ga3DHudStats');

    var cssW = Math.max(300, canvas.clientWidth || 760);
    var cssH = Math.max(260, canvas.clientHeight || 480);
    var aspect = cssW / cssH;

    var demObj = getSmoothDem(region);
    if (!demObj) {
      if (hudStats) hudStats.textContent = '查無此區高程資料';
      return;
    }

    var tf = computeTerrainTransform(region);
    var dist = 3.15 * Math.max(1, 1.48/aspect) / Math.max(0.45, state.zoom);
    var center = [state.panX, 0.0, state.panY];
    var cosP = Math.cos(state.pitch), sinP = Math.sin(state.pitch);
    var eye = [
      center[0] + dist * cosP * Math.sin(state.yaw),
      center[1] + dist * sinP,
      center[2] + dist * cosP * Math.cos(state.yaw)
    ];
    var projMat = mat4Perspective(38.0 * Math.PI / 180.0, aspect, 0.08, 28.0);
    var viewMat = mat4LookAt(eye, center, [0, 1, 0]);
    var mvp = mat4Multiply(projMat, viewMat);

    var renderedWebGL = false;
    try {
      var ctxObj = initWebGLForCanvas(canvas);
      if (ctxObj) {
        var gl = ctxObj.gl;
        var dpr = Math.min(2, window.devicePixelRatio || 1);
        var maxW = 1440;
        var targetW = Math.min(maxW, Math.round(cssW * dpr));
        var targetH = Math.max(240, Math.round(targetW / aspect));
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        var geomMeta = buildWebGLTerrainMesh(ctxObj, region, demObj);

        var texPath = null;
        var uModeVal = 1;
        if (state.shader === 'topo_tex') { texPath = region.topoMapPath; uModeVal = 0; }
        else if (state.shader === 'sat_tex') { texPath = region.satMapPath; uModeVal = 0; }
        else if (state.shader === 'hypso_gpu') { uModeVal = 1; }
        else if (state.shader === 'clay_relief') { uModeVal = 2; }
        else if (state.shader === 'wire_3d') { uModeVal = 3; }

        var activeTex = texPath ? getOrUploadTexture(ctxObj, texPath, function () {
          render3DSceneToCanvas(stageEl, region, scene, markers, opts);
        }) : null;

        var isDark = document.documentElement.classList.contains('dark') || document.documentElement.classList.contains('oled');
        gl.viewport(0, 0, targetW, targetH);
        if (isDark) gl.clearColor(0.068, 0.092, 0.130, 1.0);
        else gl.clearColor(0.925, 0.945, 0.968, 1.0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);

        var sunRad = state.sunDeg * Math.PI / 180.0;
        var sunAlt = 34.0 * Math.PI / 180.0;
        var sunDir = [
          Math.cos(sunAlt) * Math.sin(sunRad),
          Math.sin(sunAlt),
          -Math.cos(sunAlt) * Math.cos(sunRad)
        ];

        gl.useProgram(ctxObj.prog);
        gl.uniformMatrix4fv(ctxObj.uniforms.uMVP, false, mvp);
        gl.uniform3fv(ctxObj.uniforms.uSunDir, sunDir);
        gl.uniform3fv(ctxObj.uniforms.uEyePos, eye);
        gl.uniform1i(ctxObj.uniforms.uMode, uModeVal);
        gl.uniform1f(ctxObj.uniforms.uContourStep, region.contourStepM || 150);
        var isRiftReg = (region.id === 'levant_full' || region.id === 'judea_deadsea' || region.id === 'galilee_north' || region.id === 'holy_land') ? 1.0 : 0.0;
        gl.uniform1f(ctxObj.uniforms.uIsRift, isRiftReg);

        if (activeTex) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, activeTex);
          gl.uniform1i(ctxObj.uniforms.uTex, 0);
          gl.uniform1f(ctxObj.uniforms.uHasTex, 1.0);
        } else {
          gl.uniform1f(ctxObj.uniforms.uHasTex, 0.0);
        }

        var stride = 40;
        gl.bindBuffer(gl.ARRAY_BUFFER, ctxObj.vbo);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ctxObj.ibo);
        gl.enableVertexAttribArray(ctxObj.attribs.aPos);
        gl.vertexAttribPointer(ctxObj.attribs.aPos, 3, gl.FLOAT, false, stride, 0);
        gl.enableVertexAttribArray(ctxObj.attribs.aNorm);
        gl.vertexAttribPointer(ctxObj.attribs.aNorm, 3, gl.FLOAT, false, stride, 12);
        gl.enableVertexAttribArray(ctxObj.attribs.aUv);
        gl.vertexAttribPointer(ctxObj.attribs.aUv, 2, gl.FLOAT, false, stride, 24);
        gl.enableVertexAttribArray(ctxObj.attribs.aMeta);
        gl.vertexAttribPointer(ctxObj.attribs.aMeta, 2, gl.FLOAT, false, stride, 32);

        gl.drawElements(gl.TRIANGLES, ctxObj.indexCount, gl.UNSIGNED_SHORT, 0);
        renderedWebGL = true;

        if (hudStats) {
          var texNote = (uModeVal === 0 && !activeTex) ? ' · 載入貼圖中' : '';
          hudStats.textContent = '🧊 SRTM 3D 立體地形 (' + geomMeta.cols + '×' + geomMeta.rows + ' · ' +
            Math.round(geomMeta.triangles / 1000) + 'K 三角面) · 垂直 ' + reliefFactor(region) + '×' + texNote;
        }
      }
    } catch (glErr) {
      console.warn('Biblia WebGL render fallback to 2D:', glErr);
      glCtxCache = null;
    }

    if (!renderedWebGL) {
      render3DFallback2D(canvas, region, demObj, mvp, tf, cssW, cssH, hudStats);
    }

    // 投射 3D 聖經路線與地標旗桿
    if (pinsOverlay) {
      if (!state.showPins3D) {
        pinsOverlay.innerHTML = '';
      } else {
        var svgParts = ['<svg class="ga-3d-pins-svg" viewBox="0 0 ' + cssW + ' ' + cssH + '">'];

        if (scene && scene.pathCoords && scene.pathCoords.length > 1) {
          // 長線段（平原、海路）依圖幅比例內插，貼著地表走；足跡離開本區圖幅時斷開，不跨越空白相連
          var runs = [[]], dense = true;
          for (var s = 0; s < scene.pathCoords.length - 1; s++) {
            var pA = scene.pathCoords[s], pB = scene.pathCoords[s + 1];
            var steps = dense ? Math.max(1, Math.ceil(80 * Math.max(Math.abs(pB[0] - pA[0]) / (tf.maxLat - tf.minLat), Math.abs(pB[1] - pA[1]) / (tf.maxLon - tf.minLon)))) : 12;
            for (var st = s ? 1 : 0; st <= steps; st++) {
              var t = st / steps;
              var lat = pA[0] + (pB[0] - pA[0]) * t;
              var lon = pA[1] + (pB[1] - pA[1]) * t;
              if (lat < tf.minLat || lat > tf.maxLat || lon < tf.minLon || lon > tf.maxLon) {
                if (dense && runs[runs.length - 1].length) runs.push([]);
                continue;
              }
              var wx = (((lon - tf.minLon) / (tf.maxLon - tf.minLon)) - 0.5) * tf.spanX;
              var wz = (((tf.maxLat - lat) / (tf.maxLat - tf.minLat)) - 0.5) * tf.spanZ;
              var surfE = sampleDemAtLatLon(demObj, region, lat, lon);
              var wy = (surfE - tf.refElev) * tf.yScale + 0.012;
              var pr = projectPointMVP(mvp, wx, wy, wz, cssW, cssH);
              if (pr) runs[runs.length - 1].push(pr.x.toFixed(1) + ',' + pr.y.toFixed(1));
            }
          }
          var rStroke = opts.routeColor ? (' style="stroke:' + esc(opts.routeColor) + '"') : '';
          runs = runs.filter(function (r) { return r.length > 1; });
          runs.forEach(function (r) { svgParts.push('<polyline points="' + r.join(' ') + '" class="ga-3d-route-casing"></polyline>'); });
          runs.forEach(function (r) { svgParts.push('<polyline points="' + r.join(' ') + '" class="ga-3d-route-line"' + rStroke + '></polyline>'); });
        }

        var projectedPins = [];
        var activeIdx = typeof opts.activeStopIdx === 'number' ? opts.activeStopIdx : -1;
        var pinAccent = opts.routeColor || '#b45309';
        (markers || []).forEach(function (mk, idx) {
          if (mk.lat < tf.minLat || mk.lat > tf.maxLat || mk.lon < tf.minLon || mk.lon > tf.maxLon) return;
          var wx = (((mk.lon - tf.minLon) / (tf.maxLon - tf.minLon)) - 0.5) * tf.spanX;
          var wz = (((tf.maxLat - mk.lat) / (tf.maxLat - tf.minLat)) - 0.5) * tf.spanZ;
          var surfE = sampleDemAtLatLon(demObj, region, mk.lat, mk.lon);
          var wy = (surfE - tf.refElev) * tf.yScale;
          var baseP = projectPointMVP(mvp, wx, wy, wz, cssW, cssH);
          var tipP = projectPointMVP(mvp, wx, wy + 0.11, wz, cssW, cssH);
          if (!baseP || !tipP || baseP.x < -30 || baseP.x > cssW + 30 || baseP.y < -30 || baseP.y > cssH + 30) return;
          projectedPins.push({ mk: mk, idx: mk.seq || (idx + 1), arrIdx: idx, isAct: idx === activeIdx, baseP: baseP, tipP: tipP });
        });

        projectedPins.sort(function (a, b) {
          if (a.isAct !== b.isAct) return a.isAct ? 1 : -1;
          return b.baseP.w - a.baseP.w;
        });

        var placedTagBoxes = [];
        function tagOverlaps(x, y, w, h) {
          for (var i = 0; i < placedTagBoxes.length; i++) {
            var b = placedTagBoxes[i];
            if (x < b.x + b.w + 4 && x + w + 4 > b.x && y < b.y + b.h + 3 && y + h + 3 > b.y) return true;
          }
          return false;
        }
        projectedPins.forEach(function (item) {
          var bx = item.baseP.x, by = item.baseP.y;
          var tx = item.tipP.x, ty = Math.min(by - 20, item.tipP.y);
          var cleanN = item.mk.n.split(/\s*[（(]/)[0];
          var shortN = opts.compactLabels ? cleanN : (cleanN + ' ' + fmtElev(item.mk.elevM));
          // 區分全形中文與半形數字估算實際像素寬度
          var estW = 14;
          for (var chI = 0; chI < shortN.length; chI++) {
            estW += shortN.charCodeAt(chI) > 255 ? 11.2 : 6.4;
          }
          var tagW = Math.round(estW);
          var tagH = 19;
          var candidates = [
            [tx - tagW / 2, ty - 29],
            [tx + 14, ty - 10],
            [tx - tagW - 14, ty - 10],
            [tx - tagW / 2, ty - 52],
            [tx + 14, ty - 34],
            [tx - tagW - 14, ty - 34],
            [tx - tagW / 2, ty + 14],
            [tx + 14, ty + 14],
            [tx - tagW - 14, ty + 14],
            [tx - tagW / 2, ty - 75],
            [tx + 38, ty - 50],
            [tx - tagW - 38, ty - 50],
            [tx + 46, ty - 10],
            [tx - tagW - 46, ty - 10],
            [tx + 38, ty + 32],
            [tx - tagW - 38, ty + 32],
            [tx - tagW / 2, ty - 98],
            [tx - tagW / 2, ty + 42],
            [tx + 68, ty - 30],
            [tx - tagW - 68, ty - 30]
          ];
          var lx = Math.max(4, Math.min(cssW - tagW - 4, candidates[0][0]));
          var ly = Math.max(36, Math.min(cssH - tagH - 26, candidates[0][1]));
          for (var cI = 0; cI < candidates.length; cI++) {
            var cx = Math.max(4, Math.min(cssW - tagW - 4, candidates[cI][0]));
            var cy = Math.max(36, Math.min(cssH - tagH - 26, candidates[cI][1]));
            if (!tagOverlaps(cx, cy, tagW, tagH)) { lx = cx; ly = cy; break; }
          }
          placedTagBoxes.push({ x: lx, y: ly, w: tagW, h: tagH });

          var pinDataAttr = opts.isTrajectory
            ? ('data-ga-trajstop="' + item.arrIdx + '"')
            : ('data-ga-scenemk="' + item.arrIdx + '" data-ga-ref="' + esc(item.mk.ref) + '"');
          var dotFill = item.isAct ? '#ef4444' : pinAccent;
          var tagStroke = item.isAct ? '#fde047' : 'rgba(251,191,36,0.78)';
          var tagBg = item.isAct ? 'rgba(127,29,29,0.95)' : 'rgba(15,23,42,0.88)';
          var poleTopY = item.isAct ? (ty - 10) : ty;
          svgParts.push('<g class="ga-3d-pin-g' + (item.isAct ? ' active' : '') + '" ' + pinDataAttr + ' role="button" tabindex="0">');
          if (item.isAct) {
            svgParts.push('<ellipse cx="' + bx.toFixed(1) + '" cy="' + by.toFixed(1) + '" rx="17" ry="8.5" fill="rgba(239,68,68,0.22)" stroke="#fde047" stroke-width="2" class="ga-radar-ring"></ellipse>');
            svgParts.push('<ellipse cx="' + bx.toFixed(1) + '" cy="' + by.toFixed(1) + '" rx="9" ry="4.5" fill="rgba(250,204,21,0.52)" stroke="#fff" stroke-width="1.3"></ellipse>');
          } else {
            svgParts.push('<ellipse cx="' + bx.toFixed(1) + '" cy="' + by.toFixed(1) + '" rx="4.6" ry="2.3" fill="rgba(0,0,0,0.42)"></ellipse>');
          }
          svgParts.push('<line x1="' + bx.toFixed(1) + '" y1="' + by.toFixed(1) + '" x2="' + tx.toFixed(1) + '" y2="' + poleTopY.toFixed(1) + '" stroke="' + (item.isAct ? '#fde047' : '#f59e0b') + '" stroke-width="' + (item.isAct ? '3' : '2') + '"></line>');
          if (Math.hypot((lx + tagW / 2) - tx, (ly + tagH / 2) - poleTopY) > 28) {
            svgParts.push('<line x1="' + tx.toFixed(1) + '" y1="' + poleTopY.toFixed(1) + '" x2="' + (lx + tagW / 2).toFixed(1) + '" y2="' + (ly + tagH / 2).toFixed(1) + '" stroke="' + (item.isAct ? '#fde047' : 'rgba(251,191,36,0.72)') + '" stroke-width="' + (item.isAct ? '1.6' : '1.2') + '" stroke-dasharray="2 2"></line>');
          }
          if (item.isAct) {
            svgParts.push('<circle cx="' + tx.toFixed(1) + '" cy="' + poleTopY.toFixed(1) + '" r="17.5" fill="rgba(250,204,21,0.34)" stroke="#fde047" stroke-width="1.6" class="ga-radar-ring"></circle>');
          }
          svgParts.push('<circle cx="' + tx.toFixed(1) + '" cy="' + poleTopY.toFixed(1) + '" r="' + (item.isAct ? '11.5' : '9.5') + '" fill="' + esc(dotFill) + '" stroke="#fff" stroke-width="' + (item.isAct ? '2.4' : '1.8') + '"></circle>');
          svgParts.push('<text x="' + tx.toFixed(1) + '" y="' + (poleTopY + 3.8).toFixed(1) + '" text-anchor="middle" fill="#fff" font-size="10.5" font-weight="800">' + item.idx + '</text>');
          svgParts.push('<rect x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '" width="' + tagW.toFixed(1) + '" height="' + tagH + '" rx="5" fill="' + tagBg + '" stroke="' + tagStroke + '" stroke-width="' + (item.isAct ? '1.8' : '1') + '"></rect>');
          svgParts.push('<text x="' + (lx + tagW / 2).toFixed(1) + '" y="' + (ly + 13.2).toFixed(1) + '" text-anchor="middle" fill="' + (item.isAct ? '#fef08a' : '#fef3c7') + '" font-size="10.5" font-weight="700">' + esc(shortN) + '</text>');
          svgParts.push('</g>');
        });

        svgParts.push('</svg>');
        pinsOverlay.innerHTML = svgParts.join('');
      }
    }

    stageEl._lastRenderState = { region: region, scene: scene, markers: markers, opts: opts, mvp: mvp, tf: tf, demObj: demObj };
  }

  /* ---------- 儲存目前 3D 立體地形圖為 PNG ---------- */
  function export3DSnapshotPng(stageEl) {
    if (!stageEl || !stageEl._lastRenderState) return;
    var glCanvas = stageEl.querySelector('#ga3DCanvas');
    if (!glCanvas || !glCanvas.width) return;

    var st = stageEl._lastRenderState;
    var outW = glCanvas.width, outH = glCanvas.height;
    var outCanvas = document.createElement('canvas');
    outCanvas.width = outW; outCanvas.height = outH;
    var c2d = outCanvas.getContext('2d');
    c2d.drawImage(glCanvas, 0, 0, outW, outH);

    var scaleF = outH / 720.0;
    if (state.showPins3D && st.markers) {
      st.markers.forEach(function (mk, idx) {
        if (mk.lat < st.tf.minLat || mk.lat > st.tf.maxLat || mk.lon < st.tf.minLon || mk.lon > st.tf.maxLon) return;
        var wx = (((mk.lon - st.tf.minLon) / (st.tf.maxLon - st.tf.minLon)) - 0.5) * st.tf.spanX;
        var wz = (((st.tf.maxLat - mk.lat) / (st.tf.maxLat - st.tf.minLat)) - 0.5) * st.tf.spanZ;
        var surfE = sampleDemAtLatLon(st.demObj, st.region, mk.lat, mk.lon);
        var wy = (surfE - st.tf.refElev) * st.tf.yScale;
        var baseP = projectPointMVP(st.mvp, wx, wy, wz, outW, outH);
        var tipP = projectPointMVP(st.mvp, wx, wy + 0.11, wz, outW, outH);
        if (!baseP || !tipP) return;
        var ty = Math.min(baseP.y - 26 * scaleF, tipP.y);
        c2d.strokeStyle = '#f59e0b'; c2d.lineWidth = 2.4 * scaleF;
        c2d.beginPath(); c2d.moveTo(baseP.x, baseP.y); c2d.lineTo(tipP.x, ty); c2d.stroke();
        c2d.fillStyle = '#b45309'; c2d.strokeStyle = '#fff'; c2d.lineWidth = 2 * scaleF;
        c2d.beginPath(); c2d.arc(tipP.x, ty, 11 * scaleF, 0, Math.PI * 2); c2d.fill(); c2d.stroke();
        c2d.fillStyle = '#fff'; c2d.font = 'bold ' + Math.round(11 * scaleF) + 'px sans-serif'; c2d.textAlign = 'center';
        c2d.fillText(String(idx + 1), tipP.x, ty + 4 * scaleF);
        var lbl = mk.n.split(/\s*\(/)[0] + ' ' + fmtElev(mk.elevM);
        c2d.font = 'bold ' + Math.round(12 * scaleF) + 'px sans-serif';
        var tw = c2d.measureText(lbl).width + 16 * scaleF;
        c2d.fillStyle = 'rgba(15,23,42,0.86)';
        c2d.fillRect(tipP.x - tw / 2, ty - 34 * scaleF, tw, 20 * scaleF);
        c2d.fillStyle = '#fef3c7';
        c2d.fillText(lbl, tipP.x, ty - 20 * scaleF);
      });
    }

    outCanvas.toBlob(function (blob) {
      if (!blob) return;
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'biblia_3d_' + st.region.id + '.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    }, 'image/png');
  }

  /* ---------- 即時匯出輕量精準 Wavefront .OBJ 3D 地形模型 ---------- */
  function exportRegionObj(region) {
    if (!region) return;
    var demObj = getSmoothDem(region);
    if (!demObj) return;
    var cols = demObj.cols, rows = demObj.rows;
    var minLat = region.bbox[0], minLon = region.bbox[1], maxLat = region.bbox[2], maxLon = region.bbox[3];
    var midLat = (minLat + maxLat) * 0.5;
    var widthKm = (maxLon - minLon) * 111.32 * Math.cos(midLat * Math.PI / 180);
    var heightKm = (maxLat - minLat) * 110.54;
    var scaleKm = 120.0 / Math.max(widthKm, heightKm);

    var lines = [
      '# Biblia 3D Biblical Terrain Model (NASA SRTM DEM Public Domain)',
      '# Region: ' + region.id + ' (' + region.nameEn + ')',
      '# Mesh: ' + cols + 'x' + rows + ' | Elevation: ' + region.minElevM + 'm to +' + region.maxElevM + 'm',
      'o biblia_' + region.id
    ];
    for (var r = 0; r < rows; r++) {
      var v = r / (rows - 1);
      var z = (v - 0.5) * heightKm * scaleKm;
      for (var c = 0; c < cols; c++) {
        var u = c / (cols - 1);
        var x = (u - 0.5) * widthKm * scaleKm;
        var y = (demObj.elevs[r * cols + c] / 1000.0) * scaleKm * reliefFactor(region);
        lines.push('v ' + x.toFixed(3) + ' ' + y.toFixed(3) + ' ' + z.toFixed(3));
        lines.push('vt ' + u.toFixed(4) + ' ' + (1.0 - v).toFixed(4));
      }
    }
    for (var r2 = 0; r2 < rows - 1; r2++) {
      for (var c2 = 0; c2 < cols - 1; c2++) {
        var i1 = r2 * cols + c2 + 1;
        var i2 = i1 + 1;
        var i3 = (r2 + 1) * cols + c2 + 2;
        var i4 = i3 - 1;
        lines.push('f ' + i1 + '/' + i1 + ' ' + i4 + '/' + i4 + ' ' + i3 + '/' + i3 + ' ' + i2 + '/' + i2);
      }
    }
    var blob = new Blob([lines.join('\n')], { type: 'model/obj;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'biblia_3d_terrain_' + region.id + '.obj';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  /* ---------- 建立共用的 3D 舞台 HTML（精簡雙層專業工作帶，釋放最大 3D 視野） ---------- */
  function build3DStageHtml(region, titlePrefix, climateHudHtml) {
    var isPan = state.dragMode === 'pan';
    var shaders = [
      ['topo_tex', '🏔️ 等高地形貼圖'],
      ['sat_tex', '🛰️ 衛星影像貼圖'],
      ['hypso_gpu', '🧭 動態等高地貌'],
      ['clay_relief', '🪨 立體浮雕'],
      ['wire_3d', '🕸️ 三維網格']
    ];
    var exags = [0,-1,1,2,3,5,7,10,15,25,40,60].filter(function (v) { return v <= 15 || v === state.exag || region.bbox[3]-region.bbox[1]>2; });
    return '<div class="ga-3d-stage" id="ga3DStageBox" data-region="' + esc(region.id) + '">' +
      '<div class="ga-3d-toolbar ga-3d-mainbar">' +
        '<div class="ga-3d-ctl-group ga-seg-pill">' +
          '<button type="button" class="ga-mini-btn ga-mode-btn' + (isPan ? ' active' : '') + '" data-ga-dragmode="pan" title="左鍵或單指拖曳自由平移移動 3D 地形">✋ 移動</button>' +
          '<button type="button" class="ga-mini-btn ga-mode-btn' + (!isPan ? ' active' : '') + '" data-ga-dragmode="rotate" title="左鍵或單指拖曳 360° 旋轉與俯仰角度">🔄 旋轉</button>' +
          '<button type="button" class="ga-mini-btn" data-ga-recenter="1" title="將 3D 地形移回正中央">⌖ 置中</button>' +
        '</div>' +
        '<div class="ga-3d-ctl-group">' +
          '<select id="gaShaderSelect" class="ga-3d-select" aria-label="3D 圖層著色模式" title="切換 3D 地形表面貼圖與著色模式">' +
            shaders.map(function (m) {
              return '<option value="' + m[0] + '"' + (state.shader === m[0] ? ' selected' : '') + '>' + m[1] + '</option>';
            }).join('') +
          '</select>' +
          '<select id="gaExagSelect" class="ga-3d-select ga-3d-select-sm" aria-label="高程誇張倍率" title="調整海拔立體起伏倍率">' +
            exags.map(function (v) {
              return '<option value="' + v + '"' + (state.exag === v ? ' selected' : '') + '>' + (v===0 ? '自動山勢' : v===-1 ? '強化山勢' : v===1 ? '原比例 1×' : '垂直 '+v+'×') + '</option>';
            }).join('') +
          '</select>' +
          '<select id="gaCamSelect" class="ga-3d-select ga-3d-select-sm" aria-label="相機預設視角" title="切換 3D 預設鏡頭視角">' +
            '<option value="classic">🎥 經典斜視</option>' +
            '<option value="low">🦅 低空俯衝</option>' +
            '<option value="east">🌅 東向西眺</option>' +
            '<option value="top">🧭 垂直俯視</option>' +
          '</select>' +
        '</div>' +
      '</div>' +
      '<div class="ga-3d-toolbar ga-3d-subbar">' +
        '<div class="ga-3d-ctl-group">' +
          '<label class="ga-sun-label" title="拖動改變太陽照射方位角，觀察山谷雨影與裂谷光影">' +
            '<span>☀️ <strong id="gaSunDegVal">' + state.sunDeg + '°</strong></span>' +
            '<input type="range" id="gaSunSlider" min="0" max="360" step="5" value="' + state.sunDeg + '" class="ga-sun-slider">' +
          '</label>' +
          '<button type="button" class="ga-mini-btn' + (state.showPins3D ? ' active' : '') + '" data-ga-togglepins="1" title="顯示或隱藏 3D 經文地標旗桿">📍 地標</button>' +
        '</div>' +
        '<div class="ga-3d-ctl-group">' +
          '<button type="button" class="ga-mini-btn" data-ga-zoom="1.25" title="放大">＋</button>' +
          '<button type="button" class="ga-mini-btn" data-ga-zoom="0.8" title="縮小">－</button>' +
          '<button type="button" class="ga-mini-btn" data-ga-fullscreen="1" title="切換全螢幕檢視">⛶ 全螢幕</button>' +
          '<button type="button" class="ga-mini-btn ga-export-btn" data-ga-snap="1" title="儲存目前 3D 立體地形為 PNG 圖檔">📸 截圖</button>' +
          '<button type="button" class="ga-mini-btn" data-ga-export-obj="' + esc(region.id) + '" title="匯出 Wavefront .OBJ 三維地形模型">📥 .OBJ</button>' +
        '</div>' +
      '</div>' +
      '<div class="ga-3d-viewport">' +
        '<canvas id="ga3DCanvas" class="ga-3d-canvas ' + (isPan ? 'mode-pan' : 'mode-rotate') + '" tabindex="0" aria-label="' + esc(titlePrefix || region.nameZh) + ' 3D 立體地形圖（支援拖曳移動、旋轉與縮放）"></canvas>' +
        '<div id="ga3DPinsOverlay" class="ga-3d-pins-overlay"></div>' +
        '<div id="ga3DHudStats" class="ga-3d-hud-stats">正在繪製 3D 地形…</div>' +
        (climateHudHtml || '') +
        '<div class="ga-3d-navpad" role="group" aria-label="3D 地形移動與旋轉控制盤">' +
          '<div class="ga-3d-dpad">' +
            '<span class="ga-dpad-blank"></span>' +
            '<button type="button" class="ga-dpad-btn" data-ga-pan="0,1" title="向上移動地形 (W / ↑)">▲</button>' +
            '<span class="ga-dpad-blank"></span>' +
            '<button type="button" class="ga-dpad-btn" data-ga-pan="1,0" title="向左移動地形 (A / ←)">◀</button>' +
            '<button type="button" class="ga-dpad-btn ga-dpad-center" data-ga-recenter="1" title="地形置中 (R)">⌖</button>' +
            '<button type="button" class="ga-dpad-btn" data-ga-pan="-1,0" title="向右移動地形 (D / →)">▶</button>' +
            '<span class="ga-dpad-blank"></span>' +
            '<button type="button" class="ga-dpad-btn" data-ga-pan="0,-1" title="向下移動地形 (S / ↓)">▼</button>' +
            '<span class="ga-dpad-blank"></span>' +
          '</div>' +
          '<div class="ga-3d-rot-row">' +
            '<button type="button" class="ga-dpad-btn" data-ga-rot="-0.28" title="左轉視角 (Q)">↺</button>' +
            '<button type="button" class="ga-dpad-btn" data-ga-rot="0.28" title="右轉視角 (E)">↻</button>' +
          '</div>' +
        '</div>' +
        '<div id="ga3DHudHelp" class="ga-3d-hud-help">' +
          (isPan
            ? '✋ 左鍵／單指拖曳移動地形 · 右鍵／Shift+拖曳 360°旋轉 · Ctrl／⌘＋滾輪／雙指縮放平移 · 方向鍵微移'
            : '🔄 左鍵／單指 360°旋轉 · 右鍵／Shift+拖曳／雙指移動地形 · Ctrl／⌘＋滾輪縮放 · 方向鍵微移') +
        '</div>' +
      '</div>' +
    '</div>';
  }

  /* ---------- 經緯對齊疊層 SVG（疊加於等高地形圖與衛星圖之上） ---------- */
  function buildGeoOverlaySvg(scene, region) {
    if (!scene || !region || !region.bbox) return '';
    var minLat = region.bbox[0], minLon = region.bbox[1], maxLat = region.bbox[2], maxLon = region.bbox[3];
    var rawW = region.imgW || 1080, rawH = region.imgH || 810;
    var W = 1000;
    var H = Math.round(1000 * (rawH / rawW));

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

    if (scene.pathCoords && scene.pathCoords.length > 1) {
      var pts = scene.pathCoords.map(function (p) {
        return projX(p[1]).toFixed(1) + ',' + projY(p[0]).toFixed(1);
      }).join(' ');
      if (pts) {
        svg += '<polyline points="' + pts + '" class="ga-route-casing"></polyline>';
        svg += '<polyline points="' + pts + '" class="ga-route-line"></polyline>';
      }
    }

    var placed = [];
    function collides(box) {
      for (var i = 0; i < placed.length; i++) {
        var b = placed[i];
        if (box.x < b.x + b.w && box.x + box.w > b.x && box.y < b.y + b.h && box.y + box.h > b.y) return true;
      }
      return false;
    }

    var activeMkIdx = typeof state.sceneMarkerIdx === 'number' ? state.sceneMarkerIdx : -1;
    var normalPinsSvg = '';
    var activePinSvg = '';

    (scene.markers || []).forEach(function (mk, idx) {
      if (!inBox(mk.lat, mk.lon)) return;
      var x = Math.max(20, Math.min(W - 20, projX(mk.lon)));
      var y = Math.max(20, Math.min(H - 20, projY(mk.lat)));
      placed.push({ x: x - 16, y: y - 16, w: 32, h: 32 });

      var shortName = mk.n.split(/\s*\(/)[0];
      var elevTxt = fmtElev(mk.elevM);
      var fullLabel = shortName + (elevTxt ? ' ' + elevTxt : '');
      var estW = 20;
      for (var ci = 0; ci < fullLabel.length; ci++) estW += fullLabel.charCodeAt(ci) > 255 ? 13.5 : 7.5;
      var bw = Math.min(310, Math.round(estW));
      var bh = 27;

      var candidates = [
        { dx: 18, dy: -14 }, { dx: -18 - bw, dy: -14 },
        { dx: -bw / 2, dy: -44 }, { dx: -bw / 2, dy: 20 },
        { dx: 20, dy: 16 }, { dx: -20 - bw, dy: 16 },
        { dx: -bw / 2, dy: -74 }, { dx: -bw / 2, dy: 50 }
      ];
      var chosen = candidates[0];
      for (var c = 0; c < candidates.length; c++) {
        var bx = x + candidates[c].dx, by = y + candidates[c].dy;
        var box = { x: bx, y: by, w: bw, h: bh };
        if (bx >= 6 && bx + bw <= W - 6 && by >= 6 && by + bh <= H - 6 && !collides(box)) {
          chosen = candidates[c];
          placed.push(box);
          break;
        }
      }
      var lx = Math.max(6, Math.min(W - bw - 6, x + chosen.dx));
      var ly = Math.max(6, Math.min(H - bh - 6, y + chosen.dy));
      var isAct = idx === activeMkIdx;

      var g = '<g class="ga-pin-group' + (isAct ? ' active' : '') + '" data-ga-scenemk="' + idx + '" data-ga-ref="' + esc(mk.ref) + '" role="button" tabindex="0" aria-label="' + esc(mk.n + ' ' + mk.ref) + '">';
      if (isAct) {
        g += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="30" class="ga-pin-radar ga-radar-ring"></circle>';
        g += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="21" class="ga-pin-pulse active"></circle>';
      } else {
        g += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="18" class="ga-pin-pulse"></circle>';
      }
      if (Math.hypot((lx + bw * 0.5) - x, (ly + bh * 0.5) - y) > 36) {
        g += '<line x1="' + x.toFixed(1) + '" y1="' + y.toFixed(1) + '" x2="' + (lx + bw * 0.5).toFixed(1) + '" y2="' + (ly + bh * 0.5).toFixed(1) + '" stroke="' + (isAct ? '#fde047' : 'rgba(255,255,255,0.72)') + '" stroke-width="' + (isAct ? '2' : '1.3') + '" stroke-dasharray="3 2"></line>';
      }
      g += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (isAct ? '14.5' : '12.5') + '" class="ga-pin-dot' + (isAct ? ' active' : '') + '" filter="url(#gaPinShadow)"></circle>';
      g += '<text x="' + x.toFixed(1) + '" y="' + (y + 4.5).toFixed(1) + '" class="ga-pin-num">' + (idx + 1) + '</text>';
      g += '<rect x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + bh + '" rx="6" class="ga-pin-tag-bg' + (isAct ? ' active' : '') + '" filter="url(#gaPinShadow)"></rect>';
      g += '<text x="' + (lx + bw * 0.5).toFixed(1) + '" y="' + (ly + 18.5).toFixed(1) + '" text-anchor="middle" class="ga-pin-tag-text' + (isAct ? ' active' : '') + '">' + esc(fullLabel) + '</text>';
      g += '</g>';

      if (isAct) activePinSvg += g;
      else normalPinsSvg += g;
    });

    svg += normalPinsSvg + activePinSvg + '</svg>';
    return svg;
  }

  /* ---------- 真實 SRTM 海拔地形剖面圖 SVG ---------- */
  function renderTransectSvg(tr) {
    if (!tr || !tr.samples || !tr.samples.length) return '';
    var W = 900, H = 260;
    var padL = 60, padR = 28, padT = 36, padB = 42;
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
    var pts = tr.samples.map(function (s) { return X(s[0]).toFixed(1) + ',' + Y(s[1]).toFixed(1); });
    var areaPath = 'M ' + padL + ',' + (padT + ph) + ' L ' + pts.join(' L ') + ' L ' + (padL + pw) + ',' + (padT + ph) + ' Z';
    var linePath = 'M ' + pts.join(' L ');

    var stepY = spanE > 2400 ? 1000 : (spanE > 1200 ? 500 : (spanE > 500 ? 250 : 100));
    var grids = '';
    for (var gv = Math.ceil(minE / stepY) * stepY; gv <= maxE; gv += stepY) {
      var gy = Y(gv);
      grids += '<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (padL + pw) + '" y2="' + gy.toFixed(1) + '" class="' + (gv === 0 ? 'ga-tr-zeroline' : 'ga-tr-grid') + '"></line>';
      grids += '<text x="' + (padL - 8) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" class="ga-tr-axis-txt">' + (gv > 0 ? '+' + gv : gv) + 'm</text>';
    }
    if (minE < 0 && maxE > 0) {
      grids += '<rect x="' + padL + '" y="' + yZero.toFixed(1) + '" width="' + pw + '" height="' + Math.max(0, padT + ph - yZero).toFixed(1) + '" class="ga-tr-belowsea"></rect>';
      grids += '<text x="' + (padL + pw - 6) + '" y="' + (yZero - 5).toFixed(1) + '" text-anchor="end" class="ga-tr-sealevel-lbl">海平面 0m</text>';
    }

    var stopsHtml = '';
    (tr.stops || []).forEach(function (st, idx) {
      var sx = X(st.km), sy = Y(st.elevM);
      var align = idx === 0 ? 'start' : (idx === tr.stops.length - 1 ? 'end' : 'middle');
      var dy = (idx % 2 === 0) ? -12 : -26;
      if (sy + dy < 16) dy = 18;
      stopsHtml += '<line x1="' + sx.toFixed(1) + '" y1="' + sy.toFixed(1) + '" x2="' + sx.toFixed(1) + '" y2="' + (padT + ph) + '" class="ga-tr-drop"></line>';
      stopsHtml += '<circle cx="' + sx.toFixed(1) + '" cy="' + sy.toFixed(1) + '" r="4.5" class="ga-tr-dot"></circle>';
      stopsHtml += '<text x="' + sx.toFixed(1) + '" y="' + (sy + dy).toFixed(1) + '" text-anchor="' + align + '" class="ga-tr-stop-lbl">' + esc(st.label.split(' (')[0]) + ' (' + fmtElev(st.elevM) + ')</text>';
    });

    var xTicks = '';
    var kmStep = totalKm > 250 ? 50 : (totalKm > 80 ? 20 : (totalKm > 20 ? 5 : 0.5));
    for (var k = 0; k <= totalKm; k += kmStep) {
      xTicks += '<text x="' + X(k).toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle" class="ga-tr-axis-txt">' + (kmStep < 1 ? k.toFixed(1) : Math.round(k)) + ' km</text>';
    }

    return '<div class="ga-transect-card">' +
      '<div class="ga-transect-head">' +
        '<div><h4 class="ga-transect-title">📐 NASA SRTM 實測海拔地形剖面：' + esc(tr.title) + '</h4>' +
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

  /* 走到本段第 idx 站的路線資料（路名、里程、升降、說明）；本段沒有這一程時回傳 null */
  function routeTo(traj, leg, idx) {
    if (!traj || !leg) return null;
    if (traj.id === 'tr_jesus') {
      var R = window.BIBLIA_JESUS_ROUTES, base = 0;
      if (!R) return null;
      for (var i = 0; i < traj.legs.length && traj.legs[i] !== leg; i++) base += traj.legs[i].stops.length;
      return R.routes[base + idx] || null;
    }
    var T = window.BIBLIA_TRAJECTORY_ROUTES;
    return (T && T.legs[leg.id] && T.legs[leg.id].hops[idx - 1]) || null;
  }

  /* 各段的地形路線（沿古道、河谷、湖海），回傳逐程點列 [緯度, 經度, 是否乘船]；路線資料未載入時回傳 null */
  function prepareSceneRoutes(atlas) {
    if (atlas.scenes.every(function (s) { return s.routeGuide; })) return;
    var legs = {};
    atlas.trajectories.forEach(function (tr) {
      tr.legs.forEach(function (leg) { legs[leg.id] = [tr, leg]; });
    });
    // Zero-based departure and arrival stops. A blank path denotes related places, not a journey.
    var plans = {
      sc01: ['創 2 的河流和創 11 的示拿平原屬不同敘事。從沖積平原常見的泥土想想，燒磚為何適合當地？伊甸的位置仍未確定。'],
      sc02: ['創 8:4 說的是亞拉臘「山」，所指可涵蓋整片山區。試沿高原邊沿找出流向兩河平原的河谷，別把單一峰頂當作方舟遺址。'],
      sc04: ['先看約旦河流入死海的方向，再讀創 13 羅得所見的平原。今日鹽岸不能直接用來定位古城。'],
      sc06: ['雅博河切入基列山地。創 32 描寫家人和牲畜先過河，雅各獨自留下。狹窄的渡口會怎樣影響隊伍先後？'],
      sc07: ['看乾溪如何匯集上游雨水，再讀伯 6:15–20。商隊抵達時河床已乾，正是這段比喻的轉折。烏斯地位置未定。'],
      sc08: ['申 11:10–11 把灌溉和靠雨水耕作並列。比較三角洲水道和迦南山坡，農戶各要在什麼時候預備水源？'],
      sc10: ['從山腳向上看，找出可聚集人群的開闊谷地。出 19 反覆提到上山與下山，圖中山峰採傳統定位。'],
      sc12: ['把視角從摩押高地轉向西面，依次找出河谷、耶利哥與遠方山脊。申 34 描述的全地，不能直接換算成單一觀景點的可見範圍。'],
      sc15: ['示劍夾在南面的基利心山與北面的以巴路山之間。讀書 8:33 時，試按兩座山的方位分出兩組人。'],
      sc16: ['從他泊山循坡下到平原，再找基順河。把士 4 的戰車與士 5 的水勢放在一起讀，河水上漲時哪裡最難通行？'],
      sc18: ['伯利恆與摩押隔著死海。路得記沒有列明渡口，卻交代了抵達的時節。得 1:22 的大麥收割如何引出下一章的拾穗？'],
      sc19: ['撒上 14:4–5 分別交代兩側峭壁的朝向。先辨認密抹與迦巴，再想像兩人攀爬時能否看見崖頂的守軍。'],
      sc21: ['從死海西岸往上找隱基底的泉水與山洞。對躲避追兵的人來說，取水點既能維持生活，也可能暴露行蹤。'],
      sc22: ['沿城東的汲淪谷找基訓泉，再找城內的西羅亞池。圍城時，城牆外的水源怎樣才能供應城裡的人？'],
      sc24: ['先分清拉吉與迦巴魯河的時空背景。王下 18 的拉吉屬亞述戰事，結 1 則把讀者帶到巴比倫的被擄群體。'],
      sc25: ['從狹窄谷口望向崖頂，再讀俄 3–4 對高處堡壘的描寫。西拉的古址有不同考證，不能只憑岩色認定。'],
      sc26: ['在約帕面向地中海，再找東方的尼尼微。拿 1 用兩個相反方向展開故事，即使他施的位置仍有爭議，離岸的選擇也很清楚。'],
      sc28: ['把湖面與東西兩岸高地放在同一視角。讀可 4:35–41 時，分辨岸上可見的山勢與船上實際經歷的風浪。'],
      sc29: ['先找該撒利亞腓立比附近的山麓與泉源。太 17:1 只說高山，黑門山是候選地點之一。'],
      sc32: ['該撒利亞面向海岸，安提阿則靠河道通往海港。讀徒 13:4 時，找出出海前先到西流基的原因。'],
      sc03: ['沿幼發拉底河向西北，經哈蘭再南下，比橫穿乾旱地帶更容易找到水草。創 11–12 記下幾個停留地，中間的河谷走向為示意。',
        [[30.962,46.103],[31.32,45.64],[31.98,44.96],[32.54,44.42],[33.3,43.8],[33.44,43.3],[34.03,42.38],[34.43,40.92],[35.33,40.15],[35.95,39.01],[36.865,39.031],[36.72,38.35],[36.53,38],[36.2,37.15],[35.94,36.64],[35.13,36.75],[34.73,36.71],[34.45,36.54],[34.03,36.16],[33.51,36.29],[33.28,35.82],[33.22,35.63],[32.91,35.57],[32.71,35.57],[32.5,35.5],[32.46,35.31],[32.32,35.2],[32.21,35.28]]],
      sc05: ['從別是巴向北，先爬上希伯崙山地，再沿分水嶺往伯利恆。創 22 沒有逐站列出宿營地，圖示採山脊走廊。',
        [[31.245,34.841],[31.29,34.86],[31.34,34.91],[31.37,34.99],[31.42,35.04],[31.47,35.065],[31.524,35.101],[31.56,35.097],[31.61,35.12],[31.65,35.135],[31.68,35.165],[31.704,35.202],[31.737,35.214],[31.76,35.217],[31.778,35.235]]],
      sc09: ['出 13–15 強調繞道與缺水。試看三角洲東緣到曠野的水源間隔。圖採一種過海地點假說。','ex_1',1,8],
      sc11: ['以東拒絕借道後，往南繞行意味著重新安排水源與補給。何珥山和沿途營地的位置仍有爭議。','ex_2',5,10],
      sc13: ['亞當城是上游水流停止之處，不能當作百姓的渡口。圖線從吉甲經耶利哥向艾城爬升，可對讀書 3–4、7 章。','cq_1',2,4],
      sc14: ['從基遍經伯和崙下到亞雅崙谷，追兵和退兵共用狹窄坡道。讀書 10 時，留意敘事何時從山地轉到低丘。','cq_2',0,3],
      sc17: ['士 7 分別描述泉旁選兵、夜間突襲與逃軍去向。圖釘供比較兩營的位置，沒有足夠資料復原夜襲小徑。'],
      sc20: ['以拉谷把沿海低地和猶大山地連起來。撒上 17 的兩軍隔谷列陣，試從兩面山坡辨認中間的溪床。圖釘代表相關地點。'],
      sc23: ['從迦密山下到基順河，再往耶斯列。雨後的平原與山坡對車輪和步行者各有什麼影響？','el_1',4,6],
      sc27: ['從書珊向西，河谷提供長程補給。此處採尼希米的行程示意，其他歸回隊伍未必走同一條路。','ne_1',0,4],
      sc30: ['從耶路撒冷東下，亞都冥坡沿基利溪谷南側通往耶利哥。反向讀路 19，就能看見「上耶路撒冷」要攀升的坡度。','je_6',0,0],
      sc31: ['從橄欖山下到汲淪谷，再上聖殿山。兩座高地隔谷相望，直線距離看不出先下後上的路程。','je_7',0,1],
      sc33: ['從帕弗渡海至旁非利亞，離開別加後須越過山地進入內陸高原。比較海港與彼西底安提阿的高度。','pa_1',3,8],
      sc34: ['從特羅亞經撒摩特喇登陸尼亞坡里，再經腓立比往西。徒 17 沒有逐站交代庇哩亞至雅典的走法。','pa_2',4,13],
      sc35: ['徒 27–28 記下逆風、避風與漂流。高大島到馬耳他的線只表達漂流方向，無法還原風暴中的每日船位。','pa_4',0,11],
      sc36: ['啟 1–3 的七城次序是書信的收信順序。比較港口、河谷和內陸城市的位置，經文沒有記載約翰逐城旅行。']
    };
    atlas.scenes.forEach(function (scene) {
      var plan = plans[scene.id];
      if (!plan) { scene.routeGuide = '先找水源與高地，再對照經文中的方位。圖釘表示相關地點，位置可能因考證而異。'; return; }
      scene.routeGuide = plan[0];
      scene.pathCoords = [];
      if (Array.isArray(plan[1])) scene.pathCoords = plan[1];
      else if (plan[1]) {
        if (scene.id === 'sc30') {
          // The first stop in period six includes the crossing from Jerusalem.
          var route = routeTo(legs.je_6[0], legs.je_6[1], 0);
          var path = decodeHop(route);
          var ford = path.findIndex(function (p) { return p[1] >= 35.54; });
          scene.pathCoords = ford < 0 ? path : path.slice(0, ford + 1);
          return;
        }
        var hops = terrainHops.apply(null, legs[plan[1]]);
        if (hops) scene.pathCoords = [].concat.apply([], hops.slice(plan[2], plan[3]));
      }
    });
  }

  function terrainHops(traj, leg) {
    if (!leg || leg.stops.length < 2 || !routeTo(traj, leg, 1)) return null;
    return leg.stops.slice(1).map(function (st, k) {
      return decodeHop(routeTo(traj, leg, k + 1));
    });
  }

  function decodeHop(route) {
      var out = [];
      if (!route) return out;
      route.segs.forEach(function (sg) {
        var a = 0, b = 0;
        for (var j = 0; j < sg.p.length; j += 2) {
          a += sg.p[j]; b += sg.p[j + 1];
          out.push([a / sg.d, b / sg.d, sg.m === 'b']);
        }
      });
      return out;
  }

  /* 站點說明中的「怎麼走到這裡」 */
  function buildRouteNoteHtml(r) {
    if (!r || !r.road) return '';
    var basis = { text: '經文交代走法', terrain: '依地形與古道推定', tradition: '地點屬傳統考證' }[r.basis] || '';
    var land = r.km - (r.boatKm || 0), facts = [];
    if (r.mark) facts.push('地理座標，不在行程中');
    else {
      if (land >= 0.05) facts.push('步行約 ' + (land < 10 ? +land.toFixed(1) : Math.round(land)) + ' 公里');
      if (r.boatKm) facts.push('乘船約 ' + (r.boatKm < 10 ? r.boatKm : Math.round(r.boatKm)) + ' 公里');
      if (r.up >= 10) facts.push('上升 ' + r.up + ' 公尺');
      if (r.down >= 10) facts.push('下降 ' + r.down + ' 公尺');
    }
    var via = (r.via || []).map(function (v) { return typeof v === 'string' ? v : v[0]; });
    return '<section class="ga-spot-route">' +
      '<h5>' + (r.mark ? '' : '怎麼走到這裡：') + esc(r.road) + (basis ? '<small>' + basis + '</small>' : '') + '</h5>' +
      '<p class="ga-spot-route-facts">' + facts.map(function (f) { return '<span>' + esc(f) + '</span>'; }).join('') + '</p>' +
      '<p>' + esc(r.note) + '</p>' +
      (via.length ? '<p class="ga-spot-route-via">途經 ' + via.map(esc).join(' → ') + '</p>' : '') +
      (r.alt ? '<p class="ga-spot-route-alt">其他看法：' + esc(r.alt) + '</p>' : '') +
    '</section>';
  }

  /* ---------- 六大聖經足跡軌跡：WGS84 精準聚焦＋方向箭頭＋防重疊標記 SVG ---------- */
  function buildTrajectorySvg(traj, leg, region, imgPath) {
    if (!traj || !leg || !region || !region.bbox) return '';
    var minLat = region.bbox[0], minLon = region.bbox[1], maxLat = region.bbox[2], maxLon = region.bbox[3];
    var rawW = region.imgW || 1080, rawH = region.imgH || 810;
    var stops = leg.stops || [];
    if (!stops.length) return '';

    var hops = terrainHops(traj, leg);
    var uMin = 1, uMax = 0, vMin = 1, vMax = 0;
    var extent = stops.map(function (st) { return [st.lat, st.lon]; });
    if (hops) hops.forEach(function (h) { extent = extent.concat(h); });
    extent.forEach(function (pt) {
      var u = Math.max(0, Math.min(1, (pt[1] - minLon) / (maxLon - minLon)));
      var v = Math.max(0, Math.min(1, (maxLat - pt[0]) / (maxLat - minLat)));
      if (u < uMin) uMin = u;
      if (u > uMax) uMax = u;
      if (v < vMin) vMin = v;
      if (v > vMax) vMax = v;
    });

    var W = 1000;
    var H = Math.round(W * (rawH / rawW));
    var cropX = 0, cropY = 0, cropW = rawW, cropH = rawH;
    var spanFrac = Math.max(uMax - uMin, vMax - vMin);
    var useFocus = !!(state.trajZoomFocus && spanFrac < 0.62);

    if (useFocus) {
      var pxW = Math.max(18, (uMax - uMin) * rawW);
      var pxH = Math.max(18, (vMax - vMin) * rawH);
      var pad = Math.max(pxW, pxH) * 0.34 + 46;
      var maxZoom = (region.id === 'jerusalem_core') ? 3.8 : 3.0;
      cropW = Math.max(rawW / maxZoom, Math.min(rawW, pxW + pad * 2));
      cropH = Math.max(rawH / maxZoom, Math.min(rawH, pxH + pad * 2));
      var targetRatio = Math.max(0.60, Math.min(0.84, cropH / cropW));
      H = Math.round(W * targetRatio);
      if (cropW / cropH > W / H) {
        cropH = cropW * (H / W);
      } else {
        cropW = cropH * (W / H);
      }
      if (cropW > rawW) { cropW = rawW; cropH = cropW * (H / W); }
      if (cropH > rawH) { cropH = rawH; cropW = cropH * (W / H); }
      var cx = ((uMin + uMax) * 0.5) * rawW;
      var cy = ((vMin + vMax) * 0.5) * rawH;
      cropX = Math.max(0, Math.min(rawW - cropW, cx - cropW * 0.5));
      cropY = Math.max(0, Math.min(rawH - cropH, cy - cropH * 0.5));
    }

    var scale = W / cropW;
    function projX(lon) { return (((lon - minLon) / (maxLon - minLon)) * rawW - cropX) * scale; }
    function projY(lat) { return (((maxLat - lat) / (maxLat - minLat)) * rawH - cropY) * scale; }

    var routeCol = leg.color || '#f59e0b';
    var svg = '<svg class="ga-traj-svg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="' + esc(traj.title + ' - ' + leg.label) + '">';
    svg += '<defs>' +
      '<filter id="gaTrShadow" x="-30%" y="-30%" width="160%" height="160%">' +
        '<feDropShadow dx="0" dy="2" stdDeviation="2.6" flood-color="#000" flood-opacity="0.68"/>' +
      '</filter>' +
      '<clipPath id="gaTrClip"><rect x="0" y="0" width="' + W + '" height="' + H + '"/></clipPath>' +
    '</defs>';

    svg += '<g clip-path="url(#gaTrClip)">';
    svg += '<image href="' + esc(verUrl(imgPath)) + '" x="' + (-cropX * scale).toFixed(1) + '" y="' + (-cropY * scale).toFixed(1) +
      '" width="' + (rawW * scale).toFixed(1) + '" height="' + (rawH * scale).toFixed(1) + '" preserveAspectRatio="none" class="ga-traj-base-img"/>';

    // 路線外框、主線與中點方向箭頭
    var rawPts = stops.map(function (st) { return { x: projX(st.lon), y: projY(st.lat) }; });
    if (hops) {
      var lines = [], arrows = '';
      hops.forEach(function (h, hopIdx) {
        var run = null, prevPt = null, cum = 0, acc = [];
        h.forEach(function (q) {
          var x = projX(q[1]), y = projY(q[0]);
          if (prevPt) cum += Math.hypot(x - prevPt.x, y - prevPt.y);
          if (!run || run.boat !== q[2]) { run = { boat: q[2], hop: hopIdx + 1, pts: prevPt ? [prevPt] : [] }; lines.push(run); }
          prevPt = { x: x, y: y }; run.pts.push(prevPt); acc.push([cum, x, y]);
        });
        if (cum < 32) return;
        // 箭頭沿路線方向放在中點與長路段的兩側
        (cum > 260 ? [0.25, 0.5, 0.75] : [0.5]).forEach(function (f) {
          var pick = function (d) { for (var i = 0; i < acc.length - 1 && acc[i][0] < d; i++) { /* 找到該距離的點 */ } return acc[i]; };
          var m = pick(cum * f), a = pick(cum * f - 9), b = pick(cum * f + 9);
          arrows += '<polygon points="-6,-4.5 7,0 -6,4.5" fill="' + esc(routeCol) + '" stroke="#fff" stroke-width="1.4" transform="translate(' +
            m[1].toFixed(1) + ',' + m[2].toFixed(1) + ') rotate(' + (Math.atan2(b[2] - a[2], b[1] - a[1]) * 180 / Math.PI).toFixed(1) + ')"></polygon>';
        });
      });
      var str = function (r) { return r.pts.map(function (q) { return q.x.toFixed(1) + ',' + q.y.toFixed(1); }).join(' '); };
      lines.forEach(function (r) { if (r.hop === state.trajStopIdx) svg += '<polyline points="' + str(r) + '" class="ga-traj-glow"></polyline>'; });
      lines.forEach(function (r) { svg += '<polyline points="' + str(r) + '" class="ga-traj-casing' + (r.boat ? ' ga-traj-sea' : '') + '"></polyline>'; });
      lines.forEach(function (r) { svg += '<polyline points="' + str(r) + '" class="ga-traj-line"' + (r.boat ? ' stroke-dasharray="2 9"' : '') + ' style="stroke:' + esc(routeCol) + '"></polyline>'; });
      svg += arrows;
      var activeHop = hops[state.trajStopIdx - 1];
      if (activeHop && activeHop.length > 1 && !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
        var motion = activeHop.map(function (q) { return projX(q[1]).toFixed(1) + ',' + projY(q[0]).toFixed(1); }).join(' L');
        svg += '<circle r="6" fill="#fff9df" stroke="#813910" stroke-width="2.5" pointer-events="none"><animateMotion dur="3s" fill="freeze" path="M' + motion + '"/></circle>';
      }
    }

    // 計算不重疊的站點圓釘座標（若兩站同點或過近則微幅拉開並連細線至原點）
    var pinPos = [];
    stops.forEach(function (st, idx) {
      var tx = Math.max(18, Math.min(W - 18, rawPts[idx].x));
      var ty = Math.max(18, Math.min(H - 18, rawPts[idx].y));
      var px = tx, py = ty;
      var nudged = false;
      for (var tries = 0; tries < 12; tries++) {
        var clash = false;
        for (var j = 0; j < pinPos.length; j++) {
          if (Math.hypot(px - pinPos[j].px, py - pinPos[j].py) < 25) { clash = true; break; }
        }
        if (!clash) break;
        var a = (tries * 52 + 25) * Math.PI / 180;
        var r = 24 + Math.floor(tries / 6) * 16;
        px = Math.max(18, Math.min(W - 18, tx + Math.cos(a) * r));
        py = Math.max(18, Math.min(H - 18, ty + Math.sin(a) * r));
        nudged = true;
      }
      pinPos.push({ st: st, idx: idx, tx: tx, ty: ty, px: px, py: py, nudged: nudged });
    });

    // 預佔所有圓釘空間
    var placed = pinPos.map(function (p) { return { x: p.px - 15, y: p.py - 15, w: 30, h: 30 }; });
    function collides(box) {
      for (var i = 0; i < placed.length; i++) {
        var b = placed[i];
        if (box.x < b.x + b.w + 3 && box.x + box.w + 3 > b.x && box.y < b.y + b.h + 2 && box.y + box.h + 2 > b.y) return true;
      }
      return false;
    }

    // 優先替目前聚焦站點安排最乾淨標籤位，其餘依序放置
    var activeIdx = Math.max(0, Math.min(stops.length - 1, state.trajStopIdx || 0));
    var orderIdxs = [activeIdx];
    for (var k = 0; k < pinPos.length; k++) { if (k !== activeIdx) orderIdxs.push(k); }

    var labelGeom = {};
    var compass = [
      [1, 0], [-1, 0], [0, -1], [0, 1],
      [0.85, -0.85], [-0.85, -0.85], [0.85, 0.85], [-0.85, 0.85]
    ];
    var rings = [0, 26, 54, 86, 122, 160];

    orderIdxs.forEach(function (idx) {
      var item = pinPos[idx];
      var shortN = item.st.n.split(/\s*[（(]/)[0];
      var lbl = item.st.seq + '. ' + shortN;
      var estW = 16;
      for (var ci = 0; ci < lbl.length; ci++) estW += lbl.charCodeAt(ci) > 255 ? 12.6 : 7.0;
      var bw = Math.round(estW), bh = 23;
      var picked = null;
      for (var ri = 0; ri < rings.length && !picked; ri++) {
        var d = rings[ri];
        for (var ai = 0; ai < compass.length && !picked; ai++) {
          var dx = compass[ai][0], dy = compass[ai][1];
          var bx, by;
          if (dx > 0.2) bx = item.px + 16 + d * dx;
          else if (dx < -0.2) bx = item.px - 16 - bw + d * dx;
          else bx = item.px - bw * 0.5;
          if (dy < -0.2) by = item.py - 16 - bh + d * dy;
          else if (dy > 0.2) by = item.py + 16 + d * dy;
          else by = item.py - bh * 0.5;
          var box = { x: bx, y: by, w: bw, h: bh };
          if (bx >= 6 && bx + bw <= W - 6 && by >= 6 && by + bh <= H - 6 && !collides(box)) {
            picked = { x: bx, y: by, w: bw, h: bh, lbl: lbl, dist: Math.hypot((bx + bw * 0.5) - item.px, (by + bh * 0.5) - item.py) };
            placed.push(box);
          }
        }
      }
      if (!picked) {
        var fx = Math.max(6, Math.min(W - bw - 6, item.px + 16));
        var fy = Math.max(6, Math.min(H - bh - 6, item.py - bh * 0.5));
        picked = { x: fx, y: fy, w: bw, h: bh, lbl: lbl, dist: Math.hypot((fx + bw * 0.5) - item.px, (fy + bh * 0.5) - item.py) };
      }
      labelGeom[idx] = picked;
    });

    // 先繪製所有引線，再繪製非聚焦點，最後繪製聚焦點（確保最清晰置頂）
    var leadersSvg = '';
    var pinsSvg = '';
    var activePinSvg = '';

    pinPos.forEach(function (item) {
      var lg = labelGeom[item.idx];
      var isAct = item.idx === activeIdx;
      if (item.nudged) {
        leadersSvg += '<circle cx="' + item.tx.toFixed(1) + '" cy="' + item.ty.toFixed(1) + '" r="3.2" fill="#fff" stroke="#0f172a" stroke-width="1.2"></circle>';
        leadersSvg += '<line x1="' + item.tx.toFixed(1) + '" y1="' + item.ty.toFixed(1) + '" x2="' + item.px.toFixed(1) + '" y2="' + item.py.toFixed(1) + '" stroke="#fde047" stroke-width="1.4"></line>';
      }
      if (lg && lg.dist > 34) {
        var lxC = lg.x + lg.w * 0.5, lyC = lg.y + lg.h * 0.5;
        leadersSvg += '<line x1="' + item.px.toFixed(1) + '" y1="' + item.py.toFixed(1) + '" x2="' + lxC.toFixed(1) + '" y2="' + lyC.toFixed(1) +
          '" stroke="' + (isAct ? '#fde047' : 'rgba(255,255,255,0.82)') + '" stroke-width="' + (isAct ? '1.8' : '1.2') + '" stroke-dasharray="3 2"></line>';
      }

      var dotCol = isAct ? '#dc2626' : routeCol;
      var gStr = '<g class="ga-pin-group ga-traj-pin' + (isAct ? ' active' : '') + '" data-ga-trajstop="' + item.idx + '" role="button" tabindex="0" aria-label="' + esc('第 ' + item.st.seq + ' 站 ' + item.st.n + ' ' + item.st.ref) + '">';
      if (isAct) {
        gStr += '<circle cx="' + item.px.toFixed(1) + '" cy="' + item.py.toFixed(1) + '" r="28" fill="rgba(239,68,68,0.22)" stroke="#fde047" stroke-width="2" class="ga-radar-ring"></circle>';
        gStr += '<circle cx="' + item.px.toFixed(1) + '" cy="' + item.py.toFixed(1) + '" r="19" fill="rgba(250,204,21,0.38)" stroke="#fde047" stroke-width="1.6"></circle>';
      }
      gStr += '<circle cx="' + item.px.toFixed(1) + '" cy="' + item.py.toFixed(1) + '" r="' + (isAct ? '13.5' : '11.5') + '" fill="' + esc(dotCol) + '" stroke="#ffffff" stroke-width="' + (isAct ? '2.8' : '2.2') + '" filter="url(#gaTrShadow)"></circle>';
      gStr += '<text x="' + item.px.toFixed(1) + '" y="' + (item.py + 4.3).toFixed(1) + '" class="ga-pin-num">' + item.st.seq + '</text>';
      if (lg) {
        gStr += '<rect x="' + lg.x.toFixed(1) + '" y="' + lg.y.toFixed(1) + '" width="' + lg.w + '" height="' + lg.h + '" rx="5.5" fill="' +
          (isAct ? 'rgba(127,29,29,0.95)' : 'rgba(15,23,42,0.88)') + '" stroke="' + (isAct ? '#fde047' : 'rgba(255,255,255,0.62)') +
          '" stroke-width="' + (isAct ? '1.8' : '1.1') + '" filter="url(#gaTrShadow)"></rect>';
        gStr += '<text x="' + (lg.x + lg.w * 0.5).toFixed(1) + '" y="' + (lg.y + 15.8).toFixed(1) + '" text-anchor="middle" fill="' +
          (isAct ? '#fef08a' : '#f8fafc') + '" font-size="11.8" font-weight="700" font-family="sans-serif">' + esc(lg.lbl) + '</text>';
      }
      gStr += '</g>';
      if (isAct) activePinSvg += gStr;
      else pinsSvg += gStr;
    });

    svg += leadersSvg + pinsSvg + activePinSvg + '</g></svg>';
    return svg;
  }

  /* ---------- 主視圖 0：六大聖經足跡與移動軌跡（出埃及・入迦南・以利亞・尼希米・耶穌・保羅） ---------- */
  function renderTrajectoriesTabHtml(atlas, dem) {
    var trajs = atlas.trajectories || [];
    if (!trajs.length) return '<p class="placeholder">聖經足跡軌跡資料載入中…</p>';

    var activeTraj = findTrajectory(state.trajId) || trajs[0];
    state.trajId = activeTraj.id;
    var legs = activeTraj.legs || [];
    if (state.trajLegIdx < 0 || state.trajLegIdx >= legs.length) state.trajLegIdx = 0;
    var activeLeg = legs[state.trajLegIdx] || legs[0];
    var stops = (activeLeg && activeLeg.stops) || [];
    if (state.trajStopIdx < 0 || state.trajStopIdx >= stops.length) state.trajStopIdx = 0;
    var activeStop = stops[state.trajStopIdx] || stops[0];
    var region = (dem && dem.regions && activeLeg && dem.regions[activeLeg.regionId]) || null;

    var trajCards = trajs.map(function (t) {
      var on = t.id === activeTraj.id;
      return '<button type="button" class="ga-traj-card' + (on ? ' active' : '') + '" data-ga-traj="' + esc(t.id) + '" aria-pressed="' + on + '">' +
        '<span class="ga-traj-icon">' + esc(t.icon) + '</span>' +
        '<span class="ga-traj-card-body">' +
          '<strong>' + esc(t.shortTitle) + '</strong>' +
          '<small>' + t.legs.length + ' 階段 · ' + t.totalStops + ' 處經文地點</small>' +
        '</span>' +
      '</button>';
    }).join('');

    var legPills = legs.map(function (lg, idx) {
      var on = idx === state.trajLegIdx;
      return '<button type="button" class="ga-leg-pill' + (on ? ' active' : '') + '" data-ga-trajleg="' + idx + '" aria-pressed="' + on + '">' +
        '<span class="ga-leg-dot" style="background:' + esc(lg.color) + '"></span>' +
        '<span class="ga-leg-text-wrap"><span>' + esc(lg.label) + '</span>' +
          (lg.dateSpan ? '<small class="ga-leg-date">' + esc(lg.dateSpan) + '</small>' : '') +
        '</span>' +
        '<span class="ga-leg-cnt">' + lg.stopCount + ' 站</span>' +
      '</button>';
    }).join('');

    var passoverTimelineHtml = '';
    if (Array.isArray(activeTraj.passoverAnchors) && activeTraj.passoverAnchors.length) {
      var firstCh = (activeLeg && activeLeg.footstepChaps && activeLeg.footstepChaps[0]) || 1;
      passoverTimelineHtml = '<div class="ga-jesus-timeline" role="region" aria-label="四福音耶穌移動與逾越節編年時間軸">' +
        '<div class="ga-jt-head">' +
          '<div class="ga-jt-title-group">' +
            '<strong>⏳ 四福音耶穌移動編年時間軸（四大逾越節與關鍵節期座標）</strong>' +
            '<small>點選任一時間節點即刻於 2D／3D 地圖聚焦該時期足跡</small>' +
          '</div>' +
          '<a href="#ref/jesus_footsteps/ch_' + firstCh + '" class="kb-pill-btn ga-jt-footsteps-btn">👣 開啟《耶穌腳蹤》12 章詳解與紅字聖言&nbsp;➔</a>' +
        '</div>' +
        '<div class="ga-jt-track">' +
          activeTraj.passoverAnchors.map(function (pa) {
            var on = pa.legIdx === state.trajLegIdx;
            return '<button type="button" class="ga-jt-node' + (on ? ' active' : '') + '" data-ga-trajleg="' + pa.legIdx + '" title="' + esc(pa.note) + '">' +
              '<span class="ga-jt-date">' + esc(pa.date) + '</span>' +
              '<span class="ga-jt-dot" aria-hidden="true"></span>' +
              '<strong class="ga-jt-label">' + esc(pa.label) + '</strong>' +
              '<small class="ga-jt-note">' + esc(pa.note) + '</small>' +
            '</button>';
          }).join('') +
        '</div>' +
      '</div>';
    }

    var regHg = (atlas.regionHumanGeo && region && atlas.regionHumanGeo[region.id]) || null;
    var trajHg = activeTraj.humanGeo || null;
    var hopsNow = terrainHops(activeTraj, activeLeg);
    var hasSea = !!hopsNow && hopsNow.some(function (h) { return h.some(function (q) { return q[2]; }); });
    var routeKey = !hopsNow ? '' : hasSea ? ' · 實線步行、點線乘船，亮黃為走到目前這一站的路' : ' · 亮黃為走到目前這一站的路';
    var trajHudHtml = regHg ? buildClimateHudHtml({
      temp: regHg.tempRange,
      rain: '年雨 ' + regHg.rainRange,
      crops: regHg.crops,
      zone: regHg.climateSummary
    }) : '';

    var stageHtml = '';
    if (state.trajLayerMode === '3d' && region) {
      stageHtml = build3DStageHtml(region, activeTraj.shortTitle + ' · ' + activeLeg.label, trajHudHtml) +
        '<div class="ga-map-caption"><span>🧊 <strong>3D 地形軌跡模式</strong> · 共標示 ' + stops.length + ' 處經文地點（點擊旗標切換站點）</span><span>' + esc(region.nameZh.split('（')[0]) + '</span></div>';
    } else if (region) {
      var imgPath = state.trajLayerMode === 'sat' ? region.satMapPath : region.topoMapPath;
      var modeTitle = state.trajLayerMode === 'sat' ? '🛰️ NASA 無雲真實衛星軌跡圖' : '🏔️ SRTM 等高暈渲地形軌跡圖';
      stageHtml = '<div class="ga-map-canvas-wrap ga-traj-map-wrap">' +
        buildTrajectorySvg(activeTraj, activeLeg, region, imgPath) +
        trajHudHtml +
      '</div>' +
      '<div class="ga-map-caption"><span>' + modeTitle + ' · <strong>' + stops.length + ' / ' + stops.length + ' 處地點完整標示</strong>（點編號釘檢視經文與走法）' + routeKey + '</span><span>' + esc(region.nameZh.split('（')[0]) + ' · 約 ' + activeLeg.approxKm + ' km</span></div>';
    }

    var spotlightHtml = activeStop ? (
      '<div class="ga-traj-spotlight">' +
        '<div class="ga-spot-head">' +
          '<div class="ga-spot-title-wrap">' +
            '<span class="ga-spot-seq" style="background:' + esc(activeLeg.color) + '">第 ' + activeStop.seq + ' / ' + stops.length + ' 站</span>' +
            (activeStop.dateTag ? '<span class="ga-spot-date-pill">⏳ ' + esc(activeStop.dateTag) + '</span>' : '') +
            '<h4 class="ga-spot-name">' + esc(activeStop.n) + (activeStop.tentative ? ' <small class="ga-tentative-tag">傳統考證位置</small>' : '') + '</h4>' +
            '<span class="ga-elev-pill">⛰️ 海拔 ' + esc(fmtElev(activeStop.elevM)) + '</span>' +
            '<span class="ga-coord-chip">' + activeStop.lat.toFixed(3) + '°N, ' + activeStop.lon.toFixed(3) + '°E</span>' +
          '</div>' +
          '<div class="ga-spot-nav">' +
            '<button type="button" class="kb-pill-btn" data-ga-trajstep="-1"' + (state.trajStopIdx <= 0 ? ' disabled' : '') + '>◀ 上一站</button>' +
            '<button type="button" class="kb-pill-btn" data-ga-trajstep="1"' + (state.trajStopIdx >= stops.length - 1 ? ' disabled' : '') + '>下一站 ▶</button>' +
            '<button type="button" class="kb-pill-btn ga-spot-read-btn ref-scripture-jump" data-ref="' + esc(activeStop.ref) + '">📖 閱讀 ' + esc(activeStop.ref) + '</button>' +
            (activeStop.footstepChap ? '<a href="#ref/jesus_footsteps/ch_' + activeStop.footstepChap + '" class="kb-pill-btn ga-spot-footstep-link">👣 第 ' + activeStop.footstepChap + ' 章詳解</a>' : '') +
          '</div>' +
        '</div>' +
        '<p class="ga-spot-event">' + esc(activeStop.event) + '</p>' +
        buildRouteNoteHtml(routeTo(activeTraj, activeLeg, state.trajStopIdx)) +
        (activeStop.redSaying ? (
          '<div class="ga-spot-red-saying">' +
            '<span class="ga-red-badge">🔴 主耶穌親口聖言</span>' +
            '<span class="jesus-red-letter">' + esc(activeStop.redSaying) + '</span>' +
            '<cite class="ref-scripture-jump" data-ref="' + esc(activeStop.redSayingRef) + '">（' + esc(activeStop.redSayingRef) + '・和合本）</cite>' +
          '</div>'
        ) : '') +
        (Array.isArray(activeStop.parallelRefs) && activeStop.parallelRefs.length ? (
          '<div class="ga-spot-parallels"><span>⚖️ 四福音平行記載：</span>' +
            activeStop.parallelRefs.map(function (pr) {
              var firstJump = pr.split(';')[0].trim();
              return '<button type="button" class="ga-par-chip ref-scripture-jump" data-ref="' + esc(firstJump) + '">' + esc(pr) + '</button>';
            }).join('') +
          '</div>'
        ) : '') +
        '<blockquote class="ga-spot-quote">「' + esc(activeStop.verseQuote) + '」<cite class="ref-scripture-jump" data-ref="' + esc(activeStop.ref) + '">—— ' + esc(activeStop.ref) + '（和合本）</cite></blockquote>' +
      '</div>'
    ) : '';

    var stopListHtml = stops.map(function (st, idx) {
      var on = idx === state.trajStopIdx;
      return '<div class="ga-mk-item ga-traj-stop-item' + (on ? ' active' : '') + '" data-ga-trajstop="' + idx + '" role="button" tabindex="0" title="點選即可在地圖與 3D 模型上標示此站點">' +
        '<span class="ga-mk-badge" style="background:' + esc(on ? '#dc2626' : activeLeg.color) + '">' + st.seq + '</span>' +
        '<div class="ga-mk-body">' +
          '<div class="ga-mk-top">' +
            '<strong>' + esc(st.n) + (st.tentative ? ' <small class="ga-tentative-tag">位置待考</small>' : '') + '</strong>' +
            '<span class="ga-elev-pill">' + esc(fmtElev(st.elevM)) + '</span>' +
          '</div>' +
          (st.dateTag ? '<div class="ga-mk-date-line">⏳ ' + esc(st.dateTag) + '</div>' : '') +
          '<div class="ga-mk-role">' + esc(st.event.slice(0, 44)) + (st.event.length > 44 ? '…' : '') + '</div>' +
          '<div class="ga-mk-actions">' +
            '<span class="ga-mk-pin-status">' + (on ? '📍 地圖／3D 標示中' : '📌 點選標示位置') + '</span>' +
            '<span class="ref-scripture-jump" data-ref="' + esc(st.ref) + '">📖 ' + esc(st.ref) + '</span>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');

    return '<div class="ga-traj-selector" role="tablist" aria-label="選擇六大聖經足跡軌跡">' + trajCards + '</div>' +
      '<article class="ga-scene-showcase ga-traj-showcase" id="gaTrajShowcase">' +
        '<header class="ga-scene-header">' +
          '<div class="ga-scene-title-wrap">' +
            '<span class="ga-scene-order-badge">' + esc(activeTraj.icon) + ' ' + esc(activeTraj.period) + ' · 共 ' + activeTraj.totalStops + ' 站 · 約 ' + activeTraj.approxKm + ' km</span>' +
            '<h3 class="ga-scene-title">' + esc(activeTraj.title) + '</h3>' +
            '<p class="ga-scene-subtitle">' + esc(activeTraj.subtitle) + '</p>' +
          '</div>' +
        '</header>' +

        passoverTimelineHtml +
        '<div class="ga-leg-bar" role="tablist" aria-label="選擇路線階段">' + legPills + '</div>' +
        '<div class="ga-layer-switcher" role="tablist" aria-label="切換軌跡地圖圖層">' +
          '<button type="button" class="ga-layer-btn' + (state.trajLayerMode === 'topo' ? ' active' : '') + '" data-ga-trajlayer="topo">🏔️ 等高地形</button>' +
          '<button type="button" class="ga-layer-btn' + (state.trajLayerMode === '3d' ? ' active' : '') + '" data-ga-trajlayer="3d">🧊 3D 地形</button>' +
          '<button type="button" class="ga-layer-btn' + (state.trajLayerMode === 'sat' ? ' active' : '') + '" data-ga-trajlayer="sat">🛰️ 衛星地圖</button>' +
          '<button type="button" class="ga-layer-btn' + (state.showClimateHud ? ' active' : '') + '" data-ga-togglehud="1" title="在地圖上顯示或隱藏氣溫、降雨與農產摘要圖層">🌡️ 氣候農產圖層</button>' +
          (state.trajLayerMode !== '3d'
            ? '<button type="button" class="ga-layer-btn ga-focus-toggle' + (state.trajZoomFocus ? ' active' : '') + '" data-ga-trajfocus="1">' +
                (state.trajZoomFocus ? '🔍 聚焦本段（看全區）' : '🗺️ 全區全景（放大聚焦）') +
              '</button>'
            : '') +
        '</div>' +

        '<div class="ga-stage-grid">' +
          '<div class="ga-stage-main">' + stageHtml + spotlightHtml + '</div>' +
          '<aside class="ga-stage-side ga-traj-side">' +
            '<div class="ga-side-head">📍 本段經文地點（點選即於地圖／3D 標示，共 ' + stops.length + ' 站）</div>' +
            '<div class="ga-mk-list ga-traj-mk-list">' + stopListHtml + '</div>' +
          '</aside>' +
        '</div>' +

        '<div class="ga-leg-desc-banner" style="border-left-color:' + esc(activeLeg.color) + '">' +
          '<strong>' + esc(activeLeg.label) + (activeLeg.dateSpan ? ' · ' + esc(activeLeg.dateSpan) : '') + '（' + esc(activeLeg.scriptureRange) + '）</strong>' +
          (activeLeg.passoverAnchor ? '<div class="ga-leg-anchor-line">🗓️ 時期時間軸座標：' + esc(activeLeg.passoverAnchor) + '</div>' : '') +
          '<span>' + esc(activeLeg.summary) + '</span>' +
        '</div>' +
        (trajHg
          ? '<div class="ga-traj-hg-card">' +
              '<div class="ga-traj-hg-head">' +
                '<strong>🌡️ 本路線人文氣候・物產補給與時代政經脈絡</strong>' +
                '<button type="button" class="kb-pill-btn ga-era-econ-jump" data-ga-openeraecon="' + esc(trajHg.eraId) + '">🏛️ 查看本時代政經與主要產業 ➔</button>' +
              '</div>' +
              '<div class="ga-traj-hg-grid">' +
                '<div><span>🌦️ 沿途氣候：</span>' + esc(trajHg.climateTag) + '</div>' +
                '<div><span>🌾 農產與補給：</span>' + esc(trajHg.suppliesAndCrops) + '</div>' +
                '<div><span>🏛️ 時代政經背景：</span>' + esc(trajHg.polEconSummary) + '</div>' +
              '</div>' +
            '</div>'
          : '') +
        '<p class="ga-traj-summary">' + esc(activeTraj.summary) + '</p>' +
        (activeTraj.caveat ? '<p class="ga-traj-caveat">ℹ️ ' + esc(activeTraj.caveat) + '</p>' : '') +
      '</article>';
  }

  /* ---------- 主視圖 1：創世至啟示 36 大場景圖集 ---------- */
  function renderScenesTabHtml(atlas, dem) {
    var q = (state.searchQuery || '').trim().toLowerCase();
    var filtered = (atlas.scenes || []).filter(function (sc) {
      if (state.eraFilter !== 'all' && sc.eraId !== state.eraFilter) return false;
      if (q) {
        var hg = sc.humanGeo || {};
        var hay = [
          sc.title, sc.subtitle, sc.primaryRef, (sc.keyRefs || []).join(' '),
          sc.verseQuote, sc.terrainAndGeology, sc.climateAndHydrology,
          sc.strategicAndExegetical, sc.spiritualInsight,
          hg.climateZone, hg.avgTempC, hg.annualRainMm, hg.rainSeason,
          (hg.crops || []).join(' '), (hg.industries || []).join(' '),
          hg.politicalEconomy, hg.exegeticalKey,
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
        '<div class="ga-search-row"><input type="search" id="gaSceneSearch" class="kb-search-input" value="' + esc(state.searchQuery) + '" placeholder="🔍 搜尋 36 大聖經場景、地貌、氣候或經文..."><button type="button" class="kb-pill-btn" data-ga-clearsearch="1">清除</button></div>' +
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

    var scHg = activeScene.humanGeo || null;
    var sceneHudHtml = scHg ? buildClimateHudHtml({
      temp: '均溫 ' + scHg.avgTempC,
      rain: '年雨 ' + scHg.annualRainMm,
      crops: scHg.crops,
      zone: scHg.climateZone
    }) : '';

    var stageHtml = '';
    if (state.layerMode === '3d' && region) {
      stageHtml = build3DStageHtml(region, activeScene.title, sceneHudHtml) +
        '<div class="ga-map-caption"><span>🧊 <strong>SRTM 3D 立體地形模型</strong> · 區域海拔 ' + fmtElev(region.minElevM) + ' ～ ' + fmtElev(region.maxElevM) + ' · 可自由拖曳旋轉與切換貼圖</span><span>NASA SRTM (Public Domain)</span></div>';
    } else if (state.layerMode === 'topo' && region) {
      stageHtml = '<div class="ga-map-canvas-wrap">' +
        '<img src="' + esc(verUrl(region.topoMapPath)) + '" alt="' + esc(region.nameZh) + ' SRTM 等高暈渲地形圖" class="ga-base-img" loading="eager">' +
        buildGeoOverlaySvg(activeScene, region) +
        sceneHudHtml +
      '</div>' +
      '<div class="ga-map-caption"><span>🏔️ <strong>NASA SRTM 雙光源立體暈渲等高地形圖</strong>（等高距 ' + region.contourStepM + 'm · 點擊編號釘直達經文） · <a href="' + esc(verUrl(region.topoMapPath)) + '" target="_blank" rel="noopener">新視窗開圖 ↗</a></span><span>Public Domain (NASA/USGS)</span></div>';
    } else if (state.layerMode === 'sat' && region) {
      stageHtml = '<div class="ga-map-canvas-wrap">' +
        '<img src="' + esc(verUrl(region.satMapPath)) + '" alt="' + esc(region.nameZh) + ' NASA 無雲真實衛星圖" class="ga-base-img" loading="eager">' +
        buildGeoOverlaySvg(activeScene, region) +
        sceneHudHtml +
      '</div>' +
      '<div class="ga-map-caption"><span>🛰️ <strong>NASA Landsat 無雲真實衛星＋海底地形圖</strong>（WGS84 [' + region.bbox.join(', ') + ']） · <a href="' + esc(verUrl(region.satMapPath)) + '" target="_blank" rel="noopener">新視窗開圖 ↗</a></span><span>Public Domain (NASA Earthdata)</span></div>';
    } else if (archival) {
      stageHtml = '<div class="ga-archival-wrap">' +
        '<a href="' + esc(verUrl(archival.path)) + '" target="_blank" rel="noopener" title="點擊在新分頁開啟完整古地圖"><img src="' + esc(verUrl(archival.path)) + '" alt="' + esc(archival.titleZh) + '" class="ga-archival-img" loading="eager"></a>' +
      '</div>' +
      '<div class="ga-map-caption"><span>📜 <strong>' + esc(archival.titleZh) + '</strong></span><span>' + esc(archival.source) + ' · ' + esc(archival.license) + '</span></div>';
    }

    var activeMkIdx = (typeof state.sceneMarkerIdx === 'number' && state.sceneMarkerIdx >= 0 && state.sceneMarkerIdx < (activeScene.markers || []).length)
      ? state.sceneMarkerIdx : 0;
    state.sceneMarkerIdx = activeMkIdx;

    var markersHtml = (activeScene.markers || []).map(function (mk, idx) {
      var on = idx === activeMkIdx;
      return '<div class="ga-mk-item ga-scene-mk-item' + (on ? ' active' : '') + '" data-ga-scenemk="' + idx + '" role="button" tabindex="0" title="點選即可在地圖與 3D 模型上標示此地點">' +
        '<span class="ga-mk-badge' + (on ? ' active' : '') + '">' + (idx + 1) + '</span>' +
        '<div class="ga-mk-body">' +
          '<div class="ga-mk-top"><strong>' + esc(mk.n) + '</strong><span class="ga-elev-pill">' + esc(fmtElev(mk.elevM)) + '</span></div>' +
          '<div class="ga-mk-role">' + esc(mk.role) + '</div>' +
          '<div class="ga-mk-actions">' +
            '<span class="ga-mk-pin-status">' + (on ? '📍 地圖／3D 標示中' : '📌 點選標示位置') + '</span>' +
            '<span class="ref-scripture-jump" data-ref="' + esc(mk.ref) + '">📖 ' + esc(mk.ref) + '</span>' +
          '</div>' +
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
        '<input type="search" id="gaSceneSearch" class="kb-search-input" value="' + esc(state.searchQuery) + '" placeholder="🔍 搜尋場景、溫度雨量、農作物、產業或經文...">' +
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
          '<p class="atlas-reading"><b>' + (activeScene.pathCoords && activeScene.pathCoords.length ? '推定走向' : '讀圖提示') + '</b>' + esc(activeScene.routeGuide) + '</p>' +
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
        '<button type="button" class="ga-layer-btn' + (state.layerMode === '3d' ? ' active' : '') + '" data-ga-layer="3d">3D 地形</button>' +
        '<button type="button" class="ga-layer-btn' + (state.layerMode === 'topo' ? ' active' : '') + '" data-ga-layer="topo">等高地形</button>' +
        '<button type="button" class="ga-layer-btn' + (state.layerMode === 'sat' ? ' active' : '') + '" data-ga-layer="sat">衛星影像</button>' +
        '<button type="button" class="ga-layer-btn' + (state.layerMode === 'archival' ? ' active' : '') + '" data-ga-layer="archival">古圖與實拍</button>' +
        (state.layerMode !== 'archival'
          ? '<button type="button" class="ga-layer-btn ga-focus-toggle' + (state.showClimateHud ? ' active' : '') + '" data-ga-togglehud="1" title="在地圖畫面顯示或隱藏均溫、雨量與農作物浮動圖層">🌡️ 氣候農產圖層</button>'
          : '') +
      '</div>' +

      '<div class="ga-stage-grid">' +
        '<div class="ga-stage-main">' + stageHtml + '</div>' +
        '<aside class="ga-stage-side">' +
          '<div class="ga-side-head">📍 本場景地標清單（點選地名即於地圖／3D 標示）</div>' +
          '<div class="ga-mk-list">' + markersHtml + '</div>' +
          '<div class="ga-coord-meta">中心座標：' + activeScene.coords[0].toFixed(3) + '°N, ' + activeScene.coords[1].toFixed(3) + '°E · 基準海拔 ' + fmtElev(activeScene.elevM) + '</div>' +
        '</aside>' +
      '</div>' +

      renderHumanGeoDashboardHtml(activeScene, atlas) +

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
        (scHg
          ? '<section class="ga-dossier-card ga-dossier-polecon">' +
              '<h4 class="ga-dossier-title">🏛️ 當時政經格局與地方產業實況</h4>' +
              '<p class="ga-dossier-text">' + esc(scHg.politicalEconomy) + '</p>' +
            '</section>' +
            '<section class="ga-dossier-card ga-dossier-humangeo">' +
              '<h4 class="ga-dossier-title">🌾 人文地理與農商背景讀經鑰匙</h4>' +
              '<p class="ga-dossier-text">' + esc(scHg.exegeticalKey) + '</p>' +
            '</section>'
          : '') +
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

  /* ---------- 主視圖 2：聖經自然與人文地理總論（氣候農曆圖・五縱帶・七大特產・地形剖面） ---------- */
  function renderFrameworkTabHtml(atlas, dem) {
    var mf = atlas.macroFramework || {};
    var climoList = atlas.climographs || [];
    var curClimo = findClimograph(atlas, state.climographId);

    var climoSectionHtml = '';
    if (curClimo) {
      var climoPills = climoList.map(function (c) {
        return '<button type="button" class="ga-era-pill' + (c.id === curClimo.id ? ' active' : '') + '" data-ga-climo="' + esc(c.id) + '">' +
          esc(c.name.split('（')[0]) + ' (' + c.annualRainMm + 'mm)</button>';
      }).join('');
      var climoCrops = (curClimo.crops || []).map(function (cp) {
        return '<span class="ga-crop-chip">' + esc(cp) + '</span>';
      }).join('');
      var climoVerses = (curClimo.biblicalVerses || []).map(function (bv) {
        return '<div class="ga-climo-verse-item">' +
          '<button type="button" class="ga-ref-pill ref-scripture-jump" data-ref="' + esc(bv.ref) + '">📖 ' + esc(bv.ref) + '</button>' +
          '<span>' + esc(bv.note) + '</span>' +
        '</div>';
      }).join('');
      climoSectionHtml = '<section class="ga-climo-panel" aria-label="聖地五大氣候區月均溫與月降雨互動對照圖">' +
        '<div class="ga-climo-head">' +
          '<div>' +
            '<h3 class="ig-table-title" style="margin:0 0 4px;">🌡️ 聖地五大地形帶「溫度 × 降雨量 × 基色農曆」實測氣候圖 (WMO / IMS)</h3>' +
            '<p class="ga-transect-sub" style="margin:0;">點選不同地形帶，直觀比較 25 公里內雨量驟跌 70% 的雨影奇觀，以及秋雨春雨如何決定聖經三大節期與收割時序</p>' +
          '</div>' +
        '</div>' +
        '<div class="ga-era-bar" style="margin:10px 0 12px;">' + climoPills + '</div>' +
        '<div class="ga-climo-kpi-strip">' +
          '<div class="ga-climo-stat"><span>所屬地形帶</span><strong>' + esc(curClimo.zoneTag) + '</strong></div>' +
          '<div class="ga-climo-stat"><span>年均溫</span><strong>' + curClimo.avgTempC.toFixed(1) + '°C</strong></div>' +
          '<div class="ga-climo-stat"><span>冬季 1 月</span><strong>' + esc(curClimo.winterRange.split('（')[0]) + '</strong></div>' +
          '<div class="ga-climo-stat"><span>夏季 7–8 月</span><strong>' + esc(curClimo.summerRange.split('（')[0]) + '</strong></div>' +
          '<div class="ga-climo-stat"><span>年總降雨量</span><strong class="rain-hl">' + curClimo.annualRainMm + ' mm</strong></div>' +
        '</div>' +
        '<div class="ga-transect-svg-wrap">' + renderClimographSvg(curClimo) + '</div>' +
        '<div class="ga-climo-meta-grid">' +
          '<div class="ga-climo-meta-box"><strong>🌾 主要農作物：</strong><div class="ga-chip-cloud" style="margin-top:6px;">' + climoCrops + '</div></div>' +
          '<div class="ga-climo-meta-box"><strong>💧 水源與灌溉機制：</strong><p>' + esc(curClimo.waterSystem) + '</p></div>' +
          '<div class="ga-climo-meta-box ga-climo-meta-wide"><strong>📅 基色農曆與讀經洞見：</strong><p>' + esc(curClimo.gezerInsight) + '</p></div>' +
        '</div>' +
        '<div class="ga-climo-verses">' + climoVerses + '</div>' +
      '</section>';
    }

    var zonesHtml = (mf.fiveZones || []).map(function (z) {
      var zCrops = (z.crops || []).map(function (c) { return '<span class="ga-crop-chip">' + esc(c) + '</span>'; }).join('');
      var zInds = (z.industries || []).map(function (ind) { return '<span class="ga-ind-chip">' + esc(ind) + '</span>'; }).join('');
      return '<div class="ga-zone-card">' +
        '<div class="ga-zone-num">第 ' + z.zoneNo + ' 縱帶</div>' +
        '<h4 class="ga-zone-name">' + esc(z.name) + '</h4>' +
        '<div class="ga-zone-badges">' +
          '<span class="ga-elev-pill">⛰️ ' + esc(z.elevRange) + '</span>' +
          '<span class="ga-rain-pill">🌧️ ' + esc(z.rainfall) + '</span>' +
          (z.avgTemp ? '<span class="ga-temp-badge">🌡️ ' + esc(z.avgTemp) + '</span>' : '') +
        '</div>' +
        '<div class="ga-zone-geo"><strong>岩層地質：</strong>' + esc(z.geology) + '</div>' +
        (z.waterStrategy ? '<div class="ga-zone-geo"><strong>水利農法：</strong>' + esc(z.waterStrategy) + '</div>' : '') +
        (zCrops ? '<div class="ga-zone-chips"><strong>🌾 農作：</strong><div class="ga-chip-cloud">' + zCrops + '</div></div>' : '') +
        (zInds ? '<div class="ga-zone-chips"><strong>⚒️ 產業：</strong><div class="ga-chip-cloud">' + zInds + '</div></div>' : '') +
        '<p class="ga-zone-role">' + esc(z.biblicalRole) + '</p>' +
      '</div>';
    }).join('');

    var speciesHtml = (atlas.sevenSpecies || []).map(function (sp) {
      var refs = (sp.refs || []).map(function (r) {
        return '<button type="button" class="ga-ref-pill ref-scripture-jump" data-ref="' + esc(r) + '">📖 ' + esc(r) + '</button>';
      }).join('');
      return '<div class="ga-dossier-card ga-species-card">' +
        '<div class="ga-species-head">' +
          '<span class="ga-species-icon">' + esc(sp.icon) + '</span>' +
          '<div><h4 class="ga-dossier-title" style="margin:0;">' + esc(sp.name) + '</h4><small class="ga-species-cat">' + esc(sp.category) + '</small></div>' +
        '</div>' +
        '<div class="ga-species-meta"><strong>🌦️ 氣候與地形需求：</strong>' + esc(sp.climateNeed) + '</div>' +
        '<div class="ga-species-meta"><strong>📅 農時與作業節律：</strong>' + esc(sp.season) + '</div>' +
        '<p class="ga-dossier-text" style="margin-top:6px;">' + esc(sp.economicRole) + '</p>' +
        '<div class="ga-keyrefs-row" style="margin-top:8px;">' + refs + '</div>' +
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
      climoSectionHtml +
      '<h3 class="ig-table-title" style="margin:22px 0 10px;">⛰️ 南黎凡特西至東「五大縱貫地形帶」自然與人文矩陣</h3>' +
      '<div class="ga-zones-grid">' + zonesHtml + '</div>' +
      '<h3 class="ig-table-title" style="margin:24px 0 10px;">🌾 申命記 8:8「應許地七大特產」與古代關鍵民生工藝圖鑑</h3>' +
      '<div class="ga-dossier-grid">' + speciesHtml + '</div>' +
      '<h3 class="ig-table-title" style="margin:22px 0 10px;">🌦️ 聖經氣候與水文解經四大定律</h3>' +
      '<div class="ga-dossier-grid">' + climateHtml + '</div>' +
      '<h3 class="ig-table-title" style="margin:22px 0 10px;">🛣️ 古代近東三大國際戰略與宣教走廊</h3>' +
      '<div class="ga-hw-grid">' + hwHtml + '</div>' +
      '<h3 class="ig-table-title" style="margin:22px 0 10px;">📐 六大經典聖經地形高程實測剖面總覽 (NASA SRTM)</h3>' +
      allTransects +
    '</div>';
  }

  /* ---------- 主視圖 NEW：九大聖經時代主要產業與政經狀況（補充資料＋地理圖集共用旗艦模組） ---------- */
  function renderEraEconomyHtml(atlas) {
    var eras = (atlas && atlas.eraEconomy) || [];
    var currencies = (atlas && atlas.weightsAndCurrencies) || [];
    if (!eras.length) return '<p class="placeholder">各時代政經與產業資料庫載入中...</p>';

    var q = (state.eraEconSearch || '').trim().toLowerCase();
    var filteredEras = eras.filter(function (e) {
      if (!q) return true;
      var hay = [
        e.eraName, e.period, e.archaeologyPeriod, e.booksRange, e.headline,
        e.summary, e.climateAndHumanEnv, e.politicalLandscape, e.economicSystem,
        e.socialStructure,
        (e.currencyAndTax && e.currencyAndTax.currency) || '',
        (e.currencyAndTax && e.currencyAndTax.taxation) || '',
        (e.currencyAndTax && e.currencyAndTax.tradeHubs) || '',
        (e.majorIndustries || []).map(function (i) { return i.name + ' ' + i.detail + ' ' + i.archaeology; }).join(' '),
        (e.exegeticalCases || []).map(function (c) { return c.title + ' ' + c.quoteRef + ' ' + c.verseQuote + ' ' + c.insight; }).join(' ')
      ].join(' ').toLowerCase();
      return hay.indexOf(q) !== -1;
    });

    var activeEra = findEraEconomy(atlas, state.eraEconId);
    if (filteredEras.length && !filteredEras.some(function (e) { return e.id === activeEra.id; })) {
      activeEra = filteredEras[0];
      state.eraEconId = activeEra.id;
    }

    var viewSwitcher = '<div class="ga-econ-toolbar">' +
      '<div class="ga-layer-switcher" role="tablist" aria-label="切換時代政經檢視模式" style="margin-bottom:0;">' +
        '<button type="button" class="ga-layer-btn' + (state.eraEconView === 'detail' ? ' active' : '') + '" data-ga-econview="detail">🏛️ 分時代深度檔案 (' + eras.length + ' 大時期)</button>' +
        '<button type="button" class="ga-layer-btn' + (state.eraEconView === 'matrix' ? ' active' : '') + '" data-ga-econview="matrix">📊 跨時代政經產業對照表</button>' +
        '<button type="button" class="ga-layer-btn' + (state.eraEconView === 'currency' ? ' active' : '') + '" data-ga-econview="currency">🪙 聖經貨幣・度量衡與購買力換算</button>' +
      '</div>' +
      '<div class="ga-search-row" style="margin-top:10px;">' +
        '<input type="search" id="gaEraEconSearch" class="kb-search-input" value="' + esc(state.eraEconSearch) + '" placeholder="🔍 搜尋時代、產業、貨幣、稅制、考古或經文...">' +
        (state.eraEconSearch ? '<button type="button" class="kb-pill-btn" data-ga-cleareconsearch="1">✕ 清除</button>' : '') +
      '</div>' +
    '</div>';

    var bodyHtml = '';

    if (state.eraEconView === 'currency') {
      var filteredCurr = currencies.filter(function (wc) {
        if (!q) return true;
        return [wc.category, wc.name, wc.era, wc.metric, wc.purchasingPower, (wc.refs || []).join(' ')].join(' ').toLowerCase().indexOf(q) !== -1;
      });
      var currRows = filteredCurr.map(function (wc) {
        var rLinks = (wc.refs || []).map(function (r) {
          return '<button type="button" class="ga-ref-pill ref-scripture-jump" data-ref="' + esc(r) + '">📖 ' + esc(r) + '</button>';
        }).join('');
        return '<tr>' +
          '<td><span class="ga-econ-cat-tag">' + esc(wc.category) + '</span><br><strong>' + esc(wc.name) + '</strong></td>' +
          '<td>' + esc(wc.era) + '</td>' +
          '<td>' + esc(wc.metric) + '</td>' +
          '<td>' + esc(wc.purchasingPower) + '</td>' +
          '<td><div class="ga-keyrefs-row">' + rLinks + '</div></td>' +
        '</tr>';
      }).join('');
      bodyHtml = '<div class="ga-econ-table-card">' +
        '<h3 class="ig-table-title" style="margin:0 0 8px;">🪙 聖經貨幣、重量容量與古代物價購買力速查表</h3>' +
        '<p class="ga-transect-sub" style="margin:0 0 12px;">從青銅時代的「稱量白銀舍客勒」、波斯「金達利克」到新約「得拿利烏斯銀錢」與「推羅聖殿銀幣」，讀懂聖經每一筆金額與比喻背後的真實生活重量。</p>' +
        (filteredCurr.length
          ? '<div class="timeline-table-wrap"><table class="ref-data-table ga-econ-table">' +
              '<thead><tr><th>單位名稱</th><th>通行時代</th><th>現代公制換算</th><th>當時購買力與研經實例</th><th>核心經文</th></tr></thead>' +
              '<tbody>' + currRows + '</tbody></table></div>'
          : '<p class="placeholder">查無符合「' + esc(state.eraEconSearch) + '」之貨幣或度量衡條目。</p>') +
      '</div>';
    } else if (state.eraEconView === 'matrix') {
      var rowsHtml = filteredEras.map(function (e) {
        var inds = (e.majorIndustries || []).map(function (i) { return i.icon + ' ' + i.name; }).join(' · ');
        return '<tr class="ga-econ-matrix-row" data-ga-pickera="' + esc(e.id) + '" role="button" tabindex="0" title="點選展開此時代完整政經檔案">' +
          '<td><strong>' + esc(e.icon + ' ' + e.eraName) + '</strong><br><small class="ga-muted-sm">' + esc(e.period) + '</small><br><span class="ga-econ-arch-pill">' + esc(e.archaeologyPeriod.split('（')[0]) + '</span></td>' +
          '<td>' + esc(e.booksRange) + '</td>' +
          '<td>' + esc(inds) + '</td>' +
          '<td>' + esc((e.currencyAndTax && e.currencyAndTax.currency) || '') + '</td>' +
          '<td>' + esc(e.headline) + ' <span class="ga-row-open-cta">查看詳解 ➔</span></td>' +
        '</tr>';
      }).join('');
      bodyHtml = '<div class="ga-econ-table-card">' +
        '<h3 class="ig-table-title" style="margin:0 0 8px;">📊 創世記至啟示錄「九大歷史時期」主要產業與政經演變總覽</h3>' +
        '<p class="ga-transect-sub" style="margin:0 0 12px;">點擊任一時期列，立即展開該時代完整的國際政治、稅制、四大核心產業與經文政經解讀實戰。</p>' +
        (filteredEras.length
          ? '<div class="timeline-table-wrap"><table class="ref-data-table ga-econ-table">' +
              '<thead><tr><th>時代與考古分期</th><th>涵蓋書卷</th><th>主要產業結構</th><th>貨幣與交換制度</th><th>政經主軸與解經核心</th></tr></thead>' +
              '<tbody>' + rowsHtml + '</tbody></table></div>'
          : '<p class="placeholder">查無符合「' + esc(state.eraEconSearch) + '」之時代資料。</p>') +
      '</div>';
    } else {
      var eraPills = eras.map(function (e) {
        var on = activeEra && e.id === activeEra.id;
        var matched = filteredEras.some(function (fe) { return fe.id === e.id; });
        return '<button type="button" class="ga-era-pill' + (on ? ' active' : '') + (matched ? '' : ' dimmed') + '" data-ga-eraecon="' + esc(e.id) + '" title="' + esc(e.period + ' · ' + e.booksRange) + '">' +
          esc(e.icon + ' ' + e.eraName.split('：')[0]) + '</button>';
      }).join('');

      if (!filteredEras.length || !activeEra) {
        bodyHtml = '<div class="ga-era-bar" style="margin-bottom:12px;">' + eraPills + '</div>' +
          '<p class="placeholder">找不到符合「' + esc(state.eraEconSearch) + '」的時代政經資料，請嘗試其他關鍵字。</p>';
      } else {
        var curIdx = eras.indexOf(activeEra);
        var prevEra = curIdx > 0 ? eras[curIdx - 1] : null;
        var nextEra = curIdx < eras.length - 1 ? eras[curIdx + 1] : null;
        var ct = activeEra.currencyAndTax || {};

        var industriesHtml = (activeEra.majorIndustries || []).map(function (ind) {
          var rBtns = (ind.refs || []).map(function (r) {
            return '<button type="button" class="ga-ref-pill ref-scripture-jump" data-ref="' + esc(r) + '">📖 ' + esc(r) + '</button>';
          }).join('');
          return '<div class="ga-ind-card">' +
            '<div class="ga-ind-card-head"><span class="ga-ind-card-icon">' + esc(ind.icon) + '</span><h5>' + esc(ind.name) + '</h5></div>' +
            '<p class="ga-dossier-text">' + esc(ind.detail) + '</p>' +
            (ind.archaeology ? '<div class="ga-arch-evidence"><strong>🏺 考古與歷史文獻實證：</strong>' + esc(ind.archaeology) + '</div>' : '') +
            '<div class="ga-keyrefs-row" style="margin-top:8px;">' + rBtns + '</div>' +
          '</div>';
        }).join('');

        var casesHtml = (activeEra.exegeticalCases || []).map(function (cs, idx) {
          return '<div class="ga-exeg-case-card">' +
            '<div class="ga-exeg-case-head">' +
              '<span class="ga-exeg-num">研經案例 ' + (idx + 1) + '</span>' +
              '<h5>' + esc(cs.title) + '</h5>' +
            '</div>' +
            '<blockquote class="ga-spot-quote ga-exeg-quote">「' + esc(cs.verseQuote) + '」<cite class="ref-scripture-jump" data-ref="' + esc(cs.quoteRef) + '">—— ' + esc(cs.quoteRef) + '（和合本・點此閱讀本章）</cite></blockquote>' +
            '<p class="ga-dossier-text">' + esc(cs.insight) + '</p>' +
          '</div>';
        }).join('');

        var sceneLinksHtml = (activeEra.sceneIds || []).map(function (sid) {
          var sc = findScene(sid);
          if (!sc) return '';
          return '<button type="button" class="kb-pill-btn ga-cross-scene-btn" data-ga-jumptoscene="' + esc(sc.id) + '">🗺️ #' + sc.order + ' ' + esc(sc.title.split('（')[0]) + '</button>';
        }).join('');
        var trajLinksHtml = (activeEra.trajIds || []).map(function (tid) {
          var tr = findTrajectory(tid);
          if (!tr) return '';
          return '<button type="button" class="kb-pill-btn ga-cross-traj-btn" data-ga-jumptotraj="' + esc(tr.id) + '">' + esc(tr.icon) + ' ' + esc(tr.shortTitle) + ' 軌跡地圖</button>';
        }).join('');

        bodyHtml = '<div class="ga-era-bar" role="tablist" aria-label="選擇聖經歷史政經時期" style="margin-bottom:14px;">' + eraPills + '</div>' +
          '<article class="ga-scene-showcase ga-econ-showcase" id="gaEraEconShowcase">' +
            '<header class="ga-scene-header">' +
              '<div class="ga-scene-title-wrap">' +
                '<div class="ga-econ-badges-row">' +
                  '<span class="ga-scene-order-badge">' + esc(activeEra.icon) + ' 第 ' + activeEra.order + ' / ' + eras.length + ' 時期 · ' + esc(activeEra.period) + '</span>' +
                  '<span class="ga-econ-arch-pill">🏺 ' + esc(activeEra.archaeologyPeriod) + '</span>' +
                  '<span class="ga-econ-books-pill">📚 ' + esc(activeEra.booksRange) + '</span>' +
                '</div>' +
                '<h3 class="ga-scene-title">' + esc(activeEra.eraName) + '</h3>' +
                '<p class="ga-scene-subtitle">' + esc(activeEra.headline) + '</p>' +
              '</div>' +
              '<div class="ga-scene-nav-btns">' +
                (prevEra ? '<button type="button" class="kb-pill-btn" data-ga-eraecon="' + esc(prevEra.id) + '">◀ 上一時期</button>' : '') +
                (nextEra ? '<button type="button" class="kb-pill-btn" data-ga-eraecon="' + esc(nextEra.id) + '">下一時期 ▶</button>' : '') +
              '</div>' +
            '</header>' +

            '<p class="ga-econ-lead">' + esc(activeEra.summary) + '</p>' +

            '<div class="ga-econ-kpi-strip">' +
              '<div class="ga-econ-kpi"><strong>🪙 貨幣與交易媒介</strong><span>' + esc(ct.currency || '') + '</span></div>' +
              '<div class="ga-econ-kpi"><strong>⚖️ 稅賦與貢納體制</strong><span>' + esc(ct.taxation || '') + '</span></div>' +
              '<div class="ga-econ-kpi"><strong>🛣️ 核心國際商貿幹線</strong><span>' + esc(ct.tradeHubs || '') + '</span></div>' +
            '</div>' +

            '<div class="ga-dossier-grid ga-econ-context-grid">' +
              '<section class="ga-dossier-card ga-dossier-polecon">' +
                '<h4 class="ga-dossier-title">🏛️ 政權格局與國際地緣政治</h4>' +
                '<p class="ga-dossier-text">' + esc(activeEra.politicalLandscape) + '</p>' +
              '</section>' +
              '<section class="ga-dossier-card ga-dossier-exegetical">' +
                '<h4 class="ga-dossier-title">📊 經濟制度、土地產權與貿易體系</h4>' +
                '<p class="ga-dossier-text">' + esc(activeEra.economicSystem) + '</p>' +
              '</section>' +
              '<section class="ga-dossier-card ga-dossier-humangeo">' +
                '<h4 class="ga-dossier-title">🌦️ 氣候人地環境與生計制約</h4>' +
                '<p class="ga-dossier-text">' + esc(activeEra.climateAndHumanEnv) + '</p>' +
              '</section>' +
              '<section class="ga-dossier-card ga-dossier-spiritual">' +
                '<h4 class="ga-dossier-title">👥 社會階層結構與百姓日常民生</h4>' +
                '<p class="ga-dossier-text">' + esc(activeEra.socialStructure) + '</p>' +
              '</section>' +
            '</div>' +

            '<h4 class="ig-table-title" style="margin:20px 0 10px;">⚒️ 本時代四大主要產業與考古實證</h4>' +
            '<div class="ga-ind-grid">' + industriesHtml + '</div>' +

            '<h4 class="ig-table-title" style="margin:22px 0 10px;">📖 經文政經解讀實戰：看懂產業與制度如何打開聖經原意</h4>' +
            '<div class="ga-exeg-grid">' + casesHtml + '</div>' +

            ((sceneLinksHtml || trajLinksHtml)
              ? '<div class="ga-econ-crosslinks">' +
                  '<div class="ga-econ-cross-title">🗺️ 立即前往本時代 3D 立體地形與地理場景：</div>' +
                  '<div class="ga-econ-cross-btns">' + trajLinksHtml + sceneLinksHtml + '</div>' +
                '</div>'
              : '') +
          '</article>';
      }
    }

    return '<div class="ga-era-economy-wrap">' +
      '<div class="ga-fw-hero">' +
        '<h3>🏛️ 聖經九大歷史時代：主要產業、政經狀況與經文解讀全書</h3>' +
        '<p>從族長時代稱量銀兩的青銅商道、埃及新王國積貨城勞役、士師時期非利士鐵器封鎖、所羅門紅海商隊與 LMLK 王室稅罈、巴比倫《阿爾耶胡都泥板》與波斯金達利克，到兩約之間希臘包稅制、第一世紀抹大拉醃魚業與羅馬銀錢，直至啟示錄老底嘉銀行與行會經濟抵制——完整還原每個時代的真實民生與政治經濟，讓難懂經文與比喻豁然開朗！</p>' +
      '</div>' +
      viewSwitcher +
      bodyHtml +
    '</div>';
  }

  /* ---------- 主視圖 3：3D 地形模型實驗室與公有領域圖資庫 ---------- */
  function renderDemLabTabHtml(dem, atlas) {
    if (!dem || !dem.regions) return '<p class="placeholder">3D DEM 高程資料載入中...</p>';
    var regIds = Object.keys(dem.regions);
    var curReg = dem.regions[state.activeRegion3D] || dem.regions[regIds[0]];
    var regHgMap = (atlas && atlas.regionHumanGeo) || {};
    var curRegHg = regHgMap[curReg.id] || null;
    var curHud = curRegHg ? buildClimateHudHtml({
      temp: curRegHg.tempRange,
      rain: '年雨 ' + curRegHg.rainRange,
      crops: curRegHg.crops,
      zone: curRegHg.climateSummary
    }) : '';

    var regPills = regIds.map(function (rid) {
      var r = dem.regions[rid];
      return '<button type="button" class="ga-era-pill' + (rid === curReg.id ? ' active' : '') + '" data-ga-reg3d="' + esc(rid) + '">' + esc(r.nameZh.split('（')[0]) + '</button>';
    }).join('');

    var regCards = regIds.map(function (rid) {
      var r = dem.regions[rid];
      var rhg = regHgMap[rid];
      return '<div class="ga-dem-pack-card">' +
        '<img src="' + esc(verUrl(r.topoMapPath)) + '" alt="' + esc(r.nameZh) + '" class="ga-dem-thumb" loading="lazy">' +
        '<div class="ga-dem-pack-body">' +
          '<strong>' + esc(r.nameZh) + '</strong>' +
          '<div class="ga-dem-meta">WGS84: [' + r.bbox.join(', ') + '] · 海拔: ' + fmtElev(r.minElevM) + ' ～ ' + fmtElev(r.maxElevM) + '</div>' +
          (rhg
            ? '<div class="ga-dem-hg-line">🌡️ ' + esc(rhg.tempRange) + ' · 🌧️ ' + esc(rhg.rainRange) + ' · 🌾 ' + esc((rhg.crops || []).slice(0, 4).join('、')) + '</div>'
            : '') +
          '<div class="ga-dem-links">' +
            '<button type="button" class="kb-pill-btn" data-ga-reg3d="' + esc(rid) + '">🧊 載入 3D 檢視台</button>' +
            '<button type="button" class="kb-pill-btn" data-ga-export-obj="' + esc(rid) + '">📥 匯出 .OBJ 模型</button>' +
            '<a href="' + esc(verUrl(r.heightmapPath)) + '" download="' + esc(rid) + '_heightmap.png" class="kb-pill-btn" style="text-decoration:none;">🖼️ Heightmap</a>' +
            '<a href="' + esc(verUrl(r.topoMapPath)) + '" target="_blank" rel="noopener" class="kb-pill-btn" style="text-decoration:none;">🗺️ 地形圖</a>' +
            '<a href="' + esc(verUrl(r.satMapPath)) + '" target="_blank" rel="noopener" class="kb-pill-btn" style="text-decoration:none;">🛰️ 衛星圖</a>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');

    var archCards = (dem.archivalMaps || []).map(function (a) {
      return '<div class="ga-arch-card">' +
        '<a href="' + esc(verUrl(a.path)) + '" target="_blank" rel="noopener"><img src="' + esc(verUrl(a.path)) + '" alt="' + esc(a.titleZh) + '" class="ga-arch-thumb" loading="lazy"></a>' +
        '<div class="ga-arch-info">' +
          '<strong>' + esc(a.titleZh) + '</strong>' +
          '<small>' + esc(a.source) + ' · ' + esc(a.license) + '</small>' +
        '</div>' +
      '</div>';
    }).join('');

    return '<div class="ga-dem-lab">' +
      '<div class="ga-fw-hero">' +
        '<h3>🧊 聖經 3D 數值地形模型實驗室 (NASA SRTM DEM) 與公有領域圖資庫</h3>' +
        '<p>收錄 8 大聖經地理區輕量極速版等高地形圖、NASA 無雲衛星圖、灰階位移高程圖（Heightmap PNG）與即時 3D 互動檢視台。支援 360° 旋轉俯仰、動態日照光影、儲存立體圖 PNG，以及匯出帶貼圖座標的 Wavefront <code>.OBJ</code> 三維模型供 Blender / Three.js / 3D 列印建模。</p>' +
      '</div>' +
      '<div class="ga-era-bar" style="margin-bottom:10px;">' + regPills + '</div>' +
      build3DStageHtml(curReg, curReg.nameZh, curHud) +
      (curRegHg
        ? '<div class="ga-leg-desc-banner" style="margin-top:10px;border-left-color:var(--accent);">' +
            '<strong>🌡️ ' + esc(curReg.nameZh.split('（')[0]) + ' 人文氣候與經濟摘要</strong>' +
            '<span>' + esc(curRegHg.climateSummary) + ' · 溫度：' + esc(curRegHg.tempRange) + ' · 雨量：' + esc(curRegHg.rainRange) + ' · 經濟定位：' + esc(curRegHg.economyNote) + '</span>' +
          '</div>'
        : '') +
      '<h3 class="ig-table-title" style="margin:24px 0 10px;">📦 八大聖經地理區 3D DEM 高程包與地圖下載</h3>' +
      '<div class="ga-dem-packs-grid">' + regCards + '</div>' +
      '<h3 class="ig-table-title" style="margin:24px 0 10px;">📜 十四幅公有領域歷史古地圖、浮雕模型與國際太空站實拍典藏</h3>' +
      '<div class="ga-arch-grid">' + archCards + '</div>' +
    '</div>';
  }

  /* ---------- 雙欄研經工作台 (Workbench W -> ⏳ 年代地圖) 嵌入式卡片 ---------- */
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
      '<div class="wb-card-title">🗺️ ' + (isExactChap ? ('本章（第 ' + chap + ' 章）聖經地理與人文政經') : '本卷核心聖經地理、氣候農產與時代政經') + '</div>';

    var trajIds = (atlas.bookTrajectoryMap && atlas.bookTrajectoryMap[String(bookNo)]) || [];
    if (trajIds.length) {
      var trObj = findTrajectory(trajIds[0]);
      if (trObj) {
        html += '<button type="button" class="wb-btn-fullstudy ga-open-traj-btn" data-ga-opentraj="' + esc(trObj.id) + '" style="width:100%;cursor:pointer;margin-bottom:8px;">' +
          '<span>' + esc(trObj.icon) + ' 開啟「' + esc(trObj.shortTitle) + '」' + trObj.totalStops + ' 站完整移動軌跡圖</span>' +
        '</button>';
      }
    }

    var eraEconId = atlas.bookEraEconomyMap && atlas.bookEraEconomyMap[String(bookNo)];
    var eraEconObj = eraEconId ? findEraEconomy(atlas, eraEconId) : null;
    if (eraEconObj) {
      html += '<button type="button" class="wb-btn-fullstudy ga-open-eraecon-btn" data-ga-openeraecon="' + esc(eraEconObj.id) + '" style="width:100%;cursor:pointer;margin-bottom:8px;">' +
        '<span>🏛️ 研讀本卷時代政經與主要產業（' + esc(eraEconObj.eraName.split('：')[0]) + '）</span>' +
      '</button>';
    }

    ids.slice(0, 2).forEach(function (sid) {
      var sc = findScene(sid);
      if (!sc) return;
      var reg = (dem && dem.regions && dem.regions[sc.regionId]) || null;
      var hg = sc.humanGeo || null;
      html += '<div class="ga-wb-scene-item">' +
        (reg ? '<div class="ga-wb-thumb-wrap"><img src="' + esc(verUrl(reg.topoMapPath)) + '" alt="' + esc(sc.title) + '" class="ga-wb-thumb" loading="lazy"><span class="ga-wb-elev-tag">3D 地形 · 基準 ' + esc(fmtElev(sc.elevM)) + '</span></div>' : '') +
        '<div class="ga-wb-scene-title">#' + sc.order + ' ' + esc(sc.title) + '</div>' +
        '<div class="ga-wb-scene-sub">' + esc(sc.subtitle) + '</div>' +
        (hg
          ? '<div class="ga-wb-hg-pills">' +
              '<span class="ga-wb-hg-pill">🌡️ ' + esc(hg.avgTempC) + '</span>' +
              '<span class="ga-wb-hg-pill">🌧️ ' + esc(hg.annualRainMm) + '</span>' +
              '<span class="ga-wb-hg-pill">🌾 ' + esc((hg.crops || []).slice(0, 3).join('、')) + '</span>' +
            '</div>' +
            '<p class="wb-text" style="margin-top:5px;"><strong>🏛️ 政經產業：</strong>' + esc(hg.politicalEconomy.slice(0, 105)) + '…</p>'
          : '') +
        '<p class="wb-text" style="margin-top:5px;"><strong>⛰️ 地形地質：</strong>' + esc(sc.terrainAndGeology.slice(0, 105)) + '…</p>' +
        '<p class="wb-text" style="margin-top:4px;"><strong>🔍 地圖解經：</strong>' + esc(sc.strategicAndExegetical.slice(0, 110)) + '…</p>' +
        '<button type="button" class="wb-btn-fullstudy ga-open-atlas-btn" data-ga-openscene="' + esc(sc.id) + '" style="width:100%;cursor:pointer;margin-top:8px;">' +
          '<span>🧊 開啟 3D 立體地形與氣候農產詳解</span>' +
        '</button>' +
      '</div>';
    });

    html += '</div>';
    return html;
  }

  /* ---------- 綁定 3D 舞台事件 ---------- */
  function bind3DStageEvents(container, onJumpScripture, onReRender) {
    var stageEl = container.querySelector('#ga3DStageBox');
    if (!stageEl) return;
    var canvas = stageEl.querySelector('#ga3DCanvas');
    var dem = getDem();
    var atlas = getAtlas();
    var rid = stageEl.getAttribute('data-region');
    var region = dem && dem.regions && dem.regions[rid];
    if (!canvas || !region) return;

    var activeScene = null;
    var markers = [];
    var renderOpts = {};
    if (state.subTab === 'trajectories') {
      var activeTraj = findTrajectory(state.trajId);
      var activeLeg = activeTraj && activeTraj.legs && activeTraj.legs[state.trajLegIdx];
      if (activeLeg && activeLeg.stops) {
        markers = activeLeg.stops;
        var hops3D = terrainHops(activeTraj, activeLeg);
        activeScene = {
          pathCoords: hops3D ? [].concat.apply([], hops3D) : []
        };
        renderOpts = {
          isTrajectory: true,
          routeColor: activeLeg.color,
          activeStopIdx: state.trajStopIdx,
          compactLabels: activeLeg.stops.length >= 6
        };
      }
    } else if (state.subTab === 'scenes') {
      activeScene = findScene(state.sceneId);
      markers = (activeScene && activeScene.markers) || [];
      renderOpts = {
        activeStopIdx: typeof state.sceneMarkerIdx === 'number' ? state.sceneMarkerIdx : 0
      };
    } else if (atlas && atlas.scenes) {
      atlas.scenes.forEach(function (s) {
        if (s.regionId === rid && s.markers && s.markers[0]) markers.push(s.markers[0]);
      });
      markers = markers.slice(0, 6);
    }

    function redraw() {
      render3DSceneToCanvas(stageEl, region, activeScene, markers, renderOpts);
    }
    redraw();
    upgradeRelief(region,stageEl,redraw);
    if (window.ResizeObserver) {
      const observer = new ResizeObserver(() => {
        if (!stageEl.isConnected) observer.disconnect();
        else if (canvas.clientWidth) redraw();
      });
      observer.observe(canvas);
    }

    var pointers = {};
    var prevPinchDist = 0;
    var prevPinchMid = null;
    var panClamp = 1.55;

    function applyScreenPan(dx, dy) {
      var panScale = 0.0032 / Math.max(0.45, state.zoom);
      var yBoost = 1.0 / Math.max(0.38, Math.sin(state.pitch));
      var cosY = Math.cos(state.yaw), sinY = Math.sin(state.yaw);
      // 精準相機投影平面映射：向右拖(dx>0)地圖右移、向下拖(dy>0)地圖下移，360°皆直覺跟手
      state.panX += (-dx * cosY - dy * sinY * yBoost) * panScale;
      state.panY += (dx * sinY - dy * cosY * yBoost) * panScale;
      state.panX = Math.max(-panClamp, Math.min(panClamp, state.panX));
      state.panY = Math.max(-panClamp, Math.min(panClamp, state.panY));
    }

    function syncDragModeUI() {
      var isPan = state.dragMode === 'pan';
      canvas.classList.toggle('mode-pan', isPan);
      canvas.classList.toggle('mode-rotate', !isPan);
      stageEl.querySelectorAll('[data-ga-dragmode]').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-ga-dragmode') === state.dragMode);
      });
      var helpEl = stageEl.querySelector('#ga3DHudHelp');
      if (helpEl) {
        helpEl.textContent = isPan
          ? '✋ 左鍵／單指拖曳移動地形 · 右鍵／Shift+拖曳 360°旋轉 · Ctrl／⌘＋滾輪／雙指縮放平移 · 方向鍵微移'
          : '🔄 左鍵／單指 360°旋轉 · 右鍵／Shift+拖曳／雙指移動地形 · Ctrl／⌘＋滾輪縮放 · 方向鍵微移';
      }
    }

    var viewport = stageEl.querySelector('.ga-3d-viewport') || canvas;
    var suppressPinClickUntil = 0;

    viewport.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    viewport.addEventListener('pointerdown', function (e) {
      if (e.target && e.target.closest && e.target.closest('.ga-3d-navpad')) return;
      if (e.button === 1) e.preventDefault();
      pointers[e.pointerId] = {
        x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY,
        moved: false, button: e.button, shift: e.shiftKey
      };
      canvas.classList.add('dragging');
      var ids = Object.keys(pointers);
      if (ids.length === 2) {
        var p0 = pointers[ids[0]], p1 = pointers[ids[1]];
        prevPinchDist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
        prevPinchMid = { x: (p0.x + p1.x) * 0.5, y: (p0.y + p1.y) * 0.5 };
      }
      try { viewport.setPointerCapture(e.pointerId); } catch (err) {}
    });

    viewport.addEventListener('pointermove', function (e) {
      if (!pointers[e.pointerId]) return;
      var prev = pointers[e.pointerId];
      var dx = e.clientX - prev.x;
      var dy = e.clientY - prev.y;
      if (!prev.moved && Math.hypot(e.clientX - prev.startX, e.clientY - prev.startY) >= 5) {
        prev.moved = true;
      }
      pointers[e.pointerId].x = e.clientX;
      pointers[e.pointerId].y = e.clientY;

      var ids = Object.keys(pointers);
      if (ids.length === 2) {
        var p0 = pointers[ids[0]], p1 = pointers[ids[1]];
        var dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
        var mid = { x: (p0.x + p1.x) * 0.5, y: (p0.y + p1.y) * 0.5 };
        if (prevPinchDist > 10 && dist > 10) {
          state.zoom = Math.max(0.55, Math.min(4.8, state.zoom * (dist / prevPinchDist)));
        }
        if (prevPinchMid) {
          applyScreenPan(mid.x - prevPinchMid.x, mid.y - prevPinchMid.y);
        }
        prevPinchDist = dist;
        prevPinchMid = mid;
        redraw();
        return;
      }

      if (!prev.moved) return;

      // 主模式決定左鍵/單指動作，右鍵/中鍵/Shift/Alt 則自動切換為另一動作
      var altAction = (e.shiftKey || e.altKey || prev.button === 2 || prev.button === 1);
      var shouldPan = (state.dragMode === 'pan') ? !altAction : altAction;
      if (shouldPan) {
        applyScreenPan(dx, dy);
      } else {
        state.yaw -= dx * 0.0075;
        state.pitch = Math.max(0.14, Math.min(1.48, state.pitch + dy * 0.0065));
      }
      redraw();
    });

    function upPtr(e) {
      var rec = pointers[e.pointerId];
      if (rec && rec.moved) suppressPinClickUntil = Date.now() + 260;
      delete pointers[e.pointerId];
      if (!Object.keys(pointers).length) canvas.classList.remove('dragging');
      prevPinchDist = 0;
      prevPinchMid = null;
    }
    viewport.addEventListener('pointerup', upPtr);
    viewport.addEventListener('pointercancel', upPtr);

    canvas.addEventListener('dblclick', function () {
      state.panX = 0; state.panY = 0;
      redraw();
    });

    canvas.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var stepPx = 42;
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') { e.preventDefault(); applyScreenPan(0, stepPx); redraw(); }
      else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') { e.preventDefault(); applyScreenPan(0, -stepPx); redraw(); }
      else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { e.preventDefault(); applyScreenPan(stepPx, 0); redraw(); }
      else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { e.preventDefault(); applyScreenPan(-stepPx, 0); redraw(); }
      else if (e.key === 'q' || e.key === 'Q') { e.preventDefault(); state.yaw -= 0.18; redraw(); }
      else if (e.key === 'e' || e.key === 'E') { e.preventDefault(); state.yaw += 0.18; redraw(); }
      else if (e.key === '+' || e.key === '=') { e.preventDefault(); state.zoom = Math.min(4.8, state.zoom * 1.15); redraw(); }
      else if (e.key === '-' || e.key === '_') { e.preventDefault(); state.zoom = Math.max(0.55, state.zoom * 0.87); redraw(); }
      else if (e.key === 'r' || e.key === 'R' || e.key === '0') { e.preventDefault(); state.panX = 0; state.panY = 0; redraw(); }
    });

    stageEl.querySelectorAll('[data-ga-dragmode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.dragMode = btn.getAttribute('data-ga-dragmode') || 'pan';
        syncDragModeUI();
      });
    });

    stageEl.querySelectorAll('[data-ga-recenter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.panX = 0; state.panY = 0;
        redraw();
      });
    });

    function bindHoldAction(btn, fn) {
      var holdTimer = null;
      var stopHold = function () {
        if (holdTimer) { clearInterval(holdTimer); holdTimer = null; }
      };
      btn.addEventListener('pointerdown', function (e) {
        e.stopPropagation();
        fn();
        stopHold();
        holdTimer = setInterval(fn, 45);
      });
      btn.addEventListener('pointerup', stopHold);
      btn.addEventListener('pointerleave', stopHold);
      btn.addEventListener('pointercancel', stopHold);
    }

    stageEl.querySelectorAll('[data-ga-pan]').forEach(function (btn) {
      var parts = (btn.getAttribute('data-ga-pan') || '0,0').split(',');
      var px = (parseFloat(parts[0]) || 0) * 32;
      var py = (parseFloat(parts[1]) || 0) * 32;
      bindHoldAction(btn, function () { applyScreenPan(px, py); redraw(); });
    });

    stageEl.querySelectorAll('[data-ga-rot]').forEach(function (btn) {
      var delta = (parseFloat(btn.getAttribute('data-ga-rot')) || 0) * 0.5;
      bindHoldAction(btn, function () { state.yaw += delta; redraw(); });
    });

    viewport.addEventListener('wheel', function (e) {
      if (!e.ctrlKey && !e.metaKey && document.fullscreenElement !== stageEl && !stageEl.classList.contains('ga-3d-theater')) return;
      e.preventDefault();
      var factor = e.deltaY < 0 ? 1.13 : 0.885;
      state.zoom = Math.max(0.55, Math.min(4.8, state.zoom * factor));
      redraw();
    }, { passive: false });

    var sunSlider = stageEl.querySelector('#gaSunSlider');
    var sunVal = stageEl.querySelector('#gaSunDegVal');
    if (sunSlider) {
      sunSlider.addEventListener('input', function () {
        state.sunDeg = parseInt(sunSlider.value, 10) || 315;
        if (sunVal) sunVal.textContent = state.sunDeg + '°';
        redraw();
      });
    }

    var pinsOv = stageEl.querySelector('#ga3DPinsOverlay');
    if (pinsOv) {
      pinsOv.addEventListener('click', function (e) {
        if (Date.now() < suppressPinClickUntil) return;
        var tStop = e.target.closest ? e.target.closest('[data-ga-trajstop]') : null;
        if (tStop) {
          var tIdx = parseInt(tStop.getAttribute('data-ga-trajstop'), 10) || 0;
          state.trajStopIdx = tIdx;
          if (markers[tIdx]) focus3DCameraOnMarker(region, markers[tIdx]);
          if (onReRender) onReRender();
          return;
        }
        var sMk = e.target.closest ? e.target.closest('[data-ga-scenemk]') : null;
        if (sMk) {
          var sIdx = parseInt(sMk.getAttribute('data-ga-scenemk'), 10) || 0;
          state.sceneMarkerIdx = sIdx;
          if (markers[sIdx]) focus3DCameraOnMarker(region, markers[sIdx]);
          if (onReRender) onReRender();
          return;
        }
        var g = e.target.closest ? e.target.closest('[data-ga-ref]') : null;
        if (g && onJumpScripture) onJumpScripture(g.getAttribute('data-ga-ref'));
      });
    }

    function applyCamPreset(preset) {
      state.panX = 0; state.panY = 0;
      if (preset === 'classic') { state.yaw = -0.56; state.pitch = 0.60; state.zoom = 0.93; }
      else if (preset === 'low') { state.yaw = -0.35; state.pitch = 0.25; state.zoom = 1.60; }
      else if (preset === 'east') { state.yaw = 1.48; state.pitch = 0.44; state.zoom = 1.25; }
      else if (preset === 'top') { state.yaw = 0.0; state.pitch = 1.46; state.zoom = 1.18; }
      redraw();
    }

    var shaderSel = stageEl.querySelector('#gaShaderSelect');
    if (shaderSel) {
      shaderSel.addEventListener('change', function () {
        state.shader = shaderSel.value || 'topo_tex';
        redraw();
      });
    }
    var exagSel = stageEl.querySelector('#gaExagSelect');
    if (exagSel) {
      exagSel.addEventListener('change', function () {
        state.exag = Number(exagSel.value);
        redraw();
      });
    }
    var camSel = stageEl.querySelector('#gaCamSelect');
    if (camSel) {
      camSel.addEventListener('change', function () {
        applyCamPreset(camSel.value);
      });
    }

    stageEl.querySelectorAll('[data-ga-cam]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        applyCamPreset(btn.getAttribute('data-ga-cam'));
      });
    });

    stageEl.querySelectorAll('[data-ga-zoom]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var f = parseFloat(btn.getAttribute('data-ga-zoom')) || 1;
        state.zoom = Math.max(0.55, Math.min(4.8, state.zoom * f));
        redraw();
      });
    });

    stageEl.querySelectorAll('[data-ga-togglepins]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.showPins3D = !state.showPins3D;
        btn.classList.toggle('active', state.showPins3D);
        redraw();
      });
    });

    stageEl.querySelectorAll('[data-ga-fullscreen]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (document.fullscreenElement === stageEl) {
          document.exitFullscreen().catch(function () {});
        } else if (stageEl.requestFullscreen) {
          stageEl.requestFullscreen().then(function () { setTimeout(redraw, 100); }).catch(function () {
            stageEl.classList.toggle('ga-3d-theater');
            setTimeout(redraw, 60);
          });
        } else {
          stageEl.classList.toggle('ga-3d-theater');
          setTimeout(redraw, 60);
        }
      });
    });

    stageEl.querySelectorAll('[data-ga-snap]').forEach(function (btn) {
      btn.addEventListener('click', function () { export3DSnapshotPng(stageEl); });
    });
  }

  /* ---------- 綁定時代政經面板互動事件（供 #ref/era_economy 與 #ref/geography/era_economy 共用） ---------- */
  function bindEraEconomyEvents(container, onReRender, onJumpScripture, onOpenGeoScene, onOpenGeoTraj) {
    container.querySelectorAll('[data-ga-econview]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.eraEconView = btn.getAttribute('data-ga-econview') || 'detail';
        onReRender();
      });
    });
    container.querySelectorAll('[data-ga-eraecon]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.eraEconId = btn.getAttribute('data-ga-eraecon');
        state.eraEconView = 'detail';
        onReRender();
        var sh = container.querySelector('#gaEraEconShowcase');
        if (sh) sh.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    });
    container.querySelectorAll('[data-ga-pickera]').forEach(function (row) {
      row.addEventListener('click', function () {
        state.eraEconId = row.getAttribute('data-ga-pickera');
        state.eraEconView = 'detail';
        onReRender();
      });
    });
    container.querySelectorAll('[data-ga-jumptoscene]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var sid = btn.getAttribute('data-ga-jumptoscene');
        if (onOpenGeoScene) {
          onOpenGeoScene(sid);
        } else {
          selectScene(sid);
          onReRender();
        }
      });
    });
    container.querySelectorAll('[data-ga-jumptotraj]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var tid = btn.getAttribute('data-ga-jumptotraj');
        if (onOpenGeoTraj) {
          onOpenGeoTraj(tid);
        } else {
          selectTrajectory(tid);
          onReRender();
        }
      });
    });
    var eInput = container.querySelector('#gaEraEconSearch');
    if (eInput) {
      var eComp = false;
      eInput.addEventListener('compositionstart', function () { eComp = true; });
      eInput.addEventListener('compositionend', function () {
        eComp = false;
        state.eraEconSearch = eInput.value;
        onReRender();
        var ag = container.querySelector('#gaEraEconSearch');
        if (ag) { ag.focus(); ag.setSelectionRange(ag.value.length, ag.value.length); }
      });
      eInput.addEventListener('input', function () {
        if (eComp) return;
        state.eraEconSearch = eInput.value;
        onReRender();
        var ag = container.querySelector('#gaEraEconSearch');
        if (ag) { ag.focus(); ag.setSelectionRange(ag.value.length, ag.value.length); }
      });
    }
    var eClr = container.querySelector('[data-ga-cleareconsearch]');
    if (eClr) {
      eClr.addEventListener('click', function () {
        state.eraEconSearch = '';
        onReRender();
      });
    }
  }

  /* ---------- 獨立入口：渲染 聖經補充資料 #ref/era_economy 面板 ---------- */
  function renderEraEconomyPanel(container, onReRender, onJumpScripture, onOpenGeoScene, onOpenGeoTraj) {
    var atlas = getAtlas();
    if (!atlas) {
      container.innerHTML = '<p class="placeholder">各時代政經與主要產業資料庫載入中...</p>';
      return;
    }
    container.innerHTML = '<header class="atlas-lens"><h2>土地與生計</h2><p>從一項產物追到市場。誰供應原料？誰控制道路、港口與稅收？</p></header>' + renderEraEconomyHtml(atlas);
    bindEraEconomyEvents(container, onReRender, onJumpScripture, onOpenGeoScene, onOpenGeoTraj);
  }

  /* ---------- 總入口：渲染 #ref/geography 面板並綁定互動 ---------- */
  function renderPanel(container, legacyRoutesAndPlacesHtmlFn, onReRender, onJumpScripture) {
    var atlas = getAtlas();
    var dem = getDem();
    if (!atlas) {
      container.innerHTML = legacyRoutesAndPlacesHtmlFn ? legacyRoutesAndPlacesHtmlFn() : '<p class="placeholder">地理圖集資料載入中...</p>';
      return;
    }

    prepareSceneRoutes(atlas);
    var navHtml = '<div class="ga-top-subtabs" role="tablist" aria-label="聖經地理子分頁">' +
      '<button type="button" class="ga-subtab-btn' + (state.subTab === 'trajectories' ? ' active' : '') + '" data-ga-subtab="trajectories">六大足跡</button>' +
      '<button type="button" class="ga-subtab-btn' + (state.subTab === 'scenes' ? ' active' : '') + '" data-ga-subtab="scenes">36 個場景</button>' +
      '<button type="button" class="ga-subtab-btn' + (state.subTab === 'era_economy' ? ' active' : '') + '" data-ga-subtab="era_economy">時代與產業</button>' +
      '<button type="button" class="ga-subtab-btn' + (state.subTab === 'framework' ? ' active' : '') + '" data-ga-subtab="framework">氣候與農曆</button>' +
      '<button type="button" class="ga-subtab-btn' + (state.subTab === 'dem_lab' ? ' active' : '') + '" data-ga-subtab="dem_lab">3D 地形</button>' +
      '<button type="button" class="ga-subtab-btn' + (state.subTab === 'routes_places' ? ' active' : '') + '" data-ga-subtab="routes_places">路線與地名</button>' +
    '</div>';

    var bodyHtml = '';
    if (state.subTab === 'trajectories') bodyHtml = renderTrajectoriesTabHtml(atlas, dem);
    else if (state.subTab === 'scenes') bodyHtml = renderScenesTabHtml(atlas, dem);
    else if (state.subTab === 'era_economy') bodyHtml = renderEraEconomyHtml(atlas);
    else if (state.subTab === 'framework') bodyHtml = renderFrameworkTabHtml(atlas, dem);
    else if (state.subTab === 'dem_lab') bodyHtml = renderDemLabTabHtml(dem, atlas);
    else bodyHtml = legacyRoutesAndPlacesHtmlFn ? legacyRoutesAndPlacesHtmlFn() : '';

    var lens = {
      trajectories: ['人物行程','選一站，沿亮線回看來路。經文可確認部分停靠點，站間走法依地形與古道推估。'],
      scenes: ['經文與地景','從經文找出方向詞，再切換立體視角，觀察山脊、谷地如何限制視線和通行。'],
      era_economy: ['土地與生計','從一項產物追到市場。誰供應原料？誰控制道路、港口與稅收？'],
      framework: ['雨季與收成','把雨量曲線對照農曆。秋雨讓土地適合耕播，春雨則影響穀粒成熟前的水分。'],
      dem_lab: ['立體地形','預設依圖幅放大山勢，左上角顯示垂直倍率。選「強化山勢」辨認稜線與河谷，切回「原比例 1×」比較實際坡度。海面已拉平，海拔數值不隨倍率改變。'],
      routes_places: ['道路與城鎮','找一座位於谷口的城，看看它連通哪些聚落，又能守住哪一段道路。']
    }[state.subTab];
    var buildings = '<a class="ga-architecture-link" href="architecture.html">聖經建築圖集　·　七組 3D 模型與三視圖 ↗</a>';
    const focused = document.activeElement;
    const focusAttr = container.contains(focused) && ['data-ga-trajstep','data-ga-layer','data-ga-trajlayer','data-ga-trajleg'].find(a => focused.hasAttribute(a));
    container.innerHTML = navHtml + buildings + (lens ? '<header class="atlas-lens"><h2>' + lens[0] + '</h2><p>' + lens[1] + '</p></header>' : '') + bodyHtml;

    if (focusAttr) {
      const replacement = container.querySelector('[' + focusAttr + '="' + focused.getAttribute(focusAttr) + '"]:enabled')
        || container.querySelector('[' + focusAttr + ']:enabled');
      if (replacement) replacement.focus({preventScroll:true});
    }
    const frame = container.querySelector('.ga-map-canvas-wrap, .ga-archival-wrap');
    if (frame && window.BibliaMapView) {
      const key = frame.classList.contains('ga-traj-map-wrap')
        ? state.trajId + '/' + state.trajLegIdx + '/' + state.trajZoomFocus
        : state.sceneId + '/' + frame.classList.contains('ga-archival-wrap');
      if (container.mapKey !== key) {
        container.mapKey = key;
        container.mapView = { k:1, x:0, y:0 };
      }
      const layers = frame.querySelectorAll(':scope > :is(.ga-base-img,.ga-overlay-svg,.ga-traj-svg,a)');
      const vector = frame.querySelector('.ga-traj-svg,.ga-overlay-svg');
      if (vector) {
        const bounds = vector.viewBox.baseVal;
        const ratio = bounds.width / bounds.height;
        frame.style.maxWidth = 'max(300px, ' + (76 * ratio) + 'vh)';
        frame.style.marginInline = 'auto';
        const base = frame.querySelector('.ga-base-img');
        if (base) base.style.aspectRatio = 'auto ' + ratio;
      }
      frame.reveal = window.BibliaMapView(frame, layers, container.mapView);
      if (frame.querySelector('.ga-traj-svg')) frame.reveal(frame.querySelector('.ga-traj-pin.active'));
    }
    container.querySelectorAll('.ga-layer-switcher').forEach(group => {
      group.setAttribute('role','group');
      group.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.classList.contains('active')));
    });
    container.onkeydown = function(e) {
      if (!['Enter',' '].includes(e.key) || !e.target.matches('.ga-pin-group,.ga-mk-item')) return;
      e.preventDefault();
      e.stopPropagation();
      e.target.dispatchEvent(new MouseEvent('click', { bubbles:true }));
    };

    // 為 2D 底圖加上友善斷網重試保護，絕不出現無盡空白
    container.querySelectorAll('.ga-base-img, .ga-archival-img').forEach(function (img) {
      img.addEventListener('error', function () {
        if (!img.dataset.retried) {
          img.dataset.retried = '1';
          img.src = img.src.split('?')[0] + '?retry=' + Date.now();
        }
      });
    });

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
        state.sceneMarkerIdx = 0;
        state.panX = 0; state.panY = 0;
        onReRender();
        var show = container.querySelector('#gaSceneShowcase');
        if (show) show.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
    });
    container.querySelectorAll('.ga-scene-mk-item').forEach(function (itemEl) {
      itemEl.addEventListener('click', function (e) {
        if (e.target && e.target.closest && e.target.closest('.ref-scripture-jump')) return;
        var idx = parseInt(itemEl.getAttribute('data-ga-scenemk'), 10) || 0;
        state.sceneMarkerIdx = idx;
        var scObj = findScene(state.sceneId);
        var regObj = scObj && dem && dem.regions && dem.regions[scObj.regionId];
        var mkObj = scObj && scObj.markers && scObj.markers[idx];

        // 零閃爍即時更新右側選中態
        container.querySelectorAll('.ga-scene-mk-item').forEach(function (el2) {
          var isOn = parseInt(el2.getAttribute('data-ga-scenemk'), 10) === idx;
          el2.classList.toggle('active', isOn);
          var bd = el2.querySelector('.ga-mk-badge');
          if (bd) bd.classList.toggle('active', isOn);
          var st = el2.querySelector('.ga-mk-pin-status');
          if (st) st.textContent = isOn ? '📍 地圖／3D 標示中' : '📌 點選標示位置';
        });

        // 3D 模式：直接平移聚焦鏡頭＋繪製發光雷達標記（零重載零閃爍！）
        var stg = container.querySelector('#ga3DStageBox');
        if (state.layerMode === '3d' && stg && regObj && scObj) {
          if (mkObj) focus3DCameraOnMarker(regObj, mkObj);
          render3DSceneToCanvas(stg, regObj, scObj, scObj.markers || [], { activeStopIdx: idx });
          return;
        }
        // 2D 等高／衛星模式：即時替換疊層 SVG 高亮該地標
        var wrap2d = container.querySelector('.ga-map-canvas-wrap');
        if (wrap2d && regObj && scObj) {
          var oldSvg = wrap2d.querySelector('.ga-overlay-svg');
          if (oldSvg) {
            oldSvg.outerHTML = buildGeoOverlaySvg(scObj, regObj);
            if (wrap2d.reveal) wrap2d.reveal(wrap2d.querySelector('.ga-pin-group.active'));
            wrap2d.querySelectorAll('[data-ga-scenemk]').forEach(function (g) {
              g.addEventListener('click', function () {
                var gi = parseInt(g.getAttribute('data-ga-scenemk'), 10) || 0;
                var targetCard = container.querySelector('.ga-scene-mk-item[data-ga-scenemk="' + gi + '"]');
                if (targetCard) targetCard.click();
              });
            });
            return;
          }
        }
        onReRender();
      });
    });
    container.querySelectorAll('[data-ga-layer]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.layerMode = btn.getAttribute('data-ga-layer');
        onReRender();
      });
    });
    container.querySelectorAll('[data-ga-togglehud]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.showClimateHud = !state.showClimateHud;
        onReRender();
      });
    });
    container.querySelectorAll('[data-ga-climo]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.climographId = btn.getAttribute('data-ga-climo') || 'jerusalem';
        onReRender();
      });
    });
    container.querySelectorAll('[data-ga-openeraecon]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var eid = btn.getAttribute('data-ga-openeraecon');
        selectEraEconomy(eid, 'detail');
        state.subTab = 'era_economy';
        onReRender();
      });
    });
    container.querySelectorAll('[data-ga-traj]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.trajId = btn.getAttribute('data-ga-traj');
        state.trajLegIdx = 0;
        state.trajStopIdx = 0;
        state.panX = 0; state.panY = 0;
        onReRender();
      });
    });
    container.querySelectorAll('[data-ga-trajleg]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.trajLegIdx = parseInt(btn.getAttribute('data-ga-trajleg'), 10) || 0;
        state.trajStopIdx = 0;
        state.panX = 0; state.panY = 0;
        onReRender();
      });
    });
    container.querySelectorAll('[data-ga-trajlayer]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.trajLayerMode = btn.getAttribute('data-ga-trajlayer') || 'topo';
        if (state.trajLayerMode === '3d') {
          state.panX = 0; state.panY = 0;
          var trObj = findTrajectory(state.trajId);
          var lgObj = trObj && trObj.legs && trObj.legs[state.trajLegIdx];
          state.zoom = (lgObj && lgObj.regionId === 'jerusalem_core') ? 1.85 : 1.15;
        }
        onReRender();
      });
    });
    container.querySelectorAll('[data-ga-trajfocus]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.trajZoomFocus = !state.trajZoomFocus;
        onReRender();
      });
    });
    container.querySelectorAll('[data-ga-trajstep]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var delta = parseInt(btn.getAttribute('data-ga-trajstep'), 10) || 0;
        var trObj = findTrajectory(state.trajId);
        var lgObj = trObj && trObj.legs && trObj.legs[state.trajLegIdx];
        var maxI = (lgObj && lgObj.stops ? lgObj.stops.length : 1) - 1;
        state.trajStopIdx = Math.max(0, Math.min(maxI, (state.trajStopIdx || 0) + delta));
        if (state.trajLayerMode === '3d' && lgObj && dem && dem.regions && dem.regions[lgObj.regionId]) {
          focus3DCameraOnMarker(dem.regions[lgObj.regionId], lgObj.stops[state.trajStopIdx]);
        }
        onReRender();
      });
    });
    container.querySelectorAll('[data-ga-trajstop]').forEach(function (elStop) {
      elStop.addEventListener('click', function (e) {
        if (e.target && e.target.closest && e.target.closest('.ref-scripture-jump')) return;
        var idx = parseInt(elStop.getAttribute('data-ga-trajstop'), 10) || 0;
        state.trajStopIdx = idx;
        var trObj = findTrajectory(state.trajId);
        var lgObj = trObj && trObj.legs && trObj.legs[state.trajLegIdx];
        if (state.trajLayerMode === '3d' && lgObj && dem && dem.regions && dem.regions[lgObj.regionId]) {
          focus3DCameraOnMarker(dem.regions[lgObj.regionId], lgObj.stops[idx]);
        }
        onReRender();
      });
    });
    container.querySelectorAll('[data-ga-exag]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.exag = parseFloat(btn.getAttribute('data-ga-exag')) || 3.0;
        container.querySelectorAll('[data-ga-exag]').forEach(function (b) {
          b.classList.toggle('active', parseFloat(b.getAttribute('data-ga-exag')) === state.exag);
        });
        var stg = container.querySelector('#ga3DStageBox');
        if (stg && stg._lastRenderState) {
          var s = stg._lastRenderState;
          render3DSceneToCanvas(stg, s.region, s.scene, s.markers, s.opts);
        }
      });
    });
    container.querySelectorAll('[data-ga-shader]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.shader = btn.getAttribute('data-ga-shader') || 'topo_tex';
        container.querySelectorAll('[data-ga-shader]').forEach(function (b) {
          b.classList.toggle('active', b.getAttribute('data-ga-shader') === state.shader);
        });
        var stg = container.querySelector('#ga3DStageBox');
        if (stg && stg._lastRenderState) {
          var s = stg._lastRenderState;
          render3DSceneToCanvas(stg, s.region, s.scene, s.markers, s.opts);
        }
      });
    });
    container.querySelectorAll('[data-ga-reg3d]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.activeRegion3D = btn.getAttribute('data-ga-reg3d');
        state.panX = 0; state.panY = 0;
        onReRender();
      });
    });
    container.querySelectorAll('[data-ga-export-obj]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var rid = btn.getAttribute('data-ga-export-obj');
        if (dem && dem.regions && dem.regions[rid]) exportRegionObj(dem.regions[rid]);
      });
    });
    container.querySelectorAll('.ga-map-canvas-wrap [data-ga-scenemk]').forEach(function (g) {
      g.addEventListener('click', function () {
        var idx = parseInt(g.getAttribute('data-ga-scenemk'), 10) || 0;
        var targetCard = container.querySelector('.ga-scene-mk-item[data-ga-scenemk="' + idx + '"]');
        if (targetCard) {
          targetCard.click();
          targetCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      });
    });
    container.querySelectorAll('.ga-map-canvas-wrap [data-ga-ref]:not([data-ga-scenemk])').forEach(function (g) {
      g.addEventListener('click', function () {
        var r = g.getAttribute('data-ga-ref');
        if (r && onJumpScripture) onJumpScripture(r);
      });
    });

    var sInput = container.querySelector('#gaSceneSearch');
    if (sInput) {
      var sComp = false;
      sInput.addEventListener('compositionstart', function () { sComp = true; });
      sInput.addEventListener('compositionend', function () {
        sComp = false;
        state.searchQuery = sInput.value;
        onReRender();
        var again = container.querySelector('#gaSceneSearch');
        if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
      });
      sInput.addEventListener('input', function () {
        if (sComp) return;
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

    if (state.subTab === 'era_economy') {
      bindEraEconomyEvents(container, onReRender, onJumpScripture);
    }

    bind3DStageEvents(container, onJumpScripture, onReRender);

    var actStopItem = container.querySelector('.ga-traj-stop-item.active');
    var stopListWrap = container.querySelector('.ga-traj-mk-list');
    if (actStopItem && stopListWrap && stopListWrap.scrollHeight > stopListWrap.clientHeight) {
      var topOff = actStopItem.offsetTop - stopListWrap.offsetTop - stopListWrap.clientHeight * 0.35;
      stopListWrap.scrollTop = Math.max(0, topOff);
    }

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
      state.sceneMarkerIdx = 0;
      state.panX = 0;
      state.panY = 0;
    }
    if (layerMode) state.layerMode = layerMode;
  }

  function selectTrajectory(trajId, legIdx, layerMode) {
    state.subTab = 'trajectories';
    if (trajId) {
      state.trajId = trajId;
      state.trajLegIdx = typeof legIdx === 'number' ? legIdx : 0;
      state.trajStopIdx = 0;
      state.panX = 0;
      state.panY = 0;
    }
    if (layerMode) state.trajLayerMode = layerMode;
  }

  function selectEraEconomy(eraId, viewMode) {
    if (eraId) {
      state.eraEconId = eraId;
      state.eraEconSearch = '';
    }
    if (viewMode) state.eraEconView = viewMode;
  }

  // Overview pins are selective. Draw complete journeys independently so omitted stops
  // and changes of transport never become shortcuts between the visible labels.
  function overviewPaths(id, tone) {
    var atlas = getAtlas();
    if (!atlas) return [];
    prepareSceneRoutes(atlas);
    var paths = [];
    function scenePath(key) { return atlas.scenes.find(function (s) { return s.id === key; }).pathCoords; }
    if (id === 'geo01') {
      paths.push(scenePath('sc03'), [[32.21,35.28],[32.15,35.26],[32.08,35.24],[32.03,35.24],[31.93,35.22],[31.89,35.19],[31.89,35.09],[31.84,34.99],[31.78,34.87],[31.68,34.66],[31.51,34.45],[31.29,34.25],[31.14,33.8],[31.03,33.1],[30.94,32.52],[30.77,32.2],[30.56,31.95],[30.4,31.4]]);
      paths.push(paths[1].slice(4).reverse().concat([[31.78,35.23]], scenePath('sc05').slice(0,-1).reverse()));
      return paths;
    }
    if (id === 'geo05' && tone === 'exile') {
      var arc = scenePath('sc03');
      return [[[31.78,35.23],[31.93,35.22],[32.08,35.24]].concat(arc.slice(2).reverse())];
    }
    var keys = {
      geo02: [['ex_1'],['ex_2'],['ex_3']],
      geo03: [['cq_1'],['cq_2'],['cq_3']],
      geo05: [['ne_1']],
      geo06: [['je_1','je_2'],['je_3'],['je_4'],['je_5','je_6','je_7','je_8']],
      geo07: [['pa_1'],['pa_2'],['pa_3','pa_3b'],['pa_4']],
      geo08: [['el_1'],['el_2'],['el_3','el_4']],
      geo09: [['ne_3'],['ne_1']]
    }[id];
    if (!keys) return [];
    var index = tone === 'return' && id === 'geo09' ? 1 : /^j[1-4]$/.test(tone) ? Number(tone.slice(1)) - 1 : 0;
    var selected = keys[index] || [];
    atlas.trajectories.forEach(function (tr) {
      tr.legs.forEach(function (leg) {
        if (selected.indexOf(leg.id) < 0) return;
        var hops = terrainHops(tr, leg);
        if (tr.id === 'tr_jesus') hops = [decodeHop(routeTo(tr, leg, 0))].concat(hops || []);
        if (hops) paths.push([].concat.apply([], hops));
      });
    });
    return paths;
  }

  window.BibliaGeographyAtlas = {
    overviewPaths: overviewPaths,
    state: state,
    renderPanel: renderPanel,
    renderEraEconomyPanel: renderEraEconomyPanel,
    renderWorkbenchGeoCardsHtml: renderWorkbenchGeoCardsHtml,
    selectScene: selectScene,
    selectTrajectory: selectTrajectory,
    selectEraEconomy: selectEraEconomy
  };
})(window);
