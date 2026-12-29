// One job: drive the knife's four-edge drag in a real browser and report each
// edge. Photo and forgery are set up first so the frame offers the cut.
import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const srv = spawn('node', ['server/index.js'], { stdio: 'ignore', env: { ...process.env, PORT: '3001' } })
const vite = spawn('npx', ['vite', '--port', '5173', '--strictPort'], { stdio: 'ignore' })
const up = async (u) => { for (let i = 0; i < 60; i++) { try { const r = await fetch(u); if (r.ok) return true } catch {} await sleep(500) } return false }
if (!await up('http://127.0.0.1:5173')) { console.log('vite did not start'); process.exit(1) }
await sleep(400)
const results = []
const check = (n, ok, d = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  - ' + d : ''}`) }
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1100,700','--mute-audio'] })
const page = await browser.newPage(); page.setDefaultTimeout(15000)
await page.setViewport({ width: 1100, height: 700 })
const errs = []
page.on('pageerror', e => errs.push(e.message.slice(0, 140)))
page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 140)) })
await page.evaluateOnNewDocument(() => { localStorage.setItem('ggh_quality', 'low') })
await page.goto('http://127.0.0.1:5173', { waitUntil: 'domcontentloaded' }); await sleep(2200)
await page.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
await page.type('input[placeholder="e.g. Sanchit"]', 'Sanchit')
await page.click('.btn.primary.big'); await sleep(3500)
const code = await page.$eval('.roomcode', el => el.textContent.trim())
const bot = spawn('node', ['scripts/bot.mjs', '--room', code, '--name', 'Riya', '--team', 'security', '--life', '300000'], { stdio: 'ignore' })
await sleep(2500)
await page.evaluate(() => { const b = [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('I am ready')); b && b.click() })
await sleep(400)
await page.evaluate(() => { const b = [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('Start the heist')); b && b.click() })
await sleep(4000)

const prompt = () => page.evaluate(() => document.querySelector('.prompt-label')?.textContent?.trim() || '')
const walkTo = async (tx, tz, budget = 22000) => {
  const t0 = Date.now()
  while (Date.now() - t0 < budget) {
    const p = await page.evaluate(() => window.__dbg?.pos)
    if (!p) { await sleep(200); continue }
    const dx = tx - p.x, dz = tz - p.z
    if (Math.hypot(dx, dz) < 1.2) return p
    const keys = []
    if (Math.abs(dz) > 0.4) keys.push(dz < 0 ? 'w' : 's')
    if (Math.abs(dx) > 0.4) keys.push(dx < 0 ? 'a' : 'd')
    for (const k of keys) await page.keyboard.down(k)
    await sleep(240)
    for (const k of keys) await page.keyboard.up(k)
  }
  return null
}

// a painting close to the south spawn, so the setup walk is short
const target = await page.evaluate(() => {
  const P = (window.__ggh?.paintings || []).filter(p => p.pos[2] > 17)
  const me = window.__dbg?.pos || { x: 0, z: 13 }
  const p = P.sort((a, b) => Math.hypot(a.pos[0] - me.x, a.pos[2] - me.z) - Math.hypot(b.pos[0] - me.x, b.pos[2] - me.z))[0]
  return p ? { id: p.id, x: p.pos[0], z: p.pos[2] } : null
})
console.log('target', JSON.stringify(target))
const at = await walkTo(target.x, target.z - 1.6)
check('walked to a south painting', !!at, JSON.stringify(at))
await sleep(600)
await page.keyboard.down('e'); await sleep(2000); await page.keyboard.up('e'); await sleep(900)
const photos = await page.evaluate(() => (window.__ggh?.priv?.photos || []).length)
check('photograph taken', photos > 0, `photos ${photos}`)

const bench = await page.evaluate(() => {
  const B = window.__ggh?.benches || []
  const me = window.__dbg?.pos
  const b = B.slice().sort((a, c) => Math.hypot(a.pos[0] - me.x, a.pos[1] - me.z) - Math.hypot(c.pos[0] - me.x, c.pos[1] - me.z))[0]
  return b ? { x: b.pos[0], z: b.pos[1] } : null
})
await walkTo(bench.x, bench.z + 1.2)
await page.evaluate((id) => window.__ggh?.net?.sendAction?.('forge', { painting: id, quality: 70 }), target.id)
await sleep(800)
const forged = await page.evaluate((id) => !!(window.__ggh?.priv?.forgeries || {})[id], target.id)
check('forgery ready', forged)

await walkTo(target.x, target.z - 1.6)
await sleep(700)
const p2 = await prompt()
check('the frame offers the cut', /cut/i.test(p2), p2)
await page.keyboard.press('e')
await sleep(1200)
const box = await page.evaluate(() => {
  const el = document.querySelector('.cut-svg')
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { x: r.x, y: r.y, w: r.width, h: r.height }
})
check('the cutting overlay opens', !!box, JSON.stringify(box))

if (box) {
  const sx = box.w / 660, sy = box.h / 470
  const P = (x, y) => [box.x + x * sx, box.y + y * sy]
  const edges = [[[30,30],[630,30]],[[630,30],[630,440]],[[630,440],[30,440]],[[30,440],[30,30]]]
  for (let e = 0; e < 4; e++) {
    const [a, b] = edges[e]
    const [x1, y1] = P(a[0], a[1])
    const [x2, y2] = P(b[0], b[1])
    await page.mouse.move(x1, y1)
    await page.mouse.down()
    for (let i = 1; i <= 10; i++) {
      await page.mouse.move(x1 + (x2 - x1) * (i / 10), y1 + (y2 - y1) * (i / 10))
      await sleep(40)
    }
    await page.mouse.up()
    await sleep(400)
    const foot = await page.evaluate(() => document.querySelector('.cut-foot')?.textContent?.replace(/\s+/g, ' ') || 'overlay closed')
    console.log(`  edge ${e + 1}: ${foot.slice(0, 80)}`)
  }
}
await sleep(1500)
const carrying = await page.evaluate(() => (window.__ggh?.snap?.players || []).find(p => p.name === 'Sanchit')?.carrying)
check('cutting leaves you carrying the roll', carrying === target.id, `carrying ${carrying}`)
await page.screenshot({ path: '/downloads/shots/knife.png' })
console.log('errors:', errs.length ? JSON.stringify(errs.slice(0, 3)) : 'none')
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`)
await browser.close(); bot.kill(); srv.kill(); vite.kill()
process.exit(results.every(Boolean) ? 0 : 1)
