import * as THREE from 'three'
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'

export interface Motion {
  moving: boolean
  run: boolean
  detained: boolean
  suspicion: number
  carrying?: boolean
}

export interface Variant {
  shirt?: string
  trousers?: string
  skin?: string
  hair?: string
  hairStyle?: number
  scale?: number
  accent?: string
}

const tagCache = new Map<string, THREE.Texture>()

function tagTexture(name: string, color: string) {
  const key = name + color
  if (tagCache.has(key)) return tagCache.get(key)!
  const c = document.createElement('canvas')
  c.width = 256; c.height = 72
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, 256, 72)
  ctx.font = '600 34px Inter, system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const w = ctx.measureText(name).width + 44
  ctx.fillStyle = 'rgba(8,8,12,0.62)'
  const x = (256 - w) / 2
  ctx.beginPath()
  if ((ctx as any).roundRect) (ctx as any).roundRect(x, 14, w, 44, 16)
  else ctx.rect(x, 14, w, 44)
  ctx.fill()
  ctx.strokeStyle = color
  ctx.lineWidth = 2.5
  ctx.stroke()
  ctx.fillStyle = '#fff'
  ctx.fillText(name, 128, 37)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  tagCache.set(key, t)
  return t
}

function shadowTexture() {
  const key = '__shadow'
  if (tagCache.has(key)) return tagCache.get(key)!
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')!
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62)
  g.addColorStop(0, 'rgba(0,0,0,0.6)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  const t = new THREE.CanvasTexture(c)
  tagCache.set(key, t)
  return t
}

const SKIN = ['#e6c3a1', '#d9ab86', '#c08b62', '#9c6a45', '#f0d3b6', '#7d5136']
const HAIR = ['#1b1512', '#2e2118', '#4a3423', '#6b4a2c', '#141110', '#8d8073']
const CIVIL = ['#5b6b8a', '#7a5a4a', '#4e6b58', '#8a6a3a', '#6a5a7a', '#4a5a6a', '#8a4a4a', '#5a7a7a']

function pick<T>(arr: T[], i: number) { return arr[i % arr.length] }

/** Tapered limb: a cylinder whose two ends can have different radii. */
function Limb({
  from, to, rTop, rBot, color, roughness = 0.8
}: { from: [number, number, number]; to: [number, number, number]; rTop: number; rBot: number; color: string; roughness?: number }) {
  const len = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2])
  const mid: [number, number, number] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2]
  return (
    <mesh position={mid} castShadow>
      <cylinderGeometry args={[rTop, rBot, len, 10, 1]} />
      <meshStandardMaterial color={color} roughness={roughness} />
    </mesh>
  )
}

export function Character({
  color, team, name, motion, scale = 1, showTag = true, variant
}: {
  color: string
  team: 'thief' | 'security'
  name: string
  motion: React.MutableRefObject<Motion>
  scale?: number
  showTag?: boolean
  variant?: Variant
}) {
  const hipL = useRef<THREE.Group>(null)
  const hipR = useRef<THREE.Group>(null)
  const kneeL = useRef<THREE.Group>(null)
  const kneeR = useRef<THREE.Group>(null)
  const shoulderL = useRef<THREE.Group>(null)
  const shoulderR = useRef<THREE.Group>(null)
  const elbowL = useRef<THREE.Group>(null)
  const elbowR = useRef<THREE.Group>(null)
  const body = useRef<THREE.Group>(null)
  const head = useRef<THREE.Group>(null)
  const susp = useRef<THREE.Sprite>(null)
  const phase = useRef(Math.random() * 10)
  // animation state weights: blended, never snapped
  const w = useRef({ idle: 1, walk: 0, run: 0, carry: 0, arrest: 0 })

  const tag = useMemo(() => tagTexture(name, color), [name, color])
  const shadow = useMemo(() => shadowTexture(), [])

  const skin = variant?.skin || (team === 'security' ? '#e0bc99' : '#d6ac86')
  const hair = variant?.hair || pick(HAIR, name.length + 2)
  const hairStyle = variant?.hairStyle ?? (team === 'security' ? 3 : 0)
  const shirt = variant?.shirt || (team === 'security' ? '#dfe6f2' : '#22242c')
  const jacket = variant?.trousers || (team === 'security' ? '#1b2740' : '#191b22')
  const trousers = team === 'security' ? '#151f33' : (variant?.trousers || '#1a1c24')
  const accent = variant?.accent || color
  const gloves = team === 'thief' ? '#121215' : skin

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05)
    const m = motion.current
    const carrying = !!m.carrying
    const arrested = m.detained
    const running = m.moving && m.run && !arrested
    const walking = m.moving && !m.run && !arrested

    const tw = w.current
    const k = 1 - Math.exp(-dt * 7)
    tw.idle += ((!walking && !running && !arrested) ? 1 - tw.idle : -tw.idle) * k
    tw.walk += ((walking ? 1 : 0) - tw.walk) * k
    tw.run += ((running ? 1 : 0) - tw.run) * k
    tw.carry += ((carrying && !arrested ? 1 : 0) - tw.carry) * k
    tw.arrest += ((arrested ? 1 : 0) - tw.arrest) * k

    const stride = tw.walk * 5.6 + tw.run * 9.4
    phase.current += dt * stride
    const p = phase.current
    const amp = tw.walk * 0.5 + tw.run * 0.82
    const swing = Math.sin(p) * amp
    const counter = Math.sin(p + Math.PI) * amp

    if (hipL.current) hipL.current.rotation.x = swing
    if (hipR.current) hipR.current.rotation.x = counter
    if (kneeL.current) kneeL.current.rotation.x = Math.max(0, -Math.sin(p)) * amp * 1.15
    if (kneeR.current) kneeR.current.rotation.x = Math.max(0, Math.sin(p)) * amp * 1.15

    // arms: swing while moving, fold forward when carrying, up when arrested
    const armSwingL = -swing * 0.75
    const armSwingR = -counter * 0.75
    const carryPose = -1.15 * tw.carry
    const arrestPose = -2.35 * tw.arrest
    if (shoulderL.current) {
      shoulderL.current.rotation.x = armSwingL * (1 - tw.carry) + carryPose + arrestPose
      shoulderL.current.rotation.z = 0.08 + 0.22 * tw.carry
    }
    if (shoulderR.current) {
      shoulderR.current.rotation.x = armSwingR * (1 - tw.carry) + carryPose + arrestPose
      shoulderR.current.rotation.z = -0.08 - 0.22 * tw.carry
    }
    if (elbowL.current) elbowL.current.rotation.x = -0.22 - Math.max(0, swing) * 0.7 - 0.75 * tw.carry - 0.3 * tw.arrest
    if (elbowR.current) elbowR.current.rotation.x = -0.22 - Math.max(0, counter) * 0.7 - 0.75 * tw.carry - 0.3 * tw.arrest

    if (body.current) {
      body.current.position.y = Math.abs(Math.sin(p * 2)) * (0.018 * tw.walk + 0.035 * tw.run)
        + Math.sin(p * 0.7) * 0.006 * tw.idle
      body.current.rotation.z = Math.sin(p) * 0.02 * (tw.walk + tw.run)
      body.current.rotation.x = 0.06 * tw.run + 0.12 * tw.arrest + 0.03 * tw.carry
    }
    if (head.current) {
      head.current.rotation.x = -0.05 * tw.run + 0.28 * tw.arrest
      head.current.rotation.y = Math.sin(p * 0.35) * 0.06 * tw.idle
    }
    if (susp.current) {
      const s = Math.max(0, Math.min(100, m.suspicion || 0)) / 100
      susp.current.visible = s > 0.02
      susp.current.scale.set(0.9, 0.07, 1)
      susp.current.position.x = -0.45 * (1 - s)
      const mat = susp.current.material as THREE.SpriteMaterial
      mat.color.setRGB(Math.min(1, s * 2), Math.max(0.15, 1 - s * 1.6), 0.2)
    }
  })

  const shoulderW = 0.2
  const hipW = 0.115

  return (
    <group scale={scale}>
      <mesh rotation-x={-Math.PI / 2} position-y={0.012}>
        <planeGeometry args={[1.0, 1.0]} />
        <meshBasicMaterial map={shadow} transparent depthWrite={false} opacity={0.7} />
      </mesh>

      <group ref={body}>
        {/* legs */}
        <group position={[hipW, 0.88, 0]} ref={hipL}>
          <Limb from={[0, 0, 0]} to={[0, -0.44, 0]} rTop={0.095} rBot={0.072} color={trousers} roughness={0.86} />
          <group position={[0, -0.44, 0]} ref={kneeL}>
            <Limb from={[0, 0, 0]} to={[0, -0.4, 0]} rTop={0.072} rBot={0.055} color={trousers} roughness={0.86} />
            <mesh castShadow position={[0, -0.42, 0.05]} rotation-x={0.06}>
              <boxGeometry args={[0.13, 0.075, 0.26]} />
              <meshStandardMaterial color="#0c0c10" roughness={0.45} metalness={0.15} />
            </mesh>
            <mesh castShadow position={[0, -0.43, 0.17]}>
              <sphereGeometry args={[0.062, 10, 8]} />
              <meshStandardMaterial color="#0c0c10" roughness={0.45} metalness={0.15} />
            </mesh>
          </group>
        </group>
        <group position={[-hipW, 0.88, 0]} ref={hipR}>
          <Limb from={[0, 0, 0]} to={[0, -0.44, 0]} rTop={0.095} rBot={0.072} color={trousers} roughness={0.86} />
          <group position={[0, -0.44, 0]} ref={kneeR}>
            <Limb from={[0, 0, 0]} to={[0, -0.4, 0]} rTop={0.072} rBot={0.055} color={trousers} roughness={0.86} />
            <mesh castShadow position={[0, -0.42, 0.05]} rotation-x={0.06}>
              <boxGeometry args={[0.13, 0.075, 0.26]} />
              <meshStandardMaterial color="#0c0c10" roughness={0.45} metalness={0.15} />
            </mesh>
            <mesh castShadow position={[0, -0.43, 0.17]}>
              <sphereGeometry args={[0.062, 10, 8]} />
              <meshStandardMaterial color="#0c0c10" roughness={0.45} metalness={0.15} />
            </mesh>
          </group>
        </group>

        {/* hips + torso: tapered, shoulders wider than waist */}
        <mesh castShadow position={[0, 0.9, 0]}>
          <cylinderGeometry args={[0.155, 0.145, 0.2, 12]} />
          <meshStandardMaterial color={trousers} roughness={0.85} />
        </mesh>
        <mesh castShadow position={[0, 1.16, 0]}>
          <cylinderGeometry args={[0.215, 0.155, 0.42, 14]} />
          <meshStandardMaterial color={team === 'security' ? jacket : (variant?.shirt || jacket)} roughness={0.78} />
        </mesh>
        {/* open jacket / shirt front */}
        <mesh position={[0, 1.2, 0.145]}>
          <boxGeometry args={[0.17, 0.38, 0.03]} />
          <meshStandardMaterial color={shirt} roughness={0.72} />
        </mesh>
        {/* shoulder caps */}
        <mesh position={[0.2, 1.34, 0]} castShadow>
          <sphereGeometry args={[0.088, 10, 8]} />
          <meshStandardMaterial color={team === 'security' ? jacket : (variant?.shirt || jacket)} roughness={0.78} />
        </mesh>
        <mesh position={[-0.2, 1.34, 0]} castShadow>
          <sphereGeometry args={[0.088, 10, 8]} />
          <meshStandardMaterial color={team === 'security' ? jacket : (variant?.shirt || jacket)} roughness={0.78} />
        </mesh>
        {/* belt */}
        <mesh position={[0, 0.98, 0]}>
          <cylinderGeometry args={[0.158, 0.158, 0.045, 12]} />
          <meshStandardMaterial color="#141317" roughness={0.55} metalness={0.25} />
        </mesh>

        {/* team details */}
        {team === 'security' ? (
          <>
            <mesh position={[0.13, 1.22, 0.14]}>
              <boxGeometry args={[0.06, 0.07, 0.02]} />
              <meshStandardMaterial color="#d9b45a" metalness={1} roughness={0.25} />
            </mesh>
            <mesh position={[0, 1.3, 0.15]}>
              <boxGeometry args={[0.05, 0.16, 0.02]} />
              <meshStandardMaterial color="#26365a" roughness={0.6} />
            </mesh>
          </>
        ) : (
          <>
            {/* satchel strap + bag */}
            <mesh position={[0.02, 1.16, 0.13]} rotation-z={0.6}>
              <boxGeometry args={[0.045, 0.5, 0.02]} />
              <meshStandardMaterial color="#2b2018" roughness={0.9} />
            </mesh>
            <mesh position={[-0.21, 0.95, 0.02]} castShadow>
              <boxGeometry args={[0.1, 0.2, 0.26]} />
              <meshStandardMaterial color="#241a13" roughness={0.92} />
            </mesh>
            {/* accent scarf */}
            <mesh position={[0, 1.36, 0.06]} rotation-x={0.1}>
              <cylinderGeometry args={[0.115, 0.135, 0.07, 12]} />
              <meshStandardMaterial color={accent} roughness={0.6} metalness={0.1} />
            </mesh>
          </>
        )}

        {/* arms */}
        <group position={[shoulderW, 1.32, 0]} ref={shoulderL}>
          <Limb from={[0, 0, 0]} to={[0, -0.3, 0]} rTop={0.072} rBot={0.056} color={team === 'security' ? jacket : (variant?.shirt || jacket)} />
          <group position={[0, -0.3, 0]} ref={elbowL}>
            <Limb from={[0, 0, 0]} to={[0, -0.28, 0]} rTop={0.054} rBot={0.044} color={team === 'security' ? jacket : (variant?.shirt || jacket)} />
            <mesh castShadow position={[0, -0.32, 0]}>
              <sphereGeometry args={[0.055, 10, 8]} />
              <meshStandardMaterial color={gloves} roughness={0.7} />
            </mesh>
          </group>
        </group>
        <group position={[-shoulderW, 1.32, 0]} ref={shoulderR}>
          <Limb from={[0, 0, 0]} to={[0, -0.3, 0]} rTop={0.072} rBot={0.056} color={team === 'security' ? jacket : (variant?.shirt || jacket)} />
          <group position={[0, -0.3, 0]} ref={elbowR}>
            <Limb from={[0, 0, 0]} to={[0, -0.28, 0]} rTop={0.054} rBot={0.044} color={team === 'security' ? jacket : (variant?.shirt || jacket)} />
            <mesh castShadow position={[0, -0.32, 0]}>
              <sphereGeometry args={[0.055, 10, 8]} />
              <meshStandardMaterial color={gloves} roughness={0.7} />
            </mesh>
          </group>
        </group>

        {/* neck + head */}
        <group ref={head} position={[0, 1.44, 0]}>
          <mesh position={[0, 0.02, 0]}>
            <cylinderGeometry args={[0.055, 0.065, 0.1, 10]} />
            <meshStandardMaterial color={skin} roughness={0.78} />
          </mesh>
          <mesh castShadow position={[0, 0.15, 0]} scale={[1, 1.12, 1.02]}>
            <sphereGeometry args={[0.115, 18, 16]} />
            <meshStandardMaterial color={skin} roughness={0.7} />
          </mesh>
          {/* ears */}
          <mesh position={[0.115, 0.14, 0]}>
            <sphereGeometry args={[0.026, 8, 6]} />
            <meshStandardMaterial color={skin} roughness={0.75} />
          </mesh>
          <mesh position={[-0.115, 0.14, 0]}>
            <sphereGeometry args={[0.026, 8, 6]} />
            <meshStandardMaterial color={skin} roughness={0.75} />
          </mesh>
          {/* eyes + brows */}
          <mesh position={[0.042, 0.17, 0.102]}>
            <sphereGeometry args={[0.016, 8, 8]} />
            <meshStandardMaterial color="#14131a" roughness={0.4} />
          </mesh>
          <mesh position={[-0.042, 0.17, 0.102]}>
            <sphereGeometry args={[0.016, 8, 8]} />
            <meshStandardMaterial color="#14131a" roughness={0.4} />
          </mesh>
          <mesh position={[0.042, 0.196, 0.1]}>
            <boxGeometry args={[0.05, 0.008, 0.01]} />
            <meshStandardMaterial color={hair} roughness={0.9} />
          </mesh>
          <mesh position={[-0.042, 0.196, 0.1]}>
            <boxGeometry args={[0.05, 0.008, 0.01]} />
            <meshStandardMaterial color={hair} roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.128, 0.108]}>
            <boxGeometry args={[0.035, 0.012, 0.02]} />
            <meshStandardMaterial color="#b07f68" roughness={0.8} />
          </mesh>

          {/* hair / headwear */}
          {team === 'security' ? (
            <>
              <mesh position={[0, 0.245, 0]}>
                <cylinderGeometry args={[0.122, 0.126, 0.06, 16]} />
                <meshStandardMaterial color="#101728" roughness={0.7} />
              </mesh>
              <mesh position={[0, 0.222, 0.12]} rotation-x={0.1}>
                <boxGeometry args={[0.22, 0.018, 0.13]} />
                <meshStandardMaterial color="#0b1120" roughness={0.6} />
              </mesh>
              <mesh position={[0, 0.245, 0.0]}>
                <sphereGeometry args={[0.125, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
                <meshStandardMaterial color="#101728" roughness={0.7} />
              </mesh>
            </>
          ) : hairStyle === 0 ? (
            // short crop
            <mesh position={[0, 0.2, -0.005]}>
              <sphereGeometry args={[0.122, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
              <meshStandardMaterial color={hair} roughness={0.9} />
            </mesh>
          ) : hairStyle === 1 ? (
            // longer hair to the collar
            <>
              <mesh position={[0, 0.19, -0.01]}>
                <sphereGeometry args={[0.126, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62]} />
                <meshStandardMaterial color={hair} roughness={0.92} />
              </mesh>
              <mesh position={[0, 0.09, -0.09]}>
                <boxGeometry args={[0.19, 0.22, 0.08]} />
                <meshStandardMaterial color={hair} roughness={0.92} />
              </mesh>
            </>
          ) : hairStyle === 2 ? (
            // bun
            <>
              <mesh position={[0, 0.2, -0.005]}>
                <sphereGeometry args={[0.121, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
                <meshStandardMaterial color={hair} roughness={0.9} />
              </mesh>
              <mesh position={[0, 0.2, -0.12]}>
                <sphereGeometry args={[0.062, 12, 10]} />
                <meshStandardMaterial color={hair} roughness={0.9} />
              </mesh>
            </>
          ) : (
            // thief: close cap / hood
            <>
              <mesh position={[0, 0.205, -0.01]}>
                <sphereGeometry args={[0.124, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58]} />
                <meshStandardMaterial color="#15141a" roughness={0.85} />
              </mesh>
              <mesh position={[0, 0.19, 0.1]} rotation-x={0.15}>
                <boxGeometry args={[0.2, 0.03, 0.09]} />
                <meshStandardMaterial color="#15141a" roughness={0.85} />
              </mesh>
            </>
          )}
        </group>

        <sprite ref={susp} position={[0, 1.95, 0]} scale={[0.9, 0.07, 1]} visible={false}>
          <spriteMaterial color="#e8c14a" transparent depthTest={false} />
        </sprite>

        {showTag && (
          <sprite position={[0, 2.12, 0]} scale={[1.3, 0.36, 1]}>
            <spriteMaterial map={tag} transparent depthTest={false} />
          </sprite>
        )}
      </group>
    </group>
  )
}
