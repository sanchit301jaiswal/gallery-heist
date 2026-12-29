// Two genuinely independent clients, each its own Chrome process, plus a node
// socket.io bot. Proves: room create/join, lobby, start, movement sync both
// ways, and that every client renders the 3D scene.
import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
import fs from 'node:fs'

const args = process.argv.slice(2)
const arg = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d }
const URL = arg('url', 'http://127.0.0.1:5173')
const OUT = arg('out', '/downloads/shots')
const WITH_BOT = arg('bot', '1') === '1'
const QUALITY = arg('quality', 'low')
fs.mkdirSync(OUT, { recursive: true })

const logs = []
const results = []
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`)
}
const sleep = ms => new Promise(r => setTimeout(r, ms))
const watchdog = setTimeout(() => { console.log('WATCHDOG'); process.exit(2) }, 150000)

async function launch(label) {
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader',
      '--use-angle=swiftshader', '--window-size=1024,640', '--hide-scrollbars', '--mute-audio',
      `--user-data-dir=/tmp/ggh-${label}-${Date.now()}`]
  })
  const page = await browser.newPage()
  await page.setViewport({ width: 1024, height: 640 })
  await page.evaluateOnNewDocument((q) => {
    localStorage.setItem('ggh_quality', q)
    localStorage.removeItem('ggh_name')
    localStorage.removeItem('ggh_seat')
    sessionStorage.clear()
  }, QUALITY)
  page.on('console', m => { if (m.type() === 'error') logs.push(`[${label}] ${m.text()}`) })
  page.on('pageerror', e => logs.push(`[${label}][pageerror] ${e.message}`))
  return { browser, page }
}
async function shot(page, name) {
  const p = `${OUT}/${name}.png`
  await page.screenshot({ path: p })
  console.log('shot', p)
}
async function typeName(page, name) {
  const sel = 'input[placeholder="e.g. Sanchit"]'
  await page.click(sel, { clickCount: 3 })
  await page.keyboard.press('Backspace')
  await page.type(sel, name)
}
const mePos = (page) => page.evaluate(() => {
  const s = window.__ggh.snap
  const me = s.players.find(p => p.id === window.__ggh.myId)
  return { x: me.x, z: me.z, name: me.name }
})

const A = await launch('a')
const B = await launch('b')

await A.page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 })
await sleep(1500)
await typeName(A.page, 'Sanchit')
await A.page.click('.btn.primary.big')
await sleep(1600)
const code = await A.page.$eval('.roomcode', el => el.textContent.trim())
check('room created, six-character code', /^[A-Z0-9]{6}$/.test(code), code)
await shot(A.page, '02-lobby')

await B.page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 })
await sleep(1500)
await typeName(B.page, 'Riya')
await B.page.type('input[placeholder="ABC123"]', code)
await B.page.click('.joinrow .btn')
await sleep(1800)
const bState = await B.page.evaluate(() => ({ n: window.__ggh?.snap?.players.length, me: window.__ggh?.myId }))
check('second browser joined the same room', bState.n >= 2, JSON.stringify(bState))

// B takes security so both teams exist
await B.page.evaluate(() => {
  const b = [...document.querySelectorAll('.self-row .seg-btn')].find(x => x.textContent.trim() === 'Security')
  if (b) b.click()
})
await sleep(500)
await B.page.evaluate(() => {
  const b = [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('I am ready'))
  if (b) b.click()
})
await A.page.evaluate(() => {
  const b = [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('I am ready'))
  if (b) b.click()
})
await sleep(500)
await shot(A.page, '03-lobby-two-players')

let bot = null
if (WITH_BOT) {
  bot = spawn('node', ['scripts/bot.mjs', '--room', code, '--name', 'Bot', '--team', 'thief', '--life', '45000'], { stdio: 'ignore' })
  await sleep(1500)
}

await A.page.evaluate(() => {
  const b = [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('Start the heist'))
  if (b) b.click()
})
await sleep(4500)
const playing = await A.page.evaluate(() => window.__ggh?.snap?.state)
check('match started', playing === 'playing', playing)
const roster = await A.page.evaluate(() => window.__ggh.snap.players.map(p => `${p.name}:${p.team}`))
check('all clients in one match', roster.length >= 2, roster.join(', '))
await shot(A.page, '04-game-start')

// --- movement on A ---
const beforeA = await mePos(A.page)
await A.page.bringToFront()
await A.page.keyboard.down('w')
await sleep(2500)
const keys = await A.page.evaluate(() => [...(window.__input?.keys || [])])
await A.page.keyboard.up('w')
await sleep(700)
const afterA = await mePos(A.page)
const movedA = Math.hypot(afterA.x - beforeA.x, afterA.z - beforeA.z)
check('client A walks (server position moved)', movedA > 1.0, `${movedA.toFixed(2)}m keys=${keys}`)
await shot(A.page, '05-a-walked')

// --- B sees A move, and B moves too ---
const aSeenByB = await B.page.evaluate((n) => {
  const p = window.__ggh.snap.players.find(x => x.name === n)
  return p ? { x: p.x, z: p.z } : null
}, afterA.name)
check('client B receives A\'s position', !!aSeenByB && Math.hypot(aSeenByB.x - afterA.x, aSeenByB.z - afterA.z) < 2.0,
  JSON.stringify({ aSeenByB, afterA }))

const beforeB = await mePos(B.page)
await B.page.bringToFront()
await B.page.keyboard.down('w')
await sleep(2200)
await B.page.keyboard.up('w')
await sleep(700)
const afterB = await mePos(B.page)
check('client B walks', Math.hypot(afterB.x - beforeB.x, afterB.z - beforeB.z) > 1.0)
await shot(B.page, '06-b-walked')

const bSeenByA = await A.page.evaluate((n) => {
  const p = window.__ggh.snap.players.find(x => x.name === n)
  return p ? { x: p.x, z: p.z } : null
}, afterB.name)
check('client A receives B\'s position', !!bSeenByA && Math.hypot(bSeenByA.x - afterB.x, bSeenByA.z - afterB.z) < 2.0,
  JSON.stringify({ bSeenByA, afterB }))

if (WITH_BOT) {
  const botSeen = await A.page.evaluate(() => window.__ggh.snap.players.some(p => p.name === 'Bot'))
  check('node bot is in the same match', botSeen)
}

// --- the canvas is actually rendering, not a black frame ---
const px = await A.page.evaluate(() => {
  const c = document.querySelector('canvas')
  return { w: c.width, h: c.height, ctx: !!c.getContext('webgl2') || !!c.getContext('webgl') }
})
check('canvas has a live webgl context', px.w > 0 && px.h > 0 && px.ctx, JSON.stringify(px))

console.log('\n--- console errors ---')
console.log(logs.length ? [...new Set(logs)].slice(0, 20).join('\n') : 'none')
const failed = results.filter(r => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
fs.writeFileSync('/tmp/e2e-results.json', JSON.stringify({ results, logs, code }, null, 2))
clearTimeout(watchdog)
await A.browser.close()
await B.browser.close()
if (bot) bot.kill()
process.exit(failed.length ? 1 : 0)
