// A second player for the item proof, driven over the real socket protocol.
//
// It joins as a thief, walks to the first loose item of a given type, picks it
// up, and reports what it is holding. Used by scripts/items-proof.mjs so the
// hand-off ("A drops it, B picks it up") is between two genuine clients.
//
// usage: node scripts/item-bot.mjs --room ABC123 --name Bo --take camera
import { io } from 'socket.io-client'

const args = process.argv.slice(2)
const arg = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d }
const URL = arg('url', 'http://127.0.0.1:3001')
const room = arg('room', '')
const name = arg('name', 'Bo')
const team = arg('team', 'thief')
const want = arg('take', 'camera')
const life = Number(arg('life', '110000'))

const socket = io(URL, { transports: ['websocket'] })
let me = null
let snap = null
let done = false
const log = (...a) => console.log('[item-bot]', ...a)

socket.on('connect', () => {
  socket.emit('join', { code: room, name })
})
socket.on('joined', () => {
  socket.emit('team', { team })
  socket.emit('ready', { ready: true })
  log('joined', room, 'as', team)
})
socket.on('state', (s) => {
  snap = s
  me = s.players.find(p => p.name === name) || null
})
socket.on('me', (priv) => {
  if (done) return
  if ((priv.items || []).includes(want)) {
    done = true
    log('RESULT', JSON.stringify({ holding: priv.items, digits: priv.digits }))
    setTimeout(() => process.exit(0), 400)
  }
})

const timer = setInterval(() => {
  if (!me || !snap || done) return
  const target = (snap.items || []).find(i => i.type === want && !i.container)
  if (!target) return
  const dx = target.x - me.x, dz = target.z - me.z
  const d = Math.hypot(dx, dz)
  if (d < 1.9) {
    socket.emit('act', { kind: 'take', item: target.id })
    return
  }
  // a crude straight-line walk: the dropped item is in open floor
  const nx = dx / d, nz = dz / d
  socket.emit('input', { x: nx, z: nz, yaw: Math.atan2(nx, nz), run: false })
}, 100)

setTimeout(() => { log('TIMEOUT'); process.exit(1) }, life)
