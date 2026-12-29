// Shared world definition: layout, colliders, paintings, spawns.
// Imported by both the authoritative server (node) and the client (vite).
import { LOCK_ROOMS, LOCK_WALLS, DOOR_COLLIDERS } from './locks.js'
import { CONTAINERS } from './items.js'

export const WORLD = {
  ceiling: 7,
  minX: -27.4, maxX: 27.4, minZ: -27.4, maxZ: 27.4,
  atrium: 9,          // atrium interior half-size
  gallery: 27         // outer half-size of the cross
}

export const PLAYER_RADIUS = 0.42
export const WALK_SPEED = 3.1
export const RUN_SPEED = 5.5
export const STROLL_SPEED = 1.35   // the visitor amble: the blend verb

export const INTERACT_RANGE = 2.6

export const ROOMS = [
  { id: 'atrium', name: 'Grand Atrium', rect: [-9, -9, 9, 9] },
  { id: 'north', name: 'North Gallery', sub: 'The Old Masters', rect: [-9, -27, 9, -9] },
  { id: 'south', name: 'South Gallery', sub: 'Modern Works', rect: [-9, 9, 9, 27] },
  { id: 'east', name: 'East Gallery', sub: 'Sculpture Court', rect: [9, -9, 27, 9] },
  { id: 'west', name: 'West Gallery', sub: 'Antiquities', rect: [-27, -9, -9, 9] },
  // the two locked rooms, off the north gallery (see shared/locks.js)
  ...LOCK_ROOMS.map(r => ({ id: r.id, name: r.name, rect: r.rect }))
]

const T = 0.6
const H = 7

// Wall boxes: centre on the boundary lines, 0.6 thick, 7 tall.
function wall(cx, cz, w, d) {
  return { minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, h: H }
}

export const WALLS = [
  // atrium / gallery dividers with 6m doorways
  wall(-6, -9, 6, T), wall(6, -9, 6, T),
  wall(-6, 9, 6, T), wall(6, 9, 6, T),
  wall(9, -6, T, 6), wall(9, 6, T, 6),
  wall(-9, -6, T, 6), wall(-9, 6, T, 6),
  // north gallery shell. The two side walls are split to leave a 2.4 m doorway
  // at z -17.6..-15.2, one into the vault and one into the security office.
  wall(0, -27, 18.6, T),
  wall(-9, -22.45, T, 9.7), wall(-9, -11.95, T, 6.5),
  wall(9, -22.45, T, 9.7), wall(9, -11.95, T, 6.5),
  ...LOCK_WALLS,
  // south gallery shell
  wall(0, 27, 18.6, T), wall(-9, 18, T, 18.6), wall(9, 18, T, 18.6),
  // east gallery shell
  wall(27, 0, T, 18.6), wall(18, -9, 18.6, T), wall(18, 9, 18.6, T),
  // west gallery shell
  wall(-27, 0, T, 18.6), wall(-18, -9, 18.6, T), wall(-18, 9, 18.6, T)
]

export const CEILINGS = [
  { rect: [-9, -27, 9, -9] }, { rect: [-9, 9, 9, 27] },
  { rect: [9, -9, 27, 9] }, { rect: [-27, -9, -9, 9] }
]

// --- paintings -------------------------------------------------------------
let pid = 0
function P(gallery, pos, rotY, w, h, title, artist, value, seed) {
  return { id: 'p' + (++pid), gallery, pos, rotY, size: [w, h], title, artist, value, seed }
}

const N = -26.62, S = 26.62, E = 26.62, W = -26.62
const NY = 2.9

export const PAINTINGS = [
  // North gallery - north wall + side walls
  P('north', [-6.2, NY, N], 0, 2.4, 1.7, 'The Amber Hour', 'L. Moreau', 120, 11),
  P('north', [-1.8, NY, N], 0, 1.5, 1.9, 'Study in Ochre', 'L. Moreau', 85, 12),
  P('north', [1.8, NY, N], 0, 2.8, 1.6, 'Procession at Dusk', 'A. Vintner', 140, 13),
  P('north', [6.2, NY, N], 0, 1.7, 1.7, 'Quiet Interior', 'A. Vintner', 95, 14),
  P('north', [-8.56, NY, -20], Math.PI / 2, 1.9, 1.4, 'Cypress and Field', 'M. Okonkwo', 90, 15),
  P('north', [8.56, NY, -20], -Math.PI / 2, 1.9, 1.4, 'Two Sisters', 'M. Okonkwo', 110, 16),

  // South gallery
  P('south', [-6.2, NY, S], Math.PI, 2.6, 1.7, 'Harbour Lights', 'R. Delacroix', 130, 21),
  P('south', [-1.8, NY, S], Math.PI, 1.6, 1.9, 'Blue Room', 'R. Delacroix', 88, 22),
  P('south', [1.8, NY, S], Math.PI, 2.2, 1.6, 'The Rehearsal', 'J. Sorensen', 105, 23),
  P('south', [6.2, NY, S], Math.PI, 1.8, 1.8, 'Woman with Kite', 'J. Sorensen', 118, 24),
  P('south', [-8.56, NY, 20], Math.PI / 2, 1.8, 1.4, 'Still Life, Pears', 'H. Ito', 76, 25),
  P('south', [8.56, NY, 20], -Math.PI / 2, 1.8, 1.4, 'Winter Garden', 'H. Ito', 96, 26),

  // East gallery
  P('east', [E, NY, -5], -Math.PI / 2, 2.2, 1.7, 'Golden Section', 'P. Nkemelu', 125, 31),
  P('east', [E, NY, 0], -Math.PI / 2, 2.6, 1.9, 'The Cartographer', 'P. Nkemelu', 145, 32),
  P('east', [E, NY, 5], -Math.PI / 2, 2.0, 1.6, 'Red Verandah', 'C. Beaumont', 100, 33),
  P('east', [18, NY, -8.56], 0, 1.7, 1.5, 'Morning Ferry', 'C. Beaumont', 82, 34),
  P('east', [18, NY, 8.56], Math.PI, 1.7, 1.5, 'Terrace at Noon', 'S. Rahimi', 92, 35),

  // West gallery
  P('west', [W, NY, -5], Math.PI / 2, 2.4, 1.7, 'Antique Fragment', 'S. Rahimi', 135, 41),
  P('west', [W, NY, 0], Math.PI / 2, 2.7, 1.9, 'The Long Gallery', 'D. Ashworth', 150, 42),
  P('west', [W, NY, 5], Math.PI / 2, 2.0, 1.6, 'Marble and Shadow', 'D. Ashworth', 108, 43),
  P('west', [-18, NY, -8.56], 0, 1.6, 1.4, 'Vessel Study', 'T. Lindqvist', 70, 44),
  P('west', [-18, NY, 8.56], Math.PI, 1.6, 1.4, 'Folded Cloth', 'T. Lindqvist', 78, 45)
]

export const TOTAL_VALUE = PAINTINGS.reduce((a, p) => a + p.value, 0)

// --- forgery benches -------------------------------------------------------
export const BENCHES = [
  { id: 'b1', pos: [-7.9, -14.2], rotY: Math.PI / 2, name: 'Conservation Table' },
  { id: 'b2', pos: [7.9, 14.2], rotY: Math.PI / 2, name: 'Conservation Table' },
  { id: 'b3', pos: [24.2, 6.6], rotY: -Math.PI / 2, name: 'Conservation Table' },
  { id: 'b4', pos: [-24.2, -6.6], rotY: Math.PI / 2, name: 'Conservation Table' }
]

// --- visitor benches -------------------------------------------------------
// Free-standing benches the public can sit on. The crowd sits here, and the
// player can sit on them too (the blend verb). Rendered by src/game/crowd.tsx;
// the seat anchors below are the single source of truth for both.
export const VISITOR_BENCHES = [
  { id: 'vb1', pos: [-3.4, -17.5], rotY: 0 },
  { id: 'vb2', pos: [3.4, -17.5], rotY: 0 },
  { id: 'vb3', pos: [0, -23.2], rotY: Math.PI },
  { id: 'vb4', pos: [-3.4, 17.5], rotY: Math.PI },
  { id: 'vb5', pos: [3.4, 17.5], rotY: Math.PI },
  { id: 'vb6', pos: [0, 23.2], rotY: 0 },
  { id: 'vb7', pos: [17.5, -3.4], rotY: -Math.PI / 2 },
  { id: 'vb8', pos: [17.5, 3.4], rotY: -Math.PI / 2 },
  { id: 'vb9', pos: [-17.5, -3.4], rotY: Math.PI / 2 },
  { id: 'vb10', pos: [-17.5, 3.4], rotY: Math.PI / 2 },
  { id: 'vb11', pos: [0, -7.4], rotY: 0 },
  { id: 'vb12', pos: [0, 7.4], rotY: Math.PI }
]

export const VISITOR_BENCH_SIZE = [1.9, 0.5]   // length along local x, depth along local z
export const VISITOR_BENCH_SEAT_Y = 0.45

// Three seats per bench, on the front edge so a body sits on the seat and its
// feet reach the floor.
const SEAT_LOCAL_Z = 0.30
const SEAT_LOCAL_X = [-0.62, 0, 0.62]
export const BENCH_SEATS = VISITOR_BENCHES.flatMap(b => {
  const c = Math.cos(b.rotY), s = Math.sin(b.rotY)
  return SEAT_LOCAL_X.map((lx, i) => ({
    id: b.id + '-' + i,
    bench: b.id,
    x: b.pos[0] + lx * c + SEAT_LOCAL_Z * s,
    z: b.pos[1] - lx * s + SEAT_LOCAL_Z * c,
    yaw: b.rotY
  }))
})

// --- the getaway van -------------------------------------------------------
// A real vehicle, parked across the South Gallery with its cargo doors open
// toward the atrium. The rolled canvas has to go through that opening: walking
// it in works, because the bay mouth is an arm's length past the bumper, and
// throwing it in is the ranged option for when a guard is on you. The bay mouth
// below is the single source of truth for the model, the server's ballistics
// and the client's aim preview.
export const VAN = {
  x: 0,
  rear: 13.0,        // the open end of the cargo bay, facing the doorway
  front: 18.4,
  halfW: 1.16,
  roof: 2.32,
  floor: 0.42,
  bay: { x: 0, z: 13.0, halfW: 0.92, y0: 0.42, y1: 1.80 },
  loadRange: 1.45    // close enough to set the roll down inside the bay
}

export const THROW = {
  reach: 7.5,        // how close you must be to throw at the van at all
  chargeTime: 1.1,   // seconds of holding E for a full-power throw
  dropTap: 0.14,     // a tap shorter than this sets the roll down instead
  minSpeed: 4.2,
  maxSpeed: 12.5,
  elevation: 0.4363, // launch angle above the horizon, radians (25 deg)
  gravity: 18,
  handY: 1.45
}

// --- props (collidable) ----------------------------------------------------
export const PEDESTALS = [
  { id: 's1', pos: [0, 0], size: [2.2, 2.2], kind: 'grand' },
  { id: 's2', pos: [-6.2, -6.2], size: [1.1, 1.1], kind: 'bust' },
  { id: 's3', pos: [6.2, -6.2], size: [1.1, 1.1], kind: 'bust' },
  { id: 's4', pos: [-6.2, 6.2], size: [1.1, 1.1], kind: 'bust' },
  { id: 's5', pos: [6.2, 6.2], size: [1.1, 1.1], kind: 'bust' },
  { id: 's6', pos: [-16, -4.5], size: [1.0, 1.0], kind: 'bust' },
  { id: 's7', pos: [16, 4.5], size: [1.0, 1.0], kind: 'bust' },
  { id: 's8', pos: [-4.5, -16], size: [1.0, 1.0], kind: 'bust' },
  { id: 's9', pos: [4.5, 16], size: [1.0, 1.0], kind: 'bust' }
]

export const BENCH_COLLIDER = [1.9, 1.1]

function box(cx, cz, w, d) {
  return { minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, h: 1 }
}

export const COLLIDERS = [
  ...WALLS.map(w => ({ minX: w.minX, maxX: w.maxX, minZ: w.minZ, maxZ: w.maxZ, h: w.h })),
  // the two doorways: solid until their lock is open (see resolveCollision)
  ...DOOR_COLLIDERS,
  // searchable furniture
  ...CONTAINERS.map(c => {
    const quarter = Math.abs(Math.abs(c.rotY) - Math.PI / 2) < 0.01
    const w = quarter ? c.size[1] : c.size[0]
    const d = quarter ? c.size[0] : c.size[1]
    return box(c.pos[0], c.pos[1], w, d)
  }),
  ...PEDESTALS.map(p => box(p.pos[0], p.pos[1], p.size[0], p.size[1])),
  // benches are rotated a quarter turn, so their collider swaps width/depth
  ...BENCHES.map(b => {
    const quarter = Math.abs(Math.abs(b.rotY) - Math.PI / 2) < 0.01
    const w = quarter ? BENCH_COLLIDER[1] : BENCH_COLLIDER[0]
    const d = quarter ? BENCH_COLLIDER[0] : BENCH_COLLIDER[1]
    return box(b.pos[0], b.pos[1], w, d)
  }),
  // visitor benches: low, so they never block the camera or a sight line
  ...VISITOR_BENCHES.map(b => {
    const quarter = Math.abs(Math.abs(b.rotY) - Math.PI / 2) < 0.01
    const w = quarter ? VISITOR_BENCH_SIZE[1] : VISITOR_BENCH_SIZE[0]
    const d = quarter ? VISITOR_BENCH_SIZE[0] : VISITOR_BENCH_SIZE[1]
    return { ...box(b.pos[0], b.pos[1], w, d), h: 0.9 }
  }),
  // the getaway van: a solid body, so the only way in is the open cargo doors
  {
    ...box(VAN.x, (VAN.rear + VAN.front) / 2, VAN.halfW * 2, VAN.front - VAN.rear),
    h: VAN.roof
  }
]

// --- spawns ----------------------------------------------------------------
export const SPAWNS = {
  thief: [[-2.4, 13.5], [2.4, 13.5], [-6.4, 14.6], [6.4, 14.6]],
  security: [[-2.4, -13.5], [2.4, -13.5], [-6.4, -14.6], [6.4, -14.6]],
  spectator: [[0, 0]]
}

// The way out is the van at the south doorway, where the thieves came in.
// ESCAPE is the delivery point itself: the open mouth of the cargo bay.
export const ESCAPE = { x: VAN.bay.x, z: VAN.bay.z, r: VAN.loadRange }

/**
 * Where a thrown roll goes. One function, used by the server (authoritative)
 * and by the client (the aim preview), so what the preview shows is what the
 * roll does. Returns the floor landing point, the point where the path crosses
 * the cargo-bay mouth when it goes in, and a sampled arc for the preview.
 */
export function throwPath(fromX, fromZ, aimX, aimZ, power) {
  const p = Math.max(0, Math.min(1, Number(power) || 0))
  const speed = THROW.minSpeed + p * (THROW.maxSpeed - THROW.minSpeed)
  const e = THROW.elevation, g = THROW.gravity, y0 = THROW.handY
  const vh = speed * Math.cos(e)
  const vy = speed * Math.sin(e)
  const tLand = (vy + Math.sqrt(vy * vy + 2 * g * y0)) / g
  const at = (t) => ({ x: fromX + aimX * vh * t, y: y0 + vy * t - 0.5 * g * t * t, z: fromZ + aimZ * vh * t })
  const land = at(tLand)
  let cross = null
  let tEnd = tLand
  const dz = VAN.bay.z - fromZ
  if (aimZ > 0.02 && dz > 0) {
    const tc = dz / (vh * aimZ)
    if (tc > 0 && tc <= tLand) {
      const pt = at(tc)
      if (Math.abs(pt.x - VAN.bay.x) <= VAN.bay.halfW && pt.y >= VAN.bay.y0 && pt.y <= VAN.bay.y1) {
        cross = pt
        tEnd = tc
      }
    }
  }
  const pts = []
  const N = 18
  for (let i = 0; i <= N; i++) pts.push(at((tEnd * i) / N))
  return { land, cross, banked: !!cross, pts, speed }
}
// the holding cell at the north end: a guard carries a suspect here to lock them up
export const CELL = { x: 0, z: -24.5, r: 3.4 }

export const GALLERY_OF = (x, z) => {
  if (z < -9 && Math.abs(x) < 9) return 'north'
  if (z > 9 && Math.abs(x) < 9) return 'south'
  if (x > 9 && Math.abs(z) < 9) return 'east'
  if (x < -9 && Math.abs(z) < 9) return 'west'
  if (Math.abs(x) < 9 && Math.abs(z) < 9) return 'atrium'
  return 'north'
}

// --- collision -------------------------------------------------------------
// Push a circle out of every box it overlaps. Two passes handles corners.
export function resolveCollision(x, z, r, open = null) {
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < COLLIDERS.length; i++) {
      const b = COLLIDERS[i]
      if (b.lock && open && open.has(b.lock)) continue
      const cx = Math.max(b.minX, Math.min(x, b.maxX))
      const cz = Math.max(b.minZ, Math.min(z, b.maxZ))
      let dx = x - cx, dz = z - cz
      let d2 = dx * dx + dz * dz
      if (d2 > r * r) continue
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2)
        x = cx + (dx / d) * r
        z = cz + (dz / d) * r
      } else {
        // centre inside the box: push out along the shallowest axis
        const l = x - b.minX, rr = b.maxX - x, t = z - b.minZ, bb = b.maxZ - z
        const m = Math.min(l, rr, t, bb)
        if (m === l) x = b.minX - r
        else if (m === rr) x = b.maxX + r
        else if (m === t) z = b.minZ - r
        else z = b.maxZ + r
      }
    }
  }
  return { x, z }
}

export function clampWorld(x, z) {
  return {
    x: Math.max(WORLD.minX + 1, Math.min(WORLD.maxX - 1, x)),
    z: Math.max(WORLD.minZ + 1, Math.min(WORLD.maxZ - 1, z))
  }
}

export function moveTo(x, z, dx, dz, r = PLAYER_RADIUS, open = null) {
  const nx = Math.max(-28, Math.min(28, x + dx))
  const nz = Math.max(-28, Math.min(28, z + dz))
  return resolveCollision(nx, nz, r, open)
}

/**
 * How far along the segment (0..1) the first wall sits, so a camera can be
 * pulled in front of anything blocking the view.
 */
export function segmentBlock(x1, z1, x2, z2, pad = 0.3) {
  const dx = x2 - x1, dz = z2 - z1
  let best = 1
  for (let i = 0; i < COLLIDERS.length; i++) {
    const b = COLLIDERS[i]
    if (b.h !== undefined && b.h < 2.2) continue
    const minX = b.minX - pad, maxX = b.maxX + pad
    const minZ = b.minZ - pad, maxZ = b.maxZ + pad
    let t0 = 0, t1 = 1
    if (Math.abs(dx) < 1e-6) {
      if (x1 < minX || x1 > maxX) continue
    } else {
      let ta = (minX - x1) / dx, tb = (maxX - x1) / dx
      if (ta > tb) { const tmp = ta; ta = tb; tb = tmp }
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb)
      if (t0 > t1) continue
    }
    if (Math.abs(dz) < 1e-6) {
      if (z1 < minZ || z1 > maxZ) continue
    } else {
      let ta = (minZ - z1) / dz, tb = (maxZ - z1) / dz
      if (ta > tb) { const tmp = ta; ta = tb; tb = tmp }
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb)
      if (t0 > t1) continue
    }
    if (t0 >= 0 && t0 < best) best = t0
  }
  return best
}

/** Distance from a point to the nearest tall collider, for camera clearance. */
export function clearanceAt(x, z) {
  let best = 99
  for (let i = 0; i < COLLIDERS.length; i++) {
    const b = COLLIDERS[i]
    if (b.h !== undefined && b.h < 2.2) continue
    const cx = Math.max(b.minX, Math.min(x, b.maxX))
    const cz = Math.max(b.minZ, Math.min(z, b.maxZ))
    const d = Math.hypot(x - cx, z - cz)
    if (d < best) best = d
  }
  return best
}

export function dist(ax, az, bx, bz) {
  return Math.hypot(ax - bx, az - bz)
}
