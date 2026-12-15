'use strict';
/*
 * fx.js — particles and short-lived visuals: muzzle flashes, tracers, smoke,
 * fire, dust, debris, sparks, shell casings, blood, falling leaves, shockwaves,
 * water splashes and the odd tank turret thrown into the air.
 */

const FX = {
  parts: [],
  tracers: [],
  max: 5000,

  reset() { this.parts.length = 0; this.tracers.length = 0; },

  add(p) {
    if (this.parts.length >= this.max) {
      if (p.pri !== 1) return null;
      this.parts.splice(0, 200);
    }
    p.t = 0;
    p.z = p.z || 0; p.vz = p.vz || 0;
    p.vx = p.vx || 0; p.vy = p.vy || 0;
    p.rot = p.rot || 0; p.vr = p.vr || 0;
    p.drag = p.drag === undefined ? 1.5 : p.drag;
    p.alpha = p.alpha === undefined ? 1 : p.alpha;
    this.parts.push(p);
    return p;
  },

  puff(x, y, spr, s0, s1, life, o = {}) {
    return this.add(Object.assign({ type: 'puff', x, y, spr, s0, s1, life }, o));
  },

  update(dt) {
    const wind = G.wind;
    const P = this.parts;
    let j = 0;
    for (let i = 0; i < P.length; i++) {
      const p = P[i];
      p.t += dt;
      if (p.t >= p.life) continue;
      const k = Math.max(0, 1 - p.drag * dt);
      p.vx *= k; p.vy *= k;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.type === 'puff' && p.rise !== false) { p.x += wind.x * dt * (p.windy || 1); p.y += wind.y * dt * (p.windy || 1); }
      p.rot += p.vr * dt;
      if (p.grav) {
        p.vz -= p.grav * dt; p.z += p.vz * dt;
        if (p.z <= 0) {
          p.z = 0;
          if (p.bounce && Math.abs(p.vz) > 30) { p.vz = -p.vz * p.bounce; p.vx *= 0.5; p.vy *= 0.5; p.vr *= 0.5; }
          else {
            p.vz = 0; p.vx *= 0.3; p.vy *= 0.3; p.vr = 0;
            if (p.land) { p.land(p); p.land = null; }
          }
        }
      }
      if (p.type === 'leaf') { p.x += Math.sin(p.t * 5 + p.rot) * 8 * dt; }
      P[j++] = p;
    }
    P.length = j;
    const T = this.tracers;
    j = 0;
    for (let i = 0; i < T.length; i++) { const t = T[i]; t.t += dt; if (t.t < t.dur + 0.04) T[j++] = t; }
    T.length = j;
  },

  draw(ctx, view, layer) {
    const P = this.parts;
    const x0 = view.x0 - 60, x1 = view.x1 + 60, y0 = view.y0 - 60, y1 = view.y1 + 100;
    let additive = false;
    for (let i = 0; i < P.length; i++) {
      const p = P[i];
      if ((p.layer || 0) !== layer) continue;
      if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) continue;
      const f = p.t / p.life;
      const add = p.add === true;
      if (add !== additive) { ctx.globalCompositeOperation = add ? 'lighter' : 'source-over'; additive = add; }
      switch (p.type) {
        case 'puff': {
          const s = p.s0 + (p.s1 - p.s0) * (1 - (1 - f) * (1 - f));
          let a = p.alpha * (p.fadeIn ? Math.min(1, f / p.fadeIn) : 1) * (1 - f) * (p.hold ? Math.min(1, (1 - f) / 0.5) : 1);
          if (p.hold) a = p.alpha * Math.min(1, f / 0.08) * Math.min(1, (1 - f) * 2.2);
          if (a <= 0.01) break;
          ctx.globalAlpha = a > 1 ? 1 : a;
          const spr = Art.puffs[p.spr];
          if (p.rot) {
            ctx.save(); ctx.translate(p.x, p.y - p.z); ctx.rotate(p.rot);
            ctx.drawImage(spr, -s, -s, s * 2, s * 2); ctx.restore();
          } else ctx.drawImage(spr, p.x - s, p.y - p.z - s, s * 2, s * 2);
          break;
        }
        case 'debris': {
          const a = Math.min(1, (1 - f) * 4) * p.alpha;
          ctx.globalAlpha = a;
          if (p.z > 1) { ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(p.x + p.z * 0.3, p.y + p.z * 0.25, p.s, p.s); }
          ctx.save(); ctx.translate(p.x, p.y - p.z * 0.6); ctx.rotate(p.rot);
          ctx.fillStyle = p.col; ctx.fillRect(-p.s / 2, -p.s * 0.35, p.s, p.s * 0.7);
          ctx.restore();
          break;
        }
        case 'spark': {
          ctx.globalAlpha = 1 - f;
          ctx.strokeStyle = p.col || '#ffd27a'; ctx.lineWidth = p.w || 1;
          ctx.beginPath(); ctx.moveTo(p.x, p.y - p.z); ctx.lineTo(p.x - p.vx * 0.03, p.y - p.z - p.vy * 0.03); ctx.stroke();
          break;
        }
        case 'casing': {
          ctx.globalAlpha = Math.min(1, (1 - f) * 3);
          ctx.save(); ctx.translate(p.x, p.y - p.z * 0.6); ctx.rotate(p.rot);
          ctx.fillStyle = '#c9a24a'; ctx.fillRect(-p.s / 2, -p.s * 0.25, p.s, p.s * 0.5);
          ctx.restore();
          break;
        }
        case 'blood': {
          ctx.globalAlpha = (1 - f) * 0.9;
          ctx.fillStyle = '#7a1410'; ctx.beginPath(); ctx.arc(p.x, p.y - p.z, p.s, 0, TAU); ctx.fill();
          break;
        }
        case 'leaf': {
          ctx.globalAlpha = Math.min(1, (1 - f) * 3);
          ctx.save(); ctx.translate(p.x, p.y - p.z); ctx.rotate(p.t * 4 + p.rot);
          ctx.fillStyle = p.col; ctx.fillRect(-1.5, -0.8, 3, 1.6); ctx.restore();
          break;
        }
        case 'ring': {
          const r = p.s0 + (p.s1 - p.s0) * Math.sqrt(f);
          ctx.globalAlpha = (1 - f) * p.alpha;
          ctx.strokeStyle = p.col || 'rgba(255,240,220,1)'; ctx.lineWidth = p.w || 2;
          ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.stroke();
          break;
        }
        case 'sprite': {
          ctx.globalAlpha = Math.min(1, (1 - f) * 6);
          const sh = p.z * 0.35;
          if (p.z > 1) {
            ctx.save(); ctx.globalAlpha *= 0.35; ctx.translate(p.x + sh, p.y + sh); ctx.rotate(p.rot); ctx.scale(1 / SPR, 1 / SPR);
            ctx.filter = 'brightness(0)'; ctx.drawImage(p.img, -p.cx, -p.cy); ctx.filter = 'none'; ctx.restore();
          }
          const sc = 1 + p.z / 160;
          ctx.save(); ctx.translate(p.x, p.y - p.z * 0.4); ctx.rotate(p.rot); ctx.scale(sc / SPR, sc / SPR);
          ctx.drawImage(p.img, -p.cx, -p.cy); ctx.restore();
          break;
        }
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  },

  drawTracers(ctx) {
    ctx.lineCap = 'round';
    for (const t of this.tracers) {
      const len = t.len;
      const h = Math.min(1, t.t / t.dur);
      const dx = t.x1 - t.x0, dy = t.y1 - t.y0;
      const d = Math.hypot(dx, dy) || 1;
      const hx = t.x0 + dx * h, hy = t.y0 + dy * h;
      const tl = Math.min(len, d * h);
      const tx = hx - dx / d * tl, ty = hy - dy / d * tl;
      const fade = t.t > t.dur ? 1 - (t.t - t.dur) / 0.04 : 1;
      if (t.bright) {
        ctx.globalAlpha = 0.35 * fade; ctx.strokeStyle = t.col; ctx.lineWidth = t.w * 3;
        ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
      }
      ctx.globalAlpha = (t.bright ? 1 : 0.4) * fade; ctx.strokeStyle = t.bright ? '#fff6d0' : t.col; ctx.lineWidth = t.w;
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  },

  tracer(x0, y0, x1, y1, bright, col, speed) {
    const d = Math.hypot(x1 - x0, y1 - y0);
    this.tracers.push({ x0, y0, x1, y1, t: 0, dur: d / (speed || 2600), len: bright ? 26 : 16, bright, col: col || (bright ? '#ffb347' : '#fff3c8'), w: bright ? 1.3 : 0.8 });
  },

  /* ------------------------------------------------------------ composites */
  muzzle(x, y, a, size) {
    const s = size || 1;
    this.add({ type: 'puff', spr: 'flash', x: x + Math.cos(a) * 2 * s, y: y + Math.sin(a) * 2 * s, s0: 3 * s, s1: 6 * s, life: 0.06, add: true, layer: 1 });
    this.add({ type: 'puff', spr: 'fire', x: x + Math.cos(a) * 4 * s, y: y + Math.sin(a) * 4 * s, s0: 2 * s, s1: 3 * s, life: 0.05, add: true, layer: 1 });
    if (s > 0.9 || Math.random() < 0.3)
      this.puff(x + Math.cos(a) * 4 * s, y + Math.sin(a) * 4 * s, 'smoke', 2 * s, 6 * s, 0.6 + s * 0.2, { vx: Math.cos(a) * 20, vy: Math.sin(a) * 20, alpha: 0.35, layer: 1 });
  },

  cannon(x, y, a, cal) {
    const s = cal / 40;
    this.add({ type: 'puff', spr: 'flash', x: x + Math.cos(a) * 4, y: y + Math.sin(a) * 4, s0: 10 * s, s1: 18 * s, life: 0.09, add: true, layer: 1, pri: 1 });
    this.add({ type: 'puff', spr: 'fire', x: x + Math.cos(a) * 8 * s, y: y + Math.sin(a) * 8 * s, s0: 6 * s, s1: 12 * s, life: 0.12, add: true, layer: 1 });
    for (let i = 0; i < 7; i++) {
      const sa = a + (Math.random() - 0.5) * 1.2;
      const sp = 60 + Math.random() * 90;
      this.puff(x + Math.cos(a) * 6, y + Math.sin(a) * 6, 'smoke', 4 * s, 16 * s, 1.6 + Math.random(), { vx: Math.cos(sa) * sp, vy: Math.sin(sa) * sp, drag: 2.5, alpha: 0.5, layer: 1 });
    }
    // Ground blast kicks dust out sideways.
    for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
      const sa = a + side * (1.2 + Math.random() * 0.4);
      this.puff(x, y, 'dust', 5 * s, 15 * s, 1.2, { vx: Math.cos(sa) * 70, vy: Math.sin(sa) * 70, drag: 2.5, alpha: 0.4 });
    }
    this.add({ type: 'ring', x: x + Math.cos(a) * 6, y: y + Math.sin(a) * 6, s0: 4, s1: 30 * s, life: 0.25, alpha: 0.35, w: 1.5 });
  },

  impact(x, y, kind) {
    const m = G.map;
    const g = m.gAt(x, y);
    if (g === GT.WATER || g === GT.SHALLOW || g === GT.BRIDGE && !G.onBridge(x, y)) {
      this.puff(x, y, 'water', 1.5, 4, 0.35, { alpha: 0.8, vz: 0 });
      return;
    }
    const col = g === GT.ROAD ? 'dust' : g === GT.FOREST || g === GT.GRASS || g === GT.MEADOW ? 'dust' : 'dust';
    this.puff(x, y, col, 1.5, 5, 0.5 + Math.random() * 0.3, { alpha: 0.55 });
    if (kind === 'wall') {
      for (let i = 0; i < 3; i++) this.add({ type: 'debris', x, y, s: 1, col: '#9a9282', vx: rand(-40, 40), vy: rand(-40, 40), vz: rand(30, 80), grav: 300, life: 0.6, alpha: 1 });
    }
  },

  sparks(x, y, n, a) {
    for (let i = 0; i < n; i++) {
      const sa = (a === undefined ? Math.random() * TAU : a + (Math.random() - 0.5) * 2.2);
      const sp = 120 + Math.random() * 220;
      this.add({ type: 'spark', x, y, vx: Math.cos(sa) * sp, vy: Math.sin(sa) * sp, life: 0.15 + Math.random() * 0.2, drag: 3, add: true, layer: 1 });
    }
    this.add({ type: 'puff', spr: 'spark', x, y, s0: 3, s1: 7, life: 0.08, add: true, layer: 1 });
  },

  blood(x, y, a, n) {
    for (let i = 0; i < (n || 5); i++) {
      const sa = a + (Math.random() - 0.5) * 1.2, sp = 30 + Math.random() * 60;
      this.add({ type: 'blood', x, y, s: 0.6 + Math.random() * 0.8, vx: Math.cos(sa) * sp, vy: Math.sin(sa) * sp, vz: 20 + Math.random() * 30, grav: 200, life: 0.5, drag: 1 });
    }
  },

  casing(x, y, a) {
    const sa = a + Math.PI / 2 + (Math.random() - 0.5) * 0.6;
    this.add({ type: 'casing', x, y, s: 1.6, vx: Math.cos(sa) * 40, vy: Math.sin(sa) * 40, vz: 40, grav: 260, bounce: 0.35, vr: rand(-20, 20), life: 2.5, drag: 1 });
  },

  leaves(x, y, n, col) {
    for (let i = 0; i < n; i++) this.add({ type: 'leaf', x: x + rand(-8, 8), y: y + rand(-8, 8), z: 10 + Math.random() * 10, vz: -6, grav: 4, col: col || pick(['#4f6b2c', '#6d8a3a', '#3b5222', '#8a8a3a']), life: 2 + Math.random() * 2, drag: 1, rot: rand(0, TAU) });
  },

  explosion(x, y, power, opts = {}) {
    const m = G.map;
    const s = Math.sqrt(power);
    const g = m.gAt(x, y);
    const water = (g === GT.WATER || g === GT.SHALLOW || g === GT.BRIDGE) && !G.onBridge(x, y);
    this.add({ type: 'puff', spr: 'flash', x, y, s0: 14 * s, s1: 28 * s, life: 0.12, add: true, layer: 1, pri: 1 });
    this.add({ type: 'ring', x, y, s0: 6, s1: 60 * s, life: 0.35, alpha: 0.5, w: 2, pri: 1 });
    if (water) {
      for (let i = 0; i < 10 + s * 4; i++) {
        const a = Math.random() * TAU, sp = Math.random() * 40 * s;
        this.puff(x + Math.cos(a) * 4, y + Math.sin(a) * 4, 'water', 4 * s, 10 * s, 1.2 + Math.random(), { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: 80 + Math.random() * 120, grav: 160, alpha: 0.8, layer: 1 });
      }
      this.add({ type: 'ring', x, y, s0: 4, s1: 40 * s, life: 1.2, alpha: 0.4, w: 1.5, col: '#dfeef0' });
      return;
    }
    // Fireball.
    for (let i = 0; i < 4 + s * 2; i++) {
      const a = Math.random() * TAU, d = Math.random() * 6 * s;
      this.puff(x + Math.cos(a) * d, y + Math.sin(a) * d, 'fire', 6 * s, 14 * s, 0.25 + Math.random() * 0.25, { add: true, layer: 1, vx: Math.cos(a) * 30, vy: Math.sin(a) * 30 });
    }
    // Rising smoke and dust.
    for (let i = 0; i < 6 + s * 3; i++) {
      const a = Math.random() * TAU, sp = (20 + Math.random() * 50) * s * 0.5;
      this.puff(x, y, Math.random() < 0.5 ? (opts.dark ? 'black' : 'grey') : 'dust', 6 * s, (16 + Math.random() * 14) * s, 2 + Math.random() * 3, { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: 1.4, alpha: 0.6, fadeIn: 0.05, layer: 1, windy: 1.5, rot: Math.random() * TAU, vr: rand(-0.3, 0.3) });
    }
    // Clods of earth, stones, splinters.
    const dirt = g === GT.ROAD ? ['#8a8070', '#6a6050'] : g === GT.WHEAT ? ['#b8964e', '#6a4e34'] : ['#5a4632', '#3e3022', '#6e5a3e'];
    for (let i = 0; i < 10 + s * 5; i++) {
      const a = Math.random() * TAU, sp = (40 + Math.random() * 120) * Math.min(2, s * 0.6);
      this.add({ type: 'debris', x, y, s: 1 + Math.random() * 2.2 * Math.min(2, s * 0.5), col: pick(dirt), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: 60 + Math.random() * 160, grav: 320, drag: 0.6, vr: rand(-12, 12), life: 1.5 + Math.random(), alpha: 1 });
    }
    for (let i = 0; i < 6 + s * 2; i++) {
      const a = Math.random() * TAU, sp = 160 + Math.random() * 200;
      this.add({ type: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.2 + Math.random() * 0.3, drag: 2, add: true, layer: 1 });
    }
    // Lingering ground haze.
    this.puff(x, y, 'dust', 14 * s, 30 * s, 5, { alpha: 0.28, fadeIn: 0.1, drag: 0.5, windy: 0.8 });
  },

  // Persistent fire/smoke emitters, called every frame by burning things.
  burn(x, y, intensity, dt, dark) {
    if (Math.random() < intensity * dt * 14) {
      this.puff(x + rand(-4, 4) * intensity, y + rand(-4, 4) * intensity, 'fire', 3 * intensity, 7 * intensity, 0.4 + Math.random() * 0.4, { add: true, layer: 1, vx: rand(-8, 8), vy: rand(-14, -4) });
    }
    if (Math.random() < intensity * dt * 6) {
      this.puff(x + rand(-3, 3), y + rand(-3, 3), dark === false ? 'grey' : 'black', 5 * intensity, 18 * intensity, 4 + Math.random() * 3, { alpha: 0.55, fadeIn: 0.08, windy: 2.2, layer: 1, vx: rand(-5, 5), vy: rand(-10, 0), rot: Math.random() * TAU, vr: rand(-0.2, 0.2) });
    }
    if (Math.random() < intensity * dt * 3) {
      this.add({ type: 'spark', x, y, vx: rand(-30, 30), vy: rand(-60, -20), life: 0.6, drag: 0.8, add: true, layer: 1, col: '#ff9a40', w: 1 });
    }
  },
};
