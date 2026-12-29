// Frame time and draw calls in two fixed views, for before/after comparison.
import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const label = process.argv[2] || 'run'
const quality = process.argv[3] || 'medium'
const srv = spawn('node', ['server/index.js'], { stdio: 'ignore', env: { ...process.env, PORT: '3001' } })
const vite = spawn('npx', ['vite', '--port', '5173', '--strictPort'], { stdio: 'ignore' })
const up = async (u) => { for (let i = 0; i < 60; i++) { try { const r = await fetch(u); if (r.ok) return true } catch {} await sleep(500) } return false }
if (!await up('http://127.0.0.1:5173')) { console.log('vite did not start'); process.exit(1) }
await sleep(500)
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1280,800','--mute-audio'] })
const page = await browser.newPage(); page.setDefaultTimeout(25000)
await page.setViewport({ width: 1280, height: 800 })
const errs = []
page.on('pageerror', e => errs.push(e.message.slice(0, 200)))
page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 200)) })
await page.evaluateOnNewDocument(q => localStorage.setItem('ggh_quality', q), quality)
await page.goto('http://127.0.0.1:5173', { waitUntil: 'domcontentloaded' }); await sleep(2500)
await page.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
await page.type('input[placeholder="e.g. Sanchit"]', 'Sanchit')
await page.click('.btn.primary.big'); await sleep(3500)
const code = await page.$eval('.roomcode', el => el.textContent.trim())
spawn('node', ['scripts/bot.mjs', '--room', code, '--name', 'Riya', '--team', 'security', '--life', '400000'], { stdio: 'ignore' })
await sleep(2500)
await page.evaluate(() => [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('I am ready'))?.click())
await sleep(500)
await page.evaluate(() => [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('Start the heist'))?.click())
await sleep(6000)
console.log('state:', JSON.stringify(await page.evaluate(() => ({ hud: !!document.querySelector('.hud'), state: window.__ggh?.snap?.state, perf: !!window.__perf, players: window.__ggh?.snap?.players?.length, body: document.body.innerText.slice(0, 160) }))))
console.log('errors:', JSON.stringify(errs.slice(0, 4)))
const sample = async (ms = 6000) => {
  await sleep(ms)
  return page.evaluate(() => ({ frameMs: Math.round((window.__perf?.frameMs || 0) * 10) / 10, calls: window.__perf?.calls || 0, fps: Math.round(window.__perf?.fps || 0) }))
}
const spawnView = await sample()
// walk north into the gallery where the works hang
const walkTo = async (tx, tz, budget = 30000) => {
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
await walkTo(0, -3)
await walkTo(0, -17)
const galleryView = await sample()
console.log(JSON.stringify({ label, quality, spawn: spawnView, gallery: galleryView }))
await browser.close(); srv.kill(); vite.kill(); process.exit(0)
