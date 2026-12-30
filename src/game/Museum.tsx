import * as THREE from 'three'
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
// @ts-ignore - shared plain-JS module used by both client and server
import { WALLS, ROOMS, PAINTINGS, BENCHES, PEDESTALS, CELL } from '../../shared/world.js'
import {
  marbleTexture, woodTexture, plasterTexture, carpetTexture,
  ceilingTexture, artTexture, plaqueTexture, contactShadowTexture,
  brickTexture, terrazzoTexture, brushworkTexture
} from './textures'
import type { Quality } from './quality'

/* ---------------------------------------------------------------- helpers */
function useMats(q: Quality) {
  return useMemo(() => {
    const gold = new THREE.MeshStandardMaterial({ color: '#d8c07a', metalness: 1, roughness: 0.28, envMapIntensity: 1.6 })
    const goldDark = new THREE.MeshStandardMaterial({ color: '#c2ab72', metalness: 0.95, roughness: 0.4, envMapIntensity: 1.2 })
    const bronze = new THREE.MeshStandardMaterial({ color: '#8a6a3c', metalness: 0.95, roughness: 0.35, envMapIntensity: 1.2 })
    const wall = new THREE.MeshStandardMaterial({
      map: (() => { const t = marbleTexture('#f4efe4', '#ddd4c2', 3).clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); return t })(), roughness: 0.55, metalness: 0.03, envMapIntensity: 0.6
    })
    const trim = new THREE.MeshStandardMaterial({ color: '#efe8da', roughness: 0.5, metalness: 0.05, envMapIntensity: 0.55 })
    const wood = new THREE.MeshStandardMaterial({ color: '#a97a4c', roughness: 0.68, metalness: 0.05, envMapIntensity: 0.35 })
    const woodDark = new THREE.MeshStandardMaterial({ map: woodTexture('#33200f'), roughness: 0.55, metalness: 0.1 })
    const marbleLight = new THREE.MeshStandardMaterial({ map: marbleTexture('#f6f1e6', '#d9d0bd', 3), roughness: 0.3, metalness: 0.04, envMapIntensity: 0.8 })
    const marbleWhite = new THREE.MeshStandardMaterial({ color: '#fbf7ee', roughness: 0.28, metalness: 0.02, envMapIntensity: 0.85 })
    const ceiling = new THREE.MeshStandardMaterial({ map: ceilingTexture(4), color: '#f2ece0', roughness: 0.8, metalness: 0.0 })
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

/* -------------------------------------------------------- contact shadows */
function Contact({ x, z, size = 2, opacity = 0.6 }: { x: number; z: number; size?: number; opacity?: number }) {
  const tex = useMemo(() => contactShadowTexture(), [])
  return (
    <mesh rotation-x={-Math.PI / 2} position={[x, 0.016, z]}>
      <planeGeometry args={[size, size]} />
      <meshBasicMaterial map={tex} transparent depthWrite={false} opacity={opacity} />
    </mesh>
  )
}

/* ------------------------------------------------------------------ floor */
function FloorPiece({ rect, base }: { rect: number[], base: THREE.Texture }) {
  const [x1, z1, x2, z2] = rect
  const w = x2 - x1, d = z2 - z1
  const mat = useMemo(() => {
    const t = base.clone()
    t.needsUpdate = true
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(w / 6, d / 6)
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.42, metalness: 0.04, envMapIntensity: 0.55 })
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
    const t = carpetTexture('#8d6a6e').clone()
    t.needsUpdate = true
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(2, 3)
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, metalness: 0 })
  }, [])
  const w = (x2 - x1) * 0.3, d = (z2 - z1) * 0.34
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
            <mesh position={[cx, 0.5, cz]} castShadow receiveShadow>
              <boxGeometry args={[cw + (alongX ? 0 : 0.07), 1.0, cd + (alongX ? 0.07 : 0)]} />
              <primitive object={mats.marbleLight} attach="material" />
            </mesh>
            {/* dado rail */}
            <mesh position={[cx, 1.02, cz]}>
              <boxGeometry args={[cw + (alongX ? 0 : 0.11), 0.05, cd + (alongX ? 0.11 : 0)]} />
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
          <Contact x={0} z={0} size={2.6} opacity={0.5} />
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

      {q.dome && <GlazedVault />}
      {q.dome && <LightShafts />}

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

      {/* the holding cell: a barred box at the north end */}
      <group position={[CELL.x, 0, CELL.z]}>
        <Contact x={0} z={0} size={6.4} opacity={0.4} />
        <mesh position-y={0.02} receiveShadow>
          <boxGeometry args={[6.2, 0.04, 6.2]} />
          <primitive object={mats.marbleLight} attach="material" />
        </mesh>
        {[-3, -1.5, 0, 1.5, 3].map((bx, i) => (
          <mesh key={'b' + i} position={[bx, 1.6, -3]} castShadow>
            <cylinderGeometry args={[0.06, 0.06, 3.2, 8]} />
            <primitive object={mats.bronze} attach="material" />
          </mesh>
        ))}
        <mesh position={[0, 3.2, -3]} castShadow>
          <boxGeometry args={[6.2, 0.18, 0.18]} />
          <primitive object={mats.bronze} attach="material" />
        </mesh>
        {[[-3, -3], [3, -3], [-3, 3], [3, 3]].map(([bx, bz], i) => (
          <mesh key={'p' + i} position={[bx, 1.6, bz]} castShadow>
            <cylinderGeometry args={[0.09, 0.09, 3.2, 10]} />
            <primitive object={mats.bronze} attach="material" />
          </mesh>
        ))}
      </group>

      {/* the glass pyramid: the room's centrepiece, lit from inside */}
      <group position={[0, 0, 0]}>
        <Contact x={0} z={0} size={5.2} opacity={0.45} />
        <mesh position-y={0.3} castShadow receiveShadow>
          <boxGeometry args={[3.2, 0.6, 3.2]} />
          <primitive object={mats.marbleLight} attach="material" />
        </mesh>
        <mesh position-y={0.63}>
          <boxGeometry args={[3.34, 0.06, 3.34]} />
          <primitive object={mats.goldDark} attach="material" />
        </mesh>
        {/* the bronze knot stands on a stem: floating it read as a bug */}
        <mesh position-y={0.98} castShadow receiveShadow>
          <cylinderGeometry args={[0.16, 0.22, 0.66, 16]} />
          <primitive object={mats.marbleLight} attach="material" />
        </mesh>
        <mesh position-y={1.62} castShadow rotation-x={0.3} rotation-z={0.4}>
          <torusKnotGeometry args={[0.52, 0.15, 128, 20, 2, 3]} />
          <primitive object={mats.bronze} attach="material" />
        </mesh>
      </group>
    </group>
  )
}

/* -------------------------------------------------------------- paintings */
function Painting({
  p, state, exposed, seen, playerPos
}: { p: any; state: string; exposed: boolean; seen: boolean; playerPos: React.MutableRefObject<{ x: number; z: number }> }) {
  const forgeryTag = useMemo(() => labelSprite('FORGERY', '#ff5b5b'), [])
  const nearRef = useRef(0)
  const [w, h] = p.size
  const tex = useMemo(() => artTexture(p.seed, 512, Math.max(256, Math.round((512 * h) / w))), [p.seed, w, h])
  const brush = useMemo(() => brushworkTexture(p.seed), [p.seed])
  const plaque = useMemo(() => plaqueTexture(p.title, p.artist), [p.title, p.artist])
  const frameMat = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#c9a227', metalness: 1, roughness: 0.28, envMapIntensity: 1.6,
    emissive: new THREE.Color('#ffcf6b'), emissiveIntensity: 0
  }), [])
  const canvasMat = useMemo(() => new THREE.MeshStandardMaterial({
    map: tex, roughness: 0.62, metalness: 0.02, envMapIntensity: 0.35
  }), [tex])
  // the brushwork only reads from a metre or two away, so it is a plain
  // overlay whose opacity follows the distance
  const brushMat = useMemo(() => new THREE.MeshBasicMaterial({
    map: brush, transparent: true, opacity: 0, depthWrite: false
  }), [brush])
  const ref = useRef<THREE.Group>(null)
  useFrame((s) => {
    const t = s.clock.elapsedTime
    const d = Math.hypot(playerPos.current.x - p.pos[0], playerPos.current.z - p.pos[2])
    const near = d < 4.2
    frameMat.emissiveIntensity = near ? 0.3 + Math.sin(t * 4) * 0.14 : 0
    canvasMat.color.setScalar(state === 'fake' ? 0.88 : 1)
    // a forgery's brushwork is rough up close: the closer you stand, the more
    // the strokes and the flat patches give it away
    brushMat.opacity = state === 'fake' ? Math.max(0, Math.min(1, (2.8 - d) / 1.6)) * 0.6 : 0
  })

  return (
    <group position={[p.pos[0], p.pos[1], p.pos[2]]} rotation-y={p.rotY}>
      {/* a heavy gilt frame in three steps: outer moulding, a lit bevel, and
          the pale inner slip that sits against the canvas */}
      <mesh castShadow position-z={0.0}>
        <boxGeometry args={[w + 0.52, h + 0.52, 0.2]} />
        <primitive object={frameMat} attach="material" />
      </mesh>
      <mesh position-z={0.1} castShadow>
        <boxGeometry args={[w + 0.34, h + 0.34, 0.12]} />
        <meshStandardMaterial color="#e6c778" metalness={1} roughness={0.3} envMapIntensity={1.5} />
      </mesh>
      <mesh position-z={0.155}>
        <boxGeometry args={[w + 0.18, h + 0.18, 0.05]} />
        <meshStandardMaterial color="#f4e4b4" metalness={0.85} roughness={0.42} envMapIntensity={1.2} />
      </mesh>
      <mesh position-z={0.175}>
        <boxGeometry args={[w + 0.06, h + 0.06, 0.02]} />
        <meshStandardMaterial color="#5b4318" metalness={0.7} roughness={0.55} />
      </mesh>
      {/* art, or a bare frame: a cut canvas leaves the wall empty, which is the
          loudest clue in the game */}
      {state === 'stolen' || state === 'cut' ? (
        <mesh position-z={0.19}>
          <planeGeometry args={[w, h]} />
          <meshStandardMaterial color="#15110d" roughness={0.95} />
        </mesh>
      ) : (
        <mesh position-z={0.19}>
          <planeGeometry args={[w, h]} />
          <primitive object={canvasMat} attach="material" />
        </mesh>
      )}
      {state === 'fake' && (
        <mesh position-z={0.192}>
          <planeGeometry args={[w, h]} />
          <primitive object={brushMat} attach="material" />
        </mesh>
      )}
      {state === 'fake' && exposed && (
        <mesh position-z={0.196}>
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
      {state === 'fake' && seen && (
        <sprite position={[0, h / 2 + 0.62, 0.2]} scale={[0.9, 0.24, 1]}>
          <spriteMaterial map={forgeryTag} transparent depthTest={false} />
        </sprite>
      )}
    </group>
  )
}

/* ------------------------------------------------------- glazed barrel vault */
function GlazedVault() {
  const N = 10
  const R = 9.4
  const FLAT = 0.52
  const LEN = 18.4
  const spring = 7
  const glass = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#eaf3f7', roughness: 0.12, metalness: 0.05, transparent: true, opacity: 0.28,
    side: THREE.DoubleSide, envMapIntensity: 1.2
  }), [])
  const rib = useMemo(() => new THREE.MeshStandardMaterial({ color: '#7d6142', metalness: 0.6, roughness: 0.45 }), [])
  const stone = useMemo(() => new THREE.MeshStandardMaterial({ color: '#c3a276', roughness: 0.75 }), [])

  const pts = Array.from({ length: N + 1 }, (_, i) => {
    const a = -Math.PI / 2 + (Math.PI * i) / N
    return [R * Math.sin(a), spring + R * Math.cos(a) * FLAT] as [number, number]
  })

  return (
    <group>
      {/* glazing panes */}
      {pts.slice(0, -1).map((p0, i) => {
        const p1 = pts[i + 1]
        const dx = p1[0] - p0[0], dy = p1[1] - p0[1]
        const len = Math.hypot(dx, dy)
        const ang = Math.atan2(dy, dx)
        const mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2
        return (
          <mesh key={'p' + i} position={[mx, my, 0]} rotation-z={ang}>
            <boxGeometry args={[len, 0.05, LEN]} />
            <primitive object={glass} attach="material" />
          </mesh>
        )
      })}
      {/* longitudinal ribs */}
      {pts.map((p, i) => (
        <mesh key={'r' + i} position={[p[0], p[1], 0]}>
          <boxGeometry args={[0.13, 0.13, LEN]} />
          <primitive object={rib} attach="material" />
        </mesh>
      ))}
      {/* transverse trusses */}
      {[-6.4, 0, 6.4].map((z, k) => (
        <group key={'t' + k} position={[0, 0, z]}>
          {pts.slice(0, -1).map((p0, i) => {
            const p1 = pts[i + 1]
            const dx = p1[0] - p0[0], dy = p1[1] - p0[1]
            const len = Math.hypot(dx, dy)
            const ang = Math.atan2(dy, dx)
            return (
              <mesh key={i} position={[(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, 0]} rotation-z={ang}>
                <boxGeometry args={[len, 0.16, 0.2]} />
                <primitive object={stone} attach="material" />
              </mesh>
            )
          })}
        </group>
      ))}
      {/* the sky the glass is letting in */}
      <mesh position={[0, spring + R * FLAT + 0.6, 0]} rotation-x={Math.PI / 2}>
        <planeGeometry args={[19, 19]} />
        <meshBasicMaterial color="#eef7ff" />
      </mesh>
    </group>
  )
}

/* ----------------------------------------------------------- light shafts */
function LightShafts() {
  const mat = useMemo(() => new THREE.MeshBasicMaterial({
    color: '#fff4d6', transparent: true, opacity: 0.075,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
  }), [])
  const shafts = [
    { x: -4.6, z: -4.2, w: 2.4, tilt: 0.16 },
    { x: 4.4, z: -3.4, w: 2.8, tilt: -0.14 },
    { x: 0.4, z: 2.6, w: 3.2, tilt: 0.06 },
    { x: -3.2, z: 5.4, w: 2.2, tilt: -0.1 },
    { x: 5.2, z: 4.8, w: 2.0, tilt: 0.12 }
  ]
  return (
    <group>
      {shafts.map((s, i) => (
        <mesh key={i} position={[s.x, 3.6, s.z]} rotation-z={s.tilt} rotation-y={i * 0.7}>
          <planeGeometry args={[s.w, 7.2]} />
          <primitive object={mat} attach="material" />
        </mesh>
      ))}
    </group>
  )
}

/* ---------------------------------------------------------------- arcade */
function Arcade({ axis, fixed, from, to, facing, mats }: {
  axis: 'x' | 'z'; fixed: number; from: number; to: number; facing: 1 | -1
  mats: ReturnType<typeof useMats>
}) {
  const span = to - from
  const bays = Math.max(2, Math.round(span / 3.6))
  const step = span / bays
  const springY = 4.35
  const radius = step / 2 - 0.12
  const depth = 0.34
  const items: JSX.Element[] = []
  const recess = useMemo(() => new THREE.MeshStandardMaterial({ color: '#5d3f2c', roughness: 0.95 }), [])
  for (let i = 0; i <= bays; i++) {
    const p = from + i * step
    const pos: [number, number, number] = axis === 'z' ? [fixed + facing * depth * 0.5, 3.2, p] : [p, 3.2, fixed + facing * depth * 0.5]
    items.push(
      <group key={'pier' + i} position={pos}>
        <mesh castShadow>
          <boxGeometry args={axis === 'z' ? [depth, 3.2, 0.46] : [0.46, 3.2, depth]} />
          <primitive object={mats.trim} attach="material" />
        </mesh>
        {/* capital */}
        <mesh position={[0, 1.72, 0]}>
          <boxGeometry args={axis === 'z' ? [depth + 0.12, 0.16, 0.62] : [0.62, 0.16, depth + 0.12]} />
          <primitive object={mats.marbleLight} attach="material" />
        </mesh>
      </group>
    )
  }
  for (let i = 0; i < bays; i++) {
    const mid = from + (i + 0.5) * step
    // a dark recess behind each bay so the arch reads as an opening, not a decal
    items.push(
      <mesh
        key={'rec' + i}
        position={axis === 'z'
          ? [fixed + facing * 0.03, springY - 0.85, mid]
          : [mid, springY - 0.85, fixed + facing * 0.03]}
        rotation={axis === 'z' ? [0, facing > 0 ? Math.PI / 2 : -Math.PI / 2, 0] : [0, facing > 0 ? 0 : Math.PI, 0]}
      >
        <planeGeometry args={[step - 0.5, 2.4]} />
        <primitive object={recess} attach="material" />
      </mesh>
    )
    const pos: [number, number, number] = axis === 'z' ? [fixed + facing * depth * 0.5, springY, mid] : [mid, springY, fixed + facing * depth * 0.5]
    items.push(
      <mesh
        key={'arch' + i}
        position={pos}
        rotation={axis === 'z' ? [0, Math.PI / 2, 0] : [0, 0, 0]}
        castShadow
      >
        <torusGeometry args={[radius, 0.11, 6, 18, Math.PI]} />
        <primitive object={mats.trim} attach="material" />
      </mesh>
    )
  }
  // string course above the arcade, the band that ties the repetition together
  const bandPos: [number, number, number] = axis === 'z'
    ? [fixed + facing * 0.12, 6.15, (from + to) / 2]
    : [(from + to) / 2, 6.15, fixed + facing * 0.12]
  items.push(
    <mesh key="band" position={bandPos} castShadow>
      <boxGeometry args={axis === 'z' ? [0.26, 0.3, span] : [span, 0.3, 0.26]} />
      <primitive object={mats.trim} attach="material" />
    </mesh>
  )
  return <group>{items}</group>
}

/* ----------------------------------------------------------- glass pyramid */
function GlassPyramid() {
  const glass = useMemo(() => new THREE.MeshPhysicalMaterial({
    color: '#d6eef1',
    metalness: 0,
    roughness: 0.08,
    transmission: 0.82,
    thickness: 0.6,
    transparent: true,
    opacity: 0.4,
    ior: 1.45,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.6,
    side: THREE.DoubleSide
  }), [])
  const rib = useMemo(() => new THREE.MeshStandardMaterial({
    color: '#cfd8d6', metalness: 0.9, roughness: 0.25, envMapIntensity: 1.4
  }), [])
  const H = 3.6, R = 2.2
  const corners: [number, number, number][] = [
    [R, 0, R], [R, 0, -R], [-R, 0, -R], [-R, 0, R]
  ]
  return (
    <group position={[0, 0.66, 0]}>
      <mesh castShadow position-y={H / 4}>
        <coneGeometry args={[R * 1.02, H, 4, 1, true]} />
        <primitive object={glass} attach="material" />
      </mesh>
      {/* ribs from each corner to the apex */}
      {corners.map((c, i) => {
        const len = Math.hypot(c[0], H, c[2])
        const mid: [number, number, number] = [c[0] / 2, H / 2, c[2] / 2]
        const dir = new THREE.Vector3(-c[0], H, -c[2]).normalize()
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)
        const e = new THREE.Euler().setFromQuaternion(q)
        return (
          <mesh key={i} position={mid} rotation={e}>
            <cylinderGeometry args={[0.035, 0.035, len, 6]} />
            <primitive object={rib} attach="material" />
          </mesh>
        )
      })}
      {/* soft glow inside, so it reads as lit glass rather than a hole */}
      <mesh position-y={H * 0.32}>
        <coneGeometry args={[R * 0.72, H * 0.62, 4]} />
        <meshBasicMaterial color="#ffe9b8" transparent opacity={0.16} depthWrite={false} />
      </mesh>
    </group>
  )
}

/* ----------------------------------------------------------------- props */
function Bench({ b, mats }: { b: any; mats: ReturnType<typeof useMats> }) {
  return (
    <group position={[b.pos[0], 0, b.pos[1]]} rotation-y={b.rotY}>
      <Contact x={0} z={0} size={3.2} opacity={0.55} />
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
      <Contact x={0} z={0} size={2.6} opacity={0.6} />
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

/* ---------------------------------------------------------------- museum */
export function Museum({
  q, paintings, myTeam, myId, playerPos
}: {
  q: Quality
  paintings: { id: string; state: string; exposed: boolean; fakeSeenBy?: string[] }[]
  myTeam: 'thief' | 'security' | null
  myId: string
  playerPos: React.MutableRefObject<{ x: number; z: number }>
}) {
  const mats = useMats(q)
  const base = useMemo(() => terrazzoTexture(11), [])
  const stateOf = useMemo(() => {
    const m = new Map<string, { state: string; exposed: boolean; fakeSeenBy?: string[] }>()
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
      {/* the north gallery arcades stop either side of the two doorways
          (z -17.6..-15.2) so the vault and office doors open into a clear bay */}
      <Arcade axis="z" fixed={-8.7} from={-25.6} to={-18.2} facing={1} mats={mats} />
      <Arcade axis="z" fixed={-8.7} from={-14.6} to={-10.2} facing={1} mats={mats} />
      <Arcade axis="z" fixed={8.7} from={-25.6} to={-18.2} facing={-1} mats={mats} />
      <Arcade axis="z" fixed={8.7} from={-14.6} to={-10.2} facing={-1} mats={mats} />
      <Arcade axis="z" fixed={-8.7} from={10.2} to={25.6} facing={1} mats={mats} />
      <Arcade axis="z" fixed={8.7} from={10.2} to={25.6} facing={-1} mats={mats} />
      <Arcade axis="x" fixed={-8.7} from={10.2} to={25.6} facing={1} mats={mats} />
      <Arcade axis="x" fixed={8.7} from={10.2} to={25.6} facing={-1} mats={mats} />
      <Arcade axis="x" fixed={-8.7} from={-25.6} to={-10.2} facing={1} mats={mats} />
      <Arcade axis="x" fixed={8.7} from={-25.6} to={-10.2} facing={-1} mats={mats} />
      {/* the atrium walls too, flanking each doorway - this is the view you
          actually stand in, so the repetition has to be here */}
      <Arcade axis="x" fixed={-8.7} from={-8.6} to={-3.4} facing={1} mats={mats} />
      <Arcade axis="x" fixed={-8.7} from={3.4} to={8.6} facing={1} mats={mats} />
      <Arcade axis="x" fixed={8.7} from={-8.6} to={-3.4} facing={-1} mats={mats} />
      <Arcade axis="x" fixed={8.7} from={3.4} to={8.6} facing={-1} mats={mats} />
      <Arcade axis="z" fixed={-8.7} from={-8.6} to={-3.4} facing={1} mats={mats} />
      <Arcade axis="z" fixed={-8.7} from={3.4} to={8.6} facing={1} mats={mats} />
      <Arcade axis="z" fixed={8.7} from={-8.6} to={-3.4} facing={-1} mats={mats} />
      <Arcade axis="z" fixed={8.7} from={3.4} to={8.6} facing={-1} mats={mats} />
      <Ceilings mats={mats} />
      <Atrium mats={mats} q={q} />

      {PAINTINGS.map((p: any) => {
        const st = stateOf.get(p.id)
        return <Painting key={p.id} p={p} state={st?.state || 'original'} exposed={!!st?.exposed}
          seen={!!st?.fakeSeenBy?.includes(myId)} playerPos={playerPos} />
      })}

      {BENCHES.map((b: any) => <Bench key={b.id} b={b} mats={mats} />)}
      {PEDESTALS.map((p: any) => <Pedestal key={p.id} p={p} mats={mats} />)}
      {camSpots.map((c, i) => <SecurityCam key={i} pos={c.pos} rotY={c.rot} mats={mats} />)}

      {signs.map((s, i) => (
        // a wall sign, not a billboard: it must stay flat against the wall
        <mesh key={i} position={s.pos} rotation-y={s.rot}>
          <planeGeometry args={[3.4, 0.85]} />
          <meshBasicMaterial map={signTexture(s.t, s.s)} transparent depthWrite={false} />
        </mesh>
      ))}

      {q.dust && <Dust />}
    </group>
  )
}
