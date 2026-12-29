// Procedural audio: no asset files, everything synthesised with WebAudio.
let ctx: AudioContext | null = null
let master: GainNode | null = null
let ambientGain: GainNode | null = null
let enabled = true

export function audioEnabled() { return enabled }

export function setAudioEnabled(on: boolean) {
  enabled = on
  if (master) master.gain.setTargetAtTime(on ? 0.7 : 0, ctx!.currentTime, 0.1)
}

export function initAudio() {
  if (ctx) return
  const AC = (window.AudioContext || (window as any).webkitAudioContext) as typeof AudioContext
  if (!AC) return
  ctx = new AC()
  master = ctx.createGain()
  master.gain.value = enabled ? 0.7 : 0
  master.connect(ctx.destination)
  startAmbient()
}

function noiseBuffer(sec = 1) {
  const b = ctx!.createBuffer(1, ctx!.sampleRate * sec, ctx!.sampleRate)
  const d = b.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  return b
}

function startAmbient() {
  if (!ctx || !master) return
  ambientGain = ctx.createGain()
  ambientGain.gain.value = 0.0
  ambientGain.connect(master)
  ambientGain.gain.setTargetAtTime(0.16, ctx.currentTime, 3)

  // low room drone
  const o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = 55
  const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = 82.5
  const o3 = ctx.createOscillator(); o3.type = 'triangle'; o3.frequency.value = 110
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380
  const g = ctx.createGain(); g.gain.value = 0.35
  o1.connect(lp); o2.connect(lp); o3.connect(lp)
  lp.connect(g); g.connect(ambientGain)
  o1.start(); o2.start(); o3.start()

  // slow filter sweep so it breathes
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.05
  const lfoGain = ctx.createGain(); lfoGain.gain.value = 120
  lfo.connect(lfoGain); lfoGain.connect(lp.frequency)
  lfo.start()

  // faint crowd murmur
  const src = ctx.createBufferSource()
  src.buffer = noiseBuffer(4)
  src.loop = true
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 620; bp.Q.value = 0.7
  const ng = ctx.createGain(); ng.gain.value = 0.06
  src.connect(bp); bp.connect(ng); ng.connect(ambientGain)
  src.start()
}

export function setAmbientIntensity(v: number) {
  if (!ctx || !ambientGain) return
  ambientGain.gain.setTargetAtTime(Math.max(0, Math.min(1, v)) * 0.16, ctx.currentTime, 0.4)
}

function blip(freq: number, dur: number, type: OscillatorType, vol = 0.2, slideTo?: number) {
  if (!ctx || !master) return
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, ctx.currentTime)
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur)
  g.gain.setValueAtTime(vol, ctx.currentTime)
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur)
  o.connect(g); g.connect(master)
  o.start(); o.stop(ctx.currentTime + dur + 0.02)
}

function burst(dur: number, freq: number, q: number, vol: number) {
  if (!ctx || !master) return
  const src = ctx.createBufferSource()
  src.buffer = noiseBuffer(dur + 0.05)
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q
  const g = ctx.createGain()
  g.gain.setValueAtTime(vol, ctx.currentTime)
  g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur)
  src.connect(f); f.connect(g); g.connect(master)
  src.start(); src.stop(ctx.currentTime + dur + 0.05)
}

export const sfx = {
  step(run = false) { burst(0.08, run ? 420 : 320, 1.2, run ? 0.16 : 0.1) },
  shutter() { burst(0.05, 2400, 2, 0.35); setTimeout(() => burst(0.07, 1200, 1.5, 0.22), 55) },
  pick() { blip(520, 0.12, 'triangle', 0.18, 760) },
  forge() { burst(0.35, 900, 0.8, 0.12); blip(180, 0.3, 'sawtooth', 0.06, 320) },
  arrest() { blip(220, 0.35, 'square', 0.22, 90); setTimeout(() => blip(160, 0.4, 'square', 0.18, 60), 120) },
  alert() { blip(880, 0.18, 'square', 0.12, 660) },
  success() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => blip(f, 0.25, 'triangle', 0.13), i * 90)) },
  fail() { [400, 320, 240].forEach((f, i) => setTimeout(() => blip(f, 0.3, 'sawtooth', 0.12), i * 110)) },
  click() { blip(660, 0.05, 'square', 0.08) }
}
