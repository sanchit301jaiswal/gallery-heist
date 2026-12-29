import * as THREE from 'three'
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
// @ts-ignore
import { VAN } from '../../shared/world.js'
import { live } from '../store'
import { aim } from './interact'
import { flights } from './vanFx'

const BAY = VAN.bay
const HALF = VAN.halfW
const FLOOR = VAN.floor
const ROOF = VAN.roof
const REAR = VAN.rear
const NOSE = VAN.front
const CARGOL = 3.3                      // the cargo box, from the bumper forward
const CABZ = REAR + CARGOL              // where the cab starts
const CZ = REAR + CARGOL / 2            // centre of the cargo box
const DOOR_T = 0.07

function signTexture(text: string) {
  const c = document.createElement('canvas')
  c.width = 512; c.height = 128
  const ctx = c.getContext('2d')!
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '700 58px Inter, system-ui, sans-serif'
  ctx.fillStyle = '#7ef0d8'
  ctx.shadowColor = 'rgba(0,0,0,0.65)'
  ctx.shadowBlur = 14
  ctx.fillText(text, 256, 64)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/* ----------------------------------------------------------------- the van */
export function Van() {
  const mats = useMemo(() => ({
    paint: new THREE.MeshStandardMaterial({ color: '#eef1ee', roughness: 0.42, metalness: 0.18, envMapIntensity: 0.8 }),
    paintDark: new THREE.MeshStandardMaterial({ color: '#cfd6d2', roughness: 0.5, metalness: 0.2 }),
    trim: new THREE.MeshStandardMaterial({ color: '#23282b', roughness: 0.55, metalness: 0.35 }),
    glass: new THREE.MeshStandardMaterial({ color: '#20343c', roughness: 0.12, metalness: 0.6, envMapIntensity: 1.4 }),
    tyre: new THREE.MeshStandardMaterial({ color: '#15161a', roughness: 0.92 }),
    rim: new THREE.MeshStandardMaterial({ color: '#b9c0c2', roughness: 0.35, metalness: 0.9 }),
    stripe: new THREE.MeshStandardMaterial({ color: '#38d9c0', roughness: 0.4, metalness: 0.3, emissive: '#0d4a44', emissiveIntensity: 0.6 }),
    inside: new THREE.MeshStandardMaterial({ color: '#3b3a33', roughness: 0.9, emissive: '#3a3222', emissiveIntensity: 0.5 }),
    canvas: new THREE.MeshStandardMaterial({ color: '#efe3c6', roughness: 0.85 }),
    red: new THREE.MeshStandardMaterial({ color: '#c33a2c', emissive: '#7a1208', emissiveIntensity: 0.9, roughness: 0.5 }),
    lamp: new THREE.MeshStandardMaterial({ color: '#fff6dd', emissive: '#ffe9b0', emissiveIntensity: 0.8, roughness: 0.4 })
  }), [])
  const label = useMemo(() => signTexture('GETAWAY'), [])

  return (
    <group position={[VAN.x, 0, 0]}>
      {/* ground shadow */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.012, (REAR + NOSE) / 2]}>
        <planeGeometry args={[HALF * 2 + 0.9, NOSE - REAR + 0.9]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.2} depthWrite={false} />
      </mesh>

      {/* cargo box: floor, roof, two sides, bulkhead - a shell, so the bay is open */}
      <mesh position={[0, FLOOR - 0.06, CZ]} castShadow receiveShadow>
        <boxGeometry args={[HALF * 2, 0.12, CARGOL]} />
        <primitive object={mats.paint} attach="material" />
      </mesh>
      <mesh position={[0, ROOF, CZ]} castShadow>
        <boxGeometry args={[HALF * 2, 0.1, CARGOL]} />
        <primitive object={mats.paint} attach="material" />
      </mesh>
      <mesh position={[-HALF + 0.05, (FLOOR + ROOF) / 2, CZ]} castShadow receiveShadow>
        <boxGeometry args={[0.1, ROOF - FLOOR, CARGOL]} />
        <primitive object={mats.paint} attach="material" />
      </mesh>
      <mesh position={[HALF - 0.05, (FLOOR + ROOF) / 2, CZ]} castShadow receiveShadow>
        <boxGeometry args={[0.1, ROOF - FLOOR, CARGOL]} />
        <primitive object={mats.paint} attach="material" />
      </mesh>
      <mesh position={[0, (FLOOR + ROOF) / 2, CABZ]} castShadow>
        <boxGeometry args={[HALF * 2, ROOF - FLOOR, 0.1]} />
        <primitive object={mats.paintDark} attach="material" />
      </mesh>
      {/* the teal stripe that says which van is yours */}
      <mesh position={[-HALF - 0.005, FLOOR + 0.55, CZ]}>
        <boxGeometry args={[0.02, 0.1, CARGOL - 0.2]} />
        <primitive object={mats.stripe} attach="material" />
      </mesh>
      <mesh position={[HALF + 0.005, FLOOR + 0.55, CZ]}>
        <boxGeometry args={[0.02, 0.1, CARGOL - 0.2]} />
        <primitive object={mats.stripe} attach="material" />
      </mesh>

      {/* a lit floor, so the open bay reads as somewhere you can throw into */}
      <mesh position={[0, FLOOR + 0.01, CZ]}>
        <boxGeometry args={[HALF * 2 - 0.14, 0.02, CARGOL - 0.14]} />
        <primitive object={mats.inside} attach="material" />
      </mesh>
      {/* cargo already in the back: a crate and two rolled canvases */}
      <mesh position={[0.35, FLOOR + 0.34, CZ + 0.55]} castShadow>
        <boxGeometry args={[0.72, 0.66, 0.66]} />
        <primitive object={mats.trim} attach="material" />
      </mesh>
      <mesh position={[-0.42, FLOOR + 0.16, CZ + 0.2]} rotation-z={Math.PI / 2} castShadow>
        <cylinderGeometry args={[0.15, 0.15, 1.05, 12]} />
        <primitive object={mats.canvas} attach="material" />
      </mesh>
      <mesh position={[-0.15, FLOOR + 0.16, CZ + 0.95]} rotation-z={Math.PI / 2} rotation-y={0.25} castShadow>
        <cylinderGeometry args={[0.15, 0.15, 1.0, 12]} />
        <primitive object={mats.canvas} attach="material" />
      </mesh>

      {/* cab */}
      <mesh position={[0, FLOOR + 0.74, (CABZ + NOSE) / 2]} castShadow receiveShadow>
        <boxGeometry args={[HALF * 2 - 0.04, 1.42, NOSE - CABZ]} />
        <primitive object={mats.paint} attach="material" />
      </mesh>
      <mesh position={[0, FLOOR + 1.02, NOSE - 0.12]} rotation-x={0.28} castShadow>
        <boxGeometry args={[HALF * 2 - 0.16, 0.78, 0.06]} />
        <primitive object={mats.glass} attach="material" />
      </mesh>
      <mesh position={[-HALF - 0.005, FLOOR + 0.95, (CABZ + NOSE) / 2]} castShadow>
        <boxGeometry args={[0.03, 0.42, 0.9]} />
        <primitive object={mats.glass} attach="material" />
      </mesh>
      <mesh position={[HALF + 0.005, FLOOR + 0.95, (CABZ + NOSE) / 2]} castShadow>
        <boxGeometry args={[0.03, 0.42, 0.9]} />
        <primitive object={mats.glass} attach="material" />
      </mesh>
      <mesh position={[0, FLOOR - 0.02, NOSE - 0.02]}>
        <boxGeometry args={[HALF * 2 - 0.06, 0.2, 0.14]} />
        <primitive object={mats.trim} attach="material" />
      </mesh>
      <mesh position={[-0.72, FLOOR + 0.5, NOSE + 0.01]}>
        <boxGeometry args={[0.3, 0.16, 0.05]} />
        <primitive object={mats.lamp} attach="material" />
      </mesh>
      <mesh position={[0.72, FLOOR + 0.5, NOSE + 0.01]}>
        <boxGeometry args={[0.3, 0.16, 0.05]} />
        <primitive object={mats.lamp} attach="material" />
      </mesh>

      {/* rear bumper + tail lights, the last thing a guard sees of the roll */}
      <mesh position={[0, FLOOR - 0.14, REAR - 0.08]} castShadow>
        <boxGeometry args={[HALF * 2 + 0.06, 0.18, 0.16]} />
        <primitive object={mats.trim} attach="material" />
      </mesh>
      <mesh position={[-HALF + 0.26, FLOOR + 0.62, REAR - 0.03]}>
        <boxGeometry args={[0.2, 0.3, 0.05]} />
        <primitive object={mats.red} attach="material" />
      </mesh>
      <mesh position={[HALF - 0.26, FLOOR + 0.62, REAR - 0.03]}>
        <boxGeometry args={[0.2, 0.3, 0.05]} />
        <primitive object={mats.red} attach="material" />
      </mesh>

      {/* the two cargo doors, swung open against the sides */}
      {[-1, 1].map(side => (
        <group key={side} position={[side * HALF, 0, REAR]} rotation-y={side * 1.72}>
          <mesh position={[-side * (HALF - 0.06) / 2, (FLOOR + ROOF) / 2, 0]} castShadow>
            <boxGeometry args={[HALF - 0.06, ROOF - FLOOR - 0.04, DOOR_T]} />
            <primitive object={mats.paint} attach="material" />
          </mesh>
          <mesh position={[-side * (HALF - 0.12) / 2, FLOOR + 0.62, -side * 0.05]}>
            <boxGeometry args={[HALF - 0.3, 0.08, DOOR_T + 0.01]} />
            <primitive object={mats.stripe} attach="material" />
          </mesh>
        </group>
      ))}

      {/* wheels */}
      {[[-1, 14.2], [1, 14.2], [-1, 17.5], [1, 17.5]].map(([sx, wz], i) => (
        <group key={i} position={[sx * (HALF - 0.06), 0.42, wz]}>
          <mesh rotation-z={Math.PI / 2} castShadow>
            <cylinderGeometry args={[0.42, 0.42, 0.26, 18]} />
            <primitive object={mats.tyre} attach="material" />
          </mesh>
          <mesh rotation-z={Math.PI / 2} position={[sx * 0.02, 0, 0]}>
            <cylinderGeometry args={[0.2, 0.2, 0.28, 12]} />
            <primitive object={mats.rim} attach="material" />
          </mesh>
        </group>
      ))}

      <sprite position={[0, ROOF + 0.85, CZ]} scale={[2.3, 0.58, 1]}>
        <spriteMaterial map={label} transparent depthTest={false} opacity={0.9} />
      </sprite>
    </group>
  )
}

/* ------------------------------------------------------------- aim preview */
const ARC_DOTS = 16

export function AimArc() {
  const group = useRef<THREE.Group>(null)
  const ring = useRef<THREE.Mesh>(null)
  const dotMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#7ef0d8', transparent: true, opacity: 0.95, depthWrite: false }), [])
  const ringMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#7ef0d8', transparent: true, opacity: 0.85, depthWrite: false }), [])

  useFrame(() => {
    const g = group.current
    const on = aim.active && aim.pts.length > 2
    if (g) {
      g.visible = on
      if (on) {
        const col = aim.banked ? '#7ef0d8' : '#f0a35e'
        dotMat.color.set(col)
        const n = g.children.length
        for (let i = 0; i < n; i++) {
          const t = (i / (n - 1)) * (aim.pts.length - 1)
          const a = aim.pts[Math.floor(t)]
          const b = aim.pts[Math.min(aim.pts.length - 1, Math.floor(t) + 1)]
          const f = t - Math.floor(t)
          const child = g.children[i] as THREE.Mesh
          child.position.set(a.x + (b.x - a.x) * f, Math.max(0.08, a.y + (b.y - a.y) * f), a.z + (b.z - a.z) * f)
          const s = 1 - (i / n) * 0.45
          child.scale.setScalar(s)
        }
      }
    }
    if (ring.current) {
      ring.current.visible = on
      if (on) {
        ring.current.position.set(aim.land.x, 0.03, aim.land.z)
        ringMat.color.set(aim.banked ? '#7ef0d8' : '#f0a35e')
        ringMat.opacity = 0.55 + Math.sin(performance.now() / 160) * 0.18
      }
    }
  })

  return (
    <>
      <group ref={group} visible={false}>
        {Array.from({ length: ARC_DOTS }).map((_, i) => (
          <mesh key={i} material={dotMat}>
            <sphereGeometry args={[0.085, 8, 6]} />
          </mesh>
        ))}
      </group>
      <mesh ref={ring} visible={false} rotation-x={-Math.PI / 2} material={ringMat}>
        <ringGeometry args={[0.26, 0.42, 24]} />
      </mesh>
    </>
  )
}

/* ------------------------------------------------------------ loose rolls */
const ROLL_POOL = 10

export function LooseRolls() {
  const group = useRef<THREE.Group>(null)
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#f0e4c8', roughness: 0.8, emissive: '#3a2f1c', emissiveIntensity: 0.35 }), [])
  const halo = useMemo(() => new THREE.MeshBasicMaterial({ color: '#f0c98a', transparent: true, opacity: 0.35, depthWrite: false }), [])
  useFrame((s) => {
    const g = group.current
    if (!g) return
    const rolls = (live.snap as any)?.loose || []
    for (let i = 0; i < ROLL_POOL; i++) {
      const holder = g.children[i] as THREE.Group
      const r = rolls[i]
      holder.visible = !!r
      if (!r) continue
      holder.position.set(r.x, 0.17, r.z)
      holder.rotation.y = i * 1.1 + s.clock.elapsedTime * 0.12
      const ring = holder.children[1] as THREE.Mesh
      if (ring) {
        const k = 1 + Math.sin(s.clock.elapsedTime * 3 + i) * 0.1
        ring.scale.setScalar(k)
      }
    }
  })
  return (
    <group ref={group}>
      {Array.from({ length: ROLL_POOL }).map((_, i) => (
        <group key={i} visible={false}>
          <mesh rotation-z={Math.PI / 2} material={mat} castShadow>
            <cylinderGeometry args={[0.15, 0.15, 1.1, 12]} />
          </mesh>
          <mesh rotation-x={-Math.PI / 2} position={[0, -0.15, 0]} material={halo}>
            <ringGeometry args={[0.34, 0.5, 20]} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

/* ------------------------------------------------------- rolls in the air */
const FLIGHT_POOL = 4

export function ThrownRolls() {
  const group = useRef<THREE.Group>(null)
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#f6ead0', roughness: 0.75 }), [])
  useFrame((_, dt) => {
    const g = group.current
    if (!g) return
    for (let i = 0; i < FLIGHT_POOL; i++) {
      const holder = g.children[i] as THREE.Group
      const f = flights[i]
      if (!f || f.t >= 1) { holder.visible = false; continue }
      f.t = Math.min(1, f.t + dt / f.dur)
      const n = f.pts.length - 1
      const pos = f.t * n
      const a = f.pts[Math.floor(pos)]
      const b = f.pts[Math.min(n, Math.floor(pos) + 1)]
      const k = pos - Math.floor(pos)
      holder.visible = true
      holder.position.set(a.x + (b.x - a.x) * k, Math.max(0.1, a.y + (b.y - a.y) * k), a.z + (b.z - a.z) * k)
      holder.rotation.z += dt * 9
      holder.rotation.y += dt * 3
    }
  })
  return (
    <group ref={group}>
      {Array.from({ length: FLIGHT_POOL }).map((_, i) => (
        <group key={i} visible={false}>
          <mesh rotation-z={Math.PI / 2} material={mat} castShadow>
            <cylinderGeometry args={[0.16, 0.16, 1.15, 12]} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

export function VanScene() {
  return (
    <>
      <Van />
      <AimArc />
      <LooseRolls />
      <ThrownRolls />
    </>
  )
}
