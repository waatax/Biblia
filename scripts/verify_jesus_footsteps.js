#!/usr/bin/env node
/**
 * 驗證《耶穌腳蹤》專欄、四福音和合本紅字索引與 tr_jesus 升級完整性
 * 執行方式：node scripts/verify_jesus_footsteps.js
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'app');

let failures = 0;
function check(cond, msg) {
  if (!cond) {
    console.error('[FAIL]', msg);
    failures++;
  }
}

function loadTextBook(bookNo) {
  const src = fs.readFileSync(path.join(APP, 'data', 'text', 'zh_unv', `${bookNo}.js`), 'utf8');
  let captured = null;
  const ctx = { BIBLIA: { layer: (k, v, n, p) => { captured = p; } } };
  vm.runInNewContext(src, ctx);
  return captured;
}

// 1. 載入 jesus_red_letter.js 與 jesus_footsteps_data.js
const sandbox = { window: {} };
sandbox.window = sandbox;
vm.runInNewContext(fs.readFileSync(path.join(APP, 'data', 'jesus_red_letter.js'), 'utf8'), sandbox);
vm.runInNewContext(fs.readFileSync(path.join(APP, 'data', 'jesus_footsteps_data.js'), 'utf8'), sandbox);
vm.runInNewContext(fs.readFileSync(path.join(APP, 'data', 'jesus_footsteps_renderer.js'), 'utf8'), sandbox);

const RL = sandbox.BIBLIA_JESUS_RED_LETTER;
const JF = sandbox.BIBLIA_JESUS_FOOTSTEPS;
const JFR = sandbox.BibliaJesusFootsteps;

check(!!RL && !!RL.spans, 'BIBLIA_JESUS_RED_LETTER 載入失敗');
check(!!JF && Array.isArray(JF.chapters), 'BIBLIA_JESUS_FOOTSTEPS 載入失敗');
check(!!JFR && typeof JFR.renderPanel === 'function', 'BibliaJesusFootsteps 渲染器載入失敗');

// 2. 逐節驗證四福音紅字索引邊界與完整性
let totalRedVerses = 0;
let totalRedChars = 0;
for (const bno of [40, 41, 42, 43]) {
  const book = loadTextBook(bno);
  const spMap = RL.spans[String(bno)];
  check(!!spMap, `缺少書卷 ${bno} 紅字索引`);
  let bRed = 0;
  for (const [k, sp] of Object.entries(spMap)) {
    const [cStr, vStr] = k.split(':');
    const ci = parseInt(cStr, 10) - 1;
    const vi = parseInt(vStr, 10) - 1;
    const txt = book.t[ci] && book.t[ci][vi];
    check(typeof txt === 'string' && txt.length > 0, `紅字索引 ${bno} ${k} 對應經文為空`);
    if (sp === 1) {
      totalRedChars += txt.length;
    } else {
      check(Array.isArray(sp) && sp.length > 0, `紅字索引 ${bno} ${k} span 格式錯誤`);
      let prevEnd = -1;
      for (const pair of sp) {
        check(Array.isArray(pair) && pair.length === 2, `紅字索引 ${bno} ${k} pair 長度錯誤`);
        const [s, e] = pair;
        check(s >= 0 && e > s && e <= txt.length && s >= prevEnd, `紅字索引 ${bno} ${k} 區間越界 [${s},${e}] len=${txt.length}`);
        totalRedChars += (e - s);
        prevEnd = e;
      }
    }
    bRed++;
  }
  totalRedVerses += bRed;
  check(bRed === RL.stats[String(bno)].redVerses, `書卷 ${bno} 紅字節數統計不符: ${bRed}`);
}
check(totalRedVerses >= 1900, `四福音紅字總節數過低: ${totalRedVerses}`);
console.log(`✓ 四福音和合本紅字索引通過邊界檢查：共 ${totalRedVerses} 節 / ${totalRedChars.toLocaleString()} 字`);

// 3. 驗證 12 章資料結構、神蹟、比喻、舊約出處、平行比較、度量衡
check(JF.chapters.length === 12, `預期 12 章，實際 ${JF.chapters.length}`);
let totalEvents = 0;
const seenSeq = new Set();
for (let i = 0; i < JF.chapters.length; i++) {
  const ch = JF.chapters[i];
  check(ch.num === i + 1, `章號錯誤: ${ch.num}`);
  check(ch.geoLegIdx >= 0 && ch.geoLegIdx <= 7, `第 ${ch.num} 章 geoLegIdx 超界: ${ch.geoLegIdx}`);
  check(Array.isArray(ch.keyRedSayings) && ch.keyRedSayings.length >= (ch.num === 1 ? 1 : 2), `第 ${ch.num} 章核心紅字聖言不足`);
  check(ch.geoCultureContext && ch.geoCultureContext.topography && ch.geoCultureContext.politicsAndSociety && ch.geoCultureContext.dailyLifeAndCustoms, `第 ${ch.num} 章缺少地理人文三欄`);
  check(Array.isArray(ch.events) && ch.events.length >= 3, `第 ${ch.num} 章事件數不足`);
  for (const ev of ch.events) {
    check(!seenSeq.has(ev.seq), `事件序號重複: ${ev.seq}`);
    seenSeq.add(ev.seq);
    check(ev.gospels && (ev.gospels.matt || ev.gospels.mark || ev.gospels.luke || ev.gospels.john), `事件 ${ev.id} 缺少四福音出處`);
    for (const rq of (ev.redQuotes || [])) {
      check(rq.text && rq.text.length > 0 && rq.redSpans, `事件 ${ev.id} 紅字引文缺漏: ${rq.ref}`);
    }
    totalEvents++;
  }
}
check(totalEvents >= 60, `總事件群不足: ${totalEvents}`);
check((JF.measuresAndCurrencies || []).length >= 22, `度量衡貨幣數量不足: ${(JF.measuresAndCurrencies || []).length}`);
check((JF.calculatorScenarios || []).length >= 10, `換算工坊情境不足`);
check((JF.parallelComparisons || []).length >= 20, `四福音平行比較不足: ${(JF.parallelComparisons || []).length}`);
check((JF.otFulfillments || []).length >= 45, `舊約連結出處不足: ${(JF.otFulfillments || []).length}`);
check((JF.redLetterCollections || []).length >= 7, `紅字主題精粹不足`);
check((JF.firstCenturyWorld && JF.firstCenturyWorld.miracles || []).length >= 35, `神蹟表不足 35 件`);
check((JF.firstCenturyWorld && JF.firstCenturyWorld.parables || []).length >= 35, `比喻表不足 35 則`);
check((JF.firstCenturyWorld && JF.firstCenturyWorld.sevenIAm || []).length === 7, `七大我是必須為 7 則`);
console.log(`✓ 《耶穌腳蹤》結構檢查通過：12 章 / ${totalEvents} 事件群 / ${JF.otFulfillments.length} 舊約出處 / ${JF.parallelComparisons.length} 平行比較 / ${JF.measuresAndCurrencies.length} 度量衡 / ${JF.firstCenturyWorld.miracles.length} 神蹟 / ${JF.firstCenturyWorld.parables.length} 比喻`);

// 4. 模擬 DOM 測試所有 7 大子分頁與全部 12 章渲染（零例外、零 undefined）
function makeDummyContainer() {
  return {
    innerHTML: '',
    querySelectorAll: () => [],
    querySelector: () => null
  };
}
const subTabs = ['chapters', 'red_letter', 'harmony', 'measures', 'ot_links', 'world', 'teachings'];
for (const tab of subTabs) {
  JFR.applyRoute(tab);
  const c = makeDummyContainer();
  JFR.renderPanel(c, () => {}, () => {}, () => {}, () => {});
  check(c.innerHTML.length > 500, `分頁 ${tab} 渲染內容過短 (${c.innerHTML.length})`);
  check(!c.innerHTML.includes('undefined'), `分頁 ${tab} 渲染出現 undefined 字串`);
  check(!c.innerHTML.includes('NaN'), `分頁 ${tab} 渲染出現 NaN 字串`);
}
for (let ch = 1; ch <= 12; ch++) {
  JFR.applyRoute('ch_' + ch);
  const c = makeDummyContainer();
  JFR.renderPanel(c, () => {}, () => {}, () => {}, () => {});
  check(c.innerHTML.includes(`第 ${ch} 章`), `第 ${ch} 章渲染標題遺失`);
  check(c.innerHTML.includes('jesus-red-letter'), `第 ${ch} 章未呈現紅字聖言`);
  check(!c.innerHTML.includes('undefined'), `第 ${ch} 章渲染出現 undefined`);
}
// 測試 teachings 三個子分頁（miracles / parables / iam）
JFR.state.subTab = 'teachings';
for (const ts of ['miracles', 'parables', 'iam']) {
  JFR.state.teachSub = ts;
  const c = makeDummyContainer();
  JFR.renderPanel(c, () => {}, () => {}, () => {}, () => {});
  check(c.innerHTML.length > 500 && !c.innerHTML.includes('undefined'), `teachings/${ts} 渲染異常`);
}
console.log('✓ 7 大子分頁 × 12 章 × 3 教導子頁 DOM 渲染模擬全數通過（0 undefined / 0 NaN）');

// 5. 檢查 index.html / reader.js / sw.js / style.css 接線與 v59 快取一致
const indexHtml = fs.readFileSync(path.join(APP, 'index.html'), 'utf8');
const readerJs = fs.readFileSync(path.join(APP, 'reader.js'), 'utf8');
const swJs = fs.readFileSync(path.join(APP, 'sw.js'), 'utf8');
const styleCss = fs.readFileSync(path.join(APP, 'style.css'), 'utf8');

check(indexHtml.includes('data-reftab="jesus_footsteps"'), 'index.html 缺少 jesus_footsteps 分頁鈕');
check(indexHtml.includes('id="refPanelJesusFootsteps"'), 'index.html 缺少 refPanelJesusFootsteps 容器');
check(indexHtml.includes('id="aaRedLetterSwitch"'), 'index.html 缺少 aaRedLetterSwitch 紅字開關');
check(!indexHtml.includes('?v=58'), 'index.html 仍殘留 ?v=58');
check(readerJs.includes('JESUS_SCRIPTS'), 'reader.js 缺少 JESUS_SCRIPTS');
check(readerJs.includes('renderRefPanelJesusFootsteps'), 'reader.js 缺少 renderRefPanelJesusFootsteps');
check(readerJs.includes('loadBook: loadBook'), 'reader.js 未公開 export loadBook');
check(readerJs.includes('jesus-red-letter'), 'reader.js 主閱讀器未接線 jesus-red-letter');
check(!readerJs.includes('?v=58'), 'reader.js 仍殘留 ?v=58');
check(swJs.includes("biblia-shell-v59") && swJs.includes("ASSET_V = '59'"), 'sw.js 未升級至 v59');
check(swJs.includes('./data/jesus_red_letter.js') && swJs.includes('./data/jesus_footsteps_data.js') && swJs.includes('./data/jesus_footsteps_renderer.js'), 'sw.js VERSIONED 缺少耶穌腳蹤三檔');
check((styleCss.match(/--jesus-red:/g) || []).length === 5, `style.css 應於 5 大主題皆定義 --jesus-red，實際 ${(styleCss.match(/--jesus-red:/g) || []).length}`);

// 檢查地理圖集 tr_jesus 升級至 8 階段 / 63 站
const atlasCtx = { window: {} };
atlasCtx.window = atlasCtx;
vm.runInNewContext(fs.readFileSync(path.join(APP, 'data', 'bible_geography_atlas.js'), 'utf8'), atlasCtx);
const trJesus = (atlasCtx.BIBLIA_GEOGRAPHY_ATLAS.trajectories || []).find(t => t.id === 'tr_jesus');
check(!!trJesus && trJesus.legs.length === 8 && trJesus.totalStops === 63, `tr_jesus 預期 8 階段 / 63 站，實際 ${trJesus ? trJesus.legs.length + '/' + trJesus.totalStops : 'missing'}`);
check(Array.isArray(trJesus.passoverAnchors) && trJesus.passoverAnchors.length === 8, 'tr_jesus 缺少 8 個時間軸錨點');
console.log(`✓ 全站接線、v59 快取一致與 tr_jesus（${trJesus.legs.length} 期・${trJesus.totalStops} 站）驗證通過`);

if (failures > 0) {
  console.error(`\nFAILED with ${failures} error(s).`);
  process.exit(1);
}
console.log('\nALL JESUS FOOTSTEPS & RED-LETTER CHECKS PASSED ✓');
