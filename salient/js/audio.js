'use strict';
/*
 * audio.js — every sound is synthesised with WebAudio, so there are no files to
 * load. Sounds are placed in the world: volume falls off with distance from the
 * camera, distant ones are muffled, and they pan left/right with screen position.
 */

const Sfx = {
  ctx: null,
  master: null,
  muted: false,
  volume: 0.6,
  white: null,
  brown: null,
  budget: 0,
  engineGain: null,
  engineOsc: null,
  engineFilter: null,
  windGain: null,

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.knee.value = 20; comp.ratio.value = 6;
    comp.attack.value = 0.003; comp.release.value = 0.25;
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(comp); comp.connect(ctx.destination);

    const len = ctx.sampleRate * 2;
    this.white = ctx.createBuffer(1, len, ctx.sampleRate);
    const w = this.white.getChannelData(0);
    for (let i = 0; i < len; i++) w[i] = Math.random() * 2 - 1;
    this.brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const b = this.brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }

    // Continuous engine rumble, driven by how many vehicles move near the camera.
    this.engineOsc = ctx.createOscillator(); this.engineOsc.type = 'sawtooth'; this.engineOsc.frequency.value = 38;
    const eo2 = ctx.createOscillator(); eo2.type = 'square'; eo2.frequency.value = 19.3;
    this.engineFilter = ctx.createBiquadFilter(); this.engineFilter.type = 'lowpass'; this.engineFilter.frequency.value = 180;
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
    const eg2 = ctx.createGain(); eg2.gain.value = 0.5;
    this.engineOsc.connect(this.engineFilter); eo2.connect(eg2); eg2.connect(this.engineFilter);
    const eNoise = ctx.createBufferSource(); eNoise.buffer = this.brown; eNoise.loop = true;
    const eng = ctx.createGain(); eng.gain.value = 0.6; eNoise.connect(eng); eng.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain); this.engineGain.connect(this.master);
    this.engineOsc.start(); eo2.start(); eNoise.start();

    // Wind bed.
    const wind = ctx.createBufferSource(); wind.buffer = this.brown; wind.loop = true;
    const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 400; wf.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0.05;
    wind.connect(wf); wf.connect(this.windGain); this.windGain.connect(this.master);
    wind.start();
  },

  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : this.volume; },

  // Work out gain, pan and muffling for a sound at world (x, y).
  place(x, y, loud) {
    if (!this.ctx || this.muted || !window.G || !G.cam) return null;
    const cam = G.cam;
    const d = Math.hypot(x - cam.x, y - cam.y);
    const hear = 700 / Math.max(0.35, Math.min(cam.zoom, 1.4));
    let g = loud / (1 + (d / hear) * (d / hear));
    if (g < 0.008) return null;
    const pan = U.clamp((x - cam.x) * cam.zoom / (innerWidth * 0.6), -0.9, 0.9);
    const lp = U.clamp(16000 / (1 + d / 900), 500, 16000);
    return { g, pan, lp };
  },

  // Build the shared output chain for one sound.
  out(p, t) {
    const ctx = this.ctx;
    const gain = ctx.createGain();
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = p.lp;
    let tail = gain;
    gain.connect(lp); tail = lp;
    if (ctx.createStereoPanner) { const pn = ctx.createStereoPanner(); pn.pan.value = p.pan; lp.connect(pn); pn.connect(this.master); }
    else lp.connect(this.master);
    return gain;
  },

  noise(dest, t, dur, type, freq, q, vol, decay, brown) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = brown ? this.brown : this.white;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + decay);
    src.connect(f); f.connect(g); g.connect(dest);
    src.start(t, Math.random() * 1.5, dur);
    return f;
  },

  tone(dest, t, type, f0, f1, dur, vol) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + 0.05);
  },

  play(kind, x, y, vol = 1) {
    if (!this.ctx || this.muted) return;
    // Cap how many voices start per frame so a big firefight doesn't choke the mixer.
    if (this.budget <= 0 && kind !== 'explosion' && kind !== 'cannon') return;
    const loud = { rifle: 0.5, smg: 0.35, mg: 0.38, pistol: 0.25, sniper: 0.6, cannon: 1.1, explosion: 1.3, bigboom: 1.8,
      ricochet: 0.22, rocket: 0.5, whistle: 0.5, grenade: 0.9, mortar: 0.5, click: 0.15, autocannon: 0.6,
      metal: 0.4, crush: 0.4, plane: 0.7, thud: 0.3, shout: 0.2, flare: 0.3 }[kind] || 0.4;
    const p = this.place(x, y, loud * vol);
    if (!p) return;
    this.budget--;
    const t = this.ctx.currentTime + 0.005;
    const o = this.out(p, t);
    o.gain.value = p.g;
    switch (kind) {
      case 'rifle':
      case 'sniper':
        this.noise(o, t, 0.3, 'bandpass', 1400, 0.8, 1.0, 0.11);
        this.noise(o, t, 0.7, 'lowpass', 600, 0.7, 0.5, 0.5, true);
        this.tone(o, t, 'sine', 150, 50, 0.12, 0.7);
        break;
      case 'smg':
      case 'pistol':
        this.noise(o, t, 0.15, 'bandpass', 1900, 0.9, 0.9, 0.06);
        this.tone(o, t, 'sine', 180, 70, 0.06, 0.4);
        break;
      case 'mg':
        this.noise(o, t, 0.15, 'bandpass', 1200, 0.8, 1.0, 0.07);
        this.tone(o, t, 'sine', 120, 50, 0.07, 0.6);
        break;
      case 'autocannon':
        this.noise(o, t, 0.3, 'bandpass', 700, 0.7, 1.0, 0.15);
        this.tone(o, t, 'sine', 110, 40, 0.18, 0.9);
        break;
      case 'cannon':
        this.noise(o, t, 0.25, 'highpass', 1500, 0.5, 0.9, 0.08);
        this.noise(o, t, 1.6, 'lowpass', 350, 0.8, 1.3, 1.3, true);
        this.tone(o, t, 'sine', 90, 28, 0.6, 1.2);
        break;
      case 'explosion':
      case 'grenade':
      case 'mortar':
        this.noise(o, t, 0.2, 'highpass', 1200, 0.5, 0.6, 0.12);
        this.noise(o, t, 2.0, 'lowpass', 280, 0.9, 1.4, 1.6, true);
        this.tone(o, t, 'sine', 70, 22, 0.9, 1.4);
        break;
      case 'bigboom':
        this.noise(o, t, 0.3, 'highpass', 900, 0.5, 0.8, 0.2);
        this.noise(o, t, 2.5, 'lowpass', 200, 0.9, 1.8, 2.4, true);
        this.tone(o, t, 'sine', 55, 18, 1.5, 1.8);
        break;
      case 'ricochet':
        this.tone(o, t, 'sine', 2600 + Math.random() * 1500, 900, 0.3, 0.35);
        this.noise(o, t, 0.06, 'highpass', 3000, 0.5, 0.4, 0.05);
        break;
      case 'metal':
        this.tone(o, t, 'triangle', 420, 380, 0.4, 0.6);
        this.tone(o, t, 'square', 1300, 1100, 0.15, 0.15);
        this.noise(o, t, 0.1, 'bandpass', 2500, 2, 0.6, 0.08);
        break;
      case 'rocket':
        { const f = this.noise(o, t, 0.9, 'bandpass', 600, 1.5, 0.9, 0.8);
          f.frequency.exponentialRampToValueAtTime(2400, t + 0.8); }
        break;
      case 'whistle':
        this.tone(o, t, 'sine', 1700, 500, 1.3, 0.35);
        break;
      case 'click':
        this.tone(o, t, 'square', 1800, 1600, 0.025, 0.3);
        this.tone(o, t + 0.09, 'square', 1400, 1300, 0.03, 0.3);
        break;
      case 'crush':
        this.noise(o, t, 0.5, 'bandpass', 500, 1.2, 1.0, 0.4);
        this.noise(o, t + 0.05, 0.3, 'highpass', 2000, 0.6, 0.5, 0.2);
        break;
      case 'thud':
        this.tone(o, t, 'sine', 120, 50, 0.15, 0.7);
        break;
      case 'plane':
        { const os = this.ctx.createOscillator(); os.type = 'sawtooth';
          os.frequency.setValueAtTime(95, t); os.frequency.linearRampToValueAtTime(70, t + 4);
          const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(0.5, t + 1.6); g.gain.exponentialRampToValueAtTime(0.0005, t + 4.5);
          const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500;
          os.connect(f); f.connect(g); g.connect(o); os.start(t); os.stop(t + 4.6); }
        break;
      case 'flare':
        this.noise(o, t, 0.4, 'bandpass', 3000, 1, 0.4, 0.35);
        break;
      default:
        this.noise(o, t, 0.1, 'bandpass', 1000, 1, 0.5, 0.08);
    }
  },

  // Called once a frame.
  frame(engineLevel, battleIntensity) {
    if (!this.ctx) return;
    this.budget = 7;
    const t = this.ctx.currentTime;
    if (this.engineGain) {
      this.engineGain.gain.setTargetAtTime(this.muted ? 0 : Math.min(0.5, engineLevel * 0.12), t, 0.3);
      this.engineOsc.frequency.setTargetAtTime(34 + Math.min(20, engineLevel * 3), t, 0.5);
    }
    // A distant front: low rumbles that are heard but not seen.
    if (!this.muted && Math.random() < 0.004 + battleIntensity * 0.01) {
      const o = this.out({ g: 0.08 + Math.random() * 0.1, pan: Math.random() * 1.6 - 0.8, lp: 300 }, t);
      o.gain.value = 0.15 + Math.random() * 0.15;
      this.noise(o, t, 2.5, 'lowpass', 160, 0.8, 1.0, 2.2, true);
    }
  },
};
