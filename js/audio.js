// =====================================================================
//  Sound: synthesised with Web Audio (no sound files to license) plus
//  pre-rendered voice-over (public/audio/vo, see tools/voice/).
//
//    footsteps   per surface (paving, grass, road, stone, carpet, metal),
//                walk / run, landings; NPC steps are positional
//    effects     typing, lift chime / doors / ride hum, keypad beeps,
//                phone ringtone
//    ambience    campus (wind, birds, distant traffic), reception (room
//                tone, murmur, reverb), office (air conditioning)
//    voices      dialogue and NPC lines; phone calls get a telephone EQ
//
//  The AudioContext starts on the first click / key press (browser
//  autoplay rules). M mutes; the setting is remembered.
// =====================================================================
import { lineKey } from './lines.js';

const KEY = 'devlife.audio.v1';
const rand = (a, b) => a + Math.random() * (b - a);

// surface -> footstep recipe: noise band (Hz, Q), decay (s), heel thump (Hz, gain), level
const SURFACES = {
  paving: { f: 950, q: 0.9, decay: 0.075, thump: 78, tg: 0.55, gain: 0.55, type: 'bandpass' },
  road: { f: 700, q: 0.8, decay: 0.08, thump: 70, tg: 0.5, gain: 0.5, type: 'bandpass' },
  grass: { f: 2600, q: 0.6, decay: 0.14, thump: 60, tg: 0.25, gain: 0.45, type: 'bandpass', soft: true },
  stone: { f: 2300, q: 1.3, decay: 0.055, thump: 92, tg: 0.6, gain: 0.6, type: 'bandpass' },
  carpet: { f: 420, q: 0.7, decay: 0.09, thump: 58, tg: 0.4, gain: 0.42, type: 'lowpass' },
  metal: { f: 1500, q: 3.5, decay: 0.07, thump: 120, tg: 0.45, gain: 0.5, type: 'bandpass', ring: 330 },
};
const REVERB = { campus: 0.04, lobby: 0.32, office: 0.1, lift: 0.08 };

export class AudioEngine {
  constructor() {
    this.ctx = null;
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { /* private mode */ }
    this.muted = !!saved.muted;
    this.manifest = {};
    this.buffers = new Map();
    this.listener = { x: 0, y: 0, z: 0, rx: 1, rz: 0 };
    this.ambienceKind = null;
    this.layers = [];
    this.voices = new Set();
    this.stats = { steps: 0, voices: 0, typing: 0, dings: 0 };
    this.onMute = null;
  }

  // ------------------------------------------------------------ setup
  /** Create / resume the context (call from a user gesture). */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { this.ctx = new AC(); } catch { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.9;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp); comp.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.gain.value = 0.85; this.sfx.connect(this.master);
    this.voiceBus = c.createGain(); this.voiceBus.gain.value = 1.0; this.voiceBus.connect(this.master);
    this.amb = c.createGain(); this.amb.gain.value = 0.5; this.amb.connect(this.master);
    // shared reverb (generated impulse), fed by sends from steps and voices
    this.reverb = c.createConvolver(); this.reverb.buffer = this.impulse(2.2, 2.6);
    this.wet = c.createGain(); this.wet.gain.value = REVERB.campus;
    this.reverbIn = c.createGain(); this.reverbIn.connect(this.reverb); this.reverb.connect(this.wet); this.wet.connect(this.master);
    this.white = this.noise(2, false); this.brown = this.noise(4, true);
    this.loadManifest();
    if (this.ambienceKind) { const k = this.ambienceKind; this.ambienceKind = null; this.setAmbience(k); }
  }

  get ready() { return !!this.ctx && this.ctx.state === 'running'; }

  noise(seconds, brown) {
    const c = this.ctx, n = Math.floor(c.sampleRate * seconds), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
    return b;
  }

  impulse(seconds, decay) {
    const c = this.ctx, n = Math.floor(c.sampleRate * seconds), b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay); }
    return b;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.9, this.ctx.currentTime, 0.05);
    try { localStorage.setItem(KEY, JSON.stringify({ muted: this.muted })); } catch { /* ignore */ }
    this.onMute?.(this.muted);
    return this.muted;
  }

  /** Listener = camera position and its right vector (for panning). */
  setListener(camera) {
    const e = camera.matrixWorld.elements;
    this.listener.x = e[12]; this.listener.y = e[13]; this.listener.z = e[14];
    const l = Math.hypot(e[0], e[2]) || 1;
    this.listener.rx = e[0] / l; this.listener.rz = e[2] / l;
  }

  /** Output chain for a sound at `pos` (world) or centred: returns the input node, or null if inaudible. */
  out(bus, gain = 1, pos = null, maxDist = 25) {
    const c = this.ctx;
    let g = gain, pan = 0;
    if (pos) {
      const L = this.listener, dx = pos.x - L.x, dy = (pos.y ?? L.y) - L.y, dz = pos.z - L.z, d = Math.hypot(dx, dy, dz);
      if (d > maxDist) return null;
      g *= 1 / (1 + Math.pow(d / 4, 1.6));
      pan = d > 0.01 ? Math.max(-0.85, Math.min(0.85, (dx * L.rx + dz * L.rz) / d)) : 0;
    }
    const gn = c.createGain(); gn.gain.value = g;
    const p = c.createStereoPanner(); p.pan.value = pan;
    gn.connect(p); p.connect(bus);
    return gn;
  }

  // ------------------------------------------------------------ footsteps & effects
  /** One footstep. o = { run, pos, gain } */
  step(surface = 'paving', { run = false, pos = null, gain = 1 } = {}) {
    if (!this.ready) return;
    const S = SURFACES[surface] || SURFACES.paving, c = this.ctx, t = c.currentTime;
    const out = this.out(this.sfx, S.gain * gain * (run ? 1.5 : 1) * rand(0.8, 1.1), pos, 18);
    if (!out) return;
    this.stats.steps++;
    const send = c.createGain(); send.gain.value = 0.6; out.connect(send); send.connect(this.reverbIn);
    // scuff / contact noise
    const src = c.createBufferSource(); src.buffer = this.white;
    const f = c.createBiquadFilter(); f.type = S.type; f.frequency.value = S.f * rand(0.85, 1.15) * (run ? 1.1 : 1); f.Q.value = S.q;
    const env = c.createGain(); const dec = S.decay * (run ? 0.8 : 1) * rand(0.9, 1.15);
    env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(1, t + (S.soft ? 0.012 : 0.003)); env.gain.exponentialRampToValueAtTime(0.001, t + dec);
    src.connect(f); f.connect(env); env.connect(out);
    src.start(t, Math.random() * 1.5, dec + 0.05);
    // heel thump
    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(S.thump * 1.6, t); o.frequency.exponentialRampToValueAtTime(S.thump * 0.7, t + 0.07);
    const tg = c.createGain(); tg.gain.setValueAtTime(S.tg * (run ? 1.3 : 1), t); tg.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    o.connect(tg); tg.connect(out); o.start(t); o.stop(t + 0.1);
    if (S.ring) { const r = c.createOscillator(); r.frequency.value = S.ring * rand(0.95, 1.05); const rg = c.createGain(); rg.gain.setValueAtTime(0.08, t); rg.gain.exponentialRampToValueAtTime(0.001, t + 0.18); r.connect(rg); rg.connect(out); r.start(t); r.stop(t + 0.2); }
  }

  /** Landing after a jump. */
  land(surface, strength = 1) { this.step(surface, { run: true, gain: 1.2 * strength }); this.step(surface, { gain: 0.6 * strength }); }

  /** One key press on a laptop keyboard. */
  key(pos = null, gain = 1, space = false) {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime, out = this.out(this.sfx, 0.18 * gain * rand(0.7, 1.1), pos, 8);
    if (!out) return;
    this.stats.typing++;
    const src = c.createBufferSource(); src.buffer = this.white;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = space ? 1400 : rand(2600, 4200); f.Q.value = 1.4;
    const env = c.createGain(); env.gain.setValueAtTime(1, t); env.gain.exponentialRampToValueAtTime(0.001, t + (space ? 0.05 : 0.025));
    src.connect(f); f.connect(env); env.connect(out); src.start(t, Math.random(), 0.07);
  }

  /** Lift arrival chime. */
  ding(pos = null) {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime, out = this.out(this.sfx, 0.35, pos, 30);
    if (!out) return;
    this.stats.dings++;
    const send = c.createGain(); send.gain.value = 0.5; out.connect(send); send.connect(this.reverbIn);
    [[1318.5, 0], [1046.5, 0.32]].forEach(([fr, dt]) => {
      for (const [mult, g] of [[1, 1], [2.01, 0.25], [3.02, 0.08]]) {
        const o = c.createOscillator(); o.frequency.value = fr * mult;
        const e = c.createGain(); e.gain.setValueAtTime(0, t + dt); e.gain.linearRampToValueAtTime(g, t + dt + 0.01); e.gain.exponentialRampToValueAtTime(0.001, t + dt + 1.3);
        o.connect(e); e.connect(out); o.start(t + dt); o.stop(t + dt + 1.35);
      }
    });
  }

  /** Lift doors sliding (open or close). */
  door(pos = null) {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime, out = this.out(this.sfx, 0.3, pos, 20);
    if (!out) return;
    const src = c.createBufferSource(); src.buffer = this.brown; src.loop = true;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(260, t); f.frequency.linearRampToValueAtTime(700, t + 0.6); f.frequency.linearRampToValueAtTime(300, t + 1.1);
    const e = c.createGain(); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.9, t + 0.15); e.gain.setValueAtTime(0.9, t + 0.9); e.gain.linearRampToValueAtTime(0, t + 1.15);
    src.connect(f); f.connect(e); e.connect(out); src.start(t); src.stop(t + 1.2);
    const thud = c.createOscillator(); thud.frequency.value = 70; const tg = c.createGain(); tg.gain.setValueAtTime(0, t + 1.05); tg.gain.linearRampToValueAtTime(0.3, t + 1.08); tg.gain.exponentialRampToValueAtTime(0.001, t + 1.25);
    thud.connect(tg); tg.connect(out); thud.start(t + 1); thud.stop(t + 1.3);
  }

  /** Low hum while riding a lift. */
  rideHum(on) {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime;
    if (on && !this.hum) {
      const src = c.createBufferSource(); src.buffer = this.brown; src.loop = true;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 180;
      const o = c.createOscillator(); o.frequency.value = 52;
      const og = c.createGain(); og.gain.value = 0.15;
      const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.35, t + 0.8);
      src.connect(f); f.connect(g); o.connect(og); og.connect(g); g.connect(this.sfx); src.start(); o.start();
      this.hum = { src, o, g };
    } else if (!on && this.hum) {
      const h = this.hum; this.hum = null;
      h.g.gain.setTargetAtTime(0, t, 0.25); h.src.stop(t + 1.2); h.o.stop(t + 1.2);
    }
  }

  /** Short UI beep (keypad). */
  beep(freq = 1180) {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = 'square'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    o.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + 0.08);
  }

  /** Phone ringtone: "ring-ring … ring-ring" until stopRing(). */
  ring() {
    if (!this.ready || this.ringNodes) return;
    const c = this.ctx, g = c.createGain(); g.gain.value = 0; g.connect(this.sfx);
    const o1 = c.createOscillator(), o2 = c.createOscillator();
    o1.frequency.value = 880; o2.frequency.value = 1320; o1.connect(g); o2.connect(g); o1.start(); o2.start();
    const t0 = c.currentTime;
    for (let k = 0; k < 30; k++) { const t = t0 + k * 2; for (const s of [0, 0.4]) { g.gain.setValueAtTime(0.09, t + s); g.gain.setValueAtTime(0, t + s + 0.28); } }
    this.ringNodes = [o1, o2, g];
  }

  stopRing() {
    if (!this.ringNodes) return;
    try { this.ringNodes[0].stop(); this.ringNodes[1].stop(); this.ringNodes[2].disconnect(); } catch { /* stopped */ }
    this.ringNodes = null;
  }

  // ------------------------------------------------------------ ambience
  /** Crossfade the background: 'campus' | 'lobby' | 'office' | 'lift'. */
  setAmbience(kind) {
    if (kind === this.ambienceKind) return;
    this.ambienceKind = kind;
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    this.wet.gain.setTargetAtTime(REVERB[kind] ?? 0.05, t, 0.4);
    for (const L of this.layers) { L.g.gain.setTargetAtTime(0, t, 0.5); for (const s of L.srcs) try { s.stop(t + 3); } catch { /* ignore */ } }
    this.layers = [];
    const layer = (buffer, type, freq, q, level, lfo = 0) => {
      const src = c.createBufferSource(); src.buffer = buffer; src.loop = true; src.loopStart = Math.random();
      const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + 2);
      src.connect(f); f.connect(g); g.connect(this.amb); src.start(t, Math.random() * 2);
      const srcs = [src];
      if (lfo) { const o = c.createOscillator(); o.frequency.value = lfo; const og = c.createGain(); og.gain.value = level * 0.6; o.connect(og); og.connect(g.gain); o.start(); srcs.push(o); }
      this.layers.push({ g, srcs });
    };
    if (kind === 'campus') {
      layer(this.brown, 'lowpass', 380, 0.5, 0.35, 0.07);     // wind
      layer(this.brown, 'lowpass', 160, 0.7, 0.25);           // distant traffic rumble
    } else if (kind === 'lobby') {
      layer(this.brown, 'lowpass', 300, 0.6, 0.25);           // room tone
      layer(this.white, 'bandpass', 520, 1.2, 0.05, 0.23);    // murmur of voices
    } else if (kind === 'office') {
      layer(this.brown, 'lowpass', 200, 0.6, 0.32);           // air conditioning
      layer(this.white, 'highpass', 6000, 0.5, 0.012);        // vent hiss
    } else if (kind === 'lift') {
      layer(this.brown, 'lowpass', 220, 0.6, 0.2);
    }
    this.nextBird = 1;
    this.nextOfficeKeys = 3;
  }

  /** Occasional ambience events (birds, distant typing). */
  update(dt) {
    if (!this.ready) return;
    if (this.ambienceKind === 'campus' && (this.nextBird -= dt) <= 0) { this.nextBird = rand(2, 7); this.birds(); }
    if (this.ambienceKind === 'office' && (this.nextOfficeKeys -= dt) <= 0) {
      this.nextOfficeKeys = rand(4, 10);
      const n = 5 + (Math.random() * 12 | 0);
      for (let i = 0; i < n; i++) setTimeout(() => this.key(null, 0.12), i * rand(80, 150));
    }
  }

  birds() {
    const c = this.ctx, t0 = c.currentTime, pan = rand(-0.8, 0.8), n = 2 + (Math.random() * 4 | 0), base = rand(2400, 3600);
    const p = c.createStereoPanner(); p.pan.value = pan; p.connect(this.amb);
    for (let i = 0; i < n; i++) {
      const t = t0 + i * rand(0.09, 0.16), o = c.createOscillator(), g = c.createGain();
      o.frequency.setValueAtTime(base * rand(0.9, 1.1), t); o.frequency.exponentialRampToValueAtTime(base * rand(1.2, 1.5), t + 0.06);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      o.connect(g); g.connect(p); o.start(t); o.stop(t + 0.1);
    }
  }

  // ------------------------------------------------------------ voices
  async loadManifest() {
    try { const r = await fetch('./public/audio/vo/manifest.json'); if (r.ok) this.manifest = await r.json(); } catch { /* no voice-over */ }
  }

  /** Length (s) of a recorded line, or null if there is no recording. */
  duration(voice, text) { return voice ? this.manifest[lineKey(voice, text)] ?? null : null; }

  buffer(key) {
    if (!this.buffers.has(key)) {
      this.buffers.set(key, fetch(`./public/audio/vo/${key}.ogg`).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
        .then((b) => this.ctx.decodeAudioData(b)).catch(() => null));
    }
    return this.buffers.get(key);
  }

  /** Warm the cache for lines that will be needed soon. */
  preload(voice, texts) { if (this.ctx) for (const t of texts) { const k = lineKey(voice, t); if (k in this.manifest) this.buffer(k); } }

  /**
   * Speak a recorded line. Returns { duration, done (Promise), stop() } or
   * null when there is no recording or no audio.
   * @param {object} o { phone: telephone EQ, pos: world position (NPC), gain }
   */
  speak(voice, text, { phone = false, pos = null, gain = 1 } = {}) {
    if (!this.ctx || !voice) return null;
    const key = lineKey(voice, text), duration = this.manifest[key];
    if (duration == null) return null;
    let src = null, stopped = false, resolve;
    const done = new Promise((r) => { resolve = r; });
    const h = { duration, done, stop: () => { stopped = true; try { src?.stop(); } catch { /* not started */ } this.voices.delete(h); resolve(); } };
    this.voices.add(h);
    this.stats.voices++;
    this.buffer(key).then((buf) => {
      if (stopped || !buf) { resolve(); this.voices.delete(h); return; }
      const c = this.ctx, out = this.out(this.voiceBus, gain * (phone ? 1.1 : 1), pos, 22);
      if (!out) { resolve(); this.voices.delete(h); return; }
      src = c.createBufferSource(); src.buffer = buf;
      let node = src;
      if (phone) {   // small speaker, narrow band
        const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 450;
        const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200;
        const pk = c.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 1700; pk.gain.value = 5; pk.Q.value = 1;
        node.connect(hp); hp.connect(lp); lp.connect(pk); node = pk;
      } else if (pos) {
        const send = c.createGain(); send.gain.value = 0.35; out.connect(send); send.connect(this.reverbIn);
      }
      node.connect(out);
      src.onended = () => { this.voices.delete(h); resolve(); };
      // duck the ambience under speech
      this.amb.gain.setTargetAtTime(0.28, c.currentTime, 0.1);
      done.then(() => { if (!this.voices.size) this.amb.gain.setTargetAtTime(0.5, this.ctx.currentTime, 0.4); });
      src.start();
    });
    return h;
  }

  stopVoices() { for (const h of [...this.voices]) h.stop(); }
}

export const audio = new AudioEngine();

/**
 * Footstep detector: watches the ankle bones and reports a heel strike when
 * a foot comes down (it rose above `up` and drops below `down`, metres above
 * the feet's ground). Measured on the rig: planted ankle ≈ 0.11 m, swing
 * peak 0.3 m (walk) / 0.6 m (run).
 */
export class FootSteps {
  constructor(model, { up = 0.17, down = 0.135 } = {}) {
    this.feet = ['LeftFoot', 'RightFoot'].map((n) => model.getObjectByName(n)).filter(Boolean);
    this.armed = this.feet.map(() => false);
    this.up = up; this.down = down;
    this._e = null;
  }

  /** Returns the number of heel strikes this frame (0, 1 or 2). groundY = feet level. */
  update(groundY) {
    let hits = 0;
    for (let i = 0; i < this.feet.length; i++) {
      const e = this.feet[i].matrixWorld.elements, y = e[13] - groundY;
      if (y > this.up) this.armed[i] = true;
      else if (this.armed[i] && y < this.down) { this.armed[i] = false; hits++; }
    }
    return hits;
  }
}
