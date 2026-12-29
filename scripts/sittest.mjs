// Sit at a visitor bench through the real keys, and say where it fails.
import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const srv = spawn('node', ['server/index.js'], { stdio: 'ignore', env: { ...process.env, PORT: '3001' } })
const vite = spawn('npx', ['vite', '--port', '5173', '--strictPort'], { stdio: 'ignore' })
const up = async (u) => { for (let i = 0; i < 60; i++) { try { const r = await fetch(u); if (r.ok) return true } catch {} await sleep(500) } return false }
if (!await up('http://127.0.0.1:5173')) { console.log('vite did not start'); process.exit(1) }
await sleep(400)
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1000,650','--mute-audio'] })
const page = await browser.newPage(); page.setDefaultTimeout(20000)
await page.setViewport({ width: 1000, height: 650 })
const errs = []
page.on('pageerror', e => errs.push(e.message.slice(0, 140)))
await page.evaluateOnNewDocument(() => { localStorage.setItem('ggh_quality', 'low') })
await page.goto('http://127.0.0.1:5173', { waitUntil: 'domcontentloaded' }); await sleep(2200)
await page.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
await page.type('input[placeholder="e.g. Sanchit"]', 'Sanchit')
await page.click('.btn.primary.big'); await sleep(3200)
const code = await page.$eval('.roomcode', el => el.textContent.trim())
spawn('node', ['scripts/bot.mjs', '--room', code, '--name', 'Riya', '--team', 'security', '--life', '300000'], { stdio: 'ignore' })
await sleep(2500)
await page.evaluate(() => [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('I am ready'))?.click())
await sleep(400)
await page.evaluate(() => [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('Start the heist'))?.click())
await sleep(4500)
const walkTo = async (tx, tz, budget = 26000) => {
  const t0 = Date.now()
  while (Date.now() - t0 < budget) {
    const p = await page.evaluate(() => window.__dbg?.pos)
    if (!p) { await sleep(200); continue }
    const dx = tx - p.x, dz = tz - p.z
    if (Math.hypot(dx, dz) < 0.9) return p
    const keys = []
    if (Math.abs(dz) > 0.35) keys.push(dz < 0 ? 'w' : 's')
    if (Math.abs(dx) > 0.35) keys.push(dx < 0 ? 'a' : 'd')
    for (const k of keys) await page.keyboard.down(k)
    await sleep(240)
    for (const k of keys) await page.keyboard.up(k)
  }
  return null
}
const state = () => page.evaluate(() => {
  const s = window.__ggh?.snap
  const me = s?.players.find(p => p.id === window.__ggh?.myId)
  return { local: window.__dbg?.pos, snapPos: me ? { x: me.x, z: me.z } : null, posture: me?.posture, seat: me?.seat ?? null }
})
console.log('seats near the atrium:', await page.evaluate(() => {
  const me = window.__dbg?.pos
  return me ? 'at ' + me.x.toFixed(1) + ',' + me.z.toFixed(1) : 'no pos'
}))
// vb11 sits at (0,-7.4) facing 0; its seats are at z -7.1
const at = await walkTo(1.1, -7.0)
console.log('arrived:', JSON.stringify(at), JSON.stringify(await state()))
for (let attempt = 1; attempt <= 4; attempt++) {
  await page.keyboard.press('f')
  await sleep(700)
  const st = await state()
  console.log('attempt', attempt, JSON.stringify(st))
  if (st.posture === 'sit') { console.log('PASS  sit engaged at attempt', attempt); break }
  await walkTo(0.95, -7.05, 6000)
}
const hud = await page.evaluate(() => document.querySelector('.hud')?.innerText.replace(/\s+/g, ' ').slice(0, 200))
console.log('hud:', hud)
console.log('errors:', errs.length ? JSON.stringify(errs.slice(0, 3)) : 'none')
await browser.close(); srv.kill(); vite.kill(); process.exit(0)
