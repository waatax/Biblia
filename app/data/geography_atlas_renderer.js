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
    subTab: 'trajectories',  // 'trajectories' | 'scenes' | 'dem_lab' | 'framework' | 'routes_places'
    eraFilter: 'all',
    sceneId: 'sc01',
    sceneMarkerIdx: 0,
    layerMode: '3d',         // '3d' | 'topo' | 'sat' | 'archival'
    searchQuery: '',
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
    zoom: 1.12,
    panX: 0.0,
    panY: 0.0,
    exag: 3.0,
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
      var inRiftLat = (lat >= 29.58 && lat <= 33.10);
      for (var x = 0; x < targetCols; x++) {
        var gx = (x / (targetCols - 1)) * (sCols - 1);
        var ix = Math.floor(gx), tx = gx - ix;
        var c0 = catmullRom(at(iy - 1, ix - 1), at(iy - 1, ix), at(iy - 1, ix + 1), at(iy - 1, ix + 2), tx);
        var c1 = catmullRom(at(iy,     ix - 1), at(iy,     ix), at(iy,     ix + 1), at(iy,     ix + 2), tx);
        var c2 = catmullRom(at(iy + 1, ix - 1), at(iy + 1, ix), at(iy + 1, ix + 1), at(iy + 1, ix + 2), tx);
        var c3 = catmullRom(at(iy + 2, ix - 1), at(iy + 2, ix), at(iy + 2, ix + 1), at(iy + 2, ix + 2), tx);
        var ev = catmullRom(c0, c1, c2, c3, ty);
        var idx = y * targetCols + x;
        elevs[idx] = ev;

        var lon = minLon + (x / (targetCols - 1)) * (maxLon - minLon);
        var inRift = inRiftLat && (lon >= 35.12 && lon <= 35.88) && (ev < 0);
        if (ev <= 0 && !inRift) water[idx] = 255;
        else if (inRift && ((lat >= 31.03 && lat <= 31.78 && lon >= 35.35 && lon <= 35.62 && ev <= -404) ||
                            (lat >= 32.70 && lat <= 32.91 && lon >= 35.48 && lon <= 35.66 && ev <= -207 && ev >= -224))) {
          water[idx] = 255;
        }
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
    '    ? (0.68 + 0.40 * ndotl + 0.09 * fill) * ao',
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
    var key = region.id + '|' + cols + 'x' + rows + '|' + state.exag.toFixed(2);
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
    var step = Math.max(2, Math.floor(Math.max(cols, rows) / 56));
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
          dz: (b.e - a.e) + (d.e - a.e),
          depth: (a.p.w + b.p.w + c2.p.w + d.p.w) * 0.25
        });
      }
    }
    quads.sort(function (q1, q2) { return q2.depth - q1.depth; });

    for (var q = 0; q < quads.length; q++) {
      var qd = quads[q];
      var col = elevColor2D(qd.e, qd.water);
      var sh = Math.max(0.55, Math.min(1.28, 0.94 - qd.dz * 0.0022));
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
      hudStats.textContent = '🧊 3D 立體地形 (相容渲染模式) · 誇張 ' + state.exag + '×';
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
            Math.round(geomMeta.triangles / 1000) + 'K 三角面) · 誇張 ' + state.exag + '×' + texNote;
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
          var polyPts = [];
          for (var s = 0; s < scene.pathCoords.length - 1; s++) {
            var pA = scene.pathCoords[s], pB = scene.pathCoords[s + 1];
            for (var st = 0; st <= 12; st++) {
              if (s > 0 && st === 0) continue;
              var t = st / 12;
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
            var rStroke = opts.routeColor ? (' style="stroke:' + esc(opts.routeColor) + '"') : '';
            svgParts.push('<polyline points="' + polyPts.join(' ') + '" class="ga-3d-route-casing"></polyline>');
            svgParts.push('<polyline points="' + polyPts.join(' ') + '" class="ga-3d-route-line"' + rStroke + '></polyline>');
          }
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
          var cleanN = item.mk.n.split(/\s*[（(]/)[0] + (item.mk.tentative ? '?' : '');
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
        var y = (demObj.elevs[r * cols + c] / 1000.0) * scaleKm * state.exag;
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
  function build3DStageHtml(region, titlePrefix) {
    var isPan = state.dragMode === 'pan';
    var shaders = [
      ['topo_tex', '🏔️ 等高地形貼圖'],
      ['sat_tex', '🛰️ 衛星影像貼圖'],
      ['hypso_gpu', '🧭 動態等高地貌'],
      ['clay_relief', '🪨 立體浮雕'],
      ['wire_3d', '🕸️ 三維網格']
    ];
    var exags = [1.5, 3.0, 5.0, 7.0];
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
              return '<option value="' + v + '"' + (state.exag === v ? ' selected' : '') + '>⛰️ ' + v + '×</option>';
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
            ? '✋ 左鍵／單指拖曳移動地形 · 右鍵／Shift+拖曳 360°旋轉 · 滾輪／雙指縮放平移 · 方向鍵微移'
            : '🔄 左鍵／單指 360°旋轉 · 右鍵／Shift+拖曳／雙指移動地形 · 滾輪縮放 · 方向鍵微移') +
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

  /* ---------- 六大聖經足跡軌跡：WGS84 精準聚焦＋方向箭頭＋防重疊標記 SVG ---------- */
  function buildTrajectorySvg(traj, leg, region, imgPath) {
    if (!traj || !leg || !region || !region.bbox) return '';
    var minLat = region.bbox[0], minLon = region.bbox[1], maxLat = region.bbox[2], maxLon = region.bbox[3];
    var rawW = region.imgW || 1080, rawH = region.imgH || 810;
    var stops = leg.stops || [];
    if (!stops.length) return '';

    var uMin = 1, uMax = 0, vMin = 1, vMax = 0;
    stops.forEach(function (st) {
      var u = (st.lon - minLon) / (maxLon - minLon);
      var v = (maxLat - st.lat) / (maxLat - minLat);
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
    if (rawPts.length > 1) {
      var polyStr = rawPts.map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ');
      svg += '<polyline points="' + polyStr + '" class="ga-traj-casing"></polyline>';
      svg += '<polyline points="' + polyStr + '" class="ga-traj-line" style="stroke:' + esc(routeCol) + '"></polyline>';
      for (var s = 0; s < rawPts.length - 1; s++) {
        var pA = rawPts[s], pB = rawPts[s + 1];
        var dx = pB.x - pA.x, dy = pB.y - pA.y;
        var segLen = Math.hypot(dx, dy);
        if (segLen < 32) continue;
        var mx = (pA.x + pB.x) * 0.5, my = (pA.y + pB.y) * 0.5;
        var ang = Math.atan2(dy, dx) * 180 / Math.PI;
        svg += '<polygon points="-6,-4.5 7,0 -6,4.5" fill="' + esc(routeCol) + '" stroke="#fff" stroke-width="1.4" transform="translate(' +
          mx.toFixed(1) + ',' + my.toFixed(1) + ') rotate(' + ang.toFixed(1) + ')"></polygon>';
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
      var shortN = item.st.n.split(/\s*[（(]/)[0] + (item.st.tentative ? '?' : '');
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
        '<span>' + esc(lg.label) + '</span>' +
        '<span class="ga-leg-cnt">' + lg.stopCount + ' 站</span>' +
      '</button>';
    }).join('');

    var stageHtml = '';
    if (state.trajLayerMode === '3d' && region) {
      stageHtml = build3DStageHtml(region, activeTraj.shortTitle + ' · ' + activeLeg.label) +
        '<div class="ga-map-caption"><span>🧊 <strong>3D 地形軌跡模式</strong> · 共標示 ' + stops.length + ' 處經文地點（點擊旗標切換站點）</span><span>' + esc(region.nameZh.split('（')[0]) + '</span></div>';
    } else if (region) {
      var imgPath = state.trajLayerMode === 'sat' ? region.satMapPath : region.topoMapPath;
      var modeTitle = state.trajLayerMode === 'sat' ? '🛰️ NASA 無雲真實衛星軌跡圖' : '🏔️ SRTM 等高暈渲地形軌跡圖';
      stageHtml = '<div class="ga-map-canvas-wrap ga-traj-map-wrap">' +
        buildTrajectorySvg(activeTraj, activeLeg, region, imgPath) +
      '</div>' +
      '<div class="ga-map-caption"><span>' + modeTitle + ' · <strong>' + stops.length + ' / ' + stops.length + ' 處地點完整標示</strong>（含方向箭頭與防重疊標籤，點編號釘檢視經文）</span><span>' + esc(region.nameZh.split('（')[0]) + ' · 約 ' + activeLeg.approxKm + ' km</span></div>';
    }

    var spotlightHtml = activeStop ? (
      '<div class="ga-traj-spotlight">' +
        '<div class="ga-spot-head">' +
          '<div class="ga-spot-title-wrap">' +
            '<span class="ga-spot-seq" style="background:' + esc(activeLeg.color) + '">第 ' + activeStop.seq + ' / ' + stops.length + ' 站</span>' +
            '<h4 class="ga-spot-name">' + esc(activeStop.n) + (activeStop.tentative ? ' <small class="ga-tentative-tag">傳統考證位置</small>' : '') + '</h4>' +
            '<span class="ga-elev-pill">⛰️ 海拔 ' + esc(fmtElev(activeStop.elevM)) + '</span>' +
            '<span class="ga-coord-chip">' + activeStop.lat.toFixed(3) + '°N, ' + activeStop.lon.toFixed(3) + '°E</span>' +
          '</div>' +
          '<div class="ga-spot-nav">' +
            '<button type="button" class="kb-pill-btn" data-ga-trajstep="-1"' + (state.trajStopIdx <= 0 ? ' disabled' : '') + '>◀ 上一站</button>' +
            '<button type="button" class="kb-pill-btn" data-ga-trajstep="1"' + (state.trajStopIdx >= stops.length - 1 ? ' disabled' : '') + '>下一站 ▶</button>' +
            '<button type="button" class="kb-pill-btn ga-spot-read-btn ref-scripture-jump" data-ref="' + esc(activeStop.ref) + '">📖 閱讀 ' + esc(activeStop.ref) + '</button>' +
          '</div>' +
        '</div>' +
        '<p class="ga-spot-event">' + esc(activeStop.event) + '</p>' +
        '<blockquote class="ga-spot-quote">「' + esc(activeStop.verseQuote) + '」<cite class="ref-scripture-jump" data-ref="' + esc(activeStop.ref) + '">—— ' + esc(activeStop.ref) + '（和合本）</cite></blockquote>' +
      '</div>'
    ) : '';

    var stopListHtml = stops.map(function (st, idx) {
      var on = idx === state.trajStopIdx;
      return '<div class="ga-mk-item ga-traj-stop-item' + (on ? ' active' : '') + '" data-ga-trajstop="' + idx + '" role="button" tabindex="0" title="點選即可在地圖與 3D 模型上標示此站點">' +
        '<span class="ga-mk-badge" style="background:' + esc(on ? '#dc2626' : activeLeg.color) + '">' + st.seq + '</span>' +
        '<div class="ga-mk-body">' +
          '<div class="ga-mk-top">' +
            '<strong>' + esc(st.n) + (st.tentative ? ' ?' : '') + '</strong>' +
            '<span class="ga-elev-pill">' + esc(fmtElev(st.elevM)) + '</span>' +
          '</div>' +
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

        '<div class="ga-leg-bar" role="tablist" aria-label="選擇路線階段">' + legPills + '</div>' +
        '<div class="ga-layer-switcher" role="tablist" aria-label="切換軌跡地圖圖層">' +
          '<button type="button" class="ga-layer-btn' + (state.trajLayerMode === 'topo' ? ' active' : '') + '" data-ga-trajlayer="topo">🏔️ 等高地形</button>' +
          '<button type="button" class="ga-layer-btn' + (state.trajLayerMode === '3d' ? ' active' : '') + '" data-ga-trajlayer="3d">🧊 3D 地形</button>' +
          '<button type="button" class="ga-layer-btn' + (state.trajLayerMode === 'sat' ? ' active' : '') + '" data-ga-trajlayer="sat">🛰️ 衛星地圖</button>' +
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
          '<strong>' + esc(activeLeg.label) + '（' + esc(activeLeg.scriptureRange) + '）</strong>' +
          '<span>' + esc(activeLeg.summary) + '</span>' +
        '</div>' +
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

    var stageHtml = '';
    if (state.layerMode === '3d' && region) {
      stageHtml = build3DStageHtml(region, activeScene.title) +
        '<div class="ga-map-caption"><span>🧊 <strong>SRTM 3D 立體地形模型</strong> · 區域海拔 ' + fmtElev(region.minElevM) + ' ～ ' + fmtElev(region.maxElevM) + ' · 可自由拖曳旋轉與切換貼圖</span><span>NASA SRTM (Public Domain)</span></div>';
    } else if (state.layerMode === 'topo' && region) {
      stageHtml = '<div class="ga-map-canvas-wrap">' +
        '<img src="' + esc(verUrl(region.topoMapPath)) + '" alt="' + esc(region.nameZh) + ' SRTM 等高暈渲地形圖" class="ga-base-img" loading="eager">' +
        buildGeoOverlaySvg(activeScene, region) +
      '</div>' +
      '<div class="ga-map-caption"><span>🏔️ <strong>NASA SRTM 雙光源立體暈渲等高地形圖</strong>（等高距 ' + region.contourStepM + 'm · 點擊編號釘直達經文） · <a href="' + esc(verUrl(region.topoMapPath)) + '" target="_blank" rel="noopener">新視窗開圖 ↗</a></span><span>Public Domain (NASA/USGS)</span></div>';
    } else if (state.layerMode === 'sat' && region) {
      stageHtml = '<div class="ga-map-canvas-wrap">' +
        '<img src="' + esc(verUrl(region.satMapPath)) + '" alt="' + esc(region.nameZh) + ' NASA 無雲真實衛星圖" class="ga-base-img" loading="eager">' +
        buildGeoOverlaySvg(activeScene, region) +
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
        '<button type="button" class="ga-layer-btn' + (state.layerMode === '3d' ? ' active' : '') + '" data-ga-layer="3d">🧊 3D 立體地形模型</button>' +
        '<button type="button" class="ga-layer-btn' + (state.layerMode === 'topo' ? ' active' : '') + '" data-ga-layer="topo">🏔️ 等高暈渲地形圖</button>' +
        '<button type="button" class="ga-layer-btn' + (state.layerMode === 'sat' ? ' active' : '') + '" data-ga-layer="sat">🛰️ 真實無雲衛星圖</button>' +
        '<button type="button" class="ga-layer-btn' + (state.layerMode === 'archival' ? ' active' : '') + '" data-ga-layer="archival">📜 歷史古地圖／太空實拍</button>' +
      '</div>' +

      '<div class="ga-stage-grid">' +
        '<div class="ga-stage-main">' + stageHtml + '</div>' +
        '<aside class="ga-stage-side">' +
          '<div class="ga-side-head">📍 本場景地標清單（點選地名即於地圖／3D 標示）</div>' +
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

  /* ---------- 主視圖 3：3D 地形模型實驗室與公有領域圖資庫 ---------- */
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
        '<img src="' + esc(verUrl(r.topoMapPath)) + '" alt="' + esc(r.nameZh) + '" class="ga-dem-thumb" loading="lazy">' +
        '<div class="ga-dem-pack-body">' +
          '<strong>' + esc(r.nameZh) + '</strong>' +
          '<div class="ga-dem-meta">WGS84: [' + r.bbox.join(', ') + '] · 海拔: ' + fmtElev(r.minElevM) + ' ～ ' + fmtElev(r.maxElevM) + '</div>' +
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
      build3DStageHtml(curReg, curReg.nameZh) +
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
      '<div class="wb-card-title">🗺️ ' + (isExactChap ? ('本章（第 ' + chap + ' 章）聖經地理現場') : '本卷核心聖經地理與 3D 地形背景') + '</div>';

    var trajIds = (atlas.bookTrajectoryMap && atlas.bookTrajectoryMap[String(bookNo)]) || [];
    if (trajIds.length) {
      var trObj = findTrajectory(trajIds[0]);
      if (trObj) {
        html += '<button type="button" class="wb-btn-fullstudy ga-open-traj-btn" data-ga-opentraj="' + esc(trObj.id) + '" style="width:100%;cursor:pointer;margin-bottom:8px;">' +
          '<span>' + esc(trObj.icon) + ' 開啟「' + esc(trObj.shortTitle) + '」' + trObj.totalStops + ' 站完整移動軌跡圖</span>' +
        '</button>';
      }
    }

    ids.slice(0, 2).forEach(function (sid) {
      var sc = findScene(sid);
      if (!sc) return;
      var reg = (dem && dem.regions && dem.regions[sc.regionId]) || null;
      html += '<div class="ga-wb-scene-item">' +
        (reg ? '<div class="ga-wb-thumb-wrap"><img src="' + esc(verUrl(reg.topoMapPath)) + '" alt="' + esc(sc.title) + '" class="ga-wb-thumb" loading="lazy"><span class="ga-wb-elev-tag">3D 地形 · 基準 ' + esc(fmtElev(sc.elevM)) + '</span></div>' : '') +
        '<div class="ga-wb-scene-title">#' + sc.order + ' ' + esc(sc.title) + '</div>' +
        '<div class="ga-wb-scene-sub">' + esc(sc.subtitle) + '</div>' +
        '<p class="wb-text" style="margin-top:6px;"><strong>⛰️ 地形地質：</strong>' + esc(sc.terrainAndGeology.slice(0, 115)) + '…</p>' +
        '<p class="wb-text" style="margin-top:4px;"><strong>🌦️ 氣候水文：</strong>' + esc(sc.climateAndHydrology.slice(0, 110)) + '…</p>' +
        '<p class="wb-text" style="margin-top:4px;"><strong>🔍 地圖解經：</strong>' + esc(sc.strategicAndExegetical.slice(0, 115)) + '…</p>' +
        '<button type="button" class="wb-btn-fullstudy ga-open-atlas-btn" data-ga-openscene="' + esc(sc.id) + '" style="width:100%;cursor:pointer;margin-top:8px;">' +
          '<span>🧊 開啟 3D 立體地形與等高／衛星地圖</span>' +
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
        activeScene = {
          pathCoords: activeLeg.stops.map(function (st) { return [st.lat, st.lon]; })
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
          ? '✋ 左鍵／單指拖曳移動地形 · 右鍵／Shift+拖曳 360°旋轉 · 滾輪／雙指縮放平移 · 方向鍵微移'
          : '🔄 左鍵／單指 360°旋轉 · 右鍵／Shift+拖曳／雙指移動地形 · 滾輪縮放 · 方向鍵微移';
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
      if (preset === 'classic') { state.yaw = -0.56; state.pitch = 0.60; state.zoom = 1.12; }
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
        state.exag = parseFloat(exagSel.value) || 3.0;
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
        state.zoom = Math.max(0.55, Math.min(4.5, state.zoom * f));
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

  /* ---------- 總入口：渲染 #ref/geography 面板並綁定互動 ---------- */
  function renderPanel(container, legacyRoutesAndPlacesHtmlFn, onReRender, onJumpScripture) {
    var atlas = getAtlas();
    var dem = getDem();
    if (!atlas) {
      container.innerHTML = legacyRoutesAndPlacesHtmlFn ? legacyRoutesAndPlacesHtmlFn() : '<p class="placeholder">地理圖集資料載入中...</p>';
      return;
    }

    var navHtml = '<div class="ga-top-subtabs" role="tablist" aria-label="聖經地理子分頁">' +
      '<button type="button" class="ga-subtab-btn' + (state.subTab === 'trajectories' ? ' active' : '') + '" data-ga-subtab="trajectories">👣 六大聖經足跡與移動軌跡</button>' +
      '<button type="button" class="ga-subtab-btn' + (state.subTab === 'scenes' ? ' active' : '') + '" data-ga-subtab="scenes">🧊 創世至啟示 36 大地理場景</button>' +
      '<button type="button" class="ga-subtab-btn' + (state.subTab === 'dem_lab' ? ' active' : '') + '" data-ga-subtab="dem_lab">🏔️ 3D 地形模型實驗室與古地圖</button>' +
      '<button type="button" class="ga-subtab-btn' + (state.subTab === 'framework' ? ' active' : '') + '" data-ga-subtab="framework">🧭 五縱帶・氣候水文・地形剖面</button>' +
      '<button type="button" class="ga-subtab-btn' + (state.subTab === 'routes_places' ? ' active' : '') + '" data-ga-subtab="routes_places">🚩 九大動線示意圖與百處地名百科</button>' +
    '</div>';

    var bodyHtml = '';
    if (state.subTab === 'trajectories') bodyHtml = renderTrajectoriesTabHtml(atlas, dem);
    else if (state.subTab === 'scenes') bodyHtml = renderScenesTabHtml(atlas, dem);
    else if (state.subTab === 'framework') bodyHtml = renderFrameworkTabHtml(atlas, dem);
    else if (state.subTab === 'dem_lab') bodyHtml = renderDemLabTabHtml(dem);
    else bodyHtml = legacyRoutesAndPlacesHtmlFn ? legacyRoutesAndPlacesHtmlFn() : '';

    container.innerHTML = navHtml + bodyHtml;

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

  window.BibliaGeographyAtlas = {
    state: state,
    renderPanel: renderPanel,
    renderWorkbenchGeoCardsHtml: renderWorkbenchGeoCardsHtml,
    selectScene: selectScene,
    selectTrajectory: selectTrajectory
  };
})(window);
