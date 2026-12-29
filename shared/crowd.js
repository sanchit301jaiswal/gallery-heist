/**
 * The visitor crowd.
 *
 * One deterministic simulation, imported by the authoritative server and by the
 * browser. Only a seed, a count and an elapsed time go over the wire: both
 * sides rebuild the same hundred visitors and step them on the same fixed
 * clock, so the crowd a client draws is the crowd the server reasons about.
 *
 * Visitors are plain data. `src/game/crowd.tsx` draws them with instanced
 * meshes; nothing in this file knows that three.js exists.
 *
 * Behaviour is a small state machine per visitor:
 *
 *   walk   following a loop of stations through the galleries
 *   stare  stopped in front of a painting, facing it
 *   sit    seated on a visitor bench
 *   talk   standing in a loose cluster, facing the others
 *
 * Stations come from the real painting list and the real bench list, so a
 * visitor always stops in front of something worth stopping for.
 */

import { PAINTINGS, BENCH_SEATS, resolveCollision, GALLERY_OF } from './world.js'

export const CROWD_TICK = 0.05

/* ------------------------------------------------------------------ rng */
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const pick = (rng, list) => list[Math.floor(rng() * list.length) % list.length]
const between = (rng, a, b) => a + rng() * (b - a)

const SHIRTS = [
  '#33405a', '#3f5a48', '#6b3b3b', '#8a6a3c', '#494a58', '#2d5c66',
  '#7a4a63', '#556b2f', '#b08a5a', '#3b3b3b', '#8a7f6d', '#6d7a8a',
  '#8a6d78', '#7a8a6d', '#6f6a8a', '#c9bfa8', '#a8b0b8', '#5d4a3a'
]
const TROUSERS = ['#2c3038', '#3a332a', '#22262e', '#4a4038', '#2a2f3a', '#5a4a38', '#1e2a34', '#6a6257']
const SKINS = ['#f3d6ba', '#eac0a0', '#dcab84', '#c98f63', '#b07449', '#8f5a36', '#6f4227', '#54301a']
const HAIRS = ['#151110', '#241a12', '#3a2718', '#54371f', '#7b5230', '#a87b45', '#cdb083', '#8e8e8e', '#e4ddcd']

/* ------------------------------------------------------------- stations */
// Where a visitor stands to look at a painting: 2.45 m out from the frame,
// facing it. Painting yaw convention: the frame faces (sin rotY, cos rotY).
export const VIEWS = PAINTINGS.map((p) => {
  const fx = Math.sin(p.rotY)
  const fz = Math.cos(p.rotY)
  return {
    paint: p.id,
    gallery: p.gallery,
    x: p.pos[0] + fx * 2.45,
    z: p.pos[2] + fz * 2.45,
    yaw: Math.atan2(-fx, -fz)
  }
})

const DOORS = { north: [0, -9.9], south: [0, 9.9], east: [9.9, 0], west: [-9.9, 0] }
const CENTERS = { north: [0, -18], south: [0, 18], east: [18, 0], west: [-18, 0] }
const GALLERIES = ['north', 'south', 'east', 'west']

// loose knots of people standing and talking
const CLUSTERS = [
  { gallery: 'atrium', x: -4.0, z: -4.2, n: 3 },
  { gallery: 'atrium', x: 4.2, z: -4.0, n: 3 },
  { gallery: 'atrium', x: 4.4, z: 4.2, n: 4 },
  { gallery: 'atrium', x: -4.4, z: 4.4, n: 3 },
  { gallery: 'north', x: 0, z: -21.5, n: 3 },
  { gallery: 'south', x: 0, z: 21.5, n: 3 },
  { gallery: 'east', x: 21.5, z: 0, n: 3 },
  { gallery: 'west', x: -21.5, z: 0, n: 3 }
]

function shuffle(rng, arr) {
  const a = arr.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const t = a[i]; a[i] = a[j]; a[j] = t
  }
  return a
}

function doorStation(g) {
  const d = DOORS[g]
  return d ? [{ x: d[0], z: d[1], kind: 'pass' }] : []
}

/** the atrium walk between two galleries */
function hop(rng, from, to) {
  const out = []
  if (from !== 'atrium') out.push(...doorStation(from))
  const mid = [
    { x: between(rng, -2.5, 2.5), z: between(rng, -6.5, -3.5), kind: 'pass' },
    { x: between(rng, 3.5, 6.5), z: between(rng, -2.5, 2.5), kind: 'pass' },
    { x: between(rng, -2.5, 2.5), z: between(rng, 3.5, 6.5), kind: 'pass' },
    { x: between(rng, -6.5, -3.5), z: between(rng, -2.5, 2.5), kind: 'pass' }
  ]
  // cross the atrium near the line between the two doors, never through a wall
  const da = DOORS[from] || [0, 0]
  const db = DOORS[to] || [0, 0]
  const best = mid
    .map((m) => ({ m, d: Math.hypot(m.x - da[0], m.z - da[1]) + Math.hypot(m.x - db[0], m.z - db[1]) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 2)
    .map((o) => o.m)
  out.push(...best)
  if (to !== 'atrium') out.push(...doorStation(to))
  return out
}

/** a sweep of one gallery: in by the door, past every painting, out again */
function galleryRoute(rng, g) {
  if (g === 'atrium') {
    return [
      { x: between(rng, -5, -2), z: between(rng, -5, -2), kind: 'pass' },
      { x: between(rng, 2, 5), z: between(rng, 2, 5), kind: 'pass' }
    ]
  }
  const c = CENTERS[g]
  const door = DOORS[g]
  const vs = VIEWS.filter((v) => v.gallery === g)
  if (!vs.length) return doorStation(g)
  let start = 0
  let bd = 1e9
  vs.forEach((v, k) => {
    const d = Math.hypot(v.x - door[0], v.z - door[1])
    if (d < bd) { bd = d; start = k }
  })
  const a0 = Math.atan2(vs[start].z - c[1], vs[start].x - c[0])
  const ordered = vs
    .map((v) => ({ v, a: (Math.atan2(v.z - c[1], v.x - c[0]) - a0 + Math.PI * 4) % (Math.PI * 2) }))
    .sort((p, q) => p.a - q.a)
    .map((p) => p.v)
  const out = [...doorStation(g)]
  for (const v of ordered) out.push({ x: v.x, z: v.z, kind: 'view', yaw: v.yaw, paint: v.paint })
  out.push(...doorStation(g))
  return out
}

function seatStation(seat) {
  return { x: seat.x, z: seat.z, kind: 'seat', yaw: seat.yaw, seat: seat.id }
}

function clusterStation(cluster, slot) {
  const a = (slot / cluster.n) * Math.PI * 2
  const x = cluster.x + Math.cos(a) * 0.78
  const z = cluster.z + Math.sin(a) * 0.78
  return { x, z, kind: 'talk', yaw: Math.atan2(cluster.x - x, cluster.z - z) }
}

/* ---------------------------------------------------------------- bodies */
function makeBody(rng) {
  return {
    H: between(rng, 1.58, 1.94),
    build: between(rng, 0.84, 1.2),
    skin: pick(rng, SKINS),
    shirt: pick(rng, SHIRTS),
    trousers: pick(rng, TROUSERS),
    hair: pick(rng, HAIRS),
    hairStyle: Math.floor(rng() * 4), // 0 short, 1 bun, 2 long, 3 bald
    hat: rng() < 0.1,
    coat: rng() < 0.22,
    bag: rng() < 0.24,
    longSleeve: rng() < 0.6
  }
}

/* ------------------------------------------------------------------ crowd */
/**
 * Build a crowd. Same seed and count on both sides gives the same visitors.
 */
export function createCrowd(seed, count) {
  const rng = mulberry32((seed | 0) || 1)
  const n = Math.max(0, Math.min(160, count | 0))
  const seats = shuffle(rng, BENCH_SEATS)
  const seatUse = new Map() // cluster index -> next slot
  const visitors = []

  const nSit = Math.min(seats.length, Math.round(n * 0.24))
  const nTalk = Math.round(n * 0.2)
  const nStroll = Math.round(n * 0.3)

  for (let k = 0; k < n; k++) {
    let kind = 'walker'
    if (k < nSit) kind = 'sitter'
    else if (k < nSit + nTalk) kind = 'talker'
    else if (k < nSit + nTalk + nStroll) kind = 'stroller'

    const order = shuffle(rng, GALLERIES)
    const g1 = order[0]
    const g2 = order[1]
    let route = []
    let speed = between(rng, 1.15, 1.6)

    if (kind === 'sitter') {
      // a short circuit: sit, look at this gallery, sit again. Long enough to
      // be a reason to be in the room, short enough that seats stay occupied.
      const a = seats[k]
      const ga = GALLERY_OF(a.x, a.z)
      const others = seats.filter((s, j) => j !== k && GALLERY_OF(s.x, s.z) === ga)
      const b = others.length ? others[Math.floor(rng() * others.length)] : a
      route = [seatStation(a), ...galleryRoute(rng, ga), seatStation(b)]
      speed = between(rng, 0.95, 1.3)
    } else if (kind === 'talker') {
      const inG1 = CLUSTERS.filter((c) => c.gallery === g1)
      const pool = inG1.length ? inG1 : CLUSTERS
      const ci = Math.floor(rng() * pool.length)
      const cluster = pool[ci]
      const slot = seatUse.get(cluster) || 0
      seatUse.set(cluster, slot + 1)
      // talkers stand about in knots; their loop is short so the knots stay
      // populated instead of emptying out for minutes at a time
      const cg = cluster.gallery === 'atrium' ? g1 : cluster.gallery
      route = [clusterStation(cluster, slot), ...galleryRoute(rng, cg), clusterStation(cluster, slot + 1)]
      speed = between(rng, 0.95, 1.3)
    } else if (kind === 'stroller') {
      route = [
        ...galleryRoute(rng, g1),
        ...hop(rng, g1, g2),
        ...galleryRoute(rng, g2),
        ...hop(rng, g2, g1)
      ]
      speed = between(rng, 0.72, 1.1)
    } else {
      route = [
        ...galleryRoute(rng, g1),
        ...hop(rng, g1, g2),
        ...galleryRoute(rng, g2),
        ...hop(rng, g2, g1)
      ]
      speed = between(rng, 1.1, 1.6)
    }

    const start = route[0]
    visitors.push({
      id: 'v' + (k + 1),
      kind,
      x: start.x + between(rng, -0.5, 0.5),
      z: start.z + between(rng, -0.5, 0.5),
      px: start.x, pz: start.z,
      yaw: between(rng, -Math.PI, Math.PI),
      pyaw: 0,
      targetYaw: 0,
      state: 'walk',
      timer: 0,
      i: 1,
      route,
      speed,
      moving: true,
      // a stable personal offset: two people rarely stand on the same tile,
      // and it is what stops a knot of visitors collapsing into one body
      offx: between(rng, -0.42, 0.42),
      offz: between(rng, -0.42, 0.42),
      phase: rng() * Math.PI * 2,
      sway: rng() * Math.PI * 2,
      gesture: 0,
      body: makeBody(rng),
      rng: mulberry32((rng() * 0x7fffffff) | 0)
    })
    const v = visitors[visitors.length - 1]
    v.pyaw = v.yaw
    v.targetYaw = v.yaw
  }

  return { seed: seed | 0, count: visitors.length, t: 0, visitors, clusters: CLUSTERS }
}

function stationAt(v) {
  return v.route[v.i % v.route.length]
}
const sx = (st) => (Array.isArray(st) ? st[0] : st.x)
const sz = (st) => (Array.isArray(st) ? st[1] : st.z)

function arrive(v, st) {
  const kind = Array.isArray(st) ? 'pass' : st.kind
  if (kind === 'view' && v.rng() < 0.78) {
    v.state = 'stare'
    v.timer = between(v.rng, 2.5, 11)
    v.targetYaw = st.yaw
  } else if (kind === 'seat') {
    v.state = 'sit'
    v.timer = between(v.rng, 22, 75)
    v.x = st.x; v.z = st.z
    v.targetYaw = st.yaw
  } else if (kind === 'talk') {
    v.state = 'talk'
    v.timer = between(v.rng, 26, 70)
    // stand in the knot but not on the person beside you
    v.x = st.x + v.offx * 0.7; v.z = st.z + v.offz * 0.7
    v.targetYaw = st.yaw
  } else {
    v.i++
  }
}

// How close two visitors may stand before they start making room for each
// other, and how far one tick may push them. The cap is what keeps it from
// looking like a shove: at a 10 Hz tick a full 0.04 m per step is 0.4 m/s.
const SEP_RADIUS = 0.9
const SEP_MAX = 0.09

/**
 * Make room. Every pair of visitors who are not seated pushes apart along the
 * line between them, in index order, so both sides of the network compute the
 * same result from the same seed. Seated visitors are anchored to their seat
 * and never pushed - a bench row is meant to be shoulder to shoulder.
 */
function separate(vs) {
  for (let a = 0; a < vs.length; a++) {
    const A = vs[a]
    if (A.state === 'sit') continue
    for (let b = a + 1; b < vs.length; b++) {
      const B = vs[b]
      if (B.state === 'sit') continue
      const dx = B.x - A.x, dz = B.z - A.z
      const d2 = dx * dx + dz * dz
      if (d2 > SEP_RADIUS * SEP_RADIUS) continue
      let ux, uz, d
      if (d2 < 1e-9) {
        // two bodies exactly on top of each other have no line between them to
        // push along, so pick one from the pair's own indices - deterministic,
        // and it unsticks the pair instead of leaving them welded together
        const ang = ((a + 1) * 2.399963 + b * 0.7853981) % (Math.PI * 2)
        ux = Math.cos(ang); uz = Math.sin(ang); d = 0
      } else {
        d = Math.sqrt(d2); ux = dx / d; uz = dz / d
      }
      const push = Math.min(SEP_MAX, (SEP_RADIUS - d) * 0.5)
      A.x -= ux * push; A.z -= uz * push
      B.x += ux * push; B.z += uz * push
    }
  }
  for (let k = 0; k < vs.length; k++) {
    const v = vs[k]
    if (v.state === 'sit') continue
    const r = resolveCollision(v.x, v.z, 0.3)
    v.x = r.x; v.z = r.z
  }
}

/**
 * Advance the crowd by one fixed step. Both sides call this with the same dt
 * and the same history, which is what keeps them in agreement.
 */
/**
 * Somebody grabbed the wrong person. The room reacts: everyone near it backs
 * away fast for a few seconds, then drifts back to what they were doing. The
 * panic is cosmetic and never changes who is where on the server's books - the
 * crowd is scenery, and a frightened visitor is still scenery.
 */
export function panicCrowd(crowd, x, z, seconds = 6, radius = 10) {
  if (!crowd) return
  for (const v of crowd.visitors) {
    const d = Math.hypot(v.x - x, v.z - z)
    if (d > radius) continue
    const jitter = 0.6 + v.rng() * 0.8
    v.flee = { x, z, until: crowd.t + seconds * jitter }
    if (v.state === 'sit' || v.state === 'talk' || v.state === 'stare') v.state = 'walk'
  }
}

export function stepCrowd(crowd, dt) {
  crowd.t += dt
  const vs = crowd.visitors
  const t = crowd.t

  for (let k = 0; k < vs.length; k++) {
    const v = vs[k]
    v.px = v.x; v.pz = v.z; v.pyaw = v.yaw

    if (v.flee && v.flee.until > t) {
      // away from the trouble, at a pace nobody in this building uses otherwise
      const ax = v.x - v.flee.x, az = v.z - v.flee.z
      const d = Math.hypot(ax, az) || 1
      const sp = 2.2 + v.speed * 0.4
      const nx = v.x + (ax / d) * sp * dt
      const nz = v.z + (az / d) * sp * dt
      const r = resolveCollision(nx, nz, 0.3)
      v.x = r.x; v.z = r.z
      v.targetYaw = Math.atan2(ax / d, az / d)
      v.moving = true
      let diff = ((v.targetYaw - v.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI
      v.yaw += diff * Math.min(1, dt * 6)
      v.phase += dt * Math.PI * 2 * 2.4
      v.gesture = 0
      continue
    }
    if (v.flee) { v.flee = null; v.state = 'walk'; v.i++ }
    if (v.state === 'walk') {
      const st = stationAt(v)
      const loose = !Array.isArray(st) && (st.kind === 'view' || st.kind === 'talk')
      const tx = sx(st) + (loose ? v.offx : 0), tz = sz(st) + (loose ? v.offz : 0)
      const dx = tx - v.x, dz = tz - v.z
      const d = Math.hypot(dx, dz)
      // standing visitors keep making room for each other, so the radius that
      // counts as "arrived" has to be wider than the shove or nobody ever
      // settles into a stare or a conversation
      const reach = Array.isArray(st) ? 0.6 : (st.kind === 'talk' ? 0.95 : st.kind === 'seat' ? 0.5 : 0.7)
      if (d < reach) { arrive(v, st); v.moving = false; continue }
      // a person's pace drifts a little rather than holding one exact speed
      const sp = v.speed * (1 + 0.1 * Math.sin(t * 0.6 + v.sway))
      const step = Math.min(d, sp * dt)
      const nx = v.x + (dx / d) * step
      const nz = v.z + (dz / d) * step
      const r = resolveCollision(nx, nz, 0.3)
      v.x = r.x; v.z = r.z
      v.targetYaw = Math.atan2(dx, dz)
      v.moving = true
    } else {
      v.moving = false
      v.timer -= dt
      if (v.timer <= 0) {
        v.i++
        v.state = 'walk'
        v.moving = true
      }
    }

    // turn toward the heading at a human rate instead of snapping
    let diff = ((v.targetYaw - v.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI
    v.yaw += diff * Math.min(1, dt * 4)

    // gait clock: walkers step, everyone else breathes
    const cadence = v.moving ? 1.55 + v.speed * 0.85 : 0.22
    v.phase += dt * Math.PI * 2 * cadence

    // a talking visitor gestures now and then
    if (v.state === 'talk') v.gesture = Math.max(0, Math.sin(t * 0.9 + v.sway * 3) - 0.72) / 0.28
    else v.gesture = Math.max(0, v.gesture - dt * 2)
  }

  // keep bodies from stacking. The old pass only nudged walkers and used a
  // 0.66 m radius, which is narrower than two people, so a knot of talkers
  // could absorb everyone who walked into it and the crowd read as a blob.
  separate(vs)
}

/** Step until the crowd's clock reaches `t`, so a late joiner lands in step. */
export function syncCrowd(crowd, t, maxSteps = 400) {
  let n = 0
  while (crowd.t + 1e-6 < t && n < maxSteps) { stepCrowd(crowd, CROWD_TICK); n++ }
  return n
}

/* ---------------------------------------------------------------- queries */
/** How many visitors are within r of a point. A crowd is cover. */
export function coverAt(crowd, x, z, r = 4.2) {
  if (!crowd) return 0
  let n = 0
  for (const v of crowd.visitors) {
    const dx = v.x - x, dz = v.z - z
    if (dx * dx + dz * dz < r * r) n++
  }
  return n
}

/**
 * The local flow of the crowd: the average heading of the visitors walking
 * near a point. A visitor walks with the flow; someone cutting across it reads
 * as wrong at a glance.
 */
export function flowAt(crowd, x, z, r = 7) {
  const out = { x: 0, z: 0, count: 0, mag: 0 }
  if (!crowd) return out
  const r2 = r * r
  for (const v of crowd.visitors) {
    if (!v.moving) continue
    const dx = v.x - x, dz = v.z - z
    if (dx * dx + dz * dz > r2) continue
    out.x += Math.sin(v.yaw)
    out.z += Math.cos(v.yaw)
    out.count++
  }
  const m = Math.hypot(out.x, out.z)
  if (m > 1e-6) { out.x /= m; out.z /= m; out.mag = m / Math.max(1, out.count) }
  else { out.x = 0; out.z = 0; out.mag = 0 }
  return out
}

/** Nearest free-standing visitor bench seat, for a player who wants to sit. */
export function nearestSeat(x, z, max = 2.4) {
  let best = null
  let bd = max
  for (const s of BENCH_SEATS) {
    const d = Math.hypot(s.x - x, s.z - z)
    if (d < bd) { bd = d; best = s }
  }
  return best
}

/** Counts by state, for tests and for the perf overlay. */
export function crowdStats(crowd) {
  const out = { total: 0, walk: 0, stare: 0, sit: 0, talk: 0 }
  if (!crowd) return out
  for (const v of crowd.visitors) {
    out.total++
    out[v.state] = (out[v.state] || 0) + 1
  }
  return out
}
