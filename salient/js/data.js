'use strict';
/*
 * data.js — weapons, soldiers, vehicles and what each side can call in.
 *
 * Distances are in world pixels (a soldier is ~10 px across, a medium tank ~46 px
 * long). Armour is effective thickness in mm, slope already folded in.
 */

const WEAPONS = {
  // ---- rifles
  garand:   { name: 'M1 Garand', cls: 'rifle', dmg: 70, range: 470, rof: 0.75, mag: 8, reserve: 72, reload: 2.4, spread: 0.020, sup: 7, snd: 'rifle', ping: true },
  kar98:    { name: 'Kar98k', cls: 'rifle', dmg: 85, range: 510, rof: 1.5, mag: 5, reserve: 60, reload: 3.0, spread: 0.016, sup: 7, snd: 'rifle' },
  carbine:  { name: 'M1 Carbine', cls: 'rifle', dmg: 45, range: 360, rof: 0.45, mag: 15, reserve: 90, reload: 2.2, spread: 0.03, sup: 5, snd: 'smg' },
  g43:      { name: 'Gewehr 43', cls: 'rifle', dmg: 75, range: 480, rof: 0.8, mag: 10, reserve: 60, reload: 2.8, spread: 0.02, sup: 7, snd: 'rifle' },
  // ---- sub-machine guns and assault rifles
  thompson: { name: 'Thompson', cls: 'smg', dmg: 32, range: 270, rof: 0.085, burst: [5, 9], mag: 30, reserve: 150, reload: 2.8, spread: 0.065, sup: 5, snd: 'smg' },
  greasegun:{ name: 'M3 Grease Gun', cls: 'smg', dmg: 30, range: 260, rof: 0.11, burst: [5, 9], mag: 30, reserve: 150, reload: 2.8, spread: 0.06, sup: 5, snd: 'smg' },
  mp40:     { name: 'MP 40', cls: 'smg', dmg: 30, range: 270, rof: 0.1, burst: [5, 9], mag: 32, reserve: 160, reload: 2.8, spread: 0.062, sup: 5, snd: 'smg' },
  stg44:    { name: 'StG 44', cls: 'smg', dmg: 42, range: 380, rof: 0.105, burst: [3, 6], mag: 30, reserve: 150, reload: 2.8, spread: 0.04, sup: 6, snd: 'mg' },
  // ---- squad automatics and machine guns
  bar:      { name: 'BAR', cls: 'lmg', dmg: 48, range: 500, rof: 0.13, burst: [4, 7], mag: 20, reserve: 160, reload: 3.0, spread: 0.04, sup: 10, snd: 'mg', tracer: 4 },
  m1919:    { name: 'M1919 Browning', cls: 'mg', dmg: 46, range: 640, rof: 0.095, burst: [10, 22], mag: 250, reserve: 500, reload: 6.5, spread: 0.032, sup: 20, snd: 'mg', tracer: 3, deploy: true },
  mg42:     { name: 'MG 42', cls: 'mg', dmg: 46, range: 660, rof: 0.05, burst: [14, 30], mag: 50, reserve: 750, reload: 4.0, spread: 0.04, sup: 22, snd: 'mg', tracer: 3, deploy: true },
  // ---- marksman
  springfield: { name: 'M1903 Springfield (scoped)', cls: 'sniper', dmg: 160, range: 820, rof: 2.3, mag: 5, reserve: 40, reload: 3.4, spread: 0.0045, sup: 12, snd: 'sniper' },
  kar98s:   { name: 'Kar98k ZF39 (scoped)', cls: 'sniper', dmg: 160, range: 840, rof: 2.3, mag: 5, reserve: 40, reload: 3.4, spread: 0.0045, sup: 12, snd: 'sniper' },
  // ---- sidearms
  colt:     { name: 'M1911', cls: 'pistol', dmg: 34, range: 190, rof: 0.4, mag: 7, reserve: 35, reload: 1.8, spread: 0.06, sup: 3, snd: 'pistol' },
  p38:      { name: 'Walther P38', cls: 'pistol', dmg: 30, range: 190, rof: 0.38, mag: 8, reserve: 40, reload: 1.8, spread: 0.06, sup: 3, snd: 'pistol' },
  // ---- anti-tank
  bazooka:  { name: 'M1A1 Bazooka', cls: 'at', rocket: true, pen: 95, dmg: 260, he: 22, range: 420, rof: 0, mag: 1, reserve: 5, reload: 4.4, spread: 0.035, speed: 430, snd: 'rocket' },
  schreck:  { name: 'Panzerschreck', cls: 'at', rocket: true, pen: 150, dmg: 300, he: 25, range: 400, rof: 0, mag: 1, reserve: 5, reload: 4.8, spread: 0.035, speed: 420, snd: 'rocket' },
  faust:    { name: 'Panzerfaust 60', cls: 'at', rocket: true, pen: 170, dmg: 320, he: 30, range: 200, rof: 0, mag: 1, reserve: 0, reload: 99, spread: 0.05, speed: 300, snd: 'rocket', single: true },
  // ---- indirect
  mortar60: { name: 'M2 60mm mortar', cls: 'mortar', dmg: 120, radius: 55, range: 1150, min: 160, rof: 0, mag: 1, reserve: 24, reload: 3.2, spread: 0.06, snd: 'mortar' },
  grw34:    { name: 'GrW 34 81mm mortar', cls: 'mortar', dmg: 150, radius: 65, range: 1200, min: 180, rof: 0, mag: 1, reserve: 20, reload: 3.8, spread: 0.065, snd: 'mortar' },
  // ---- vehicle machine guns
  m2hb:     { name: '.50 cal M2HB', cls: 'mg', dmg: 70, range: 680, rof: 0.11, burst: [8, 16], mag: 105, reserve: 1000, reload: 6, spread: 0.03, sup: 24, snd: 'mg', tracer: 3, apDmg: 5 },
  vmg_us:   { name: '.30 cal coaxial', cls: 'mg', dmg: 44, range: 600, rof: 0.095, burst: [8, 16], mag: 250, reserve: 2000, reload: 5, spread: 0.032, sup: 16, snd: 'mg', tracer: 3 },
  vmg_de:   { name: 'MG 34 coaxial', cls: 'mg', dmg: 44, range: 600, rof: 0.065, burst: [10, 20], mag: 150, reserve: 2400, reload: 5, spread: 0.035, sup: 18, snd: 'mg', tracer: 3 },
};

// Hand grenades and thrown charges.
const THROWN = {
  frag:  { name: 'Frag grenade', dmg: 150, radius: 46, fuse: 3.2, range: 170 },
  stick: { name: 'Stielhandgranate', dmg: 160, radius: 44, fuse: 4.2, range: 200 },
  smoke: { name: 'Smoke grenade', smoke: true, fuse: 1.5, range: 180 },
  atnade:{ name: 'AT grenade', dmg: 260, radius: 30, pen: 75, fuse: 0, impact: true, range: 60 },
};

/*
 * Soldier types. `w` is the primary weapon per faction, `side` the secondary.
 * `vis` scales how far away the soldier can be spotted; `sight` how far they see.
 */
const INF = {
  rifleman:  { name: 'Rifleman', w: { allies: 'garand', axis: 'kar98' }, side: null, nades: 2, sight: 430, hp: 100 },
  grenadier: { name: 'Grenadier', w: { allies: 'garand', axis: 'kar98' }, side: null, nades: 2, extra: { axis: 'faust' }, sight: 430, hp: 100 },
  leader:    { name: 'Squad Leader', w: { allies: 'thompson', axis: 'mp40' }, side: null, nades: 3, smoke: 1, sight: 520, hp: 100, leader: true },
  automatic: { name: 'Automatic Rifleman', w: { allies: 'bar', axis: 'stg44' }, side: null, nades: 1, sight: 430, hp: 100 },
  assault:   { name: 'Assault Trooper', w: { allies: 'thompson', axis: 'mp40' }, side: null, nades: 4, smoke: 1, sight: 400, hp: 100, speed: 1.08 },
  stormtroop:{ name: 'Assault Trooper', w: { allies: 'thompson', axis: 'stg44' }, side: null, nades: 4, smoke: 1, sight: 410, hp: 100, speed: 1.08 },
  mg:        { name: 'Machine Gunner', w: { allies: 'm1919', axis: 'mg42' }, side: { allies: 'colt', axis: 'p38' }, nades: 0, sight: 470, hp: 100, speed: 0.85 },
  mgassist:  { name: 'Ammo Bearer', w: { allies: 'carbine', axis: 'kar98' }, side: null, nades: 1, sight: 430, hp: 100, ammoBearer: true },
  at:        { name: 'AT Gunner', w: { allies: 'bazooka', axis: 'schreck' }, side: { allies: 'colt', axis: 'p38' }, nades: 1, atnades: 1, sight: 420, hp: 100 },
  atloader:  { name: 'AT Loader', w: { allies: 'carbine', axis: 'kar98' }, side: null, nades: 1, atnades: 1, sight: 420, hp: 100, rockets: 4 },
  sniper:    { name: 'Sniper', w: { allies: 'springfield', axis: 'kar98s' }, side: { allies: 'colt', axis: 'p38' }, nades: 1, sight: 650, hp: 100, vis: 0.55, camo: true },
  engineer:  { name: 'Combat Engineer', w: { allies: 'greasegun', axis: 'mp40' }, side: null, nades: 2, atnades: 1, sight: 400, hp: 100, repair: true },
  medic:     { name: 'Medic', w: { allies: 'colt', axis: 'p38' }, side: null, nades: 0, sight: 420, hp: 100, medic: true },
  mortar:    { name: 'Mortarman', w: { allies: 'mortar60', axis: 'grw34' }, side: { allies: 'colt', axis: 'p38' }, nades: 0, sight: 420, hp: 100, speed: 0.85 },
  officer:   { name: 'Officer', w: { allies: 'thompson', axis: 'mp40' }, side: null, nades: 1, smoke: 2, sight: 600, hp: 110, officer: true },
  crew:      { name: 'Tank Crewman', w: { allies: 'greasegun', axis: 'mp40' }, side: null, nades: 1, sight: 400, hp: 90, repair: 0.5, tanker: true },
  gunner:    { name: 'Gun Crewman', w: { allies: 'carbine', axis: 'kar98' }, side: null, nades: 1, sight: 420, hp: 100 },
};

/*
 * Vehicles. Sizes: L x Wd in px. `arm`: hull front/side/rear, turret front/side, top.
 * `gun`: main armament. `mgs`: machine guns (coax, hull, pintle).
 * `seats`: crew roles. `cap`: passengers. `kind`: tank | td | apc | car | truck | gun
 */
const VEH = {
  // ===== Allies
  jeep: { name: 'Willys Jeep', faction: 'allies', kind: 'car', L: 26, Wd: 14, hp: 110, speed: 150, accel: 90, turn: 2.2, wheeled: true,
    arm: [0, 0, 0, 0, 0, 0], mgs: [{ w: 'vmg_us', mount: 'pintle', at: [-4, 0] }], seats: ['driver', 'gunner'], cap: 2, sight: 560, cost: 220, open: true },
  halftrack: { name: 'M3 Half-track', faction: 'allies', kind: 'apc', L: 40, Wd: 19, hp: 260, speed: 105, accel: 55, turn: 1.3,
    arm: [13, 7, 7, 0, 0, 0], mgs: [{ w: 'm2hb', mount: 'pintle', at: [6, 0] }], seats: ['driver', 'gunner'], cap: 8, sight: 450, cost: 380, open: true },
  truck_us: { name: 'GMC Supply Truck', faction: 'allies', kind: 'truck', L: 44, Wd: 18, hp: 160, speed: 100, accel: 50, turn: 1.3, wheeled: true,
    arm: [0, 0, 0, 0, 0, 0], mgs: [], seats: ['driver'], cap: 4, sight: 380, supply: true, cost: 260 },
  stuart: { name: 'M5A1 Stuart', faction: 'allies', kind: 'tank', L: 36, Wd: 21, hp: 340, speed: 110, accel: 60, turn: 1.6, trav: 1.4,
    arm: [55, 28, 25, 50, 32, 13], gun: { name: '37mm M6', pen: 58, dmg: 120, he: 14, heR: 26, reload: 2.1, speed: 1300, cal: 37 },
    mgs: [{ w: 'vmg_us', mount: 'coax' }, { w: 'vmg_us', mount: 'hull', at: [14, 4] }], seats: ['driver', 'gunner', 'commander', 'radio'], ammo: { AP: 50, HE: 40 }, sight: 440, cost: 600,
    turret: { x: -1, r: 8, shape: 'round' } },
  sherman: { name: 'M4A3 Sherman', faction: 'allies', kind: 'tank', L: 46, Wd: 26, hp: 560, speed: 80, accel: 40, turn: 1.05, trav: 0.9,
    arm: [88, 38, 38, 76, 51, 19], gun: { name: '75mm M3', pen: 92, dmg: 190, he: 40, heR: 45, reload: 3.8, speed: 1300, cal: 75 },
    mgs: [{ w: 'vmg_us', mount: 'coax' }, { w: 'vmg_us', mount: 'hull', at: [18, 6] }, { w: 'm2hb', mount: 'pintle', at: [-3, -4] }],
    seats: ['driver', 'gunner', 'commander', 'loader', 'radio'], ammo: { AP: 40, HE: 45 }, sight: 450, cost: 950,
    turret: { x: 0, r: 11, shape: 'cast' } },
  easy8: { name: 'M4A3E8 Sherman (76)', faction: 'allies', kind: 'tank', L: 48, Wd: 27, hp: 600, speed: 82, accel: 42, turn: 1.05, trav: 0.9,
    arm: [92, 38, 38, 90, 63, 19], gun: { name: '76mm M1', pen: 130, dmg: 200, he: 30, heR: 38, reload: 4.2, speed: 1550, cal: 76 },
    mgs: [{ w: 'vmg_us', mount: 'coax' }, { w: 'vmg_us', mount: 'hull', at: [19, 6] }, { w: 'm2hb', mount: 'pintle', at: [-3, -4] }],
    seats: ['driver', 'gunner', 'commander', 'loader', 'radio'], ammo: { AP: 45, HE: 30 }, sight: 460, cost: 1250,
    turret: { x: -1, r: 12, shape: 't23' } },
  m10: { name: 'M10 Wolverine', faction: 'allies', kind: 'td', L: 48, Wd: 27, hp: 480, speed: 85, accel: 42, turn: 1.0, trav: 0.6,
    arm: [70, 25, 19, 57, 25, 0], gun: { name: '3-inch M7', pen: 125, dmg: 210, he: 30, heR: 38, reload: 4.4, speed: 1500, cal: 76 },
    mgs: [{ w: 'm2hb', mount: 'pintle', at: [-8, 0] }], seats: ['driver', 'gunner', 'commander', 'loader'], ammo: { AP: 40, HE: 14 }, sight: 470, cost: 1050, open: true,
    turret: { x: -2, r: 12, shape: 'open' } },
  pershing: { name: 'M26 Pershing', faction: 'allies', kind: 'tank', L: 54, Wd: 30, hp: 820, speed: 65, accel: 32, turn: 0.85, trav: 0.7,
    arm: [140, 76, 51, 120, 76, 22], gun: { name: '90mm M3', pen: 170, dmg: 260, he: 45, heR: 50, reload: 5.6, speed: 1500, cal: 90 },
    mgs: [{ w: 'vmg_us', mount: 'coax' }, { w: 'vmg_us', mount: 'hull', at: [22, 7] }, { w: 'm2hb', mount: 'pintle', at: [-4, -5] }],
    seats: ['driver', 'gunner', 'commander', 'loader', 'radio'], ammo: { AP: 36, HE: 24 }, sight: 460, cost: 1800,
    turret: { x: 1, r: 13, shape: 'box' } },
  atgun_us: { name: '57mm M1 AT Gun', faction: 'allies', kind: 'gun', L: 30, Wd: 22, hp: 150, speed: 9, accel: 10, turn: 0.35, trav: 0.9, arc: 0.55,
    arm: [8, 0, 0, 8, 0, 0], gun: { name: '57mm M1', pen: 105, dmg: 170, he: 18, heR: 30, reload: 3.0, speed: 1450, cal: 57 },
    mgs: [], seats: ['gunner', 'loader', 'commander'], ammo: { AP: 60, HE: 30 }, sight: 430, cost: 420, exposed: true, lowProfile: true },

  // ===== Axis
  kubel: { name: 'Kubelwagen', faction: 'axis', kind: 'car', L: 25, Wd: 14, hp: 100, speed: 140, accel: 85, turn: 2.2, wheeled: true,
    arm: [0, 0, 0, 0, 0, 0], mgs: [{ w: 'vmg_de', mount: 'pintle', at: [-3, 0] }], seats: ['driver', 'gunner'], cap: 2, sight: 560, cost: 210, open: true },
  sdkfz251: { name: 'Sd.Kfz. 251 Half-track', faction: 'axis', kind: 'apc', L: 42, Wd: 19, hp: 270, speed: 100, accel: 52, turn: 1.25,
    arm: [14, 8, 8, 0, 0, 0], mgs: [{ w: 'vmg_de', mount: 'pintle', at: [8, 0] }], seats: ['driver', 'gunner'], cap: 8, sight: 450, cost: 400, open: true },
  opel: { name: 'Opel Blitz Supply Truck', faction: 'axis', kind: 'truck', L: 43, Wd: 18, hp: 150, speed: 95, accel: 48, turn: 1.3, wheeled: true,
    arm: [0, 0, 0, 0, 0, 0], mgs: [], seats: ['driver'], cap: 4, sight: 380, supply: true, cost: 260 },
  luchs: { name: 'Pz.Kpfw. II Luchs', faction: 'axis', kind: 'tank', L: 34, Wd: 21, hp: 300, speed: 115, accel: 62, turn: 1.7, trav: 1.5,
    arm: [32, 20, 20, 30, 20, 10], gun: { name: '2cm KwK 38', pen: 42, dmg: 45, he: 8, heR: 14, reload: 4.0, speed: 1200, cal: 20, burst: 10, burstRof: 0.13 },
    mgs: [{ w: 'vmg_de', mount: 'coax' }], seats: ['driver', 'gunner', 'commander', 'radio'], ammo: { AP: 200, HE: 120 }, sight: 520, cost: 520,
    turret: { x: -1, r: 8, shape: 'box' } },
  pz4: { name: 'Pz.Kpfw. IV Ausf. H', faction: 'axis', kind: 'tank', L: 46, Wd: 26, hp: 560, speed: 78, accel: 40, turn: 1.05, trav: 0.75,
    arm: [80, 32, 20, 52, 32, 12], gun: { name: '7.5cm KwK 40 L/48', pen: 125, dmg: 200, he: 38, heR: 42, reload: 4.2, speed: 1550, cal: 75 },
    mgs: [{ w: 'vmg_de', mount: 'coax' }, { w: 'vmg_de', mount: 'hull', at: [18, 6] }], seats: ['driver', 'gunner', 'commander', 'loader', 'radio'],
    ammo: { AP: 45, HE: 42 }, sight: 450, cost: 1000, skirts: true, turret: { x: 0, r: 11, shape: 'pz4' } },
  stug: { name: 'StuG III Ausf. G', faction: 'axis', kind: 'td', L: 46, Wd: 26, hp: 540, speed: 76, accel: 40, turn: 1.0, trav: 0.6, arc: 0.18,
    arm: [80, 32, 30, 80, 32, 12], gun: { name: '7.5cm StuK 40 L/48', pen: 125, dmg: 200, he: 38, heR: 42, reload: 4.0, speed: 1550, cal: 75 },
    mgs: [{ w: 'vmg_de', mount: 'pintle', at: [-4, 5] }], seats: ['driver', 'gunner', 'commander', 'loader'], ammo: { AP: 40, HE: 30 }, sight: 430, cost: 900,
    skirts: true, lowProfile: true, casemate: true },
  panther: { name: 'Panther Ausf. G', faction: 'axis', kind: 'tank', L: 54, Wd: 30, hp: 800, speed: 82, accel: 40, turn: 0.95, trav: 0.6,
    arm: [140, 45, 40, 110, 45, 16], gun: { name: '7.5cm KwK 42 L/70', pen: 170, dmg: 230, he: 32, heR: 40, reload: 5.2, speed: 1800, cal: 75 },
    mgs: [{ w: 'vmg_de', mount: 'coax' }, { w: 'vmg_de', mount: 'hull', at: [22, 7] }], seats: ['driver', 'gunner', 'commander', 'loader', 'radio'],
    ammo: { AP: 45, HE: 34 }, sight: 470, cost: 1700, turret: { x: -2, r: 12, shape: 'panther' } },
  tiger: { name: 'Tiger I Ausf. E', faction: 'axis', kind: 'tank', L: 52, Wd: 32, hp: 900, speed: 60, accel: 28, turn: 0.75, trav: 0.45,
    arm: [110, 85, 80, 120, 85, 26], gun: { name: '8.8cm KwK 36 L/56', pen: 160, dmg: 270, he: 50, heR: 55, reload: 6.4, speed: 1600, cal: 88 },
    mgs: [{ w: 'vmg_de', mount: 'coax' }, { w: 'vmg_de', mount: 'hull', at: [21, 7] }], seats: ['driver', 'gunner', 'commander', 'loader', 'radio'],
    ammo: { AP: 50, HE: 42 }, sight: 470, cost: 2000, turret: { x: 0, r: 14, shape: 'tiger' } },
  pak40: { name: '7.5cm Pak 40', faction: 'axis', kind: 'gun', L: 32, Wd: 24, hp: 160, speed: 7, accel: 8, turn: 0.3, trav: 0.8, arc: 0.55,
    arm: [10, 0, 0, 10, 0, 0], gun: { name: '7.5cm Pak 40', pen: 135, dmg: 200, he: 38, heR: 42, reload: 3.6, speed: 1500, cal: 75 },
    mgs: [], seats: ['gunner', 'loader', 'commander'], ammo: { AP: 50, HE: 30 }, sight: 430, cost: 480, exposed: true, lowProfile: true },
};

/* What each faction can call in. `units` lists infantry types; `veh` a vehicle key. */
const SHOP = {
  allies: [
    { id: 'rifle', name: 'Rifle Squad', cat: 'inf', cost: 260, cd: 12, units: ['leader', 'rifleman', 'rifleman', 'rifleman', 'rifleman', 'automatic'], desc: 'Six riflemen with a Thompson-armed leader and a BAR.' },
    { id: 'assault', name: 'Ranger Assault Team', cat: 'inf', cost: 300, cd: 18, units: ['leader', 'assault', 'assault', 'assault', 'assault'], desc: 'SMGs and satchels of grenades. Clears buildings.' },
    { id: 'mg', name: 'MG Team', cat: 'inf', cost: 200, cd: 14, units: ['mg', 'mgassist'], desc: 'Browning M1919 and an ammo bearer. Pins infantry flat.' },
    { id: 'at', name: 'Bazooka Team', cat: 'inf', cost: 260, cd: 16, units: ['at', 'atloader'], desc: 'Two-man rocket team. Hit tanks in the side or rear.' },
    { id: 'sniper', name: 'Sniper', cat: 'inf', cost: 200, cd: 25, units: ['sniper'], desc: 'Hard to spot, sees far, kills with one shot.' },
    { id: 'eng', name: 'Engineer Section', cat: 'inf', cost: 240, cd: 18, units: ['engineer', 'engineer', 'engineer', 'engineer'], desc: 'Repair vehicles, AT grenades.' },
    { id: 'medic', name: 'Medics', cat: 'inf', cost: 140, cd: 18, units: ['medic', 'medic'], desc: 'Patch up wounded men nearby.' },
    { id: 'mortar', name: 'Mortar Team', cat: 'inf', cost: 280, cd: 25, units: ['mortar', 'mgassist'], desc: '60mm indirect fire on anything your men can see.' },
    { id: 'officer', name: 'Officer', cat: 'inf', cost: 160, cd: 40, units: ['officer'], desc: 'Steadies nearby troops and sees far.' },
    { id: 'jeep', name: 'Willys Jeep', cat: 'veh', cost: 220, cd: 15, veh: 'jeep', desc: 'Fast recon with a .30 cal.' },
    { id: 'halftrack', name: 'M3 Half-track + Squad', cat: 'veh', cost: 600, cd: 30, veh: 'halftrack', units: ['leader', 'rifleman', 'rifleman', 'rifleman', 'automatic', 'engineer'], desc: 'Armoured carrier, .50 cal, arrives loaded.' },
    { id: 'truck', name: 'Supply Truck', cat: 'veh', cost: 260, cd: 40, veh: 'truck_us', desc: 'Resupplies ammo to everything nearby.' },
    { id: 'atgun', name: '57mm AT Gun', cat: 'veh', cost: 420, cd: 30, veh: 'atgun_us', desc: 'Towed anti-tank gun with crew.' },
    { id: 'stuart', name: 'M5A1 Stuart', cat: 'veh', cost: 600, cd: 35, veh: 'stuart', desc: 'Fast light tank. Infantry killer.' },
    { id: 'sherman', name: 'M4A3 Sherman', cat: 'veh', cost: 950, cd: 45, veh: 'sherman', desc: 'Reliable medium tank, good HE.' },
    { id: 'm10', name: 'M10 Wolverine', cat: 'veh', cost: 1050, cd: 50, veh: 'm10', desc: 'Tank destroyer. Open turret.' },
    { id: 'easy8', name: 'M4A3E8 "Easy Eight"', cat: 'veh', cost: 1250, cd: 60, veh: 'easy8', desc: 'High-velocity 76mm Sherman.' },
    { id: 'pershing', name: 'M26 Pershing', cat: 'veh', cost: 1800, cd: 90, veh: 'pershing', desc: 'Heavy tank, 90mm gun.' },
  ],
  axis: [
    { id: 'rifle', name: 'Grenadier Squad', cat: 'inf', cost: 270, cd: 12, units: ['leader', 'grenadier', 'rifleman', 'rifleman', 'rifleman', 'mg'], desc: 'Riflemen built around an MG 42; one Panzerfaust.' },
    { id: 'assault', name: 'Sturm Squad', cat: 'inf', cost: 310, cd: 18, units: ['leader', 'stormtroop', 'stormtroop', 'stormtroop', 'stormtroop'], desc: 'StG 44 assault rifles and grenades.' },
    { id: 'mg', name: 'MG 42 Team', cat: 'inf', cost: 220, cd: 14, units: ['mg', 'mgassist'], desc: 'The buzzsaw. Pins infantry flat.' },
    { id: 'at', name: 'Panzerschreck Team', cat: 'inf', cost: 280, cd: 16, units: ['at', 'atloader'], desc: 'Heavy rocket launcher. Penetrates most armour.' },
    { id: 'sniper', name: 'Scharfschutze', cat: 'inf', cost: 200, cd: 25, units: ['sniper'], desc: 'Hard to spot, sees far, kills with one shot.' },
    { id: 'eng', name: 'Pioniere', cat: 'inf', cost: 240, cd: 18, units: ['engineer', 'engineer', 'engineer', 'engineer'], desc: 'Repair vehicles, AT grenades.' },
    { id: 'medic', name: 'Sanitater', cat: 'inf', cost: 140, cd: 18, units: ['medic', 'medic'], desc: 'Patch up wounded men nearby.' },
    { id: 'mortar', name: 'Mortar Team', cat: 'inf', cost: 300, cd: 25, units: ['mortar', 'mgassist'], desc: '81mm indirect fire on anything your men can see.' },
    { id: 'officer', name: 'Offizier', cat: 'inf', cost: 160, cd: 40, units: ['officer'], desc: 'Steadies nearby troops and sees far.' },
    { id: 'kubel', name: 'Kubelwagen', cat: 'veh', cost: 210, cd: 15, veh: 'kubel', desc: 'Fast recon with an MG 34.' },
    { id: 'halftrack', name: 'Sd.Kfz. 251 + Squad', cat: 'veh', cost: 620, cd: 30, veh: 'sdkfz251', units: ['leader', 'grenadier', 'rifleman', 'rifleman', 'stormtroop', 'engineer'], desc: 'Armoured carrier, arrives loaded.' },
    { id: 'truck', name: 'Supply Truck', cat: 'veh', cost: 260, cd: 40, veh: 'opel', desc: 'Resupplies ammo to everything nearby.' },
    { id: 'atgun', name: '7.5cm Pak 40', cat: 'veh', cost: 480, cd: 30, veh: 'pak40', desc: 'Deadly anti-tank gun with crew.' },
    { id: 'luchs', name: 'Pz.II Luchs', cat: 'veh', cost: 520, cd: 30, veh: 'luchs', desc: 'Fast recon tank, 20mm autocannon.' },
    { id: 'pz4', name: 'Panzer IV H', cat: 'veh', cost: 1000, cd: 45, veh: 'pz4', desc: 'Workhorse medium tank.' },
    { id: 'stug', name: 'StuG III G', cat: 'veh', cost: 900, cd: 45, veh: 'stug', desc: 'Low assault gun, limited traverse.' },
    { id: 'panther', name: 'Panther G', cat: 'veh', cost: 1700, cd: 80, veh: 'panther', desc: 'Long 75mm and thick sloped front.' },
    { id: 'tiger', name: 'Tiger I', cat: 'veh', cost: 2000, cd: 100, veh: 'tiger', desc: 'The 88. Slow, heavy, terrifying.' },
  ],
};

const SUPPORT = [
  { id: 'arty', name: 'Artillery Barrage', cost: 650, cd: 90, desc: 'Ten 105mm shells on a point after a short delay.' },
  { id: 'smoke', name: 'Smoke Screen', cost: 220, cd: 45, desc: 'Blinds a line of sight for 40 seconds.' },
  { id: 'recon', name: 'Recon Flight', cost: 250, cd: 60, desc: 'A plane reveals a wide area for 25 seconds.' },
  { id: 'bomb', name: 'Dive Bomber', cost: 850, cd: 120, desc: 'Two heavy bombs on a target. Wrecks armour and buildings.' },
];

const FACTIONS = {
  allies: {
    name: 'U.S. Army', short: 'Allies',
    uniform: '#6e6b43', uniform2: '#5d5b37', helmet: '#4e5a2c', skin: '#d9ad86', webbing: '#9c8a5c', crewJacket: '#6b5233',
    hull: '#535a2e', hull2: '#464d25', insignia: 'star', color: '#6fa8ff', dark: '#2e5c9a',
  },
  axis: {
    name: 'Wehrmacht', short: 'Axis',
    uniform: '#5f6553', uniform2: '#4f5445', helmet: '#4d524a', skin: '#ddb08c', webbing: '#3a352c', crewJacket: '#1f2022',
    hull: '#a99a62', hull2: '#8e8150', insignia: 'cross', color: '#ff7a5c', dark: '#9a3a2a',
  },
};

const NAMES = {
  allies: {
    first: ['James', 'Robert', 'John', 'William', 'Charles', 'George', 'Frank', 'Joseph', 'Edward', 'Walter', 'Harold', 'Henry', 'Ray', 'Earl', 'Eugene', 'Thomas', 'Louis', 'Carl', 'Albert', 'Howard', 'Leon', 'Vernon', 'Dale', 'Stanley', 'Ernest', 'Tony', 'Sal', 'Leroy', 'Willard', 'Floyd'],
    last: ['Miller', 'Kowalski', 'Johnson', 'Murphy', 'Rossi', 'Baker', 'Sullivan', 'Dawson', 'Novak', 'Carter', 'Hughes', 'Price', 'Fletcher', 'Garcia', 'Hansen', 'Brennan', 'Walsh', 'Lindqvist', 'Moreau', 'Kaplan', 'Petrakis', 'Morgan', 'Reyes', 'Dombrowski', 'Tucker', 'Gallo', 'Ward', 'Hale', 'Schultz', 'Ortiz'],
    ranks: ['Pvt.', 'Pfc.', 'Cpl.', 'Sgt.', 'S/Sgt.', 'Lt.'],
  },
  axis: {
    first: ['Hans', 'Karl', 'Otto', 'Fritz', 'Heinz', 'Werner', 'Walter', 'Kurt', 'Gunther', 'Ernst', 'Josef', 'Herbert', 'Paul', 'Erich', 'Wilhelm', 'Rudolf', 'Franz', 'Helmut', 'Gerhard', 'Horst', 'Willi', 'Alfred', 'Bruno', 'Dieter', 'Emil', 'Max', 'Anton', 'Ludwig', 'Georg', 'Konrad'],
    last: ['Muller', 'Schmidt', 'Weber', 'Wagner', 'Becker', 'Hoffmann', 'Koch', 'Richter', 'Klein', 'Wolf', 'Neumann', 'Schwarz', 'Braun', 'Zimmermann', 'Kruger', 'Hartmann', 'Lange', 'Werner', 'Krause', 'Lehmann', 'Kohler', 'Maier', 'Frank', 'Berger', 'Vogel', 'Jung', 'Roth', 'Lorenz', 'Seidel', 'Bauer'],
    ranks: ['Schtz.', 'Gefr.', 'Uffz.', 'Fw.', 'Ofw.', 'Lt.'],
  },
};

const VILLAGE_NAMES = ['Saint-Aubin', 'Haut-Vallon', 'Les Moulins', 'Marcelet', 'Le Bosquet', 'Bellefontaine', 'Ste-Honorine', 'La Riviere', 'Cambremer', 'Vieux-Pont', 'Les Hayes', 'Tilly-Chapelle', 'Brouay', 'Rots', 'Gavrus'];

/* Battle-size presets. */
const BATTLE_SIZES = {
  skirmish: { name: 'Skirmish', pop: 70, startCP: 1400, income: 1.0, startSquads: 3, startVeh: 1, ally: false, aiPop: 70, mapScale: 0.8 },
  large:    { name: 'Large Battle', pop: 130, startCP: 2000, income: 1.8, startSquads: 5, startVeh: 2, ally: false, aiPop: 140, mapScale: 1.0 },
  massive:  { name: 'Massive Front', pop: 140, startCP: 2600, income: 2.5, startSquads: 6, startVeh: 3, ally: true, aiPop: 260, mapScale: 1.15 },
};

const DIFFICULTY = {
  recruit: { name: 'Recruit', aiIncome: 0.75, aiAcc: 0.8, aiThink: 1.3 },
  veteran: { name: 'Veteran', aiIncome: 1.0, aiAcc: 1.0, aiThink: 1.0 },
  elite:   { name: 'Elite', aiIncome: 1.3, aiAcc: 1.15, aiThink: 0.8 },
};
