'use strict';
/*
 * art.js — everything painted procedurally ahead of time: the ground (per pixel),
 * decals, building roofs and interiors, tree canopies, smoke/fire puffs and
 * vehicle hull and turret sprites with camouflage and insignia.
 */

const SPR = 3; // sprite supersampling: sprites are painted at 3x for crisp zooming

function cnv(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
  return c;
}

const Art = {
  trees: {},
  puffs: {},
  veh: {},

  init() {
    this.makePuffs();
    this.makeTrees();
  },

  /* ================================================================ ground */
  groundColor(m, wx, wy, out) {
    const n = m.noise, n2 = m.noise2;
    const jx = (n.n2(wx * 0.07, wy * 0.07) - 0.5) * 10, jy = (n.n2(wx * 0.07 + 31.7, wy * 0.07 + 11.3) - 0.5) * 10;
    let gx = Math.floor((wx + jx) / GS), gy = Math.floor((wy + jy) / GS);
    gx = gx < 0 ? 0 : gx >= m.gw ? m.gw - 1 : gx;
    gy = gy < 0 ? 0 : gy >= m.gh ? m.gh - 1 : gy;
    const gi = gy * m.gw + gx;
    const g = m.ground[gi];
    const big = n2.n2(wx / 380, wy / 380);
    const med = n.n2(wx / 36, wy / 36);
    const grain = n.hash(wx | 0, wy | 0) - 0.5;
    let r, gg, b;
    switch (g) {
      case GT.GRASS: case GT.MEADOW: {
        const dry = big;
        r = 82 + dry * 44 + med * 16; gg = 108 + dry * 24 + med * 18; b = 48 + dry * 16 + med * 6;
        if (g === GT.MEADOW) { gg += 8; r -= 6; b -= 2; }
        const clump = n.n2(wx / 7, wy / 7);
        r += clump * 10 - 5; gg += clump * 14 - 7;
        r += grain * 14; gg += grain * 18; b += grain * 8;
        break;
      }
      case GT.DIRT: r = 124 + med * 16 + grain * 22; gg = 106 + med * 12 + grain * 18; b = 74 + grain * 12; break;
      case GT.ROAD: {
        const peb = n.hash((wx / 2) | 0, (wy / 2) | 0);
        r = 136 + med * 14 + grain * 20 + (peb > 0.9 ? 18 : 0); gg = 126 + med * 12 + grain * 18 + (peb > 0.9 ? 16 : 0); b = 104 + med * 8 + grain * 16;
        break;
      }
      case GT.TRACK: r = 124 + med * 18 + grain * 22; gg = 104 + med * 14 + grain * 18; b = 74 + grain * 14; break;
      case GT.WATER: case GT.BRIDGE: {
        const d = U.clamp(Math.abs(wy - m.riverY(wx)) / (m.riverW(wx) / 2), 0, 1);
        r = 34 + d * 34 + med * 8; gg = 60 + d * 34 + med * 10; b = 62 + d * 18 + med * 8;
        const glint = n.n2(wx / 14, wy / 4);
        if (glint > 0.78) { r += 18; gg += 20; b += 18; }
        break;
      }
      case GT.SHALLOW: {
        const rip = n.n2(wx / 10, wy / 5);
        r = 86 + rip * 20 + grain * 10; gg = 100 + rip * 20 + grain * 10; b = 84 + rip * 14; break;
      }
      case GT.BANK: r = 92 + med * 16 + grain * 18; gg = 80 + med * 14 + grain * 14; b = 56 + grain * 10; break;
      case GT.WHEAT: case GT.PLOW: case GT.CROP: {
        const f = m.fields[m.fieldId[gi]] || { ca: 1, sa: 0 };
        const u = wx * f.ca + wy * f.sa, v = -wx * f.sa + wy * f.ca;
        if (g === GT.WHEAT) {
          const row = Math.sin(u * TAU / 6);
          const stalk = n.hash((u * 1.5) | 0, (v * 0.6) | 0) - 0.5;
          r = 190 + row * 12 + med * 16 + stalk * 26 - big * 18; gg = 160 + row * 10 + med * 12 + stalk * 20 - big * 10; b = 86 + row * 6 + stalk * 12;
        } else if (g === GT.PLOW) {
          const row = Math.sin(u * TAU / 7);
          const furrow = row > 0.25 ? 14 : row < -0.6 ? -18 : 0;
          r = 104 + furrow + med * 12 + grain * 18; gg = 82 + furrow + med * 10 + grain * 14; b = 58 + furrow * 0.7 + grain * 10;
        } else {
          const plant = Math.sin(u * TAU / 10) * Math.sin(v * TAU / 9);
          if (plant > 0.25) { r = 60 + plant * 14 + grain * 12; gg = 96 + plant * 26 + grain * 14; b = 40 + grain * 8; }
          else { r = 104 + grain * 16; gg = 88 + grain * 12; b = 62 + grain * 10; }
        }
        break;
      }
      case GT.FOREST: {
        const litter = n.hash((wx / 2) | 0, (wy / 2) | 0);
        r = 56 + med * 20 + grain * 12; gg = 68 + med * 16 + grain * 12; b = 36 + grain * 8;
        if (litter > 0.86) { r += 30; gg += 14; b += 4; }
        else if (litter < 0.08) { r -= 12; gg -= 10; }
        break;
      }
      case GT.YARD: {
        const cob = n.hash((wx / 4) | 0, (wy / 4) | 0);
        const edge = ((wx % 4) < 0.8 || (wy % 4) < 0.8) ? -8 : 0;
        r = 118 + cob * 18 + med * 10 + edge + grain * 10; gg = 108 + cob * 14 + med * 8 + edge + grain * 8; b = 86 + cob * 10 + edge;
        break;
      }
      case GT.TRENCH: r = 62 + grain * 14 + med * 8; gg = 50 + grain * 12; b = 36 + grain * 8; break;
      case GT.MUD: r = 90 + med * 14 + grain * 14; gg = 76 + med * 10 + grain * 12; b = 54 + grain * 8; break;
      default: r = 100; gg = 110; b = 60;
    }
    const light = 0.9 + n2.n2(wx / 1000 + 9, wy / 1000 + 3) * 0.18;
    out[0] = U.clamp(r * light, 0, 255); out[1] = U.clamp(gg * light, 0, 255); out[2] = U.clamp(b * light, 0, 255);
  },

  terrainChunk(m, cx, cy) {
    const c = cnv(CHUNK, CHUNK);
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(CHUNK, CHUNK);
    const d = img.data;
    const ox = cx * CHUNK, oy = cy * CHUNK;
    const out = [0, 0, 0];
    for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) {
      this.groundColor(m, ox + x, oy + y, out);
      const i = (y * CHUNK + x) << 2;
      d[i] = out[0]; d[i + 1] = out[1]; d[i + 2] = out[2]; d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    ctx.save(); ctx.translate(-ox, -oy);
    this.terrainDetails(m, ctx, ox, oy, CHUNK, CHUNK, false);
    ctx.restore();
    return { c, ctx };
  },

  terrainDetails(m, ctx, x0, y0, w, h, low) {
    const pad = 40;
    const inR = (x, y) => x > x0 - pad && x < x0 + w + pad && y > y0 - pad && y < y0 + h + pad;
    // Road edges, wheel ruts, the grass strip down the middle of farm tracks.
    for (const road of m.roads) {
      let any = false;
      for (const p of road.pts) if (inR(p.x, p.y)) { any = true; break; }
      if (!any) continue;
      const line = (off, width, style) => {
        ctx.beginPath();
        for (let i = 0; i < road.pts.length - 1; i++) {
          const p = road.pts[i], q = road.pts[i + 1];
          const a = Math.atan2(q.y - p.y, q.x - p.x);
          const x = p.x - Math.sin(a) * off, y = p.y + Math.cos(a) * off;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = style; ctx.lineWidth = width; ctx.stroke();
      };
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      line(road.hw, 3, 'rgba(60,70,30,0.25)');
      line(-road.hw, 3, 'rgba(60,70,30,0.25)');
      line(road.hw * 0.42, road.hw * 0.34, 'rgba(70,56,38,0.22)');
      line(-road.hw * 0.42, road.hw * 0.34, 'rgba(70,56,38,0.22)');
      if (road.type === 'track') line(0, 3, 'rgba(96,118,52,0.55)');
      else line(0, road.hw * 0.5, 'rgba(255,240,210,0.05)');
    }
    // Trenches: dug earth, dark floor, duckboards.
    for (const t of m.trenches) {
      if (!t.some((p) => inR(p.x, p.y))) continue;
      const path = () => { ctx.beginPath(); t.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); };
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      path(); ctx.strokeStyle = 'rgba(120,98,68,0.8)'; ctx.lineWidth = 16; ctx.stroke();
      path(); ctx.strokeStyle = '#3a2e22'; ctx.lineWidth = 10; ctx.stroke();
      path(); ctx.strokeStyle = '#2a2119'; ctx.lineWidth = 6; ctx.stroke();
      if (!low) {
        ctx.strokeStyle = 'rgba(120,96,64,0.7)'; ctx.lineWidth = 1;
        for (let i = 0; i < t.length - 1; i++) {
          const a = t[i], b = t[i + 1]; const ang = Math.atan2(b.y - a.y, b.x - a.x); const len = Math.hypot(b.x - a.x, b.y - a.y);
          for (let d = 2; d < len; d += 4) {
            const x = a.x + Math.cos(ang) * d, y = a.y + Math.sin(ang) * d;
            ctx.beginPath(); ctx.moveTo(x - Math.sin(ang) * 2.5, y + Math.cos(ang) * 2.5); ctx.lineTo(x + Math.sin(ang) * 2.5, y - Math.cos(ang) * 2.5); ctx.stroke();
          }
        }
      }
    }
    if (low) return;
    const rng = RNG((x0 * 7919 + y0 * 104729 + m.seed) | 0);
    // Grass tufts, flowers, ferns, pebbles, puddles and reeds.
    for (let k = 0; k < 1400; k++) {
      const x = x0 + rng.next() * w, y = y0 + rng.next() * h;
      const g = m.gAt(x, y);
      if (g === GT.GRASS || g === GT.MEADOW || (g === GT.FOREST && rng.chance(0.5))) {
        const n = rng.int(3, 5);
        const dark = rng.chance(0.5);
        ctx.strokeStyle = dark ? 'rgba(50,70,28,0.55)' : 'rgba(150,170,80,0.45)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const a = -Math.PI / 2 + rng.range(-0.9, 0.9), l = rng.range(2, 4.5);
          ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
        }
        ctx.stroke();
        if (g === GT.MEADOW && rng.chance(0.35)) {
          ctx.fillStyle = rng.pick(['#f2efe0', '#f0d24a', '#c59ad8', '#e8e8f8', '#d24a3a']);
          ctx.fillRect(x + rng.range(-3, 3), y + rng.range(-3, 3), 1.4, 1.4);
        }
      } else if (g === GT.ROAD || g === GT.TRACK) {
        if (rng.chance(0.4)) {
          ctx.fillStyle = rng.chance(0.5) ? 'rgba(80,70,58,0.5)' : 'rgba(190,180,160,0.5)';
          ctx.beginPath(); ctx.arc(x, y, rng.range(0.6, 1.5), 0, TAU); ctx.fill();
        }
        if (g === GT.TRACK && rng.chance(0.015)) this.puddle(ctx, x, y, rng);
      } else if (g === GT.MUD || g === GT.BANK) {
        if (rng.chance(0.02)) this.puddle(ctx, x, y, rng);
        if (g === GT.BANK && rng.chance(0.5)) {
          ctx.strokeStyle = rng.chance(0.5) ? 'rgba(70,90,40,0.8)' : 'rgba(110,120,60,0.7)';
          ctx.lineWidth = 0.9; ctx.beginPath();
          for (let i = 0; i < 4; i++) { const a = -Math.PI / 2 + rng.range(-0.5, 0.5); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * 6, y + Math.sin(a) * 6); }
          ctx.stroke();
        }
      } else if (g === GT.WATER) {
        if (rng.chance(0.25)) {
          ctx.strokeStyle = 'rgba(180,210,210,0.12)'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + rng.range(6, 16), y + rng.range(-1, 1)); ctx.stroke();
        }
      } else if (g === GT.WHEAT && rng.chance(0.15)) {
        ctx.fillStyle = rng.chance(0.3) ? 'rgba(200,40,30,0.8)' : 'rgba(240,220,140,0.5)';
        ctx.fillRect(x, y, 1.2, 1.2);
      }
      if (g === GT.FOREST && rng.chance(0.12)) {
        ctx.strokeStyle = 'rgba(70,110,40,0.7)'; ctx.lineWidth = 1; ctx.beginPath();
        for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + rng.range(-0.2, 0.2); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * 5, y + Math.sin(a) * 5); }
        ctx.stroke();
      }
    }
  },

  puddle(ctx, x, y, rng) {
    const rx = rng.range(4, 10), ry = rx * rng.range(0.4, 0.8), a = rng.range(0, TAU);
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.fillStyle = 'rgba(60,54,44,0.6)'; ctx.beginPath(); ctx.ellipse(0, 0, rx + 1.5, ry + 1.5, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(90,110,120,0.7)'; ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(200,220,230,0.25)'; ctx.beginPath(); ctx.ellipse(-rx * 0.3, -ry * 0.3, rx * 0.4, ry * 0.3, 0, 0, TAU); ctx.fill();
    ctx.restore();
  },

  /* ================================================================ decals */
  decal(ctx, d, ox, oy, sc) {
    const x = (d.x - ox) * sc, y = (d.y - oy) * sc, r = (d.r || 4) * sc;
    const rng = RNG(((d.x * 13) ^ (d.y * 7)) | 0);
    ctx.save();
    switch (d.t) {
      case 'crater': {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r * 1.5);
        g.addColorStop(0, 'rgba(32,26,20,0.95)'); g.addColorStop(0.45, 'rgba(58,46,34,0.9)');
        g.addColorStop(0.62, 'rgba(96,80,58,0.75)'); g.addColorStop(0.8, 'rgba(128,108,80,0.45)'); g.addColorStop(1, 'rgba(110,95,70,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 1.5, 0, TAU); ctx.fill();
        if (sc >= 0.9) {
          for (let i = 0; i < 18; i++) {
            const a = rng.range(0, TAU), dd = r * rng.range(0.9, 1.9);
            ctx.fillStyle = rng.chance(0.5) ? 'rgba(60,48,34,0.8)' : 'rgba(140,120,90,0.7)';
            ctx.beginPath(); ctx.arc(x + Math.cos(a) * dd, y + Math.sin(a) * dd, rng.range(0.6, 2.2), 0, TAU); ctx.fill();
          }
          ctx.strokeStyle = 'rgba(20,16,12,0.35)'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.arc(x + 1, y + 1, r * 0.55, Math.PI * 0.1, Math.PI * 1.1); ctx.stroke();
        }
        if (!d.old) {
          const s = ctx.createRadialGradient(x, y, r, x, y, r * 2.6);
          s.addColorStop(0, 'rgba(20,18,16,0.35)'); s.addColorStop(1, 'rgba(20,18,16,0)');
          ctx.fillStyle = s; ctx.beginPath(); ctx.arc(x, y, r * 2.6, 0, TAU); ctx.fill();
        }
        break;
      }
      case 'scorch': {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(10,8,6,0.55)'); g.addColorStop(1, 'rgba(10,8,6,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
        break;
      }
      case 'blood': {
        for (let i = 0; i < 5; i++) {
          ctx.fillStyle = rng.chance(0.5) ? 'rgba(96,14,12,0.75)' : 'rgba(70,10,8,0.7)';
          ctx.beginPath(); ctx.arc(x + rng.range(-r, r), y + rng.range(-r, r), rng.range(0.6, 2.4) * sc * 1.2, 0, TAU); ctx.fill();
        }
        break;
      }
      case 'track': {
        ctx.translate(x, y); ctx.rotate(d.a);
        ctx.fillStyle = d.wheel ? 'rgba(48,38,26,0.16)' : 'rgba(44,34,24,0.2)';
        const hw = d.w * sc, tw = (d.wheel ? 2 : d.tw || 5) * sc;
        ctx.fillRect(-2.5 * sc, -hw - tw / 2, 5 * sc, tw);
        ctx.fillRect(-2.5 * sc, hw - tw / 2, 5 * sc, tw);
        if (!d.wheel && sc >= 1) {
          ctx.fillStyle = 'rgba(30,24,16,0.12)';
          ctx.fillRect(-0.5, -hw - tw / 2, 1, tw); ctx.fillRect(-0.5, hw - tw / 2, 1, tw);
        }
        break;
      }
      case 'log': {
        ctx.translate(x, y); ctx.rotate(d.a);
        const len = r;
        if (d.tree !== 'bush') {
          ctx.strokeStyle = '#2f2418'; ctx.lineWidth = 5 * sc; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(-len * 0.3, 0); ctx.lineTo(len * 0.7, 0); ctx.stroke();
          ctx.strokeStyle = d.tree === 'birch' ? '#d8d2c4' : '#5c4630'; ctx.lineWidth = 3.4 * sc;
          ctx.beginPath(); ctx.moveTo(-len * 0.3, 0); ctx.lineTo(len * 0.7, 0); ctx.stroke();
          ctx.fillStyle = '#8b6a44'; ctx.beginPath(); ctx.arc(-len * 0.3, 0, 2 * sc, 0, TAU); ctx.fill();
        }
        const leaf = d.tree === 'pine' ? '#2c4424' : d.tree === 'birch' ? '#6a8a3a' : '#3c5524';
        for (let i = 0; i < 9; i++) {
          ctx.fillStyle = leaf; ctx.globalAlpha = 0.8;
          ctx.beginPath(); ctx.arc(len * rng.range(0.3, 0.95), rng.range(-len * 0.25, len * 0.25), rng.range(2.5, 5) * sc, 0, TAU); ctx.fill();
        }
        break;
      }
      case 'rubble': case 'planks': case 'brush': {
        for (let i = 0; i < 7; i++) {
          const px = x + rng.range(-r, r), py = y + rng.range(-r, r);
          if (d.t === 'rubble') { ctx.fillStyle = rng.pick(['#7d776c', '#9a9284', '#5d574e', '#a8705a']); ctx.fillRect(px, py, rng.range(1, 3) * sc, rng.range(1, 3) * sc); }
          else if (d.t === 'planks') { ctx.strokeStyle = '#6a5236'; ctx.lineWidth = 1.2 * sc; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + rng.range(-5, 5) * sc, py + rng.range(-5, 5) * sc); ctx.stroke(); }
          else { ctx.fillStyle = rng.chance(0.5) ? '#33461f' : '#4f5f2c'; ctx.beginPath(); ctx.arc(px, py, rng.range(1.5, 3.5) * sc, 0, TAU); ctx.fill(); }
        }
        break;
      }
      case 'oil': {
        ctx.fillStyle = 'rgba(16,14,12,0.45)'; ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.7, d.a || 0, 0, TAU); ctx.fill();
        break;
      }
      case 'bigscorch': {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(12,10,8,0.7)'); g.addColorStop(0.6, 'rgba(20,16,12,0.4)'); g.addColorStop(1, 'rgba(20,16,12,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
        break;
      }
    }
    ctx.restore();
  },

  /* ============================================================ particles */
  makePuffs() {
    const puff = (r, g, b, a, soft) => {
      const c = cnv(64, 64); const x = c.getContext('2d');
      const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, `rgba(${r},${g},${b},${a})`);
      gr.addColorStop(soft, `rgba(${r},${g},${b},${a * 0.55})`);
      gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
      x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
      return c;
    };
    // Lumpy smoke: a few soft blobs so it doesn't read as a perfect disc.
    const lumpy = (r, g, b, a) => {
      const c = cnv(64, 64); const x = c.getContext('2d');
      const rng = RNG(r * 31 + g * 7 + b);
      for (let i = 0; i < 6; i++) {
        const cx = 32 + rng.range(-9, 9), cy = 32 + rng.range(-9, 9), rr = rng.range(12, 20);
        const gr = x.createRadialGradient(cx - 3, cy - 3, 0, cx, cy, rr);
        const l = rng.range(-12, 18);
        gr.addColorStop(0, `rgba(${r + l | 0},${g + l | 0},${b + l | 0},${a})`);
        gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
        x.fillStyle = gr; x.beginPath(); x.arc(cx, cy, rr, 0, TAU); x.fill();
      }
      return c;
    };
    this.puffs = {
      smoke: lumpy(200, 200, 196, 0.5),
      grey: lumpy(120, 118, 114, 0.55),
      black: lumpy(34, 32, 30, 0.7),
      dust: lumpy(150, 132, 100, 0.5),
      water: puff(220, 235, 240, 0.8, 0.4),
      fire: puff(255, 160, 60, 0.9, 0.35),
      flash: puff(255, 236, 190, 1, 0.25),
      glow: puff(255, 120, 40, 0.6, 0.3),
      white: lumpy(236, 236, 232, 0.6),
      spark: puff(255, 230, 160, 1, 0.2),
    };
  },

  /* ================================================================= trees */
  makeTrees() {
    const make = (type, v) => {
      const R = 22, S = 2;
      const c = cnv(R * 2 * S * 1.35, R * 2 * S * 1.35);
      const x = c.getContext('2d');
      const rng = RNG(type.length * 100 + v * 17 + 5);
      x.translate(c.width / 2, c.height / 2); x.scale(S, S);
      const blob = (bx, by, br, c0, c1) => {
        const g = x.createRadialGradient(bx - br * 0.35, by - br * 0.4, br * 0.1, bx, by, br);
        g.addColorStop(0, c0); g.addColorStop(1, c1);
        x.fillStyle = g; x.beginPath(); x.arc(bx, by, br, 0, TAU); x.fill();
      };
      if (type === 'pine') {
        for (let layer = 0; layer < 4; layer++) {
          const rr = R * (1 - layer * 0.22), pts = 11 + layer;
          x.beginPath();
          for (let i = 0; i <= pts * 2; i++) {
            const a = i / (pts * 2) * TAU + v * 0.3 + layer * 0.2;
            const d = i % 2 ? rr * 0.66 : rr * rng.range(0.92, 1.05);
            const px = Math.cos(a) * d, py = Math.sin(a) * d;
            i ? x.lineTo(px, py) : x.moveTo(px, py);
          }
          const sh = layer * 14;
          x.fillStyle = `rgb(${32 + sh},${54 + sh},${34 + sh * 0.6})`;
          x.fill();
          x.strokeStyle = 'rgba(10,20,10,0.3)'; x.lineWidth = 0.6; x.stroke();
        }
        x.fillStyle = '#4a3a26'; x.beginPath(); x.arc(0, 0, 1.6, 0, TAU); x.fill();
      } else {
        const pal = {
          oak: ['#7d9c44', '#2d421b', 9, 0.95],
          birch: ['#a7b45c', '#4a6228', 9, 0.8],
          poplar: ['#6f8c3a', '#2a3e1a', 6, 0.75],
          fruit: ['#8fae52', '#3a5222', 6, 0.7],
          bush: ['#6c8a3c', '#2a3a18', 7, 0.7],
        }[type];
        const n = pal[2];
        const rr = R * pal[3];
        // Dark under-canopy, then lumps, then sunlit tops.
        x.fillStyle = 'rgba(20,32,12,0.9)';
        x.beginPath(); x.arc(0, 0, rr * 0.82, 0, TAU); x.fill();
        for (let i = 0; i < n; i++) {
          const a = i / n * TAU + rng.range(-0.3, 0.3), d = rr * rng.range(0.35, 0.62);
          blob(Math.cos(a) * d, Math.sin(a) * d, rr * rng.range(0.36, 0.5), pal[0], pal[1]);
        }
        blob(rng.range(-2, 2), rng.range(-2, 2), rr * 0.5, pal[0], pal[1]);
        for (let i = 0; i < 14; i++) {
          const a = rng.range(0, TAU), d = rr * rng.range(0, 0.8);
          x.fillStyle = `rgba(200,220,120,${rng.range(0.08, 0.2)})`;
          x.beginPath(); x.arc(Math.cos(a) * d - 2, Math.sin(a) * d - 2, rng.range(1, 3), 0, TAU); x.fill();
        }
        if (type === 'fruit') for (let i = 0; i < 10; i++) {
          x.fillStyle = v % 2 ? '#c8402c' : '#f0e8e0';
          const a = rng.range(0, TAU), d = rr * rng.range(0.1, 0.8);
          x.beginPath(); x.arc(Math.cos(a) * d, Math.sin(a) * d, 0.9, 0, TAU); x.fill();
        }
        if (type === 'birch') for (let i = 0; i < 6; i++) {
          x.strokeStyle = 'rgba(240,236,220,0.6)'; x.lineWidth = 0.8;
          const a = rng.range(0, TAU); x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.cos(a) * rr * 0.5, Math.sin(a) * rr * 0.5); x.stroke();
        }
      }
      return c;
    };
    for (const t of ['oak', 'pine', 'birch', 'poplar', 'fruit', 'bush']) {
      this.trees[t] = [0, 1, 2, 3].map((v) => make(t, v));
    }
    // Shared soft shadow.
    const s = cnv(64, 64), sx = s.getContext('2d');
    const g = sx.createRadialGradient(32, 32, 4, 32, 32, 32);
    g.addColorStop(0, 'rgba(0,0,0,0.5)'); g.addColorStop(0.65, 'rgba(0,0,0,0.38)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    sx.fillStyle = g; sx.fillRect(0, 0, 64, 64);
    this.shadow = s;
  },

  /* ============================================================= buildings */
  building(b) {
    const S = 2;
    const rng = RNG(b.seed);
    const W = b.w, H = b.h;
    // ---- roof
    const roof = cnv(W * S, H * S);
    const r = roof.getContext('2d');
    r.scale(S, S);
    const styles = {
      tile: [rng.pick(['#a0503a', '#9a4632', '#8c4b36', '#a85e42', '#7e5446']), 3],
      slate: [rng.pick(['#56606a', '#4c555d', '#5f6466']), 2.4],
      thatch: ['#a28a54', 2],
      plank: [rng.pick(['#6c5038', '#5e4a36']), 3],
      tin: ['#7c8184', 2],
      concrete: ['#8a8a82', 0],
    };
    const [base, rowGap] = styles[b.roofStyle];
    const along = b.ridgeX;
    const L = along ? W : H, D = along ? H : W;
    const hip = b.roofStyle === 'tile' || b.roofStyle === 'slate' || b.roofStyle === 'thatch';
    const hipIn = hip ? Math.min(D / 2, L / 3) : 0;
    // Faces in roof-local coordinates (ridge along x), then mapped.
    r.save();
    if (!along) { r.translate(0, H); r.rotate(-Math.PI / 2); }
    const faces = [
      { pts: [[0, 0], [L, 0], [L - hipIn, D / 2], [hipIn, D / 2]], light: 22, dir: 'n' },
      { pts: [[0, D], [L, D], [L - hipIn, D / 2], [hipIn, D / 2]], light: -26, dir: 's' },
    ];
    if (hip) {
      faces.push({ pts: [[0, 0], [hipIn, D / 2], [0, D]], light: 8, dir: 'w' });
      faces.push({ pts: [[L, 0], [L - hipIn, D / 2], [L, D]], light: -14, dir: 'e' });
    }
    if (b.roofStyle === 'concrete') {
      r.fillStyle = base; r.fillRect(0, 0, L, D);
      for (let i = 0; i < 30; i++) { r.fillStyle = `rgba(${rng.pick(['80,70,50', '60,60,56', '120,120,110'])},0.25)`; r.beginPath(); r.arc(rng.range(0, L), rng.range(0, D), rng.range(2, 8), 0, TAU); r.fill(); }
      r.fillStyle = '#1e1e1c'; r.fillRect(L * 0.2, D - 4, L * 0.6, 2.5);
      r.strokeStyle = 'rgba(0,0,0,0.4)'; r.lineWidth = 1.5; r.strokeRect(0.75, 0.75, L - 1.5, D - 1.5);
    } else {
      for (const f of faces) {
        r.save();
        r.beginPath(); f.pts.forEach((p, i) => (i ? r.lineTo(p[0], p[1]) : r.moveTo(p[0], p[1]))); r.closePath();
        r.fillStyle = U.shade(base, f.light); r.fill();
        r.clip();
        // Tile courses parallel to the eaves, staggered joints.
        if (rowGap) {
          const horiz = f.dir === 'n' || f.dir === 's';
          r.strokeStyle = 'rgba(0,0,0,0.22)'; r.lineWidth = 0.5;
          if (horiz) {
            for (let y = 0; y < D; y += rowGap) {
              r.beginPath(); r.moveTo(0, y); r.lineTo(L, y); r.stroke();
              if (b.roofStyle === 'tile' || b.roofStyle === 'slate') {
                const off = (Math.floor(y / rowGap) % 2) * 2;
                r.beginPath();
                for (let x = off; x < L; x += 4) { r.moveTo(x, y); r.lineTo(x, y + rowGap); }
                r.strokeStyle = 'rgba(0,0,0,0.12)'; r.stroke(); r.strokeStyle = 'rgba(0,0,0,0.22)';
              }
            }
          } else {
            for (let x = 0; x < L; x += rowGap) { r.beginPath(); r.moveTo(x, 0); r.lineTo(x, D); r.stroke(); }
          }
          if (b.roofStyle === 'plank' || b.roofStyle === 'tin') {
            r.strokeStyle = b.roofStyle === 'tin' ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.25)';
            for (let x = 0; x < L; x += b.roofStyle === 'tin' ? 2 : 4) { r.beginPath(); r.moveTo(x, 0); r.lineTo(x, D); r.stroke(); }
          }
          if (b.roofStyle === 'thatch') {
            for (let i = 0; i < 260; i++) {
              const x = rng.range(0, L), y = rng.range(0, D);
              r.strokeStyle = rng.chance(0.5) ? 'rgba(70,56,30,0.3)' : 'rgba(220,200,140,0.25)';
              r.beginPath(); r.moveTo(x, y); r.lineTo(x + rng.range(-1, 1), y + (y < D / 2 ? 3 : -3)); r.stroke();
            }
          }
        }
        // Weathering: moss and soot.
        for (let i = 0; i < 12; i++) {
          r.fillStyle = rng.chance(0.6) ? 'rgba(70,90,40,0.13)' : 'rgba(20,20,20,0.1)';
          r.beginPath(); r.arc(rng.range(0, L), rng.range(0, D), rng.range(1.5, 5), 0, TAU); r.fill();
        }
        r.restore();
      }
      // Ridge and hips.
      r.strokeStyle = U.shade(base, 40); r.lineWidth = 1.4; r.lineCap = 'round';
      r.beginPath(); r.moveTo(hipIn, D / 2); r.lineTo(L - hipIn, D / 2);
      if (hip) { r.moveTo(0, 0); r.lineTo(hipIn, D / 2); r.lineTo(0, D); r.moveTo(L, 0); r.lineTo(L - hipIn, D / 2); r.lineTo(L, D); }
      r.stroke();
      r.strokeStyle = 'rgba(0,0,0,0.5)'; r.lineWidth = 1; r.strokeRect(0.5, 0.5, L - 1, D - 1);
    }
    r.restore();
    // Church tower with a pyramid spire and cross.
    if (b.kind === 'church') {
      const ts = Math.min(30, H - 4);
      const tx = b.towerAt === 'e' ? W - ts - 2 : 2, ty = (H - ts) / 2;
      r.fillStyle = '#3c3f44'; r.fillRect(tx - 2, ty - 2, ts + 4, ts + 4);
      const cx = tx + ts / 2, cy = ty + ts / 2;
      const tri = (a, b2, c, col) => { r.fillStyle = col; r.beginPath(); r.moveTo(a[0], a[1]); r.lineTo(b2[0], b2[1]); r.lineTo(c[0], c[1]); r.fill(); };
      tri([tx, ty], [tx + ts, ty], [cx, cy], '#6d757e');
      tri([tx, ty], [tx, ty + ts], [cx, cy], '#5d656e');
      tri([tx + ts, ty], [tx + ts, ty + ts], [cx, cy], '#3f464e');
      tri([tx, ty + ts], [tx + ts, ty + ts], [cx, cy], '#353b42');
      r.strokeStyle = '#c8b070'; r.lineWidth = 1.2;
      r.beginPath(); r.moveTo(cx - 3, cy); r.lineTo(cx + 3, cy); r.moveTo(cx, cy - 4); r.lineTo(cx, cy + 4); r.stroke();
    }
    // Chimneys.
    if (b.kind === 'house' || (b.kind === 'church' && false)) {
      const n = rng.int(1, 2);
      b.chimneys = [];
      for (let i = 0; i < n; i++) {
        const t = rng.range(0.25, 0.75);
        const cx = along ? W * t : W / 2 + rng.range(-3, 3), cy = along ? H / 2 + rng.range(-3, 3) : H * t;
        r.fillStyle = '#7a4636'; r.fillRect(cx - 3.5, cy - 3.5, 7, 7);
        r.fillStyle = '#2a1e18'; r.fillRect(cx - 2, cy - 2, 4, 4);
        r.strokeStyle = 'rgba(0,0,0,0.5)'; r.lineWidth = 0.6; r.strokeRect(cx - 3.5, cy - 3.5, 7, 7);
        b.chimneys.push({ x: b.x + cx, y: b.y + cy });
      }
      b.smoking = rng.chance(0.35);
    }
    b.roofCv = roof;
    b.roofCur = cnv(roof.width, roof.height);
    b.roofCur.getContext('2d').drawImage(roof, 0, 0);

    // ---- interior: floor, walls, windows, furniture
    const fl = cnv(W * S, H * S);
    const f = fl.getContext('2d');
    f.scale(S, S);
    const wood = b.kind !== 'church' && b.kind !== 'bunker' && rng.chance(0.7);
    f.fillStyle = wood ? '#7a5d40' : b.kind === 'bunker' ? '#6c6c66' : '#8a8478';
    f.fillRect(0, 0, W, H);
    if (wood) {
      f.strokeStyle = 'rgba(40,26,14,0.35)'; f.lineWidth = 0.5;
      for (let y = 0; y < H; y += 3) { f.beginPath(); f.moveTo(0, y); f.lineTo(W, y); f.stroke(); }
      for (let y = 0; y < H; y += 3) for (let x = rng.range(0, 12); x < W; x += rng.range(10, 18)) { f.beginPath(); f.moveTo(x, y); f.lineTo(x, y + 3); f.stroke(); }
    } else {
      f.strokeStyle = 'rgba(30,30,26,0.25)'; f.lineWidth = 0.5;
      for (let y = 0; y < H; y += 6) for (let x = (y / 6) % 2 * 3; x < W; x += 6) f.strokeRect(x, y, 6, 6);
    }
    // Rooms.
    const wallCol = b.kind === 'barn' ? '#5f4a34' : rng.pick(['#d4cbb4', '#c9bfa6', '#b8b0a0', '#a89c88']);
    f.strokeStyle = U.shade(wallCol, -30); f.lineWidth = 1.6;
    if (b.kind === 'house' && W > 50 && H > 40) {
      const vx = W * rng.range(0.4, 0.6);
      f.beginPath(); f.moveTo(vx, 0); f.lineTo(vx, H * 0.4); f.moveTo(vx, H * 0.4 + 9); f.lineTo(vx, H); f.stroke();
      // Furniture.
      f.fillStyle = '#5a3f28'; f.fillRect(vx * 0.3, H * 0.35, 12, 8);
      f.fillStyle = '#4a3220'; for (const [dx, dy] of [[-3, 2], [13, 2], [4, -3], [4, 9]]) f.fillRect(vx * 0.3 + dx, H * 0.35 + dy, 3, 3);
      f.fillStyle = '#e6e0d0'; f.fillRect(vx + 5, 5, 10, 16); f.fillStyle = '#c0b8a8'; f.fillRect(vx + 5, 5, 10, 4);
      f.fillStyle = '#2c2a28'; f.fillRect(W - 10, H - 10, 7, 7);
      f.fillStyle = '#6b4a30'; f.fillRect(4, H - 8, 14, 5);
    } else if (b.kind === 'barn') {
      for (let i = 0; i < 6; i++) { f.fillStyle = '#b89a5a'; f.beginPath(); f.arc(rng.range(8, W - 8), rng.range(8, H - 8), rng.range(4, 7), 0, TAU); f.fill(); }
      f.fillStyle = '#5a4430'; f.fillRect(W * 0.6, H * 0.3, 14, 10);
    } else if (b.kind === 'church') {
      f.fillStyle = '#5a4030';
      for (let x = 22; x < W - 36; x += 8) { f.fillRect(x, 8, 4, H / 2 - 12); f.fillRect(x, H / 2 + 4, 4, H / 2 - 12); }
      f.fillStyle = '#d8d0c0'; f.fillRect(b.towerAt === 'e' ? 6 : W - 14, H / 2 - 7, 7, 14);
    } else if (b.kind === 'shed') {
      for (let i = 0; i < 3; i++) { f.fillStyle = '#6a5236'; f.fillRect(rng.range(4, W - 12), rng.range(4, H - 12), 8, 8); }
    }
    // Outer walls with windows and a door.
    f.strokeStyle = wallCol; f.lineWidth = 3.4;
    f.strokeRect(1.7, 1.7, W - 3.4, H - 3.4);
    f.strokeStyle = 'rgba(0,0,0,0.35)'; f.lineWidth = 0.6; f.strokeRect(0.3, 0.3, W - 0.6, H - 0.6); f.strokeRect(3.4, 3.4, W - 6.8, H - 6.8);
    for (const s of b.slots) {
      const lx = s.x - b.x, ly = s.y - b.y;
      f.fillStyle = '#8fa2ac';
      if (Math.abs(s.a) < 0.1 || Math.abs(Math.abs(s.a) - Math.PI) < 0.1) f.fillRect(Math.abs(s.a) < 0.1 ? W - 3.4 : 0, ly - 3, 3.4, 6);
      else f.fillRect(lx - 3, s.a < 0 ? 0 : H - 3.4, 6, 3.4);
    }
    f.fillStyle = '#4a3420'; f.fillRect(W / 2 - 4, H - 3.4, 8, 3.4);
    b.floorCv = fl;
    b.wallCol = wallCol;
  },

  roofHole(b, wx, wy, rad) {
    const S = 2, ctx = b.roofCur.getContext('2d');
    const lx = (wx - b.x) * S, ly = (wy - b.y) * S, rr = rad * S;
    const jag = (k) => {
      ctx.beginPath();
      for (let i = 0; i <= 12; i++) {
        const a = i / 12 * TAU, d = rr * k * (0.7 + Math.random() * 0.5);
        const x = lx + Math.cos(a) * d, y = ly + Math.sin(a) * d;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.closePath();
    };
    ctx.save();
    jag(1.3); ctx.fillStyle = '#3a2a1e'; ctx.fill();
    ctx.globalCompositeOperation = 'destination-out';
    jag(1.0); ctx.fill();
    ctx.restore();
  },

  rubble(b) {
    const S = 2;
    const c = cnv(b.w * S, b.h * S), x = c.getContext('2d');
    x.scale(S, S);
    x.drawImage(b.floorCv, 0, 0, b.w, b.h);
    x.fillStyle = 'rgba(20,18,16,0.55)'; x.fillRect(0, 0, b.w, b.h);
    const rng = RNG(b.seed + 1);
    for (let i = 0; i < b.w * b.h / 14; i++) {
      x.fillStyle = rng.pick(['#7a746a', '#948c7e', '#5d5850', '#a3735a', '#6a5a4a', b.wallCol || '#b0a890']);
      const s = rng.range(1, 4);
      x.fillRect(rng.range(-2, b.w), rng.range(-2, b.h), s, s * rng.range(0.6, 1.4));
    }
    x.strokeStyle = '#2e2218'; x.lineWidth = 1.6;
    for (let i = 0; i < 8; i++) {
      const px = rng.range(0, b.w), py = rng.range(0, b.h), a = rng.range(0, TAU), l = rng.range(8, 20);
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke();
    }
    // Wall stumps.
    x.strokeStyle = b.wallCol || '#b0a890'; x.lineWidth = 3;
    const seg = (ax, ay, bx, by) => { if (rng.chance(0.55)) { x.beginPath(); x.moveTo(ax, ay); x.lineTo(bx, by); x.stroke(); } };
    for (let t = 0; t < b.w; t += 10) { seg(t, 1.5, t + 10, 1.5); seg(t, b.h - 1.5, t + 10, b.h - 1.5); }
    for (let t = 0; t < b.h; t += 10) { seg(1.5, t, 1.5, t + 10); seg(b.w - 1.5, t, b.w - 1.5, t + 10); }
    b.rubbleCv = c;
  },

  /* ============================================================== vehicles */
  vehicle(key, faction) {
    const id = key + ':' + faction;
    if (this.veh[id]) return this.veh[id];
    const def = VEH[key];
    const F = FACTIONS[faction];
    const L = def.L, Wd = def.Wd;
    const pad = 10;
    const rng = RNG(key.length * 999 + L);
    const hull = cnv((L + pad * 2) * SPR, (Wd + pad * 2) * SPR);
    const h = hull.getContext('2d');
    h.scale(SPR, SPR); h.translate(L / 2 + pad, Wd / 2 + pad);
    const base = def.faction === 'axis' ? F.hull : F.hull;
    const camo = (ctx, w, hh) => {
      if (def.faction !== 'axis') {
        for (let i = 0; i < 18; i++) { ctx.fillStyle = `rgba(${rng.pick(['40,46,20', '96,100,60'])},0.12)`; ctx.beginPath(); ctx.arc(rng.range(-w / 2, w / 2), rng.range(-hh / 2, hh / 2), rng.range(2, 6), 0, TAU); ctx.fill(); }
        return;
      }
      const late = key === 'panther' || key === 'tiger' || key === 'stug';
      for (let i = 0; i < (late ? 14 : 9); i++) {
        ctx.fillStyle = rng.chance(0.55) ? 'rgba(78,92,48,0.85)' : 'rgba(104,70,44,0.8)';
        ctx.beginPath();
        const cx = rng.range(-w / 2, w / 2), cy = rng.range(-hh / 2, hh / 2);
        for (let k = 0; k < 7; k++) { const a = k / 7 * TAU, d = rng.range(2, 6); k ? ctx.lineTo(cx + Math.cos(a) * d * 1.6, cy + Math.sin(a) * d) : ctx.moveTo(cx + Math.cos(a) * d * 1.6, cy + Math.sin(a) * d); }
        ctx.fill();
      }
    };
    const insignia = (ctx, x, y, s, rot) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot || 0);
      if (F.insignia === 'star') {
        ctx.strokeStyle = 'rgba(235,235,225,0.9)'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.arc(0, 0, s, 0, TAU); ctx.stroke();
        ctx.fillStyle = 'rgba(235,235,225,0.95)'; ctx.beginPath();
        for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, d = i % 2 ? s * 0.38 : s * 0.92; i ? ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d) : ctx.moveTo(Math.cos(a) * d, Math.sin(a) * d); }
        ctx.fill();
      } else {
        ctx.fillStyle = '#f0f0e8'; ctx.fillRect(-s, -s * 0.36, s * 2, s * 0.72); ctx.fillRect(-s * 0.36, -s, s * 0.72, s * 2);
        ctx.fillStyle = '#141414'; ctx.fillRect(-s * 0.8, -s * 0.18, s * 1.6, s * 0.36); ctx.fillRect(-s * 0.18, -s * 0.8, s * 0.36, s * 1.6);
      }
      ctx.restore();
    };
    const tracks = (x0, x1, tw) => {
      for (const s of [-1, 1]) {
        const y = s * (Wd / 2 - tw / 2);
        h.fillStyle = '#26251f'; h.fillRect(x0, y - tw / 2, x1 - x0, tw);
        h.strokeStyle = '#46443a'; h.lineWidth = 0.7;
        for (let x = x0 + 0.5; x < x1; x += 1.8) { h.beginPath(); h.moveTo(x, y - tw / 2 + 0.4); h.lineTo(x, y + tw / 2 - 0.4); h.stroke(); }
        h.fillStyle = 'rgba(255,255,255,0.06)'; h.fillRect(x0, y - tw / 2, x1 - x0, 0.7);
      }
    };
    const wheels = (xs, ww, wl) => {
      for (const x of xs) for (const s of [-1, 1]) {
        h.fillStyle = '#1c1b18'; h.fillRect(x - wl / 2, s * (Wd / 2 - ww / 2) - ww / 2, wl, ww);
        h.fillStyle = '#3a3832'; h.fillRect(x - wl / 2 + 0.5, s * (Wd / 2 - ww / 2) - ww / 2 + 0.5, wl - 1, 1);
      }
    };
    const body = (pts, col) => {
      h.beginPath(); pts.forEach((p, i) => (i ? h.lineTo(p[0], p[1]) : h.moveTo(p[0], p[1]))); h.closePath();
      h.fillStyle = col; h.fill();
      h.save(); h.clip(); camo(h, L, Wd);
      // Sunlight from the north-west.
      const g = h.createLinearGradient(0, -Wd / 2, 0, Wd / 2);
      g.addColorStop(0, 'rgba(255,255,230,0.12)'); g.addColorStop(1, 'rgba(0,0,0,0.18)');
      h.fillStyle = g; h.fillRect(-L, -Wd, L * 2, Wd * 2);
      h.restore();
      h.strokeStyle = 'rgba(0,0,0,0.55)'; h.lineWidth = 0.6; h.stroke();
    };
    const hatch = (x, y, r) => {
      h.fillStyle = U.shade(base, -18); h.beginPath(); h.arc(x, y, r, 0, TAU); h.fill();
      h.strokeStyle = 'rgba(0,0,0,0.5)'; h.lineWidth = 0.5; h.stroke();
      h.fillStyle = 'rgba(255,255,255,0.12)'; h.beginPath(); h.arc(x - r * 0.3, y - r * 0.3, r * 0.4, 0, TAU); h.fill();
    };
    const grille = (x0, x1, w) => {
      h.fillStyle = 'rgba(0,0,0,0.25)'; h.fillRect(x0, -w / 2, x1 - x0, w);
      h.strokeStyle = 'rgba(0,0,0,0.45)'; h.lineWidth = 0.45;
      for (let x = x0 + 1; x < x1; x += 1.4) { h.beginPath(); h.moveTo(x, -w / 2 + 0.5); h.lineTo(x, w / 2 - 0.5); h.stroke(); }
    };
    const kind = def.kind;
    let barrel = 0, brake = false, turretSpr = null;
    if (kind === 'tank' || kind === 'td') {
      const tw = Wd * 0.24;
      tracks(-L / 2, L / 2, tw);
      if (def.skirts) {
        for (const s of [-1, 1]) for (let x = -L / 2 + 6; x < L / 2 - 6; x += 6.4) {
          h.fillStyle = U.shade(base, -6); h.fillRect(x, s * (Wd / 2 + 0.6) - 0.9, 6, 1.8);
          h.strokeStyle = 'rgba(0,0,0,0.4)'; h.lineWidth = 0.3; h.strokeRect(x, s * (Wd / 2 + 0.6) - 0.9, 6, 1.8);
        }
      }
      const bw = Wd * 0.74;
      let pts;
      if (key === 'sherman' || key === 'easy8' || key === 'm10') pts = [[-L / 2 + 1, -bw / 2], [L / 2 - 5, -bw / 2], [L / 2 - 1, -bw / 2 + 3], [L / 2 - 1, bw / 2 - 3], [L / 2 - 5, bw / 2], [-L / 2 + 1, bw / 2]];
      else if (key === 'panther') pts = [[-L / 2 + 1, -bw / 2 - 1], [L / 2 - 8, -bw / 2 - 1], [L / 2, -bw / 2 + 4], [L / 2, bw / 2 - 4], [L / 2 - 8, bw / 2 + 1], [-L / 2 + 1, bw / 2 + 1]];
      else if (key === 'tiger') pts = [[-L / 2 + 1, -Wd / 2 + 0.5], [L / 2 - 1, -Wd / 2 + 0.5], [L / 2 - 1, Wd / 2 - 0.5], [-L / 2 + 1, Wd / 2 - 0.5]];
      else pts = [[-L / 2 + 1, -bw / 2], [L / 2 - 2, -bw / 2], [L / 2, -bw / 2 + 2], [L / 2, bw / 2 - 2], [L / 2 - 2, bw / 2], [-L / 2 + 1, bw / 2]];
      body(pts, base);
      if (key === 'tiger') { h.fillStyle = 'rgba(0,0,0,0.25)'; h.fillRect(-L / 2 + 1, -Wd / 2 + 0.5, L - 2, tw * 0.5); h.fillRect(-L / 2 + 1, Wd / 2 - 0.5 - tw * 0.5, L - 2, tw * 0.5); }
      if (key === 'sherman' || key === 'easy8' || key === 'm10') {
        h.fillStyle = 'rgba(255,255,240,0.1)'; h.fillRect(L / 2 - 12, -bw / 2 + 1, 7, bw - 2);
        h.strokeStyle = 'rgba(0,0,0,0.3)'; h.lineWidth = 0.5; h.beginPath(); h.moveTo(L / 2 - 12, -bw / 2); h.lineTo(L / 2 - 12, bw / 2); h.stroke();
      }
      // Engine deck at the rear.
      grille(-L / 2 + 2, -L / 2 + L * 0.28, bw * 0.55);
      h.fillStyle = '#202020'; h.fillRect(-L / 2 - 1, -bw / 2 + 2, 2, 3); h.fillRect(-L / 2 - 1, bw / 2 - 5, 2, 3);
      // Driver and radio-operator hatches, headlights, spare track, tools.
      if (!def.casemate) { hatch(L / 2 - 9, -bw / 4, 2.4); hatch(L / 2 - 9, bw / 4, 2.4); }
      h.fillStyle = '#d8d6c0'; h.beginPath(); h.arc(L / 2 - 2, -bw / 2 + 1.5, 0.9, 0, TAU); h.arc(L / 2 - 2, bw / 2 - 1.5, 0.9, 0, TAU); h.fill();
      h.fillStyle = '#2d2c26'; for (let i = 0; i < 4; i++) h.fillRect(L / 2 - 4, -5 + i * 2.6, 1.6, 2.1);
      h.strokeStyle = '#5c4a32'; h.lineWidth = 0.9; h.beginPath(); h.moveTo(-L / 2 + 6, bw / 2 - 1.5); h.lineTo(-L / 2 + 16, bw / 2 - 1.5); h.stroke();
      h.strokeStyle = '#555'; h.lineWidth = 0.6; h.beginPath(); h.moveTo(-L / 2 + 18, bw / 2 - 1.5); h.lineTo(-L / 2 + 25, bw / 2 - 1.5); h.stroke();
      if (def.casemate) {
        // StuG superstructure: a low boxy casemate with the gun mounted off-centre.
        body([[-L * 0.15, -bw / 2 + 1.5], [L * 0.28, -bw / 2 + 1.5], [L * 0.34, -bw / 2 + 4], [L * 0.34, bw / 2 - 4], [L * 0.28, bw / 2 - 1.5], [-L * 0.15, bw / 2 - 1.5]], U.shade(base, 6));
        hatch(-L * 0.02, -bw / 4, 2.6); hatch(-L * 0.02, bw / 4, 2.2);
        h.fillStyle = '#2a2a26'; h.beginPath(); h.arc(L * 0.12, -bw / 4 - 1, 1.1, 0, TAU); h.fill();
      }
      insignia(h, -L * 0.33, 0, F.insignia === 'star' ? 3.5 : 2.6);
    } else if (kind === 'apc') {
      const tw = Wd * 0.22;
      tracks(-L / 2, L * 0.12, tw);
      wheels([L / 2 - 6], 3.5, 7);
      const bw = Wd * 0.82;
      body(key === 'sdkfz251'
        ? [[-L / 2 + 1, -bw / 2], [L * 0.1, -bw / 2], [L / 2 - 2, -bw / 2 + 4.5], [L / 2 - 2, bw / 2 - 4.5], [L * 0.1, bw / 2], [-L / 2 + 1, bw / 2]]
        : [[-L / 2 + 1, -bw / 2], [L / 2 - 4, -bw / 2], [L / 2 - 1, -bw / 2 + 2], [L / 2 - 1, bw / 2 - 2], [L / 2 - 4, bw / 2], [-L / 2 + 1, bw / 2]], base);
      // Open troop compartment with benches.
      h.fillStyle = '#2b2a22'; h.fillRect(-L / 2 + 3, -bw / 2 + 2, L * 0.58, bw - 4);
      h.fillStyle = '#4a4232'; h.fillRect(-L / 2 + 4, -bw / 2 + 2.5, L * 0.56, 2.2); h.fillRect(-L / 2 + 4, bw / 2 - 4.7, L * 0.56, 2.2);
      grille(L * 0.2, L / 2 - 4, bw * 0.6);
      if (key === 'halftrack') { h.fillStyle = '#2d2c26'; h.fillRect(L / 2 - 1, -3, 2.5, 6); }
      insignia(h, L * 0.28, 0, F.insignia === 'star' ? 3 : 2.4);
    } else if (kind === 'car') {
      wheels([-L / 2 + 5, L / 2 - 5], 3.4, 5.5);
      const bw = Wd * 0.74;
      body([[-L / 2 + 1, -bw / 2], [L / 2 - 2, -bw / 2], [L / 2, -bw / 2 + 2], [L / 2, bw / 2 - 2], [L / 2 - 2, bw / 2], [-L / 2 + 1, bw / 2]], base);
      h.fillStyle = '#2e2b22'; h.fillRect(-L / 2 + 3, -bw / 2 + 1.5, L * 0.55, bw - 3);
      h.fillStyle = '#5a4a32'; h.fillRect(-L * 0.05, -bw / 2 + 2, 4, 3.4); h.fillRect(-L * 0.05, bw / 2 - 5.4, 4, 3.4); h.fillRect(-L / 2 + 4, -bw / 2 + 2, 5, bw - 4);
      h.strokeStyle = '#9aa8a8'; h.lineWidth = 0.7; h.beginPath(); h.moveTo(L * 0.12, -bw / 2 + 1); h.lineTo(L * 0.12, bw / 2 - 1); h.stroke();
      h.fillStyle = '#1c1b18'; h.beginPath(); h.arc(-L / 2 - 1, 0, 2.6, 0, TAU); h.fill();
      insignia(h, L * 0.3, 0, F.insignia === 'star' ? 2.6 : 2);
    } else if (kind === 'truck') {
      wheels([-L / 2 + 6, -L / 2 + 12, L / 2 - 7], 3.4, 5.5);
      const bw = Wd * 0.86;
      body([[L * 0.12, -bw / 2], [L / 2 - 1, -bw / 2 + 1], [L / 2 - 1, bw / 2 - 1], [L * 0.12, bw / 2]], base);
      h.fillStyle = U.shade(base, -20); h.fillRect(L * 0.12, -bw / 2 + 1, 8, bw - 2);
      grille(L / 2 - 9, L / 2 - 2, bw * 0.6);
      // Canvas tarp with ribs over the cargo bed.
      h.fillStyle = def.faction === 'axis' ? '#8a805c' : '#6d6a48'; h.fillRect(-L / 2, -bw / 2, L * 0.6, bw);
      h.strokeStyle = 'rgba(0,0,0,0.3)'; h.lineWidth = 0.7;
      for (let x = -L / 2 + 3; x < L * 0.1; x += 5) { h.beginPath(); h.moveTo(x, -bw / 2); h.lineTo(x, bw / 2); h.stroke(); }
      h.fillStyle = 'rgba(255,255,255,0.1)'; h.fillRect(-L / 2, -bw / 2, L * 0.6, bw * 0.4);
      h.strokeStyle = 'rgba(0,0,0,0.5)'; h.strokeRect(-L / 2, -bw / 2, L * 0.6, bw);
    } else if (kind === 'gun') {
      // Split trail, wheels and axle; the gun and shield form the "turret".
      h.strokeStyle = U.shade(base, -10); h.lineWidth = 2.4; h.lineCap = 'round';
      h.beginPath(); h.moveTo(2, -2); h.lineTo(-L / 2, -Wd / 2 + 3); h.moveTo(2, 2); h.lineTo(-L / 2, Wd / 2 - 3); h.stroke();
      h.strokeStyle = 'rgba(0,0,0,0.5)'; h.lineWidth = 0.5; h.stroke();
      h.fillStyle = '#1c1b18'; h.fillRect(-2.5, -Wd / 2 + 1, 6, 3.5); h.fillRect(-2.5, Wd / 2 - 4.5, 6, 3.5);
      h.fillStyle = '#4a4a40'; h.fillRect(-0.5, -Wd / 2 + 3, 2, Wd - 6);
    }
    // ---- turret
    const cal = def.gun ? def.gun.cal : 0;
    barrel = { 20: 13, 37: 18, 57: 24, 75: def.gun && def.gun.pen > 160 ? 38 : def.gun && def.gun.pen > 110 ? 30 : 22, 76: 30, 88: 33, 90: 34 }[cal] || 0;
    brake = ['pz4', 'tiger', 'pershing', 'easy8', 'stug', 'pak40', 'panther'].includes(key);
    if (def.turret || kind === 'gun' || def.casemate) {
      const tr = def.turret ? def.turret.r : 7;
      const t = cnv((tr * 2 + 20) * SPR, (tr * 2 + 20) * SPR);
      const x = t.getContext('2d');
      x.scale(SPR, SPR); x.translate(tr + 10, tr + 10);
      const shape = def.turret ? def.turret.shape : kind === 'gun' ? 'shield' : 'mantlet';
      const tb = (pts, col) => {
        x.beginPath(); pts.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.closePath();
        x.fillStyle = col; x.fill();
        x.save(); x.clip(); camo(x, tr * 2, tr * 2);
        const g = x.createRadialGradient(-tr * 0.4, -tr * 0.5, 1, 0, 0, tr * 1.3);
        g.addColorStop(0, 'rgba(255,255,230,0.22)'); g.addColorStop(1, 'rgba(0,0,0,0.25)');
        x.fillStyle = g; x.fillRect(-tr * 2, -tr * 2, tr * 4, tr * 4);
        x.restore();
        x.strokeStyle = 'rgba(0,0,0,0.6)'; x.lineWidth = 0.6; x.stroke();
      };
      const circ = (n, rx, ry, ox = 0) => { const p = []; for (let i = 0; i < n; i++) { const a = i / n * TAU; p.push([ox + Math.cos(a) * rx, Math.sin(a) * ry]); } return p; };
      const cup = (cx, cy, r) => {
        x.fillStyle = U.shade(base, -12); x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.fill();
        x.strokeStyle = 'rgba(0,0,0,0.55)'; x.lineWidth = 0.5; x.stroke();
        x.fillStyle = 'rgba(160,200,210,0.5)'; for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; x.fillRect(cx + Math.cos(a) * r * 0.8 - 0.3, cy + Math.sin(a) * r * 0.8 - 0.3, 0.6, 0.6); }
        x.fillStyle = 'rgba(255,255,255,0.15)'; x.beginPath(); x.arc(cx - r * 0.3, cy - r * 0.3, r * 0.45, 0, TAU); x.fill();
      };
      switch (shape) {
        case 'cast': tb(circ(18, tr, tr * 0.92, -1), base); x.fillStyle = U.shade(base, -10); x.fillRect(tr - 3, -3.5, 4, 7); cup(-tr * 0.35, tr * 0.38, 2.6); cup(-tr * 0.2, -tr * 0.45, 2); break;
        case 't23': tb([...circ(18, tr, tr * 0.86, 0)].map(([a, b2]) => [a < -tr * 0.5 ? a - 2 : a, b2]), base); x.fillStyle = U.shade(base, -10); x.fillRect(tr - 3, -4, 4.5, 8); cup(-tr * 0.35, tr * 0.38, 2.8); cup(-tr * 0.15, -tr * 0.45, 2); break;
        case 'round': tb(circ(16, tr, tr * 0.88), base); x.fillStyle = U.shade(base, -10); x.fillRect(tr - 2.5, -2.5, 3, 5); cup(-tr * 0.3, tr * 0.35, 2.1); break;
        case 'box': tb([[-tr, -tr * 0.85], [tr * 0.8, -tr * 0.85], [tr, -tr * 0.6], [tr, tr * 0.6], [tr * 0.8, tr * 0.85], [-tr, tr * 0.85]], base); x.fillStyle = U.shade(base, -10); x.fillRect(tr - 2, -3.5, 3.5, 7); cup(-tr * 0.4, tr * 0.4, 2.6); break;
        case 'pz4':
          x.fillStyle = U.shade(base, -4); x.beginPath(); x.moveTo(-tr - 3, -tr - 1); x.lineTo(tr * 0.4, -tr - 1); x.lineTo(tr * 0.4, -tr + 0.6); x.lineTo(-tr - 1.4, -tr + 0.6); x.lineTo(-tr - 1.4, tr - 0.6); x.lineTo(tr * 0.4, tr - 0.6); x.lineTo(tr * 0.4, tr + 1); x.lineTo(-tr - 3, tr + 1); x.closePath(); x.fill();
          tb([[-tr * 0.9, -tr * 0.8], [tr * 0.5, -tr * 0.8], [tr, -tr * 0.45], [tr, tr * 0.45], [tr * 0.5, tr * 0.8], [-tr * 0.9, tr * 0.8]], base);
          x.fillStyle = U.shade(base, -12); x.fillRect(tr - 2, -3, 3, 6); cup(-tr * 0.55, 0, 2.7); break;
        case 'panther': tb([[-tr, -tr * 0.8], [tr * 0.4, -tr * 0.68], [tr * 1.05, -tr * 0.38], [tr * 1.05, tr * 0.38], [tr * 0.4, tr * 0.68], [-tr, tr * 0.8]], base); x.fillStyle = U.shade(base, -10); x.fillRect(tr - 1, -2.8, 3.5, 5.6); cup(-tr * 0.5, -tr * 0.4, 2.6); break;
        case 'tiger': tb([[-tr * 0.95, -tr * 0.7], [-tr * 0.5, -tr * 0.95], [tr * 0.8, -tr * 0.95], [tr, -tr * 0.8], [tr, tr * 0.8], [tr * 0.8, tr * 0.95], [-tr * 0.5, tr * 0.95], [-tr * 0.95, tr * 0.7]], base);
          x.fillStyle = U.shade(base, -14); x.fillRect(-tr - 4, -tr * 0.55, 4, tr * 1.1); x.fillStyle = U.shade(base, -6); x.fillRect(tr - 2, -4.5, 4, 9); cup(-tr * 0.45, -tr * 0.45, 3); break;
        case 'open':
          tb([[-tr, -tr * 0.85], [tr * 0.6, -tr * 0.85], [tr, -tr * 0.4], [tr, tr * 0.4], [tr * 0.6, tr * 0.85], [-tr, tr * 0.85]], base);
          x.fillStyle = '#26241e'; x.beginPath(); x.moveTo(-tr + 1.6, -tr * 0.85 + 1.6); x.lineTo(tr * 0.5, -tr * 0.85 + 1.6); x.lineTo(tr - 1.6, -tr * 0.4); x.lineTo(tr - 1.6, tr * 0.4); x.lineTo(tr * 0.5, tr * 0.85 - 1.6); x.lineTo(-tr + 1.6, tr * 0.85 - 1.6); x.fill();
          x.fillStyle = '#3c3a2e'; x.fillRect(-tr * 0.5, -2, tr, 4); break;
        case 'shield':
          x.fillStyle = U.shade(base, -2); x.beginPath(); x.moveTo(3, -9); x.lineTo(5, -4); x.lineTo(5, 4); x.lineTo(3, 9); x.lineTo(1.5, 9); x.lineTo(3.3, 4); x.lineTo(3.3, -4); x.lineTo(1.5, -9); x.closePath(); x.fill();
          x.strokeStyle = 'rgba(0,0,0,0.6)'; x.lineWidth = 0.5; x.stroke();
          x.fillStyle = '#3a3a32'; x.fillRect(-5, -1.8, 9, 3.6); break;
        case 'mantlet':
          x.fillStyle = U.shade(base, -6); x.beginPath(); x.ellipse(2, 0, 3.4, 3, 0, 0, TAU); x.fill(); x.strokeStyle = 'rgba(0,0,0,0.5)'; x.lineWidth = 0.5; x.stroke(); break;
      }
      turretSpr = { c: t, cx: tr + 10, cy: tr + 10, r: tr };
    }
    const wreck = (src) => {
      const c = cnv(src.width, src.height), x = c.getContext('2d');
      x.drawImage(src, 0, 0);
      x.globalCompositeOperation = 'source-atop';
      x.fillStyle = 'rgba(22,18,14,0.72)'; x.fillRect(0, 0, c.width, c.height);
      const r2 = RNG(src.width);
      for (let i = 0; i < 20; i++) { x.fillStyle = r2.chance(0.5) ? 'rgba(120,60,30,0.35)' : 'rgba(0,0,0,0.4)'; x.beginPath(); x.arc(r2.range(0, c.width), r2.range(0, c.height), r2.range(2, 9), 0, TAU); x.fill(); }
      return c;
    };
    const out = {
      hull, hcx: L / 2 + pad, hcy: Wd / 2 + pad,
      turret: turretSpr, barrel, brake,
      hullWreck: wreck(hull), turretWreck: turretSpr ? wreck(turretSpr.c) : null,
    };
    this.veh[id] = out;
    return out;
  },

  // Small thumbnail for the reinforcement menu.
  thumb(entry, faction) {
    const c = cnv(96, 56), x = c.getContext('2d');
    if (entry.veh) {
      const v = this.vehicle(entry.veh, faction), def = VEH[entry.veh];
      const sc = Math.min(70 / (def.L + 20 + (v.barrel || 0) * 0.6), 40 / (def.Wd + 16));
      x.translate(42, 28); x.scale(sc / SPR * 1.6, sc / SPR * 1.6); x.rotate(-0.25);
      x.drawImage(v.hull, -v.hcx * SPR, -v.hcy * SPR);
      if (v.turret) {
        x.save(); x.translate((def.turret ? def.turret.x : 4) * SPR, 0);
        if (v.barrel) {
          x.fillStyle = '#3a3a32'; x.fillRect(0, -1.3 * SPR, (v.turret.r + v.barrel) * SPR, 2.6 * SPR);
        }
        x.drawImage(v.turret.c, -v.turret.cx * SPR, -v.turret.cy * SPR);
        x.restore();
      }
    } else {
      const F = FACTIONS[faction];
      const n = entry.units.length;
      for (let i = 0; i < n; i++) {
        const px = 48 + (i - (n - 1) / 2) * 13, py = 30 + (i % 2) * 6;
        x.fillStyle = 'rgba(0,0,0,0.3)'; x.beginPath(); x.ellipse(px + 1.5, py + 1.5, 5, 4, 0, 0, TAU); x.fill();
        x.fillStyle = F.uniform; x.beginPath(); x.ellipse(px, py, 4, 5.6, 0, 0, TAU); x.fill();
        x.fillStyle = F.helmet; x.beginPath(); x.arc(px, py - 0.5, 3, 0, TAU); x.fill();
        x.strokeStyle = '#3a2c1e'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(px + 2, py + 1); x.lineTo(px + 2, py - 9); x.stroke();
      }
    }
    return c.toDataURL();
  },
};
