// An original, procedurally generated piano score for the post-game film.
//
// Nothing here is sampled or transcribed: the harmony is a hand-written progression in E♭ major
// and the melody is composed at run time by a seeded generator (so it plays the same every time).
//
// The "reel" section (the fast-cut montage near the end of the film) lifts into an energetic,
// still original groove in the same key and tempo: a double-time four-on-the-floor kick, claps,
// off-beat hats, a pumping bass, syncopated chord plucks and a piano hook over vi-IV-I-V. It drops
// back to soft piano when the reel ends.
//
//   createScore(ctx, out)  -> { start, setSection, enterReel, clock, hush, duck, finale, fadeOut, stop, setVolume }
//   renderOffline(seconds) -> AudioBuffer (used to test that the score is audible and never clips)
//   TEMPO                  -> { bpm, beat, bar }  (the beat clock the film's reel cuts on)
//
// Graph:  notes -> barGain -> pianoBus -> tone LP -> dry ─┐
//                                     └-> convolver -> wet ┤-> duck -> master -> comp -> out
//         pad   -> padBus ---------------------------------┘
//         drums/bass/plucks -> reelBus -> dry (+ a little reverb) ┘

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function mulberry32(a) {
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ── harmony ─────────────────────────────────────────────────────────────────
// Pitch classes relative to E♭ (0 = E♭, 2 = F, 4 = G, 5 = A♭, 7 = B♭, 9 = C, 11 = D, 8 = C♭, 10 = D♭)
const KEY = 63; // E♭4
const CH = {
  I:     { bass: 0, tones: [0, 4, 7, 2] },        // E♭ add9
  I_3:   { bass: 4, tones: [0, 4, 7, 11] },       // E♭maj7 / G
  iii7:  { bass: 4, tones: [4, 7, 11, 2] },       // Gm7
  vi7:   { bass: 9, tones: [9, 0, 4, 7] },        // Cm7
  IV7:   { bass: 5, tones: [5, 9, 0, 4] },        // A♭maj7
  IV9:   { bass: 5, tones: [5, 9, 0, 7] },        // A♭ add9
  ii9:   { bass: 2, tones: [2, 5, 9, 0, 4] },     // Fm9
  Vsus:  { bass: 7, tones: [7, 0, 2, 5] },        // B♭7sus4
  IVoV:  { bass: 7, tones: [5, 9, 0, 4] },        // A♭maj7 / B♭ (the soft "almost home")
  bVII:  { bass: 10, tones: [10, 2, 5, 0] },      // D♭ add9 (borrowed lift)
  iv6:   { bass: 5, tones: [5, 8, 0, 2] },        // A♭m6 (minor plagal: the bittersweet one)
};
const PROG = {
  intro:   ['I', 'iii7', 'IV9', 'ii9', 'I_3', 'vi7', 'IV7', 'Vsus'],
  friends: ['IV7', 'IVoV', 'iii7', 'vi7', 'ii9', 'bVII', 'IV7', 'Vsus'],
  moments: ['I', 'I_3', 'IV9', 'vi7', 'ii9', 'iii7', 'IV7', 'IVoV'],
  depart:  ['vi7', 'IV9', 'I_3', 'Vsus', 'vi7', 'bVII', 'ii9', 'IVoV'],
  rush:    ['I', 'IV9', 'vi7', 'Vsus', 'I_3', 'IV7', 'ii9', 'bVII'],
};
// the reel groove: Cm7 - A♭maj7 - E♭ - B♭sus, one chord per bar
const REEL_PROG = ['vi7', 'IV7', 'I', 'Vsus'];
// how busy / loud each part of the film is (0..1)
const INTENSITY = { opening: 0.12, rush: 0.62, intro: 0.32, friends: 0.82, moments: 0.55, depart: 0.38, final: 0.5 };
const MAJOR = [0, 2, 4, 5, 7, 9, 11];

const BPM = 64, BEAT = 60 / BPM, BAR = BEAT * 4;
export const TEMPO = { bpm: BPM, beat: BEAT, bar: BAR };

// Melody rhythms in beats: [start, length]. Phrases are built as call (2 bars) + varied answer (2 bars).
const RHYTHMS = [
  [[0, 1.5], [1.5, 0.5], [2, 2]],
  [[0.5, 1], [1.5, 1], [2.5, 1.5]],
  [[0, 3], [3, 1]],
  [[0, 1], [1, 1], [2, 2]],
  [[1, 1.5], [2.5, 0.5], [3, 1]],
  [[0, 4]],
];

// ── instruments ─────────────────────────────────────────────────────────────
// Soft piano: two slightly detuned "strings" + a few gently inharmonic partials, fast attack,
// two-stage decay, and a lowpass that closes as the note rings (hammer brightness fading).
function piano(ctx, out, t, midi, vel, dur) {
  const f = mtof(midi);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.4;
  lp.frequency.setValueAtTime(Math.min(11000, 900 + vel * 5200 + f * 2), t);
  lp.frequency.setTargetAtTime(Math.max(420, f * 2.4), t + 0.01, 0.45);
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t);
  const peak = vel * 0.13;
  const tc = clamp(2.6 - (midi - 50) * 0.05, 0.55, 3.4); // low notes ring longer
  g.gain.linearRampToValueAtTime(peak, t + 0.008);
  g.gain.setTargetAtTime(peak * 0.42, t + 0.009, 0.11);
  g.gain.setTargetAtTime(0, t + 0.3, tc);
  const rel = Math.max(t + dur, t + 0.32);
  g.gain.setTargetAtTime(0, rel, 0.28); // damper
  const end = rel + 1.6;
  const B = 0.00035; // inharmonicity
  const parts = [[1, 1, -3], [1, 0.6, 4], [2, 0.32, 0], [3, 0.12, 0], [4, 0.06, 0], [6, 0.02, 0]];
  for (const [n, a, cents] of parts) {
    const pf = f * n * Math.sqrt(1 + B * n * n);
    if (pf > 16000) continue;
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = pf; o.detune.value = cents;
    const pg = ctx.createGain(); pg.gain.value = a;
    o.connect(pg); pg.connect(lp); o.start(t); o.stop(end);
  }
  lp.connect(g); g.connect(out);
}

// Warm pad: detuned triangles (+ a whisper of saw) through a slow lowpass, long attack and release.
function pad(ctx, out, t, midis, dur, level, cutoff) {
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.7;
  lp.frequency.setValueAtTime(cutoff * 0.6, t); lp.frequency.linearRampToValueAtTime(cutoff, t + dur * 0.6);
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(level, t + Math.min(1.6, dur * 0.4));
  g.gain.setValueAtTime(level, t + dur);
  g.gain.linearRampToValueAtTime(0, t + dur + 1.8);
  for (const m of midis) {
    for (const [type, d, a] of [['triangle', -7, 1.4], ['triangle', 6, 1.4], ['sawtooth', 0, 0.35]]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = mtof(m); o.detune.value = d;
      const og = ctx.createGain(); og.gain.value = a;
      o.connect(og); og.connect(lp); o.start(t); o.stop(t + dur + 1.9);
    }
  }
  lp.connect(g); g.connect(out);
}

// ── reel instruments (all synthesized) ──────────────────────────────────────
function noiseBuffer(ctx) {
  const len = Math.floor(ctx.sampleRate * 1.2), b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
  const r = mulberry32(9);
  for (let i = 0; i < len; i++) d[i] = r() * 2 - 1;
  return b;
}
function noiseHit(ctx, out, noise, t, { type = 'highpass', freq = 8000, q = 0.7, level = 0.1, decay = 0.05, len = 0.3, offset = 0 }) {
  const src = ctx.createBufferSource(); src.buffer = noise;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + 0.002);
  g.gain.setTargetAtTime(0, t + 0.004, decay);
  src.connect(f); f.connect(g); g.connect(out);
  src.start(t, Math.abs(offset) % 0.7); src.stop(t + len);
}
function drum(ctx, out, noise, t, kind, v) {
  if (kind === 'kick') {
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.11);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5 * v, t + 0.003);
    g.gain.setTargetAtTime(0, t + 0.02, 0.11);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.6);
    noiseHit(ctx, out, noise, t, { freq: 3000, level: 0.05 * v, decay: 0.006, len: 0.04 }); // beater click
  } else if (kind === 'clap') {
    for (const [dt, l] of [[0, 0.5], [0.011, 0.6], [0.022, 1]]) noiseHit(ctx, out, noise, t + dt, { type: 'bandpass', freq: 1450, q: 0.9, level: 0.2 * v * l, decay: dt < 0.02 ? 0.007 : 0.07, len: 0.4, offset: t * 0.37 + dt });
  } else if (kind === 'snare') {
    noiseHit(ctx, out, noise, t, { type: 'bandpass', freq: 2200, q: 0.6, level: 0.13 * v, decay: 0.05, len: 0.3, offset: t * 0.53 });
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(230, t); o.frequency.exponentialRampToValueAtTime(160, t + 0.06);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.07 * v, t); g.gain.setTargetAtTime(0, t + 0.005, 0.03);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.25);
  } else if (kind === 'hat') {
    noiseHit(ctx, out, noise, t, { freq: 7800, level: 0.045 * v, decay: 0.018, len: 0.12, offset: t * 0.71 });
  } else if (kind === 'ohat') {
    noiseHit(ctx, out, noise, t, { freq: 6800, level: 0.05 * v, decay: 0.07, len: 0.4, offset: t * 0.29 });
  } else if (kind === 'crash') {
    noiseHit(ctx, out, noise, t, { freq: 4200, q: 0.4, level: 0.07 * v, decay: 0.55, len: 2.4, offset: 0.1 });
  }
}
// a filtered-noise swell that lands on the drop
function riser(ctx, out, noise, t0, t1) {
  const len = t1 - t0; if (len < 0.25) return;
  const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.6;
  f.frequency.setValueAtTime(350, t0); f.frequency.exponentialRampToValueAtTime(7000, t1);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.09, t1 - 0.02); g.gain.linearRampToValueAtTime(0, t1 + 0.01);
  src.connect(f); f.connect(g); g.connect(out); src.start(t0); src.stop(t1 + 0.05);
}
// round, pumping bass: sine + filtered saw
function bassSynth(ctx, out, t, midi, vel, dur) {
  const f = mtof(midi);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2.5;
  lp.frequency.setValueAtTime(900, t); lp.frequency.setTargetAtTime(220, t + 0.005, 0.07);
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16 * vel, t + 0.008);
  g.gain.setTargetAtTime(0.09 * vel, t + 0.01, 0.08); g.gain.setTargetAtTime(0, t + dur, 0.03);
  for (const [type, a, det] of [['sine', 1, 0], ['sawtooth', 0.45, 5]]) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det;
    const og = ctx.createGain(); og.gain.value = a; o.connect(og); og.connect(lp); o.start(t); o.stop(t + dur + 0.25);
  }
  lp.connect(g); g.connect(out);
}
// bright chord pluck: two detuned squares through a closing lowpass
function pluck(ctx, out, t, midi, vel, dur) {
  const f = mtof(midi);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.2;
  lp.frequency.setValueAtTime(5200, t); lp.frequency.setTargetAtTime(900, t + 0.005, 0.09);
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.035 * vel, t + 0.004);
  g.gain.setTargetAtTime(0, t + 0.01, Math.min(0.22, dur * 0.5));
  for (const det of [-9, 8]) {
    const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f; o.detune.value = det;
    o.connect(lp); o.start(t); o.stop(t + dur + 0.6);
  }
  lp.connect(g); g.connect(out);
}

export function buildImpulse(ctx, seconds = 3.4, decay = 2.6) {
  const rate = ctx.sampleRate, len = Math.floor(rate * seconds);
  const buf = ctx.createBuffer(2, len, rate);
  const rnd = mulberry32(77);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch); let lp = 0;
    for (let i = 0; i < len; i++) {
      const x = i / len;
      const k = 0.35 + 0.6 * x; // darker as it decays
      lp = lp * k + (rnd() * 2 - 1) * (1 - k);
      const pre = i < rate * 0.012 ? 0 : 1; // short predelay
      d[i] = pre * lp * Math.pow(1 - x, decay) * 1.6;
    }
  }
  return buf;
}

// ── composer ────────────────────────────────────────────────────────────────
class Composer {
  constructor(seed = 25) {
    this.rnd = mulberry32(seed);
    this.section = 'opening'; this.pending = null;
    this.prog = 'intro'; this.barIdx = 0; this.inten = INTENSITY.opening;
    this.mel = KEY + 11; // D5-ish start
    this.motif = null; this.phraseBar = 0;
    this.finaleBar = -1;
  }
  setSection(s) { this.section = s; }
  // the reel: `build` = open with one bar of build-up before the drop
  enterReel(build) {
    this.section = 'reel'; this.reelBuild = !!build; this.reelBuilt = false; this.reelIdx = 0; this.inReel = true;
    // a two-bar hook, composed once (seeded) and repeated: E♭ major pentatonic, eighth-note groove
    const r = this.rnd, PENT = [0, 2, 4, 7, 9];
    const steps = [[0, 2], [3, 1], [4, 2], [6, 2], [8, 3], [11, 1], [12, 2], [14, 2]];
    this.hook = [0, 1].map((bar) => steps.filter(([st], i) => i === 0 || (bar === 1 && st >= 12 ? false : r() < 0.82))
      .map(([st, len]) => ({ st, len, m: KEY + PENT[Math.floor(r() * PENT.length)] + (r() < 0.55 ? 12 : 0) })));
    this.hook[1].push({ st: 12, len: 4, m: KEY + 12 }); // the answer always lands on high E♭
  }
  reelBar() {
    const k = this.reelIdx++;
    const build = this.reelBuild; this.reelBuild = false;
    if (build) this.reelBuilt = true;
    const j = k - (this.reelBuilt ? 1 : 0); // bars since the drop
    const name = build ? 'Vsus' : REEL_PROG[j % 4];
    const ch = CH[name];
    const S = 0.25; // one step = a sixteenth of a 64 bpm beat (an eighth of the double-time groove)
    const notes = [], drums = [], synth = [];
    const bassM = 36 + (((39 + ch.bass) - 36) % 12 + 12) % 12;
    const voicing = this.voice(ch.tones, 60, 75);
    if (build) {
      // build-up: half-time kick, a snare roll that accelerates, the chord rings, the riser swells
      for (let b = 0; b < 4; b++) drums.push({ t: b, kind: 'kick', v: 0.8 });
      for (let st = 0; st < 14; st += st < 8 ? 2 : 1) drums.push({ t: st * S, kind: 'snare', v: 0.35 + (st / 16) * 0.6 });
      for (let st = 14; st < 16; st += 0.5) drums.push({ t: st * S, kind: 'snare', v: 1 });
      voicing.forEach((m, i) => notes.push({ t: i * 0.04, m, v: 0.34, d: 4 }));
      notes.push({ t: 0, m: bassM, v: 0.55, d: 4 });
      return { name, notes, drums, synth, pad: { midis: this.voice(ch.tones, 51, 65), level: 0.03, cutoff: 1400 }, bars: 1, reel: true, riser: true };
    }
    if (j % 4 === 0) drums.push({ t: 0, kind: 'crash', v: j === 0 ? 1 : 0.6 });
    for (let st = 0; st < 16; st++) {
      if (st % 2 === 0) drums.push({ t: st * S, kind: 'kick', v: st % 8 === 0 ? 1 : 0.9 });
      if (st % 4 === 2) drums.push({ t: st * S, kind: 'clap', v: 1 });
      drums.push({ t: st * S, kind: st % 2 ? 'ohat' : 'hat', v: st % 2 ? 1 : 0.7 });
      // pumping off-beat bass, an octave pop at the end of each half
      if (st % 2 === 1) synth.push({ kind: 'bass', t: st * S, m: bassM + (st === 7 || st === 15 ? 12 : 0), v: 1, d: S * 0.85 });
    }
    // syncopated chord plucks
    for (const st of [0, 3, 6, 10, 12]) voicing.forEach((m) => synth.push({ kind: 'pluck', t: st * S, m, v: st === 0 ? 1 : 0.8, d: S * 1.6 }));
    // the hook, on piano, an octave up, snapped to the chord on strong steps
    for (const n of this.hook[j % 2]) {
      const m = n.st % 4 === 0 ? this.snapToChord(n.m + 12, ch.tones) : n.m + 12;
      notes.push({ t: n.st * S, m, v: 0.6, d: n.len * S * 1.1, mel: true });
      notes.push({ t: n.st * S + 0.01, m: m - 12, v: 0.3, d: n.len * S });
    }
    notes.push({ t: 0, m: bassM + 12, v: 0.35, d: 2 });
    return { name, notes, drums, synth, pad: { midis: this.voice(ch.tones, 51, 65), level: 0.022, cutoff: 1800 }, bars: 1, reel: true };
  }
  // returns { chord, notes:[{t (beats), m, v, d (beats)}], pad:{midis, level, cutoff}|null, bars }
  nextBar() {
    const r = this.rnd;
    if (this.finaleBar >= 0) return this.finaleStep();
    if (this.section === 'reel') return this.reelBar();
    if (this.inReel) {
      // back from the reel: straight down to soft piano, no slow fade of the intensity
      this.inReel = false;
      this.inten = INTENSITY[this.section] ?? 0.4; this.motif = null;
    }
    const want = this.section === 'opening' ? 'intro' : this.section;
    if (PROG[want] && want !== this.prog) { this.prog = want; this.barIdx = 0; this.phraseBar = 0; this.motif = null; }
    const target = INTENSITY[this.section] ?? 0.4;
    this.inten += (target - this.inten) * 0.55;
    const I = this.inten;
    const name = PROG[this.prog][this.barIdx % PROG[this.prog].length];
    const ch = CH[name]; this.barIdx++;
    const notes = [];
    // left hand: bass note in octave 2/3, plus a fifth or octave on beat 3 once it opens up
    const bassM = 36 + (((39 + ch.bass) - 36) % 12 + 12) % 12; // C2..B2
    notes.push({ t: 0, m: bassM, v: 0.5 + I * 0.15, d: 4 });
    if (I > 0.25) notes.push({ t: 2, m: bassM + (r() < 0.5 ? 7 : 12), v: 0.32 + I * 0.1, d: 2 });
    // right hand
    const voicing = this.voice(ch.tones, 60, 74);
    if (I < 0.3) {
      voicing.forEach((m, i) => notes.push({ t: i * 0.07, m, v: 0.26, d: 4 }));
    } else {
      // flowing broken chord in eighths across ~1.5 octaves
      const pool = [...voicing, ...voicing.map((m) => m + 12)].filter((m) => m <= 84).sort((a, b) => a - b);
      const shapes = [[0, 1, 2, 3, 4, 3, 2, 1], [0, 2, 1, 3, 2, 4, 3, 1], [0, 1, 2, 4, 3, 2, 1, 2]];
      const shape = shapes[this.barIdx % shapes.length];
      const step = I > 0.6 ? 0.5 : 1;
      for (let b = 0, k = 0; b < 4; b += step, k++) {
        const m = pool[Math.min(pool.length - 1, shape[k % shape.length])];
        notes.push({ t: b + (r() - 0.5) * 0.03, m, v: (b % 2 === 0 ? 0.2 : 0.15) + I * 0.08, d: step * 1.6 });
      }
      if (I > 0.7) voicing.forEach((m, i) => notes.push({ t: i * 0.05, m, v: 0.18, d: 2 }));
    }
    // melody
    const melOn = this.section !== 'opening' && (this.section !== 'intro' || this.barIdx > 2);
    if (melOn) this.melody(ch, I, notes);
    this.phraseBar++;
    const padLevel = 0.012 + I * 0.03;
    const padM = this.voice(ch.tones, 51, 65).slice(0, 4);
    return { name, notes, pad: { midis: padM, level: padLevel, cutoff: 500 + I * 1500 }, bars: 1 };
  }
  // closest voicing of pitch classes inside [lo, hi]
  voice(pcs, lo, hi) {
    const out = [];
    for (const pc of pcs) { let m = KEY - 12 + ((pc % 12) + 12) % 12; while (m < lo) m += 12; while (m > hi) m -= 12; if (!out.includes(m)) out.push(m); }
    return out.sort((a, b) => a - b);
  }
  scaleNear(m, dir, steps) {
    // move `steps` scale degrees from m in direction dir (E♭ major)
    let x = m;
    for (let s = 0; s < steps; s++) { do { x += dir; } while (!MAJOR.includes((((x - KEY) % 12) + 12) % 12)); }
    return x;
  }
  snapToChord(m, tones) {
    let best = m, bd = 99;
    for (let d = -4; d <= 4; d++) { const pc = (((m + d - KEY) % 12) + 12) % 12; if (tones.includes(pc) && Math.abs(d) < bd) { bd = Math.abs(d); best = m + d; } }
    return best;
  }
  melody(ch, I, notes) {
    const r = this.rnd;
    const lo = 70, hi = this.section === 'friends' ? 89 : 86;
    const pos = this.phraseBar % 4;
    if (pos === 0 || !this.motif) {
      // compose a fresh two-bar call
      this.motif = [];
      for (let b = 0; b < 2; b++) {
        const rh = RHYTHMS[Math.floor(r() * RHYTHMS.length)];
        const bar = [];
        for (const [st, len] of rh) {
          const dir = this.mel > (lo + hi) / 2 + 4 ? -1 : this.mel < lo + 4 ? 1 : (r() < 0.5 ? -1 : 1);
          const leap = r() < 0.2 ? 3 : r() < 0.6 ? 1 : 2;
          this.mel = clamp(this.scaleNear(this.mel, dir, leap), lo, hi);
          bar.push({ st, len, m: this.mel });
        }
        this.motif.push(bar);
      }
    }
    let bar = this.motif[pos % 2];
    if (pos >= 2) {
      // answer: same rhythm, contour shifted, re-fitted to the new chord; the last note leans home
      const shift = pos === 2 ? (r() < 0.5 ? -2 : 2) : -1;
      bar = bar.map((n, i) => ({ ...n, m: clamp(this.scaleNear(n.m, Math.sign(shift) || 1, Math.abs(shift)), lo, hi) }));
      if (pos === 3) { const last = bar[bar.length - 1]; last.len = Math.max(last.len, 1.5); }
    }
    const rest = this.section === 'depart' ? 0.35 : this.section === 'moments' ? 0.15 : 0.05;
    if (pos === 1 && r() < rest) return; // breathe
    bar.forEach((n, i) => {
      // strong beats sit on chord tones
      const m = (n.st % 2 === 0 || i === 0) ? this.snapToChord(n.m, ch.tones) : n.m;
      const v = 0.34 + I * 0.22;
      notes.push({ t: n.st, m, v, d: n.len, mel: true });
      if (I > 0.72) notes.push({ t: n.st + 0.01, m: m - 12, v: v * 0.45, d: n.len }); // octave doubling in the swell
    });
  }
  // the ending: A♭maj7 → A♭m6 → E♭ (add9), the last chord held to the fade
  startFinale() { this.finaleBar = 0; }
  finaleStep() {
    const i = this.finaleBar++;
    const seq = [['IV7', 0.75], ['iv6', 0.75], ['I', 4]];
    if (i >= seq.length) return { name: '-', notes: [], pad: null, bars: 1, done: true };
    const [name, bars] = seq[i]; const ch = CH[name];
    const notes = [];
    const bass = 39 + ch.bass;
    notes.push({ t: 0, m: bass, v: 0.55, d: bars * 4 }, { t: 0.02, m: bass + 12, v: 0.3, d: bars * 4 });
    this.voice(ch.tones, 60, 76).forEach((m, k) => notes.push({ t: 0.12 + k * 0.11, m, v: 0.3, d: bars * 4 }));
    // melody: G → C♭(= B) → B♭ … then a last, high E♭ that just hangs there
    const mel = [84, 83, 82][i]; // C → C♭ → B♭: the minor-plagal sigh
    notes.push({ t: 0, m: mel, v: 0.42, d: bars * 4, mel: true });
    if (i === 2) notes.push({ t: 2.2, m: 87, v: 0.2, d: 8, mel: true });
    return { name, notes, pad: { midis: this.voice(ch.tones, 51, 65), level: 0.03, cutoff: 900 }, bars };
  }
}

// ── live score ──────────────────────────────────────────────────────────────
export function createScore(ctx, out, { volume = 0.8 } = {}) {
  const master = ctx.createGain(); master.gain.value = 0;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -10; comp.knee.value = 6; comp.ratio.value = 8; comp.attack.value = 0.004; comp.release.value = 0.25;
  const duckG = ctx.createGain(); duckG.gain.value = 1;
  const hushG = ctx.createGain(); hushG.gain.value = 1; // hush(): the score keeps running silently while something else (the reel song) plays
  const pianoBus = ctx.createGain(); pianoBus.gain.value = 0.9;
  const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 6000; tone.Q.value = 0.3;
  const dry = ctx.createGain(); dry.gain.value = 0.85;
  const conv = ctx.createConvolver(); conv.buffer = buildImpulse(ctx);
  const wet = ctx.createGain(); wet.gain.value = 0.42;
  const padBus = ctx.createGain(); padBus.gain.value = 1;
  pianoBus.connect(tone); tone.connect(dry); tone.connect(conv); padBus.connect(conv); padBus.connect(dry);
  conv.connect(wet); dry.connect(duckG); wet.connect(duckG); duckG.connect(hushG); hushG.connect(master); master.connect(comp); comp.connect(out);
  const reelBus = ctx.createGain(); reelBus.gain.value = 1;
  const reelSend = ctx.createGain(); reelSend.gain.value = 0.12;
  reelBus.connect(duckG); reelBus.connect(reelSend); reelSend.connect(conv);
  let noise = null;
  const getNoise = () => noise || (noise = noiseBuffer(ctx));

  const comp0 = new Composer(25);
  let nextT = 0, timer = 0, running = false, ended = false, vol = volume, origin = 0;
  const bars = []; // {t, g} for cutting not-yet-played bars on finale / stop

  function scheduleBar() {
    const bar = comp0.nextBar();
    if (bar.done) { ended = true; return; }
    const g = ctx.createGain(); g.gain.value = 1; g.connect(pianoBus);
    const t0 = nextT;
    for (const n of bar.notes) piano(ctx, g, t0 + Math.max(0, n.t) * BEAT, n.m, n.v, n.d * BEAT);
    if (bar.pad) { const pg = ctx.createGain(); pg.connect(padBus); g.pad = pg; pad(ctx, pg, t0, bar.pad.midis, bar.bars * BAR, bar.pad.level, bar.pad.cutoff); }
    if (bar.reel) {
      const gr = ctx.createGain(); gr.connect(reelBus); g.reel = gr;
      const nz = getNoise();
      for (const d of bar.drums) drum(ctx, gr, nz, t0 + d.t * BEAT, d.kind, d.v);
      for (const n of bar.synth) (n.kind === 'bass' ? bassSynth : pluck)(ctx, gr, t0 + n.t * BEAT, n.m, n.v, n.d * BEAT);
      if (bar.riser) riser(ctx, gr, nz, t0 + BAR * 0.25, t0 + BAR);
    }
    bars.push({ t: t0, g, reel: !!bar.reel });
    while (bars.length > 6) bars.shift();
    nextT += bar.bars * BAR;
  }
  const cut = (b, now, tc) => {
    const gs = [b.g, b.g.pad, b.g.reel].filter(Boolean);
    if (b.t > now + 0.02) gs.forEach((x) => x.gain.setValueAtTime(0, now)); else gs.forEach((x) => x.gain.setTargetAtTime(0, now, tc));
  };
  function tick() {
    if (!running || ended) return;
    let guard = 0;
    while (nextT < ctx.currentTime + 0.45 && guard++ < 4) scheduleBar();
  }
  return {
    start(fadeIn = 2.5) {
      running = true; nextT = origin = ctx.currentTime + 0.12;
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setValueAtTime(0, ctx.currentTime); master.gain.linearRampToValueAtTime(vol, ctx.currentTime + fadeIn);
      tick(); timer = setInterval(tick, 60);
    },
    setSection(s) {
      const was = comp0.section;
      if (s === was) return;
      comp0.setSection(s);
      if (was === 'reel' && running) {
        // the reel normally ends on a bar line (the next bar is already piano). Cut short (a tap,
        // SKIP), fade out the groove that is still queued and come back in right away.
        const now = ctx.currentTime;
        if (nextT - now > 0.8) { for (const b of bars) if (b.reel && b.t + BAR > now) cut(b, now, 0.08); nextT = now + 0.1; }
      }
    },
    // Switch to the reel groove. Returns the beat clock: `drop` (AudioContext time of the downbeat
    // where the full groove kicks in), `start` (when the reel music begins), beat and bar lengths.
    enterReel() {
      if (!running || ended) return null;
      const now = ctx.currentTime;
      const build = nextT - now < 1.5; // too close to the next bar line for a riser: build for a bar
      comp0.enterReel(build);
      if (!build) { const gr = ctx.createGain(); gr.connect(reelBus); riser(ctx, gr, getNoise(), now + 0.05, nextT); }
      return { drop: nextT + (build ? BAR : 0), start: nextT, beat: BEAT, bar: BAR, bpm: BPM };
    },
    // the beat clock: origin = AudioContext time of beat 0; beats fall every `beat` seconds after it
    clock() { return { origin, beat: BEAT, bar: BAR, bpm: BPM, now: ctx.currentTime }; },
    setVolume(v) { if (v === vol) return; vol = v; if (running) master.gain.setTargetAtTime(v, ctx.currentTime, 0.1); },
    // hush(true, sec): fade the whole score out (it keeps scheduling bars, unheard); hush(false, sec): fade it back in
    hush(on, sec = 0.4) {
      const now = ctx.currentTime, g = hushG.gain;
      g.cancelScheduledValues(now); g.setValueAtTime(g.value, now);
      if (on) g.setTargetAtTime(0, now, Math.max(0.02, sec / 4)); else g.linearRampToValueAtTime(1, now + sec);
    },
    duck(on) { duckG.gain.setTargetAtTime(on ? 0.28 : 1, ctx.currentTime, on ? 0.25 : 0.8); },
    finale() {
      // let whatever is ringing decay gently; drop bars that have not started yet; begin the cadence now
      const now = ctx.currentTime;
      for (const b of bars) cut(b, now, b.reel ? 0.15 : 0.6);
      comp0.startFinale(); nextT = now + 0.15; ended = false; tick();
    },
    fadeOut(sec = 3) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now); master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(0.0001, now + sec);
      setTimeout(() => { running = false; clearInterval(timer); }, sec * 1000 + 200);
    },
    stop() { running = false; clearInterval(timer); const now = ctx.currentTime; master.gain.cancelScheduledValues(now); master.gain.setTargetAtTime(0, now, 0.15); setTimeout(() => { try { master.disconnect(); } catch (e) { /* */ } }, 1500); },
    // for offline rendering
    _composer: comp0, _schedule: scheduleBar, _setNext(t) { nextT = t; }, _master: master, _getNext: () => nextT,
  };
}

// Render the score offline with a typical film timeline; returns an AudioBuffer.
// plan: [[timeSec, section], ...]; a 'final' entry triggers the cadence.
export async function renderOffline(seconds = 80, plan = null, sampleRate = 44100) {
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const ctx = new OAC(2, Math.ceil(seconds * sampleRate), sampleRate);
  plan = plan || [[0, 'opening'], [6, 'intro'], [18, 'friends'], [40, 'moments'], [58, 'depart'], [70, 'final']];
  const s = createScore(ctx, ctx.destination, { volume: 1 });
  s._master.gain.value = 1;
  const comp = s._composer;
  s._setNext(0.05);
  let pi = 0; let finaleAt = Infinity;
  for (const [t, sec] of plan) if (sec === 'final') finaleAt = t;
  while (s._getNext() < seconds) {
    const t = s._getNext();
    while (pi < plan.length && plan[pi][0] <= t + 0.45) {
      const sec = plan[pi][1];
      if (sec === 'reel') comp.enterReel(true); else if (sec !== 'final') comp.setSection(sec);
      pi++;
    }
    if (t >= finaleAt && comp.finaleBar < 0) { comp.startFinale(); }
    const before = s._getNext(); s._schedule(); if (s._getNext() === before) break;
  }
  // fade-out synced like the film does: 3.5s, starting ~6s after the finale chord
  if (finaleAt < seconds) { const fs = finaleAt + 7; s._master.gain.setValueAtTime(1, fs); s._master.gain.linearRampToValueAtTime(0.0001, fs + 3.5); }
  return ctx.startRendering();
}
