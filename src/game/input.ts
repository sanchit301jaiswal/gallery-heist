export const input = {
  keys: new Set<string>(),
  yaw: 0,            // camera orbit angle
  pitch: 0.22,
  dist: 7.0,
  locked: false,
  ePressed: false,   // edge triggered, consumed by the scene
  eHeld: false,
  wheel: 0,
  // blend verbs: sit, stare, stroll, jump
  jumpPressed: false,
  sitPressed: false,
  stareHeld: false,
  strollToggled: false,
  // the item bar: 1/2/3 pick a slot, X drops what is in the picked one
  slotPressed: 0,
  dropPressed: false
}

// Physical keys, not letters: event.key changes under caps lock, on a Dvorak
// or AZERTY layout and in some IME states, and losing a round because caps lock
// was on is a stupid way to lose a round.
const CODE_TO_KEY: Record<string, string> = {
  KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd',
  KeyE: 'e', KeyC: 'c', KeyF: 'f', KeyQ: 'q',
  Space: ' ', ShiftLeft: 'shift', ShiftRight: 'shift',
  ArrowUp: 'arrowup', ArrowDown: 'arrowdown', ArrowLeft: 'arrowleft', ArrowRight: 'arrowright'
}
const keyOf = (e: KeyboardEvent) => CODE_TO_KEY[e.code] || e.key.toLowerCase()

const MOVE_KEYS = new Set([
  'w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift',
  ' ', 'c', 'f', 'q', '1', '2', '3', 'x'
])

export function initInput(el: HTMLElement) {
  const kd = (e: KeyboardEvent) => {
    const k = keyOf(e)
    if (MOVE_KEYS.has(k) || k === 'e') {
      if (k === 'e' && !input.eHeld) input.ePressed = true
      if (k === 'e') input.eHeld = true
      if (k === ' ' && !input.keys.has(' ')) input.jumpPressed = true
      if (k === 'f' && !input.keys.has('f')) input.sitPressed = true
      if (k === 'c' && !input.keys.has('c')) input.strollToggled = true
      if (k === 'q') input.stareHeld = true
      if (k === '1' || k === '2' || k === '3') input.slotPressed = Number(k)
      if (k === 'x' && !input.keys.has('x')) input.dropPressed = true
      input.keys.add(k)
      if (k !== 'e') e.preventDefault()
    }
  }
  const ku = (e: KeyboardEvent) => {
    const k = keyOf(e)
    input.keys.delete(k)
    // ePressed is consumed by the interaction tick, not cleared here: a quick
    // tap can start and end between two ticks and must still register
    if (k === 'e') input.eHeld = false
    if (k === 'q') input.stareHeld = false
  }
  window.addEventListener('keydown', kd)
  window.addEventListener('keyup', ku)
  const blur = () => input.keys.clear()
  window.addEventListener('blur', blur)

  let dragging = false
  let lastX = 0, lastY = 0
  const mm = (e: MouseEvent) => {
    if (input.locked) {
      input.yaw -= e.movementX * 0.0026
      input.pitch = Math.max(-0.15, Math.min(0.9, input.pitch + e.movementY * 0.0018))
      return
    }
    // fallback for when pointer lock is unavailable (an iframe, a refused lock):
    // drag to look still gives camera-relative movement
    if (!dragging) return
    input.yaw -= (e.clientX - lastX) * 0.0045
    input.pitch = Math.max(-0.15, Math.min(0.9, input.pitch + (e.clientY - lastY) * 0.003))
    lastX = e.clientX; lastY = e.clientY
  }
  const ctx = (e: Event) => e.preventDefault()
  document.addEventListener('contextmenu', ctx)
  const md = (e: MouseEvent) => {
    if (input.locked) return
    dragging = true; lastX = e.clientX; lastY = e.clientY
  }
  const mu = () => { dragging = false }
  document.addEventListener('mousedown', md)
  document.addEventListener('mouseup', mu)
  document.addEventListener('mousemove', mm)
  document.addEventListener('pointerlockchange', () => {
    input.locked = document.pointerLockElement === el
  })
  const wheel = (e: WheelEvent) => {
    input.dist = Math.max(3.2, Math.min(11, input.dist + Math.sign(e.deltaY) * 0.5))
  }
  el.addEventListener('wheel', wheel, { passive: true })
  const click = () => { if (!input.locked) el.requestPointerLock?.() }
  el.addEventListener('click', click)

  return () => {
    window.removeEventListener('keydown', kd)
    window.removeEventListener('keyup', ku)
    window.removeEventListener('blur', blur)
    document.removeEventListener('mousemove', mm)
    document.removeEventListener('mousedown', md)
    document.removeEventListener('mouseup', mu)
    el.removeEventListener('wheel', wheel)
    el.removeEventListener('click', click)
  }
}

export function axis() {
  const k = input.keys
  let f = 0, r = 0
  if (k.has('w') || k.has('arrowup')) f += 1
  if (k.has('s') || k.has('arrowdown')) f -= 1
  if (k.has('d') || k.has('arrowright')) r += 1
  if (k.has('a') || k.has('arrowleft')) r -= 1
  const run = k.has('shift')
  return { f, r, run }
}

export function forwardFromYaw(yaw: number) {
  return { x: -Math.sin(yaw), z: -Math.cos(yaw) }
}
export function rightFromYaw(yaw: number) {
  const f = forwardFromYaw(yaw)
  return { x: -f.z, z: f.x }
}
