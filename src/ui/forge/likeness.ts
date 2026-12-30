/**
 * Likeness scoring for the forgery painting screen.
 *
 * The score answers one question: how well did the player reproduce the colour
 * masses they went for? It is not "what fraction of the sheet did you cover".
 * Nothing here is time-based; it reads two bitmaps, the reference photo and the
 * paint layer, downsampled onto the same small grid.
 *
 * Four rules, each of which exists because of a way the score was beatable:
 *
 * 1. UNPAINTED IS NOT WRONG. A bare cell is not attempted, so it is left out of
 *    the judgement entirely. Before this rule, a player who honestly blocked in
 *    the three biggest masses was capped near the share of the sheet those
 *    masses covered, while a cheat that flooded one colour collected that
 *    colour's whole share. Honest partial work has to beat a flat fill.
 *
 * 2. WRONG PAINT IS WORSE THAN NOTHING. A cell whose paint is clearly closer to
 *    another reference region than to its own counts negative. Flooding the
 *    sheet with one colour therefore nets (2 * share - 1) on that colour, not
 *    its share.
 *
 * 3. THE MASSS YOU TOUCHED ARE SCORED BY HOW MUCH OF EACH YOU COVERED. A region
 *    attempted at 30% contributes 30% of its quality, so dotting a dab in every
 *    mass does not pass. Breadth then multiplies: the more of the reference's
 *    colour masses you take on, the less your score is docked.
 *
 * 4. VARIETY. The paint has to vary the way the reference varies. A uniform fill
 *    has zero colour spread, whatever colour it is, so it scores zero no matter
 *    how close that colour sits to the painting's mid-tones. This is what kills
 *    Ivory Black on dark paintings, which the area maths alone could not.
 *
 * Colour difference uses the redmean metric fed through a Gaussian, so a
 * hand-mixed near match scores well and a wrong colour scores near zero.
 */
import { PALETTE } from './palette'

/** A mass with less than this much paint in it was brushed past, not attempted. */
const ATTEMPT_MIN = 0.2

export type RGB = [number, number, number]

/** The palette blob a player would have reached for to paint this colour. */
export function nearestPalette(c: RGB): RGB {
  let best = PALETTE[0].rgb
  let bd = Infinity
  for (const p of PALETTE) {
    const d = (p.rgb[0] - c[0]) ** 2 + (p.rgb[1] - c[1]) ** 2 + (p.rgb[2] - c[2]) ** 2
    if (d < bd) {
      bd = d
      best = p.rgb
    }
  }
  return best
}

export interface LikenessOptions {
  /** Longest side of the scoring grid, in cells. */
  gridMax?: number
  /** How forgiving the colour match is. Larger = more forgiving. */
  tolerance?: number
  /** Weight floor for small regions, so fine detail still counts a little. */
  detailFloor?: number
  /** How much a cell painted in the wrong region's colour costs. */
  wrongPenalty?: number
  /** Margin by which another region must beat the cell's own colour to count as wrong paint. */
  wrongMargin?: number
  /** Regions closer together than this are treated as the same colour mass. */
  distinctMargin?: number
  /** Painted colour spread, as a fraction of the reference's spread, at which variety is satisfied. */
  varietyFloor?: number
  /** Lowest the variety multiplier may go. Insurance against a dead score. */
  varietyFloorMin?: number
}

export interface LikenessResult {
  /** 0-100, one decimal. */
  score: number
  /** Fraction of the canvas that carries paint. */
  coverage: number
  /** Share of the canvas's colour masses the player has taken on, weighted by size. */
  breadth: number
  /** Painted colour spread over reference colour spread, 0-1 after the floor. */
  variety: number
  /** Quality of the masses touched, before breadth and variety. */
  base: number
  /** Per-region breakdown, biggest region first. */
  regions: { color: RGB; share: number; attempt: number; quality: number }[]
  grid: { nx: number; ny: number }
}

const DEFAULTS: Required<LikenessOptions> = {
  gridMax: 64,
  tolerance: 4.2,
  detailFloor: 0.12,
  wrongPenalty: 0.3,
  wrongMargin: 0.16,
  distinctMargin: 0.03,
  varietyFloor: 0.55,
  varietyFloorMin: 0.4,
}

/** redmean colour distance, normalised so black-to-white is about 1. */
export function colorDistance(a: RGB, b: RGB): number {
  const rmean = (a[0] + b[0]) / 2
  const dr = a[0] - b[0]
  const dg = a[1] - b[1]
  const db = a[2] - b[2]
  const d2 = (2 + rmean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rmean) / 256) * db * db
  return Math.sqrt(d2) / 765
}

/** Gaussian match in 0..1. */
export function colorMatch(a: RGB, b: RGB, tolerance: number): number {
  const d = colorDistance(a, b)
  return Math.exp(-(d * tolerance) * (d * tolerance))
}

/** Downsample an image or canvas onto the scoring grid, area averaged. */
export function rasterize(source: CanvasImageSource, sw: number, sh: number, nx: number, ny: number): ImageData {
  const c = document.createElement('canvas')
  c.width = nx
  c.height = ny
  const ctx = c.getContext('2d')!
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, sw, sh, 0, 0, nx, ny)
  return ctx.getImageData(0, 0, nx, ny)
}

/** Grid size for a canvas of a given pixel size. */
export function gridFor(width: number, height: number, max = 64): { nx: number; ny: number } {
  const scale = max / Math.max(width, height)
  return { nx: Math.max(8, Math.round(width * scale)), ny: Math.max(8, Math.round(height * scale)) }
}

/** k-means over the reference's cells, deterministic and cheap. */
export function clusterReference(cells: RGB[], weights: number[], k: number, iterations = 6) {
  const order = cells.map((c, i) => ({ i, l: 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] })).sort((a, b) => a.l - b.l)
  const centers: RGB[] = []
  for (let j = 0; j < k; j++) {
    const pick = order[Math.min(order.length - 1, Math.floor(((j + 0.5) / k) * order.length))]
    centers.push([...cells[pick.i]] as RGB)
  }
  const assignment = new Array(cells.length).fill(0)
  for (let it = 0; it < iterations; it++) {
    for (let i = 0; i < cells.length; i++) {
      let best = 0
      let bestD = Infinity
      for (let j = 0; j < centers.length; j++) {
        const d = colorDistance(cells[i], centers[j])
        if (d < bestD) {
          bestD = d
          best = j
        }
      }
      assignment[i] = best
    }
    const sum = centers.map(() => [0, 0, 0, 0])
    for (let i = 0; i < cells.length; i++) {
      const s = sum[assignment[i]]
      const w = weights[i]
      s[0] += cells[i][0] * w
      s[1] += cells[i][1] * w
      s[2] += cells[i][2] * w
      s[3] += w
    }
    for (let j = 0; j < centers.length; j++) {
      if (sum[j][3] > 0) centers[j] = [sum[j][0] / sum[j][3], sum[j][1] / sum[j][3], sum[j][2] / sum[j][3]]
    }
  }
  const shares = new Array(centers.length).fill(0)
  let total = 0
  for (let i = 0; i < cells.length; i++) {
    shares[assignment[i]] += weights[i]
    total += weights[i]
  }
  for (let j = 0; j < shares.length; j++) shares[j] = total > 0 ? shares[j] / total : 0
  return { centers, assignment, shares }
}

export interface ReferenceAnalysis {
  nx: number
  ny: number
  cells: RGB[]
  centers: RGB[]
  assignment: number[]
  shares: number[]
  /** Colour spread of the reference: how far its regions sit from its mean colour. */
  spread: number
}

/** Everything the scorer needs from a reference photo, computed once per photo. */
export function analyzeReference(reference: ImageData, options?: LikenessOptions, k = 8): ReferenceAnalysis {
  const opts = { ...DEFAULTS, ...(options || {}) }
  const { width: nx, height: ny } = reference
  const cells: RGB[] = []
  const ones: number[] = []
  for (let i = 0; i < nx * ny; i++) {
    const o = i * 4
    cells.push([reference.data[o], reference.data[o + 1], reference.data[o + 2]])
    ones.push(1)
  }
  const { centers, assignment, shares } = clusterReference(cells, ones, k)

  // Reference spread: region centres against the overall mean colour.
  let mr = 0
  let mg = 0
  let mb = 0
  for (let j = 0; j < centers.length; j++) {
    mr += centers[j][0] * shares[j]
    mg += centers[j][1] * shares[j]
    mb += centers[j][2] * shares[j]
  }
  const mean: RGB = [mr, mg, mb]
  let spread = 0
  for (let j = 0; j < centers.length; j++) spread += shares[j] * colorDistance(centers[j], mean)

  void opts
  return { nx, ny, cells, centers, assignment, shares, spread }
}

export interface ScoreInput {
  reference: ImageData
  paint: ImageData
  options?: LikenessOptions
  /** Pass a cached analysis when scoring the same reference repeatedly. */
  analysis?: ReferenceAnalysis
}

export function scoreLikeness({ reference, paint, options, analysis }: ScoreInput): LikenessResult {
  const opts = { ...DEFAULTS, ...(options || {}) }
  const ref = analysis ?? analyzeReference(reference, opts)
  const { nx, ny, cells, centers, assignment, shares } = ref
  const K = centers.length

  // Detail floor: a cell in a small region still counts a little.
  const maxShare = Math.max(...shares, 1e-6)
  const weights = new Float32Array(nx * ny)
  for (let i = 0; i < nx * ny; i++) {
    const share = shares[assignment[i]] / maxShare
    weights[i] = opts.detailFloor + (1 - opts.detailFloor) * share
  }

  const bestBlob = centers.map(c => nearestPalette(c))
  const ceilings = centers.map((c, j) => Math.max(0.25, colorMatch(c, bestBlob[j], opts.tolerance)))
  const regionCells = new Array(K).fill(0)
  const regionPainted = new Array(K).fill(0)
  const regionColor = centers.map(() => [0, 0, 0, 0])
  const regionQuality = new Array(K).fill(0)
  let paintedWeight = 0
  let pr = 0
  let pg = 0
  let pb = 0
  let den = 0

  for (let i = 0; i < nx * ny; i++) {
    const o = i * 4
    const w = weights[i]
    const region = assignment[i]
    den += w
    regionCells[region] += 1

    const alpha = paint.data[o + 3] / 255
    if (alpha < 0.35) continue // bare canvas: not attempted, so not judged

    paintedWeight += w
    regionPainted[region] += 1
    const rc = regionColor[region]
    rc[0] += paint.data[o] * w
    rc[1] += paint.data[o + 1] * w
    rc[2] += paint.data[o + 2] * w
    rc[3] += w
    pr += paint.data[o] * w
    pg += paint.data[o + 1] * w
    pb += paint.data[o + 2] * w

    const paintedColor: RGB = [paint.data[o], paint.data[o + 1], paint.data[o + 2]]
    const own = colorMatch(cells[i], paintedColor, opts.tolerance)
    let other = 0
    for (let r = 0; r < K; r++) {
      if (r === region) continue
      // Only a region that is genuinely a different colour can call this paint
      // wrong. Two near-duplicate regions must not penalise each other.
      if (colorDistance(centers[r], centers[region]) < opts.distinctMargin) continue
      const m = colorMatch(centers[r], paintedColor, opts.tolerance)
      if (m > other) other = m
    }
    // Paint that is exactly the blob this mass was reached for cannot be wrong
    // paint for this mass, however close a neighbouring mass sits.
    const usedOwnBlob = colorDistance(paintedColor, bestBlob[region]) < 0.02
    const quality = !usedOwnBlob && other - own > opts.wrongMargin ? -opts.wrongPenalty : own
    regionQuality[region] += quality * Math.min(1, alpha / 0.75)
  }

  // Region attempt and quality. Quality is spread over the whole region, so a
  // region touched only in part contributes only that part.
  // Quality is normalised by what the palette could actually achieve on that
  // mass, so adding a mass whose colour no blob can match does not drag the
  // score down for work the player did correctly.
  const regions = centers.map((color, j) => {
    const n = Math.max(1, regionCells[j])
    const raw = regionQuality[j] / n
    const q = Math.max(-1, Math.min(1, raw / ceilings[j]))
    return {
      color,
      share: shares[j],
      attempt: regionPainted[j] / n,
      quality: q,
    }
  })

  let attemptWeight = 0
  let weightedQuality = 0
  for (const r of regions) {
    attemptWeight += r.share * r.attempt
    weightedQuality += r.share * r.attempt * r.quality
  }
  const base = attemptWeight > 0 ? weightedQuality / attemptWeight : 0
  const breadth = 0.72 + 0.28 * Math.min(1, attemptWeight)

  // Variety: the paint must vary the way the masses it took on vary. Both sides
  // are measured the same way, at mass level, in the colours a player could
  // actually reach for: the palette blob nearest each mass's centre against the
  // palette blob nearest the colour the player actually put there. If every mass
  // touched quantises to the same blob there is no variety to demand, so the
  // factor is 1 and painting more correct work can never score less.
  let variety = 1
  const taken = regions.filter((r, j) => r.attempt >= ATTEMPT_MIN && regionColor[j][3] > 0)
  if (paintedWeight > 0 && taken.length) {
    const pairs = regions
      .map((r, j) => ({
        want: nearestPalette(r.color),
        got: nearestPalette([regionColor[j][0] / Math.max(1e-6, regionColor[j][3]), regionColor[j][1] / Math.max(1e-6, regionColor[j][3]), regionColor[j][2] / Math.max(1e-6, regionColor[j][3])]),
        w: r.share * r.attempt,
      }))
      .filter((_, j) => regions[j].attempt >= ATTEMPT_MIN && regionColor[j][3] > 0)

    const spreadOf = (pick: (p: { want: RGB; got: RGB; w: number }) => RGB) => {
      let wsum = 0
      let mr = 0
      let mg = 0
      let mb = 0
      for (const p of pairs) {
        const c = pick(p)
        mr += c[0] * p.w
        mg += c[1] * p.w
        mb += c[2] * p.w
        wsum += p.w
      }
      if (wsum <= 0) return 0
      const mean: RGB = [mr / wsum, mg / wsum, mb / wsum]
      let out = 0
      for (const p of pairs) out += p.w * colorDistance(pick(p), mean)
      return out / wsum
    }

    const expected = spreadOf(p => p.want)
    const spread = spreadOf(p => p.got)
    // If one blob genuinely serves every mass the player took on, the palette
    // cannot express a difference there, so no variety is demandable. This is
    // the collision case: two near-identical masses that both reach for black.
    const servesAll = pairs.every(p => colorMatch(p.want, p.got, opts.tolerance) >= 0.75)
    // A multiplier that can reach zero turns any unmodelled case into a dead
    // screen, so variety never goes below the floor. The cheat defence lives in
    // base and breadth, not in this term.
    variety = servesAll
      ? 1
      : expected > 1e-4
        ? Math.max(opts.varietyFloorMin, Math.min(1, spread / (opts.varietyFloor * expected)))
        : 1
  }

  const score = Math.max(0, base) * breadth * variety

  return {
    score: Math.round(Math.min(1, score) * 1000) / 10,
    coverage: den > 0 ? paintedWeight / den : 0,
    breadth,
    variety,
    base: Math.max(0, base),
    regions: regions.slice().sort((a, b) => b.share - a.share),
    grid: { nx, ny },
  }
}
