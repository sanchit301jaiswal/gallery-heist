import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { PALETTE, BRUSHES, brushById, type BrushId, type PaintColor } from './palette'
import { drawStroke, StrokePainter, type Point, type Stroke } from './paint'
import { scoreLikeness, rasterize, gridFor } from './likeness'
import './forge.css'

export interface ForgeTarget {
  id: string
  title?: string
  /** Image URL or data URL of the photograph the thief took. */
  image: string
}

export interface ForgeResult {
  targetId: string
  /** 0-100, one decimal. */
  likeness: number
  threshold: number
  passed: boolean
  /** PNG data URL of the finished canvas, transparent where unpainted. */
  image: string
  strokes: number
}

export interface ForgePaintingProps {
  /** Works the thief photographed. CHANGE cycles through them. */
  targets: ForgeTarget[]
  /** Pass line for this round, 0-100. Set by the host. */
  threshold: number
  initialTargetId?: string
  onCancel: () => void
  onFinish: (result: ForgeResult) => void
  /** Extra class on the full-screen root. */
  className?: string
}

const LONG_SIDE = 1000
const SEGMENTS = 10

function clamp01(v: number) {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

export function ForgePainting({
  targets,
  threshold,
  initialTargetId,
  onCancel,
  onFinish,
  className,
}: ForgePaintingProps) {
  const [targetIndex, setTargetIndex] = useState(() => {
    const i = targets.findIndex(t => t.id === initialTargetId)
    return i >= 0 ? i : 0
  })
  const target = targets[targetIndex] || targets[0] || null

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null)
  const painterRef = useRef<StrokePainter | null>(null)
  const liveRef = useRef<Stroke | null>(null)
  const strokesRef = useRef<Stroke[]>([])
  const redoRef = useRef<Stroke[]>([])
  const rafRef = useRef(0)
  const lastScoreAt = useRef(0)
  const refImgRef = useRef<HTMLImageElement | null>(null)
  const sizeRef = useRef({ w: 0, h: 0 })

  const [refImg, setRefImg] = useState<HTMLImageElement | null>(null)
  const [color, setColor] = useState<PaintColor>(PALETTE[6])
  const [brush, setBrush] = useState<BrushId>('thick')
  const [score, setScore] = useState(0)
  const [coverage, setCoverage] = useState(0)
  const [strokeCount, setStrokeCount] = useState(0)
  const [redoCount, setRedoCount] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)
  const [cancelArmed, setCancelArmed] = useState(false)
  const [cursor, setCursor] = useState<{ x: number; y: number; on: boolean }>({ x: 0, y: 0, on: false })
  const [view, setView] = useState({ w: 0, h: 0 })
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const barRef = useRef<HTMLDivElement | null>(null)

  const passing = score >= threshold
  const spec = brushById(brush)

  // ---- reference loading -------------------------------------------------
  useEffect(() => {
    if (!target) return
    let dead = false
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      if (dead) return
      const scale = LONG_SIDE / Math.max(img.naturalWidth, img.naturalHeight)
      const w = Math.round(img.naturalWidth * scale)
      const h = Math.round(img.naturalHeight * scale)
      sizeRef.current = { w, h }
      refImgRef.current = img
      setRefImg(img)
    }
    img.src = target.image
    return () => {
      dead = true
    }
  }, [target?.id])

  // ---- canvas setup ------------------------------------------------------
  useLayoutEffect(() => {
    if (!refImg) return
    const c = canvasRef.current
    if (!c) return
    const { w, h } = sizeRef.current
    if (c.width !== w || c.height !== h) {
      c.width = w
      c.height = h
    }
    const ctx = c.getContext('2d')!
    ctx.clearRect(0, 0, w, h)
    ctxRef.current = ctx
    strokesRef.current = []
    redoRef.current = []
    setStrokeCount(0)
    setRedoCount(0)
    setScore(0)
    setCoverage(0)
    setNotice(null)
    setCancelArmed(false)
  }, [refImg, target?.id])

  // ---- on-screen size: fit the sheet into its box, never distort it ------
  useLayoutEffect(() => {
    const el = wrapRef.current
    if (!el || !refImg) return
    const fit = () => {
      const { w, h } = sizeRef.current
      const bw = el.clientWidth - 6
      const bh = el.clientHeight - (barRef.current?.offsetHeight ?? 0) - 74
      if (bw <= 0 || bh <= 0 || !w || !h) return
      const s = Math.min(bw / w, bh / h)
      setView({ w: Math.round(w * s), h: Math.round(h * s) })
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [refImg])

  // ---- scoring -----------------------------------------------------------
  const computeScore = useCallback(() => {
    const ctx = ctxRef.current
    const ref = refImgRef.current
    if (!ctx || !ref) return
    const { w, h } = sizeRef.current
    const { nx, ny } = gridFor(w, h, 64)
    const refData = rasterize(ref, ref.naturalWidth, ref.naturalHeight, nx, ny)
    const paintData = rasterize(ctx.canvas, w, h, nx, ny)
    const res = scoreLikeness({ reference: refData, paint: paintData })
    setScore(res.score)
    setCoverage(res.coverage)
    return res.score
  }, [])

  const scheduleScore = useCallback(
    (immediate = false) => {
      if (immediate) {
        lastScoreAt.current = performance.now()
        computeScore()
        return
      }
      if (performance.now() - lastScoreAt.current < 110) return
      if (rafRef.current) return
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = 0
        lastScoreAt.current = performance.now()
        computeScore()
      })
    },
    [computeScore],
  )

  useEffect(() => {
    // A reference change re-scores against the new photo, keeping the paint.
    if (refImg) computeScore()
  }, [refImg, computeScore])

  // ---- history -----------------------------------------------------------
  const repaint = useCallback(() => {
    const ctx = ctxRef.current
    if (!ctx) return
    const { w, h } = sizeRef.current
    ctx.clearRect(0, 0, w, h)
    for (const s of strokesRef.current) drawStroke(ctx, s, w / LONG_SIDE)
    setStrokeCount(strokesRef.current.length)
    setRedoCount(redoRef.current.length)
    scheduleScore(true)
  }, [scheduleScore])

  const undo = useCallback(() => {
    const s = strokesRef.current.pop()
    if (!s) return
    redoRef.current.push(s)
    setNotice(null)
    repaint()
  }, [repaint])

  const redo = useCallback(() => {
    const s = redoRef.current.pop()
    if (!s) return
    strokesRef.current.push(s)
    repaint()
  }, [repaint])

  const clearAll = useCallback(() => {
    if (!strokesRef.current.length) return
    redoRef.current = []
    strokesRef.current = []
    setRedoCount(0)
    setNotice(null)
    repaint()
  }, [repaint])

  // ---- painting ----------------------------------------------------------
  const toCanvas = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const c = canvasRef.current!
    const r = c.getBoundingClientRect()
    return {
      x: ((e.clientX - r.left) / r.width) * c.width,
      y: ((e.clientY - r.top) / r.height) * c.height,
    }
  }

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    const ctx = ctxRef.current
    if (!ctx) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = toCanvas(e)
    const stroke: Stroke = {
      brush,
      color: color.rgb,
      points: [p],
      seed: Math.floor(Math.random() * 9999) + 1,
    }
    liveRef.current = stroke
    painterRef.current = new StrokePainter(ctx, stroke, sizeRef.current.w / LONG_SIDE)
    setNotice(null)
    setCancelArmed(false)
  }

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current
    if (c) {
      const r = c.getBoundingClientRect()
      setCursor({ x: e.clientX - r.left, y: e.clientY - r.top, on: true })
    }
    const live = liveRef.current
    const painter = painterRef.current
    if (!live || !painter) return
    const p = toCanvas(e)
    const last = live.points[live.points.length - 1]
    if (Math.hypot(p.x - last.x, p.y - last.y) < 0.6) return
    live.points.push(p)
    painter.extend(p)
    scheduleScore()
  }

  const endStroke = () => {
    const live = liveRef.current
    const painter = painterRef.current
    if (!live || !painter) return
    painter.end()
    liveRef.current = null
    painterRef.current = null
    strokesRef.current.push(live)
    redoRef.current = []
    setStrokeCount(strokesRef.current.length)
    setRedoCount(0)
    scheduleScore(true)
  }

  // ---- keyboard ----------------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'z' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        e.shiftKey ? redo() : undo()
      } else if (e.key === 'Escape') {
        e.preventDefault()
        handleCancel()
      } else if (e.key === '[') setBrush(b => (b === 'thin' ? 'normal' : b === 'normal' ? 'thick' : b === 'thick' ? 'eraser' : 'thin'))
      else if (e.key === ']') setBrush(b => (b === 'eraser' ? 'thick' : b === 'thick' ? 'normal' : b === 'normal' ? 'thin' : 'eraser'))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // ---- exit paths --------------------------------------------------------
  function handleCancel() {
    if (strokesRef.current.length && !cancelArmed) {
      setCancelArmed(true)
      setNotice('Press CANCEL again to throw this forgery away.')
      return
    }
    onCancel()
  }

  function handleFinish() {
    const live = computeScore() ?? score
    if (live < threshold) {
      setNotice(
        `Too rough to pass as the original. You are at ${live.toFixed(1)}% and the gallery needs ${threshold.toFixed(0)}%. ` +
          `Block in the big colour areas with THICK; fine detail barely moves the bar.`,
      )
      return
    }
    const c = canvasRef.current
    if (!c || !target) return
    onFinish({
      targetId: target.id,
      likeness: live,
      threshold,
      passed: true,
      image: c.toDataURL('image/png'),
      strokes: strokesRef.current.length,
    })
  }

  function cycleTarget() {
    if (targets.length < 2) {
      setNotice('Only one photograph in the camera. Change is available once you have shot more than one work.')
      return
    }
    setTargetIndex(i => (i + 1) % targets.length)
  }

  const filled = Math.round((clamp01(score / 100) * SEGMENTS * 100) / 100)

  const cursorSize = useMemo(() => {
    const c = canvasRef.current
    if (!c) return 0
    const r = c.getBoundingClientRect()
    return (spec.radius * 2 * r.width) / c.width
  }, [spec.radius, refImg, cursor.on])

  if (!target) return null

  return (
    <div
      className={'forge-root ' + (className || '')}
      data-likeness={score}
      data-coverage={coverage.toFixed(3)}
      data-strokes={strokeCount}
      data-threshold={threshold}
      data-brush={brush}
    >
      <div className="forge-room" aria-hidden />
      <div className="forge-table">
        <div className="forge-tube tube-a" aria-hidden />
        <div className="forge-tube tube-b" aria-hidden />
        <div className="forge-tube tube-c" aria-hidden />

        {/* palette */}
        <div className="forge-palette" role="group" aria-label="Paint palette">
          {PALETTE.map(c => {
            const on = c.id === color.id
            return (
              <button
                key={c.id}
                type="button"
                className={'blob' + (on ? ' on' : '')}
                title={c.name}
                aria-label={c.name}
                aria-pressed={on}
                data-color={c.id}
                onClick={() => {
                  setColor(c)
                  if (brush === 'eraser') setBrush('normal')
                }}
                style={{
                  background: `radial-gradient(circle at 38% 32%, rgb(${Math.min(255, c.rgb[0] + 14)},${Math.min(255, c.rgb[1] + 14)},${Math.min(255, c.rgb[2] + 14)}) 0%, rgb(${c.rgb[0]},${c.rgb[1]},${c.rgb[2]}) 58%, rgb(${Math.max(0, c.rgb[0] - 18)},${Math.max(0, c.rgb[1] - 18)},${Math.max(0, c.rgb[2] - 18)}) 100%)`,
                }}
              >
                <i />
              </button>
            )
          })}
        </div>

        {/* middle column: reference photo above the brush panel */}
        <div className="forge-panel">
        <div className="forge-photo-wrap">
          <div className="forge-photo">
            <img src={target.image} alt={target.title || 'Reference photograph'} draggable={false} />
            <span className="photo-tape" aria-hidden />
          </div>
          <button type="button" className="photo-caption" onClick={cycleTarget} data-action="change">
            REFERENCE PHOTO
            <b>CHANGE</b>
            {targets.length > 1 && <em>{targetIndex + 1}/{targets.length}</em>}
          </button>
        </div>

        {/* brush controls */}
        <div className="forge-brushes">
          <div className="brush-title">BRUSH</div>
          <div className="brush-grid">
            {BRUSHES.map(b => (
              <button
                key={b.id}
                type="button"
                className={'brush' + (brush === b.id ? ' on' : '')}
                onClick={() => setBrush(b.id)}
                data-brush-id={b.id}
                aria-pressed={brush === b.id}
                title={b.id === 'eraser' ? 'Eraser' : `${b.label} brush`}
              >
                <span className="brush-disc">
                  <HandGlyph id={b.id} />
                </span>
                <span className="brush-name">{b.label}</span>
              </button>
            ))}
          </div>
          <div className="forge-history">
            <button type="button" className="round" onClick={undo} disabled={!strokeCount} title="Undo" data-action="undo">
              <svg viewBox="0 0 24 24" width="18" height="18"><path d="M9 5 4 10l5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /><path d="M4 10h9a6 6 0 0 1 0 12h-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            </button>
            <button type="button" className="round" onClick={redo} disabled={!redoCount} title="Redo" data-action="redo">
              <svg viewBox="0 0 24 24" width="18" height="18"><path d="m15 5 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /><path d="M20 10h-9a6 6 0 0 0 0 12h3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            </button>
            <button type="button" className="clear" onClick={clearAll} disabled={!strokeCount} data-action="clear">
              CLEAR ALL
            </button>
          </div>
        </div>

        {/* canvas */}
        </div>

        <div className="forge-canvas-wrap" ref={wrapRef}>
                    {/* likeness */}
          <div className="forge-likeness" ref={barRef}>
          <div className="lk-head">
            <span>LIKENESS</span>
            <b className={passing ? 'pass' : ''} data-testid="likeness" data-likeness-value={score}>
              {score.toFixed(1)}%
            </b>
          </div>
          <div className="lk-bar" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={score} aria-label="Likeness">
            {Array.from({ length: SEGMENTS }).map((_, i) => (
              <span key={i} className={'lk-seg' + (i < filled ? ' on' : '')} />
            ))}
            <span className="lk-threshold" style={{ left: `${clamp01(threshold / 100) * 100}%` }} title={`Pass line ${threshold.toFixed(0)}%`}>
              <i />
            </span>
          </div>
          <div className="lk-foot">
            <span>PASS LINE {threshold.toFixed(0)}%</span>
            <span>{passing ? 'CLEARS THE LINE' : `${Math.max(0, threshold - score).toFixed(1)} SHORT`}</span>
          </div>
        </div>

          <div className="canvas-sheet">
            <canvas
              ref={canvasRef}
              className={'forge-canvas' + (brush === 'eraser' ? ' erasing' : '')}
              style={view.w ? { width: view.w, height: view.h } : { width: 0, height: 0 }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endStroke}
              onPointerCancel={endStroke}
              onPointerLeave={() => setCursor(c => ({ ...c, on: false }))}
              data-testid="forge-canvas"
            />
            {cursor.on && (
              <span
                className="brush-cursor"
                style={{ left: cursor.x, top: cursor.y, width: cursorSize, height: cursorSize, background: brush === 'eraser' ? 'transparent' : `rgb(${color.rgb[0]},${color.rgb[1]},${color.rgb[2]})` }}
                aria-hidden
              />
            )}
          </div>
        </div>

        {notice && <div className="forge-notice" role="status" data-testid="forge-notice">{notice}</div>}

        <div className="forge-actions">
          <button type="button" className={'forge-btn cancel' + (cancelArmed ? ' armed' : '')} onClick={handleCancel} data-action="cancel">
            {cancelArmed ? 'DISCARD?' : 'CANCEL'}
          </button>
          <button
            type="button"
            className={'forge-btn finish' + (passing ? ' ready' : '')}
            onClick={handleFinish}
            data-action="finish"
          >
            FINISH
            <em>{passing ? 'hand the fake over' : `${threshold.toFixed(0)}% to pass`}</em>
          </button>
        </div>
      </div>
    </div>
  )
}

function HandGlyph({ id }: { id: BrushId }) {
  const fingers = id === 'thin' ? 1 : id === 'normal' ? 2 : id === 'thick' ? 3 : 4
  const heights = [7, 9, 8, 6]
  return (
    <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden>
      {/* palm */}
      <path d="M10 17h12a3 3 0 0 1 3 3v4a6 6 0 0 1-6 6h-6a6 6 0 0 1-6-6v-4a3 3 0 0 1 3-3z" fill="currentColor" />
      {/* fingers */}
      {Array.from({ length: fingers }).map((_, i) => (
        <rect
          key={i}
          x={10.5 + i * 3.3}
          y={16 - heights[i] - (i === 0 || i === 3 ? 1 : 2)}
          width="2.9"
          height={heights[i] + 6}
          rx="1.45"
          fill="currentColor"
        />
      ))}
      {/* thumb */}
      <path d="M9.5 20c-2 0-3.2 1-3.2 2.4 0 1.6 1.4 2.6 3.2 2.6h1.6V20z" fill="currentColor" />
    </svg>
  )
}

export default ForgePainting
