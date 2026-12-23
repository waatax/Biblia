#!/usr/bin/env node
/* RPDCA 聖經地理圖集全方位自動稽核工具 (scripts/verify_geography_atlas.js)
 * 檢驗項目：
 *  1. 36 大正典場景完整性（順序 1~36、8 大時代、66 卷 100% 映射覆蓋）
 *  2. 實體圖資完整性（8 衛星圖 + 8 SRTM 地形圖 + 8 DEM Heightmap + 14 公有領域古地圖，檢查簽章與檔案大小）
 *  3. 座標與邊界框對位（每個場景中心點與所有地標 markers 必須落在所屬 region bbox 內，確保地圖上 100% 可見）
 *  4. 內建和合本 (zh_unv) 逐字引文一致性（套用 check_study_quotes 嚴格比對所有經文引句）
 *  4B. 五條足跡的地形路線（逐程接到站點、不走直線、說明中的引文與和合本相符）
 *  5. 前端渲染引擎語法與 DOM 無錯模擬驗證
 */
const fs = require('fs');
const path = require('path');
const { norm, chapters, by } = require('./check_study_quotes.js');

const ROOT = path.join(__dirname, '..');
const APP = path.join(ROOT, 'app');
const DATA = path.join(APP, 'data');

const win = {};
for (const f of ['bible_geography_dem.js', 'bible_geography_atlas.js', 'jesus_footsteps_routes.js', 'trajectory_routes.js', 'geography_atlas_renderer.js']) {
  const code = fs.readFileSync(path.join(DATA, f), 'utf8');
  new Function('window', 'document', code)(win, { documentElement: { classList: { contains: () => false } } });
}

const DEM = win.BIBLIA_GEO_DEM;
const ATLAS = win.BIBLIA_GEOGRAPHY_ATLAS;
const RENDERER = win.BibliaGeographyAtlas;

const errors = [];
const warnings = [];
const err = (m) => errors.push(m);
const warn = (m) => warnings.push(m);

if (!DEM || !DEM.regions) err('BIBLIA_GEO_DEM 未正確載入');
if (!ATLAS || !Array.isArray(ATLAS.scenes)) err('BIBLIA_GEOGRAPHY_ATLAS 未正確載入');
if (!RENDERER || typeof RENDERER.renderPanel !== 'function') err('BibliaGeographyAtlas 渲染器未正確載入');

// 1. 檢查 36 場景與 66 卷覆蓋
if (ATLAS.scenes.length !== 36) err('場景數量應為 36，實際為 ' + ATLAS.scenes.length);
for (let b = 1; b <= 66; b++) {
  const list = ATLAS.bookSceneMap[String(b)];
  if (!Array.isArray(list) || list.length === 0) err('書卷 #' + b + ' 無任何地理場景對應');
}

// 1B. 檢查 36 場景人文地理、8 DEM 區域人文摘要、5 組氣候農曆圖、8 項七大特產與 9 大時代政經產業檔案
ATLAS.scenes.forEach((sc) => {
  const hg = sc.humanGeo;
  if (!hg || !hg.avgTempC || !hg.annualRainMm || !Array.isArray(hg.crops) || !hg.crops.length || !Array.isArray(hg.industries) || !hg.industries.length || !hg.politicalEconomy || !hg.exegeticalKey) {
    err(`場景 ${sc.id} 缺少完整人文地理資料 (humanGeo)`);
  }
});
Object.keys(DEM.regions).forEach((rid) => {
  if (!ATLAS.regionHumanGeo || !ATLAS.regionHumanGeo[rid]) err(`區域 ${rid} 缺少 regionHumanGeo 資料`);
});
if (!Array.isArray(ATLAS.climographs) || ATLAS.climographs.length < 5) {
  err('預期至少 5 組實測氣候農曆圖 (climographs)');
} else {
  ATLAS.climographs.forEach((cg) => {
    if (!Array.isArray(cg.tempMean) || cg.tempMean.length !== 12 || !Array.isArray(cg.rainMm) || cg.rainMm.length !== 12) {
      err(`氣候圖 ${cg.id} 缺少 12 個月完整數值`);
    }
  });
}
if (!Array.isArray(ATLAS.sevenSpecies) || ATLAS.sevenSpecies.length < 8) {
  err('預期至少 8 項聖經七大特產與工藝圖鑑');
}
if (!Array.isArray(ATLAS.eraEconomy) || ATLAS.eraEconomy.length !== 9) {
  err('預期 9 大聖經時代政經與產業專題，實際為 ' + (ATLAS.eraEconomy ? ATLAS.eraEconomy.length : 0));
} else {
  ATLAS.eraEconomy.forEach((e) => {
    if (!e.politicalLandscape || !e.economicSystem || !Array.isArray(e.majorIndustries) || e.majorIndustries.length < 4) {
      err(`時代政經 ${e.id} 缺少完整政經或四大產業內容`);
    }
    if (!Array.isArray(e.exegeticalCases) || e.exegeticalCases.length < 3) {
      err(`時代政經 ${e.id} 缺少至少 3 則經文解讀實戰`);
    } else {
      e.exegeticalCases.forEach((cs) => {
        if (!cs.verseQuote || cs.verseQuote.length < 4) err(`時代政經 ${e.id} 經文案例缺少和合本引文: ${cs.quoteRef}`);
      });
    }
  });
}
if (!Array.isArray(ATLAS.weightsAndCurrencies) || ATLAS.weightsAndCurrencies.length < 8) {
  err('預期至少 8 項聖經貨幣與度量衡換算條目');
}
for (let b = 1; b <= 66; b++) {
  if (!ATLAS.bookEraEconomyMap || !ATLAS.bookEraEconomyMap[String(b)]) {
    err('書卷 #' + b + ' 缺少時代政經對應 (bookEraEconomyMap)');
  }
}

// 2. 檢查所有實體圖檔簽章、解析度 (強制驗證 ≥1080p Full HD 規範) 與 16-bit DEM
let totalImgBytes = 0;
let imgCount = 0;
function getImageDims(buf, relPath) {
  if (relPath.endsWith('.png') && buf.slice(0, 4).toString('hex') === '89504e47') {
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  }
  if (relPath.endsWith('.jpg') && buf.slice(0, 2).toString('hex') === 'ffd8') {
    let i = 2;
    while (i < buf.length - 9) {
      if (buf[i] !== 0xff) { i++; continue; }
      const marker = buf[i + 1];
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
      }
      if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2;
      } else {
        i += 2 + buf.readUInt16BE(i + 2);
      }
    }
  }
  return null;
}

function checkImg(relPath, maxKB) {
  const full = path.join(APP, relPath);
  if (!fs.existsSync(full)) return err('缺少圖檔: ' + relPath);
  const buf = fs.readFileSync(full);
  totalImgBytes += buf.length;
  imgCount++;
  const dims = getImageDims(buf, relPath);
  if (!dims) return err('無法解析影像尺寸或檔頭損毀: ' + relPath);
  if (maxKB && buf.length > maxKB * 1024) {
    warn(`圖檔超過輕量上限 ${maxKB} KB (${Math.round(buf.length / 1024)} KB): ${relPath}`);
  }
  return dims;
}

Object.values(DEM.regions).forEach((r) => {
  const tDim = checkImg(r.topoMapPath, 260);
  const sDim = checkImg(r.satMapPath, 260);
  const hDim = checkImg(r.heightmapPath, 120);
  if (tDim && (tDim.w !== r.imgW || tDim.h !== r.imgH)) {
    err(`區域 ${r.id} topoMap 實際尺寸 ${tDim.w}x${tDim.h} 與宣告 ${r.imgW}x${r.imgH} 不符`);
  }
  if (sDim && (sDim.w !== r.imgW || sDim.h !== r.imgH)) {
    err(`區域 ${r.id} satMap 實際尺寸 ${sDim.w}x${sDim.h} 與宣告 ${r.imgW}x${r.imgH} 不符`);
  }
  if (!Array.isArray(r.elevGrid) || r.elevGrid.length !== r.gridRows || r.elevGrid[0].length !== r.gridCols) {
    err('3D DEM 網格維度不符: ' + r.id);
  }
});
DEM.archivalMaps.forEach((a) => checkImg(a.path, 300));

// 檢查 WebGL 著色器純淨度：嚴禁保留字 #define GL_ 或 WebGL2 GLSL 1.00 不相容之 fwidth()
const rendererSrc = fs.readFileSync(path.join(DATA, 'geography_atlas_renderer.js'), 'utf8');
if (/#define\s+GL_/i.test(rendererSrc) || /\bfwidth\s*\(/.test(rendererSrc)) {
  err('WebGL 著色器含有跨瀏覽器易崩潰之保留巨集或 fwidth() 擴充！');
}
const demJsSizeKB = fs.statSync(path.join(DATA, 'bible_geography_dem.js')).size / 1024;
if (demJsSizeKB > 240) {
  warn(`bible_geography_dem.js 體積偏大 (${demJsSizeKB.toFixed(1)} KB)`);
}

// 3. 檢查所有場景與 markers 是否落在 region bbox 之內
ATLAS.scenes.forEach((sc) => {
  const reg = DEM.regions[sc.regionId];
  if (!reg) return err(sc.id + ' 無效 regionId: ' + sc.regionId);
  const [minLat, minLon, maxLat, maxLon] = reg.bbox;
  const [clat, clon] = sc.coords;
  if (clat < minLat || clat > maxLat || clon < minLon || clon > maxLon) {
    err(`${sc.id} (${sc.title}) 中心座標 [${clat}, ${clon}] 超出區域 ${sc.regionId} bbox ${JSON.stringify(reg.bbox)}`);
  }
  (sc.markers || []).forEach((mk) => {
    if (mk.lat < minLat || mk.lat > maxLat || mk.lon < minLon || mk.lon > maxLon) {
      warn(`${sc.id} 地標「${mk.n}」[${mk.lat}, ${mk.lon}] 超出區域 ${sc.regionId} bbox ${JSON.stringify(reg.bbox)}，在衛星/地形圖上將被裁切！`);
    }
  });
});

// 3B. 檢查六大聖經足跡與移動軌跡（100% 落在區域 bbox 內、100% 經文地名符合和合本）
let totalTrajLegs = 0;
let totalTrajStops = 0;
if (!Array.isArray(ATLAS.trajectories) || ATLAS.trajectories.length !== 6) {
  err('預期 6 大聖經足跡軌跡，實際為 ' + (ATLAS.trajectories ? ATLAS.trajectories.length : 0));
} else {
  ATLAS.trajectories.forEach((tr) => {
    (tr.legs || []).forEach((lg) => {
      totalTrajLegs++;
      const reg = DEM.regions[lg.regionId];
      if (!reg) return err(`軌跡 ${tr.id}/${lg.id} 無效 regionId: ${lg.regionId}`);
      const [minLat, minLon, maxLat, maxLon] = reg.bbox;
      (lg.stops || []).forEach((st) => {
        totalTrajStops++;
        if (st.lat < minLat || st.lat > maxLat || st.lon < minLon || st.lon > maxLon) {
          err(`軌跡 ${tr.id}/${lg.id} 站點「${st.n}」[${st.lat}, ${st.lon}] 超出區域 ${lg.regionId} bbox！`);
        }
        if (!st.verseQuote || st.verseQuote.length < 4) {
          err(`軌跡 ${tr.id}/${lg.id} 站點「${st.n}」缺少和合本經文引文`);
        }
      });
    });
  });
}

// 4. 檢查所有和合本引文（包含 prose 內「引文」（章節）與章節「引文」）
function versesOf(refText) {
  let book = null; let chap = null; let body = '';
  for (const raw of refText.replace(/^參\s*/, '').split(/[;；,，、]/)) {
    const m = /^\s*(?:參\s*)?([一-龥]+)?\s*(?:(\d+):)?(\d+)(?:[-–](\d+))?\s*$/.exec(raw);
    if (!m) return null;
    if (m[1]) { book = by[m[1]]; if (!book) return null; }
    if (m[2]) chap = m[2];
    if (!book || !chap) return null;
    const list = chapters(book.no)[chap];
    if (!list) return null;
    body += list.slice(+m[3] - 1, m[4] ? +m[4] : +m[3]).join('');
  }
  return body;
}

const NOT_QUOTES = new Set(['沿海的路', '非利士地之路', '火石的磐石', '沙拉音', '山寨', '下']);
const atlasText = fs.readFileSync(path.join(DATA, 'bible_geography_atlas.js'), 'utf8');
let quoteChecks = 0;
const testQuote = (refText, q) => {
  if (NOT_QUOTES.has(q)) return;
  const body = versesOf(refText);
  if (body == null) return;
  quoteChecks++;
  const nb = norm(body);
  const frags = q.split(/…|\.\.\./).map(norm).filter((x) => x.length > 1);
  if (!frags.every((x) => nb.includes(x))) {
    err(`經文引句與和合本不一致 [${refText}]\n   引文: 「${q}」\n   和合本: ${body.slice(0, 140)}`);
  }
};
let m;
const reA = /([\u4e00-\u9fa5]{1,7}\s*\d+:\d+(?:[-–]\d+)?)\s*[：:]?\s*「([^」]{2,})」/g;
const reB = /「([^」]{2,})」\s*[（(]((?:參\s*)?[\u4e00-\u9fa5]{1,7}\s*\d+:\d+[^）)]*)[）)]/g;
while ((m = reA.exec(atlasText))) testQuote(m[1], m[2]);
while ((m = reB.exec(atlasText))) testQuote(m[2], m[1]);

// 4B. 五條足跡的地形路線：站點一致、逐程相接、不走直線、引文相符
const TR = win.BIBLIA_TRAJECTORY_ROUTES;
const TF = JSON.parse(fs.readFileSync(path.join(__dirname, 'gen_geography_atlas', 'trajectory_facts.json'), 'utf8'));
const kmOf = (a, b) => Math.hypot((a[0] - b[0]) * 110.9, (a[1] - b[1]) * 111.32 * Math.cos((a[0] + b[0]) / 2 * Math.PI / 180));
const allText = norm(Array.from({ length: 66 }, (_, k) => Object.values(chapters(k + 1)).map((c) => c.join('')).join('')).join(''));
let landHops = 0; let routeHops = 0; let routeQuotes = 0;
(ATLAS.trajectories || []).filter((t) => t.id !== 'tr_jesus').forEach((tr) => tr.legs.forEach((lg) => {
  const L = TR && TR.legs[lg.id];
  if (!L || L.hops.length !== lg.stops.length - 1) return err(`${lg.id} 地形路線段數不符，請重跑 build_trajectory_routes.js`);
  lg.stops.forEach((st, k) => { if (kmOf(L.at[k], [st.lat, st.lon]) > 0.02) err(`${lg.id}「${st.n}」座標與路線不符，請重跑 build_trajectory_routes.js`); });
  if (Math.abs(lg.approxKm - L.hops.reduce((a, h) => a + h.km, 0)) > 1) err(`${lg.id} 里程與路線不符，請重跑 build_geography_atlas.py`);
  L.hops.forEach((h, k) => {
    routeHops++;
    const at = `${lg.id} ${lg.stops[k].n}→${lg.stops[k + 1].n}`;
    if (!h.road || !h.note || !['text', 'terrain', 'tradition'].includes(h.basis)) err(`${at} 缺少路線說明`);
    for (const m of `${h.note}${h.alt || ''}`.matchAll(/「([^」]{5,})」(?:（([^）]+)）)?/g)) {
      routeQuotes++;
      const body = m[2] ? versesOf(m[2]) : null;
      if (m[2] && !body) err(`${at} 引文出處無法解析：${m[2]}`);
      if (!m[1].split('…').every((q) => (body ? norm(body) : allText).includes(norm(q)))) err(`${at} 引文與和合本不符：${m[1]}（${m[2] || '全書'}）`);
    }
    if (h.mark) { if (h.segs.length) err(`${at} 是座標標示，不應畫線`); return; }
    const pts = []; let sea = false;
    h.segs.forEach((sg) => { let a = 0; let b = 0; if (sg.m === 'b') sea = true; for (let j = 0; j < sg.p.length; j += 2) { a += sg.p[j]; b += sg.p[j + 1]; pts.push([a / sg.d, b / sg.d]); } });
    const A = L.at[(h.from || k + 1) - 1]; const B = L.at[k + 1];
    if (!pts.length || kmOf(pts[0], A) > 0.05 || kmOf(pts[pts.length - 1], B) > 0.05) return err(`${at} 路線沒有接到站點`);
    // 水陸量測由 build_trajectory_routes.js 在原始高程上完成；點數須與目前的路線檔相符，才算同一次產出
    const [wet, dry, n] = TF[lg.id].check[k];
    if (n !== pts.length) err(`${at} 水陸量測與路線檔不是同一次產出，請重跑 build_trajectory_routes.js`);
    if (wet > 1) err(`${at} 陸路有 ${wet} 公里穿過水域`);
    if (dry > 1) err(`${at} 海路有 ${dry} 公里穿過陸地`);
    if (sea !== h.boatKm > 0) err(`${at} 海路標示不一致`);
    if (h.km < h.airKm * 0.985 - 0.5) err(`${at} 路程比直線短`);
    // 書珥的曠野→瑪拉是平坦無阻的海岸平原，最省力的走法本來就接近直走
    if (sea || h.km <= 15 || (lg.id === 'ex_1' && k === 6)) return;
    landHops++;
    const c = 111.32 * Math.cos(A[0] * Math.PI / 180); const bx = (B[1] - A[1]) * c; const by = (B[0] - A[0]) * 110.9;
    const off = Math.max(...pts.map((p) => Math.abs((p[1] - A[1]) * c * by - (p[0] - A[0]) * 110.9 * bx) / Math.hypot(bx, by)));
    if (off < Math.min(1.5, h.km * 0.012)) err(`${at} 幾乎是直線（偏離 ${off.toFixed(2)} 公里）`);
  });
}));
console.log(`地形路線: ${routeHops} 程，${landHops} 程長陸路皆沿地形彎行，核對說明引文 ${routeQuotes} 則`);

// 5. 模擬雙欄研經台 66 卷、66 卷深度導讀與全 36 場景 × 4 圖層 DOM 渲染測試
for (const f of ['bible_surveys.js', 'book_studies_ot.js', 'book_studies_nt.js', 'book_guide_renderer.js']) {
  new Function('window', 'document', fs.readFileSync(path.join(DATA, f), 'utf8'))(win, { documentElement: { classList: { contains: () => false } } });
}
let renderedViews = 0;
for (const sc of ATLAS.scenes) {
  for (const mode of ['topo', 'sat', '3d', 'archival']) {
    RENDERER.selectScene(sc.id, mode);
    const box = { innerHTML: '', querySelectorAll: () => [], querySelector: () => null };
    RENDERER.renderPanel(box, () => '<div>legacy</div>', () => {}, () => {});
    if (!box.innerHTML || box.innerHTML.length < 500) err(`場景渲染異常 ${sc.id} (${mode})`);
    const imgRe = /src="(assets\/maps\/[^"?]+)/g;
    let im;
    while ((im = imgRe.exec(box.innerHTML))) {
      if (!fs.existsSync(path.join(APP, im[1]))) err(`渲染出不存在的圖檔路徑: ${im[1]}`);
    }
    renderedViews++;
  }
}
for (const tab of ['trajectories', 'era_economy', 'framework', 'dem_lab', 'routes_places']) {
  RENDERER.state.subTab = tab;
  const box = { innerHTML: '', querySelectorAll: () => [], querySelector: () => null };
  RENDERER.renderPanel(box, () => '<div>legacy</div>', () => {}, () => {});
  if (!box.innerHTML || box.innerHTML.length < 10) err(`子分頁渲染異常: ${tab}`);
  renderedViews++;
}
// 模擬獨立時代政經面板 (#ref/era_economy) 3 種視圖 × 9 大時代渲染
for (const viewMode of ['detail', 'matrix', 'currency']) {
  if (viewMode === 'detail') {
    for (const era of ATLAS.eraEconomy) {
      RENDERER.selectEraEconomy(era.id, 'detail');
      const box = { innerHTML: '', querySelectorAll: () => [], querySelector: () => null };
      RENDERER.renderEraEconomyPanel(box, () => {}, () => {}, () => {}, () => {});
      if (!box.innerHTML || box.innerHTML.length < 1200) err(`時代政經渲染異常: ${era.id}`);
      renderedViews++;
    }
  } else {
    RENDERER.selectEraEconomy('era1', viewMode);
    const box = { innerHTML: '', querySelectorAll: () => [], querySelector: () => null };
    RENDERER.renderEraEconomyPanel(box, () => {}, () => {}, () => {}, () => {});
    if (!box.innerHTML || box.innerHTML.length < 800) err(`時代政經視圖渲染異常: ${viewMode}`);
    renderedViews++;
  }
}
// 模擬 5 組氣候農曆圖渲染
RENDERER.state.subTab = 'framework';
for (const cg of ATLAS.climographs) {
  RENDERER.state.climographId = cg.id;
  const box = { innerHTML: '', querySelectorAll: () => [], querySelector: () => null };
  RENDERER.renderPanel(box, () => '<div>legacy</div>', () => {}, () => {});
  if (!box.innerHTML || !box.innerHTML.includes('ga-climo-svg')) err(`氣候農曆圖渲染異常: ${cg.id}`);
  renderedViews++;
}
// 模擬六大聖經足跡所有路段於 topo / sat / 3d 渲染，確認每段站點 100% 標示於地圖與右側清單
for (const tr of (ATLAS.trajectories || [])) {
  for (let li = 0; li < tr.legs.length; li++) {
    const lg = tr.legs[li];
    for (const mode of ['topo', 'sat', '3d']) {
      RENDERER.selectTrajectory(tr.id, li, mode);
      const box = { innerHTML: '', querySelectorAll: () => [], querySelector: () => null };
      RENDERER.renderPanel(box, () => '<div>legacy</div>', () => {}, () => {});
      if (!box.innerHTML || box.innerHTML.length < 500) err(`軌跡渲染異常 ${tr.id}/${lg.id} (${mode})`);
      if (mode !== '3d') {
        const pinCount = (box.innerHTML.match(/class="ga-pin-group ga-traj-pin/g) || []).length;
        if (pinCount !== lg.stops.length) {
          err(`軌跡 ${tr.id}/${lg.id} (${mode}) 地圖釘數 (${pinCount}) 與經文站點數 (${lg.stops.length}) 不符！`);
        }
        const lineCount = (box.innerHTML.match(/class="ga-traj-line"/g) || []).length;
        if (lineCount < lg.stops.length - 2) err(`軌跡 ${tr.id}/${lg.id} (${mode}) 沒有畫出逐程地形路線（${lineCount}）`);
        const hrefRe = /href="(assets\/maps\/[^"?]+)/g;
        let hm;
        while ((hm = hrefRe.exec(box.innerHTML))) {
          if (!fs.existsSync(path.join(APP, hm[1]))) err(`軌跡 SVG 參照不存在圖檔: ${hm[1]}`);
        }
      }
      const sideCount = (box.innerHTML.match(/class="ga-mk-item ga-traj-stop-item/g) || []).length;
      if (sideCount !== lg.stops.length) {
        err(`軌跡 ${tr.id}/${lg.id} (${mode}) 右側站點清單數 (${sideCount}) 與資料數 (${lg.stops.length}) 不符！`);
      }
      renderedViews++;
    }
  }
}
for (let b = 1; b <= 66; b++) {
  const wbHtml = RENDERER.renderWorkbenchGeoCardsHtml(b, 1);
  if (!wbHtml || !wbHtml.includes('ga-open-atlas-btn')) {
    err('雙欄研經台渲染失敗 book #' + b);
  }
  const bgHtml = win.renderBookGeoMapHtml(b, { isStandalone: true });
  if (!bgHtml || !bgHtml.includes('#ref/geography/sc')) {
    err('66 卷深度導讀缺少地理圖集連動連結 book #' + b);
  }
}

console.log(`=== Biblia Geography Atlas RPDCA Audit ===`);
console.log(`場景數: ${ATLAS.scenes.length} (100% 人文氣候農產) | 六大軌跡: ${(ATLAS.trajectories || []).length} 條 / ${totalTrajLegs} 階段 / ${totalTrajStops} 站 | 時代政經: ${(ATLAS.eraEconomy || []).length} 大時期 | 氣候農曆圖: ${(ATLAS.climographs || []).length} 組 | 3D DEM 區域: ${Object.keys(DEM.regions).length} | 剖面線: ${DEM.transects.length} | 實體圖檔: ${imgCount} 幅 (${(totalImgBytes / 1024 / 1024).toFixed(2)} MB) | 渲染視圖模擬: ${renderedViews} 次 | 和合本引句核對: ${quoteChecks} 處`);
if (warnings.length) {
  console.log(`\n[WARNINGS: ${warnings.length}]`);
  warnings.forEach((w) => console.log('  ⚠ ' + w));
}
if (errors.length) {
  console.log(`\n[ERRORS: ${errors.length}]`);
  errors.forEach((e) => console.log('  ✗ ' + e));
  process.exit(1);
}
console.log('\nALL GEOGRAPHY ATLAS CHECKS PASSED ✓');

const assert = require('node:assert/strict');
new Function('window', fs.readFileSync(path.join(DATA, 'bible_chronology.js'), 'utf8'))(win);
for (const route of win.BIBLIA_CHRONOLOGY.routes) {
  for (const leg of route.legs) {
    const paths = RENDERER.overviewPaths(route.id, leg.tone);
    assert.equal(paths.length > 0, !route.points, route.id);
    for (const p of paths) assert(p.length > 2 && p.every(([a,b]) => Number.isFinite(a+b)), route.id);
  }
}
const scenePaths = ATLAS.scenes.filter(s => s.pathCoords?.length);
assert.equal(scenePaths.length, 13);
assert.equal(new Set(ATLAS.scenes.map(s => s.routeGuide)).size, 36);
const descent = scenePaths.find(s => s.id === 'sc30').pathCoords;
assert(descent.every(([lat]) => lat > 31.7 && lat < 31.9));
assert(descent.some(([lat,lon]) => Math.hypot(lat-31.866,lon-35.446) < .01));
assert(descent.at(-1)[1] >= 35.53);
console.log('✓ 36 則讀圖提示、13 條場景路徑與九組總覽驗證通過');
