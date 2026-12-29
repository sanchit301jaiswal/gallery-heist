/**
 * The blend verbs, as a small piece of shared state.
 *
 * A player who wants to pass for a visitor needs three things the guards can
 * see: an amble instead of a march (stroll), somewhere to sit (sit), and the
 * patience to look at the art (stare). Everything here is what the body does;
 * detection belongs to the server and reads the same fields off the snapshot.
 */

export type Posture = 'stand' | 'stroll' | 'sit' | 'stare'

// @ts-ignore
import { STROLL_SPEED as SHARED_STROLL } from '../../shared/world.js'
export const STROLL_SPEED: number = SHARED_STROLL
export const JUMP_TIME = 0.55

export const posture = {
  mode: 'stand' as Posture,
  stroll: false,          // stroll is a toggle: press C once, amble until you press it again
  seat: null as { id: string; x: number; z: number; yaw: number } | null,
  faceYaw: 0,             // where the body points while sitting or staring
  jumping: false,
  jump: 0,                // 0..1 through the hop
  jumpSent: false
}

if (typeof window !== 'undefined') (window as any).__posture = posture

export function resetPosture() {
  posture.mode = 'stand'
  posture.stroll = false
  posture.seat = null
  posture.jumping = false
  posture.jump = 0
  posture.jumpSent = false
}
