import {
  PAINTINGS, TOTAL_VALUE, BENCHES, SPAWNS, ESCAPE, PLAYER_RADIUS,
  WALK_SPEED, RUN_SPEED, moveTo, dist, segmentBlock, GALLERY_OF
} from '../shared/world.js'

const COLORS = [
  '#c8553d', '#2f7d8c', '#8e6bbf', '#d9a441', '#4b8f5e',
  '#c2568f', '#5a6fb0', '#b4632a'
]
const NPC_COLORS = ['#8a7f6d', '#6d7a8a', '#8a6d78', '#7a8a6d', '#6f6a8a', '#8a826d']

const SUSPICIOUS = 25
// An officer's torch. A beam that falls on a thief marks them and drags the
// eye to them fast; walls stop it, and a crowd blunts it, so the thief always
// has something to do about it.
const TORCH = { range: 9.5, cos: Math.cos(0.40) }
const DETAIN_TIME = 9

let npcSeq = 0

const NPC_ROUTES = [
  [[-3, -20], [3, -14], [3, -4], [3, 4], [0, 12], [-3, 4], [-3, -6], [-3, -18]],
  [[6, 18], [6, 10], [4, 2], [10, 0], [18, 0], [24, 3], [18, -3], [10, 3], [6, 12]],
  [[-6, -18], [-6, -10], [-4, -2], [-10, 0], [-18, 0], [-24, -4], [-18, 4], [-10, -3], [-6, -12]],
  [[2, 22], [2, 14], [0, 6], [-6, 2], [-14, 2], [-14, -4], [-6, -3], [0, -8], [2, 6], [2, 18]],
  [[-2, -24], [2, -18], [6, -12], [6, -4], [0, -2], [-6, -4], [-6, -14], [-2, -22]],
  [[18, 6], [12, 6], [10, 0], [14, -5], [22, -5], [24, 0], [22, 6]]
]

function makeNpc(i) {
  const route = NPC_ROUTES[i % NPC_ROUTES.length]
  const start = route[0]
  return {
    id: 'npc' + (++npcSeq),
    x: start[0] + (Math.random() - 0.5), z: start[1] + (Math.random() - 0.5),
    yaw: 0, moving: true, i: 1, route,
    speed: 1.0 + Math.random() * 0.5,
    color: NPC_COLORS[i % NPC_COLORS.length],
    scale: 0.94 + Math.random() * 0.12
  }
}

export class Room {
  constructor(code, opts = {}) {
    this.code = code
    this.hostId = null
    this.state = 'lobby'
    this.players = new Map()
    this.duration = opts.duration || 300
    this.timeLeft = this.duration
    this.target = Math.round(TOTAL_VALUE * (opts.targetRatio || 0.4))
    this.paintings = new Map(PAINTINGS.map(p => [p.id, { id: p.id, state: 'original', exposed: false, fakeQuality: 0 }]))
    this.scores = { thieves: 0, security: 0 }
    this.winner = null
    this.npcs = []
    this.spawnNpcs()
    this.events = []
    this.createdAt = Date.now()
    this.tickCount = 0
  }

  // --- membership ----------------------------------------------------------
  /** crowd size scales with the match: a full house needs real cover */
  npcTarget() {
    return Math.max(6, Math.min(20, 4 + this.players.size * 2))
  }

  spawnNpcs() {
    const n = this.npcTarget()
    this.npcs = Array.from({ length: n }, (_, i) => makeNpc(i))
  }

  nextTeam() {
    let thieves = 0, sec = 0
    for (const p of this.players.values()) { if (p.team === 'thief') thieves++; else sec++ }
    return thieves <= sec ? 'thief' : 'security'
  }

  addPlayer(id, name) {
    if (this.players.size >= 8) return { error: 'Room is full (8 players max)' }
    const team = this.nextTeam()
    const idx = this.players.size
    const spawns = SPAWNS[team]
    const s = spawns[idx % spawns.length]
    const p = {
      id, name: (name || 'Guest').slice(0, 16), team,
      ready: false, color: COLORS[idx % COLORS.length], colorIndex: idx % COLORS.length,
      x: s[0], z: s[1], yaw: team === 'thief' ? Math.PI : 0,
      ix: 0, iz: 0, run: false, moving: false,
      suspicion: 0, cover: 0, lastAction: 0, photos: [], forgeries: {},
      torch: false, lit: false, litBy: null, aimX: 0, aimZ: 1,
      carrying: null, detained: 0,
      stats: { banked: 0, value: 0, arrests: 0, found: 0, restored: 0, photos: 0, forgeriesMade: 0 }
    }
    this.players.set(id, p)
    if (!this.hostId) this.hostId = id
    return { player: p }
  }

  removePlayer(id) {
    const p = this.players.get(id)
    if (p && p.carrying) {
      const paint = this.paintings.get(p.carrying)
      if (paint) { paint.state = 'original'; paint.exposed = false }
    }
    this.players.delete(id)
    if (this.hostId === id) {
      const next = this.players.keys().next()
      this.hostId = next.done ? null : next.value
    }
    if (this.players.size === 0) this.state = 'empty'
  }

  setTeam(id, team) {
    const p = this.players.get(id)
    if (!p || this.state !== 'lobby') return
    if (team !== 'thief' && team !== 'security') return
    p.team = team
    const spawns = SPAWNS[team]
    const s = spawns[Math.floor(Math.random() * spawns.length)]
    p.x = s[0]; p.z = s[1]
  }

  setColor(id, index) {
    const p = this.players.get(id)
    if (!p || this.state !== 'lobby') return
    const i = Math.max(0, Math.min(COLORS.length - 1, index | 0))
    p.colorIndex = i; p.color = COLORS[i]
  }

  setReady(id, ready) {
    const p = this.players.get(id)
    if (p) p.ready = !!ready
  }

  start(id) {
    if (id !== this.hostId) return { error: 'Only the host can start the match' }
    const thieves = [...this.players.values()].filter(p => p.team === 'thief').length
    const sec = [...this.players.values()].filter(p => p.team === 'security').length
    if (thieves < 1) return { error: 'Need at least one thief' }
    if (sec < 1) return { error: 'Need at least one security officer' }
    this.resetRound()
    this.state = 'playing'
    this.pushEvent({ type: 'start' })
    return {}
  }

  rematch(id) {
    if (id !== this.hostId) return { error: 'Only the host can start a rematch' }
    this.state = 'lobby'
    this.winner = null
    for (const p of this.players.values()) p.ready = false
    this.resetRound()
    return {}
  }

  resetRound() {
    this.spawnNpcs()
    this.timeLeft = this.duration
    this.scores = { thieves: 0, security: 0 }
    this.winner = null
    for (const [pid] of this.paintings) this.paintings.set(pid, { id: pid, state: 'original', exposed: false, fakeQuality: 0 })
    for (const p of this.players.values()) {
      p.suspicion = 0; p.cover = 0; p.photos = []; p.forgeries = {}; p.carrying = null; p.detained = 0
      p.torch = false; p.lit = false; p.litBy = null
      p.stats = { banked: 0, value: 0, arrests: 0, found: 0, restored: 0, photos: 0, forgeriesMade: 0 }
      const spawns = SPAWNS[p.team] || SPAWNS.thief
      const s = spawns[Math.floor(Math.random() * spawns.length)]
      p.x = s[0]; p.z = s[1]
      p.yaw = p.team === 'thief' ? Math.PI : 0
    }
  }

  pushEvent(e) {
    this.events.push({ ...e, t: Date.now() })
    if (this.events.length > 40) this.events.shift()
  }

  drainEvents() {
    const e = this.events
    this.events = []
    return e
  }

  // --- input ---------------------------------------------------------------
  input(id, msg) {
    const p = this.players.get(id)
    if (!p || this.state !== 'playing') return
    if (p.detained > 0) { p.ix = 0; p.iz = 0; return }
    let ix = Number(msg.x) || 0, iz = Number(msg.z) || 0
    const m = Math.hypot(ix, iz)
    if (m > 1) { ix /= m; iz /= m }
    p.ix = ix; p.iz = iz
    p.run = !!msg.run
    p.torch = !!msg.torch
    if (typeof msg.yaw === 'number' && isFinite(msg.yaw)) p.yaw = msg.yaw
    if (typeof msg.aimX === 'number' && typeof msg.aimZ === 'number' &&
        isFinite(msg.aimX) && isFinite(msg.aimZ) && Math.hypot(msg.aimX, msg.aimZ) > 0.2) {
      const n = Math.hypot(msg.aimX, msg.aimZ)
      p.aimX = msg.aimX / n; p.aimZ = msg.aimZ / n
    }
  }

  // --- actions -------------------------------------------------------------
  nearestPainting(p, range) {
    let best = null, bd = range
    for (const paint of PAINTINGS) {
      const d = dist(p.x, p.z, paint.pos[0], paint.pos[2])
      if (d < bd) { bd = d; best = paint }
    }
    return best
  }

  nearBench(p, range = 3.2) {
    return BENCHES.find(b => dist(p.x, p.z, b.pos[0], b.pos[1]) < range) || null
  }

  act(id, msg) {
    const p = this.players.get(id)
    if (!p || this.state !== 'playing') return { error: 'Match is not running' }
    if (p.detained > 0) return { error: 'You are being detained' }
    const now = Date.now()
    if (now - p.lastAction < 350) return { error: 'Slow down' }
    const kind = msg.kind
    let res = {}

    if (kind === 'photo') {
      if (p.team !== 'thief') return { error: 'Only thieves photograph the collection' }
      const paint = this.nearestPainting(p, 3.0)
      if (!paint) return { error: 'No painting in reach' }
      const st = this.paintings.get(paint.id)
      if (st.state !== 'original') return { error: 'That frame is empty' }
      if (p.photos.includes(paint.id)) return { error: 'You already have that photograph' }
      p.photos.push(paint.id)
      p.stats.photos++
      p.suspicion = Math.min(100, p.suspicion + 16)
      p.lastAction = now
      this.pushEvent({ type: 'photo', id, painting: paint.id, x: p.x, z: p.z })
      res = { ok: true, painting: paint.id }
    } else if (kind === 'forge') {
      if (p.team !== 'thief') return { error: 'Only thieves forge' }
      const bench = this.nearBench(p)
      if (!bench) return { error: 'Stand at a conservation table to forge' }
      if (p.carrying) return { error: 'Your hands are full' }
      const pid2 = msg.painting
      if (!p.photos.includes(pid2)) return { error: 'Photograph it first' }
      if (p.forgeries[pid2]) return { error: 'You already forged that one' }
      const q = Math.max(0, Math.min(100, Math.round(Number(msg.quality) || 0)))
      p.forgeries[pid2] = q
      p.stats.forgeriesMade++
      p.suspicion = Math.min(100, p.suspicion + 9)
      p.lastAction = now
      this.pushEvent({ type: 'forge', id, painting: pid2, quality: q })
      res = { ok: true, quality: q }
    } else if (kind === 'swap') {
      if (p.team !== 'thief') return { error: 'Only thieves swap the works' }
      const paint = this.nearestPainting(p, 3.0)
      if (!paint) return { error: 'No painting in reach' }
      if (p.carrying) return { error: 'Put the last one down first' }
      const st = this.paintings.get(paint.id)
      if (st.state !== 'original') return { error: 'That frame is already compromised' }
      if (!p.forgeries[paint.id]) return { error: 'You have no forgery for this painting' }
      const q = p.forgeries[paint.id]
      delete p.forgeries[paint.id]
      st.state = 'fake'; st.fakeQuality = q; st.exposed = false
      p.carrying = paint.id
      p.suspicion = Math.min(100, p.suspicion + 24)
      p.lastAction = now
      this.pushEvent({ type: 'swap', id, painting: paint.id })
      res = { ok: true }
    } else if (kind === 'inspect') {
      if (p.team !== 'security') return { error: 'Only security inspects the works' }
      const paint = this.nearestPainting(p, 3.0)
      if (!paint) return { error: 'No painting in reach' }
      const st = this.paintings.get(paint.id)
      p.lastAction = now
      if (st.state === 'fake' && !st.exposed) {
        st.exposed = true
        this.scores.security += 8
        p.stats.found++
        p.suspicion = 0
        this.pushEvent({ type: 'inspect', id, painting: paint.id, fake: true, x: p.x, z: p.z })
        res = { ok: true, fake: true }
      } else if (st.state === 'fake') {
        this.pushEvent({ type: 'inspect', id, painting: paint.id, fake: true, already: true })
        res = { ok: true, fake: true }
      } else {
        this.pushEvent({ type: 'inspect', id, painting: paint.id, fake: false })
        res = { ok: true, fake: false }
      }
    } else if (kind === 'restore') {
      if (p.team !== 'security') return { error: 'Only security rehangs works' }
      const paint = this.nearestPainting(p, 3.0)
      if (!paint) return { error: 'No painting in reach' }
      const st = this.paintings.get(paint.id)
      if (st.state !== 'fake') return { error: 'Nothing to restore here' }
      st.state = 'original'; st.exposed = false; st.fakeQuality = 0
      // whoever was carrying this one loses it: the original is back on the wall
      for (const o of this.players.values()) {
        if (o.carrying === paint.id) o.carrying = null
      }
      this.scores.security += 6
      p.stats.restored++
      p.lastAction = now
      this.pushEvent({ type: 'restore', id, painting: paint.id })
      res = { ok: true }
    } else if (kind === 'arrest') {
      if (p.team !== 'security') return { error: 'Only security makes arrests' }
      const target = this.players.get(msg.target)
      if (!target || target.team !== 'thief') return { error: 'Nothing to arrest there' }
      if (target.detained > 0) return { error: 'They are already detained' }
      const d = dist(p.x, p.z, target.x, target.z)
      if (d > 3.0) return { error: 'Too far away' }
      const needed = SUSPICIOUS + (target.cover || 0) * 14
      if (target.suspicion < needed) {
        this.pushEvent({ type: 'arrest-fail', id, target: target.id })
        return {
          error: (target.cover || 0) >= 2
            ? 'Lost in the crowd. Get them away from the visitors first.'
            : 'Not enough evidence. Watch them a little longer.'
        }
      }
      this.detain(target, p)
      p.lastAction = now
      res = { ok: true }
    } else {
      return { error: 'Unknown action' }
    }
    return res
  }

  detain(target, officer) {
    if (target.carrying) {
      const paint = this.paintings.get(target.carrying)
      if (paint) { paint.state = 'original'; paint.exposed = false }
      target.carrying = null
    }
    target.detained = DETAIN_TIME
    target.suspicion = 0
    target.ix = 0; target.iz = 0
    this.scores.security += 10
    officer.stats.arrests++
    this.pushEvent({ type: 'arrest', id: officer.id, target: target.id, x: target.x, z: target.z })
  }

  // --- simulation ----------------------------------------------------------
  tick(dt) {
    this.tickCount++
    if (this.state !== 'playing') return

    this.timeLeft = Math.max(0, this.timeLeft - dt)

    for (const p of this.players.values()) {
      if (p.detained > 0) {
        p.detained = Math.max(0, p.detained - dt)
        if (p.detained === 0) {
          const s = SPAWNS[p.team][Math.floor(Math.random() * SPAWNS[p.team].length)]
          p.x = s[0]; p.z = s[1]
        }
        continue
      }
      const moving = Math.hypot(p.ix, p.iz) > 0.05
      p.moving = moving
      if (moving) {
        const spd = p.run ? RUN_SPEED : WALK_SPEED
        const np = moveTo(p.x, p.z, p.ix * spd * dt, p.iz * spd * dt, PLAYER_RADIUS)
        p.x = np.x; p.z = np.z
        if (p.run && p.team === 'thief') {
          // running still draws the eye, but a dense crowd muffles it
          p.suspicion = Math.min(100, p.suspicion + Math.max(0.8, 2.4 - p.cover * 0.5) * dt)
        }
        p.yaw = Math.atan2(p.ix, p.iz)
      }
      // A crowd is cover. Count the visitors standing close to this player: the
      // more bodies around, the harder it is to pick them out of the room.
      if (p.team === 'thief') {
        let cover = 0
        for (const n of this.npcs) if (dist(p.x, p.z, n.x, n.z) < 4.2) cover++
        p.cover = Math.min(3, cover)
      } else {
        p.cover = 0
      }
      if (Date.now() - p.lastAction > 6000) {
        p.suspicion = Math.max(0, p.suspicion - (4 + p.cover * 3.5) * dt)
      }

      if (p.team === 'thief' && p.carrying) {
        if (dist(p.x, p.z, ESCAPE.x, ESCAPE.z) < ESCAPE.r) this.bank(p)
      }
    }

    // --- torches ---------------------------------------------------------
    // Security sweeps the room with a beam. Anyone it lands on is lit: their
    // suspicion climbs hard, and running while lit is close to a confession.
    for (const p of this.players.values()) { p.lit = false; p.litBy = null }
    for (const o of this.players.values()) {
      if (o.team !== 'security' || !o.torch || o.detained > 0) continue
      for (const t of this.players.values()) {
        if (t.team !== 'thief' || t.detained > 0) continue
        const dx = t.x - o.x, dz = t.z - o.z
        const d = Math.hypot(dx, dz)
        if (d > TORCH.range || d < 0.05) continue
        const facing = (dx * o.aimX + dz * o.aimZ) / d
        if (facing < TORCH.cos) continue
        if (segmentBlock(o.x, o.z, t.x, t.z, 0) < 1) continue   // a wall stops the beam
        t.lit = true; t.litBy = o.id
        const crowd = 1 - Math.min(0.55, (t.cover || 0) * 0.18)
        t.suspicion = Math.min(100, t.suspicion + (t.run ? 30 : 15) * crowd * dt)
        t.lastAction = Date.now()
      }
    }

    for (const n of this.npcs) this.tickNpc(n, dt)

    if (!this.winner) {
      if (this.scores.thieves >= this.target) this.end('thieves')
      else if (this.timeLeft <= 0) this.end('security')
    }
  }

  bank(p) {
    const paint = PAINTINGS.find(x => x.id === p.carrying)
    const st = this.paintings.get(p.carrying)
    if (!paint || !st) { p.carrying = null; return }
    st.state = 'stolen'; st.exposed = false
    this.scores.thieves += paint.value
    p.stats.banked++
    p.stats.value += paint.value
    p.carrying = null
    p.suspicion = Math.max(0, p.suspicion - 30)
    this.pushEvent({ type: 'bank', id: p.id, painting: paint.id, value: paint.value })
  }

  tickNpc(n, dt) {
    const t = n.route[n.i % n.route.length]
    const dx = t[0] - n.x, dz = t[1] - n.z
    const d = Math.hypot(dx, dz)
    if (d < 0.6) { n.i++; n.moving = false; return }
    n.moving = true
    const step = Math.min(d, n.speed * dt)
    n.x += (dx / d) * step
    n.z += (dz / d) * step
    n.yaw = Math.atan2(dx, dz)

    // keep a little air between visitors: two of them standing in the same
    // spot reads as a bug, and the crowd is cover, so it has to look like one
    for (const o of this.npcs) {
      if (o === n) continue
      const ox = n.x - o.x, oz = n.z - o.z
      const od = Math.hypot(ox, oz)
      if (od > 0.0001 && od < 1.05) {
        const push = (1.05 - od) * 0.5
        n.x += (ox / od) * push
        n.z += (oz / od) * push
      }
    }
    const fixed = moveTo(n.x, n.z, 0, 0, 0.36)
    n.x = fixed.x; n.z = fixed.z
  }

  end(winner) {
    this.winner = winner
    this.state = 'ended'
    this.pushEvent({ type: 'end', winner })
  }

  // --- snapshots -----------------------------------------------------------
  snapshot() {
    return {
      state: this.state,
      hostId: this.hostId,
      code: this.code,
      timeLeft: Math.round(this.timeLeft * 10) / 10,
      duration: this.duration,
      target: this.target,
      scores: this.scores,
      winner: this.winner,
      players: [...this.players.values()].map(p => ({
        id: p.id, name: p.name, team: p.team, color: p.color, colorIndex: p.colorIndex,
        x: Math.round(p.x * 100) / 100, z: Math.round(p.z * 100) / 100,
        yaw: Math.round(p.yaw * 100) / 100, moving: p.moving, run: p.run,
        ready: p.ready, suspicion: Math.round(p.suspicion), cover: p.cover || 0,
        torch: !!p.torch, lit: !!p.lit, litBy: p.litBy || null,
        carrying: p.carrying, detained: Math.round(p.detained * 10) / 10,
        photos: p.photos.length, forgeries: Object.keys(p.forgeries).length,
        stats: p.stats
      })),
      paintings: [...this.paintings.values()],
      npcs: this.npcs.map(n => ({
        id: n.id, x: Math.round(n.x * 100) / 100, z: Math.round(n.z * 100) / 100,
        yaw: Math.round(n.yaw * 100) / 100, moving: n.moving, color: n.color, scale: n.scale
      }))
    }
  }

  /** private view for one player: photos + forgery quality */
  privateFor(id) {
    const p = this.players.get(id)
    if (!p) return { photos: [], forgeries: {} }
    return { photos: p.photos, forgeries: p.forgeries, carrying: p.carrying }
  }
}
