// Browser proof for the van throw: a real match, a thief carrying a roll, a
// throw that misses and is picked back up, and a throw that banks.
//
// The photo and the knife are driven through the real UI. The forgery is set
// with the client's own action channel (the same shortcut scripts/knife-ui.mjs
// uses) because the forge is a separate painting minigame and this proof is
// about the van.
import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
import fs from 'node:fs'

const sleep = ms => new Promise(r => setTimeout(r, ms))
const OUT = '/downloads/shots'
fs.mkdirSync(OUT, { recursive: true })
const results = []
const check = (n, ok, d = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  - ' + d : ''}`) }
// one CPU here: a browser left behind starves the next run, so every exit path
// closes it
let browserRef = null
const killBrowser = () => { try { if (browserRef) browserRef.process()?.kill('SIGKILL') } catch {} }
const watchdog = setTimeout(() => { console.log('WATCHDOG'); killBrowser(); process.exit(2) }, 200000)
process.on('SIGTERM', () => { killBrowser(); process.exit(3) })
process.on('SIGINT', () => { killBrowser(); process.exit(3) })

const srv = spawn('node', ['server/index.js'], { stdio: 'ignore', env: { ...process.env, PORT: '3001' } })
const vite = spawn('npx', ['vite', '--port', '5173', '--strictPort'], { stdio: 'ignore' })
const up = async (u) => { for (let i = 0; i < 60; i++) { try { const r = await fetch(u); if (r.ok) return true } catch {} await sleep(500) } return false }
if (!await up('http://127.0.0.1:5173')) { console.log('vite did not start'); process.exit(1) }
await sleep(600)

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--window-size=720,450', '--mute-audio', '--hide-scrollbars',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding']
})
browserRef = browser
const page = await browser.newPage()
page.setDefaultTimeout(20000)
await page.setViewport({ width: 720, height: 450 })
const errs = []
page.on('pageerror', e => errs.push(e.message.slice(0, 160)))
page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 160)) })
await page.evaluateOnNewDocument(() => { localStorage.setItem('ggh_quality', 'low') })
await page.goto('http://127.0.0.1:5173', { waitUntil: 'domcontentloaded' })
await sleep(2200)
await page.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
await page.type('input[placeholder="e.g. Sanchit"]', 'Sanchit')
await page.click('.btn.primary.big')
await sleep(3500)
const code = await page.$eval('.roomcode', el => el.textContent.trim())
console.log('room', code)
const bot = spawn('node', ['scripts/bot.mjs', '--room', code, '--name', 'Riya', '--team', 'security', '--life', '300000'], { stdio: 'ignore' })
await sleep(2500)
await page.evaluate(() => { const b = [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('I am ready')); b && b.click() })
await sleep(400)
await page.evaluate(() => { const b = [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('Start the heist')); b && b.click() })
await sleep(4500)

// this box has one CPU: a capture taken while the renderer is still compiling
// shaders or waking from a pause waits seconds for a frame, so let the loop run
// first and give the capture a long leash
// three steady samples before a capture: on this single-CPU box the first
// frames after a cold start or a pause are shader compiles, and a capture
// taken then waits half a minute for a frame
const warm = async (need = 8) => {
  let steady = 0
  for (let i = 0; i < 100; i++) {
    const a = await page.evaluate(() => window.__dbg?.frames || 0)
    await sleep(250)
    const b = await page.evaluate(() => window.__dbg?.frames || 0)
    if (b > 60 && b - a >= need) { steady++; if (steady >= 2) return b } else steady = 0
  }
  return -1
}
// capture through CDP directly: puppeteer's own screenshot path waits on a
// full-surface capture that costs half a minute on this software renderer
// the crowd is a hundred instanced visitors: on a single CPU its draw cost is
// what starves the capture, so it steps out of the way for the frame we save
const crowdVisible = (on) => page.evaluate((v) => {
  const sc = window.__scene
  if (!sc) return
  sc.traverse((o) => {
    if (o.isInstancedMesh) o.visible = v
    if (o.isPoints && o.geometry && o.geometry.attributes && o.geometry.attributes.position && o.geometry.attributes.position.count > 300) o.visible = v
  })
}, on)

const shot = async (n) => {
  const t0 = Date.now()
  await warm(6)
  await crowdVisible(false)
  await sleep(600)
  try {
    await page.screenshot({ path: `${OUT}/${n}.jpg`, type: 'jpeg', quality: 90, captureBeyondViewport: false, timeout: 22000 })
    console.log('shot', n, Date.now() - t0 + 'ms')
  } catch (e) {
    console.log('SHOT FAILED', n, e.message.slice(0, 70), Date.now() - t0 + 'ms')
  }
  await crowdVisible(true)
}
const st = () => page.evaluate(() => {
  const s = window.__ggh.snap, me = s.players.find(p => p.id === window.__ggh.myId)
  return {
    state: s.state, team: me.team, x: +me.x.toFixed(2), z: +me.z.toFixed(2),
    carrying: me.carrying, banked: s.scores.thieves, loose: (s.loose || []).length,
    prompt: document.querySelector('.prompt-label')?.textContent?.trim() || '',
    hint: document.querySelector('.prompt-hint')?.textContent?.trim() || '',
    power: +(window.__ggh.aim?.power || 0).toFixed(2), willBank: !!window.__ggh.aim?.banked,
    err: window.__ggh.error || '', frames: window.__dbg?.frames || 0,
    detained: me.detained, players: s.players.length
  }
})
const setYaw = (y) => page.evaluate((v) => { window.__input.yaw = v }, y)
// one round trip per walk: the page drives the same input Set the keyboard feeds
const walkTo = async (tx, tz, budget = 20000) => page.evaluate(async (t) => {
  const input = window.__input
  const t0 = performance.now()
  let last = null
  while (performance.now() - t0 < t.budget) {
    const p = window.__dbg && window.__dbg.pos
    if (!p) { await new Promise(r => setTimeout(r, 80)); continue }
    const dx = t.x - p.x, dz = t.z - p.z
    last = { x: +p.x.toFixed(2), z: +p.z.toFixed(2) }
    if (Math.hypot(dx, dz) < 1.0) break
    input.keys.clear()
    if (dz < -0.35) input.keys.add('w'); else if (dz > 0.35) input.keys.add('s')
    if (dx < -0.35) input.keys.add('a'); else if (dx > 0.35) input.keys.add('d')
    await new Promise(r => setTimeout(r, 60))
  }
  input.keys.clear()
  return last
}, { x: tx, z: tz, budget })

// the van is a solid body now, so a straight line is not always walkable: route
// around it when the segment clips its footprint
const routeTo = async (tx, tz, budget = 22000) => {
  const p = await page.evaluate(() => window.__dbg && window.__dbg.pos)
  const V = await page.evaluate(() => window.__ggh.vanBody)
  if (p && V) {
    const pad = 0.9
    let hit = false
    for (let i = 1; i < 24; i++) {
      const t = i / 24
      const x = p.x + (tx - p.x) * t, z = p.z + (tz - p.z) * t
      if (Math.abs(x - V.x) < V.halfW + pad && z > V.rear - pad && z < V.front + pad) { hit = true; break }
    }
    if (hit) {
      // step out of the van's shadow first: the way round is past its rear
      // bumper, not a point on the far side of its body
      if (p.z > V.rear - 1.2 && p.z < V.front + 1.2) await walkTo(p.x, V.rear - 1.8, 10000)
      await walkTo((tx >= 0 ? 1 : -1) * (V.halfW + 2.8), V.rear - 1.4, 10000)
    }
  }
  return walkTo(tx, tz, budget)
}

const opening = await st()
check('a real match is running with two players', opening.state === 'playing' && opening.players >= 2, JSON.stringify(opening))
await warm()
console.log('renderer warm at', await page.evaluate(() => window.__dbg?.frames))

// --- the heist up to a roll in hand ---------------------------------------
// the south-gallery work closest to the conservation table: the shortest honest
// walk through the whole heist, so the proof stays inside one browser run
const target = await page.evaluate(() => {
  const P = (window.__ggh?.paintings || []).filter(p => p.pos[2] > 17)
  const p = P.sort((a, b) =>
    Math.hypot(a.pos[0] - 7.9, a.pos[2] - 14.2) - Math.hypot(b.pos[0] - 7.9, b.pos[2] - 14.2))[0]
  return p ? { id: p.id, x: p.pos[0], z: p.pos[2] } : null
})
await setYaw(0)
await routeTo(target.x, target.z - 1.7)
await sleep(300)
let shotPrompt = ''
for (let i = 0; i < 18; i++) {
  shotPrompt = await page.evaluate(() => document.querySelector('.prompt-label')?.textContent?.trim() || '')
  if (/hotograph/i.test(shotPrompt)) break
  await sleep(200)
}
if (!/hotograph/i.test(shotPrompt)) { await routeTo(target.x, target.z - 1.3, 9000); await sleep(500) }
await page.keyboard.down('e'); await sleep(2600); await page.keyboard.up('e'); await sleep(900)
const photos = await page.evaluate(() => (window.__ggh?.priv?.photos || []).length)
check('photograph taken in the real UI', photos > 0, `photos ${photos} prompt=${shotPrompt}`)

const bench = await page.evaluate(() => {
  const B = window.__ggh?.benches || []
  const me = window.__dbg?.pos
  const b = B.slice().sort((a, c) => Math.hypot(a.pos[0] - me.x, a.pos[1] - me.z) - Math.hypot(c.pos[0] - me.x, c.pos[1] - me.z))[0]
  return b ? { x: b.pos[0], z: b.pos[1] } : null
})
await routeTo(bench.x, bench.z + 1.2)
await page.evaluate((id) => window.__ggh?.net?.sendAction?.('forge', { painting: id, quality: 72 }), target.id)
await sleep(800)
check('forgery ready', await page.evaluate((id) => !!(window.__ggh?.priv?.forgeries || {})[id], target.id), JSON.stringify(await st()))

await routeTo(target.x, target.z - 1.7)
await sleep(300)
const cutPrompt = (await st()).prompt
check('the frame offers the cut', /cut/i.test(cutPrompt), cutPrompt)
console.log('  prompt before opening the cut:', JSON.stringify(cutPrompt))
await page.keyboard.press('e')
for (let i = 0; i < 40; i++) { if (await page.evaluate(() => !!document.querySelector('.cut-svg'))) break; await sleep(200) }
await sleep(800)
console.log('  overlay present after E:', await page.evaluate(() => !!document.querySelector('.cut-svg')))
const knife = async () => {
  const box = await page.evaluate(() => {
    const el = document.querySelector('.cut-svg')
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height }
  })
  if (!box) { console.log('  no .cut-svg on screen'); return false }
  console.log('  cut overlay', JSON.stringify(box))
  const sx = box.w / 660, sy = box.h / 470
  const P = (x, y) => [box.x + x * sx, box.y + y * sy]
  const edges = [[[30, 30], [630, 30]], [[630, 30], [630, 440]], [[630, 440], [30, 440]], [[30, 440], [30, 30]]]
  for (const [a, b] of edges) {
    const [x1, y1] = P(a[0], a[1]); const [x2, y2] = P(b[0], b[1])
    await page.mouse.move(x1, y1); await sleep(120)
    await page.mouse.down(); await sleep(120)
    for (let i = 1; i <= 14; i++) { await page.mouse.move(x1 + (x2 - x1) * (i / 14), y1 + (y2 - y1) * (i / 14)); await sleep(55) }
    await page.mouse.up(); await sleep(450)
    console.log('  edge', JSON.stringify(a), '->', (await page.evaluate(() => document.querySelector('.cut-foot')?.textContent?.replace(/\s+/g, ' ') || 'overlay closed')).slice(0, 70))
  }
  return true
}
await knife()
for (let i = 0; i < 30; i++) {
  const c = await page.evaluate(() => (window.__ggh?.snap?.players || []).find(p => p.id === window.__ggh.myId)?.carrying)
  if (c) break
  await sleep(300)
}
if (!(await page.evaluate(() => (window.__ggh?.snap?.players || []).find(p => p.id === window.__ggh.myId)?.carrying))) {
  console.log('  knife pass did not take; opening the frame again')
  await page.keyboard.press('e')
  for (let i = 0; i < 40; i++) { if (await page.evaluate(() => !!document.querySelector('.cut-svg'))) break; await sleep(200) }
  await sleep(800)
  await knife()
}
await sleep(1500)
let s = await st()
check('cutting leaves the thief carrying a roll', s.carrying === target.id, `carrying ${s.carrying}`)

// --- walk to the van and miss -------------------------------------------------
await setYaw(0)
await routeTo(0.6, 9.4)
await sleep(300)
await setYaw(Math.PI + 0.42)          // aim well wide of the cargo doors
s = await st()
check('the van offers the throw from outside the old ring', /throw/i.test(s.prompt), `${s.prompt} / ${s.hint}`)
await shot('van-01-at-the-van-carrying')

await page.keyboard.down('e')
for (let i = 0; i < 40; i++) {
  const a = await page.evaluate(() => ({ p: window.__ggh.aim?.power || 0, b: !!window.__ggh.aim?.banked }))
  if (a.p > 0.8) break
  await sleep(50)
}
await page.keyboard.up('e')
await sleep(1400)
s = await st()
check('a wide throw misses', s.carrying === null && s.loose >= 1 && s.banked === 0, JSON.stringify({ carrying: s.carrying, loose: s.loose, banked: s.banked }))

// --- recover it --------------------------------------------------------------
const roll = await page.evaluate(() => (window.__ggh.snap.loose || [])[0])
console.log('roll on the floor at', JSON.stringify(roll))
await setYaw(0)
await routeTo(roll.x, roll.z, 14000)
await sleep(400)
s = await st()
check('the missed roll is on the floor and offered for pickup', /pick/i.test(s.prompt), `${s.prompt} @ ${s.x},${s.z}`)
await shot('van-02-missed-roll')
await page.keyboard.press('e')
await sleep(1400)
s = await st()
check('the missed roll can be picked back up', s.carrying === target.id && s.loose === 0, JSON.stringify({ carrying: s.carrying, loose: s.loose }))

// --- and bank it -------------------------------------------------------------
await setYaw(0)
await routeTo(0.0, 9.2)
await sleep(300)
await setYaw(Math.PI)
await page.keyboard.down('e')
let charged = null
for (let i = 0; i < 60; i++) {
  const a = await page.evaluate(() => ({ p: window.__ggh.aim?.power || 0, b: !!window.__ggh.aim?.banked, hint: document.querySelector('.prompt-hint.warn, .prompt-hint.good')?.textContent?.trim() || '' }))
  if (a.b) { charged = a; break }
  await sleep(40)
}
check('the live arc says the throw will go in', !!charged, JSON.stringify(charged))
await shot('van-03-aiming')
await page.keyboard.up('e')
await sleep(1600)
s = await st()
check('the throw banks', s.banked === 1 && s.carrying === null, JSON.stringify({ banked: s.banked, carrying: s.carrying }))
await shot('van-04-banked')

console.log('errors:', errs.length ? JSON.stringify([...new Set(errs)].slice(0, 4)) : 'none')
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} checks passed`)
fs.writeFileSync('/tmp/van-results.json', JSON.stringify({ results, errs }, null, 2))
clearTimeout(watchdog)
await browser.close(); bot.kill(); srv.kill(); vite.kill()
process.exit(passed === results.length ? 0 : 1)
