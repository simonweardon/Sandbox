'use strict';
/*
 * util.js — math helpers, seeded randomness, value noise and a spatial hash.
 */

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

const U = {
  clamp: (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp: (a, b, t) => a + (b - a) * t,
  dist: (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay),
  dist2: (ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay; return dx * dx + dy * dy; },
  ang: (ax, ay, bx, by) => Math.atan2(by - ay, bx - ax),
  norm(a) { a %= TAU; if (a > Math.PI) a -= TAU; else if (a < -Math.PI) a += TAU; return a; },
  angDiff(a, b) { return U.norm(b - a); },
  turn(cur, target, step) {
    const d = U.angDiff(cur, target);
    if (Math.abs(d) <= step) return target;
    return U.norm(cur + Math.sign(d) * step);
  },
  smooth: (t) => t * t * (3 - 2 * t),
  segDist2(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const l = dx * dx + dy * dy;
    let t = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = ax + dx * t - px, qy = ay + dy * t - py;
    return qx * qx + qy * qy;
  },
  // Ray (ox,oy)+(dx,dy)*t against an oriented box centred at (cx,cy), angle a, half extents hw,hh.
  rayOBB(ox, oy, dx, dy, cx, cy, a, hw, hh) {
    const c = Math.cos(-a), s = Math.sin(-a);
    const lx = (ox - cx) * c - (oy - cy) * s, ly = (ox - cx) * s + (oy - cy) * c;
    const ldx = dx * c - dy * s, ldy = dx * s + dy * c;
    let tmin = -Infinity, tmax = Infinity;
    if (Math.abs(ldx) < 1e-9) { if (lx < -hw || lx > hw) return null; }
    else {
      let t1 = (-hw - lx) / ldx, t2 = (hw - lx) / ldx;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    }
    if (Math.abs(ldy) < 1e-9) { if (ly < -hh || ly > hh) return null; }
    else {
      let t1 = (-hh - ly) / ldy, t2 = (hh - ly) / ldy;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    }
    if (tmax < tmin || tmax < 0) return null;
    return tmin < 0 ? 0 : tmin;
  },
  // Point into a box's local frame.
  toLocal(px, py, cx, cy, a) {
    const c = Math.cos(-a), s = Math.sin(-a);
    return [(px - cx) * c - (py - cy) * s, (px - cx) * s + (py - cy) * c];
  },
  fmtTime(s) {
    s = Math.max(0, Math.floor(s));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  },
  shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) + amt, g = ((n >> 8) & 255) + amt, b = (n & 255) + amt;
    r = U.clamp(r, 0, 255); g = U.clamp(g, 0, 255); b = U.clamp(b, 0, 255);
    return 'rgb(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ')';
  },
  rgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [n >> 16, (n >> 8) & 255, n & 255];
  },
};

/* Seeded generator (mulberry32) — used for the map so a seed always gives the same battlefield. */
function RNG(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (a, b) => a + (b - a) * next(),
    int: (a, b) => a + Math.floor(next() * (b - a + 1)),
    chance: (p) => next() < p,
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    gauss: () => (next() + next() + next() - 1.5) / 1.5,
  };
}

/* Unseeded helpers for gameplay. */
const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
const randi = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const chance = (p) => Math.random() < p;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;

/* Value noise with fractal sums. */
function makeNoise(seed) {
  const r = RNG(seed);
  const p = new Uint8Array(512);
  const base = new Uint8Array(256);
  for (let i = 0; i < 256; i++) base[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(r.next() * (i + 1)); const t = base[i]; base[i] = base[j]; base[j] = t; }
  for (let i = 0; i < 512; i++) p[i] = base[i & 255];
  const h = (x, y) => p[(p[x & 255] + y) & 255] / 255;
  function n2(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const a = h(ix, iy), b = h(ix + 1, iy), c = h(ix, iy + 1), d = h(ix + 1, iy + 1);
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y, oct = 4) {
    let s = 0, amp = 0.5, f = 1, n = 0;
    for (let i = 0; i < oct; i++) { s += n2(x * f, y * f) * amp; n += amp; amp *= 0.5; f *= 2.03; }
    return s / n;
  }
  // Cheap per-pixel hash for grain.
  const hash = (x, y) => {
    let n = (x * 374761393 + y * 668265263) | 0;
    n = (n ^ (n >>> 13)) * 1274126177 | 0;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  return { n2, fbm, hash };
}

/* Uniform-grid spatial hash, rebuilt every tick. */
class SpatialHash {
  constructor(cell, w, h) {
    this.cell = cell;
    this.cols = Math.ceil(w / cell) + 1;
    this.rows = Math.ceil(h / cell) + 1;
    this.b = [];
    for (let i = 0; i < this.cols * this.rows; i++) this.b.push([]);
    this.used = [];
  }
  clear() { for (const i of this.used) this.b[i].length = 0; this.used.length = 0; }
  idx(x, y) {
    const cx = U.clamp(Math.floor(x / this.cell), 0, this.cols - 1);
    const cy = U.clamp(Math.floor(y / this.cell), 0, this.rows - 1);
    return cy * this.cols + cx;
  }
  insert(o) { const i = this.idx(o.x, o.y); if (!this.b[i].length) this.used.push(i); this.b[i].push(o); }
  query(x, y, r, fn) {
    const c = this.cell;
    const x0 = U.clamp(Math.floor((x - r) / c), 0, this.cols - 1), x1 = U.clamp(Math.floor((x + r) / c), 0, this.cols - 1);
    const y0 = U.clamp(Math.floor((y - r) / c), 0, this.rows - 1), y1 = U.clamp(Math.floor((y + r) / c), 0, this.rows - 1);
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
      const bucket = this.b[cy * this.cols + cx];
      for (let i = 0; i < bucket.length; i++) if (fn(bucket[i]) === false) return;
    }
  }
}

/* A small binary min-heap keyed on a Float32Array, for A*. */
class Heap {
  constructor(cap) { this.items = new Int32Array(cap); this.n = 0; }
  push(i, f) {
    let k = this.n++; const it = this.items;
    while (k > 0) { const p = (k - 1) >> 1; if (f[it[p]] <= f[i]) break; it[k] = it[p]; k = p; }
    it[k] = i;
  }
  pop(f) {
    const it = this.items; const top = it[0]; const last = it[--this.n];
    let k = 0;
    for (;;) {
      let c = 2 * k + 1; if (c >= this.n) break;
      if (c + 1 < this.n && f[it[c + 1]] < f[it[c]]) c++;
      if (f[it[c]] >= f[last]) break;
      it[k] = it[c]; k = c;
    }
    it[k] = last;
    return top;
  }
}
