import * as THREE from 'three'
import { memo, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
// @ts-ignore - shared plain-JS data, used by the server too
import { CONTAINERS } from '../../shared/items.js'
// @ts-ignore
import { LOCKS, LOCK_CEILINGS, lockAt } from '../../shared/locks.js'
import type { Snapshot } from '../net/types'

/* ------------------------------------------------------------------ shared */
const wood = new THREE.MeshStandardMaterial({ color: '#5d4126', roughness: 0.72, metalness: 0.06 })
const woodDark = new THREE.MeshStandardMaterial({ color: '#3a2717', roughness: 0.8 })
const brass = new THREE.MeshStandardMaterial({ color: '#d8b060', roughness: 0.32, metalness: 0.9 })
const steel = new THREE.MeshStandardMaterial({ color: '#8f949a', roughness: 0.42, metalness: 0.75 })
const paintYellow = new THREE.MeshStandardMaterial({ color: '#e0b23c', roughness: 0.55, metalness: 0.2 })
const cardBlue = new THREE.MeshStandardMaterial({ color: '#3f7ec4', roughness: 0.45, metalness: 0.1 })
const notePaper = new THREE.MeshStandardMaterial({ color: '#f2e37a', roughness: 0.9, side: THREE.DoubleSide })
const glowMat = new THREE.MeshBasicMaterial({ color: '#f2d68a', transparent: true, opacity: 0.32, depthWrite: false })
// every material is created once: a fresh MeshStandardMaterial per render makes
// three.js recompile its shader, which under a software renderer is the whole
// frame budget
const camBody = new THREE.MeshStandardMaterial({ color: '#2a2c30', roughness: 0.6 })
const camLens = new THREE.MeshStandardMaterial({ color: '#15171a', roughness: 0.35, metalness: 0.4 })
const camFlash = new THREE.MeshStandardMaterial({ color: '#c9d0d6', roughness: 0.4 })
const blade = new THREE.MeshStandardMaterial({ color: '#c8ced4', roughness: 0.28, metalness: 0.85 })
const tapeMat = new THREE.MeshStandardMaterial({ color: '#ddd6c4', roughness: 0.75 })
const tubeMats = ['#c8452f', '#2f7d8c', '#d9a441'].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5 }))
const lockerBody = new THREE.MeshStandardMaterial({ color: '#4a5a5f', roughness: 0.6, metalness: 0.35 })
const lockerDoor = new THREE.MeshStandardMaterial({ color: '#556a70', roughness: 0.55, metalness: 0.4 })
const safeBody = new THREE.MeshStandardMaterial({ color: '#2f3a3d', roughness: 0.55, metalness: 0.5 })
const safeDoor = new THREE.MeshStandardMaterial({ color: '#3b4a4e', roughness: 0.45, metalness: 0.6 })
const frameTrim = new THREE.MeshStandardMaterial({ color: '#e6dcc6', roughness: 0.6 })
const doorLeaf = new THREE.MeshStandardMaterial({ color: '#4a3320', roughness: 0.6, metalness: 0.15 })
const ceilingMat = new THREE.MeshStandardMaterial({ color: '#efe8d8', roughness: 0.92 })

/* ------------------------------------------------------------- item meshes */
/** One low-poly mesh per item type. Small, readable from a few metres. */
export function ItemMesh({ type, scale = 1 }: { type: string; scale?: number }) {
  const body = (
    <>
      {type === 'camera' && (
        <group>
          <mesh castShadow><boxGeometry args={[0.22, 0.15, 0.13]} /><primitive object={camBody} attach="material" /></mesh>
          <mesh position={[0, 0, 0.09]} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.055, 0.06, 0.08, 14]} /><primitive object={camLens} attach="material" /></mesh>
          <mesh position={[0, 0.09, 0]}><boxGeometry args={[0.1, 0.03, 0.08]} /><primitive object={camFlash} attach="material" /></mesh>
        </group>
      )}
      {type === 'knife' && (
        <group rotation-z={0.12}>
          <mesh position={[0.09, 0, 0]} castShadow><boxGeometry args={[0.24, 0.018, 0.05]} /><primitive object={blade} attach="material" /></mesh>
          <mesh position={[-0.09, 0, 0]} castShadow><boxGeometry args={[0.13, 0.035, 0.045]} /><primitive object={paintYellow} attach="material" /></mesh>
        </group>
      )}
      {type === 'tape' && (
        <mesh rotation-x={Math.PI / 2} castShadow>
          <torusGeometry args={[0.085, 0.035, 10, 20]} />
          <primitive object={tapeMat} attach="material" />
        </mesh>
      )}
      {type === 'paints' && (
        <group>
          <mesh castShadow><boxGeometry args={[0.2, 0.1, 0.15]} /><primitive object={woodDark} attach="material" /></mesh>
          {[-0.06, 0, 0.06].map((x, i) => (
            <mesh key={i} position={[x, 0.09, 0]} rotation-x={0.2}>
              <cylinderGeometry args={[0.022, 0.022, 0.14, 8]} />
              <primitive object={tubeMats[i]} attach="material" />
            </mesh>
          ))}
        </group>
      )}
      {type === 'brasskey' && (
        <group rotation-x={Math.PI / 2}>
          <mesh position={[0.09, 0, 0]} castShadow><boxGeometry args={[0.17, 0.018, 0.012]} /><primitive object={brass} attach="material" /></mesh>
          <mesh position={[-0.02, 0, 0]} castShadow><torusGeometry args={[0.038, 0.011, 8, 14]} /><primitive object={brass} attach="material" /></mesh>
          <mesh position={[0.17, 0, 0.012]}><boxGeometry args={[0.03, 0.018, 0.03]} /><primitive object={brass} attach="material" /></mesh>
        </group>
      )}
      {type === 'keycard' && (
        <mesh rotation-x={-Math.PI / 2} castShadow>
          <boxGeometry args={[0.16, 0.008, 0.1]} />
          <primitive object={cardBlue} attach="material" />
        </mesh>
      )}
      {type === 'note' && (
        <mesh rotation-x={-Math.PI / 2} rotation-z={0.2} castShadow>
          <planeGeometry args={[0.16, 0.16]} />
          <primitive object={notePaper} attach="material" />
        </mesh>
      )}
    </>
  )
  return <group scale={scale}>{body}</group>
}

/* ------------------------------------------------------------- containers */
function DrawerChest({ open }: { open: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.48, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.0, 0.95, 0.6]} />
        <primitive object={wood} attach="material" />
      </mesh>
      {[0.72, 0.48, 0.24].map((y, i) => (
        <group key={i} position={[0, y, open && i === 2 ? 0.44 : 0.31]}>
          <mesh castShadow><boxGeometry args={[0.9, 0.2, 0.04]} /><primitive object={woodDark} attach="material" /></mesh>
          <mesh position={[0, 0, 0.03]}><boxGeometry args={[0.18, 0.025, 0.02]} /><primitive object={brass} attach="material" /></mesh>
        </group>
      ))}
    </group>
  )
}

function Desk({ open }: { open: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.78, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.7, 0.07, 0.85]} />
        <primitive object={wood} attach="material" />
      </mesh>
      {[-0.74, 0.74].map((x, i) => (
        <mesh key={i} position={[x, 0.38, 0]} castShadow>
          <boxGeometry args={[0.09, 0.76, 0.8]} />
          <primitive object={woodDark} attach="material" />
        </mesh>
      ))}
      <mesh position={[0, 0.5, -0.32]} castShadow>
        <boxGeometry args={[1.5, 0.5, 0.12]} />
        <primitive object={woodDark} attach="material" />
      </mesh>
      <group position={[0, 0.58, open ? 0.42 : 0.3]}>
        <mesh castShadow><boxGeometry args={[0.8, 0.22, 0.05]} /><primitive object={woodDark} attach="material" /></mesh>
        <mesh position={[0, 0, 0.035]}><boxGeometry args={[0.2, 0.028, 0.02]} /><primitive object={brass} attach="material" /></mesh>
      </group>
    </group>
  )
}

function Cabinet({ open }: { open: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.83, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.0, 1.65, 0.55]} />
        <primitive object={wood} attach="material" />
      </mesh>
      {[-0.24, 0.24].map((x, i) => (
        <group key={i} position={[x, 0.83, 0.28]} rotation-y={open && i === 1 ? -1.1 : 0}>
          <mesh castShadow><boxGeometry args={[0.46, 1.5, 0.04]} /><primitive object={woodDark} attach="material" /></mesh>
          <mesh position={[i === 0 ? 0.18 : -0.18, 0, 0.03]}><boxGeometry args={[0.03, 0.16, 0.02]} /><primitive object={brass} attach="material" /></mesh>
        </group>
      ))}
    </group>
  )
}

function Locker({ open }: { open: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.95, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.9, 1.9, 0.5]} />
        <primitive object={lockerBody} attach="material" />
      </mesh>
      <group position={[0, 0.95, 0.26]} rotation-y={open ? -1.2 : 0}>
        <mesh castShadow><boxGeometry args={[0.86, 1.8, 0.04]} /><primitive object={lockerDoor} attach="material" /></mesh>
        <mesh position={[0.32, 0, 0.03]}><boxGeometry args={[0.04, 0.2, 0.03]} /><primitive object={brass} attach="material" /></mesh>
      </group>
    </group>
  )
}

function SideTable({ open }: { open: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.74, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.3, 0.07, 0.7]} />
        <primitive object={wood} attach="material" />
      </mesh>
      {[[-0.55, -0.26], [0.55, -0.26], [-0.55, 0.26], [0.55, 0.26]].map(([x, z], i) => (
        <mesh key={i} position={[x, 0.36, z]} castShadow>
          <boxGeometry args={[0.07, 0.72, 0.07]} />
          <primitive object={woodDark} attach="material" />
        </mesh>
      ))}
      <group position={[0, 0.55, open ? 0.32 : 0.22]}>
        <mesh castShadow><boxGeometry args={[0.7, 0.16, 0.04]} /><primitive object={woodDark} attach="material" /></mesh>
        <mesh position={[0, 0, 0.03]}><boxGeometry args={[0.16, 0.022, 0.02]} /><primitive object={brass} attach="material" /></mesh>
      </group>
    </group>
  )
}

function Safe({ open }: { open: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.5, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.6, 1.0, 0.9]} />
        <primitive object={safeBody} attach="material" />
      </mesh>
      <group position={[-0.76, 0.5, 0.46]} rotation-y={open ? -1.45 : 0}>
        <mesh position={[0.76, 0, 0]} castShadow>
          <boxGeometry args={[1.52, 0.92, 0.07]} />
          <primitive object={safeDoor} attach="material" />
        </mesh>
        <mesh position={[1.3, 0, 0.06]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.09, 0.09, 0.05, 16]} />
          <primitive object={brass} attach="material" />
        </mesh>
      </group>
    </group>
  )
}

const KINDS: Record<string, (p: { open: boolean }) => JSX.Element> = {
  drawer: DrawerChest, desk: Desk, cabinet: Cabinet, locker: Locker, table: SideTable, safe: Safe
}

/* -------------------------------------------------------------- the world */
/** sig is only here so the 20 Hz snapshot does not rebuild the furniture */
export const ItemWorld = memo(function ItemWorld({ snap }: { snap: Snapshot; sig?: string }) {
  const searched = useMemo(() => {
    const m = new Map<string, boolean>()
    for (const c of snap.containers || []) m.set(c.id, c.searched)
    return m
  }, [snap.containers])
  const openLocks = useMemo(() => {
    const m = new Map<string, boolean>()
    for (const l of snap.locks || []) m.set(l.id, l.open)
    return m
  }, [snap.locks])

  const loose = (snap.items || []).filter(it => !it.container)

  return (
    <group>
      {LOCKS.map((l: any) => (
        <Door key={l.id} lock={l} open={!!openLocks.get(l.id)} />
      ))}
      {LOCK_CEILINGS.map((rect: number[], i: number) => {
        const [x1, z1, x2, z2] = rect
        return (
          <group key={i}>
            <mesh rotation-x={Math.PI / 2} position={[(x1 + x2) / 2, 7, (z1 + z2) / 2]}>
              <planeGeometry args={[x2 - x1, z2 - z1]} />
              <primitive object={ceilingMat} attach="material" />
            </mesh>
            <pointLight position={[(x1 + x2) / 2, 4.4, (z1 + z2) / 2]} intensity={7} distance={16} color="#ffd9a8" />
          </group>
        )
      })}

      {CONTAINERS.map((c: any) => {
        const Comp = KINDS[c.kind] || DrawerChest
        const isOpen = !!searched.get(c.id)
        const inside = (snap.items || []).filter(it => it.container === c.id)
        return (
          <group key={c.id} position={[c.pos[0], 0, c.pos[1]]} rotation-y={c.rotY}>
            <Comp open={isOpen} />
            {inside.map((it, i) => (
              <group key={it.id} position={[(i - (inside.length - 1) / 2) * 0.28, 1.02, 0.1]}>
                <ItemMesh type={it.type} />
              </group>
            ))}
          </group>
        )
      })}

      {loose.map(it => (
        <group key={it.id} position={[it.x, 0.09, it.z]}>
          <ItemMesh type={it.type} />
          <mesh rotation-x={-Math.PI / 2} position={[0, -0.07, 0]}>
            <ringGeometry args={[0.2, 0.29, 24]} />
            <primitive object={glowMat} attach="material" />
          </mesh>
        </group>
      ))}
    </group>
  )
}, (a, b) => a.sig === b.sig)

/* ------------------------------------------------------------------- doors */
function signTexture(text: string) {
  const c = document.createElement('canvas')
  c.width = 512; c.height = 128
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#1b1510'
  ctx.fillRect(0, 0, 512, 128)
  ctx.strokeStyle = '#c9a24d'; ctx.lineWidth = 6; ctx.strokeRect(6, 6, 500, 116)
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillStyle = '#e9d8a8'
  ctx.font = '700 54px Georgia, serif'
  ctx.fillText(text, 256, 66)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function Door({ lock, open }: { lock: any; open: boolean }) {
  const at = lockAt(lock)
  const swing = useRef(0)
  const g = useRef<THREE.Group>(null)
  useFrame((_, dt) => {
    const target = open ? lock.swing : 0
    swing.current += (target - swing.current) * (1 - Math.exp(-dt * 6))
    if (g.current) g.current.rotation.y = swing.current
  })
  const tex = useMemo(() => signTexture(lock.sign), [lock.sign])
  return (
    <group>
      {/* frame */}
      <mesh position={[lock.hinge[0], 1.25, lock.hinge[1]]} castShadow>
        <boxGeometry args={[0.7, 2.5, 0.16]} />
        <primitive object={frameTrim} attach="material" />
      </mesh>
      <mesh position={[lock.hinge[0], 1.25, lock.hinge[1] + lock.leaf]} castShadow>
        <boxGeometry args={[0.7, 2.5, 0.16]} />
        <primitive object={frameTrim} attach="material" />
      </mesh>
      <mesh position={[lock.hinge[0], 2.5, at.z]} castShadow>
        <boxGeometry args={[0.72, 0.22, lock.leaf + 0.16]} />
        <primitive object={frameTrim} attach="material" />
      </mesh>
      {/* the leaf, hinged at the north jamb */}
      <group ref={g} position={[lock.hinge[0], 0, lock.hinge[1]]}>
        <mesh position={[0, 1.2, lock.leaf / 2]} castShadow>
          <boxGeometry args={[0.1, 2.35, lock.leaf - 0.06]} />
          <primitive object={doorLeaf} attach="material" />
        </mesh>
        <mesh position={[0.08, 1.05, lock.leaf - 0.22]}>
          <boxGeometry args={[0.06, 0.1, 0.1]} />
          <primitive object={brass} attach="material" />
        </mesh>
        <mesh position={[0.07, 1.45, lock.leaf / 2]}>
          <planeGeometry args={[0.02, 0.5]} />
          <primitive object={brass} attach="material" />
        </mesh>
      </group>
      {/* sign over the doorway, readable from the gallery */}
      <mesh position={[lock.hinge[0] + (lock.swing > 0 ? -0.36 : 0.36), 2.95, at.z]} rotation-y={lock.swing > 0 ? -Math.PI / 2 : Math.PI / 2}>
        <planeGeometry args={[1.6, 0.4]} />
        <meshBasicMaterial map={tex} transparent />
      </mesh>
      {!open && (
        <mesh position={[lock.hinge[0] + (lock.swing > 0 ? -0.12 : 0.12), 1.1, at.z]} rotation-y={Math.PI / 2}>
          <circleGeometry args={[0.07, 16]} />
          <primitive object={brass} attach="material" />
        </mesh>
      )}
    </group>
  )
}
