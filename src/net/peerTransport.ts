// Host-authoritative transport for the static build.
//
// There is no server: the browser that creates the room is the authority. It
// runs the very same Room class the node server uses, ticks it on a fixed
// interval, and fans state out over PeerJS data channels. Guests send the same
// intents the socket client sends. Nothing above the Transport interface knows
// which one is in use.
//
// Player identity is a client-held token, not the peer id: a peer id changes
// every time the browser reconnects, and a seat has to survive that. The host
// keys its room by token, so a guest that drops (refresh, flaky wifi, a
// backgrounded tab) rejoins the same seat, with the same team, position and
// inventory, instead of either losing it or taking a second one.
import Peer, { type DataConnection } from 'peerjs'
import { Room } from '../../server/game.js'
import type { Transport, TransportEvent, Snapshot } from './types'

const PREFIX = 'ggh-'
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const TICK_MS = 50
const STALE_MS = 5000           // guest: no snapshot for this long => the host is gone
const RECONNECT_WINDOW = 25000  // guest: how long to keep trying to get back in
const RECONNECT_EVERY = 2000
const GONE_AFTER = 2            // "no such room" answers in a row before calling it over
const CLAIM_AFTER = 7000        // guest: how long the room may be silent before a survivor takes it
const CLAIM_STAGGER = 600       // each survivor waits a little longer than the one before it
const SEAT_GRACE_MS = 40000     // host: how long a dropped guest keeps their seat
const JOIN_TIMEOUT = 12000      // guest: give up on a code that never answers
const SEAT_KEY = 'ggh_seat'

function newCode() {
  return Array.from({ length: 6 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('')
}

function newToken() {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID().replace(/-/g, '').slice(0, 12)
  } catch {}
  return Math.random().toString(36).slice(2, 8) + Math.random().toString(36).slice(2, 8)
}

interface Seat { code: string; token: string; name: string }

function readSeat(): Seat | null {
  try {
    const raw = sessionStorage.getItem(SEAT_KEY)
    if (!raw) return null
    const s = JSON.parse(raw)
    if (s && typeof s.code === 'string' && typeof s.token === 'string') return s as Seat
  } catch {}
  return null
}

function writeSeat(s: Seat | null) {
  try {
    if (s) sessionStorage.setItem(SEAT_KEY, JSON.stringify(s))
    else sessionStorage.removeItem(SEAT_KEY)
  } catch {}
}

export class PeerTransport implements Transport {
  readonly name = 'peerjs'
  private peer: Peer | null = null
  private room: any = null
  /** the last snapshot the host sent, kept so a survivor can rebuild the round */
  private lastSnap: any = null
  /** what this client's own private state is, so it can hand it to a new host */
  privSource: (() => any) | null = null
  private claiming = false
  /** bumped on every connection attempt: a late event from a dead link is ignored */
  private gen = 0
  private claimFrom = 0
  private conns = new Map<string, DataConnection>()      // playerId -> connection
  private owner = new Map<string, string>()              // peer id -> playerId
  private grace = new Map<string, number>()              // playerId -> seat expiry
  private listeners = new Set<(e: TransportEvent) => void>()
  private timer: ReturnType<typeof setInterval> | null = null
  private myId = ''
  private code = ''
  private playerName = ''
  private token = ''
  private isHost = false
  private privCache = ''
  private conn: DataConnection | null = null
  private joinTimer: ReturnType<typeof setTimeout> | null = null
  private watchdog: ReturnType<typeof setInterval> | null = null
  private reconnectTimer: ReturnType<typeof setInterval> | null = null
  private lastStateAt = 0
  private joined = false
  private quiet = false          // reconnect attempt: do not shout about failures
  private goneCount = 0
  private dead = false
  private reconnecting = false
  private byeHandler: (() => void) | null = null

  // once the room is gone, a snapshot still in flight must not resurrect it
  private emit(e: TransportEvent) {
    if (this.dead && (e.kind === 'state' || e.kind === 'me' || e.kind === 'events' || e.kind === 'joined')) return
    this.listeners.forEach(fn => fn(e))
  }
  on(fn: (e: TransportEvent) => void) { this.listeners.add(fn); return () => { this.listeners.delete(fn) } }

  // --- host ---------------------------------------------------------------
  createRoom(name: string) {
    if (this.isHost && this.peer) return
    this.dead = false
    this.reconnecting = false
    this.playerName = String(name || 'Host').slice(0, 16)
    this.isHost = true
    this.token = newToken()
    this.myId = this.token
    this.code = newCode()
    this.room = new Room(this.code)
    this.room.addPlayer(this.token, this.playerName)
    this.openHost(0)
  }

  private openHost(attempt: number) {
    const peer = new Peer(PREFIX + this.code, { debug: 0 })
    this.peer = peer
    peer.on('open', () => {
      this.emit({ kind: 'status', status: 'connected' })
      this.emit({ kind: 'joined', info: { id: this.myId, code: this.code } })
      writeSeat({ code: this.code, token: this.token, name: this.playerName })
      this.startLoop()
      this.watchUnload()
    })
    peer.on('error', (err: any) => {
      const type = err?.type
      if (type === 'unavailable-id' && attempt < 4) {
        // that code is in use by another live room: take a fresh one
        try { peer.destroy() } catch {}
        this.code = newCode()
        if (this.room) this.room.code = this.code
        this.openHost(attempt + 1)
        return
      }
      // On the host's own peer, peer-unavailable means a guest it was dialling
      // is gone. The seat grace already covers that, and a red banner reading
      // "lost its connection" over the win screen is worse than silence.
      if (type === 'peer-unavailable') return
      this.emit({ kind: 'err', message: type === 'unavailable-id'
        ? 'That room code is taken. Try creating the room again.'
        : 'The room lost its connection to the match service: ' + (type || 'unknown') })
    })
    peer.on('disconnected', () => { try { peer.reconnect() } catch {} })
    peer.on('connection', (conn) => this.accept(conn))
  }

  private accept(conn: DataConnection) {
    conn.on('data', (raw: any) => this.hostMessage(conn, raw))
    conn.on('close', () => this.dropConn(conn))
    conn.on('error', () => this.dropConn(conn))
  }

  private hostMessage(conn: DataConnection, raw: any) {
    let m: any = raw
    if (typeof raw === 'string') { try { m = JSON.parse(raw) } catch { return } }
    if (!m || !this.room) return
    const peerId = conn.peer
    const id = this.owner.get(peerId) || ''

    switch (m.t) {
      case 'join': {
        const token = String(m.token || '').slice(0, 32)
        const name = String(m.name || 'Guest').slice(0, 16)
        if (!token) { this.send(conn, { t: 'err', message: 'Bad join request' }); return }
        const existing = this.room.players.get(token)
        if (existing) {
          // a seat that is still here: hand it back rather than taking a new one
          this.conns.set(token, conn)
          this.owner.set(peerId, token)
          this.grace.delete(token)
          this.send(conn, { t: 'joined', id: token, code: this.code, rejoined: true })
          this.broadcastState()
          return
        }
        if (this.room.state !== 'lobby') {
          this.refuse(conn, this.room.state === 'ended' ? 'That match is over' : 'That match already started')
          return
        }
        const res = this.room.addPlayer(token, name)
        if (res.error) { this.refuse(conn, res.error); return }
        this.conns.set(token, conn)
        this.owner.set(peerId, token)
        this.send(conn, { t: 'joined', id: token, code: this.code })
        this.broadcastState()
        break
      }
      case 'color': if (id) { this.room.setColor(m.target || id, m.index, id); this.broadcastState() } break
      case 'randomise': if (id) this.reply(conn, this.room.randomise(id)); break
      case 'ready': if (id) { this.room.setReady(id, m.ready); this.broadcastState() } break
      case 'settings': if (id) { this.reply(conn, this.room.setSettings(id, m)); this.broadcastState() } break
      case 'start': if (id) this.reply(conn, this.room.start(id)); break
      case 'rematch': if (id) this.reply(conn, this.room.rematch(id)); break
      case 'input': if (id) this.room.input(id, m); break
      case 'act': if (id) this.reply(conn, this.room.act(id, m)); break
      case 'privreq': this.send(conn, { t: 'priv', priv: this.privSource ? this.privSource() : null }); break
      case 'priv': if (id && m.priv) this.room.restorePrivate(id, m.priv); break
      case 'leave':
        if (id) {
          this.room.removePlayer(id)
          this.conns.delete(id)
          this.owner.delete(peerId)
          this.grace.delete(id)
          this.broadcastState()
        }
        break
      case 'bye':
        // the tab is closing: free the seat now instead of after the grace period
        if (id) {
          this.room.removePlayer(id)
          this.conns.delete(id)
          this.owner.delete(peerId)
          this.grace.delete(id)
          this.broadcastState()
        }
        break
    }
  }

  private refuse(conn: DataConnection, message: string) {
    this.send(conn, { t: 'err', message })
    setTimeout(() => { try { conn.close() } catch {} }, 80)
  }

  private dropConn(conn: DataConnection) {
    const id = this.owner.get(conn.peer)
    this.owner.delete(conn.peer)
    if (!id) return
    if (this.conns.get(id) === conn) this.conns.delete(id)
    if (this.room?.state === 'playing') {
      // keep the seat: they may be refreshing or on a bad line
      this.grace.set(id, Date.now() + SEAT_GRACE_MS)
      const p = this.room.players.get(id)
      if (p) { p.ix = 0; p.iz = 0; p.moving = false }
    } else {
      this.room?.removePlayer(id)
    }
    this.broadcastState()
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
    let last = Date.now()
    this.timer = setInterval(() => {
      const room = this.room
      if (!room) return
      const now = Date.now()
      let elapsed = now - last
      last = now
      if (elapsed > 1000) elapsed = 1000     // a backgrounded tab must not warp the match
      let steps = Math.max(1, Math.round(elapsed / TICK_MS))
      if (steps > 20) steps = 20
      for (let i = 0; i < steps; i++) room.tick(TICK_MS / 1000)
      const events = room.drainEvents()
      const snap: Snapshot = room.snapshot()
      this.emit({ kind: 'state', snap })
      if (events.length) this.emit({ kind: 'events', events })
      const priv = room.privateFor(this.myId)
      const key = JSON.stringify(priv)
      if (key !== this.privCache) { this.privCache = key; this.emit({ kind: 'me', priv }) }
      for (const [id, until] of this.grace) {
        if (now > until) { this.grace.delete(id); room.removePlayer(id) }
      }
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
    }, TICK_MS)
  }

  private broadcastState() {
    if (!this.room) return
    const snap = this.room.snapshot()
    this.emit({ kind: 'state', snap })
    for (const conn of this.conns.values()) this.send(conn, { t: 'state', snap })
  }

  private watchUnload() {
    if (this.byeHandler || typeof window === 'undefined') return
    this.byeHandler = () => {
      for (const conn of this.conns.values()) this.send(conn, { t: 'bye' })
    }
    window.addEventListener('pagehide', this.byeHandler)
    window.addEventListener('beforeunload', this.byeHandler)
  }

  // --- guest --------------------------------------------------------------
  joinRoom(code: string, name: string) {
    const c = String(code || '').toUpperCase().trim()
    if (!/^[A-Z0-9]{6}$/.test(c)) {
      this.emit({ kind: 'err', message: 'Room codes are six characters' })
      return
    }
    this.dead = false
    this.reconnecting = false
    const seat = readSeat()
    this.code = c
    this.playerName = String(name || 'Guest').slice(0, 16)
    this.isHost = false
    this.token = seat && seat.code === c ? seat.token : newToken()
    this.myId = this.token
    this.quiet = false
    this.goneCount = 0
    this.attemptJoin()
  }

  private attemptJoin() {
    const myGen = ++this.gen
    this.teardownPeer()
    this.joined = false
    this.emit({ kind: 'status', status: 'connecting' })

    const peer = new Peer({ debug: 0 })
    this.peer = peer
    let settled = false

    const fail = (message: string) => {
      if (settled || myGen !== this.gen) return
      settled = true
      if (this.joinTimer) { clearTimeout(this.joinTimer); this.joinTimer = null }
      this.teardownPeer()
      if (!this.quiet && !this.reconnecting) {
        this.emit({ kind: 'err', message })
        this.emit({ kind: 'status', status: 'disconnected' })
      }
    }

    this.joinTimer = setTimeout(() => fail('No room answered. Check the code, and that the host still has the tab open.'), JOIN_TIMEOUT)

    peer.on('open', () => {
      if (this.peer !== peer) return
      const conn = peer.connect(PREFIX + this.code, { reliable: true })
      this.conn = conn
      conn.on('open', () => { this.send(conn, { t: 'join', name: this.playerName, token: this.token }) })
      conn.on('data', (raw: any) => {
        if (myGen !== this.gen) return
        let m: any = raw
        if (typeof raw === 'string') { try { m = JSON.parse(raw) } catch { return } }
        if (!m) return
        if (m.t === 'joined') {
          settled = true
          if (this.joinTimer) { clearTimeout(this.joinTimer); this.joinTimer = null }
          this.joined = true
          this.quiet = false
          this.reconnecting = false
          this.goneCount = 0
          if (this.reconnectTimer) { clearInterval(this.reconnectTimer); this.reconnectTimer = null }
          this.lastStateAt = Date.now()
          writeSeat({ code: this.code, token: this.token, name: this.playerName })
          this.emit({ kind: 'joined', info: { id: m.id, code: m.code, rejoined: !!m.rejoined } })
          this.emit({ kind: 'status', status: 'connected' })
          this.startWatchdog()
        } else if (m.t === 'state') {
          this.lastStateAt = Date.now()
          this.lastSnap = m.snap
          this.emit({ kind: 'state', snap: m.snap })
        } else if (m.t === 'me') this.emit({ kind: 'me', priv: m.priv })
        else if (m.t === 'events') this.emit({ kind: 'events', events: m.events })
        else if (m.t === 'err') {
          settled = true
          if (this.joinTimer) { clearTimeout(this.joinTimer); this.joinTimer = null }
          this.teardownPeer()
          this.joined = false
          if (!this.quiet && !this.reconnecting) {
            this.emit({ kind: 'err', message: m.message })
            this.emit({ kind: 'status', status: 'disconnected' })
          }
        } else if (m.t === 'bye') {
          this.lost('The host left the room. The match has ended.')
        }
      })
      conn.on('close', () => { if (myGen === this.gen) this.onLinkLost() })
      conn.on('error', () => { if (myGen === this.gen) this.onLinkLost() })
    })

    peer.on('error', (err: any) => {
      const type = err?.type
      if (type === 'peer-unavailable') {
        // the broker has no such room: either a wrong code, or the host is gone
        this.goneCount++
        if (this.quiet && this.goneCount >= GONE_AFTER) {
          // "no such room" does not mean the round is over any more: it may mean
          // the host is gone and a survivor is about to take the room over. Only
          // give up once the claim window has passed and the claim has failed.
          if (Date.now() < this.claimFrom) return
          if (!this.isHost && this.lastSnap && this.lastSnap.state === 'playing') {
            this.claimRoom()
            return
          }
          if (this.reconnectTimer) { clearInterval(this.reconnectTimer); this.reconnectTimer = null }
          this.lost('The host left the room. The match has ended.')
          return
        }
        fail('No room with that code')
      }
      else if (type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed') {
        fail('Could not reach the match service. Check your connection and try again.')
      } else if (!this.joined) fail('Connection problem: ' + (type || 'unknown'))
    })
  }

  private onLinkLost() {
    if (!this.joined) {
      if (!this.quiet) this.emit({ kind: 'status', status: 'disconnected' })
      return
    }
    this.joined = false
    this.emit({ kind: 'status', status: 'disconnected' })
    this.beginReconnect()
  }

  private startWatchdog() {
    if (this.watchdog) clearInterval(this.watchdog)
    this.lastStateAt = Date.now()
    this.watchdog = setInterval(() => {
      if (!this.joined) return
      if (Date.now() - this.lastStateAt > STALE_MS) {
        this.joined = false
        this.emit({ kind: 'status', status: 'disconnected' })
        this.beginReconnect()
      }
    }, 1000)
  }

  private beginReconnect() {
    if (this.reconnectTimer) return
    this.goneCount = 0
    const deadline = Date.now() + RECONNECT_WINDOW
    this.quiet = true
    this.reconnecting = true
    // a survivor may take the room over: the broker will only let one peer hold
    // the room's id, so it is the lock that keeps two hosts from existing
    const idx = this.seatIndex()
    this.claimFrom = Date.now() + CLAIM_AFTER + idx * CLAIM_STAGGER
    const attempt = () => {
      if (!this.claiming && Date.now() > this.claimFrom && this.lastSnap && this.lastSnap.state === 'playing') {
        this.claimRoom()
        return
      }
      if (Date.now() > deadline) {
        if (this.reconnectTimer) { clearInterval(this.reconnectTimer); this.reconnectTimer = null }
        this.lost('Lost the room. The host may have closed the tab, so the match is over.')
        return
      }
      this.attemptJoin()
    }
    this.reconnectTimer = setInterval(attempt, RECONNECT_EVERY)
    attempt()
  }

  /** Where this client sits in the room, so the survivors do not all claim at once. */
  private seatIndex() {
    const players = this.lastSnap?.players || []
    const i = players.findIndex((p: any) => p.id === this.myId)
    return i < 0 ? players.length : i
  }

  /**
   * Take the room over.
   *
   * The room's peer id IS the code, and only one peer can hold it, so the
   * broker is the lock: if the old host is alive - or another survivor already
   * won the race - registering the id fails with unavailable-id and this client
   * goes back to trying to join. Split brain is not something to be careful
   * about later; it is not possible to get past this step.
   */
  private claimRoom() {
    if (this.claiming || this.isHost) return
    this.claiming = true
    const code = this.code
    const peer = new Peer(PREFIX + code, { debug: 0 })
    let settled = false
    const giveUp = () => {
      if (settled) return
      settled = true
      this.claiming = false
      try { peer.destroy() } catch {}
      // somebody else holds the room: keep trying to join whoever it is, and if
      // the window runs out the reconnect loop will end the match honestly
      if (this.reconnectTimer) this.attemptJoin()
      else if (this.dead) return
    }
    peer.on('open', () => {
      if (settled) { try { peer.destroy() } catch {}; return }
      settled = true
      this.claiming = false
      this.peer = peer
      this.gen++
      this.isHost = true
      this.joined = true
      // the reconnect attempts that failed left an error on screen; the round is
      // running again, so take it down
      this.emit({ kind: 'err', message: '' })
      this.quiet = false
      this.reconnecting = false
      if (this.reconnectTimer) { clearInterval(this.reconnectTimer); this.reconnectTimer = null }
      const room = new Room(code)
      const res = room.restore(this.lastSnap, this.myId)
      if (res.error) { this.lost('The room could not be rebuilt.'); return }
      this.room = room
      // my own private state is here already; everyone else's arrives on request
      if (this.privSource) { try { room.restorePrivate(this.myId, this.privSource()) } catch {} }
      peer.on('connection', (conn) => this.accept(conn))
      peer.on('error', (err: any) => {
        if (err?.type === 'peer-unavailable') return
        this.emit({ kind: 'err', message: 'The room lost its connection to the match service: ' + (err?.type || 'unknown') })
      })
      peer.on('disconnected', () => { try { peer.reconnect() } catch {} })
      writeSeat({ code, token: this.token, name: this.playerName })
      this.emit({ kind: 'joined', info: { id: this.myId, code, hosted: true } })
      this.emit({ kind: 'status', status: 'connected' })
      this.startLoop()
      this.watchUnload()
      this.askPrivate()
    })
    peer.on('error', (err: any) => {
      if (err?.type === 'unavailable-id') { giveUp(); return }
      if (err?.type === 'peer-unavailable') { giveUp(); return }
      giveUp()
    })
    // if the broker never answers, do not sit here forever
    setTimeout(() => { if (!settled) giveUp() }, 8000)
  }

  /** Ask every connected player for the private state a snapshot cannot carry. */
  private askPrivate() {
    for (const conn of this.conns.values()) this.send(conn, { t: 'privreq' })
  }

  private lost(message: string) {
    this.dead = true
    this.reconnecting = false
    this.stopAll()
    writeSeat(null)
    this.emit({ kind: 'lost', message })
    this.emit({ kind: 'status', status: 'disconnected' })
  }

  rejoinRoom(code: string, _id: string) {
    this.dead = false
    const seat = readSeat()
    if (!seat || seat.code !== String(code || '').toUpperCase().trim()) return
    this.code = seat.code
    this.playerName = seat.name
    this.token = seat.token
    this.myId = seat.token
    this.isHost = false
    this.quiet = false
    this.attemptJoin()
  }

  // --- both ---------------------------------------------------------------
  private hostOrSend(msg: any, hostFn?: () => void) {
    if (this.isHost) { hostFn?.(); return }
    if (this.conn) this.send(this.conn, msg)
  }

  leaveRoom() {
    this.dead = true
    this.hostOrSend({ t: 'leave' }, () => {
      if (this.room) { this.room.removePlayer(this.myId); this.broadcastState() }
    })
    this.stopAll()
    writeSeat(null)
    this.emit({ kind: 'status', status: 'disconnected' })
  }

  setColor(index: number, target?: string) {
    const t = target || this.myId
    this.hostOrSend({ t: 'color', index, target: t }, () => { this.room?.setColor(t, index, this.myId); this.broadcastState() })
  }
  randomise() {
    this.hostOrSend({ t: 'randomise' }, () => {
      const res = this.room?.randomise(this.myId)
      if (res?.error) this.emit({ kind: 'err', message: res.error })
      else this.broadcastState()
    })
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
    // the blend verbs (posture, stroll, jump) ride along with the input, so a
    // transport that drops them silently kills sit, stroll and stare
    const msg = { t: 'input', x, z, yaw, run, ...extra }
    if (this.isHost) this.room?.input(this.myId, msg)
    else if (this.conn) this.send(this.conn, msg)
  }
  sendPrivate(priv: any) {
    if (this.isHost) { this.room?.restorePrivate(this.myId, priv); return }
    if (this.conn) this.send(this.conn, { t: 'priv', priv })
  }
  sendSettings(patch: Record<string, unknown>) {
    const msg = { t: 'settings', ...patch }
    if (this.isHost) {
      const res = this.room?.setSettings(this.myId, patch)
      if (res?.error) this.emit({ kind: 'err', message: res.error })
      this.broadcastState()
    } else if (this.conn) this.send(this.conn, msg)
  }
  sendAction(kind: string, payload: Record<string, unknown> = {}) {
    const msg = { t: 'act', kind, ...payload }
    if (this.isHost) {
      const res = this.room?.act(this.myId, msg)
      if (res?.error) this.emit({ kind: 'err', message: res.error })
    } else if (this.conn) this.send(this.conn, msg)
  }

  /** drop this peer and its connection, but leave the reconnect loop alone */
  private teardownPeer() {
    if (this.watchdog) { clearInterval(this.watchdog); this.watchdog = null }
    if (this.joinTimer) { clearTimeout(this.joinTimer); this.joinTimer = null }
    const conn = this.conn
    this.conn = null
    try { conn?.close() } catch {}
    const peer = this.peer
    this.peer = null
    try { peer?.destroy() } catch {}
  }

  private cleanupPeer() {
    if (this.reconnectTimer) { clearInterval(this.reconnectTimer); this.reconnectTimer = null }
    this.teardownPeer()
  }

  private stopAll() {
    this.joined = false
    this.quiet = false
    if (this.timer) { clearInterval(this.timer); this.timer = null }
    if (this.watchdog) { clearInterval(this.watchdog); this.watchdog = null }
    if (this.reconnectTimer) { clearInterval(this.reconnectTimer); this.reconnectTimer = null }
    if (this.joinTimer) { clearTimeout(this.joinTimer); this.joinTimer = null }
    if (this.byeHandler) {
      window.removeEventListener('pagehide', this.byeHandler)
      window.removeEventListener('beforeunload', this.byeHandler)
      this.byeHandler = null
    }
    try { this.conn?.close() } catch {}
    this.conn = null
    for (const c of this.conns.values()) { try { c.close() } catch {} }
    this.conns.clear()
    this.owner.clear()
    this.grace.clear()
    try { this.peer?.destroy() } catch {}
    this.peer = null
    this.room = null
    this.privCache = ''
  }

  close() {
    this.stopAll()
  }
}
