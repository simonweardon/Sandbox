'use strict';
/*
 * map.js — procedural battlefield.
 *
 * Generates a Normandy-style front from a seed: a river through the middle with
 * bridges and a ford, roads, villages with walled gardens, a church, bocage
 * hedgerows around fields, woods, orchards, trenches, sandbags, wire and tank
 * traps. It owns every grid the simulation needs (ground type, navigation cost,
 * line of sight, cover) and paints the ground into cached chunks that also hold
 * decals: craters, scorch marks, blood, track prints and fallen trees.
 */

const GT = { GRASS: 0, DIRT: 1, ROAD: 2, TRACK: 3, WATER: 4, SHALLOW: 5, BANK: 6, WHEAT: 7, PLOW: 8, CROP: 9, FOREST: 10, YARD: 11, TRENCH: 12, MUD: 13, BRIDGE: 14, MEADOW: 15 };
const GS = 8;    // ground cell size
const NS = 16;   // navigation / sight cell size
const CHUNK = 512;
const LOWRES = 3;

const COST_INF = [10, 10, 8, 9, 255, 28, 14, 13, 15, 13, 14, 9, 11, 18, 8, 10];
const COST_TRK = [11, 11, 7, 8, 255, 30, 20, 13, 17, 14, 24, 10, 30, 25, 7, 11];
const COST_WHL = [14, 13, 6, 8, 255, 45, 35, 18, 30, 18, 60, 10, 255, 50, 6, 14];

const SEG = {
  wall:    { cover: 72, inf: 6, trk: 10, whl: 255, hp: 260, h: 5, col: '#8d8676' },
  sandbag: { cover: 82, inf: 5, trk: 6, whl: 255, hp: 200, h: 6, col: '#a49470' },
  hedge:   { cover: 42, inf: 8, trk: 16, whl: 255, hp: 140, h: 9, col: '#3d5426', sight: 1 },
  fence:   { cover: 14, inf: 3, trk: 2, whl: 20, hp: 40, h: 2, col: '#6f5a3e' },
  wire:    { cover: 0, inf: 45, trk: 0, whl: 0, hp: 60, h: 1, col: '#77736c' },
};

class GameMap {
  constructor(seed, scale) {
    this.seed = seed;
    this.W = Math.round(6000 * scale / 64) * 64;
    this.H = Math.round(4400 * scale / 64) * 64;
    this.rng = RNG(seed);
    this.noise = makeNoise(seed);
    this.noise2 = makeNoise(seed + 77);
    this.gw = this.W / GS; this.gh = this.H / GS;
    this.nw = this.W / NS; this.nh = this.H / NS;
    this.ground = new Uint8Array(this.gw * this.gh);
    this.fieldId = new Uint16Array(this.gw * this.gh);
    this.cover = new Uint8Array(this.gw * this.gh);
    this.bld = new Int16Array(this.nw * this.nh);
    this.forest = new Uint8Array(this.nw * this.nh);
    this.hedge = new Uint8Array(this.nw * this.nh);
    this.inf = new Uint8Array(this.nw * this.nh);
    this.trk = new Uint8Array(this.nw * this.nh);
    this.whl = new Uint8Array(this.nw * this.nh);
    this.extraInf = new Uint8Array(this.nw * this.nh);
    this.extraTrk = new Uint8Array(this.nw * this.nh);
    this.extraWhl = new Uint8Array(this.nw * this.nh);
    this.blockVeh = new Uint8Array(this.nw * this.nh);
    this.fields = [null];
    this.roads = [];
    this.bridges = [];
    this.buildings = [];
    this.trees = [];
    this.segs = [];
    this.props = [];
    this.trenches = [];
    this.zones = [];
    this.poles = [];
    this.spawns = [[], []];
    this.chunks = new Map();
    this.canopies = new Map();
    this.canopyBudget = 0;
    this.decals = new Map();
    this.chunkBudget = 0;
    this.treeGrid = this.makeGrid(128);
    this.segGrid = this.makeGrid(128);
    this.propGrid = this.makeGrid(128);
    this.smokeClouds = [];
    this.lowres = null;
  }

  makeGrid(cell) {
    const cols = Math.ceil(this.W / cell), rows = Math.ceil(this.H / cell);
    const b = []; for (let i = 0; i < cols * rows; i++) b.push([]);
    return { cell, cols, rows, b };
  }
  gridAdd(g, o, x0, y0, x1, y1) {
    const cx0 = U.clamp(Math.floor(x0 / g.cell), 0, g.cols - 1), cx1 = U.clamp(Math.floor(x1 / g.cell), 0, g.cols - 1);
    const cy0 = U.clamp(Math.floor(y0 / g.cell), 0, g.rows - 1), cy1 = U.clamp(Math.floor(y1 / g.cell), 0, g.rows - 1);
    for (let y = cy0; y <= cy1; y++) for (let x = cx0; x <= cx1; x++) g.b[y * g.cols + x].push(o);
  }
  gridQuery(g, x0, y0, x1, y1, fn, stamp) {
    const cx0 = U.clamp(Math.floor(x0 / g.cell), 0, g.cols - 1), cx1 = U.clamp(Math.floor(x1 / g.cell), 0, g.cols - 1);
    const cy0 = U.clamp(Math.floor(y0 / g.cell), 0, g.rows - 1), cy1 = U.clamp(Math.floor(y1 / g.cell), 0, g.rows - 1);
    for (let y = cy0; y <= cy1; y++) for (let x = cx0; x <= cx1; x++) {
      const b = g.b[y * g.cols + x];
      for (let i = 0; i < b.length; i++) {
        const o = b[i];
        if (o._q === stamp) continue;
        o._q = stamp; fn(o);
      }
    }
  }

  /* ------------------------------------------------------------------ lookups */
  gAt(x, y) {
    const gx = Math.floor(x / GS), gy = Math.floor(y / GS);
    if (gx < 0 || gy < 0 || gx >= this.gw || gy >= this.gh) return GT.GRASS;
    return this.ground[gy * this.gw + gx];
  }
  setG(gx, gy, t) { if (gx >= 0 && gy >= 0 && gx < this.gw && gy < this.gh) this.ground[gy * this.gw + gx] = t; }
  nIdx(x, y) {
    const nx = Math.floor(x / NS), ny = Math.floor(y / NS);
    if (nx < 0 || ny < 0 || nx >= this.nw || ny >= this.nh) return -1;
    return ny * this.nw + nx;
  }
  buildingAt(x, y) {
    const i = this.nIdx(x, y); if (i < 0) return null;
    const b = this.bld[i]; if (!b) return null;
    const bb = this.buildings[b - 1];
    if (x >= bb.x && x <= bb.x + bb.w && y >= bb.y && y <= bb.y + bb.h) return bb;
    return null;
  }
  coverAt(x, y) {
    const gx = Math.floor(x / GS), gy = Math.floor(y / GS);
    if (gx < 0 || gy < 0 || gx >= this.gw || gy >= this.gh) return 0;
    return this.cover[gy * this.gw + gx];
  }
  inBounds(x, y, m = 0) { return x >= m && y >= m && x < this.W - m && y < this.H - m; }
  riverY(x) {
    const i = U.clamp((x + 100) / 20, 0, this.river.length - 1.001);
    const i0 = Math.floor(i), t = i - i0;
    return U.lerp(this.river[i0].y, this.river[i0 + 1].y, t);
  }
  riverW(x) {
    const i = U.clamp((x + 100) / 20, 0, this.river.length - 1.001);
    const i0 = Math.floor(i), t = i - i0;
    return U.lerp(this.river[i0].w, this.river[i0 + 1].w, t);
  }
  isWater(x, y) { const g = this.gAt(x, y); return g === GT.WATER; }
  passInf(x, y) { const i = this.nIdx(x, y); return i >= 0 && this.inf[i] < 255; }
  passTrk(x, y) { const i = this.nIdx(x, y); return i >= 0 && this.trk[i] < 255; }

  /* ---------------------------------------------------------------- generate */
  generate() {
    this.genRiver();
    this.genRoads();
    this.genVillages();
    this.genFields();
    this.genForests();
    this.genDefences();
    this.genProps();
    this.rebuildNav();
    for (const b of this.buildings) Art.building(b);
    this.genOldCraters();
  }

  genRiver() {
    const r = this.rng, n = this.noise;
    const ph = r.range(0, TAU);
    this.river = [];
    for (let x = -100; x <= this.W + 100; x += 20) {
      const y = this.H * 0.5 + Math.sin(x / this.W * TAU * 1.2 + ph) * this.H * 0.055 + (n.fbm(x / 900, 7.3, 3) - 0.5) * this.H * 0.16;
      const w = 64 + n.fbm(x / 500, 3.1, 2) * 44;
      this.river.push({ x, y, w });
    }
    for (let gy = 0; gy < this.gh; gy++) for (let gx = 0; gx < this.gw; gx++) {
      const cx = gx * GS + 4, cy = gy * GS + 4;
      const ry = this.riverY(cx), rw = this.riverW(cx) / 2;
      const d = Math.abs(cy - ry);
      const bank = rw + 10 + this.noise2.n2(cx / 40, cy / 40) * 16;
      if (d < rw) this.ground[gy * this.gw + gx] = GT.WATER;
      else if (d < bank) this.ground[gy * this.gw + gx] = GT.BANK;
      else if (d < bank + 30 && this.noise2.n2(cx / 60, cy / 60) > 0.62) this.ground[gy * this.gw + gx] = GT.MUD;
    }
  }

  spline(pts, step) {
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
      const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const n = Math.max(1, Math.ceil(len / step));
      for (let k = 0; k < n; k++) {
        const t = k / n, t2 = t * t, t3 = t2 * t;
        const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        out.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) });
      }
    }
    out.push({ x: pts[pts.length - 1].x, y: pts[pts.length - 1].y });
    return out;
  }

  genRoads() {
    const r = this.rng, W = this.W, H = this.H;
    const xs = [0.17, 0.5, 0.83].map((f) => W * f + r.range(-W * 0.04, W * 0.04));
    const crossing = ['bridge', 'bridge', 'ford'];
    if (r.chance(0.5)) crossing.reverse();
    this.nsRoads = [];
    xs.forEach((bx, i) => {
      const pts = [];
      let x = bx;
      for (let y = -60; y <= H + 60; y += 280) {
        x = U.clamp(x + r.range(-110, 110), bx - 190, bx + 190);
        pts.push({ x, y });
      }
      // Cross the river square-on.
      const ry = this.riverY(bx);
      const cx = pts.reduce((a, p) => (Math.abs(p.y - ry) < Math.abs(a.y - ry) ? p : a)).x;
      for (const p of pts) if (Math.abs(p.y - this.riverY(p.x)) < 260) p.x = cx;
      pts.push({ x: cx, y: ry }); pts.sort((a, b) => a.y - b.y);
      const road = { pts: this.spline(pts, 18), hw: i === 1 ? 16 : 13, type: 'road', main: true, crossing: crossing[i] };
      this.roads.push(road); this.nsRoads.push(road);
      const by = this.riverY(cx), bw = this.riverW(cx);
      if (crossing[i] === 'bridge') this.bridges.push({ x: cx, y: by, len: bw + 56, wid: road.hw * 2 + 10, ang: Math.PI / 2, stone: i === 1 });
      else this.fordX = cx;
      road.crossX = cx;
    });
    this.ewRoads = [];
    [0.23, 0.77].forEach((f) => {
      const pts = []; let y = H * f + r.range(-60, 60); const by = y;
      for (let x = -60; x <= W + 60; x += 300) {
        y = U.clamp(y + r.range(-90, 90), by - 150, by + 150);
        if (Math.abs(y - this.riverY(x)) < 320) y = by;
        pts.push({ x, y });
      }
      const road = { pts: this.spline(pts, 18), hw: 12, type: 'road', main: true };
      this.roads.push(road); this.ewRoads.push(road);
    });
    // Crossroads, one per NS x EW pair.
    this.crossroads = [];
    for (const a of this.nsRoads) for (const b of this.ewRoads) {
      let best = null, bd = 1e9;
      for (const p of a.pts) for (let k = 0; k < b.pts.length; k += 1) {
        const q = b.pts[k]; const d = Math.abs(p.x - q.x) + Math.abs(p.y - q.y);
        if (d < bd) { bd = d; best = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; }
      }
      best.ns = a; best.ew = b;
      this.crossroads.push(best);
    }
    // Farm tracks wandering off the main roads.
    for (let i = 0; i < 6; i++) {
      const base = r.pick(this.ewRoads);
      const p = base.pts[r.int(8, base.pts.length - 9)];
      const dir = r.chance(0.5) ? 1 : -1;
      const len = r.range(500, 900);
      const pts = [{ x: p.x, y: p.y }];
      let x = p.x, y = p.y;
      for (let d = 0; d < len; d += 220) {
        y += dir * 220; x += r.range(-140, 140);
        if (Math.abs(y - this.riverY(x)) < 160 || y < 80 || y > H - 80) break;
        pts.push({ x, y });
      }
      if (pts.length > 1) this.roads.push({ pts: this.spline(pts, 16), hw: 8, type: 'track', main: false });
    }
    for (const road of this.roads) this.rasterRoad(road);
    // Ford: a broad shallow apron either side of the crossing.
    if (this.fordX !== undefined) {
      const fy = this.riverY(this.fordX);
      for (let gy = Math.floor((fy - 120) / GS); gy < (fy + 120) / GS; gy++)
        for (let gx = Math.floor((this.fordX - 70) / GS); gx < (this.fordX + 70) / GS; gx++) {
          const g = this.ground[gy * this.gw + gx];
          const dx = gx * GS + 4 - this.fordX;
          if ((g === GT.WATER || g === GT.ROAD) && Math.abs(dx) < 52 + this.noise2.n2(gx / 3, gy / 3) * 18 && Math.abs(gy * GS - this.riverY(gx * GS)) < this.riverW(gx * GS) / 2 + 4)
            this.ground[gy * this.gw + gx] = GT.SHALLOW;
        }
    }
    // Spawn points: where the north-south roads meet the map edges.
    for (const road of this.nsRoads) {
      const s = road.pts.find((p) => p.y > this.H - 90) || road.pts[road.pts.length - 1];
      const n = road.pts.slice().reverse().find((p) => p.y < 90) || road.pts[0];
      this.spawns[0].push({ x: U.clamp(s.x, 60, this.W - 60), y: this.H - 50, ang: -Math.PI / 2 });
      this.spawns[1].push({ x: U.clamp(n.x, 60, this.W - 60), y: 50, ang: Math.PI / 2 });
    }
  }

  rasterRoad(road) {
    const hw = road.hw;
    for (let i = 0; i < road.pts.length - 1; i++) {
      const a = road.pts[i], b = road.pts[i + 1];
      const x0 = Math.floor((Math.min(a.x, b.x) - hw - 8) / GS), x1 = Math.ceil((Math.max(a.x, b.x) + hw + 8) / GS);
      const y0 = Math.floor((Math.min(a.y, b.y) - hw - 8) / GS), y1 = Math.ceil((Math.max(a.y, b.y) + hw + 8) / GS);
      for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) {
        if (gx < 0 || gy < 0 || gx >= this.gw || gy >= this.gh) continue;
        const cx = gx * GS + 4, cy = gy * GS + 4;
        const d = Math.sqrt(U.segDist2(cx, cy, a.x, a.y, b.x, b.y));
        const i2 = gy * this.gw + gx; const g = this.ground[i2];
        if (d < hw) {
          if (g === GT.WATER || g === GT.BRIDGE) this.ground[i2] = road.crossing === 'bridge' ? GT.BRIDGE : GT.WATER;
          else if (g !== GT.ROAD) this.ground[i2] = road.type === 'road' ? GT.ROAD : GT.TRACK;
        } else if (d < hw + 6 && g === GT.GRASS && this.noise2.n2(cx / 12, cy / 12) > 0.45) this.ground[i2] = GT.DIRT;
      }
    }
  }

  roadNear(x, y, r) {
    for (const road of this.roads) for (let i = 0; i < road.pts.length; i += 2) {
      const p = road.pts[i];
      if (Math.abs(p.x - x) < r + road.hw && Math.abs(p.y - y) < r + road.hw) return true;
    }
    return false;
  }

  rectFree(x, y, w, h, pad) {
    if (x < 40 || y < 40 || x + w > this.W - 40 || y + h > this.H - 40) return false;
    for (let gy = Math.floor((y - pad) / GS); gy <= (y + h + pad) / GS; gy++)
      for (let gx = Math.floor((x - pad) / GS); gx <= (x + w + pad) / GS; gx++) {
        const g = this.ground[gy * this.gw + gx];
        if (g === GT.ROAD || g === GT.TRACK || g === GT.WATER || g === GT.BANK || g === GT.BRIDGE || g === GT.SHALLOW) return false;
      }
    for (const b of this.buildings)
      if (x < b.x + b.w + pad + 6 && x + w + pad + 6 > b.x && y < b.y + b.h + pad + 6 && y + h + pad + 6 > b.y) return false;
    return true;
  }

  addBuilding(x, y, w, h, kind) {
    const r = this.rng;
    const b = {
      id: this.buildings.length + 1, x, y, w, h, kind,
      hp: kind === 'church' ? 3400 : kind === 'bunker' ? 5000 : kind === 'barn' ? 1600 : 1300 + w * h * 0.15,
      destroyed: false, occupants: [], holes: [], burning: 0, seed: r.int(1, 1e9),
      roofStyle: kind === 'barn' ? r.pick(['plank', 'tin']) : kind === 'church' ? 'slate' : kind === 'bunker' ? 'concrete' : r.pick(['tile', 'tile', 'tile', 'slate', 'thatch']),
      ridgeX: w >= h,
    };
    b.maxHp = b.hp;
    // Firing positions along the inside of the walls.
    b.slots = [];
    const inset = 7;
    for (let px = x + 12; px < x + w - 8; px += 20) { b.slots.push({ x: px, y: y + inset, a: -Math.PI / 2 }); b.slots.push({ x: px, y: y + h - inset, a: Math.PI / 2 }); }
    for (let py = y + 14; py < y + h - 10; py += 20) { b.slots.push({ x: x + inset, y: py, a: Math.PI }); b.slots.push({ x: x + w - inset, y: py, a: 0 }); }
    b.cap = Math.min(b.slots.length, kind === 'church' ? 16 : kind === 'shed' ? 4 : 10);
    this.buildings.push(b);
    for (let gy = Math.floor((y - 8) / GS); gy <= (y + h + 8) / GS; gy++)
      for (let gx = Math.floor((x - 8) / GS); gx <= (x + w + 8) / GS; gx++) {
        const g = this.ground[gy * this.gw + gx];
        if (g === GT.GRASS || g === GT.DIRT || g === GT.MUD) this.setG(gx, gy, GT.YARD);
      }
    return b;
  }

  genVillages() {
    const r = this.rng;
    const names = VILLAGE_NAMES.slice();
    for (let i = names.length - 1; i > 0; i--) { const j = r.int(0, i); [names[i], names[j]] = [names[j], names[i]]; }
    this.crossroads.forEach((c, i) => {
      const isMid = c.ns === this.nsRoads[1];
      const type = isMid ? 'town' : r.chance(0.35) ? 'farm' : 'village';
      this.makeVillage(c.x, c.y, type);
      const side = c.y > this.H / 2 ? 0 : 1;
      this.zones.push({ name: names[i], x: c.x, y: c.y, r: 175, owner: side, prog: side === 0 ? -1 : 1, type });
    });
    // The middle bridge is the prize.
    const mb = this.bridges.find((b) => b.stone) || this.bridges[0];
    this.makeHamlet(mb.x, mb.y);
    this.zones.push({ name: (mb.stone ? 'Pont de ' : 'Pont ') + names[7], x: mb.x, y: mb.y, r: 190, owner: -1, prog: 0, type: 'bridge' });
    // A lone farmstead or two out in the fields.
    for (let i = 0; i < 6; i++) {
      const x = r.range(300, this.W - 300), y = r.range(300, this.H - 300);
      if (Math.abs(y - this.riverY(x)) < 300) continue;
      if (this.zones.some((z) => Math.hypot(z.x - x, z.y - y) < 600)) continue;
      this.makeFarm(x, y, false);
    }
    const letters = 'ABCDEFGHIJ';
    this.zones.sort((a, b) => (a.y - b.y) || (a.x - b.x));
    this.zones.forEach((z, i) => { z.letter = letters[i]; z.id = i; });
  }

  makeVillage(cx, cy, type) {
    const r = this.rng;
    const R = type === 'town' ? 360 : type === 'farm' ? 0 : 280;
    if (type === 'farm') { this.makeFarm(cx + r.pick([-1, 1]) * 150, cy + r.pick([-1, 1]) * 130, true); return; }
    // Church on one corner of the crossroads.
    const quads = [[1, 1], [-1, 1], [1, -1], [-1, -1]].sort(() => r.next() - 0.5);
    for (const [qx, qy] of quads) {
      const cw = 120, ch = 64;
      const x = cx + qx * 46 + (qx < 0 ? -cw : 0), y = cy + qy * 42 + (qy < 0 ? -ch : 0);
      if (this.rectFree(x, y, cw, ch, 10)) {
        const ch1 = this.addBuilding(x, y, cw, ch, 'church');
        ch1.towerAt = qx > 0 ? 'e' : 'w';
        // Graveyard wall around it.
        const gx = x - 26, gy = y - 22, gw = cw + 52, gh = ch + 44;
        this.wallRect(gx, gy, gw, gh, 'wall', 0.75);
        break;
      }
    }
    // Houses along each road leaving the crossroads.
    for (const road of this.roads) {
      for (let i = 0; i < road.pts.length - 1; i += 1) {
        const p = road.pts[i];
        const d = Math.hypot(p.x - cx, p.y - cy);
        if (d > R || d < 50) continue;
        if (r.next() > 0.38) continue;
        const q = road.pts[i + 1];
        const horiz = Math.abs(q.x - p.x) > Math.abs(q.y - p.y);
        for (const s of [-1, 1]) {
          if (r.next() > 0.8) continue;
          const kind = r.chance(0.16) ? 'barn' : r.chance(0.2) ? 'shed' : 'house';
          let along = kind === 'barn' ? r.range(90, 120) : kind === 'shed' ? r.range(34, 46) : r.range(52, 84);
          let depth = kind === 'barn' ? r.range(56, 70) : kind === 'shed' ? r.range(28, 36) : r.range(40, 56);
          const off = road.hw + 10 + depth / 2 + r.range(0, 12);
          let x, y, w, h;
          if (horiz) { w = along; h = depth; x = p.x - w / 2; y = p.y + s * off - h / 2; }
          else { w = depth; h = along; x = p.x + s * off - w / 2; y = p.y - h / 2; }
          x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
          if (!this.rectFree(x, y, w, h, 8)) continue;
          this.addBuilding(x, y, w, h, kind);
          // A garden behind, fenced or walled.
          if (kind === 'house' && r.chance(0.6)) {
            const gd = r.range(44, 80);
            let gx, gy, gw, gh;
            if (horiz) { gw = w + r.range(0, 30); gh = gd; gx = x - (gw - w) / 2; gy = s > 0 ? y + h : y - gd; }
            else { gh = h + r.range(0, 30); gw = gd; gy = y - (gh - h) / 2; gx = s > 0 ? x + w : x - gd; }
            if (this.rectFree(gx, gy, gw, gh, 2)) this.wallRect(gx, gy, gw, gh, r.chance(0.5) ? 'wall' : 'fence', 0.9, s, horiz);
          }
        }
      }
    }
  }

  makeHamlet(cx, cy) {
    const r = this.rng;
    // A toll house and a mill by the bridge, both banks.
    for (const s of [-1, 1]) {
      const ry = this.riverY(cx) + s * (this.riverW(cx) / 2 + 70);
      for (const sx of [-1, 1]) {
        if (r.chance(0.3)) continue;
        const w = r.range(50, 70), h = r.range(40, 52);
        const x = cx + sx * r.range(50, 110) - (sx < 0 ? w : 0), y = ry + (s > 0 ? 0 : -h);
        if (this.rectFree(x, y, w, h, 6)) this.addBuilding(Math.round(x), Math.round(y), Math.round(w), Math.round(h), r.chance(0.3) ? 'barn' : 'house');
      }
    }
  }

  makeFarm(cx, cy, big) {
    const r = this.rng;
    const parts = [
      { kind: 'house', w: r.range(60, 80), h: r.range(44, 54), dx: -1, dy: -1 },
      { kind: 'barn', w: r.range(100, 130), h: r.range(58, 72), dx: 1, dy: -1 },
      { kind: 'shed', w: r.range(36, 46), h: r.range(30, 36), dx: -1, dy: 1 },
    ];
    if (big) parts.push({ kind: 'barn', w: r.range(70, 90), h: r.range(50, 60), dx: 1, dy: 1 });
    let any = false;
    for (const p of parts) {
      const x = cx + p.dx * 40 + (p.dx < 0 ? -p.w : 0), y = cy + p.dy * 34 + (p.dy < 0 ? -p.h : 0);
      if (this.rectFree(x, y, p.w, p.h, 6)) { this.addBuilding(Math.round(x), Math.round(y), Math.round(p.w), Math.round(p.h), p.kind); any = true; }
    }
    if (!any) return;
    // Courtyard and stone wall.
    for (let gy = Math.floor((cy - 40) / GS); gy < (cy + 40) / GS; gy++) for (let gx = Math.floor((cx - 50) / GS); gx < (cx + 50) / GS; gx++) {
      const g = this.ground[gy * this.gw + gx]; if (g === GT.GRASS || g === GT.DIRT) this.setG(gx, gy, GT.YARD);
    }
    this.wallRect(cx - 190, cy - 140, 380, 280, 'wall', 0.55);
    for (let i = 0; i < 5; i++) this.props.push({ type: 'hay', x: cx + r.range(-120, 120), y: cy + r.range(-100, 100), a: r.range(0, TAU), s: r.range(0.8, 1.2) });
    this.props.push({ type: 'cart', x: cx + r.range(-30, 30), y: cy + r.range(-15, 15), a: r.range(0, TAU), s: 1 });
    this.props.push({ type: 'well', x: cx + r.range(-25, 25), y: cy + r.range(-10, 10), a: 0, s: 1 });
    // Orchard.
    const ox = cx + r.pick([-1, 1]) * 260, oy = cy + r.range(-80, 80);
    this.orchards = this.orchards || [];
    this.orchards.push({ x: ox - 90, y: oy - 70, w: 180, h: 140 });
  }

  // Walls/fences around a rectangle, leaving gaps for gates; `skipSide` leaves the building side open.
  wallRect(x, y, w, h, type, keep, s, horiz) {
    const r = this.rng;
    const sides = [
      [x, y, x + w, y, 'n'], [x + w, y, x + w, y + h, 'e'], [x + w, y + h, x, y + h, 's'], [x, y + h, x, y, 'w'],
    ];
    for (const [ax, ay, bx, by, n] of sides) {
      if (s !== undefined) {
        if (horiz && ((s > 0 && n === 'n') || (s < 0 && n === 's'))) continue;
        if (!horiz && ((s > 0 && n === 'w') || (s < 0 && n === 'e'))) continue;
      }
      if (r.next() > keep) continue;
      this.addSegClipped(type, ax, ay, bx, by, 26);
    }
  }

  // Add a segment, breaking it where it would cross roads, water or buildings, plus one random gate.
  addSegClipped(type, ax, ay, bx, by, gate) {
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 10) return;
    const step = 6, n = Math.ceil(len / step);
    const gateAt = gate ? this.rng.range(0.15, 0.85) * len : -1e9;
    let start = null;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
      const g = this.gAt(x, y);
      const bad = g === GT.ROAD || g === GT.TRACK || g === GT.WATER || g === GT.BRIDGE || g === GT.SHALLOW || !this.inBounds(x, y, 20) ||
        Math.abs(t * len - gateAt) < gate / 2 || this.buildings.some((b) => x > b.x - 3 && x < b.x + b.w + 3 && y > b.y - 3 && y < b.y + b.h + 3);
      if (!bad && start === null) start = { x, y };
      if ((bad || i === n) && start !== null) {
        const ex = bad ? ax + (bx - ax) * ((i - 1) / n) : x, ey = bad ? ay + (by - ay) * ((i - 1) / n) : y;
        if (Math.hypot(ex - start.x, ey - start.y) > 8) this.addSeg(type, start.x, start.y, ex, ey);
        start = null;
      }
    }
  }

  addSeg(type, x0, y0, x1, y1) {
    const s = { type, x0, y0, x1, y1, hp: SEG[type].hp, alive: true, seed: this.rng.int(1, 1e9) };
    this.segs.push(s);
    this.gridAdd(this.segGrid, s, Math.min(x0, x1) - 10, Math.min(y0, y1) - 10, Math.max(x0, x1) + 10, Math.max(y0, y1) + 10);
    return s;
  }

  genFields() {
    const r = this.rng;
    const spawnPad = 170;
    for (let y = spawnPad; y < this.H - spawnPad; y += r.range(200, 300)) {
      for (let x = 60; x < this.W - 60;) {
        const w = r.range(260, 440), h = r.range(200, 300);
        const fx = x + r.range(0, 30), fy = y + r.range(-20, 20);
        x += w + r.range(10, 40);
        if (fy + h > this.H - spawnPad) continue;
        // Must be mostly open grass.
        let grass = 0, total = 0;
        for (let gy = Math.floor(fy / GS); gy < (fy + h) / GS; gy += 3) for (let gx = Math.floor(fx / GS); gx < (fx + w) / GS; gx += 3) {
          if (gx >= this.gw || gy >= this.gh) continue;
          total++; if (this.ground[gy * this.gw + gx] === GT.GRASS) grass++;
        }
        if (!total || grass / total < 0.8) continue;
        if (this.buildings.some((b) => fx < b.x + b.w + 30 && fx + w + 30 > b.x && fy < b.y + b.h + 30 && fy + h + 30 > b.y)) continue;
        const roll = r.next();
        if (roll < 0.62) {
          const type = r.pick([GT.WHEAT, GT.WHEAT, GT.PLOW, GT.CROP]);
          const ang = r.chance(0.7) ? (r.chance(0.5) ? 0 : Math.PI / 2) : r.range(0, Math.PI);
          const f = { x: fx, y: fy, w, h, type, ang, ca: Math.cos(ang), sa: Math.sin(ang), id: this.fields.length };
          this.fields.push(f);
          for (let gy = Math.floor(fy / GS); gy < (fy + h) / GS; gy++) for (let gx = Math.floor(fx / GS); gx < (fx + w) / GS; gx++) {
            if (gx >= this.gw || gy >= this.gh) continue;
            const i = gy * this.gw + gx;
            if (this.ground[i] === GT.GRASS) { this.ground[i] = type; this.fieldId[i] = f.id; }
          }
          if (type === GT.WHEAT && r.chance(0.4)) for (let k = 0; k < r.int(2, 6); k++)
            this.props.push({ type: 'hay', x: fx + r.range(20, w - 20), y: fy + r.range(20, h - 20), a: r.range(0, TAU), s: r.range(0.8, 1.1) });
        } else if (roll < 0.85) {
          // Meadow: flowers and long grass.
          for (let gy = Math.floor(fy / GS); gy < (fy + h) / GS; gy++) for (let gx = Math.floor(fx / GS); gx < (fx + w) / GS; gx++) {
            if (gx >= this.gw || gy >= this.gh) continue;
            const i = gy * this.gw + gx; if (this.ground[i] === GT.GRASS) this.ground[i] = GT.MEADOW;
          }
        } else continue;
        // Bocage.
        const edges = [[fx, fy, fx + w, fy], [fx + w, fy, fx + w, fy + h], [fx + w, fy + h, fx, fy + h], [fx, fy + h, fx, fy]];
        for (const e of edges) {
          const k = r.next();
          if (k < 0.48) this.addSegClipped('hedge', e[0], e[1], e[2], e[3], 34);
          else if (k < 0.62) this.addSegClipped('fence', e[0], e[1], e[2], e[3], 26);
        }
      }
    }
  }

  addTree(x, y, type, s) {
    if (!this.inBounds(x, y, 8)) return;
    const g = this.gAt(x, y);
    if (g === GT.ROAD || g === GT.WATER || g === GT.BRIDGE || g === GT.SHALLOW || g === GT.TRACK || g === GT.YARD) return;
    if (this.buildings.some((b) => x > b.x - 10 && x < b.x + b.w + 10 && y > b.y - 10 && y < b.y + b.h + 10)) return;
    const r = this.rng;
    const base = { oak: 15, pine: 12, birch: 11, poplar: 9, fruit: 9, bush: 7 }[type];
    const t = { x, y, type, r: base * s, v: r.int(0, 3), rot: r.range(0, TAU), alive: true, hp: 60 * s, sway: r.range(0, TAU) };
    this.trees.push(t);
    this.gridAdd(this.treeGrid, t, x - t.r, y - t.r, x + t.r, y + t.r);
  }

  genForests() {
    const r = this.rng, n = this.noise2;
    const step = 20;
    for (let y = 30; y < this.H - 30; y += step) for (let x = 30; x < this.W - 30; x += step) {
      const f = n.fbm(x / 700 + 13, y / 700 + 5, 4);
      if (f < 0.57) continue;
      if (y < 260 || y > this.H - 260) continue;
      if (this.zones.some((z) => Math.hypot(z.x - x, z.y - y) < 300)) continue;
      const g = this.gAt(x, y);
      if (g !== GT.GRASS && g !== GT.MEADOW && g !== GT.MUD && g !== GT.DIRT) continue;
      const gx = Math.floor(x / GS), gy = Math.floor(y / GS);
      for (let yy = gy - 1; yy <= gy + 1; yy++) for (let xx = gx - 1; xx <= gx + 1; xx++) {
        const i = yy * this.gw + xx; const gg = this.ground[i];
        if (gg === GT.GRASS || gg === GT.MEADOW || gg === GT.DIRT) this.ground[i] = GT.FOREST;
      }
      const dense = f > 0.63;
      if (r.next() < (dense ? 0.85 : 0.5)) {
        const type = n.n2(x / 300, y / 300) > 0.55 ? 'pine' : r.chance(0.18) ? 'birch' : r.chance(0.15) ? 'bush' : 'oak';
        this.addTree(x + r.range(-8, 8), y + r.range(-8, 8), type, r.range(0.75, 1.3));
      }
    }
    // Poplar lines along the east-west roads.
    for (const road of this.ewRoads) for (let i = 0; i < road.pts.length - 1; i += 2) {
      const p = road.pts[i], q = road.pts[i + 1];
      const a = Math.atan2(q.y - p.y, q.x - p.x);
      for (const s of [-1, 1]) if (r.chance(0.45)) {
        const off = road.hw + 12;
        const x = p.x - Math.sin(a) * off * s, y = p.y + Math.cos(a) * off * s;
        if (!this.zones.some((z) => Math.hypot(z.x - x, z.y - y) < 120)) this.addTree(x, y, 'poplar', r.range(0.9, 1.2));
      }
    }
    // Orchards.
    for (const o of this.orchards || []) {
      for (let y = o.y; y < o.y + o.h; y += 30) for (let x = o.x; x < o.x + o.w; x += 30)
        if (r.chance(0.85)) this.addTree(x + r.range(-3, 3), y + r.range(-3, 3), 'fruit', r.range(0.85, 1.1));
    }
    // Lone trees and bushes on hedgerows and in the open.
    for (const s of this.segs) if (s.type === 'hedge') {
      const len = Math.hypot(s.x1 - s.x0, s.y1 - s.y0);
      for (let d = 20; d < len; d += r.range(50, 140)) {
        const t = d / len;
        this.addTree(s.x0 + (s.x1 - s.x0) * t + r.range(-3, 3), s.y0 + (s.y1 - s.y0) * t + r.range(-3, 3), r.chance(0.7) ? 'oak' : 'bush', r.range(0.8, 1.2));
      }
    }
    for (let i = 0; i < 160 * (this.W * this.H) / (6000 * 4400); i++) {
      const x = r.range(100, this.W - 100), y = r.range(260, this.H - 260);
      const g = this.gAt(x, y);
      if (g === GT.GRASS || g === GT.MEADOW) this.addTree(x, y, r.chance(0.5) ? 'oak' : 'bush', r.range(0.8, 1.3));
    }
    // Riverside willows/bushes.
    for (let x = 0; x < this.W; x += r.range(30, 90)) {
      const s = r.chance(0.5) ? 1 : -1;
      const y = this.riverY(x) + s * (this.riverW(x) / 2 + r.range(14, 32));
      if (this.zones.some((z) => Math.hypot(z.x - x, z.y - y) < 140)) continue;
      if (Math.abs(x - (this.fordX || -999)) < 90 || this.bridges.some((b) => Math.abs(b.x - x) < 60)) continue;
      this.addTree(x, y, r.chance(0.6) ? 'bush' : 'birch', r.range(0.8, 1.2));
    }
  }

  genDefences() {
    const r = this.rng;
    for (const z of this.zones) {
      const facing = z.owner === 0 ? -Math.PI / 2 : z.owner === 1 ? Math.PI / 2 : (r.chance(0.5) ? -1 : 1) * Math.PI / 2;
      // Sandbag emplacements.
      for (let k = 0; k < r.int(3, 5); k++) {
        const a = facing + r.range(-1.1, 1.1);
        const d = r.range(70, 150);
        const cx = z.x + Math.cos(a) * d, cy = z.y + Math.sin(a) * d;
        if (this.buildingAt(cx, cy) || this.isWater(cx, cy)) continue;
        const rad = r.range(14, 22);
        const span = r.range(1.4, 2.4);
        let px = null, py = null;
        for (let t = -span / 2; t <= span / 2 + 0.01; t += span / 4) {
          const x = cx + Math.cos(a + t) * rad, y = cy + Math.sin(a + t) * rad;
          if (px !== null) this.addSegClipped('sandbag', px, py, x, y, 0);
          px = x; py = y;
        }
      }
      // Slit trench in a zigzag.
      if (r.chance(0.75)) {
        const d = r.range(150, 220);
        const ox = z.x + Math.cos(facing) * d, oy = z.y + Math.sin(facing) * d;
        const len = r.range(160, 260), pa = facing + Math.PI / 2;
        const pts = [];
        for (let t = -len / 2, k = 0; t <= len / 2; t += 32, k++) {
          const zig = (k % 2 ? 1 : -1) * 9;
          pts.push({ x: ox + Math.cos(pa) * t + Math.cos(facing) * zig, y: oy + Math.sin(pa) * t + Math.sin(facing) * zig });
        }
        if (pts.every((p) => !this.isWater(p.x, p.y) && !this.buildingAt(p.x, p.y))) {
          this.trenches.push(pts);
          for (let i = 0; i < pts.length - 1; i++) {
            const a = pts[i], b = pts[i + 1];
            for (let t = 0; t <= 1; t += 0.1) {
              const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
              const gx = Math.floor(x / GS), gy = Math.floor(y / GS);
              const g = this.ground[gy * this.gw + gx];
              if (g !== GT.ROAD && g !== GT.WATER && g !== GT.BRIDGE) this.setG(gx, gy, GT.TRENCH);
            }
            // Sandbag parapet on the enemy lip.
            this.addSegClipped('sandbag', a.x + Math.cos(facing) * 9, a.y + Math.sin(facing) * 9, b.x + Math.cos(facing) * 9, b.y + Math.sin(facing) * 9, 0);
          }
          // Wire out in front.
          if (r.chance(0.7)) {
            const wd = d + r.range(70, 110);
            const wx = z.x + Math.cos(facing) * wd, wy = z.y + Math.sin(facing) * wd;
            this.addSegClipped('wire', wx - Math.cos(pa) * len * 0.6, wy - Math.sin(pa) * len * 0.6, wx + Math.cos(pa) * len * 0.6, wy + Math.sin(pa) * len * 0.6, 40);
          }
        }
      }
      // Tank traps on approaches to the bridge.
      if (z.type === 'bridge') {
        for (const s of [-1, 1]) {
          const y = this.riverY(z.x) + s * (this.riverW(z.x) / 2 + 150);
          for (let k = 0; k < 6; k++) {
            const x = z.x + (k < 3 ? -1 : 1) * (60 + (k % 3) * 34) + r.range(-6, 6);
            this.props.push({ type: 'hedgehog', x, y: y + r.range(-10, 10), a: r.range(0, TAU), s: 1, block: true });
          }
        }
      }
    }
  }

  genProps() {
    const r = this.rng;
    // Telegraph poles along the main north-south roads.
    for (const road of this.nsRoads) {
      const chain = [];
      let acc = 0;
      for (let i = 1; i < road.pts.length; i++) {
        const p = road.pts[i], q = road.pts[i - 1];
        acc += Math.hypot(p.x - q.x, p.y - q.y);
        if (acc < 120) continue;
        acc = 0;
        const a = Math.atan2(p.y - q.y, p.x - q.x);
        const x = p.x - Math.sin(a) * (road.hw + 9), y = p.y + Math.cos(a) * (road.hw + 9);
        if (this.isWater(x, y) || this.buildingAt(x, y)) { if (chain.length > 1) this.poles.push(chain.slice()); chain.length = 0; continue; }
        const pole = { type: 'pole', x, y, a, s: 1, alive: true };
        chain.push(pole); this.props.push(pole);
      }
      if (chain.length > 1) this.poles.push(chain);
    }
    // Village clutter.
    for (const b of this.buildings) {
      if (b.kind === 'bunker') continue;
      for (let k = 0; k < r.int(0, 3); k++) {
        const side = r.int(0, 3);
        const x = side === 0 ? b.x - 8 : side === 1 ? b.x + b.w + 8 : b.x + r.range(6, b.w - 6);
        const y = side === 2 ? b.y - 8 : side === 3 ? b.y + b.h + 8 : b.y + r.range(6, b.h - 6);
        const g = this.gAt(x, y);
        if (g === GT.ROAD || g === GT.WATER) continue;
        this.props.push({ type: r.pick(['crate', 'barrel', 'barrel', 'woodpile', 'cart']), x, y, a: r.range(0, TAU), s: r.range(0.9, 1.1) });
      }
    }
    // HQ at each spawn: tents and an ammunition dump that rearms troops.
    for (const side of [0, 1]) {
      const sp = this.spawns[side][1] || this.spawns[side][0];
      const dir = side === 0 ? -1 : 1;
      const hx = sp.x + 120, hy = sp.y + dir * 70;
      this.hq = this.hq || [];
      this.hq[side] = { x: hx, y: hy };
      for (let k = 0; k < 4; k++) this.props.push({ type: 'tent', x: hx + 40 + k * 34, y: hy + r.range(-10, 10), a: r.range(-0.2, 0.2), s: 1, side });
      for (let k = 0; k < 6; k++) this.props.push({ type: 'ammo', x: hx - 30 + (k % 3) * 14, y: hy - 10 + Math.floor(k / 3) * 12, a: r.range(-0.2, 0.2), s: 1, side });
      for (let k = 0; k < 3; k++) this.props.push({ type: 'barrel', x: hx - 50 + k * 8, y: hy + 14, a: 0, s: 1 });
    }
    // Wrecks of an earlier fight, and rocks.
    for (let i = 0; i < 6; i++) {
      const x = r.range(300, this.W - 300), y = r.range(500, this.H - 500);
      const g = this.gAt(x, y);
      if (g === GT.WATER || g === GT.BANK || this.buildingAt(x, y)) continue;
      this.props.push({ type: 'wreck', x, y, a: r.range(0, TAU), s: 1, block: true, seed: r.int(0, 1e6) });
    }
    for (let i = 0; i < 70; i++) {
      const x = r.range(50, this.W - 50), y = r.range(50, this.H - 50);
      const g = this.gAt(x, y);
      if (g === GT.GRASS || g === GT.MEADOW || g === GT.FOREST) this.props.push({ type: 'rock', x, y, a: r.range(0, TAU), s: r.range(0.6, 1.4) });
    }
    for (const p of this.props) this.gridAdd(this.propGrid, p, p.x - 30, p.y - 30, p.x + 30, p.y + 30);
  }

  genOldCraters() {
    const r = this.rng;
    for (let i = 0; i < 90; i++) {
      const x = r.range(100, this.W - 100), y = r.range(300, this.H - 300);
      const g = this.gAt(x, y);
      if (g === GT.WATER || g === GT.ROAD || this.buildingAt(x, y)) continue;
      const rad = r.range(8, 20);
      this.addDecal({ t: 'crater', x, y, r: rad, a: r.range(0, TAU), old: true });
      this.addCover(x, y, rad * 0.8, 30);
    }
  }

  /* ----------------------------------------------------------- nav and cover */
  rebuildNav() {
    const { nw, nh, gw } = this;
    for (let ny = 0; ny < nh; ny++) for (let nx = 0; nx < nw; nx++) {
      let ci = 0, ct = 0, cw = 0;
      for (let k = 0; k < 4; k++) {
        const gx = nx * 2 + (k & 1), gy = ny * 2 + (k >> 1);
        const g = this.ground[gy * gw + gx];
        ci = Math.max(ci, COST_INF[g]); ct = Math.max(ct, COST_TRK[g]); cw = Math.max(cw, COST_WHL[g]);
      }
      const i = ny * nw + nx;
      this.inf[i] = ci; this.trk[i] = ct; this.whl[i] = cw;
    }
    this.forest.fill(0); this.hedge.fill(0); this.bld.fill(0); this.blockVeh.fill(0);
    for (const t of this.trees) if (t.alive) { const i = this.nIdx(t.x, t.y); if (i >= 0 && this.forest[i] < 250) this.forest[i]++; }
    for (const b of this.buildings) this.rasterBuilding(b);
    this.cover.fill(0);
    for (let i = 0; i < this.ground.length; i++) if (this.ground[i] === GT.TRENCH) this.cover[i] = 72;
    for (const s of this.segs) if (s.alive) this.rasterSeg(s, 1);
    for (const p of this.props) if (p.block && p.alive !== false) this.rasterProp(p);
    this.finishNav();
  }

  rasterBuilding(b) {
    for (let ny = Math.floor(b.y / NS); ny <= Math.floor((b.y + b.h - 1) / NS); ny++)
      for (let nx = Math.floor(b.x / NS); nx <= Math.floor((b.x + b.w - 1) / NS); nx++) {
        const i = ny * this.nw + nx;
        this.bld[i] = b.id;
      }
  }

  // Combine terrain cost with obstacles into the final per-cell costs.
  finishNav() {
    const { nw, nh } = this;
    for (let i = 0; i < nw * nh; i++) {
      const f = this.forest[i];
      if (f) {
        this.inf[i] = Math.max(this.inf[i], 12 + f);
        this.trk[i] = Math.min(254, Math.max(this.trk[i], 18 + f * 5));
        this.whl[i] = 255;
      }
    }
    for (let i = 0; i < nw * nh; i++) {
      if (this.extraInf[i]) this.inf[i] = Math.min(254, this.inf[i] + this.extraInf[i]);
      if (this.extraTrk[i]) this.trk[i] = Math.min(254, this.trk[i] + this.extraTrk[i]);
      if (this.extraWhl[i]) this.whl[i] = this.extraWhl[i] >= 255 ? 255 : Math.min(254, this.whl[i] + this.extraWhl[i]);
      if (this.blockVeh[i]) { this.trk[i] = 255; this.whl[i] = 255; }
    }
    // Buildings: impassable, and inflated for vehicles so hulls clear the walls.
    for (const b of this.buildings) {
      if (b.destroyed) {
        for (let ny = Math.floor(b.y / NS); ny <= Math.floor((b.y + b.h - 1) / NS); ny++)
          for (let nx = Math.floor(b.x / NS); nx <= Math.floor((b.x + b.w - 1) / NS); nx++) {
            const i = ny * nw + nx; this.inf[i] = 20; this.trk[i] = 40; this.whl[i] = 255;
          }
        continue;
      }
      for (let ny = Math.floor(b.y / NS); ny <= Math.floor((b.y + b.h - 1) / NS); ny++)
        for (let nx = Math.floor(b.x / NS); nx <= Math.floor((b.x + b.w - 1) / NS); nx++) this.inf[ny * nw + nx] = 255;
      for (let ny = Math.floor((b.y - 14) / NS); ny <= Math.floor((b.y + b.h + 13) / NS); ny++)
        for (let nx = Math.floor((b.x - 14) / NS); nx <= Math.floor((b.x + b.w + 13) / NS); nx++) {
          if (nx < 0 || ny < 0 || nx >= nw || ny >= nh) continue;
          this.trk[ny * nw + nx] = 255; this.whl[ny * nw + nx] = 255;
        }
    }
    // Water is inflated a little for vehicles too, so they don't hang over the bank.
    const trk2 = this.trk.slice(), whl2 = this.whl.slice();
    for (let ny = 1; ny < nh - 1; ny++) for (let nx = 1; nx < nw - 1; nx++) {
      const i = ny * nw + nx;
      if (this.inf[i] === 255 && !this.bld[i]) {
        for (let k = 0; k < 4; k++) {
          const j = i + [1, -1, nw, -nw][k];
          if (this.inf[j] !== 255) { trk2[j] = Math.max(trk2[j], 60); whl2[j] = Math.max(whl2[j], 80); }
        }
      }
    }
    this.trk.set(trk2); this.whl.set(whl2);
    // Map border.
    for (let nx = 0; nx < nw; nx++) for (const ny of [0, nh - 1]) { const i = ny * nw + nx; this.trk[i] = 255; this.whl[i] = 255; this.inf[i] = 255; }
    for (let ny = 0; ny < nh; ny++) for (const nx of [0, nw - 1]) { const i = ny * nw + nx; this.trk[i] = 255; this.whl[i] = 255; this.inf[i] = 255; }
    if (window.Path) Path.invalidate();
  }

  // Rasterise a linear obstacle into the cover grid and nav-cost extras. sign=1 adds, -1 removes.
  rasterSeg(s, sign) {
    const def = SEG[s.type];
    const len = Math.hypot(s.x1 - s.x0, s.y1 - s.y0);
    const n = Math.max(1, Math.ceil(len / 4));
    let lastN = -1;
    for (let k = 0; k <= n; k++) {
      const t = k / n, x = s.x0 + (s.x1 - s.x0) * t, y = s.y0 + (s.y1 - s.y0) * t;
      const gx = Math.floor(x / GS), gy = Math.floor(y / GS);
      if (gx < 0 || gy < 0 || gx >= this.gw || gy >= this.gh) continue;
      if (def.cover) {
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
          const xx = gx + ox, yy = gy + oy; if (xx < 0 || yy < 0 || xx >= this.gw || yy >= this.gh) continue;
          const i = yy * this.gw + xx;
          const v = ox === 0 && oy === 0 ? def.cover : Math.round(def.cover * 0.75);
          if (sign > 0) { if (this.cover[i] < v) this.cover[i] = v; }
          else this.cover[i] = this.ground[i] === GT.TRENCH ? 72 : 0;
        }
      }
      const ni = this.nIdx(x, y);
      if (ni < 0 || ni === lastN) continue;
      lastN = ni;
      if (sign > 0) {
        this.extraInf[ni] = Math.max(this.extraInf[ni], def.inf);
        this.extraTrk[ni] = Math.max(this.extraTrk[ni], def.trk);
        this.extraWhl[ni] = Math.max(this.extraWhl[ni], def.whl);
        if (def.sight) this.hedge[ni] = 1;
      } else {
        this.extraInf[ni] = 0; this.extraTrk[ni] = 0; this.extraWhl[ni] = 0; this.hedge[ni] = 0;
      }
    }
  }

  rasterProp(p) {
    const rad = p.type === 'wreck' ? 26 : 10;
    for (let y = p.y - rad; y <= p.y + rad; y += 8) for (let x = p.x - rad; x <= p.x + rad; x += 8) {
      const i = this.nIdx(x, y); if (i >= 0) this.blockVeh[i] = 1;
    }
    if (p.type === 'wreck') this.addCover(p.x, p.y, 30, 70);
  }

  addCover(x, y, rad, val) {
    for (let gy = Math.floor((y - rad) / GS); gy <= (y + rad) / GS; gy++) for (let gx = Math.floor((x - rad) / GS); gx <= (x + rad) / GS; gx++) {
      if (gx < 0 || gy < 0 || gx >= this.gw || gy >= this.gh) continue;
      if (Math.hypot(gx * GS + 4 - x, gy * GS + 4 - y) > rad) continue;
      const i = gy * this.gw + gx; if (this.cover[i] < val) this.cover[i] = val;
    }
  }

  // Something knocked down a hedge, wall or fence: open it up.
  breakSeg(s) {
    if (!s.alive) return;
    s.alive = false;
    this.rasterSeg(s, -1);
    // Re-add any neighbouring live segments the clear wiped.
    this.gridQuery(this.segGrid, Math.min(s.x0, s.x1) - 16, Math.min(s.y0, s.y1) - 16, Math.max(s.x0, s.x1) + 16, Math.max(s.y0, s.y1) + 16,
      (o) => { if (o.alive) this.rasterSeg(o, 1); }, ++G.stamp);
    this.navDirty = true;
    this.dirtyArea(Math.min(s.x0, s.x1) - 12, Math.min(s.y0, s.y1) - 12, Math.max(s.x0, s.x1) + 12, Math.max(s.y0, s.y1) + 12);
    const len = Math.hypot(s.x1 - s.x0, s.y1 - s.y0);
    for (let d = 0; d < len; d += 10) {
      const t = d / len;
      this.addDecal({ t: s.type === 'hedge' ? 'brush' : s.type === 'fence' ? 'planks' : 'rubble', x: s.x0 + (s.x1 - s.x0) * t, y: s.y0 + (s.y1 - s.y0) * t, r: 7, a: Math.random() * TAU });
    }
  }

  knockTree(t, ang) {
    if (!t.alive) return;
    t.alive = false;
    const i = this.nIdx(t.x, t.y); if (i >= 0 && this.forest[i]) this.forest[i]--;
    this.navDirty = true;
    this.dirtyArea(t.x - t.r * 2, t.y - t.r * 2, t.x + t.r * 2.2, t.y + t.r * 2.2, true);
    this.addDecal({ t: 'log', x: t.x, y: t.y, r: t.r * 1.7, a: ang === undefined ? Math.random() * TAU : ang, tree: t.type });
  }

  // Cheap re-derivation of costs after things get smashed (called at most every second).
  refreshNav() {
    if (!this.navDirty) return;
    this.navDirty = false;
    const { nw, nh, gw } = this;
    for (let ny = 0; ny < nh; ny++) for (let nx = 0; nx < nw; nx++) {
      let ci = 0, ct = 0, cw = 0;
      for (let k = 0; k < 4; k++) {
        const g = this.ground[(ny * 2 + (k >> 1)) * gw + nx * 2 + (k & 1)];
        ci = Math.max(ci, COST_INF[g]); ct = Math.max(ct, COST_TRK[g]); cw = Math.max(cw, COST_WHL[g]);
      }
      const i = ny * nw + nx; this.inf[i] = ci; this.trk[i] = ct; this.whl[i] = cw;
    }
    this.finishNav();
  }

  /* ---------------------------------------------------------- line of sight */
  // Returns 0..1: how much of a line can be seen through (1 = clear).
  sight(x0, y0, x1, y1, ignoreA, ignoreB) {
    const dx = x1 - x0, dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    const steps = Math.ceil(len / 12);
    let vis = 1;
    let lastH = -1;
    for (let k = 1; k < steps; k++) {
      const t = k / steps;
      const i = this.nIdx(x0 + dx * t, y0 + dy * t);
      if (i < 0) return 0;
      const b = this.bld[i];
      if (b && b !== ignoreA && b !== ignoreB && !this.buildings[b - 1].destroyed) {
        const bb = this.buildings[b - 1];
        const px = x0 + dx * t, py = y0 + dy * t;
        if (px > bb.x && px < bb.x + bb.w && py > bb.y && py < bb.y + bb.h) return 0;
      }
      const f = this.forest[i];
      if (f) vis -= f * 0.05;
      if (this.hedge[i] && i !== lastH) { vis -= 0.3; lastH = i; }
      if (vis <= 0.05) return 0;
    }
    for (const c of this.smokeClouds) {
      const d2 = U.segDist2(c.x, c.y, x0, y0, x1, y1);
      const r2 = c.r * c.r;
      if (d2 < r2) vis -= c.density * (1 - d2 / r2) * 1.6;
      if (vis <= 0.05) return 0;
    }
    return vis;
  }

  /* ------------------------------------------------------------------ decals */
  addDecal(d) {
    const r = (d.r || 4) + 4;
    const cx0 = Math.floor((d.x - r) / CHUNK), cx1 = Math.floor((d.x + r) / CHUNK);
    const cy0 = Math.floor((d.y - r) / CHUNK), cy1 = Math.floor((d.y + r) / CHUNK);
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const key = cy * 1000 + cx;
      let list = this.decals.get(key);
      if (!list) { list = []; this.decals.set(key, list); }
      if (d.t === 'track' && list.length > 4000) {
        const j = list.findIndex((o) => o.t === 'track'); if (j >= 0) list.splice(j, 1);
      }
      list.push(d);
      const ch = this.chunks.get(key);
      if (ch) Art.decal(ch.ctx, d, cx * CHUNK, cy * CHUNK, 1);
    }
    if (this.lowres && d.t !== 'track' && d.t !== 'blood') Art.decal(this.lowctx, d, 0, 0, 1 / LOWRES);
  }

  // Mark cached ground / canopy tiles over an area for rebuilding. The old
  // image stays on screen until the new one is ready.
  dirtyArea(x0, y0, x1, y1, canopyOnly) {
    for (let cy = Math.floor(y0 / CHUNK); cy <= Math.floor(y1 / CHUNK); cy++) for (let cx = Math.floor(x0 / CHUNK); cx <= Math.floor(x1 / CHUNK); cx++) {
      const key = cy * 1000 + cx;
      if (!canopyOnly) { const ch = this.chunks.get(key); if (ch) ch.dirty = true; }
      const cn = this.canopies.get(key); if (cn) cn.dirty = true;
    }
  }

  getChunk(cx, cy, force) {
    const key = cy * 1000 + cx;
    let ch = this.chunks.get(key);
    if (ch && !(ch.dirty && this.chunkBudget > 0)) { ch.used = G.frame; return ch; }
    if (!ch && !force && this.chunkBudget <= 0) return null;
    this.chunkBudget--;
    ch = Art.terrainChunk(this, cx, cy);
    ch.used = G.frame;
    this.chunks.set(key, ch);
    const list = this.decals.get(key);
    if (list) for (const d of list) Art.decal(ch.ctx, d, cx * CHUNK, cy * CHUNK, 1);
    // Walls, hedges, fences, sandbags and wire are baked into the ground tile.
    ch.ctx.save(); ch.ctx.translate(-cx * CHUNK, -cy * CHUNK);
    Render.segsInto(ch.ctx, cx * CHUNK, cy * CHUNK, (cx + 1) * CHUNK, (cy + 1) * CHUNK, false);
    ch.ctx.restore();
    if (this.chunks.size > 56) {
      let oldest = null;
      for (const [k, c] of this.chunks) if (!oldest || c.used < oldest[1].used) oldest = [k, c];
      if (oldest && oldest[1].used < G.frame) this.chunks.delete(oldest[0]);
    }
    return ch;
  }

  // Tree shadows and canopies for one tile, on a transparent canvas.
  getCanopy(cx, cy) {
    const key = cy * 1000 + cx;
    let cn = this.canopies.get(key);
    if (cn && !(cn.dirty && this.canopyBudget > 0)) { cn.used = G.frame; return cn; }
    if (!cn && this.canopyBudget <= 0) return null;
    this.canopyBudget--;
    const x0 = cx * CHUNK, y0 = cy * CHUNK;
    const trees = [];
    this.gridQuery(this.treeGrid, x0 - 60, y0 - 60, x0 + CHUNK + 60, y0 + CHUNK + 60, (t) => { if (t.alive) trees.push(t); }, ++G.stamp);
    cn = { used: G.frame, c: null };
    if (trees.length) {
      cn.c = cnv(CHUNK, CHUNK);
      const ctx = cn.c.getContext('2d');
      ctx.translate(-x0, -y0);
      Render.treesInto(ctx, trees, 1);
    }
    this.canopies.set(key, cn);
    if (this.canopies.size > 64) {
      let oldest = null;
      for (const [k, c] of this.canopies) if (!oldest || c.used < oldest[1].used) oldest = [k, c];
      if (oldest && oldest[1].used < G.frame) this.canopies.delete(oldest[0]);
    }
    return cn;
  }

  buildLowres() {
    const lw = Math.ceil(this.W / LOWRES), lh = Math.ceil(this.H / LOWRES);
    const c = document.createElement('canvas'); c.width = lw; c.height = lh;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(lw, lh);
    const d = img.data;
    const out = [0, 0, 0];
    for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) {
      Art.groundColor(this, x * LOWRES + 1, y * LOWRES + 1, out);
      const i = (y * lw + x) * 4;
      d[i] = out[0]; d[i + 1] = out[1]; d[i + 2] = out[2]; d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    ctx.save(); ctx.scale(1 / LOWRES, 1 / LOWRES);
    Art.terrainDetails(this, ctx, 0, 0, this.W, this.H, true);
    ctx.restore();
    // Field boundaries and woods, for the zoomed-out view and the minimap.
    ctx.save(); ctx.scale(1 / LOWRES, 1 / LOWRES);
    Render.segsInto(ctx, 0, 0, this.W, this.H, true);
    const trees = [];
    this.gridQuery(this.treeGrid, 0, 0, this.W, this.H, (t) => { if (t.alive) trees.push(t); }, ++G.stamp);
    Render.treesInto(ctx, trees, 1);
    ctx.restore();
    this.lowres = c; this.lowctx = ctx;
    for (const [, list] of this.decals) for (const dd of list) if (dd.old) Art.decal(ctx, dd, 0, 0, 1 / LOWRES);
  }
}
