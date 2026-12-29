import * as THREE from 'three'
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'

export interface Motion {
  moving: boolean
  run: boolean
  detained: boolean
  suspicion: number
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
  g.addColorStop(0, 'rgba(0,0,0,0.55)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  const t = new THREE.CanvasTexture(c)
  tagCache.set(key, t)
  return t
}

export function Character({
  color, team, name, motion, scale = 1, showTag = true
}: {
  color: string
  team: 'thief' | 'security'
  name: string
  motion: React.MutableRefObject<Motion>
  scale?: number
  showTag?: boolean
}) {
  const legL = useRef<THREE.Group>(null)
  const legR = useRef<THREE.Group>(null)
  const kneeL = useRef<THREE.Group>(null)
  const kneeR = useRef<THREE.Group>(null)
  const armL = useRef<THREE.Group>(null)
  const armR = useRef<THREE.Group>(null)
  const elbowL = useRef<THREE.Group>(null)
  const elbowR = useRef<THREE.Group>(null)
  const body = useRef<THREE.Group>(null)
  const susp = useRef<THREE.Sprite>(null)
  const phase = useRef(Math.random() * 10)

  const tag = useMemo(() => tagTexture(name, color), [name, color])
  const shadow = useMemo(() => shadowTexture(), [])

  const skin = team === 'security' ? '#e8c9a8' : '#dcb894'
  const uniform = team === 'security' ? '#1e2b46' : '#20222b'
  const trousers = team === 'security' ? '#141d31' : '#17181f'

  useFrame((_, dt) => {
    const m = motion.current
    const speed = m.moving ? (m.run ? 9.5 : 5.6) : 0
    if (speed > 0) phase.current += dt * speed
    const p = phase.current
    const amp = m.moving ? (m.run ? 0.85 : 0.55) : 0
    const target = m.detained ? 0 : 1

    const sway = m.moving ? Math.sin(p) * amp : Math.sin(p * 0.6) * 0.04
    if (legL.current) legL.current.rotation.x = sway
    if (legR.current) legR.current.rotation.x = -sway
    if (kneeL.current) kneeL.current.rotation.x = Math.max(0, -Math.sin(p)) * amp * 1.1
    if (kneeR.current) kneeR.current.rotation.x = Math.max(0, Math.sin(p)) * amp * 1.1
    if (armL.current) armL.current.rotation.x = -sway * 0.8 * target
    if (armR.current) armR.current.rotation.x = sway * 0.8 * target
    if (elbowL.current) elbowL.current.rotation.x = -0.25 - Math.max(0, sway) * 0.6
    if (elbowR.current) elbowR.current.rotation.x = -0.25 - Math.max(0, -sway) * 0.6
    if (body.current) {
      body.current.position.y = m.moving ? Math.abs(Math.sin(p * 2)) * 0.035 : Math.sin(p * 0.9) * 0.008
      body.current.rotation.z = m.moving ? Math.sin(p) * 0.02 : 0
    }
    if (susp.current) {
      const s = Math.max(0, Math.min(100, m.suspicion || 0)) / 100
      susp.current.visible = s > 0.02
      susp.current.scale.set(0.9, 0.075, 1)
      susp.current.position.x = -0.45 * (1 - s)
      const mat = susp.current.material as THREE.SpriteMaterial
      mat.color.setRGB(Math.min(1, s * 2), Math.max(0.15, 1 - s * 1.6), 0.2)
    }
  })

  return (
    <group scale={scale}>
      <mesh rotation-x={-Math.PI / 2} position-y={0.012}>
        <planeGeometry args={[1.05, 1.05]} />
        <meshBasicMaterial map={shadow} transparent depthWrite={false} opacity={0.75} />
      </mesh>

      <group ref={body}>
        <group position={[0.115, 0.9, 0]} ref={legL}>
          <mesh castShadow position={[0, -0.21, 0]}>
            <boxGeometry args={[0.155, 0.44, 0.17]} />
            <meshStandardMaterial color={trousers} roughness={0.85} />
          </mesh>
          <group position={[0, -0.43, 0]} ref={kneeL}>
            <mesh castShadow position={[0, -0.19, 0]}>
              <boxGeometry args={[0.135, 0.4, 0.15]} />
              <meshStandardMaterial color={trousers} roughness={0.85} />
            </mesh>
            <mesh castShadow position={[0, -0.4, 0.055]}>
              <boxGeometry args={[0.15, 0.085, 0.27]} />
              <meshStandardMaterial color="#0d0d11" roughness={0.55} metalness={0.1} />
            </mesh>
          </group>
        </group>
        <group position={[-0.115, 0.9, 0]} ref={legR}>
          <mesh castShadow position={[0, -0.21, 0]}>
            <boxGeometry args={[0.155, 0.44, 0.17]} />
            <meshStandardMaterial color={trousers} roughness={0.85} />
          </mesh>
          <group position={[0, -0.43, 0]} ref={kneeR}>
            <mesh castShadow position={[0, -0.19, 0]}>
              <boxGeometry args={[0.135, 0.4, 0.15]} />
              <meshStandardMaterial color={trousers} roughness={0.85} />
            </mesh>
            <mesh castShadow position={[0, -0.4, 0.055]}>
              <boxGeometry args={[0.15, 0.085, 0.27]} />
              <meshStandardMaterial color="#0d0d11" roughness={0.55} metalness={0.1} />
            </mesh>
          </group>
        </group>

        <mesh castShadow position={[0, 1.22, 0]}>
          <boxGeometry args={[0.42, 0.58, 0.25]} />
          <meshStandardMaterial color={uniform} roughness={0.78} />
        </mesh>
        <mesh position={[0, 1.32, 0.128]}>
          <boxGeometry args={[0.19, 0.36, 0.02]} />
          <meshStandardMaterial color={team === 'security' ? '#e9eef7' : '#3a3d4a'} roughness={0.7} />
        </mesh>
        <mesh position={[0, 1.02, 0.11]}>
          <boxGeometry args={[0.44, 0.09, 0.06]} />
          <meshStandardMaterial color={color} roughness={0.5} metalness={0.15} />
        </mesh>
        {team === 'security' && (
          <mesh position={[0.13, 1.3, 0.14]}>
            <boxGeometry args={[0.07, 0.07, 0.015]} />
            <meshStandardMaterial color="#d9b45a" metalness={1} roughness={0.25} />
          </mesh>
        )}
        {team === 'thief' && (
          <mesh position={[-0.22, 1.0, 0.02]} rotation-z={0.1}>
            <boxGeometry args={[0.1, 0.24, 0.3]} />
            <meshStandardMaterial color="#2b2018" roughness={0.9} />
          </mesh>
        )}

        <group position={[0.265, 1.45, 0]} ref={armL}>
          <mesh castShadow position={[0, -0.17, 0]}>
            <boxGeometry args={[0.115, 0.35, 0.125]} />
            <meshStandardMaterial color={uniform} roughness={0.8} />
          </mesh>
          <group position={[0, -0.35, 0]} ref={elbowL}>
            <mesh castShadow position={[0, -0.16, 0]}>
              <boxGeometry args={[0.1, 0.32, 0.11]} />
              <meshStandardMaterial color={uniform} roughness={0.8} />
            </mesh>
            <mesh castShadow position={[0, -0.34, 0]}>
              <sphereGeometry args={[0.062, 10, 8]} />
              <meshStandardMaterial color={skin} roughness={0.75} />
            </mesh>
          </group>
        </group>
        <group position={[-0.265, 1.45, 0]} ref={armR}>
          <mesh castShadow position={[0, -0.17, 0]}>
            <boxGeometry args={[0.115, 0.35, 0.125]} />
            <meshStandardMaterial color={uniform} roughness={0.8} />
          </mesh>
          <group position={[0, -0.35, 0]} ref={elbowR}>
            <mesh castShadow position={[0, -0.16, 0]}>
              <boxGeometry args={[0.1, 0.32, 0.11]} />
              <meshStandardMaterial color={uniform} roughness={0.8} />
            </mesh>
            <mesh castShadow position={[0, -0.34, 0]}>
              <sphereGeometry args={[0.062, 10, 8]} />
              <meshStandardMaterial color={skin} roughness={0.75} />
            </mesh>
          </group>
        </group>

        <mesh position={[0, 1.55, 0]}>
          <cylinderGeometry args={[0.062, 0.07, 0.09, 10]} />
          <meshStandardMaterial color={skin} roughness={0.8} />
        </mesh>
        <mesh castShadow position={[0, 1.68, 0]}>
          <sphereGeometry args={[0.128, 16, 14]} />
          <meshStandardMaterial color={skin} roughness={0.72} />
        </mesh>
        {team === 'security' ? (
          <>
            <mesh position={[0, 1.775, 0]}>
              <cylinderGeometry args={[0.132, 0.135, 0.07, 14]} />
              <meshStandardMaterial color="#12182a" roughness={0.7} />
            </mesh>
            <mesh position={[0, 1.745, 0.12]} rotation-x={0.08}>
              <boxGeometry args={[0.24, 0.02, 0.14]} />
              <meshStandardMaterial color="#0d1220" roughness={0.6} />
            </mesh>
          </>
        ) : (
          <mesh position={[0, 1.745, -0.012]}>
            <sphereGeometry args={[0.132, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62]} />
            <meshStandardMaterial color="#17141a" roughness={0.9} />
          </mesh>
        )}
        <mesh position={[0.045, 1.7, 0.115]}>
          <sphereGeometry args={[0.017, 8, 8]} />
          <meshStandardMaterial color="#17161a" />
        </mesh>
        <mesh position={[-0.045, 1.7, 0.115]}>
          <sphereGeometry args={[0.017, 8, 8]} />
          <meshStandardMaterial color="#17161a" />
        </mesh>

        <sprite ref={susp} position={[0, 2.06, 0]} scale={[0.9, 0.075, 1]} visible={false}>
          <spriteMaterial color="#e8c14a" transparent depthTest={false} />
        </sprite>

        {showTag && (
          <sprite position={[0, 2.24, 0]} scale={[1.35, 0.38, 1]}>
            <spriteMaterial map={tag} transparent depthTest={false} />
          </sprite>
        )}
      </group>
    </group>
  )
}
