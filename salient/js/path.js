'use strict';
/*
 * path.js — A* over the 16 px navigation grid, with three cost layers
 * (infantry, tracked, wheeled). Requests are queued and served under a
 * per-frame budget so a 40-unit order never stalls a frame.
 */

const Path = {
  g: null, f: null, came: null, closed: null, stamp: null, run: 0, heap: null,
  queue: [],
  init(map) {
    const n = map.nw * map.nh;
    this.map = map;
    this.g = new Float32Array(n); this.f = new Float32Array(n);
    this.came = new Int32Array(n); this.stamp = new Uint32Array(n); this.closedS = new Uint32Array(n);
    this.heap = new Heap(Math.max(n * 3, 320000));
    this.queue = [];
    this.run = 0;
  },
  invalidate() {},

  costs(layer) { const m = this.map; return layer === 'trk' ? m.trk : layer === 'whl' ? m.whl : m.inf; },

  nearestOpen(cost, nx, ny, r) {
    const m = this.map;
    for (let rad = 0; rad <= r; rad++) {
      for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
        const x = nx + dx, y = ny + dy;
        if (x < 1 || y < 1 || x >= m.nw - 1 || y >= m.nh - 1) continue;
        if (cost[y * m.nw + x] < 255) return y * m.nw + x;
      }
    }
    return -1;
  },

  request(unit, x, y, layer, cb) {
    // Replace any pending request from this unit.
    for (const q of this.queue) if (q.unit === unit) { q.x = x; q.y = y; q.cb = cb; return; }
    this.queue.push({ unit, x, y, layer, cb });
  },

  process(budget) {
    let used = 0;
    while (this.queue.length && used < budget) {
      const q = this.queue.shift();
      if (!q.unit.alive) continue;
      const r = this.find(q.unit.x, q.unit.y, q.x, q.y, q.layer, 26000);
      used += r.cost;
      q.cb(r.path);
    }
  },

  find(sx, sy, tx, ty, layer, limit) {
    const m = this.map, cost = this.costs(layer), nw = m.nw;
    let s = m.nIdx(sx, sy), t = m.nIdx(U.clamp(tx, 1, m.W - 1), U.clamp(ty, 1, m.H - 1));
    if (s < 0 || t < 0) return { path: null, cost: 1 };
    if (cost[s] >= 255) { s = this.nearestOpen(cost, s % nw, (s / nw) | 0, 4); if (s < 0) return { path: null, cost: 10 }; }
    let endX = tx, endY = ty;
    if (cost[t] >= 255) {
      t = this.nearestOpen(cost, t % nw, (t / nw) | 0, 12);
      if (t < 0) return { path: null, cost: 10 };
      endX = (t % nw) * NS + NS / 2; endY = ((t / nw) | 0) * NS + NS / 2;
    }
    if (s === t) return { path: [{ x: endX, y: endY }], cost: 1 };
    const run = ++this.run;
    const g = this.g, f = this.f, came = this.came, st = this.stamp, cl = this.closedS, heap = this.heap;
    heap.n = 0;
    const tx0 = t % nw, ty0 = (t / nw) | 0;
    const minC = layer === 'whl' ? 6 : 7;
    const h = (i) => { const dx = Math.abs(i % nw - tx0), dy = Math.abs(((i / nw) | 0) - ty0); return (Math.max(dx, dy) + 0.414 * Math.min(dx, dy)) * minC * 1.05; };
    g[s] = 0; f[s] = h(s); st[s] = run; came[s] = -1;
    heap.push(s, f);
    let found = false, n = 0, best = s, bestH = h(s);
    const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1];
    while (heap.n && n < limit) {
      const cur = heap.pop(f);
      if (cl[cur] === run) continue;
      cl[cur] = run; n++;
      if (cur === t) { found = true; break; }
      const hc = f[cur] - g[cur];
      if (hc < bestH) { bestH = hc; best = cur; }
      const cx = cur % nw, cy = (cur / nw) | 0;
      for (let k = 0; k < 8; k++) {
        const x = cx + DX[k], y = cy + DY[k];
        if (x < 0 || y < 0 || x >= nw || y >= m.nh) continue;
        const ni = y * nw + x;
        const c = cost[ni];
        if (c >= 255 || cl[ni] === run) continue;
        if (k >= 4 && (cost[cy * nw + x] >= 255 || cost[y * nw + cx] >= 255)) continue; // no corner cutting
        const ng = g[cur] + c * (k >= 4 ? 1.414 : 1);
        if (st[ni] !== run || ng < g[ni]) {
          st[ni] = run; g[ni] = ng; f[ni] = ng + h(ni); came[ni] = cur;
          heap.push(ni, f);
        }
      }
    }
    const end = found ? t : best;
    const cells = [];
    for (let c = end; c !== -1; c = came[c]) cells.push(c);
    cells.reverse();
    let pts = cells.map((c) => ({ x: (c % nw) * NS + NS / 2, y: ((c / nw) | 0) * NS + NS / 2 }));
    if (found) pts[pts.length - 1] = { x: endX, y: endY };
    pts = this.smooth(pts, cost);
    if (pts.length > 1) pts.shift();
    return { path: pts, cost: n };
  },

  // String-pull: skip waypoints while the straight line stays on similar-cost ground.
  smooth(pts, cost) {
    if (pts.length < 3) return pts;
    const m = this.map, out = [pts[0]];
    let i = 0;
    while (i < pts.length - 1) {
      let j = Math.min(pts.length - 1, i + 40);
      for (; j > i + 1; j--) if (this.clear(pts[i], pts[j], cost, m)) break;
      out.push(pts[j]); i = j;
    }
    return out;
  },

  clear(a, b, cost, m) {
    const ca = cost[m.nIdx(a.x, a.y)] || 10, cb = cost[m.nIdx(b.x, b.y)] || 10;
    const lim = Math.max(ca, cb) + 4;
    const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.ceil(d / 6);
    for (let k = 1; k < n; k++) {
      const x = a.x + (b.x - a.x) * k / n, y = a.y + (b.y - a.y) * k / n;
      const c = cost[m.nIdx(x, y)];
      if (c === undefined || c >= 255 || c > lim) return false;
      // Keep a little clearance from walls for anything wide.
      if (cost === m.trk || cost === m.whl) {
        for (const [ox, oy] of [[8, 0], [-8, 0], [0, 8], [0, -8]]) { const c2 = cost[m.nIdx(x + ox, y + oy)]; if (c2 === undefined || c2 >= 255) return false; }
      }
    }
    return true;
  },
};
