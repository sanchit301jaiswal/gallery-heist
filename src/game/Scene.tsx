import * as THREE from 'three'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
// @ts-ignore
import { PAINTINGS, BENCHES, ESCAPE, CELL, VAN, THROW, WALK_SPEED, RUN_SPEED, moveTo, segmentBlock, clearanceAt, throwPath } from '../../shared/world.js'
import { Museum } from './Museum'
import { VanScene } from './Van'
import { Character, type Motion } from './characters'
import { Crowd } from './crowd'
import { posture, STROLL_SPEED, JUMP_TIME } from './posture'
// @ts-ignore
import { nearestSeat } from '../../shared/crowd.js'
import { envTexture } from './textures'
import { QUALITY, type Quality, type QualityName } from './quality'
import { axis, forwardFromYaw, initInput, input, rightFromYaw } from './input'
import { interaction, clearInteraction, aim, clearAim, type Target } from './interact'
import { live, myPlayer, net, setForgeOpen, setCutOpen, setSel, pushToast } from '../store'
// @ts-ignore
import { CONTAINERS, CONTAINER_BY_ID, ITEM_TYPES, SLOTS, containerLabel } from '../../shared/items.js'
// @ts-ignore
import { LOCKS, lockAt } from '../../shared/locks.js'
import { sfx, setAmbientIntensity } from './audio'
import { Effects } from './Effects'
import { ItemWorld } from './items'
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
    motion.current.suspicion = p.exposed ? 60 : 0
    motion.current.carrying = !!p.carrying
    motion.current.posture = (p as any).posture || 'stand'
    motion.current.jump = (p as any).jump || 0
    return p
  }, initial)
  return (
    <group ref={ref} position={[initial.x, 0, initial.z]} rotation-y={initial.yaw}>
      <Character color={initial.color} team={initial.team} name={initial.name} motion={motion} />
    </group>
  )
}

/* ---------------------------------------------------------------- test hook */
function ExposeScene() {
  const scene = useThree(s => s.scene)
  ;(window as any).__scene = scene
  return null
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
    if (posture.mode === 'sit' || posture.mode === 'stare') yaw.current = posture.faceYaw
    else if (p && p.moving) yaw.current = p.yaw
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
/** the doorways that are standing open, for collision on this client too */
function openLocks(): Set<string> {
  const out = new Set<string>()
  for (const l of (live.snap?.locks || [])) if (l.open) out.add(l.id)
  return out
}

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
      const wantMove = m > 0.001 && !detained

      /* ---- the blend verbs: stroll, sit, stare ---------------------------
         These are the only things that let a player pass for a visitor, so
         they are all one key and they all change the body, not a number. */
      if (input.strollToggled) {
        input.strollToggled = false
        posture.stroll = !posture.stroll
      }
      if (input.sitPressed) {
        input.sitPressed = false
        if (posture.mode === 'sit') { posture.mode = 'stand'; posture.seat = null }
        else if (!detained) {
          const seat = nearestSeat(playerPos.current.x, playerPos.current.z, 2.0)
          if (seat) {
            posture.mode = 'sit'
            posture.seat = seat
            posture.faceYaw = seat.yaw
            playerPos.current.x = seat.x
            playerPos.current.z = seat.z
          }
        }
      }
      if (posture.mode === 'sit' && wantMove) { posture.mode = 'stand'; posture.seat = null }

      if (posture.mode === 'stand' && input.stareHeld && !wantMove && !detained) {
        const art = nearest(PAINTINGS as any[], playerPos.current.x, playerPos.current.z, 4.2)
        if (art) {
          posture.mode = 'stare'
          const fx = Math.sin((art as any).rotY)
          const fz = Math.cos((art as any).rotY)
          posture.faceYaw = Math.atan2(-fx, -fz)
        }
      } else if (posture.mode === 'stare' && (wantMove || !input.stareHeld)) {
        posture.mode = 'stand'
      }

      if (input.jumpPressed) {
        input.jumpPressed = false
        if (!posture.jumping && posture.mode !== 'sit' && !detained) {
          posture.jumping = true
          posture.jump = 0.0001
          posture.jumpSent = true
        }
      }
      if (posture.jumping) {
        posture.jump += dt / JUMP_TIME
        if (posture.jump >= 1) { posture.jumping = false; posture.jump = 0 }
      }

      const seated = posture.mode === 'sit'
      const moving = wantMove && !seated
      if (seated && posture.seat) {
        playerPos.current.x = posture.seat.x
        playerPos.current.z = posture.seat.z
      }
      const stroll = posture.stroll && !run

      if (moving) {
        const spd = stroll ? STROLL_SPEED : run ? RUN_SPEED : WALK_SPEED
        const np = moveTo(playerPos.current.x, playerPos.current.z, dx * spd * dt, dz * spd * dt, 0.42, openLocks())
        dist.current += Math.hypot(np.x - playerPos.current.x, np.z - playerPos.current.z)
        playerPos.current.x = np.x
        playerPos.current.z = np.z
        if (dist.current > (run ? 1.5 : stroll ? 1.4 : 2.1)) { dist.current = 0; sfx.step(run) }
      }
      motionRef.current.moving = moving
      motionRef.current.run = run && moving
      motionRef.current.detained = detained
      motionRef.current.posture = seated ? 'sit' : posture.mode === 'stare' ? 'stare' : stroll ? 'stroll' : 'stand'
      motionRef.current.jump = posture.jump

      if (now - lastSend.current > 50) {
        lastSend.current = now
        const bodyYaw = seated || posture.mode === 'stare' ? posture.faceYaw : input.yaw
        net.sendInput(moving ? dx : 0, moving ? dz : 0, bodyYaw, run, {
          stroll, jump: posture.jumpSent, posture: posture.mode
        })
        posture.jumpSent = false
        const d: any = ((window as any).__dbg ||= { frames: 0, sent: 0 })
        d.sent++
        d.moving = moving; d.lastDx = dx; d.lastDz = dz
        d.pos = { x: playerPos.current.x, z: playerPos.current.z }
        d.server = { x: p.x, z: p.z }
      }
      const dbg: any = ((window as any).__dbg ||= { frames: 0, sent: 0 })
      dbg.frames++
      dbg.keys = [...input.keys]
      dbg.yaw = input.yaw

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
      const res = moveTo(cx, cz, 0, 0, 0.4, openLocks())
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
const DURATION: Record<string, number> = { photo: 1.6, cut: 2.8, tape: 2.2, arrest: 0, examine: 1.8 }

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
  // the private state arrives a beat after the snapshot, so every read of it
  // defaults rather than throwing in the middle of the interaction tick
  const priv: any = live.priv || {}
  const photos: string[] = priv.photos || []
  const forgeries: Record<string, number> = priv.forgeries || {}
  const x = p.x, z = p.z
  if (p.detained > 0) return null
  const dTo = (o: any) => Math.hypot(o.pos[0] - x, flatZ(o.pos) - z)
  const has = (t: string) => (p.items || []).includes(t)
  const slotsUsed = (p.items || []).length + (p.carrying ? 1 : 0)

  // --- anything physical you can put in your hands ----------------------
  // A tool on the floor or in an opened drawer beats the furniture it came
  // from, so one press takes the camera and the next searches the next drawer.
  let bestItem: any = null, bdItem = 2.7
  for (const it of snap.items || []) {
    const d = Math.hypot(it.x - x, it.z - z)
    if (d < bdItem) { bdItem = d; bestItem = it }
  }
  if (bestItem) {
    const def = ITEM_TYPES[bestItem.type]
    const free = def?.slot === false || slotsUsed < (p.slots || SLOTS)
    if (!free) {
      return { kind: 'need', label: `${def?.name || 'Item'} — no free slot`, hint: 'press X to drop something first' }
    }
    return {
      kind: 'take', id: bestItem.id,
      label: `Take the ${def?.name || 'item'}`,
      hint: def?.hint || 'press E'
    }
  }

  let bestBox: any = null, bdBox = 2.9
  for (const c of CONTAINERS as any[]) {
    if (snap.containers?.find(k => k.id === c.id)?.searched) continue
    const d = Math.hypot(c.pos[0] - x, c.pos[1] - z)
    if (d < bdBox) { bdBox = d; bestBox = c }
  }
  if (bestBox) {
    return { kind: 'search', id: bestBox.id, label: `Search ${containerLabel(bestBox.kind)}`, hint: 'press E' }
  }

  for (const l of LOCKS as any[]) {
    const open = snap.locks?.find(k => k.id === l.id)?.open
    if (open) continue
    const at = lockAt(l)
    if (Math.hypot(at.x - x, at.z - z) > 3.2) continue
    const need = ITEM_TYPES[l.item]
    if (has(l.item)) {
      return { kind: 'unlock', id: l.id, label: `Unlock the ${l.short.toLowerCase()}`, hint: `press E · uses the ${need.name.toLowerCase()}` }
    }
    return { kind: 'need', label: `${l.short} — locked`, hint: `you need a ${need.name.toLowerCase()}` }
  }

  if (p.team === 'thief') {
    // The van offers two ways to deliver, the way the reference game does: walk
    // the roll to the open doors and set it down, or throw it in from a distance
    // when a guard is on you. The throw is offered across the whole throwing
    // range, not from inside a ring, because where you stand and what you aim
    // at is now the whole skill.
    const dVan = Math.hypot(x - VAN.bay.x, z - VAN.bay.z)
    if (p.carrying) {
      if (dVan <= VAN.loadRange) {
        return { kind: 'load', label: 'Load the roll into the van', hint: 'press E' }
      }
      if (dVan <= THROW.reach) {
        return { kind: 'throw', label: 'Throw the roll into the van', hint: 'hold E to throw, tap E to drop' }
      }
    } else {
      const rolls = ((snap as any).loose || []) as { x: number; z: number }[]
      let bestRoll: { x: number; z: number } | null = null
      let bdRoll = 1.9
      for (const r of rolls) {
        const d = Math.hypot(r.x - x, r.z - z)
        if (d < bdRoll) { bdRoll = d; bestRoll = r }
      }
      if (bestRoll) return { kind: 'pickup', label: 'Pick the roll back up', hint: 'press E' }
    }
    const paint = nearest(PAINTINGS as any[], x, z, 3.1)
    const bench = nearest(BENCHES as any[], x, z, 3.3)
    const canForge = !!bench && !p.carrying && photos.some(id => forgeries[id] === undefined)
    if (canForge && (!paint || dTo(bench) <= dTo(paint))) {
      if (!has('paints')) {
        return { kind: 'need', label: 'Forge at the table', hint: 'you need paint supplies' }
      }
      return { kind: 'forge', label: 'Forge at the table', hint: 'press E' }
    }
    const mate = snap.players.find(o =>
      o.team === 'thief' && o.id !== p.id && o.detained > 0 && Math.hypot(o.x - x, o.z - z) < 3.2)
    if (mate) {
      return { kind: 'charge', targetId: mate.id, label: `Charge the guard, free ${mate.name}`, hint: 'press E' }
    }
    if (paint) {
      const st = snap.paintings.find(s => s.id === (paint as any).id)
      if (st && st.state === 'original') {
        if (!photos.includes(st.id)) {
          if (!has('camera')) return { kind: 'need', label: 'Photograph the painting', hint: 'you need a camera' }
          return { kind: 'photo', id: st.id, label: 'Photograph the painting', hint: 'hold E · raise the camera' }
        }
        if (forgeries[st.id] !== undefined && !p.carrying) {
          if (!has('knife')) return { kind: 'need', label: 'Cut the canvas out', hint: 'you need a utility knife' }
          if (slotsUsed >= (p.slots || SLOTS)) {
            return { kind: 'need', label: 'Cut the canvas out', hint: 'the roll needs a slot — press X to drop something' }
          }
          return { kind: 'cut', id: st.id, label: 'Cut the canvas out', hint: 'hold E' }
        }
      }
      if (st && st.state === 'cut' && forgeries[st.id] !== undefined) {
        if (!has('tape')) return { kind: 'need', label: 'Tape the forgery in', hint: 'you need tape' }
        return { kind: 'tape', id: st.id, label: 'Tape the forgery in', hint: 'hold E' }
      }
    }
    return null
  }

  if (p.carryingPlayer) {
    const carried = snap.players.find(o => o.id === p.carryingPlayer)
    if (carried && Math.hypot(x - CELL.x, z - CELL.z) < CELL.r) {
      return { kind: 'lockup', label: `Lock ${carried.name} in the cell`, hint: 'press E' }
    }
    return null
  }
  const thief = snap.players
    .filter(o => o.team === 'thief' && o.detained <= 0 && o.id !== p.id)
    .map(o => ({ o, d: Math.hypot(o.x - x, o.z - z) }))
    .filter(o => o.d < 3.0)
    .sort((a, b) => a.d - b.d)[0]
  if (thief && thief.o.exposed) {
    return { kind: 'arrest', targetId: thief.o.id, label: `Arrest ${thief.o.name}`, hint: 'press E' }
  }
  // [E] EXAMINE THE PAINTING. Walk up to a frame and read the canvas: rough
  // brushwork means a forgery, a bare frame means the original has already
  // gone. This is the security role's whole job.
  const frame = nearest(PAINTINGS as any[], x, z, 3.1)
  if (frame) {
    return { kind: 'examine', id: (frame as any).id, label: 'EXAMINE THE PAINTING', hint: 'hold E · read the brushwork' }
  }
  return null
}

function Interactor({ playerPos }: { playerPos: React.MutableRefObject<{ x: number; z: number }> }) {
  const timer = useRef({ active: false, t: 0, dur: 1, target: null as Target | null })
  const cooldown = useRef(0)
  const charging = useRef(false)
  const charge = useRef(0)

  useEffect(() => {
    let last = performance.now()
    const step = () => {
    const now = performance.now()
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    const p = myPlayer()
    const snap = live.snap
    if (!p || !snap) { clearInteraction(); clearAim(); charging.current = false; return }
    if (cooldown.current > 0) cooldown.current -= dt

    // the item bar: 1/2/3 picks a slot, X drops what is in it
    if (input.slotPressed) { setSel(input.slotPressed - 1); input.slotPressed = 0 }
    if (input.dropPressed) {
      input.dropPressed = false
      if (cooldown.current <= 0) {
        net.sendAction('drop', { slot: live.sel })
        cooldown.current = 0.35
      }
    }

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
      if (t.kind === 'cut') {
        setCutOpen(true, t.id || null)
        sfx.click()
        return
      }
      if (t.kind === 'search') { net.sendAction('search', { container: t.id }); sfx.click(); cooldown.current = 0.45; return }
      if (t.kind === 'take') { net.sendAction('take', { item: t.id }); sfx.pick(); cooldown.current = 0.4; return }
      if (t.kind === 'unlock') { net.sendAction('unlock', { lock: t.id }); sfx.pick(); cooldown.current = 0.6; return }
      if (t.kind === 'need') { pushToast(t.hint, 'info'); cooldown.current = 0.6; return }
      if (t.kind === 'lockup') { net.sendAction('lockup', {}); sfx.success(); cooldown.current = 0.6; return }
      if (t.kind === 'charge') { net.sendAction('charge', {}); sfx.alert(); cooldown.current = 0.6; return }
      if (t.kind === 'load') { net.sendAction('load', {}); sfx.success(); cooldown.current = 0.6; return }
      if (t.kind === 'pickup') { net.sendAction('pickup', {}); sfx.pick(); cooldown.current = 0.6; return }
      if (t.kind === 'throw') {
        // hold to charge: the arc and its landing spot are drawn live, and the
        // release decides whether the roll goes in
        charging.current = true
        charge.current = 0
        interaction.active = true
        interaction.progress = 0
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

    // the charged throw: hold to build power, release to throw, tap to drop
    if (charging.current) {
      const dVan = Math.hypot(playerPos.current.x - VAN.bay.x, playerPos.current.z - VAN.bay.z)
      if (!p.carrying || dVan > THROW.reach) {
        charging.current = false
        charge.current = 0
        clearAim()
        interaction.progress = 0
        interaction.active = false
      } else if (input.eHeld) {
        charge.current = Math.min(THROW.chargeTime, charge.current + dt)
        const power = charge.current / THROW.chargeTime
        const f = forwardFromYaw(input.yaw)
        const path = throwPath(playerPos.current.x, playerPos.current.z, f.x, f.z, power)
        aim.active = true
        aim.power = power
        aim.banked = path.banked
        aim.pts = path.pts
        aim.land = path.land
        interaction.progress = power
        interaction.active = true
      } else {
        const power = charge.current / THROW.chargeTime
        const f = forwardFromYaw(input.yaw)
        charging.current = false
        charge.current = 0
        clearAim()
        interaction.progress = 0
        interaction.active = false
        if (power < THROW.dropTap) net.sendAction('drop', { x: f.x, z: f.z })
        else { net.sendAction('throw', { x: f.x, z: f.z, power }); sfx.pick() }
        cooldown.current = 0.4
      }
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
        else if (tt2.kind === 'cut') { net.sendAction('cut', {}); sfx.pick() }
        else if (tt2.kind === 'tape') { net.sendAction('tape', {}); sfx.pick() }
        else if (tt2.kind === 'examine') { net.sendAction('examine', {}); sfx.click() }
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
  // the furniture and the loose tools only change when something is opened,
  // taken or dropped, so they are keyed by a small signature instead of the
  // whole 20 Hz snapshot
  const itemSig = useMemo(() => {
    if (!snap) return ''
    return [
      (snap.items || []).map(i => `${i.id}@${i.x},${i.z}`).join('|'),
      (snap.containers || []).filter(c => c.searched).map(c => c.id).join('|'),
      (snap.locks || []).map(l => `${l.id}${l.open ? 1 : 0}`).join('|')
    ].join('~')
  }, [snap?.items, snap?.containers, snap?.locks])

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
      <Museum q={q} paintings={paintings} myTeam={myTeam} myId={live.myId} playerPos={playerPos} />
      <VanScene />
      {snap && <ItemWorld snap={snap} sig={itemSig} />}
      {ids.map(id => {
        const initial = snap!.players.find(p => p.id === id)!
        return <PlayerActor key={id} id={id} initial={initial} />
      })}
      {snap?.crowd && <Crowd seed={snap.crowd.seed} count={snap.crowd.count} t={snap.crowd.t} q={q} />}
      <LocalBody playerPos={playerPos} motionRef={motionRef} />
      <Effects q={q} onFail={() => console.warn('post disabled, forward rendering')} />
      <Controller playerPos={playerPos} motionRef={motionRef} />
      <Interactor playerPos={playerPos} />
    </>
  )
}

export const Scene = memo(function Scene({ quality, myTeam, paintings, paused = false }: { quality: QualityName; myTeam: 'thief' | 'security' | null; paintings: any[]; paused?: boolean }) {
  const q = QUALITY[quality]
  return (
    <Canvas
      // nothing needs the gallery rendered behind an opaque overlay, and under
      // software WebGL it is the most expensive thing in the tab
      frameloop={paused ? 'never' : 'always'}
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
