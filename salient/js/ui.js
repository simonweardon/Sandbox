'use strict';
/*
 * ui.js — the interface around the battlefield: the main menu, top bar, message
 * log, minimap, selected-unit panel with command buttons, the reinforcement and
 * fire-support shop, pause menu, controls overlay and the after-action screen.
 */

const $ = (id) => document.getElementById(id);
const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

const UI = {
  logDirty: true, selDirty: true, overUI: false, shopOpen: false, pauseOpen: false, helpOpen: false,
  t: 0,

  init() {
    // Track whether the pointer is over interface panels (no edge-scroll or clicks through).
    document.querySelectorAll('.panel').forEach((p) => {
      p.addEventListener('mouseenter', () => { this.overUI = true; });
      p.addEventListener('mouseleave', () => { this.overUI = false; });
    });
    this.mm = $('minimap'); this.mmx = this.mm.getContext('2d');
    this.mm.addEventListener('mousedown', (e) => this.minimapClick(e));
    this.mm.addEventListener('mousemove', (e) => { if (e.buttons & 1) this.minimapClick(e); });
    this.mm.addEventListener('contextmenu', (e) => e.preventDefault());
    $('btn-shop').onclick = () => this.toggleShop();
    $('btn-pause').onclick = () => this.togglePause();
    $('btn-help').onclick = () => this.toggleHelp();
    $('shop-close').onclick = () => this.toggleShop(false);
    $('help-close').onclick = () => this.toggleHelp(false);
    $('resume').onclick = () => this.togglePause(false);
    $('restart').onclick = () => location.reload();
    $('again').onclick = () => location.reload();
    this.menu();
  },

  /* ------------------------------------------------------------ main menu */
  menu() {
    const opts = { faction: 'allies', size: 'large', diff: 'veteran', tod: 'morning', seed: Math.floor(Math.random() * 99999) };
    const group = (id, key, items) => {
      const el = $(id);
      el.innerHTML = '';
      for (const [v, label, sub] of items) {
        const b = h('button', 'opt' + (opts[key] === v ? ' on' : ''), `<b>${label}</b>${sub ? `<span>${sub}</span>` : ''}`);
        b.onclick = () => { opts[key] = v; el.querySelectorAll('.opt').forEach((o) => o.classList.remove('on')); b.classList.add('on'); Sfx.init(); Sfx.play('click', 0, 0, 0.3); };
        el.appendChild(b);
      }
    };
    group('m-faction', 'faction', [['allies', 'U.S. Army', 'Shermans, bazookas, air power'], ['axis', 'Wehrmacht', 'Panthers, Tigers, MG 42s']]);
    group('m-size', 'size', [['skirmish', 'Skirmish', 'Small map, a few squads'], ['large', 'Large Battle', 'Full front, 6+ villages'], ['massive', 'Massive Front', 'Huge map, allied AI fights beside you']]);
    group('m-diff', 'diff', [['recruit', 'Recruit', ''], ['veteran', 'Veteran', ''], ['elite', 'Elite', '']]);
    group('m-tod', 'tod', [['morning', 'Morning', 'Soft light'], ['noon', 'Midday', 'Clear'], ['dusk', 'Dusk', 'Long shadows'], ['overcast', 'Overcast', 'Rain']]);
    const seed = $('m-seed');
    seed.value = opts.seed;
    $('m-reroll').onclick = () => { seed.value = Math.floor(Math.random() * 99999); };
    $('m-start').onclick = () => {
      Sfx.init();
      opts.seed = parseInt(seed.value, 10) || 1;
      $('menu').classList.add('hidden');
      $('loading').classList.remove('hidden');
      $('load-text').textContent = 'Surveying the ground…';
      // Let the loading screen paint before generating the map.
      setTimeout(() => {
        G.start(opts);
        this.afterStart();
        $('loading').classList.add('hidden');
        $('hud').classList.remove('hidden');
      }, 60);
    };
  },

  afterStart() {
    const P = G.player, F = FACTIONS[G.sides[P].faction];
    $('fac-name').textContent = F.name;
    this.buildShop();
    // Minimap backdrop from the low-resolution terrain.
    const m = G.map, w = 220, hgt = Math.round(220 * m.H / m.W);
    this.mm.width = w * 2; this.mm.height = hgt * 2;
    this.mm.style.width = w + 'px'; this.mm.style.height = hgt + 'px';
    this.mmScale = (w * 2) / m.W;
    const bg = cnv(this.mm.width, this.mm.height), bx = bg.getContext('2d');
    bx.drawImage(m.lowres, 0, 0, bg.width, bg.height);
    bx.fillStyle = 'rgba(0,0,0,0.15)'; bx.fillRect(0, 0, bg.width, bg.height);
    for (const b of m.buildings) { bx.fillStyle = '#3a3430'; bx.fillRect(b.x * this.mmScale, b.y * this.mmScale, Math.max(1.5, b.w * this.mmScale), Math.max(1.5, b.h * this.mmScale)); }
    this.mmBg = bg;
    this.logDirty = this.selDirty = true;
  },

  /* ---------------------------------------------------------------- frame */
  frame(dt) {
    if (!G.running) return;
    this.t += dt;
    if (G.frame % 6 === 0) this.topBar();
    if (G.frame % 3 === 0) this.minimap();
    if (this.logDirty) this.renderLog();
    if (this.selDirty || G.frame % 15 === 0) this.renderSel();
    if (this.shopOpen && G.frame % 10 === 0) this.updateShop();
    const cur = G.mode ? 'crosshair' : G.dc ? 'none' : G.hover && G.hover.side !== G.player && G.sel.length ? 'crosshair' : 'default';
    if (G.canvas && G.canvas.style.cursor !== cur) G.canvas.style.cursor = cur;
  },

  topBar() {
    const P = G.player, S = G.sides[P], E = G.sides[1 - P];
    const zones = G.map.zones;
    $('tk-own').style.width = (100 * S.tickets / S.maxTickets) + '%';
    $('tk-foe').style.width = (100 * E.tickets / E.maxTickets) + '%';
    $('tk-own-n').textContent = Math.max(0, Math.ceil(S.tickets));
    $('tk-foe-n').textContent = Math.max(0, Math.ceil(E.tickets));
    $('cp').textContent = Math.floor(S.cp);
    $('inc').textContent = '+' + (S.income || 0).toFixed(1) + '/s';
    $('pop').textContent = `${G.popOf(P, 'player')}/${G.size.pop}`;
    $('clock').textContent = U.fmtTime(G.time) + (G.speed !== 1 ? `  ×${G.speed}` : '') + (G.paused ? '  ❚❚' : '');
    let zh = '';
    for (const z of zones) {
      const c = z.owner === P ? 'own' : z.owner === 1 - P ? 'foe' : 'neu';
      zh += `<span class="zn ${c}${z.contested ? ' cont' : ''}" data-z="${z.id}" title="${z.name}">${z.letter}</span>`;
    }
    const zEl = $('zones');
    if (zEl.innerHTML !== zh) {
      zEl.innerHTML = zh;
      zEl.querySelectorAll('.zn').forEach((el) => { el.onclick = () => { const z = zones[+el.dataset.z]; G.lookAt(z.x, z.y); }; });
    }
  },

  renderLog() {
    this.logDirty = false;
    const el = $('log');
    el.innerHTML = '';
    for (const m of G.log.slice(0, 7)) {
      const age = G.time - m.t;
      if (age > 25) continue;
      const d = h('div', 'msg ' + m.type, `<span class="mt">${U.fmtTime(m.t)}</span> ${m.text}`);
      d.style.opacity = age > 18 ? 0.45 : 1;
      if (m.x != null) { d.classList.add('go'); d.onclick = () => G.lookAt(m.x, m.y); }
      el.appendChild(d);
    }
    clearTimeout(this.logT);
    this.logT = setTimeout(() => { this.logDirty = true; }, 3000);
  },

  minimap() {
    const c = this.mmx, s = this.mmScale, m = G.map, P = G.player;
    c.drawImage(this.mmBg, 0, 0);
    for (const z of m.zones) {
      c.fillStyle = z.owner === P ? 'rgba(90,160,255,0.35)' : z.owner === 1 - P ? 'rgba(255,100,80,0.35)' : 'rgba(240,236,220,0.25)';
      c.beginPath(); c.arc(z.x * s, z.y * s, z.r * s, 0, TAU); c.fill();
      c.fillStyle = '#fff'; c.font = 'bold 15px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(z.letter, z.x * s, z.y * s);
    }
    for (const u of G.units) {
      if (!u.alive || u.inVeh || (u.kind === 'veh' && u.abandoned)) continue;
      const mine = u.side === P;
      if (!mine && !u.vis[P]) continue;
      c.fillStyle = mine ? (u.selected ? '#c8ffb0' : u.ctrl === 'ally' ? '#7fc0ff' : '#5ee070') : '#ff5a40';
      if (u.kind === 'veh') c.fillRect(u.x * s - 3, u.y * s - 3, 6, 6);
      else c.fillRect(u.x * s - 1.5, u.y * s - 1.5, 3, 3);
    }
    // Fading ghosts of last-seen enemy armour.
    c.strokeStyle = 'rgba(255,90,64,0.6)'; c.lineWidth = 1.5;
    for (const u of G.units) if (u.kind === 'veh' && u.alive && u.side !== P && !u.vis[P] && u.ghost && u.ghost[P] && G.time - u.seen[P] < 60) c.strokeRect(u.ghost[P].x * s - 3, u.ghost[P].y * s - 3, 6, 6);
    for (const p of G.planes) { c.fillStyle = '#fff'; c.beginPath(); c.arc(p.x * s, p.y * s, 3, 0, TAU); c.fill(); }
    if (G.marker && G.time - G.marker.t < 12) { c.strokeStyle = '#ffd040'; c.beginPath(); c.arc(G.marker.x * s, G.marker.y * s, 8 + Math.sin(G.time * 8) * 2, 0, TAU); c.stroke(); }
    const v = G.view;
    if (v) { c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 2; c.strokeRect(v.x0 * s, v.y0 * s, (v.x1 - v.x0) * s, (v.y1 - v.y0) * s); }
  },

  minimapClick(e) {
    const r = this.mm.getBoundingClientRect();
    const wx = (e.clientX - r.left) * 2 / this.mmScale, wy = (e.clientY - r.top) * 2 / this.mmScale;
    if (e.button === 2) { G.order(wx, wy, { shift: e.shiftKey }); return; }
    G.cam.x = wx; G.cam.y = wy; G.cam.tx = null;
  },

  /* ------------------------------------------------------- selection panel */
  renderSel() {
    this.selDirty = false;
    const el = $('selinfo'), cmd = $('cmds');
    const sel = G.sel.filter((u) => u.alive);
    if (!sel.length) { el.innerHTML = '<div class="hint">Drag to select. Right-click to move or attack.<br>Tab — reinforcements · F1 — controls</div>'; cmd.innerHTML = ''; this.lastCmdKey = ''; return; }
    if (sel.length === 1) el.innerHTML = sel[0].kind === 'veh' ? this.vehCard(sel[0]) : this.infCard(sel[0]);
    else el.innerHTML = this.multiCard(sel);
    el.querySelectorAll('[data-uid]').forEach((d) => {
      d.onclick = (e) => { const u = G.units.find((o) => o.id === +d.dataset.uid); if (!u) return; if (e.shiftKey) G.deselect(u); else G.setSel([u]); this.selDirty = true; };
      d.ondblclick = () => { const u = G.units.find((o) => o.id === +d.dataset.uid); if (u) G.lookAt(u.x, u.y); };
    });
    this.renderCmds(sel);
  },

  bar(v, max, cls) { return `<div class="bar ${cls || ''}"><i style="width:${U.clamp(100 * v / max, 0, 100)}%"></i></div>`; },

  infCard(s) {
    const w = s.primary;
    const st = ['Standing', 'Crouched', 'Prone'][s.stance] + (s.stanceLock !== null ? ' (locked)' : '');
    const where = s.inVeh ? `In ${s.inVeh.def.name}` : s.inBld ? 'Garrisoned' : s.post ? 'Manning gun' : '';
    const sup = s.sup > 85 ? '<b class="bad">PINNED</b>' : s.sup > 50 ? '<b class="warn">Suppressed</b>' : s.sup > 20 ? 'Under fire' : 'Steady';
    const ext = [];
    if (s.nades) ext.push(`${s.nades} grenade${s.nades > 1 ? 's' : ''}`);
    if (s.smokes) ext.push(`${s.smokes} smoke`);
    if (s.atnades) ext.push(`${s.atnades} AT grenade`);
    if (s.rockets) ext.push(`${s.rockets} rockets carried`);
    return `<div class="card">
      <div class="ttl">${s.label}</div>
      <div class="sub">${INF[s.type].name || s.type}${s.kills ? ` · ${s.kills} kill${s.kills > 1 ? 's' : ''}` : ''}${where ? ' · ' + where : ''}</div>
      <div class="row"><span>Health</span>${this.bar(s.hp, s.maxHp, s.hp < s.maxHp * 0.4 ? 'red' : 'green')}<em>${Math.ceil(s.hp)}</em></div>
      <div class="row"><span>Morale</span>${this.bar(100 - s.sup, 100, 'amber')}<em>${sup}</em></div>
      <div class="row"><span>${w.d.name}</span><em class="w">${w.mag}/${w.reserve}${w.reload > 0 ? ' · reloading' : ''}</em></div>
      ${s.sidearm ? `<div class="row"><span>${s.sidearm.d.name}</span><em class="w">${s.sidearm.mag}/${s.sidearm.reserve}</em></div>` : ''}
      ${s.extra ? `<div class="row"><span>${s.extra.d.name}</span><em class="w">${s.extra.mag + s.extra.reserve}</em></div>` : ''}
      <div class="row"><span>${ext.join(' · ') || 'No grenades'}</span></div>
      <div class="row"><span>${st}${s.holdFire ? ' · <b class="warn">Hold fire</b>' : ''}</span></div>
    </div>`;
  },

  vehCard(v) {
    const d = v.def, m = v.mods;
    const mod = (name, val) => `<span class="mod ${val <= 0 ? 'dead' : val < 50 ? 'hurt' : ''}">${name}</span>`;
    const seats = v.crew.map((c) => {
      const s = c.s && c.s.alive ? c.s : null;
      return `<div class="seat ${s ? '' : 'empty'}" ${s ? `data-uid="${s.id}"` : ''}><b>${c.role}</b>${s ? s.name.split(' ')[1] : '—'}</div>`;
    }).join('');
    const arm = d.arm ? `F ${d.arm[0]} · S ${d.arm[1]} · R ${d.arm[2]}${d.turret ? ` · T ${d.arm[3]}` : ''}` : '';
    const ammo = d.gun ? `<div class="row"><span>${d.gun.name}</span><em class="w">AP ${v.ammo.AP} · HE ${v.ammo.HE} · <b>${v.ammoSel.toUpperCase()}</b>${v.reload > 0 ? ' · loading' : ''}</em></div>` : '';
    const state = !v.alive ? 'Destroyed' : v.abandoned ? '<b class="warn">Abandoned — send infantry to crew it</b>' : v.burning > 0 ? '<b class="bad">ON FIRE</b>' : '';
    return `<div class="card">
      <div class="ttl">${d.name}</div>
      <div class="sub">${{ tank: 'Tank', td: 'Tank destroyer', apc: 'Armoured carrier', car: 'Light vehicle', truck: 'Truck', gun: 'Towed gun' }[d.kind] || ''}${v.kills ? ` · ${v.kills} kill${v.kills > 1 ? 's' : ''}` : ''}${arm ? ' · armour ' + arm : ''}</div>
      <div class="row"><span>Hull</span>${this.bar(v.hp, v.maxHp, v.hp < v.maxHp * 0.35 ? 'red' : 'green')}<em>${Math.ceil(v.hp)}</em></div>
      <div class="mods">${d.kind !== 'gun' ? mod('Engine', m.engine) + mod('L track', m.trackL) + mod('R track', m.trackR) : ''}${d.gun ? mod('Gun', m.gun) : ''}${d.turret ? mod('Turret', m.turret) : ''}${d.gun ? mod('Ammo', m.ammo) : ''}</div>
      ${ammo}
      <div class="seats">${seats}</div>
      ${v.pass.length ? `<div class="row"><span>Passengers ${v.pass.length}/${d.cap || 0}</span></div>` : d.cap ? `<div class="row"><span>Room for ${d.cap} passengers</span></div>` : ''}
      ${state ? `<div class="row"><span>${state}</span></div>` : ''}
    </div>`;
  },

  multiCard(sel) {
    let html = `<div class="card"><div class="ttl">${sel.length} units selected</div><div class="grid">`;
    for (const u of sel.slice(0, 36)) {
      const hp = u.hp / u.maxHp;
      const ic = u.kind === 'veh' ? (u.def.kind === 'gun' ? '⊥' : u.def.kind === 'tank' || u.def.kind === 'td' ? '▰' : '▭') : u.def.leader ? '★' : u.def.medic ? '✚' : u.type === 'mg' ? '≡' : u.type === 'at' ? '➹' : u.type === 'sniper' ? '◎' : '●';
      html += `<div class="cell ${u.sup > 70 ? 'pin' : ''}" data-uid="${u.id}" title="${u.label}"><span>${ic}</span><i style="width:${hp * 100}%;background:${hp > 0.6 ? '#6c6' : hp > 0.3 ? '#dc5' : '#e53'}"></i></div>`;
    }
    return html + '</div></div>';
  },

  renderCmds(sel) {
    const inf = sel.filter((u) => u.kind === 'inf'), veh = sel.filter((u) => u.kind === 'veh');
    const key = inf.length + ':' + veh.length + ':' + sel.map((u) => u.stanceLock + '' + u.holdFire + (u.ammoSel || '') + (u.pass ? u.pass.length : '')).join('');
    if (key === this.lastCmdKey) return;
    this.lastCmdKey = key;
    const cmd = $('cmds');
    cmd.innerHTML = '';
    const btn = (label, k, fn, on) => {
      const b = h('button', 'cmd' + (on ? ' on' : ''), `${label}<kbd>${k}</kbd>`);
      b.onclick = () => { fn(); this.selDirty = true; this.lastCmdKey = ''; };
      cmd.appendChild(b);
    };
    if (inf.length) {
      const lock = inf[0].stanceLock;
      btn('Prone', 'Z', () => G.setStance(2), lock === 2);
      btn('Crouch', 'X', () => G.setStance(1), lock === 1);
      btn('Stand', 'C', () => G.setStance(0), lock === 0);
      btn('Auto', 'V', () => G.setStance(null), lock === null);
      btn('Grenade', 'G', () => G.throwMode('frag'));
      btn('Smoke', '⇧G', () => G.throwMode('smoke'));
    }
    btn(sel.every((u) => u.holdFire) ? 'Fire at will' : 'Hold fire', 'H', () => G.toggleHold(), sel.every((u) => u.holdFire));
    btn('Attack-move', 'F', () => { G.fightNext = true; });
    btn('Stop', 'Del', () => G.stop());
    if (veh.some((v) => v.def.gun)) btn('Ammo: ' + (veh[0].ammoSel || 'auto').toUpperCase(), 'T', () => G.cycleAmmo());
    if (veh.length || inf.some((u) => u.inVeh || u.inBld)) btn(veh.some((v) => v.pass.length) ? 'Unload' : 'Exit', 'E', () => G.unloadOrExit());
    if (sel.length === 1) btn('Direct control', 'Q', () => G.enterDC(), G.dc === sel[0]);
  },

  /* ----------------------------------------------------------------- shop */
  buildShop() {
    const fac = G.sides[G.player].faction;
    const wrap = $('shop-items');
    wrap.innerHTML = '';
    this.shopBtns = [];
    const section = (title) => wrap.appendChild(h('div', 'sh-sec', title));
    const item = (e, kind) => {
      const b = h('button', 'sh-item');
      const img = kind === 'support' ? `<div class="sh-ico sup">${{ arty: '✸', smoke: '☁', recon: '✈', bomb: '✈' }[e.id]}</div>` : `<img class="sh-ico" src="${Art.thumb(e, fac)}">`;
      b.innerHTML = `${img}<div class="sh-txt"><b>${e.name}</b><span>${e.desc}</span></div><div class="sh-cost">${e.cost}</div><div class="sh-cd"></div>`;
      b.onclick = () => {
        if (kind === 'support') {
          if (G.sides[G.player].cp < e.cost) { G.msg('Not enough command points.', 'bad'); return; }
          if (G.cooldown(G.player, 'player', e.id) > 0) return;
          G.mode = { t: 'support', id: e.id };
          this.toggleShop(false);
          G.msg(`Choose a target for the ${e.name.toLowerCase()}. Right-click cancels.`, 'info');
        } else if (G.purchase(G.player, 'player', e)) Sfx.play('click', G.cam.x, G.cam.y, 0.4);
        else if (G.sides[G.player].cp < e.cost) G.msg('Not enough command points.', 'bad');
      };
      wrap.appendChild(b);
      this.shopBtns.push({ b, e, kind });
    };
    section('Infantry');
    for (const e of SHOP[fac].filter((e) => e.cat === 'inf')) item(e, 'unit');
    section('Vehicles & guns');
    for (const e of SHOP[fac].filter((e) => e.cat === 'veh')) item(e, 'unit');
    section('Fire support');
    for (const e of SUPPORT) item(e, 'support');
    const rb = h('button', 'sh-rally', 'Set rally point for reinforcements');
    rb.onclick = () => { G.mode = { t: 'rally' }; this.toggleShop(false); };
    wrap.appendChild(rb);
  },

  updateShop() {
    const cp = G.sides[G.player].cp;
    $('shop-cp').textContent = Math.floor(cp) + ' CP';
    for (const { b, e } of this.shopBtns) {
      const cd = G.cooldown(G.player, 'player', e.id);
      b.classList.toggle('poor', cp < e.cost);
      b.classList.toggle('cool', cd > 0);
      b.querySelector('.sh-cd').textContent = cd > 0 ? Math.ceil(cd) + 's' : '';
    }
  },

  toggleShop(v) {
    this.shopOpen = v === undefined ? !this.shopOpen : v;
    $('shop').classList.toggle('hidden', !this.shopOpen);
    if (this.shopOpen) this.updateShop();
    else this.overUI = false;
  },
  togglePause(v) {
    this.pauseOpen = v === undefined ? !this.pauseOpen : v;
    $('pause').classList.toggle('hidden', !this.pauseOpen);
    if (!this.pauseOpen) this.overUI = false;
  },
  toggleHelp(v) {
    this.helpOpen = v === undefined ? !this.helpOpen : v;
    $('help').classList.toggle('hidden', !this.helpOpen);
    if (!this.helpOpen) this.overUI = false;
  },

  end(win) {
    const P = G.player, st = G.stats;
    $('end-title').textContent = win ? 'VICTORY' : 'DEFEAT';
    $('end-title').className = win ? 'win' : 'lose';
    $('end-sub').textContent = win ? 'The enemy line has broken. The salient is yours.' : 'Your companies are spent. The line has fallen back.';
    $('end-stats').innerHTML = `
      <tr><th></th><th>You</th><th>Enemy</th></tr>
      <tr><td>Infantry killed</td><td>${st[P].kills}</td><td>${st[1 - P].kills}</td></tr>
      <tr><td>Vehicles destroyed</td><td>${st[P].killsVeh}</td><td>${st[1 - P].killsVeh}</td></tr>
      <tr><td>Men lost</td><td>${st[P].lostInf}</td><td>${st[1 - P].lostInf}</td></tr>
      <tr><td>Vehicles lost</td><td>${st[P].lostVeh}</td><td>${st[1 - P].lostVeh}</td></tr>
      <tr><td>Fire missions</td><td>${st[P].called}</td><td>${st[1 - P].called}</td></tr>
      <tr><td>Battle length</td><td colspan="2">${U.fmtTime(G.time)}</td></tr>`;
    setTimeout(() => $('end').classList.remove('hidden'), 1500);
  },
};
