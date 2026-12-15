'use strict';
/*
 * game.js — the battle: setup, the simulation tick, spotting and fog of war,
 * objectives and tickets, reinforcements and fire support, aircraft and birds,
 * the camera, and all player input (selection, orders, direct control).
 */

const G = {
  map: null, units: [], corpses: [], sides: [], player: 0,
  time: 0, frame: 0, stamp: 1, wind: { x: 6, y: -3 },
  cam: { x: 0, y: 0, zoom: 0.9, tx: null, ty: null }, shake: 0,
  hash: null, sel: [], groups: {}, log: [],
  mouse: { x: 0, y: 0, wx: 0, wy: 0, l: false, r: false, m: false, down: null, inside: true },
  keys: {}, paused: false, speed: 1, mode: null,
  dc: null, dcInput: { thr: 0, turn: 0, mg: false },
  commanders: [], planes: [], birds: [], reveals: [], cds: {}, officers: [[], []],
  autoCover: true, running: false, over: false,
  tod: 'noon', rain: false,
  stats: null,

  /* ==================================================================== setup */
  start(opts) {
    this.opts = opts;
    this.size = BATTLE_SIZES[opts.size];
    this.diff = DIFFICULTY[opts.diff];
    this.tod = opts.tod;
    this.rain = opts.tod === 'overcast';
    const pf = opts.faction, ef = pf === 'allies' ? 'axis' : 'allies';
    const tickets = { skirmish: 350, large: 550, massive: 800 }[opts.size];
    this.sides = [
      { faction: pf, cp: this.size.startCP, allyCp: this.size.ally ? this.size.startCP * 0.7 : 0, tickets, maxTickets: tickets, income: 0 },
      { faction: ef, cp: this.size.startCP * this.diff.aiIncome, allyCp: 0, tickets, maxTickets: tickets, income: 0 },
    ];
    this.stats = [{ kills: 0, lostInf: 0, lostVeh: 0, killsVeh: 0, called: 0 }, { kills: 0, lostInf: 0, lostVeh: 0, killsVeh: 0, called: 0 }];
    this.units = []; this.corpses = []; this.sel = []; this.groups = {}; this.log = [];
    this.planes = []; this.birds = []; this.reveals = []; this.cds = {}; this.commanders = [];
    this.time = 0; this.over = false; this.paused = false; this.speed = 1; this.mode = null; this.dc = null;
    FX.reset(); Combat.reset();
    const map = this.map = new GameMap(opts.seed, this.size.mapScale);
    map.generate();
    map.buildLowres();
    Path.init(map);
    this.hash = new SpatialHash(64, map.W, map.H);
    const wa = Math.random() * TAU; const ws = rand(4, 12);
    this.wind = { x: Math.cos(wa) * ws, y: Math.sin(wa) * ws };
    this.clouds = [];
    for (let i = 0; i < 9; i++) this.clouds.push({ x: rand(-800, map.W + 800), y: rand(-800, map.H + 800), s: rand(700, 1500), a: rand(0, TAU) });
    this.spawnBirds();
    // Opening forces, deployed just behind each side's own villages.
    this.commanders.push(new Commander(1, 'ai'));
    if (this.size.ally) this.commanders.push(new Commander(0, 'ally'));
    for (const side of [0, 1]) this.deployStart(side);
    const hq = map.hq[this.player];
    this.cam.x = hq.x; this.cam.y = hq.y - 500; this.cam.zoom = 0.85;
    this.running = true;
    this.msg('Hold the line. Capture objectives to bleed the enemy of tickets.', 'info');
    this.msg('Press Tab for reinforcements, F1 for controls.', 'info');
  },

  deployStart(side) {
    const fac = this.sides[side].faction;
    const shop = SHOP[fac];
    const pick2 = (id) => shop.find((e) => e.id === id);
    const zones = this.map.zones.filter((z) => z.owner === side).sort((a, b) => a.x - b.x);
    const plans = [];
    const nS = this.size.startSquads, nV = this.size.startVeh;
    const squadIds = ['rifle', 'rifle', 'mg', 'at', 'rifle', 'assault', 'mg', 'rifle', 'at', 'eng'];
    for (let i = 0; i < nS; i++) plans.push(pick2(squadIds[i]));
    const vehIds = fac === 'allies' ? ['sherman', 'stuart', 'halftrack', 'sherman'] : ['pz4', 'luchs', 'halftrack', 'stug'];
    for (let i = 0; i < nV; i++) plans.push(pick2(vehIds[i]));
    const ctrls = side === this.player ? ['player'] : ['ai'];
    if (side === 0 && this.size.ally) ctrls.push('ally');
    for (const ctrl of ctrls) {
      plans.forEach((e, i) => {
        const z = zones[i % zones.length];
        const dir = side === 0 ? 1 : -1;
        const x = z.x + rand(-140, 140) + (ctrl === 'ally' ? 260 : 0), y = z.y + dir * rand(60, 200);
        const units = this.spawnEntry(side, ctrl, e, x, y);
        if (ctrl !== 'player') {
          const cmd = this.commanders.find((c) => c.side === side && c.ctrl === ctrl);
          cmd.adopt(units);
        }
      });
    }
  },

  spawnSoldier(type, side, ctrl, x, y) {
    const m = this.map;
    for (let k = 0; k < 10 && (!m.passInf(x, y) || m.buildingAt(x, y)); k++) { x += rand(-20, 20); y += rand(-20, 20); }
    const s = new Soldier(type, side, x, y, ctrl);
    this.units.push(s);
    return s;
  },

  spawnVehicle(key, side, ctrl, x, y, ang, crewed = true) {
    // Find open ground big enough for the hull, so nothing starts boxed in.
    const def = VEH[key];
    const spot = this.openSpot(x, y, def.wheeled ? this.map.whl : this.map.trk, Math.ceil(def.L / 2 / NS) + 1);
    if (spot) { x = spot.x; y = spot.y; }
    const v = new Vehicle(key, side, x, y, ang, ctrl);
    this.units.push(v);
    if (crewed) {
      for (const seat of v.crew) {
        const type = v.def.kind === 'gun' ? 'gunner' : v.def.kind === 'tank' || v.def.kind === 'td' ? 'crew' : 'crew';
        const s = this.spawnSoldier(type, side, ctrl, x, y);
        if (v.def.kind === 'apc' || v.def.kind === 'car' || v.def.kind === 'truck') { s.type = 'crew'; }
        v.addCrew(s, seat);
        if (v.def.exposed) { const p = v.seatPos(seat); s.x = p.x; s.y = p.y; }
      }
    }
    return v;
  },

  openSpot(x, y, cost, rad) {
    const m = this.map, nw = m.nw, nh = m.nh;
    const cx = Math.floor(x / NS), cy = Math.floor(y / NS);
    const clear = (gx, gy) => {
      for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
        const X = gx + dx, Y = gy + dy;
        if (X < 1 || Y < 1 || X >= nw - 1 || Y >= nh - 1 || cost[Y * nw + X] >= 255) return false;
      }
      return !m.buildingAt(gx * NS + NS / 2, gy * NS + NS / 2);
    };
    for (let r = 0; r < 30; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (clear(cx + dx, cy + dy)) return { x: (cx + dx) * NS + NS / 2, y: (cy + dy) * NS + NS / 2 };
      }
    }
    return null;
  },

  spawnEntry(side, ctrl, e, x, y) {
    const out = [];
    const ang = side === 0 ? -Math.PI / 2 : Math.PI / 2;
    if (e.veh) {
      const v = this.spawnVehicle(e.veh, side, ctrl, x, y, ang);
      out.push(v);
      if (e.units) for (const t of e.units) { const s = this.spawnSoldier(t, side, ctrl, x, y); v.board(s); out.push(s); }
    } else {
      e.units.forEach((t, i) => {
        const r = Math.floor(i / 3), c = i % 3;
        out.push(this.spawnSoldier(t, side, ctrl, x + (c - 1) * 14 + rand(-3, 3), y + r * 14 * (side === 0 ? 1 : -1) + rand(-3, 3)));
      });
    }
    return out;
  },

  cooldown(side, ctrl, id) { return Math.max(0, (this.cds[side + ctrl + id] || 0) - this.time); },
  popOf(side, ctrl) {
    let n = 0;
    for (const u of this.units) if (u.alive && u.side === side && u.ctrl === ctrl && !(u.kind === 'veh' && u.abandoned)) n += u.kind === 'veh' ? (u.def.kind === 'gun' ? 2 : 4) : 1;
    return n;
  },
  entryPop(e) { return (e.units ? e.units.length : 0) + (e.veh ? (VEH[e.veh].kind === 'gun' ? 2 + 3 : 4 + VEH[e.veh].seats.length) : 0); },

  purchase(side, ctrl, e) {
    const S = this.sides[side];
    const key = ctrl === 'ally' ? 'allyCp' : 'cp';
    if (S[key] < e.cost || this.cooldown(side, ctrl, e.id) > 0) return false;
    const cap = ctrl === 'player' ? this.size.pop : ctrl === 'ai' ? this.size.aiPop : Math.round(this.size.aiPop * 0.6);
    if (this.popOf(side, ctrl) + this.entryPop(e) * 0.6 > cap) { if (ctrl === 'player') this.msg('Unit limit reached.', 'bad'); return false; }
    S[key] -= e.cost;
    this.cds[side + ctrl + e.id] = this.time + e.cd;
    const sp = pick(this.map.spawns[side]);
    const delay = e.veh ? rand(5, 8) : rand(3, 5);
    if (ctrl === 'player') this.msg(`${e.name} inbound — ${Math.round(delay)}s.`, 'good', sp);
    setTimeoutGame(() => {
      if (this.over) return;
      const x = sp.x + rand(-40, 40), y = sp.y;
      const units = this.spawnEntry(side, ctrl, e, x, y);
      const fwd = side === 0 ? -1 : 1;
      if (ctrl === 'player') {
        const rally = this.rally || { x: sp.x, y: sp.y + fwd * 180 };
        units.filter((u) => !u.inVeh && !u.post).forEach((u, i) => u.command({ t: 'move', x: rally.x + (i % 4 - 1.5) * 16 + (u.kind === 'veh' ? 0 : 30), y: rally.y + Math.floor(i / 4) * 16 * -fwd }));
        const v = units.find((u) => u.kind === 'veh');
        if (v && v.def.kind === 'gun') for (const c of v.crew) if (c.s) c.s.command && null;
        this.msg(`${e.name} has arrived.`, 'good', { x, y });
      } else {
        const cmd = this.commanders.find((c) => c.side === side && c.ctrl === ctrl);
        if (cmd) cmd.adopt(units);
      }
    }, delay);
    return true;
  },

  /* ---------------------------------------------------------- fire support */
  callSupport(side, ctrl, id, x, y) {
    const S = this.sides[side];
    const def = SUPPORT.find((s) => s.id === id);
    const key = ctrl === 'ally' ? 'allyCp' : 'cp';
    if (S[key] < def.cost || this.cooldown(side, ctrl, id) > 0) return false;
    S[key] -= def.cost;
    this.cds[side + ctrl + id] = this.time + def.cd;
    this.stats[side].called++;
    const fromY = side === 0 ? this.map.H + 600 : -600;
    const mine = side === this.player;
    if (id === 'arty' || id === 'smoke') {
      // A coloured marker smoke so everyone knows what's coming.
      this.marker = { x, y, t: this.time, side };
      for (let i = 0; i < 12; i++) setTimeoutGame(() => FX.puff(x + rand(-4, 4), y + rand(-4, 4), mine ? 'white' : 'grey', 4, 18, 4, { alpha: 0.7, windy: 2, layer: 1 }), i * 0.35);
      if (mine) this.msg(id === 'arty' ? 'Artillery: shot, over. Rounds on the way.' : 'Smoke mission on the way.', 'good', { x, y });
      else if (this.units.some((u) => u.alive && u.side === this.player && Math.hypot(u.x - x, u.y - y) < 400)) this.msg('Incoming artillery!', 'bad', { x, y });
      const n = id === 'arty' ? 10 : 6;
      for (let i = 0; i < n; i++) {
        const delay = 5 + i * rand(0.35, 0.8);
        setTimeoutGame(() => {
          const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * (id === 'arty' ? 130 : 110);
          const tx = x + Math.cos(a) * d, ty = y + Math.sin(a) * d;
          Combat.lob(null, side, tx, fromY, tx, ty, 1.4, id === 'arty'
            ? { apex: 0, dmg: 260, r: 70, big: false, pen: 30, whistle: 1.3, loud: 1.3, offmap: true }
            : { apex: 0, dmg: 10, r: 10, smoke: true, whistle: 1.2, offmap: true });
        }, delay);
      }
    } else if (id === 'recon' || id === 'bomb') {
      const sx = x + rand(-600, 600);
      const ang = Math.atan2(y - fromY, x - sx);
      this.planes.push({ x: sx, y: fromY, ang, spd: id === 'bomb' ? 330 : 260, alt: 160, type: id, side, tx: x, ty: y, dropped: false, t: 0, faction: S.faction });
      Sfx.play('plane', x, y, 1.5);
      if (mine) this.msg(id === 'recon' ? 'Recon aircraft inbound.' : 'Dive bomber inbound!', 'good', { x, y });
      else if (id === 'bomb') this.msg('Enemy aircraft overhead!', 'bad', { x, y });
    }
    return true;
  },

  updatePlanes(dt) {
    for (let i = this.planes.length - 1; i >= 0; i--) {
      const p = this.planes[i];
      p.t += dt;
      p.x += Math.cos(p.ang) * p.spd * dt; p.y += Math.sin(p.ang) * p.spd * dt;
      const d = Math.hypot(p.tx - p.x, p.ty - p.y);
      if (p.type === 'bomb') {
        if (!p.dropped && d < 260) p.alt = Math.max(60, p.alt - 220 * dt);
        if (!p.dropped && d < 140) {
          p.dropped = true;
          for (let k = 0; k < 2; k++) {
            const bx = p.tx + rand(-30, 30), by = p.ty + rand(-30, 30);
            Combat.lob(null, p.side, p.x, p.y, bx, by, 1.1 + k * 0.2, { apex: 40, dmg: 600, r: 110, big: true, pen: 70, whistle: 1.0, loud: 1.6, bomb: true });
          }
        }
        if (p.dropped) p.alt = Math.min(220, p.alt + 160 * dt);
      }
      if (p.type === 'recon' && d < 200 && !p.dropped) {
        p.dropped = true;
        this.reveals.push({ x: p.tx, y: p.ty, r: 620, side: p.side, until: this.time + 25 });
      }
      if (p.x < -1000 || p.y < -1000 || p.x > this.map.W + 1000 || p.y > this.map.H + 1000) this.planes.splice(i, 1);
    }
    this.reveals = this.reveals.filter((r) => r.until > this.time);
  },

  /* ------------------------------------------------------------------ birds */
  spawnBirds() {
    const m = this.map;
    for (let k = 0; k < 16; k++) {
      const x = rand(200, m.W - 200), y = rand(300, m.H - 300);
      const g = m.gAt(x, y);
      if (g !== GT.WHEAT && g !== GT.PLOW && g !== GT.MEADOW && g !== GT.GRASS) continue;
      const n = randi(5, 11);
      for (let i = 0; i < n; i++) this.birds.push({ x: x + rand(-25, 25), y: y + rand(-25, 25), vx: 0, vy: 0, fly: false, t: Math.random() * 5, a: rand(0, TAU) });
    }
  },
  scareBirds(x, y, r) {
    for (const b of this.birds) if (!b.fly && Math.hypot(b.x - x, b.y - y) < r) {
      b.fly = true;
      const a = Math.atan2(b.y - y, b.x - x) + rand(-0.5, 0.5);
      const s = rand(70, 110); b.vx = Math.cos(a) * s; b.vy = Math.sin(a) * s;
    }
  },
  updateBirds(dt) {
    for (const b of this.birds) {
      b.t += dt;
      if (b.fly) { b.x += b.vx * dt; b.y += b.vy * dt; b.vx += rand(-20, 20) * dt; b.vy += rand(-20, 20) * dt; }
      else if (Math.random() < dt * 0.5) { b.x += rand(-2, 2); b.y += rand(-2, 2); b.a = rand(0, TAU); }
    }
    this.birds = this.birds.filter((b) => b.x > -200 && b.y > -200 && b.x < this.map.W + 200 && b.y < this.map.H + 200);
  },

  /* ============================================================ simulation */
  update(dt) {
    const m = this.map;
    this.time += dt;
    this.hash.clear();
    for (const u of this.units) if ((u.alive || u.wreck) && !u.inVeh) this.hash.insert(u);
    Path.process(36000);
    for (let i = 0; i < this.units.length; i++) {
      try { this.units[i].update(dt); } catch (e) { this.fault(e); }
    }
    try { Combat.update(dt); } catch (e) { this.fault(e); }
    Combat.updateSmoke(dt);
    this.updatePlanes(dt);
    this.updateBirds(dt);
    this.updateTimers(dt);
    for (const c of this.commanders) c.update(dt);
    this.tickA = (this.tickA || 0) + dt;
    if (this.tickA > 0.25) { this.tickA = 0; this.updateVisibility(); this.updateZones(0.25); this.updateOfficers(); }
    this.tickB = (this.tickB || 0) + dt;
    if (this.tickB > 1) {
      this.tickB = 0;
      this.economy();
      m.refreshNav();
      this.units = this.units.filter((u) => u.alive || u.wreck);
      this.sel = this.sel.filter((u) => u.alive && this.selectable(u));
    }
    // Burning buildings, hay, chimneys.
    for (const b of m.buildings) {
      if (b.burning > 0) {
        b.burning -= dt;
        if (!b.destroyed) { b.hp -= 5 * dt; if (b.hp <= 0) Combat.collapse(b, null); for (const o of b.occupants) { o.suppress(20 * dt, null); if (Math.random() < dt * 0.3) o.hurt(10, null, 0); } }
        if (this.onScreen(b.x + b.w / 2, b.y + b.h / 2, 200)) FX.burn(b.x + rand(4, b.w - 4), b.y + rand(4, b.h - 4), 1.2, dt);
      } else if (!b.destroyed && b.smoking && b.chimneys && Math.random() < dt * 1.5 && this.onScreen(b.x, b.y, 200)) {
        const c = pick(b.chimneys);
        FX.puff(c.x, c.y, 'smoke', 2, 10, 4, { alpha: 0.25, windy: 2.5, layer: 1 });
      }
    }
    for (const p of m.props) if (p.burn > 0) { p.burn -= dt; if (this.onScreen(p.x, p.y, 100)) FX.burn(p.x, p.y, 0.7, dt, false); }
    FX.update(dt);
    this.shake = Math.max(0, this.shake - dt * 8);
    if (!this.over) this.checkEnd();
  },

  updateTimers(dt) {
    const T = this.timers || (this.timers = []);
    for (let i = T.length - 1; i >= 0; i--) { T[i].t -= dt; if (T[i].t <= 0) { const f = T[i].f; T.splice(i, 1); f(); } }
  },

  updateOfficers() {
    this.officers = [[], []];
    for (const u of this.units) if (u.alive && u.kind === 'inf' && u.def.officer && !u.inVeh) this.officers[u.side].push(u);
  },
  officerNear(s) {
    for (const o of this.officers[s.side]) if (o !== s && Math.abs(o.x - s.x) < 220 && Math.abs(o.y - s.y) < 220) return true;
    return false;
  },

  enemiesNear(side, x, y, r) {
    let found = false;
    this.hash.query(x, y, r, (u) => {
      if (u.alive && u.side !== side && u.side >= 0 && !(u.kind === 'veh' && u.abandoned) && u.vis[side] && Math.hypot(u.x - x, u.y - y) < r) { found = true; return false; }
    });
    return found;
  },

  /* -------------------------------------------------------- spotting */
  updateVisibility() {
    const m = this.map;
    for (const u of this.units) {
      if (!u.alive || u.inVeh) continue;
      for (let s = 0; s < 2; s++) {
        if (s === u.side && !(u.kind === 'veh' && u.abandoned)) { u.vis[s] = true; continue; }
        let mul = 1;
        if (u.kind === 'inf') {
          mul *= [1, 0.78, 0.52][u.stance];
          if (u.def.vis) mul *= u.def.vis;
          if (u.inBld) mul *= 0.75;
          if (this.time - u.lastFired < 2.5) mul = Math.max(mul * 1.8, 0.95);
          if (u.moving) mul *= 1.12;
          const i = m.nIdx(u.x, u.y);
          if (m.forest[i]) mul *= 0.72;
          if (m.hedge[i]) mul *= 0.8;
        } else {
          mul *= u.def.lowProfile ? 1.15 : 1.4;
          if (Math.abs(u.spd) > 5) mul *= 1.15;
          if (this.time - u.lastFired < 3) mul *= 1.4;
          if (u.abandoned) mul *= 0.9;
        }
        let seen = false;
        for (const r of this.reveals) if (r.side === s && Math.hypot(u.x - r.x, u.y - r.y) < r.r) { seen = true; break; }
        if (!seen) {
          this.hash.query(u.x, u.y, 720, (o) => {
            if (!o.alive || o.side !== s || o.inVeh || (o.kind === 'veh' && (o.abandoned || !o.crewCount()))) return;
            const d = Math.hypot(o.x - u.x, o.y - u.y);
            if (d < 45) { seen = true; return false; }
            let sight = o.kind === 'veh' ? o.def.sight * (o.seat('commander') ? 1.08 : 0.85) : o.def.sight * (o.stance === 2 ? 0.9 : 1);
            if (d > sight * mul) return;
            if (m.sight(o.x, o.y, u.x, u.y, o.inBld ? o.inBld.id : 0, u.inBld ? u.inBld.id : 0) > 0.2) { seen = true; return false; }
          });
        }
        if (seen && !u.vis[s] && s === this.player && u.kind === 'veh' && !u.abandoned && this.time > 3 && this.time - (u.announced || -99) > 40) {
          u.announced = this.time;
          this.msg(`Enemy armour spotted: ${u.def.name}`, 'warn', u);
        }
        u.vis[s] = seen;
        if (seen) { u.seen[s] = this.time; u.ghost = u.ghost || [null, null]; u.ghost[s] = { x: u.x, y: u.y, ang: u.ang, tur: u.tur }; }
      }
    }
  },

  /* -------------------------------------------------------- objectives */
  updateZones(dt) {
    for (const z of this.map.zones) {
      const n = [0, 0];
      this.hash.query(z.x, z.y, z.r, (u) => {
        if (!u.alive || u.side < 0 || (u.kind === 'veh' && (u.abandoned || u.def.kind === 'truck'))) return;
        if (Math.hypot(u.x - z.x, u.y - z.y) > z.r) return;
        n[u.side] += u.kind === 'veh' ? 2 : 1;
      });
      for (const b of this.map.buildings) if (b.occupants.length && Math.hypot(b.x + b.w / 2 - z.x, b.y + b.h / 2 - z.y) < z.r) for (const o of b.occupants) n[o.side]++;
      z.count = n;
      const before = z.owner;
      if (n[0] && !n[1]) z.prog = Math.max(-1, z.prog - dt * 0.05 * Math.sqrt(Math.min(n[0], 8)));
      else if (n[1] && !n[0]) z.prog = Math.min(1, z.prog + dt * 0.05 * Math.sqrt(Math.min(n[1], 8)));
      z.contested = n[0] > 0 && n[1] > 0;
      if (z.prog <= -1) z.owner = 0; else if (z.prog >= 1) z.owner = 1;
      else if ((z.owner === 0 && z.prog > 0) || (z.owner === 1 && z.prog < 0)) z.owner = -1;
      if (before !== z.owner) {
        const p = this.player;
        if (z.owner === p) this.msg(`We have taken ${z.letter} — ${z.name}.`, 'good', z);
        else if (z.owner === 1 - p) this.msg(`The enemy has taken ${z.letter} — ${z.name}!`, 'bad', z);
        else if (before === p) this.msg(`We are losing ${z.letter} — ${z.name}!`, 'warn', z);
      }
    }
  },

  economy() {
    const owned = [0, 0];
    for (const z of this.map.zones) if (z.owner >= 0) owned[z.owner]++;
    this.owned = owned;
    for (const s of [0, 1]) {
      const S = this.sides[s];
      const inc = (3 + owned[s] * 2.4) * this.size.income * (s === this.player ? 1 : this.diff.aiIncome);
      S.income = inc;
      if (s === 0 && this.size.ally) { S.cp += inc * 0.6; S.allyCp += inc * 0.75; }
      else S.cp += inc;
    }
    this.bleedT = (this.bleedT || 0) + 1;
    // Holding more objectives than the enemy slowly drains their tickets.
    if (this.bleedT >= 3) {
      this.bleedT = 0;
      const d = (owned[0] - owned[1]) * 0.5;
      if (d > 0) this.sides[1].tickets -= d;
      else if (d < 0) this.sides[0].tickets += d;
    }
  },

  unitLost(u, src) {
    const side = u.side;
    if (side < 0) return;
    if (u.kind === 'veh') {
      this.stats[side].lostVeh++;
      this.sides[side].tickets -= 8;
      const killer = src && (src.kind ? src : null);
      if (killer && killer.side !== side && killer.side >= 0) { this.stats[killer.side].killsVeh++; killer.kills = (killer.kills || 0) + 1; this.promote(killer); }
      if (side === this.player) this.msg(`${u.def.name} destroyed${killer ? ' by ' + (killer.kind === 'veh' ? killer.def.name : killer.def.name) : ''}.`, 'bad', u);
      else this.msg(`Enemy ${u.def.name} destroyed${killer && killer.side === this.player ? ' by ' + (killer.kind === 'veh' ? killer.def.name : killer.label) : ''}!`, 'good', u);
    } else {
      this.stats[side].lostInf++;
      this.sides[side].tickets -= 1;
      if (src && src.kind && src.side !== side && src.side >= 0) { this.stats[src.side].kills++; src.kills = (src.kills || 0) + 1; this.promote(src); }
    }
  },

  promote(u) {
    if (u.kind !== 'inf') return;
    const thresholds = [2, 5, 9, 14, 20];
    const r = thresholds.findIndex((t) => u.kills < t);
    const target = r < 0 ? 5 : r;
    if (target > u.rankI && u.rankI < 5) {
      u.rankI = Math.min(5, Math.max(u.rankI, target));
      if (u.side === this.player && u.ctrl === 'player') this.msg(`${u.name} promoted to ${u.rank} (${u.kills} kills).`, 'good', u);
    }
  },

  resupply(x, y, r, side, frac) {
    this.hash.query(x, y, r, (u) => {
      if (!u.alive || u.side !== side || Math.hypot(u.x - x, u.y - y) > r) return;
      if (u.kind === 'inf') {
        for (const w of [u.primary, u.sidearm, u.extra]) if (w && !w.d.single) w.reserve = Math.min(w.d.reserve, w.reserve + Math.ceil(w.d.reserve * frac));
        if (Math.random() < frac) u.nades = Math.min((u.def.nades || 0) + 1, u.nades + 1);
        if (u.def.rockets && Math.random() < frac) u.rockets = Math.min(u.def.rockets, (u.rockets || 0) + 1);
      } else if (u.ammo) {
        for (const k of ['AP', 'HE']) u.ammo[k] = Math.min(u.def.ammo[k], u.ammo[k] + Math.ceil(u.def.ammo[k] * frac));
        for (const mg of u.mgs) mg.w.reserve = Math.min(mg.w.d.reserve, mg.w.reserve + Math.ceil(mg.w.d.reserve * frac));
      }
    });
  },

  checkEnd() {
    // HQ ammo dumps rearm anything nearby.
    this.hqT = (this.hqT || 0) + 1 / 60;
    if (this.hqT > 3) { this.hqT = 0; for (const s of [0, 1]) this.resupply(this.map.hq[s].x, this.map.hq[s].y, 200, s, 0.2); }
    const t0 = this.sides[0].tickets, t1 = this.sides[1].tickets;
    if (t0 <= 0 || t1 <= 0) {
      this.over = true;
      const win = (this.player === 0 ? t1 : t0) <= 0;
      UI.end(win);
    }
  },

  /* ============================================================= helpers */
  // A bug in one unit should not freeze the battle: report it once and carry on.
  fault(e) {
    this.faults = this.faults || new Set();
    const k = e.message;
    if (this.faults.has(k)) return;
    this.faults.add(k);
    console.error('SALIENT fault:', e.message, e.stack);
  },
  msg(text, type, where) {
    this.log.unshift({ text, type: type || 'info', t: this.time, x: where ? where.x : null, y: where ? where.y : null });
    if (this.log.length > 60) this.log.pop();
    UI.logDirty = true;
  },
  onScreen(x, y, pad = 0) {
    const v = this.view;
    return v && x > v.x0 - pad && x < v.x1 + pad && y > v.y0 - pad && y < v.y1 + pad;
  },
  onBridge(x, y) {
    for (const b of this.map.bridges) if (Math.abs(x - b.x) < b.wid / 2 && Math.abs(y - b.y) < b.len / 2) return true;
    return false;
  },
  shakeAt(x, y, power) {
    const d = Math.hypot(x - this.cam.x, y - this.cam.y);
    this.shake = Math.max(this.shake, power * 6 / (1 + d / 300));
  },
  selectable(u) {
    if (!u.alive || u.side !== this.player || u.ctrl !== 'player') return false;
    if (u.kind === 'inf') return !u.inVeh;
    return !u.abandoned;
  },
  deselect(u) { const i = this.sel.indexOf(u); if (i >= 0) this.sel.splice(i, 1); u.selected = false; if (this.dc === u) this.exitDC(); },
  setSel(list) {
    for (const u of this.sel) u.selected = false;
    this.sel = list.filter((u) => this.selectable(u));
    for (const u of this.sel) u.selected = true;
    UI.selDirty = true;
  },

  /* ============================================================== camera */
  screenToWorld(sx, sy) {
    const c = this.cam;
    return { x: c.x + (sx - innerWidth / 2) / c.zoom, y: c.y + (sy - innerHeight / 2) / c.zoom };
  },
  worldToScreen(wx, wy) {
    const c = this.cam;
    return { x: (wx - c.x) * c.zoom + innerWidth / 2, y: (wy - c.y) * c.zoom + innerHeight / 2 };
  },
  updateCamera(dt) {
    const c = this.cam, k = this.keys;
    if (this.dc && this.dc.alive) {
      c.x += (this.dc.x - c.x) * Math.min(1, dt * 6); c.y += (this.dc.y - c.y) * Math.min(1, dt * 6);
    } else {
      const sp = 900 / c.zoom * dt;
      let dx = 0, dy = 0;
      if (k.KeyW || k.ArrowUp) dy -= 1; if (k.KeyS || k.ArrowDown) dy += 1;
      if (k.KeyA || k.ArrowLeft) dx -= 1; if (k.KeyD || k.ArrowRight) dx += 1;
      const m = this.mouse;
      if (m.inside && !m.m && document.hasFocus() && !UI.overUI) {
        const e = 6;
        if (m.x < e) dx -= 1; if (m.x > innerWidth - e) dx += 1;
        if (m.y < e) dy -= 1; if (m.y > innerHeight - e) dy += 1;
      }
      c.x += dx * sp; c.y += dy * sp;
      if (c.tx !== null) { c.x += (c.tx - c.x) * Math.min(1, dt * 8); c.y += (c.ty - c.y) * Math.min(1, dt * 8); if (Math.hypot(c.tx - c.x, c.ty - c.y) < 4) c.tx = null; }
    }
    const minZ = Math.max(innerWidth / this.map.W, innerHeight / this.map.H, 0.22);
    c.zoom = U.clamp(c.zoom, minZ, 3);
    const hw = innerWidth / 2 / c.zoom, hh = innerHeight / 2 / c.zoom;
    c.x = U.clamp(c.x, hw, this.map.W - hw); c.y = U.clamp(c.y, hh, this.map.H - hh);
    const w0 = this.screenToWorld(this.mouse.x, this.mouse.y);
    this.mouse.wx = w0.x; this.mouse.wy = w0.y;
  },
  lookAt(x, y) { this.cam.tx = x; this.cam.ty = y; },

  /* ============================================================== picking */
  unitAt(wx, wy, filter) {
    let best = null, bd = 1e9;
    this.hash.query(wx, wy, 40, (u) => {
      if (!u.alive && !u.wreck) return;
      if (filter && !filter(u)) return;
      if (u.side !== this.player && !u.vis[this.player] && !(u.kind === 'veh' && u.abandoned && u.vis[this.player])) return;
      let d;
      if (u.kind === 'veh') {
        const [lx, ly] = U.toLocal(wx, wy, u.x, u.y, u.ang);
        if (Math.abs(lx) > u.def.L / 2 + 3 || Math.abs(ly) > u.def.Wd / 2 + 3) return;
        d = 5;
      } else { d = Math.hypot(u.x - wx, u.y - wy); if (d > 9 / Math.min(1, this.cam.zoom)) return; }
      if (d < bd) { bd = d; best = u; }
    });
    return best;
  },

  /* ============================================================== orders */
  order(wx, wy, mods) {
    const sel = this.sel.filter((u) => u.alive);
    if (!sel.length) return;
    const queue = mods.shift;
    const m = this.map;
    if (mods.ctrl) {
      for (const u of sel) u.command({ t: 'fireAt', x: wx, y: wy }, queue);
      this.orderFx(wx, wy, '#ff6040');
      return;
    }
    const tgt = this.unitAt(wx, wy);
    if (tgt && tgt.alive && tgt.side !== this.player && !(tgt.kind === 'veh' && tgt.abandoned)) {
      for (const u of sel) u.command({ t: 'attack', target: tgt }, queue);
      this.orderFx(tgt.x, tgt.y, '#ff4030');
      Sfx.play('click', this.cam.x, this.cam.y, 0.4);
      return;
    }
    const inf = sel.filter((u) => u.kind === 'inf');
    const veh = sel.filter((u) => u.kind === 'veh');
    if (tgt && tgt.kind === 'veh' && tgt.alive && (tgt.side === this.player || tgt.abandoned) && inf.length) {
      for (const u of inf) u.command({ t: 'enter', v: tgt }, queue);
      this.orderFx(tgt.x, tgt.y, '#80ff80');
      this.formation(veh, wx + 60, wy + 60, queue, mods);
      return;
    }
    const b = m.buildingAt(wx, wy);
    if (b && !b.destroyed && inf.length) {
      const room = b.cap - b.occupants.length;
      inf.slice(0, room).forEach((u) => u.command({ t: 'garrison', b }, queue));
      this.formation(inf.slice(room), wx, wy + b.h / 2 + 30, queue, mods);
      this.formation(veh, wx, wy + b.h / 2 + 60, queue, mods);
      this.orderFx(b.x + b.w / 2, b.y + b.h / 2, '#80ff80');
      return;
    }
    this.formation(veh, wx, wy, queue, mods);
    this.formation(inf, wx + (veh.length ? -Math.cos(this.dirTo(sel, wx, wy)) * 50 : 0), wy + (veh.length ? -Math.sin(this.dirTo(sel, wx, wy)) * 50 : 0), queue, mods);
    this.orderFx(wx, wy, mods.fight ? '#ffb040' : '#9cf06a');
    Sfx.play('click', this.cam.x, this.cam.y, 0.3);
  },

  dirTo(us, x, y) {
    let cx = 0, cy = 0; for (const u of us) { cx += u.x; cy += u.y; }
    cx /= us.length; cy /= us.length;
    return Math.atan2(y - cy, x - cx);
  },

  formation(us, x, y, queue, mods) {
    if (!us.length) return;
    const dir = this.dirTo(us, x, y);
    const sp = us[0].kind === 'veh' ? 56 : 13;
    const cols = Math.max(1, Math.ceil(Math.sqrt(us.length * (us[0].kind === 'veh' ? 2 : 2.5))));
    // Keep relative order: sort by position across the direction of travel.
    const px = -Math.sin(dir), py = Math.cos(dir);
    const sorted = us.slice().sort((a, b) => (a.x * px + a.y * py) - (b.x * px + b.y * py));
    sorted.forEach((u, i) => {
      const r = Math.floor(i / cols), c = i % cols;
      const rowN = Math.min(cols, us.length - r * cols);
      const off = (c - (rowN - 1) / 2) * sp;
      const back = r * sp;
      const tx = x + px * off - Math.cos(dir) * back, ty = y + py * off - Math.sin(dir) * back;
      u.command({ t: 'move', x: tx, y: ty, fight: !!mods.fight, rev: !!mods.alt && u.kind === 'veh' }, queue);
    });
  },

  orderFx(x, y, col) { this.marks = this.marks || []; this.marks.push({ x, y, col, t: 0 }); },

  stop() { for (const u of this.sel) { u.queue = []; u.exec(null); u.target = null; u.forced = null; } },

  setStance(st) {
    for (const u of this.sel) if (u.kind === 'inf') u.stanceLock = st;
    UI.selDirty = true;
  },
  toggleHold() {
    const v = !this.sel.every((u) => u.holdFire);
    for (const u of this.sel) u.holdFire = v;
    this.msg(v ? 'Hold fire.' : 'Fire at will.', 'info');
    UI.selDirty = true;
  },
  cycleAmmo() {
    const vs = this.sel.filter((u) => u.kind === 'veh' && u.ammo);
    if (!vs.length) return;
    const order = ['auto', 'AP', 'HE'];
    const next = order[(order.indexOf(vs[0].ammoSel) + 1) % 3];
    for (const v of vs) v.ammoSel = next;
    this.msg(`Ammunition: ${next === 'auto' ? 'automatic' : next}.`, 'info');
    UI.selDirty = true;
  },
  unloadOrExit() {
    for (const u of this.sel.slice()) {
      if (u.kind === 'veh') {
        if (u.pass.length) { const ps = u.pass.slice(); u.unload(); for (const p of ps) if (p.ctrl === 'player') { p.selected = true; this.sel.push(p); } }
        else if (u.def.kind !== 'gun' || u.crewCount()) { const cs = u.crew.map((c) => c.s).filter(Boolean); u.bail(); this.setSel(cs); this.msg(`Crew left the ${u.def.name}.`, 'info', u); return; }
      } else if (u.inBld) u.leaveBuilding();
      else if (u.post) u.leavePost();
    }
    UI.selDirty = true;
  },
  throwMode(kind) {
    const s = this.sel.filter((u) => u.kind === 'inf' && (kind === 'smoke' ? u.smokes > 0 : u.nades > 0));
    if (!s.length) { this.msg(kind === 'smoke' ? 'No smoke grenades.' : 'No grenades left.', 'info'); return; }
    this.mode = { t: 'throw', kind };
  },

  /* ====================================================== direct control */
  enterDC() {
    if (this.dc) { this.exitDC(); return; }
    const u = this.sel.length === 1 ? this.sel[0] : null;
    if (!u) { this.msg('Select a single unit to take direct control.', 'info'); return; }
    if (u.kind === 'veh' && !u.canDrive() && !u.canShoot()) { this.msg('No crew to control.', 'info'); return; }
    if (u.inBld || u.post) { this.msg('Leave the building or gun first.', 'info'); return; }
    this.dc = u; u.dc = true; u.path = null; u.order = null; u.queue = [];
    this.msg(`Direct control: ${u.label || u.def.name}. Q or Esc to release.`, 'good');
    UI.selDirty = true;
  },
  exitDC() {
    if (!this.dc) return;
    this.dc.dc = false;
    this.dc = null;
    UI.selDirty = true;
  },
  directSoldier(s, dt) {
    const k = this.keys;
    let dx = 0, dy = 0;
    if (k.KeyW) dy -= 1; if (k.KeyS) dy += 1; if (k.KeyA) dx -= 1; if (k.KeyD) dx += 1;
    const moving = dx || dy;
    s.moving = !!moving;
    if (moving) {
      const l = Math.hypot(dx, dy);
      const sp = s.speed() * (k.ShiftLeft ? 0.6 : 1);
      s.stepTo(s.x + dx / l * sp * dt, s.y + dy / l * sp * dt);
      s.walk += sp * dt * 0.35;
      s.face = Math.atan2(dy, dx);
    }
    const want = Math.atan2(this.mouse.wy - s.y, this.mouse.wx - s.x);
    s.aim = U.turn(s.aim, want, 10 * dt);
    if (!moving) s.face = U.turn(s.face, want, 6 * dt);
    s.aimT += dt;
    const w = s.weapon();
    if (this.mouse.l && !UI.overUI && !this.mode && w.cool <= 0 && w.reload <= 0) {
      const d = Math.hypot(this.mouse.wx - s.x, this.mouse.wy - s.y);
      if (w.mag <= 0) s.startReload(w);
      else if (!(w.d.cls === 'mortar' && d < w.d.min)) { s.aimT = Math.max(s.aimT, 1); s.fire(w, this.mouse.wx, this.mouse.wy, Math.min(d, w.d.range)); }
    }
  },
  updateDCInput() {
    const k = this.keys, v = this.dc;
    if (!v || v.kind !== 'veh') return;
    this.dcInput.thr = (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0);
    this.dcInput.turn = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0);
    this.dcInput.mg = this.mouse.r;
    if (this.mouse.l && !UI.overUI && !this.mode) {
      const tp = v.turretPos();
      const d = Math.hypot(this.mouse.wx - tp.x, this.mouse.wy - tp.y);
      const err = Math.abs(U.angDiff(v.ang + v.tur, Math.atan2(this.mouse.wy - tp.y, this.mouse.wx - tp.x)));
      if (err < 0.06) v.tryFireMain(null, d);
    }
    // In direct control, coax/hull MGs fire at the cursor with the right button.
    if (this.mouse.r) for (const mg of v.mgs) if (mg.mount !== 'coax') {
      mg.target = { x: this.mouse.wx, y: this.mouse.wy, alive: true, kind: 'pt' };
    }
  },

  /* ============================================================= input */
  bindInput(canvas) {
    const m = this.mouse;
    const pos = (e) => { m.x = e.clientX; m.y = e.clientY; const w = this.screenToWorld(m.x, m.y); m.wx = w.x; m.wy = w.y; };
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('mousedown', (e) => {
      Sfx.init();
      pos(e);
      if (!this.running) return;
      if (e.button === 0) {
        m.l = true;
        if (this.mode) { this.useMode(m.wx, m.wy, e); m.l = false; return; }
        if (this.dc) return;
        m.down = { x: m.x, y: m.y, t: performance.now() };
      } else if (e.button === 2) {
        m.r = true;
        if (this.mode) { this.mode = null; return; }
        if (this.dc) return;
        this.order(m.wx, m.wy, { shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey, fight: this.fightNext });
        this.fightNext = false;
      } else if (e.button === 1) { m.m = true; m.pan = { x: m.x, y: m.y, cx: this.cam.x, cy: this.cam.y }; e.preventDefault(); }
    });
    addEventListener('mousemove', (e) => {
      pos(e);
      m.inside = true;
      if (m.m && m.pan) { this.cam.x = m.pan.cx - (m.x - m.pan.x) / this.cam.zoom; this.cam.y = m.pan.cy - (m.y - m.pan.y) / this.cam.zoom; this.cam.tx = null; }
    });
    document.addEventListener('mouseleave', () => { m.inside = false; });
    addEventListener('mouseup', (e) => {
      pos(e);
      if (e.button === 0) {
        m.l = false;
        if (m.down && this.running) this.finishSelect(e);
        m.down = null;
      } else if (e.button === 2) m.r = false;
      else if (e.button === 1) { m.m = false; m.pan = null; }
    });
    canvas.addEventListener('dblclick', (e) => {
      if (!this.running || this.dc) return;
      const u = this.unitAt(m.wx, m.wy, (u) => this.selectable(u));
      if (!u) return;
      const v = this.view;
      const same = this.units.filter((o) => this.selectable(o) && o.kind === u.kind && (o.kind === 'inf' ? o.type === u.type : o.key === u.key) && o.x > v.x0 && o.x < v.x1 && o.y > v.y0 && o.y < v.y1);
      this.setSel(same);
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (!this.running) return;
      const before = this.screenToWorld(m.x, m.y);
      this.cam.zoom *= Math.exp(-e.deltaY * 0.0012);
      const minZ = Math.max(innerWidth / this.map.W, innerHeight / this.map.H, 0.22);
      this.cam.zoom = U.clamp(this.cam.zoom, minZ, 3);
      const after = this.screenToWorld(m.x, m.y);
      if (!this.dc) { this.cam.x += before.x - after.x; this.cam.y += before.y - after.y; }
    }, { passive: false });
    addEventListener('keydown', (e) => this.keyDown(e));
    addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    addEventListener('blur', () => { this.keys = {}; m.l = m.r = m.m = false; });
  },

  finishSelect(e) {
    const m = this.mouse, d = m.down;
    const add = e.shiftKey;
    if (Math.hypot(m.x - d.x, m.y - d.y) < 5) {
      const u = this.unitAt(m.wx, m.wy, (u) => this.selectable(u) || (u.kind === 'inf' && u.post && u.side === this.player));
      let pickU = u && u.post ? u.post.v : u;
      if (pickU && !this.selectable(pickU)) pickU = u;
      if (pickU) {
        if (add) { if (pickU.selected) this.deselect(pickU); else this.setSel([...this.sel, pickU]); }
        else this.setSel([pickU]);
        Sfx.play('click', this.cam.x, this.cam.y, 0.25);
        return;
      }
      const b = this.map.buildingAt(m.wx, m.wy);
      if (b && b.occupants.some((o) => o.side === this.player && o.ctrl === 'player')) {
        const occ = b.occupants.filter((o) => o.ctrl === 'player' && o.side === this.player);
        this.setSel(add ? [...this.sel, ...occ] : occ);
        return;
      }
      if (!add) this.setSel([]);
      return;
    }
    const a = this.screenToWorld(Math.min(d.x, m.x), Math.min(d.y, m.y));
    const b = this.screenToWorld(Math.max(d.x, m.x), Math.max(d.y, m.y));
    const inBox = this.units.filter((u) => this.selectable(u) && u.x >= a.x && u.x <= b.x && u.y >= a.y && u.y <= b.y);
    const list = inBox.map((u) => (u.post ? u.post.v : u)).filter((u, i, arr) => arr.indexOf(u) === i && this.selectable(u));
    this.setSel(add ? [...new Set([...this.sel, ...list])] : list);
  },

  useMode(wx, wy, e) {
    const md = this.mode;
    if (md.t === 'throw') {
      const s = this.sel.filter((u) => u.kind === 'inf' && u.alive && !u.inVeh && (md.kind === 'smoke' ? u.smokes > 0 : u.nades > 0))
        .sort((a, b) => Math.hypot(a.x - wx, a.y - wy) - Math.hypot(b.x - wx, b.y - wy))[0];
      if (s) {
        const d = Math.hypot(wx - s.x, wy - s.y);
        const range = THROWN[md.kind === 'smoke' ? 'smoke' : 'frag'].range;
        if (d > range) { this.msg('Too far to throw.', 'info'); return; }
        if (s.inBld) s.leaveBuilding();
        Combat.throwNade(s, wx, wy, md.kind === 'smoke' ? 'smoke' : s.fac === 'axis' ? 'stick' : 'frag');
        if (md.kind === 'smoke') s.smokes--; else s.nades--;
        s.face = s.aim = Math.atan2(wy - s.y, wx - s.x);
      }
      if (!e.shiftKey) this.mode = null;
    } else if (md.t === 'support') {
      if (this.callSupport(this.player, 'player', md.id, wx, wy)) this.mode = null;
      else this.msg('Not enough command points.', 'bad');
    } else if (md.t === 'rally') {
      this.rally = { x: wx, y: wy };
      this.msg('Reinforcements will rally here.', 'good', this.rally);
      this.mode = null;
    }
  },

  keyDown(e) {
    if (!this.running) return;
    const c = e.code;
    if (e.target && e.target.tagName === 'INPUT') return;
    this.keys[c] = true;
    Sfx.init();
    const ctrl = e.ctrlKey || e.metaKey;
    if (/^Digit[1-9]$/.test(c)) {
      const n = c.slice(5);
      if (ctrl) { this.groups[n] = this.sel.slice(); this.msg(`Group ${n} set (${this.sel.length}).`, 'info'); }
      else if (this.groups[n]) {
        const g = this.groups[n].filter((u) => this.selectable(u));
        if (this.lastGroup === n && performance.now() - this.lastGroupT < 400 && g.length) this.lookAt(g[0].x, g[0].y);
        this.setSel(g);
        this.lastGroup = n; this.lastGroupT = performance.now();
      }
      e.preventDefault(); return;
    }
    switch (c) {
      case 'Escape':
        if (this.mode) this.mode = null; else if (this.dc) this.exitDC(); else if (UI.shopOpen) UI.toggleShop(false); else UI.togglePause();
        break;
      case 'Space': e.preventDefault(); this.paused = !this.paused; UI.selDirty = true; break;
      case 'Tab': case 'KeyB': e.preventDefault(); UI.toggleShop(); break;
      case 'KeyQ': this.enterDC(); break;
      case 'KeyZ': this.setStance(2); break;
      case 'KeyX': this.setStance(1); break;
      case 'KeyC': this.setStance(0); break;
      case 'KeyV': this.setStance(null); break;
      case 'KeyG': this.throwMode(e.shiftKey ? 'smoke' : 'frag'); break;
      case 'KeyH': this.toggleHold(); break;
      case 'KeyE': this.unloadOrExit(); break;
      case 'KeyT': this.cycleAmmo(); break;
      case 'KeyF': this.fightNext = true; this.msg('Next move order is an attack-move.', 'info'); break;
      case 'KeyR': if (this.dc && this.dc.kind === 'inf') this.dc.startReload(this.dc.weapon()); break;
      case 'Backspace': case 'Delete': this.stop(); break;
      case 'KeyM': Sfx.setMuted(!Sfx.muted); this.msg(Sfx.muted ? 'Sound off.' : 'Sound on.', 'info'); break;
      case 'Home': this.lookAt(this.map.hq[this.player].x, this.map.hq[this.player].y); break;
      case 'Equal': case 'NumpadAdd': this.speed = Math.min(3, this.speed + 0.5); this.msg(`Game speed ${this.speed}x`, 'info'); break;
      case 'Minus': case 'NumpadSubtract': this.speed = Math.max(0.5, this.speed - 0.5); this.msg(`Game speed ${this.speed}x`, 'info'); break;
      case 'F1': e.preventDefault(); UI.toggleHelp(); break;
      case 'KeyL': if (this.sel.length) this.lookAt(this.sel[0].x, this.sel[0].y); break;
    }
  },

  /* ============================================================== loop */
  loop(now) {
    requestAnimationFrame((t) => this.loop(t));
    if (!this.running) return;
    const last = this.lastT || now;
    let dt = Math.min(0.1, (now - last) / 1000);
    this.lastT = now;
    this.frame++;
    this.updateDCInput();
    if (!this.paused && !UI.pauseOpen && !this.over) {
      let sim = dt * this.speed;
      const step = 1 / 60;
      this.acc = (this.acc || 0) + sim;
      let n = 0;
      while (this.acc >= step && n < 6) { this.update(step); this.acc -= step; n++; }
      if (n === 6) this.acc = 0;
    }
    this.updateCamera(dt);
    this.map.chunkBudget = 2; this.map.canopyBudget = 3;
    Render.frame(dt);
    UI.frame(dt);
    let eng = 0, battle = 0;
    for (const u of this.units) if (u.kind === 'veh' && u.alive && Math.abs(u.spd) > 3 && this.onScreen(u.x, u.y, 300)) eng++;
    for (const u of this.units) if (u.alive && this.time - u.lastFired < 2) battle++;
    Sfx.frame(this.paused ? 0 : eng, Math.min(1, battle / 40));
  },
};

// Timers measured in game time, so they pause with the game.
function setTimeoutGame(f, s) { (G.timers || (G.timers = [])).push({ f, t: s }); }
