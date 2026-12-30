/**
 * The visitor crowd, mounted into the scene.
 *
 * The simulation lives in shared/crowd.js (deterministic, shared with the
 * server) and the drawing lives in crowdDraw.js (plain three.js, also used by
 * the browser test harness). This file is only the React lifecycle and the
 * frame loop: build once per round, step the sim on its fixed clock, interpolate
 * between the last two steps, and report the cost.
 */

import * as THREE from 'three'
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
// @ts-ignore
import { CROWD_TICK, createCrowd, stepCrowd, syncCrowd, crowdStats, panicCrowd } from '../../shared/crowd.js'
// @ts-ignore
import { buildParts, buildBenches, paintParts, drawCrowd } from './crowdDraw.js'
import type { Quality } from './quality'

/* ------------------------------------------------------------------ perf */
// the client keeps its own copy of the crowd, so a panic has to be applied here
// too - the server sends the event, both sides run the same code
let liveSim: any = null
export function panicCrowdAt(x: number, z: number, seconds = 6) {
  if (liveSim) panicCrowd(liveSim, x, z, seconds)
}

export const perf = {
  crowdMs: 0,      // CPU cost of stepping the crowd + writing instance matrices
  frameMs: 0,      // rolling frame interval
  fps: 0,
  calls: 0,        // draw calls in the last full frame (whole scene)
  tris: 0,
  crowdInstances: 0,
  crowdDraws: 0,
  crowdTris: 0
}
if (typeof window !== 'undefined') (window as any).__perf = perf

export function Crowd({ seed, count, t, q }: { seed: number; count: number; t?: number; q: Quality }) {
  const { gl } = useThree()
  const sim = useRef<any>(null)
  const parts = useRef<any>(null)
  const acc = useRef(0)

  const built = useMemo(() => {
    const crowd = createCrowd(seed, count)
    const ps = buildParts(crowd.count, q.shadows)
    paintParts(ps, crowd)
    const benches = buildBenches(q.shadows)
    const g = new THREE.Group()
    g.name = 'crowd-root'
    g.add(ps.group, benches.group)
    return { crowd, ps, benches, g }
  }, [seed, count, q.shadows])

  const synced = useRef<any>(null)

  useEffect(() => {
    sim.current = built.crowd
    liveSim = built.crowd
    parts.current = built.ps
    if (typeof window !== 'undefined') {
      ;(window as any).__crowd = built.crowd
      ;(window as any).__crowdStats = () => crowdStats(built.crowd)
    }
    return () => { built.benches.dispose(); built.ps.dispose() }
  }, [built])

  // A player who joins a match already running has to catch the crowd up to the
  // server's clock once, or they would be watching a different hundred people.
  useEffect(() => {
    if (!sim.current || synced.current === built) return
    if (typeof t === 'number' && t > 0.2) syncCrowd(sim.current, t)
    synced.current = built
  }, [built, t])

  useFrame((_, rawDt) => {
    const crowd = sim.current
    const ps = parts.current
    if (!crowd || !ps) return
    const t0 = performance.now()
    const dt = Math.min(0.1, rawDt)

    acc.current += dt
    let steps = 0
    while (acc.current >= CROWD_TICK && steps < 6) { stepCrowd(crowd, CROWD_TICK); acc.current -= CROWD_TICK; steps++ }
    const alpha = Math.min(1, acc.current / CROWD_TICK)

    drawCrowd(ps, crowd, alpha)

    const ms = performance.now() - t0
    perf.crowdMs = perf.crowdMs * 0.9 + ms * 0.1
    perf.crowdInstances = 14 * crowd.count
    perf.crowdDraws = ps.all.length
    perf.crowdTris = 0
    for (const m of ps.all) {
      perf.crowdTris += (m.geometry.index ? m.geometry.index.count / 3 : m.geometry.attributes.position.count / 3) * m.count
    }
    ;(window as any).__gl = gl
    perf.calls = gl.info.render.calls
    perf.tris = gl.info.render.triangles
    const fms = dt * 1000
    perf.frameMs = perf.frameMs ? perf.frameMs * 0.92 + fms * 0.08 : fms
    perf.fps = 1000 / Math.max(0.001, perf.frameMs)
  })

  return <primitive object={built.g} />
}

export default Crowd
