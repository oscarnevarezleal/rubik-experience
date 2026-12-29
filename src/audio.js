// All sound is synthesised, so there are no files to load.
const ROOT = { stars: 55, dawn: 82.4, garden: 73.4, rain: 65.4, atlas: 61.7, orb: 49, chimes: 73.4, camp: 65.4, endless: 46.2, glow: 43.7, lattice: 41.2, exit: 65.4 };
const CHORD = { dawn: [1, 1.5, 2.52], garden: [1, 1.5, 2.25], camp: [1, 1.5, 2.38], exit: [1, 1.5, 2.52], lattice: [1, 1.06, 1.41], glow: [1, 1.19, 1.5] };

export class Sound {
  constructor() { this.muted = false; }

  // Browsers only allow this from a tap or a key press.
  start() {
    if (this.ctx) return this.ctx.resume();
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const c = this.ctx = new Ctx();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.8; this.master.connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    this.noise.getChannelData(0).forEach((_, i, a) => { a[i] = Math.random() * 2 - 1; });
    const ir = c.createBuffer(2, c.sampleRate * 3.2, c.sampleRate);
    for (const ch of [0, 1]) ir.getChannelData(ch).forEach((_, i, a) => { a[i] = (Math.random() * 2 - 1) * (1 - i / a.length) ** 3; });
    this.reverb = c.createConvolver(); this.reverb.buffer = ir;
    const wet = c.createGain(); wet.gain.value = 0.55; this.reverb.connect(wet).connect(this.master);
    this.out = c.createGain(); this.out.connect(this.master); this.out.connect(this.reverb);

    const low = c.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 420;
    const g = c.createGain(); g.gain.value = 0; g.gain.linearRampToValueAtTime(0.16, c.currentTime + 5);
    low.connect(g).connect(this.out);
    this.pad = [0, 1, 2, 3, 4, 5].map((i) => {
      const o = c.createOscillator(); o.type = i < 3 ? 'sawtooth' : 'triangle'; o.detune.value = i < 3 ? -7 : 7;
      const v = c.createGain(); v.gain.value = 0.22; o.connect(v).connect(low); o.start(); return o;
    });
    const rs = c.createBufferSource(); rs.buffer = this.noise; rs.loop = true;
    const rl = c.createBiquadFilter(); rl.type = 'lowpass'; rl.frequency.value = 90;
    this.rumbleGain = c.createGain(); this.rumbleGain.gain.value = 0;
    rs.connect(rl).connect(this.rumbleGain).connect(this.out); rs.start();
    this.mood(this.kind ?? 'plain');
  }

  mute(on) { this.muted = on; this.master?.gain.setTargetAtTime(on ? 0 : 0.8, this.ctx.currentTime, 0.05); }

  mood(kind) {
    this.kind = kind;
    if (!this.ctx) return;
    const f = ROOT[kind] ?? 55, chord = CHORD[kind] ?? [1, 1.5, 2];
    this.pad.forEach((o, i) => o.frequency.setTargetAtTime(f * chord[i % 3], this.ctx.currentTime, 0.7));
  }

  rumble(v) { this.rumbleGain?.gain.setTargetAtTime(v * 1.6, this.ctx.currentTime, 0.4); }

  tone(f, { type = 'sine', gain = 0.2, attack = 0.005, decay = 0.5, at = 0, to = f, pan = 0, cut = 0 } = {}) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + decay);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    this.route(o.connect(g), pan, cut); o.start(t); o.stop(t + attack + decay + 0.05);
  }

  hiss({ freq = 800, q = 1, gain = 0.2, decay = 0.4, attack = 0.01, at = 0, pan = 0, cut = 0 } = {}) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    this.route(s.connect(f).connect(g), pan, cut); s.start(t, Math.random()); s.stop(t + attack + decay + 0.05);
  }

  route(node, pan, cut) {
    if (cut) { const l = this.ctx.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = cut; node = node.connect(l); }
    if (pan && this.ctx.createStereoPanner) { const p = this.ctx.createStereoPanner(); p.pan.value = pan; node = node.connect(p); }
    node.connect(this.out);
  }

  // where: { pan -1..1, near 0..1 }
  knock({ pan = 0, near = 1 } = {}, times = 2) {
    const cut = 300 + near * 1700;
    for (let i = 0; i < times; i++) {
      this.tone(150, { to: 62, gain: 0.25 + near * 0.65, decay: 0.16, at: i * 0.34, pan, cut });
      this.hiss({ freq: 420, gain: 0.15 + near * 0.35, decay: 0.07, at: i * 0.34, pan, cut });
    }
  }
  step(where = {}, gain = 0.09) { this.hiss({ freq: 260 + Math.random() * 90, gain, decay: 0.08, ...where }); }
  door() { this.hiss({ freq: 1500, gain: 0.12, attack: 0.12, decay: 0.5 }); this.tone(74, { to: 48, gain: 0.35, decay: 0.45 }); }
  chime(n) { const f = 392 * 2 ** (n / 12); this.tone(f, { gain: 0.13, decay: 2.6 }); this.tone(f * 2.76, { gain: 0.04, decay: 1.3 }); }
  meet() { [0, 4, 7, 11, 14, 19].forEach((n, i) => this.tone(196 * 2 ** (n / 12), { gain: 0.12, attack: 0.3, decay: 4, at: i * 0.22 })); }
  shy() { [14, 7].forEach((n, i) => this.tone(196 * 2 ** (n / 12), { gain: 0.07, attack: 0.08, decay: 1.6, at: i * 0.16 })); }
  zap() { this.hiss({ freq: 2600, gain: 0.5, decay: 1.2 }); this.tone(900, { type: 'sawtooth', to: 50, gain: 0.2, decay: 0.9 }); }
}
