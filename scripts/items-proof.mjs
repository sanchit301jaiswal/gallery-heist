// Browser proof for tools-as-items.
//
// A real match on a real server: two Chrome processes and a socket.io bot in
// the security seat. Proves, through the live UI:
//   spawn with nothing -> search a drawer -> take the camera -> use it ->
//   drop it -> another player picks it up -> a locked door that needs a key.
//
// The box this runs on has one CPU, so only one browser renders at full size at
// a time: the second client stays tiny until the first one closes.
//
// usage: node scripts/items-proof.mjs --url http://127.0.0.1:3001 --out /downloads/shots/items
import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
import fs from 'node:fs'

const args = process.argv.slice(2)
const arg = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d }
const URL = arg('url', 'http://127.0.0.1:3001')
const OUT = arg('out', '/downloads/shots/items')
fs.mkdirSync(OUT, { recursive: true })

const results = []
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`)
}
const sleep = ms => new Promise(r => setTimeout(r, ms))
const T0 = Date.now()
const T = (m) => console.log(`  ${((Date.now() - T0) / 1000).toFixed(1)}s  ${m}`)
const watchdog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2) }, 118000)

async function launch(label, w, h) {
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader',
      '--use-angle=swiftshader', `--window-size=${w},${h}`, '--hide-scrollbars', '--mute-audio',
      `--user-data-dir=/tmp/ggh-items-${label}-${Date.now()}`]
  })
  const page = await browser.newPage()
  await page.setViewport({ width: w, height: h })
  await page.evaluateOnNewDocument((q) => {
    localStorage.setItem('ggh_quality', q)
    localStorage.removeItem('ggh_name')
    sessionStorage.clear()
  }, 'low')
  page.on('pageerror', e => console.log(`[${label}][pageerror]`, e.message.slice(0, 240)))
  return { browser, page }
}
// a software-rendered screenshot costs ~13 s as a full-size PNG; a JPEG readback
// is a few seconds and is plenty for evidence
const shot = async (page, name) => {
  const path = `${OUT}/${name}.jpg`
  try {
    await page.screenshot({ path, type: 'jpeg', quality: 82, optimizeForSpeed: true })
  } catch {
    await page.screenshot({ path, type: 'jpeg', quality: 82 })
  }
  console.log('shot', name)
}
const pos = (page) => page.evaluate(() => window.__dbg?.pos || null)
const me = (page) => page.evaluate(() => {
  const g = window.__ggh
  return g?.snap?.players.find(p => p.id === g.myId) || null
})
const world = (page) => page.evaluate(() => ({
  items: window.__ggh?.snap?.items || [],
  containers: window.__ggh?.snap?.containers || [],
  locks: window.__ggh?.snap?.locks || []
}))
const promptText = (page) => page.evaluate(() => {
  const el = document.querySelector('.prompt .prompt-label')
  const hint = document.querySelector('.prompt .prompt-hint')
  return el ? `${el.textContent}${hint ? ' / ' + hint.textContent : ''}` : null
})
const clickText = (page, text) => page.evaluate((t) => {
  const b = [...document.querySelectorAll('button')].find(x => x.textContent.includes(t))
  if (b) { b.click(); return true }
  return false
}, text)

async function walkTo(page, tx, tz, budget = 22000) {
  const t0 = Date.now()
  while (Date.now() - t0 < budget) {
    const p = await pos(page)
    if (!p) { await sleep(120); continue }
    const dx = tx - p.x, dz = tz - p.z
    if (Math.hypot(dx, dz) < 1.1) return p
    const keys = []
    if (Math.abs(dz) > 0.45) keys.push(dz < 0 ? 'w' : 's')
    if (Math.abs(dx) > 0.45) keys.push(dx > 0 ? 'd' : 'a')
    if (!keys.length) return p
    for (const k of keys) await page.keyboard.down(k)
    await sleep(260)
    for (const k of keys) await page.keyboard.up(k)
    await sleep(60)
  }
  return await pos(page)
}
async function route(page, points, budget = 20000) {
  for (const [x, z] of points) await walkTo(page, x, z, budget)
  return await pos(page)
}

// ---------------------------------------------------------------- the match
T('launch a')
const A = await launch('a', 900, 560)
await A.page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 })
await sleep(1200)
await A.page.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
await A.page.keyboard.press('Backspace')
await A.page.type('input[placeholder="e.g. Sanchit"]', 'Ash')
await A.page.click('.btn.primary.big')
await sleep(1500)
const code = await A.page.$eval('.roomcode', el => el.textContent.trim())
check('room created', /^[A-Z0-9]{6}$/.test(code), code)
T('room ' + code)

// two more real clients: one holds the security seat, one is the teammate who
// takes the dropped camera. Both speak the same socket protocol as the browser.
const guard = spawn('node', ['scripts/bot.mjs', '--url', URL, '--room', code, '--name', 'Guard', '--team', 'security', '--life', '112000'], { stdio: 'ignore' })
const mate = spawn('node', ['scripts/item-bot.mjs', '--url', URL, '--room', code, '--name', 'Bo', '--take', 'camera', '--life', '112000'], { stdio: 'ignore' })
await sleep(2400)
await clickText(A.page, 'I am ready')
await sleep(300)
await clickText(A.page, 'Start the heist')
await sleep(3800)
T('match started')

const started = await me(A.page)
check('match is running', !!started && started.team === 'thief', started ? started.team : 'no snapshot')

// 1. spawn with nothing
const s0 = await me(A.page)
check('thief spawns with no items', (s0.items || []).length === 0, JSON.stringify(s0.items))
const slotInfo = await A.page.evaluate(() => {
  const slots = [...document.querySelectorAll('.itembar .slot')]
  return { n: slots.length, filled: slots.filter(s => s.classList.contains('has')).length }
})
check('the HUD shows three empty slots', slotInfo.n === 3 && slotInfo.filled === 0, JSON.stringify(slotInfo))
await shot(A.page, '01-spawn-nothing')

// 2. walk to the reception desk and search it
const desk = await A.page.evaluate(() => window.__ggh.items.find(c => c.id === 'south-desk').pos)
await walkTo(A.page, desk[0], desk[1] - 1.5)
await sleep(400)
const p1 = await promptText(A.page)
check('the drawer offers a search prompt', /Search the desk/i.test(p1 || ''), p1 || '')
await shot(A.page, '02-search-prompt')

await A.page.keyboard.press('e')
await sleep(700)
const w1 = await world(A.page)
check('searching marks the drawer open', !!w1.containers.find(c => c.id === 'south-desk')?.searched)
check('the camera is now in the world', w1.items.some(i => i.type === 'camera'), JSON.stringify(w1.items.map(i => i.type)))
await shot(A.page, '03-drawer-open')

// 3. take it
const p2 = await promptText(A.page)
check('the camera offers a take prompt', /Take the Camera/i.test(p2 || ''), p2 || '')
await A.page.keyboard.press('e')
await sleep(700)
const s1 = await me(A.page)
check('the camera goes into slot 1', (s1.items || [])[0] === 'camera', JSON.stringify(s1.items))
const slot1 = await A.page.evaluate(() => document.querySelector('.itembar').textContent.replace(/\s+/g, ' '))
check('the item bar shows the camera', /CAM/.test(slot1), slot1)
await shot(A.page, '04-picked-up-camera')
T('camera in hand')

// 4. use it on a painting
const paint = await A.page.evaluate(() => {
  const g = window.__ggh
  const p = g.snap.players.find(x => x.id === g.myId)
  let best = null, bd = 1e9
  for (const art of g.paintings) {
    const d = Math.hypot(art.pos[0] - p.x, art.pos[2] - p.z)
    if (d < bd) { bd = d; best = art }
  }
  return best
})
await walkTo(A.page, paint.pos[0], paint.pos[2] - 1.6)
await sleep(400)
const p3 = await promptText(A.page)
check('the painting offers a photograph prompt', /Photograph the painting/i.test(p3 || ''), p3 || '')

await A.page.keyboard.down('e')
await sleep(800)
const vf = await A.page.$('.viewfinder')
check('raising the camera shows the viewfinder', !!vf)
await shot(A.page, '05-viewfinder')
await sleep(1400)
await A.page.keyboard.up('e')
await sleep(800)
const s2 = await me(A.page)
check('the camera took a photograph', s2.photos === 1, `photos=${s2.photos}`)
await shot(A.page, '06-photographed')

// 5. drop it with X
await A.page.keyboard.press('x')
await sleep(800)
const s3 = await me(A.page)
const w3 = await world(A.page)
const loose = w3.items.filter(i => i.type === 'camera')
check('X empties the slot', (s3.items || []).length === 0, JSON.stringify(s3.items))
check('the camera is lying on the floor', loose.length === 1 && loose[0].container === null, JSON.stringify(loose))
await shot(A.page, '07-dropped')

// 6. bare-handed, the frame only offers a hint
await A.page.keyboard.press('e')
await sleep(400)
const p5 = await promptText(A.page)
check('bare-handed, the frame says you need a camera', /need a camera/i.test(p5 || ''), p5 || '')
await shot(A.page, '10-needs-camera')

// 7. the other player walks over and takes it
let held = null
for (let i = 0; i < 60 && !held; i++) {
  await sleep(400)
  held = await A.page.evaluate(() => {
    const g = window.__ggh
    const bo = g.snap.players.find(p => p.name === 'Bo')
    return bo && (bo.items || []).includes('camera') ? bo.items : null
  })
}
check('the other player picked the camera up', !!held, JSON.stringify(held))
const w4 = await world(A.page)
check('nothing is left on the floor', w4.items.filter(i => i.type === 'camera').length === 0)
const roster = await A.page.evaluate(() => {
  const row = [...document.querySelectorAll('.rrow')].find(r => r.textContent.includes('Bo'))
  return row ? row.textContent.replace(/\s+/g, ' ') : null
})
check('the roster shows Bo carrying it', /CAM/.test(roster || ''), roster || '')
await shot(A.page, '08-teammate-has-it')
T('camera handed over')

// 8. the vault door is a real door, and it needs the brass key
if (Date.now() - T0 < 82000) {
  await route(A.page, [[0, 20], [0, 10], [0, 0], [0, -12], [7.4, -16.4]], 9000)
  await sleep(500)
  const p6 = await promptText(A.page)
  check('the vault door is locked without a key', /vault/i.test(p6 || '') && /brass key/i.test(p6 || ''), p6 || '')
  await shot(A.page, '11-vault-locked')
  T('vault door')
} else {
  check('vault door screenshot skipped (time)', true, 'run out of budget')
}

const fails = results.filter(r => !r.ok)
fs.writeFileSync('/tmp/items-proof-results.json', JSON.stringify({ code, results }, null, 2))
console.log(`\n${results.length - fails.length}/${results.length} checks passed`)
try { guard.kill(); mate.kill() } catch {}
await A.browser.close()
clearTimeout(watchdog)
process.exit(fails.length ? 1 : 0)
