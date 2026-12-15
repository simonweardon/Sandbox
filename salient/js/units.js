'use strict';
/*
 * units.js — soldiers and vehicles.
 *
 * A soldier has a stance, a primary weapon with a magazine and reserve, maybe a
 * sidearm and grenades, health, suppression, morale and a name. A vehicle has
 * hull and turret, modules that break (tracks, engine, gun, turret ring, ammo
 * rack), crew in seats that matter (no driver, no movement; no gunner, no main
 * gun), passengers, two kinds of shell, and machine guns on their own mounts.
 */

let UID = 1;
function mkWeapon(key) {
  const d = WEAPONS[key];
  return { key, d, mag: d.mag, reserve: d.reserve, cool: Math.random() * 0.5, reload: 0, burst: 0 };
}

/* ================================================================ SOLDIER */
class Soldier {
  constructor(type, side, x, y, ctrl) {
    this.id = UID++;
    this.kind = 'inf';
    this.type = type;
    this.def = INF[type];
    this.side = side;
    this.ctrl = ctrl;
    this.x = x; this.y = y;
    this.alive = true;
    const fac = G.sides[side].faction;
    this.fac = fac;
    this.primary = mkWeapon(this.def.w[fac]);
    this.sidearm = this.def.side ? mkWeapon(this.def.side[fac]) : null;
    this.extra = this.def.extra && this.def.extra[fac] ? mkWeapon(this.def.extra[fac]) : null;
    if (this.def.rockets && this.primary.d.cls !== 'at') this.rockets = this.def.rockets;
    this.nades = this.def.nades || 0;
    this.smokes = this.def.smoke || 0;
    this.atnades = this.def.atnades || 0;
    this.hp = this.maxHp = this.def.hp;
    this.stance = 0; this.want = 0; this.stanceT = 0; this.stanceLock = null;
    this.face = side === 0 ? -Math.PI / 2 : Math.PI / 2; this.aim = this.face;
    this.path = null; this.order = null; this.queue = [];
    this.target = null; this.tgtLOS = false; this.aimT = 0;
    this.sup = 0; this.lastSup = -10; this.threat = null;
    this.inVeh = null; this.inBld = null; this.slot = null; this.post = null;
    this.vis = [side === 0, side === 1]; this.seen = [0, 0];
    const N = NAMES[fac];
    this.name = pick(N.first) + ' ' + pick(N.last);
    this.rankI = this.def.officer ? 5 : this.def.leader ? 2 : randi(0, 1);
    this.kills = 0;
    this.walk = Math.random() * 10;
    this.holdFire = false;
    this.lastFired = -10;
    this.thinkT = Math.random() * 0.4;
    this.nadeCD = rand(3, 8);
    this.coverCD = 0;
    this.stuckT = 0;
    this.moving = false;
    this.wounded = false;
    this.squad = null;
    this.selected = false;
    this.healT = 0;
  }

  get rank() { return NAMES[this.fac].ranks[this.rankI]; }
  get label() { return this.rank + ' ' + this.name; }
  hitR() { return this.stance === 2 ? 3.3 : this.stance === 1 ? 4.3 : 5.2; }
  isHidden() { return !!this.inVeh; }

  /* ------------------------------------------------------------- orders */
  command(o, queue) {
    if (queue && (this.order || (this.path && this.path.length))) { this.queue.push(o); return; }
    this.queue = [];
    this.exec(o);
  }

  exec(o) {
    this.order = o;
    this.forced = null;
    if (!o) { this.path = null; return; }
    if (this.inVeh && o.t !== 'unload') { this.inVeh.dropOut(this); }
    if (this.post && o.t !== 'attack' && o.t !== 'fireAt' && o.t !== 'stance') this.leavePost();
    if (this.inBld && (o.t === 'move' || o.t === 'enter' || (o.t === 'garrison' && o.b !== this.inBld))) this.leaveBuilding();
    switch (o.t) {
      case 'move': this.goTo(o.x, o.y); break;
      case 'enter': this.goTo(o.v.x, o.v.y); o.retry = 2; break;
      case 'garrison': { const p = this.doorOf(o.b); this.goTo(p.x, p.y); break; }
      case 'attack': this.target = o.target; this.path = null; break;
      case 'fireAt': this.forced = { x: o.x, y: o.y }; this.path = null; break;
      case 'throw': this.path = null; break;
    }
  }

  goTo(x, y) {
    this.dest = { x, y };
    this.pathPending = true;
    Path.request(this, x, y, 'inf', (p) => { this.path = p; this.stuckT = 0; this.pathPending = false; });
  }

  doorOf(b) {
    // Nearest point just outside the building.
    const cx = U.clamp(this.x, b.x, b.x + b.w), cy = U.clamp(this.y, b.y, b.y + b.h);
    const dl = cx - b.x, dr = b.x + b.w - cx, dt = cy - b.y, db = b.y + b.h - cy;
    const m = Math.min(dl, dr, dt, db);
    if (m === dl) return { x: b.x - 9, y: cy };
    if (m === dr) return { x: b.x + b.w + 9, y: cy };
    if (m === dt) return { x: cx, y: b.y - 9 };
    return { x: cx, y: b.y + b.h + 9 };
  }

  arrived() {
    const o = this.order;
    this.path = null;
    if (o && o.t === 'move') this.order = null;
    if (o && o.t === 'garrison') { if (!this.enterBuilding(o.b)) this.order = null; }
    if (o && o.t === 'enter') this.tryBoard(o.v);
    if (!this.order && this.queue.length) this.exec(this.queue.shift());
  }

  tryBoard(v) {
    if (!v.alive || (v.side !== this.side && !v.abandoned)) { this.order = null; return; }
    if (Math.hypot(v.x - this.x, v.y - this.y) > v.def.L / 2 + 22) { if (this.order && --this.order.retry > 0) this.goTo(v.x, v.y); else this.order = null; return; }
    const ok = v.board(this);
    if (!ok && this.side === G.player && this.ctrl === 'player') G.msg(`${v.def.name} is full.`, 'info', v);
    this.order = null;
  }

  enterBuilding(b) {
    if (b.destroyed) return false;
    if (b.occupants.some((o) => o.side !== this.side)) return false;
    if (b.occupants.length >= b.cap) { if (this.ctrl === 'player') G.msg('That building is full.', 'info', b); return false; }
    let best = null, bd = 1e9;
    for (const s of b.slots) if (!s.occ) { const d = Math.hypot(s.x - this.x, s.y - this.y); if (d < bd) { bd = d; best = s; } }
    if (!best) return false;
    this.inBld = b; this.slot = best; best.occ = this;
    b.occupants.push(this);
    this.x = best.x; this.y = best.y; this.face = this.aim = best.a;
    this.path = null; this.order = null;
    return true;
  }

  leaveBuilding() {
    const b = this.inBld; if (!b) return;
    const i = b.occupants.indexOf(this); if (i >= 0) b.occupants.splice(i, 1);
    if (this.slot) {
      this.slot.occ = null;
      this.x = this.slot.x + Math.cos(this.slot.a) * 14; this.y = this.slot.y + Math.sin(this.slot.a) * 14;
    }
    this.inBld = null; this.slot = null;
  }

  leavePost() {
    if (!this.post) return;
    const { v, seat } = this.post;
    if (seat.s === this) seat.s = null;
    this.post = null;
    if (v.alive && !v.crew.some((c) => c.s && c.s.alive)) v.abandon();
  }

  /* ------------------------------------------------------------- damage */
  suppress(amount, src) {
    if (!this.alive) return;
    let a = amount * (this.inBld ? 0.5 : 1) * (G.officerNear(this) ? 0.7 : 1);
    if (this.post) a *= 0.8;
    this.sup = Math.min(100, this.sup + a);
    this.lastSup = G.time;
    if (src && src.alive) this.threat = src;
  }

  hurt(dmg, src, ang, blast) {
    if (!this.alive) return;
    this.hp -= dmg;
    this.sup = Math.min(100, this.sup + 30);
    this.lastSup = G.time;
    if (src && src.alive && src.side !== this.side) this.threat = src;
    if (!this.inVeh && G.onScreen(this.x, this.y, 50)) FX.blood(this.x, this.y, ang || 0, blast ? 8 : 4);
    if (this.hp <= 0) { this.die(src); return; }
    if (this.hp < this.maxHp * 0.4) this.wounded = true;
  }

  die(src) {
    if (!this.alive) return;
    this.alive = false;
    this.selected = false;
    if (this.inBld) this.leaveBuilding();
    if (this.post) this.leavePost();
    if (this.inVeh) this.inVeh.dropOut(this, true);
    if (this.squad) this.squad.remove(this);
    G.corpses.push({ x: this.x, y: this.y, a: this.face + rand(-0.5, 0.5), fac: this.fac, type: this.type, stance: this.stance, side: this.side, t: G.time, flip: Math.random() < 0.5 });
    if (G.corpses.length > 900) G.corpses.shift();
    G.map.addDecal({ t: 'blood', x: this.x + rand(-2, 2), y: this.y + rand(-2, 2), r: 4 });
    G.unitLost(this, src);
  }

  /* -------------------------------------------------------------- tick */
  update(dt) {
    if (!this.alive) return;
    const supDecay = this.sup > 60 ? 10 : 15;
    if (G.time - this.lastSup > 1.2) this.sup = Math.max(0, this.sup - dt * supDecay * (G.officerNear(this) ? 1.6 : 1));
    if (this.inVeh) { this.x = this.inVeh.x; this.y = this.inVeh.y; return; }
    this.nadeCD -= dt; this.coverCD -= dt; this.healT -= dt;
    if (this.post) {
      const p = this.post.v.seatPos(this.post.seat);
      this.x = p.x; this.y = p.y;
      if (!this.post.v.alive) this.leavePost();
    }
    this.thinkT -= dt;
    if (this.thinkT <= 0) { this.thinkT = (0.3 + Math.random() * 0.25) * (this.ctrl === 'ai' ? G.diff.aiThink : 1); this.think(); }
    if (this.dc) G.directSoldier(this, dt);
    else this.updateMove(dt);
    this.updateStance(dt);
    this.updateCombat(dt);
    this.updateSupport(dt);
  }

  speed() {
    const m = G.map;
    const i = m.nIdx(this.x, this.y);
    const c = i >= 0 ? m.inf[i] : 10;
    const terrain = U.clamp(10 / Math.min(c, 60), 0.2, 1.15);
    return 44 * (this.def.speed || 1) * [1, 0.55, 0.22][this.stance] * terrain * (this.wounded ? 0.65 : 1) * (this.sup > 85 ? 0.8 : 1);
  }

  updateMove(dt) {
    let moving = false;
    const o = this.order;
    if (this.path && this.path.length && !this.inBld && !this.post) {
      const pause = o && o.fight && this.target && this.tgtLOS && this.target.alive;
      if (!pause) {
        const wp = this.path[0];
        const dx = wp.x - this.x, dy = wp.y - this.y, d = Math.hypot(dx, dy);
        if (d < 5) { this.path.shift(); if (!this.path.length) this.arrived(); }
        else {
          const step = Math.min(d, this.speed() * dt);
          this.stepTo(this.x + dx / d * step, this.y + dy / d * step);
          const ma = Math.atan2(dy, dx);
          this.face = U.turn(this.face, ma, 8 * dt);
          if (!this.target) this.aim = U.turn(this.aim, ma, 8 * dt);
          this.walk += step * 0.35;
          moving = true;
        }
      }
    }
    if (o && o.t === 'enter' && o.v && !this.pathPending && (!this.path || !this.path.length) && !moving) this.tryBoard(o.v);
    if (o && o.t === 'enter' && o.v && moving && Math.hypot(o.v.x - this.x, o.v.y - this.y) < o.v.def.L / 2 + 16) this.tryBoard(o.v);
    if (o && o.t === 'attack' && o.target && o.target.alive) {
      const w = this.weapon();
      const d = Math.hypot(o.target.x - this.x, o.target.y - this.y);
      if ((d > w.d.range * 0.9 || !this.tgtLOS) && (!this.path || !this.path.length) && !this.inBld && !this.post && this.thinkT < 0.05) {
        const a = Math.atan2(this.y - o.target.y, this.x - o.target.x);
        this.goTo(o.target.x + Math.cos(a) * w.d.range * 0.6, o.target.y + Math.sin(a) * w.d.range * 0.6);
      } else if (d <= w.d.range * 0.85 && this.tgtLOS && this.path) this.path = null;
    }
    if (o && o.t === 'attack' && (!o.target || !o.target.alive || (o.target.kind === 'veh' && o.target.abandoned))) { this.order = null; this.target = null; if (this.queue.length) this.exec(this.queue.shift()); }
    // Keep a little personal space.
    if (!this.inBld && !this.post) {
      let px = 0, py = 0;
      G.hash.query(this.x, this.y, 9, (u) => {
        if (u === this || u.kind !== 'inf' || !u.alive || u.inBld || u.inVeh || u.post) return;
        const dx = this.x - u.x, dy = this.y - u.y, d = Math.hypot(dx, dy);
        if (d < 8 && d > 0.01) { px += dx / d * (8 - d); py += dy / d * (8 - d); }
        else if (d <= 0.01) { px += rand(-1, 1); py += rand(-1, 1); }
      });
      if (px || py) this.stepTo(this.x + px * dt * 5, this.y + py * dt * 5);
    }
    this.moving = moving;
  }

  stepTo(nx, ny) {
    const m = G.map;
    if (m.passInf(nx, ny) && !m.buildingAt(nx, ny)) { this.x = nx; this.y = ny; this.stuckT = 0; return true; }
    if (m.passInf(nx, this.y) && !m.buildingAt(nx, this.y)) { this.x = nx; return true; }
    if (m.passInf(this.x, ny) && !m.buildingAt(this.x, ny)) { this.y = ny; return true; }
    this.stuckT += 1 / 60;
    if (this.stuckT > 1 && this.dest) { this.stuckT = 0; this.goTo(this.dest.x, this.dest.y); }
    return false;
  }

  updateStance(dt) {
    let want;
    if (this.inBld) want = 1;
    else if (this.post) want = 1;
    else if (this.stanceLock !== null) want = this.stanceLock;
    else if (this.moving) want = this.sup > 88 ? 2 : this.sup > 45 ? 1 : 0;
    else {
      const w = this.cur ? this.cur.d : this.primary.d;
      if (this.sup > 35) want = 2;
      else if (w.deploy && this.target) want = 2;
      else if (this.type === 'sniper') want = 2;
      else if (this.target || this.sup > 10) want = 1;
      else if (G.time - this.lastFired < 6) want = 1;
      else want = this.stance === 2 ? 1 : this.stance;
      if (w.cls === 'mortar') want = 1;
    }
    if (want !== this.stance) {
      this.stanceT += dt;
      if (this.stanceT > (want === 2 || this.stance === 2 ? 0.55 : 0.3)) { this.stance = want; this.stanceT = 0; }
    } else this.stanceT = 0;
  }

  /* ------------------------------------------------------------ weapons */
  weapon() {
    const t = this.target;
    const p = this.primary, d = p.d;
    if (this.extra && this.extra.mag > 0 && t && t.kind === 'veh' && !t.abandoned && t.def.arm[1] > 10 && Math.hypot(t.x - this.x, t.y - this.y) < this.extra.d.range) return this.extra;
    if (d.cls === 'at') {
      if (t && t.kind === 'veh' && (p.mag > 0 || p.reserve > 0)) return p;
      if (t && t.kind === 'inf' && this.sidearm) return this.sidearm;
      return p.mag > 0 || p.reserve > 0 ? p : this.sidearm || p;
    }
    if (d.cls === 'mortar') {
      if (t && Math.hypot(t.x - this.x, t.y - this.y) < d.min && this.sidearm) return this.sidearm;
      if (p.mag + p.reserve <= 0 && this.sidearm) return this.sidearm;
      return p;
    }
    if (p.mag + p.reserve <= 0 && this.sidearm) return this.sidearm;
    return p;
  }

  canHurt(u) {
    if (u.kind === 'inf') return true;
    if (u.abandoned) return false;
    const armored = u.def.arm[1] > 4;
    const hasAT = this.primary.d.cls === 'at' || (this.extra && this.extra.mag > 0);
    if (hasAT) return true;
    if (this.primary.d.cls === 'mortar') return !armored || u.def.open;
    if (!armored) return true;
    if (u.def.open) return true;
    return false;
  }

  think() {
    const m = G.map;
    const o = this.order;
    // Target selection.
    if (o && o.t === 'attack' && o.target && o.target.alive) this.target = o.target;
    else {
      const t = this.target;
      const w = this.weapon();
      const rng = Math.max(w.d.range, this.primary.d.range) * 1.05;
      if (!t || !t.alive || t.inVeh || !t.vis[this.side] || (t.kind === 'veh' && t.abandoned) || Math.hypot(t.x - this.x, t.y - this.y) > rng || !this.tgtLOS || Math.random() < 0.15)
        this.target = this.findTarget();
    }
    const t = this.target;
    if (t) {
      const ign = t.inBld ? t.inBld.id : 0;
      this.tgtLOS = this.primary.d.cls === 'mortar' && this.weapon() === this.primary ? true : m.sight(this.x, this.y, t.x, t.y, this.inBld ? this.inBld.id : 0, ign) > 0.12;
    } else this.tgtLOS = false;
    // Reload during lulls.
    const w = this.weapon();
    if (!t && w.mag < w.d.mag * 0.5 && w.reserve > 0 && w.reload <= 0) this.startReload(w);
    // Grenades.
    if (this.nadeCD <= 0 && t && this.tgtLOS && !this.inVeh && !this.dc) {
      const d = Math.hypot(t.x - this.x, t.y - this.y);
      if (t.kind === 'veh' && this.atnades > 0 && d < 55 && !t.abandoned) { Combat.throwNade(this, t.x, t.y, 'atnade'); this.atnades--; this.nadeCD = 6; }
      else if (t.kind === 'inf' && this.nades > 0 && d > 40 && d < 150) {
        const juicy = t.inBld || m.coverAt(t.x, t.y) > 45 || m.gAt(t.x, t.y) === GT.TRENCH || this.sup > 50;
        const p = this.ctrl === 'player' ? 0.18 : 0.35;
        if (juicy && Math.random() < p) { Combat.throwNade(this, t.x, t.y, this.fac === 'axis' ? 'stick' : 'frag'); this.nades--; this.nadeCD = rand(8, 14); }
        else this.nadeCD = rand(2, 4);
      }
    }
    // Under heavy fire with no orders: find cover.
    const idle = !o && (!this.path || !this.path.length) && !this.inBld && !this.post && this.stanceLock === null;
    if (idle && this.sup > 45 && this.coverCD <= 0 && (this.ctrl !== 'player' || G.autoCover)) {
      this.coverCD = 6;
      this.seekCover();
    }
  }

  findTarget() {
    const w = this.weapon();
    const range = Math.max(w.d.range, this.primary.d.range);
    const cands = [];
    const atCapable = this.primary.d.cls === 'at' || (this.extra && this.extra.mag > 0);
    G.hash.query(this.x, this.y, range, (u) => {
      if (!u.alive || u.side === this.side || u.inVeh) return;
      if (!u.vis[this.side]) return;
      if (!this.canHurt(u)) return;
      const d = Math.hypot(u.x - this.x, u.y - this.y);
      if (d > range) return;
      let s = d;
      if (u.kind === 'veh') {
        s *= atCapable ? 0.35 : 1.4;
        if (u.def.kind === 'gun') s *= 0.8;
      } else {
        if (atCapable && this.primary.d.cls === 'at' && !this.sidearm) s *= 3;
        if (u.primary.d.cls === 'mg' || u.primary.d.cls === 'at') s *= 0.8;
        if (u.inBld) s *= 1.2;
        if (u.wounded) s *= 1.1;
      }
      if (u === this.threat) s *= 0.7;
      cands.push([s, u]);
    });
    cands.sort((a, b) => a[0] - b[0]);
    const m = G.map;
    for (let i = 0; i < Math.min(4, cands.length); i++) {
      const u = cands[i][1];
      if (this.primary.d.cls === 'mortar' && this.weapon() === this.primary) return u;
      if (m.sight(this.x, this.y, u.x, u.y, this.inBld ? this.inBld.id : 0, u.inBld ? u.inBld.id : 0) > 0.12) return u;
    }
    return null;
  }

  seekCover() {
    const m = G.map;
    const th = this.threat && this.threat.alive ? this.threat : this.target;
    const ta = th ? Math.atan2(th.y - this.y, th.x - this.x) : (this.side === 0 ? -Math.PI / 2 : Math.PI / 2);
    let best = null, bs = -1;
    for (let k = 0; k < 40; k++) {
      const a = Math.random() * TAU, d = 10 + Math.random() * 70;
      const x = this.x + Math.cos(a) * d, y = this.y + Math.sin(a) * d;
      if (!m.passInf(x, y) || m.buildingAt(x, y)) continue;
      let c = m.coverAt(x + Math.cos(ta) * 8, y + Math.sin(ta) * 8);
      if (m.gAt(x, y) === GT.TRENCH) c = Math.max(c, 80);
      const f = m.forest[m.nIdx(x, y)] * 6;
      const s = c + f - d * 0.3;
      if (s > bs) { bs = s; best = { x, y }; }
    }
    if (best && bs > 30) { this.goTo(best.x, best.y); this.order = { t: 'move', x: best.x, y: best.y, auto: true }; }
    else if (this.ctrl !== 'player') this.stanceLockT = 0;
  }

  startReload(w) {
    if (w.reload > 0 || w.mag >= w.d.mag) return;
    if (w.reserve <= 0) {
      if (w.d.cls === 'at' && this.rocketsFromMate()) { /* loader passed rockets */ } else return;
    }
    w.reload = w.d.reload * (this.wounded ? 1.3 : 1) * (this.sup > 60 ? 1.25 : 1);
    if (G.onScreen(this.x, this.y)) Sfx.play('click', this.x, this.y, 0.5);
  }

  rocketsFromMate() {
    if (!this.squad) return false;
    for (const s of this.squad.units) if (s !== this && s.alive && s.rockets > 0 && Math.hypot(s.x - this.x, s.y - this.y) < 60) { s.rockets--; this.primary.reserve++; return true; }
    return false;
  }

  updateCombat(dt) {
    const w = this.weapon();
    this.cur = w;
    for (const ww of [this.primary, this.sidearm, this.extra]) if (ww) {
      ww.cool -= dt;
      if (ww.reload > 0) {
        ww.reload -= dt;
        if (ww.reload <= 0) { const n = Math.min(ww.d.mag - ww.mag, ww.reserve); ww.mag += n; ww.reserve -= n; ww.reload = 0; }
      }
    }
    if (this.dc) return;
    let tx, ty, tgt = this.target;
    if (this.forced) { tx = this.forced.x; ty = this.forced.y; tgt = null; }
    else if (tgt && tgt.alive) { tx = tgt.x; ty = tgt.y; }
    else { this.aimT = 0; if (!this.moving) this.aim = U.turn(this.aim, this.face, 2 * dt); return; }
    const d = Math.hypot(tx - this.x, ty - this.y);
    // Lead slow rockets on moving vehicles.
    if (tgt && w.d.rocket && tgt.kind === 'veh') { const tt = d / w.d.speed; tx += Math.cos(tgt.ang) * tgt.spd * tt; ty += Math.sin(tgt.ang) * tgt.spd * tt; }
    const want = Math.atan2(ty - this.y, tx - this.x);
    const turnRate = w.d.cls === 'mg' ? 3 : w.d.cls === 'mortar' ? 2 : 6;
    this.aim = U.turn(this.aim, want, turnRate * dt);
    if (!this.moving) this.face = U.turn(this.face, want, 3 * dt);
    if (this.holdFire && !this.forced && !(this.order && this.order.t === 'attack')) return;
    if (!this.forced && !this.tgtLOS) return;
    if (Math.abs(U.angDiff(this.aim, want)) > 0.1) { this.aimT = 0; return; }
    this.aimT += dt;
    if (d > w.d.range) return;
    if (w.d.cls === 'mortar' && d < w.d.min) return;
    if (w.reload > 0 || w.cool > 0) return;
    if (w.mag <= 0) { this.startReload(w); return; }
    if (this.moving && (w.d.cls === 'at' || w.d.cls === 'mortar' || w.d.cls === 'sniper')) return;
    if (this.moving && w.d.cls === 'mg' && Math.random() < 0.7) return;
    if (this.stanceT > 0) return;
    if (this.sup > 92 && Math.random() < 0.85) return;
    if (w.d.cls === 'sniper' && this.aimT < 1.4) return;
    if (w.d.cls === 'at' && this.aimT < 0.6) return;
    this.fire(w, tx, ty, d);
  }

  spread(w) {
    const c = w.d.cls;
    let s = w.d.spread;
    s *= [1.25, 1, 0.8][this.stance];
    if (this.moving) s *= c === 'smg' || c === 'pistol' ? 1.5 : 2.6;
    if (c === 'mg' && this.stance === 0) s *= 2.4;
    if (this.inBld) s *= 0.9;
    s *= 1 + this.sup / 70;
    s *= 1.6 - 0.6 * Math.min(1, this.aimT / 1.2);
    s *= 1 - this.rankI * 0.05;
    if (this.wounded) s *= 1.25;
    if (G.officerNear(this)) s *= 0.88;
    if (this.ctrl === 'ai') s /= G.diff.aiAcc;
    return s;
  }

  fire(w, tx, ty, d) {
    const D = w.d;
    if (w.burst <= 0) w.burst = D.burst ? randi(D.burst[0], D.burst[1]) : 1;
    w.burst--;
    w.mag--;
    w.cool = w.burst > 0 ? D.rof : (D.burst ? D.rof * randi(5, 12) : D.rof * (1 + Math.random() * 0.6));
    const a = this.aim + gauss() * this.spread(w);
    const mx = this.x + Math.cos(this.aim) * 8, my = this.y + Math.sin(this.aim) * 8;
    const vis = G.onScreen(this.x, this.y, 60);
    if (D.rocket) {
      Combat.shell(this, mx, my, a, { kind: 'rocket', speed: D.speed, pen: D.pen, dmg: D.dmg, heDmg: D.he * 4, heR: D.he, range: D.range * 1.15, cal: 88, ammo: 'HE' });
      FX.puff(this.x - Math.cos(this.aim) * 10, this.y - Math.sin(this.aim) * 10, 'grey', 4, 16, 1.6, { vx: -Math.cos(this.aim) * 70, vy: -Math.sin(this.aim) * 70, drag: 2.5, alpha: 0.6 });
      if (D.single) { w.reserve = 0; }
    } else if (D.cls === 'mortar') {
      const err = d * 0.06 * (1 + this.sup / 80) / (this.ctrl === 'ai' ? G.diff.aiAcc : 1);
      const ex = tx + gauss() * err, ey = ty + gauss() * err;
      Combat.lob(this, this.side, this.x, this.y, ex, ey, 1.6 + d / 420, { apex: 140 + d * 0.25, dmg: D.dmg, r: D.radius, whistle: 0.9, loud: 0.8 });
      FX.puff(this.x, this.y, 'smoke', 3, 12, 1.5, { alpha: 0.5, layer: 1, vy: -20 });
      Sfx.play('mortar', this.x, this.y, 0.4);
    } else {
      Combat.bullet(this, mx, my, a, D, D.range * 1.15);
      if (vis && D.cls !== 'pistol') FX.casing(this.x, this.y, this.aim);
    }
    if (vis) FX.muzzle(mx, my, this.aim, D.cls === 'mg' || D.cls === 'sniper' ? 1 : 0.75);
    if (D.cls !== 'mortar') Sfx.play(D.snd, this.x, this.y);
    this.lastFired = G.time;
    if (w.mag <= 0) this.startReload(w);
  }

  /* --------------------------------------------- medics and engineers */
  updateSupport(dt) {
    if (this.inBld || this.post || this.dc) return;
    const busy = this.order && !this.order.auto && this.order.t !== 'help';
    if (this.def.medic && !busy) {
      if (!this.patient || !this.patient.alive || this.patient.hp >= this.patient.maxHp || this.patient.inVeh || this.patient.inBld) {
        this.patient = null;
        if (this.healT <= 0) {
          this.healT = 1.5;
          let best = null, bd = 260;
          G.hash.query(this.x, this.y, 260, (u) => {
            if (u.kind === 'inf' && u.alive && u.side === this.side && u !== this && u.hp < u.maxHp * 0.8 && !u.inVeh && !u.inBld) {
              const d = Math.hypot(u.x - this.x, u.y - this.y); if (d < bd) { bd = d; best = u; }
            }
          });
          this.patient = best;
        }
      }
      const p = this.patient;
      if (p) {
        const d = Math.hypot(p.x - this.x, p.y - this.y);
        if (d > 12) { if ((!this.path || !this.path.length) && this.healT <= 0.2) { this.goTo(p.x, p.y); this.order = { t: 'help', auto: true }; this.healT = 1; } }
        else {
          this.path = null; if (this.order && this.order.t === 'help') this.order = null;
          p.hp = Math.min(p.maxHp, p.hp + 14 * dt);
          if (p.hp > p.maxHp * 0.5) p.wounded = false;
          this.face = Math.atan2(p.y - this.y, p.x - this.x);
          this.healing = G.time;
        }
      }
    }
    if (this.def.repair === true && !busy) {
      if (!this.job || !this.job.alive || !this.job.needsRepair() || this.job.side !== this.side) {
        this.job = null;
        if (this.healT <= 0) {
          this.healT = 2;
          let best = null, bd = 280;
          G.hash.query(this.x, this.y, 280, (u) => {
            if (u.kind === 'veh' && u.alive && u.side === this.side && !u.abandoned && u.needsRepair()) {
              const d = Math.hypot(u.x - this.x, u.y - this.y); if (d < bd) { bd = d; best = u; }
            }
          });
          this.job = best;
        }
      }
      const v = this.job;
      if (v) {
        const d = Math.hypot(v.x - this.x, v.y - this.y);
        if (d > v.def.L / 2 + 10) { if ((!this.path || !this.path.length) && this.healT <= 0.2) { const a = Math.atan2(this.y - v.y, this.x - v.x); this.goTo(v.x + Math.cos(a) * (v.def.L / 2 + 6), v.y + Math.sin(a) * (v.def.L / 2 + 6)); this.order = { t: 'help', auto: true }; this.healT = 1; } }
        else {
          this.path = null; if (this.order && this.order.t === 'help') this.order = null;
          v.repair(dt, 1);
          this.face = Math.atan2(v.y - this.y, v.x - this.x);
          this.healing = G.time;
          if (Math.random() < dt * 4 && G.onScreen(v.x, v.y)) FX.sparks(this.x + Math.cos(this.face) * 6, this.y + Math.sin(this.face) * 6, 2);
        }
      }
    }
  }
}

/* ================================================================ VEHICLE */
const SEAT_POS = { gunner: [-5, -8], loader: [-5, 8], commander: [-13, 1] };

class Vehicle {
  constructor(key, side, x, y, ang, ctrl) {
    this.id = UID++;
    this.kind = 'veh';
    this.key = key;
    this.def = VEH[key];
    this.side = side; this.ctrl = ctrl;
    this.x = x; this.y = y; this.ang = ang; this.tur = 0; this.spd = 0;
    this.alive = true; this.wreck = false; this.abandoned = false;
    this.vis = [side === 0, side === 1]; this.seen = [0, 0];
    this.hp = this.maxHp = this.def.hp;
    this.mods = { engine: 100, trackL: 100, trackR: 100, turret: 100, gun: 100, ammo: 100 };
    this.crew = this.def.seats.map((r) => ({ role: r, s: null }));
    this.pass = [];
    this.cap = this.def.cap || 0;
    this.ammo = this.def.ammo ? Object.assign({}, this.def.ammo) : null;
    this.ammoSel = 'auto';
    this.reload = 0; this.burst = 0; this.burstCool = 0;
    this.mgs = (this.def.mgs || []).map((m) => ({ w: mkWeapon(m.w), mount: m.mount, at: m.at || [0, 0], ang: 0, target: null }));
    this.path = null; this.order = null; this.queue = [];
    this.target = null; this.forced = null; this.tgtLOS = false;
    this.burning = 0; this.recoil = 0; this.shaken = 0; this.rock = 0;
    this.thinkT = Math.random() * 0.4;
    this.trackAcc = 0; this.stuckT = 0; this.backT = 0;
    this.kills = 0;
    this.art = Art.vehicle(key, this.def.faction);
    this.selected = false;
    this.lastHit = -10; this.lastFired = -10;
    this.shuffleT = 0; this.supplyT = 0;
    this.smolder = 0;
    this.holdFire = false;
    this.exhaustT = 0;
    this.faceTarget = null;
  }

  get label() { return this.def.name; }
  get name() { return this.def.name; }
  isHidden() { return false; }

  /* ---------------------------------------------------------- crew */
  seat(role) { const c = this.crew.find((c) => c.role === role); return c && c.s && c.s.alive ? c.s : null; }
  crewCount() { return this.crew.filter((c) => c.s && c.s.alive).length; }
  canDrive() { return this.def.kind === 'gun' ? this.crewCount() > 0 : !!this.seat('driver'); }
  canShoot() { return !!this.seat('gunner'); }

  seatPos(seat) {
    const o = SEAT_POS[seat.role] || [-10, 0];
    const c = Math.cos(this.ang), s = Math.sin(this.ang);
    return { x: this.x + c * o[0] - s * o[1], y: this.y + s * o[0] + c * o[1] };
  }

  board(s) {
    if (!this.alive) return false;
    const free = this.crew.find((c) => !c.s || !c.s.alive);
    if (free) { this.addCrew(s, free); return true; }
    if (this.pass.length < this.cap) {
      this.pass.push(s); s.inVeh = this; s.selected = false; s.path = null; s.order = null;
      G.deselect(s);
      return true;
    }
    return false;
  }

  addCrew(s, seat) {
    seat.s = s;
    s.path = null; s.order = null; s.target = null;
    if (this.def.exposed) s.post = { v: this, seat };
    else { s.inVeh = this; G.deselect(s); }
    if (this.abandoned || this.side !== s.side) {
      const captured = this.side !== s.side;
      this.side = s.side; this.ctrl = s.ctrl; this.abandoned = false;
      if (captured && s.side === G.player) G.msg(`Captured an enemy ${this.def.name}!`, 'good', this);
      else if (s.side === G.player && s.ctrl === 'player') G.msg(`${this.def.name} crewed.`, 'good', this);
      this.vis[s.side] = true;
    }
    if (s.squad && !this.squad && s.ctrl !== 'player') { this.squad = s.squad; s.squad.add(this); }
  }

  dropOut(s, died) {
    for (const c of this.crew) if (c.s === s) c.s = null;
    const i = this.pass.indexOf(s); if (i >= 0) this.pass.splice(i, 1);
    if (s.inVeh === this) {
      s.inVeh = null;
      if (!died) {
        const a = this.ang + Math.PI + rand(-0.6, 0.6);
        let px = this.x + Math.cos(a) * (this.def.L / 2 + 8), py = this.y + Math.sin(a) * (this.def.L / 2 + 8);
        if (!G.map.passInf(px, py)) { px = this.x + Math.cos(a + Math.PI / 2) * (this.def.Wd / 2 + 8); py = this.y + Math.sin(a + Math.PI / 2) * (this.def.Wd / 2 + 8); }
        s.x = px; s.y = py; s.face = s.aim = a;
      }
    }
    if (!this.crew.some((c) => c.s && c.s.alive) && this.alive && !died) this.abandon();
  }

  unload() {
    for (const s of this.pass.slice()) this.dropOut(s);
  }

  bail(reason) {
    const all = [...this.crew.map((c) => c.s).filter((s) => s && s.alive), ...this.pass];
    for (const s of all) {
      if (s.post) s.leavePost();
      else this.dropOut(s);
      s.sup = 80;
      if (s.ctrl === 'ai' || s.ctrl === 'ally') {
        // Crews run back towards friendly lines.
        const hq = G.map.hq[s.side];
        s.command({ t: 'move', x: s.x + (hq.x - s.x) * 0.3 + rand(-40, 40), y: s.y + (hq.y - s.y) * 0.3 + rand(-40, 40) });
      }
    }
    this.abandon();
    if (this.side === G.player && reason) G.msg(`${this.def.name} crew bailed out (${reason})!`, 'bad', this);
  }

  abandon() {
    if (this.abandoned) return;
    this.abandoned = true;
    this.path = null; this.order = null; this.target = null;
    this.selected = false; G.deselect(this);
    if (this.squad) this.squad.remove(this);
  }

  needsRepair() {
    const m = this.mods;
    return this.hp < this.maxHp * 0.85 || m.engine < 100 || m.trackL < 100 || m.trackR < 100 || m.turret < 100 || m.gun < 100;
  }

  repair(dt, rate) {
    const m = this.mods;
    const order = ['trackL', 'trackR', 'engine', 'gun', 'turret', 'ammo'];
    for (const k of order) if (m[k] < 100) { m[k] = Math.min(100, m[k] + 16 * rate * dt); return; }
    if (this.hp < this.maxHp * 0.85) this.hp = Math.min(this.maxHp * 0.85, this.hp + this.maxHp * 0.02 * rate * dt);
    if (this.burning > 0 && Math.random() < dt * 0.3) this.burning = 0;
  }

  /* ---------------------------------------------------------- orders */
  command(o, queue) {
    if (queue && (this.order || (this.path && this.path.length))) { this.queue.push(o); return; }
    this.queue = [];
    this.exec(o);
  }

  exec(o) {
    this.order = o; this.forced = null;
    if (!o) { this.path = null; return; }
    switch (o.t) {
      case 'move': this.goTo(o.x, o.y); break;
      case 'attack': this.target = o.target; this.path = null; break;
      case 'fireAt': this.forced = { x: o.x, y: o.y }; this.path = null; break;
    }
  }

  goTo(x, y) {
    this.dest = { x, y };
    const layer = this.def.wheeled ? 'whl' : 'trk';
    Path.request(this, x, y, layer, (p) => { this.path = p; this.stuckT = 0; });
  }

  arrived() {
    this.path = null;
    if (this.order && this.order.t === 'move') this.order = null;
    if (!this.order && this.queue.length) this.exec(this.queue.shift());
  }

  /* ---------------------------------------------------------- damage */
  damage(dmg, src, minor) {
    if (!this.alive) return;
    this.hp -= dmg;
    this.lastHit = G.time;
    if (src && src.alive && src.side !== this.side) this.threat = src;
    if (this.hp <= 0) { this.destroy(src); return; }
    if (!minor && this.hp < this.maxHp * 0.3 && !this.burning && Math.random() < 0.18) {
      this.burning = 14 + Math.random() * 14;
      if (this.side === G.player) G.msg(`${this.def.name} is on fire!`, 'bad', this);
    }
  }

  moduleHit(k, amt, src) {
    if (!this.alive) return;
    const before = this.mods[k];
    this.mods[k] = Math.max(0, this.mods[k] - amt);
    if (k === 'ammo' && this.mods.ammo <= 0 && this.ammo && (this.ammo.AP + this.ammo.HE) > 4) { this.destroy(src, true); return; }
    if (k === 'engine' && this.mods.engine <= 0 && before > 0 && Math.random() < 0.45) this.burning = 16 + Math.random() * 12;
  }

  destroy(src, cookoff) {
    if (!this.alive) return;
    this.alive = false; this.wreck = true; this.hp = 0;
    this.selected = false; G.deselect(this);
    const all = [...this.crew.map((c) => c.s).filter((s) => s && s.alive), ...this.pass];
    for (const s of all) {
      if (s.post) { s.leavePost(); s.hurt(rand(20, 90), src, Math.random() * TAU, true); continue; }
      const survive = !cookoff && Math.random() < (this.def.open ? 0.5 : 0.28);
      this.dropOut(s, !survive);
      if (survive) { s.hurt(rand(20, 60), src, Math.random() * TAU, true); s.sup = 100; }
      else { s.alive = true; s.die(src); }
    }
    for (const c of this.crew) c.s = null;
    this.pass = [];
    this.burning = cookoff ? 60 + Math.random() * 40 : 25 + Math.random() * 30;
    this.smolder = 240;
    const big = this.def.hp > 300;
    Combat.explode(this.x, this.y, { dmg: big ? 220 : 120, r: big ? 60 : 40, owner: src, side: -1, big: cookoff, noVeh: this });
    FX.puff(this.x, this.y, 'black', 20, 60, 6, { alpha: 0.8, fadeIn: 0.05, layer: 1, windy: 2 });
    if (cookoff || (this.def.turret && Math.random() < 0.15)) {
      this.turretGone = true;
      const a = Math.random() * TAU;
      const tsp = this.art.turret;
      if (tsp) FX.add({ type: 'sprite', img: this.art.turretWreck, cx: tsp.cx * SPR, cy: tsp.cy * SPR, x: this.x, y: this.y, z: 0, vx: Math.cos(a) * rand(20, 60), vy: Math.sin(a) * rand(20, 60), vz: rand(150, 260), grav: 260, vr: rand(-6, 6), life: 120, drag: 0.3, pri: 1, layer: 1,
        land: (p) => { G.map.addDecal({ t: 'crater', x: p.x, y: p.y, r: 5 }); Sfx.play('thud', p.x, p.y, 2); FX.puff(p.x, p.y, 'dust', 8, 24, 2, { alpha: 0.6 }); } });
      for (let i = 0; i < 12; i++) FX.add({ type: 'spark', x: this.x, y: this.y, vx: rand(-200, 200), vy: rand(-200, 200), life: 1, drag: 0.8, add: true, layer: 1, col: '#ffb040', w: 1.6 });
    }
    G.map.addDecal({ t: 'bigscorch', x: this.x, y: this.y, r: this.def.L * 1.1 });
    G.map.addDecal({ t: 'oil', x: this.x + rand(-6, 6), y: this.y + rand(-6, 6), r: this.def.L * 0.4, a: this.ang });
    // Wrecks block other vehicles and give infantry hard cover.
    G.map.addCover(this.x, this.y, this.def.L * 0.55, 72);
    for (let y = -this.def.Wd / 2; y <= this.def.Wd / 2; y += 8) for (let x = -this.def.L / 2; x <= this.def.L / 2; x += 8) {
      const wx = this.x + Math.cos(this.ang) * x - Math.sin(this.ang) * y, wy = this.y + Math.sin(this.ang) * x + Math.cos(this.ang) * y;
      const i = G.map.nIdx(wx, wy); if (i >= 0) G.map.blockVeh[i] = 1;
    }
    G.map.navDirty = true;
    G.unitLost(this, src);
  }

  /* ---------------------------------------------------------- tick */
  update(dt) {
    if (!this.alive) {
      if (this.burning > 0) { this.burning -= dt; if (G.onScreen(this.x, this.y, 200)) FX.burn(this.x + rand(-6, 6), this.y + rand(-4, 4), this.def.hp > 300 ? 1.3 : 0.9, dt); }
      else if (this.smolder > 0) { this.smolder -= dt; if (Math.random() < dt * 0.8 && G.onScreen(this.x, this.y, 200)) FX.puff(this.x, this.y, 'grey', 4, 16, 5, { alpha: 0.35, windy: 2, layer: 1, fadeIn: 0.1 }); }
      return;
    }
    if (this.burning > 0) {
      this.burning -= dt;
      this.hp -= 6 * dt;
      if (G.onScreen(this.x, this.y, 200)) FX.burn(this.x - Math.cos(this.ang) * this.def.L * 0.3, this.y - Math.sin(this.ang) * this.def.L * 0.3, 1, dt);
      if (this.crewCount() && Math.random() < dt * 0.8) this.bail('fire');
      if (this.hp <= 0) { this.destroy(this.threat, Math.random() < 0.5); return; }
    }
    if (this.mods.engine < 45 && Math.random() < dt * 3 && G.onScreen(this.x, this.y, 200)) FX.puff(this.x - Math.cos(this.ang) * this.def.L * 0.35, this.y - Math.sin(this.ang) * this.def.L * 0.35, this.mods.engine < 15 ? 'black' : 'grey', 3, 12, 3, { alpha: 0.5, windy: 2, layer: 1 });
    this.shaken -= dt; this.recoil = Math.max(0, this.recoil - dt * 3); this.rock = Math.max(0, this.rock - dt * 4);
    if (this.abandoned) { this.spd *= 0.9; return; }
    this.shuffleT -= dt;
    if (this.shuffleT <= 0) { this.shuffleT = 2.5; this.shuffleCrew(); }
    this.thinkT -= dt;
    if (this.thinkT <= 0) { this.thinkT = (0.3 + Math.random() * 0.2) * (this.ctrl === 'ai' ? G.diff.aiThink : 1); this.think(); }
    this.updateMove(dt);
    this.updateTurret(dt);
    this.updateGuns(dt);
    // Crew patch up their own tracks when nobody is shooting at them.
    if ((this.mods.trackL < 40 || this.mods.trackR < 40) && G.time - this.lastHit > 5 && this.crewCount()) {
      this.mods.trackL = Math.min(60, this.mods.trackL + 3.5 * dt); this.mods.trackR = Math.min(60, this.mods.trackR + 3.5 * dt);
    }
    if (this.def.supply) {
      this.supplyT -= dt;
      if (this.supplyT <= 0) { this.supplyT = 2; G.resupply(this.x, this.y, 150, this.side, 0.12); }
    }
  }

  shuffleCrew() {
    // Move surviving crew into the most important empty seats.
    const prio = ['gunner', 'driver', 'commander', 'loader', 'radio'];
    for (const role of prio) {
      const seat = this.crew.find((c) => c.role === role);
      if (!seat || (seat.s && seat.s.alive)) continue;
      for (let i = prio.length - 1; i > prio.indexOf(role); i--) {
        const from = this.crew.find((c) => c.role === prio[i] && c.s && c.s.alive);
        if (from) { seat.s = from.s; from.s = null; if (seat.s.post) seat.s.post.seat = seat; break; }
      }
    }
    if (!this.crewCount() && !this.def.exposed) this.abandon();
    if (this.def.exposed && !this.crewCount()) this.abandon();
  }

  maxSpeed() {
    const m = G.map;
    const i = m.nIdx(this.x, this.y);
    const cost = i >= 0 ? (this.def.wheeled ? m.whl[i] : m.trk[i]) : 10;
    const terr = U.clamp(9 / Math.min(cost === 255 ? 40 : cost, 60), 0.25, 1.15);
    return this.def.speed * terr * (this.mods.engine < 50 ? 0.55 : 1) * (this.mods.engine <= 0 ? 0 : 1);
  }

  mobile() {
    return this.canDrive() && this.mods.engine > 0 && this.mods.trackL > 0 && this.mods.trackR > 0;
  }

  think() {
    const m = G.map;
    const o = this.order;
    const g = this.def.gun;
    if (o && o.t === 'attack' && o.target && o.target.alive && !(o.target.kind === 'veh' && o.target.abandoned)) this.target = o.target;
    else {
      if (o && o.t === 'attack') { this.order = null; if (this.queue.length) this.exec(this.queue.shift()); }
      const t = this.target;
      if (!t || !t.alive || t.inVeh || !t.vis[this.side] || (t.kind === 'veh' && t.abandoned) || !this.tgtLOS || Math.random() < 0.2) this.target = g ? this.findTarget() : null;
    }
    const t = this.target;
    const sx = this.x + Math.cos(this.ang) * (this.def.turret ? this.def.turret.x : 0), sy = this.y + Math.sin(this.ang) * (this.def.turret ? this.def.turret.x : 0);
    this.tgtLOS = t ? m.sight(sx, sy, t.x, t.y, 0, t.inBld ? t.inBld.id : 0) > 0.15 : false;
    // Machine-gun targets.
    for (const mg of this.mgs) mg.target = this.findMgTarget(mg);
    // Turn the thick front plate towards enemy armour when stationary.
    this.faceTarget = null;
    if (t && t.kind === 'veh' && (!this.path || !this.path.length) && this.ctrl !== 'player' && this.def.kind !== 'gun') this.faceTarget = Math.atan2(t.y - this.y, t.x - this.x);
    if ((this.def.casemate || this.def.kind === 'gun') && t && (!this.path || !this.path.length) && !this.dc) {
      const want = Math.atan2(t.y - this.y, t.x - this.x);
      if (Math.abs(U.angDiff(this.ang, want)) > (this.def.arc || 0.2) * 0.9) this.faceTarget = want;
    }
    // AI crews give up on hopeless wrecks.
    if (this.ctrl !== 'player') {
      const m2 = this.mods;
      const dead = (m2.engine <= 0 || m2.trackL <= 0 || m2.trackR <= 0) && (m2.gun <= 0 || !this.canShoot());
      if (dead && Math.random() < 0.2) this.bail('knocked out');
      if (this.hp < this.maxHp * 0.15 && Math.random() < 0.08) this.bail('heavy damage');
    }
  }

  canPen(u) {
    const g = this.def.gun;
    if (!g || u.kind !== 'veh') return true;
    return g.pen > u.def.arm[1] * 1.05;
  }

  findTarget() {
    const g = this.def.gun;
    const range = 950;
    const cands = [];
    G.hash.query(this.x, this.y, range, (u) => {
      if (!u.alive || u.side === this.side || u.inVeh || !u.vis[this.side]) return;
      if (u.kind === 'veh' && u.abandoned) return;
      const d = Math.hypot(u.x - this.x, u.y - this.y);
      if (d > range) return;
      let s = d;
      if (u.kind === 'veh') {
        const threat = u.def.gun && u.def.gun.pen > this.def.arm[0] * 0.8 ? 0.45 : u.def.gun ? 0.7 : 1.1;
        s *= threat * (this.canPen(u) ? 1 : 3) * (g.pen < 60 && u.def.arm[1] > 30 ? 2 : 1);
      } else {
        if (d > 700) return;
        s *= u.primary.d.cls === 'at' ? 0.9 : u.inBld ? 1.3 : 1.6;
      }
      if (u === this.threat) s *= 0.6;
      cands.push([s, u]);
    });
    cands.sort((a, b) => a[0] - b[0]);
    const m = G.map;
    for (let i = 0; i < Math.min(4, cands.length); i++) {
      const u = cands[i][1];
      if (m.sight(this.x, this.y, u.x, u.y, 0, u.inBld ? u.inBld.id : 0) > 0.15) return u;
    }
    return null;
  }

  findMgTarget(mg) {
    const w = mg.w.d;
    if (mg.mount === 'coax') { const t = this.target; return t && t.kind === 'inf' ? t : null; }
    if (mg.mount === 'hull' && !this.seat('radio')) return null;
    if (mg.mount === 'pintle' && !(this.seat(this.def.kind === 'tank' || this.def.kind === 'td' ? 'commander' : 'gunner'))) return null;
    let best = null, bd = w.range;
    G.hash.query(this.x, this.y, w.range, (u) => {
      if (!u.alive || u.side === this.side || u.inVeh || !u.vis[this.side]) return;
      if (u.kind === 'veh' && (u.abandoned || u.def.arm[1] > 14)) return;
      const d = Math.hypot(u.x - this.x, u.y - this.y);
      if (d > bd) return;
      if (mg.mount === 'hull' && Math.abs(U.angDiff(this.ang, Math.atan2(u.y - this.y, u.x - this.x))) > 0.5) return;
      bd = d; best = u;
    });
    if (best && G.map.sight(this.x, this.y, best.x, best.y, 0, best.inBld ? best.inBld.id : 0) < 0.15) return null;
    return best;
  }

  /* ---------------------------------------------------------- moving */
  updateMove(dt) {
    const def = this.def;
    let tSpd = 0, turn = 0;
    const mobile = this.mobile();
    if (this.dc) {
      const inp = G.dcInput;
      if (mobile) {
        tSpd = inp.thr * this.maxSpeed() * (inp.thr < 0 ? 0.45 : 1);
        turn = inp.turn;
      }
    } else if (this.path && this.path.length && mobile) {
      const wp = this.path[0];
      const dx = wp.x - this.x, dy = wp.y - this.y, d = Math.hypot(dx, dy);
      const final = this.path.length === 1;
      if (d < (final ? 10 : 20)) { this.path.shift(); if (!this.path.length) this.arrived(); }
      else {
        const rev = this.order && this.order.rev;
        const desired = Math.atan2(dy, dx);
        const facing = rev ? this.ang + Math.PI : this.ang;
        const diff = U.angDiff(facing, desired);
        turn = U.clamp(diff * 3, -1, 1);
        const max = this.maxSpeed();
        if (Math.abs(diff) > 0.85 && !def.wheeled) tSpd = 0;
        else tSpd = max * U.clamp(1 - Math.abs(diff) / 1.3, def.wheeled ? 0.35 : 0.12, 1);
        if (final) tSpd = Math.min(tSpd, d * 1.4 + 8);
        if (rev) { tSpd = -Math.min(tSpd, max * 0.45); turn = U.clamp(diff * 3, -1, 1); }
      }
    } else if (this.faceTarget !== null && mobile) {
      const diff = U.angDiff(this.ang, this.faceTarget);
      if (Math.abs(diff) > 0.12) turn = U.clamp(diff * 3, -1, 1);
      if (def.wheeled) tSpd = 0;
    }
    if (this.backT > 0) { this.backT -= dt; tSpd = -this.maxSpeed() * 0.4; turn = this.backTurn; }
    const acc = def.accel * dt;
    const want = mobile ? tSpd : 0;
    this.spd += U.clamp(want - this.spd, -acc * 2, acc);
    if (!mobile) this.spd *= Math.max(0, 1 - dt * 3);
    let tr = def.turn * (this.mods.engine < 50 ? 0.6 : 1);
    if (def.wheeled) tr *= U.clamp(Math.abs(this.spd) / (def.speed * 0.25), 0, 1) * Math.sign(this.spd || 1);
    if (mobile) this.ang = U.norm(this.ang + turn * tr * dt);
    const nx = this.x + Math.cos(this.ang) * this.spd * dt, ny = this.y + Math.sin(this.ang) * this.spd * dt;
    const blocked = this.collides(nx, ny, this.ang);
    if (blocked) {
      this.spd *= -0.15;
      this.stuckT += dt;
    } else {
      const moved = Math.hypot(nx - this.x, ny - this.y);
      this.x = nx; this.y = ny;
      this.trackAcc += moved;
      if (this.path && this.path.length && Math.abs(this.spd) < 3 && Math.abs(turn) < 0.2) this.stuckT += dt; else this.stuckT = Math.max(0, this.stuckT - dt);
    }
    if (this.stuckT > 2.2 && !this.dc) {
      this.stuckT = 0;
      this.backT = 1.0; this.backTurn = Math.random() < 0.5 ? -1 : 1;
      if (this.dest) setTimeoutGame(() => this.alive && this.dest && this.order && this.goTo(this.dest.x, this.dest.y), 0.9);
    }
    // Track prints, dust and exhaust.
    if (this.trackAcc > 6 && def.kind !== 'gun') {
      this.trackAcc = 0;
      const g = G.map.gAt(this.x, this.y);
      if (g !== GT.WATER && g !== GT.BRIDGE) {
        const tw = def.wheeled ? 2 : def.Wd * 0.22;
        G.map.addDecal({ t: 'track', x: this.x - Math.cos(this.ang) * def.L * 0.4, y: this.y - Math.sin(this.ang) * def.L * 0.4, a: this.ang, w: def.Wd / 2 - tw / 2 - 0.5, tw, wheel: def.wheeled, r: def.Wd / 2 + 2 });
      }
      if (Math.abs(this.spd) > 25 && G.onScreen(this.x, this.y, 100) && g !== GT.WATER && g !== GT.SHALLOW) {
        const dusty = g === GT.ROAD || g === GT.TRACK || g === GT.DIRT || g === GT.PLOW || g === GT.WHEAT || g === GT.YARD;
        if (dusty || Math.random() < 0.3) FX.puff(this.x - Math.cos(this.ang) * def.L * 0.5 + rand(-6, 6), this.y - Math.sin(this.ang) * def.L * 0.5 + rand(-6, 6), 'dust', 4, 18, 2 + Math.random() * 1.5, { alpha: dusty ? 0.45 : 0.25, windy: 1.2 });
      }
      if (g === GT.SHALLOW && Math.abs(this.spd) > 5) FX.puff(this.x + Math.cos(this.ang) * def.L * 0.5, this.y + Math.sin(this.ang) * def.L * 0.5, 'water', 3, 12, 0.8, { alpha: 0.7 });
    }
    this.exhaustT -= dt;
    if (this.exhaustT <= 0 && def.kind !== 'gun' && this.crewCount() && G.onScreen(this.x, this.y, 100)) {
      this.exhaustT = Math.abs(this.spd) > 5 ? 0.12 : 0.4;
      const ex = this.x - Math.cos(this.ang) * def.L * 0.52, ey = this.y - Math.sin(this.ang) * def.L * 0.52;
      FX.puff(ex, ey, 'grey', 1.5, 6, 1.2, { alpha: Math.abs(this.spd) > 5 ? 0.35 : 0.2, windy: 1.5, vx: -Math.cos(this.ang) * 10, vy: -Math.sin(this.ang) * 10 });
    }
    if (Math.abs(this.spd) > 4) this.crush(dt);
  }

  corners(x, y, a, grow) {
    const c = Math.cos(a), s = Math.sin(a);
    const hl = this.def.L / 2 + grow, hw = this.def.Wd / 2 + grow;
    const pts = [];
    for (const [lx, ly] of [[hl, hw], [hl, -hw], [-hl, hw], [-hl, -hw], [hl, 0], [-hl, 0], [0, hw], [0, -hw]]) pts.push([x + c * lx - s * ly, y + s * lx + c * ly]);
    return pts;
  }

  collides(nx, ny, a) {
    const m = G.map;
    for (const [px, py] of this.corners(nx, ny, a, 0)) {
      if (!m.inBounds(px, py, 4)) return true;
      const b = m.buildingAt(px, py);
      if (b && !b.destroyed) return true;
      if (m.gAt(px, py) === GT.WATER) return true;
      const i = m.nIdx(px, py);
      if (i >= 0 && m.blockVeh[i] && !this.insideOwnWreckCell(px, py)) {
        // Only hard props and other wrecks.
        let hard = false;
        m.gridQuery(m.propGrid, px - 14, py - 14, px + 14, py + 14, (p) => { if (p.block && Math.hypot(p.x - px, p.y - py) < (p.type === 'wreck' ? 24 : 9)) hard = true; }, ++G.stamp);
        if (hard) return true;
      }
    }
    // Other vehicles (including wrecks), approximated by two circles each.
    let hit = false;
    const r1 = this.def.Wd / 2;
    G.hash.query(nx, ny, 70, (u) => {
      if (hit || u === this || u.kind !== 'veh') return;
      if (Math.hypot(u.x - nx, u.y - ny) > (this.def.L + u.def.L) / 2 + 4) return;
      const r2 = u.def.Wd / 2;
      for (const k of [-0.25, 0.25]) for (const j of [-0.25, 0.25]) {
        const ax = nx + Math.cos(a) * this.def.L * k, ay = ny + Math.sin(a) * this.def.L * k;
        const bx = u.x + Math.cos(u.ang) * u.def.L * j, by = u.y + Math.sin(u.ang) * u.def.L * j;
        if (Math.hypot(ax - bx, ay - by) < r1 + r2 - 1) {
          // Only block if we are moving closer.
          const now = Math.hypot(this.x + Math.cos(this.ang) * this.def.L * k - bx, this.y + Math.sin(this.ang) * this.def.L * k - by);
          if (Math.hypot(ax - bx, ay - by) < now) hit = true;
        }
      }
    });
    return hit;
  }

  insideOwnWreckCell() { return false; }

  crush(dt) {
    const m = G.map, def = this.def;
    const heavy = !def.wheeled && def.kind !== 'gun';
    const grow = 2;
    const x0 = this.x - def.L, y0 = this.y - def.L, x1 = this.x + def.L, y1 = this.y + def.L;
    const inside = (px, py, g) => { const [lx, ly] = U.toLocal(px, py, this.x, this.y, this.ang); return Math.abs(lx) < def.L / 2 + g && Math.abs(ly) < def.Wd / 2 + g; };
    m.gridQuery(m.treeGrid, x0, y0, x1, y1, (t) => {
      if (!t.alive || !inside(t.x, t.y, 3)) return;
      if (heavy) {
        m.knockTree(t, this.ang + rand(-0.6, 0.6));
        FX.leaves(t.x, t.y, 12);
        this.spd *= 0.55;
        Sfx.play('crush', t.x, t.y, 0.7);
      } else { this.spd *= 0.2; }
    }, ++G.stamp);
    m.gridQuery(m.segGrid, x0, y0, x1, y1, (s) => {
      if (!s.alive) return;
      const len = Math.hypot(s.x1 - s.x0, s.y1 - s.y0);
      let touch = false;
      for (let d = 0; d <= len; d += 4) { const t = d / len; if (inside(s.x0 + (s.x1 - s.x0) * t, s.y0 + (s.y1 - s.y0) * t, grow)) { touch = true; break; } }
      if (!touch) return;
      const canBreak = s.type === 'fence' || s.type === 'wire' || (heavy && (s.type !== 'wall' || def.hp >= 300));
      if (canBreak) {
        s.hp -= 400 * dt + (s.type === 'wall' ? 0 : 200);
        if (s.hp <= 0) { m.breakSeg(s); Sfx.play('crush', this.x, this.y, 0.8); }
        this.spd *= s.type === 'wall' ? 0.6 : 0.85;
      }
    }, ++G.stamp);
    m.gridQuery(m.propGrid, x0, y0, x1, y1, (p) => {
      if (p.alive === false || p.block) return;
      if (!inside(p.x, p.y, 3)) return;
      if (['pole', 'crate', 'barrel', 'cart', 'hay', 'woodpile', 'tent', 'ammo'].includes(p.type)) {
        p.alive = false;
        m.addDecal({ t: p.type === 'hay' ? 'brush' : 'planks', x: p.x, y: p.y, r: 8 });
        Sfx.play('crush', p.x, p.y, 0.5);
      }
    }, ++G.stamp);
    // Infantry: enemies get run down, friends step aside.
    G.hash.query(this.x, this.y, def.L, (u) => {
      if (u.kind !== 'inf' || !u.alive || u.inVeh || u.inBld || u.post) return;
      if (!inside(u.x, u.y, 3)) return;
      if (u.side !== this.side && Math.abs(this.spd) > 12) { u.hurt(500, this, this.ang); Sfx.play('crush', u.x, u.y, 0.6); return; }
      const [lx, ly] = U.toLocal(u.x, u.y, this.x, this.y, this.ang);
      const push = (ly >= 0 ? 1 : -1) * 60 * dt;
      u.stepTo(u.x - Math.sin(this.ang) * push, u.y + Math.cos(this.ang) * push);
    });
  }

  /* ---------------------------------------------------------- gunnery */
  turretPos() {
    const tx = this.def.turret ? this.def.turret.x : this.def.casemate ? this.def.L * 0.12 : 2;
    return { x: this.x + Math.cos(this.ang) * tx, y: this.y + Math.sin(this.ang) * tx };
  }

  updateTurret(dt) {
    const def = this.def;
    if (!def.gun) return;
    let want = null;
    const tp = this.turretPos();
    if (this.dc) want = Math.atan2(G.mouse.wy - tp.y, G.mouse.wx - tp.x);
    else if (this.forced) want = Math.atan2(this.forced.y - tp.y, this.forced.x - tp.x);
    else if (this.target && this.target.alive) {
      const t = this.target;
      const d = Math.hypot(t.x - tp.x, t.y - tp.y);
      const lead = t.kind === 'veh' ? d / def.gun.speed : 0;
      want = Math.atan2(t.y + Math.sin(t.ang || 0) * (t.spd || 0) * lead - tp.y, t.x + Math.cos(t.ang || 0) * (t.spd || 0) * lead - tp.x);
    }
    const trav = def.trav * (this.mods.turret <= 0 ? 0 : this.mods.turret < 50 ? 0.4 : 1) * (this.canShoot() ? 1 : 0.4);
    let rel = want === null ? 0 : U.angDiff(this.ang, want);
    if (def.casemate || def.kind === 'gun') rel = U.clamp(rel, -(def.arc || 0.2), def.arc || 0.2);
    this.tur = U.turn(this.tur, rel, trav * dt * (want === null ? 0.5 : 1));
    this.wantAng = want;
  }

  updateGuns(dt) {
    const def = this.def;
    const g = def.gun;
    this.reload -= dt; this.burstCool -= dt;
    if (g && !this.dc) {
      const t = this.target;
      let aimX, aimY;
      if (this.forced) { aimX = this.forced.x; aimY = this.forced.y; }
      else if (t && t.alive) { aimX = t.x; aimY = t.y; }
      if (aimX !== undefined && (this.forced || this.tgtLOS) && (!this.holdFire || this.forced || (this.order && this.order.t === 'attack'))) {
        const tp = this.turretPos();
        const d = Math.hypot(aimX - tp.x, aimY - tp.y);
        const err = Math.abs(U.angDiff(this.ang + this.tur, this.wantAng === null ? this.ang + this.tur : this.wantAng));
        const tol = 0.02 + (t && t.kind === 'veh' ? Math.atan2(t.def.Wd * 0.35, d) : 0.01);
        if (d < 1000 && err < tol) this.tryFireMain(t, d);
      }
    }
    // Burst guns keep firing their clip.
    if (this.burst > 0 && this.burstCool <= 0) this.fireShell(this.burstType, this.burstDist);
    for (const mg of this.mgs) this.updateMg(mg, dt);
  }

  pickAmmo(t) {
    const a = this.ammo; if (!a) return null;
    let want;
    if (this.ammoSel !== 'auto') want = this.ammoSel;
    else want = t && t.kind === 'veh' && t.def.arm[1] > 6 ? 'AP' : t ? 'HE' : 'AP';
    if (a[want] > 0) return want;
    const other = want === 'AP' ? 'HE' : 'AP';
    return a[other] > 0 ? other : null;
  }

  tryFireMain(t, d) {
    if (!this.canShoot() || this.mods.gun <= 0 || this.reload > 0 || this.burst > 0) return false;
    const type = this.pickAmmo(t);
    if (!type) return false;
    const g = this.def.gun;
    if (g.burst) { this.burst = g.burst; this.burstType = type; this.burstDist = d; this.fireShell(type, d); }
    else this.fireShell(type, d);
    return true;
  }

  fireShell(type, dist) {
    const g = this.def.gun;
    if (!this.ammo || this.ammo[type] <= 0) { this.burst = 0; return; }
    this.ammo[type]--;
    const moving = Math.abs(this.spd) > 4;
    let spread = 0.0065 * (moving ? 3.2 : 1) * (this.shaken > 0 ? 1.7 : 1) * (this.mods.gun < 50 ? 1.6 : 1) * (this.seat('commander') ? 1 : 1.25);
    if (this.dc) spread *= 0.8;
    if (this.ctrl === 'ai') spread /= G.diff.aiAcc;
    if (g.burst) spread *= 2.2;
    const a = this.ang + this.tur + gauss() * spread;
    const tp = this.turretPos();
    const br = (this.def.turret ? this.def.turret.r : 6) + this.art.barrel;
    const mx = tp.x + Math.cos(a) * br, my = tp.y + Math.sin(a) * br;
    const he = type === 'HE';
    Combat.shell(this, mx, my, a, { kind: 'shell', ammo: type, speed: g.speed * (he ? 0.85 : 1), pen: g.pen, dmg: g.dmg, heDmg: g.he * 4, heR: g.heR, cal: g.cal, range: 1300, stopAt: he && dist ? dist + 4 : null });
    if (G.onScreen(mx, my, 200)) {
      if (g.cal > 30) FX.cannon(mx, my, a, g.cal); else FX.muzzle(mx, my, a, 1.2);
      if (g.cal > 30) FX.tracer(mx, my, mx + Math.cos(a) * 60, my + Math.sin(a) * 60, true, '#ffd890', 3000);
    }
    Sfx.play(g.cal > 30 ? 'cannon' : 'autocannon', mx, my);
    this.recoil = 1; this.rock = g.cal > 30 ? 1 : 0.3;
    this.lastFired = G.time;
    if (g.burst) {
      this.burst--;
      this.burstCool = g.burstRof;
      if (this.burst <= 0) this.reload = g.reload * (this.seat('loader') || !this.crew.some((c) => c.role === 'loader') ? 1 : 1.6);
    } else {
      const loader = this.crew.some((c) => c.role === 'loader') ? !!this.seat('loader') : true;
      this.reload = g.reload * (loader ? 1 : 1.7) * (this.mods.gun < 50 ? 1.3 : 1);
    }
  }

  mgOrigin(mg) {
    if (mg.mount === 'coax') {
      const tp = this.turretPos(); const a = this.ang + this.tur;
      return { x: tp.x + Math.cos(a) * 8 - Math.sin(a) * 3, y: tp.y + Math.sin(a) * 8 + Math.cos(a) * 3, a };
    }
    const c = Math.cos(this.ang), s = Math.sin(this.ang);
    return { x: this.x + c * mg.at[0] - s * mg.at[1], y: this.y + s * mg.at[0] + c * mg.at[1], a: mg.mount === 'hull' ? this.ang : this.ang + mg.ang };
  }

  updateMg(mg, dt) {
    const w = mg.w;
    w.cool -= dt;
    if (w.reload > 0) { w.reload -= dt; if (w.reload <= 0) { const n = Math.min(w.d.mag, w.reserve); w.mag = n; w.reserve -= n; } return; }
    let t = mg.target;
    if (this.dc && mg.mount === 'coax') {
      if (!G.dcInput.mg) return;
    } else {
      if (!t || !t.alive || this.holdFire) { if (mg.mount === 'pintle') mg.ang = U.turn(mg.ang, 0, dt); return; }
    }
    const o = this.mgOrigin(mg);
    let want;
    if (this.dc && mg.mount === 'coax') want = o.a;
    else {
      want = Math.atan2(t.y - o.y, t.x - o.x);
      if (mg.mount === 'pintle') { mg.ang = U.turn(mg.ang, U.angDiff(this.ang, want), 3 * dt); }
      const cur = mg.mount === 'pintle' ? this.ang + mg.ang : o.a;
      if (Math.abs(U.angDiff(cur, want)) > (mg.mount === 'coax' ? 0.06 : mg.mount === 'hull' ? 0.5 : 0.08)) return;
      if (Math.hypot(t.x - o.x, t.y - o.y) > w.d.range) return;
    }
    if (w.cool > 0) return;
    if (w.mag <= 0) { if (w.reserve > 0) w.reload = w.d.reload; return; }
    if (w.burst <= 0) w.burst = randi(w.d.burst[0], w.d.burst[1]);
    w.burst--; w.mag--;
    w.cool = w.burst > 0 ? w.d.rof : w.d.rof * randi(6, 14);
    const base = mg.mount === 'hull' && t ? want : mg.mount === 'pintle' ? this.ang + mg.ang : o.a;
    let spread = w.d.spread * (Math.abs(this.spd) > 4 ? 2 : 1) * (mg.mount === 'hull' ? 1.5 : 1);
    if (this.ctrl === 'ai') spread /= G.diff.aiAcc;
    const a = base + gauss() * spread;
    const shooterProxy = this;
    Combat.bullet(shooterProxy, o.x, o.y, a, w.d, w.d.range * 1.1);
    if (G.onScreen(o.x, o.y, 60)) FX.muzzle(o.x + Math.cos(a) * 3, o.y + Math.sin(a) * 3, a, 0.8);
    Sfx.play('mg', o.x, o.y, 0.9);
    this.lastFired = G.time;
  }
}
