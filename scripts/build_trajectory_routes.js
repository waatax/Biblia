#!/usr/bin/env node
'use strict';
/**
 * 地理圖集足跡的地形路線計算（出埃及、約書亞、以利亞、尼希米、保羅） (scripts/build_trajectory_routes.js)
 *
 * 與《耶穌腳蹤》的 build_footsteps_routes.js 用同一套方法，範圍較大，所以分成幾塊不同精細度的高程格網：
 *   陸路  在古道節點之間，以 Tobler 步行速度找最省力的走法，湖海不可步行
 *   海路  只走水面，並與海岸保持距離；港口今日已淤成陸地時，最後幾公里會伸進岸上
 *
 * 用法：PYTHONUTF8=1 python scripts/fetch_footsteps_terrain.py <暫存資料夾> trajectories
 *       node scripts/build_trajectory_routes.js <暫存資料夾> [--only=levant,aegean]   只重算指定格網，其餘沿用上次結果
 * 產出：app/data/trajectory_routes.js、scripts/gen_geography_atlas/trajectory_facts.json
 * 之後請重跑 scripts/build_geography_atlas.py（公里數與站點海拔取自 trajectory_facts.json）
 */
const fs = require('fs');
const path = require('path');
const { execFileSync, spawn } = require('child_process');
const { G, LEGS } = require('./gen_geography_atlas/trajectory_routes.js');

const ROOT = path.resolve(__dirname, '..');
const TDIR = process.argv[2];
const ONLY = (process.argv.find((a) => a.startsWith('--grid=')) || '').slice(7);
if (!TDIR) { console.error('請指定高程暫存資料夾'); process.exit(2); }
const meta = JSON.parse(fs.readFileSync(path.join(TDIR, 'meta.json'), 'utf8'));

/* 每塊格網：範圍、格距、海面與湖泊種子 [緯度, 經度, 水面高度上限] */
const MED = [[33.5, 34.3, 0.5]];
const GRIDS = {
  sinai: { box: [27.75, 30.85, 31.95, 35.75], res: 1 / 600, seeds: [[29.2, 32.8, 0.5], [28.9, 34.75, 0.5], [31.8, 33.0, 0.5], [31.4, 35.47, -400]], poly: [[30.33, 32.39, 0.075, 0.10], [30.225, 32.555, 0.04, 0.035]] },
  levant: { box: [29.42, 34.12, 33.93, 36.62], res: 1 / 1200, seeds: MED.concat([[29.45, 34.95, 0.5], [31.6, 35.47, -400], [32.82, 35.59, -210]]) },
  fertile: { box: [29.6, 34.3, 38.1, 48.9], res: 1 / 200, seeds: [[33.5, 34.6, 0.5]] },
  aegean: { box: [34.35, 21.55, 41.45, 36.55], res: 1 / 300, seeds: [[35.0, 31.0, 0.5], [40.7, 28.2, 0.5], [38.2, 22.6, 0.5]],
    lakes: [[38.05, 30.87], [37.75, 31.50], [37.73, 30.18], [40.68, 23.47], [40.68, 23.15], [38.50, 31.45], [40.19, 27.97]] },
  med: { box: [31.1, 11.6, 42.4, 37.4], res: 1 / 180, seeds: [[34.0, 25.0, 0.5], [40.7, 28.2, 0.5]] },
  italy: { box: [40.65, 12.25, 42.05, 14.55], res: 1 / 600, seeds: [[40.8, 13.0, 0.5]] },
  city: { box: [31.757, 35.207, 31.798, 35.273], res: 1 / 7200, seeds: [] }
};

const cosAt = (la) => Math.cos(la * Math.PI / 180);
const dist = (a, b) => Math.hypot((a[0] - b[0]) * 110.9, (a[1] - b[1]) * 111.32 * cosAt((a[0] + b[0]) / 2)); // km
const pathKm = (p) => p.reduce((s, q, i) => i ? s + dist(p[i - 1], q) : 0, 0);
const tobler = (s) => 6 * Math.exp(-3.5 * Math.abs(s + 0.05)); // km/h

function resample(p, step) {
  const out = [p[0]]; let acc = 0;
  for (let i = 1; i < p.length; i++) {
    const d = dist(p[i - 1], p[i]); let t = step - acc;
    while (t < d) { const f = t / d; out.push([p[i - 1][0] + (p[i][0] - p[i - 1][0]) * f, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * f]); t += step; }
    acc = d - (t - step);
  }
  out.push(p[p.length - 1]); return out;
}
function smooth(p, r, ok) {
  return p.map((q, i) => {
    if (i === 0 || i === p.length - 1) return q;
    const k = Math.min(typeof r === 'function' ? r(q) : r, i, p.length - 1 - i); let a = 0, b = 0, s = 0;
    for (let j = -k; j <= k; j++) { const w = k + 1 - Math.abs(j); a += p[i + j][0] * w; b += p[i + j][1] * w; s += w; }
    const m = [a / s, b / s]; return ok(m) ? m : q;
  });
}
// clean(a, b)：直接連起兩點會不會切過湖角或海岬；會的話就保留中間的點
function simplify(p, eps, clean = () => true) {
  if (p.length < 3) return p;
  const a = p[0], b = p[p.length - 1], c = 111.32 * cosAt(a[0]);
  const X = (q) => [(q[1] - a[1]) * c, (q[0] - a[0]) * 110.9], [bx, by] = X(b), L = Math.hypot(bx, by);
  let m = 0, k = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const [px, py] = X(p[i]); const t = L < 1e-6 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / (L * L)));
    const d = Math.hypot(px - t * bx, py - t * by); if (d > m) { m = d; k = i; }
  }
  return m <= 0.03 || (m <= eps && clean(a, b)) ? [a, b] : simplify(p.slice(0, k + 1), eps, clean).slice(0, -1).concat(simplify(p.slice(k), eps, clean));
}

/* ---------- 一塊格網：高程、水域、最省力路徑 ---------- */
const NB = [];
for (const [dx, dy] of [[1, 0], [1, 1], [2, 1], [1, 2], [3, 1], [1, 3], [3, 2], [2, 3]])
  for (const [a, b] of [[dx, dy], [-dy, dx], [-dx, -dy], [dy, -dx]]) NB.push([a, b]);

function makeGrid(id) {
  const { box, res, seeds, lakes = [], poly = [] } = GRIDS[id], src = meta[id];
  const buf = fs.readFileSync(path.join(TDIR, id + '.rgb')), world = 2 ** src.zoom * 256;
  function elev(lat, lon) {
    const gx = (lon + 180) / 360 * world - src.x0 * 256 - 0.5, gy = (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * world - src.y0 * 256 - 0.5;
    const x = Math.max(0, Math.min(src.w - 2, Math.floor(gx))), y = Math.max(0, Math.min(src.h - 2, Math.floor(gy))), fx = gx - x, fy = gy - y;
    const at = (i, j) => { const o = (j * src.w + i) * 3; return buf[o] * 256 + buf[o + 1] + buf[o + 2] / 256 - 32768; };
    return (at(x, y) * (1 - fx) + at(x + 1, y) * fx) * (1 - fy) + (at(x, y + 1) * (1 - fx) + at(x + 1, y + 1) * fx) * fy;
  }
  const NX = Math.round((box[3] - box[1]) / res) + 1, NY = Math.round((box[2] - box[0]) / res) + 1;
  const latOf = (y) => box[2] - y * res, lonOf = (x) => box[1] + x * res, col = (lon) => Math.round((lon - box[1]) / res), row = (lat) => Math.round((box[2] - lat) / res);
  const E = new Float32Array(NX * NY);
  for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) E[y * NX + x] = elev(latOf(y), lonOf(x));
  const W = new Uint8Array(NX * NY);
  const flood = (lat, lon, test) => {
    const st = [row(lat) * NX + col(lon)]; let n = 0;
    while (st.length) { const i = st.pop(); if (W[i] || !test(E[i])) continue; W[i] = 1; n++; const x = i % NX; if (x) st.push(i - 1); if (x < NX - 1) st.push(i + 1); if (i >= NX) st.push(i - NX); if (i < NX * (NY - 1)) st.push(i + NX); }
    return n;
  };
  seeds.forEach(([a, o, top]) => { if (!flood(a, o, (e) => e <= top)) console.log(`⚠ ${id} 水面種子無效 ${a},${o} 高程 ${elev(a, o).toFixed(0)}`); });
  lakes.forEach(([a, o]) => { const z = elev(a, o), n = flood(a, o, (e) => Math.abs(e - z) < 1.2), km2 = n * (res * 110.9) ** 2 * cosAt(a); if (km2 < 3 || km2 > 900) console.log(`⚠ ${id} 湖泊 ${a},${o} 面積 ${km2.toFixed(0)} km²`); });
  poly.forEach(([a, o, ra, ro]) => { for (let y = row(a + ra); y <= row(a - ra); y++) for (let x = col(o - ro); x <= col(o + ro); x++) if (((latOf(y) - a) / ra) ** 2 + ((lonOf(x) - o) / ro) ** 2 < 1) W[y * NX + x] = 1; });
  const water = (lat, lon) => W[row(lat) * NX + col(lon)];

  // 水面格到最近陸地的距離（公里），供海路避開岸邊
  let shore = null;
  function shoreKm() {
    if (shore) return shore;
    shore = new Float32Array(NX * NY); const my = res * 110.9;
    for (let i = 0; i < shore.length; i++) shore[i] = W[i] ? 1e6 : 0;
    const relax = (i, j, d) => { if (shore[j] + d < shore[i]) shore[i] = shore[j] + d; };
    for (let y = 0; y < NY; y++) { const mx = my * cosAt(latOf(y)), dg = Math.hypot(mx, my); for (let x = 0; x < NX; x++) { const i = y * NX + x; if (x) relax(i, i - 1, mx); if (y) { relax(i, i - NX, my); if (x) relax(i, i - NX - 1, dg); if (x < NX - 1) relax(i, i - NX + 1, dg); } } }
    for (let y = NY - 1; y >= 0; y--) { const mx = my * cosAt(latOf(y)), dg = Math.hypot(mx, my); for (let x = NX - 1; x >= 0; x--) { const i = y * NX + x; if (x < NX - 1) relax(i, i + 1, mx); if (y < NY - 1) { relax(i, i + NX, my); if (x) relax(i, i + NX - 1, dg); if (x < NX - 1) relax(i, i + NX + 1, dg); } } }
    return shore;
  }

  function route(A, B, boat) {
    const m = Math.max(40, Math.round(dist(A, B) * 0.6 / (res * 110.9)));
    const x0 = Math.max(0, Math.min(col(A[1]), col(B[1])) - m), x1 = Math.min(NX - 1, Math.max(col(A[1]), col(B[1])) + m);
    const y0 = Math.max(0, Math.min(row(A[0]), row(B[0])) - m), y1 = Math.min(NY - 1, Math.max(row(A[0]), row(B[0])) + m);
    const w = x1 - x0 + 1, h = y1 - y0 + 1, N = w * h, sh = boat ? shoreKm() : null, MY = res * 110900;
    const g = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N);
    const s = (row(A[0]) - y0) * w + col(A[1]) - x0, t = (row(B[0]) - y0) * w + col(B[1]) - x0, tx = t % w, ty = (t / w) | 0;
    const mxMin = MY * Math.min(cosAt(latOf(y0)), cosAt(latOf(y1))), mxOf = new Float64Array(h).map((_, y) => MY * cosAt(latOf(y + y0)));
    const heap = [], hk = [];
    const push = (i, k) => { let c = heap.length; heap.push(i); hk.push(k); while (c) { const p = (c - 1) >> 1; if (hk[p] <= hk[c]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; [hk[p], hk[c]] = [hk[c], hk[p]]; c = p; } };
    const pop = () => {
      const r = heap[0], li = heap.pop(), lk = hk.pop();
      if (heap.length) { heap[0] = li; hk[0] = lk; let c = 0; for (;;) { let q = c; const l = 2 * c + 1, u = l + 1; if (l < heap.length && hk[l] < hk[q]) q = l; if (u < heap.length && hk[u] < hk[q]) q = u; if (q === c) break; [heap[q], heap[c]] = [heap[c], heap[q]]; [hk[q], hk[c]] = [hk[c], hk[q]]; c = q; } }
      return r;
    };
    const H = (i) => Math.hypot((i % w - tx) * mxMin, (((i / w) | 0) - ty) * MY) / 6000;
    g[s] = 0; push(s, H(s));
    while (heap.length) {
      const i = pop(); if (done[i]) continue; done[i] = 1; if (i === t) break;
      const x = i % w, y = (i / w) | 0, gi = (y + y0) * NX + x + x0;
      for (const [dx, dy] of NB) {
        const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const j = Y * w + X; if (done[j]) continue;
        const gj = (Y + y0) * NX + X + x0, d = Math.hypot(dx * mxOf[y], dy * MY);
        const far = Math.abs(dx) + Math.abs(dy) > 2;
        const m1 = far ? (y + y0 + Math.round(dy / 3)) * NX + x + x0 + Math.round(dx / 3) : gj, m2 = far ? (y + y0 + Math.round(dy * 2 / 3)) * NX + x + x0 + Math.round(dx * 2 / 3) : gj;
        let c;
        if (boat) c = d / 5000 * (W[gj] && W[m1] && W[m2] ? 1 + 1.2 * Math.max(0, 1 - sh[gj] / 7) : 40);
        else if (W[gj] || W[m1] || W[m2]) c = d / 1000 * 30;
        else c = d / 1000 / tobler((E[gj] - E[gi]) / d);
        if (g[i] + c < g[j]) { g[j] = g[i] + c; prev[j] = i; push(j, g[j] + H(j)); }
      }
    }
    const out = []; for (let i = t; i !== -1; i = prev[i]) out.push([latOf(((i / w) | 0) + y0), lonOf(i % w + x0)]);
    out.reverse(); out[0] = A; out[out.length - 1] = B; return out;
  }
  // 海路拉直：開闊水面上兩點之間沒有陸地、也不貼岸，就直接航行，去掉格網造成的折角
  function straighten(p) {
    const sh = shoreKm(), open = (a, b) => {
      const n = Math.max(1, Math.ceil(dist(a, b) / (res * 110.9)));
      for (let i = 1; i < n; i++) { const la = a[0] + (b[0] - a[0]) * i / n, lo = a[1] + (b[1] - a[1]) * i / n, j = row(la) * NX + col(lo); if (!W[j] || sh[j] < 6) return false; }
      return true;
    };
    const out = [p[0]]; let i = 0;
    while (i < p.length - 1) { let j = p.length - 1; while (j > i + 1 && !open(p[i], p[j])) j -= Math.max(1, Math.floor((j - i) / 40)); out.push(p[j]); i = j; }
    return out;
  }
  const shoreAt = (q) => shoreKm()[row(q[0]) * NX + col(q[1])];
  return { elev, water, shore: shoreAt, route, straighten, cell: res * 110.9 };
}

/* ---------- 一段路 ---------- */
function buildHop(grid, leg, k, warn) {
  const h = LEGS[leg.id].hops[k], stop = (n) => [leg.stops[n - 1].lat, leg.stops[n - 1].lon];
  const head = { road: h.road, basis: h.basis, note: h.note, ...(h.alt ? { alt: h.alt } : {}) };
  if (h.mark) return { ...head, mark: 1, km: 0, boatKm: 0, up: 0, down: 0, via: [], segs: [] };
  const A = stop(h.from || k + 1), B = stop(k + 2), name = `${leg.id} ${k + 1}→${k + 2}`;
  const nodes = h.path.map((key) => { const [, m, id] = /^([~!]?)(.*)$/.exec(key); return id ? { m, p: G[id].slice(0, 2), name: G[id][2] } : { m, p: B, name: '' }; });
  const last = nodes[nodes.length - 1];
  if (!last || last.p !== B) nodes.push({ m: last && last.m === '!' ? '!' : '', p: B, name: '' });
  const parts = []; let cur = A; const via = [];
  for (const nd of nodes) {
    const line = nd.m === '!' || leg.regionId === 'jerusalem_core', kind = line ? 'l' : nd.m === '~' ? 'b' : 'w';
    if (kind === 'w' && grid.water(nd.p[0], nd.p[1])) warn(`${name} 節點 ${nd.name || nd.p} 在水面`);
    if (dist(cur, nd.p) > 0.004) {
      const raw = line ? [cur, nd.p] : grid.route(cur, nd.p, kind === 'b'), pts = kind === 'b' ? grid.straighten(raw) : raw;
      const L = parts[parts.length - 1]; if (L && L.kind === kind) L.pts.push(...pts.slice(1)); else parts.push({ kind, pts });
    }
    if (nd.name && dist(nd.p, A) > 1 && dist(nd.p, B) > 1 && !via.includes(nd.name)) via.push(nd.name);
    cur = nd.p;
  }
  let walk = 0, boat = 0, up = 0, down = 0, wetKm = 0, dryKm = 0;
  const segs = parts.map((s) => {
    const c = grid.cell, isBoat = s.kind === 'b', turn = Math.max(6, Math.min(50, Math.round(pathKm(s.pts) * 0.04 / c)));
    const fine = s.kind === 'l' ? smooth(resample(s.pts, 0.012), 4, () => true)
      : smooth(resample(s.pts, c), isBoat ? (q) => Math.min(turn, 1 + Math.floor(grid.shore(q) / c)) : 5, (q) => isBoat ? grid.water(q[0], q[1]) : !grid.water(q[0], q[1]));
    const km = pathKm(fine);
    if (isBoat) {
      boat += km;
      const dry = fine.map((q) => !grid.water(q[0], q[1])), a = dry.indexOf(false), z = dry.lastIndexOf(false), mid = dry.slice(a, z + 1).filter(Boolean).length * c;
      if (a < 0 || mid > 1.5) warn(`${name} 海路中段有 ${mid.toFixed(1)} km 在陸上`);
      if (a * c > 12 || (dry.length - 1 - z) * c > 12) warn(`${name} 港口離水面 ${(a * c).toFixed(1)} / ${((dry.length - 1 - z) * c).toFixed(1)} km`);
    } else {
      walk += km;
      const wet = fine.filter((q) => grid.water(q[0], q[1])).length * c; if (s.kind === 'w' && wet > 1) warn(`${name} 陸路有 ${wet.toFixed(1)} km 在水面`);
      const e = resample(fine, Math.max(s.kind === 'l' ? 0.03 : 0.12, c)).map((q) => grid.elev(q[0], q[1])), th = s.kind === 'l' ? 3 : 12;
      const sm = e.map((_, i) => { let t = 0, n = 0; for (let j = Math.max(0, i - 2); j <= Math.min(e.length - 1, i + 2); j++) { t += e[j]; n++; } return t / n; });
      let ref = sm[0]; for (const v of sm) { if (v - ref > th) { up += v - ref; ref = v; } else if (ref - v > th) { down += ref - v; ref = v; } }
    }
    const eps = s.kind === 'l' ? 0.004 : Math.max(0.05, Math.min(isBoat ? 0.8 : 0.45, km * 0.0015)), D = s.kind === 'l' ? 1e5 : 1e4;
    let pa = 0, pb = 0; const f = [];
    const slim = simplify(fine, eps, s.kind === 'l' ? undefined : (a, b) => resample([a, b], c / 2).every((q) => !!grid.water(q[0], q[1]) === isBoat));
    if (s.kind !== 'l') { // 量測最後輸出的線條：陸路落在水面、海路（兩端進港除外）穿過陸地的公里數
      const on = resample(slim, c / 2).map((q) => !!grid.water(q[0], q[1])), a = on.indexOf(true), z = on.lastIndexOf(true);
      if (isBoat) dryKm += on.slice(a, z + 1).filter((v) => !v).length * c / 2; else wetKm += on.filter(Boolean).length * c / 2;
    }
    slim.forEach((q) => { const a = Math.round(q[0] * D), b = Math.round(q[1] * D); f.push(a - pa, b - pb); pa = a; pb = b; });
    return { m: isBoat ? 'b' : 'w', d: D, p: f };
  });
  const r = (v) => v >= 1000 ? Math.round(v / 50) * 50 : Math.round(v / 10) * 10, km = walk + boat;
  return { ...head, ...(h.from ? { from: h.from } : {}), km: +km.toFixed(km < 10 ? 1 : 0), boatKm: +boat.toFixed(boat < 10 ? 1 : 0), airKm: +dist(A, B).toFixed(1), up: r(up), down: r(down), via, segs, check: [+wetKm.toFixed(2), +dryKm.toFixed(2), segs.reduce((a, s) => a + s.p.length / 2, 0)] };
}

const legs = JSON.parse(execFileSync('python', ['-c',
  'import sys,json;sys.path.insert(0,"scripts");from gen_geography_atlas.trajectories import TRAJECTORIES as T;print(json.dumps([l for t in T if t["id"]!="tr_jesus" for l in t["legs"]]))'],
{ cwd: ROOT, env: { ...process.env, PYTHONUTF8: '1' }, maxBuffer: 1 << 26 }).toString('utf8'));
const partFile = (id) => path.join(TDIR, `routes_${id}.json`);

if (ONLY) {
  const grid = makeGrid(ONLY), out = {}, elev = {}, warns = [];
  for (const leg of legs) {
    const L = LEGS[leg.id];
    if (L.hops.length !== leg.stops.length - 1) throw new Error(`${leg.id} 應有 ${leg.stops.length - 1} 段說明，實際 ${L.hops.length}`);
    L.hops.forEach((h, k) => { if ((h.grid || L.grid) === ONLY) out[leg.id + ':' + k] = buildHop(grid, leg, k, (m) => warns.push(m)); });
    if (L.grid === ONLY) elev[leg.id] = leg.stops.map((s) => Math.round(grid.elev(s.lat, s.lon)));
  }
  fs.writeFileSync(partFile(ONLY), JSON.stringify({ out, elev, warns }));
  process.exit(0);
}

/* ---------- 各格網同時計算後合併 ---------- */
(async () => {
  const ids = Object.keys(GRIDS), redo = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
  const queue = ids.filter((id) => !redo.length || redo.includes(id) || !fs.existsSync(partFile(id)));
  await Promise.all([0, 1, 2].map(async () => {
    for (let id; (id = queue.shift());) await new Promise((ok, no) => spawn(process.execPath, ['--max-old-space-size=3072', __filename, TDIR, '--grid=' + id], { stdio: 'inherit' }).on('exit', (c) => c ? no(new Error('格網 ' + id + ' 失敗')) : ok()));
  }));
  const parts = ids.map((id) => JSON.parse(fs.readFileSync(partFile(id), 'utf8')));
  const out = Object.assign({}, ...parts.map((p) => p.out)), elev = Object.assign({}, ...parts.map((p) => p.elev)), facts = {}, data = {};
  for (const leg of legs) {
    const check = [], hops = LEGS[leg.id].hops.map((_, k) => { const { check: c = [0, 0, 0], ...h } = out[leg.id + ':' + k]; check.push(c); return h; });
    data[leg.id] = { at: leg.stops.map((s) => [s.lat, s.lon]), hops };
    facts[leg.id] = { km: Math.round(hops.reduce((a, h) => a + h.km, 0)), elev: elev[leg.id], check };
    console.log(`\n${leg.id}  ${facts[leg.id].km} km`);
    hops.forEach((h, k) => console.log(`  ${k + 1}→${k + 2} ${leg.stops[k].n}→${leg.stops[k + 1].n}  ${h.mark ? '（座標標示）' : `直線 ${h.airKm} 實走 ${h.km}${h.boatKm ? `（船 ${h.boatKm}）` : ''} ↑${h.up} ↓${h.down}`} 海拔 ${elev[leg.id][k + 1]} 點 ${h.segs.reduce((a, s) => a + s.p.length / 2, 0)}`));
  }
  const file = path.join(ROOT, 'app/data/trajectory_routes.js');
  fs.writeFileSync(file, '/* Biblia — 地理圖集足跡的地形路線（由 scripts/build_trajectory_routes.js 產生，請勿手改；說明文字在 scripts/gen_geography_atlas/trajectory_routes.js） */\nwindow.BIBLIA_TRAJECTORY_ROUTES = ' +
    JSON.stringify({ source: '高程：NASA SRTM 等公有領域資料（AWS Open Data Terrain Tiles）；路徑：依古道節點以 Tobler 步行函數計算', legs: data }) + ';\n');
  fs.writeFileSync(path.join(ROOT, 'scripts/gen_geography_atlas/trajectory_facts.json'), JSON.stringify(facts) + '\n');
  console.log(`\n檔案 ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
  parts.flatMap((p) => p.warns).forEach((w) => console.log('⚠', w));
})().catch((e) => { console.error(e); process.exit(1); });
