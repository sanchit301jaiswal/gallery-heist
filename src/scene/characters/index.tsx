/**
 * Procedural character module - React Three Fiber.
 *
 * Everything is generated at runtime from primitives (spheres, tapered
 * cylinders, lathed profiles, boxes). No models, no textures, no network
 * assets.
 *
 * Coordinate contract
 * -------------------
 * - Root group sits at y = 0 and the soles rest on the floor.
 * - The actor faces +z (nose, chest and toes all point to +z).
 * - `state.current.turn` is a yaw RATE in radians/second. The component
 *   integrates it on its root group. If your game drives the root rotation
 *   itself, pass turn: 0.
 * - `state.current.speed` is forward speed in m/s: it drives cadence, hip
 *   bob and swing amplitude.
 * - `state.current.lookYaw` is a head-only yaw offset in radians.
 * - The component only reads `state.current`; it never touches a store, a
 *   socket or React state, so a parent can mutate the ref every frame for
 *   free. Position is left to the parent (wrap the Actor in your own group).
 */

import * as React from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'

export interface ActorSpec {
  role: 'thief' | 'security' | 'visitor'
  palette: { primary: string; secondary?: string; accent?: string }
  seed: number
  height?: number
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
/* deterministic randomness                                            */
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

const SKIN = ['#f3d6ba', '#eac0a0', '#dcab84', '#c98f63', '#b07449', '#8f5a36', '#6f4227', '#54301a']
const HAIR = ['#151110', '#241a12', '#3a2718', '#54371f', '#7b5230', '#a87b45', '#cdb083', '#8e8e8e', '#e4ddcd']
const CLOTH = ['#33405a', '#3f5a48', '#6b3b3b', '#8a6a3c', '#494a58', '#2d5c66', '#7a4a63', '#556b2f', '#b08a5a', '#3b3b3b']
const SHOES = ['#131313', '#262626', '#3b2a20', '#584431', '#dcdcdc']

function pick<T>(rng: () => number, list: T[]): T {
  return list[Math.floor(rng() * list.length) % list.length]
}

function shade(hex: string, amount: number): string {
  const c = new THREE.Color(hex)
  const hsl = { h: 0, s: 0, l: 0 }
  c.getHSL(hsl)
  c.setHSL(hsl.h, hsl.s, clamp(hsl.l + amount, 0.03, 0.97))
  return `#${c.getHexString()}`
}

/* ------------------------------------------------------------------ */
/* per-seed rig + wardrobe                                             */
/* ------------------------------------------------------------------ */

type HairStyle = 'buzz' | 'short' | 'bun' | 'ponytail' | 'long' | 'curly' | 'bald'

interface Rig {
  H: number
  hipY: number
  crotchY: number
  waistY: number
  chestY: number
  shoulderY: number
  headY: number
  headR: number
  torsoLen: number
  chestLocalY: number
  hipR: number
  waistR: number
  chestR: number
  shoulderR: number
  shoulderX: number
  hipX: number
  upperArm: number
  foreArm: number
  handLen: number
  armR: number
  thigh: number
  shin: number
  legR: number
  shoeH: number
  shoeW: number
  shoeL: number
  neckLen: number
  belly: number
  skin: string
  hair: string
  hairStyle: HairStyle
  hairSweep: number
  hairVol: number
  shirt: string
  sleeveLong: boolean
  pants: string
  shoes: string
  accent: string
  gloves: string
  hasCap: boolean
  hasHood: boolean
  hasBadge: boolean
  hasBelt: boolean
  hasMask: boolean
  hasCuff: boolean
}

function buildRig(spec: ActorSpec): Rig {
  const rng = mulberry32(spec.seed * 2654435761 + 1013904223)
  const role = spec.role

  // Players sit in 1.75-1.85 unless the caller pins a height.
  const H = clamp(spec.height ?? 1.75 + rng() * 0.1, 1.55, 2.05)

  // Build: width multiplier plus a belly term. Thieves lean, security stocky.
  const buildBase = role === 'thief' ? 0.86 : role === 'security' ? 1.05 : 0.9
  const build = buildBase + rng() * (role === 'visitor' ? 0.28 : 0.16)
  const belly = role === 'visitor' ? rng() * 0.9 : rng() * 0.2
  const b = build

  // Proportions measured off the reference image, as fractions of total height.
  const hipY = 0.405 * H
  const thigh = 0.178 * H
  const shin = 0.162 * H
  const crotchY = 0.388 * H
  const waistY = 0.419 * H
  const headR = (0.1135 + rng() * 0.004) * H
  const headY = 0.886 * H
  const shoulderY = 0.690 * H
  const neckLen = headY - shoulderY - headR * 0.72
  const torsoLen = shoulderY - waistY
  const chestY = waistY + torsoLen * 0.55
  const chestLocalY = chestY - waistY

  const p = spec.palette
  const primary = p.primary || '#3a4457'
  const secondary = p.secondary ?? pick(rng, CLOTH)
  const accent = p.accent ?? shade(primary, 0.22)

  let shirt = primary
  let pants = secondary
  let shoes = pick(rng, SHOES)
  let accentC = accent
  let hairStyle: HairStyle = pick(rng, ['short', 'bun', 'ponytail', 'long', 'curly', 'buzz'] as HairStyle[])
  let hasCap = false
  let hasHood = false
  let hasBadge = false
  let hasBelt = false
  let hasMask = false

  if (role === 'thief') {
    shirt = shade(primary, -0.02)
    pants = shade(secondary, -0.12)
    shoes = '#141414'
    hasHood = rng() > 0.3
    hasMask = rng() > 0.4
    hasBelt = rng() > 0.5
    hairStyle = pick(rng, ['short', 'buzz', 'bald', 'bun'] as HairStyle[])
  } else if (role === 'security') {
    shirt = shade(primary, 0.14)
    pants = secondary
    shoes = '#1b1b1b'
    hasCap = true
    hasBadge = true
    hasBelt = true
    hairStyle = pick(rng, ['short', 'buzz', 'bald', 'bun'] as HairStyle[])
  } else {
    shirt = primary
    pants = secondary
    hairStyle = pick(rng, ['short', 'bun', 'ponytail', 'long', 'curly', 'buzz', 'bald', 'short', 'long'] as HairStyle[])
    if (rng() > 0.55) hasBelt = true
  }

  const skin = pick(rng, SKIN)
  let hair = pick(rng, HAIR)
  // hair must not sit at the same value as the skin under it, or the head reads
  // as a cap at distance no matter what the shape does. Light hair goes cooler
  // and clearly darker than the skin.
  {
    const skinL = new THREE.Color(skin).getHSL({ h: 0, s: 0, l: 0 }).l
    const hc = new THREE.Color(hair)
    const hsl = { h: 0, s: 0, l: 0 }
    hc.getHSL(hsl)
    if (hsl.l > skinL - 0.2) {
      const l = clamp(skinL - 0.34, 0.13, 0.4)
      hc.setHSL(hsl.s < 0.14 ? 0.58 : hsl.h, clamp(hsl.s, 0.08, 0.2), l)
      hair = `#${hc.getHexString()}`
    }
  }

  return {
    H,
    hipY,
    shoulderY,
    headY,
    headR,
    torsoLen,
    crotchY,
    waistY,
    chestY,
    chestLocalY,
    hipR: 0.090 * H * b + belly * 0.008 * H,
    waistR: 0.088 * H * b + belly * 0.010 * H,
    chestR: 0.108 * H * b,
    shoulderR: 0.105 * H * b,
    shoulderX: 0.100 * H * b,
    hipX: 0.062 * H * b,
    upperArm: 0.145 * H,
    foreArm: 0.125 * H,
    handLen: 0.060 * H,
    armR: 0.032 * H * b,
    thigh,
    shin,
    legR: 0.054 * H * b,
    shoeH: 0.080 * H,
    shoeW: 0.062 * H * b,
    shoeL: 0.130 * H,
    neckLen,
    belly,
    skin,
    hair,
    hairStyle,
    hairSweep: rng() < 0.5 ? -1 : 1,
    hairVol: 0.94 + rng() * 0.26,
    shirt,
    sleeveLong: role === 'security' ? true : rng() > 0.45,
    pants,
    shoes,
    accent: accentC,
    gloves: role === 'thief' ? '#17171a' : shade(skin, -0.3),
    hasCap,
    hasHood,
    hasBadge,
    hasBelt,
    hasMask,
    hasCuff: true,
  }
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
  spineRY: number
  spineRZ: number
  chestRX: number
  chestRY: number
  chestRZ: number
  breath: number
  neckRX: number
  neckRY: number
  headRX: number
  headRY: number
  headRZ: number
  armLX: number
  armLY: number
  armLZ: number
  armRX: number
  armRY: number
  armRZ: number
  elbowL: number
  elbowR: number
  wristL: number
  wristR: number
  thighLX: number
  thighLY: number
  thighLZ: number
  thighRX: number
  thighRY: number
  thighRZ: number
  kneeL: number
  kneeR: number
  ankleL: number
  ankleR: number
}

const POSE_KEYS = Object.keys({
  hipsX: 0, hipsY: 0, hipsRX: 0, hipsRY: 0, hipsRZ: 0,
  spineRX: 0, spineRY: 0, spineRZ: 0,
  chestRX: 0, chestRY: 0, chestRZ: 0, breath: 0,
  neckRX: 0, neckRY: 0, headRX: 0, headRY: 0, headRZ: 0,
  armLX: 0, armLY: 0, armLZ: 0, armRX: 0, armRY: 0, armRZ: 0,
  elbowL: 0, elbowR: 0, wristL: 0, wristR: 0,
  thighLX: 0, thighLY: 0, thighLZ: 0, thighRX: 0, thighRY: 0, thighRZ: 0,
  kneeL: 0, kneeR: 0, ankleL: 0, ankleR: 0,
}) as (keyof Pose)[]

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
  accel: number
  lookYaw: number
  H: number
}

const PI = Math.PI

/* Idle: weight shift on a slow cycle, breathing on a faster one, small head
   drift, knees soft, arms hanging with a little life. */
function idlePose(c: Ctx, out: Pose) {
  const shift = Math.sin(c.t * 0.52)
  const breathe = Math.sin(c.t * 1.5)
  out.hipsX = 0.016 * shift
  out.hipsY = -0.004 + 0.004 * breathe
  out.hipsRZ = 0.035 * shift
  out.hipsRY = 0.03 * Math.sin(c.t * 0.33)
  out.spineRZ = -0.022 * shift
  out.spineRX = -0.012 + 0.012 * breathe
  out.chestRX = 0.012 * breathe
  out.chestRY = -0.02 * Math.sin(c.t * 0.33)
  out.breath = 1 + 0.015 * breathe
  out.neckRX = 0.015
  out.headRX = -0.03 + 0.025 * Math.sin(c.t * 0.37)
  out.headRY = c.lookYaw + 0.06 * Math.sin(c.t * 0.24)
  out.headRZ = 0.02 * Math.sin(c.t * 0.29) - 0.02 * shift
  out.armLZ = 0.08 + 0.015 * Math.sin(c.t * 0.9)
  out.armRZ = -0.08 - 0.015 * Math.sin(c.t * 0.9 + 1.1)
  out.armLX = 0.02 * Math.sin(c.t * 0.7)
  out.armRX = -0.02 * Math.sin(c.t * 0.7 + 0.7)
  out.elbowL = -0.3 - 0.04 * Math.sin(c.t * 0.6)
  out.elbowR = -0.3 - 0.04 * Math.sin(c.t * 0.6 + 1.4)
  out.thighLZ = 0.02
  out.thighRZ = -0.02
  out.kneeL = 0.07 - 0.03 * shift
  out.kneeR = 0.07 + 0.03 * shift
  out.ankleL = -0.02
  out.ankleR = -0.02
}

/* Walk: contra-lateral swing, knee bend through the swing phase, hip bob,
   torso counter-rotation. Amplitudes follow actual speed. */
function walkPose(c: Ctx, out: Pose) {
  const sf = clamp(c.speed / 1.45, 0, 1.25)
  const p = c.phase
  const A = 0.52 * sf
  const armA = 0.42 * sf
  out.hipsY = -0.024 * sf * (0.5 - 0.5 * Math.cos(2 * p))
  out.hipsX = 0.016 * sf * Math.sin(p)
  out.hipsRY = -0.07 * sf * Math.sin(p)
  out.hipsRZ = 0.02 * sf * Math.sin(p)
  out.spineRX = 0.045 * sf + 0.01
  out.spineRY = 0.09 * sf * Math.sin(p)
  out.chestRY = 0.05 * sf * Math.sin(p)
  out.chestRX = 0.02 * sf
  out.breath = 1 + 0.01 * Math.sin(c.t * 2.2)
  out.headRY = c.lookYaw - 0.03 * sf * Math.sin(p)
  out.headRX = -0.04 * sf

  out.thighLX = -A * Math.sin(p)
  out.thighRX = -A * Math.sin(p + PI)
  out.thighLZ = 0.025
  out.thighRZ = -0.025
  out.kneeL = 0.1 + 0.95 * Math.pow(Math.max(0, Math.cos(p)), 1.7) * (0.35 + 0.65 * sf)
  out.kneeR = 0.1 + 0.95 * Math.pow(Math.max(0, Math.cos(p + PI)), 1.7) * (0.35 + 0.65 * sf)
  out.ankleL = -0.16 * sf * Math.sin(p + 0.9)
  out.ankleR = -0.16 * sf * Math.sin(p + PI + 0.9)

  out.armLX = armA * Math.sin(p)
  out.armRX = armA * Math.sin(p + PI)
  out.armLZ = 0.085
  out.armRZ = -0.085
  out.elbowL = -0.22 - 0.3 * Math.max(0, Math.sin(p)) * sf
  out.elbowR = -0.22 - 0.3 * Math.max(0, Math.sin(p + PI)) * sf
  out.wristL = -0.05
  out.wristR = -0.05
}

/* Run: longer stride, deep knee flex, forward lean, arms pumped up at ~90deg. */
function runPose(c: Ctx, out: Pose) {
  const sf = clamp(c.speed / 4.2, 0.35, 1.25)
  const p = c.phase
  const A = 0.78 * sf
  const armA = 0.85 * sf
  out.hipsY = -0.05 * sf * (0.5 - 0.5 * Math.cos(2 * p)) + 0.02 * sf
  out.hipsX = 0.02 * sf * Math.sin(p)
  out.hipsRY = -0.11 * sf * Math.sin(p)
  out.hipsRZ = 0.03 * sf * Math.sin(p)
  out.spineRX = 0.2 * sf + 0.02
  out.spineRY = 0.14 * sf * Math.sin(p)
  out.chestRX = 0.06 * sf
  out.chestRY = 0.08 * sf * Math.sin(p)
  out.breath = 1 + 0.02 * Math.sin(c.t * 4)
  out.headRX = -0.16 * sf
  out.headRY = c.lookYaw - 0.05 * sf * Math.sin(p)
  out.neckRX = -0.06 * sf

  out.thighLX = -A * Math.sin(p)
  out.thighRX = -A * Math.sin(p + PI)
  out.thighLZ = 0.02
  out.thighRZ = -0.02
  out.kneeL = 0.25 + 1.35 * Math.pow(Math.max(0, Math.cos(p)), 1.3)
  out.kneeR = 0.25 + 1.35 * Math.pow(Math.max(0, Math.cos(p + PI)), 1.3)
  out.ankleL = -0.28 * Math.sin(p + 0.8)
  out.ankleR = -0.28 * Math.sin(p + PI + 0.8)

  out.armLX = armA * Math.sin(p) - 0.15
  out.armRX = armA * Math.sin(p + PI) - 0.15
  out.armLZ = 0.24
  out.armRZ = -0.24
  out.elbowL = -1.25 - 0.35 * Math.max(0, Math.sin(p))
  out.elbowR = -1.25 - 0.35 * Math.max(0, Math.sin(p + PI))
  out.wristL = -0.1
  out.wristR = -0.1
}

/* Carry: forearms out front and low, as if holding a crate against the belly.
   Legs keep whatever gait the speed calls for. */
function carryArms(out: Pose) {
  out.armLX = -0.95
  out.armRX = -0.95
  out.armLZ = 0.22
  out.armRZ = -0.22
  out.elbowL = -0.95
  out.elbowR = -0.95
  out.wristL = -0.25
  out.wristR = -0.25
  out.spineRX -= 0.05
  out.chestRX -= 0.03
  out.headRX -= 0.06
}

/* Arrest: hands clasped behind the head, elbows out and high. */
function arrestArms(out: Pose) {
  out.armLX = 0.62
  out.armRX = 0.62
  out.armLZ = 0.2
  out.armRZ = -0.2
  out.armLY = -0.22
  out.armRY = 0.22
  out.elbowL = 1.18
  out.elbowR = 1.18
  out.wristL = 0.18
  out.wristR = 0.18
  out.spineRX += 0.08
  out.chestRX += 0.05
  out.headRX += 0.13
}

/* ------------------------------------------------------------------ */
/* small geometry helpers                                              */
/* ------------------------------------------------------------------ */

function Limb({ len, rTop, rBottom, mat, seg = 14 }: { len: number; rTop: number; rBottom: number; mat: THREE.Material; seg?: number }) {
  const pts = React.useMemo(() => {
    const p: THREE.Vector2[] = []
    const steps = 4
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * (Math.PI / 2)
      p.push(new THREE.Vector2(Math.sin(a) * rTop, Math.cos(a) * rTop))
    }
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * (Math.PI / 2)
      p.push(new THREE.Vector2(Math.cos(a) * rBottom, -len - Math.sin(a) * rBottom))
    }
    return p
  }, [len, rTop, rBottom])
  return (
    <mesh material={mat} castShadow receiveShadow>
      <latheGeometry args={[pts, seg]} />
    </mesh>
  )
}

function Joint({ r, mat, scale }: { r: number; mat: THREE.Material; scale?: [number, number, number] }) {
  return (
    <mesh material={mat} castShadow scale={scale ?? [1, 1, 1]}>
      <sphereGeometry args={[r, 14, 12]} />
    </mesh>
  )
}

function useMaterials(rig: Rig) {
  const mats = React.useMemo(() => {
    const mk = (color: string, roughness = 0.85, metalness = 0) =>
      new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness, metalness })
    return {
      skin: mk(rig.skin, 0.68),
      hair: mk(rig.hair, 0.92),
      hairDark: mk(shade(rig.hair, -0.14), 0.95),
      shirt: mk(rig.shirt, 0.9),
      sleeve: mk(rig.sleeveLong ? rig.shirt : rig.skin, 0.88),
      sleeveTop: mk(shade(rig.shirt, -0.1), 0.9),
      pants: mk(rig.pants, 0.93),
      shoes: mk(rig.shoes, 0.55),
      accent: mk(rig.accent, 0.5),
      gloves: mk(rig.gloves, 0.95),
      dark: mk(shade(rig.shirt, -0.32), 0.85),
      belt: mk(shade(rig.pants, -0.25), 0.5),
      eye: mk('#17120f', 0.3),
      white: mk('#efece4', 0.8),
      brow: mk(shade(rig.hair, -0.22), 0.95),
      metal: mk('#cdb86e', 0.3, 0.9),
      hood: mk(shade(rig.shirt, -0.1), 0.95),
      mask: mk(shade(rig.pants, -0.2), 0.9),
    }
  }, [rig])

  React.useEffect(() => {
    return () => {
      for (const m of Object.values(mats)) m.dispose()
    }
  }, [mats])

  return mats
}

/* ------------------------------------------------------------------ */
/* head, hair, headgear                                                */
/* ------------------------------------------------------------------ */

function Hair({ rig, mats, hairPts, hairDarkPts }: { rig: Rig; mats: ReturnType<typeof useMaterials>; hairPts: THREE.Vector2[]; hairDarkPts: THREE.Vector2[] }) {
  const r = rig.headR
  const style = rig.hairStyle
  const sweep = rig.hairSweep
  if (style === 'bald') return null
  const vol = rig.hairVol * (style === 'buzz' ? 0.35 : style === 'curly' ? 0.85 : 0.6)
  const tilt = -0.26 - 0.04 * sweep
  return (
    <group>
      {/* shell: a cap that COVERS the skull and follows it, a few percent of
          volume, tilted so the front edge is the hairline and the back edge
          reaches the nape. Not a separate mass sitting on top. */}
      <group rotation={[tilt, 0, 0]} position={[0, r * 0.05, r * 0.06]}>
        {/* darker underside: a rim under the shell so the hairline separates
            from the scalp instead of blending into it */}
        <mesh material={mats.hairDark} castShadow scale={[1.02, 1.03, 0.98]}>
          <latheGeometry args={[hairDarkPts, 26]} />
        </mesh>
        <mesh material={mats.hair} castShadow scale={[1.02, 1.03, 0.98]}>
          <latheGeometry args={[hairPts, 28]} />
        </mesh>
      </group>
      {/* crown filler: the shell is tilted, so this guarantees the top of the
          skull is covered by hair rather than poking through the shell */}
      <mesh material={mats.hair} castShadow position={[0, r * 0.46, -r * 0.02]} scale={[1.0, 1.0, 1.0]}>
        <sphereGeometry args={[r * 0.73, 20, 14]} />
      </mesh>
      {/* forelock: a soft swept mass over the hairline, uneven per seed */}
      <mesh
        material={mats.hair}
        castShadow
        position={[sweep * r * 0.05, r * 0.6, r * 0.4]}
        rotation={[0.42, sweep * 0.25, -sweep * 0.22]}
        scale={[1.06, 0.38 + 0.08 * vol, 0.5]}
      >
        <sphereGeometry args={[r * 0.44, 16, 12]} />
      </mesh>
      {/* sideburns, in front of the ears */}
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          material={mats.hair}
          castShadow
          position={[side * r * 0.70, -r * 0.2, r * 0.3]}
          rotation={[0, 0, side * 0.12]}
          scale={[0.16, 0.46, 0.24]}
        >
          <sphereGeometry args={[r * 0.36, 10, 8]} />
        </mesh>
      ))}
      {style === 'bun' && (
        <mesh material={mats.hair} castShadow position={[sweep * r * 0.1, r * 0.82, -r * 0.62]}>
          <sphereGeometry args={[r * 0.34, 12, 10]} />
        </mesh>
      )}
      {style === 'ponytail' && (
        <mesh material={mats.hair} castShadow position={[0, -r * 0.2, -r * 0.94]} scale={[0.46, 1.2, 0.46]}>
          <sphereGeometry args={[r * 0.4, 12, 10]} />
        </mesh>
      )}
      {style === 'long' && (
        <mesh material={mats.hair} castShadow position={[0, -r * 0.3, -r * 0.5]} scale={[0.92, 1.1, 0.6]}>
          <sphereGeometry args={[r * 0.9, 16, 12]} />
        </mesh>
      )}
      {style === 'curly' && (
        <>
          {[
            [0, 0.96, -0.1], [0.5, 0.8, 0.12], [-0.5, 0.8, 0.12],
            [0.62, 0.44, -0.4], [-0.62, 0.44, -0.4], [0, 0.62, 0.5],
          ].map((pt, i) => (
            <mesh key={i} material={mats.hair} castShadow position={[pt[0] * r, pt[1] * r, pt[2] * r]}>
              <sphereGeometry args={[r * 0.3, 10, 8]} />
            </mesh>
          ))}
        </>
      )}
    </group>
  )
}

function Headgear({ rig, mats }: { rig: Rig; mats: ReturnType<typeof useMaterials> }) {
  const r = rig.headR
  const gap = 1.15
  return (
    <>
      {rig.hasHood && (
        <group>
          <mesh material={mats.hood} castShadow position={[0, r * 0.02, -r * 0.1]} scale={[1.12, 1.2, 1.18]}>
            <sphereGeometry args={[r, 20, 14, PI / 2 + gap / 2, PI * 2 - gap, 0, PI * 0.74]} />
          </mesh>
          <mesh material={mats.hood} castShadow position={[0, -r * 0.5, -r * 0.75]} scale={[1.4, 1.05, 0.8]}>
            <sphereGeometry args={[r * 0.95, 14, 10]} />
          </mesh>
        </group>
      )}
      {rig.hasMask && (
        <mesh material={mats.mask} castShadow position={[0, -r * 0.44, r * 0.3]} scale={[0.95, 0.6, 0.8]}>
          <sphereGeometry args={[r * 0.82, 12, 10]} />
        </mesh>
      )}
      {rig.hasCap && (
        <group position={[0, r * 0.34, 0]}>
          <mesh material={mats.dark} castShadow position={[0, r * 0.2, 0]}>
            <cylinderGeometry args={[r * 0.98, r * 1.02, r * 0.42, 18, 1]} />
          </mesh>
          <mesh material={mats.dark} castShadow position={[0, r * 0.0, r * 0.66]}>
            <boxGeometry args={[r * 1.5, r * 0.11, r * 0.95]} />
          </mesh>
          <mesh material={mats.accent} position={[0, r * 0.24, r * 0.94]}>
            <boxGeometry args={[r * 0.62, r * 0.26, r * 0.08]} />
          </mesh>
        </group>
      )}
    </>
  )
}

/* ------------------------------------------------------------------ */
/* body                                                                */
/* ------------------------------------------------------------------ */

function Body({ rig, mats, setJoint }: { rig: Rig; mats: ReturnType<typeof useMaterials>; setJoint: (k: string) => (o: THREE.Group | null) => void }) {
  const H = rig.H
  const hipY = rig.hipY
  const waistLocal = rig.waistY - hipY
  const crotchLocal = rig.crotchY - hipY
  const torsoLen = rig.torsoLen
  const chestLocalY = rig.chestLocalY
  const shoulderLocalY = rig.shoulderY - rig.waistY - chestLocalY
  const neckBaseLocalY = shoulderLocalY - 0.006 * H

  const pelvisPts = React.useMemo(() => {
    const r = rig.hipR
    const w = rig.waistR
    const span = rig.waistY - rig.crotchY
    const p: [number, number][] = [
      [0.0, r * 0.58],
      [0.22, r * 0.88],
      [0.44, r * 0.94],
      [0.7, r * 0.92],
      [0.88, w * 1.06],
      [1.0, w],
    ]
    return p.map(([t, rad]) => new THREE.Vector2(rad, rig.crotchY - hipY + span * t))
  }, [rig])

  const torsoPts = React.useMemo(() => {
    const c = rig.chestR
    const w = rig.waistR
    const s = rig.shoulderR
    const p: [number, number][] = [
      // hem: the sweater flares out at the bottom instead of running straight
      [0.0, w * 1.13],
      [0.022, w * 1.16],
      [0.075, w * 1.145],
      [0.17, w * 1.03],
      [0.38, c * 0.94],
      [0.62, c],
      [0.86, c * 0.96],
      [1.0, s * 0.97],
    ]
    return p.map(([t, rad]) => new THREE.Vector2(rad, torsoLen * t))
  }, [rig])

  /* Head as one lofted form: squared cranium with a flat top, narrower jaw
     underneath. Lathe profile runs chin (y -0.98R) to crown (+1.0R). */
  const headPts = React.useMemo(() => {
    const R = rig.headR
    const p: [number, number][] = [
      [0.0, -1.04], [0.22, -1.005], [0.42, -0.93], [0.58, -0.80],
      [0.71, -0.60], [0.80, -0.36], [0.855, -0.10], [0.875, 0.16],
      [0.87, 0.42], [0.85, 0.64], [0.79, 0.82], [0.67, 0.95],
      [0.44, 1.03], [0.0, 1.06],
    ]
    return p.map(([r, y]) => new THREE.Vector2(r * R, y * R))
  }, [rig])

  /* Hair follows the same lofted cranium, grown out a little, so it takes the
     head's shape instead of capping it. */
  const hairDarkPts = React.useMemo(() => {
    const R = rig.headR
    const grow = (rig.hairStyle === 'buzz' ? 1.045 : rig.hairStyle === 'curly' ? 1.11 : 1.077) * (0.99 + 0.03 * rig.hairVol)
    const p: [number, number][] = [
      [0.845, -0.04], [0.858, 0.0], [0.86, 0.16], [0.855, 0.42], [0.835, 0.64],
      [0.775, 0.82], [0.655, 0.95], [0.43, 1.03], [0.0, 1.06],
    ]
    return p.map(([r, y]) => new THREE.Vector2(r * R * grow, y * R * (1 + (grow - 1) * 1.7)))
  }, [rig])

  const hairPts = React.useMemo(() => {
    const R = rig.headR
    const grow = (rig.hairStyle === 'buzz' ? 1.11 : rig.hairStyle === 'curly' ? 1.18 : 1.15) * (0.99 + 0.03 * rig.hairVol)
    // follows the skull profile, so the shell cannot be pierced by the head
    const p: [number, number][] = [
      [0.862, 0.02], [0.875, 0.16], [0.87, 0.42], [0.85, 0.64],
      [0.79, 0.82], [0.67, 0.95], [0.44, 1.03], [0.0, 1.06],
    ]
    return p.map(([r, y]) => new THREE.Vector2(r * R * grow, y * R * (1 + (grow - 1) * 1.7)))
  }, [rig])

  return (
    <group ref={setJoint('hips')} position={[0, hipY, 0]}>
      {/* trousers: pelvis and seat */}
      <mesh material={mats.pants} castShadow receiveShadow scale={[1, 1, 0.8]}>
        <latheGeometry args={[pelvisPts, 20]} />
      </mesh>

      <group ref={setJoint('spine')} position={[0, waistLocal, 0]}>
        {/* shirt: waist to shoulder */}
        <mesh material={mats.shirt} castShadow receiveShadow scale={[1, 1, 0.72]}>
          <latheGeometry args={[torsoPts, 22]} />
        </mesh>
        {/* shirt hem */}
        <mesh material={mats.shirt} castShadow position={[0, 0.004 * H, 0]} scale={[1, 1, 0.76]}>
          <cylinderGeometry args={[rig.waistR * 1.14, rig.waistR * 1.16, 0.02 * H, 22]} />
        </mesh>
        {rig.hasBelt && (
          <mesh material={mats.belt} castShadow position={[0, -0.008 * H, 0]} scale={[1, 1, 0.86]}>
            <cylinderGeometry args={[rig.waistR * 1.06, rig.waistR * 1.06, 0.024 * H, 22]} />
          </mesh>
        )}
        {rig.belly > 0.4 && (
          <mesh material={mats.shirt} castShadow position={[0, torsoLen * 0.24, 0.02 * H]} scale={[1.02, 0.92, 0.8]}>
            <sphereGeometry args={[rig.waistR * 0.98, 18, 14]} />
          </mesh>
        )}

        <group ref={setJoint('chest')} position={[0, chestLocalY, 0]}>
          {/* shoulder slope: domed so the chest rolls down into the arm */}
          <mesh material={mats.shirt} castShadow receiveShadow position={[0, shoulderLocalY - 0.062 * H, 0]} scale={[1.0, 0.44, 0.62]}>
            <sphereGeometry args={[rig.chestR * 1.02, 20, 16]} />
          </mesh>
          {/* deltoid: lives on the torso, covers the arm root in every pose */}
          {([-1, 1] as const).map((side) => (
            <mesh
              key={side}
              material={mats.shirt}
              castShadow
              position={[side * (rig.shoulderX - rig.armR * 0.16), shoulderLocalY - 0.014 * H - rig.armR * 0.58, 0]}
              scale={[1.0, 0.96, 0.98]}
            >
              <sphereGeometry args={[rig.armR * 0.99, 16, 12]} />
            </mesh>
          ))}
          {/* collar band */}
          <mesh material={mats.dark} castShadow position={[0, shoulderLocalY - 0.016 * H, 0]} scale={[1, 1, 0.86]}>
            <cylinderGeometry args={[0.034 * H, 0.044 * H, 0.028 * H, 18, 1]} />
          </mesh>

          {rig.hasBadge && (
            <>
              <mesh material={mats.metal} position={[0.046 * H, shoulderLocalY * 0.42, rig.chestR * 0.66]}>
                <boxGeometry args={[0.024 * H, 0.03 * H, 0.006 * H]} />
              </mesh>
              <mesh material={mats.accent} position={[-0.046 * H, shoulderLocalY * 0.5, rig.chestR * 0.66]}>
                <boxGeometry args={[0.02 * H, 0.009 * H, 0.005 * H]} />
              </mesh>
              <mesh material={mats.accent} position={[0, shoulderLocalY * 0.88, rig.chestR * 0.58]}>
                <boxGeometry args={[0.07 * H, 0.007 * H, 0.004 * H]} />
              </mesh>
            </>
          )}

          {/* neck + head */}
          <group ref={setJoint('neck')} position={[0, neckBaseLocalY, 0]}>
            <Limb len={rig.neckLen + 0.03 * H} rTop={0.019 * H} rBottom={0.024 * H} mat={mats.skin} />
            <group ref={setJoint('head')} position={[0, rig.neckLen, 0]} scale={[0.94, 1.0, 0.9]}>
              <mesh material={mats.skin} castShadow receiveShadow scale={[1.02, 1.03, 0.98]}>
                <latheGeometry args={[headPts, 26]} />
              </mesh>
              {/* chin */}
              <mesh material={mats.skin} castShadow position={[0, -rig.headR * 0.6, rig.headR * 0.3]} scale={[0.52, 0.42, 0.52]}>
                <sphereGeometry args={[rig.headR * 0.42, 14, 12]} />
              </mesh>
              {/* nose with a real side silhouette */}
              <mesh material={mats.skin} castShadow position={[0, -rig.headR * 0.12, rig.headR * 0.86]} scale={[0.44, 0.54, 0.86]}>
                <sphereGeometry args={[rig.headR * 0.24, 14, 12]} />
              </mesh>
              {/* eyes: dark rim, white, iris, highlight */}
              {[-1, 1].map((side) => (
                <group key={side} position={[side * rig.headR * 0.4, rig.headR * 0.13, rig.headR * 0.72]}>
                  <mesh material={mats.eye} scale={[1, 1.12, 0.3]}>
                    <sphereGeometry args={[rig.headR * 0.225, 16, 12]} />
                  </mesh>
                  <mesh material={mats.white} scale={[1, 1.06, 0.64]}>
                    <sphereGeometry args={[rig.headR * 0.2, 16, 12]} />
                  </mesh>
                  <mesh material={mats.eye} position={[side * rig.headR * 0.015, 0, rig.headR * 0.095]} scale={[1, 1, 0.45]}>
                    <sphereGeometry args={[rig.headR * 0.1, 14, 12]} />
                  </mesh>
                  <mesh material={mats.white} position={[side * rig.headR * 0.05, rig.headR * 0.05, rig.headR * 0.185]}>
                    <sphereGeometry args={[rig.headR * 0.035, 8, 8]} />
                  </mesh>
                </group>
              ))}
              {/* thick angled brows */}
              {[-1, 1].map((side) => (
                <mesh key={side} material={mats.brow} castShadow position={[side * rig.headR * 0.4, rig.headR * 0.37, rig.headR * 0.79]} rotation={[0, 0, side * 0.2]}>
                  <boxGeometry args={[rig.headR * 0.36, rig.headR * 0.105, rig.headR * 0.1]} />
                </mesh>
              ))}
              {/* mouth: slight downturn */}
              <mesh material={mats.brow} position={[0, -rig.headR * 0.38, rig.headR * 0.86]}>
                <boxGeometry args={[rig.headR * 0.32, rig.headR * 0.05, rig.headR * 0.08]} />
              </mesh>
              {/* ears */}
              {[-1, 1].map((side) => (
                <mesh key={side} material={mats.skin} castShadow position={[side * rig.headR * 0.8, -rig.headR * 0.08, -rig.headR * 0.06]} scale={[0.32, 1.0, 0.72]}>
                  <sphereGeometry args={[rig.headR * 0.17, 12, 10]} />
                </mesh>
              ))}
              <Hair rig={rig} mats={mats} hairPts={hairPts} hairDarkPts={hairDarkPts} />
              <Headgear rig={rig} mats={mats} />
            </group>
          </group>

          {/* arms */}
          {([-1, 1] as const).map((side) => {
            const L = side < 0
            return (
              <group key={side} ref={setJoint(L ? 'armL' : 'armR')} position={[side * rig.shoulderX, shoulderLocalY - 0.012 * H - rig.armR * 0.62, 0]}>
                <Limb len={rig.upperArm} rTop={rig.armR * 0.88} rBottom={rig.armR * 0.76} mat={mats.skin} />
                <Limb
                  len={rig.sleeveLong ? rig.upperArm : rig.upperArm * 0.7}
                  rTop={rig.armR * 1.0}
                  rBottom={rig.armR * 1.06}
                  mat={mats.shirt}
                  seg={16}
                />
                <group ref={setJoint(L ? 'elbowL' : 'elbowR')} position={[0, -rig.upperArm, 0]}>
                  <Limb len={rig.foreArm} rTop={rig.armR * 0.86} rBottom={rig.armR * 0.66} mat={mats.skin} />
                  <group ref={setJoint(L ? 'handL' : 'handR')} position={[0, -rig.foreArm, 0]}>
                    {rig.hasCuff && (
                      <mesh material={rig.sleeveLong ? mats.sleeve : mats.dark} castShadow position={[0, rig.handLen * 0.16, 0]}>
                        <cylinderGeometry args={[rig.armR * 1.02, rig.armR * 0.98, rig.handLen * 0.34, 14]} />
                      </mesh>
                    )}
                    <mesh material={mats.gloves} castShadow position={[0, -rig.handLen * 0.4, 0.008 * H]} scale={[0.78, 1.06, 0.6]}>
                      <sphereGeometry args={[rig.armR * 0.98, 12, 10]} />
                    </mesh>
                    <mesh material={mats.gloves} castShadow position={[side * rig.armR * 0.72, -rig.handLen * 0.22, 0.004 * H]} scale={[0.55, 0.95, 0.5]}>
                      <sphereGeometry args={[rig.armR * 0.5, 10, 8]} />
                    </mesh>
                  </group>
                </group>
              </group>
            )
          })}
        </group>
      </group>

      {/* legs */}
      {([-1, 1] as const).map((side) => {
        const L = side < 0
        return (
          <group key={side} ref={setJoint(L ? 'thighL' : 'thighR')} position={[side * rig.hipX, 0, 0]}>
            <Limb len={rig.thigh} rTop={rig.legR * 1.02} rBottom={rig.legR * 0.86} mat={mats.pants} />
            <group ref={setJoint(L ? 'kneeL' : 'kneeR')} position={[0, -rig.thigh, 0]}>
              <Limb len={rig.shin} rTop={rig.legR * 0.92} rBottom={rig.legR * 0.5} mat={mats.pants} />
              <group ref={setJoint(L ? 'ankleL' : 'ankleR')} position={[0, -rig.shin, 0]}>
                <mesh material={mats.shoes} castShadow receiveShadow position={[0, -rig.shoeH * 0.5, rig.shoeL * 0.16]}>
                  <boxGeometry args={[rig.shoeW, rig.shoeH, rig.shoeL]} />
                </mesh>
                <mesh material={mats.shoes} castShadow position={[0, -rig.shoeH * 0.56, rig.shoeL * 0.56]} scale={[1, 0.9, 1]}>
                  <sphereGeometry args={[rig.shoeW * 0.5, 12, 8]} />
                </mesh>
              </group>
            </group>
          </group>
        )
      })}
    </group>
  )
}

/* ------------------------------------------------------------------ */
/* the actor                                                           */
/* ------------------------------------------------------------------ */

const MODES: ActorMode[] = ['idle', 'walk', 'run', 'carry', 'arrest']

export function Actor(props: ActorProps): JSX.Element {
  const { spec, state, onFootstep } = props
  const rig = React.useMemo(
    () => buildRig(spec),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [spec.seed, spec.role, spec.height, spec.palette.primary, spec.palette.secondary, spec.palette.accent],
  )
  const mats = useMaterials(rig)
  const joints = React.useRef<Record<string, THREE.Group | null>>({})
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
    accel: 0,
    weights: { idle: 1, walk: 0, run: 0, carry: 0, arrest: 0 } as Record<ActorMode, number>,
    pose: emptyPose(),
    target: emptyPose(),
    tmpA: emptyPose(),
    tmpB: emptyPose(),
    lastStep: -1,
    plantIndex: 0,
  })

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05)
    if (dt <= 0) return
    const s = state.current
    if (!s) return
    const a = anim.current

    a.time += dt

    // --- mode weights: damped, never snapped -------------------------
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
    const wIdle = w.idle / total
    const wWalk = w.walk / total
    const wRun = w.run / total
    const wCarry = w.carry / total
    const wArrest = w.arrest / total

    // --- yaw, speed, acceleration ------------------------------------
    const turn = Number.isFinite(s.turn) ? s.turn : 0
    a.yaw += turn * dt
    const root = joints.current.root
    if (root) root.rotation.y = a.yaw

    const speed = Math.max(0, Number.isFinite(s.speed) ? s.speed : 0)
    const prevSpeed = a.speed
    a.speed = damp(a.speed, speed, 5, dt)
    const rawAccel = (a.speed - prevSpeed) / dt
    a.accel = damp(a.accel, clamp(rawAccel, -8, 8), 4, dt)

    // --- gait clock ---------------------------------------------------
    const cadence = clamp(0.32 + a.speed / 1.55, 0.5, 3.5)
    const prevPhase = a.phase
    a.phase += dt * Math.PI * 2 * cadence

    // --- foot plants: heel strike at phase = pi/2 + k*pi ---------------
    const prevPlant = Math.floor((prevPhase - Math.PI / 2) / Math.PI)
    const nextPlant = Math.floor((a.phase - Math.PI / 2) / Math.PI)
    if (nextPlant !== prevPlant && a.speed > 0.35 && wIdle < 0.85) {
      if (a.time - a.lastStep > 0.16) {
        a.lastStep = a.time
        cb.current?.()
      }
    }

    // --- compose the target pose --------------------------------------
    const ctx: Ctx = {
      t: a.time,
      phase: a.phase,
      speed: a.speed,
      turn,
      accel: a.accel,
      lookYaw: Number.isFinite(s.lookYaw as number) ? (s.lookYaw as number) : 0,
      H: rig.H,
    }
    const target = a.target
    for (const k of POSE_KEYS) target[k] = 0

    if (wIdle > 0.0001) {
      idlePose(ctx, a.tmpA)
      blendInto(target, a.tmpA, wIdle)
    }
    if (wWalk > 0.0001) {
      walkPose(ctx, a.tmpA)
      blendInto(target, a.tmpA, wWalk)
    }
    if (wRun > 0.0001) {
      runPose(ctx, a.tmpA)
      blendInto(target, a.tmpA, wRun)
    }
    if (wCarry > 0.0001) {
      walkPose(ctx, a.tmpB)
      carryArms(a.tmpB)
      blendInto(target, a.tmpB, wCarry)
    }
    if (wArrest > 0.0001) {
      idlePose(ctx, a.tmpB)
      arrestArms(a.tmpB)
      blendInto(target, a.tmpB, wArrest)
    }

    // lean into turns and acceleration
    target.spineRZ -= clamp(turn * 0.05, -0.16, 0.16) * (1 - wIdle * 0.4)
    target.spineRX += clamp(a.accel * 0.012, -0.1, 0.14)

    // --- damp every channel toward the target -------------------------
    const p = a.pose
    for (const k of POSE_KEYS) p[k] = damp(p[k], target[k], 13, dt)

    // --- drive the rig -------------------------------------------------
    const J = joints.current
    const set = (name: string, rx: number, ry: number, rz: number) => {
      const g = J[name]
      if (g) g.rotation.set(rx, ry, rz)
    }

    const hips = J.hips
    if (hips) hips.position.set(p.hipsX, rig.hipY + p.hipsY, 0)
    set('hips', p.hipsRX, p.hipsRY, p.hipsRZ)
    set('spine', p.spineRX, p.spineRY, p.spineRZ)
    set('chest', p.chestRX, p.chestRY, p.chestRZ)
    const chest = J.chest
    if (chest) chest.position.y = rig.chestLocalY + (p.breath - 1) * 0.35 * rig.H
    set('neck', p.neckRX, p.neckRY, 0)
    set('head', p.headRX, p.headRY, p.headRZ)

    set('armL', p.armLX, p.armLY, p.armLZ)
    set('armR', p.armRX, p.armRY, p.armRZ)
    set('elbowL', p.elbowL, 0, 0)
    set('elbowR', p.elbowR, 0, 0)
    set('handL', p.wristL, 0, 0)
    set('handR', p.wristR, 0, 0)

    set('thighL', p.thighLX, p.thighLY, p.thighLZ)
    set('thighR', p.thighRX, p.thighRY, p.thighRZ)
    set('kneeL', p.kneeL, 0, 0)
    set('kneeR', p.kneeR, 0, 0)
    set('ankleL', p.ankleL, 0, 0)
    set('ankleR', p.ankleR, 0, 0)
  })

  return (
    <group ref={setJoint('root')} name={`actor-${spec.role}`}>
      <Body rig={rig} mats={mats} setJoint={setJoint} />
    </group>
  )
}

export default Actor
