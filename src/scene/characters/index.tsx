/**
 * Reference actor - React Three Fiber character module.
 *
 * Built from three.js primitives only. No model files, no textures, no
 * network assets.
 *
 * Coordinate contract (same as the module it replaces)
 * ---------------------------------------------------
 * - Root group sits at y = 0, soles on the floor.
 * - The actor faces +z.
 * - `state.current.turn` is a yaw RATE in rad/s, integrated on the root.
 * - `state.current.speed` is forward speed in m/s (drives cadence and bob).
 * - `state.current.lookYaw` is a head-only yaw offset in radians.
 *
 * Proportions
 * -----------
 * Every number below comes from measuring the reference image in pixels and
 * dividing by the figure's total height (470 px, hair crown to sole). See
 * PROPORTIONS.md for the raw columns. The head is 0.251 of the figure, the
 * eyes sit at 0.883 and each eye is 0.32 of the head width.
 */

import * as React from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'

export type Expression = 'neutral' | 'alarmed' | 'suspicious' | 'pleased' | 'bored'
export type Outfit = 'sweater' | 'tee' | 'shirt' | 'jacket' | 'uniform'

export interface ActorVariant {
  outfit?: Outfit
  expression?: Expression
  /** brimmed uniform hat; only used by the uniform outfit */
  hat?: boolean
  /** explicit colours win over the seed-derived ones */
  shirt?: string
  trousers?: string
  shoes?: string
  belt?: string
}

export interface ActorSpec {
  role: 'thief' | 'security' | 'visitor'
  palette: { primary: string; secondary?: string; accent?: string }
  seed: number
  height?: number
  /** 'reference' pins the measured design; 'auto' varies the face per seed. */
  face?: 'reference' | 'auto'
  variant?: ActorVariant
}

export type ActorMode = 'idle' | 'walk' | 'run' | 'carry' | 'arrest'

export interface ActorState {
  mode: ActorMode
  speed: number
  turn: number
  lookYaw?: number
}

export interface ActorProps {
  spec: ActorSpec
  state: React.MutableRefObject<ActorState>
  onFootstep?: () => void
}

/* ------------------------------------------------------------------ */
/* math                                                                */
/* ------------------------------------------------------------------ */

function mulberry32(seed: number) {
  let a = (seed | 0) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
const damp = THREE.MathUtils.damp
const smooth = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

function shadeHex(hex: string, amount: number) {
  const c = new THREE.Color(hex)
  const hsl = { h: 0, s: 0, l: 0 }
  c.getHSL(hsl)
  c.setHSL(hsl.h, hsl.s, clamp(hsl.l + amount, 0.02, 0.97))
  return `#${c.getHexString()}`
}

/* ------------------------------------------------------------------ */
/* palette                                                             */
/* ------------------------------------------------------------------ */

/** The measured design. */
export const REFERENCE = {
  skin: '#f0c9a2',
  skinShade: '#d9a97e',
  hair: '#5b3823',
  brow: '#3f2411',
  moustache: '#5c2a12',
  sweater: '#a85a2b',
  rib: '#6d3a1c',
  trousers: '#33261a',
  shoes: '#221b16',
  eyeWhite: '#f7f2e9',
  pupil: '#1b120c',
  mouth: '#3a1a10',
  sock: '#cbb79b',
}

const SKIN = ['#f0c9a2', '#e2b58c', '#cf9a6b', '#b57d4f', '#95603a', '#71462a']
const HAIR = ['#6b4229', '#241a12', '#3a2718', '#8b5a33', '#b98a55', '#2f2a28', '#d8c9a8']
const CLOTH = ['#a85a2b', '#3f5a48', '#6b3b3b', '#494a58', '#2d5c66', '#7a4a63', '#8a6a3c', '#b08a5a']
const SHIRTS = ['#b8c4cf', '#d8d2c4', '#7d8b7a', '#a4574f', '#5f6b7a', '#c9a86a', '#8e6d8e', '#4f6f5f', '#e0dcd2', '#6d7f96']
const TROUSERS = ['#3b3f4a', '#2f2a26', '#4a4038', '#2b3a4a', '#55504a', '#3d3228', '#5a5348']
const JACKETS = ['#3b4250', '#5a4a3a', '#4a3f4a', '#2e3b32', '#6b5a44', '#463f38']

/* ------------------------------------------------------------------ */
/* expressions - parameters only, no extra geometry                    */
/* ------------------------------------------------------------------ */

interface Face {
  eyeYL: number
  eyeYR: number
  pupilDX: number
  pupilDY: number
  browDY: number
  browTiltAdd: number
  browScaleY: number
  mouth: 'bar' | 'smile' | 'frown' | 'open'
  mouthDY: number
}

const FACES: Record<Expression, Face> = {
  neutral: { eyeYL: 1, eyeYR: 1, pupilDX: 0, pupilDY: 0, browDY: 0, browTiltAdd: 0, browScaleY: 1, mouth: 'bar', mouthDY: 0 },
  alarmed: { eyeYL: 1.16, eyeYR: 1.16, pupilDX: 0, pupilDY: 0.0015, browDY: 0.0085, browTiltAdd: -0.16, browScaleY: 1.08, mouth: 'open', mouthDY: -0.003 },
  suspicious: { eyeYL: 0.94, eyeYR: 0.62, pupilDX: 0.0045, pupilDY: 0, browDY: -0.0055, browTiltAdd: 0.22, browScaleY: 1.05, mouth: 'frown', mouthDY: 0 },
  pleased: { eyeYL: 0.70, eyeYR: 0.70, pupilDX: 0, pupilDY: 0.001, browDY: 0.002, browTiltAdd: -0.05, browScaleY: 0.95, mouth: 'smile', mouthDY: 0 },
  bored: { eyeYL: 0.58, eyeYR: 0.58, pupilDX: 0, pupilDY: -0.001, browDY: -0.0015, browTiltAdd: 0.02, browScaleY: 0.9, mouth: 'bar', mouthDY: 0 },
}

/* ------------------------------------------------------------------ */
/* proportions - fractions of total height H                           */
/* ------------------------------------------------------------------ */

interface Rig {
  H: number
  // vertical landmarks
  soleY: number
  ankleY: number
  kneeY: number
  crotchY: number
  hemY: number
  chestY: number
  shoulderY: number
  chinY: number
  mouthY: number
  moustY: number
  noseY: number
  eyeY: number
  browY: number
  headCY: number
  headA: number
  headB: number
  headC: number
  headTopY: number
  hairlineY: number
  // widths
  shoulderX: number
  hipX: number
  legR: number
  armR: number
  shoeW: number
  shoeH: number
  shoeL: number
  // face
  eyeX: number
  eyeRX: number
  eyeRY: number
  eyeRZ: number
  pupilR: number
  browW: number
  browH: number
  noseRX: number
  moustW: number
  mouthW: number
  // style
  skin: string
  hair: string
  hairStyle: number
  sweater: string
  rib: string
  trousers: string
  shoes: string
  hasMoustache: boolean
  browTilt: number
  stocky: number
  outfit: Outfit
  face: Face
  shirt: string
  inner: string
  belt: string
  hasBelt: boolean
  hasBadge: boolean
  hasEpaulettes: boolean
  hasHat: boolean
}

const REF_SEED = 7

function buildRig(spec: ActorSpec): Rig {
  const rng = mulberry32((spec.seed || 1) * 2654435761 + 1013904223)
  const H = clamp(spec.height ?? 1.78, 1.3, 2.2)
  const pin = spec.face === 'reference' || (spec.face === undefined && spec.role === 'security')
  const p = spec.palette || { primary: REFERENCE.sweater }
  const role = spec.role

  // stocky build for the reference figure, a little variety for a crowd
  const stocky = pin ? 1 : 0.9 + rng() * 0.2

  const skin = pin ? REFERENCE.skin : rng() < 0.45 ? REFERENCE.skin : SKIN[Math.floor(rng() * SKIN.length)]
  const hair = pin ? REFERENCE.hair : rng() < 0.4 ? REFERENCE.hair : HAIR[Math.floor(rng() * HAIR.length)]

  const v = spec.variant || {}
  const pick1 = <T,>(list: T[]) => list[Math.floor(rng() * list.length) % list.length]

  const outfit: Outfit =
    v.outfit ||
    (role === 'security' ? 'uniform' : role === 'thief' ? 'sweater' : pick1<Outfit>(['sweater', 'tee', 'shirt', 'jacket', 'tee', 'shirt', 'jacket']))
  const expression: Expression =
    v.expression || (pin ? 'neutral' : pick1<Expression>(['neutral', 'neutral', 'alarmed', 'suspicious', 'pleased', 'bored']))
  const face = FACES[expression] || FACES.neutral

  // visitors take normal clothes from the seed; teams keep the palette colour
  const usePalette = role !== 'visitor'
  let shirt = v.shirt || (usePalette && p.primary ? p.primary : pick1(SHIRTS))
  let inner = shirt
  let trousers = v.trousers || p.secondary || (pin ? REFERENCE.trousers : pick1(TROUSERS))
  let shoes = v.shoes || (role === 'thief' ? '#141414' : REFERENCE.shoes)
  let belt = v.belt || '#2a2019'
  let rib = shadeHex(shirt, -0.12)

  if (outfit === 'uniform') {
    shirt = v.shirt || '#3d5482'
    trousers = v.trousers || '#2b3854'
    belt = v.belt || '#23262b'
    shoes = v.shoes || '#1b1b1b'
    rib = shadeHex(shirt, -0.16)
  } else if (outfit === 'jacket') {
    inner = v.shirt || (usePalette && p.primary ? p.primary : pick1(SHIRTS))
    shirt = pick1(JACKETS)
    trousers = v.trousers || p.secondary || pick1(TROUSERS)
    rib = shadeHex(shirt, -0.1)
  } else if (outfit === 'tee' || outfit === 'shirt') {
    rib = shadeHex(shirt, -0.1)
  }

  return {
    H,
    soleY: 0,
    ankleY: 0.117,
    kneeY: 0.266,
    crotchY: 0.389,
    hemY: 0.421,
    chestY: 0.617,
    shoulderY: 0.6965,
    chinY: 0.749,
    mouthY: 0.7995,
    moustY: 0.8235,
    noseY: 0.858,
    eyeY: 0.8735,
    browY: 0.9075,
    headCY: 0.864,
    headA: 0.1045 * (0.98 + 0.02 * stocky),
    headB: 0.115,
    headC: 0.0875,
    headTopY: 1.0,
    hairlineY: 0.9335,
    shoulderX: 0.108 * stocky,
    hipX: 0.052,
    legR: 0.0435 * (0.96 + 0.08 * stocky),
    armR: 0.0388 * stocky,
    shoeW: 0.0475,
    shoeH: 0.062,
    shoeL: 0.098,
    eyeX: 0.0442,
    eyeRX: 0.0335,
    eyeRY: 0.0235,
    eyeRZ: 0.0235,
    pupilR: 0.0132,
    browW: 0.0335,
    browH: 0.0118,
    noseRX: 0.0325,
    moustW: 0.166,
    mouthW: 0.031,
    skin,
    hair,
    hairStyle: pin ? 0 : Math.floor(rng() * 3),
    sweater: shirt,
    rib,
    trousers,
    shoes,
    hasMoustache: pin ? true : rng() < 0.45,
    browTilt: pin ? 0.17 : 0.06 + rng() * 0.14,
    stocky,
    outfit,
    face,
    shirt,
    inner,
    belt,
    hasBelt: outfit === 'uniform' || outfit === 'jacket',
    hasBadge: outfit === 'uniform',
    hasEpaulettes: outfit === 'uniform',
    hasHat: outfit === 'uniform' && (v.hat ?? true),
  }
}

/* ------------------------------------------------------------------ */
/* shared geometry + material caches (the crowd reuses these)           */
/* ------------------------------------------------------------------ */

const geoCache = new Map<string, THREE.BufferGeometry>()
const matCache = new Map<string, THREE.MeshStandardMaterial>()

function geo(key: string, make: () => THREE.BufferGeometry) {
  let g = geoCache.get(key)
  if (!g) {
    g = make()
    geoCache.set(key, g)
  }
  return g
}

function mat(color: string, rough = 0.78, metal = 0.0) {
  const key = `${color}|${rough}|${metal}`
  let m = matCache.get(key)
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: rough, metalness: metal })
    matCache.set(key, m)
  }
  return m
}

/**
 * Head and hair are built from one squircle-deformed sphere: the reference
 * head has near-vertical sides and a softly rounded box silhouette, not an
 * ellipsoid. `p` below 1 squares the section off; the jaw term narrows the
 * lower third.
 */
function headShape(a: number, b: number, c: number, p: number, jaw: number, cutY?: number) {
  const key = `head|${a.toFixed(4)}|${b.toFixed(4)}|${c.toFixed(4)}|${p}|${jaw}|${cutY === undefined ? 'x' : cutY.toFixed(4)}`
  return geo(key, () => {
    const g = new THREE.SphereGeometry(1, 34, 26)
    const pos = g.attributes.position as THREE.BufferAttribute
    const rawY: number[] = []
    for (let i = 0; i < pos.count; i++) {
      const nx = pos.getX(i)
      const ny = pos.getY(i)
      const nz = pos.getZ(i)
      const sx = Math.sign(nx) * Math.pow(Math.abs(nx), p)
      const sy = Math.sign(ny) * Math.pow(Math.abs(ny), p)
      const sz = Math.sign(nz) * Math.pow(Math.abs(nz), p)
      const t = (1 - ny) / 2
      const k = 1 - jaw * smooth(0.45, 1.0, t)
      const y = sy * b
      rawY.push(y)
      // muzzle: lower face pushes forward a touch
      const muzzle = 1 + 0.05 * smooth(0.5, 0.95, t) * smooth(-0.3, 0.9, sz)
      pos.setXYZ(i, sx * a * k, y, sz * c * k * muzzle)
    }
    if (cutY !== undefined) {
      const idx = g.index!
      const keep: number[] = []
      for (let i = 0; i < idx.count; i += 3) {
        const a0 = idx.getX(i)
        const a1 = idx.getX(i + 1)
        const a2 = idx.getX(i + 2)
        if (rawY[a0] >= cutY - 1e-6 && rawY[a1] >= cutY - 1e-6 && rawY[a2] >= cutY - 1e-6) {
          keep.push(a0, a1, a2)
        }
      }
      // clamp the boundary vertices onto the cut plane so the edge is clean
      for (let i = 0; i < pos.count; i++) {
        if (rawY[i] < cutY) pos.setY(i, cutY)
      }
      g.setIndex(keep)
    }
    g.computeVertexNormals()
    return g
  })
}

function starGeo(r: number) {
  return geo(`star|${r.toFixed(3)}`, () => {
    const sh = new THREE.Shape()
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2
      const rr = i % 2 === 0 ? r : r * 0.44
      const x = Math.cos(a) * rr
      const y = Math.sin(a) * rr
      if (i === 0) sh.moveTo(x, y)
      else sh.lineTo(x, y)
    }
    sh.closePath()
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.006, bevelEnabled: false })
    g.center()
    return g
  })
}

/* ------------------------------------------------------------------ */
/* pose channels                                                       */
/* ------------------------------------------------------------------ */

interface Pose {
  hipsX: number
  hipsY: number
  hipsRX: number
  hipsRY: number
  hipsRZ: number
  spineRX: number
  spineRZ: number
  chestRX: number
  chestRZ: number
  breath: number
  headRX: number
  headRY: number
  headRZ: number
  armLX: number
  armLZ: number
  armRX: number
  armRZ: number
  elbowL: number
  elbowR: number
  thighLX: number
  thighRX: number
  kneeL: number
  kneeR: number
  ankleL: number
  ankleR: number
}

const POSE_KEYS: (keyof Pose)[] = [
  'hipsX', 'hipsY', 'hipsRX', 'hipsRY', 'hipsRZ',
  'spineRX', 'spineRZ', 'chestRX', 'chestRZ', 'breath',
  'headRX', 'headRY', 'headRZ',
  'armLX', 'armLZ', 'armRX', 'armRZ', 'elbowL', 'elbowR',
  'thighLX', 'thighRX', 'kneeL', 'kneeR', 'ankleL', 'ankleR',
]

function emptyPose(): Pose {
  const p = {} as Pose
  for (const k of POSE_KEYS) p[k] = 0
  p.breath = 1
  return p
}

function blendInto(out: Pose, src: Pose, w: number) {
  for (const k of POSE_KEYS) out[k] += src[k] * w
}

interface Ctx {
  t: number
  phase: number
  speed: number
  turn: number
  lookYaw: number
}

/* Idle: slow weight shift, breathing, small head drift. Arms hang with the
   slight outward angle the reference shows (hands clear of the hips). */
function idlePose(c: Ctx, o: Pose) {
  const shift = Math.sin(c.t * 0.5)
  const breathe = Math.sin(c.t * 1.6)
  o.hipsX = shift * 0.008
  o.hipsY = breathe * 0.0015
  o.hipsRZ = -shift * 0.02
  o.spineRZ = shift * 0.018
  o.chestRX = breathe * 0.012
  o.breath = 1 + breathe * 0.012
  o.headRZ = -shift * 0.02
  o.headRY = Math.sin(c.t * 0.33) * 0.06
  o.headRX = Math.sin(c.t * 0.41) * 0.02
  o.armLZ = -0.045
  o.armRZ = 0.045
  o.armLX = 0.02
  o.armRX = 0.02
  o.elbowL = -0.12
  o.elbowR = -0.12
  o.kneeL = 0.03
  o.kneeR = 0.03
}

function walkPose(c: Ctx, o: Pose, amp = 1) {
  const s = Math.sin(c.phase)
  const s2 = Math.sin(c.phase * 2)
  o.hipsY = Math.abs(s2) * 0.012 * amp - 0.004
  o.hipsRZ = s * 0.03 * amp
  o.spineRZ = -s * 0.02 * amp
  o.hipsRX = 0.02 * amp
  o.thighLX = -s * 0.55 * amp
  o.thighRX = s * 0.55 * amp
  o.kneeL = Math.max(0, Math.sin(c.phase + 2.2)) * 0.75 * amp
  o.kneeR = Math.max(0, Math.sin(c.phase + 2.2 + Math.PI)) * 0.75 * amp
  o.ankleL = -Math.sin(c.phase + 1.1) * 0.2 * amp
  o.ankleR = -Math.sin(c.phase + 1.1 + Math.PI) * 0.2 * amp
  o.armLX = s * 0.45 * amp + 0.03
  o.armRX = -s * 0.45 * amp + 0.03
  o.armLZ = -0.07
  o.armRZ = 0.07
  o.elbowL = -0.22 - Math.max(0, -s) * 0.2
  o.elbowR = -0.22 - Math.max(0, s) * 0.2
  o.headRY = -s * 0.03
  o.breath = 1
}

function runPose(c: Ctx, o: Pose) {
  walkPose(c, o, 1.55)
  o.spineRX = 0.16
  o.hipsRX = 0.06
  o.armLZ = -0.2
  o.armRZ = 0.2
  o.elbowL = -1.1
  o.elbowR = -1.1
}

function carryArms(o: Pose) {
  o.armLX = -1.15
  o.armRX = -1.15
  o.armLZ = -0.16
  o.armRZ = 0.16
  o.elbowL = -0.55
  o.elbowR = -0.55
}

function arrestArms(o: Pose) {
  o.armLX = -0.55
  o.armRX = -0.55
  o.armLZ = -0.55
  o.armRZ = 0.55
  o.elbowL = -1.35
  o.elbowR = -1.35
  o.spineRX = -0.06
}

/* ------------------------------------------------------------------ */
/* the body                                                            */
/* ------------------------------------------------------------------ */

interface Joints {
  [k: string]: THREE.Group | null
}

function Body({ rig: r, setJoint }: { rig: Rig; setJoint: (k: string) => (o: THREE.Group | null) => void }) {
  const skinMat = mat(r.skin, 0.85)
  const hairMat = mat(r.hair, 0.72)
  const browMat = mat(REFERENCE.brow, 0.7)
  const moustMat = mat(REFERENCE.moustache, 0.7)
  const sweaterMat = mat(r.sweater, 0.88)
  const ribMat = mat(r.rib, 0.9)
  const trouserMat = mat(r.trousers, 0.9)
  const shoeMat = mat(r.shoes, 0.55)
  const whiteMat = mat(REFERENCE.eyeWhite, 0.35)
  const pupilMat = mat(REFERENCE.pupil, 0.3)
  const mouthMat = mat(REFERENCE.mouth, 0.6)

  // ---- torso: lathed sweater, elliptical section --------------------
  const torso = React.useMemo(() => {
    const key = `torso|${r.stocky.toFixed(3)}`
    return geo(key, () => {
      const s = r.stocky
      const pts: THREE.Vector2[] = ([
        [0.001, 0.421], [0.1245, 0.421], [0.1275, 0.427], [0.1285, 0.45],
        [0.1285, 0.50], [0.1305 * s, 0.555], [0.1295 * s, 0.61],
        [0.1245 * s, 0.662], [0.1155 * s, 0.702], [0.099, 0.724],
        [0.070, 0.734], [0.001, 0.736],
      ] as [number, number][]).map(([a, b]) => new THREE.Vector2(a, b - 0.579))
      const g = new THREE.LatheGeometry(pts, 26)
      g.scale(1, 1, 0.80)
      g.computeVertexNormals()
      return g
    })
  }, [r.stocky])

  const hem = React.useMemo(
    () =>
      geo('hem', () => {
        const pts = ([
          [0.001, 0.418], [0.1285, 0.418], [0.1305, 0.423], [0.1305, 0.446], [0.1245, 0.452], [0.001, 0.452],
        ] as [number, number][]).map(([a, b]) => new THREE.Vector2(a, b - 0.435))
        const g = new THREE.LatheGeometry(pts, 26)
        g.scale(1, 1, 0.80)
        g.computeVertexNormals()
        return g
      }),
    [],
  )

  const collar = React.useMemo(() => geo('collar', () => new THREE.TorusGeometry(0.056, 0.0115, 8, 20)), [])
  const beltGeo = React.useMemo(() => geo('belt', () => new THREE.TorusGeometry(0.1285, 0.0135, 8, 26)), [])
  const beltMat = mat(r.belt, 0.7)
  const goldMat = mat('#d8b44a', 0.35, 0.65)
  const hatMat = mat(shadeHex(r.shirt, -0.06), 0.85)
  const hatBandMat = mat(r.belt, 0.7)

  // ---- limbs ---------------------------------------------------------
  const upperArmGeo = React.useMemo(() => geo('uarm', () => new THREE.CylinderGeometry(r.armR * 1.05, r.armR * 0.95, 0.116, 14, 1)), [r.armR])
  const cuffGeo = React.useMemo(() => geo('cuff', () => new THREE.CylinderGeometry(r.armR * 0.99, r.armR * 0.93, 0.03, 12, 1)), [r.armR])
  const foreArmGeo = React.useMemo(() => geo('farm', () => new THREE.CylinderGeometry(r.armR * 0.80, r.armR * 0.70, 0.128, 10, 1)), [r.armR])
  const handGeo = React.useMemo(() => geo('hand', () => new THREE.SphereGeometry(1, 10, 8)), [])
  const thighGeo = React.useMemo(() => geo('thigh', () => new THREE.CylinderGeometry(r.legR, r.legR * 0.90, 0.123, 12, 1)), [r.legR])
  const shinGeo = React.useMemo(() => geo('shin', () => new THREE.CylinderGeometry(r.legR * 0.90, r.legR * 0.72, 0.149, 12, 1)), [r.legR])
  const shoeGeo = React.useMemo(() => headShape(r.shoeW * 0.96, 0.0535, r.shoeL * 0.86, 0.55, 0), [r.shoeW, r.shoeL])
  const toeGeo = React.useMemo(() => geo('toe', () => new THREE.SphereGeometry(1, 12, 8)), [])
  const sockGeo = React.useMemo(() => geo('sock', () => new THREE.CylinderGeometry(r.legR * 0.74, r.legR * 0.74, 0.018, 10, 1)), [r.legR])
  const pelvisGeo = React.useMemo(() => geo('pelvis', () => new THREE.CylinderGeometry(0.112, 0.089, 0.078, 16, 1)), [])

  // ---- head ----------------------------------------------------------
  const headGeo = React.useMemo(() => headShape(r.headA, r.headB, r.headC, 0.60, 0.095), [r.headA, r.headB, r.headC])
  const hairGeo = React.useMemo(
    () => headShape(r.headA * 1.135, r.headB * 1.30, r.headC * 1.135, 0.58, 0.08, r.hairlineY - r.headCY),
    [r.headA, r.headB, r.headC],
  )
  const hairSide = React.useMemo(() => geo('hside', () => new THREE.SphereGeometry(1, 10, 8)), [])
  const hairBack = React.useMemo(() => geo('hback', () => new THREE.SphereGeometry(1, 16, 10)), [])
  const eyeGeo = React.useMemo(() => geo('eye', () => new THREE.SphereGeometry(1, 16, 12)), [])
  const pupilGeo = React.useMemo(() => geo('pupil', () => new THREE.CylinderGeometry(1, 1, 1, 16)), [])
  const lidGeo = React.useMemo(() => geo('lid', () => new THREE.TorusGeometry(1, 0.075, 6, 14, Math.PI * 0.78)), [])
  const browGeo = React.useMemo(() => geo('brow', () => new THREE.BoxGeometry(1, 1, 1)), [])
  const noseGeo = React.useMemo(() => geo('nose', () => new THREE.SphereGeometry(1, 14, 12)), [])
  const lobeGeo = React.useMemo(() => geo('lobe', () => new THREE.SphereGeometry(1, 12, 10)), [])
  const earGeo = React.useMemo(() => geo('ear', () => new THREE.SphereGeometry(1, 10, 8)), [])
  const hatBrim = React.useMemo(() => geo('hatbrim', () => new THREE.CylinderGeometry(0.1165, 0.1195, 0.0105, 22)), [])
  const hatCrown = React.useMemo(() => geo('hatcrown', () => new THREE.CylinderGeometry(0.0715, 0.0855, 0.046, 20)), [])
  const hatBand = React.useMemo(() => geo('hatband', () => new THREE.CylinderGeometry(0.0800, 0.0845, 0.013, 20)), [])

  if (typeof window !== 'undefined') (window as any).__rig = r
  const chin = r.chinY
  const f = r.face
  const eyeZ = 0.0755
  const spineBase = r.hemY + 0.026

  return (
    <>
      {/* ---------------- hips ---------------- */}
      <group ref={setJoint('hips')} position={[0, r.crotchY, 0]}>
        {/* pelvis block: closes the gap between the torso hem and the top of the thighs */}
        <mesh geometry={pelvisGeo} material={mat(r.trousers, 0.85)} position={[0, 0.400 - r.crotchY, 0]} scale={[1, 1, 0.8]} castShadow receiveShadow />
        <group ref={setJoint('spine')} position={[0, spineBase - r.crotchY, 0]}>
          <mesh geometry={torso} material={sweaterMat} position={[0, 0.579 - spineBase, 0]} castShadow receiveShadow />
          {r.outfit !== 'uniform' && <mesh geometry={hem} material={ribMat} position={[0, 0.435 - spineBase, 0]} castShadow />}
          {r.outfit === 'uniform' && <mesh geometry={hem} material={mat(r.trousers, 0.85)} position={[0, 0.435 - spineBase, 0]} castShadow />}
          {r.hasBelt && (
            <mesh geometry={beltGeo} material={beltMat} position={[0, 0.446 - spineBase, 0]} scale={[1, 1, r.outfit === 'uniform' ? 0.98 : 0.82]} castShadow />
          )}
          {r.hasBelt && (
            <mesh geometry={browGeo} material={goldMat} position={[0, 0.446 - spineBase, 0.103]} scale={[0.032, 0.024, 0.009]} />
          )}
          {r.hasBadge && (
            <mesh geometry={starGeo(0.024)} material={goldMat} position={[0.052, 0.652 - spineBase, 0.098]} rotation={[0.12, 0, 0]} />
          )}
          {r.hasBadge &&
            [0, 1, 2].map((i) => (
              <mesh
                key={`btn${i}`}
                geometry={lobeGeo}
                material={goldMat}
                position={[0, 0.700 - i * 0.045 - spineBase, 0.1015]}
                scale={[0.0075, 0.0075, 0.006]}
              />
            ))}
          {r.hasEpaulettes &&
            [-1, 1].map((s) => (
              <mesh
                key={`ep${s}`}
                geometry={browGeo}
                material={mat(shadeHex(r.shirt, 0.07), 0.8)}
                position={[s * 0.094, 0.7135 - spineBase, 0.0]}
                rotation={[0, 0, -s * 0.52]}
                scale={[0.062, 0.011, 0.030]}
                castShadow
              />
            ))}
          {r.outfit === 'jacket' &&
            [-1, 1].map((s) => (
              <mesh
                key={`lap${s}`}
                geometry={browGeo}
                material={mat(r.inner, 0.85)}
                position={[s * 0.045, 0.678 - spineBase, 0.099]}
                rotation={[0, 0, s * 0.34]}
                scale={[0.032, 0.098, 0.007]}
              />
            ))}
          <mesh
            geometry={collar}
            material={mat(shadeHex(r.sweater, r.outfit === 'uniform' ? 0.06 : -0.10), 0.9)}
            position={[0, 0.7395 - spineBase, 0]}
            rotation={[Math.PI / 2, 0, 0]}
            scale={[1, 0.72, 1]}
          />

          <group ref={setJoint('chest')} position={[0, r.chestY - spineBase, 0]}>
            <mesh material={skinMat} position={[0, 0.752 - r.chestY, 0]} castShadow>
              <cylinderGeometry args={[0.049, 0.054, 0.075, 12]} />
            </mesh>

            {/* ---------------- head ---------------- */}
            <group ref={setJoint('head')} position={[0, chin - r.chestY, 0]}>
              <mesh geometry={headGeo} material={skinMat} position={[0, r.headCY - chin, 0]} castShadow receiveShadow />

              <mesh geometry={hairGeo} material={hairMat} position={[0, r.headCY - chin, 0]} castShadow />
              <mesh
                geometry={hairSide}
                material={mat(REFERENCE.hair, 0.6)}
                position={[r.headA * 0.30, r.headTopY - chin - 0.012, -0.004]}
                scale={[0.0065, 0.0125, 0.052]}
                rotation={[0, 0.06, 0]}
              />
              {[-1, 1].map((s) => (
                <mesh
                  key={`sb${s}`}
                  geometry={hairSide}
                  material={hairMat}
                  position={[s * r.headA * 0.90, 0.899 - chin, -0.008]}
                  scale={[0.0125, 0.052, 0.050]}
                  castShadow
                />
              ))}

              {r.hasHat && (
                <group>
                  <mesh geometry={hatBrim} material={hatMat} position={[0, 0.9885 - chin, 0.004]} castShadow />
                  <mesh geometry={hatCrown} material={hatMat} position={[0, 1.0055 - chin, 0.004]} castShadow />
                  <mesh geometry={hatBand} material={hatBandMat} position={[0, 0.9945 - chin, 0.004]} />
                </group>
              )}
              {[-1, 1].map((s) => (
                <mesh
                  key={`ear${s}`}
                  geometry={earGeo}
                  material={skinMat}
                  position={[s * r.headA * 0.99, 0.868 - chin, -0.004]}
                  scale={[0.010, 0.022, 0.016]}
                />
              ))}

              {[-1, 1].map((s) => {
                const ey = s < 0 ? f.eyeYL : f.eyeYR
                return (
                  <group key={`eye${s}`} position={[s * r.eyeX, r.eyeY - chin, eyeZ]}>
                    <mesh geometry={eyeGeo} material={whiteMat} scale={[r.eyeRX, r.eyeRY * ey, r.eyeRZ]} />
                    <mesh
                      geometry={pupilGeo}
                      material={pupilMat}
                      position={[f.pupilDX * s, -0.0015 + f.pupilDY, r.eyeRZ * 1.05]}
                      rotation={[Math.PI / 2, 0, 0]}
                      scale={[r.pupilR, 0.006, r.pupilR]}
                    />
                    <mesh
                      geometry={lidGeo}
                      material={browMat}
                      position={[0, 0, r.eyeRZ * 0.42]}
                      rotation={[0, 0, -0.06]}
                      scale={[r.eyeRX * 0.99, r.eyeRY * ey * 0.99, r.eyeRX * 0.99]}
                    />
                  </group>
                )
              })}

              {[-1, 1].map((s) => (
                <mesh
                  key={`brow${s}`}
                  geometry={lobeGeo}
                  material={browMat}
                  position={[s * r.eyeX, r.browY - chin + f.browDY, 0.0665]}
                  rotation={[0.1, s * 0.12, -s * (r.browTilt + f.browTiltAdd)]}
                  scale={[r.browW, r.browH * f.browScaleY, 0.0135]}
                  castShadow
                />
              ))}

              <mesh
                geometry={noseGeo}
                material={skinMat}
                position={[0, r.noseY - chin, 0.0795]}
                scale={[r.noseRX, r.noseRX * 1.04, r.noseRX * 0.74]}
                castShadow
              />

              {r.hasMoustache && (
                <group position={[0, r.moustY - chin, 0.0745]}>
                  {[-1, 1].map((s) => (
                    <mesh
                      key={`m${s}`}
                      geometry={lobeGeo}
                      material={moustMat}
                      position={[s * 0.0375, -0.0035, 0]}
                      rotation={[0, s * 0.30, -s * 0.38]}
                      scale={[0.0515, 0.0168, 0.0175]}
                      castShadow
                    />
                  ))}
                  <mesh geometry={lobeGeo} material={moustMat} position={[0, 0.006, 0.0045]} scale={[0.031, 0.0152, 0.016]} />
                </group>
              )}

              {f.mouth === 'bar' && (
                <mesh geometry={lobeGeo} material={mouthMat} position={[0, r.mouthY - chin + f.mouthDY, 0.0835]} scale={[r.mouthW, 0.0068, 0.011]} />
              )}
              {f.mouth === 'open' && (
                <mesh geometry={lobeGeo} material={mouthMat} position={[0, r.mouthY - chin + f.mouthDY, 0.0835]} scale={[r.mouthW * 0.88, 0.017, 0.012]} />
              )}
              {(f.mouth === 'smile' || f.mouth === 'frown') &&
                [-1, 1].map((s) => (
                  <mesh
                    key={`mo${s}`}
                    geometry={lobeGeo}
                    material={mouthMat}
                    position={[s * r.mouthW * 0.46, r.mouthY - chin + f.mouthDY + 0.003, 0.0835]}
                    rotation={[0, 0, s * (f.mouth === 'smile' ? 0.28 : -0.28)]}
                    scale={[r.mouthW * 0.62, 0.0062, 0.011]}
                  />
                ))}
            </group>

            {/* ---------------- arms ---------------- */}
            {[-1, 1].map((s) => (
              <group key={`arm${s}`} ref={setJoint(s < 0 ? 'armL' : 'armR')} position={[s * r.shoulderX, r.shoulderY - r.chestY, 0]}>
                <mesh geometry={toeGeo} material={sweaterMat} position={[0, 0.012, 0]} scale={[r.armR * 1.05, r.armR * 1.1, r.armR * 1.05]} castShadow />
                <mesh geometry={upperArmGeo} material={sweaterMat} position={[0, -0.046, 0]} castShadow />
                <mesh geometry={cuffGeo} material={ribMat} position={[0, -0.0995, 0]} castShadow />
                <group ref={setJoint(s < 0 ? 'elbowL' : 'elbowR')} position={[0, -0.102, 0]}>
                  <mesh geometry={foreArmGeo} material={skinMat} position={[0, -0.064, 0]} castShadow />
                  <group ref={setJoint(s < 0 ? 'wristL' : 'wristR')} position={[0, -0.128, 0]}>
                    <mesh geometry={handGeo} material={skinMat} position={[0, -0.021, 0]} scale={[0.030, 0.033, 0.026]} castShadow />
                  </group>
                </group>
              </group>
            ))}
          </group>
        </group>

        {/* ---------------- legs ---------------- */}
        {[-1, 1].map((s) => (
          <group key={`leg${s}`} ref={setJoint(s < 0 ? 'thighL' : 'thighR')} position={[s * r.hipX, 0, 0]}>
            <mesh geometry={thighGeo} material={trouserMat} position={[0, -0.0615, 0]} castShadow />
            <group ref={setJoint(s < 0 ? 'kneeL' : 'kneeR')} position={[0, -0.123, 0]}>
              <mesh geometry={shinGeo} material={trouserMat} position={[0, -0.0745, 0]} castShadow />
              <group ref={setJoint(s < 0 ? 'ankleL' : 'ankleR')} position={[0, -0.149, 0]}>
                <mesh geometry={shoeGeo} material={shoeMat} position={[0, 0.0535 - r.ankleY, 0.024]} castShadow receiveShadow />
              </group>
            </group>
          </group>
        ))}
      </group>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* the actor                                                           */
/* ------------------------------------------------------------------ */

/** The approved character in sheriff uniform. Same face, same proportions. */
export function policeSpec(seed = 3, height = 1.78): ActorSpec {
  return {
    role: 'security',
    palette: { primary: '#3d5482' },
    seed,
    height,
    face: 'reference',
    variant: { outfit: 'uniform', expression: 'neutral', hat: true },
  }
}

/** A consistent, seed-driven NPC: outfit and expression both come from the seed. */
export function npcSpec(seed: number, height?: number): ActorSpec {
  const rng = mulberry32((seed || 1) * 7919 + 13)
  const outfit = (['tee', 'shirt', 'jacket', 'sweater'] as Outfit[])[Math.floor(rng() * 4) % 4]
  const expression = (['neutral', 'alarmed', 'suspicious', 'pleased', 'bored'] as Expression[])[Math.floor(rng() * 5) % 5]
  return {
    role: 'visitor',
    palette: { primary: '' },
    seed,
    height: height ?? 1.60 + rng() * 0.26,
    variant: { outfit, expression },
  }
}

const MODES: ActorMode[] = ['idle', 'walk', 'run', 'carry', 'arrest']

export function Actor(props: ActorProps): JSX.Element {
  const { spec, state, onFootstep } = props
  const rig = React.useMemo(
    () => buildRig(spec),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      spec.seed, spec.role, spec.height, spec.face,
      spec.palette?.primary, spec.palette?.secondary, spec.palette?.accent,
      spec.variant?.outfit, spec.variant?.expression, spec.variant?.hat,
      spec.variant?.shirt, spec.variant?.trousers, spec.variant?.shoes, spec.variant?.belt,
    ],
  )
  const joints = React.useRef<Joints>({})
  const setJoint = React.useCallback((k: string) => (o: THREE.Group | null) => {
    joints.current[k] = o
  }, [])

  const cb = React.useRef(onFootstep)
  cb.current = onFootstep

  const anim = React.useRef({
    time: 0,
    phase: 0,
    yaw: 0,
    speed: 0,
    weights: { idle: 1, walk: 0, run: 0, carry: 0, arrest: 0 } as Record<ActorMode, number>,
    pose: emptyPose(),
    target: emptyPose(),
    tmpA: emptyPose(),
    tmpB: emptyPose(),
    lastStep: -1,
  })

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05)
    if (dt <= 0) return
    const s = state.current
    if (!s) return
    const a = anim.current
    a.time += dt

    let total = 0
    for (const m of MODES) {
      a.weights[m] = damp(a.weights[m], s.mode === m ? 1 : 0, 7.5, dt)
      if (a.weights[m] < 0.0005) a.weights[m] = 0
      total += a.weights[m]
    }
    if (total < 0.0001) {
      a.weights.idle = 1
      total = 1
    }
    const w = a.weights

    const turn = Number.isFinite(s.turn) ? s.turn : 0
    a.yaw += turn * dt
    const root = joints.current.root
    if (root) root.rotation.y = a.yaw

    const speed = Math.max(0, Number.isFinite(s.speed) ? s.speed : 0)
    a.speed = damp(a.speed, speed, 5, dt)
    const cadence = clamp(0.32 + a.speed / 1.55, 0.5, 3.5)
    const prevPhase = a.phase
    a.phase += dt * Math.PI * 2 * cadence

    const prevPlant = Math.floor((prevPhase - Math.PI / 2) / Math.PI)
    const nextPlant = Math.floor((a.phase - Math.PI / 2) / Math.PI)
    if (nextPlant !== prevPlant && a.speed > 0.35 && w.idle < 0.85) {
      if (a.time - a.lastStep > 0.16) {
        a.lastStep = a.time
        cb.current?.()
      }
    }

    const ctx: Ctx = {
      t: a.time,
      phase: a.phase,
      speed: a.speed,
      turn,
      lookYaw: Number.isFinite(s.lookYaw as number) ? (s.lookYaw as number) : 0,
    }
    const target = a.target
    for (const k of POSE_KEYS) target[k] = 0

    if (w.idle > 0.0001) {
      idlePose(ctx, a.tmpA)
      blendInto(target, a.tmpA, w.idle / total)
    }
    if (w.walk > 0.0001) {
      walkPose(ctx, a.tmpA)
      blendInto(target, a.tmpA, w.walk / total)
    }
    if (w.run > 0.0001) {
      runPose(ctx, a.tmpA)
      blendInto(target, a.tmpA, w.run / total)
    }
    if (w.carry > 0.0001) {
      walkPose(ctx, a.tmpB)
      carryArms(a.tmpB)
      blendInto(target, a.tmpB, w.carry / total)
    }
    if (w.arrest > 0.0001) {
      idlePose(ctx, a.tmpB)
      arrestArms(a.tmpB)
      blendInto(target, a.tmpB, w.arrest / total)
    }

    target.headRY += ctx.lookYaw
    target.spineRZ -= clamp(turn * 0.05, -0.16, 0.16) * (1 - w.idle * 0.4)

    const p = a.pose
    for (const k of POSE_KEYS) p[k] = damp(p[k], target[k], 13, dt)

    const J = joints.current
    const set = (name: string, rx: number, ry: number, rz: number) => {
      const g = J[name]
      if (g) g.rotation.set(rx, ry, rz)
    }
    const hips = J.hips
    if (hips) hips.position.set(p.hipsX, rig.crotchY + p.hipsY, 0)
    set('hips', p.hipsRX, p.hipsRY, p.hipsRZ)
    set('spine', p.spineRX, 0, p.spineRZ)
    set('chest', p.chestRX, 0, p.chestRZ)
    set('head', p.headRX, p.headRY, p.headRZ)
    set('armL', p.armLX, 0, p.armLZ)
    set('armR', p.armRX, 0, p.armRZ)
    set('elbowL', p.elbowL, 0, 0)
    set('elbowR', p.elbowR, 0, 0)
    set('thighL', p.thighLX, 0, 0)
    set('thighR', p.thighRX, 0, 0)
    set('kneeL', p.kneeL, 0, 0)
    set('kneeR', p.kneeR, 0, 0)
    set('ankleL', p.ankleL, 0, 0)
    set('ankleR', p.ankleR, 0, 0)
  })

  return (
    <group ref={setJoint('root')} name={`actor-${spec.role}`} scale={[rig.H, rig.H, rig.H]}>
      <Body rig={rig} setJoint={setJoint} />
    </group>
  )
}

export default Actor
