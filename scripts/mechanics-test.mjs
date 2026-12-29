// Headless test of the game rules themselves, against the real Room class the
// server uses. No browser, deterministic, fast.
import { Room } from '../server/game.js'
import { PAINTINGS, BENCHES, ESCAPE } from '../shared/world.js'

let pass = 0, fail = 0
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log('PASS ', name, detail) }
  else { fail++; console.log('FAIL ', name, detail) }
}
const tick = (room, n = 1, dt = 0.05) => { for (let i = 0; i < n; i++) room.tick(dt) }
const at = (p, x, z) => { p.x = x; p.z = z }

const room = new Room('TEST01')
room.addPlayer('thief1', 'Tia')
room.addPlayer('cop1', 'Omar')
room.setTeam('thief1', 'thief')
room.setTeam('cop1', 'security')
// the 350ms anti-spam cooldown is real; the test fast-forwards it
const act = (id, msg) => { const pl = room.players.get(id); pl.lastAction = 0; return room.act(id, msg) }
const start = room.start('thief1')
ok('host can start with one thief and one officer', !start.error, JSON.stringify(start))

const t = room.players.get('thief1')
const c = room.players.get('cop1')
ok('match is playing', room.state === 'playing')
ok('timer counts down', (tick(room, 20), room.timeLeft < room.duration))

// --- thieves cannot act out of range -------------------------------------
at(t, 0, 0)
let r = act('thief1', { kind: 'photo' })
ok('photographing with no painting in reach is refused', !!r.error, r.error)

// --- photograph ----------------------------------------------------------
const p1 = PAINTINGS[0]
at(t, p1.pos[0], p1.pos[2] + 1.4)
r = act('thief1', { kind: 'photo' })
ok('thief photographs a painting', !r.error && t.photos.includes(p1.id), JSON.stringify(r))
ok('photograph raises suspicion', t.suspicion > 0, String(t.suspicion))

// --- cannot forge away from a bench --------------------------------------
r = act('thief1', { kind: 'forge', painting: p1.id, quality: 90 })
ok('forging away from a conservation table is refused', !!r.error, r.error)

// --- forge ---------------------------------------------------------------
const b = BENCHES[0]
at(t, b.pos[0], b.pos[1] + 1.2)
r = act('thief1', { kind: 'forge', painting: p1.id, quality: 90 })
ok('thief forges at the table', !r.error && t.forgeries[p1.id] === 90, JSON.stringify(r))

// --- swap ----------------------------------------------------------------
at(t, p1.pos[0], p1.pos[2] + 1.4)
r = act('thief1', { kind: 'swap' })
const st1 = room.paintings.get(p1.id)
ok('swap replaces the original with a forgery', !r.error && st1.state === 'fake', JSON.stringify(r))
ok('thief now carries the original', t.carrying === p1.id)

// --- security inspect finds the forgery ----------------------------------
at(c, p1.pos[0], p1.pos[2] + 1.4)
const secBefore = room.scores.security
r = act('cop1', { kind: 'inspect' })
ok('security identifies the forgery', !r.error && r.fake === true, JSON.stringify(r))
ok('finding a forgery scores for security', room.scores.security > secBefore, `${secBefore} -> ${room.scores.security}`)

// --- arrest needs evidence ----------------------------------------------
t.suspicion = 5
at(c, t.x + 0.5, t.z)
r = act('cop1', { kind: 'arrest', target: 'thief1' })
ok('arrest without evidence is refused', !!r.error, r.error)
ok('thief is not detained by a refused arrest', t.detained === 0)

// --- restore takes the original back -------------------------------------
const secBefore2 = room.scores.security
r = act('cop1', { kind: 'restore' })
ok('security rehangs the original', !r.error && room.paintings.get(p1.id).state === 'original', JSON.stringify(r))
ok('restore scores for security', room.scores.security > secBefore2)
ok('thief loses the carried work when it is rehung', t.carrying === null)

// --- full theft loop to the EXIT ----------------------------------------
const p2 = PAINTINGS[2]
at(t, p2.pos[0], p2.pos[2] + 1.4)
act('thief1', { kind: 'photo' })
at(t, b.pos[0], b.pos[1] + 1.2)
act('thief1', { kind: 'forge', painting: p2.id, quality: 80 })
at(t, p2.pos[0], p2.pos[2] + 1.4)
act('thief1', { kind: 'swap' })
const scoreBefore = room.scores.thieves
at(t, ESCAPE.x, ESCAPE.z)
tick(room, 2)
ok('carrying the work into the EXIT banks it', room.scores.thieves === scoreBefore + p2.value,
  `${scoreBefore} -> ${room.scores.thieves} (value ${p2.value})`)
ok('banked painting is marked stolen', room.paintings.get(p2.id).state === 'stolen')
ok('thief stat recorded', t.stats.banked === 1)

// --- arrest with evidence ------------------------------------------------
t.suspicion = 60
at(c, t.x + 0.8, t.z)
const secBefore3 = room.scores.security
r = act('cop1', { kind: 'arrest', target: 'thief1' })
ok('arrest with evidence succeeds', !r.error && t.detained > 0, JSON.stringify(r))
ok('arrest scores for security', room.scores.security > secBefore3)
ok('detained thief is frozen', (t.ix = 1, t.iz = 1, tick(room, 1), true))
const heldPos = { x: t.x, z: t.z }
t.ix = 1; tick(room, 5)
ok('detained thief does not move', Math.hypot(t.x - heldPos.x, t.z - heldPos.z) < 0.01)

// --- win conditions ------------------------------------------------------
room.scores.thieves = room.target
tick(room, 1)
ok('thieves win when the target is reached', room.winner === 'thieves', String(room.winner))
ok('state becomes ended', room.state === 'ended')

const room2 = new Room('TEST02')
room2.addPlayer('a', 'A'); room2.addPlayer('b', 'B')
room2.setTeam('b', 'security'); room2.start('a')
room2.timeLeft = 0.02
tick(room2, 2)
ok('security wins when time runs out under target', room2.winner === 'security', String(room2.winner))

// --- rematch -------------------------------------------------------------
room2.rematch('a')
ok('rematch returns to the lobby', room2.state === 'lobby')
ok('rematch resets scores and paintings', room2.scores.thieves === 0 && [...room2.paintings.values()].every(p => p.state === 'original'))

// --- room limits ---------------------------------------------------------
const room3 = new Room('TEST03')
for (let i = 0; i < 8; i++) room3.addPlayer('p' + i, 'P' + i)
const ninth = room3.addPlayer('p8', 'P8')
ok('room refuses a ninth player', !!ninth.error, ninth.error)


// --- crowd cover -----------------------------------------------------------
const room4 = new Room('TEST04')
room4.addPlayer('t1', 'T'); room4.addPlayer('c1', 'C')
room4.setTeam('t1', 'thief'); room4.setTeam('c1', 'security')
room4.start('t1')
const tt = room4.players.get('t1')
const cc = room4.players.get('c1')
room4.npcs.forEach((n, i) => { n.x = i < 3 ? tt.x + 1 + i * 0.3 : tt.x + 60; n.z = tt.z; n.route = [[n.x, n.z]]; n.i = 0 })
tick(room4, 2)
ok('crowd is counted as cover', tt.cover === 3, 'cover ' + tt.cover)
tt.suspicion = 40
cc.x = tt.x + 0.6; cc.z = tt.z
cc.lastAction = 0
let r4 = room4.act('c1', { kind: 'arrest', target: 't1' })
ok('a suspect in a dense crowd cannot be arrested on the same evidence', !!r4.error && tt.detained === 0, r4.error)
// clear the crowd and try again
room4.npcs.forEach(n => { n.x = tt.x + 60 })
tick(room4, 2)
ok('cover drops when the crowd moves away', tt.cover === 0, 'cover ' + tt.cover)
cc.lastAction = 0
r4 = room4.act('c1', { kind: 'arrest', target: 't1' })
ok('the same evidence is enough once the crowd is gone', !r4.error && tt.detained > 0, JSON.stringify(r4))

// suspicion decays faster in a crowd
const room5 = new Room('TEST05')
room5.addPlayer('t2', 'T'); room5.addPlayer('c2', 'C')
room5.setTeam('c2', 'security'); room5.start('t2')
const t5 = room5.players.get('t2')
t5.suspicion = 80; t5.lastAction = 0
room5.npcs.forEach(n => { n.x = t5.x + 60 })
const before5 = t5.suspicion
tick(room5, 40)
const dropAlone = before5 - t5.suspicion
const room6 = new Room('TEST06')
room6.addPlayer('t3', 'T'); room6.addPlayer('c3', 'C')
room6.setTeam('c3', 'security'); room6.start('t3')
const t6 = room6.players.get('t3')
t6.suspicion = 80; t6.lastAction = 0
room6.npcs.forEach((n, i) => { n.x = t6.x + (i % 4) * 0.8; n.z = t6.z; n.route = [[n.x, n.z]]; n.i = 0 })
tick(room6, 2)
const before6 = t6.suspicion
tick(room6, 40)
const dropCrowd = before6 - t6.suspicion
ok('suspicion fades faster in a crowd than alone', dropCrowd > dropAlone * 1.5,
  `alone ${dropAlone.toFixed(1)} vs crowd ${dropCrowd.toFixed(1)} (cover ${t6.cover})`)

console.log(`\n${pass} passed, ${fail} failed (with cover tests)`)
process.exit(fail ? 1 : 0)
