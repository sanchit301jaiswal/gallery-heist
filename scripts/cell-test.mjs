// The cell escape puzzle, against the real Room class: the board it hands out,
// the moves it accepts, and everything that has to clear the board afterwards.
import { Room } from '../server/game.js'
import { CELL } from '../shared/world.js'
import { solve, isSolved, BLANK } from './cell-solve.mjs'

let pass = 0, fail = 0
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log('PASS ', name, detail) }
  else { fail++; console.log('FAIL ', name, detail) }
}
const tick = (room, n = 1, dt = 0.05) => { for (let i = 0; i < n; i++) room.tick(dt) }
const act = (room, id, msg) => { const p = room.players.get(id); p.lastAction = 0; return room.act(id, msg) }

function room3() {
  const r = new Room('CELL01', { roles: 'fixed' })
  r.addPlayer('t1', 'Tia'); r.addPlayer('c1', 'Omar'); r.addPlayer('t2', 'Riya')
  r.setTeam('c1', 'security'); r.setTeam('t1', 'thief'); r.setTeam('t2', 'thief')
  r.start('t1')
  r.npcs.forEach(n => { n.x = 900; n.z = 900 })
  return r
}

/** officer grabs a thief in the act and locks them in the cell */
function lockup(r, thiefId, officerId) {
  const t = r.players.get(thiefId), c = r.players.get(officerId)
  t.x = 0; t.z = 0
  c.x = 0; c.z = 1.2
  t.exposedAt = Date.now()
  const a = act(r, officerId, { kind: 'arrest', target: thiefId })
  if (a.error) return a
  c.x = CELL.x; c.z = CELL.z
  return act(r, officerId, { kind: 'lockup' })
}

// --- what the cell hands out ---------------------------------------------
{
  const r = room3()
  const res = lockup(r, 't1', 'c1')
  const t = r.players.get('t1')
  ok('lockup succeeds', !res.error, res.error || '')
  ok('the cell hands out a board', !!t.cell)
  const tiles = t.cell.tiles
  ok('the board is nine slots', tiles.length === 9)
  ok('every piece appears once', new Set(tiles).size === 9 && tiles.every(v => v >= 0 && v <= 8))
  ok('the board is not already finished', !isSolved(tiles), tiles.join(','))
  ok('the empty slot is a slot on the board', t.cell.blank === tiles.indexOf(BLANK))
  ok('the board starts at zero moves', t.cell.moves === 0)
  ok('the board carries a painting to rebuild', typeof t.cell.seed === 'number')
  const solution = solve(tiles)
  ok('the board is solvable', !!solution, solution ? `${solution.length} moves` : 'no solution found')
  ok('the cell clock is longer than the arrest hold', t.detained > 25, `${t.detained}s`)
}

// --- moves ----------------------------------------------------------------
{
  const r = room3()
  lockup(r, 't1', 'c1')
  const t = r.players.get('t1')
  const G = Math.round(Math.sqrt(t.cell.tiles.length))   // 3x3 since the December update
  const far = [...Array(G * G).keys()].find(i =>
    Math.abs(Math.floor(i / G) - Math.floor(t.cell.blank / G)) +
    Math.abs((i % G) - (t.cell.blank % G)) > 1)
  const before = t.cell.tiles.slice()
  let res = act(r, 't1', { kind: 'cell', index: far })
  ok('a piece that is not next to the hole is refused', !!res.error, res.error || '')
  ok('a refused move does not change the board', t.cell.tiles.join() === before.join() && t.cell.moves === 0)

  const near = t.cell.blank - 1 >= 0 && Math.floor((t.cell.blank - 1) / G) === Math.floor(t.cell.blank / G)
    ? t.cell.blank - 1 : t.cell.blank + 1
  res = act(r, 't1', { kind: 'cell', index: near })
  ok('a piece next to the hole slides', !res.error && t.cell.moves === 1, JSON.stringify(res))
  ok('the hole moved into the slot the piece came from', t.cell.blank === near)
  ok('the piece is now in the old hole', t.cell.tiles[before.indexOf(BLANK)] === before[near])

  res = act(r, 'c1', { kind: 'cell', index: t.cell.blank })
  ok('someone who is not in the cell has no board to move', !!res.error, res.error || '')
  const free = r.players.get('t2')
  res = act(r, 't2', { kind: 'cell', index: 0 })
  ok('a thief walking the gallery cannot play the cell puzzle', !!res.error && !free.cell, res.error || '')
}

// --- finishing the picture opens the cell ---------------------------------
{
  const r = room3()
  lockup(r, 't1', 'c1')
  const t = r.players.get('t1')
  const path = solve(t.cell.tiles)
  let res = null
  for (const i of path) res = act(r, 't1', { kind: 'cell', index: i })
  ok('the last slide reports the picture finished', !!res && res.solved === true, JSON.stringify(res))
  ok('finishing the picture releases the thief', t.detained === 0)
  ok('the board is gone once it is finished', t.cell === null)
  ok('they are back on the gallery floor, not in the cell',
    Math.hypot(t.x - CELL.x, t.z - CELL.z) > CELL.r, `${t.x},${t.z}`)
  const ev = r.drainEvents().find(e => e.type === 'cell-escape')
  ok('the room announces the escape with the move count', !!ev && ev.id === 't1' && ev.moves === path.length,
    ev ? `${ev.moves} moves` : 'no event')
  ok('the officer is no longer carrying anyone', r.players.get('c1').carryingPlayer === null)
}

// --- two jailed players, and what a charge does mid-solve ------------------
{
  const r = room3()
  lockup(r, 't1', 'c1')
  lockup(r, 't2', 'c1')
  const t1 = r.players.get('t1'), t2 = r.players.get('t2')
  ok('both jailed players have a board', !!t1.cell && !!t2.cell)
  ok('the boards are different pictures of the same mess',
    t1.cell.tiles.join() !== t2.cell.tiles.join())
  const snap = r.snapshot()
  const v1 = snap.players.find(p => p.id === 't1'), v2 = snap.players.find(p => p.id === 't2')
  ok('both boards are in the snapshot, so every client can see them',
    v1.cell && v2.cell && v1.cell.tiles.length === 9 && v2.cell.tiles.length === 9)

  // t1 gets a few moves in, then t2 is charged out by... only a thief can
  // charge, and both thieves are locked up. Free t2 first, then have them
  // charge t1 mid-solve.
  const path = solve(t2.cell.tiles)
  act(r, 't2', { kind: 'cell', index: path[0] })
  ok('t2 is mid-solve', t2.cell && t2.cell.moves === 1)
  t2.detained = 0; t2.cell = null; t2.x = CELL.x; t2.z = CELL.z   // walked out by the clock
  act(r, 't1', { kind: 'cell', index: t1.cell.blank - 1 })
  const moves = t1.cell ? t1.cell.moves : 0
  ok('t1 is mid-solve', !!t1.cell && moves > 0, `${moves} moves`)
  t2.x = t1.x; t2.z = t1.z
  const res = act(r, 't2', { kind: 'charge' })
  ok('a charge frees the teammate mid-solve', !res.error && t1.detained === 0, res.error || '')
  ok('the charge takes the half-solved board with it', t1.cell === null)
  ok('and no escape is credited for a board nobody finished',
    !r.drainEvents().some(e => e.type === 'cell-escape'))
}

// --- the cell clock, the round end, and the next round ---------------------
{
  const r = room3()
  lockup(r, 't1', 'c1')
  const t = r.players.get('t1')
  ok('the board is up while the clock runs', !!t.cell)
  tick(r, 1600)                      // 80 seconds at 50 ms
  ok('the clock lets them out on its own', t.detained === 0)
  ok('the clock clears the board', t.cell === null)

  lockup(r, 't1', 'c1')
  ok('a fresh lockup hands out a fresh board', !!r.players.get('t1').cell)
  r.end('security')
  ok('the end of the round empties the cell', [...r.players.values()].every(p => p.cell === null))
  ok('the snapshot carries no board after the end',
    r.snapshot().players.every(p => p.cell === null))

  r.rematch('t1')
  r.start('t1')
  lockup(r, 't1', 'c1')
  ok('the next round can hand out a board again', !!r.players.get('t1').cell)
  r.resetRound()
  ok('a round reset clears every board', [...r.players.values()].every(p => p.cell === null))
}

// --- a reconnect keeps the same board --------------------------------------
{
  const r = room3()
  lockup(r, 't1', 'c1')
  const t = r.players.get('t1')
  const path = solve(t.cell.tiles)
  act(r, 't1', { kind: 'cell', index: path[0] })
  const board = t.cell.tiles.slice(), moves = t.cell.moves, at = t.cell.at
  tick(r, 100)                       // five seconds of the cell clock, then the drop
  const left = t.detained

  // exactly what the socket server's rejoin does: same player object, new id
  r.players.delete('t1')
  t.id = 't1b'
  r.players.set('t1b', t)
  const back = r.snapshot().players.find(p => p.id === 't1b')
  ok('a reconnect finds the same board', !!back.cell && back.cell.tiles.join() === board.join())
  ok('the move count survives the reconnect', back.cell.moves === moves)
  ok('the board is still the same board, not a reshuffle', back.cell.at === at)
  ok('the cell clock keeps running through the reconnect', back.detained > 0 && back.detained < 75,
    `${back.detained}s left, ${left}s at the drop`)
}

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
