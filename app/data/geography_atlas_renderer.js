/* Biblia — 聖經地理與 ≥1080p / 4K WebGL 3D 立體地形圖集引擎 (Geography & High-Res 3D SRTM DEM Atlas)
 * 零外部依賴、純原生 WebGL2/WebGL1 硬體加速（含高解析 2D 備援）、支援和風五大深淺主題與行動觸控：
 *  1. 創世記至啟示錄 36 大必讀地理場景（地形地質、氣候水文、地圖解經、救贖神學）
 *  2. 四圖層自由切換：≥1080p NASA SRTM 雙光源等高地形圖 / ≥1080p NASA 無雲衛星圖 / ≥1080p~4K WebGL 3D 立體地形模型 / Full HD 公有領域古地圖
 *  3. WebGL 高密度 3D 地形模型：支援 512×512 16-bit DEM (逾 52 萬三角面 + 四周立體地層切面底座)、≥1080p 地形與衛星實景貼圖披覆、
 *     動態太陽方位角光影、滾輪/雙指無段縮放平移、全螢幕立體劇場、一鍵匯出 1080p/4K 高解析 3D 立體地形圖 PNG 海報與高密 .OBJ 3D 網格！
 */
(function (window) {
  'use strict';

  var state = {
    subTab: 'scenes',        // 'scenes' | 'framework' | 'routes_places' | 'dem_lab'
    eraFilter: 'all',
    sceneId: 'sc01',
    layerMode: '3d',         // 預設直接展現深度優化之 ≥1080p 3D 立體地形圖 ('3d' | 'topo' | 'sat' | 'archival')
    searchQuery: '',
    // 3D WebGL 互動相機與渲染狀態
    yaw: -0.56,
    pitch: 0.60,             // 弧度 (0.15 低空 ~ 1.48 垂直俯視)
    zoom: 1.12,              // 0.60 ~ 4.50
    panX: 0.0,
    panY: 0.0,
    exag: 3.2,
    sunDeg: 315,             // 太陽方位角 0~360°
    resTarget: 1080,         // 1080 (1920x1080 Full HD) | 1440 (2560x1440 2K) | 2160 (3840x2160 4K)
    shader: 'topo_tex',      // 'topo_tex' | 'sat_tex' | 'hypso_gpu' | 'clay_relief' | 'wire_3d'
    showPins3D: true,
    activeRegion3D: 'judea_deadsea'
  };

  // WebGL 執行期單例快取（避免切換角度時重複編譯與重複解碼 512x512 16-bit DEM）
  var glCtxCache = null;
  var demDecodedCache = {};   // regionId -> { cols, rows, elevs: Float32Array, water: Uint8Array, is16Bit: bool }
  var imageAssetCache = {};   // path -> HTMLImageElement (loaded)

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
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

  /* ==========================================================================
   * 4×4 矩陣運算工具（供 WebGL 3D GPU 渲染與向量地標精準三維投影共用）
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
    var zlen = Math.hypot(zx, zy, zz) || 1;
    zx /= zlen; zy /= zlen; zz /= zlen;
    var xx = up[1] * zz - up[2] * zy;
    var xy = up[2] * zx - up[0] * zz;
    var xz = up[0] * zy - up[1] * zx;
    var xlen = Math.hypot(xx, xy, xz) || 1;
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
    var ndcX = cx / cw, ndcY = cy / cw, ndcZ = cz / cw;
    return {
      x: (ndcX * 0.5 + 0.5) * viewW,
      y: (0.5 - ndcY * 0.5) * viewH,
      z: ndcZ,
      w: cw
    };
  }

  /* ==========================================================================
   * 高解析 DEM 資料雙軌載入器：
   *  Track A (0ms 即時啟動 & file:// 100% 相容)：由內嵌 elevGrid 以 Catmull-Rom 雙三次平滑插值升頻至 256×256 (逾 13 萬三角面)
   *  Track B (背景無縫熱升級)：載入 512×512 無損 16-bit RGB DEM PNG (522,240 三角面，0.1m 垂直精度零階梯！)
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

  function buildBicubicDemFromGrid(region, targetCols, targetRows) {
    var g = region.elevGrid;
    var sRows = g.length, sCols = g[0].length;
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
        var colVals = [0, 0, 0, 0];
        for (var m = -1; m <= 2; m++) {
          colVals[m + 1] = catmullRom(at(iy + m, ix - 1), at(iy + m, ix), at(iy + m, ix + 1), at(iy + m, ix + 2), tx);
        }
        var ev = catmullRom(colVals[0], colVals[1], colVals[2], colVals[3], ty);
        var idx = y * targetCols + x;
        elevs[idx] = ev;

        var lon = minLon + (x / (targetCols - 1)) * (maxLon - minLon);
        var inRift = (lat >= 29.58 && lat <= 33.10 && lon >= 35.12 && lon <= 35.88 && ev < 0);
        if (ev <= 0 && !inRift) water[idx] = 255;
        else if (inRift && ((lat >= 31.03 && lat <= 31.78 && lon >= 35.35 && lon <= 35.62 && ev <= -404) ||
                            (lat >= 32.70 && lat <= 32.91 && lon >= 35.48 && lon <= 35.66 && ev <= -207 && ev >= -224))) {
          water[idx] = 255;
        }
      }
    }
    return { cols: targetCols, rows: targetRows, elevs: elevs, water: water, is16Bit: false };
  }

  function loadImageCached(src, cb) {
    if (!src) return;
    if (imageAssetCache[src] && imageAssetCache[src].complete && imageAssetCache[src].naturalWidth > 0) {
      cb(imageAssetCache[src]);
      return;
    }
    var img = new Image();
    img.decoding = 'async';
    img.onload = function () {
      imageAssetCache[src] = img;
      cb(img);
    };
    img.onerror = function () {};
    img.src = src;
  }

  function ensureDemData(region, allowUint32, onUpdated) {
    var rid = region.id;
    var cached = demDecodedCache[rid];
    if (!cached) {
      var initSize = allowUint32 ? 256 : 240;
      cached = buildBicubicDemFromGrid(region, initSize, initSize);
      demDecodedCache[rid] = cached;
    }
    if (!cached.is16Bit && !cached.loading16 && region.dem16Path && typeof document !== 'undefined') {
      cached.loading16 = true;
      loadImageCached(region.dem16Path, function (img) {
        try {
          var targetS = allowUint32 ? img.naturalWidth : Math.min(250, img.naturalWidth);
          var off = document.createElement('canvas');
          off.width = targetS;
          off.height = targetS;
          var octx = off.getContext('2d', { willReadFrequently: true });
          octx.drawImage(img, 0, 0, targetS, targetS);
          var px = octx.getImageData(0, 0, targetS, targetS).data;
          var n = targetS * targetS;
          var elevs = new Float32Array(n);
          var water = new Uint8Array(n);
          var dMin = (region.dem16MinM != null) ? region.dem16MinM : region.minElevM;
          var dMax = (region.dem16MaxM != null) ? region.dem16MaxM : region.maxElevM;
          var dSpan = Math.max(1.0, dMax - dMin);
          for (var i = 0; i < n; i++) {
            var p = i * 4;
            var q16 = (px[p] << 8) | px[p + 1];
            elevs[i] = dMin + (q16 / 65535.0) * dSpan;
            water[i] = px[p + 2];
          }
          demDecodedCache[rid] = { cols: targetS, rows: targetS, elevs: elevs, water: water, is16Bit: true };
          if (onUpdated) onUpdated();
        } catch (secErr) {
          // 本地 file:// 協議下 Canvas getImageData 受瀏覽器安全沙箱限制，自動保留 256×256 雙三次平滑 GPU 網格
          cached.loading16 = false;
        }
      });
    }
    return demDecodedCache[rid];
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

  /* ==========================================================================
   * 原生 WebGL 1080p / 2K / 4K 硬體加速三維地形引擎（含立體地質底座切面 Skirt）
   * ========================================================================== */
  var VS_SRC = [
    'attribute vec3 aPos;',
    'attribute vec3 aNorm;',
    'attribute vec2 aUv;',
    'attribute vec2 aMeta;', // x = elevMeters, y = isSkirt (>0.5) or waterMask (0..1)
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

  var FS_HEADER_STD = '#ifdef GL_OES_standard_derivatives\n#extension GL_OES_standard_derivatives : enable\n#endif\nprecision highp float;\n';

  var FS_BODY = [
    'varying vec3 vPos;',
    'varying vec3 vNorm;',
    'varying vec2 vUv;',
    'varying vec2 vMeta;',
    'uniform sampler2D uTex;',
    'uniform float uHasTex;',
    'uniform int uMode;',          // 0=tex(topo/sat), 1=hypso_gpu, 2=clay_relief, 3=wire_3d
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
    '  // 立體地質切面底座 (Pedestal Skirt >= 1.5)',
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
    '    baseCol = (waterMask > 0.45) ? vec3(0.56, 0.68, 0.78) : vec3(0.88, 0.84, 0.77);',
    '  } else {',
    '    baseCol = hypsoPalette(elev, waterMask);',
    '  }',
    '',
    '  // 雙半球太陽漫射 + 天空補光 + 陡坡環境光遮蔽',
    '  float ndotl = max(dot(N, L), 0.0);',
    '  vec3 fillDir = normalize(vec3(-L.x, 0.65, -L.z));',
    '  float fill = max(dot(N, fillDir), 0.0);',
    '  float ao = 0.78 + 0.22 * clamp(N.y, 0.0, 1.0);',
    '  float lightFactor = (uMode == 0 && uHasTex > 0.5)',
    '    ? (0.64 + 0.44 * ndotl + 0.10 * fill) * ao',
    '    : (0.34 + 0.74 * ndotl + 0.18 * fill) * ao;',
    '  vec3 col = baseCol * lightFactor;',
    '',
    '  // 水面高光反射 (Sea of Galilee / Dead Sea / Mediterranean Fresnel Specular)',
    '  if (waterMask > 0.45) {',
    '    vec3 H = normalize(L + V);',
    '    float spec = pow(max(dot(N, H), 0.0), 48.0);',
    '    col += vec3(0.95, 0.92, 0.82) * spec * 0.42;',
    '  }',
    '',
    '  // GPU 抗鋸齒三維等高線與 0m 海平面裂谷基準線',
    '#ifdef GL_OES_standard_derivatives',
    '  if ((uMode == 1 || uMode == 2) && waterMask < 0.45) {',
    '    float sc = elev / max(10.0, uContourStep);',
    '    float fw = max(fwidth(sc), 0.0001);',
    '    float distC = abs(fract(sc + 0.5) - 0.5) / fw;',
    '    float lineA = 1.0 - smoothstep(0.4, 1.35, distC);',
    '    float scMajor = elev / max(40.0, uContourStep * 4.0);',
    '    float distM = abs(fract(scMajor + 0.5) - 0.5) / max(fwidth(scMajor), 0.0001);',
    '    float majorA = 1.0 - smoothstep(0.45, 1.5, distM);',
    '    col = mix(col, vec3(0.20, 0.14, 0.10), lineA * 0.22 + majorA * 0.30);',
    '    if (uIsRift > 0.5) {',
    '      float zDist = abs(elev) / max(fwidth(elev), 0.01);',
    '      float zeroA = 1.0 - smoothstep(0.6, 2.0, zDist);',
    '      col = mix(col, vec3(0.04, 0.56, 0.78), zeroA * 0.75);',
    '    }',
    '  }',
    '  if (uMode == 3) {',
    '    vec2 gridUv = vUv * 110.0;',
    '    vec2 gDist = abs(fract(gridUv - 0.5) - 0.5) / max(fwidth(gridUv), vec2(0.001));',
    '    float wLine = 1.0 - min(smoothstep(0.3, 1.25, min(gDist.x, gDist.y)), 1.0);',
    '    col = mix(col * 0.48, vec3(0.98, 0.76, 0.24), wLine * 0.88);',
    '  }',
    '#endif',
    '',
    '  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);',
    '}'
  ].join('\n');

  function compileShader(gl, type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      var info = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error('WebGL shader error: ' + info);
    }
    return sh;
  }

  function initWebGLForCanvas(canvas) {
    if (glCtxCache && glCtxCache.canvas === canvas && glCtxCache.gl && !glCtxCache.gl.isContextLost()) {
      return glCtxCache;
    }
    var opts = { antialias: true, alpha: false, depth: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' };
    var isWebGL2 = false;
    var gl = canvas.getContext('webgl2', opts);
    if (gl) {
      isWebGL2 = true;
    } else {
      gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
    }
    if (!gl) return null;

    var extUint = isWebGL2 ? true : !!gl.getExtension('OES_element_index_uint');
    if (!isWebGL2) gl.getExtension('OES_standard_derivatives');
    var extAniso = gl.getExtension('EXT_texture_filter_anisotropic') ||
                   gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic') ||
                   gl.getExtension('MOZ_EXT_texture_filter_anisotropic');

    var fsPrefix = isWebGL2
      ? 'precision highp float;\n'
      : FS_HEADER_STD;
    // WebGL1 with OES_standard_derivatives or WebGL2 (which has fwidth built-in if we define macro)
    var fsFull = isWebGL2
      ? '#define GL_OES_standard_derivatives 1\n' + fsPrefix + FS_BODY
      : fsPrefix + FS_BODY;

    var vs = compileShader(gl, gl.VERTEX_SHADER, VS_SRC);
    var fs = compileShader(gl, gl.FRAGMENT_SHADER, fsFull);
    var prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      return null;
    }

    glCtxCache = {
      canvas: canvas,
      gl: gl,
      isWebGL2: isWebGL2,
      allowUint32: extUint,
      extAniso: extAniso,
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
      textures: {},       // src -> { tex, ready }
      meshKey: '',
      indexCount: 0,
      indexType: gl.UNSIGNED_SHORT,
      geomMeta: null
    };
    return glCtxCache;
  }

  function getOrUploadTexture(ctxObj, src, onReady) {
    if (!src) return null;
    var gl = ctxObj.gl;
    if (ctxObj.textures[src]) {
      return ctxObj.textures[src].ready ? ctxObj.textures[src].tex : null;
    }
    var entry = { tex: gl.createTexture(), ready: false };
    ctxObj.textures[src] = entry;
    loadImageCached(src, function (img) {
      if (ctxObj.gl.isContextLost()) return;
      try {
        gl.bindTexture(gl.TEXTURE_2D, entry.tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        var isPow2 = ((img.naturalWidth & (img.naturalWidth - 1)) === 0) && ((img.naturalHeight & (img.naturalHeight - 1)) === 0);
        if (ctxObj.isWebGL2 || isPow2) {
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          if (ctxObj.extAniso) {
            var maxAniso = gl.getParameter(ctxObj.extAniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4;
            gl.texParameterf(gl.TEXTURE_2D, ctxObj.extAniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(16, maxAniso));
          }
        } else {
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        }
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        entry.ready = true;
        if (onReady) onReady();
      } catch (e) {
        // file:// 本地跨源貼圖限制時，自動優雅退回 GPU 程序化等高線分層著色
        entry.failed = true;
      }
    });
    return null;
  }

  function computeTerrainTransform(region) {
    var minLat = region.bbox[0], minLon = region.bbox[1], maxLat = region.bbox[2], maxLon = region.bbox[3];
    var midLat = (minLat + maxLat) * 0.5;
    var cosLat = Math.cos(midLat * Math.PI / 180);
    var lonAspect = ((maxLon - minLon) * cosLat) / Math.max(0.005, (maxLat - minLat));
    var spanX = lonAspect >= 1 ? 2.2 : 2.2 * lonAspect;
    var spanZ = lonAspect >= 1 ? 2.2 / lonAspect : 2.2;
    var realWidthM = (maxLon - minLon) * 111320.0 * cosLat;
    var yScale = (spanX / Math.max(2200.0, realWidthM)) * state.exag;
    var refElev = Math.max(-250.0, Math.min(500.0, (region.minElevM + region.maxElevM) * 0.22));
    var baseFloorM = region.minElevM - Math.max(120.0, (region.maxElevM - region.minElevM) * 0.14);
    return {
      minLat: minLat, minLon: minLon, maxLat: maxLat, maxLon: maxLon,
      spanX: spanX, spanZ: spanZ, yScale: yScale, refElev: refElev, baseFloorM: baseFloorM
    };
  }

  function buildWebGLTerrainMesh(ctxObj, region, demObj) {
    var gl = ctxObj.gl;
    var cols = demObj.cols, rows = demObj.rows;
    var key = region.id + '|' + cols + 'x' + rows + '|' + (demObj.is16Bit ? '16' : '8') + '|' + state.exag.toFixed(2);
    if (ctxObj.meshKey === key) return ctxObj.geomMeta;

    var tf = computeTerrainTransform(region);
    var surfVerts = cols * rows;
    var skirtVerts = (cols * 2 + rows * 2) * 2;
    var totalVerts = surfVerts + skirtVerts;
    // 每個頂點 10 floats: pos(x,y,z), norm(nx,ny,nz), uv(u,v), meta(elevM, waterOrSkirtFlag)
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
        var nl = Math.hypot(nx, ny, nz) || 1.0;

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
    var totalIndices = (surfTris + skirtTris) * 3;
    var useUint32 = ctxObj.allowUint32 && totalVerts > 65530;
    var iData = useUint32 ? new Uint32Array(totalIndices) : new Uint16Array(totalIndices);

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

    // 四邊立體地質剖面底座切面 (Geological Diorama Block Pedestal Skirt)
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

    // 南緣 (r = rows-1)、北緣 (r = 0)、西緣 (c = 0)、東緣 (c = cols-1)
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
    ctxObj.indexType = useUint32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
    ctxObj.geomMeta = { cols: cols, rows: rows, triangles: Math.round(ptr / 3), is16Bit: demObj.is16Bit, tf: tf };
    return ctxObj.geomMeta;
  }

  /* ---------- 渲染 ≥1080p / 2K / 4K WebGL 畫面並更新上層向量 3D 地標與路線 ---------- */
  function render3DSceneToCanvas(stageEl, region, scene, markers) {
    if (!stageEl || !region) return;
    var canvas = stageEl.querySelector('#ga3DCanvas');
    if (!canvas) return;
    var pinsOverlay = stageEl.querySelector('#ga3DPinsOverlay');
    var hudStats = stageEl.querySelector('#ga3DHudStats');

    var ctxObj = initWebGLForCanvas(canvas);
    if (!ctxObj) {
      // 極少數無 WebGL 環境之說明備援
      if (hudStats) hudStats.textContent = '瀏覽器未啟用 WebGL 硬體加速';
      return;
    }

    var gl = ctxObj.gl;
    var dpr = window.devicePixelRatio || 1;
    var cssW = Math.max(320, canvas.clientWidth || 960);
    var cssH = Math.max(260, canvas.clientHeight || 580);
    var aspect = cssW / cssH;

    // 強制保證內部渲染緩衝區至少達 1080p (1920×1080 等效像素) 或使用者指定之 2K / 4K 超採樣等級！
    var minTargetH = state.resTarget || 1080;
    var minTargetW = Math.round(minTargetH * Math.max(1.33, aspect));
    var targetW = Math.max(minTargetW, Math.round(cssW * dpr));
    var targetH = Math.round(targetW / aspect);
    if (targetH < minTargetH) {
      targetH = minTargetH;
      targetW = Math.round(targetH * aspect);
    }
    var maxTexSize = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 4096;
    targetW = Math.min(maxTexSize, targetW);
    targetH = Math.min(maxTexSize, targetH);

    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    var demObj = ensureDemData(region, ctxObj.allowUint32, function () {
      render3DSceneToCanvas(stageEl, region, scene, markers);
    });
    var geomMeta = buildWebGLTerrainMesh(ctxObj, region, demObj);
    var tf = geomMeta.tf;

    // 決定貼圖與著色模式
    var texPath = null;
    var uModeVal = 1; // 預設 GPU 動態等高線分層
    if (state.shader === 'topo_tex') { texPath = region.topoMapPath; uModeVal = 0; }
    else if (state.shader === 'sat_tex') { texPath = region.satMapPath; uModeVal = 0; }
    else if (state.shader === 'hypso_gpu') { uModeVal = 1; }
    else if (state.shader === 'clay_relief') { uModeVal = 2; }
    else if (state.shader === 'wire_3d') { uModeVal = 3; }

    var activeTex = texPath ? getOrUploadTexture(ctxObj, texPath, function () {
      render3DSceneToCanvas(stageEl, region, scene, markers);
    }) : null;

    var isDark = document.documentElement.classList.contains('dark') || document.documentElement.classList.contains('oled');
    gl.viewport(0, 0, targetW, targetH);
    if (isDark) gl.clearColor(0.065, 0.088, 0.125, 1.0);
    else gl.clearColor(0.925, 0.945, 0.968, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);

    // 相機與太陽向量
    var dist = 3.15 / Math.max(0.45, state.zoom);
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

    var sunRad = (state.sunDeg || 315) * Math.PI / 180.0;
    var sunAlt = 42.0 * Math.PI / 180.0;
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
    var isRiftReg = (region.id === 'levant_full' || region.id === 'judea_deadsea' || region.id === 'galilee_north') ? 1.0 : 0.0;
    gl.uniform1f(ctxObj.uniforms.uIsRift, isRiftReg);

    if (activeTex) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, activeTex);
      gl.uniform1i(ctxObj.uniforms.uTex, 0);
      gl.uniform1f(ctxObj.uniforms.uHasTex, 1.0);
    } else {
      gl.uniform1f(ctxObj.uniforms.uHasTex, 0.0);
    }

    var stride = 40; // 10 * 4 bytes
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

    gl.drawElements(gl.TRIANGLES, ctxObj.indexCount, ctxObj.indexType, 0);

    // 更新左上角即時解析度與網格指標
    if (hudStats) {
      hudStats.textContent = '🧊 WebGL ' + targetW + '×' + targetH + ' (' + (targetH >= 2000 ? '4K UHD' : (targetH >= 1400 ? '2K QHD' : '1080p FHD+')) + ') · ' +
        geomMeta.cols + '×' + geomMeta.rows + (geomMeta.is16Bit ? ' 16-bit' : ' 平滑') + ' (' + (geomMeta.triangles / 1000).toFixed(0) + 'K 三角面) · 誇張 ' + state.exag + '×';
    }

    // 投射高清晰 SVG 3D 聖經動線與地標旗桿
    if (pinsOverlay) {
      if (!state.showPins3D) {
        pinsOverlay.innerHTML = '';
        return;
      }
      var svgParts = ['<svg class="ga-3d-pins-svg" viewBox="0 0 ' + cssW + ' ' + cssH + '">'];

      // 1. 投射貼合真實 3D 高程的聖經行軍／宣教動線
      if (scene && scene.pathCoords && scene.pathCoords.length > 1) {
        var polyPts = [];
        for (var s = 0; s < scene.pathCoords.length - 1; s++) {
          var pA = scene.pathCoords[s], pB = scene.pathCoords[s + 1];
          var steps = 14;
          for (var st = 0; st <= steps; st++) {
            if (s > 0 && st === 0) continue;
            var t = st / steps;
            var lat = pA[0] + (pB[0] - pA[0]) * t;
            var lon = pA[1] + (pB[1] - pA[1]) * t;
            if (lat < tf.minLat || lat > tf.maxLat || lon < tf.minLon || lon > tf.maxLon) continue;
            var wx = (((lon - tf.minLon) / (tf.maxLon - tf.minLon)) - 0.5) * tf.spanX;
            var wz = (((tf.maxLat - lat) / (tf.maxLat - tf.minLat)) - 0.5) * tf.spanZ;
            var surfE = sampleDemAtLatLon(demObj, region, lat, lon);
            var wy = (surfE - tf.refElev) * tf.yScale + 0.012;
            var pr = projectPointMVP(mvp, wx, wy, wz, cssW, cssH);
            if (pr) polyPts.push(pr.x.toFixed(1) + ',' + pr.y.toFixed(1));
          }
        }
        if (polyPts.length > 1) {
          svgParts.push('<polyline points="' + polyPts.join(' ') + '" class="ga-3d-route-casing"></polyline>');
          svgParts.push('<polyline points="' + polyPts.join(' ') + '" class="ga-3d-route-line"></polyline>');
        }
      }

      // 2. 投射 3D 地標立柱與無鋸齒文字牌
      var projectedPins = [];
      (markers || []).forEach(function (mk, idx) {
        if (mk.lat < tf.minLat || mk.lat > tf.maxLat || mk.lon < tf.minLon || mk.lon > tf.maxLon) return;
        var wx = (((mk.lon - tf.minLon) / (tf.maxLon - tf.minLon)) - 0.5) * tf.spanX;
        var wz = (((tf.maxLat - mk.lat) / (tf.maxLat - tf.minLat)) - 0.5) * tf.spanZ;
        var surfE = sampleDemAtLatLon(demObj, region, mk.lat, mk.lon);
        var wy = (surfE - tf.refElev) * tf.yScale;
        var baseP = projectPointMVP(mvp, wx, wy, wz, cssW, cssH);
        var tipP = projectPointMVP(mvp, wx, wy + 0.11, wz, cssW, cssH);
        if (!baseP || !tipP || baseP.x < -30 || baseP.x > cssW + 30 || baseP.y < -30 || baseP.y > cssH + 30) return;
        projectedPins.push({ mk: mk, idx: idx + 1, baseP: baseP, tipP: tipP });
      });

      // 遠至近排序確保近處標籤在上
      projectedPins.sort(function (a, b) { return b.baseP.w - a.baseP.w; });

      projectedPins.forEach(function (item) {
        var bx = item.baseP.x, by = item.baseP.y;
        var tx = item.tipP.x, ty = Math.min(by - 22, item.tipP.y);
        var shortN = item.mk.n.split(/\s*\(/)[0] + ' ' + fmtElev(item.mk.elevM);
        var tagW = shortN.length * 11.8 + 18;

        svgParts.push('<g class="ga-3d-pin-g" data-ga-ref="' + esc(item.mk.ref) + '" role="button" tabindex="0">');
        svgParts.push('<ellipse cx="' + bx.toFixed(1) + '" cy="' + by.toFixed(1) + '" rx="5" ry="2.6" fill="rgba(0,0,0,0.45)"></ellipse>');
        svgParts.push('<line x1="' + bx.toFixed(1) + '" y1="' + by.toFixed(1) + '" x2="' + tx.toFixed(1) + '" y2="' + ty.toFixed(1) + '" stroke="#f59e0b" stroke-width="2.2"></line>');
        svgParts.push('<circle cx="' + tx.toFixed(1) + '" cy="' + ty.toFixed(1) + '" r="10.5" fill="#b45309" stroke="#fff" stroke-width="2"></circle>');
        svgParts.push('<text x="' + tx.toFixed(1) + '" y="' + (ty + 4).toFixed(1) + '" text-anchor="middle" fill="#fff" font-size="11" font-weight="800">' + item.idx + '</text>');
        svgParts.push('<rect x="' + (tx - tagW / 2).toFixed(1) + '" y="' + (ty - 32).toFixed(1) + '" width="' + tagW.toFixed(1) + '" height="19" rx="5" fill="rgba(15,23,42,0.88)" stroke="rgba(251,191,36,0.8)" stroke-width="1.1"></rect>');
        svgParts.push('<text x="' + tx.toFixed(1) + '" y="' + (ty - 18.5).toFixed(1) + '" text-anchor="middle" fill="#fef3c7" font-size="11.5" font-weight="700">' + esc(shortN) + '</text>');
        svgParts.push('</g>');
      });

      svgParts.push('</svg>');
      pinsOverlay.innerHTML = svgParts.join('');
    }

    // 儲存最新投影狀態供 1080p/4K 海報快照匯出使用
    stageEl._lastRenderState = { region: region, scene: scene, markers: markers, mvp: mvp, tf: tf, demObj: demObj };
  }

  /* ---------- 一鍵匯出 ≥1080p (1920×1080) 或 4K (3840×2160) 超高畫質 3D 立體地形海報 PNG ---------- */
  function exportHighRes3DPosterPng(stageEl, targetHeightPx) {
    if (!stageEl || !stageEl._lastRenderState) return;
    var prevRes = state.resTarget;
    state.resTarget = targetHeightPx || 1080;
    var st = stageEl._lastRenderState;
    render3DSceneToCanvas(stageEl, st.region, st.scene, st.markers);

    var glCanvas = stageEl.querySelector('#ga3DCanvas');
    if (!glCanvas) { state.resTarget = prevRes; return; }

    var outW = Math.max(1920, glCanvas.width);
    var outH = Math.max(targetHeightPx || 1080, glCanvas.height);
    var outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    var c2d = outCanvas.getContext('2d');
    c2d.drawImage(glCanvas, 0, 0, outW, outH);

    // 疊加高解析向量地標與標題銘牌於匯出之 1080p/4K PNG 上
    var scaleF = outH / 1080.0;
    var mvp = st.mvp, tf = st.tf, demObj = st.demObj, region = st.region;
    if (state.showPins3D && st.markers) {
      st.markers.forEach(function (mk, idx) {
        if (mk.lat < tf.minLat || mk.lat > tf.maxLat || mk.lon < tf.minLon || mk.lon > tf.maxLon) return;
        var wx = (((mk.lon - tf.minLon) / (tf.maxLon - tf.minLon)) - 0.5) * tf.spanX;
        var wz = (((tf.maxLat - mk.lat) / (tf.maxLat - tf.minLat)) - 0.5) * tf.spanZ;
        var surfE = sampleDemAtLatLon(demObj, region, mk.lat, mk.lon);
        var wy = (surfE - tf.refElev) * tf.yScale;
        var baseP = projectPointMVP(mvp, wx, wy, wz, outW, outH);
        var tipP = projectPointMVP(mvp, wx, wy + 0.11, wz, outW, outH);
        if (!baseP || !tipP) return;
        var ty = Math.min(baseP.y - 36 * scaleF, tipP.y);

        c2d.strokeStyle = '#f59e0b';
        c2d.lineWidth = 3.2 * scaleF;
        c2d.beginPath(); c2d.moveTo(baseP.x, baseP.y); c2d.lineTo(tipP.x, ty); c2d.stroke();

        c2d.fillStyle = '#b45309';
        c2d.strokeStyle = '#ffffff';
        c2d.lineWidth = 2.6 * scaleF;
        c2d.beginPath(); c2d.arc(tipP.x, ty, 15 * scaleF, 0, Math.PI * 2); c2d.fill(); c2d.stroke();

        c2d.fillStyle = '#ffffff';
        c2d.font = 'bold ' + Math.round(15 * scaleF) + 'px sans-serif';
        c2d.textAlign = 'center';
        c2d.fillText(String(idx + 1), tipP.x, ty + 5.5 * scaleF);

        var lbl = mk.n.split(/\s*\(/)[0] + ' ' + fmtElev(mk.elevM);
        c2d.font = 'bold ' + Math.round(17 * scaleF) + 'px sans-serif';
        var tw = c2d.measureText(lbl).width + 24 * scaleF;
        c2d.fillStyle = 'rgba(15,23,42,0.88)';
        c2d.fillRect(tipP.x - tw / 2, ty - 46 * scaleF, tw, 27 * scaleF);
        c2d.fillStyle = '#fef3c7';
        c2d.fillText(lbl, tipP.x, ty - 26.5 * scaleF);
      });
    }

    // 頂部典雅標題列
    c2d.fillStyle = 'rgba(15, 23, 42, 0.82)';
    c2d.fillRect(24 * scaleF, 22 * scaleF, Math.min(outW - 48 * scaleF, 880 * scaleF), 66 * scaleF);
    c2d.fillStyle = '#fbbf24';
    c2d.font = 'bold ' + Math.round(23 * scaleF) + 'px sans-serif';
    c2d.textAlign = 'left';
    var titleTxt = st.scene ? ('Biblia 聖經 3D 立體地形圖｜' + st.scene.title) : ('Biblia 聖經 3D 立體地形圖｜' + region.nameZh);
    c2d.fillText(titleTxt, 40 * scaleF, 52 * scaleF);
    c2d.fillStyle = '#e2e8f0';
    c2d.font = Math.round(14.5 * scaleF) + 'px sans-serif';
    c2d.fillText('NASA SRTM 30m 16-bit DEM · 解析度 ' + outW + '×' + outH + ' · 海拔範圍 ' + fmtElev(region.minElevM) + ' ～ ' + fmtElev(region.maxElevM) + ' · 垂直誇張 ' + state.exag + '×', 40 * scaleF, 76 * scaleF);

    outCanvas.toBlob(function (blob) {
      if (!blob) return;
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'biblia_3d_terrain_' + region.id + '_' + outW + 'x' + outH + '.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    }, 'image/png');

    state.resTarget = prevRes;
    render3DSceneToCanvas(stageEl, st.region, st.scene, st.markers);
  }

  /* ---------- 即時產生並下載高密度 Wavefront .OBJ 3D 地形模型 ---------- */
  function exportRegionObj(region) {
    if (!region) return;
    var demObj = demDecodedCache[region.id] || buildBicubicDemFromGrid(region, 200, 200);
    // 匯出 220×220 (~96,000 三角面) 兼顧高精細度與 Blender 極速載入
    var expCols = Math.min(220, demObj.cols), expRows = Math.min(220, demObj.rows);
    var minLat = region.bbox[0], minLon = region.bbox[1], maxLat = region.bbox[2], maxLon = region.bbox[3];
    var midLat = (minLat + maxLat) * 0.5;
    var widthKm = (maxLon - minLon) * 111.32 * Math.cos(midLat * Math.PI / 180);
    var heightKm = (maxLat - minLat) * 110.54;
    var scaleKm = 120.0 / Math.max(widthKm, heightKm);

    var lines = [
      '# Biblia High-Resolution 3D Biblical Terrain Model (NASA SRTM 16-bit DEM Public Domain)',
      '# Region: ' + region.id + ' (' + region.nameEn + ')',
      '# Mesh Grid: ' + expCols + 'x' + expRows + ' (' + ((expCols - 1) * (expRows - 1) * 2) + ' triangles)',
      '# WGS84 BBox: ' + region.bbox.join(', '),
      '# Elevation Range: ' + region.minElevM + 'm to +' + region.maxElevM + 'm (Exaggeration: ' + state.exag + 'x)',
      'o biblia_hd_' + region.id
    ];

    for (var r = 0; r < expRows; r++) {
      var v = r / (expRows - 1);
      var lat = maxLat - v * (maxLat - minLat);
      var z = (v - 0.5) * heightKm * scaleKm;
      for (var c = 0; c < expCols; c++) {
        var u = c / (expCols - 1);
        var lon = minLon + u * (maxLon - minLon);
        var x = (u - 0.5) * widthKm * scaleKm;
        var em = sampleDemAtLatLon(demObj, region, lat, lon);
        var y = (em / 1000.0) * scaleKm * state.exag;
        lines.push('v ' + x.toFixed(4) + ' ' + y.toFixed(4) + ' ' + z.toFixed(4));
        lines.push('vt ' + u.toFixed(4) + ' ' + (1.0 - v).toFixed(4));
      }
    }
    for (var r2 = 0; r2 < expRows - 1; r2++) {
      for (var c2 = 0; c2 < expCols - 1; c2++) {
        var i1 = r2 * expCols + c2 + 1;
        var i2 = i1 + 1;
        var i3 = (r2 + 1) * expCols + c2 + 2;
        var i4 = i3 - 1;
        lines.push('f ' + i1 + '/' + i1 + ' ' + i4 + '/' + i4 + ' ' + i3 + '/' + i3 + ' ' + i2 + '/' + i2);
      }
    }

    var blob = new Blob([lines.join('\n')], { type: 'model/obj;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'biblia_hd_3d_terrain_' + region.id + '_' + expCols + 'x' + expRows + '.obj';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }

  /* ---------- 建立共用的 3D WebGL 舞台 HTML ---------- */
  function build3DStageHtml(region, titlePrefix) {
    return '<div class="ga-3d-stage" id="ga3DStageBox" data-region="' + esc(region.id) + '">' +
      '<div class="ga-3d-toolbar">' +
        '<div class="ga-3d-ctl-group">' +
          '<span class="ga-3d-lbl">貼圖著色：</span>' +
          [
            ['topo_tex', '🏔️ 1080p 地形貼圖'],
            ['sat_tex', '🛰️ 1080p 衛星貼圖'],
            ['hypso_gpu', '🧭 動態等高地貌'],
            ['clay_relief', '🪨 博物館浮雕'],
            ['wire_3d', '🕸️ 三維網格']
          ].map(function (m) {
            return '<button type="button" class="ga-mini-btn' + (state.shader === m[0] ? ' active' : '') + '" data-ga-shader="' + m[0] + '">' + m[1] + '</button>';
          }).join('') +
        '</div>' +
        '<div class="ga-3d-ctl-group">' +
          '<span class="ga-3d-lbl">解析度：</span>' +
          [[1080, '1080p FHD'], [1440, '1440p 2K'], [2160, '2160p 4K']].map(function (r) {
            return '<button type="button" class="ga-mini-btn' + (state.resTarget === r[0] ? ' active' : '') + '" data-ga-res="' + r[0] + '">' + r[1] + '</button>';
          }).join('') +
          '<span class="ga-3d-lbl" style="margin-left:4px;">高程誇張：</span>' +
          [1.5, 3.2, 5.0, 7.5].map(function (v) {
            return '<button type="button" class="ga-mini-btn' + (state.exag === v ? ' active' : '') + '" data-ga-exag="' + v + '">' + v + '×</button>';
          }).join('') +
        '</div>' +
      '</div>' +
      '<div class="ga-3d-toolbar ga-3d-subbar">' +
        '<div class="ga-3d-ctl-group">' +
          '<label class="ga-sun-label" title="拖動改變太陽照射方位角，觀察山谷雨影與裂谷立體陰影">' +
            '<span>☀️ 日照方位 <strong id="gaSunDegVal">' + state.sunDeg + '°</strong></span>' +
            '<input type="range" id="gaSunSlider" min="0" max="360" step="5" value="' + state.sunDeg + '" class="ga-sun-slider">' +
          '</label>' +
          '<button type="button" class="ga-mini-btn' + (state.showPins3D ? ' active' : '') + '" data-ga-togglepins="1">📍 地標</button>' +
          '<button type="button" class="ga-mini-btn" data-ga-cam="classic" title="經典西北斜視">經典斜視</button>' +
          '<button type="button" class="ga-mini-btn" data-ga-cam="low" title="低空峽谷飛行視角">低空俯衝</button>' +
          '<button type="button" class="ga-mini-btn" data-ga-cam="east" title="由東向西俯瞰（如尼波山／橄欖山視角）">東向西眺</button>' +
          '<button type="button" class="ga-mini-btn" data-ga-cam="top" title="正上方垂直立體浮雕">垂直俯視</button>' +
        '</div>' +
        '<div class="ga-3d-ctl-group">' +
          '<button type="button" class="ga-mini-btn" data-ga-zoom="1.25" title="放大">＋</button>' +
          '<button type="button" class="ga-mini-btn" data-ga-zoom="0.8" title="縮小">－</button>' +
          '<button type="button" class="ga-mini-btn" data-ga-fullscreen="1" title="全螢幕 1080p/4K 劇場檢視">⛶ 全螢幕</button>' +
          '<button type="button" class="ga-mini-btn ga-export-btn" data-ga-snap="1080">📸 下載 1080p PNG</button>' +
          '<button type="button" class="ga-mini-btn ga-export-btn" data-ga-snap="2160">📸 4K PNG</button>' +
          '<button type="button" class="ga-mini-btn" data-ga-export-obj="' + esc(region.id) + '">📥 .OBJ 網格</button>' +
        '</div>' +
      '</div>' +
      '<div class="ga-3d-viewport">' +
        '<canvas id="ga3DCanvas" class="ga-3d-canvas" aria-label="' + esc(titlePrefix || region.nameZh) + ' 高解析 3D 立體地形圖"></canvas>' +
        '<div id="ga3DPinsOverlay" class="ga-3d-pins-overlay"></div>' +
        '<div id="ga3DHudStats" class="ga-3d-hud-stats">載入 ≥1080p WebGL 3D 地形網格中…</div>' +
        '<div class="ga-3d-hud-help">🖱️ 左鍵拖曳旋轉 · 滾輪／雙指縮放 · Shift+拖曳平移 · 點擊旗標直達經文</div>' +
      '</div>' +
    '</div>';
  }

  /* ---------- 經緯對齊疊層 SVG（疊加於 ≥1080p NASA 衛星圖與 SRTM 地形圖之上，固定 1000 基準視窗防字體過小） ---------- */
  function buildGeoOverlaySvg(scene, region) {
    if (!scene || !region || !region.bbox) return '';
    var minLat = region.bbox[0], minLon = region.bbox[1], maxLat = region.bbox[2], maxLon = region.bbox[3];
    var rawW = region.imgW || 1920, rawH = region.imgH || 1080;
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
      var pts = scene.pathCoords.filter(function (p) { return inBox(p[0], p[1]); }).map(function (p) {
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

    (scene.markers || []).forEach(function (mk, idx) {
      if (!inBox(mk.lat, mk.lon)) return;
      var x = Math.max(20, Math.min(W - 20, projX(mk.lon)));
      var y = Math.max(20, Math.min(H - 20, projY(mk.lat)));
      placed.push({ x: x - 16, y: y - 16, w: 32, h: 32 });

      var shortName = mk.n.split(/\s*\(/)[0];
      var elevTxt = fmtElev(mk.elevM);
      var fullLabel = shortName + (elevTxt ? ' ' + elevTxt : '');
      var bw = Math.min(310, fullLabel.length * 16 + 20);
      var bh = 27;

      var candidates = [
        { dx: 16, dy: -14 },
        { dx: -16 - bw, dy: -14 },
        { dx: -bw / 2, dy: -40 },
        { dx: -bw / 2, dy: 18 },
        { dx: 18, dy: 14 },
        { dx: -18 - bw, dy: 14 }
      ];
      var chosen = candidates[0];
      for (var c = 0; c < candidates.length; c++) {
        var bx = x + candidates[c].dx;
        var by = y + candidates[c].dy;
        var box = { x: bx, y: by, w: bw, h: bh };
        if (bx >= 6 && bx + bw <= W - 6 && by >= 6 && by + bh <= H - 6 && !collides(box)) {
          chosen = candidates[c];
          placed.push(box);
          break;
        }
      }
      var lx = Math.max(6, Math.min(W - bw - 6, x + chosen.dx));
      var ly = Math.max(6, Math.min(H - bh - 6, y + chosen.dy));

      svg += '<g class="ga-pin-group" data-ga-ref="' + esc(mk.ref) + '" role="button" tabindex="0" aria-label="' + esc(mk.n + ' ' + mk.ref) + '">';
      svg += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="18" class="ga-pin-pulse"></circle>';
      svg += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="12.5" class="ga-pin-dot" filter="url(#gaPinShadow)"></circle>';
      svg += '<text x="' + x.toFixed(1) + '" y="' + (y + 4.5).toFixed(1) + '" class="ga-pin-num">' + (idx + 1) + '</text>';
      svg += '<rect x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + bh + '" rx="6" class="ga-pin-tag-bg" filter="url(#gaPinShadow)"></rect>';
      svg += '<text x="' + (lx + 10).toFixed(1) + '" y="' + (ly + 18.5).toFixed(1) + '" class="ga-pin-tag-text">' + esc(fullLabel) + '</text>';
      svg += '</g>';
    });

    svg += '</svg>';
    return svg;
  }

  /* ---------- 真實 SRTM 海拔地形剖面圖 SVG ---------- */
  function renderTransectSvg(tr) {
    if (!tr || !tr.samples || !tr.samples.length) return '';
    var W = 920, H = 265;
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
    var pts = tr.samples.map(function (s) {
      return X(s[0]).toFixed(1) + ',' + Y(s[1]).toFixed(1);
    });
    var areaPath = 'M ' + padL + ',' + (padT + ph) + ' L ' + pts.join(' L ') + ' L ' + (padL + pw) + ',' + (padT + ph) + ' Z';
    var linePath = 'M ' + pts.join(' L ');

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
      var dy = (idx % 2 === 0) ? -12 : -26;
      if (sy + dy < 16) dy = 18;
      stopsHtml += '<line x1="' + sx.toFixed(1) + '" y1="' + sy.toFixed(1) + '" x2="' + sx.toFixed(1) + '" y2="' + (padT + ph) + '" class="ga-tr-drop"></line>';
      stopsHtml += '<circle cx="' + sx.toFixed(1) + '" cy="' + sy.toFixed(1) + '" r="4.5" class="ga-tr-dot"></circle>';
      stopsHtml += '<text x="' + sx.toFixed(1) + '" y="' + (sy + dy).toFixed(1) + '" text-anchor="' + align + '" class="ga-tr-stop-lbl">' + esc(st.label.split(' (')[0]) + ' (' + fmtElev(st.elevM) + ')</text>';
    });

    var xTicks = '';
    var kmStep = totalKm > 250 ? 50 : (totalKm > 80 ? 20 : (totalKm > 20 ? 5 : 0.5));
    for (var k = 0; k <= totalKm; k += kmStep) {
      var kx = X(k);
      xTicks += '<text x="' + kx.toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle" class="ga-tr-axis-txt">' + (kmStep < 1 ? k.toFixed(1) : Math.round(k)) + ' km</text>';
    }

    return '<div class="ga-transect-card">' +
      '<div class="ga-transect-head">' +
        '<div><h4 class="ga-transect-title">📐 NASA SRTM 實測海拔地形剖面：' + esc(tr.title) + '</h4>' +
        '<p class="ga-transect-sub">' + esc(tr.subtitle) + '（全長 ' + tr.totalKm + ' 公里 · 140 點高密取樣）</p></div>' +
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

    var stageHtml = '';
    if (state.layerMode === '3d' && region) {
      stageHtml = build3DStageHtml(region, activeScene.title) +
        '<div class="ga-map-caption"><span>🧊 <strong>≥1080p～4K WebGL 16-bit 立體地形圖（附四邊地層剖面底座）</strong> · 區域海拔 ' + fmtElev(region.minElevM) + ' ～ ' + fmtElev(region.maxElevM) + '</span><span>NASA SRTM 30m DEM (Public Domain)</span></div>';
    } else if (state.layerMode === 'topo' && region) {
      stageHtml = '<div class="ga-map-canvas-wrap">' +
        '<img src="' + esc(region.topoMapPath) + '" alt="' + esc(region.nameZh) + ' 1080p+ SRTM 等高暈渲地形圖" class="ga-base-img" loading="eager">' +
        buildGeoOverlaySvg(activeScene, region) +
      '</div>' +
      '<div class="ga-map-caption"><span>🏔️ <strong>' + region.imgW + '×' + region.imgH + ' (≥1080p) NASA SRTM 雙光源立體暈渲等高地形圖</strong>（等高距 ' + region.contourStepM + 'm · 點擊編號釘直達經文） · <a href="' + esc(region.topoMapPath) + '" target="_blank" rel="noopener">開啟原尺寸大圖 ↗</a></span><span>Public Domain (NASA/USGS)</span></div>';
    } else if (state.layerMode === 'sat' && region) {
      stageHtml = '<div class="ga-map-canvas-wrap">' +
        '<img src="' + esc(region.satMapPath) + '" alt="' + esc(region.nameZh) + ' 1080p+ NASA 無雲真實衛星圖" class="ga-base-img" loading="eager">' +
        buildGeoOverlaySvg(activeScene, region) +
      '</div>' +
      '<div class="ga-map-caption"><span>🛰️ <strong>' + region.imgW + '×' + region.imgH + ' (≥1080p) NASA Landsat 30m 無雲真實衛星影像</strong>（WGS84 [' + region.bbox.join(', ') + ']） · <a href="' + esc(region.satMapPath) + '" target="_blank" rel="noopener">開啟原尺寸大圖 ↗</a></span><span>Public Domain (NASA Earthdata)</span></div>';
    } else if (archival) {
      stageHtml = '<div class="ga-archival-wrap">' +
        '<a href="' + esc(archival.path) + '" target="_blank" rel="noopener" title="點擊在新分頁開啟 Full HD 原尺寸古地圖"><img src="' + esc(archival.path) + '" alt="' + esc(archival.titleZh) + '" class="ga-archival-img" loading="lazy"></a>' +
      '</div>' +
      '<div class="ga-map-caption"><span>📜 <strong>' + esc(archival.titleZh) + '</strong>（點擊圖片可檢視 Full HD 原圖）</span><span>' + esc(archival.source) + ' · ' + esc(archival.license) + '</span></div>';
    }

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
        '<button type="button" class="ga-layer-btn' + (state.layerMode === '3d' ? ' active' : '') + '" data-ga-layer="3d">🧊 1080p/4K 3D 立體地形圖</button>' +
        '<button type="button" class="ga-layer-btn' + (state.layerMode === 'topo' ? ' active' : '') + '" data-ga-layer="topo">🏔️ 1080p+ 等高暈渲地形圖</button>' +
        '<button type="button" class="ga-layer-btn' + (state.layerMode === 'sat' ? ' active' : '') + '" data-ga-layer="sat">🛰️ 1080p+ 真實無雲衛星圖</button>' +
        '<button type="button" class="ga-layer-btn' + (state.layerMode === 'archival' ? ' active' : '') + '" data-ga-layer="archival">📜 Full HD 古地圖／太空實拍</button>' +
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

  /* ---------- 主視圖 2：聖經自然地理總論 ---------- */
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

  /* ---------- 主視圖 3：1080p/4K 3D 地形模型實驗室與高解析圖資中心 ---------- */
  function renderDemLabTabHtml(dem) {
    if (!dem || !dem.regions) return '<p class="placeholder">3D DEM 高程資料載入中...</p>';
    var regIds = Object.keys(dem.regions);
    var curReg = dem.regions[state.activeRegion3D] || dem.regions[regIds[0]];

    var regPills = regIds.map(function (rid) {
      var r = dem.regions[rid];
      return '<button type="button" class="ga-era-pill' + (rid === curReg.id ? ' active' : '') + '" data-ga-reg3d="' + esc(rid) + '">' + esc(r.nameZh.split('（')[0]) + ' (' + r.imgW + '×' + r.imgH + ')</button>';
    }).join('');

    var regCards = regIds.map(function (rid) {
      var r = dem.regions[rid];
      return '<div class="ga-dem-pack-card">' +
        '<img src="' + esc(r.topoMapPath) + '" alt="' + esc(r.nameZh) + '" class="ga-dem-thumb" loading="lazy">' +
        '<div class="ga-dem-pack-body">' +
          '<strong>' + esc(r.nameZh) + '</strong>' +
          '<div class="ga-dem-meta">解析度: <strong>' + r.imgW + '×' + r.imgH + ' (≥1080p)</strong> · 3D 網格: 512×512 16-bit (522K 三角面) · 海拔: ' + fmtElev(r.minElevM) + ' ～ ' + fmtElev(r.maxElevM) + '</div>' +
          '<div class="ga-dem-links">' +
            '<button type="button" class="kb-pill-btn" data-ga-reg3d="' + esc(rid) + '">🧊 載入 3D 檢視台</button>' +
            '<button type="button" class="kb-pill-btn" data-ga-export-obj="' + esc(rid) + '">📥 匯出高密 .OBJ</button>' +
            '<a href="' + esc(r.heightmapPath) + '" download="' + esc(rid) + '_heightmap_' + r.imgW + 'x' + r.imgH + '.png" class="kb-pill-btn" style="text-decoration:none;">🖼️ 1080p+ Heightmap</a>' +
            '<a href="' + esc(r.topoMapPath) + '" target="_blank" rel="noopener" class="kb-pill-btn" style="text-decoration:none;">🗺️ 1080p+ 地形圖</a>' +
            '<a href="' + esc(r.satMapPath) + '" target="_blank" rel="noopener" class="kb-pill-btn" style="text-decoration:none;">🛰️ 1080p+ 衛星圖</a>' +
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
        '<h3>🧊 聖經 1080p / 4K WebGL 3D 數值地形模型實驗室 (NASA SRTM 16-bit DEM)</h3>' +
        '<p>全區升級至 <strong>≥1080p Full HD / 2K 解析度</strong>（1920×1080 至 2340×1080）與 <strong>512×512 16-bit 高密度三維網格（522,240 三角面 + 四邊地層剖面底座）</strong>。支援即時披覆 1080p 地形圖與 NASA 無雲衛星影像、360° 動態日照方位光影、全螢幕立體劇場，以及一鍵輸出 <strong>1920×1080 (1080p) / 3840×2160 (4K) PNG 海報</strong>與 Wavefront <code>.OBJ</code> 三維模型。</p>' +
      '</div>' +
      '<div class="ga-era-bar" style="margin-bottom:10px;">' + regPills + '</div>' +
      build3DStageHtml(curReg, curReg.nameZh) +
      '<h3 class="ig-table-title" style="margin:24px 0 10px;">📦 八大聖經地理區 ≥1080p 3D DEM 高程包與衛星／地形原圖下載</h3>' +
      '<div class="ga-dem-packs-grid">' + regCards + '</div>' +
      '<h3 class="ig-table-title" style="margin:24px 0 10px;">📜 十四幅 Full HD 公有領域歷史古地圖、浮雕模型與國際太空站實拍典藏</h3>' +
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
      '<div class="wb-card-title">🗺️ ' + (isExactChap ? ('本章（第 ' + chap + ' 章）聖經地理現場') : '本卷核心聖經地理與 3D 地形背景') + '</div>';

    ids.slice(0, 2).forEach(function (sid) {
      var sc = findScene(sid);
      if (!sc) return;
      var reg = (dem && dem.regions && dem.regions[sc.regionId]) || null;
      html += '<div class="ga-wb-scene-item">' +
        (reg ? '<div class="ga-wb-thumb-wrap"><img src="' + esc(reg.topoMapPath) + '" alt="' + esc(sc.title) + '" class="ga-wb-thumb" loading="lazy"><span class="ga-wb-elev-tag">1080p 3D · 基準 ' + esc(fmtElev(sc.elevM)) + '</span></div>' : '') +
        '<div class="ga-wb-scene-title">#' + sc.order + ' ' + esc(sc.title) + '</div>' +
        '<div class="ga-wb-scene-sub">' + esc(sc.subtitle) + '</div>' +
        '<p class="wb-text" style="margin-top:6px;"><strong>⛰️ 地形地質：</strong>' + esc(sc.terrainAndGeology.slice(0, 115)) + '…</p>' +
        '<p class="wb-text" style="margin-top:4px;"><strong>🌦️ 氣候水文：</strong>' + esc(sc.climateAndHydrology.slice(0, 110)) + '…</p>' +
        '<p class="wb-text" style="margin-top:4px;"><strong>🔍 地圖解經：</strong>' + esc(sc.strategicAndExegetical.slice(0, 115)) + '…</p>' +
        '<button type="button" class="wb-btn-fullstudy ga-open-atlas-btn" data-ga-openscene="' + esc(sc.id) + '" style="width:100%;cursor:pointer;margin-top:8px;">' +
          '<span>🧊 開啟 1080p/4K 3D 立體地形圖與衛星圖</span>' +
        '</button>' +
      '</div>';
    });

    html += '</div>';
    return html;
  }

  /* ---------- 綁定 3D WebGL 舞台滑鼠、滾輪、雙指縮放與工具列互動 ---------- */
  function bind3DStageEvents(container, onJumpScripture) {
    var stageEl = container.querySelector('#ga3DStageBox');
    if (!stageEl) return;
    var canvas = stageEl.querySelector('#ga3DCanvas');
    var dem = getDem();
    var atlas = getAtlas();
    var rid = stageEl.getAttribute('data-region');
    var region = dem && dem.regions && dem.regions[rid];
    if (!canvas || !region) return;

    var activeScene = (state.subTab === 'scenes') ? findScene(state.sceneId) : null;
    var markers = [];
    if (activeScene) {
      markers = activeScene.markers || [];
    } else if (atlas && atlas.scenes) {
      atlas.scenes.forEach(function (s) {
        if (s.regionId === rid && s.markers && s.markers[0]) markers.push(s.markers[0]);
      });
      markers = markers.slice(0, 10);
    }

    function redraw() {
      render3DSceneToCanvas(stageEl, region, activeScene, markers);
    }
    redraw();

    // 滑鼠與多點觸控（單指旋轉、Shift/右鍵平移、滾輪/雙指捏合無段縮放）
    var pointers = {};
    var prevPinchDist = 0;

    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    canvas.addEventListener('pointerdown', function (e) {
      pointers[e.pointerId] = { x: e.clientX, y: e.clientY, button: e.button, shift: e.shiftKey };
      var ids = Object.keys(pointers);
      if (ids.length === 2) {
        var p0 = pointers[ids[0]], p1 = pointers[ids[1]];
        prevPinchDist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      }
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    });

    canvas.addEventListener('pointermove', function (e) {
      if (!pointers[e.pointerId]) return;
      var prev = pointers[e.pointerId];
      var dx = e.clientX - prev.x;
      var dy = e.clientY - prev.y;
      pointers[e.pointerId].x = e.clientX;
      pointers[e.pointerId].y = e.clientY;

      var ids = Object.keys(pointers);
      if (ids.length === 2) {
        var p0 = pointers[ids[0]], p1 = pointers[ids[1]];
        var dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
        if (prevPinchDist > 10 && dist > 10) {
          state.zoom = Math.max(0.55, Math.min(4.8, state.zoom * (dist / prevPinchDist)));
          redraw();
        }
        prevPinchDist = dist;
        return;
      }

      if (e.shiftKey || prev.button === 2) {
        var panScale = 0.0028 / Math.max(0.5, state.zoom);
        var cosY = Math.cos(state.yaw), sinY = Math.sin(state.yaw);
        state.panX -= (dx * cosY - dy * sinY) * panScale;
        state.panY -= (-dx * sinY - dy * cosY) * panScale;
        state.panX = Math.max(-1.2, Math.min(1.2, state.panX));
        state.panY = Math.max(-1.2, Math.min(1.2, state.panY));
      } else {
        state.yaw -= dx * 0.0075;
        state.pitch = Math.max(0.14, Math.min(1.48, state.pitch + dy * 0.0065));
      }
      redraw();
    });

    function upPtr(e) {
      delete pointers[e.pointerId];
      prevPinchDist = 0;
    }
    canvas.addEventListener('pointerup', upPtr);
    canvas.addEventListener('pointercancel', upPtr);

    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      var factor = e.deltaY < 0 ? 1.13 : 0.885;
      state.zoom = Math.max(0.55, Math.min(4.8, state.zoom * factor));
      redraw();
    }, { passive: false });

    // 太陽方位滑桿
    var sunSlider = stageEl.querySelector('#gaSunSlider');
    var sunVal = stageEl.querySelector('#gaSunDegVal');
    if (sunSlider) {
      sunSlider.addEventListener('input', function () {
        state.sunDeg = parseInt(sunSlider.value, 10) || 315;
        if (sunVal) sunVal.textContent = state.sunDeg + '°';
        redraw();
      });
    }

    // 3D 地標點擊跳轉經文（事件委派）
    var pinsOv = stageEl.querySelector('#ga3DPinsOverlay');
    if (pinsOv) {
      pinsOv.addEventListener('click', function (e) {
        var g = e.target.closest ? e.target.closest('[data-ga-ref]') : null;
        if (g && onJumpScripture) {
          onJumpScripture(g.getAttribute('data-ga-ref'));
        }
      });
    }

    // 預設視角快選
    stageEl.querySelectorAll('[data-ga-cam]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var preset = btn.getAttribute('data-ga-cam');
        state.panX = 0; state.panY = 0;
        if (preset === 'classic') { state.yaw = -0.56; state.pitch = 0.60; state.zoom = 1.12; }
        else if (preset === 'low') { state.yaw = -0.35; state.pitch = 0.25; state.zoom = 1.65; }
        else if (preset === 'east') { state.yaw = 1.48; state.pitch = 0.44; state.zoom = 1.25; }
        else if (preset === 'top') { state.yaw = 0.0; state.pitch = 1.46; state.zoom = 1.18; }
        redraw();
      });
    });

    stageEl.querySelectorAll('[data-ga-zoom]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var f = parseFloat(btn.getAttribute('data-ga-zoom')) || 1;
        state.zoom = Math.max(0.55, Math.min(4.8, state.zoom * f));
        redraw();
      });
    });

    stageEl.querySelectorAll('[data-ga-res]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.resTarget = parseInt(btn.getAttribute('data-ga-res'), 10) || 1080;
        stageEl.querySelectorAll('[data-ga-res]').forEach(function (b) {
          b.classList.toggle('active', parseInt(b.getAttribute('data-ga-res'), 10) === state.resTarget);
        });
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
          stageEl.requestFullscreen().then(function () { setTimeout(redraw, 120); }).catch(function () {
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
      btn.addEventListener('click', function () {
        var hPx = parseInt(btn.getAttribute('data-ga-snap'), 10) || 1080;
        exportHighRes3DPosterPng(stageEl, hPx);
      });
    });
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
      '<button type="button" class="ga-subtab-btn' + (state.subTab === 'scenes' ? ' active' : '') + '" data-ga-subtab="scenes">🧊 創世至啟示 36 大 3D 場景圖集</button>' +
      '<button type="button" class="ga-subtab-btn' + (state.subTab === 'dem_lab' ? ' active' : '') + '" data-ga-subtab="dem_lab">🏔️ 1080p/4K 3D 地形實驗室與古地圖</button>' +
      '<button type="button" class="ga-subtab-btn' + (state.subTab === 'framework' ? ' active' : '') + '" data-ga-subtab="framework">🧭 五縱帶・氣候水文・地形剖面</button>' +
      '<button type="button" class="ga-subtab-btn' + (state.subTab === 'routes_places' ? ' active' : '') + '" data-ga-subtab="routes_places">🚩 七大動線與百處地名百科</button>' +
    '</div>';

    var bodyHtml = '';
    if (state.subTab === 'scenes') bodyHtml = renderScenesTabHtml(atlas, dem);
    else if (state.subTab === 'framework') bodyHtml = renderFrameworkTabHtml(atlas, dem);
    else if (state.subTab === 'dem_lab') bodyHtml = renderDemLabTabHtml(dem);
    else bodyHtml = legacyRoutesAndPlacesHtmlFn ? legacyRoutesAndPlacesHtmlFn() : '';

    container.innerHTML = navHtml + bodyHtml;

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
        state.panX = 0; state.panY = 0;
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
        container.querySelectorAll('[data-ga-exag]').forEach(function (b) {
          b.classList.toggle('active', parseFloat(b.getAttribute('data-ga-exag')) === state.exag);
        });
        bind3DStageEvents(container, onJumpScripture);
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
          render3DSceneToCanvas(stg, s.region, s.scene, s.markers);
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
    container.querySelectorAll('.ga-map-canvas-wrap [data-ga-ref]').forEach(function (g) {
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

    bind3DStageEvents(container, onJumpScripture);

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
      state.panX = 0;
      state.panY = 0;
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
