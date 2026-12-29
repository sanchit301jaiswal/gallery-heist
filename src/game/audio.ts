// Shim over the audio module so existing call sites keep their names.
import * as A from '../audio'

export function initAudio() { A.init() }
export function setAudioEnabled(on: boolean) { A.setEnabled(on) }
export function setAmbientIntensity(v: number) { A.setAmbience(Math.max(0, Math.min(1, v)) * 0.6) }
export function audioEnabled() { return true }
export function setAmbience(level: number) { A.setAmbience(level) }
export function duck(amount: number) { A.duck(amount) }

export const sfx = {
  step(run = false) { A.play(run ? 'step_run' : 'step', { volume: run ? 0.5 : 0.4 }) },
  shutter() { A.play('shutter') },
  pick() { A.play('forge_hit') },
  forge() { A.play('forge_start') },
  arrest() { A.play('arrest') },
  alert() { A.play('arrest_fail') },
  success() { A.play('restore') },
  fail() { A.play('ui_error') },
  click() { A.play('ui_click') }
}
