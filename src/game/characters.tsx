import * as THREE from 'three'
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Actor, policeSpec, npcSpec, type ActorMode, type ActorState } from '../scene/characters'

export interface Motion {
  moving: boolean
  run: boolean
  detained: boolean
  suspicion: number
  carrying?: boolean
  /** what the body is doing: the blend verbs live here */
  posture?: 'stand' | 'stroll' | 'sit' | 'stare'
  /** 0..1 through a jump arc, 0 when the feet are down */
  jump?: number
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

function hashName(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return Math.abs(h) % 100000
}

const WALK_SPEED = 2.3
const STROLL_SPEED = 1.35
const RUN_SPEED = 4.9

/**
 * Thin adapter between the game's player/NPC model and the character module.
 * The module owns the rig, the faces and the animation state machine; this file
 * only translates our motion flags into its state and keeps the name tag and the
 * contact blob that the game already draws under every body.
 */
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
  const state = useRef<ActorState>({ mode: 'idle', speed: 0, turn: 0 })
  const body = useRef<THREE.Group>(null)

  useFrame(() => {
    const m = motion.current
    const s = state.current
    const p = m.posture || 'stand'
    let mode: ActorMode
    if (m.detained) mode = 'arrest'
    else if (m.carrying) mode = 'carry'
    // the rig ships five modes; sitting and studying the art read as still and
    // slow-walking, which is what a visitor looks like anyway
    else mode = m.moving ? (m.run ? 'run' : 'walk') : 'idle'
    s.mode = mode
    const speed = p === 'stroll' ? STROLL_SPEED : m.run ? RUN_SPEED : WALK_SPEED
    s.speed = m.moving && p !== 'sit' ? speed : 0
    s.turn = 0
    // a jump lifts the whole body and brings it back down; the contact shadow
    // stays on the floor, which is what makes the hop read from across a room
    const j = Math.max(0, Math.min(1, m.jump || 0))
    if (body.current) body.current.position.y = j > 0 ? Math.sin(j * Math.PI) * 0.62 : 0
  })

  const seed = useMemo(() => hashName(name || variant?.shirt || 'visitor'), [name, variant?.shirt])
  const spec = useMemo(() => {
    const h = 1.78 * scale
    // the guard wears the uniform; visitors get ordinary clothes from their own
    // seed, so the same person looks the same on every client and every run
    if (variant && !name) return npcSpec(seed, h)
    if (team === 'security') return policeSpec(seed, h)
    return {
      role: 'thief' as const,
      palette: {
        primary: variant?.shirt || color,
        secondary: variant?.trousers,
        accent: variant?.accent || color,
      },
      seed,
      height: h,
    }
  }, [variant, name, team, color, seed, scale])

  const tag = useMemo(() => (showTag && name ? tagTexture(name, color) : null), [showTag, name, color])
  const blob = useMemo(shadowTexture, [])
  const top = 1.78 * scale

  return (
    <group>
      <group ref={body}>
        <Actor spec={spec} state={state} />
      </group>
      <mesh position={[0, 0.015, 0]} rotation-x={-Math.PI / 2} renderOrder={1}>
        <planeGeometry args={[1.15 * scale, 1.15 * scale]} />
        <meshBasicMaterial map={blob} transparent depthWrite={false} opacity={0.55} />
      </mesh>
      {tag && (
        <sprite position={[0, top + 0.34, 0]} scale={[1.16, 0.33, 1]}>
          <spriteMaterial map={tag} transparent depthTest={false} depthWrite={false} />
        </sprite>
      )}
    </group>
  )
}
