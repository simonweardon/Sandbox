'use strict';
/*
 * ai.js — squads and commanders.
 *
 * A commander (one for the enemy, optionally one fighting alongside you) earns
 * the same command points you do, buys a mix of units that reacts to what it can
 * see of your force, sends squads at objectives, digs in when it holds them,
 * unloads half-tracks short of the fight and calls in artillery on clusters.
 */

class Squad {
  constructor(side, ctrl) {
    this.side = side; this.ctrl = ctrl;
    this.units = [];
    this.obj = null;
    this.setup = false;
    this.t = Math.random() * 2;
    this.id = UID++;
  }
  add(u) { if (!this.units.includes(u)) this.units.push(u); u.squad = this; }
  remove(u) { const i = this.units.indexOf(u); if (i >= 0) this.units.splice(i, 1); if (u.squad === this) u.squad = null; }
  live() {
    this.units = this.units.filter((u) => u.alive && !(u.kind === 'veh' && u.abandoned) && u.ctrl === this.ctrl && u.side === this.side);
    return this.units;
  }
  center() {
    let x = 0, y = 0, n = 0;
    for (const u of this.units) { x += u.x; y += u.y; n++; }
    return n ? { x: x / n, y: y / n } : null;
  }

  tick() {
    const us = this.live();
    if (!us.length || !this.obj) return;
    const z = this.obj;
    const c = this.center();
    const d = Math.hypot(c.x - z.x, c.y - z.y);
    const secure = z.owner === this.side && !G.enemiesNear(this.side, z.x, z.y, z.r * 1.6);
    // Carriers drop their troops short of the objective, or when shot at.
    for (const u of us) if (u.kind === 'veh' && u.pass.length) {
      const dz = Math.hypot(u.x - z.x, u.y - z.y);
      if (dz < z.r + 260 || G.time - u.lastHit < 3 || (u.target && u.tgtLOS)) {
        const ps = u.pass.slice();
        u.unload();
        for (const p of ps) this.add(p);
      }
    }
    if (secure && d < z.r * 1.3) {
      if (!this.setup) { this.digIn(us, z); this.setup = true; }
      return;
    }
    this.setup = false;
    // Advance: anyone idle heads for a spot inside the objective.
    let i = 0;
    for (const u of us) {
      i++;
      if (u.inVeh || u.post && u.post.v.def.kind !== 'gun') continue;
      const busy = (u.path && u.path.length) || (u.order && !u.order.auto && u.order.t !== 'move');
      const near = Math.hypot(u.x - z.x, u.y - z.y) < z.r * 0.8;
      if (busy || (near && !u.path)) continue;
      if (u.kind === 'inf' && u.inBld && near) continue;
      if (u.kind === 'inf' && u.post) { u.leavePost(); }
      const a = Math.atan2(c.y - z.y, c.x - z.x) + (i - us.length / 2) * 0.25;
      const rr = u.kind === 'veh' ? z.r * 0.75 : z.r * 0.45 + Math.random() * z.r * 0.35;
      // Tanks stop short and support; infantry go in.
      const stand = u.kind === 'veh' && u.def.kind !== 'apc' && u.def.kind !== 'car' && u.def.kind !== 'truck' ? 1.4 : 1;
      const px = z.x + Math.cos(a) * rr * stand + rand(-20, 20), py = z.y + Math.sin(a) * rr * stand + rand(-20, 20);
      if (u.kind === 'veh' && u.def.kind === 'gun') { if (Math.hypot(u.x - z.x, u.y - z.y) > z.r * 2) u.command({ t: 'move', x: px, y: py }); continue; }
      u.command({ t: 'move', x: px, y: py, fight: true });
    }
  }

  digIn(us, z) {
    const m = G.map;
    const foeDir = this.side === 0 ? -Math.PI / 2 : Math.PI / 2;
    const blds = m.buildings.filter((b) => !b.destroyed && Math.hypot(b.x + b.w / 2 - z.x, b.y + b.h / 2 - z.y) < z.r * 1.3 && !b.occupants.some((o) => o.side !== this.side));
    let k = 0;
    for (const u of us) {
      k++;
      if (u.kind === 'veh') {
        if (u.def.kind === 'truck') continue;
        const a = foeDir + rand(-0.9, 0.9);
        u.command({ t: 'move', x: z.x + Math.cos(a) * z.r * 0.7, y: z.y + Math.sin(a) * z.r * 0.7 });
        continue;
      }
      if (u.inBld || u.post) continue;
      const free = blds.filter((b) => b.occupants.length < b.cap);
      if (free.length && Math.random() < 0.55) { u.command({ t: 'garrison', b: pick(free) }); continue; }
      // Otherwise find a spot with cover facing the enemy.
      let best = null, bs = -1;
      for (let n = 0; n < 30; n++) {
        const a = foeDir + rand(-1.3, 1.3), d = rand(z.r * 0.3, z.r * 1.0);
        const x = z.x + Math.cos(a) * d, y = z.y + Math.sin(a) * d;
        if (!m.passInf(x, y) || m.buildingAt(x, y)) continue;
        let c = m.coverAt(x + Math.cos(foeDir) * 8, y + Math.sin(foeDir) * 8);
        if (m.gAt(x, y) === GT.TRENCH) c = 85;
        if (c > bs) { bs = c; best = { x, y }; }
      }
      if (best) u.command({ t: 'move', x: best.x, y: best.y });
    }
  }
}

class Commander {
  constructor(side, ctrl) {
    this.side = side; this.ctrl = ctrl;
    this.squads = [];
    this.buyT = 3 + Math.random() * 3;
    this.planT = 1;
    this.supT = 45 + Math.random() * 40;
    this.saving = null;
  }

  get cp() { return this.ctrl === 'ally' ? G.sides[this.side].allyCp : G.sides[this.side].cp; }

  adopt(units) {
    const s = new Squad(this.side, this.ctrl);
    for (const u of units) s.add(u);
    this.squads.push(s);
    this.assign(s);
    return s;
  }

  update(dt) {
    this.buyT -= dt; this.planT -= dt; this.supT -= dt;
    if (this.buyT <= 0) { this.buyT = rand(3, 7); this.buy(); }
    if (this.planT <= 0) {
      this.planT = 2;
      this.squads = this.squads.filter((s) => s.live().length);
      for (const s of this.squads) {
        if (!s.obj || this.reconsider(s)) this.assign(s);
        s.tick();
      }
      this.adoptStrays();
    }
    if (this.supT <= 0) { this.supT = rand(45, 80); this.support(); }
  }

  // Bailed crews and leftovers form new squads.
  adoptStrays() {
    const strays = G.units.filter((u) => u.alive && u.side === this.side && u.ctrl === this.ctrl && !u.squad && !u.inVeh && !(u.kind === 'veh' && u.abandoned) && !u.post);
    if (strays.length) {
      for (let i = 0; i < strays.length; i += 5) this.adopt(strays.slice(i, i + 5));
    }
  }

  reconsider(s) {
    const z = s.obj;
    if (!z) return true;
    // Once a zone is ours and quiet, most squads move on.
    if (z.owner === this.side && !G.enemiesNear(this.side, z.x, z.y, z.r * 2)) {
      const holders = this.squads.filter((o) => o.obj === z).length;
      return holders > (z.type === 'bridge' ? 2 : 1) && Math.random() < 0.3;
    }
    return Math.random() < 0.02;
  }

  assign(s) {
    const c = s.center() || G.map.hq[this.side];
    let best = null, bs = -1e9;
    for (const z of G.map.zones) {
      const contested = G.enemiesNear(this.side, z.x, z.y, z.r * 1.6);
      let base = z.owner === this.side ? (contested ? 3.4 : 0.35) : z.owner === -1 ? 2.9 : 2.3;
      if (z.type === 'bridge') base += 0.4;
      const crowd = this.squads.filter((o) => o !== s && o.obj === z).length;
      const d = Math.hypot(z.x - c.x, z.y - c.y);
      const score = base - d / 1400 - crowd * 0.55 + Math.random() * 0.6;
      if (score > bs) { bs = score; best = z; }
    }
    s.obj = best; s.setup = false;
  }

  buy() {
    const S = G.sides[this.side];
    const fac = S.faction;
    const cap = this.ctrl === 'ai' ? G.size.aiPop : Math.round(G.size.aiPop * 0.6);
    if (G.popOf(this.side, this.ctrl) >= cap) return;
    const t = G.time;
    const foeArmor = G.units.filter((u) => u.kind === 'veh' && u.alive && !u.abandoned && u.side !== this.side && u.vis[this.side] && u.def.arm[0] > 30).length;
    const w = {
      rifle: 3.2, assault: 1.4, mg: 1.4, at: 1.2 + foeArmor * 0.8, sniper: 0.4, eng: 0.5, medic: 0.35, mortar: 0.6, officer: 0.25,
      jeep: 0.35, kubel: 0.35, halftrack: 1.0, truck: 0.25, atgun: 0.5 + foeArmor * 0.5,
      stuart: 0.7, luchs: 0.7, sherman: t > 60 ? 1.3 : 0.3, pz4: t > 60 ? 1.3 : 0.3, stug: t > 60 ? 0.9 : 0.2, m10: t > 90 ? 0.7 + foeArmor * 0.3 : 0.1,
      easy8: t > 180 ? 0.6 + foeArmor * 0.3 : 0, panther: t > 200 ? 0.6 + foeArmor * 0.3 : 0, pershing: t > 300 ? 0.4 + foeArmor * 0.2 : 0, tiger: t > 300 ? 0.45 + foeArmor * 0.2 : 0,
    };
    const list = SHOP[fac];
    if (this.saving) {
      const e = this.saving;
      if (this.cp >= e.cost) { if (G.purchase(this.side, this.ctrl, e)) this.saving = null; }
      else if (Math.random() < 0.08) this.saving = null;
      return;
    }
    const ready = list.filter((e) => G.cooldown(this.side, this.ctrl, e.id) <= 0);
    let total = 0;
    for (const e of ready) total += w[e.id] || 0;
    let r = Math.random() * total;
    for (const e of ready) {
      r -= w[e.id] || 0;
      if (r <= 0) {
        if (this.cp >= e.cost) G.purchase(this.side, this.ctrl, e);
        else if (e.cost > 700 && Math.random() < 0.5) this.saving = e;
        return;
      }
    }
  }

  support() {
    const cp = this.cp;
    // Find the densest cluster of enemies we can see.
    const foes = G.units.filter((u) => u.alive && u.side !== this.side && u.vis[this.side] && !u.inVeh && !(u.kind === 'veh' && u.abandoned));
    if (!foes.length) return;
    let best = null, bn = 0;
    for (let i = 0; i < Math.min(foes.length, 40); i++) {
      const f = pick(foes);
      let n = 0, armor = 0;
      for (const g of foes) if (Math.hypot(g.x - f.x, g.y - f.y) < 120) { n += g.kind === 'veh' ? 3 : 1; if (g.kind === 'veh') armor++; }
      if (n > bn) { bn = n; best = { x: f.x, y: f.y, armor }; }
    }
    if (!best || bn < 4) return;
    // Don't shell our own men.
    const friends = G.units.filter((u) => u.alive && u.side === this.side && Math.hypot(u.x - best.x, u.y - best.y) < 180).length;
    if (friends > 1) return;
    if (best.armor >= 2 && cp > 1100 && G.cooldown(this.side, this.ctrl, 'bomb') <= 0) G.callSupport(this.side, this.ctrl, 'bomb', best.x, best.y);
    else if (cp > 900 && G.cooldown(this.side, this.ctrl, 'arty') <= 0) G.callSupport(this.side, this.ctrl, 'arty', best.x, best.y);
    else if (cp > 500 && Math.random() < 0.3 && G.cooldown(this.side, this.ctrl, 'recon') <= 0) G.callSupport(this.side, this.ctrl, 'recon', best.x, best.y);
  }
}
