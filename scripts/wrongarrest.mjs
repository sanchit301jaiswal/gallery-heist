// Joins a room as security and makes three wrong arrests, which ends the round.
import { io } from 'socket.io-client'
const args = process.argv.slice(2)
const arg = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d }
const URL = arg('url', 'http://localhost:3001')
const code = arg('room', '')
const s = io(URL, { transports: ['websocket'] })
let myId = ''
let hostId = ''
s.on('connect', () => s.emit('join', { code, name: 'Inspector' }))
s.on('joined', (info) => { myId = info.id; s.emit('team', { team: 'security' }); s.emit('ready', { ready: true }) })
s.on('state', (snap) => {
  if (snap.hostId) hostId = snap.hostId
  if (snap.state !== 'playing') return
  // arrest the host while they are doing nothing: a wrong arrest, every time
  if (hostId && !s._started) {
    s._started = true
    let n = 0
    const t = setInterval(() => {
      s.emit('act', { kind: 'arrest', target: hostId })
      if (++n >= 3) { clearInterval(t); setTimeout(() => { s.close(); process.exit(0) }, 1500) }
    }, 1200)
  }
})
setTimeout(() => { console.log('gave up'); process.exit(1) }, 90000)
