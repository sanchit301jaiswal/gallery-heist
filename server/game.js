import {
  PAINTINGS, TOTAL_VALUE, BENCHES, SPAWNS, ESCAPE, CELL, VAN, THROW, PLAYER_RADIUS,
  WALK_SPEED, RUN_SPEED, STROLL_SPEED, moveTo, dist, GALLERY_OF,
  throwPath, resolveCollision, clampWorld
} from '../shared/world.js'
import { createCrowd, stepCrowd, coverAt, flowAt, nearestSeat } from '../shared/crowd.js'
import { SLOTS, ITEM_TYPES, CONTAINERS, CONTAINER_BY_ID, CODE_LENGTH } from '../shared/items.js'
import { LOCKS, lockAt } from '../shared/locks.js'

const COLORS = [
  '#c8553d', '#2f7d8c', '#8e6bbf', '#d9a441', '#4b8f5e',
  '#c2568f', '#5a6fb0', '#b4632a'
]
const NPC_COLORS = ['#8a7f6d', '#6d7a8a', '#8a6d78', '#7a8a6d', '#6f6a8a', '#8a826d']

// Detection is behavioural, the way the reference game does it: there is no
// meter. A guard can grab you only while you are visibly doing something a
// visitor would not do - running, jumping, cutting, taping, photographing, or
// walking around with a rolled canvas in your arms. Five seconds after the last
// conspicuous act you are just another visitor again.
const EXPOSED_MS = 5000
const WRONG_ARREST_LIMIT = 3

const DETAIN_TIME = 25

// The cell escape puzzle. The reference game locks a caught thief in a barred
// cell with a sliding-tile picture on the wall: click the pieces to slide them
// and finish the picture, and the cell opens. Same board here: 4x4, fifteen
// tiles and one empty slot.
const CELL_GRID = 4
const CELL_TILES = CELL_GRID * CELL_GRID
const CELL_BLANK = CELL_TILES - 1
const CELL_SLIDES = 40        // legal slides from the solved board, so it is always solvable
const CELL_TIME = 75          // the cell clock: the fallback release if nobody touches the puzzle

const JUMP_TIME = 0.55

export class Room {
  constructor(code, opts = {}) {
    this.code = code
    this.hostId = null
    this.state = 'lobby'
    this.players = new Map()
    this.settings = {
      minutes: opts.minutes || 5,
      paintings: opts.paintings || 3,
      guards: opts.guards || 2,
      forgeryThreshold: opts.forgeryThreshold || 60,
      cutDifficulty: opts.cutDifficulty || 'easy',
      showItems: opts.showItems !== false
    }
    this.duration = this.settings.minutes * 60
    this.timeLeft = this.duration
    this.targetCount = this.settings.paintings
    this.target = this.settings.paintings
    this.paintings = new Map(PAINTINGS.map(p => [p.id, { id: p.id, state: 'original', exposed: false, fakeQuality: 0 }]))
    // rolls that are out of their frames but not in a hand: a dropped or badly
    // thrown canvas lies on the floor until someone picks it up
    this.loose = []
    this.scores = { thieves: 0, security: 0 }   // thieves: paintings delivered
    this.winner = null
    // The crowd is deterministic: a seed and a count, and both the server and
    // every client rebuild the same hundred visitors and step them in lockstep.
    this.crowd = null
    this.crowdSeed = 0
    this.npcs = []
    this.locks = new Map()
    this.openLocks = new Set()
    this.items = new Map()
    this.containers = new Map()
    this.keypadCode = []
    this.resetItems()
    this.spawnCrowd()
    this.events = []
    this.createdAt = Date.now()
    this.tickCount = 0
  }

  // --- membership ----------------------------------------------------------
  /**
   * A gallery is full of people. The crowd is ~100 at a full table and still
   * crowded with two players, because the premise is that a thief has to be
   * one body among many.
   */
  crowdTarget() {
    return Math.max(70, Math.min(110, Math.round(64 + this.players.size * 4.5)))
  }

  spawnCrowd() {
    this.crowdSeed = (Math.random() * 2147483647) | 0
    this.crowd = createCrowd(this.crowdSeed, this.crowdTarget())
    // `npcs` stays an alias so existing tooling that nudges visitors still works
    this.npcs = this.crowd.visitors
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
      exposedAt: 0, lastAction: 0, photos: [], forgeries: {}, cut: {},
      wrongArrests: 0, arrestsLeft: WRONG_ARREST_LIMIT, chargeAt: 0, carryingPlayer: null,
      carrying: null, detained: 0, cell: null,
      // what is in the three slots, and the keypad digits pinned to the HUD
      items: [], digits: [], itemSel: 0,
      // blend verbs + the behaviour a guard can actually see
      posture: 'stand', stroll: false, jumpT: 0, seat: null, flowDot: 1, againstFlow: false,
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
    this.spawnCrowd()
    this.resetItems()
    this.timeLeft = this.duration
    this.scores = { thieves: 0, security: 0 }   // thieves: paintings delivered
    this.winner = null
    for (const [pid] of this.paintings) this.paintings.set(pid, { id: pid, state: 'original', exposed: false, fakeQuality: 0 })
    this.loose = []
    for (const p of this.players.values()) {
      p.exposedAt = 0; p.photos = []; p.forgeries = {}; p.cut = {}; p.carrying = null; p.detained = 0; p.cell = null
      p.wrongArrests = 0; p.arrestsLeft = WRONG_ARREST_LIMIT; p.carryingPlayer = null
      p.items = []; p.digits = []; p.itemSel = 0
      p.stats = { banked: 0, value: 0, arrests: 0, found: 0, restored: 0, photos: 0, forgeriesMade: 0 }
      const spawns = SPAWNS[p.team] || SPAWNS.thief
      const s = spawns[Math.floor(Math.random() * spawns.length)]
      p.x = s[0]; p.z = s[1]
      p.yaw = p.team === 'thief' ? Math.PI : 0
      p.posture = 'stand'; p.stroll = false; p.jumpT = 0; p.seat = null
      p.flowDot = 1; p.againstFlow = false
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

  // --- tools, drawers and doors --------------------------------------------
  /**
   * Lay the tools out again. Every item is an instance with a stable id, so a
   * dropped camera stays the same camera when someone else picks it up, and the
   * round can be reset by rebuilding the map. The keypad code is rolled once
   * here; the sticky notes carry one digit each.
   */
  resetItems() {
    this.items = new Map()
    this.containers = new Map()
    this.keypadCode = Array.from({ length: CODE_LENGTH }, () => String(1 + Math.floor(Math.random() * 8)))
    for (const def of CONTAINERS) {
      const box = { id: def.id, searched: false, itemIds: [] }
      this.containers.set(def.id, box)
      for (const type of def.items) {
        const id = 'i-' + def.id + '-' + box.itemIds.length
        this.items.set(id, { id, type, container: def.id, x: def.pos[0], z: def.pos[1], holder: null, digit: null, pos: 0 })
        box.itemIds.push(id)
      }
    }
    // one digit per note, in the order the notes were laid out
    let pos = 0
    for (const it of this.items.values()) {
      if (it.type !== 'note') continue
      it.pos = pos + 1
      it.digit = this.keypadCode[pos] || '0'
      pos++
    }
    this.locks = new Map(LOCKS.map(l => [l.id, { id: l.id, open: false }]))
    this.openLocks = new Set()
  }

  hasItem(p, type) {
    return p.items.some(id => this.items.get(id)?.type === type)
  }

  /** how many slots are in use: held items, plus the rolled canvas in your arms */
  usedSlots(p) {
    return p.items.length + (p.carrying ? 1 : 0)
  }

  itemView(it) {
    return {
      id: it.id, type: it.type,
      x: Math.round(it.x * 100) / 100, z: Math.round(it.z * 100) / 100,
      container: it.container || null
    }
  }

  /** drop an item out of the inventory at the player's feet */
  dropItem(p, slot) {
    const i = Math.max(0, Math.min(p.items.length - 1, slot | 0))
    const id = p.items[i]
    if (!id) return null
    const it = this.items.get(id)
    p.items.splice(i, 1)
    if (!it) return null
    const ahead = moveTo(p.x, p.z, Math.sin(p.yaw) * 0.75, Math.cos(p.yaw) * 0.75, 0.3, this.openLocks)
    it.holder = null
    it.container = null
    it.x = ahead.x
    it.z = ahead.z
    return it
  }

  removeItem(it) {
    this.items.delete(it.id)
    const c = it.container ? this.containers.get(it.container) : null
    if (c) c.itemIds = c.itemIds.filter(id => id !== it.id)
    it.holder = null
    it.container = null
  }

  // --- input ---------------------------------------------------------------
  input(id, msg) {
    const p = this.players.get(id)
    if (!p || this.state !== 'playing') return
    if (p.detained > 0) { p.ix = 0; p.iz = 0; p.posture = 'stand'; p.seat = null; return }
    let ix = Number(msg.x) || 0, iz = Number(msg.z) || 0
    const m = Math.hypot(ix, iz)
    if (m > 1) { ix /= m; iz /= m }

    // sitting is a claim about the world, so the server checks it: a seat has
    // to be in reach, and any movement input stands the player back up
    if (msg.posture === 'sit' && p.posture !== 'sit') {
      const seat = nearestSeat(p.x, p.z, 2.0)
      if (seat) {
        p.posture = 'sit'; p.seat = seat.id
        p.x = seat.x; p.z = seat.z; p.yaw = seat.yaw
        ix = 0; iz = 0
      }
    } else if (msg.posture === 'stand' && p.posture === 'sit') {
      p.posture = 'stand'; p.seat = null
    }
    if (p.posture === 'sit' && m > 0.1) { p.posture = 'stand'; p.seat = null }
    if (p.posture === 'sit') { ix = 0; iz = 0 }

    // staring is only possible in front of a work
    if (msg.posture === 'stare' && p.posture !== 'sit') {
      p.posture = this.nearestPainting(p, 4.2) ? 'stare' : 'stand'
    } else if (msg.posture === 'stand' && p.posture === 'stare') {
      p.posture = 'stand'
    }

    if (msg.jump && p.jumpT <= 0 && p.posture !== 'sit') p.jumpT = JUMP_TIME

    p.ix = ix; p.iz = iz
    p.run = !!msg.run
    if (p.run && (ix || iz)) p.exposedAt = Date.now()   // running is a tell
    p.stroll = !!msg.stroll
    if (typeof msg.yaw === 'number' && isFinite(msg.yaw)) p.yaw = msg.yaw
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

  setSettings(id, patch) {
    if (id !== this.hostId) return { error: 'Only the host sets the round rules' }
    if (this.state === 'playing') return { error: 'The round already started' }
    const st = this.settings
    for (const k of ['minutes', 'paintings', 'guards', 'forgeryThreshold']) {
      if (patch[k] !== undefined) st[k] = Math.max(1, Math.min(60, Math.round(Number(patch[k]) || st[k])))
    }
    if (patch.cutDifficulty === 'easy' || patch.cutDifficulty === 'hard') st.cutDifficulty = patch.cutDifficulty
    if (typeof patch.showItems === 'boolean') st.showItems = patch.showItems
    this.duration = st.minutes * 60
    this.timeLeft = this.duration
    this.targetCount = st.paintings
    this.target = st.paintings
    this.pushEvent({ type: 'settings', settings: st })
    return { ok: true, settings: st }
  }

  act(id, msg) {
    const p = this.players.get(id)
    if (!p || this.state !== 'playing') return { error: 'Match is not running' }
    // the cell puzzle is the one thing a jailed thief can do: a tile slide is
    // not a match action, so it is answered before the detained guard below
    if (msg.kind === 'cell') return this.cellMove(p, msg)
    if (p.detained > 0) return { error: 'You are being detained' }
    const now = Date.now()
    if (now - p.lastAction < 350) return { error: 'Slow down' }
    const kind = msg.kind
    let res = {}

    if (kind === 'photo') {
      if (p.team !== 'thief') return { error: 'Only thieves photograph the collection' }
      if (!this.hasItem(p, 'camera')) return { error: 'You need a camera for that' }
      const paint = this.nearestPainting(p, 3.0)
      if (!paint) return { error: 'No painting in reach' }
      const st = this.paintings.get(paint.id)
      if (st.state !== 'original') return { error: 'That frame is empty' }
      if (p.photos.includes(paint.id)) return { error: 'You already have that photograph' }
      p.photos.push(paint.id)
      p.stats.photos++
      p.exposedAt = now            // the shutter is loud
      p.lastAction = now
      this.pushEvent({ type: 'photo', id, painting: paint.id, x: p.x, z: p.z })
      res = { ok: true, painting: paint.id }
    } else if (kind === 'forge') {
      if (p.team !== 'thief') return { error: 'Only thieves forge' }
      if (!this.hasItem(p, 'paints')) return { error: 'You need paint supplies for that' }
      const bench = this.nearBench(p)
      if (!bench) return { error: 'Stand at a conservation table to forge' }
      if (p.carrying) return { error: 'Your hands are full' }
      const pid2 = msg.painting
      if (!p.photos.includes(pid2)) return { error: 'Photograph it first' }
      if (p.forgeries[pid2]) return { error: 'You already forged that one' }
      const q = Math.max(0, Math.min(100, Math.round(Number(msg.quality) || 0)))
      p.forgeries[pid2] = q
      p.stats.forgeriesMade++
      p.lastAction = now
      this.pushEvent({ type: 'forge', id, painting: pid2, quality: q })
      res = { ok: true, quality: q }
    } else if (kind === 'cut') {
      // cutting the original out of its frame: the loudest thing a thief does
      if (p.team !== 'thief') return { error: 'Only thieves cut the works' }
      if (!this.hasItem(p, 'knife')) return { error: 'You need a utility knife for that' }
      const paint = this.nearestPainting(p, 3.1)
      if (!paint) return { error: 'No painting in reach' }
      if (p.carrying) return { error: 'You are already carrying a roll' }
      const st = this.paintings.get(paint.id)
      if (st.state !== 'original') return { error: 'That frame is already empty' }
      if (!p.forgeries[paint.id]) return { error: 'You need a forgery to leave in its place' }
      // the rolled canvas takes a slot, the way it does in the reference: you
      // have to make room for the work before you cut it out
      if (this.usedSlots(p) >= SLOTS) return { error: 'No room for the roll. Press X to drop something.' }
      st.state = 'cut'; st.exposed = false
      p.carrying = paint.id
      p.cut[paint.id] = true
      p.exposedAt = now
      p.lastAction = now
      this.pushEvent({ type: 'cut', id, painting: paint.id, x: p.x, z: p.z })
      res = { ok: true, carrying: paint.id }
    } else if (kind === 'tape') {
      if (p.team !== 'thief') return { error: 'Only thieves tape the forgeries in' }
      if (!this.hasItem(p, 'tape')) return { error: 'You need tape for that' }
      const paint = this.nearestPainting(p, 3.1)
      if (!paint) return { error: 'No painting in reach' }
      const st = this.paintings.get(paint.id)
      if (st.state !== 'cut') return { error: 'Nothing to tape here' }
      const q = p.forgeries[paint.id]
      if (q === undefined) return { error: 'You have no forgery for this one' }
      delete p.forgeries[paint.id]
      st.state = 'fake'; st.fakeQuality = q; st.exposed = false
      p.exposedAt = now
      p.lastAction = now
      this.pushEvent({ type: 'tape', id, painting: paint.id, quality: q })
      res = { ok: true }
    } else if (kind === 'throw') {
      // A real throw. Where you aim and how hard you throw decide where the
      // roll goes, and the only place it banks is through the open cargo doors
      // of the van. The arc comes from the same throwPath the client previews,
      // so a player who watches the arc sees the truth.
      if (p.team !== 'thief') return { error: 'Only thieves rob the gallery' }
      if (!p.carrying) return { error: 'Your hands are empty' }
      if (dist(p.x, p.z, VAN.bay.x, VAN.bay.z) > THROW.reach) return { error: 'Get closer to the van' }
      let ax = Number(msg.x) || 0, az = Number(msg.z) || 0
      const am = Math.hypot(ax, az)
      if (am < 0.15) return { error: 'Aim at the van' }
      ax /= am; az /= am
      const power = Math.max(0, Math.min(1, Number(msg.power) || 0))
      const path = throwPath(p.x, p.z, ax, az, power)
      const painting = p.carrying
      p.lastAction = now
      p.exposedAt = now          // a thrown canvas is a loud, visible act
      if (path.banked) {
        this.bank(p, path.cross)
        this.pushEvent({ type: 'throw', id, painting, from: { x: p.x, z: p.z }, land: path.cross, banked: true, ax, az, power })
        res = { ok: true, banked: true }
      } else {
        const spot = this.looseSpot(path)
        this.dropLoose(p, spot, 'miss')
        this.pushEvent({ type: 'throw', id, painting, from: { x: p.x, z: p.z }, land: spot, banked: false, ax, az, power })
        res = { ok: true, banked: false, land: spot }
      }
    } else if (kind === 'drop') {
      // two different things can be in your hands: a rolled canvas, or a tool
      // in one of the three slots. The UI sends a slot index when it means a
      // tool, so that is what decides; a canvas drop carries a direction.
      const wantsSlot = msg.slot !== undefined && msg.slot !== null
      if (wantsSlot || !p.carrying) {
        const it = this.dropItem(p, Number(msg.slot) || 0)
        if (!it) return { error: 'That slot is empty' }
        p.lastAction = now
        this.pushEvent({ type: 'drop', id, item: it.id, kind: it.type, type: it.type, x: it.x, z: it.z })
        res = { ok: true }
        return res
      }
      if (p.team !== 'thief') return { error: 'Only thieves rob the gallery' }
      const painting = p.carrying
      let ax = Number(msg.x) || 0, az = Number(msg.z) || 0
      const am = Math.hypot(ax, az)
      if (am < 0.15) { ax = Math.sin(p.yaw); az = Math.cos(p.yaw) } else { ax /= am; az /= am }
      const spot = this.looseSpot({ land: { x: p.x + ax * 0.75, z: p.z + az * 0.75 } })
      this.dropLoose(p, spot, 'drop')
      this.pushEvent({ type: 'drop', id, painting, land: spot })
      p.lastAction = now
      res = { ok: true, land: spot }
    } else if (kind === 'load') {
      // walking it in: stand at the open doors and set the roll down inside
      if (p.team !== 'thief') return { error: 'Only thieves rob the gallery' }
      if (!p.carrying) return { error: 'Your hands are empty' }
      if (dist(p.x, p.z, VAN.bay.x, VAN.bay.z) > VAN.loadRange) return { error: 'Get to the open doors' }
      this.bank(p, { x: VAN.bay.x, y: 1.0, z: VAN.bay.z + 0.7 })
      p.lastAction = now
      res = { ok: true }
    } else if (kind === 'pickup') {
      // a roll on the floor is never lost: walk back and pick it up
      if (p.team !== 'thief') return { error: 'Only thieves rob the gallery' }
      if (p.carrying) return { error: 'Your hands are full' }
      let best = -1, bd = 2.4
      for (let i = 0; i < this.loose.length; i++) {
        const r = this.loose[i]
        const d = dist(p.x, p.z, r.x, r.z)
        if (d < bd) { bd = d; best = i }
      }
      if (best < 0) return { error: 'No roll within reach' }
      const roll = this.loose.splice(best, 1)[0]
      p.carrying = roll.painting
      p.lastAction = now
      this.pushEvent({ type: 'pickup', id, painting: roll.painting })
      res = { ok: true, carrying: roll.painting }
    } else if (kind === 'arrest') {
      if (p.team !== 'security') return { error: 'Only security makes arrests' }
      // a visitor in the crowd is fair game to grab, and grabbing the wrong
      // one is the mistake that panics the gallery
      if (p.arrestsLeft <= 0) return { error: 'No arrests left' }
      const npc = this.npcs.find(n => n.id === msg.target)
      if (npc) {
        const d = dist(p.x, p.z, npc.x, npc.z)
        if (d > 3.0) return { error: 'Too far away' }
        p.lastAction = now
        this.wrongArrest(p, 'visitor')
        return { ok: true, wrong: true }
      }
      const target = this.players.get(msg.target)
      if (!target || target.team !== 'thief') return { error: 'Nothing to arrest there' }
      if (target.detained > 0) return { error: 'They are already detained' }
      const d = dist(p.x, p.z, target.x, target.z)
      if (d > 3.0) return { error: 'Too far away' }
      const exposed = target.carrying || (now - target.exposedAt) < EXPOSED_MS
      if (!exposed) {
        p.lastAction = now
        this.pushEvent({ type: 'arrest-fail', id, target: target.id })
        this.wrongArrest(p, 'innocent')
        return { error: 'They were only looking at the paintings. That one is on you.' }
      }
      p.arrestsLeft = Math.max(0, p.arrestsLeft - 1)
      p.carryingPlayer = target.id
      target.carriedBy = p.id
      target.detained = DETAIN_TIME
      target.ix = 0; target.iz = 0
      this.pushEvent({ type: 'arrest', id: p.id, target: target.id, x: target.x, z: target.z })
      p.lastAction = now
      res = { ok: true, arrestsLeft: p.arrestsLeft, carrying: target.id }
    } else if (kind === 'lockup') {
      if (p.team !== 'security') return { error: 'Only security locks people up' }
      const carried = p.carryingPlayer ? this.players.get(p.carryingPlayer) : null
      if (!carried) return { error: 'You are not carrying anyone' }
      if (dist(p.x, p.z, CELL.x, CELL.z) > CELL.r) return { error: 'Get them to the cell first' }
      carried.detained = CELL_TIME
      carried.carriedBy = null
      p.carryingPlayer = null
      carried.x = CELL.x; carried.z = CELL.z
      carried.ix = 0; carried.iz = 0
      carried.cell = this.newCellPuzzle(carried)   // the puzzle on the cell wall
      p.stats.arrests++
      this.pushEvent({ type: 'lockup', id: p.id, target: carried.id, x: CELL.x, z: CELL.z })
      p.lastAction = now
      res = { ok: true }
    } else if (kind === 'charge') {
      // shoulder-charging the guard carrying a teammate frees them
      if (p.team !== 'thief') return { error: 'Only thieves charge' }
      if (now - (p.chargeAt || 0) < 30000) return { error: 'Not ready yet' }
      const mate = [...this.players.values()].find(o =>
        o.team === 'thief' && o.id !== p.id && o.detained > 0 && dist(p.x, p.z, o.x, o.z) < 3.2)
      if (!mate) return { error: 'No one to free here' }
      if (mate.carriedBy) {
        const guard = this.players.get(mate.carriedBy)
        if (guard) guard.carryingPlayer = null
        mate.carriedBy = null
      }
      mate.detained = 0
      mate.cell = null            // a charge frees them outright: no board to come back to
      mate.ix = 0; mate.iz = 0
      p.chargeAt = now
      p.lastAction = now
      this.pushEvent({ type: 'free', id: p.id, target: mate.id, x: mate.x, z: mate.z })
      res = { ok: true }
    } else if (kind === 'search') {
      // opening a drawer is a world action, not a private one: once it is open
      // everyone can see what is inside it
      const c = this.containers.get(msg.container)
      const def = CONTAINER_BY_ID[msg.container]
      if (!c || !def) return { error: 'Nothing to search there' }
      if (dist(p.x, p.z, def.pos[0], def.pos[1]) > 2.8) return { error: 'Get closer to search it' }
      if (c.searched) return { error: 'You already searched that' }
      c.searched = true
      p.lastAction = now
      p.exposedAt = now           // rooting through the furniture is a tell
      const found = c.itemIds.map(id => this.items.get(id)).filter(Boolean)
      this.pushEvent({ type: 'search', id, container: c.id, found: found.map(it => it.type) })
      res = { ok: true, found: found.map(it => it.type) }
    } else if (kind === 'take') {
      const it = this.items.get(msg.item)
      if (!it) return { error: 'That is gone' }
      if (it.holder) return { error: 'Someone else has that' }
      if (it.container) {
        const c = this.containers.get(it.container)
        if (!c || !c.searched) return { error: 'Search it first' }
      }
      if (dist(p.x, p.z, it.x, it.z) > 2.8) return { error: 'Too far away' }
      const def = ITEM_TYPES[it.type]
      if (!def) return { error: 'Unknown item' }
      if (def.slot && this.usedSlots(p) >= SLOTS) return { error: 'No free slot. Press X to drop something.' }
      if (!def.slot) {
        // the sticky note pins its digit to the HUD and takes no slot
        p.digits.push({ pos: it.pos, digit: it.digit })
        this.removeItem(it)
        p.lastAction = now
        this.pushEvent({ type: 'note', id, pos: it.pos, digit: it.digit })
        return { ok: true, digit: it.digit, pos: it.pos }
      }
      it.holder = id
      it.container = null
      p.items.push(it.id)
      p.lastAction = now
      this.pushEvent({ type: 'take', id, item: it.id, kind: it.type, type: it.type })
      res = { ok: true, type: it.type }
    } else if (kind === 'unlock') {
      const def = LOCKS.find(l => l.id === msg.lock)
      const lock = this.locks.get(msg.lock)
      if (!def || !lock) return { error: 'No such door' }
      if (lock.open) return { error: 'That door is already open' }
      const at = lockAt(def)
      if (dist(p.x, p.z, at.x, at.z) > 3.2) return { error: 'Get to the door' }
      if (!this.hasItem(p, def.item)) return { error: `You need a ${ITEM_TYPES[def.item].name.toLowerCase()}` }
      lock.open = true
      this.openLocks.add(def.id)
      p.lastAction = now
      p.exposedAt = now           // working a lock is a tell
      this.pushEvent({ type: 'unlock', id, lock: def.id, item: def.item })
      res = { ok: true }
    } else {
      return { error: 'Unknown action' }
    }
    return res
  }

  wrongArrest(officer, who) {
    officer.arrestsLeft = Math.max(0, (officer.arrestsLeft ?? WRONG_ARREST_LIMIT) - 1)
    officer.wrongArrests = (officer.wrongArrests || 0) + 1
    this.pushEvent({ type: 'wrong-arrest', id: officer.id, who, count: officer.wrongArrests, x: officer.x, z: officer.z })
    if (officer.wrongArrests >= WRONG_ARREST_LIMIT) {
      this.pushEvent({ type: 'fired', id: officer.id })
      this.end('thieves')
    }
  }

  // --- the cell escape puzzle ----------------------------------------------
  /**
   * The board is scrambled by sliding real pieces around from the solved
   * picture, so every board it hands out is solvable by construction - no
   * parity check, no chance of a dead board. Tiles are 0..14; CELL_BLANK is
   * the empty slot.
   */
  scrambleCell(slides = CELL_SLIDES) {
    const tiles = Array.from({ length: CELL_TILES }, (_, i) => i)
    let blank = CELL_BLANK
    let last = -1
    for (let s = 0; s < slides; s++) {
      const options = this.cellNeighbours(blank).filter(i => i !== last)
      const pick = options[Math.floor(Math.random() * options.length)]
      tiles[blank] = tiles[pick]
      tiles[pick] = CELL_BLANK
      last = blank
      blank = pick
    }
    // a scramble that lands back on the picture is not a puzzle
    if (this.cellSolved(tiles)) return this.scrambleCell(slides)
    return { tiles, blank }
  }

  cellNeighbours(i) {
    const row = Math.floor(i / CELL_GRID), col = i % CELL_GRID
    const out = []
    if (row > 0) out.push(i - CELL_GRID)
    if (row < CELL_GRID - 1) out.push(i + CELL_GRID)
    if (col > 0) out.push(i - 1)
    if (col < CELL_GRID - 1) out.push(i + 1)
    return out
  }

  cellSolved(tiles) {
    for (let i = 0; i < CELL_TILES; i++) if (tiles[i] !== i) return false
    return true
  }

  newCellPuzzle(p) {
    // the picture on the wall is the work they were caught with, or their own
    const art = PAINTINGS.find(x => x.id === p.carrying) ||
      PAINTINGS[(p.colorIndex || 0) % PAINTINGS.length]
    const { tiles, blank } = this.scrambleCell()
    return { tiles, blank, moves: 0, seed: art.seed, at: Date.now() }
  }

  /** one tile slide: legal only next to the empty slot, and only while jailed */
  cellMove(p, msg) {
    const cell = p.cell
    if (!cell || p.detained <= 0) return { error: 'You are not in the cell' }
    const idx = Number(msg.index)
    if (!Number.isInteger(idx) || idx < 0 || idx >= CELL_TILES) return { error: 'No such piece' }
    if (!this.cellNeighbours(cell.blank).includes(idx)) return { error: 'That piece cannot slide' }
    cell.tiles[cell.blank] = cell.tiles[idx]
    cell.tiles[idx] = CELL_BLANK
    cell.blank = idx
    cell.moves++
    if (this.cellSolved(cell.tiles)) {
      this.escapeCell(p, cell.moves)
      return { ok: true, solved: true, moves: cell.moves }
    }
    return { ok: true, solved: false, moves: cell.moves }
  }

  /** the picture is finished: the cell opens and they are back in the gallery */
  escapeCell(p, moves) {
    p.cell = null
    p.detained = 0
    p.carriedBy = null
    p.ix = 0; p.iz = 0
    const spawns = SPAWNS[p.team] || SPAWNS.thief
    const s = spawns[Math.floor(Math.random() * spawns.length)]
    p.x = s[0]; p.z = s[1]
    this.pushEvent({ type: 'cell-escape', id: p.id, moves, x: p.x, z: p.z })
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
          p.cell = null           // the clock ran out: the board is spent
          p.carriedBy = null
          const s = SPAWNS[p.team][Math.floor(Math.random() * SPAWNS[p.team].length)]
          p.x = s[0]; p.z = s[1]
        }
        continue
      }
      if (p.jumpT > 0) p.jumpT = Math.max(0, p.jumpT - dt)
      const seated = p.posture === 'sit'
      const moving = Math.hypot(p.ix, p.iz) > 0.05 && !seated
      p.moving = moving
      if (moving) {
        const spd = p.stroll && !p.run ? STROLL_SPEED : p.run ? RUN_SPEED : WALK_SPEED
        const np = moveTo(p.x, p.z, p.ix * spd * dt, p.iz * spd * dt, PLAYER_RADIUS, this.openLocks)
        p.x = np.x; p.z = np.z
        p.yaw = Math.atan2(p.ix, p.iz)
      }
      // A crowd is cover. Count the visitors standing close to this player.
      if (p.team === 'thief') {
        p.cover = Math.min(3, coverAt(this.crowd, p.x, p.z, 4.2))
      } else {
        p.cover = 0
      }

      // The observable tells. No meter: just the things a guard can see.
      if (moving) {
        const flow = flowAt(this.crowd, p.x, p.z, 7)
        const hx = Math.sin(p.yaw), hz = Math.cos(p.yaw)
        p.flowDot = flow.count >= 2 ? hx * flow.x + hz * flow.z : 1
        p.againstFlow = p.flowDot < -0.35
      } else {
        p.flowDot = 1
        p.againstFlow = false
      }

    }

    // a carried suspect goes where the guard goes
    for (const o of this.players.values()) {
      if (!o.carryingPlayer) continue
      const c = this.players.get(o.carryingPlayer)
      if (!c) { o.carryingPlayer = null; continue }
      c.x = o.x; c.z = o.z
      c.carriedBy = o.id
    }

    stepCrowd(this.crowd, dt)

    if (!this.winner) {
      const delivered = this.scores.thieves || 0
      const left = [...this.paintings.values()].filter(x => x.state === 'original' || x.state === 'cut').length
      const carried = [...this.players.values()].filter(p => p.carrying).length
      if (delivered >= this.targetCount) this.end('thieves')
      else if (delivered + left + carried < this.targetCount) this.end('security')
      else if (this.timeLeft <= 0) this.end('security')
    }
  }

  bank(p, at) {
    const paint = PAINTINGS.find(x => x.id === p.carrying)
    const st = this.paintings.get(p.carrying)
    if (!paint || !st) { p.carrying = null; return }
    st.state = 'stolen'; st.exposed = false
    this.scores.thieves = (this.scores.thieves || 0) + 1
    p.stats.banked++
    p.stats.value += paint.value
    p.carrying = null
    this.pushEvent({ type: 'bank', id: p.id, painting: paint.id, value: paint.value, at: at || null })
  }

  /**
   * A roll that leaves the hands without going in the van. It stays on the
   * board as a pickable object: a miss costs you time and the walk back, not
   * the painting, because a lost roll would end the round on the spot and take
   * the decision away from the other seven players.
   */
  dropLoose(p, spot, why) {
    const id = p.carrying
    if (!id) return
    p.carrying = null
    this.loose.push({ painting: id, x: spot.x, z: spot.z, at: Date.now(), why: why || 'drop' })
  }

  /**
   * Where a roll that did not go in comes to rest. A throw that clips the van
   * drops at the bumper rather than teleporting through it, and nothing is
   * allowed to settle inside a wall where no one could reach it.
   */
  looseSpot(path) {
    let x = path.land.x, z = path.land.z
    const inBody = Math.abs(x - VAN.x) < VAN.halfW + 0.45 && z > VAN.rear - 0.3 && z < VAN.front + 0.3
    if (inBody) {
      z = VAN.rear - 0.6
      x = Math.max(VAN.x - VAN.halfW, Math.min(VAN.x + VAN.halfW, x))
    }
    const cl = clampWorld(x, z)
    const rc = resolveCollision(cl.x, cl.z, 0.34)
    return { x: Math.round(rc.x * 100) / 100, z: Math.round(rc.z * 100) / 100 }
  }

  end(winner) {
    this.winner = winner
    this.state = 'ended'
    // the round is over: the cell empties, so no board survives into the results
    for (const p of this.players.values()) p.cell = null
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
      target: this.targetCount,
      settings: this.settings,
      scores: this.scores,
      winner: this.winner,
      players: [...this.players.values()].map(p => ({
        id: p.id, name: p.name, team: p.team, color: p.color, colorIndex: p.colorIndex,
        x: Math.round(p.x * 100) / 100, z: Math.round(p.z * 100) / 100,
        yaw: Math.round(p.yaw * 100) / 100, moving: p.moving, run: p.run,
        ready: p.ready,
        exposed: !!p.carrying || (Date.now() - p.exposedAt) < EXPOSED_MS,
        wrongArrests: p.wrongArrests || 0, arrestsLeft: p.arrestsLeft ?? WRONG_ARREST_LIMIT,
        carryingPlayer: p.carryingPlayer || null, carriedBy: p.carriedBy || null,
        carrying: p.carrying, detained: Math.round(p.detained * 10) / 10,
        cell: p.cell ? {
          tiles: p.cell.tiles.slice(), blank: p.cell.blank,
          moves: p.cell.moves, seed: p.cell.seed, at: p.cell.at
        } : null,
        posture: p.posture || 'stand',
        jump: p.jumpT > 0 ? 1 - p.jumpT / JUMP_TIME : 0,
        tell: {
          running: !!p.run && !!p.moving,
          jumping: p.jumpT > 0,
          againstFlow: !!p.againstFlow,
          flowDot: Math.round((p.flowDot ?? 1) * 100) / 100,
          strolling: !!p.stroll,
          seated: p.posture === 'sit',
          staring: p.posture === 'stare'
        },
        photos: p.photos.length, forgeries: Object.keys(p.forgeries).length,
        // what a teammate is carrying is public: the reference shows it under
        // each portrait, and it is how a crew knows who has the knife
        items: p.items.map(id => this.items.get(id)?.type).filter(Boolean),
        slots: SLOTS,
        stats: p.stats
      })),
      paintings: [...this.paintings.values()],
      // rolls out of their frames, lying where they were dropped or missed
      loose: this.loose.map(r => ({ painting: r.painting, x: r.x, z: r.z })),
      // tools on the floor or in a drawer somebody has opened. An unsearched
      // drawer ships nothing, so the snapshot cannot be read for loot.
      items: [...this.items.values()]
        .filter(it => !it.holder && (!it.container || this.containers.get(it.container)?.searched))
        .map(it => this.itemView(it)),
      containers: [...this.containers.values()].map(c => ({ id: c.id, searched: c.searched })),
      locks: [...this.locks.values()].map(l => ({ id: l.id, open: l.open })),
      // the crowd ships as a seed, not a hundred positions: ~6 KB/s saved per
      // client at 20 Hz, and the visitors animate at full frame rate anyway
      crowd: { seed: this.crowdSeed, count: this.crowd ? this.crowd.count : 0, t: Math.round((this.crowd ? this.crowd.t : 0) * 100) / 100 },
      npcs: []
    }
  }

  /** private view for one player: photos + forgery quality */
  privateFor(id) {
    const p = this.players.get(id)
    if (!p) return { photos: [], forgeries: {}, carrying: null, items: [], digits: [], sel: 0 }
    return {
      photos: p.photos, forgeries: p.forgeries, carrying: p.carrying,
      items: p.items.map(i => this.items.get(i)?.type).filter(Boolean),
      digits: p.digits, sel: p.itemSel || 0
    }
  }
}
