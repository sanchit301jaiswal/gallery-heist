// Solver for the cell wall puzzle (3x3 sliding picture, one empty slot - the
// reference's board since its December update; ours shipped 4x4 until tonight).
//
// The proof has to actually finish the picture in a browser, so it needs a real
// solution for whatever board the authority hands out. IDA* with the Manhattan
// distance plus linear conflict heuristic: the boards are produced by 40 legal
// slides from the finished picture, so the optimum is around 20-25 moves and
// this finds it in well under a second.

export const N = 3
export const BLANK = N * N - 1

const NEIGH = []
for (let i = 0; i < N * N; i++) {
  const row = Math.floor(i / N), col = i % N
  const out = []
  if (row > 0) out.push(i - N)
  if (row < N - 1) out.push(i + N)
  if (col > 0) out.push(i - 1)
  if (col < N - 1) out.push(i + 1)
  NEIGH.push(out)
}

// DIST[value][slot]
const DIST = []
for (let v = 0; v < N * N; v++) {
  const row = []
  for (let s = 0; s < N * N; s++) {
    row.push(Math.abs(Math.floor(v / N) - Math.floor(s / N)) + Math.abs((v % N) - (s % N)))
  }
  DIST.push(row)
}

function heuristic(tiles) {
  let h = 0
  for (let s = 0; s < N * N; s++) {
    const v = tiles[s]
    if (v === BLANK) continue
    h += DIST[v][s]
  }
  // linear conflict: two tiles in their goal line, in the wrong order, cost at
  // least two extra moves
  for (let r = 0; r < N; r++) {
    for (let a = 0; a < N; a++) {
      const va = tiles[r * N + a]
      if (va === BLANK || Math.floor(va / N) !== r) continue
      for (let b = a + 1; b < N; b++) {
        const vb = tiles[r * N + b]
        if (vb === BLANK || Math.floor(vb / N) !== r) continue
        if (va > vb) h += 2
      }
    }
  }
  for (let c = 0; c < N; c++) {
    for (let a = 0; a < N; a++) {
      const va = tiles[a * N + c]
      if (va === BLANK || va % N !== c) continue
      for (let b = a + 1; b < N; b++) {
        const vb = tiles[b * N + c]
        if (vb === BLANK || vb % N !== c) continue
        if (va > vb) h += 2
      }
    }
  }
  return h
}

const FOUND = -1

/**
 * @param {number[]} start 16 slots, value = tile, BLANK for the empty slot
 * @returns {number[] | null} the slots to click, in order (each is the piece
 *   that slides into the empty slot)
 */
export function solve(start, { maxNodes = 3_000_000, maxMs = 30_000 } = {}) {
  const tiles = start.slice()
  let blank = tiles.indexOf(BLANK)
  const path = []
  let nodes = 0
  const started = Date.now()
  let aborted = false

  const dfs = (g, bound, prev) => {
    if (++nodes > maxNodes || ((nodes & 2047) === 0 && Date.now() - started > maxMs)) {
      aborted = true
      return Infinity
    }
    const hv = heuristic(tiles)
    const f = g + hv
    if (f > bound) return f
    if (hv === 0) return FOUND
    let min = Infinity
    for (const nb of NEIGH[blank]) {
      if (nb === prev) continue
      tiles[blank] = tiles[nb]; tiles[nb] = BLANK
      const wasBlank = blank
      blank = nb
      path.push(nb)
      const t = dfs(g + 1, bound, wasBlank)
      if (t === FOUND) return FOUND
      if (t < min) min = t
      path.pop()
      blank = wasBlank
      tiles[nb] = tiles[blank]; tiles[blank] = BLANK
      if (aborted) return Infinity
    }
    return min
  }

  let bound = heuristic(tiles)
  while (true) {
    const t = dfs(0, bound, -1)
    if (t === FOUND) return path.slice()
    if (t === Infinity || aborted) return null
    bound = t
  }
}

export function isSolved(tiles) {
  for (let i = 0; i < N * N; i++) if (tiles[i] !== i) return false
  return true
}

/** a board made the way the room makes one: 40 legal slides from the picture */
export function scramble(slides = 40, rand = Math.random) {
  const tiles = Array.from({ length: N * N }, (_, i) => i)
  let blank = BLANK, last = -1
  for (let s = 0; s < slides; s++) {
    const opts = NEIGH[blank].filter(i => i !== last)
    const pick = opts[Math.floor(rand() * opts.length)]
    tiles[blank] = tiles[pick]; tiles[pick] = BLANK
    last = blank; blank = pick
  }
  return tiles
}
