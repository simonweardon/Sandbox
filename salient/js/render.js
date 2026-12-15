'use strict';
/*
 * render.js — draws a frame: ground, decals, obstacles, wrecks, vehicles and
 * soldiers, building interiors under see-through roofs, tree canopies, smoke and
 * fire, tracers, aircraft and their shadows, birds, drifting cloud shadows, fog of
 * war, time-of-day grading and rain, then the in-world interface.
 */

const Render = {
  init(cv) {
    this.cv = cv;
    this.ctx = cv.getContext('2d');
    this.fog = document.createElement('canvas');
    this.fctx = this.fog.getContext('2d');
    this.rainDrops = [];
    for (let i = 0; i < 320; i++) this.rainDrops.push({ x: Math.random(), y: Math.random(), s: 0.6 + Math.random() * 0.6 });
    // Soft disc used to punch vision holes in the fog.
    const fs = cnv(128, 128), fx = fs.getContext('2d');
    const g = fx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.7, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    fx.fillStyle = g; fx.fillRect(0, 0, 128, 128);
    this.fogSpr = fs;
    // Cloud shadow.
    const cs = cnv(256, 256), cx = cs.getContext('2d');
    const r = RNG(99);
    for (let i = 0; i < 14; i++) {
      const x = 128 + r.range(-60, 60), y = 128 + r.range(-50, 50), rr = r.range(40, 90);
      const gg = cx.createRadialGradient(x, y, 0, x, y, rr);
      gg.addColorStop(0, 'rgba(0,0,0,0.35)'); gg.addColorStop(1, 'rgba(0,0,0,0)');
      cx.fillStyle = gg; cx.beginPath(); cx.arc(x, y, rr, 0, TAU); cx.fill();
    }
    this.cloudSpr = cs;
    this.resize();
    addEventListener('resize', () => this.resize());
  },

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.cv.width = Math.floor(innerWidth * this.dpr); this.cv.height = Math.floor(innerHeight * this.dpr);
    this.cv.style.width = innerWidth + 'px'; this.cv.style.height = innerHeight + 'px';
    this.fog.width = Math.ceil(innerWidth / 4); this.fog.height = Math.ceil(innerHeight / 4);
    const v = cnv(innerWidth, innerHeight), vx = v.getContext('2d');
    const g = vx.createRadialGradient(innerWidth / 2, innerHeight / 2, Math.min(innerWidth, innerHeight) * 0.35, innerWidth / 2, innerHeight / 2, Math.max(innerWidth, innerHeight) * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.45)');
    vx.fillStyle = g; vx.fillRect(0, 0, innerWidth, innerHeight);
    this.vignette = v;
  },

  frame(dt) {
    const ctx = this.ctx, c = G.cam, z = c.zoom, dpr = this.dpr;
    const sh = G.shake > 0.05 ? G.shake : 0;
    const sx = sh ? rand(-sh, sh) : 0, sy = sh ? rand(-sh, sh) : 0;
    const hw = innerWidth / 2 / z, hh = innerHeight / 2 / z;
    const view = { x0: c.x - hw, y0: c.y - hh, x1: c.x + hw, y1: c.y + hh };
    G.view = view;
    this.view = view;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#1b1d18'; ctx.fillRect(0, 0, innerWidth, innerHeight);
    ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * (innerWidth / 2 - c.x * z + sx), dpr * (innerHeight / 2 - c.y * z + sy));
    this.terrain(ctx, view, z);
    this.water(ctx, view);
    this.zonesGround(ctx);
    this.corpses(ctx, view, z);
    this.bridges(ctx, view);
    this.props(ctx, view, false, z);
    this.selRings(ctx, z);
    this.buildingShadows(ctx, view);
    this.vehicles(ctx, view, dt, true);
    this.ghosts(ctx, view);
    this.vehicles(ctx, view, dt, false);
    this.soldiers(ctx, view, z);
    FX.draw(ctx, view, 0);
    this.buildings(ctx, view, z);
    this.trees(ctx, view, z);
    this.props(ctx, view, true, z);
    this.projectiles(ctx, view);
    FX.draw(ctx, view, 1);
    FX.drawTracers(ctx);
    this.planes(ctx, view);
    this.birds(ctx, view, z);
    this.clouds(ctx, view, dt);
    // Screen-space passes.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.fogOfWar(ctx, z);
    this.grading(ctx, dt);
    this.worldUI(ctx, z, dt);
  },

  /* ---------------------------------------------------------------- ground */
  terrain(ctx, v, z) {
    const m = G.map;
    if (z < 0.45) {
      ctx.imageSmoothingEnabled = true;
      const x0 = Math.max(0, v.x0), y0 = Math.max(0, v.y0), x1 = Math.min(m.W, v.x1), y1 = Math.min(m.H, v.y1);
      ctx.drawImage(m.lowres, x0 / LOWRES, y0 / LOWRES, (x1 - x0) / LOWRES, (y1 - y0) / LOWRES, x0, y0, x1 - x0, y1 - y0);
      return;
    }
    const cx0 = Math.max(0, Math.floor(v.x0 / CHUNK)), cx1 = Math.min(Math.ceil(m.W / CHUNK) - 1, Math.floor(v.x1 / CHUNK));
    const cy0 = Math.max(0, Math.floor(v.y0 / CHUNK)), cy1 = Math.min(Math.ceil(m.H / CHUNK) - 1, Math.floor(v.y1 / CHUNK));
    // Generate the chunk nearest the centre first.
    const order = [];
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) order.push([cx, cy, Math.hypot((cx + 0.5) * CHUNK - G.cam.x, (cy + 0.5) * CHUNK - G.cam.y)]);
    order.sort((a, b) => a[2] - b[2]);
    for (const [cx, cy] of order) {
      const ch = m.getChunk(cx, cy, false);
      const x = cx * CHUNK, y = cy * CHUNK;
      if (ch) ctx.drawImage(ch.c, x, y, CHUNK + 0.75, CHUNK + 0.75);
      else ctx.drawImage(m.lowres, x / LOWRES, y / LOWRES, CHUNK / LOWRES, CHUNK / LOWRES, x, y, CHUNK + 0.75, CHUNK + 0.75);
    }
  },

  // Animated glints drifting downstream.
  water(ctx, v) {
    const m = G.map;
    if (G.cam.zoom < 0.5) return;
    const t = G.time;
    ctx.strokeStyle = 'rgba(210,230,230,0.16)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = Math.floor(v.x0 / 30) * 30; x < v.x1; x += 30) {
      const ry = m.riverY(x), rw = m.riverW(x) / 2;
      if (ry + rw < v.y0 || ry - rw > v.y1) continue;
      for (let k = -2; k <= 2; k++) {
        const ph = (x * 0.37 + k * 13.1) % 1;
        const xx = x + ((t * 9 + ph * 30) % 30);
        const yy = m.riverY(xx) + k * rw * 0.38 + Math.sin(t * 0.7 + x * 0.1 + k) * 2;
        if (m.gAt(xx, yy) !== GT.WATER) continue;
        ctx.moveTo(xx, yy); ctx.lineTo(xx + 6 + (k & 1) * 4, yy);
      }
    }
    ctx.stroke();
  },

  zonesGround(ctx) {
    const P = G.player;
    for (const zn of G.map.zones) {
      const col = zn.owner === P ? FACTIONS[G.sides[P].faction].color : zn.owner === 1 - P ? FACTIONS[G.sides[1 - P].faction].color : '#e8e4d0';
      ctx.save();
      ctx.globalAlpha = 0.07; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(zn.x, zn.y, zn.r, 0, TAU); ctx.fill();
      ctx.globalAlpha = 0.5; ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.setLineDash([14, 10]);
      ctx.lineDashOffset = -G.time * 6;
      ctx.beginPath(); ctx.arc(zn.x, zn.y, zn.r, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
      // Flag pole and flag.
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(zn.x, zn.y); ctx.lineTo(zn.x + 12, zn.y + 10); ctx.stroke();
      ctx.fillStyle = '#ddd'; ctx.beginPath(); ctx.arc(zn.x, zn.y, 2, 0, TAU); ctx.fill();
      if (zn.owner >= 0) {
        const f = G.sides[zn.owner].faction;
        const wave = (k) => Math.sin(G.time * 5 + k) * 1.5;
        ctx.fillStyle = f === 'allies' ? '#3c5a96' : '#9a2a22';
        ctx.beginPath(); ctx.moveTo(zn.x, zn.y - 1); ctx.lineTo(zn.x + 9, zn.y - 4 + wave(0)); ctx.lineTo(zn.x + 18, zn.y - 1 + wave(1)); ctx.lineTo(zn.x + 18, zn.y + 9 + wave(1)); ctx.lineTo(zn.x + 9, zn.y + 6 + wave(0)); ctx.lineTo(zn.x, zn.y + 9); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#f2f0e6';
        if (f === 'allies') { ctx.beginPath(); ctx.arc(zn.x + 9, zn.y + 3 + wave(0) * 0.5, 2.4, 0, TAU); ctx.fill(); }
        else { ctx.fillRect(zn.x + 7, zn.y + 1 + wave(0) * 0.5, 4, 4); }
      }
      ctx.restore();
    }
  },

  corpses(ctx, v, z) {
    for (const c of G.corpses) {
      if (c.x < v.x0 - 10 || c.x > v.x1 + 10 || c.y < v.y0 - 10 || c.y > v.y1 + 10) continue;
      if (c.side !== G.player && G.time - c.t > 0 && !this.nearFriend(c.x, c.y)) { /* the dead stay where they fell */ }
      const F = FACTIONS[c.fac];
      ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.a);
      ctx.fillStyle = 'rgba(70,12,10,0.5)'; ctx.beginPath(); ctx.ellipse(-1, 1, 6, 4, 0, 0, TAU); ctx.fill();
      if (z < 0.45) { ctx.fillStyle = F.uniform2; ctx.fillRect(-4, -2, 8, 4); ctx.restore(); continue; }
      ctx.strokeStyle = F.uniform2; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-3, -1.5); ctx.lineTo(-8, c.flip ? -3.5 : -2); ctx.moveTo(-3, 1.5); ctx.lineTo(-8, c.flip ? 1 : 3); ctx.stroke();
      ctx.fillStyle = INF[c.type].tanker ? F.crewJacket : F.uniform; ctx.beginPath(); ctx.ellipse(0, 0, 4, 2.8, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = F.uniform; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(1, -2.4); ctx.lineTo(4, c.flip ? -6 : -4); ctx.moveTo(1, 2.4); ctx.lineTo(3, 5); ctx.stroke();
      ctx.fillStyle = F.skin; ctx.beginPath(); ctx.arc(4.6, 0, 1.7, 0, TAU); ctx.fill();
      ctx.fillStyle = F.helmet; ctx.beginPath(); ctx.arc(c.flip ? 7 : 4.8, c.flip ? 3 : 0, 2.3, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#3a2c1e'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-2, 4); ctx.lineTo(6, 6.5); ctx.stroke();
      ctx.restore();
    }
  },
  nearFriend() { return true; },

  bridges(ctx, v) {
    for (const b of G.map.bridges) {
      if (b.x + 80 < v.x0 || b.x - 80 > v.x1 || b.y + b.len < v.y0 || b.y - b.len > v.y1) continue;
      ctx.save(); ctx.translate(b.x, b.y);
      const hw = b.wid / 2, hl = b.len / 2;
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(-hw + 6, -hl + 4, b.wid, b.len);
      if (b.stone) {
        ctx.fillStyle = '#8c8679'; ctx.fillRect(-hw, -hl, b.wid, b.len);
        ctx.strokeStyle = 'rgba(40,36,30,0.25)'; ctx.lineWidth = 0.6;
        for (let y = -hl; y < hl; y += 5) for (let x = -hw + ((y / 5) & 1) * 4; x < hw; x += 8) ctx.strokeRect(x, y, 8, 5);
        ctx.fillStyle = '#a49d8e'; ctx.fillRect(-hw, -hl, 4, b.len); ctx.fillRect(hw - 4, -hl, 4, b.len);
        ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(-hw + 4, -hl, 1.5, b.len); ctx.fillRect(hw - 5.5, -hl, 1.5, b.len);
        // Piers seen through the gaps.
        ctx.fillStyle = 'rgba(0,0,0,0.2)'; for (const y of [-hl / 3, hl / 3]) ctx.fillRect(-hw - 3, y - 4, b.wid + 6, 8);
      } else {
        ctx.fillStyle = '#6d5a42'; ctx.fillRect(-hw, -hl, b.wid, b.len);
        ctx.strokeStyle = 'rgba(30,22,14,0.45)'; ctx.lineWidth = 0.7;
        for (let y = -hl; y < hl; y += 3) { ctx.beginPath(); ctx.moveTo(-hw, y); ctx.lineTo(hw, y); ctx.stroke(); }
        ctx.fillStyle = '#4e3e2c';
        for (let y = -hl; y <= hl; y += 14) { ctx.fillRect(-hw - 1, y - 1.5, 3, 3); ctx.fillRect(hw - 2, y - 1.5, 3, 3); }
        ctx.strokeStyle = '#5a4a36'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-hw, -hl); ctx.lineTo(-hw, hl); ctx.moveTo(hw, -hl); ctx.lineTo(hw, hl); ctx.stroke();
      }
      ctx.restore();
    }
  },

  // Draws every live wall, hedge, fence, sandbag line and wire run in a box.
  // Used when baking ground tiles and the overview map, not every frame.
  segsInto(ctx, x0, y0, x1, y1, simple) {
    const m = G.map;
    m.gridQuery(m.segGrid, x0 - 20, y0 - 20, x1 + 20, y1 + 20, (s) => {
      if (!s.alive) return;
      const dx = s.x1 - s.x0, dy = s.y1 - s.y0, len = Math.hypot(dx, dy);
      const a = Math.atan2(dy, dx);
      const def = SEG[s.type];
      ctx.lineCap = 'round';
      if (simple) {
        ctx.strokeStyle = def.col; ctx.lineWidth = s.type === 'hedge' ? 7 : s.type === 'fence' || s.type === 'wire' ? 1.2 : 4;
        ctx.beginPath(); ctx.moveTo(s.x0, s.y0); ctx.lineTo(s.x1, s.y1); ctx.stroke();
        return;
      }
      const r = RNG(s.seed);
      switch (s.type) {
        case 'wall': {
          ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(s.x0 + 2, s.y0 + 2); ctx.lineTo(s.x1 + 2, s.y1 + 2); ctx.stroke();
          ctx.strokeStyle = '#7f786a'; ctx.lineWidth = 4.6; ctx.beginPath(); ctx.moveTo(s.x0, s.y0); ctx.lineTo(s.x1, s.y1); ctx.stroke();
          ctx.save(); ctx.translate(s.x0, s.y0); ctx.rotate(a);
          for (let d = 0; d < len; d += 3.5) {
            ctx.fillStyle = ['#9a9282', '#8b8474', '#a7a090', '#868070'][(d * 7 + s.seed) % 4 | 0];
            ctx.fillRect(d, -2 + ((d / 3.5) & 1) * 0.6, 3, 1.8); ctx.fillRect(d + 1.5, 0.2, 3, 1.8);
          }
          ctx.fillStyle = 'rgba(255,255,240,0.12)'; ctx.fillRect(0, -2.3, len, 1);
          ctx.restore();
          break;
        }
        case 'sandbag': {
          ctx.save(); ctx.translate(s.x0, s.y0); ctx.rotate(a);
          ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(1, -2, len, 7);
          for (let d = 0; d < len; d += 5.5) for (const row of [-2.5, 2.2]) {
            const o = row > 0 ? 2.7 : 0;
            ctx.fillStyle = (Math.floor(d / 5.5) + (row > 0)) % 2 ? '#a69571' : '#978863';
            ctx.beginPath(); ctx.ellipse(d + o, row, 3, 2.3, 0, 0, TAU); ctx.fill();
            ctx.strokeStyle = 'rgba(50,40,24,0.5)'; ctx.lineWidth = 0.4; ctx.stroke();
          }
          ctx.restore();
          break;
        }
        case 'hedge': {
          ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 11; ctx.beginPath(); ctx.moveTo(s.x0 + 3, s.y0 + 3); ctx.lineTo(s.x1 + 3, s.y1 + 3); ctx.stroke();
          ctx.strokeStyle = '#2c3d1c'; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(s.x0, s.y0); ctx.lineTo(s.x1, s.y1); ctx.stroke();
          const ca = Math.cos(a), sa = Math.sin(a);
          for (let d = 0; d < len; d += 4) {
            const off = r.range(-2.5, 2.5), rr = r.range(3, 5.2);
            const x = s.x0 + ca * d - sa * off, y = s.y0 + sa * d + ca * off;
            ctx.fillStyle = ['#3d5426', '#47602c', '#334a20', '#526a30'][r.int(0, 3)];
            ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.fill();
            if (r.chance(0.5)) { ctx.fillStyle = 'rgba(170,200,110,0.18)'; ctx.beginPath(); ctx.arc(x - 1, y - 1, rr * 0.45, 0, TAU); ctx.fill(); }
          }
          break;
        }
        case 'fence': {
          ctx.save(); ctx.translate(s.x0, s.y0); ctx.rotate(a);
          ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(1, 1.5); ctx.lineTo(len + 1, 1.5); ctx.stroke();
          ctx.strokeStyle = '#7a6244'; ctx.lineWidth = 0.9;
          ctx.beginPath(); ctx.moveTo(0, -0.8); ctx.lineTo(len, -0.8); ctx.moveTo(0, 0.8); ctx.lineTo(len, 0.8); ctx.stroke();
          ctx.fillStyle = '#4e3c28';
          for (let d = 0; d < len; d += 10) ctx.fillRect(d - 1, -1.4, 2, 2.8);
          ctx.restore();
          break;
        }
        case 'wire': {
          ctx.save(); ctx.translate(s.x0, s.y0); ctx.rotate(a);
          ctx.strokeStyle = 'rgba(110,106,100,0.85)'; ctx.lineWidth = 0.5;
          ctx.beginPath();
          for (let d = 0; d < len; d += 3) { ctx.lineTo(d, Math.sin(d * 1.7) * 3); }
          ctx.stroke();
          ctx.beginPath();
          for (let d = 0; d < len; d += 3) { ctx.lineTo(d, Math.cos(d * 1.3) * 2.6); }
          ctx.stroke();
          ctx.strokeStyle = '#4a3a28'; ctx.lineWidth = 1;
          for (let d = 0; d < len; d += 16) { ctx.beginPath(); ctx.moveTo(d - 2, -3); ctx.lineTo(d + 2, 3); ctx.moveTo(d + 2, -3); ctx.lineTo(d - 2, 3); ctx.stroke(); }
          ctx.restore();
          break;
        }
      }
    }, ++G.stamp);
  },

  props(ctx, v, tall, z) {
    const m = G.map;
    const st = ++G.stamp;
    m.gridQuery(m.propGrid, v.x0 - 40, v.y0 - 40, v.x1 + 40, v.y1 + 40, (p) => {
      const isTall = p.type === 'pole';
      if (isTall !== tall) return;
      if (z < 0.45 && p.type !== 'wreck' && p.type !== 'tent' && p.type !== 'hay') return;
      if (p.alive === false && p.type !== 'pole' && p.type !== 'hay') return;
      ctx.save(); ctx.translate(p.x, p.y);
      const s = p.s || 1;
      switch (p.type) {
        case 'rock':
          ctx.rotate(p.a); ctx.scale(s, s);
          ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(1.5, 1.5, 5, 3.5, 0, 0, TAU); ctx.fill();
          ctx.fillStyle = '#8a877e'; ctx.beginPath(); ctx.moveTo(-5, 0); ctx.lineTo(-2, -3.5); ctx.lineTo(3, -3); ctx.lineTo(5, 0.5); ctx.lineTo(1, 3); ctx.lineTo(-3, 2.5); ctx.closePath(); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.beginPath(); ctx.moveTo(-2, -3.5); ctx.lineTo(3, -3); ctx.lineTo(0, -0.5); ctx.closePath(); ctx.fill();
          break;
        case 'hay':
          if (p.alive === false) { ctx.fillStyle = 'rgba(20,16,10,0.6)'; ctx.beginPath(); ctx.arc(0, 0, 7 * s, 0, TAU); ctx.fill(); break; }
          ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.arc(2.5, 2.5, 7 * s, 0, TAU); ctx.fill();
          ctx.fillStyle = '#c8a95c'; ctx.beginPath(); ctx.arc(0, 0, 7 * s, 0, TAU); ctx.fill();
          ctx.strokeStyle = 'rgba(120,90,40,0.6)'; ctx.lineWidth = 0.6;
          ctx.beginPath(); for (let k = 0; k < 18; k++) { const a = k * 0.6, r2 = k * 0.36 * s; ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2); } ctx.stroke();
          ctx.fillStyle = 'rgba(255,240,190,0.2)'; ctx.beginPath(); ctx.arc(-2, -2, 3 * s, 0, TAU); ctx.fill();
          break;
        case 'crate':
          ctx.rotate(p.a);
          ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(-3, -3, 8, 8);
          ctx.fillStyle = '#8a6a44'; ctx.fillRect(-4, -4, 8, 8);
          ctx.strokeStyle = '#5a4228'; ctx.lineWidth = 0.6; ctx.strokeRect(-4, -4, 8, 8); ctx.beginPath(); ctx.moveTo(-4, -4); ctx.lineTo(4, 4); ctx.moveTo(4, -4); ctx.lineTo(-4, 4); ctx.stroke();
          break;
        case 'ammo':
          ctx.rotate(p.a);
          ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(-4, -2, 10, 6);
          ctx.fillStyle = '#4e5a32'; ctx.fillRect(-5, -3, 10, 6);
          ctx.fillStyle = '#d8d0a0'; ctx.fillRect(-3, -1, 6, 1);
          ctx.strokeStyle = '#2e3420'; ctx.lineWidth = 0.5; ctx.strokeRect(-5, -3, 10, 6);
          break;
        case 'barrel':
          ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.arc(1.5, 1.5, 3.2, 0, TAU); ctx.fill();
          ctx.fillStyle = '#4a5a3a'; ctx.beginPath(); ctx.arc(0, 0, 3.2, 0, TAU); ctx.fill();
          ctx.strokeStyle = '#2a3220'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.arc(0, 0, 2.2, 0, TAU); ctx.stroke();
          ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(1, -1, 0.6, 0, TAU); ctx.fill();
          break;
        case 'woodpile':
          ctx.rotate(p.a);
          ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(-5, -2, 12, 7);
          for (let i = 0; i < 6; i++) { ctx.fillStyle = '#7a5a38'; ctx.beginPath(); ctx.arc(-4 + (i % 3) * 4, -1 + Math.floor(i / 3) * 3.5, 1.8, 0, TAU); ctx.fill(); ctx.fillStyle = '#b08a5a'; ctx.beginPath(); ctx.arc(-4 + (i % 3) * 4, -1 + Math.floor(i / 3) * 3.5, 0.9, 0, TAU); ctx.fill(); }
          break;
        case 'cart':
          ctx.rotate(p.a);
          ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(-6, -3, 14, 9);
          ctx.fillStyle = '#6a5034'; ctx.fillRect(-7, -4, 12, 8);
          ctx.strokeStyle = '#4a3622'; ctx.lineWidth = 0.6; for (let x = -7; x < 5; x += 2.4) { ctx.beginPath(); ctx.moveTo(x, -4); ctx.lineTo(x, 4); ctx.stroke(); }
          ctx.fillStyle = '#3a2a1a'; ctx.fillRect(-2, -5.5, 4, 1.5); ctx.fillRect(-2, 4, 4, 1.5);
          ctx.strokeStyle = '#5a4430'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(5, -2); ctx.lineTo(14, -1.5); ctx.moveTo(5, 2); ctx.lineTo(14, 1.5); ctx.stroke();
          break;
        case 'well':
          ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.arc(1.5, 1.5, 5, 0, TAU); ctx.fill();
          ctx.fillStyle = '#8a8476'; ctx.beginPath(); ctx.arc(0, 0, 5, 0, TAU); ctx.fill();
          ctx.fillStyle = '#1e2224'; ctx.beginPath(); ctx.arc(0, 0, 3, 0, TAU); ctx.fill();
          ctx.strokeStyle = '#5a4430'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(6, 0); ctx.stroke();
          break;
        case 'tent':
          ctx.rotate(p.a);
          ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(-10, -7, 24, 17);
          ctx.fillStyle = '#6e6a48'; ctx.fillRect(-12, -8, 24, 8); ctx.fillStyle = '#5a5638'; ctx.fillRect(-12, 0, 24, 8);
          ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 0.6; ctx.strokeRect(-12, -8, 24, 16); ctx.beginPath(); ctx.moveTo(-12, 0); ctx.lineTo(12, 0); ctx.stroke();
          break;
        case 'hedgehog':
          ctx.rotate(p.a);
          ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2.4;
          ctx.beginPath(); ctx.moveTo(-5, -5); ctx.lineTo(7, 7); ctx.moveTo(7, -5); ctx.lineTo(-5, 7); ctx.moveTo(1, -6); ctx.lineTo(1, 8); ctx.stroke();
          ctx.strokeStyle = '#4c4a46'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(-6, -6); ctx.lineTo(6, 6); ctx.moveTo(6, -6); ctx.lineTo(-6, 6); ctx.moveTo(0, -7); ctx.lineTo(0, 7); ctx.stroke();
          ctx.strokeStyle = 'rgba(160,90,50,0.6)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(-6, -6); ctx.lineTo(0, 0); ctx.stroke();
          break;
        case 'wreck': {
          const key = ['sherman', 'pz4', 'stuart', 'halftrack', 'sdkfz251'][p.seed % 5];
          const art = Art.vehicle(key, VEH[key].faction);
          ctx.rotate(p.a);
          ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(-VEH[key].L / 2 + 3, -VEH[key].Wd / 2 + 3, VEH[key].L, VEH[key].Wd);
          ctx.scale(1 / SPR, 1 / SPR);
          ctx.drawImage(art.hullWreck, -art.hcx * SPR, -art.hcy * SPR);
          if (art.turretWreck && p.seed % 3) { ctx.rotate(p.seed * 0.7); ctx.drawImage(art.turretWreck, -art.turret.cx * SPR, -art.turret.cy * SPR); }
          break;
        }
        case 'pole': {
          if (p.alive === false) {
            ctx.rotate(p.a + 0.4);
            ctx.fillStyle = '#4a3a28'; ctx.fillRect(0, -1, 22, 2);
            break;
          }
          // Shadow, crossarm and insulators; wires drawn separately.
          ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(16, 13); ctx.stroke();
          ctx.fillStyle = '#4a3a28'; ctx.beginPath(); ctx.arc(0, 0, 1.8, 0, TAU); ctx.fill();
          ctx.save(); ctx.rotate(p.a + Math.PI / 2);
          ctx.fillStyle = '#5a4630'; ctx.fillRect(-5, -0.8, 10, 1.6);
          ctx.fillStyle = '#e0e0d8'; ctx.fillRect(-4.5, -1, 1, 1); ctx.fillRect(3.5, -1, 1, 1);
          ctx.restore();
          break;
        }
      }
      ctx.restore();
    }, st);
    if (tall && G.cam.zoom > 0.4) {
      // Telegraph wires sagging between poles, with their shadows.
      for (const chain of G.map.poles) {
        for (let i = 0; i < chain.length - 1; i++) {
          const a = chain[i], b = chain[i + 1];
          if (a.alive === false || b.alive === false) continue;
          if (Math.max(a.x, b.x) < v.x0 || Math.min(a.x, b.x) > v.x1 || Math.max(a.y, b.y) < v.y0 || Math.min(a.y, b.y) > v.y1) continue;
          for (const off of [-4, 4]) {
            const ox = -Math.sin(a.a + Math.PI / 2) * 0, oy = 0;
            const pa = { x: a.x + Math.cos(a.a + Math.PI / 2) * off, y: a.y + Math.sin(a.a + Math.PI / 2) * off };
            const pb = { x: b.x + Math.cos(b.a + Math.PI / 2) * off, y: b.y + Math.sin(b.a + Math.PI / 2) * off };
            ctx.strokeStyle = 'rgba(0,0,0,0.15)'; ctx.lineWidth = 0.6;
            ctx.beginPath(); ctx.moveTo(pa.x + 16, pa.y + 13); ctx.quadraticCurveTo((pa.x + pb.x) / 2 + 10, (pa.y + pb.y) / 2 + 8, pb.x + 16, pb.y + 13); ctx.stroke();
            ctx.strokeStyle = 'rgba(30,30,30,0.6)'; ctx.lineWidth = 0.45;
            ctx.beginPath(); ctx.moveTo(pa.x + ox, pa.y + oy); ctx.quadraticCurveTo((pa.x + pb.x) / 2 + 2, (pa.y + pb.y) / 2 + 3, pb.x, pb.y); ctx.stroke();
          }
        }
      }
    }
  },

  /* --------------------------------------------------------------- units */
  selRings(ctx, z) {
    ctx.lineWidth = 1.4 / Math.min(1, z);
    for (const u of G.sel) {
      if (!u.alive) continue;
      ctx.strokeStyle = 'rgba(140,255,120,0.9)';
      if (u.kind === 'veh') {
        ctx.save(); ctx.translate(u.x, u.y); ctx.rotate(u.ang);
        const l = u.def.L / 2 + 5, w = u.def.Wd / 2 + 5;
        ctx.beginPath();
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { ctx.moveTo(sx * l, sy * (w - 5)); ctx.lineTo(sx * l, sy * w); ctx.lineTo(sx * (l - 6), sy * w); }
        ctx.stroke(); ctx.restore();
      } else if (!u.inBld) { ctx.beginPath(); ctx.ellipse(u.x, u.y + 1, 7, 5.5, 0, 0, TAU); ctx.stroke(); }
    }
    const h = G.hover;
    if (h && h.alive && !h.selected) {
      ctx.strokeStyle = h.side === G.player ? 'rgba(255,255,255,0.5)' : 'rgba(255,90,70,0.8)';
      if (h.kind === 'veh') { ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(h.ang); ctx.strokeRect(-h.def.L / 2 - 4, -h.def.Wd / 2 - 4, h.def.L + 8, h.def.Wd + 8); ctx.restore(); }
      else { ctx.beginPath(); ctx.ellipse(h.x, h.y + 1, 7, 5.5, 0, 0, TAU); ctx.stroke(); }
    }
  },

  visibleTo(u) {
    if (u.side === G.player) return true;
    if (u.kind === 'veh' && !u.alive) return true;
    return u.vis[G.player];
  },

  vehicles(ctx, v, dt, wrecks) {
    for (const u of G.units) {
      if (u.kind !== 'veh') continue;
      if (wrecks !== !u.alive) continue;
      if (u.x < v.x0 - 60 || u.x > v.x1 + 60 || u.y < v.y0 - 60 || u.y > v.y1 + 60) continue;
      if (!this.visibleTo(u) && !(u.abandoned && u.ghost && u.ghost[G.player])) continue;
      this.drawVehicle(ctx, u, dt);
    }
  },

  drawVehicle(ctx, u, dt, ghost) {
    const def = u.def, a = u.art;
    const alive = u.alive && !ghost;
    if (alive) u.tread = (u.tread || 0) + u.spd * dt;
    ctx.save();
    ctx.translate(u.x, u.y);
    // Shadow.
    ctx.save(); ctx.translate(3, 3.5); ctx.rotate(u.ang);
    ctx.fillStyle = 'rgba(0,0,0,0.33)';
    ctx.fillRect(-def.L / 2, -def.Wd / 2, def.L, def.Wd);
    ctx.restore();
    ctx.rotate(u.ang);
    const rk = u.rock * 0.6;
    if (rk) ctx.translate(-rk, 0);
    ctx.save(); ctx.scale(1 / SPR, 1 / SPR);
    ctx.drawImage(u.alive || ghost ? a.hull : a.hullWreck, -a.hcx * SPR, -a.hcy * SPR);
    ctx.restore();
    // Moving tread links.
    if (alive && (def.kind === 'tank' || def.kind === 'td' || def.kind === 'apc') && G.cam.zoom > 0.7) {
      const tw = def.Wd * (def.kind === 'apc' ? 0.22 : 0.24);
      const x0 = -def.L / 2, x1 = def.kind === 'apc' ? def.L * 0.12 : def.L / 2;
      ctx.strokeStyle = 'rgba(120,116,100,0.55)'; ctx.lineWidth = 0.6;
      const ph = ((u.tread % 3.6) + 3.6) % 3.6;
      ctx.beginPath();
      for (const s of [-1, 1]) {
        const y = s * (def.Wd / 2 - tw / 2);
        for (let x = x0 + ph; x < x1; x += 3.6) { ctx.moveTo(x, y - tw / 2 + 0.6); ctx.lineTo(x, y + tw / 2 - 0.6); }
      }
      ctx.stroke();
    }
    // Passengers' helmets in open carriers.
    if (alive && def.kind === 'apc' && u.pass.length) {
      const F = FACTIONS[u.pass[0].fac];
      for (let i = 0; i < u.pass.length; i++) {
        const px = -def.L / 2 + 6 + (i >> 1) * 5.5, py = (i & 1 ? 1 : -1) * def.Wd * 0.22;
        ctx.fillStyle = F.helmet; ctx.beginPath(); ctx.arc(px, py, 2, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.beginPath(); ctx.arc(px - 0.6, py - 0.6, 0.8, 0, TAU); ctx.fill();
      }
    }
    if (alive && (def.kind === 'car') && u.crewCount()) {
      const F = FACTIONS[(u.crew[0].s || {}).fac || def.faction];
      ctx.fillStyle = F.helmet; ctx.beginPath(); ctx.arc(-1, -def.Wd * 0.2, 1.9, 0, TAU); ctx.fill();
      if (u.seat('gunner')) { ctx.beginPath(); ctx.arc(-def.L * 0.25, 0, 1.9, 0, TAU); ctx.fill(); }
    }
    // Turret, gun, cupola head.
    const tsp = a.turret;
    if (tsp && !u.turretGone) {
      const tx = def.turret ? def.turret.x : def.casemate ? def.L * 0.12 : 2;
      ctx.save(); ctx.translate(tx, 0); ctx.rotate(u.tur);
      const rec = u.recoil * u.recoil * 3.5;
      if (a.barrel) {
        const th = Math.max(1.2, (def.gun.cal || 40) / 26);
        const r0 = (def.turret ? def.turret.r : 4) - 2 - rec;
        ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(r0 + 2, -th / 2 + 2.5, a.barrel + 2, th);
        ctx.fillStyle = u.alive || ghost ? '#3c3d34' : '#1e1c18';
        ctx.fillRect(r0, -th / 2, a.barrel + 2, th);
        ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(r0, -th / 2, a.barrel + 2, th * 0.35);
        if (a.brake) { ctx.fillStyle = u.alive ? '#33342c' : '#1e1c18'; ctx.fillRect(r0 + a.barrel - 1, -th * 0.95, 3.4, th * 1.9); }
      }
      ctx.save(); ctx.scale(1 / SPR, 1 / SPR);
      ctx.drawImage(u.alive || ghost ? tsp.c : a.turretWreck, -tsp.cx * SPR, -tsp.cy * SPR);
      ctx.restore();
      // Commander riding with his head out when it's quiet.
      if (alive && def.turret && u.seat('commander') && G.time - u.lastHit > 8 && def.kind !== 'gun') {
        const shp = def.turret.shape;
        const cpx = shp === 'pz4' ? -def.turret.r * 0.55 : -def.turret.r * 0.4, cpy = shp === 'pz4' ? 0 : shp === 'panther' || shp === 'tiger' ? -def.turret.r * 0.42 : def.turret.r * 0.38;
        const F = FACTIONS[u.seat('commander').fac];
        ctx.fillStyle = F.crewJacket; ctx.beginPath(); ctx.arc(cpx, cpy, 2.2, 0, TAU); ctx.fill();
        ctx.fillStyle = '#1e1e1e'; ctx.beginPath(); ctx.arc(cpx + 0.4, cpy, 1.5, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
    // Pintle machine guns.
    if (alive) for (const mg of u.mgs) {
      if (mg.mount !== 'pintle') continue;
      ctx.save(); ctx.translate(mg.at[0], mg.at[1]); ctx.rotate(mg.ang);
      ctx.fillStyle = '#26261f'; ctx.fillRect(-1, -0.7, 9, 1.4);
      ctx.fillRect(-1.5, -1.5, 3, 3);
      ctx.restore();
    }
    ctx.restore();
    // Exposed gun crews are drawn as soldiers by the soldier pass.
  },

  ghosts(ctx, v) {
    const P = G.player;
    ctx.save();
    ctx.globalAlpha = 0.28;
    for (const u of G.units) {
      if (u.kind !== 'veh' || !u.alive || u.side === P || u.vis[P] || !u.ghost || !u.ghost[P]) continue;
      if (G.time - u.seen[P] > 90) continue;
      const g = u.ghost[P];
      if (g.x < v.x0 - 60 || g.x > v.x1 + 60 || g.y < v.y0 - 60 || g.y > v.y1 + 60) continue;
      const proxy = Object.assign(Object.create(Object.getPrototypeOf(u)), u, { x: g.x, y: g.y, ang: g.ang, tur: g.tur, recoil: 0, rock: 0 });
      this.drawVehicle(ctx, proxy, 0, true);
    }
    ctx.restore();
  },

  soldiers(ctx, v, z) {
    for (const s of G.units) {
      if (s.kind !== 'inf' || !s.alive || s.inVeh) continue;
      if (s.x < v.x0 - 20 || s.x > v.x1 + 20 || s.y < v.y0 - 20 || s.y > v.y1 + 20) continue;
      if (s.inBld) continue;
      if (!this.visibleTo(s)) continue;
      this.drawSoldier(ctx, s, z);
    }
  },

  drawSoldier(ctx, s, z) {
    const F = FACTIONS[s.fac];
    const sideCol = s.side === G.player ? (s.ctrl === 'ally' ? '#9fd0ff' : '#6fff8a') : '#ff6a50';
    if (z < 0.42) {
      ctx.fillStyle = F.uniform2; ctx.beginPath(); ctx.arc(s.x, s.y, 3.6, 0, TAU); ctx.fill();
      ctx.fillStyle = sideCol; ctx.beginPath(); ctx.arc(s.x, s.y, 2, 0, TAU); ctx.fill();
      return;
    }
    const w = s.cur ? s.cur.d : s.primary.d;
    const uni = s.def.tanker ? F.crewJacket : F.uniform;
    ctx.save();
    ctx.translate(s.x, s.y);
    if (s.stance === 2) {
      ctx.rotate(s.face);
      ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(-1.5, 1.5, 7, 3.2, 0, 0, TAU); ctx.fill();
      const crawl = s.moving ? Math.sin(s.walk * 1.4) * 1.2 : 0;
      ctx.strokeStyle = F.uniform2; ctx.lineWidth = 1.9; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-3, -1.4); ctx.lineTo(-9, -2.2 + crawl); ctx.moveTo(-3, 1.4); ctx.lineTo(-9, 2.2 - crawl); ctx.stroke();
      ctx.fillStyle = '#2a2219'; ctx.beginPath(); ctx.arc(-9.4, -2.2 + crawl, 1, 0, TAU); ctx.arc(-9.4, 2.2 - crawl, 1, 0, TAU); ctx.fill();
      ctx.fillStyle = uni; ctx.beginPath(); ctx.ellipse(0, 0, 4.4, 3, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = F.webbing; ctx.fillRect(-3.4, -2, 3, 4);
      const ra = U.angDiff(s.face, s.aim) * 0.6;
      ctx.save(); ctx.translate(2.5, 0.6); ctx.rotate(ra);
      this.weaponShape(ctx, w, 1);
      ctx.strokeStyle = uni; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, -2.4); ctx.lineTo(3, -0.3); ctx.moveTo(0, 2.2); ctx.lineTo(4, 0.4); ctx.stroke();
      ctx.restore();
      this.head(ctx, s, F, 4.8, 0, 2.35);
    } else {
      // Legs stride along the direction of travel.
      ctx.save(); ctx.rotate(s.face);
      ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(1.4, 1.6, 5, 4.2, 0, 0, TAU); ctx.fill();
      const st = s.moving ? Math.sin(s.walk) * 3.2 : 0;
      const crouch = s.stance === 1;
      ctx.fillStyle = '#2b241b';
      if (crouch && !s.moving) { ctx.beginPath(); ctx.ellipse(2.5, -2, 2, 1.3, 0, 0, TAU); ctx.ellipse(-2.5, 2, 2, 1.3, 0, 0, TAU); ctx.fill(); }
      else { ctx.beginPath(); ctx.ellipse(st, -1.9, 1.9, 1.25, 0, 0, TAU); ctx.ellipse(-st, 1.9, 1.9, 1.25, 0, 0, TAU); ctx.fill(); }
      ctx.restore();
      ctx.rotate(s.aim);
      const sc = crouch ? 0.92 : 1;
      ctx.scale(sc, sc);
      // Pack, torso, webbing.
      ctx.fillStyle = s.def.medic ? '#7a7454' : F.webbing;
      ctx.fillRect(-4.6, -2.6, 2.6, 5.2);
      if (w.cls === 'mortar' || s.type === 'mgassist') { ctx.fillStyle = '#3e4030'; ctx.fillRect(-6, -1.5, 2.6, 3); }
      if (s.type === 'atloader' && s.rockets) { ctx.fillStyle = '#4a4a3a'; ctx.fillRect(-6.2, -2.4, 2.2, 4.8); }
      ctx.fillStyle = uni; ctx.beginPath(); ctx.ellipse(0, 0, 2.9, 4.4, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 0.4; ctx.stroke();
      ctx.strokeStyle = F.webbing; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.moveTo(-1.5, -3.6); ctx.lineTo(1.5, 3); ctx.moveTo(-1.5, 3.6); ctx.lineTo(1.5, -3); ctx.stroke();
      // Weapon and arms.
      ctx.save(); ctx.translate(1.5, 1.2);
      this.weaponShape(ctx, w, 0);
      ctx.restore();
      if (w.cls === 'pistol' && s.def.medic && s.healing && G.time - s.healing < 0.3) { /* hands busy */ }
      ctx.strokeStyle = uni; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
      const gx = w.cls === 'pistol' ? 5 : w.cls === 'at' ? 3 : 4, gx2 = w.cls === 'pistol' ? 5 : w.cls === 'at' ? 5.5 : 7.5;
      ctx.beginPath(); ctx.moveTo(0.4, -3.6); ctx.lineTo(gx2, 1.1); ctx.moveTo(0.4, 3.6); ctx.lineTo(gx, 1.5); ctx.stroke();
      ctx.fillStyle = F.skin; ctx.beginPath(); ctx.arc(gx2, 1.1, 0.9, 0, TAU); ctx.arc(gx, 1.6, 0.9, 0, TAU); ctx.fill();
      this.head(ctx, s, F, 0.3, 0, 2.7);
    }
    ctx.restore();
  },

  weaponShape(ctx, w, prone) {
    const c = w.cls;
    ctx.lineCap = 'butt';
    if (c === 'at') {
      ctx.fillStyle = '#4a4c3c'; ctx.fillRect(-7, -1.4, 15, 2.8);
      ctx.fillStyle = '#2c2c26'; ctx.fillRect(7, -1.6, 1.4, 3.2);
      return;
    }
    if (c === 'mortar') { ctx.fillStyle = '#3a3a32'; ctx.fillRect(-1, -1, 6, 2); return; }
    const len = c === 'pistol' ? 4.5 : c === 'smg' ? 7 : c === 'mg' ? 11 : c === 'sniper' ? 11 : c === 'lmg' ? 10 : 10;
    ctx.strokeStyle = '#4a3624'; ctx.lineWidth = c === 'mg' ? 1.8 : 1.4;
    ctx.beginPath(); ctx.moveTo(-1, 0); ctx.lineTo(len * 0.55, 0); ctx.stroke();
    ctx.strokeStyle = '#26241f'; ctx.lineWidth = c === 'mg' ? 1.3 : 0.9;
    ctx.beginPath(); ctx.moveTo(len * 0.3, 0); ctx.lineTo(len, 0); ctx.stroke();
    if (c === 'sniper') { ctx.fillStyle = '#1e1e1a'; ctx.fillRect(2, -1.4, 4, 1); }
    if (c === 'smg' || c === 'lmg') { ctx.fillStyle = '#26241f'; ctx.fillRect(2.5, 0, 1, 2.3); }
    if (c === 'mg') { ctx.fillStyle = '#26241f'; ctx.fillRect(3, -2, 2.2, 4); ctx.strokeStyle = '#c9a24a'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(4, 2); ctx.lineTo(3, 4.5); ctx.stroke(); }
  },

  head(ctx, s, F, x, y, r) {
    if (s.def.officer) {
      ctx.fillStyle = s.fac === 'axis' ? '#4f5a4c' : '#5c5a3c'; ctx.beginPath(); ctx.ellipse(x, y, r * 1.05, r * 1.1, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#1e1e1a'; ctx.fillRect(x + r * 0.5, y - r * 0.6, r * 0.6, r * 1.2);
      ctx.fillStyle = '#c8b060'; ctx.fillRect(x - 0.4, y - 0.4, 0.8, 0.8);
      return;
    }
    if (s.def.tanker) {
      ctx.fillStyle = s.fac === 'axis' ? '#111' : '#4a3a26'; ctx.beginPath(); ctx.arc(x, y, r * 0.95, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.beginPath(); ctx.arc(x - 0.7, y - 0.7, r * 0.4, 0, TAU); ctx.fill();
      return;
    }
    if (s.fac === 'axis') {
      ctx.fillStyle = U.shade(F.helmet, -14); ctx.beginPath(); ctx.ellipse(x - 0.4, y, r * 1.18, r * 1.1, 0, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = F.helmet; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    if (s.fac === 'allies') {
      ctx.fillStyle = 'rgba(30,36,16,0.45)';
      for (let i = 0; i < 4; i++) ctx.fillRect(x - r * 0.6 + i * r * 0.35, y - r * 0.5, 0.5, r);
    }
    ctx.fillStyle = 'rgba(255,255,230,0.18)'; ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.35, r * 0.45, 0, TAU); ctx.fill();
    if (s.def.medic) {
      ctx.fillStyle = '#eee'; ctx.beginPath(); ctx.arc(x, y, r * 0.62, 0, TAU); ctx.fill();
      ctx.fillStyle = '#c22'; ctx.fillRect(x - r * 0.45, y - r * 0.13, r * 0.9, r * 0.26); ctx.fillRect(x - r * 0.13, y - r * 0.45, r * 0.26, r * 0.9);
    }
    if (s.def.leader) { ctx.fillStyle = s.fac === 'allies' ? '#e8e8d8' : '#c8c0a0'; ctx.fillRect(x - r * 0.9, y - 0.3, r * 0.5, 0.6); }
  },

  /* ----------------------------------------------------------- buildings */
  buildingShadows(ctx, v) {
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    for (const b of G.map.buildings) {
      if (b.x + b.w + 20 < v.x0 || b.x > v.x1 || b.y + b.h + 20 < v.y0 || b.y > v.y1 || b.destroyed) continue;
      const d = b.kind === 'church' ? 12 : b.kind === 'shed' ? 4 : 7;
      ctx.beginPath(); ctx.moveTo(b.x + b.w, b.y); ctx.lineTo(b.x + b.w + d, b.y + d); ctx.lineTo(b.x + b.w + d, b.y + b.h + d); ctx.lineTo(b.x + d, b.y + b.h + d); ctx.lineTo(b.x, b.y + b.h); ctx.lineTo(b.x + b.w, b.y + b.h); ctx.closePath(); ctx.fill();
      if (b.kind === 'church') {
        const ts = Math.min(30, b.h - 4), tx = b.towerAt === 'e' ? b.x + b.w - ts - 2 : b.x + 2, ty = b.y + (b.h - ts) / 2;
        ctx.beginPath(); ctx.moveTo(tx + ts, ty); ctx.lineTo(tx + ts + 40, ty + 36); ctx.lineTo(tx + 40, ty + ts + 36); ctx.lineTo(tx, ty + ts); ctx.closePath(); ctx.fill();
      }
    }
  },

  buildings(ctx, v, z) {
    const m = G.map;
    for (const b of m.buildings) {
      if (b.x + b.w < v.x0 || b.x > v.x1 || b.y + b.h < v.y0 || b.y > v.y1) continue;
      if (b.destroyed) { ctx.drawImage(b.rubbleCv, b.x, b.y, b.w, b.h); continue; }
      const mine = b.occupants.some((o) => o.side === G.player);
      const hover = G.mouse.wx > b.x && G.mouse.wx < b.x + b.w && G.mouse.wy > b.y && G.mouse.wy < b.y + b.h;
      const showInside = mine || (hover && z > 0.6);
      if (showInside || b.holes.length) ctx.drawImage(b.floorCv, b.x, b.y, b.w, b.h);
      if (showInside) {
        for (const o of b.occupants) if (o.alive && this.visibleTo(o)) this.drawSoldier(ctx, o, Math.max(z, 0.5));
        ctx.globalAlpha = 0.22;
        ctx.drawImage(b.roofCur, b.x, b.y, b.w, b.h);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = mine ? 'rgba(120,255,140,0.5)' : 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1;
        ctx.strokeRect(b.x - 0.5, b.y - 0.5, b.w + 1, b.h + 1);
      } else {
        ctx.drawImage(b.roofCur, b.x, b.y, b.w, b.h);
        // Enemy garrisons show their muzzle flashes at the windows.
        for (const o of b.occupants) if (o.alive && o.side !== G.player && o.vis[G.player] && G.time - o.lastFired < 0.08) {
          ctx.fillStyle = 'rgba(255,220,140,0.9)'; ctx.beginPath(); ctx.arc(o.x, o.y, 2.5, 0, TAU); ctx.fill();
        }
      }
    }
  },

  // Shadows and canopies for a list of trees (baked into canopy tiles).
  treesInto(ctx, list) {
    const sh = Art.shadow;
    ctx.globalAlpha = 0.85;
    for (const t of list) { const r = t.r * 1.15; ctx.drawImage(sh, t.x - r + r * 0.45, t.y - r + r * 0.4, r * 2, r * 2); }
    ctx.globalAlpha = 1;
    for (const t of list) {
      const spr = Art.trees[t.type][t.v];
      const s = t.r * 2 * 1.35 / 44;
      ctx.save(); ctx.translate(t.x, t.y); ctx.rotate(t.rot); ctx.scale(s / 2, s / 2);
      ctx.drawImage(spr, -spr.width / 2, -spr.height / 2);
      ctx.restore();
    }
  },

  trees(ctx, v, z) {
    if (z < 0.45) return; // the overview map already has the woods painted in
    const m = G.map;
    const cx0 = Math.max(0, Math.floor(v.x0 / CHUNK)), cx1 = Math.min(Math.ceil(m.W / CHUNK) - 1, Math.floor(v.x1 / CHUNK));
    const cy0 = Math.max(0, Math.floor(v.y0 / CHUNK)), cy1 = Math.min(Math.ceil(m.H / CHUNK) - 1, Math.floor(v.y1 / CHUNK));
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const cn = m.getCanopy(cx, cy);
      if (cn && cn.c) ctx.drawImage(cn.c, cx * CHUNK, cy * CHUNK, CHUNK + 0.5, CHUNK + 0.5);
    }
    // Your own men under the leaves show through as a faint silhouette.
    const P = G.player;
    ctx.globalAlpha = 0.5;
    for (const u of G.units) {
      if (!u.alive || u.side !== P || u.inVeh || u.inBld) continue;
      if (u.x < v.x0 - 30 || u.x > v.x1 + 30 || u.y < v.y0 - 30 || u.y > v.y1 + 30) continue;
      let under = false;
      m.gridQuery(m.treeGrid, u.x - 2, u.y - 2, u.x + 2, u.y + 2, (t) => { if (!under && t.alive && Math.hypot(u.x - t.x, u.y - t.y) < t.r * 1.1) under = true; }, ++G.stamp);
      if (!under) continue;
      if (u.kind === 'veh') this.drawVehicle(ctx, u, 0); else this.drawSoldier(ctx, u, z);
    }
    ctx.globalAlpha = 1;
  },

  /* --------------------------------------------------------- projectiles */
  projectiles(ctx, v) {
    for (const p of Combat.projs) {
      if (p.x < v.x0 - 30 || p.x > v.x1 + 30 || p.y < v.y0 - 30 || p.y > v.y1 + 30) continue;
      if (p.kind === 'shell') {
        ctx.strokeStyle = 'rgba(255,220,150,0.9)'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(p.x - p.dx * 16, p.y - p.dy * 16); ctx.lineTo(p.x, p.y); ctx.stroke();
      } else if (p.kind === 'rocket') {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.ang);
        ctx.fillStyle = '#3a3a30'; ctx.fillRect(-4, -1, 6, 2);
        ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,170,60,0.9)'; ctx.beginPath(); ctx.arc(-5, 0, 1.8 + Math.random(), 0, TAU); ctx.fill();
        ctx.restore();
      } else if (p.kind === 'nade') {
        ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.arc(p.x + p.z * 0.3, p.y + p.z * 0.3, 1.4, 0, TAU); ctx.fill();
        ctx.save(); ctx.translate(p.x, p.y - p.z * 0.5); ctx.rotate(p.rot);
        if (p.type === 'stick') { ctx.fillStyle = '#6a5034'; ctx.fillRect(-3, -0.6, 4, 1.2); ctx.fillStyle = '#4a4e40'; ctx.fillRect(1, -1.3, 2.6, 2.6); }
        else { ctx.fillStyle = p.type === 'smoke' ? '#8a9078' : '#3e4632'; ctx.beginPath(); ctx.arc(0, 0, 1.6, 0, TAU); ctx.fill(); }
        ctx.restore();
      } else if (p.kind === 'lob' && !p.offmap) {
        const f = p.t / p.T;
        if (p.bomb) {
          const s = 1.5 + (1 - f) * 2;
          ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.arc(p.x, p.y, s * 0.8, 0, TAU); ctx.fill();
          ctx.fillStyle = '#2a2c26'; ctx.beginPath(); ctx.ellipse(p.x - p.z * 0.3, p.y - p.z * 0.4, s * 1.6, s, Math.atan2(p.ty - p.y0, p.tx - p.x0), 0, TAU); ctx.fill();
        } else {
          ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.arc(p.x, p.y, 1.2, 0, TAU); ctx.fill();
          ctx.fillStyle = '#2a2a24'; ctx.beginPath(); ctx.arc(p.x, p.y - p.z * 0.5, 1.6, 0, TAU); ctx.fill();
        }
      }
    }
  },

  planes(ctx, v) {
    for (const p of G.planes) {
      const sc = 1 + p.alt / 500;
      const shx = p.x + p.alt * 0.55, shy = p.y + p.alt * 0.5;
      ctx.save(); ctx.translate(shx, shy); ctx.rotate(p.ang); ctx.fillStyle = 'rgba(0,0,0,0.28)'; this.planeShape(ctx, 1, true); ctx.restore();
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.ang); ctx.scale(sc, sc); this.planeShape(ctx, 1, false, p); ctx.restore();
    }
  },
  planeShape(ctx, s, shadow, p) {
    const allied = p && p.faction === 'allies';
    const body = shadow ? null : allied ? '#5a5f3c' : '#6e7468';
    const wing = shadow ? null : allied ? '#545a36' : '#646a5e';
    if (!shadow) ctx.fillStyle = wing;
    ctx.beginPath(); ctx.moveTo(4, -26); ctx.lineTo(10, -26); ctx.lineTo(8, 26); ctx.lineTo(2, 26); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-18, -9); ctx.lineTo(-14, -9); ctx.lineTo(-14, 9); ctx.lineTo(-18, 9); ctx.closePath(); ctx.fill();
    if (!shadow) ctx.fillStyle = body;
    ctx.beginPath(); ctx.ellipse(-2, 0, 20, 3.6, 0, 0, TAU); ctx.fill();
    if (shadow) return;
    if (allied) { ctx.fillStyle = '#eee'; for (let i = 0; i < 5; i++) { ctx.fillStyle = i % 2 ? '#1c1c1c' : '#eee'; ctx.fillRect(4 + i * 1.2, -26, 1.2, 52); } }
    else { ctx.fillStyle = '#111'; ctx.fillRect(5, -19, 3, 6); ctx.fillRect(3.5, -17.5, 6, 3); ctx.fillRect(5, 13, 3, 6); ctx.fillRect(3.5, 14.5, 6, 3); }
    ctx.fillStyle = 'rgba(160,200,220,0.7)'; ctx.beginPath(); ctx.ellipse(3, 0, 4, 1.8, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(200,200,200,0.35)'; ctx.beginPath(); ctx.arc(18.5, 0, 5, 0, TAU); ctx.fill();
  },

  birds(ctx, v, z) {
    if (z < 0.4) return;
    ctx.strokeStyle = '#1e1e1c'; ctx.fillStyle = '#2a2622'; ctx.lineWidth = 0.8;
    for (const b of G.birds) {
      if (b.x < v.x0 || b.x > v.x1 || b.y < v.y0 || b.y > v.y1) continue;
      if (b.fly) {
        const flap = Math.sin(b.t * 18) * 2;
        const a = Math.atan2(b.vy, b.vx);
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(a);
        ctx.beginPath(); ctx.moveTo(-2, -3 - flap); ctx.lineTo(0, 0); ctx.lineTo(-2, 3 + flap); ctx.stroke();
        ctx.restore();
        ctx.fillStyle = 'rgba(0,0,0,0.15)'; ctx.fillRect(b.x + 14, b.y + 12, 2, 1);
        ctx.fillStyle = '#2a2622';
      } else {
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.a);
        ctx.beginPath(); ctx.ellipse(0, 0, 1.6, 1, 0, 0, TAU); ctx.fill();
        ctx.restore();
      }
    }
  },

  clouds(ctx, v, dt) {
    const m = G.map;
    for (const c of G.clouds) {
      c.x += G.wind.x * dt * 4; c.y += G.wind.y * dt * 4;
      if (c.x > m.W + 1600) c.x = -1500; if (c.x < -1600) c.x = m.W + 1500;
      if (c.y > m.H + 1600) c.y = -1500; if (c.y < -1600) c.y = m.H + 1500;
      if (c.x + c.s < v.x0 || c.x - c.s > v.x1 || c.y + c.s < v.y0 || c.y - c.s > v.y1) continue;
      ctx.save(); ctx.globalAlpha = G.tod === 'overcast' ? 0.25 : 0.45;
      ctx.translate(c.x, c.y); ctx.rotate(c.a);
      ctx.drawImage(this.cloudSpr, -c.s, -c.s * 0.7, c.s * 2, c.s * 1.4);
      ctx.restore();
    }
  },

  /* ------------------------------------------------------- screen space */
  fogOfWar(ctx, z) {
    const f = this.fctx, fw = this.fog.width, fh = this.fog.height;
    f.globalCompositeOperation = 'source-over';
    f.clearRect(0, 0, fw, fh);
    f.fillStyle = G.tod === 'dusk' ? 'rgba(6,6,14,0.6)' : 'rgba(10,14,18,0.5)';
    f.fillRect(0, 0, fw, fh);
    f.globalCompositeOperation = 'destination-out';
    const P = G.player;
    const v = this.view;
    const hole = (x, y, r) => {
      if (x + r < v.x0 || x - r > v.x1 || y + r < v.y0 || y - r > v.y1) return;
      const s = G.worldToScreen(x, y);
      const rr = r * z / 4;
      f.drawImage(this.fogSpr, s.x / 4 - rr, s.y / 4 - rr, rr * 2, rr * 2);
    };
    for (const u of G.units) {
      if (!u.alive || u.side !== P || u.inVeh) continue;
      if (u.kind === 'veh' && (u.abandoned || !u.crewCount())) continue;
      hole(u.x, u.y, u.kind === 'veh' ? u.def.sight : u.def.sight);
    }
    for (const r of G.reveals) if (r.side === P) hole(r.x, r.y, r.r);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.fog, 0, 0, innerWidth, innerHeight);
  },

  grading(ctx, dt) {
    const W = innerWidth, H = innerHeight;
    const tod = G.tod;
    ctx.save();
    if (tod === 'dusk') {
      ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = '#e8a880'; ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = 'rgba(120,60,140,0.35)'; ctx.fillRect(0, 0, W, H);
    } else if (tod === 'morning') {
      ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = '#f2e6d4'; ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = 'rgba(200,205,215,0.1)'; ctx.fillRect(0, 0, W, H);
    } else if (tod === 'overcast') {
      ctx.globalCompositeOperation = 'saturation'; ctx.fillStyle = 'rgba(128,128,128,0.4)'; ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = '#c6ccd2'; ctx.fillRect(0, 0, W, H);
    } else {
      ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = 'rgba(255,230,190,0.18)'; ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
    if (G.rain) {
      ctx.strokeStyle = 'rgba(200,210,220,0.35)'; ctx.lineWidth = 1;
      ctx.beginPath();
      const wx = G.wind.x * 0.02;
      for (const d of this.rainDrops) {
        if (!G.paused) { d.y += dt * 1.6 * d.s; d.x += dt * wx; if (d.y > 1) { d.y -= 1; d.x = Math.random(); } if (d.x > 1) d.x -= 1; if (d.x < 0) d.x += 1; }
        const x = d.x * W, y = d.y * H;
        ctx.moveTo(x, y); ctx.lineTo(x + wx * 400 * d.s, y + 14 * d.s);
      }
      ctx.stroke();
    }
    ctx.drawImage(this.vignette, 0, 0);
  },

  worldUI(ctx, z, dt) {
    const P = G.player;
    const w2s = (x, y) => G.worldToScreen(x, y);
    // Artillery-target marker smoke is in the world; here the order marks.
    G.marks = (G.marks || []).filter((m) => (m.t += dt) < 0.6);
    for (const m of G.marks) {
      const s = w2s(m.x, m.y);
      ctx.strokeStyle = m.col; ctx.globalAlpha = 1 - m.t / 0.6; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(s.x, s.y, 4 + m.t * 30, 0, TAU); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // Paths of selected units.
    ctx.setLineDash([4, 5]); ctx.lineWidth = 1;
    for (const u of G.sel) {
      if (!u.alive || !u.path || !u.path.length) continue;
      const fight = u.order && u.order.fight;
      ctx.strokeStyle = fight ? 'rgba(255,190,90,0.6)' : 'rgba(150,255,130,0.5)';
      ctx.beginPath();
      let s = w2s(u.x, u.y); ctx.moveTo(s.x, s.y);
      for (const p of u.path) { s = w2s(p.x, p.y); ctx.lineTo(s.x, s.y); }
      for (const q of u.queue) if (q.t === 'move') { s = w2s(q.x, q.y); ctx.lineTo(s.x, s.y); }
      ctx.stroke();
      ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.arc(s.x, s.y, 2.5, 0, TAU); ctx.fill();
    }
    ctx.setLineDash([]);
    // Attack lines.
    for (const u of G.sel) {
      const t = u.order && u.order.t === 'attack' ? u.order.target : null;
      if (!t || !t.alive) continue;
      const a = w2s(u.x, u.y), b = w2s(t.x, t.y);
      ctx.strokeStyle = 'rgba(255,80,60,0.6)'; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    // Health and status above units.
    const v = this.view;
    for (const u of G.units) {
      if (!u.alive || u.inVeh || (u.inBld && u.side !== P)) continue;
      if (u.x < v.x0 || u.x > v.x1 || u.y < v.y0 || u.y > v.y1) continue;
      const mine = u.side === P;
      if (!mine && !u.vis[P]) continue;
      const show = u.selected || u === G.hover || (u.kind === 'veh' && z > 0.35) || (u.hp < u.maxHp && z > 0.7) || (mine && u.sup > 50 && z > 0.6);
      if (!show) continue;
      const s = w2s(u.x, u.y);
      const top = u.kind === 'veh' ? s.y - (u.def.L / 2 + 8) * z : s.y - 11 * Math.max(z, 0.6);
      const bw = u.kind === 'veh' ? 30 : 14;
      if (u.kind === 'veh' && u.abandoned) {
        ctx.fillStyle = 'rgba(230,230,210,0.85)'; ctx.font = '10px ui-sans-serif, system-ui'; ctx.textAlign = 'center';
        ctx.fillText('ABANDONED', s.x, top - 2);
        continue;
      }
      const hf = Math.max(0, u.hp / u.maxHp);
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(s.x - bw / 2 - 1, top - 1, bw + 2, 4);
      ctx.fillStyle = hf > 0.6 ? (mine ? '#6fe06f' : '#e8664a') : hf > 0.3 ? '#e0c050' : '#e04030';
      ctx.fillRect(s.x - bw / 2, top, bw * hf, 2);
      if (u.kind === 'veh' && mine && u.def.gun) {
        const rf = u.reload > 0 ? 1 - u.reload / u.def.gun.reload : 1;
        ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(s.x - bw / 2 - 1, top + 3, bw + 2, 3);
        ctx.fillStyle = rf >= 1 ? '#d8d0a0' : '#8a8470'; ctx.fillRect(s.x - bw / 2, top + 4, bw * U.clamp(rf, 0, 1), 1);
      }
      ctx.font = 'bold 9px ui-sans-serif, system-ui'; ctx.textAlign = 'center';
      let ix = s.x + bw / 2 + 4;
      if (u.kind === 'inf') {
        if (u.sup > 50) { ctx.fillStyle = u.sup > 85 ? '#ff5040' : '#ffc040'; ctx.fillText('!', ix, top + 4); ix += 6; }
        if (u.wounded) { ctx.fillStyle = '#ff7070'; ctx.fillText('+', ix, top + 4); ix += 6; }
        if (mine && u.cur && u.cur.reload > 0) { ctx.fillStyle = '#c8c8b0'; ctx.fillText('r', ix, top + 4); }
        if (mine && u.rankI >= 2 && z > 0.8) {
          ctx.strokeStyle = '#e8d080'; ctx.lineWidth = 1;
          for (let k = 0; k < Math.min(3, u.rankI - 1); k++) { ctx.beginPath(); ctx.moveTo(s.x - bw / 2 - 6, top + 1 + k * 2.2); ctx.lineTo(s.x - bw / 2 - 4, top - 0.5 + k * 2.2); ctx.lineTo(s.x - bw / 2 - 2, top + 1 + k * 2.2); ctx.stroke(); }
        }
      } else {
        const m = u.mods;
        if (m.trackL <= 0 || m.trackR <= 0) { ctx.fillStyle = '#ffb040'; ctx.fillText('T', ix, top + 4); ix += 7; }
        if (m.engine <= 0) { ctx.fillStyle = '#ff6040'; ctx.fillText('E', ix, top + 4); ix += 7; }
        if (m.gun <= 0) { ctx.fillStyle = '#ff6040'; ctx.fillText('G', ix, top + 4); ix += 7; }
        if (u.burning > 0) { ctx.fillStyle = '#ff8020'; ctx.fillText('F', ix, top + 4); }
      }
    }
    // Garrison badges.
    for (const b of G.map.buildings) {
      if (!b.occupants.length || b.destroyed) continue;
      const own = b.occupants[0].side === P;
      if (!own && !b.occupants.some((o) => o.vis[P])) continue;
      const s = w2s(b.x + b.w / 2, b.y);
      if (s.x < -20 || s.x > innerWidth + 20 || s.y < -20 || s.y > innerHeight + 20) continue;
      ctx.fillStyle = own ? 'rgba(40,90,50,0.85)' : 'rgba(120,40,30,0.85)';
      ctx.fillRect(s.x - 11, s.y - 14, 22, 12);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 9px ui-sans-serif, system-ui'; ctx.textAlign = 'center';
      ctx.fillText((own ? '' : '?') + (own ? b.occupants.length : '') + (own ? '/' + b.cap : ''), s.x, s.y - 5);
    }
    // Objective markers.
    for (const zn of G.map.zones) {
      const s = w2s(zn.x, zn.y - zn.r * 0.0);
      const owner = zn.owner;
      const col = owner === P ? '#5aa0ff' : owner === 1 - P ? '#ff6a50' : '#e8e4d0';
      const sx = s.x, sy = s.y - 26;
      ctx.fillStyle = 'rgba(10,12,14,0.7)'; ctx.beginPath(); ctx.arc(sx, sy, 13, 0, TAU); ctx.fill();
      // Capture progress ring: towards the side that is gaining.
      const prog = P === 0 ? -zn.prog : zn.prog;
      ctx.strokeStyle = prog > 0 ? '#5aa0ff' : '#ff6a50'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(sx, sy, 13, -Math.PI / 2, -Math.PI / 2 + Math.abs(prog) * TAU, false); ctx.stroke();
      ctx.fillStyle = col; ctx.font = 'bold 13px ui-sans-serif, system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(zn.letter, sx, sy + 0.5);
      ctx.textBaseline = 'alphabetic';
      if (z > 0.35) { ctx.font = '10px ui-sans-serif, system-ui'; ctx.fillStyle = 'rgba(240,236,220,0.85)'; ctx.fillText(zn.name, sx, sy + 26); }
      if (zn.contested && Math.floor(G.time * 3) % 2) { ctx.fillStyle = '#ffd040'; ctx.font = 'bold 10px ui-sans-serif, system-ui'; ctx.fillText('CONTESTED', sx, sy - 18); }
    }
    // Rally point.
    if (G.rally) { const s = w2s(G.rally.x, G.rally.y); ctx.strokeStyle = '#9cf06a'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x, s.y - 16); ctx.stroke(); ctx.fillStyle = '#9cf06a'; ctx.fillRect(s.x, s.y - 16, 9, 6); }
    // Drag box.
    const m = G.mouse;
    if (m.down && m.l && !G.dc) {
      const x = Math.min(m.down.x, m.x), y = Math.min(m.down.y, m.y), w = Math.abs(m.x - m.down.x), h = Math.abs(m.y - m.down.y);
      if (w > 4 || h > 4) { ctx.fillStyle = 'rgba(140,255,120,0.08)'; ctx.fillRect(x, y, w, h); ctx.strokeStyle = 'rgba(140,255,120,0.8)'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w, h); }
    }
    // Targeting modes.
    if (G.mode) {
      const md = G.mode;
      ctx.strokeStyle = '#ffd060'; ctx.lineWidth = 1.5;
      if (md.t === 'throw') {
        const s = G.sel.filter((u) => u.kind === 'inf' && u.alive && !u.inVeh).sort((a, b) => Math.hypot(a.x - m.wx, a.y - m.wy) - Math.hypot(b.x - m.wx, b.y - m.wy))[0];
        if (s) {
          const c = w2s(s.x, s.y), r = THROWN[md.kind === 'smoke' ? 'smoke' : 'frag'].range * z;
          ctx.setLineDash([5, 5]); ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
          ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.quadraticCurveTo((c.x + m.x) / 2, Math.min(c.y, m.y) - 40, m.x, m.y); ctx.stroke();
        }
        ctx.beginPath(); ctx.arc(m.x, m.y, (md.kind === 'smoke' ? 50 : 40) * z, 0, TAU); ctx.stroke();
      } else if (md.t === 'support') {
        const r = { arty: 140, smoke: 110, recon: 620, bomb: 110 }[md.id] * z;
        ctx.strokeStyle = '#ff6040'; ctx.setLineDash([8, 6]); ctx.beginPath(); ctx.arc(m.x, m.y, r, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); ctx.moveTo(m.x - 10, m.y); ctx.lineTo(m.x + 10, m.y); ctx.moveTo(m.x, m.y - 10); ctx.lineTo(m.x, m.y + 10); ctx.stroke();
      } else if (md.t === 'rally') { ctx.strokeStyle = '#9cf06a'; ctx.beginPath(); ctx.arc(m.x, m.y, 10, 0, TAU); ctx.stroke(); }
    }
    // Direct-control crosshair.
    if (G.dc && G.dc.alive) {
      const u = G.dc;
      ctx.strokeStyle = 'rgba(255,240,200,0.9)'; ctx.lineWidth = 1.2;
      let spread = 8;
      if (u.kind === 'inf') {
        const w = u.weapon();
        const d = Math.hypot(m.wx - u.x, m.wy - u.y);
        spread = Math.max(4, Math.tan(u.spread(w) * 2) * d * z);
        const c = w2s(u.x, u.y);
        ctx.strokeStyle = 'rgba(255,240,200,0.25)'; ctx.beginPath(); ctx.arc(c.x, c.y, w.d.range * z, 0, TAU); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,240,200,0.9)';
        ctx.fillStyle = '#fff'; ctx.font = '11px ui-sans-serif, system-ui'; ctx.textAlign = 'left';
        ctx.fillText(`${w.d.name}  ${w.mag}/${w.reserve}${w.reload > 0 ? '  reloading' : ''}`, m.x + 16, m.y + 22);
      } else {
        const tp = u.turretPos(), a = u.ang + u.tur;
        const c = w2s(tp.x, tp.y);
        const d = Math.hypot(m.wx - tp.x, m.wy - tp.y) * z;
        ctx.strokeStyle = 'rgba(255,240,200,0.45)'; ctx.setLineDash([3, 4]);
        ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(c.x + Math.cos(a) * d, c.y + Math.sin(a) * d); ctx.stroke(); ctx.setLineDash([]);
        const rf = u.reload > 0 ? 1 - u.reload / u.def.gun.reload : 1;
        ctx.strokeStyle = rf >= 1 ? '#a0ff90' : '#ffb060'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(m.x, m.y, 15, -Math.PI / 2, -Math.PI / 2 + TAU * U.clamp(rf, 0, 1)); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.font = '11px ui-sans-serif, system-ui'; ctx.textAlign = 'left';
        const ty = u.pickAmmo(null) || '-';
        ctx.fillText(`${u.def.gun ? u.def.gun.name : ''}  ${ty} · AP ${u.ammo ? u.ammo.AP : 0} HE ${u.ammo ? u.ammo.HE : 0}`, m.x + 20, m.y + 24);
        ctx.strokeStyle = 'rgba(255,240,200,0.9)'; ctx.lineWidth = 1.2;
      }
      ctx.beginPath();
      ctx.moveTo(m.x - spread - 6, m.y); ctx.lineTo(m.x - spread, m.y); ctx.moveTo(m.x + spread, m.y); ctx.lineTo(m.x + spread + 6, m.y);
      ctx.moveTo(m.x, m.y - spread - 6); ctx.lineTo(m.x, m.y - spread); ctx.moveTo(m.x, m.y + spread); ctx.lineTo(m.x, m.y + spread + 6);
      ctx.stroke();
    }
    if (G.paused) {
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, 0, innerWidth, innerHeight);
      ctx.fillStyle = '#f0e8d0'; ctx.font = 'bold 22px ui-sans-serif, system-ui'; ctx.textAlign = 'center';
      ctx.fillText('TACTICAL PAUSE — orders can still be given', innerWidth / 2, 90);
    }
  },
};
