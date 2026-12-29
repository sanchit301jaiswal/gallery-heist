// The crowd must read as individuals, and both sides must agree on where they are.
import { createCrowd, stepCrowd } from '../shared/crowd.js'
let pass = 0, fail = 0
const ok = (n, c, d = '') => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`) }

const TICK = 0.1
const run = (seed, count, steps) => {
  const c = createCrowd(seed, count)
  for (let i = 0; i < steps; i++) stepCrowd(c, TICK)
  return c
}

const a = run(1120243131, 100, 1200)    // two minutes: long enough for the
const b = run(1120243131, 100, 1200)    // knots and the seated rows to form
const same = a.visitors.every((v, i) => v.x === b.visitors[i].x && v.z === b.visitors[i].z && v.state === b.visitors[i].state)
ok('the same seed gives the same crowd on both sides', same)

// how close do two people get, ignoring the seated rows
let closest = Infinity, pair = ''
for (let i = 0; i < a.visitors.length; i++) {
  const A = a.visitors[i]
  if (A.state === 'sit') continue
  for (let j = i + 1; j < a.visitors.length; j++) {
    const B = a.visitors[j]
    if (B.state === 'sit') continue
    const d = Math.hypot(B.x - A.x, B.z - A.z)
    if (d < closest) { closest = d; pair = `${A.id}/${B.id}` }
  }
}
ok('no two standing visitors occupy the same body', closest > 0.55, `closest ${closest.toFixed(2)}m (${pair})`)

const states = {}
for (const v of a.visitors) states[v.state] = (states[v.state] || 0) + 1
ok('visitors still stare at the art', (states.stare || 0) > 3, JSON.stringify(states))
ok('visitors still sit and talk', (states.sit || 0) > 5 && (states.talk || 0) > 5, JSON.stringify(states))
ok('some are always on the move', (states.walk || 0) > 20, JSON.stringify(states))

// nobody ends up inside a wall or outside the building
const out = a.visitors.filter(v => Math.abs(v.x) > 30 || Math.abs(v.z) > 30)
ok('nobody walks out of the building', out.length === 0, `${out.length} strays`)

// the crowd still scales with the room
const small = createCrowd(7, 73).visitors.length
const big = createCrowd(7, 100).visitors.length
ok('count is what the room asked for', small === 73 && big === 100, `${small}/${big}`)

console.log(`\n${pass} passed, ${fail} failed (crowd)`)
process.exit(fail ? 1 : 0)
