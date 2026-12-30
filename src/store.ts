// @ts-ignore
import { PAINTINGS, ESCAPE, CELL, BENCHES, VAN } from '../shared/world.js'
import { panicCrowdAt } from './game/crowd'
import { ITEM_TYPES, CONTAINERS, SLOTS } from '../shared/items.js'
import { getTransport } from './net'
import { shake, flash, pulse, duck as fxDuck } from './game/fx'
import { sfx, setAmbience } from './game/audio'
import { launchFlight } from './game/vanFx'
import { aim } from './game/interact'
import type { Snapshot, PrivateState, GameEvent, JoinInfo } from './net/types'

export const net = getTransport()

export const live = {
  snap: null as Snapshot | null,
  priv: { photos: [], forgeries: {}, carrying: null, items: [], digits: [], sel: 0 } as PrivateState,
  /** which slot the item bar has picked (1/2/3); X drops this one */
  sel: 0,
  myId: '' as string,
  code: '' as string,
  status: 'connecting' as 'connecting' | 'connected' | 'disconnected',
  error: '' as string,
  transport: net.name
}

export const ui = {
  forgeOpen: false, cutOpen: false, cutPainting: null as string | null,
  // which cell board the player has dismissed with ESC EXIT (0 = none)
  cellClosedAt: 0
}

export const toasts: { id: number; text: string; tone: string }[] = []
let toastSeq = 0

let version = 0
const subs = new Set<() => void>()
export function subscribe(fn: () => void) { subs.add(fn); return () => { subs.delete(fn) } }
export function getVersion() { return version }
function bump() { version++; subs.forEach(f => f()) }

export function setForgeOpen(v: boolean) { ui.forgeOpen = v; bump() }

/** ESC EXIT: back to the cell view, with the board still there to come back to */
export function closeCell() {
  const me = myPlayer()
  ui.cellClosedAt = me?.cell?.at || Date.now()
  bump()
}
export function openCell() { ui.cellClosedAt = 0; bump() }
export function setCutOpen(v: boolean, painting: string | null = null) {
  ui.cutOpen = v
  ui.cutPainting = v ? painting : null
  bump()
}

export function pushToast(text: string, tone = 'info') {
  const t = { id: ++toastSeq, text, tone }
  toasts.push(t)
  if (toasts.length > 4) toasts.shift()
  bump()
  setTimeout(() => {
    const i = toasts.findIndex(x => x.id === t.id)
    if (i >= 0) { toasts.splice(i, 1); bump() }
  }, 3600)
}

export function setSel(i: number) {
  live.sel = Math.max(0, Math.min(SLOTS - 1, i | 0))
  bump()
}

export function clearError() { live.error = ''; bump() }

// debug hook for automated tests
if (typeof window !== 'undefined') {
  // debug handle: the tests and the QA agents drive the game through this
  const g: any = ((window as any).__ggh = live)
  g.net = net
  g.paintings = PAINTINGS
  g.items = CONTAINERS
  g.slots = SLOTS
  g.itemTypes = ITEM_TYPES
  g.van = ESCAPE
  g.vanBody = VAN
  g.aim = aim
  g.cell = CELL
  g.benches = BENCHES
  ;(window as any).__net = net
  g.setForgeOpen = setForgeOpen
  g.setCutOpen = setCutOpen
  g.closeCell = closeCell
  g.openCell = openCell
}

// the transport keeps the room alive if the host disappears; it can only do
// that if it can ask this client for the state a snapshot cannot carry
;(net as any).privSource = () => live.priv

net.on((e) => {
  if (e.kind === 'state') { live.snap = e.snap; bump() }
  else if (e.kind === 'me') { live.priv = e.priv; bump() }
  else if ((e as any).kind === 'privreq') { net.sendPrivate(live.priv) }
  else if (e.kind === 'status') { live.status = e.status; bump() }
  else if (e.kind === 'err') { live.error = e.message; bump() }
  else if (e.kind === 'joined') {
    const info: JoinInfo = e.info
    live.myId = info.id
    live.code = info.code
    live.error = ''
    try {
      const prev = JSON.parse(sessionStorage.getItem('ggh_seat') || '{}')
      sessionStorage.setItem('ggh_seat', JSON.stringify({ ...prev, code: info.code, id: info.id }))
    } catch {}
    bump()
  } else if (e.kind === 'lost') {
    // the authority is gone: there is no game to show, so say so and go back
    live.snap = null
    live.myId = ''
    live.code = ''
    live.error = e.message
    live.priv = { photos: [], forgeries: {}, carrying: null, items: [], digits: [], sel: 0 }
    try { sessionStorage.removeItem('ggh_seat') } catch {}
    pushToast(e.message, 'warn')
    bump()
  } else if (e.kind === 'events') {
    for (const ev of e.events) handleEvent(ev)
    bump()
  }
})

function nameOf(id?: string) {
  const p = live.snap?.players.find(x => x.id === id)
  return p ? p.name : 'Someone'
}

function handleEvent(ev: GameEvent) {
  switch (ev.type) {
    case 'photo':
      if (ev.id === live.myId) { pushToast('Photograph secured', 'good'); flash(0.75); fxDuck(0.5) }
      break
    case 'forge': if (ev.id === live.myId) { pushToast(`Forgery ready, ${ev.quality}% match`, 'good'); fxDuck(0.4) } break
    case 'swap':
      pushToast(`${nameOf(ev.id)} swapped a painting`, 'warn')
      if (ev.id === live.myId) shake(0.45)
      fxDuck(0.6)
      break
    case 'bank': pushToast('A painting is gone, out the door', 'bad'); fxDuck(0.8); break
    case 'throw':
      launchFlight(ev)
      if (ev.id === live.myId) pushToast(ev.banked ? 'Roll in the van' : 'The throw missed', ev.banked ? 'good' : 'warn')
      else if (!ev.banked) pushToast(`${nameOf(ev.id)}'s throw fell short`, 'info')
      fxDuck(0.4)
      break
    case 'drop': if (ev.id === live.myId) pushToast('Roll set down', 'info'); break
    case 'pickup': if (ev.id === live.myId) pushToast('Roll recovered', 'good'); break
    case 'arrest':
      pushToast(`${nameOf(ev.target)} detained by security`, 'warn')
      if (ev.target === live.myId) { shake(1); pulse(1) } else shake(0.35)
      fxDuck(0.9)
      break
    case 'arrest-fail': if (ev.id === live.myId) pushToast('Not enough evidence', 'info'); break
    case 'panic':
      // a wrong arrest scares the room: the visitors nearest it back away
      panicCrowdAt(Number(ev.x) || 0, Number(ev.z) || 0, Number(ev.seconds) || 6)
      break
    case 'examine':
      // the verdict is private to the guard who looked at the canvas
      if (ev.id === live.myId) {
        const verdict = String(ev.verdict)
        if (verdict === 'fake') {
          pushToast('The brushwork is wrong. This one is a forgery.', 'good')
          flash(0.35)
        } else if (verdict === 'empty') pushToast('The frame is empty. The original is gone.', 'warn')
        else if (verdict === 'gone') pushToast('The frame is empty and the work is gone.', 'warn')
        else pushToast('Authentic. The varnish and the brushwork are right.', 'info')
        fxDuck(0.35)
      }
      break
    case 'lockup':
      pushToast(`${nameOf(ev.target)} is locked in the cell`, 'warn')
      if (ev.target === live.myId) { shake(1); pulse(1) }
      fxDuck(0.7)
      break
    case 'free':
      pushToast(`${nameOf(ev.target)} is out of the cell`, 'good')
      if (ev.target === live.myId) flash(0.5)
      fxDuck(0.4)
      break
    case 'fired':
      if (ev.id === live.myId) pushToast('Three wrong arrests. You are fired.', 'bad')
      break
    case 'cell-escape':
      if (ev.id === live.myId) { pushToast(`You worked the lock loose in ${ev.moves} moves`, 'good'); flash(0.5) }
      else pushToast(`${nameOf(ev.id)} picked the cell lock`, 'warn')
      break
      break
    case 'end':
      pushToast(ev.winner === 'thieves' ? 'The thieves got away with it' : 'The gallery held', 'info')
      sfx[ev.winner === 'thieves' ? 'fail' : 'success']()
      setAmbience(0.25)
      fxDuck(1)
      break
    case 'take':
      if (ev.id === live.myId) pushToast(`Picked up the ${ITEM_TYPES[ev.type as string]?.name || 'item'}`, 'good')
      break
    case 'drop':
      if (ev.id === live.myId) pushToast(`Dropped the ${ITEM_TYPES[ev.type as string]?.name || 'item'}`, 'info')
      break
    case 'search': {
      const found = (ev.found as string[]) || []
      if (ev.id === live.myId) {
        pushToast(found.length
          ? `Found ${found.map(t => ITEM_TYPES[t]?.name || t).join(', ')}`
          : 'Nothing in there', found.length ? 'good' : 'info')
      }
      break
    }
    case 'unlock': {
      const who = nameOf(ev.id)
      pushToast(`${who} opened the ${ev.lock === 'vault' ? 'vault' : 'security office'}`, 'warn')
      if (ev.id === live.myId) sfx.success()
      break
    }
    case 'note':
      if (ev.id === live.myId) pushToast(`DIGIT ${ev.pos} = ${ev.digit} pinned`, 'good')
      break
    case 'start':
      sfx.click()
      setAmbience(0.6)
      break
  }
}

export function myPlayer() {
  return live.snap?.players.find(p => p.id === live.myId) || null
}
