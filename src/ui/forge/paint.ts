import { brushById, type BrushId } from './palette'
import type { RGB } from './likeness'

export interface Point {
  x: number
  y: number
}

export interface Stroke {
  brush: BrushId
  color: RGB
  points: Point[]
  seed: number
}

function rgba(c: RGB, a: number) {
  return `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`
}

/** Deterministic 0..1 from an integer, so replaying a stroke looks identical. */
function hash(n: number) {
  const x = Math.sin(n * 127.1) * 43758.5453
  return x - Math.floor(x)
}

/**
 * One brush stamp. A soft core plus a few bristle dabs at the rim, which is
 * what gives the edge the ragged, hand-made look instead of a clean disc.
 */
function stamp(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: RGB,
  softness: number,
  seed: number,
  erasing: boolean,
) {
  const r = radius * (0.92 + hash(seed) * 0.16)
  const grad = ctx.createRadialGradient(x, y, Math.max(0.1, r * (1 - softness)), x, y, r)
  if (erasing) {
    grad.addColorStop(0, 'rgba(0,0,0,1)')
    grad.addColorStop(0.72, 'rgba(0,0,0,0.85)')
    grad.addColorStop(1, 'rgba(0,0,0,0)')
  } else {
    grad.addColorStop(0, rgba(color, 0.98))
    grad.addColorStop(0.6, rgba(color, 0.92))
    grad.addColorStop(1, rgba(color, 0))
  }
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()

  if (!erasing && radius > 4) {
    // Bristles: a handful of small dabs pulled slightly off-axis.
    for (let b = 0; b < 4; b++) {
      const ang = hash(seed * 7.13 + b * 2.7) * Math.PI * 2
      const dist = r * (0.62 + hash(seed * 3.1 + b) * 0.42)
      const br = r * (0.1 + hash(seed + b * 5.5) * 0.16)
      ctx.fillStyle = rgba(color, 0.5)
      ctx.beginPath()
      ctx.arc(x + Math.cos(ang) * dist, y + Math.sin(ang) * dist, br, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

/**
 * Paints one stroke onto a context. Undo/redo and CLEAR ALL replay through this,
 * and it drives the very same StrokePainter the live pointer used, so a replay
 * reproduces the original stamps exactly instead of approximating them.
 */
export function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke, scale: number) {
  const pts = stroke.points
  if (!pts.length) return
  const painter = new StrokePainter(ctx, stroke, scale)
  for (let i = 1; i < pts.length; i++) painter.extend(pts[i])
  painter.end()
}

/** Live stroke painter: stamps only the new part of the curve as the pointer moves. */
export class StrokePainter {
  private ctx: CanvasRenderingContext2D
  private stroke: Stroke
  private scale: number
  private seed: number
  private last: Point
  private prev: Point | null = null
  private carry = 0

  constructor(ctx: CanvasRenderingContext2D, stroke: Stroke, scale: number) {
    this.ctx = ctx
    this.stroke = stroke
    this.scale = scale
    this.seed = stroke.seed
    this.last = stroke.points[0]
    const spec = brushById(stroke.brush)
    this.ctx.save()
    this.ctx.globalCompositeOperation = stroke.brush === 'eraser' ? 'destination-out' : 'source-over'
    stamp(this.ctx, this.last.x, this.last.y, spec.radius * scale, stroke.color, spec.softness, this.seed, stroke.brush === 'eraser')
  }

  extend(p: Point) {
    const spec = brushById(stroke_spec(this.stroke))
    const radius = spec.radius * this.scale
    const spacing = Math.max(0.8, radius * 0.22)
    const erasing = this.stroke.brush === 'eraser'
    const prev = this.last
    const a = this.prev ? { x: (this.prev.x + prev.x) / 2, y: (this.prev.y + prev.y) / 2 } : prev
    const b = { x: (prev.x + p.x) / 2, y: (prev.y + p.y) / 2 }
    const ctrl = prev
    const steps = Math.max(1, Math.ceil((Math.hypot(b.x - a.x, b.y - a.y) + 4) / spacing))
    for (let s = 1; s <= steps; s++) {
      const t = s / steps
      const mt = 1 - t
      const px = mt * mt * a.x + 2 * mt * t * ctrl.x + t * t * b.x
      const py = mt * mt * a.y + 2 * mt * t * ctrl.y + t * t * b.y
      this.carry += spacing
      if (this.carry < spacing * 0.98) continue
      this.carry = 0
      this.seed += 1
      stamp(this.ctx, px, py, radius, this.stroke.color, spec.softness, this.seed, erasing)
    }
    this.prev = prev
    this.last = p
  }

  end() {
    this.ctx.restore()
  }
}

function stroke_spec(s: Stroke): BrushId {
  return s.brush
}
