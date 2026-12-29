// Look at the crowd: are they standing as individuals?
import puppeteer from 'puppeteer-core'
import { spawn } from 'node:child_process'
const sleep = ms => new Promise(r => setTimeout(r, ms))
const srv = spawn('node', ['server/index.js'], { stdio: 'ignore', env: { ...process.env, PORT: '3001' } })
const vite = spawn('npx', ['vite', '--port', '5173', '--strictPort'], { stdio: 'ignore' })
const up = async (u) => { for (let i = 0; i < 60; i++) { try { const r = await fetch(u); if (r.ok) return true } catch {} await sleep(500) } return false }
if (!await up('http://127.0.0.1:5173')) { console.log('vite did not start'); process.exit(1) }
await sleep(500)
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--window-size=1280,800','--mute-audio'] })
const page = await browser.newPage(); page.setDefaultTimeout(25000)
await page.setViewport({ width: 1280, height: 800 })
await page.evaluateOnNewDocument(() => localStorage.setItem('ggh_quality', 'medium'))
await page.goto('http://127.0.0.1:5173', { waitUntil: 'domcontentloaded' }); await sleep(2500)
await page.click('input[placeholder="e.g. Sanchit"]', { clickCount: 3 })
await page.type('input[placeholder="e.g. Sanchit"]', 'Sanchit')
await page.click('.btn.primary.big'); await sleep(3500)
const code = await page.$eval('.roomcode', el => el.textContent.trim())
for (let i = 0; i < 3; i++) spawn('node', ['scripts/bot.mjs', '--room', code, '--name', 'Bot' + i, '--team', i === 0 ? 'security' : 'thief', '--life', '400000'], { stdio: 'ignore' })
await sleep(3000)
await page.evaluate(() => [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('I am ready'))?.click())
await sleep(800)
await page.evaluate(() => [...document.querySelectorAll('.btn')].find(x => x.textContent.includes('Start the heist'))?.click())
await sleep(9000)
const walkTo = async (tx, tz, budget = 30000) => {
  const t0 = Date.now()
  while (Date.now() - t0 < budget) {
    const p = await page.evaluate(() => window.__dbg?.pos)
    if (!p) { await sleep(200); continue }
    const dx = tx - p.x, dz = tz - p.z
    if (Math.hypot(dx, dz) < 1.4) return p
    const keys = []
    if (Math.abs(dz) > 0.4) keys.push(dz < 0 ? 'w' : 's')
    if (Math.abs(dx) > 0.4) keys.push(dx < 0 ? 'a' : 'd')
    for (const k of keys) await page.keyboard.down(k)
    await sleep(240)
    for (const k of keys) await page.keyboard.up(k)
  }
  return null
}
// let the crowd walk into the atrium, then stand in the middle of it
await sleep(12000)
await walkTo(0, 2)
await sleep(1500)
await page.screenshot({ path: '/downloads/shots/crowd-separated.png' })
const stats = await page.evaluate(() => window.__ggh?.snap?.crowd)
console.log('crowd', JSON.stringify(stats))
await browser.close(); srv.kill(); vite.kill(); process.exit(0)
