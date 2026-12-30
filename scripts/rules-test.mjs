// Rules test for the reference-matched mechanics: behavioural detection, the
// three-arrest budget, wrong arrests, and the thief charge.
import { Room } from '../server/game.js'

let pass = 0, fail = 0
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log('PASS ', name, detail) }
  else { fail++; console.log('FAIL ', name, detail) }
}
const tick = (room, n = 1, dt = 0.05) => { for (let i = 0; i < n; i++) room.tick(dt) }
const act = (room, id, msg) => { const p = room.players.get(id); p.lastAction = 0; return room.act(id, msg) }
const fresh = () => {
  const r = new Room('RULES1', { roles: 'fixed' })
  r.addPlayer('t1', 'Tia'); r.addPlayer('c1', 'Omar')
  r.setTeam('c1', 'security'); r.start('t1')
  r.npcs.forEach(n => { n.x = 900; n.z = 900 })
  const t = r.players.get('t1'), c = r.players.get('c1')
  t.x = 0; t.z = 4; c.x = 0; c.z = 6
  return { r, t, c }
}

// --- detection is behavioural -------------------------------------------
{
  const { r, t, c } = fresh()
  ok('a thief standing still is not exposed', t.exposedAt === 0)
  r.input('t1', { x: 0, z: 1, run: true })
  ok('running marks you exposed', Date.now() - t.exposedAt < 500)
  r.input('t1', { x: 0, z: 1, run: false })
  tick(r, 2)
  const snap = r.snapshot()
  const view = snap.players.find(p => p.id === 't1')
  ok('the snapshot carries the exposed flag', view.exposed === true)
  ok('there is no suspicion meter in the snapshot', view.suspicion === undefined)
}

// --- arrests need a tell, and they cost one of three --------------------
{
  const { r, t, c } = fresh()
  ok('an officer starts with three arrests', c.arrestsLeft === 3)
  let res = act(r, 'c1', { kind: 'arrest', target: 't1' })
  ok('arresting someone behaving normally is refused', !!res.error, res.error)
  ok('a wrong arrest spends one', c.arrestsLeft === 2, `left ${c.arrestsLeft}`)

  t.exposedAt = Date.now()                       // caught in the act
  res = act(r, 'c1', { kind: 'arrest', target: 't1' })
  ok('arresting someone in the act works', !res.error && t.detained > 0, JSON.stringify(res))
  ok('a good arrest also spends one', c.arrestsLeft === 1, `left ${c.arrestsLeft}`)
}

// --- carrying a roll is always a tell -----------------------------------
{
  const { r, t, c } = fresh()
  t.carrying = 'p1'
  const res = act(r, 'c1', { kind: 'arrest', target: 't1' })
  ok('carrying a rolled canvas is enough to be grabbed', !res.error && t.detained > 0)
}

// --- visitors are fair game, and grabbing one is the mistake ------------
{
  const { r, t, c } = fresh()
  r.npcs.forEach((n, i) => { if (i === 0) { n.x = c.x; n.z = c.z + 1 } })
  const npc = r.npcs[0]
  const res = act(r, 'c1', { kind: 'arrest', target: npc.id })
  ok('you can grab a visitor', !res.error && res.wrong === true, JSON.stringify(res))
  ok('grabbing a visitor spends an arrest', c.arrestsLeft === 2)
  ok('and counts as a wrong arrest', c.wrongArrests === 1)
}

// --- three wrong arrests and security is fired --------------------------
{
  const { r, t, c } = fresh()
  r.npcs.forEach((n, i) => { if (i === 0) { n.x = c.x; n.z = c.z + 1 } })
  const npc = r.npcs[0]
  act(r, 'c1', { kind: 'arrest', target: npc.id })
  act(r, 'c1', { kind: 'arrest', target: npc.id })
  act(r, 'c1', { kind: 'arrest', target: npc.id })
  ok('three wrong arrests end it for security', r.state === 'ended' && r.winner === 'thieves',
    `${r.state}/${r.winner}`)
}

// --- no arrests left -----------------------------------------------------
{
  const { r, t, c } = fresh()
  c.arrestsLeft = 0
  t.exposedAt = Date.now()
  const res = act(r, 'c1', { kind: 'arrest', target: 't1' })
  ok('with the budget spent you cannot arrest', !!res.error, res.error)
}

// --- charge frees a teammate -------------------------------------------
{
  const { r, t, c } = fresh()
  r.addPlayer('t2', 'Bea'); r.setTeam('t2', 'thief')
  const t2 = r.players.get('t2')
  t2.x = t.x; t2.z = t.z
  t2.detained = 1; t2.jailed = true
  const res = act(r, 't1', { kind: 'charge' })
  ok('charging frees a jailed teammate', !res.error && t2.detained === 0, JSON.stringify(res))
  const again = act(r, 't1', { kind: 'charge' })
  ok('the charge has a cooldown', !!again.error, again.error)
}

// --- the old security chores are gone -----------------------------------
{
  const { r, c } = fresh()
  const a = act(r, 'c1', { kind: 'inspect' })
  const b = act(r, 'c1', { kind: 'restore' })
  ok('inspect no longer exists', !!a.error, a.error)
  ok('restore no longer exists', !!b.error, b.error)
}


// --- the five-step thief loop -------------------------------------------
// Tools are physical pickups now; scripts/items-test.mjs covers the search and
// take chain, so here they are handed straight over and this block stays about
// the heist rules themselves.
{
  const { r, t } = fresh()
  const world = await import('../shared/world.js')
  const paint = world.PAINTINGS[0]
  const give = (type) => {
    const it = [...r.items.values()].find(i => i.type === type && !i.holder)
    if (!it) throw new Error('no ' + type + ' in the world')
    it.holder = 't1'; it.container = null; t.items.push(it.id)
    return it
  }
  const putDown = (type) => act(r, 't1', { kind: 'drop', slot: t.items.findIndex(id => r.items.get(id)?.type === type) })

  give('knife')
  t.x = paint.pos[0]; t.z = paint.pos[2] + 1.2
  let res = act(r, 't1', { kind: 'cut' })
  ok('you cannot cut without a forgery', !!res.error, res.error)
  give('paints')
  t.forgeries[paint.id] = 71
  putDown('paints')
  res = act(r, 't1', { kind: 'cut' })
  ok('cutting takes the original as a roll', !res.error && t.carrying === paint.id, JSON.stringify(res))
  ok('the frame is left empty', r.paintings.get(paint.id).state === 'cut')
  ok('cutting is a tell', Date.now() - t.exposedAt < 500)
  give('tape')                     // slots: knife + tape, the roll is in hand
  res = act(r, 't1', { kind: 'tape' })
  ok('taping hangs the forgery', !res.error && r.paintings.get(paint.id).state === 'fake',
    `${JSON.stringify(res)} state ${r.paintings.get(paint.id).state}`)
  ok('the forgery quality is recorded', r.paintings.get(paint.id).fakeQuality === 71)

  // the throw is a real aim vector now: aim at the open doors, and let the same
  // throwPath the client previews pick the charge that reaches them
  t.x = 0; t.z = world.VAN.bay.z - 4.4
  const ax = world.VAN.bay.x - t.x, az = world.VAN.bay.z - t.z
  const am = Math.hypot(ax, az)
  let charged = 0
  for (let pw = 0.05; pw <= 1.0001; pw += 0.05) {
    if (world.throwPath(t.x, t.z, ax / am, az / am, pw).banked) { charged = pw; break }
  }
  ok('a charge that the preview says reaches the doors exists', charged > 0, `power ${charged.toFixed(2)}`)
  const wide = act(r, 't1', { kind: 'throw', x: 1, z: 0.15, power: charged })
  ok('a wide throw misses and leaves the roll on the floor', wide.ok && wide.banked === false && t.carrying === null,
    JSON.stringify(wide))
  ok('and the roll is recoverable, not lost', r.loose.length === 1, `loose ${r.loose.length}`)
  t.x = r.loose[0].x; t.z = r.loose[0].z   // walk over to it
  const back = act(r, 't1', { kind: 'pickup' })
  ok('the missed roll can be picked back up', back.ok && t.carrying === paint.id, JSON.stringify(back))
  t.x = 0; t.z = world.VAN.bay.z - 4.4      // back to the throwing spot
  const bx = world.VAN.bay.x - t.x, bz = world.VAN.bay.z - t.z
  const bm = Math.hypot(bx, bz)
  let bankPower = 0
  for (let pw = 0.05; pw <= 1.0001; pw += 0.05) {
    if (world.throwPath(t.x, t.z, bx / bm, bz / bm, pw).banked) { bankPower = pw; break }
  }
  res = act(r, 't1', { kind: 'throw', x: bx, z: bz, power: bankPower })
  ok('throwing the roll into the van banks it', !res.error && res.banked === true && t.carrying === null, JSON.stringify(res))
  ok('and the delivered count moves', r.scores.thieves === 1, `delivered ${r.scores.thieves}`)
}


// --- grab, carry, cell --------------------------------------------------
{
  const { r, t, c } = fresh()
  const world = await import('../shared/world.js')
  t.exposedAt = Date.now()
  let res = act(r, 'c1', { kind: 'arrest', target: 't1' })
  ok('an arrest puts the thief over your shoulder', !res.error && c.carryingPlayer === 't1', JSON.stringify(res))
  ok('and the thief knows they are carried', t.carriedBy === 'c1')
  tick(r, 2)
  ok('the carried thief moves with the guard', Math.abs(t.x - c.x) < 0.01 && Math.abs(t.z - c.z) < 0.01)
  res = act(r, 'c1', { kind: 'lockup' })
  ok('you cannot lock someone up away from the cell', !!res.error, res.error)
  c.x = world.CELL.x; c.z = world.CELL.z
  tick(r, 1)
  res = act(r, 'c1', { kind: 'lockup' })
  ok('at the cell they are locked up', !res.error && c.carryingPlayer === null, JSON.stringify(res))
  ok('and it counts as a good arrest', c.stats.arrests === 1)
}

// --- a charge frees someone the guard is carrying -----------------------
{
  const { r, t, c } = fresh()
  r.addPlayer('t2', 'Bea'); r.setTeam('t2', 'thief')
  const t2 = r.players.get('t2')
  t2.x = t.x; t2.z = t.z
  t.exposedAt = Date.now()
  act(r, 'c1', { kind: 'arrest', target: 't1' })
  tick(r, 1)
  const res = act(r, 't2', { kind: 'charge' })
  ok('charging frees a carried teammate', !res.error && t.detained === 0 && c.carryingPlayer === null,
    JSON.stringify(res))
}

// --- roles are dealt at random, not picked ------------------------------
{
  const r = new Room('DEAL01')
  r.addPlayer('a', 'Ana'); r.addPlayer('b', 'Ben'); r.addPlayer('c', 'Cyd')
  const picked = r.setTeam('a', 'security')
  ok('a client cannot pick a side', !!picked.error, picked.error)
  r.setSettings('a', { guards: 1 })
  r.start('a')
  const teams = [...r.players.values()].map(p => p.team)
  const thieves = teams.filter(t => t === 'thief').length
  const guards = teams.filter(t => t === 'security').length
  ok('three players deal two thieves and one guard', thieves === 2 && guards === 1, `${thieves}/${guards}`)
  ok('every player got a side', teams.every(t => t === 'thief' || t === 'security'))
  ok('the snapshot reports the deal', r.snapshot().deal?.thieves === 2, JSON.stringify(r.snapshot().deal))
  // odd counts always fall to the thieves
  const r2 = new Room('DEAL02')
  for (const id of ['a', 'b', 'c', 'd', 'e']) r2.addPlayer(id, id)
  r2.setSettings('a', { guards: 2 })
  r2.start('a')
  const g2 = [...r2.players.values()].filter(p => p.team === 'security').length
  ok('five players with two guards leaves three thieves', g2 === 2, `guards ${g2}`)
}

// --- the cell: who counts as jailed, and the fallback timer -------------
{
  const { r, t, c } = fresh()
  // a second thief keeps the round alive once the first one is in the cell
  r.addPlayer('t2', 'Bea'); r.setTeam('t2', 'thief')
  const world = await import('../shared/world.js')
  t.exposedAt = Date.now()
  act(r, 'c1', { kind: 'arrest', target: 't1' })
  ok('a carried thief is not in the cell yet', r.isJailed(t) === false)
  c.x = world.CELL.x; c.z = world.CELL.z
  tick(r, 1)
  act(r, 'c1', { kind: 'lockup' })
  ok('a locked up thief reads as jailed', r.isJailed(t) === true)
  ok('the snapshot says jailed', r.snapshot().players.find(p => p.id === 't1').jailed === true)
  ok('jailedThieves lists them for the cell screen', r.jailedThieves().some(x => x.id === 't1'))
  // the fallback timer stays: the cell screen owns it, this file must not remove it.
  // the cell clock is 75s (CELL_TIME) because a 4x4 board takes a person longer
  // than the old 25s detention, so the clock is the fallback and not the puzzle
  tick(r, 1400)                       // 70 seconds
  ok('70 seconds in, they are still in the cell', r.isJailed(t) === true)
  tick(r, 200)                        // past the 75 second cell clock
  ok('the fallback timer still lets them out', t.detained === 0 && r.isJailed(t) === false)
}

// --- security wins by jailing every thief -------------------------------
{
  const { r, t, c } = fresh()
  r.addPlayer('t2', 'Bea'); r.setTeam('t2', 'thief')
  const t2 = r.players.get('t2')
  const world = await import('../shared/world.js')
  for (const thief of [t, t2]) {
    thief.exposedAt = Date.now()
    c.x = thief.x; c.z = thief.z
    act(r, 'c1', { kind: 'arrest', target: thief.id })
    c.x = world.CELL.x; c.z = world.CELL.z
    tick(r, 1)
    act(r, 'c1', { kind: 'lockup' })
  }
  tick(r, 1)
  ok('the reason is on the room for the results screen', r.endReason === 'jailed', String(r.endReason))
  ok('jailing the last thief wins it for security', r.state === 'ended' && r.winner === 'security',
    `${r.state}/${r.winner}`)
}

// --- the clock running out with thieves free ----------------------------
{
  const { r, t, c } = fresh()
  r.timeLeft = 0.01
  tick(r, 1)
  ok('time expiring with thieves on their feet is a security win', r.winner === 'security', `${r.winner}`)
  ok('and the clock is the stated reason', r.endReason === 'clock', String(r.endReason))
}

// --- [E] examine the painting -------------------------------------------
{
  const { r, t, c } = fresh()
  const world = await import('../shared/world.js')
  const paint = world.PAINTINGS[0]
  c.x = paint.pos[0]; c.z = paint.pos[2] + 1.4
  let res = act(r, 'c1', { kind: 'examine' })
  ok('a guard can examine an untouched work', !res.error && res.verdict === 'original', JSON.stringify(res))
  const st = r.paintings.get(paint.id)
  st.state = 'fake'; st.fakeQuality = 44
  res = act(r, 'c1', { kind: 'examine' })
  ok('the brushwork gives a forgery away', !res.error && res.verdict === 'fake', JSON.stringify(res))
  ok('and the guard now knows that frame', st.fakeSeenBy.includes('c1'), JSON.stringify(st.fakeSeenBy))
  ok('the snapshot carries who has seen it', r.snapshot().paintings.find(p => p.id === paint.id).fakeSeenBy.includes('c1'))
  st.state = 'cut'
  res = act(r, 'c1', { kind: 'examine' })
  ok('an empty frame reads as empty', res.verdict === 'empty', JSON.stringify(res))
  t.x = paint.pos[0]; t.z = paint.pos[2] + 1.4
  const thiefTry = act(r, 't1', { kind: 'examine' })
  ok('a thief cannot examine the works', !!thiefTry.error, thiefTry.error)
}

// --- no invented scoring left in the rules ------------------------------
{
  const { r } = fresh()
  const snap = r.snapshot()
  ok('no per-painting point value in the snapshot', snap.paintings.every(p => p.value === undefined))
  ok('no points in the player stats', snap.players.every(p => p.stats.value === undefined))
  ok('the security count is a count, not points', snap.scores.security === 0)
  ok('the show items dev flag is gone', snap.settings.showItems === undefined)
}

// --- colours are dealt, and only the host may pin one -------------------
{
  const r = new Room('COLOUR')
  r.addPlayer('a', 'Ana'); r.addPlayer('b', 'Ben'); r.addPlayer('c', 'Cyd')
  const selfPick = r.setColor('b', 3, 'b')
  ok('a player cannot choose their colour', !!selfPick.error, selfPick.error)
  const hostPick = r.setColor('b', 3, 'a')
  ok('the host can pin a colour for anyone', !hostPick.error && r.players.get('b').colorIndex === 3, JSON.stringify(hostPick))
  const selfRole = r.setTeam('b', 'security', 'b')
  ok('a player cannot choose their role', !!selfRole.error, selfRole.error)
  const hostRole = r.setTeam('b', 'security', 'a')
  ok('the host can pin a role for anyone', !hostRole.error && r.players.get('b').team === 'security', JSON.stringify(hostRole))
  const notHost = r.randomise('b')
  ok('only the host can roll the room', !!notHost.error, notHost.error)
  const rolled = r.randomise('a')
  ok('the random button deals roles and colours at once', !rolled.error && !!rolled.deal, JSON.stringify(rolled.deal))
  const idx = [...r.players.values()].map(p => p.colorIndex)
  ok('every player ends up with a colour of their own', new Set(idx).size === idx.length, JSON.stringify(idx))
  const lobby = r.snapshot()
  ok('the lobby snapshot carries no point values either', lobby.scores.thieves === 0 && lobby.scores.security === 0)
}

// --- why the round ended, on the win that ends most rounds --------------
{
  const { r, t } = fresh()
  const world = await import('../shared/world.js')
  r.targetCount = 1; r.target = 1          // one work is the whole job
  const paint = world.PAINTINGS[0]
  t.x = paint.pos[0]; t.z = paint.pos[2] + 1.2
  t.carrying = paint.id
  r.paintings.set(paint.id, { ...r.paintings.get(paint.id), state: 'cut' })
  t.x = world.VAN.bay.x; t.z = world.VAN.bay.z + 0.6
  const res = act(r, 't1', { kind: 'load' })
  tick(r, 10)
  ok('getting the target out wins it for the thieves', !res.error && r.winner === 'thieves', JSON.stringify({ res, winner: r.winner }))
  ok('and the reason is the target', r.endReason === 'target', String(r.endReason))
}

console.log(`\n${pass} passed, ${fail} failed (rules)`)
process.exit(fail ? 1 : 0)
