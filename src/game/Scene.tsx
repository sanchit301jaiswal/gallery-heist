import * as THREE from 'three'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
// @ts-ignore
import { PAINTINGS, BENCHES, WALK_SPEED, RUN_SPEED, moveTo, segmentBlock, clearanceAt } from '../../shared/world.js'
import { Museum } from './Museum'
import { Character, type Motion } from './characters'
import { envTexture } from './textures'
import { QUALITY, type Quality, type QualityName } from './quality'
import { axis, forwardFromYaw, initInput, input, rightFromYaw } from './input'
import { interaction, clearInteraction, type Target } from './interact'
import { live, myPlayer, net, setForgeOpen } from '../store'
import { sfx, setAmbientIntensity } from './audio'
import { Effects } from './Effects'
import { fx, decayFx } from './fx'
import type { PlayerView, Snapshot } from '../net/types'

/* ----------------------------------------------------------------- lights */
function Lights({ q }: { q: Quality }) {
  return (
    <>
      <ambientLight intensity={0.42} color="#ffdfb4" />
      <hemisphereLight args={['#dceeff', '#b98b5e', 0.75]} />
      <directionalLight
        castShadow={q.shadows}
        position={[12, 34, 10]}
        intensity={2.1}
        color="#fff4e0"
        shadow-mapSize-width={q.shadowMap}
        shadow-mapSize-height={q.shadowMap}
        shadow-camera-left={-32}
        shadow-camera-right={32}
        shadow-camera-top={32}
        shadow-camera-bottom={-32}
        shadow-camera-near={1}
        shadow-camera-far={70}
        shadow-bias={-0.0008}
        shadow-normalBias={0.02}
      />
      <spotLight position={[0, 11.5, 0]} angle={0.95} penumbra={1} intensity={4.2} distance={34} color="#fff6e2" />
      <pointLight position={[0, 4.6, -18]} intensity={10} distance={26} color="#ffcf9a" />
      <pointLight position={[0, 4.6, 18]} intensity={10} distance={26} color="#ffcf9a" />
      <pointLight position={[18, 4.6, 0]} intensity={10} distance={26} color="#ffcf9a" />
      <pointLight position={[-18, 4.6, 0]} intensity={10} distance={26} color="#ffcf9a" />
      {q.paintingLights && (
        <>
          <spotLight position={[0, 6.4, -22]} angle={1.1} penumbra={1} intensity={9} distance={16} color="#ffe0ad" />
          <spotLight position={[0, 6.4, 22]} angle={1.1} penumbra={1} intensity={9} distance={16} color="#ffe0ad" />
          <spotLight position={[22, 6.4, 0]} angle={1.1} penumbra={1} intensity={9} distance={16} color="#ffe0ad" />
          <spotLight position={[-22, 6.4, 0]} angle={1.1} penumbra={1} intensity={9} distance={16} color="#ffe0ad" />
        </>
      )}
    </>
  )
}

function Env({ q }: { q: Quality }) {
  const { scene, gl } = useThree()
  useEffect(() => {
    if (!q.env) { scene.environment = null; return }
    const pmrem = new THREE.PMREMGenerator(gl)
    const tex = envTexture()
    const rt = pmrem.fromEquirectangular(tex)
    scene.environment = rt.texture
    return () => { rt.dispose(); pmrem.dispose() }
  }, [q.env, gl, scene])
  return null
}

/* ------------------------------------------------------------ actor views */
function useActorTransform(ref: React.RefObject<THREE.Group>, get: () => { x: number; z: number; yaw: number } | null, snapPos: { x: number; z: number }) {
  useFrame((_, dt) => {
    const g = ref.current
    if (!g) return
    const t = get()
    if (!t) return
    const k = 1 - Math.exp(-dt * 14)
    g.position.x += (t.x - g.position.x) * k
    g.position.z += (t.z - g.position.z) * k
    let diff = ((t.yaw - g.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI
    g.rotation.y += diff * Math.min(1, dt * 10)
  })
}

function PlayerActor({ id, initial }: { id: string; initial: PlayerView }) {
  const ref = useRef<THREE.Group>(null)
  const motion = useRef<Motion>({ moving: false, run: false, detained: false, suspicion: 0 })
  useActorTransform(ref, () => {
    const p = live.snap?.players.find(x => x.id === id)
    if (!p) return null
    motion.current.moving = p.moving
    motion.current.run = p.run
    motion.current.detained = p.detained > 0
    motion.current.suspicion = p.suspicion
    motion.current.carrying = !!p.carrying
    return p
  }, initial)
  return (
    <group ref={ref} position={[initial.x, 0, initial.z]} rotation-y={initial.yaw}>
      <Character color={initial.color} team={initial.team} name={initial.name} motion={motion} />
      <TorchBeam id={id} />
    </group>
  )
}

/**
 * The security torch. It is drawn from the live snapshot, so everyone in the
 * room sees the beam coming, not just the officer holding it. That is the
 * point: a thief should be able to read the light sweeping toward them.
 */
function TorchBeam({ id }: { id: string }) {
  const p = live.snap?.players.find(x => x.id === id)
  if (!p || p.team !== 'security' || !p.torch || p.detained > 0) return null
  return (
    <group position={[0, 1.34, 0.1]}>
      <mesh position={[0, 0, 4.3]} rotation-x={-Math.PI / 2} renderOrder={2}>
        <coneGeometry args={[3.35, 8.6, 22, 1, true]} />
        <meshBasicMaterial
          color="#ffe7b4" transparent opacity={0.10} depthWrite={false}
          side={THREE.DoubleSide} blending={THREE.AdditiveBlending}
        />
      </mesh>
      <pointLight position={[0, 0, 1.2]} intensity={1.5} distance={7.5} color="#ffe7b4" />
    </group>
  )
}

const CIVIL_TROUSERS = ['#2c3038', '#3a332a', '#22262e', '#4a4038', '#2a2f3a']
const CIVIL_HAIR = ['#1b1512', '#2e2118', '#4a3423', '#6b4a2c', '#141110', '#8d8073']
const CIVIL_SKIN = ['#e6c3a1', '#d9ab86', '#c08b62', '#9c6a45', '#f0d3b6', '#7d5136']

function hash(str: string) {
  let h = 0
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0
  return Math.abs(h)
}

function NpcActor({ id, initial }: { id: string; initial: { x: number; z: number; yaw: number; color: string; scale: number } }) {
  const ref = useRef<THREE.Group>(null)
  const motion = useRef<Motion>({ moving: false, run: false, detained: false, suspicion: 0 })
  const h = useMemo(() => hash(id), [id])
  const variant = useMemo(() => ({
    shirt: initial.color,
    trousers: CIVIL_TROUSERS[h % CIVIL_TROUSERS.length],
    hair: CIVIL_HAIR[(h >> 3) % CIVIL_HAIR.length],
    skin: CIVIL_SKIN[(h >> 5) % CIVIL_SKIN.length],
    hairStyle: (h >> 7) % 3,
    accent: initial.color
  }), [id, initial.color, h])
  useActorTransform(ref, () => {
    const n = live.snap?.npcs.find(x => x.id === id)
    if (!n) return null
    motion.current.moving = n.moving
    return n
  }, initial)
  return (
    <group ref={ref} position={[initial.x, 0, initial.z]} rotation-y={initial.yaw}>
      <Character color={initial.color} team="thief" name="" motion={motion} scale={initial.scale} showTag={false} variant={variant} />
    </group>
  )
}

/* -------------------------------------------------------------- local body */
function LocalBody({ playerPos, motionRef }: { playerPos: React.MutableRefObject<{ x: number; z: number }>; motionRef: React.MutableRefObject<Motion> }) {
  const ref = useRef<THREE.Group>(null)
  const yaw = useRef(0)
  const me = myPlayer()
  useFrame(() => {
    if (!ref.current) return
    ref.current.position.x = playerPos.current.x
    ref.current.position.z = playerPos.current.z
    const p = myPlayer()
    if (p && p.moving) yaw.current = p.yaw
    let diff = ((yaw.current - ref.current.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI
    ref.current.rotation.y += diff * 0.25
  })
  if (!me) return null
  return (
    <group ref={ref} position={[me.x, 0, me.z]}>
      <Character color={me.color} team={me.team} name={me.name} motion={motionRef} showTag={false} />
    </group>
  )
}

/* --------------------------------------------------------------- movement */
function Controller({
  playerPos, motionRef
}: { playerPos: React.MutableRefObject<{ x: number; z: number }>; motionRef: React.MutableRefObject<Motion> }) {
  const { camera } = useThree()
  const lastSend = useRef(0)
  const dist = useRef(0)
  const camTarget = useRef(new THREE.Vector3())
  const lookTarget = useRef(new THREE.Vector3(0, 1.5, 0))

  useEffect(() => {
    const p0 = myPlayer()
    if (p0) { playerPos.current.x = p0.x; playerPos.current.z = p0.z }
    let last = performance.now()

    // Fixed 20 Hz simulation + network step. Independent of frame rate, so the
    // game stays correct on a slow machine (and in a software renderer).
    const step = () => {
      const now = performance.now()
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      const p = myPlayer()
      if (!p) return

      const dxs = p.x - playerPos.current.x
      const dzs = p.z - playerPos.current.z
      const ds = Math.hypot(dxs, dzs)
      if (ds > 1.6) { playerPos.current.x = p.x; playerPos.current.z = p.z }
      else if (ds > 0.04) {
        const k = Math.min(1, dt * 7)
        playerPos.current.x += dxs * k
        playerPos.current.z += dzs * k
      }

      const { f, r, run } = axis()
      const fwd = forwardFromYaw(input.yaw)
      const right = rightFromYaw(input.yaw)
      let dx = fwd.x * f + right.x * r
      let dz = fwd.z * f + right.z * r
      const m = Math.hypot(dx, dz)
      const detained = p.detained > 0
      if (m > 0.001) { dx /= m; dz /= m }
      const moving = m > 0.001 && !detained

      if (moving) {
        const spd = run ? RUN_SPEED : WALK_SPEED
        const np = moveTo(playerPos.current.x, playerPos.current.z, dx * spd * dt, dz * spd * dt)
        dist.current += Math.hypot(np.x - playerPos.current.x, np.z - playerPos.current.z)
        playerPos.current.x = np.x
        playerPos.current.z = np.z
        if (dist.current > (run ? 1.5 : 2.1)) { dist.current = 0; sfx.step(run) }
      }
      motionRef.current.moving = moving
      motionRef.current.run = run && moving
      motionRef.current.detained = detained

      if (now - lastSend.current > 50) {
        lastSend.current = now
        net.sendInput(moving ? dx : 0, moving ? dz : 0, input.yaw, run, input.torch && myPlayer()?.team === 'security', fwd.x, fwd.z)
        const d: any = ((window as any).__dbg ||= { frames: 0, sent: 0 })
        d.sent++
        d.moving = moving; d.lastDx = dx; d.lastDz = dz
        d.pos = { x: playerPos.current.x, z: playerPos.current.z }
        d.server = { x: p.x, z: p.z }
      }
      const dbg: any = ((window as any).__dbg ||= { frames: 0, sent: 0 })
      dbg.frames++
      dbg.keys = [...input.keys]

      const cp = input.pitch, cy = input.yaw
      const px = playerPos.current.x, pz = playerPos.current.z
      // pull the camera in front of anything between it and the player, so a
      // wall can never end up filling half the screen
      let dd = input.dist
      const wantX = px + Math.sin(cy) * Math.cos(cp) * dd
      const wantZ = pz + Math.cos(cy) * Math.cos(cp) * dd
      const hit = segmentBlock(px, pz, wantX, wantZ, 0.35)
      if (hit < 1) dd = Math.max(1.7, dd * hit - 0.15)
      // walk the ray back until the camera itself has real elbow room: a wall
      // 1.3 m to the side still fills half the frame at this field of view, so
      // demand more than a doorway's half-width and pull in until we get it
      for (let step = 0; step < 12; step++) {
        const tx = px + Math.sin(cy) * Math.cos(cp) * dd
        const tz = pz + Math.cos(cy) * Math.cos(cp) * dd
        if (clearanceAt(tx, tz) > 1.7 || dd <= 1.7) break
        dd -= 0.35
      }
      let cx = px + Math.sin(cy) * Math.cos(cp) * dd
      let cz = pz + Math.cos(cy) * Math.cos(cp) * dd
      let cyy = 1.5 + Math.sin(cp) * dd
      const res = moveTo(cx, cz, 0, 0, 0.4)
      cx = res.x; cz = res.z
      // when the camera is pulled in tight, lift it a little so it looks over
      // the player's shoulder instead of into the wall behind them
      const tight = Math.max(0, Math.min(1, (3.6 - dd) / 1.9))
      cyy = Math.max(0.85, Math.min(6.5, cyy + tight * 0.55))
      camTarget.current.set(cx, cyy, cz)
      // damped follow: a little lag behind the player, never a snap
      const k = 1 - Math.exp(-dt * 9)
      camera.position.lerp(camTarget.current, k)
      lookTarget.current.x += (px - lookTarget.current.x) * (1 - Math.exp(-dt * 12))
      lookTarget.current.y += (1.5 - lookTarget.current.y) * (1 - Math.exp(-dt * 12))
      lookTarget.current.z += (pz - lookTarget.current.z) * (1 - Math.exp(-dt * 12))

      // a touch of shake on arrests and swaps
      if (fx.shake > 0.001) {
        const s2 = fx.shake * 0.12
        camera.position.x += (Math.random() - 0.5) * s2
        camera.position.y += (Math.random() - 0.5) * s2
        camera.position.z += (Math.random() - 0.5) * s2
      }
      camera.lookAt(lookTarget.current)

      // FOV opens up when running, eases back when not
      const cam = camera as THREE.PerspectiveCamera
      const wantFov = moving && run ? 66 : 58
      if (Math.abs(cam.fov - wantFov) > 0.05) {
        cam.fov += (wantFov - cam.fov) * (1 - Math.exp(-dt * 6))
        cam.updateProjectionMatrix()
      }
      decayFx(dt)
      setAmbientIntensity(1 - fx.duck * 0.8)
    }

    const id = setInterval(step, 50)
    step()
    return () => clearInterval(id)
  }, [])
  return null
}

/* ------------------------------------------------------------ interaction */
const DURATION: Record<string, number> = { photo: 1.5, swap: 2.3, inspect: 2.1, restore: 3.0, arrest: 0 }

// paintings carry [x,y,z]; benches and other props carry [x,z]
function flatZ(pos: number[]) { return pos.length > 2 ? pos[2] : pos[1] }

function nearest<T extends { pos: number[] }>(arr: T[], x: number, z: number, max: number) {
  let best: T | null = null, bd = max
  for (const it of arr) {
    const d = Math.hypot(it.pos[0] - x, flatZ(it.pos) - z)
    if (d < bd) { bd = d; best = it }
  }
  return best
}

function pickTarget(p: PlayerView, snap: Snapshot): Target | null {
  const priv = live.priv
  const x = p.x, z = p.z
  if (p.detained > 0) return null
  const dTo = (o: any) => Math.hypot(o.pos[0] - x, flatZ(o.pos) - z)

  if (p.team === 'thief') {
    const paint = nearest(PAINTINGS as any[], x, z, 3.1)
    const bench = nearest(BENCHES as any[], x, z, 3.3)
    const canForge = !!bench && !p.carrying && priv.photos.some(id => !priv.forgeries[id])
    // whichever is closer wins, so a table next to a painting is still usable
    if (canForge && (!paint || dTo(bench) <= dTo(paint))) {
      return { kind: 'forge', label: 'Forge at the table', hint: 'press E' }
    }
    if (paint) {
      const st = snap.paintings.find(s => s.id === (paint as any).id)
      if (st && st.state === 'original') {
        if (!priv.photos.includes(st.id)) {
          return { kind: 'photo', id: st.id, label: 'Photograph the painting', hint: 'hold E' }
        }
        if (priv.forgeries[st.id] && !p.carrying) {
          return { kind: 'swap', id: st.id, label: 'Hang your forgery', hint: 'hold E' }
        }
      }
    }
    return null
  }

  const thief = snap.players
    .filter(o => o.team === 'thief' && o.detained <= 0 && o.id !== p.id)
    .map(o => ({ o, d: Math.hypot(o.x - x, o.z - z) }))
    .filter(o => o.d < 3.0)
    .sort((a, b) => a.d - b.d)[0]
  if (thief && thief.o.suspicion >= 25) {
    return { kind: 'arrest', targetId: thief.o.id, label: `Arrest ${thief.o.name}`, hint: 'press E' }
  }
  const paint = nearest(PAINTINGS as any[], x, z, 3.1)
  if (paint) {
    const st = snap.paintings.find(s => s.id === (paint as any).id)
    if (st && st.state === 'fake') return { kind: 'restore', id: st.id, label: 'Rehang the original', hint: 'hold E' }
    return { kind: 'inspect', id: (paint as any).id, label: 'Inspect the work', hint: 'hold E' }
  }
  return null
}

function Interactor({ playerPos }: { playerPos: React.MutableRefObject<{ x: number; z: number }> }) {
  const timer = useRef({ active: false, t: 0, dur: 1, target: null as Target | null })
  const cooldown = useRef(0)

  useEffect(() => {
    let last = performance.now()
    const step = () => {
    const now = performance.now()
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    const p = myPlayer()
    const snap = live.snap
    if (!p || !snap) { clearInteraction(); return }
    if (cooldown.current > 0) cooldown.current -= dt

    const t = pickTarget(p, snap)
    interaction.target = t

    if (input.ePressed) {
      input.ePressed = false
      if (!t || cooldown.current > 0 || timer.current.active) return
      if (t.kind === 'forge') {
        setForgeOpen(true)
        sfx.click()
        return
      }
      if (t.kind === 'arrest') {
        net.sendAction('arrest', { target: t.targetId })
        cooldown.current = 0.6
        sfx.alert()
        return
      }
      timer.current = { active: true, t: 0, dur: DURATION[t.kind] || 1.5, target: t }
      interaction.active = true
    }

    if (timer.current.active) {
      if (!input.eHeld) {
        timer.current.active = false
        interaction.active = false
        interaction.progress = 0
        return
      }
      timer.current.t += dt
      interaction.progress = Math.min(1, timer.current.t / timer.current.dur)
      const tt = timer.current.target
      if (tt && tt.kind === 'arrest') { /* instant */ }
      if (interaction.progress >= 1) {
        const tt2 = timer.current.target!
        timer.current.active = false
        interaction.active = false
        interaction.progress = 0
        cooldown.current = 0.45
        if (tt2.kind === 'photo') { net.sendAction('photo', {}); sfx.shutter() }
        else if (tt2.kind === 'swap') { net.sendAction('swap', {}); sfx.pick() }
        else if (tt2.kind === 'inspect') { net.sendAction('inspect', {}); sfx.click() }
        else if (tt2.kind === 'restore') { net.sendAction('restore', {}); sfx.success() }
      }
    } else {
      interaction.progress = 0
    }
    }
    const id = setInterval(step, 50)
    return () => clearInterval(id)
  }, [])
  return null
}

/* ---------------------------------------------------------------- contents */
function Contents({ q, myTeam, paintings }: { q: Quality; myTeam: 'thief' | 'security' | null; paintings: any[] }) {
  const playerPos = useRef({ x: 0, z: 20 })
  const motionRef = useRef<Motion>({ moving: false, run: false, detained: false, suspicion: 0 })
  const snap = live.snap
  const ids = (snap?.players || []).filter(p => p.id !== live.myId).map(p => p.id)

  useEffect(() => {
    const p = myPlayer()
    if (p) { playerPos.current.x = p.x; playerPos.current.z = p.z }
    const el = document.querySelector('canvas')
    if (typeof window !== 'undefined') (window as any).__input = input
    if (el) return initInput(el as HTMLElement)
  }, [])

  return (
    <>
      <color attach="background" args={['#e8dcc4']} />
      <fog attach="fog" args={['#dcc9a8', 34, 120]} />
      <Lights q={q} />
      <Env q={q} />
      <Museum q={q} paintings={paintings} myTeam={myTeam} playerPos={playerPos} />
      {ids.map(id => {
        const initial = snap!.players.find(p => p.id === id)!
        return <PlayerActor key={id} id={id} initial={initial} />
      })}
      {(snap?.npcs || []).map(n => <NpcActor key={n.id} id={n.id} initial={n} />)}
      <LocalBody playerPos={playerPos} motionRef={motionRef} />
      <Effects q={q} onFail={() => console.warn('post disabled, forward rendering')} />
      <Controller playerPos={playerPos} motionRef={motionRef} />
      <Interactor playerPos={playerPos} />
    </>
  )
}

export const Scene = memo(function Scene({ quality, myTeam, paintings }: { quality: QualityName; myTeam: 'thief' | 'security' | null; paintings: any[] }) {
  const q = QUALITY[quality]
  return (
    <Canvas
      shadows={q.shadows}
      dpr={[0.75, q.pixelRatio]}
      gl={{ antialias: q.name !== 'low', powerPreference: 'high-performance', alpha: false }}
      camera={{ fov: 58, near: 0.08, far: 180, position: [0, 4, 24] }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping
        gl.toneMappingExposure = 1.0
        gl.shadowMap.type = THREE.PCFSoftShadowMap
      }}
    >
      <Contents q={q} myTeam={myTeam} paintings={paintings} />
    </Canvas>
  )
})
