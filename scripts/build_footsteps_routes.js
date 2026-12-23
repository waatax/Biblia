#!/usr/bin/env node
'use strict';
/**
 * 《耶穌腳蹤》地形路線計算 (scripts/build_footsteps_routes.js)
 *
 * 1. 讀取 fetch_footsteps_terrain.py 取得的高程，建立約 60 公尺的步行格網
 * 2. 在每段路線的古道節點之間，用 Tobler 步行速度找出最省力的實際路徑（湖海不可步行、沼澤減速、乘船段走水面）
 * 3. 由路徑沿線高程算出公里數、爬升、下降、步行時數與剖面
 *
 * 用法：node scripts/build_footsteps_routes.js <高程暫存資料夾> [--map=名稱]
 *   --map=land|lake|judea|city|grid  只繪製該張底圖（或 holy_land 高程網格），不重算路線；可同時開多個行程
 * 產出：app/data/jesus_footsteps_routes.js、scripts/gen_jesus_footsteps/terrain_facts.json
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { GAZETTEER, ROUTES } = require('./gen_jesus_footsteps/routes.js');

const ROOT = path.resolve(__dirname, '..');
const TDIR = process.argv[2];
const MAP_ARG = process.argv.find((a) => a.startsWith('--map='));
const DO_MAPS = !!MAP_ARG;
const PY_ENV = { ...process.env, PYTHONUTF8: '1' };
if (!TDIR) { console.error('請指定高程暫存資料夾'); process.exit(2); }

/* ---------- 高程取樣 ---------- */
const meta = JSON.parse(fs.readFileSync(path.join(TDIR, 'meta.json'), 'utf8'));
const src = {};
for (const id of Object.keys(meta)) src[id] = { ...meta[id], buf: fs.readFileSync(path.join(TDIR, id + '.rgb')) };

function mosaicElev(a, lat, lon) {
  const n = 2 ** a.zoom * 256;
  const r = lat * Math.PI / 180;
  const gx = (lon + 180) / 360 * n - a.x0 * 256 - 0.5;
  const gy = (1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * n - a.y0 * 256 - 0.5;
  const x = Math.max(0, Math.min(a.w - 2, Math.floor(gx))), y = Math.max(0, Math.min(a.h - 2, Math.floor(gy)));
  const fx = Math.max(0, Math.min(1, gx - x)), fy = Math.max(0, Math.min(1, gy - y));
  const at = (i, j) => { const o = (j * a.w + i) * 3; return a.buf[o] * 256 + a.buf[o + 1] + a.buf[o + 2] / 256 - 32768; };
  return (at(x, y) * (1 - fx) + at(x + 1, y) * fx) * (1 - fy) + (at(x, y + 1) * (1 - fx) + at(x + 1, y + 1) * fx) * fy;
}
const inBox = (b, lat, lon) => lat >= b[0] && lat <= b[2] && lon >= b[1] && lon <= b[3];
function elevAt(lat, lon) {
  for (const id of ['city', 'judea', 'lake']) if (inBox(src[id].bbox, lat, lon)) return mosaicElev(src[id], lat, lon);
  return mosaicElev(src.land, lat, lon);
}

/* ---------- 步行格網 ---------- */
const BBOX = [31.10, 34.15, 33.62, 36.00];
const RES = 1 / 1800;
const NX = Math.round((BBOX[3] - BBOX[1]) / RES) + 1, NY = Math.round((BBOX[2] - BBOX[0]) / RES) + 1;
const latOf = (y) => BBOX[2] - y * RES, lonOf = (x) => BBOX[1] + x * RES;
const colOf = (lon) => Math.round((lon - BBOX[1]) / RES), rowOf = (lat) => Math.round((BBOX[2] - lat) / RES);
const COS = Math.cos(32.36 * Math.PI / 180);
const gridFile = path.join(TDIR, 'grid.f32');
let E;
if (fs.existsSync(gridFile) && fs.statSync(gridFile).size === NX * NY * 4) {
  const b = fs.readFileSync(gridFile); E = new Float32Array(b.buffer, b.byteOffset, NX * NY);
} else {
  E = new Float32Array(NX * NY);
  for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) E[y * NX + x] = elevAt(latOf(y), lonOf(x));
  fs.writeFileSync(gridFile, Buffer.from(E.buffer));
}

/* 水域遮罩：1 地中海 2 加利利湖 3 死海（採第一世紀較高的湖面 -400 m）4 呼勒湖 */
const W = new Uint8Array(NX * NY);
function flood(seeds, test, val) {
  const st = seeds.slice();
  while (st.length) {
    const i = st.pop();
    if (W[i] || !test(E[i], i)) continue;
    W[i] = val;
    const x = i % NX;
    if (x > 0) st.push(i - 1);
    if (x < NX - 1) st.push(i + 1);
    if (i >= NX) st.push(i - NX);
    if (i < NX * (NY - 1)) st.push(i + NX);
  }
}
flood(Array.from({ length: NY }, (_, y) => y * NX), (e, i) => e <= 0.6 && lonOf(i % NX) < 35.6, 1);
flood([rowOf(32.82) * NX + colOf(35.59)], (e) => e <= -210, 2);
flood([rowOf(31.60) * NX + colOf(35.47)], (e) => e <= -400, 3);
for (let y = rowOf(33.105); y <= rowOf(33.045); y++) for (let x = colOf(35.585); x <= colOf(35.635); x++) {
  const dy = (latOf(y) - 33.073) / 0.026, dx = (lonOf(x) - 35.609) / 0.021;
  if (dx * dx + dy * dy * (1 + 0.5 * dx) < 1) W[y * NX + x] = 4;
}
// 湖岸在高程資料裡有零星雜點，用多數決整平
for (let pass = 0; pass < 3; pass++) {
  const o = W.slice(), a = rowOf(32.93), b = rowOf(32.68), l = colOf(35.48), r = colOf(35.67);
  for (let y = a; y <= b; y++) for (let x = l; x <= r; x++) {
    let c = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (o[(y + j) * NX + x + i] === 2) c++;
    W[y * NX + x] = c >= 13 ? 2 : 0;
  }
}
const marsh = (lat, lon) => lat > 33.03 && lat < 33.20 && lon > 35.575 && lon < 35.645;
const waterAt = (lat, lon) => W[rowOf(lat) * NX + colOf(lon)];
function waterFrac(lat, lon) { // 供底圖畫出平滑岸線
  const gx = (lon - BBOX[1]) / RES, gy = (BBOX[2] - lat) / RES, x = Math.min(NX - 2, Math.floor(gx)), y = Math.min(NY - 2, Math.floor(gy)), fx = gx - x, fy = gy - y;
  const v = (i, j) => (W[(y + j) * NX + x + i] ? 1 : 0);
  return (v(0, 0) * (1 - fx) + v(1, 0) * fx) * (1 - fy) + (v(0, 1) * (1 - fx) + v(1, 1) * fx) * fy;
}

/* ---------- 最省力路徑（A*） ---------- */
const NB = [];
for (const [dx, dy] of [[1, 0], [1, 1], [2, 1], [1, 2], [3, 1], [1, 3], [3, 2], [2, 3]])
  for (const [a, b] of [[dx, dy], [-dy, dx], [-dx, -dy], [dy, -dx]]) NB.push([a, b]);
const MY = RES * 110900, MX = RES * 111320 * COS;
const tobler = (s) => 6 * Math.exp(-3.5 * Math.abs(s + 0.05)); // km/h，s 為沿行進方向坡度

function astar(A, B, mode, margin) {
  const x0 = Math.max(0, Math.min(colOf(A[1]), colOf(B[1])) - margin), x1 = Math.min(NX - 1, Math.max(colOf(A[1]), colOf(B[1])) + margin);
  const y0 = Math.max(0, Math.min(rowOf(A[0]), rowOf(B[0])) - margin), y1 = Math.min(NY - 1, Math.max(rowOf(A[0]), rowOf(B[0])) + margin);
  const w = x1 - x0 + 1, h = y1 - y0 + 1, N = w * h;
  const g = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N);
  const s = (rowOf(A[0]) - y0) * w + colOf(A[1]) - x0, t = (rowOf(B[0]) - y0) * w + colOf(B[1]) - x0;
  const tx = t % w, ty = (t / w) | 0;
  const heap = [], hk = [];
  const push = (i, k) => {
    let c = heap.length; heap.push(i); hk.push(k);
    while (c) { const p = (c - 1) >> 1; if (hk[p] <= hk[c]) break;[heap[p], heap[c]] = [heap[c], heap[p]];[hk[p], hk[c]] = [hk[c], hk[p]]; c = p; }
  };
  const pop = () => {
    const r = heap[0], li = heap.pop(), lk = hk.pop();
    if (heap.length) {
      heap[0] = li; hk[0] = lk; let c = 0;
      for (;;) {
        let m = c; const l = 2 * c + 1, q = l + 1;
        if (l < heap.length && hk[l] < hk[m]) m = l; if (q < heap.length && hk[q] < hk[m]) m = q;
        if (m === c) break;[heap[m], heap[c]] = [heap[c], heap[m]];[hk[m], hk[c]] = [hk[c], hk[m]]; c = m;
      }
    }
    return r;
  };
  const H = (i) => Math.hypot((i % w - tx) * MX, (((i / w) | 0) - ty) * MY) / 6000;
  g[s] = 0; push(s, H(s));
  while (heap.length) {
    const i = pop(); if (done[i]) continue; done[i] = 1; if (i === t) break;
    const x = i % w, y = (i / w) | 0, gi = (y + y0) * NX + x + x0;
    for (const [dx, dy] of NB) {
      const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const j = Y * w + X; if (done[j]) continue;
      const gj = (Y + y0) * NX + X + x0;
      const d = Math.hypot(dx * MX, dy * MY);
      let c;
      if (mode === 'boat') c = d / 5000 * (W[gj] === 2 ? 1 : 40);
      else {
        const wet = W[gj] || (Math.abs(dx) + Math.abs(dy) > 2 && (W[(y + y0 + Math.round(dy / 3)) * NX + x + x0 + Math.round(dx / 3)] || W[(y + y0 + Math.round(dy * 2 / 3)) * NX + x + x0 + Math.round(dx * 2 / 3)]));
        if (wet) c = d / 1000 * 30;
        else {
          c = d / 1000 / tobler((E[gj] - E[gi]) / d);
          if (marsh(latOf(Y + y0), lonOf(X + x0))) c *= 4;
        }
      }
      if (g[i] + c < g[j]) { g[j] = g[i] + c; prev[j] = i; push(j, g[j] + H(j)); }
    }
  }
  const out = [];
  for (let i = t; i !== -1; i = prev[i]) out.push([latOf(((i / w) | 0) + y0), lonOf(i % w + x0)]);
  out.reverse(); out[0] = A.slice(0, 2); out[out.length - 1] = B.slice(0, 2);
  return out;
}

/* ---------- 幾何工具 ---------- */
const dist = (a, b) => Math.hypot((a[0] - b[0]) * 110.9, (a[1] - b[1]) * 111.32 * COS); // km
function resample(p, step) {
  const out = [p[0]]; let acc = 0;
  for (let i = 1; i < p.length; i++) {
    const d = dist(p[i - 1], p[i]); let t = step - acc;
    while (t < d) { const f = t / d; out.push([p[i - 1][0] + (p[i][0] - p[i - 1][0]) * f, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * f]); t += step; }
    acc = d - (t - step);
  }
  out.push(p[p.length - 1]); return out;
}
function smooth(p, r, keep) {
  return p.map((q, i) => {
    if (i === 0 || i === p.length - 1) return q;
    const k = Math.min(r, i, p.length - 1 - i); let a = 0, b = 0, s = 0;
    for (let j = -k; j <= k; j++) { const w = k + 1 - Math.abs(j); a += p[i + j][0] * w; b += p[i + j][1] * w; s += w; }
    const m = [a / s, b / s]; return keep(m) ? m : q;
  });
}
function simplify(p, eps) {
  if (p.length < 3) return p;
  let m = 0, k = 0; const a = p[0], b = p[p.length - 1], L = dist(a, b);
  for (let i = 1; i < p.length - 1; i++) {
    const X = (q) => [(q[1] - a[1]) * 111.32 * COS, (q[0] - a[0]) * 110.9]; const [px, py] = X(p[i]), [bx, by] = X(b);
    const d = L < 1e-6 ? Math.hypot(px, py) : Math.abs(px * by - py * bx) / L;
    if (d > m) { m = d; k = i; }
  }
  return m <= eps ? [a, b] : simplify(p.slice(0, k + 1), eps).slice(0, -1).concat(simplify(p.slice(k), eps));
}
const pathKm = (p) => p.reduce((s, q, i) => i ? s + dist(p[i - 1], q) : 0, 0);

/* ---------- 站點 ---------- */
const stopsJson = execFileSync('python', ['-c',
  'import sys,json;sys.path.insert(0,"scripts");from gen_geography_atlas.trajectories import TRAJECTORIES as T;print(json.dumps([t for t in T if t["id"]=="tr_jesus"][0]))'],
  { cwd: ROOT, env: PY_ENV, maxBuffer: 1 << 26 }).toString('utf8');
const legs = JSON.parse(stopsJson).legs;
const stops = [];
legs.forEach((lg, li) => lg.stops.forEach((s, si) => stops.push({ ...s, leg: li, legSeq: si + 1, color: lg.color })));
const ptOf = (key) => { const g = GAZETTEER[key]; if (!g) throw new Error('未知節點 ' + key); return g; };

if (!DO_MAPS) buildRoutes();
function buildRoutes() {
/* ---------- 逐段計算 ---------- */
const cacheFile = path.join(TDIR, 'paths.json'); // 路徑快取：節點座標不變就不重算；改了成本函數請刪除此檔
const cache = new Map(fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, 'utf8')) : []);
const problems = [];
const out = [];
for (let n = 1; n <= stops.length; n++) {
  const spec = ROUTES[n]; if (!spec) throw new Error('缺少路線 ' + n);
  const A = spec.from ? ptOf(spec.from).slice(0, 2) : [stops[n - 2].lat, stops[n - 2].lon];
  const B = [stops[n - 1].lat, stops[n - 1].lon];
  let cur = A; const segs = []; const via = [];
  const nodes = spec.path.map((k) => {
    const m = /^([~!]?)(.+)$/.exec(k); const g = ptOf(m[2]);
    return { mode: m[1] === '~' ? 'boat' : m[1] === '!' ? 'line' : 'walk', p: [g[0], g[1]], name: g[2], key: m[2] };
  });
  // 終點沿用最後一節的走法：城內與短坡照節點畫線，其餘算最省力路徑
  const last = nodes[nodes.length - 1];
  const nearCity = inBox([31.764, 35.215, 31.792, 35.268], B[0], B[1]) && (!last || inBox([31.764, 35.215, 31.792, 35.268], last.p[0], last.p[1]));
  nodes.push({ mode: last && last.mode !== 'boat' && (last.mode === 'line' || nearCity) ? 'line' : 'walk', p: B, name: '', key: '' });
  for (const nd of nodes) {
    const d = dist(cur, nd.p);
    if (d > 0.004) {
      let pts;
      if (nd.mode === 'line' && d > 1.2) nd.mode = 'walk'; // 只有城內巷道與短坡照節點直接相連，城外長路一律找最省力的走法
      if (nd.mode === 'line' || d < 0.12) pts = [cur, nd.p];
      else {
        const ck = cur + '|' + nd.p + nd.mode;
        if (!cache.has(ck)) cache.set(ck, astar(cur, nd.p, nd.mode, nd.mode === 'boat' ? 40 : Math.max(40, Math.round(d * 6))));
        pts = cache.get(ck);
      }
      segs.push({ boat: nd.mode === 'boat', line: nd.mode === 'line', pts, to: nd });
    }
    cur = nd.p;
  }
  // 合併同類段落並平滑
  const merged = [];
  for (const s of segs) {
    const L = merged[merged.length - 1];
    if (L && L.boat === s.boat && L.line === s.line) L.pts = L.pts.concat(s.pts.slice(1)); else merged.push({ boat: s.boat, line: s.line, pts: s.pts.slice() });
  }
  const parts = merged.map((s) => {
    let p;
    if (s.line) p = smooth(resample(s.pts, 0.012), 5, () => true);
    else if (s.boat) p = smooth(resample(s.pts, 0.12), 14, () => true);
    else p = smooth(resample(s.pts, 0.06), 5, (m) => !waterAt(m[0], m[1]));
    const wet = s.boat ? 0 : p.filter((q) => waterAt(q[0], q[1])).length * (s.line ? 0.012 : 0.06);
    if (wet > 0.3) problems.push(`#${n} 步行段有 ${wet.toFixed(2)} km 落在水面`);
    return { boat: s.boat, fine: p };
  });
  // 統計
  let walk = 0, boat = 0, up = 0, down = 0, hours = 0;
  const all = [];
  for (const s of parts) {
    const km = pathKm(s.fine);
    if (s.boat) { boat += km; hours += km / 4.5; } else walk += km;
    all.push(...(all.length ? s.fine.slice(1) : s.fine));
    if (!s.boat && km > 0) {
      const step = km < 3 ? 0.03 : 0.1; const r = resample(s.fine, step);
      let e = r.map((q) => elevAt(q[0], q[1]));
      e = e.map((_, i) => { let a = 0, c = 0; for (let j = Math.max(0, i - 2); j <= Math.min(e.length - 1, i + 2); j++) { a += e[j]; c++; } return a / c; });
      let ref = e[0]; const th = km < 3 ? 3 : 8;
      for (let i = 1; i < e.length; i++) {
        const d = dist(r[i - 1], r[i]); if (d > 0) hours += d / tobler((e[i] - e[i - 1]) / (d * 1000));
        if (e[i] - ref > th) { up += e[i] - ref; ref = e[i]; } else if (ref - e[i] > th) { down += ref - e[i]; ref = e[i]; }
      }
    }
  }
  const km = walk + boat;
  // 途經節點沿線位置
  const cum = [0]; for (let i = 1; i < all.length; i++) cum.push(cum[i - 1] + dist(all[i - 1], all[i]));
  const seen = new Set();
  let from = 0;
  nodes.slice(0, -1).forEach((nd) => {
    let bi = from, bd = 1e9;
    // 只往前找第一個足夠近的位置，避免往返路線配錯方向
    for (let i = from; i < all.length; i++) { const d = dist(all[i], nd.p); if (d < bd) { bd = d; bi = i; } if (bd < 0.4 && d > bd + 2) break; }
    from = bi;
    if (!nd.name || dist(nd.p, A) < Math.min(0.6, km * 0.05) || dist(nd.p, B) < Math.min(0.6, km * 0.05)) return;
    const id = nd.name + Math.round(cum[bi]); if (seen.has(id)) return; seen.add(id);
    via.push([nd.name, +nd.p[0].toFixed(4), +nd.p[1].toFixed(4), km ? +(cum[bi] / km).toFixed(4) : 0]);
  });
  // 剖面
  const pn = km < 0.05 ? 0 : Math.max(24, Math.min(120, Math.round(km * 2.4)));
  const prof = []; const hop = km / Math.max(1, pn);
  if (pn) resample(all, hop).slice(0, pn + 1).forEach((q) => prof.push(Math.round(waterAt(q[0], q[1]) === 2 ? -210 : elevAt(q[0], q[1]))));
  const eps = km < 4 ? 0.004 : km < 30 ? 0.03 : 0.055;
  const enc = parts.map((s) => {
    const p = simplify(s.fine, s.boat ? 0.02 : eps); const D = km < 4 ? 1e5 : 1e4;
    let pa = 0, pb = 0; const f = [];
    p.forEach((q) => { const a = Math.round(q[0] * D), b = Math.round(q[1] * D); f.push(a - pa, b - pb); pa = a; pb = b; });
    return { m: s.boat ? 'b' : 'w', d: D, p: f };
  });
  out.push({
    n, basis: spec.basis, road: spec.road, note: spec.note, ...(spec.alt ? { alt: spec.alt } : {}), ...(spec.split ? { split: spec.split } : {}),
    ...(spec.from ? { from: ptOf(spec.from)[2] } : {}),
    km: +km.toFixed(km < 10 ? 1 : 0), boatKm: +boat.toFixed(1), airKm: +dist(A, B).toFixed(1), up: Math.round(up / 5) * 5, down: Math.round(down / 5) * 5, hours: +hours.toFixed(1),
    via, prof, segs: enc
  });
}

fs.writeFileSync(cacheFile, JSON.stringify([...cache]));
Object.entries(GAZETTEER).forEach(([k, g]) => { if (waterAt(g[0], g[1])) problems.push('節點在水面：' + k); });

const stopElev = stops.map((s) => { const w = waterAt(s.lat, s.lon); return w === 2 ? -210 : Math.round(elevAt(s.lat, s.lon)); });
const legKm = legs.map((_, li) => Math.round(out.reduce((a, r, i) => stops[i].leg === li ? a + r.km : a, 0)));

/* ---------- 河流：沿谷底找最低路徑，供底圖標示約旦河 ---------- */
function river(pts) {
  let line = [];
  for (let i = 1; i < pts.length; i++) {
    const [A, B] = [pts[i - 1], pts[i]];
    const seg = valley(A, B); line = line.concat(line.length ? seg.slice(1) : seg);
  }
  const p = simplify(smooth(resample(line, 0.1), 3, () => true), 0.05);
  let pa = 0, pb = 0; const f = []; p.forEach((q) => { const a = Math.round(q[0] * 1e4), b = Math.round(q[1] * 1e4); f.push(a - pa, b - pb); pa = a; pb = b; });
  return f;
}
function valley(A, B) {
  const m = 60, x0 = Math.min(colOf(A[1]), colOf(B[1])) - m, x1 = Math.max(colOf(A[1]), colOf(B[1])) + m, y0 = rowOf(A[0]), y1 = rowOf(B[0]);
  const w = x1 - x0 + 1; let best = new Float64Array(w).fill(Infinity); best[colOf(A[1]) - x0] = 0; const back = [];
  for (let y = y0 + 1; y <= y1; y++) {
    const cur = new Float64Array(w).fill(Infinity), bk = new Int16Array(w); let low = Infinity;
    for (let x = 0; x < w; x++) low = Math.min(low, E[y * NX + x + x0]);
    for (let x = 0; x < w; x++) for (let k = -3; k <= 3; k++) {
      if (x + k < 0 || x + k >= w) continue;
      const c = best[x + k] + (E[y * NX + x + x0] - low) + Math.abs(k) * 0.6; if (c < cur[x]) { cur[x] = c; bk[x] = x + k; }
    }
    back.push(bk); best = cur;
  }
  let x = colOf(B[1]) - x0; const o = [];
  for (let y = y1; y >= y0; y--) { o.push([latOf(y), lonOf(x + x0)]); if (y > y0) x = back[y - y0 - 1][x]; }
  return o.reverse();
}
const jordan = [river([[33.225, 35.625], [33.105, 35.612]]), river([[33.045, 35.612], [32.985, 35.628], [32.890, 35.616]]), river([[32.713, 35.573], [32.50, 35.56], [32.10, 35.53], [31.84, 35.545], [31.775, 35.545]])];

const payload = {
  source: '高程：NASA SRTM 等公有領域資料（AWS Open Data Terrain Tiles）；路徑：依古道節點以 Tobler 步行函數計算',
  totalKm: Math.round(out.reduce((a, r) => a + r.km, 0)), legKm, jordan,
  stops: stops.map((s, i) => ({ n: i + 1, name: s.n.split('（')[0], full: s.n, lat: s.lat, lon: s.lon, elev: stopElev[i], ref: s.ref, date: s.dateTag, chap: s.footstepChap, leg: s.leg, legSeq: s.legSeq, tent: s.tentative ? 1 : 0, event: s.event })),
  routes: out
};
fs.writeFileSync(path.join(ROOT, 'app/data/jesus_footsteps_routes.js'),
  '/* Biblia — 《耶穌腳蹤》地形路線（由 scripts/build_footsteps_routes.js 產生，請勿手改；說明文字在 scripts/gen_jesus_footsteps/routes.js） */\nwindow.BIBLIA_JESUS_ROUTES = ' + JSON.stringify(payload) + ';\n');
fs.writeFileSync(path.join(ROOT, 'scripts/gen_jesus_footsteps/terrain_facts.json'), JSON.stringify({ stopElev, legKm }) + '\n');
console.log(`路線 ${out.length} 段，全程 ${payload.totalKm} km，檔案 ${(fs.statSync(path.join(ROOT, 'app/data/jesus_footsteps_routes.js')).size / 1024).toFixed(0)} KB`);
out.forEach((r) => console.log(String(r.n).padStart(2), (r.from || stops[r.n - 2].n.split('（')[0]) + '→' + stops[r.n - 1].n.split('（')[0], `直線 ${r.airKm} 實走 ${r.km}${r.boatKm ? ` (船 ${r.boatKm})` : ''} ↑${r.up} ↓${r.down} ${r.hours}h 海拔 ${stopElev[r.n - 1]} pts ${r.segs.reduce((a, s) => a + s.p.length / 2, 0)} via ${r.via.length}`));
problems.forEach((p) => console.log('⚠', p));

}

/* ---------- 底圖 ---------- */
if (DO_MAPS) {
  const STOPS = [[-430, 176, 188, 160], [-200, 190, 198, 166], [0, 209, 212, 178], [250, 222, 216, 182], [500, 223, 207, 168], [800, 211, 188, 148], [1200, 193, 166, 130], [1900, 176, 154, 132], [2500, 206, 198, 188], [2900, 244, 243, 240]];
  const tint = (e) => { let i = 0; while (i < STOPS.length - 2 && e > STOPS[i + 1][0]) i++; const a = STOPS[i], b = STOPS[i + 1], t = Math.max(0, Math.min(1, (e - a[0]) / (b[0] - a[0]))); return [1, 2, 3].map((k) => a[k] + (b[k] - a[k]) * t); };
  const MAPS = { land: [BBOX, 1500, 2.6, 1], lake: [[32.58, 35.20, 32.97, 35.76], 1700, 2.0, 1], judea: [[31.64, 34.94, 32.10, 35.70], 1900, 2.0, 1], city: [[31.760, 35.210, 31.795, 35.270], 1400, 1.5, 6] };
  const mdir = path.join(ROOT, 'app/assets/maps/footsteps'); fs.mkdirSync(mdir, { recursive: true });
  for (const [id, [b, w, ex, blur]] of Object.entries(MAPS)) {
    if (id !== MAP_ARG.slice(6)) continue;
    const h = Math.round(w * (b[2] - b[0]) / ((b[3] - b[1]) * COS));
    let e = new Float32Array(w * h), wt = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) { const la = b[2] - (y + 0.5) / h * (b[2] - b[0]); for (let x = 0; x < w; x++) { const lo = b[1] + (x + 0.5) / w * (b[3] - b[1]); e[y * w + x] = elevAt(la, lo); wt[y * w + x] = Math.round(255 * Math.max(0, Math.min(1, (waterFrac(la, lo) - 0.35) / 0.3))); } }
    if (blur > 1) for (let pass = 0; pass < 2; pass++) for (const s of [1, w]) {
      const o = e.slice(), R = blur;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let a = 0, c = 0; for (let k = -R; k <= R; k++) { const X = s === 1 ? x + k : x, Y = s === 1 ? y : y + k; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; a += o[Y * w + X]; c++; } e[y * w + x] = a / c; }
    }
    const px = (b[2] - b[0]) * 110900 / h; const rgb = Buffer.alloc(w * h * 3);
    const L = [[-0.55, -0.55, 0.63, 0.62], [-0.75, 0.05, 0.66, 0.2], [0.1, -0.75, 0.65, 0.18]];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, el = e[i], wa = wt[i]; let c;
      const xm = e[y * w + Math.max(0, x - 1)], xp = e[y * w + Math.min(w - 1, x + 1)], ym = e[Math.max(0, y - 1) * w + x], yp = e[Math.min(h - 1, y + 1) * w + x];
      const nx = -(xp - xm) / (2 * px) * ex, ny = -(yp - ym) / (2 * px) * ex, nz = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      let sh = 0.02; for (const l of L) sh += Math.max(0, (nx * l[0] + ny * l[1] + l[2]) * nz) * l[3];
      const k = 0.42 + 0.92 * sh; c = tint(el).map((v) => Math.min(255, v * k));
      c[2] = Math.min(255, c[2] + Math.max(0, 1 - k) * 26); // 陰影略帶冷色
      if (wa) {
        // 近岸較亮，離岸加深
        let near = 0; const R = Math.round(id === 'land' ? 5 : 14);
        for (const [dx, dy] of [[R, 0], [-R, 0], [0, R], [0, -R], [R, R], [-R, -R], [R, -R], [-R, R]]) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h && !wt[Y * w + X]) near++; }
        const t = Math.min(1, near / 5), q = [122 + 26 * t, 160 + 20 * t, 172 + 14 * t], f = wa / 255;
        c = c.map((v, j) => v * (1 - f) + q[j] * f);
      }
      rgb[i * 3] = c[0]; rgb[i * 3 + 1] = c[1]; rgb[i * 3 + 2] = c[2];
    }
    const tmp = path.join(TDIR, 'map_' + id + '.raw'); fs.writeFileSync(tmp, rgb);
    execFileSync('python', ['-c', 'import sys\nfrom PIL import Image\nImage.frombytes("RGB",(int(sys.argv[2]),int(sys.argv[3])),open(sys.argv[1],"rb").read()).save(sys.argv[4],quality=80,optimize=True,progressive=True)', tmp, w, h, path.join(mdir, id + '.jpg')]);
    console.log('底圖', id, `${w}x${h}`, (fs.statSync(path.join(mdir, id + '.jpg')).size / 1024).toFixed(0) + ' KB', JSON.stringify(b));
  }
  // holy_land：供地理圖集使用的高程網格
  if (MAP_ARG === '--map=grid') {
  const gc = 62, gr = 84, grid = [];
  for (let y = 0; y < gr; y++) { const row = []; for (let x = 0; x < gc; x++) row.push(Math.round(elevAt(BBOX[2] - y / (gr - 1) * (BBOX[2] - BBOX[0]), BBOX[1] + x / (gc - 1) * (BBOX[3] - BBOX[1])))); grid.push(row); }
  let lo = 1e9, hi = -1e9; for (const v of E) { if (v < lo) lo = v; if (v > hi) hi = v; }
  fs.writeFileSync(path.join(TDIR, 'holy_land.json'), JSON.stringify({ bbox: BBOX, minElevM: Math.round(lo), maxElevM: Math.round(hi), gridCols: gc, gridRows: gr, elevGrid: grid }));
  const hw = 380, hh = Math.round(hw * 2.52 / (1.85 * COS)); const gb = Buffer.alloc(hw * hh);
  for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) gb[y * hw + x] = Math.max(0, Math.min(255, (elevAt(BBOX[2] - y / hh * 2.52, BBOX[1] + x / hw * 1.85) - lo) / (hi - lo) * 255));
  fs.writeFileSync(path.join(TDIR, 'hl_h.raw'), gb);
  execFileSync('python', ['-c', 'import sys\nfrom PIL import Image\nImage.frombytes("L",(int(sys.argv[2]),int(sys.argv[3])),open(sys.argv[1],"rb").read()).save(sys.argv[4],optimize=True)', path.join(TDIR, 'hl_h.raw'), hw, hh, path.join(ROOT, 'app/assets/maps/dem/holy_land_heightmap.png')]);
  }
}
