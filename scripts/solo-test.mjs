// One player alone: can they get in, and does the room stay a sandbox?
import { Room } from '../server/game.js'
let pass = 0, fail = 0
const ok = (n, c, d = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`) }
const tick = (r, n, dt = 0.05) => { for (let i = 0; i < n; i++) r.tick(dt) }

const solo = new Room('SOLO01')
solo.addPlayer('h1', 'Sanchit')
const started = solo.start('h1')
ok('one player can start', !started.error, JSON.stringify(started))
ok('the room is playing', solo.state === 'playing', solo.state)
ok('no bots were added', solo.players.size === 1, `${solo.players.size} players`)
tick(solo, 6300)                       // past the five minute clock
ok('solo never declares a winner', solo.winner === null, String(solo.winner))
ok('solo keeps the museum open after the clock', solo.state === 'playing', solo.state)
const me = solo.players.get('h1')
me.x = 0; me.z = 0
solo.input('h1', { x: 0, z: -1, yaw: 0, run: false })
tick(solo, 20)
ok('the player can still walk around', Math.abs(me.z) > 0.4, `z ${me.z.toFixed(2)}`)
ok('the crowd is there to walk among', solo.snapshot().crowd.count > 60, JSON.stringify(solo.snapshot().crowd))

// and a real heist is unchanged
const duo = new Room('DUO01')
duo.addPlayer('a', 'Ash'); duo.addPlayer('b', 'Bo')
duo.setTeam('a', 'thief'); duo.setTeam('b', 'security')
const d2 = duo.start('a')
ok('two players still start a heist', !d2.error, JSON.stringify(d2))
ok('and get a real deal', !!duo.snapshot().deal, JSON.stringify(duo.snapshot().deal))
tick(duo, 6300)
ok('a two-player round still ends on the clock', duo.state === 'ended' && duo.winner === 'security', `${duo.state}/${duo.winner}`)

console.log(`\n${pass} passed, ${fail} failed (solo)`)
process.exit(fail ? 1 : 0)
