import { useEffect, useRef, useState } from 'react'
import { live, net, setCutOpen, pushToast, ui } from '../store'
import { sfx } from '../game/audio'
// @ts-ignore
import { PAINTINGS } from '../../shared/world.js'

/**
 * Cutting the canvas out. Four edges, one at a time: put the knife on the start
 * ring, hold the button and drag along the edge to the end ring. Wander off the
 * line and that edge resets - only that edge, never the whole job.
 *
 * Easy mode (the default, and what the reference game defaults to) forgives a
 * wide wobble. Hard mode is one continuous pass around all four edges.
 */
const W = 660, H = 470
const INSET = 30
const TOL = 46          // how far off the line you may wander
const TOL_HARD = 22

const EDGES = [
  { id: 'top', from: [INSET, INSET], to: [W - INSET, INSET] },
  { id: 'right', from: [W - INSET, INSET], to: [W - INSET, H - INSET] },
  { id: 'bottom', from: [W - INSET, H - INSET], to: [INSET, H - INSET] },
  { id: 'left', from: [INSET, H - INSET], to: [INSET, INSET] },
]

export function CutOverlay() {
  const paintId = ui.cutPainting
  const paint = (PAINTINGS as any[]).find(p => p.id === paintId)
  const hard = (live.snap?.settings?.cutDifficulty || 'easy') === 'hard'
  const tol = hard ? TOL_HARD : TOL

  const [edge, setEdge] = useState(0)
  const [prog, setProg] = useState(0)
  const [done, setDone] = useState(false)
  const dragging = useRef(false)
  const svg = useRef<SVGSVGElement>(null)

  const cur = EDGES[Math.min(edge, 3)]
  const [ax, ay] = cur.from
  const [bx, by] = cur.to
  const len = Math.hypot(bx - ax, by - ay)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setCutOpen(false); }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const point = (ev: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect()
    return {
      x: ((ev.clientX - r.left) / r.width) * W,
      y: ((ev.clientY - r.top) / r.height) * H,
    }
  }

  const project = (px: number, py: number) => {
    const ux = (bx - ax) / len, uy = (by - ay) / len
    const t = (px - ax) * ux + (py - ay) * uy
    const offX = px - (ax + ux * Math.max(0, Math.min(len, t)))
    const offY = py - (ay + uy * Math.max(0, Math.min(len, t)))
    return { t: Math.max(0, Math.min(len, t)), off: Math.hypot(offX, offY) }
  }

  const onDown = (ev: React.PointerEvent) => {
    if (done) return
    const p = point(ev)
    const { t, off } = project(p.x, p.y)
    if (off > tol * 1.6) { pushToast('Start on the ring at the corner', 'warn'); return }
    dragging.current = true
    setProg(t / len)
    sfx.click()
  }

  const onMove = (ev: React.PointerEvent) => {
    if (!dragging.current || done) return
    const p = point(ev)
    const { t, off } = project(p.x, p.y)
    if (off > tol) {                       // wandered off: this edge resets
      dragging.current = false
      setProg(0)
      pushToast('Off the line. That edge again.', 'warn')
      return
    }
    setProg(t / len)
    if (t / len > 0.97) {
      dragging.current = false
      sfx.pick()
      if (edge >= 3) {
        setDone(true)
        setTimeout(() => { net.sendAction('cut', {}); setCutOpen(false) }, 320)
      } else {
        setEdge(e => e + 1)
        setProg(0)
      }
    }
  }

  const onUp = () => { dragging.current = false; if (!done) setProg(0) }

  return (
    <div className="modal-back cut-back">
      <div className="cut-wrap">
        <div className="cut-head">
          <span>Cutting the canvas out</span>
          <span className="dim">{hard ? 'one pass, keep it tight' : 'easy: four edges, take your time'}</span>
        </div>
        <svg
          ref={svg} viewBox={`0 0 ${W} ${H}`} className="cut-svg"
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onUp}
        >
          <rect x={0} y={0} width={W} height={H} fill="#141110" />
          <rect x={14} y={14} width={W - 28} height={H - 28} fill="#2a2119" stroke="#8d6a3f" strokeWidth={10} />
          <rect x={INSET} y={INSET} width={W - INSET * 2} height={H - INSET * 2} fill={paint?.tone || '#6b5540'} />
          <text x={W / 2} y={H / 2} textAnchor="middle" fill="rgba(255,240,220,0.5)"
            fontSize={20} letterSpacing={3}>{paint?.title || 'the work'}</text>

          {EDGES.map((e, i) => {
            const finished = i < edge
            return (
              <line key={e.id} x1={e.from[0]} y1={e.from[1]} x2={e.to[0]} y2={e.to[1]}
                stroke={finished ? 'rgba(120,220,160,0.85)' : i === edge ? 'rgba(160,240,180,0.45)' : 'rgba(255,255,255,0.12)'}
                strokeWidth={finished ? 5 : 3} strokeDasharray={finished ? '' : '10 8'} />
            )
          })}

          {/* progress along the edge being cut */}
          <line x1={ax} y1={ay} x2={ax + (bx - ax) * prog} y2={ay + (by - ay) * prog}
            stroke="#7ef0b0" strokeWidth={6} strokeLinecap="round" />

          <circle cx={ax} cy={ay} r={13} fill="rgba(240,200,110,0.9)" />
          <circle cx={bx} cy={by} r={15} fill="none" stroke="#7ef0b0" strokeWidth={4} />
        </svg>
        <div className="cut-foot">
          <span className="dim">Press the knife on the gold ring, hold, drag to the green ring</span>
          <span className="dim">edge {Math.min(edge + 1, 4)} / 4 · Esc to stop</span>
        </div>
      </div>
    </div>
  )
}
