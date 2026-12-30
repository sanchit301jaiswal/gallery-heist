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

// Phase 2 of the item proof: the drop, the hand-off and the locked door.
// Same real match, same server; it skips the search/photo steps that phase 1
// already covers so the run fits in the box's time budget.
const T0b = Date.now()
const A = await launch('a2', 900, 560)
await A.page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 })
await sleep(1100)
await A.page.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
await A.page.keyboard.press('Backspace')
await A.page.type('input[placeholder="e.g. Sanchit"]', 'Ash')
await A.page.click('.btn.primary.big')
await sleep(1400)
const code = await A.page.$eval('.roomcode', el => el.textContent.trim())
T('room ' + code)
const guard = spawn('node', ['scripts/bot.mjs', '--url', URL, '--room', code, '--name', 'Guard', '--team', 'security', '--life', '105000'], { stdio: 'ignore' })
const mate = spawn('node', ['scripts/item-bot.mjs', '--url', URL, '--room', code, '--name', 'Bo', '--take', 'camera', '--life', '105000'], { stdio: 'ignore' })
await sleep(2200)
await clickText(A.page, 'I am ready')
await sleep(300)
await clickText(A.page, 'Start the heist')
await sleep(3200)
T('started')

const desk = await A.page.evaluate(() => window.__ggh.items.find(c => c.id === 'south-desk').pos)
await walkTo(A.page, desk[0], desk[1] - 1.5)
await A.page.keyboard.press('e')
await sleep(700)
await A.page.keyboard.press('e')
await sleep(700)
const s1 = await me(A.page)
check('camera taken into a slot', (s1.items || [])[0] === 'camera', JSON.stringify(s1.items))
T('camera in hand')

// drop with X
await A.page.keyboard.press('x')
await sleep(900)
const s3 = await me(A.page)
const w3 = await world(A.page)
const loose = w3.items.filter(i => i.type === 'camera')
check('X empties the slot', (s3.items || []).length === 0, JSON.stringify(s3.items))
check('the camera is lying on the floor', loose.length === 1 && loose[0].container === null, JSON.stringify(loose))
await shot(A.page, '07-dropped')
T('dropped')

// the teammate takes it
let held = null
for (let i = 0; i < 50 && !held; i++) {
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
T('handed over')

// the vault door
await route(A.page, [[0, 20], [0, 10], [0, 0], [0, -12], [7.4, -16.4]], 9000)
await sleep(400)
const p6 = await promptText(A.page)
check('the vault door is locked without a key', /vault/i.test(p6 || '') && /brass key/i.test(p6 || ''), p6 || '')
await shot(A.page, '11-vault-locked')
T('vault door')

const fails = results.filter(r => !r.ok)
fs.writeFileSync('/tmp/items-proof2-results.json', JSON.stringify({ code, results }, null, 2))
console.log(`\n${results.length - fails.length}/${results.length} checks passed`)
try { guard.kill(); mate.kill() } catch {}
await A.browser.close()
clearTimeout(watchdog)
process.exit(fails.length ? 1 : 0)
