'use strict';
/*
 * combat.js — ballistics and damage.
 *
 * Small-arms fire is a ray cast at the moment of firing: spread is geometric, so
 * long shots miss more on their own, and a prone man is a smaller target. Cover
 * only counts close to the target, which makes it directional. Shells, rockets,
 * grenades and mortar rounds are real projectiles. Armour is resolved per face
 * (front/side/rear, hull or turret) against the angle of impact.
 */

const Combat = {
  projs: [],

  reset() { this.projs.length = 0; },

  /* ======================================================== small arms */
  bullet(sh, sx, sy, ang, w, range, opts = {}) {
    const m = G.map;
    const dx = Math.cos(ang), dy = Math.sin(ang);
    const shB = sh.inBld ? sh.inBld.id : 0;
    let tEnd = range, kind = 'ground', hitB = null;
    for (let t = 6; t < range; t += 8) {
      const x = sx + dx * t, y = sy + dy * t;
      if (!m.inBounds(x, y)) { tEnd = t; kind = 'none'; break; }
      const i = m.nIdx(x, y);
      const b = m.bld[i];
      if (b && b !== shB) {
        const bb = m.buildings[b - 1];
        if (!bb.destroyed && x > bb.x && x < bb.x + bb.w && y > bb.y && y < bb.y + bb.h) { tEnd = t; kind = 'bld'; hitB = bb; break; }
      }
      const f = m.forest[i];
      if (f && t > 20 && Math.random() < 0.01 * f) { tEnd = t; kind = 'tree'; break; }
    }
    // Gather candidates along the ray.
    const st = ++G.stamp;
    const hits = [], near = [];
    for (let t = 0; t <= tEnd + 32; t += 40) {
      G.hash.query(sx + dx * t, sy + dy * t, 46, (u) => {
        if (u._b === st) return; u._b = st;
        if (u === sh || !u.alive && !u.wreck || u.inVeh || u.inBld || u === sh.inVeh) return;
        if (u.kind === 'inf') {
          const rx = u.x - sx, ry = u.y - sy;
          const tt = rx * dx + ry * dy;
          if (tt < 4 || tt > tEnd + 4) return;
          const perp = Math.abs(rx * dy - ry * dx);
          if (perp < u.hitR()) hits.push({ u, t: tt });
          if (u.side !== sh.side && perp < 28) near.push({ u, t: tt });
        } else {
          const rt = U.rayOBB(sx, sy, dx, dy, u.x, u.y, u.ang, u.def.L / 2, u.def.Wd / 2);
          if (rt !== null && rt > 3 && rt < tEnd) hits.push({ u, t: rt });
        }
      });
    }
    hits.sort((a, b) => a.t - b.t);
    let victim = null;
    for (const h of hits) {
      const u = h.u;
      if (u.kind === 'inf') {
        if (u.side === sh.side && Math.random() < 0.97) continue;
        // Cover between the shooter and the man, close to the man.
        let cov = 0;
        for (let t = Math.max(10, h.t - 34); t < h.t - 3; t += 5) {
          const c = m.coverAt(sx + dx * t, sy + dy * t);
          if (c > cov) cov = c;
        }
        if (m.gAt(u.x, u.y) === GT.TRENCH && u.stance > 0) cov = Math.max(cov, 80);
        cov = cov / 100 * [0.5, 0.88, 1][u.stance];
        if (Math.random() < cov) { tEnd = h.t - 5; kind = 'cover'; break; }
        victim = u; tEnd = h.t; kind = 'flesh';
        const headshot = Math.random() < (u.stance === 2 ? 0.22 : 0.12);
        const dmg = (w.dmg * (0.75 + Math.random() * 0.5)) * (headshot ? 2.2 : 1) * (opts.dmgMul || 1);
        u.hurt(dmg, sh, ang);
        break;
      } else {
        tEnd = h.t; kind = 'metal';
        this.smallArmsVsVehicle(u, sh, w, ang);
        break;
      }
    }
    if (kind === 'bld' && hitB && hitB.occupants.length) {
      const foes = hitB.occupants.filter((o) => o.side !== sh.side);
      if (foes.length) {
        const o = pick(foes);
        o.suppress(w.sup * 0.6, sh);
        if (Math.random() < 0.2) o.hurt(w.dmg * (0.75 + Math.random() * 0.5), sh, ang);
      }
    }
    for (const n of near) if (n.t < tEnd + 20 && n.u !== victim) n.u.suppress(w.sup, sh);
    // Visuals.
    const ex = sx + dx * tEnd, ey = sy + dy * tEnd;
    if (G.onScreen(sx, sy, 300) || G.onScreen(ex, ey, 100)) {
      const bright = w.tracer ? (sh._tracerN = (sh._tracerN || 0) + 1) % w.tracer === 0 : false;
      if (bright || Math.random() < 0.6) FX.tracer(sx, sy, ex, ey, bright);
      if (kind === 'ground' || kind === 'cover') FX.impact(ex, ey, kind === 'cover' ? 'wall' : 'ground');
      else if (kind === 'bld') FX.impact(ex, ey, 'wall');
      else if (kind === 'tree') { FX.impact(ex, ey); if (Math.random() < 0.3) FX.leaves(ex, ey, 2); }
      else if (kind === 'metal') { FX.sparks(ex, ey, 3, ang + Math.PI); if (Math.random() < 0.15) Sfx.play('ricochet', ex, ey); }
    }
    return { x: ex, y: ey, kind };
  },

  smallArmsVsVehicle(v, sh, w, ang) {
    if (!v.alive) return;
    const arm = v.def.arm[1];
    const pen = w.apDmg ? 14 : 4;
    if (arm < pen) v.damage(w.dmg * 0.18, sh);
    // Exposed crew in open-topped vehicles and guns can be shot.
    if (v.def.open && Math.random() < 0.12) {
      const c = v.crew.filter((s) => s.s && s.s.alive);
      if (c.length) pick(c).s.hurt(w.dmg, sh, ang);
    }
  },

  /* ============================================================ shells */
  shell(owner, x, y, ang, o) {
    const p = Object.assign({ kind: 'shell', x, y, sx: x, sy: y, dx: Math.cos(ang), dy: Math.sin(ang), ang, trav: 0, owner, side: owner.side }, o);
    p.range = p.range || 1300;
    this.projs.push(p);
    return p;
  },

  update(dt) {
    const P = this.projs;
    let j = 0;
    for (let i = 0; i < P.length; i++) {
      const p = P[i];
      let done = false;
      if (p.kind === 'shell' || p.kind === 'rocket') done = this.stepShell(p, dt);
      else if (p.kind === 'nade') done = this.stepNade(p, dt);
      else if (p.kind === 'lob') done = this.stepLob(p, dt);
      if (!done) P[j++] = p;
    }
    P.length = j;
  },

  stepShell(p, dt) {
    const m = G.map;
    const dist = p.speed * dt;
    const steps = Math.ceil(dist / 6);
    const st = dist / steps;
    if (p.kind === 'rocket' && Math.random() < 0.9) FX.puff(p.x, p.y, 'smoke', 2, 7, 1.0 + Math.random() * 0.5, { alpha: 0.45, windy: 1, layer: 1 });
    for (let k = 0; k < steps; k++) {
      p.x += p.dx * st; p.y += p.dy * st; p.trav += st;
      if (!m.inBounds(p.x, p.y)) return true;
      // Vehicles.
      let hitV = null;
      G.hash.query(p.x, p.y, 40, (u) => {
        if (u.kind !== 'veh' || u === p.owner || (!u.alive && !u.wreck)) return;
        const [lx, ly] = U.toLocal(p.x, p.y, u.x, u.y, u.ang);
        if (Math.abs(lx) < u.def.L / 2 && Math.abs(ly) < u.def.Wd / 2) { hitV = u; return false; }
      });
      if (hitV) { this.shellHitsVehicle(p, hitV); return true; }
      // Buildings.
      const b = m.buildingAt(p.x, p.y);
      if (b && !b.destroyed && b !== (p.owner.inBld || null)) {
        this.damageBuilding(b, p.ammo === 'HE' ? p.dmg * 2.2 : p.dmg * 0.8, p.x, p.y, p.owner);
        if (p.ammo === 'HE' || p.kind === 'rocket') this.explode(p.x - p.dx * 4, p.y - p.dy * 4, { dmg: p.heDmg, r: p.heR, owner: p.owner, side: p.side });
        else { FX.impact(p.x, p.y, 'wall'); FX.puff(p.x, p.y, 'dust', 6, 16, 1.5, { alpha: 0.6 }); }
        Sfx.play('thud', p.x, p.y);
        return true;
      }
      // Trees.
      const i = m.nIdx(p.x, p.y);
      if (m.forest[i] && p.trav > 30 && Math.random() < 0.03 * m.forest[i]) {
        let tr = null;
        m.gridQuery(m.treeGrid, p.x - 16, p.y - 16, p.x + 16, p.y + 16, (t) => { if (t.alive && !tr && Math.hypot(t.x - p.x, t.y - p.y) < t.r) tr = t; }, ++G.stamp);
        if (tr) {
          FX.leaves(tr.x, tr.y, 10);
          if (p.ammo === 'HE' || p.kind === 'rocket') { this.explode(p.x, p.y, { dmg: p.heDmg, r: p.heR, owner: p.owner, side: p.side, air: true }); return true; }
          if (p.cal >= 50 && Math.random() < 0.5) { m.knockTree(tr, p.ang + rand(-0.5, 0.5)); Sfx.play('crush', tr.x, tr.y, 0.6); }
          else return this.shellGround(p);
        }
      }
      // Direct hit on a man.
      let hitS = null;
      if (p.trav > 20) G.hash.query(p.x, p.y, 10, (u) => {
        if (u.kind === 'inf' && u.alive && !u.inVeh && !u.inBld && u.side !== p.side && Math.hypot(u.x - p.x, u.y - p.y) < 5) { hitS = u; return false; }
      });
      if (hitS) {
        if (p.ammo === 'HE' || p.kind === 'rocket') { this.explode(p.x, p.y, { dmg: p.heDmg, r: p.heR, owner: p.owner, side: p.side }); return true; }
        hitS.hurt(200, p.owner, p.ang);
      }
      if (p.stopAt && p.trav >= p.stopAt) return this.shellGround(p);
      if (p.trav >= p.range) return this.shellGround(p);
    }
    return false;
  },

  shellGround(p) {
    if (p.ammo === 'HE' || p.kind === 'rocket') this.explode(p.x, p.y, { dmg: p.heDmg, r: p.heR, owner: p.owner, side: p.side });
    else {
      FX.impact(p.x, p.y);
      FX.puff(p.x, p.y, 'dust', 4, 12, 1.4, { alpha: 0.6 });
      for (let i = 0; i < 6; i++) FX.add({ type: 'debris', x: p.x, y: p.y, s: 1.5, col: '#4a3a28', vx: p.dx * 60 + rand(-30, 30), vy: p.dy * 60 + rand(-30, 30), vz: rand(40, 100), grav: 300, life: 1, alpha: 1 });
      G.map.addDecal({ t: 'crater', x: p.x, y: p.y, r: 3 + p.cal / 30, a: 0 });
      Sfx.play('thud', p.x, p.y);
    }
    return true;
  },

  shellHitsVehicle(p, v) {
    if (!v.alive) {
      FX.sparks(p.x, p.y, 6, p.ang + Math.PI);
      if (p.ammo === 'HE' || p.kind === 'rocket') this.explode(p.x - p.dx * 3, p.y - p.dy * 3, { dmg: p.heDmg, r: p.heR, owner: p.owner, side: p.side });
      return;
    }
    const def = v.def;
    // Back up to the surface and work out which face was struck.
    const bx = p.x - p.dx * 5, by = p.y - p.dy * 5;
    let [lx, ly] = U.toLocal(bx, by, v.x, v.y, v.ang);
    const dl = [p.dx * Math.cos(-v.ang) - p.dy * Math.sin(-v.ang), p.dx * Math.sin(-v.ang) + p.dy * Math.cos(-v.ang)];
    let turretHit = false, face, cos;
    const tr = def.turret;
    if (tr && Math.hypot(lx - tr.x, ly) < tr.r * 1.05 && Math.random() < 0.55) {
      turretHit = true;
      // Turret faces relative to its own facing.
      const ta = v.tur;
      const tlx = (lx - tr.x) * Math.cos(-ta) - ly * Math.sin(-ta), tly = (lx - tr.x) * Math.sin(-ta) + ly * Math.cos(-ta);
      const tdl = [dl[0] * Math.cos(-ta) - dl[1] * Math.sin(-ta), dl[0] * Math.sin(-ta) + dl[1] * Math.cos(-ta)];
      if (tlx > Math.abs(tly) * 0.8) { face = 3; cos = Math.abs(tdl[0]); }
      else { face = 4; cos = Math.abs(tlx > 0 ? tdl[0] : tdl[1]) * 0.6 + 0.4 * Math.abs(tdl[1]); }
    } else {
      const nx = lx / (def.L / 2), ny = ly / (def.Wd / 2);
      if (Math.abs(nx) > Math.abs(ny)) { face = nx > 0 ? 0 : 2; cos = Math.abs(dl[0]); }
      else { face = 1; cos = Math.abs(dl[1]); }
    }
    if (def.kind === 'gun' && face !== 0 && face !== 3) face = 1;
    const armor = def.arm[face];
    const eff = armor / Math.max(0.22, cos);
    const he = p.ammo === 'HE' || (p.kind === 'rocket' && !p.pen);
    let pen;
    if (p.kind === 'rocket') pen = p.pen * rand(0.85, 1.1);
    else if (he) pen = (p.cal || 40) * 0.3 * rand(0.8, 1.2);
    else pen = p.pen * (1 - 0.3 * Math.min(1, p.trav / 1200)) * rand(0.88, 1.12);
    const ricochet = !he && p.kind !== 'rocket' && cos < 0.34 && Math.random() < 0.75;
    const att = p.owner;
    if (ricochet || pen < eff) {
      // No penetration.
      FX.sparks(bx, by, 10, p.ang + Math.PI + rand(-0.8, 0.8));
      Sfx.play(ricochet ? 'ricochet' : 'metal', bx, by);
      v.damage(he ? p.heDmg * 0.1 : 4, att, true);
      if (face === 1 && !turretHit && Math.random() < (he ? 0.35 : 0.12)) v.moduleHit(ly > 0 ? 'trackR' : 'trackL', 60 + Math.random() * 60);
      if (ricochet) {
        // Glancing shell skips off in a new direction.
        const na = p.ang + (Math.random() < 0.5 ? 1 : -1) * rand(0.4, 0.9);
        FX.tracer(bx, by, bx + Math.cos(na) * 140, by + Math.sin(na) * 140, true, '#ffcf80', 1600);
      }
      if (he || p.kind === 'rocket') this.explode(bx, by, { dmg: p.heDmg * 0.5, r: p.heR * 0.8, owner: att, side: p.side, noVeh: v });
      v.shaken = 1.2;
      if (v.side === G.player && !v.abandoned && Math.random() < 0.4) G.msg(`${v.def.name}: shot bounced off the ${['front', 'side', 'rear', 'turret', 'turret side'][face]}!`, 'info', v);
      return;
    }
    // Penetration.
    const dmg = (p.kind === 'rocket' ? p.dmg : he ? p.heDmg * 1.2 : p.dmg) * rand(0.8, 1.2);
    FX.sparks(bx, by, 14, p.ang);
    FX.puff(bx, by, 'black', 4, 14, 2, { alpha: 0.6, layer: 1 });
    Sfx.play('metal', bx, by, 1.5);
    const crits = [];
    if (turretHit) {
      if (Math.random() < 0.25) crits.push('gun');
      if (Math.random() < 0.25) crits.push('turret');
      if (Math.random() < 0.12) crits.push('ammo');
    } else if (face === 0) {
      if (Math.random() < 0.15) crits.push('gun');
      if (Math.random() < 0.08) crits.push('ammo');
      if (Math.random() < 0.2) crits.push('engine');
    } else if (face === 1) {
      crits.push(ly > 0 ? 'trackR' : 'trackL');
      if (Math.random() < 0.16) crits.push('ammo');
      if (lx < 0 && Math.random() < 0.4) crits.push('engine');
    } else {
      if (Math.random() < 0.7) crits.push('engine');
      if (Math.random() < 0.06) crits.push('ammo');
    }
    for (const c of crits) v.moduleHit(c, 70 + Math.random() * 80, att);
    // Spall: someone inside gets hurt.
    // (A module hit can already have made the crew bail, so look again.)
    const spall = (amt) => { const inside = v.crew.filter((c) => c.s && c.s.alive); if (inside.length) pick(inside).s.hurt(amt, att, p.ang); };
    if (Math.random() < 0.55) spall(50 + Math.random() * 90);
    if (Math.random() < 0.2) spall(40 + Math.random() * 80);
    v.damage(dmg, att);
    if (p.kind === 'rocket' && v.alive) this.explode(bx, by, { dmg: p.heDmg * 0.6, r: p.heR * 0.6, owner: att, side: p.side, noVeh: v });
    v.shaken = 2.5;
    if (v.side === G.player && v.alive) G.msg(`${v.def.name} penetrated${crits.length ? ' — ' + crits.map((c) => ({ trackL: 'left track', trackR: 'right track', engine: 'engine', gun: 'gun', turret: 'turret ring', ammo: 'ammo rack' })[c]).join(', ') + ' hit' : ''}!`, 'bad', v);
  },

  /* ========================================================== grenades */
  throwNade(sh, tx, ty, kind) {
    const t = THROWN[kind];
    const d = Math.min(t.range, Math.hypot(tx - sh.x, ty - sh.y));
    const a = Math.atan2(ty - sh.y, tx - sh.x) + gauss() * 0.06;
    const err = d * (0.06 + sh.sup / 600);
    const fx = sh.x + Math.cos(a) * d + gauss() * err, fy = sh.y + Math.sin(a) * d + gauss() * err;
    const T = 0.45 + d / 260;
    this.projs.push({
      kind: 'nade', type: kind, x: sh.x, y: sh.y, z: 8, vx: (fx - sh.x) / T, vy: (fy - sh.y) / T, vz: 160 * T * 0.5 + 8 / T,
      fuse: t.impact ? 99 : t.fuse, owner: sh, side: sh.side, spin: rand(-10, 10), rot: 0, bounced: 0, def: t,
    });
    Sfx.play('click', sh.x, sh.y);
  },

  stepNade(p, dt) {
    const m = G.map;
    p.fuse -= dt;
    p.rot += p.spin * dt;
    const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
    const b = m.buildingAt(nx, ny);
    if (b && !b.destroyed && p.z < 20) {
      // In through a window, or bounces off the wall.
      if (b.occupants.length && Math.random() < 0.55 && !p.inB) { p.inB = b; p.vx *= 0.2; p.vy *= 0.2; }
      else if (!p.inB) { p.vx = -p.vx * 0.3; p.vy = -p.vy * 0.3; }
    }
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vz -= 160 * dt; p.z += p.vz * dt;
    if (p.z <= 0) {
      p.z = 0;
      if (p.def.impact) { this.explodeNade(p); return true; }
      if (p.vz < -30 && p.bounced < 2) { p.vz = -p.vz * 0.3; p.vx *= 0.45; p.vy *= 0.45; p.bounced++; Sfx.play('click', p.x, p.y, 0.4); }
      else { p.vz = 0; p.vx *= Math.max(0, 1 - 6 * dt); p.vy *= Math.max(0, 1 - 6 * dt); p.spin *= 0.9; }
    }
    // AT grenades stick to the first vehicle they touch.
    if (p.def.impact) {
      let hit = null;
      G.hash.query(p.x, p.y, 34, (u) => { if (u.kind === 'veh' && u.alive && u.side !== p.side && Math.hypot(u.x - p.x, u.y - p.y) < u.def.L * 0.5) hit = u; });
      if (hit) { this.explodeNade(p, hit); return true; }
    }
    if (p.fuse <= 0) { this.explodeNade(p); return true; }
    return false;
  },

  explodeNade(p, veh) {
    const d = p.def;
    if (d.smoke) {
      this.smokeCloud(p.x, p.y, 55, 28);
      Sfx.play('flare', p.x, p.y);
      return;
    }
    if (veh) {
      // AT grenade: shaped charge against the top/rear deck.
      const top = veh.def.arm[5];
      if (d.pen > top * 1.2) {
        veh.damage(d.dmg * rand(0.7, 1.1), p.owner);
        veh.moduleHit(pick(['engine', 'trackL', 'trackR', 'turret']), 80, p.owner);
        const c = veh.crew.filter((s) => s.s && s.s.alive); if (c.length && Math.random() < 0.5) pick(c).s.hurt(90, p.owner, 0);
      } else veh.damage(20, p.owner);
    }
    if (p.inB) {
      // Grenade inside a building: brutal for the garrison.
      for (const o of p.inB.occupants.slice()) if (Math.hypot(o.x - p.x, o.y - p.y) < 60 || Math.random() < 0.45) o.hurt(d.dmg * rand(0.5, 1.1), p.owner, Math.random() * TAU);
      FX.puff(p.x, p.y, 'dust', 10, 30, 2, { alpha: 0.7 });
      this.damageBuilding(p.inB, 120, p.x, p.y, p.owner);
    }
    this.explode(p.x, p.y, { dmg: d.dmg, r: d.radius, owner: p.owner, side: p.side, small: true, noVeh: veh });
  },

  // Mortars, artillery and bombs: an arc from a start point to a target point.
  lob(owner, side, x0, y0, tx, ty, T, o) {
    this.projs.push(Object.assign({ kind: 'lob', x0, y0, tx, ty, T, t: 0, owner, side, x: x0, y: y0, z: 0, whistled: false }, o));
  },

  stepLob(p, dt) {
    p.t += dt;
    const f = Math.min(1, p.t / p.T);
    p.x = U.lerp(p.x0, p.tx, f); p.y = U.lerp(p.y0, p.ty, f);
    p.z = Math.sin(f * Math.PI) * p.apex;
    if (!p.whistled && p.T - p.t < (p.whistle || 1.1)) { p.whistled = true; Sfx.play('whistle', p.tx, p.ty, p.loud || 1); }
    if (f >= 1) {
      this.explode(p.tx, p.ty, { dmg: p.dmg, r: p.r, owner: p.owner, side: p.side, big: p.big, pen: p.pen });
      if (p.smoke) this.smokeCloud(p.tx, p.ty, 75, 40);
      return true;
    }
    return false;
  },

  smokeCloud(x, y, r, life) {
    G.map.smokeClouds.push({ x, y, r: 10, maxR: r, density: 1, life, t: 0 });
  },

  updateSmoke(dt) {
    const S = G.map.smokeClouds;
    for (let i = S.length - 1; i >= 0; i--) {
      const c = S[i];
      c.t += dt;
      c.r = Math.min(c.maxR, c.r + dt * 40);
      c.x += G.wind.x * dt * 0.5; c.y += G.wind.y * dt * 0.5;
      c.density = c.t > c.life - 8 ? Math.max(0, (c.life - c.t) / 8) : 1;
      if (Math.random() < dt * 10 * c.density) {
        const a = Math.random() * TAU, d = Math.random() * c.r * 0.8;
        FX.puff(c.x + Math.cos(a) * d, c.y + Math.sin(a) * d, 'white', 12, 34, 5, { alpha: 0.75 * c.density, hold: true, windy: 0.6, layer: 1, rot: Math.random() * TAU, vr: rand(-0.1, 0.1) });
      }
      if (c.t > c.life) S.splice(i, 1);
    }
  },

  /* ======================================================== explosions */
  explode(x, y, o) {
    const m = G.map;
    const dmg = o.dmg || 100, r = o.r || 40;
    const power = dmg / 70;
    FX.explosion(x, y, power, { dark: o.big });
    Sfx.play(o.big ? 'bigboom' : o.small ? 'grenade' : 'explosion', x, y);
    const g = m.gAt(x, y);
    const water = (g === GT.WATER || g === GT.SHALLOW || g === GT.BRIDGE) && !G.onBridge(x, y);
    if (!water && !o.air && !m.buildingAt(x, y)) {
      const cr = Math.min(30, 3 + r * 0.22);
      m.addDecal({ t: 'crater', x, y, r: cr, a: Math.random() * TAU });
      m.addDecal({ t: 'scorch', x, y, r: cr * 2.4 });
      m.addCover(x, y, cr * 0.8, 38);
    }
    G.shakeAt(x, y, power);
    G.scareBirds(x, y, r * 6);
    const st = ++G.stamp;
    G.hash.query(x, y, r * 2.2, (u) => {
      if (u._e === st) return; u._e = st;
      if (u.kind === 'inf') {
        if (!u.alive || u.inVeh) return;
        const d = Math.hypot(u.x - x, u.y - y);
        if (d < r * 2.2) u.suppress(70 * (1 - d / (r * 2.2)) + 10, o.owner);
        if (u.inBld) return;
        if (d > r) return;
        let f = 1 - d / r;
        f = f * f * 0.7 + f * 0.3;
        let mul = [1, 0.75, 0.5][u.stance];
        // Shielded by cover between the blast and the man?
        const a = Math.atan2(u.y - y, u.x - x);
        const c = m.coverAt(u.x - Math.cos(a) * 8, u.y - Math.sin(a) * 8);
        if (c > 50 && d > 10) mul *= 0.55;
        if (m.gAt(u.x, u.y) === GT.TRENCH && d > 12) mul *= 0.4;
        const dd = dmg * f * mul * rand(0.8, 1.2);
        if (dd > 4) u.hurt(dd, o.owner, a, true);
      } else {
        if (!u.alive || u === o.noVeh) return;
        const [lx, ly] = U.toLocal(x, y, u.x, u.y, u.ang);
        const ex = Math.max(0, Math.abs(lx) - u.def.L / 2), ey = Math.max(0, Math.abs(ly) - u.def.Wd / 2);
        const d = Math.hypot(ex, ey);
        if (d > r) return;
        const f = 1 - d / r;
        const top = u.def.arm[5];
        const pen = (o.pen || dmg * 0.12) * f;
        if (pen > top) u.damage(dmg * 0.35 * f, o.owner);
        else u.damage(dmg * 0.04 * f, o.owner, true);
        if (d < 6 && Math.random() < 0.45 * f) u.moduleHit(ly > 0 ? 'trackR' : 'trackL', 80 * f, o.owner);
        if (u.def.open) for (const s of u.crew) if (s.s && s.s.alive && Math.random() < 0.6 * f) s.s.hurt(dmg * 0.5 * f, o.owner, 0, true);
        if (o.big && d < r * 0.5) u.moduleHit(pick(['engine', 'turret', 'gun']), 90, o.owner);
      }
    });
    // Buildings.
    for (const b of m.buildings) {
      if (b.destroyed) continue;
      const cx = U.clamp(x, b.x, b.x + b.w), cy = U.clamp(y, b.y, b.y + b.h);
      const d = Math.hypot(cx - x, cy - y);
      if (d < r * 0.8) {
        const f = 1 - d / (r * 0.8);
        this.damageBuilding(b, dmg * f * (o.big ? 6 : 1.3), cx, cy, o.owner, true);
        for (const occ of b.occupants.slice()) {
          occ.suppress(50 * f, o.owner);
          if (Math.random() < 0.35 * f) occ.hurt(dmg * 0.6 * f * rand(0.6, 1.2), o.owner, 0, true);
        }
      }
    }
    // Trees, hedges, walls, poles.
    if (r > 30) {
      m.gridQuery(m.treeGrid, x - r * 0.7, y - r * 0.7, x + r * 0.7, y + r * 0.7, (t) => {
        if (!t.alive) return;
        const d = Math.hypot(t.x - x, t.y - y);
        if (d < r * 0.7) {
          t.hp -= dmg * (1 - d / (r * 0.7));
          FX.leaves(t.x, t.y, 6);
          if (t.hp <= 0) m.knockTree(t, Math.atan2(t.y - y, t.x - x));
        }
      }, ++G.stamp);
    }
    m.gridQuery(m.segGrid, x - r * 0.6, y - r * 0.6, x + r * 0.6, y + r * 0.6, (s) => {
      if (!s.alive) return;
      const d = Math.sqrt(U.segDist2(x, y, s.x0, s.y0, s.x1, s.y1));
      if (d < r * 0.6) { s.hp -= dmg * (1 - d / (r * 0.6)) * (o.big ? 3 : 1); if (s.hp <= 0) m.breakSeg(s); }
    }, ++G.stamp);
    m.gridQuery(m.propGrid, x - r * 0.5, y - r * 0.5, x + r * 0.5, y + r * 0.5, (p) => {
      if (p.alive === false) return;
      if (Math.hypot(p.x - x, p.y - y) < r * 0.5 && (p.type === 'pole' || p.type === 'crate' || p.type === 'barrel' || p.type === 'hay' || p.type === 'cart' || p.type === 'woodpile' || p.type === 'tent')) {
        p.alive = false;
        if (p.type === 'hay' || p.type === 'barrel') p.burn = 15 + Math.random() * 20;
      }
    }, ++G.stamp);
  },

  /* ========================================================= buildings */
  damageBuilding(b, dmg, x, y, src, blast) {
    if (b.destroyed) return;
    b.hp -= dmg;
    if (dmg > 50) {
      const lx = U.clamp(x, b.x + 6, b.x + b.w - 6), ly = U.clamp(y, b.y + 6, b.y + b.h - 6);
      Art.roofHole(b, lx, ly, Math.min(14, 3 + dmg / 30));
      for (let i = 0; i < 6; i++) FX.add({ type: 'debris', x: lx, y: ly, s: 1.5 + Math.random() * 2, col: pick(['#8a4a34', '#7a746a', '#5a4430', '#a85e42']), vx: rand(-70, 70), vy: rand(-70, 70), vz: rand(60, 140), grav: 300, life: 1.4, alpha: 1 });
      FX.puff(lx, ly, 'dust', 6, 20, 2.5, { alpha: 0.6, layer: 1 });
      if (Math.random() < 0.12 && b.roofStyle !== 'concrete' && b.roofStyle !== 'tin') b.burning = Math.max(b.burning, 20 + Math.random() * 30);
    }
    if (b.hp <= 0) this.collapse(b, src);
  },

  collapse(b, src) {
    b.destroyed = true; b.hp = 0;
    Art.rubble(b);
    Sfx.play('bigboom', b.x + b.w / 2, b.y + b.h / 2, 0.8);
    for (let i = 0; i < 18; i++) {
      FX.puff(b.x + Math.random() * b.w, b.y + Math.random() * b.h, 'dust', 10, 36, 4 + Math.random() * 3, { alpha: 0.75, fadeIn: 0.05, layer: 1, vx: rand(-20, 20), vy: rand(-20, 20), windy: 1 });
    }
    for (let i = 0; i < 30; i++) FX.add({ type: 'debris', x: b.x + Math.random() * b.w, y: b.y + Math.random() * b.h, s: 2 + Math.random() * 3, col: pick(['#8a4a34', '#7a746a', '#5a4430', '#a85e42', '#9a9282']), vx: rand(-90, 90), vy: rand(-90, 90), vz: rand(60, 200), grav: 300, life: 2, alpha: 1 });
    G.shakeAt(b.x + b.w / 2, b.y + b.h / 2, 3);
    for (const o of b.occupants.slice()) {
      o.hurt(rand(50, 130), src, Math.random() * TAU, true);
      if (o.alive) o.leaveBuilding();
    }
    b.occupants.length = 0;
    G.map.addCover(b.x + b.w / 2, b.y + b.h / 2, Math.max(b.w, b.h) / 2, 55);
    G.map.navDirty = true;
    if (b.burning) b.burning = Math.max(b.burning, 25);
    G.msg(`A building collapsed${b.kind === 'church' ? ' — the church is down' : ''}.`, 'info', { x: b.x + b.w / 2, y: b.y + b.h / 2 });
  },
};
