import { useEffect, useMemo } from 'react'
import { live, net, closeCell } from '../store'
import { artDataUrl } from '../game/textures'
import { sfx } from '../game/audio'
import './cell.css'

/**
 * The cell escape puzzle, matched to the reference game: the thief is locked in
 * the barred cell with a picture on the wall cut into a 3x3 board, one piece
 * missing, and clicks the pieces to slide them into place. Finishing the
 * picture works the lock loose and the cell opens.
 *
 * The board is the authority's, not this component's: the tiles, the empty slot
 * and the move count all come down in the snapshot, so two clients see the same
 * board, a refresh does not reshuffle it, and a click is only a request to
 * slide one piece.
 */
// The grid comes from the board the authority sent, never from a number typed
// here. When the reference went from sixteen pieces to nine, a hardcoded 4 here
// would have laid nine tiles out in four columns and nobody would have seen it
// until a build went out.
const BLANK = -1        // the hole is whatever slot holds the value the server sends

function gridOf(tiles: number[]) {
  return Math.max(2, Math.round(Math.sqrt(tiles.length)))
}

function adjacent(i: number, blank: number, n: number) {
  const r1 = Math.floor(i / n), c1 = i % n
  const r2 = Math.floor(blank / n), c2 = blank % n
  return Math.abs(r1 - r2) + Math.abs(c1 - c2) === 1
}

function pieceStyle(image: string, t: number, n: number): React.CSSProperties {
  const row = Math.floor(t / n), col = t % n
  return {
    backgroundImage: `url(${image})`,
    backgroundSize: `${n * 100}% ${n * 100}%`,
    backgroundPosition: `${(col * 100) / (n - 1)}% ${(row * 100) / (n - 1)}%`,
  }
}

export function CellPuzzle() {
  const me = live.snap?.players.find(p => p.id === live.myId) || null
  const cell = me?.cell || null
  const seed = cell?.seed ?? 0
  const image = useMemo(() => artDataUrl(seed, 512, 512), [seed])

  // the mouse is captured by the game canvas while you play: let it go, or
  // there is no cursor to click the pieces with
  useEffect(() => {
    if (typeof document !== 'undefined') document.exitPointerLock?.()
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); closeCell() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (!me || !cell) return null
  const tiles = cell.tiles
  const moves = cell.moves
  const seconds = Math.max(0, Math.ceil(me.detained))

  const n = gridOf(tiles)
  const hole = tiles[cell.blank]

  const slide = (i: number) => {
    if (tiles[i] === hole) return
    if (!adjacent(i, cell.blank, n)) { sfx.click(); return }
    sfx.click()
    net.sendAction('cell', { index: i })
  }

  return (
    <div className="cell-root">
      <div className="cell-glow" />
      <div className="cell-head">
        <button className="cell-esc" onClick={closeCell} title="Back to the cell">
          <span className="key">ESC</span><b>EXIT</b>
        </button>
        <h1 className="cell-title">Click the pieces to slide them and complete the picture</h1>
        <div className="cell-ref-wrap">
          <div className="cell-ref"><img src={image} alt="the picture on the cell wall" /></div>
          <div className="cell-plaques">
            <div className="cell-plaque"><span>Time</span><b>{seconds}</b></div>
            <div className="cell-plaque"><span>Moves</span><b>{moves}</b></div>
          </div>
        </div>
      </div>

      <div className="cell-stage">
        <div className="cell-frame">
          <div className="cell-grid" style={{ gridTemplateColumns: `repeat(${n}, 1fr)`, gridTemplateRows: `repeat(${n}, 1fr)` }}>
            {tiles.map((t: number, i: number) => t === hole ? (
              <div key={i} className="cell-slot" data-slot={i} />
            ) : (
              <button
                key={i}
                className={'cell-piece' + (adjacent(i, cell.blank, n) ? ' can-slide' : '')}
                data-slot={i}
                data-tile={t}
                style={pieceStyle(image, t, n)}
                onClick={() => slide(i)}
                aria-label={`piece ${t + 1}`}
              />
            ))}
          </div>
        </div>
        <p className="cell-note">
          Finish the picture to work the lock loose. The cell clock lets you out at zero anyway.
        </p>
      </div>
    </div>
  )
}
