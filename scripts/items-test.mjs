// Headless rules test for tools-as-items. No browser: pure Room.
import { Room } from '../server/game.js'
import { CONTAINERS, SLOTS } from '../shared/items.js'
import { LOCKS, lockAt } from '../shared/locks.js'
import { moveTo } from '../shared/world.js'

let pass = 0, fail = 0
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`)
  ok ? pass++ : fail++
}

// the action cooldown is 350 ms on purpose; the tests fast-forward it
const act = (id, msg) => { const p = room.players.get(id); if (p) p.lastAction = 0; return room.act(id, msg) }

function walk(x, z, dx, dz, open = null, steps = 30) {
  let p = { x, z }
  for (let i = 0; i < steps; i++) p = moveTo(p.x, p.z, dx, dz, 0.42, open)
  return p
}

const room = new Room('TST', { roles: 'fixed' })
const A = room.addPlayer('a', 'Ash').player
const B = room.addPlayer('b', 'Bo').player
const C = room.addPlayer('c', 'Cy').player
room.setTeam('a', 'thief'); room.setTeam('b', 'thief'); room.setTeam('c', 'security')
const started = room.start('a')
if (started.error) { console.log('start failed', started.error); process.exit(1) }
const a = room.players.get('a')
const b = room.players.get('b')

const desk = CONTAINERS.find(c => c.id === 'south-desk')
const at = (p, def) => { p.x = def.pos[0]; p.z = def.pos[1] + 1.2 }

// 1. nothing at spawn
check('thief spawns with no items', a.items.length === 0 && room.snapshot().players[0].items.length === 0)

// 2. an unsearched drawer ships nothing in the snapshot
check('unsearched drawer hides its contents', room.snapshot().items.length === 0)

// 3. photo refused without the camera
at(a, desk)
check('photo refused with bare hands', act('a', { kind: 'photo' }).error?.includes('camera'))

// 4. search reveals
const s1 = act('a', { kind: 'search', container: 'south-desk' })
check('searching the desk finds the camera', s1.ok && s1.found.includes('camera'), JSON.stringify(s1))
check('searched drawer ships its item', room.snapshot().items.some(i => i.type === 'camera'))
check('searching twice is refused', !!act('a', { kind: 'search', container: 'south-desk' }).error)

// 5. take
const cameraId = room.snapshot().items.find(i => i.type === 'camera').id
const t1 = act('a', { kind: 'take', item: cameraId })
check('camera goes into a slot', t1.ok && a.items.length === 1 && room.snapshot().players.find(p => p.id === 'a').items[0] === 'camera')

// 6. photo now works
const paint = room.nearestPainting(a, 3.0)
if (!paint) { a.x = -6.2; a.z = -25.4 }
const ph = act('a', { kind: 'photo' })
check('camera photographs a work', ph.ok, JSON.stringify(ph))

// 7. drop
const d1 = act('a', { kind: 'drop', slot: 0 })
check('X drops the camera', d1.ok && a.items.length === 0)
const onFloor = room.snapshot().items.find(i => i.type === 'camera')
check('dropped camera lies on the floor', !!onFloor && onFloor.container === null, JSON.stringify(onFloor))

// 8. someone else picks it up
b.x = onFloor.x; b.z = onFloor.z + 0.6
const t2 = act('b', { kind: 'take', item: onFloor.id })
check('another player picks the camera up', t2.ok && b.items.length === 1)
check('the same instance, not a new one', room.snapshot().items.filter(i => i.type === 'camera').length === 0)

// 9. slots
for (const id of ['i-atrium-cabinet-0', 'i-north-locker-0']) {
  const it = room.items.get(id)
  const c = room.containers.get(it.container)
  c.searched = true
  b.x = it.x; b.z = it.z + 0.8
  act('b', { kind: 'take', item: id })
}
check('three slots fill up', b.items.length === SLOTS, b.items.join(','))
const fourth = room.items.get('i-east-table-0')
room.containers.get('east-table').searched = true
b.x = fourth.x; b.z = fourth.z
const t4 = act('b', { kind: 'take', item: fourth.id })
check('a fourth item is refused', !!t4.error && b.items.length === SLOTS, t4.error)

// 10. roll needs a slot
a.x = -6.2; a.z = -25.4
room.players.get('a').photos = ['p1']
room.players.get('a').forgeries = { p1: 90 }
// a full bag: tape, knife and a key, with a forgery ready for p1
a.items = ['i-east-table-0', 'i-vault-safe-0', 'i-atrium-cabinet-0']
for (const id of a.items) { const it = room.items.get(id); it.holder = 'a'; it.container = null }
const cutFull = act('a', { kind: 'cut' })
check('cut refused when the roll has no slot', cutFull.error?.includes('room for the roll'), cutFull.error)

// 11. door
const vault = LOCKS.find(l => l.id === 'vault')
const door = lockAt(vault)
const c = room.players.get('c')
c.x = door.x - 0.5; c.z = door.z
check('vault refuses a bare-handed unlock', !!act('c', { kind: 'unlock', lock: 'vault' }).error)
a.x = door.x - 0.5; a.z = door.z
const u1 = act('a', { kind: 'unlock', lock: 'vault' })
check('brass key opens the vault', u1.ok, JSON.stringify(u1))
check('lock state is in the snapshot', room.snapshot().locks.find(l => l.id === 'vault').open === true)

// 12. collision: shut door blocks, open door lets you through
const shut = walk(7.4, -16.4, 0.1, 0)
const open = walk(7.4, -16.4, 0.1, 0, new Set(['vault']))
check('shut door blocks the doorway', shut.x < 8.8, `x=${shut.x.toFixed(2)}`)
check('open door lets you through', open.x > 9.4, `x=${open.x.toFixed(2)}`)

// 13. notes
const noteItem = [...room.items.values()].find(i => i.type === 'note')
room.containers.get(noteItem.container).searched = true
a.x = noteItem.x; a.z = noteItem.z + 0.5
const n1 = act('a', { kind: 'take', item: noteItem.id })
check('sticky note pins a digit and takes no slot', n1.ok && !!n1.digit && a.items.length === 3, JSON.stringify(n1))
check('the digit is in the private state', room.privateFor('a').digits.length === 1)

// 14. round reset puts everything back
room.resetRound()
check('reset returns every tool to its drawer', room.snapshot().items.length === 0 && a.items.length === 0 && a.digits.length === 0)
check('reset shuts the doors', room.snapshot().locks.every(l => !l.open))
check('reset rolls a fresh keypad code', room.keypadCode.length === 3)

// 15. byte-identical snapshot for every client
const s = JSON.stringify(room.snapshot())
check('snapshot serialises identically twice', s === JSON.stringify(room.snapshot()))
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
