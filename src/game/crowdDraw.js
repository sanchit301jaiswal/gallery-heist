/**
 * Drawing the crowd, in plain three.js.
 *
 * This file is deliberately not React: the browser test harness
 * (`/workspace/crowd-proof`) imports it directly, so the numbers and the
 * screenshots come from the same code the game runs, not from a copy of it.
 *
 * One InstancedMesh per body part. A visitor is ~13 instances spread across
 * those meshes, so a hundred visitors cost 13 draw calls, not thousands.
 */

import * as THREE from 'three'
// @ts-ignore
import { VISITOR_BENCHES, VISITOR_BENCH_SIZE, VISITOR_BENCH_SEAT_Y } from '../../shared/world.js'

const SPHERE = new THREE.SphereGeometry(0.5, 9, 7)
const LIMB = new THREE.CylinderGeometry(0.5, 0.4, 1, 7)
const BOX = new THREE.BoxGeometry(1, 1, 1)

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)

let _blob = null
export function blobTexture() {
  if (_blob) return _blob
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31)
  g.addColorStop(0, 'rgba(0,0,0,0.55)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  _blob = new THREE.CanvasTexture(c)
  return _blob
}

function inst(geo, mat, cap, shadows) {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, cap))
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  m.castShadow = shadows
  m.receiveShadow = false
  m.frustumCulled = false
  m.count = 0
  return m
}

export function buildParts(n, shadows = true) {
  const group = new THREE.Group()
  group.name = 'crowd'
  const skin = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.82 })
  const cloth = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92 })
  const hairM = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.72 })

  const mk = (geo, mat, cap) => {
    const m = inst(geo, mat, cap, shadows)
    group.add(m)
    return m
  }
  const parts = {
    head: mk(SPHERE, skin, n),
    hair: mk(SPHERE, hairM, n),
    hairExtra: mk(SPHERE, hairM, n),
    hat: mk(LIMB, cloth, n),
    torso: mk(LIMB, cloth, n),
    coat: mk(LIMB, cloth, n),
    hips: mk(LIMB, cloth, n),
    armU: mk(LIMB, cloth, 2 * n),
    armF: mk(LIMB, skin, 2 * n),
    thigh: mk(LIMB, cloth, 2 * n),
    shin: mk(LIMB, cloth, 2 * n),
    shoe: mk(BOX, cloth, 2 * n),
    bag: mk(BOX, cloth, n)
  }
  parts.blob = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, opacity: 0.42 }),
    Math.max(1, n)
  )
  parts.blob.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  parts.blob.frustumCulled = false
  parts.blob.renderOrder = 1
  group.add(parts.blob)

  parts.group = group
  parts.all = [
    parts.head, parts.hair, parts.hairExtra, parts.hat, parts.torso, parts.coat, parts.hips,
    parts.armU, parts.armF, parts.thigh, parts.shin, parts.shoe, parts.bag, parts.blob
  ]
  parts.dispose = () => {
    for (const m of parts.all) {
      m.geometry.dispose()
      ;m.material.dispose()
      m.dispose()
    }
  }
  return parts
}

/** Paint each visitor once: skin, hair, shirt, trousers. */
export function paintParts(parts, crowd) {
  const col = new THREE.Color()
  const set = (m, i, hex) => { col.set(hex); m.setColorAt(i, col) }
  crowd.visitors.forEach((v, i) => {
    const b = v.body
    set(parts.head, i, b.skin)
    set(parts.hair, i, b.hair)
    set(parts.hairExtra, i, b.hair)
    set(parts.hat, i, b.coat ? '#2f3338' : '#3a3f45')
    set(parts.torso, i, b.shirt)
    set(parts.coat, i, b.shirt)
    set(parts.hips, i, b.trousers)
    set(parts.bag, i, b.trousers)
    set(parts.armU, 2 * i, b.longSleeve ? b.shirt : b.skin)
    set(parts.armU, 2 * i + 1, b.longSleeve ? b.shirt : b.skin)
    set(parts.armF, 2 * i, b.skin)
    set(parts.armF, 2 * i + 1, b.skin)
    set(parts.thigh, 2 * i, b.trousers)
    set(parts.thigh, 2 * i + 1, b.trousers)
    set(parts.shin, 2 * i, b.trousers)
    set(parts.shin, 2 * i + 1, b.trousers)
    set(parts.shoe, 2 * i, '#1d1d20')
    set(parts.shoe, 2 * i + 1, '#1d1d20')
  })
  for (const m of parts.all) if (m.instanceColor) m.instanceColor.needsUpdate = true
}

/* --------------------------------------------------------------- benches */
export function buildBenches(shadows = true) {
  const group = new THREE.Group()
  group.name = 'visitor-benches'
  const n = VISITOR_BENCHES.length
  const seatGeo = new THREE.BoxGeometry(VISITOR_BENCH_SIZE[0], 0.09, VISITOR_BENCH_SIZE[1])
  const backGeo = new THREE.BoxGeometry(VISITOR_BENCH_SIZE[0], 0.42, 0.07)
  const legGeo = new THREE.BoxGeometry(0.09, VISITOR_BENCH_SEAT_Y, 0.09)
  const wood = new THREE.MeshStandardMaterial({ color: '#8a6440', roughness: 0.62 })
  const woodDark = new THREE.MeshStandardMaterial({ color: '#5d4029', roughness: 0.66 })
  const seats = new THREE.InstancedMesh(seatGeo, wood, n)
  const backs = new THREE.InstancedMesh(backGeo, woodDark, n)
  const legs = new THREE.InstancedMesh(legGeo, woodDark, n * 4)
  for (const m of [seats, backs, legs]) { m.castShadow = shadows; m.receiveShadow = true; m.frustumCulled = false }
  const d = new THREE.Object3D()
  VISITOR_BENCHES.forEach((b, i) => {
    const cy = Math.cos(b.rotY), sy = Math.sin(b.rotY)
    const at = (lx, ly, lz) => [b.pos[0] + lx * cy + lz * sy, ly, b.pos[1] - lx * sy + lz * cy]
    let p = at(0, VISITOR_BENCH_SEAT_Y, 0)
    d.position.set(p[0], p[1], p[2]); d.rotation.set(0, b.rotY, 0); d.scale.set(1, 1, 1); d.updateMatrix()
    seats.setMatrixAt(i, d.matrix)
    p = at(0, VISITOR_BENCH_SEAT_Y + 0.26, -0.22)
    d.position.set(p[0], p[1], p[2]); d.updateMatrix()
    backs.setMatrixAt(i, d.matrix)
    ;[[-0.78, -0.17], [0.78, -0.17], [-0.78, 0.17], [0.78, 0.17]].forEach(([lx, lz], k) => {
      const q = at(lx, VISITOR_BENCH_SEAT_Y / 2, lz)
      d.position.set(q[0], q[1], q[2]); d.updateMatrix()
      legs.setMatrixAt(i * 4 + k, d.matrix)
    })
  })
  seats.instanceMatrix.needsUpdate = true
  backs.instanceMatrix.needsUpdate = true
  legs.instanceMatrix.needsUpdate = true
  group.add(seats, backs, legs)
  return {
    group,
    dispose: () => {
      for (const m of [seats, backs, legs]) { m.geometry.dispose(); m.dispose() }
      wood.dispose(); woodDark.dispose()
    }
  }
}

/* ------------------------------------------------------------------ pose */

const look = {
  hipY: 0, thighL: 0, shinL: 0, thighR: 0, shinR: 0,
  armL: 0, armR: 0, elbowL: 0, elbowR: 0, spine: 0, head: 0, headYaw: 0
}

function poseOf(v, t, out) {
  const H = v.body.H
  out.hipY = 0.452 * H
  out.spine = 0
  out.head = 0
  out.headYaw = 0

  if (v.state === 'sit') {
    out.hipY = VISITOR_BENCH_SEAT_Y + 0.035
    out.thighL = -1.36; out.thighR = -1.36
    out.shinL = 1.44; out.shinR = 1.44
    out.armL = -0.42; out.armR = -0.42
    out.elbowL = 0.62; out.elbowR = 0.62
    out.spine = -0.04 + 0.02 * Math.sin(t * 0.8 + v.sway)
    out.head = -0.05
    out.headYaw = 0.28 * Math.sin(t * 0.23 + v.sway)
    return out
  }
  if (v.state === 'stare') {
    const sway = Math.sin(t * 0.5 + v.sway)
    out.hipY = 0.452 * H - 0.006 + 0.004 * Math.sin(t * 1.4 + v.sway)
    out.thighL = 0.02 * sway
    out.thighR = -0.02 * sway
    out.shinL = 0.06; out.shinR = 0.06
    out.armL = 0.34; out.armR = 0.34
    out.elbowL = 0.5; out.elbowR = 0.5
    out.spine = -0.02
    out.head = -0.12
    out.headYaw = 0.06 * Math.sin(t * 0.31 + v.sway)
    return out
  }
  if (v.state === 'talk') {
    const sway = Math.sin(t * 0.6 + v.sway)
    out.hipY = 0.452 * H - 0.008
    out.thighL = 0.03 * sway
    out.thighR = -0.03 * sway
    out.shinL = 0.08; out.shinR = 0.08
    out.armL = -0.1 + 0.06 * sway
    out.armR = -0.1 - 0.06 * sway
    out.elbowL = 0.35 + 0.1 * sway
    out.elbowR = 0.35 - 0.1 * sway
    const g = v.gesture || 0
    if (g > 0.02) { out.armR = -0.55 * g - 0.1; out.elbowR = 0.35 + 1.15 * g }
    out.spine = 0.01
    out.head = -0.02
    out.headYaw = 0.1 * Math.sin(t * 0.37 + v.sway * 2)
    return out
  }

  const sp = v.speed
  const A = clamp(0.3 + sp * 0.16, 0.3, 0.52)
  const p = v.phase
  out.hipY = 0.452 * H - 0.02 + 0.012 * Math.cos(2 * p)
  out.thighL = -A * Math.sin(p)
  out.thighR = -A * Math.sin(p + Math.PI)
  out.shinL = 0.12 + 0.55 * Math.max(0, Math.cos(p))
  out.shinR = 0.12 + 0.55 * Math.max(0, Math.cos(p + Math.PI))
  out.armL = 0.26 * Math.sin(p)
  out.armR = 0.26 * Math.sin(p + Math.PI)
  out.elbowL = 0.28 + 0.16 * Math.max(0, Math.sin(p))
  out.elbowR = 0.28 + 0.16 * Math.max(0, Math.sin(p + Math.PI))
  out.spine = 0.02
  out.head = -0.02
  out.headYaw = 0.05 * Math.sin(t * 0.4 + v.sway)
  return out
}

/* ------------------------------------------------------------------ draw */
const dummy = new THREE.Object3D()

/**
 * Write every instance matrix for this frame. `alpha` interpolates between the
 * last two fixed sim steps so the crowd is smooth at any frame rate.
 */
export function drawCrowd(parts, crowd, alpha) {
  const N = crowd.count
  for (const k of ['head', 'hair', 'hairExtra', 'hat', 'torso', 'coat', 'hips', 'bag', 'blob']) parts[k].count = N
  for (const k of ['armU', 'armF', 'thigh', 'shin', 'shoe']) parts[k].count = 2 * N

  const T = crowd.t + alpha * 0.05
  for (let i = 0; i < N; i++) {
    const v = crowd.visitors[i]
    const b = v.body
    const H = b.H
    const w = b.build

    const x = v.px + (v.x - v.px) * alpha
    const z = v.pz + (v.z - v.pz) * alpha
    const dy = ((v.yaw - v.pyaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI
    const yaw = v.pyaw + dy * alpha
    const cy = Math.cos(yaw), sy = Math.sin(yaw)

    const L = poseOf(v, T, look)
    const hipY = L.hipY
    const thighLen = 0.202 * H
    const shinLen = 0.2 * H
    const shoulderY = hipY + 0.257 * H
    const headY = hipY + 0.42 * H
    const headR = 0.115 * H
    const hipX = 0.05 * H * w
    const shoulderX = 0.11 * H * w

    const wx = (lx, lz) => x + lx * cy + lz * sy
    const wz = (lx, lz) => z - lx * sy + lz * cy

    // legs
    for (let s = 0; s < 2; s++) {
      const side = s === 0 ? -1 : 1
      const ta = s === 0 ? L.thighL : L.thighR
      const ka = s === 0 ? L.shinL : L.shinR
      const hx = side * hipX
      const kneeY = hipY - thighLen * Math.cos(ta)
      const kneeZ = -thighLen * Math.sin(ta)
      const ankY = kneeY - shinLen * Math.cos(ta + ka)
      const ankZ = kneeZ - shinLen * Math.sin(ta + ka)

      const tz = kneeZ / 2
      dummy.position.set(wx(hx, tz), (hipY + kneeY) / 2, wz(hx, tz))
      dummy.rotation.set(ta, yaw, 0, 'YXZ')
      dummy.scale.set(0.124 * H * w, thighLen, 0.124 * H * w)
      dummy.updateMatrix()
      parts.thigh.setMatrixAt(2 * i + s, dummy.matrix)

      const mz = (kneeZ + ankZ) / 2
      dummy.position.set(wx(hx, mz), (kneeY + ankY) / 2, wz(hx, mz))
      dummy.rotation.set(ta + ka, yaw, 0, 'YXZ')
      dummy.scale.set(0.104 * H * w, shinLen, 0.104 * H * w)
      dummy.updateMatrix()
      parts.shin.setMatrixAt(2 * i + s, dummy.matrix)

      dummy.position.set(wx(hx, ankZ + 0.045), ankY - 0.035, wz(hx, ankZ + 0.045))
      dummy.rotation.set(0, yaw, 0, 'YXZ')
      dummy.scale.set(0.14 * H * w, 0.052 * H, 0.155 * H)
      dummy.updateMatrix()
      parts.shoe.setMatrixAt(2 * i + s, dummy.matrix)
    }

    // hips, torso, coat
    dummy.position.set(x, hipY + 0.012 * H, z)
    dummy.rotation.set(0, yaw, 0, 'YXZ')
    dummy.scale.set(0.196 * H * w, 0.1 * H, 0.15 * H * w)
    dummy.updateMatrix()
    parts.hips.setMatrixAt(i, dummy.matrix)

    const lean = L.spine
    const torsoLen = 0.235 * H
    const chestY = hipY + Math.cos(lean) * torsoLen * 0.55
    const chestZ = -Math.sin(lean) * torsoLen * 0.55
    dummy.position.set(wx(0, chestZ), chestY, wz(0, chestZ))
    dummy.rotation.set(lean, yaw, 0, 'YXZ')
    dummy.scale.set(0.215 * H * w, torsoLen, 0.15 * H * w)
    dummy.updateMatrix()
    parts.torso.setMatrixAt(i, dummy.matrix)

    if (b.coat) {
      dummy.position.set(x, hipY - 0.02 * H, z)
      dummy.rotation.set(0, yaw, 0, 'YXZ')
      dummy.scale.set(0.235 * H * w, 0.3 * H, 0.175 * H * w)
      dummy.updateMatrix()
      parts.coat.setMatrixAt(i, dummy.matrix)
    } else {
      dummy.scale.set(0, 0, 0); dummy.updateMatrix(); parts.coat.setMatrixAt(i, dummy.matrix)
    }

    // head and hair
    const headZ = -Math.sin(lean) * torsoLen * 0.98
    dummy.position.set(wx(0, headZ), headY, wz(0, headZ))
    dummy.rotation.set(L.head, yaw, 0, 'YXZ')
    dummy.scale.set(headR * 2, headR * 2.1, headR * 2)
    dummy.updateMatrix()
    parts.head.setMatrixAt(i, dummy.matrix)

    if (b.hairStyle !== 3) {
      const hs = b.hairStyle === 1 ? 0.92 : 1
      dummy.position.set(wx(0, headZ - headR * 0.16), headY + headR * 0.28, wz(0, headZ - headR * 0.16))
      dummy.rotation.set(L.head, yaw, 0, 'YXZ')
      dummy.scale.set(headR * 2.06 * hs, headR * 1.9 * hs, headR * 2.06 * hs)
      dummy.updateMatrix()
      parts.hair.setMatrixAt(i, dummy.matrix)
    } else {
      dummy.scale.set(0, 0, 0); dummy.updateMatrix(); parts.hair.setMatrixAt(i, dummy.matrix)
    }

    if (b.hairStyle === 1) {
      dummy.position.set(wx(0, headZ - headR * 0.85), headY + headR * 0.55, wz(0, headZ - headR * 0.85))
      dummy.rotation.set(0, yaw, 0, 'YXZ')
      dummy.scale.set(headR * 1.05, headR * 1.05, headR * 1.05)
      dummy.updateMatrix()
      parts.hairExtra.setMatrixAt(i, dummy.matrix)
    } else if (b.hairStyle === 2) {
      dummy.position.set(wx(0, headZ - headR * 0.7), headY - headR * 0.75, wz(0, headZ - headR * 0.7))
      dummy.rotation.set(0, yaw, 0, 'YXZ')
      dummy.scale.set(headR * 1.7, headR * 2.4, headR * 1.5)
      dummy.updateMatrix()
      parts.hairExtra.setMatrixAt(i, dummy.matrix)
    } else {
      dummy.scale.set(0, 0, 0); dummy.updateMatrix(); parts.hairExtra.setMatrixAt(i, dummy.matrix)
    }

    if (b.hat) {
      dummy.position.set(wx(0, headZ - headR * 0.1), headY + headR * 0.92, wz(0, headZ - headR * 0.1))
      dummy.rotation.set(0, yaw, 0, 'YXZ')
      dummy.scale.set(headR * 2.3, headR * 0.55, headR * 2.3)
      dummy.updateMatrix()
      parts.hat.setMatrixAt(i, dummy.matrix)
    } else {
      dummy.scale.set(0, 0, 0); dummy.updateMatrix(); parts.hat.setMatrixAt(i, dummy.matrix)
    }

    // arms
    const upperLen = 0.15 * H
    const foreLen = 0.138 * H
    for (let s = 0; s < 2; s++) {
      const side = s === 0 ? -1 : 1
      const a = s === 0 ? L.armL : L.armR
      const e = s === 0 ? L.elbowL : L.elbowR
      const shx = side * shoulderX
      const elbowY = shoulderY - upperLen * Math.cos(a)
      const elbowZ = -upperLen * Math.sin(a)
      const handY = elbowY - foreLen * Math.cos(a + e)
      const handZ = elbowZ - foreLen * Math.sin(a + e)

      const uz = elbowZ * 0.5
      dummy.position.set(wx(shx, uz), (shoulderY + elbowY) / 2, wz(shx, uz))
      dummy.rotation.set(a, yaw, 0, 'YXZ')
      dummy.scale.set(0.078 * H * w, upperLen, 0.078 * H * w)
      dummy.updateMatrix()
      parts.armU.setMatrixAt(2 * i + s, dummy.matrix)

      const mz = (elbowZ + handZ) / 2
      dummy.position.set(wx(shx, mz), (elbowY + handY) / 2, wz(shx, mz))
      dummy.rotation.set(a + e, yaw, 0, 'YXZ')
      dummy.scale.set(0.066 * H * w, foreLen, 0.066 * H * w)
      dummy.updateMatrix()
      parts.armF.setMatrixAt(2 * i + s, dummy.matrix)
    }

    if (b.bag) {
      dummy.position.set(wx(0.13 * H, -0.02), hipY + 0.06 * H, wz(0.13 * H, -0.02))
      dummy.rotation.set(0, yaw, 0, 'YXZ')
      dummy.scale.set(0.1 * H, 0.16 * H, 0.06 * H)
      dummy.updateMatrix()
      parts.bag.setMatrixAt(i, dummy.matrix)
    } else {
      dummy.scale.set(0, 0, 0); dummy.updateMatrix(); parts.bag.setMatrixAt(i, dummy.matrix)
    }

    dummy.position.set(x, 0.012, z)
    dummy.rotation.set(-Math.PI / 2, 0, 0)
    dummy.scale.set(0.95, 0.95, 1)
    dummy.updateMatrix()
    parts.blob.setMatrixAt(i, dummy.matrix)
  }

  for (const m of parts.all) m.instanceMatrix.needsUpdate = true
}
