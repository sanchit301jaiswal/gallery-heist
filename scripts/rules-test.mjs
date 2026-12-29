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
  const r = new Room('RULES1')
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
  t2.detained = 20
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

console.log(`\n${pass} passed, ${fail} failed (rules)`)
process.exit(fail ? 1 : 0)
