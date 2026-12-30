// Small, shared feedback state: things that happen for a moment and then fade.
// Read by the camera (shake), the HUD (flash / vignette pulse) and audio (duck).

export const fx = {
  shake: 0,        // 0..1, decays
  flash: 0,        // white overlay, decays
  pulse: 0,        // red vignette, decays
  duck: 0          // ambience ducking, decays
}

export function shake(amount = 0.6) { fx.shake = Math.min(1, fx.shake + amount) }
export function flash(amount = 0.8) { fx.flash = Math.min(1, fx.flash + amount) }
export function pulse(amount = 0.7) { fx.pulse = Math.min(1, fx.pulse + amount) }
export function duck(amount = 0.8) { fx.duck = Math.min(1, fx.duck + amount) }

/** Called once per simulation tick with the frame delta. */
export function decayFx(dt: number) {
  const k = Math.exp(-dt * 4.5)
  fx.shake *= Math.exp(-dt * 6)
  fx.flash *= Math.exp(-dt * 7)
  fx.pulse *= Math.exp(-dt * 3.2)
  fx.duck *= k
  if (fx.shake < 0.001) fx.shake = 0
  if (fx.flash < 0.001) fx.flash = 0
  if (fx.pulse < 0.001) fx.pulse = 0
}
