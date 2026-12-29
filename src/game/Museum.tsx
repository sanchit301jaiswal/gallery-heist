import * as THREE from 'three'
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
// @ts-ignore - shared plain-JS module used by both client and server
import { WALLS, ROOMS, PAINTINGS, BENCHES, PEDESTALS, ESCAPE } from '../../shared/world.js'
import {
  marbleTexture, woodTexture, plasterTexture, carpetTexture,
  ceilingTexture, artTexture, plaqueTexture
} from './textures'
import type { Quality } from './quality'

/* ---------------------------------------------------------------- helpers */
function useMats(q: Quality) {
  return useMemo(() => {
    const gold = new THREE.MeshStandardMaterial({ color: '#c9a227', metalness: 1, roughness: 0.3, envMapIntensity: 1.5 })
    const goldDark = new THREE.MeshStandardMaterial({ color: '#8c6f1e', metalness: 1, roughness: 0.42, envMapIntensity: 1.2 })
    const bronze = new THREE.MeshStandardMaterial({ color: '#8a6a3c', metalness: 0.95, roughness: 0.35, envMapIntensity: 1.2 })
    const wall = new THREE.MeshStandardMaterial({
      map: plasterTexture('#c2b197'), roughness: 0.94, metalness: 0.0, envMapIntensity: 0.25
    })
    const trim = new THREE.MeshStandardMaterial({ color: '#efe6d4', roughness: 0.6, metalness: 0.05 })
    const wood = new THREE.MeshStandardMaterial({ map: woodTexture('#4b2f1c'), roughness: 0.62, metalness: 0.08, envMapIntensity: 0.5 })
    const woodDark = new THREE.MeshStandardMaterial({ map: woodTexture('#33200f'), roughness: 0.55, metalness: 0.1 })
    const marbleLight = new THREE.MeshStandardMaterial({ map: marbleTexture('#f2ece1', '#8d8578', 3), roughness: 0.16, metalness: 0.05, envMapIntensity: 0.9 })
    const marbleWhite = new THREE.MeshStandardMaterial({ color: '#e9e2d6', roughness: 0.35, metalness: 0.02, envMapIntensity: 0.6 })
    const ceiling = new THREE.MeshStandardMaterial({ map: ceilingTexture(4), roughness: 0.9, metalness: 0.0 })
    const dark = new THREE.MeshStandardMaterial({ color: '#14100c', roughness: 0.95 })
    return { gold, goldDark, bronze, wall, trim, wood, woodDark, marbleLight, marbleWhite, ceiling, dark }
  }, [q.name])
}

function signTexture(title: string, sub: string) {
  const c = document.createElement('canvas')
  c.width = 512; c.height = 128
  const ctx = c.getContext('2d')!
  ctx.fillStyle = 'rgba(12,10,8,0.0)'
  ctx.fillRect(0, 0, 512, 128)
  ctx.textAlign = 'center'
  ctx.fillStyle = '#e9d8a8'
  ctx.font = '600 46px Georgia, serif'
  ctx.fillText(title.toUpperCase(), 256, 56)
  ctx.fillStyle = 'rgba(233,216,168,0.72)'
  ctx.font = 'italic 26px Georgia, serif'
  ctx.fillText(sub, 256, 94)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function labelSprite(text: string, color = '#e9d8a8', w = 512, h = 128) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const ctx = c.getContext('2d')!
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `700 ${Math.floor(h * 0.45)}px Inter, system-ui, sans-serif`
  ctx.fillStyle = color
  ctx.fillText(text, w / 2, h / 2)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/* ------------------------------------------------------------------ floor */
function FloorPiece({ rect, base }: { rect: number[], base: THREE.Texture }) {
  const [x1, z1, x2, z2] = rect
  const w = x2 - x1, d = z2 - z1
  const mat = useMemo(() => {
    const t = base.clone()
    t.needsUpdate = true
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(w / 2.4, d / 2.4)
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.19, metalness: 0.08, envMapIntensity: 1.15 })
  }, [base, w, d])
  return (
    <mesh rotation-x={-Math.PI / 2} position={[(x1 + x2) / 2, 0, (z1 + z2) / 2]} receiveShadow>
      <planeGeometry args={[w, d]} />
      <primitive object={mat} attach="material" />
    </mesh>
  )
}

function Carpet({ rect }: { rect: number[] }) {
  const [x1, z1, x2, z2] = rect
  const mat = useMemo(() => {
    const t = carpetTexture('#5b1d22').clone()
    t.needsUpdate = true
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(2, 3)
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, metalness: 0 })
  }, [])
  const w = (x2 - x1) * 0.44, d = (z2 - z1) * 0.5
  return (
    <mesh rotation-x={-Math.PI / 2} position={[(x1 + x2) / 2, 0.012, (z1 + z2) / 2]} receiveShadow>
      <planeGeometry args={[w, d]} />
      <primitive object={mat} attach="material" />
    </mesh>
  )
}

/* ------------------------------------------------------------------ walls */
function Walls({ mats, q }: { mats: ReturnType<typeof useMats>; q: Quality }) {
  return (
    <>
      {WALLS.map((w: any, i: number) => {
        const cw = w.maxX - w.minX, cd = w.maxZ - w.minZ
        const cx = (w.maxX + w.minX) / 2, cz = (w.maxZ + w.minZ) / 2
        const alongX = cw > cd
        const len = alongX ? cw : cd
        const pil: number[] = []
        const step = 4.2
        const n = Math.max(1, Math.floor(len / step))
        for (let k = 1; k < n; k++) pil.push(-len / 2 + (len / n) * k)
        return (
          <group key={i}>
            <mesh position={[cx, 3.5, cz]} castShadow receiveShadow>
              <boxGeometry args={[cw, 7, cd]} />
              <primitive object={mats.wall} attach="material" />
            </mesh>
            {/* wainscot */}
            <mesh position={[cx, 0.66, cz]} castShadow receiveShadow>
              <boxGeometry args={[cw + (alongX ? 0 : 0.1), 1.32, cd + (alongX ? 0.1 : 0)]} />
              <primitive object={mats.wood} attach="material" />
            </mesh>
            {/* dado rail */}
            <mesh position={[cx, 1.36, cz]}>
              <boxGeometry args={[cw + (alongX ? 0 : 0.14), 0.07, cd + (alongX ? 0.14 : 0)]} />
              <primitive object={mats.goldDark} attach="material" />
            </mesh>
            {/* cornice */}
            <mesh position={[cx, 6.62, cz]}>
              <boxGeometry args={[cw + (alongX ? 0 : 0.16), 0.4, cd + (alongX ? 0.16 : 0)]} />
              <primitive object={mats.trim} attach="material" />
            </mesh>
            {/* pilasters */}
            {pil.map((off, k) => (
              <mesh
                key={k}
                position={alongX ? [cx + off, 3.4, cz] : [cx, 3.4, cz + off]}
                castShadow
              >
                <boxGeometry args={alongX ? [0.42, 6.7, cd + 0.13] : [cw + 0.13, 6.7, 0.42]} />
                <primitive object={mats.trim} attach="material" />
              </mesh>
            ))}
          </group>
        )
      })}
    </>
  )
}

/* --------------------------------------------------------------- ceilings */
function Ceilings({ mats }: { mats: ReturnType<typeof useMats> }) {
  const rects = [
    [-9, -27, 9, -9], [-9, 9, 9, 27], [9, -9, 27, 9], [-27, -9, -9, 9]
  ]
  return (
    <>
      {rects.map((r, i) => {
        const [x1, z1, x2, z2] = r
        const w = x2 - x1, d = z2 - z1
        return (
          <group key={i}>
            <mesh rotation-x={Math.PI / 2} position={[(x1 + x2) / 2, 7, (z1 + z2) / 2]}>
              <planeGeometry args={[w, d]} />
              <meshStandardMaterial map={ceilingTexture(4)} roughness={0.92} />
            </mesh>
            {[0.25, 0.5, 0.75].map((f, k) => (
              <mesh key={k} position={[(x1 + x2) / 2, 6.85, z1 + d * f]}>
                <boxGeometry args={[w, 0.3, 0.26]} />
                <primitive object={mats.trim} attach="material" />
              </mesh>
            ))}
          </group>
        )
      })}
    </>
  )
}

/* ----------------------------------------------------------------- atrium */
function Atrium({ mats, q }: { mats: ReturnType<typeof useMats>; q: Quality }) {
  const dome = useRef<THREE.Mesh>(null)
  const cols = [[-7.7, -7.7], [7.7, -7.7], [-7.7, 7.7], [7.7, 7.7]]
  return (
    <group>
      {cols.map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position-y={0.16} castShadow receiveShadow>
            <boxGeometry args={[1.15, 0.32, 1.15]} />
            <primitive object={mats.marbleWhite} attach="material" />
          </mesh>
          <mesh position-y={3.4} castShadow>
            <cylinderGeometry args={[0.38, 0.42, 6.4, 16]} />
            <primitive object={mats.marbleWhite} attach="material" />
          </mesh>
          <mesh position-y={6.72} castShadow>
            <boxGeometry args={[1.0, 0.3, 1.0]} />
            <primitive object={mats.trim} attach="material" />
          </mesh>
          <mesh position-y={6.9}>
            <cylinderGeometry args={[0.52, 0.4, 0.2, 16]} />
            <primitive object={mats.goldDark} attach="material" />
          </mesh>
        </group>
      ))}

      {q.dome && (
        <mesh ref={dome} position={[0, 7, 0]} scale={[1, 0.42, 1]}>
          <sphereGeometry args={[9, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#efe7d6" roughness={0.9} side={THREE.BackSide} />
        </mesh>
      )}
      {q.dome && (
        <>
          <mesh position={[0, 7 + 3.78 * 0.42, 0]} rotation-x={Math.PI / 2}>
            <circleGeometry args={[2.1, 32]} />
            <meshBasicMaterial color="#fff6e2" />
          </mesh>
          <mesh position={[0, 10.2, 0]} rotation-x={Math.PI / 2}>
            <circleGeometry args={[2.4, 32]} />
            <meshBasicMaterial color="#fff3d8" transparent opacity={0.35} />
          </mesh>
        </>
      )}

      {/* floor inlay */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.008, 0]}>
        <ringGeometry args={[3.86, 4.02, 72]} />
        <meshStandardMaterial color="#5c5040" roughness={0.3} metalness={0.25} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.006, 0]}>
        <ringGeometry args={[5.55, 5.68, 72]} />
        <meshStandardMaterial color="#a9976f" roughness={0.32} metalness={0.45} />
      </mesh>
      {[0, 1, 2, 3].map(i => (
        <mesh key={i} rotation-x={-Math.PI / 2} rotation-z={(i * Math.PI) / 2} position={[0, 0.007, 0]}>
          <planeGeometry args={[0.1, 11.2]} />
          <meshStandardMaterial color="#a9976f" roughness={0.35} metalness={0.4} />
        </mesh>
      ))}

      {/* central sculpture */}
      <group position={[0, 0, 0]}>
        <mesh position-y={0.55} castShadow receiveShadow>
          <boxGeometry args={[2.2, 1.1, 2.2]} />
          <primitive object={mats.marbleLight} attach="material" />
        </mesh>
        <mesh position-y={1.14}>
          <boxGeometry args={[2.4, 0.09, 2.4]} />
          <primitive object={mats.goldDark} attach="material" />
        </mesh>
        <mesh position-y={2.1} castShadow rotation-x={0.3}>
          <torusKnotGeometry args={[0.55, 0.16, 128, 20, 2, 3]} />
          <primitive object={mats.bronze} attach="material" />
        </mesh>
      </group>
    </group>
  )
}

/* -------------------------------------------------------------- paintings */
function Painting({
  p, state, exposed, playerPos
}: { p: any; state: string; exposed: boolean; playerPos: React.MutableRefObject<{ x: number; z: number }> }) {
  const forgeryTag = useMemo(() => labelSprite('FORGERY', '#ff5b5b'), [])
  const nearRef = useRef(0)
  const [w, h] = p.size
  const tex = useMemo(() => artTexture(p.seed, 512, Math.max(256, Math.round((512 * h) / w))), [p.seed, w, h])
  const plaque = useMemo(() => plaqueTexture(p.title, p.artist), [p.title, p.artist])
  const frameMat = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#c9a227', metalness: 1, roughness: 0.28, envMapIntensity: 1.6,
    emissive: new THREE.Color('#ffcf6b'), emissiveIntensity: 0
  }), [])
  const canvasMat = useMemo(() => new THREE.MeshStandardMaterial({
    map: tex, roughness: 0.62, metalness: 0.02, envMapIntensity: 0.35
  }), [tex])
  const ref = useRef<THREE.Group>(null)
  useFrame((s) => {
    const t = s.clock.elapsedTime
    const d = Math.hypot(playerPos.current.x - p.pos[0], playerPos.current.z - p.pos[2])
    const near = d < 4.2
    frameMat.emissiveIntensity = near ? 0.3 + Math.sin(t * 4) * 0.14 : 0
    canvasMat.color.setScalar(state === 'fake' ? 0.88 : 1)
  })

  return (
    <group position={[p.pos[0], p.pos[1], p.pos[2]]} rotation-y={p.rotY}>
      {/* frame */}
      <mesh castShadow position-z={0.02}>
        <boxGeometry args={[w + 0.34, h + 0.34, 0.14]} />
        <primitive object={frameMat} attach="material" />
      </mesh>
      <mesh position-z={0.1}>
        <boxGeometry args={[w + 0.12, h + 0.12, 0.02]} />
        <meshStandardMaterial color="#8a6b22" metalness={0.9} roughness={0.4} />
      </mesh>
      {/* art or empty frame */}
      {state === 'stolen' ? (
        <mesh position-z={0.115}>
          <planeGeometry args={[w, h]} />
          <meshStandardMaterial color="#15110d" roughness={0.95} />
        </mesh>
      ) : (
        <mesh position-z={0.118}>
          <planeGeometry args={[w, h]} />
          <primitive object={canvasMat} attach="material" />
        </mesh>
      )}
      {state === 'fake' && exposed && (
        <mesh position-z={0.126}>
          <planeGeometry args={[w, h]} />
          <meshBasicMaterial color="#ff2d2d" transparent opacity={0.16} />
        </mesh>
      )}
      {/* plaque */}
      <mesh position={[0, -h / 2 - 0.34, 0.09]}>
        <planeGeometry args={[0.62, 0.23]} />
        <meshStandardMaterial map={plaque} roughness={0.5} metalness={0.3} />
      </mesh>
      {/* picture light */}
      <mesh position={[0, h / 2 + 0.34, 0.22]} rotation-x={0.35}>
        <cylinderGeometry args={[0.05, 0.05, 0.5, 10]} />
        <meshStandardMaterial color="#c9a227" metalness={1} roughness={0.3} />
      </mesh>
      <mesh position={[0, h / 2 + 0.26, 0.3]}>
        <sphereGeometry args={[0.045, 8, 8]} />
        <meshBasicMaterial color="#ffe6b0" />
      </mesh>
      {state === 'fake' && exposed && (
        <sprite position={[0, h / 2 + 0.62, 0.2]} scale={[0.9, 0.24, 1]}>
          <spriteMaterial map={forgeryTag} transparent depthTest={false} />
        </sprite>
      )}
    </group>
  )
}

/* ----------------------------------------------------------------- props */
function Bench({ b, mats }: { b: any; mats: ReturnType<typeof useMats> }) {
  return (
    <group position={[b.pos[0], 0, b.pos[1]]} rotation-y={b.rotY}>
      <mesh position-y={0.92} castShadow receiveShadow>
        <boxGeometry args={[1.9, 0.1, 1.05]} />
        <primitive object={mats.woodDark} attach="material" />
      </mesh>
      {[[-0.8, -0.42], [0.8, -0.42], [-0.8, 0.42], [0.8, 0.42]].map(([x, z], i) => (
        <mesh key={i} position={[x, 0.45, z]} castShadow>
          <boxGeometry args={[0.1, 0.9, 0.1]} />
          <primitive object={mats.wood} attach="material" />
        </mesh>
      ))}
      <mesh position={[0, 0.99, 0]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[1.5, 0.8]} />
        <meshStandardMaterial color="#efe7d2" roughness={0.9} />
      </mesh>
      <mesh position={[-0.55, 1.14, 0]} rotation-z={0.1}>
        <cylinderGeometry args={[0.02, 0.02, 0.3, 6]} />
        <meshStandardMaterial color="#8a7a5a" metalness={0.8} roughness={0.4} />
      </mesh>
      <mesh position={[0.45, 1.08, 0.1]}>
        <sphereGeometry args={[0.09, 10, 8]} />
        <meshStandardMaterial color="#2a2a2a" roughness={0.6} />
      </mesh>
      <pointLight position={[0, 1.6, 0]} intensity={0.5} distance={3.4} color="#ffd9a0" />
    </group>
  )
}

function Pedestal({ p, mats }: { p: any; mats: ReturnType<typeof useMats> }) {
  const [w, d] = p.size
  const grand = p.kind === 'grand'
  if (grand) return null
  return (
    <group position={[p.pos[0], 0, p.pos[1]]}>
      <mesh position-y={0.55} castShadow receiveShadow>
        <boxGeometry args={[w, 1.1, d]} />
        <primitive object={mats.marbleWhite} attach="material" />
      </mesh>
      <mesh position-y={1.13}>
        <boxGeometry args={[w + 0.1, 0.07, d + 0.1]} />
        <primitive object={mats.goldDark} attach="material" />
      </mesh>
      {/* bust */}
      <mesh position-y={1.42} castShadow>
        <boxGeometry args={[w * 0.62, 0.5, d * 0.42]} />
        <primitive object={mats.marbleWhite} attach="material" />
      </mesh>
      <mesh position-y={1.83} castShadow>
        <sphereGeometry args={[0.19, 16, 14]} />
        <primitive object={mats.marbleWhite} attach="material" />
      </mesh>
      <mesh position-y={1.68}>
        <cylinderGeometry args={[0.075, 0.09, 0.16, 10]} />
        <primitive object={mats.marbleWhite} attach="material" />
      </mesh>
    </group>
  )
}

function SecurityCam({ pos, rotY, mats }: { pos: [number, number, number]; rotY: number; mats: ReturnType<typeof useMats> }) {
  const g = useRef<THREE.Group>(null)
  const led = useRef<THREE.Mesh>(null)
  useFrame((s) => {
    const t = s.clock.elapsedTime
    if (g.current) g.current.rotation.y = rotY + Math.sin(t * 0.32 + pos[0]) * 0.55
    if (led.current) {
      const on = Math.sin(t * 3 + pos[1]) > 0.4
      ;(led.current.material as THREE.MeshBasicMaterial).color.setRGB(on ? 1 : 0.15, on ? 0.15 : 0.02, on ? 0.15 : 0.02)
    }
  })
  return (
    <group position={pos}>
      <mesh position={[0, 0.22, 0]}>
        <boxGeometry args={[0.12, 0.44, 0.12]} />
        <primitive object={mats.dark} attach="material" />
      </mesh>
      <group ref={g} position={[0, -0.02, 0]}>
        <mesh castShadow rotation-x={0.45}>
          <boxGeometry args={[0.2, 0.18, 0.42]} />
          <primitive object={mats.dark} attach="material" />
        </mesh>
        <mesh position={[0, -0.06, 0.22]} rotation-x={Math.PI / 2 + 0.45}>
          <cylinderGeometry args={[0.07, 0.08, 0.08, 12]} />
          <meshStandardMaterial color="#05070a" metalness={0.9} roughness={0.15} />
        </mesh>
        <mesh ref={led} position={[0.08, 0.06, 0.16]}>
          <sphereGeometry args={[0.022, 8, 8]} />
          <meshBasicMaterial color="#ff2020" />
        </mesh>
      </group>
    </group>
  )
}

function Dust() {
  const pts = useMemo(() => {
    const n = 420
    const pos = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 52
      pos[i * 3 + 1] = Math.random() * 6.5 + 0.3
      pos[i * 3 + 2] = (Math.random() - 0.5) * 52
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    return g
  }, [])
  const ref = useRef<THREE.Points>(null)
  useFrame((s) => {
    if (ref.current) ref.current.rotation.y = s.clock.elapsedTime * 0.008
  })
  return (
    <points ref={ref} geometry={pts}>
      <pointsMaterial size={0.045} color="#ffe9c4" transparent opacity={0.5} depthWrite={false} sizeAttenuation />
    </points>
  )
}

function EscapeZone() {
  const ref = useRef<THREE.Mesh>(null)
  useFrame((s) => {
    const t = s.clock.elapsedTime
    if (ref.current) {
      const m = ref.current.material as THREE.MeshBasicMaterial
      m.opacity = 0.25 + Math.sin(t * 2) * 0.1
    }
  })
  return (
    <group position={[ESCAPE.x, 0.02, ESCAPE.z]}>
      <mesh ref={ref} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[ESCAPE.r - 0.35, ESCAPE.r, 48]} />
        <meshBasicMaterial color="#38d9c0" transparent opacity={0.3} depthWrite={false} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2}>
        <circleGeometry args={[ESCAPE.r - 0.35, 40]} />
        <meshBasicMaterial color="#1c6f66" transparent opacity={0.12} depthWrite={false} />
      </mesh>
      <sprite position={[0, 2.2, 0]} scale={[2.6, 0.7, 1]}>
        <spriteMaterial map={useMemo(() => labelSprite('EXIT', '#6ef2d8'), [])} transparent depthTest={false} />
      </sprite>
    </group>
  )
}

/* ---------------------------------------------------------------- museum */
export function Museum({
  q, paintings, myTeam, playerPos
}: {
  q: Quality
  paintings: { id: string; state: string; exposed: boolean }[]
  myTeam: 'thief' | 'security' | null
  playerPos: React.MutableRefObject<{ x: number; z: number }>
}) {
  const mats = useMats(q)
  const base = useMemo(() => marbleTexture('#d8cdb8', '#6a6150', 5), [])
  const stateOf = useMemo(() => {
    const m = new Map<string, { state: string; exposed: boolean }>()
    for (const p of paintings) m.set(p.id, p)
    return m
  }, [paintings])

  const camSpots: { pos: [number, number, number]; rot: number }[] = [
    { pos: [-8.4, 5.2, -8.4], rot: Math.PI * 0.75 },
    { pos: [8.4, 5.2, -8.4], rot: -Math.PI * 0.75 },
    { pos: [-8.4, 5.2, 8.4], rot: Math.PI * 0.25 },
    { pos: [8.4, 5.2, 8.4], rot: -Math.PI * 0.25 },
    { pos: [0, 5.2, -26.2], rot: 0 },
    { pos: [0, 5.2, 26.2], rot: Math.PI },
    { pos: [26.2, 5.2, 0], rot: -Math.PI / 2 },
    { pos: [-26.2, 5.2, 0], rot: Math.PI / 2 }
  ]

  const signs = [
    { pos: [0, 4.6, -8.55] as [number, number, number], rot: 0, t: 'North Gallery', s: 'The Old Masters' },
    { pos: [0, 4.6, 8.55] as [number, number, number], rot: Math.PI, t: 'South Gallery', s: 'Modern Works' },
    { pos: [8.55, 4.6, 0] as [number, number, number], rot: -Math.PI / 2, t: 'East Gallery', s: 'Sculpture Court' },
    { pos: [-8.55, 4.6, 0] as [number, number, number], rot: Math.PI / 2, t: 'West Gallery', s: 'Antiquities' }
  ]

  return (
    <group>
      {ROOMS.map((r: any) => <FloorPiece key={r.id} rect={r.rect} base={base} />)}
      {ROOMS.filter((r: any) => r.id !== 'atrium').map((r: any) => <Carpet key={r.id} rect={r.rect} />)}
      <Walls mats={mats} q={q} />
      <Ceilings mats={mats} />
      <Atrium mats={mats} q={q} />

      {PAINTINGS.map((p: any) => {
        const st = stateOf.get(p.id)
        return <Painting key={p.id} p={p} state={st?.state || 'original'} exposed={!!st?.exposed} playerPos={playerPos} />
      })}

      {BENCHES.map((b: any) => <Bench key={b.id} b={b} mats={mats} />)}
      {PEDESTALS.map((p: any) => <Pedestal key={p.id} p={p} mats={mats} />)}
      {camSpots.map((c, i) => <SecurityCam key={i} pos={c.pos} rotY={c.rot} mats={mats} />)}

      {signs.map((s, i) => (
        <sprite key={i} position={s.pos} scale={[3.4, 0.85, 1]}>
          <spriteMaterial map={signTexture(s.t, s.s)} transparent depthWrite={false} />
        </sprite>
      ))}

      {myTeam === 'thief' && <EscapeZone />}
      {q.dust && <Dust />}
    </group>
  )
}
