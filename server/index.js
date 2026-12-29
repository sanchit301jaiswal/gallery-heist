import express from 'express'
import http from 'node:http'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Server } from 'socket.io'
import { Room } from './game.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const PORT = process.env.PORT || 3001

const app = express()
const server = http.createServer(app)
const io = new Server(server, {
  cors: { origin: true, credentials: true },
  pingInterval: 10000,
  pingTimeout: 20000
})

const rooms = new Map()
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function newCode() {
  let c
  do {
    c = Array.from({ length: 6 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('')
  } while (rooms.has(c))
  return c
}

const TICK_MS = 50
setInterval(() => {
  const now = Date.now()
  for (const [code, room] of rooms) {
    try {
      room.tick(TICK_MS / 1000)
      const events = room.drainEvents()
      const snap = room.snapshot()
      io.to(code).emit('state', snap)
      if (events.length) io.to(code).emit('events', events)
      for (const [id, p] of room.players) {
        const priv = JSON.stringify({ ph: p.photos, fo: p.forgeries, ca: p.carrying })
        if (p._privCache !== priv) {
          p._privCache = priv
          const sock = io.sockets.sockets.get(id)
          if (sock) sock.emit('me', { photos: p.photos, forgeries: p.forgeries, carrying: p.carrying })
        }
        if (p.disconnected && now - p.disconnectedAt > 60000) room.removePlayer(id)
      }
      if (room.state === 'empty') rooms.delete(code)
    } catch (err) {
      console.error('tick error', code, err)
    }
  }
}, TICK_MS)

io.on('connection', (socket) => {
  socket.data.room = null

  const join = (room, name) => {
    const res = room.addPlayer(socket.id, name)
    if (res.error) { socket.emit('err', { message: res.error }); return false }
    socket.data.room = room.code
    socket.join(room.code)
    socket.emit('joined', { id: socket.id, code: room.code, you: res.player })
    io.to(room.code).emit('state', room.snapshot())
    return true
  }

  socket.on('create', ({ name } = {}) => {
    const code = newCode()
    const room = new Room(code)
    rooms.set(code, room)
    join(room, name)
  })

  socket.on('join', ({ code, name } = {}) => {
    const c = String(code || '').toUpperCase().trim()
    const room = rooms.get(c)
    if (!room) { socket.emit('err', { message: 'No room with that code' }); return }
    if (room.state !== 'lobby') { socket.emit('err', { message: 'That match already started' }); return }
    join(room, name)
  })

  socket.on('rejoin', ({ code, id } = {}) => {
    const room = rooms.get(String(code || '').toUpperCase())
    if (!room) { socket.emit('err', { message: 'Room is gone' }); return }
    const p = room.players.get(id)
    if (!p) { socket.emit('err', { message: 'Your seat is gone' }); return }
    room.players.delete(id)
    p.id = socket.id
    p.disconnected = false
    room.players.set(socket.id, p)
    if (room.hostId === id) room.hostId = socket.id
    socket.data.room = room.code
    socket.join(room.code)
    socket.emit('joined', { id: socket.id, code: room.code, you: p, rejoined: true })
    io.to(room.code).emit('state', room.snapshot())
  })

  function withRoom(fn) {
    const room = rooms.get(socket.data.room)
    if (!room) return
    fn(room)
  }
  function reply(res) {
    if (res && res.error) socket.emit('err', { message: res.error })
  }

  socket.on('team', ({ team } = {}) => withRoom(r => r.setTeam(socket.id, team)))
  socket.on('color', ({ index } = {}) => withRoom(r => r.setColor(socket.id, index)))
  socket.on('ready', ({ ready } = {}) => withRoom(r => r.setReady(socket.id, ready)))
  socket.on('start', () => withRoom(r => reply(r.start(socket.id))))
  socket.on('rematch', () => withRoom(r => reply(r.rematch(socket.id))))
  socket.on('settings', (patch) => withRoom(r => reply(r.setSettings(socket.id, patch || {}))))
  socket.on('input', (msg) => withRoom(r => r.input(socket.id, msg || {})))
  socket.on('act', (msg) => withRoom(r => reply(r.act(socket.id, msg || {}))))

  socket.on('leave', () => {
    const room = rooms.get(socket.data.room)
    if (room) { room.removePlayer(socket.id); io.to(room.code).emit('state', room.snapshot()) }
    socket.data.room = null
  })

  socket.on('disconnect', () => {
    const room = rooms.get(socket.data.room)
    if (!room) return
    const p = room.players.get(socket.id)
    if (!p) return
    if (room.state === 'playing') {
      p.disconnected = true
      p.disconnectedAt = Date.now()
      p.ix = 0; p.iz = 0; p.moving = false
    } else {
      room.removePlayer(socket.id)
    }
    io.to(room.code).emit('state', room.snapshot())
  })
})

app.get('/healthz', (req, res) => res.json({ ok: true, rooms: rooms.size, players: [...rooms.values()].reduce((a, r) => a + r.players.size, 0) }))

const dist = path.join(root, 'dist')
if (fs.existsSync(dist)) {
  app.use(express.static(dist))
  // express 5 removed the '*' string route; a plain fallback middleware is the
  // supported way to serve the SPA shell
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/socket.io')) return next()
    res.sendFile(path.join(dist, 'index.html'))
  })
}

server.listen(PORT, () => console.log('gallery-heist server on :' + PORT))
