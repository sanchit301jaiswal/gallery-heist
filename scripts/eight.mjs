// Eight independent socket clients against the real server: does every one of
// them end up with the same world?
import { io } from 'socket.io-client'
import { spawn } from 'node:child_process'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const srv = spawn('node', ['server/index.js'], { stdio: 'ignore', env: { ...process.env, PORT: '3001' } })
await sleep(1200)
const URL = 'http://localhost:3001'
const names = ['Ash', 'Bo', 'Cy', 'Di', 'Ed', 'Fay', 'Gus', 'Hal']
const clients = []
const snaps = new Map()
const mk = (name, isHost, joinCode = '') => new Promise((resolve) => {
  const s = io(URL, { transports: ['websocket'] })
  const c = { s, name, id: '', code: joinCode }
  s.on('connect', () => { if (isHost) s.emit('create', { name }); else if (c.code) s.emit('join', { code: c.code, name }) })
  s.on('joined', (info) => {
    c.id = info.id; c.code = info.code
    s.emit('ready', { ready: true })
    resolve(c)
  })
  s.on('state', (snap) => { snaps.set(name, JSON.stringify(snap)) })
  clients.push(c)
})
const host = await mk(names[0], true)
for (let i = 1; i < 8; i++) await mk(names[i], false, host.code)
await sleep(2500)
host.s.emit('start')
await sleep(4000)
// let everyone walk a little so the world is not trivially static
for (const c of clients) { c.s.emit('input', { x: 0.6, z: 0.4, yaw: 0.3, run: true, posture: 'stand' }) }
await sleep(2500)
const bodies = [...snaps.entries()]
const sizes = bodies.map(([, s]) => s.length)
const first = bodies[0][1]
const identical = bodies.every(([, s]) => s === first)
const parsed = JSON.parse(first)
console.log('clients reporting a snapshot:', bodies.length, '/ 8')
console.log('snapshot bytes:', [...new Set(sizes)].join(', '), ' identical:', identical)
console.log('players in the snapshot:', parsed.players.length, ' state:', parsed.state)
console.log('crowd:', JSON.stringify(parsed.crowd), ' items in the world:', (parsed.items || []).length)
const pos = parsed.players.map(p => `${p.name}@${p.x},${p.z}`)
console.log('positions:', pos.join(' '))
const ok = bodies.length === 8 && identical && parsed.players.length === 8
console.log(ok ? 'PASS  all eight clients hold the same world' : 'FAIL  the clients disagree')
for (const c of clients) c.s.close()
srv.kill()
process.exit(ok ? 0 : 1)
