// Independent socket.io client used to prove multiplayer.
// usage: node scripts/bot.mjs --room ABC123 --name Bot --team security --move 12
import { io } from 'socket.io-client'

const args = process.argv.slice(2)
const arg = (k, d) => {
  const i = args.indexOf('--' + k)
  return i >= 0 ? args[i + 1] : d
}
const URL = arg('url', 'http://localhost:3001')
const name = arg('name', 'Bot')
const team = arg('team', '')
const joinCode = arg('room', '')
const moveFor = Number(arg('move', '0'))
const photo = arg('photo', '') === '1'
const chase = arg('chase', '') === '1'      // walk at the nearest officer, world space
const northOfCop = Number(arg('northOfCop', '0'))  // walk to N metres north of the officer, then hold

const socket = io(URL, { transports: ['websocket'] })
let myId = ''
let code = ''
let me = null
const log = (...a) => console.log('[bot]', ...a)

socket.on('connect', () => {
  log('connected', socket.id)
  if (joinCode) socket.emit('join', { code: joinCode, name })
  else socket.emit('create', { name })
})

socket.on('joined', (info) => {
  myId = info.id
  code = info.code
  log('joined room', code, 'as', myId)
  if (team) socket.emit('team', { team })
  socket.emit('ready', { ready: true })
  setTimeout(() => {
    if (!joinCode) socket.emit('start')
  }, 900)
})

socket.on('state', (snap) => {
  me = snap.players.find(p => p.id === myId)
  if (!snap._logged && snap.state === 'playing') {
    snap._logged = true
    log('match started; players:', snap.players.map(p => `${p.name}/${p.team}`).join(', '))
  }
})

socket.on('err', (e) => log('server error:', e.message))

let t = 0
let angle = 0
const timer = setInterval(() => {
  if (!me) return
  if (northOfCop) {
    const snap = globalThis.__snap
    const cop = (snap?.players || []).find(p => p.team === 'security')
    if (cop) {
      const tx = cop.x, tz = cop.z - northOfCop
      const dx = tx - me.x, dz = tz - me.z
      const d = Math.hypot(dx, dz)
      if (d > 1.2) socket.emit('input', { x: dx / d, z: dz / d, yaw: Math.atan2(dx, dz), run: false })
      else socket.emit('input', { x: 0, z: 0, yaw: Math.atan2(dx, dz), run: false })
    }
    return
  }
  if (chase) {
    const snap = globalThis.__snap
    const cop = (snap?.players || []).filter(p => p.team === 'security' && p.id !== myId)
      .sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0]
    if (cop) {
      const dx = cop.x - me.x, dz = cop.z - me.z
      const d = Math.hypot(dx, dz)
      const keep = Number(arg('keep', '3.2'))
      if (d > keep) socket.emit('input', { x: dx / d, z: dz / d, yaw: Math.atan2(dx, dz), run: false })
      else socket.emit('input', { x: 0, z: 0, yaw: Math.atan2(dx, dz), run: false })
    }
    return
  }
  angle += 0.12
  const x = Math.cos(angle) * 0.9
  const z = Math.sin(angle) * 0.9
  socket.emit('input', { x, z, yaw: angle, run: false })
  t += 0.1
  if (photo && t > 2 && t < 2.2) socket.emit('act', { kind: 'photo' })
  if (moveFor && t > moveFor) {
    log('done moving; final pos', me.x.toFixed(2), me.z.toFixed(2))
    socket.emit('input', { x: 0, z: 0, yaw: 0, run: false })
  }
}, 100)

setTimeout(() => {
  log('FINAL', JSON.stringify({
    code, myId,
    me: me && { x: me.x, z: me.z, team: me.team, moving: me.moving },
    players: (globalThis.__snap?.players || []).length
  }))
  process.exit(0)
}, Number(arg('life', '9000')))

socket.on('state', (s) => { globalThis.__snap = s })
