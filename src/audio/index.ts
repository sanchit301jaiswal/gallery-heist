/**
 * THE GREAT GALLERY HEIST — audio module
 *
 * Everything here is synthesised live with WebAudio: no samples, no fetches,
 * no imports, no asset files. Drop the file in at src/audio/index.ts and call
 * init() from a user gesture.
 *
 *   cue voice -> dry -> panner ----------------------\
 *             -> reverb send -> convolution hall ----+--> sfxBus --> master
 *             -> delay send  -> filtered feedback ---/                 |
 *                                                                       v
 *   bed --> bedLevel (setAmbience) --> bedDuck (duck) --> bedBus --> master
 *                                                                       |
 *                                                          soft clip -> limiter -> out
 *
 * Safety contract: no exported function ever throws. Missing AudioContext,
 * a suspended context, an autoplay block, a closed context, a browser without
 * StereoPanner — all of them degrade to silence, never to an exception.
 */

export type CueName =
  | 'step'
  | 'step_run'
  | 'shutter'
  | 'forge_start'
  | 'forge_hit'
  | 'forge_miss'
  | 'swap'
  | 'arrest'
  | 'arrest_fail'
  | 'inspect_clean'
  | 'inspect_fake'
  | 'restore'
  | 'bank'
  | 'match_start'
  | 'match_end_thieves'
  | 'match_end_security'
  | 'ui_click'
  | 'ui_ready'
  | 'ui_error';

export interface CueOptions {
  /** 0..1, default 1. Values above 1 are clamped to 2. */
  volume?: number;
  /** -1..1 stereo position, default 0. */
  pan?: number;
}

/* ------------------------------------------------------------------ *
 * Module state
 * ------------------------------------------------------------------ */

type Ctor = typeof AudioContext;

const AC_CTOR: Ctor | undefined = (() => {
  const g = globalThis as unknown as { AudioContext?: Ctor; webkitAudioContext?: Ctor };
  return g.AudioContext ?? g.webkitAudioContext;
})();

const VOICE_BUDGET = 72; // hard cap on simultaneous voices, so a stuck loop can't melt the graph
const SUSPENDED_CUE_CAP = 6; // cues allowed to queue while the context is still waking up

interface Graph {
  ctx: AudioContext;
  master: GainNode;
  shaper: WaveShaperNode;
  comp: DynamicsCompressorNode;
  sfxBus: GainNode;
  revSend: GainNode;
  dlySend: GainNode;
  revReturn: GainNode;
  dlyReturn: GainNode;
  delay: DelayNode;
  fbFilter: BiquadFilterNode;
  fbGain: GainNode;
  bedBus: GainNode;
  bedLevel: GainNode;
  bedDuck: GainNode;
  droneGain: GainNode;
  crowdLevel: GainNode;
  crowdMod: GainNode;
  noise: AudioBuffer;
  sources: AudioScheduledSourceNode[];
  voices: number;
  queuedWhileSuspended: number;
}

let g: Graph | null = null;
let enabled = true;
let ambienceTarget = 0;
let activeVolume = 1; // set for the duration of one play() call
let activePan = 0;
let duckAmount = 0;
let torn = false;

const clamp = (v: number, lo: number, hi: number): number =>
  v < lo ? lo : v > hi ? hi : Number.isFinite(v) ? v : lo;

const safe = (fn: () => void): void => {
  try {
    fn();
  } catch {
    /* audio must never take the game down */
  }
};

/* ------------------------------------------------------------------ *
 * Buffers
 * ------------------------------------------------------------------ */

function makeNoise(ctx: AudioContext): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * 2);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let prev = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    prev = 0.86 * prev + 0.14 * w; // gently pinked white noise: less hissy than raw white
    d[i] = prev * 3.2 + w * 0.28;
  }
  return buf;
}

/** Dark, warm hall. Noise tail + a few early reflections, shaped with a one-pole lowpass. */
function makeImpulse(ctx: AudioContext, seconds: number, decay: number): AudioBuffer {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.floor(rate * seconds));
  const buf = ctx.createBuffer(2, len, rate);
  const refl = [0.011, 0.019, 0.029, 0.043, 0.061, 0.079];
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    const a = 0.3;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const env = Math.pow(1 - t, decay);
      lp += a * (Math.random() * 2 - 1 - lp);
      d[i] = lp * env * 0.9;
    }
    for (let k = 0; k < refl.length; k++) {
      const at = refl[k] ?? 0;
      const idx = Math.floor(at * (ch === 0 ? 1 : 1.09) * rate);
      if (idx > 0 && idx < len) d[idx] = d[idx]! + (k % 2 === 0 ? 0.55 : -0.42) * Math.pow(0.6, k);
    }
  }
  return buf;
}

function makeSoftClip() {
  const n = 2048;
  const curve = new Float32Array(n);
  const k = 1.5;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * k) / Math.tanh(k);
  }
  return curve;
}

/* ------------------------------------------------------------------ *
 * Graph construction
 * ------------------------------------------------------------------ */

function buildGraph(ctx: AudioContext): Graph {
  const master = ctx.createGain();
  master.gain.value = enabled ? 0.9 : 0;

  const shaper = ctx.createWaveShaper();
  shaper.curve = makeSoftClip();
  shaper.oversample = '2x';

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.knee.value = 22;
  comp.ratio.value = 3;
  comp.attack.value = 0.005;
  comp.release.value = 0.28;

  master.connect(shaper).connect(comp).connect(ctx.destination);

  const sfxBus = ctx.createGain();
  sfxBus.gain.value = 0.85;
  sfxBus.connect(master);

  // hall
  const revSend = ctx.createGain();
  const revReturn = ctx.createGain();
  revReturn.gain.value = 0.85;
  const conv = ctx.createConvolver();
  conv.normalize = true;
  conv.buffer = makeImpulse(ctx, 2.6, 2.7);
  revSend.connect(conv).connect(revReturn).connect(master);

  // filtered feedback delay — gives stingers a tail without a slapback
  const dlySend = ctx.createGain();
  const dlyReturn = ctx.createGain();
  dlyReturn.gain.value = 0.5;
  const delay = ctx.createDelay(1.5);
  delay.delayTime.value = 0.29;
  const fbFilter = ctx.createBiquadFilter();
  fbFilter.type = 'lowpass';
  fbFilter.frequency.value = 2600;
  const fbGain = ctx.createGain();
  fbGain.gain.value = 0.32;
  dlySend.connect(delay);
  delay.connect(fbFilter).connect(fbGain).connect(delay);
  delay.connect(dlyReturn).connect(master);

  // ambience bed
  const bedBus = ctx.createGain();
  bedBus.gain.value = 0.2;
  const bedLevel = ctx.createGain();
  bedLevel.gain.value = 0;
  const bedDuck = ctx.createGain();
  bedDuck.gain.value = 1;
  bedBus.connect(bedLevel).connect(bedDuck).connect(master);

  const droneGain = ctx.createGain();
  droneGain.gain.value = 0.4;
  droneGain.connect(bedBus);

  const crowdLevel = ctx.createGain();
  crowdLevel.gain.value = 0;
  crowdLevel.connect(bedBus);

  const crowdMod = ctx.createGain();
  crowdMod.gain.value = 0.75;
  crowdMod.connect(crowdLevel);

  return {
    ctx,
    master,
    shaper,
    comp,
    sfxBus,
    revSend,
    dlySend,
    revReturn,
    dlyReturn,
    delay,
    fbFilter,
    fbGain,
    bedBus,
    bedLevel,
    bedDuck,
    droneGain,
    crowdLevel,
    crowdMod,
    noise: makeNoise(ctx),
    sources: [],
    voices: 0,
    queuedWhileSuspended: 0,
  };
}

function track(node: AudioScheduledSourceNode): void {
  const gg = g;
  if (!gg) return;
  gg.voices++;
  node.onended = () => {
    gg.voices = Math.max(0, gg.voices - 1);
    try {
      node.disconnect();
    } catch {
      /* already gone */
    }
  };
}

function lfo(freq: number, depth: number, target: AudioParam): void {
  const gg = g;
  if (!gg) return;
  const osc = gg.ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.value = freq;
  const gain = gg.ctx.createGain();
  gain.gain.value = depth;
  osc.connect(gain).connect(target);
  osc.start();
  gg.sources.push(osc);
}

/** The continuous bed: a warm low drone, air, and a crowd murmur that fades in with level. */
function startBed(gg: Graph): void {
  const { ctx } = gg;

  const droneLP = ctx.createBiquadFilter();
  droneLP.type = 'lowpass';
  droneLP.frequency.value = 310;
  droneLP.Q.value = 0.7;
  droneLP.connect(gg.droneGain);

  const spec: Array<[OscillatorType, number, number, number]> = [
    ['triangle', 55, 0, 0.5],
    ['sawtooth', 55.5, -5, 0.34],
    ['sine', 82.5, 0, 0.22],
    ['triangle', 110, 6, 0.14],
    ['sine', 164.8, -3, 0.05],
  ];
  for (const [type, freq, detune, level] of spec) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    osc.detune.value = detune;
    const vg = ctx.createGain();
    vg.gain.value = level;
    osc.connect(vg).connect(droneLP);
    osc.start();
    gg.sources.push(osc);
  }
  lfo(0.043, 95, droneLP.frequency);
  lfo(0.017, 0.05, gg.droneGain.gain);

  // room air
  const air = ctx.createBufferSource();
  air.buffer = gg.noise;
  air.loop = true;
  const airF = ctx.createBiquadFilter();
  airF.type = 'bandpass';
  airF.frequency.value = 780;
  airF.Q.value = 0.8;
  const airG = ctx.createGain();
  airG.gain.value = 0.032;
  air.connect(airF).connect(airG).connect(gg.bedBus);
  air.start(0, 0.4);
  lfo(0.071, 0.018, airG.gain);
  gg.sources.push(air);

  // distant crowd — two formant bands, slow wobble, no intelligible speech
  const crowd = ctx.createBufferSource();
  crowd.buffer = gg.noise;
  crowd.loop = true;
  const b1 = ctx.createBiquadFilter();
  b1.type = 'bandpass';
  b1.frequency.value = 430;
  b1.Q.value = 1.2;
  const b2 = ctx.createBiquadFilter();
  b2.type = 'bandpass';
  b2.frequency.value = 1150;
  b2.Q.value = 1.9;
  const mix = ctx.createGain();
  mix.gain.value = 0.85;
  const soften = ctx.createBiquadFilter();
  soften.type = 'lowpass';
  soften.frequency.value = 1800;
  soften.Q.value = 0.6;
  crowd.connect(b1).connect(mix);
  crowd.connect(b2).connect(mix);
  mix.connect(soften).connect(gg.crowdMod);
  crowd.start(0, 1.1);
  lfo(0.13, 0.24, gg.crowdMod.gain);
  lfo(0.211, 0.16, b1.frequency);
  lfo(0.157, 0.12, b2.frequency);
  gg.sources.push(crowd);
}

/* ------------------------------------------------------------------ *
 * Voice primitives
 * ------------------------------------------------------------------ */

interface OutSpec {
  pan?: number;
  panEnd?: number;
  rev?: number;
  dly?: number;
  dry?: number;
}

/** One cue's output bus: dry + pan, plus reverb and delay sends. */
function cueOut(gg: Graph, dur: number, spec: OutSpec): GainNode {
  const { ctx } = gg;
  const vol = activeVolume;
  const nodes: AudioNode[] = [];

  const input = ctx.createGain();
  input.gain.value = 1;
  nodes.push(input);

  const dry = ctx.createGain();
  dry.gain.value = (spec.dry ?? 1) * vol;
  input.connect(dry);
  nodes.push(dry);

  let tail: AudioNode = dry;
  if (typeof ctx.createStereoPanner === 'function') {
    try {
      const p = ctx.createStereoPanner();
      const from = clamp((spec.pan ?? 0) + activePan, -1, 1);
      if (spec.panEnd === undefined) {
        p.pan.value = from;
      } else {
        const to = clamp(spec.panEnd + activePan, -1, 1);
        p.pan.setValueAtTime(from, ctx.currentTime);
        p.pan.linearRampToValueAtTime(to, ctx.currentTime + Math.max(0.05, dur));
      }
      dry.connect(p);
      tail = p;
      nodes.push(p);
    } catch {
      /* no panner in this browser: stay mono */
    }
  }
  tail.connect(gg.sfxBus);

  const rev = (spec.rev ?? 0) * vol;
  if (rev > 0) {
    const rg = ctx.createGain();
    rg.gain.value = rev;
    input.connect(rg).connect(gg.revSend);
    nodes.push(rg);
  }
  const dly = (spec.dly ?? 0) * vol;
  if (dly > 0) {
    const dg = ctx.createGain();
    dg.gain.value = dly;
    input.connect(dg).connect(gg.dlySend);
    nodes.push(dg);
  }

  // A long session fires thousands of cues. Let the chain go as soon as the cue
  // (plus its reverb/delay tail) is done, instead of leaving it attached to the bus.
  if (typeof setTimeout === 'function') {
    setTimeout(() => {
      for (const n of nodes) {
        try {
          n.disconnect();
        } catch {
          /* already gone */
        }
      }
    }, (dur + 4) * 1000);
  }

  return input;
}

function env(param: AudioParam, t: number, peak: number, attack: number, dur: number): void {
  const p = Math.max(0.0002, peak);
  const a = Math.max(0.0015, attack);
  param.setValueAtTime(0.0002, t);
  param.linearRampToValueAtTime(p, t + a);
  param.exponentialRampToValueAtTime(0.0002, t + a + dur);
  param.setValueAtTime(0, t + a + dur + 0.002);
}

interface NoiseSpec {
  dur: number;
  gain: number;
  type?: BiquadFilterType;
  freq: number;
  freqEnd?: number;
  q?: number;
  attack?: number;
}

function noiseHit(gg: Graph, out: AudioNode, t: number, s: NoiseSpec): void {
  const { ctx } = gg;
  const src = ctx.createBufferSource();
  src.buffer = gg.noise;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = s.type ?? 'lowpass';
  f.Q.value = s.q ?? 0.8;
  f.frequency.setValueAtTime(Math.max(30, s.freq), t);
  if (s.freqEnd !== undefined) {
    f.frequency.exponentialRampToValueAtTime(Math.max(30, s.freqEnd), t + s.dur);
  }
  const vg = ctx.createGain();
  env(vg.gain, t, s.gain, s.attack ?? 0.004, s.dur);
  src.connect(f).connect(vg).connect(out);
  src.start(t, Math.random() * 1.4);
  src.stop(t + (s.attack ?? 0.004) + s.dur + 0.06);
  track(src);
}

interface ToneSpec {
  dur: number;
  gain: number;
  freq: number;
  freqEnd?: number;
  type?: OscillatorType;
  attack?: number;
  detune?: number;
  lp?: number;
  lpEnd?: number;
  q?: number;
  vib?: { rate: number; depth: number };
}

function tone(gg: Graph, out: AudioNode, t: number, s: ToneSpec): void {
  const { ctx } = gg;
  const osc = ctx.createOscillator();
  osc.type = s.type ?? 'sine';
  osc.frequency.setValueAtTime(Math.max(20, s.freq), t);
  osc.detune.value = s.detune ?? 0;
  if (s.freqEnd !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, s.freqEnd), t + s.dur);
  }
  if (s.vib) {
    const vl = ctx.createOscillator();
    vl.type = 'sine';
    vl.frequency.value = s.vib.rate;
    const vg = ctx.createGain();
    vg.gain.value = s.vib.depth;
    vl.connect(vg).connect(osc.detune);
    vl.start(t);
    vl.stop(t + (s.attack ?? 0.004) + s.dur + 0.1);
    track(vl);
  }
  let node: AudioNode = osc;
  if (s.lp !== undefined) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(Math.max(60, s.lp), t);
    f.Q.value = s.q ?? 0.7;
    if (s.lpEnd !== undefined) {
      f.frequency.exponentialRampToValueAtTime(Math.max(60, s.lpEnd), t + s.dur);
    }
    osc.connect(f);
    node = f;
  }
  const vg = ctx.createGain();
  env(vg.gain, t, s.gain, s.attack ?? 0.004, s.dur);
  node.connect(vg).connect(out);
  osc.start(t);
  osc.stop(t + (s.attack ?? 0.004) + s.dur + 0.08);
  track(osc);
}

interface BellSpec {
  dur: number;
  gain: number;
  freq: number;
  ratio?: number;
  index?: number;
  attack?: number;
}

/** Two-operator FM bell: warm, inharmonic-free at small ratios, metallic at larger ones. */
function bell(gg: Graph, out: AudioNode, t: number, s: BellSpec): void {
  const { ctx } = gg;
  const carrier = ctx.createOscillator();
  carrier.type = 'sine';
  carrier.frequency.value = s.freq;
  const mod = ctx.createOscillator();
  mod.type = 'sine';
  mod.frequency.value = s.freq * (s.ratio ?? 3.01);
  const modAmt = ctx.createGain();
  const idx = (s.index ?? 1.4) * s.freq;
  modAmt.gain.setValueAtTime(idx, t);
  modAmt.gain.exponentialRampToValueAtTime(Math.max(1, idx * 0.015), t + s.dur * 0.85);
  mod.connect(modAmt).connect(carrier.frequency);
  const vg = ctx.createGain();
  env(vg.gain, t, s.gain, s.attack ?? 0.006, s.dur);
  carrier.connect(vg).connect(out);
  mod.start(t);
  carrier.start(t);
  const end = t + (s.attack ?? 0.006) + s.dur + 0.08;
  mod.stop(end);
  carrier.stop(end);
  track(mod);
  track(carrier);
}

interface ThumpSpec {
  dur: number;
  gain: number;
  from: number;
  to: number;
  attack?: number;
}

/** Pitch-dropping sine: the weight under everything. */
function thump(gg: Graph, out: AudioNode, t: number, s: ThumpSpec): void {
  const { ctx } = gg;
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(Math.max(20, s.from), t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(18, s.to), t + s.dur * 0.85);
  const vg = ctx.createGain();
  env(vg.gain, t, s.gain, s.attack ?? 0.005, s.dur);
  osc.connect(vg).connect(out);
  osc.start(t);
  osc.stop(t + (s.attack ?? 0.005) + s.dur + 0.08);
  track(osc);
}

function duckBed(amount: number): void {
  safe(() => {
    const gg = g;
    if (!gg) return;
    const t = gg.ctx.currentTime;
    const target = 1 - clamp(amount, 0, 1) * 0.8;
    const p = gg.bedDuck.gain;
    p.cancelScheduledValues(t);
    p.setValueAtTime(p.value, t);
    p.linearRampToValueAtTime(target, t + 0.04);
    p.setTargetAtTime(1, t + 0.06, 0.55);
  });
}

/* ------------------------------------------------------------------ *
 * Cue implementations
 * ------------------------------------------------------------------ */

type CueImpl = (gg: Graph, t: number, rnd: () => number) => void;

const CUES: Record<CueName, CueImpl> = {
  /* A single footfall on stone or wood. Filter, weight, pan and surface all
     jitter per call so a walked loop never sounds like a stuck sample. */
  step: (gg, t, rnd) => {
    const stone = rnd() < 0.45;
    const out = cueOut(gg, 0.14, { pan: (rnd() - 0.5) * 0.45, rev: 0.13 });
    noiseHit(gg, out, t, {
      dur: 0.05 + rnd() * 0.035,
      gain: 0.21 + rnd() * 0.09,
      type: 'lowpass',
      freq: stone ? 1150 + rnd() * 480 : 720 + rnd() * 240,
      q: 0.8 + rnd() * 0.6,
      attack: 0.004,
    });
    if (stone) {
      noiseHit(gg, out, t + 0.004, {
        dur: 0.026,
        gain: 0.045,
        type: 'bandpass',
        freq: 2300 + rnd() * 900,
        q: 2.2,
        attack: 0.002,
      });
    }
    thump(gg, out, t, {
      dur: 0.08,
      gain: 0.22 + rnd() * 0.08,
      from: 86 + rnd() * 28,
      to: 46 + rnd() * 12,
    });
    if (rnd() < 0.24) {
      noiseHit(gg, out, t + 0.04 + rnd() * 0.03, {
        dur: 0.038,
        gain: 0.045,
        type: 'bandpass',
        freq: 820 + rnd() * 500,
        q: 1.5,
        attack: 0.005,
      });
    }
  },

  /* Running: brighter, harder, shorter, more low-end slam. */
  step_run: (gg, t, rnd) => {
    const out = cueOut(gg, 0.12, { pan: (rnd() - 0.5) * 0.6, rev: 0.11 });
    noiseHit(gg, out, t, {
      dur: 0.042 + rnd() * 0.02,
      gain: 0.2 + rnd() * 0.07,
      type: 'bandpass',
      freq: 1750 + rnd() * 800,
      q: 0.9,
      attack: 0.003,
    });
    noiseHit(gg, out, t, {
      dur: 0.06,
      gain: 0.12,
      type: 'lowpass',
      freq: 480 + rnd() * 160,
      attack: 0.004,
    });
    thump(gg, out, t, {
      dur: 0.075,
      gain: 0.24 + rnd() * 0.06,
      from: 108 + rnd() * 26,
      to: 56 + rnd() * 10,
    });
    noiseHit(gg, out, t + 0.012, {
      dur: 0.018,
      gain: 0.05,
      type: 'highpass',
      freq: 3200,
      attack: 0.002,
    });
  },

  /* Camera shutter: two mechanical transients and a mirror slap. */
  shutter: (gg, t, rnd) => {
    const out = cueOut(gg, 0.2, { pan: (rnd() - 0.5) * 0.2, rev: 0.18 });
    noiseHit(gg, out, t, {
      dur: 0.012,
      gain: 0.34,
      type: 'bandpass',
      freq: 2600,
      q: 2.4,
      attack: 0.0015,
    });
    noiseHit(gg, out, t, { dur: 0.007, gain: 0.16, type: 'highpass', freq: 5200, attack: 0.0015 });
    tone(gg, out, t, { dur: 0.05, gain: 0.05, freq: 3150, type: 'triangle', attack: 0.002 });
    noiseHit(gg, out, t + 0.055, {
      dur: 0.017,
      gain: 0.3,
      type: 'bandpass',
      freq: 1850,
      q: 2,
      attack: 0.0015,
    });
    noiseHit(gg, out, t + 0.058, {
      dur: 0.09,
      gain: 0.075,
      type: 'bandpass',
      freq: 1400,
      freqEnd: 640,
      q: 1.1,
      attack: 0.006,
    });
  },

  /* Forging: a breath of air and a rising swell. Nothing lands yet. */
  forge_start: (gg, t, rnd) => {
    const out = cueOut(gg, 0.85, { pan: (rnd() - 0.5) * 0.15, rev: 0.3 });
    tone(gg, out, t, {
      dur: 0.5,
      gain: 0.085,
      freq: 110,
      freqEnd: 164,
      type: 'sawtooth',
      attack: 0.22,
      lp: 300,
      lpEnd: 1500,
      q: 1.1,
    });
    noiseHit(gg, out, t, {
      dur: 0.5,
      gain: 0.06,
      type: 'bandpass',
      freq: 380,
      freqEnd: 2300,
      q: 1.7,
      attack: 0.26,
    });
    noiseHit(gg, out, t + 0.05, {
      dur: 0.34,
      gain: 0.03,
      type: 'highpass',
      freq: 2400,
      attack: 0.14,
    });
  },

  /* A good stroke: warm bell dyad, A4 then E5, with a low body under it. */
  forge_hit: (gg, t, rnd) => {
    const out = cueOut(gg, 1.0, { pan: (rnd() - 0.5) * 0.2, rev: 0.36, dly: 0.1 });
    bell(gg, out, t, { dur: 0.85, gain: 0.19, freq: 440, ratio: 3.01, index: 1.5 });
    bell(gg, out, t + 0.045, { dur: 0.7, gain: 0.135, freq: 659.25, ratio: 2.02, index: 1.1 });
    thump(gg, out, t, { dur: 0.3, gain: 0.08, from: 130, to: 92 });
    noiseHit(gg, out, t + 0.01, {
      dur: 0.09,
      gain: 0.03,
      type: 'bandpass',
      freq: 4200,
      q: 1.4,
      attack: 0.006,
    });
  },

  /* A bad stroke: dull, low, slightly sour. Deliberately has no highs. */
  forge_miss: (gg, t, rnd) => {
    const out = cueOut(gg, 0.42, { pan: (rnd() - 0.5) * 0.2, rev: 0.1 });
    tone(gg, out, t, {
      dur: 0.34,
      gain: 0.1,
      freq: 138,
      freqEnd: 126,
      type: 'triangle',
      attack: 0.008,
      lp: 520,
    });
    tone(gg, out, t, {
      dur: 0.32,
      gain: 0.075,
      freq: 146,
      freqEnd: 133,
      type: 'sine',
      attack: 0.01,
      lp: 640,
    });
    noiseHit(gg, out, t, { dur: 0.11, gain: 0.09, type: 'lowpass', freq: 320, attack: 0.004 });
  },

  /* Swapping canvases: paper slide travelling left to right, then the frame seats. */
  swap: (gg, t, _rnd) => {
    const out = cueOut(gg, 0.42, { pan: -0.35, panEnd: 0.35, rev: 0.2 });
    noiseHit(gg, out, t, {
      dur: 0.17,
      gain: 0.085,
      type: 'bandpass',
      freq: 900,
      freqEnd: 2700,
      q: 1.1,
      attack: 0.03,
    });
    const out2 = cueOut(gg, 0.3, { pan: 0.15, rev: 0.18 });
    noiseHit(gg, out2, t + 0.18, {
      dur: 0.045,
      gain: 0.12,
      type: 'bandpass',
      freq: 900,
      q: 3.5,
      attack: 0.002,
    });
    thump(gg, out2, t + 0.18, { dur: 0.1, gain: 0.18, from: 132, to: 78 });
    tone(gg, out2, t + 0.2, { dur: 0.12, gain: 0.035, freq: 2400, type: 'triangle', attack: 0.004 });
    noiseHit(gg, out2, t + 0.19, {
      dur: 0.06,
      gain: 0.03,
      type: 'highpass',
      freq: 3800,
      attack: 0.004,
    });
  },

  /* Arrest: sub boom, dissonant brass stab, metal ring, long hall. The heaviest cue. */
  arrest: (gg, t, _rnd) => {
    duckBed(0.9);
    const wide = cueOut(gg, 2.0, { pan: 0, rev: 0.55, dly: 0.2 });
    const tight = cueOut(gg, 1.2, { pan: 0, rev: 0.06 });

    thump(gg, tight, t, { dur: 0.95, gain: 0.46, from: 140, to: 32, attack: 0.008 });
    thump(gg, tight, t + 0.01, { dur: 0.32, gain: 0.2, from: 220, to: 90 });

    // a display case giving way at the exact moment of the arrest
    noiseHit(gg, wide, t + 0.004, {
      dur: 0.05,
      gain: 0.13,
      type: 'highpass',
      freq: 5200,
      attack: 0.0015,
    });
    noiseHit(gg, wide, t + 0.03, {
      dur: 0.1,
      gain: 0.05,
      type: 'bandpass',
      freq: 7200,
      q: 1.2,
      attack: 0.004,
    });
    bell(gg, wide, t + 0.008, { dur: 0.35, gain: 0.045, freq: 3150, ratio: 2.7, index: 1.9, attack: 0.001 });

    noiseHit(gg, wide, t, { dur: 0.13, gain: 0.24, type: 'lowpass', freq: 1500, attack: 0.002 });
    noiseHit(gg, wide, t + 0.01, {
      dur: 0.6,
      gain: 0.09,
      type: 'bandpass',
      freq: 900,
      freqEnd: 300,
      q: 0.9,
      attack: 0.02,
    });

    // brass stab on a minor second — tense, not melodic
    tone(gg, wide, t, {
      dur: 0.55,
      gain: 0.1,
      freq: 220,
      freqEnd: 196,
      type: 'sawtooth',
      attack: 0.012,
      lp: 1400,
      lpEnd: 500,
      q: 1.4,
    });
    tone(gg, wide, t, {
      dur: 0.55,
      gain: 0.085,
      freq: 233,
      freqEnd: 208,
      type: 'sawtooth',
      attack: 0.014,
      lp: 1300,
      lpEnd: 460,
      q: 1.4,
    });

    // cuffs: inharmonic metal ring
    bell(gg, wide, t + 0.02, { dur: 1.5, gain: 0.09, freq: 316, ratio: 1.41, index: 4.2, attack: 0.002 });
    bell(gg, wide, t + 0.05, { dur: 1.1, gain: 0.05, freq: 474, ratio: 2.37, index: 2.6, attack: 0.003 });

    // the air leaving the room
    noiseHit(gg, wide, t + 0.28, {
      dur: 1.1,
      gain: 0.05,
      type: 'bandpass',
      freq: 1700,
      freqEnd: 260,
      q: 1.2,
      attack: 0.05,
    });
  },

  /* A failed arrest: the thief slips past. A swipe down, a deflating tone. */
  arrest_fail: (gg, t, _rnd) => {
    const out = cueOut(gg, 0.6, { pan: -0.25, panEnd: 0.25, rev: 0.16 });
    noiseHit(gg, out, t, {
      dur: 0.3,
      gain: 0.13,
      type: 'bandpass',
      freq: 2300,
      freqEnd: 420,
      q: 1.3,
      attack: 0.02,
    });
    tone(gg, out, t + 0.02, {
      dur: 0.26,
      gain: 0.085,
      freq: 330,
      freqEnd: 208,
      type: 'triangle',
      attack: 0.012,
      lp: 1600,
    });
    thump(gg, out, t + 0.24, { dur: 0.12, gain: 0.11, from: 120, to: 70 });
    // the cuffs close on empty air
    [0, 0.035, 0.062].forEach((d, i) => {
      bell(gg, out, t + 0.3 + d, {
        dur: 0.16 - i * 0.03,
        gain: 0.05 - i * 0.012,
        freq: 2280 + i * 210,
        ratio: 1.41,
        index: 2.4,
        attack: 0.002,
      });
    });
  },

  /* Inspection passed: a paper tick and one warm mid bell. Final, not celebratory —
     deliberately a single note so it can't be confused with ui_ready's rising fifth. */
  inspect_clean: (gg, t, rnd) => {
    const out = cueOut(gg, 0.7, { pan: (rnd() - 0.5) * 0.15, rev: 0.25, dly: 0.05 });
    noiseHit(gg, out, t, {
      dur: 0.011,
      gain: 0.085,
      type: 'bandpass',
      freq: 1650 + rnd() * 250,
      q: 2.2,
      attack: 0.0015,
    });
    noiseHit(gg, out, t + 0.02, { dur: 0.03, gain: 0.03, type: 'highpass', freq: 3000, attack: 0.004 });
    bell(gg, out, t + 0.03, { dur: 0.55, gain: 0.12, freq: 329.63, ratio: 2.0, index: 0.65 });
    tone(gg, out, t + 0.03, { dur: 0.35, gain: 0.045, freq: 82.41, type: 'sine', attack: 0.01, lp: 200 });
  },

  /* Inspection failed: a fake. Hollow, beating minor second, sagging at the end. */
  inspect_fake: (gg, t, rnd) => {
    const out = cueOut(gg, 0.75, { pan: (rnd() - 0.5) * 0.15, rev: 0.2 });
    tone(gg, out, t, {
      dur: 0.5,
      gain: 0.085,
      freq: 233,
      freqEnd: 220,
      type: 'triangle',
      attack: 0.03,
      lp: 900,
      vib: { rate: 5.5, depth: 7 },
    });
    tone(gg, out, t + 0.015, {
      dur: 0.46,
      gain: 0.06,
      freq: 246.94,
      freqEnd: 233,
      type: 'triangle',
      attack: 0.035,
      lp: 850,
      vib: { rate: 4.7, depth: 6 },
    });
    noiseHit(gg, out, t, { dur: 0.2, gain: 0.018, type: 'bandpass', freq: 700, q: 1.6, attack: 0.03 });
  },

  /* Restoring a piece: a small warm arpeggio with a soft pad underneath. */
  restore: (gg, t, rnd) => {
    const out = cueOut(gg, 1.1, { pan: (rnd() - 0.5) * 0.2, rev: 0.4, dly: 0.08 });
    const notes = [220, 261.63, 329.63];
    notes.forEach((f, i) => {
      bell(gg, out, t + i * 0.095, { dur: 0.8, gain: 0.085, freq: f, ratio: 2.02, index: 1.2 });
    });
    tone(gg, out, t, {
      dur: 0.95,
      gain: 0.045,
      freq: 110,
      type: 'triangle',
      attack: 0.12,
      lp: 520,
      q: 0.8,
    });
    noiseHit(gg, out, t + 0.02, {
      dur: 0.4,
      gain: 0.014,
      type: 'highpass',
      freq: 4200,
      attack: 0.12,
    });
  },

  /* Banking loot: a fast pentatonic cascade, sparkle, then a low safe-door thunk. */
  bank: (gg, t, rnd) => {
    const out = cueOut(gg, 0.9, { pan: (rnd() - 0.5) * 0.2, rev: 0.3, dly: 0.14 });
    const notes = [523.25, 587.33, 659.25, 783.99, 880];
    notes.forEach((f, i) => {
      bell(gg, out, t + i * 0.052, { dur: 0.3 + i * 0.05, gain: 0.075, freq: f, ratio: 2.01, index: 1.3 });
      noiseHit(gg, out, t + i * 0.052, {
        dur: 0.05,
        gain: 0.022,
        type: 'bandpass',
        freq: 5200,
        q: 1.6,
        attack: 0.003,
      });
    });
    const thunk = cueOut(gg, 0.5, { pan: 0, rev: 0.12 });
    thump(gg, thunk, t + 0.26, { dur: 0.28, gain: 0.2, from: 96, to: 58 });
    noiseHit(gg, thunk, t + 0.26, {
      dur: 0.06,
      gain: 0.05,
      type: 'bandpass',
      freq: 760,
      q: 3,
      attack: 0.003,
    });
  },

  /* Match start: riser into a minor-add9 hit. Cinematic, lands with weight. */
  match_start: (gg, t, _rnd) => {
    duckBed(0.7);
    const out = cueOut(gg, 2.2, { pan: 0, rev: 0.5, dly: 0.16 });
    const rise = 0.72;

    // glass case ringing across the room: the opening signature
    bell(gg, out, t + 0.01, { dur: 1.7, gain: 0.05, freq: 1760, ratio: 3.9, index: 0.7, attack: 0.003 });
    bell(gg, out, t + 0.03, { dur: 1.2, gain: 0.028, freq: 2637, ratio: 2.7, index: 0.5, attack: 0.004 });
    // two slow heartbeats under the riser
    thump(gg, out, t + 0.04, { dur: 0.3, gain: 0.13, from: 74, to: 46 });
    thump(gg, out, t + 0.22, { dur: 0.26, gain: 0.1, from: 68, to: 42 });

    noiseHit(gg, out, t, {
      dur: rise,
      gain: 0.1,
      type: 'bandpass',
      freq: 200,
      freqEnd: 3100,
      q: 1.4,
      attack: 0.5,
    });
    tone(gg, out, t, {
      dur: rise,
      gain: 0.06,
      freq: 55,
      freqEnd: 110,
      type: 'sawtooth',
      attack: 0.45,
      lp: 200,
      lpEnd: 1000,
      q: 1.2,
    });

    // the hit
    thump(gg, out, t + rise, { dur: 0.9, gain: 0.4, from: 96, to: 40, attack: 0.006 });
    noiseHit(gg, out, t + rise, {
      dur: 0.16,
      gain: 0.18,
      type: 'lowpass',
      freq: 2200,
      attack: 0.002,
    });
    const chord = [110, 164.81, 220, 261.63];
    chord.forEach((f, i) => {
      tone(gg, out, t + rise, {
        dur: 1.35 - i * 0.1,
        gain: 0.075 - i * 0.008,
        freq: f,
        type: 'sawtooth',
        attack: 0.018,
        lp: 1500,
        lpEnd: 620,
        q: 1.1,
        detune: i * 3 - 4,
      });
    });
    bell(gg, out, t + rise + 0.02, { dur: 1.3, gain: 0.05, freq: 880, ratio: 3.02, index: 0.9 });
  },

  /* Thieves win: sneaky ascending figure resolving into a warm open chord. */
  match_end_thieves: (gg, t, _rnd) => {
    duckBed(0.75);
    const out = cueOut(gg, 2.6, { pan: 0, rev: 0.55, dly: 0.2 });
    const figure = [220, 261.63, 329.63, 440];
    figure.forEach((f, i) => {
      tone(gg, out, t + i * 0.12, {
        dur: 0.34,
        gain: 0.11,
        freq: f,
        type: 'sawtooth',
        attack: 0.02,
        lp: 2000,
        lpEnd: 900,
        q: 1.3,
      });
    });
    const resolve = 0.5;
    const chord = [220, 329.63, 440, 523.25];
    chord.forEach((f, i) => {
      tone(gg, out, t + resolve, {
        dur: 1.7 - i * 0.12,
        gain: 0.105 - i * 0.008,
        freq: f,
        type: 'sawtooth',
        attack: 0.03,
        lp: 2400,
        lpEnd: 800,
        q: 1.2,
        detune: 3 - i * 2,
      });
    });
    tone(gg, out, t + resolve, {
      dur: 1.9,
      gain: 0.07,
      freq: 110,
      type: 'triangle',
      attack: 0.04,
      lp: 420,
    });
    thump(gg, out, t + resolve, { dur: 0.5, gain: 0.2, from: 110, to: 62 });
    noiseHit(gg, out, t + resolve, {
      dur: 1.1,
      gain: 0.035,
      type: 'highpass',
      freq: 5600,
      attack: 0.06,
    });
  },

  /* Security wins: two stern low stabs, gavel hits, a dark drone that stays. */
  match_end_security: (gg, t, _rnd) => {
    duckBed(0.8);
    const out = cueOut(gg, 2.6, { pan: 0, rev: 0.5, dly: 0.1 });
    const tight = cueOut(gg, 1.4, { pan: 0, rev: 0.08 });

    const stab = (at: number, root: number, third: number, gain: number): void => {
      tone(gg, out, at, {
        dur: 0.85,
        gain,
        freq: root,
        type: 'sawtooth',
        attack: 0.015,
        lp: 1000,
        lpEnd: 420,
        q: 1.3,
      });
      tone(gg, out, at, {
        dur: 0.8,
        gain: gain * 0.8,
        freq: third,
        type: 'sawtooth',
        attack: 0.018,
        lp: 900,
        lpEnd: 400,
        q: 1.3,
      });
      tone(gg, out, at, {
        dur: 0.7,
        gain: gain * 1.6,
        freq: root / 2,
        type: 'sine',
        attack: 0.02,
        lp: 300,
      });
    };

    stab(t, 110, 130.81, 0.13);
    thump(gg, tight, t, { dur: 0.28, gain: 0.28, from: 100, to: 46, attack: 0.004 });
    noiseHit(gg, tight, t, { dur: 0.05, gain: 0.1, type: 'bandpass', freq: 600, q: 3, attack: 0.002 });

    stab(t + 0.46, 87.31, 103.83, 0.11);
    thump(gg, tight, t + 0.46, { dur: 0.3, gain: 0.24, from: 92, to: 42, attack: 0.004 });
    noiseHit(gg, tight, t + 0.46, {
      dur: 0.05,
      gain: 0.09,
      type: 'bandpass',
      freq: 560,
      q: 3,
      attack: 0.002,
    });

    tone(gg, out, t + 0.05, {
      dur: 2.2,
      gain: 0.07,
      freq: 55,
      type: 'sine',
      attack: 0.25,
      lp: 220,
    });
    bell(gg, out, t + 0.06, { dur: 1.3, gain: 0.03, freq: 1396, ratio: 1.42, index: 2.2, attack: 0.004 });
  },

  /* UI click: a small wooden tick. No sine beep, no square wave. */
  ui_click: (gg, t, rnd) => {
    const out = cueOut(gg, 0.1, { pan: (rnd() - 0.5) * 0.1, rev: 0.08 });
    noiseHit(gg, out, t, {
      dur: 0.018,
      gain: 0.2,
      type: 'bandpass',
      freq: 1450 + rnd() * 300,
      q: 1.5,
      attack: 0.0015,
    });
    tone(gg, out, t, { dur: 0.045, gain: 0.1, freq: 760, freqEnd: 600, type: 'sine', attack: 0.002 });
  },

  /* Ready: a soft fifth up with a breath of shimmer. */
  ui_ready: (gg, t, rnd) => {
    const out = cueOut(gg, 0.7, { pan: (rnd() - 0.5) * 0.1, rev: 0.3, dly: 0.06 });
    bell(gg, out, t, { dur: 0.45, gain: 0.085, freq: 440, ratio: 2.01, index: 0.85 });
    bell(gg, out, t + 0.07, { dur: 0.6, gain: 0.075, freq: 659.25, ratio: 2.01, index: 0.85 });
    noiseHit(gg, out, t + 0.02, {
      dur: 0.26,
      gain: 0.02,
      type: 'bandpass',
      freq: 4800,
      q: 1.4,
      attack: 0.05,
    });
  },

  /* Error: two muted notes stepping down. Disappointed, never shrill. */
  ui_error: (gg, t, rnd) => {
    const out = cueOut(gg, 0.34, { pan: (rnd() - 0.5) * 0.1, rev: 0.1 });
    tone(gg, out, t, {
      dur: 0.11,
      gain: 0.095,
      freq: 329.63,
      freqEnd: 311,
      type: 'triangle',
      attack: 0.006,
      lp: 1500,
      q: 0.8,
    });
    tone(gg, out, t + 0.1, {
      dur: 0.2,
      gain: 0.095,
      freq: 261.63,
      freqEnd: 233,
      type: 'triangle',
      attack: 0.008,
      lp: 1250,
      q: 0.8,
    });
  },
};

/* ------------------------------------------------------------------ *
 * Public API
 * ------------------------------------------------------------------ */

/**
 * Build (or wake) the audio graph. Idempotent and cheap enough to call from
 * every gesture handler: if the context already exists it only nudges a
 * suspended/interrupted context back to running.
 */
export function init(): void {
  safe(() => {
    if (!AC_CTOR) return;
    torn = false;

    if (g && g.ctx.state !== 'closed') {
      if (g.ctx.state !== 'running' && typeof g.ctx.resume === 'function') {
        const p = g.ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => undefined);
      }
      return;
    }

    let ctx: AudioContext;
    try {
      ctx = new AC_CTOR({ latencyHint: 'interactive' });
    } catch {
      try {
        ctx = new AC_CTOR();
      } catch {
        return; // no context available: stay silent, stay alive
      }
    }

    g = buildGraph(ctx);
    startBed(g);

    if (ambienceTarget > 0) {
      g.bedLevel.gain.setTargetAtTime(clamp(ambienceTarget, 0, 1), ctx.currentTime, 0.9);
    }
    applyCrowd(ambienceTarget, 0.01);

    if (ctx.state !== 'running' && typeof ctx.resume === 'function') {
      const p = ctx.resume();
      if (p && typeof p.catch === 'function') p.catch(() => undefined);
    }

    ctx.onstatechange = () => {
      if (ctx.state === 'running' && g) g.queuedWhileSuspended = 0;
    };
  });
}

/** Mute/unmute everything without tearing the graph down. */
export function setEnabled(on: boolean): void {
  safe(() => {
    enabled = on !== false;
    if (!g) return;
    const t = g.ctx.currentTime;
    const p = g.master.gain;
    p.cancelScheduledValues(t);
    p.setValueAtTime(p.value, t);
    p.linearRampToValueAtTime(enabled ? 0.9 : 0, t + 0.08);
  });
}

/** Target loudness of the ambience bed, 0..1. Smoothed internally, so call it freely. */
export function setAmbience(level: number): void {
  safe(() => {
    const v = clamp(Number.isFinite(level) ? level : 0, 0, 1);
    ambienceTarget = v;
    if (!g) return;
    const t = g.ctx.currentTime;
    g.bedLevel.gain.setTargetAtTime(v, t, 0.9);
    applyCrowd(v, 0.9);
  });
}

/** Momentary dip of the bed so a stinger lands. 0..1, decays on its own. */
export function duck(amount: number): void {
  safe(() => {
    duckAmount = clamp(Number.isFinite(amount) ? amount : 0, 0, 1);
    if (!g) return;
    const t = g.ctx.currentTime;
    const p = g.bedDuck.gain;
    const target = 1 - duckAmount * 0.8;
    p.cancelScheduledValues(t);
    p.setValueAtTime(p.value, t);
    p.linearRampToValueAtTime(target, t + 0.045);
    p.setTargetAtTime(1, t + 0.07, 0.4);
  });
}

function applyCrowd(level: number, tau: number): void {
  const gg = g;
  if (!gg) return;
  // murmur only creeps in once the bed is genuinely present
  const v = level <= 0.15 ? 0 : ((level - 0.15) / 0.85) * 0.45;
  gg.crowdLevel.gain.setTargetAtTime(v, gg.ctx.currentTime, tau);
}

/** Fire a cue. Silently does nothing if audio is disabled, disposed, or unavailable. */
export function play(name: CueName, opts?: CueOptions): void {
  safe(() => {
    if (!enabled || torn) return;
    const gg = g;
    if (!gg || gg.ctx.state === 'closed') return;
    if (gg.voices > VOICE_BUDGET) return;

    if (gg.ctx.state !== 'running') {
      // Autoplay policy: try to wake the context, and let this cue ride along
      // (currentTime is frozen until it resumes, so it plays right then).
      if (gg.queuedWhileSuspended >= SUSPENDED_CUE_CAP) return;
      gg.queuedWhileSuspended++;
      if (typeof gg.ctx.resume === 'function') {
        const p = gg.ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => undefined);
      }
    }

    const impl = CUES[name] as CueImpl | undefined;
    if (!impl) return;

    const volume = clamp(opts && typeof opts.volume === 'number' ? opts.volume : 1, 0, 2);
    if (volume <= 0.0005) return;

    const t = gg.ctx.currentTime + 0.005;
    const pan = opts && typeof opts.pan === 'number' ? clamp(opts.pan, -1, 1) : 0;

    // a few percent of call-to-call gain drift: keeps repeated stingers from sounding cloned
    activeVolume = volume * (0.96 + Math.random() * 0.08);
    activePan = pan;
    try {
      impl(gg, t, Math.random);
    } finally {
      activeVolume = 1;
      activePan = 0;
    }
  });
}

/** Tear everything down. init() will rebuild a fresh context afterwards. */
export function dispose(): void {
  safe(() => {
    torn = true;
    const gg = g;
    g = null;
    if (!gg) return;
    for (const s of gg.sources) {
      try {
        s.stop();
      } catch {
        /* never started */
      }
      try {
        s.disconnect();
      } catch {
        /* already gone */
      }
    }
    gg.sources.length = 0;
    const nodes: AudioNode[] = [
      gg.master,
      gg.shaper,
      gg.comp,
      gg.sfxBus,
      gg.revSend,
      gg.dlySend,
      gg.revReturn,
      gg.dlyReturn,
      gg.delay,
      gg.fbFilter,
      gg.fbGain,
      gg.bedBus,
      gg.bedLevel,
      gg.bedDuck,
      gg.droneGain,
      gg.crowdLevel,
      gg.crowdMod,
    ];
    for (const n of nodes) {
      try {
        n.disconnect();
      } catch {
        /* already gone */
      }
    }
    if (gg.ctx.state !== 'closed') {
      const p = gg.ctx.close();
      if (p && typeof p.catch === 'function') p.catch(() => undefined);
    }
  });
}
