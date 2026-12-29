/**
 * Likeness scoring for the forgery painting screen.
 *
 * The score answers one question: how much of the reference, weighted by how
 * much canvas each colour region occupies, has the player actually reproduced?
 *
 * Nothing here is time-based. It reads two bitmaps: the reference photo and the
 * player's paint layer. Both are downsampled to the same small grid, then
 * compared cell by cell.
 *
 * Two ideas make it behave like the real thing:
 *
 * 1. AREA WEIGHT. The reference is clustered into a small palette of colour
 *    regions. Every cell's weight is the share of the reference that its colour
 *    region covers. A cell in a background that fills 40% of the painting counts
 *    far more than a cell on an eye or a highlight. Painting a big colour mass
 *    right therefore moves the bar several points; painting a thin line of
 *    detail moves it a fraction of a point. That is exactly the "block in the
 *    big areas first, detail barely registers" rule the real game rewards.
 *
 * 2. PERCEPTUAL TOLERANCE. Colour difference uses the redmean formula (a cheap
 *    perceptual RGB distance) fed through a Gaussian. A hand-mixed match within
 *    ~15% of the reference colour scores ~0.75, an exact match 1.0, and a wrong
 *    colour drops to near zero. Unpainted cells score 0, so leaving canvas blank
 *    holds the bar down.
 */

export type RGB = [number, number, number]

export interface LikenessOptions {
  /** Longest side of the scoring grid, in cells. 64 keeps a 4k canvas cheap. */
  gridMax?: number
  /** How forgiving the colour match is. Larger = more forgiving. */
  tolerance?: number
  /** Weight floor for small regions, so fine detail still counts a little. */
  detailFloor?: number
}

export interface LikenessResult {
  /** 0-100, one decimal. */
  score: number
  /** Fraction of weighted cells that carry paint. */
  coverage: number
  /** Per-region breakdown, biggest region first. Used by the debug panel. */
  regions: { color: RGB; share: number; match: number }[]
  grid: { nx: number; ny: number }
}

const DEFAULTS: Required<LikenessOptions> = {
  gridMax: 64,
  tolerance: 4.2,
  detailFloor: 0.12,
}

/** redmean colour distance, normalised to roughly 0..1. */
export function colorDistance(a: RGB, b: RGB): number {
  const rmean = (a[0] + b[0]) / 2
  const dr = a[0] - b[0]
  const dg = a[1] - b[1]
  const db = a[2] - b[2]
  const d2 = (2 + rmean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rmean) / 256) * db * db
  // 765 is the distance between black and white under this metric.
  return Math.sqrt(d2) / 765
}

/** Gaussian match in 0..1. */
export function colorMatch(a: RGB, b: RGB, tolerance: number): number {
  const d = colorDistance(a, b)
  return Math.exp(-(d * tolerance) * (d * tolerance))
}

/**
 * Downsample an image or canvas into a flat RGBA buffer on the scoring grid.
 * `drawImage` does the area averaging for us, which is what keeps a 4-pixel
 * brush stroke from being judged at full resolution.
 */
export function rasterize(
  source: CanvasImageSource,
  sw: number,
  sh: number,
  nx: number,
  ny: number,
): ImageData {
  const c = document.createElement('canvas')
  c.width = nx
  c.height = ny
  const ctx = c.getContext('2d')!
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, sw, sh, 0, 0, nx, ny)
  return ctx.getImageData(0, 0, nx, ny)
}

/** k-means over the reference's cells, deterministic, cheap. */
function clusterReference(
  cells: RGB[],
  weights: number[],
  k: number,
  iterations = 6,
): { centers: RGB[]; assignment: number[]; shares: number[] } {
  // Seed from the luminance-sorted samples so the initial centres spread out.
  const order = cells
    .map((c, i) => ({ i, l: 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] }))
    .sort((a, b) => a.l - b.l)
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

export interface ScoreInput {
  reference: ImageData
  paint: ImageData
  options?: LikenessOptions
}

/**
 * Compare a paint layer against the reference on the same grid.
 * `reference` and `paint` must share dimensions.
 */
export function scoreLikeness({ reference, paint, options }: ScoreInput): LikenessResult {
  const opts = { ...DEFAULTS, ...(options || {}) }
  const { width: nx, height: ny } = reference

  const cells: RGB[] = []
  const blank: number[] = []
  for (let i = 0; i < nx * ny; i++) {
    const o = i * 4
    cells.push([reference.data[o], reference.data[o + 1], reference.data[o + 2]])
    blank.push(1)
  }

  const K = 8
  const { centers, assignment, shares } = clusterReference(cells, blank, K)
  const maxShare = Math.max(...shares, 1e-6)

  // Area weight: a cell inherits its colour region's share of the canvas.
  const weights = new Float32Array(nx * ny)
  for (let i = 0; i < nx * ny; i++) {
    const share = shares[assignment[i]] / maxShare
    weights[i] = opts.detailFloor + (1 - opts.detailFloor) * share
  }

  let num = 0
  let den = 0
  let painted = 0
  const regionNum = new Array(K).fill(0)
  const regionDen = new Array(K).fill(0)

  for (let i = 0; i < nx * ny; i++) {
    const o = i * 4
    const w = weights[i]
    den += w
    regionDen[assignment[i]] += w

    const alpha = paint.data[o + 3] / 255
    if (alpha < 0.35) continue // bare canvas scores nothing

    painted += w
    const m = colorMatch(cells[i], [paint.data[o], paint.data[o + 1], paint.data[o + 2]], opts.tolerance)
    num += w * m * Math.min(1, alpha / 0.75)
    regionNum[assignment[i]] += w * m
  }

  const raw = den > 0 ? num / den : 0

  const regions = centers
    .map((color, j) => ({
      color,
      share: shares[j],
      match: regionDen[j] > 0 ? regionNum[j] / regionDen[j] : 0,
    }))
    .sort((a, b) => b.share - a.share)

  return {
    score: Math.round(raw * 1000) / 10,
    coverage: den > 0 ? painted / den : 0,
    regions,
    grid: { nx, ny },
  }
}

/** Grid size for a canvas of a given pixel size. */
export function gridFor(width: number, height: number, max = 64): { nx: number; ny: number } {
  const scale = max / Math.max(width, height)
  return { nx: Math.max(8, Math.round(width * scale)), ny: Math.max(8, Math.round(height * scale)) }
}
