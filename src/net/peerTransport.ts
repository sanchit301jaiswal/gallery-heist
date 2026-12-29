// Host-authoritative transport for the static build.
//
// There is no server: the browser that creates the room is the authority. It
// runs the very same Room class the node server uses, ticks it on a fixed
// interval, and fans state out over PeerJS data channels. Guests send the same
// intents the socket client sends. Nothing above the Transport interface knows
// which one is in use.
import Peer, { type DataConnection } from 'peerjs'
import { Room } from '../../server/game.js'
import type { Transport, TransportEvent, Snapshot } from './types'

const PREFIX = 'ggh-'
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function newCode() {
  return Array.from({ length: 6 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('')
}

export class PeerTransport implements Transport {
  readonly name = 'peerjs'
  private peer: Peer | null = null
  private room: any = null
  private conns = new Map<string, DataConnection>()
  private listeners = new Set<(e: TransportEvent) => void>()
  private timer: ReturnType<typeof setInterval> | null = null
  private myId = ''
  private code = ''
  private seq = 0
  private isHost = false
  private privCache = ''

  private emit(e: TransportEvent) { this.listeners.forEach(fn => fn(e)) }
  on(fn: (e: TransportEvent) => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn) } }

  // --- host ---------------------------------------------------------------
  createRoom(name: string) {
    const code = newCode()
    this.code = code
    this.isHost = true
    this.myId = 'host'
    this.room = new Room(code)
    this.room.addPlayer('host', name)
    this.peer = new Peer(PREFIX + code, { debug: 0 })
    this.peer.on('open', () => {
      this.emit({ kind: 'status', status: 'connected' })
      this.emit({ kind: 'joined', info: { id: this.myId, code } })
      this.startLoop()
    })
    this.peer.on('error', (err: any) => {
      const msg = err?.type === 'unavailable-id'
        ? 'That room code is taken. Try creating again.'
        : 'Connection problem: ' + (err?.type || err?.message || 'unknown')
      this.emit({ kind: 'err', message: msg })
    })
    this.peer.on('connection', (conn) => {
      conn.on('data', (raw: any) => this.hostMessage(conn, raw))
      conn.on('close', () => {
        this.conns.delete(conn.peer)
        this.room?.removePlayer(conn.peer)
        this.broadcastState()
      })
    })
  }

  private hostMessage(conn: DataConnection, raw: any) {
    const m = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (!m || !this.room) return
    const id = conn.peer
    switch (m.t) {
      case 'join': {
        const res = this.room.addPlayer(id, m.name)
        if (res.error) { this.send(conn, { t: 'err', message: res.error }); return }
        this.conns.set(id, conn)
        this.send(conn, { t: 'joined', id, code: this.code })
        this.broadcastState()
        break
      }
      case 'team': this.room.setTeam(id, m.team); this.broadcastState(); break
      case 'color': this.room.setColor(id, m.index); this.broadcastState(); break
      case 'ready': this.room.setReady(id, m.ready); this.broadcastState(); break
      case 'start': this.reply(conn, this.room.start(id)); break
      case 'rematch': this.reply(conn, this.room.rematch(id)); break
      case 'input': this.room.input(id, m); break
      case 'act': this.reply(conn, this.room.act(id, m)); break
      case 'settings': this.reply(conn, this.room.setSettings(id, m)); this.broadcastState(); break
      case 'leave':
        this.room.removePlayer(id); this.conns.delete(id); this.broadcastState(); break
    }
  }

  private reply(conn: DataConnection, res: any) {
    if (res && res.error) this.send(conn, { t: 'err', message: res.error })
    else this.broadcastState()
  }

  private send(conn: DataConnection, msg: any) {
    try { if (conn.open) conn.send(JSON.stringify(msg)) } catch {}
  }

  private startLoop() {
    if (this.timer) clearInterval(this.timer)
    this.timer = setInterval(() => {
      const room = this.room
      if (!room) return
      room.tick(0.05)
      const events = room.drainEvents()
      const snap: Snapshot = room.snapshot()
      this.emit({ kind: 'state', snap })
      if (events.length) this.emit({ kind: 'events', events })
      const priv = room.privateFor(this.myId)
      const key = JSON.stringify(priv)
      if (key !== this.privCache) { this.privCache = key; this.emit({ kind: 'me', priv }) }
      for (const [id, conn] of this.conns) {
        this.send(conn, { t: 'state', snap })
        if (events.length) this.send(conn, { t: 'events', events })
        const p = room.privateFor(id)
        const pk = JSON.stringify(p)
        if ((conn as any)._pk !== pk) {
          ;(conn as any)._pk = pk
          this.send(conn, { t: 'me', priv: p })
        }
      }
    }, 50)
  }

  private broadcastState() {
    if (!this.room) return
    const snap = this.room.snapshot()
    this.emit({ kind: 'state', snap })
    for (const conn of this.conns.values()) this.send(conn, { t: 'state', snap })
  }

  // --- guest --------------------------------------------------------------
  joinRoom(code: string, name: string) {
    this.code = code.toUpperCase()
    this.isHost = false
    this.peer = new Peer({ debug: 0 })
    this.peer.on('open', () => {
      const conn = this.peer!.connect(PREFIX + this.code, { reliable: true })
      const myGuestId = 'g' + (++this.seq)
      this.myId = myGuestId
      conn.on('open', () => {
        this.emit({ kind: 'status', status: 'connected' })
        this.send(conn, { t: 'join', name, id: myGuestId })
      })
      conn.on('data', (raw: any) => {
        const m = typeof raw === 'string' ? JSON.parse(raw) : raw
        if (!m) return
        if (m.t === 'joined') this.emit({ kind: 'joined', info: { id: m.id, code: m.code } })
        else if (m.t === 'state') this.emit({ kind: 'state', snap: m.snap })
        else if (m.t === 'me') this.emit({ kind: 'me', priv: m.priv })
        else if (m.t === 'events') this.emit({ kind: 'events', events: m.events })
        else if (m.t === 'err') this.emit({ kind: 'err', message: m.message })
      })
      conn.on('close', () => this.emit({ kind: 'status', status: 'disconnected' }))
      conn.on('error', () => this.emit({ kind: 'err', message: 'Lost the host connection' }))
      this.conn = conn
    })
    this.peer.on('error', (err: any) => {
      const t = err?.type
      this.emit({ kind: 'err', message: t === 'peer-unavailable' ? 'No room with that code' : 'Connection problem: ' + (t || 'unknown') })
    })
  }

  private conn: DataConnection | null = null

  rejoinRoom(code: string, _id: string) { this.joinRoom(code, 'Rejoining') }

  // --- both ---------------------------------------------------------------
  private hostOrSend(msg: any, hostFn?: () => void) {
    if (this.isHost) { hostFn?.(); return }
    if (this.conn) this.send(this.conn, msg)
  }

  leaveRoom() {
    this.hostOrSend({ t: 'leave' }, () => { this.room?.removePlayer(this.myId); this.broadcastState() })
    this.close()
    this.emit({ kind: 'status', status: 'disconnected' })
  }

  setTeam(team: 'thief' | 'security') {
    this.hostOrSend({ t: 'team', team }, () => { this.room?.setTeam(this.myId, team); this.broadcastState() })
  }
  setColor(index: number) {
    this.hostOrSend({ t: 'color', index }, () => { this.room?.setColor(this.myId, index); this.broadcastState() })
  }
  setReady(ready: boolean) {
    this.hostOrSend({ t: 'ready', ready }, () => { this.room?.setReady(this.myId, ready); this.broadcastState() })
  }
  startMatch() {
    this.hostOrSend({ t: 'start' }, () => {
      const res = this.room?.start(this.myId)
      if (res?.error) this.emit({ kind: 'err', message: res.error })
      else this.broadcastState()
    })
  }
  rematch() {
    this.hostOrSend({ t: 'rematch' }, () => {
      const res = this.room?.rematch(this.myId)
      if (res?.error) this.emit({ kind: 'err', message: res.error })
      else this.broadcastState()
    })
  }
  sendInput(x: number, z: number, yaw: number, run: boolean, extra: Record<string, unknown> = {}) {
    const msg = { t: 'input', x, z, yaw, run, ...extra }
    if (this.isHost) this.room?.input(this.myId, msg)
    else if (this.conn) this.send(this.conn, msg)
  }
  sendSettings(patch: Record<string, unknown>) {
    const msg = { t: 'settings', ...patch }
    if (this.isHost) { const res = this.room?.setSettings(this.myId, patch); if (res?.error) this.emit({ kind: 'err', message: res.error }); this.broadcastState() }
    else if (this.conn) this.send(this.conn, msg)
  }
  sendAction(kind: string, payload: Record<string, unknown> = {}) {
    const msg = { t: 'act', kind, ...payload }
    if (this.isHost) {
      const res = this.room?.act(this.myId, msg)
      if (res?.error) this.emit({ kind: 'err', message: res.error })
    } else if (this.conn) this.send(this.conn, msg)
  }

  close() {
    if (this.timer) { clearInterval(this.timer); this.timer = null }
    try { this.conn?.close() } catch {}
    try { this.peer?.destroy() } catch {}
    this.peer = null
    this.conns.clear()
  }
}
