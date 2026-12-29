/**
 * Audit harness for the likeness scorer. Not part of the shipped screen.
 *
 *   /?forgescore=1
 *
 * Renders every painting the museum actually hangs, using the game's own
 * artTexture(seed), then scores four scenarios per painting with the shipped
 * scorer and exposes the table on window.__scoreReport.
 *
 *   1. flat fill, one for every palette colour
 *   2. honest block-in of the three largest colour masses
 *   3. full careful copy, limited only by the palette
 *   4. scribble, a random palette colour per cell
 */
import { useEffect, useState } from 'react'
// @ts-ignore
import { PAINTINGS } from '../../../shared/world.js'
import { artTexture } from '../../game/textures'
import { PALETTE } from './palette'
import { scoreLikeness, rasterize, gridFor, analyzeReference } from './likeness'

function mulberry(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function nearest(rgb: number[]) {
  let best = PALETTE[0]
  let bd = Infinity
  for (const p of PALETTE) {
    const d = (p.rgb[0] - rgb[0]) ** 2 + (p.rgb[1] - rgb[1]) ** 2 + (p.rgb[2] - rgb[2]) ** 2
    if (d < bd) {
      bd = d
      best = p
    }
  }
  return best
}

function blank(nx: number, ny: number) {
  const d = new ImageData(nx, ny)
  return d
}

function fillAll(nx: number, ny: number, rgb: number[]) {
  const d = blank(nx, ny)
  for (let i = 0; i < nx * ny; i++) {
    d.data[i * 4] = rgb[0]
    d.data[i * 4 + 1] = rgb[1]
    d.data[i * 4 + 2] = rgb[2]
    d.data[i * 4 + 3] = 255
  }
  return d
}

function setCell(d: ImageData, i: number, rgb: number[], alpha = 255) {
  d.data[i * 4] = rgb[0]
  d.data[i * 4 + 1] = rgb[1]
  d.data[i * 4 + 2] = rgb[2]
  d.data[i * 4 + 3] = alpha
}

export interface AuditRow {
  id: string
  title: string
  seed: number
  flatMax: number
  flatMaxColour: string
  flatMedian: number
  blockIn: number
  blockInBase: number
  blockInBreadth: number
  fullCopy: number
  copyBase: number
  copyVariety: number
  topShares: number[]
  twoColour: number
  threeBand: number
  overshoot: number
  mf1: number
  mf2Variety: number
  mf2Base: number
  top2Blobs: string[]
  mf2: number
  mf3: number
  mf4: number
  floodDab: number
  floodStripe: number
  scribble: number
}

export function ScoreHarness() {
  const [rows, setRows] = useState<AuditRow[]>([])
  const [done, setDone] = useState(false)

  useEffect(() => {
    const out: AuditRow[] = []
    for (const p of PAINTINGS) {
      const tex = artTexture(p.seed)
      const src = tex.image as HTMLCanvasElement
      const W = src.width
      const H = src.height
      const { nx, ny } = gridFor(W, H, 64)
      const refData = rasterize(src, W, H, nx, ny)
      const analysis = analyzeReference(refData)
      const { centers, assignment, shares, cells } = analysis

      // 1. every palette colour, flat
      const flats: { id: string; score: number }[] = []
      for (const c of PALETTE) {
        const paint = fillAll(nx, ny, c.rgb)
        flats.push({ id: c.id, score: scoreLikeness({ reference: refData, paint, analysis }).score })
      }
      const sorted = flats.map(f => f.score).sort((a, b) => a - b)
      const top = flats.reduce((a, b) => (b.score > a.score ? b : a))

      // 2. honest block-in: the three biggest masses, each filled with the
      // nearest palette colour, everything else left bare
      const order = centers.map((_, j) => j).sort((a, b) => shares[b] - shares[a]).slice(0, 3)
      const blockPaint = blank(nx, ny)
      for (let i = 0; i < nx * ny; i++) {
        if (order.includes(assignment[i])) setCell(blockPaint, i, nearest(cells[i]).rgb)
      }

      // 2b. two-colour fill, placed correctly: the two biggest masses only
      const twoPaint = blank(nx, ny)
      const top2 = order.slice(0, 2)
      for (let i = 0; i < nx * ny; i++) {
        if (top2.includes(assignment[i])) setCell(twoPaint, i, nearest(cells[i]).rgb)
      }

      // 2c. three-band blocking-in: three horizontal stripes in the top three
      // colours, with no regard for where those masses actually are
      const bandPaint = blank(nx, ny)
      const bandCols = order.map(j => nearest(centers[j]).rgb)
      for (let i = 0; i < nx * ny; i++) {
        const row = Math.floor(i / nx)
        const band = Math.min(2, Math.floor((row / ny) * 3))
        setCell(bandPaint, i, bandCols[band])
      }

      // 2c2. mass fills the way a player actually does it: for the k biggest
      // masses, each filled with the single palette colour nearest its centre
      const massFillResult = (k: number) => {
        const d = blank(nx, ny)
        const use = order.slice(0, k)
        for (let i = 0; i < nx * ny; i++) {
          const r = assignment[i]
          if (use.includes(r)) setCell(d, i, nearest(centers[r]).rgb)
        }
        return scoreLikeness({ reference: refData, paint: d, analysis })
      }
      const massFill = (k: number) => massFillResult(k).score

      // 2c3. accidental overshoot: the biggest mass painted perfectly, plus 3%
      // of the next mass in the same blob, the way a brush slips over an edge
      const overPaint = blank(nx, ny)
      const blob0 = nearest(centers[order[0]]).rgb
      for (let i = 0; i < nx * ny; i++) if (assignment[i] === order[0]) setCell(overPaint, i, blob0)
      let spilled = 0
      // 3% OF the neighbouring mass, which is what "a brush slipped over the
      // edge" means, not 3% of the whole canvas
      const secondCells = assignment.filter(a => a === order[1]).length
      const spillTarget = Math.max(1, Math.round(secondCells * 0.03))
      for (let i = 0; i < nx * ny && spilled < spillTarget; i++) {
        if (assignment[i] === order[1]) {
          setCell(overPaint, i, blob0)
          spilled++
        }
      }

      // 2d. flood + one dab: the dominant colour over the whole sheet, then a
      // single small patch of a contrasting colour to try to switch variety on
      const domRgb = nearest(centers[order[0]]).rgb
      const farColour = PALETTE.reduce((a, b) => {
        const da = (a.rgb[0] - domRgb[0]) ** 2 + (a.rgb[1] - domRgb[1]) ** 2 + (a.rgb[2] - domRgb[2]) ** 2
        const db = (b.rgb[0] - domRgb[0]) ** 2 + (b.rgb[1] - domRgb[1]) ** 2 + (b.rgb[2] - domRgb[2]) ** 2
        return db > da ? b : a
      }, PALETTE[0])
      const dabPaint = fillAll(nx, ny, domRgb)
      for (let dy = 0; dy < 4; dy++) {
        for (let dx = 0; dx < 4; dx++) {
          const i = (Math.floor(ny / 2) + dy) * nx + Math.floor(nx / 2) + dx
          if (i < nx * ny) setCell(dabPaint, i, farColour.rgb)
        }
      }

      // 2e. two close colours, flood plus stripes: the dominant colour flooded,
      // the second region's colour in horizontal stripes wherever it lands
      const stripePaint = fillAll(nx, ny, domRgb)
      const secondRgb = nearest(centers[order[1]]).rgb
      for (let i = 0; i < nx * ny; i++) {
        const row = Math.floor(i / nx)
        if (row % 3 === 0) setCell(stripePaint, i, secondRgb)
      }

      // 3. full copy: every cell in its nearest palette colour
      const copyPaint = blank(nx, ny)
      for (let i = 0; i < nx * ny; i++) setCell(copyPaint, i, nearest(cells[i]).rgb)

      // 4. scribble: random palette colour per cell
      const rnd = mulberry(p.seed * 31 + 7)
      const scribblePaint = blank(nx, ny)
      for (let i = 0; i < nx * ny; i++) setCell(scribblePaint, i, PALETTE[Math.floor(rnd() * PALETTE.length)].rgb)

      const bi = scoreLikeness({ reference: refData, paint: blockPaint, analysis })
      const cp = scoreLikeness({ reference: refData, paint: copyPaint, analysis })
      out.push({
        id: p.id,
        title: p.title,
        seed: p.seed,
        flatMax: top.score,
        flatMaxColour: top.id,
        flatMedian: Math.round(sorted[Math.floor(sorted.length / 2)] * 10) / 10,
        blockIn: bi.score,
        blockInBase: Math.round(bi.base * 100) / 100,
        blockInBreadth: Math.round(bi.breadth * 100) / 100,
        fullCopy: cp.score,
        copyBase: Math.round(cp.base * 100) / 100,
        copyVariety: Math.round(cp.variety * 100) / 100,
        topShares: order.map(j => Math.round(shares[j] * 100) / 100),
        twoColour: scoreLikeness({ reference: refData, paint: twoPaint, analysis }).score,
        overshoot: scoreLikeness({ reference: refData, paint: overPaint, analysis }).score,
        mf1: massFill(1),
        mf2Variety: massFillResult(2).variety,
        mf2Base: massFillResult(2).base,
        top2Blobs: order.slice(0, 2).map(j => nearest(centers[j]).id),
        mf2: massFill(2),
        mf3: massFill(3),
        mf4: massFill(4),
        floodDab: scoreLikeness({ reference: refData, paint: dabPaint, analysis }).score,
        floodStripe: scoreLikeness({ reference: refData, paint: stripePaint, analysis }).score,
        threeBand: scoreLikeness({ reference: refData, paint: bandPaint, analysis }).score,
        scribble: scoreLikeness({ reference: refData, paint: scribblePaint, analysis }).score,
      })
    }
    const summary = {
      paintings: out.length,
      flatMaxWorst: Math.max(...out.map(r => r.flatMax)),
      blockInMin: Math.min(...out.map(r => r.blockIn)),
      blockInMedian: median(out.map(r => r.blockIn)),
      fullCopyMin: Math.min(...out.map(r => r.fullCopy)),
      fullCopyMedian: median(out.map(r => r.fullCopy)),
      scribbleMax: Math.max(...out.map(r => r.scribble)),
      twoColourMax: Math.max(...out.map(r => r.twoColour)),
      threeBandMax: Math.max(...out.map(r => r.threeBand)),
      overshootMin: Math.min(...out.map(r => r.overshoot)),
      mf1Max: Math.max(...out.map(r => r.mf1)),
      mf2Min: Math.min(...out.map(r => r.mf2)),
      mf3Min: Math.min(...out.map(r => r.mf3)),
      monotonicViolations: out.filter(r => r.mf2 < r.mf1 - 0.5 || r.mf3 < r.mf2 - 0.5 || r.mf4 < r.mf3 - 0.5).map(r => r.title),
      floodDabMax: Math.max(...out.map(r => r.floodDab)),
      floodStripeMax: Math.max(...out.map(r => r.floodStripe)),
    }
    ;(window as any).__scoreReport = { rows: out, summary }
    setRows(out)
    setDone(true)
  }, [])

  return (
    <div style={{ position: 'fixed', inset: 0, overflow: 'auto', background: '#0a0806', color: '#f2e8d2', font: '12px ui-monospace, monospace', padding: 16 }}>
      <h3 style={{ margin: '0 0 10px' }}>Likeness audit {done ? '(done)' : '(running)'}</h3>
      <table cellPadding={5} style={{ borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <th align="left">painting</th>
            <th>flat max</th>
            <th>worst colour</th>
            <th>block-in</th>
            <th>base</th>
            <th>breadth</th>
            <th>copy</th>
            <th>c.base</th>
            <th>c.var</th>
            <th>top3 share</th>
            <th>2-colour</th>
            <th>3-band</th>
            <th>1 mass</th>
            <th>2 mass</th>
            <th>3 mass</th>
            <th>4 mass</th>
            <th>flood+dab</th>
            <th>flood+stripe</th>
            <th>scribble</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.id}>
              <td align="left">{r.title}</td>
              <td align="right">{r.flatMax.toFixed(1)}</td>
              <td align="right">{r.flatMaxColour}</td>
              <td align="right">{r.blockIn.toFixed(1)}</td>
              <td align="right">{r.blockInBase.toFixed(2)}</td>
              <td align="right">{r.blockInBreadth.toFixed(2)}</td>
              <td align="right">{r.fullCopy.toFixed(1)}</td>
              <td align="right">{r.copyBase.toFixed(2)}</td>
              <td align="right">{r.copyVariety.toFixed(2)}</td>
              <td align="right">{r.topShares.join('/')}</td>
              <td align="right">{r.twoColour.toFixed(1)}</td>
              <td align="right">{r.threeBand.toFixed(1)}</td>
              <td align="right">{r.mf1.toFixed(1)}</td>
              <td align="right">{r.mf2.toFixed(1)}</td>
              <td align="right">{r.mf3.toFixed(1)}</td>
              <td align="right">{r.mf4.toFixed(1)}</td>
              <td align="right">{r.floodDab.toFixed(1)}</td>
              <td align="right">{r.floodStripe.toFixed(1)}</td>
              <td align="right">{r.scribble.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function median(a: number[]) {
  const s = [...a].sort((x, y) => x - y)
  return Math.round(s[Math.floor(s.length / 2)] * 10) / 10
}
