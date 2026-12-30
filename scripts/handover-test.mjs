// Host migration, at the Room level: can a second room carry on from a snapshot?
import { Room } from '../server/game.js'
let pass = 0, fail = 0
const ok = (n, c, d = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`) }
const tick = (r, n, dt = 0.05) => { for (let i = 0; i < n; i++) r.tick(dt) }
const act = (r, id, msg) => { const p = r.players.get(id); if (p) p.lastAction = 0; return r.act(id, msg) }

// --- a round in progress, with something in every piece of state -----------
const a = new Room('MOVE01', { roles: 'fixed' })
for (const [id, name] of [['h1', 'Host'], ['g1', 'Guest'], ['g2', 'Third'], ['g3', 'Fourth']]) a.addPlayer(id, name)
a.setTeam('h1', 'thief'); a.setTeam('g1', 'thief'); a.setTeam('g2', 'security'); a.setTeam('g3', 'security')
a.start('h1')
tick(a, 60)                                  // three seconds in
const world = await import('../shared/world.js')
const paint = world.PAINTINGS[0]
// a forgery, a cut, a roll in the air, a tool in a slot, a searched drawer, an open door
a.players.get('h1').forgeries[paint.id] = 81
a.players.get('h1').photos.push(paint.id)
const desk = [...a.containers.values()].find(c => c.id === 'south-desk')
desk.searched = true
const camera = [...a.items.values()].find(i => i.type === 'camera')
camera.holder = 'g2'; camera.container = null; a.players.get('g2').items.push(camera.id)
a.locks.get('vault').open = true; a.openLocks.add('vault')
a.paintings.get(paint.id).state = 'cut'
a.players.get('h1').carrying = paint.id
a.loose.push({ painting: world.PAINTINGS[1].id, x: 3, z: -4, at: Date.now(), why: 'drop' })
a.scores.thieves = 1
a.timeLeft = 214.5
tick(a, 40)
const before = a.snapshot()

// --- the host dies; a survivor rebuilds from that snapshot -----------------
const b = new Room('MOVE01')
const res = b.restore(before, 'g1')
ok('a survivor can take the room over', !res.error, JSON.stringify(res))
ok('the clock carries on', Math.abs(b.timeLeft - before.timeLeft) < 0.2, `${b.timeLeft} vs ${before.timeLeft}`)
ok('the score carries on', b.scores.thieves === 1 && b.scores.security === 0, JSON.stringify(b.scores))
ok('the crowd is where it was', b.crowdSeed === before.crowd.seed && Math.abs(b.crowd.t - before.crowd.t) < 0.5, `${b.crowdSeed}/${b.crowd?.t?.toFixed(1)}`)
ok('every seat is still there', b.players.size === 4 && [...b.players.keys()].join() === 'h1,g1,g2,g3', [...b.players.keys()].join())
ok('the thief is still carrying the roll', b.players.get('h1').carrying === paint.id)
ok('the frame is still empty', b.paintings.get(paint.id).state === 'cut')
ok('the tool is still in the guard\'s hands', b.players.get('g2').items.map(id => b.items.get(id)?.type).join() === 'camera')
ok('the opened drawer stays open', b.containers.get('south-desk').searched === true)
ok('the opened door stays open', b.locks.get('vault').open === true && b.openLocks.has('vault'))
ok('the roll on the floor is still there', b.loose.length === 1 && b.loose[0].painting === world.PAINTINGS[1].id)
ok('the new host is the survivor', b.hostId === 'g1')

// private state arrives from each client after the handover
b.restorePrivate('h1', { photos: [paint.id], forgeries: { [paint.id]: 81 }, digits: [] })
ok('private state comes back with the player', b.players.get('h1').forgeries[paint.id] === 81 && b.players.get('h1').photos.length === 1)

// --- and the round keeps running ------------------------------------------
const t0 = b.timeLeft
tick(b, 200)                                  // ten seconds
ok('the round keeps ticking after the handover', b.timeLeft < t0 - 9, `${t0} -> ${b.timeLeft.toFixed(1)}`)
ok('the players are still in their seats after ten seconds', b.players.size === 4)
const carry = b.players.get('h1')
carry.x = 0; carry.z = world.VAN.bay.z + 0.6
const load = act(b, 'h1', { kind: 'load' })
tick(b, 4)
ok('and the heist still resolves: the roll banks', !load.error && b.scores.thieves === 2, JSON.stringify({ load, scores: b.scores }))
ok('nobody was added or dropped by the handover', b.players.size === 4 && !b.players.has('undefined'))

console.log(`\n${pass} passed, ${fail} failed (handover)`)
process.exit(fail ? 1 : 0)
