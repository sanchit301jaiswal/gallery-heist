// The crowd must read as individuals, and both sides must agree on where they are.
import { createCrowd, stepCrowd, panicCrowd } from '../shared/crowd.js'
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

// a wrong arrest has to be visible in the room
{
  const c = run(4242, 100, 300)
  // panic where people actually are, not at the middle of the floor
  const px = c.visitors[10].x, pz = c.visitors[10].z
  const near = c.visitors.filter(v => Math.hypot(v.x - px, v.z - pz) < 9)
  const before = near.map(v => Math.hypot(v.x - px, v.z - pz))
  panicCrowd(c, px, pz, 6)
  for (let i = 0; i < 40; i++) stepCrowd(c, 0.1)     // four seconds of it
  const after = near.map(v => Math.hypot(v.x - px, v.z - pz))
  const fled = after.filter((d, i) => d > before[i] + 0.5).length
  ok('a wrong arrest scares the visitors near it away', near.length >= 3 && fled > near.length * 0.5,
    `${fled}/${near.length} moved away`)
  const far = c.visitors.filter(v => Math.hypot(v.x - px, v.z - pz) > 14).length
  ok('and the rest of the gallery carries on', far > 10, `${far} far from it`)
}

console.log(`\n${pass} passed, ${fail} failed (crowd)`)
process.exit(fail ? 1 : 0)
